/* ==========================================================================
   BOKSTÄVER: WHAT IS REMEMBERED

   One or more writers (children in the same family share an iPad), and for
   each of them every letter: how it was written before anything was taught,
   how well its way sits by now, when it should come back, and the finest one
   the child has made so far. And the day's pass, so that one that was broken
   off goes on where it was; and one sentence written now and then, always the
   same, which shows what has happened since the first time.

   A letter that sits comes back after 1, 2, 4, 8, 16 and 32 days. One that
   goes wrong comes back the next day. That is all there is to it: movements
   are learned by coming back to them, a little and often.

   Everything is kept in one place in the browser's own storage, and can be
   saved to a file, since a browser may clean up after itself. The family's
   other devices get it when somebody has chosen that (bokstaver-family.js).

     { v: 1, mark, writers: [writer(), …], now }

   now is the id of whoever writes here; null when nobody has been chosen on
   this device, and '' when the one who wrote here has been taken away
   somewhere else: then the page asks. mark is the family link's: a file has
   none, and so has a store that a file has been put into.

   Pure but for load() and save(), which are given the storage to use.
   Node runs it in tests/test-store.js.
   ========================================================================== */
(function (root) {
  'use strict';

  const node = typeof module !== 'undefined' && module.exports;
  const GL = node ? require('./bokstaver-glyphs.js') : root.BK_GLYPHS;

  const KEY = 'bokstaver.v1', KIND = 'bokstaver-framsteg';
  const WAIT = [0, 1, 2, 4, 8, 16, 32];       // days until a letter comes back, by how well it sits
  const SITS = 3;                             // from here on a letter counts as learned
  const ROOM = { writers: 12, own: 200, days: 400, runs: 60, same: 60 };

  // How much a day holds: letters to come back to, and new ones, at the most.
  const DOSE = { lite: [3, 1], lagom: [5, 2], mycket: [8, 3] };
  // How closely the form of a letter is looked at (neat() in bokstaver-judge.js): the way it goes is another matter.
  const HARD = { snall: 0.7, lagom: 1, noga: 1.35 };

  /** Days since 1970 where the clock on the wall is: a day begins at midnight here, not in Greenwich. */
  const dayOf = (d = new Date()) => Math.floor((d.getTime() - d.getTimezoneOffset() * 60000) / 86400000);
  const dateOf = day => new Date(day * 86400000).toISOString().slice(0, 10);

  // ── Ink, small enough to keep ────────────────────────────────────────────

  /*
    Strokes in the letters' units as whole numbers: x, y, the time since the
    point before in hundredths of a second, and how hard the pen was pressed,
    0 to 9. Points that lie on the line between their neighbours are left out.
  */
  function pack(strokes) {
    return strokes.filter(r => r.length).map(run => {
      const keep = thin(run, 0.9), out = [];
      let was = run[0].t || 0;
      for (const q of keep) {
        const t = q.t === undefined ? was + 10 : q.t;
        out.push(Math.round(q.x), Math.round(q.y), Math.max(0, Math.min(999, Math.round((t - was) / 10))), Math.max(0, Math.min(9, Math.round((q.p === undefined ? 0.5 : q.p) * 9))));
        was = t;
      }
      return out;
    });
  }
  function unpack(rows) {
    let clock = 0;
    return (rows || []).map(row => {
      const out = [];
      for (let i = 0; i + 3 < row.length; i += 4) { clock += row[i + 2] * 10; out.push({ x: row[i], y: row[i + 1], t: clock, p: row[i + 3] / 9 }); }
      clock += 180;
      return out;
    });
  }
  /** Ramer, Douglas and Peucker's way of leaving out what a line does not need. */
  function thin(run, by) {
    if (run.length < 3) return run.slice();
    const keep = new Uint8Array(run.length), todo = [[0, run.length - 1]];
    keep[0] = keep[run.length - 1] = 1;
    while (todo.length) {
      const [a, b] = todo.pop(), p = run[a], q = run[b], dx = q.x - p.x, dy = q.y - p.y, m = Math.hypot(dx, dy);
      let far = 0, at = -1;
      for (let i = a + 1; i < b; i++) {
        const d = m > 1e-9 ? Math.abs((run[i].x - p.x) * dy - (run[i].y - p.y) * dx) / m : Math.hypot(run[i].x - p.x, run[i].y - p.y);
        // A long way without a point says nothing of the pace: one is kept now and then.
        if (d > far) { far = d; at = i; }
      }
      if (far > by) { keep[at] = 1; todo.push([a, at], [at, b]); }
    }
    return run.filter((q, i) => keep[i]);
  }

  // ── A writer ─────────────────────────────────────────────────────────────

  const letter = () => ({ level: 0, due: 0, last: 0, good: 0, bad: 0 });
  const newId = () => 'w' + Math.random().toString(36).slice(2, 9);
  /** What somebody is called, as much of it as there is room for. */
  const named = who => String(who || '').trim().slice(0, 24).trim();
  /** Two who are called the same are the same child, on another device. */
  const sameName = (a, b) => named(a).toLocaleLowerCase('sv') === named(b).toLocaleLowerCase('sv');

  function writer(who, opt = {}) {
    return {
      id: opt.id || newId(),
      who: named(who) || 'Skrivare',
      left: !!opt.left, slant: !!opt.slant, hook: !!opt.hook, size: 'mellan', sets: ['small'],
      ink: 'bla', won: [], letters: {}, checked: 0, days: [], words: 0, runs: [], own: [],
      dose: 'lagom', hard: 'lagom', pass: null, same: [], sat: {},
    };
  }
  const styleOf = w => ({ slant: w.slant ? 0.09 : 0, hook: !!w.hook });
  const hardOf = w => HARD[w.hard] || 1;
  const get = (w, ch) => w.letters[ch] || (w.letters[ch] = letter());
  const peek = (w, ch) => w.letters[ch] || letter();

  const lastDays = days => [...new Set(days)].sort((a, b) => a - b).slice(-ROOM.days);
  /** The oldest minutes go when there are too many, but never the best one. */
  function lastRuns(runs) {
    if (runs.length <= ROOM.runs) return runs;
    const best = runs.reduce((a, r) => (r[1] >= a[1] ? r : a)), last = runs.slice(-ROOM.runs);
    return last.includes(best) ? last : [best, ...last.slice(1)];
  }

  /** A day with the pen in hand. */
  function practised(w, day) {
    if (!w.days.includes(day)) w.days = lastDays([...w.days, day]);
    w.won = winnings(w);
    // The day when a whole set sat for the first time: that is worth a diploma, whatever becomes of a letter later.
    for (const set of Object.keys(GL.SETS)) if (!w.sat[set]) { const p = progress(w, set); if (p.learned === p.all) w.sat[set] = day; }
  }

  /*
    A round with a letter: `right` of `all` were written the right way, without
    a model to look at. All but one or better moves it on, most of them keeps
    it where it is, and less than that takes it back.
  */
  function mark(w, ch, right, all, day) {
    const s = get(w, ch);
    s.good += right; s.bad += all - right; s.last = day;
    if (right >= all - (all > 4 ? 1 : 0)) {
      // Twice on the same day is not twice as well learned.
      if (s.due <= day || s.level === 0) s.level = Math.min(WAIT.length - 1, s.level + 1);
      s.due = day + WAIT[Math.max(1, s.level)];
    } else if (right * 2 >= all) { s.level = Math.max(1, s.level); s.due = day + 1; } else { s.level = Math.min(s.level, 1); s.due = day + 1; }
    practised(w, day);
    return s;
  }
  /** A letter that went another way in the middle of a word: it was not as well learned as it seemed. */
  function slip(w, ch, day) {
    const s = get(w, ch);
    s.bad++;
    if (s.level > 1) { s.level--; s.due = Math.min(s.due, day + 1); }
  }

  /*
    The first look at how somebody writes: { ch: { ink, way, kind } }. What
    already goes the right way is taken as half learned and comes back in a
    few days; the rest is to be learned. It is put down sheet by sheet: whole
    says that this was the last one.
  */
  function checked(w, found, day, whole = true) {
    for (const [ch, f] of Object.entries(found)) {
      const s = get(w, ch);
      if (!s.before) s.before = { ink: pack(f.ink), way: f.way, kind: f.kind || '', day };
      else s.after = { ink: pack(f.ink), way: f.way, kind: f.kind || '', day };
      if (s.level === 0 && (f.way === 'right' || f.way === 'almost')) { s.level = 2; s.due = day + 2 + (ch.charCodeAt(0) % 4); s.last = day; }
      // Known before, and now another way: it is not learned any more. One that has been practised today comes back tomorrow, as they all do.
      if (s.level > 1 && f.way === 'other') { s.level = 1; s.due = s.last === day ? day + 1 : day; }
    }
    if (whole && !w.checked) w.checked = day;
    practised(w, day);
  }
  /*
    What Kollen has to ask for: { all, left, begun }. One that was broken off
    goes on with the letters that were not reached: the first one whenever that
    is, a later one the same day. After that it begins anew.
  */
  function toCheck(w, day) {
    const all = w.sets.flatMap(k => GL.SETS[k]), left = all.filter(ch => !lookedAt(w, ch, day));
    return { all, left: left.length ? left : all, begun: left.length > 0 && left.length < all.length };
  }
  /** How a letter was written in the Kollen that is going on; undefined if it has not been. What the first one said on its last day is no part of another. */
  function lookedAt(w, ch, day) {
    const { before, after } = peek(w, ch);
    return w.checked ? [after, w.checked < day ? before : null].find(q => q && q.day === day) : before;
  }
  /** Whoever does not want the first Kollen is not asked again. */
  function skipCheck(w) { if (!w.checked) w.checked = 1; }

  /** A minute against the clock: how many went the right way. Says whether it is the best so far. */
  function ran(w, n, day) {
    const best = Math.max(0, ...w.runs.map(r => r[1]));
    w.runs = lastRuns([...w.runs, [day, n]]);
    practised(w, day);
    return n > best;
  }

  /** The finest one so far, in ink. */
  function keepBest(w, ch, ink, stars, day) { get(w, ch).best = { ink: pack(ink), stars, day }; }

  // ── What to do today ─────────────────────────────────────────────────────

  // How common the letters are in Swedish, most common first: what is learned first is what is used most.
  const COMMON = 'eantrsildomkgväfhupåöbcyjxwzq';
  const often = ch => { const i = COMMON.indexOf(ch.toLowerCase()); return i < 0 ? 30 : i; };

  /** The letters of the sets this writer practises, family by family. */
  const taught = w => GL.FAMILIES.filter(f => w.sets.includes(f.set)).flatMap(f => f.chars);

  /*
    The day's practice: the letters that are due (the longest overdue first),
    and one or two new ones. New ones are taken from one family at a time, and
    those that were written another way before the rest.

    With much to come back to there is less that is new; on a first day there
    are two. One that has been practised today is done for today, whatever else
    is said of it. A letter that was written later than today was written when
    the clock was wrong: it is not known when it is due, so it is due now.
  */
  function plan(w, day) {
    const all = taught(w), review = all.filter(ch => { const s = peek(w, ch); return s.level > 0 && s.last !== day && (s.due <= day || s.last > day); });
    review.sort((a, b) => peek(w, a).due - peek(w, b).due || peek(w, a).level - peek(w, b).level || often(a) - often(b));
    const [most, news] = DOSE[w.dose] || DOSE.lagom, back = review.slice(0, most);
    // One that would not come today has been told that it comes back tomorrow.
    const isNew = all.filter(ch => peek(w, ch).level === 0 && peek(w, ch).last !== day), wrong = isNew.filter(ch => { const b = peek(w, ch).before; return b && (b.way === 'other' || b.way === 'none'); });
    const pool = wrong.length ? wrong : isNew, fresh = [];
    if (pool.length) {
      const fam = GL.FAMILIES.find(f => w.sets.includes(f.set) && f.chars.some(ch => pool.includes(ch)));
      const own = fam.chars.filter(ch => pool.includes(ch));
      fresh.push(...own.slice(0, back.length >= most - 1 ? Math.max(1, news - 1) : news));
    }
    return { review: back, fresh, waiting: Math.max(0, review.length - back.length) };
  }

  /*
    The day's pass, as it was laid out when it was begun: { day, round, chars,
    word }, where word says that the word at its end is still to be written.
    What is left of it are the letters that have not been practised since then,
    wherever that was done. So a pass that is broken off goes on where it was,
    on another of the family's devices too, and there is an end to a day.

    Gives { review, fresh, word } to do, done: the letters that are over, and
    whether it has begun and is over.
  */
  function todays(w, day) {
    const p = w.pass && w.pass.day === day ? w.pass : null;
    if (!p) return { ...plan(w, day), word: true, done: [], begun: false, over: false };
    const on = taught(w), own = [...p.chars].filter(ch => on.includes(ch)), left = own.filter(ch => peek(w, ch).last !== day);
    return {
      review: left.filter(ch => peek(w, ch).level > 0), fresh: left.filter(ch => !peek(w, ch).level), word: p.word,
      done: own.filter(ch => !left.includes(ch)), begun: true, over: !left.length && !p.word,
    };
  }
  /** Begins the day's pass, or goes on with it; one more when it is over. */
  function begin(w, day) {
    const now = todays(w, day);
    if (now.begun && !now.over) return now;
    const p = plan(w, day);
    w.pass = { day, round: now.begun ? w.pass.round + 1 : 1, chars: [...p.review, ...p.fresh].join(''), word: true };
    return todays(w, day);
  }
  /** The word at the end of the pass has been written. */
  function wordDone(w, day) { if (w.pass && w.pass.day === day) w.pass = { ...w.pass, word: false }; }

  // ── The same sentence, now and then ──────────────────────────────────────

  /*
    What it was like: { day, pace, right, all, even, page }. The pace is in
    letters a minute, 0 if the clock could not be believed; even holds the four
    things that make a row easy to read (evenness() in bokstaver-line.js), in
    hundredths, -1 for one that could not be told; and page is the ink, row by
    row. It is much ink: it stays of the first one and of the last two.
  */
  function lastSame(list) {
    const days = new Map(list.map(q => [q.day, q])), all = [...days.values()].sort((a, b) => a.day - b.day);
    const out = all.length > ROOM.same ? [all[0], ...all.slice(1 - ROOM.same)] : all;
    return out.map((q, i) => { if (i === 0 || i > out.length - 3 || !q.page) return q; const { page, ...rest } = q; return rest; });
  }
  /** Written today. Gives the one before it, or nothing. */
  function wroteSame(w, got, day) {
    const one = sameOf([{ ...got, day, page: got.page.map(pack) }])[0], was = w.same.filter(q => q.day !== day).pop();
    if (one) w.same = lastSame([...w.same.filter(q => q.day !== day), one]);
    practised(w, day);
    return was;
  }

  /*
    What is worth doing today besides the pass: 'same' every other week, from
    the second day with the pen on; 'check' when it is two months since; or ''.
  */
  function timeFor(w, day) {
    const last = list => Math.max(0, ...list.map(passed)), looks = Object.values(w.letters).flatMap(s => [s.before, s.after]).filter(Boolean).map(q => q.day);
    if (w.days.length < 2) return '';
    if (day - last(w.same.map(q => q.day)) >= 14) return 'same';
    return looks.length && w.days.length > 9 && day - last(looks) >= 60 ? 'check' : '';
  }

  /** How far a set has come: { all, learned, begun }. */
  function progress(w, set) {
    const all = GL.SETS[set], s = all.map(ch => peek(w, ch).level);
    return { all: all.length, learned: s.filter(v => v >= SITS).length, begun: s.filter(v => v > 0 && v < SITS).length };
  }
  /** The letters somebody has begun with, for games and words. */
  const known = w => Object.keys(w.letters).filter(ch => w.letters[ch].level > 0);

  // ── Inks to win ──────────────────────────────────────────────────────────

  /*
    New colours for the pen, one for every few days of practice, or for
    letters that sit. Nothing that was won is ever lost.
  */
  const INKS = [
    { id: 'bla', name: 'Skolblå', day: ['#1f5fd0'], dark: ['#7fb0ff'] },
    { id: 'grafit', name: 'Grafit', day: ['#3d4450'], dark: ['#d5dbe3'] },
    { id: 'gron', name: 'Granskog', day: ['#0e7a4b'], dark: ['#5fd39b'], days: 2 },
    { id: 'korall', name: 'Korall', day: ['#d6453d'], dark: ['#ff9287'], days: 3 },
    { id: 'lila', name: 'Åskmoln', day: ['#6a3fc4'], dark: ['#b89bff'], days: 5 },
    { id: 'hav', name: 'Djuphav', day: ['#0b6f8f', '#1fa3a8'], dark: ['#4fc7e6', '#7fe8d8'], learned: 5 },
    { id: 'glod', name: 'Glöd', day: ['#c62f1a', '#ee8a12'], dark: ['#ff7a5c', '#ffc05a'], days: 8 },
    { id: 'norr', name: 'Norrsken', day: ['#12805c', '#3454c9', '#8a3fc4'], dark: ['#63e6b0', '#7fa3ff', '#c79bff'], learned: 12 },
    { id: 'guld', name: 'Guld', day: ['#8a6100', '#c99a1c'], dark: ['#f0c14b', '#ffe59a'], days: 14 },
    { id: 'neon', name: 'Neon', day: ['#c4128f', '#1b6bff'], dark: ['#ff5fd0', '#5fd0ff'], learned: 20 },
    { id: 'regn', name: 'Regnbåge', day: ['#d6362f', '#c98a00', '#148a4e', '#1f5fd0', '#8a35c0'], dark: ['#ff8078', '#ffd35c', '#6fe0a0', '#80b2ff', '#d09bff'], days: 21 },
    { id: 'mastare', name: 'Mästarbläck', day: ['#101418', '#8a6100', '#101418'], dark: ['#ffffff', '#f0c14b', '#ffffff'], learned: 29 },
  ];
  const learnedAll = w => Object.values(w.letters).filter(s => s.level >= SITS).length;
  const isOpen = (w, ink) => w.won.includes(ink.id) || ((!ink.days || w.days.length >= ink.days) && (!ink.learned || learnedAll(w) >= ink.learned));
  /** Those that have been won, by their ids: a letter that does not sit any more takes nothing away. */
  const winnings = w => INKS.filter(i => (i.days || i.learned) && isOpen(w, i)).map(i => i.id);
  const inks = w => INKS.map(i => ({ ...i, open: isOpen(w, i), need: i.days ? `${i.days} dagar med pennan` : i.learned ? `${i.learned} bokstäver som sitter` : '' }));

  // ── Kept, saved, read ────────────────────────────────────────────────────

  const fresh = () => ({ v: 1, writers: [], now: null });

  const whole = (v, lo, hi, or) => (Number.isFinite(v) ? Math.round(Math.max(lo, Math.min(hi, v))) : or);
  /** A stroke as pack() writes it: places on a paper, how long each took to reach and how hard the pen was pressed, and nothing else. */
  const isStroke = (row, most = 4000) => Array.isArray(row) && row.length >= 4 && row.length % 4 === 0 && row.length < most && row.every((v, i) => Number.isFinite(v) && (i % 4 < 2 ? Math.abs(v) < 1e5 : v >= 0 && v <= (i % 4 === 2 ? 999 : 9)));
  const rows = (v, most = 12) => (Array.isArray(v) ? v.filter(r => isStroke(r)).slice(0, most) : []);
  const inkOf = v => { if (!v || typeof v !== 'object') return undefined; const ink = rows(v.ink); return ink.length ? { ink, day: whole(v.day, 0, 1e6, 0), ...(typeof v.way === 'string' ? { way: v.way.slice(0, 8), kind: typeof v.kind === 'string' ? v.kind.slice(0, 8) : '' } : {}), ...(Number.isFinite(v.stars) ? { stars: whole(v.stars, 1, 3, 1) } : {}) } : undefined; };
  const daysOf = v => (Array.isArray(v) ? lastDays(v.filter(d => Number.isInteger(d) && d > 0 && d < 1e6)) : []);
  const runsOf = v => (Array.isArray(v) ? v.filter(q => Array.isArray(q) && q.length === 2 && q.every(n => Number.isInteger(n) && n >= 0 && n < 1e6)) : []);
  function sameOf(v) {
    return (Array.isArray(v) ? v : []).filter(q => q && typeof q === 'object' && Number.isInteger(q.day) && q.day > 0 && q.day < 1e6).map(q => {
      const all = whole(q.all, 0, 999, 0), page = (Array.isArray(q.page) ? q.page : []).slice(0, 12).map(r => rows(r, 400)).filter(r => r.length);
      return { day: q.day, pace: whole(q.pace, 0, 999, 0), right: whole(q.right, 0, all, 0), all, even: [0, 1, 2, 3].map(i => whole(Array.isArray(q.even) ? q.even[i] : -1, -1, 100, -1)), ...(page.length ? { page } : {}) };
    }).filter(q => q.all);
  }
  function passOf(v) {
    if (!v || typeof v !== 'object' || !Number.isInteger(v.day) || v.day <= 0 || v.day >= 1e6 || typeof v.chars !== 'string') return null;
    return { day: v.day, round: whole(v.round, 1, 99, 1), chars: [...new Set([...v.chars.slice(0, 80)].filter(ch => GL.has(ch)))].join(''), word: v.word === true };
  }
  const satOf = v => Object.fromEntries(Object.keys(GL.SETS).filter(k => v && typeof v === 'object' && Number.isInteger(v[k]) && v[k] > 0 && v[k] < 1e6).map(k => [k, v[k]]));

  /** Whatever was kept or read from a file, made into something the page can trust. */
  function sound(raw) {
    const out = fresh();
    if (!raw || typeof raw !== 'object' || !Array.isArray(raw.writers)) return out;
    if (typeof raw.mark === 'string' && raw.mark && raw.mark.length <= 80) out.mark = raw.mark;
    // No more than ROOM.writers are ever let in, but one who is here all the same is not to be cut away.
    for (const r of raw.writers.slice(0, 2 * ROOM.writers)) {
      if (!r || typeof r !== 'object') continue;
      const own = typeof r.id === 'string' && /^[\w-]{1,20}$/.test(r.id) && !out.writers.some(w => w.id === r.id);
      const w = writer(typeof r.who === 'string' ? r.who : '', { id: own ? r.id : undefined, left: r.left === true, slant: r.slant === true, hook: r.hook === true });
      if (['stor', 'mellan', 'liten'].includes(r.size)) w.size = r.size;
      const sets = Array.isArray(r.sets) ? ['small', 'big', 'figure'].filter(s => r.sets.includes(s)) : [];
      if (sets.length) w.sets = sets;
      if (INKS.some(i => i.id === r.ink)) w.ink = r.ink;
      if (Object.keys(DOSE).includes(r.dose)) w.dose = r.dose;
      if (Object.keys(HARD).includes(r.hard)) w.hard = r.hard;
      w.checked = whole(r.checked, 0, 1e6, 0);
      w.words = whole(r.words, 0, 1e9, 0);
      w.days = daysOf(r.days);
      w.own = Array.isArray(r.own) ? [...new Set(r.own.filter(t => typeof t === 'string').map(t => t.slice(0, 60)))].slice(0, ROOM.own) : [];
      w.runs = lastRuns(runsOf(r.runs));
      w.pass = passOf(r.pass);
      w.same = lastSame(sameOf(r.same));
      w.sat = satOf(r.sat);
      for (const [ch, s] of Object.entries(r.letters && typeof r.letters === 'object' ? r.letters : {})) {
        if (ch.length > 1 || !GL.has(ch) || !s || typeof s !== 'object') continue; // more than one: what every object has, such as its constructor
        const t = { level: whole(s.level, 0, WAIT.length - 1, 0), due: whole(s.due, 0, 1e6, 0), last: whole(s.last, 0, 1e6, 0), good: whole(s.good, 0, 1e9, 0), bad: whole(s.bad, 0, 1e9, 0) };
        for (const k of ['before', 'after', 'best']) { const i = inkOf(s[k]); if (i) t[k] = i; }
        w.letters[ch] = t;
      }
      w.won = Array.isArray(r.won) ? r.won : [];
      w.won = winnings(w);
      out.writers.push(w);
    }
    if (out.writers.length) out.now = raw.now === undefined ? out.writers[0].id : raw.now === null || out.writers.some(w => w.id === raw.now) ? raw.now : '';
    return out;
  }

  /** The store that a text holds, or null when it holds none. */
  function read(text) {
    try { const raw = JSON.parse(text); return raw && Array.isArray(raw.writers) ? sound(raw) : null; } catch (e) { return null; }
  }
  function load(storage) {
    try { return read(storage.getItem(KEY)) || fresh(); } catch (e) { return fresh(); }
  }
  /** The text that was put down; false when the browser will not keep it: a private window, or no room. */
  function save(storage, all) {
    try { const text = JSON.stringify(all); storage.setItem(KEY, text); return text; } catch (e) { return false; }
  }

  const toFile = all => JSON.stringify({ kind: KIND, ...all, mark: undefined });
  /** What a file holds, or an explanation of why it cannot be used. */
  function fromFile(text) {
    let raw;
    try { raw = JSON.parse(text); } catch (e) { return { error: 'Filen går inte att läsa. Välj en fil som du har sparat från den här sidan.' }; }
    if (!raw || raw.kind !== KIND) return { error: 'Det är ingen fil med framsteg från Bokstäver.' };
    const got = sound({ ...raw, mark: undefined });
    return got.writers.length ? { all: got } : { error: 'Filen innehåller inga skrivare.' };
  }

  // ── The same child in two places ─────────────────────────────────────────

  /*
    A file, or another of the family's devices, has a child who is here too.
    The two are put together so that nothing goes that either of them has. A
    day later than today comes from a clock that was wrong, and says nothing
    of what was done last.
  */
  const passed = day => (typeof day === 'number' && day <= dayOf() ? day : 0);
  const textOf = q => JSON.stringify([q.day, q.way, q.kind, q.ink]);

  const joinDays = (a, b) => lastDays([...daysOf(a), ...daysOf(b)]);

  /*
    The minutes against the clock are pairs without names. Two that are the
    same are told apart by how many there are of them: many(here, there, pair)
    says how many there should be. They stand day by day, and those of one day
    as they stood.
  */
  const tally = runs => runsOf(runs).reduce((m, r) => m.set(String(r), (m.get(String(r)) || 0) + 1), new Map());
  function joinRuns(a, b, many = (here, there) => Math.max(here, there)) {
    const mine = tally(a), theirs = tally(b), had = new Map(), out = [];
    for (const r of [...runsOf(b), ...runsOf(a)]) {
      const k = String(r), n = had.get(k) || 0;
      if (n < many(mine.get(k) || 0, theirs.get(k) || 0, k)) { had.set(k, n + 1); out.push(r); }
    }
    return lastRuns(out.sort((p, q) => passed(p[0]) - passed(q[0])));
  }

  /** The first look at how a letter was written is the earliest there is, and the later one the latest of the rest. */
  function joinLooks(a, b) {
    const all = [a.before, b.before, a.after, b.after].map(inkOf), when = q => passed(q.day) || Infinity;
    const first = all.slice(0, 2).filter(Boolean).sort((p, q) => when(p) - when(q) || 0)[0]; // two that are not known: Infinity - Infinity
    const last = all.filter(q => q && !(first && textOf(q) === textOf(first))).sort((p, q) => passed(q.day) - passed(p.day))[0];
    return { ...(first ? { before: first } : {}), ...(last ? { after: last } : {}) };
  }

  /** Of two that were picked out as the finest: the one that was picked last. */
  const laterBest = (a, b) => (!a ? b : !b ? a : passed(b.day) > passed(a.day) ? b : a);
  /** Of two plans for a letter: the one that has it learned best. */
  const betterPlan = (a, b) => ((b.level - a.level || passed(b.last) - passed(a.last) || a.due - b.due) > 0 ? b : a);

  /** Of two passes: the later one. Of the same one, the one that has come furthest. */
  function laterPass(a, b) {
    if (!a || !b) return a || b || null;
    const more = passed(b.day) - passed(a.day) || b.round - a.round || (a.word ? 1 : 0) - (b.word ? 1 : 0);
    return more > 0 ? b : a;
  }
  /** The same sentence on two devices: of two from one day the one that went better. */
  function joinSame(a, b) {
    const mine = sameOf(a), theirs = sameOf(b), better = (p, q) => ((q.right / q.all - p.right / p.all || q.pace - p.pace) > 0 ? q : p);
    return lastSame([...mine.map(p => { const q = theirs.find(o => o.day === p.day); return q ? better(p, q) : p; }), ...theirs.filter(q => !mine.some(p => p.day === q.day))]);
  }
  const joinSat = (a, b) => Object.fromEntries(Object.keys(GL.SETS).filter(k => a[k] || b[k]).map(k => [k, Math.min(a[k] || Infinity, b[k] || Infinity)]));

  function joinLetter(a, b) {
    const { level, due, last } = betterPlan(a, b), best = laterBest(a.best, b.best);
    return { level, due, last, good: Math.max(a.good, b.good), bad: Math.max(a.bad, b.bad), ...joinLooks(a, b), ...(best ? { best } : {}) };
  }
  /** What a writer has chosen is taken from where most days have been practised. */
  function joinWriter(here, there) {
    const lead = there.days.length >= here.days.length ? there : here, w = { ...lead, id: here.id, size: here.size, letters: {} };
    for (const ch of new Set([...Object.keys(here.letters), ...Object.keys(there.letters)])) w.letters[ch] = joinLetter(peek(here, ch), peek(there, ch));
    w.checked = here.checked && there.checked ? Math.min(here.checked, there.checked) : here.checked || there.checked;
    w.days = joinDays(here.days, there.days);
    w.words = Math.max(here.words, there.words);
    w.runs = joinRuns(here.runs, there.runs);
    w.own = [...new Set([...here.own, ...there.own])].slice(0, ROOM.own);
    w.pass = laterPass(here.pass, there.pass);
    w.same = joinSame(here.same, there.same);
    w.sat = joinSat(here.sat, there.sat);
    w.won = [...here.won, ...there.won]; w.won = winnings(w);
    return w;
  }

  /*
    What was read from a file, put together with what is here. A writer in the
    file is one who is here if the id is the same, or else the name: the file
    may have been made on another device. Those there is no room for are left
    out.
  */
  function merge(here, read) {
    const out = sound({ ...here, mark: undefined }), free = new Set(out.writers), who = new Map();
    for (const is of [(w, o) => w.id === o.id, (w, o) => sameName(w.who, o.who)]) {
      for (const w of read.writers) { const o = who.has(w) ? null : [...free].find(q => is(w, q)); if (o) { who.set(w, o); free.delete(o); } }
    }
    if (!out.writers.length) out.now = read.writers.length ? read.writers[0].id : null;
    for (const w of read.writers) {
      const o = who.get(w);
      if (o) out.writers[out.writers.indexOf(o)] = joinWriter(o, w); else if (out.writers.length < ROOM.writers) out.writers.push(w);
    }
    return out;
  }

  const api = {
    KEY, WAIT, SITS, ROOM, DOSE, HARD, INKS, dayOf, dateOf, pack, unpack, isStroke, thin, newId, named, writer, styleOf, hardOf, get, peek, practised, mark, slip, checked, toCheck, lookedAt, skipCheck, ran, keepBest,
    taught, plan, todays, begin, wordDone, wroteSame, timeFor, progress, known, inks, learnedAll, fresh, sound, read, load, save, toFile, fromFile, merge, often,
    inkOf, passOf, passed, sameName, joinDays, tally, joinRuns, joinLooks, laterBest, betterPlan, laterPass, joinSame,
  };
  if (node) module.exports = api;
  root.BK_STORE = api;
})(typeof window !== 'undefined' ? window : globalThis);
