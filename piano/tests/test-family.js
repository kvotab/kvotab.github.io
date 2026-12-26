/* node piano/tests/test-family.js - what a family's devices share of the
   store, and how two of them are put together. */
'use strict';

const G = require('../js/piano-game.js');
const S = require('../js/piano-songs.js');
const T = require('../js/piano-train.js');
const F = require('../js/piano-family.js');
const SYNC = require('../../family/js/family-sync.js');
const tryPart = require('../../family/tests/adapter.js');
const shared = require('./check.js');

const plain = x => JSON.parse(JSON.stringify(x));
/* The same thing with its keys in the order of the alphabet, all the way down. */
const sorted = v => (Array.isArray(v) ? v.map(sorted) : v && typeof v === 'object' ? Object.fromEntries(Object.keys(v).sort().map(k => [k, sorted(v[k])])) : v);
const check = (label, got, want = true) => shared.check(label, sorted(got), sorted(want));

/* ── A page with nothing drawn ─────────────────────────────────────────── */

function page(store = null, who = 'elsa') {
  const here = { store: G.validate(store), who, busy: false };
  const save = () => { here.disk = JSON.stringify(here.store); };
  here.parts = F.parts({ store: () => here.store, take: s => { here.store = s; save(); }, save, busy: () => here.busy });
  /* The page is opened again. */
  here.reopen = () => { here.store = G.validate(JSON.parse(here.disk)); };
  return here;
}

/* A family of such pages: sync() brings one in step as family.js does, one box
   after the other. lost() says whether an answer gets lost on its way. */
function family(lost = () => false) {
  const boxes = new Map();
  let n = 0;
  const newId = () => `i${9999 - ++n}`;   // each before the last one: the order of ids is not the order of things
  const drop = () => { if (lost()) throw new Error('lost'); };
  const names = (here, part, who = here.who) => (part.common ? 'latar' : who);
  function at(here, whose = here.who) {
    here.kept = here.kept || new Map();
    here.device = here.device || newId();
    return part => ({
      device: here.device, newId, whose: part.common ? '' : whose,
      net: {
        async get(box, not) { drop(); const b = boxes.get(box); return !b ? { ver: 0 } : b.ver === not ? { ver: b.ver } : { ver: b.ver, box: plain(b.box) }; },
        async put(box, ver, it, less) {
          drop();
          const b = boxes.get(box) || { ver: 0 };
          if (ver !== b.ver) return { ok: false, ver: b.ver, box: b.box && plain(b.box) };
          boxes.set(box, { ver: b.ver + 1, box: plain(it), less });
          drop();
          return { ok: true, ver: ver + 1 };
        },
      },
      keep: { async get(box) { return here.kept.get(box) || null; }, async put(box, it) { here.kept.set(box, plain(it)); } },
    });
  }
  return {
    box: name => plain(boxes.get(name).box.data),
    less: name => boxes.get(name).less,
    vers: () => [...boxes.values()].map(b => b.ver).join(),
    put(name, data) { const b = boxes.get(name); boxes.set(name, { ver: b.ver + 1, box: Object.assign({}, b.box, { data: plain(data) }) }); },
    async sync(...pages) {
      for (const here of pages) {
        here.said = [];
        for (const part of here.parts) here.said.push(await SYNC.run(names(here, part), part, at(here)(part)).catch(e => { if (e.message !== 'lost') throw e; return 'lost'; }));
      }
    },
    /* Somebody else plays there from now on. */
    async turn(here, who) {
      const [part] = here.parts;
      (await SYNC.turnTo(who, part, at(here, who)(part)))();
      here.who = who;
    },
    /* What the boxes hold today, and an earlier day brought back. */
    today: () => plain(Object.fromEntries([...boxes].map(([name, b]) => [name, b.box]))),
    async back(here, then) {
      for (const part of here.parts) {
        const how = at(here)(part);
        how.net.day = async box => [plain(then[box])];
        await SYNC.bringBack(names(here, part), part, how, 1);
      }
    },
  };
}
/* Until nobody has anything more to send or to take in: after how many times round.
   What each page goes on with then is what it has saved. */
async function rest(f, ...pages) {
  for (let i = 0; i < 6; i++) {
    const was = f.vers();
    await f.sync(...pages);
    if (f.vers() === was && pages.every(p => p.said.every(x => x === 'even'))) return pages.every(p => p.disk === JSON.stringify(p.store)) ? i : 'not saved';
  }
  return 'never';
}

/* What somebody does, as the page does it. */
const lesson = (here, id, day, accuracy = 1, notes = 10) => G.finishLesson(here.store, id, { accuracy, notes }, day);
const song = (here, id, day, more = {}) => G.finishSong(here.store, id, { accuracy: 1, notes: 10 }, day, more);
const write = (here, id, title, text, bpm = 90) => here.store.own.push({ id, title, text, time: 4, pickup: 0, bpm, own: true });
const D = n => G.addDays('2026-12-01', n - 1);
/* As the reset in piano.js, where it is shared. */
const begin = here => {
  const { mark, ownMark, own, settings } = here.store;
  here.store = G.validate({ mark, ownMark, own, settings: Object.assign({}, settings, { mic: false, openAll: false }) });
};
const titles = here => here.store.own.map(s => s.title);
const texts = here => here.store.own.map(s => [s.title, s.text]);

/* Two devices of one person, which have met. */
async function two(store = null) {
  const f = family();
  const [a, b] = [page(store), page()];
  await f.sync(a, b);
  return [f, a, b];
}

(async () => {
  /* ── What goes and what stays ─────────────────────────────────────────── */
  {
    const full = {
      xp: 90, days: { [D(1)]: 60, [D(2)]: 30 }, streak: { count: 2, last: D(2), best: 5 }, notes: 120, at: 'u1-fg',
      lessons: { 'u1-cde': { stars: 3, times: 2 }, 'u1-fg': { stars: 1, times: 1 } },
      songs: { noak: { stars: 2, times: 3, best: 0.8, top: 80, hard: [2, 5], key: 77 }, 'own-a': { stars: 1, times: 1, best: 0.4 } },
      skill: { t67: { s: 0.5, n: 4, day: D(1) } }, best: { chase: 12, copy: 5 }, review: { last: D(2), times: 3 },
      badges: { first: D(1) }, flags: { real: true }, own: [{ id: 'own-a', title: 'Visan', text: 'C D E2', time: 3, pickup: 1, bpm: 70 }],
      tune: -12, loudness: { floor: 0.002, typical: 0.1 },
      settings: { names: 'b', letters: 'never', keyNames: false, goal: 60, openAll: true, songLetters: true, sound: false, tick: false, anyOctave: true, mic: true, midi: true },
    };
    const f = family();
    const a = page(full);
    const b = page({ tune: 7, loudness: { floor: 0.001, typical: 0.3 }, settings: { mic: true } });
    await f.sync(a, b);
    const own = s => ({ tune: s.tune, loudness: s.loudness, here: ['sound', 'tick', 'anyOctave', 'mic', 'midi'].map(k => s.settings[k]) });
    const all = s => { const { mark, ownMark, tune, loudness, settings, ...x } = s; const { sound, tick, anyOctave, mic, midi, ...theirs } = settings; return { x, theirs }; };
    check('all that has been done, the settings and the songs are on the other device', all(b.store), all(G.validate(full)));
    check('the tuning, the loudness, the microphone and the sounds stay on each', [own(a.store), own(b.store)],
      [{ tune: -12, loudness: { floor: 0.002, typical: 0.1 }, here: [false, false, true, true, true] }, { tune: 7, loudness: { floor: 0.001, typical: 0.3 }, here: [true, true, false, true, false] }]);
    check('nor is any of them sent, nor a mark', /tune|loudness|sound|tick|anyOctave|mic|midi|mark/i.test(JSON.stringify([f.box('elsa'), f.box('latar')])), false);
    check('the two are at rest after that', await rest(f, a, b), 0);
    for (const here of [a, b]) here.reopen();
    check('... also when their pages are opened again', await rest(f, a, b), 0);
    check('each part has a mark of its own', [/^elsa\./.test(a.store.mark), /^\./.test(a.store.ownMark), a.store.mark === a.store.ownMark], [true, true, false]);
    const copy = G.merge(page().store, a.store);
    check('and somebody else\'s copy does not bring them', [copy.mark, copy.ownMark, G.merge(a.store, b.store).mark], [undefined, undefined, a.store.mark]);
  }

  /* ── Both have played ─────────────────────────────────────────────────── */
  {
    const [f, a, b] = await two({ xp: 100, days: { [D(1)]: 100 }, streak: { count: 1, last: D(1), best: 1 }, notes: 50, lessons: { 'u1-cde': { stars: 1, times: 2 } } });
    lesson(a, 'u1-cde', D(1)); lesson(a, 'u1-fg', D(2), 0.7);
    lesson(b, 'u1-cde', D(1), 0.7); lesson(b, 'u1-fg', D(2));
    await rest(f, a, b);
    check('the same day on two devices: the points of both', [b.store.xp, b.store.days], [100 + 25 + 25 + 20 + 30, { [D(1)]: 100 + 25 + 20, [D(2)]: 25 + 30 }]);
    check('... the notes too', b.store.notes, 90);
    check('... how often a lesson was done, one that is new to both too, and its better stars', b.store.lessons, { 'u1-cde': { stars: 3, times: 4 }, 'u1-fg': { stars: 3, times: 2 } });
    check('... and the day counts once in the row', b.store.streak, { count: 2, last: D(2), best: 2 });
    check('... the same on both', G.validate({ ...b.store, mark: '', ownMark: '' }), G.validate({ ...a.store, mark: '', ownMark: '' }));
  }
  {
    // Not in step for four days, and each used on every other.
    const [f, a, b] = await two();
    lesson(a, 'u1-cde', D(1)); lesson(b, 'u1-fg', D(2)); lesson(a, 'u1-fg', D(3)); lesson(b, 'u1-hand', D(4));
    check('used on alternate days, neither knows of a row', [a.store.streak.count, b.store.streak.count], [1, 1]);
    await rest(f, a, b);
    check('... together it is four days', [a.store.streak, b.store.streak], [{ count: 4, last: D(4), best: 4 }, { count: 4, last: D(4), best: 4 }]);
    lesson(a, 'u1-cde', D(5)); lesson(b, 'u1-cde', D(7));
    await rest(f, a, b);
    check('a day without playing begins a new row, and the best stays', a.store.streak, { count: 1, last: D(7), best: 5 });
  }
  {
    // Longer than its days show: what they say is not all there is.
    const [f, a, b] = await two({ xp: 5, days: { [D(9)]: 5 }, streak: { count: 30, last: D(9), best: 30 } });
    lesson(a, 'u1-cde', D(10)); lesson(b, 'u1-cde', D(11));
    await rest(f, a, b);
    check('a row that is longer than the days that are kept is not cut', a.store.streak, { count: 32, last: D(11), best: 32 });
  }
  {
    const [f, a, b] = await two({ review: { last: D(1), times: 4 }, best: { chase: 10 }, skill: { t60: { s: 0.5, n: 5, day: D(1) }, t62: { s: 0.5, n: 5, day: D(1) } }, badges: { first: D(2), goal: true } });
    const right = { accuracy: 1, notes: 0 };
    G.finishReview(a.store, right, D(2)); G.finishReview(b.store, right, D(2)); G.finishReview(b.store, right, D(2));
    await rest(f, a, b);
    check('the repetition done on both the same day counts once', a.store.review, { last: D(2), times: 5 });
    G.finishReview(a.store, right, D(3)); G.finishReview(b.store, right, D(4));
    await rest(f, a, b);
    check('... on different days, both', a.store.review, { last: D(4), times: 7 });
    for (const d of [5, 6, 7]) for (const here of [a, b]) G.finishReview(here.store, right, D(d));
    await rest(f, a, b);
    check('... and never more often than there have been days', b.store.review, { last: D(7), times: 10 });
    G.finishGame(a.store, 'chase', 14, {}, D(7)); G.finishGame(b.store, 'chase', 12, {}, D(7)); G.finishGame(b.store, 'ear', 3, {}, D(7));
    T.answer(a.store.skill, 't60', false, D(7)); T.answer(b.store.skill, 't60', true, D(8));
    for (let i = 0; i < 3; i++) T.answer(a.store.skill, 't62', false, D(8));
    T.answer(b.store.skill, 't62', true, D(8));
    const [late, more] = [plain(b.store.skill.t60), plain(a.store.skill.t62)];
    await rest(f, a, b);
    check('records: the better of both', a.store.best, { chase: 14, ear: 3 });
    check('how well a note is read: the later answer, and the same day the one after more', [a.store.skill.t60, b.store.skill.t62], [late, more]);
    a.store.badges = { goal: D(4), left: D(4), three: true, first: D(9) }; b.store.badges = { goal: D(3), left: D(5), three: D(8), first: true };
    await rest(f, a, b);
    check('badges: the first day, where there is a day', a.store.badges, { goal: D(3), left: D(4), three: D(8), first: D(9) });
  }
  {
    const [f, a, b] = await two();
    const right = { accuracy: 1, notes: 0 };
    for (const here of [a, b]) G.finishReview(here.store, right, D(3));
    await rest(f, a, b);
    check('the very first repetition, done on both the same day, counts once too', a.store.review, { last: D(3), times: 1 });
    for (const here of [a, b]) G.finishReview(here.store, right, D(6));
    await rest(f, a, b);
    check('... and one after some days without', a.store.review, { last: D(6), times: 2 });
    G.finishReview(b.store, right, D(7)); G.finishReview(a.store, right, D(8));
    await f.sync(a, b);
    G.finishReview(a.store, right, D(9));
    await rest(f, a, b);
    check('... and one that is heard of after a later one', b.store.review, { last: D(9), times: 5 });
  }
  {
    // One day the clock was ahead, by some months.
    const start = page();
    G.finishReview(start.store, { accuracy: 1, notes: 0 }, '2027-05-01');
    for (const d of [1, 2, 3]) lesson(start, 'u1-cde', D(d));
    const [f, a, b] = await two(start.store);
    check('a day from a clock that was ahead does not end the row on a device that is new', b.store.streak, { count: 3, last: D(3), best: 3 });
    G.finishReview(a.store, { accuracy: 1, notes: 0 }, D(4));
    for (const here of [a, b]) G.finishReview(here.store, { accuracy: 1, notes: 0 }, D(5));
    await rest(f, b, a);
    check('... nor where both go on, and no repetition is lost', [a.store.streak, a.store.review], [{ count: 5, last: D(5), best: 5 }, { last: D(5), times: 3 }]);
  }
  {
    const [f, a, b] = await two({ songs: { noak: { stars: 2, times: 3, best: 0.8, top: 60, hard: [2, 5], key: 77 } } });
    song(a, 'noak', D(1), { share: 80 });
    G.markHard(a.store, 'noak', [1, 2, 3], [1], 12);
    G.finishSong(b.store, 'noak', { accuracy: 0.9, notes: 4 }, D(1), { share: 70 });
    G.markHard(b.store, 'noak', [2, 5, 9], [9], 77);
    song(b, 'lucia', D(1)); song(a, 'lucia', D(1));
    await rest(f, a, b);
    const { hard, key, ...rec } = b.store.songs.noak;
    check('a song: the best of both, and how often it was played in all', rec, { stars: 3, times: 5, best: 1, top: 80 });
    check('... its missed notes with the text they belong to', [[9], 77].join() === [hard, key].join() || [[1], 12].join() === [hard, key].join(), true);
    check('... one that is new to both was played on both', a.store.songs.lucia.times, 2);
    G.markHard(b.store, 'noak', [1, 2, 3, 9], [], key);
    await rest(f, a, b);
    check('... and when they all come right they are gone on both', [a.store.songs.noak.hard, a.store.songs.noak.key], [undefined, undefined]);
  }
  {
    const [f, a, b] = await two();
    Object.assign(a.store.settings, { goal: 20, names: 'b' }); b.store.settings.goal = 60;
    await rest(f, a, b);
    check('settings: what was chosen on one, and where both chose the one who came last', [a.store.settings.goal, b.store.settings.goal, b.store.settings.names], [60, 60, 'b']);
    a.store.settings.songLetters = true;
    await rest(f, a, b);
    a.store.settings.songLetters = null;
    await rest(f, a, b);
    check('... and one that is taken back is so everywhere', b.store.settings.songLetters, null);
  }

  /* ── The first meeting ────────────────────────────────────────────────── */
  {
    // Moved from one to the other by a file once, and gone on with on both.
    const one = { xp: 100, notes: 80, days: { [D(1)]: 60, [D(2)]: 40 }, streak: { count: 2, last: D(2), best: 2 }, lessons: { 'u1-cde': { stars: 2, times: 3 }, 'u1-fg': { stars: 1, times: 1 } }, review: { last: D(2), times: 2 }, badges: { first: D(1) }, at: 'u1-fg', settings: { goal: 20 } };
    const other = { xp: 90, notes: 90, days: { [D(1)]: 60, [D(3)]: 30 }, streak: { count: 1, last: D(3), best: 1 }, lessons: { 'u1-cde': { stars: 3, times: 2 } }, review: { last: D(3), times: 2 }, badges: { first: D(3), three: D(3) }, at: 'u1-cde', settings: { goal: 60, names: 'b' } };
    const f = family();
    const [a, b] = [page(one), page(other)];
    await rest(f, a, b);
    check('at the first meeting nothing is counted twice: the larger of each', [a.store.xp, a.store.notes, a.store.days, a.store.lessons, a.store.review],
      [130, 90, { [D(1)]: 60, [D(2)]: 40, [D(3)]: 30 }, { 'u1-cde': { stars: 3, times: 3 }, 'u1-fg': { stars: 1, times: 1 } }, { last: D(3), times: 2 }]);
    check('... with the row of all the days, the first day of a badge and the family\'s settings', [b.store.streak, b.store.badges, b.store.at, b.store.settings.goal], [{ count: 3, last: D(3), best: 3 }, { first: D(1), three: D(3) }, 'u1-fg', 20]);
    check('... but what is chosen here stands where nobody has chosen there', [a.store.settings.names, b.store.settings.names], ['b', 'b']);
    check('... as when the one reads a file of the other', [a.store.xp, a.store.days, a.store.streak], (m => [m.xp, m.days, m.streak])(G.merge(G.validate(one), G.validate(other))));
  }

  /* ── Four hundred days ────────────────────────────────────────────────── */
  {
    const days = Object.fromEntries(Array.from({ length: 400 }, (_, k) => [G.addDays('2025-11-01', k), 20]));
    const last = G.addDays('2025-11-01', 399);
    const [f, a, b] = await two({ xp: 8000, days, streak: { count: 400, last, best: 400 } });
    lesson(a, 'u1-cde', G.addDays(last, 1));
    check('one that has played on yet another day comes to rest with the other', await rest(f, a, b), 1);
    const keys = here => Object.keys(here.store.days).sort();
    check('... with the same four hundred days', [keys(b).length, keys(b)[0], keys(b)[399], keys(a).join() === keys(b).join()], [400, '2025-11-02', G.addDays(last, 1), true]);
    check('... all the points, and all of the row', [b.store.xp, b.store.streak], [8030, { count: 401, last: G.addDays(last, 1), best: 401 }]);
    lesson(b, 'u1-cde', G.addDays(last, 2)); lesson(a, 'u1-cde', G.addDays(last, 3));
    await rest(f, a, b);
    check('... and when each goes on by itself', [keys(a).length, keys(a)[0], keys(a).join() === keys(b).join(), a.store.streak.count], [400, '2025-11-04', true, 403]);
  }

  /* ── Taken away ───────────────────────────────────────────────────────── */
  {
    const start = { xp: 100, days: { [D(1)]: 100 }, streak: { count: 9, last: D(1), best: 20 }, notes: 50, lessons: { 'u1-cde': { stars: 3, times: 2 }, 'u1-fg': { stars: 3, times: 2 } }, songs: { noak: { stars: 3, times: 1, best: 1 } },
      best: { chase: 9 }, review: { last: D(1), times: 7 }, badges: { first: D(1) }, flags: { real: true }, skill: { t60: { s: 1, n: 4, day: D(1) } }, at: 'u1-fg', settings: { names: 'b' }, own: [{ id: 'own-a', title: 'Visan', text: 'C D' }] };
    {
      const [f, a, b] = await two(start);
      begin(a);
      check('begun from the beginning: that comes to rest', await rest(f, a, b), 1);
      check('... nothing of it is left on the other device', F.untouched(b.store) && !Object.keys(b.store.badges).length, true);
      check('... but the family\'s songs, and how the notes are called', [titles(a), titles(b), b.store.settings.names], [['Visan'], ['Visan'], 'b']);
    }
    {
      const [f, a, b] = await two(start);
      begin(a);
      lesson(b, 'u1-fg', D(2), 0.7); G.finishReview(b.store, { accuracy: 1, notes: 0 }, D(2));
      await rest(f, a, b);
      check('while somebody plays on the other: what was done there since is left', [a.store.xp, a.store.days, a.store.notes, a.store.review, Object.keys(a.store.lessons)], [40, { [D(2)]: 40 }, 10, { last: D(2), times: 1 }, ['u1-fg']]);
      check('... and the row of days is that of those days', [a.store.streak, b.store.streak], [{ count: 1, last: D(2), best: 1 }, { count: 1, last: D(2), best: 1 }]);
    }
    {
      // Two rows of days in one is right only when nobody has begun anew: seen from the best of them, or from the points.
      for (const [what, was] of [['the row was long', { xp: 20, days: { [D(1)]: 10, [D(2)]: 10 }, streak: { count: 2, last: D(2), best: 6 } }], ['there were many points', { xp: 900, days: { [D(1)]: 10, [D(2)]: 10 }, streak: { count: 2, last: D(2), best: 2 } }]]) {
        const [f, a, b] = await two(was);
        begin(a);
        for (const d of [3, 4]) lesson(a, 'u1-cde', D(d));
        lesson(b, 'u1-cde', D(3));
        await rest(f, a, b);
        check(`... also when both go on, and ${what}`, [a.store.streak, Object.keys(a.store.days).sort()], [{ count: 2, last: D(4), best: 2 }, [D(3), D(4)]]);
      }
    }
    {
      const [f, a, b] = await two(start);
      for (const here of [a, b]) begin(here);
      await rest(f, a, b);
      check('begun from the beginning on both: there is nothing', [F.untouched(a.store), F.untouched(b.store)], [true, true]);
      check('... nor anything strange in the box', f.box('elsa'), plain(a.parts[0].out(a.store)));
    }
    {
      // Neither had heard of the other's beginning when they went on.
      const [f, a, b] = await two(start);
      for (const here of [a, b]) { begin(here); lesson(here, 'u1-cde', D(1), 0.7); G.finishReview(here.store, { accuracy: 1, notes: 2 }, D(1)); }
      lesson(b, 'u1-fg', D(2));
      await rest(f, a, b);
      const s = a.store;
      check('... and gone on from there on both: all that has been done since counts', [s.xp, s.days, s.notes, s.lessons, s.review, s.streak],
        [2 * (25 + 20) + 30, { [D(1)]: 90, [D(2)]: 30 }, 34, { 'u1-cde': { stars: 2, times: 2 }, 'u1-fg': { stars: 3, times: 1 } }, { last: D(1), times: 1 }, { count: 2, last: D(2), best: 2 }]);
    }
    {
      const [f, a, b] = await two({ ...start, songs: { noak: { stars: 3, times: 1, best: 1, hard: [1], key: 5 } } });
      const then = f.today();
      G.markHard(a.store, 'noak', [1], [], 5);
      await rest(f, a, b);
      await f.back(a, then);
      check('that no note is missed any longer is no loss, and an earlier day does not bring it back', [f.less('elsa'), a.store.songs.noak.hard], [0, undefined]);
      begin(a);
      a.store.own = [];
      await rest(f, a, b);
      lesson(b, 'u1-fg', D(2), 0.7); G.markHard(b.store, 'noak', [1, 2, 3], [3], 5); write(b, 'own-b', 'Ny', 'E F');
      await rest(f, a, b);
      await f.back(a, then);
      await rest(f, a, b);
      check('an earlier day brought back: what had gone is there again on both, and what has been done since is too', [b.store.xp, b.store.days, b.store.streak, b.store.lessons, titles(b), titles(a)],
        [125, { [D(1)]: 100, [D(2)]: 25 }, { count: 10, last: D(2), best: 20 }, { 'u1-cde': { stars: 3, times: 2 }, 'u1-fg': { stars: 3, times: 2 } }, ['Ny', 'Visan'], ['Ny', 'Visan']]);
      check('... and the notes missed are today\'s', b.store.songs.noak.hard, [3]);
      b.store.own.find(s => s.id === 'own-a').text = 'G A';
      await rest(f, a, b);
      await f.back(a, then);
      await rest(f, a, b);
      const visor = () => texts(b).filter(([t]) => t !== 'Ny').map(([, t]) => t).sort();
      check('... of a song that has been changed since both are there', visor(), ['C D', 'G A']);
      a.store.own.find(s => s.title === 'Visan (2)').text = 'E E';
      for (let i = 0; i < 2; i++) {
        await rest(f, a, b);
        await f.back(a, then);
        await rest(f, a, b);
      }
      check('... and that day once more: what has been made of the one that came back stays, too', visor(), ['C D', 'E E', 'G A']);
    }
    {
      const [f, a, b] = await two(start);
      const [was, own] = [plain(b.store), plain(b.store.own)];
      a.store = G.blank();
      await rest(f, a, b);
      check('a browser that has lost what it kept takes nothing away', [b.store.xp, b.store.lessons, b.store.own], [was.xp, was.lessons, own]);
      check('... and has it all again', [a.store.xp, a.store.streak, a.store.lessons, a.store.own], [was.xp, was.streak, was.lessons, own]);
      const { mark, ownMark, ...old } = plain(a.store);
      lesson(b, 'u1-cde', D(2));
      await f.sync(b);
      a.store = G.validate(old);
      await rest(f, a, b);
      check('nor does an older copy of the page, that knows of no marks', [a.store.xp, b.store.xp], [was.xp + 25, was.xp + 25]);
    }
    {
      const [f, a, b] = await two(start);
      const file = G.merge(G.blank(), G.validate({ xp: 700, days: { [D(3)]: 60 }, lessons: { 'u2-g': { stars: 2, times: 1 } }, own: [{ id: 'own-b', title: 'En till', text: 'E F' }] }));
      a.store = G.merge(a.store, file);
      await rest(f, a, b);
      check('what is read in from a file comes to the others, and takes nothing away', [b.store.xp, Object.keys(b.store.lessons).sort(), titles(b)], [700, ['u1-cde', 'u1-fg', 'u2-g'], ['Visan', 'En till']]);
    }
  }

  /* ── The family's songs ───────────────────────────────────────────────── */
  {
    const [f, a, b] = await two({ own: [{ id: 'own-b', title: 'Andra', text: 'E F' }, { id: 'own-a', title: 'Första', text: 'C D', time: 3, pickup: 1, bpm: 70 }] });
    check('a song that somebody has written is on the other device, where it was in the list', b.store.own, G.validate(a.store).own);
    write(b, 'own-c', 'Tredje', 'G A'); write(a, 'own-d', 'Fjärde', 'A G');
    await rest(f, a, b);
    check('each has written one: both are there, in one order', [titles(a), titles(a).join() === titles(b).join()], [['Andra', 'Första', 'Tredje', 'Fjärde'], true]);
    a.store.own = a.store.own.filter(s => s.id !== 'own-b');
    b.store.own.find(s => s.id === 'own-a').text = 'C D E';
    await rest(f, a, b);
    check('one that is taken away is gone everywhere, one that is changed is changed', [texts(a), texts(b)], Array(2).fill([['Första', 'C D E'], ['Tredje', 'G A'], ['Fjärde', 'A G']]));
    a.store.own = a.store.own.filter(s => s.id !== 'own-a');
    b.store.own.find(s => s.id === 'own-a').bpm = 110;
    await rest(f, a, b);
    check('taken away here and changed there: it stays', a.store.own.find(s => s.id === 'own-a').bpm, 110);
    a.store.own.find(s => s.id === 'own-c').text = 'G G'; b.store.own.find(s => s.id === 'own-c').text = 'A A';
    await rest(f, a, b);
    const both = texts(b).filter(([t]) => /^Tredje/.test(t));
    check('changed on both: neither is lost', [both, texts(a).filter(([t]) => /^Tredje/.test(t))], Array(2).fill([['Tredje', 'A A'], ['Tredje (2)', 'G G']]));
    check('... and that is the end of it', [await rest(f, a, b), new Set(a.store.own.map(s => s.id)).size, a.store.own.length], [0, 4, 4]);
  }
  {
    const f = family();
    const [a, b] = [page({ own: [{ id: 'own-a', title: 'Visan', text: 'C D' }, { id: 'own-b', title: 'Lika', text: 'E E' }] }), page({ own: [{ id: 'own-a', title: 'Visan', text: 'C D E' }, { id: 'own-b', title: 'Lika', text: 'E E' }] })];
    await rest(f, a, b);
    check('at the first meeting: a song of which there are two versions is there in both, one that is the same once', [texts(a), texts(b)], Array(2).fill([['Visan', 'C D'], ['Lika', 'E E'], ['Visan (2)', 'C D E']]));
  }
  {
    const many = (n, from) => ({ own: Array.from({ length: n }, (_, k) => ({ id: `own-${from + k}`, title: `Låt ${from + k}`, text: 'C D' })) });
    const f = family();
    const [a, b] = [page(many(30, 100)), page(many(30, 200))];
    await rest(f, a, b);
    check('more than one can write on a device: none is lost', [a.store.own.length, titles(a).join() === titles(b).join()], [60, true]);
    const [c, d] = [page(many(90, 300)), page(many(90, 400))];
    await rest(f, a, b, c, d);
    check('more than there is room for: the same ones everywhere, and at rest', [[a, b, c, d].map(x => x.store.own.length), new Set([a, b, c, d].map(x => titles(x).join())).size], [[200, 200, 200, 200], 1]);
  }
  {
    // A parent writes, two children play.
    const f = family();
    const [a, b] = [page(null, 'mamma'), page(null, 'elsa')];
    write(a, 'own-a', 'Visan', 'C D E');
    a.store.tune = 5; a.store.loudness = { floor: 0.002, typical: 0.1 }; a.store.settings.mic = true; a.store.settings.goal = 60;
    await rest(f, a, b);
    song(b, 'own-a', D(1)); lesson(a, 'u1-cde', D(1)); G.finishGame(a.store, 'chase', 9, {}, D(1)); T.answer(a.store.skill, 't60', true, D(1));
    await rest(f, a, b);
    check('two who play: the songs are both\'s, what each has done is their own', [titles(b), Object.keys(a.store.songs), Object.keys(b.store.lessons), b.store.xp], [['Visan'], [], [], 10]);
    await f.turn(a, 'elsa');
    await rest(f, a, b);
    check('somebody else plays here: their progress, the family\'s songs, this device\'s microphone', [a.store.xp, Object.keys(a.store.lessons), titles(a), a.store.tune, a.store.settings.mic, /^elsa\./.test(a.store.mark)], [10, [], ['Visan'], 5, true, true]);
    await f.turn(a, 'mamma');
    check('... and the first one back again', [a.store.xp, Object.keys(a.store.lessons), a.store.best, Object.keys(a.store.skill), titles(a)], [37, ['u1-cde'], { chase: 9 }, ['t60'], ['Visan']]);
    a.store.own[0].text = 'C D E F';
    await f.turn(a, 'opa');
    check('... and one who has never played begins from the beginning, with the songs and what this device knows of its piano', [F.untouched(a.store), titles(a), a.store.settings.goal, a.store.tune, a.store.loudness], [true, ['Visan'], 40, 5, { floor: 0.002, typical: 0.1 }]);
    await rest(f, a, b);
    check('a song that was changed just before goes to the others all the same', texts(b), [['Visan', 'C D E F']]);
  }
  {
    const [f, a, b] = await two();
    b.busy = true;
    lesson(a, 'u1-cde', D(1)); lesson(b, 'u1-fg', D(1));
    await f.sync(a, b, a);
    check('while somebody is in the middle of something nothing is changed there; what has been done there is sent', [b.said[0], b.store.xp, a.store.xp], ['waiting', 30, 60]);
  }
  check('to write a song or choose a setting is not to have played, to play a lesson is', [
    F.untouched(G.validate({ own: [{ id: 'own-a', title: 'V', text: 'C D' }], badges: { own: D(1) }, settings: { names: 'b', goal: 20 }, tune: 5 })),
    F.untouched(G.validate({ xp: 4 })), F.untouched(G.validate({ skill: { t60: { s: 1, n: 1, day: D(1) } } })),
  ], [true, false, false]);

  /* ── What comes out of a box is somebody else's text ──────────────────── */
  {
    const [f, a, b] = await two({ xp: 100, days: { [D(1)]: 100 }, streak: { count: 3, last: D(1), best: 3 }, notes: 5, lessons: { 'u1-cde': { stars: 3, times: 1 } }, songs: { noak: { stars: 2, times: 1, best: 0.8 } }, own: [{ id: 'own-a', title: 'Visan', text: 'C D' }], settings: { goal: 60 } });
    const [mine, songs] = [f.box('elsa'), f.box('latar')];
    f.put('elsa', { points: { days: 'x', streak: null }, notes: null, lessons: null, songs: [], skill: 7, best: 'x', badges: null, flags: undefined, settings: 'x', review: 3 });
    f.put('latar', { songs: { 'own-a': 'x', 'own-<b>': { title: 'T', text: 'C' }, 'own-q': { title: 5, text: 'C' }, __proto__: { title: 'T', text: 'C' }, 'own-r': { title: '<b>R</b>', text: 'E F', time: 99, bpm: 'x', more: [1] } }, order: 'x' });
    lesson(b, 'u1-fg', D(2)); b.store.own[0].text = 'C D E';
    await rest(f, a, b);
    check('a box with rubbish in it takes nothing away', [b.store.xp, b.store.days, b.store.lessons, b.store.songs.noak.stars, b.store.streak.best, b.store.notes, b.store.settings.goal],
      [130, { [D(1)]: 100, [D(2)]: 30 }, { 'u1-cde': { stars: 3, times: 1 }, 'u1-fg': { stars: 3, times: 1 } }, 2, 4, 15, 60]);
    check('... and what is no song is none', b.store.own.map(s => [s.id, s.title, s.text, s.time, s.bpm]), [['own-a', 'Visan', 'C D E', 4, 90], ['own-r', '<b>R</b>', 'E F', 4, 90]]);
    f.put('elsa', Object.assign({}, mine, { settings: { goal: 20, mic: true, sound: false } }));
    await rest(f, a, b);
    check('nor does one turn a microphone on, or the sound off', [b.store.settings.goal, b.store.settings.mic, b.store.settings.sound], [20, false, true]);
    f.put('elsa', Object.assign(mine, { later: { x: 1 }, points: Object.assign(mine.points, { gems: 3 }), review: { last: null, times: 0, list: [1] }, badges: { first: { toString: 1 } } }));
    f.put('latar', Object.assign(songs, { colours: 2, order: [{ toString: 1 }, 5, null, 'own-a'] }));
    song(a, 'noak', D(3)); G.finishReview(a.store, { accuracy: 1, notes: 0 }, D(3)); write(a, 'own-s', 'Ny', 'C C');
    await rest(f, a, b, page({ xp: 5, days: { [D(3)]: 5 }, review: { last: D(3), times: 2 }, badges: { first: D(3) } }));
    const now = f.box('elsa');
    check('what a newer version of the page has put there stays there', [now.later, now.points.gems, now.review.list, f.box('latar').colours], [{ x: 1 }, 3, [1], 2]);
  }

  /* ── The check of the store ───────────────────────────────────────────── */
  check('the marks go through the check, and nothing that is none', ['mark', 'ownMark'].map(k => ['p.x', '', 7, null, 'x'.repeat(81), 'x'.repeat(80)].map(v => (G.validate({ [k]: v })[k] || '').length)), Array(2).fill([3, 0, 0, 0, 0, 80]));

  /* ── Three devices, at random ─────────────────────────────────────────── */
  const chance = seed => () => { seed = (seed * 48271) % 2147483647; return seed / 2147483647; };
  const [rounds, seed] = [Number(process.argv[2]) || 60, Number(process.argv[3]) || 1];
  const LESSONS = S.ORDER.slice(0, 12).map(e => e.id);
  const any = (list, r) => list[Math.floor(r() * list.length)];
  const day = r => D(1 + Math.floor(r() * 9));
  const accuracy = r => any([1, 0.93, 0.75, 0.4], r);
  const play = [
    ({ store: s }, r) => G.finishLesson(s, any(LESSONS, r), { accuracy: accuracy(r), notes: 5, real: r() < 0.3 }, day(r), { concert: r() < 0.3 }),
    ({ store: s }, r) => G.finishSong(s, any(['noak', 'lucia', 'own-a'], r), { accuracy: accuracy(r), notes: 7 }, day(r), { share: any([0, 60, 100], r), part: r() < 0.3 }),
    ({ store: s }, r) => { G.markHard(s, any(['noak', 'lucia'], r), [1, 2, 3, 4], r() < 0.3 ? [] : [any([1, 2, 3, 4], r)], any([5, 6], r)); },
    ({ store: s }, r) => G.finishReview(s, { accuracy: accuracy(r), notes: 3 }, day(r)),
    ({ store: s }, r) => G.finishGame(s, any(G.GAMES, r), Math.floor(r() * 40), { notes: 2 }, day(r)),
    ({ store: s }, r) => { T.answer(s.skill, any(['t60', 't62', 'b48'], r), r() < 0.7, day(r)); },
  ];
  const settle = [({ store: s }, r) => { s.settings.goal = any([20, 40, 60], r); }, ({ store: s }, r) => { s.settings.songLetters = any([null, true, false], r); }];
  const on = k => () => { const here = page(); here.part = here.parts[k]; return here; };
  await tryPart({
    page: on(0), rounds, seed, check: (what, ...a) => check(`one person's: ${what}`, ...a),
    adds: [...play, ...settle], acts: [begin],
    things: x => ['lessons', 'songs', 'skill', 'best', 'badges', 'flags'].flatMap(k => Object.keys(x[k]).map(id => `${k} ${id}`)).concat(Object.keys(x.points.days)),
  });
  let n = 0;
  await tryPart({
    page: on(1), rounds, seed, check: (what, ...a) => check(`the songs: ${what}`, ...a),
    adds: [here => write(here, `own-${(++n).toString(36)}`, `Låt ${n}`, 'C D')],
    acts: [
      ({ store: s }, r) => { if (s.own.length) s.own.splice(Math.floor(r() * s.own.length), 1); },
      ({ store: s }, r) => { if (s.own.length) any(s.own, r).text = `C D ${any(['E', 'F', 'G'], r)}`; },
    ],
    things: x => Object.values(x.songs).map(s => s.title),
  });
  {
    /* Everything that is counted, counted once: whatever gets lost on the way. */
    const r = chance(seed);
    let wrong = '';
    for (let i = 0; i < rounds && !wrong; i++) {
      let calm = true;
      const f = family(() => !calm && r() < 0.15);
      const pages = [page(), page(), page()];
      await f.sync(...pages);
      calm = false;
      const count = { xp: 0, notes: 0, days: {}, lessons: {} };
      for (let k = 0; k < 40; k++) {
        const here = any(pages, r);
        if (r() < 0.5) { await f.sync(here); continue; }
        const [id, d] = [any(LESSONS, r), day(r)];
        const { xp } = G.finishLesson(here.store, id, { accuracy: accuracy(r), notes: 5 }, d);
        count.xp += xp; count.notes += 5; count.days[d] = (count.days[d] || 0) + xp; count.lessons[id] = (count.lessons[id] || 0) + 1;
      }
      calm = true;
      await rest(f, ...pages);
      const got = pages.map(({ store: s }) => ({ xp: s.xp, notes: s.notes, days: s.days, lessons: Object.fromEntries(Object.entries(s.lessons).map(([id, x]) => [id, x.times])) }));
      if (got.some(g => JSON.stringify(sorted(g)) !== JSON.stringify(sorted(count)))) wrong = `${i}: ${JSON.stringify(sorted([count, ...got]))}`;
    }
    check('three devices, answers lost on the way: every point, note and lesson is counted once', wrong, '');
  }

  shared.done();
})();
