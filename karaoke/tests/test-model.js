#!/usr/bin/env node
/* What the karaoke page knows without a browser (karaoke/js/karaoke-model.js):
   links, titles, the lyrics database's answers, LRC, how a line is sung, and
   a song as it is kept and filed.

       node karaoke/tests/test-model.js

   No network and no browser. Every song and line here is made up for the
   test, but the saved state in this folder's parent, which the page's first
   version wrote. Exit status is 0 when every check passes. */
'use strict';
const fs = require('fs');
const path = require('path');
const M = require('../js/karaoke-model.js');

let checks = 0;
const failures = [];
function check(label, got, want = true) {
  checks++;
  const ok = JSON.stringify(got) === JSON.stringify(want);
  console.log((ok ? 'ok    ' : 'FAIL  ') + label + (ok ? '' : ': ' + JSON.stringify(got) + ' (expected ' + JSON.stringify(want) + ')'));
  if (!ok) failures.push(label);
}
const near = (a, b, tol = 1e-9) => Math.abs(a - b) <= tol;

// ── a video's id ───────────────────────────────────────────────────────────
const V = 'xFrGuyw1V8s';
for (const [label, text] of [
  ['a watch link', 'https://www.youtube.com/watch?v=' + V],
  ['a YouTube Music link, with its list', 'https://music.youtube.com/watch?v=' + V + '&list=RDAMVM' + V + '&si=abc'],
  ['a short link, with a time', 'https://youtu.be/' + V + '?t=42'],
  ['a phone’s link', 'https://m.youtube.com/watch?feature=share&v=' + V],
  ['the player’s own address', 'https://www.youtube-nocookie.com/embed/' + V + '?rel=0'],
  ['a short', 'https://www.youtube.com/shorts/' + V],
  ['a live', 'youtube.com/live/' + V + '?si=x'],
  ['no https://', 'www.youtube.com/watch?v=' + V],
  ['a link among other words', 'look at this: https://youtu.be/' + V + ', it is good'],
  ['a link in brackets', '<https://www.youtube.com/watch?v=' + V + '>'],
  ['the id alone', V],
  ['the id with spaces around it', '  ' + V + '\n'],
]) check('a video is found in ' + label, M.videoId(text), V);
for (const [label, text] of [
  ['nothing', ''], ['a song’s name', 'dancing queen'], ['eleven letters that are a word', 'abracadabra'],
  ['a name of eleven letters', 'Underground'], ['a link elsewhere', 'https://example.com/watch?v=' + V],
  ['a link to a channel', 'https://www.youtube.com/@AbbaVEVO'], ['a link with a short id', 'https://youtu.be/abc'],
  ['a site named like YouTube', 'https://notyoutube.com/watch?v=' + V], ['a list alone', 'https://www.youtube.com/playlist?list=PL123'],
  ['null', null],
]) check('no video in ' + label, M.videoId(text), null);
check('an id of capitals inside counts', M.videoId('dQwABCDEFgh'), 'dQwABCDEFgh');

// ── whose song a video is ──────────────────────────────────────────────────
const first = (title, chan) => M.guessSong(title, chan)[0];
check('Artist - Song (Official ...)', first('The Larks - Morning Train (Official Music Video Remastered)', 'TheLarksVEVO'), { artist: 'The Larks', track: 'Morning Train' });
check('with an en dash and [HD]', first('The Larks – Morning Train [HD]', 'The Larks Official'), { artist: 'The Larks', track: 'Morning Train' });
check('Song - Artist, told by the channel', first('Morning Train - The Larks (Lyrics)', 'The Larks'), { artist: 'The Larks', track: 'Morning Train' });
check('a track of YouTube Music: the channel is the performer', first('Morning Train', 'The Larks - Topic'), { artist: 'The Larks', track: 'Morning Train' });
check('somebody featured is left out', first('The Larks ft. Wren - Morning Train (feat. Wren) (Official Video)', 'Some Label'), { artist: 'The Larks', track: 'Morning Train' });
check('a bracket that is the song’s own stays', first('The Larks - (I Can’t Find) My Hat (Official Video)', 'The Larks'), { artist: 'The Larks', track: '(I Can’t Find) My Hat' });
check('a karaoke version is the same song', first('The Larks - Morning Train (Karaoke Version)', 'Sing Along Co'), { artist: 'The Larks', track: 'Morning Train' });
check('junk after the name with no brackets', first('The Larks - Morning Train Official Video HD', 'x'), { artist: 'The Larks', track: 'Morning Train' });
check('Artist "Song"', first('The Larks “Morning Train” (Official)', 'A Label'), { artist: 'The Larks', track: 'Morning Train' });
check('Song by Artist', first('Morning Train by The Larks', 'A Label'), { artist: 'The Larks', track: 'Morning Train' });
check('with no sign of who: the channel is tried', first('Morning Train', 'The Larks'), { artist: 'The Larks', track: 'Morning Train' });
check('an unknown channel: both orders are tried, Artist - Song first',
  M.guessSong('Morning Train - The Larks', 'Sing Along Co').slice(0, 2), [{ artist: 'Morning Train', track: 'The Larks' }, { artist: 'The Larks', track: 'Morning Train' }]);
check('the last guess names no performer', M.guessSong('The Larks - Morning Train (Official Video)', 'TheLarksVEVO').pop(), { artist: '', track: 'The Larks Morning Train' });
check('Swedish letters are kept as written', first('Trastarna - Sång till våren (Officiell video)', 'Trastarna'), { artist: 'Trastarna', track: 'Sång till våren' });
check('a title of junk alone gives a guess of nothing', M.guessSong('(Official Video)', ''), []);
check('a hyphen inside a word splits nothing', first('The Jay-Birds - Up-Town (Audio)', 'x'), { artist: 'The Jay-Birds', track: 'Up-Town' });
check('what is asked of the database: the name and performer, then freely',
  M.lyricQueries(M.guessSong('The Larks - Morning Train (Official Video)', 'Sing Along Co'), 'x'),
  [{ track_name: 'Morning Train', artist_name: 'The Larks' }, { q: 'The Larks Morning Train' }, { track_name: 'The Larks', artist_name: 'Morning Train' }]);
check('a title alone is asked freely', M.lyricQueries(M.guessSong('Morning Train', ''), 'Morning Train'), [{ q: 'Morning Train' }]);
check('a version with no voice is known by its title', ['The Larks - Morning Train (Karaoke Version)', 'Morning Train [Instrumental]', 'Morning Train - backing track', 'Morning Train (Official Video)'].map((t) => M.VOICELESS.test(t)), [true, true, true, false]);

// ── the database's answers ─────────────────────────────────────────────────
const LRC = '[00:10.00] One\n[00:12.00] Two\n';
const answers = [
  { id: 1, trackName: 'Morning Train', artistName: 'The Larks', albumName: 'Best of', duration: 231, syncedLyrics: LRC, plainLyrics: 'One\nTwo' },
  { id: 2, trackName: 'Morning Train', artistName: 'The Larks', albumName: 'First', duration: 200, syncedLyrics: LRC, plainLyrics: 'One\nTwo' },
  { id: 3, trackName: 'Morning Train', artistName: 'The Larks', albumName: 'Plain', duration: 200, syncedLyrics: null, plainLyrics: 'One\nTwo' },
  { id: 4, trackName: 'Evening Bus', artistName: 'The Larks', albumName: 'First', duration: 200, syncedLyrics: LRC, plainLyrics: 'x' },
  { id: 5, trackName: 'Morning Train', artistName: 'Wrens', albumName: 'Covers', duration: 200, syncedLyrics: LRC, plainLyrics: 'x' },
  { id: 6, trackName: 'Morning Train (Remastered 2011)', artistName: 'The Larks', albumName: 'Again', duration: 199.4, syncedLyrics: LRC, plainLyrics: 'x' },
  { id: 7, trackName: 'Morning Train', artistName: 'The Larks', albumName: 'None', duration: 200, syncedLyrics: null, plainLyrics: '', instrumental: true },
  { id: 2, trackName: 'Morning Train', artistName: 'The Larks', albumName: 'First, twice', duration: 200, syncedLyrics: LRC },
  null,
];
const ranked = M.rank(answers, { track: 'Morning Train', artist: 'The Larks', dur: 200 });
check('answers with no words, and twice the same, are left out', ranked.map((r) => r.id).sort(), [1, 2, 3, 4, 5, 6]);
check('the same song, timed, of the video’s length comes first', ranked[0].id, 2);
check('then the same in brackets of nearly that length', ranked[1].id, 6);
check('a recording of another length after those', ranked.findIndex((r) => r.id === 1) > ranked.findIndex((r) => r.id === 6));
check('words with no times come after timed ones of the song', ranked.findIndex((r) => r.id === 3) > ranked.findIndex((r) => r.id === 1));
check('another song by the same is no good answer', ranked.find((r) => r.id === 4).good, false);
check('the same song by somebody else is none either', ranked.find((r) => r.id === 5).good, false);
check('a good answer is timed and is the song', ranked.filter((r) => r.good).map((r) => r.id).sort(), [1, 2, 6]);
check('plain words of the song fit, though they are not timed', [ranked.find((r) => r.id === 3).fits, ranked.find((r) => r.id === 3).timed], [true, false]);
check('with the video’s length unknown the order is still the song’s first', M.rank(answers, { track: 'Morning Train', artist: 'The Larks', dur: 0 })[0].good, true);

// the video's length known after the ranking: ranked again with it, the same as if it had been known
const blind = M.rank(answers, { track: 'Morning Train', artist: 'The Larks', dur: 0 });
const seen = M.fit(blind, 200);
check('answers ranked without the video’s length, fitted to it later, are as those ranked with it',
  seen.map((r) => [r.id, r.off, Math.round(r.score * 1e6)]), ranked.map((r) => [r.id, r.off, Math.round(r.score * 1e6)]));
check('nothing but the length’s worth changes, and the answers handed in are left as they were',
  [seen.every((r) => { const b = blind.find((x) => x.id === r.id); return b.text === r.text && b.good === r.good && b.fits === r.fits && b.timed === r.timed && b.dur === r.dur; }), blind.every((r) => r.off === null)], [true, true]);
// (answers of one worth keep the order they had: the scores are compared, each answer's with its own)
const worth = (list) => list.map((r) => [r.id, Math.round(r.score * 1e6)]).sort((a, b) => a[0] - b[0]);
check('fitted to another length, and to none again, each answer is worth what it would have been ranked so at once', [worth(M.fit(seen, 100)), worth(M.fit(M.fit(seen, 100), 0))],
  [worth(M.rank(answers, { track: 'Morning Train', artist: 'The Larks', dur: 100 })), worth(blind)]);
check('no answers fitted are none', [M.fit(null, 60), M.fit([], 60)], [[], []]);
// two recordings of a song, the shorter named first: which is taken turns on the video's length
const two = [{ id: 21, trackName: 'Night Bus', artistName: 'The Larks', duration: 60, syncedLyrics: '[00:05.00] On the bus' },
  { id: 22, trackName: 'Night Bus', artistName: 'The Larks', duration: 120, syncedLyrics: '[01:05.00] On the bus' }];
check('of two recordings of a song the database’s first is first while the video’s length is unknown, and the one of that length once it is known',
  [M.rank(two, { track: 'Night Bus', artist: 'The Larks', dur: 0 }).map((r) => r.id), M.fit(M.rank(two, { track: 'Night Bus', artist: 'The Larks', dur: 0 }), 120).map((r) => [r.id, r.off])], [[21, 22], [[22, 0], [21, 60]]]);

// when the first line is sung
check('the first line sung is the earliest line with both a time and words', [M.firstSung([{ t: null, text: 'no time' }, { t: 3, text: '' }, { t: 9, text: 'later' }, { t: 7, text: 'first' }]),
  M.firstSung(M.parseLrc('[00:00.50]\n[01:45.21] Hey\n[01:50.00] What').lines), M.firstSung([{ t: 4, text: '   ' }]), M.firstSung([]), M.firstSung(null)], [7, 105.21, null, null, null]);
check('asked for with no performer: an answer that names all of it is good',
  M.rank(answers, { track: 'The Larks Morning Train', artist: '', dur: 200 }).filter((r) => r.good).map((r) => r.id).sort(), [1, 2, 6]);
check('and one that names half of it is not', M.rank(answers, { track: 'The Larks Morning Train', artist: '', dur: 200 }).find((r) => r.id === 4).good, false);
check('accents and capitals do not matter', M.rank([{ id: 9, trackName: 'SÅNG TILL VÅREN', artistName: 'Trastarna', duration: 0, syncedLyrics: LRC }], { track: 'Sang till varen', artist: 'trastarna' })[0].good, true);
check('no answers, no ranking', [M.rank([], {}), M.rank(null, {}), M.rank([{ id: 1 }], {})], [[], [], []]);

// ── LRC ────────────────────────────────────────────────────────────────────
const p = M.parseLrc('[ti: Morning Train]\n[ar:The Larks]\n[length: 3:20]\n\n[00:17.37] Up at five\n[00:21.5]Out the door\n[00:25:10]   Down   the  street \n[00:30.00]\n[01:02.003] Again\n');
check('LRC: the lines with their times', p.lines, [{ t: 17.37, text: 'Up at five' }, { t: 21.5, text: 'Out the door' }, { t: 25.1, text: 'Down the street' }, { t: 30, text: '' }, { t: 62, text: 'Again' }]);
check('LRC: what it says of the song', [p.meta.ti, p.meta.ar, p.meta.length, p.timed], ['Morning Train', 'The Larks', '3:20', true]);
check('LRC: a line of two times is two lines, in order of time', M.parseLrc('[00:40.00][00:10.00] Chorus\n[00:20.00] Verse').lines, [{ t: 10, text: 'Chorus' }, { t: 20, text: 'Verse' }, { t: 40, text: 'Chorus' }]);
check('LRC: times inside a line are taken out of its words', M.parseLrc('[00:10.00] <00:10.00> Up <00:10.60> at <00:11.00> five').lines, [{ t: 10, text: 'Up at five' }]);
check('LRC: [offset] moves the times', M.parseLrc('[offset:+500]\n[00:10.00] a\n[00:00.20] b').lines, [{ t: 0, text: 'b' }, { t: 9.5, text: 'a' }]);
check('LRC: Windows’ line ends', M.parseLrc('[00:01.00] a\r\n[00:02.00] b\r\n').lines.length, 2);
check('LRC: a line with no time among timed ones is no line', M.parseLrc('Words by somebody\n[00:01.00] a').lines, [{ t: 1, text: 'a' }]);
const plain = M.parseLrc('Up at five\n\n  Out the door  \n\nDown the street\n');
check('plain words: a line each, none timed, the empty ones gone', [plain.timed, plain.lines], [false, [{ t: null, text: 'Up at five' }, { t: null, text: 'Out the door' }, { t: null, text: 'Down the street' }]]);
check('nothing gives nothing', [M.parseLrc('').lines, M.parseLrc(null).lines], [[], []]);
const song0 = M.song({ v: V, name: 'Morning Train', artist: 'The Larks', dur: 200, lines: p.lines });
check('and back to LRC', M.toLrc(song0), '[ti:Morning Train]\n[ar:The Larks]\n[length:3:20]\n[00:17.37] Up at five\n[00:21.50] Out the door\n[00:25.10] Down the street\n[00:30.00]\n[01:02.00] Again\n');
check('written and read again: the same lines', M.parseLrc(M.toLrc(song0)).lines, p.lines);

// ── times as text ──────────────────────────────────────────────────────────
check('a clock', [0, 5.9, 60, 187.2, 3600].map(M.clock), ['0:00', '0:05', '1:00', '3:07', '60:00']);
check('a time in a field', [0, 17.37, 62.005, 599.999].map(M.shortStamp), ['0:00.00', '0:17.37', '1:02.01', '10:00.00']);
check('a time typed', ['1:23.45', '1:23,45', '0:07', '83.4', '83', ' 2:05.5 '].map(M.parseTime).map((x) => Math.round(x * 100) / 100), [83.45, 83.45, 7, 83.4, 83, 125.5]);
check('what is no time', ['', 'abc', '1:75', '-3', '1:2:3', '1.2.3', '1e3', null].map(M.parseTime), [null, null, null, null, null, null, null, null]);

// ── how a line is sung ─────────────────────────────────────────────────────
check('syllables, roughly', ['dancing', 'queen', 'you', 'hjärtat', 'sjöng', 'a', 'hmm', '1999', '', '…'].map(M.syllables), [2, 1, 1, 2, 1, 1, 2, 2, 0, 0]);
const ws = M.wordsOf('Up at five, out the door.');
check('a line’s words share its time, in order, to its end', [ws.map((w) => w.text), near(ws[0].a, 0), near(ws[5].e, 1), ws.every((w, i) => w.e > w.a && (!i || w.a >= ws[i - 1].e))],
  [['Up', 'at', 'five,', 'out', 'the', 'door.'], true, true, true]);
check('with a breath after a comma', ws[3].a - ws[2].e > 0.01 && near(ws[1].a, ws[0].e), true);
check('a longer word takes longer', (() => { const w = M.wordsOf('I remember'); return (w[1].e - w[1].a) > 2 * (w[0].e - w[0].a); })(), true);

// a verse sung line upon line, a silence, a second verse; then the end
const verse = [
  { t: 10, text: 'Up at five and out the door' }, { t: 13, text: 'Down the street and on the train' },
  { t: 16, text: 'Morning comes and morning goes' }, { t: 19, text: 'Nobody knows my name' },
  { t: 23, text: '' },
  { t: 40, text: 'Up at six and out again' }, { t: 43, text: 'Same old street' },
  { t: null, text: 'A line with no time yet' },
];
const rows = M.compile(verse, { dur: 60 });
check('the rows: the timed lines with words, a long silence as a break', rows.map((r) => r.kind + ':' + r.i), ['line:0', 'line:1', 'line:2', 'line:3', 'break:-1', 'line:5', 'line:6']);
check('a line sung up to the next ends a little before it', rows[0].t1 < 13 && rows[0].t1 > 12.5, true);
check('a line before a silence is not sung through the silence', rows[3].t1 < 23 && rows[3].t1 > 20, true);
check('the last line ends by its own length, not the video’s', rows[6].t1 < 47, true);
check('the first line and the one after the silence are counted in, the others not', rows.filter((r) => r.kind === 'line').map((r) => r.count), [true, false, false, false, true, false]);
check('the break is from after the singing to three seconds before the next line', [near(rows[4].t0, rows[3].t1 + 1), rows[4].t1], [true, 37]);
check('the rows are in order of time and none begins before the one before it ends', rows.every((r, i) => r.t1 > r.t0 && (!i || r.t0 >= rows[i - 1].t1 - 1e-9)), true);

const at = (t) => M.at(rows, t);
check('before the song: the first line to look at, not yet counted', [at(0).focus, at(0).state, at(0).count], [0, 'up', 0]);
check('counted in: 3, 2, 1', [7.2, 8.2, 9.2, 9.99].map((t) => at(t).count), [3, 2, 1, 1]);
check('as it begins: sung from its first word', [at(10).state, at(10).word, at(10).frac], ['now', 0, 0]);
const mid = at(11.4);
check('in the middle: some of it sung, a word under way', [mid.focus, mid.state, mid.frac > 0.3 && mid.frac < 0.7, mid.word > 0 && mid.word < 6, mid.wfrac >= 0 && mid.wfrac <= 1], [0, 'now', true, true, true]);
check('the words are sung in order, never back', (() => { let last = -1, ok = true; for (let t = 10; t < rows[0].t1; t += 0.05) { const a = at(t); const pos = a.word + a.wfrac; if (pos < last - 1e-9) ok = false; last = pos; } return ok; })(), true);
check('a line sung to its end stays until the next is near', [at(rows[0].t1 + 0.02).focus, at(rows[0].t1 + 0.02).state], [0, 'done']);
check('the next line takes over a moment before it begins, and is sung from when it does', [at(12.99).focus, at(12.99).state, at(13).focus, at(13).state], [1, 'up', 1, 'now']);
check('after the verse the last line stays, sung', [at(rows[3].t1 + 0.2).focus, at(rows[3].t1 + 0.2).state], [3, 'done']);
check('then the break', [at(30).focus, at(30).state, at(30).frac > 0 && at(30).frac < 1], [4, 'break', true]);
check('three seconds before the next verse its first line, counted in', [at(37.01).focus, at(37.01).state, at(37.01).count, at(39.5).count], [5, 'up', 3, 1]);
check('after the last line: it stays, sung', [at(59).focus, at(59).state], [6, 'done']);
check('a short silence: the next line is shown before it begins, but not counted', (() => {
  const r = M.compile([{ t: 10, text: 'One two three' }, { t: 16, text: 'Four five six' }], {});
  const free = r[1].t0 - r[0].t1;
  return [r.length, r[1].count, M.at(r, r[0].t1 + 0.1).focus, M.at(r, 16 - Math.min(3, free * 0.6) + 0.01).focus, M.at(r, 15.9).state, M.at(r, 15.9).count];
})(), [2, false, 0, 1, 'up', 0]);
check('no rows: nothing to look at', [M.at([], 5).focus, M.at(null, 5).state, M.compile([], {}), M.compile(null, {})], [-1, 'none', [], []]);
check('lines given out of order are sung in order of time', M.compile([{ t: 20, text: 'b' }, { t: 10, text: 'a' }], {}).map((r) => r.text), ['a', 'b']);
check('every time moved: later', M.compile(verse, { shift: 1.5 })[0].t0, 11.5);
check('and sooner, never before the start', M.compile([{ t: 1, text: 'a' }, { t: 5, text: 'b' }], { shift: -2 }).map((r) => r.t0), [0, 3]);
check('a song timed tightly keeps its own pace for a line before a silence', (() => {
  const fast = [0, 1, 2, 3].map((k) => ({ t: 10 + k, text: 'one two three four five' })).concat([{ t: 30, text: 'x' }]);
  const r = M.compile(fast, {});
  return r[3].t1 - r[3].t0 < 2;
})(), true);

// ── a song, kept and filed ─────────────────────────────────────────────────
check('no song without a video', [M.song(null), M.song({}), M.song({ v: 'short' }), M.song({ v: V + 'x' })], [null, null, null, null]);
const hostile = M.song({ v: V, title: 'x'.repeat(999), name: 7, dur: 'NaN', shift: 1e9, at: -5, useAlt: true, alt: { v: V },
  lines: [{ t: '12.345', text: 'a\u0000b\nc' }, { t: 'no', text: 'd' }, null, 'e', { t: -4, text: 'f' }, { t: 1e9 }], orig: 'x', src: { from: 'somewhere-else-with-a-long-name', id: 'x' } });
check('a song from anywhere has every field of its kind', [hostile.title.length, hostile.name, hostile.dur, hostile.shift, hostile.at, hostile.alt, hostile.useAlt, hostile.orig, hostile.src.from.length, hostile.src.id],
  [200, '7', 0, 600, 0, null, false, null, 20, 0]);
check('and lines of a time or none, and clean text', hostile.lines, [{ t: 12.35, text: 'a b c' }, { t: null, text: 'd' }, { t: 0, text: 'f' }, { t: 86400, text: '' }]);
check('a version with no voice is another video', M.song({ v: V, alt: { v: 'aaaaaaaaaa1', shift: '0.5', title: 'K' }, useAlt: 1 }).alt, { v: 'aaaaaaaaaa1', title: 'K', shift: 0.5 });
check('two thousand lines at the most', M.song({ v: V, lines: Array.from({ length: 2500 }, (_, i) => ({ t: i, text: 'x' })) }).lines.length, 2000);
const filed = M.fromFile(M.toFile(Object.assign({}, song0, { shift: -0.3, alt: { v: 'aaaaaaaaaa1', shift: 2, title: 'K' } })));
check('a song filed and opened again is the same song', [filed.kind, filed.song.v, filed.song.name, filed.song.shift, filed.song.alt, filed.song.lines], ['song', V, 'Morning Train', -0.3, { v: 'aaaaaaaaaa1', title: 'K', shift: 2 }, p.lines]);
check('a file of LRC is words', (() => { const f = M.fromFile('\uFEFF[00:01.00] a\n[00:02.00] b'); return [f.kind, f.timed, f.lines]; })(), ['words', true, [{ t: 1, text: 'a' }, { t: 2, text: 'b' }]]);
check('a file of plain text is words with no times', (() => { const f = M.fromFile('a\nb\n'); return [f.kind, f.timed, f.lines.length]; })(), ['words', false, 2]);
check('files that are neither', ['', '{', '{"a":1}', '{"kvotKaraoke":2,"song":{"v":"x"}}', '{"lyricRows":[],"videoId":"nope"}'].map(M.fromFile), [null, null, null, null, null]);

// what the page's first version saved: the file kept in this tool's folder
const kept = fs.readFileSync(path.join(__dirname, '..', 'karaoke-editor-state-femman.json'), 'utf8');
const old = M.fromFile(kept);
const raw = JSON.parse(kept);
check('the first version’s saved state opens as a song', [old.kind, old.song.v, old.song.shift, old.song.lines.length, old.song.src.from], ['song', raw.videoId, raw.timeShift, raw.lyricRows.length, 'own']);
check('its rows of two lines are one line each', [old.song.lines[3].text, old.song.lines.some((l) => /\n/.test(l.text))], ['Är du som jag? / går till skolan varje dag?', false]);
check('its empty rows mark where the singing stops, and it can be sung', (() => { const r = M.compile(old.song.lines, {}); return [old.song.lines[0].text, r.length > 20, r.every((x) => x.kind === 'break' || x.text.length > 0)]; })(), ['', true, true]);

// ── a search's answers from Wikidata ───────────────────────────────────────
const claim = (value, rank) => ({ rank: rank || 'normal', mainsnak: { snaktype: 'value', datavalue: { value } } });
const ents = {
  Q1: { labels: { en: { value: 'Morning Train' } }, descriptions: { en: { value: '1976 single by The Larks' } },
    claims: { P1651: [claim('aaaaaaaaaa1'), claim('aaaaaaaaaa2', 'preferred'), claim('aaaaaaaaaa3', 'deprecated')], P175: [claim({ id: 'Q10' })],
      P577: [claim({ time: '+1977-01-01T00:00:00Z' }), claim({ time: '+1976-08-15T00:00:00Z' })] } },
  Q2: { labels: { mul: { value: 'Morning Train' } }, claims: { P1651: [claim('aaaaaaaaaa2')], P175: [claim({ id: 'Q11' })] } },
  Q3: { labels: { sv: { value: 'Sång till våren' } }, sitelinks: { svwiki: {}, enwiki: {}, dewiki: {} }, claims: { P1651: [claim('aaaaaaaaaa4')], P175: [claim({ id: 'Q12' }), claim({ id: 'Q13' })] } },
  Q8: { labels: { en: { value: 'Evening Bus' } }, sitelinks: { enwiki: {} }, claims: { P1651: [claim('aaaaaaaaaa8')], P175: [claim({ id: 'Q10' })] } },
  Q9: { labels: { en: { value: 'Night Tram' } }, sitelinks: { enwiki: {}, svwiki: {}, frwiki: {}, eswiki: {}, itwiki: {} }, claims: { P1651: [claim('aaaaaaaaaa9')], P175: [claim({ id: 'Q10' })] } },
  Q4: { labels: { en: { value: 'No video' } }, claims: { P175: [claim({ id: 'Q10' })] } },
  Q5: { labels: { en: { value: 'A bad id' } }, claims: { P1651: [claim('nope')] } },
  Q6: { missing: '' },
};
const hits = M.wikidataHits(['Q3', 'Q1', 'Q2', 'Q4', 'Q5', 'Q6', 'Q7'], ents);
check('Wikidata: an entry with a video is a hit; the same video once', hits.map((h) => [h.q, h.v]), [['Q3', 'aaaaaaaaaa4'], ['Q1', 'aaaaaaaaaa2']]);
check('Wikidata: the best known first, then as the search gave them', M.wikidataHits(['Q1', 'Q8', 'Q3', 'Q9', 'Q2'], ents).map((h) => [h.q, h.links]), [['Q9', 5], ['Q3', 3], ['Q8', 1], ['Q1', 0]]);
check('Wikidata: its name, performers, first year and what it is', [hits[1].name, hits[1].by, hits[1].year, hits[1].note, hits[0].name, hits[0].by, hits[0].year], ['Morning Train', ['Q10'], 1976, '1976 single by The Larks', 'Sång till våren', ['Q12', 'Q13'], 0]);
check('Wikidata: names by id', M.wikidataNames({ Q10: { labels: { en: { value: 'The Larks' } } }, Q12: { labels: { mul: { value: 'Trastarna' } } }, Q13: {} }), { Q10: 'The Larks', Q12: 'Trastarna' });
check('Wikidata: nothing gives nothing', [M.wikidataHits(null, null), M.wikidataHits(['Q1'], {}), M.wikidataNames(null)], [[], [], {}]);

// what is kept of the words' recording
check('a song keeps its words’ recording: which, how long, and whether somebody chose it',
  [M.song({ v: V, src: { from: 'lrclib', id: 22, track: 'Night Bus', artist: 'The Larks', dur: 120, chosen: true } }).src, M.song({ v: V, src: { from: 'lrclib', id: 21, track: 'Night Bus', artist: 'The Larks' } }).src,
    M.song({ v: V, src: { from: 'lrclib', id: 21, dur: 'long', chosen: 'yes' } }).src, M.fromFile(M.toFile(M.song({ v: V, src: { from: 'lrclib', id: 22, track: 'a', artist: 'b', dur: 120, chosen: true } }))).song.src],
  [{ from: 'lrclib', id: 22, track: 'Night Bus', artist: 'The Larks', dur: 120, chosen: true }, { from: 'lrclib', id: 21, track: 'Night Bus', artist: 'The Larks', dur: 0, chosen: false },
    { from: 'lrclib', id: 21, track: '', artist: '', dur: 0, chosen: false }, { from: 'lrclib', id: 22, track: 'a', artist: 'b', dur: 120, chosen: true }]);

console.log(`\n${checks - failures.length} of ${checks} checks passed`);
if (failures.length) {
  console.log('failed:\n  ' + failures.join('\n  '));
  process.exitCode = 1;
}
