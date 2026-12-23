#!/usr/bin/env node
/* What gitarr.html's strings are tuned to and called, in Node:
   gitarr/js/gitarr-tunings.js against notes and frequencies written out here
   by hand, with no page and no browser.

       node gitarr/tests/test-tunings.js

   Exit status 0 when every check passes. */
'use strict';

const path = require('path');
const T = require(path.join(__dirname, '../js/gitarr-tunings.js'));

let checks = 0;
const failures = [];
function check(label, ok, detail) {
  checks++;
  if (!ok) failures.push(label);
  console.log(`${ok ? 'ok  ' : 'FAIL'}  ${label}${ok || detail === undefined ? '' : ': ' + detail}`);
}
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const throws = f => { try { f(); return false; } catch (e) { return true; } };

/* ── The tunings, as the books have them ─────────────────────────────── */

const WANT = {
  'standard': ['Standard', 'E2 A2 D3 G3 B3 E4'],
  'drop-d': ['Drop D', 'D2 A2 D3 G3 B3 E4'],
  'double-drop-d': ['Dubbel drop D', 'D2 A2 D3 G3 B3 D4'],
  'dadgad': ['DADGAD', 'D2 A2 D3 G3 A3 D4'],
  'open-g': ['Öppen G', 'D2 G2 D3 G3 B3 D4'],
  'open-d': ['Öppen D', 'D2 A2 D3 F♯3 A3 D4'],
  'open-c': ['Öppen C', 'C2 G2 C3 G3 C4 E4'],
  'open-e': ['Öppen E', 'E2 B2 E3 G♯3 B3 E4'],
  'open-a': ['Öppen A', 'E2 A2 E3 A3 C♯4 E4'],
  'half-down': ['Halvton ned', 'E♭2 A♭2 D♭3 G♭3 B♭3 E♭4'],
  'whole-down': ['Helton ned', 'D2 G2 C3 F3 A3 D4'],
  'drop-c': ['Drop C', 'C2 G2 C3 F3 A3 D4'],
};

/* Hz at A4 = 440, equal temperament, as printed in tables of the notes. */
const HZ = {
  C2: 65.4064, D2: 73.4162, 'E♭2': 77.7817, E2: 82.4069, G2: 97.9989, 'A♭2': 103.8262, A2: 110, B2: 123.4708,
  C3: 130.8128, 'D♭3': 138.5913, D3: 146.8324, E3: 164.8138, F3: 174.6141, 'F♯3': 184.9972, 'G♭3': 184.9972,
  G3: 195.9977, 'G♯3': 207.6523, A3: 220, 'B♭3': 233.0819, B3: 246.9417, C4: 261.6256, 'C♯4': 277.1826,
  D4: 293.6648, 'E♭4': 311.1270, E4: 329.6276,
};

check('twelve tunings, standard first, each once', same(T.LIST.map(t => t.id), Object.keys(WANT)), T.LIST.map(t => t.id).join(' '));
for (const t of T.LIST) {
  const [name, notes] = WANT[t.id], got = T.make({ tuning: t.id });
  const spelt = got.strings.map(s => s.note.text + s.note.octave).join(' ');
  const off = got.strings.map((s, i) => Math.abs(s.freq - HZ[notes.split(' ')[i]]));
  check(`${name}: ${notes}, each at its frequency`, got.name === name && spelt === notes && off.every(d => d < 1e-3), `${got.name}: ${spelt}, off by ${off.map(d => d.toFixed(4))}`);
  check(`${name}: no string as low as the one before it, the sixth string first`,
    got.strings.every((s, i) => s.n === 6 - i && (!i || s.midi > got.strings[i - 1].midi)));
}
{
  // An open tuning is a major chord: its strings are the chord's three notes and no others.
  const chord = { 'open-g': 'G B D', 'open-d': 'D F♯ A', 'open-c': 'C E G', 'open-e': 'E G♯ B', 'open-a': 'A C♯ E' };
  const got = Object.keys(chord).map(id => [...new Set(T.make({ tuning: id }).letters)].sort().join(' '));
  check('the open tunings are the major chords they are named after', same(got, Object.values(chord).map(c => c.split(' ').sort().join(' '))), JSON.stringify(got));
  const groups = [...new Set(T.LIST.map(t => t.group))];
  check('three groups, each in one piece', groups.length === 3 && T.LIST.every((t, i) => !i || t.group === T.LIST[i - 1].group || !T.LIST.slice(0, i).some(u => u.group === t.group)), groups.join());
}
check('the list cannot be changed by whoever reads it', (() => { 'use strict'; return throws(() => { T.LIST[0].midi[0] = 1; }) && throws(() => { T.LIST.push({}); }) && throws(() => { T.SETTINGS.capo = 2; }); })());

/* ── The capo and the concert pitch ──────────────────────────────────── */

{
  const plain = T.make({}), capo = T.make({ capo: 3 }), a442 = T.make({ a4: 442 }), both = T.make({ capo: 2, a4: 415 });
  check('a capo on fret 3 raises every string three semitones: the low E sounds G2, the A sounds C3',
    Math.abs(capo.strings[0].freq - HZ.G2) < 1e-3 && Math.abs(capo.strings[1].freq - HZ.C3) < 1e-3 && capo.strings.every((s, i) => s.sounds === plain.strings[i].midi + 3), JSON.stringify(capo.strings.map(s => s.freq)));
  check('…and leaves their names', same(capo.letters, ['E', 'A', 'D', 'G', 'B', 'E']) && capo.strings.every((s, i) => s.label === plain.strings[i].label));
  check('A = 442 moves the A string to 110.5 Hz and all the others by as much', a442.strings[1].freq === 110.5 && a442.strings.every((s, i) => Math.abs(s.freq / plain.strings[i].freq - 442 / 440) < 1e-12), a442.strings[1].freq);
  check('both together: the A string with a capo on 2 at A = 415', Math.abs(both.strings[1].freq - 110 * 415 / 440 * Math.pow(2, 2 / 12)) < 1e-9, both.strings[1].freq);
}

/* ── Names ───────────────────────────────────────────────────────────── */

{
  const t = (m, how) => { const n = T.note(m, how); return n.text + n.octave; };
  check('a chromatic scale from middle C, with sharps', same([60, 61, 62, 63, 64, 65, 66, 67, 68, 69, 70, 71, 72].map(m => t(m)), ['C4', 'C♯4', 'D4', 'D♯4', 'E4', 'F4', 'F♯4', 'G4', 'G♯4', 'A4', 'A♯4', 'B4', 'C5']));
  check('…and with flats', same([61, 63, 66, 68, 70].map(m => t(m, { flats: true })), ['D♭4', 'E♭4', 'G♭4', 'A♭4', 'B♭4']));
  check('H for B: only the note under C changes its name, B♭ and A♯ keep theirs',
    t(59, { h: true }) === 'H3' && t(58, { h: true, flats: true }) === 'B♭3' && t(58, { h: true }) === 'A♯3' && t(60, { h: true }) === 'C4');
  const n = T.note(54);
  check('the letter and its sign come apart for the picture', n.letter === 'F' && n.sign === '♯' && n.octave === 3, JSON.stringify(n));
}

/* The strings in running text; `-` stands here for the hyphen that never breaks a line (U+2011). */
const words = s => T.make(s).strings.map(x => x.label.split(String.fromCharCode(0x2011)).join('-'));
{
  check('standard: låga E and höga E, the others by their letter',
    same(words({}), ['låga E-strängen', 'A-strängen', 'D-strängen', 'G-strängen', 'B-strängen', 'höga E-strängen']), words({}).join());
  check('…with H for B', words({ h: true })[4] === 'H-strängen');
  check('dubbel drop D: three of the same letter are låga, mellersta and höga',
    same(words({ tuning: 'double-drop-d' }), ['låga D-strängen', 'A-strängen', 'mellersta D-strängen', 'G-strängen', 'B-strängen', 'höga D-strängen']), words({ tuning: 'double-drop-d' }).join());
  check('öppen A: three E and two A', same(words({ tuning: 'open-a' }), ['låga E-strängen', 'låga A-strängen', 'mellersta E-strängen', 'höga A-strängen', 'C♯-strängen', 'höga E-strängen']), words({ tuning: 'open-a' }).join());
  check('four of the same letter go by their numbers', same(words({ tuning: 'own', own: [38, 45, 50, 50, 57, 62] }).filter(w => /:/.test(w)), ['6:e strängen', '4:e strängen', '3:e strängen', '1:a strängen']), words({ tuning: 'own', own: [38, 45, 50, 50, 57, 62] }).join());
  check('…also when all four are different octaves', same(words({ tuning: 'own', own: [33, 45, 50, 57, 59, 69] }), ['6:e strängen', '5:e strängen', 'D-strängen', '3:e strängen', 'B-strängen', '1:a strängen']), words({ tuning: 'own', own: [33, 45, 50, 57, 59, 69] }).join());
  check('…and so do two of the very same pitch', words({ tuning: 'own', own: [40, 45, 50, 55, 55, 64] }).slice(3, 5).join() === '3:e strängen,2:a strängen', words({ tuning: 'own', own: [40, 45, 50, 55, 55, 64] }).join());
  const all = T.LIST.map(t => T.make({ tuning: t.id }).strings.map(s => s.label));
  check('in every tuning the six strings have six different names', all.every(l => new Set(l).size === 6), JSON.stringify(all.filter(l => new Set(l).size < 6)));
  check('no name holds a hyphen or a blank that a line may break at inside "E-strängen"', all.flat().every(l => !/[A-H♯♭]-/.test(l)));
}

/* ── One's own tuning, and any note at all ───────────────────────────── */

{
  const own = T.make({ tuning: 'own', own: [36, 45, 50, 55, 59, 62] });
  check('one\'s own strings', own.name === 'Egen' && own.id === 'own' && !own.free && same(own.letters, ['C', 'A', 'D', 'G', 'B', 'D']), JSON.stringify(own.letters));
  const free = T.make({ tuning: 'notes', capo: 4 });
  check('Alla toner: no strings to choose among, and the capo does not count', free.free && free.name === 'Alla toner' && free.capo === 0, JSON.stringify([free.free, free.name, free.capo]));
  check('a tuning the page does not know is standard', T.make({ tuning: 'no such' }).name === 'Standard' && same(T.make({ tuning: 'no such' }).letters, T.make({}).letters));
}

/* ── What to look out for ────────────────────────────────────────────── */

{
  const of = id => T.caution(id, T.LIST.find(t => t.id === id).midi);
  const quiet = ['standard', 'drop-d', 'double-drop-d', 'dadgad', 'open-g', 'open-d', 'half-down', 'whole-down'];
  check('no string over standard and none much under it: nothing to say', quiet.every(id => of(id) === ''), quiet.filter(id => of(id)).join());
  check('öppen E warns, and names öppen D with a capo on fret 2 instead', /kan gå av/.test(of('open-e')) && /Öppen D med capo på band 2/.test(of('open-e')), of('open-e'));
  check('öppen A warns, and names öppen G with a capo on fret 2 instead', /kan gå av/.test(of('open-a')) && /Öppen G med capo på band 2/.test(of('open-a')), of('open-a'));
  // ...and that is true: with the capo the other tuning has the very same notes
  const sounds = (id, capo) => T.make({ tuning: id, capo }).strings.map(s => s.sounds);
  check('…which do give the same notes', same(sounds('open-e', 0), sounds('open-d', 2)) && same(sounds('open-a', 0), sounds('open-g', 2)));
  check('öppen C has one string a halftone up: slowly', /^En sträng spänns en halvton/.test(of('open-c')), of('open-c'));
  check('drop C is slack', /slappa/.test(of('drop-c')), of('drop-c'));
  check('one\'s own: three semitones up can break it, two up may, four down is slack, three down is not mentioned',
    /mer än två/.test(T.caution('own', [43, 45, 50, 55, 59, 64])) && /^En sträng spänns hårdare/.test(T.caution('own', [42, 45, 50, 55, 59, 64]))
    && /slappa/.test(T.caution('own', [36, 45, 50, 55, 59, 64])) && T.caution('own', [37, 45, 50, 55, 59, 64]) === '');
  check('…and two strings up are some strings', /^Några strängar spänns en halvton/.test(T.caution('own', [41, 46, 50, 55, 59, 64])) && /^Några strängar spänns hårdare/.test(T.caution('own', [42, 46, 50, 55, 59, 64])));
  check('only the two tunings with another way to them name one', T.LIST.filter(t => t.instead).map(t => t.id).join() === 'open-e,open-a' && !/capo/.test(T.caution('own', [42, 45, 50, 55, 59, 64])));
}

/* ── One after the other ─────────────────────────────────────────────── */

{
  const f = false, t = true;
  check('from the start: the low E', T.next([f, f, f, f, f, f], -1) === 0);
  check('after the low E: the A', T.next([t, f, f, f, f, f], 0) === 1);
  check('the ones in tune are passed over', T.next([t, t, t, f, t, f], 0) === 3);
  check('round to the start', T.next([f, t, t, t, t, t], 5) === 0);
  check('the string itself, when it is the only one left', T.next([t, t, f, t, t, t], 2) === 2);
  check('none left', T.next([t, t, t, t, t, t], 3) === -1);
}

/* ── Was that another string? ────────────────────────────────────────── */

{
  const std = T.STANDARD, like = (i, cents, s) => T.soundsLike(i, cents, s || std);
  check('listening for the low E, an A 10 cents flat is heard: the A', like(0, 490) === 1);
  check('listening for the A, the low E: 500 cents down', like(1, -500) === 0 && like(1, -545) === 0);
  check('listening for the B, the high E and the G', like(4, 500) === 5 && like(4, -400) === 3);
  check('a string 140 cents out is that string, out of tune', like(1, -140) === -1 && like(3, 149) === -1);
  check('…also where the next string is tuned a semitone from it', like(0, 100, [52, 53, 55, 57, 59, 64]) === -1);
  check('between two strings: no telling', like(0, 250) === -1 && like(2, -250) === -1);
  check('61 cents from a neighbour is not that neighbour, 59 is', like(0, 439) === -1 && like(0, 441) === 1);
  check('two strings of one pitch are not taken for each other', like(3, 500, [40, 45, 50, 55, 55, 60]) === 5 && like(3, 200, [40, 45, 50, 55, 55, 60]) === -1);
}

/* ── Settings from storage ───────────────────────────────────────────── */

{
  const plain = T.clean({});
  check('nothing stored: standard, no capo, A = 440, three keys a side, all options off',
    same(plain, { tuning: 'standard', own: [40, 45, 50, 55, 59, 64], capo: 0, a4: 440, order: false, head: '3+3', lefty: false, reverse: false, h: false, fine: false, chime: false, mic: '' }), JSON.stringify(plain));
  check('garbage gives the same', [null, undefined, 7, 'x', [], [1, 2], { own: 'x' }, { capo: '3', a4: NaN, head: 6, lefty: 1, mic: 5, tuning: {} }].every(v => same(T.clean(v), plain)));
  const good = { tuning: 'own', own: [33, 50, 43, 60, 52, 69], capo: 9, a4: 415, order: true, head: '6', lefty: true, reverse: true, h: true, fine: true, chime: true, mic: 'abc' };
  check('every setting at its limit is kept', same(T.clean(good), good), JSON.stringify(T.clean(good)));
  check('…and one step past it is not', same(T.clean({ tuning: 'own', own: [32, 51, 42, 61, 51, 70], capo: 10, a4: 414 }), Object.assign({}, plain, { tuning: 'own' })) && T.clean({ a4: 467 }).a4 === 440 && T.clean({ capo: -1 }).capo === 0);
  check('one bad string of six is standard, the others stay', same(T.clean({ own: [38, 'A', 50, 55.5, 57, null] }).own, [38, 45, 50, 55, 57, 64]));
  check('what the page before this one stored still holds', (c => c.lefty && c.reverse && c.tuning === 'standard')(T.clean({ lefty: true, reverse: true })));
  check('the ring of notes is a choice too', T.clean({ tuning: 'notes' }).tuning === 'notes');
  check('every tuning in the list is', T.LIST.every(t => T.clean({ tuning: t.id }).tuning === t.id));
  check('what is not a setting is dropped', !('x' in T.clean({ x: 1, __proto__: { y: 2 } })) && Object.keys(T.clean({ x: 1 })).length === 12);
  check('cleaning twice is cleaning once', same(T.clean(T.clean(good)), T.clean(good)));
  check('a microphone id too long to be one is dropped', T.clean({ mic: 'a'.repeat(201) }).mic === '' && T.clean({ mic: 'a'.repeat(200) }).mic.length === 200);
  const a = T.clean({}); a.own[0] = 1;
  check('what it gives can be changed without changing the defaults', T.clean({}).own[0] === 40 && T.STANDARD[0] === 40);
}

console.log(`\n${checks - failures.length} of ${checks} checks passed`);
if (failures.length) {
  console.log('FAILED:\n  ' + failures.join('\n  '));
  process.exitCode = 1;
}
