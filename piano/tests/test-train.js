/* What to practise in piano.html: how well notes are read, the day's
   repetition, the note hunt, the copying game, the tempo ladder, and the
   places of a song that went wrong.

     node piano/tests/test-train.js

   Exit status is 0 when every check passes. */
const S = require('../js/piano-songs.js');
const T = require('../js/piano-train.js');
const { check, done } = require('./check.js');

const DAY = '2026-12-22';
const names = list => list.map(e => S.nameOf(e.note || e, 'h') + (e.note || e).octave).join(' ');
const lessons = ids => S.taught(id => ids.includes(id));
const upTo = id => S.ORDER.slice(0, S.ORDER.findIndex(e => e.id === id) + 1).map(e => e.id);

/* ── How well a note is read ───────────────────────────────────────────── */

{
  const skill = {};
  check('a note never asked is not known', T.strength(skill, 't60', DAY), 0);
  T.answer(skill, 't60', true, DAY);
  T.answer(skill, 't62', false, DAY);
  check('one right answer weighs more than one wrong', [skill.t60, skill.t62], [{ s: 0.7, n: 1, day: DAY }, { s: 0.2, n: 1, day: DAY }]);
  for (let k = 0; k < 6; k++) T.answer(skill, 't62', true, DAY);
  check('six right answers after it make a note nearly sure', [skill.t62.s > 0.9, skill.t62.n], [true, 7]);
  T.answer(skill, 't62', false, DAY);
  check('one wrong answer takes a third of it', Math.round(skill.t62.s * 100), 62);
  check('what is not asked for fades: by half in 30 days', T.strength(skill, 't60', '2027-01-21').toFixed(3), '0.350');
  check('treble and bass are two things to learn', [T.keyOf(55, 'treble'), T.keyOf(55, 'bass')], ['t55', 'b55']);
  check('days are counted over a month and never backwards', [T.daysBetween('2026-12-30', '2027-01-02'), T.daysBetween('2027-01-02', '2026-12-30')], [3, 0]);
}

/* ── The day's repetition ──────────────────────────────────────────────── */

check('nothing taught, nothing to repeat', T.review(Object.assign(lessons([]), { skill: {}, day: DAY })), []);
{
  const early = T.review(Object.assign(lessons(['u1-cde', 'u1-fg']), { skill: {}, day: DAY, songs: [] }));
  check('before the staff: keys by name, a phrase by ear', [early.map(x => x.type).join(' '), early.some(x => x.staff), early.every(x => x.type !== 'name' || x.from === 'key')], ['find find find find name name name echo', false, true]);
  const known = lessons(upTo('u4-hc'));
  check('taught by then: C to high C on the treble staff, and low G; low C to G on the bass staff', [names(known.read.filter(e => e.clef === 'treble')), names(known.read.filter(e => e.clef === 'bass'))],
    ['G3 C4 D4 E4 F4 G4 A4 H4 C5', 'C3 D3 E3 F3 G3']);
  const skill = {};
  for (const e of known.read) for (let k = 0; k < 9; k++) T.answer(skill, T.keyOf(e.note.midi, e.clef), !['A4', 'B4', 'C5', 'D3', 'G3'].map(p => S.pitch(p).midi).includes(e.note.midi), DAY);
  const songs = [{ song: S.songById('noak') }, { song: S.songById('blinka'), hard: [15, 17, 30] }];
  const ex = T.review(Object.assign({ skill, day: DAY, songs }, known));
  check('ten exercises: five notes to play, three to name, an echo, a piece of a song', ex.map(x => x.type).join(' '), 'find find find find find name name name echo play');
  const asked = ex.filter(x => x.type === 'find').map(x => T.keyOf(x.note.midi, x.clef)).sort();
  // Low G is read on both staffs, and went wrong on both: six weak notes for five places.
  check('the notes asked for are among those read worst', asked.every(k => ['t69', 't71', 't72', 'b50', 't55', 'b55'].includes(k)) && new Set(asked).size === 5, true);
  check('each on the staff it is read from, without its letter', ex.filter(x => x.type === 'find').every(x => x.staff && !x.letters && !x.hint && ((x.clef === 'bass') === (T.keyOf(x.note.midi, 'bass') === 'b50') || x.note.midi === 55)), true);
  check('the names to choose among are of the same staff', ex.filter(x => x.type === 'name').every(x => x.choices.every(c => (x.clef === 'bass' ? c.midi <= 57 : c.midi >= 55))), true);
  const piece = ex[9];
  check('the piece is the part of the song with the most notes missed', [piece.song, piece.notes[0].part, piece.notes.length], ['Blinka lilla stjärna', 1, 14]);
  const calm = T.review(Object.assign({ skill, day: DAY, songs: [{ song: S.songById('noak') }] }, known));
  // The piece of a song, from the staff: letters for those who cannot read it yet.
  const last = (...done) => T.review(Object.assign(lessons(done), { skill: {}, day: DAY, songs: [{ song: S.songById('noak') }] })).pop();
  const keysOnly = S.ORDER.filter(e => ['u1', 'u2'].includes(e.unit.id)).map(e => e.id);
  const reading = [...keysOnly, ...S.ORDER.filter(e => e.unit.id === 'u3').map(e => e.id)];
  check('the piece of a song has letters under its notes until they have all been read from the staff', [last(...keysOnly), last(...reading)].map(x => [x.type, x.letters]), [['play', true], ['play', false]]);
  check('with no note missed it is a part of a song all the same', [calm[9].type, calm[9].song, new Set(calm[9].notes.map(n => n.part)).size], ['play', 'Gubben Noak', 1]);
  check('the same day gives the same repetition, another seed or day another', [
    JSON.stringify(T.review(Object.assign({ skill, day: DAY, songs }, known))) === JSON.stringify(ex),
    JSON.stringify(T.review(Object.assign({ skill, day: DAY, songs, seed: 1 }, known))) === JSON.stringify(ex),
    JSON.stringify(T.review(Object.assign({ skill, day: '2026-12-23', songs }, known))) === JSON.stringify(ex)], [true, false, false]);
}

/* ── The note hunt ─────────────────────────────────────────────────────── */

{
  const known = lessons(upTo('u4-hc'));
  const skill = {};
  for (const e of known.read) for (let k = 0; k < 12; k++) T.answer(skill, T.keyOf(e.note.midi, e.clef), e.note.midi !== 71, DAY);
  const notes = T.chase({ read: known.read, skill, day: DAY, count: 900 });
  const n = m => notes.filter(x => x.midi === m).length;
  check('hunt: as many notes as asked for, never one twice running', [notes.length, notes.some((x, i) => i > 0 && x.midi === notes[i - 1].midi)], [900, false]);
  check('hunt: only notes read on the treble staff, and every one of them', [...new Set(notes.map(x => x.midi))].sort((a, b) => a - b), [55, 60, 62, 64, 65, 67, 69, 71, 72]);
  check('hunt: the one read badly comes at least twice as often as the others', [60, 62, 64, 65, 67, 69, 72].every(m => n(71) > 1.7 * n(m)), true);
  check('hunt: they are set out one after another', [notes[0].start, notes[1].start, notes[5].bar, notes[3].rest], [0, 4, 5, false]);
  check('hunt: the bass staff has its own', [...new Set(T.chase({ read: known.read, skill, day: DAY, clef: 'bass' }).map(x => x.midi))].sort((a, b) => a - b), [48, 50, 52, 53, 55]);
  check('hunt: somebody who has read nothing yet gets the first five notes', [...new Set(T.chase({ read: [], skill: {}, day: DAY }).map(x => x.midi))].sort((a, b) => a - b), [60, 62, 64, 65, 67]);
  check('hunt: but no bass staff before it is taught', T.chase({ read: [], skill: {}, day: DAY, clef: 'bass' }), []);
}

/* ── The copying game ──────────────────────────────────────────────────── */

{
  const known = lessons(upTo('u7-hog'));
  check('copying: by now the black key and the keys over high C are taught too', known.keys.map(e => e.note.midi).filter(m => m === 70 || m > 72), [70, 74, 76, 77]);
  const bad = [];
  for (let seed = 0; seed < 60; seed++) {
    const seq = T.copycat({ keys: known.keys, day: DAY, seed });
    if (seq.length !== 40) bad.push(`${seed}: ${seq.length} long`);
    if (seq.some(n => n.acc !== 0 || n.midi < 60 || n.midi > 72)) bad.push(`${seed}: outside the white keys from C to C`);
    if (seq.some((n, i) => i > 0 && (n.midi === seq[i - 1].midi || Math.abs(n.step - seq[i - 1].step) > 2))) bad.push(`${seed}: a leap or a repeat`);
    if (seq.some((n, i) => n.start !== i || n.beats !== 1)) bad.push(`${seed}: not a note a beat`);
  }
  check('copying: white keys from C to C by step and skip, a note a beat (60 games)', bad, []);
  check('copying: games differ', new Set(Array.from({ length: 20 }, (_, seed) => T.copycat({ keys: known.keys, day: DAY, seed }).map(n => n.midi).join())).size, 20);
  check('copying: with nothing taught, the first five', T.copycat({ keys: [], day: DAY }).every(n => n.midi >= 60 && n.midi <= 67), true);
}

/* ── The tempo ladder ──────────────────────────────────────────────────── */

check('ladder: from 60 to 100 per cent', T.LADDER, [60, 70, 80, 90, 100]);
check('ladder: begins at the bottom, after what has gone well, and near the top when all has', [undefined, 0, 60, 80, 95, 100].map(T.firstStep), [60, 60, 70, 90, 100, 90]);
check('ladder: nine in ten goes up', T.climb(60, 0.9), { step: 70, move: 'up' });
check('ladder: a little less stays', [T.climb(70, 0.89), T.climb(70, 0.7)], [{ step: 70, move: 'stay' }, { step: 70, move: 'stay' }]);
check('ladder: under seven in ten goes down, but not under the bottom', [T.climb(70, 0.69), T.climb(60, 0.2)], [{ step: 60, move: 'down' }, { step: 60, move: 'stay' }]);
check('ladder: the top is the top', T.climb(100, 0.95), { step: 100, move: 'top' });

/* ── After a run in time ───────────────────────────────────────────────── */

{
  const even = T.timing([0.2, 0.2, false, 0.2]);
  check('timing: always a little late is no note out of place', [even.mean.toFixed(2), even.notes], ['0.20', ['right', 'right', 'missed', 'right']]);
  check('timing: early and late are against the player\'s own middle', T.timing([0, 0, 0, 0.2, 0, 0, -0.2, 0]).notes, ['right', 'right', 'right', 'late', 'right', 'right', 'early', 'right']);
  check('timing: nothing played is all missed', T.timing([false, null]), { mean: 0, notes: ['missed', 'missed'] });
}
{
  const song = S.songById('bjallerklang');
  const notes = S.songNotes(song).notes;
  const inBars = (...bars) => notes.filter(n => bars.includes(n.bar)).map(n => n.i);
  check('pieces: nothing missed, nothing to practise', T.chunks(notes, []), []);
  const one = T.chunks(notes, [notes.find(n => n.bar === 2).i]);
  check('pieces: one note missed gives its bar and the first note of the next', [one.length, one[0].bars, one[0].notes.map(n => n.letter).join(''), one[0].missed], [1, [2, 2], 'EGCDE', 1]);
  const two = T.chunks(notes, [inBars(4)[0], inBars(5)[1], inBars(9)[0]]);
  check('pieces: bars that follow on one another go together', two.map(c => c.bars), [[4, 5], [9, 9]]);
  check('pieces: three bars at most in each', T.chunks(notes, inBars(4, 5, 6, 7, 8)).map(c => c.bars), [[4, 6], [7, 8]]);
  check('pieces: four at most, those with the most misses, in the song\'s order', T.chunks(notes, [...inBars(0), ...inBars(2).slice(0, 1), ...inBars(4), ...inBars(6), ...inBars(10)]).map(c => c.bars[0]), [0, 4, 6, 10]);
  const last = T.chunks(notes, [notes[notes.length - 1].i]);
  check('pieces: a long last note alone takes the bar before it along', [last[0].bars, last[0].notes.length], [[14, 15], 5]);
  const elise = S.songNotes(S.songById('elise')).notes;
  const p = T.chunks(elise, [elise.find(n => n.bar === 2 && n.letter === 'C').i]);
  check('pieces: none begins or is counted in with a rest', [p[0].notes[0].rest, p[0].bars, p[0].notes.filter(n => !n.rest).map(n => n.letter).join('')], [false, [2, 2], 'ACEAB']);
  const late = S.parse("C D E F | R G A B | C'4").notes;
  check('pieces: a rest at the start of a bar is left out', T.chunks(late, [5])[0].notes.map(n => n.letter).join(''), 'GABC');
  const ex = T.drill(song, [inBars(2)[0], inBars(9)[0]]);
  check('drill: each piece heard, played, and then in time at seven tenths', [ex.map(x => x.type).join(' '), ex[2].bpm, ex[0].notes[0].bar, ex[3].notes[0].bar], ['echo play tempo echo play tempo', 73, 2, 9]);
}

done();
