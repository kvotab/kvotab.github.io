/* ==========================================================================
   PREMIÄR - THE PAGE (premiar.js)

   One page in three roles, told apart by its address:

     premiar.html           the big screen: it runs the game, plays the
                            trailers and shows the line of the player on turn
     premiar.html#j=...     a phone joining: a player's remote control
     premiar.html#r=XXXX    the same, by a room's code
     premiar.html#a=...     a phone's half of the handshake opened as a link
                            in the game's browser, handed to the game's tab

   The big screen holds the match (premiar-game.js) and draws the films
   (premiar-deck.js, the songs of premiar-music.js, and those of the players'
   own list, premiar-own.js). A player is a phone, or someone at the big
   screen with its mouse and keyboard. The phones talk to the big screen
   directly over the Wi-Fi (cyklar-net.js: WebRTC data channels opened by a
   handshake each side shows as a QR code, cyklar-qr.js; no server). The big
   screen tells each phone what to show (a view), a phone tells what its
   player does. A phone does without the films and the songs: premiar.html
   fetches those two lists for a big screen only.
   Where the site has a relay (cyklar-net.js, "Through a relay") the game
   opens a room there under four letters, and a phone comes in by them in
   one step, scanned or typed; what they say then goes through the relay,
   and a phone or a game that loses its connection finds its way back by
   itself, the game holding the phone's place meanwhile. The two scans over
   the Wi-Fi are then the other way in, chosen under the code, and what
   the game falls back on when the relay cannot be reached.
   A trailer is a file at the Internet Archive or Wikimedia Commons, played
   from there by a video element; nothing of it is kept here.
   A game under way is written down in the browser after every change, so
   that a page closed or loaded again can go on with it ("A game kept").
   Every text is in premiar-words.js.
   ========================================================================== */

const PM = (() => {
  'use strict';

  const G = PM_GAME;
  const N = CY_NET;
  const OWN = PM_OWN;
  const { WORDS, SONG_WORDS } = PM_WORDS;
  let D = null;                  // the films and the songs: the big screen's, a phone has neither
  let MU = null;

  const STORE = 'premiar.v1';
  const GAME_STORE = 'premiar.game.v1';   // the game under way
  const CANONICAL = 'https://kvotab.se/premiar.html';
  const ROTATE_MS = 60000;       // the big screen's code is renewed this often
  const DOOR_FRESH_MS = 90000;   // a phone that lets others in shows the same code this long
  const DOOR_ASK_MS = 20000;
  const HOLD_MS = 8000;          // a phone that came by the room's code and lost its connection: its place is held this long
  const HOLD_CUT_MS = 45000;     // and this long when it was the game that lost its own: then all of them did
  const CUT_SAY_MS = 1500;       // a connection gone for longer than this is spoken of on the big screen
  const SLIP_MS = 400;           // a press on what has just come up was meant for what was there before
  const SLIP_PX = 30;            // so was one this near to the last, if that has gone
  const ROOM_WAIT_MS = 5000;     // the relay has this long to open the room before the phones are let in over the Wi-Fi
  const CONN_WAYS_MS = 6000;     // a phone that has no contact with the room by then has other ways to choose from
  const RECENT_MAX = 700;        // films remembered as shown, so that the next games show others
  const GAME_FILMS = 400;        // films drawn for a game
  const HOLD_BACK = 8;           // seconds at a trailer's end kept until the answer: the date is often there
  const CURTAIN_MS = 600;        // a trailer that is ready at once waits for the curtain to have closed
  const LATE_MS = 2500;          // one that has not started by then is said to be on its way
  const SLOW_MS = 12000;         // and one that has not by then can be swapped at no cost
  const STALL_MS = 5000;         // so can one that stops in the middle for as long as this
  const AHEAD_MS = 12000;        // the next film's trailer has this long to answer, and again to be ready
  const AHEAD_S = 15;            // seconds that the one on show has at hand before the next is fetched in earnest
  const ASIDE_MAX = 3;           // so many slow ones are put aside while a film is on show, and so many dead ones in a row
  const FAILS_MAX = 6;           // trailers in a row that do not play before the game stops trying
  const CROWDED_MS = 3000;       // a trailer that stops this soon after the next began to be fetched has been crowded out by it
  const CROWDED_MAX = 2;         // times that happens before the trailers are fetched one by one
  const CUT_MS = 1500;           // one that stops this soon after it began was stopped by the browser, and not by anybody
  const YT_API = 'https://www.youtube.com/iframe_api';    // YouTube's player: asked for when a music video is first shown
  const YT_HOST = 'https://www.youtube-nocookie.com';     // its address that sets no cookie before a video plays
  const BLOCK_MS = 4000;         // a music video neither started nor refused by then: a Play button is shown
  const KEPT_MS = 12 * 3600000;  // a game kept is offered again for this long
  const BACK_HOLD_MS = 15000;    // a game taken up again gives its phones this long to come back
  const TAB_MS = 300;            // another tab that has the game says so within this
  const STRUCK_MAX = 500;        // films the players have taken out of the game
  const FEW = 40;                // a year to begin or to end with is offered where there are this many films
  const REACTIONS = ['\u{1F44F}', '\u{1F602}', '\u{1F62E}', '\u{1F62C}', '\u2764\uFE0F'];   // clapping, laughing, surprised, ouch, a heart
  const REACT_MS = 2600;         // how long one is shown
  const REACT_GAP_MS = 350;      // a phone's next one is taken after this
  const PLAY_KEYS = { turns: 'playTurns', all: 'playAll', team: 'playTeam' };   // the names of the ways to play
  const EVENING_MS = 12 * 3600000;   // the wins of an evening are counted until this long after the last

  const byId = (id) => document.getElementById(id);
  const root = document.documentElement;
  let role = 'tv';
  let lang = root.lang === 'sv' ? 'sv' : 'en';

  /* ── The words ───────────────────────────────────────────────────────── */

  // Whether the game is one of music videos: its words then speak of songs.
  function music() {
    if (role === 'tv') return !!(tv.m && tv.m.settings.what === 'music');
    return !!(ph.v && ph.v.what === 'music');
  }

  function t(key, vars) {
    let s = null;
    if (music()) {
      s = SONG_WORDS[lang] && SONG_WORDS[lang][key];
      if (s == null) s = SONG_WORDS.en[key];
    }
    if (s == null) s = WORDS[lang] && WORDS[lang][key];
    if (s == null) s = WORDS.en[key];
    if (s == null) {
      if (!test.missed.includes(key)) test.missed.push(key);
      return key;
    }
    if (vars && typeof s === 'string') s = s.replace(/\{(\w+)\}/g, (all, k) => (vars[k] == null ? '' : String(vars[k])));
    return s;
  }

  // "Anna's", "Annas": whose something is.
  function own(name) {
    const n = name || '…';
    if (lang === 'sv') return /[sxzSXZ]$/.test(n) ? n : n + 's';
    return /[sS]$/.test(n) ? n + '’' : n + '’s';
  }

  function listText(names) {
    if (names.length < 2) return names.join('');
    return names.slice(0, -1).join(', ') + ' ' + t('and') + ' ' + names[names.length - 1];
  }

  const filmsText = (n) => (n === 1 ? t('film1') : t('filmsN', { n }));
  const lineText = (n) => (n === 1 ? t('overSolo1') : t('overSolo', { n }));
  const ticketsText = (n) => (n === 1 ? t('ticket1') : t('ticketsN', { n }));
  const missesText = (n) => (n <= 0 ? t('missLeft0') : n === 1 ? t('missLeft1') : t('missLeftN', { n }));
  const capital = (s) => s.charAt(0).toUpperCase() + s.slice(1);

  // "about 45 min", "about 1 h 15 min".
  function aboutText(min) {
    const h = Math.floor(min / 60);
    const rest = min % 60;
    const hours = h ? t('hours', { n: h }) : '';
    return t('aboutTime', { time: [hours, rest ? t('mins', { n: rest }) : ''].filter(Boolean).join(' ') }).replace(/ /g, '\u00a0');
  }

  // Where the third picture of how to play ends: at so many films, or misses.
  function howEnds(way, goal, misses) {
    const text = way !== 'team' ? t('how3', { goal }) : misses === 1 ? t('how3Team1') : t('how3Team', { n: misses });
    document.querySelectorAll('.pm-how3').forEach((e) => { if (e.textContent !== text) e.textContent = text; });
  }

  // What a player did in a game, in figures.
  function figures(st) {
    const parts = [t('figRight', { n: st.placed }), t('figWrong', { n: st.missed })];
    if (st.taken) parts.push(t('figTaken', { n: st.taken }));
    if (st.exact) parts.push(st.exact === 1 ? t('figYear1') : t('figYears', { n: st.exact }));
    return parts.join(' · ');
  }

  let wordsOf = null;      // whether the page's standing texts are those of a game of songs
  let syncFullscreen = null;   // the full-screen button's name follows what it does

  function applyWords() {
    root.lang = lang;
    wordsOf = music();
    // the look follows: a cinema's for films, a stage's for music
    root.dataset.pmWhat = wordsOf ? 'music' : 'films';
    document.querySelectorAll('[data-t]').forEach((e) => { e.textContent = t(e.getAttribute('data-t')); });
    document.querySelectorAll('[data-t-label]').forEach((e) => {
      const s = t(e.getAttribute('data-t-label'));
      e.setAttribute('aria-label', s);
      if (e.hasAttribute('title')) e.title = s;
    });
    document.querySelectorAll('[data-t-ph]').forEach((e) => { e.placeholder = t(e.getAttribute('data-t-ph')); });
    if (syncFullscreen) syncFullscreen();
  }

  function setLang(l) {
    if (l !== 'en' && l !== 'sv') return;
    if (l === lang) return;
    lang = l;
    applyWords();
  }

  /* ── Small helpers ───────────────────────────────────────────────────── */

  function el(tag, attrs, ...kids) {
    const e = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs || {})) {
      if (v == null || v === false) continue;
      if (k === 'class') e.className = v;
      else if (k === 'text') e.textContent = v;
      else if (k === 'style') e.setAttribute('style', v);
      else if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
      else e.setAttribute(k, v === true ? '' : v);
    }
    for (const k of kids.flat()) if (k != null) e.append(k.nodeType ? k : document.createTextNode(String(k)));
    return e;
  }

  function loadStore(key) {
    try { return JSON.parse(localStorage.getItem(key) || 'null') || {}; } catch (e) { return {}; }
  }

  // Whether it could be written (else what it holds is for this visit only).
  function saveStore(key, v) {
    try { localStorage.setItem(key, JSON.stringify(v)); return true; } catch (e) { return false; }
  }

  function randomId() {
    const b = new Uint8Array(9);
    crypto.getRandomValues(b);
    return N.b64encode(b);
  }

  function say(text) {
    const s = byId('pm-say');
    if (s) s.textContent = text;
  }

  function dot(color) {
    return el('span', { class: 'pm-dot', style: `--c:${color}` });
  }

  // A list with n in it says so to the style sheet: has-5 from five on, ...
  function many(list, n, ...steps) {
    for (const k of steps) list.classList.toggle(`has-${k}`, n >= k);
  }

  // ... with the player's initials, for whoever does not tell the colours
  // apart: two letters where another player's name begins with the same one.
  // The ink is the one that is read best on the colour.
  function badge(player, players) {
    const letters = (p, n) => Array.from(p.name || '?').slice(0, n).join('');
    const same = (p) => letters(p, 1).toLowerCase() === letters(player, 1).toLowerCase();
    const light = [1, 3, 5].map((i) => parseInt(player.color.slice(i, i + 2), 16) / 255)
      .map((x) => (x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4)).reduce((sum, x, i) => sum + x * [0.2126, 0.7152, 0.0722][i], 0);
    return el('span', { class: 'pm-badge', style: `--c:${player.color};color:${light > 0.197 ? '#1b1512' : '#fff'}` }, letters(player, players.filter(same).length > 1 ? 2 : 1));
  }

  /* ── One press is one press ──────────────────────────────────────────── */

  // What lies under a hand changes. The second of two quick presses lands on
  // what the first has brought up ("Next film", where "Show the answer" was;
  // the next player's ×; the edge of the dialog it opened, which closes it).
  // It was not meant for that, and does nothing. Where what was pressed first
  // is still there, as it was (a clap, louder), both count.
  const slipMs = () => (test.slipMs == null ? SLIP_MS : test.slipMs);
  const pressable = (e) => (e && e.closest ? e.closest('button, a, label, summary') : null);
  const callOf = (b) => [b.id, b.getAttribute('aria-label') || b.textContent, b.getAttribute('aria-pressed'), b.getAttribute('aria-expanded')].join();
  let pressed = null;

  function onlyMeant(e) {
    if (!e.detail) return;     // (made by a key, or by a script)
    const last = pressed;
    const on = pressable(e.target);
    const at = e.timeStamp;
    pressed = on && { call: callOf(on), x: e.clientX, y: e.clientY, at };
    if (!last || at - last.at > slipMs() || Math.hypot(e.clientX - last.x, e.clientY - last.y) > SLIP_PX) return;
    const there = pressable(document.elementFromPoint(last.x, last.y));
    if (there && callOf(there) === last.call) return;
    pressed = Object.assign(last, { at });
    e.preventDefault();
    e.stopPropagation();
  }

  // A key held down presses a button once.
  function heldKey(e) {
    if (e.repeat && e.key === 'Enter' && pressable(e.target)) e.preventDefault();
  }

  // The game goes from step to step by itself too, as the time runs out, and
  // a press or a key on its way to "Show the answer" then finds "Next film"
  // in its place. So what takes the game on counts only when its step had
  // been there a moment as it was pressed (which may be long before the page
  // is told of it, where a big screen is slow).
  const step = { is: '', at: -Infinity };

  function showStep(is) {
    if (is === step.is) return;
    step.is = is;
    step.at = performance.now();
  }

  const meant = (fn) => (e) => { if (e.timeStamp - step.at >= slipMs()) fn(); };

  // A ticket, drawn: a stub with a notch on each side.
  function ticketIcon() {
    const span = el('span', { class: 'pm-ticket', 'aria-hidden': 'true' });
    span.innerHTML = '<svg viewBox="0 0 20 14" width="20" height="14"><path d="M1.5 1.5h17v3.4a2.1 2.1 0 0 0 0 4.2v3.4h-17V9.1a2.1 2.1 0 0 0 0-4.2z" fill="currentColor"/><path d="M12.6 2.6v8.8" stroke="var(--pm-ticket-cut, #fff)" stroke-width="1.1" stroke-dasharray="1.6 1.5"/></svg>';
    return span;
  }

  // Where a player plays: a screen on its foot, or a phone.
  function kindIcon(local) {
    const box = document.createElement('i');
    box.innerHTML = `<svg viewBox="0 0 16 16" width="15" height="15" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="${
      local ? 'M2 2.8h12v8.4H2zM5.4 13.9h5.2' : 'M5.2 1.5h5.6a1 1 0 0 1 1 1v11a1 1 0 0 1-1 1H5.2a1 1 0 0 1-1-1v-11a1 1 0 0 1 1-1zM7.3 12.1h1.4'}"/></svg>`;
    return box.firstChild;
  }

  // A phone out of contact: a phone with a stroke across it.
  function awayIcon() {
    const span = el('span', { class: 'pm-awayicon', role: 'img', 'aria-label': t('offline') });
    span.innerHTML = '<svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M11.8 6.2v7.3a1 1 0 0 1-1 1H5.2a1 1 0 0 1-1-1v-.4M4.2 9.6V2.5a1 1 0 0 1 1-1h5.6"/><path d="M14 1.6L2 13.4"/></svg>';
    return span;
  }

  // What is on the clipboard next, if the browser lets the page put it there.
  async function copyText(text) {
    try { await navigator.clipboard.writeText(text); return true; } catch (e) { return false; }
  }

  // The time left, drawn: a bar that runs out, and the seconds.
  function drawClock(box, left, total) {
    const share = total ? Math.max(0, Math.min(1, left / total)) : 0;
    box.querySelector('.pm-clock-fill').style.width = (share * 100).toFixed(1) + '%';
    const secs = box.querySelector('.pm-clock-secs');
    const n = String(Math.max(0, Math.ceil(left / 1000)));
    if (secs.textContent !== n) secs.textContent = n;
    box.dataset.low = String(left <= 5000);
  }

  // The screen of this device stays on, while it is wanted to.
  const awake = { lock: null, wanted: false, asked: false };

  async function keepAwake() {
    awake.wanted = true;
    if (!('wakeLock' in navigator) || awake.lock || awake.asked) return;
    awake.asked = true;
    try {
      const lock = await navigator.wakeLock.request('screen');
      lock.addEventListener('release', () => { if (awake.lock === lock) awake.lock = null; });
      awake.lock = lock;
    } catch (e) { /* not allowed now */ }
    awake.asked = false;
    if (!awake.wanted) releaseWake();
  }

  function releaseWake() {
    awake.wanted = false;
    if (awake.lock) { awake.lock.release().catch(() => {}); awake.lock = null; }
  }

  // Where a place in a line is, in words: "before 1975", "between 1975 and 1988".
  function whereText(line, slot) {
    if (!line.length) return '';
    if (slot <= 0) return t('whereFirst', { y: line[0].y });
    if (slot >= line.length) return t('whereLast', { y: line[line.length - 1].y });
    const a = line[slot - 1].y;
    const b = line[slot].y;
    return a === b ? t('whereSame', { a }) : t('whereMid', { a, b });
  }

  function slotText(line, slot) {
    if (!line.length) return t('newFilm');
    if (slot <= 0) return t('slotFirst', { y: line[0].y });
    if (slot >= line.length) return t('slotLast', { y: line[line.length - 1].y });
    const a = line[slot - 1].y;
    const b = line[slot].y;
    return a === b ? t('slotSame', { a }) : t('slotMid', { a, b });
  }

  /* ── A line of films, drawn ──────────────────────────────────────────── */

  // The line a film was placed in as it was then: a film that went in is
  // taken out again, and shown at its place as the answer.
  function lineBefore(cur) {
    const base = cur.line.slice();
    if (cur.result && cur.result.right) base.splice(cur.result.at, 1);
    return base;
  }

  function cardEl(c, cls) {
    const name = c.by ? `${c.by}: ${c.t}` : c.t;
    const card = el('span', { class: 'pm-card-film' + (cls ? ' ' + cls : ''), title: c.t ? `${name} (${c.y})` : null },
      el('span', { class: 'pm-card-year', text: String(c.y) }),
      el('span', { class: 'pm-card-title', text: c.t || '' }));
    return card;
  }

  // Draws the line the film is placed in into `box`: its films, and between
  // them the places a film can go. opts.sel: the place pointed at (the
  // player's own choice before the game has it); opts.can(i): whether place
  // i can be pressed; opts.press(i); opts.names: player id -> {name, color}.
  // A place struck out for a ticket is crossed out, and a place that others
  // point at (a doubt, or a team's advice) has their names, or only their
  // initials when they are more than opts.few (two).
  function drawLine(box, v, opts) {
    const cur = v.cur;
    const o = opts || {};
    const base = lineBefore(cur);
    const res = cur.result;
    const sel = o.sel != null ? o.sel : cur.slot;
    box.textContent = '';
    box.dataset.n = String(base.length);
    box.dataset.size = base.length <= 5 ? 'l' : base.length <= 9 ? 'm' : base.length <= 20 ? 's' : 'xs';
    for (let i = 0; i <= base.length; i++) {
      const out = !res && cur.out.includes(i);
      const can = !out && !!(o.can && o.can(i));
      const slot = el('button', {
        type: 'button', class: 'pm-slot', 'data-slot': i, disabled: !can,
        'aria-label': slotText(base, i), 'aria-pressed': can ? String(sel === i) : null,
      });
      slot.append(el('span', { class: 'pm-slot-label', text: slotText(base, i) }));
      if (out) slot.classList.add('is-out');
      if (res) {
        if (cur.slot === i) {
          slot.classList.add(res.right ? 'is-right' : 'is-wrong');
          slot.append(cardEl(res.card, res.right ? 'pm-card-right' : 'pm-card-wrong'));
        } else if (!res.right && res.at === i) {
          slot.classList.add('is-answer');
          slot.append(el('span', { class: 'pm-card-film pm-card-ghost' },
            el('span', { class: 'pm-card-year', text: String(res.card.y) }),
            el('span', { class: 'pm-card-title', text: t('belongsHere') })));
        }
      } else if (sel === i) {
        slot.classList.add('is-picked');
        if (cur.locked) slot.classList.add('is-locked');
        slot.append(el('span', { class: 'pm-card-film pm-card-new', 'aria-label': t('newFilm') },
          el('span', { class: 'pm-card-year', text: '?' })));
      }
      if (o.dsel === i) slot.classList.add('is-doubt');
      const marks = cur.doubts.concat(cur.tips).filter((d) => d.slot === i)
        .map((d) => Object.assign({ name: '…', color: '#888888' }, o.names && o.names[d.pid], { won: !!res && res.taker === d.pid }));
      if (marks.length) slot.classList.add('has-chip');
      if (marks.length > (o.few || 2)) {
        slot.append(el('span', { class: 'pm-chip pm-chip-many', role: 'img', 'aria-label': listText(marks.map((x) => x.name)) }, marks.map((x) => badge(x, Object.values(o.names || {})))));
      } else {
        for (const x of marks) slot.append(el('span', { class: 'pm-chip' + (x.won ? ' pm-chip-won' : '') }, dot(x.color), el('span', { text: x.name })));
      }
      if (can) slot.addEventListener('click', () => o.press(i));
      box.append(slot);
      if (i < base.length) box.append(cardEl(base[i]));
    }
  }

  function namesOf(v) {
    const out = {};
    for (const p of v.players) out[p.id] = p;
    return out;
  }

  /* ══ THE BIG SCREEN ═════════════════════════════════════════════════ */

  const tv = {
    m: null,
    host: null,
    links: new Map(),       // player id -> link
    recent: [],
    reader: null,
    camState: 'off',
    camNote: '',
    camNoteKind: '',
    joinUrl: '',
    note: '',               // the waiting room's line under Start
    armed: null,            // a player at the screen who is pointing out their doubt
    takeover: null,         // {film, pid}: the film that is placed at the screen for a phone's player
    yearFor: '',            // the film and the player the year field belongs to
    clock: null,            // the time there is, to doubt or to place: {kind, film, total, left, at, runs}
    clockTimer: null,
    pic: '',                // what the phones were last told of the picture (picNow)
    busy: false,            // a change is being drawn (afterChange)
    reacts: new Map(),      // player id -> {k, at, timer}: what a phone's player shows the others
    overShows: 'lines',     // the end shows the lines, or what was shown
    strikeFor: -1,          // the film that the question whether it counts is about
    own: { films: '', music: '' },   // the players' own lists, as they wrote them
    struck: [],             // the films they have taken out of the game: {id, y, t, by}
    best: {},               // a team's longest line for each choice of settings: {n, at, names}
    record: null,           // what this game's line is to that: {n, beaten, first}
    wins: { at: 0, by: new Map() },   // who has won how often this evening (winKey -> n), and when last
    solo: null,             // one who plays alone at once: {id, way}, the way to play as it was chosen before
    gameId: '',             // the game under way, as it is kept
    written: false,         // whether it could be
    kept: null,             // a game kept that has not been taken up yet: {id, at, room, m}
    asking: null,           // another tab is being asked whether it has it
    bc: null,               // to the other tabs of this browser
    rejoin: false,
    relay: null,            // the game's end of the relay, where the site has one
    room: '',               // the room's code there
    way: 'direct',          // how the phones are let in now: 'room' (by the code) or 'direct' (over the Wi-Fi)
    wantDirect: false,      // the Wi-Fi was chosen
    roomWait: false,        // the room is given a moment to open
    roomTimer: null,
    held: new Map(),        // player id -> the timer of a place held
    cutAt: 0,               // when the game last lost its own connection to the relay
    paused: false,
    playsOn: false,         // a trailer that the pause stopped, or kept from starting: it plays when the game goes on
    outFor: '',             // the player that the question whether to take them out is about
    skipFor: -1,            // the film that the question whether to skip it is about
    hostTold: '',           // what the first phone in was last told for its remote control (hostNow)
    offerUrl: '',
    offerNum: null,
  };

  function saveTv() {
    const s = loadStore(STORE);
    s.lang = lang;
    s.settings = tv.solo ? Object.assign({}, tv.m.settings, { way: tv.solo.way }) : tv.m.settings;
    s.wins = { at: tv.wins.at, by: [...tv.wins.by] };
    s.recent = tv.recent.slice(-RECENT_MAX);
    s.own = tv.own;
    s.struck = tv.struck;
    s.best = tv.best;
    s.volume = film.volume;
    saveStore(STORE, s);
  }

  // What was kept in the browser, taken in: each thing only if it is what
  // it should be.
  function loadTv() {
    const kept = loadStore(STORE);
    const own = kept.own || {};
    tv.recent = Array.isArray(kept.recent) ? kept.recent.filter((x) => typeof x === 'string') : [];
    tv.own = { films: typeof own.films === 'string' ? own.films : '', music: typeof own.music === 'string' ? own.music : '' };
    tv.struck = Array.isArray(kept.struck) ? kept.struck.filter((x) => x && typeof x.id === 'string' && Number.isInteger(x.y)) : [];
    tv.best = kept.best && typeof kept.best === 'object' && !Array.isArray(kept.best) ? kept.best : {};
    const wins = kept.wins || {};
    const by = Array.isArray(wins.by) ? wins.by.filter((x) => Array.isArray(x) && typeof x[0] === 'string' && Number.isInteger(x[1]) && x[1] > 0) : [];
    tv.wins = { at: Number(wins.at) || 0, by: new Map(by) };
    film.volume = Number.isInteger(kept.volume) && kept.volume >= 0 && kept.volume <= 100 ? kept.volume : null;
    film.muted = film.volume === 0;
    return kept.settings;
  }

  const underWay = () => tv.m.phase !== 'lobby' && tv.m.phase !== 'over';

  // A browser lets a page be heard only once someone has pressed something
  // on it. A game started from a phone may come before that.
  const unpressed = () => !!navigator.userActivation && !navigator.userActivation.hasBeenActive;

  function joinBase() {
    if (test.base) return test.base;
    const l = location;
    const loop = /^(localhost|127\.|\[::1\]|::1)/.test(l.hostname);
    if ((l.protocol === 'https:' || l.protocol === 'http:') && !loop) return l.origin + l.pathname;
    return CANONICAL;
  }

  // The same as someone types it.
  // (without the .html: the folder of the game's files answers at that
  // address, premiar/index.html, and sends a phone on to the page)
  function joinShort() {
    return joinBase().replace(/^https?:\/\//, '').replace(/\.html$/, '');
  }

  function startTv() {
    D = PM_DECK;
    MU = PM_MUSIC;
    byId('pm-ph').hidden = true;
    byId('pm-tv').hidden = false;
    const settings = loadTv();
    tv.m = G.createMatch({ seed: test.seed == null ? undefined : test.seed, settings });
    tv.camHome = byId('pm-cam').parentNode;
    wireDialogs();
    wireTv();
    wireFilm();
    listenToTabs();
    // a room at the relay, where the site has one: the phones come in by its code
    if (N.relayAddress()) {
      tv.relay = new N.RelayHost({
        onLink: wireLink,
        onRoom: (code) => { tv.room = code; applyWay(); keepGame(); },
        onState: (state) => {
          if (state === 'lost') {
            tv.cutAt = Date.now();
            setTimeout(renderStatus, CUT_SAY_MS + 50);
            if (tv.way === 'room') waitForRoom();
          }
          applyWay();
          renderStatus();
        },
      });
      tv.way = 'room';
      // the page goes: so does the room, and its phones are told; but the
      // phones of a game that is kept wait there for the page to come back
      window.addEventListener('pagehide', (e) => { if (!e.persisted && !(underWay() && tv.written)) tv.relay.close(); });
    }
    if (typeof RTCPeerConnection !== 'undefined') {
      tv.host = new N.Host({ onOffer: showOffer, onUsed: offerUsed });
      tv.reader = new Reader(byId('pm-camvideo'), { facing: 'user', onText: readCode });
      tv.host.fresh();
      tv.rotateTimer = setInterval(() => { if (tv.m.phase === 'lobby' || tv.rejoin) tv.host.fresh(); }, ROTATE_MS);
      camIfAllowed();
    }
    showWay();
    // (a game that could not be kept would be lost: only then does the browser ask)
    window.addEventListener('beforeunload', (e) => {
      if (underWay() && !tv.written) { e.preventDefault(); e.returnValue = ''; }
    });
    renderTv();
    offerKept();
  }

  // The room is opened: a new one, or the one a game kept had, where its
  // phones are waiting for it.
  function openRoom(was) {
    if (!tv.relay) return;
    if (was && typeof was.key === 'string' && N.roomTyped(was.code)) {
      tv.relay.key = was.key;
      tv.relay.code = was.code;
    }
    waitForRoom();
    tv.relay.open();
    applyWay();
  }

  /* ── A game kept ─────────────────────────────────────────────────────── */

  // The game under way is written down in the browser after every change.
  // A page that was closed by mistake or loaded again, or that a tablet let
  // go of, asks on its return whether to go on with it.

  let cardIndex = null;

  // A film by its id, whichever deck it is in.
  function cardById(id) {
    if (!cardIndex) cardIndex = new Map(D.all().concat(MU.all()).map((c) => [c.id, c]));
    return cardIndex.get(id) || null;
  }

  function keepGame() {
    if (!underWay()) { dropGame(); return; }
    const { relay } = tv;
    tv.written = saveStore(GAME_STORE, {
      id: tv.gameId,
      at: Date.now(),
      room: relay && relay.code ? { key: relay.key, code: relay.code } : null,
      solo: tv.solo,
      match: G.pack(tv.m, (c) => (cardById(c.id) === c ? c.id : c)),
    });
  }

  // (only this page's own: another tab may have a game of its own there)
  function dropGame() {
    if (!tv.gameId) return;
    if (loadStore(GAME_STORE).id === tv.gameId) forgetGame();
    tv.gameId = '';
    tv.written = false;
  }

  function forgetGame() {
    try { localStorage.removeItem(GAME_STORE); } catch (e) { /* nothing was kept */ }
  }

  function readKept() {
    const k = loadStore(GAME_STORE);
    if (typeof k.id !== 'string' || !k.id) return null;
    const m = Math.abs(Date.now() - k.at) < KEPT_MS ? G.unpack(k.match, cardById) : null;
    const solo = k.solo && typeof k.solo.id === 'string' && G.WAYS.includes(k.solo.way) ? k.solo : null;
    if (m) return { id: k.id, at: k.at, room: k.room, solo, m };
    forgetGame();
    return null;
  }

  // At the start: a game kept is offered, unless another tab has it open.
  async function offerKept() {
    const kept = readKept();
    if (!kept || await runsElsewhere(kept.id)) { openRoom(); return; }
    tv.kept = kept;
    fillBack();
    byId('pm-back').showModal();   // (the keyboard is at "Go on": autofocus)
  }

  function fillBack() {
    const { m, at } = tv.kept;
    const day = new Date(at).toDateString() === new Date().toDateString() ? {} : { weekday: 'long' };
    const when = new Intl.DateTimeFormat(lang === 'sv' ? 'sv-SE' : 'en-GB', Object.assign({ hour: '2-digit', minute: '2-digit' }, day)).format(at);
    const phones = !m.players.some((p) => p.kind === 'phone') ? '' : t(tv.relay && tv.kept.room ? 'backPhones' : 'backPhonesWifi');
    byId('pm-back-text').textContent = [t('backText', { when }), phones].filter(Boolean).join(' ');
    byId('pm-back-how').textContent = [t(PLAY_KEYS[m.settings.way]), statusOf(m)].join(' · ');
    const list = byId('pm-back-list');
    list.textContent = '';
    if (m.team) list.append(el('li', null, el('span', { text: t('teamLine') }), el('b', { text: filmsText(m.team.line.length) })));
    for (const p of G.playing(m)) {
      list.append(el('li', null, dot(p.color), el('span', { text: p.name }), m.team ? null : el('b', { text: filmsText(p.line.length) })));
    }
  }

  // The answer: the game goes on where it was, or its players are back in
  // the waiting room. Either way its room is opened again, and its phones
  // come back by themselves; they are waited for a while before they are
  // shown as out of contact. (Nothing is awaited here: the press is what
  // lets the page play sound.)
  function takeUp(goOn) {
    const { kept } = tv;
    if (!kept) return;
    tv.kept = null;
    byId('pm-back').close();
    if (tv.bc) tv.bc.postMessage({ t: 'taken', id: kept.id });
    tv.m = kept.m;
    tv.gameId = kept.id;
    tv.solo = kept.solo;
    if (!goOn) G.toLobby(tv.m);
    for (const p of tv.m.players) if (p.kind === 'phone' && p.online) hold(p.id, BACK_HOLD_MS);
    openRoom(kept.room);
    applyWords();
    afterChange();
  }

  // Another tab has it, or has taken it up: this one is a game of its own.
  function leaveKept() {
    if (!tv.kept) return;
    tv.kept = null;
    byId('pm-back').close();
    openRoom();
  }

  function runsElsewhere(id) {
    if (!tv.bc) return Promise.resolve(false);
    return new Promise((done) => {
      const answer = (yes) => {
        clearTimeout(timer);
        tv.asking = null;
        done(yes);
      };
      const timer = setTimeout(answer, TAB_MS, false);
      tv.asking = { id, answer };
      tv.bc.postMessage({ t: 'running?', id });
    });
  }

  // What the other tabs of this browser say: a phone's link opened in one
  // of them (premiar.html#a=...) is handed over by it, and tabs with the
  // same game kept ask each other who has it.
  function listenToTabs() {
    if (typeof BroadcastChannel === 'undefined') return;
    tv.bc = new BroadcastChannel('premiar');
    tv.bc.onmessage = (e) => {
      const d = e.data;
      if (!d) return;
      if (d.t === 'answer') takeLink(d);
      else if (d.t === 'running?') { if (tv.gameId && d.id === tv.gameId && underWay()) tv.bc.postMessage({ t: 'running', id: d.id }); }
      else if (d.t === 'running' || d.t === 'taken') {
        if (tv.asking && tv.asking.id === d.id) tv.asking.answer(true);
        else if (tv.kept && tv.kept.id === d.id) leaveKept();   // (offered already: the word came late)
      }
    };
  }

  /* ── Offers and the QR code ──────────────────────────────────────────── */

  function showOffer(entry) {
    tv.offerUrl = joinBase() + '#j=' + entry.packed;
    tv.offerNum = entry.num;
    showWay();
  }

  /* ── The way in: by the room's code, or over the Wi-Fi ───────────────── */

  function roomOn() {
    return !!(tv.relay && tv.relay.state === 'open' && tv.room);
  }

  function roomUrl() {
    return joinBase() + '#r=' + tv.room;
  }

  // The room where there is one, or will be in a moment, unless the Wi-Fi
  // was chosen. (A browser with no WebRTC has the room only.)
  function wayNow() {
    if (!tv.relay) return 'direct';
    if (!tv.host) return 'room';
    if (tv.wantDirect) return 'direct';
    return roomOn() || tv.roomWait ? 'room' : 'direct';
  }

  function waitForRoom() {
    tv.roomWait = true;
    clearTimeout(tv.roomTimer);
    tv.roomTimer = setTimeout(() => { tv.roomWait = false; applyWay(); }, ROOM_WAIT_MS);
  }

  // After anything that may have changed it: the room opened or was lost,
  // its moment ran out, the other way was chosen.
  function applyWay() {
    const way = wayNow();
    const changed = way !== tv.way;
    tv.way = way;
    if (changed) {
      // (the panel for a phone coming back is laid out for the way in: it is opened again for the new one)
      const panel = tv.rejoin;
      if (panel) closeRejoin();
      camNote('');
      if (way === 'room') camStop();
      else if (tv.m.phase === 'lobby') camIfAllowed();
      if (panel) openRejoin();
      renderCam();
    }
    showWay();
    if (tv.m) sendViews();
  }

  // "Or go to <the page> on the phone and type the code", the page's
  // address standing out.
  function orGoTo(box, key) {
    const parts = t(key, { addr: '\u0001' }).split('\u0001');
    box.textContent = '';
    box.append(parts[0], el('strong', { class: 'pm-roomaddr', text: joinShort() }), parts[1] || '');
  }

  // The join card and the panel for a phone coming back, for the way in
  // that is open now.
  function showWay() {
    const room = tv.way === 'room';
    const on = roomOn();
    const url = room ? (on ? roomUrl() : '') : tv.offerUrl;
    tv.joinUrl = url;
    const box = byId('pm-qr');
    const shown = lang + ' ' + url;
    if (box.dataset.shown !== shown) {
      const svg = url ? CY_QR.svg(CY_QR.encode(url, { level: 'M' }), { border: 3, label: t('step1') }) : '';
      box.innerHTML = svg;
      byId('pm-qr2').innerHTML = svg;
      box.dataset.shown = shown;
    }
    if (room) delete box.dataset.num;
    else if (tv.offerNum != null) box.dataset.num = tv.offerNum;
    byId('pm-qrnote').textContent = !room ? (url ? t('qrNote') : '') : on ? '' : t(tv.relay.state === 'lost' ? 'roomLost' : 'roomOpening');
    const code = on ? tv.room : '····';
    byId('pm-join').dataset.way = tv.way;
    byId('pm-step2').hidden = room;
    byId('pm-step-code').hidden = !room;
    orGoTo(byId('pm-roomtext'), 'roomOr');
    byId('pm-roomcode').textContent = code;
    const wifi = byId('pm-wifi');
    wifi.setAttribute('data-t', room ? 'wifiNoteRoom' : 'wifiNote');
    wifi.textContent = t(room ? 'wifiNoteRoom' : 'wifiNote');
    // the other way
    const both = !!(tv.relay && tv.host);
    byId('pm-wayline').hidden = !both;
    if (both) {
      const fell = !room && !tv.wantDirect;
      byId('pm-waytext').textContent = fell ? t('wayFell') : '';
      byId('pm-waybtn').textContent = t(room ? 'wayDirect' : fell ? 'wayRetry' : 'wayRoom');
    }
    // a phone coming back during the game
    byId('pm-rejoin').dataset.way = tv.way;
    byId('pm-rejoin-text').textContent = room ? t('rejoinRoom', { addr: joinShort(), code }) : t('rejoinText');
    byId('pm-cam-slot2').hidden = room;
    byId('pm-rejoin-code').hidden = !room;
    byId('pm-rejoin-code').textContent = code;
    // a game joined from this page, by its letters typed
    byId('pm-codeform').hidden = !tv.relay;
  }

  function otherWay() {
    if (!tv.relay || !tv.host) return;
    if (tv.way === 'room') tv.wantDirect = true;
    else {
      tv.wantDirect = false;
      waitForRoom();
      tv.relay.nudge();
    }
    applyWay();
  }

  // A game joined by its letters typed: the page is opened anew at the
  // address that a scanned code gives.
  function joinTyped(field, note) {
    const code = N.roomTyped(field.value);
    // (its own code, typed at the big screen that shows it, would be the end of its game)
    const itself = role === 'tv' && code === tv.room;
    if (!code || itself) {
      note.textContent = t(itself ? 'codeOwn' : 'codeBad');
      field.focus();
      return;
    }
    try { history.replaceState(null, '', '#r=' + code); } catch (e) { location.hash = '#r=' + code; }
    location.reload();
  }

  /* ── Reading codes with a camera ─────────────────────────────────────── */

  // The browser's own reader of codes where it has one, else jsQR, fetched
  // when a camera first needs it.
  const scan = { detector: null, jsqr: null };

  async function scanner() {
    if (scan.detector || scan.jsqr) return true;
    if (typeof BarcodeDetector !== 'undefined' && !test.noDetector) {
      try {
        const f = await BarcodeDetector.getSupportedFormats();
        if (f.includes('qr_code')) { scan.detector = new BarcodeDetector({ formats: ['qr_code'] }); return true; }
      } catch (e) { /* fall back */ }
    }
    if (typeof jsQR === 'undefined') {
      await new Promise((resolve) => {
        const s = document.createElement('script');
        s.src = './vendors/js/jsQR-1.4.0.js';
        s.onload = resolve;
        s.onerror = resolve;
        document.head.append(s);
      });
    }
    if (typeof jsQR !== 'undefined') { scan.jsqr = jsQR; return true; }
    return false;
  }

  // A camera that looks for handshakes: the big screen's, which looks at
  // the phones, and a phone's, which looks at another phone. onText gets
  // each handshake it sees, as the text of its code.
  class Reader {
    constructor(video, opts) {
      this.video = video;
      this.facing = opts.facing;   // 'user' (towards the room) or 'environment' (a phone's back)
      this.onText = opts.onText;
      this.state = 'off';          // off | starting | on | denied | none
      this.stream = null;
      this.timer = null;
      this.canvas = null;
    }

    // Resolves to where it got: 'on', 'denied' or 'none', or 'off' when it
    // was stopped while starting.
    async start() {
      if (this.state === 'on' || this.state === 'starting') return this.state;
      this.state = 'starting';
      const md = navigator.mediaDevices;
      if (!md || !md.getUserMedia) { this.state = 'none'; return this.state; }
      let stream;
      try {
        stream = await md.getUserMedia({ video: { facingMode: this.facing, width: { ideal: 1280 }, height: { ideal: 720 } }, audio: false });
      } catch (e) {
        if (this.state === 'starting') this.state = e && (e.name === 'NotFoundError' || e.name === 'OverconstrainedError') ? 'none' : 'denied';
        return this.state;
      }
      if (this.state !== 'starting') { stream.getTracks().forEach((tr) => tr.stop()); return this.state; }
      this.stream = stream;
      // a camera that faces its user is shown as a mirror: a phone moved left moves left
      let facing = this.facing;
      try { facing = stream.getVideoTracks()[0].getSettings().facingMode || facing; } catch (e) { /* as asked for */ }
      this.video.classList.toggle('pm-mirror', facing === 'user');
      this.video.srcObject = stream;
      try { await this.video.play(); } catch (e) { /* plays when it can */ }
      if (this.state !== 'starting') return this.state;
      this.state = 'on';
      this.loop();
      return this.state;
    }

    stop() {
      clearTimeout(this.timer);
      this.timer = null;
      if (this.stream) this.stream.getTracks().forEach((tr) => tr.stop());
      this.stream = null;
      this.video.srcObject = null;
      if (this.state === 'on' || this.state === 'starting') this.state = 'off';
    }

    async loop() {
      clearTimeout(this.timer);
      if (this.state !== 'on') return;
      const v = this.video;
      try {
        if (v.readyState >= 2 && v.videoWidth && await scanner()) {
          let texts = [];
          if (scan.detector) {
            const r = await scan.detector.detect(v);
            texts = (r || []).map((x) => x.rawValue).filter(Boolean);
          } else if (scan.jsqr) {
            const scale = Math.min(1, 800 / v.videoWidth);
            const w = Math.round(v.videoWidth * scale);
            const h = Math.round(v.videoHeight * scale);
            if (!this.canvas) this.canvas = document.createElement('canvas');
            this.canvas.width = w;
            this.canvas.height = h;
            const ctx = this.canvas.getContext('2d', { willReadFrequently: true });
            ctx.drawImage(v, 0, 0, w, h);
            const r = scan.jsqr(ctx.getImageData(0, 0, w, h).data, w, h, { inversionAttempts: 'dontInvert' });
            if (r && r.data) texts = [r.data];
          }
          // of several codes in view: a phone's own before one to join by
          const hands = texts.filter((x) => N.carried(x));
          const text = hands.find((x) => N.carried(x).info.kind === 'a') || hands[0];
          if (text && this.state === 'on') await this.onText(text);
        }
      } catch (e) { /* a frame that could not be read */ }
      if (this.state === 'on') this.timer = setTimeout(() => this.loop(), scan.detector ? 150 : 250);
    }
  }

  /* ── The big screen's camera ─────────────────────────────────────────── */

  // (by a room's code no camera is needed: it stays off)
  async function camStart() {
    if (!tv.reader || tv.way === 'room' || tv.camState === 'on' || tv.camState === 'starting') return;
    tv.camState = 'starting';
    camNote(t('camStarting'));
    renderCam();
    const s = await tv.reader.start();
    if (s === 'off') return;   // turned off while it started
    tv.camState = s;
    if (s !== 'on') {
      camNote(t(s === 'none' ? 'camNone' : 'camDenied'), 'bad');
      renderCam();
      return;
    }
    camNote(t('camReady'));
    renderCam();
    // with the camera allowed, the browser offers its real address on the
    // network rather than a .local name: a new offer, easier to reach
    tv.host.fresh();
  }

  function camNote(text, kind) {
    tv.camNote = text;
    tv.camNoteKind = kind || '';
    const n = byId('pm-camnote');
    n.textContent = text;
    n.dataset.kind = kind || '';
  }

  function camStop() {
    if (!tv.reader) return;
    tv.reader.stop();
    if (tv.camState === 'on' || tv.camState === 'starting') tv.camState = 'off';
  }

  // A camera allowed before starts by itself.
  function camIfAllowed() {
    if (navigator.permissions && navigator.permissions.query) {
      navigator.permissions.query({ name: 'camera' }).then((p) => { if (p.state === 'granted') camStart(); }).catch(() => {});
    }
  }

  function renderCam() {
    const on = tv.camState === 'on';
    byId('pm-camview').hidden = !on && tv.camState !== 'starting';
    byId('pm-camon').hidden = on || tv.camState === 'starting';
    const n = byId('pm-camnote');
    if (!tv.camNote && !on) n.textContent = t('camWhy');
    const box = byId('pm-cam');
    // no camera to be had: the way in without one is laid open
    if (box.dataset.state !== tv.camState && (tv.camState === 'none' || tv.camState === 'denied')) byId('pm-nocam').open = true;
    box.dataset.state = tv.camState;
  }

  /* ── A phone's half of the handshake ─────────────────────────────────── */

  // However it came: read by a camera (the big screen's, or a phone's that
  // passed it on), pasted, or in a link opened in this browser. Resolves
  // to {ok: true}, or {ok: false, why}.
  async function takeAnswer(text) {
    const c = N.carried(text);
    if (!c) return { ok: false, why: 'unreadable' };
    if (c.info.kind !== 'a') return { ok: false, why: 'not an answer' };
    const r = await tv.host.accept(c.packed);
    if (r.ok) wireLink(r.link);
    return r.ok ? { ok: true } : { ok: false, why: r.why };
  }

  const TAKE_WHY = {
    'too old': 'camOld', taken: 'camTaken', 'another room': 'camOther', 'no contact': 'camNoContact', refused: 'camNoContact',
    unreadable: 'pasteBad', 'not an answer': 'pasteJoin',
  };

  function noteTaken(r) {
    if (r.why === 'again') return;
    if (r.ok) { camNote(tv.camState === 'on' ? t('camReady') : ''); return; }
    camNote(t(TAKE_WHY[r.why] || 'camOld'), 'bad');
  }

  // A code read off a phone by the big screen's camera.
  async function readCode(text) {
    const now = Date.now();
    if (text === tv.lastRead && now - tv.lastReadAt < 6000) return;
    tv.lastRead = text;
    tv.lastReadAt = now;
    const c = N.carried(text);
    if (!c || c.info.kind !== 'a') return;
    camNote(t('camGot'), 'busy');
    noteTaken(await takeAnswer(c.packed));
  }

  // A phone's link pasted on the big screen.
  async function pasteCode(text) {
    const c = N.carried(text);
    if (c && c.info.kind === 'a') camNote(t('camGot'), 'busy');
    const r = await takeAnswer(text);
    noteTaken(r);
    return r;
  }

  // A phone's link opened in this browser (premiar.html#a=...) is handed
  // over by its tab: the game takes it, and says what became of it.
  async function takeLink(d) {
    if (!tv.host || typeof d.text !== 'string') return;
    const c = N.carried(d.text);
    if (!c || c.info.kind !== 'a') return;
    if (c.info.tag.slice(0, 4).join() !== tv.host.room.join()) return;   // another game's, in another tab
    tv.bc.postMessage({ t: 'taking', text: c.packed });
    camNote(t('camGot'), 'busy');
    const r = await takeAnswer(c.packed);
    noteTaken(r);
    tv.bc.postMessage({ t: 'took', text: c.packed, ok: r.ok, why: r.ok ? '' : r.why });
  }

  /* ── Phones that let others in ───────────────────────────────────────── */

  // A phone asks for a code to show: an offer of its own from the game.
  // The same one while it is fresh, so that a phone that puts its code
  // away and shows it again shows the one someone may just have scanned;
  // two at most are kept for a phone.
  async function doorOpen(link) {
    if (!tv.host) return;
    link.door = true;
    link.spares = (link.spares || []).filter((e) => !e.used && tv.host.offers.get(e.num) === e);
    let e = link.spares[link.spares.length - 1];
    if (!e || Date.now() - e.made > DOOR_FRESH_MS) {
      if (link.sparing) return;   // one is on its way
      link.sparing = true;
      try { e = await tv.host.spare(); } finally { link.sparing = false; }
      if (link.closed) { tv.host.drop(e); return; }
      link.spares.push(e);
      while (link.spares.length > 2) tv.host.drop(link.spares.shift());
    }
    if (link.door) link.send({ t: 'offer', url: joinBase() + '#j=' + e.packed, num: e.num });
  }

  // An offer has been answered: a phone that shows it gets another.
  function offerUsed(entry) {
    for (const link of tv.links.values()) {
      if (link.door && link.spares && link.spares.includes(entry)) doorOpen(link);
    }
  }

  // An answer that a phone's camera read, passed on by the phone.
  async function relay(link, text) {
    if (typeof text !== 'string' || text.length > 600) return;
    const r = await takeAnswer(text);
    if (r.why === 'again') return;
    link.send({ t: 'relayed', ok: r.ok, why: r.ok ? '' : r.why });
  }

  /* ── Phones: messages in ─────────────────────────────────────────────── */

  // A link through the relay that went by itself (its phone's connection,
  // or the game's own): the phone finds its way back, and says who it is
  // again on a new link. Its place is held meanwhile, so that a second
  // without contact does not show its player as out of contact. A phone
  // that the game has not heard from for a while ('silent') has had its
  // time already.
  const HELD = new Set(['left', 'replaced', 'relay lost']);

  function wireLink(link) {
    link.pid = null;
    link.onmessage = (msg) => fromPhone(link, msg);
    link.onclose = (why) => {
      link.door = false;
      for (const e of link.spares || []) tv.host.drop(e);
      link.spares = [];
      const pid = link.pid;
      if (!pid || tv.links.get(pid) !== link) return;
      tv.links.delete(pid);
      if (link.relay && HELD.has(why)) hold(pid, why === 'relay lost' ? HOLD_CUT_MS : HOLD_MS);
      else playerGone(pid);
    };
  }

  function playerGone(pid) {
    if (tv.links.has(pid)) return;
    G.leave(tv.m, pid);
    afterChange();
  }

  function hold(pid, ms) {
    clearTimeout(tv.held.get(pid));
    tv.held.set(pid, setTimeout(() => { tv.held.delete(pid); playerGone(pid); }, ms));
    pictureChanged();   // (no time runs while someone who is waited for is away)
  }

  function unhold(pid) {
    clearTimeout(tv.held.get(pid));
    tv.held.delete(pid);
  }

  // The first phone in: it may start the game, as the big screen may.
  function isVip(pid) {
    const first = tv.m.players.find((p) => p.kind === 'phone' && p.online);
    return !!first && first.id === pid;
  }

  function fromPhone(link, msg) {
    const m = tv.m;
    if (!msg || typeof msg.t !== 'string') return;
    if (msg.t === 'hi') {
      const pid = String(msg.pid || '').slice(0, 24);
      if (!pid) return;
      const was = G.player(m, pid);
      if (was && was.kind === 'local' && !was.phone) return;
      unhold(pid);   // back before its place was let go: it never left
      const r = G.join(m, { id: pid, name: msg.name, kind: 'phone' });
      if (!r.ok) { link.send({ t: 'no', why: r.why }); return; }
      const old = tv.links.get(pid);
      if (old && old !== link) {
        old.pid = null;
        old.send({ t: 'bye', why: 'elsewhere' });
        setTimeout(() => old.close('replaced'), 300);
      }
      link.pid = pid;
      tv.links.set(pid, link);
      afterChange();
      return;
    }
    const pid = link.pid;
    if (!pid) return;
    if (msg.t === 'door') {
      if (msg.on) doorOpen(link);
      else link.door = false;
      return;
    }
    if (msg.t === 'relay') { relay(link, msg.text); return; }
    if (msg.t === 'name') { if (G.rename(m, pid, msg.name)) afterChange(); return; }
    if (msg.t === 'bye') { removePlayer(pid); return; }
    if (msg.t === 'start') { if (m.phase === 'lobby' && isVip(pid)) tvStart(); return; }
    if (msg.t === 'again') { if (m.phase === 'over' && isVip(pid)) tvStart(); return; }
    if (msg.t === 'react') { react(pid, msg.k); return; }
    if (msg.t === 'host') { if (isVip(pid)) hostDoes(msg); return; }
    // the rest is about the film on show: a press that crossed a newer film is dropped
    if (msg.film !== m.film || tv.paused) return;
    let changed = false;
    switch (msg.t) {
      case 'pick': changed = G.pick(m, pid, msg.slot); break;
      case 'guess': changed = G.guess(m, pid, msg.year); break;
      case 'swap': changed = G.swap(m, pid).ok; break;
      case 'halve': changed = G.halve(m, pid).ok; break;
      case 'tip': changed = G.tip(m, pid, msg.slot == null ? null : msg.slot); break;
      case 'lock': changed = G.lock(m, pid); break;
      // (when all place at once, the first phone in need not wait for everyone)
      case 'reveal': changed = m.phase === 'watch' && isVip(pid) && G.reveal(m); break;
      // the picture, for one who has the film to place
      case 'replay': if (toPlaceIt(pid) && picNow() === 'still') replay(); break;
      case 'other': if (toPlaceIt(pid) && picNow() === 'slow') otherTrailer(); break;
      case 'doubt': changed = G.doubt(m, pid, msg.slot).ok; break;
      case 'pass': changed = G.pass(m, pid); break;
      case 'next': if (m.phase === 'reveal') { tvNext(); } break;
      default: break;
    }
    if (changed) afterChange();
  }

  // The first phone in is the big screen's remote control too: whoever has
  // it can sit with the others.
  function hostDoes(msg) {
    const m = tv.m;
    switch (msg.do) {
      case 'pause': pauseGame(); break;
      case 'go': goOn(); break;
      case 'again': if (underWay()) replay(); break;
      case 'mute': if (underWay()) toggleMute(); break;
      case 'loud': if (underWay() && canLoud) louder(msg.by > 0 ? 10 : -10); break;
      case 'skip': if (msg.film === m.film) tvSkip(); break;
      case 'end': tvEnd(); break;
      case 'lobby': if (m.phase === 'over') tvToLobby(); break;
      case 'out': if (G.player(m, String(msg.pid))) removePlayer(String(msg.pid)); break;
      case 'set':
        if (m.phase === 'lobby' && msg.set && ['what', 'way', 'goal', 'misses'].includes(msg.set.key)) choose({ [msg.set.key]: msg.set.to });
        break;
      default: break;
    }
  }

  // What its remote control shows of the big screen.
  function hostNow() {
    return { muted: film.muted || film.volume === 0, loud: canLoud, vol: film.volume == null ? 100 : film.volume, skip: canSkip() };
  }

  function toPlaceIt(pid) {
    const h = tv.m.phase === 'watch' ? G.hand(tv.m, pid) : null;
    return !!h && !h.locked;
  }

  // What the phones are told of the picture while the film is to be placed:
  // that it has stopped ('still') and can be watched again, or that it is
  // slow or does not play ('slow') and another can be had at no cost. Every
  // phone is told that the browser there waits for a press ('press').
  function picNow() {
    if (tv.m.phase !== 'watch') return '';
    if (film.state === 'blocked') return 'press';
    if (film.slow || film.state === 'failed') return 'slow';
    return film.state === 'held' || film.state === 'ended' ? 'still' : '';
  }

  function sendViews() {
    const m = tv.m;
    const c = tv.clock;
    const runs = windClock();
    const host = hostNow();
    tv.pic = picNow();
    tv.hostTold = JSON.stringify(host);
    for (const [pid, link] of tv.links) {
      const vip = isVip(pid);
      link.send({
        t: 'v', v: G.view(m, pid), lang, vip,
        clock: c ? c.kind : '', left: c ? Math.max(0, c.left) : 0, total: c ? c.total : 0, held: !!c && !runs,
        pic: tv.pic,
        paused: tv.paused,
        host: vip ? host : null,
        press: vip && unpressed(),
        about: m.phase === 'lobby' && m.players.length ? G.about(m.settings, m.players.length) : 0,
        room: tv.way === 'room' && roomOn() ? tv.room : '',   // the code a phone can let others in by
      });
    }
  }

  // The picture stopped, started or failed, or something was laid over it,
  // with no change to the match: the clock and the phones follow.
  function pictureChanged() {
    if (tv.busy) return;
    if (picNow() !== tv.pic || (tv.clock && clockRuns() !== tv.clock.runs)) { sendViews(); return; }
    // (how loud it is, which only the first phone in is told)
    const host = hostNow();
    const now = JSON.stringify(host);
    if (now === tv.hostTold) return;
    tv.hostTold = now;
    for (const [pid, link] of tv.links) if (isVip(pid)) link.send({ t: 'host', host });
  }

  // A phone's player claps, laughs or groans: it is shown on their stub for
  // a moment (and by their name at the end).
  function react(pid, k) {
    if (!Number.isInteger(k) || k < 0 || k >= REACTIONS.length || tv.m.phase === 'lobby') return;
    const was = tv.reacts.get(pid);
    const at = Date.now();
    if (was && at - was.at < REACT_GAP_MS) return;
    if (was) clearTimeout(was.timer);
    const timer = setTimeout(() => {
      tv.reacts.delete(pid);
      drawReact(pid);
    }, test.faceMs || REACT_MS);
    tv.reacts.set(pid, { k, at, timer });
    drawReact(pid);
  }

  function drawReact(pid) {
    const r = tv.reacts.get(pid);
    for (const row of document.querySelectorAll('#pm-score [data-pid], #pm-over-list [data-pid]')) {
      if (row.dataset.pid !== pid) continue;
      const was = row.querySelector('.pm-react');
      if (was) was.remove();
      if (r) (row.querySelector('.pm-over-who') || row).append(el('span', { class: 'pm-react', role: 'img', 'aria-label': t('react' + r.k), text: REACTIONS[r.k] }));
    }
  }

  /* ── The game's course ───────────────────────────────────────────────── */

  // Every change to the match ends here: the trailer, the clock, the screen,
  // the game as it is kept, the phones.
  function afterChange() {
    const m = tv.m;
    tv.busy = true;
    showStep(`${m.phase} ${m.film}`);
    root.classList.toggle('pm-playing', m.phase !== 'lobby');
    if (!underWay()) closeRejoin();
    if (m.phase === 'lobby') endSolo();
    if (m.phase === 'over' && tv.gameId) { noteRecord(); noteWins(); }
    syncFilm();
    syncClock();
    renderTv();
    tv.busy = false;
    keepGame();
    if (underWay()) keepAwake(); else releaseWake();
    sendViews();
  }

  function deckOf(s) {
    return s && s.what === 'music' ? MU : D;
  }

  // The players' own list of films, or of songs, as the reader has it.
  const ownRead = { films: null, music: null };
  function ownList(what) {
    const text = tv.own[what];
    if (!ownRead[what] || ownRead[what].text !== text) ownRead[what] = Object.assign({ text }, OWN.read(text, what));
    return ownRead[what];
  }

  // Those of them that the settings let in.
  function ownCards(s) {
    if (s.own === 'no') return [];
    const out = struckIds();
    return ownList(s.what).cards.filter((c) => !out.has(c.id) && (!s.from || c.y >= s.from) && (!s.to || c.y <= s.to));
  }

  const struckIds = () => new Set(tv.struck.map((x) => x.id));

  // How many films the settings let in: the deck's and the players' own,
  // without those taken out of the game.
  function countFilms(s) {
    const ids = new Set(ownCards(s).map((c) => c.id));
    const out = struckIds();
    if (s.own !== 'only') for (const c of deckOf(s).pool(s)) if (!out.has(c.id)) ids.add(c.id);
    return ids.size;
  }

  // The films of a game. The players' own come first, so that one that the
  // deck has too is theirs. Of these too, those shown lately are left out
  // while there are enough of the others.
  function gameCards() {
    if (test.cards) return test.cards.map((c) => Object.assign({}, c));
    const s = tv.m.settings;
    const recent = new Set(tv.recent);
    const out = struckIds();
    let own = ownCards(s);
    const need = G.plenty(s, tv.m.players.length);
    const fresh = own.filter((c) => !recent.has(c.id));
    if (fresh.length >= (s.own === 'only' ? need : Math.ceil(need / 3))) own = fresh;
    const deck = s.own === 'only' ? [] : deckOf(s).draw(s, recent, Math.random, GAME_FILMS).filter((c) => !out.has(c.id));
    return own.concat(deck);
  }

  function remember(id) {
    const at = tv.recent.indexOf(id);
    if (at >= 0) tv.recent.splice(at, 1);
    tv.recent.push(id);
  }

  function tvStart() {
    if (tv.asking) return;   // (a game kept is about to be offered, and would be written over)
    const m = tv.m;
    const cards = gameCards();
    const { first } = ahead;
    if (first && !cards.some((c) => c.id === first.id)) cards.push(first);
    const r = G.start(m, cards, first && first.id);
    ahead.first = null;
    if (!r.ok) {
      tv.note = t(r.why === 'few films' ? 'fewFilms' : r.why === 'unnamed' ? 'waitNames' : 'needPlayer');
      renderTv();
      return;
    }
    tv.note = '';
    tv.takeover = null;
    tv.armed = null;
    tv.gameId = randomId();
    tv.record = null;
    tv.overShows = 'lines';
    film.fails = 0;
    for (const x of m.team ? [m.team] : G.playing(m)) remember(x.line[0].id);
    saveTv();
    afterChange();
  }

  // Alone, and at once: a line of one's own, as a team of one plays it. In
  // the waiting room again the settings are as they were, and so are the
  // players, unless someone else has come in meanwhile.
  function playAlone() {
    const { m } = tv;
    if (m.phase !== 'lobby' || m.players.length) return;
    const id = 'L' + randomId();
    tv.solo = { id, way: m.settings.way };
    G.setSettings(m, { way: 'team' });
    G.join(m, { id, name: t('player1'), kind: 'local' });
    tvStart();
    if (m.phase === 'lobby') { endSolo(); renderTv(); }   // (too few films, say)
  }

  const alone = () => !!tv.solo && tv.m.order.length === 1;

  function endSolo() {
    const { m, solo } = tv;
    if (!solo) return;
    tv.solo = null;
    if (m.players.some((p) => p.id !== solo.id)) return;
    G.remove(m, solo.id);
    G.setSettings(m, { way: solo.way });
  }

  function tvNext() {
    const m = tv.m;
    if (m.phase !== 'reveal') return;
    G.next(m);
    tv.armed = null;
    saveTv();
    afterChange();
  }

  function tvEnd() {
    if (!G.end(tv.m)) return;
    saveTv();
    afterChange();
  }

  // A film passed over before it is placed: its trailer gave the year away,
  // or it will not do for those who are watching. It is asked about first,
  // without saying what film it is, and is not shown on this device again.
  const canSkip = () => tv.m.phase === 'watch' && tv.m.deck.length > 0;

  function askSkip() {
    if (!canSkip()) return;
    tv.skipFor = tv.m.film;
    ask('pm-skipask', 'pm-skip-no');
  }

  function tvSkip() {
    if (!canSkip()) return;
    const c = tv.m.cur.card;
    G.skip(tv.m, true);
    takeOut(c);
    saveTv();
    afterChange();
  }

  // A film that is not to be shown on this device again.
  function takeOut(c) {
    tv.struck = tv.struck.filter((x) => x.id !== c.id).concat({ id: c.id, y: c.y, t: c.t, by: c.by || '' }).slice(-STRUCK_MAX);
  }

  // One of the page's own questions, the keyboard at the answer that changes nothing.
  function ask(id, no) {
    const d = byId(id);
    if (d.open) return;
    d.showModal();
    byId(no).focus();
    coverChanged();
  }

  // Everything stands still: the picture, the clocks, and what the phones
  // can do about the film. (YouTube's player is paused by whatever lies over
  // it, see covered(); a trailer is paused here.)
  function pauseGame() {
    if (!underWay() || tv.paused) return;
    tv.paused = true;
    tv.playsOn = film.state === 'playing' || film.state === 'loading';
    byId('pm-paused').showModal();
    if (tv.playsOn && screen() === reel) reel.pause();
    coverChanged();
    sendViews();
  }

  function goOn() {
    if (!tv.paused) return;
    tv.paused = false;
    if (byId('pm-paused').open) byId('pm-paused').close();
    if (!underWay()) return;
    if (tv.playsOn && screen() === reel) {
      if (film.state === 'loading') waited(film.card);   // (the pause was no waiting for it)
      reel.play();
    }
    coverChanged();
    sendViews();
  }

  // The film just answered is not to count: its year is wrong, say. It is
  // asked about first, for films and tickets change hands, and is not shown
  // on this device again.
  function askStrike() {
    const m = tv.m;
    if (!canStrike()) return;
    tv.strikeFor = m.film;
    byId('pm-strikeask-title').textContent = t('strikeAsk', { title: m.cur.card.t });
    ask('pm-strikeask', 'pm-strike-no');
  }

  const canStrike = () => tv.m.phase === 'reveal' && tv.m.deck.length > 0;

  function tvStrike() {
    const c = tv.m.cur.card;
    G.strike(tv.m);
    takeOut(c);
    tv.armed = null;
    saveTv();
    afterChange();
  }

  // A team's line at the end of a game against the longest with the same
  // settings: kept when it is longer.
  function noteRecord() {
    const m = tv.m;
    if (!m.team || tv.record) return;
    const key = recordKey(m.settings);
    const was = tv.best[key];
    const n = m.team.line.length;
    tv.record = { n: was ? Math.max(was.n, n) : n, beaten: !!was && n > was.n, first: !was };
    if (was && n <= was.n) return;
    tv.best[key] = { n, at: Date.now(), names: G.playing(m).map((p) => p.name) };
    saveTv();
  }

  // Who has won how often this evening: a game that someone's line ended,
  // not one that was broken off. (A phone is known by its own number, a
  // player at the screen by their name.)
  const winKey = (p) => (p.kind === 'local' && !p.phone ? `at the screen: ${p.name.toLocaleLowerCase()}` : p.id);
  const winsNow = () => (Date.now() - tv.wins.at < EVENING_MS ? tv.wins.by : new Map());

  function noteWins() {
    const m = tv.m;
    const all = G.playing(m);
    if (m.team || all.length < 2 || !all.some((p) => p.line.length >= m.settings.goal)) return;
    const by = new Map(winsNow());
    for (const p of all) if (m.winners.includes(p.id)) by.set(winKey(p), (by.get(winKey(p)) || 0) + 1);
    tv.wins = { at: Date.now(), by };
    saveTv();
  }

  // The stars of one who has won, or nothing.
  function winsEl(p) {
    const n = winsNow().get(winKey(p));
    return n ? el('span', { class: 'pm-wins', role: 'img', 'aria-label': n === 1 ? t('wins1') : t('winsN', { n }), text: `★ ${n}` }) : null;
  }

  // The settings that a team's line depends on, as a name for the record.
  function recordKey(s) {
    return ['what', 'misses', 'tickets', 'pool', 'own', 'from', 'to', 'clip', 'placeSec'].map((k) => s[k]).join('|')
      + (s.what === 'films' && !s.horror ? '|no horror' : '');
  }

  // "End the game now?", asked by the page itself. The browser's own box
  // for a question (confirm) stops the page until it is answered, and
  // Safari in full screen never showed it: the screen went blank and stayed
  // so, the game still running under it.
  function askEnd() {
    ask('pm-ask', 'pm-ask-no');
  }

  function tvToLobby() {
    G.toLobby(tv.m);
    tv.note = '';
    afterChange();
    if (tv.host) tv.host.fresh();
  }

  // Who places the film at the big screen now, if anyone: a player who plays
  // there, or one with a phone when it is out of contact or when asked to.
  // When all place at once, those at the screen do it one after another.
  function herePid() {
    const m = tv.m;
    if (m.phase !== 'watch' || !m.cur) return null;
    const asked = tv.takeover && tv.takeover.film === m.film && toPlaceIt(tv.takeover.pid) ? tv.takeover.pid : null;
    if (m.cur.picks) return asked || G.atScreen(m);
    const p = G.player(m, m.cur.who);
    return p && toPlaceIt(p.id) && (p.kind === 'local' || !p.online || asked) ? p.id : null;
  }

  function placeHere() {
    return herePid() !== null;
  }

  function takeOver(pid) {
    tv.takeover = { film: tv.m.film, pid };
    afterChange();
  }

  function localDoubters() {
    return G.doubters(tv.m).filter((p) => p.kind === 'local');
  }

  /* ── The time to doubt, and to place ─────────────────────────────────── */

  // One clock, for whichever of the two there is. The time to doubt runs
  // from the moment the film is placed, and stands still while someone at
  // the screen is pointing. The time to place (a setting) begins with the
  // film and runs while its picture has stopped. Neither runs while
  // something of the page's lies over the picture, nor while a phone that is
  // waited for has lost its contact and may be on its way back.
  function syncClock() {
    const m = tv.m;
    const kind = m.phase === 'doubt' ? 'doubt' : m.phase === 'watch' && m.settings.placeSec ? 'place' : '';
    if (kind !== 'doubt' || (tv.armed && !localDoubters().some((p) => p.id === tv.armed))) tv.armed = null;
    if (!kind) {
      clearInterval(tv.clockTimer);
      tv.clockTimer = null;
      tv.clock = null;
      return;
    }
    if (tv.clock && tv.clock.kind === kind && tv.clock.film === m.film) return;
    const total = (kind === 'doubt' ? m.settings.doubtSec : m.settings.placeSec) * 1000;
    tv.clock = { kind, film: m.film, total, left: total, at: Date.now(), runs: false };
    clearInterval(tv.clockTimer);
    tv.clockTimer = setInterval(clockTick, 100);
  }

  function clockRuns() {
    const c = tv.clock;
    if (!c || test.holdClock || covered() || awayNow()) return false;
    return c.kind === 'doubt' ? !tv.armed : film.state === 'held' || film.state === 'ended';
  }

  // Whether someone the game waits for is away: a place held, or the phone
  // of the player on turn out of contact.
  function awayNow() {
    const m = tv.m;
    if (G.awaited(m).some((p) => tv.held.has(p.id))) return true;
    const p = m.phase === 'watch' && m.cur && !m.cur.picks ? G.player(m, m.cur.who) : null;
    return !!p && p.kind === 'phone' && (!p.online || tv.held.has(p.id));
  }

  // What has run since the clock was last looked at is taken off it.
  // Returns whether it runs now.
  function windClock() {
    const c = tv.clock;
    if (!c) return false;
    const now = Date.now();
    if (c.runs) c.left -= now - c.at;
    c.at = now;
    c.runs = clockRuns();
    return c.runs;
  }

  function clockTick() {
    const c = tv.clock;
    windClock();
    renderClock();
    if (c.left > 0) return;
    if (c.kind === 'doubt' ? G.reveal(tv.m) : G.timeUp(tv.m)) afterChange();
  }

  function renderClock() {
    const c = tv.clock;
    const box = byId('pm-clock');
    box.hidden = !c;
    if (!c) return;
    const name = t(c.kind === 'doubt' ? 'clockDoubt' : 'clockPlace');
    if (box.getAttribute('aria-label') !== name) box.setAttribute('aria-label', name);
    drawClock(box, c.left, c.total);
  }

  /* ── What is shown ───────────────────────────────────────────────────── */

  // A film's trailer plays in the page's own <video>; a music video plays in
  // YouTube's player, which the page asks for when the first one is shown.
  // Both are driven alike: load, play, pause, restart, stop, time, duration,
  // mute. YouTube's player is never covered: whatever the page lays over
  // the picture (the curtain) is shown only while that player is hidden,
  // and the answer and the buttons are then under the picture, not on it.

  const film = {
    id: null,             // the film whose trailer is on the video
    card: null,
    state: 'idle',        // idle | loading | playing | paused | held | ended | failed | offline | blocked
    fails: 0,             // trailers in a row that did not play
    late: false,          // it is on its way still
    slow: false,          // it keeps everyone waiting: another can be had at no cost
    begun: false,         // it has played: what it waits for is its next part
    at: 0,                // when it began to play
    again: false,         // the browser stopped it at once, and it has been asked to play once more
    from: 0,              // where it goes on when it is fetched again, in seconds
    timers: [],           // when it is late, and when it is slow
    curtainTimer: null,
    stallTimer: null,
    released: false,      // the answer is out: the rest of the trailer may play
    muted: false,
    volume: null,         // 0 to 100, once someone has chosen it: until then the player's own is left alone
  };

  // A trailer plays in one of two <video> elements that take turns: while
  // one plays, the other fetches the next film's trailer, which then starts
  // at once ("The next trailer"). The one on show has the id pm-video,
  // whichever of the two it is.
  function video() {
    return byId('pm-video');
  }

  function spare() {
    return byId('pm-video-next');
  }

  function turnOver() {
    const was = video();
    const now = spare();
    was.id = 'pm-video-next';
    now.id = 'pm-video';
  }

  function emptied(v) {
    try { v.pause(); } catch (e) { /* nothing playing */ }
    v.removeAttribute('src');
    try { v.load(); } catch (e) { /* nothing loaded */ }
  }

  const trailerOf = (card) => card.u || D.url(card);

  // Those of the two that have played aloud. (Safari lets a page play only
  // in a video that has been pressed for: see pressedFor.)
  const heard = new WeakSet();

  const reel = {
    told: false,          // it was the page that stopped it
    load(card) {
      const fetched = !!ahead.card && ahead.card.id === card.id;
      if (fetched) {
        turnOver();
        ahead.card = null;
        clearTimeout(ahead.timer);
        emptied(spare());
        if (video().readyState >= 3) ahead.crowded = 0;   // (there was room for two)
      }
      const v = video();
      v.muted = film.muted;
      reel.loud();
      v.preload = 'auto';
      if (!fetched) v.src = trailerOf(card);
      // one that is ready waits for the curtain to have closed on the last
      clearTimeout(film.curtainTimer);
      const wait = fetched && v.readyState >= 3 ? (test.curtainMs == null ? CURTAIN_MS : test.curtainMs) : 0;
      if (!wait) { reel.play(); return; }
      film.curtainTimer = setTimeout(() => { if (film.id === card.id && film.state === 'loading') reel.play(); }, wait);
    },
    play() {
      if (tv.paused) { tv.playsOn = true; return; }
      const v = video();
      reel.told = false;
      const p = v.play();
      if (p && p.catch) {
        p.catch((e) => {
          // (a film swapped meanwhile aborts)
          if (!e || e.name !== 'NotAllowedError' || v !== video()) return;
          // a browser that has not been pressed yet refuses sound; one that asks for a press for each video may let the other play
          if (heard.has(spare()) && !heard.has(v)) reel.other(); else setFilmState('blocked');
        });
      }
    },
    // The same trailer in the other of the two.
    other() {
      const src = video().getAttribute('src');
      letGo();
      turnOver();
      emptied(spare());
      const v = video();
      v.muted = film.muted;
      reel.loud();
      v.preload = 'auto';
      v.src = src;
      renderFilm();
      reel.play();
    },
    pause() {
      clearTimeout(film.curtainTimer);
      reel.told = true;
      video().pause();
    },
    restart() {
      try { video().currentTime = 0; } catch (e) { /* not loaded yet */ }
      reel.play();
    },
    stop() {
      clearTimeout(film.curtainTimer);
      emptied(video());
    },
    time() { return video().currentTime || 0; },
    duration() {
      const d = video().duration;
      return Number.isFinite(d) && d > 0 ? d : 0;
    },
    mute(on) { video().muted = on; },
    loud() { if (film.volume != null) video().volume = film.volume / 100; },
  };

  /* ── The next trailer ────────────────────────────────────────────────── */

  // The next film's trailer is fetched while this one is shown: first only
  // what it says of itself, so that one that is not there is passed over
  // before it is drawn, and in earnest as soon as the one on show has
  // enough at hand. One that takes too long goes to the bottom of the deck
  // and the film after it is tried, a few times: where all of them are slow
  // it is the connection that is. In the waiting room, and at the end of a
  // game, it is the first trailer of the next one that is fetched.
  // A music video is not: YouTube lets a page have one player only, which
  // says whether a video plays when it is shown.
  const ahead = {
    card: null,           // the film whose trailer the other <video> has
    timer: null,          // how long it may take
    aside: 0,             // slow ones put aside while this film is on show
    dead: 0,              // ones in a row that were not there
    at: 0,                // when it began to be fetched, or to be fetched in earnest
    crowded: 0,           // how often the one on show has stopped as the next was fetched, with none fetched in between
    crowdedAt: '',        // and the last film that did
    first: null,          // the film the next game begins with
    firstFor: '',         // and the settings it was chosen for
  };

  const offline = () => navigator.onLine === false;

  function fetchAhead(card, whole) {
    if (ahead.card && card && ahead.card.id === card.id) return;
    letGo();
    if (!card || card.v || test.noPreload || ahead.crowded >= CROWDED_MAX || ahead.crowdedAt === film.id || offline() || ahead.dead >= ASIDE_MAX) return;
    const v = spare();
    ahead.card = card;
    v.muted = true;
    v.preload = whole ? 'auto' : 'metadata';
    ahead.at = Date.now();
    v.src = trailerOf(card);
    minded();
  }

  // Some televisions' browsers have room for one video at a time: the one on
  // show is stopped, or fails, as the next is fetched. The next is then let
  // go, and the one on show goes on. (Once may have been something else;
  // when it happens again they are fetched one by one from then on.)
  function crowdedOut() {
    if (!ahead.card || reel.told || !film.begun || document.hidden || Date.now() - ahead.at > CROWDED_MS) return false;
    ahead.crowded++;
    ahead.crowdedAt = film.id;
    letGo();
    return true;
  }

  // Chrome now and then stops a video that has only just begun, where the
  // computer is slow and another was playing a moment before. It is asked to
  // play once more.
  function cutShort() {
    if (reel.told || film.again || Date.now() - film.at > CUT_MS) return false;
    film.again = true;
    return true;
  }

  function letGo() {
    clearTimeout(ahead.timer);
    ahead.card = null;
    if (spare().getAttribute('src')) emptied(spare());
  }

  function minded() {
    clearTimeout(ahead.timer);
    ahead.timer = setTimeout(slowAhead, test.aheadMs || AHEAD_MS);
  }

  function preload() {
    if (underWay()) fetchAhead(G.upNext(tv.m), false);
    feed();
  }

  // Whether the trailer on show has what it needs for a good while.
  function hasEnough() {
    if (film.state === 'loading') return false;
    if (screen() === tube || film.state !== 'playing') return true;
    const v = video();
    const to = Math.min(v.currentTime + AHEAD_S, film.released ? Infinity : limitOf(), (reel.duration() || Infinity) - 1);
    for (let i = 0; i < v.buffered.length; i++) if (v.buffered.start(i) <= v.currentTime + 1 && v.buffered.end(i) >= to) return true;
    return false;
  }

  function feed() {
    const v = spare();
    if (!ahead.card || v.preload === 'auto' || !hasEnough()) return;
    ahead.at = Date.now();
    v.preload = 'auto';
    minded();
  }

  // (A browser that does not fetch before it is to play, as on some
  // tablets, has nothing on its way: that is no fault of the film's.)
  function slowAhead() {
    const v = spare();
    const { card } = ahead;
    if (!card || v.readyState >= (v.preload === 'auto' ? 3 : 1) || v.networkState !== 2) return;
    if (film.state === 'loading' || ahead.aside >= ASIDE_MAX) return;   // it is the connection
    ahead.aside++;
    if (!underWay()) { ahead.first = null; fetchFirst(); } else if (G.later(tv.m, card.id)) preload();
  }

  function deadAhead() {
    const { card } = ahead;
    if (!card) return;
    letGo();
    if (offline()) return;
    ahead.dead++;
    if (!underWay()) { ahead.first = null; fetchFirst(); } else if (G.discard(tv.m, card.id)) preload();
  }

  // The film the next game begins with, chosen as soon as it can start (or
  // someone is about to play alone).
  function fetchFirst(alone) {
    const m = tv.m;
    const s = m.settings;
    const ready = (m.players.length > 0 || alone) && m.players.every((p) => p.name) && s.what === 'films' && !test.noPreload;
    if (!ready) { ahead.first = null; letGo(); return; }
    const now = [s.pool, s.own, s.from, s.to, s.horror, tv.struck.length, tv.own.films].join('|');
    if (!ahead.first || ahead.firstFor !== now) {
      const cards = gameCards().filter((c) => !c.v);
      ahead.first = cards[Math.floor(Math.random() * cards.length)] || null;
      ahead.firstFor = now;
    }
    fetchAhead(ahead.first, true);
  }

  // Safari lets a page play aloud only in a video that has been asked to
  // play, or to load, by a press: the first press on the page is for both
  // of them, so that the two can take turns.
  function pressedFor() {
    for (const v of [video(), spare()]) {
      if (!v.getAttribute('src')) { v.load(); continue; }
      if (v === video()) continue;                    // (it plays, or has its own button)
      const p = v.play();
      if (p && p.catch) p.catch(() => {});
      v.pause();
    }
  }

  const tube = {
    player: null,
    ready: null,          // a promise: YouTube's player is in the page and answers
    on: false,            // the player has been handed the video on show
    resume: false,        // paused because something of the page's lay over it: to play on when that is gone
    timer: null,
    blockTimer: null,

    // YouTube's player, made once. test.YT stands in for YouTube's own script.
    ensure() {
      if (tube.ready) return tube.ready;
      tube.ready = new Promise((done, fail) => {
        const make = (YT) => {
          tube.player = new YT.Player('pm-yt', {
            host: YT_HOST,
            width: '100%',
            height: '100%',
            playerVars: { playsinline: 1, rel: 0, iv_load_policy: 3, hl: lang, origin: location.origin },
            events: {
              onReady: () => done(),
              onStateChange: (e) => tube.told(e.data),
              onError: () => { if (tube.shows()) filmFailed(); },
              onAutoplayBlocked: () => { if (tube.shows() && film.state === 'loading') setFilmState('blocked'); },
            },
          });
        };
        if (test.YT) { make(test.YT); return; }
        if (window.YT && window.YT.Player) { make(window.YT); return; }
        const before = window.onYouTubeIframeAPIReady;
        window.onYouTubeIframeAPIReady = () => {
          if (typeof before === 'function') before();
          make(window.YT);
        };
        const s = document.createElement('script');
        s.src = YT_API;
        s.onerror = () => { tube.ready = null; s.remove(); fail(new Error('YouTube’s player did not load')); };
        document.head.append(s);
      });
      return tube.ready;
    },
    shows() { return !!(film.card && film.card.v); },
    told(state) {
      if (!tube.shows() || !tube.on) return;
      if (state === 1) {
        onPlaying();
        if (covered()) { tube.resume = true; tube.player.pauseVideo(); }
      }
      else if (state === 2) onPaused();
      else if (state === 3) onWaiting();
      else if (state === 0) onEnded();
    },
    load(card) {
      tube.on = false;
      tube.resume = false;
      tube.ensure().then(() => {
        if (film.id !== card.id) return;
        tube.on = true;
        renderFilm();         // the player is in sight before it is asked to play
        tube.mute(film.muted);
        tube.loud();
        tube.player.loadVideoById(card.v);
        clearInterval(tube.timer);
        tube.timer = setInterval(() => { if (tube.shows() && tube.on) onTime(); }, 250);
        clearTimeout(tube.blockTimer);
        tube.blockTimer = setTimeout(() => {
          // neither started nor refused aloud: a browser that wants a press first
          const st = tube.player.getPlayerState ? tube.player.getPlayerState() : null;
          if (film.id === card.id && film.state === 'loading' && (st === -1 || st === 5)) setFilmState('blocked');
        }, test.blockMs || BLOCK_MS);
      }, () => { if (film.id === card.id) filmFailed(); });
    },
    play() {
      if (!tube.on) return;
      // from under the curtain: the player comes back into sight first
      if (film.state === 'blocked' || film.state === 'held' || film.state === 'ended') { film.state = 'loading'; renderFilm(); }
      tube.start();
    },
    // (under something of the page's it waits until that is gone: coverChanged)
    start() { if (covered()) tube.resume = true; else tube.player.playVideo(); },
    pause() { if (tube.on) tube.player.pauseVideo(); },
    restart() {
      if (!tube.on) return;
      if (film.state !== 'playing' && film.state !== 'paused') { film.state = 'loading'; renderFilm(); }
      tube.player.seekTo(0, true);
      tube.start();
    },
    stop() {
      clearInterval(tube.timer);
      clearTimeout(tube.blockTimer);
      if (tube.on) { try { tube.player.stopVideo(); } catch (e) { /* nothing playing */ } }
      tube.on = false;
      tube.resume = false;
    },
    time() { return tube.on && tube.player.getCurrentTime ? tube.player.getCurrentTime() || 0 : 0; },
    duration() { return tube.on && tube.player.getDuration ? tube.player.getDuration() || 0 : 0; },
    mute(on) {
      if (!tube.player || !tube.player.mute) return;
      if (on) tube.player.mute(); else tube.player.unMute();
    },
    loud() { if (film.volume != null && tube.player && tube.player.setVolume) tube.player.setVolume(film.volume); },
  };

  // What plays the card on show.
  function screen() {
    return film.card && film.card.v ? tube : reel;
  }

  // Whether something of the page's lies over the picture: a dialog, or the
  // panel that lets a phone back in. YouTube's player is then paused and out
  // of sight, and plays on when it is gone. (A trailer plays on under them.)
  function covered() {
    return !!tv.rejoin || !!document.querySelector('dialog[open]');
  }

  function coverChanged() {
    if (role !== 'tv' || !tv.m) return;
    if (tube.shows() && tube.on) {
      if (covered()) {
        if (film.state === 'playing') { tube.resume = true; tube.player.pauseVideo(); }
      } else if (tube.resume) {
        tube.resume = false;
        renderFilm();
        tube.player.playVideo();
        return;
      }
    }
    renderFilm();
  }

  function setFilmState(s) {
    film.state = s;
    renderFilm();
  }

  // How far a video plays before the film is placed. A film's trailer is
  // stopped before its last seconds, where the date often is (one of the
  // players' own on YouTube too); a music video says no date at its end.
  function limitOf() {
    const clip = tv.m.settings.clip || Infinity;
    if (tv.m.settings.what === 'music') return clip;
    const d = screen().duration() || (film.card && film.card.d) || 0;
    return Math.min(clip, d > 0 ? Math.max(Math.min(d, 10), d - HOLD_BACK) : Infinity);
  }

  // Whether a page can set how loud a video is (on an iPhone or an iPad only
  // its own buttons do): tried on a video that is not shown.
  const canLoud = (() => {
    const v = document.createElement('video');
    try { v.volume = 0.5; } catch (e) { return false; }
    return v.volume === 0.5;
  })();

  // Louder or quieter, 0 to 100. That turns the sound on, and 0 turns it off.
  function setVolume(n) {
    film.volume = Math.max(0, Math.min(100, Math.round(n)));
    film.muted = film.volume === 0;
    screen().loud();
    screen().mute(film.muted);
    renderFilm();
  }

  // One step louder or quieter: by a key, or from the first phone in.
  function louder(by) {
    setVolume((film.muted ? 0 : film.volume == null ? 100 : film.volume) + by);
    saveTv();
  }

  function toggleMute() {
    if (film.muted && film.volume === 0) { setVolume(50); saveTv(); return; }
    film.muted = !film.muted;
    screen().mute(film.muted);
    renderFilm();
  }

  function tryPlay() {
    screen().play();
  }

  // From here on it is waited for: said to be late, and then to be slow.
  function waited(card) {
    film.timers.forEach(clearTimeout);
    film.late = false;
    film.slow = false;
    const after = (ms, what) => setTimeout(() => {
      if (film.id === card.id && film.state === 'loading') { film[what] = true; renderFilm(); }
    }, ms);
    const slow = test.slowMs || SLOW_MS;
    film.timers = [after(Math.min(LATE_MS, slow), 'late'), after(slow, 'slow')];
  }

  // It plays, or it is over with.
  function waitedFor() {
    film.timers.forEach(clearTimeout);
    clearTimeout(film.stallTimer);
    clearTimeout(tube.blockTimer);
    film.stallTimer = null;
  }

  function loadFilm(card) {
    const before = film.id != null ? screen() : null;
    film.id = card.id;
    film.card = card;
    if (before && before !== screen()) before.stop();
    waitedFor();
    film.released = false;
    film.begun = false;
    film.again = false;
    film.from = 0;
    film.state = 'loading';
    ahead.aside = 0;
    waited(card);
    remember(card.id);
    screen().load(card);
  }

  // The same film once more, from where it was: the internet is back, or
  // someone wants to try.
  function fetchAgain() {
    const { card } = film;
    if (!card) return;
    film.fails = 0;
    ahead.dead = 0;
    film.state = 'loading';
    waited(card);
    screen().load(card);
    renderFilm();
  }

  function stopFilm() {
    waitedFor();
    if (film.id != null) screen().stop();
    film.id = null;
    film.card = null;
    film.state = 'idle';
    // the next game starts behind a drawn curtain
    byId('pm-drapes').dataset.drawn = 'true';
    byId('pm-drapes').hidden = false;
  }

  // The trailer on show did not play: another film at no cost, a few times.
  // (With no internet it is no fault of the film's: it waits for it.)
  function filmFailed() {
    const m = tv.m;
    waitedFor();
    if (offline()) {
      film.from = screen().time() || film.from;
      setFilmState('offline');
      return;
    }
    film.fails++;
    if (m.phase === 'watch' && m.cur && !m.cur.locked && film.fails <= FAILS_MAX && G.skip(m)) {
      afterChange();
      return;
    }
    setFilmState('failed');
  }

  // Asked for at the screen: a trailer that is slow or did not play.
  function otherTrailer() {
    const m = tv.m;
    if (!(film.slow || film.state === 'failed')) return;
    film.fails = 0;
    if (G.skip(m)) afterChange();
  }

  // The device says that the internet is gone, or back. (A next trailer
  // that is there to be played is kept: it plays without the internet.)
  function lineChanged() {
    ahead.dead = 0;
    if (offline()) { if (spare().readyState < 3) letGo(); renderFilm(); return; }
    if (film.state === 'offline' || film.state === 'failed' || (film.state === 'loading' && film.slow)) fetchAgain();
    if (underWay()) preload(); else fetchFirst();
  }

  function syncFilm() {
    const m = tv.m;
    const card = m.cur && m.cur.card;
    if (!card || !underWay()) { stopFilm(); return; }
    if (film.id !== card.id) loadFilm(card);
    if (m.phase === 'reveal' && !film.released) {
      film.released = true;
      if (film.state === 'held') tryPlay();
    }
  }

  function togglePlay() {
    if (film.id == null) return;
    if (film.state === 'playing') screen().pause();
    else if (film.state === 'held' || film.state === 'ended') replay();
    else if (film.state === 'offline') fetchAgain();
    else if (film.state !== 'failed') tryPlay();
  }

  function replay() {
    if (film.id == null || film.state === 'failed' || film.state === 'offline') return;
    screen().restart();
  }

  // What either player tells of the video on show.
  function onPlaying() {
    waitedFor();
    film.fails = 0;
    film.slow = false;
    film.begun = true;
    film.at = Date.now();
    ahead.dead = 0;
    if (screen() === reel && !video().muted) heard.add(video());
    setFilmState('playing');
    preload();
  }

  function onPaused() {
    if (film.state === 'playing') setFilmState('paused');
  }

  function onEnded() {
    setFilmState('ended');
  }

  // It stands still for want of its next part. A moment of that is nothing
  // to speak of; after a while another film can be had, and should the rest
  // of it come it plays on.
  function onWaiting() {
    if (film.state !== 'playing' || film.stallTimer) return;
    film.stallTimer = setTimeout(() => {
      film.stallTimer = null;
      if (film.state !== 'playing') return;
      film.slow = true;
      setFilmState('loading');
    }, test.stallMs || STALL_MS);
  }

  function onTime() {
    if (!film.released && film.state === 'playing' && screen().time() >= limitOf()) {
      film.state = 'held';
      screen().pause();
      renderFilm();
    }
    feed();
    renderTime();
  }

  function wireFilm() {
    for (const v of [video(), spare()]) {
      const mine = () => v === video() && screen() === reel && film.id != null;
      let at = 0;
      // (Word of what a video did comes a little after it did it. What has
      // been undone since, as pressedFor does at once, is nothing to go by.)
      v.addEventListener('playing', () => { if (mine() && !v.paused) onPlaying(); });
      v.addEventListener('pause', () => {
        if (!mine() || v.ended || !v.paused) return;
        if (film.state === 'playing' && (crowdedOut() || cutShort())) reel.play(); else onPaused();
      });
      v.addEventListener('ended', () => { if (mine()) onEnded(); });
      v.addEventListener('waiting', () => { if (mine()) onWaiting(); });
      v.addEventListener('progress', () => { if (mine()) feed(); });
      v.addEventListener('timeupdate', () => {
        if (!mine()) return;
        if (v.currentTime !== at) { clearTimeout(film.stallTimer); film.stallTimer = null; }
        at = v.currentTime;
        onTime();
      });
      v.addEventListener('loadedmetadata', () => {
        if (v !== video()) { ahead.dead = 0; return; }
        if (film.from > 1) v.currentTime = film.from;
        film.from = 0;
      });
      v.addEventListener('error', () => {
        if (!v.getAttribute('src')) return;
        if (!mine()) { if (v === spare()) deadAhead(); return; }
        const where = v.currentTime || at;
        if (crowdedOut()) { film.from = where; fetchAgain(); } else filmFailed();
      });
    }
    window.addEventListener('online', lineChanged);
    window.addEventListener('offline', lineChanged);
    // (once: a press is what a browser wants before it lets a page be heard)
    const first = () => {
      if (unpressed()) return;   // (Escape is no press to a browser)
      window.removeEventListener('click', first, true);
      window.removeEventListener('keydown', first, true);
      pressedFor();
      if (tv.m.phase === 'lobby') { renderTv(); sendViews(); }
    };
    window.addEventListener('click', first, true);
    window.addEventListener('keydown', first, true);
    byId('pm-playbtn').addEventListener('click', () => togglePlay());
    byId('pm-againbtn').addEventListener('click', () => replay());
    byId('pm-mutebtn').addEventListener('click', () => toggleMute());
    byId('pm-vol').hidden = !canLoud;
    byId('pm-vol').addEventListener('input', (e) => setVolume(Number(e.target.value)));
    byId('pm-vol').addEventListener('change', () => saveTv());
    byId('pm-skipbtn').addEventListener('click', () => otherTrailer());
    byId('pm-curtain-other').addEventListener('click', () => otherTrailer());
    byId('pm-curtain-btn').addEventListener('click', () => {
      if (film.state === 'held' || film.state === 'ended') replay();
      else if (film.state === 'offline') fetchAgain();
      else tryPlay();
    });
  }

  function renderTime() {
    const d = screen().duration();
    const share = d ? Math.min(1, screen().time() / d) : 0;
    byId('pm-time-fill').style.width = (share * 100).toFixed(1) + '%';
    byId('pm-time').setAttribute('aria-valuenow', String(Math.round(share * 100)));
  }

  // (almost every trailer is an MP4 film, which a few browsers on Linux cannot play)
  const playsMp4 = () => video().canPlayType('video/mp4; codecs="avc1.42E01E, mp4a.40.2"') !== '';

  function renderFilm() {
    const m = tv.m;
    if (!m || m.phase === 'lobby' || m.phase === 'over') return;
    const s = film.state;
    const watching = m.phase === 'watch' || m.phase === 'doubt';
    const curtain = byId('pm-curtain');
    const text = byId('pm-curtain-text');
    const btn = byId('pm-curtain-btn');
    const other = byId('pm-curtain-other');
    let show = true;
    let label = '';
    let key = '';
    const yt = screen() === tube;
    let vars = null;
    if (s === 'loading') {
      // YouTube's player shows its own waiting, and nothing is laid over it
      if (yt && tube.on) show = false;
      else if (offline()) key = 'curtainNoNet';
      else if (film.slow) key = film.begun ? 'curtainStalled' : 'curtainSlow';
      else if (film.late || film.begun || !m.cur) key = 'curtainLoading';
      else if (m.cur.picks) key = 'allHead';
      else { key = 'phOther'; vars = { own: own((playerById(m.cur.who) || {}).name) }; }
    }
    else if (s === 'offline') { key = 'curtainNoNet'; label = t('tryAgain'); }
    else if (s === 'blocked') { key = 'curtainBlocked'; label = t('play'); }
    else if (s === 'failed') key = film.fails <= FAILS_MAX ? 'curtainNone' : yt || playsMp4() ? 'curtainOffline' : 'curtainFormat';
    else if ((s === 'held' || s === 'ended') && watching) { key = 'curtainHeld'; label = t('watchAgain'); }
    else show = false;
    curtain.hidden = !show;
    curtain.dataset.state = s;
    // YouTube's player is out of sight whenever the curtain is drawn, and
    // the curtain's two halves are not there at all while it is in sight
    const drapes = byId('pm-drapes');
    drapes.dataset.drawn = String(show);
    drapes.hidden = yt && !show;
    byId('pm-stage').dataset.kind = yt ? 'yt' : 'film';
    byId('pm-ytbox').hidden = !yt;
    byId('pm-ytbox').style.visibility = show || (yt && covered()) ? 'hidden' : '';
    video().hidden = yt;
    spare().hidden = true;
    text.textContent = key ? t(key, vars) : '';
    btn.hidden = !label;
    btn.textContent = label;
    const canSkip = m.phase === 'watch' && m.cur && !m.cur.locked && (film.slow || s === 'failed');
    other.hidden = !canSkip;
    byId('pm-skipbtn').hidden = !canSkip;
    byId('pm-playbtn').classList.toggle('is-playing', s === 'playing');
    byId('pm-mutebtn').setAttribute('aria-pressed', String(film.muted));
    const loud = String(film.muted ? 0 : film.volume == null ? 100 : film.volume);
    if (byId('pm-vol').value !== loud) byId('pm-vol').value = loud;
    byId('pm-stage').dataset.state = s;
    // the answer, over the picture
    const res = m.phase === 'reveal' && m.cur && m.cur.result;
    const ans = byId('pm-answer');
    ans.hidden = !res;
    if (res) {
      const c = m.cur.card;
      byId('pm-answer-year').textContent = String(c.y);
      byId('pm-answer-title').textContent = c.t || '';
      const sub = c.by || (lang === 'sv' && c.sv && c.sv !== c.t ? c.sv : '');
      byId('pm-answer-sv').textContent = sub;
      byId('pm-answer-sv').hidden = !sub;
    }
    pictureChanged();
  }

  /* ── The big screen, drawn ───────────────────────────────────────────── */

  function playerById(id) {
    return G.player(tv.m, id);
  }

  // How far a game has come.
  function statusOf(m) {
    const s = m.settings;
    if (m.team) return t('statusTeam', { r: m.round, left: missesText(s.misses - m.team.misses) });
    const full = s.way === 'turns' && G.playing(m).length > 1 && G.playing(m).find((p) => p.line.length >= s.goal);
    return full ? t('statusFull', { name: full.name, goal: s.goal }) : t('statusTurn', { r: m.round, goal: s.goal });
  }

  // The sign says how far the game has come, or that its phones cannot reach it.
  function renderStatus() {
    const m = tv.m;
    const cut = underWay() && !!tv.relay && tv.relay.state === 'lost' && Date.now() - tv.cutAt >= CUT_SAY_MS
      && m.players.some((p) => p.kind === 'phone' && p.online);
    const box = byId('pm-status');
    const text = !underWay() ? '' : cut ? t('noContact') : statusOf(m);
    if (box.textContent !== text) box.textContent = text;
    box.dataset.kind = cut ? 'bad' : '';
  }

  function renderTv() {
    const m = tv.m;
    if (wordsOf !== music()) applyWords();
    const lobby = m.phase === 'lobby';
    const over = m.phase === 'over';
    // (a question about a game that is over, or about a film no longer shown, has nothing to be about)
    if ((lobby || over) && byId('pm-ask').open) byId('pm-ask').close();
    if (byId('pm-strikeask').open && !(canStrike() && tv.strikeFor === m.film)) byId('pm-strikeask').close();
    if (byId('pm-skipask').open && !(canSkip() && tv.skipFor === m.film)) byId('pm-skipask').close();
    if (byId('pm-outask').open && ((lobby || over) || !G.player(m, tv.outFor))) byId('pm-outask').close();
    if (lobby || over) goOn();
    byId('pm-lobby').hidden = !lobby;
    byId('pm-game').hidden = lobby || over;
    byId('pm-over').hidden = !over;
    byId('pm-letin').hidden = lobby || over;
    byId('pm-endbtn').hidden = lobby || over;
    byId('pm-pausebtn').hidden = lobby || over;
    byId('pm-rejoin').hidden = !tv.rejoin;
    if (tv.rejoin) renderIn();
    renderStatus();
    // the marquee's bulbs run fast for a film placed right, and go red for one placed wrong
    const res = !lobby && !over && m.phase === 'reveal' && m.cur && m.cur.result;
    byId('pm-tv').dataset.mood = over ? 'over' : res ? (rightOne(res) ? 'right' : 'wrong') : '';
    if (!over) byId('pm-confetti').textContent = '';
    if (lobby) renderLobby();
    else if (over) renderOver();
    else {
      renderScores();
      renderTurn();
    }
    renderFilm();
    if (!underWay()) fetchFirst();
  }

  // Whether someone put the film in the right place.
  const rightOne = (res) => (res.got ? res.got.length > 0 : res.right);

  function settingsLine(s) {
    const team = s.way === 'team';
    const parts = [
      !team ? t('sumGoal', { goal: s.goal }) : s.misses === 1 ? t('sumMiss1') : t('sumMissN', { n: s.misses }),
      !s.tickets ? t('sumNoTickets') : t((team ? 'sumShare' : 'sumTicket') + (s.tickets === 1 ? '1' : team ? 'N' : 's'), { n: s.tickets }),
    ];
    const pool = t(s.pool === 'all' ? 'poolAll' : 'poolKnown');
    const films = s.own === 'only' ? t('sumOwn') : usesOwn(s) ? t('sumOwnToo', { pool }) : pool;
    const years = s.from && s.to ? t('fromTo', { a: s.from, b: s.to }) : s.from ? t('fromOn', { y: s.from }) : s.to ? t('upTo', { y: s.to }) : '';
    parts.push(films + (years ? ', ' + years : ''));
    if (s.placeSec) parts.push(t('sumPlace', { n: s.placeSec }));
    return parts.join(' · ');
  }

  const usesOwn = (s) => s.own !== 'no' && ownList(s.what).cards.length > 0;

  const WHAT_NAMES = () => [['films', t('whatFilms')], ['music', t('whatMusic')]];
  const WAY_NAMES = () => G.WAYS.map((w) => [w, t(PLAY_KEYS[w])]);

  function renderLobby() {
    const m = tv.m;
    const s = m.settings;
    byId('pm-yt-terms').hidden = !(music() || usesOwn(s));
    const list = byId('pm-plist');
    list.textContent = '';
    for (const p of m.players) {
      const kind = p.kind === 'local' ? t('atScreen') : t('onPhone');
      list.append(el('li', { class: 'pm-player' + (p.name ? '' : ' pm-unnamed'), 'data-pid': p.id },
        dot(p.color),
        el('span', { class: 'pm-player-name', text: p.name || t('noName') }),
        winsEl(p),
        el('span', { class: 'pm-player-kind' }, kindIcon(p.kind === 'local'), el('span', { text: kind })),
        el('button', {
          type: 'button', class: 'pm-x', 'aria-label': t('remove', { name: p.name || '…' }), title: t('remove', { name: p.name || '…' }),
          onclick: () => removePlayer(p.id),
        }, '✕')));
    }
    many(list, m.players.length, 5, 7);
    many(byId('pm-lobby'), m.players.length, 7);
    byId('pm-count').textContent = m.players.length ? `${m.players.length}` : '';
    byId('pm-empty').hidden = m.players.length > 0;
    byId('pm-addform').hidden = m.players.length >= G.MAX_PLAYERS;
    // what is shown and how it is played, chosen here; the rest in Settings
    segment(byId('pm-pick-what'), 'pm-lobby-what', WHAT_NAMES(), s.what, false);
    segment(byId('pm-pick-way'), 'pm-lobby-way', WAY_NAMES(), s.way, false);
    const best = s.way === 'team' && tv.best[recordKey(s)];
    byId('pm-wayhint').textContent = t(PLAY_KEYS[s.way] + 'Hint') + (best ? ' ' + t('bestLine', { films: filmsText(best.n) }) : '');
    byId('pm-setsum').textContent = settingsLine(s);
    byId('pm-setabout').textContent = m.players.length ? aboutText(G.about(s, m.players.length)) : '';
    howEnds(s.way, s.goal, s.misses);
    const ready = m.players.length > 0 && m.players.every((p) => p.name);
    byId('pm-start').disabled = !ready;
    const note = tv.note || (!m.players.length ? '' : !ready ? t('waitNames')
      : unpressed() && m.players.some((p) => p.kind === 'phone') ? t('pressFirst') : '');
    byId('pm-note').textContent = note;
    byId('pm-join').hidden = !(tv.host || tv.relay);
    byId('pm-lobby').classList.toggle('is-nophones', byId('pm-join').hidden);
    renderCam();
    fitHow();
  }

  // The stage and the scoreboard are measured by their boxes' own sizes. A
  // browser from before 2023 (a television's own, often) has no units for
  // those, cqw and cqh: it is told them here, in pixels. (A frame later: told
  // at once, a window made smaller, whose scroll bar comes and goes with
  // them, is a fault to the browser.)
  function tellSizes() {
    if (CSS.supports('width', '1cqw')) return;
    const seen = new ResizeObserver((boxes) => requestAnimationFrame(() => {
      for (const { target, contentRect } of boxes) {
        target.style.setProperty('--pm-w', contentRect.width + 'px');
        target.style.setProperty('--pm-h', contentRect.height + 'px');
      }
    }));
    for (const box of [byId('pm-stagebox'), byId('pm-side')]) seen.observe(box);
  }

  // The three pictures of how to play cost the waiting room nothing: they
  // are there when it takes no more scrolling with them than without.
  function fitHow() {
    const lobby = byId('pm-lobby');
    const how = lobby.querySelector('.pm-join-how');
    if (lobby.hidden) return;
    const over = () => Math.max(0, lobby.scrollHeight - lobby.clientHeight);
    how.hidden = true;
    const without = over();
    how.hidden = false;
    if (over() > without) how.hidden = true;
  }

  // (asked again whenever the room or one of its cards has another size: the
  // window's, the camera's picture, the words of another language)
  let howAsked = false;
  function watchHow() {
    if (typeof ResizeObserver === 'undefined') { window.addEventListener('resize', () => fitHow()); return; }
    const seen = new ResizeObserver(() => {
      if (howAsked) return;
      howAsked = true;
      requestAnimationFrame(() => { howAsked = false; fitHow(); });
    });
    for (const id of ['pm-lobby', 'pm-join']) seen.observe(byId(id));
  }

  // A setting chosen: it holds at once. Films or songs changes the page's
  // words and look too, on the phones as well.
  function choose(change) {
    if (!G.setSettings(tv.m, change)) return;
    tv.note = '';
    saveTv();
    renderTv();
    sendViews();
  }

  function removePlayer(id) {
    const link = tv.links.get(id);
    if (link) {
      tv.links.delete(id);
      link.pid = null;
      link.send({ t: 'bye', why: 'removed' });
      setTimeout(() => link.close('removed'), 300);
    }
    unhold(id);
    G.remove(tv.m, id);
    afterChange();
  }

  function addLocal(name) {
    const n = G.cleanName(name);
    if (!n) return false;
    const r = G.join(tv.m, { id: 'L' + randomId(), name: n, kind: 'local' });
    if (!r.ok) return false;
    tv.note = '';
    afterChange();
    return true;
  }

  // The players, a stub for each; before them a team's own, with its films,
  // its misses and its tickets.
  function renderScores() {
    const m = tv.m;
    const { goal, tickets, misses } = m.settings;
    const list = byId('pm-score');
    list.textContent = '';
    // (how high they are together, for the style sheet: a team's own can be two rows, the others in it are lower)
    list.style.setProperty('--pm-rows', String(m.team ? 2 + m.order.length * 0.85 : m.order.length));
    many(list, m.order.length + (m.team ? 1 : 0), 8);
    const purse = (n) => (tickets ? el('span', { class: 'pm-score-tickets', 'aria-label': ticketsText(n) }, ticketIcon(), el('span', { text: String(n) })) : null);
    if (m.team) {
      const left = misses - m.team.misses;
      list.append(el('li', { class: 'pm-score-row pm-score-team' },
        el('span', { class: 'pm-score-name', text: t(alone() ? 'yourLine' : 'teamLine') }),
        el('span', { class: 'pm-score-misses', role: 'img', 'aria-label': missesText(left) },
          Array.from({ length: misses }, (_, i) => el('span', { class: i < m.team.misses ? 'is-missed' : '', text: '✕' }))),
        el('span', { class: 'pm-score-count', 'aria-label': filmsText(m.team.line.length) }, el('b', { text: String(m.team.line.length) })),
        purse(m.team.tickets)));
    }
    const watch = m.phase === 'watch' && !!m.cur;
    for (const id of m.order) {
      const p = playerById(id);
      if (!p) continue;
      const h = m.cur && m.cur.picks ? G.hand(m, id) : null;
      const on = m.cur && (m.cur.picks ? herePid() === id || !!(h && h.result && h.result.right) : m.cur.who === id);
      const li = el('li', {
        class: 'pm-score-row' + (on ? ' is-on' : '') + (p.online ? '' : ' pm-off') + (!m.team && p.line.length >= goal ? ' is-full' : ''),
        'data-pid': id, 'aria-current': on && !(h && h.result) ? 'true' : null, title: p.online ? null : `${p.name}: ${t('offline')}`,
      },
      dot(p.color),
      el('span', { class: 'pm-score-name', text: p.name }),
      p.online ? null : awayIcon(),
      watch && h && h.locked ? el('span', { class: 'pm-score-tick', role: 'img', 'aria-label': t('phPlaced'), text: '✓' }) : null);
      if (m.team) {
        const { placed, missed } = p.stats;
        li.append(el('span', { class: 'pm-score-fig', role: 'img', 'aria-label': t('teamFigures', { right: placed, wrong: missed }) },
          el('span', { class: 'is-good', text: `✓ ${placed}` }), el('span', { class: 'is-bad', text: `✕ ${missed}` })));
      } else {
        li.append(el('span', { class: 'pm-score-count', 'aria-label': filmsText(p.line.length) },
          el('b', { text: String(p.line.length) }), el('span', { text: '/' + goal })));
        const n = purse(p.tickets);
        if (n) li.append(n);
      }
      list.append(li);
    }
    for (const id of tv.reacts.keys()) drawReact(id);
  }

  // Under the picture: the line the film is placed in, and what can be done
  // there. When all place at once there is a line only while someone places
  // at the screen; else those who have not placed yet are named, and with
  // the answer comes what each of them did.
  function renderTurn() {
    const m = tv.m;
    const c = m.cur;
    if (!c) return;
    const s = m.settings;
    const all = !!c.picks;
    const here = herePid();
    const p = playerById(all ? here : c.who);
    const hand = p && G.hand(m, p.id);
    const watch = m.phase === 'watch';
    const doubt = m.phase === 'doubt';
    const armed = doubt && tv.armed ? playerById(tv.armed) : null;
    const res = m.phase === 'reveal' ? c.result : null;
    // whose line it is, and the words beside it
    const head = byId('pm-turn-head');
    head.textContent = '';
    if (p) head.append(dot(p.color), el('span', { text: t(alone() ? 'yourLine' : m.team && m.order.length > 1 ? 'teamHead' : 'lineOf', { own: own(p.name) }) }));
    else head.append(el('span', { text: res ? t(...everyoneText(res, c.picks)) : t('allHead') }));
    let lead = '';
    if (watch) {
      lead = here ? t(p.kind === 'local' || p.online ? 'leadPlaceHere' : 'leadOffline', { name: p.name })
        : all ? t('allLead') : t('leadPhone', { name: p.name });
    } else if (doubt) {
      lead = armed ? t('leadDoubtArmed', { name: armed.name }) : t('leadDoubt');
    } else if (res) {
      lead = answerText(m, res).join(' ');
    }
    const leadEl = byId('pm-turn-lead');
    if (leadEl.textContent !== lead) leadEl.textContent = lead;
    const box = byId('pm-turn');
    box.dataset.phase = m.phase;
    box.dataset.right = res ? String(rightOne(res)) : '';
    box.dataset.way = s.way;
    // the line, or everyone
    byId('pm-line').hidden = !p;
    byId('pm-everyone').hidden = !!p;
    if (p) {
      const v = G.view(m, all ? p.id : null);
      const free = armed ? G.freeSlots(m) : [];
      drawLine(byId('pm-line'), v, {
        names: namesOf(v),
        can: (i) => (here ? true : free.includes(i)),
        press: (i) => {
          const who = herePid();
          if (who) { if (G.pick(m, who, i)) afterChange(); } else if (tv.armed) {
            const by = tv.armed;
            tv.armed = null;
            G.doubt(m, by, i);
            afterChange();
          }
        },
      });
    } else renderEveryone();
    // what can be pressed under it
    byId('pm-takeover').hidden = !(watch && !all && !here && p && p.kind === 'phone');
    byId('pm-skipfilm').hidden = !canSkip();
    byId('pm-strike').hidden = !canStrike();
    const year = byId('pm-year');
    const yearFor = `${m.film} ${here || ''}`;
    if (tv.yearFor !== yearFor) {
      tv.yearFor = yearFor;
      year.value = hand && hand.year ? String(hand.year) : '';
    }
    const buys = !!here && s.tickets > 0;
    const purse = p && G.purseOf(m, p.id);
    byId('pm-yearbox').hidden = !buys;
    const half = byId('pm-halve');
    half.hidden = !(buys && G.mayHalve(m, here));
    half.disabled = !(purse && purse.tickets > 0);
    const swap = byId('pm-swap');
    swap.hidden = !buys || all;
    swap.disabled = !(purse && purse.tickets > 0 && m.deck.length > 0);
    swap.textContent = t('swap');
    const lock = byId('pm-lock');
    lock.hidden = !here;
    lock.disabled = !hand || hand.slot == null;
    // those at the screen who may doubt
    const locals = byId('pm-doubt-locals');
    locals.textContent = '';
    for (const q of localDoubters()) {
      locals.append(el('button', {
        type: 'button', class: 'pm-btn pm-doubtbtn', 'data-pid': q.id, 'aria-pressed': String(tv.armed === q.id), style: `--c:${q.color}`,
        onclick: () => { tv.armed = tv.armed === q.id ? null : q.id; afterChange(); },
      }, dot(q.color), el('span', { text: t('doubtLocal', { name: q.name }) })));
    }
    locals.hidden = !locals.childElementCount;
    many(locals, locals.childElementCount, 5);
    // (when all place at once the answer need not wait for everyone)
    const reveal = byId('pm-reveal');
    reveal.hidden = !(doubt || (watch && G.placed(m).length));
    reveal.classList.toggle('pm-go', !here);
    byId('pm-next').hidden = m.phase !== 'reveal';
    renderClock();
  }

  // When all have placed: how many were right. (The arguments of t().)
  function everyoneText(res, picks) {
    const judged = picks.filter((h) => h.result).length;
    const n = res.got.length;
    if (picks.length === 1) return [n ? 'leadRight' : 'leadWrong'];
    if (!n) return ['allNone'];
    if (n === judged && n > 1) return ['allEvery'];
    return n === 1 ? ['allOne', { name: (playerById(res.got[0]) || {}).name || '…' }] : ['allSome', { n, all: judged }];
  }

  // What the answer means, in sentences.
  function answerText(m, res) {
    const c = m.cur;
    const nameOf = (id) => (playerById(id) || {}).name || '…';
    if (c.picks) {
      const named = c.picks.filter((h) => h.result && h.result.ticket).map((h) => nameOf(h.pid));
      return named.length ? [t('leadExact', { name: listText(named) })] : [];
    }
    const out = [];
    if (res.late) out.push(t('leadLate'));
    if (res.right) out.push(t('leadRight'));
    else if (res.taker) out.push(t('leadTaken', { taker: nameOf(res.taker) }));
    else if (m.team) out.push(t('teamWrong', { left: missesText(m.settings.misses - m.team.misses) }));
    else if (!res.late) out.push(t('leadWrong'));
    if (res.ticket) out.push(t('leadExact', { name: nameOf(c.who) }));
    return out;
  }

  // When all place at once: who has not placed yet (a press places it for
  // them here), or, with the answer, what each of them did: the film with
  // the years on either side of the place they chose.
  function renderEveryone() {
    const m = tv.m;
    const c = m.cur;
    const box = byId('pm-everyone');
    box.textContent = '';
    box.dataset.n = String(c.picks.length);
    if (m.phase === 'watch') {
      const waiting = c.picks.filter((h) => !h.locked).map((h) => playerById(h.pid)).filter(Boolean);
      if (!waiting.length) return;
      box.append(el('span', { class: 'pm-every-label', text: t('allWait') }));
      for (const q of waiting) {
        box.append(el('button', {
          type: 'button', class: 'pm-btn pm-every-wait' + (q.online ? '' : ' pm-off'), 'data-pid': q.id,
          'aria-label': t('allPlaceFor', { name: q.name }), onclick: () => takeOver(q.id),
        }, dot(q.color), el('span', { text: q.name })));
      }
      return;
    }
    for (const h of c.picks) {
      const q = playerById(h.pid);
      if (!q) continue;
      const r = h.result;
      const cell = el('span', { class: 'pm-every' + (r && r.right ? ' is-right' : r ? ' is-wrong' : ' pm-off'), 'data-pid': q.id },
        el('span', { class: 'pm-every-who' }, dot(q.color), el('span', { class: 'pm-every-name', text: q.name }),
          r && r.ticket ? el('span', { class: 'pm-every-ticket', role: 'img', 'aria-label': t('gotTicket') }, ticketIcon()) : null));
      if (!r) cell.append(el('span', { class: 'pm-every-none', text: t('offline') }));
      else if (r.late) cell.append(el('span', { class: 'pm-every-none', text: t('noPlace') }));
      else {
        const line = q.line.filter((x) => x !== c.card);
        const beside = (x) => (x ? el('span', { class: 'pm-every-year', text: String(x.y) }) : null);
        cell.append(el('span', { class: 'pm-every-place' }, beside(line[h.slot - 1]),
          el('span', { class: 'pm-every-film', text: `${r.right ? '✓' : '✕'} ${c.card.y}` }), beside(line[h.slot])));
      }
      box.append(cell);
    }
  }

  function renderOver() {
    const m = tv.m;
    const all = G.playing(m);
    const names = m.winners.map((id) => (playerById(id) || {}).name || '…');
    const best = m.team ? m.team.line.length : Math.max(0, ...all.map((p) => p.line.length));
    byId('pm-over-head').textContent = m.team || all.length === 1 ? lineText(best)
      : names.length === 1 ? t('overWin', { name: names[0] }) : t('overShared', { names: listText(names) });
    const { record } = tv;
    const said = !record || record.first ? '' : record.beaten ? t('overBest') : t('overBestIs', { films: filmsText(record.n) });
    byId('pm-over-lead').textContent = [m.shown === 1 ? t('overLead1') : t('overLead', { shown: m.shown }), said].filter(Boolean).join(' ');
    // the lines, or what was shown
    segment(byId('pm-over-pick'), 'pm-over', [['lines', t('overLines')], ['shown', t('overShown')]], tv.overShows, false);
    const lines = tv.overShows === 'lines';
    byId('pm-over-list').hidden = !lines;
    byId('pm-shown').hidden = lines;
    if (lines) renderLines(all); else renderShown();
    confetti(all.filter((p) => m.team || m.winners.includes(p.id)).map((p) => p.color));
  }

  function renderLines(all) {
    const m = tv.m;
    const list = byId('pm-over-list');
    list.textContent = '';
    const lineEl = (line) => {
      const box = el('span', { class: 'pm-over-line' });
      for (const c of line) box.append(cardEl(c));
      return box;
    };
    if (m.team) {
      list.append(el('li', { class: 'pm-over-row pm-over-team' },
        el('span', { class: 'pm-over-who' }, el('span', { class: 'pm-over-name', text: t(alone() ? 'yourLine' : 'teamLine') }),
          el('span', { class: 'pm-over-count', text: filmsText(m.team.line.length) })),
        lineEl(m.team.line)));
    }
    for (const p of all.slice().sort((a, b) => b.line.length - a.line.length)) {
      const wins = winsEl(p);
      const cls = 'pm-over-row' + (m.winners.includes(p.id) ? (wins ? ' is-winner' : ' is-winner is-first') : '') + (m.team ? ' is-short' : '');
      list.append(el('li', { class: cls, 'data-pid': p.id },
        el('span', { class: 'pm-over-who' }, dot(p.color), el('span', { class: 'pm-over-name', text: p.name }), wins,
          m.team ? null : el('span', { class: 'pm-over-count', text: filmsText(p.line.length) }),
          el('span', { class: 'pm-over-fig', text: figures(p.stats) })),
        m.team ? null : lineEl(p.line)));
    }
    for (const id of tv.reacts.keys()) drawReact(id);
  }

  // Every film of the game in the order it was shown, with the page its
  // trailer or video is on, for whoever wants to see all of it.
  function renderShown() {
    const m = tv.m;
    const list = byId('pm-shown-list');
    list.textContent = '';
    for (const e of m.log) {
      const c = e.card;
      const page = pageOf(c);
      const got = e.got.map(playerById).filter(Boolean);
      const title = c.t || '…';
      list.append(el('li', { class: 'pm-shown-row' },
        el('span', { class: 'pm-shown-year', text: String(c.y) }),
        el('span', { class: 'pm-shown-title' },
          page ? el('a', { href: page.url, target: '_blank', rel: 'noopener', 'aria-label': t('shownPage', { title, place: page.place }), text: title }) : el('span', { text: title }),
          c.by ? el('span', { class: 'pm-shown-by', text: c.by }) : null),
        el('span', { class: 'pm-shown-got' + (got.length ? '' : ' is-none') },
          got.length ? got.map((p) => el('span', { class: 'pm-shown-who' }, dot(p.color), el('span', { text: p.name }))) : t(e.away ? 'shownAway' : 'shownNo'))));
    }
  }

  // (by its id: y is YouTube's, c is on Commons, i at the Archive)
  function pageOf(c) {
    const id = String(c.id);
    const url = id[0] === 'y' ? MU.page({ v: id.slice(1) }) : D.page(c);
    return url ? { url, place: id[0] === 'y' ? 'YouTube' : id[0] === 'c' ? 'Wikimedia Commons' : 'archive.org' } : null;
  }

  // The same as a text, a film on each line.
  function shownText() {
    const nameOf = (id) => (playerById(id) || {}).name;
    return tv.m.log.map((e) => {
      const got = e.got.map(nameOf).filter(Boolean);
      return `${filmText(e.card)} (${got.length ? got.join(', ') : t(e.away ? 'shownAway' : 'shownNo')})`;
    }).join('\n');
  }

  const filmText = (c) => `${c.y} ${c.by ? c.by + ': ' : ''}${c.t}`;

  async function copyInto(note, text) {
    const ok = await copyText(text);
    note.textContent = t(ok ? 'listCopied' : 'listNotCopied');
  }

  // Paper falling over the end of a game, in the winners' colours and gold:
  // thrown once for each end, and not at all for someone who has asked their
  // device for less movement (the style sheet sees to that).
  function confetti(colors) {
    const box = byId('pm-confetti');
    if (box.childElementCount) return;
    const paints = colors.concat(['#f2c14e', '#fff3d0']);
    for (let i = 0; i < 44; i++) {
      const r = Math.random;
      box.append(el('i', {
        style: `--x:${(r() * 100).toFixed(1)}%;--w:${(0.45 + r() * 0.5).toFixed(2)}em;--fall:${(3.2 + r() * 3).toFixed(2)}s;`
          + `--wait:${(r() * 2.4).toFixed(2)}s;--turn:${Math.round(r() * 720 - 360)}deg;--sway:${(r() * 6 - 3).toFixed(1)}em;--c:${paints[i % paints.length]}`,
      }));
    }
  }

  /* ── The players, during the game ────────────────────────────────────── */

  // Who is in it, a row for each: one whose phone is out of contact can go
  // on at the screen, and anyone can be taken out.
  let inShown = '';
  function renderIn() {
    const m = tv.m;
    const all = G.playing(m);
    const now = JSON.stringify([lang, all.map((p) => [p.id, p.name, p.color, p.kind, p.online])]);
    if (now === inShown) return;
    inShown = now;
    const list = byId('pm-inlist');
    list.textContent = '';
    for (const p of all) {
      const local = p.kind === 'local';
      list.append(el('li', { class: p.online ? '' : 'is-away', 'data-pid': p.id },
        dot(p.color), el('span', { class: 'pm-in-name', text: p.name }),
        el('span', { class: 'pm-in-kind', text: t(local ? 'atScreen' : p.online ? 'onPhone' : 'offline') }),
        p.online ? null : el('button', { type: 'button', class: 'pm-linkbtn pm-in-here', text: t('playsHere'), onclick: () => { if (G.setKind(m, p.id, 'local')) afterChange(); } }),
        el('button', { type: 'button', class: 'pm-x', 'aria-label': t('takeOut', { name: p.name }), title: t('takeOut', { name: p.name }), onclick: () => askOut(p.id) }, '✕')));
    }
  }

  // In the middle of a game a player taken out takes their films along: asked about first.
  function askOut(pid) {
    const p = playerById(pid);
    if (!p) return;
    if (test.noAsk) { removePlayer(pid); return; }
    tv.outFor = pid;
    byId('pm-outask-title').textContent = t('outAsk', { name: p.name });
    ask('pm-outask', 'pm-out-no');
  }

  // A phone that comes back, or someone new: with a phone by the code, or
  // at the screen by their name.
  function openRejoin() {
    const m = tv.m;
    const byCode = !!(tv.host || tv.relay);
    const full = m.players.length >= G.MAX_PLAYERS;
    tv.rejoin = true;
    byId('pm-rejoin').hidden = false;
    byId('pm-rejoin-text').hidden = !byCode;
    byId('pm-rejoin-row').hidden = !byCode;
    byId('pm-rejoin-new').setAttribute('data-t', m.team ? 'rejoinNewTeam' : 'rejoinNew');
    byId('pm-rejoin-new').textContent = t(m.team ? 'rejoinNewTeam' : 'rejoinNew');
    byId('pm-rejoin-new').hidden = full;
    byId('pm-lateform').hidden = full;
    byId('pm-lateplayer').value = '';
    inShown = '';
    renderIn();
    showWay();
    // (by the room's code: the code and its letters, with no camera)
    if (tv.way !== 'room' && tv.host) {
      byId('pm-cam-slot2').append(byId('pm-cam'));
      tv.host.fresh();
      renderCam();
    }
    coverChanged();
  }

  function closeRejoin() {
    if (!tv.rejoin) return;
    tv.rejoin = false;
    byId('pm-rejoin').hidden = true;
    tv.camHome.append(byId('pm-cam'));
    coverChanged();
  }

  /* ── Buttons and keys ────────────────────────────────────────────────── */

  function wireTv() {
    byId('pm-camon').addEventListener('click', () => camStart());
    byId('pm-start').addEventListener('click', meant(tvStart));
    watchHow();
    tellSizes();
    byId('pm-alone').addEventListener('click', () => playAlone());
    for (const sign of ['pointerenter', 'focus']) byId('pm-alone').addEventListener(sign, () => fetchFirst(true));
    byId('pm-setbtn').addEventListener('click', () => openSettings());
    byId('pm-setbtn2').addEventListener('click', () => openSettings());
    byId('pm-helpbtn').addEventListener('click', () => openHelp());
    byId('pm-letin').addEventListener('click', () => (tv.rejoin ? closeRejoin() : openRejoin()));
    byId('pm-rejoin-close').addEventListener('click', () => closeRejoin());
    byId('pm-waybtn').addEventListener('click', () => otherWay());
    byId('pm-codeform').addEventListener('submit', (e) => {
      e.preventDefault();
      joinTyped(byId('pm-code'), byId('pm-codenote'));
    });
    byId('pm-endbtn').addEventListener('click', () => { if (test.noAsk) tvEnd(); else askEnd(); });
    byId('pm-ask-yes').addEventListener('click', () => { byId('pm-ask').close(); tvEnd(); });
    byId('pm-pausebtn').addEventListener('click', () => pauseGame());
    // (however it is closed, the game goes on; a dialog that is only laid on top again after going full screen is open)
    byId('pm-paused').addEventListener('close', () => { if (!byId('pm-paused').open) goOn(); });
    byId('pm-out-yes').addEventListener('click', () => { byId('pm-outask').close(); removePlayer(tv.outFor); });
    byId('pm-skipfilm').addEventListener('click', () => { if (test.noAsk) tvSkip(); else askSkip(); });
    byId('pm-skip-yes').addEventListener('click', () => { byId('pm-skipask').close(); if (tv.skipFor === tv.m.film) tvSkip(); });
    byId('pm-strike').addEventListener('click', () => askStrike());
    byId('pm-strike-yes').addEventListener('click', () => { byId('pm-strikeask').close(); tvStrike(); });
    byId('pm-back-go').addEventListener('click', () => takeUp(true));
    byId('pm-back-new').addEventListener('click', () => takeUp(false));
    byId('pm-again').addEventListener('click', meant(tvStart));
    byId('pm-tolobby').addEventListener('click', meant(tvToLobby));
    byId('pm-over-pick').addEventListener('change', (e) => { tv.overShows = e.target.value; renderOver(); });
    byId('pm-shown-copy').addEventListener('click', () => copyInto(byId('pm-shown-note'), shownText()));
    byId('pm-next').addEventListener('click', meant(tvNext));
    byId('pm-reveal').addEventListener('click', meant(() => { if (G.reveal(tv.m)) afterChange(); }));
    byId('pm-takeover').addEventListener('click', () => takeOver(tv.m.cur.who));
    byId('pm-lock').addEventListener('click', () => { if (placeHere() && G.lock(tv.m, herePid())) afterChange(); });
    byId('pm-swap').addEventListener('click', meant(() => { if (placeHere() && G.swap(tv.m, herePid()).ok) afterChange(); }));
    byId('pm-halve').addEventListener('click', () => { if (placeHere() && G.halve(tv.m, herePid()).ok) afterChange(); });
    byId('pm-pick-what').addEventListener('change', (e) => choose({ what: e.target.value }));
    byId('pm-pick-way').addEventListener('change', (e) => choose({ way: e.target.value }));
    // the year: taken as it is typed, the field itself never redrawn
    byId('pm-year').addEventListener('input', (e) => {
      const digits = e.target.value.replace(/\D/g, '').slice(0, 4);
      if (digits !== e.target.value) e.target.value = digits;
      if (!placeHere()) return;
      if (G.guess(tv.m, herePid(), digits.length === 4 ? Number(digits) : null)) { keepGame(); sendViews(); }
    });
    byId('pm-addform').addEventListener('submit', (e) => {
      e.preventDefault();
      const field = byId('pm-addplayer');
      if (addLocal(field.value)) field.value = '';
      field.focus();
    });
    byId('pm-lateform').addEventListener('submit', (e) => {
      e.preventDefault();
      if (addLocal(byId('pm-lateplayer').value)) closeRejoin();
      else byId('pm-lateplayer').focus();
    });
    wireFullscreen();
    // a phone's link: typed or dropped into the field and let in with the
    // button, or pasted, in the field or anywhere on the page
    const field = byId('pm-paste');
    byId('pm-pasteform').addEventListener('submit', (e) => {
      e.preventDefault();
      const text = field.value;
      if (!text.trim()) { field.focus(); return; }
      field.value = '';
      pasteCode(text);
    });
    document.addEventListener('paste', (e) => {
      const at = e.target;
      const typing = at && at !== field && (/^(INPUT|TEXTAREA)$/.test(at.tagName || '') || at.isContentEditable);
      if (typing || !tv.host || document.querySelector('.pm-dialog[open]')) return;
      const text = e.clipboardData ? e.clipboardData.getData('text') : '';
      if (!N.carried(text)) return;   // something else: pasted as usual
      e.preventDefault();
      field.value = '';
      pasteCode(text);
    });
    document.addEventListener('keydown', (e) => {
      if (e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey) return;
      const pKey = (e.key === 'p' || e.key === 'P') && !e.repeat;
      if (pKey && tv.paused) { e.preventDefault(); goOn(); return; }
      if (document.querySelector('.pm-dialog[open]')) return;
      const at = e.target || {};
      const tag = at.tagName || '';
      const field = /^(INPUT|TEXTAREA|SELECT)$/.test(tag);              // it has keys of its own
      const typing = field && !/^(radio|range)$/.test(at.type || '');   // and takes letters
      const button = /^(BUTTON|A|SUMMARY)$/.test(tag);
      const done = () => e.preventDefault();
      if (!typing && !e.repeat) {
        if (e.key === '?') { done(); openHelp(); return; }
        if (e.key === 'f' || e.key === 'F') { if (!byId('pm-fsbtn').hidden) { done(); byId('pm-fsbtn').click(); } return; }
        if ((e.key === 'm' || e.key === 'M') && underWay()) { done(); toggleMute(); return; }
        if (pKey && underWay()) { done(); pauseGame(); return; }
      }
      if ((e.key === 'ArrowUp' || e.key === 'ArrowDown') && !field && underWay() && canLoud) {
        done();
        louder(e.key === 'ArrowUp' ? 10 : -10);
        return;
      }
      if (e.key === ' ' && underWay() && !field && !button) { done(); if (!e.repeat) togglePlay(); return; }
      if ((e.key === 'ArrowLeft' || e.key === 'ArrowRight') && !field && placeHere()) {
        done();
        // the next place on that side that is not struck out; the first press goes to that end of the line
        const who = herePid();
        const spots = G.places(tv.m, who);
        if (e.key === 'ArrowLeft') spots.reverse();
        const { slot } = G.hand(tv.m, who);
        const to = slot == null ? spots[spots.length - 1] : spots[spots.indexOf(slot) + 1];
        if (to != null && G.pick(tv.m, who, to)) afterChange();
        return;
      }
      if (e.key !== 'Enter' || e.repeat || button || (field && at.id !== 'pm-year')) return;
      const go = ['pm-start', 'pm-lock', 'pm-reveal', 'pm-next', 'pm-again'].map(byId)
        .find((b) => !b.hidden && !b.disabled && b.offsetParent !== null);
      if (go) { done(); go.click(); }
    });
  }

  // The dialogs close at their buttons and at a click beside them, but for
  // one that wants its answer (data-firm). Once, whatever the page is.
  let dialogsWired = false;
  function wireDialogs() {
    if (dialogsWired) return;
    dialogsWired = true;
    document.querySelectorAll('.pm-dialog').forEach((d) => {
      const firm = d.hasAttribute('data-firm');
      d.addEventListener('click', (e) => {
        if (e.target.closest('[data-close]')) d.close();
        else if (e.target === d && !firm) d.close();
      });
      if (firm) d.addEventListener('cancel', (e) => e.preventDefault());
      d.addEventListener('close', () => coverChanged());
    });
    // (a browser lets a second Escape close any dialog: it is opened again while it has no answer)
    byId('pm-back').addEventListener('close', () => { if (tv.kept && !byId('pm-back').open) byId('pm-back').showModal(); });
    byId('pm-settings').addEventListener('change', (e) => chosen(e.target));
    byId('pm-ownbtn').addEventListener('click', () => openOwn());
    byId('pm-own-text').addEventListener('input', () => showOwnRead());
    byId('pm-own').addEventListener('close', () => takeOwn());
    byId('pm-struck-copy').addEventListener('click', () => {
      copyInto(byId('pm-struck-note'), tv.struck.map((c) => [filmText(c), (pageOf(c) || {}).url].filter(Boolean).join(' ')).join('\n'));
    });
    byId('pm-recent-forget').addEventListener('click', () => forgetLately());
    byId('pm-clearbtn').addEventListener('click', () => { byId('pm-clear-note').textContent = ''; ask('pm-clearask', 'pm-clear-no'); });
    byId('pm-clear-yes').addEventListener('click', () => { byId('pm-clearask').close(); clearKept(); });
    byId('pm-door').addEventListener('close', () => closeDoor());
  }

  function wireFullscreen() {
    const btn = byId('pm-fsbtn');
    const can = document.fullscreenEnabled || document.webkitFullscreenEnabled;
    btn.hidden = !can;
    const isFull = () => !!(document.fullscreenElement || document.webkitFullscreenElement);
    syncFullscreen = () => {
      const f = isFull();
      btn.classList.toggle('pm-fs-on', f);
      const s = t(f ? 'leaveFullscreen' : 'fullscreen');
      btn.setAttribute('aria-label', s);
      btn.title = s;
    };
    const sync = () => {
      syncFullscreen();
      // a dialog opened before going full screen would lie under the page
      document.querySelectorAll('.pm-dialog[open]').forEach((d) => { d.close(); d.showModal(); });
    };
    btn.addEventListener('click', () => {
      if (isFull()) (document.exitFullscreen || document.webkitExitFullscreen).call(document);
      else {
        const r = document.documentElement;
        const p = (r.requestFullscreen || r.webkitRequestFullscreen).call(r);
        if (p && p.catch) p.catch(() => {});
      }
    });
    document.addEventListener('fullscreenchange', sync);
    document.addEventListener('webkitfullscreenchange', sync);
  }

  /* ── Settings and help ───────────────────────────────────────────────── */

  // A row of choices, one of them made. Drawn again it is changed in place,
  // so that the one the keyboard is at keeps it.
  function segment(box, name, options, current, off) {
    const before = box.querySelector(':scope > div');
    for (const [value, label] of options) {
      const id = `${name}-${value}`;
      let input = byId(id);
      if (!input) {
        input = el('input', { type: 'radio', name, value: String(value), id });
        box.insertBefore(el('label', { for: id }, input, el('span')), before);
      }
      input.checked = value === current;
      input.disabled = !!off;
      if (input.nextSibling.textContent !== label) input.nextSibling.textContent = label;
    }
  }

  function picked(name) {
    const i = document.querySelector(`#pm-settings input[name="${name}"]:checked`);
    return i ? i.value : null;
  }

  // The settings as the dialog has them. A year to begin with that is later
  // than the one to end with moves the other, whichever was chosen last.
  function pickedSettings(last) {
    let from = Number(byId('pm-from').value);
    let to = Number(byId('pm-to').value);
    if (from && to && from > to) {
      if (last === 'pm-to') from = to - 9;
      else to = G.TOS.includes(from + 9) ? from + 9 : 0;
    }
    return G.cleanSettings({
      what: picked('pm-what'),
      way: picked('pm-way'),
      goal: Number(picked('pm-goal')),
      misses: Number(picked('pm-misses')),
      tickets: Number(picked('pm-tickets')),
      placeSec: Number(picked('pm-place')),
      doubtSec: Number(picked('pm-doubt')),
      pool: picked('pm-pool'),
      own: picked('pm-own'),
      from: G.FROMS.includes(from) ? from : 0,
      to,
      horror: picked('pm-horror') === 'true',
      clip: Number(picked('pm-clip')),
    });
  }

  // A choice made in Settings holds at once: the language always, the
  // game's own in the waiting room.
  function chosen(input) {
    if (!tv.m) return;
    if (input.name === 'pm-lang') setLang(input.value);
    else if (tv.m.phase === 'lobby') {
      G.setSettings(tv.m, pickedSettings(input.id));
      tv.note = '';
    }
    if (wordsOf !== music()) applyWords();
    fillSettings();
    showWay();
    saveTv();
    renderTv();
    sendViews();
  }

  // The years a game can begin or end with: those with some films on that
  // side of them, and the one chosen.
  function yearsFor(key, list, s) {
    const all = countIn(s);
    return list.filter((y) => !y || y === s[key] || all((c) => (key === 'from' ? c.y >= y : c.y <= y)) >= FEW);
  }

  function countIn(s) {
    const cards = deckOf(s).pool(Object.assign({}, s, { from: 0, to: 0 }));
    return (fits) => cards.reduce((n, c) => n + (fits(c) ? 1 : 0), 0);
  }

  function options(select, list, name, current, off) {
    select.textContent = '';
    for (const y of list) select.append(el('option', { value: String(y), text: y ? String(y) : name }));
    select.value = String(current);
    select.disabled = !!off;
  }

  // How many films there are to draw from, and whether they will do.
  function showCount(s) {
    const box = byId('pm-set-count');
    if (test.cards) { box.textContent = ''; return; }
    const n = countFilms(s);
    const players = Math.max(1, tv.m ? tv.m.players.length : 1);
    const word = n < G.least(s.way, players) ? (players > 1 ? t('countFew', { n: players }) : t('countFew1')) : n < G.plenty(s, players) ? t('countOut') : '';
    box.textContent = t('setCount', { n }) + (word ? '. ' + word : '');
    box.dataset.kind = word ? 'bad' : '';
  }

  function fillSettings() {
    const s = tv.m ? tv.m.settings : G.cleanSettings(null);
    const off = !tv.m || tv.m.phase !== 'lobby';
    const team = s.way === 'team';
    const films = s.what === 'films';
    byId('pm-set-note').hidden = !off || !tv.m;
    segment(byId('pm-set-way'), 'pm-way', WAY_NAMES(), s.way, off);
    segment(byId('pm-set-goal'), 'pm-goal', G.GOALS.map((n) => [n, String(n)]), s.goal, off);
    byId('pm-set-goal').hidden = team;
    segment(byId('pm-set-misses'), 'pm-misses', G.MISSES.map((n) => [n, String(n)]), s.misses, off);
    byId('pm-set-misses').hidden = !team;
    const n = tv.m ? tv.m.players.length : 0;
    byId('pm-set-about').textContent = off || !n ? '' : t(n === 1 ? 'aboutWith1' : 'aboutWithN', { n, about: aboutText(G.about(s, n)) });
    byId('pm-leg-tickets').textContent = t(team ? 'setTicketsTeam' : 'setTickets');
    segment(byId('pm-set-tickets'), 'pm-tickets', G.TICKETS.map((n) => [n, n ? String(n) : t('none')]), s.tickets, off);
    segment(byId('pm-set-place'), 'pm-place', G.PLACE_SECS.map((n) => [n, n ? t('secs', { n }) : t('noLimit')]), s.placeSec, off);
    segment(byId('pm-set-doubt'), 'pm-doubt', G.DOUBT_SECS.map((n) => [n, t('secs', { n })]), s.doubtSec, off);
    byId('pm-set-doubt').hidden = s.way !== 'turns' || !s.tickets;
    segment(byId('pm-set-what'), 'pm-what', WHAT_NAMES(), s.what, off);
    segment(byId('pm-set-pool'), 'pm-pool', [['known', t('poolKnown')], ['all', t('poolAll')]], s.pool, off);
    byId('pm-set-pool').hidden = s.own === 'only';
    options(byId('pm-from'), yearsFor('from', G.FROMS, s), t('yearsFirst'), s.from, off);
    options(byId('pm-to'), yearsFor('to', G.TOS.slice(1).concat(0), s), t('yearsLast'), s.to, off);
    segment(byId('pm-set-own'), 'pm-own', [['no', t('ownNo')], ['mix', t('ownMix')], ['only', t('ownOnly')]], s.own, off);
    const written = ownList(s.what).cards.length;
    byId('pm-ownbtn').textContent = t(tv.own[s.what].trim() ? 'ownEdit' : 'ownWrite');
    byId('pm-ownbtn').disabled = off;
    byId('pm-ownhas').textContent = written ? t('ownHas', { n: written }) : '';
    segment(byId('pm-set-horror'), 'pm-horror', [[true, t('with')], [false, t('without')]], s.horror, off);
    byId('pm-set-horror').hidden = !films || s.own === 'only';
    segment(byId('pm-set-clip'), 'pm-clip', G.CLIPS.map((x) => [x, x ? t('secs', { n: x }) : t('clipAll')]), s.clip, off);
    segment(byId('pm-set-lang'), 'pm-lang', [['en', 'English'], ['sv', 'Svenska']], lang, false);
    showCount(s);
    renderStruck();
    const lately = shownLately(s).length;
    byId('pm-set-recent').hidden = !lately;
    byId('pm-recent-has').textContent = lately === 1 ? t('recent1') : t('recentN', { n: lately });
    byId('pm-recent-forget').disabled = off;
    byId('pm-clearbtn').disabled = off;
  }

  // The ids of those shown lately, among the films or among the songs.
  function shownLately(s) {
    const own = new Set(ownList(s.what).cards.map((c) => c.id));
    const deck = new Set(deckOf(s).all().map((c) => c.id));
    return tv.recent.filter((id) => own.has(id) || deck.has(id));
  }

  function forgetLately() {
    const gone = new Set(shownLately(tv.m.settings));
    tv.recent = tv.recent.filter((id) => !gone.has(id));
    ahead.first = null;
    saveTv();
    fillSettings();
    byId('pm-clearbtn').focus();   // (the button pressed is gone)
  }

  // Everything this page has kept in the browser, forgotten: it is then as
  // it was on the first visit, but for the language of the page.
  function clearKept() {
    if (!tv.m || tv.m.phase !== 'lobby') return;
    try { for (const key of [STORE, GAME_STORE]) localStorage.removeItem(key); } catch (e) { /* nothing was kept */ }
    const { volume, muted } = film;
    loadTv();
    Object.assign(film, { volume, muted });   // (and for how loud it is)
    tv.note = '';
    ahead.first = null;
    G.setSettings(tv.m, G.cleanSettings(null));
    if (wordsOf !== music()) applyWords();
    byId('pm-own-text').value = '';
    fillSettings();
    showWay();
    renderTv();
    sendViews();
    byId('pm-clear-note').textContent = t('cleared');
  }

  // The films the players have taken out of the game, each to be put back.
  function renderStruck() {
    byId('pm-struck').hidden = !tv.struck.length;
    byId('pm-struck-head').textContent = t('struckHead', { n: tv.struck.length });
    const list = byId('pm-struck-list');
    list.textContent = '';
    for (const c of tv.struck.slice().reverse()) {
      list.append(el('li', null, el('span', { text: filmText(c) }), el('button', {
        type: 'button', class: 'pm-linkbtn', 'aria-label': `${t('struckBack')}: ${filmText(c)}`, text: t('struckBack'),
        onclick: () => {
          tv.struck = tv.struck.filter((x) => x !== c);
          saveTv();
          fillSettings();
        },
      })));
    }
  }

  function openSettings() {
    fillSettings();
    for (const id of ['pm-struck-note', 'pm-clear-note']) byId(id).textContent = '';
    byId('pm-settings').showModal();
    coverChanged();
  }

  /* ── The players' own list ───────────────────────────────────────────── */

  const OWN_WHY = { link: 'ownWhyLink', year: 'ownWhyYear', title: 'ownWhyTitle', twice: 'ownWhyTwice', many: 'ownWhyMany' };
  const OWN_BAD_MAX = 6;    // lines that could not be read, named one by one

  function openOwn() {
    byId('pm-own-text').value = tv.own[tv.m.settings.what];
    showOwnRead();
    byId('pm-own').showModal();
    byId('pm-own-text').focus();
  }

  // What the page has made of the text so far, said as it is typed.
  function showOwnRead() {
    const { cards, bad } = OWN.read(byId('pm-own-text').value, tv.m.settings.what);
    const n = cards.length;
    byId('pm-own-read').textContent = !n && !bad.length ? '' : n === 1 ? t('ownRead1') : t('ownReadN', { n });
    const list = byId('pm-own-bad');
    list.textContent = '';
    for (const b of bad.slice(0, OWN_BAD_MAX)) list.append(el('li', { text: t('ownBad', { n: b.n, why: t(OWN_WHY[b.why]) }) }));
    if (bad.length > OWN_BAD_MAX) list.append(el('li', { text: t('ownBadMore', { n: bad.length - OWN_BAD_MAX }) }));
  }

  // The text is kept as it was written, with what could not be read. The
  // first list there is, is used in the game at once.
  function takeOwn() {
    if (!tv.m || tv.m.phase !== 'lobby') return;
    const { what, own: use } = tv.m.settings;
    const had = ownList(what).cards.length;
    tv.own[what] = byId('pm-own-text').value;
    if (use === 'no' && !had && ownList(what).cards.length) G.setSettings(tv.m, { own: 'mix' });
    tv.note = '';
    saveTv();
    fillSettings();
    renderTv();
  }

  /* ── Help ────────────────────────────────────────────────────────────── */

  // Its contents first, then its sections: texts, lists of a word and what
  // is to be said of it, the keys, and a link.
  function openHelp() {
    const body = byId('pm-help-body');
    body.textContent = '';
    // (a text in two versions: over the Wi-Fi, and for a site with a relay)
    const room = !!N.relayAddress();
    const said = (p) => (Array.isArray(p) ? p[room ? 1 : 0] : p).replace(/\{addr\}/g, joinShort());
    const contents = el('ul', { class: 'pm-help-list' });
    body.append(el('nav', { 'aria-label': t('helpContents') }, contents));
    for (const [head, paras] of t('helpBody')) {
      const h = el('h3', { text: head, tabindex: '-1' });
      contents.append(el('li', null, el('button', {
        type: 'button', class: 'pm-linkbtn', text: head,
        onclick: () => { h.scrollIntoView(); h.focus({ preventScroll: true }); },
      })));
      body.append(h, ...paras.map((p) => {
        if (typeof p === 'string' || Array.isArray(p)) return el('p', { text: said(p) });
        if (p.keys) {
          return el('dl', { class: 'pm-keys' }, p.keys.map(([keys, what]) => el('div', null,
            el('dt', null, keys.split(' ').map((k) => el('kbd', { text: k }))), el('dd', { text: what }))));
        }
        if (p.list) return el('dl', { class: 'pm-help-dl' }, p.list.map(([word, what]) => el('div', null, el('dt', { text: word }), el('dd', { text: said(what) }))));
        return el('p', null, el('a', { href: p.link[1], target: '_blank', rel: 'noopener', text: p.link[0] }));
      }));
    }
    byId('pm-help').showModal();
    body.scrollTop = 0;
    coverChanged();
  }

  /* ══ A PHONE ════════════════════════════════════════════════════════ */

  const ph = {
    me: null,          // {pid, name}: kept on the phone
    guest: null,
    link: null,
    v: null,           // the latest view from the game
    vip: false,
    screen: '',
    lost: false,
    gone: false,       // told to leave: not "lost contact"
    editing: false,    // at the name, by choice
    sel: null,         // the place pointed at, before the game has it
    selFilm: -1,
    dsel: null,        // the place a doubt points at, before it is sent
    dselFilm: -1,
    yearFor: -1,
    clock: '',         // the time that is running: 'doubt', 'place' or none
    left: 0,           // ms left of it when the view came
    leftAt: 0,
    total: 0,
    held: false,       // it stands still
    ticks: null,
    pic: '',           // the picture on the big screen: 'still', 'slow', 'press' or none of them (picNow)
    press: false,      // the first phone in: nobody has pressed anything on the big screen yet
    about: 0,          // about how many minutes the game will take
    seen: '',          // the film and the phase the line was last scrolled for (seePlace)
    reactAt: 0,
    relay: null,       // the phone's end of the relay, when it came by a room's code
    code: '',          // that code
    room: '',          // the code the game lets others in by now ('' over the Wi-Fi)
    fresh: false,      // on a new link: the game's next view is taken whatever its number
    paused: false,     // the whole game stands still
    host: null,        // the first phone in: what it sees of the big screen's sound and film (hostNow)
    buzzed: -1,        // the film whose turn the phone has buzzed for
    ask: null,         // what the menu asks about: {act, at, film}
  };

  const door = { open: false, url: '', room: '', cam: 'off', note: '', kind: '', reader: null, timer: null, last: '', lastAt: 0 };

  function phoneMe() {
    const s = loadStore(STORE);
    const me = s.me && typeof s.me.pid === 'string' && s.me.pid ? s.me : { pid: randomId(), name: '' };
    me.name = G.cleanName(me.name);
    return me;
  }

  function savePhone() {
    const s = loadStore(STORE);
    s.me = { pid: ph.me.pid, name: ph.me.name };
    saveStore(STORE, s);
  }

  function connNote(text) {
    byId('pm-ph-connote').textContent = text;
  }

  function show(name) {
    ph.screen = name;
    showStep(name === 'play' ? `${name} ${ph.v.phase} ${ph.v.film}` : name);
    document.querySelectorAll('.pm-ph-screen').forEach((s) => { s.hidden = s.dataset.screen !== name; });
    if (!['wait', 'play', 'over'].includes(name)) closeMenu();
    byId('pm-ph-top').hidden = !['wait', 'play', 'over'].includes(name);
    root.dataset.screen = name;
    if (ph.relay) renderAway();
  }

  function startPhone() {
    byId('pm-tv').hidden = true;
    byId('pm-ph').hidden = false;
    ph.me = phoneMe();
    wireDialogs();
    wirePhone();
    if (/^#r=/.test(location.hash)) { startRoomPhone(location.hash.slice(3)); return; }
    const packed = location.hash.replace(/^#j=/, '');
    try {
      ph.guest = new N.Guest(packed);
    } catch (e) {
      show('bad');
      return;
    }
    // the code scanned was on a phone: that phone reads the answer
    const dr = ph.guest.door;
    byId('pm-ph-connlead').setAttribute('data-t', dr ? 'showCodeDoor' : 'showCode');
    byId('pm-ph-connlead').textContent = t(dr ? 'showCodeDoor' : 'showCode');
    show('connect');
    connNote('');
    ph.guest.answer().then((answer) => {
      const qr = CY_QR.encode(answer, { level: 'L' });
      byId('pm-ph-qr').innerHTML = CY_QR.svg(qr, { border: 3 });
      byId('pm-ph-qr').setAttribute('aria-label', t(dr ? 'showCodeDoor' : 'showCode'));
      byId('pm-ph-qr').dataset.answer = answer;
      // for a big screen with no camera: the same as a link
      ph.answerLink = joinBase() + '#a=' + answer;
      byId('pm-ph-linkrow').hidden = dr;
      byId('pm-ph-send').hidden = !navigator.share;
      connNote(t(dr ? 'connWaitDoor' : 'connWait'));
      setTimeout(() => {
        if (ph.link) return;
        if (!ph.copied) connNote(t(dr ? 'connSlowDoor' : 'connSlow'));
        byId('pm-ph-connways').hidden = false;
      }, 25000);
      setTimeout(() => { if (!ph.link) connNote(t('connOld')); }, 170000);
      return ph.guest.opened;
    }).then((link) => {
      connNote(t('connLink'));
      byId('pm-ph-linkrow').hidden = true;
      linked(link);
    }).catch(() => show('bad'));
  }

  // By a room's code (#r=XXXX, scanned or typed): through the relay, in
  // one step. The phone's end there keeps the connection up, and hands
  // over a link each time there is one: when the phone comes in, and when
  // it, or the game, has found its way back.
  function startRoomPhone(text) {
    byId('pm-ph-qr').hidden = true;
    byId('pm-ph-linkrow').hidden = true;
    if (!N.relayAddress()) { show('bad'); return; }
    const code = N.roomTyped(text);
    if (!code) { toCode(t('codeBad'), text); return; }
    ph.code = code;
    const lead = byId('pm-ph-connlead');
    lead.setAttribute('data-t', 'roomConn');
    lead.textContent = t('roomConn');
    show('connect');
    connNote('');
    ph.relay = new N.RelayGuest(code, { onLink: linked, onState: () => renderAway(), onGone: relayGone });
    ph.relay.open();
    // (contact is slow to come: another code can be typed, or this device be the big screen after all)
    setTimeout(() => { byId('pm-ph-connways').hidden = false; }, CONN_WAYS_MS);
  }

  // The game that this phone is on its way to is let go of.
  function giveUp() {
    if (ph.link) return;
    const ends = [ph.relay, ph.guest];
    ph.relay = null;
    for (const end of ends) if (end) end.close();
  }

  // The code is typed again: no game has it, or it is no code.
  function toCode(note, typed) {
    byId('pm-ph-code').value = String(typed || '').replace(/[^A-Za-z]/g, '').slice(0, 8).toUpperCase();
    byId('pm-ph-codenote').textContent = note || '';
    show('code');
  }

  // The relay's last word: no game has the code (or has it any more), the
  // game closed this phone's connection, or the relay was out of reach for
  // minutes.
  function relayGone(why) {
    if (ph.lost || ph.gone) return;   // the game said why itself
    if (why === 'no room' && !ph.link) {
      const code = ph.code;
      ph.relay = null;
      toCode(t('codeNone', { code }), code);
      return;
    }
    if (why === 'full') { refused('full'); return; }
    if (why === 'removed') { refused('elsewhere'); return; }
    lostContact(why === 'no room' ? 'goneEnded' : 'lostTextRoom');
  }

  // While the way to the game is being found again nothing can be said to
  // it: the phone says so, over whatever it shows.
  function renderAway() {
    const on = !!ph.relay && !ph.lost && !ph.gone;
    const s = on ? ph.relay.state : '';
    const out = s === 'lost' || s === 'waiting';
    const text = out ? t(s === 'waiting' ? 'awayHost' : 'awayLost') : '';
    if (on && ph.screen === 'connect') connNote(out ? text : ph.link ? t('connLink') : '');
    byId('pm-ph-away').hidden = !out || !ph.link || !['profile', 'wait', 'play', 'over'].includes(ph.screen);
    byId('pm-ph-awaytext').textContent = text;
  }

  // In contact with the game: over the Wi-Fi, or through the relay. A link
  // through the relay that goes is followed by another; any other is gone
  // for good.
  function linked(link) {
    const again = !!ph.link;
    ph.link = link;
    ph.fresh = true;
    link.onmessage = (msg) => fromTv(msg);
    link.onclose = () => {
      if (!link.relay) { lostContact(); return; }
      closeDoor();
      renderAway();
    };
    if (!again && link.relay) connNote(t('connLink'));
    link.send({ t: 'hi', pid: ph.me.pid, name: ph.me.name });
  }

  // The phone's half of the handshake as a link, for a big screen with no
  // camera: on the clipboard, or to another app.
  async function copyLink(link, field, done) {
    if (!link) return;
    let ok = false;
    try {
      await navigator.clipboard.writeText(link);
      ok = true;
    } catch (e) { /* not allowed: the link is shown, to be copied by hand */ }
    field.hidden = ok;
    if (!ok) {
      field.value = link;
      field.focus();
      field.select();
    }
    done(ok);
  }

  function sendLink() {
    if (!navigator.share || !ph.answerLink) return;
    const p = navigator.share({ title: t('title'), text: t('shareText'), url: ph.answerLink });
    if (p && p.catch) p.catch(() => {});
  }

  function lostContact(why) {
    if (ph.lost || ph.gone) return;
    ph.lost = true;
    clearInterval(ph.ticks);
    closeDoor();
    const key = why || 'lostText';
    const text = byId('pm-ph-losttext');
    text.setAttribute('data-t', key);
    text.textContent = t(key);
    byId('pm-ph-paused').hidden = true;
    // by a room's code the way back is the same address: the page opened anew
    byId('pm-ph-retry').hidden = !ph.code;
    show('lost');
    releaseWake();
  }

  // Why a phone is out of the game, and what its player can do about it
  // (by a room's code: the page opened anew brings them in again).
  const OUT = { full: 'refFull', removed: 'refRemoved', elsewhere: 'refElsewhere', left: 'refLeft' };
  const OUT_ON = { full: 'tryAgain', removed: 'comeIn', elsewhere: 'playHere', left: 'comeIn' };

  function refused(why) {
    ph.gone = true;
    clearInterval(ph.ticks);
    closeDoor();
    // (the phone's end of the relay stops looking for its way back)
    if (ph.relay) {
      const r = ph.relay;
      ph.relay = null;
      r.close();
    }
    byId('pm-ph-away').hidden = true;
    byId('pm-ph-paused').hidden = true;
    const key = OUT[why] || OUT.full;
    byId('pm-ph-refh').textContent = t(key);
    byId('pm-ph-reftext').textContent = ph.code && why === 'removed' ? t('refRemovedRoom') : t(key + 'Text');
    byId('pm-ph-refh').dataset.key = key;
    byId('pm-ph-comein').hidden = !ph.code;
    byId('pm-ph-comein').textContent = t(OUT_ON[why] || 'tryAgain');
    show('refused');
    releaseWake();
  }

  function fromTv(msg) {
    if (!msg || typeof msg.t !== 'string') return;
    switch (msg.t) {
      case 'v':
        // (an older view that came late is dropped; the first on a new link is taken, the game may be a new one)
        if (!msg.v || (ph.v && !ph.fresh && msg.v.n < ph.v.n)) return;
        ph.fresh = false;
        if (msg.lang) setLang(msg.lang);
        ph.v = msg.v;
        ph.vip = !!msg.vip;
        ph.clock = msg.clock === 'doubt' || msg.clock === 'place' ? msg.clock : '';
        ph.pic = ['still', 'slow', 'press'].includes(msg.pic) ? msg.pic : '';
        ph.press = !!msg.press;
        ph.about = Number(msg.about) || 0;
        ph.left = Number(msg.left) || 0;
        ph.total = Number(msg.total) || 0;
        ph.held = !!msg.held;
        ph.leftAt = Date.now();
        ph.room = typeof msg.room === 'string' ? msg.room : '';
        ph.paused = !!msg.paused;
        ph.host = msg.host && typeof msg.host === 'object' ? msg.host : null;
        renderPhone();
        renderMenu();
        // (the way in changed under an open door: it is opened again for the new one)
        if (door.open) { if (door.room !== ph.room) closeDoor(); else renderDoor(); }
        break;
      case 'host':
        if (msg.host && typeof msg.host === 'object') { ph.host = msg.host; renderMenu(); }
        break;
      case 'no': refused(msg.why); break;
      case 'bye': refused(msg.why); break;
      case 'offer':
        door.url = msg.url;
        renderDoor();
        break;
      case 'relayed':
        doorNote(msg.ok ? t('doorIn') : t(DOOR_WHY[msg.why] || 'doorOld'), msg.ok ? 'good' : 'bad');
        break;
      default: break;
    }
  }

  // What its player does, for the film on show.
  function act(type, more) {
    if (!ph.link || !ph.v || ph.paused) return;
    ph.link.send(Object.assign({ t: type, film: ph.v.film }, more || {}));
  }

  function renderPhone() {
    const v = ph.v;
    if (!v || ph.gone || ph.lost) return;
    if (wordsOf !== music()) applyWords();
    const me = v.me;
    if (!me) return;
    byId('pm-ph-paused').hidden = !(ph.paused && me.name && !ph.editing && v.phase !== 'lobby' && v.phase !== 'over');
    byId('pm-ph-goon').hidden = !ph.vip;
    byId('pm-ph-dot').style.setProperty('--c', me.color);
    byId('pm-ph-name').textContent = me.name;
    const info = byId('pm-ph-info');
    info.textContent = '';
    if (v.phase !== 'lobby') {
      info.append(el('span', { class: 'pm-ph-count', 'aria-label': filmsText(me.line.length) },
        el('b', { text: String(me.line.length) }), v.team ? null : el('span', { text: '/' + v.goal })));
      if (v.team) {
        info.append(el('span', { class: 'pm-ph-misses', 'aria-label': missesText(v.misses - v.team.misses) },
          el('b', { text: '✕' }), el('span', { text: `${v.team.misses}/${v.misses}` })));
      }
      if (v.tickets) info.append(el('span', { class: 'pm-ph-tickets', 'aria-label': ticketsText(me.tickets) }, ticketIcon(), el('span', { text: String(me.tickets) })));
    }
    if (!me.name || ph.editing) {
      if (ph.screen !== 'profile') {
        byId('pm-ph-nameinput').value = ph.me.name || me.name || '';
        const out = byId('pm-ph-nameout');
        out.setAttribute('data-t', me.name ? 'cancel' : 'leaveGame');
        out.textContent = t(me.name ? 'cancel' : 'leaveGame');
        show('profile');
      }
      return;
    }
    // (the name as its player wrote it is what the phone keeps: "Anna 2" is Anna's name in this game)
    if (!ph.me.name) { ph.me.name = me.name; savePhone(); }
    if (v.phase === 'lobby') { show('wait'); renderWait(); releaseWake(); return; }
    keepAwake();
    if (v.phase === 'over') { show('over'); renderPhOver(); return; }
    show('play');
    renderPlay();
  }

  // What will be played, in a line: the choices that the first phone in can make.
  function phoneSettings(v) {
    const end = v.way !== 'team' ? t('sumGoal', { goal: v.goal }) : v.misses === 1 ? t('sumMiss1') : t('sumMissN', { n: v.misses });
    return [t(v.what === 'music' ? 'whatMusic' : 'whatFilms'), t(PLAY_KEYS[v.way]), end, ph.about ? aboutText(ph.about) : ''].filter(Boolean).join(' · ');
  }

  function renderWait() {
    const v = ph.v;
    byId('pm-ph-waittext').textContent = t(ph.press ? 'waitTextPress' : ph.vip ? 'waitTextVip' : 'waitText');
    byId('pm-ph-waitset').textContent = phoneSettings(v);
    howEnds(v.way, v.goal, v.misses);
    byId('pm-ph-waitchange').hidden = !ph.vip;
    const list = byId('pm-ph-plist');
    list.textContent = '';
    for (const p of v.players) {
      list.append(el('li', { class: p.name ? '' : 'pm-unnamed' }, dot(p.color), el('span', { text: p.name || t('noName') })));
    }
    byId('pm-ph-startrow').hidden = !ph.vip;
    byId('pm-ph-start').disabled = !v.players.every((p) => p.name);
  }

  function chips(line) {
    const box = el('span', { class: 'pm-ph-years' });
    for (const c of line) box.append(el('span', { class: 'pm-ph-yearchip', title: c.t || null, text: String(c.y) }));
    return box;
  }

  // Names in a sentence while they are few, else how many they are.
  const someNames = (list, few, many) => (list.length <= 3 ? t(few, { names: listText(list) }) : many);

  // What the phone says at the top of its screen: {head, lead, mood}.
  function phoneSays(v, c, names, where) {
    const me = v.me;
    const who = names[c.who] || { name: '…' };
    const mine = c.who === me.id;
    const nameOf = (id) => (names[id] || { name: '…' }).name;
    const res = c.result;
    const all = v.way === 'all';
    const team = !!v.team;
    const waits = (ids) => (!ids.length ? t('phAllDone')
      : someNames(ids.map(nameOf), 'phAllWait', t('phAllWaitN', { n: ids.length })));
    if (v.phase === 'watch') {
      if (all && !mine) return { head: t('phAllTurn'), lead: t('phNextFilm') };
      if (all) return c.locked ? { head: t('phPlaced'), lead: waits(c.waiting) } : { head: t('phAllTurn'), lead: t('phMyLead') };
      if (mine) return { head: t('phMyTurn'), lead: t(team ? 'phTeamLead' : 'phMyLead') };
      return { head: t('phOther', { own: own(who.name) }), lead: team ? t('phTeamTip', { name: who.name }) : t('phOtherLead') };
    }
    if (v.phase === 'doubt') {
      if (mine) return { head: t('phPlaced'), lead: t('phPlacedLead') };
      return c.mayDoubt ? { head: t('phDoubt'), lead: t('phDoubtLead', { name: who.name, where: where(c.slot) }) }
        : { head: t('phDoubtWait'), lead: t('phDoubtWaitLead', { name: who.name, where: where(c.slot) }) };
    }
    if (!res) return { head: '', lead: '' };
    if (all) {
      const others = res.got.filter((id) => id !== me.id).map(nameOf);
      const right = (key) => (!others.length ? '' : someNames(others, key, t('allSome', { n: res.got.length, all: v.order.length })));
      if (res.none) return { head: others.length ? right('phAllThey') : t('allNone'), lead: t(mine ? 'phOut' : 'phNextFilm') };
      const more = !res.right ? right('phAllThey') : others.length ? right('phAllToo') : v.order.length > 1 ? t('phAllOnly') : '';
      const parts = res.right ? [t('phRightLead'), more] : [res.late ? t('phLateLead') : t('phWrongLead', { where: where(res.at) }), more];
      if (res.ticket) parts.push(t('phExact'));
      return {
        head: t(res.right ? 'phRight' : res.late ? 'phLate' : 'phWrong'), lead: parts.filter(Boolean).join(' '), mood: res.right ? 'good' : 'bad',
      };
    }
    const taker = res.taker && names[res.taker];
    const parts = [];
    let head = '';
    let mood = '';
    if (mine) {
      head = t(res.right ? 'phRight' : res.late ? 'phLate' : 'phWrong');
      mood = res.right ? 'good' : 'bad';
      parts.push(res.right ? t(team ? 'phTeamRight' : 'phRightLead') : res.late ? t('phLateLead') : t('phWrongLead', { where: where(res.at) }));
      if (taker) parts.push(t('phTakenOther', { taker: taker.name }));
    } else {
      head = res.late ? t('phLate') : t(res.right ? 'phOtherRight' : 'phOtherWrong', { name: who.name });
      if (team) { mood = res.right ? 'good' : 'bad'; parts.push(res.right ? t('phTeamRight') : t('phWrongLead', { where: where(res.at) })); }
      else if (res.taker === me.id) { parts.push(t('phTakenMe')); mood = 'good'; }
      else if (taker) parts.push(t('phTakenOther', { taker: taker.name }));
      else if (!res.right) parts.push(t('phNoOne'));
    }
    if (team && !res.right) parts.push(capital(missesText(v.misses - v.team.misses)) + '.');
    if (res.ticket) parts.push(mine ? t('phExact') : t('leadExact', { name: who.name }));
    return { head, lead: parts.join(' '), mood };
  }

  // A button that costs a ticket, on a phone: its words, and a ticket.
  function ticketButton(b, key) {
    const what = t(key);
    if (b.dataset.shown !== lang + what) {
      b.textContent = '';
      b.append(el('span', { text: what }), ticketIcon());
      b.dataset.shown = lang + what;
    }
    b.setAttribute('aria-label', t('forTicket', { what }));
  }

  function renderPlay() {
    const v = ph.v;
    const c = v.cur;
    if (!c) return;
    const me = v.me;
    const names = namesOf(v);
    const team = !!v.team;
    const mine = c.who === me.id;
    const inIt = v.order.includes(me.id);
    const res = c.result;
    const base = lineBefore(c);
    const said = phoneSays(v, c, names, (slot) => whereText(base, slot));
    const { head, mood } = said;
    const lead = ph.pic === 'press' && v.phase === 'watch' ? t('phPress') : said.lead;
    byId('pm-ph-playh').textContent = head;
    const leadEl = byId('pm-ph-playlead');
    if (leadEl.textContent !== lead) leadEl.textContent = lead;
    // what this phone's player can do now: place the film, doubt it, or point at a place for the team
    const placing = v.phase === 'watch' && mine && !c.locked;
    if (placing && ph.buzzed !== v.film) {
      ph.buzzed = v.film;
      if (v.way !== 'all' && v.order.length > 1 && navigator.vibrate) { try { navigator.vibrate(90); } catch (e) { /* it does not */ } }
    }
    const doubting = v.phase === 'doubt' && c.mayDoubt;
    const tipping = team && v.phase === 'watch' && !mine && !c.locked && inIt;
    const play = document.querySelector('.pm-ph-play');
    play.dataset.phase = v.phase;
    play.dataset.mood = mood || '';
    play.dataset.mine = String(mine);
    play.dataset.busy = String(placing || doubting || tipping);
    // the answer
    const ans = byId('pm-ph-answer');
    ans.hidden = !res;
    if (res) {
      byId('pm-ph-answer-year').textContent = String(res.card.y);
      const sv = lang === 'sv' && res.card.sv && res.card.sv !== res.card.t ? ` (${res.card.sv})` : '';
      byId('pm-ph-answer-title').textContent = (res.card.by ? res.card.by + ': ' : '') + (res.card.t || '') + sv;
    }
    // the picture has stopped, or does not come: asked for again, or for another
    const still = placing && ph.pic === 'still';
    const slow = placing && ph.pic === 'slow';
    byId('pm-ph-pic').hidden = !(still || slow);
    byId('pm-ph-replay').hidden = !still;
    byId('pm-ph-other').hidden = !slow;
    // the line the film is placed in
    if (ph.selFilm !== v.film) { ph.sel = null; ph.selFilm = v.film; }
    if (ph.dselFilm !== v.film) { ph.dsel = null; ph.dselFilm = v.film; }
    if (ph.sel != null && c.out.includes(ph.sel)) ph.sel = null;             // struck out since
    if (!doubting) ph.dsel = null;
    else if (ph.dsel != null && !c.free.includes(ph.dsel)) ph.dsel = null;   // someone else got there first
    const shown = c.who != null;
    byId('pm-ph-lineh').hidden = !shown;
    byId('pm-ph-line').hidden = !shown;
    if (shown) {
      byId('pm-ph-lineh').textContent = team ? t('teamLine') : mine ? t('yourLine') : t('lineOf', { own: own((names[c.who] || {}).name) });
      drawLine(byId('pm-ph-line'), v, {
        names,
        few: 3,
        sel: placing && ph.sel != null ? ph.sel : null,
        dsel: doubting ? ph.dsel : null,
        can: (i) => placing || tipping || (doubting && c.free.includes(i)),
        press: (i) => {
          if (placing) {
            ph.sel = i;
            act('pick', { slot: i });
          } else if (tipping) {
            // shown at once: the game's word for it follows
            const was = c.tips.find((x) => x.pid === me.id);
            const slot = was && was.slot === i ? null : i;
            c.tips = c.tips.filter((x) => x !== was).concat(slot == null ? [] : { pid: me.id, slot });
            act('tip', { slot });
          } else ph.dsel = ph.dsel === i ? null : i;
          renderPlay();
        },
      });
    }
    byId('pm-ph-line').dataset.live = String(placing || doubting || tipping);
    // the player's own line, when the one above is someone else's
    const mineH = byId('pm-ph-mineh');
    const mineBox = byId('pm-ph-mine');
    const besides = !mine && !team;
    mineH.hidden = !besides;
    mineBox.hidden = !besides;
    if (besides) {
      mineH.textContent = t('yourLine');
      mineBox.textContent = '';
      mineBox.append(chips(me.line));
    }
    // what can be pressed
    const buys = placing && v.tickets;
    const year = byId('pm-ph-year');
    if (ph.yearFor !== v.film) { ph.yearFor = v.film; year.value = ''; }
    byId('pm-ph-yearbox').hidden = !buys;
    const half = byId('pm-ph-halve');
    half.hidden = !buys || c.halved || base.length < 2;
    half.disabled = !c.canHalve;
    ticketButton(half, 'halfShort');
    const swap = byId('pm-ph-swap');
    swap.hidden = !buys || v.way === 'all';
    swap.disabled = !c.canSwap;
    ticketButton(swap, 'swapShort');
    const lock = byId('pm-ph-lock');
    lock.hidden = !placing;
    lock.disabled = (ph.sel != null ? ph.sel : c.slot) == null;
    byId('pm-ph-pass').hidden = !doubting;
    const dbtn = byId('pm-ph-doubt');
    dbtn.hidden = !doubting;
    dbtn.disabled = ph.dsel == null;
    dbtn.textContent = t('doubtBtn');
    // (the first phone in need not wait for everyone)
    byId('pm-ph-reveal').hidden = !(ph.vip && v.way === 'all' && v.phase === 'watch' && c.placed.length && !placing);
    byId('pm-ph-next').hidden = v.phase !== 'reveal';
    byId('pm-ph-react').hidden = placing || doubting || tipping || !inIt;
    // the time left
    const clock = byId('pm-ph-clock');
    const runs = ph.clock === 'doubt' || (ph.clock === 'place' && (placing || tipping));
    clock.hidden = !runs;
    seePlace(v);   // (what is under the line has its room by now)
    clearInterval(ph.ticks);
    ph.ticks = null;
    if (!runs) return;
    clock.setAttribute('aria-label', t(ph.clock === 'doubt' ? 'clockDoubt' : 'clockPlace'));
    const tick = () => drawClock(clock, ph.held ? ph.left : ph.left - (Date.now() - ph.leftAt), ph.total);
    tick();
    if (!ph.held) ph.ticks = setInterval(tick, 100);
  }

  // A long line is scrolled to the place that matters, once: where the film
  // was put when it can be doubted, and where it belongs with the answer.
  function seePlace(v) {
    const now = v.film + v.phase;
    if (ph.seen === now) return;
    ph.seen = now;
    const box = byId('pm-ph-linebox');
    const at = v.phase === 'watch' ? null : box.querySelector('.is-answer, .is-right') || box.querySelector('.is-picked, .is-wrong');
    if (!at) { if (v.phase === 'watch') box.scrollTop = 0; return; }
    const a = at.getBoundingClientRect();
    const b = box.getBoundingClientRect();
    box.scrollTop += a.top + a.height / 2 - (b.top + b.height / 2);
  }

  // Shown to the others on the big screen, a moment at a time.
  function sendReact(k) {
    const now = Date.now();
    if (!ph.link || now - ph.reactAt < REACT_GAP_MS) return;
    ph.reactAt = now;
    ph.link.send({ t: 'react', k });
  }

  function reactButtons(box) {
    for (let k = 0; k < REACTIONS.length; k++) {
      box.append(el('button', { type: 'button', class: 'pm-ph-reactbtn', 'data-t-label': 'react' + k, 'aria-label': t('react' + k), onclick: () => sendReact(k) }, REACTIONS[k]));
    }
  }

  // The end: who won, this player's own line, and what they did.
  function renderPhOver() {
    const v = ph.v;
    const me = v.me;
    const team = !!v.team;
    const inIt = v.order.includes(me.id);
    const all = v.players.filter((p) => p.in);
    const names = v.winners.map((id) => (v.players.find((p) => p.id === id) || {}).name || '…');
    byId('pm-ph-overh').textContent = team || all.length === 1 ? lineText(team ? v.team.count : all[0].count)
      : names.length === 1 ? t('overWin', { name: names[0] }) : t('overShared', { names: listText(names) });
    const big = byId('pm-ph-overbig');
    big.hidden = team || !inIt;
    big.textContent = filmsText(me.line.length);
    byId('pm-ph-figures').textContent = inIt ? figures(me.stats) : '';
    document.querySelector('.pm-ph-screen[data-screen="over"]').dataset.won = String(team || v.winners.includes(me.id));
    const list = byId('pm-ph-standings');
    list.textContent = '';
    list.hidden = team || all.length < 2;
    for (const p of all.slice().sort((a, b) => b.count - a.count)) {
      list.append(el('li', { class: (v.winners.includes(p.id) ? 'is-winner' : '') + (p.id === me.id ? ' is-me' : '') },
        dot(p.color), el('span', { class: 'pm-ph-st-name', text: p.name }), el('span', { class: 'pm-ph-st-count', text: String(p.count) })));
    }
    byId('pm-ph-overbox').hidden = !me.line.length;
    byId('pm-ph-overlineh').textContent = t(team ? 'teamLine' : 'yourLine');
    const line = byId('pm-ph-overline');
    line.textContent = '';
    for (const c of me.line) line.append(cardEl(c));
    byId('pm-ph-overreact').hidden = !inIt;
    byId('pm-ph-again').hidden = !ph.vip;
  }

  /* ── A phone's menu ──────────────────────────────────────────────────── */

  // Behind the button at the top of every phone in the game: the way in for
  // another player, the player's own name, and the way out. The first phone
  // in runs the big screen from here as well: its answers are asked for in
  // the menu's own place, before anything that cannot be taken back.

  function openMenu() {
    if (!ph.link || !ph.v || ph.lost || ph.gone) return;
    ph.ask = null;
    byId('pm-ph-menu').showModal();
    othersShown = '';
    renderMenu();
    byId('pm-ph-menubody').scrollTop = 0;
  }

  function closeMenu() {
    ph.ask = null;
    const d = byId('pm-ph-menu');
    if (d.open) d.close();
  }

  // Said to the big screen by its remote control.
  function tellHost(what, more) {
    if (ph.link) ph.link.send(Object.assign({ t: 'host', do: what }, more || {}));
  }

  let othersShown = '';
  function renderMenu() {
    const v = ph.v;
    if (!byId('pm-ph-menu').open || !v || !v.me) return;
    const lobby = v.phase === 'lobby';
    const over = v.phase === 'over';
    const going = !lobby && !over;
    // (a question about a film that is gone, a player who has left or a game that is over is no question any more)
    const { ask: q } = ph;
    if (q && ((q.film != null && (q.film !== v.film || !(ph.host && ph.host.skip))) || (q.pid && !v.players.some((p) => p.id === q.pid)) || (q.going && !going))) ph.ask = null;
    byId('pm-ph-menubody').hidden = !!ph.ask;
    byId('pm-ph-menuask').hidden = !ph.ask;
    byId('pm-ph-menustatus').textContent = going ? phoneStatus(v) : over ? '' : phoneSettings(v);
    byId('pm-ph-menustatus').hidden = over || (lobby && ph.vip);
    byId('pm-ph-remote').hidden = !ph.vip;
    byId('pm-ph-m-door').hidden = v.players.length >= G.MAX_PLAYERS;
    if (!ph.vip) return;
    byId('pm-ph-remotegame').hidden = !going;
    byId('pm-ph-picks').hidden = !lobby;
    byId('pm-ph-r-lobby').hidden = !over;
    if (going) {
      const host = ph.host || {};
      byId('pm-ph-r-pause').textContent = t(ph.paused ? 'backGo' : 'pause');
      byId('pm-ph-r-again').disabled = ph.paused;
      byId('pm-ph-r-quiet').hidden = !host.loud;
      byId('pm-ph-r-loud').hidden = !host.loud;
      byId('pm-ph-r-quiet').disabled = !!host.muted;
      byId('pm-ph-r-loud').disabled = !host.muted && host.vol >= 100;
      byId('pm-ph-r-mute').setAttribute('aria-pressed', String(!!host.muted));
      byId('pm-ph-r-skip').disabled = !host.skip;
    }
    if (lobby) {
      segment(byId('pm-ph-pick-what'), 'pm-ph-what', WHAT_NAMES(), v.what, false);
      segment(byId('pm-ph-pick-way'), 'pm-ph-way', WAY_NAMES(), v.way, false);
      byId('pm-ph-wayhint').textContent = [t(PLAY_KEYS[v.way] + 'Hint'), ph.about ? capital(aboutText(ph.about)) + '.' : ''].join(' ');
      const team = v.way === 'team';
      byId('pm-ph-goalbox').hidden = team;
      byId('pm-ph-missesbox').hidden = !team;
      segment(byId('pm-ph-pick-goal'), 'pm-ph-goal', G.GOALS.map((n) => [n, String(n)]), v.goal, false);
      segment(byId('pm-ph-pick-misses'), 'pm-ph-misses', G.MISSES.map((n) => [n, String(n)]), v.misses, false);
    }
    // the others, for one to be taken out (drawn anew only when they have changed: a press must not lose its button)
    const others = v.players.filter((p) => p.id !== v.me.id);
    byId('pm-ph-othersh').hidden = !others.length || over;
    byId('pm-ph-others').hidden = !others.length || over;
    const now = JSON.stringify([lang, others.map((p) => [p.id, p.name, p.color, p.kind, p.online])]);
    if (now === othersShown) return;
    othersShown = now;
    const list = byId('pm-ph-others');
    list.textContent = '';
    for (const p of others) {
      const name = p.name || '…';
      list.append(el('li', { class: p.online ? '' : 'is-away', 'data-pid': p.id },
        dot(p.color), el('span', { class: 'pm-in-name', text: p.name || t('noName') }),
        el('span', { class: 'pm-in-kind', text: t(p.kind === 'local' ? 'atScreen' : p.online ? 'onPhone' : 'offline') }),
        el('button', {
          type: 'button', class: 'pm-x', 'aria-label': t('takeOut', { name }), title: t('takeOut', { name }),
          onclick: () => askInMenu({ head: t('outAsk', { name }), text: ph.v.phase === 'lobby' ? '' : t('outText'), yes: t('outYes'), pid: p.id, act: () => tellHost('out', { pid: p.id }) }),
        }, '✕')));
    }
  }

  // How far the game has come, for the menu's first line.
  function phoneStatus(v) {
    if (v.team) return t('statusTeam', { r: v.round, left: missesText(v.misses - v.team.misses) });
    return t('statusTurn', { r: v.round, goal: v.goal });
  }

  // A question in the menu's place: {head, text, yes, act}, and what it is about.
  function askInMenu(q) {
    ph.ask = q;
    byId('pm-ph-askh').textContent = q.head;
    byId('pm-ph-asktext').textContent = q.text || '';
    byId('pm-ph-ask-yes').textContent = q.yes;
    renderMenu();
    byId('pm-ph-ask-no').focus();
  }

  function answerMenu(yes) {
    const q = ph.ask;
    if (!q) return;
    ph.ask = null;
    if (yes) {
      closeMenu();
      q.act();
    } else renderMenu();
  }

  // Out of the game by choice: the player is gone from it, and can come in again.
  function leaveGame() {
    if (ph.link) ph.link.send({ t: 'bye' });
    // (over the Wi-Fi the link is let go when the word has gone)
    const { link } = ph;
    if (link && !link.relay) setTimeout(() => link.close('left'), 300);
    refused('left');
  }

  function wireMenu() {
    byId('pm-ph-menubtn').addEventListener('click', () => openMenu());
    byId('pm-ph-waitchange').addEventListener('click', () => openMenu());
    byId('pm-ph-goon').addEventListener('click', () => tellHost('go'));
    byId('pm-ph-r-pause').addEventListener('click', () => { tellHost(ph.paused ? 'go' : 'pause'); closeMenu(); });
    byId('pm-ph-r-again').addEventListener('click', () => tellHost('again'));
    byId('pm-ph-r-mute').addEventListener('click', () => tellHost('mute'));
    byId('pm-ph-r-quiet').addEventListener('click', () => tellHost('loud', { by: -1 }));
    byId('pm-ph-r-loud').addEventListener('click', () => tellHost('loud', { by: 1 }));
    byId('pm-ph-r-skip').addEventListener('click', () => {
      const { film: n } = ph.v;
      askInMenu({ head: t('skipAsk'), text: t('skipTextPh'), yes: t('skipYes'), film: n, act: () => tellHost('skip', { film: n }) });
    });
    byId('pm-ph-r-end').addEventListener('click', () => askInMenu({ head: t('endAsk'), yes: t('endGame'), going: true, act: () => tellHost('end') }));
    byId('pm-ph-r-lobby').addEventListener('click', () => { tellHost('lobby'); closeMenu(); });
    for (const key of ['what', 'way', 'goal', 'misses']) {
      byId('pm-ph-pick-' + key).addEventListener('change', (e) => {
        const to = e.target.value;
        tellHost('set', { set: { key, to: key === 'goal' || key === 'misses' ? Number(to) : to } });
      });
    }
    byId('pm-ph-m-door').addEventListener('click', () => { closeMenu(); openDoor(); });
    byId('pm-ph-m-edit').addEventListener('click', () => { closeMenu(); editMe(); });
    byId('pm-ph-m-leave').addEventListener('click', () => {
      const going = ph.v.phase !== 'lobby' && ph.v.phase !== 'over';
      askInMenu({ head: t('leaveAsk'), text: going ? t('leaveText') : '', yes: t('leaveYes'), act: leaveGame });
    });
    byId('pm-ph-ask-no').addEventListener('click', () => answerMenu(false));
    byId('pm-ph-ask-yes').addEventListener('click', () => answerMenu(true));
    // the ways on from a screen that has no other
    document.querySelectorAll('.pm-ph-ways [data-way]').forEach((b) => {
      const code = b.dataset.way === 'code';
      if (code && !N.relayAddress()) b.hidden = true;
      b.addEventListener('click', () => {
        if (!code) { bigScreen(); return; }
        giveUp();
        toCode('', '');
      });
    });
    byId('pm-ph-comein').addEventListener('click', () => location.reload());
  }

  // (this device is to be the big screen after all: the page without a code)
  function bigScreen() {
    try { history.replaceState(null, '', location.pathname + location.search); } catch (e) { location.hash = ''; }
    location.reload();
  }

  function editMe() {
    ph.editing = true;
    renderPhone();
    byId('pm-ph-nameinput').focus();
  }

  /* ── A phone that lets others in ─────────────────────────────────────── */

  const DOOR_WHY = { 'too old': 'doorOld', taken: 'doorTaken', 'another room': 'doorOther', 'no contact': 'doorNoContact', refused: 'doorNoContact' };

  function openDoor() {
    if (door.open || !ph.link || ph.lost || !ph.v) return;
    door.open = true;
    door.note = '';
    door.kind = '';
    door.last = '';
    door.room = ph.room;
    byId('pm-door').showModal();
    renderDoor();
    // by the room's code: the code and its letters, with nothing to ask for and nothing to read
    if (door.room) return;
    // the game sends a code to show, the same one while it is fresh
    const ask = () => { if (ph.link) ph.link.send({ t: 'door', on: true }); };
    ask();
    door.timer = setInterval(ask, DOOR_ASK_MS);
    doorCam();
  }

  function closeDoor() {
    if (!door.open) return;
    door.open = false;
    clearInterval(door.timer);
    if (door.reader) door.reader.stop();
    door.cam = 'off';
    if (ph.link && !door.room) ph.link.send({ t: 'door', on: false });
    door.room = '';
    const d = byId('pm-door');
    if (d.open) d.close();
  }

  function doorNote(text, kind) {
    door.note = text;
    door.kind = kind || '';
    renderDoor();
  }

  // The phone's camera, at the back where it has one, looks for the new
  // phone's code.
  async function doorCam() {
    if (!door.reader) door.reader = new Reader(byId('pm-door-video'), { facing: 'environment', onText: doorRead });
    if (door.cam === 'on' || door.cam === 'starting') return;
    door.cam = 'starting';
    doorNote('');
    const s = await door.reader.start();
    if (!door.open) { door.reader.stop(); return; }
    if (s === 'off') return;
    door.cam = s;
    doorNote(s === 'denied' ? t('doorCamDenied') : s === 'none' ? t('doorCamNone') : '', 'bad');
  }

  // A code the camera read: a phone's answer is passed on to the game; a
  // code to join by (the camera is on the wrong code) is told to be one.
  async function doorRead(text) {
    const now = Date.now();
    if (text === door.last && now - door.lastAt < 6000) return;
    door.last = text;
    door.lastAt = now;
    const c = N.carried(text);
    if (!c || !door.open || !ph.link) return;
    if (c.info.kind !== 'a') { doorNote(t('doorJoin'), 'bad'); return; }
    doorNote(t('doorGot'), 'busy');
    ph.link.send({ t: 'relay', text: c.packed });
  }

  function renderDoor() {
    if (!door.open) return;
    const room = door.room;
    const url = room ? joinBase() + '#r=' + room : door.url;
    const box = byId('pm-door-qr');
    if (!url) {
      box.textContent = '';
      box.dataset.url = '';
    } else if (box.dataset.url !== url) {
      box.innerHTML = CY_QR.svg(CY_QR.encode(url, { level: 'M' }), { border: 3, label: t('doorStep1') });
      box.dataset.url = url;
    }
    byId('pm-door-body').dataset.way = room ? 'room' : 'direct';
    byId('pm-door-camstep').hidden = !!room;
    byId('pm-door-codestep').hidden = !room;
    if (room) {
      orGoTo(byId('pm-door-codetext'), 'doorRoom');
      byId('pm-door-code').textContent = room;
      return;
    }
    const cam = door.cam;
    byId('pm-door-camview').hidden = cam !== 'on' && cam !== 'starting';
    byId('pm-door-camon').hidden = cam === 'on' || cam === 'starting';
    const n = byId('pm-door-note');
    n.textContent = door.note || (!door.url ? t('doorWait') : cam === 'on' ? t('doorReady') : cam === 'starting' ? t('camStarting') : t('camWhy'));
    n.dataset.kind = door.note ? door.kind : '';
  }

  let phoneWired = false;
  function wirePhone() {
    if (phoneWired) return;
    phoneWired = true;
    byId('pm-ph-copy').addEventListener('click', () => {
      copyLink(ph.answerLink, byId('pm-ph-linktext'), (ok) => {
        ph.copied = true;
        connNote(t(ok ? 'copied' : 'copyFailed'));
      });
    });
    byId('pm-ph-send').addEventListener('click', () => sendLink());
    byId('pm-ph-nameform').addEventListener('submit', (e) => {
      e.preventDefault();
      const n = G.cleanName(byId('pm-ph-nameinput').value);
      if (!n) { byId('pm-ph-nameinput').focus(); return; }
      ph.me.name = n;
      ph.editing = false;
      savePhone();
      if (ph.link) ph.link.send({ t: 'name', name: n });
      // shown at once: the game's word for it follows
      if (ph.v && ph.v.me) { ph.v.me.name = n; renderPhone(); }
    });
    byId('pm-ph-nameout').addEventListener('click', () => {
      if (!ph.editing) { leaveGame(); return; }
      ph.editing = false;
      renderPhone();
      const back = byId(ph.screen === 'wait' ? 'pm-ph-edit' : 'pm-ph-menubtn');
      if (back.getClientRects().length) back.focus();
    });
    byId('pm-ph-edit').addEventListener('click', () => editMe());
    wireMenu();
    byId('pm-ph-help').addEventListener('click', () => openHelp());
    byId('pm-ph-helpbtn').addEventListener('click', () => openHelp());
    reactButtons(byId('pm-ph-react'));
    reactButtons(byId('pm-ph-overreact'));
    byId('pm-ph-replay').addEventListener('click', () => act('replay'));
    byId('pm-ph-other').addEventListener('click', () => act('other'));
    byId('pm-ph-halve').addEventListener('click', () => act('halve'));
    byId('pm-ph-reveal').addEventListener('click', () => act('reveal'));
    byId('pm-ph-start').addEventListener('click', meant(() => { if (ph.link) ph.link.send({ t: 'start' }); }));
    byId('pm-ph-again').addEventListener('click', meant(() => { if (ph.link) ph.link.send({ t: 'again' }); }));
    byId('pm-ph-door').addEventListener('click', () => openDoor());
    byId('pm-door-camon').addEventListener('click', () => doorCam());
    byId('pm-ph-retry').addEventListener('click', () => location.reload());
    byId('pm-ph-codeform').addEventListener('submit', (e) => {
      e.preventDefault();
      joinTyped(byId('pm-ph-code'), byId('pm-ph-codenote'));
    });
    byId('pm-ph-lock').addEventListener('click', () => {
      const v = ph.v;
      if (!v || !v.cur) return;
      // the place is said again with the press: the first telling may still be on its way
      if (ph.sel != null) act('pick', { slot: ph.sel });
      const y = byId('pm-ph-year').value;
      if (v.tickets) act('guess', { year: /^\d{4}$/.test(y) ? Number(y) : null });
      act('lock');
    });
    byId('pm-ph-swap').addEventListener('click', meant(() => act('swap')));
    byId('pm-ph-pass').addEventListener('click', meant(() => act('pass')));
    byId('pm-ph-doubt').addEventListener('click', () => { if (ph.dsel != null) act('doubt', { slot: ph.dsel }); });
    byId('pm-ph-next').addEventListener('click', meant(() => act('next')));
    byId('pm-ph-year').addEventListener('input', (e) => {
      const digits = e.target.value.replace(/\D/g, '').slice(0, 4);
      if (digits !== e.target.value) e.target.value = digits;
      act('guess', { year: digits.length === 4 ? Number(digits) : null });
    });
  }

  /* ── A phone's link opened in a browser ──────────────────────────────── */

  // A phone's link opened in a browser (premiar.html#a=...): its handshake
  // is handed to the game's tab in the same browser, which says what
  // became of it. With no game there, the link is shown, to be taken to
  // the browser that has one.
  const PASS_WHY = { 'too old': 'passOld', taken: 'passTaken', 'no contact': 'passNoContact', refused: 'passNoContact' };

  function startPass() {
    byId('pm-tv').hidden = true;
    byId('pm-ph').hidden = false;
    const c = N.carried(location.hash);
    if (!c || c.info.kind !== 'a') { show('bad'); return; }
    show('pass');
    const note = byId('pm-ph-passnote');
    const tell = (key, kind) => {
      note.setAttribute('data-t', key);
      note.textContent = t(key);
      note.dataset.kind = kind || '';
    };
    const noGame = () => {
      tell('passNoGame', 'bad');
      const link = joinBase() + '#a=' + c.packed;
      const field = byId('pm-ph-passlink');
      field.value = link;
      field.hidden = false;
      const copy = byId('pm-ph-passcopy');
      copy.hidden = false;
      copy.addEventListener('click', () => copyLink(link, field, () => { field.hidden = false; }));
    };
    tell('passSending');
    if (typeof BroadcastChannel === 'undefined') { noGame(); return; }
    const bc = new BroadcastChannel('premiar');
    let heard = false;
    bc.onmessage = (e) => {
      const d = e.data;
      if (!d || d.text !== c.packed) return;
      if (d.t === 'taking') {
        if (!heard) tell('passTaking');
        heard = true;
      } else if (d.t === 'took' && d.why !== 'again') {
        heard = true;
        tell(d.ok ? 'passDone' : PASS_WHY[d.why] || 'passOld', d.ok ? 'good' : 'bad');
      }
    };
    // said a few times: the game's tab may be busy, or just opening
    let n = 0;
    const post = () => {
      if (heard) return;
      if (n++ >= 6) { noGame(); return; }
      bc.postMessage({ t: 'answer', text: c.packed });
      setTimeout(post, 600);
    };
    post();
  }

  /* ── What no one foresaw ─────────────────────────────────────────────── */

  // Something went wrong in the game's own scripts. The page may go on as if
  // nothing had happened, or not: it says so, once, and what is lost by
  // opening it anew (nothing). What a browser's extensions do in the page is
  // not the game's.
  const ours = (where) => /\/(?:premiar\/js\/premiar|cyklar\/js\/cyklar)/.test(String(where || ''));
  let oopsed = false;

  function oops() {
    if (oopsed) return;
    oopsed = true;
    const kept = role === 'tv' && !!tv.m && underWay() && tv.written;
    window.premiarOops(t(kept ? 'oopsKept' : role === 'phone' ? 'oopsPhone' : 'oops'), true);
  }

  function watchFaults() {
    window.addEventListener('error', (e) => { if (ours(e.filename)) oops(); });
    window.addEventListener('unhandledrejection', (e) => { if (e.reason && ours(e.reason.stack)) oops(); });
  }

  /* ── The start ───────────────────────────────────────────────────────── */

  function init() {
    watchFaults();
    document.querySelectorAll('[data-how]').forEach((box) => box.append(byId('pm-how-tpl').content.cloneNode(true)));
    applyWords();
    window.addEventListener('click', onlyMeant, true);
    window.addEventListener('keydown', heldKey, true);
    const h = location.hash;
    if (/^#[jr]=/.test(h)) role = 'phone';
    else if (/^#a=/.test(h)) role = 'pass';
    else role = 'tv';
    root.classList.toggle('pm-phone', role !== 'tv');
    if (role === 'phone') startPhone();
    else if (role === 'pass') startPass();
    else startTv();
    // (the lock goes when the page is out of sight)
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && awake.wanted) keepAwake(); });
    // another code scanned into the same tab changes only what follows the
    // # of the address: the page is opened anew for it, unless it runs a game
    window.addEventListener('hashchange', () => {
      if (role !== 'tv' && /^#[jar]=/.test(location.hash)) location.reload();
    });
  }

  /* ── For the tests ───────────────────────────────────────────────────── */

  function inspect() {
    if (role !== 'tv') {
      return {
        role,
        screen: ph.screen,
        connected: !!(ph.link && ph.link.open),
        lost: ph.lost,
        gone: ph.gone,
        answer: byId('pm-ph-qr').dataset.answer || '',
        link: ph.answerLink || '',
        viaPhone: !!(ph.guest && ph.guest.door),
        pid: ph.me && ph.me.pid,
        vip: ph.vip,
        v: ph.v,
        sel: ph.sel,
        dsel: ph.dsel,
        door: { open: door.open, url: door.url, room: door.room, cam: door.cam, note: door.note, kind: door.kind },
        code: ph.code,
        room: ph.room,
        relay: ph.relay ? ph.relay.state : '',
        away: !byId('pm-ph-away').hidden,
        paused: ph.paused,
        host: ph.host,
        ask: !!ph.ask,
        clock: ph.clock,
        pic: ph.pic,
        pass: byId('pm-ph-passnote').getAttribute('data-t') || '',
        lang,
      };
    }
    const m = tv.m;
    const c = m.cur;
    const v = video();
    return {
      role,
      phase: m.phase,
      round: m.round,
      turn: m.turn,
      order: m.order.slice(),
      film: m.film,
      shown: m.shown,
      deck: m.deck.length,
      joinUrl: tv.joinUrl,
      offer: tv.host && tv.host.current ? tv.host.current.packed : '',
      cam: tv.camState,
      camNote: tv.camNote,
      way: tv.way,
      room: tv.room,
      relay: tv.relay ? tv.relay.state : '',
      held: [...tv.held.keys()],
      links: [...tv.links.keys()],
      settings: Object.assign({}, m.settings),
      players: m.players.map((p) => ({
        id: p.id, name: p.name, kind: p.kind, color: p.color, online: p.online, tickets: p.tickets,
        line: p.line.map((x) => ({ id: x.id, y: x.y, t: x.t })),
      })),
      cur: c ? {
        who: c.who, card: c.card ? { id: c.card.id, y: c.card.y, t: c.card.t } : null, slot: c.slot, year: c.year, locked: c.locked,
        swaps: c.swaps, doubts: c.doubts.slice(), passed: c.passed.slice(), result: c.result, out: c.out.slice(), tips: c.tips.slice(),
        picks: c.picks ? c.picks.map((h) => Object.assign({}, h)) : null,
      } : null,
      team: m.team ? { misses: m.team.misses, tickets: m.team.tickets, line: m.team.line.map((x) => ({ id: x.id, y: x.y, t: x.t })) } : null,
      log: m.log.map((e) => ({ id: e.card.id, who: e.who, got: e.got.slice(), exact: e.exact.slice(), away: e.away })),
      winners: m.winners.slice(),
      here: placeHere(),
      herePid: herePid(),
      armed: tv.armed,
      clock: tv.clock ? Object.assign({}, tv.clock) : null,
      doubtLeft: tv.clock && tv.clock.kind === 'doubt' ? tv.clock.left : 0,
      pic: picNow(),
      kept: tv.kept ? tv.kept.id : '',
      gameId: tv.gameId,
      struck: tv.struck.slice(),
      best: Object.assign({}, tv.best),
      wins: [...winsNow()],
      solo: tv.solo,
      reacts: [...tv.reacts].map(([pid, r]) => [pid, r.k]),
      rejoin: tv.rejoin,
      paused: tv.paused,
      recent: tv.recent.length,
      video: {
        state: film.state, id: film.id, src: v.getAttribute('src') || '', time: screen().time(), duration: screen().duration(),
        paused: v.paused, muted: v.muted, volume: film.volume, loud: v.volume, released: film.released, fails: film.fails, slow: film.slow, limit: film.id != null ? limitOf() : 0,
        pre: ahead.card ? ahead.card.id : null, ready: spare().readyState, kind: screen() === tube ? 'yt' : 'film', on: tube.on, late: film.late, begun: film.begun,
      },
      lang,
    };
  }

  const test = {
    base: null,          // the address a code leads to, instead of the page's own
    seed: null,
    cards: null,         // the films to play with, instead of the deck's
    noDetector: false,
    noPreload: false,
    noAsk: false,        // end the game without asking
    holdClock: false,    // no time runs, neither to doubt nor to place
    slowMs: 0,
    stallMs: 0,
    aheadMs: 0,
    curtainMs: null,
    slipMs: null,
    blockMs: 0,
    faceMs: 0,
    YT: null,            // stands in for YouTube's player script: an object with a Player
    read: (text) => readCode(text),
    paste: (text) => pasteCode(text),
    tv: () => tv,
    ph: () => ph,
    film: () => film,
    ahead: () => ahead,
    sync: () => afterChange(),   // after a test has changed the match by hand
    gameCards: () => gameCards(),
    words: () => WORDS,
    songWords: () => SONG_WORDS,
    tube: () => tube,
    missed: [],          // texts asked for that do not exist
    fault: () => { setTimeout(() => { throw new Error('a fault made by a test'); }); },
  };

  return { init, inspect, test, t };
})();
