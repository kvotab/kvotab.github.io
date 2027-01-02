/* ==========================================================================
   SUDOKU - THE PAGE (sudoku.html)

   Views: home, the game, the library, the daily puzzles, the techniques and
   a lesson with its practice, bringing a puzzle in from a picture or text,
   typing one in, statistics. Everything is kept in this browser
   (localStorage sudoku.v1): settings, the game in progress and the ones
   left half done, what has been solved, the daily puzzles, the training. In
   a family (family/) SU_FAMILY shares it with the family's other devices.

   The logic lives in the other sudoku-*.js files: SU_CORE (the grid and the
   exact solver), SU_LOGIC (solving as a person does), SU_TEXT (the words of
   the hints), SU_LESSONS, SU_STEPS (the first steps, for who has never
   played), SU_WORDS (the page's own words and its Help), SU_BOARD (drawing),
   SU_SCAN (reading a picture), SU_RECORD (what is kept: the games, the days,
   the daily puzzles, the history of games solved, the links and the progress
   file), SU_SAFE (copies from earlier days, files asked for again), SU_PACE
   (looking back on a solved game), SU_OFFLINE (the copy for playing without a
   connection, which sudoku-sw.js, beside sudoku.html, answers from), SU_MOVES
   (what a move changes) and SU_PICKS (several cells at once). The library is
   sudoku/data (see sudoku/scripts/gen-sudoku-library.mjs).

   For the tests: SU.inspect() tells the state; SU.test has shortcuts.
   ========================================================================== */

const SU = (() => {
  'use strict';

  const C = SU_CORE, L = SU_LOGIC, X = SU_TEXT, LS = SU_LESSONS, FIRST = SU_STEPS, PACE = SU_PACE, B = SU_BOARD, R = SU_RECORD, SAFE = SU_SAFE, OFFLINE = SU_OFFLINE, M = SU_MOVES, PK = SU_PICKS;
  const $ = (id) => document.getElementById(id);
  const BIT = C.BIT, POP = C.POP, DIGITS = C.DIGITS;
  const DATA = './sudoku/data/';

  // ── Words ────────────────────────────────────────────────────────────────

  const { WORDS, HELP } = SU_WORDS;
  let lang = 'en';
  function t(key, vars) {
    let s = (WORDS[lang] && WORDS[lang][key]);
    if (s === undefined) s = WORDS.en[key];
    if (s === undefined) return key;
    if (vars) s = s.replace(/\$?\{(\w+)\}/g, (_, k) => (vars[k] !== undefined ? String(vars[k]) : ''));
    return s;
  }
  const levelName = (lv) => (lv >= 1 && lv <= 7 ? t('lv' + lv) : t('levelUnknown'));
  const techName = (id, step) => X.name(id, lang, step);
  const ARROWS = { ArrowUp: [-1, 0], ArrowDown: [1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1] };     // rows, columns
  // The digit of a key, or -1: by the place of the key, so that it is the same
  // one with Shift and on a French keyboard; else by what it writes, as the keys
  // of a keyboard on the screen may have no place.
  function digitOf(e) {
    const m = /^(?:Digit|Numpad)([0-9])$/.exec(e.code || '') || /^([0-9])$/.exec(e.key);
    return m ? +m[1] : -1;
  }
  // Whether Shift is down with it. (Of a key of the number pad Windows takes the
  // Shift away and tells what the key is without Num Lock, such as End for 1.)
  const shifted = (e) => e.shiftKey || (/^Numpad[0-9]$/.test(e.code || '') && !/^[0-9]$/.test(e.key) && !!e.getModifierState && e.getModifierState('NumLock'));

  // ── Icons ────────────────────────────────────────────────────────────────

  const P = (d) => `<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${d}</svg>`;
  const ICONS = {
    back: P('<path d="M15 5l-7 7 7 7"/>'),
    left: P('<path d="M15 5l-7 7 7 7"/>'),
    right: P('<path d="M9 5l7 7-7 7"/>'),
    pause: P('<path d="M9 6v12M15 6v12"/>'),
    play: P('<path d="M8 5.5v13l10-6.5z"/>'),
    more: P('<circle cx="5.5" cy="12" r="1.2" fill="currentColor"/><circle cx="12" cy="12" r="1.2" fill="currentColor"/><circle cx="18.5" cy="12" r="1.2" fill="currentColor"/>'),
    help: P('<circle cx="12" cy="12" r="9"/><path d="M9.4 9.3a2.7 2.7 0 0 1 5.2.9c0 1.8-2.6 2.2-2.6 3.9"/><path d="M12 17.3v.1"/>'),
    settings: P('<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/>'),
    close: P('<path d="M6 6l12 12M18 6L6 18"/>'),
    undo: P('<path d="M9 14L4 9l5-5"/><path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11"/>'),
    redo: P('<path d="M15 14l5-5-5-5"/><path d="M20 9H9.5a5.5 5.5 0 0 0 0 11H13"/>'),
    erase: P('<path d="M20 20H9.5"/><path d="M4.5 15.5l9-9a2 2 0 0 1 2.8 0l2.2 2.2a2 2 0 0 1 0 2.8L11 19H8.5z"/><path d="M9 11l5 5"/>'),
    pencil: P('<path d="M4 20l1.2-4.8L16 4.4a2 2 0 0 1 2.8 0l.8.8a2 2 0 0 1 0 2.8L8.8 18.8z"/><path d="M14 6.5l3.5 3.5"/>'),
    palette: P('<path d="M12 3a9 9 0 1 0 0 18c1.1 0 1.7-.9 1.7-1.8 0-.5-.2-.9-.5-1.2-.3-.4-.5-.8-.5-1.3 0-1 .8-1.7 1.8-1.7H16a5 5 0 0 0 5-5c0-3.9-4-7-9-7z"/><circle cx="7.5" cy="11" r="1.1" fill="currentColor"/><circle cx="10.5" cy="7" r="1.1" fill="currentColor"/><circle cx="15" cy="7.5" r="1.1" fill="currentColor"/>'),
    bulb: P('<path d="M9 18h6M10 21h4"/><path d="M12 3a6 6 0 0 0-3.6 10.8c.7.6 1.1 1.3 1.1 2.2h5c0-.9.4-1.6 1.1-2.2A6 6 0 0 0 12 3z"/>'),
    calendar: P('<rect x="3.5" y="5" width="17" height="15" rx="2.5"/><path d="M3.5 10h17M8 3v4M16 3v4"/>'),
    grid: P('<rect x="3.5" y="3.5" width="17" height="17" rx="2"/><path d="M9.2 3.5v17M14.8 3.5v17M3.5 9.2h17M3.5 14.8h17"/>'),
    cap: P('<path d="M2.5 9.5L12 5l9.5 4.5L12 14z"/><path d="M6.5 11.5v4.3c1.5 1.5 3.5 2.2 5.5 2.2s4-.7 5.5-2.2v-4.3"/><path d="M21.5 9.5v5"/>'),
    camera: P('<path d="M4 8h3l1.6-2.4h6.8L17 8h3a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V9a1 1 0 0 1 1-1z"/><circle cx="12" cy="13" r="3.6"/>'),
    edit: P('<rect x="3.5" y="3.5" width="17" height="17" rx="2.5"/><path d="M8 16l.6-2.6 5.8-5.8a1.4 1.4 0 0 1 2 2l-5.8 5.8z"/>'),
    chart: P('<path d="M4 20V10M10 20V4M16 20v-7M21 20H3"/>'),
    print: P('<path d="M7 9V3.5h10V9"/><rect x="3.5" y="9" width="17" height="8" rx="2"/><path d="M7 14h10v6.5H7z"/>'),
    refresh: P('<path d="M20 11a8 8 0 0 0-14.6-4.4L4 8"/><path d="M4 3.5V8h4.5"/><path d="M4 13a8 8 0 0 0 14.6 4.4L20 16"/><path d="M20 20.5V16h-4.5"/>'),
    restart: P('<path d="M4 12a8 8 0 1 0 2.4-5.7L4 8.5"/><path d="M4 3.5v5h5"/>'),
    check: P('<circle cx="12" cy="12" r="9"/><path d="M8 12.5l2.6 2.6L16.5 9"/>'),
    eye: P('<path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z"/><circle cx="12" cy="12" r="2.8"/>'),
    bolt: P('<path d="M13 2.5L5 13.5h6L10 21.5l8-11h-6z"/>'),
    flag: P('<path d="M5 21V4M5 4h11l-2 4 2 4H5"/>'),
    bookmark: P('<path d="M6 3.5h12v17l-6-4-6 4z"/>'),
    bookmarkBack: P('<path d="M6 3.5h12v17l-6-4-6 4z"/><path d="M14 9.5h-4l1.5-1.5M10 9.5l1.5 1.5"/>'),
    share: P('<path d="M12 3v12M7.5 7.5L12 3l4.5 4.5"/><path d="M5 12v7a1.5 1.5 0 0 0 1.5 1.5h11A1.5 1.5 0 0 0 19 19v-7"/>'),
    copy: P('<rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V5.5A1.5 1.5 0 0 0 14.5 4h-9A1.5 1.5 0 0 0 4 5.5v9A1.5 1.5 0 0 0 5.5 16H8"/>'),
    image: P('<rect x="3.5" y="4.5" width="17" height="15" rx="2.5"/><circle cx="9" cy="10" r="1.8"/><path d="M20.5 16l-5-5-8.5 8.5"/>'),
    folder: P('<path d="M3.5 18.5v-12a1.5 1.5 0 0 1 1.5-1.5h4.2l2 2.5H19a1.5 1.5 0 0 1 1.5 1.5v9.5A1.5 1.5 0 0 1 19 20H5a1.5 1.5 0 0 1-1.5-1.5z"/>'),
    scan: P('<path d="M3.5 8V5.5a2 2 0 0 1 2-2H8M16 3.5h2.5a2 2 0 0 1 2 2V8M20.5 16v2.5a2 2 0 0 1-2 2H16M8 20.5H5.5a2 2 0 0 1-2-2V16"/><path d="M7.5 12h9"/>'),
    paste: P('<rect x="5" y="4.5" width="14" height="16.5" rx="2"/><path d="M9 4.5V3h6v1.5"/><path d="M8.5 10h7M8.5 13.5h7M8.5 17h4"/>'),
    list: P('<path d="M9 6.5h11M9 12h11M9 17.5h11"/><circle cx="4.8" cy="6.5" r="1" fill="currentColor"/><circle cx="4.8" cy="12" r="1" fill="currentColor"/><circle cx="4.8" cy="17.5" r="1" fill="currentColor"/>'),
  };
  function icons(root) {
    for (const el of (root || document).querySelectorAll('[data-icon]')) {
      if (el.dataset.iconDone) continue;
      const svg = ICONS[el.dataset.icon];
      if (!svg) continue;
      el.dataset.iconDone = '1';
      el.insertAdjacentHTML('afterbegin', svg);
    }
  }

  // ── Levels and colours ───────────────────────────────────────────────────

  const LV_COLOUR = (lv) => `var(--su-l${lv})`;
  const LEVEL_IDS = [1, 2, 3, 4, 5, 6, 7];

  // ── Storage ──────────────────────────────────────────────────────────────

  const KEY = 'sudoku.v1';
  const DEFAULTS = R.DEFAULTS;
  // daily: the days' puzzles solved on their own day (the streak counts
  // these), dailyLate: those solved on a later day; history: one entry for
  // each game solved (SU_RECORD.entryOf), the latest last; asked: how many
  // hints each technique has been asked for; draft: the puzzle being typed
  // in; mark: whose store it is, and which one it has grown out of
  // (SU_FAMILY).
  let store = R.sound(null);
  const S = () => store.settings;

  // Another tab, or the family link in it, may have kept something since the
  // store was read here. So the text that this tab last read or wrote is
  // remembered, and what has come since is taken in before anything is
  // changed. (Nothing there at all is a browser that has been emptied: then
  // what is in the memory goes on.)
  let known = null;
  const stored = () => { try { return localStorage.getItem(KEY); } catch (e) { return known; } };
  // The store that a text is, or null when it is none: cut short, or no store.
  function readAs(text) {
    let o = null;
    try { o = JSON.parse(text); } catch (e) { return null; }
    return o && typeof o === 'object' && !Array.isArray(o) ? R.sound(o) : null;
  }
  // The store as the browser has kept it. What cannot be read is put aside as
  // it is, before anything is written over it, and told (tellDamaged).
  let damaged = false;
  function read() {
    known = stored();
    const got = known ? readAs(known) : null;
    if (known && !got) { damaged = true; SAFE.putAside(known); }
    return got || R.sound(null);
  }
  // False when somebody else plays here by now: what the one before was about
  // to do is not done to what is the other one's.
  function reread() {
    const text = stored();
    if (!text || text === known) return true;
    const was = store, next = readAs(text);
    known = text;
    // (cut short meanwhile: what is in the memory is whole, goes on, and is written over it)
    if (!next) return true;
    store = next;
    if (!strangers(was, store)) { settle(was); return true; }
    turnOver();
    toast(t('otherPlays'), 5000);
    return false;
  }
  // Whether two stores are two persons': a mark begins with whose it is. A tab
  // that has not heard that there is a family has one without: the other is
  // somebody else's then if nothing that was begun or solved here is in it.
  function strangers(a, b) {
    const [x, y] = [a, b].map((s) => String(s.mark || '').split('.')[0]);
    if (x || !y) return !!y && x !== y;
    const [mine, theirs] = [a, b].map((s) => [...Object.values(s.games).filter(R.begun), ...s.history].map((o) => R.attemptOf(o) || o.at));
    return mine.length > 0 && !mine.some((k) => theirs.includes(k));
  }
  // `own`: only something of this device's own is another now. The family is
  // not told of that: what is shared would have to wait for it.
  function keep(own) {
    if (JSON.stringify(store) === known) return;
    store.savedAt = Date.now();
    const text = JSON.stringify(store);
    if (wrote(text)) { known = text; if (unkept) { unkept = false; untell('unkept'); } } else if (!unkept) {
      unkept = true;
      tellUnkept();
      toast(t('unkept'), 12000, [t('saveFile'), saveProgress]);
    }
    if (!own && typeof KVOT_FAMILY !== 'undefined') KVOT_FAMILY.changed('sudoku');
  }
  // Whether the browser keeps anything here at all.
  function canKeep() {
    try { localStorage.setItem(KEY + '.try', '1'); localStorage.removeItem(KEY + '.try'); return true; } catch (e) { return false; }
  }
  // Whether Sudoku is shared with a family's devices from here, by what the
  // link to them has kept: asked where the link itself has not come.
  function inFamily() {
    try {
      const h = JSON.parse(localStorage.getItem('kvot.family.v1')) || {}, mine = (h.games || {}).sudoku || {};
      return !!h.secret && !h.gone && !mine.off && !!(mine.who || h.me);
    } catch (e) { return false; }
  }
  // Written, or false when the browser does not take it: there is no room, or
  // the site may keep nothing here. What was put aside makes room first.
  function wrote(text) {
    for (let k = 0; ; k++) {
      try { localStorage.setItem(KEY, text); return true; } catch (e) { if (k || !SAFE.dropAside()) return false; }
    }
  }
  // Nothing that is done now is there at the next visit: said at once, and on
  // the home page for as long as it is so.
  let unkept = false;
  const tellUnkept = () => tell('unkept', { text: ['unkeptText'], buttons: [['saveFile', saveProgress]] });

  // The game on the board goes among the kept ones when something has been
  // done in it, and its clock and its counts while it stands there as it does
  // here: a game that has been put away, solved or gone on with elsewhere does
  // not come back by lying open. One that has been gone on with there as well
  // as here is two: the one here is kept beside the other, or goes on where
  // its board has been put beside it already.
  let basis = '';         // its board among the kept ones, as far as this tab knows
  let loose = false;      // something has been done on the board since then
  const playing = (g) => !!g && !g.done && !g.over;
  const keptBoard = (id) => (store.games[id] ? R.boardOf(store.games[id]) : '');
  const keptAs = (id, board) => Object.values(store.games).find((o) => R.sameName(o.id, id) && R.boardOf(o) === board);
  function put() {
    if (!playing(game)) { loose = false; return; }
    const o = serialise(game), mine = R.boardOf(o), theirs = keptBoard(o.id);
    if (theirs !== mine) {
      if (!loose) return;
      if (theirs && theirs !== basis) { o.id = (keptAs(o.id, basis) || { id: R.besideId(o) }).id; rename(o.id); }
    }
    R.keepGame(store, o, Date.now());
    basis = mine;
    loose = false;
  }
  function rename(id) {
    if (store.current === game.id) store.current = id;
    if (!going && here.su === 'game' && here.id === game.id) write('replaceState', Object.assign({}, here, { id }));
    game.id = id;
  }

  // The board and its clock a moment later, so that quick moves are written
  // together, or with `now` at once. Everything else that is kept is changed
  // in change(), which tells whether it was.
  let saveTimer = 0;
  function save(now) {
    clearTimeout(saveTimer);
    if (!now) saveTimer = setTimeout(save, 250, true);
    else if (reread()) keepAll();
  }
  function change(how) {
    if (!reread()) return false;
    how();
    keepAll();
    return true;
  }
  // What has been changed in the store is written before what is kept is
  // looked at once more: another tab may write at any moment, and the change
  // would go with the store that it was made in.
  function keepAll(own) {
    const news = loose;
    put();
    keep(own && !news);
  }

  // Solved library puzzles: a bit per puzzle, per level.
  const solvedBits = (level) => R.unpackSolved(store.solved[level]);
  function solvedCount(level) {
    let n = 0;
    for (const x of solvedBits(level)) n += POP[x];
    return n;
  }

  // ── Time and dates ───────────────────────────────────────────────────────

  function fmtTime(ms) {
    const s = Math.floor(ms / 1000);
    const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), sec = s % 60;
    return h ? `${h}:${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')}` : `${m}:${String(sec).padStart(2, '0')}`;
  }
  const todayKey = (d) => R.dayKey(d || new Date());
  const LOCALE = () => (lang === 'sv' ? 'sv-SE' : 'en-GB');
  // A day as words: '22 December', with the year when it is not this one.
  function fmtDate(key, short) {
    const d = new Date(+key.slice(0, 4), +key.slice(5, 7) - 1, +key.slice(8, 10));
    const o = { day: 'numeric', month: short ? 'short' : 'long' };
    if (d.getFullYear() !== new Date().getFullYear()) o.year = 'numeric';
    try { return d.toLocaleDateString(LOCALE(), o); } catch (e) { return key; }
  }

  // ── The library ──────────────────────────────────────────────────────────

  const LIB = { index: null, loading: null, chunks: new Map() };
  async function libIndex() {
    if (LIB.index) return LIB.index;
    if (!LIB.loading) {
      LIB.loading = SAFE.text(DATA + 'index.json?v=20261129').then((text) => (LIB.index = JSON.parse(text)))
        .catch((e) => { LIB.loading = null; throw e; });
    }
    return LIB.loading;
  }
  const chunkUrl = (level, c) => `${DATA}l${level}-${String(c).padStart(2, '0')}.txt?v=20261129`;
  async function libChunk(level, c) {
    const key = level + ':' + c;
    if (!LIB.chunks.has(key)) {
      const p = SAFE.text(chunkUrl(level, c)).then((text) => {
        const list = text.split('\n').filter(Boolean).map((line) => ({ p: line.slice(0, 81), score: parseFloat(line.slice(82)) || 0 }));
        // (a file cut short would lack a puzzle that there is)
        if (list.length < Math.min((LIB.index && LIB.index.chunk) || 1000, libCount(level) - c * 1000)) throw new Error('cut short');
        return list;
      })
        .catch((e) => { LIB.chunks.delete(key); throw e; });
      LIB.chunks.set(key, p);
    }
    return LIB.chunks.get(key);
  }
  async function libPuzzle(level, n) {
    const idx = await libIndex();
    const chunk = idx.chunk || 1000;
    const list = n <= libCount(level) ? await libChunk(level, Math.floor((n - 1) / chunk)) : [];
    const e = list[(n - 1) % chunk];
    if (!e) throw new Error('no such puzzle');
    return { puzzle: C.parse(e.p), score: e.score };
  }
  const libCount = (level) => (LIB.index && LIB.index.levels[level] ? LIB.index.levels[level].count : 10000);

  // ── The game ─────────────────────────────────────────────────────────────

  let game = null;
  let sel = -1, lock = 0, mode = 'pen';
  let picks = new Set();  // cells picked together (two or more), else empty
  let hint = null;        // { step, level, key }
  let card = null;        // { title, text, buttons } said where a hint is
  let preview = null;     // { values, notes, noted, step, k } shown instead of the game
  let flash = new Set();
  let reveal = new Set();
  let wrongShown = new Map();   // what Check the board marked: cell -> the digit in it then
  let refs = null;        // the cells the words beside the board name, while pointed at
  let paint = 0;          // colour mode: 0 paints cells, 1-9 the notes of that digit
  let brush = null;       // the colour held (0: no colour), or null
  let paused = false;
  let lastTick = 0;
  let timerHandle = 0;

  function newGameObject(puzzle, meta) {
    const givens = Int8Array.from(puzzle);
    const sol = C.solve(givens, { limit: 2 });
    const g = {
      id: meta.id, kind: meta.kind, level: meta.level || 0, n: meta.n || 0, date: meta.date || '', tier: meta.tier || '', tech: meta.tech || '',
      score: meta.score || 0, title: meta.title || '',
      givens, solution: sol.solution, unique: sol.count === 1,
      values: Int8Array.from(givens), notes: new Uint16Array(81), colours: new Uint8Array(81), marks: new Uint32Array(81),
      elapsed: 0, mistakes: 0, hints: 0, hinted: {}, checks: 0, revealed: false, done: false, started: Date.now(), beat: meta.beat || 0,
      undo: [], redo: [], save: null, pace: [],
      over: false,        // solved already, in another tab or on another device
    };
    if (S().notesStart === 'all') g.notes = C.candidates(g.values);
    return g;
  }

  function serialise(g) {
    return {
      id: g.id, kind: g.kind, level: g.level, n: g.n, date: g.date, tier: g.tier, tech: g.tech, score: g.score, title: g.title,
      givens: C.format(g.givens), values: C.format(g.values),
      notes: Array.from(g.notes).map((m) => m.toString(36)).join(','), colours: Array.from(g.colours).join(''), marks: M.packMarks(g.marks),
      elapsed: g.elapsed, mistakes: g.mistakes, hints: g.hints, checks: g.checks, revealed: g.revealed, done: g.done, started: g.started, beat: g.beat,
      undo: g.undo.slice(-300), save: g.save, pace: g.pace.slice(), at: Date.now(),
    };
  }
  function deserialise(o) {
    if (!o || !o.givens) return null;
    const givens = C.parse(o.givens);
    if (!givens) return null;
    const sol = C.solve(givens, { limit: 2 });
    const notes = (o.notes || '').split(',');
    const g = {
      id: o.id, kind: o.kind, level: o.level || 0, n: o.n || 0, date: o.date || '', tier: o.tier || '', tech: o.tech || '', score: o.score || 0, title: o.title || '',
      givens, solution: sol.solution, unique: sol.count === 1,
      values: C.parse(o.values) || Int8Array.from(givens),
      notes: Uint16Array.from({ length: 81 }, (_, i) => parseInt(notes[i] || '0', 36) || 0),
      colours: Uint8Array.from({ length: 81 }, (_, i) => +((o.colours || '')[i] || 0)), marks: M.unpackMarks(o.marks), beat: o.beat || 0,
      elapsed: o.elapsed || 0, mistakes: o.mistakes || 0, hints: o.hints || 0, hinted: {}, checks: o.checks || 0,
      revealed: !!o.revealed, done: !!o.done, over: false, started: o.started || Date.now(), undo: Array.isArray(o.undo) ? o.undo : [], redo: [], save: o.save || null, pace: Array.isArray(o.pace) ? o.pace.slice() : [],
    };
    for (let i = 0; i < 81; i++) if (g.givens[i]) g.values[i] = g.givens[i];
    return g;
  }

  // The bar's words beside the level's chip: the chip names the level.
  function barTitle(g) {
    switch (g.kind) {
      case 'lib': return t('puzzleNo', { n: g.n });
      case 'daily': return t('dailyNo', { date: fmtDate(g.date) });
      case 'gen': return t('newPuzzle');
      case 'practice': return `#${g.n} · ${techName(g.tech)}`;
      default: return gameTitle(g);
    }
  }
  // The level of a puzzle that did not come from the library, by the
  // library's rule: Beginner also needs 36 clues or more.
  const levelOf = (p, level) => (level === 1 && C.filled(p) < 36 ? 2 : level);
  function gradeOf(p, solution) {
    const r = L.rate(p, { solution });
    return { level: levelOf(p, r.level), score: r.score };
  }

  // The name that somebody has given a puzzle they brought in, if any.
  function ownName(g) {
    const m = g.givens && store.mine[typeof g.givens === 'string' ? g.givens : C.format(g.givens)];
    return m ? m.name : '';
  }
  function gameTitle(g) {
    switch (g.kind) {
      case 'lib': return t('libNo', { level: levelName(g.level), n: g.n });
      case 'daily': return t('dailyNo', { date: fmtDate(g.date) });
      case 'gen': return t('generated', { level: levelName(g.level) });
      case 'imp': return ownName(g) || t('imported');
      case 'own': return ownName(g) || t('typedIn');
      case 'shared': return ownName(g) || t('shared');
      case 'practice': return t('practiceGame', { level: levelName(g.level), n: g.n, tech: techName(g.tech) });
      default: return t('sudoku');
    }
  }

  // Whether the player has done anything in a game.
  const touched = (g) => R.touched(serialise(g));

  // A game on the board. The one there before is kept when something has
  // been done in it, and forgotten when it was only looked at. `how` is
  // how the browser's history hears of it (see show).
  function startGame(g, how) {
    if (!reread()) return;
    if (playing(game) && game.id !== g.id) {
      if (touched(game)) put(); else if (!R.touched(store.games[game.id])) delete store.games[game.id];
    }
    closeAnalysis();
    hideToast();
    stopWave(true);
    if (g !== game) seat(g);
    store.current = g.id;
    if (R.BROUGHT.includes(g.kind)) R.keepMine(store, { givens: C.format(g.givens), kind: g.kind, level: g.level, score: g.score }, Date.now());
    emptyHands();
    keepAll();
    show('game', { how });
    setPaused(false);
    if (g.beat) toast(t('beatThis', { time: fmtTime(g.beat * 1000) }), 3500);
  }
  function seat(g) {
    game = g;
    basis = keptBoard(g.id);
    loose = basis !== R.boardOf(serialise(g));
  }
  // Nothing picked, held or told.
  function emptyHands() {
    sel = -1; lock = 0; mode = 'pen'; hint = null; card = null; preview = null; paused = false; picks = new Set();
    flash = new Set(); reveal = new Set(); wrongShown = new Map(); refs = null; paint = 0; brush = null;
  }

  // The game of that id as it is now: on the board, or kept.
  function gameOf(id) {
    if (playing(game) && game.id === id) return game;
    const g = deserialise(store.games[id]);
    return g && !g.done ? g : null;
  }
  // The game under way that fits: the one on the board, or else the one of
  // those kept that was played last.
  function underWay(fits) {
    if (playing(game) && touched(game) && fits({ id: game.id, givens: C.format(game.givens) })) return game;
    return deserialise(R.inProgress(store.games).find(fits));
  }
  // A game gone on with as it is by now: another tab may have played it since
  // it was shown here. False when it is no more.
  function goOn(id, how) {
    const g = reread() && gameOf(id);
    if (!g) return false;
    if (g === game) show('game', { how }); else startGame(g, how);
    return true;
  }
  // A puzzle opened by its clues: carried on where it was left when it is
  // in progress here, so that a link pressed twice or a puzzle pasted again
  // never takes the digits already placed in it.
  const keptGame = (p) => underWay((o) => o.givens === C.format(p));
  function openPuzzle(p, meta, how) {
    if (isFull(p)) { toast(t('allFilled'), 4500); return; }
    if (!reread()) return;
    const kept = keptGame(p);
    if (!kept) { startGame(newGameObject(p, meta), how); return; }
    if (meta.beat) kept.beat = meta.beat;
    startGame(kept, how);
    if (!kept.beat) toast(t('carriedOn'));
  }

  // A grid with a digit in every cell: solved or not, it is no puzzle to play.
  const isFull = (p) => C.filled(p) === 81;

  // A puzzle by its clues alone, wherever it came from. One that is not a
  // proper puzzle opens where a puzzle is typed in, to be put right there,
  // if `fix` says so; false when there is nothing to open.
  function openGivens(p, kind, beat, how, fix) {
    const r = C.solve(p, { limit: 2, nodeCap: 300000 });
    if (r.count !== 1 || isFull(p)) {
      if (!fix) return false;
      toast(r.count === 1 ? t('allFilled') : t('notProper', { what: r.count === 0 ? t('whatNone') : t('whatMany') }), 4500);
      setCreate(p);
      openCreate(how);
      return true;
    }
    const g = gradeOf(p, r.solution);
    openPuzzle(p, { id: `${kind}:${C.format(p)}`, kind, level: g.level, score: g.score, beat: beat || 0 }, how);
    return true;
  }
  // A game as it stood on another device, out of a link. When the puzzle is
  // in progress here as well, the player says which of the two goes on.
  async function openPosition(pos, how) {
    const givens = Int8Array.from(pos.givens);
    const r = C.solve(givens, { limit: 2, nodeCap: 300000 });
    if (r.count !== 1 || isFull(givens)) { toast(t(r.count === 1 ? 'allFilled' : 'linkBad'), 5000); return; }
    let meta = null;
    if (pos.level && pos.n) {
      // the library's puzzle by its number, if the library says the same
      const mine = ++opening;
      const lib = await libPuzzle(pos.level, pos.n).catch(() => null);
      if (mine !== opening) return;
      if (lib && C.format(lib.puzzle) === C.format(givens)) meta = { id: `lib:${pos.level}:${pos.n}`, kind: 'lib', level: pos.level, n: pos.n, score: lib.score };
    }
    if (!meta) {
      const g = gradeOf(givens, r.solution);
      meta = { id: 'shared:' + C.format(givens), kind: 'shared', level: g.level, score: g.score };
    }
    const link = newGameObject(givens, meta);
    if (pos.values.some((d, i) => d !== r.solution[i])) {
      const next = M.copy(link);
      next.values.set(pos.values);
      next.notes.set(pos.notes);
      const ch = M.diff(link, next);
      if (ch.length) { M.apply(link, ch); link.undo.push(ch); }
      link.elapsed = pos.secs * 1000;
    }
    if (!reread()) return;
    const kept = keptGame(givens);
    if (!kept) { startGame(link, how); return; }
    if (C.format(kept.values) === C.format(link.values) && kept.notes.every((m, i) => m === link.notes[i])) {
      startGame(kept, how);
      toast(t('carriedOn'));
      return;
    }
    if (R.sameName(link.id, kept.id)) link.id = kept.id;     // it takes the place of the one that is asked about
    ask(t('askOwn'), t('askOwnText', { here: percent(kept.values, givens), time: fmtTime(kept.elapsed), there: percent(link.values, givens), time2: fmtTime(link.elapsed) }), [
      [t('keepMine'), () => goOn(kept.id, how)], [t('takeLink'), () => startGame(link, how), true],
    ]);
  }
  // How much of a puzzle is filled in, in percent of what was to fill.
  const percent = (values, givens) => Math.round(100 * (C.filled(values) - C.filled(givens)) / Math.max(1, 81 - C.filled(givens)));

  // A library puzzle, carried on where it was left. With `orMake`, a
  // library that cannot be reached (no connection, and the puzzle not kept)
  // gives a puzzle of the level made here instead.
  async function openLibrary(level, n, extra, orMake, how) {
    if (!reread()) return;
    const id = `lib:${level}:${n}`;
    const x = extra || {};
    const carriedOn = () => {
      const kept = underWay((o) => R.sameName(o.id, id));
      if (!kept) return false;
      if (x.kind) Object.assign(kept, { kind: x.kind, date: x.date, tier: x.tier, tech: x.tech || '' });
      if (x.beat) kept.beat = x.beat;
      startGame(kept, how);
      return true;
    };
    if (carriedOn()) return;
    const mine = ++opening, done = meanwhile('loading');
    try {
      const { puzzle, score } = await libPuzzle(level, n).finally(done);
      if (mine !== opening || !reread() || carriedOn()) return;
      startGame(newGameObject(puzzle, Object.assign({ id, kind: 'lib', level, n, score }, x)), how);
    } catch (e) {
      if (mine !== opening) return;
      if (goOn(id, how)) return;
      // (a number that the level has not can only have come in a link)
      if (n > libCount(level)) toast(t('linkBad'), 5000);
      else if (orMake) makeNew(level, true); else toast(t('loadFailed'), 4000);
    }
  }

  // Which of a level's library puzzles are under way, and which have been
  // solved or begun.
  function begunAt(level) {
    const all = new Set(R.inProgress(store.games).filter((o) => o.level === level && o.n).map((o) => o.n));
    // (the one on the board is written a moment after its last move)
    if (playing(game) && game.level === level && game.n && touched(game)) all.add(game.n);
    return all;
  }
  function takenAt(level) {
    const bits = solvedBits(level);
    const mine = begunAt(level);
    return (n) => !!(bits[(n - 1) >> 3] & (1 << ((n - 1) & 7))) || mine.has(n);
  }
  // The next puzzle of a level neither solved nor begun, in the library's
  // order (gentlest first), round the end; any at all when none is left.
  async function nextUnplayed(level, from) {
    await libIndex().catch(() => null);
    const count = libCount(level);
    return R.nextNumber(count, takenAt(level), from) || 1 + Math.floor(Math.random() * count);
  }
  // The one a new game takes: the next, or any, as the settings say.
  async function newNumber(level, from) {
    if (S().newFrom !== 'any') return nextUnplayed(level, from);
    await libIndex().catch(() => null);
    const count = libCount(level);
    return R.nextNumber(count, takenAt(level), 1, Math.random) || 1 + Math.floor(Math.random() * count);
  }

  // The library's index, for a puzzle that is to be opened: told of while it
  // takes its time. Whether it has come, or null when the player has gone on to
  // something else meanwhile, and nothing is to be opened any more.
  async function indexCame() {
    const mine = ++opening, done = meanwhile('loading');
    const came = await libIndex().then(() => true, () => false).finally(done);
    return mine === opening ? came : null;
  }
  // `from`: the number it is looked for from, of a game that goes on to the next.
  async function newAtLevel(level, from) {
    const came = await indexCame();
    if (came) openLibrary(level, await newNumber(level, from), null, true);
    else if (came === false) makeNew(level, true);
  }

  // ── Moves (SU_MOVES) ─────────────────────────────────────────────────────

  // Whether the board is still the one that something is about to be done to:
  // another tab may have gone on with it a moment ago.
  function still() {
    const g = game;
    return reread() && game === g;
  }
  // Nothing is done to a board that is covered: what changes it, or tells of
  // it, ends the pause first.
  function uncover() { if (paused) setPaused(false); }
  // A move made: its changes, and the notes' colours that go with them,
  // done on the board and kept for Undo.
  function act(changes, opts) {
    if (!game || game.done || !changes.length || !still()) return false;
    uncover();
    const ch = M.withMarks(game, changes);
    M.apply(game, ch);
    loose = true;
    noteTime(ch);
    game.undo.push(ch);
    if (game.undo.length > 500) game.undo.shift();
    game.redo = [];
    afterMove(ch, opts);
    return true;
  }
  // The digits that come and go, each with the second of the game's time it
  // did so: SU_PACE reads them when the game is solved. Too many for it to
  // tell anything (the time of a game played over and over), they go.
  function noteTime(ch, back) {
    tick();
    const at = Math.floor(game.elapsed / 1000);
    for (const [i, what, was, now] of ch) if (what === 'v') game.pace.push(at, i * 10 + (back ? was : now));
    if (game.pace.length > R.PACE_MAX) game.pace = [];
  }
  // The board made another position, as one move.
  const actTo = (next, opts) => act(M.diff(game, next), opts);

  function afterMove(changes, opts) {
    hint = null;
    card = null;
    const placed = changes.filter((c) => c[1] === 'v' && c[3]);
    for (const [i] of placed) reveal.add(i);
    if (placed.length && S().celebrate && !(opts && opts.quiet)) {
      for (const [i] of placed) for (const u of C.CELL_UNITS[i]) {
        if (C.UNITS[u].every((j) => game.values[j])) for (const j of C.UNITS[u]) flash.add(j);
      }
    }
    // (`again`: the digits have been there before, and have been counted)
    if (!(opts && opts.again)) for (const [i, , , d] of placed) {
      if (game.solution && game.solution[i] !== d && !game.givens[i]) game.mistakes++;
    }
    // a held digit is let go at its ninth: there is no room for another
    if (lock && placed.some((c) => c[3] === lock) && game.values.filter((v) => v === lock).length >= 9) lock = 0;
    renderAll();
    reveal = new Set();
    flash = new Set();
    checkDone();
    // a board filled by this move that is not solved: say so, as nothing
    // else would
    if (placed.length && !game.done && C.filled(game.values) === 81) sayFullWrong();
    save();
  }

  function setDigit(i, d) {
    if (game.done || game.givens[i]) return;
    const ch = [];
    if (game.values[i] === d) {
      ch.push([i, 'v', d, 0]);
    } else {
      ch.push([i, 'v', game.values[i], d]);
      if (game.notes[i]) ch.push([i, 'n', game.notes[i], 0]);
      if (S().autoNotes) {
        for (const j of C.PEERS[i]) if (!game.values[j] && (game.notes[j] & BIT[d])) ch.push([j, 'n', game.notes[j], game.notes[j] & ~BIT[d]]);
      }
    }
    act(ch);
  }
  function toggleNote(i, d) {
    if (game.done || game.values[i]) return;
    act([[i, 'n', game.notes[i], game.notes[i] ^ BIT[d]]]);
  }
  function eraseCell(i) {
    if (game.done || i < 0) return;
    if (mode === 'colour') { paintOn([i], 0); return; }
    if (game.givens[i]) return;
    if (game.values[i]) act([[i, 'v', game.values[i], 0]]);
    else if (game.notes[i]) act([[i, 'n', game.notes[i], 0]]);
    else if (game.colours[i]) act([[i, 'k', game.colours[i], 0]]);
  }
  // Several cells picked together: a digit notes it in all of them, a
  // colour paints them, Erase clears them; each is one step to undo.
  const multi = () => picks.size > 1;
  const notePicks = (d) => act(PK.notes(game.values, picks, game.notes, d), { quiet: true });
  function erasePicks() {
    if (mode === 'colour') paintOn(picks, 0);
    else act(PK.erase(game.values, game.givens, game.notes, game.colours, picks, mode), { quiet: true });
  }
  // Whether a press on the board may pick several cells: not with a digit
  // or a colour held (it goes in each cell tapped), nor while paused or
  // previewing.
  const canPick = () => !!game && !game.done && !preview && !paused && !lock && brush === null;

  // ── Colours ──────────────────────────────────────────────────────────────

  // A colour (0: none) on cells, or on the notes of the digit chosen in
  // them; off again where all of them have it.
  function paintOn(cells, k) {
    if (!game || game.done) return;
    const list = [...cells];
    if (!paint) { act(PK.colours(list, game.colours, k), { quiet: true }); return; }
    if (!list.some((i) => !game.values[i] && (game.notes[i] & BIT[paint]))) { if (k) toast(t('noNote', { d: paint })); return; }
    act(PK.noteColours(game.values, list, game.notes, game.marks, paint, k), { quiet: true });
  }
  // A colour pressed: on the cells picked; with none picked it is held, and
  // goes on each cell tapped, until it is pressed again.
  function pressColour(k) {
    if (!game || game.done || preview) return;
    if (multi()) { paintOn(picks, k); return; }
    if (sel >= 0 && brush === null) { paintOn([sel], k); return; }
    brush = brush === k ? null : k;
    if (brush !== null) sel = -1;
    renderAll();
  }
  // What the colours go on: the cells (0), or the notes of a digit.
  function setPaint(d) {
    paint = d;
    renderAll();
  }
  function clearColours() {
    const next = M.copy(game);
    next.colours.fill(0);
    next.marks.fill(0);
    actTo(next, { quiet: true });
  }
  // Ctrl or Command and a click: a cell in or out of the cells picked.
  function pickToggle(i) {
    const set = multi() ? new Set(picks) : new Set(sel >= 0 ? [sel] : []);
    if (set.has(i)) set.delete(i); else set.add(i);
    if (set.size > 1) { picks = set; sel = set.has(i) ? i : [...set].pop(); }
    else { picks = new Set(); sel = set.size ? [...set][0] : -1; }
    renderAll();
  }

  function undo() {
    if (!game || !game.undo.length || game.done || !still()) return;
    uncover();
    const ch = game.undo.pop();
    M.apply(game, ch, true);
    loose = true;
    noteTime(ch, true);
    game.redo.push(ch);
    hint = null; card = null;
    renderAll();
    save();
  }
  function redo() {
    if (!game || !game.redo.length || game.done || !still()) return;
    uncover();
    const ch = game.redo.pop();
    M.apply(game, ch);
    loose = true;
    noteTime(ch);
    game.undo.push(ch);
    hint = null; card = null;
    renderAll();
    save();
  }

  function fillNotes() {
    if (!game || game.done) return;
    const cands = C.candidates(game.values);
    const ch = [];
    for (let i = 0; i < 81; i++) if (!game.values[i] && game.notes[i] !== cands[i]) ch.push([i, 'n', game.notes[i], cands[i]]);
    act(ch, { quiet: true });
  }
  function clearNotes() {
    const ch = [];
    for (let i = 0; i < 81; i++) if (game.notes[i]) ch.push([i, 'n', game.notes[i], 0]);
    act(ch, { quiet: true });
  }

  function checkDone() {
    if (!game || game.done) return;
    for (let i = 0; i < 81; i++) if (!game.values[i]) return;
    if (C.conflicts(game.values).size) return;
    if (game.solution && game.unique) { for (let i = 0; i < 81; i++) if (game.values[i] !== game.solution[i]) return; }
    finish();
  }

  function finish() {
    tick();
    if (!still()) return;
    game.done = true;
    // what the time is beside the level's earlier ones, for the card
    game.judged = game.revealed || game.over ? null : R.addSolved(store, serialise(game), Date.now());
    // unless somebody has gone on with it, or begun it anew, elsewhere
    if (keptBoard(game.id) === basis) delete store.games[game.id];
    store.current = null;
    lock = 0; brush = null; mode = 'pen';
    sleepOK();
    keepAll();
    copyNow();
    SAFE.askToLast();
    noteDone();
    renderAll();
    // a wave across the board, then the card, if this game is still there
    const g = game;
    const last = sel >= 0 ? sel : 40;
    board.cells.forEach((el, i) => {
      const dist = Math.abs(C.ROW[i] - C.ROW[last]) + Math.abs(C.COL[i] - C.COL[last]);
      el.style.animationDelay = `${dist * 45}ms`;
      el.classList.add('is-flash');
    });
    waveTimers = [
      setTimeout(stopWave, 1500),
      setTimeout(() => { if (game === g && view === 'game') showSolved(); }, g.revealed ? 200 : 900),
    ];
  }
  let waveTimers = [];
  // The wave and the card on its way stopped, when another game comes.
  function stopWave(all) {
    if (all) for (const x of waveTimers) clearTimeout(x);
    for (const el of board.cells) { el.classList.remove('is-flash'); el.style.animationDelay = ''; }
  }

  function showSolved() {
    if (!game) return;
    const d = $('su-solved');
    $('su-solved-title').textContent = game.revealed ? t('showSolution') : t('solved');
    $('su-solved-what').textContent = game.revealed ? t('revealedWhat') : `${t('solvedWhat', { name: gameTitle(game), time: fmtTime(game.elapsed) })}${game.over ? ` ${t('solvedElsewhere')}` : ''}`;
    const stats = $('su-solved-stats');
    stats.textContent = '';
    for (const [k, v] of [['timeShort', fmtTime(game.elapsed)], ['mistakes', game.mistakes], ['hintsUsed', game.hints]]) {
      const div = document.createElement('div');
      const dt = document.createElement('dt'); dt.textContent = t(k);
      const dd = document.createElement('dd'); dd.textContent = String(v);
      div.append(dt, dd);
      stats.appendChild(div);
    }
    stats.hidden = game.revealed;
    const best = $('su-solved-best');
    const j = game.judged;
    if (j && game.level) {
      const level = levelName(game.level);
      best.textContent = j.how === 'first' ? t('firstAtLevel', { level })
        : j.how === 'best' ? t('newBest', { level, before: fmtTime(j.before) })
          : t('bestAvg', { level, best: fmtTime(j.best), avg: fmtTime(j.avg) });
      best.classList.toggle('is-best', j.how === 'best');
      best.hidden = false;
    } else best.hidden = true;
    // beside the time that came with the link, in whole seconds as it did
    const beat = $('su-solved-beat');
    beat.hidden = !game.beat || game.revealed;
    if (game.beat) {
      const by = game.beat - Math.max(1, Math.floor(game.elapsed / 1000));
      const time = fmtTime(game.beat * 1000);
      beat.textContent = by > 0 ? t('beatWon', { time, by: fmtTime(by * 1000) }) : by < 0 ? t('beatLost', { time }) : t('beatEven', { time });
      beat.classList.toggle('is-best', by > 0);
    }
    $('su-solved-share').hidden = game.revealed;
    const back = game.revealed ? null : PACE.look(game.givens, game.pace, game.solution, Math.floor(game.elapsed / 1000));
    $('su-lookback').hidden = !back;
    openDialog(d);
    if (back) lookBack(back);
  }
  // Looking back on the game (SU_PACE): the digits as they came in, a stair of
  // them against the time, with the longest stop marked and told of, and the
  // technique that would have been the way on from there.
  let looked = null;
  function lookBack(back) {
    const { line, end, all, stop } = back, host = $('su-lookback-chart'), W = Math.max(200, host.clientWidth), H = 74, low = H - 16;
    const x = (s) => (1 + (W - 2) * s / end).toFixed(1), y = (share) => (low - (low - 6) * share).toFixed(1);
    let stair = `M${x(0)},${y(0)}`;
    for (const [at, share] of line.slice(1)) stair += `H${x(at)}V${y(share)}`;
    stair += `H${x(end)}`;
    const clock = (s) => fmtTime(s * 1000);
    host.style.setProperty('--lv', game.level ? LV_COLOUR(game.level) : 'var(--accent-line)');
    host.innerHTML = `<svg viewBox="0 0 ${W} ${H}" width="${W}" height="${H}">${stop ? `<rect class="su-lookback-stop" x="${x(stop.from)}" y="2" width="${Math.max(2, x(stop.to) - x(stop.from)).toFixed(1)}" height="${low - 2}" rx="3"/>` : ''}`
      + `<line class="su-chart-grid is-base" x1="0" x2="${W}" y1="${low}" y2="${low}"/><path class="su-lookback-fill" d="${stair}V${y(0)}Z"/><path class="su-lookback-line" d="${stair}"/>`
      + `<line class="su-lookback-at" y1="2" y2="${low}" hidden/><text class="su-chart-axis" x="0" y="${H - 3}">${clock(0)}</text><text class="su-chart-axis" x="${W}" y="${H - 3}" text-anchor="end">${clock(end)}</text><text class="su-lookback-read" y="${H - 3}" text-anchor="middle"></text></svg>`;
    looked = { line, end, W, all };
    $('su-lookback-text').textContent = !stop ? t('noStop') : `${t('stopTold', { time: clock(stop.secs), n: stop.left })}${stop.step ? ` ${t('stopWay', { tech: techName(stop.step.t, stop.step) })}` : ''}`;
    const lesson = stop && stop.step ? LS.OF_TECH[stop.step.t] : null, b = $('su-lookback-lesson');
    b.hidden = !lesson;
    b.dataset.lesson = lesson || '';
  }
  // The time under a pointer, and how much was left then.
  function lookBackAt(e) {
    const host = $('su-lookback-chart'), at = host.querySelector('.su-lookback-at'), read = host.querySelector('.su-lookback-read');
    if (!looked || !at) return;
    const r = host.getBoundingClientRect(), s = (e.clientX - r.left) / r.width * looked.end, off = e.type === 'pointerleave' || s < 0 || s > looked.end;
    at.toggleAttribute('hidden', off);
    read.textContent = off ? '' : t('digitsLeft', { time: fmtTime(s * 1000), n: Math.round(looked.all * (1 - looked.line.filter((p) => p[0] <= s).pop()[1])) });
    const px = e.clientX - r.left;
    at.setAttribute('x1', px); at.setAttribute('x2', px);
    read.setAttribute('x', Math.max(86, Math.min(looked.W - 86, px)));
  }

  // The result of a game solved, with the address that opens its puzzle
  // and gives its time to beat: shared by the device's own sharing where
  // there is one, else copied.
  async function shareResult() {
    const g = game;
    if (!g || !g.done) return;
    const hints = !g.hints ? t('noHintsUsed') : g.hints === 1 ? t('oneHint') : t('nHints', { n: g.hints });
    const text = t('resultText', { name: gameTitle(g), time: fmtTime(g.elapsed), hints });
    const url = pageUrl + R.linkOf(Object.assign({}, g, { givensText: C.format(g.givens) }), Math.max(1, Math.floor(g.elapsed / 1000)));
    if (navigator.share) {
      try { await navigator.share({ title: t('sudoku'), text, url }); return; } catch (e) { if (e && e.name === 'AbortError') return; }
    }
    copyText(`${text} ${url}`, t('resultCopied'));
  }

  // ── Timer ────────────────────────────────────────────────────────────────

  // The time runs while the game is in view: not paused, not behind another
  // tab, and not with a dialog (Help, Settings, Print) over it. A gap
  // between two ticks counts for 5 s at most, so that a computer that slept
  // with the page open does not add its night.
  const GAP = 5000;
  const running = () => !!game && !game.done && !paused && view === 'game' && !document.hidden && !document.querySelector('dialog[open]');
  function tick() {
    const now = performance.now(), slept = lastTick && now - lastTick > 60e3;
    if (lastTick && running()) game.elapsed += Math.min(GAP, now - lastTick);
    lastTick = now;
    drawTime();
    sameDay();
    if (awakeUntil && now > awakeUntil) sleepOK();
    if (slept) stir(); else if (S().idle && running() && now - stirred.at > IDLE.ms) idled();
  }
  // A game left on the screen with nobody at it pauses by itself (a setting)
  // when nothing has been touched for ten minutes, and its time is what it was
  // then: unless its player was there all along, and says so.
  const IDLE = { ms: 10 * 60e3 };
  let stirred = { at: 0, elapsed: 0 }, idle = 0;      // the last touch, and the game's time then; the time not counted
  function stir() { stirred.at = performance.now(); stirred.elapsed = game ? game.elapsed : 0; }
  function idled() {
    const more = Math.max(0, game.elapsed - stirred.elapsed);
    game.elapsed -= more;
    stir();
    setPaused(true);
    idle = more;
    for (const id of ['su-idled', 'su-idled-count']) $(id).hidden = false;
    say(t('idled'), document.body);
    save();
  }
  function drawTime() {
    if (!game) return;
    const tx = fmtTime(game.elapsed);
    for (const id of ['su-time', 'su-time2']) if ($(id).textContent !== tx) $(id).textContent = tx;
  }
  function setPaused(p) {
    if (!game || game.done) p = false;
    tick();
    if (!p) stir();
    paused = p;
    idle = 0;
    $('su-paused').hidden = !p;
    for (const id of ['su-idled', 'su-idled-count']) $(id).hidden = true;
    $('su-timer').querySelector('.su-timer-icon').innerHTML = p ? ICONS.play : ICONS.pause;
    for (const btn of [$('su-timer'), $('su-timer2')]) { btn.dataset.tLabel = p ? 'resumeTitle' : 'pause'; label(btn); }
    renderBoard();
    if (p) sleepOK(); else keepAwake();
  }

  // ── The screen ───────────────────────────────────────────────────────────

  // A phone turns its screen off while its owner thinks. During a game it
  // is asked to leave it on (a setting), until ten minutes have gone by
  // without a press or a key.
  const AWAKE_MS = 600000;
  let wakeLock = null, awakeUntil = 0;
  const wantsAwake = () => S().awake && !!game && !game.done && !paused && view === 'game' && !document.hidden;
  async function keepAwake() {
    if (!wantsAwake()) { sleepOK(); return; }
    awakeUntil = performance.now() + AWAKE_MS;
    if (wakeLock || !navigator.wakeLock) return;
    wakeLock = 'asked';
    let mine = null;
    try { mine = await navigator.wakeLock.request('screen'); } catch (e) { /* not given: the screen may go dark */ }
    // let go of meanwhile (paused, solved, another view)
    if (mine && !awakeUntil) { mine.release().catch(() => {}); mine = null; }
    wakeLock = mine;
    if (mine) mine.addEventListener('release', () => { if (wakeLock === mine) wakeLock = null; });
  }
  function sleepOK() {
    awakeUntil = 0;
    if (wakeLock && wakeLock !== 'asked') { const w = wakeLock; wakeLock = null; w.release().catch(() => {}); }
  }

  // ── Drawing the game ─────────────────────────────────────────────────────

  let board = null;
  function cellWords(i, d, given, notes) {
    const r = C.ROW[i] + 1, c = C.COL[i] + 1;
    let s = t('wordsCell', { r, c }) + ', ';
    if (d) s += d + (given ? ', ' + t('wordsGiven') : '');
    else s += notes ? t('wordsNotes', { list: DIGITS[notes].join(' ') }) : t('wordsEmpty');
    return s;
  }

  function wrongCells() {
    const out = new Set();
    if (!game.solution) return out;
    for (let i = 0; i < 81; i++) if (game.values[i] && !game.givens[i] && game.values[i] !== game.solution[i]) out.add(i);
    return out;
  }

  // What Check the board marked and is still there: a digit changed since,
  // or gone, is no longer marked.
  function wrongMarked() {
    const out = new Set();
    for (const [i, d] of wrongShown) if (game.values[i] === d) out.add(i);
    return out;
  }
  // The digit shown wherever it stands or is noted: the one held, the one
  // whose notes take the colours, or that of the cell picked.
  function focusDigit() {
    if (lock) return lock;
    if (mode === 'colour' && paint) return paint;
    return S().same && sel >= 0 && !multi() ? game.values[sel] : 0;
  }
  // The cells shaded while a digit is held: those whose notes leave it out,
  // and with the setting on every one where it cannot go.
  function shaded() {
    if (!lock) return null;
    const out = new Set();
    for (let i = 0; i < 81; i++) {
      const d = game.values[i];
      if (d) { if (S().shade && d !== lock) out.add(i); }
      else if (game.notes[i] && !(game.notes[i] & BIT[lock])) out.add(i);
      else if (S().shade && C.PEERS[i].some((j) => game.values[j] === lock)) out.add(i);
    }
    return out;
  }
  const NO_COLOURS = new Uint8Array(81), NO_NOTES = new Uint16Array(81);

  function renderBoard() {
    if (!board || !game) return;
    if (preview) {
      board.update({
        values: preview.values, givens: game.givens, notes: preview.noted ? preview.notes : NO_NOTES, colours: NO_COLOURS,
        selected: -1, hint: { step: preview.step, level: 4 }, refs, coords: true,
      });
      return;
    }
    const m = S().mistakes;
    const wrong = m === 'show' ? wrongCells() : wrongMarked();
    const conflicts = m === 'never' ? new Set() : C.conflicts(game.values);
    // where a hint tints cells, nothing else does
    const drawn = !!hint && !paused && hint.level >= 2;
    board.update({
      values: game.values, givens: game.givens, notes: game.notes, colours: game.colours, marks: game.marks,
      selected: paused ? -1 : sel, picked: paused ? null : picks, quiet: drawn, focus: paused || drawn ? 0 : focusDigit(),
      peers: S().peers && !drawn, same: S().same && !drawn, dim: paused || drawn ? null : shaded(),
      wrong, conflicts, hint: hint && !paused ? { step: hint.step, level: hint.level } : null, refs,
      reveal, flash, coords: S().coords || !!hint,
    });
  }

  function renderPad() {
    const counts = new Array(10).fill(0);
    if (game) for (let i = 0; i < 81; i++) if (game.values[i]) counts[game.values[i]]++;
    for (const key of $('su-pad').children) {
      const d = +key.dataset.d;
      const left = 9 - counts[d];
      key.classList.toggle('is-done', left <= 0);
      key.classList.toggle('is-lock', lock === d);
      key.querySelector('small').textContent = left > 0 ? String(left) : '';
      key.setAttribute('aria-pressed', String(lock === d));
    }
    // the keys keep their room under the colours, so that nothing moves
    const colour = mode === 'colour';
    $('su-pad').classList.toggle('is-off', colour);
    $('su-colours').hidden = !colour;
    for (const b of $('su-paint').children) {
      const on = +b.dataset.paint === paint;
      b.setAttribute('aria-checked', String(on));
      b.tabIndex = on ? 0 : -1;
    }
    for (const b of $('su-swatches').querySelectorAll('.su-swatch')) b.setAttribute('aria-pressed', String(brush === +b.dataset.k));
  }

  function renderTools() {
    if (!game) return;
    $('su-undo').disabled = !game.undo.length || game.done;
    $('su-redo').disabled = !game.redo.length || game.done;
    $('su-notes').setAttribute('aria-pressed', String(mode === 'notes'));
    $('su-notes-state').textContent = mode === 'notes' ? t('notesOn') : t('notesOff');
    $('su-colour').setAttribute('aria-pressed', String(mode === 'colour'));
    // (of a game that is solved nothing can be changed)
    for (const id of ['su-hintbtn', 'su-erase', 'su-notes', 'su-colour', 'su-fillnotes']) $(id).disabled = game.done;
    const filled = C.filled(game.values), given = C.filled(game.givens);
    $('su-progress-bar').style.width = `${Math.round(100 * (filled - given) / Math.max(1, 81 - given))}%`;
    // with several cells picked, a digit is a note in each
    $('su').classList.toggle('notes-mode', mode === 'notes' || multi());
    $('su').classList.toggle('colour-mode', mode === 'colour');
  }

  function renderHeader() {
    if (!game) return;
    for (const chip of [$('su-level-chip'), $('su-level-chip2')]) {
      chip.textContent = game.level ? levelName(game.level) : '';
      chip.style.setProperty('--chip', game.level ? LV_COLOUR(game.level) : '');
    }
    $('su-play').style.setProperty('--chip', game.level ? LV_COLOUR(game.level) : '');
    if (view === 'game') setTitle(barTitle(game));
    drawTime();
    $('su-timer').classList.toggle('is-hidden', !S().timer);
    $('su-timer2').classList.toggle('is-hidden', !S().timer);
  }

  function renderAll() {
    renderBoard();
    renderPad();
    renderTools();
    renderHeader();
    renderHint();
  }

  // ── Input ────────────────────────────────────────────────────────────────

  // A digit pressed. With a cell picked it goes in the cell, with several it
  // is a note in each; with none, or a clue, it is held and goes in each
  // cell tapped. `other`: a note while digits are written, a digit while
  // notes are (the key held down; Shift is always a note).
  function press(d, other) {
    if (!game || game.done || preview) return;
    uncover();
    if (multi()) { notePicks(d); return; }
    if (takesDigit()) {
      if ((mode === 'notes') !== !!other) toggleNote(sel, d); else setDigit(sel, d);
      return;
    }
    lock = lock === d ? 0 : d;
    if (lock) sel = -1;
    renderAll();
  }
  // Whether a digit pressed now goes in the cell picked.
  const takesDigit = () => !!game && !game.done && !preview && !lock && !multi() && sel >= 0 && !game.givens[sel];

  function tapCell(i, ev) {
    if (!game || game.done || preview) return;
    uncover();
    picks = new Set();
    if (mode === 'colour') {
      if (brush !== null) paintOn([i], brush); else { sel = i; renderAll(); }
      return;
    }
    if (lock) {
      // a clue tapped is another digit taken up
      if (game.givens[i]) { lock = game.givens[i]; renderAll(); return; }
      const asNote = mode === 'notes' || (ev && (ev.shiftKey || ev.altKey));
      if (asNote) toggleNote(i, lock); else setDigit(i, lock);
      return;
    }
    // a fine pointer on a note's place, in notes mode, toggles that note
    if (mode === 'notes' && ev && ev.pointerType === 'mouse' && !game.values[i]) {
      const d = noteAt(i, ev);
      if (d && sel === i) { toggleNote(i, d); return; }
    }
    sel = i;
    renderAll();
  }
  function noteAt(i, ev) {
    const r = board.cellRect(i);
    const x = Math.floor((ev.clientX - r.left) / r.width * 3), y = Math.floor((ev.clientY - r.top) / r.height * 3);
    if (x < 0 || x > 2 || y < 0 || y > 2) return 0;
    return y * 3 + x + 1;
  }

  // The arrow keys go from cell to cell, with nothing held.
  function move(dr, dc, jump) {
    picks = new Set();
    lock = 0;
    brush = null;
    if (sel < 0) {
      // from the cell the keyboard is on, if it is on the board
      const a = document.activeElement;
      sel = a && a.dataset && a.dataset.cell !== undefined && board.root.contains(a) ? +a.dataset.cell : 40;
      renderAll();
      return;
    }
    let r = C.ROW[sel], c = C.COL[sel];
    for (let k = 0; k < 9; k++) {
      r = (r + dr + 9) % 9;
      c = (c + dc + 9) % 9;
      if (!jump || !game.values[r * 9 + c]) break;
    }
    sel = r * 9 + c;
    renderAll();
  }

  function onKey(e) {
    if (e.defaultPrevented) return;
    const tag = (e.target && e.target.tagName) || '';
    if (/INPUT|TEXTAREA|SELECT/.test(tag)) return;
    if (document.querySelector('dialog[open]')) return;
    // the button the keyboard is on takes these keys itself, and a link Enter
    if ((e.key === ' ' || e.key === 'Enter') && e.target.closest && e.target.closest(e.key === ' ' ? 'button, summary' : 'button, summary, a[href]')) return;
    if (!$('su-menu').hidden) {
      if (e.key === 'Escape') { closeMenu(true); e.preventDefault(); }
      else if (/^(?:ArrowDown|ArrowUp|Home|End)$/.test(e.key)) { e.preventDefault(); menuStep(e.key); }
      return;
    }
    // with Ctrl or Command, and Alt with an arrow (Back and Forward), a key is
    // the browser's; Undo and Redo are the board's own
    const k = e.key;
    const mod = e.metaKey || e.ctrlKey || (e.altKey && /^Arrow/.test(k));
    if (undoToast && view !== 'game' && (e.metaKey || e.ctrlKey) && !e.shiftKey && /^z$/i.test(k)) { e.preventDefault(); doToast(); return; }
    if (k === '?' && !e.metaKey && !e.ctrlKey) { e.preventDefault(); openHelp('keys'); return; }
    if (view === 'create') { if (!mod) createKey(e); return; }
    if (view === 'lesson' && practice) { if (!mod) practiceKey(e); return; }
    if (view === 'first' && first) { if (!mod) firstKey(e); return; }
    if (view === 'import' && review) { if (!mod) reviewKey(e); return; }
    if (view !== 'game' || !game) return;
    if (pathOpen()) { if (!mod && pathKey(k)) e.preventDefault(); return; }
    if (mod && (k === 'z' || k === 'Z')) { e.preventDefault(); if (e.shiftKey) redo(); else undo(); return; }
    if (mod && (k === 'y' || k === 'Y')) { e.preventDefault(); redo(); return; }
    if (mod) return;
    const digit = digitOf(e);
    if (digit > 0) {
      e.preventDefault();
      uncover();
      if (mode === 'colour') { if (shifted(e)) setPaint(paint === digit ? 0 : digit); else if (digit <= 6) pressColour(digit); return; }
      press(digit, mode !== 'notes' && (shifted(e) || e.altKey));
      return;
    }
    switch (k) {
      case 'ArrowUp': e.preventDefault(); move(-1, 0, e.shiftKey); return;
      case 'ArrowDown': e.preventDefault(); move(1, 0, e.shiftKey); return;
      case 'ArrowLeft': e.preventDefault(); move(0, -1, e.shiftKey); return;
      case 'ArrowRight': e.preventDefault(); move(0, 1, e.shiftKey); return;
      case 'Home': e.preventDefault(); if (sel >= 0) { picks = new Set(); sel = C.ROW[sel] * 9; renderAll(); } return;
      case 'End': e.preventDefault(); if (sel >= 0) { picks = new Set(); sel = C.ROW[sel] * 9 + 8; renderAll(); } return;
      case 'Backspace': case 'Delete': case '0': e.preventDefault(); if (multi()) erasePicks(); else eraseCell(sel); return;
      case ' ': case 'n': case 'N': e.preventDefault(); setMode(mode === 'notes' ? 'pen' : 'notes'); return;
      case 'c': case 'C': e.preventDefault(); setMode(mode === 'colour' ? 'pen' : 'colour'); return;
      case 'h': case 'H': e.preventDefault(); askHint(); return;
      case 'p': case 'P': e.preventDefault(); setPaused(!paused); return;
      case 'f': case 'F': e.preventDefault(); fillNotes(); return;
      case 'Escape':
        e.preventDefault();
        if (hint || card) closeHint();
        else if (multi()) { picks = new Set(); renderAll(); }
        else if (brush !== null) { brush = null; renderAll(); }
        else if (lock) { lock = 0; renderAll(); }
        else if (sel >= 0) { sel = -1; renderAll(); }
        else if (mode !== 'pen') setMode('pen');
        return;
      case 'Enter': if (hint) { e.preventDefault(); if (hint.level < 4) moreHint(); else applyHint(); } return;
      default:
    }
  }

  function setMode(m) {
    if (!game || game.done) return;
    mode = m;
    if (m === 'colour') lock = 0; else brush = null;
    renderAll();
  }

  // ── Hints ────────────────────────────────────────────────────────────────

  function effectiveCands() {
    const rule = C.candidates(game.values);
    const out = new Uint16Array(81);
    for (let i = 0; i < 81; i++) if (!game.values[i]) out[i] = game.notes[i] ? rule[i] & game.notes[i] : rule[i];
    return out;
  }
  // What each cell can have, for digits that are to be placed by it alone: the
  // player's notes when every empty cell has some and its right digit is among
  // them, else what the rule leaves. A few notes made by hand (a digit in the
  // two cells of a box that can have it) are not all there is for their cells:
  // taken for that, they put wrong digits in, or tell which of the two is right.
  function placingCands() {
    const whole = game.values.every((v, i) => v || (game.notes[i] & BIT[game.solution[i]]));
    return whole ? effectiveCands() : C.candidates(game.values);
  }

  function computeHint() {
    const v = game.values, sol = game.solution;
    if (sol) {
      for (let i = 0; i < 81; i++) {
        if (v[i] && !game.givens[i] && v[i] !== sol[i]) return { t: 'mistake', place: [], elim: [], hl: { cells: [i], units: [18 + C.BOX[i]] }, x: { cell: i, digit: v[i] } };
      }
      for (let i = 0; i < 81; i++) {
        if (!v[i] && game.notes[i] && !(game.notes[i] & BIT[sol[i]])) return { t: 'missingNote', place: [], elim: [], hl: { cells: [i], units: [18 + C.BOX[i]] }, x: { cell: i, digit: sol[i] } };
      }
    }
    // a note that clashes with a placed digit (typed by hand, or left while
    // notes were not tidied) is worth clearing before anything else
    const rule = C.candidates(v);
    const stale = [];
    for (let i = 0; i < 81; i++) if (!v[i] && game.notes[i] & ~rule[i]) for (const d of DIGITS[game.notes[i] & ~rule[i]]) stale.push([i, d]);
    if (stale.length) return { t: 'staleNote', place: [], elim: stale, hl: { cells: [...new Set(stale.map((e) => e[0]))] }, x: {} };
    const s = L.makeState(v, effectiveCands());
    if (L.isSolved(s)) return null;
    return L.nextStep(s, { best: true, solution: sol, unique: game.unique });
  }

  function hintState() { return L.makeState(game.values, effectiveCands()); }

  function askHint() {
    if (!game || game.done || preview || !still()) return;
    uncover();
    if (hint) { moreHint(); return; }
    const step = computeHint();
    if (!step) { toast(t('noHint')); return; }
    card = null;
    hint = { step, level: S().hintStyle === 'all' ? 4 : 1, state: hintState() };
    // the lessons begin with what has been asked for most
    const id = LS.OF_TECH[step.t];
    if (countHint(step.t + JSON.stringify(step.place) + JSON.stringify(step.elim)) && id) store.asked[id] = (store.asked[id] || 0) + 1;
    renderAll();
    keepAll();
  }
  // Help taken is counted once, however often it is looked at again.
  function countHint(key) {
    if (!game || game.done || game.hinted[key]) return false;
    game.hinted[key] = 1;
    game.hints++;
    return true;
  }
  function moreHint() {
    if (!hint) return;
    uncover();
    hint.level = Math.min(4, hint.level + 1);
    renderAll();
  }
  function closeHint() {
    hint = null;
    card = null;
    renderAll();
  }

  // A step done on a position. What it removes goes out of the notes (a
  // cell without any gets what the rule leaves it first, so that it shows),
  // and its digits are placed.
  function doStepOn(p, st) {
    if (st.t === 'mistake') { p.values[st.x.cell] = 0; return; }
    if (st.t === 'missingNote') { p.notes[st.x.cell] |= BIT[st.x.digit]; return; }
    const rule = C.candidates(p.values);
    for (const [i, d] of st.elim) {
      if (p.values[i]) continue;
      p.notes[i] = (p.notes[i] || rule[i]) & ~BIT[d];
    }
    for (const [i, d] of st.place) if (!p.values[i]) M.place(p, i, d, S().autoNotes);
  }
  function applyHint() {
    if (!hint || !game || game.done) return;
    const st = hint.step;
    const next = M.copy(game);
    doStepOn(next, st);
    hint = null;
    if (st.place.length === 1) { sel = st.place[0][0]; picks = new Set(); lock = 0; }
    if (!actTo(next)) renderAll();
  }

  // The words of a step together: the pattern, and what comes of it.
  const wholeWords = (step, state) => [3, 4].map((l) => X.hint(step, l, lang, state).text).filter((s, k, a) => s && a.indexOf(s) === k).join('\n');

  // How far something told step by step has come: a dot lit for each.
  function lightDots(id, n) { [...$(id).children].forEach((dot, k) => dot.classList.toggle('on', k < n)); }

  // The hint, or in its place a card ({ title, text, buttons }) about the
  // board's mistakes.
  function renderHint() {
    const box = $('su-hint');
    box.hidden = !!preview || !(hint || card);
    if (box.hidden) { box.dataset.said = ''; if (!preview) refs = null; return; }
    const extra = $('su-hint-extra');
    const buttons = card ? card.buttons : hint.step.t === 'mistake' ? [[t('wrongBack'), backBeforeWrong]] : [];
    if (hint) {
      const h = X.hint(hint.step, hint.level, lang, hint.state);
      sayHint(h.title, hint.level === 4 && S().hintStyle === 'all' ? wholeWords(hint.step, hint.state) : h.text);
      lightDots('su-hint-steps', hint.level);
      $('su-hint-steps').setAttribute('title', t('hintCount', { n: hint.level }));
      // at the last step there is no more, but the button stays: gone, it
      // would leave its place, and the next tap, to Do it
      const last = hint.level >= 4;
      $('su-hint-more').hidden = last && S().hintStyle === 'all';
      $('su-hint-more').setAttribute('aria-disabled', String(last));
      $('su-hint-apply').hidden = hint.level < 2;
      $('su-hint-lesson').hidden = !LS.OF_TECH[hint.step.t];
    } else sayHint(card.title, card.text);
    $('su-hint-steps').hidden = !hint;
    $('su-hint-actions').hidden = !hint;
    extra.textContent = '';
    extra.hidden = !buttons.length;
    for (const [label, fn, primary] of buttons) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'su-btn' + (primary ? ' su-btn-go' : '');
      b.textContent = label;
      b.addEventListener('click', fn);
      extra.appendChild(b);
    }
  }
  // Only words that are new are written, so that the ones there keep what
  // is pointed at in them and are not read out again.
  function sayHint(title, text) {
    const box = $('su-hint');
    const key = `${title}\n${text}`;
    if (box.dataset.said === key) return;
    box.dataset.said = key;
    refs = null;
    $('su-hint-title').textContent = title;
    setRich($('su-hint-text'), text);
    box.scrollTop = 0;
  }

  // Text with **bold**, a new line at a line break, and the cells and units
  // it names marked, so that they can be pointed at.
  function setRich(el, text) {
    el.textContent = '';
    String(text).split(/(\*\*.*?\*\*|\n)/).forEach((p) => {
      if (!p) return;
      if (p === '\n') { el.appendChild(document.createElement('br')); return; }
      const bold = /^\*\*(.*)\*\*$/.exec(p);
      const into = bold ? el.appendChild(document.createElement('b')) : el;
      for (const part of X.refs(bold ? bold[1] : p)) {
        if (!part.cells) { into.appendChild(document.createTextNode(part.text)); continue; }
        const s = document.createElement('span');
        s.className = 'su-ref';
        s.dataset.cells = part.cells.join(' ');
        s.textContent = part.text;
        into.appendChild(s);
      }
    });
  }
  // A name in the words rings its cells on the board: while a mouse is over
  // it, or from one tap to the next.
  function wireNames(host, draw) {
    const point = (el) => {
      for (const x of host.querySelectorAll('.su-ref.is-on')) x.classList.remove('is-on');
      refs = el ? new Set(el.dataset.cells.split(' ').map(Number)) : null;
      if (el) el.classList.add('is-on');
      draw();
    };
    const named = (e) => (e.target.closest ? e.target.closest('.su-ref') : null);
    host.addEventListener('pointerover', (e) => { if (e.pointerType === 'mouse' && named(e)) point(named(e)); });
    host.addEventListener('pointerout', (e) => { if (e.pointerType === 'mouse' && named(e)) point(null); });
    host.addEventListener('pointerup', (e) => {
      if (e.pointerType === 'mouse') return;
      const el = named(e);
      if (el) point(el.classList.contains('is-on') ? null : el); else if (refs) point(null);
    });
  }

  // ── Mistakes ─────────────────────────────────────────────────────────────

  // Marks the digits that are wrong, and says what can be done about them.
  function checkBoard() {
    if (!game || game.done || !game.solution) return;
    uncover();
    const bad = M.wrong(game.values, game.solution);
    const one = bad.length === 1 ? 'One' : '';
    wrongShown = new Map(bad.map((i) => [i, game.values[i]]));
    hint = null;
    card = bad.length ? {
      title: t('wrongTitle' + one, { n: bad.length }), text: t('wrongText' + one),
      buttons: [[t('wrongTake' + one), takeWrong], [t('wrongBack'), backBeforeWrong, true]],
    } : null;
    if (!bad.length) toast(t('checkOk'));
    renderAll();
  }
  function takeWrong() {
    actTo(M.withoutWrong(game, game.solution), { quiet: true });
  }
  // The board as it last was with no wrong digit on it: one move, so that
  // Undo brings back what came after.
  function backBeforeWrong() {
    const r = M.beforeWrong(game, game.undo, game.solution);
    if (!r) { takeWrong(); toast(t('wrongTaken'), 5000); return; }
    actTo(r.position, { quiet: true });
    toast(r.moves === 1 ? t('wentBackOne') : t('wentBack', { n: r.moves }), 5000);
  }
  // Every cell filled and the puzzle not solved.
  function sayFullWrong() {
    card = { title: t('fullWrong'), text: game.unique ? t('fullWrongText') : '', buttons: game.unique ? [[t('showWrong'), checkBoard], [t('wrongBack'), backBeforeWrong, true]] : [] };
    renderHint();
  }

  // ── The menu ─────────────────────────────────────────────────────────────

  let menuAnchor = null;
  const MENU_ITEMS = '.su-menu-item:not(:disabled, [hidden])';
  function openMenu(anchor) {
    const menu = $('su-menu'), over = !game || game.done;
    menuAnchor = anchor;
    menu.hidden = false;
    // what there is to do in it: a game that is solved has its result to show, and nothing to change
    const item = (act) => menu.querySelector(`[data-act="${act}"]`);
    item('result').hidden = !(game && game.done);
    for (const act of ['fillNotes', 'clearNotes', 'save']) item(act).disabled = over;
    for (const act of ['check', 'solve', 'singles']) item(act).disabled = over || !game.solution;
    item('back').disabled = over || !game.save;
    item('redo').disabled = over || !game.redo.length;
    item('reveal').disabled = over || sel < 0 || !!game.values[sel] || !game.solution;
    item('clearColours').disabled = over || !(game.colours.some(Boolean) || game.marks.some(Boolean));
    placeMenu();
    const first = menu.querySelector(MENU_ITEMS);
    if (first) first.focus({ preventScroll: true });
  }
  // Under its button, wherever that is now: a phone that is turned has it in
  // another place, or another button for it.
  function placeMenu() {
    const menu = $('su-menu'), both = [$('su-menubtn'), $('su-menubtn2')];
    if (menu.hidden) return;
    menuAnchor = [menuAnchor, ...both].find((b) => b.getClientRects().length);
    if (!menuAnchor) { closeMenu(); return; }
    for (const b of both) b.setAttribute('aria-expanded', String(b === menuAnchor));
    const r = menuAnchor.getBoundingClientRect(), w = menu.offsetWidth, foot = window.innerHeight - 8;
    menu.style.left = `${Math.max(8, Math.min(window.innerWidth - w - 8, r.right - w))}px`;
    // as tall as there is room under its button, and scrolled within that; in
    // a window too low for that, over the button
    const top = Math.max(8, Math.min(r.bottom + 6, foot - 160));
    menu.style.top = `${top}px`;
    menu.style.maxHeight = `${foot - top}px`;
  }
  // `refocus`: the keyboard goes back to the button that opened the menu
  // (Escape), so that it is not left on nothing.
  function closeMenu(refocus) {
    const was = !$('su-menu').hidden;
    $('su-menu').hidden = true;
    for (const id of ['su-menubtn', 'su-menubtn2']) $(id).setAttribute('aria-expanded', 'false');
    if (was && refocus && menuAnchor && menuAnchor.offsetParent) menuAnchor.focus({ preventScroll: true });
  }
  // The arrow keys, Home and End go from item to item, round the ends.
  function menuStep(key) {
    const items = [...$('su-menu').querySelectorAll(MENU_ITEMS)];
    if (!items.length) return;
    const at = items.indexOf(document.activeElement);
    const k = key === 'Home' ? 0 : key === 'End' ? items.length - 1
      : key === 'ArrowDown' ? (at + 1) % items.length : (at <= 0 ? items.length - 1 : at - 1);
    items[k].focus({ preventScroll: true });
  }
  function menuAct(act) {
    closeMenu();
    if (!game) return;
    // the path is of the position before what most of these do
    if (!/^(?:analysis|share|copy|print|help|settings|result)$/.test(act)) closeAnalysis();
    if (act === 'reveal' || act === 'singles') uncover();
    switch (act) {
      case 'result': showSolved(); break;
      case 'newSame': {
        const { level, kind, n } = game;
        if (kind === 'lib' || kind === 'daily') newAtLevel(level, kind === 'lib' ? n + 1 : 1);
        else if (level) makeNew(level);
        else show('home');
        break;
      }
      case 'restart':
        ask(t('askRestart'), t('askRestartText') + also(), [[t('no')], [t('yes'), restart, true]]);
        break;
      case 'check': game.checks++; checkBoard(); save(); break;
      case 'reveal':
        if (sel >= 0 && !game.values[sel] && game.solution) { game.hints++; setDigit(sel, game.solution[sel]); }
        else toast(t('revealPick'));
        break;
      case 'singles': {
        // a wrong digit would only bring more of them
        if (M.wrong(game.values, game.solution).length) { checkBoard(); break; }
        const s = L.makeState(game.values, placingCands());
        const next = M.copy(game);
        let n = 0;
        for (let k = 0; k < 81; k++) {
          const st = L.nextStep(s, { maxLevel: 2, unique: game.unique });
          if (!st) break;
          for (const [i, d] of st.place) if (!next.values[i]) { M.place(next, i, d, S().autoNotes); n++; }
          L.apply(s, st);
        }
        if (!n) { toast(t('singlesNone')); break; }
        game.hints++;
        actTo(next, { quiet: true });
        toast(t('singlesDone', { n }));
        break;
      }
      case 'clearNotes': clearNotes(); break;
      case 'clearColours': clearColours(); break;
      case 'redo': redo(); break;
      case 'fillNotes': fillNotes(); break;
      case 'analysis': openAnalysis(); break;
      case 'solve':
        ask(t('askSolve'), t('askSolveText'), [[t('no')], [t('yes'), () => {
          if (!game || !still()) return;
          const next = M.copy(game);
          next.values.set(game.solution);
          next.notes.fill(0);
          game.revealed = true;
          actTo(next, { quiet: true });
        }, true]]);
        break;
      case 'save':
        if (!still()) break;
        loose = true;
        game.save = { values: C.format(game.values), notes: Array.from(game.notes).join(','), colours: Array.from(game.colours).join(''), marks: M.packMarks(game.marks) };
        toast(t('savedPoint'));
        save();
        break;
      case 'back': {
        if (!game.save) { toast(t('noSavePoint')); break; }
        const p = M.position(C.parse(game.save.values));
        p.notes.set(game.save.notes.split(',').slice(0, 81).map(Number));
        p.colours.set([...game.save.colours].map(Number));
        p.marks.set(M.unpackMarks(game.save.marks));
        actTo(p, { quiet: true, again: true });
        toast(t('backAtSave'));
        break;
      }
      case 'share': openShare(); break;
      case 'copy': copyText(C.format(game.givens)); break;
      case 'print': openPrint('this'); break;
      case 'help': openHelp(); break;
      case 'settings': openSettings(); break;
      default:
    }
  }
  // The puzzle from its start again, also one that has been solved.
  function restart() {
    if (!game || !reread() || !game) return;
    uncover();
    const p = M.position(game.givens);
    if (S().notesStart === 'all') p.notes = C.candidates(p.values);
    Object.assign(game, p, { undo: [], redo: [], save: null, pace: [], elapsed: 0, mistakes: 0, hints: 0, hinted: {}, checks: 0, revealed: false, done: false, over: false, started: Date.now() });
    store.current = game.id;
    loose = true;
    emptyHands();
    renderAll();
    note(Object.assign({ su: 'game' }, gameEntry(game)));
    keepAwake();
    keepAll();
  }

  // ── The solution path, and every step here ───────────────────────────────
  //
  // Two lists in the keys' place: the steps from the position on the board
  // to the end (or from the start, once the puzzle is solved), and every
  // step there is in the position now. A step pressed is drawn on the board
  // and told in the box under the list; with little room (a phone, a
  // tablet upright) the box takes the list's place.

  let analysisTab = 'path';
  let analysisSteps = [];      // [{ step, values, notes }]: each with the position before it
  const pathOpen = () => !$('su-analysis-panel').hidden;

  function openAnalysis() {
    if (!game) return;
    uncover();
    hint = null; card = null;
    if (game.done) analysisTab = 'path';
    // it tells what comes next: that is help
    else countHint('path' + C.format(game.values));
    $('su-analysis-panel').hidden = false;
    $('su-panel').classList.add('has-path');
    renderAnalysis();
    renderAll();
    save();
  }
  function closeAnalysis() {
    if (!pathOpen()) return;
    const inside = $('su-analysis-panel').contains(document.activeElement);
    $('su-analysis-panel').hidden = true;
    $('su-panel').classList.remove('has-path');
    endPreview();
    if (inside) $('su-analysis').focus({ preventScroll: true });
  }
  function stepSummary(st) {
    const W = X.words[lang];
    if (st.place.length) return st.place.map(([i, d]) => t('stepPlace', { cell: W.cell(i), d })).join(', ');
    return t('stepElim', { list: W.elims(st.elim) });
  }
  // The position the steps start from: the board's, less its wrong digits;
  // and the player's notes, but for a cell whose notes leave out its right
  // digit, which gets what the rule leaves it.
  function analysisStart() {
    if (game.done) return { state: L.makeState(game.givens), wrong: 0 };
    const wrong = M.wrong(game.values, game.solution).length;
    const p = wrong ? M.withoutWrong(game, game.solution) : game;
    const cands = C.candidates(p.values);
    for (let i = 0; i < 81; i++) {
      const own = cands[i] & p.notes[i];
      if (own && (!game.solution || (own & BIT[game.solution[i]]))) cands[i] = own;
    }
    return { state: L.makeState(p.values, cands), wrong };
  }
  function renderAnalysis() {
    const list = $('su-steps');
    list.textContent = '';
    $('su-analysis-tabs').hidden = game.done;
    $('su-analysis-panel').classList.toggle('has-tabs', !game.done);
    for (const b of $('su-analysis-tabs').children) b.setAttribute('aria-selected', String(b.dataset.tab === analysisTab));
    oneStop($('su-analysis-tabs'));
    const { state, wrong } = analysisStart();
    const said = [];
    if (wrong) said.push(wrong === 1 ? t('pathLeftOutOne') : t('pathLeftOut', { n: wrong }));
    if (analysisTab === 'path') {
      const from = Int8Array.from(state.v);
      const r = L.solve(Int8Array.from(state.v), { cands: Uint16Array.from(state.c), solution: game.solution, unique: game.unique });
      analysisSteps = [];
      for (const st of r.steps) { analysisSteps.push({ step: st, values: Int8Array.from(state.v), notes: Uint16Array.from(state.c) }); L.apply(state, st); }
      const counts = {};
      for (const st of r.steps) if (L.TECH[st.t].level >= 3) counts[st.t] = (counts[st.t] || 0) + 1;
      const needs = Object.entries(counts).sort((a, b) => L.TECH[b[0]].score - L.TECH[a[0]].score).map(([id, n]) => `${techName(id)}${n > 1 ? ' × ' + n : ''}`);
      if (r.level) said.push(t('sumLevel', { level: levelName(levelOf(from, r.level)) }));
      if (needs.length) said.push(t('sumNeeds', { list: needs.join(', ') }));
      said.push(t('sumSteps', { n: r.steps.length }));
    } else {
      const steps = L.allSteps(state, { unique: game.unique, limit: 300 });
      analysisSteps = steps.map((st) => ({ step: st, values: Int8Array.from(state.v), notes: Uint16Array.from(state.c) }));
      said.push(steps.length ? t('allCount', { n: steps.length }) : t('allNone'));
    }
    $('su-analysis-summary').textContent = said.join(' ');
    $('su-steps-scroll').scrollTop = 0;
    analysisSteps.forEach((a, k) => {
      const li = document.createElement('li');
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'su-step';
      b.dataset.k = String(k);
      const n = document.createElement('span'); n.className = 'su-step-n'; n.textContent = String(k + 1);
      const body = document.createElement('span'); body.className = 'su-step-what';
      const name = document.createElement('b');
      const dot = document.createElement('i'); dot.className = 'su-lvdot'; dot.style.setProperty('--lv', LV_COLOUR(L.TECH[a.step.t].level));
      name.append(dot, document.createTextNode(techName(a.step.t, a.step)));
      const small = document.createElement('small'); small.textContent = stepSummary(a.step);
      body.append(name, small);
      b.append(n, body);
      li.appendChild(b);
      list.appendChild(li);
    });
    drawStepBox();
  }
  // The notes are drawn from where they matter: when the player has made
  // some, or a step up to this one removes any.
  const notedAt = (k) => game.notes.some(Boolean) || analysisSteps.slice(analysisTab === 'path' ? 0 : k, k + 1).some((a) => a.step.elim.length > 0);
  function previewStep(k) {
    const a = analysisSteps[k];
    if (!a) return;
    preview = { values: a.values, notes: a.notes, noted: notedAt(k), step: a.step, k };
    // the box first: the list is shorter with it there
    drawStepBox();
    markStep(k);
    renderBoard();
    renderHint();
  }
  // The step shown is marked in the list, and in sight there; the keyboard
  // goes along when it was on a step.
  function markStep(k) {
    const list = $('su-steps'), scroll = $('su-steps-scroll');
    const along = list.contains(document.activeElement);
    for (const b of list.querySelectorAll('.su-step')) {
      const on = +b.dataset.k === k;
      b.setAttribute('aria-current', String(on));
      if (!on) continue;
      const r = b.getBoundingClientRect(), box = scroll.getBoundingClientRect();
      if (r.top < box.top) scroll.scrollTop -= box.top - r.top;
      else if (r.bottom > box.bottom) scroll.scrollTop += r.bottom - box.bottom;
      if (along) b.focus({ preventScroll: true });
    }
  }
  function drawStepBox() {
    $('su-stepbox').hidden = !preview;
    $('su-analysis-panel').classList.toggle('has-step', !!preview);
    refs = null;
    if (!preview) return;
    const { step, k, values, notes } = preview;
    $('su-step-of').textContent = t('stepOf', { n: k + 1, total: analysisSteps.length });
    $('su-step-prev').disabled = k <= 0;
    $('su-step-next').disabled = k >= analysisSteps.length - 1;
    $('su-step-name').textContent = techName(step.t, step);
    setRich($('su-step-text'), wholeWords(step, L.makeState(values, notes)));
    $('su-step-text').scrollTop = 0;
    $('su-step-lesson').hidden = !LS.OF_TECH[step.t];
    const use = $('su-step-use');
    use.hidden = game.done;
    use.textContent = analysisTab === 'path' ? t('playFrom') : t('doStep');
  }
  function stepBy(n) {
    const to = preview ? preview.k + n : n > 0 ? 0 : analysisSteps.length - 1;
    if (to >= 0 && to < analysisSteps.length) previewStep(to);
  }
  // The keys while the path is open; true when the key is one of them.
  function pathKey(k) {
    if (k === 'ArrowRight' || k === 'ArrowDown') stepBy(1);
    else if (k === 'ArrowLeft' || k === 'ArrowUp') stepBy(-1);
    else if (k === 'Home') previewStep(0);
    else if (k === 'End') previewStep(analysisSteps.length - 1);
    else if (k === 'Escape') { if (preview) backToList(); else closeAnalysis(); }
    else return false;
    return true;
  }
  function backToList() {
    const k = preview ? preview.k : -1;
    endPreview();
    if (k >= 0) markStep(k);
    const b = $('su-steps').querySelector(`[data-k="${k}"]`);
    if (b) { b.setAttribute('aria-current', 'false'); b.focus({ preventScroll: true }); }
  }
  // The step shown made use of, as a move: from the path, the board becomes
  // the position before it; from every step here, the step is done.
  function useStep() {
    if (!preview || !game || game.done) return;
    const { step, k, values, notes, noted } = preview;
    const next = M.withoutWrong(game, game.solution);
    const path = analysisTab === 'path';
    if (path) {
      next.values.set(values);
      for (let i = 0; i < 81; i++) next.notes[i] = noted && !values[i] ? notes[i] : 0;
    } else doStepOn(next, step);
    closeAnalysis();
    actTo(next, { quiet: true });
    if (path) toast(t('playedFrom', { n: k + 1 }), 4500);
  }
  function endPreview() {
    if (!preview) return;
    preview = null;
    for (const b of $('su-steps').querySelectorAll('.su-step')) b.setAttribute('aria-current', 'false');
    drawStepBox();
    renderAll();
  }

  // ── Views ────────────────────────────────────────────────────────────────

  let view = 'home';
  const VIEWS = ['home', 'game', 'library', 'daily', 'train', 'lesson', 'first', 'mine', 'import', 'create', 'stats'];
  const scrolled = {};    // where each view's list was left
  let opening = 0;        // counts the views gone to: a puzzle that comes after the player has gone elsewhere is let be
  function setTitle(s) { $('su-title').textContent = s; }
  // Shows a view. `how` is for the browser's history (below): nothing said,
  // 'replace', or 'none' when it is the history that asks; `entry` is what
  // it takes to show the view again.
  function show(v, opts) {
    const o = opts || {};
    opening++;
    if (view === 'import' && v !== 'import') stopCamera();
    if (view === 'game' && v !== 'game') { tick(); closeAnalysis(); closeMenu(); hideToast(); save(); }
    scrolled[view] = $('su-' + view).scrollTop;
    view = v;
    for (const id of VIEWS) $('su-' + id).hidden = id !== v;
    $('su').dataset.view = v;
    if (v !== 'game') follow();
    lastTick = performance.now();
    let drawn = null, entry = o.entry;
    if (v === 'home') { setTitle(t('sudoku')); renderHome(); }
    else if (v === 'library') { setTitle(t('library')); drawn = renderLibrary(); entry = { level: libLevel, page: libPage, which: libShow }; }
    else if (v === 'daily') { setTitle(t('daily')); drawn = renderDaily(); entry = { day: dailyDay }; }
    else if (v === 'train') { setTitle(t('training')); renderLessons(); }
    else if (v === 'first') setTitle(t('firstSteps'));
    else if (v === 'mine') { setTitle(t('mine')); renderMine(); }
    else if (v === 'import') setTitle(t('import'));
    else if (v === 'create') setTitle(t('create'));
    else if (v === 'stats') { setTitle(t('stats')); renderStats(); }
    else if (v === 'game') { renderAll(); entry = gameEntry(game); }
    stir();
    keepAwake();
    if (!$('su-toast').hidden) placeToast($('su-toast'));
    // What had the keyboard is gone with its view: it goes on from the title of
    // this one, which a screen reader then tells of.
    const lost = document.activeElement;
    if (come && !document.querySelector('dialog[open]') && (!lost || lost === document.body || !lost.getClientRects().length)) $('su-title').focus({ preventScroll: true });
    // gone back to, a list stands where it was left
    const el = $('su-' + v);
    const at = o.how === 'none' ? scrolled[v] || 0 : 0;
    el.scrollTop = at;
    if (at && drawn) drawn.then(() => { if (view === v && el.scrollTop < at) el.scrollTop = at; });
    if (o.how !== 'none') note(Object.assign({ su: v }, entry), o.how);
  }

  // ── The browser's Back and Forward ───────────────────────────────────────
  //
  // A view gone to is an entry of the browser's history: { su: the view,
  // trail: the views on the way to it, and what it takes to show it again }.
  // Views of one kind after each other (game after game, page after page)
  // share an entry; home goes back to the entry the visit began with, and
  // the view that is the one just before is gone back to, so that Back
  // never has to be pressed through the same views again.

  const ROOT = 'home';
  let come = false;       // the page is up, and what it shows is gone to by somebody
  let here = { su: ROOT, trail: [] };
  let going = null;       // a way back that has begun: { entry, queue, timer }
  // a lesson and its practice are two places
  const keyOf = (e) => e.su + (e.practice ? '+' : '');
  const pageUrl = location.origin + location.pathname;

  function gameEntry(g) {
    const e = { id: g.id };
    if (g.kind === 'daily') Object.assign(e, { kind: g.kind, date: g.date, tier: g.tier });
    if (g.tech) e.tech = g.tech;
    return e;
  }
  function write(how, e, url) {
    here = e;
    try { if (url) history[how](e, '', url); else history[how](e, ''); } catch (err) { /* no history here */ }
  }
  function note(entry, how) {
    if (going) { going.queue.push([entry, how]); return; }
    const key = keyOf(entry), trail = here.trail;
    if (how === 'replace' || key === keyOf(here)) write('replaceState', Object.assign({}, entry, { trail }));
    else if (key === ROOT && trail.length) goTo(-trail.length, entry);
    else if (key !== 'game' && trail[trail.length - 1] === key) goTo(-1, entry);
    else write('pushState', Object.assign({}, entry, { trail: trail.concat(keyOf(here)) }));
  }
  // Back to the entry of a view that is shown already; without `entry`, to
  // the view before, which is shown when the browser has arrived. What is
  // gone to meanwhile waits for that (3 s at most), and is what is shown.
  function goTo(n, entry) {
    going = { entry, queue: [], timer: setTimeout(() => arrived(null), 3000) };
    try { history.go(n); } catch (e) { arrived(null); }
  }
  function arrived(state) {
    const { entry, queue, timer } = going;
    going = null;
    clearTimeout(timer);
    if (entry) write('replaceState', Object.assign({}, entry, { trail: trailOf(state) }));
    else if (queue.length) here = state ? Object.assign({}, state, { trail: trailOf(state) }) : here;
    else if (state || location.hash) land(state, true);
    else { write('replaceState', { su: ROOT, trail: [] }); show(ROOT, { how: 'none' }); }      // the browser had nothing there
    for (const [e, how] of queue) note(e, how);
  }
  const trailOf = (state) => (state && Array.isArray(state.trail) ? state.trail : []);
  // A game solved: its entry shows it only while it is on the board.
  function noteDone() {
    if (!going && here.su === 'game') write('replaceState', Object.assign({}, here, { done: 1 }));
  }
  // The browser's Back or Forward was pressed, or an address was put over
  // the page's own.
  function onPop(state) {
    if (going) arrived(state); else land(state);
  }
  function land(state, own) {
    // Back closes what is open over the view first, and the page stays (its
    // own Back has done so when it was pressed); Forward does the same, and
    // is gone back from. For an address put over the page's own (a puzzle's
    // link, the family's), all of it makes way
    if (!state && location.hash) clearTop();
    else if (!own && closeTop()) {
      if (trailOf(state).length > here.trail.length) goTo(-1, here); else write('pushState', here);
      return;
    }
    if (state && VIEWS.includes(state.su)) {
      here = Object.assign({}, state, { trail: trailOf(state) });
      restore(here);
      return;
    }
    // the browser made an entry of its own for the address
    here = Object.assign({}, here, { trail: here.trail.concat(keyOf(here)) });
    if (!openAddress('replace')) write('replaceState', here);
  }
  function closeTop() {
    const open = document.querySelectorAll('dialog[open]');
    if (open.length) { open.forEach(closeDialog); return true; }
    if (!$('su-menu').hidden) { closeMenu(); return true; }
    if (view === 'game' && pathOpen()) { closeAnalysis(); return true; }
    if (view === 'import' && importAt !== 'start') { stopCamera(); importStage(importAt === 'corners' ? 'review' : 'start'); return true; }
    return false;
  }
  function clearTop() { for (let k = 0; k < 5 && closeTop();) k++; }
  function restore(e) {
    if (e.su === 'game') { if (!restoreGame(e)) show(ROOT); return; }
    if (e.su === 'lesson') { openLesson(e.id, 'none', !!e.practice); return; }
    if (e.su === 'first') { openFirst(e.at, 'none'); return; }
    if (e.su === 'import') { openImport('none'); return; }
    if (e.su === 'create') { openCreate('none'); return; }
    if (e.su === 'library' && LEVEL_IDS.includes(e.level)) { libLevel = e.level; libPage = e.page || 0; libShow = SHOWS.some(([s]) => s === e.which) ? e.which : 'all'; }
    if (e.su === 'daily') { dailyDay = e.day || null; calMonth = null; }
    show(e.su, { how: 'none' });
  }
  // The game of an entry: on the board, kept, or its puzzle opened anew.
  function restoreGame(e) {
    if (game && game.id === e.id) { show('game', { how: 'none' }); return true; }
    if (goOn(e.id, 'none')) return true;
    if (e.done || typeof e.id !== 'string') return false;
    const lib = /^lib:([1-7]):(\d{1,5})$/.exec(e.id);
    if (lib) { openLibrary(+lib[1], +lib[2], e.kind === 'daily' ? { kind: e.kind, date: e.date, tier: e.tier } : e.tech ? { tech: e.tech } : null, false, 'none'); return true; }
    const own = /^(gen|imp|own|shared):([0-9.]{81})$/.exec(e.id);
    const p = own ? C.parse(own[2]) : null;
    return !!p && openGivens(p, own[1], 0, 'none');
  }
  // (a second press before the browser has arrived would go two steps back,
  // and out of the page)
  function goBack() {
    if (going || closeTop()) return;
    if (here.trail.length) goTo(-1); else show(ROOT);
  }

  // What the address names (SU_RECORD.readLink) is opened, and the address
  // is the page's own again: a reload then shows what the page showed, and
  // not the link's puzzle from its start.
  function openAddress(how) {
    const link = R.readLink(location.hash), cut = !link && /[#&](?:p|lib|g)=/.test(location.hash);
    try { history.replaceState(history.state, '', pageUrl + location.search); } catch (e) { /* no history here */ }
    if (cut) toast(t('linkBad'), 5000);      // (a puzzle's link, cut short or changed)
    if (!link) return false;
    if (link.kind === 'place') {
      const last = R.inProgress(store.games)[0];
      if (link.place === 'go') return !!(store.current || last) && !!goOn(store.current || last.id, how);
      openPlace(link.place, how);
      return true;
    }
    const meta = link.beat ? { beat: link.beat } : {};
    if (link.kind === 'lib') { openLibrary(link.level, link.n, meta, false, how); return true; }
    if (link.kind === 'g') {
      if (link.position) { openPosition(link.position, how); return true; }
      toast(t('linkBad'), 5000);
      return false;
    }
    const p = C.parse(link.cells);
    return !!p && openGivens(p, 'shared', link.beat, how, true);
  }

  // To a view by its name, as an address or the Help has it.
  function openPlace(place, how) {
    if (place === 'first') openFirst(0, how);
    else if (place === 'import') openImport(how);
    else if (place === 'create') openCreate(how);
    else show(place, { how });
  }

  // ── Home ─────────────────────────────────────────────────────────────────

  // Somebody who has done nothing here yet is welcomed, until they say that
  // they know how sudoku is played.
  const isNew = () => !store.seen.welcome && !store.seen.first && !store.history.length && !Object.values(store.stats).some((s) => s.solved)
    && !R.inProgress(store.games).length && !(playing(game) && touched(game));
  function renderHome() {
    const cont = $('su-continue');
    const cur = playing(game) ? game : gameOf(store.current);
    $('su-welcome').hidden = !isNew();
    if (isNew() && !$('su-welcome-board').firstChild) $('su-welcome-board').innerHTML = smallBoard(FIRST.boardAt(0), { givens: FIRST.boardAt(0), size: 180 });
    if (cur) {
      cont.hidden = false;
      cont.textContent = '';
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'su-continue';
      btn.dataset.id = cur.id;
      const mini = document.createElement('span');
      mini.className = 'su-continue-mini';
      mini.innerHTML = smallBoard(cur.values, { givens: cur.givens, size: 180 });
      const text = document.createElement('span');
      text.className = 'su-continue-text';
      const b = document.createElement('b'); b.textContent = t('continueTitle');
      const s1 = document.createElement('span'); s1.textContent = gameTitle(cur);
      const s2 = document.createElement('span'); s2.textContent = `${t('progress', { p: percent(cur.values, cur.givens) })} · ${fmtTime(cur.elapsed)}`;
      const go = document.createElement('span'); go.className = 'su-btn su-btn-go su-continue-go'; go.textContent = t('continueGo');
      text.append(b, s1, s2, go);
      btn.append(mini, text);
      btn.addEventListener('click', () => goOn(cur.id));
      cont.appendChild(btn);
    } else cont.hidden = true;
    renderGoing(cur ? cur.id : null);
    renderToday();
    const box = $('su-levels');
    box.textContent = '';
    const suits = R.suits(store);
    for (const lv of LEVEL_IDS) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'su-level' + (lv === suits.level ? ' is-suits' : '');
      b.dataset.level = String(lv);
      b.style.setProperty('--lv', LV_COLOUR(lv));
      const dot = document.createElement('span'); dot.className = 'su-level-dot';
      const txt = document.createElement('span');
      const name = document.createElement('b'); name.textContent = levelName(lv);
      const desc = document.createElement('small'); desc.textContent = t('lvd' + lv);
      txt.append(name, desc);
      const cnt = document.createElement('span'); cnt.className = 'su-level-count';
      const n = solvedCount(lv), st = store.stats[lv];
      if (n) {
        cnt.textContent = `✓ ${n}${st && st.solved ? ` · ${fmtTime(st.time / st.solved)}` : ''}`;
        cnt.setAttribute('aria-label', `${t(n === 1 ? 'statsSubOne' : 'statsSub', { n })}${st && st.solved ? `, ${t('chartAvg', { time: fmtTime(st.time / st.solved) })}` : ''}`);
        cnt.setAttribute('role', 'img');
      }
      b.append(dot, txt, cnt);
      if (lv === suits.level) { const tag = document.createElement('span'); tag.className = 'su-level-tag'; tag.textContent = t('suits_' + (suits.why === 'down' ? 'same' : suits.why)); b.appendChild(tag); }
      b.addEventListener('click', () => newAtLevel(lv));
      box.appendChild(b);
    }
    const mine = Object.keys(store.mine).length;
    $('su-mine-sub').textContent = !mine ? t('mineSub') : t(mine === 1 ? 'mineOne' : 'mineN', { n: mine });
    const total = Object.values(store.stats).reduce((n, s) => n + (s.solved || 0), 0);
    $('su-stats-sub').textContent = !total ? t('statsSubNone') : total === 1 ? t('statsSubOne') : t('statsSub', { n: total });
  }
  // The day's three puzzles, each at one press, and the week so far: a dot
  // for each day with a puzzle solved on it.
  let homeDay = '';
  function renderToday() {
    const today = homeDay = todayKey(), streak = dailyStreak(), of = (key) => R.dayState(store.daily, store.dailyLate, key);
    $('su-daily-sub').textContent = !streak.current ? t('dailySub') : streak.current === 1 ? t('dailySubStreakOne') : t('dailySubStreak', { n: streak.current });
    const week = $('su-today-week'), monday = R.addDays(today, -((new Date().getDay() + 6) % 7));
    week.textContent = '';
    ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'].forEach((w, k) => {
      const key = R.addDays(monday, k), state = of(key), n = TIERS.filter(([tier]) => state[tier] === 'day').length;
      const d = document.createElement('span');
      d.className = 'su-today-day' + (key === today ? ' is-today' : '') + (n ? ' is-done' : '');
      const letter = document.createElement('span'); letter.textContent = t(w).slice(0, 1).toUpperCase();
      d.append(document.createElement('i'), letter);
      week.appendChild(d);
    });
    week.setAttribute('aria-hidden', 'true');       // (the streak is told in words beside it)
    const three = $('su-today-three'), state = of(today);
    three.textContent = '';
    for (const [tier, level, word] of TIERS) {
      const done = state[tier] === 'day' ? store.daily[today][tier] : 0;
      const going = !done && LIB.index && begunAt(level).has(dailyRef(today, tier).n);
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'su-today-one' + (done ? ' is-done' : '');
      b.dataset.tier = tier;
      b.style.setProperty('--lv', LV_COLOUR(level));
      const dot = document.createElement('i'); dot.className = 'su-lvdot';
      const name = document.createElement('b'); name.textContent = t(word);
      const how = document.createElement('small'); how.textContent = done ? `✓ ${fmtTime(done * 1000)}` : going ? t('dailyGoing') : t('play');
      b.append(dot, name, how);
      b.addEventListener('click', () => openDaily(today, tier));
      three.appendChild(b);
    }
  }
  async function openDaily(date, tier) {
    const came = await indexCame();
    if (came) { const ref = dailyRef(date, tier); openLibrary(ref.level, ref.n, { kind: 'daily', date, tier }); }
    else if (came === false) toast(t('loadFailed'), 4000);
  }
  // The day has turned while the page was open: what is of a day is drawn anew.
  function sameDay() {
    if (!homeDay || homeDay === todayKey()) return;
    homeDay = todayKey();
    if (view === 'home') renderHome(); else if (view === 'daily' && !dailyDay) renderDaily();
  }
  // A small picture of a board. Its colours are the theme's by name, and not
  // as they are when it is drawn, so that it changes with the theme: it would
  // else be dark on dark once the theme is changed where it is shown.
  function smallBoard(values, o) {
    return B.svg(values, { cls: 'su-smallboard', ink: 'var(--su-given)', user: 'var(--su-user)', thick: 3, thin: 1, ...o });
  }

  // What there is to know: a line for each on the home page, until it is
  // answered, put away or no longer so. what: { text: [word, what goes in it],
  // buttons: [[word, what it does]], away: whether it can be put away }.
  const news = new Map();
  function tell(id, what) { news.set(id, what); drawNews(); }
  function untell(id) { if (news.delete(id)) drawNews(); }
  function drawNews() {
    const box = $('su-news');
    box.textContent = '';
    box.hidden = !news.size;
    for (const [id, what] of news) {
      const line = document.createElement('div');
      line.className = 'su-new';
      line.dataset.news = id;
      const text = document.createElement('p');
      text.textContent = t(...what.text);
      line.appendChild(text);
      const row = document.createElement('div');
      row.className = 'su-new-do';
      for (const [word, fn] of what.buttons || []) {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'su-btn su-btn-quiet';
        b.dataset.does = word;
        b.textContent = t(word);
        b.addEventListener('click', fn);
        row.appendChild(b);
      }
      if (what.away) {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'su-iconbtn';
        b.innerHTML = ICONS.close;
        b.setAttribute('aria-label', t('close'));
        b.title = t('close');
        b.addEventListener('click', () => { untell(id); if (typeof what.away === 'function') what.away(); });
        row.appendChild(b);
      }
      line.appendChild(row);
      box.appendChild(line);
    }
  }

  // The other games left half done, the one played last first: four, and
  // the rest at a press. Each opens where it was left, or is put away.
  let goingAll = false;
  function renderGoing(except) {
    const list = R.inProgress(store.games, except);
    const box = $('su-going-list');
    $('su-going').hidden = !list.length;
    box.textContent = '';
    const shown = goingAll ? list : list.slice(0, 4);
    for (const o of shown) {
      const values = C.parse(o.values) || C.parse(o.givens);
      const givens = C.parse(o.givens);
      if (!values || !givens) continue;
      const name = gameTitle(o);
      const row = document.createElement('div');
      row.className = 'su-going-item';
      row.style.setProperty('--lv', o.level ? LV_COLOUR(o.level) : 'var(--text-muted)');
      const open = document.createElement('button');
      open.type = 'button';
      open.className = 'su-going-open';
      open.dataset.id = o.id;
      const mini = document.createElement('span');
      mini.className = 'su-going-mini';
      mini.innerHTML = smallBoard(values, { givens, size: 180 });
      const text = document.createElement('span');
      text.className = 'su-going-text';
      const b = document.createElement('b'); b.textContent = name;
      const small = document.createElement('small');
      small.textContent = `${t('progress', { p: percent(values, givens) })} · ${fmtTime(o.elapsed || 0)}`;
      text.append(b, small);
      open.append(mini, text);
      open.addEventListener('click', () => goOn(o.id));
      const away = document.createElement('button');
      away.type = 'button';
      away.className = 'su-iconbtn su-going-away';
      away.dataset.away = o.id;     // two boards of one puzzle have the same name
      away.innerHTML = ICONS.close;
      away.setAttribute('aria-label', t('putAwayName', { name }));
      away.addEventListener('click', () => ask(t('askPutAway'), t('askPutAwayText', { name }) + also(), [[t('no')], [t('putAway'), () => {
        // gone on with in another tab while it was asked about, it stays
        const was = store.current;
        let gone = false;
        if (!change(() => { if (keptBoard(o.id) === R.boardOf(o)) { gone = true; delete store.games[o.id]; if (was === o.id) store.current = null; } })) return;
        if (gone) toast(t('isPutAway', { name }), 0, [t('undo'), () => { if (change(() => { if (!store.games[o.id]) store.games[o.id] = o; if (!store.current && was === o.id) store.current = was; }) && view === 'home') renderHome(); }]);
        renderHome();
        const next = $('su-going-list').querySelector('.su-going-open') || $('su-levels').querySelector('button');
        if (next) next.focus({ preventScroll: true });
      }, true]]));
      row.append(open, away);
      box.appendChild(row);
    }
    const more = $('su-going-more');
    more.hidden = goingAll || list.length <= 4;
    more.textContent = t('showAllGoing', { n: list.length });
  }

  // ── My puzzles: those somebody has brought in ────────────────────────────

  function renderMine() {
    const list = Object.entries(store.mine).sort(([a, x], [b, y]) => y.at - x.at || (a < b ? -1 : 1));
    $('su-mine-lead').textContent = t(list.length ? 'mineLead' : 'mineNone');
    const box = $('su-mine-list');
    box.textContent = '';
    for (const [givens, m] of list) {
      const p = C.parse(givens);
      if (!p) continue;
      const { going, secs } = R.mineState(store, givens), here = playing(game) && C.format(game.givens) === givens && touched(game) ? game : null;
      const now = here || (going && deserialise(going)), name = m.name || t({ imp: 'imported', own: 'typedIn', shared: 'shared' }[m.kind]);
      const item = document.createElement('div');
      item.className = 'su-mine-item';
      item.dataset.givens = givens;
      item.style.setProperty('--lv', m.level ? LV_COLOUR(m.level) : 'var(--text-muted)');
      const open = document.createElement('button');
      open.type = 'button';
      open.className = 'su-going-open';
      const mini = document.createElement('span');
      mini.className = 'su-mine-mini';
      mini.innerHTML = smallBoard(now ? now.values : p, { givens: p, size: 180 });
      const text = document.createElement('span');
      text.className = 'su-going-text';
      const b = document.createElement('b'); b.textContent = name;
      const s1 = document.createElement('small'); s1.textContent = [levelName(m.level), m.at ? dayOf(m.at) : ''].filter(Boolean).join(' · ');
      const s2 = document.createElement('small');
      s2.textContent = now ? `${t('progress', { p: percent(now.values, p) })} · ${fmtTime(now.elapsed)}` : secs ? t('dailyDone', { time: fmtTime(secs * 1000) }) : t('dailyStart');
      text.append(b, s1, s2);
      open.append(mini, text);
      open.addEventListener('click', () => openPuzzle(p, { id: `${m.kind}:${givens}`, kind: m.kind, level: m.level, score: m.score }));
      const acts = document.createElement('span');
      acts.className = 'su-mine-acts';
      for (const [what, icon, word, fn] of [['name', 'pencil', 'mineRename', () => renameMine(givens)], ['share', 'share', 'mineShare', () => openShare({ kind: m.kind, level: m.level, n: 0, givens: p })],
        ['away', 'close', 'mineRemove', () => removeMine(givens, name)]]) {
        const a = document.createElement('button');
        a.type = 'button';
        a.className = 'su-iconbtn';
        a.dataset.does = what;
        a.innerHTML = ICONS[icon];
        a.setAttribute('aria-label', t(word, { name }));
        a.title = t(word, { name });
        a.addEventListener('click', fn);
        acts.appendChild(a);
      }
      item.append(open, acts);
      box.appendChild(item);
    }
  }
  const dayOf = (at) => { try { return new Date(at).toLocaleDateString(LOCALE(), { day: 'numeric', month: 'short', year: new Date(at).getFullYear() === new Date().getFullYear() ? undefined : 'numeric' }); } catch (e) { return ''; } };
  const mineItem = (givens) => $('su-mine-list').querySelector(`[data-givens="${givens}"]`);
  function renameMine(givens) {
    const m = store.mine[givens];
    if (!m) return;
    ask(t('mineRenameTitle'), t('mineRenameText'), [[t('cancel')], [t('save'), (text) => {
      if (!change(() => { if (store.mine[givens]) store.mine[givens].name = R.okName(text); })) return;
      renderMine();
      const b = mineItem(givens);
      if (b) b.querySelector('[data-does="name"]').focus({ preventScroll: true });
    }, true]], 'line', m.name);
  }
  // Taken away, with the game of it that is under way; what has been solved
  // stays in the statistics.
  function removeMine(givens, name) {
    let was = null;
    if (!change(() => {
      const games = Object.fromEntries(Object.entries(store.games).filter(([, g]) => g.givens === givens && R.BROUGHT.includes(g.kind)));
      const on = playing(game) && C.format(game.givens) === givens && R.BROUGHT.includes(game.kind);
      if (on && touched(game)) games[game.id] = serialise(game);
      was = { m: store.mine[givens], games, current: store.current };
      delete store.mine[givens];
      for (const id of Object.keys(games)) delete store.games[id];
      if (on || games[store.current]) store.current = null;
      if (on) { game = null; loose = false; emptyHands(); }
    })) return;
    const next = $('su-mine-list').querySelector('.su-going-open') || $('su-mine-import');
    renderMine();
    if (next) next.focus({ preventScroll: true });
    if (was.m) toast(t('isRemoved', { name }), 0, [t('undo'), () => {
      if (change(() => { store.mine[givens] = was.m; for (const [id, g] of Object.entries(was.games)) if (!store.games[id]) store.games[id] = g; if (!store.current && was.games[was.current]) store.current = was.current; })) redraw();
    }]);
  }

  // ── The first steps (SU_STEPS) ───────────────────────────────────────────

  let first = null;       // { k: the step, notes: those written, done, shown, hint: how much of it is shown, sel }
  let firstBoard = null;
  const firstWords = () => FIRST.words(first.k, lang);
  const firstStep = () => FIRST.STEPS[first.k];
  function openFirst(k, how) {
    first = { k: Math.min(Math.max(0, k | 0), FIRST.STEPS.length), notes: 0, done: false, shown: false, hint: 0, sel: -1, say: null };
    refs = null;
    show('first', { how, entry: { at: first.k } });
    if (!firstBoard) firstBoard = B.create($('su-first-boardhost'), { id: 'first', label: 'Sudoku', mini: false, words: cellWords });
    // the last page: they have been gone through
    if (!firstStep() && !store.seen.first) change(() => { store.seen.first = Date.now(); });
    drawFirst();
    sayFirst();
    $('su-first').scrollTop = 0;
  }
  function drawFirst() {
    const s = firstStep(), values = FIRST.boardAt(first.k), notes = new Uint16Array(81), done = first.done;
    if (s && s.ask === 'notes') notes[s.cell] = done ? s.digits.reduce((m, d) => m | BIT[d], 0) : first.notes;
    else if (s && done) values[s.cell] = s.digit;
    const step = s && s.ask === 'hint' && first.hint ? L.nextStep(L.makeState(FIRST.boardAt(first.k)), {}) : null;
    const unit = s && s.unit && s.ask === 'digit' && !done ? new Set(FIRST.units(...s.unit)) : null;
    firstBoard.update({
      values, givens: FIRST.boardAt(0), notes, colours: null, refs, coords: false,
      selected: s && !done ? (s.ask === 'digit' || s.ask === 'notes' ? s.cell : first.sel) : -1, peers: !!s && s.ask === 'notes',
      dim: unit ? new Set(Array.from({ length: 81 }, (_, i) => i).filter((i) => !unit.has(i))) : null,
      focus: s && s.ask === 'cell' ? s.digit : 0, reveal: s && done && s.digit ? new Set([s.cell]) : null,
      hint: step && !done ? { step, level: first.hint } : null,
      frame: s && s.ask === 'cell' ? new Set(FIRST.units(...s.unit)) : null,
    });
    const w = firstWords();
    $('su-first-count').textContent = s ? t('stepOf', { n: first.k + 1, total: FIRST.STEPS.length }) : '';
    $('su-first-head').textContent = w.head;
    $('su-first-text').textContent = w.text;
    $('su-first-pad').hidden = !s || (s.ask !== 'digit' && s.ask !== 'notes');
    for (const b of $('su-first-pad').children) b.classList.toggle('is-noted', !!s && s.ask === 'notes' && !!((done ? notes[s.cell] : first.notes) & BIT[+b.dataset.d]));
    $('su-first-acts').hidden = !s;
    $('su-first-end').hidden = !!s;
    if (!s) return;
    const dim = (id, off) => { $(id).setAttribute('aria-disabled', String(off)); };
    dim('su-first-prev', !first.k);
    $('su-first-show').hidden = s.ask === 'hint';
    dim('su-first-show', done);
    $('su-first-hint').hidden = s.ask !== 'hint';
    dim('su-first-hint', done);
    $('su-first-next').classList.toggle('su-btn-go', done);
  }
  // What is said of the last thing done: nothing yet, that it is right, or
  // why it is not.
  function sayFirst(text, cls) {
    const el = $('su-first-say'), s = firstStep(), w = firstWords();
    let words = text || '';
    if (!text && s) {
      if (first.done) { words = first.shown ? w.stuck : w.right; cls = 'is-good'; }
      else if (first.hint) words = X.hint(L.nextStep(L.makeState(FIRST.boardAt(first.k)), {}), first.hint, lang, L.makeState(FIRST.boardAt(first.k))).text;
      else if (first.say) { words = t(...first.say); cls = 'is-bad'; }
    }
    setRich(el, words);
    el.hidden = !s;
    el.className = 'su-practice-say' + (cls ? ' ' + cls : '');
    // (in a low window the words go under the keys: these come out from there)
    const under = words && s ? el.getBoundingClientRect().bottom + 8 - $('su-first-foot').getBoundingClientRect().top : 0;
    if (under > 0) $('su-first').scrollTop += under;
  }
  function firstDone(shown) {
    Object.assign(first, { done: true, shown: !!shown, say: null, sel: -1 });
    refs = null;
    drawFirst();
    sayFirst();
    $('su-first-next').focus({ preventScroll: true });
  }
  function firstJudge(answer, d) {
    const r = FIRST.judge(first.k, answer);
    if (r.ok) { firstDone(); return; }
    refs = r.at === undefined || r.why === 'given' ? null : new Set([r.at]);
    first.say = [{ row: 'firstInRow', col: 'firstInCol', box: 'firstInBox', given: 'firstGiven', else: 'firstElse' }[r.why], { d }];
    drawFirst();
    sayFirst();
  }
  function firstPress(d) {
    const s = first && firstStep();
    if (!s || first.done) return;
    if (s.ask === 'digit') { firstJudge({ digit: d }, d); return; }
    if (s.ask !== 'notes') return;
    if (!s.digits.includes(d)) first.say = ['firstNotNote', { d }]; else { first.notes ^= BIT[d]; first.say = null; }
    if (FIRST.judge(first.k, { notes: first.notes }).ok) { firstDone(); return; }
    drawFirst();
    sayFirst();
  }
  function firstTap(i) {
    const s = first && firstStep();
    if (s && s.ask === 'cell' && !first.done) firstJudge({ cell: i }, s.digit);
  }
  function firstHint() {
    if (!first || first.done || !firstStep() || firstStep().ask !== 'hint') return;
    if (first.hint >= 3) { firstDone(); return; }
    first.hint++;
    drawFirst();
    sayFirst();
  }
  function firstKey(e) {
    const s = firstStep(), d = digitOf(e), mv = ARROWS[e.key];
    if (!s) return;
    if (d > 0) { e.preventDefault(); firstPress(d); return; }
    if (/^h$/i.test(e.key) && s.ask === 'hint') { e.preventDefault(); firstHint(); return; }
    if (s.ask !== 'cell' || first.done) return;
    if (mv) {
      e.preventDefault();
      const i = first.sel < 0 ? FIRST.units(...s.unit)[4] : first.sel;
      first.sel = first.sel < 0 ? i : ((C.ROW[i] + mv[0] + 9) % 9) * 9 + (C.COL[i] + mv[1] + 9) % 9;
      drawFirst();
    } else if ((e.key === 'Enter' || e.key === ' ') && first.sel >= 0) { e.preventDefault(); firstTap(first.sel); }
  }

  // ── Library view ─────────────────────────────────────────────────────────

  let libLevel = 0, libPage = 0, libShow = 'all';      // libLevel: from the start the one that suits; libShow: which of its puzzles (SHOWS)
  const SHOWS = [['all', 'showAll'], ['open', 'showOpen'], ['begun', 'showBegun'], ['done', 'showDone']];
  const PER_PAGE = 100;
  const fmtN = (n) => n.toLocaleString(LOCALE());
  function libTo(level, page) {
    libLevel = level;
    libPage = page;
    renderLibrary();
    note({ su: 'library', level, page, which: libShow });
  }
  // The number typed in the pager, opened.
  function libJump() {
    const box = $('su-lib-jump');
    const n = parseInt(box.value.replace(/\D/g, ''), 10);
    if (n >= 1 && n <= libCount(libLevel)) openLibrary(libLevel, n);
    else { toast(t('noSuch', { n: fmtN(libCount(libLevel)) }), 3000); box.focus(); box.select(); }
  }
  // Choices drawn again: the keyboard, if it was on one, goes to the one
  // chosen now. (Asked before the old ones go; what it gives is called when
  // the new ones are there.)
  function keepPlace(host) {
    const on = host.contains(document.activeElement);
    return () => { const b = on && host.querySelector('[aria-selected="true"]'); if (b) b.focus({ preventScroll: true }); };
  }
  async function renderLibrary() {
    if (!libLevel) libLevel = R.suits(store).level;
    const seg = $('su-lib-levels');
    const back = keepPlace(seg);
    seg.textContent = '';
    for (const lv of LEVEL_IDS) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'su-seg-btn';
      b.setAttribute('role', 'tab');
      b.setAttribute('aria-selected', String(lv === libLevel));
      b.dataset.level = String(lv);
      const dot = document.createElement('i'); dot.className = 'su-lvdot'; dot.style.setProperty('--lv', LV_COLOUR(lv));
      b.append(dot, document.createTextNode(levelName(lv)));
      b.addEventListener('click', () => libTo(lv, 0));
      seg.appendChild(b);
    }
    back();
    oneStop(seg);
    $('su-lib-about').textContent = `${t('lvd' + libLevel)}. ${t('lvt' + libLevel)}.`;
    const grid = $('su-lib-grid');
    grid.style.setProperty('--lv', LV_COLOUR(libLevel));
    try { await libIndex(); } catch (e) { grid.textContent = t('loadFailed'); return; }
    const all = libCount(libLevel);
    const bits = solvedBits(libLevel), going = begunAt(libLevel), isSolved = (n) => !!(bits[(n - 1) >> 3] & (1 << ((n - 1) & 7)));
    // the numbers that are shown: all of them, or those that are asked for
    const which = { open: (n) => !isSolved(n), begun: (n) => !isSolved(n) && going.has(n), done: isSolved }[libShow];
    let list = null;
    if (which) { list = []; for (let n = 1; n <= all; n++) if (which(n)) list.push(n); }
    renderShows();
    const count = list ? list.length : all, pages = Math.max(1, Math.ceil(count / PER_PAGE));
    libPage = Math.max(0, Math.min(pages - 1, libPage));
    const a = Math.min(count, libPage * PER_PAGE + 1), b = Math.min(count, libPage * PER_PAGE + PER_PAGE);
    $('su-lib-count').textContent = t('libCount', { n: fmtN(all), s: fmtN(solvedCount(libLevel)) });
    $('su-lib-pageinfo').textContent = t('pageInfo', { a: fmtN(a), b: fmtN(b), n: fmtN(count) });
    $('su-lib-pageinfo').hidden = !count;
    for (const [id, off] of [['su-lib-prev', libPage <= 0], ['su-lib-nextpage', libPage >= pages - 1]]) Object.assign($(id), { hidden: pages < 2, disabled: off });
    grid.textContent = '';
    $('su-lib-none').hidden = count > 0;
    $('su-lib-none').textContent = count ? '' : t({ open: 'noneOpen', begun: 'noneBegun', done: 'noneDone' }[libShow] || 'loadFailed');
    const frag = document.createDocumentFragment();
    let next = null;      // where the keyboard comes in: the first that is not solved
    for (let k = a; k && k <= b; k++) {
      const n = list ? list[k - 1] : k;
      const cell = document.createElement('button');
      cell.type = 'button';
      cell.className = 'su-libcell';
      cell.dataset.n = String(n);
      cell.style.setProperty('--rank', `${Math.round(100 * n / all)}%`);
      const solved = isSolved(n);
      const started = !solved && going.has(n);
      if (solved) cell.classList.add('is-solved');
      if (started) cell.classList.add('is-started');
      cell.textContent = String(n);
      const time = store.times[`${libLevel}:${n}`];
      const name = t('libNo', { level: levelName(libLevel), n });
      cell.title = `${levelName(libLevel)} #${n}` + (time ? ` · ${fmtTime(time * 1000)}` : '');
      cell.setAttribute('aria-label', solved ? time ? t('libSolvedIn', { name, time: fmtTime(time * 1000) }) : t('libSolved', { name }) : started ? t('libBegun', { name }) : name);
      if (!next && !solved) next = cell;
      frag.appendChild(cell);
    }
    grid.appendChild(frag);
    oneStop(grid, next);
  }
  // Which of the level's puzzles are shown.
  function renderShows() {
    const host = $('su-lib-show'), on = host.contains(document.activeElement);
    host.textContent = '';
    for (const [which, word] of SHOWS) {
      const b = node('button', 'su-seg-btn', t(word));
      b.type = 'button';
      b.setAttribute('role', 'radio');
      b.setAttribute('aria-checked', String(which === libShow));
      b.dataset.which = which;
      b.addEventListener('click', () => { libShow = which; libTo(libLevel, 0); });
      host.appendChild(b);
    }
    oneStop(host);
    if (on) host.querySelector('[aria-checked="true"]').focus({ preventScroll: true });
  }

  // ── The keyboard in a group of choices ───────────────────────────────────
  //
  // A group (radio buttons, tabs, the library's numbers, the calendar's days)
  // is one stop for the Tab key, and the arrow keys go about in it: along the
  // row, and to the nearest of the row over or under it where there are
  // several. Among radio buttons and tabs, what is gone to is chosen. (In the
  // game the arrow keys are the board's, also over the colours.)
  const GROUPS = '[role="radiogroup"]:not(#su-paint), [role="tablist"], [data-rove]';
  const itemsOf = (group) => [...group.querySelectorAll('[role="radio"], [role="tab"], .su-libcell, button.su-cal-day')].filter((b) => !b.disabled);
  // `on`: its stop, or else what is chosen, or the first.
  function oneStop(group, on) {
    const all = itemsOf(group), at = on || all.find((b) => b.matches('[aria-checked="true"], [aria-selected="true"], [aria-current]')) || all[0];
    for (const b of all) b.tabIndex = b === at ? 0 : -1;
  }
  function roveKey(e) {
    if (e.metaKey || e.ctrlKey || e.altKey || e.shiftKey || !/^(?:Arrow(?:Left|Right|Up|Down)|Home|End)$/.test(e.key)) return;
    const on = document.activeElement, group = on && on.closest ? on.closest(GROUPS) : null;
    const all = group ? itemsOf(group) : [], at = all.indexOf(on);
    if (at < 0) return;
    const choice = on.matches('[role="radio"], [role="tab"]'), back = e.key === 'ArrowLeft' || e.key === 'ArrowUp';
    const box = all.map((b) => b.getBoundingClientRect()), me = box[at], other = box.map((r, k) => [Math.abs(r.top - me.top), Math.abs(r.left - me.left), k]).filter(([, , k]) => (back ? me.top - box[k].top : box[k].top - me.top) > me.height / 2);
    let to = e.key === 'Home' ? 0 : e.key === 'End' ? all.length - 1 : at + (back ? -1 : 1);
    if (/Up|Down/.test(e.key) && (other.length || !choice)) { other.sort((a, b) => a[0] - b[0] || a[1] - b[1]); to = other.length ? other[0][2] : at; }
    to = choice ? (to + all.length) % all.length : Math.max(0, Math.min(all.length - 1, to));
    e.preventDefault();
    e.stopPropagation();
    if (to === at) return;
    if (!choice) oneStop(group, all[to]);
    all[to].focus();
    if (choice) all[to].click();
  }

  // ── Daily puzzles ────────────────────────────────────────────────────────

  const TIERS = [['easy', 2, 'dailyEasy'], ['hard', 4, 'dailyHard'], ['expert', 5, 'dailyExpert']];
  // The day's puzzle of a tier: the same for every visitor (SU_RECORD).
  const dailyRef = (key, tier) => R.dailyRef(key, tier, libCount(R.TIER_LEVEL[tier]));
  const dailyStreak = () => R.streak(store.daily, todayKey());
  // The day the daily view shows (null: today) and the month its calendar
  // shows (null: that day's).
  let dailyDay = null, calMonth = null;
  function shownDay() {
    const today = todayKey();
    return dailyDay && R.isDay(dailyDay) && dailyDay < today && dailyDay >= R.DAILY_FIRST ? dailyDay : today;
  }
  function showDay(key) {
    dailyDay = key === todayKey() ? null : key;
    calMonth = R.monthOf(key);
    renderDaily();
    note({ su: 'daily', day: dailyDay });
  }
  async function renderDaily() {
    const today = todayKey();
    const key = shownDay();
    $('su-daily-lead').textContent = key === today ? `${fmtDate(key)}. ${t('dailyLead')}` : t('dailyPastLead', { date: fmtDate(key) });
    $('su-daily-today').hidden = key === today;
    const box = $('su-daily-cards');
    box.textContent = '';
    renderCalendar(key, today);
    try { await libIndex(); } catch (e) { box.textContent = t('loadFailed'); return; }
    if (shownDay() !== key) return;
    box.textContent = '';
    const state = R.dayState(store.daily, store.dailyLate, key);
    for (const [tier, level, word] of TIERS) {
      const ref = dailyRef(key, tier);
      const done = state[tier] === 'day' ? store.daily[key][tier] : 0;
      const late = state[tier] === 'late' ? store.dailyLate[key][tier] : 0;
      const going = !done && !late && begunAt(ref.level).has(ref.n);
      const card = document.createElement('button');
      card.type = 'button';
      card.className = 'su-daily-card' + (done ? ' is-done' : late ? ' is-late' : '');
      card.dataset.tier = tier;
      card.style.setProperty('--lv', LV_COLOUR(level));
      const head = document.createElement('span');
      const chip = document.createElement('span'); chip.className = 'su-chip'; chip.style.setProperty('--chip', LV_COLOUR(level)); chip.textContent = t(word);
      head.appendChild(chip);
      const mini = document.createElement('span');
      const small = document.createElement('small');
      small.textContent = done ? t('dailyDone', { time: fmtTime(done * 1000) }) : late ? t('dailyLate', { time: fmtTime(late * 1000) }) : going ? t('dailyGoing') : t('dailyStart');
      card.append(head, mini, small);
      libPuzzle(ref.level, ref.n).then(({ puzzle }) => {
        mini.innerHTML = smallBoard(puzzle, { size: 270 });
      }).catch(() => {});
      card.addEventListener('click', () => openDaily(key, tier));
      box.appendChild(card);
    }
  }
  // The month's calendar: a day of the archive is a button that shows its
  // puzzles; a dot for each puzzle solved on its day, a ring for one solved
  // later.
  function renderCalendar(key, today) {
    const cal = $('su-cal');
    cal.textContent = '';
    const first = R.monthOf(R.DAILY_FIRST), last = R.monthOf(today);
    let month = calMonth || R.monthOf(key);
    if (month < first) month = first;
    if (month > last) month = last;
    const y = +month.slice(0, 4), m = +month.slice(5, 7) - 1;
    const head = document.createElement('div');
    head.className = 'su-cal-head';
    const nav = document.createElement('div');
    nav.className = 'su-cal-nav';
    const step = (n, icon, word, off) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'su-iconbtn su-cal-step';
      b.dataset.step = String(n);
      b.innerHTML = ICONS[icon];
      b.setAttribute('aria-label', t(word));
      b.disabled = off;
      // the keyboard stays on the arrow, or goes to the other one at the end
      b.addEventListener('click', () => {
        calMonth = R.addMonths(month, n);
        renderCalendar(key, today);
        const same = cal.querySelector(`[data-step="${n}"]`);
        (same.disabled ? cal.querySelector(`[data-step="${-n}"]`) : same).focus({ preventScroll: true });
      });
      return b;
    };
    const title = document.createElement('span');
    title.className = 'su-cal-title';
    title.setAttribute('aria-live', 'polite');
    try { title.textContent = new Date(y, m, 1).toLocaleDateString(LOCALE(), { month: 'long', year: 'numeric' }); } catch (e) { title.textContent = month; }
    nav.append(step(-1, 'left', 'prevMonth', month <= first), title, step(1, 'right', 'nextMonth', month >= last));
    const streak = dailyStreak();
    const st = document.createElement('small');
    st.textContent = `${t('streak')}: ${streak.current} · ${t('bestStreak')}: ${streak.best}`;
    head.append(nav, st);
    const grid = document.createElement('div');
    grid.className = 'su-cal-grid';
    grid.dataset.rove = '';
    for (const d of ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun']) { const s = document.createElement('span'); s.className = 'su-cal-dow'; s.textContent = t(d); s.setAttribute('aria-hidden', 'true'); grid.appendChild(s); }
    const lead = (new Date(y, m, 1).getDay() + 6) % 7;
    for (let k = 0; k < lead; k++) grid.appendChild(document.createElement('span'));
    const days = new Date(y, m + 1, 0).getDate();
    let anyLate = false;
    for (let d = 1; d <= days; d++) {
      const k = `${month}-${String(d).padStart(2, '0')}`;
      const open = k >= R.DAILY_FIRST && k <= today;
      const cell = document.createElement(open ? 'button' : 'span');
      cell.className = 'su-cal-day' + (k === today ? ' is-today' : '') + (k === key ? ' is-shown' : '') + (open ? '' : ' is-off');
      cell.dataset.day = k;
      const num = document.createElement('span');
      num.className = 'su-cal-num';
      num.textContent = String(d);
      const marks = document.createElement('span');
      marks.className = 'su-cal-marks';
      const state = R.dayState(store.daily, store.dailyLate, k);
      let n = 0;
      for (const [tier, level] of TIERS) {
        if (!state[tier]) continue;
        n++;
        const i = document.createElement('i');
        i.className = state[tier] === 'late' ? 'is-late' : 'is-day';
        if (state[tier] === 'late') anyLate = true;
        i.style.setProperty('--lv', LV_COLOUR(level));
        marks.appendChild(i);
      }
      cell.append(num, marks);
      if (open) {
        cell.type = 'button';
        cell.setAttribute('aria-label', fmtDate(k) + (k === today ? `, ${t('dayToday')}` : '') + (n ? `, ${t('dayOf3', { n })}` : ''));
        if (k === key) cell.setAttribute('aria-current', 'date');
        cell.addEventListener('click', () => { showDay(k); const b = $('su-cal').querySelector(`[data-day="${k}"]`); if (b) b.focus({ preventScroll: true }); });
      }
      grid.appendChild(cell);
    }
    cal.append(head, grid);
    oneStop(grid);
    // the key to the marks, when there are rings to tell from dots
    const key2 = document.createElement('div');
    key2.className = 'su-cal-legend';
    key2.hidden = !anyLate;
    for (const [cls, word] of [['is-day', 'legendDay'], ['is-late', 'legendLate']]) {
      const s = document.createElement('span');
      const i = document.createElement('i'); i.className = cls;
      s.append(i, document.createTextNode(t(word)));
      key2.appendChild(s);
    }
    cal.appendChild(key2);
  }

  // ── New puzzles made here (a worker, or this thread) ─────────────────────

  let worker = null;
  let workerJobs = new Map();
  let workerSeq = 0;
  function getWorker() {
    if (worker !== null) return worker;
    try {
      worker = new Worker(WORKER_URL);
      worker.onmessage = (e) => {
        const job = workerJobs.get(e.data.id);
        if (!job) return;
        workerJobs.delete(e.data.id);
        if (e.data.error) job.reject(new Error(e.data.error)); else job.resolve(e.data.result);
      };
      worker.onerror = () => { for (const j of workerJobs.values()) j.reject(new Error('worker')); workerJobs.clear(); worker = false; };
    } catch (e) { worker = false; }
    return worker;
  }
  function inWorker(msg, timeout) {
    const w = getWorker();
    if (!w) return Promise.reject(new Error('no worker'));
    return new Promise((resolve, reject) => {
      const id = ++workerSeq;
      workerJobs.set(id, { resolve, reject });
      w.postMessage(Object.assign({ id }, msg));
      if (timeout) setTimeout(() => { if (workerJobs.has(id)) { workerJobs.delete(id); reject(new Error('timeout')); } }, timeout);
    });
  }
  // A puzzle of a level made here. `noLibrary`: made because the library
  // could not be reached, which the player is told; and should the making
  // fail too, the library is not tried again (that would go round for ever
  // with no connection).
  async function makeNew(level, noLibrary) {
    const mine = ++opening;
    toast(t('making'), 20000);
    const seed = (Math.random() * 4294967296) >>> 0;
    let made = null;
    try {
      made = await inWorker({ make: level, seed }, 20000);
    } catch (e) {
      if (typeof SU_GEN !== 'undefined') { const p = SU_GEN.make(level, C.rng(seed), { tries: 60 }); if (p) made = { puzzle: C.format(p.puzzle), score: p.score }; }
    }
    if (mine !== opening) return;
    hideToast();
    if (!made) {
      if (noLibrary) { toast(t('loadFailed'), 4000); return; }
      toast(t('makeFailed'), 3500); newAtLevel(level); return;
    }
    const puzzle = C.parse(made.puzzle);
    startGame(newGameObject(puzzle, { id: 'gen:' + made.puzzle, kind: 'gen', level, score: made.score }));
    if (noLibrary) toast(t('madeOffline'), 4500);
  }

  // ── Lessons and practice ─────────────────────────────────────────────────

  // What has been practised of a lesson, and that changed.
  const training = (id) => store.training[id] || { done: 0, clean: 0, next: 0, play: 0 };
  const train = (id, how) => change(() => how(store.training[id] = training(id)));
  function lessonStars(id) {
    return Math.min(3, Math.floor(training(id).clean / 3));
  }
  // Mixed practice of a level: a position for one of its techniques, and
  // which one is not told. BUG+1 is left out: a board with two candidates in
  // every cell but one tells by itself. A lesson with an id of its own, so
  // that what is found counts apart.
  const mixedLessons = (level) => LS.LESSONS.filter((l) => l.level === level && l.id !== 'bugPlusOne');
  const mixedOf = (level) => ({ id: 'mixed' + level, level, mixed: true, title: [WORDS.en.mixed, WORDS.sv.mixed], lessons: mixedLessons(level) });
  const lessonDef = (id) => LS.BY_ID[id] || (/^mixed[1-7]$/.test(id) && mixedLessons(+id[5]).length > 1 ? mixedOf(+id[5]) : null);
  const lessonTitle = (def) => def.title[lang === 'sv' ? 1 : 0];
  // The lessons whose techniques hints have been asked for most, twice or
  // more: three at the most.
  const forYou = () => Object.entries(store.asked).filter(([id, n]) => n >= 2 && LS.BY_ID[id])
    .sort((a, b) => b[1] - a[1]).slice(0, 3).map(([id]) => LS.BY_ID[id]);

  function lessonCard(def, desc) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'su-lessoncard' + (def.mixed ? ' is-mixed' : '');
    b.dataset.lesson = def.id;
    b.style.setProperty('--lv', LV_COLOUR(def.level));
    const name = document.createElement('b'); name.textContent = lessonTitle(def);
    const small = document.createElement('small'); small.textContent = desc;
    const stars = document.createElement('span'); stars.className = 'su-stars';
    const n = lessonStars(def.id);
    stars.textContent = n ? '★'.repeat(n) + '☆'.repeat(3 - n) : '';
    b.append(name, small, stars);
    b.addEventListener('click', () => openLesson(def.id));
    return b;
  }
  function renderLessons() {
    const box = $('su-lessons');
    box.textContent = '';
    const group = (title, colour, cards, lead) => {
      const sec = document.createElement('section');
      sec.className = 'su-lesson-group';
      const h = document.createElement('h2');
      const dot = document.createElement('i'); dot.className = 'su-lvdot'; dot.style.setProperty('--lv', colour);
      h.append(dot, document.createTextNode(title));
      sec.appendChild(h);
      if (lead) { const p = document.createElement('p'); p.className = 'su-lesson-lead'; p.textContent = lead; sec.appendChild(p); }
      const list = document.createElement('div');
      list.className = 'su-lesson-list';
      list.append(...cards);
      sec.appendChild(list);
      box.appendChild(sec);
      return sec;
    };
    const mine = forYou();
    if (mine.length) group(t('forYou'), 'var(--accent-line)', mine.map((l) => lessonCard(l, X.short(l.techs[0], lang))), t('forYouLead')).id = 'su-foryou';
    for (const lv of LEVEL_IDS) {
      const cards = LS.LESSONS.filter((l) => l.level === lv).map((l) => lessonCard(l, X.short(l.techs[0], lang)));
      if (!cards.length) continue;
      if (mixedLessons(lv).length > 1) cards.push(lessonCard(mixedOf(lv), t('mixedSub')));
      group(levelName(lv), LV_COLOUR(lv), cards);
    }
  }

  // The practice's task and keys, or the example's steps and the lesson's
  // own buttons.
  function showPractice(on, straight) {
    $('su-practice').hidden = !on;
    $('su-lesson-example-bar').hidden = $('su-lesson-actions').hidden = on || !!straight;
    $('su-lesson-side').parentNode.classList.toggle('is-practice', on);
  }
  // What has just been told is brought into the window down to the foot of
  // `last`, as far as that goes with its beginning in sight: under the
  // board, where the words run under it.
  function seeWhole(first, last) {
    const box = $('su-lesson'), v = box.getBoundingClientRect(), a = first.getBoundingClientRect(), b = $('su-lesson-boardhost').getBoundingClientRect();
    const down = Math.min(last.getBoundingClientRect().bottom + 8 - v.bottom, a.top - 8 - (a.left < b.right ? b.bottom : v.top));
    if (down > 0) box.scrollTop += down;
  }

  let lessonBoard = null;
  let lesson = null;    // { def, values, notes, step, level }
  let practice = null;  // { def, values, notes, steps, step, placing, removed: Map cell->mask, placed: Map, sel, hintLevel }

  // A position in a library puzzle where one of the techniques is the next
  // step (the k-th such step when there are several, for singles).
  async function positionFor(techs, ref, pick) {
    const [lv, n] = ref.split(':').map(Number);
    const { puzzle } = await libPuzzle(lv, n);
    const s = L.makeState(puzzle);
    const hits = [];
    for (let k = 0; k < 400 && !L.isSolved(s); k++) {
      const st = L.nextStep(s, {});
      if (!st) break;
      if (techs.includes(st.t)) {
        hits.push({ values: Int8Array.from(s.v), notes: Uint16Array.from(s.c), step: st, puzzle, ref });
        if (!pick || hits.length > pick) break;
      }
      L.apply(s, st);
    }
    return hits.length ? hits[Math.min(hits.length - 1, pick || 0)] : null;
  }

  // The puzzle a lesson shows its technique in, and those to practise it on:
  // all that need it but that one.
  function exampleOf(def) {
    const tid = def.techs.find((id) => LIB.index.examples[id]);
    return tid ? LIB.index.examples[tid] : null;
  }
  function lessonRefs(def) {
    const idx = LIB.index;
    if (!idx) return [];
    const refs = [], shown = exampleOf(def);
    for (const tid of def.techs) if (idx.uses[tid]) refs.push(...idx.uses[tid].split(',').filter((ref) => ref && ref !== shown));
    return refs;
  }

  // A lesson, or with `practising` its practice at once (mixed practice is
  // nothing else).
  async function openLesson(id, how, practising) {
    const def = lessonDef(id);
    if (!def) { show('train', { how }); return; }
    const straight = !!(practising || def.mixed);
    practice = null;
    refs = null;
    const mine = lesson = { def, values: new Int8Array(81), notes: new Uint16Array(81), step: null, level: 1 };
    show('lesson', { how, entry: { id, practice: straight ? 1 : 0 } });
    setTitle(lessonTitle(def));
    showPractice(false, straight);
    renderLessonText(def);
    sayExample();
    if (!lessonBoard) lessonBoard = B.create($('su-lesson-boardhost'), { id: 'lesson', label: 'Sudoku', mini: false, words: cellWords });
    drawLesson();
    if (straight) { startPractice(); return; }
    try {
      await libIndex();
      const ref = exampleOf(def);
      if (!ref) return;
      const pos = await positionFor(def.techs, ref, 0);
      if (!pos || lesson !== mine || practice) return;
      lesson.values = pos.values; lesson.notes = pos.notes; lesson.step = pos.step; lesson.level = 1; lesson.givens = pos.puzzle;
      drawLesson();
      sayExample();
    } catch (e) { if (lesson === mine) noPosition('loadFailed'); }
  }
  // No position to be had: said where the example's words would be, as the
  // lesson's own stand alone.
  function noPosition(why) {
    if (practice || lesson.step) { toast(t(why)); return; }
    lesson.missing = why;
    sayExample();
  }

  function drawLesson() {
    if (!lesson) return;
    // singles are found by looking at the digits; notes from naked singles on
    const showNotes = L.TECH[lesson.step ? lesson.step.t : 'fullHouse'].level >= 2;
    lessonBoard.update({
      values: lesson.values, givens: lesson.givens || lesson.values, notes: showNotes ? lesson.notes : new Uint16Array(81), colours: null,
      selected: -1, hint: lesson.step ? { step: lesson.step, level: lesson.level } : null, refs, coords: true,
    });
    $('su-lesson-step').textContent = t(lesson.level >= 4 ? 'restart' : lesson.level === 3 ? 'showStep' : 'showPattern');
    $('su-lesson-step').disabled = !lesson.step;
    lightDots('su-lesson-steps', lesson.level - 1);
  }

  function renderLessonText(def) {
    const box = $('su-lesson-text');
    box.textContent = '';
    const chip = document.createElement('span');
    chip.className = 'su-chip';
    chip.style.setProperty('--chip', LV_COLOUR(def.level));
    chip.textContent = levelName(def.level);
    const h = document.createElement('h2');
    h.textContent = lessonTitle(def);
    box.append(chip, h);
    const or = X.words[lang].w.or;
    for (const para of def.mixed ? [t('mixedText', { list: X.words[lang].list(def.lessons.map(lessonTitle), or) })] : def.text[lang === 'sv' ? 'sv' : 'en']) {
      const p = document.createElement('p');
      p.textContent = para;
      box.appendChild(p);
    }
  }
  // What is to be seen of the example so far, in words. The words of all its
  // steps are there, one of them seen, so that nothing moves from step to step.
  function sayExample() {
    const { step, level } = lesson, box = $('su-lesson-now');
    if (!step) { box.textContent = t(lesson.missing || 'lessonNoExample'); return; }
    const state = L.makeState(lesson.values, lesson.notes);
    box.textContent = '';
    for (let k = 1; k <= 4; k++) {
      const p = document.createElement('p');
      p.classList.toggle('is-on', k === level);
      setRich(p, k === 1 ? `${t('lessonExample', { tech: techName(step.t, step) })} ${t('lessonSteps')}` : X.hint(step, k, lang, state).text);
      box.appendChild(p);
    }
  }

  function lessonNext() {
    if (!lesson || !lesson.step) return;
    lesson.level = lesson.level >= 4 ? 1 : lesson.level + 1;
    refs = null;
    drawLesson();
    sayExample();
    seeWhole($('su-lesson-example'), $('su-lesson-example'));
  }

  // The next position to practise a lesson on: null when none is found,
  // undefined when the puzzles could not be fetched.
  async function nextPosition(def) {
    if (def.mixed) return mixedPosition(def);
    const refs = lessonRefs(def);
    if (!refs.length) return null;
    let pos = null, { next } = training(def.id);
    for (let k = 0; k < 6 && !pos; k++) {
      const ref = refs[(next + k * 7) % refs.length];
      const isSingle = L.TECH[def.techs[0]].level <= 2;
      pos = await positionFor(def.techs, ref, isSingle ? 2 + ((next * 5) % 20) : 0).catch(() => undefined);
      next = (next + 1) % refs.length;
    }
    // unless the lesson has been left meanwhile
    if (lesson && lesson.def === def) train(def.id, (tr) => { tr.next = next; });
    return pos;
  }
  // The lesson is drawn by lot first, then a puzzle for it, so that the
  // rare techniques come as often as the common ones.
  async function mixedPosition(def) {
    const any = (list) => list[Math.floor(Math.random() * list.length)];
    let pos = null;
    for (let k = 0; k < 8 && !pos; k++) {
      const tid = any(any(def.lessons).techs.filter((id) => LIB.index.uses[id]));
      if (!tid) continue;
      pos = await positionFor([tid], any(LIB.index.uses[tid].split(',').filter(Boolean)), L.TECH[tid].level <= 2 ? Math.floor(Math.random() * 20) : 0).catch(() => undefined);
    }
    return pos;
  }
  async function startPractice() {
    if (!lesson) return;
    const mine = lesson, def = lesson.def;
    const pos = await libIndex().then(() => nextPosition(def), () => undefined);
    if (lesson !== mine || view !== 'lesson') return;
    if (!pos) { noPosition(pos === undefined ? 'loadFailed' : 'practiceNone'); return; }
    // digits are placed, or candidates removed: whichever the next step does.
    // In mixed practice any step that is there counts.
    const placing = pos.step.place.length > 0;
    const all = L.allSteps(L.makeState(pos.values, pos.notes), def.mixed ? { unique: true, limit: 300 } : { only: new Set(def.techs), limit: 200 })
      .filter((s) => (s.place.length > 0) === placing);
    practice = { def, values: pos.values, notes: pos.notes, givens: pos.puzzle, steps: [pos.step, ...all], step: pos.step, placing, removed: new Map(), placed: new Map(), sel: -1, hintLevel: 0, helped: false, usedHint: false, solved: false };
    lesson.step = null;
    refs = null;
    showPractice(true);
    $('su-lesson').scrollTop = 0;
    sayTask();
    practiceButtons();
    note({ su: 'lesson', id: def.id, practice: 1 });
    drawPractice();
  }
  // The task and what to press, and how many have been found so far.
  function sayTask() {
    const p = practice;
    const tech = techName(p.step.t, p.step);
    $('su-practice-task').textContent = p.def.mixed ? t(p.placing ? 'mixedTaskPlace' : 'mixedTask') : t(p.placing ? 'practiceTaskPlace' : 'practiceTask', { tech });
    sayPractice(t(p.placing ? 'practicePlace' : 'practiceRemove'));
    sayFound();
  }
  function sayFound() { $('su-lesson-now').textContent = t('practiceDone', { n: training(practice.def.id).clean }); }
  function practiceButtons() {
    const done = practice.solved;
    for (const id of ['pad', 'check', 'show', 'hint']) $('su-practice-' + id).hidden = done;
    $('su-practice-next').hidden = !done;
  }
  function sayPractice(text, cls) {
    const el = $('su-practice-say');
    refs = null;
    setRich(el, text);
    el.className = 'su-practice-say' + (cls ? ' ' + cls : '');
    seeWhole(el, $('su-practice'));
  }
  function practiceNotes() {
    const notes = Uint16Array.from(practice.notes);
    for (const [i, m] of practice.removed) notes[i] &= ~m;
    return notes;
  }
  function drawPractice() {
    if (!practice) return;
    const values = Int8Array.from(practice.values);
    for (const [i, d] of practice.placed) values[i] = d;
    const showNotes = L.TECH[practice.step.t].level >= 2;
    const h = practice.hintLevel ? { step: practice.step, level: practice.hintLevel } : null;
    lessonBoard.update({ values, givens: practice.givens, notes: showNotes ? practiceNotes() : new Uint16Array(81), colours: null, selected: practice.sel, peers: practice.hintLevel < 2, quiet: practice.hintLevel >= 2, hint: h, refs, coords: true });
    const pad = $('su-practice-pad');
    for (const key of pad.children) {
      const d = +key.dataset.d;
      const i = practice.sel;
      const on = i >= 0 && !values[i] && (practice.notes[i] & BIT[d]) && !((practice.removed.get(i) || 0) & BIT[d]);
      key.classList.toggle('is-notes', !on && i >= 0 && !(practice.notes[i] & BIT[d]));
    }
  }
  function practiceTap(i) {
    if (!practice || practice.solved) return;
    practice.sel = i;
    drawPractice();
  }
  function practicePress(d) {
    if (!practice || practice.solved || practice.sel < 0) return;
    const i = practice.sel;
    if (practice.values[i]) return;
    if (practice.placing) {
      if (practice.placed.get(i) === d) practice.placed.delete(i); else { practice.placed.clear(); practice.placed.set(i, d); }
    } else {
      if (!(practice.notes[i] & BIT[d])) return;
      const m = (practice.removed.get(i) || 0) ^ BIT[d];
      if (m) practice.removed.set(i, m); else practice.removed.delete(i);
    }
    drawPractice();
  }
  function practiceKey(e) {
    const d = digitOf(e);
    if (d > 0) { e.preventDefault(); practicePress(d); return; }
    const p = practice;
    if (!p) return;
    const mv = ARROWS[e.key];
    if (mv) {
      e.preventDefault();
      const i = p.sel < 0 ? 40 : p.sel;
      p.sel = ((C.ROW[i] + mv[0] + 9) % 9) * 9 + (C.COL[i] + mv[1] + 9) % 9;
      drawPractice();
    } else if (e.key === 'Enter') { e.preventDefault(); if (p.solved) startPractice(); else practiceCheck(); }
  }
  function practiceCheck() {
    const p = practice;
    if (!p || p.solved) return;
    const W = X.words[lang];
    const name = techName(p.step.t, p.step);
    if (p.placing) {
      if (!p.placed.size) { sayPractice(t('practiceNothing'), 'is-bad'); return; }
      const [[i, d]] = [...p.placed];
      const st = p.steps.find((s) => s.place.some(([c, e]) => c === i && e === d));
      if (!st) { sayPractice(p.def.mixed ? t('mixedWrongPlace', { c: W.cell(i), d }) : t('practiceWrongPlace', { tech: name }), 'is-bad'); p.helped = true; return; }
      practiceSolved(st);
      return;
    }
    const removed = [];
    for (const [i, m] of p.removed) for (const d of DIGITS[m]) removed.push([i, d]);
    if (!removed.length) { sayPractice(t('practiceNothing'), 'is-bad'); return; }
    const union = new Set();
    for (const s of p.steps) for (const [i, d] of s.elim) union.add(i * 10 + d);
    const bad = removed.find(([i, d]) => !union.has(i * 10 + d));
    if (bad) { sayPractice(t(p.def.mixed ? 'mixedWrongElim' : 'practiceWrongElim', { c: W.cell(bad[0]), d: bad[1], tech: name }), 'is-bad'); p.helped = true; return; }
    const got = new Set(removed.map(([i, d]) => i * 10 + d));
    const full = p.steps.find((s) => s.elim.every(([i, d]) => got.has(i * 10 + d)));
    if (!full) { sayPractice(t('practiceGoodMore'), 'is-good'); return; }
    practiceSolved(full);
  }
  function practiceSolved(st) {
    const p = practice;
    p.solved = true;
    p.step = st;
    p.hintLevel = 4;
    if (!train(p.def.id, (tr) => {
      tr.done++;
      if (p.helped || p.usedHint) return;
      tr.clean++;
      // one hint fewer to make up for
      const id = LS.OF_TECH[st.t];
      if (store.asked[id] > 1) store.asked[id]--; else delete store.asked[id];
    })) return;
    practiceButtons();
    sayPractice(`${t('practiceGood', { tech: techName(st.t, st) })} ${practiceWords()}`, 'is-good');
    sayFound();
    drawPractice();
    $('su-practice-next').focus({ preventScroll: true });
  }
  const practiceWords = () => wholeWords(practice.step, L.makeState(practice.values, practice.notes));
  function practiceHint() {
    const p = practice;
    if (!p) return;
    p.usedHint = true;
    // the technique's name is told already, but not in mixed practice
    p.hintLevel = Math.min(3, (p.hintLevel || (p.def.mixed ? 0 : 1)) + 1);
    const h = X.hint(p.step, p.hintLevel, lang, L.makeState(p.values, p.notes));
    sayPractice(p.hintLevel === 1 ? `${h.title}. ${h.text}` : h.text);
    drawPractice();
  }
  function practiceShow() {
    const p = practice;
    if (!p) return;
    p.helped = true;
    p.usedHint = true;
    p.solved = true;
    p.hintLevel = 4;
    practiceButtons();
    sayPractice(p.def.mixed ? `${techName(p.step.t, p.step)}. ${practiceWords()}` : practiceWords());
    drawPractice();
  }

  async function playWithLesson() {
    if (!lesson) return;
    const { def } = lesson, came = await indexCame();
    if (!came) { if (came === false) toast(t('loadFailed')); return; }
    const refs = lessonRefs(def);
    if (!refs.length) { toast(t('practiceNone')); return; }
    let play = 0;
    if (!train(def.id, (tr) => { play = ++tr.play; })) return;
    const [lv, n] = refs[play % refs.length].split(':').map(Number);
    openLibrary(lv, n, { tech: def.techs[0] });
  }

  // ── Typing a puzzle in ───────────────────────────────────────────────────

  let createBoard = null;
  // `shown`: the solution drawn over the empty cells, or null; `played`: the
  // puzzle has been opened for play, and the next one typed starts empty.
  const create = { values: new Int8Array(81), sel: 0, timer: 0, result: null, shown: null, played: false };
  function openCreate(how) {
    if (how !== 'none' && create.played) setCreate(null);
    // what was being typed when the page was left
    if (!C.filled(create.values) && store.draft) create.values = C.parse(store.draft) || new Int8Array(81);
    show('create', { how });
    if (!createBoard) createBoard = B.create($('su-create-boardhost'), { id: 'create', label: 'Sudoku', words: cellWords });
    drawCreate();
    checkCreate();
  }
  // Another puzzle in the grid, or none.
  function setCreate(values) {
    create.values = values ? Int8Array.from(values) : new Int8Array(81);
    create.sel = 0;
    create.played = false;
    keepDraft();
  }
  // Kept from digit to digit, so that a page left by mistake loses nothing:
  // on this device, whoever plays here.
  function keepDraft() {
    create.shown = null;
    reread();
    store.draft = C.filled(create.values) ? C.format(create.values) : '';
    keepAll(true);
  }
  function changedCreate() {
    create.played = false;
    keepDraft();
    drawCreate();
    checkCreate();
  }
  function drawCreate() {
    const conflicts = C.conflicts(create.values);
    createBoard.update({ values: create.shown || create.values, givens: create.values, notes: new Uint16Array(81), colours: null, selected: create.sel, peers: true, conflicts, coords: S().coords });
  }
  // From the keys: a digit fills the cell and moves on. From the pad: the
  // same digit again empties the cell, and the cell stays picked.
  function createSet(d, typed) {
    if (create.sel < 0) return;
    if (typed) {
      create.values[create.sel] = d;
      if (create.sel < 80) create.sel++;
    } else create.values[create.sel] = create.values[create.sel] === d ? 0 : d;
    changedCreate();
  }
  // Typing a puzzle row by row: a digit, or 0, . or a space for an empty
  // cell, fills the cell and moves on; Backspace goes back.
  function createKey(e) {
    const d = digitOf(e), mv = ARROWS[e.key];
    const blank = d === 0 || e.key === '.' || e.key === ' ' || e.key === ',';
    if (d > 0) { e.preventDefault(); createSet(d, true); }
    else if (blank) { e.preventDefault(); create.values[create.sel] = 0; if (create.sel < 80) create.sel++; changedCreate(); }
    else if (e.key === 'Backspace') { e.preventDefault(); if (!create.values[create.sel] && create.sel > 0) create.sel--; create.values[create.sel] = 0; changedCreate(); }
    else if (e.key === 'Delete') { e.preventDefault(); create.values[create.sel] = 0; changedCreate(); }
    else if (e.key === 'Enter' && !$('su-create-play').disabled) { e.preventDefault(); createPlay(false); }
    else if (mv) { e.preventDefault(); create.sel = ((C.ROW[create.sel] + mv[0] + 9) % 9) * 9 + (C.COL[create.sel] + mv[1] + 9) % 9; drawCreate(); }
  }
  function sayCreate(text, cls) {
    const el = $('su-create-say');
    el.textContent = text;
    el.className = 'su-create-say' + (cls ? ' ' + cls : '');
  }
  function checkCreate() {
    clearTimeout(create.timer);
    create.result = null;
    createButtons();
    const n = C.filled(create.values);
    if (C.conflicts(create.values).size) { sayCreate(t('clash'), 'is-bad'); return; }
    if (n < 17) { sayCreate(t('tooFew', { n })); return; }
    sayCreate(t('checking'));
    create.timer = setTimeout(() => {
      const r = C.solve(create.values, { limit: 2, nodeCap: 200000 });
      if (r.count === 0) { sayCreate(t('none'), 'is-bad'); return; }
      if (r.count !== 1) { sayCreate(t('many'), 'is-bad'); create.result = { many: true, solution: r.solution }; createButtons(); return; }
      if (isFull(create.values)) { sayCreate(t('allFilled')); return; }
      const g = L.solve(create.values, { keepSteps: true, solution: r.solution });
      const counts = {};
      for (const st of g.steps) if (L.TECH[st.t].level >= 3) counts[st.t] = 1;
      const techs = Object.keys(counts).sort((a, b) => L.TECH[b].score - L.TECH[a].score).slice(0, 4).map((id) => techName(id));
      const level = levelOf(create.values, g.level);
      create.result = { level, score: g.score, solution: r.solution };
      sayCreate(t('unique', { level: levelName(level), techs: techs.length ? techs.join(', ') : techName(g.level >= 2 ? 'nakedSingle' : 'hiddenSingleBox') }), 'is-good');
      createButtons();
    }, 120);
  }
  // Play and the solution path are for a proper puzzle; a solution can be
  // shown wherever there is one.
  function createButtons() {
    const r = create.result;
    $('su-create-play').disabled = $('su-create-path').disabled = !(r && r.level);
    const b = $('su-create-solve');
    b.disabled = !(r && r.solution);
    b.textContent = t(create.shown ? 'hideSolution' : r && r.many ? 'showOne' : 'showSolution');
  }
  function createSolution() {
    const r = create.result;
    if (!r || !r.solution) return;
    create.shown = create.shown ? null : Int8Array.from(r.solution);
    drawCreate();
    createButtons();
  }
  // The puzzle opened for play, or with its solution path beside it.
  function createPlay(path) {
    const r = create.result;
    if (!r || !r.level || !reread()) return;
    const p = Int8Array.from(create.values);
    create.played = true;
    create.shown = null;
    store.draft = '';
    openPuzzle(p, { id: 'own:' + C.format(p), kind: 'own', level: r.level, score: r.score });
    if (path) { analysisTab = 'path'; openAnalysis(); }
  }

  // ── Import: pictures and text ────────────────────────────────────────────

  // What is under review: { image, rotate, pic, corners, digits, conf, removed,
  // sure, one, view, sel, peek, compare }. `sure`: the reader's word that it is
  // the printed puzzle, or a cell was put right by hand; `one`: the digits have
  // one solution; `view`: the straightened grid, as the address of a picture;
  // `peek`: the cell tapped, which shows its piece of it; `compare`: all do.
  let review = null;
  let reviewBoard = null;
  let importAt = 'start';
  let scans = 0;            // goes up when what is being read is not wanted any more
  function openImport(how) {
    show('import', { how });
    importStage('start');
  }
  function importStage(stage) {
    importAt = stage;
    for (const s of ['start', 'camera', 'review', 'corners']) $('su-' + (s === 'start' ? 'import-start' : s)).hidden = s !== stage;
    $('su-import').scrollTop = 0;
    if (stage === 'start') { review = null; scans++; }
  }
  // The review with nothing in it yet, while a picture is opened.
  function openReview() {
    stopCamera();
    importStage('review');
    review = null;
    drawReviewPhoto(null);
    drawReview();
    sayReview(t('scanReading'), 'is-busy');
    return ++scans;
  }

  // A puzzle as text, given to `then`: the box stays, with what is in it, until
  // that is 81 cells.
  function askPaste(then) {
    const why = (text) => (C.parse(text) ? '' : t('pasteBad', { n: (text.match(/[0-9.]/g) || []).length }));
    ask(t('pasteTitle'), t('pasteHelp'), [[t('cancel')], [t('open'), (text) => then(C.parse(text)), true, why]], true);
  }

  async function fileChosen(file) {
    if (!file) return;
    // (what is no picture can be chosen all the same: a text, a progress file)
    if (file.type && !/^image\//.test(file.type)) { fileDropped(file); return; }
    if (view !== 'import') show('import');
    await readPicture(file);
  }
  // A picture opened and read, a file or its address; what cannot be opened as
  // one is said to be none.
  async function readPicture(src) {
    const scan = openReview(), img = await loadImage(src).catch(() => null);
    if (scan !== scans) return;
    if (img) await scanImage(img); else noPicture();
  }
  function noPicture() {
    importStage('start');
    toast(t('scanNoFile'), 5000);
  }
  // A file dropped on the page: a picture is read, a text with a puzzle
  // opened, a progress file offered to be loaded; of any other the page says
  // so (left to itself, the browser would leave the page for the file).
  async function fileDropped(f) {
    if (/^image\//.test(f.type)) { clearTop(); fileChosen(f); return; }
    let text = '';
    try { text = f.size > 8e6 ? '' : await f.text(); } catch (e) { /* said below */ }
    const p = C.parse(text);
    clearTop();
    if (p) openGivens(p, 'own', 0, '', true);
    else if (/\.json$/i.test(f.name) || R.readFile(text, DEFAULTS).store) progressChosen(f);
    else toast(t('scanNoFile'), 5000);
  }
  function loadImage(src) {
    return new Promise((resolve, reject) => {
      const url = typeof src === 'string' ? src : URL.createObjectURL(src);
      const img = new Image();
      img.onload = () => { resolve(img); if (typeof src !== 'string') setTimeout(() => URL.revokeObjectURL(url), 1000); };
      img.onerror = () => reject(new Error('image'));
      img.src = url;
    });
  }
  // The picture as grey levels, its long side at most `max` pixels (and the
  // other one at the least, however thin it is).
  function imageGray(img, max, rotate) {
    const w0 = img.naturalWidth || img.videoWidth || img.width, h0 = img.naturalHeight || img.videoHeight || img.height;
    const k = Math.min(1, max / Math.max(w0, h0));
    const w = Math.max(1, Math.round(w0 * k)), h = Math.max(1, Math.round(h0 * k));
    const turn = ((rotate || 0) % 4 + 4) % 4;
    const cw = turn % 2 ? h : w, ch = turn % 2 ? w : h;
    const cv = document.createElement('canvas');
    cv.width = cw; cv.height = ch;
    const cx = cv.getContext('2d', { willReadFrequently: true });
    cx.translate(cw / 2, ch / 2);
    cx.rotate(turn * Math.PI / 2);
    cx.drawImage(img, -w / 2, -h / 2, w, h);
    const data = cx.getImageData(0, 0, cw, ch);
    return { gray: SU_SCAN.toGray(data.data, cw, ch), w: cw, h: ch, canvas: cv };
  }

  // The picture read (SU_SCAN.read) and shown for review. `corners`: the
  // grid's, put there by hand. `rotate`: how the player turned the picture
  // (then it stays so; else one on its side is turned by the reader).
  async function scanImage(img, corners, rotate) {
    review = review && review.image === img ? review : { image: img, rotate: 0 };
    const mine = review, scan = ++scans;
    const here = () => review === mine && scan === scans;   // (or the player has gone on to something else)
    if (rotate !== undefined) mine.rotate = rotate;
    try { mine.pic = imageGray(img, 1600, mine.rotate); } catch (e) { noPicture(); return; }      // (none that the browser can draw)
    const pic = mine.pic;
    // the picture as it came and an empty board, until it is read
    Object.assign(mine, { digits: null, sel: -1, peek: -1, compare: false });
    drawReviewPhoto(null);
    drawReview();
    sayReview(SU_SCAN.ready() ? t('scanReading') : t('modelLoading'), 'is-busy');
    try { await loadModel(); } catch (e) {
      // the picture stays: pressed again, only the reader is fetched
      if (!here()) return;
      Object.assign(mine, { corners: corners || defaultCorners(pic.w, pic.h), digits: new Int8Array(81), conf: new Float32Array(81).fill(1), removed: new Map(), sure: false, one: false });
      drawReview();
      sayReview(t('modelFailed'), 'is-bad', t('scanByHand'));
      offerRetry(() => scanImage(img, corners, rotate));
      return;
    }
    if (!here()) return;
    sayReview(t('scanReading'), 'is-busy');
    const longer = setTimeout(() => { if (here()) sayReview(t('scanLonger'), 'is-busy'); }, 1500);
    const how = { corners: corners || null, still: rotate !== undefined };
    let res = null;
    try {
      res = await inWorker({ scan: Object.assign({ gray: pic.gray, w: pic.w, h: pic.h }, how) }, 30000);
    } catch (e) {
      // on the page's own thread, and so not for long
      try { res = SU_SCAN.read(pic.gray, pic.w, pic.h, C, Object.assign({ ms: 2500 }, how)); } catch (err) { /* no grid is found in it */ }
    }
    clearTimeout(longer);
    if (!here()) return;
    if (res && res.turn) {
      mine.rotate = (mine.rotate + res.turn) % 4;
      mine.pic = imageGray(img, 1600, mine.rotate);
    }
    mine.corners = res ? res.corners : corners || defaultCorners(pic.w, pic.h);
    mine.digits = res ? Int8Array.from(res.digits) : new Int8Array(81);
    mine.conf = res ? Float32Array.from(res.conf) : new Float32Array(81).fill(1);
    mine.removed = new Map(res ? res.removed : []);
    mine.sure = !!res && res.sure;
    mine.one = false;
    drawReviewPhoto(res && res.warped);
    judgeReview();
  }
  function defaultCorners(w, h) {
    const m = Math.min(w, h) * 0.1;
    return [[m, m], [w - m, m], [w - m, h - m], [m, h - m]];
  }
  let modelPromise = null;
  function loadModel() {
    if (SU_SCAN.ready()) return Promise.resolve();
    if (!modelPromise) {
      modelPromise = SAFE.text(DATA + 'digits.json?v=20261129b').then((text) => {
        const m = JSON.parse(text);
        SU_SCAN.setModel(m);
        return inWorker({ model: m }, 10000).catch(() => null);
      }).catch((e) => { modelPromise = null; throw e; });
    }
    return modelPromise;
  }
  // The picture in its square: as it came, or the grid in it straightened,
  // which the board's cells then show their pieces of.
  function drawReviewPhoto(warped) {
    const cv = $('su-review-canvas'), cx = cv.getContext('2d');
    let grid = '';
    if (warped) {
      cv.width = cv.height = warped.size;
      const id = cx.createImageData(warped.size, warped.size);
      warped.data.forEach((v, i) => { id.data[i * 4] = id.data[i * 4 + 1] = id.data[i * 4 + 2] = v; id.data[i * 4 + 3] = 255; });
      cx.putImageData(id, 0, 0);
      grid = cv.toDataURL('image/jpeg', 0.9);
    } else if (review && review.pic) {
      cv.width = review.pic.w; cv.height = review.pic.h;
      cx.drawImage(review.pic.canvas, 0, 0);
    } else cv.width = cv.height = 1;
    if (review) review.view = grid;
    $('su-review-boardhost').style.setProperty('--photo', grid ? `url("${grid}")` : 'none');
  }

  // The cells the reader was unsure of: digits, and marks it left out.
  function doubts() {
    const out = new Set();
    if (review && review.digits) for (let i = 0; i < 81; i++) if (review.digits[i] ? review.conf[i] < 0.9 : review.removed.has(i)) out.add(i);
    return out;
  }
  // The board as read. The picture shows in the cells there is a reason to
  // compare: those in doubt where the whole is, the one tapped, or all.
  function drawReview() {
    if (!reviewBoard) reviewBoard = B.create($('su-review-boardhost'), { id: 'review', label: 'Sudoku', photo: true, words: cellWords });
    const r = review && review.digits ? review : null;
    const digits = r ? r.digits : new Int8Array(81), notes = new Uint16Array(81), unsure = doubts(), photo = new Set();
    if (r) for (const [i, d] of r.removed) if (!digits[i]) notes[i] = BIT[d];
    if (r && r.view) for (let i = 0; i < 81; i++) if (r.compare || i === r.peek || (unsure.has(i) && !(r.one && r.sure))) photo.add(i);
    reviewBoard.update({ values: digits, givens: digits, notes, colours: null, selected: r ? r.sel : -1, peers: false, conflicts: C.conflicts(digits), unsure, photo });
    const at = r && r.view ? r.sel : -1, ring = $('su-review-ring'), all = $('su-review-compare');
    ring.hidden = at < 0;
    if (at >= 0) { ring.style.left = C.COL[at] * 100 / 9 + '%'; ring.style.top = C.ROW[at] * 100 / 9 + '%'; }
    all.disabled = !(r && r.view);
    all.setAttribute('aria-pressed', String(!!(r && r.compare)));
  }
  // The verdict, beside the picture; `more`, under the keys: what there is to
  // know for putting it right.
  function sayReview(text, cls, more, ready) {
    const el = $('su-review-say'), busy = cls === 'is-busy';
    el.textContent = text;
    el.className = 'su-review-say' + (cls ? ' ' + cls : '');
    $('su-review-more').textContent = more || '';
    $('su-review').classList.toggle('is-busy', busy);
    $('su-review-corners').disabled = busy;
    $('su-review-play').disabled = !ready;
    offerRetry(null);
  }
  // Play's place taken by what has to be done over again.
  let retry = null;
  function offerRetry(fn) {
    retry = fn;
    $('su-review-retry').hidden = !fn;
    $('su-review-play').hidden = !!fn;
  }
  function judgeReview() {
    if (review.pic && !review.view && !C.filled(review.digits)) {
      // no grid was found, and nothing is put in by hand yet
      sayReview(t('scanNoGrid'), 'is-bad', t('scanByHand'));
      drawReview();
      return;
    }
    const clash = C.conflicts(review.digits).size > 0;
    const count = clash ? 0 : C.solve(review.digits, { limit: 2, nodeCap: 200000 }).count;
    review.one = count === 1;
    const sure = review.one && review.sure, full = review.one && isFull(review.digits);
    let left = 0;
    for (const [i] of review.removed) if (!review.digits[i]) left++;
    const more = [review.view ? t('scanRead', { n: C.filled(review.digits) }) : t('scanByHand')];
    if (doubts().size > left) more.push(t(review.view && !sure ? 'scanMarkedShown' : 'scanMarked'));
    if (left) more.push(left === 1 ? t('scanTidiedOne') : t('scanTidied', { n: left }));
    sayReview(t(clash ? 'clash' : count === 0 ? 'scanNone' : count > 1 ? 'scanMany' : full ? 'allFilled' : sure ? 'scanUnique' : 'scanDoubt'),
      sure && !full ? 'is-good' : review.one ? '' : 'is-bad', more.join(' '), review.one && !full);
    drawReview();
  }
  // A cell tapped shows its piece of the picture; tapped again, its digit.
  function reviewTap(i) {
    if (!review || !review.digits) return;
    review.peek = review.sel === i && review.peek === i ? -1 : i;
    review.sel = i;
    drawReview();
  }
  function reviewPress(d) {
    if (!review || !review.digits || review.sel < 0) return;
    // the digit that is there: taken out, or, where the reader was unsure of it, confirmed
    putReviewed(review.digits[review.sel] === d && review.conf[review.sel] >= 0.9 ? 0 : d);
  }
  // A cell put right, or confirmed, by hand: that one is sure. The whole is
  // when something was changed, or nothing is left in doubt.
  function putReviewed(d) {
    const i = review.sel, changed = review.digits[i] !== d;
    review.digits[i] = d;
    review.conf[i] = 1;
    review.removed.delete(i);
    review.peek = -1;
    if (changed || !doubts().size) review.sure = true;
    judgeReview();
  }
  function reviewKey(e) {
    if (importAt !== 'review' || !review || !review.digits) return;
    const d = digitOf(e);
    if (d >= 0 && review.sel >= 0) { e.preventDefault(); if (d) reviewPress(d); else putReviewed(0); return; }
    if ((e.key === 'Backspace' || e.key === 'Delete') && review.sel >= 0) { e.preventDefault(); putReviewed(0); return; }
    if (e.key === 'Enter' && !$('su-review-play').disabled) { e.preventDefault(); reviewPlay(); return; }
    const mv = ARROWS[e.key];
    if (!mv) return;
    e.preventDefault();
    const i = review.sel < 0 ? 40 : review.sel;
    review.sel = review.peek = ((C.ROW[i] + mv[0] + 9) % 9) * 9 + (C.COL[i] + mv[1] + 9) % 9;
    drawReview();
  }
  function reviewPlay() {
    if (!review || !review.digits) return;
    stopCamera();
    openGivens(Int8Array.from(review.digits), 'imp', 0);
  }

  // The corners by hand: the four as they are put (`hand`), until the grid is
  // read with them; Cancel leaves the review as it was. A corner goes as far
  // as the finger that moves it, from where that came down, so that it can be
  // seen beside it.
  let hand = null, grip = null;
  const handles = () => [...$('su-corners-view').querySelectorAll('.su-corner')];
  function openCorners(byKeys) {
    if (!review || !review.pic) return;
    const pic = review.pic, cv = $('su-corners-canvas');
    hand = (review.corners || defaultCorners(pic.w, pic.h)).map((p) => [...p]);
    cv.width = pic.w; cv.height = pic.h;
    cv.getContext('2d').drawImage(pic.canvas, 0, 0);
    $('su-corners-lines').ownerSVGElement.setAttribute('viewBox', `0 0 ${pic.w} ${pic.h}`);
    $('su-corners-view').style.setProperty('--ar', pic.w / pic.h);
    importStage('corners');
    drawCorners();
    if (byKeys) handles()[0].focus();
  }
  function closeCorners(byKeys) {
    importStage('review');
    if (byKeys) $('su-review-corners').focus();
  }
  function readCorners() {
    importStage('review');
    scanImage(review.image, clockwise(hand));
  }
  // The four in order, wherever each was dragged: the one at the upper left first.
  function clockwise(q) {
    const mid = [0, 1].map((k) => q.reduce((sum, p) => sum + p[k], 0) / 4);
    const round = (p) => Math.atan2(p[1] - mid[1], p[0] - mid[0]);
    const r = [...q].sort((p, o) => round(p) - round(o));
    const first = r.reduce((best, p, k) => (p[0] + p[1] < r[best][0] + r[best][1] ? k : best), 0);
    return [...r.slice(first), ...r.slice(0, first)];
  }
  function drawCorners() {
    const { width, height } = $('su-corners-canvas');
    $('su-corners-lines').setAttribute('points', clockwise(hand).join(' '));
    handles().forEach((b, k) => { b.style.left = `${hand[k][0] / width * 100}%`; b.style.top = `${hand[k][1] / height * 100}%`; });
  }
  function putCorner(k, x, y) {
    const { width, height } = $('su-corners-canvas');
    hand[k] = [Math.max(0, Math.min(width, x)), Math.max(0, Math.min(height, y))];
    drawCorners();
  }
  function cornerPoint(ev) {
    const cv = $('su-corners-canvas'), r = cv.getBoundingClientRect();
    return [(ev.clientX - r.left) / r.width * cv.width, (ev.clientY - r.top) / r.height * cv.height];
  }
  function cornerKey(e) {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.key === 'Enter') { e.preventDefault(); readCorners(); return; }
    const k = handles().indexOf(e.target), mv = ARROWS[e.key];
    if (k < 0 || !mv) return;
    e.preventDefault();
    const { width, height } = $('su-corners-canvas'), step = Math.max(width, height) / (e.shiftKey ? 40 : 300);
    putCorner(k, hand[k][0] + mv[1] * step, hand[k][1] + mv[0] * step);
  }

  // The live camera
  let stream = null, camTimer = 0, camStable = 0, camLast = null;
  const letGo = (s) => { if (s) for (const tr of s.getTracks()) tr.stop(); };
  async function startCamera() {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) { toast(t('cameraNo'), 3500); return; }
    const asked = ++scans;
    let given = null;
    try {
      given = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment', width: { ideal: 1920 }, height: { ideal: 1080 } }, audio: false });
    } catch (e) { /* said below */ }
    // the browser asks first, and the player may have gone on to something
    // else before the answer: then the camera is let go at once
    if (asked !== scans || view !== 'import') { letGo(given); return; }
    if (!given) { toast(t('cameraNo'), 3500); return; }
    stream = given;
    importStage('camera');
    const video = $('su-video');
    video.srcObject = stream;
    try { await video.play(); } catch (e) { /* plays when it can */ }
    if (stream !== given) return;
    $('su-camera-say').textContent = t('cameraAim');
    camStable = 0; camLast = null;
    loadModel().catch(() => { /* said when there is something to read */ });
    camTimer = setInterval(cameraLook, 220);
  }
  function stopCamera() {
    clearInterval(camTimer);
    camTimer = 0;
    letGo(stream);
    stream = null;
    const v = $('su-video');
    if (v) v.srcObject = null;
  }
  function cameraLook() {
    const video = $('su-video');
    if (!video.videoWidth) return;
    const pic = imageGray(video, 480, 0);
    const q = SU_SCAN.locate(pic.gray, pic.w, pic.h);
    const ov = $('su-camera-overlay');
    const r = ov.getBoundingClientRect();
    ov.width = Math.round(r.width * (window.devicePixelRatio || 1));
    ov.height = Math.round(r.height * (window.devicePixelRatio || 1));
    const cx = ov.getContext('2d');
    cx.clearRect(0, 0, ov.width, ov.height);
    if (!q) { camStable = 0; camLast = null; $('su-camera-say').textContent = t('cameraAim'); return; }
    // object-fit: cover mapping from video pixels to the overlay
    const k = Math.max(ov.width / pic.w, ov.height / pic.h);
    const ox = (ov.width - pic.w * k) / 2, oy = (ov.height - pic.h * k) / 2;
    cx.lineWidth = 4;
    cx.strokeStyle = '#3fb86e';
    cx.beginPath();
    q.forEach(([x, y], n) => (n ? cx.lineTo(ox + x * k, oy + y * k) : cx.moveTo(ox + x * k, oy + y * k)));
    cx.closePath();
    cx.stroke();
    const moved = camLast ? Math.max(...q.map(([x, y], n) => Math.hypot(x - camLast[n][0], y - camLast[n][1]))) : 1e9;
    camLast = q;
    camStable = moved < pic.w * 0.02 ? camStable + 1 : 0;
    $('su-camera-say').textContent = t('cameraFound');
    if (camStable >= 4) cameraShoot();
  }
  // How sharp a frame is: the energy of its edges (a Laplacian) on a small
  // grey copy. A hand's shake blurs digits into smudges and specks.
  function sharpness(canvas) {
    const w = 320, h = Math.max(1, Math.round(canvas.height * 320 / canvas.width));
    const small = document.createElement('canvas');
    small.width = w; small.height = h;
    const cx = small.getContext('2d', { willReadFrequently: true });
    cx.drawImage(canvas, 0, 0, w, h);
    const g = SU_SCAN.toGray(cx.getImageData(0, 0, w, h).data, w, h);
    let e = 0;
    for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
      const i = y * w + x;
      const l = 4 * g[i] - g[i - 1] - g[i + 1] - g[i - w] - g[i + w];
      e += l * l;
    }
    return e / (w * h);
  }
  async function cameraShoot() {
    const video = $('su-video');
    if (!video.videoWidth) return;
    clearInterval(camTimer);
    const shot = ++scans;
    // three frames a moment apart, and the sharpest of them
    let cv = null, best = -1;
    for (let k = 0; k < 3; k++) {
      if (k) await new Promise((r) => setTimeout(r, 110));
      if (shot !== scans) return;     // (the camera was left)
      const frame = document.createElement('canvas');
      frame.width = video.videoWidth; frame.height = video.videoHeight;
      frame.getContext('2d').drawImage(video, 0, 0);
      const sh = sharpness(frame);
      if (sh > best) { best = sh; cv = frame; }
    }
    await readPicture(cv.toDataURL('image/jpeg', 0.92));
  }

  // ── Statistics ───────────────────────────────────────────────────────────

  function renderStats() {
    const cards = $('su-stat-cards');
    cards.textContent = '';
    const all = Object.values(store.stats);
    const solved = all.reduce((n, s) => n + (s.solved || 0), 0);
    const time = all.reduce((n, s) => n + (s.time || 0), 0);
    const streak = dailyStreak();
    const lessons = Object.entries(store.training).filter(([id, x]) => LS.BY_ID[id] && x.done).length;
    const clean = all.reduce((n, s) => n + (s.clean || 0), 0);
    for (const [v, k] of [[solved, 'totalSolved'], [fmtTime(time), 'totalTime'], [solved ? `${Math.round(100 * clean / solved)} %` : '–', 'cleanShare'], [streak.current, 'streak'], [streak.best, 'bestStreak'], [lessons, 'lessonsDone']]) {
      const d = document.createElement('div'); d.className = 'su-stat';
      const b = document.createElement('b'); b.textContent = String(v);
      const s = document.createElement('small'); s.textContent = t(k);
      d.append(b, s);
      cards.appendChild(d);
    }
    const tbl = $('su-stat-table');
    tbl.textContent = '';
    const head = document.createElement('tr');
    for (const k of ['perLevel', 'totalSolved', 'best', 'average', 'noHints']) { const th = document.createElement('th'); th.textContent = t(k); head.appendChild(th); }
    const thead = document.createElement('thead'); thead.appendChild(head);
    const tbody = document.createElement('tbody');
    for (const lv of LEVEL_IDS) {
      const s = store.stats[lv] || {};
      const tr = document.createElement('tr');
      const name = document.createElement('td');
      const dot = document.createElement('i'); dot.className = 'su-lvdot'; dot.style.setProperty('--lv', LV_COLOUR(lv));
      name.append(dot, document.createTextNode(levelName(lv)));
      tr.appendChild(name);
      for (const v of [s.solved || 0, s.best ? fmtTime(s.best) : '–', s.solved ? fmtTime(s.time / s.solved) : '–', s.clean || 0]) {
        const td = document.createElement('td'); td.textContent = String(v); tr.appendChild(td);
      }
      tbody.appendChild(tr);
    }
    tbl.append(thead, tbody);
    renderTimes();
    renderGames();
  }

  // ── Your times: a level's last games solved, as columns ─────────────────
  //
  // One column a game, the latest on the right, in the level's colour; the
  // average as a dashed line and the fastest named. A pointer over a column
  // or the arrow keys (the chart is one stop of the Tab key) show its game.

  const CHART_N = 30;
  let timesLevel = 0;     // the level shown (0: the level of the last game)
  let chartAt = -1;       // the column shown in words, or -1
  let chartList = [];
  let chartGeom = null;
  function renderTimes() {
    const hist = store.history;
    const levels = LEVEL_IDS.filter((lv) => hist.some((e) => e.level === lv));
    const seg = $('su-times-levels');
    const host = $('su-chart');
    const back = keepPlace(seg);
    seg.textContent = '';
    if (!levels.length) {
      seg.hidden = true;
      host.hidden = true;
      $('su-times-lead').textContent = t('timesNone');
      return;
    }
    if (!levels.includes(timesLevel)) {
      const lastLv = hist.length ? hist[hist.length - 1].level : 0;
      timesLevel = levels.includes(lastLv) ? lastLv : levels[0];
    }
    seg.hidden = levels.length < 2;       // (the line under it names the level)
    host.hidden = false;
    for (const lv of levels) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'su-seg-btn';
      b.setAttribute('role', 'tab');
      b.setAttribute('aria-selected', String(lv === timesLevel));
      b.dataset.level = String(lv);
      const dot = document.createElement('i'); dot.className = 'su-lvdot'; dot.style.setProperty('--lv', LV_COLOUR(lv));
      b.append(dot, document.createTextNode(levelName(lv)));
      b.addEventListener('click', () => { timesLevel = lv; chartAt = -1; renderTimes(); });
      seg.appendChild(b);
    }
    back();
    oneStop(seg);
    chartList = R.levelEntries(hist, timesLevel, CHART_N);
    const level = levelName(timesLevel);
    $('su-times-lead').textContent = chartList.length === 1 ? t('timesLeadOne', { level }) : t('timesLead', { n: chartList.length, level });
    if (chartAt >= chartList.length) chartAt = -1;
    drawChart();
  }
  // A step for the time axis: a round time that gives at most four lines.
  function chartStep(max) {
    for (const s of [10, 15, 30, 60, 120, 300, 600, 900, 1200, 1800, 3600, 7200, 14400, 28800]) if (max / s <= 4) return s;
    return Math.ceil(max / 4 / 3600) * 3600;
  }
  function drawChart() {
    const host = $('su-chart');
    const svgHost = $('su-chart-svg');
    const list = chartList;
    if (!list.length) { svgHost.textContent = ''; return; }
    const W = Math.max(240, Math.round(svgHost.clientWidth || host.clientWidth || 600));
    const H = 200;
    const padL = 46, padR = 52, padT = 24, padB = 8;       // (on the right the average's name and time, beside the columns)
    const pw = W - padL - padR, ph = H - padT - padB;
    const secs = list.map((e) => e.secs);
    let max = 0, min = Infinity, minAt = 0, sum = 0;
    secs.forEach((v, k) => { if (v > max) max = v; if (v < min) { min = v; minAt = k; } sum += v; });
    const avg = sum / secs.length;
    const step = chartStep(max * 1.1);
    const top = Math.max(step, Math.ceil(max * 1.1 / step) * step);
    const y = (v) => padT + ph - (v / top) * ph;
    const slots = Math.max(list.length, 12);
    const slot = pw / slots;
    const bw = Math.min(24, Math.max(3, slot - Math.max(2, slot * 0.3)));
    const x = (k) => padL + k * slot + (slot - bw) / 2;
    const parts = [];
    for (let v = 0; v <= top + 1e-9; v += step) {
      const yy = y(v).toFixed(1);
      parts.push(`<line class="su-chart-grid${v ? '' : ' is-base'}" x1="${padL}" x2="${W - padR}" y1="${yy}" y2="${yy}"/>`);
      parts.push(`<text class="su-chart-axis" x="${padL - 7}" y="${yy}" dy="0.35em" text-anchor="end">${fmtTime(v * 1000)}</text>`);
    }
    list.forEach((e, k) => {
      parts.push(`<rect class="su-chart-hit${k === chartAt ? ' is-on' : ''}" x="${(padL + k * slot).toFixed(1)}" y="${padT}" width="${slot.toFixed(1)}" height="${ph}" data-k="${k}"/>`);
    });
    list.forEach((e, k) => {
      const x0 = x(k), y1 = y(e.secs), y0 = y(0);
      const r = Math.min(4, bw / 2, y0 - y1);
      const d = `M${x0.toFixed(1)},${y0.toFixed(1)}V${(y1 + r).toFixed(1)}Q${x0.toFixed(1)},${y1.toFixed(1)} ${(x0 + r).toFixed(1)},${y1.toFixed(1)}`
        + `H${(x0 + bw - r).toFixed(1)}Q${(x0 + bw).toFixed(1)},${y1.toFixed(1)} ${(x0 + bw).toFixed(1)},${(y1 + r).toFixed(1)}V${y0.toFixed(1)}Z`;
      parts.push(`<path class="su-chart-bar${k === chartAt ? ' is-on' : ''}" d="${d}" data-k="${k}"/>`);
    });
    const ya = y(avg).toFixed(1);
    parts.push(`<line class="su-chart-avg" x1="${padL}" x2="${W - padR + 5}" y1="${ya}" y2="${ya}"/>`);
    parts.push(`<text class="su-chart-avgword" x="${W}" y="${(+ya - 3).toFixed(1)}" text-anchor="end">${esc(t('chartAvgWord'))}</text><text class="su-chart-avgword is-time" x="${W}" y="${(+ya + 10).toFixed(1)}" text-anchor="end">${fmtTime(avg * 1000)}</text>`);
    if (list.length > 1) {
      // over its column, and over the average's line too where that would go through it
      const cx = Math.max(padL + 14, Math.min(W - padR - 14, x(minAt) + bw / 2));
      const cy = y(min) - 6, by = y(avg) > cy - 11 && y(avg) < cy + 4 ? y(avg) - 4 : cy;
      parts.push(`<text class="su-chart-best" x="${cx.toFixed(1)}" y="${by.toFixed(1)}" text-anchor="middle">${fmtTime(min * 1000)}</text>`);
    }
    svgHost.innerHTML = `<svg viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" aria-hidden="true">${parts.join('')}</svg>`;
    chartGeom = { padL, slot, bw, x, y, W };
    host.style.setProperty('--lv', LV_COLOUR(timesLevel));
    host.setAttribute('aria-label', `${t('chartWords', { level: levelName(timesLevel), n: list.length, best: fmtTime(min * 1000), avg: fmtTime(avg * 1000) })} ${t('chartKeys')}`);
    showChartTip(chartAt);
  }
  const esc = (text) => String(text).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  // What a history entry was, in a few words: the day, the hints, the
  // mistakes, and for a day's puzzle solved on a later day, that.
  function entryWords(e) {
    const bits = [fmtDate(R.dayKey(new Date(e.at)), true)];
    if (e.hints) bits.push(e.hints === 1 ? t('hintsOne') : t('hintsN', { n: e.hints }));
    if (e.mistakes) bits.push(e.mistakes === 1 ? t('mistakesOne') : t('mistakesN', { n: e.mistakes }));
    if (e.late) bits.push(t('solvedLater'));
    return bits;
  }
  function showChartTip(k) {
    const tip = $('su-chart-tip');
    const host = $('su-chart');
    for (const el of host.querySelectorAll('.is-on')) el.classList.remove('is-on');
    const e = chartList[k];
    if (!e || !chartGeom) { tip.hidden = true; tip.textContent = ''; return; }
    for (const el of host.querySelectorAll(`[data-k="${k}"]`)) el.classList.add('is-on');
    tip.textContent = '';
    const b = document.createElement('b'); b.textContent = fmtTime(e.secs * 1000);
    const s = document.createElement('span'); s.textContent = entryWords(e).join(' · ');
    tip.append(b, s);
    tip.hidden = false;
    // over its column, within the chart's box
    const g = chartGeom;
    const svgHost = $('su-chart-svg');
    const cx = svgHost.offsetLeft + g.x(k) + g.bw / 2;
    const w = tip.offsetWidth;
    tip.style.left = `${Math.max(0, Math.min(host.clientWidth - w, cx - w / 2))}px`;
    tip.style.top = `${Math.max(0, svgHost.offsetTop + g.y(e.secs) - tip.offsetHeight - 10)}px`;
  }
  function chartIndexAt(ev) {
    if (!chartGeom) return -1;
    const r = $('su-chart-svg').getBoundingClientRect();
    const k = Math.floor((ev.clientX - r.left - chartGeom.padL) / chartGeom.slot);
    return k >= 0 && k < chartList.length ? k : -1;
  }
  function chartKey(ev) {
    const n = chartList.length;
    if (!n) return;
    let k = chartAt < 0 ? n - 1 : chartAt;
    if (ev.key === 'ArrowLeft') k = Math.max(0, k - 1);
    else if (ev.key === 'ArrowRight') k = Math.min(n - 1, k + 1);
    else if (ev.key === 'Home') k = 0;
    else if (ev.key === 'End') k = n - 1;
    else if (ev.key === 'Escape') { chartAt = -1; showChartTip(-1); return; }
    else return;
    ev.preventDefault();
    chartAt = k;
    showChartTip(k);
  }

  // ── Your games: every game solved, the latest first ─────────────────────

  let gamesShown = 20;
  function renderGames() {
    const list = $('su-games-list');
    const hist = store.history;
    list.textContent = '';
    $('su-games-lead').textContent = hist.length ? t('gamesLead') : t('gamesNone');
    const shown = hist.slice(-gamesShown).reverse();
    for (const e of shown) {
      const li = document.createElement('li');
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'su-game-row';
      b.style.setProperty('--lv', e.level ? LV_COLOUR(e.level) : 'var(--text-muted)');
      const dot = document.createElement('i'); dot.className = 'su-lvdot';
      const text = document.createElement('span');
      text.className = 'su-game-text';
      const name = document.createElement('b');
      name.textContent = gameTitle({ kind: e.kind, level: e.level, n: e.n, date: e.date || '', tech: e.tech || '', givens: e.givens });
      const small = document.createElement('small');
      small.textContent = entryWords(e).join(' · ');
      text.append(name, small);
      const time = document.createElement('span');
      time.className = 'su-game-time';
      time.textContent = fmtTime(e.secs * 1000);
      b.append(dot, text, time);
      b.addEventListener('click', () => replayEntry(e));
      li.appendChild(b);
      list.appendChild(li);
    }
    $('su-games-more').hidden = hist.length <= gamesShown;
  }
  // A game of the history played again: a library puzzle by its number
  // (carried on, if it is in progress), any other by its clues.
  function replayEntry(e) {
    if ((e.kind === 'lib' || e.kind === 'daily') && e.level && e.n) { openLibrary(e.level, e.n, e.tech ? { tech: e.tech } : null); return; }
    const p = e.givens ? C.parse(e.givens) : null;
    if (!p) return;
    const kind = ['gen', 'imp', 'own', 'shared'].includes(e.kind) ? e.kind : 'imp';
    openPuzzle(p, { id: `${kind}:${C.format(p)}`, kind, level: e.level, tech: e.tech || '' });
  }

  // ── Settings ─────────────────────────────────────────────────────────────

  // A setting chosen. Those that go with the screen are this device's,
  // whoever plays here by now.
  function choose(key, value) {
    if (!reread() && !R.SCREEN.includes(key)) return;
    S()[key] = value;
    keepAll(R.SCREEN.includes(key));
    if (key === 'lang') setLang(value, false); else applySettings();
  }
  // The end of a question about something that goes: that it goes on the
  // family's other devices, too.
  const also = () => (typeof KVOT_FAMILY !== 'undefined' ? KVOT_FAMILY.also('sudoku') : '');
  const shared = () => typeof KVOT_FAMILY !== 'undefined' && KVOT_FAMILY.on('sudoku');

  let shownAs = '';       // the settings that the dialog shows
  const node = (tag, cls, text) => {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text !== undefined) e.textContent = text;
    return e;
  };
  // Every setting, in sections one below the other (splitUp puts their names
  // beside them). `at`: the section to begin at.
  function openSettings(at) {
    const body = $('su-settings-body');
    shownAs = JSON.stringify(S());
    body.textContent = '';
    const section = (id, title) => {
      const s = node('section', 'su-sec'), h = node('h3', 'su-sec-title', title);
      s.dataset.sec = id;
      h.id = `su-set-${id}-title`;
      h.tabIndex = -1;
      s.setAttribute('aria-labelledby', h.id);
      s.appendChild(h);
      body.appendChild(s);
      return s;
    };
    const setting = (into, title, help) => {
      const box = node('div', 'su-set');
      box.appendChild(node('div', 'su-set-title', title));
      if (help) box.appendChild(node('div', 'su-set-help', help));
      into.appendChild(box);
      return box;
    };
    // One of a few. `now`, what it is, and `pick`, what a choice does, are for
    // what is not among the page's own settings.
    const seg = (into, title, help, key, options, now, pick) => {
      const box = setting(into, title, help), is = now || (key === 'lang' ? lang : S()[key]);
      const g = node('div', 'su-seg'); g.setAttribute('role', 'radiogroup'); g.setAttribute('aria-label', title);
      for (const [value, label, picture] of options) {
        const b = node('button', 'su-seg-btn');
        b.type = 'button';
        b.setAttribute('role', 'radio');
        b.dataset.set = key;
        b.dataset.value = value;
        b.setAttribute('aria-checked', String(is === value));
        b.tabIndex = is === value ? 0 : -1;
        if (picture) { b.append(picture, node('span', '', label)); g.classList.add('su-seg-pictures'); } else b.textContent = label;
        if (key === 'lang') b.lang = value;
        b.addEventListener('click', (e) => {
          if (pick) pick(value); else choose(key, value);
          openSettings();
          // the choices are drawn again: the keyboard stays where it was
          const same = e.detail ? null : body.querySelector(`[data-set="${key}"][data-value="${value}"]`);
          if (same) same.focus({ preventScroll: true });
        });
        g.appendChild(b);
      }
      box.appendChild(g);
    };
    const checks = (into, title, list) => {
      const box = setting(into, title);
      for (const [key, word] of list) {
        // a setting for what this browser cannot do is not offered
        if (key === 'awake' && !navigator.wakeLock) continue;
        const label = node('label', 'su-check'), input = document.createElement('input');
        input.type = 'checkbox';
        input.checked = !!S()[key];
        input.dataset.set = key;
        input.addEventListener('change', () => choose(key, input.checked));
        label.append(input, node('span', '', t(word)));
        box.appendChild(label);
      }
    };
    const button = (id, word, fn) => {
      const b = node('button', 'su-btn', t(word));
      b.type = 'button';
      b.id = id;
      b.addEventListener('click', fn);
      return b;
    };

    const looks = section('looks', t('secLooks'));
    seg(looks, t('setLang'), '', 'lang', [['en', 'English'], ['sv', 'Svenska']]);
    seg(looks, t('setTheme'), t('setThemeHelp'), 'theme', [['auto', t('themeAuto')], ['light', t('themeLight')], ['dark', t('themeDark')]], themeNow(), chooseTheme);
    seg(looks, t('setLook'), '', 'look', [['plain', t('lookPlain'), lookPicture('plain')], ['paper', t('lookPaper'), lookPicture('paper')], ['contrast', t('lookContrast'), lookPicture('contrast')]]);
    seg(looks, t('setDigits'), '', 'digits', [['normal', t('digitsNormal')], ['large', t('digitsLarge')]]);
    seg(looks, t('setSide'), t('setSideHelp'), 'side', [['right', t('sideRight')], ['left', t('sideLeft')]]);

    const play = section('play', t('secPlay'));
    seg(play, t('setMistakes'), t('setMistakesHelp'), 'mistakes', [['show', t('mistakesShow')], ['clash', t('mistakesClash')], ['never', t('mistakesNever')]]);
    checks(play, t('setHelpers'), [['peers', 'setPeers'], ['same', 'setSame'], ['shade', 'setShade'], ['autoNotes', 'setAutoNotes'], ['counts', 'setCounts'], ['coords', 'setCoords'], ['celebrate', 'setCelebrate']]);
    checks(play, t('setTime'), [['timer', 'setTimer'], ['idle', 'setIdle'], ['awake', 'setAwake']]);
    seg(play, t('newGame'), t('setNewHelp'), 'newFrom', [['order', t('newOrder')], ['any', t('newAny')]]);
    seg(play, t('setNotesStart'), '', 'notesStart', [['empty', t('notesEmpty')], ['all', t('notesAll')]]);
    seg(play, t('setHints'), '', 'hintStyle', [['steps', t('hintsSteps')], ['all', t('hintsAll')]]);

    // filled in, and shown where there is a server, by the family link
    const family = section('family', t('setFamily'));
    family.dataset.familyIf = '';
    family.hidden = true;
    const link = node('div', 'su-set'), linkBox = node('div');
    Object.assign(linkBox.dataset, { family: '', text: 'su-set-help', row: 'su-set-row', button: 'su-btn' });
    link.appendChild(linkBox);
    family.appendChild(link);

    const device = section('device', t('secDevice'));
    installSetting(device, setting);
    device.appendChild(offlineSetting());

    const data = section('data', t('setData'));
    const kept = setting(data, t('setKept'), t('fileHelp'));
    const files = node('div', 'su-set-row');
    files.append(button('su-save-file', 'saveFile', saveProgress), button('su-load-file', 'loadFile', () => $('su-progress-file').click()));
    const copies = node('div', 'su-kept'); copies.id = 'su-kept';
    keptSetting(copies, button);
    const reset = button('su-reset-all', 'resetAll', () => ask(t('askResetAll'), t(shared() ? 'askResetAllShared' : 'askResetAllText'), [[t('no')], [t('yes'), () => {
      if (!reread()) return;
      save(true);
      const was = store, ofFamily = shared();
      // before all else: nothing of this is to go on the family's other devices
      if (typeof KVOT_FAMILY !== 'undefined') KVOT_FAMILY.stop('sudoku');
      // the copies go too, now: the page may be closed the next moment
      const past = SAFE.clear().catch(() => []);
      SAFE.dropAside();
      goOnWith(R.sound(null));
      toast(t('isForgotten'), 0, ofFamily ? null : [t('undo'), async () => { goOnWith(was); SAFE.putBack(await past).catch(() => {}); }]);
    }, true]]));
    const resets = node('div', 'su-set-row');
    resets.appendChild(reset);
    kept.append(files, copies, resets);

    aboutSetting(section('about', t('secAbout')), setting, button);
    if (typeof KVOT_FAMILY !== 'undefined') KVOT_FAMILY.refresh();
    if ($('su-settings').open) splits.settings.mark();
    else { openDialog($('su-settings')); body.scrollTop = 0; splits.settings.from(); }
    if (typeof at === 'string') splits.settings.go(at);
  }

  // A corner of a board as a look has it: clues, digits of one's own, notes,
  // and the picked cell in its row and column.
  function lookPicture(look) {
    const m = node('span', 'su-mini');
    m.dataset.board = look;
    m.setAttribute('aria-hidden', 'true');
    for (const [cls, text] of [['is-given', '5'], ['is-peer is-note', '1 8'], ['is-user', '3'], ['is-given is-peer', '7'], ['is-user is-sel', '4'], ['is-peer', ''], ['is-note', '2 6'], ['is-given is-peer', '1'], ['is-given', '9']]) m.appendChild(node('i', cls, text));
    return m;
  }

  // The theme is the whole site's (site.js): it remembers one that is chosen,
  // and as the device has it is to have none remembered.
  function themeNow() {
    let kept = null;
    try { kept = localStorage.getItem('kvot-theme'); } catch (e) { return KVOT.currentTheme(); }
    return kept === 'light' || kept === 'dark' ? kept : 'auto';
  }
  function chooseTheme(v) {
    const to = v !== 'auto' ? v : matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
    if (KVOT.currentTheme() !== to) KVOT.toggleTheme();
    try { if (v === 'auto') localStorage.removeItem('kvot-theme'); else localStorage.setItem('kvot-theme', v); } catch (e) { /* it holds for this visit */ }
  }

  // The page as an app of its own: by the browser's question, or, where it has
  // none, by a menu of the browser's, and then in words. Such an app of
  // Safari's has a store of its own.
  function installSetting(into, setting) {
    const app = OFFLINE.installed(), way = OFFLINE.way();
    if (!app && !way) return;
    const box = setting(into, t('setInstall'), t(app ? 'installed' : 'installHelp'));
    box.id = 'su-set-install';
    if (way === 'ask') {
      const row = node('div', 'su-set-row'), b = node('button', 'su-btn', t('installGo'));
      b.type = 'button';
      b.id = 'su-install';
      b.addEventListener('click', () => { OFFLINE.install(); });
      row.appendChild(b);
      box.appendChild(row);
    } else if (way) box.append(node('div', 'su-set-help', t(way === 'ios' ? 'installIos' : 'installMac')), node('div', 'su-set-help', t('installAlone')));
  }

  // What the page is, and what to write in a letter when something goes wrong.
  const version = () => [...document.querySelectorAll('script[src], link[href]')].map((e) => (/[?&]v=(\d{8}[a-z]?)/.exec(e.src || e.href) || ['', ''])[1]).sort().pop();
  function aboutSetting(into, setting, button) {
    const box = setting(into, t('version', { v: version() }), t('aboutText'));
    box.append(node('div', 'su-set-help', t('aboutMade')));
    const links = node('div', 'su-set-links');
    // As HTML: where the page stands alone, in a repository of its own, such a
    // link goes to the page on kvotab.se (scripts/tool-repos/build.py).
    links.innerHTML = '<a href="./privacy.html" target="_blank" rel="noopener"></a><a></a>';
    links.firstChild.textContent = t('privacy');
    links.lastChild.textContent = t('writeUs');
    links.lastChild.href = `mailto:pa@kvotab.se?subject=${encodeURIComponent(`Sudoku ${version()}`)}`;
    const row = node('div', 'su-set-row');
    row.appendChild(button('su-copy-facts', 'copyFacts', () => copyText(facts())));
    box.append(links, node('div', 'su-set-help', t('copyFactsHelp')), row);
  }
  const faults = [];
  function noteFault(e) {
    const why = e.reason || e.error, at = e.filename ? ` (${e.filename.replace(/^.*\//, '')}:${e.lineno})` : '';
    faults.push(`${why && why.message ? `${why.name}: ${why.message}` : e.message || String(why || e.type)}${at}`.slice(0, 300));
    if (faults.length > 5) faults.shift();
  }
  function facts() {
    const what = SAFE.tally(store), own = Object.keys(DEFAULTS).filter((k) => S()[k] !== DEFAULTS[k]).map((k) => `${k} ${S()[k]}`);
    return [
      `Sudoku ${version()}`, navigator.userAgent,
      `window ${window.innerWidth} x ${window.innerHeight} at ${window.devicePixelRatio}, ${KVOT.currentTheme()}, ${lang}, ${OFFLINE.installed() ? 'an app' : 'in the browser'}, ${navigator.onLine === false ? 'no network' : 'network'}, ${unkept ? 'keeps nothing' : 'keeps'}`,
      `view ${view}${game ? `, ${game.id}` : ''}`,
      `solved ${what.solved}, in progress ${what.going}${shared() ? ', in a family' : ''}`,
      `settings: ${own.join(', ') || 'as they come'}`,
      `faults: ${faults.join(' | ') || 'none'}`,
    ].join('\n');
  }

  // A long dialog in sections (`data-sec`) whose names stand beside it
  // (`data-go`): a name pressed brings its section up, and the name of the one
  // that is read is marked. The section stays where it was brought when
  // something over it is filled in or drawn anew.
  function splitUp(nav, body) {
    let to = '';        // gone to by its name: marked, and held, until the reader goes on by themselves...
    let left = 0;       // ...and how far under the top it was brought: the last ones never reach it
    const parts = () => [...body.querySelectorAll('[data-sec]')].filter((s) => s.offsetParent);
    const read = () => {
      const all = parts(), top = body.getBoundingClientRect().top + 40;
      if (to || !all.length) return to;
      if (body.scrollTop > 0 && body.scrollTop + body.clientHeight >= body.scrollHeight - 2) return all[all.length - 1].dataset.sec;
      return (all.filter((s) => s.getBoundingClientRect().top <= top).pop() || all[0]).dataset.sec;
    };
    const mark = () => {
      const at = read();
      for (const b of nav.querySelectorAll('[data-go]')) {
        const on = b.dataset.go === at;
        if (on === (b.getAttribute('aria-current') === 'true')) continue;
        if (on) b.setAttribute('aria-current', 'true'); else b.removeAttribute('aria-current');
        // (brought into view where the names have no room, as in the row of a phone)
        const r = b.getBoundingClientRect(), n = nav.getBoundingClientRect();
        if (on && nav.scrollWidth > nav.clientWidth) nav.scrollLeft += r.left - n.left - (n.width - r.width) / 2;
        if (on && nav.scrollHeight > nav.clientHeight && (r.top < n.top || r.bottom > n.bottom)) nav.scrollTop += r.top - n.top - (n.height - r.height) / 2;
      }
    };
    const named = (id) => parts().find((s) => s.dataset.sec === id);
    const under = (s) => s.getBoundingClientRect().top - body.getBoundingClientRect().top;
    const hold = () => {
      const s = to && named(to);
      if (s) { body.scrollTop += under(s); left = under(s); }
      mark();
    };
    const go = (id) => {
      const s = named(id), h = s && s.querySelector('h3');
      if (!s) return;
      to = id;
      hold();
      if (h) h.focus({ preventScroll: true });
    };
    new MutationObserver(hold).observe(body, { childList: true, characterData: true, subtree: true, attributes: true, attributeFilter: ['hidden'] });
    // (a screen reader brings what it reads into sight with no wheel and no key)
    body.addEventListener('scroll', () => { const s = to && named(to); if (s && Math.abs(under(s) - left) > 2) to = ''; mark(); }, { passive: true });
    // (heard before what is pressed does its thing; and a screen reader's press is a click and nothing else)
    for (const own of ['wheel', 'touchmove', 'pointerdown', 'keydown', 'click']) body.addEventListener(own, () => { to = ''; }, { passive: true, capture: true });
    nav.addEventListener('click', (e) => { const b = e.target.closest('[data-go]'); if (b) go(b.dataset.go); });
    return { mark, go, from: () => { to = ''; mark(); } };
  }
  const splits = {};

  // ── Progress as a file ───────────────────────────────────────────────────

  function saveProgress() {
    if (!reread()) return;
    save(true);
    const name = `sudoku-progress-${todayKey()}.json`;
    saveAs(name, R.packFile(store));
    toast(t('progressSaved', { name }));
  }
  async function progressChosen(file) {
    if (!file) return;
    let text = '';
    try { text = file.size > 8e6 ? '' : await file.text(); } catch (e) { text = ''; }
    const got = R.readFile(text, DEFAULTS);
    if (got.error) { toast(t(got.error === 'newer' ? 'fileNewer' : got.error === 'notJson' ? 'fileNotJson' : 'fileNotOurs'), 4500); return; }
    let when = got.saved;
    const d = new Date(got.saved);
    if (got.saved && !isNaN(d)) {
      try { when = d.toLocaleString(LOCALE(), { day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit' }); } catch (e) { when = got.saved; }
    }
    ask(t('askLoad'), t('askLoadText', { date: when || '?' }) + (shared() ? ` ${t('askLoadShared')}` : ''), [[t('cancel')], [t('load'), () => useProgress(got.store), true]]);
  }
  // A store read from a file or a copy takes the place of this browser's. It
  // has no mark, so what a family shares is not taken for removed by it. What
  // was here before is among the copies, and back at a press (but for a
  // family: there the two have been put together by then).
  function useProgress(next, word) {
    if (!reread()) return;
    save(true);
    const was = store;
    copyNow('before');
    goOnWith(next);
    toast(t(word || 'progressLoaded'), 0, shared() || !SAFE.worth(was) ? null : [t('undo'), () => goOnWith(was)]);
  }
  // Another store in the place of the one here: nothing of the one before
  // stays on the board, in what is typed in or in the settings.
  function goOnWith(next) {
    clearTimeout(saveTimer);
    store = next;
    store.settings = Object.assign({}, DEFAULTS, next.settings);
    if (!store.settings.lang) store.settings.lang = lang;
    game = null;
    loose = false;
    emptyHands();
    const g = gameOf(store.current);
    if (g) seat(g);
    Object.assign(create, { values: new Int8Array(81), sel: 0, shown: null, played: false });
    keepAll();
    checkCreate();
    closeDialog($('su-settings'));
    setLang(S().lang, false);
    applySettings();
    show(ROOT);
  }

  // ── Copies from earlier days (SU_SAFE) ───────────────────────────────────

  // How it stands now, kept as this day's: at the start, when a game is solved
  // and when the page is left; or, 'before', as it was before it is replaced.
  // A browser that keeps none does without.
  const copyNow = (why) => SAFE.put(store, why || 'day').catch(() => false);
  function fmtMoment(at) {
    const day = R.dayKey(new Date(at)), today = todayKey();
    let time = '';
    try { time = new Date(at).toLocaleTimeString(LOCALE(), { hour: '2-digit', minute: '2-digit' }); } catch (e) { /* the day alone */ }
    return `${day === today ? t('dayToday') : day === R.addDays(today, -1) ? t('dayYesterday') : fmtDate(day)} ${time}`.trim();
  }
  // What there is in a store or a copy, in a few words.
  const tallyWords = (c) => [c.solved === 1 ? t('statsSubOne') : t('statsSub', { n: c.solved }), c.going && t(c.going === 1 ? 'goingOne' : 'goingN', { n: c.going }),
    c.lessons && t(c.lessons === 1 ? 'lessonOne' : 'lessonsN', { n: c.lessons }), c.mine && t(c.mine === 1 ? 'mineOne' : 'mineN', { n: c.mine })].filter(Boolean).join(', ');
  // What is kept here, whether it lasts, the copies to go back to and what
  // was put aside. The browser is asked beforehand whether it lasts: a line
  // that came a moment after the others would move what is about to be pressed.
  let lasts = null;
  function keptSetting(box, button) {
    const line = (cls) => { const p = document.createElement('p'); p.className = cls; box.appendChild(p); return p; };
    const what = SAFE.tally(store);
    const here = line('su-set-help');
    here.textContent = SAFE.worth(store) ? t('keptHere', { what: tallyWords(what) }) : t('keptNone');
    const last = line('su-set-help');
    last.id = 'su-kept-lasts';
    const sayLasts = (yes) => {
      lasts = yes;
      last.textContent = yes === null ? '' : t(yes ? 'keptLasts' : 'keptMay');
      last.hidden = yes === null;
      if (yes !== false) return;
      const ask = button('su-ask-last', 'askKeep', async () => { const got = await SAFE.askToLast(true); if (!last.isConnected) return; sayLasts(got); if (!got) { last.textContent = t('keptNo'); } });
      ask.className = 'su-link';
      last.append(' ', ask);
    };
    last.hidden = true;
    if (SAFE.worth(store)) {
      sayLasts(lasts);
      SAFE.lasting().then((yes) => { if (last.isConnected && yes !== lasts) sayLasts(yes); });
    }
    const past = document.createElement('details');
    past.className = 'su-copies';
    past.id = 'su-copies';
    const head = document.createElement('summary'); head.textContent = t('copiesTitle');
    const help = document.createElement('p'); help.className = 'su-set-help'; help.textContent = t('copiesHelp');
    const rows = document.createElement('div'); rows.className = 'su-copies-list';
    past.append(head, help, rows);
    box.appendChild(past);
    SAFE.list(SAFE.whoOf(store)).then((copies) => {
      if (!copies.length) rows.textContent = t('copiesNone');
      for (const c of copies) {
        const row = document.createElement('div'); row.className = 'su-copy';
        row.dataset.copy = c.key;
        const text = document.createElement('span');
        const b = document.createElement('b'); b.textContent = capital(fmtMoment(c.at));
        const small = document.createElement('small'); small.textContent = tallyWords(c) + (c.why === 'before' ? ` · ${t('copyBefore')}` : '');
        text.append(b, small);
        const go = document.createElement('button'); go.type = 'button'; go.className = 'su-btn su-btn-quiet'; go.textContent = t('goBack');
        go.setAttribute('aria-label', t('goBackTo', { when: fmtMoment(c.at) }));
        go.addEventListener('click', () => ask(t('askGoBack', { when: fmtMoment(c.at) }), `${capital(tallyWords(c))}. ${t(shared() ? 'askLoadShared' : 'askGoBackText')}`,
          [[t('cancel')], [t('goBack'), () => useCopy(c), true]]));
        row.append(text, go);
        rows.appendChild(row);
      }
    }).catch(() => { past.hidden = true; });
    const torn = SAFE.aside();
    if (!torn) return;
    const p = line('su-set-help');
    p.textContent = t('asideText');
    const row = document.createElement('div'); row.className = 'su-set-row';
    row.append(button('su-aside-save', 'saveFile', () => { const name = `sudoku-damaged-${todayKey()}.txt`; saveAs(name, torn); toast(t('progressSaved', { name })); }),
      button('su-aside-drop', 'remove', () => { SAFE.dropAside(); openSettings(); }));
    box.appendChild(row);
  }
  const capital = (s) => s.charAt(0).toUpperCase() + s.slice(1);
  async function useCopy(c) {
    let next = null;
    try { next = await SAFE.get(c.key); } catch (e) { toast(t('copyFailed'), 5000); return; }
    useProgress(next, 'copyUsed');
  }
  // What was kept here could not be read: the latest copy is offered. In a
  // family the other devices have it, and it comes by itself.
  async function tellDamaged() {
    if (shared()) { toast(t('damagedShared'), 7000); return; }
    const [last] = await SAFE.list('').catch(() => []);
    if (last) {
      ask(t('damaged'), t('damagedCopy', { when: fmtMoment(last.at), what: tallyWords(last) }), [[t('beginAnew')], [t('goBackTo', { when: fmtMoment(last.at) }), () => useCopy(last), true]]);
    } else ask(t('damaged'), t('damagedNone'), [[t('loadFile'), () => $('su-progress-file').click()], [t('ok'), null, true]]);
  }
  // Something written to a file of that name, by the browser's own saving.
  function saveAs(name, text) {
    const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = name;
    a.hidden = true;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10000);
  }

  // ── From another tab, or another device ──────────────────────────────────

  // Is somebody in the middle of something? Then nothing that is new from
  // other devices comes in. A page that has not been touched for two minutes
  // is in nobody's hands, whatever was begun on it; nor is what lies under
  // the settings or the family's own dialog.
  let handsAt = 0, held = null;       // what a finger or the mouse is down on
  function busy() {
    if (Math.abs(Date.now() - handsAt) > 120000) return false;
    if (held || !$('su-menu').hidden || document.querySelector('.su-dialog[open]:not(#su-settings, #su-solved)')) return true;
    if (document.querySelector('dialog[open]')) return false;
    return (view === 'game' && !!game && !game.done && !!(lock || brush !== null || multi() || hint || card || pathOpen()))
      || (view === 'lesson' && !!practice && !practice.solved)
      || (view === 'create' && !create.played && C.filled(create.values) > 0)
      || (view === 'import' && importAt !== 'start');
  }

  // The store is another than what the screen was drawn from, `was`: the same
  // player has done something in another tab or on another device. If it was
  // the puzzle on the board here that was gone on with there, too, there is one
  // game of it more, and that is said: it may be the one that is looked for.
  function settle(was) {
    const boards = (s) => Object.values(s.games).filter((o) => R.sameName(o.id, game.id)).length;
    const two = playing(game) && boards(was) > 0 && boards(store) > boards(was);
    follow();
    freshen();
    if (two && view === 'game') toast(t('alsoPlayed'), 5000);
  }
  // Nothing is drawn anew under a finger, or what it presses would be gone.
  let drawing = 0;
  function freshen() {
    clearTimeout(drawing);
    if (held && busy()) { drawing = setTimeout(freshen, 100); return; }
    wearSettings();
    // a puzzle that is typed in or read off a picture is the page's own, and is not checked once more
    if (!['game', 'lesson', 'create', 'import'].includes(view)) steady(redraw, $('su-' + view));
  }
  let wearing = 0;
  function wearSettings() {
    clearTimeout(wearing);
    if (S().lang && S().lang !== lang) setLang(S().lang, false);
    applySettings();
    if (!$('su-settings').open || JSON.stringify(S()) === shownAs) return;
    if (busy() && onDevices(held)) wearing = setTimeout(wearSettings, 100);
    else steady(openSettings, $('su-settings-body'));
  }
  // Whether this is a setting of the device's own. One that is being pressed
  // is chosen whoever plays here by now, so it is not drawn anew just then. Any
  // other is: what the one before was pressing is not for who plays here now.
  function onDevices(e) {
    const box = e && e.closest && e.closest('#su-settings .su-seg-btn, #su-settings .su-check');
    const it = box && (box.dataset.set ? box : box.querySelector('[data-set]'));
    return !!it && (it.dataset.set === 'theme' || R.SCREEN.includes(it.dataset.set));
  }
  // What becomes of the game on the board. While its board is among the kept
  // ones, whatever it is called there, it stays, with the hint or the path
  // open over it and what can be done again. Gone on with elsewhere, it is as
  // it was left there; but a board is not changed under somebody's hands.
  // Solved elsewhere, or put away, it stays for as long as it is looked at.
  let waiting = 0;
  function follow() {
    clearTimeout(waiting);
    if (!playing(game)) return;
    const o = serialise(game), mine = R.boardOf(o), there = store.games[o.id], kept = keptBoard(o.id) === mine ? there : keptAs(o.id, mine);
    if (kept) {
      if (kept.id !== o.id) rename(kept.id);
      for (const k of ['kind', 'date', 'tier', 'tech', 'beat']) game[k] = kept[k];
      for (const k of ['elapsed', 'mistakes', 'hints', 'checks']) game[k] = Math.max(game[k], kept[k]);
      game.revealed = game.revealed || kept.revealed;
      basis = mine;
      loose = false;
    } else if (there && !loose) {
      if (view === 'game' && busy()) { waiting = setTimeout(follow, 1000); return; }
      closeAnalysis();
      seat(deserialise(there));
      hint = null; card = null; picks = new Set(); wrongShown = new Map();
      lastTick = performance.now();
      if (view === 'game') { renderAll(); toast(t('carriedOn')); }
    } else if (R.isSolved(store.history, o)) {
      game.over = true;
      if (store.current === o.id) store.current = null;
      if (view === 'game') { noteDone(); toast(t('solvedElsewhere'), 5000); } else game = null;
    } else if (!loose && view !== 'game') game = null;
  }
  // Lists drawn anew under somebody who looks at them: they stay where they
  // are, and so does the keyboard.
  async function steady(draw, box) {
    const buttons = () => [...box.querySelectorAll('button, input')], top = (b) => b.getBoundingClientRect().top;
    const which = (b) => (Object.keys(b.dataset).length ? JSON.stringify(b.dataset) : callOf(b));
    const on = document.activeElement, first = box.scrollTop > 0 && buttons().find((b) => b.offsetParent && top(b) >= top(box)), was = first && top(first);
    await draw();
    const again = (b) => (b.isConnected ? b : (b.id && $(b.id)) || buttons().find((x) => which(x) === which(b)));
    if (first && again(first)) box.scrollTop += top(again(first)) - was;
    if (on && !on.isConnected && again(on)) again(on).focus({ preventScroll: true });
  }

  // Somebody else plays here now. What the one before had on the board is
  // among the games that are theirs, and nothing of it goes on here.
  function turnOver() {
    clearTimeout(saveTimer);
    clearTimeout(waiting);
    document.querySelectorAll('.su-dialog[open]:not(#su-settings)').forEach((d) => closeDialog(d));
    closeMenu();
    closeAnalysis();
    hideToast();
    stopWave(true);
    game = lesson = practice = null;
    loose = false;
    emptyHands();
    goingAll = false; gamesShown = 20; timesLevel = 0; chartAt = -1;
    wearSettings();
    show(ROOT);
  }

  // What SU_FAMILY asks of the page: the store with all that has been done
  // up to now; the store marked; and another store to go on with, which has
  // what the family's other devices have done in it, or is somebody else's.
  const door = {
    store() { reread(); if (loose) save(true); return store; },
    stamp(mark) { if (reread()) { store.mark = mark; keep(); } },
    take(next) {
      const was = store, other = strangers(was, next);
      store = next;
      keep();
      if (other) turnOver(); else settle(was);
    },
    busy,
  };

  // ── Offline ──────────────────────────────────────────────────────────────
  //
  // sudoku-sw.js answers from a copy of the page when there is no network
  // (SU_OFFLINE sees to it that the copy is whole). The puzzles of the
  // library come in as they are played; all of them only when asked.

  const WORKER_URL = './sudoku/js/sudoku-worker.js?v=20261223';
  // what the page is made of and its own text does not name
  const UNNAMED = [DATA + 'index.json?v=20261129', DATA + 'digits.json?v=20261129b', WORKER_URL];
  let offlineWords = '';
  let keeping = null;
  function registerOffline() {
    OFFLINE.register(UNNAMED).then(settleLibrary).catch(() => {});
  }
  // The sets of an earlier library go; one that was kept whole is kept whole
  // again.
  async function settleLibrary(whole) {
    if (!whole) return;
    await libIndex();
    const gone = await OFFLINE.drop(/\/sudoku\/data\/l\d-\d\d\.txt$/, new URL(chunkUrl(1, 0), location.href).search);
    if (gone && gone >= libraryUrls().length) keepLibrary();
  }
  // A page left open for days (an app on a home screen is) says so when the
  // site has a newer version: looked for when it is come back to, half an
  // hour after the last time at the soonest.
  const LOOK_EVERY = { ms: 30 * 60e3 };
  let lookedAt = Date.now();
  function lookForNewer() {
    if (Date.now() - lookedAt < LOOK_EVERY.ms || location.protocol === 'file:') return;
    lookedAt = Date.now();
    OFFLINE.newer().then((yes) => {
      if (yes) tell('newer', { text: ['newerThere'], buttons: [['newerLoad', () => { save(true); location.reload(); }]] });
    }).catch(() => { lookedAt = -Infinity; /* no network: at the next return */ });
  }
  function libraryUrls() {
    const idx = LIB.index;
    if (!idx) return [];
    const size = idx.chunk || 1000;
    const out = [];
    for (const lv of LEVEL_IDS) for (let c = 0; c < Math.ceil(libCount(lv) / size); c++) out.push(new URL(chunkUrl(lv, c), location.href).href);
    return out;
  }
  async function libraryKept() {
    await libIndex();
    const urls = libraryUrls();
    return { n: await OFFLINE.count(urls), total: urls.length };
  }
  function sayOffline(text) {
    offlineWords = text;
    const line = $('su-offline-line');
    if (line) line.textContent = text;
  }
  function offlineSetting() {
    const box = document.createElement('div'); box.className = 'su-set'; box.id = 'su-set-offline';
    const h = document.createElement('div'); h.className = 'su-set-title'; h.textContent = t('setOffline');
    const p = document.createElement('div'); p.className = 'su-set-help'; p.textContent = OFFLINE.ready() ? t('offlineHelp') : t('offlineNone');
    box.append(h, p);
    if (!OFFLINE.ready()) return box;
    const line = document.createElement('div'); line.className = 'su-set-help su-offline-line'; line.id = 'su-offline-line';
    line.setAttribute('aria-live', 'polite');
    line.textContent = offlineWords;
    const row = document.createElement('div'); row.className = 'su-set-row';
    const btn = document.createElement('button'); btn.type = 'button'; btn.className = 'su-btn'; btn.id = 'su-offline-all'; btn.textContent = t('offlineAll');
    btn.disabled = !!keeping;
    btn.addEventListener('click', keepLibrary);
    row.appendChild(btn);
    box.append(line, row);
    if (!keeping) {
      libraryKept().then(({ n, total }) => {
        sayOffline(n >= total ? t('offlineDone') : t('offlineCount', { n, total }));
        const b = $('su-offline-all');
        if (b && n >= total) b.hidden = true;
      }).catch(() => {});
    }
    return box;
  }
  // Every set of the library into the copy.
  function keepLibrary() {
    if (keeping) return keeping;
    const btn = $('su-offline-all');
    if (btn) btn.disabled = true;
    keeping = (async () => {
      let total = 0, done = 0, failed = 0;
      try {
        await libIndex();
        const urls = libraryUrls();
        total = urls.length;
        done = await OFFLINE.count(urls);
        const say = () => sayOffline(t('offlineWorking', { n: done, total }));
        say();
        failed = await OFFLINE.keep(urls, () => { done++; say(); });
      } catch (e) { failed++; }
      sayOffline(failed ? t('offlineFailed') : t('offlineDone'));
      const b = $('su-offline-all');
      if (b) { b.disabled = false; b.hidden = !failed; }
      return { done, total, failed };
    })().finally(() => { keeping = null; });
    return keeping;
  }
  // The colour that an app's own window, and some browsers, give their frame:
  // the bar's, in the theme and the look that is on.
  function barColour() {
    const m = document.querySelector('meta[name="theme-color"]'), c = getComputedStyle(document.body).getPropertyValue('--su-bar-bg').trim();
    if (m && c) m.content = c;
  }
  // A browser that is asked for more contrast by its device has it here, too,
  // unless a look has been chosen.
  const more = matchMedia('(prefers-contrast: more), (forced-colors: active)');
  function applySettings() {
    const root = $('su');
    document.body.dataset.board = S().look === 'plain' && more.matches ? 'contrast' : S().look;
    document.body.dataset.digits = S().digits;
    barColour();
    root.classList.toggle('hide-counts', !S().counts);
    root.classList.toggle('side-left', S().side === 'left');
    renderAll();
    if (view === 'create' && createBoard) drawCreate();
    keepAwake();
  }

  // ── Language ─────────────────────────────────────────────────────────────

  function setLang(l, keep = true) {
    lang = l === 'sv' ? 'sv' : 'en';
    S().lang = lang;
    document.documentElement.lang = lang;
    if (keep) save();
    translate();
    redraw();
    const titles = { home: 'sudoku', library: 'library', daily: 'daily', train: 'training', first: 'firstSteps', mine: 'mine', import: 'import', create: 'create', stats: 'stats' };
    if (titles[view]) setTitle(t(titles[view]));
  }
  // The view as it is, drawn again.
  function redraw() {
    if (view === 'home') renderHome();
    else if (view === 'library') return renderLibrary();
    else if (view === 'daily') return renderDaily();
    else if (view === 'train') renderLessons();
    else if (view === 'mine') renderMine();
    else if (view === 'first') { drawFirst(); sayFirst(); }
    else if (view === 'stats') renderStats();
    else if (view === 'create') { drawCreate(); checkCreate(); }
    else if (view === 'import') { if (review && review.digits) judgeReview(); }
    else if (view === 'lesson' && lesson) {
      setTitle(lessonTitle(lesson.def));
      renderLessonText(lesson.def);
      if (!practice) { drawLesson(); sayExample(); }
      else if (practice.solved) { sayTask(); sayPractice(practiceWords()); } else sayTask();
    } else if (view === 'game') {
      card = null;
      if (pathOpen()) { const k = preview ? preview.k : -1; renderAnalysis(); if (k >= 0) previewStep(k); }
      renderAll();
    }
  }
  // The words of a button that has only a picture, by its data-t-label.
  function label(el) {
    el.title = t(el.dataset.tLabel);
    el.setAttribute('aria-label', el.title);
  }
  function translate() {
    buildColours();
    for (const el of document.querySelectorAll('[data-t]')) el.textContent = t(el.dataset.t);
    document.querySelectorAll('[data-t-label]').forEach(label);
    for (const el of document.querySelectorAll('[data-t-aria]')) el.setAttribute('aria-label', t(el.dataset.tAria));
    $('su-pad').setAttribute('aria-label', lang === 'sv' ? 'Siffror' : 'Digits');
    drawNews();
  }

  // ── Help ─────────────────────────────────────────────────────────────────

  // The Help is in sections whose names stand beside it (splitUp), and is
  // searched as one types: what has the words is left, with them marked. It
  // opens at what the view is about.
  const HELP_AT = { library: 'levels', daily: 'daily', train: 'train', lesson: 'train', import: 'photo', create: 'mine', mine: 'mine', stats: 'stats' };
  let help = null;      // { lang, secs: [{ sec, nav, blocks: [{ el, text, mark(words) }] }] } as it is drawn
  function openHelp(at) {
    if (!help || help.lang !== lang) drawHelp();
    $('su-help-find').value = '';
    findHelp('');
    if (typeof KVOT_FAMILY !== 'undefined') KVOT_FAMILY.refresh();
    openDialog($('su-help'));
    splits.help.go(typeof at === 'string' ? at : HELP_AT[view] || (view === 'game' && (hint || pathOpen()) ? 'hints' : 'begin'));
  }

  // Text of the Help into an element: <kbd> is the only markup in it, and what
  // is looked for (a pattern with one group, or nothing) is marked.
  function helpText(el, text, words) {
    el.textContent = '';
    for (const part of text.split(/(<kbd>.*?<\/kbd>)/)) {
      const key = /^<kbd>(.*)<\/kbd>$/.exec(part), into = key ? el.appendChild(node('kbd')) : el;
      (words ? (key ? key[1] : part).split(words) : [key ? key[1] : part]).forEach((s, k) => { if (s) into.append(k % 2 ? node('mark', '', s) : s); });
    }
  }
  function drawHelp() {
    const nav = $('su-help-nav'), body = $('su-help-parts');
    nav.textContent = body.textContent = '';
    $('su-help-find').placeholder = t('helpFind');
    help = { lang, secs: [] };
    for (const [head, parts, id] of HELP[lang]) {
      const sec = node('section', 'su-sec'), h = node('h3', 'su-sec-title'), go = node('button'), blocks = [];
      // what is found by its words: an element, and where in it they stand
      const words = (el, text, into) => blocks.push({ el, text: text.replace(/<\/?kbd>/g, '').toLowerCase(), mark: (w) => helpText(into || el, text, w) });
      sec.dataset.sec = id;
      h.id = `su-help-${id}`;
      h.tabIndex = -1;
      sec.setAttribute('aria-labelledby', h.id);
      sec.appendChild(h);
      words(h, head);
      for (const part of parts) {
        if (typeof part === 'string') {
          // about the family link, where there is one
          const family = part.startsWith(SU_WORDS.FAMILY), p = sec.appendChild(node('p'));
          if (family) { p.dataset.familyIf = ''; p.hidden = true; }
          words(p, family ? part.slice(SU_WORDS.FAMILY.length) : part);
        } else if (part.keys) {
          const table = sec.appendChild(node('table', 'su-help-keys')), rows = node('tbody');
          table.append(node('caption', '', part.text), rows);
          for (const [keys, what] of part.keys) {
            const tr = rows.appendChild(node('tr')), th = tr.appendChild(node('th')), td = tr.appendChild(node('td'));
            th.scope = 'row';
            helpText(th, keys);
            words(tr, `${keys} ${what}`, td);
            blocks[blocks.length - 1].mark = (w) => helpText(td, what, w);
          }
        } else if (part.figure) {
          const fig = sec.appendChild(node('div', 'su-fig'));
          helpPictures(part.figure).forEach((picture, k) => {
            const row = fig.appendChild(node('div', 'su-fig-row')), p = node('p');
            row.append(picture, p);
            words(row, part.text[k], p);
          });
        } else {
          const p = sec.appendChild(node('p', 'su-help-go')), b = p.appendChild(node('button', 'su-btn'));
          b.type = 'button';
          b.dataset.help = part.go;
          words(p, part.text, b);
        }
      }
      go.type = 'button';
      go.dataset.go = id;
      go.textContent = head;
      nav.appendChild(go);
      body.appendChild(sec);
      help.secs.push({ sec, nav: go, blocks });
    }
  }
  // Pictures of the Help: boards as the page draws them, in the look that is
  // worn, whole or a band of three boxes. The puzzle is the library's Medium 55.
  function helpPictures(which) {
    const values = C.parse('.35.6192.214..9.686.9..2.1.14.973.529..524..1.52618.9..2..951.656.1.7249.912.6.3.');
    const givens = C.parse('.3....92.214..9.686......1..4.973......5.4......618.9..2......656.1..249.91....3.');
    const state = L.makeState(values), none = new Uint16Array(81), step = which === 'hint' ? L.nextStep(state, {}) : null;
    const picture = (view, band) => {
      const box = node('div', band === undefined ? 'su-fig-board' : 'su-fig-board is-band');
      if (band !== undefined) box.style.setProperty('--band', band);
      box.setAttribute('aria-hidden', 'true');
      const b = B.create(box, { id: `help-${which}${view.hint ? view.hint.level : ''}` });
      b.update(Object.assign({ values, givens, notes: state.c, selected: -1 }, view));
      for (const c of b.cells) c.removeAttribute('tabindex');
      return box;
    };
    if (which === 'rule') return [picture({ notes: none, selected: 38, peers: true })];
    if (which === 'notes') return [picture({}, 0)];
    return [2, 3, 4].map((level) => picture({ hint: { step, level } }, 1));
  }
  function findHelp(text) {
    const words = text.trim().toLowerCase().split(/\s+/).filter(Boolean);
    const pattern = words.length ? new RegExp(`(${words.map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).sort((a, b) => b.length - a.length).join('|')})`, 'gi') : null;
    let found = 0;
    for (const { sec, nav, blocks } of help.secs) {
      const there = blocks.filter((b) => !b.el.hidden), all = there.map((b) => b.text).join('\n');
      const is = words.every((w) => all.includes(w)), named = words.every((w) => blocks[0].text.includes(w));
      if (is) found++;
      sec.classList.toggle('is-out', !is);
      nav.classList.toggle('is-out', !is);
      // of a section what has one of the words, or all of it when its name has them
      for (const b of blocks) {
        b.el.classList.toggle('is-out', !named && b !== blocks[0] && !words.some((w) => b.text.includes(w)));
        b.mark(pattern);
      }
      for (const whole of sec.querySelectorAll('table, .su-fig')) whole.classList.toggle('is-out', !whole.querySelector('tr:not(.is-out), .su-fig-row:not(.is-out)'));
    }
    const none = $('su-help-none');
    none.hidden = !!found;
    if (!found) {
      const b = node('button', 'su-btn', t('helpAsk'));
      b.type = 'button';
      b.dataset.help = 'settings:about';
      none.replaceChildren(node('span', '', t('helpNone', { what: text.trim() })), b);
    }
    if (words.length) say(found ? t(found === 1 ? 'helpFoundOne' : 'helpFound', { n: found }) : t('helpNone', { what: text.trim() }), $('su-help'));
    $('su-help-body').scrollTop = 0;
    splits.help.from();
  }
  // Out of the Help to what it tells of.
  function leaveHelp(place) {
    closeDialog($('su-help'));
    const [where, at] = place.split(':');
    if (where === 'settings') openSettings(at); else openPlace(where);
  }

  // ── Printing ─────────────────────────────────────────────────────────────

  const printOpts = { what: 'this', now: false, level: 3, per: 4, pages: 1, solutions: false };
  function openPrint(what) {
    printOpts.what = what || (game ? 'this' : 'lib');
    if (view === 'library') { printOpts.what = 'lib'; printOpts.level = libLevel; }
    renderPrint();
    openDialog($('su-print'));
  }
  function renderPrint() {
    const body = $('su-print-body');
    // the choices are drawn again: the keyboard stays where it was
    const at = body.contains(document.activeElement) ? document.activeElement.dataset.print : '';
    body.textContent = '';
    const seg = (title, key, options) => {
      const box = document.createElement('div'); box.className = 'su-set';
      const h = document.createElement('div'); h.className = 'su-set-title'; h.textContent = title;
      const g = document.createElement('div'); g.className = 'su-seg'; g.setAttribute('role', 'radiogroup'); g.setAttribute('aria-label', title);
      for (const [value, label] of options) {
        const b = document.createElement('button'); b.type = 'button'; b.className = 'su-seg-btn';
        b.setAttribute('role', 'radio');
        b.setAttribute('aria-checked', String(printOpts[key] === value));
        b.tabIndex = printOpts[key] === value ? 0 : -1;
        b.dataset.print = `${key}-${value}`;
        b.textContent = label;
        b.addEventListener('click', () => { printOpts[key] = value; renderPrint(); });
        g.appendChild(b);
      }
      box.append(h, g);
      body.appendChild(box);
    };
    if (game) seg(t('printWhat'), 'what', [['this', t('printThis')], ['lib', t('printLib')]]);
    if (printOpts.what === 'this' && game && touched(game)) seg(t('setLook'), 'now', [[false, t('shareStart')], [true, t('shareNow')]]);
    if (printOpts.what === 'lib') {
      seg(t('printLevel'), 'level', LEVEL_IDS.map((lv) => [lv, levelName(lv)]));
      seg(t('printPer'), 'per', [[1, '1'], [2, '2'], [4, '4'], [6, '6']]);
      seg(t('printPages'), 'pages', [[1, '1'], [2, '2'], [3, '3'], [5, '5']]);
    }
    const box = document.createElement('div'); box.className = 'su-set';
    const label = document.createElement('label'); label.className = 'su-check';
    const input = document.createElement('input'); input.type = 'checkbox'; input.checked = printOpts.solutions;
    input.addEventListener('change', () => { printOpts.solutions = input.checked; });
    const span = document.createElement('span'); span.textContent = t('printSolutions');
    label.append(input, span);
    box.appendChild(label);
    body.appendChild(box);
    const foot = document.createElement('div'); foot.className = 'su-row su-row-end';
    const go = document.createElement('button'); go.type = 'button'; go.className = 'su-btn su-btn-go'; go.id = 'su-print-go';
    go.innerHTML = ICONS.print;
    go.appendChild(document.createTextNode(t('printGo')));
    go.addEventListener('click', doPrint);
    foot.appendChild(go);
    body.appendChild(foot);
    const same = at && body.querySelector(`[data-print="${at}"]`);
    if (same) same.focus({ preventScroll: true });
  }
  async function doPrint() {
    const items = [];
    if (printOpts.what === 'this' && game) {
      const now = printOpts.now && touched(game);
      items.push({ values: now ? game.values : game.givens, givens: game.givens, notes: now ? game.notes : null, caption: gameTitle(game), solution: game.solution });
    } else {
      // the next ones neither solved nor begun, each once
      const level = printOpts.level, count = printOpts.per * printOpts.pages;
      await libIndex().catch(() => null);
      const taken = takenAt(level), printed = new Set();
      let n = 0;
      for (let k = 0; k < count; k++) {
        n = R.nextNumber(libCount(level), (m) => printed.has(m) || taken(m), n + 1);
        if (!n) break;
        printed.add(n);
        try {
          const { puzzle } = await libPuzzle(level, n);
          items.push({ values: puzzle, givens: puzzle, caption: gameTitle({ kind: 'lib', level, n }), solution: C.solve(puzzle, { limit: 1 }).solution });
        } catch (e) { break; }
      }
      if (!items.length) { toast(t('loadFailed'), 4000); return; }
    }
    const out = $('su-printout');
    out.textContent = '';
    // the puzzles, as many to a page as was asked for; their solutions smaller,
    // twelve to a page of their own
    const pagesOf = (per, cls, fill) => {
      for (let k = 0; k < items.length; k += per) {
        const page = node('div', `su-printpage ${cls}`);
        if (cls === 'sols') page.append(node('h2', '', `${t('solutions')} · ${t('printFooter')}`));
        for (const it of items.slice(k, k + per)) {
          const fig = node('figure'), [values, opts, caption] = fill(it);
          fig.innerHTML = B.svg(values, Object.assign({ size: 450, ink: '#111', user: '#333', noteInk: '#333', thick: 4, thin: 1 }, opts));
          fig.append(node('figcaption', '', caption));
          page.append(fig);
        }
        out.append(page);
      }
    };
    const per = printOpts.what === 'this' ? 1 : printOpts.per;
    pagesOf(per, `n${per}`, (it) => [it.values, { givens: it.givens, notes: it.notes }, `${it.caption} · ${t('printFooter')}`]);
    if (printOpts.solutions) pagesOf(12, 'sols', (it) => [it.solution, { givens: it.givens }, it.caption]);
    closeDialog($('su-print'));
    setTimeout(() => window.print(), 50);
  }

  // ── Sharing and copying ──────────────────────────────────────────────────

  // The puzzle as a link and as a code for another device's camera: from
  // its start, or as it stands here.
  let shareNow = false;
  let shareGame = null;     // what is shared: the game on the board, or one of `my puzzles`
  function openShare(g) {
    shareGame = g || game;
    if (!shareGame) return;
    shareNow = false;
    drawShare();
    openDialog($('su-share'));
  }
  function shareUrl(now) {
    const g = shareGame, lib = g.kind === 'lib' || g.kind === 'daily';
    if (!now) return pageUrl + R.linkOf({ kind: g.kind, level: g.level, n: g.n, givensText: C.format(g.givens) });
    return `${pageUrl}#g=${R.packPosition({ level: lib ? g.level : 0, n: lib ? g.n : 0, secs: Math.floor(g.elapsed / 1000), givens: g.givens, values: g.values, notes: g.notes })}`;
  }
  function drawShare() {
    const can = shareGame === game && !game.done && touched(game);
    if (!can) shareNow = false;
    for (const b of $('su-share-what').children) {
      const now = b.dataset.share === 'now', on = now === shareNow;
      b.setAttribute('aria-checked', String(on));
      b.tabIndex = on ? 0 : -1;
      b.disabled = now && !can;
    }
    const url = shareUrl(shareNow);
    $('su-share-help').textContent = t(shareNow ? 'shareNowHelp' : 'shareStartHelp');
    // dark on light in either theme, as a camera wants it
    $('su-share-qr').innerHTML = CY_QR.svg(CY_QR.encode(url, { level: 'L' }), { border: 3, dark: '#111', light: '#fff', label: t('qrLabel') });
    $('su-share-link').value = url;
    $('su-share-send').hidden = !navigator.share;
  }
  async function sendShare() {
    try { await navigator.share({ title: t('sudoku'), text: gameTitle(shareGame), url: $('su-share-link').value }); } catch (e) { if (!(e && e.name === 'AbortError')) copyShare(); }
  }
  // Copied with the dialog still open, which a message under it would not
  // be seen over: the button says so itself.
  async function copyShare() {
    const box = $('su-share-link'), b = $('su-share-copy');
    let done = true;
    try { await navigator.clipboard.writeText(box.value); } catch (e) { box.focus(); box.select(); done = false; }
    if (!done) return;
    b.textContent = t('linkCopied');
    setTimeout(() => { b.textContent = t('copyLink'); }, 2000);
  }
  async function copyText(text, done) {
    try {
      await navigator.clipboard.writeText(text);
      toast(done || t('copied'));
    } catch (e) {
      ask(t('copyText'), '', [[t('ok')]], false, text);
    }
  }

  // ── Little UI pieces ─────────────────────────────────────────────────────

  let toastTimer = 0;
  let unseen = null;      // said while the page was behind another tab: it waits until it can be read
  let toastDo = null, undoToast = false;     // what its button does, and whether that is to undo
  // `action`, [its label, what it does]: something to press, such as Undo. It
  // stays for longer then, and for as long as a pointer or the keyboard is on
  // it; outside a game Ctrl+Z presses it. While a dialog is open the message
  // is in it: under it, it could be neither seen nor pressed.
  function toast(text, ms, action) {
    unseen = document.hidden ? [text, ms, action] : null;
    if (unseen) return;
    const el = $('su-toast'), host = document.querySelector('.su-dialog[open]') || document.body;
    if (el.parentNode !== host) host.appendChild(el);
    say(action ? `${text} (${action[0]})` : text, host);
    el.textContent = text;
    toastDo = action ? action[1] : null;
    undoToast = !!action && action[0] === t('undo');
    if (action) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'su-toast-do';
      b.textContent = action[0];
      b.addEventListener('click', doToast);
      el.append(' ', b);
    }
    el.hidden = false;
    placeToast(el);
    toastFor(ms || (action ? 9000 : 2200));
  }
  // A screen reader is told of what comes into a region that it knows already,
  // not of one that comes with its words in it: so the words come a moment
  // after the region, and are gone before the next ones.
  let saying = 0;
  function say(text, host) {
    const el = $('su-say');
    if (el.parentNode !== host) host.appendChild(el);
    el.textContent = '';
    clearTimeout(saying);
    saying = setTimeout(() => { el.textContent = text; saying = setTimeout(() => { el.textContent = ''; }, 6000); }, 120);
  }
  function toastFor(ms) {
    clearTimeout(toastTimer);
    toastTimer = setTimeout(hideToast, ms);
  }
  function hideToast() { $('su-toast').hidden = true; unseen = null; toastDo = null; undoToast = false; clearTimeout(toastTimer); }
  function doToast() { const f = toastDo; hideToast(); if (f) f(); }
  // Said while something that is to be opened is fetched, once it has taken a
  // moment, for as long as it takes and is waited for (`opening`); what is
  // given ends it.
  function meanwhile(word) {
    const mine = opening, text = t(word);
    let said = false;
    const end = () => { clearInterval(timer); if (said && !$('su-toast').hidden && $('su-toast').textContent === text) hideToast(); };
    const timer = setInterval(() => { if (mine !== opening) end(); else if (!said) { said = true; toast(text, 120000); } }, 250);
    return end;
  }
  // At the foot of the window; during a game with the keys beside the
  // board, at the foot of the keys' side, clear of the board and of the
  // keys, or over its head where the keys fill the height.
  function placeToast(el) {
    const s = el.style;
    s.left = s.top = s.bottom = s.maxWidth = '';
    if (view !== 'game' || !board) return;
    const b = board.root.getBoundingClientRect(), p = $('su-panel').getBoundingClientRect();
    if (p.left < b.right && p.right > b.left) return;
    s.left = `${p.left + p.width / 2}px`;
    s.maxWidth = `${p.width}px`;
    const used = Math.max($('su-keys').getBoundingClientRect().bottom, $('su-panel-foot').getBoundingClientRect().bottom);
    if (b.bottom - used > el.offsetHeight + 8) s.bottom = `${window.innerHeight - b.bottom}px`;
    else { s.top = `${Math.max(8, p.top)}px`; s.bottom = 'auto'; }
  }

  function openDialog(d) {
    if (d.open) return;
    tick();       // the time up to now counts, and none while it is open
    try { d.showModal(); } catch (e) { d.setAttribute('open', ''); }
  }
  function closeDialog(d) {
    if (d.open) d.close();
  }

  // ask(title, text, [[label, fn, primary, why]...], withInput, inputValue).
  // `why(text)`: what is wrong with what is written, or '': it is said in the
  // box then, which stays as it is.
  let written = () => false;      // whether something has been written in the box, that would be gone with it
  function ask(title, text, buttons, withInput, value) {
    const d = $('su-ask'), wrong = $('su-ask-wrong');
    $('su-ask-title').textContent = title;
    $('su-ask-text').textContent = text;
    $('su-ask-text').hidden = !text;
    // a text of many lines, or (`line`) of one, which Enter answers
    const one = withInput === 'line', input = $(one ? 'su-ask-line' : 'su-ask-input');
    $(one ? 'su-ask-input' : 'su-ask-line').hidden = true;
    input.hidden = !withInput && value === undefined;
    input.value = value || '';
    input.setAttribute('aria-label', title);
    written = () => !!withInput && !!input.value.trim() && input.value !== (value || '');
    const sayWrong = (what) => { wrong.textContent = what; wrong.hidden = !what; };
    sayWrong('');
    input.oninput = () => sayWrong('');
    const foot = $('su-ask-foot');
    foot.textContent = '';
    for (const [word, fn, primary, why] of buttons) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'su-btn' + (primary ? ' su-btn-go' : '');
      b.textContent = word;
      b.addEventListener('click', () => {
        const what = why ? why(input.value) : '';
        if (what) { sayWrong(what); input.focus(); return; }
        closeDialog(d);
        if (fn) fn(input.value);
      });
      foot.appendChild(b);
    }
    openDialog(d);
    if (!input.hidden) setTimeout(() => { input.focus(); if (value) input.select(); }, 30);
  }

  // The second of two quick taps lands on what the first has put in its place:
  // a question's Yes, a puzzle of the list that a tile opened, a key under a
  // hint that is done. It was not meant for that, and does nothing. Where what
  // was pressed first is still there (a digit, Show more), or has moved a little
  // and is what the second lands on, both count.
  const QUICK_MS = 400;
  let pressed = null;
  const pressable = (el) => (el && el.closest ? el.closest('button, a, label, summary') : null);
  const callOf = (b) => `${b.id} ${b.getAttribute('aria-label') || b.textContent}`;
  function onlyMeant(e) {
    const last = pressed, on = pressable(e.target), at = e.timeStamp;
    pressed = on && e.detail ? { on, call: callOf(on), x: e.clientX, y: e.clientY, at } : null;
    if (!last || !e.detail || at - last.at > QUICK_MS || Math.hypot(e.clientX - last.x, e.clientY - last.y) > 30) return;
    const there = pressable(document.elementFromPoint(last.x, last.y));
    if ([on, there].some((b) => b && (b === last.on || callOf(b) === last.call))) return;
    pressed = Object.assign(last, { at });
    e.preventDefault();
    e.stopPropagation();
  }

  // A button of a view pressed by a finger or the mouse (a click whose detail
  // is over 0) lets go of the keyboard: the Enter or the space bar that comes
  // next is the view's, and does not press the button again.
  function letGoOfButton(e) {
    const b = e.detail > 0 && e.target.closest ? e.target.closest('#su button') : null;
    if (b && b === document.activeElement) b.blur();
  }

  // ── Wiring ───────────────────────────────────────────────────────────────

  function buildPads() {
    const make = (host, onPress, withCount) => {
      host.textContent = '';
      for (let d = 1; d <= 9; d++) {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'su-key';
        b.dataset.d = String(d);
        b.textContent = String(d);
        if (withCount) b.appendChild(document.createElement('small'));
        b.addEventListener('click', () => { if (b.dataset.held) delete b.dataset.held; else onPress(d); });
        host.appendChild(b);
      }
    };
    make($('su-pad'), press, true);
    holdKeys($('su-pad'));
    make($('su-practice-pad'), practicePress, false);
    make($('su-first-pad'), firstPress, false);
    make($('su-review-pad'), reviewPress, false);
    make($('su-create-pad'), createSet, false);
  }
  // A digit's key held down a moment writes the other of the two: a note
  // while digits are written, a digit while notes are. Only with a cell
  // picked: else the press goes on being a press.
  const HOLD_MS = 450;
  function holdKeys(pad) {
    let timer = 0;
    const off = () => clearTimeout(timer);
    pad.addEventListener('pointerdown', (e) => {
      const b = e.target.closest('.su-key');
      off();
      if (!b || (e.pointerType === 'mouse' && e.button !== 0)) return;
      delete b.dataset.held;
      timer = setTimeout(() => {
        if (!takesDigit()) return;
        b.dataset.held = '1';       // the click that follows is this press's end
        press(+b.dataset.d, true);
        if (navigator.vibrate) try { navigator.vibrate(12); } catch (err) { /* none */ }
      }, HOLD_MS);
    });
    for (const ev of ['pointerup', 'pointercancel', 'pointerleave']) pad.addEventListener(ev, off);
    pad.addEventListener('contextmenu', (e) => e.preventDefault());
  }
  // The colours, and above them what they go on: the cells, or the notes of
  // one digit.
  function buildColours() {
    const what = $('su-paint');
    what.textContent = '';
    for (let d = 0; d <= 9; d++) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'su-paintkey';
      b.dataset.paint = String(d);
      b.setAttribute('role', 'radio');
      b.textContent = d ? String(d) : t('paintCells');
      if (d) { b.setAttribute('aria-label', t('paintNote', { d })); b.title = t('paintNote', { d }); }
      b.addEventListener('click', () => setPaint(d));
      what.appendChild(b);
    }
    const sw = $('su-swatches');
    sw.textContent = '';
    for (const k of [1, 2, 3, 4, 5, 6, 0]) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'su-swatch';
      b.dataset.k = String(k);
      const word = k ? t('c' + k) : t('noColour');
      b.setAttribute('aria-label', word);
      b.title = word;
      b.addEventListener('click', () => pressColour(k));
      sw.appendChild(b);
    }
    const all = document.createElement('button');
    all.type = 'button';
    all.className = 'su-swatch-all';
    all.id = 'su-clearcolours';
    all.innerHTML = ICONS.erase;
    all.setAttribute('aria-label', t('clearColours'));
    all.title = t('clearColours');
    all.addEventListener('click', clearColours);
    sw.appendChild(all);
  }
  // The arrow keys go between the choices of what is coloured.
  function paintKeys(e) {
    const n = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: 9, ArrowUp: 9 }[e.key];
    if (!n) return;
    e.preventDefault();
    e.stopPropagation();
    setPaint((paint + n) % 10);
    $('su-paint').children[paint].focus({ preventScroll: true });
  }

  function wire() {
    board = B.create($('su-board'), { id: 'game', label: 'Sudoku', words: cellWords, multi: true });
    // A press picks a cell; a drag from it across others, or Ctrl/Command
    // and a click, picks several. A mouse in notes mode on the picked
    // cell's note toggles the note, when it is a click and not a drag.
    let drag = null;
    board.root.addEventListener('pointerdown', (e) => {
      const i = board.cellOfEvent(e);
      if (i < 0) return;
      e.preventDefault();
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      if ((e.ctrlKey || e.metaKey) && canPick()) { pickToggle(i); return; }
      const noteClick = canPick() && mode === 'notes' && e.pointerType === 'mouse' && sel === i && !multi() && !game.values[i];
      if (!noteClick) tapCell(i, e);
      if (!canPick()) return;
      drag = { id: e.pointerId, start: i, last: i, on: false, note: noteClick ? noteAt(i, e) : 0 };
      try { board.root.setPointerCapture(e.pointerId); } catch (err) { /* none */ }
    });
    board.root.addEventListener('pointermove', (e) => {
      if (!drag || e.pointerId !== drag.id || !canPick()) return;
      if (!drag.on) {
        // a drag once the pointer is well out of the cell it started on
        const r = board.cellRect(drag.start);
        if (Math.abs(e.clientX - (r.left + r.width / 2)) < r.width * 0.9 && Math.abs(e.clientY - (r.top + r.height / 2)) < r.height * 0.9) return;
        drag.on = true;
        drag.note = 0;
        picks = new Set([drag.start]);
      }
      const i = board.cellAt(e.clientX, e.clientY);
      if (i < 0 || i === drag.last) return;
      for (const c of PK.along(drag.last, i)) picks.add(c);
      drag.last = i;
      sel = i;
      renderAll();
    });
    const endDrag = (e) => {
      if (!drag || e.pointerId !== drag.id) return;
      const d = drag;
      drag = null;
      if (e.type === 'pointerup' && !d.on && d.note && canPick() && sel === d.start) toggleNote(d.start, d.note);
    };
    board.root.addEventListener('pointerup', endDrag);
    board.root.addEventListener('pointercancel', endDrag);
    board.root.addEventListener('contextmenu', (e) => e.preventDefault());
    // the keyboard coming to the board (Tab) picks the cell it lands on
    board.root.addEventListener('focusin', (e) => {
      const el = e.target.closest && e.target.closest('.su-cell');
      if (!el || !game || game.done || preview || lock || brush !== null || multi()) return;
      const i = +el.dataset.cell;
      if (sel !== i) { sel = i; renderAll(); }
    });
    const says = $('su-toast');
    for (const ev of ['pointerenter', 'focusin']) says.addEventListener(ev, () => clearTimeout(toastTimer));
    for (const ev of ['pointerleave', 'focusout']) says.addEventListener(ev, () => { if (!says.hidden) toastFor(3000); });
    $('su-back').addEventListener('click', goBack);
    $('su-helpbtn').addEventListener('click', () => openHelp());
    $('su-help-find').addEventListener('input', () => findHelp($('su-help-find').value));
    $('su-help-find').addEventListener('keydown', (e) => {
      if (e.isComposing) return;
      if (e.key === 'Escape' && $('su-help-find').value) { e.preventDefault(); $('su-help-find').value = ''; findHelp(''); }
      // to what is found: the keyboard of a phone goes away
      if (e.key === 'Enter') { const s = help.secs.find((x) => !x.sec.classList.contains('is-out')); if (s) s.blocks[0].el.focus({ preventScroll: true }); }
    });
    $('su-help').addEventListener('click', (e) => { const b = e.target.closest('[data-help]'); if (b) leaveHelp(b.dataset.help); });
    splits.settings = splitUp($('su-settings-nav'), $('su-settings-body'));
    splits.help = splitUp($('su-help-nav'), $('su-help-body'));
    $('su-setbtn').addEventListener('click', () => openSettings());
    more.addEventListener('change', applySettings);
    document.documentElement.addEventListener('kvot-theme-change', barColour);
    OFFLINE.onWay(() => { if ($('su-settings').open) steady(openSettings, $('su-settings-body')); });
    for (const ev of ['error', 'unhandledrejection']) window.addEventListener(ev, noteFault);
    $('su-menubtn').addEventListener('click', (e) => { e.stopPropagation(); if ($('su-menu').hidden) openMenu(e.currentTarget); else closeMenu(); });
    $('su-menu').addEventListener('click', (e) => { const b = e.target.closest('[data-act]'); if (b && !b.disabled) menuAct(b.dataset.act); });
    document.addEventListener('pointerdown', (e) => { if (!$('su-menu').hidden && !e.target.closest('#su-menu') && !e.target.closest('#su-menubtn, #su-menubtn2')) closeMenu(); }, true);
    $('su-timer').addEventListener('click', () => setPaused(!paused));
    $('su-timer2').addEventListener('click', () => setPaused(!paused));
    $('su-back2').addEventListener('click', goBack);
    $('su-menubtn2').addEventListener('click', (e) => { e.stopPropagation(); if ($('su-menu').hidden) openMenu(e.currentTarget); else closeMenu(); });
    $('su-resume').addEventListener('click', () => setPaused(false));
    $('su-idled-count').addEventListener('click', () => { if (game && paused) game.elapsed += idle; setPaused(false); });
    $('su-undo').addEventListener('click', undo);
    $('su-redo').addEventListener('click', redo);
    $('su-erase').addEventListener('click', () => { if (multi()) erasePicks(); else eraseCell(sel); });
    $('su-notes').addEventListener('click', () => setMode(mode === 'notes' ? 'pen' : 'notes'));
    $('su-colour').addEventListener('click', () => setMode(mode === 'colour' ? 'pen' : 'colour'));
    $('su-hintbtn').addEventListener('click', askHint);
    $('su-hint-more').addEventListener('click', moreHint);
    $('su-hint-apply').addEventListener('click', applyHint);
    $('su-hint-close').addEventListener('click', closeHint);
    $('su-paint').addEventListener('keydown', paintKeys);
    wireNames($('su-hint-text'), renderBoard);
    wireNames($('su-step-text'), renderBoard);
    $('su-hint-lesson').addEventListener('click', () => { if (hint) { const id = LS.OF_TECH[hint.step.t]; hint = null; if (id) openLesson(id); } });
    $('su-fillnotes').addEventListener('click', fillNotes);
    $('su-analysis').addEventListener('click', openAnalysis);
    $('su-analysis-close').addEventListener('click', closeAnalysis);
    $('su-step-prev').addEventListener('click', () => stepBy(-1));
    $('su-step-next').addEventListener('click', () => stepBy(1));
    $('su-step-list').addEventListener('click', backToList);
    $('su-step-use').addEventListener('click', useStep);
    $('su-step-lesson').addEventListener('click', () => { const id = preview && LS.OF_TECH[preview.step.t]; if (id) openLesson(id); });
    $('su-analysis-tabs').addEventListener('click', (e) => { const b = e.target.closest('[data-tab]'); if (!b) return; analysisTab = b.dataset.tab; endPreview(); renderAnalysis(); });
    $('su-steps').addEventListener('click', (e) => { const b = e.target.closest('.su-step'); if (b) previewStep(+b.dataset.k); });
    // tapping beside the board lets go of the cell and the digit
    $('su-game').addEventListener('pointerdown', (e) => {
      if (e.target.closest('.su-board, .su-panel, .su-analysis, button')) return;
      if (sel >= 0 || lock || brush !== null || multi()) { sel = -1; lock = 0; brush = null; picks = new Set(); renderAll(); }
    });

    // home
    $('su-tile-daily').addEventListener('click', () => { dailyDay = null; calMonth = null; show('daily'); });
    $('su-going-more').addEventListener('click', () => { goingAll = true; renderHome(); const first = $('su-going-list').querySelectorAll('.su-going-open')[4]; if (first) first.focus({ preventScroll: true }); });
    $('su-daily-today').addEventListener('click', () => { showDay(todayKey()); const b = $('su-cal').querySelector('.is-today'); if (b) b.focus({ preventScroll: true }); });
    $('su-tile-library').addEventListener('click', () => show('library'));
    $('su-tile-mine').addEventListener('click', () => show('mine'));
    $('su-mine-import').addEventListener('click', () => openImport());
    $('su-mine-create').addEventListener('click', () => openCreate());
    $('su-welcome-steps').addEventListener('click', () => openFirst(0));
    $('su-welcome-know').addEventListener('click', () => {
      if (!change(() => { store.seen.welcome = Date.now(); })) return;
      renderHome();
      const b = $('su-levels').querySelector('.is-suits');
      if (b) b.focus({ preventScroll: true });
    });
    $('su-tile-train').addEventListener('click', () => show('train'));
    $('su-tile-import').addEventListener('click', () => openImport());
    $('su-tile-create').addEventListener('click', () => openCreate());
    $('su-tile-stats').addEventListener('click', () => show('stats'));

    // library
    $('su-lib-grid').addEventListener('click', (e) => { const b = e.target.closest('.su-libcell'); if (b) openLibrary(libLevel, +b.dataset.n); });
    $('su-lib-prev').addEventListener('click', () => libTo(libLevel, libPage - 1));
    $('su-lib-nextpage').addEventListener('click', () => libTo(libLevel, libPage + 1));
    $('su-lib-next').addEventListener('click', async () => {
      const level = libLevel, came = await indexCame();
      if (came) openLibrary(level, await nextUnplayed(level)); else if (came === false) toast(t('loadFailed'), 4000);
    });
    $('su-lib-random').addEventListener('click', () => makeNew(libLevel));
    $('su-lib-print').addEventListener('click', () => openPrint('lib'));
    $('su-lib-jump').addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); libJump(); } });
    $('su-lib-open').addEventListener('click', libJump);

    // the first steps
    $('su-train-first').addEventListener('click', () => openFirst(0));
    $('su-first-prev').addEventListener('click', () => { if (first.k) { openFirst(first.k - 1, 'none'); note({ su: 'first', at: first.k }); } });
    $('su-first-next').addEventListener('click', () => { openFirst(first.k + 1, 'none'); note({ su: 'first', at: first.k }); });
    $('su-first-show').addEventListener('click', () => { if (!first.done) firstDone(true); });
    $('su-first-hint').addEventListener('click', firstHint);
    $('su-first-play').addEventListener('click', () => newAtLevel(1));
    $('su-first-train').addEventListener('click', () => show('train'));
    $('su-first-boardhost').addEventListener('pointerdown', (e) => {
      if (!firstBoard || !first) return;
      const i = firstBoard.cellOfEvent(e);
      if (i >= 0) { e.preventDefault(); firstTap(i); }
    });

    // lessons
    $('su-lesson-step').addEventListener('click', lessonNext);
    $('su-lesson-practise').addEventListener('click', startPractice);
    wireNames($('su-lesson-now'), () => { if (practice) drawPractice(); else drawLesson(); });
    wireNames($('su-practice-say'), () => { if (practice) drawPractice(); });
    $('su-lesson-play').addEventListener('click', playWithLesson);
    $('su-practice-check').addEventListener('click', practiceCheck);
    $('su-practice-hint').addEventListener('click', practiceHint);
    $('su-practice-show').addEventListener('click', practiceShow);
    $('su-practice-next').addEventListener('click', startPractice);
    $('su-lesson-boardhost').addEventListener('pointerdown', (e) => {
      if (!lessonBoard || !practice) return;
      const i = lessonBoard.cellOfEvent(e);
      if (i >= 0) { e.preventDefault(); practiceTap(i); }
    });

    // create
    $('su-create-boardhost').addEventListener('pointerdown', (e) => {
      if (!createBoard) return;
      const i = createBoard.cellOfEvent(e);
      if (i >= 0) { e.preventDefault(); create.sel = i; drawCreate(); }
    });
    $('su-create-clear').addEventListener('click', () => { setCreate(null); drawCreate(); checkCreate(); });
    $('su-create-paste').addEventListener('click', () => askPaste((p) => { setCreate(p); drawCreate(); checkCreate(); }));
    $('su-create-play').addEventListener('click', () => createPlay(false));
    $('su-create-path').addEventListener('click', () => createPlay(true));
    $('su-create-solve').addEventListener('click', createSolution);

    // import
    for (const id of ['su-file-camera', 'su-file-pick']) {
      $(id).addEventListener('change', (e) => { const f = e.target.files && e.target.files[0]; e.target.value = ''; if (f) fileChosen(f); });
    }
    $('su-live').addEventListener('click', startCamera);
    $('su-paste-text').addEventListener('click', () => askPaste((p) => openGivens(p, 'own', 0, '', true)));
    $('su-camera-cancel').addEventListener('click', () => { stopCamera(); importStage('start'); });
    $('su-camera-shoot').addEventListener('click', cameraShoot);
    $('su-review-boardhost').addEventListener('pointerdown', (e) => {
      if (!reviewBoard) return;
      const i = reviewBoard.cellOfEvent(e);
      if (i >= 0) { e.preventDefault(); reviewTap(i); }
    });
    $('su-review-photo').addEventListener('pointerdown', (e) => {
      if (!review || !review.view) return;
      const r = e.currentTarget.getBoundingClientRect();
      const c = Math.floor((e.clientX - r.left) / r.width * 9), w = Math.floor((e.clientY - r.top) / r.height * 9);
      if (c >= 0 && c < 9 && w >= 0 && w < 9) { e.preventDefault(); reviewTap(w * 9 + c); }
    });
    $('su-review-compare').addEventListener('click', () => { if (review && review.view) { review.compare = !review.compare; drawReview(); } });
    $('su-review-play').addEventListener('click', reviewPlay);
    $('su-review-retry').addEventListener('click', () => { if (retry) retry(); });
    $('su-review-again').addEventListener('click', () => importStage('start'));
    $('su-review-rotate').addEventListener('click', () => { if (review && review.image) { importStage('review'); scanImage(review.image, null, ((review.rotate || 0) + 1) % 4); } });
    // (a click with the keys has no `detail`)
    $('su-review-corners').addEventListener('click', (e) => openCorners(!e.detail));
    $('su-corners-cancel').addEventListener('click', (e) => closeCorners(!e.detail));
    $('su-corners-read').addEventListener('click', readCorners);
    const corners = $('su-corners-view');
    corners.addEventListener('pointerdown', (e) => {
      if (!e.isPrimary || e.button) return;
      const [x, y] = cornerPoint(e), away = hand.map((p) => Math.hypot(p[0] - x, p[1] - y)), k = away.indexOf(Math.min(...away));
      grip = { k, x: hand[k][0] - x, y: hand[k][1] - y };
      corners.setPointerCapture(e.pointerId);
      handles()[k].focus({ preventScroll: true });      // the arrow keys go on with the same one
      e.preventDefault();
    });
    corners.addEventListener('mousedown', (e) => e.preventDefault());       // (or the press takes the focus from it again)
    corners.addEventListener('pointermove', (e) => {
      if (!grip || !e.isPrimary) return;
      const [x, y] = cornerPoint(e);
      putCorner(grip.k, x + grip.x, y + grip.y);
    });
    for (const ev of ['pointerup', 'pointercancel']) corners.addEventListener(ev, (e) => { if (e.isPrimary) grip = null; });
    corners.addEventListener('keydown', cornerKey);

    // stats
    $('su-stats-reset').addEventListener('click', () => ask(t('askReset'), t('askResetText') + also(), [[t('no')], [t('yes'), () => {
      const parts = ['stats', 'solved', 'times', 'daily', 'dailyLate', 'history'];
      let was = null;
      copyNow('before');
      if (!change(() => { was = Object.fromEntries(parts.map((k) => [k, store[k]])); Object.assign(store, { stats: {}, solved: {}, times: {}, daily: {}, dailyLate: {}, history: [] }); })) return;
      renderStats();
      // (what has been solved since would go with it; and a family has been told)
      toast(t('isReset'), 0, shared() ? null : [t('undo'), () => { if (!store.history.length && change(() => Object.assign(store, was))) redraw(); }]);
    }, true]]));
    $('su-games-more').addEventListener('click', () => {
      const from = gamesShown;
      gamesShown += 20;
      renderGames();
      const b = $('su-games-list').querySelectorAll('.su-game-row')[from];
      if (b) b.focus({ preventScroll: true });
    });
    const chart = $('su-chart');
    chart.addEventListener('pointermove', (e) => { const k = chartIndexAt(e); if (k !== chartAt) { chartAt = k; showChartTip(k); } });
    chart.addEventListener('pointerleave', () => { if (document.activeElement !== chart) { chartAt = -1; showChartTip(-1); } });
    chart.addEventListener('keydown', chartKey);
    chart.addEventListener('focus', () => { if (chartAt < 0 && chartList.length) { chartAt = chartList.length - 1; showChartTip(chartAt); } });
    chart.addEventListener('blur', () => { chartAt = -1; showChartTip(-1); });
    if (typeof ResizeObserver !== 'undefined') {
      let w = 0;
      new ResizeObserver(() => {
        const now = $('su-chart-svg').clientWidth;
        if (view === 'stats' && now && Math.abs(now - w) > 1) { w = now; drawChart(); }
      }).observe($('su-chart-svg'));
    }
    $('su-progress-file').addEventListener('change', (e) => { const f = e.target.files && e.target.files[0]; e.target.value = ''; if (f) progressChosen(f); });

    // a question answered with one line: Enter is its yes
    $('su-ask-line').addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); const yes = $('su-ask-foot').querySelector('.su-btn-go'); if (yes) yes.click(); } });

    // solved card
    $('su-solved-share').addEventListener('click', shareResult);
    $('su-lookback-lesson').addEventListener('click', (e) => { closeDialog($('su-solved')); openLesson(e.currentTarget.dataset.lesson); });
    for (const what of ['pointermove', 'pointerdown', 'pointerleave']) $('su-lookback-chart').addEventListener(what, lookBackAt);
    $('su-solved-home').addEventListener('click', () => { closeDialog($('su-solved')); show('home'); });
    $('su-solved-path').addEventListener('click', () => { closeDialog($('su-solved')); openAnalysis(); });
    $('su-solved-next').addEventListener('click', () => {
      closeDialog($('su-solved'));
      const g = game;
      if (!g) { show('home'); return; }
      if (g.kind === 'daily') { show('daily'); return; }
      if (g.kind === 'lib') { newAtLevel(g.level, g.n + 1); return; }
      if (g.kind === 'gen' && g.level) { makeNew(g.level); return; }
      if (g.level) { newAtLevel(g.level); return; }
      show('home');
    });

    // sharing
    $('su-share-what').addEventListener('click', (e) => { const b = e.target.closest('[data-share]'); if (b && !b.disabled) { shareNow = b.dataset.share === 'now'; drawShare(); } });
    $('su-share-copy').addEventListener('click', copyShare);
    $('su-share-send').addEventListener('click', sendShare);
    $('su-share-link').addEventListener('focus', (e) => e.target.select());

    // dialogs: close buttons, and blur after a pointer. A press beside one closes
    // it, too: begun and ended beside it, as its own margins are pressed like the
    // rest of it, and what is marked in it may be let go of outside. Not one that
    // something has been written in.
    for (const d of document.querySelectorAll('.su-dialog')) {
      let begun = false;
      const beside = (e) => { const r = d.getBoundingClientRect(); return e.target === d && (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom); };
      d.addEventListener('pointerdown', (e) => { begun = beside(e); });
      d.addEventListener('click', (e) => {
        const b = e.target.closest('[data-close]');
        if (b) { closeDialog(d); if (e.detail > 0 && document.activeElement) document.activeElement.blur(); }
        else if (begun && beside(e) && !(d.id === 'su-ask' && written())) closeDialog(d);
      });
      d.addEventListener('close', () => { if (d.contains($('su-toast'))) document.body.appendChild($('su-toast')); lastTick = performance.now(); if (view === 'game') renderAll(); keepAwake(); });
    }

    window.addEventListener('click', onlyMeant, true);
    document.addEventListener('click', letGoOfButton);
    document.addEventListener('keydown', roveKey, true);
    document.addEventListener('keydown', (e) => { onKey(e); keepAwake(); });
    document.addEventListener('pointerdown', keepAwake, { passive: true });
    document.addEventListener('visibilitychange', () => {
      tick();
      if (!document.hidden) { reread(); stir(); keepAwake(); if (unseen) toast(...unseen); lookForNewer(); return; }
      save(true);
      copyNow();
      // no camera behind another tab
      if (stream) { stopCamera(); importStage('start'); }
    });
    window.addEventListener('pagehide', () => { tick(); save(true); });
    // what another tab has kept, also while the page lay in the browser's history
    for (const what of ['storage', 'pageshow']) window.addEventListener(what, reread);
    for (const [what, down] of [['pointerdown', true], ['pointerup', false], ['pointercancel', false], ['keydown'], ['input']]) {
      document.addEventListener(what, (e) => { handsAt = Date.now(); if (down !== undefined) held = down ? e.target : null; }, { capture: true, passive: true });
    }
    for (const what of ['pointerdown', 'pointermove', 'keydown', 'wheel']) document.addEventListener(what, stir, { capture: true, passive: true });
    // what has its place by the window's size, in a window of another (a phone turned)
    window.addEventListener('resize', () => { placeMenu(); if (!$('su-toast').hidden) placeToast($('su-toast')); });
    window.addEventListener('popstate', (e) => onPop(e.state));
    // what is pressed last, a finger or the mouse, or a key: the focus is
    // ringed for the keys alone
    document.addEventListener('pointerdown', () => document.body.classList.add('su-by-hand'), true);
    document.addEventListener('keydown', () => document.body.classList.remove('su-by-hand'), true);

    // pictures from anywhere: paste and drop
    document.addEventListener('paste', (e) => {
      if (/INPUT|TEXTAREA/.test((e.target && e.target.tagName) || '')) return;
      const items = e.clipboardData ? [...e.clipboardData.items] : [];
      const img = items.find((it) => it.type && it.type.startsWith('image/'));
      if (img) { e.preventDefault(); clearTop(); fileChosen(img.getAsFile()); return; }
      const text = e.clipboardData ? e.clipboardData.getData('text') : '';
      const p = C.parse(text || '');
      if (!p) return;
      e.preventDefault();
      clearTop();
      if (view === 'create') { setCreate(p); drawCreate(); checkCreate(); } else openGivens(p, 'own', 0, '', true);
    });
    let dragDepth = 0;
    document.addEventListener('dragenter', (e) => { if (e.dataTransfer && [...(e.dataTransfer.types || [])].includes('Files')) { dragDepth++; $('su-drop').hidden = false; } });
    document.addEventListener('dragleave', () => { dragDepth = Math.max(0, dragDepth - 1); if (!dragDepth) $('su-drop').hidden = true; });
    document.addEventListener('dragover', (e) => { if (e.dataTransfer && [...(e.dataTransfer.types || [])].includes('Files')) e.preventDefault(); });
    document.addEventListener('drop', (e) => {
      dragDepth = 0;
      $('su-drop').hidden = true;
      const f = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
      if (f) { e.preventDefault(); fileDropped(f); }
    });

    timerHandle = setInterval(tick, 500);
  }

  // `how`: { alone }, whether the page has come up without the link to the
  // family's devices, a part of which did not arrive.
  function init(how) {
    store = read();
    lang = S().lang || (/^sv\b/i.test(navigator.language || '') ? 'sv' : 'en');
    document.documentElement.lang = lang;
    icons();
    buildPads();
    icons();
    translate();
    wire();
    applySettings();
    const g = gameOf(store.current);
    if (g) seat(g);
    // A page loaded again shows what it showed; one opened anew, home; and
    // a link in the address its puzzle, with home behind it.
    const was = !R.readLink(location.hash) && history.state;
    show(ROOT, { how: 'none' });
    if (was && VIEWS.includes(was.su)) {
      here = Object.assign({}, was, { trail: trailOf(was) });
      restore(here);
    } else {
      write('replaceState', here);
      openAddress();
    }
    come = true;
    libIndex().then(() => { if (view === 'home') renderHome(); }).catch(() => {});
    lastTick = performance.now();
    if (how && how.alone && inFamily()) tell('alone', { text: ['familyAway'], buttons: [['tryAgain', () => location.reload()]] });
    if (!canKeep()) { unkept = true; tellUnkept(); }
    if (damaged) setTimeout(tellDamaged, 800);        // (the family's link has begun by then)
    else setTimeout(() => { copyNow(); if (SAFE.worth(store)) SAFE.askToLast().then((yes) => { lasts = yes; }); }, 3000);
    SAFE.lasting().then((yes) => { lasts = yes; });
    // the copy for playing without a connection, once the page has loaded
    if (document.readyState === 'complete') setTimeout(registerOffline, 600);
    else window.addEventListener('load', () => setTimeout(registerOffline, 600), { once: true });
  }

  // ── For the tests ────────────────────────────────────────────────────────

  function inspect() {
    return {
      view, lang, sel, lock, mode, paused,
      game: game ? {
        id: game.id, kind: game.kind, level: game.level, n: game.n, date: game.date, tier: game.tier, givens: C.format(game.givens), values: C.format(game.values),
        notes: Array.from(game.notes), colours: Array.from(game.colours).join(''), unique: game.unique, done: game.done, revealed: game.revealed, over: game.over,
        elapsed: Math.round(game.elapsed), mistakes: game.mistakes, hints: game.hints, undo: game.undo.length, redo: game.redo.length,
        solution: game.solution ? C.format(game.solution) : null, save: !!game.save, beat: game.beat, marks: Array.from(game.marks),
      } : null,
      paint, brush, card: card ? card.title : null, wrong: [...wrongMarked()], refs: refs ? [...refs] : null,
      here: JSON.parse(JSON.stringify(here)), going: !!going, awake: !!wakeLock,
      path: pathOpen() ? { tab: analysisTab, steps: analysisSteps.length } : null,
      hint: hint ? { t: hint.step.t, level: hint.level, place: hint.step.place, elim: hint.step.elim } : null,
      preview: preview ? { t: preview.step.t, k: preview.k } : null,
      settings: Object.assign({}, S()),
      practice: practice ? { tech: practice.step.t, name: techName(practice.step.t, practice.step), steps: practice.steps.length, solved: practice.solved, sel: practice.sel, removed: [...practice.removed].map(([i, m]) => [i, DIGITS[m]]), placed: [...practice.placed] } : null,
      lesson: lesson ? { id: lesson.def.id, step: lesson.step ? lesson.step.t : null, level: lesson.level } : null,
      review: review && review.digits ? { digits: C.format(review.digits), corners: importAt === 'corners' ? hand : review.corners, removed: [...review.removed], sure: !!review.sure, rotate: review.rotate || 0 } : null,
      create: { values: C.format(create.values), sel: create.sel, result: create.result ? { level: create.result.level } : null, shown: !!create.shown },
      libLevel, libPage, libShow, analysisSteps: analysisSteps.length,
      first: first ? { k: first.k, done: first.done, hint: first.hint, notes: first.notes } : null, idle: Math.round(idle),
      picks: [...picks].sort((a, b) => a - b), dailyDay: shownDay(), calMonth, timesLevel, chartAt, chartBars: chartList.length,
      inProgress: R.inProgress(store.games, playing(game) ? game.id : null).map((o) => o.id), history: store.history.length, busy: busy(),
      offline: { ready: OFFLINE.ready(), words: offlineWords, keeping: !!keeping, controlled: !!(navigator.serviceWorker && navigator.serviceWorker.controller) },
    };
  }
  const test = {
    start(p, meta) { const v = C.parse(p); startGame(newGameObject(v, Object.assign({ id: 'test:' + p, kind: 'own', level: 0 }, meta || {}))); return true; },
    solveAll() { for (let i = 0; i < 81; i++) if (!game.values[i]) setDigit(i, game.solution[i]); return game.done; },
    fillButOne() { let last = -1; for (let i = 0; i < 81; i++) if (!game.values[i]) last = i; for (let i = 0; i < 81; i++) if (!game.values[i] && i !== last) { game.values[i] = game.solution[i]; } loose = true; save(true); renderAll(); return last; },
    store() { return JSON.parse(JSON.stringify(store)); },
    lib: () => LIB.index,
    tick,
    practiceAnswer() { return practice ? practice.steps.map((s) => ({ place: s.place, elim: s.elim })) : null; },
    // a reading put in for review (`unsure`: cells that the reader doubts)
    review(digits, unsure) {
      review = Object.assign(review || {}, { digits: C.parse(digits), conf: new Float32Array(81).fill(1), removed: new Map(), sure: !unsure, sel: -1, peek: -1 });
      for (const k of unsure || []) review.conf[k] = 0.5;
      importStage('review');
      judgeReview();
      return true;
    },
    tidy: (digits, conf) => { const r = C.tidyReading(C.parse(digits), Float32Array.from(conf)); return { digits: C.format(r.digits), removed: [...r.removed] }; },
    // an entry of the history (SU_RECORD.entryOf) put in as it is
    record(e) { change(() => { store.history = R.addEntry(store.history, e); }); return store.history.length; },
    pack: () => R.packFile(store),
    // the words the Swedish page lacks (it falls back on the English)
    wordsMissing: () => Object.keys(WORDS.en).filter((k) => !(k in WORDS.sv)),
    keepLibrary: () => keepLibrary(),
    libraryKept: () => libraryKept(),
    warm: () => OFFLINE.warm(UNNAMED).then(async (whole) => { await settleLibrary(whole); return whole; }),
    // (the wait between two looks for a newer version, shortened)
    look: (ms) => { LOOK_EVERY.ms = ms; lookedAt = -Infinity; lookForNewer(); },
    say: (text, ms, action) => { toast(text, ms, action); return true; },
    // (the wait before a game with nobody at it pauses, shortened)
    idle: (ms) => { IDLE.ms = ms; stir(); },
    facts: () => facts(),
  };

  return Object.assign({ init, lang: () => lang, inspect, test, t }, door);
})();
