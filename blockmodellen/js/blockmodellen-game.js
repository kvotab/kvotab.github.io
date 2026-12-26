/* ==========================================================================
   BLOCKMODELLEN - STARS, DAYS IN A ROW AND WHAT IS REMEMBERED

   The rules of blockmodellen.html apart from the page, so that they can be
   tested in Node (blockmodellen/tests):

     stars          one to three, from the share of the steps done right
                    the first time;
     blank, validate
                    what is kept between visits, and a check of what was
                    read back (localStorage can hold anything);
     solved, finishLesson, finishTest
                    a problem solved, a lesson or a test done: the counts,
                    the days in a row, the badges;
     carry, merge   what has been done, made short enough for a link, and
                    put together with what another device has. The devices of
                    a family do it by blockmodellen-family.js, with some of
                    what is here.

   Nothing here is hard on the pupil: a lesson cannot be failed, a step can
   be tried again until it is right, and the days in a row only ever say
   how many - a missed day starts the count again at one, without a word.
   ========================================================================== */

const BM_GAME = (() => {
  'use strict';

  function stars(accuracy) {
    return accuracy >= 0.9 ? 3 : accuracy >= 0.7 ? 2 : 1;
  }

  /* The pupil's own day, not Greenwich's: 2026-11-25. */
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
  const DAYS = 400, TESTS = 20;                // so many are kept, the last ones
  const KINDS = ['delhel', 'jmf', 'lika', 'ggr', 'sumdiff', 'brak', 'rest', 'fore', 'forh'];

  const SETTINGS = Object.freeze({
    name: '',          // the pupil's name, used in some of the problems
    pron: 'hen',       // what the problems call the pupil: 'hon', 'han' or 'hen'
    speech: true,      // a button that reads the problem aloud, where a Swedish voice exists
    level: 1,          // practice: 1 the first problems of each kind, 2 those and the next, 3 the next and the hardest
    way: 'solve',      // practice of one kind: 'solve' the answer first, 'draw' every step of the model
    pad: 'auto',       // number keys on the page: 'auto' where a finger is what points, 'on', 'off'
  });
  const WAYS = ['solve', 'draw'], PADS = ['auto', 'on', 'off'];

  function blank() {
    return {
      v: 1,
      lessons: {},                         // id -> { stars, times }
      last: null,                          // the lesson done last: what comes next is after it
      types: {},                           // kind -> { tries, right }: answered first, right the first time
      solved: 0,                           // problems solved, in all
      days: {},                            // day -> problems solved that day
      streak: { count: 0, last: null, best: 0 },
      run: { now: 0, best: 0 },            // right the first time, in a row
      badges: {},                          // id -> the day it was earned
      flags: {},                           // FLAGS below: what a badge is for that no count tells
      tricky: {},                          // template -> the day it was missed: solved since without help, it is gone
      tests: [],                           // { day, right, of }: the tests handed in, the last twenty
      open: null,                          // the lesson, practice or test under way, to go on with
      settings: Object.assign({}, SETTINGS),
    };
  }

  /* steps: the eight steps in order without a slip; built: a model drawn
     alone; mixed, hard: such a lesson done; again: a kind of problem once
     missed, now solved; allright: a test without a fault; own: a model of
     the pupil's own that gave the pupil's answer. */
  const FLAGS = ['steps', 'built', 'mixed', 'hard', 'again', 'allright', 'own'];

  const count = (v, max) => (Number.isFinite(v) && v >= 0 ? Math.min(max, Math.floor(v)) : 0);
  const isObject = v => !!v && typeof v === 'object' && !Array.isArray(v);
  const ID = /^[\w-]{1,40}$/;
  const PRONS = ['hon', 'han', 'hen'];

  /* A name for the problems: letters, spaces and hyphens, at most 20. */
  function cleanName(s) {
    if (typeof s !== 'string') return '';
    const t = s.normalize('NFC').replace(/[^\p{L}\p{M} '-]/gu, '').replace(/\s+/g, ' ').trim().slice(0, 20);
    return t ? t[0].toUpperCase() + t.slice(1) : '';
  }

  /*
     The run under way, as it is kept:

       { kind: 'lesson' | 'practice' | 'test', id, type, level, way, day,
         screens: [{ k: 'card', n } | { k: 'order' } | { k: 'problem', mode, tid, seed, own }],
         i        the screen to go on with; one past the last: all are done
         items    of the steps done, right the first time or not
         results  of the problems done, { n: its screen, how, answer }
         answers  a test's answers so far, { screen: number }
         sketches the pupil's own drawings beside its problems, { screen:
                  a model as blockmodellen-own.js writes it for a link } }

     own is the name the problem was made with, { name, pron } or null: the
     same seed with another name is another problem. Only its shape is
     looked at here; the page asks BM_PROBLEMS whether there still is such a
     problem.
  */
  const MODES = ['demo', 'fill', 'guided', 'solve', 'mixed', 'test'];
  const HOWS = ['first', 'later', 'help', 'shown', 'wrong', 'none'];
  function cleanOpen(raw) {
    if (!isObject(raw) || !['lesson', 'practice', 'test'].includes(raw.kind) || !Array.isArray(raw.screens)) return null;
    const id = v => (typeof v === 'string' && ID.test(v) ? v : null);
    const n = raw.screens.length;
    if (!n || n > 40 || !Number.isInteger(raw.i) || raw.i < 0 || raw.i > n) return null;
    const screens = [];
    for (const s of raw.screens) {
      if (!isObject(s)) return null;
      if (s.k === 'card' && Number.isInteger(s.n) && s.n >= 0) screens.push({ k: 'card', n: s.n });
      else if (s.k === 'order') screens.push({ k: 'order' });
      else if (s.k === 'problem' && MODES.includes(s.mode) && id(s.tid) && Number.isInteger(s.seed) && s.seed > 0) {
        const name = isObject(s.own) ? cleanName(s.own.name) : '';
        screens.push({ k: 'problem', mode: s.mode, tid: s.tid, seed: s.seed, own: name ? { name, pron: PRONS.includes(s.own.pron) ? s.own.pron : 'hen' } : null });
      } else return null;
    }
    if (raw.kind === 'lesson' && !id(raw.id)) return null;
    const answers = {};
    if (isObject(raw.answers)) for (let j = 0; j < n; j++) if (Number.isFinite(raw.answers[j])) answers[j] = raw.answers[j];
    const sketches = {};
    if (isObject(raw.sketches)) for (let j = 0; j < n; j++) if (typeof raw.sketches[j] === 'string' && /^[\w-]{1,6000}$/.test(raw.sketches[j])) sketches[j] = raw.sketches[j];
    return {
      kind: raw.kind, id: id(raw.id), type: id(raw.type), level: [1, 2, 3].includes(raw.level) ? raw.level : 1, way: WAYS.includes(raw.way) ? raw.way : 'solve',
      day: typeof raw.day === 'string' && DAY.test(raw.day) ? raw.day : null,
      screens, i: raw.i,
      items: (Array.isArray(raw.items) ? raw.items : []).slice(0, 400).map(v => v === true),
      results: (Array.isArray(raw.results) ? raw.results : []).slice(0, 40)
        .filter(q => isObject(q) && HOWS.includes(q.how) && Number.isInteger(q.n) && screens[q.n] && screens[q.n].k === 'problem')
        .map(q => ({ n: q.n, how: q.how, answer: Number.isFinite(q.answer) ? q.answer : null })),
      answers, sketches,
    };
  }

  /* Has anything been done in a run that was left? */
  const begun = open => open.i > 0 || open.results.length > 0 || Object.keys(open.answers).length > 0;

  /* Whatever was stored, made into a store the page can trust. mark is the
     family link's, once the store has been shared: by it the store is known
     again. It is never in a link. */
  function validate(raw) {
    const s = blank();
    if (!isObject(raw)) return s;
    if (typeof raw.mark === 'string' && raw.mark && raw.mark.length <= 80) s.mark = raw.mark;
    s.solved = count(raw.solved, 1e7);
    if (isObject(raw.days)) {
      for (const k of Object.keys(raw.days).filter(d => DAY.test(d)).sort().slice(-DAYS)) s.days[k] = count(raw.days[k], 1e5);
    }
    if (isObject(raw.streak)) {
      s.streak.last = typeof raw.streak.last === 'string' && DAY.test(raw.streak.last) ? raw.streak.last : null;
      s.streak.count = s.streak.last ? count(raw.streak.count, 1e5) : 0;
      s.streak.best = Math.max(s.streak.count, count(raw.streak.best, 1e5));
    }
    if (isObject(raw.run)) {
      s.run.now = count(raw.run.now, 1e6);
      s.run.best = Math.max(s.run.now, count(raw.run.best, 1e6));
    }
    if (isObject(raw.lessons)) {
      for (const k of Object.keys(raw.lessons).slice(0, 300)) {
        const e = raw.lessons[k];
        if (!ID.test(k) || !isObject(e)) continue;
        s.lessons[k] = { stars: Math.max(0, Math.min(3, count(e.stars, 3))), times: count(e.times, 1e6) };
      }
    }
    if (typeof raw.last === 'string' && s.lessons[raw.last]) s.last = raw.last;
    if (isObject(raw.types)) {
      for (const k of KINDS) {
        const e = raw.types[k];
        if (!isObject(e)) continue;
        const tries = count(e.tries, 1e6);
        s.types[k] = { tries, right: Math.min(tries, count(e.right, 1e6)) };
      }
    }
    if (isObject(raw.badges)) {
      for (const k of Object.keys(raw.badges).slice(0, 100)) {
        if (ID.test(k) && typeof raw.badges[k] === 'string' && DAY.test(raw.badges[k])) s.badges[k] = raw.badges[k];
      }
    }
    if (isObject(raw.flags)) {
      for (const k of FLAGS) if (raw.flags[k] === true) s.flags[k] = true;
    }
    if (isObject(raw.tricky)) {
      for (const k of Object.keys(raw.tricky).slice(0, 200)) if (ID.test(k) && typeof raw.tricky[k] === 'string' && DAY.test(raw.tricky[k])) s.tricky[k] = raw.tricky[k];
    }
    if (Array.isArray(raw.tests)) {
      s.tests = raw.tests.filter(t => isObject(t) && typeof t.day === 'string' && DAY.test(t.day) && count(t.of, 100) > 0)
        .map(t => ({ day: t.day, right: Math.min(count(t.right, 100), count(t.of, 100)), of: count(t.of, 100) })).slice(-TESTS);
    }
    s.open = cleanOpen(raw.open);
    if (isObject(raw.settings)) {
      const t = raw.settings;
      s.settings.name = cleanName(t.name);
      if (PRONS.includes(t.pron)) s.settings.pron = t.pron;
      if (typeof t.speech === 'boolean') s.settings.speech = t.speech;
      if ([1, 2, 3].includes(t.level)) s.settings.level = t.level;
      if (WAYS.includes(t.way)) s.settings.way = t.way;
      if (PADS.includes(t.pad)) s.settings.pad = t.pad;
    }
    return s;
  }

  /* The row that ends today, or before. A day after today is from a clock that
     was ahead, and does not count. Where the days show a longer row than was
     counted, the clock was wrong when it was counted. */
  function rowOf(store, today) {
    const shown = rows(store.days, today);
    return store.streak.last > today || shown.count > store.streak.count ? shown : store.streak;
  }
  /* The days in a row as of today: a count that ended before yesterday is over. */
  function streakNow(store, today) {
    const { last, count: n } = rowOf(store, today);
    if (!last) return 0;
    return last === today || last === addDays(today, -1) ? n : 0;
  }

  /* Something was done today: the day is noted, and the days in a row go on
     (or start again). */
  function touch(store, today) {
    const before = streakNow(store, today), after = rowOf(store, today).last === today ? before : before + 1;
    if (!store.days[today]) store.days[today] = 0;
    const days = Object.keys(store.days).sort();
    for (const d of days.slice(0, Math.max(0, days.length - DAYS))) delete store.days[d];
    store.streak = { count: after, last: today, best: Math.max(store.streak.best, after) };
    return { before, after, grew: after > before };
  }

  function totalStars(store) {
    let n = 0;
    for (const k of Object.keys(store.lessons)) n += store.lessons[k].stars;
    return n;
  }

  /* The kinds the pupil gets right least often, after a few tries. */
  function weakTypes(store) {
    return Object.keys(store.types)
      .filter(k => store.types[k].tries >= 3 && store.types[k].right / store.types[k].tries < 0.7)
      .sort((a, b) => store.types[a].right / store.types[a].tries - store.types[b].right / store.types[b].tries);
  }

  /* ── Badges ───────────────────────────────────────────────────────────── */

  /*
     Each badge: its name, how it is earned (the text under a badge not yet
     earned), its picture and its test. ctx.units: [{ id, lessons: [ids] }],
     the chapters, which some badges ask about.
  */
  const doneIn = (store, unit) => unit.lessons.some(id => store.lessons[id]);
  const BADGES = [
    { id: 'first', title: 'Första lektionen', how: 'Klara en lektion', icon: 'flag', test: c => Object.keys(c.store.lessons).length >= 1 },
    { id: 'steps', title: 'Stegmästare', how: 'Sätt de åtta stegen i rätt ordning utan fel', icon: 'steps', test: c => !!c.store.flags.steps },
    { id: 'built', title: 'Blockbyggare', how: 'Rita en hel modell själv', icon: 'blocks', test: c => !!c.store.flags.built },
    { id: 'three', title: 'Tre stjärnor', how: 'Få tre stjärnor på en lektion', icon: 'star', test: c => Object.values(c.store.lessons).some(l => l.stars === 3) },
    { id: 'solved10', title: 'Tio lösta', how: 'Lös 10 uppgifter', icon: 'check', test: c => c.store.solved >= 10 },
    { id: 'solved50', title: 'Femtio lösta', how: 'Lös 50 uppgifter', icon: 'check', test: c => c.store.solved >= 50 },
    { id: 'solved150', title: 'Blockmästare', how: 'Lös 150 uppgifter', icon: 'trophy', test: c => c.store.solved >= 150 },
    { id: 'run5', title: 'Fem i rad', how: 'Lös fem uppgifter i rad rätt på första försöket', icon: 'bolt', test: c => c.store.run.best >= 5 },
    { id: 'streak3', title: 'Tre dagar i rad', how: 'Öva tre dagar i rad', icon: 'flame', test: c => c.store.streak.best >= 3 },
    { id: 'streak7', title: 'En hel vecka', how: 'Öva sju dagar i rad', icon: 'flame', test: c => c.store.streak.best >= 7 },
    { id: 'mixed', title: 'Modellväljaren', how: 'Klara en blandad lektion', icon: 'mix', test: c => !!c.store.flags.mixed },
    { id: 'units', title: 'Alla modeller', how: 'Klara minst en lektion i varje kapitel', icon: 'map', test: c => c.units.length > 0 && c.units.every(u => doneIn(c.store, u)) },
    { id: 'brak', title: 'Bråkproffs', how: 'Få tre stjärnor på alla lektioner om bråk', icon: 'pie',
      test: c => { const ids = c.units.filter(u => u.id === 'brak' || u.id === 'rest').flatMap(u => u.lessons); return ids.length > 0 && ids.every(id => c.store.lessons[id] && c.store.lessons[id].stars === 3); } },
    { id: 'stars50', title: 'Stjärnhimmel', how: 'Samla 50 stjärnor', icon: 'star', test: c => totalStars(c.store) >= 50 },
    { id: 'hard', title: 'Utmanaren', how: 'Klara en lektion med svårare uppgifter', icon: 'peak', test: c => !!c.store.flags.hard },
    { id: 'again', title: 'Revansch', how: 'Lös en klurig uppgift som du missat förut', icon: 'again', test: c => !!c.store.flags.again },
    { id: 'test', title: 'Provdags', how: 'Lämna in ett prov', icon: 'sheet', test: c => c.store.tests.length > 0 },
    { id: 'allright', title: 'Alla rätt', how: 'Få alla rätt på ett prov', icon: 'trophy', test: c => !!c.store.flags.allright },
    { id: 'own', title: 'Egen modell', how: 'Rita en egen modell och räkna ut svaret', icon: 'pencil', test: c => !!c.store.flags.own },
  ];

  /* Badges earned now and not before: marked in the store, and returned. */
  function award(store, today, ctx) {
    const c = { store, units: (ctx && ctx.units) || [] };
    const fresh = [];
    for (const b of BADGES) {
      if (store.badges[b.id]) continue;
      if (b.test(c)) { store.badges[b.id] = today; fresh.push(b); }
    }
    return fresh;
  }

  /* ── What happened ────────────────────────────────────────────────────── */

  /*
     A problem solved. info: { type, tid, counts, first, built, wrong } -
     counts: it was answered first (solve, mixed or test), so it says how
     well the pupil knows its kind; first: right the first time, without
     help; built: the whole model was drawn by the pupil; wrong: it was
     handed in wrong in a test, so it is tried and not solved. A template
     missed is noted, and forgotten when it is solved without help.
  */
  function solved(store, today, info, ctx) {
    const i = info || {};
    const streak = touch(store, today);
    if (!i.wrong) {
      store.solved++;
      store.days[today]++;
    }
    if (i.counts && i.tid && ID.test(i.tid)) {
      if (!i.first) store.tricky[i.tid] = store.tricky[i.tid] || today;
      else if (store.tricky[i.tid]) { delete store.tricky[i.tid]; store.flags.again = true; }
    }
    if (i.counts && KINDS.includes(i.type)) {
      const t = store.types[i.type] || (store.types[i.type] = { tries: 0, right: 0 });
      t.tries++;
      if (i.first) t.right++;
      if (i.first) { store.run.now++; store.run.best = Math.max(store.run.best, store.run.now); } else store.run.now = 0;
    }
    if (i.built) store.flags.built = true;
    return { streak, badges: award(store, today, ctx) };
  }

  /* A lesson done: its stars (the best are kept), and what that earned. */
  function finishLesson(store, id, accuracy, today, extra, ctx) {
    const e = extra || {};
    const n = stars(accuracy);
    const old = store.lessons[id];
    store.lessons[id] = { stars: Math.max(n, old ? old.stars : 0), times: (old ? old.times : 0) + 1 };
    store.last = id;
    if (e.steps) store.flags.steps = true;
    if (e.mixed) store.flags.mixed = true;
    if (e.hard) store.flags.hard = true;
    const streak = touch(store, today);
    return { stars: n, best: store.lessons[id].stars, firstTime: !old, streak, badges: award(store, today, ctx) };
  }

  /* A test handed in, its problems counted one by one with solved(). */
  function finishTest(store, right, of, today, ctx) {
    store.tests.push({ day: today, right, of });
    store.tests = store.tests.slice(-TESTS);
    if (of > 0 && right === of) store.flags.allright = true;
    const streak = touch(store, today);
    return { streak, badges: award(store, today, ctx) };
  }

  /* The templates missed, the one missed longest ago first. */
  const trickyList = store => Object.keys(store.tricky).sort((a, b) => (store.tricky[a] < store.tricky[b] ? -1 : store.tricky[a] > store.tricky[b] ? 1 : a < b ? -1 : 1));

  /* ── To another device and back ───────────────────────────────────────── */

  const CARRY_DAYS = 90;
  /* What has been done, short: { v, l: lessons, t: kinds, s: solved, d: the
     last ninety days, r: streak and run, b: badges, f: flags, k: tricky,
     p: tests }. The name and the settings stay where they are. */
  function carry(store) {
    const days = Object.keys(store.days).sort().slice(-CARRY_DAYS);
    return {
      v: 1,
      l: Object.entries(store.lessons).map(([k, e]) => `${k}.${e.stars}.${e.times}`),
      t: Object.entries(store.types).map(([k, e]) => `${k}.${e.tries}.${e.right}`),
      s: store.solved,
      d: days.map(k => `${k.replace(/-/g, '')}.${store.days[k]}`),
      r: [store.streak.count, store.streak.last, store.streak.best, store.run.now, store.run.best],
      b: Object.entries(store.badges).map(([k, d]) => `${k}.${d.replace(/-/g, '')}`),
      f: FLAGS.filter(k => store.flags[k]),
      k: Object.entries(store.tricky).map(([k, d]) => `${k}.${d.replace(/-/g, '')}`),
      p: store.tests.map(t => [t.day, t.right, t.of]),
    };
  }
  /* And read again: a store, or null when it is none. */
  function uncarry(raw) {
    if (!isObject(raw) || raw.v !== 1) return null;
    const list = v => (Array.isArray(v) ? v.filter(s => typeof s === 'string').map(s => s.split('.')) : []);
    const day = s => (/^\d{8}$/.test(s || '') ? `${s.slice(0, 4)}-${s.slice(4, 6)}-${s.slice(6)}` : null);
    const r = Array.isArray(raw.r) ? raw.r : [];
    const from = (v, fn) => Object.fromEntries(list(v).map(fn));
    return validate({
      lessons: from(raw.l, a => [a[0], { stars: Number(a[1]), times: Number(a[2]) }]),
      types: from(raw.t, a => [a[0], { tries: Number(a[1]), right: Number(a[2]) }]),
      solved: raw.s,
      days: from(raw.d, a => [day(a[0]), Number(a[1])]),
      streak: { count: r[0], last: r[1], best: r[2] }, run: { now: r[3], best: r[4] },
      badges: from(raw.b, a => [a[0], day(a[1])]),
      flags: Object.fromEntries((Array.isArray(raw.f) ? raw.f : []).map(k => [k, true])),
      tricky: from(raw.k, a => [a[0], day(a[1])]),
      tests: (Array.isArray(raw.p) ? raw.p : []).filter(Array.isArray).map(a => ({ day: a[0], right: a[1], of: a[2] })),
    });
  }

  /* The days in a row that end at `last`, and the longest there have been;
     end: the days after that one do not count. */
  function rows(days, end) {
    const keys = Object.keys(days).filter(k => !(end && k > end)).sort();
    let now = 0, best = 0, prev = null;
    for (const k of keys) {
      now = prev && addDays(prev, 1) === k ? now + 1 : 1;
      best = Math.max(best, now);
      prev = k;
    }
    return { count: now, last: prev, best };
  }
  /* The days in a row of two devices: what the days of both show. A row that
     is longer than the days that are kept goes on through those after it. */
  function joinStreak(a, b, days) {
    const all = Object.assign({}, days);
    for (const s of [a, b]) if (s.last) all[s.last] = true;
    const shown = rows(all);
    const after = s => Object.keys(all).filter(k => k > s.last).length;
    const on = s => (s.last && after(s) < shown.count ? s.count + after(s) : 0);
    const n = Math.max(shown.count, on(a), on(b));
    return { count: n, last: shown.last, best: Math.max(n, a.best, b.best, shown.best) };
  }
  /* The tests of two devices. Two of the same day with the same result are
     two, so they are counted: many(mine, theirs, test) says how many there are
     of one, of which the one device has so many and the other so many. */
  function joinTests(mine, theirs, many) {
    const has = (list, t) => list.filter(x => x.day === t.day && x.right === t.right && x.of === t.of).length;
    const out = [];
    for (const t of mine.concat(theirs)) if (has(out, t) < many(has(mine, t), has(theirs, t), t)) out.push(t);
    return out.sort((a, b) => (a.day < b.day ? -1 : a.day > b.day ? 1 : 0)).slice(-TESTS);
  }

  /* What two devices have, put together: of each thing the most, so that
     the same link opened twice adds nothing the second time. The name, the
     settings and the run under way are this one's. */
  function merge(store, other, today, ctx) {
    const out = validate(JSON.parse(JSON.stringify(store)));
    for (const [k, e] of Object.entries(other.lessons)) {
      const mine = out.lessons[k] || { stars: 0, times: 0 };
      out.lessons[k] = { stars: Math.max(mine.stars, e.stars), times: Math.max(mine.times, e.times) };
    }
    for (const [k, e] of Object.entries(other.types)) if (!out.types[k] || e.tries > out.types[k].tries) out.types[k] = { tries: e.tries, right: e.right };
    const days = Object.assign({}, out.days);
    for (const [k, n] of Object.entries(other.days)) days[k] = Math.max(days[k] || 0, n);
    out.days = Object.fromEntries(Object.entries(days).sort((a, b) => (a[0] < b[0] ? -1 : 1)).slice(-DAYS));
    out.solved = Math.max(out.solved, other.solved, Object.values(out.days).reduce((a, b) => a + b, 0));
    out.streak = joinStreak(out.streak, other.streak, out.days);
    out.run.best = Math.max(out.run.best, other.run.best);
    for (const [k, d] of Object.entries(other.badges)) if (!out.badges[k] || d < out.badges[k]) out.badges[k] = d;
    for (const k of FLAGS) if (other.flags[k]) out.flags[k] = true;
    for (const [k, d] of Object.entries(other.tricky)) if (!out.tricky[k] || d < out.tricky[k]) out.tricky[k] = d;
    out.tests = joinTests(out.tests, other.tests, (a, b) => Math.max(a, b));
    // What stood in the link may have come to the family already, and is not
    // to be counted there once more. So this is not the store that they know:
    // what is left of its mark only says whose it is.
    if (out.mark) out.mark = `${out.mark.split('.')[0]}.`;
    award(out, today, ctx);
    return out;
  }

  return {
    stars, dayKey, addDays, SETTINGS, WAYS, PADS, KINDS, FLAGS, blank, validate, cleanName, streakNow, touch, totalStars,
    weakTypes, trickyList, BADGES, award, solved, finishLesson, finishTest, carry, uncarry, merge,
    begun, DAYS, rows, joinStreak, joinTests,
  };
})();

if (typeof module !== 'undefined' && module.exports) module.exports = BM_GAME;
