/* Right and wrong, stars, points and days in a row for piano.html.

     node piano/tests/test-game.js

   Exit status is 0 when every check passes. */
const G = require('../js/piano-game.js');
const { check, done } = require('./check.js');

const key = (midi, more) => Object.assign({ midi, source: 'screen', t: 0, again: false }, more || {});

/* ── The right key ─────────────────────────────────────────────────────── */

check('the same key is right, another is not', [G.matches(60, key(60)), G.matches(60, key(62)), G.matches(60, key(72))], [true, false, false]);
check('another octave counts only when asked, and only by microphone',
  [G.matches(60, key(72, { source: 'mic' }), { anyOctave: true }), G.matches(60, key(72), { anyOctave: true }), G.matches(60, key(72, { source: 'mic' }), {}), G.matches(60, key(67, { source: 'mic' }), { anyOctave: true })],
  [true, false, false, false]);

/* ── At the player's own pace ──────────────────────────────────────────── */

{
  const w = G.createWait([60, 62, 64]);
  check('wait: the right key moves on', (r => [r.kind, r.index, r.done])(w.hear(key(60))), ['right', 0, false]);
  check('wait: a wrong key stays, with no hint yet', (r => [r.kind, r.index, r.showHint])(w.hear(key(65))), ['wrong', 1, false]);
  check('wait: the second wrong key shows the hint', w.hear(key(67)).showHint, true);
  w.hear(key(69));
  check('wait: three wrong keys on one note cost one mark', w.mistakes(), 1);
  w.hear(key(62));
  check('wait: the last right key ends it', (r => [r.kind, r.done])(w.hear(key(64))), ['right', true]);
  check('wait: two of three right the first time', [w.accuracy().toFixed(3), w.done()], ['0.667', true]);
  check('wait: after the end nothing counts', w.hear(key(60)).kind, 'ignore');
}
{
  const w = G.createWait([60, 62, 62, 64]);
  w.hear(key(60, { source: 'mic', t: 1000 }));
  check('microphone: the note just played, heard again as it rings, is no mistake', w.hear(key(60, { source: 'mic', t: 1400 })).kind, 'ignore');
  check('microphone: a second strike of it much later is', w.hear(key(60, { source: 'mic', t: 3000 })).kind, 'wrong');
  check('microphone: but not when the listener calls it the same note swelling', w.hear(key(60, { source: 'mic', t: 5000, again: true })).kind, 'ignore');
  check('microphone: one wrong key heard twice running costs once', [w.hear(key(67, { source: 'mic', t: 6000 })).kind, w.hear(key(67, { source: 'mic', t: 6300 })).kind], ['wrong', 'ignore']);
  w.hear(key(62, { source: 'mic', t: 7000 }));
  check('microphone: a repeated note in the melody takes a second strike', w.hear(key(62, { source: 'mic', t: 7400, again: true })).kind, 'right');
  check('on the screen a repeated wrong key is wrong each time', (v => [v.hear(key(61)).kind, v.hear(key(61)).kind])(G.createWait([60])), ['wrong', 'wrong']);
}

/* ── In time ───────────────────────────────────────────────────────────── */

{
  const notes = [{ midi: 60, start: 0 }, { midi: 62, start: 1 }, { midi: 62, start: 2 }, { midi: 64, start: 3 }];
  const T = G.createTempo(notes, 120);
  check('tempo: at 120 a beat is half a second', [T.times, T.beat], [[0, 0.5, 1, 1.5], 0.5]);
  check('tempo: the window is never under a quarter second', T.window, 0.26);
  check('tempo: on the beat is a hit', (r => [r.kind, r.index])(T.hear(key(60), 0.02)), ['hit', 0]);
  check('tempo: the wrong key is not', T.hear(key(65), 0.5).kind, 'extra');
  check('tempo: of two notes alike, the nearer one is taken', T.hear(key(62), 0.9).index, 2);
  check('tempo: and the other is still there for its own moment', T.hear(key(62), 0.6).index, 1);
  check('tempo: too late is no hit', T.hear(key(64), 1.9).kind, 'extra');
  check('tempo: a note gone by is swept as missed, once', [T.sweep(1.8), T.sweep(2)], [[3], []]);
  const res = T.result();
  check('tempo: three of four', [res.hits, res.total, res.accuracy], [3, 4, 0.75]);
  check('tempo: the player ran a little late on average', res.late > 0 && res.late < 0.1, true);
  check('tempo: a slow tempo has a wider window, up to half a second', [G.createTempo(notes, 60).window, G.createTempo(notes, 40).window], [0.45, 0.5]);
}
check('stars: 90 % three, 70 % two, anything one', [1, 0.9, 0.89, 0.7, 0.69, 0].map(G.stars), [3, 3, 2, 2, 1, 1]);

/* ── Days ──────────────────────────────────────────────────────────────── */

check('a day is the local date', G.dayKey(new Date(2026, 10, 19, 23, 59)), '2026-11-19');
check('days are added over a month and a year', [G.addDays('2026-11-30', 1), G.addDays('2026-12-31', 1), G.addDays('2026-03-01', -1)], ['2026-12-01', '2027-01-01', '2026-02-28']);

/* ── What is remembered ────────────────────────────────────────────────── */

check('nothing stored is a clean start', G.validate(null), G.blank());
check('rubbish stored is a clean start', G.validate({ xp: -5, days: 'x', lessons: [1], streak: { count: 9 }, settings: { goal: 7, names: 'x' }, own: [{ text: 5 }] }), G.blank());
{
  const s = G.validate({ xp: 120, lessons: { 'u1-cde': { stars: 9, times: 2 }, '<script>': { stars: 1 } }, settings: { names: 'b', goal: 60, sound: false }, streak: { count: 3, last: '2026-11-18', best: 2 }, tune: -80,
    own: [{ id: 'own-a1', title: 'Min låt', text: 'C D E', time: 3, bpm: 500 }] });
  check('what is stored is kept, within bounds', [s.xp, s.lessons, s.settings.names, s.settings.goal, s.settings.sound, s.streak, s.tune],
    [120, { 'u1-cde': { stars: 3, times: 2 } }, 'b', 60, false, { count: 3, last: '2026-11-18', best: 3 }, -50]);
  check('an own song is kept, its tempo within reason', s.own, [{ id: 'own-a1', title: 'Min låt', text: 'C D E', time: 3, pickup: 0, bpm: 160, own: true }]);
}
check('how loud the piano came in is kept, and nonsense is not',
  [G.validate({ loudness: { floor: 0.0006, typical: 0.002 } }).loudness, G.validate({ loudness: { floor: 'x', typical: 0.002 } }).loudness,
    G.validate({ loudness: { floor: 0.0006, typical: 3 } }).loudness, G.validate({ loudness: [0.0006, 0.002] }).loudness, G.blank().loudness],
  [{ floor: 0.0006, typical: 0.002 }, null, null, null, null]);

/* ── Lessons, points, days in a row ────────────────────────────────────── */

{
  const s = G.blank();
  const a = G.finishLesson(s, 'u1-cde', { accuracy: 1, notes: 12, real: false }, '2026-11-19');
  check('a first lesson, all right: three stars, 30 points', [a.stars, a.xp, a.firstTime, s.xp, s.notes], [3, 30, true, 30, 12]);
  check('the first day is one day in a row', [a.streak, s.streak], [{ before: 0, after: 1, grew: true }, { count: 1, last: '2026-11-19', best: 1 }]);
  check('badges: the first lesson and three stars', a.badges.map(b => b.id), ['first', 'three']);
  const b = G.finishLesson(s, 'u1-cde', { accuracy: 0.5, notes: 6, real: true }, '2026-11-19');
  check('the same lesson again, worse: 15 points, the three stars stay', [b.stars, b.best, b.xp, s.lessons['u1-cde']], [1, 3, 15, { stars: 3, times: 2 }]);
  check('a second lesson the same day does not add a day', b.streak, { before: 1, after: 1, grew: false });
  check('the goal of 40 is reached by the second lesson', [a.goal.reached, b.goal.reached, b.goal.after], [false, true, 45]);
  check('badges are given once: now the real piano and the goal', b.badges.map(x => x.id), ['real', 'goal']);
  const c = G.finishLesson(s, 'u1-fg', { accuracy: 0.8, notes: 10 }, '2026-11-20');
  check('the next day makes two in a row', [c.streak.after, c.stars, c.xp], [2, 2, 25]);
  const d = G.finishLesson(s, 'u1-hand', { accuracy: 1, notes: 10 }, '2026-11-21');
  check('three days: the badge', [d.streak.after, d.badges.map(x => x.id)], [3, ['streak3']]);
  check('the count holds through the next day, and is over the day after', [G.streakNow(s, '2026-11-22'), G.streakNow(s, '2026-11-23')], [3, 0]);
  const e = G.finishLesson(s, 'u1-noak1', { accuracy: 1, notes: 10 }, '2026-11-25');
  check('after a missed day it starts again at one, the best kept', [e.streak, s.streak.best], [{ before: 0, after: 1, grew: true }, 3]);
  check('the last seven days', G.week(s, '2026-11-25').map(x => (x.met ? 2 : x.xp ? 1 : 0)), [2, 1, 1, 0, 0, 0, 1]);
  check('stars in all', G.totalStars(s), 11);
}
{
  // A clock that was ahead for a day, and then right again.
  const s = G.blank(), play = day => G.finishLesson(s, 'u1-cde', { accuracy: 1, notes: 12 }, day).streak;
  for (const day of ['2026-12-21', '2026-12-22', '2026-12-23', '2027-03-01']) play(day);
  check('a day from a clock that was ahead does not end the row', [G.streakNow(s, '2026-12-23'), G.streakNow(s, '2026-12-24')], [3, 3]);
  check('... which goes on the next day', [play('2026-12-24'), play('2026-12-24'), s.streak], [{ before: 3, after: 4, grew: true }, { before: 4, after: 4, grew: false }, { count: 4, last: '2026-12-24', best: 4 }]);
  check('... and is over after a day without playing', [G.streakNow(s, '2026-12-26'), play('2026-12-26').after], [0, 1]);
  // One that was behind: the days show what the count missed.
  const b = G.validate({ xp: 90, days: { '2026-12-21': 30, '2026-12-22': 30, '2026-12-23': 30 }, streak: { count: 1, last: '2026-12-23', best: 3 } });
  check('where the days show a longer row than was counted, the days are right', G.streakNow(b, '2026-12-23'), 3);
}
{
  const s = G.blank();
  const xmas = n => () => n;
  const a = G.finishLesson(s, 'u2-bj5', { accuracy: 0.95, notes: 49 }, '2026-12-01', { concert: true, xmas: xmas(1) });
  check('a concert: its own badge, and the Christmas one', a.badges.map(b => b.id).filter(b => ['concert', 'xmas1', 'perfect'].includes(b)), ['concert', 'xmas1']);
  const b = G.finishLesson(s, 'u2-bj5', { accuracy: 1, notes: 51 }, '2026-12-01', { concert: true, xmas: xmas(1) });
  check('a concert without a miss', [b.badges.some(x => x.id === 'perfect'), b.badges.some(x => x.id === 'concert')], [true, false]);
  const c = G.finishSong(s, 'stilla', { accuracy: 0.75, notes: 30 }, '2026-12-01');
  check('a song from the list: two stars, 8 points', [c.stars, c.xp, s.songs.stilla], [2, 8, { stars: 2, best: 0.75, times: 1 }]);
}
check('levels: 60 points more for each', [0, 59, 60, 179, 180, 360].map(x => G.level(x).level), [1, 1, 2, 2, 3, 4]);
check('level: how far into it', G.level(100), { level: 2, into: 40, need: 120 });
check('26 badges, each with a name, a way to it and a picture', [G.BADGES.length, G.BADGES.every(b => b.title && b.how && b.icon && typeof b.test === 'function'), new Set(G.BADGES.map(b => b.id)).size], [26, true, 26]);

/* ── A song in time, and the notes missed ──────────────────────────────── */

{
  const s = G.blank();
  G.finishSong(s, 'blinka', { accuracy: 0.95, notes: 40 }, '2026-12-01', { share: 60 });
  check('a song that goes well in time keeps the tempo it went well at', s.songs.blinka, { stars: 3, best: 0.95, times: 1, top: 60 });
  G.finishSong(s, 'blinka', { accuracy: 0.8, notes: 30 }, '2026-12-01', { share: 100 });
  check('one that goes less well at a higher tempo does not raise it', [s.songs.blinka.top, s.songs.blinka.best], [60, 0.95]);
  G.finishSong(s, 'blinka', { accuracy: 0.95, notes: 30 }, '2026-12-01', { share: 80, ladder: true });
  check('on the ladder, not yet at the top: no badge', [s.songs.blinka.top, !!s.badges.ladder], [80, false]);
  G.finishSong(s, 'blinka', { accuracy: 0.92, notes: 30 }, '2026-12-01', { share: 100, ladder: false });
  check('the top is the highest that went well; no ladder, no badge for it', [s.songs.blinka.top, !!s.badges.ladder], [100, false]);
  const l = G.finishSong(s, 'blinka', { accuracy: 0.92, notes: 30 }, '2026-12-01', { share: 100, ladder: true });
  check('on the ladder there is', l.badges.some(b => b.id === 'ladder'), true);
  const p = G.finishSong(s, 'lucia', { accuracy: 1, notes: 9 }, '2026-12-01', { part: true, share: 100 });
  check('a part of a song gives points, but no stars to the song', [p.stars, p.xp, s.songs.lucia], [3, 10, undefined]);

  check('the notes missed are kept by their place', G.markHard(s, 'lucia', [0, 1, 2, 3, 4, 5, 6, 7], [2, 5], 111), [2, 5]);
  check('... with the song, which still has no stars', s.songs.lucia, { stars: 0, best: 0, times: 0, hard: [2, 5], key: 111 });
  check('a run over some of them clears those that came and adds those that did not', G.markHard(s, 'lucia', [4, 5, 6, 7], [7], 111), [2, 7]);
  check('a song written over begins afresh', G.markHard(s, 'lucia', [0, 1], [1], 222), [1]);
  check('none missed, nothing kept', [G.markHard(s, 'lucia', [0, 1], [], 222), s.songs.lucia], [[], { stars: 0, best: 0, times: 0 }]);
  G.markHard(s, 'blinka', [3], [3], 9);
  G.finishSong(s, 'blinka', { accuracy: 1, notes: 1 }, '2026-12-02', { share: 60 });
  check('playing it through does not lose the marks, nor the top', [s.songs.blinka.hard, s.songs.blinka.top, s.songs.blinka.times], [[3], 100, 6]);
}

/* ── The day's repetition, and the games ───────────────────────────────── */

{
  const s = G.blank();
  const a = G.finishReview(s, { accuracy: 0.95, notes: 20, real: true }, '2026-12-01');
  const b = G.finishReview(s, { accuracy: 0.5, notes: 20 }, '2026-12-01');
  check('repetition: twenty points once a day, then eight', [a.xp, a.firstToday, a.stars, b.xp, b.firstToday, s.review], [20, true, 3, 8, false, { last: '2026-12-01', times: 1 }]);
  const badges = ['2026-12-02', '2026-12-03', '2026-12-04', '2026-12-05'].map(d => G.finishReview(s, { accuracy: 1, notes: 1 }, d).badges.map(x => x.id).includes('review5'));
  check('repetition: a badge on the fifth day', badges, [false, false, false, true]);
  check('repetition: it counts as a day in a row', s.streak.count, 5);
  const c = G.finishGame(s, 'chase', 14, { notes: 14 }, '2026-12-05');
  check('hunt: 14 notes, a record, five points and one for each four', [c.score, c.record, c.before, c.xp, s.best], [14, true, 0, 8, { chase: 14 }]);
  const d = G.finishGame(s, 'chase', 14, { notes: 14 }, '2026-12-05');
  check('hunt: as many again is no record', [d.record, d.before], [false, 14]);
  const low = G.finishGame(s, 'chase', 3, { notes: 3 }, '2026-12-05');
  check('hunt: fewer leaves the record as it was', [low.record, s.best.chase], [false, 14]);
  const hunts = r => r.badges.map(x => x.id).filter(x => /^chase/.test(x));
  check('hunt: the badge for fifteen, and for thirty on the bass staff', [hunts(G.finishGame(s, 'chase', 15, {}, '2026-12-05')), hunts(G.finishGame(s, 'chaseBass', 30, {}, '2026-12-05'))], [['chase15'], ['chase30']]);
  const e = G.finishGame(s, 'ear', 7, { notes: 28 }, '2026-12-05');
  check('copying: seven notes by ear, twelve points and the badge', [e.xp, e.badges.some(x => x.id === 'copy7'), s.best.ear], [12, true, 7]);
  check('the points for a game have an end', G.finishGame(s, 'chase', 200, {}, '2026-12-05').xp, 15);
}
{
  const s = G.blank();
  G.finishLesson(s, 'u15-ln3', { accuracy: 0.9, notes: 40 }, '2026-12-01', { concert: true, left: true });
  check('a concert with the left hand has its badge, and the lesson finished last is remembered', ['left', 'concert'].map(b => !!s.badges[b]).concat(s.at), [true, true, 'u15-ln3']);
}

/* ── Read back, and two devices made into one ──────────────────────────── */

{
  const s = G.validate({
    at: 'u3-a', skill: { t67: { s: 3, n: 4, day: '2026-12-01' }, x9: { s: 1, n: 1, day: '2026-12-01' }, b48: { s: 0.5, n: 1, day: 'igår' } }, best: { chase: 12, other: 9, copy: -4 },
    review: { last: '2026-12-01', times: 3 }, songs: { noak: { stars: 2, times: 1, top: 80, hard: [5, 2, 2, -1, 'x'], key: 77 }, blinka: { stars: 1, times: 1, top: 700, hard: [1] } }, settings: { songLetters: false, midi: true },
  });
  check('what is new in the store is checked too', [s.at, s.skill, s.best, s.review, s.settings.songLetters, s.settings.midi], ['u3-a', { t67: { s: 1, n: 4, day: '2026-12-01' } }, { chase: 12 }, { last: '2026-12-01', times: 3 }, false, true]);
  check('a lesson has stars and times and no more; a mark that is none, a day that is none', (o => [o.lessons, o.songs, o.review])(G.validate({
    lessons: { 'u1-cde': { stars: 3, times: 1, top: 80, hard: [1], key: 2 } }, songs: { noak: { stars: 1, times: 1, hard: ['x'], key: 5 } }, review: { last: 'igår', times: 2 } })),
  [{ 'u1-cde': { stars: 3, times: 1 } }, { noak: { stars: 1, times: 1 } }, { last: null, times: 2 }]);
  check('two hundred songs of one\'s own are kept', G.validate({ own: Array.from({ length: 250 }, (_, k) => ({ id: `own-${k}`, title: `Låt ${k}`, text: 'C D' })) }).own.length, 200);
  check('each song has an id of its own, whatever a file says', G.validate({ own: ['own-2', 'own-2', '<b>', 'own-a', undefined, 'own-a', 'own-3', ['own-b'], { toString: 1 }].map((id, k) => ({ id, title: `Låt ${k}`, text: 'C D' })) }).own.map(e => e.id),
    ['own-2', 'own-3', 'own-4', 'own-a', 'own-5', 'own-6', 'own-7', 'own-8', 'own-9']);
  check('the family link\'s marks are kept, but not what is none', [{ mark: 'elsa.x7', ownMark: '.q1' }, { mark: '', ownMark: 5 }, { mark: 'x'.repeat(81), ownMark: null }].map(x => (o => ['mark' in o, 'ownMark' in o, o.mark, o.ownMark])(G.validate(x))),
    [[true, true, 'elsa.x7', '.q1'], [false, false, undefined, undefined], [false, false, undefined, undefined]]);
  check('and the marks of a song', s.songs, { noak: { stars: 2, times: 1, top: 80, hard: [2, 5], key: 77 }, blinka: { stars: 1, times: 1, top: 100 } });
  check('a store read back is itself', G.validate(JSON.parse(JSON.stringify(s))), s);
  check('a store from before these were kept is as good', (o => [o.skill, o.best, o.review, o.at, o.settings.songLetters])(G.validate({ xp: 5 })), [{}, {}, { last: null, times: 0 }, null, null]);
}
/* The same thing with its keys in the order of the alphabet, all the way down. */
const sorted = v => (Array.isArray(v) ? v.map(sorted) : v && typeof v === 'object' ? Object.fromEntries(Object.keys(v).sort().map(k => [k, sorted(v[k])])) : v);
{
  const phone = G.blank();
  const pad = G.blank();
  G.finishLesson(phone, 'u1-cde', { accuracy: 1, notes: 10 }, '2026-12-01');
  G.finishLesson(phone, 'u1-fg', { accuracy: 0.7, notes: 10 }, '2026-12-02');
  G.finishLesson(pad, 'u1-fg', { accuracy: 1, notes: 10 }, '2026-12-03');
  G.finishLesson(pad, 'u1-hand', { accuracy: 0.7, notes: 10 }, '2026-12-04');
  G.finishGame(pad, 'copy', 5, {}, '2026-12-04');
  G.markHard(pad, 'noak', [1, 2], [2], 5);
  phone.settings.names = 'b';
  phone.tune = -12;
  phone.own.push({ id: 'own-a', title: 'En', text: 'C D', time: 4, pickup: 0, bpm: 90, own: true });
  pad.own.push({ id: 'own-a', title: 'Två', text: 'E F', time: 4, pickup: 0, bpm: 90, own: true });
  const was = JSON.stringify([phone, pad]);
  const both = G.merge(phone, pad);
  check('two devices as one: every lesson with its better stars', both.lessons, { 'u1-cde': { stars: 3, times: 1 }, 'u1-fg': { stars: 3, times: 1 }, 'u1-hand': { stars: 2, times: 1 } });
  check('... four days in a row, made of both', both.streak, { count: 4, last: '2026-12-04', best: 4 });
  check('... the records, the marks and both the songs, though they had one id', [both.best, both.songs.noak.hard, both.own.map(s => [s.title, s.id])], [{ copy: 5 }, [2], [['En', 'own-a'], ['Två', 'own-a_2']]]);
  check('... this one\'s own settings, and its piano', [both.settings.names, both.tune], ['b', -12]);
  check('neither is changed by it', JSON.stringify([phone, pad]) === was, true);
  check('... and the points of all four days', both.xp, 30 + 20 + 5 + 30 + 25 + 10);
  check('the same copy again changes nothing', sorted(G.merge(both, pad)), sorted(both));
  check('nor does a copy of oneself', sorted(G.merge(both, both)), sorted(both));
  check('with nothing there it is a copy of the other, but for the settings', (m => sorted([m.lessons, m.streak, m.xp, m.at]))(G.merge(G.blank(), pad)), sorted([pad.lessons, pad.streak, pad.xp, 'u1-hand']));
  const other = G.merge(pad, phone);
  check('either way round the same is kept', sorted([other.lessons, other.days, other.streak, other.xp, other.own.length]), sorted([both.lessons, both.days, both.streak, both.xp, 2]));
  check('what is merged can be stored and read back', sorted(G.validate(JSON.parse(JSON.stringify(both)))), sorted(both));
  const marked = (s, mark) => Object.assign({}, s, mark ? { mark, ownMark: `.${mark}` } : {});
  check('the family link\'s marks: this one\'s own, and never the copy\'s', [[marked(phone, 'a'), marked(pad, 'b')], [phone, marked(pad, 'b')]].map(([a, b]) => (m => [m.mark, m.ownMark])(G.merge(a, b))), [['a', '.a'], [undefined, undefined]]);
}
{
  /* Of each thing the better, now the one's and now the other's. */
  const one = G.validate({
    xp: 90, notes: 300, days: { '2026-12-01': 50, '2026-12-02': 10, '2026-12-07': 5 }, streak: { count: 1, last: '2026-12-07', best: 9 }, at: 'u1-fg',
    lessons: { 'u1-cde': { stars: 3, times: 1 }, 'u1-fg': { stars: 1, times: 4 } },
    songs: { noak: { stars: 2, times: 5, best: 0.7, top: 90, hard: [1], key: 5 }, lucia: { stars: 1, times: 1, best: 0.9, hard: [4], key: 6 }, ode: { stars: 1, times: 2, best: 0.5 } },
    skill: { t60: { s: 0.9, n: 9, day: '2026-12-01' }, t62: { s: 0.1, n: 1, day: '2026-12-01' } }, best: { chase: 20, copy: 3 },
    review: { last: '2026-12-01', times: 4 }, badges: { first: '2026-12-01', goal: '2026-12-07' }, flags: { real: true },
  });
  const two = G.validate({
    xp: 120, notes: 250, days: { '2026-12-01': 20, '2026-12-03': 40 }, streak: { count: 1, last: '2026-12-03', best: 2 }, at: 'u1-cde',
    lessons: { 'u1-cde': { stars: 1, times: 7 } },
    songs: { noak: { stars: 3, times: 2, best: 0.95, top: 60, hard: [2], key: 5 }, lucia: { stars: 3, times: 8, best: 0.6, hard: [9], key: 6 }, ode: { stars: 1, times: 1, best: 0.5, top: 70 } },
    skill: { t60: { s: 0.2, n: 2, day: '2026-12-03' }, t62: { s: 0.8, n: 6, day: '2026-12-03' } }, best: { chase: 12, copy: 6, ear: 2 },
    review: { last: '2026-12-03', times: 2 }, badges: { first: '2026-12-03', goal: '2026-12-03', three: '2026-12-01' }, flags: { concert: true },
  });
  const m = G.merge(one, two);
  check('the better of each: points, notes, days', [m.xp, m.notes, sorted(m.days)], [120, 300, { '2026-12-01': 50, '2026-12-02': 10, '2026-12-03': 40, '2026-12-07': 5 }]);
  check('... lessons, and the one finished last where more have been done', [m.lessons, m.at], [{ 'u1-cde': { stars: 3, times: 7 }, 'u1-fg': { stars: 1, times: 4 } }, 'u1-fg']);
  check('... songs, with the marks of the one played more', sorted(m.songs), sorted({
    noak: { stars: 3, times: 5, best: 0.95, top: 90, hard: [1], key: 5 }, lucia: { stars: 3, times: 8, best: 0.9, hard: [9], key: 6 }, ode: { stars: 1, times: 2, best: 0.5, top: 70 } }));
  check('... how well a note is read, from the most answers', [m.skill.t60.s, m.skill.t62.s], [0.9, 0.8]);
  check('... records, the repetition, badges by their first day, small facts', [m.best, m.review, sorted(m.badges), sorted(m.flags)],
    [{ chase: 20, copy: 6, ear: 2 }, { last: '2026-12-03', times: 4 }, { first: '2026-12-01', goal: '2026-12-03', three: '2026-12-01' }, { concert: true, real: true }]);
  check('... the longest row of days of either', [m.streak.count, m.streak.best], [1, 9]);
  one.streak.best = 1;
  check('... or of both together, if that is longer', G.merge(one, two).streak, { count: 1, last: '2026-12-07', best: 3 });
  one.streak.best = 9;
  check('and the same whichever way round', sorted(G.merge(two, one)), sorted(m));
  const mine = Object.assign(G.blank(), { own: [{ id: 'own-a', title: 'En', text: 'C D', time: 4, pickup: 0, bpm: 90, own: true }] });
  const old = Object.assign(G.blank(), { own: [Object.assign({}, mine.own[0], { text: 'C D E' })] });
  check('a song that has been changed on one of them stays as it is here', G.merge(mine, old).own.map(s => s.text), ['C D']);
  const many = (n, from) => Object.assign(G.blank(), { own: Array.from({ length: n }, (_, k) => ({ id: `own-${from + k}`, title: `Låt ${from + k}`, text: 'C D', time: 4, pickup: 0, bpm: 90, own: true })) });
  check('of two devices that are both almost full no song is lost', G.merge(many(38, 0), many(39, 50)).own.length, 77);
  check('and there is an end to how many songs are kept', G.merge(many(38, 0), many(199, 50)).own.length, 200);
  check('the other of two versions is called so, however long the title is', ['Visan', 'x'.repeat(60)].map(title => G.validate({ own: [{ title: G.second(title), text: 'C D' }] }).own[0].title), ['Visan (2)', `${'x'.repeat(56)} (2)`]);
}
{
  /* Days in a row: [how many, the last day in December]. */
  const row = ([count, day], best = count) => ({ count, last: day ? `2026-12-${String(day).padStart(2, '0')}` : null, best });
  const days = list => Object.fromEntries(list.map(d => [`2026-12-${String(d).padStart(2, '0')}`, 10]));
  const joined = (a, b, list = []) => { const s = G.joinStreaks(row(a), row(b), days(list)); return [s.count, Number((s.last || '').slice(8)), s.best]; };
  check('two rows of days: apart it is the later one, the longer is still the best', [joined([5, 9], [2, 20]), joined([2, 20], [5, 9])], [[2, 20, 5], [2, 20, 5]]);
  check('... that touch or overlap they are one row', [joined([5, 9], [2, 11]), joined([5, 9], [4, 11]), joined([300, 9], [1, 10]), joined([1, 10], [300, 9])], [[7, 11, 7], [7, 11, 7], [301, 10, 301], [301, 10, 301]]);
  check('... one within the other is the longer', [joined([9, 9], [2, 9]), joined([2, 7], [9, 9])], [[9, 9, 9], [9, 9, 9]]);
  check('... and the days they were played on fill the gaps', [joined([1, 3], [1, 5], [1, 2, 3, 4, 5]), joined([1, 3], [1, 5], [3, 5]), joined([8, 3], [1, 5], [3, 4, 5])], [[5, 5, 5], [1, 5, 1], [10, 5, 10]]);
  check('... a day from a clock that was ahead for a while ends no row', [joined([4, 9], [1, 10], [6, 7, 8, 9, 10, 28]), joined([5, 9], [0], [5, 6, 7, 8, 9, 28])], [[5, 10, 5], [5, 9, 5]]);
  check('... with none there is none', [joined([0], [0]), joined([0], [3, 9]), joined([0], [0], [6, 7])], [[0, 0, 0], [3, 9, 3], [2, 7, 2]]);
}

done();
