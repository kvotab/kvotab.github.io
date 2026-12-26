/* ==========================================================================
   PIANO - RIGHT AND WRONG, STARS, POINTS AND DAYS IN A ROW

   The rules of piano.html, apart from the page, so they can be tested in
   Node (piano/tests):

     createWait    a melody played at the player's own pace: the page waits
                   for the right key before it moves on;
     createTempo   a melody played in time: each note has its moment, and a
                   window around it;
     stars         one to three, from the share played right;
     blank, validate, merge
                   what is remembered between visits, checked when it is read,
                   and two of them made into one;
     finishLesson, finishSong, finishReview, finishGame
                   what a lesson, a song, a repetition or a game leaves
                   behind: points per day, the days in a row, stars, records,
                   the notes missed, badges.

   A heard note is { midi, source, t, again }: source 'mic', 'midi',
   'screen' or 'keys', t the moment it was struck on the page's clock, again
   true when the microphone heard the sounding key struck once more.

   Nothing here is hard on the player: a lesson cannot be failed, a wrong
   key costs one mark however many times it is pressed, and the days in a
   row only ever say how many - a missed day starts the count again at one,
   without a word about it.
   ========================================================================== */

const PN_GAME = (() => {
  'use strict';

  /* ── Is it the right key ──────────────────────────────────────────────── */

  function matches(expected, heard, opts) {
    if (!heard || expected === null || expected === undefined) return false;
    if (heard.midi === expected) return true;
    return !!(opts && opts.anyOctave) && heard.source === 'mic' && (heard.midi - expected) % 12 === 0
      && Math.abs(heard.midi - expected) <= 24;
  }

  /* ── At the player's own pace ─────────────────────────────────────────── */

  /* A piano string rings on after the key: the microphone may hear the
     note just played once more. Within this long, that is not a wrong key. */
  const RING_MS = 700;
  /* After this many wrong keys on one note the page shows which key it is. */
  const HINT_AFTER = 2;

  /**
   * midis: the keys to play, in order. hear(note) returns
   * { kind: 'right' | 'wrong' | 'ignore', index, expected, showHint, done }.
   */
  function createWait(midis, opts) {
    const o = opts || {};
    let i = 0;
    let wrongHere = 0;
    let lastRight = null;
    let lastWrong = null;
    const missed = new Set();

    function hear(note) {
      if (i >= midis.length) return { kind: 'ignore', index: i, expected: null, done: true };
      const expected = midis[i];
      if (matches(expected, note, o)) {
        lastRight = { midi: expected, t: note.t };
        lastWrong = null;
        const index = i;
        i++;
        wrongHere = 0;
        return { kind: 'right', index, expected, done: i >= midis.length };
      }
      if (note.source === 'mic') {
        // The note just played right, heard once more: its string rings on,
        // and strings not quite in unison swell and fade like a new strike.
        if (lastRight && matches(lastRight.midi, note, o) && (note.again || note.t - lastRight.t < RING_MS)) {
          return { kind: 'ignore', index: i, expected, done: false };
        }
        if (lastWrong && lastWrong.midi === note.midi && note.t - lastWrong.t < RING_MS) {
          lastWrong.t = note.t;
          return { kind: 'ignore', index: i, expected, done: false };
        }
      }
      lastWrong = { midi: note.midi, t: note.t };
      wrongHere++;
      missed.add(i);
      return { kind: 'wrong', index: i, expected, showHint: wrongHere >= HINT_AFTER, done: false };
    }

    return {
      hear,
      index: () => i,
      expected: () => (i < midis.length ? midis[i] : null),
      done: () => i >= midis.length,
      total: midis.length,
      mistakes: () => missed.size,
      /* The share of the notes played right the first time. */
      accuracy: () => (midis.length ? 1 - missed.size / midis.length : 1),
    };
  }

  /* ── In time ──────────────────────────────────────────────────────────── */

  /* How far from its moment a note may come, in beats and in seconds: wide
     at a slow tempo, never so narrow that a child's hand cannot find it. */
  const WINDOW = Object.freeze({ beats: 0.45, min: 0.26, max: 0.5 });

  /**
   * notes: [{ midi, start }] with start in beats, rests left out. bpm the
   * tempo. hear(note, seconds) takes the time since the first note's
   * moment (negative during the count-in) and returns
   * { kind: 'hit', index, offset } or { kind: 'extra' }.
   */
  function createTempo(notes, bpm, opts) {
    const o = opts || {};
    const beat = 60 / bpm;
    const first = notes.length ? notes[0].start : 0;
    const times = notes.map(n => (n.start - first) * beat);
    const win = Math.max(WINDOW.min, Math.min(WINDOW.max, WINDOW.beats * beat));
    const state = notes.map(() => null);     // null waiting, number hit (its offset), false missed

    function hear(note, t) {
      let best = -1;
      for (let j = 0; j < notes.length; j++) {
        if (state[j] !== null) continue;
        if (Math.abs(t - times[j]) > win) continue;
        if (!matches(notes[j].midi, note, o)) continue;
        if (best < 0 || Math.abs(t - times[j]) < Math.abs(t - times[best])) best = j;
      }
      if (best < 0) return { kind: 'extra' };
      state[best] = t - times[best];
      return { kind: 'hit', index: best, offset: state[best] };
    }

    /* The notes whose moment has gone by unplayed, as of t: marked missed. */
    function sweep(t) {
      const gone = [];
      for (let j = 0; j < notes.length; j++) {
        if (state[j] === null && t - times[j] > win) { state[j] = false; gone.push(j); }
      }
      return gone;
    }

    function result() {
      const hits = state.filter(s => typeof s === 'number');
      return {
        hits: hits.length,
        total: notes.length,
        accuracy: notes.length ? hits.length / notes.length : 1,
        /* Positive: the player comes after the beat. */
        late: hits.length ? hits.reduce((a, b) => a + b, 0) / hits.length : 0,
      };
    }

    return {
      hear, sweep, result, times, window: win, beat,
      length: (notes.length ? times[times.length - 1] : 0),
      state: () => state.slice(),
    };
  }

  function stars(accuracy) {
    return accuracy >= 0.9 ? 3 : accuracy >= 0.7 ? 2 : 1;
  }

  /* ── Days ─────────────────────────────────────────────────────────────── */

  /* The player's own day, not Greenwich's: 2026-11-19. */
  function dayKey(date) {
    const d = date || new Date();
    const p = n => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
  }

  function addDays(key, n) {
    const [y, m, d] = key.split('-').map(Number);
    return dayKey(new Date(y, m - 1, d + n, 12));
  }

  const DAY = /^\d{4}-\d{2}-\d{2}$/;

  /* ── What is remembered ───────────────────────────────────────────────── */

  const SETTINGS = Object.freeze({
    names: 'h',          // 'h': C D E F G A H, 'b': C D E F G A B
    letters: 'auto',     // letters under the notes: 'auto' (as the lesson says), 'always', 'never'
    keyNames: true,      // names on the keys of the picture
    sound: true,         // the page's own sounds
    tick: true,          // the beat is heard, not only seen
    goal: 40,            // points a day
    anyOctave: false,    // the microphone: the right note in another octave counts
    openAll: false,      // every lesson open
    mic: false,          // listen at once when a lesson starts
    songLetters: null,   // letters under a song's notes: null as `letters` has it, true, false
    midi: false,         // a MIDI keyboard has been connected: look for it again
  });

  function blank() {
    return {
      v: 1,
      xp: 0,
      days: {},                       // day -> points that day
      streak: { count: 0, last: null, best: 0 },
      lessons: {},                    // id -> { stars, times }
      at: null,                       // the lesson finished last
      songs: {},                      // id -> { stars, best, times, top, hard, key }: see finishSong
      skill: {},                      // 't67' -> { s, n, day }: how well a note is read (piano-train.js)
      best: {},                       // game -> the best score
      review: { last: null, times: 0 },   // the day's repetition
      notes: 0,                       // keys played right, in all
      badges: {},                     // id -> the day it was earned
      flags: {},                      // small facts the badges ask about
      own: [],                        // the player's own songs
      tune: 0,                        // how the piano is tuned, in cents from 440 Hz
      loudness: null,                 // how loud it comes in through this microphone: piano-ear.js's loudness()
      settings: Object.assign({}, SETTINGS),
      // mark, ownMark: the family link's (piano-family.js), once the store has been shared. Never in a link or a file.
    };
  }

  /* The games of the practice tab that keep a record. */
  const GAMES = Object.freeze(['chase', 'chaseBass', 'copy', 'ear']);
  /* The player's own songs: as many as this are kept. A family has them in
     common, so that there is room for those of several. */
  const MOST_OWN = 200;
  /* The same song changed in two places: both are kept, and this is what the
     one that has to give way is called. */
  const second = title => `${title.slice(0, 56)} (2)`;

  const count = (v, max) => (Number.isFinite(v) && v >= 0 ? Math.min(max, Math.floor(v)) : 0);
  const isObject = v => !!v && typeof v === 'object' && !Array.isArray(v);

  /* Whatever was stored, made into a store that the page can trust. */
  function validate(raw) {
    const s = blank();
    if (!isObject(raw)) return s;
    for (const k of ['mark', 'ownMark']) if (typeof raw[k] === 'string' && raw[k] && raw[k].length <= 80) s[k] = raw[k];
    s.xp = count(raw.xp, 1e7);
    s.notes = count(raw.notes, 1e8);
    if (isObject(raw.days)) {
      for (const k of Object.keys(raw.days).filter(d => DAY.test(d)).sort().slice(-400)) s.days[k] = count(raw.days[k], 1e5);
    }
    if (isObject(raw.streak)) {
      s.streak.last = typeof raw.streak.last === 'string' && DAY.test(raw.streak.last) ? raw.streak.last : null;
      s.streak.count = s.streak.last ? count(raw.streak.count, 1e5) : 0;
      s.streak.best = Math.max(s.streak.count, count(raw.streak.best, 1e5));
    }
    for (const [from, to] of [[raw.lessons, s.lessons], [raw.songs, s.songs]]) {
      if (!isObject(from)) continue;
      for (const k of Object.keys(from).slice(0, 500)) {
        const e = from[k];
        if (!isObject(e) || !/^[\w-]{1,40}$/.test(k)) continue;
        to[k] = { stars: Math.max(0, Math.min(3, count(e.stars, 3))), times: count(e.times, 1e6) };
        if (Number.isFinite(e.best)) to[k].best = Math.max(0, Math.min(1, e.best));
        if (to !== s.songs) continue;
        if (count(e.top, 100)) to[k].top = count(e.top, 100);
        if (Array.isArray(e.hard) && Number.isInteger(e.key)) {
          const hard = [...new Set(e.hard.filter(i => Number.isInteger(i) && i >= 0 && i < 2000))].sort((a, b) => a - b).slice(0, 400);
          if (hard.length) { to[k].hard = hard; to[k].key = e.key; }
        }
      }
    }
    if (typeof raw.at === 'string' && /^[\w-]{1,40}$/.test(raw.at)) s.at = raw.at;
    if (isObject(raw.skill)) {
      for (const k of Object.keys(raw.skill).filter(x => /^[tb]\d{2,3}$/.test(x)).slice(0, 200)) {
        const e = raw.skill[k];
        if (!isObject(e) || !Number.isFinite(e.s) || typeof e.day !== 'string' || !DAY.test(e.day)) continue;
        s.skill[k] = { s: Math.max(0, Math.min(1, e.s)), n: count(e.n, 1e6), day: e.day };
      }
    }
    if (isObject(raw.best)) for (const k of GAMES) if (count(raw.best[k], 1e4)) s.best[k] = count(raw.best[k], 1e4);
    if (isObject(raw.review)) {
      s.review.last = typeof raw.review.last === 'string' && DAY.test(raw.review.last) ? raw.review.last : null;
      s.review.times = count(raw.review.times, 1e6);
    }
    for (const [from, to] of [[raw.badges, s.badges], [raw.flags, s.flags]]) {
      if (!isObject(from)) continue;
      for (const k of Object.keys(from).slice(0, 200)) {
        if (/^[\w-]{1,40}$/.test(k)) to[k] = typeof from[k] === 'string' ? from[k].slice(0, 10) : from[k] === true ? true : count(from[k], 1e6);
      }
    }
    if (Array.isArray(raw.own)) {
      for (const e of raw.own.slice(0, MOST_OWN)) {
        if (!isObject(e) || typeof e.text !== 'string' || typeof e.title !== 'string') continue;
        let id = typeof e.id === 'string' && /^own-\w{1,20}$/.test(e.id) ? e.id : '';
        for (let n = s.own.length + 1; !id || s.own.some(x => x.id === id); n++) id = `own-${n}`;
        s.own.push({
          id,
          title: e.title.slice(0, 60),
          text: e.text.slice(0, 4000),
          time: e.time === 3 ? 3 : 4,
          pickup: [0, 0.5, 1, 1.5, 2, 3].includes(e.pickup) ? e.pickup : 0,
          bpm: Number.isFinite(e.bpm) ? Math.max(40, Math.min(160, Math.round(e.bpm))) : 90,
          own: true,
        });
      }
    }
    s.tune = Number.isFinite(raw.tune) ? Math.max(-50, Math.min(50, raw.tune)) : 0;
    const L = raw.loudness;
    if (isObject(L) && Number.isFinite(L.floor) && L.floor > 0 && L.floor <= 0.01 && Number.isFinite(L.typical) && L.typical >= 0 && L.typical < 1) {
      s.loudness = { floor: L.floor, typical: L.typical };
    }
    if (isObject(raw.settings)) {
      const t = raw.settings;
      if (t.names === 'h' || t.names === 'b') s.settings.names = t.names;
      if (['auto', 'always', 'never'].includes(t.letters)) s.settings.letters = t.letters;
      if ([20, 40, 60].includes(t.goal)) s.settings.goal = t.goal;
      for (const k of ['keyNames', 'sound', 'tick', 'anyOctave', 'openAll', 'mic', 'songLetters', 'midi']) {
        if (typeof t[k] === 'boolean') s.settings[k] = t[k];
      }
    }
    return s;
  }

  /* The longest run of days with points, and the one the last day ends; end:
     the days after this one do not count. */
  function runs(days, end) {
    let best = 0;
    let n = 0;
    let last = null;
    for (const d of Object.keys(days).filter(k => days[k] > 0 && !(end && k > end)).sort()) {
      n = last && addDays(last, 1) === d ? n + 1 : 1;
      last = d;
      best = Math.max(best, n);
    }
    return { last, count: n, best };
  }

  /* The days in a row of two devices, as one: days has the points of both.
     It ends where the later of them ends, and goes back from there as far as
     the two rows and the joined days do without a gap. A day after that is one
     from a clock that was ahead. */
  function joinStreaks(a, b, days) {
    const run = runs(days, [a.last, b.last].filter(Boolean).sort().pop());
    const rows = [a, b, run].filter(x => x.last).sort((x, y) => (x.last < y.last ? 1 : x.last > y.last ? -1 : 0));
    const last = rows.length ? rows[0].last : null;
    let count = 0;
    for (const x of rows) {
      const before = Math.round((Date.parse(last) - Date.parse(x.last)) / 864e5);   // days from its end to the end
      if (before <= count) count = Math.max(count, before + x.count);
    }
    return { count, last, best: Math.max(a.best, b.best, count, run.best) };
  }

  /**
   * What two devices remember, as one: of each thing the better, so that
   * nothing is lost and doing it twice changes nothing. mine keeps its
   * settings, its marks, and how the piano sounds in its microphone; both are
   * validated stores and neither is changed.
   */
  function merge(mine, other) {
    const s = validate(JSON.parse(JSON.stringify(mine)));
    const o = validate(JSON.parse(JSON.stringify(other)));
    for (const d of Object.keys(o.days)) s.days[d] = Math.max(s.days[d] || 0, o.days[d]);
    // Points won on different days, on two devices, are all somebody's own.
    s.xp = Math.max(s.xp, o.xp, Object.values(s.days).reduce((a, b) => a + b, 0));
    s.notes = Math.max(s.notes, o.notes);
    s.streak = joinStreaks(s.streak, o.streak, s.days);
    for (const k of Object.keys(o.lessons)) {
      const a = s.lessons[k];
      const b = o.lessons[k];
      s.lessons[k] = a ? { stars: Math.max(a.stars, b.stars), times: Math.max(a.times, b.times) } : b;
    }
    for (const k of Object.keys(o.songs)) {
      const a = s.songs[k];
      const b = o.songs[k];
      // The notes missed are those of the one played more.
      s.songs[k] = a ? Object.assign({}, b.times > a.times ? b : a, { stars: Math.max(a.stars, b.stars), times: Math.max(a.times, b.times), best: Math.max(a.best || 0, b.best || 0) }) : b;
      const top = Math.max((a && a.top) || 0, b.top || 0);
      if (top) s.songs[k].top = top;
    }
    for (const k of Object.keys(o.skill)) if (!s.skill[k] || o.skill[k].n > s.skill[k].n) s.skill[k] = o.skill[k];
    for (const k of Object.keys(o.best)) s.best[k] = Math.max(s.best[k] || 0, o.best[k]);
    for (const k of Object.keys(o.badges)) if (!s.badges[k] || o.badges[k] < s.badges[k]) s.badges[k] = o.badges[k];
    for (const k of Object.keys(o.flags)) s.flags[k] = s.flags[k] || o.flags[k];
    if (!s.at || (o.at && Object.keys(o.lessons).length > Object.keys(mine.lessons).length)) s.at = o.at;
    s.review.times = Math.max(s.review.times, o.review.times);
    if (o.review.last && (!s.review.last || o.review.last > s.review.last)) s.review.last = o.review.last;
    for (const e of o.own) {
      const same = s.own.find(x => x.title === e.title && x.text === e.text);
      if (same) continue;
      // Two different songs may have been given one id on two devices.
      let id = e.id;
      if (s.own.some(x => x.id === id)) {
        if (s.own.some(x => x.id === id && x.title === e.title)) continue;
        for (let k = 2; s.own.some(x => x.id === id); k++) id = `${e.id.slice(0, 20)}_${k}`;
      }
      if (s.own.length < MOST_OWN) s.own.push(Object.assign({}, e, { id }));
    }
    return s;
  }

  /* The row that ends today, or before. A day after today is from a clock that
     was ahead, and does not count. Where the days show a longer row than was
     counted, the clock was wrong when it was counted. */
  function rowOf(store, today) {
    const shown = runs(store.days, today);
    return store.streak.last > today || shown.count > store.streak.count ? shown : store.streak;
  }
  /* The days in a row as of today: a count that ended before yesterday is over. */
  function streakNow(store, today) {
    const { last, count: n } = rowOf(store, today);
    if (!last) return 0;
    return last === today || last === addDays(today, -1) ? n : 0;
  }

  /* The last seven days, oldest first: { day, xp, met }. */
  function week(store, today) {
    const out = [];
    for (let k = -6; k <= 0; k++) {
      const day = addDays(today, k);
      const xp = store.days[day] || 0;
      out.push({ day, xp, met: xp >= store.settings.goal });
    }
    return out;
  }

  /* Level n needs 60 points more than level n - 1 did: 0, 60, 180, 360 ... */
  function level(xp) {
    let n = 1;
    let floor = 0;
    while (xp >= floor + 60 * n) { floor += 60 * n; n++; }
    return { level: n, into: xp - floor, need: 60 * n };
  }

  function totalStars(store) {
    let n = 0;
    for (const k of Object.keys(store.lessons)) n += store.lessons[k].stars;
    return n;
  }

  /* ── Badges ───────────────────────────────────────────────────────────── */

  /*
     Each badge: what it is called, how it is earned (the text under a badge
     not yet earned), its picture and the test. `ctx` is { store, xmas } -
     xmas the number of Christmas songs whose concert has been played.
  */
  const BADGES = [
    { id: 'first', title: 'Första lektionen', how: 'Klara din första lektion', icon: 'note', test: c => Object.keys(c.store.lessons).length >= 1 },
    { id: 'real', title: 'Riktigt piano', how: 'Klara en lektion på ett riktigt piano', icon: 'mic', test: c => !!c.store.flags.real },
    { id: 'three', title: 'Tre stjärnor', how: 'Få tre stjärnor på en lektion', icon: 'star', test: c => Object.values(c.store.lessons).some(l => l.stars === 3) },
    { id: 'goal', title: 'Dagens mål', how: 'Nå dagens mål', icon: 'target', test: c => Object.values(c.store.days).some(x => x >= c.store.settings.goal) },
    { id: 'streak3', title: 'Tre dagar i rad', how: 'Spela tre dagar i rad', icon: 'flame', test: c => c.store.streak.best >= 3 },
    { id: 'streak7', title: 'En hel vecka', how: 'Spela sju dagar i rad', icon: 'flame', test: c => c.store.streak.best >= 7 },
    { id: 'streak14', title: 'Två veckor', how: 'Spela fjorton dagar i rad', icon: 'flame', test: c => c.store.streak.best >= 14 },
    { id: 'streak24', title: 'Julkalendern', how: 'Spela tjugofyra dagar i rad', icon: 'gift', test: c => c.store.streak.best >= 24 },
    { id: 'notes100', title: 'Hundra toner', how: 'Spela 100 toner rätt', icon: 'keys', test: c => c.store.notes >= 100 },
    { id: 'notes1000', title: 'Tusen toner', how: 'Spela 1 000 toner rätt', icon: 'keys', test: c => c.store.notes >= 1000 },
    { id: 'notes5000', title: 'Femtusen toner', how: 'Spela 5 000 toner rätt', icon: 'keys', test: c => c.store.notes >= 5000 },
    { id: 'stars25', title: 'Stjärnsamlare', how: 'Samla 25 stjärnor', icon: 'star', test: c => totalStars(c.store) >= 25 },
    { id: 'stars75', title: 'Stjärnhimmel', how: 'Samla 75 stjärnor', icon: 'star', test: c => totalStars(c.store) >= 75 },
    { id: 'concert', title: 'Första konserten', how: 'Spela en hel låt i takt', icon: 'trophy', test: c => !!c.store.flags.concert },
    { id: 'perfect', title: 'Felfri konsert', how: 'Spela en konsert utan en enda miss', icon: 'trophy', test: c => !!c.store.flags.perfect },
    { id: 'xmas1', title: 'Julsångare', how: 'Spela en julsång på konsert', icon: 'tree', test: c => c.xmas >= 1 },
    { id: 'xmas3', title: 'Julkonsert', how: 'Spela tre julsånger på konsert', icon: 'tree', test: c => c.xmas >= 3 },
    { id: 'xmas6', title: 'Julstjärna', how: 'Spela sex julsånger på konsert', icon: 'tree', test: c => c.xmas >= 6 },
    { id: 'xmas9', title: 'Hela julen', how: 'Spela alla nio julsångerna på konsert', icon: 'tree', test: c => c.xmas >= 9 },
    { id: 'own', title: 'Egen låt', how: 'Skriv in en egen låt', icon: 'pen', test: c => c.store.own.length >= 1 },
    { id: 'left', title: 'Vänster hand', how: 'Spela en konsert med vänster hand', icon: 'hand', test: c => !!c.store.flags.left },
    { id: 'ladder', title: 'Högst upp', how: 'Klara en låt i fullt tempo i tempotrappan', icon: 'stairs', test: c => !!c.store.flags.ladder },
    { id: 'review5', title: 'Minnesmästare', how: 'Gör dagens repetition fem olika dagar', icon: 'repeat', test: c => c.store.review.times >= 5 },
    { id: 'chase15', title: 'Notjägare', how: 'Hitta 15 noter på en minut', icon: 'eye', test: c => hunted(c.store) >= 15 },
    { id: 'chase30', title: 'Notfalk', how: 'Hitta 30 noter på en minut', icon: 'eye', test: c => hunted(c.store) >= 30 },
    { id: 'copy7', title: 'Härmapa', how: 'Härma sju toner i rad', icon: 'ear', test: c => Math.max(c.store.best.copy || 0, c.store.best.ear || 0) >= 7 },
  ];
  const hunted = store => Math.max(store.best.chase || 0, store.best.chaseBass || 0);

  /* Badges earned now and not before: marked in the store, and returned. */
  function award(store, ctx, today) {
    const fresh = [];
    const c = Object.assign({ store, xmas: 0 }, ctx || {});
    for (const b of BADGES) {
      if (store.badges[b.id]) continue;
      if (b.test(c)) { store.badges[b.id] = today; fresh.push(b); }
    }
    return fresh;
  }

  /* ── A lesson is over ─────────────────────────────────────────────────── */

  /* Points for a lesson: more for stars, a little more the first time. */
  function lessonXp(starCount, firstTime) {
    return 10 + 5 * starCount + (firstTime ? 5 : 0);
  }

  function addPoints(store, xp, today) {
    const beforeDay = store.days[today] || 0;
    const before = streakNow(store, today);
    const after = rowOf(store, today).last === today ? before : before + 1;
    store.streak = { count: after, last: today, best: Math.max(store.streak.best, after) };
    store.xp += xp;
    store.days[today] = beforeDay + xp;
    const days = Object.keys(store.days).sort();
    for (const d of days.slice(0, Math.max(0, days.length - 400))) delete store.days[d];
    return {
      xp,
      streak: { before, after, grew: after > before },
      goal: { before: beforeDay, after: store.days[today], target: store.settings.goal, reached: beforeDay < store.settings.goal && store.days[today] >= store.settings.goal },
    };
  }

  /**
   * A lesson finished. result: { accuracy, notes, real } - the share right
   * the first time, the keys played right, and whether a real piano was
   * heard (microphone or MIDI). ctx is what the badges ask about beyond the
   * store: { concert, left, xmas } - whether this lesson is a concert, and
   * one for the left hand, and a function giving the number of Christmas
   * concerts played once this lesson is counted.
   */
  function finishLesson(store, id, result, today, ctx) {
    const c = ctx || {};
    const n = stars(result.accuracy);
    const old = store.lessons[id];
    const xp = lessonXp(n, !old);
    store.lessons[id] = { stars: Math.max(n, old ? old.stars : 0), times: (old ? old.times : 0) + 1 };
    store.at = id;
    store.notes += result.notes || 0;
    if (result.real) store.flags.real = true;
    if (c.concert) {
      store.flags.concert = true;
      if (result.accuracy >= 1) store.flags.perfect = true;
      if (c.left) store.flags.left = true;
    }
    const out = addPoints(store, xp, today);
    out.stars = n;
    out.best = store.lessons[id].stars;
    out.firstTime = !old;
    return after(store, out, c, today);
  }

  const blankSong = () => ({ stars: 0, best: 0, times: 0 });

  /**
   * The notes of a song missed the last time they were played in time, by
   * their place in the song. played: the places this run went over; missed:
   * those of them that did not come; key: S.hash of the song's text, so that
   * a song written over does not keep the marks of the old one.
   */
  function markHard(store, id, played, missed, key) {
    const e = store.songs[id] || (store.songs[id] = blankSong());
    const old = e.key === key ? e.hard || [] : [];
    const seen = new Set(played);
    const hard = [...new Set([...old.filter(i => !seen.has(i)), ...missed])].sort((a, b) => a - b);
    if (hard.length) { e.hard = hard; e.key = key; }
    else { delete e.hard; delete e.key; }
    return hard;
  }

  /**
   * A song played from the song list: fewer points than a lesson. ctx:
   * { xmas } as for a lesson; part: only some of the song was played, which
   * gives points but no stars; share: it was played in time, at this many
   * per cent of its own tempo - the highest that went well is the song's
   * top; ladder: on the tempo ladder.
   */
  function finishSong(store, id, result, today, ctx) {
    const c = ctx || {};
    const n = stars(result.accuracy);
    const old = store.songs[id];
    if (!c.part) {
      const e = store.songs[id] = Object.assign(blankSong(), old, {
        stars: Math.max(n, old ? old.stars : 0),
        best: Math.max(result.accuracy, old && old.best ? old.best : 0),
        times: (old ? old.times : 0) + 1,
      });
      if (c.share && result.accuracy >= 0.9) {
        e.top = Math.max(e.top || 0, c.share);
        if (c.ladder && c.share >= 100) store.flags.ladder = true;
      }
    }
    store.notes += result.notes || 0;
    if (result.real) store.flags.real = true;
    const out = addPoints(store, 4 + 2 * n, today);
    out.stars = n;
    out.best = c.part ? n : store.songs[id].stars;
    return after(store, out, c, today);
  }

  /* The day's repetition: worth a lesson the first time each day. */
  function finishReview(store, result, today, ctx) {
    const first = store.review.last !== today;
    if (first) store.review = { last: today, times: store.review.times + 1 };
    store.notes += result.notes || 0;
    if (result.real) store.flags.real = true;
    const out = addPoints(store, first ? 20 : 8, today);
    out.stars = stars(result.accuracy);
    out.firstToday = first;
    return after(store, out, ctx || {}, today);
  }

  /* A game with a score: a point for each four notes hunted or each one
     copied, besides five for playing. */
  function finishGame(store, game, score, result, today, ctx) {
    const before = store.best[game] || 0;
    if (score > before) store.best[game] = score;
    store.notes += result.notes || 0;
    if (result.real) store.flags.real = true;
    const out = addPoints(store, 5 + Math.min(10, Math.floor(/^chase/.test(game) ? score / 4 : score)), today);
    out.score = score;
    out.before = before;
    out.record = score > before;
    return after(store, out, ctx || {}, today);
  }

  /* What every ending has in common: the level, and the badges earned. */
  function after(store, out, c, today) {
    out.levelBefore = level(store.xp - out.xp).level;
    out.level = level(store.xp).level;
    out.badges = award(store, { xmas: typeof c.xmas === 'function' ? c.xmas(store) : 0 }, today);
    return out;
  }

  return {
    matches, createWait, createTempo, stars, WINDOW, RING_MS, HINT_AFTER,
    dayKey, addDays, SETTINGS, GAMES, MOST_OWN, second, blank, validate, joinStreaks, merge, streakNow, week, level, totalStars,
    BADGES, award, lessonXp, finishLesson, finishSong, finishReview, finishGame, markHard,
  };
})();

if (typeof module !== 'undefined' && module.exports) module.exports = PN_GAME;
