/* How piano.html sets its notes: the signs before them, the room each takes,
   where a sheet's lines end, how large it is in a box, and which keys go with
   a melody. What it looks like is test-ui.py's and the eye's to say.

     node piano/tests/test-draw.js

   Exit status is 0 when every check passes. */
const S = require('../js/piano-songs.js');
const D = require('../js/piano-draw.js');
const { check, done } = require('./check.js');

const songs = S.SONGS.map(s => ({ id: s.id, time: s.time, pickup: s.pickup || 0, notes: S.songNotes(s).notes, parts: S.songNotes(s).parts }));
const song = id => songs.find(s => s.id === id);
const parse = (text, o) => S.parse(text, Object.assign({ time: 4 }, o)).notes;
const look = s => ({ tight: true, letters: true, parts: true, time: s.time });
/* The number of bars on each line, a pickup's own bar left out. */
const barsPer = (s, lines) => lines.map(l => {
  const bars = new Set(s.notes.slice(l.from, l.to + 1).map(n => n.bar));
  return bars.size - (l.from === 0 && s.pickup ? 1 : 0);
});

/* ── Signs ─────────────────────────────────────────────────────────────── */

check('a sharp counts to the end of its bar, and then the plain note needs no sign', D.signs(parse('F# F# G A | F G A B')), [1, 1, 0, 0, 0, 0, 0, 0]);
check('the plain note again in the same bar has a natural, once', D.signs(parse('F# G F F')), [1, 0, 'n', 0]);
check('another octave of the same letter is another place on the staff', D.signs(parse("F# F' F G")), [1, 0, 'n', 0]);
check('a flat, and a rest between', D.signs(parse('Bb R B C')), [-1, 0, 'n', 0]);

/* ── Room ──────────────────────────────────────────────────────────────── */

{
  const close = [];
  let sharps = 0;
  let flags = 0;
  for (const s of songs) {
    for (const o of [look(s), { time: s.time, letters: true }]) {
      const m = D.measure(s.notes, o);
      s.notes.forEach((n, i) => {
        const next = s.notes[i + 1];
        if (!next || n.rest) return;
        if (next.bar === n.bar && m.sign[i + 1] !== 0) {
          sharps++;
          // The head reaches 6.4 to the right, a sharp 18.5 to the left.
          if (m.xs[i + 1] - m.xs[i] < 6.4 + 18.5) close.push(`${s.id} ${i}: sign`);
        }
        if (next.bar !== n.bar && m.geo[i].sh.flags && !m.geo[i].beam && m.geo[i].up) {
          flags++;
          const bar = Math.min(...m.barXs.filter(x => x > m.xs[i]));
          // The flag reaches 5.7 + 9 to the right of the head's middle.
          if (bar - m.xs[i] < 14.7) close.push(`${s.id} ${i}: flag`);
        }
      });
    }
  }
  check('in every song there is room for each sign after the note before it, and for a flag before the bar line', [close, sharps > 10, flags > 2], [[], true, true]);
}
{
  const m = D.measure(song('noak').notes, look(song('noak')));
  const wide = D.measure(song('noak').notes, Object.assign(look(song('noak')), { width: m.W * 1.5 }));
  check('stretched, a line is as wide as asked and no taller', [Math.round(wide.W), wide.H === m.H], [Math.round(m.W * 1.5), true]);
  const plain = D.measure(parse('C D E'), { plain: true });
  const high = D.measure(parse("C D C''"), { plain: true });
  check('a line is as tall as its notes ask for', high.H > plain.H + 10, true);
  const over = D.measure(parse('C D E'), { fingers: 60, letters: true });
  const bare = D.measure(parse('C D E'), {});
  check('and as the rows of fingers and letters over and under them', over.H >= bare.H + 25, true);
}

/* ── In its place ──────────────────────────────────────────────────────── */

{
  const at = (text, o) => { const m = D.measure(parse(text), o || {}); return m.geo.map(g => g.y); };
  check('the treble staff: E on its bottom line, F on its top line, middle C on a line of its own under it', at("E F' C"), [80, 40, 90]);
  check('the bass staff: low G on its bottom line, A on its top line, middle C over it', at('G,, A, C', { clef: 'bass' }), [80, 40, 30]);
  const beams = text => D.measure(parse(text), {}).geo.map(g => (g.beam ? g.beam.other : null));
  check('two eighths on one beat share a beam, and not two on either side of a beat', [beams('C- D- E F2'), beams('C. D- E- F- G')], [[1, 0, null, null], [null, null, 3, 2, null]]);
  /* The heads, the stems and the rows of signs of every song, and the clefs (their paths reach from 27 to 94, and from 39 to 72). */
  const out = [];
  for (const s of songs) {
    for (const o of [look(s), { time: s.time }, { time: s.time, letters: true, fingers: 60, marks: s.notes.map(() => 'missed') }]) {
      const m = D.measure(s.notes, o);
      const [clefTop, clefBottom] = [27, 94];
      if (m.top > clefTop || m.bottom < clefBottom) out.push(`${s.id}: the clef`);
      m.geo.forEach((g, i) => {
        if (!g) return;
        const [a, b] = [Math.min(g.y - 6, g.end - (o.marks ? 14 : 0)), Math.max(g.y + 6, g.end)];
        const [roof, floor] = [m.fingerY !== null ? m.fingerY : m.partY !== null ? m.partY + 8 : m.top, m.letterY !== null ? m.letterY - 10 : m.bottom];
        if (a < roof || b > floor) out.push(`${s.id} ${i}: ${[roof, a, b, floor].map(Math.round)}`);
      });
      if (m.partY !== null && m.top > m.partY - 8) out.push(`${s.id}: the numbers of its parts`);
      if (m.fingerY !== null && m.top > m.fingerY - 9) out.push(`${s.id}: its fingers`);
      if (m.letterY !== null && m.bottom < m.letterY + 3) out.push(`${s.id}: its letters`);
    }
  }
  check('nothing is cut off, and no row of signs lies on a note', out, []);
}

/* ── Lines ─────────────────────────────────────────────────────────────── */

{
  const wrong = [];
  for (const s of songs) {
    for (const most of [1, 2, 4, 8]) {
      const lines = D.breakLines(s.notes, most, look(s));
      const from = lines.map(l => l.from);
      const joined = lines[0].from === 0 && lines[lines.length - 1].to === s.notes.length - 1 && lines.every((l, k) => !k || l.from === lines[k - 1].to + 1);
      const atBars = from.every(i => i === 0 || s.notes[i].bar !== s.notes[i - 1].bar);
      if (!joined || !atBars || barsPer(s, lines).some(n => n > most)) wrong.push(`${s.id}/${most}: ${barsPer(s, lines)}`);
    }
  }
  check('every song, cut into lines: every note once and in order, whole bars, never more than asked for', wrong, []);
}
check('four bars and four', barsPer(song('noak'), D.breakLines(song('noak').notes, 4, look(song('noak')))), [4, 4, 4]);
{
  const s = song('happy');
  const lines = D.breakLines(s.notes, 4, look(s));
  check('the notes before the first bar line are no bar of the first line', [s.pickup > 0, barsPer(s, lines)[0], s.notes[lines[0].to].bar - s.notes[0].bar], [true, 4, 4]);
}
{
  // Five bars, then a new part: the new part has a line of its own.
  const notes = parse('C4 | C4 | C4 | C4 | C4 // D4 | D4 | D4 | D4 | D4');
  check('a new part begins a line when the one before is more than half full', D.breakLines(notes, 8, { time: 4 }).map(l => l.from), [0, 5]);
  const two = parse('C4 | C4 | C4 | C4 // D4 | D4 | D4 | D4');
  check('and goes on along it when it is not', D.breakLines(two, 8, { time: 4 }).map(l => l.from), [0]);
}

/* ── Size ──────────────────────────────────────────────────────────────── */

const linesOf = (s, r) => r.lines.map((l, k) => D.measure(s.notes.slice(l.from, l.to + 1), D.lineOpts(s.notes, r.lines, k, look(s))));
const heightOf = (s, r) => linesOf(s, r).reduce((sum, m) => sum + m.H, 0) * r.gap / 10;
const widthOf = (s, r) => Math.max(...linesOf(s, r).map(m => m.W)) * r.gap / 10;
/* The boxes of a desktop, an iPad, a phone upright and on its side. */
const BOXES = { desktop: [1048, 518], iPad: [768, 722], upright: [338, 301], side: [434, 271] };
{
  const wrong = [];
  const gaps = {};
  for (const [name, [w, high]] of Object.entries(BOXES)) {
    for (const s of songs) {
      const r = D.layout(s.notes, w, high, look(s));
      (gaps[name] = gaps[name] || []).push(r.gap);
      if (widthOf(s, r) > w * 1.001) wrong.push(`${name} ${s.id}: ${Math.round(widthOf(s, r))} px wide`);
      const least = w < 500 ? 7.2 : 9;
      if (r.gap < least || r.gap > 16) wrong.push(`${name} ${s.id}: ${r.gap.toFixed(1)} px between the lines`);
      if (barsPer(s, r.lines).some(n => n > 8)) wrong.push(`${name} ${s.id}: ${barsPer(s, r.lines)}`);
    }
  }
  check('every song in every box: no line wider than it, and notes of a size to read', wrong, []);
  check('on a desktop and an iPad every song is in sight at once',
    ['desktop', 'iPad'].map(name => songs.filter(s => heightOf(s, D.layout(s.notes, ...BOXES[name], look(s))) > BOXES[name][1]).map(s => s.id)), [[], []]);
  check('on an iPad most songs are set large', gaps.iPad.filter(g => g >= 12).length >= 13, true);
}
{
  const s = song('lucia');
  const bars = (w, high) => barsPer(s, D.layout(s.notes, w, high, look(s)).lines);
  check('Sankta Lucia: eight bars to a line on a desktop, four on an iPad, two on a phone', [bars(...BOXES.desktop), bars(...BOXES.iPad), bars(...BOXES.upright)], [[8, 8], [4, 4, 4, 4], [2, 2, 2, 2, 2, 2, 2, 2]]);
  const happy = song('happy');
  check('where four bars to a line are set nearly as large as two, there are four', barsPer(happy, D.layout(happy.notes, ...BOXES.iPad, look(happy)).lines), [4, 4]);
  const part = { id: 'p', time: 3, pickup: 0, notes: S.partNotes(S.songById('lucia'), [1]) };
  const r = D.layout(part.notes, 1048, 271, { tight: true, letters: true, time: 3 });
  check('four bars alone fill the box, as large as a sheet is ever set', [r.lines.length, r.gap], [1, 16]);
  const low = D.layout(s.notes, 1048, 120, look(s));
  check('a box too low for a size to read: it is set to the width, and scrolls', [heightOf(s, low) > 120, low.gap >= 9.5], [true, true]);
  const free = D.layout(s.notes, 680, 0, look(s));
  check('with no height given it is as large as four bars to a line let it be, and at most 14', [barsPer(s, free.lines), free.gap > 11 && free.gap <= 14], [[4, 4, 4, 4], true]);
}
{
  const wrong = [];
  for (const s of songs) {
    const r = D.layout(s.notes, 680, 790, Object.assign(look(s), { paper: [680, 790] }));
    const high = heightOf(s, r) + 12 * r.lines.length;
    if (high > 790 || widthOf(s, r) > 680.5 || r.gap < 7 || r.gap > 12) wrong.push(`${s.id}: ${r.gap.toFixed(1)}, ${Math.round(high)} high`);
  }
  check('on paper every song is on one page, and no smaller than printed music is', wrong, []);
}
{
  const ten = parse('C D E F | G A B C\' | D\' E\'').map((n, i) => Object.assign({}, n, { beats: 4, start: 4 * i, bar: i, beat: 0, part: 0 }));
  const o = { tight: true, plain: true, letters: true };
  const wide = D.layout(ten, 880, 0, o);
  const phone = D.layout(ten, 338, 0, o);
  const width = r => Math.max(...r.lines.map(l => D.measure(ten.slice(l.from, l.to + 1), o).W)) * r.gap / 10;
  check('ten notes with no rhythm: on one line where there is room, on two on a phone', [wide.lines.length, phone.lines.length], [1, 2]);
  check('and never wider than the box', [width(wide) <= 880, width(phone) <= 338], [true, true]);
}

/* ── Keys ──────────────────────────────────────────────────────────────── */

check('the keys that go with some notes: an octave from middle C, more when the notes ask for it',
  [[60, 62, 64], [60, 72], [60, 74], [60, 79], [55, 60], [57, 72], []].map(m => D.rangeFor(m)), [[60, 72], [60, 72], [60, 77], [60, 84], [55, 72], [55, 72], [60, 72]]);
check('and the octave under middle C for the left hand', [[48, 50], [55, 60], [45, 52], []].map(m => D.rangeFor(m, true)), [[48, 60], [48, 60], [45, 60], [48, 60]]);
{
  const say = (style, ...midis) => { D.use({ style: () => style }); return midis.map(m => D.keyLabel(m)); };
  check('what is written on a key, in both styles', [say('h', 60, 71, 61), say('b', 60, 71, 61)], [['C', 'H', 'C♯'], ['C', 'B', 'C♯']]);
  check('the black key under H is B in Swedish, and B flat to others', [say('h', 70), say('b', 70)], [['B'], ['B♭']]);
  D.use({ style: () => 'h' });
  check('a black key is spelt as its melody spells it', [D.keyLabel(66), D.keyLabel(66, S.pitch('Gb4'))], ['F♯', 'G♭']);
}

done();
