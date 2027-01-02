#!/usr/bin/env node
/* What the karaoke page knows without a browser (karaoke/js/karaoke-model.js):
   links, titles, the lyrics database's answers, LRC and word files, how a
   line is sung, a song as it is kept and filed, all of them in one file, the
   evening's list, a music file (its id, what its tags and its name say of
   it, its song), and sound written as a WAV file.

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
// Names as they stand in the titles of music videos from Korea and Japan, and what must not be taken for them.
const abroad = { artist: 'Larks', track: 'Morning Train' };
check('“MV” and “M/V” say what the video is, in brackets or not', ["Larks - Morning Train MV", "Larks - Morning Train M/V", "Larks - Morning Train (MV)", "Larks - Morning Train [M/V]", "Larks - Morning Train Official MV", "[MV] Larks - Morning Train", "[MV] Larks _ Morning Train"].map((x) => first(x, 'A Label')), Array(7).fill(abroad));
check('a song’s name in single marks is its name', ["Larks 'Morning Train' MV", "Larks 'Morning Train' Official MV", "Larks \u2018Morning Train\u2019 M/V"].map((x) => first(x, 'A Label')), Array(3).fill(abroad));
check('an apostrophe is none of them', ["Larks - Don't Say 'No' Again", "The Larks - Rock 'n' Roll Train", "The Birds' Nest - Singin' and Swingin' Along"].map((x) => first(x, 'A Label')),
  [{ artist: 'Larks', track: "Don't Say 'No' Again" }, { artist: 'The Larks', track: "Rock 'n' Roll Train" }, { artist: "The Birds' Nest", track: "Singin' and Swingin' Along" }]);
check('a performer named twice, in Latin letters and in others, is asked for by the first', ['Larks (\uc885\ub2ec\uc0c8) - Morning Train', "Larks \uc885\ub2ec\uc0c8 'Morning Train' MV", 'Larks - Morning Train (\uc544\uce68 \uae30\ucc28)'].map((x) => first(x, 'A Label')), Array(3).fill(abroad));
check('one named only in other letters keeps them, and so does a bracket that says more', [first('\u0416\u0430\u0432\u043e\u0440\u043e\u043d\u043e\u043a - \u0423\u0442\u0440\u043e', 'x'), first('Larks (and the Wrens) - Morning Train', 'x')],
  [{ artist: '\u0416\u0430\u0432\u043e\u0440\u043e\u043d\u043e\u043a', track: '\u0423\u0442\u0440\u043e' }, { artist: 'Larks (and the Wrens)', track: 'Morning Train' }]);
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
check('and one that names half of it is not: another song by the same neither is good nor fits', (({ good, fits }) => [good, fits])(M.rank(answers, { track: 'The Larks Morning Train', artist: '', dur: 200 }).find((r) => r.id === 4)), [false, false]);
// with no performer to go by: what an answer has to be, to be taken for the song
const blindly = (track, list) => M.rank(list || answers, { track, artist: '', dur: 0 }).filter((r) => r.fits).map((r) => r.id).sort();
const others = [
  { id: 31, trackName: 'Train to the Sea', artistName: 'The Gulls', duration: 100, syncedLyrics: LRC },
  { id: 32, trackName: 'Train', artistName: 'The Gulls', duration: 100, syncedLyrics: LRC },
  { id: 33, trackName: 'Train', artistName: 'Spoken', duration: 100, syncedLyrics: LRC },
  { id: 34, trackName: 'Spoken Train (Live)', artistName: 'The Gulls', duration: 100, syncedLyrics: LRC },
  { id: 35, trackName: 'The Spoken Train Song Book', artistName: 'The Gulls', duration: 100, syncedLyrics: LRC },
];
check('a name that shares a word with a song’s is not that song’s, be the song’s name one word or four; it is the song whose name it is, in brackets or not, and the one whose performer is its other word',
  blindly('Spoken Train', others), [33, 34]);
check('a name of four words, three of them the song’s and its performer’s: the song (three quarters will do); two of them: not', [blindly('Larks Morning Train remaster'), blindly('Morning Train old tape')], [[1, 2, 3, 6], []]);
check('a video called by more words than the song’s: the song whose performer and name are both there whole, and nobody else’s',
  [blindly('The Larks Morning Train live at the harbour tonight'), blindly('Wrens Morning Train live tonight')], [[1, 2, 3, 6], [5]]);
check('and those of them with timed words are good answers', M.rank(answers, { track: 'The Larks Morning Train live at the harbour tonight', artist: '' }).filter((r) => r.good).map((r) => r.id).sort(), [1, 2, 6]);
check('but not where they are less than half of what it is called', blindly('The Larks Morning Train live at the harbour tonight for the very last time'), []);
check('a performer’s name is none of their songs', blindly('The Larks'), []);
check('an answer says whether it was judged with no performer to go by, and keeps saying so when fitted to a length',
  [M.rank(answers, { track: 'The Larks Morning Train', artist: '' }).every((r) => r.blind === true), M.fit(M.rank(answers, { track: 'The Larks Morning Train', artist: '' }), 200).every((r) => r.blind === true),
    M.rank(answers, { track: 'Morning Train', artist: 'The Larks' }).every((r) => r.blind === false)], [true, true, true]);
// names alike by whole words
const alike = (track, artist, name, by) => (({ good, fits }) => [good, fits])(M.rank([{ id: 41, trackName: name, artistName: by, duration: 0, syncedLyrics: LRC }], { track, artist })[0]);
check('one name in another counts by whole words: “Rain” is not in “Train”, nor “The Lark” in “The Larks”; “Morning Train” is in “Morning Train Live”',
  [alike('Train', 'The Larks', 'Rain', 'The Larks'), alike('Morning Train', 'The Larks', 'Morning Train', 'The Lark'), alike('Morning Train', 'The Larks', 'Morning Train Live', 'The Larks')],
  [[false, false], [false, true], [true, true]]);
check('accents and capitals do not matter', M.rank([{ id: 9, trackName: 'SÅNG TILL VÅREN', artistName: 'Trastarna', duration: 0, syncedLyrics: LRC }], { track: 'Sang till varen', artist: 'trastarna' })[0].good, true);
check('no answers, no ranking', [M.rank([], {}), M.rank(null, {}), M.rank([{ id: 1 }], {})], [[], [], []]);

// ── a name said once ───────────────────────────────────────────────────────
const once = (names) => names.map((n) => M.songName(n));
check('a bracket that only says the song’s name again goes, round or square, whatever its capitals, marks and spaces',
  once(['Morning Train (Morning Train)', 'Morning Train [Morning Train!]', 'Morning Train! (morning train)', 'Morning  Train  ("Morning Train")', 'Morning Train(Morning Train)', '(Morning Train) Morning Train', 'Tåg & båt (Tag and Båt)']),
  ['Morning Train', 'Morning Train', 'Morning Train!', 'Morning Train', 'Morning Train', 'Morning Train', 'Tåg & båt']);
check('and so does one that says besides only that the song is from a film, a show or a record called like it, or the year',
  once(['Morning Train (From “Morning Train”)', 'Morning Train [from the Film "Morning Train"]', 'Morning Train (From the Original Motion Picture Soundtrack Morning Train)', 'Morning Train (from “Morning Train” the Musical)', 'Morning Train (OST Morning Train)',
    'Morning Train (Morning Train the Movie)', 'Morning Train (aus dem Film "Morning Train")', 'Morning Train [Morning Train, 1976]', 'Morning Train-(1976-Morning Train)']), Array(9).fill('Morning Train'));
check('in Swedish too', once(['Morgontåg (från filmen Morgontåg)', 'Morgontåg (ur ”Morgontåg”)']), ['Morgontåg', 'Morgontåg']);
const says = ['Morning Train (Live)', 'Morning Train (Morning Train Live)', 'Morning Train (From “Evening Bus”)', 'Morning Train (1976)', 'Morning Train (From the Film)', 'Morning Train (Morning)', 'Morning Train (Morning Trains)', '(I Can’t Find) My Hat', 'My Hat (I Can’t Find My Hat)', 'Train (Train to the Sea)', 'Morning Train - The Larks'];
check('one that says more, or something else, stays; and so does all that is in no bracket', once(says), says);
check('of several brackets only that one goes, and a dash before it with it', once(['Morning Train (Live) (Morning Train)', 'Morning Train [Morning Train] (Live)', 'Morning Train (Morning Train)(Live)', 'Morning Train (Live) - (From Morning Train)']), Array(4).fill('Morning Train (Live)'));
check('a name that is a year, or a word that tells of a film, is a name like any other', once(['1976 (1976)', 'The Movie (The Movie)', 'From (From)', '1976 (1976 Live)']), ['1976', 'The Movie', 'From', '1976 (1976 Live)']);
check('a name all in brackets, of signs alone, or half a bracket, is as it was; no name is none', once(['(Morning Train)', '!!! (!!!)', 'Morning Train (Morning Train', '((', '', null, undefined]), ['(Morning Train)', '!!! (!!!)', 'Morning Train (Morning Train', '((', '', '', '']);
const twice = [{ id: 51, trackName: 'Morning Train (Morning Train)' }, { id: 52, trackName: 'Morning Train' }, { id: 53, trackName: 'Morning Train (From “Morning Train”)' }].map((r) => Object.assign({ artistName: 'The Larks', albumName: 'Songs from Films', duration: 200, syncedLyrics: LRC }, r));
check('the database’s answers are called by their names said once, in the order that they had', M.rank(twice, { track: 'Morning Train', artist: 'The Larks', dur: 200 }).map((r) => [r.id, r.track, r.good]), [[51, 'Morning Train', true], [52, 'Morning Train', true], [53, 'Morning Train', true]]);
const keptAs = (name, track, from) => (({ name: n, src }) => [n, src.track])(M.song({ v: V, name, src: { from: from || 'lrclib', id: 51, track } }));
check('a song kept by a name said twice is called by it once, by the words it has or by others chosen since', [keptAs('Morning Train (Morning Train)', 'Morning Train (Morning Train)'), keptAs('Morning Train [From Morning Train]', 'MORNING TRAIN')], [['Morning Train', 'Morning Train'], ['Morning Train', 'MORNING TRAIN']]);
check('but a name that somebody has typed is as it was typed', [keptAs('Train (Train)', 'Morning Train'), keptAs('Morning Train (Morning Train)', '', 'own'), M.song({ v: V, name: 'Train (Train)' }).name], [['Train (Train)', 'Morning Train'], ['Morning Train (Morning Train)', ''], 'Train (Train)']);

// ── answers with a time for each word ──────────────────────────────────────
const byWords = (o) => Object.assign({ trackName: 'Morning Train', artistName: 'The Larks', duration: 60, plainLyrics: 'Up at five', syncedLyrics: '[00:10.00] Up at five', hasWordSync: true,
  lyricsfile: "version: '1.0'\nlines:\n- text: 'Up at five'\n  start_ms: 10000\n  end_ms: 11800\n  words:\n  - text: 'Up '\n    start_ms: 10000\n  - text: 'at '\n    start_ms: 10600\n  - text: five\n    start_ms: 11000\n" }, o);
const byLines = (o) => byWords(Object.assign({ hasWordSync: false, lyricsfile: null }, o));
const larks = { track: 'Morning Train', artist: 'The Larks', dur: 60 };
const ids = (list, want) => M.rank(list, want || larks).map((r) => r.id);
check('of two as likely, the one with a time for each word goes first, whichever the database gave first', [ids([byLines({ id: 1 }), byWords({ id: 2 })]), ids([byWords({ id: 2 }), byLines({ id: 1 })])], [[2, 1], [2, 1]]);
check('but not before one whose length is nearer the video’s, or whose name is the song’s', [ids([byWords({ id: 2, duration: 64 }), byLines({ id: 1 })]), ids([byWords({ id: 2, trackName: 'Morning Train Again' }), byLines({ id: 1 })])], [[1, 2], [1, 2]]);
check('an answer says that it has them; one that says so with no such file in it does not', M.rank([byWords({ id: 1 }), byWords({ id: 2, lyricsfile: null }), byWords({ id: 3, lyricsfile: "version: '1.0'\nlines: []\n" }), byWords({ id: 4, hasWordSync: false })], larks).map((r) => [r.id, r.byWord, !!r.file]).sort((a, b) => a[0] - b[0]),
  [[1, true, true], [2, false, false], [3, false, false], [4, false, false]]);
check('with the file alone, and no lines timed beside it, it is timed all the same', M.rank([byWords({ id: 1, syncedLyrics: null })], larks).map((r) => [r.timed, r.good, r.byWord]), [[true, true, true]]);
check('its lines are the file’s, word by word', M.answerLines(M.rank([byWords({ id: 1 })], larks)[0]), { lines: [{ t: 10, text: 'Up at five', w: [0, 0.6, 1], e: 1.8 }], timed: true, byWord: true });
check('where the file cannot be read, or has no word’s time after all, its lines are the timed ones beside it', ["version: '2.0'\nlines:\n- words:\n", "version: '1.0'\nlines:\n- text: 'Up at five'\n  start_ms: 9000\n  words:\n  - text: 'Down'\n    start_ms: 9000\n"].map((lyricsfile) => M.answerLines(M.rank([byWords({ id: 1, lyricsfile })], larks)[0])),
  Array(2).fill({ byWord: false, lines: [{ t: 10, text: 'Up at five' }], meta: {}, timed: true }));
check('an answer without such a file: its timed lines, or plain ones', [M.answerLines(M.rank([byLines({ id: 1 })], larks)[0]).lines, M.answerLines(M.rank([byLines({ id: 1, syncedLyrics: null })], larks)[0]), M.answerLines(null).lines],
  [[{ t: 10, text: 'Up at five' }], { byWord: false, lines: [{ t: null, text: 'Up at five' }], meta: {}, timed: false }, []]);
check('ranked again with the video’s length, they keep what they have', M.fit(M.rank([byWords({ id: 1 }), byLines({ id: 2, duration: 90 })], { track: 'Morning Train', artist: 'The Larks', dur: 0 }), 90).map((r) => [r.id, r.byWord, !!r.file]), [[2, false, false], [1, true, true]]);

// ── LRC ────────────────────────────────────────────────────────────────────
const p = M.parseLrc('[ti: Morning Train]\n[ar:The Larks]\n[length: 3:20]\n\n[00:17.37] Up at five\n[00:21.5]Out the door\n[00:25:10]   Down   the  street \n[00:30.00]\n[01:02.003] Again\n');
check('LRC: the lines with their times', p.lines, [{ t: 17.37, text: 'Up at five' }, { t: 21.5, text: 'Out the door' }, { t: 25.1, text: 'Down the street' }, { t: 30, text: '' }, { t: 62, text: 'Again' }]);
check('LRC: what it says of the song', [p.meta.ti, p.meta.ar, p.meta.length, p.timed], ['Morning Train', 'The Larks', '3:20', true]);
check('LRC: a line of two times is two lines, in order of time', M.parseLrc('[00:40.00][00:10.00] Chorus\n[00:20.00] Verse').lines, [{ t: 10, text: 'Chorus' }, { t: 20, text: 'Verse' }, { t: 40, text: 'Chorus' }]);
check('LRC: times inside a line are its words’ own, counted from the line’s start', M.parseLrc('[00:10.00] <00:10.00> Up <00:10.60> at <00:11.00> five').lines, [{ t: 10, text: 'Up at five', w: [0, 0.6, 1] }]);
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
check('the rows: the timed lines with words, a long silence as a break, before the first line as well', rows.map((r) => r.kind + ':' + r.i), ['break:-1', 'line:0', 'line:1', 'line:2', 'line:3', 'break:-1', 'line:5', 'line:6']);
check('the break before the song is from its start to three seconds before the first line', [rows[0].t0, rows[0].t1], [0, 7]);
check('a song whose first line comes sooner than nine seconds has no such break', [8.9, 9].map((t) => M.compile([{ t, text: 'One' }], {})[0].kind), ['line', 'break']);
check('a line sung up to the next ends a little before it', rows[1].t1 < 13 && rows[1].t1 > 12.5, true);
check('a line before a silence is not sung through the silence', rows[4].t1 < 23 && rows[4].t1 > 20, true);
check('the last line ends by its own length, not the video’s', rows[7].t1 < 47, true);
check('the first line and the one after the silence are counted in, the others not', rows.filter((r) => r.kind === 'line').map((r) => r.count), [true, false, false, false, true, false]);
check('the break is from after the singing to three seconds before the next line', [near(rows[5].t0, rows[4].t1 + 1), rows[5].t1], [true, 37]);
check('the rows are in order of time and none begins before the one before it ends', rows.every((r, i) => r.t1 > r.t0 && (!i || r.t0 >= rows[i - 1].t1 - 1e-9)), true);

const at = (t) => M.at(rows, t);
check('before the song: the wait, and how long it is to the first line', [at(0).focus, at(0).state, at(0).count, at(0).left, at(4).left], [0, 'break', 0, 10, 6]);
check('three seconds before it the first line, counted in', [at(6.99).focus, at(7).focus, at(7).state, at(7).left], [0, 1, 'up', 3]);
check('before a first line that comes soon: that line, not yet counted', (() => { const a = M.at(M.compile([{ t: 8, text: 'One two' }], {}), 1); return [a.focus, a.state, a.count, a.left]; })(), [0, 'up', 0, 7]);
check('counted in: 3, 2, 1', [7.2, 8.2, 9.2, 9.99].map((t) => at(t).count), [3, 2, 1, 1]);
check('as it begins: sung from its first word', [at(10).state, at(10).word, at(10).frac], ['now', 0, 0]);
const mid = at(11.4);
check('in the middle: some of it sung, a word under way', [mid.focus, mid.state, mid.frac > 0.3 && mid.frac < 0.7, mid.word > 0 && mid.word < 6, mid.wfrac >= 0 && mid.wfrac <= 1], [1, 'now', true, true, true]);
check('the words are sung in order, never back', (() => { let last = -1, ok = true; for (let t = 10; t < rows[1].t1; t += 0.05) { const a = at(t); const pos = a.word + a.wfrac; if (pos < last - 1e-9) ok = false; last = pos; } return ok; })(), true);
check('a line sung to its end stays until the next is near', [at(rows[1].t1 + 0.02).focus, at(rows[1].t1 + 0.02).state], [1, 'done']);
check('the next line takes over a moment before it begins, and is sung from when it does', [at(12.99).focus, at(12.99).state, at(13).focus, at(13).state], [2, 'up', 2, 'now']);
check('after the verse the last line stays, sung', [at(rows[4].t1 + 0.2).focus, at(rows[4].t1 + 0.2).state], [4, 'done']);
check('then the break', [at(30).focus, at(30).state, at(30).frac > 0 && at(30).frac < 1, at(30).left], [5, 'break', true, 10]);
check('three seconds before the next verse its first line, counted in', [at(37.01).focus, at(37.01).state, at(37.01).count, at(39.5).count], [6, 'up', 3, 1]);
check('after the last line: it stays, sung', [at(59).focus, at(59).state], [7, 'done']);
check('a short silence: the next line is shown before it begins, but not counted', (() => {
  const r = M.compile([{ t: 8, text: 'One two three' }, { t: 14, text: 'Four five six' }], {});
  const free = r[1].t0 - r[0].t1;
  return [r.length, r[1].count, M.at(r, r[0].t1 + 0.1).focus, M.at(r, 14 - Math.min(3, free * 0.6) + 0.01).focus, M.at(r, 13.9).state, M.at(r, 13.9).count];
})(), [2, false, 0, 1, 'up', 0]);
check('no rows: nothing to look at', [M.at([], 5).focus, M.at(null, 5).state, M.compile([], {}), M.compile(null, {})], [-1, 'none', [], []]);
check('lines given out of order are sung in order of time', M.compile([{ t: 20, text: 'b' }, { t: 5, text: 'a' }], {}).filter((r) => r.kind === 'line').map((r) => r.text), ['a', 'b']);
check('every time moved: later', M.compile(verse, { shift: 1.5 })[1].t0, 11.5);
check('and sooner, never before the start', M.compile([{ t: 1, text: 'a' }, { t: 5, text: 'b' }], { shift: -2 }).map((r) => r.t0), [0, 3]);
check('a song timed tightly keeps its own pace for a line before a silence', (() => {
  const fast = [0, 1, 2, 3].map((k) => ({ t: 5 + k, text: 'one two three four five' })).concat([{ t: 30, text: 'x' }]);
  const r = M.compile(fast, {});
  return r[3].t1 - r[3].t0 < 2;
})(), true);

// ── words with times of their own ──────────────────────────────────────────
const lrcw = (s) => M.parseLrc(s).lines;
check('LRC: a time at a line’s end is when its last word has been sung', lrcw('[00:10.00] <00:10.00> Up <00:10.60> at <00:11.00> five <00:11.80>'), [{ t: 10, text: 'Up at five', w: [0, 0.6, 1], e: 1.8 }]);
check('LRC: a first word that comes after its line’s time is when the line begins', lrcw('[00:10.00] <00:10.40> Up <00:11.00> at'), [{ t: 10.4, text: 'Up at', w: [0, 0.6] }]);
check('LRC: words before the first time begin with the line', lrcw('[00:10.00] Up <00:10.60> at five'), [{ t: 10, text: 'Up at five', w: [0, 0.6, 0.6] }]);
check('LRC: a line sung twice has its words’ times both times', lrcw('[00:10.00][00:40.00] <00:10.00> Up <00:10.60> at <00:11.50>'), [{ t: 10, text: 'Up at', w: [0, 0.6], e: 1.5 }, { t: 40, text: 'Up at', w: [0, 0.6], e: 1.5 }]);
check('LRC: words’ times out of order are no times', lrcw('[00:10.00] <00:11.00> Up <00:10.60> at'), [{ t: 10, text: 'Up at' }]);
check('LRC: [offset] moves a line, and its words with it', lrcw('[offset:+500]\n[00:10.00] <00:10.00> Up <00:10.60> at'), [{ t: 9.5, text: 'Up at', w: [0, 0.6] }]);
const sungBy = { lines: [{ t: 10, text: 'Up at five', w: [0, 0.6, 1], e: 1.8 }, { t: 13, text: 'Out the door' }, { t: 15, text: '' }] };
check('written as LRC: the lines’ times alone, as every player reads them', M.toLrc(sungBy), '[00:10.00] Up at five\n[00:13.00] Out the door\n[00:15.00]\n');
check('and asked for, the words’ own as well', M.toLrc(sungBy, true), '[00:10.00] <00:10.00> Up <00:10.60> at <00:11.00> five <00:11.80>\n[00:13.00] Out the door\n[00:15.00]\n');
check('which read back are the same lines', M.parseLrc(M.toLrc(sungBy, true)).lines, sungBy.lines);

const wfile = (lines, more) => "version: '1.0'\nmetadata:\n  title: 'Morning Train'\n  artist: The Larks\n  duration_ms: 60000\n  instrumental: false\nlines:\n" + lines + (more === undefined ? 'plain: |-\n  Up at five\n\n  Don\'t: stop #now\n' : more);
const two5 = "- text: 'Up at five'\n  start_ms: 10000\n  end_ms: 11800\n  words:\n  - text: 'Up '\n    start_ms: 10000\n  - text: 'at '\n    start_ms: 10600\n  - text: five\n    start_ms: 11000\n- text: Out the door\n  start_ms: 13000\n  end_ms: 15000\n";
check('a word file: its lines, with their words’ times and when the last word has been sung', M.wordFile(wfile(two5)), { lines: [{ t: 10, text: 'Up at five', w: [0, 0.6, 1], e: 1.8 }, { t: 13, text: 'Out the door' }], timed: true, byWord: true });
check('its lists may stand further in than their names, as its makers write them', M.wordFile(wfile(two5.replace(/^/gm, '  ').replace(/^ {4}(- text|  start)/gm, (all, x) => '      ' + x).replace(/ +$/, ''))).lines[0], { t: 10, text: 'Up at five', w: [0, 0.6, 1], e: 1.8 });
check('a line’s end is taken only where its words have times: elsewhere it is but where the next line begins', M.wordFile(wfile("- text: a\n  start_ms: 1000\n  end_ms: 9000\n")), { lines: [{ t: 1, text: 'a' }], timed: true, byWord: false });
check('pieces less than a word: a word begins with its first', M.wordFile(wfile("- text: 'La-la  day'\n  start_ms: 1000\n  words:\n  - text: 'La'\n    start_ms: 1000\n  - text: '-la '\n    start_ms: 1300\n  - text: 'day'\n    start_ms: 1900\n")).lines, [{ t: 1, text: 'La-la day', w: [0, 0.9] }]);
check('pieces that do not make up the line, and pieces out of order: a line with its own time only', [
  "- text: 'Up at'\n  start_ms: 1000\n  words:\n  - text: 'Up'\n    start_ms: 1000\n",
  "- text: 'Up at'\n  start_ms: 1000\n  words:\n  - text: 'Up '\n    start_ms: 1900\n  - text: 'at'\n    start_ms: 1000\n",
  "- text: 'Up at'\n  start_ms: 1000\n  words:\n  - text: 'Up '\n    start_ms: 1000\n  - text: 'at'\n",
].map((x) => M.wordFile(wfile(x)).lines), [[{ t: 1, text: 'Up at' }], [{ t: 1, text: 'Up at' }], [{ t: 1, text: 'Up at' }]]);
check('a first word with no time, and lines with none or with one that is no number: the line has its own time, and those lines are left out', M.wordFile(wfile(
  "- text: 'Up at'\n  start_ms: 1000\n  words:\n  - text: 'Up '\n  - text: 'at'\n    start_ms: 1300\n" + ['', 'soon', '-5', '2e3', "''"].map((x) => '- text: no\n' + (x ? '  start_ms: ' + x + '\n' : '')).join(''))).lines, [{ t: 1, text: 'Up at' }]);
check('an end before its last word begins is none', M.wordFile(wfile(two5.replace('11800', '10900'))).lines[0], { t: 10, text: 'Up at five', w: [0, 0.6, 1] });
check('words’ times in a file of LRC may begin a little before the line’s own, which is then the first word’s', M.parseLrc('[00:12.00] <00:11.90> Up <00:12.50> at\n').lines, [{ t: 11.9, text: 'Up at', w: [0, 0.6] }]);
check('two voices at once: the lines in order of when they begin', M.wordFile(wfile("- text: b\n  start_ms: 5000\n  end_ms: 9000\n- text: a\n  start_ms: 3000\n  end_ms: 8000\n")).lines.map((l) => l.text), ['a', 'b']);
check('no word file: another version, an instrumental, no lines, and what is no file of the kind', [
  wfile(two5).replace("'1.0'", "'1.1'"), wfile(two5).replace('instrumental: false', 'instrumental: true'), wfile('').replace('lines:\n', 'lines: []\n'), '', null, 'hello', '- a\n- b\n', '{"version":"1.0"}', '[00:10.00] Up',
].map((x) => M.wordFile(x)), [null, null, null, null, null, null, null, null, null]);

const yes = (s) => { try { return JSON.parse(JSON.stringify(M.yaml(s))); } catch (e) { return 'refused'; } };
check('YAML: texts plain, between quotes and as blocks', yes("a: Rock 'n' roll\nb: 'Don''t: stop # now'\nc: \"\\u00e5 \\\"x\\\"\\ty\"\nd: |\n  one\n\n    two\ne: >-\n  one\n  two\n\n  three\nf: 12 # twelve\ng: ~\nh:\ni: []\nj: {}\n"),
  { a: "Rock 'n' roll", b: "Don't: stop # now", c: 'å "x"\ty', d: 'one\n\n  two', e: 'one two\nthree', f: '12', g: '', h: '', i: [], j: {} });
check('YAML: a block that says how far in it stands, and the empty lines after one, which are no part of it', yes('a: |2\n    two further in\n  not\n\n\nb: >1-\n  one\n two\n\n'), { a: '  two further in\nnot', b: ' one two' });
check('YAML: lists in lists and objects, with blank lines and remarks between', yes('---\n# a remark\na:\n- b: 1\n  c:\n  - 2\n  - 3\n\n- b: 4\nd:\n    e: 5\n'), { a: [{ b: '1', c: ['2', '3'] }, { b: '4' }], d: { e: '5' } });
check('YAML: Windows’ line ends', yes('a: 1\r\nb:\r\n- c\r\n'), { a: '1', b: ['c'] });
check('YAML: refused whole: a name twice, an anchor, an alias, a tag, a list on one line, a text of quotes that does not end, words after it, a colon in a plain text, a tab, a line too far in, one too far out, depth no song has, an escape there is not, a name further out than the first', [
  'a: 1\na: 2\n', 'a: &x 1\n', 'a: *x\n', 'a: !!binary x\n', 'a: [1, 2]\n', "a: 'x\n  y'\n", "a: 'x' y\n", 'a: b: c\n', 'a:\n\t- b\n', 'a: 1\n  b: 2\n', 'a:\n    b: 1\n  c: 2\n', 'a:\n b:\n  c:\n   d:\n    e:\n     f:\n      g:\n       h: 1\n',
  'a: "\\q"\n', '  a: 1\nb: 2\n',
].map(yes), Array(14).fill('refused'));
check('YAML: nor is a file of two million characters read', yes('a: ' + 'x'.repeat(2e6)), 'refused');
check('YAML: names that an object has already are names like any other', (() => { const o = M.yaml('constructor: 1\n__proto__: 2\n'); return [o.constructor, Object.keys(o), ({}).x === undefined]; })(), ['1', ['constructor', '__proto__'], true]);

const own = [{ t: 10, text: 'Up at five', w: [0, 0.6, 1.4], e: 2 }, { t: 14, text: 'Out the door' }];
const ownRows = M.compile(own, {}).filter((r) => r.kind === 'line');
const when = (r) => r.words.map((w) => [Math.round((r.t0 + w.a * (r.t1 - r.t0)) * 100) / 100, Math.round((r.t0 + w.e * (r.t1 - r.t0)) * 100) / 100]);
check('a line with its words’ times is sung by them: each word from its time to the next one’s, the last to the line’s end', [when(ownRows[0]), ownRows[0].t1], [[[10, 10.6], [10.6, 11.4], [11.4, 12]], 12]);
check('and what is sung at a moment goes by them', [10.59, 10.61, 11.39, 11.41].map((t) => M.at(M.compile(own, {}), t).word), [0, 1, 1, 2]);
check('a word with a long pause after it is not drawn out through the pause', when(M.compile([{ t: 1, text: 'Hey you there', w: [0, 5, 5.5], e: 6 }], {})[0])[0], [1, 2.5]);
check('with no end, the last word lasts as long as such a word does in the song', (() => { const r = M.compile([{ t: 1, text: 'Up at five', w: [0, 0.6, 1.4] }], {})[0]; return near(r.t1, 2.4 + 2 * 0.36 * 1.25); })(), true);
check('and how long that is goes by the lines whose end is known, not by the silence after them', M.compile([0, 10, 20].map((t) => ({ t, text: 'la la la la', e: 2 })).concat([{ t: 30, text: 'la la la la' }]), {}).filter((r) => r.kind === 'line').pop().t1, 30 + 4 * 0.5 * 1.25);
check('an end that says the last word takes no time gives it a moment', M.compile([{ t: 1, text: 'Up at', w: [0, 0.6], e: 0.6 }], {})[0].t1, 1.8);
check('the next line takes over where the line’s end is after it begins (two voices)', (() => { const r = M.compile([{ t: 1, text: 'Up at', w: [0, 0.6], e: 4 }, { t: 3, text: 'and on' }], {}); return [r[0].t1, r[1].t0]; })(), [3, 3]);
check('words’ times that do not fit before the next line are let go', (() => { const r = M.compile([{ t: 1, text: 'Up at five', w: [0, 0.6, 2.4], e: 3 }, { t: 3, text: 'and on' }], {}); return JSON.stringify(r[0].words) === JSON.stringify(M.wordsOf('Up at five')); })(), true);
check('a line changed to as many words keeps their times; to more or fewer, the line’s end alone', [['Up at nine', 3], ['Up nine', 2], ['Up at half past nine', 5]].map(([text, n]) => {
  const l = Object.assign({}, own[0], { text }), r = M.compile([l, own[1]], {}).filter((x) => x.kind === 'line')[0];
  return [r.words.length === n, r.t1, M.linesOf([l])[0].w || null, M.linesOf([l])[0].e];
}), [[true, 12, [0, 0.6, 1.4], 2], [true, 12, null, 2], [true, 12, null, 2]]);
check('all times moved, the words’ go along', when(M.compile(own, { shift: 1.5 }).filter((r) => r.kind === 'line')[0])[1], [12.1, 12.9]);
check('lines kept: words’ times of the right number, in order and within reason, or none', [
  { t: 1, text: 'a b', w: [0, 0.456], e: 1.239 }, { t: 1, text: 'a b', w: [0] }, { t: 1, text: 'a b', w: [0.5, 0.2], e: 1 }, { t: 1, text: 'a b', w: ['0', 1] }, { t: 1, text: 'a b', w: [0, 9999] }, { t: 1, text: 'a b', w: 'x', e: 'y' },
  { t: 1, text: 'a b', w: [0, 0.5], e: 0.2 }, { t: null, text: 'a b', w: [0, 0.5], e: 1 }, { t: 1, text: '', e: 2 }, { t: 1, text: 'a b', e: 601 }, { t: 1, text: 'a b', e: 600 },
].map((l) => M.linesOf([l])[0]), [{ t: 1, text: 'a b', w: [0, 0.46], e: 1.24 }, { t: 1, text: 'a b' }, { t: 1, text: 'a b', e: 1 }, { t: 1, text: 'a b' }, { t: 1, text: 'a b' }, { t: 1, text: 'a b' },
  { t: 1, text: 'a b', w: [0, 0.5] }, { t: null, text: 'a b' }, { t: 1, text: '' }, { t: 1, text: 'a b' }, { t: 1, text: 'a b', e: 600 }]);
check('a song with its words’ times, filed and opened again, has them', M.fromFile(M.toFile(M.song({ v: V, lines: own }))).song.lines, own);
check('whether any line has its words’ times', [M.byWord(own), M.byWord([own[1]]), M.byWord([Object.assign({}, own[0], { text: 'Up five' })]), M.byWord(null)], [true, false, false, false]);

check('where there is singing: lines with little between them are one stretch', M.stretches(rows, 3), [{ t0: 10, t1: rows[4].t1 }, { t0: 40, t1: rows[7].t1 }]);
check('no rows, no stretches', [M.stretches([], 3), M.stretches(null, 3)], [[], []]);
{
  // three lines and a silence: 0-3, 3.2-6, 6-9 (the second is held until the third begins), and 20-23, the song 23.1 s or 60
  const line = (t0, t1) => ({ kind: 'line', t0, t1 }), some = [line(0, 3), line(3.2, 6), line(6, 9), { kind: 'break', t0: 10, t1: 17 }, line(20, 23)];
  const to = (i, dur) => Math.round(M.repeatEnd(some, i, dur) * 100) / 100;
  check('lines sung over and over are played until a moment after the last word of the last of them, but not into the next line: not when it begins sooner than that, nor when it begins as that word ends',
    [to(2, 60), to(0, 60), to(1, 60)], [9.4, 3.15, 6]);
  check('and never to the song’s very end, as far as that is known', [to(4, 60), to(4, 23.1), to(4, 0), to(4, NaN), to(2, 23.1)], [23.4, 22.7, 23.4, 23.4, 9.4]);
  check('a line that begins when the song is over, or as it ends, is not repeated, and neither is a silence; where the length is not known every line may be',
    [some.map((r, i) => M.canRepeat(some, i, 60)), some.map((r, i) => M.canRepeat(some, i, 15)), [20.4, 20.6].map((dur) => M.canRepeat(some, 4, dur)), [0, NaN].map((dur) => M.canRepeat(some, 4, dur)), M.canRepeat(some, 5, 60), M.canRepeat(some, -1, 60)],
    [[true, true, true, false, true], [true, true, true, false, false], [false, true], [true, true], false, false]);
}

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
check('a value in a file that neither text nor number can be made of makes it no song, and is no fault of the page’s', [{ v: V, name: { toString: 1 } }, { v: { toString: 1 } }, { v: V, shift: { valueOf: 1, toString: 1 } }, { v: V, lines: [{ t: 1, text: { toString: 1 } }] }]
  .map((x) => [M.song(x), M.fromFile(JSON.stringify({ kvotKaraoke: 2, song: x }))]), Array(4).fill([null, null]));

// ── all the songs in one file ──────────────────────────────────────────────
{
  const F = 'file-0123456789abcdef';
  const words = [{ t: 1, text: 'Up at five', w: [0, 0.6, 1.4], e: 2 }, { t: 5, text: 'Out the door' }];
  const mine = [
    M.song({ v: V, title: 'The Larks - Morning Train', by: 'The Larks', name: 'Morning Train', artist: 'The Larks', dur: 60, shift: 0.4, tempo: 85, lines: words, orig: words, src: { from: 'lrclib', id: 11, dur: 60, by: 'word' }, alt: { v: 'vKARAOKE001', shift: 2 }, useAlt: true, at: 1700000000000 }),
    M.song({ v: F, name: 'Lamplight', lines: [{ t: 2, text: 'Mine' }], orig: words, file: { name: 'Lamplight.mp3', size: 99 }, voice: 'split', model: 'demucs', singer: 20, key: -2, at: 5 }),
    M.song({ v: 'vEMPTY00001' }),
  ];
  const text = M.toBook(mine), back = M.fromFile(text);
  check('all the songs of a list in one file come back as they were, each with everything the page keeps of it', [back.kind, JSON.stringify(back.songs) === JSON.stringify(mine)], ['songs', true]);
  check('words that are as they came are written once', [text.split('Up at five').length - 1, text.split('Out the door').length - 1, JSON.parse(text).songs.map((s) => (Array.isArray(s.orig) ? 'their own' : s.orig))], [2, 2, ['lines', 'their own', null]]);
  check('a song that is in the file twice is taken once, the first time; what is no song is left out', M.fromFile(JSON.stringify({ kvotKaraoke: 2, songs: [{ v: V, name: 'one' }, null, 7, { v: 'short' }, { v: V, name: 'two' }, { v: 'vEMPTY00001', name: { toString: 1 } }] })).songs.map((s) => s.name), ['one']);
  check('a file of none is no file of songs', [M.fromFile('{"kvotKaraoke":2,"songs":[]}'), M.fromFile('{"kvotKaraoke":2,"songs":"x"}'), M.fromFile('{"songs":[{"v":"' + V + '"}]}'), M.fromFile(M.toBook([]))], [null, null, null, null]);
  check('and a file of one song is one song, as before', M.fromFile(M.toFile(mine[0])).kind, 'song');
}

// ── a song picked out of the list ──────────────────────────────────────────
{
  const list = [{ v: 'a', name: 'Morning Train', artist: 'The Larks' }, { v: 'b', name: 'Åsas låt', artist: 'Lärkorna' }, { v: 'c', title: 'Lamplight (Official Video)', by: 'TheLarksVEVO' }, { v: 'file-1', name: 'Hum', file: { name: 'Demo take 7.wav' } }];
  const has = (q) => M.sift(list, q).map((s) => s.v);
  check('the songs that a word is in: in the name, the performer, the video’s title or channel, or the file’s name', ['train', 'lark', 'official', 'vevo', 'demo'].map(has), [['a'], ['a', 'b', 'c'], ['c'], ['c'], ['file-1']]);
  check('half a word finds it, whatever the capitals and accents', ['mor', 'ASAS', 'åsas', 'LÅT'].map(has), [['a'], ['b'], ['b'], ['b']]);
  check('several words must all be in one song, in any order', ['larks train', 'train larks', 'larks lamplight', 'train lamplight'].map(has), [['a'], ['a'], ['c'], []]);
  check('nothing typed is in every song, and so is what is no word', ['', '  ', '!?', null].map((q) => has(q).length), [4, 4, 4, 4]);
}

// ── the evening's list ─────────────────────────────────────────────────────
{
  const F = 'file-0123456789abcdef';
  check('a turn: who sings, and what, with a number of its own', M.turns([{ v: V, who: ' Anna ', name: 'Morning Train', artist: 'The Larks', title: 't', by: 'b', extra: 1 }]), [{ id: 1, v: V, who: 'Anna', name: 'Morning Train', artist: 'The Larks', title: 't', by: 'b' }]);
  check('a music file’s song has its turn too; what is no song has none', M.turns([{ v: F }, { v: 'short' }, null, 'x', {}, { who: 'Anna' }]).map((x) => x.v), [F]);
  check('the numbers that turns have they keep, and those with none or another’s get new ones, higher than any', M.turns([{ v: V, id: 7 }, { v: V }, { v: F, id: 7 }, { v: V, id: 3 }, { v: V, id: 'x' }]).map((x) => x.id), [7, 8, 9, 3, 10]);
  check('one song may be sung by several', M.turns([{ v: V, who: 'Anna' }, { v: V, who: 'Björn' }]).map((x) => [x.id, x.who]), [[1, 'Anna'], [2, 'Björn']]);
  check('no more than a hundred, and a name no longer than sixty characters', [M.turns(Array(130).fill({ v: V, who: 'x'.repeat(99) })).length, M.TURNS_MOST, M.turns([{ v: V, who: 'x'.repeat(99) }])[0].who.length], [100, 100, 60]);
  check('no list is an empty one', [undefined, null, {}, 'x'].map((x) => M.turns(x)), [[], [], [], []]);
}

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
check('a song keeps its words’ recording: which, how long, whether somebody chose it, and whether its words or its lines are timed',
  [M.song({ v: V, src: { from: 'lrclib', id: 22, track: 'Night Bus', artist: 'The Larks', dur: 120, chosen: true, by: 'word' } }).src, M.song({ v: V, src: { from: 'lrclib', id: 21, track: 'Night Bus', artist: 'The Larks' } }).src,
    M.song({ v: V, src: { from: 'lrclib', id: 21, dur: 'long', chosen: 'yes', by: 'letter' } }).src, M.fromFile(M.toFile(M.song({ v: V, src: { from: 'lrclib', id: 22, track: 'a', artist: 'b', dur: 120, chosen: true, by: 'line' } }))).song.src],
  [{ from: 'lrclib', id: 22, track: 'Night Bus', artist: 'The Larks', dur: 120, chosen: true, by: 'word' }, { from: 'lrclib', id: 21, track: 'Night Bus', artist: 'The Larks', dur: 0, chosen: false, by: '' },
    { from: 'lrclib', id: 21, track: '', artist: '', dur: 0, chosen: false, by: '' }, { from: 'lrclib', id: 22, track: 'a', artist: 'b', dur: 120, chosen: true, by: 'line' }]);
check('how fast a song goes is kept with it, a video’s and a file’s, and a file’s key: whole numbers, within what can be sung',
  [M.song({ v: V }).tempo, M.song({ v: V, tempo: 80.4, key: 3 }).tempo, M.song({ v: V, key: 3 }).key, [10, 400, 'x'].map((tempo) => M.song({ v: V, tempo }).tempo),
    [undefined, 2.4, -9, 9, 'x'].map((key) => M.song({ v: 'file-0123456789abcdef', key }).key)],
  [100, 80, undefined, [50, 150, 100], [0, 2, -6, 6, 0]]);

// ── a music file ───────────────────────────────────────────────────────────
// Files made here, byte by byte: a few tags each and no sound.
const bytesOf = (...parts) => {
  const out = [];
  for (const p of parts) {
    if (typeof p === 'number') out.push(p & 255);
    else if (typeof p === 'string') for (const b of Buffer.from(p, 'latin1')) out.push(b);
    else for (const b of p) out.push(b);
  }
  return Uint8Array.from(out);
};
const be32 = (n) => [(n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255];
const le32 = (n) => [n & 255, (n >>> 8) & 255, (n >>> 16) & 255, (n >>> 24) & 255];
const safe32 = (n) => [(n >>> 21) & 127, (n >>> 14) & 127, (n >>> 7) & 127, n & 127];
const u8 = (s) => [...Buffer.from(s, 'utf8')];
const u16 = (s, little) => { const b = Buffer.from(s, 'utf16le'); if (!little) b.swap16(); return [...b]; };
const NAME = 'Morgont' + String.fromCharCode(0xe5) + 'get', BAND = 'L' + String.fromCharCode(0xe4) + 'rkorna';      // with letters beyond ASCII
const id3 = (ver, frames) => { const body = bytesOf(...frames); return bytesOf('ID3', ver, 0, 0, safe32(body.length), body, 0xff, 0xfb, 0x90, 0x00); };
const frame3 = (id, body) => bytesOf(id, be32(body.length), 0, 0, body);
const frame4 = (id, body) => bytesOf(id, safe32(body.length), 0, 0, body);
const frame2 = (id, body) => bytesOf(id, (body.length >>> 16) & 255, (body.length >>> 8) & 255, body.length & 255, body);
const comments = (list) => bytesOf(le32(4), 'test', le32(list.length), ...list.map((c) => bytesOf(le32(u8(c).length), u8(c))));
const box = (name, ...inner) => { const body = bytesOf(...inner); return bytesOf(be32(body.length + 8), name, body); };
const COPY = String.fromCharCode(0xa9);
const mp4 = (items) => bytesOf(box('ftyp', 'M4A ', be32(0)), box('free', be32(0)),
  box('moov', box('mvhd', be32(0)), box('udta', box('meta', be32(0), box('hdlr', be32(0)), box('ilst', ...items)))), box('mdat', be32(0)));
const item = (name, value) => box(name, box('data', be32(1), be32(0), u8(value)));

check('MP3: the title and the performer of an ID3v2.3 tag, in Latin-1 and in UTF-16 with its mark',
  [M.audioTags(id3(3, [frame3('TIT2', bytesOf(0, NAME)), frame3('TALB', bytesOf(0, 'First')), frame3('TPE1', bytesOf(1, 0xff, 0xfe, u16(BAND, true)))])),
    M.audioTags(id3(3, [frame3('TPE1', bytesOf(1, 0xfe, 0xff, u16(BAND, false))), frame3('TIT2', bytesOf(1, 0xff, 0xfe, u16(NAME, true), 0, 0))]))],
  [{ title: NAME, artist: BAND }, { title: NAME, artist: BAND }]);
check('MP3: an ID3v2.4 tag (UTF-8, lengths of seven bits a byte) and an ID3v2.2 tag (names of three letters)',
  [M.audioTags(id3(4, [frame4('TIT2', bytesOf(3, u8(NAME))), frame4('COMM', bytesOf(3, u8('x'.repeat(300)))), frame4('TPE1', bytesOf(3, u8(BAND), 0))])),
    M.audioTags(id3(2, [frame2('TT2', bytesOf(0, 'Morning Train')), frame2('TP1', bytesOf(0, 'The Larks'))]))],
  [{ title: NAME, artist: BAND }, { title: 'Morning Train', artist: 'The Larks' }]);
// A tag as other programs write it: a nought after every 255 (for the whole tag, or frame by frame), a longer head, and what a frame may have before its text.
{
  const noughts = (b) => bytesOf(...[...b].map((x, i, a) => (x === 0xff && (i + 1 === a.length || a[i + 1] >= 0xe0 || a[i + 1] === 0) ? [0xff, 0] : [x])));
  const tag = (ver, flags, body) => bytesOf('ID3', ver, 0, flags, safe32(body.length), body, 0xff, 0xfb, 0x90, 0x00);
  const wide = (s) => bytesOf(1, 0xff, 0xfe, u16(s, true)), latin = (s) => bytesOf(0, s);
  const frame = (ver, id, how, body, size) => bytesOf(id, (ver === 4 ? safe32 : be32)(size || body.length), 0, how, body);
  const pair = (ver, how, dress) => bytesOf(frame(ver, 'TIT2', how, dress(wide(NAME))), frame(ver, 'TPE1', how, dress(wide(BAND))));
  const want = { title: NAME, artist: BAND };
  check('MP3: a tag written so that no part of it can be taken for sound, as a whole in 2.3 and frame by frame in 2.4, or said to be so for all of it', [M.audioTags(tag(3, 0x80, noughts(pair(3, 0, (x) => x)))), M.audioTags(tag(4, 0, pair(4, 0x02, noughts))), M.audioTags(tag(4, 0x80, pair(4, 0x02, noughts)))], [want, want, want]);
  check('MP3: a tag with more of a head than the usual', [M.audioTags(tag(3, 0x40, bytesOf(be32(6), 0, 0, be32(0), pair(3, 0, (x) => x)))), M.audioTags(tag(4, 0x40, bytesOf(safe32(6), 1, 0, pair(4, 0, (x) => x))))], [want, want]);
  check('MP3: frames with something before their text: how long it is, and what group it is of', [M.audioTags(tag(4, 0, pair(4, 0x01, (x) => bytesOf(safe32(x.length), x)))), M.audioTags(tag(4, 0, pair(4, 0x41, (x) => bytesOf(7, safe32(x.length), x)))), M.audioTags(tag(3, 0, pair(3, 0x20, (x) => bytesOf(7, x))))], [want, want, want]);
  check('MP3: a frame that is pressed together, or in cipher, is not read as text, and the next one is', [0x08, 0x04].map((how) => M.audioTags(tag(4, 0, bytesOf(frame(4, 'TIT2', how, latin('x\u009cK')), frame(4, 'TPE1', 0, latin('The Larks')))))).concat([0x80, 0x40].map((how) => M.audioTags(tag(3, 0, bytesOf(frame(3, 'TIT2', how, latin('x\u009cK')), frame(3, 'TPE1', 0, latin('The Larks'))))))), Array(4).fill({ title: '', artist: 'The Larks' }));
  check('MP3: a name with a stroke in it is one name', ['AB/CD', 'The Larks/The Wrens', 'The Larks / The Wrens'].map((by) => M.audioTags(tag(3, 0, frame(3, 'TPE1', 0, latin(by)))).artist), ['AB/CD', 'The Larks', 'The Larks']);
}
check('MP3: of several performers the first; UTF-16 without a mark; a tag with only a title',
  [M.audioTags(id3(3, [frame3('TPE1', bytesOf(0, 'The Larks/The Wrens')), frame3('TIT2', bytesOf(2, u16('Duet', false)))])), M.audioTags(id3(3, [frame3('TIT2', bytesOf(0, 'Alone'))]))],
  [{ title: 'Duet', artist: 'The Larks' }, { title: 'Alone', artist: '' }]);
check('FLAC: the comments, their names in any case',
  M.audioTags(bytesOf('fLaC', 0, 0, 0, 34, new Array(34).fill(0), 0x84, (() => { const c = comments(['album=First', 'Title=' + NAME, 'ARTIST=' + BAND, 'ARTIST=Second']); return [0, (c.length >>> 8) & 255, c.length & 255, ...c]; })())),
  { title: NAME, artist: BAND });
check('Ogg: Vorbis comments and Opus tags',
  [M.audioTags(bytesOf('OggS', new Array(60).fill(0), 1, 'vorbis', new Array(23).fill(0), 'OggS', new Array(24).fill(0), 3, 'vorbis', comments(['TITLE=' + NAME, 'ARTIST=' + BAND]))),
    M.audioTags(bytesOf('OggS', new Array(24).fill(0), 'OpusHead', new Array(11).fill(0), 'OggS', new Array(24).fill(0), 'OpusTags', comments(['artist=The Larks', 'title=Morning Train'])))],
  [{ title: NAME, artist: BAND }, { title: 'Morning Train', artist: 'The Larks' }]);
check('M4A: the name and the artist among an MP4’s atoms',
  [M.audioTags(mp4([item(COPY + 'alb', 'First'), item(COPY + 'nam', NAME), item(COPY + 'ART', BAND)])), M.audioTags(mp4([item(COPY + 'nam', 'Alone')])), M.audioTags(mp4([]))],
  [{ title: NAME, artist: BAND }, { title: 'Alone', artist: '' }, { title: '', artist: '' }]);
check('a file with no tags, a WAV, no file at all', [M.audioTags(bytesOf('RIFF', le32(36), 'WAVEfmt ', new Array(40).fill(0))), M.audioTags(new Uint8Array(0)), M.audioTags(bytesOf(0xff, 0xfb, 0x90, 0, new Array(100).fill(0)))],
  [{ title: '', artist: '' }, { title: '', artist: '' }, { title: '', artist: '' }]);
// A file is not trusted to be as its lengths say: lengths past the end, and rubbish after each kind's first bytes.
check('tags whose lengths point past the file, or past their own part of it, give what was read before them, and nothing is thrown',
  [M.audioTags(bytesOf('ID3', 3, 0, 0, safe32(5000), frame3('TIT2', bytesOf(0, 'Kept')), 'TPE1', be32(90000), 0, 0, 0, 'lost')),
    M.audioTags(bytesOf('fLaC', 0x84, 0, 0x40, 0, le32(4), 'test', le32(3), le32(8), 'TITLE=Ok', le32(70000), 'ARTIST=lost')),
    // a comment that says it is longer than the block of comments it is in: what follows the block is no comment
    M.audioTags(bytesOf('fLaC', 0x84, (() => { const c = bytesOf(le32(4), 'test', le32(2), le32(8), 'TITLE=Ok', le32(40), 'ARTIST=lo'); return [0, (c.length >>> 8) & 255, c.length & 255, ...c]; })(), 'st, and bytes that are no comment at all')),
    M.audioTags(bytesOf(box('ftyp', 'M4A ', be32(0)), be32(900), 'moov', box('udta', box('meta', be32(0), box('ilst', item(COPY + 'nam', 'lost')))))),
    M.audioTags(bytesOf(box('ftyp', 'M4A ', be32(0)), box('moov', box('udta', box('meta', be32(0), box('ilst', bytesOf(be32(40), COPY + 'nam', be32(400), 'data', be32(1), be32(0), 'lost')))))))],
  [{ title: 'Kept', artist: '' }, { title: 'Ok', artist: '' }, { title: 'Ok', artist: '' }, { title: '', artist: '' }, { title: '', artist: '' }]);
check('six thousand files of rubbish, each begun as a kind of file is: an answer for every one, each a pair of short strings', (() => {
  let seed = 12345;
  const rnd = () => { seed = (Math.imul(seed, 1103515245) + 12345) >>> 0; return seed / 4294967296; };
  const heads = [bytesOf('ID3', 3, 0, 0), bytesOf('ID3', 4, 0, 0), bytesOf('ID3', 2, 0, 0), bytesOf('fLaC'), bytesOf('OggS'), bytesOf(0, 0, 0, 16, 'ftypM4A ', 0, 0, 0, 0, 0, 0, 0, 40, 'moov', 0, 0, 0, 32, 'udta')];
  const words = ['TIT2', 'TPE1', 'TT2', 'moov', 'udta', 'meta', 'ilst', 'data', COPY + 'nam', COPY + 'ART', 'vorbis', 'OpusTags', 'TITLE=', 'ARTIST='];
  let bad = 0;
  for (let k = 0; k < 6000; k++) {
    const head = heads[k % heads.length];
    const body = new Uint8Array(20 + Math.floor(rnd() * 300));
    for (let i = 0; i < body.length; i++) body[i] = rnd() < 0.5 ? Math.floor(rnd() * 4) : Math.floor(rnd() * 256);
    for (let j = 0; j < 4; j++) { const w = Buffer.from(words[Math.floor(rnd() * words.length)], 'latin1'); const at = Math.floor(rnd() * (body.length - w.length)); body.set(w, at); }
    let r = null;
    try { r = M.audioTags(bytesOf(head, body)); } catch (e) { r = null; }
    if (!r || typeof r.title !== 'string' || typeof r.artist !== 'string' || r.title.length > 200 || r.artist.length > 200) bad++;
  }
  return bad;
})(), 0);

const someBytes = bytesOf('RIFF', le32(36), 'WAVEfmt ', new Array(400).fill(7));
check('a file’s id: file- and sixteen digits, the same for the same bytes', [M.FILE_ID.test(M.fileId(someBytes)), M.fileId(someBytes) === M.fileId(Uint8Array.from(someBytes)), M.FILE_ID.test(M.fileId(new Uint8Array(0)))], [true, true, true]);
check('another for one byte changed, anywhere, and for one byte more', (() => {
  const ids = new Set([M.fileId(someBytes), M.fileId(bytesOf(someBytes, 0)), M.fileId(new Uint8Array(0)), M.fileId(new Uint8Array(1))]);
  for (let i = 0; i < someBytes.length; i++) { const b = Uint8Array.from(someBytes); b[i] ^= 1; ids.add(M.fileId(b)); }
  return ids.size;
})(), someBytes.length + 4);
check('what is a music file’s song and what a video’s', [M.isFile({ v: 'file-0123456789abcdef' }), M.isFile({ v: V }), M.isFile({ v: 'file-0123456789abcdeg' }), M.isFile({ v: 'file-0123456789ABCDEF' }), M.isFile(null), M.videoId('file-0123456789abcdef')],
  [true, false, false, false, false, null]);
check('a file’s name as a title: no ending, no number of a track',
  ['01 Morning Train.mp3', '1-03 Morning Train.flac', '12. Morning Train.m4a', '7 - Morning Train.ogg', '03_Morning_Train.wav', '/music/First/02 - Morning Train.mp3', 'C:\\music\\04) Morning Train.mp3', 'Morning Train', 'The Larks - Morning Train.mp3'].map(M.fileTitle),
  ['Morning Train', 'Morning Train', 'Morning Train', 'Morning Train', 'Morning Train', 'Morning Train', 'Morning Train', 'Morning Train', 'The Larks - Morning Train']);
check('a number that is the song’s own stays', ['99 Luftballons.mp3', '1999.mp3', '7 Rings.m4a', '24K Magic.mp3', '50 Ways to Leave.flac', '.mp3', ''].map(M.fileTitle), ['99 Luftballons', '1999', '7 Rings', '24K Magic', '50 Ways to Leave', '', '']);

const FID = 'file-0123456789abcdef';
check('a music file’s song: its file, nobody has told the singer from the music, the singer at full',
  (() => { const s = M.song({ v: FID, title: 'Morning Train', file: { name: 'Morning Train.mp3', size: 1234.4 } }); return [s.v, s.file, s.voice, s.pair, s.singer, s.alt, s.useAlt]; })(),
  [FID, { name: 'Morning Train.mp3', size: 1234 }, '', null, 100, null, false]);
check('what is kept of the singer: told by the page, or a second file with its lag; nothing else',
  [{ voice: 'split', singer: 0 }, { voice: 'file', pair: { name: 'Morning Train (instrumental).mp3', lag: 441.4 }, singer: 35.4 }, { voice: 'file', singer: 20 }, { voice: 'split', pair: { name: 'x', lag: 1 }, singer: 250 },
    { voice: 'other', singer: -4 }, { voice: 'file', pair: { name: 'x', lag: 9e9 }, singer: 'loud' }].map((more) => { const s = M.song(Object.assign({ v: FID }, more)); return [s.voice, s.pair, s.singer]; }),
  [['split', null, 0], ['file', { name: 'Morning Train (instrumental).mp3', lag: 441 }, 35], ['', null, 20], ['split', null, 100], ['', null, 0], ['file', { name: 'x', lag: 441000 }, 100]]);
check('which model told the singer from the music is kept with the voice: Demucs where it was Demucs, Spleeter where nothing else is said, and none where no model did',
  [{ voice: 'split', model: 'demucs' }, { voice: 'split', model: 'spleeter' }, { voice: 'split' }, { voice: 'split', model: 'other' }, { voice: 'split', model: 7 },
    { voice: 'file', pair: { name: 'x', lag: 1 }, model: 'demucs' }, { model: 'demucs' }, { voice: 'other', model: 'demucs' }].map((more) => M.song(Object.assign({ v: FID }, more)).model),
  ['demucs', 'spleeter', 'spleeter', 'spleeter', 'spleeter', '', '', '']);
check('a music file’s song has no second video, and a video’s song none of a file’s things',
  [M.song({ v: FID, alt: { v: V, title: 'x' }, useAlt: true }).alt, M.song({ v: FID, alt: { v: V }, useAlt: true }).useAlt,
    ['file', 'voice', 'pair', 'singer', 'model'].filter((k) => k in M.song({ v: V, file: { name: 'a.mp3', size: 1 }, voice: 'split', model: 'demucs', singer: 0 }))],
  [null, false, []]);
check('filed, a music file’s song is its words, its key and pace and the file’s name: no sound, and nothing of the singer told from it', (() => {
  const sg = M.song({ v: FID, title: 'Morning Train', by: 'The Larks', dur: 40, shift: 1.5, key: -2, tempo: 90, file: { name: 'Morning Train.mp3', size: 99 }, voice: 'split', model: 'demucs', singer: 0, lines: [{ t: 1, text: 'a' }, { t: 2, text: 'b' }], src: { from: 'own' } });
  const text = M.toFile(sg);
  const o = JSON.parse(text).song;
  const back = M.fromFile(text);
  return [Object.keys(o).sort(), back.kind, back.song.v, back.song.file, back.song.voice, back.song.model, back.song.singer, back.song.key, back.song.tempo, back.song.shift, back.song.lines];
})(), [['artist', 'by', 'dur', 'file', 'key', 'lines', 'name', 'shift', 'src', 'tempo', 'title', 'v'], 'song', FID, { name: 'Morning Train.mp3', size: 99 }, '', '', 100, -2, 90, 1.5, [{ t: 1, text: 'a' }, { t: 2, text: 'b' }]]);

// ── sound as a file ────────────────────────────────────────────────────────
const whole = (parts) => Buffer.concat(parts.map((b) => Buffer.from(b)));
{
  const left = Float32Array.from([0, 0.5, -1, 1, 2, NaN, 1 / 32768, -1 / 32768, 0.4 / 32768, 0.6 / 32768]);
  const right = Float32Array.from([0.25, -0.25, 1e-5, -3, 0.99999, 0, 0, 0, 0, 0]);
  const f = whole(M.wav([left, right], 44100));
  check('a WAV file’s head: RIFF and WAVE, whole numbers of 16 bits, two channels at 44.1 kHz, and how long it is',
    [f.toString('latin1', 0, 4), f.readUInt32LE(4), f.toString('latin1', 8, 16), f.readUInt32LE(16), f.readUInt16LE(20), f.readUInt16LE(22), f.readUInt32LE(24), f.readUInt32LE(28), f.readUInt16LE(32), f.readUInt16LE(34),
      f.toString('latin1', 36, 40), f.readUInt32LE(40), f.length],
    ['RIFF', 76, 'WAVEfmt ', 16, 1, 2, 44100, 176400, 4, 16, 'data', 40, 84]);
  check('its samples: the channels side by side, the low byte first, each the nearest step; what is louder than a file can say is as loud as it can say, and no number is silence',
    Array.from({ length: 20 }, (_, i) => f.readInt16LE(44 + 2 * i)), [0, 8192, 16384, -8192, -32768, 0, 32767, -32768, 32767, 32767, 0, 0, 1, 0, -1, 0, 0, 0, 1, 0]);
  const steps = Float32Array.from({ length: 65536 }, (_, i) => (i - 32768) / 32768);
  const back = whole(M.wav([steps], 8000));
  check('what a browser read from a 16-bit file goes back into one unchanged, every step of the 65,536; one channel at another rate says so in its head',
    [back.length, Array.from({ length: 65536 }, (_, i) => back.readInt16LE(44 + 2 * i) === i - 32768).every(Boolean), back.readUInt16LE(22), back.readUInt32LE(24), back.readUInt32LE(28), back.readUInt16LE(32)],
    [44 + 131072, true, 1, 8000, 16000, 2]);
  const n = (1 << 18) * 2 + 5;
  const a = new Float32Array(n + 3), b = new Float32Array(n);
  for (let i = 0; i < a.length; i++) a[i] = ((i % 2001) - 1000) / 32768;
  for (let i = 0; i < b.length; i++) b[i] = (800 - (i % 1777)) / 32768;
  const parts = M.wav([a, b], 44100);
  const long = whole(parts);
  let right2 = long.length === 44 + n * 4;
  for (let i = 0; i < n && right2; i++) right2 = long.readInt16LE(44 + 4 * i) === (i % 2001) - 1000 && long.readInt16LE(46 + 4 * i) === 800 - (i % 1777);
  check('a long song is written in pieces of a megabyte, with nothing lost or said twice where two meet; of channels of unlike lengths the file is as long as the shorter',
    [parts.map((p) => p.byteLength), long.readUInt32LE(4), long.readUInt32LE(40), right2], [[44, 1048576, 1048576, 20], 36 + n * 4, n * 4, true]);
  const none = whole(M.wav([new Float32Array(0), new Float32Array(0)], 44100));
  check('no sound at all is a file with a head and nothing after it', [none.length, none.readUInt32LE(4), none.readUInt32LE(40)], [44, 36, 0]);
}
check('the music without the singer is called as the song is, with a word that says what it is',
  [M.voicelessName('The Larks', 'Morning Train'), M.voicelessName('', 'Morning Train'), M.voicelessName('The Larks', ''), M.voicelessName('', ''), M.voicelessName(null, undefined)],
  ['The Larks - Morning Train (instrumental).wav', 'Morning Train (instrumental).wav', 'The Larks (instrumental).wav', 'karaoke (instrumental).wav', 'karaoke (instrumental).wav']);
check('nothing is in the name that a file’s name cannot hold, no part of it begins with a full stop, and of a long name 120 characters are taken, none of them cut in two',
  [M.voicelessName('AC/DC', 'Who? What: "Now" <or> never|ever\\*'), M.voicelessName('...', '.hidden'), M.voicelessName('R.E.M.', 'Stand\tup\nnow\u0000'), M.voicelessName('', 'é'.repeat(200)).length,
    M.voicelessName('', '\u{1D11E}'.repeat(200)) === '\u{1D11E}'.repeat(120) + ' (instrumental).wav'],
  ['AC DC - Who What Now or never ever (instrumental).wav', 'hidden (instrumental).wav', 'R.E.M. - Stand up now (instrumental).wav', 139, true]);
check('opened here again, a file called so is that song by that performer: the word in brackets is dropped, and the words are looked up by the rest',
  [M.guessSong(M.fileTitle(M.voicelessName('The Larks', 'Morning Train')), '')[0], M.guessSong(M.fileTitle(M.voicelessName('', 'Morning Train')), ''), M.fileTitle(M.voicelessName('The Larks', 'Morning Train'))],
  [{ artist: 'The Larks', track: 'Morning Train' }, [{ artist: '', track: 'Morning Train' }], 'The Larks - Morning Train (instrumental)']);

// ── The list of songs: what is kept, in what order, and two tabs at once ──
{
  const line = [{ t: 1, text: 'one' }], other = [{ t: 1, text: 'two' }];
  const sg = (v, more) => M.song(Object.assign({ v: ('v' + v.replace(/\W/g, '_')).padEnd(11, '0'), name: v, lines: line, orig: line, src: { from: 'lrclib', id: 1 } }, more));
  const name = (list) => list.map((x) => x.name);
  const plain = sg('plain'), mine = sg('mine', { lines: other }), own = sg('own', { src: { from: 'own', id: 0 }, orig: null });
  check('a song’s words are its own when they are not as they were found', [M.edited(plain), M.edited(mine), M.edited(own)], [false, true, false]);
  const lean = M.lean(plain);
  check('words as they were found are written once, and read as twice', [lean.orig, M.lean(mine).orig, M.song(JSON.parse(JSON.stringify(lean))).orig, plain.orig], ['lines', line, line, line]);
  const list = [plain, sg('a'), mine, sg('b'), own, sg('c')];
  check('of too many songs the last goes first, those with work in them after all others, and never the first', [name(M.keep(list, 6)), name(M.keep(list, 4)), name(M.keep(list, 2)), name(M.keep(list, 1))],
    [['plain', 'a', 'mine', 'b', 'own', 'c'], ['plain', 'a', 'mine', 'own'], ['plain', 'mine'], ['plain']]);
  check('nor one that is asked to stay', name(M.keep(list, 3, (x) => x.name === 'c')), ['plain', 'mine', 'c']);
  const some = [sg('b', { artist: 'Zed' }), sg('Äpple', { artist: 'abe' }), sg('a', { artist: 'Bo' })];
  check('the songs by name and by performer; the list itself is left', [name(M.sorted(some, 'name')).filter((x) => x !== 'Äpple'), name(M.sorted(some, 'by')), name(M.sorted(some, 'at')), name(some)],
    [['a', 'b'], ['Äpple', 'a', 'b'], ['b', 'Äpple', 'a'], ['b', 'Äpple', 'a']]);
  const m = (base, a, b) => M.merged([...base], [...a], [...b], (x) => x[0] === '+' ? x[1] : x, (x) => x).join('');
  check('one list changed in two tabs: as the other has it where this one has done nothing', [m('abc', 'abc', 'cxa'), m('abc', 'abc', '')], ['cxa', '']);
  check('what either took away is gone, what either put in is there', [m('abc', 'ab', 'bcx'), m('abc', 'yabc', 'xabc'), m('', 'a', 'b'), m('abc', 'cba', 'abcz'), m('abc', 'cb', 'abc')], ['bx', 'yxabc', 'ab', 'cbaz', 'cb']);
  const t = (id, who) => ({ id, who });
  check('what both have is as the one that changed it has it, and as this tab has it where both did', M.merged([t(1, 'A'), t(2, 'B'), t(3, 'C')], [t(1, 'A'), t(2, 'mine'), t(3, 'mine')], [t(1, 'theirs'), t(2, 'B'), t(3, 'theirs')], (x) => x.id).map((x) => x.who), ['theirs', 'mine', 'mine']);
  check('a turn keeps whose phone it is from, where that is one', [M.turn({ v: 'v0123456789', from: 'abcdefgh_1' }).from, M.turn({ v: 'v0123456789', from: '<b>' }).from, M.turn({ v: 'v0123456789', from: 7 }).from], ['abcdefgh_1', undefined, undefined]);
  check('and what is no turn, or cannot be read, is none', [M.turn(null), M.turn({ v: { toString: 1 } }), M.turn({ v: 'v0123456789', who: { toString: 1 } })].map((x) => x && x.v), [null, null, null]);
}

console.log(`\n${checks - failures.length} of ${checks} checks passed`);
if (failures.length) {
  console.log('failed:\n  ' + failures.join('\n  '));
  process.exitCode = 1;
}
