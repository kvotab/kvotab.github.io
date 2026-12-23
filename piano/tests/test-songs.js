/* The notes, the songs and the lessons of piano.html.

     node piano/tests/test-songs.js

   Exit status is 0 when every check passes. */
const S = require('../js/piano-songs.js');
const { check, done } = require('./check.js');

const names = (notes, style) => notes.map(n => S.nameOf(n, style)).join(' ');
const midis = notes => notes.filter(n => !n.rest).map(n => n.midi);

/* ── Notes and names ───────────────────────────────────────────────────── */

check('middle C is key 60, on the ledger line (step 28)', [S.pitch('C4').midi, S.pitch('C4').step], [60, 28]);
check('B flat and F sharp', [S.pitch('Bb4').midi, S.pitch('F#4').midi, S.pitch('Bb4').step, S.pitch('F#4').step], [70, 66, 34, 31]);
check('every key from 48 to 89 comes back as itself', Array.from({ length: 42 }, (_, i) => S.fromMidi(48 + i).midi), Array.from({ length: 42 }, (_, i) => 48 + i));
check('a black key is spelled the usual way', [61, 63, 66, 68, 70].map(m => S.nameOf(S.fromMidi(m), 'b')), ['C♯', 'E♭', 'F♯', 'G♯', 'B♭']);
check('Swedish names: H, and B for the black key', names(['A4', 'Bb4', 'B4', 'C5', 'F#4', 'Eb4', 'Ab4', 'C#4'].map(S.pitch), 'h'), 'A B H C Fiss Ess Ass Ciss');
check('the other names: B and B flat', names(['A4', 'Bb4', 'B4', 'F#4'].map(S.pitch), 'b'), 'A B♭ B F♯');
check('high and low are said', [S.sayName(S.pitch('C5'), 'h'), S.sayName(S.pitch('C4'), 'h'), S.sayName(S.pitch('A3'), 'h')], ['höga C', 'C', 'låga A']);
check('names in a text follow the style', [S.fillNames('{H}, {Bb} och {F#}', 'h'), S.fillNames('{H}, {Bb} och {F#}', 'b')], ['H, B och Fiss', 'B, B♭ och F♯']);

/* ── The notation ──────────────────────────────────────────────────────── */

{
  const p = S.parse("C D2 E. F- G= R A, C' Bb F#4 | X Q9");
  check('lengths: plain, a number, dot, eighth, sixteenth', p.notes.slice(0, 5).map(n => n.beats), [1, 2, 1.5, 0.5, 0.25]);
  check('a rest, octaves down and up, flat and sharp', p.notes.slice(5, 10).map(n => n.midi), [null, 57, 72, 70, 66]);
  check('what is not a note is reported, not guessed', p.problems, ['X', 'Q9']);
  const q = S.parse('C | A A G G | F D C. C- | D D G E | C3 // C | C2', { time: 4, pickup: 1 });
  check('a pickup is bar 0, on the last beat', [q.notes[0].bar, q.notes[0].beat], [0, 3]);
  check('bars and beats after a pickup', q.notes.slice(1, 6).map(n => [n.bar, n.beat]), [[1, 0], [1, 1], [1, 2], [1, 3], [2, 0]]);
  check('// starts a new part', [q.parts, q.notes.find(n => n.part === 1).i], [2, 14]);
  check('a part may start inside a bar', (n => [n.bar, n.beat])(q.notes[14]), [4, 3]);
}
check('typed notes, Swedish style: H, a bare B is the black key, Fiss and Ess', S.fromUser("c d ess fiss b h H2 bb- c'4 a, r", 'h').text, "C D Eb F# Bb B B2 Bb- C'4 A, R");
check('typed notes, the other style: B is the white key', S.fromUser('a b bb h', 'b').text, 'A B Bb B');
check('typed nonsense is reported', S.fromUser('C D zz E 7', 'h').problems, ['zz', '7']);
check('a decimal comma is a decimal point', S.fromUser('C1,5 D0,5', 'h').text, 'C1.5 D0.5');

/* ── The songs ─────────────────────────────────────────────────────────── */

check('sixteen songs, nine of them for Christmas', [S.SONGS.length, S.SONGS.filter(s => s.xmas).length], [16, 9]);
check('song ids are unique', new Set(S.SONGS.map(s => s.id)).size, S.SONGS.length);
for (const song of S.SONGS) {
  const p = S.songNotes(song);
  const per = song.time;
  const pickup = song.pickup || 0;
  check(`${song.id}: every token is a note`, p.problems, []);
  check(`${song.id}: the bar lines written are where the beats put them`, p.barMarks.filter(m => ((m - pickup) % per + per) % per !== 0), []);
  check(`${song.id}: whole bars in all (a pickup is taken from the last bar)`, p.total % per, 0);
  const keys = midis(p.notes);
  check(`${song.id}: within the keys the page listens for and draws (low G to high F)`, [Math.min(...keys) >= 55, Math.max(...keys) <= 77], [true, true]);
  if (song.fingers) {
    const thumb = S.pitch(song.fingers).step;
    check(`${song.id}: lies under five fingers`, p.notes.every(n => n.step - thumb >= 0 && n.step - thumb <= 4), true);
  }
  check(`${song.id}: has a name, an origin, a tempo and a level`, [!!song.title, !!song.by, song.bpm >= 60 && song.bpm <= 130, [1, 2, 3].includes(song.level)], [true, true, true, true]);
}

/* How each melody begins and ends, as checked against published notation:
   a slip of the hand in a song's text shows here. */
const SHAPE = {
  noak: ['C C C E D D D F E E D D C', 'E E D D C'],
  bjallerklang: ['E E E E E E E G C D E', 'G G F D C'],
  blinka: ['C C G G A A G F F E E D D C', 'F F E E D D C'],
  saliga: ['G A G F E F', 'E D C'],
  juleljus: ['C A A G G F D C C D D G E C', 'E E G G F'],
  wewish: ['C F F G F E D D D G G A G F E C C', 'C C D G E F'],
  stilla: ['G A G E G A G E D D B C C G', 'C G E G F D C'],
  lucia: ['G G C C B B F F A A G', 'D A B D C'],
  raven: ['G F E D E F A G R G F E D E F A G R G G C G', 'G F E F D D C R'],
  tomtegubbar: ['C G A G F E F G C C B C D C B C C R', 'B C D C B C C R'],
  juligen: ['F F F C A C F F F C A C F E F G A B C C', 'G A B G F E G F R'],
  ode: ['E E F G G F E D C C D E E D D', 'C C D E D C C'],
  jakob: ['F G A F F G A F A B C A B C C D C B A F', 'F C F F C F'],
  jama: ['F F F F C A A A A F C C C D C B A A G G G A', 'G G G F E D E F A C F'],
  happy: ['C C D C F E C C D C G F C C C A F E D', 'B B A F G F'],
  elise: ['E D E D E B D C A R C E A B R E G B C', 'A R C E A B R E C B A'],
};
for (const song of S.SONGS) {
  const all = S.songNotes(song).notes.map(n => n.letter);
  const [head, tail] = SHAPE[song.id].map(t => t.split(' '));
  check(`${song.id}: begins and ends as written down`, [all.slice(0, head.length).join(' '), all.slice(-tail.length).join(' ')], [head.join(' '), tail.join(' ')]);
}
check('Nu tändas tusen juleljus has its two B flats, Sankta Lucia its two F sharps',
  [S.songNotes(S.songById('juleljus')).notes.filter(n => n.acc < 0).length, S.songNotes(S.songById('lucia')).notes.filter(n => n.acc > 0).length], [2, 2]);
check('Till Elise has its four D sharps up high and its one G sharp', (n => [n.filter(x => x.midi === 75).length, n.filter(x => x.midi === 68).length, n.filter(x => x.acc).length])(S.songNotes(S.songById('elise')).notes), [4, 1, 5]);
check('the other songs are on white keys only', S.SONGS.filter(s => !['juleljus', 'wewish', 'lucia', 'juligen', 'jakob', 'jama', 'happy', 'elise'].includes(s.id)).every(s => S.songNotes(s).notes.every(n => n.acc === 0)), true);
{
  const jul = S.songNotes(S.songById('juligen')).notes.filter(n => !n.rest);
  check('Nu är det jul igen: twelve B flats, and under middle C at the low A four times', [jul.filter(n => n.acc < 0).length, jul.filter(n => n.midi < 60).map(n => n.midi).join()], [12, '57,57,57,57']);
  check('the only other song under middle C is Ode till glädjen, at one low G',
    [S.SONGS.filter(s => midis(S.songNotes(s).notes).some(m => m < 60)).map(s => s.id), midis(S.songNotes(S.songById('ode')).notes).filter(m => m < 60)], [['juligen', 'ode'], [55]]);
}

/* ── The path ──────────────────────────────────────────────────────────── */

check('lesson ids are unique', new Set(S.ORDER.map(e => e.id)).size, S.ORDER.length);
check('sixteen units, 92 lessons', [S.UNITS.length, S.ORDER.length], [16, 92]);
check('the first Christmas song comes in the second unit', S.UNITS[1].lessons[0].song, 'bjallerklang');
check('every song has its concert', S.SONGS.filter(s => s.id !== 'noak').every(s => S.ORDER.some(e => e.lesson.kind === 'concert' && e.lesson.song === s.id)), true);
/* The lessons that must be done before one, itself not among them. */
const before = e => { const out = []; for (let a = e.after; a; a = S.lessonById(a).after) out.push(S.lessonById(a)); return out; };
check('one lesson is open from the start, and every other hangs on it', [S.ORDER.filter(e => !e.after).map(e => e.id), S.ORDER.every(e => !e.after || before(e).pop().id === 'u1-cde')], [['u1-cde'], true]);
check('a lesson is shown after the one that opens it', S.ORDER.filter(e => e.after && S.lessonById(e.after).index >= e.index).map(e => e.id), []);
const TYPES = ['info', 'find', 'name', 'echo', 'play', 'tempo'];
const PRACTISED = new Map();       // lesson -> the keys its exercises ask for
for (const e of S.ORDER) {
  const ex = S.buildLesson(e.id, { seed: 0 });
  const bad = [];
  if (ex.length < 2 || ex.length > 16) bad.push(`length ${ex.length}`);
  if (ex[0].type !== 'info') bad.push('does not open with a card');
  for (const x of ex) {
    if (!TYPES.includes(x.type)) bad.push(`type ${x.type}`);
    if (['echo', 'play', 'tempo'].includes(x.type) && !midis(x.notes).length) bad.push(`${x.type} without notes`);
    if (x.type === 'tempo' && !(x.bpm >= 40 && x.bpm <= 130)) bad.push(`tempo ${x.bpm}`);
    if (x.type === 'name') {
      if (!x.choices.some(n => n.midi === x.note.midi)) bad.push('the answer is not among the choices');
      if (new Set(x.choices.map(n => S.nameOf(n, 'h'))).size !== x.choices.length) bad.push('two choices of one name');
      if (x.choices.length < 3) bad.push('fewer than three choices');
    }
    if (x.fing && x.fing.length !== midis(x.notes).length) bad.push('a finger is missing');
    if (x.type === 'info' && /\{/.test(S.fillNames(`${x.title} ${x.text}`, 'h'))) bad.push('an unfilled name');
  }
  if (e.lesson.kind === 'concert' && !(ex.length === 2 && ex[1].type === 'tempo' && ex[1].grade)) bad.push('a concert is a card and the song in time');
  check(`${e.id}: builds (${ex.map(x => x.type[0]).join('')})`, bad, []);
  // A melody never asks for a key that the lessons before it have not shown.
  const here = new Set(ex.flatMap(x => (x.notes ? midis(x.notes) : x.note ? [x.note.midi] : [])));
  const shows = l => l.kind === 'notes' || l.kind === 'read' || l.kind === 'patterns';
  if (shows(e.lesson)) PRACTISED.set(e.id, here);
  else {
    const known = new Set(before(e).filter(b => shows(b.lesson)).flatMap(b => [...PRACTISED.get(b.id)]));
    check(`${e.id}: plays only keys already taught`, [...here].filter(m => !known.has(m)), []);
  }
}
{
  // The page keeps the notes missed in a lesson as places in the song.
  const made = S.ORDER.flatMap(e => S.buildLesson(e.id, {}).filter(x => ['echo', 'play', 'tempo'].includes(x.type)).map(x => ({ e, x })));
  const ofSong = made.filter(({ e }) => e.lesson.song && !e.lesson.octave);
  check('an exercise on a song says which song', ofSong.filter(({ e, x }) => x.songId !== e.lesson.song).map(({ e }) => e.id), []);
  check('... and where in the song each of its notes stands', ofSong.filter(({ x }) => {
    const song = S.songNotes(S.songById(x.songId)).notes;
    return !x.notes.every(n => song[n.i].midi === n.midi && song[n.i].beats === n.beats && (!n.i || n === x.notes[0] || song[n.i - 1].midi === x.notes[x.notes.indexOf(n) - 1].midi));
  }).map(({ e }) => e.id), []);
  check('no other exercise does, nor a song played an octave down', [ofSong.length > 100, made.filter(({ e, x }) => x.songId && (!e.lesson.song || e.lesson.octave)).map(({ e }) => e.id)], [true, []]);
}
{
  const left = S.ORDER.filter(e => e.lesson.left);
  const ex = left.flatMap(e => S.buildLesson(e.id, { seed: 1 }));
  check('the left hand has a unit of its own, on the bass staff all through', [left.length, new Set(left.map(e => e.unit.id)).size, ex.every(x => x.clef === 'bass' && x.left)], [6, 1, true]);
  check('and lies on low C to low G, five fingers', [...new Set(ex.flatMap(x => (x.notes ? midis(x.notes) : x.note ? [x.note.midi] : [])))].sort((a, b) => a - b), [48, 50, 52, 53, 55]);
  const high = S.partNotes(S.songById('noak'));
  const low = S.buildLesson('u15-ln3', {})[1].notes;
  check('its Gubben Noak is the right hand\'s, an octave down', [low.length, low.every((n, i) => n.midi === high[i].midi - 12 && n.step === high[i].step - 7 && n.octave === high[i].octave - 1 && n.start === high[i].start)], [high.length, true]);
  check('and the song itself is left as it was', midis(high)[0], 60);
  check('under the left hand\'s fingers, the little one on low C', S.buildLesson('u15-ln3', {})[1].fingers, 48);
  check('no other lesson is on the bass staff', S.ORDER.filter(e => !e.lesson.left).every(e => S.buildLesson(e.id, {}).every(x => !x.clef && !x.left)), true);
}

/* ── What to do next, and what has been taught ─────────────────────────── */

check('Christmas is from the middle of November to Knut', ['2026-11-14', '2026-11-15', '2026-12-24', '2027-01-13', '2027-01-14', '2027-06-20'].map(S.isXmas), [false, true, true, true, false, false]);
{
  /* The units in the order somebody meets them who takes the next lesson each time. */
  const walk = day => {
    const done = new Set();
    const units = [];
    let at = null;
    for (let k = 0; k < S.ORDER.length; k++) {
      const n = S.nextLesson(id => done.has(id), at, day);
      if (!n || (n.after && !done.has(n.after))) return `stopped at ${at}`;
      done.add(n.id);
      at = n.id;
      if (units[units.length - 1] !== n.unit.id) units.push(n.unit.id);
    }
    return [units.join(' '), S.nextLesson(id => done.has(id), at, day)];
  };
  check('in December the Christmas songs come first', walk('2026-12-01'), ['u1 u2 u3 u4 u5 u6 u7 u8 u9 u10 u11 u14 u15 u12 u13 u16', null]);
  check('in March the others do', walk('2027-03-01'), ['u1 u3 u14 u15 u2 u4 u5 u6 u7 u12 u13 u16 u8 u9 u10 u11', null]);
  const upTo = id => { const ids = S.ORDER.slice(0, S.lessonById(id).index + 1).map(e => e.id); return x => ids.includes(x); };
  check('a unit begun is gone on with, whatever the season', S.nextLesson(upTo('u14-lg'), 'u14-lg', '2026-12-10').id, 'u14-od1');
  check('nothing done: the first lesson', S.nextLesson(() => false, null, '2027-03-01').id, 'u1-cde');
  const t = S.taught(upTo('u5-bb'));
  check('taught: the keys', t.keys.map(e => e.note.midi), [48, 50, 52, 53, 55, 60, 62, 64, 65, 67, 69, 70, 71, 72]);
  check('taught: low G is read on both staffs', t.read.filter(e => e.note.midi === 55).map(e => e.clef).sort(), ['bass', 'treble']);
  check('taught: keys come before notes', [S.taught(upTo('u1-fg')).keys.length, S.taught(upTo('u1-fg')).read.length], [5, 0]);
}
check('a lesson is the same each time for one seed', JSON.stringify(S.buildLesson('u1-cde', { seed: 3 })), JSON.stringify(S.buildLesson('u1-cde', { seed: 3 })));
check('and varies from one time to the next', JSON.stringify(S.buildLesson('u1-cde', { seed: 0 })) !== JSON.stringify(S.buildLesson('u1-cde', { seed: 1 })), true);
check('a part is cut in two at a bar line', S.halves(S.partNotes(S.songById('bjallerklang'), [0])).map(h => h.length), [6, 5]);
check('an unknown lesson is no lesson', S.buildLesson('nope'), []);
{
  const own = [{ id: 'own-1', title: 'Min', text: 'C D E2', time: 4, own: true }];
  check('an own song is found beside the built-in ones', [S.songById('own-1', own).title, S.songById('blinka', own).title, S.songById('own-2', own)], ['Min', 'Blinka lilla stjärna', null]);
}

done();
