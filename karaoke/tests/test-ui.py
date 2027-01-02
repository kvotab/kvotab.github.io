#!/usr/bin/env python3
"""karaoke.html in a real browser.

Nothing outside is asked for: a stand-in takes the place of YouTube's player
(an empty frame that says what a player says, its clock in the test's hands),
and another the place of the network (YouTube's answer about a link, the
lyrics database LRCLIB and Wikidata's search, each with a handful of songs
made up for the test). Every page is handed both before its scripts run
(window.__kaTest).

The sections: start (the foyer: a link, a search, the songs sung before, a
song named in the address); sing (the words found and shown in time, the
line that fills, the count before a line, a break, the controls, the end,
videos that do not play); words (plain words, none, a database that does not
answer, other words by hand); sync (the words against the video's own time:
of a song's recordings the one as long as the video, also where the video
tells its length late; "First line now" and its way back; a step held); edit
(the words changed, a time typed, timed by ear, new words, the original,
files saved and opened, among them the file this page's first version
wrote); alt (a version without the singer); rules (what YouTube asks of a
page with its player: nothing over it at any size or in any state, a dialog
hides and pauses it, one player, asked to play only in sight, no box of the
browser's own); layouts (phones, tablets, laptops, a television); language;
look (the two themes, every text against its ground, less movement); letters
(no ring, accent or hook of a letter cut off, by pictures of the lines);
store (what is kept, the first version's song taken over, a store that is
rubbish); screen (the full screen: the stage alone, a dialog and the page's
own question in sight there); files (a music file of one's own in the
video's place: opened by its button or dropped on the page, played by the
page itself, its words found by its name or by what the file says of itself,
what is kept of it and what is let go for room, a browser that lets no sound
out before a press); singer (the singer of a music file turned down: the
voice told from the music, the slider, the two models to choose between and
a song done again with the other, a second file without the singer played in
step, what is kept of either, and the music without the singer saved as a
WAV file, read here and opened in the page again, by itself and as the
second file of the song it was made from); deck (the strip that stands in
the video's place, the singer's dialog and the save menu with its choice for
the music, at every size of window, in both themes, with less movement);
byword (words that the database has a time for one by one: how they fill,
what is said of them, their files, and songs kept from before the page asked
for such times); about (the wait before the singing and in the middle of it,
a line gone to, the map under the bar and what it says of a place, the
screen kept lit) and about-sizes (the same at every size of window); repeat
(some lines over and over); late (what is drawn, frame by frame, when the
player answers as late as YouTube's: a line gone to, the bar let go, a line
repeated, one video after another); roll (words with no times, that roll
by); tune (the tempo of a video, and a browser that has no way to a music
file's); key (the key and the tempo of a music file, listened to by the
page's meter); tonight (the list of who sings what: in the foyer, beside the
show, at a song's end, what is kept of it) and tonight-sizes; send (a link
to a song and what becomes of it where it is opened, and all the songs in
one file); undo (the editor's way back, line by line with the keyboard, and
a press taken back while the lines are timed); safe (what may go wrong: two
tabs, no room in the browser, a store that cannot be read, no connection, a
player that never answers, answers that come late, the sound taken away);
ways (several files at once, a link pasted or dropped on the page, the order
of the songs, the help and the keys, what is kept and how it is removed);
guests (songs put on the list from other phones: a page that has the room
and two that come in, through the party games' relay run on this machine by
cyklar/tests/relay-local.mjs, which needs node);
mended and mended-files (what was found wrong in January 2027, each fault met
the way it was found: a guest who has said no name yet, the end of a song
whose words have no times, words marked with the mouse in a box, a time
written in the editor and the keyboard or a press gone on, lines repeated at
the very end, a new link with no connection, a link taken over one's own
words, Back with a box open, a video that wants a press on itself; and of
music files: what moves the key not come the first time, a database that
gives no answer, is left half way, is shut or is full, files dropped on the
stage, several saved songs at once, six channels, a song picked twice).

A music file's sound is the test's own too: tones and noise made here as
WAV files in a folder for the run, a tone for the music, one for the
singer. What the page plays is heard by the page's own meter
(KA.test.hear), never by a loudspeaker: Chrome is muted. In singer a
stand-in takes the place of the model that tells the voice from the music
(window.__split), whichever of the two is asked for: nothing is fetched.

One section is run by its name only, real: the two models themselves,
fetched from their own hosts (Spleeter 94 MB, Demucs 203 MB), checked
against the page's hashes and run on a few seconds of the test's sound,
then files that are not the ones pinned. On macOS it also makes a song
whose singer is known to the sample (the system's speech, written to a
file by say and never spoken aloud, over a band of the test's own making),
and measures how well each model tells that voice from the music, and how
loud; Demucs must also give the same voice, its sides changed over, for
that song with its two sides changed over. Demucs is run in WebAssembly
there, and on the graphics processor too where the test's Chrome has one
for it: started with --disable-gpu, as below, it has none, and the section
says which of the two it saw.

    python3 karaoke/tests/test-ui.py real

Start a server on the repository root and headless Chrome, by default on
ports 8876 and 9376 (KA_HTTP_PORT and KA_CDP_PORT for others). Check the
ports first with lsof -nP -iTCP:<port> -sTCP:LISTEN, other sessions use
ports too. Start Chrome with --mute-audio.

    python3 resources/tests/serve.py 8876
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" \\
      --headless=new --remote-debugging-port=9376 --no-first-run \\
      --user-data-dir=/tmp/katest --disable-gpu --mute-audio \\
      --disable-background-timer-throttling --disable-renderer-backgrounding \\
      --disable-backgrounding-occluded-windows about:blank

    python3 karaoke/tests/test-ui.py [section ...]

KA_SERVED names the folder that the server serves, where that is not this
repository: an older page, say, to see that a check fails on it.
With KA_SHOTS=<folder> it saves screenshots, and with KA_WAITS=1 it says
which waits were in vain (some are meant to be). Exit status is 0 when
every check passes.
"""
import array
import asyncio
import base64
import io
import json
import math
import os
import random
import re
import shutil
import socket
import struct
import subprocess
import sys
import tempfile
import time
import traceback
import urllib.parse
import urllib.request
import wave

import websockets

HTTP = int(os.environ.get('KA_HTTP_PORT', '8876'))
CDP = int(os.environ.get('KA_CDP_PORT', '9376'))
ORIGIN = f'http://127.0.0.1:{HTTP}'
URL = f'{ORIGIN}/karaoke.html'
SHOTS = os.environ.get('KA_SHOTS')
HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.normpath(os.path.join(HERE, '..', '..'))
SERVED = os.environ.get('KA_SERVED', ROOT)      # the folder that the server at HTTP serves, where that is another (an older page, to see a check fail on it)

failures = []
checks = 0
missed = []   # texts a page asked for that do not exist


def check(label, got, want=True):
    global checks
    checks += 1
    ok = got == want
    print(f'{"ok  " if ok else "FAIL"}  {label}' + ('' if ok else f': {got!r} (expected {want!r})'))
    if not ok:
        failures.append(label)


# ── What the test's world holds ─────────────────────────────────────────────
LARKS, PLAIN, NONE, LOCKED, GONE, KARA, COVER, INTRO, BARE, WORDS = ('vLARKS00001', 'vPLAIN00001', 'vNONE000001', 'vBLOCK00001', 'vGONE000001', 'vKARAOKE001', 'vCOVER00001', 'vINTRO00001', 'vBARE000001', 'vWORDS00001')
VIDEOS = {
    LARKS: {'title': 'The Larks - Morning Train (Official Video)', 'author': 'TheLarksVEVO', 'd': 60},
    PLAIN: {'title': 'The Wrens - Slow Song (Official Audio)', 'author': 'The Wrens', 'd': 50},
    NONE: {'title': 'Somebody - Unknown Thing', 'author': 'Somebody', 'd': 40},
    LOCKED: {'title': 'The Larks - Locked Away', 'author': 'TheLarksVEVO', 'd': 40},
    GONE: {'title': 'The Larks - Long Gone', 'author': 'TheLarksVEVO', 'd': 40},
    KARA: {'title': 'The Larks - Morning Train (Karaoke Version)', 'author': 'Sing Along Co', 'd': 62},
    COVER: {'title': 'The Wrens - Morning Train', 'author': 'The Wrens', 'd': 58},
    INTRO: {'title': 'The Larks - Night Bus (Official Video)', 'author': 'TheLarksVEVO', 'd': 120},      # a minute of film before the song
    BARE: {'title': 'Harbour Lights', 'author': 'Songs For Everyone', 'd': 45},      # called by the song's name alone, put up by somebody else, and longer than the song
    WORDS: {'title': 'The Larks - Lamplight (Official Video)', 'author': 'TheLarksVEVO', 'd': 80},      # the database has a time for each of its words
}
LINES = ['Up at five and out the door', 'Down the street and on the train', 'Morning comes and morning goes', 'Nobody knows my name',
         'Up at six and out again', 'Same old street, same old rain', 'Evening comes and evening goes', 'Somebody knows my name']
TIMES = [5, 8, 11, 14, 30, 33, 36, 39]


def word_file(lines):
    """A song's words as the database keeps them with a time for each word (its "lyricsfile"): lines of
    (begins, ends, the text, when each word begins), or of (begins, ends, the text) where only the line has a time."""
    out = "version: '1.0'\nmetadata:\n  title: Lamplight\n  artist: The Larks\n  duration_ms: 80000\n  instrumental: false\nlines:\n"
    for t0, t1, text, *words in lines:
        out += f'- text: {json.dumps(text)}\n  start_ms: {round(t0 * 1000)}\n  end_ms: {round(t1 * 1000)}\n'
        if words:
            out += '  words:\n'
            parts = text.split(' ')
            for i, (part, t) in enumerate(zip(parts, words[0])):
                out += f"  - text: {json.dumps(part + (' ' if i < len(parts) - 1 else ''))}\n    start_ms: {round(t * 1000)}\n"
    return out


# Lamplight: 24 seconds of music, four lines, a silence of 26 seconds, and two more. The second word of the first line is held.
LAMP = [(24, 28, 'Lamplight on the water', [24, 24.6, 27, 27.4]), (29, 32, 'Lamplight on the wall', [29, 29.5, 30, 30.6]), (33, 36, 'Who will put it out tonight', [33, 33.4, 33.8, 34.2, 34.6, 35]), (37, 40, 'Nobody at all', [37, 38, 38.5]),
        (66, 69, 'Morning on the water', [66, 67, 67.5, 68]), (70, 74, 'Morning over all', [70, 71, 72])]
LAMP_LRC = ''.join(f'[{int(l[0] // 60):02d}:{l[0] % 60:05.2f}] {l[2]}\n' for l in LAMP)


def lrc(lines, times, stops=(18, 43)):
    rows = sorted([(t, s) for t, s in zip(times, lines)] + [(t, '') for t in stops])
    return ''.join(f'[{int(t // 60):02d}:{t % 60:05.2f}] {s}\n' for t, s in rows)


SONGS = [
    {'id': 11, 'trackName': 'Morning Train', 'artistName': 'The Larks', 'albumName': 'First', 'duration': 60, 'syncedLyrics': lrc(LINES, TIMES), 'plainLyrics': '\n'.join(LINES)},
    {'id': 12, 'trackName': 'Morning Train', 'artistName': 'The Larks', 'albumName': 'Live at the Station', 'duration': 75,
     'syncedLyrics': lrc(LINES, [t + 10 for t in TIMES], (28, 53)), 'plainLyrics': '\n'.join(LINES)},
    {'id': 13, 'trackName': 'Slow Song', 'artistName': 'The Wrens', 'albumName': 'Slow', 'duration': 50, 'syncedLyrics': None, 'plainLyrics': 'Slow and low\nEasy does it\nHome we go'},
    {'id': 14, 'trackName': 'Morning Train', 'artistName': 'The Wrens', 'albumName': 'Covers', 'duration': 58,
     'syncedLyrics': lrc(['Up at four', 'Out the door'], [6, 9], (12,)), 'plainLyrics': 'Up at four\nOut the door'},
    # one song in two recordings: the record's, which the database names first, and the video's, a minute longer and its lines a minute later
    {'id': 21, 'trackName': 'Night Bus', 'artistName': 'The Larks', 'albumName': 'Second', 'duration': 60, 'syncedLyrics': lrc(LINES, TIMES), 'plainLyrics': '\n'.join(LINES)},
    {'id': 22, 'trackName': 'Night Bus', 'artistName': 'The Larks', 'albumName': 'The Videos', 'duration': 120,
     'syncedLyrics': lrc(LINES, [t + 60 for t in TIMES], (78, 103)), 'plainLyrics': '\n'.join(LINES)},
    # a song of twenty seconds, for music files that name no performer
    {'id': 31, 'trackName': 'Harbour Lights', 'artistName': 'The Gulls', 'albumName': 'Low Tide', 'duration': 20,
     'syncedLyrics': lrc(['Lights along the harbour wall', 'One for every boat'], [3, 8], (14,)), 'plainLyrics': 'Lights along the harbour wall\nOne for every boat'},
    # and one that the database knows no length of
    {'id': 32, 'trackName': 'Harbour Bells', 'artistName': 'The Gulls', 'albumName': 'Low Tide', 'duration': 0,
     'syncedLyrics': lrc(['Bells across the water'], [2], (6,)), 'plainLyrics': 'Bells across the water'},
    # one recording twice: the lines timed, and, answered after it, the words as well
    {'id': 41, 'trackName': 'Lamplight', 'artistName': 'The Larks', 'albumName': 'Third', 'duration': 80, 'syncedLyrics': LAMP_LRC, 'plainLyrics': '\n'.join(l[2] for l in LAMP)},
    {'id': 42, 'trackName': 'Lamplight', 'artistName': 'The Larks', 'albumName': 'Third', 'duration': 80, 'syncedLyrics': LAMP_LRC, 'plainLyrics': '\n'.join(l[2] for l in LAMP),
     'hasWordSync': True, 'lyricsfile': word_file(LAMP)},
]


def entity(label, note, v, by, year, links):
    claim = lambda value: {'rank': 'normal', 'mainsnak': {'snaktype': 'value', 'datavalue': {'value': value}}}
    e = {'labels': {'en': {'value': label}}, 'descriptions': {'en': {'value': note}}, 'sitelinks': {f'w{i}': {} for i in range(links)},
         'claims': {'P1651': [claim(v)], 'P175': [claim({'id': b}) for b in by]}}
    if year:
        e['claims']['P577'] = [claim({'time': f'+{year}-01-01T00:00:00Z'})]
    return e


WIKIDATA = {
    'Q1': {'find': 'morning train larks 1976 single', 'e': entity('Morning Train', '1976 single by The Larks', LARKS, ['Q10'], 1976, 3)},
    'Q2': {'find': 'morning train wrens cover', 'e': entity('Morning Train', 'cover by The Wrens', COVER, ['Q11'], 0, 9)},
    'Q3': {'find': 'slow song wrens', 'e': entity('Slow Song', '2001 song by The Wrens', PLAIN, ['Q11'], 2001, 1)},
    'Q10': {'e': {'labels': {'en': {'value': 'The Larks'}}}},
    'Q11': {'e': {'labels': {'mul': {'value': 'The Wrens'}}}},
}

# The browser's own boxes (confirm, alert, prompt) stop a page until they are
# answered, and in a full screen may never be shown: counted, should the page
# call one.
BOXES = r"""
window.__boxes = 0;
window.confirm = () => { window.__boxes++; return true; };
window.alert = () => { window.__boxes++; };
window.prompt = () => { window.__boxes++; return null; };
"""

# Stands in for YouTube's player: an empty frame where YouTube's would be,
# that says what a player says. __yt.how[id] is what becomes of a video:
# 'play' (the default), 'error150' (not to be played outside YouTube),
# 'error100' (not there), 'block' (refused its sound, and says so), 'silent'
# (refused, and says nothing). Its clock runs by itself while it plays,
# __yt.speed times as fast; a video that only waits tells no length.
# YouTube's own player does what it is asked to a moment later, and goes on
# till then telling what was: __yt.lag (ms) makes this one as late. Asked to
# go somewhere it tells for so long where it was (YouTube's: 10 to 30 ms while
# it plays, a tenth of a second and up to more than one while it is paused);
# handed a video to lay ready, it tells of the one before (a tenth of a
# second), and then the new one's length; handed one to play from a place in
# it, it tells nought. A video to be played from beyond its end is played from
# its beginning, as YouTube's is. __yt.load (ms): where it was asked to go it stands for
# so long, loading, before it plays on. __yt.late (ms): no video tells its
# length before it has played for so long, as with YouTube's on a slow line,
# or where a browser lets nothing play before a press; __yt.hold: nor before
# the test lets it (length_told). Its speed is as YouTube's: offered in
# quarters, taken and told in steps of 0.05, and kept for the next video.
TUBE = r"""
window.__yt = { players: [], log: [], how: {}, speed: 1, made: 0 };
window.__YT = { Player: function (id, opts) {
  const self = this;
  const frame = document.createElement('iframe');
  frame.id = id;
  document.getElementById(id).replaceWith(frame);
  Object.assign(self, { opts, state: -1, t: 0, d: 0, id: null, muted: false, vol: 100, rate: 1 });
  const seen = () => getComputedStyle(document.getElementById('ka-ytbox')).visibility;
  const tell = (s) => { self.state = s; __yt.log.push(['state', s, self.id]); opts.events.onStateChange({ data: s }); };
  const len = (v) => (__net.videos[v] ? __net.videos[v].d : 200);
  const arg = (a) => (typeof a === 'string' ? { videoId: a, startSeconds: 0 } : a);
  const learn = (v) => {
    const know = () => { if (self.id === v) self.d = len(v); };
    if (__yt.hold) __yt.tell = know; else if (__yt.late) setTimeout(know, __yt.late); else know();
  };
  setInterval(() => {
    if (self.state !== 1) return;
    self.t += 0.1 * __yt.speed * self.rate;
    if (self.d && self.t >= self.d) { self.t = self.d; tell(0); }
  }, 100);
  let turn = 0;      // each video handed over is a turn of its own: what was still to come of the one before does not
  let seeks = 0;
  let lay = null;    // a video handed over to lay ready that it has not come to yet
  self.loadVideoById = (a) => {
    const v = arg(a).videoId, at = arg(a).startSeconds || 0, mine = ++turn;
    lay = null;
    self.id = v; self.t = __yt.lag ? 0 : at; self.d = __yt.late || __yt.hold ? 0 : len(v); self.since = performance.now();
    __yt.log.push(['load', v, seen(), at]);
    const how = __yt.how[v] || 'play';
    setTimeout(() => {
      if (mine !== turn) return;
      self.t = at < len(v) ? at : 0;
      if (how === 'error150') opts.events.onError({ data: 150 });
      else if (how === 'error100') opts.events.onError({ data: 100 });
      else if (how === 'block') { tell(-1); opts.events.onAutoplayBlocked({}); }
      else if (how === 'silent') tell(-1);
      else { tell(3); setTimeout(() => { if (mine === turn) { learn(v); tell(1); } }, 40); }
    }, 30 + (__yt.lag || 0));
  };
  self.cueVideoById = (a) => {
    const v = arg(a).videoId, at = arg(a).startSeconds || 0, mine = ++turn;
    __yt.log.push(['cue', v, seen(), at]);
    const now = lay = () => {
      lay = null;
      self.id = v; self.t = at; self.d = __yt.lag ? Math.ceil(len(v)) : 0; self.since = performance.now();
      setTimeout(() => { if (mine === turn) tell(5); }, 30);
    };
    if (__yt.lag) setTimeout(() => { if (lay === now) lay(); }, __yt.lag); else lay();
  };
  self.playVideo = () => {
    if (lay) lay();      // it does what it is asked to in the order it was asked
    __yt.log.push(['play', self.id, seen()]);
    if (!self.id) return;
    const how = __yt.how[self.id] || 'play';
    if (how === 'error150') { opts.events.onError({ data: 150 }); return; }
    learn(self.id);
    const mine = turn, on = () => { if (mine !== turn) return; if (self.state === 0 || self.t >= len(self.id)) self.t = 0; tell(1); };
    if (__yt.lag && self.state === 0) setTimeout(on, __yt.lag); else on();
  };
  self.pauseVideo = () => { __yt.log.push(['pause', self.id]); if (self.state === 1 || self.state === 3) tell(2); };
  self.stopVideo = () => { __yt.log.push(['stop', self.id]); turn++; lay = null; self.id = null; self.t = self.d = 0; self.state = -1; };
  self.seekTo = (s) => {
    __yt.log.push(['seek', s]);
    const mine = turn, nth = ++seeks;
    const go = () => {
      if (mine !== turn) return;
      self.t = self.d ? Math.min(s, self.d) : s;
      if (self.state === 0) tell(2);
      if (__yt.load && self.state === 1) tell(3);
      if (__yt.load) setTimeout(() => { if (mine === turn && nth === seeks && self.state === 3) tell(1); }, __yt.load);
    };
    if (__yt.lag) setTimeout(go, __yt.lag); else go();
  };
  self.getCurrentTime = () => self.t;
  self.getDuration = () => self.d;
  self.getPlayerState = () => self.state;
  self.mute = () => { self.muted = true; };
  self.unMute = () => { self.muted = false; };
  self.setVolume = (v) => { self.vol = v; };
  self.getAvailablePlaybackRates = () => [0.25, 0.5, 0.75, 1, 1.25, 1.5, 1.75, 2];
  self.getPlaybackRate = () => self.rate;
  self.setPlaybackRate = (r) => {
    const to = Math.min(2, Math.max(0.25, Math.round(r * 20) / 20));
    __yt.log.push(['rate', r, self.id]);
    if (to !== self.rate) { self.rate = to; setTimeout(() => opts.events.onPlaybackRateChange && opts.events.onPlaybackRateChange({ data: to, target: self }), 5); }
  };
  // what a video is called is known a moment after the video is handed over (__yt.knows, in ms), as with YouTube's; __yt.alias: by another id than it was asked for by
  self.getVideoData = () => { const k = performance.now() - self.since >= (__yt.knows || 0) && __net.videos[self.id]; return { video_id: __yt.alias || self.id, title: k ? k.title : '', author: k ? k.author : '' }; };
  __yt.players.push(self);
  __yt.made++;
  setTimeout(() => opts.events.onReady({ target: self }), __yt.slow || 20);      // __yt.slow: a player that takes its time, as YouTube's script does on a slow network
} };
"""

# Stands in for the network: what YouTube says of a link, the lyrics database
# and Wikidata. __net.down names what does not answer; __net.wait (a promise
# of the test's) holds the lyrics database's answers until it is kept;
# __net.loose makes the database answer a free search with every song that has
# any one of the words, as the real one answers with songs that are only
# something like what was asked for.
NET = r"""
window.__net = { log: [], down: {}, videos: %(videos)s, songs: %(songs)s, wd: %(wd)s };
__net.fetch = async (url) => {
  const u = new URL(url);
  __net.log.push(url);
  const low = (s) => String(s || '').toLowerCase();
  const all = (hay, words) => low(words).split(/\s+/).filter(Boolean).every((w) => low(hay).includes(w));
  await new Promise((r) => setTimeout(r, 15));
  if (u.hostname === 'www.youtube.com' && u.pathname === '/oembed') {
    if (__net.down.oembed) throw new Error('down');
    const v = new URL(u.searchParams.get('url')).searchParams.get('v');
    if (!__net.videos[v]) throw new Error('HTTP 404');
    return { title: __net.videos[v].title, author_name: __net.videos[v].author };
  }
  if (u.hostname === 'lrclib.net') {
    if (__net.down.lrclib) throw new Error('down');
    if (__net.wait) await __net.wait;
    if (u.pathname.startsWith('/api/get/')) {                                 // one recording, by its number
      const one = __net.songs.find((s) => String(s.id) === u.pathname.slice(9));
      if (__net.hold) await __net.hold;                                       // a promise of the test's: the answer waits for it
      if (!one) throw new Error('HTTP 404');
      return Object.assign({ hasWordSync: false, lyricsfile: null }, one, __net.other ? { id: __net.other } : {});
    }
    const q = u.searchParams.get('q'), tn = u.searchParams.get('track_name'), an = u.searchParams.get('artist_name');
    const any = (hay, words) => low(words).split(/\s+/).filter(Boolean).some((w) => low(hay).includes(w));
    return __net.songs.filter((s) => (q !== null ? (__net.loose ? any : all)(s.trackName + ' ' + s.artistName, q) : all(s.trackName, tn) && all(s.artistName, an || ''))).map((s) => Object.assign({}, s));
  }
  if (u.hostname === 'www.wikidata.org') {
    if (__net.down.wikidata) throw new Error('down');
    if (u.searchParams.get('action') === 'query') {
      const q = u.searchParams.get('srsearch').replace(/haswbstatement:\S+/g, '');
      return { query: { search: Object.keys(__net.wd).filter((id) => __net.wd[id].find && all(__net.wd[id].find, q)).map((title) => ({ title })) } };
    }
    if (__net.down.names && u.searchParams.get('props') === 'labels') throw new Error('down');
    const entities = {};
    for (const id of u.searchParams.get('ids').split('|')) if (__net.wd[id]) entities[id] = __net.wd[id].e;
    return { entities };
  }
  throw new Error('a request the test did not expect: ' + url);
};
window.__saved = [];
window.__kaTest = { YT: window.__YT, fetch: __net.fetch, onSave: (name, text) => { __saved.push([name, text]); }, blockMs: 300, lengthMs: 400 };
""" % {'videos': json.dumps(VIDEOS), 'songs': json.dumps(SONGS), 'wd': json.dumps(WIKIDATA)}

# What of the page lies over YouTube's player: every element laid out and in
# sight (as far as the boxes that clip it show it) that shares room with the
# player's box, and what a pointer meets at 25 places over it. Of a player
# scrolled partly out of its box, the part in sight is the one that counts.
ON_PLAYER = r"""(() => {
  const f = document.querySelector('#ka-ytbox iframe');
  if (!f) return ['no player'];
  const out = [];
  const shown = (e) => {
    let b = e.getBoundingClientRect();
    b = { left: b.left, top: b.top, right: b.right, bottom: b.bottom };
    // What <body> and <html> say of overflow is the window's, not a box of their own (the body here is no higher than 0).
    for (let a = e.parentElement; a && a !== document.body && a !== document.documentElement; a = a.parentElement) {
      const cs = getComputedStyle(a);
      if (cs.overflowX === 'visible' && cs.overflowY === 'visible') continue;
      const c = a.getBoundingClientRect();
      b = { left: Math.max(b.left, c.left), top: Math.max(b.top, c.top), right: Math.min(b.right, c.right), bottom: Math.min(b.bottom, c.bottom) };
    }
    return { left: Math.max(b.left, 0), top: Math.max(b.top, 0), right: Math.min(b.right, innerWidth), bottom: Math.min(b.bottom, innerHeight) };
  };
  const r = shown(f);
  r.width = r.right - r.left; r.height = r.bottom - r.top;
  if (r.width < 1 || r.height < 1) return ['the player is nowhere in sight'];
  for (const e of document.querySelectorAll('body *')) {
    if (e === f || e.contains(f) || !e.getClientRects().length) continue;
    const cs = getComputedStyle(e);
    if (cs.visibility !== 'visible') continue;
    const b = shown(e);
    if (b.right - b.left < 0.5 || b.bottom - b.top < 0.5) continue;
    if (b.left < r.right - 0.5 && r.left < b.right - 0.5 && b.top < r.bottom - 0.5 && r.top < b.bottom - 0.5) out.push(e.tagName + '#' + e.id + '.' + String(e.className).slice(0, 30));
  }
  for (let i = 0; i < 5; i++) for (let j = 0; j < 5; j++) {
    const x = r.left + r.width * (i + 0.5) / 5, y = r.top + r.height * (j + 0.5) / 5;
    if (x < 0 || y < 0 || x >= innerWidth || y >= innerHeight) continue;
    const hit = document.elementFromPoint(x, y);
    if (hit !== f) out.push('at ' + i + ',' + j + ': ' + (hit ? hit.tagName + '#' + hit.id : 'nothing'));
  }
  return out;
})()"""
PLAYER_BOX = "(r => [Math.round(r.width), Math.round(r.height)])(document.querySelector('#ka-ytbox iframe').getBoundingClientRect())"
PLAYER_SEEN = "(b => getComputedStyle(b).visibility === 'visible' && b.getClientRects().length > 0)(document.getElementById('ka-ytbox'))"
# How well a text reads on its ground: the contrast of two colours, the text's own see-through parts laid on the ground.
CONTRAST = r"""((sel, ground) => {
  const rgb = (s) => { const m = String(s).match(/[\d.]+/g).map(Number); return m.length >= 4 ? m : m.concat(1); };
  const lum = (c) => { const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }; return 0.2126 * f(c[0]) + 0.7152 * f(c[1]) + 0.0722 * f(c[2]); };
  const probe = document.createElement('span');
  probe.style.color = ground;
  document.body.append(probe);
  const g = rgb(getComputedStyle(probe).color);
  probe.remove();
  let worst = 99, who = '';
  for (const e of document.querySelectorAll(sel)) {
    if (!e.getClientRects().length || !e.textContent.trim()) continue;
    const cs = getComputedStyle(e);
    let op = 1;
    for (let a = e; a; a = a.parentElement) op *= Number(getComputedStyle(a).opacity);
    const c = rgb(cs.color);
    const al = c[3] * op;
    const mix = [0, 1, 2].map((i) => c[i] * al + g[i] * (1 - al));
    const a = lum(mix), b = lum(g);
    const ratio = (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
    if (ratio < worst) { worst = ratio; who = e.tagName + '#' + e.id + '.' + String(e.className).slice(0, 24); }
  }
  return [Math.round(worst * 100) / 100, who];
})"""


# The lines of the words have slid to where they go, and the one to look at is in the middle of their box.
AT_REST = """(() => { const l = document.querySelector('.ka-line.is-focus'), o = document.getElementById('ka-lines'); if (!l) return true;
  const to = /translateY\\((-?[\\d.]+)px\\)/.exec(o.style.transform), b = document.getElementById('ka-lyrics').getBoundingClientRect(), r = l.getBoundingClientRect();
  return !!to && Math.abs(new DOMMatrix(getComputedStyle(o).transform).f - to[1]) < 0.5 && Math.abs(r.top + r.bottom - b.top - b.bottom) < 4; })()"""


class Page:
    def __init__(self, ws, tid, ctx=None):
        self.ws = ws
        self.tid = tid
        self.ctx = ctx
        self.n = 0
        self.pending = {}
        self.errors = []
        self.name = ''

    async def call(self, method, params=None, timeout=60):
        self.n += 1
        i = self.n
        fut = asyncio.get_event_loop().create_future()
        self.pending[i] = fut
        await self.ws.send(json.dumps({'id': i, 'method': method, 'params': params or {}}))
        r = await asyncio.wait_for(fut, timeout)
        if 'error' in r:
            raise RuntimeError(f"{method}: {r['error']}")
        return r.get('result', {})

    async def pump(self):
        try:
            async for raw in self.ws:
                r = json.loads(raw)
                m = r.get('method')
                if m == 'Runtime.exceptionThrown':
                    d = r['params']['exceptionDetails']
                    self.errors.append(str(d.get('exception', {}).get('description') or d.get('text', ''))[:300])
                elif m == 'Runtime.consoleAPICalled' and r['params']['type'] == 'error':
                    self.errors.append(' '.join(str(a.get('value', a.get('description', ''))) for a in r['params']['args'])[:300])
                if 'id' in r and r['id'] in self.pending and not self.pending[r['id']].done():
                    self.pending[r['id']].set_result(r)
        except websockets.exceptions.ConnectionClosed:
            pass

    async def js(self, expr):
        r = await self.call('Runtime.evaluate', {'expression': f'(async () => JSON.stringify(await ({expr})))()',
                                                 'returnByValue': True, 'awaitPromise': True})
        if 'exceptionDetails' in r:
            raise RuntimeError(str(r['exceptionDetails'].get('exception', {}).get('description', r['exceptionDetails']))[:300])
        v = r.get('result', {}).get('value')
        return json.loads(v) if v is not None else None

    async def state(self):
        return await self.js('KA.inspect()')

    async def until(self, expr, timeout=8.0):
        """Wait until a JavaScript expression is true; give back whether it came true."""
        end = time.monotonic() + timeout
        while time.monotonic() < end:
            try:
                if await self.js(expr):
                    return True
            except RuntimeError:
                pass
            await asyncio.sleep(0.05)
        if os.environ.get('KA_WAITS'):
            print(f'      waited in vain, {timeout} s: {self.name}: {expr[:160]}')
        return False

    async def device(self, w, h, touch=False, dpr=1):
        await self.call('Emulation.setDeviceMetricsOverride', {'width': w, 'height': h, 'deviceScaleFactor': dpr, 'mobile': touch})
        await self.call('Emulation.setTouchEmulationEnabled', {'enabled': touch, 'maxTouchPoints': 5 if touch else 1})

    async def go(self, url):
        await self.call('Page.navigate', {'url': url})
        await asyncio.sleep(0.2)
        await self.until("document.readyState === 'complete' && typeof KA === 'object'", 15)

    async def shot(self, name):
        if not SHOTS:
            return
        os.makedirs(SHOTS, exist_ok=True)
        r = await self.call('Page.captureScreenshot', {'format': 'png'})
        with open(os.path.join(SHOTS, name + '.png'), 'wb') as f:
            f.write(base64.b64decode(r['data']))

    async def rect(self, selector):
        return await self.js(f"(e => {{ if (!e) return null; e.scrollIntoView({{ block: 'nearest', inline: 'nearest' }}); const r = e.getBoundingClientRect(); "
                             f"return [r.left, r.top, r.width, r.height]; }})(document.querySelector({json.dumps(selector)}))")

    async def reachable(self, selector):
        """Whether a person could put a finger on the element: on the screen
        (after scrolling to it) and not under anything else."""
        return await self.js(f"""(e => {{
          if (!e) return 'missing';
          e.scrollIntoView({{ block: 'nearest', inline: 'nearest' }});
          const r = e.getBoundingClientRect();
          if (r.width < 1 || r.height < 1) return 'no size';
          const x = r.left + r.width / 2, y = r.top + r.height / 2;
          if (x < 0 || y < 0 || x > innerWidth || y > innerHeight) return 'off the screen';
          const hit = document.elementFromPoint(x, y);
          return hit && (hit === e || e.contains(hit)) ? true : 'covered by ' + (hit ? hit.tagName + '#' + hit.id + '.' + hit.className : 'nothing');
        }})(document.querySelector({json.dumps(selector)}))""")

    async def click_on(self, selector):
        r = await self.rect(selector)
        if r is None:
            raise RuntimeError(f'{self.name}: nothing to click: {selector}')
        x, y = r[0] + r[2] / 2, r[1] + r[3] / 2
        await self.call('Input.dispatchMouseEvent', {'type': 'mouseMoved', 'x': x, 'y': y})
        await self.call('Input.dispatchMouseEvent', {'type': 'mousePressed', 'x': x, 'y': y, 'button': 'left', 'clickCount': 1, 'buttons': 1})
        await self.call('Input.dispatchMouseEvent', {'type': 'mouseReleased', 'x': x, 'y': y, 'button': 'left', 'clickCount': 1})
        await asyncio.sleep(0.05)

    async def key(self, key, code=None, vk=0, text=None):
        p = {'key': key, 'code': code or key, 'windowsVirtualKeyCode': vk, 'nativeVirtualKeyCode': vk}
        down = dict(p, type='keyDown')
        if text is not None:
            down['text'] = text
        await self.call('Input.dispatchKeyEvent', down)
        await self.call('Input.dispatchKeyEvent', dict(p, type='keyUp'))
        await asyncio.sleep(0.05)

    async def enter(self):
        await self.key('Enter', vk=13, text='\r')

    async def space(self):
        await self.key(' ', code='Space', vk=32, text=' ')

    async def type_into(self, selector, text):
        await self.js(f"(e => (e.focus(), e.select && e.select(), 1))(document.querySelector({json.dumps(selector)}))")
        await self.call('Input.insertText', {'text': text})

    async def type_keys(self, text):
        """Key by key, as fingers do, into whatever has the keyboard."""
        for ch in text:
            await self.call('Input.dispatchKeyEvent', {'type': 'keyDown', 'key': ch, 'text': ch})
            await self.call('Input.dispatchKeyEvent', {'type': 'keyUp', 'key': ch})
        await asyncio.sleep(0.05)

    async def text(self, selector):
        return await self.js(f"(e => e ? e.textContent.replace(/\\s+/g, ' ').trim() : null)(document.querySelector({json.dumps(selector)}))")

    async def shown(self, selector):
        """Whether the element is there and takes up room on the page."""
        return await self.js(f"(e => !!e && e.getClientRects().length > 0)(document.querySelector({json.dumps(selector)}))")

    async def blur(self):
        await self.js("(document.activeElement && document.activeElement.blur(), 1)")

    async def file(self, button, path, field='#ka-file'):
        """A file chosen by the button that asks for one (field: the page's input for such files)."""
        await self.call('Page.setInterceptFileChooserDialog', {'enabled': True})
        await self.click_on(button)
        doc = await self.call('DOM.getDocument')
        node = await self.call('DOM.querySelector', {'nodeId': doc['root']['nodeId'], 'selector': field})
        await self.call('DOM.setFileInputFiles', {'files': [os.path.normpath(path)], 'nodeId': node['nodeId']})
        await self.call('Page.setInterceptFileChooserDialog', {'enabled': False})
        await asyncio.sleep(0.3)

    # the stand-in player's clock, in the test's hands
    async def at(self, t, settle=0.5):
        """The video stands at t seconds, and the page has drawn it."""
        await self.js(f"(__yt.players[0].t = {t}, 1)")
        await self.until(f"Math.abs(KA.inspect().time - {t}) < 1e-6", 2)
        await asyncio.sleep(settle)

    async def focus_line(self):
        """The line in the middle of the words: its text, what it is doing, the dots lit, how it lies in its box, once the
        lines have slid to where they go (where they do not stand still in the middle in two seconds, it is told as it is)."""
        await self.until(AT_REST, 2)
        return await self.js("""(() => {
          const l = document.querySelector('.ka-line.is-focus'), box = document.getElementById('ka-lyrics').getBoundingClientRect();
          if (!l) return null;
          const r = l.getBoundingClientRect();
          return { text: [...l.querySelectorAll('.ka-w')].map(w => w.textContent).join(' ') || l.textContent.trim(), state: l.dataset.state || '', count: l.dataset.count || '',
            sung: l.querySelectorAll('.ka-w.is-sung').length, part: [...l.querySelectorAll('.ka-w')].map(w => w.style.getPropertyValue('--p')).filter(Boolean),
            mid: Math.abs((r.top + r.bottom) / 2 - (box.top + box.bottom) / 2), inside: r.top >= box.top - 1 && r.bottom <= box.bottom + 1 };
        })()""")


class Browser:
    def __init__(self):
        self.b = None
        self.pages = []

    async def start(self):
        info = json.loads(urllib.request.urlopen(f'http://127.0.0.1:{CDP}/json/version').read())
        ws = await websockets.connect(info['webSocketDebuggerUrl'], max_size=2 ** 26)
        self.b = Page(ws, 'browser')
        asyncio.ensure_future(self.b.pump())
        return self

    async def page(self, w=1440, h=900, name='page', touch=False, dpr=1, theme='dark', store=None, old=None, raw=None, how=None,
                   pre='', url=URL, motion=False, same_as=None):
        """A tab in a browser context of its own (a device of its own), or in
        that of another page (same_as: the same device, its storage kept)."""
        if same_as is None:
            ctx = (await self.b.call('Target.createBrowserContext', {'disposeOnDetach': True}))['browserContextId']
        else:
            ctx = same_as.ctx
        tgt = await self.b.call('Target.createTarget', {'url': 'about:blank', 'browserContextId': ctx, 'newWindow': True, 'width': w, 'height': h})
        ws = await websockets.connect(f"ws://127.0.0.1:{CDP}/devtools/page/{tgt['targetId']}", max_size=2 ** 26)
        p = Page(ws, tgt['targetId'], ctx)
        p.name = name
        asyncio.ensure_future(p.pump())
        await p.call('Runtime.enable')
        await p.call('Page.enable')
        await p.device(w, h, touch=touch, dpr=dpr)
        if motion:
            await p.call('Emulation.setEmulatedMedia', {'features': [{'name': 'prefers-reduced-motion', 'value': 'reduce'}]})
        src = BOXES + TUBE + NET
        if how:
            src += f"\nObject.assign(__yt.how, {json.dumps(how)});"
        if same_as is None:
            src += f"\ntry {{ if (!sessionStorage.getItem('ka-set')) {{ sessionStorage.setItem('ka-set', '1'); localStorage.setItem('kvot-theme', {json.dumps(theme)});"
            if store is not None:
                src += f" localStorage.setItem('karaoke.v2', {json.dumps(json.dumps(store))});"
            if raw is not None:
                src += f" localStorage.setItem('karaoke.v2', {json.dumps(raw)});"
            if old is not None:
                src += f" localStorage.setItem('kvot:karaoke-editor:v1', {json.dumps(json.dumps(old))});"
            src += " } } catch (e) {}"
        src += pre
        await p.call('Page.addScriptToEvaluateOnNewDocument', {'source': src})
        self.pages.append(p)
        if url:
            await p.go(url)
        return p

    async def close(self, p):
        try:
            await self.b.call('Target.closeTarget', {'targetId': p.tid})
        except Exception:
            pass
        if p in self.pages:
            self.pages.remove(p)

    async def end(self):
        ctxs = {p.ctx for p in self.pages if p.ctx}
        for p in list(self.pages):
            try:
                m = await asyncio.wait_for(p.js("typeof KA === 'object' && KA.test.missed.length ? KA.test.missed : null"), 5)
                if m:
                    missed.append((p.name, m))
                if p.errors:
                    check(f'{p.name}: nothing raised', p.errors, [])
                # on every page of every section: the player was in sight whenever it was handed a video or asked to play
                unseen = await asyncio.wait_for(p.js("typeof __yt === 'object' ? __yt.log.filter(l => ['load', 'cue', 'play'].includes(l[0]) && l[2] !== 'visible') : []"), 5)
                if unseen:
                    check(f'{p.name}: the player was in sight whenever it was handed a video', unseen, [])
            except Exception:
                pass   # a page that is gone
            await self.close(p)
        for c in ctxs:
            try:
                await self.b.call('Target.disposeBrowserContext', {'browserContextId': c})
            except Exception:
                pass
        await self.b.ws.close()


async def sing(p, v=LARKS, words='ok', by='link'):
    """A song picked by its link, and its words found (or not)."""
    await p.type_into('#ka-q', 'https://www.youtube.com/watch?v=' + v)
    await p.enter()
    await p.until("KA.inspect().view === 'stage'", 5)
    if words:
        if not await p.until(f"KA.inspect().words === {json.dumps(words)}", 8):
            raise RuntimeError(f'{p.name}: the words are {await p.js("KA.inspect().words")}, not {words}')
    return p


async def length_told(p):
    """A video that has played with its length untold (__yt.hold) tells it now."""
    await p.until('!!__yt.tell', 5)
    await p.js('(__yt.tell(), 1)')


async def paused(p, t=0.0):
    """The video stopped, at t."""
    await p.until("KA.inspect().play === 'playing'", 5)
    await p.js("(__yt.players[0].pauseVideo(), 1)")
    await p.until("KA.inspect().play === 'paused'", 3)
    await p.at(t)


def a_song(v=LARKS, **more):
    """A song as the page keeps it, with the test's words."""
    video = VIDEOS.get(v, {'title': 'A video', 'author': 'Somebody', 'd': 60})
    s = {'v': v, 'title': video['title'], 'by': video['author'], 'name': 'Morning Train', 'artist': 'The Larks', 'dur': video['d'], 'shift': 0,
         'lines': [{'t': t, 'text': x} for t, x in sorted(list(zip(TIMES, LINES)) + [(18, ''), (43, '')])], 'src': {'from': 'lrclib', 'id': 11, 'track': 'Morning Train', 'artist': 'The Larks', 'by': 'line'}, 'at': 1}
    s['orig'] = [dict(l) for l in s['lines']]
    s.update(more)
    return s


# An answer comes when the test lets it: YouTube's about a link (__late.on = true), or that of whatever has __late.on in its address.
LATE = r"""
window.__late = [];
{ const f = __kaTest.fetch; __kaTest.fetch = async (url) => { if (__late.on && String(url).includes(__late.on === true ? 'oembed' : __late.on)) await new Promise((r) => __late.push(r)); return f(url); }; }
"""


# ── start: the foyer ────────────────────────────────────────────────────────
async def start():
    br = await Browser().start()
    try:
        p = await br.page(name='start', pre=LATE)
        s = await p.state()
        check('the page opens in the foyer, in English, with nothing asked of anybody', [s['view'], s['lang'], await p.js("document.title"), await p.js("__net.log.length"), await p.js("__yt.made"),
              await p.js("!!document.querySelector('script[src*=\"youtube\"], iframe')")], ['start', 'en', 'Karaoke — kvot ab', 0, 0, False])
        check('the site’s header names the page, and the sign is lit', [await p.text('header .title'), await p.text('.ka-sign-word'), await p.shown('.ka-ball i'), await p.shown('#ka-stage')], ['Karaoke', 'KARAOKE', True, False])
        check('with YouTube’s terms and Google’s privacy policy to read, and where the words are from',
              [await p.text('#ka-credit'), await p.js("[...document.querySelectorAll('#ka-credit a')].map(a => a.href)")],
              ['The videos are played in YouTube’s own player: YouTube’s Terms of Service and Google’s Privacy Policy apply to it. The words are fetched from LRCLIB, and the search asks Wikidata. A music file you open is sent nowhere.',
               ['https://www.youtube.com/t/terms', 'https://policies.google.com/privacy', 'https://lrclib.net/']])
        check('no song sung yet: no list of them', [await p.shown('#ka-mine'), await p.shown('#ka-results'), await p.shown('#ka-songsbtn')], [False, False, False])
        await p.shot('start')
        await p.click_on('#ka-qgo')
        check('nothing typed: the page asks for something', await p.text('#ka-qnote'), 'Paste a link or type a song’s name first.')

        # a search
        await p.type_into('#ka-q', 'morning train')
        await p.enter()
        check('a song’s name is searched for', await p.until("KA.inspect().results !== null && !KA.inspect().busy", 5))
        asked = await p.js("__net.log.map(u => new URL(u)).map(u => [u.hostname, u.searchParams.get('action'), u.searchParams.get('srsearch') || u.searchParams.get('ids'), u.searchParams.get('origin')])")
        check('Wikidata is asked: among the entries with a video and a performer, then for those, then for the performers',
              asked, [['www.wikidata.org', 'query', 'haswbstatement:P1651 haswbstatement:P175 morning train', '*'], ['www.wikidata.org', 'wbgetentities', 'Q1|Q2', '*'], ['www.wikidata.org', 'wbgetentities', 'Q11|Q10', '*']])
        check('the videos found, the best known first, each with who sings it',
              [await p.text('#ka-results-h'), await p.js("[...document.querySelectorAll('#ka-reslist .ka-song-go')].map(b => [b.dataset.v, b.querySelector('.ka-song-name').textContent, b.querySelector('.ka-song-by').textContent])")],
              ['Music videos for “morning train”', [[COVER, 'Morning Train', 'The Wrens'], [LARKS, 'Morning Train', 'The Larks · 1976']]])
        check('and a way to YouTube’s own search for anything else', [await p.text('#ka-ytsearch'), await p.js("document.getElementById('ka-ytsearch').href"), await p.js("document.getElementById('ka-ytsearch').target")],
              ['Search YouTube for “morning train”', 'https://www.youtube.com/results?search_query=morning%20train', '_blank'])
        await p.shot('start-results')
        await p.type_into('#ka-q', 'zebra crossing')
        await p.enter()
        await p.until("!KA.inspect().busy && KA.inspect().results && !KA.inspect().results.length", 5)
        check('nothing found: said so, with what the search knows', [await p.text('#ka-results-h'), await p.text('#ka-qnote'), await p.shown('#ka-ytsearch')],
              ['No music video found for “zebra crossing”', 'The search knows the songs that Wikidata has a video for. Any other video opens by its link.', True])
        await p.js("(__net.down.wikidata = true, 1)")
        await p.type_into('#ka-q', 'slow song')
        await p.enter()
        await p.until("!KA.inspect().busy && KA.inspect().note", 5)
        check('a search that does not answer: a link still works, and the page says so', [await p.text('#ka-qnote'), await p.js("document.getElementById('ka-ytsearch').href")],
              ['The search did not answer. A link always works: find the video on YouTube and paste its link here.', 'https://www.youtube.com/results?search_query=slow%20song'])
        await p.js("(__net.down.wikidata = false, __net.down.names = true, 1)")
        await p.enter()
        await p.until("!KA.inspect().busy && KA.inspect().results && KA.inspect().results.length === 1", 5)
        check('the performers’ names not answered: the song is shown with what it is', await p.js("[...document.querySelectorAll('#ka-reslist .ka-song-go')].map(b => b.textContent)"), ['Slow Song2001'])
        await p.js("(__net.down.names = false, 1)")

        # a song chosen from the search
        await p.type_into('#ka-q', 'morning train')
        await p.enter()
        await p.until("!KA.inspect().busy && KA.inspect().results && KA.inspect().results.length === 2", 5)
        await p.js("(__net.log.length = 0, 1)")
        await p.click_on(f'#ka-reslist .ka-song-go[data-v="{LARKS}"]')
        check('a video chosen takes the stage and plays', [await p.until("KA.inspect().play === 'playing' && KA.inspect().words === 'ok'", 6), (await p.state())['view'], await p.shown('#ka-start')], [True, 'stage', False])
        lr = await p.js("__net.log.filter(u => u.includes('lrclib')).map(u => new URL(u).search)")
        check('its words are asked for by the song’s name and performer, as the search gave them', lr, ['?track_name=Morning+Train&artist_name=The+Larks'])
        check('the address names the song', await p.js("location.hash"), '#v=' + LARKS)
        await p.click_on('#ka-songsbtn')
        s = await p.state()
        check('“Another song” leads back: the video is stopped and the address is the page’s', [s['view'], s['play'], await p.js("location.hash"), await p.js("__yt.log.at(-1)[0]")], ['start', 'idle', '', 'stop'])
        check('the song is now among “Your songs”', [await p.shown('#ka-mine'), await p.js("[...document.querySelectorAll('#ka-minelist .ka-song-go')].map(b => [b.dataset.v, b.textContent])")], [True, [[LARKS, 'Morning TrainThe Larks']]])

        # a link
        await p.js("(__net.log.length = 0, __yt.log.length = 0, __late.on = true, 1)")
        await p.js(f"(q => {{ q.focus(); q.value = 'https://music.youtube.com/watch?v={PLAIN}&list=RDAMVM'; q.dispatchEvent(new ClipboardEvent('paste', {{ bubbles: true }})); return 1; }})(document.getElementById('ka-q'))")
        check('a link pasted is a song picked: no second press', [await p.until(f"KA.inspect().v === {json.dumps(PLAIN)}", 3), await p.js("document.getElementById('ka-q').value")], [True, ''])
        check('nothing is searched for then', await p.js("__net.log.filter(u => u.includes('wikidata')).length"), 0)
        await p.js("history.back()")
        check('the browser’s Back is “Another song”', [await p.until("KA.inspect().view === 'start'", 3), await p.js("location.hash")], [True, ''])
        check('the songs sung, the last one first', await p.js("[...document.querySelectorAll('#ka-minelist .ka-song-go')].map(b => b.dataset.v)"), [PLAIN, LARKS])
        await p.until('__late.length === 1', 3)
        await p.js("(__late.shift()(), __late.on = false, 1)")
        check('a song left at once, before anything was known of it, is in the list by the video’s name all the same',
              [await p.until("document.querySelector('#ka-minelist .ka-song-name').textContent !== " + json.dumps(PLAIN), 3), await p.js("[...document.querySelectorAll('#ka-minelist li:first-child .ka-song-go span')].map(s => s.textContent)")],
              [True, ['', 'The Wrens - Slow Song (Official Audio)', 'The Wrens']])
        await p.js("history.forward()")
        check('and Forward the song again, waiting for a press', [await p.until(f"KA.inspect().v === {json.dumps(PLAIN)}", 3), await p.until("KA.inspect().play === 'idle'", 3), await p.js("__yt.log.filter(l => l[0] === 'cue').length")], [True, True, 1])
        check('its words are found as it waits', [await p.until("KA.inspect().words === 'plain'", 4), await p.text('#ka-now')], [True, 'Slow Song · The Wrens'])
        await p.click_on('#ka-songsbtn')

        # a song taken off the list: asked about by the page
        await p.click_on(f'#ka-minelist [data-rm="{PLAIN}"]')
        check('taking a song off the list is asked about, by the page itself', [await p.until("document.getElementById('ka-ask').open", 2), await p.text('#ka-ask-title'), await p.text('#ka-ask-text'), await p.text('#ka-ask-no'),
              await p.text('#ka-ask-yes'), await p.js("document.activeElement.id"), await p.js("__boxes")],
              [True, 'Take “Slow Song” off your list?', 'Its words, as you have changed them, go with it.', 'Keep it', 'Take it off', 'ka-ask-no', 0])
        await p.enter()
        await asyncio.sleep(0.2)
        check('Enter keeps it', [await p.js("document.getElementById('ka-ask').open"), (await p.state())['songs']], [False, [PLAIN, LARKS]])
        await p.click_on(f'#ka-minelist [data-rm="{PLAIN}"]')
        await p.click_on('#ka-ask-yes')
        await asyncio.sleep(0.2)
        check('and yes takes it off, for good', [(await p.state())['songs'], await p.js("JSON.parse(localStorage.getItem('karaoke.v2')).songs.map(s => s.v)")], [[LARKS], [LARKS]])

        # a song named in the address
        q = await br.page(name='address', url=URL + '#v=' + LARKS)
        check('a song named in the address is on the stage at once', [await q.until("KA.inspect().words === 'ok'", 6), (await q.state())['view'], (await q.state())['v']], [True, 'stage', LARKS])
        check('it waits for a press: a page may not start a video unasked', [await q.until("KA.inspect().play === 'idle'", 3), await q.js("__yt.log.filter(l => l[0] === 'load').length"), await q.js("__yt.log.find(l => l[0] === 'cue')")], [True, 0, ['cue', LARKS, 'visible', 0]])
        await q.click_on('#ka-playbtn')
        check('and plays when asked', await q.until("KA.inspect().play === 'playing'", 3))
        r = await br.page(name='bad address', url=URL + '#v=nonsense')
        check('an address that names no video is the foyer', [(await r.state())['view'], await r.js("__yt.made")], ['start', 0])
        for label, text in [('the id alone', LARKS), ('a short link', 'youtu.be/' + LARKS + '?t=10'), ('a link among other words', 'here: https://www.youtube.com/watch?v=' + LARKS + ' !')]:
            await r.type_into('#ka-q', text)
            await r.enter()
            check(f'a video opens by {label}', await r.until(f"KA.inspect().v === {json.dumps(LARKS)}", 3))
            await r.click_on('#ka-songsbtn')
        check('no box of the browser’s own was shown', [await p.js("__boxes"), await q.js("__boxes"), await r.js("__boxes")], [0, 0, 0])
    finally:
        await br.end()


# ── sing: the words in time ─────────────────────────────────────────────────
async def sing_section():
    br = await Browser().start()
    try:
        p = await br.page(name='sing')
        await sing(p)
        check('the video plays in a player of YouTube’s that sets no cookie, made with the page’s wishes',
              await p.js("(o => [o.host, o.playerVars.playsinline, o.playerVars.rel, o.playerVars.fs, o.playerVars.hl, o.playerVars.origin, o.width, o.height])(__yt.players[0].opts)"),
              ['https://www.youtube-nocookie.com', 1, 0, 0, 'en', ORIGIN, '100%', '100%'])
        check('it was handed the video in sight, at its start', await p.js("__yt.log.find(l => l[0] === 'load')"), ['load', LARKS, 'visible', 0])
        asked = await p.js("__net.log.map(u => new URL(u)).map(u => u.hostname + u.pathname + (u.hostname === 'lrclib.net' ? u.search : ''))")
        check('YouTube is asked what the video is called, the database for the words of that song', asked, ['www.youtube.com/oembed', 'lrclib.net/api/search?track_name=Morning+Train&artist_name=The+Larks'])
        s = await p.state()
        check('the words are found: eight lines to sing and a break between the verses', [s['words'], s['lines'], s['rows'], await p.js("document.querySelectorAll('.ka-line').length"), await p.js("document.querySelectorAll('.ka-line-break').length")], ['ok', 10, 9, 9, 1])
        check('of the recordings found, the one of the video’s length', [await p.js("KA.song().src"), await p.js("KA.song().lines[0]"), s['found']], [{'from': 'lrclib', 'id': 11, 'track': 'Morning Train', 'artist': 'The Larks', 'dur': 60, 'chosen': False, 'by': 'line'}, {'t': 5, 'text': LINES[0]}, 2])
        check('the sign says what is on, and under the controls whose words they are', [await p.text('#ka-now'), await p.text('#ka-wordsby-text'), await p.shown('#ka-otherwords')], ['Morning Train · The Larks', 'Words: Morning Train · The Larks, from LRCLIB', True])
        check('the song is kept in this browser, with its words', [await p.until("(s => !!s && s.songs.length === 1 && s.songs[0].lines.length === 10)(JSON.parse(localStorage.getItem('karaoke.v2')))", 3),
              await p.js("(s => [s.v, s.title, s.name, s.src.id])(JSON.parse(localStorage.getItem('karaoke.v2')).songs[0])")], [True, [LARKS, 'The Larks - Morning Train (Official Video)', 'Morning Train', 11]])

        await paused(p, 1)
        f = await p.focus_line()
        check('before the song the first line waits in the middle of the screen', [f['text'], f['state'], f['count'], f['sung'], f['mid'] < 2, f['inside']], [LINES[0], 'up', '', 0, True, True])
        check('the lines to come are under it, the next one plainest', await p.js("[...document.querySelectorAll('.ka-line')].slice(1, 4).map(l => [l.classList.contains('is-next'), l.dataset.far])"), [[True, '1'], [True, '2'], [True, '3']])
        await p.at(3.5)
        f = await p.focus_line()
        check('it is counted in: two dots left at a second and a half before', [f['count'], await p.js("[...document.querySelectorAll('.ka-line.is-focus .ka-dots i')].map(i => getComputedStyle(i).boxShadow !== 'none')"), await p.shown('.ka-line.is-focus .ka-dots')], ['2', [True, True, False], True])
        await p.at(4.6)
        check('then one', (await p.focus_line())['count'], '1')
        await p.at(5.0)
        f = await p.focus_line()
        check('as it begins the dots are gone and nothing is sung yet', [f['state'], f['count'], f['sung'], await p.shown('.ka-line.is-focus .ka-dots')], ['now', '', 0, False])
        seen = []
        for t in (5.4, 6.0, 6.6, 7.2):
            await p.at(t, settle=0.35)
            f = await p.focus_line()
            seen.append((f['sung'], float(f['part'][0].rstrip('%')) if f['part'] else -1))
        check('the line fills word by word as it is sung: more words full each time, one of them part full', [all(b[0] >= a[0] for a, b in zip(seen, seen[1:])), seen[-1][0] > seen[0][0], all(0 <= x[1] <= 100 for x in seen)], [True, True, True])
        check('a word is filled from the left by a colour of its own', await p.js("(w => [getComputedStyle(w).backgroundClip || getComputedStyle(w).webkitBackgroundClip, getComputedStyle(w).backgroundImage.includes('linear-gradient')])(document.querySelector('.ka-line.is-focus .ka-w'))"), ['text', True])
        await p.shot('sing-line')
        await p.at(8.05)
        f = await p.focus_line()
        check('the next line takes its place, and the one sung is dimmed above it', [f['text'], f['state'], f['mid'] < 2, await p.js("document.querySelector('.ka-line').classList.contains('is-past')")], [LINES[1], 'now', True, True])
        await p.at(17.9)
        f = await p.focus_line()
        check('at a verse’s end its last line stays, sung', [f['text'], f['state'], f['sung']], [LINES[3], 'done', 4])
        await p.at(22)
        f = await p.focus_line()
        check('a long silence is a break in the song', [f['text'], f['state'], f['mid'] < 2], ['♪ ♪ ♪', 'break', True])
        await p.shot('sing-break')
        await p.at(28.2)
        f = await p.focus_line()
        check('three seconds before the next verse its first line, counted in', [f['text'], f['state'], f['count']], [LINES[4], 'up', '2'])
        await p.at(50)
        f = await p.focus_line()
        check('after the last line it stays, sung', [f['text'], f['state']], [LINES[7], 'done'])

        # the controls
        await p.blur()
        check('the clock and the place in the song', [await p.text('#ka-time'), await p.text('#ka-dur'), await p.js("document.getElementById('ka-seek').value")], ['0:50', '1:00', '833'])
        await p.click_on('#ka-playbtn')
        check('the button plays', [await p.until("KA.inspect().play === 'playing'", 2), await p.js("document.getElementById('ka-playbtn').getAttribute('aria-label')")], [True, 'Pause'])
        await p.click_on('#ka-playbtn')
        check('and pauses', [await p.until("KA.inspect().play === 'paused'", 2), await p.js("document.getElementById('ka-playbtn').getAttribute('aria-label')")], [True, 'Play'])
        await p.blur()
        await p.space()
        check('so does the space bar', await p.until("KA.inspect().play === 'playing'", 2))
        await p.space()
        check('both ways', await p.until("KA.inspect().play === 'paused'", 2))
        await p.at(20)
        await p.key('ArrowRight', vk=39)
        await p.key('ArrowLeft', vk=37)
        await p.key('ArrowLeft', vk=37)
        check('the arrows move five seconds', [await p.until("Math.abs(KA.inspect().time - 15) < 1e-6", 2), await p.js("__yt.log.filter(l => l[0] === 'seek').slice(-3)")], [True, [['seek', 25], ['seek', 20], ['seek', 15]]])
        await p.js("(s => { s.value = '500'; s.dispatchEvent(new Event('input', { bubbles: true })); s.dispatchEvent(new Event('change', { bubbles: true })); return 1; })(document.getElementById('ka-seek'))")
        check('the slider moves in the song', [await p.until("Math.abs(KA.inspect().time - 30) < 1e-6", 2), await p.until("document.getElementById('ka-time').textContent === '0:30'", 2)], [True, True])
        await p.click_on('#ka-againbtn')
        check('“From the start” plays from the start', [await p.until("KA.inspect().play === 'playing'", 2), await p.js("__yt.log.filter(l => l[0] === 'seek').at(-1)"), (await p.state())['time'] < 2], [True, ['seek', 0], True])
        await p.js("(v => { v.value = '35'; v.dispatchEvent(new Event('input', { bubbles: true })); return 1; })(document.getElementById('ka-vol'))")
        check('the music is turned down in the player', [await p.js("__yt.players[0].vol"), await p.js("__yt.players[0].muted"), (await p.state())['vol']], [35, False, 35])
        await p.js("(v => { v.value = '0'; v.dispatchEvent(new Event('input', { bubbles: true })); return 1; })(document.getElementById('ka-vol'))")
        check('and off', [await p.js("__yt.players[0].vol"), await p.js("__yt.players[0].muted")], [0, True])
        await p.js("(v => { v.value = '80'; v.dispatchEvent(new Event('input', { bubbles: true })); return 1; })(document.getElementById('ka-vol'))")

        # the words sooner and later
        await paused(p, 6)
        check('the words are in time as they are found', await p.text('#ka-shiftval'), 'Words ±0.0 s')
        for _ in range(3):
            await p.click_on('#ka-later')
        check('“+” moves every line later', [await p.text('#ka-shiftval'), (await p.state())['shift'], await p.js("KA.rowsNow()[0].t0"), await p.js("KA.song().lines[0].t")], ['Words +0.3 s', 0.3, 5.3, 5])
        await p.at(5.2)
        check('and the line follows: not yet begun where it had', (await p.focus_line())['state'], 'up')
        for _ in range(5):
            await p.click_on('#ka-sooner')
        check('“−” sooner', [await p.text('#ka-shiftval'), await p.js("KA.rowsNow()[0].t0")], ['Words −0.2 s', 4.8])
        await p.at(4.9)
        check('and the line is sung sooner', (await p.focus_line())['state'], 'now')
        await p.click_on('#ka-later')
        await p.click_on('#ka-later')

        # bigger words
        box0 = await p.js(PLAYER_BOX)
        size0 = await p.js("parseFloat(getComputedStyle(document.querySelector('.ka-line')).fontSize)")
        await p.click_on('#ka-sizebtn')
        await asyncio.sleep(0.5)
        box1 = await p.js(PLAYER_BOX)
        size1 = await p.js("parseFloat(getComputedStyle(document.querySelector('.ka-line')).fontSize)")
        f = await p.focus_line()
        check('“Bigger words” gives the words the room and the video less of it', [size1 > size0 * 1.2, box1[1] < box0[1], box1[0] >= 200 and box1[1] >= 200, f['mid'] < 2, (await p.state())['big'],
              await p.js("document.getElementById('ka-sizebtn').getAttribute('aria-pressed')")], [True, True, True, True, True, 'true'])
        await p.shot('sing-big')
        await p.click_on('#ka-sizebtn')

        # the end
        await p.js("(__yt.speed = 40, __yt.players[0].t = 44, __yt.players[0].playVideo(), 1)")
        check('the song ends', await p.until("KA.inspect().play === 'ended'", 6))
        await p.js("(__yt.speed = 1, 1)")
        check('with a bravo, and what to do next', [await p.shown('#ka-encore'), await p.text('.ka-bravo'), await p.shown('#ka-lyrics'), await p.js("document.querySelectorAll('#ka-confetti i').length"), await p.js(ON_PLAYER)], [True, 'Bravo!', False, 36, []])
        await p.shot('sing-end')
        await p.click_on('#ka-encore-again')
        check('“Once more” plays it from the start', [await p.until("KA.inspect().play === 'playing'", 2), (await p.state())['time'] < 2, await p.shown('#ka-encore'), await p.shown('#ka-lyrics')], [True, True, False, True])
        await p.js("(__yt.speed = 40, __yt.players[0].t = 44, 1)")
        await p.until("KA.inspect().play === 'ended'", 6)
        await p.js("(__yt.speed = 1, 1)")
        await p.click_on('#ka-encore-other')
        check('“Another song” leads to the foyer', (await p.state())['view'], 'start')

        # a browser that wants a press first
        b = await br.page(name='blocked', how={LARKS: 'block', PLAIN: 'silent'})
        await sing(b)
        check('a video refused its sound: the page asks for a press', [await b.until("KA.inspect().play === 'blocked'", 3), await b.shown('#ka-blocked'), await b.text('#ka-blocked'),
              await b.js("getComputedStyle(document.getElementById('ka-playbtn')).animationName"), await b.js(ON_PLAYER)], [True, True, 'Press play to start.', 'ka-pulse', []])
        await b.js(f"(__yt.how[{json.dumps(LARKS)}] = 'play', 1)")
        await b.click_on('#ka-blocked')
        check('and plays when it gets one', [await b.until("KA.inspect().play === 'playing'", 2), await b.shown('#ka-blocked')], [True, False])
        await b.click_on('#ka-songsbtn')
        await sing(b, PLAIN, words='plain')
        check('one refused without a word: taken as refused after a moment', await b.until("KA.inspect().play === 'blocked'", 3))

        # videos that do not play
        e = await br.page(name='errors', how={LOCKED: 'error150', GONE: 'error100'})
        await sing(e, LOCKED, words=None)
        check('a video that may not play outside YouTube: said so, with a way to it there', [await e.until("KA.inspect().play === 'failed'", 3), (await e.state())['fail'], await e.text('#ka-wordsmsg-text'),
              await e.shown('#ka-msg-yt'), await e.js("document.getElementById('ka-msg-yt').href"), await e.js("document.getElementById('ka-msg-yt').target"), await e.shown('#ka-lyrics')],
              [True, 150, 'This video cannot be played here: its owner does not let it play outside YouTube. Another upload of the song may work.', True, 'https://www.youtube.com/watch?v=' + LOCKED, '_blank', False])
        check('the player keeps its own word on it: nothing of the page’s over it', await e.js(ON_PLAYER), [])
        await e.click_on('#ka-songsbtn')
        await sing(e, GONE, words=None)
        check('a video that is not there', [await e.until("KA.inspect().play === 'failed'", 3), await e.text('#ka-wordsmsg-text')], [True, 'This video is not there: it may be private, or removed.'])
        await e.click_on('#ka-songsbtn')
        await sing(e, LARKS)
        check('the next song plays', await e.until("KA.inspect().play === 'playing'", 3))
        n = await br.page(name='no player', pre="\nwindow.__kaTest.YT = { Player: function () { throw new Error('no player'); } };")
        await sing(n, LARKS, words=None)
        check('YouTube’s player not loading: said so, with a way to try again', [await n.until("KA.inspect().play === 'failed'", 3), (await n.state())['fail'], await n.text('#ka-wordsmsg-text'), await n.shown('#ka-msg-retry')],
              [True, -1, 'YouTube’s player did not load. Check the connection, and whether something blocks youtube.com.', True])
        n.errors.clear()
        check('no box of the browser’s own was shown', [await p.js("__boxes"), await b.js("__boxes"), await e.js("__boxes")], [0, 0, 0])
    finally:
        await br.end()


# ── words: found, or not ────────────────────────────────────────────────────
async def words():
    br = await Browser().start()
    try:
        p = await br.page(name='words')
        await sing(p, PLAIN, words='plain')
        check('words found without times: said so, with the way to time them', [await p.text('#ka-wordsmsg-text'), await p.js("['ka-msg-time', 'ka-msg-find', 'ka-msg-own', 'ka-msg-retry'].filter(id => !document.getElementById(id).hidden)"),
              await p.js("KA.song().lines"), await p.text('#ka-wordsby-text'), await p.shown('#ka-lyrics')],
              ['The words are here, but nothing says when each line is sung.', ['ka-msg-time', 'ka-msg-find'], [{'t': None, 'text': 'Slow and low'}, {'t': None, 'text': 'Easy does it'}, {'t': None, 'text': 'Home we go'}], 'Words: Slow Song · The Wrens, from LRCLIB', False])
        await p.shot('words-plain')
        await p.click_on('#ka-songsbtn')

        # a video called by the song's name alone, put up by somebody else, and more than twice as long as the song's recording
        await sing(p, BARE)
        check('a video that names no performer is taken for the song of its name, whatever its length: many a video has more in it than the song',
              [await p.js("(s => [s.src.id, s.src.dur, s.src.chosen])(KA.song())"), await p.js("__net.log.filter(u => u.includes('lrclib')).slice(-3).map(u => new URL(u).search)")],
              [[31, 20, False], ['?track_name=Harbour+Lights&artist_name=Songs+For+Everyone', '?q=Songs+For+Everyone+Harbour+Lights', '?q=Harbour+Lights']])
        await p.click_on('#ka-songsbtn')

        await sing(p, NONE, words='none')
        check('no words found: said so, with two ways on', [await p.text('#ka-wordsmsg-text'), await p.js("['ka-msg-time', 'ka-msg-find', 'ka-msg-own', 'ka-msg-retry'].filter(id => !document.getElementById(id).hidden)"), await p.text('#ka-now'), await p.text('#ka-wordsby-text')],
              ['No words were found for this video.', ['ka-msg-find', 'ka-msg-own'], 'Somebody - Unknown Thing · Somebody', ''])
        check('the database was asked by performer and name, then freely', await p.js("__net.log.filter(u => u.includes('lrclib')).slice(-2).map(u => new URL(u).search)"),
              ['?track_name=Unknown+Thing&artist_name=Somebody', '?q=Somebody+Unknown+Thing'])
        await p.until("KA.inspect().play === 'playing'", 3)
        await p.click_on('#ka-msg-find')
        check('“Search for the words” asks by hand, in a dialog, the video waiting out of sight', [await p.until("document.getElementById('ka-pick').open", 2), await p.js("document.getElementById('ka-wq').value"), await p.until("KA.inspect().play === 'paused'", 2),
              await p.js(PLAYER_SEEN), await p.text('#ka-wqnote')], [True, 'Unknown Thing Somebody', True, False, 'Nothing found. Try the song’s name alone, or write the words yourself.'])
        await p.type_into('#ka-wq', 'morning train')
        await p.enter()
        await p.until("document.querySelectorAll('#ka-wlist .ka-song-go').length === 3", 3)
        check('what the database has, each with how long it is, when its first line comes, whose it is, and whether it is timed',
              await p.js("[...document.querySelectorAll('#ka-wlist .ka-song-go')].map(b => [b.querySelector('.ka-song-name').textContent, b.querySelector('.ka-song-by').textContent, b.querySelector('.ka-tag').textContent]).sort()"),
              sorted([['Morning Train', '1:00 · first line at 0:05 · The Larks · First', 'timed'], ['Morning Train', '1:15 · first line at 0:15 · The Larks · Live at the Station', 'timed'],
                      ['Morning Train', '0:58 · first line at 0:06 · The Wrens · Covers', 'timed']]))
        await p.shot('words-pick')
        await p.js("[...document.querySelectorAll('#ka-wlist .ka-song-go')].find(b => b.textContent.includes('Covers')).click()")
        check('one chosen: its words are the song’s, and the video plays on in sight', [await p.until("KA.inspect().words === 'ok'", 2), await p.js("document.getElementById('ka-pick').open"), await p.js("KA.song().lines.map(l => l.text)"),
              await p.until("KA.inspect().play === 'playing'", 2), await p.js(PLAYER_SEEN), await p.js("document.getElementById('ka-ask').open"), await p.text('#ka-wordsby-text')],
              [True, False, ['Up at four', 'Out the door', ''], True, True, False,
               'Words: Morning Train · The Wrens, from LRCLIB. They are timed to a recording 0:18 longer than this video: if they come at the wrong moment, press “First line now” as the first line is sung.'])
        check('the song keeps the video’s name until somebody names it', await p.text('#ka-now'), 'Morning Train · The Wrens')
        await p.click_on('#ka-songsbtn')

        # a database that does not answer
        await p.js("(__net.down.lrclib = true, 1)")
        await sing(p, LARKS, words='failed')
        check('the database not answering: said so, with a way to try again', [await p.text('#ka-wordsmsg-text'), await p.js("['ka-msg-time', 'ka-msg-find', 'ka-msg-own', 'ka-msg-retry'].filter(id => !document.getElementById(id).hidden)")],
              ['The words could not be fetched: the lyrics database did not answer.', ['ka-msg-own', 'ka-msg-retry']])
        await p.js("(__net.down.lrclib = false, 1)")
        await p.click_on('#ka-msg-retry')
        check('“Try again” finds them', [await p.until("KA.inspect().words === 'ok'", 4), (await p.state())['rows']], [True, 9])
        await p.click_on('#ka-songsbtn')

        # YouTube not saying what a video is called
        q = await br.page(name='no oembed', pre="\n__net.down.oembed = true; __yt.knows = 600;")
        await sing(q, LARKS)
        check('YouTube not answering about the link: the player knows the title once it has the video, and the words are found by it', [(await q.state())['rows'], await q.js("KA.song().title")], [9, 'The Larks - Morning Train (Official Video)'])

        # a database that calls a track by the song and, in brackets, by a film called the same
        named = "[document.getElementById('ka-now').textContent, document.querySelector('.ka-line-card .ka-card-name').textContent, document.title, document.getElementById('ka-wordsby-text').textContent]"
        listed = "[...document.querySelectorAll('#ka-minelist .ka-song-name')].map(e => e.textContent)"
        said = ['Lamplight · The Larks', 'Lamplight', 'Lamplight — Karaoke', 'Words: Lamplight · The Larks, from LRCLIB, timed word by word']
        r = await br.page(name='said twice', pre="\nfor (const [id, name] of [[41, 'Lamplight [From “Lamplight”]'], [42, 'Lamplight (Lamplight)']]) __net.songs.find((s) => s.id === id).trackName = name;")
        await sing(r, WORDS)
        check('a song whose name the database says twice is called by it once: over the show, on the card before the singing, in the window’s title, and where it says whose words they are', await r.js(named), said)
        await r.click_on('#ka-otherwords')
        await r.until("document.querySelectorAll('#ka-wlist .ka-song-go').length === 2", 3)
        check('and in the list of other words, which are asked for by the name said once', [await r.js("document.getElementById('ka-wq').value"), await r.js("[...document.querySelectorAll('#ka-wlist .ka-song-name')].map(e => e.textContent)")], ['Lamplight The Larks', ['Lamplight', 'Lamplight']])
        await close_dialog(r, '#ka-pick')
        await r.click_on('#ka-songsbtn')
        await r.until("(JSON.parse(localStorage.getItem('karaoke.v2') || '{}').songs || []).some(s => s.src)", 3)
        check('and in the list of songs, and so it is kept', [await r.js(listed), await r.js("JSON.parse(localStorage.getItem('karaoke.v2')).songs.map(s => [s.name, s.src.track])")], [['Lamplight'], [['Lamplight', 'Lamplight']]])
        twice = 'Lamplight (Lamplight)'
        k = await br.page(name='kept twice', store={'songs': [lamp_song(name=twice, src={'from': 'lrclib', 'id': 42, 'track': twice, 'artist': 'The Larks', 'by': 'line'}), a_song(COVER, name='Train (Train)', artist='The Wrens')]})
        check('a song kept by such a name is called by it once from the start; a name that somebody has typed is as it was typed', await k.js(listed), ['Lamplight', 'Train (Train)'])
        await k.click_on(f'#ka-minelist .ka-song-go[data-v="{WORDS}"]')
        await k.until("KA.inspect().words === 'ok' && KA.inspect().play === 'playing'", 3)
        check('and so it is on the stage, with nothing asked', [await k.js(named), await k.js("__net.log.length")], [[*said[:3], 'Words: Lamplight · The Larks, from LRCLIB'], 0])

        # a song sung before
        await p.js("(__net.log.length = 0, 1)")
        await p.click_on(f'#ka-minelist .ka-song-go[data-v="{LARKS}"]')
        check('a song sung before has its words at once, and nothing is asked', [await p.until("KA.inspect().words === 'ok' && KA.inspect().play === 'playing'", 3), await p.js("__net.log.length")], [True, 0])

        # other words
        await paused(p, 6)
        await p.click_on('#ka-otherwords')
        await p.until("document.querySelectorAll('#ka-wlist .ka-song-go').length === 2", 3)
        check('“Other words…” asks the database by the song’s name', [await p.js("document.getElementById('ka-wq').value"), await p.js("__net.log.at(-1).split('?')[1]")], ['Morning Train The Larks', 'q=Morning+Train+The+Larks'])
        await p.js("[...document.querySelectorAll('#ka-wlist .ka-song-go')].find(b => b.textContent.includes('Station')).click()")
        check('the other recording’s words replace the ones nobody has changed, unasked', [await p.until("KA.song().src.id === 12", 2), await p.js("KA.song().lines[0].t"), await p.js("document.getElementById('ka-ask').open")], [True, 15, False])
        await p.js("(KA.song().lines[0].text = 'Up at seven', 1)")
        await p.click_on('#ka-otherwords')
        await p.until("document.querySelectorAll('#ka-wlist .ka-song-go').length === 2", 3)
        await p.js("[...document.querySelectorAll('#ka-wlist .ka-song-go')].find(b => b.textContent.includes('First')).click()")
        check('words that somebody has changed are asked about first, by the page itself', [await p.until("document.getElementById('ka-ask').open", 2), await p.text('#ka-ask-title'), await p.text('#ka-ask-yes'), await p.text('#ka-ask-no'), await p.js("__boxes")],
              [True, 'Replace the words you have changed?', 'Replace them', 'Keep mine', 0])
        await p.click_on('#ka-ask-no')
        await asyncio.sleep(0.2)
        check('“Keep mine” keeps them', [await p.js("KA.song().src.id"), await p.js("KA.song().lines[0].text")], [12, 'Up at seven'])
        await p.click_on('#ka-otherwords')
        await p.until("document.querySelectorAll('#ka-wlist .ka-song-go').length === 2", 3)
        await p.js("[...document.querySelectorAll('#ka-wlist .ka-song-go')].find(b => b.textContent.includes('First')).click()")
        await p.until("document.getElementById('ka-ask').open", 2)
        await p.click_on('#ka-ask-yes')
        check('and yes replaces them', [await p.until("KA.song().src.id === 11", 2), await p.js("KA.song().lines[0]"), (await p.state())['edited']], [True, {'t': 5, 'text': LINES[0]}, False])
        await p.js("(__net.down.lrclib = true, 1)")
        await p.click_on('#ka-otherwords')
        await p.type_into('#ka-wq', 'slow song')
        await p.enter()
        check('the database not answering a search by hand', [await p.until("document.getElementById('ka-wqnote').textContent.length > 0 && !document.getElementById('ka-wqgo').disabled", 3), await p.text('#ka-wqnote')], [True, 'The lyrics database did not answer.'])
        await p.click_on('#ka-pick-own')
        check('“Write your own instead” opens an empty sheet', [await p.until("document.getElementById('ka-paste').open", 2), await p.js("document.getElementById('ka-pick').open"), await p.js("document.getElementById('ka-pastetext').value"), await p.js("document.getElementById('ka-paste-ok').disabled")], [True, False, '', True])
        check('no box of the browser’s own was shown', [await p.js("__boxes"), await q.js("__boxes")], [0, 0])
    finally:
        await br.end()


# ── sync: the words against the video's own time ────────────────────────────
async def sync():
    br = await Browser().start()
    # which recording's words the song has had, one after the other
    ids = "\nwindow.__ids = []; setInterval(() => { try { const s = KA.song(); const id = s && s.src ? s.src.id : null; if (__ids[__ids.length - 1] !== id) __ids.push(id); } catch (e) {} }, 15);"
    took = "(s => [s.src.id, s.src.dur, s.src.chosen, s.lines.find(l => l.text).t])(KA.song())"
    whose = 'Words: Night Bus · The Larks, from LRCLIB'
    note = 'They are timed to a recording 1:00 shorter than this video: if they come at the wrong moment, press “First line now” as the first line is sung.'
    sync_btn = "(b => [b.disabled, b.textContent, b.title])(document.getElementById('ka-syncbtn'))"
    try:
        # a video with a minute of film before the song, and the song in two recordings
        p = await br.page(name='sync', pre=ids)
        await sing(p, INTRO)
        await p.until("KA.inspect().play === 'playing'", 3)
        await p.until("__ids.length > 1", 1)
        check('a song in two recordings: the one as long as the video is taken, though the database names the other first', [await p.js('__ids'), await p.js(took), await p.text('#ka-wordsby-text')],
              [[None, 22], [22, 120, False, 65], whose])
        await p.click_on('#ka-otherwords')
        await p.until("document.getElementById('ka-pick').open", 2)
        check('“Other words” lists both, the video’s first and marked, each with its length and when its first line comes',
              await p.js("[...document.querySelectorAll('#ka-wlist .ka-song-go')].map(b => [b.querySelector('.ka-song-by').textContent, b.querySelector('.ka-tag').textContent, b.querySelector('.ka-tag').className])"),
              [['2:00 · first line at 1:05 · The Larks · The Videos', 'the video’s length', 'ka-tag is-timed is-fit'], ['1:00 · first line at 0:05 · The Larks · Second', 'timed', 'ka-tag is-timed']])
        await p.shot('sync-pick')
        await p.js("[...document.querySelectorAll('#ka-wlist .ka-song-go')].find(b => b.textContent.includes('Second')).click()")
        await p.until("KA.song().src.id === 21", 2)
        check('the other one, chosen by hand, is kept, and the page says what is the matter with its times', [await p.js(took), await p.text('#ka-wordsby-text'), await p.shown('#ka-otherwords'), await p.shown('#ka-undo')],
              [[21, 60, True, 5], whose + '. ' + note, True, False])

        # the first line now
        await paused(p, 65.0)
        check('“First line now” is there to be pressed, and says what it is for', await p.js(sync_btn), [False, 'First line now', 'Press as the first line is sung: all the words move to fit'])
        await p.shot('sync-before')
        await p.click_on('#ka-syncbtn')
        st = await p.state()
        check('pressed as the first line is sung, it moves every line by as much: that line is the one on, and the rest follow it',
              [st['shift'], st['focus'], st['state'], await p.text('#ka-shiftval'), await p.js("KA.rowsNow().slice(0, 4).map(r => r.t0)"), await p.js("KA.song().shift"), (await p.focus_line())['text']],
              [60, 1, 'now', 'Words +60.0 s', [0, 65, 68, 71], 60, LINES[0]])
        check('with a minute before it now, the song begins with a silence, and its name in it', [await p.js("KA.rowsNow()[0].kind"), await p.text('.ka-line-card .ka-card-name'), await p.js("document.querySelectorAll('.ka-line').length === KA.rowsNow().length")], ['break', 'Night Bus', True])
        check('the line under the controls says what was done, with a way back', [await p.text('#ka-wordsby-text'), await p.shown('#ka-undo'), await p.text('#ka-undo'), await p.shown('#ka-otherwords'), await p.reachable('#ka-undo')],
              ['The words now start at 1:05.', True, 'Undo', False, True])
        await p.shot('sync-after')
        await p.click_on('#ka-undo')
        check('Undo puts the words back where they were', [(await p.state())['shift'], await p.text('#ka-shiftval'), await p.shown('#ka-undo'), await p.text('#ka-wordsby-text'), await p.shown('#ka-otherwords')],
              [0, 'Words ±0.0 s', False, whose + '. ' + note, True])
        await p.js("(__yt.players[0].t = 70, __yt.players[0].playVideo(), 1)")
        await p.until("KA.inspect().play === 'playing'", 2)
        # by the video's own time before the press and after it: the page's clock runs on by itself for at most 0.6 s, and the
        # words move by whole tenths, so that the line may be about to begin for a moment more
        before = await p.js("__yt.players[0].t")
        await p.click_on('#ka-syncbtn')
        after = await p.js("__yt.players[0].t")
        begun = await p.until("(s => s.focus === 1 && s.state === 'now')(KA.inspect())", 2)
        st = await p.state()
        check('while the video plays it takes the moment of the press', [before - 5.06 <= st['shift'] <= after - 5 + 0.66, bool(begun), await p.shown('#ka-undo')], [True, True, True])

        # a step, and a step held
        await p.click_on('#ka-later')
        moved = await p.state()
        check('a press of + after it is a tenth of a second, and the way back is gone: the words are where somebody put them',
              [round(moved['shift'] - st['shift'], 2), await p.shown('#ka-undo'), await p.text('#ka-wordsby-text'), await p.shown('#ka-otherwords')], [0.1, False, whose, True])
        r = await p.rect('#ka-later')
        x, y = r[0] + r[2] / 2, r[1] + r[3] / 2
        await p.call('Input.dispatchMouseEvent', {'type': 'mouseMoved', 'x': x, 'y': y})
        await p.call('Input.dispatchMouseEvent', {'type': 'mousePressed', 'x': x, 'y': y, 'button': 'left', 'clickCount': 1, 'buttons': 1})
        await asyncio.sleep(1.0)
        await p.call('Input.dispatchMouseEvent', {'type': 'mouseReleased', 'x': x, 'y': y, 'button': 'left', 'clickCount': 1})
        await asyncio.sleep(0.3)
        held = (await p.state())['shift']
        await asyncio.sleep(0.3)
        still = (await p.state())['shift']
        await p.click_on('#ka-later')
        after = (await p.state())['shift']
        check('+ held down goes on, a tenth at a time, and stops when it is let go; the press after it is one step again',
              [0.5 <= round(held - moved['shift'], 1) <= 1.5, round(still - held, 2), round(after - still, 2)], [True, 0, 0.1])
        # the press that a hold ends with: counted by the page's own events, since a count of steps over a second is no exact number
        await p.js("(document.getElementById('ka-sooner').dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, button: 0 })), 1)")
        await asyncio.sleep(0.7)
        check('the press that ends a hold adds no step of its own, and a press with no hold before it is one step',
              await p.js("(b => { const at = () => KA.song().shift; const a = at(); b.dispatchEvent(new PointerEvent('pointerup', { bubbles: true })); const c = at(); b.dispatchEvent(new MouseEvent('click', { bubbles: true })); const d = at();"
                         " b.dispatchEvent(new MouseEvent('click', { bubbles: true })); return [Math.round((c - a) * 10), Math.round((d - c) * 10), Math.round((at() - d) * 10)]; })(document.getElementById('ka-sooner'))"), [0, 0, -1])
        check('what was moved and what was chosen are kept with the song',
              await p.until("(s => !!s && Math.abs(s.songs[0].shift - KA.song().shift) < 1e-9 && s.songs[0].shift > 65 && s.songs[0].src.id === 21 && s.songs[0].src.chosen === true && s.songs[0].src.dur === 60)(JSON.parse(localStorage.getItem('karaoke.v2')))", 3))
        # the recording of the video's length chosen by hand: it is timed to the video, and the shift goes with the words it was for
        await p.click_on('#ka-otherwords')
        await p.until("document.getElementById('ka-pick').open", 2)
        await p.js("[...document.querySelectorAll('#ka-wlist .ka-song-go')].find(b => b.textContent.includes('The Videos')).click()")
        await p.until("KA.song().src.id === 22", 2)
        fitted = [await p.js(took), (await p.state())['shift'], await p.text('#ka-shiftval'), await p.text('#ka-wordsby-text')]
        await p.click_on('#ka-later')
        await p.click_on('#ka-otherwords')
        await p.until("document.getElementById('ka-pick').open", 2)
        await p.js("[...document.querySelectorAll('#ka-wlist .ka-song-go')].find(b => b.textContent.includes('Second')).click()")
        await p.until("KA.song().src.id === 21", 2)
        check('the recording of the video’s length, chosen by hand, starts unmoved: it is timed to the video; another keeps what the words were moved by',
              [fitted, await p.js(took), (await p.state())['shift']], [[[22, 120, True, 65], 0, 'Words ±0.0 s', whose], [21, 60, True, 5], 0.1])
        check('no box of the browser’s own was shown', await p.js("__boxes"), 0)
        await br.close(p)

        # a song named in the address waits for a press, and a video that waits tells no length
        p = await br.page(name='sync idle', pre=ids, url=URL + '#v=' + INTRO)
        await p.until("KA.inspect().view === 'stage' && KA.inspect().words === 'ok'", 6)
        before = [await p.js(took), (await p.state())['play'], (await p.state())['dur']]
        await p.click_on('#ka-playbtn')
        changed = await p.until("KA.song().src.id === 22", 5)
        await p.until("__ids[__ids.length - 1] === 22", 1)
        check('a song named in the address: the words taken while the video waits are changed for the right recording’s when it is started',
              [before, changed, await p.js('__ids'), await p.js(took)], [[[21, 60, False, 5], 'idle', 0], True, [None, 21, 22], [22, 120, False, 65]])
        await br.close(p)

        # the video's length known late
        p = await br.page(name='sync late', pre="\n__yt.hold = true;" + ids)
        await sing(p, INTRO)
        await p.until("__ids[__ids.length - 1] === 21", 5)
        await length_told(p)
        changed = await p.until("KA.song().src.id === 22", 5)
        await p.until("__ids[__ids.length - 1] === 22", 1)
        check('a video that tells its length late: the words are the first recording’s until it does, and then the page takes those of the video’s length by itself',
              [changed, await p.js('__ids'), await p.js(took), (await p.state())['shift'], await p.text('#ka-wordsby-text'), (await p.state())['words']], [True, [None, 21, 22], [22, 120, False, 65], 0, whose, 'ok'])
        await br.close(p)

        p = await br.page(name='sync late, asking', pre="\n__yt.hold = true; __net.wait = new Promise((r) => { __net.go = r; });" + ids)
        await sing(p, INTRO, words=None)
        await p.until("__net.log.some(u => u.includes('lrclib.net'))", 5)
        await length_told(p)
        await p.until("KA.inspect().dur > 0", 5)
        await p.js('(__net.go(), 1)')
        await p.until("__ids.length > 1", 5)
        await asyncio.sleep(0.4)
        check('a length that comes while the database is being asked is the one its answers are ranked by', [await p.js('__ids'), await p.js(took)], [[None, 22], [22, 120, False, 65]])
        await br.close(p)

        p = await br.page(name='sync late, moved', pre="\n__yt.hold = true;" + ids)
        await sing(p, INTRO)
        await p.until("KA.inspect().play === 'playing'", 3)
        await p.click_on('#ka-later')
        early = (await p.state())['dur']
        await length_told(p)
        await p.until("KA.inspect().dur > 0", 5)
        await asyncio.sleep(0.5)
        check('words that somebody has moved meanwhile are left as they are, with a word about their times, which a step does not mend',
              [early, await p.js('__ids'), await p.js(took), (await p.state())['shift'], await p.text('#ka-wordsby-text')], [0, [None, 21], [21, 60, False, 5], 0.1, whose + '. ' + note])
        await br.close(p)

        p = await br.page(name='sync late, chosen', pre="\n__yt.hold = true;" + ids)
        await sing(p, INTRO)
        await p.until("KA.inspect().play === 'playing'", 3)
        await p.click_on('#ka-otherwords')
        await p.until("document.getElementById('ka-pick').open", 2)
        await p.js("[...document.querySelectorAll('#ka-wlist .ka-song-go')].find(b => b.textContent.includes('Second')).click()")
        early = [(await p.state())['dur'], await p.js("KA.song().src.chosen")]
        await length_told(p)
        await p.until("KA.inspect().dur > 0", 6)
        await asyncio.sleep(0.5)
        check('and so are words that somebody chose: the page says what is the matter with their times, and leaves it at that',
              [early, await p.js('__ids'), await p.js(took), await p.text('#ka-wordsby-text')], [[0, True], [None, 21], [21, 60, True, 5], whose + '. ' + note])
        await br.close(p)

        # a video that nothing starts but a press
        p = await br.page(name='sync blocked', how={INTRO: 'block'}, pre="\n__yt.late = 200;" + ids)
        await sing(p, INTRO)
        await p.until("KA.inspect().play === 'blocked'", 3)
        before = [await p.js(took), await p.js("document.getElementById('ka-syncbtn').disabled"), (await p.state())['dur']]
        await p.click_on('#ka-playbtn')
        changed = await p.until("KA.song().src.id === 22", 5)
        await p.until("__ids[__ids.length - 1] === 22", 1)
        check('a video that the browser lets nobody start but by a press tells no length before it: the right recording’s words are taken once it plays',
              [before, changed, await p.js('__ids'), await p.js(took), (await p.state())['play']], [[[21, 60, False, 5], True, 0], True, [None, 21, 22], [22, 120, False, 65], 'playing'])
        await br.close(p)

        # when there is nothing for it to do
        p = await br.page(name='sync off', store={'songs': [a_song()]}, url=URL + '#v=' + LARKS)
        await p.until("KA.inspect().view === 'stage' && KA.inspect().words === 'ok'", 5)
        off = [(await p.state())['play'], await p.js("document.getElementById('ka-syncbtn').disabled")]
        await p.click_on('#ka-playbtn')
        await p.until("KA.inspect().play === 'playing'", 3)
        off += [await p.js("document.getElementById('ka-syncbtn').disabled"), await p.text('#ka-wordsby-text')]
        await p.click_on('#ka-editbtn')
        await asyncio.sleep(0.4)
        await p.click_on('#ka-tapbtn')
        await p.until("KA.inspect().tap === true", 2)
        off += [await p.js("document.getElementById('ka-syncbtn').disabled")]
        await p.key('Escape', vk=27)
        await p.until("KA.inspect().tap === false", 2)
        off += [await p.js("document.getElementById('ka-syncbtn').disabled")]
        check('the button is off before the video has played, on while it plays (a song kept before the page knew of recordings’ lengths says nothing of them), off while the lines are timed by ear, and on again after',
              off, ['idle', True, False, 'Words: Morning Train · The Larks, from LRCLIB', True, False])
        await br.close(p)
        p = await br.page(name='sync plain')
        await sing(p, PLAIN, words='plain')
        await p.until("KA.inspect().play === 'playing'", 3)
        check('and off where no line has a time', await p.js("document.getElementById('ka-syncbtn').disabled"), True)
        await br.close(p)

        # the version without the singer keeps its own
        p = await br.page(name='sync alt', store={'songs': [a_song(LARKS, alt={'v': KARA, 'title': '', 'shift': 0}, useAlt=True)]})
        await p.click_on(f'#ka-minelist .ka-song-go[data-v="{LARKS}"]')
        await paused(p, 7.0)
        await p.click_on('#ka-syncbtn')
        mine = [await p.js("[KA.song().alt.shift, KA.song().shift]"), (await p.state())['shift'], (await p.state())['on']]
        await p.click_on('#ka-undo')
        check('with the version without the singer on, it is that version’s words that move, and come back', [mine, await p.js("[KA.song().alt.shift, KA.song().shift]")], [[[2, 0], 2, KARA], [0, 0]])
        await br.close(p)

        # in Swedish
        p = await br.page(name='sync sv', store={'lang': 'sv', 'songs': [a_song(INTRO, name='Night Bus', src={'from': 'lrclib', 'id': 21, 'track': 'Night Bus', 'artist': 'The Larks', 'dur': 60, 'chosen': True})]})
        await p.click_on(f'#ka-minelist .ka-song-go[data-v="{INTRO}"]')
        await paused(p, 65.0)
        sv = [await p.js(sync_btn), await p.text('#ka-wordsby-text')]
        await p.click_on('#ka-syncbtn')
        sv += [await p.text('#ka-wordsby-text'), await p.text('#ka-undo'), await p.text('#ka-shiftval')]
        check('all of it in Swedish', sv, [[False, 'Första raden nu', 'Tryck när första raden sjungs: hela texten flyttas så att den stämmer'],
              'Text: Night Bus · The Larks, från LRCLIB. Den är tidsatt efter en inspelning som är 1:00 kortare än den här videon: kommer den vid fel tillfälle, tryck på ”Första raden nu” när första raden sjungs.',
              'Texten börjar nu vid 1:05.', 'Ångra', 'Text +60,0 s'])
        await br.close(p)
    finally:
        await br.end()


# ── edit: the words changed ─────────────────────────────────────────────────
async def edit():
    br = await Browser().start()
    tmp = tempfile.mkdtemp(prefix='katest')
    try:
        p = await br.page(name='edit', store={'songs': [a_song()]})
        await p.click_on(f'#ka-minelist .ka-song-go[data-v="{LARKS}"]')
        await paused(p, 6)
        await p.click_on('#ka-editbtn')
        check('“Change the words” opens the words beside the show', [await p.shown('#ka-edit'), await p.js("document.querySelectorAll('#ka-rows .ka-row').length"), await p.js("document.getElementById('ka-editbtn').getAttribute('aria-pressed')"),
              await p.js("(a => a[0] >= a[1])([document.getElementById('ka-edit').getBoundingClientRect().left, document.getElementById('ka-show').getBoundingClientRect().right])"), await p.js(ON_PLAYER)], [True, 10, 'true', True, []])
        check('each line with its time and its words; the song’s name and whose it is', [await p.js("[...document.querySelectorAll('#ka-rows .ka-row')].slice(0, 5).map(r => [r.querySelector('.ka-row-t').value, r.querySelector('.ka-row-text').value])"),
              await p.js("[document.getElementById('ka-name').value, document.getElementById('ka-artist').value]")],
              [[['0:05.00', LINES[0]], ['0:08.00', LINES[1]], ['0:11.00', LINES[2]], ['0:14.00', LINES[3]], ['0:18.00', '']], ['Morning Train', 'The Larks']])
        check('the line being sung is marked there', await p.js("[...document.querySelectorAll('#ka-rows .ka-row.is-now')].map(r => r.dataset.i)"), ['0'])
        check('every row’s buttons say what they do, and a field is of a size a phone does not zoom into',
              [await p.js("[...document.querySelectorAll('#ka-rows .ka-row:nth-child(2) button')].map(b => b.getAttribute('aria-label'))"), await p.js("[...document.querySelectorAll('#ka-rows .ka-row:nth-child(2) input')].map(i => i.getAttribute('aria-label'))"),
               await p.js("Math.min(...[...document.querySelectorAll('#ka-edit input')].map(i => parseFloat(getComputedStyle(i).fontSize)))") >= 16],
              [['Play from line 2', 'Line 2 begins now', 'Add a line after line 2', 'Remove line 2'], ['When line 2 begins', 'The words of line 2'], True])
        await p.shot('edit')

        # other words on a line: key by key
        await p.js("(i => (i.focus(), i.select(), 1))(document.querySelector('#ka-rows .ka-row:nth-child(1) .ka-row-text'))")
        await p.type_keys('Up at nine and still in bed')
        f = await p.focus_line()
        check('a line written over is sung with the new words, at its old time', [f['text'], await p.js("KA.song().lines[0]"), await p.js("document.activeElement.classList.contains('ka-row-text')"),
              await p.js("document.querySelector('#ka-rows .ka-row:nth-child(1) .ka-row-text').value")], ['Up at nine and still in bed', {'t': 5, 'text': 'Up at nine and still in bed'}, True, 'Up at nine and still in bed'])
        check('the page says that the words are changed, and offers the original', [await p.text('#ka-wordsby-text'), await p.shown('#ka-origbtn'), (await p.state())['edited']], ['Words: Morning Train · The Larks, from LRCLIB (changed by you)', True, True])

        # a time typed
        await p.js("(i => (i.focus(), i.select(), 1))(document.querySelector('#ka-rows .ka-row:nth-child(2) .ka-row-t'))")
        await p.type_keys('0:09,5')
        await p.enter()
        check('a time typed with a comma is read', [await p.js("KA.song().lines[1].t"), await p.js("document.querySelector('#ka-rows .ka-row:nth-child(2) .ka-row-t').value"), await p.js("KA.rowsNow()[1].t0")], [9.5, '0:09.50', 9.5])
        await p.js("(i => (i.focus(), i.select(), 1))(document.querySelector('#ka-rows .ka-row:nth-child(2) .ka-row-t'))")
        await p.type_keys('soon')
        await p.enter()
        check('what is no time is marked, and the line keeps the time it had', [await p.js("document.querySelector('#ka-rows .ka-row:nth-child(2) .ka-row-t').getAttribute('aria-invalid')"), await p.text('#ka-editnote'), await p.js("KA.song().lines[1].t")], ['true', 'A time is written like 1:23.45.', 9.5])
        await p.js("(i => (i.focus(), i.select(), 1))(document.querySelector('#ka-rows .ka-row:nth-child(2) .ka-row-t'))")
        await p.type_keys('12.5')
        await p.enter()
        check('a line given a later time moves to its place among the lines', [await p.js("KA.song().lines.slice(0, 4).map(l => l.t)"), await p.js("KA.song().lines[2].text"), await p.js("[...document.querySelectorAll('#ka-rows .ka-row-t')].slice(0, 4).map(i => i.value)"),
              await p.js("document.activeElement.closest('.ka-row').dataset.i")], [[5, 11, 12.5, 14], LINES[1], ['0:05.00', '0:11.00', '0:12.50', '0:14.00'], '3'])      # and Enter goes on to the next

        # "now", a line added, a line removed
        await p.at(12.34)
        await p.click_on('#ka-rows .ka-row:nth-child(2) .ka-row-now')
        check('“begins now” gives a line the moment the video stands at', [await p.js("KA.song().lines[1]"), await p.js("document.querySelector('#ka-rows .ka-row:nth-child(2) .ka-row-t').value")], [{'t': 12.34, 'text': LINES[2]}, '0:12.34'])
        await p.click_on('#ka-rows .ka-row:nth-child(1) .ka-row-add')
        check('a line added comes between its neighbours, to be written at once', [await p.js("KA.song().lines.length"), await p.js("KA.song().lines[1]"), await p.js("document.activeElement.classList.contains('ka-row-text') && document.activeElement.closest('.ka-row').dataset.i")], [11, {'t': 8.67, 'text': ''}, '1'])
        await p.type_keys('Five more minutes')
        check('and is sung once it has words', await p.js("KA.rowsNow().slice(0, 2).map(r => [r.t0, r.text])"), [[5, 'Up at nine and still in bed'], [8.67, 'Five more minutes']])
        await p.click_on('#ka-rows .ka-row:nth-child(2) .ka-row-del')
        check('a line removed is gone', [await p.js("KA.song().lines.length"), await p.js("KA.song().lines[1].text")], [10, LINES[2]])
        await p.click_on('#ka-rows .ka-row:nth-child(4) .ka-row-go')
        check('“Play from line” plays from a moment before it', [await p.until("KA.inspect().play === 'playing'", 2), await p.js("__yt.log.filter(l => l[0] === 'seek').at(-1)")], [True, ['seek', 13.4]])
        await paused(p, 6)
        await p.type_into('#ka-name', 'Evening Train')
        await p.type_into('#ka-artist', 'Me')
        check('the song is named as its singer likes', [await p.text('#ka-now'), await p.js("[KA.song().name, KA.song().artist]")], ['Evening Train · Me', ['Evening Train', 'Me']])

        # the original
        await p.click_on('#ka-origbtn')
        check('going back to the original is asked about, by the page itself', [await p.until("document.getElementById('ka-ask').open", 2), await p.text('#ka-ask-title'), await p.text('#ka-ask-text'), await p.js("__boxes")],
              [True, 'Go back to the original words?', 'What you have changed in the words and their times is dropped.', 0])
        await p.click_on('#ka-ask-no')
        await asyncio.sleep(0.2)
        check('“Keep mine” keeps them', await p.js("KA.song().lines[0].text"), 'Up at nine and still in bed')
        await p.click_on('#ka-origbtn')
        await p.until("document.getElementById('ka-ask').open", 2)
        await p.click_on('#ka-ask-yes')
        await asyncio.sleep(0.2)
        check('yes gives the words as they were found', [await p.js("JSON.stringify(KA.song().lines) === JSON.stringify(KA.song().orig)"), await p.js("KA.song().lines.length"), await p.shown('#ka-origbtn'), await p.text('#ka-wordsby-text'),
              await p.js("document.querySelector('#ka-rows .ka-row:nth-child(1) .ka-row-text').value")], [True, 10, False, 'Words: Morning Train · The Larks, from LRCLIB', LINES[0]])

        # new words, a whole text at once
        await p.click_on('#ka-pastebtn')
        check('“New words…” opens the words as a text, a line each', [await p.until("document.getElementById('ka-paste').open", 2), await p.js("document.getElementById('ka-pastetext').value"), await p.text('#ka-pastecount'), await p.js(PLAYER_SEEN)],
              [True, '\n'.join(LINES), '8 lines, as the song has: each keeps its time.', False])
        mine = ['Out of bed and on my feet', 'Coffee first and then the street', 'Morning hums and morning glows', 'Everybody knows my name', 'Up at ten and out again', 'Same old song, another rain', 'Evening hums and evening glows', 'Everybody knows my name']
        await p.type_into('#ka-pastetext', '\n'.join(mine) + '\n\n')
        check('as many lines as the song has: the page says that each keeps its time', await p.text('#ka-pastecount'), '8 lines, as the song has: each keeps its time.')
        await p.click_on('#ka-paste-ok')
        await asyncio.sleep(0.2)
        check('and they do: other words, the same times, the stops between the verses kept', [await p.js("document.getElementById('ka-paste').open"), await p.js("KA.song().lines.map(l => l.t)"), await p.js("KA.song().lines.filter(l => l.text).map(l => l.text)"), (await p.state())['rows'], (await p.state())['words']],
              [False, [5, 8, 11, 14, 18, 30, 33, 36, 39, 43], mine, 9, 'ok'])
        await p.shot('edit-own')
        await p.click_on('#ka-pastebtn')
        await p.type_into('#ka-pastetext', 'One\nTwo\nThree')
        check('fewer lines: the page says how many, and how many the song has', await p.text('#ka-pastecount'), '3 lines; the song has 8.')
        await p.click_on('#ka-paste-ok')
        await asyncio.sleep(0.2)
        check('they have no times, and are not shown until they have', [await p.js("KA.song().lines"), (await p.state())['words'], await p.text('#ka-editnote'), await p.text('#ka-wordsmsg-text'),
              await p.js("[...document.querySelectorAll('#ka-rows .ka-row')].map(r => [r.classList.contains('is-untimed'), r.querySelector('.ka-row-t').value, r.querySelector('.ka-row-t').placeholder])")],
              [[{'t': None, 'text': 'One'}, {'t': None, 'text': 'Two'}, {'t': None, 'text': 'Three'}], 'plain', '3 lines have no time yet, and are not shown until they have.', 'The words are here, but nothing says when each line is sung.',
               [[True, '', 'no time']] * 3])

        # timed by ear
        await p.click_on('#ka-tapbtn')
        check('“Time the lines” plays the song from its start, with the first line on the button', [await p.until("KA.inspect().tap && KA.inspect().play === 'playing'", 3), (await p.state())['tapAt'], await p.js("__yt.log.filter(l => l[0] === 'seek').at(-1)"),
              await p.text('#ka-tap-note'), await p.text('#ka-tapnow'), await p.text('#ka-tapbtn'), await p.js("document.activeElement.id"), await p.js("[...document.querySelectorAll('#ka-rows .ka-row.is-tap')].map(r => r.dataset.i)"), await p.shown('#ka-wordsmsg')],
              [True, 0, ['seek', 0], 'The song plays. Press Space, or the button, the moment each line begins. Backspace goes back a line, Esc ends.', 'NowOne', 'Done timing', 'ka-tapnow', ['0'], False])
        await p.shot('edit-tap')
        await p.js("(__yt.players[0].t = 4.0, 1)")
        await asyncio.sleep(0.3)
        await p.space()
        t0 = await p.js("KA.song().lines[0].t")
        check('a press of the space bar gives the line the moment, and the next line is on the button', [4.0 <= t0 <= 4.6, (await p.state())['tapAt'], await p.text('#ka-tapnow'), await p.js("document.querySelector('#ka-rows .ka-row:nth-child(1) .ka-row-t').value") == await p.js("KA_MODEL.shortStamp(KA.song().lines[0].t)"),
              (await p.state())['rows']], [True, 1, 'NowTwo', True, 1])
        await p.js("(__yt.players[0].t = 9.0, 1)")
        await asyncio.sleep(0.3)
        await p.click_on('#ka-tapnow')
        t1 = await p.js("KA.song().lines[1].t")
        check('so does the button', [9.0 <= t1 <= 9.6, (await p.state())['tapAt'], (await p.state())['rows']], [True, 2, 2])
        await p.js("(__yt.players[0].t = 14.0, 1)")
        await asyncio.sleep(0.3)
        await p.space()
        check('the last line timed ends it', [await p.until("!KA.inspect().tap", 2), 14.0 <= (await p.js("KA.song().lines[2].t")) <= 14.6, (await p.state())['words'], (await p.state())['rows'], await p.text('#ka-tapbtn'), await p.shown('#ka-tap'), await p.text('#ka-editnote')],
              [True, True, 'ok', 3, 'Time the lines', False, ''])
        check('the song is the singer’s own now', [(await p.state())['edited'], await p.text('#ka-wordsby-text')], [True, 'Words: Morning Train · The Larks, from LRCLIB (changed by you)'])
        # timed again from the middle: Esc ends it, and a stale time further on is dropped
        await p.js("(document.querySelector('#ka-rows .ka-row:nth-child(2) .ka-row-text').focus(), 1)")
        await p.click_on('#ka-tapbtn')
        await p.until("KA.inspect().tap", 2)
        check('with every line timed, timing starts at the line last in hand, a little before it', [(await p.state())['tapAt'], abs(await p.js("__yt.log.filter(l => l[0] === 'seek').at(-1)[1]") - max(0, t0 - 4)) < 0.005], [1, True])
        await p.js("(__yt.players[0].t = 20.0, 1)")
        await asyncio.sleep(0.3)
        await p.space()
        await p.key('Escape', vk=27)
        check('Esc ends it; a line further on that would begin before the one just timed has no time any more', [(await p.state())['tap'], 20.0 <= (await p.js("KA.song().lines[1].t")) <= 20.6, await p.js("KA.song().lines[2].t"), await p.text('#ka-editnote')],
              [False, True, None, '1 line has no time yet, and is not shown until it has.'])

        # files
        await p.click_on('#ka-savebtn')
        check('“Save…” offers the song and the words (a video’s music is not the page’s to save), in a menu by the button and off the player', [await p.until("document.getElementById('ka-savemenu').matches(':popover-open')", 2), await p.js(OFFERED),
              await p.js("(m => m[0] >= m[1] - 1)([document.getElementById('ka-savemenu').getBoundingClientRect().top, document.getElementById('ka-savebtn').getBoundingClientRect().bottom])"), await p.js(ON_PLAYER)], [True, ['A link to it', 'The song', 'The words'], True, []])
        await p.click_on('#ka-save-song')
        await p.click_on('#ka-savebtn')
        await p.click_on('#ka-save-lrc')
        saved = await p.js("__saved")
        song_file = json.loads(saved[0][1])
        check('the song is saved as a file that names it', [saved[0][0], song_file['kvotKaraoke'], song_file['song']['v'], song_file['song']['name'], [l['text'] for l in song_file['song']['lines']], await p.js("document.getElementById('ka-savemenu').matches(':popover-open')")],
              ['me-evening-train.json', 2, LARKS, 'Evening Train', ['One', 'Two', 'Three'], False])
        check('the words as LRC', [saved[1][0], saved[1][1].split('\n')[:3], saved[1][1].count('\n')], ['me-evening-train.lrc', ['[ti:Evening Train]', '[ar:Me]', '[length:1:00]'], 6])
        lrc_path = os.path.join(tmp, 'words.lrc')
        with open(lrc_path, 'w', encoding='utf-8') as f:
            f.write('[00:02.00] From a file\n[00:04.50] Line two\n')
        await p.file('#ka-openwords', lrc_path)
        check('a file of timed words opened: they are the song’s', [await p.js("KA.song().lines"), (await p.state())['rows'], (await p.state())['v']], [[{'t': 2, 'text': 'From a file'}, {'t': 4.5, 'text': 'Line two'}], 2, LARKS])
        bad_path = os.path.join(tmp, 'bad.json')
        with open(bad_path, 'w', encoding='utf-8') as f:
            f.write('{"neither": 1}')
        await p.file('#ka-openwords', bad_path)
        check('a file that is neither is said to be so, and changes nothing', [await p.text('#ka-editnote'), await p.js("KA.song().lines.length")], ['That file is no song of this page’s, and holds no words.', 2])
        song_path = os.path.join(tmp, 'song.json')
        with open(song_path, 'w', encoding='utf-8') as f:
            f.write(saved[0][1])
        await p.click_on('#ka-edit-close')
        check('the editor closes', [await p.shown('#ka-edit'), await p.js("document.getElementById('ka-editbtn').getAttribute('aria-pressed')")], [False, 'false'])
        await p.click_on('#ka-songsbtn')

        # in the foyer: a song file, the first version's file, words alone
        q = await br.page(name='files')
        await q.file('#ka-openfile', song_path)
        check('a song file opened in the foyer is on the stage, waiting, with its words and name', [await q.until("KA.inspect().view === 'stage'", 3), (await q.state())['v'], await q.text('#ka-now'), await q.js("KA.song().lines.map(l => l.text)"),
              await q.until("KA.inspect().play === 'idle'", 2), await q.js("__net.log.length")], [True, LARKS, 'Evening Train · Me', ['One', 'Two', 'Three'], True, 0])
        await q.click_on('#ka-songsbtn')
        await q.file('#ka-openfile', os.path.join(ROOT, 'karaoke', 'karaoke-editor-state-femman.json'))
        kept = json.load(open(os.path.join(ROOT, 'karaoke', 'karaoke-editor-state-femman.json'), encoding='utf-8'))
        check('the file that this page’s first version wrote opens as a song', [await q.until("KA.inspect().view === 'stage'", 3), (await q.state())['v'], (await q.state())['lines'], (await q.state())['rows'] > 20, (await q.state())['words'], await q.text('#ka-wordsby-text')],
              [True, kept['videoId'], len(kept['lyricRows']), True, 'ok', 'Your own words'])
        await q.click_on('#ka-songsbtn')
        await q.file('#ka-openfile', lrc_path)
        check('words alone need a song first: said so', [(await q.state())['view'], await q.text('#ka-qnote')], ['start', 'That file holds words but no video. Pick the song first, then open the file under “Change the words”.'])
        other = json.loads(saved[0][1])
        other['song']['lines'] = [{'t': 3, 'text': 'Other words'}, {'t': 6, 'text': 'from another file'}]
        other_path = os.path.join(tmp, 'other.json')
        with open(other_path, 'w', encoding='utf-8') as f:
            json.dump(other, f)
        await q.file('#ka-openfile', other_path)
        check('a file of a song that is in the list with other words: the page asks before it writes them over', [await q.until("document.getElementById('ka-ask').open", 2), await q.text('#ka-ask-title'), await q.text('#ka-ask-text'),
              await q.text('#ka-ask-yes'), await q.text('#ka-ask-no'), (await q.state())['view'], await q.js("__boxes")],
              [True, 'Replace “Evening Train” in your list?', 'The song is in your list already, with other words. The file’s take their place.', 'Replace it', 'Keep mine', 'start', 0])
        await q.click_on('#ka-ask-no')
        await asyncio.sleep(0.2)
        check('“Keep mine” keeps the song as it was', [(await q.state())['view'], await q.js(f"JSON.parse((KA.inspect(), localStorage.getItem('karaoke.v2'))).songs.find(s => s.v === {json.dumps(LARKS)}).lines.map(l => l.text)")], ['start', ['One', 'Two', 'Three']])
        await q.file('#ka-openfile', other_path)
        await q.until("document.getElementById('ka-ask').open", 2)
        await q.click_on('#ka-ask-yes')
        check('and yes takes the file’s', [await q.until("KA.inspect().view === 'stage'", 3), await q.js("KA.song().lines.map(l => l.text)"), (await q.state())['rows']], [True, ['Other words', 'from another file'], 2])
        await q.click_on('#ka-songsbtn')
        await q.file('#ka-openfile', other_path)
        check('the same file again, with the same words, is opened with no question', [await q.until("KA.inspect().view === 'stage'", 3), await q.js("document.getElementById('ka-ask').open")], [True, False])
        check('no box of the browser’s own was shown', [await p.js("__boxes"), await q.js("__boxes")], [0, 0])
    finally:
        await br.end()


# ── alt: without the singer ─────────────────────────────────────────────────
async def alt():
    br = await Browser().start()
    try:
        p = await br.page(name='alt', store={'songs': [a_song()]})
        await p.click_on(f'#ka-minelist .ka-song-go[data-v="{LARKS}"]')
        await p.until("KA.inspect().play === 'playing'", 3)
        check('a song is sung with its singer until told otherwise', [await p.js("[document.getElementById('ka-voice-on').getAttribute('aria-pressed'), document.getElementById('ka-voice-off').getAttribute('aria-pressed')]"),
              await p.js("[document.getElementById('ka-voice-on').textContent, document.getElementById('ka-voice-off').textContent]")], [['true', 'false'], ['With the singer', 'Without']])
        await p.js("(__yt.players[0].t = 12, 1)")
        await p.click_on('#ka-voice-off')
        check('“Without” says what a page can and cannot do, the video waiting out of sight', [await p.until("document.getElementById('ka-alt').open", 2), await p.until("KA.inspect().play === 'paused'", 2), await p.js(PLAYER_SEEN),
              await p.js("document.querySelector('#ka-alt [data-t=altLead]').textContent.startsWith('This page cannot turn the voice down in a video')"), await p.shown('#ka-alt-remove'), await p.js("document.getElementById('ka-altsearch').href"), await p.js("__boxes")],
              [True, True, False, True, False, 'https://www.youtube.com/results?search_query=The%20Larks%20Morning%20Train%20karaoke', 0])
        await p.shot('alt-dialog')
        stood = await p.js('__yt.players[0].t')      # the video played on for a moment before the press
        await p.type_into('#ka-altq', 'not a link')
        await p.enter()
        check('what is no link is said to be none', [await p.text('#ka-altnote'), await p.js("document.getElementById('ka-alt').open")], ['That is no link to a video on YouTube.', True])
        await p.type_into('#ka-altq', 'https://youtu.be/' + LARKS)
        await p.enter()
        check('nor is the video with the singer a version without', await p.text('#ka-altnote'), 'That is the video with the singer.')
        await p.js("(__yt.log.length = 0, 1)")
        await p.type_into('#ka-altq', 'https://www.youtube.com/watch?v=' + KARA)
        await p.enter()
        check('a link to another video: it takes over where the first one was, in sight, and plays on', [await p.until(f"KA.inspect().on === {json.dumps(KARA)} && KA.inspect().play === 'playing'", 3), await p.js("document.getElementById('ka-alt').open"),
              12 <= stood < 14, await p.js("__yt.log.find(l => l[0] === 'load')"), (await p.state())['v'], (await p.state())['useAlt']], [True, False, True, ['load', KARA, 'visible', stood], LARKS, True])
        check('the switch says so; the words are the same', [await p.js("[document.getElementById('ka-voice-on').getAttribute('aria-pressed'), document.getElementById('ka-voice-off').getAttribute('aria-pressed')]"), (await p.state())['rows'], await p.js(ON_PLAYER)], [['false', 'true'], 9, []])
        for _ in range(4):
            await p.click_on('#ka-later')
        check('the words moved with this version are moved for it alone', [await p.text('#ka-shiftval'), await p.js("[KA.song().shift, KA.song().alt.shift]"), await p.js("KA.rowsNow()[0].t0")], ['Words +0.4 s', [0, 0.4], 5.4])
        await p.js("(__yt.players[0].t = 20, __yt.log.length = 0, 1)")
        await p.click_on('#ka-voice-on')
        check('“With the singer” goes back to the first video, at the same place', [await p.until(f"KA.inspect().on === {json.dumps(LARKS)} && KA.inspect().play === 'playing'", 3), await p.js("__yt.log.find(l => l[0] === 'load').slice(0, 3)"),
              20 <= (await p.js("__yt.log.find(l => l[0] === 'load')[3]")) <= 20.5, await p.text('#ka-shiftval'), await p.js("KA.rowsNow()[0].t0")], [True, ['load', LARKS, 'visible'], True, 'Words ±0.0 s', 5])
        await p.click_on('#ka-voice-off')
        check('and “Without” to the other, with no question now', [await p.until(f"KA.inspect().on === {json.dumps(KARA)} && KA.inspect().play === 'playing'", 3), await p.js("document.getElementById('ka-alt').open"), await p.text('#ka-shiftval')], [True, False, 'Words +0.4 s'])
        check('one player played them all', await p.js("__yt.made"), 1)
        await p.js("(__yt.players[0].pauseVideo(), 1)")
        await p.until("KA.inspect().play === 'paused'", 2)
        await p.click_on('#ka-voice-off')
        check('“Without” pressed again shows which version it is, to change it or go without', [await p.until("document.getElementById('ka-alt').open", 2), await p.js("document.getElementById('ka-altq').value"), await p.shown('#ka-alt-remove'), await p.text('#ka-alt-remove')],
              [True, 'https://www.youtube.com/watch?v=' + KARA, True, 'Go without it'])
        await p.click_on('#ka-alt [data-close]')
        await asyncio.sleep(0.2)
        check('closed with nothing changed: the video still waits, paused as it was', [(await p.state())['on'], (await p.state())['play'], await p.js(PLAYER_SEEN)], [KARA, 'paused', True])
        again = await br.page(name='alt again', same_as=p)
        await again.click_on(f'#ka-minelist .ka-song-go[data-v="{LARKS}"]')
        check('the version is kept with the song: sung again, it is without the singer', [await again.until(f"KA.inspect().on === {json.dumps(KARA)} && KA.inspect().play === 'playing'", 3), (await again.state())['shift'], await again.js("__yt.log.find(l => l[0] === 'load').slice(0, 2)")],
              [True, 0.4, ['load', KARA]])
        await again.js("(__yt.players[0].t = 7, 1)")
        await again.click_on('#ka-voice-off')
        await again.until("document.getElementById('ka-alt').open", 2)
        await again.click_on('#ka-alt-remove')
        check('“Go without it”: the first video again, playing on, and no other version kept', [await again.until(f"KA.inspect().on === {json.dumps(LARKS)} && KA.inspect().play === 'playing'", 3), (await again.state())['alt'], (await again.state())['useAlt'],
              await again.js("document.getElementById('ka-voice-on').getAttribute('aria-pressed')"), await again.js("(localStorage.getItem('karaoke.v2'), 1)")], [True, None, False, 'true', 1])
        check('no box of the browser’s own was shown', [await p.js("__boxes"), await again.js("__boxes")], [0, 0])
    finally:
        await br.end()


# ── rules: what YouTube asks of a page with its player ──────────────────────
async def rules():
    br = await Browser().start()
    try:
        sizes = [(1920, 1080, False), (1440, 900, False), (1280, 720, False), (1024, 768, False), (768, 1024, True), (390, 664, True), (375, 548, True), (844, 340, True), (360, 560, True)]
        for w, h, touch in sizes:
            p = await br.page(w, h, name=f'rules {w}x{h}', touch=touch, dpr=2 if touch else 1, store={'songs': [a_song()]})
            await p.click_on(f'#ka-minelist .ka-song-go[data-v="{LARKS}"]')
            await p.until("KA.inspect().play === 'playing'", 3)
            await p.js("(__yt.players[0].t = 6, 1)")
            await asyncio.sleep(0.6)
            over = {'playing': await p.js(ON_PLAYER)}
            box = [await p.js(PLAYER_BOX)]
            await p.js("(__yt.players[0].pauseVideo(), 1)")
            await asyncio.sleep(0.3)
            over['paused'] = await p.js(ON_PLAYER)
            # the control: a box nobody can see, laid ten pixels into the player's side, is found by that search
            await p.js("(r => { const d = document.createElement('i'); d.id = 'ka-test-box'; d.style.cssText = 'position:fixed;pointer-events:none;left:' + (r.left - 30) + 'px;top:' + (r.top + r.height / 2 - 5) + 'px;width:40px;height:10px'; document.body.append(d); return 1; })(document.querySelector('#ka-ytbox iframe').getBoundingClientRect())")
            found = await p.js(ON_PLAYER)
            await p.js("(document.getElementById('ka-test-box').remove(), 1)")
            check(f'{w} x {h}: the search for what is over the player finds a box laid over its edge, unseen and out of the pointer’s way', [found, await p.js(ON_PLAYER)], [['I#ka-test-box.'], []])
            await p.click_on('#ka-sizebtn')
            await asyncio.sleep(0.5)
            await p.js("document.getElementById('ka-ytbox').scrollIntoView({ block: 'nearest' })")
            over['bigger words'] = await p.js(ON_PLAYER)
            box.append(await p.js(PLAYER_BOX))
            await p.click_on('#ka-sizebtn')
            await p.click_on('#ka-editbtn')
            await asyncio.sleep(0.5)
            await p.js("document.getElementById('ka-ytbox').scrollIntoView({ block: 'nearest' })")
            over['the words open'] = await p.js(ON_PLAYER)
            box.append(await p.js(PLAYER_BOX))
            await p.click_on('#ka-savebtn')
            await asyncio.sleep(0.3)
            # the menu is open by its button: whatever is in sight of the player then (in a small window none of it is) has nothing of the menu's over it
            menu = [await p.js("document.getElementById('ka-savemenu').matches(':popover-open')"), await p.js(ON_PLAYER)]
            over['the save menu open'] = [] if menu in ([True, []], [True, ['the player is nowhere in sight']]) else menu
            await p.js("(document.getElementById('ka-savemenu').hidePopover(), 1)")
            await p.click_on('#ka-tapbtn')
            await asyncio.sleep(0.5)
            await p.js("document.getElementById('ka-ytbox').scrollIntoView({ block: 'nearest' })")
            over['timing by ear'] = await p.js(ON_PLAYER)
            await p.key('Escape', vk=27)
            await p.click_on('#ka-edit-close')
            await p.js("(__yt.speed = 60, __yt.players[0].t = 50, __yt.players[0].playVideo(), 1)")
            await p.until("KA.inspect().play === 'ended'", 5)
            await asyncio.sleep(0.3)
            await p.js("document.getElementById('ka-ytbox').scrollIntoView({ block: 'nearest' })")
            over['the end'] = await p.js(ON_PLAYER)
            check(f'{w} x {h}: nothing of the page’s is over the player, playing, paused, with bigger words, the words open, the save menu, timing, at the end', {k: v for k, v in over.items() if v}, {})
            check(f'{w} x {h}: the player is 200 by 200 at the least', [b for b in box if b[0] < 200 or b[1] < 200], [])
            check(f'{w} x {h}: and as wide as 16 to 9, or the taller where the window is too narrow for 200 of height at that', [b for b in box if not (abs(b[0] / b[1] - 16 / 9) < 0.03 or (b[1] == 200 and b[0] < 356))], [])
            check(f'{w} x {h}: its corners are left square, and the neon is a shadow around its frame', [await p.js("getComputedStyle(document.querySelector('#ka-ytbox iframe')).borderRadius"), await p.js("getComputedStyle(document.getElementById('ka-ytbox')).overflow"),
                  await p.js("getComputedStyle(document.getElementById('ka-screen')).boxShadow !== 'none'")], ['0px', 'visible', True])
            await br.close(p)

        # the save menu, the one thing of the page's that is laid over it and is no dialog
        p = await br.page(844, 340, name='rules menu', touch=True, dpr=2, store={'songs': [a_song()]})
        await p.click_on(f'#ka-minelist .ka-song-go[data-v="{LARKS}"]')
        await p.until("KA.inspect().play === 'playing'", 3)
        await p.click_on('#ka-editbtn')
        await asyncio.sleep(0.5)
        menu = "(m => [m.matches(':popover-open'), getComputedStyle(m).visibility])(document.getElementById('ka-savemenu'))"
        meets = "((m, f) => m.left < f.right && f.left < m.right && m.top < f.bottom && f.top < m.bottom)(document.getElementById('ka-savemenu').getBoundingClientRect(), document.querySelector('#ka-ytbox iframe').getBoundingClientRect())"
        veil = "!document.getElementById('ka-veil').hidden"
        await p.click_on('#ka-savebtn')
        await asyncio.sleep(0.3)
        check('a phone on its side: the save menu opens by its button, the player scrolled out of sight above, and the video plays on',
              [await p.js(menu), await p.js(ON_PLAYER), (await p.state())['play'], await p.js("(r => r.top >= 0 && r.bottom <= innerHeight && r.left >= 0 && r.right <= innerWidth)(document.getElementById('ka-savemenu').getBoundingClientRect())")],
              [[True, 'visible'], ['the player is nowhere in sight'], 'playing', True])
        await p.js("(document.getElementById('ka-stage').scrollBy(0, -60), 1)")
        await asyncio.sleep(0.4)
        check('the stage scrolled under it shuts the menu: the player cannot come in under it', await p.js(menu), [False, 'visible'])
        await p.js("(document.getElementById('ka-stage').scrollTop = 0, 1)")
        await asyncio.sleep(0.3)
        await p.js("(document.getElementById('ka-savemenu').showPopover(), 1)")       # opened with its button far below the window: no place of its own is clear of the player
        await asyncio.sleep(0.4)
        check('where the menu has no place clear of the player it counts as a dialog does: the video is paused and the player out of sight under it',
              [await p.js(menu), await p.js(meets), await p.js(PLAYER_SEEN), await p.js(veil), (await p.state())['play']], [[True, 'visible'], True, False, True, 'paused'])
        await p.js("(document.getElementById('ka-savemenu').hidePopover(), 1)")
        await asyncio.sleep(0.4)
        check('and the menu gone, the player is back with nothing over it and the video plays on', [await p.js(PLAYER_SEEN), await p.js(veil), (await p.state())['play'], await p.js(ON_PLAYER)], [True, False, 'playing', []])
        await br.close(p)

        # the same in a browser from before popovers, where the page opens the menu and shuts it itself
        p = await br.page(844, 340, name='rules menu older', touch=True, dpr=2, store={'songs': [lamp_song()]}, pre=OLDER)
        await p.click_on('#ka-minelist .ka-song-go')
        await p.until("KA.inspect().play === 'playing'", 3)
        await p.click_on('#ka-editbtn')
        await asyncio.sleep(0.5)
        await p.js("(document.getElementById('ka-stage').scrollTop = 0, 1)")
        await asyncio.sleep(0.3)
        await p.js("(document.getElementById('ka-savebtn').click(), 1)")
        a = [await p.until("KA.inspect().play === 'paused'", 2), await p.js(MENU_SEEN), await p.js(meets), await p.js(PLAYER_SEEN), await p.js(veil), await p.reachable('#ka-save-link')]
        await p.key('Escape', vk=27)
        a += [await p.until("KA.inspect().play === 'playing'", 2), await p.js(MENU_SEEN), await p.js(PLAYER_SEEN), await p.js(veil), await p.js(ON_PLAYER)]
        check('a browser from before popovers: with the menu over the player the video is paused and out of sight there too, its first choice in reach though the page’s bar is there; and it plays on when the menu is shut', a, [True, True, True, False, True, True, True, False, True, False, []])
        await br.close(p)

        # a dialog: the video waits, the player out of sight
        p = await br.page(name='rules dialogs', store={'songs': [a_song()]})
        await p.click_on(f'#ka-minelist .ka-song-go[data-v="{LARKS}"]')
        await p.until("KA.inspect().play === 'playing'", 3)
        for label, opener, dialog in [('Help', '#ka-helpbtn', 'ka-help'), ('Other words', '#ka-otherwords', 'ka-pick'), ('Without the singer', '#ka-voice-off', 'ka-alt')]:
            await p.click_on(opener)
            got = [await p.until(f"document.getElementById('{dialog}').open", 2), await p.until("KA.inspect().play === 'paused'", 2), await p.js(PLAYER_SEEN), await p.shown('#ka-veil')]
            await p.key('Escape', vk=27)
            got += [await p.until(f"!document.getElementById('{dialog}').open", 2), await p.until("KA.inspect().play === 'playing'", 2), await p.js(PLAYER_SEEN), await p.shown('#ka-veil')]
            check(f'{label}: while it is open the video waits and the player is out of sight; closed, it plays on in sight', got, [True, True, False, True, True, True, True, False])
        await p.js("(__yt.players[0].pauseVideo(), 1)")
        await p.until("KA.inspect().play === 'paused'", 2)
        await p.click_on('#ka-helpbtn')
        await p.until("document.getElementById('ka-help').open", 2)
        await p.click_on('#ka-help [data-close]')
        await asyncio.sleep(0.3)
        check('a video that was paused stays paused when a dialog closes', [(await p.state())['play'], await p.js(PLAYER_SEEN)], ['paused', True])
        await p.click_on('#ka-helpbtn')
        await p.until("document.getElementById('ka-help').open", 2)
        check('Help says that the player is YouTube’s, under whose terms, and that the full-screen button is the page’s doing',
              [await p.js("[...document.querySelectorAll('#ka-help-body h3')].map(h => h.textContent)"), await p.js("['youtube.com/t/terms', 'policies.google.com/privacy', 'This page has turned off the player’s own full-screen button'].map(s => document.getElementById('ka-help-body').textContent.includes(s))")],
              [['Pick a song', 'Tonight’s list', 'The guests’ phones', 'The words', 'About in the song', 'Tempo and key', 'Sing something else', 'Without the singer', 'The video', 'What is kept here', 'When something goes wrong', 'Keys'], [True, True, True]])
        await p.shot('help')
        await p.js("document.getElementById('ka-help').close()")
        await p.click_on('#ka-songsbtn')
        for v in (PLAIN, NONE, LARKS):
            await sing(p, v, words=None)
            await p.until("KA.inspect().play === 'playing'", 3)
            await p.click_on('#ka-songsbtn')
        check('one player for every song, each handed to it in sight, and never asked to play out of sight',
              [await p.js("__yt.made"), await p.js("document.querySelectorAll('iframe').length"), await p.js("__yt.log.filter(l => ['load', 'cue', 'play'].includes(l[0]) && l[2] !== 'visible')")], [1, 1, []])
        check('in the foyer the video is stopped', [await p.js("__yt.log.at(-1)[0]"), await p.shown('#ka-stage')], ['stop', False])

        # a video that is to be handed over while a dialog is open waits for the dialog to go
        d = await br.page(name='rules waiting', url=None, pre="\n__yt.slow = 3000;")
        await d.go(URL + '#v=' + LARKS)
        await d.click_on('#ka-helpbtn')
        await d.until("document.getElementById('ka-help').open", 2)
        await asyncio.sleep(3.4)
        check('a song named in the address, and Help opened before the player was ready: the video is not handed over under the dialog',
              [await d.js("__yt.made"), await d.js("__yt.log.filter(l => l[0] === 'cue' || l[0] === 'load')"), await d.js(PLAYER_SEEN), await d.js("document.getElementById('ka-help').open")], [1, [], False, True])
        await d.click_on('#ka-help [data-close]')
        check('it is handed over when the dialog is gone, in sight, and waits for a press', [await d.until("__yt.log.some(l => l[0] === 'cue')", 2), await d.js("__yt.log.find(l => l[0] === 'cue')"), await d.js(PLAYER_SEEN),
              await d.until("KA.inspect().play === 'idle'", 2)], [True, ['cue', LARKS, 'visible', 0], True, True])
        await d.click_on('#ka-playbtn')
        check('and plays at one', await d.until("KA.inspect().play === 'playing'", 3))
        check('no box of the browser’s own was shown', await p.js("__boxes"), 0)
        for name in ('karaoke.js', 'karaoke-model.js', 'karaoke-link.js', 'karaoke-shift.js'):
            src = open(os.path.join(ROOT, 'karaoke', 'js', name), encoding='utf-8').read()
            check(f'{name} calls no box of the browser’s own', re.findall(r'\b(?:window\.)?(?:confirm|alert|prompt)\s*\(', src), [])
        terms = re.sub(r'\s+', ' ', open(os.path.join(ROOT, 'terms.html'), encoding='utf-8').read())
        privacy = re.sub(r'\s+', ' ', open(os.path.join(ROOT, 'privacy.html'), encoding='utf-8').read())
        youtube = re.search(r'<li><strong>YouTube\.</strong>(.*?)</li>', terms)
        check('the site’s terms name Karaoke where they say that YouTube’s Terms of Service apply', [bool(youtube) and 'href="karaoke.html"' in youtube.group(1), bool(youtube) and 'https://www.youtube.com/t/terms' in youtube.group(1)], [True, True])
        check('its privacy page says of Karaoke that it plays in YouTube’s player (YouTube API Services, Google’s privacy policy), where the words and the search are asked for, and what the browser keeps',
              [all(x in privacy for x in ('href="karaoke.html"', 'YouTube API Services', 'https://policies.google.com/privacy', 'LRCLIB', 'Wikidata')), bool(re.search(r'songs you have sung in <a href="karaoke.html">Karaoke</a>', privacy)), 'the names you write on Karaoke\'s list of who sings what' in privacy], [True, True, True])
        html = open(os.path.join(ROOT, 'karaoke.html'), encoding='utf-8').read()
        check('the page’s own attributes are not the site’s superseded ones', re.findall(r'data-action\b', html + open(os.path.join(ROOT, 'karaoke', 'js', 'karaoke.js'), encoding='utf-8').read()), [])
    finally:
        await br.end()


# ── layouts ─────────────────────────────────────────────────────────────────
WIDE = "document.documentElement.scrollWidth > innerWidth + 1 || [...document.querySelectorAll('.ka-start, .ka-stage, .ka-bar, .ka-ctl, .ka-edit')].some(e => e.getClientRects().length && e.scrollWidth > e.clientWidth + 1)"
# the buttons whose picture is not as large as it is drawn to be: squeezed by the button's padding, or by its neighbours
SQUEEZED = ("[...document.querySelectorAll('.ka button svg[width], .ka-dialog button svg[width]')].filter(s => s.getClientRects().length).filter(s => { const r = s.getBoundingClientRect(); "
            "return Math.abs(r.width - s.getAttribute('width')) > 0.6 || Math.abs(r.height - s.getAttribute('height')) > 0.6; }).map(s => (b => b.id || b.className)(s.closest('button')))")
OUTSIDE = "((sel) => [...document.querySelectorAll(sel)].filter(e => e.getClientRects().length).filter(e => { const r = e.getBoundingClientRect(); return r.left < -0.5 || r.right > innerWidth + 0.5; }).map(e => e.id || e.className))"


async def layouts():
    br = await Browser().start()
    try:
        sizes = [(1920, 1080, False, 'a television'), (1440, 900, False, 'a laptop'), (1280, 720, False, 'a small laptop'), (1024, 768, False, 'a tablet on its side'), (768, 1024, True, 'a tablet'),
                 (390, 664, True, 'a phone'), (375, 548, True, 'a small phone'), (844, 340, True, 'a phone on its side'), (360, 560, True, 'a small Android')]
        for w, h, touch, what in sizes:
            p = await br.page(w, h, name=f'layout {w}x{h}', touch=touch, dpr=2 if touch else 1, store={'songs': [a_song(), a_song(PLAIN, name='Slow Song with a name that goes on and on and on for the width of a phone and then some', artist='The Wrens')]})
            await p.type_into('#ka-q', 'morning train')
            await p.enter()
            await p.until("!KA.inspect().busy && KA.inspect().results", 4)
            check(f'{what} ({w} x {h}), the foyer: nothing wider than the window, the sign and the field within it', [await p.js(WIDE), await p.js(OUTSIDE + "('.ka-sign, .ka-sign-word, #ka-q, #ka-qgo, .ka-song, .ka-bar-end > *, .ka-title')")], [False, []])
            check(f'{what}: the field, the button and every song can be pressed', [await p.reachable('#ka-q'), await p.reachable('#ka-qgo'), await p.reachable('#ka-reslist .ka-song-go'), await p.reachable('#ka-minelist li:last-child .ka-song-go'),
                  await p.reachable('#ka-minelist li:last-child .ka-song-rm'), await p.reachable('#ka-openfile'), await p.reachable('#ka-helpbtn'), await p.reachable('#ka-langbtn'),
                  await p.reachable('#ka-qadd'), await p.reachable('#ka-minelist li:last-child .ka-song-add'), await p.reachable('#ka-reslist .ka-song-add'), await p.reachable('#ka-saveall')], [True] * 12)
            check(f'{what}: the picture on every button is as large as it is drawn', await p.js(SQUEEZED), [])
            if touch:
                check(f'{what}: no field of type smaller than a phone zooms into', await p.js("Math.min(...[...document.querySelectorAll('.ka input[type=text]')].filter(i => i.getClientRects().length).map(i => parseFloat(getComputedStyle(i).fontSize)))") >= 16, True)
            await p.shot(f'layout-start-{w}x{h}')
            await p.click_on(f'#ka-minelist .ka-song-go[data-v="{LARKS}"]')
            await paused(p, 6.5)
            f = await p.focus_line()
            words = await p.js("(r => [r.width, r.height])(document.getElementById('ka-words').getBoundingClientRect())")
            size = await p.js("parseFloat(getComputedStyle(document.querySelector('.ka-line')).fontSize)")
            check(f'{what}, the stage: nothing wider than the window; the line to sing in the middle of its screen, whole, in type of 20 px or more', [await p.js(WIDE), f['mid'] < 2, f['inside'], size >= 20, words[1] >= 110], [False, True, True, True, True])
            apart = await p.js("(r => { const meet = (a, b) => a.left < b.right - 0.5 && b.left < a.right - 0.5 && a.top < b.bottom - 0.5 && b.top < a.bottom - 0.5; return [meet(r[0], r[1]), meet(r[1], r[2]), meet(r[0], r[2])]; })"
                               "(['ka-screen', 'ka-words', 'ka-ctl'].map(id => document.getElementById(id).getBoundingClientRect()))")
            under = await p.js("document.getElementById('ka-words').getBoundingClientRect().top >= document.getElementById('ka-screen').getBoundingClientRect().bottom - 0.5")
            check(f'{what}: the video, the words’ screen and the controls share no room; the words are {"under" if h > 520 else "beside"} the video', [apart, under], [[False, False, False], h > 520])
            if w <= 640 and h >= 640:
                check(f'{what}: the video, the words and the button that plays are in the first screenful, the settings a scroll away with their top in sight', await p.js(
                    "(s => { s.scrollTop = 0; const b = s.getBoundingClientRect().bottom; return [document.getElementById('ka-screen').getBoundingClientRect().top >= s.getBoundingClientRect().top, "
                    "document.getElementById('ka-playbtn').getBoundingClientRect().bottom <= b, document.getElementById('ka-voice').getBoundingClientRect().top < b - 8, "
                    "document.getElementById('ka-words').getBoundingClientRect().height >= 180, s.scrollHeight > s.clientHeight]; })(document.getElementById('ka-stage'))"), [True] * 5)
            if h <= 520:
                await p.js("(document.getElementById('ka-stage').scrollTop = 150, 1)")
                await asyncio.sleep(0.2)
                check(f'{what}: the words stay in sight while the controls are scrolled to', [await p.js("(r => r[0].top >= r[1].top - 1 && r[0].bottom <= r[1].bottom + 1)([document.getElementById('ka-words').getBoundingClientRect(), document.getElementById('ka-stage').getBoundingClientRect()])"),
                      (await p.focus_line())['mid'] < 2, await p.js(ON_PLAYER)], [True, True, []])
                await p.js("(document.getElementById('ka-stage').scrollTop = 0, 1)")
            ctl = ['#ka-playbtn', '#ka-againbtn', '#ka-seek', '#ka-vol', '#ka-voice-on', '#ka-voice-off', '#ka-tempodown', '#ka-tempoup', '#ka-sooner', '#ka-later', '#ka-syncbtn', '#ka-repeatbtn', '#ka-sizebtn', '#ka-editbtn', '#ka-otherwords', '#ka-songsbtn', '#ka-listbtn']
            check(f'{what}: every control can be pressed', [x for x in [(c, await p.reachable(c)) for c in ctl] if x[1] is not True], [])
            if touch:
                check(f'{what}: the buttons one presses while singing are a finger wide', await p.js("['ka-playbtn', 'ka-againbtn', 'ka-voice-on', 'ka-voice-off', 'ka-tempodown', 'ka-tempoup', 'ka-sooner', 'ka-later', 'ka-repeatbtn', 'ka-sizebtn', 'ka-editbtn'].map(id => document.getElementById(id).getBoundingClientRect()).filter(r => r.height < 36 || r.width < 36).length"), 0)
            if h >= 700:
                check(f'{what}: the whole show is in the window, with nothing to scroll', await p.js("(s => s.scrollHeight <= s.clientHeight + 1)(document.getElementById('ka-stage'))"), True)
            await p.shot(f'layout-stage-{w}x{h}')
            await p.click_on('#ka-sizebtn')
            await asyncio.sleep(0.5)
            f = await p.focus_line()
            big = await p.js("parseFloat(getComputedStyle(document.querySelector('.ka-line')).fontSize)")
            check(f'{what}: bigger words are bigger by a sixth or more, the line still in the middle of its screen and whole, nothing wider than the window', [big >= size * 1.15, f['mid'] < 2, f['inside'], await p.js(WIDE)], [True, True, True, False])
            check(f'{what}: and every control can still be pressed', [x for x in [(c, await p.reachable(c)) for c in ctl] if x[1] is not True], [])
            if h >= 700:
                check(f'{what}: with nothing to scroll', await p.js("(s => s.scrollHeight <= s.clientHeight + 1)(document.getElementById('ka-stage'))"), True)
            await p.shot(f'layout-big-{w}x{h}')
            await p.click_on('#ka-sizebtn')
            await asyncio.sleep(0.3)
            await p.click_on('#ka-editbtn')
            await asyncio.sleep(0.4)
            beside = await p.js("document.getElementById('ka-edit').getBoundingClientRect().left >= document.getElementById('ka-show').getBoundingClientRect().right - 0.5")
            check(f'{what}: the words to change are {"beside" if w > 900 else "under"} the show, within the window', [beside, await p.js(WIDE), await p.js(OUTSIDE + "('#ka-edit, #ka-edit input, #ka-edit button')")], [w > 900, False, []])
            check(f'{what}: a line’s fields and buttons can be pressed, and the tools', [x for x in [(c, await p.reachable(c)) for c in ['#ka-rows .ka-row:nth-child(3) .ka-row-t', '#ka-rows .ka-row:nth-child(3) .ka-row-text',
                  '#ka-rows .ka-row:nth-child(3) .ka-row-now', '#ka-rows .ka-row:nth-child(3) .ka-row-del', '#ka-rows .ka-row:last-child .ka-row-text', '#ka-tapbtn', '#ka-pastebtn', '#ka-savebtn', '#ka-addrow', '#ka-edit-close', '#ka-name']] if x[1] is not True], [])
            check(f'{what}: and so is the picture on every button of the stage', await p.js(SQUEEZED), [])
            await p.shot(f'layout-edit-{w}x{h}')
            await p.click_on('#ka-pastebtn')
            await p.until("document.getElementById('ka-paste').open", 2)
            check(f'{what}: a dialog is within the window, its buttons in reach', [await p.js("(r => r.left >= 0 && r.top >= 0 && r.right <= innerWidth && r.bottom <= innerHeight)(document.getElementById('ka-paste').getBoundingClientRect())"),
                  await p.reachable('#ka-paste-ok'), await p.reachable('#ka-paste [data-close]')], [True, True, True])
            await p.js("document.getElementById('ka-paste').close()")
            await br.close(p)
    finally:
        await br.end()


# ── language ────────────────────────────────────────────────────────────────
async def language():
    br = await Browser().start()
    try:
        p = await br.page(name='language', store={'lang': 'sv', 'songs': [a_song()]})
        check('Swedish, where chosen before: the page says so of itself, and speaks it', [await p.js("document.documentElement.lang"), (await p.state())['lang'], await p.text('#ka-lead'), await p.text('#ka-qgo'), await p.js("document.getElementById('ka-q').placeholder"),
              await p.text('#ka-mine-h'), await p.text('#ka-langbtn'), await p.js("document.getElementById('ka-langbtn').lang"), await p.text('.ka-sign-open')],
              ['sv', 'sv', 'Välj en låt', 'Sjung', 'https://youtu.be/…  eller  en låts namn', 'Dina låtar', 'English', 'en', 'öppen scen i kväll'])
        check('with YouTube’s terms and Google’s policy named in Swedish', await p.text('#ka-credit'),
              'Videorna spelas i YouTubes egen spelare: YouTubes användarvillkor och Googles integritetspolicy gäller för den. Texterna hämtas från LRCLIB, och sökningen frågar Wikidata. En musikfil du öppnar skickas ingenstans.')
        await p.click_on(f'#ka-minelist .ka-song-go[data-v="{LARKS}"]')
        await paused(p, 6)
        check('the stage in Swedish', [await p.text('#ka-voice-on'), await p.text('#ka-voice-off'), await p.text('#ka-sizebtn'), await p.text('#ka-editbtn'), await p.text('#ka-shiftval'), await p.text('#ka-wordsby-text'), await p.text('#ka-songsbtn'),
              await p.js("document.getElementById('ka-playbtn').getAttribute('aria-label')"), await p.js("document.getElementById('ka-seek').getAttribute('aria-label')")],
              ['Med sångaren', 'Utan', 'Större text', 'Ändra texten', 'Text ±0,0 s', 'Text: Morning Train · The Larks, från LRCLIB', 'En annan låt', 'Spela', 'Var i låten'])
        check('the player is asked to speak it too', await p.js("__yt.players[0].opts.playerVars.hl"), 'sv')
        await p.at(19)
        check('and a silence', [await p.text('#ka-skip'), await p.text('#ka-repeatbtn'), await p.text('#ka-tempoval'), await p.js("document.getElementById('ka-tempoup').getAttribute('aria-label')")], ['Hoppa till sången', 'Repetera härifrån', 'Tempo 100 %', 'Snabbare'])
        await p.click_on('#ka-later')
        check('a number with a comma, as Swedes write it', await p.text('#ka-shiftval'), 'Text +0,1 s')
        await p.click_on('#ka-editbtn')
        check('the editor in Swedish', [await p.text('#ka-edit-h'), await p.text('#ka-tapbtn'), await p.text('#ka-pastebtn'), await p.js("document.querySelector('#ka-rows .ka-row-now').getAttribute('aria-label')")], ['Texten', 'Tidsätt raderna', 'Ny text…', 'Rad 1 börjar nu'])
        await p.shot('language-sv')
        await p.click_on('#ka-langbtn')
        check('the other language at a press, on everything in sight, and kept', [(await p.state())['lang'], await p.js("document.documentElement.lang"), await p.text('#ka-voice-on'), await p.text('#ka-edit-h'), await p.text('#ka-shiftval'), await p.text('#ka-repeatbtn'), await p.text('#ka-langbtn'),
              await p.js("document.querySelector('#ka-rows .ka-row-now').getAttribute('aria-label')"), await p.js("JSON.parse(localStorage.getItem('karaoke.v2')).lang"), (await p.state())['v']],
              ['en', 'en', 'With the singer', 'The words', 'Words +0.1 s', 'Repeat from here', 'Svenska', 'Line 1 begins now', 'en', LARKS])
        keys = await p.js("(w => [Object.keys(w.en).filter(k => !(k in w.sv)), Object.keys(w.sv).filter(k => !(k in w.en)), Object.keys(w.en).filter(k => !String(w.en[k]).trim() || !String(w.sv[k]).trim())])(KA.words)")
        check('the two languages have the same texts, none empty', keys, [[], [], []])
        check('every text the page’s markup asks for is there', await p.js("[...document.querySelectorAll('[data-t], [data-t-label], [data-t-ph], [data-t-title]')].flatMap(e => [e.dataset.t, e.dataset.tLabel, e.dataset.tPh, e.dataset.tTitle]).filter(k => k && !(k in KA.words.en))"), [])
        same = await p.js("Object.keys(KA.words.en).filter(k => typeof KA.words.en[k] === 'string' && KA.words.en[k] === KA.words.sv[k])")
        check('and only names and the like are the same in both', sorted(same), ['bravo', 'bravoWho', 'keptMb', 'keptN', 'tempoVal', 'title'])
        check('the help is as long in both', await p.js("[KA.words.en.helpBody.map(s => s[1].length), KA.words.sv.helpBody.map(s => s[1].length)]"), [[4, 2, 2, 5, 2, 2, 4, 6, 3, 2, 5, 7]] * 2)
        q = await br.page(name='language browser', pre="\nObject.defineProperty(navigator, 'language', { get: () => 'sv-SE' });")
        check('a browser that asks for Swedish gets Swedish', [await q.js("document.documentElement.lang"), await q.text('#ka-lead')], ['sv', 'Välj en låt'])
    finally:
        await br.end()


# ── look ────────────────────────────────────────────────────────────────────
async def look():
    br = await Browser().start()
    try:
        grounds = {}
        for theme in ('dark', 'light'):
            p = await br.page(name=f'look {theme}', theme=theme, store={'songs': [a_song(), a_song(PLAIN, name='Slow Song', artist='The Wrens')]})
            room = '#fff6fc' if theme == 'light' else '#0d0519'
            card = '#ffffff' if theme == 'light' else '#1a0c31'
            modal = '#fffafd' if theme == 'light' else '#170a2c'
            night = '#12071f'
            await p.type_into('#ka-q', 'morning train')
            await p.enter()
            await p.until("!KA.inspect().busy && KA.inspect().results", 4)
            grounds[theme] = [await p.js("getComputedStyle(document.documentElement).backgroundColor"), await p.js("getComputedStyle(document.querySelector('.ka-bar')).backgroundImage"), await p.js("getComputedStyle(document.querySelector('.ka-sign')).backgroundImage.length > 50"),
                              await p.js("getComputedStyle(document.getElementById('ka')).backgroundImage"), await p.js("getComputedStyle(document.querySelector('header')).backgroundColor")]
            pairs = [('#ka-lead, .ka-label, #ka-qnote, .ka-list h3, .ka-credit, .ka-credit a, .ka-linkbtn, .ka-ytfind, .ka-ytfind a', room, 'the foyer’s texts'), ('.ka-song-name, .ka-song-by, .ka-song-rm', card, 'a song in a list'),
                     ('#ka-q', card if theme == 'light' else '#150927', 'the field'), ('.ka-title span, #ka-langbtn, .ka-barbtn', night, 'the sign over the door'), ('#ka-qgo', '#c81e93', 'the button to press')]
            low = [(what, r) for sel, ground, what in pairs for r in [await p.js(CONTRAST + f"({json.dumps(sel)}, {json.dumps(ground)})")] if r[0] < 4.5]
            check(f'{theme}: every text in the foyer reads at 4.5 to 1 or better against its ground', low, [])
            await p.shot(f'look-start-{theme}')
            await p.click_on(f'#ka-minelist .ka-song-go[data-v="{LARKS}"]')
            await paused(p, 6.5)
            await p.click_on('#ka-editbtn')
            await asyncio.sleep(0.5)
            grounds[theme] += [await p.js("getComputedStyle(document.getElementById('ka-words')).backgroundImage"), await p.js("getComputedStyle(document.getElementById('ka-screen')).boxShadow")]
            pairs = [('.ka-time, #ka-wordsby-text, #ka-otherwords, .ka-vol', room, 'the controls’ texts'), ('.ka-pill, .ka-shift output, .ka-shift button, .ka-seg button[aria-pressed=false], .ka-round:not(.ka-go)', card, 'the controls'),
                     ('.ka-seg button[aria-pressed=true], #ka-playbtn, #ka-tapbtn', '#c81e93', 'what is pressed in'), ('.ka-line.is-next[data-far="1"], .ka-line.is-next[data-far="2"], .ka-line.is-focus', '#1c0c35', 'the lines to sing'),
                     ('#ka-edit-h, .ka-edit .ka-label, .ka-edit-tools .ka-btn:not(.ka-go), #ka-addrow, .ka-rowbtn, #ka-edit-close', card, 'the editor'),
                     ('.ka-row .ka-field, #ka-name', card if theme == 'light' else '#150927', 'the editor’s fields'), ('.ka-row.is-now .ka-rowbtn', '#ffe6f6' if theme == 'light' else '#35134d', 'the line being sung, in the editor'), ('#ka-now', night, 'what is on')]
            low = [(what, r) for sel, ground, what in pairs for r in [await p.js(CONTRAST + f"({json.dumps(sel)}, {json.dumps(ground)})")] if r[0] < 4.5]
            check(f'{theme}: every text on the stage reads at 4.5 to 1 or better against its ground', low, [])
            check(f'{theme}: the line being sung is white where it is not yet sung, on the dark of its screen', await p.js("(w => getComputedStyle(w).backgroundImage.includes('rgb(255, 255, 255)'))(document.querySelector('.ka-line.is-focus .ka-w:last-of-type'))"), True)
            await p.shot(f'look-stage-{theme}')
            await p.click_on('#ka-helpbtn')
            await p.until("document.getElementById('ka-help').open", 2)
            low = [r for r in [await p.js(CONTRAST + f"('#ka-help h2, #ka-help h3, #ka-help p, #ka-help .ka-iconbtn', {json.dumps(modal)})")] if r[0] < 4.5]
            check(f'{theme}: and in a dialog', low, [])
            await p.shot(f'look-help-{theme}')
            await p.js("document.getElementById('ka-help').close()")
            await p.until(PLAYER_SEEN, 2)       # the test's own hand on the player, below, is no more to be out of sight than the page's
            await p.js("(__yt.speed = 60, __yt.players[0].t = 50, __yt.players[0].playVideo(), 1)")
            await p.until("KA.inspect().play === 'ended'", 5)
            low = [r for r in [await p.js(CONTRAST + "('#ka-encore .ka-bravo, #ka-encore .ka-btn:not(.ka-go)', '#1c0c35')")] if r[0] < 4.5]
            check(f'{theme}: and the bravo on its screen', low, [])
            check(f'{theme}: paper falls at the end, in the screen and in nobody’s way', [await p.js("document.querySelectorAll('#ka-confetti i').length"), await p.js("getComputedStyle(document.getElementById('ka-confetti')).pointerEvents"), await p.reachable('#ka-encore-again')], [36, 'none', True])
        check('the room follows the site’s light and dark', [grounds['dark'][3] != grounds['light'][3], grounds['dark'][0] == grounds['light'][0]], [True, True])
        check('the sign, the frame and the screen with the words are the night’s own, the same in both', [grounds['dark'][1] == grounds['light'][1], grounds['dark'][2], grounds['light'][2], grounds['dark'][5] == grounds['light'][5], grounds['dark'][6] == grounds['light'][6]], [True] * 5)
        check('the site’s header keeps the site’s colours', grounds['dark'][4] != 'rgba(0, 0, 0, 0)', True)

        own = lambda sel: CONTRAST + f"({json.dumps(sel)}, getComputedStyle(document.querySelector({json.dumps(sel)})).backgroundColor)"      # a text on a ground of its own
        for theme in ('dark', 'light'):
            room, card, now = ('#fff6fc', '#ffffff', '#ffe6f6') if theme == 'light' else ('#0d0519', '#1a0c31', '#35134d')
            p = await br.page(name=f'look list {theme}', theme=theme, store={'old': True, 'songs': [lamp_song(), a_song(PLAIN, name='Slow Song', artist='The Wrens', lines=[], orig=None, src=None)], 'tonight': [turn(LARKS, 'Anna', name='Morning Train', artist='The Larks'), turn(COVER, 'Björn', name='Morning Train', artist='The Wrens')]})
            parts = ':is(.ka-turn-no, .ka-turn-name, .ka-turn-by, .ka-iconbtn:not(:disabled))'
            low = [(what, r) for sel, ground, what in [('#ka-tonight-h, #ka-tonight-clear', card, 'the list’s head'), (f'.ka-turn:nth-child(2) {parts}', card, 'a turn'), (f'.ka-turn:nth-child(1) {parts}', now, 'the next turn')] for r in [await p.js(CONTRAST + f"({json.dumps(sel)}, {json.dumps(ground)})")] if not 4.5 <= r[0] < 99]
            check(f'{theme}: tonight’s list in the foyer reads at 4.5 to 1 or better', low, [])
            await p.shot(f'look-list-{theme}')
            await p.click_on('#ka-minelist .ka-song-go')
            await paused(p, 3)
            await asyncio.sleep(0.6)      # the button and the card have come up
            low = [(what, r) for sel, ground, what in [('.ka-line-card.is-focus span, #ka-wait-time, #ka-skip', '#1c0c35', 'the wait'), ('.ka-tuneval', card, 'the tempo'), ('#ka-repeatbtn', card, 'the button that repeats')] for r in [await p.js(CONTRAST + f"({json.dumps(sel)}, {json.dumps(ground)})")] if not 4.5 <= r[0] < 99]
            await moved(p, 30)
            await p.click_on('#ka-tempodown')
            await p.click_on('#ka-repeatbtn')
            await p.click_on('#ka-repeatbtn')
            await p.js("(s => { s.value = 420; s.dispatchEvent(new Event('input', { bubbles: true })); return 1; })(document.getElementById('ka-seek'))")
            await asyncio.sleep(0.5)      # the colours have gone over to what they are to be
            low += [(sel, r) for sel in ('#ka-tempoval', '#ka-repeatbtn', '#ka-listcount', '#ka-seektip', '#ka-seektip b') for r in [await p.js(own(sel) if sel != '#ka-seektip b' else CONTRAST + "('#ka-seektip b', getComputedStyle(document.getElementById('ka-seektip')).backgroundColor)")] if not 4.5 <= r[0] < 99]
            check(f'{theme}: so do the wait and its button, the tempo, what is repeated and what the bar says of a place in the song', low, [])
            marks = await p.js("['#ka-map i:not(.is-loop)', '#ka-map i.is-loop'].map(s => getComputedStyle(document.querySelector(s)).backgroundColor)")
            check(f'{theme}: under the bar what is repeated has a colour of its own', marks[0] != marks[1], True)
            await p.shot(f'look-about-{theme}')
            await p.js("(document.getElementById('ka-seek').dispatchEvent(new Event('blur')), 1)")
            await p.click_on('#ka-listbtn')
            await asyncio.sleep(0.4)
            low = [r for r in [await p.js(CONTRAST + f"('#ka-listpane-h, #ka-listpane-close, #ka-listpane .ka-label, #ka-listpane .ka-list h3, #ka-tonight-clear, .ka-turn:nth-child(2) {parts}, #ka-listpane .ka-song-name, #ka-listpane .ka-song-by', {json.dumps(card)})")] if not 4.5 <= r[0] < 99]
            check(f'{theme}: and the list beside the show', low, [])
            await p.shot(f'look-column-{theme}')
            await p.click_on('#ka-songsbtn')
            await p.click_on('#ka-minelist .ka-song:nth-child(2) .ka-song-go')
            await p.until("KA.inspect().words === 'plain'", 5)
            await asyncio.sleep(0.3)
            low = [r for r in [await p.js(CONTRAST + "('#ka-plain p, #ka-wordsmsg-text, #ka-msg-time, #ka-msg-find', '#1c0c35')")] if not 4.5 <= r[0] < 99]
            check(f'{theme}: and words with no times, with what is said of them', low, [])
            await p.shot(f'look-plain-{theme}')
            await br.close(p)

        m = await br.page(name='look moving', store={'songs': [a_song()]})
        check('the sign lives: a letter flickers, the ball turns, its light wanders, the stars twinkle', await m.js("['.ka-sign-word b:nth-child(5)', '.ka-ball i', '.ka-beam-1', '.ka-star-1'].map(s => getComputedStyle(document.querySelector(s)).animationName)"),
              ['ka-flicker', 'ka-turn', 'ka-sweep', 'ka-twinkle'])
        check('no image is fetched for it', await m.js("performance.getEntriesByType('resource').filter(r => r.initiatorType === 'css' && /\\.(png|jpe?g|gif|webp|svg)(\\?|$)/.test(r.name)).map(r => r.name)"), [])
        still = await br.page(name='look still', motion=True, store={'songs': [a_song()]})
        check('for whoever has asked for less movement nothing of it moves', await still.js("['.ka-sign-word b:nth-child(5)', '.ka-ball i', '.ka-beam-1', '.ka-star-1'].map(s => getComputedStyle(document.querySelector(s)).animationName)"), ['none'] * 4)
        await still.click_on(f'#ka-minelist .ka-song-go[data-v="{LARKS}"]')
        await paused(still, 22)
        check('the lines do not slide, the break’s notes stand still', [await still.js("getComputedStyle(document.getElementById('ka-lines')).transitionDuration"), await still.js("getComputedStyle(document.querySelector('.ka-line')).transitionDuration"),
              await still.js("getComputedStyle(document.querySelector('.ka-line-break.is-focus span')).animationName"), (await still.focus_line())['mid'] < 2], ['0s', '0s', 'none', True])
        await still.js("(__yt.speed = 60, __yt.players[0].t = 50, __yt.players[0].playVideo(), 1)")
        await still.until("KA.inspect().play === 'ended'", 5)
        check('and no paper falls', [await still.shown('#ka-encore'), await still.js("document.querySelectorAll('#ka-confetti i').length")], [True, 0])
    finally:
        await br.end()


# ── letters: nothing of them is cut off ─────────────────────────────────────
# The dots of a picture (PNG, base64).
DOTS = r"""(async (png) => {
  const i = new Image();
  i.src = 'data:image/png;base64,' + png;
  await i.decode();
  const c = new OffscreenCanvas(i.width, i.height).getContext('2d');
  c.drawImage(i, 0, 0);
  return c.getImageData(0, 0, i.width, i.height);
})"""
# Two pictures of one line: how many dots are lit in one of them and dark in the other, by their red, which every colour of a line has in full
# (the edge of a letter may come out a little otherwise).
UNLIKE = r"""(async (...pngs) => {
  const [a, b] = await Promise.all(pngs.map((s) => DOTS(s)));
  let n = 0;
  for (let k = 0; k < a.data.length; k += 4) if (Math.abs(a.data[k] - b.data[k]) > 128) n++;
  return a.width === b.width && a.height === b.height && a.data.some((v, k) => k % 4 === 0 && v > 240) ? n : null;
})""".replace('DOTS', DOTS)
# In a picture, between two places from side to side: how far the letters have a colour, and where the white ones begin.
FILL = r"""(async (png, from, to) => {
  const p = await DOTS(png);
  let far = -1, white = 2;
  for (let y = 0; y < p.height; y++) for (let x = Math.ceil(from); x < Math.floor(to); x++) {
    const [r, g, b] = p.data.slice((y * p.width + x) * 4, (y * p.width + x) * 4 + 3);
    if (r < 250) continue;
    const at = (x + 0.5 - from) / (to - from);
    if (Math.min(g, b) < 225) far = Math.max(far, at); else white = Math.min(white, at);
  }
  return [far, white];
})""".replace('DOTS', DOTS)
# A line without its glow and the dots over it, and as bright when it has been sung.
UNLIT = '.ka-line.is-focus { filter: none !important; opacity: 1 !important; } .ka-dots { visibility: hidden !important; }'


async def drawn(p, css=UNLIT):
    """A picture of the line in the middle, with rules added to the page's own."""
    await p.js(f"((document.getElementById('more') || document.head.appendChild(Object.assign(document.createElement('style'), {{ id: 'more' }}))).textContent = {json.dumps(css)}, 1)")
    b = await p.js("(b => ({ x: b.x, y: b.y - 12, width: b.width, height: b.height + 24, scale: 1 }))(document.querySelector('.ka-line.is-focus').getBoundingClientRect())")
    return (await p.call('Page.captureScreenshot', {'format': 'png', 'clip': b}))['data']


async def cut(p, plain, same=UNLIT):
    """How many dots are missing of the line in the middle, held against the same line with nothing to cut it."""
    a, b = await drawn(p, same), await drawn(p, same + plain)
    return await p.js(UNLIKE + f"({json.dumps(a)}, {json.dumps(b)})")


async def letters():
    br = await Browser().start()
    try:
        # rings, accents and hooks that stand out of their lines, on a low screen
        lines = [{'t': 15, 'text': 'Åh Å teď Ấy'}, {'t': 20, 'text': 'Éh Åh'}, {'t': 25, 'text': ''}]
        p = await br.page(1280, 800, name='letters', dpr=2, motion=True, store={'old': True, 'songs': [a_song(name='Åh Ấy', artist='Åsa Ấy', lines=lines, orig=lines)], 'tonight': [turn(LARKS, 'Åke och Yngve')]})
        await p.click_on('#ka-turns .ka-turn-go')
        await paused(p, 1)
        await p.focus_line()
        # (the browser's own letters may fit in their lines where these do not)
        check('the words are in the site’s own letters: the three files of them that these words need', await p.until("[...document.fonts].filter(f => f.family === 'IBM Plex Sans' && f.weight.startsWith('600') && f.status === 'loaded').length === 3", 8), True)
        missing = await cut(p, '.ka-line-card span { overflow: visible !important; }', UNLIT + '.ka-line-card span { color: #fff !important; }')
        check('on the card before the song no letter has lost its ring or its accent', [missing, await p.js("getComputedStyle(document.querySelector('.ka-card-name')).textOverflow")], [0, 'ellipsis'])
        rows = await p.js("(c => [...[...c.children].map(s => s.getBoundingClientRect().top), c.offsetHeight / parseFloat(getComputedStyle(c).fontSize)])(document.querySelector('.ka-line-card'))")
        check('its three rows are under one another, as close as lines are', [rows[0] < rows[1] < rows[2], abs(rows[3] - 1.18 * (1 + 0.62 + 0.55)) < 0.04], [True, True])
        await p.at(13.5)
        await p.focus_line()
        clear = await p.js("""(() => {
          const line = document.querySelector('.ka-line.is-focus'), dots = line.querySelector('.ka-dots').getBoundingClientRect(), size = parseFloat(getComputedStyle(line).fontSize);
          const who = document.createRange();
          who.selectNodeContents(document.querySelector('.ka-card-who').firstChild);
          return [(dots.top - who.getBoundingClientRect().bottom) / size, (line.getBoundingClientRect().top + 0.185 * size - dots.bottom) / size];       // an h or an l begins 0.185 down its line
        })()""")
        check('the dots that count the first line in are clear of the singer’s name over them, and of the letters under them', [min(clear) > 0.1, max(clear) < 0.3], [True, True])
        plain = '.ka-line.is-focus .ka-w { background: none !important; -webkit-text-fill-color: #fff !important; }'
        missing = [await cut(p, plain)]
        await p.js("document.querySelectorAll('.ka-line.is-focus .ka-w')[1].style.setProperty('--p', '50%')")
        missing.append(await cut(p, plain))
        at = await p.js("""(() => {
          const line = document.querySelector('.ka-line.is-focus'), word = document.createRange();
          word.selectNodeContents(line.querySelectorAll('.ka-w')[1].firstChild);
          return ['left', 'right'].map((side) => (word.getBoundingClientRect()[side] - line.getBoundingClientRect().left) * devicePixelRatio);
        })()""")
        half = await p.js(FILL + f"({json.dumps(await drawn(p))}, {at[0]}, {at[1]})")
        await p.at(16.9)
        f = await p.focus_line()
        missing.append(await cut(p, plain))
        check('nor has a line that is to be sung, one half sung or one that has been', [missing, f['text'], f['state'], f['sung']], [[0, 0, 0], 'Åh Å teď Ấy', 'done', 4])
        check('a word half sung has its colour half the way, its ring as well, and is white from there', [abs(v - 0.5) < 0.04 for v in half], [True, True])
        whole = await p.js(FILL + f"({json.dumps(await drawn(p))}, 0, document.querySelector('.ka-line.is-focus').clientWidth * devicePixelRatio)")
        check('and in a line that has been sung there is no white left', [0.5 < whole[0] < 1, whole[1]], [True, 2])
    finally:
        await br.end()


# ── store: what is kept ─────────────────────────────────────────────────────
async def store():
    br = await Browser().start()
    try:
        p = await br.page(name='store')
        await sing(p)
        await p.js("(v => { v.value = '40'; v.dispatchEvent(new Event('input', { bubbles: true })); return 1; })(document.getElementById('ka-vol'))")
        await p.click_on('#ka-sizebtn')
        await p.click_on('#ka-later')
        await p.click_on('#ka-editbtn')
        await p.js("(i => (i.focus(), i.select(), 1))(document.querySelector('#ka-rows .ka-row:nth-child(1) .ka-row-text'))")
        await p.type_keys('Mine now')
        await asyncio.sleep(0.7)
        kept = await p.js("JSON.parse(localStorage.getItem('karaoke.v2'))")
        check('what is kept, in this browser: the volume, the size, the song with its words as changed and as found', [kept['vol'], kept['big'], kept['old'], len(kept['songs']), kept['songs'][0]['v'], kept['songs'][0]['shift'], kept['songs'][0]['lines'][0], kept['songs'][0]['orig'][0],
              kept['songs'][0]['title']], [40, True, True, 1, LARKS, 0.1, {'t': 5, 'text': 'Mine now'}, {'t': 5, 'text': LINES[0]}, 'The Larks - Morning Train (Official Video)'])
        q = await br.page(name='store again', same_as=p)
        check('the page opened again has the song in its list, and asks nobody anything', [(await q.state())['songs'], (await q.state())['vol'], (await q.state())['big'], await q.js("__net.log.length")], [[LARKS], 40, True, 0])
        await q.click_on(f'#ka-minelist .ka-song-go[data-v="{LARKS}"]')
        await q.until("KA.inspect().play === 'playing'", 3)
        check('sung again, it is as it was left', [await q.js("KA.song().lines[0].text"), (await q.state())['shift'], (await q.state())['edited'], await q.js("__yt.players[0].vol"), await q.js("document.getElementById('ka-stage').classList.contains('is-big')"), await q.js("__net.log.length")],
              ['Mine now', 0.1, True, 40, True, 0])

        # the song that the page's first version kept
        was = {'timeShift': 0.5, 'videoId': 'mwBqXgljq7g', 'lyricRows': [{'t': 0, 'text': ''}, {'t': 19, 'text': 'First line\nand a second'}, {'t': 22, 'text': 'Next'}, {'t': 30, 'text': ''}]}
        o = await br.page(name='store old', old=was)
        check('the song this page’s first version kept is in the list, once', [(await o.state())['songs'], await o.js("JSON.parse(localStorage.getItem('karaoke.v2')).old"), await o.js("JSON.parse(localStorage.getItem('kvot:karaoke-editor:v1')).videoId")], [['mwBqXgljq7g'], True, 'mwBqXgljq7g'])
        await o.click_on('#ka-minelist .ka-song-go')
        await o.until("KA.inspect().play === 'playing'", 3)
        check('with its words, its times and the shift it had; nothing is looked up', [await o.js("KA.song().lines"), (await o.state())['shift'], (await o.state())['rows'], await o.js("__net.log.length"), await o.text('#ka-wordsby-text')],
              [[{'t': 0, 'text': ''}, {'t': 19, 'text': 'First line / and a second'}, {'t': 22, 'text': 'Next'}, {'t': 30, 'text': ''}], 0.5, 3, 0, 'Your own words'])
        await o.click_on('#ka-songsbtn')
        await o.click_on('#ka-minelist [data-rm]')
        await o.click_on('#ka-ask-yes')
        await asyncio.sleep(0.2)
        o2 = await br.page(name='store old again', same_as=o)
        check('taken off the list, it does not come back', (await o2.state())['songs'], [])

        # a store that is rubbish
        for label, raw in [('no JSON', '{{{'), ('a list', '[1, 2]'), ('songs of every wrong kind', json.dumps({'lang': 7, 'vol': 'loud', 'big': 'yes', 'songs': [None, 3, {'v': 'x'}, {'v': LARKS, 'lines': 'none', 'alt': {'v': LARKS}}, a_song(PLAIN)]}))]:
            r = await br.page(name=f'store {label}', raw=raw)
            s = await r.state()
            ok = s['view'] == 'start' and s['lang'] == 'en' and s['vol'] == 100
            check(f'a store that is {label}: the page starts all the same', [ok, s['songs']], [True, [LARKS, PLAIN] if label.startswith('songs') else []])
        many = [a_song(v) for v in (f'v{i:010d}' for i in range(240))]
        r = await br.page(name='store many', store={'songs': many})
        check('two hundred songs are kept, the last sung first', [len((await r.state())['songs']), (await r.state())['songs'][0]], [200, 'v0000000000'])
    finally:
        await br.end()


# ── screen: the full screen ─────────────────────────────────────────────────
async def screen():
    br = await Browser().start()
    try:
        p = await br.page(1280, 720, name='screen', store={'songs': [a_song()]})
        await p.call('Page.bringToFront')
        check('the page offers the full screen where the browser has one', [await p.shown('#ka-fsbtn'), await p.js("document.getElementById('ka-fsbtn').getAttribute('aria-label')")], [True, 'Full screen'])
        await p.click_on(f'#ka-minelist .ka-song-go[data-v="{LARKS}"]')
        await p.until("KA.inspect().play === 'playing'", 3)
        await p.click_on('#ka-fsbtn')
        check('the button puts the page on the full screen', await p.until("!!document.fullscreenElement && document.documentElement.classList.contains('ka-fs')", 4))
        await asyncio.sleep(0.5)
        check('there the bar and the stage are alone: no header or footer of the site’s, the bar at the top and the stage down to the screen’s foot, and no button for the full window, which it is',
              [await p.shown('body > header'), await p.shown('body > footer'), await p.js("Math.round(document.querySelector('.ka-bar').getBoundingClientRect().top)"),
               await p.js("Math.round(document.getElementById('ka-stage').getBoundingClientRect().bottom) === innerHeight"), await p.shown('.ka-bar .kvot-fullbtn')], [False, False, 0, True, False])
        # the video plays, and a line that has just come on slides to the middle: looked at until it is there
        mid = 99
        for _ in range(12):
            mid = (await p.focus_line())['mid']
            if mid < 2:
                break
            await asyncio.sleep(0.15)
        check('the video plays on with nothing over it, and the button says what it does now', [(await p.state())['play'], await p.js(ON_PLAYER), await p.js("document.getElementById('ka-fsbtn').getAttribute('aria-label')"),
              mid < 2], ['playing', [], 'Leave full screen', True])
        await p.shot('screen-full')
        await p.click_on('#ka-helpbtn')
        check('Help opens over the full screen, in sight, the video waiting', [await p.until("document.getElementById('ka-help').open", 2), await p.reachable('#ka-help [data-close]'), await p.js("!!document.fullscreenElement"),
              await p.until("KA.inspect().play === 'paused'", 2)], [True, True, True, True])
        await p.click_on('#ka-help [data-close]')
        check('closed, the video plays on, still on the full screen', [await p.until("KA.inspect().play === 'playing'", 2), await p.js("!!document.fullscreenElement")], [True, True])
        await p.click_on('#ka-songsbtn')
        await p.click_on('#ka-minelist [data-rm]')
        check('the page’s own question is asked there in sight, and no box of the browser’s', [await p.until("document.getElementById('ka-ask').open", 2), await p.reachable('#ka-ask-no'), await p.reachable('#ka-ask-yes'), await p.js("!!document.fullscreenElement"), await p.js("__boxes")],
              [True, True, True, True, 0])
        await p.click_on('#ka-ask-no')
        await p.click_on('#ka-fsbtn')
        check('the button leaves the full screen: the site’s header and footer are back', [await p.until("!document.fullscreenElement && !document.documentElement.classList.contains('ka-fs')", 4), await p.shown('body > header'), await p.shown('body > footer'),
              await p.js("document.getElementById('ka-fsbtn').getAttribute('aria-label')"), await p.shown('.ka-bar .kvot-fullbtn')], [True, True, True, 'Full screen', True])
        q = await br.page(390, 664, name='screen none', touch=True, dpr=2, pre="\nObject.defineProperty(Document.prototype, 'fullscreenEnabled', { get: () => false });")
        check('a browser with no full screen (an iPhone’s) is offered none, and has the full window', [await q.shown('#ka-fsbtn'), await q.shown('.ka-bar .kvot-fullbtn')], [False, True])
    finally:
        await br.end()


# ── Music made for the test ─────────────────────────────────────────────────
# Every sound here is made by the test: tones and noise, written as WAV files
# in a folder of the test's own (44.1 kHz, one channel, 16 bits). A song's
# "music" is a tone of 440 Hz and its "singer" one of 1320 Hz, so that what
# the page plays can be told apart by ear, the ear being the page's own
# meter (KA.test.hear). The long song has a third tone, of 2640 Hz, in its
# second half only: where in the song the sound is can be heard too. A tone
# that two tracks share tells whether they are in step: out of step it is
# heard weaker. So does noise that they share (the recording in two
# versions), and more sharply: a sample out of step and its high notes are
# weaker, some samples and all of it is, by 3 dB. (A steady tone would not
# do there: the search for where the second file begins would find it
# again at every turn of the tone, as it would in no music.)
MUSIC_HZ, VOICE_HZ, MARK_HZ = 440, 1320, 2640
PAIR_LAG = 441      # by how many samples the version without the singer begins later
_made = {}


def tones(secs, parts):
    """secs of tones, parts = [(hz, how loud of 1)]: a twentieth of a second, in which each tone is whole, over and over."""
    block = array.array('h', (round(32767 * sum(a * math.sin(2 * math.pi * hz * i / 44100) for hz, a in parts)) for i in range(2205)))
    return block * (20 * secs)


def hiss(secs, seed, loud=0.2):
    rnd = random.Random(seed)
    return array.array('h', (round(32767 * loud * (rnd.random() * 2 - 1)) for _ in range(44100 * secs)))


def wav_file(name, samples, before=b'', right=None):
    """A WAV file of the test's own: one channel, or two where the right side has samples of its own."""
    path = os.path.join(_made['dir'], name)
    sides = 1 if right is None else 2
    if right is not None:
        both = array.array('h', bytes(4 * len(samples)))
        both[0::2] = array.array('h', samples)
        both[1::2] = array.array('h', right)
        samples = both
    if sys.byteorder == 'big':
        samples = array.array('h', samples)
        samples.byteswap()
    with open(path, 'wb') as f:
        f.write(before)      # a tag before the sound, where the test wants one
        with wave.open(f, 'wb') as w:
            w.setnchannels(sides)
            w.setsampwidth(2)
            w.setframerate(44100)
            w.writeframes(samples.tobytes())
    return path


def id3_tag(title, artist):
    """An ID3v2.3 tag, as an MP3 has one: a browser reads past it to the sound."""
    body = b''.join(i + len(d).to_bytes(4, 'big') + b'\0\0' + d for i, d in [(b'TIT2', b'\0' + title.encode('latin-1')), (b'TPE1', b'\0' + artist.encode('latin-1'))])
    n = len(body)
    return b'ID3\x03\x00\x00' + bytes([(n >> 21) & 127, (n >> 14) & 127, (n >> 7) & 127, n & 127]) + body


def sounds():
    """The test's music files, made once a run: {what: path}."""
    if 'files' in _made:
        return _made['files']
    _made['dir'] = tempfile.mkdtemp(prefix='katest-music-')
    night = hiss(12, 1)
    voice = tones(12, [(VOICE_HZ, 0.2)])
    f = {
        # as long as the lyrics database's recording of it (60 s): its music and its singer, and from the middle on the mark
        'larks': wav_file('The Larks - Morning Train.wav', tones(30, [(MUSIC_HZ, 0.25), (VOICE_HZ, 0.25)]) + tones(30, [(MUSIC_HZ, 0.25), (VOICE_HZ, 0.25), (MARK_HZ, 0.1)])),
        # six seconds: short enough to be heard to its end; the database's recording is 0:52 longer
        'wrens': wav_file('The Wrens - Morning Train.wav', tones(6, [(MUSIC_HZ, 0.25)])),
        # a song nobody has words for, its name with a track's number before it
        'unknown': wav_file('01 Unknown Thing.wav', tones(3, [(MUSIC_HZ, 0.25)])),
        # a file that says what it is in a tag, and not in its name
        'tagged': wav_file('track07.wav', tones(4, [(MUSIC_HZ, 0.25)]), before=id3_tag('Slow Song', 'The Wrens')),
        # two that say the song's name twice, as a record of songs from films does: in a tag, and in the file's name
        'twice': wav_file('track08.wav', tones(4, [(MUSIC_HZ, 0.2)]), before=id3_tag('Slow Song (Slow Song)', 'The Wrens')),
        'twice_bare': wav_file('02 Unknown Thing (From Unknown Thing).wav', tones(3, [(MUSIC_HZ, 0.2)])),
        # one recording (noise) in two versions: with its singer, and without, begun a hundredth of a second later
        'night': wav_file('Night Noise.wav', array.array('h', (a + b for a, b in zip(night, voice)))),
        'night_pair': wav_file('Night Noise (instrumental).wav', array.array('h', [0] * PAIR_LAG) + night[:len(night) - PAIR_LAG]),
        'other': wav_file('Another Noise.wav', hiss(9, 2)),
        # a recording with another noise on each of its two sides, and its singer in the middle
        'sides': wav_file('Night Noise, two sides.wav', array.array('h', (a + b for a, b in zip(night, voice))), right=array.array('h', (a + b for a, b in zip(hiss(12, 5), voice)))),
        # files that name no performer: one called by a word of this song and a word of that, and as long as the recording
        # of the one (20 s); one called after that song and as long; one called after it too, with a track's number, and of
        # no recording's length
        'loose': wav_file('Harbour Train.wav', tones(20, [(MUSIC_HZ, 0.2)])),
        'bare': wav_file('Harbour Lights.wav', tones(20, [(MUSIC_HZ, 0.2), (VOICE_HZ, 0.1)])),
        'bare_short': wav_file('03 Harbour Lights.wav', tones(4, [(MUSIC_HZ, 0.15)])),
        # and one called after a song whose recording the database knows no length of
        'nolen': wav_file('Harbour Bells.wav', tones(3, [(MUSIC_HZ, 0.1)])),
    }
    f['rubbish'] = os.path.join(_made['dir'], 'broken.mp3')
    with open(f['rubbish'], 'wb') as out:
        out.write(bytes(random.Random(3).randrange(256) for _ in range(5000)))
    _made['files'] = f
    return f


def spoken():
    """A song whose singer is known to the sample: the Mac's speech (say, written to a file and never spoken aloud)
    over a band of the test's own making (a pad, a bass, plucked strings, drums), twelve seconds in two channels.
    Gives (the file's path, the voice alone as it is in the file, 16 bits a sample, the path of a second file that
    is the same song with its two sides changed over), or None where there is no voice to be had (anywhere but
    on macOS)."""
    if 'spoken' in _made:
        return _made['spoken']
    _made['spoken'] = None
    say = shutil.which('say')
    if not say:
        return None
    sounds()
    raw = os.path.join(_made['dir'], 'say.wav')
    try:
        subprocess.run([say, '-r', '170', '-o', raw, '--data-format=LEI16@44100', '. '.join(LINES) + '.'], check=True, timeout=120, capture_output=True)
        with wave.open(raw, 'rb') as w:
            if w.getsampwidth() != 2 or w.getframerate() != 44100:
                return None
            said = array.array('h')
            said.frombytes(w.readframes(w.getnframes()))
            if sys.byteorder == 'big':
                said.byteswap()
            said = said[::w.getnchannels()]
    except Exception:
        return None
    rate, n = 44100, 12 * 44100
    top = max(1, max(abs(x) for x in said))
    voice = [0.0] * n
    last = min(len(said), n - rate - 2205)
    for i in range(last):      # the voice begins a second in, and is faded out where the song ends before it does
        voice[rate + i] = said[i] / top * 0.42 * min(1.0, (last - i) / 2205)
    rnd = random.Random(7)
    left, right = [0.0] * n, [0.0] * n
    beat = 60 / 104
    bar = 4 * beat
    hz = lambda note: 440 * 2 ** ((note - 69) / 12)
    chords = [(57, 60, 64), (53, 57, 60), (48, 52, 55), (55, 59, 62)]
    for k in range(int(12 / bar) + 1):
        a, b = int(k * bar * rate), min(n, int((k + 1) * bar * rate))
        if a >= n:
            break
        ch = chords[k % 4]
        for note in ch:      # the pad: a saw for each note of the chord, its edge taken off, a little apart on the two sides
            for buf, f in ((left, hz(note) * 0.997), (right, hz(note) * 1.003)):
                y = 0.0
                for i in range(a, b):
                    y += 0.3 * (2 * ((i * f / rate) % 1.0) - 1 - y)
                    buf[i] += y * min(1.0, (i - a) / 3528, (b - i) / 4410 + 0.2) * 0.05
        root = hz(ch[0] - 24)
        for q in range(4):      # the bass, on every beat
            s0 = a + int(q * beat * rate)
            for i in range(s0, min(n, s0 + int(beat * 0.9 * rate))):
                tt = (i - s0) / rate
                x = (math.sin(2 * math.pi * root * tt) + 0.3 * math.sin(4 * math.pi * root * tt)) * math.exp(-tt / 0.35) * 0.22
                left[i] += x
                right[i] += x
        for q in range(8):      # plucked strings, the chord's notes one after another
            s0 = a + int(q * beat / 2 * rate)
            period = int(rate / hz(ch[q % 3] + 12))
            ring = [rnd.uniform(-1, 1) for _ in range(period)]
            pan = 0.3 + 0.4 * ((q * 3) % 5) / 4
            for i in range(s0, min(n, s0 + int(0.9 * rate))):
                m = (i - s0) % period
                x = ring[m]
                ring[m] = 0.996 * 0.5 * (x + ring[(m + 1) % period])
                left[i] += x * 0.16 * (1 - pan)
                right[i] += x * 0.16 * pan
    for q in range(int(12 / beat * 2) + 1):      # the drums: a hat on every half beat, a kick and a snare in turn on the beats
        s0 = int(q * beat / 2 * rate)
        prev = 0.0
        for i in range(s0, min(n, s0 + 2646)):
            x = rnd.gauss(0, 1)
            h = (x - prev) * math.exp(-(i - s0) / rate / 0.015) * 0.06
            prev = x
            left[i] += h * 0.4
            right[i] += h * 0.6
        if q % 4 == 0:
            ph = 0.0
            for i in range(s0, min(n, s0 + 13230)):
                tt = (i - s0) / rate
                ph += 2 * math.pi * (45 + 80 * math.exp(-tt / 0.03)) / rate
                x = math.sin(ph) * math.exp(-tt / 0.09) * 0.5
                left[i] += x
                right[i] += x
        elif q % 4 == 2:
            y = 0.0
            for i in range(s0, min(n, s0 + 9702)):
                tt = (i - s0) / rate
                y += 0.5 * (rnd.gauss(0, 1) - y)
                x = (y * 0.5 + math.sin(2 * math.pi * 185 * tt) * 0.3) * math.exp(-tt / 0.06) * 0.35
                left[i] += x
                right[i] += x
    g = 0.89 / max(max(abs(left[i] + voice[i]), abs(right[i] + voice[i])) for i in range(n))
    both = array.array('h', [0] * (2 * n))
    for i in range(n):
        both[2 * i] = round((left[i] + voice[i]) * g * 32767)
        both[2 * i + 1] = round((right[i] + voice[i]) * g * 32767)
    alone = array.array('h', (round(v * g * 32767) for v in voice))
    if sys.byteorder == 'big':
        both.byteswap()
    path = os.path.join(_made['dir'], 'Spoken Train.wav')
    with wave.open(path, 'wb') as w:
        w.setnchannels(2)
        w.setsampwidth(2)
        w.setframerate(rate)
        w.writeframes(both.tobytes())
    over = array.array('h', both)      # the band is not the same on its two sides: the pad, the strings and the hat differ
    over[0::2] = both[1::2]
    over[1::2] = both[0::2]
    other = os.path.join(_made['dir'], 'Spoken Train, sides changed over.wav')
    with wave.open(other, 'wb') as w:
        w.setnchannels(2)
        w.setsampwidth(2)
        w.setframerate(rate)
        w.writeframes(over.tobytes())
    _made['spoken'] = (path, alone, other)
    return _made['spoken']


# How well the voice on the stage was told from the music, against the voice as it went into the file (its 16-bit
# samples in base 64, low byte first): for each channel, by how many dB the voice is above what is wrong in what was told.
TOLD = r"""((b64) => {
  const told = KA.test.told();
  if (!told) return null;
  const bin = atob(b64), ref = new Float32Array(bin.length / 2);
  for (let i = 0; i < ref.length; i++) ref[i] = ((bin.charCodeAt(2 * i) | (bin.charCodeAt(2 * i + 1) << 8)) << 16 >> 16) / 32767;
  return told.map((e) => {
    let vv = 0, ee = 0;
    for (let i = 0; i < ref.length; i++) { const d = ref[i] - (e[i] || 0); vv += ref[i] * ref[i]; ee += d * d; }
    return Math.round(100 * 10 * Math.log10(vv / ee)) / 100;
  });
})"""


# How much of that voice is in what was told, for each channel: 1 where it is all there and as loud as it was, more
# where what was told is louder than the voice.
LOUD = r"""((b64) => {
  const told = KA.test.told();
  if (!told) return null;
  const bin = atob(b64), ref = new Float32Array(bin.length / 2);
  for (let i = 0; i < ref.length; i++) ref[i] = ((bin.charCodeAt(2 * i) | (bin.charCodeAt(2 * i + 1) << 8)) << 16 >> 16) / 32767;
  return told.map((e) => {
    let vv = 0, ve = 0;
    for (let i = 0; i < ref.length; i++) { vv += ref[i] * ref[i]; ve += ref[i] * (e[i] || 0); }
    return Math.round(1000 * ve / vv) / 1000;
  });
})"""

# A voice kept by the test (window.__first, the two channels of an earlier answer) against the voice on the stage
# with its sides changed over: for each channel, by how many dB the first is above what the two differ by.
ALIKE = r"""(() => {
  const told = KA.test.told(), first = window.__first;
  if (!told || !first) return null;
  return [0, 1].map((c) => {
    const a = first[c], b = told[1 - c];
    let aa = 0, dd = 0;
    for (let i = 0; i < a.length; i++) { const d = a[i] - (b[i] || 0); aa += a[i] * a[i]; dd += d * d; }
    return Math.round(100 * 10 * Math.log10(aa / dd)) / 100;
  });
})()"""


# Stands in for the work of telling the singer from the music (a worker and a
# trained model of 94 MB, fetched from the network): it "fetches", then
# "works", then answers with the singer's tone, which it knows, and with
# half of the music's tone, taken for voice by mistake: so the music that is
# left and the voice share a tone, and only tracks played in step give it
# back whole. __split.auto false leaves each step to the test
# (__split.next()); __split.fail names a failure to end with; __split.hz and
# .amp are the tone to take for the voice, .took how much of the music's.
SPLIT = r"""
window.__split = { calls: 0, models: [], engine: 'wasm', auto: true, fail: '', hz: %d, amp: 0.25, music: %d, took: 0.125, next: () => 0, steps: 5 };
window.__kaTest.split = (left, right, told, model) => new Promise((done, fail) => {
  __split.calls++;
  __split.models.push(model);
  __split.len = left.length;
  const all = model === 'demucs' ? 203e6 : 94e6, some = model === 'demucs' ? 100e6 : 47e6;
  const voice = () => {
    const l = new Int16Array(left.length);
    for (let i = 0; i < l.length; i++) l[i] = Math.round(32767 * (__split.amp * Math.sin(2 * Math.PI * __split.hz * i / 44100) + __split.took * Math.sin(2 * Math.PI * __split.music * i / 44100)));
    return { left: l, right: l.slice() };
  };
  const steps = [
    () => told({ type: 'fetch', loaded: some, total: all }),
    () => told({ type: 'fetch', loaded: all, total: all }),
    () => { told({ type: 'ready', cached: false, engine: __split.engine }); told({ type: 'progress', done: 0, of: 4 }); },
    () => told({ type: 'progress', done: 2, of: 4 }),
    () => { if (__split.fail) fail({ kind: __split.fail }); else done(voice()); },
  ];
  let k = 0;
  __split.next = () => { if (k < steps.length) steps[k++](); return k; };
  if (__split.auto) (function run() { if (__split.next() < steps.length) setTimeout(run, 15); })();
});
""" % (VOICE_HZ, MUSIC_HZ)

# A browser that lets a page make no sound before somebody has pressed something on it, as Safari and a phone's
# browser do: the sound's way out stays shut until a finger or a key has gone down on the page. (The test's own
# Chrome lets sound out at once, and takes a file dropped by the test for a press, which a file dragged in from
# another program is not.)
STRICT = r"""
(() => {
  const AC = window.AudioContext;
  let pressed = false;
  for (const kind of ['pointerdown', 'keydown']) window.addEventListener(kind, () => { pressed = true; }, true);
  window.AudioContext = class extends AC {
    constructor(o) { super(o); if (!pressed) this.suspend(); }
    resume() { return pressed ? super.resume() : new Promise(() => {}); }
  };
})();
"""

# How loud the page's meter hears the music's tone, the singer's and the mark, in decibels (a tone at a quarter of full is
# about -26; what is not there, under -80), and fourth all that sounds between 3 and 10 kHz, where no tone of the test's
# is: the noise. The meter evens out what it hears, so it is asked a few dozen times.
HEARD = ("(async () => { let h = null; for (let i = 0; i < 40; i++) { h = KA.test.hear(); await new Promise(r => setTimeout(r, 15)); } if (!h) return null; "
         "const at = (f) => { const b = Math.round(f / h.hz); return Math.round(Math.max(-200, h.db[b - 1], h.db[b], h.db[b + 1]) * 10) / 10; }; "
         "let band = 0; for (let b = Math.ceil(3000 / h.hz); b <= Math.floor(10000 / h.hz); b++) band += Math.pow(10, Math.max(-200, h.db[b]) / 10); "
         f"return [at({MUSIC_HZ}), at({VOICE_HZ}), at({MARK_HZ}), Math.round(100 * Math.log10(band)) / 10]; }})()")
# What the save menu offers: its choices in sight, by their names.
OFFERED = "[...document.querySelectorAll('#ka-savemenu button')].filter(b => b.getClientRects().length).map(b => b.querySelector('b').textContent)"
# A file that the page saved as sound (the test's stand-in for saving is handed a Blob): [its name, its kind, its
# size, its bytes in base 64], for the k-th thing saved.
SAVED = r"""(async (k) => {
  const [name, b] = __saved[k];
  if (!(b instanceof Blob)) return [name, typeof b, 0, ''];
  const u = new Uint8Array(await b.arrayBuffer());
  let s = '';
  for (let i = 0; i < u.length; i += 32768) s += String.fromCharCode.apply(null, u.subarray(i, i + 32768));
  return [name, b.type, b.size, btoa(s)];
})"""
SLIDE = "((id, v) => { const s = document.getElementById(id); s.value = String(v); s.dispatchEvent(new Event('input', { bubbles: true })); s.dispatchEvent(new Event('change', { bubbles: true })); return 1; })"
DRAWN = "(c => { const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let n = 0; for (let i = 3; i < d.length; i += 4) if (d[i]) n++; return n; })(document.getElementById('ka-bars'))"


def read_wav(data):
    """A WAV file's bytes, read by Python's own reader: (channels, bits a sample, samples a second, frames, the
    samples of each channel)."""
    with wave.open(io.BytesIO(data), 'rb') as f:
        ch, bits, rate, n = f.getnchannels(), 8 * f.getsampwidth(), f.getframerate(), f.getnframes()
        a = array.array('h', f.readframes(n))
    if sys.byteorder == 'big':
        a.byteswap()
    return ch, bits, rate, n, [a[c::ch] for c in range(ch)]


def tone(samples, hz, secs=1):
    """How loud a tone of hz is in the first seconds of 16-bit samples, of 1."""
    n = 44100 * secs
    s = sum(samples[i] * math.sin(2 * math.pi * hz * i / 44100) for i in range(n))
    c = sum(samples[i] * math.cos(2 * math.pi * hz * i / 44100) for i in range(n))
    return 2 * math.hypot(s, c) / n / 32768


async def music(p, path, button='#ka-openmusic', field='#ka-audiofile', playing=True):
    """A music file chosen by the button that asks for one, and (playing) on the stage, playing."""
    await p.file(button, path, field)
    if playing:
        if not await p.until("KA.inspect().view === 'stage' && KA.inspect().play === 'playing'", 10):
            raise RuntimeError(f'{p.name}: {os.path.basename(path)} does not play: {await p.js("[KA.inspect().view, KA.inspect().play, KA.inspect().note]")}')
        await p.until("KA.inspect().words !== 'looking'", 8)


async def seek(p, secs):
    await p.js(SLIDE + f"('ka-seek', Math.round({secs} / KA.inspect().dur * 1000))")
    await asyncio.sleep(0.15)


async def split_all(p):
    """Every step of the stand-in's work, one after another."""
    await p.js("(() => { while (__split.next() < __split.steps); return 1; })()")
    await asyncio.sleep(0.2)


async def close_dialog(p, sel):
    await p.click_on(f'{sel} [data-close]')
    await p.until(f"!document.querySelector({json.dumps(sel)}).open", 2)


def a_file_song(v, name='The Larks - Morning Train.wav', size=5292044, **more):
    """A music file's song as the page keeps it, with the test's words."""
    s = a_song(v, title='The Larks - Morning Train', by='', file={'name': name, 'size': size}, voice='', pair=None, singer=100)
    s.pop('alt', None)
    s.update(more)
    return s


# ── files: a music file of one's own ────────────────────────────────────────
async def files():
    br = await Browser().start()
    try:
        S = sounds()
        p = await br.page(name='files')
        check('the foyer offers to open a music file, and says what for', [await p.text('#ka-openmusic'), await p.text('.ka-musicrow .ka-note'), await p.reachable('#ka-openmusic'), await p.js("document.getElementById('ka-audiofile').accept.includes('audio/*')")],
              ['Open a music file…', 'A file of your own (MP3, M4A, FLAC, WAV…) plays here, and its singer can be turned down. Several can be opened at once. They stay in this browser.', True, True])
        await music(p, S['larks'])
        s = await p.state()
        vid = s['v']
        check('a music file opened is a song on the stage, playing, named by its file', [s['view'], s['play'], s['file'], bool(re.match(r'^file-[0-9a-f]{16}$', vid)), s['name'], s['by'], round(s['dur'], 3), await p.js("location.hash")],
              ['stage', 'playing', True, True, 'Morning Train', 'The Larks', 60.0, '#v=' + vid])
        asked = await p.js("__net.log.map(u => new URL(u).hostname)")
        check('its words are asked of the lyrics database by that name, and nothing is asked of YouTube: no player, no frame', [sorted(set(asked)), await p.js("__yt.made"), await p.js("!!document.querySelector('iframe, script[src*=\"youtube\"]')"), s['words'], s['rows'] > 0],
              [['lrclib.net'], 0, False, 'ok', True])
        check('of the song’s recordings the one as long as the file, with nothing said of its times', [await p.js("[KA.song().src.id, KA.song().src.dur]"), await p.text('#ka-wordsby-text')], [[11, 60], 'Words: Morning Train · The Larks, from LRCLIB'])
        check('in the video’s place: a strip with the song’s name on it, and the music’s own bars', [await p.shown('#ka-deck'), await p.shown('#ka-ytbox'), await p.shown('#ka-veil'), await p.text('#ka-deck-name'), await p.text('#ka-deck-by'),
              await p.js("document.getElementById('ka-stage').classList.contains('is-file')"), await p.js(DRAWN) > 200], [True, False, False, 'Morning Train', 'The Larks', True, True])
        box = await p.js("['ka-screen', 'ka-words'].map(id => Math.round(document.getElementById(id).getBoundingClientRect().height))")
        check('the strip is low, and the words have the room a video would have had', [box[0], box[1] >= 420], [120, True])
        t0 = await p.js("[KA.inspect().time, performance.now()]")
        await asyncio.sleep(1.0)
        t1 = await p.js("[KA.inspect().time, performance.now()]")
        heard = await p.js(HEARD)
        s = await p.state()
        check('it plays: the song’s time goes by the clock, and its music and its singer are both heard, from the song’s beginning (no mark yet)',
              [abs((t1[0] - t0[0]) - (t1[1] - t0[1]) / 1000) < 0.08, heard[0] > -40, heard[1] > -40, heard[2] < -70, s['sounding'], s['tracks'], s['gains'], s['loud']], [True, True, True, True, True, 1, [1], 1])
        check('the clock, and the song’s length', [await p.text('#ka-dur'), await p.js("/^0:0\\d$/.test(document.getElementById('ka-time').textContent)"), await p.js("document.getElementById('ka-playbtn').classList.contains('is-playing')")], ['1:00', True, True])
        await p.shot('files-stage')

        # the controls
        await p.click_on('#ka-playbtn')
        await p.until("KA.inspect().play === 'paused'", 2)
        t0 = (await p.state())['time']
        await asyncio.sleep(0.4)
        s = await p.state()
        heard = await p.js(HEARD)
        check('the button pauses it: the time stands, and nothing is heard', [s['play'], s['time'] == t0, s['sounding'], heard[0] < -80, heard[1] < -80], ['paused', True, False, True, True])
        await seek(p, 30)
        f = await p.focus_line()
        check('moved to the middle while paused: the time is there, and the line of that moment', [(await p.state())['time'], (await p.state())['play'], f['text']], [30, 'paused', 'Up at six and out again'])
        await p.click_on('#ka-playbtn')
        await p.until("KA.inspect().play === 'playing'", 2)
        await asyncio.sleep(0.5)
        t = (await p.state())['time']
        heard = await p.js(HEARD)
        check('and it plays on from there: the sound is the second half’s, with its mark', [30.2 < t < 33.5, heard[0] > -40, heard[2] > -50], [True, True, True])
        await seek(p, 12)
        await asyncio.sleep(0.4)
        t = (await p.state())['time']
        heard = await p.js(HEARD)
        check('moved while playing, it plays on from the new place: the first half’s sound, no mark', [12.2 < t < 15.5, (await p.state())['play'], heard[0] > -40, heard[2] < -70], [True, 'playing', True, True])
        await p.blur()
        await p.space()
        await p.until("KA.inspect().play === 'paused'", 2)
        s = await p.state()
        check('the space bar pauses it', [s['play'], s['sounding']], ['paused', False])
        check('“First line now” is on, as for a video', await p.js("document.getElementById('ka-syncbtn').disabled"), False)
        await p.click_on('#ka-syncbtn')
        s2 = await p.state()
        check('and moves the words to the file’s own time', [abs(s2['shift'] - (s['time'] - 5)) < 0.06, await p.shown('#ka-undo')], [True, True])
        await p.click_on('#ka-undo')
        check('with its way back', (await p.state())['shift'], 0)
        await p.click_on('#ka-againbtn')
        await p.until("KA.inspect().play === 'playing'", 2)
        await asyncio.sleep(0.3)
        check('from the start: it plays from the beginning', (await p.state())['time'] < 1.5, True)
        await p.js(SLIDE + "('ka-vol', 50)")
        half = (await p.state())['loud']
        await p.js(SLIDE + "('ka-vol', 0)")
        none = (await p.state())['loud']
        await p.js(SLIDE + "('ka-vol', 100)")
        check('the volume is the file’s too: half way is a quarter of the sound’s strength, as the ear takes it, and none is none', [half, none, (await p.state())['loud']], [0.25, 0, 1])
        await p.click_on('#ka-helpbtn')
        await p.until("document.getElementById('ka-help').open", 2)
        await asyncio.sleep(0.3)
        s = await p.state()
        check('a dialog does not stop a music file, as it must a video: nothing of YouTube’s is under it', [s['play'], s['sounding'], s['covered'], await p.shown('#ka-deck'), await p.shown('#ka-veil')], ['playing', True, True, True, False])
        await close_dialog(p, '#ka-help')
        check('and the song plays on when it is shut', [(await p.state())['play'], (await p.state())['sounding']], ['playing', True])
        await p.click_on('#ka-later')
        check('the words are moved as a video’s are', (await p.state())['shift'], 0.1)

        # back in the foyer
        await p.click_on('#ka-songsbtn')
        await p.until("KA.inspect().view === 'start'", 2)
        s = await p.state()
        row = "(g => [g.querySelector('.ka-song-name').textContent, g.querySelector('.ka-song-by').textContent, !!g.querySelector('.ka-disc.is-file')])(document.querySelector('#ka-minelist .ka-song-go'))"
        check('back in the foyer nothing sounds, and the song is in the list as a music file', [s['sounding'], s['songs'], await p.js(row), await p.text('#ka-qnote'), [k['id'] for k in s['kept']], s['kept'][0]['file'] == os.path.getsize(S['larks'])],
              [False, [vid], ['Morning Train', 'The Larks · music file', True], '', [vid], True])
        await p.shot('files-foyer')
        await music(p, S['larks'])
        s = await p.state()
        check('the same file opened again is the same song: one in the list, its words as they were left, and nothing asked anew', [s['v'], s['songs'], s['shift'], await p.js("__net.log.length") == len(asked)], [vid, [vid], 0.1, True])

        # a short song, to its end
        await p.click_on('#ka-songsbtn')
        await music(p, S['wrens'])
        s = await p.state()
        wid = s['v']
        check('another file is another song, and where its recording in the database is longer the page says so, of the file',
              [wid != vid, s['name'], s['by'], round(s['dur'], 2), s['songs'], await p.text('#ka-wordsby-text')],
              [True, 'Morning Train', 'The Wrens', 6.0, [wid, vid],
               'Words: Morning Train · The Wrens, from LRCLIB. They are timed to a recording 0:52 longer than this file: if they come at the wrong moment, press “First line now” as the first line is sung.'])
        ended = await p.until("KA.inspect().play === 'ended'", 10)
        await p.until("document.getElementById('ka-time').textContent === '0:06'", 1)      # the clock is drawn a frame after the end
        s = await p.state()
        check('the song is heard to its end, and the page takes its bow', [ended, round(s['time'], 2), s['sounding'], await p.shown('#ka-encore'), await p.text('#ka-time')], [True, 6.0, False, True, '0:06'])
        await p.click_on('#ka-encore-again')
        await p.until("KA.inspect().play === 'playing'", 2)
        await asyncio.sleep(0.3)
        s = await p.state()
        check('once more: from the beginning', [s['play'], s['time'] < 1.5, await p.shown('#ka-encore')], ['playing', True, False])
        await seek(p, 5.5)
        check('and moved near its end while playing, it ends there', [await p.until("KA.inspect().play === 'ended'", 3), round((await p.state())['time'], 2)], [True, 6.0])
        await p.click_on('#ka-playbtn')
        await p.until("KA.inspect().play === 'playing'", 2)
        await asyncio.sleep(0.3)
        s = await p.state()
        check('the button for playing, pressed at the end, starts the song over', [s['play'], s['time'] < 1.5, (await p.js(HEARD))[0] > -40, await p.shown('#ka-encore')], ['playing', True, True, False])
        await seek(p, 5.5)
        await p.until("KA.inspect().play === 'ended'", 3)
        await seek(p, 2)
        s = await p.state()
        check('moved back from the end it waits there, paused', [s['play'], round(s['time'], 1), await p.shown('#ka-encore')], ['paused', 2.0, False])

        # a tag, a name with a number, no words
        await p.click_on('#ka-songsbtn')
        await music(p, S['tagged'])
        s = await p.state()
        check('a file that names its song and performer in a tag is called by them, not by its name', [s['name'], s['by'], s['words'], await p.js("KA.song().src.id"), await p.text('#ka-deck-name'), await p.text('#ka-now')],
              ['Slow Song', 'The Wrens', 'plain', 13, 'Slow Song', 'Slow Song · The Wrens'])
        q = await br.page(name='files said twice')
        got = []
        for what in ('twice', 'twice_bare'):
            await music(q, S[what])
            got.append([(await q.state())['words'], await q.text('#ka-deck-name'), await q.text('#ka-now'), await q.js("KA.song().title")])
            await q.click_on('#ka-songsbtn')
        check('a file that says its song’s name twice, in a tag or in its own name, is called by it once', got, [['plain', 'Slow Song', 'Slow Song · The Wrens', 'Slow Song'], ['none', 'Unknown Thing', 'Unknown Thing', 'Unknown Thing']])
        await p.click_on('#ka-songsbtn')
        await music(p, S['unknown'])
        s = await p.state()
        check('a song the database has no words for: said so, of a song and not of a video, with two ways on; the track’s number is no part of its name',
              [s['name'], s['words'], await p.text('#ka-wordsmsg-text'), await p.js("['ka-msg-time', 'ka-msg-find', 'ka-msg-own', 'ka-msg-retry', 'ka-msg-reopen', 'ka-msg-yt'].filter(id => !document.getElementById(id).hidden)")],
              ['Unknown Thing', 'none', 'No words were found for this song.', ['ka-msg-find', 'ka-msg-own']])
        check('it plays all the same', [s['play'], s['sounding']], ['playing', True])

        # a file that names no performer: its name alone is little to go by
        await p.js("(__net.loose = true, __net.log.length = 0, 1)")
        await p.click_on('#ka-songsbtn')
        await music(p, S['loose'])
        s = await p.state()
        check('a file called by a word of one song and a word of another is taken for neither, though the database answers with both and the file is as long as the one’s recording: it keeps its name and has no words',
              [s['name'], s['by'], round(s['dur'], 2), s['words'], await p.js("KA.song().src"), s['found'], await p.text('#ka-wordsmsg-text'), await p.js("__net.log.filter(u => u.includes('lrclib')).map(u => new URL(u).search)")],
              ['Harbour Train', '', 20.0, 'none', None, 5, 'No words were found for this song.', ['?q=Harbour+Train']])
        await p.js("(__net.loose = false, 1)")
        await p.click_on('#ka-songsbtn')
        await music(p, S['bare_short'])
        s = await p.state()
        check('a file called after a song, with no performer named and of another length than the song’s recording, is not taken for it unasked',
              [s['name'], round(s['dur'], 2), s['words'], await p.js("KA.song().src"), s['found']], ['Harbour Lights', 4.0, 'none', None, 1])
        await p.click_on('#ka-msg-find')
        await p.until("document.getElementById('ka-pick').open && document.querySelectorAll('#ka-wlist .ka-song-go').length === 1", 3)
        check('“Search for the words” lists that recording, by the file’s name',
              [await p.js("document.getElementById('ka-wq').value"), await p.js("[...document.querySelectorAll('#ka-wlist .ka-song-go')].map(b => [b.querySelector('.ka-song-name').textContent, b.querySelector('.ka-song-by').textContent])")],
              ['Harbour Lights', [['Harbour Lights', '0:20 · first line at 0:03 · The Gulls · Low Tide']]])
        await p.click_on('#ka-wlist .ka-song-go')
        await p.until("KA.inspect().words === 'ok'", 2)
        check('and chosen there, its words are the song’s', await p.js("(s => [s.src.id, s.src.chosen, s.lines[0].text])(KA.song())"), [31, True, 'Lights along the harbour wall'])
        await p.click_on('#ka-songsbtn')
        await music(p, S['nolen'])
        s = await p.state()
        check('nor is a file taken for a song of its name whose recording the database knows no length of', [s['name'], s['words'], await p.js("KA.song().src"), s['found']], ['Harbour Bells', 'none', None, 1])
        await p.click_on('#ka-songsbtn')
        await music(p, S['bare'])
        s = await p.state()
        check('the same name on a file as long as the song’s recording: its words are taken, and the song is called as the database calls it',
              [s['name'], s['by'], round(s['dur'], 2), s['words'], await p.js("(s => [s.src.id, s.src.dur, s.src.chosen])(KA.song())"), await p.text('#ka-wordsby-text')],
              ['Harbour Lights', 'The Gulls', 20.0, 'ok', [31, 20, False], 'Words: Harbour Lights · The Gulls, from LRCLIB'])

        # what is no music, and what is too much
        await p.click_on('#ka-songsbtn')
        before = (await p.state())['songs']
        await music(p, S['rubbish'], playing=False)
        await p.until("KA.inspect().note !== '' && !/Reading/.test(KA.inspect().note)", 5)
        s = await p.state()
        check('a file that is no music is said to be none, and is no song', [s['view'], await p.text('#ka-qnote'), s['songs'] == before, s['busy']], ['start', 'That file is no music that this browser can play.', True, False])
        await music(p, S['unknown'])
        check('and the next file opens as if nothing had been', [(await p.state())['name'], await p.text('#ka-qnote') in ('', 'Reading the file…')], ['Unknown Thing', True])
        q = await br.page(name='files limits', pre="\nwindow.__kaTest.maxSecs = 5; window.__kaTest.maxBytes = 600000;")
        await music(q, S['wrens'], playing=False)
        await q.until("/longer/.test(KA.inspect().note)", 5)
        check('a file longer than a song may be here is said to be so', [(await q.state())['view'], await q.text('#ka-qnote'), (await q.state())['songs']], ['start', 'That file is longer than 20 minutes: too long for a song here.', []])
        await music(q, S['larks'], playing=False)
        await q.until("/big/.test(KA.inspect().note)", 5)
        check('and one too big is not read at all', [await q.text('#ka-qnote'), (await q.state())['songs'], (await q.state())['kept']], ['That file is too big for this page.', [], []])
        await br.close(q)

        # dropped on the page
        q = await br.page(name='files drop', pre=STRICT)
        data = {'items': [], 'files': [S['unknown']], 'dragOperationsMask': 1}
        await q.js("(window.__drop = null, window.addEventListener('drop', (e) => { window.__drop = e.defaultPrevented; }), 1)")
        for kind in ('dragEnter', 'dragOver', 'drop'):
            await q.call('Input.dispatchDragEvent', {'type': kind, 'x': 400, 'y': 300, 'data': data})
        await q.until("KA.inspect().view === 'stage' && KA.inspect().play === 'blocked'", 8)
        s = await q.state()
        check('a music file dropped on the page is a song on the stage, and the drop is the page’s', [s['view'], s['name'], s['file'], await q.js('__drop')], ['stage', 'Unknown Thing', True, True])
        # a drop is no press, and this browser lets no sound out before one
        check('where the browser lets no sound out before a press, the page says so, and waits', [s['play'], s['sounding'], s['time'], await q.shown('#ka-blocked'), await q.text('#ka-blocked')], ['blocked', False, 0, True, 'Press play to start.'])
        await q.click_on('#ka-blocked')
        check('and at the press it plays', [await q.until("KA.inspect().play === 'playing'", 3), (await q.state())['sounding'], await q.shown('#ka-blocked')], [True, True, False])
        await q.click_on('#ka-helpbtn')
        await q.until("document.getElementById('ka-help').open", 2)
        for kind in ('dragEnter', 'dragOver', 'drop'):
            await q.call('Input.dispatchDragEvent', {'type': kind, 'x': 400, 'y': 300, 'data': {'items': [], 'files': [S['wrens']], 'dragOperationsMask': 1}})
        await asyncio.sleep(0.6)
        check('a file dropped while a dialog is open is not opened behind it', [(await q.state())['name'], len((await q.state())['songs']), await q.js('__drop')], ['Unknown Thing', 1, True])
        await close_dialog(q, '#ka-help')
        await br.close(q)

        # kept in the browser
        await p.click_on('#ka-songsbtn')
        await asyncio.sleep(0.7)
        ids = (await p.state())['songs']
        q = await br.page(name='files again', same_as=p)
        await q.until(f"KA.inspect().kept.length >= {len(ids)}", 5)      # what the browser keeps is read when the page is open
        s = await q.state()
        check('the page opened anew has the songs in its list, and their music kept in the browser', [s['view'], s['songs'] == ids, sorted(k['id'] for k in s['kept']) == sorted(ids), all(k['file'] > 0 for k in s['kept']),
              await q.js("[...document.querySelectorAll('#ka-minelist .ka-song-by')].map(e => e.textContent)")],
              ['start', True, True, True, ['music file', 'The Gulls · music file', 'music file', 'The Gulls · music file', 'music file', 'The Wrens · music file', 'The Wrens · music file', 'The Larks · music file']])
        await q.click_on(f'#ka-minelist .ka-song-go[data-v="{vid}"]')
        ok = await q.until("KA.inspect().play === 'playing'", 8)
        s = await q.state()
        check('a song picked there plays from what is kept, with its words as they were left, and nobody is asked for anything', [ok, s['name'], round(s['dur'], 2), s['words'], s['shift'], await q.js("__net.log.length"), (await q.js(HEARD))[0] > -40],
              [True, 'Morning Train', 60.0, 'ok', 0.1, 0, True])
        await seek(q, 45)
        await asyncio.sleep(0.3)
        check('what is kept is the whole file: its second half has its mark', (await q.js(HEARD))[2] > -50, True)
        await br.close(q)
        q = await br.page(name='files address', same_as=p, url=URL + '#v=' + vid)
        await q.until("KA.inspect().view === 'stage' && KA.inspect().play !== 'loading'", 8)
        s = await q.state()
        check('a music file’s song named in the address is on the stage, waiting for a press', [s['view'], s['v'], s['play'], s['sounding'], round(s['dur'], 2)], ['stage', vid, 'idle', False, 60.0])
        await q.click_on('#ka-playbtn')
        check('and plays at one', [await q.until("KA.inspect().play === 'playing'", 3), (await q.state())['sounding']], [True, True])
        await br.close(q)
        q = await br.page(name='files stranger', same_as=p, url=URL + '#v=file-0123456789abcdef')
        check('an address that names a music file not in the list opens the foyer', [(await q.state())['view'], sorted((await q.state())['songs']) == sorted(ids)], ['start', True])
        # taken off the list
        await q.click_on(f'#ka-minelist .ka-song-rm[data-rm="{wid}"]')
        await q.until("document.getElementById('ka-ask').open", 2)
        await q.click_on('#ka-ask-yes')
        await q.until(f"!KA.inspect().kept.some(k => k.id === {json.dumps(wid)})", 3)
        s = await q.state()
        check('a song taken off the list takes its music with it', [wid in s['songs'], [k['id'] for k in s['kept'] if k['id'] == wid], len(s['kept']), await q.js("__boxes")], [False, [], len(ids) - 1, 0])
        await br.close(q)

        # music kept for a song that the list has no more (the list was emptied by other means than the page's button)
        q = await br.page(name='files swept', same_as=p, pre="\ntry { localStorage.setItem('karaoke.v2', JSON.stringify({ songs: [] })); } catch (e) {}")
        await q.until("KA.inspect().kept.length === 0", 5)
        check('music kept for songs that are in the list no more is cleared away when the page opens', [(await q.state())['songs'], (await q.state())['kept']], [[], []])
        await br.close(q)

        # a song whose music is not here: the words came by another way, or the browser kept the music no longer
        q = await br.page(name='files not kept', store={'songs': [a_file_song(vid, shift=0.3)]})
        check('a music file’s song whose music is not in this browser says in the list which file it was', await q.text('#ka-minelist .ka-song-by'), 'The Larks · music file · The Larks - Morning Train.wav')
        await q.click_on('#ka-minelist .ka-song-go')
        await q.until("KA.inspect().play === 'failed'", 5)
        s = await q.state()
        check('picked, it says that its music is not here, names the file and offers to open it', [s['play'], s['fail'], await q.text('#ka-wordsmsg-text'), await q.js("['ka-msg-time', 'ka-msg-find', 'ka-msg-own', 'ka-msg-retry', 'ka-msg-reopen', 'ka-msg-yt'].filter(id => !document.getElementById(id).hidden)"),
              await q.shown('#ka-lyrics'), await q.js("document.getElementById('ka-singerbtn').disabled")],
              ['failed', -3, 'The music of this song is not kept in this browser. Open its file again: The Larks - Morning Train.wav', ['ka-msg-reopen'], False, True])
        await music(q, S['larks'], button='#ka-msg-reopen')
        s = await q.state()
        check('the file opened again is that song: it plays, its words and their shift as they were, and nobody is asked for words', [s['v'], s['songs'], s['play'], s['shift'], s['words'], await q.js("__net.log.length"), await q.shown('#ka-lyrics'), [k['id'] for k in s['kept']]],
              [vid, [vid], 'playing', 0.3, 'ok', 0, True, [vid]])
        await br.close(q)
        q = await br.page(name='files song file')
        path = os.path.join(tempfile.mkdtemp(prefix='katest-'), 'morning-train.json')
        with open(path, 'w', encoding='utf-8') as fh:
            json.dump({'kvotKaraoke': 2, 'song': {k: v for k, v in a_file_song(vid, shift=0.2).items() if k in ('v', 'title', 'by', 'name', 'artist', 'dur', 'shift', 'src', 'lines', 'file')}}, fh)
        await q.file('#ka-openfile', path)
        await q.until("KA.inspect().play === 'failed'", 5)
        s = await q.state()
        check('a song file of a music file’s song has the words and the file’s name, not the music: the page asks for the file', [s['view'], s['v'], s['fail'], s['lines'], s['shift'], await q.shown('#ka-msg-reopen')], ['stage', vid, -3, 10, 0.2, True])
        await q.click_on('#ka-editbtn')
        await q.until("KA.inspect().edit", 2)
        await q.click_on('#ka-savebtn')
        hint = await q.text('#ka-save-song span')
        await q.click_on('#ka-save-song')
        saved = await q.js("__saved")
        o = json.loads(saved[-1][1])['song'] if saved else {}
        check('and saved as a file again it is the same: no second video, no music, and the menu says what the file holds', [sorted(o), o.get('file'), o.get('v'), hint],
              [['artist', 'by', 'dur', 'file', 'key', 'lines', 'name', 'shift', 'src', 'tempo', 'title', 'v'], {'name': 'The Larks - Morning Train.wav', 'size': 5292044}, vid, 'Words and times, to open here again with the music file (.json)'])
        await br.close(q)

        # no more is kept than there is room for
        q = await br.page(name='files room', pre="\nwindow.__kaTest.keepBytes = 600000;")
        await music(q, S['unknown'])
        uid = (await q.state())['v']
        await q.until("KA.inspect().kept.length === 1", 3)
        await q.click_on('#ka-songsbtn')
        await music(q, S['wrens'])
        await q.until(f"!KA.inspect().kept.some(k => k.id === {json.dumps(uid)})", 3)
        s = await q.state()
        check('where the music kept comes to more than there is room for, the song sung longest ago loses its music, and stays in the list', [[k['id'] for k in s['kept']], s['songs']], [[wid], [wid, uid]])
        await q.click_on('#ka-songsbtn')
        check('the list says which file that was', await q.js("[...document.querySelectorAll('#ka-minelist .ka-song-by')].map(e => e.textContent)"), ['The Wrens · music file', 'music file · 01 Unknown Thing.wav'])
        await music(q, S['larks'])
        await q.until(f"!KA.inspect().kept.some(k => k.id === {json.dumps(wid)})", 3)
        check('the song on the stage keeps its music, be it more than the room there is', [[k['id'] for k in (await q.state())['kept']], (await q.state())['play']], [[vid], 'playing'])
        await br.close(q)

        # which music goes first: three songs that there is room for, the first of them sung again, then a fourth that needs the room of two
        q = await br.page(name='files room order', pre="\nwindow.__kaTest.keepBytes = 1200000;")
        ids = {}
        for what in ('unknown', 'tagged', 'wrens'):
            await music(q, S[what])
            ids[what] = (await q.state())['v']
            await q.until(f"KA.inspect().kept.some(k => k.id === {json.dumps(ids[what])} && k.file > 0)", 3)
            await q.click_on('#ka-songsbtn')
        all_kept = sorted(k['id'] for k in (await q.state())['kept'])
        await q.click_on(f'#ka-minelist .ka-song-go[data-v="{ids["unknown"]}"]')
        await q.until("KA.inspect().play === 'playing'", 5)
        await q.click_on('#ka-songsbtn')
        await music(q, S['other'])
        ids['other'] = (await q.state())['v']
        await q.until("KA.inspect().kept.length === 2", 3)
        check('of the music kept, that of the songs sung longest ago goes first, and a song picked from the list again has been sung',
              [all_kept == sorted(ids[k] for k in ('unknown', 'tagged', 'wrens')), sorted(k['id'] for k in (await q.state())['kept']) == sorted([ids['unknown'], ids['other']])], [True, True])
        await br.close(q)

        # Swedish (in a browser of its own: what was removed in one tab above is gone from the other's list too)
        check('no box of the browser’s own was shown', await p.js("__boxes"), 0)
        await br.close(p)
        p = await br.page(name='files swedish')
        await music(p, S['unknown'])
        await sing_done(p)
        await p.click_on('#ka-langbtn')
        await p.until("KA.inspect().lang === 'sv'", 2)
        sv = [await p.text('#ka-openmusic'), await p.js("document.querySelector('#ka-minelist .ka-song-by').textContent")]
        await p.click_on('#ka-minelist .ka-song-go')
        await p.until("KA.inspect().play === 'playing'", 5)
        sv += [await p.text('#ka-singerbtn')]
        await p.click_on('#ka-singerbtn')
        sv += [await p.text('#ka-singer-title'), await p.js("/94 MB/.test(document.getElementById('ka-singer-none').textContent)"), await p.text('#ka-singer-go'), await p.text('#ka-singer-pair')]
        check('in Swedish', sv, ['Öppna en musikfil…', 'musikfil', 'Sänk sångaren…', 'Sångarens röst', True, 'Ta bort rösten', 'Öppna versionen utan sångare…'])
        await close_dialog(p, '#ka-singerdlg')
        check('nor in Swedish', await p.js("__boxes"), 0)
    finally:
        await br.end()


# ── singer: the singer of a music file, turned down ─────────────────────────
async def singer():
    br = await Browser().start()
    try:
        S = sounds()
        p = await br.page(name='singer', pre=SPLIT + "\n__split.auto = false;")
        await music(p, S['larks'])
        vid = (await p.state())['v']
        whole = await p.js(HEARD)
        check('a music file’s song has a button for its singer, where a video has the switch to a second video', [await p.shown('#ka-singerbtn'), await p.text('#ka-singerbtn'), await p.shown('#ka-voice'), await p.shown('#ka-singerbox'), await p.shown('#ka-singermore'),
              await p.reachable('#ka-singerbtn')], [True, 'Turn the singer down…', False, False, False, True])
        await p.click_on('#ka-singerbtn')
        await p.until("document.getElementById('ka-singerdlg').open", 2)
        s = await p.state()
        check('it opens a dialog of the page’s own that says what will be done, and what is fetched for it; the song plays on', [s['play'], s['sounding'], await p.text('#ka-singer-title'), await p.shown('#ka-singer-none'), await p.shown('#ka-singer-busy'),
              await p.shown('#ka-singer-done'), await p.js("/sent nowhere/.test(document.getElementById('ka-singer-none').textContent) && /94 MB/.test(document.getElementById('ka-singer-none').textContent)"),
              await p.js("(c => ['Spleeter', 'Deezer', 'Demucs', 'Meta', 'ONNX Runtime', 'huggingface.co', 'cdn.jsdelivr.net'].filter(w => !c.includes(w)))(document.querySelector('#ka-singerdlg .ka-credit').textContent)"), await p.reachable('#ka-singer-go'), await p.reachable('#ka-singer-pair')],
              ['playing', True, 'The singer’s voice', True, False, False, True, [], True, True])
        check('it has the two models to choose between, Spleeter chosen: each says what is fetched for it, and Demucs that the licence of its trained model is not clear and that it is fetched only if chosen',
              [await p.js("[...document.querySelectorAll('#ka-singer-models input')].map(i => [i.value, i.checked, i.type, i.name])"), await p.text('#ka-singer-models legend'),
               await p.js("[...document.querySelectorAll('#ka-singer-models .ka-model')].map(l => [l.querySelector('strong').textContent, /94 MB/.test(l.textContent), /203 MB/.test(l.textContent), "
                          "/licence of its trained model is not clear/.test(l.textContent), /fetches it only if you choose it/.test(l.textContent)])"),
               s['choice'], s['model'], await p.reachable('#ka-singer-models input[value="spleeter"]'), await p.reachable('#ka-singer-models input[value="demucs"]')],
              [[['spleeter', True, 'radio', 'ka-model'], ['demucs', False, 'radio', 'ka-model']], 'Which model does it', [['Spleeter', True, False, False, False], ['Demucs', False, True, True, True]], 'spleeter', '', True, True])
        await p.shot('singer-ask')
        await p.click_on('#ka-singer-go')
        await p.js("__split.next()")
        s = await p.state()
        check('asked for, the work starts: first what it needs is fetched, and the page says how much of it has come', [await p.js("__split.calls"), s['split'], await p.text('#ka-singer-busytext'), await p.js("document.getElementById('ka-singer-progress').value"),
              await p.text('#ka-singerbtn'), await p.shown('#ka-singer-none'), await p.shown('#ka-singer-busy'), s['play']],
              [1, {'on': True, 'mine': True, 'model': 'spleeter', 'engine': '', 'phase': 'fetch', 'done': 0, 'of': 0, 'error': ''}, 'Fetching what the page needs: 47 of 94 MB', 0.5, 'Fetching… 50 %', False, True, 'playing'])
        await p.js("(__split.next(), __split.next(), __split.next())")
        await asyncio.sleep(0.35)
        s = await p.state()
        check('then the voice is told from the music, a part of the song at a time, and the page says how far it has come and about how long is left',
              [s['split']['phase'], [s['split']['done'], s['split']['of']], await p.text('#ka-singer-busytext'), await p.js("document.getElementById('ka-singer-progress').value"),
               bool(re.match(r'^About \d:\d\d left\.$', await p.text('#ka-singer-left') or '')), await p.text('#ka-singerbtn'), await p.js("document.getElementById('ka-singerbtn').classList.contains('is-busy')"),
               await p.js("__split.models"), s['split']['model'], s['split']['engine'], await p.shown('#ka-singer-slow')],
              ['work', [2, 4], 'Telling the voice from the music: 50 %', 0.5, True, 'Taking the voice out… 50 %', True, ['spleeter'], 'spleeter', 'wasm', False])
        a = await p.js("(t => { const m = /(\\d):(\\d\\d)/.exec(t); return m ? Number(m[1]) * 60 + Number(m[2]) : -1; })(document.getElementById('ka-singer-left').textContent)")
        await asyncio.sleep(1.3)
        b = await p.js("(t => { const m = /(\\d):(\\d\\d)/.exec(t); return m ? Number(m[1]) * 60 + Number(m[2]) : -1; })(document.getElementById('ka-singer-left').textContent)")
        check('while a part is worked on, what is said to be left does not grow', [a >= 0, b >= 0, b <= a], [True, True, True])
        await p.shot('singer-busy')
        await p.click_on('#ka-singer-stop')
        s = await p.state()
        check('Stop stops it: nothing has changed', [s['split']['on'], s['voice'], s['hasVoice'], await p.shown('#ka-singer-none'), await p.shown('#ka-singer-busy'), await p.text('#ka-singernote'), await p.text('#ka-singerbtn')],
              [False, '', False, True, False, '', 'Turn the singer down…'])
        await p.js("(__split.next(), 1)")
        await asyncio.sleep(0.2)
        s = await p.state()
        check('and what the stopped work would have answered is not taken', [s['voice'], s['hasVoice'], s['tracks'], [k['voice'] for k in s['kept']]], ['', False, 1, [0]])

        # work stopped and begun anew: what the stopped work still says is nothing to the new
        await p.click_on('#ka-singer-go')
        await p.js("(__split.next(), __split.next(), window.__old = __split.next, 1)")
        await p.click_on('#ka-singer-stop')
        await p.click_on('#ka-singer-go')
        await p.js("(__old(), __old(), __old(), 1)")
        await asyncio.sleep(0.2)
        s = await p.state()
        check('work begun anew after a stop is not answered by the work that was stopped', [await p.js("__split.calls"), s['split'], s['hasVoice'], await p.text('#ka-singer-busytext')],
              [3, {'on': True, 'mine': True, 'model': 'spleeter', 'engine': '', 'phase': 'fetch', 'done': 0, 'of': 0, 'error': ''}, False, 'Fetching what the page needs: 0 of 94 MB'])

        # done
        await p.js("(__split.next(), __split.next(), __split.next(), __split.next())")
        a = await p.js("[KA.inspect().time, performance.now()]")
        await p.js("(__split.next(), 1)")
        await p.until("KA.inspect().hasVoice", 3)
        b = await p.js("[KA.inspect().time, performance.now()]")
        await asyncio.sleep(0.2)
        s = await p.state()
        n = await p.js("__split.len")
        check('done, the voice is the song’s: the singer is off, the music plays on, and what was told from it is kept with the song',
              [await p.js("__split.calls"), s['voice'], s['singer'], s['hasVoice'], s['tracks'], s['gains'], s['split']['on'], s['play'], n, [[k['file'] > 0, k['voice'], k['pair']] for k in s['kept']]],
              [3, 'split', 0, True, 2, [1, 0], False, 'playing', 60 * 44100, [[True, 4 * n, 0]]])
        check('the song did not lose its place', abs((b[0] - a[0]) - (b[1] - a[1]) / 1000) < 0.12, True)
        heard = await p.js(HEARD)
        check('the singer is heard no more; and of the music, the half that the stand-in took for voice (6 dB less is left)', [heard[1] < -70, abs(heard[0] - (whole[0] - 6.02)) < 1.5], [True, True])
        check('the dialog says so, and offers to go without; the page says it for whoever does not see it', [await p.shown('#ka-singer-done'), await p.shown('#ka-singer-none'), await p.text('#ka-singer-donetext'), await p.text('#ka-singer-remove'), await p.text('#ka-say')],
              [True, False, 'The singer’s voice has been told from the music by Spleeter: the slider beside the volume turns it down, or up.', 'Go without it', 'The singer can be turned down now.'])
        check('the song knows which model told its voice, and the dialog offers the other one', [s['model'], await p.js("KA.song().model"), await p.shown('#ka-singer-again'), await p.text('#ka-singer-again'), await p.reachable('#ka-singer-again'), s['choice']],
              ['spleeter', 'spleeter', True, 'Do it again with Demucs', True, 'spleeter'])
        await p.shot('singer-done')
        await close_dialog(p, '#ka-singerdlg')
        check('where the button was there is a slider now, at nought, and a way back to the dialog', [await p.shown('#ka-singerbtn'), await p.shown('#ka-singerbox'), await p.js("document.getElementById('ka-singerlevel').value"), await p.text('#ka-singerval'),
              await p.shown('#ka-singermore'), await p.reachable('#ka-singerlevel'), await p.reachable('#ka-singermore'), await p.js("document.getElementById('ka-singerlevel').getAttribute('aria-label')")],
              [False, True, '0', 'Singer 0 %', True, True, True, 'The singer’s voice'])
        await p.shot('singer-slider')
        await p.js(SLIDE + "('ka-singerlevel', 100)")
        await asyncio.sleep(0.3)
        s = await p.state()
        heard = await p.js(HEARD)
        check('the slider at its top: the song as its file has it, the singer as loud as before, and the music whole again, which it is only with the two tracks in step',
              [s['singer'], s['gains'], await p.text('#ka-singerval'), abs(heard[1] - whole[1]) < 1.5, abs(heard[0] - whole[0]) < 1.5], [100, [1, 1], 'Singer 100 %', True, True])
        await p.js(SLIDE + "('ka-singerlevel', 50)")
        await asyncio.sleep(0.3)
        s = await p.state()
        heard = await p.js(HEARD)
        check('half way: the singer at half (6 dB down), and of what was taken of the music half is back (2.5 dB down in all)',
              [s['singer'], s['gains'], await p.text('#ka-singerval'), abs(heard[1] - (whole[1] - 6.02)) < 1.5, abs(heard[0] - (whole[0] - 2.5)) < 1.2], [50, [1, 0.5], 'Singer 50 %', True, True])
        await p.click_on('#ka-playbtn')
        await p.until("KA.inspect().play === 'paused'", 2)
        await p.js(SLIDE + "('ka-singerlevel', 20)")
        await p.click_on('#ka-playbtn')
        await p.until("KA.inspect().play === 'playing'", 2)
        await asyncio.sleep(0.2)
        check('moved while paused, it is where it was put when the song plays on', [(await p.state())['gains'], (await p.state())['singer']], [[1, 0.2], 20])
        await seek(p, 40)
        await asyncio.sleep(0.3)
        heard = await p.js(HEARD)
        check('and stays there when the song is moved in, both tracks at the new place (the mark is heard) and in step',
              [(await p.state())['gains'], abs(heard[1] - (whole[1] - 13.98)) < 1.5, abs(heard[0] - (whole[0] - 4.44)) < 1.2, heard[2] > -50], [[1, 0.2], True, True, True])

        # kept
        await asyncio.sleep(0.7)
        q = await br.page(name='singer again', same_as=p, pre=SPLIT)
        await q.click_on(f'#ka-minelist .ka-song-go[data-v="{vid}"]')
        await q.until("KA.inspect().play === 'playing' && KA.inspect().hasVoice", 8)
        await asyncio.sleep(0.3)
        s = await q.state()
        heard = await q.js(HEARD)
        check('the page opened anew: the song has its slider where it was left, with no work done again', [s['voice'], s['singer'], s['hasVoice'], s['gains'], await q.js("__split.calls"), await q.shown('#ka-singerbox'), await q.shown('#ka-singerbtn'),
              abs(heard[1] - (whole[1] - 13.98)) < 1.5], ['split', 20, True, [1, 0.2], 0, True, False, True])
        await q.click_on('#ka-singermore')
        await q.until("document.getElementById('ka-singerdlg').open", 2)
        check('the dialog, opened by the button beside the slider, offers to go without', [await q.shown('#ka-singer-done'), await q.shown('#ka-singer-none'), await q.reachable('#ka-singer-remove')], [True, False, True])
        await q.click_on('#ka-singer-remove')
        await q.until("!KA.inspect().hasVoice", 2)
        await q.until("KA.inspect().kept[0].voice === 0", 2)
        await asyncio.sleep(0.3)
        s = await q.state()
        heard = await q.js(HEARD)
        check('gone without: the file alone again, its singer at full, and what was kept of the voice is gone', [s['voice'], s['singer'], s['tracks'], s['gains'], s['play'], [k['voice'] for k in s['kept']], await q.shown('#ka-singer-none'), abs(heard[1] - whole[1]) < 1.5],
              ['', 100, 1, [1], 'playing', [0], True, True])
        await close_dialog(q, '#ka-singerdlg')
        check('and the button is back', [await q.shown('#ka-singerbtn'), await q.shown('#ka-singerbox'), await q.shown('#ka-singermore')], [True, False, False])

        # what can go wrong
        texts = {'fetch': 'What the page needs for this could not be fetched. Check the connection, and whether something blocks cdn.jsdelivr.net or huggingface.co.',
                 'changed': 'A file fetched for this was not the one this page was written for, and was not used.', 'memory': 'This device had not the memory for it.', 'engine': 'This browser could not run it.',
                 'nonsense': 'This browser could not run it.'}
        await q.click_on('#ka-singerbtn')
        got = {}
        for kind in texts:
            await q.js(f"(__split.fail = {json.dumps(kind)}, 1)")
            await q.click_on('#ka-singer-go')
            await q.until("!KA.inspect().split.on && KA.inspect().split.error", 3)
            s = await q.state()
            got[kind] = [await q.text('#ka-singernote'), s['voice'], s['hasVoice'], await q.shown('#ka-singer-none'), await q.js("document.getElementById('ka-singer-go').disabled"), s['play']]
        check('work that fails says why, and leaves the song as it was, to be tried again', got, {k: [v, '', False, True, False, 'playing'] for k, v in texts.items()})
        await q.js("(__split.fail = '', 1)")
        await q.click_on('#ka-singer-go')
        await q.until("KA.inspect().hasVoice", 3)
        check('tried again, it is done, and nothing is said of the failure any more', [(await q.state())['voice'], await q.text('#ka-singernote')], ['split', ''])
        await close_dialog(q, '#ka-singerdlg')
        await br.close(q)

        # the other model, Demucs, for whoever chooses it
        q = await br.page(name='singer demucs', pre=SPLIT + "\n__split.auto = false; __split.engine = 'webgpu';")
        await music(q, S['larks'])
        await q.click_on('#ka-singerbtn')
        await q.until("document.getElementById('ka-singerdlg').open", 2)
        await q.click_on('#ka-singer-models input[value="demucs"]')
        s = await q.state()
        check('Demucs chosen: the choice is marked and kept, and choosing fetches nothing and begins nothing',
              [await q.js("[...document.querySelectorAll('#ka-singer-models input')].map(i => i.checked)"), s['choice'], await q.js("JSON.parse(localStorage.getItem('karaoke.v2')).model"), await q.js("__split.calls"), s['split']['on'], await q.shown('#ka-singer-none'),
               await q.js("getComputedStyle(document.querySelector('.ka-model:has(input:checked)')).backgroundColor !== getComputedStyle(document.querySelector('.ka-model:not(:has(input:checked))')).backgroundColor")],
              [[False, True], 'demucs', 'demucs', 0, False, True, True])
        await q.click_on('#ka-singer-go')
        await q.js("__split.next()")
        s = await q.state()
        check('asked for, the work is handed to Demucs, and what is fetched is Demucs’s 203 MB',
              [await q.js("__split.models"), s['split'], await q.text('#ka-singer-busytext'), await q.text('#ka-singerbtn'), await q.shown('#ka-singer-slow')],
              [['demucs'], {'on': True, 'mine': True, 'model': 'demucs', 'engine': '', 'phase': 'fetch', 'done': 0, 'of': 0, 'error': ''}, 'Fetching what the page needs: 100 of 203 MB', 'Fetching… 49 %', False])
        await q.js("(__split.next(), __split.next(), __split.next(), 1)")
        await asyncio.sleep(0.2)
        s = await q.state()
        check('run on the graphics processor, nothing is said of slowness', [s['split']['engine'], s['split']['phase'], await q.shown('#ka-singer-slow'), await q.text('#ka-singer-busytext')], ['webgpu', 'work', False, 'Telling the voice from the music: 50 %'])
        await q.click_on('#ka-singer-stop')
        await q.js("(__split.engine = 'wasm', 1)")
        await q.click_on('#ka-singer-go')
        await q.js("(__split.next(), __split.next(), 1)")
        check('nor before the model is in, when nobody knows yet what will run it', [(await q.state())['split']['engine'], await q.shown('#ka-singer-slow')], ['', False])
        await q.js("(__split.next(), __split.next(), 1)")
        await asyncio.sleep(0.2)
        s = await q.state()
        check('where the browser gives the page no graphics processor the dialog says that Demucs is slow here, and what the way out is',
              [s['split']['engine'], await q.shown('#ka-singer-slow'), await q.text('#ka-singer-slow'), await q.reachable('#ka-singer-stop'),
               await q.js("(r => r.every((x, i) => i === 0 || x.top >= r[i - 1].bottom - 0.5))(['ka-singer-busytext', 'ka-singer-progress', 'ka-singer-left', 'ka-singer-slow'].map(id => document.getElementById(id).getBoundingClientRect()))")],
              ['wasm', True, 'This browser gives the page no graphics processor to work with, so Demucs is slow here. Stop, and Spleeter does it in a fraction of the time.', True, True])
        await q.shot('singer-demucs-slow')
        await q.js("(__split.next(), 1)")
        await q.until("KA.inspect().hasVoice", 3)
        await asyncio.sleep(0.2)
        s = await q.state()
        check('done, the voice is the song’s, and the song knows that Demucs told it; the dialog says so and offers Spleeter',
              [s['voice'], s['model'], s['singer'], s['gains'], await q.js("KA.song().model"), await q.text('#ka-singer-donetext'), await q.shown('#ka-singer-again'), await q.text('#ka-singer-again'), await q.shown('#ka-singer-slow'), await q.shown('#ka-singer-busy')],
              ['split', 'demucs', 0, [1, 0], 'demucs', 'The singer’s voice has been told from the music by Demucs: the slider beside the volume turns it down, or up.', True, 'Do it again with Spleeter', False, False])
        await q.shot('singer-demucs-done')
        # done again with the other model: the voice there is stays until a new one is told
        await q.js(SLIDE + "('ka-singerlevel', 40)")
        n = await q.js("__split.calls")
        await q.click_on('#ka-singer-again')
        await q.js("(__split.next(), __split.next(), __split.next(), 1)")
        await asyncio.sleep(0.2)
        s = await q.state()
        check('“Do it again with Spleeter” hands the work to Spleeter; meanwhile the song keeps the voice it has, as loud as it was put',
              [await q.js("__split.calls") - n, await q.js("__split.models.slice(-1)[0]"), s['split']['model'], s['split']['on'], s['voice'], s['model'], s['hasVoice'], s['singer'], s['gains'],
               await q.shown('#ka-singer-busy'), await q.shown('#ka-singer-done'), await q.shown('#ka-singer-none'), await q.shown('#ka-singer-slow'), s['play']],
              [1, 'spleeter', 'spleeter', True, 'split', 'demucs', True, 40, [1, 0.4], True, False, False, False, 'playing'])
        await q.click_on('#ka-singer-stop')
        s = await q.state()
        check('stopped, the song is as it was, Demucs’s voice and all, and the offer is still there',
              [s['split']['on'], s['voice'], s['model'], s['hasVoice'], s['singer'], await q.shown('#ka-singer-done'), await q.text('#ka-singer-again'), await q.text('#ka-singernote'), [k['voice'] > 0 for k in s['kept']]],
              [False, 'split', 'demucs', True, 40, True, 'Do it again with Spleeter', '', [True]])
        await q.js("(__split.fail = 'fetch', __split.auto = true, 1)")
        await q.click_on('#ka-singer-again')
        await q.until("!KA.inspect().split.on && KA.inspect().split.error", 3)
        s = await q.state()
        check('failed, it says why, and the song is as it was', [await q.text('#ka-singernote'), s['voice'], s['model'], s['hasVoice'], s['gains'], await q.shown('#ka-singer-done'), await q.js("document.getElementById('ka-singer-again').disabled")],
              [texts['fetch'], 'split', 'demucs', True, [1, 0.4], True, False])
        await q.js("(__split.fail = '', 1)")
        await q.click_on('#ka-singer-remove')
        await q.until("!KA.inspect().hasVoice", 2)
        s = await q.state()
        check('gone without after that: nothing is said any more of the work that failed, and Demucs is still the model chosen', [await q.text('#ka-singernote'), s['voice'], s['model'], await q.shown('#ka-singer-none'), s['choice']], ['', '', '', True, 'demucs'])
        await q.click_on('#ka-singer-go')
        await q.until("KA.inspect().model === 'demucs' && KA.inspect().hasVoice", 3)
        await q.js(SLIDE + "('ka-singerlevel', 40)")
        await q.click_on('#ka-singer-again')
        await q.until("KA.inspect().model === 'spleeter'", 3)
        await asyncio.sleep(0.2)
        s = await q.state()
        check('done, the voice is Spleeter’s: the singer off again, nothing said of the failure any more, the offer now Demucs; the model chosen for new songs is as it was left',
              [s['voice'], s['model'], s['hasVoice'], s['singer'], s['gains'], s['tracks'], await q.text('#ka-singernote'), await q.text('#ka-singer-donetext'), await q.text('#ka-singer-again'), s['choice'], s['play']],
              ['split', 'spleeter', True, 0, [1, 0], 2, '', 'The singer’s voice has been told from the music by Spleeter: the slider beside the volume turns it down, or up.', 'Do it again with Demucs', 'demucs', 'playing'])
        await asyncio.sleep(0.7)
        r = await br.page(name='singer demucs again', same_as=q, pre=SPLIT)
        await r.click_on('#ka-minelist .ka-song-go')
        await r.until("KA.inspect().play === 'playing' && KA.inspect().hasVoice", 8)
        await r.click_on('#ka-singermore')
        await r.until("document.getElementById('ka-singerdlg').open", 2)
        s = await r.state()
        check('the page opened anew: the song still knows which model told its voice, and the model chosen is remembered', [s['model'], s['choice'], await r.text('#ka-singer-again'), await r.js("__split.calls")], ['spleeter', 'demucs', 'Do it again with Demucs', 0])
        await r.click_on('#ka-singer-remove')
        await r.until("!KA.inspect().hasVoice", 2)
        s = await r.state()
        check('gone without: no model has told this song’s voice any more, and the dialog has Demucs chosen, as it was left',
              [s['model'], await r.js("KA.song().model"), await r.js("[...document.querySelectorAll('#ka-singer-models input')].map(i => i.checked)"), await r.shown('#ka-singer-again'), await r.shown('#ka-singer-none')], ['', '', [False, True], False, True])
        await r.click_on('#ka-singer-go')
        await r.until("KA.inspect().hasVoice", 3)
        check('and the voice is told by the model chosen', [await r.js("__split.models"), (await r.state())['model']], [['demucs'], 'demucs'])
        await close_dialog(r, '#ka-singerdlg')
        await r.click_on('#ka-langbtn')
        await r.click_on('#ka-singermore')
        await r.until("document.getElementById('ka-singerdlg').open", 2)
        got = [await r.text('#ka-singer-donetext'), await r.text('#ka-singer-again')]
        await r.click_on('#ka-singer-remove')
        await r.until("!KA.inspect().hasVoice", 2)
        check('in Swedish too: what was done and by which model, the offer, the two models and what is said of Demucs’s licence',
              got + [await r.text('#ka-singer-models legend'), await r.js("[...document.querySelectorAll('#ka-singer-models .ka-model')].map(l => [l.querySelector('strong').textContent, /94 MB/.test(l.textContent), /203 MB/.test(l.textContent), "
                                                                       "/licensen för den tränade modellen är oklar/.test(l.textContent), /hämtar den bara om du väljer den/.test(l.textContent)])"),
                     await r.js("(c => ['Spleeter', 'Deezer', 'Demucs', 'Meta', 'ONNX Runtime', 'huggingface.co', 'cdn.jsdelivr.net'].filter(w => !c.includes(w)))(document.querySelector('#ka-singerdlg .ka-credit').textContent)")],
              ['Sångarens röst är skild från musiken av Demucs: reglaget bredvid volymen sänker den, eller höjer den.', 'Gör om det med Spleeter', 'Vilken modell som gör det',
               [['Spleeter', True, False, False, False], ['Demucs', False, True, True, True]], []])
        await r.click_on('#ka-singer-models input[value="spleeter"]')
        check('and the first model chosen again is kept as the choice', [(await r.state())['choice'], await r.js("JSON.parse(localStorage.getItem('karaoke.v2')).model")], ['spleeter', 'spleeter'])
        for page in (q, r):
            check(f'{page.name}: no box of the browser’s own was shown, and nothing went wrong in the page', [await page.js("__boxes"), page.errors], [0, []])
        await br.close(r)
        await br.close(q)
        q = await br.page(name='singer choice kept as rubbish', store={'model': 'the best one', 'songs': []}, pre=SPLIT)
        check('a kept choice that names no model is Spleeter', (await q.state())['choice'], 'spleeter')
        await br.close(q)

        # one song at a time, and the work goes on while another is sung
        q = await br.page(name='singer two songs', pre=SPLIT + "\n__split.auto = false;")
        await music(q, S['larks'])
        await q.click_on('#ka-singerbtn')
        await q.click_on('#ka-singer-go')
        await q.js("(__split.next(), __split.next(), __split.next(), 1)")
        await close_dialog(q, '#ka-singerdlg')
        check('while the work goes on the button says how far it has come', await q.text('#ka-singerbtn'), 'Taking the voice out… 0 %')
        await q.click_on('#ka-songsbtn')
        await music(q, S['wrens'])
        wid = (await q.state())['v']
        s = await q.state()
        check('another song sung meanwhile: the work goes on, and that song’s button is its own', [s['split']['on'], s['split']['mine'], await q.text('#ka-singerbtn'), s['play']], [True, False, 'Turn the singer down…', 'playing'])
        await q.click_on('#ka-singerbtn')
        check('one song at a time: the dialog says which one the page is at work on', [await q.js("document.getElementById('ka-singer-go').disabled"), await q.text('#ka-singernote'), await q.shown('#ka-singer-busy')],
              [True, 'The page is at work on “Morning Train”. One song at a time.', False])
        n = await q.js("__split.calls")
        await q.js("(b => { b.disabled = false; b.click(); b.disabled = true; return 1; })(document.getElementById('ka-singer-go'))")
        await asyncio.sleep(0.2)
        s = await q.state()
        check('and a press that reached the button all the same starts no second work', [await q.js("__split.calls") - n, s['split']['on'], s['split']['mine']], [0, True, False])
        await q.js("(__split.next(), __split.next(), 1)")
        await q.until("!KA.inspect().split.on", 3)
        await q.until(f"KA.inspect().kept.some(k => k.id === {json.dumps(vid)} && k.voice > 0)", 3)
        s = await q.state()
        check('done, the voice is kept for the song it was told from; the song on the stage is as it was, and may now have its turn',
              [s['v'], s['voice'], s['hasVoice'], s['tracks'], s['play'], await q.js("document.getElementById('ka-singer-go').disabled"), await q.text('#ka-singernote')], [wid, '', False, 1, 'playing', False, ''])
        await close_dialog(q, '#ka-singerdlg')
        await q.click_on('#ka-songsbtn')
        await q.click_on(f'#ka-minelist .ka-song-go[data-v="{vid}"]')
        await q.until("KA.inspect().play === 'playing' && KA.inspect().hasVoice", 8)
        await asyncio.sleep(0.3)
        s = await q.state()
        check('and the first song, picked again, has its slider, the singer off', [s['voice'], s['singer'], s['gains'], (await q.js(HEARD))[1] < -70], ['split', 0, [1, 0], True])
        # the song is taken off the list while its voice is worked out
        await q.click_on('#ka-songsbtn')
        await q.click_on(f'#ka-minelist .ka-song-go[data-v="{wid}"]')
        await q.until("KA.inspect().play === 'playing'", 8)
        await q.click_on('#ka-singerbtn')
        await q.click_on('#ka-singer-go')
        await q.js("(__split.next(), __split.next(), __split.next(), 1)")
        await close_dialog(q, '#ka-singerdlg')
        wname = (await q.state())['name']
        await q.click_on('#ka-songsbtn')
        await q.click_on(f'#ka-minelist .ka-song-go[data-v="{vid}"]')
        await q.until("KA.inspect().play === 'playing' && KA.inspect().hasVoice", 8)
        await q.click_on('#ka-singermore')
        await q.until("document.getElementById('ka-singerdlg').open", 2)
        n = await q.js("__split.calls")
        await q.js("(b => { const was = b.disabled; b.disabled = false; b.click(); b.disabled = was; return 1; })(document.getElementById('ka-singer-again'))")
        await asyncio.sleep(0.2)
        s = await q.state()
        check('a song whose voice is told cannot be done again with the other model while the page is at work on another song: the dialog says which, and a press that reached the button all the same starts nothing',
              [await q.js("document.getElementById('ka-singer-again').disabled"), await q.text('#ka-singer-again'), await q.text('#ka-singernote'), await q.shown('#ka-singer-done'), await q.js("__split.calls") - n, s['split']['on'], s['split']['mine']],
              [True, 'Do it again with Demucs', f'The page is at work on “{wname}”. One song at a time.', True, 0, True, False])
        await close_dialog(q, '#ka-singerdlg')
        await q.click_on('#ka-songsbtn')
        await q.click_on(f'#ka-minelist .ka-song-rm[data-rm="{wid}"]')
        await q.until("document.getElementById('ka-ask').open", 2)
        await q.click_on('#ka-ask-yes')
        await q.until(f"!KA.inspect().kept.some(k => k.id === {json.dumps(wid)})", 3)
        await q.js("(__split.next(), __split.next(), 1)")
        await asyncio.sleep(0.4)
        s = await q.state()
        check('a song taken off the list while the page is at work on it: the work stops, and nothing of the song is kept', [s['split']['on'], s['songs'], [k['id'] for k in s['kept']]], [False, [vid], [vid]])
        await br.close(q)

        # the same recording without its singer, as a second file
        q = await br.page(name='singer second file', pre=SPLIT)
        check('by how much a second file begins later is found to the sample, either way, be it louder or softer; files that are not the same recording have nothing found',
              await q.js("""(() => {
                const ctx = new OfflineAudioContext(2, 1, 44100), n = 44100 * 8;
                const make = (shift, seed, gain) => {
                  const b = ctx.createBuffer(2, n, 44100);
                  const noise = new Float32Array(n + 4000);
                  let s = seed;
                  for (let i = 0; i < noise.length; i++) { s = (Math.imul(s, 1103515245) + 12345) >>> 0; noise[i] = (s / 4294967296 - 0.5) * 0.4; }
                  for (let c = 0; c < 2; c++) { const d = b.getChannelData(c); for (let i = 0; i < n; i++) d[i] = noise[i - shift + 2000] * gain; }
                  return b;
                };
                const a = make(0, 7, 1);
                return [make(441, 7, 1), make(-300, 7, 0.5), make(0, 7, 1), make(1000, 7, 2), make(1, 7, 1), make(-1999, 7, 1), make(0, 99, 1)].map((b) => KA.test.lagOf(a, b));
              })()"""), [441, -300, 0, 1000, 1, -1999, 0])
        await music(q, S['night'])
        nid = (await q.state())['v']
        whole = await q.js(HEARD)
        await q.click_on('#ka-singerbtn')
        await q.until("document.getElementById('ka-singerdlg').open", 2)
        notes = []
        for what in ('other', 'night', 'rubbish'):
            await q.file('#ka-singer-pair', S[what], '#ka-pairfile')
            await q.until("!/Reading/.test(document.getElementById('ka-singernote').textContent) && document.getElementById('ka-singernote').textContent", 5)
            notes.append([await q.text('#ka-singernote'), (await q.state())['voice'], (await q.state())['tracks']])
        check('a second file that is another recording, the same file, or no music is not taken, and the page says why', notes,
              [['That file is 0:03 shorter than the song, so it is another recording. Open it as a song of its own.', '', 1], ['That is the same file.', '', 1], ['That file is no music that this browser can play.', '', 1]])
        await q.js("(__split.fail = 'memory', 1)")
        await q.click_on('#ka-singer-go')
        await q.until("!KA.inspect().split.on && KA.inspect().split.error", 3)
        await q.js("(__split.fail = '', 1)")
        check('(work that failed first, and said so)', await q.text('#ka-singernote'), 'This device had not the memory for it.')
        a = await q.js("[KA.inspect().time, performance.now()]")
        await q.file('#ka-singer-pair', S['night_pair'], '#ka-pairfile')
        await q.until("KA.inspect().hasVoice", 5)
        b = await q.js("[KA.inspect().time, performance.now()]")
        await asyncio.sleep(0.3)
        s = await q.state()
        heard = await q.js(HEARD)
        check('the same recording without its singer is taken, with nothing said any more of the work that failed before: the slider moves between the two files, and starts at the one without',
              [s['voice'], await q.js("KA.song().pair"), s['singer'], s['tracks'], s['gains'], s['play'], heard[1] < -45, abs(heard[3] - whole[3]) < 1, await q.text('#ka-singernote'), await q.text('#ka-singer-donetext'),
               [[k['file'] > 0, k['voice'], k['pair'] > 0] for k in s['kept']], await q.js("__split.calls")],
              ['file', {'name': 'Night Noise (instrumental).wav', 'lag': PAIR_LAG}, 0, 2, [0, 1], 'playing', True, True, '',
               'The slider beside the volume moves between this file and “Night Noise (instrumental).wav”, the version without the singer.', [[True, 0, True]], 1])
        check('no model told this song’s voice, and there is none to do it again with', [s['model'], await q.js("KA.song().model"), await q.shown('#ka-singer-again'), await q.shown('#ka-singer-remove')], ['', '', False, True])
        check('the song did not lose its place', abs((b[0] - a[0]) - (b[1] - a[1]) / 1000) < 0.12, True)
        await close_dialog(q, '#ka-singerdlg')
        await q.js(SLIDE + "('ka-singerlevel', 100)")
        await asyncio.sleep(0.3)
        heard = await q.js(HEARD)
        check('at its top the file with the singer alone', [(await q.state())['gains'], abs(heard[1] - whole[1]) < 1.5], [[1, 0], True])
        await q.js(SLIDE + "('ka-singerlevel', 50)")
        await asyncio.sleep(0.3)
        heard = await q.js(HEARD)
        check('half way, half of each: the singer at half, and the music whole, which it is only with the second file played as much later as it begins',
              [(await q.state())['gains'], abs(heard[1] - (whole[1] - 6.02)) < 1.5, abs(heard[3] - whole[3]) < 1], [[0.5, 0.5], True, True])
        await asyncio.sleep(0.7)
        r = await br.page(name='singer second file again', same_as=q, pre=SPLIT)
        await r.click_on(f'#ka-minelist .ka-song-go[data-v="{nid}"]')
        await r.until("KA.inspect().play === 'playing' && KA.inspect().hasVoice", 8)
        s = await r.state()
        check('the page opened anew has the second file too, from what is kept', [s['voice'], s['singer'], s['gains'], await r.js("KA.song().pair.lag")], ['file', 50, [0.5, 0.5], PAIR_LAG])
        await r.click_on('#ka-singermore')
        await r.click_on('#ka-singer-remove')
        await r.until("!KA.inspect().hasVoice && KA.inspect().kept[0].pair === 0", 3)
        s = await r.state()
        check('gone without: the file alone, and the second file kept no more', [s['voice'], await r.js("KA.song().pair"), s['singer'], s['gains'], [k['pair'] for k in s['kept']]], ['', None, 100, [1], [0]])
        await r.click_on('#ka-singer-go')
        await r.until("KA.inspect().hasVoice", 3)
        check('and the voice may be told from the music in its place', [(await r.state())['voice'], (await r.state())['gains']], ['split', [1, 0]])
        await close_dialog(r, '#ka-singerdlg')

        # the music without the singer, saved as a file of its own. The song has another noise on each of its sides
        # and its singer in the middle; the stand-in takes the singer's tone for the voice, all of it and nothing
        # else: what is left is the noise that went into each side of the song's file.
        m = await br.page(name='singer saved', pre=SPLIT + "\n__split.amp = 0.2; __split.took = 0;")
        await music(m, S['sides'])
        nid = (await m.state())['v']
        whole = await m.js(HEARD)
        await m.click_on('#ka-editbtn')
        await m.until("KA.inspect().edit", 2)
        await m.click_on('#ka-savebtn')
        await m.until("document.getElementById('ka-savemenu').matches(':popover-open')", 2)
        offered = await m.js(OFFERED)
        await m.js("(document.getElementById('ka-savemenu').hidePopover(), 1)")
        await m.click_on('#ka-singerbtn')
        await m.until("document.getElementById('ka-singerdlg').open", 2)
        check('a music file whose singer nobody has told from the music has no music without the singer to save: “Save…” offers the song and the words, and the singer’s dialog no file',
              [offered, await m.shown('#ka-singer-save')], [['The song', 'The words'], False])
        await m.click_on('#ka-singer-go')
        await m.until("KA.inspect().hasVoice", 3)
        await asyncio.sleep(0.2)
        check('the voice told, the dialog offers to save the music without the singer', [await m.shown('#ka-singer-save'), await m.text('#ka-singer-save'), await m.reachable('#ka-singer-save')],
              [True, 'Save the music without the singer', True])
        await m.click_on('#ka-singer-save')
        await m.until("__saved.length === 1", 3)
        first = await m.js(SAVED + "(0)")
        data = base64.b64decode(first[3])
        long = 44 + 12 * 44100 * 4
        ch, bits, rate, frames, sides = read_wav(data) if len(data) > 44 else (0, 0, 0, 0, [[], []])
        check('pressed, it saves a WAV file called after the song: two channels of 16 bits at 44.1 kHz, as long as the song to the sample; the dialog stays, and the song plays on',
              [first[:3], len(data), [ch, bits, rate, frames], await m.js("document.getElementById('ka-singerdlg').open"), (await m.state())['play']],
              [['Night Noise, two sides (instrumental).wav', 'audio/wav', long], long, [2, 16, 44100, 12 * 44100], True, 'playing'])
        noise = [hiss(12, 1), hiss(12, 5)]
        check('what is in it is the music as it went into the song’s file, each side its own, to the sample (a step either way), and nothing of the singer, who was a fifth of full in the song’s file',
              [[len(sides[c]) == len(noise[c]) and max(abs(a - b) for a, b in zip(sides[c], noise[c])) <= 1 for c in (0, 1)], sides[0] != sides[1], [tone(sides[c], VOICE_HZ) < 0.01 for c in (0, 1)],
               [round(tone(side, VOICE_HZ), 2) for side in read_wav(open(S['sides'], 'rb').read())[4]]],
              [[True, True], True, [True, True], [0.2, 0.2]])
        await close_dialog(m, '#ka-singerdlg')
        await m.js(SLIDE + "('ka-singerlevel', 60)")
        await m.click_on('#ka-savebtn')
        await m.until("document.getElementById('ka-savemenu').matches(':popover-open')", 2)
        offered = [await m.js(OFFERED), await m.text('#ka-save-music span'), await m.reachable('#ka-save-music')]
        await m.click_on('#ka-save-music')
        await m.until("__saved.length === 2", 3)
        second = await m.js(SAVED + "(1)")
        check('“Save…” offers it too now, and says what the file is; chosen there with the slider at 60 it is the same file, the singer out of it wherever the slider stands, and the menu is gone',
              [offered, second[:3], second[3] == first[3], (await m.state())['singer'], await m.js("document.getElementById('ka-savemenu').matches(':popover-open')")],
              [[['The song', 'The words', 'The music without the singer'], 'What the model left of the song, to play anywhere or open here again (.wav, about 10 MB a minute)', True], first[:3], True, 60, False])
        await m.click_on('#ka-langbtn')
        swedish = [await m.text('#ka-save-music b'), await m.text('#ka-save-music span'), await m.text('#ka-singer-save')]
        await m.click_on('#ka-langbtn')
        check('in Swedish too', swedish, ['Musiken utan sångaren', 'Det som modellen lämnade kvar av låten, att spela var som helst eller öppna här igen (.wav, omkring 10 MB per minut)', 'Spara musiken utan sångaren'])
        # a device that has not the memory for the file (the writer made to fail as a browser's does)
        await m.js("(window.__wav = KA_MODEL.wav, KA_MODEL.wav = () => { throw new RangeError('Array buffer allocation failed'); }, 1)")
        await m.click_on('#ka-savebtn')
        await m.until("document.getElementById('ka-savemenu').matches(':popover-open')", 2)
        await m.click_on('#ka-save-music')
        said = [await m.text('#ka-editnote')]
        await m.click_on('#ka-singermore')
        await m.until("document.getElementById('ka-singerdlg').open", 2)
        await m.click_on('#ka-singer-save')
        said += [await m.text('#ka-singernote'), await m.js("__saved.length")]
        ink = "getComputedStyle(document.getElementById('ka-singernote')).color"
        red = await m.js(ink)
        await m.js("(KA_MODEL.wav = window.__wav, 1)")
        await m.click_on('#ka-singer-save')
        await m.until("__saved.length === 3", 3)
        third = await m.js(SAVED + "(2)")
        check('where the device has not the memory for the file the page says so, by the menu and in the dialog (there in the colour of what went wrong, which a note has not otherwise), and saves nothing; asked again with the memory there it saves the file, and says no more of it',
              said + [red != await m.js(ink), await m.js("__saved.length"), third[3] == first[3], await m.text('#ka-singernote'), m.errors],
              ['The file could not be written: this device had not the memory for it.', 'The file could not be written: this device had not the memory for it.', 2, True, 3, True, '', []])
        await close_dialog(m, '#ka-singerdlg')
        # saved as a browser saves a file, with nothing of the test's in the way
        down = os.path.join(_made['dir'], 'downloads')
        os.makedirs(down, exist_ok=True)
        await br.b.call('Browser.setDownloadBehavior', {'behavior': 'allow', 'browserContextId': m.ctx, 'downloadPath': down})
        await m.js("(window.__onSave = KA.test.onSave, KA.test.onSave = null, 1)")
        await m.click_on('#ka-singermore')
        await m.until("document.getElementById('ka-singerdlg').open", 2)
        await m.click_on('#ka-singer-save')
        end = time.monotonic() + 10
        while time.monotonic() < end and not (os.listdir(down) == [first[0]] and os.path.getsize(os.path.join(down, first[0])) == long):
            await asyncio.sleep(0.1)
        await m.js("(KA.test.onSave = window.__onSave, 1)")
        on_disk = sorted(os.listdir(down))
        check('saved as a browser saves a file, it is on the disk under that name, byte for byte the same',
              [on_disk, on_disk == [first[0]] and open(os.path.join(down, first[0]), 'rb').read() == data, await m.js("__saved.length")], [[first[0]], True, 3])
        await close_dialog(m, '#ka-singerdlg')

        # opened here again by itself
        os.makedirs(os.path.join(_made['dir'], 'saved'), exist_ok=True)
        saved = os.path.join(_made['dir'], 'saved', os.path.basename(first[0]))
        with open(saved, 'wb') as f:
            f.write(data)
        await m.click_on('#ka-songsbtn')
        await music(m, saved)
        await asyncio.sleep(0.3)
        s = await m.state()
        heard = await m.js(HEARD)
        check('the saved file opened here is a song of its own, called by the file’s name: the music with nobody singing, as long as the song, and nothing is worked out for it',
              [s['file'], s['v'] != nid, s['name'], round(s['dur'], 3), s['voice'], s['tracks'], s['play'], heard[1] < -45, abs(heard[3] - whole[3]) < 1, await m.js("__split.calls"), await m.shown('#ka-singerbtn')],
              [True, True, 'Night Noise, two sides (instrumental)', 12, '', 1, 'playing', True, True, 1, True])
        # and as the second file of the song it was made from
        await m.click_on('#ka-songsbtn')
        await m.click_on(f'#ka-minelist .ka-song-go[data-v="{nid}"]')
        await m.until("KA.inspect().play === 'playing' && KA.inspect().hasVoice", 8)
        await m.click_on('#ka-singermore')
        await m.until("document.getElementById('ka-singerdlg').open", 2)
        await m.click_on('#ka-singer-remove')
        await m.until("!KA.inspect().hasVoice", 2)
        await m.file('#ka-singer-pair', saved, '#ka-pairfile')
        await m.until("KA.inspect().hasVoice", 5)
        await asyncio.sleep(0.3)
        s = await m.state()
        heard = await m.js(HEARD)
        check('opened as the second file of the song it was made from, it is taken for that song without its singer, begun at the same sample: the slider is back, at nought, and nothing is worked out again',
              [s['voice'], await m.js("KA.song().pair"), s['singer'], s['gains'], heard[1] < -45, abs(heard[3] - whole[3]) < 1, await m.js("__split.calls")],
              ['file', {'name': 'Night Noise, two sides (instrumental).wav', 'lag': 0}, 0, [0, 1], True, True, 1])
        check('a second file is a file already: the page offers to save no music of such a song', [await m.shown('#ka-singer-save'), await m.js("document.getElementById('ka-save-music').hidden")], [False, True])
        await close_dialog(m, '#ka-singerdlg')
        await m.js(SLIDE + "('ka-singerlevel', 50)")
        await asyncio.sleep(0.3)
        heard = await m.js(HEARD)
        check('half way the singer is at half and the music whole: the two files are in step', [(await m.state())['gains'], abs(heard[1] - (whole[1] - 6.02)) < 1.5, abs(heard[3] - whole[3]) < 1], [[0.5, 0.5], True, True])

        # a song with a performer and words: the file's name says whose song it is, and the page reads it back
        await m.js("(__split.amp = 0, __split.took = 0.125, 1)")
        await m.click_on('#ka-songsbtn')
        await music(m, S['wrens'])
        s0 = await m.state()
        await m.click_on('#ka-singerbtn')
        await m.until("document.getElementById('ka-singerdlg').open", 2)
        await m.click_on('#ka-singer-go')
        await m.until("KA.inspect().hasVoice", 3)
        await m.click_on('#ka-singer-save')
        await m.until("__saved.length === 4", 3)
        third = await m.js(SAVED + "(3)")
        await close_dialog(m, '#ka-singerdlg')
        await m.click_on('#ka-songsbtn')
        await sing(m)
        if not (await m.state())['edit']:
            await m.click_on('#ka-editbtn')
            await m.until("KA.inspect().edit", 2)
        await m.click_on('#ka-savebtn')
        opened = await m.until("document.getElementById('ka-savemenu').matches(':popover-open')", 2)
        check('a video sung after that has the song and the words to save, and no music', [(await m.state())['file'], opened, await m.js(OFFERED)], [False, True, ['A link to it', 'The song', 'The words']])
        await m.js("(document.getElementById('ka-savemenu').hidePopover(), 1)")
        saved = os.path.join(_made['dir'], 'saved', os.path.basename(third[0]))
        with open(saved, 'wb') as f:
            f.write(base64.b64decode(third[3]))
        left = read_wav(base64.b64decode(third[3]))[4][0]
        await m.click_on('#ka-songsbtn')
        await music(m, saved)
        s = await m.state()
        check('the music of a song with a performer is saved as “Performer - Song (instrumental).wav”: what the stand-in left of the music is in it (half), and the file opened here is found to be that song, with its words',
              [[s0['name'], s0['by'], s0['words'], s0['lines'] > 0], third[:3], abs(tone(left, MUSIC_HZ) - 0.125) < 0.002, [s['v'] != s0['v'], s['file'], s['name'], s['by'], s['words'], s['lines'] == s0['lines'], s['voice']]],
              [['Morning Train', 'The Wrens', 'ok', True], ['The Wrens - Morning Train (instrumental).wav', 'audio/wav', 44 + 6 * 44100 * 4], True, [True, True, 'Morning Train', 'The Wrens', 'ok', True, '']])
        for page in (p, q, r, m):
            check(f'{page.name}: no box of the browser’s own was shown', await page.js("__boxes"), 0)
        check('singer saved: nothing went wrong in the page', m.errors, [])
    finally:
        await br.end()


# ── deck: a music file's song at every size, and its look ───────────────────
async def deck():
    br = await Browser().start()
    try:
        S = sounds()
        long_name = id3_tag('A song with a name that goes on and on and on for the width of a phone and then some', 'Somebody with a long name as well, and friends')
        long_path = wav_file('long.wav', tones(4, [(MUSIC_HZ, 0.25)]), before=long_name)
        sizes = [(1920, 1080, False, 'a television'), (1440, 900, False, 'a laptop'), (1280, 720, False, 'a small laptop'), (1024, 768, False, 'a tablet on its side'), (768, 1024, True, 'a tablet'),
                 (390, 664, True, 'a phone'), (375, 548, True, 'a small phone'), (844, 340, True, 'a phone on its side'), (360, 560, True, 'a small Android')]
        meet = ("(r => { const meet = (a, b) => a.left < b.right - 0.5 && b.left < a.right - 0.5 && a.top < b.bottom - 0.5 && b.top < a.bottom - 0.5; return [meet(r[0], r[1]), meet(r[1], r[2]), meet(r[0], r[2])]; })"
                "(['ka-screen', 'ka-words', 'ka-ctl'].map(id => document.getElementById(id).getBoundingClientRect()))")
        for w, h, touch, what in sizes:
            p = await br.page(w, h, name=f'deck {w}x{h}', touch=touch, dpr=2 if touch else 1, pre=SPLIT)
            check(f'{what} ({w} x {h}), the foyer: the button for a music file can be pressed, and its row is within the window', [await p.reachable('#ka-openmusic'), await p.js(OUTSIDE + "('.ka-musicrow, .ka-musicrow > *')"), await p.js(WIDE)], [True, [], False])
            await music(p, S['larks'])
            await p.click_on('#ka-playbtn')
            await p.until("KA.inspect().play === 'paused'", 2)
            await seek(p, 6.5)
            await asyncio.sleep(0.5)
            f = await p.focus_line()
            size = await p.js("parseFloat(getComputedStyle(document.querySelector('.ka-line')).fontSize)")
            strip = await p.js("(r => [Math.round(r.width), Math.round(r.height)])(document.getElementById('ka-screen').getBoundingClientRect())")
            words = await p.js("Math.round(document.getElementById('ka-words').getBoundingClientRect().height)")
            low = w <= 640 or h <= 520
            check(f'{what}, the stage: nothing wider than the window; the strip is {96 if low else 120} high and within it; the line to sing in the middle of its screen, whole, in type of 20 px or more',
                  [await p.js(WIDE), strip[1], strip[0] <= w, await p.js(OUTSIDE + "('#ka-screen, #ka-deck, #ka-deck-name, #ka-deck-by, .ka-deck-disc')"), f['mid'] < 2, f['inside'], size >= 20], [False, 96 if low else 120, True, [], True, True, True])
            beside = h <= 520 and w >= 700
            under = await p.js("document.getElementById('ka-words').getBoundingClientRect().top >= document.getElementById('ka-screen').getBoundingClientRect().bottom - 0.5")
            check(f'{what}: the strip, the words’ screen and the controls share no room; the words are {"beside" if beside else "under"} the strip', [await p.js(meet), under], [[False, False, False], not beside])
            video = {(1920, 1080): 340, (1440, 900): 260, (1280, 720): 180, (1024, 768): 200, (768, 1024): 280, (390, 664): 180, (375, 548): 136, (360, 560): 136}.get((w, h))
            if video:
                check(f'{what}: the words have more room than under a video ({words} px)', words >= video + 60, True)
            if w <= 640 and h >= 640:
                check(f'{what}: the strip, the words and the button that plays are in the first screenful, the settings a scroll away with their top in sight', await p.js(
                    "(s => { s.scrollTop = 0; const b = s.getBoundingClientRect().bottom; return [document.getElementById('ka-screen').getBoundingClientRect().top >= s.getBoundingClientRect().top, "
                    "document.getElementById('ka-playbtn').getBoundingClientRect().bottom <= b, document.getElementById('ka-singer').getBoundingClientRect().top < b - 8, s.scrollHeight > s.clientHeight]; })(document.getElementById('ka-stage'))"), [True] * 4)
            ctl = ['#ka-playbtn', '#ka-againbtn', '#ka-seek', '#ka-vol', '#ka-singerbtn', '#ka-keydown', '#ka-keyup', '#ka-tempodown', '#ka-tempoup', '#ka-sooner', '#ka-later', '#ka-syncbtn', '#ka-repeatbtn', '#ka-sizebtn', '#ka-editbtn', '#ka-otherwords', '#ka-songsbtn', '#ka-listbtn']
            check(f'{what}: every control can be pressed, the singer’s button among them', [x for x in [(c, await p.reachable(c)) for c in ctl] if x[1] is not True], [])
            if h >= 700:
                check(f'{what}: the whole show is in the window, with nothing to scroll', await p.js("(s => s.scrollHeight <= s.clientHeight + 1)(document.getElementById('ka-stage'))"), True)
            await p.shot(f'deck-stage-{w}x{h}')
            await p.click_on('#ka-singerbtn')
            await p.until("document.getElementById('ka-singerdlg').open", 2)
            check(f'{what}: the singer’s dialog is within the window, its buttons in reach, and none of its texts lies on what follows it', [await p.js("(r => r.left >= 0 && r.top >= 0 && r.right <= innerWidth && r.bottom <= innerHeight)(document.getElementById('ka-singerdlg').getBoundingClientRect())"),
                  await p.reachable('#ka-singer-go'), await p.reachable('#ka-singer-pair'), await p.reachable('#ka-singerdlg .ka-dialog-foot [data-close]'),
                  await p.js("[...document.querySelectorAll('#ka-singerdlg .ka-dialog-body > *, #ka-singer-none > *, #ka-singerdlg .ka-model, #ka-singerdlg .ka-model > *')].filter(e => e.getClientRects().length && e.scrollHeight > e.clientHeight + 1).map(e => e.id || e.className || e.tagName)")], [True, True, True, True, []])
            check(f'{what}: the two models are each a row of the dialog’s width, one under the other, their buttons in reach, and no text of theirs is cut or wider than its row',
                  [await p.reachable('#ka-singer-models input[value="spleeter"]'), await p.reachable('#ka-singer-models input[value="demucs"]'),
                   await p.js("(m => { const b = document.querySelector('#ka-singerdlg .ka-dialog-body').getBoundingClientRect(), r = m.map(e => e.getBoundingClientRect()); "
                              "return [r.every(x => x.left >= b.left && x.right <= b.right + 0.5 && x.width > 200), r[1].top >= r[0].bottom, m.every(e => [...e.querySelectorAll('span, strong')].every(t => t.scrollWidth <= t.clientWidth + 1 || getComputedStyle(t).display === 'inline'))]; })"
                              "([...document.querySelectorAll('#ka-singerdlg .ka-model')])"),
                   await p.js("(i => i.map(e => e.getBoundingClientRect()).every(r => r.width >= 18 && r.height >= 18))([...document.querySelectorAll('#ka-singer-models input')])")],
                  [True, True, [True, True, True], True])
            await p.shot(f'deck-dialog-{w}x{h}')
            await p.click_on('#ka-singer-models input[value="demucs"]')
            await p.click_on('#ka-singer-go')
            await p.until("KA.inspect().hasVoice", 3)
            check(f'{what}: done, the offer to do it again with the other model is within the dialog and in reach, beside or under the way to go without',
                  [(await p.state())['model'], await p.text('#ka-singer-again'), await p.reachable('#ka-singer-again'), await p.reachable('#ka-singer-remove'),
                   await p.js("(r => r.left >= 0 && r.top >= 0 && r.right <= innerWidth && r.bottom <= innerHeight)(document.getElementById('ka-singerdlg').getBoundingClientRect())"),
                   await p.js("((a, b) => a.left >= b.right - 0.5 || a.top >= b.bottom - 0.5)(document.getElementById('ka-singer-again').getBoundingClientRect(), document.getElementById('ka-singer-remove').getBoundingClientRect())")],
                  ['demucs', 'Do it again with Spleeter', True, True, True, True])
            check(f'{what}: and the way to save the music without the singer: in reach, within the dialog, its words whole, and on neither of the buttons beside it',
                  [await p.text('#ka-singer-save'), await p.reachable('#ka-singer-save'),
                   await p.js("(r => r.every((a, i) => r.every((b, k) => k <= i || a.right <= b.left + 0.5 || b.right <= a.left + 0.5 || a.bottom <= b.top + 0.5 || b.bottom <= a.top + 0.5)))"
                              "(['ka-singer-remove', 'ka-singer-again', 'ka-singer-save'].map(id => document.getElementById(id).getBoundingClientRect()))"),
                   await p.js("(e => e.scrollWidth <= e.clientWidth + 1 && e.scrollHeight <= e.clientHeight + 1)(document.getElementById('ka-singer-save'))"),
                   await p.js("((b, d) => b.left >= d.left - 0.5 && b.right <= d.right + 0.5)(document.getElementById('ka-singer-save').getBoundingClientRect(), document.querySelector('#ka-singerdlg .ka-dialog-body').getBoundingClientRect())")],
                  ['Save the music without the singer', True, True, True, True])
            await p.shot(f'deck-dialog-done-{w}x{h}')
            await close_dialog(p, '#ka-singerdlg')
            ctl = [c for c in ctl if c != '#ka-singerbtn'] + ['#ka-singerlevel', '#ka-singermore']
            check(f'{what}: with the voice told from the music, the slider and the button beside it can be pressed, and all the others still', [x for x in [(c, await p.reachable(c)) for c in ctl] if x[1] is not True], [])
            check(f'{what}: nothing is wider than the window, the controls’ row is within it, and the picture on every button as large as it is drawn', [await p.js(WIDE), await p.js(OUTSIDE + "('#ka-singer, #ka-singer > *, .ka-ctl-row > *')"), await p.js(SQUEEZED)], [False, [], []])
            if touch:
                check(f'{what}: the buttons are a finger wide', await p.js("['ka-playbtn', 'ka-againbtn', 'ka-singermore', 'ka-keydown', 'ka-keyup', 'ka-tempodown', 'ka-tempoup', 'ka-sooner', 'ka-later', 'ka-repeatbtn', 'ka-sizebtn', 'ka-editbtn'].map(id => document.getElementById(id).getBoundingClientRect()).filter(r => r.height < 36 || r.width < 36).length"), 0)
            await p.shot(f'deck-slider-{w}x{h}')
            await p.click_on('#ka-sizebtn')
            await asyncio.sleep(0.5)
            f = await p.focus_line()
            big = await p.js("parseFloat(getComputedStyle(document.querySelector('.ka-line')).fontSize)")
            check(f'{what}: bigger words are bigger, the line still in the middle of its screen and whole, nothing wider than the window, every control in reach',
                  [big >= size * 1.15, f['mid'] < 2, f['inside'], await p.js(WIDE), await p.js(meet), [x for x in [(c, await p.reachable(c)) for c in ctl] if x[1] is not True]], [True, True, True, False, [False, False, False], []])
            if h >= 700:
                check(f'{what}: with nothing to scroll', await p.js("(s => s.scrollHeight <= s.clientHeight + 1)(document.getElementById('ka-stage'))"), True)
            await p.shot(f'deck-big-{w}x{h}')
            await p.click_on('#ka-sizebtn')
            await asyncio.sleep(0.3)
            await p.click_on('#ka-editbtn')
            await asyncio.sleep(0.4)
            beside = await p.js("document.getElementById('ka-edit').getBoundingClientRect().left >= document.getElementById('ka-show').getBoundingClientRect().right - 0.5")
            check(f'{what}: the words to change are {"beside" if w > 900 else "under"} the show, within the window, the strip and the words’ screen sharing no room',
                  [beside, await p.js(WIDE), await p.js(OUTSIDE + "('#ka-edit, #ka-edit input, #ka-edit button, #ka-screen')"), await p.js(meet), await p.js("Math.round(document.getElementById('ka-words').getBoundingClientRect().height)") >= 110],
                  [w > 900, False, [], [False, False, False], True])
            await p.shot(f'deck-edit-{w}x{h}')
            await p.click_on('#ka-savebtn')
            await p.until("document.getElementById('ka-savemenu').matches(':popover-open')", 2)
            check(f'{what}: “Save…” there offers the music without the singer too: the menu is within the window, its three choices in reach, and none of their words cut',
                  [await p.js(OFFERED), await p.js("(r => r.left >= 0 && r.top >= 0 && r.right <= innerWidth && r.bottom <= innerHeight)(document.getElementById('ka-savemenu').getBoundingClientRect())"),
                   [await p.reachable(c) for c in ('#ka-save-song', '#ka-save-lrc', '#ka-save-music')],
                   await p.js("[...document.querySelectorAll('#ka-savemenu button, #ka-savemenu button > *')].filter(e => e.getClientRects().length && (e.scrollWidth > e.clientWidth + 1 || e.scrollHeight > e.clientHeight + 1)).length")],
                  [['The song', 'The words', 'The music without the singer'], True, [True, True, True], 0])
            await p.shot(f'deck-savemenu-{w}x{h}')
            await p.js("(document.getElementById('ka-savemenu').hidePopover(), 1)")
            await p.click_on('#ka-edit-close')
            await p.click_on('#ka-songsbtn')
            await music(p, long_path)
            check(f'{what}: a long name is cut short on the strip, and pushes nothing out of it', [await p.js(OUTSIDE + "('#ka-screen, #ka-deck, .ka-deck-text, #ka-deck-name, #ka-deck-by')"), await p.js(WIDE),
                  await p.js("(d => { const a = d.getBoundingClientRect(), r = d.querySelector('.ka-deck-text').getBoundingClientRect(); return r.left >= a.left && r.right <= a.right + 0.5 && r.top >= a.top && r.bottom <= a.bottom; })(document.getElementById('ka-deck'))"),
                  await p.js("(e => [e.offsetWidth, e.offsetHeight])(document.querySelector('.ka-deck-disc'))"), await p.js("(e => e.scrollWidth > e.clientWidth)(document.getElementById('ka-deck-name'))") or w >= 1280],
                  [[], False, True, [52, 52] if w <= 640 else [64, 64], True])      # the record turns, so it is measured by its own box, which a long name must not squeeze
            await br.close(p)

        # the look: the two themes, every new text against its ground, less movement
        for theme in ('dark', 'light'):
            p = await br.page(1280, 800, name=f'deck look {theme}', theme=theme, pre=SPLIT)
            room = await p.js("getComputedStyle(document.querySelector('.ka')).getPropertyValue('--bg-primary').trim()")
            card = await p.js("getComputedStyle(document.querySelector('.ka')).getPropertyValue('--ka-card').trim()")
            c = await p.js(CONTRAST + f"('.ka-musicrow .ka-note, .ka-credit span', {json.dumps(room)})")
            c2 = await p.js(CONTRAST + f"('#ka-openmusic', {json.dumps(card)})")
            check(f'{theme}, the foyer: the music file’s button and what is said of it read well on their grounds', [c[0] >= 4.5, c2[0] >= 4.5], [True, True])
            await music(p, S['larks'])
            # the strip is the night's in both themes; behind the name's plate the bars are at their brightest (#151f37 is the plate over them)
            c = await p.js(CONTRAST + "('#ka-deck-name, #ka-deck-by', '#151f37')")
            check(f'{theme}, the strip: the song’s name and its performer read well, the bars behind them at their brightest', [c[0] >= 4.5, await p.js("getComputedStyle(document.querySelector('.ka-deck-text')).backgroundColor")], [True, 'rgba(13, 5, 25, 0.78)'])
            c = await p.js(CONTRAST + f"('#ka-singerbtn', {json.dumps(card)})")
            check(f'{theme}: the singer’s button reads well', c[0] >= 4.5, True)
            await p.click_on('#ka-singerbtn')
            await p.until("document.getElementById('ka-singerdlg').open", 2)
            ground = await p.js("getComputedStyle(document.getElementById('ka-singerdlg')).backgroundColor")
            c = await p.js(CONTRAST + f"('#ka-singerdlg p, #ka-singerdlg h2, #ka-singerdlg legend, .ka-model:not(:has(input:checked)) strong, .ka-model:not(:has(input:checked)) span span', {json.dumps(ground)})")
            check(f'{theme}: every text of the singer’s dialog reads well', c[0] >= 4.5, True)
            marked = await p.js("getComputedStyle(document.querySelector('.ka-model:has(input:checked)')).backgroundColor")
            c = await p.js(CONTRAST + f"('.ka-model:has(input:checked) strong, .ka-model:has(input:checked) span span', {json.dumps(marked)})")
            await p.click_on('#ka-singer-models input[value="demucs"]')
            c2 = await p.js(CONTRAST + f"('.ka-model:has(input:checked) strong, .ka-model:has(input:checked) span span', {json.dumps(marked)})")
            check(f'{theme}: the model chosen is on a ground of its own, and reads well on it, whichever of the two it is',
                  [marked != ground, c[0] >= 4.5, c2[0] >= 4.5, await p.js("document.querySelector('.ka-model:has(input:checked) strong').textContent")], [True, True, True, 'Demucs'])
            await p.click_on('#ka-singer-models input[value="spleeter"]')
            await p.js("(__split.fail = 'fetch', 1)")
            await p.click_on('#ka-singer-go')
            await p.until("KA.inspect().split.error", 3)
            c = await p.js(CONTRAST + f"('#ka-singernote', {json.dumps(ground)})")
            check(f'{theme}: and what went wrong, in its own colour', [c[0] >= 4.5, await p.js("getComputedStyle(document.getElementById('ka-singernote')).color !== getComputedStyle(document.getElementById('ka-singer-none').querySelector('p')).color")], [True, True])
            await p.js("(__split.fail = '', 1)")
            await p.click_on('#ka-singer-go')
            await p.until("KA.inspect().hasVoice", 3)
            await close_dialog(p, '#ka-singerdlg')
            c = await p.js(CONTRAST + f"('#ka-singerval', {json.dumps(room)})")
            check(f'{theme}: the slider’s number reads well', c[0] >= 4.5, True)
            await p.shot(f'deck-look-{theme}')
            await br.close(p)
        p = await br.page(1280, 800, name='deck moving')
        await music(p, S['larks'])
        check('while the song plays the record on the strip turns', await p.js("getComputedStyle(document.querySelector('.ka-deck-disc')).animationName"), 'ka-play')
        await asyncio.sleep(0.5)
        a = await p.js(DRAWN)
        await p.click_on('#ka-playbtn')
        await asyncio.sleep(1.2)
        sunk = await p.js(DRAWN)
        check('and stands still when it does not, the bars sunk to rest: under half of what was drawn, and no longer changing', [await p.js("getComputedStyle(document.querySelector('.ka-deck-disc')).animationName"), 0 < sunk < a / 2, sunk == await p.js(DRAWN)], ['none', True, True])
        await br.close(p)
        p = await br.page(1280, 800, name='deck still', motion=True)
        await music(p, S['larks'])
        await asyncio.sleep(0.6)
        a = await p.js(DRAWN)
        await asyncio.sleep(0.5)
        check('for whoever has asked for less movement the record does not turn, and the bars stand still, as low as when nothing plays',
              [await p.js("getComputedStyle(document.querySelector('.ka-deck-disc')).animationName"), await p.js(DRAWN) == a, a == sunk, (await p.state())['play']], ['none', True, True, 'playing'])
        await br.close(p)
    finally:
        await br.end()


# ── real: the voice told from the music by the real thing ───────────────────
# Not among the sections run by default: it asks the network for the trained
# models and their engines (Spleeter's 94 MB and Demucs's 203 MB, from
# huggingface.co and cdn.jsdelivr.net), as the page does when somebody asks
# for the singer to be turned down. Run it by name:
# python3 karaoke/tests/test-ui.py real
async def real():
    br = await Browser().start()
    try:
        S = sounds()
        p = await br.page(name='real')
        pinned = await p.js("Object.values(KA.test.pinned).map(f => [f.sha256.length, f.size, new URL(f.url).hostname])")
        check('the page names four files to fetch, each with the SHA-256 it must have, 94 MB in all', [len(pinned), all(x[0] == 64 for x in pinned), round(sum(x[1] for x in pinned) / 1e6), sorted({x[2] for x in pinned})], [4, True, 94, ['cdn.jsdelivr.net', 'huggingface.co']])
        pinned = await p.js("Object.values(KA.test.pinnedDemucs).map(f => [f.sha256.length, f.size, new URL(f.url).hostname])")
        check('and three for Demucs, 203 MB in all', [len(pinned), all(x[0] == 64 for x in pinned), round(sum(x[1] for x in pinned) / 1e6), sorted({x[2] for x in pinned})], [3, True, 203, ['cdn.jsdelivr.net', 'huggingface.co']])
        check('none of Demucs’s files is one of Spleeter’s: choosing the one fetches nothing of the other', await p.js("Object.values(KA.test.pinnedDemucs).filter(f => Object.values(KA.test.pinned).some(g => g.url === f.url || g.sha256 === f.sha256)).length"), 0)
        await music(p, S['night'])
        await p.click_on('#ka-singerbtn')
        await p.click_on('#ka-singer-go')
        seen = set()
        end = time.monotonic() + 600
        while time.monotonic() < end:
            s = await p.state()
            seen.add(s['split']['phase'])
            if s['hasVoice'] or s['split']['error']:
                break
            await asyncio.sleep(0.25)
        await p.until("KA.inspect().kept.some(k => k.id === KA.inspect().v && k.voice > 0)", 3)      # the voice is written to the browser's database a moment after it is on the stage
        s = await p.state()
        n = 12 * 44100
        check('the model is fetched from its own hosts, checked, and run: the voice is told from the music, and kept', [s['split']['error'], s['voice'], s['hasVoice'], s['tracks'], s['gains'], 'fetch' in seen, [k['voice'] for k in s['kept']], s['play']],
              ['', 'split', True, 2, [1, 0], True, [4 * n], 'playing'])
        kept = await p.js("caches.open('karaoke-split-1').then(c => c.keys()).then(k => k.map(r => new URL(r.url).hostname).sort())")
        check('what was fetched is kept by the browser, for the next song', kept, ['cdn.jsdelivr.net', 'cdn.jsdelivr.net', 'huggingface.co', 'huggingface.co'])
        await close_dialog(p, '#ka-singerdlg')
        await p.click_on('#ka-songsbtn')
        await music(p, S['wrens'])
        await p.click_on('#ka-singerbtn')
        t0 = time.monotonic()
        await p.click_on('#ka-singer-go')
        ok = await p.until("KA.inspect().hasVoice || KA.inspect().split.error", 120)
        took = time.monotonic() - t0
        await p.until("KA.inspect().kept.some(k => k.id === KA.inspect().v && k.voice > 0)", 3)
        s = await p.state()
        check(f'a second song is done from what is kept ({took:.1f} s)', [ok, s['split']['error'], s['voice'], s['model'], [k['voice'] for k in s['kept'] if k['id'] == s['v']]], [True, '', 'split', 'spleeter', [4 * 6 * 44100]])

        # a voice among music, known to the sample: is what a model answers with that voice?
        talk = spoken()
        frames = 6 * 44100
        told = loud = None
        if talk:
            frames = len(talk[1])
            ref = array.array('h', talk[1])
            if sys.byteorder == 'big':
                ref.byteswap()
            told = TOLD + '(' + json.dumps(base64.b64encode(ref.tobytes()).decode('ascii')) + ')'
            loud = LOUD + '(' + json.dumps(base64.b64encode(ref.tobytes()).decode('ascii')) + ')'
            await close_dialog(p, '#ka-singerdlg')
            await p.click_on('#ka-songsbtn')
            await music(p, talk[0])
            await p.click_on('#ka-singerbtn')
            await p.click_on('#ka-singer-go')
            await p.until("KA.inspect().hasVoice || KA.inspect().split.error", 120)
            got = await p.js(told)
            print(f'   (Spleeter: the voice told is {got} dB above what is wrong in it, left and right)')
            check('a voice among music (the Mac’s speech over a band of the test’s making): what Spleeter answers with is that voice, 6 dB or more above what is wrong in it', [(await p.state())['split']['error'], got is not None and min(got) >= 6], ['', True])
            much = await p.js(loud)
            print(f'   (and holds {much} of that voice, left and right)')
            check('and as loud as the voice was: no less than 0.8 of it is in the answer, and no more than 1.1', [much is not None and all(0.8 <= x <= 1.1 for x in much)], [True])
        else:
            print('   (no voice to be had here, which takes the say of macOS: whether what a model answers with is the voice is not tried)')

        # Demucs: the same song done again with the other model
        async def done(page, limit):
            seen, engines = set(), set()
            end = time.monotonic() + limit
            while time.monotonic() < end:
                s = await page.state()
                seen.add(s['split']['phase'])
                engines.add(s['split']['engine'])
                if (not s['split']['on']) and (s['hasVoice'] or s['split']['error']):
                    break
                await asyncio.sleep(0.2)
            return seen, engines - {''}
        t0 = time.monotonic()
        await p.click_on('#ka-singer-again')
        seen, engines = await done(p, 900)
        took = time.monotonic() - t0
        await p.until("KA.inspect().kept.some(k => k.id === KA.inspect().v && k.voice > 0)", 3)
        s = await p.state()
        engine = s['split']['engine']
        print(f'   (Demucs ran on {engine!r}: {took:.1f} s for its fetch and {frames // 44100} s of music)')
        check('Demucs is fetched from its own hosts, checked, and run, on the graphics processor or in WebAssembly: the voice is the song’s now, told by Demucs, and kept',
              [s['split']['error'], s['voice'], s['model'], s['hasVoice'], s['tracks'], s['singer'], 'fetch' in seen, engine in ('webgpu', 'wasm'), sorted(engines) == [engine], [k['voice'] for k in s['kept'] if k['id'] == s['v']],
               await p.text('#ka-singer-donetext')],
              ['', 'split', 'demucs', True, 2, 0, True, True, True, [4 * frames], 'The singer’s voice has been told from the music by Demucs: the slider beside the volume turns it down, or up.'])
        pieces = math.ceil(frames / (0.75 * 343980))
        check(f'the song was done in pieces of 7.8 s, each beginning three quarters of a piece after the one before, so that each shares a quarter with the next: {pieces} of them',
              [s['split']['done'], s['split']['of']], [pieces, pieces])
        first = None
        if told:
            first = await p.js(told)
            await p.js("(window.__first = KA.test.told().map((a) => a.slice()), 1)")
            print(f'   (Demucs on {engine!r}: the voice told is {first} dB above what is wrong in it, left and right)')
            check('what Demucs answers with is that voice, 9 dB or more above what is wrong in it, and 2 dB or more above Spleeter’s', [first is not None and min(first) >= 9, first is not None and min(a - b for a, b in zip(first, got)) >= 2], [True, True])
            much = await p.js(loud)
            print(f'   (and holds {much} of that voice, left and right)')
            check('and as loud as the voice was: no less than 0.85 of it is in the answer, and no more than 1.1', [much is not None and all(0.85 <= x <= 1.1 for x in much)], [True])
        # (the song is some seconds long, and may have ended meanwhile, or be about to: it is started over to be listened to)
        await close_dialog(p, '#ka-singerdlg')
        if (await p.state())['play'] == 'playing':
            await seek(p, 0)
        else:
            await p.click_on('#ka-playbtn')
        await p.until("KA.inspect().play === 'playing' && KA.inspect().time < 3", 4)
        await asyncio.sleep(0.3)
        s = await p.state()
        heard = await p.js(HEARD)
        check('what it answered is sound: with the singer off the song plays on two tracks, something of it is heard, and nothing louder than a file can be',
              [s['play'], s['gains'], max(heard[0], heard[3]) > -90, max(heard) < 0, all(isinstance(x, (int, float)) and x == x for x in heard)], ['playing', [1, 0], True, True, True])
        await p.click_on('#ka-singermore')
        await p.until("document.getElementById('ka-singerdlg').open", 2)
        kept = await p.js("caches.open('karaoke-split-1').then(c => c.keys()).then(k => k.map(r => new URL(r.url).hostname).sort())")
        check('what was fetched for it is kept by the browser beside Spleeter’s', kept, ['cdn.jsdelivr.net'] * 4 + ['huggingface.co'] * 3)
        if engine == 'webgpu':
            # the same in WebAssembly alone, as a browser without a graphics processor for the page has it
            await p.js("(KA.test.splitEngine = 'wasm', 1)")
            await p.click_on('#ka-singer-remove')
            await p.until("!KA.inspect().hasVoice", 2)
            await p.click_on('#ka-singer-models input[value="demucs"]')
            t0 = time.monotonic()
            await p.click_on('#ka-singer-go')
            await p.until("KA.inspect().split.engine || KA.inspect().split.error", 120)
            slow = [(await p.state())['split']['engine'], await p.shown('#ka-singer-slow')]
            seen, engines = await done(p, 900)
            took = time.monotonic() - t0
            s = await p.state()
            check(f'in WebAssembly alone Demucs is done too, from what is kept, and the dialog says meanwhile that it is slow here ({took:.1f} s)',
                  [slow, s['split']['error'], s['voice'], s['model'], s['hasVoice'], sorted(engines)], [['wasm', True], '', 'split', 'demucs', True, ['wasm']])
            if told:
                got = await p.js(told)
                print(f'   (Demucs in WebAssembly: {got} dB)')
                check('and answers with the same voice as on the graphics processor, to a quarter of a dB', [got is not None and first is not None and max(abs(a - b) for a, b in zip(got, first)) <= 0.25], [True])
            await p.js("(KA.test.splitEngine = '', 1)")
        else:
            print('   (this Chrome has no graphics processor for the page: Demucs was run in WebAssembly only. Start Chrome without --disable-gpu to run it on the graphics processor too.)')
        # A graphics processor that is there by name and fails when the model is put on it: the worker is given
        # one such (a module of the test's, run before the worker's own), and must go on in WebAssembly.
        fake = ("Object.defineProperty(self.navigator, 'gpu', { configurable: true, value: { requestAdapter: async () => ({ requestDevice: async () => ({ destroy() {} }) }) } });")
        await p.js("(KA.test.splitWorker = URL.createObjectURL(new Blob([" + json.dumps(f'import "data:text/javascript,{urllib.parse.quote(fake)}";\nimport "{ORIGIN}/karaoke/js/karaoke-split-worker.js";\n') + "], { type: 'text/javascript' })), 1)")
        await p.click_on('#ka-singer-remove')
        await p.until("!KA.inspect().hasVoice", 2)
        await p.click_on('#ka-singer-models input[value="demucs"]')
        t0 = time.monotonic()
        await p.click_on('#ka-singer-go')
        seen, engines = await done(p, 300)
        took = time.monotonic() - t0
        s = await p.state()
        check(f'a graphics processor that fails when the model is put on it is given up: Demucs is done in WebAssembly ({took:.1f} s)',
              [s['split']['error'], await p.text('#ka-singernote'), s['voice'], s['model'], s['hasVoice'], sorted(engines)], ['', '', 'split', 'demucs', True, ['wasm']])
        if told and first:
            got = await p.js(told)
            check('and answers with the same voice', [got is not None and max(abs(a - b) for a, b in zip(got, first)) <= 0.25], [True])
        await p.js("(KA.test.splitWorker = '', 1)")
        await close_dialog(p, '#ka-singerdlg')
        if told and first:
            # each of a song's two sides is done as itself: the same song with its sides changed over
            await p.click_on('#ka-songsbtn')
            await music(p, talk[2])
            await p.click_on('#ka-singerbtn')
            await p.click_on('#ka-singer-models input[value="demucs"]')
            await p.click_on('#ka-singer-go')
            seen, engines = await done(p, 900)
            s = await p.state()
            alike = await p.js(ALIKE)
            print(f'   (the same song with its sides changed over, on {sorted(engines)}: the first voice is {alike} dB above what the two differ by)')
            check('the same song with its two sides changed over gets the same voice from Demucs, its sides changed over: the one voice is 30 dB or more above what the two differ by',
                  [s['split']['error'], s['model'], s['hasVoice'], sorted(engines) == [engine], alike is not None and min(alike) >= 30], ['', 'demucs', True, True, True])
            await close_dialog(p, '#ka-singerdlg')

        # a file that is not the one the page was written for
        changed = 'A file fetched for this was not the one this page was written for, and was not used.'
        missing = 'What the page needs for this could not be fetched. Check the connection, and whether something blocks cdn.jsdelivr.net or huggingface.co.'
        for model, what, change, text in [
                ('spleeter', 'with other bytes than the page names', "f.ort = Object.assign({}, f.ort, { sha256: '0'.repeat(64) })", changed),
                ('spleeter', 'that is not there', "f.ort = Object.assign({}, f.ort, { url: f.ort.url.replace('ort.wasm.bundle.min.mjs', 'no-such-file.mjs') })", missing),
                ('demucs', 'with other bytes than the page names', "f.ort = Object.assign({}, f.ort, { sha256: '0'.repeat(64) })", changed),
                ('demucs', 'that is not there', "f.ort = Object.assign({}, f.ort, { url: f.ort.url.replace('ort.webgpu.bundle.min.mjs', 'no-such-file.mjs') })", missing)]:
            q = await br.page(name=f'real {model} {what}', same_as=p)
            src = await q.js("(f => { " + change + f"; KA.test[{json.dumps('demucsFiles' if model == 'demucs' else 'splitFiles')}] = f; return Object.keys(f).sort(); }})"
                             f"(JSON.parse(JSON.stringify(KA.test[{json.dumps('pinnedDemucs' if model == 'demucs' else 'pinned')}])))")
            check(f'{model}, {what}: the test has the page’s own files to change one of', src, ['model', 'ort', 'wasm'] if model == 'demucs' else ['accompaniment', 'ort', 'vocals', 'wasm'])
            await q.click_on('#ka-minelist .ka-song-go')
            await q.until("KA.inspect().play === 'playing'", 8)
            if (await q.state())['hasVoice']:
                await q.click_on('#ka-singermore')
                await q.click_on('#ka-singer-remove')
                await q.until("!KA.inspect().hasVoice", 2)
            else:
                await q.click_on('#ka-singerbtn')
            await q.click_on(f'#ka-singer-models input[value="{model}"]')
            await q.click_on('#ka-singer-go')
            await q.until("KA.inspect().split.error", 60)
            s = await q.state()
            check(f'{model}: a file {what} is not used, and the page says so', [await q.text('#ka-singernote'), s['split']['model'], s['voice'], s['model'], s['hasVoice']], [text, model, '', '', False])
            await br.close(q)
        check('real: no box of the browser’s own was shown, and nothing went wrong in the page', [await p.js("__boxes"), p.errors], [0, []])
    finally:
        await br.end()


async def moved(p, t, slid=False):
    """The video, which stands still, is at t, and the page has drawn that: no line that somebody went to a moment ago is
    looked at any more, the bar has been set (the test puts it elsewhere first), and (slid) the line to look at has come
    to rest in the middle of its screen."""
    await p.js(f"(__yt.players[0].t = {t}, 1)")
    ok = await p.until("KA.inspect().goal === -1", 5)
    await p.js("(s => (s.value = s.value > 500 ? 0 : 1000, 1))(document.getElementById('ka-seek'))")
    ok = await p.until(f"Number(document.getElementById('ka-seek').value) === Math.round({t} / KA.inspect().dur * 1000)", 5) and ok
    if slid:
        ok = await p.until(AT_REST, 5) and ok
    if not ok:
        raise RuntimeError(f'{p.name}: the page has not drawn {t} s')


async def press_line(p, n):
    """A press on the nth line of the words, in the middle of what can be seen of it: the box cuts the outermost ones."""
    await p.until(AT_REST, 5)
    at = await p.js(f"((l, b) => {{ const r = l.getBoundingClientRect(), s = b.getBoundingClientRect(), y0 = Math.max(r.top, s.top), y1 = Math.min(r.bottom, s.bottom); return y1 - y0 > 8 ? [(r.left + r.right) / 2, (y0 + y1) / 2] : null; }})"
                    f"(document.querySelector('.ka-line:nth-child({n})'), document.getElementById('ka-lyrics'))")
    if at is None:
        raise RuntimeError(f'{p.name}: line {n} cannot be seen')
    for kind, held in (('mouseMoved', 0), ('mousePressed', 1), ('mouseReleased', 0)):
        await p.call('Input.dispatchMouseEvent', {'type': kind, 'x': at[0], 'y': at[1], 'buttons': held, **({} if kind == 'mouseMoved' else {'button': 'left', 'clickCount': 1})})
    await asyncio.sleep(0.05)


# ── byword: a time for each word ────────────────────────────────────────────
def lamp_song(**more):
    """Lamplight as the page kept it before it asked for the words' own times: each line with its time, and by which number the database has them."""
    lines = [{'t': l[0], 'text': l[2]} for l in LAMP]
    s = a_song(WORDS, name='Lamplight', artist='The Larks', lines=lines, src={'from': 'lrclib', 'id': 42, 'track': 'Lamplight', 'artist': 'The Larks', 'dur': 80, 'chosen': False})
    s.update({'orig': [dict(l) for l in s['lines']]})
    s.update(more)
    return s


# How far the line in the middle has come: how many of its words are full, and how full the one being sung is.
FILLED = "(l => [l.querySelectorAll('.ka-w.is-sung').length, [...l.querySelectorAll('.ka-w')].map(w => w.style.getPropertyValue('--p')).filter(Boolean).map(parseFloat).map(Math.round)])(document.querySelector('.ka-line.is-focus'))"
ASKED = "__net.log.filter(u => u.includes('lrclib')).map(u => new URL(u)).map(u => u.pathname + u.search)"


# The database's answer about one recording comes when the test lets it.
HOLD = "\n__net.hold = new Promise((r) => { __net.let = r; });"


async def byword():
    br = await Browser().start()
    try:
        # of the recording with a time for each word the lines alone say 0:27 of the first: not what the page goes by
        p = await br.page(name='byword', pre="\n(s => { s.syncedLyrics = s.syncedLyrics.replace('[00:24.00]', '[00:27.00]'); })(__net.songs.find(s => s.id === 42));")
        await sing(p, WORDS)
        s = await p.state()
        check('a song that the database has twice, once with a time for each word: that one is taken, and the page says so of the words',
              [await p.js("KA.song().src.id"), s['timedBy'], s['byWord'], await p.text('#ka-wordsby-text')], [42, 'word', True, 'Words: Lamplight · The Larks, from LRCLIB, timed word by word'])
        await paused(p, 24.3)
        got = []
        for t in (24.3, 25.35, 26.6, 27.2, 27.7, 28.2):
            await moved(p, t)
            got.append(await p.js(FILLED))
        check('each word fills from its own time to the next one’s; one with a long rest after it is full before the rest is over', got, [[0, [50]], [1, [50]], [1, [100]], [2, [50]], [3, [50]], [4, []]])

        # the recording whose lines alone are timed, chosen by hand
        await p.click_on('#ka-otherwords')
        await p.until("document.querySelectorAll('#ka-wlist .ka-song-go').length > 1", 3)
        tags = "Object.fromEntries([...document.querySelectorAll('#ka-wlist .ka-song-go')].map(b => [b.dataset.k, [...b.querySelectorAll('.ka-tag')].map(t => t.textContent)]))"
        check('“Other words…” says of each recording whether its words are timed', await p.js(tags), {'0': ['the video’s length', 'word by word'], '1': ['the video’s length']})
        check('and when its first line comes, by the times that the page would take', await p.js("[...document.querySelectorAll('#ka-wlist .ka-song-by')].map(b => b.textContent.split(' · ').slice(0, 2))"), [['1:20', 'first line at 0:24'], ['1:20', 'first line at 0:24']])
        await p.click_on('#ka-wlist .ka-song-go[data-k="1"]')
        await p.until("KA.song().src.id === 41", 3)
        s = await p.state()
        check('the other one taken: its lines’ times, and nothing said of words', [s['timedBy'], s['byWord'], await p.text('#ka-wordsby-text')], ['line', False, 'Words: Lamplight · The Larks, from LRCLIB'])
        await moved(p, 26.6)
        check('its words share the line’s time by their syllables, as before', (await p.js(FILLED))[0] >= 2)
        await p.click_on('#ka-editbtn')
        await p.click_on('#ka-savebtn')
        await p.until("document.getElementById('ka-savemenu').matches(':popover-open')", 2)
        check('of such words there is no word-by-word file to save', await p.js(OFFERED), ['A link to it', 'The song', 'The words'])
        await p.js("(document.getElementById('ka-savemenu').hidePopover(), 1)")
        await p.click_on('#ka-pickbtn')
        await p.until("document.getElementById('ka-pick').open", 2)
        await p.click_on('#ka-wlist .ka-song-go[data-k="0"]')
        await p.until("KA.song().src.id === 42", 3)

        # written to files, and read back
        async def saved(button):
            await p.click_on('#ka-savebtn')
            await p.until("document.getElementById('ka-savemenu').matches(':popover-open')", 2)
            await p.click_on(button)
            return await p.js("__saved.at(-1)")
        plain, words, song = await saved('#ka-save-lrc'), await saved('#ka-save-lrcw'), await saved('#ka-save-song')
        head = '[ti:Lamplight]\n[ar:The Larks]\n[length:1:20]\n'
        check('“The words” are lines with their times, as every player reads them; “The words, word by word” has a time before each word and after the last', [plain[0], plain[1].startswith(head + '[00:24.00] Lamplight on the water\n'), '<' in plain[1], words[0], words[1].split('\n')[3]],
              ['the-larks-lamplight.lrc', True, False, 'the-larks-lamplight.lrc', '[00:24.00] <00:24.00> Lamplight <00:24.60> on <00:27.00> the <00:27.40> water <00:28.00>'])
        check('the song’s own file has them as well', json.loads(song[1])['song']['lines'][0], {'t': 24, 'text': 'Lamplight on the water', 'w': [0, 0.6, 3, 3.4], 'e': 4})
        folder = tempfile.mkdtemp(prefix='katest-words-')
        try:
            path = os.path.join(folder, 'words.lrc')
            with open(path, 'w', encoding='utf-8') as f:
                f.write(words[1])
            before = await p.js("KA.song().lines")
            await p.js("(KA.song().lines = [], 1)")
            await p.file('#ka-openwords', path)
            check('and such a file of words opened gives each word its time again', [await p.js("KA.song().lines"), (await p.state())['byWord']], [before, True])
        finally:
            shutil.rmtree(folder, ignore_errors=True)
        await p.js("(i => (i.focus(), i.select(), 1))(document.querySelector('#ka-rows .ka-row:nth-child(1) .ka-row-text'))")
        await p.type_keys('Candles in the kitchen')
        await moved(p, 26.6)
        check('a line written over with as many words is sung by the times that were there', [(await p.focus_line())['text'], await p.js(FILLED)], ['Candles in the kitchen', [1, [100]]])
        for k in range(await p.js("document.querySelectorAll('#ka-rows .ka-row').length")):
            await p.js(f"(i => {{ if (i.value) {{ i.value = 'Another one of so many words as no line has'; i.dispatchEvent(new Event('input', {{ bubbles: true }})); i.dispatchEvent(new Event('change', {{ bubbles: true }})); }} }})(document.querySelector('#ka-rows .ka-row:nth-child({k + 1}) .ka-row-text'))")
        check('with every line of another number of words none has times of its words, and the page no longer says so', [(await p.state())['byWord'], await p.text('#ka-wordsby-text')], [False, 'Words: Lamplight · The Larks, from LRCLIB (changed by you)'])
        await br.close(p)

        # songs that are in the list from before
        p = await br.page(name='byword kept', store={'songs': [lamp_song()]})
        await p.click_on('#ka-minelist .ka-song-go')
        check('a song kept from before, its lines alone timed: the database is asked once whether it has the words’, by the number the words have there, and they are the song’s',
              [await p.until("KA.inspect().timedBy === 'word'", 4), await p.js(ASKED), (await p.state())['byWord'], (await p.state())['edited'], await p.js("KA.song().lines[0]")],
              [True, ['/api/get/42'], True, False, {'t': 24, 'text': 'Lamplight on the water', 'w': [0, 0.6, 3, 3.4], 'e': 4}])
        await paused(p, 25.35)
        check('and are sung by them at once', await p.js(FILLED), [1, [50]])
        await p.click_on('#ka-songsbtn')
        await p.click_on('#ka-minelist .ka-song-go')
        await p.until("KA.inspect().play === 'playing'", 4)
        check('and not again the next time', [await p.js(ASKED), (await p.state())['byWord']], [['/api/get/42'], True])
        await br.close(p)

        # the answer that there are no such times, come when everything else has long been kept
        stored = "(JSON.parse(localStorage.getItem('karaoke.v2')).songs[0] || {})"
        p = await br.page(name='byword kept for good', store={'songs': [lamp_song(src=dict(lamp_song()['src'], id=41))]}, pre=HOLD)
        await p.click_on('#ka-minelist .ka-song-go')
        await p.until(stored + ".at > 0 && " + ASKED + ".length === 1 && KA.inspect().play === 'playing'", 5)
        await asyncio.sleep(1)
        a = await p.js(stored + '.src.by')
        await p.js("(__net.let(), 1)")
        check('it is kept with the song that the database has been asked, and has none', [a, await p.until(stored + ".src.by === 'line'", 4)], ['', True])
        await br.close(p)

        # the words are others when the answer comes; and an answer that is another recording's
        p = await br.page(name='byword late', store={'songs': [lamp_song()]}, pre=HOLD)
        await p.click_on('#ka-minelist .ka-song-go')
        await p.until(ASKED + '.length === 1', 4)
        await p.click_on('#ka-otherwords')
        await p.until("document.querySelectorAll('#ka-wlist .ka-song-go').length > 1", 4)
        await p.click_on('#ka-wlist .ka-song-go[data-k="1"]')
        await p.until("KA.song().src.id === 41", 4)
        await p.js("(__net.let(), new Promise((r) => setTimeout(() => r(1), 200)))")
        check('an answer that comes when the song has other words by then changes nothing', [await p.js("KA.song().src.id"), (await p.state())['timedBy'], (await p.state())['byWord']], [41, 'line', False])
        await br.close(p)
        p = await br.page(name='byword another', store={'songs': [lamp_song()]}, pre="\n__net.other = 77;")
        await p.click_on('#ka-minelist .ka-song-go')
        await p.until(ASKED + '.length === 1', 4)
        await p.js("new Promise((r) => setTimeout(() => r(1), 200))")
        check('nor does one that is of another recording than was asked for', [(await p.state())['timedBy'], (await p.state())['byWord']], ['', False])
        await br.close(p)

        p = await br.page(name='byword kept lines', store={'songs': [lamp_song(src=dict(lamp_song()['src'], id=41))]})
        await p.click_on('#ka-minelist .ka-song-go')
        check('where the database has none, the lines are as they were', [await p.until("KA.inspect().timedBy === 'line'", 4), (await p.state())['byWord'], await p.js("KA.song().lines[0]")], [True, False, {'t': 24, 'text': 'Lamplight on the water'}])
        await p.click_on('#ka-songsbtn')
        await p.click_on('#ka-minelist .ka-song-go')
        await p.until("KA.inspect().play === 'playing'", 4)
        check('and that too is asked once', await p.js(ASKED), ['/api/get/41'])
        await br.close(p)

        mine = lamp_song()
        mine['lines'][0]['text'] = 'Candles in the kitchen'
        for what, song in (('changed by somebody', mine), ('moved by somebody', lamp_song(shift=0.4)), ('moved for the video without the singer', lamp_song(alt={'v': KARA, 'title': '', 'shift': 0.5}))):
            p = await br.page(name=f'byword {what}', store={'songs': [song]})
            await p.click_on('#ka-minelist .ka-song-go')
            check(f'words {what} are left as they are', [await p.until("KA.inspect().timedBy === 'line'", 4), (await p.state())['byWord'], await p.js("KA.song().lines.map(l => [l.t, l.text])"), (await p.state())['shift']],
                  [True, False, [[l['t'], l['text']] for l in song['lines']], song['shift']])
            await br.close(p)
        p = await br.page(name='byword at work', store={'songs': [lamp_song()]}, pre=HOLD)
        await p.click_on('#ka-minelist .ka-song-go')
        await p.click_on('#ka-editbtn')
        await p.until("KA.inspect().edit && __net.log.some(u => u.includes('/api/get/'))", 5)
        await p.js('(__net.let(), 1)')
        check('and so are they while somebody has them open to change', [await p.until("KA.inspect().timedBy === 'line'", 5), (await p.state())['byWord']], [True, False])
        await br.close(p)
        p = await br.page(name='byword no answer', store={'songs': [lamp_song()]}, pre="\n__net.down.lrclib = true;")
        await p.click_on('#ka-minelist .ka-song-go')
        await p.until("KA.inspect().play === 'playing'", 4)
        await p.until("__net.log.some(u => u.includes('/api/get/'))", 3)
        check('a database that does not answer changes nothing, and nothing is said', [(await p.state())['timedBy'], (await p.state())['words'], await p.shown('#ka-wordsmsg'), await p.text('#ka-wordsby-text')], ['', 'ok', False, 'Words: Lamplight · The Larks, from LRCLIB'])
        await p.js("(__net.down.lrclib = false, 1)")
        await p.click_on('#ka-songsbtn')
        await p.click_on('#ka-minelist .ka-song-go')
        check('it is asked again when the song is sung again', await p.until("KA.inspect().timedBy === 'word' && KA.inspect().byWord", 4))
        await br.close(p)
    finally:
        await br.end()


# ── about: the wait, and ways about in the song ─────────────────────────────
# A stand-in for the browser's lock on a screen that would go dark: __wake.on is how many there are.
WAKE = r"""
window.__wake = { on: 0, asked: 0, last: null, no: false };
Object.defineProperty(navigator, 'wakeLock', { configurable: true, value: { request: async (kind) => {
  __wake.asked++;
  if (__wake.no) throw new DOMException('no', 'NotAllowedError');
  __wake.on++;
  const l = new EventTarget();
  l.kind = kind; l.released = false;
  l.release = async () => { if (!l.released) { l.released = true; __wake.on--; l.dispatchEvent(new Event('release')); } };
  return __wake.last = l;
} } });
"""
MAP = "[...document.querySelectorAll('#ka-map i')].map(i => [i.className, Math.round(parseFloat(i.style.left) * 100) / 100, Math.round(parseFloat(i.style.width) * 100) / 100])"
TIP = "(t => t.getClientRects().length ? t.textContent.replace(/\\s+/g, ' ').trim() : null)(document.getElementById('ka-seektip'))"


async def pointed(p, part):
    """The mouse over the bar that moves in the song, so far along it."""
    r = await p.rect('#ka-seek')
    await p.call('Input.dispatchMouseEvent', {'type': 'mouseMoved', 'x': r[0] + 9 + (r[2] - 18) * part, 'y': r[1] + r[3] / 2})
    await asyncio.sleep(0.15)


async def about():
    br = await Browser().start()
    try:
        p = await br.page(name='about', pre=WAKE)
        await sing(p, WORDS)
        await paused(p, 3)
        wait = lambda: p.js("[document.getElementById('ka-wait').getClientRects().length > 0, document.getElementById('ka-wait-time').textContent, document.getElementById('ka-skip').getClientRects().length > 0]")
        check('a song that begins with 24 seconds of music: what is to be sung, whose song it is, and how long it is until the singing',
              [await p.js("[...document.querySelectorAll('.ka-line-card.is-focus span')].map(s => s.textContent)"), await wait(), await p.text('#ka-skip'), (await p.state())['wait']], [['Lamplight', 'The Larks', ''], [True, '0:21', True], 'Skip to the singing', 21])
        await moved(p, 17.9)
        a = await wait()
        await moved(p, 18.1)
        b = await wait()
        await moved(p, 21.1)
        c = await wait()
        check('it counts down; with six seconds left there is nothing more to skip, and with three the first line is there, counted in', [a, b, c[0], (await p.focus_line())['text'], (await p.focus_line())['count']], [[True, '0:07', True], [True, '0:06', False], False, 'Lamplight on the water', '3'])
        await moved(p, 3)
        await p.click_on('#ka-skip')
        s = await p.state()
        check('“Skip to the singing” goes to three seconds before the first line, and a video that was paused stays so', [s['time'], s['play'], (await p.focus_line())['count']], [21, 'paused', '3'])
        await moved(p, 48)
        check('in a silence in the middle of the song the same, over the notes', [await wait(), await p.text('.ka-line.is-focus')], [[True, '0:18', True], '♪ ♪ ♪'])
        await p.blur()
        await p.key('s')
        check('the key S skips it too', (await p.state())['time'], 63)
        await moved(p, 31)
        await p.key('s')
        check('and does nothing where somebody is singing', [(await p.state())['time'], (await wait())[0]], [31, False])
        await moved(p, 19)
        await p.key('s')
        check('with five seconds left it goes to the three before the line as well, never back', (await p.state())['time'], 21)

        # lines
        await moved(p, 30, slid=True)
        await press_line(p, 5)
        f = await p.focus_line()
        check('a line pressed is gone to: played from a moment before it, and in the middle at once', [(await p.state())['time'], f['text'], f['state'], f['mid'] < 2 or await p.until("(l => { const r = l.getBoundingClientRect(), b = document.getElementById('ka-lyrics').getBoundingClientRect(); return Math.abs((r.top + r.bottom) / 2 - (b.top + b.bottom) / 2) < 2; })(document.querySelector('.ka-line.is-focus'))", 2)],
              [36.4, 'Nobody at all', 'up', True])
        await moved(p, 31)
        await p.key('ArrowUp')
        a = (await p.state())['time']
        await p.key('ArrowUp')
        b = (await p.state())['time']
        await p.key('ArrowDown')
        await p.key('ArrowDown')
        c = (await p.state())['time']
        check('the arrow up goes to the beginning of the line that is sung, once more to the one before it; down to the next', [round(x, 2) for x in (a, b, c)], [28.4, 23.4, 32.4])
        await p.key('ArrowDown')
        await p.key('ArrowDown')
        a = await p.state()
        await p.key('ArrowDown')
        b = await p.state()
        await p.key('ArrowDown')
        check('over a silence to the line after it, and from the last line no further', [round(a['time'], 2), round(b['time'], 2), round((await p.state())['time'], 2), (await p.focus_line())['text']], [65.4, 69.4, 69.4, 'Morning over all'])
        await moved(p, 3)
        await p.key('ArrowUp')
        a = (await p.state())['time']
        await p.key('ArrowDown')
        check('before the first line there is none to go up to, and down is that line', [a, round((await p.state())['time'], 2)], [3, 23.4])
        # a line gone to, and at once somewhere else: the next step is from there
        await p.js("(window.__keys = [], addEventListener('keydown', (e) => __keys.push(e.key + (e.defaultPrevented ? '' : ', and the browser has it as well'))), 1)")
        await moved(p, 30)
        await p.key('ArrowDown')
        await p.key('ArrowLeft', vk=37)
        a = (await p.state())['time']
        await p.key('ArrowDown')
        check('five seconds back from a line gone to, and one line on from there', [round(x, 2) for x in (a, (await p.state())['time'])], [27.4, 28.4])
        check('no key of these scrolls the page as well', await p.js('__keys'), ['ArrowDown', 'ArrowLeft', 'ArrowDown'])
        bar = await p.rect('#ka-seek')
        x = lambda t: bar[0] + 9 + (bar[2] - 18) * t / 80
        await moved(p, 30)
        await p.key('ArrowDown')
        for kind, held in (('mousePressed', 1), ('mouseReleased', 0)):
            await p.call('Input.dispatchMouseEvent', {'type': kind, 'x': x(25), 'y': bar[1] + bar[3] / 2, 'button': 'left', 'buttons': held, 'clickCount': 1})
        await p.blur()
        a = (await p.state())['time']
        await p.key('ArrowDown')
        check('and the same after the bar was moved', [abs(a - 25) < 0.2, round((await p.state())['time'], 2)], [True, 28.4])
        await moved(p, 30.5)
        r = await p.js("[1, 3].map(k => (b => [b.left + b.width / 2, b.top + b.height / 2])(document.querySelectorAll('.ka-line.is-focus .ka-w')[k].getBoundingClientRect()))")
        for kind, at, held in (('mousePressed', r[0], 1), ('mouseMoved', r[1], 1), ('mouseReleased', r[1], 0)):
            await p.call('Input.dispatchMouseEvent', {'type': kind, 'x': at[0], 'y': at[1], 'button': 'left', 'buttons': held, 'clickCount': 1})
        await asyncio.sleep(0.1)
        check('words marked with the mouse, to be copied, are no line pressed', [len(await p.js("getSelection().toString()")) > 3, (await p.state())['time']], [True, 30.5])
        await p.js("(getSelection().removeAllRanges(), document.querySelector('.ka-line:last-child').scrollIntoView({ block: 'nearest' }), 1)")
        check('a line further down brought into sight by the browser itself, as its own Find does, leaves the one that is sung in the middle', (await p.focus_line())['mid'] < 2, True)
        await p.click_on('#ka-playbtn')
        await press_line(p, 3)
        check('while it plays it plays on from there', [(await p.state())['play'], await p.until("KA.inspect().time > 28.5 && KA.inspect().time < 31", 3), (await p.focus_line())['text']], ['playing', True, 'Lamplight on the wall'])
        await p.click_on('#ka-playbtn')

        # the map and the tip
        check('under the bar, where there is singing: two stretches of the song', await p.js(MAP), [['', 30, 20], ['', 82.5, 10]])
        await pointed(p, 33.6 / 80)
        a = await p.js(TIP)
        await pointed(p, 50 / 80)
        b = await p.js(TIP)
        await pointed(p, 79.4 / 80)
        c = await p.js(TIP)
        check('the bar pointed at: the time there, and what is sung at it', [a, b, c], ['0:33 Who will put it out tonight', '0:50 ♪ ♪ ♪', '1:19 Morning over all'])
        fits = []
        for part in (0, 0.02, 0.5, 0.98, 1):
            await pointed(p, part)
            fits.append(await p.js("((t, b) => t.left >= b.left - 0.5 && t.right <= b.right + 0.5)(document.getElementById('ka-seektip').getBoundingClientRect(), document.getElementById('ka-seekbox').getBoundingClientRect())"))
        check('it stays within the bar’s own length, to either end', fits, [True] * 5)
        await p.call('Input.dispatchMouseEvent', {'type': 'mouseMoved', 'x': 5, 'y': 5})
        check('and is gone with the pointer', await p.until("document.getElementById('ka-seektip').hidden", 2))
        now = (await p.state())['time']
        await p.call('Input.dispatchMouseEvent', {'type': 'mousePressed', 'x': x(20), 'y': bar[1] + bar[3] / 2, 'button': 'left', 'buttons': 1, 'clickCount': 1})
        await p.call('Input.dispatchMouseEvent', {'type': 'mouseMoved', 'x': x(38.5), 'y': bar[1] + bar[3] / 2, 'button': 'left', 'buttons': 1})
        await asyncio.sleep(0.2)
        a = [await p.js(TIP), (await p.state())['time'] == now]
        held = await p.js("(b => [document.getElementById('ka-time').textContent, parseFloat(b.style.getPropertyValue('--p')), Number(b.value) / 10])(document.getElementById('ka-seek'))")
        await p.call('Input.dispatchMouseEvent', {'type': 'mouseReleased', 'x': x(38.5), 'y': bar[1] + bar[3] / 2, 'button': 'left', 'clickCount': 1})
        gone = await p.js(TIP)
        await asyncio.sleep(0.2)
        check('the bar dragged says the same of where it is, and the song goes there when it is let go', [re.sub(r'^0:3[78] ', '', a[0] or ''), a[1], abs((await p.state())['time'] - 38.5) < 0.2], ['Nobody at all', True, True])
        check('while it is held the time beside it is where it is held, and it is filled so far; let go, nothing is left over it', [re.sub(r'^0:3[78]$', 'there', held[0]), abs(held[2] - 48.1) < 0.4, held[1] == held[2], gone], ['there', True, True, None])

        # a finger on it, and the device breaks off what it was doing: a call, a swipe in from the edge
        await p.device(1440, 900, touch=True)
        bar = await p.rect('#ka-seek')
        for kind, s in (('touchStart', 20), ('touchMove', 22), ('touchMove', 30), ('touchMove', 50), ('touchCancel', None)):
            await p.call('Input.dispatchTouchEvent', {'type': kind, 'touchPoints': [] if s is None else [{'x': x(s), 'y': bar[1] + bar[3] / 2}]})
            if s == 50:
                a = [await p.until("document.getElementById('ka-time').textContent === '0:50'", 2)]
        await p.device(1440, 900)
        check('a finger’s drag that the device breaks off goes nowhere, and the bar and the time are the song’s again', a + [await p.until("document.getElementById('ka-time').textContent === '0:38'", 2), await p.js("Math.abs(document.getElementById('ka-seek').value / 1000 * KA.inspect().dur - KA.inspect().time) < 0.1"), await p.js(TIP)], [True, True, True, None])

        btn = lambda: p.js("(b => [b.textContent, b.getAttribute('aria-pressed'), b.disabled])(document.getElementById('ka-repeatbtn'))")
        # where the keys are somebody else's
        await moved(p, 30)
        await p.click_on('#ka-editbtn')
        await p.js("(document.getElementById('ka-pastebtn').focus(), 1)")
        for key in ('ArrowUp', 'ArrowDown', 's', 'r'):
            await p.key(key)
        s = await p.state()
        check('in the column beside the show those keys are the column’s', [s['time'], s['loop']], [30, None])
        await p.click_on('#ka-tapbtn')
        await p.until("KA.inspect().tap", 2)
        await p.js("(__yt.players[0].pauseVideo(), 1)")
        await p.until("KA.inspect().play === 'paused'", 2)
        await moved(p, 48)
        check('while the lines are timed there is no wait to skip, no line to press and nothing to repeat', [(await wait())[0], (await btn())[2]], [False, True])
        now = (await p.state())['time']
        await p.js("(document.querySelector('.ka-line:nth-child(3)').click(), 1)")
        check('a line pressed then goes nowhere', (await p.state())['time'], now)
        await p.key('Escape', vk=27)
        await p.js("(document.getElementById('ka-vol').focus(), 1)")
        await p.key('ArrowDown', vk=40)
        check('the arrows are the slider’s while it has the keyboard', [(await p.state())['time'], (await p.state())['goal']], [now, -1])
        await br.close(p)

        # lines that follow each other closely: the one before is still being sung where a line gone to begins to play
        p = await br.page(name='about close', store={'songs': [a_song()]})
        await p.click_on('#ka-minelist .ka-song-go')
        await paused(p, 6)
        await p.blur()
        rows = await p.js("KA.rowsNow().map(r => [r.kind, r.t0, r.t1, r.text])")
        k = next(i for i in range(1, len(rows) - 1) if rows[i][0] == rows[i + 1][0] == rows[i - 1][0] == 'line' and rows[i - 1][2] > rows[i][1] - 0.6 and rows[i][2] > rows[i + 1][1] - 0.6)
        await moved(p, rows[k - 1][1] + 0.2, slid=True)
        await press_line(p, k + 1)
        f = await p.focus_line()
        a = [f['text'], f['state'], round((await p.state())['time'] - rows[k][1], 2)]
        await p.key('ArrowDown')
        f = await p.focus_line()
        check('a line gone to is the one looked at from the start, though the one before it is still being sung; and the arrow goes on from there', [a, f['text'], f['state']], [[rows[k][3], 'up', -0.6], rows[k + 1][3], 'up'])
        await br.close(p)

        # the second video of a song, whose length nobody knows before the player has it
        p = await br.page(name='about the map of a second video', store={'songs': [a_song(alt={'v': KARA, 'title': '', 'shift': 0}, useAlt=True)]}, pre="\n__yt.hold = true;")
        await p.click_on('#ka-minelist .ka-song-go')
        await p.until("KA.inspect().play === 'playing'", 4)
        a = [(await p.state())['dur'], await p.js(MAP)]
        await length_told(p)
        check('with a video whose length is not known yet nothing is marked under the bar; then where the singing is in it', [a, await p.until("KA.inspect().dur > 0 && document.querySelectorAll('#ka-map i').length === 2", 4)], [[0, []], True])
        await br.close(p)

        # a browser that lets nothing play before a press: that is said, and no wait counted beside it
        p = await br.page(name='about blocked', how={WORDS: 'block'})
        await sing(p, WORDS)
        await p.until("KA.inspect().play === 'blocked'", 5)
        check('where nothing plays before a press there is no wait to count', [await p.shown('#ka-blocked'), await p.shown('#ka-wait')], [True, False])
        await br.close(p)

        # the screen
        p = await br.page(name='about awake', store={'songs': [a_song()]}, pre=WAKE)
        on = "__wake.on"
        a = await p.js(on)
        await p.click_on('#ka-minelist .ka-song-go')
        b = await p.until(on + " === 1 && KA.inspect().play === 'playing'", 4)
        await p.click_on('#ka-playbtn')
        c = await p.until(on + " === 0 && KA.inspect().play === 'paused'", 3)
        check('while a song plays the browser is asked to leave the screen on, and no longer once it is paused', [a, b, c, await p.js("__wake.last.kind")], [0, True, True, 'screen'])
        await p.click_on('#ka-playbtn')
        await p.until(on + ' === 1', 3)
        await p.js("(__wake.last.release(), 1)")      # as a browser does to a page out of sight
        await p.until(on + ' === 0', 2)
        await p.js("(document.dispatchEvent(new Event('visibilitychange')), 1)")
        check('a page that was out of sight asks again when it is back', await p.until(on + ' === 1', 3))
        await p.js("(__yt.speed = 60, __yt.players[0].t = 50, 1)")
        check('a song over lets it go', [await p.until("KA.inspect().play === 'ended'", 4), await p.until(on + ' === 0', 2)], [True, True])
        await p.js("(__yt.speed = 1, 1)")
        await p.click_on('#ka-encore-again')
        await p.until(on + ' === 1', 3)
        await p.click_on('#ka-songsbtn')
        check('and so does the foyer', await p.until(on + ' === 0', 3))
        await br.close(p)
        p = await br.page(name='about asleep', store={'songs': [a_song()]}, pre=WAKE + "\n__wake.no = true;")
        await p.click_on('#ka-minelist .ka-song-go')
        await p.until("KA.inspect().play === 'playing'", 4)
        check('a browser that will not leave it on: the song plays all the same', [await p.until('__wake.asked > 0', 2), (await p.state())['awake'], p.errors], [True, False, []])
        await br.close(p)
    finally:
        await br.end()


# ── repeat: some lines over and over ────────────────────────────────────────
async def repeat():
    br = await Browser().start()
    try:
        p = await br.page(name='repeat')
        await sing(p, WORDS)
        await paused(p, 30)
        await p.blur()
        btn = lambda: p.js("(b => [b.textContent, b.getAttribute('aria-pressed'), b.disabled])(document.getElementById('ka-repeatbtn'))")
        marked = "[...document.querySelectorAll('.ka-line.is-loop')].map(l => [...l.querySelectorAll('.ka-w')].map(w => w.textContent).join(' '))"
        a = await btn()
        await p.click_on('#ka-repeatbtn')
        b = [await btn(), (await p.state())['loop'], await p.js(marked)]
        await moved(p, 34)
        await p.click_on('#ka-repeatbtn')
        s = await p.state()
        check('“Repeat from here”, then “to here”: the lines from the one sung then to the one sung now, begun over at once', [a, b, await btn(), s['loop'], round(s['time'], 2), await p.js(marked)],
              [['Repeat from here', 'false', False], [['Repeat to here', 'true', False], [2, -1], ['Lamplight on the wall']], ['Stop repeating', 'true', False], [2, 3], 28.4, ['Lamplight on the wall', 'Who will put it out tonight']])
        check('they are marked under the bar', await p.js(MAP), [['', 30, 20], ['', 82.5, 10], ['is-loop', 36.25, 8.75]])
        await p.js("(__yt.log.length = 0, __yt.speed = 3, __yt.players[0].playVideo(), 1)")
        seen = []
        again = await p.until("__yt.log.filter(l => l[0] === 'seek').length >= 3", 14)
        for _ in range(12):
            seen.append((await p.state())['time'])
            await asyncio.sleep(0.1)
        last = await p.until('KA.inspect().time > 34', 6)
        # each time once, though a video takes a moment to be where it is asked to
        await p.js("(__yt.lag = 400, __yt.log.length = 0, 1)")
        await p.until("__yt.log.filter(l => l[0] === 'seek').length >= 2", 14)
        gaps = await p.js("new Promise((r) => setTimeout(() => r(__yt.log.filter(l => l[0] === 'seek').length), 700))")
        await p.js("(__yt.lag = 0, 1)")
        check('a video that takes a moment to go back is asked once', gaps, 2)
        check('they are played over and over, from the first to the end of the last', [again, await p.js("[...new Set(__yt.log.filter(l => l[0] === 'seek').map(l => Math.round(l[1] * 100) / 100))]"), min(seen) >= 28.3, max(seen) < 37.5, last], [True, [28.4], True, True, True])
        # further on in the song: nine seconds of it at three times its pace
        await p.js("(__yt.log.length = 0, __yt.players[0].t = 50, 1)")
        check('somebody who goes on in the song is left there', [await p.until('KA.inspect().time > 59', 8), await p.js("__yt.log.filter(l => l[0] === 'seek').length")], [True, 0])
        await p.js("(__yt.speed = 1, __yt.players[0].t = 35.7, 1)")
        await p.until("KA.inspect().time < 30", 3)
        await p.click_on('#ka-repeatbtn')
        await p.js("(__yt.players[0].t = 35.9, 1)")
        check('“Stop repeating”: the song goes on past them', [await btn(), (await p.state())['loop'], await p.js(marked), await p.until("KA.inspect().time > 37.2", 4), await p.js(MAP)], [['Repeat from here', 'false', False], None, [], True, [['', 30, 20], ['', 82.5, 10]]])
        await p.js("(__yt.players[0].pauseVideo(), 1)")
        await p.until("KA.inspect().play === 'paused'", 2)
        await p.blur()
        await moved(p, 30)
        await p.key('r')
        await moved(p, 32.7)
        await p.key('r')
        s = await p.state()
        check('the key R does it as well; a line that is only waited for is not among them', [s['loop'], round(s['time'], 2), await p.js(marked)], [[2, 2], 28.4, ['Lamplight on the wall']])
        for _ in range(2):      # not three: that many presses are once round
            await p.call('Input.dispatchKeyEvent', {'type': 'keyDown', 'key': 'r', 'code': 'KeyR', 'autoRepeat': True})
        check('held down it is one press', (await p.state())['loop'], [2, 2])
        await p.key('R')
        await moved(p, 48)
        await p.key('r')
        check('and pressed in a silence it begins with the line after it', [(await p.state())['loop'], await p.js(marked)], [[6, -1], ['Morning on the water']])
        await p.key('r')
        a = [(await p.state())['loop']]
        await p.key('r')
        await moved(p, 38)
        await p.key('r')
        await moved(p, 50)
        await p.key('r')
        a.append((await p.state())['loop'])
        await p.key('r')
        await moved(p, 38)
        await p.key('r')
        await moved(p, 25)
        await p.key('r')
        s = await p.state()
        a += [s['loop'], round(s['time'], 2)]
        check('pressed again there, that line alone; in a silence after some lines, to the last before it; and at a line before the first one chosen, from that line to it', a, [[6, 6], [4, 4], [1, 4], 23.4])
        # paused, somebody looks at what comes after the lines: they are left there
        await moved(p, 41.5)
        await asyncio.sleep(0.3)
        check('paused, nothing is gone back to', (await p.state())['time'], 41.5)
        await p.key('r')
        await moved(p, 48)
        await p.key('r')
        await p.click_on('#ka-later')
        a = (await p.state())['loop']
        await p.click_on('#ka-otherwords')
        await p.until("document.getElementById('ka-pick').open", 2)
        await p.click_on('#ka-wlist .ka-song-go[data-k="1"]')
        await p.until("KA.song().src.id === 41", 3)
        check('the words moved in time, the same lines are repeated; with other words, none', [a, (await p.state())['loop'], await btn()], [[6, -1], None, ['Repeat from here', 'false', False]])
        await br.close(p)

        # the last line, sung to the video's very end: gone back from before the player stops
        end = [{'t': 5, 'text': 'Up at six and out again'}, {'t': 9, 'text': 'Same old street, same old rain'}, {'t': 57, 'text': 'Somebody knows my name'}]
        p = await br.page(name='repeat the end', store={'songs': [a_song(lines=end, orig=end)]})
        await p.click_on('#ka-minelist .ka-song-go')
        await paused(p, 58)
        await p.blur()
        await p.key('r')
        await p.key('r')
        # its clock stands still at each place; the page counts on for six tenths of a second
        back = "__yt.log.some(l => l[0] === 'seek')"
        put = lambda t: f"(__yt.log.length = 0, __yt.speed = 0, __yt.players[0].t = {t}, 1)"
        await p.js(put(58))
        await p.js("(__yt.players[0].playVideo(), 1)")
        await asyncio.sleep(0.4)
        a = await p.js(back)
        await p.js(put(59.3))
        check('a line that is sung to the video’s very end is gone back from before the player stops', [a, await p.until(back, 3), round((await p.state())['time'], 2), (await p.state())['play']], [False, True, 56.4, 'playing'])
        await br.close(p)
    finally:
        await br.end()


# ── late: a player that answers as late as YouTube's ─────────────────────────
# What is drawn, frame by frame: the line to look at and what it does, where the bar stands, and what is behind that: the
# player's own time and state; and when it was. A press on a key, a click, and the bar let go are marked among them.
FILM = """(() => {
  const f = window.__film = [], y = __yt.players[0], bar = document.getElementById('ka-seek');
  for (const k of ['keydown', 'click', 'change']) addEventListener(k, () => f.push(k));
  (function look() {
    const l = document.querySelector('.ka-line.is-focus');
    f.push([l ? [...l.parentNode.children].indexOf(l) : -1, l ? l.dataset.state || '' : '', Number(bar.value), y.t, y.state, performance.now()]);
    requestAnimationFrame(look);
  })();
  return 1; })()"""


async def film(p, mark=None):
    """What was drawn since this was last asked for; of that, with a mark, what came after the first of them."""
    f = await p.js("__film.splice(0)")
    return [x for x in (f[f.index(mark):] if mark in f else [] if mark else f) if isinstance(x, list)]


def in_turn(frames, i=0):
    """What stood in that place of the frames, one thing after the other."""
    return [f[i] for n, f in enumerate(frames) if not n or frames[n - 1][i] != f[i]]


async def late():
    br = await Browser().start()
    try:
        # lines that follow close on each other: 5, 8, 11, 14
        p = await br.page(name='late', pre="\n__yt.lag = 250; __yt.load = 400;")
        await sing(p, LARKS)
        await paused(p, 14.5)
        await p.blur()
        await p.js(FILM)
        await p.js("(__yt.players[0].playVideo(), 1)")
        await p.until("KA.inspect().play === 'playing'", 3)
        await press_line(p, 3)
        await p.until("__yt.players[0].state === 1 && __yt.players[0].t > 11.5 && __yt.players[0].t < 14", 6)
        f = await film(p, 'click')
        waits = [x for x in f if x[3] > 14 or x[4] == 3]
        check('a line before the one that is sung, pressed while the video plays: from the press on nothing is drawn but that line, though the video goes on for a moment where it was and then loads',
              [in_turn(f), in_turn(f, 1), any(x[3] > 14 for x in waits), any(x[4] == 3 for x in waits)], [[2], ['up', 'now'], True, True])
        check('the bar stands where the video was asked to go, until it plays there', [in_turn(waits, 2), max(x[2] for x in f) < 235], [[173], True])
        await press_line(p, 4)
        await p.until("__yt.players[0].state === 1 && __yt.players[0].t > 14.1", 6)
        f = await film(p, 'click')
        check('a line after it the same', [in_turn(f), in_turn(f, 1), f[0][3] < 14, in_turn([x for x in f if x[3] < 13.3 or x[4] == 3], 2)], [[3], ['up', 'now'], True, [223]])

        # the bar
        r = await p.rect('#ka-seek')
        for kind, part, held in (('mousePressed', 0.3, 1), ('mouseMoved', 0.4, 1), ('mouseMoved', 0.51, 1), ('mouseReleased', 0.51, 0)):
            await p.call('Input.dispatchMouseEvent', {'type': kind, 'x': r[0] + 9 + (r[2] - 18) * part, 'y': r[1] + r[3] / 2, 'button': 'left', 'buttons': held, 'clickCount': int(kind != 'mouseMoved')})
        await p.until("__yt.players[0].state === 1 && __yt.players[0].t > 30.8", 6)
        f = await film(p, 'change')
        check('the bar let go stays where it was let go, and goes on from there, with the line sung there', [f[0][3] < 20, min(x[2] for x in f) >= 509, max(x[2] for x in f) < 540, in_turn(f)], [True, True, True, [5]])
        await p.blur()

        # one press after the other, before the first is answered; the answers come one by one too
        await p.js("(__yt.lag = 700, __yt.log.length = 0, 1)")
        for _ in range(3):
            await p.key('ArrowRight')
        await p.until("__yt.log.filter(l => l[0] === 'seek').length === 3 && __yt.players[0].state === 1 && __yt.players[0].t > __yt.log.at(-1)[1] + 0.2", 6)
        s = await p.js("__yt.log.filter(l => l[0] === 'seek').map(l => l[1])")
        f = await film(p, 'keydown')
        check('three presses on → are fifteen seconds, however late the video follows, and the bar never goes back for one of them',
              [round(s[1] - s[0], 1), round(s[2] - s[1], 1), 45.5 < s[2] < 48, max([a[2] - b[2] for a, b in zip(f, f[1:])] + [0]) < 4], [5, 5, True, True])

        # a line over and over, with the next close behind it: from 7.4 to 10.95, where the next would come up at 10.79
        await p.js("(__yt.lag = 120, __yt.load = 250, __yt.players[0].t = 9, 1)")
        await p.until("KA.inspect().focus === 1 && KA.inspect().goal === -1", 4)
        await p.key('r')
        await p.key('r')
        await p.until("__yt.players[0].state === 1 && __yt.players[0].t > 7.4 && __yt.players[0].t < 9", 4)
        await p.js("(__yt.log.length = 0, 1)")
        await film(p)
        for n in (1, 2):
            await p.js("(__yt.players[0].t = 10.3, 1)")
            await p.until(f"__yt.log.filter(l => l[0] === 'seek').length === {n} && __yt.players[0].state === 1 && __yt.players[0].t > 7.6 && __yt.players[0].t < 9", 6)
        f = await film(p)
        check('a line repeated: nothing is drawn but that line, at its end and on the way back to its beginning',
              [(await p.state())['loop'], await p.js("__yt.log.filter(l => l[0] === 'seek').map(l => Math.round(l[1] * 10) / 10)"), in_turn(f), max(x[3] for x in f) > 10.8], [[1, 1], [7.4, 7.4], [1], True])

        # paused
        await p.js("(__yt.lag = 0, __yt.players[0].pauseVideo(), 1)")
        await p.until("KA.inspect().play === 'paused'", 3)
        drawn = "[[...document.querySelectorAll('.ka-line')].indexOf(document.querySelector('.ka-line.is-focus')), KA.inspect().focus]"
        await moved(p, 10.87)
        a = await p.js(drawn)
        await p.key('ArrowDown')
        b = (await p.state())['time']
        await moved(p, 11.5)
        check('at the end of it the arrows count from that line; and paused after it, what comes there is looked at', [a, b, await p.js(drawn)], [[1, 1], 10.4, [2, 2]])
        await p.key('r')
        await moved(p, 9.5)
        await p.js("(__yt.lag = 1e6, 1)")
        await film(p)
        await p.key('ArrowUp')
        await p.until("__film.at(-1)[1] === 'now'", 6)
        f = await film(p, 'keydown')
        stood = [x[5] for x in f if x[1] == 'up']
        check('paused, a line is gone back to at once, before the video is; and a video that never goes there is taken at its word after a while', [in_turn(f), in_turn(f, 1), in_turn(f, 2), in_turn(f, 3), stood[-1] - stood[0] > 2200], [[1], ['up', 'now'], [123, 158], [9.5], True])
        await moved(p, 57)
        await p.key('ArrowRight')
        check('no further on than the song is long', (await p.state())['time'], 60)
        await br.close(p)

        # The two videos of a song, 60 s and 62 s long, and then one song after another, by the address (laid ready) and by the
        # list (played). Every length that the page takes for the song's own is noted.
        p = await br.page(name='late, one video after another', store={'old': True, 'songs': [a_song(alt={'v': KARA, 'title': '', 'shift': 0})], 'tonight': [turn(PLAIN, 'Benny', name='Slow Song', artist='The Wrens')]})
        await p.click_on('#ka-minelist .ka-song-go')
        await paused(p, 30.5)
        await p.js(FILM)
        await p.js("""(() => { window.__took = [];
          const { rank, fit, compile } = KA_MODEL, note = (d) => __took.push([KA.song().v, d]);
          KA_MODEL.rank = (list, o) => { note(o.dur); return rank(list, o); };
          KA_MODEL.fit = (list, d) => { note(d); return fit(list, d); };
          KA_MODEL.compile = (lines, o) => { note(o.dur); return compile(lines, o); };
          return 1; })()""")
        took = "[...new Set(__took.splice(0).map(x => x.join(' ')))]"
        await p.js("(__yt.lag = 300, __yt.load = 200, 1)")
        on = "KA.inspect().on === {!r} && KA.inspect().play === {!r} && __yt.players[0].id === {!r}"
        await p.click_on('#ka-voice-off')
        a = await p.until(on.format(KARA, 'idle', KARA), 4)
        await p.click_on('#ka-voice-on')
        a = [a, await p.until(on.format(LARKS, 'idle', LARKS), 4)]
        await asyncio.sleep(0.2)
        f = await film(p, 'click')
        check('paused, the other video laid ready in the place of this one, and this again: the bar stands where it stood, and neither’s length is taken for the other’s',
              [a, min(x[2] for x in f if x[2]) >= 491, max(x[2] for x in f) <= 509, await p.js(took)], [[True, True], True, True, [LARKS + ' 0', LARKS + ' 60']])
        await p.click_on('#ka-playbtn')
        await p.until("__yt.players[0].state === 1 && __yt.players[0].t > 30.8", 4)
        await film(p)
        await p.click_on('#ka-voice-off')
        await p.until(on.format(KARA, 'playing', KARA) + " && __yt.players[0].t > 31.2", 5)
        f = await film(p, 'click')
        check('and while it plays it goes on from there, by way of no other place', [in_turn(f), min(x[2] for x in f if x[2]) >= 491], [[5], True])
        await p.js("(__yt.players[0].t = 61, 1)")
        await p.until("KA.inspect().time > 60.9", 3)
        await p.click_on('#ka-voice-on')
        check('one that is over by then is played from its beginning, and the page follows', await p.until(on.format(LARKS, 'playing', LARKS) + " && __yt.players[0].t < 9 && Math.abs(KA.inspect().time - __yt.players[0].t) < 0.7", 7))

        # with something over the player the video waits to be handed over: until then the player has the one before (a box that
        # is open is shut as somebody goes to another song, so this one is held open here)
        await p.click_on('#ka-helpbtn')
        await p.until("document.getElementById('ka-help').open", 2)
        await p.js("(document.getElementById('ka-help').close = () => {}, 1)")
        await p.js(f"(__took.length = 0, location.hash = '#v={COVER}', 1)")
        await p.until(f"KA.inspect().v === '{COVER}' && KA.inspect().words === 'ok'", 6)
        s = await p.state()
        a = [s['time'], s['dur'], await p.text('#ka-time'), await p.js("__yt.players[0].id")]
        await p.js("(delete document.getElementById('ka-help').close, document.getElementById('ka-help').close(), 1)")
        a += [await p.until("KA.song().dur === 58", 6), await p.js(took)]
        check('a song opened by its address after another: nothing of the one before is taken for its own, not its place and not its length', a, [0, 0, '0:00', LARKS, True, [COVER + ' 0', COVER + ' 58']])
        await p.js("(__yt.players[0].playVideo(), 1)")
        await p.until("KA.inspect().play === 'playing'", 3)
        for press in ('#ka-playbtn', '#ka-encore-next'):
            await p.js("(__yt.players[0].t = 57.8, 1)")
            await p.until("KA.inspect().play === 'ended'", 4)
            await film(p)
            await p.click_on(press)
            if press == '#ka-playbtn':
                await p.until("KA.inspect().play === 'playing' && __yt.players[0].t > 0.2 && __yt.players[0].t < 9", 4)
                f = await film(p, 'click')
                check('played again from its end, it is at its beginning at once', [f[1][3] > 57, max(x[2] for x in f[1:]) < 40], [True, True])      # the first is what was there when it was pressed
        a = [await p.until(f"KA.inspect().v === '{PLAIN}' && KA.inspect().words === 'plain' && KA.song().dur === 50", 6), await p.js(took)]
        check('and the next on tonight’s list the same', a, [True, [PLAIN + ' 0', PLAIN + ' 50']])

        # a video that YouTube calls by another id than it was asked for by
        await p.js(f"(__yt.alias = 'vOTHER00001', location.hash = '#v={KARA}', 1)")
        check('a video that goes by another id is taken for the one asked for, after a while', [await p.until(f"KA.inspect().v === '{KARA}' && KA.song().dur === 62", 6), await p.js(took)], [True, [KARA + ' 0', KARA + ' 62']])
        await br.close(p)
    finally:
        await br.end()


# ── roll: words with no times ───────────────────────────────────────────────
async def roll():
    br = await Browser().start()
    try:
        long = '\n'.join(f'Slow and low, line {i + 1}' for i in range(40))
        p = await br.page(name='roll', pre=f"\n__net.songs.find(s => s.id === 13).plainLyrics = {json.dumps(long)};")
        await sing(p, PLAIN, words='plain')
        await paused(p, 0)
        down = "(b => [b.scrollTop, b.scrollHeight - b.clientHeight])(document.getElementById('ka-plain'))"
        a = await p.js(down)
        await moved(p, 27.5)
        b = await p.js(down)
        await moved(p, 49.9)
        c = await p.js(down)
        check('words with no times are all there to read, and roll by with the song: at its start the first, half way the middle, at its end the last',
              [await p.js("document.querySelectorAll('#ka-plain p').length"), a[0], a[1] > 100, abs(b[0] / b[1] - 5 / 9) < 0.02, abs(c[0] - c[1]) < 1.5], [40, 0, True, True, True])
        check('what the page has to say of them is under them, with the way on', [await p.text('#ka-wordsmsg-text'), await p.js("[...document.querySelectorAll('#ka-wordsmsg button, #ka-wordsmsg a')].filter(b => b.getClientRects().length).map(b => b.textContent)"),
              await p.js("document.getElementById('ka-wordsmsg').getBoundingClientRect().top >= document.getElementById('ka-plain').getBoundingClientRect().bottom - 1")], ['The words are here, but nothing says when each line is sung.', ['Time the lines', 'Search for the words'], True])
        await moved(p, 20)
        r = await p.rect('#ka-plain')
        await p.call('Input.dispatchMouseEvent', {'type': 'mouseWheel', 'x': r[0] + r[2] / 2, 'y': r[1] + r[3] / 2, 'deltaX': 0, 'deltaY': 300})
        stopped = await p.until("!KA.inspect().roll", 3)
        await asyncio.sleep(0.4)
        a = await p.js(down)
        await moved(p, 45)
        b = await p.js(down)
        check('scrolled by hand they stay where they were put, and a button offers to roll them again', [stopped, a[0] == b[0], await p.shown('#ka-rollbtn'), await p.text('#ka-rollbtn')], [True, True, True, 'Roll with the song'])
        await p.click_on('#ka-rollbtn')
        c = await p.js(down)
        check('which it does, to where the song is', [abs(c[0] / c[1] - (45 / 50 - 0.05) / 0.9) < 0.02, await p.shown('#ka-rollbtn'), (await p.state())['roll']], [True, False, True])
        await p.js("(document.getElementById('ka-plain').focus(), 1)")
        await p.key('PageUp', vk=33)
        check('the keys that scroll them stop the rolling too', await p.until("!KA.inspect().roll", 2))
        await p.click_on('#ka-songsbtn')
        await p.click_on('#ka-minelist .ka-song-go')
        check('and the next time the song is sung they roll again', [await p.until("KA.inspect().words === 'plain'", 4), (await p.state())['roll'], await p.shown('#ka-rollbtn')], [True, True, False])
        await br.close(p)
        p = await br.page(390, 844, name='roll phone', touch=True, dpr=2, pre=f"\n__net.songs.find(s => s.id === 13).plainLyrics = {json.dumps(long)};")
        await sing(p, PLAIN, words='plain')
        await paused(p, 20)
        r = await p.rect('#ka-plain')
        x, y = r[0] + r[2] / 2, r[1] + r[3] / 2
        await p.call('Input.dispatchTouchEvent', {'type': 'touchStart', 'touchPoints': [{'x': x, 'y': y}]})
        for k in range(1, 8):
            await p.call('Input.dispatchTouchEvent', {'type': 'touchMove', 'touchPoints': [{'x': x, 'y': y - 8 * k}]})
        await p.call('Input.dispatchTouchEvent', {'type': 'touchEnd', 'touchPoints': []})
        check('and so does a finger', await p.until("!KA.inspect().roll", 2))
        await br.close(p)
    finally:
        await br.end()


# The same at every size of window.
async def about_sizes():
    br = await Browser().start()
    try:
        sizes = [(1920, 1080, False), (1440, 900, False), (1280, 720, False), (1024, 768, False), (768, 1024, True), (390, 664, True), (375, 548, True), (844, 340, True), (360, 560, True)]
        for w, h, touch in sizes:
            p = await br.page(w, h, name=f'about {w}x{h}', touch=touch, dpr=2 if touch else 1)
            await sing(p, WORDS)
            await paused(p, 3)
            over, wide, odd = {}, [], []
            for big in (False, True):
                if big:
                    await p.click_on('#ka-sizebtn')
                for what, t in (('before the song', 3), ('in a silence', 48)):
                    await p.js("(document.getElementById('ka-stage').scrollTop = 0, 1)")
                    await moved(p, t, slid=True)
                    f = await p.focus_line()
                    if not (f['inside'] and await p.reachable('#ka-skip') is True):
                        odd.append((what, big, f['inside'], await p.reachable('#ka-skip')))
                    # what counts down is clear of the words it stands over
                    meet = await p.js("((a, b) => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom)(document.getElementById('ka-skip').getBoundingClientRect(), [...document.querySelectorAll('.ka-line.is-focus span')].filter(s => s.textContent).map(s => { const r = document.createRange(); r.selectNodeContents(s); return r.getBoundingClientRect(); }).reduce((a, b) => ({ left: Math.min(a.left, b.left), right: Math.max(a.right, b.right), top: Math.min(a.top, b.top), bottom: Math.max(a.bottom, b.bottom) })))")
                    if meet:
                        odd.append((what, big, 'the button lies over the words'))
                    over[f'{what}, big {big}'] = await p.js(ON_PLAYER)
                    wide.append(await p.js(WIDE))
                await p.js("document.getElementById('ka-ytbox').scrollIntoView({ block: 'nearest' })")
                for part in (0, 0.42, 1):
                    await p.js(f"(s => {{ s.value = {round(part * 1000)}; s.dispatchEvent(new Event('input', {{ bubbles: true }})); return 1; }})(document.getElementById('ka-seek'))")
                    await asyncio.sleep(0.05)
                    if part and await p.js(TIP) is None:
                        odd.append(('no tip', big, part))
                    over[f'the tip at {part}, big {big}'] = await p.js(ON_PLAYER)
                    wide.append(await p.js(WIDE) or await p.js("(r => r.left < 0 || r.right > innerWidth)(document.getElementById('ka-seektip').getBoundingClientRect())"))
                await p.js("(document.getElementById('ka-seek').blur(), document.getElementById('ka-seek').dispatchEvent(new Event('blur')), 1)")
                await moved(p, 30)
                await p.click_on('#ka-repeatbtn')
                await p.click_on('#ka-repeatbtn')
                await asyncio.sleep(0.3)
                await p.js("document.getElementById('ka-ytbox').scrollIntoView({ block: 'nearest' })")
                over[f'repeating, big {big}'] = await p.js(ON_PLAYER)
                wide.append(await p.js(WIDE))
                await p.click_on('#ka-repeatbtn')
            check(f'{w} x {h}: the wait, the tip and the lines repeated: nothing over the player, with the words’ two sizes', {k: v for k, v in over.items() if v and v != ['the player is nowhere in sight']}, {})
            check(f'{w} x {h}: nothing wider than the window; the title and the notes whole in their box, clear of the button that skips them, and that in reach', [any(wide), odd], [False, []])
            await p.shot(f'about-{w}x{h}')
            await br.close(p)
    finally:
        await br.end()


# ── tune: the tempo and the key ─────────────────────────────────────────────
# The tones that the page's meter hears, by their frequency (a peak's place is worked out between the meter's steps): in hertz.
TONES = r"""(async () => {
  let h = null;
  for (let i = 0; i < 40; i++) { h = KA.test.hear(); await new Promise((r) => setTimeout(r, 15)); }
  if (!h) return null;
  const d = h.db, out = [];
  for (let k = 3; k < d.length - 1; k++) if (d[k] > -60 && d[k] >= d[k - 1] && d[k] > d[k + 1]) out.push(Math.round((k + (d[k - 1] - d[k + 1]) / (2 * (d[k - 1] - 2 * d[k] + d[k + 1]))) * h.hz));
  return out;
})()"""
# Where in the song the page says that it is when a tone (hertz) is first heard, and how long before that it was last listened for (ms).
HEARD_AT = r"""((hz) => new Promise((done) => {
  const t0 = performance.now();
  let was = t0;
  (function look() {
    const h = KA.test.hear(), k = Math.round(hz / h.hz), now = performance.now();
    if (Math.max(h.db[k - 1], h.db[k], h.db[k + 1]) > -50) done([KA.inspect().time, now - was]);
    else if (now - t0 > 6000) done([null, 0]);
    else { was = now; setTimeout(look, 5); }
  })();
}))"""
# What a press on a button does to a song that sounds, looked at for a second: by how much its time jumps, and how faint its loudest tone gets.
CHANGE = r"""(async (id) => {
  const t0 = KA.inspect().time, c0 = performance.now();
  document.getElementById(id).click();
  const rate = KA.song().tempo / 100;
  let off = 0, low = 0;
  while (performance.now() - c0 < 1000) {
    await new Promise((r) => setTimeout(r, 15));
    const h = KA.test.hear();
    low = Math.min(low, Math.max(...h.db.slice(3)));
    off = Math.max(off, Math.abs(KA.inspect().time - t0 - (performance.now() - c0) / 1000 * rate));
  }
  return [Math.round(off * 1000) / 1000, Math.round(low)];
})"""
RATES = "__yt.log.filter(l => l[0] === 'rate').map(l => l.slice(1))"
STORED = "JSON.parse(localStorage.getItem('karaoke.v2'))"
# What the page asks of the browser's sound, in the sound's own time: every source begun, when it begins and is stopped, and what
# the page says of the song as it ends; each change of a source's pace; and what is told the worklet that moves the key.
WATCH = r"""
window.__sound = { src: [], rate: [], told: [] };
{
  const of = AudioBufferSourceNode.prototype, start = of.start, stop = of.stop, set = AudioParam.prototype.setValueAtTime, post = MessagePort.prototype.postMessage;
  of.start = function (...a) {
    const x = { node: this, stops: null, then: '' };
    this.addEventListener('ended', () => setTimeout(() => { x.then = KA.inspect().play; }, 0));
    __sound.src.push(x);
    return start.apply(this, a);
  };
  of.stop = function (...a) { const x = __sound.src.find((s) => s.node === this); if (x) x.stops = a.length ? a[0] : this.context.currentTime; return stop.apply(this, a); };
  AudioParam.prototype.setValueAtTime = function (v, t) { if (__sound.src.some((s) => s.node.playbackRate === this)) __sound.rate.push([v, t]); return set.call(this, v, t); };
  MessagePort.prototype.postMessage = function (m, ...a) { if (m && typeof m === 'object' && ('ratio' in m || 'flush' in m)) __sound.told.push(m); return post.call(this, m, ...a); };
}
"""


def tones_are(heard, *want):
    """Whether these tones are heard and no other: each within 5 Hz (from A to B flat it is 26)."""
    return bool(heard) and len(heard) == len(want) and all(abs(h - w) < 5 for h, w in zip(heard, sorted(want)))


async def pace_of(p, secs=1.2):
    """How fast the song goes, by the page's own time against the clock."""
    a = await p.js('[KA.inspect().time, performance.now()]')
    await asyncio.sleep(secs)
    b = await p.js('[KA.inspect().time, performance.now()]')
    return (b[0] - a[0]) * 1000 / (b[1] - a[1])


async def presses(p, button, times):
    await p.js(f"(() => {{ for (let i = 0; i < {times}; i++) document.getElementById({json.dumps(button)}).click(); return 1; }})()")
    await asyncio.sleep(0.05)


async def cannot(br, val, ends):
    """A browser that has no way to change a music file's key and tempo, and one to which the way does not come, or does not answer."""
    S = sounds()
    mute = "data:text/javascript,registerProcessor('ka-shift',class extends AudioWorkletProcessor{process(){return true}})"
    none = ['This browser cannot change the key or the tempo of a music file.', '']
    lost = ['', 'The key and the tempo could not be changed: a part of the page did not come. Press again to try once more.']
    for what, how, press, off, says in (
            ('that has no worklets', "delete window.AudioWorkletNode;", None, True, none),
            ('that cannot read what moves the key', "__kaTest.shiftWorklet = 'data:text/javascript,this is no script';", '#ka-keyup', True, none),
            ('to which what moves the key does not come', "__kaTest.shiftWorklet = './karaoke/js/not-there.js';", '#ka-keyup', False, lost),
            ('in which it does not answer', f"__kaTest.shiftWorklet = {json.dumps(mute)}; __kaTest.shiftMs = 300;", '#ka-tempodown', False, lost)):
        q = await br.page(name=f'tune {what}', pre='\n' + how)
        await music(q, S['larks'])
        if press:
            await q.click_on(press)
        known = await q.until("KA.inspect().noShift" if press and off else "KA.inspect().tuneLost" if press else "document.getElementById('ka-keyup').disabled", 4)
        s = await q.state()
        check(f'a browser {what}: the song sounds on as it is, the page shows it so, and says why', [known, s['play'], tones_are(await q.js(TONES), MUSIC_HZ, VOICE_HZ), (await val(q, 'key'))[0], (await val(q, 'tempo'))[0], await ends(q, 'key'), await ends(q, 'tempo'), [await q.js("document.getElementById('ka-key').title"), await q.js(NOTICE)]],
              [True, 'playing', True, 'Key ±0', 'Tempo 100 %', [off, off], [off, off], says])
        await q.click_on('#ka-playbtn')
        await q.until("KA.inspect().play === 'paused'", 2)
        await q.click_on('#ka-playbtn')
        t0 = (await q.state())['time']
        check('and it can be paused and played as before', [await q.until(f"KA.inspect().play === 'playing' && KA.inspect().time > {t0} + 0.2", 3), abs(await pace_of(q, 0.6) - 1) < 0.05, q.errors], [True, True, []])
        await br.close(q)


async def tune():
    br = await Browser().start()
    try:
        # a video: its tempo alone
        val = lambda p, what: p.js(f"(b => [b.textContent, b.disabled, b.getAttribute('aria-label')])(document.getElementById('ka-{what}val'))")
        ends = lambda p, what: p.js(f"['down', 'up'].map(x => document.getElementById('ka-{what}' + x).disabled)")
        p = await br.page(name='tune')
        await sing(p)
        await p.until("KA.inspect().play === 'playing'", 3)
        check('a video has a tempo to set and no key, which YouTube’s player has none for; as it is, there is nothing to go back to', [await p.shown('#ka-tempo'), await p.shown('#ka-key'), await val(p, 'tempo'), await ends(p, 'tempo')], [True, False, ['Tempo 100 %', True, 'Tempo 100 %'], [False, False]])
        await p.js("(__yt.log.length = 0, 1)")
        await p.click_on('#ka-tempodown')
        await p.click_on('#ka-tempodown')
        told = await p.until("KA.inspect().pace === 0.9", 2)
        s = await p.state()
        check('“−” twice: ten per cent slower. The player is asked for it, and the song plays on', [told, await p.js(RATES), s['tempo'], s['play'], await val(p, 'tempo')], [True, [[0.95, LARKS], [0.9, LARKS]], 90, 'playing', ['Tempo 90 %', False, 'Tempo 90 %. Back to the song’s own tempo']])
        await presses(p, 'ka-tempodown', 12)
        await p.until("KA.inspect().pace === 0.5", 2)
        check('no slower than half its own tempo', [(await p.state())['tempo'], await ends(p, 'tempo'), await p.js(RATES + ".at(-1)")], [50, [True, False], [0.5, LARKS]])
        off = await p.js("(async () => { let sum = 0; for (let i = 0; i < 90; i++) { await new Promise(requestAnimationFrame); sum += document.getElementById('ka-seek').value / 1000 * KA.inspect().dur - KA.inspect().time; } return sum / 90; })()")
        check('between two answers of the player the song goes on at the tempo it is played at, not ahead of it', abs(off) < 0.07, True)
        await presses(p, 'ka-tempoup', 25)
        check('and no faster than one and a half times', [(await p.state())['tempo'], await ends(p, 'tempo')], [150, [False, True]])
        await p.click_on('#ka-tempoval')
        await p.until("KA.inspect().pace === 1", 2)
        check('a press on the number brings the song’s own back', [(await p.state())['tempo'], await p.js(RATES + ".at(-1)"), await val(p, 'tempo')], [100, [1, LARKS], ['Tempo 100 %', True, 'Tempo 100 %']])
        kept = f"({STORED}.songs.find(s => s.v === '{LARKS}').tempo || 100)"
        await p.until(kept + ' === 100', 3)
        await p.js("(__yt.players[0].setPlaybackRate(1.25), 1)")
        check('a tempo chosen in YouTube’s own menu is the song’s as well, and is kept', [await p.until("KA.inspect().tempo === 125", 2), (await val(p, 'tempo'))[0], await p.until(kept + ' === 125', 3)], [True, 'Tempo 125 %', True])
        await p.js("(__yt.players[0].setPlaybackRate(2), 1)")
        await p.until("KA.inspect().pace === 2", 2)
        check('one beyond the page’s own steps is heard and not kept', [(await p.state())['tempo'], (await p.state())['pace']], [125, 2])
        await p.click_on('#ka-tempodown')
        await p.until("KA.inspect().pace === 1.2", 2)
        await p.js("(__yt.log.length = 0, 1)")
        await p.click_on('#ka-songsbtn')
        await sing(p, PLAIN, words='plain')
        await p.until("KA.inspect().play === 'playing'", 3)
        a = [(await p.state())['tempo'], await p.js(RATES)]
        await p.click_on('#ka-songsbtn')
        await p.click_on(f'#ka-minelist .ka-song-go[data-v="{LARKS}"]')
        await p.until("KA.inspect().play === 'playing'", 3)
        await p.until("KA.inspect().pace === 1.2", 2)
        check('the next song is played at its own, though the player keeps the last one it was given; and the one before it comes back as it was left',
              [a, (await p.state())['tempo'], await p.js(RATES + ".at(-1)")], [[100, [[1, PLAIN]]], 120, [1.2, LARKS]])
        # a music file's song on the stage when YouTube's player says at last how fast it plays
        await p.click_on('#ka-songsbtn')
        await music(p, sounds()['wrens'])
        await p.js("(__yt.players[0].setPlaybackRate(0.75), new Promise((r) => setTimeout(() => r(1), 100)))")
        check('of a music file’s song the tempo is its own, whatever YouTube’s player says of its videos', (await p.state())['tempo'], 100)
        check('which is kept with each song', await p.until(f"JSON.stringify({STORED}.songs.filter(s => !s.v.startsWith('file-')).map(s => [s.v, s.tempo || 100])) === {json.dumps(json.dumps([[LARKS, 120], [PLAIN, 100]], separators=(',', ':')))}", 3))
        await br.close(p)
        p = await br.page(name='tune without', store={'songs': [a_song(alt={'v': KARA, 'title': '', 'shift': 0}, tempo=85)]}, url=None)
        await p.go(URL + '#v=' + LARKS)
        await p.until("KA.inspect().play === 'idle'", 4)
        a = await p.js(RATES)
        await p.click_on('#ka-playbtn')
        await p.until("KA.inspect().play === 'playing'", 4)
        await p.click_on('#ka-voice-off')
        await p.until(f"KA.inspect().on === {json.dumps(KARA)} && KA.inspect().play === 'playing'", 4)
        check('the version without the singer has the same tempo, and a video that waits for a press is told its own beforehand', [a, await p.js(RATES), (await p.state())['pace']], [[[0.85, LARKS]], [[0.85, LARKS], [0.85, KARA]], 0.85])
        await br.close(p)

        # a tempo that is no step of YouTube's: the song goes by what the player makes of it
        p = await br.page(name='tune between', store={'songs': [a_song(tempo=87)]})
        await p.click_on('#ka-minelist .ka-song-go')
        await p.until("KA.inspect().play === 'playing'", 4)
        check('a tempo that YouTube’s player has not is the nearest that it has', [await p.until('KA.inspect().tempo === 85', 3), (await p.state())['pace'], (await val(p, 'tempo'))[0]], [True, 0.85, 'Tempo 85 %'])
        await br.close(p)

        await cannot(br, val, ends)
    finally:
        await br.end()


# ── key: a music file's key, and its tempo ──────────────────────────────────
async def key():
    br = await Browser().start()
    try:
        val = lambda p, what: p.js(f"(b => [b.textContent, b.disabled, b.getAttribute('aria-label')])(document.getElementById('ka-{what}val'))")
        ends = lambda p, what: p.js(f"['down', 'up'].map(x => document.getElementById('ka-{what}' + x).disabled)")
        S = sounds()
        semi = lambda hz, k: hz * 2 ** (k / 12)
        q = await br.page(name='tune file', pre=WATCH)
        await music(q, S['larks'])
        heard = await q.js(TONES)
        s = await q.state()
        check('a music file has its key as well; as it is it goes from the file to the ear with nothing between', [await q.shown('#ka-key'), await q.shown('#ka-tempo'), await val(q, 'key'), await ends(q, 'key'), tones_are(heard, MUSIC_HZ, VOICE_HZ), s['through']],
              [True, True, ['Key ±0', True, 'Key ±0'], [False, False], True, False])
        at = await q.js(CHANGE + "('ka-keyup')")
        check(f'“+” at Key while it sounds: the time goes on without a jump ({at[0]} s) and the sound without a gap (its loudest tone at {at[1]} dB or more)', [at[0] < 0.12, at[1] > -36], [True, True])      # what moves the key is a fifth of a second late; the sound's own clock goes in steps of some hundredths
        await q.click_on('#ka-keyup')
        heard = await q.js(TONES)
        fast = await pace_of(q)
        s = await q.state()
        check('twice: every tone two semitones higher, and the song no faster', [tones_are(heard, semi(MUSIC_HZ, 2), semi(VOICE_HZ, 2)), abs(fast - 1) < 0.03, s['key'], s['through'], s['play'], await val(q, 'key')], [True, True, 2, True, 'playing', ['Key +2', False, 'Key +2. Back to the song’s own key']])
        at = await q.js(CHANGE + "('ka-tempodown')")
        await presses(q, 'ka-tempodown', 4)
        heard = await q.js(TONES)
        fast = await pace_of(q)
        check('a quarter slower: no jump, no gap, and the same tones', [at[0] < 0.12, at[1] > -36, (await q.state())['tempo'], abs(fast - 0.75) < 0.03, tones_are(heard, semi(MUSIC_HZ, 2), semi(VOICE_HZ, 2))], [True, True, 75, True, True])
        when = []
        for key, tempo in ((2, 75), (0, 100), (-6, 125)):
            await q.js(f"(() => {{ const s = KA.song(), go = (id, n) => {{ for (let i = 0; i < n; i++) document.getElementById(id).click(); }}; go('ka-keyup', Math.max(0, {key} - s.key)); go('ka-keydown', Math.max(0, s.key - {key})); go('ka-tempoup', Math.max(0, ({tempo} - s.tempo) / 5)); go('ka-tempodown', Math.max(0, (s.tempo - {tempo}) / 5)); return 1; }})()")
            for _ in range(4):
                stood = await q.js(SLIDE + "('ka-seek', 485) && KA.inspect().time")
                at, late = await q.js(HEARD_AT + f"({semi(MARK_HZ, key)})")
                if late < 40:
                    break      # else the page was kept from listening just then, by what the computer is at besides: once more, from before the tone
                await q.js(SLIDE + "('ka-seek', 300)")
                await asyncio.sleep(0.5)
            when.append([(await q.state())['key'], (await q.state())['tempo'], abs(stood - 29.1) < 0.001, at])
        check(f'in every key and at every tempo the page’s time is that of the sound: gone to 29.1 s it stands there until it is heard, and the tone that begins at 30 s begins at {", ".join(str(w[3])[:6] for w in when)}',
              [w[:3] + [w[3] is not None and 29.88 < w[3] < 30.06] for w in when], [[2, 75, True, True], [0, 100, True, True], [-6, 125, True, True]])
        check('six semitones down, and no further', [await ends(q, 'key'), (await val(q, 'key'))[0]], [[True, False], 'Key −6'])
        await seek(q, 8)
        await q.click_on('#ka-playbtn')
        await q.until("KA.inspect().play === 'paused'", 2)
        t0 = (await q.state())['time']
        await asyncio.sleep(0.3)
        quiet = await q.js(TONES)
        s = await q.state()
        await q.click_on('#ka-playbtn')
        await q.until("KA.inspect().play === 'playing'", 2)
        await asyncio.sleep(0.4)
        check('paused, the time stands and nothing more comes out of what moves the key; played on, it is in the key it was', [s['time'] == t0, quiet, tones_are(await q.js(TONES), semi(MUSIC_HZ, -6), semi(VOICE_HZ, -6))], [True, [], True])
        await q.js("(__sound.rate.length = 0, __sound.told.length = 0, 1)")
        await q.click_on('#ka-tempodown')
        a = await q.js("(([v, t], m, hz) => [__sound.rate.length, __sound.told.length, v, Math.round(m.ratio * v * 1e4) / 1e4, Math.abs(t * hz - m.at) < 1e-3, m.at % 128])(__sound.rate[0], __sound.told[0], __sound.src[0].node.context.sampleRate)")
        check('the pace and what makes up for it in the key are changed at one moment, where a block of the browser’s sound begins', a, [1, 1, 1.2, round(2 ** (-6 / 12), 4), True, 0])
        await q.click_on('#ka-keyval')
        await asyncio.sleep(0.3)
        heard = await q.js(TONES)
        check('a press on the key’s number: the song’s own key, at the tempo it has', [(await q.state())['key'], (await q.state())['tempo'], tones_are(heard, MUSIC_HZ, VOICE_HZ), abs(await pace_of(q) - 1.2) < 0.03], [0, 120, True, True])
        await q.click_on('#ka-tempoval')
        await asyncio.sleep(0.3)
        heard = await q.js(TONES)
        check('and on the tempo’s: its own tempo too', [(await q.state())['key'], (await q.state())['tempo'], tones_are(heard, MUSIC_HZ, VOICE_HZ), abs(await pace_of(q) - 1) < 0.03], [0, 100, True, True])

        # paused and played on it goes straight out again; changed then, the sound there was is left when the new one is there
        await q.click_on('#ka-playbtn')
        await q.click_on('#ka-playbtn')
        await q.until("KA.inspect().play === 'playing'", 2)
        a = await q.js("(() => { const old = __sound.src.at(-1), now = old.node.context.currentTime, was = KA.inspect().through; document.getElementById('ka-keyup').click(); return [was, KA.inspect().through, __sound.src.at(-1) !== old, old.stops > now && old.stops < now + 0.4]; })()")
        check('the key changed for a song that goes straight out: the sound there was ends as soon as the one in the new key is heard', a, [False, True, True, True])
        await q.click_on('#ka-keyval')
        await q.click_on('#ka-playbtn')
        await q.click_on('#ka-playbtn')
        await q.until("KA.inspect().play === 'playing'", 2)
        a = await q.js("(() => { document.getElementById('ka-keyup').click(); const both = __sound.src.slice(-2); document.getElementById('ka-playbtn').click(); const now = both[0].node.context.currentTime; "
                       "return [KA.inspect().play, both.every(x => x.stops !== null && x.stops <= now), __sound.told.at(-1)]; })()")
        check('paused in that very moment both are stopped, and what is on its way through is thrown away', a, ['paused', True, {'flush': True}])
        await q.click_on('#ka-keyval')
        await q.click_on('#ka-playbtn')
        await q.until("KA.inspect().play === 'playing'", 2)

        # a song's own file may say any tempo
        for button in ('down', 'up'):
            await q.js('(KA.song().tempo = 87, 1)')
            await q.click_on('#ka-tempo' + button)
            a.append((await q.state())['tempo'])
        check('from a tempo between two of the page’s steps “−” and “+” go to the nearest of them', a[-2:], [85, 90])
        await presses(q, 'ka-tempoval', 1)

        # kept, and to its end
        await presses(q, 'ka-keyup', 3)
        await presses(q, 'ka-tempoup', 2)
        check('the key and the tempo are kept as soon as they are chosen', await q.until(f"(s => s.key === 3 && s.tempo === 110)({STORED}.songs[0])", 3))
        vid = (await q.state())['v']
        await q.go(URL + '?again#v=' + vid)
        await q.until("KA.inspect().play === 'idle'", 8)
        a = [await val(q, 'key'), await val(q, 'tempo')]
        await q.click_on('#ka-playbtn')
        await q.until("KA.inspect().play === 'playing'", 8)
        await asyncio.sleep(0.3)
        check('the page opened again: the song has the key and the tempo it was left with, from its first moment', [[x[0] for x in a], (await q.state())['through'], tones_are(await q.js(TONES), semi(MUSIC_HZ, 3), semi(VOICE_HZ, 3))], [['Key +3', 'Tempo 110 %'], True, True])
        await q.click_on('#ka-songsbtn')
        await music(q, S['wrens'])
        await presses(q, 'ka-keydown', 3)
        await presses(q, 'ka-tempoup', 10)
        took = await q.js("(async () => { document.getElementById('ka-againbtn').click(); const c = performance.now(); let last = 0; while (KA.inspect().play !== 'ended' && performance.now() - c < 9000) { const h = KA.test.hear(); if (Math.max(...h.db.slice(3, 40)) > -45) last = performance.now() - c; await new Promise(r => setTimeout(r, 15)); } return [performance.now() - c, last]; })()")
        s = await q.state()
        check(f'a song of six seconds, lower and one and a half times as fast, is heard to its end and is then over, after {took[0] / 1000:.2f} s', [s['play'], s['time'], 4000 < took[0] < 4700, took[1] > 3950], ['ended', 6, True, True])
        check('when the file has given its last, what of it is still to be heard is waited for', await q.js("__sound.src.at(-1).then"), 'playing')
        await q.click_on('#ka-encore-again')
        await q.until("KA.inspect().play === 'playing'", 3)
        await asyncio.sleep(0.4)
        check('and once more, from its beginning', [0 < (await q.state())['time'] < 2.5, tones_are(await q.js(TONES), semi(MUSIC_HZ, -3))], [True, True])
        await br.close(q)

        # with the singer told from the music
        q = await br.page(name='tune singer', pre=SPLIT)
        await music(q, S['larks'])
        await q.click_on('#ka-singerbtn')
        await q.click_on('#ka-singer-go')
        await q.until("KA.inspect().hasVoice", 4)
        await close_dialog(q, '#ka-singerdlg')
        await presses(q, 'ka-keyup', 2)
        await q.js(SLIDE + "('ka-singerlevel', 0)")
        await asyncio.sleep(0.5)
        a = await q.js(TONES)
        await q.js(SLIDE + "('ka-singerlevel', 100)")
        await asyncio.sleep(0.3)
        check('the singer turned down in another key: the music alone, in that key; turned up, both', [tones_are(a, semi(MUSIC_HZ, 2)), tones_are(await q.js(TONES), semi(MUSIC_HZ, 2), semi(VOICE_HZ, 2))], [True, True])
        await q.click_on('#ka-editbtn')
        await q.click_on('#ka-savebtn')
        await q.until("document.getElementById('ka-savemenu').matches(':popover-open')", 2)
        await q.click_on('#ka-save-music')
        name, kind, size, b64 = await q.js(SAVED + '(__saved.length - 1)')
        left = read_wav(base64.b64decode(b64))[4][0]
        check('the music without the singer is saved in the song’s own key, as it is in the file', [round(tone(left, MUSIC_HZ), 2), round(tone(left, semi(MUSIC_HZ, 2)), 2)], [0.12, 0.0])
        await br.close(q)
    finally:
        await br.end()


# ── tonight: who sings what, one after the other ────────────────────────────
# Each turn on the list: who, the song, whose it is.
TURNS = "[...document.querySelectorAll('#ka-turns .ka-turn')].map(li => [li.querySelector('.ka-turn-who').value, li.querySelector('.ka-turn-name').textContent, li.querySelector('.ka-turn-by').textContent])"
# What has the keyboard: a turn's field or button by its place on the list, a song's button by its song, else its id.
ON = ("(e => { const li = e.closest('.ka-turn'); if (li) return [[...li.parentElement.children].indexOf(li) + 1, e.classList.contains('ka-turn-who') ? 'who' : e.dataset.turn || 'go']; "
      "return e.dataset.add ? ['plus', e.dataset.add] : e.id; })(document.activeElement)")
MINE = "[...document.querySelectorAll('#ka-minelist .ka-song-name')].map(e => e.textContent)"
def turn(v, who='', **more):
    return dict({'v': v, 'who': who, 'name': '', 'artist': '', 'title': '', 'by': ''}, **more)


async def tonight():
    br = await Browser().start()
    try:
        songs = [a_song(), a_song(PLAIN, name='Slow Song', artist='The Wrens'), a_song(KARA, name='', artist='')]
        p = await br.page(name='tonight', store={'old': True, 'songs': songs}, pre=WAKE + LATE)
        plus = lambda n: f'#ka-minelist .ka-song:nth-child({n}) [data-add]'
        check('in the foyer nobody is on a list, and a line says what the button with a plus at each song is for', [await p.shown('#ka-tonight'), await p.shown('#ka-mine-hint'), await p.js("document.querySelectorAll('#ka-minelist [data-add]').length"), await p.js(f"document.querySelector({json.dumps(plus(1))}).getAttribute('aria-label')")],
              [False, True, 3, 'Put Morning Train on tonight’s list'])
        await p.click_on(plus(1))
        check('a press on it puts the song on tonight’s list, and the keyboard is where the singer’s name is to be written; nothing plays', [await p.js(TURNS), await p.js(ON), await p.text('#ka-say'), await p.shown('#ka-mine-hint'), (await p.state())['view'], await p.js("__yt.made")],
              [[['', 'Morning Train', 'The Larks']], [1, 'who'], 'Morning Train is number 1 on tonight’s list. Who sings it?', False, 'start', 0])
        await p.type_keys('Anna')
        await p.enter()
        check('the name written, Enter goes back to where the song was picked, for the next', [await p.js(TURNS), await p.js(ON), (await p.state())['names']], [[['Anna', 'Morning Train', 'The Larks']], ['plus', LARKS], ['Anna']])
        await p.click_on(plus(2))
        await p.type_keys('Björn and Benny')
        await p.key('Escape', vk=27)
        check('as Escape does', [await p.js(ON), (await p.state())['tonight'][1]], [['plus', PLAIN], ['Björn and Benny', 'Slow Song', 'The Wrens', PLAIN]])

        # a link, and a song that is searched for
        await p.js("(__late.on = true, 1)")
        await p.type_into('#ka-q', 'https://youtu.be/' + WORDS)
        await p.click_on('#ka-qadd')
        a = [await p.js(TURNS + '.at(-1)'), await p.js(ON), await p.js("document.getElementById('ka-q').value")]
        await p.type_keys('Agn')
        await p.until("__late.length === 1", 3)
        await p.js("(__late.shift()(), __late.on = false, 1)")
        await p.until("KA.inspect().tonight[2][1] === 'Lamplight'", 3)
        await p.type_keys('etha')
        check('a link’s video is put on it by the button beside the field, and is called by its name as soon as YouTube has said it, while somebody goes on writing in its row', [a, await p.js(TURNS + '.at(-1)'), await p.js(ON)], [[['', 'A video', ''], [3, 'who'], ''], ['Agnetha', 'Lamplight', 'The Larks'], [3, 'who']])
        await p.enter()
        check('from a link Enter goes to the field, for the next', await p.js(ON), 'ka-q')
        await p.type_keys('slow song')
        await p.enter()
        await p.until("!KA.inspect().busy && KA.inspect().results && KA.inspect().results.length === 1", 4)
        await p.click_on('#ka-reslist [data-add]')
        check('a song found by the search as well: what was found is put away', [await p.js(TURNS + '.at(-1)'), await p.js(ON), await p.shown('#ka-results'), await p.js("document.getElementById('ka-q').value")], [['', 'Slow Song', 'The Wrens'], [4, 'who'], False, ''])
        await p.type_keys('anna')
        await p.enter()
        s = await p.state()
        check('the names written are offered in every row, the last first and nobody twice', [s['names'], await p.js("[...document.querySelectorAll('#ka-names option')].map(o => o.value)"), await p.js("[...document.querySelectorAll('.ka-turn-who')].every(i => i.list && i.list.id === 'ka-names')")], [['anna', 'Agnetha', 'Björn and Benny']] * 2 + [True])

        # which of the two a link is for
        await p.js(f"(q => {{ q.focus(); q.value = 'https://youtu.be/{COVER}'; q.dispatchEvent(new ClipboardEvent('paste', {{ bubbles: true }})); return 1; }})(document.getElementById('ka-q'))")
        await p.until("KA.inspect().note", 2)
        check('with somebody on the list, a link pasted waits: the page asks whether it is to be sung now or put on the list', [(await p.state())['view'], await p.text('#ka-qnote'), len((await p.state())['tonight'])], ['start', 'Sing it now, or put it on tonight’s list with the button to the right?', 4])
        await p.click_on('#ka-qadd')
        await p.until("KA.inspect().tonight.length === 5 && KA.inspect().tonight[4][1] !== 'A video'", 3)

        # up, down and off
        n = lambda k, what: f'#ka-turns .ka-turn:nth-child({k}) [data-turn="{what}"]'
        off = "[...document.querySelectorAll('#ka-turns [data-turn]')].filter(b => b.disabled).map(b => [[...b.closest('ol, ul').children].indexOf(b.closest('.ka-turn')) + 1, b.dataset.turn])"
        order = "KA.inspect().tonight.map(x => x[0])"
        a = await p.js(off)
        await p.click_on(n(3, 'up'))
        b = [await p.js(order), await p.js(ON), await p.text('#ka-say')]
        await p.enter()
        c = [await p.js(order), await p.js(ON), await p.js(off)]
        check('somebody is moved up, the keyboard with them, until there is no further to go', [a, b, c],
              [[[1, 'up'], [5, 'down']], [['Anna', 'Agnetha', 'Björn and Benny', 'anna', ''], [2, 'up'], 'Lamplight is number 2 now.'], [['Agnetha', 'Anna', 'Björn and Benny', 'anna', ''], [1, 'down'], [[1, 'up'], [5, 'down']]]])
        await p.click_on(n(1, 'down'))
        await p.click_on(n(4, 'off'))
        b = [await p.js(order), await p.js(ON)]
        await p.enter()
        check('and down; taken off, the keyboard is at the one after, or the last', [b, await p.js(order), await p.js(ON), await p.js("[...document.querySelectorAll('.ka-turn-no')].map(e => e.textContent)")],
              [[['Anna', 'Agnetha', 'Björn and Benny', ''], [4, 'off']], ['Anna', 'Agnetha', 'Björn and Benny'], [3, 'off'], ['1', '2', '3']])
        await p.until("(s => s.tonight.length === 3 && s.names.length === 3)(JSON.parse(localStorage.getItem('karaoke.v2')))", 3)
        q = await br.page(name='tonight again', same_as=p)
        check('the list and the names are kept in this browser', [await q.js(TURNS), (await q.state())['names']], [[['Anna', 'Morning Train', 'The Larks'], ['Agnetha', 'Lamplight', 'The Larks'], ['Björn and Benny', 'Slow Song', 'The Wrens']], ['anna', 'Agnetha', 'Björn and Benny']])
        await br.close(q)

        # one's own songs, by a word of their names
        await p.type_into('#ka-q', 'wren')
        a = await p.js(MINE)
        await p.type_into('#ka-q', 'zebra')
        b = [await p.js(MINE), await p.shown('#ka-mine')]
        await p.type_into('#ka-q', 'https://youtu.be/' + COVER)
        c = len(await p.js(MINE))
        await p.js("(q => { q.value = ''; q.dispatchEvent(new Event('input', { bubbles: true })); return 1; })(document.getElementById('ka-q'))")
        check('a word typed picks out the songs of one’s own that it is in; a link is no word', [a, b, c, len(await p.js(MINE))], [['Slow Song'], [[], False], 3, 3])

        # on the stage
        await p.click_on('#ka-turns .ka-turn:nth-child(1) .ka-turn-go')
        await p.until("KA.inspect().play === 'playing' && KA.inspect().words === 'ok'", 5)
        s = await p.state()
        check('a turn taken: the song is on the stage, whose it is said beside its name, and the turn is off the list', [s['view'], s['v'], s['who'], await p.text('#ka-now'), await p.js('document.title'), [x[0] for x in s['tonight']], await p.text('#ka-listbtn'), await p.text('#ka-listcount')],
              ['stage', LARKS, 'Anna', 'Anna: Morning Train · The Larks', 'Morning Train — Karaoke', ['Agnetha', 'Björn and Benny'], 'Tonight’s list 2', '2'])
        await p.click_on('#ka-listbtn')
        s = await p.state()
        place = "[document.querySelectorAll('.ka-picker').length, !!document.querySelector('#ka-listplace .ka-picker'), document.getElementById('ka-listbtn').getAttribute('aria-pressed')]"
        check('the list is beside the show, with the same field and songs in it, and the song goes on', [s['list'], s['play'], await p.js(place), await p.js(ON), await p.text('#ka-qlabel'), await p.text('#ka-qgo'), await p.shown('#ka-qadd'), await p.shown('#ka-openmusic'), await p.shown('#ka-openfile'), await p.shown('#ka-mine-hint'), await p.js(ON_PLAYER)],
              [True, 'playing', [1, True, 'true'], 'ka-q', 'A song to put on the list: its name, or a link from YouTube', 'Add', False, False, False, False, []])
        await p.click_on(f'#ka-minelist .ka-song-go[data-v="{KARA}"]')
        s = await p.state()
        check('there a press on a song puts it on the list: nobody is cut off by it', [s['v'], s['play'], s['tonight'][-1][1:], await p.js(ON)], [LARKS, 'playing', ['The Larks - Morning Train (Karaoke Version)', 'Sing Along Co', KARA], [3, 'who']])
        await p.type_keys('Frida s')
        check('what is written there is no key of the show’s', [(await p.state())['play'], (await p.state())['tonight'][-1][0], (await p.state())['goal'], (await p.state())['loop']], ['playing', 'Frida s', -1, None])
        await p.type_into('#ka-q', 'morning train')
        await p.enter()
        await p.until("!KA.inspect().busy && KA.inspect().results && KA.inspect().results.length === 2", 4)
        await p.click_on(f'#ka-reslist .ka-song-go[data-v="{COVER}"]')
        await p.js(f"(q => {{ q.focus(); q.value = 'https://youtu.be/{INTRO}'; q.dispatchEvent(new ClipboardEvent('paste', {{ bubbles: true }})); return 1; }})(document.getElementById('ka-q'))")
        await p.until("KA.inspect().tonight.length === 5 && KA.inspect().tonight[4][1] === 'Night Bus'", 3)
        s = await p.state()
        check('so does one found there, and a link pasted, with no second press', [[x[1] for x in s['tonight']], s['v'], s['play']], [['Lamplight', 'Slow Song', 'The Larks - Morning Train (Karaoke Version)', 'Morning Train', 'Night Bus'], LARKS, 'playing'])
        await p.click_on('#ka-editbtn')
        a = [(await p.state())['list'], (await p.state())['edit'], await p.shown('#ka-listpane'), await p.shown('#ka-edit')]
        await p.click_on('#ka-listbtn')
        check('there is one column: the words to change take its place, and the list theirs', [a, [(await p.state())['list'], (await p.state())['edit'], await p.shown('#ka-listpane'), await p.shown('#ka-edit')]], [[False, True, False, True], [True, False, True, False]])
        await p.click_on('#ka-listpane-close')
        check('shut by its cross, the keyboard is at the button that opened it', [(await p.state())['list'], await p.js(ON)], [False, 'ka-listbtn'])
        await p.click_on('#ka-listbtn')
        await p.click_on(n(5, 'off'))
        await p.click_on(n(4, 'off'))
        await p.click_on('#ka-listbtn')

        # the song over: the next
        await p.js("(__yt.speed = 60, __yt.players[0].t = 55, 1)")
        await p.until("KA.inspect().play === 'ended'", 5)
        await p.js("(__yt.speed = 1, 1)")
        main = "[...document.querySelectorAll('#ka-encore .ka-go')].filter(b => b.getClientRects().length).map(b => b.id)"
        check('at its end a bravo by name, and whose turn it is, as the button to press; the screen stays lit for them', [await p.text('#ka-bravo'), await p.text('#ka-encore-next'), await p.js(main), await p.until('__wake.on === 1', 2)], ['Bravo, Anna!', 'Next: Agnetha, Lamplight', ['ka-encore-next'], True])
        await p.click_on('#ka-listbtn')
        await p.type_into(n(1, 'up').replace('[data-turn="up"]', '.ka-turn-who'), 'Frida')
        a = await p.text('#ka-encore-next')
        await p.type_into(n(1, 'up').replace('[data-turn="up"]', '.ka-turn-who'), 'Agnetha')
        await p.click_on('#ka-listbtn')
        check('somebody else written there meanwhile, the button says so', [a, await p.text('#ka-encore-next')], ['Next: Frida, Lamplight', 'Next: Agnetha, Lamplight'])
        await p.click_on('#ka-encore-next')
        await p.until("KA.inspect().play === 'playing' && KA.inspect().words === 'ok'", 5)
        await paused(p, 3)
        s = await p.state()
        check('one press, and theirs begins; before the singing the page says who sings', [s['v'], s['who'], await p.text('#ka-now'), await p.js("[...document.querySelectorAll('.ka-line-card.is-focus span')].map(x => x.textContent)")], [WORDS, 'Agnetha', 'Agnetha: Lamplight · The Larks', ['Lamplight', 'The Larks', 'sung tonight by Agnetha']])
        await p.click_on('#ka-playbtn')
        await p.click_on('#ka-listbtn')
        await p.click_on('#ka-turns .ka-turn:nth-child(1) .ka-turn-go')
        a = [await p.until("document.getElementById('ka-ask').open", 2), await p.text('#ka-ask-title'), await p.text('#ka-ask-text'), await p.text('#ka-ask-no'), await p.text('#ka-ask-yes'), await p.js(ON)]
        await p.click_on('#ka-ask-no')
        b = [await p.until("KA.inspect().play === 'playing'", 3), (await p.state())['who'], len((await p.state())['tonight'])]
        check('somebody else’s turn pressed while a song plays: the page asks before it cuts anybody off', [a, b], [[True, 'Stop Lamplight?', 'It is not over yet. Slow Song would begin at once.', 'Let it play', 'Stop it', 'ka-ask-no'], [True, 'Agnetha', 2]])
        await p.click_on('#ka-turns .ka-turn:nth-child(1) .ka-turn-go')
        await p.click_on('#ka-ask-yes')
        await p.until(f"KA.inspect().v === {json.dumps(PLAIN)} && KA.inspect().play === 'playing'", 5)
        s = await p.state()
        check('and does it when told to', [s['who'], [x[0] for x in s['tonight']], s['list'], await p.js("__yt.log.filter(l => l[0] === 'load').at(-1).slice(1, 3)")], ['Björn and Benny', ['Frida s'], False, [PLAIN, 'visible']])
        await p.click_on('#ka-playbtn')
        await p.until("KA.inspect().play === 'paused'", 2)
        await p.click_on('#ka-listbtn')
        await p.click_on('#ka-turns .ka-turn:nth-child(1) .ka-turn-go')
        await p.until(f"KA.inspect().v === {json.dumps(KARA)} && KA.inspect().play === 'playing'", 5)
        check('one that is paused is left without a question', [(await p.state())['who'], await p.js("document.getElementById('ka-ask').open"), await p.shown('#ka-listcount')], ['Frida s', False, False])
        await p.js("(__yt.speed = 60, __yt.players[0].t = 55, 1)")
        await p.until("KA.inspect().play === 'ended'", 5)
        check('the last on the list has sung: once more, or another song, and the screen may go dark', [await p.text('#ka-bravo'), await p.shown('#ka-encore-next'), await p.js(main), await p.until('__wake.on === 0', 2)], ['Bravo, Frida s!', False, ['ka-encore-again'], True])

        # cleared
        await p.click_on('#ka-listbtn')
        a = [await p.shown('#ka-tonight'), await p.text('#ka-tonight-none'), await p.shown('#ka-tonight-clear')]
        await p.click_on('#ka-tonight-clear')
        b = [await p.text('#ka-ask-title'), await p.text('#ka-ask-text')]
        await p.click_on('#ka-ask-yes')
        await asyncio.sleep(0.1)
        kept = await p.js("(s => [s.tonight, s.names, s.songs.length])(JSON.parse(localStorage.getItem('karaoke.v2')))")
        check('with nobody left on the list its names can still be forgotten; the songs stay', [a, b, kept, await p.shown('#ka-tonight-clear'), await p.js(ON)],
              [[True, 'Nobody is on it yet. Look for a song, or press one of your own, and it is put here.', True], ['Clear tonight’s list?', 'Everybody is taken off it, and the names written on it are forgotten. The songs you have sung stay in “Your songs”.'], [[], [], 4], False, 'ka-q'])
        await p.click_on('#ka-songsbtn')
        check('“Another song” is the foyer, with the field and the songs back in their place, and nobody singing', [await p.js("[!!document.querySelector('#ka-pickplace .ka-picker'), document.querySelectorAll('.ka-picker').length]"), (await p.state())['who'], (await p.state())['list'], await p.text('#ka-qgo'), await p.shown('#ka-qadd'), await p.shown('#ka-tonight'), await p.shown('#ka-openmusic')], [[True, 1], '', False, 'Sing', True, False, True])
        await p.click_on(plus(1))
        await p.type_keys('Anna')
        await p.click_on('#ka-tonight-clear')
        await p.click_on('#ka-ask-no')
        a = await p.js(order)
        await p.click_on('#ka-tonight-clear')
        await p.click_on('#ka-ask-yes')
        check('there too it is cleared only on a yes', [a, await p.js(order), await p.shown('#ka-tonight'), p.errors, await p.js('__boxes')], [['Anna'], [], False, [], 0])
        await br.close(p)

        # the field in the foyer and beside the show is one field
        p = await br.page(name='tonight column', store={'old': True, 'songs': songs, 'tonight': [turn(COVER, 'Anna', name='Morning Song', artist='The Wrens')], 'names': [f'Name {i}' for i in range(40)]}, pre=LATE)
        await p.js(f"(q => {{ q.focus(); q.value = 'https://youtu.be/{INTRO}'; q.dispatchEvent(new ClipboardEvent('paste', {{ bubbles: true }})); return 1; }})(document.getElementById('ka-q'))")
        a = [await p.until("document.getElementById('ka-qnote').textContent !== ''", 2)]
        await p.type_keys('x')
        a.append(await p.text('#ka-qnote'))
        check('what the page said of a link is gone as soon as something else is typed', a, [True, ''])
        # a search given up for a song: what it finds in the end is not there when one comes back
        await p.js("(__late.on = 'wikidata', 1)")
        await p.type_into('#ka-q', 'morning train')
        await p.enter()
        await p.until('__late.length === 1', 3)
        await p.type_into('#ka-q', 'slow')
        await p.click_on('#ka-minelist .ka-song-go')
        await p.until("KA.inspect().play === 'playing'", 4)
        await p.js("(__late.on = false, __late.shift()(), 1)")
        await p.until('!KA.inspect().busy', 4)
        await p.click_on('#ka-songsbtn')
        check('a search given up for a song leaves nothing behind it', [(await p.state())['results'], await p.shown('#ka-results')], [None, False])
        await p.type_into('#ka-q', 'slow')
        await p.click_on('#ka-minelist .ka-song-go')
        await p.until("KA.inspect().play === 'playing'", 4)
        await p.click_on('#ka-editbtn')
        await p.click_on('#ka-tapbtn')
        a = await p.until('KA.inspect().tap', 2)
        await p.click_on('#ka-listbtn')
        s = await p.state()
        check('opened while the lines are timed, the list ends that; and nothing typed in the foyer is in its field', [s['v'], a, s['tap'], s['list'], await p.js("document.getElementById('ka-q').value"), len(await p.js(MINE))], [PLAIN, True, False, True, '', 3])
        await p.type_into('#ka-turns .ka-turn-who', 'Zoe')
        await p.enter()
        s = await p.state()
        check('forty names are kept to be offered again', [len(s['names']), s['names'][0], s['names'][-1]], [40, 'Zoe', 'Name 38'])
        await p.js('(__late.on = true, 1)')
        await p.click_on('#ka-turns .ka-turn-go')
        if await p.until("document.getElementById('ka-ask').open", 1):
            await p.click_on('#ka-ask-yes')
        await p.until(f"KA.inspect().v === {json.dumps(COVER)} && __late.length === 1", 4)
        s = await p.state()
        check('a song that nobody has sung here has the name it was found by from the first, before YouTube has said one', [s['name'], s['by'], await p.text('#ka-now')], ['Morning Song', 'The Wrens', 'Zoe: Morning Song · The Wrens'])
        await br.close(p)

        # each change is kept by itself: the page is not left, and nothing else is changed
        order = f"{STORED}.tonight.map(x => x.who + ': ' + (x.title || x.name)).join(', ')"
        p = await br.page(name='tonight kept', store={'old': True, 'songs': songs, 'tonight': [turn(LARKS, 'Anna', name='Train'), turn(PLAIN, 'Benny', name='Slow')]}, pre=LATE)
        await p.click_on(n(2, 'up'))
        a = [await p.until(order + " === 'Benny: Slow, Anna: Train'", 3)]
        await p.click_on(n(1, 'off'))
        a.append(await p.until(order + " === 'Anna: Train'", 3))
        await p.js("(__late.on = true, 1)")
        await p.type_into('#ka-q', 'https://youtu.be/' + WORDS)
        await p.click_on('#ka-qadd')
        await p.until("__late.length === 1", 3)
        a.append(await p.until(order + " === 'Anna: Train, : '", 3))
        await p.js("(__late.shift()(), 1)")
        a.append(await p.until(order + f" === 'Anna: Train, : {VIDEOS[WORDS]['title']}'", 3))
        check('a turn moved, one taken off and one put on by a link are kept each at once, and so is what YouTube calls the link’s video when it says it', a, [True] * 4)
        await p.type_into('#ka-q', 'https://youtu.be/' + COVER)
        await p.click_on('#ka-qadd')
        await p.until("__late.length === 1", 3)
        await p.click_on(n(3, 'off'))
        await p.js("(__late.shift()(), new Promise((r) => setTimeout(() => r(1), 200)))")
        check('a turn taken off before YouTube has said what its video is called stays off', [len((await p.state())['tonight']), p.errors], [2, []])
        await br.close(p)
        p = await br.page(name='tonight without its file', store={'old': True, 'songs': [a_song()], 'tonight': [turn('file-0123456789abcdef', 'Anna', name='Gone'), turn(LARKS, 'Benny')]})
        check('a music file’s song that is not among one’s own any more is on no list either', [x[0] for x in (await p.state())['tonight']], ['Benny'])
        await br.close(p)

        # how much it holds, and what was in the store
        full = [turn(PLAIN, f'Number {i}') for i in range(100)]
        p = await br.page(name='tonight full', store={'old': True, 'songs': [a_song()], 'tonight': full})
        a = await p.js(TURNS + '.slice(-1)')
        await p.click_on(plus(1))
        check('a hundred turns and no more: the page says so. A song nobody has sung here yet is called by its place alone', [len((await p.state())['tonight']), await p.text('#ka-qnote'), a], [100, 'The list is full: 100 songs.', [['Number 99', 'A video', '']]])
        await br.close(p)
        many = [a_song(f'v{i:010d}', name=f'Song {i}', at=1000 - i) for i in range(200)]
        p = await br.page(name='tonight many', store={'old': True, 'songs': many, 'tonight': [turn('v0000000199', 'Anna')]})
        await sing(p)
        await sing_done(p)
        kept = (await p.state())['songs']
        check('two hundred songs are kept, and one on tonight’s list is not the one that goes', [len(kept), kept[0], kept[-1], 'v0000000198' in kept, (await p.state())['tonight'][0][1]], [200, LARKS, 'v0000000199', False, 'Song 199'])
        await sing(p, PLAIN, words='plain')
        kept = (await p.state())['songs']
        check('and the one sung longest ago that nobody waits for goes', [len(kept), kept[-1], kept[-2], PLAIN in kept], [200, 'v0000000199', 'v0000000196', True])
        await br.close(p)
        p = await br.page(name='tonight rubbish', store={'old': True, 'songs': [a_song()], 'tonight': ['x', None, 7, {'v': 1}, {'who': 'Nobody'}, {'v': LARKS, 'who': 5, 'name': ['a']}, {'v': PLAIN, 'who': ' ' + 'Anna' * 40, 'name': '<b>Slow</b>', 'artist': 'The Wrens'}], 'names': [None, 7, {'a': 1}, 'Anna', ' ', 'Anna']})
        s = await p.state()
        check('a store with rubbish in the list: what is a turn is kept, no more than a name’s length of it, and nothing of it is markup', [[x[1:] for x in s['tonight']], [len(x[0]) for x in s['tonight']], await p.js("document.querySelectorAll('#ka-turns b, #ka-names b').length"), 'Anna' in s['names'], p.errors],
              [[['Morning Train', 'The Larks', LARKS], ['<b>Slow</b>', 'The Wrens', PLAIN]], [1, 60], 0, True, []])
        await br.close(p)

        # a music file's song
        p = await br.page(name='tonight file', store={'old': True, 'songs': [a_file_song('file-0123456789abcdef'), a_song(PLAIN, name='Slow Song', artist='The Wrens')]})
        await p.click_on(plus(1))
        await p.type_keys('Anna')
        await p.enter()
        await p.click_on(plus(2))
        await p.type_keys('Benny')
        await p.enter()
        for k in (0, 1):
            await p.click_on('#ka-minelist [data-rm]')
            await p.click_on('#ka-ask-yes')
            await asyncio.sleep(0.1)
        check('a song taken off one’s own: a music file’s leaves tonight’s list with its music, a video’s can still be sung', [(await p.state())['songs'], await p.js(TURNS)], [[], [['Benny', 'Slow Song', 'The Wrens']]])
        await br.close(p)

        # in Swedish
        p = await br.page(name='tonight Swedish', store={'old': True, 'lang': 'sv', 'songs': songs})
        a = [await p.js(f"document.querySelector({json.dumps(plus(1))}).getAttribute('aria-label')"), await p.text('#ka-mine-hint'), await p.text('#ka-saveall')]
        await p.click_on(plus(1))
        b = [await p.text('#ka-tonight-h'), await p.text('#ka-tonight-clear'), await p.js("document.querySelector('.ka-turn-who').placeholder"), await p.text('#ka-say')]
        await p.type_keys('Anna')
        await p.enter()
        await p.click_on('#ka-turns .ka-turn-go')
        await p.until("KA.inspect().play === 'playing'", 4)
        await p.click_on('#ka-listbtn')
        c = [await p.text('#ka-listbtn span'), await p.text('#ka-qlabel'), await p.text('#ka-qgo'), await p.text('#ka-tonight-none'), await p.text('#ka-repeatbtn'), await p.text('#ka-tempoval')]
        await p.click_on('#ka-langbtn')
        d = [await p.text('#ka-listbtn span'), await p.text('#ka-qlabel'), await p.text('#ka-qgo'), await p.text('#ka-listpane-h'), await p.text('#ka-repeatbtn'), await p.js(f"document.querySelector({json.dumps(plus(1))}).getAttribute('aria-label')")]
        check('the list in Swedish, and in the other language at a press', [a, b, c, d],
              [['Sätt upp Morning Train på kvällens lista', 'Är ni flera som vill sjunga? Knappen med ett plus vid en låt sätter upp den på kvällens lista: vem som sjunger vad, i tur och ordning.', 'Spara alla dina låtar i en fil'],
               ['Kvällens lista', 'Töm listan', 'Vem sjunger?', 'Morning Train är nummer 1 på kvällens lista. Vem sjunger den?'],
               ['Kvällens lista', 'En låt att sätta upp på listan: vad den heter, eller en länk från YouTube', 'Lägg till', 'Ingen står på den än. Sök efter en låt, eller tryck på en av dina egna, så sätts den upp här.', 'Repetera härifrån', 'Tempo 100 %'],
               ['Tonight’s list', 'A song to put on the list: its name, or a link from YouTube', 'Add', 'Tonight’s list', 'Repeat from here', 'Put Morning Train on tonight’s list']])
        await br.close(p)

    finally:
        await br.end()


# The same at every size of window.
async def tonight_sizes():
    br = await Browser().start()
    try:
        songs = [a_song(), a_song(PLAIN, name='Slow Song', artist='The Wrens'), a_song(KARA, name='', artist='')]
        plus = '#ka-minelist .ka-song:nth-child(3) [data-add]'
        n = lambda k, what: f'#ka-turns .ka-turn:nth-child({k}) [data-turn="{what}"]'
        turns = [turn(PLAIN, 'Björn and Benny, the two of them'), turn(COVER, 'Agnetha', name='A song with a name that goes on and on and on for the width of a phone and then some', artist='Somebody with a long name as well'), turn(KARA)]
        sizes = [(1920, 1080, False), (1440, 900, False), (1280, 720, False), (1024, 768, False), (768, 1024, True), (390, 664, True), (375, 548, True), (844, 340, True), (360, 560, True)]
        for w, h, touch in sizes:
            p = await br.page(w, h, name=f'tonight {w}x{h}', touch=touch, dpr=2 if touch else 1, store={'old': True, 'songs': songs, 'tonight': turns})
            parts = "'#ka-tonight, .ka-turn, .ka-turn-who, .ka-turn-go, .ka-turn-btns, .ka-song, .ka-song-add, #ka-qadd, #ka-listbtn, #ka-listpane'"
            keys = [n(2, 'up'), n(2, 'down'), n(3, 'off'), '#ka-turns .ka-turn:nth-child(2) .ka-turn-who', '#ka-turns .ka-turn:nth-child(3) .ka-turn-go', '#ka-tonight-clear', plus]
            small = "[...document.querySelectorAll('.ka-turn-who')].map(i => parseFloat(getComputedStyle(i).fontSize)).filter(x => x < 16).length"
            # a row's parts share no room with one another, and its name is cut short rather than pushing the buttons out
            met = "[...document.querySelectorAll('.ka-turn')].filter(li => { const r = ['.ka-turn-no', '.ka-turn-who', '.ka-turn-go', '.ka-turn-btns'].map(s => li.querySelector(s).getBoundingClientRect()); return r.some((a, i) => r.some((b, k) => k > i && a.left < b.right - 0.5 && b.left < a.right - 0.5 && a.top < b.bottom - 0.5 && b.top < a.bottom - 0.5)); }).length"
            a = [await p.js(WIDE), await p.js(OUTSIDE + f'({parts})'), [k for k in keys + ['#ka-qadd'] if await p.reachable(k) is not True], await p.js(small) if touch else 0, await p.js(met)]
            check(f'{w} x {h}: the list in the foyer is within the window, a row’s parts clear of one another, and every button of it in reach', a, [False, [], [], 0, 0])
            if touch:
                check(f'{w} x {h}: a finger can take a turn, and move it or take it off', await p.js("[...document.querySelectorAll('.ka-turn-go, .ka-turn-who, .ka-turn-btns button, .ka-song-add, .ka-song-rm')].map(b => b.getBoundingClientRect()).filter(r => r.height < 37.9 || r.width < 37.9).length"), 0)
            await p.js("(document.getElementById('ka-tonight').scrollIntoView({ block: 'nearest' }), 1)")
            await p.shot(f'tonight-foyer-{w}x{h}')
            await p.click_on(f'#ka-minelist .ka-song-go[data-v="{LARKS}"]')
            await paused(p, 6.5)
            await p.js("(document.getElementById('ka-stage').scrollTop = 0, 1)")
            low = await p.js("(b => [...document.querySelectorAll('.ka-bar .ka-barbtn')].filter(e => e.getClientRects().length && e.getBoundingClientRect().height > b.getBoundingClientRect().height + 0.5).length)(document.getElementById('ka-listbtn'))")
            await p.click_on('#ka-listbtn')
            await asyncio.sleep(0.4)
            seen = await p.js("(r => r.top < innerHeight - 100 && r.bottom > 0)(document.getElementById('ka-listpane').getBoundingClientRect())")
            over = [await p.js(ON_PLAYER)]
            await p.shot(f'tonight-stage-{w}x{h}')
            a = [seen, await p.js(ON) if touch else 'ka-listbtn', await p.js(WIDE), await p.js(OUTSIDE + f'({parts})'), [k for k in keys + ['#ka-listpane-close', '#ka-q', '#ka-qgo'] if await p.reachable(k) is not True], await p.js(met)]
            await p.js("document.getElementById('ka-ytbox').scrollIntoView({ block: 'nearest' })")
            over.append(await p.js(ON_PLAYER))
            f = await p.focus_line()
            check(f'{w} x {h}: the button that opens it beside the show is as high as the others over the stage, and the picture on every button as large as it is drawn', [low, await p.js(SQUEEZED)], [0, []])
            check(f'{w} x {h}: beside the show or under it the same, in sight when it is opened{", without a phone’s keyboard called up" if touch else ""}; nothing of it over the player, and the line to sing whole in the middle of its screen',
                  [a, [x for x in over if x and x != ['the player is nowhere in sight']], f['mid'] < 2, f['inside']], [[True, 'ka-listbtn', False, [], [], 0], [], True, True])
            await p.click_on('#ka-listpane-close')
            await p.js("(__yt.speed = 60, __yt.players[0].t = 50, __yt.players[0].playVideo(), 1)")
            await p.until("KA.inspect().play === 'ended'", 5)
            await asyncio.sleep(0.2)
            a = [[k for k in ('#ka-encore-next', '#ka-encore-again', '#ka-encore-other') if await p.reachable(k) is not True], await p.js(WIDE), await p.js("(b => [...b.querySelectorAll('.ka-btn')].filter(e => e.getClientRects().length).every(e => { const r = e.getBoundingClientRect(), s = document.getElementById('ka-words').getBoundingClientRect(); return r.left >= s.left && r.right <= s.right + 0.5; }))(document.getElementById('ka-encore'))")]
            check(f'{w} x {h}: at the end the next turn’s button, and the two others, are in the words’ screen and in reach', a, [[], False, True])
            await p.shot(f'tonight-end-{w}x{h}')
            await br.close(p)
    finally:
        await br.end()


async def sing_done(p):
    """Back to the foyer."""
    await p.click_on('#ka-songsbtn')
    await p.until("KA.inspect().view === 'start'", 3)


# ── send: a link to a song, and all the songs in a file ─────────────────────
# A stand-in for the clipboard, and for a phone's way of handing something on: what was copied and what was handed over.
CLIP = r"""
window.__clip = { text: null, no: false, shared: null, share: '' };
Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: async (s) => { if (__clip.no) throw new DOMException('no', 'NotAllowedError'); __clip.text = s; } } });
"""
SHARE = r"""
Object.defineProperty(navigator, 'share', { configurable: true, value: async (o) => { __clip.shared = o; if (__clip.share) throw new DOMException('no', __clip.share); } });
"""


# A browser from before popovers, and one that cannot unpack anything (an iPad that has stopped at iPadOS 15): Chrome with
# both taken away, the menu's attributes too, as the page is read.
OLDER = r"""
delete HTMLElement.prototype.popover;
delete window.DecompressionStream;
new MutationObserver(() => { for (const x of ['popover', 'popovertarget']) for (const e of document.querySelectorAll('[' + x + ']')) e.removeAttribute(x); }).observe(document, { childList: true, subtree: true });
"""
MENU_SEEN = "(m => m.getClientRects().length > 0 && getComputedStyle(m).visibility === 'visible')(document.getElementById('ka-savemenu'))"


async def link_of(p):
    """The link that the save menu gives, by its first choice."""
    await p.click_on('#ka-savebtn')
    await p.until("document.getElementById('ka-savemenu').matches(':popover-open') && !document.getElementById('ka-save-link').disabled", 3)
    await p.click_on('#ka-save-link')
    await asyncio.sleep(0.1)
    return await p.js('__clip.text')


async def leave(p):
    """Away from the page, so that a link opens it anew."""
    await p.call('Page.navigate', {'url': 'about:blank'})
    await p.until("location.href === 'about:blank'", 5)


async def send():
    br = await Browser().start()
    try:
        p = await br.page(name='send', pre=CLIP)
        await sing(p, WORDS)
        await paused(p, 3)
        await p.click_on('#ka-later')
        await p.click_on('#ka-tempodown')
        await p.click_on('#ka-editbtn')
        url = await link_of(p)
        check('the save menu’s first choice copies a link to the song: this page’s own address, all of it that says anything after the #', [url.split('#')[0], url.split('#')[1][:16], len(url) < 220, await p.text('#ka-editnote'), await p.js("location.hash")],
              [URL, 'v=' + WORDS + '&w=', True, 'The link is copied: paste it in a message. Whoever opens it gets the video with these words.', '#v=' + WORDS])
        q = await br.page(name='send opened', url=None, pre=CLIP)
        await q.go(url)
        await q.until("KA.inspect().words === 'ok'", 6)
        s = await q.state()
        check('opened on another device it is that song: the words by their number in the database, moved as they were, at the tempo it had, waiting for a press; the address is then the song’s own',
              [s['v'], s['name'], s['by'], await q.js(ASKED), s['timedBy'], s['shift'], s['tempo'], await q.until("KA.inspect().play === 'idle'", 3), await q.js('location.hash'), s['songs'], s['edited']],
              [WORDS, 'Lamplight', 'The Larks', ['/api/get/42'], 'word', 0.1, 95, True, '#v=' + WORDS, [WORDS], False])
        await br.close(q)

        # the link's own address is not left behind the song's: one step back is the page as it was
        q = await br.page(name='send address', pre=CLIP)
        n = await q.js('history.length')
        await q.js(f"(location.hash = {json.dumps('#' + url.split('#')[1])}, 1)")
        await q.until("KA.inspect().words === 'ok'", 6)
        a = [await q.js('location.hash'), await q.js('history.length') - n]
        await q.js('(history.back(), 1)')
        check('the address of the link is replaced by the song’s, and one step back is the foyer', [a, await q.until("KA.inspect().view === 'start'", 3), await q.js('location.hash')], [['#v=' + WORDS, 1], True, ''])
        await br.close(q)

        # somebody who has gone on to another song when the words of the link come
        q = await br.page(name='send left', url=None, store={'old': True, 'songs': [a_song()]}, pre=CLIP + HOLD)
        await q.go(url)
        await q.until(ASKED + '.length === 1', 4)
        await q.click_on('#ka-songsbtn')
        await q.click_on(f'#ka-minelist .ka-song-go[data-v="{LARKS}"]')
        await q.until("KA.inspect().play === 'playing'", 4)
        await q.click_on('#ka-editbtn')
        await q.click_on('#ka-tapbtn')
        a = [await q.until('KA.inspect().tap', 2), (await q.state())['lines']]
        await q.js("(__net.let(), new Promise((r) => setTimeout(() => r(1), 250)))")
        s = await q.state()
        check('words that come when another song is on, its lines being timed, leave that one alone', [a, s['v'], s['tap'], s['lines'], q.errors], [[True, 8], LARKS, True, 8, []])
        await br.close(q)

        # words of one's own: in the link itself
        await p.js("(i => (i.focus(), i.select(), 1))(document.querySelector('#ka-rows .ka-row:nth-child(1) .ka-row-text'))")
        await p.type_keys('Candles & “ljus” på köksbordet 🕯')
        await p.blur()
        mine = await link_of(p)
        lines = await p.js("KA.song().lines.map(l => [l.t, l.text])")
        q = await br.page(name='send own', url=None, pre=CLIP)
        await q.go(mine + ').')      # as a message may have it
        await q.until("KA.inspect().words === 'ok'", 6)
        check('words that somebody has changed are in the link, each line with its time, and the database is not asked', [await q.js("KA.song().lines.map(l => [l.t, l.text])") == lines, lines[0][1], await q.js(ASKED), await q.text('#ka-wordsby-text')], [True, 'Candles & “ljus” på köksbordet 🕯', [], 'Words from a link'])
        await q.click_on('#ka-editbtn')
        again = await link_of(q)
        check('and that song can be sent on', [again.split('&w=')[0], len(again) > 300], [mine.split('&w=')[0], True])
        await br.close(q)

        # where the song is in the list already
        was = lamp_song(src=dict(lamp_song()['src'], by='line'))
        for what, song, link, asks in (('the same words', was, None, False), ('other words', dict(was, lines=[{'t': 24, 'text': 'Mine'}, {'t': 29, 'text': 'and mine'}]), mine, True), ('no words', dict(was, lines=[], orig=None, src=None), mine, False)):
            q = await br.page(name=f'send {what}', url=None, store={'old': True, 'songs': [song]}, pre=CLIP)
            if link is None:      # a link to the song as this list has it: by the number its words have there
                await q.go(URL + '#v=' + WORDS)
                await q.click_on('#ka-editbtn')
                link = await link_of(q)
                await leave(q)
            await q.go(link)
            await q.until(f"KA.inspect().v === {json.dumps(WORDS)}", 4)
            await asyncio.sleep(0.3)
            got = await q.js("document.getElementById('ka-ask').open")
            check(f'the song in the list already with {what}: {"the page asks" if asks else "no question"}', got, asks)
            if asks:
                a = [await q.text('#ka-ask-title'), await q.text('#ka-ask-text'), await q.text('#ka-ask-no'), await q.text('#ka-ask-yes'), await q.js("KA.song().lines[0].text")]
                await q.click_on('#ka-ask-no')
                b = await q.js("KA.song().lines.map(l => l.text)")
                await q.click_on('#ka-songsbtn')
                await leave(q)
                await q.go(link)
                await q.until("document.getElementById('ka-ask').open", 4)
                await q.click_on('#ka-ask-yes')
                await asyncio.sleep(0.2)
                check('mine are kept unless I say otherwise', [a, b, await q.js("KA.song().lines[0].text"), await q.until("KA.inspect().play === 'idle'", 3), await q.js("KA.inspect().songs")],
                      [['Other words to Lamplight', 'The song is in your list with other words than the link has. Take the link’s in their place?', 'Keep mine', 'Take the link’s', 'Mine'], ['Mine', 'and mine'], 'Candles & “ljus” på köksbordet 🕯', True, [WORDS]])
            elif song['lines']:
                check('and the song is as it was', await q.js("KA.song().lines.length"), 6)
            else:
                check('and the link’s words are the song’s', await q.js("KA.song().lines[0].text"), 'Candles & “ljus” på köksbordet 🕯')
            await br.close(q)

        # the database's words, changed by somebody here, and a link to them as the database has them
        changed = dict(was, lines=[dict(was['lines'][0], text='Candles in the kitchen')] + was['lines'][1:])
        q = await br.page(name='send changed', url=None, store={'old': True, 'songs': [changed]}, pre=CLIP)
        await q.go(url)
        check('words changed here, and a link to them as they were: the page asks', [await q.until("document.getElementById('ka-ask').open", 4), await q.js("KA.song().lines[0].text")], [True, 'Candles in the kitchen'])
        await br.close(q)

        # a link that is not whole, or whose words are there no more
        q = await br.page(name='send broken', url=None, pre=CLIP)
        await q.go(mine[:-20])
        await q.until("KA.inspect().note", 3)
        check('a link that has lost something on the way: the page says so, with the video in the field, and opens nothing', [(await q.state())['view'], await q.text('#ka-qnote'), await q.js("document.getElementById('ka-q').value"), await q.js('location.hash'), (await q.state())['songs'], await q.js('__yt.made')],
              ['start', 'The link is not whole: something of it was lost on the way, and the words with it. The video is in the field here; for the words, ask for the link again.', 'https://www.youtube.com/watch?v=' + WORDS, '', [], 0])
        await q.click_on('#ka-qgo')
        check('which opens at a press', await q.until(f"KA.inspect().v === {json.dumps(WORDS)} && KA.inspect().words === 'ok'", 5))
        await q.js(f"(location.hash = {json.dumps('#' + again.split('#')[1])}, 1)")
        check('a link put in the address while a song is on is opened as well', await q.until("document.getElementById('ka-ask').open", 3))
        await br.close(q)
        q = await br.page(name='send gone', url=None, pre=CLIP + "\n__net.songs = __net.songs.filter(s => s.id !== 42);")
        await q.go(url)
        await q.until("KA.inspect().words === 'ok'", 6)
        check('the database has no words by that number any more: they are looked for as any song’s are', [await q.js(ASKED + '.map(u => u.split("?")[0])'), await q.js("KA.song().src.id")], [['/api/get/42', '/api/search'], 41])
        await br.close(q)
        q = await br.page(name='send down', url=None, pre=CLIP + "\n__net.down.lrclib = true;")
        await q.go(url)
        check('and where it does not answer, the page says so, and can be asked again', [await q.until("KA.inspect().words === 'failed'", 6), await q.shown('#ka-msg-retry')], [True, True])
        await br.close(q)

        # an older browser
        q = await br.page(name='send older', url=None, pre=CLIP + OLDER)
        await q.go(mine)
        await q.until("KA.inspect().note", 3)
        check('a browser too old to unpack a link says so, and not that the link is broken; the video is in the field', [mine.split('&w=')[1][:2], (await q.state())['view'], await q.text('#ka-qnote'), await q.js("document.getElementById('ka-q').value"), await q.js('location.hash')],
              ['d.', 'start', 'This browser is too old to read the words in the link: open it in a newer one to get them. The video is in the field here.', 'https://www.youtube.com/watch?v=' + WORDS, ''])
        # by the keyboard alone: a press anywhere would shut it
        for button, then in (('ka-qgo', "KA.inspect().words === 'ok'"), ('ka-editbtn', 'KA.inspect().edit')):
            await q.js(f"(document.getElementById('{button}').focus(), 1)")
            await q.key('Enter', vk=13, text='\r')
            await q.until(then, 5)
            if button == 'ka-qgo':
                await paused(q, 3)
        a = [await q.js(MENU_SEEN), [k for k in ('#ka-name', '#ka-artist', '#ka-savebtn') if await q.reachable(k) is not True]]
        await q.click_on('#ka-savebtn')
        a += [await q.js(MENU_SEEN), await q.js(OFFERED), await q.js("(m => m[0] >= m[1] - 1)([document.getElementById('ka-savemenu').getBoundingClientRect().top, document.getElementById('ka-savebtn').getBoundingClientRect().bottom])"),
              [k for k in ('#ka-save-link', '#ka-save-song', '#ka-save-lrc', '#ka-save-lrcw') if await q.reachable(k) is not True]]
        check('and one from before popovers has the save menu all the same: not there until its button is pressed, and then under it with its choices', a,
              [False, [], True, ['A link to it', 'The song', 'The words', 'The words, word by word'], True, []])
        a = []
        await q.key('Escape', vk=27)
        a.append(await q.js(MENU_SEEN))
        for _ in range(3):
            await q.click_on('#ka-savebtn')
            a.append(await q.js(MENU_SEEN))
        await q.click_on('#ka-name')
        a += [await q.js(MENU_SEEN), await q.js('document.activeElement.id')]
        await q.click_on('#ka-savebtn')
        await q.until("!document.getElementById('ka-save-link').disabled", 3)
        await q.click_on('#ka-save-link')
        a += [await q.js(MENU_SEEN), await q.js('document.activeElement.id'), await q.until("(__clip.text || '').includes('&w=')", 2)]
        check('it is shut by Escape, by its button, by a press elsewhere and by a choice, which is done; the keyboard is then at its button', a, [False, True, False, True, False, 'ka-name', False, 'ka-savebtn', True])
        await q.click_on('#ka-savebtn')
        a = await q.js(MENU_SEEN)
        await q.js('(history.back(), 1)')
        check('and by a step back in the browser, so that it is not open when the words of the next song are', [a, await q.until("KA.inspect().view === 'start'", 3), await q.js("document.getElementById('ka-savemenu').hidden"), q.errors], [True, True, True, []])
        await br.close(q)

        # a browser that lets the page copy nothing; a phone that can hand it on
        await p.js("(__clip.no = true, __clip.text = null, 1)")
        await link_of(p)
        await p.until("!!document.querySelector('.ka-linkfield')", 2)
        check('where the browser lets the page copy nothing the link is there to be copied by hand, marked', await p.js("(f => [f.value, f.readOnly, f.selectionEnd - f.selectionStart === f.value.length, document.activeElement === f, f.getAttribute('aria-label'), document.getElementById('ka-editnote').firstChild.textContent])(document.querySelector('.ka-linkfield'))"),
              [mine, True, True, True, 'A link to it', 'The browser did not let the page copy it. Here is the link:'])
        await br.close(p)
        p = await br.page(390, 664, name='send phone', touch=True, dpr=2, store={'old': True, 'songs': [was]}, pre=CLIP + SHARE)
        await p.click_on('#ka-minelist .ka-song-go')
        await paused(p, 3)
        await p.click_on('#ka-editbtn')
        a = [await link_of(p), await p.js('__clip.shared'), await p.text('#ka-editnote')]
        await p.js("(__clip.shared = null, __clip.share = 'AbortError', 1)")
        b = [await link_of(p), (await p.js('__clip.shared')) is not None, await p.text('#ka-editnote')]
        await p.js("(__clip.share = 'NotAllowedError', 1)")
        c = [await link_of(p), await p.text('#ka-editnote')]
        check('a phone hands it on in its own way; shut again without sending it, nothing is said; and where the phone will not, it is copied', [a[0], a[1]['title'], a[1]['url'].startswith(URL + '#v=' + WORDS + '&w='), a[2], b, c[0] == a[1]['url'], c[1][:19]], [None, 'Lamplight', True, '', [None, True, ''], True, 'The link is copied:'])
        await br.close(p)
        S = sounds()
        p = await br.page(name='send file', pre=CLIP)
        await music(p, S['larks'])
        await p.click_on('#ka-editbtn')
        await p.click_on('#ka-savebtn')
        await p.until("document.getElementById('ka-savemenu').matches(':popover-open')", 2)
        check('a music file is on this device only: there is no link to it', await p.js(OFFERED), ['The song', 'The words'])
        await br.close(p)

        # all the songs, in one file
        folder = tempfile.mkdtemp(prefix='katest-songs-')
        try:
            mine = a_song(PLAIN, name='Slow Song', artist='The Wrens', lines=[{'t': 1, 'text': 'My own words'}], src=None, tempo=90, at=5)
            p = await br.page(name='send all', store={'old': True, 'songs': [a_song(at=9), mine, a_file_song('file-0123456789abcdef', at=3)]})
            await p.click_on('#ka-saveall')
            name, text = await p.js('__saved.at(-1)')
            check('all the songs of the list are saved in one file, named by the day', [name == f'Karaoke songs {time.strftime("%Y-%m-%d")}.json', len(json.loads(text)['songs'])], [True, 3])
            await br.close(p)
            path = os.path.join(folder, name)
            with open(path, 'w', encoding='utf-8') as f:
                f.write(text)
            p = await br.page(name='send all empty')
            a = await p.shown('#ka-saveall')
            await p.file('#ka-openfile', path)
            check('opened in a browser with none: they are all there, as they were', [a, await p.text('#ka-qnote'), await p.js("KA.inspect().songs"), await p.js("JSON.parse(localStorage.getItem('karaoke.v2')).songs.map(s => [s.name, s.lines.length, s.tempo || 100, !!s.file])")],
                  [False, 'Songs added: 3. Here already, and left as they are: 0.', [LARKS, PLAIN, 'file-0123456789abcdef'], [['Morning Train', 10, 100, False], ['Slow Song', 1, 90, False], ['Morning Train', 10, 100, True]]])
            await br.close(p)
            p = await br.page(name='send all some', store={'old': True, 'songs': [a_song(COVER, name='Another', artist=''), a_song(PLAIN, name='Slow Song', artist='The Wrens', lines=[{'t': 1, 'text': 'Changed here'}], src=None)]})
            await p.file('#ka-openfile', path)
            check('in one that has some of them those are left as they are, and the others come after', [await p.text('#ka-qnote'), await p.js("KA.inspect().songs"), await p.js("JSON.parse(localStorage.getItem('karaoke.v2')).songs[1].lines[0].text"), (await p.state())['view']],
                  ['Songs added: 2. Here already, and left as they are: 1.', [COVER, PLAIN, LARKS, 'file-0123456789abcdef'], 'Changed here', 'start'])
            await p.click_on(f'#ka-minelist .ka-song-go[data-v="{COVER}"]')
            await p.until("KA.inspect().play === 'playing'", 4)
            await p.click_on('#ka-editbtn')
            await p.file('#ka-openwords', path)
            check('and opened on the stage the list takes them in, and the song goes on', [await p.text('#ka-editnote'), (await p.state())['v'], (await p.state())['play']], ['Songs added: 0. Here already, and left as they are: 3.', COVER, 'playing'])
            await br.close(p)
            p = await br.page(name='send all full', store={'old': True, 'songs': [a_song(f'v{i:010d}', name=f'Song {i}') for i in range(199)]})
            await p.file('#ka-openfile', path)
            check('a list with room for one takes one, and says that it is full', [await p.text('#ka-qnote'), len(await p.js("KA.inspect().songs"))], ['Songs added: 1. Here already, and left as they are: 0. The list holds 200 songs, and is full.', 200])
            await br.close(p)
        finally:
            shutil.rmtree(folder, ignore_errors=True)
    finally:
        await br.end()


# ── undo: the editor's way back ─────────────────────────────────────────────
TEXTS_NOW = "KA.song().lines.map((l) => l.text)"
WHERE = "((e) => { const r = e.closest('.ka-row'); return r ? [Number(r.dataset.i), e.classList.contains('ka-row-t') ? 'time' : 'text'] : e.id; })(document.activeElement)"


async def with_key(p, key, vk, mods):
    """A key with others held: 1 Alt, 2 Ctrl, 4 Cmd, 8 Shift."""
    k = {'key': key, 'code': 'Key' + key.upper(), 'windowsVirtualKeyCode': vk, 'nativeVirtualKeyCode': vk, 'modifiers': mods}
    await p.call('Input.dispatchKeyEvent', dict(k, type='rawKeyDown'))
    await p.call('Input.dispatchKeyEvent', dict(k, type='keyUp'))
    await asyncio.sleep(0.05)


async def undo():
    br = await Browser().start()
    try:
        p = await br.page(name='undo')
        await sing(p)
        await p.click_on('#ka-editbtn')
        first = await p.js(TEXTS_NOW)
        hist = "[KA.inspect().past, KA.inspect().next, document.getElementById('ka-histundo').disabled, document.getElementById('ka-histredo').disabled]"
        check('words as they were found: nothing to undo', await p.js(hist), [0, 0, True, True])
        await p.click_on('#ka-rows .ka-row:nth-child(1) .ka-row-del')
        check('a line removed can be had back', [(await p.js(TEXTS_NOW))[0], await p.js(hist)], [LINES[1], [1, 0, False, True]])
        await p.click_on('#ka-histundo')
        check('and is, with its time; and what was undone can be done again; the keyboard is on a button that does something', [await p.js(TEXTS_NOW) == first, await p.js("KA.song().lines[0].t"), await p.js(hist), await p.js(WHERE), await p.text('#ka-say')], [True, 5, [0, 1, True, False], 'ka-histredo', 'The change is undone.'])
        await p.click_on('#ka-histredo')
        check('as it is', [(await p.js(TEXTS_NOW))[0], await p.js(hist)], [LINES[1], [1, 0, False, True]])
        await p.click_on('#ka-histundo')

        # typing
        row = '#ka-rows .ka-row:nth-child(2) .ka-row-text'
        await p.js(f"(i => (i.focus(), i.select(), 1))(document.querySelector('{row}'))")
        await p.type_keys('Three letters more')
        check('what is typed in one line is one step, and what was to be done again is gone', await p.js(hist), [1, 0, False, True])
        await with_key(p, 'z', 90, 2)
        check('Ctrl-Z in the line undoes it, and the keyboard stays in the line', [await p.js(TEXTS_NOW) == first, await p.js(WHERE), await p.js(f"document.querySelector('{row}').value")], [True, [1, 'text'], first[1]])
        await with_key(p, 'z', 90, 2 | 8)
        check('Ctrl-Shift-Z does it again', (await p.js(TEXTS_NOW))[1], 'Three letters more')
        await with_key(p, 'z', 90, 4)
        await with_key(p, 'y', 89, 2)
        check('and so do Cmd-Z and Ctrl-Y', (await p.js(TEXTS_NOW))[1], 'Three letters more')
        await p.type_into('#ka-name', 'Another name')
        await with_key(p, 'z', 90, 2)
        check('in the song’s name Ctrl-Z is the browser’s own', (await p.js(TEXTS_NOW))[1], 'Three letters more')

        # from line to line
        await p.js(f"(i => (i.focus(), 1))(document.querySelector('{row}'))")
        await p.enter()
        a = await p.js(WHERE)
        await p.key('ArrowUp', vk=38)
        b = await p.js(WHERE)
        await p.js("(i => (i.focus(), i.select(), 1))(document.querySelector('#ka-rows .ka-row:nth-child(2) .ka-row-t'))")
        await p.type_keys('9.5')
        await p.enter()
        check('Enter goes to the next line, the arrow to the one before, and a time is read on the way', [a, b, await p.js(WHERE), await p.js("KA.song().lines[1].t")], [[2, 'text'], [1, 'text'], [2, 'time'], 9.5])
        await p.js("(i => (i.focus(), i.select(), 1))(document.querySelector('#ka-rows .ka-row:nth-child(3) .ka-row-t'))")
        await p.type_keys('soon')
        await with_key(p, 'z', 90, 2)
        await p.enter()
        check('a time half written is the browser’s to undo; and one that is no time is not left', [await p.js("KA.song().lines[1].t"), await p.js(WHERE)], [9.5, [2, 'time']])

        # timing by ear is one step, and a wrong press can be taken back
        await p.js("(i => (i.value = i.defaultValue, i.blur(), 1))(document.querySelector('#ka-rows .ka-row:nth-child(3) .ka-row-t'))")
        before = await p.js("KA.song().lines.map((l) => l.t)")
        steps = (await p.state())['past']
        await p.at(0, 0.1)
        await p.js("(document.querySelector('#ka-rows .ka-row-text').focus(), 1)")      # the timing begins at the line that has the keyboard
        await p.click_on('#ka-tapbtn')
        await p.until("KA.inspect().tap && KA.inspect().play === 'playing'", 4)
        check('before the first press there is no line to go back to', await p.js("document.getElementById('ka-tapback').disabled"))
        for t in (6, 9):
            await p.at(t, 0.1)
            await p.space()
        was = (await p.state())['tapAt']
        await p.key('Backspace', vk=8)
        t2 = await p.js("KA.song().lines[1].t")
        check('Backspace goes back to the line pressed last, three seconds before it, and the song plays', [was - (await p.state())['tapAt'], (await p.js("__yt.log.filter((l) => l[0] === 'seek').at(-1)[1]")) == round(t2 - 3, 2) or abs((await p.js("__yt.log.filter((l) => l[0] === 'seek').at(-1)[1]")) - t2 + 3) < 0.02, (await p.state())['play'], (await p.state())['tap']], [1, True, 'playing', True])
        await p.at(8, 0.1)
        await p.space()
        await p.click_on('#ka-tapback')
        check('the button does the same, and leaves the keyboard where Space times the next', [(await p.state())['tapAt'], await p.js(WHERE)], [1, 'ka-tapnow'])
        await p.at(8.5, 0.1)
        await p.space()
        check('pressed anew the line has the new time', await p.js("KA.song().lines[1].t > 8.4 && KA.song().lines[1].t < 9.2"))
        await p.key('Escape', vk=27)
        check('the timing is one step', (await p.state())['past'], steps + 1)
        await p.click_on('#ka-histundo')
        check('and undone as one', await p.js("KA.song().lines.map((l) => l.t)"), before)
        await br.close(p)
    finally:
        await br.end()


# ── safe: what may go wrong ─────────────────────────────────────────────────
KEPT_NOW = "JSON.parse(localStorage.getItem('karaoke.v2'))"
NEVER = "\n{ const YT = __kaTest.YT; __kaTest.YT = { Player: function (id, o) { if (__yt.deaf) { __yt.deaf--; __yt.made++; return; } return new YT.Player(id, o); } }; __yt.deaf = 1; __kaTest.readyMs = 600; }"
FULL = "\n{ const set = Storage.prototype.setItem; Storage.prototype.setItem = function (k, v) { if (window.__full && k === 'karaoke.v2') throw new DOMException('full', 'QuotaExceededError'); return set.call(this, k, v); }; }"
CTX = "\n{ const A = window.AudioContext; window.__ctx = []; window.AudioContext = class extends A { constructor(o) { super(o); __ctx.push(this); } }; }"


async def two_tabs(br):
    # two tabs
    p = await br.page(name='safe one', store={'old': True, 'songs': [a_song()]})
    q = await br.page(name='safe two', same_as=p)
    await q.type_into('#ka-q', 'https://youtu.be/' + COVER)
    await q.enter()
    await q.until("KA.inspect().words === 'ok'", 6)
    await q.js("(window.dispatchEvent(new Event('pagehide')), 1)")
    check('a song sung in one tab is in the other’s list', await p.until(f"KA.inspect().songs.includes('{COVER}') && !!document.querySelector('#ka-minelist [data-v=\"{COVER}\"]')", 5))
    await p.js("(window.dispatchEvent(new Event('pagehide')), 1)")
    check('and is kept, whichever is closed last', sorted(s['v'] for s in (await p.js(KEPT_NOW))['songs']), sorted([LARKS, COVER]))
    await p.click_on(f'#ka-minelist .ka-song-go[data-v="{LARKS}"]')
    await p.until("KA.inspect().play === 'playing'", 4)
    await p.js("(KA.song().lines[0].text = 'Mine', 1)")
    await q.click_on('#ka-songsbtn')
    await q.click_on(f'#ka-minelist [data-add="{COVER}"]')
    await p.until("KA.inspect().tonight.length === 1", 5)
    check('the song on the stage is left as it is there while the other tab writes', [(await p.state())['tonight'][0][3], await p.js("KA.song().lines[0].text"), (await p.state())['play'], await p.js(f"KA.song().v")], [COVER, 'Mine', 'playing', LARKS])
    await br.close(q)
    await br.close(p)


async def no_room(br):
    # no room
    p = await br.page(name='safe full', store={'old': True, 'songs': [a_song()]}, pre=FULL)
    check('nothing to say: no row under the bar', await p.shown('#ka-notice'), False)
    await p.js("(window.__full = true, document.getElementById('ka-sizebtn').click(), 1)")
    check('a browser that takes no more: the page says so, with a way to save the songs', [await p.until("KA.inspect().unsaved", 4), await p.shown('#ka-notice'), await p.shown('#ka-notice-do'), len(await p.text('#ka-notice-text')) > 40], [True] * 4)
    await p.click_on('#ka-notice-do')
    check('and that saves them', await p.js("[__saved.length, JSON.parse(__saved[0][1]).songs.length]"), [1, 1])
    await p.click_on('#ka-notice-close')
    await p.js("(document.getElementById('ka-sizebtn').click(), 1)")
    await asyncio.sleep(0.7)
    check('shut, it stays shut', await p.shown('#ka-notice'), False)
    await p.js("(window.__full = false, document.getElementById('ka-sizebtn').click(), 1)")
    check('room again, and it is over', [await p.until("!KA.inspect().unsaved", 4), await p.shown('#ka-notice')], [True, False])
    await br.close(p)
    p = await br.page(name='safe broken', raw='{"songs": [{"v": "half')
    check('a store that cannot be read is put aside, not written over', await p.js("[localStorage.getItem('karaoke.v2.broken'), KA.inspect().songs.length]"), ['{"songs": [{"v": "half', 0])
    await br.close(p)


async def too_many(br):
    # what goes first when there are too many
    mine = a_song('vMINE000001', name='The one I wrote', at=0)
    mine['orig'] = [{'t': 1, 'text': 'as it was'}]
    many = [a_song(f'v{i:010d}', at=1000 - i) for i in range(200)] + [mine]
    p = await br.page(name='safe many', store={'old': True, 'songs': many})
    got = (await p.state())['songs']
    check('of too many songs those with words of one’s own are the last to go', [len(got), 'vMINE000001' in got, 'v0000000199' in got], [200, True, False])
    await br.close(p)


async def no_connection(br):
    # no connection
    p = await br.page(name='safe offline', store={'old': True, 'songs': [a_song()]})
    await p.js("(__net.down.lrclib = true, 1)")
    await p.type_into('#ka-q', 'https://youtu.be/' + COVER)
    await p.enter()
    await p.until("KA.inspect().words === 'failed'", 8)
    await p.js("(window.dispatchEvent(new Event('offline')), 1)")
    check('the connection gone: said, and nothing of it over the player', [await p.shown('#ka-notice'), await p.shown('#ka-notice-do'), await p.js(ON_PLAYER)], [True, False, []])
    await p.js("(__net.down = {}, window.dispatchEvent(new Event('online')), 1)")
    check('back: the row goes, and the words are looked for again by themselves', [await p.shown('#ka-notice'), await p.until("KA.inspect().words === 'ok'", 6)], [False, True])
    await br.close(p)


async def no_player(br):
    # a player that never answers
    p = await br.page(name='safe deaf', pre=NEVER)
    await p.type_into('#ka-q', 'https://youtu.be/' + LARKS)
    await p.enter()
    check('a player that never answers is given up, and the page says so', [await p.until("KA.inspect().play === 'failed'", 6), (await p.state())['fail'], await p.shown('#ka-msg-retry')], [True, -1, True])
    await p.click_on('#ka-msg-retry')
    check('tried again, there is another, in the same place, and it plays', [await p.until("KA.inspect().play === 'playing'", 6), await p.js("[__yt.made, document.querySelectorAll('#ka-ytbox > *').length, document.querySelector('#ka-ytbox > *').tagName]")], [True, [2, 1, 'IFRAME']])
    await br.close(p)
    p = await br.page(name='safe script', pre="\ndelete __kaTest.YT; __kaTest.readyMs = 700; window.YT = { loading: 1 };\n{ const add = Element.prototype.append; Element.prototype.append = function (...a) { if (a[0] && a[0].src && /youtube/.test(a[0].src)) { __yt.log.push(['script']); a[0].removeAttribute('src'); } return add.apply(this, a); }; }")
    await p.type_into('#ka-q', 'https://youtu.be/' + LARKS)
    await p.enter()
    await p.until("KA.inspect().play === 'failed'", 6)
    one = await p.js("[window.YT.loading, __yt.log.length, document.querySelectorAll('head script[src*=youtube]').length]")
    await p.click_on('#ka-msg-retry')
    await p.until("__yt.log.length === 2", 4)
    check('YouTube’s script come half way: it is asked for again, from the beginning', [one, await p.js("__yt.log.length")], [[0, 1, 0], 2])
    await br.close(p)
    p = await br.page(name='safe refused', how={LARKS: 'error150'})
    await p.type_into('#ka-q', 'https://youtu.be/' + LARKS)
    await p.enter()
    await p.until("KA.inspect().play === 'failed' && KA.inspect().words === 'ok' && document.getElementById('ka-msg-other').href.endsWith('=The%20Larks%20Morning%20Train')", 6)
    check('a video that may not be shown here: YouTube’s search for another is a press away', [await p.shown('#ka-msg-other'), await p.js("document.getElementById('ka-msg-other').href")], [True, 'https://www.youtube.com/results?search_query=The%20Larks%20Morning%20Train'])
    await br.close(p)


async def late_answers(br):
    # answers that come late
    p = await br.page(name='safe late', pre=LATE, store={'old': True, 'songs': [a_song()]})
    await p.js("(__late.on = 'wikidata', 1)")
    await p.type_into('#ka-q', 'slow song')
    await p.enter()
    await p.until("__late.length === 1", 4)
    await p.js("(__late.on = '', 1)")
    await p.js(f"(location.hash = '#v={LARKS}', 1)")      # somebody goes to a song meanwhile, and comes back
    await p.until("KA.inspect().view === 'stage'", 4)
    await sing_done(p)
    await p.type_into('#ka-q', 'morning train')
    await p.enter()
    await p.until("(KA.inspect().results || []).length > 0", 6)
    two = (await p.state())['results']
    await p.js("(__late.splice(0).forEach((f) => f()), 1)")
    await asyncio.sleep(0.6)
    check('an answer to an earlier search does not take the later one’s place', [(await p.state())['results'], await p.text('#ka-results-h')], [two, 'Music videos for “morning train”'])
    await br.close(p)
    p = await br.page(name='safe own words')
    await p.js("(__net.wait = new Promise((r) => { window.__let = r; }), 1)")
    await p.type_into('#ka-q', 'https://youtu.be/' + LARKS)
    await p.enter()
    await p.until("KA.inspect().words === 'looking' && KA.inspect().play === 'playing'", 6)
    await p.click_on('#ka-editbtn')
    await p.click_on('#ka-addrow')
    await p.type_keys('My own line')
    await p.js("(__let(), 1)")
    await asyncio.sleep(0.8)
    check('words written while the page looks for some are not written over by its answer', await p.js(TEXTS_NOW), ['My own line'])
    await br.close(p)


async def sound_gone(br):
    # the sound taken away
    p = await br.page(name='safe call', pre=CTX)
    await music(p, sounds()['larks'])
    await asyncio.sleep(0.8)
    await p.js("__ctx[0].suspend().then(() => 1)")
    ok = await p.until("KA.inspect().play === 'paused'", 4)
    at = (await p.state())['time']
    await p.click_on('#ka-playbtn')
    check('the sound taken away by the device: the song is paused where it was, and goes on when asked', [ok, 0.2 < at < 20, await p.until(f"KA.inspect().play === 'playing' && KA.inspect().time > {at} + 0.2", 5), await p.js("__ctx[0].state")], [True, True, True, 'running'])
    await br.close(p)


async def song_removed(br):
    # the keyboard after a song is removed
    p = await br.page(name='safe focus', store={'old': True, 'songs': [a_song(), a_song(COVER, name='Other'), a_song(PLAIN, name='Third')]})
    await p.click_on(f'#ka-minelist [data-rm="{COVER}"]')
    await p.click_on('#ka-ask-yes')
    await p.until("KA.inspect().songs.length === 2", 3)
    a = await p.js("document.activeElement.dataset.rm || document.activeElement.id")
    for v in (PLAIN, LARKS):
        await p.click_on(f'#ka-minelist [data-rm="{v}"]')
        await p.click_on('#ka-ask-yes')
        await asyncio.sleep(0.2)
    check('a song removed: the keyboard is at the next, and with none left at the field', [a, await p.js("document.activeElement.id")], [PLAIN, 'ka-q'])
    await br.close(p)


async def safe():
    await each('safe', (two_tabs, no_room, too_many, no_connection, no_player, late_answers, sound_gone, song_removed))


# ── ways: several files, links that come by no field, the order, the keys, the help, what is kept ──
async def ways():
    br = await Browser().start()
    try:
        S = sounds()
        p = await br.page(name='ways files')
        await p.call('Page.setInterceptFileChooserDialog', {'enabled': True})
        await p.click_on('#ka-openmusic')
        doc = await p.call('DOM.getDocument')
        node = await p.call('DOM.querySelector', {'nodeId': doc['root']['nodeId'], 'selector': '#ka-audiofile'})
        await p.call('DOM.setFileInputFiles', {'files': [S['wrens'], S['rubbish'], S['tagged'], S['unknown']], 'nodeId': node['nodeId']})
        check('several files at once: those that are music are in the list, and none is played', [await p.until("KA.inspect().songs.length === 3 && !KA.inspect().busy", 12), (await p.state())['view'], len((await p.state())['kept']), await p.text('#ka-qnote'), await p.js("[...document.querySelectorAll('#ka-minelist .ka-song-name')].map((e) => e.textContent)")],
              [True, 'start', 3, 'Music files put in “Your songs”: 3. No music that this browser can play: 1.', ['Unknown Thing', 'Slow Song', 'The Wrens - Morning Train']])
        await p.click_on('#ka-minelist .ka-song-go')
        check('and one is sung by a press', await p.until("KA.inspect().play === 'playing' && KA.inspect().name === 'Unknown Thing'", 6))
        await br.close(p)

        paste = "((text, on) => { const d = new DataTransfer(); d.setData('text/plain', text); return on.dispatchEvent(new ClipboardEvent('paste', { clipboardData: d, bubbles: true, cancelable: true })); })"
        p = await br.page(name='ways paste')
        await p.js(paste + "('just some words', document.body)")
        a = (await p.state())['view']
        await p.js(paste + f"('https://www.youtube.com/watch?v={LARKS}', document.body)")
        check('a link pasted on the page, with the keyboard in no field, is the song picked; other words are nothing', [a, await p.until(f"KA.inspect().v === '{LARKS}' && KA.inspect().play === 'playing'", 6)], ['start', True])
        await p.js(paste + f"('https://youtu.be/{COVER}', document.body)")
        check('while one is sung the page asks first', [await p.js("document.getElementById('ka-ask').open"), (await p.state())['v']], [True, LARKS])
        await p.click_on('#ka-ask-yes')
        check('and then opens it', await p.until(f"KA.inspect().v === '{COVER}' && KA.inspect().play === 'playing'", 6))
        await p.click_on('#ka-songsbtn')
        await p.js(f"""((on) => {{ const d = new DataTransfer(); d.setData('text/uri-list', 'https://youtu.be/{PLAIN}'); return on.dispatchEvent(new DragEvent('drop', {{ dataTransfer: d, bubbles: true, cancelable: true }})); }})(document.querySelector('.ka-sign'))""")
        check('a link dropped is the same', await p.until(f"KA.inspect().v === '{PLAIN}'", 6))
        await br.close(p)

        # the order
        some = [a_song(LARKS, name='Banana', artist='Zed', at=9), a_song(COVER, name='Äpple', artist='Yan', at=8), a_song(PLAIN, name='Cherry', artist='Abe', at=7)]
        p = await br.page(name='ways few', store={'old': True, 'songs': some})
        check('three songs need no order', await p.shown('#ka-sortbox'), False)
        await br.close(p)
        some += [a_song(v, name=n, artist=b, at=1) for v, n, b in ((NONE, 'Date', 'Bo'), (INTRO, 'elder', 'Cy'), (BARE, 'Fig', 'Di'))]
        p = await br.page(name='ways sort', store={'old': True, 'songs': some})
        names = "[...document.querySelectorAll('#ka-minelist .ka-song-name')].map((e) => e.textContent)"
        a = await p.js(names)
        await p.js("((s) => { s.value = 'name'; s.dispatchEvent(new Event('change', { bubbles: true })); return 1; })(document.getElementById('ka-sort'))")
        b = await p.js(names)
        await p.js("((s) => { s.value = 'by'; s.dispatchEvent(new Event('change', { bubbles: true })); return 1; })(document.getElementById('ka-sort'))")
        check('six can be ordered: sung last, by name, by performer', [a, sorted(b) == sorted(a), b[-1] in ('Fig', 'Äpple'), [x for x in b if x != 'Äpple'], await p.js(names)],
              [['Banana', 'Äpple', 'Cherry', 'Date', 'elder', 'Fig'], True, True, ['Banana', 'Cherry', 'Date', 'elder', 'Fig'], ['Cherry', 'Date', 'elder', 'Fig', 'Äpple', 'Banana']])
        await asyncio.sleep(0.7)
        q = await br.page(name='ways sort again', same_as=p)
        check('and the order is kept', [(await q.state())['sort'], (await q.js(names))[0]], ['by', 'Cherry'])
        await br.close(q)

        # the help
        await p.blur()
        await p.key('?', code='Slash', vk=191, text='?')
        check('“?” opens the help', await p.js("document.getElementById('ka-help').open"))
        heads = await p.js("[...document.querySelectorAll('#ka-help-body h3')].map((h) => h.textContent)")
        check('it begins with its topics', await p.js("[...document.querySelectorAll('.ka-tocbtn')].map((h) => h.textContent)"), heads)
        await p.click_on('.ka-tocbtn:last-child')
        await p.until("document.activeElement.tagName === 'H3'", 2)
        check('one pressed is gone to, the keyboard with it, and it is in sight', await p.js("((h, b) => [h.textContent, h.getBoundingClientRect().top >= b.top - 1 && h.getBoundingClientRect().bottom <= b.bottom + 1])(document.activeElement, document.getElementById('ka-help-body').getBoundingClientRect())"), [heads[-1], True])
        check('the keys are listed as keys', await p.js("[document.querySelectorAll('.ka-keys dt').length, document.querySelectorAll('.ka-keys dd').length, document.querySelectorAll('.ka-keys kbd').length]"), [7, 7, 9])
        await p.key('Escape', vk=27)
        await p.click_on('#ka-minelist .ka-song-go')
        await p.until("KA.inspect().play === 'playing'", 4)
        await p.js("(document.documentElement.requestFullscreen = function () { window.__fs = (window.__fs || 0) + 1; return Promise.resolve(); }, 1)")
        await p.key('f', code='KeyF', vk=70, text='f')
        check('F asks for the full screen', await p.js("window.__fs"), 1)
        await br.close(p)

        # what is kept
        p = await br.page(name='ways kept')
        await music(p, S['wrens'])
        await p.click_on('#ka-songsbtn')
        await p.js("(async () => { const c = await caches.open('karaoke-split-1'); await c.put(Object.values(KA.test.pinned).sort((a, b) => b.size - a.size)[0].url, new Response('x')); return 1; })()")
        rows = "[...document.querySelectorAll('#ka-kept-list li')].map((li) => [li.children[1].textContent, li.children[2].disabled])"
        await p.click_on('#ka-keptbtn')
        await p.until(rows + "[2][0] !== 'nothing'", 4)
        got = await p.js(rows)
        size = await p.js("Math.round(Math.max(...Object.values(KA.test.pinned).map((f) => f.size)) / 1e6)")
        check('what is kept, each kind with how much', got, [['1', False], [got[1][0], False], [f'{size} MB', False], ['nothing', True]])
        check('the music by its size, of what there is room for', re.fullmatch(r'(<1|\d+) of 600 MB at the most', got[1][0]) is not None or got[1][0])
        await p.click_on('[data-kept="models"]')
        await p.click_on('#ka-ask-yes')
        await p.until(rows + "[2][0] === 'nothing'", 4)
        check('the models removed are out of the browser', [await p.js("caches.has('karaoke-split-1')"), await p.text('#ka-kept-note'), await p.js("document.activeElement.closest('#ka-keptdlg') !== null")], [False, 'Removed.', True])
        await p.click_on('[data-kept="music"]')
        await p.click_on('#ka-ask-no')
        a = len((await p.state())['kept'])
        await p.click_on('[data-kept="music"]')
        await p.click_on('#ka-ask-yes')
        await p.until("KA.inspect().kept.length === 0", 4)
        check('the music too, after a question; its song stays in the list', [a, len((await p.state())['kept']), len((await p.state())['songs'])], [1, 0, 1])
        await p.click_on('#ka-kept-all')
        await p.click_on('#ka-ask-yes')
        await p.until("KA.inspect().songs.length === 0", 4)
        check('and everything', [(await p.js(KEPT_NOW))['songs'], (await p.js(KEPT_NOW))['names'], await p.js(rows)], [[], [], [['nothing', True]] * 4])
        await br.close(p)
    finally:
        await br.end()


# ── guests: songs put on the list from other phones ─────────────────────────
def a_port():
    with socket.socket() as s:
        s.bind(('127.0.0.1', 0))
        return s.getsockname()[1]


async def guests():
    port = a_port()
    relay = subprocess.Popen(['node', os.path.join(ROOT, 'cyklar', 'tests', 'relay-local.mjs'), str(port)], stdout=subprocess.PIPE, stderr=subprocess.STDOUT)
    relay.stdout.readline()      # it says that it listens
    at = f"\nwindow.__kvotRelay = 'ws://127.0.0.1:{port}';"
    inside = "!!KA.inspect().guest && KA.inspect().guest.state === 'open' && !document.getElementById('ka-guest-in').hidden"
    br = await Browser().start()
    try:
        p = await br.page(name='guests none')
        check('where no relay takes this page there is no such button', await p.shown('#ka-phonerow'), False)
        await br.close(p)

        songs = [a_song(), a_song(COVER, name='Other Song', artist='The Wrens'), a_file_song('file-0123456789abcdef')]
        songs[2]['name'] = 'My Own File'
        p = await br.page(name='guests host', store={'old': True, 'songs': songs}, pre=at)
        check('nothing of it is fetched before somebody asks', await p.js("[typeof CY_NET, typeof CY_QR]"), ['undefined', 'undefined'])
        await p.click_on('#ka-phonesbtn')
        check('the room is open, with its code', [await p.until("KA.inspect().room && KA.inspect().room.state === 'open'", 10), await p.js("/^[A-Z]{4}$/.test(document.getElementById('ka-room-code').textContent)"), await p.shown('#ka-qr svg'), await p.text('#ka-room-note'), await p.shown('#ka-phonesbtn')], [True, True, True, 'No phone has come in yet.', False])
        code = (await p.state())['room']['code']

        g = await br.page(w=390, h=844, touch=True, name='guests anna', pre=at, url=None)
        await g.go(URL + '#r=' + code)
        check('a phone comes in by the address in the square', [await g.until(inside, 10), await p.until("KA.inspect().room.phones === 1", 5), await p.text('#ka-room-note'), (await g.state())['view']], [True, True, '1 phone is here.', 'guest'])
        check('it has the songs of the page that plays, and nothing to remove or to play', [await g.js("[...document.querySelectorAll('#ka-minelist .ka-song-name')].map((e) => e.textContent)"), await g.js("document.querySelectorAll('#ka-minelist [data-rm]').length"), await g.shown('#ka-openmusic'), await g.shown('#ka-stage')], [['Morning Train', 'Other Song', 'My Own File'], 0, False, False])
        await g.click_on('#ka-minelist .ka-song-go')
        check('a song pressed without a name: the name is asked for first', [await g.js("document.activeElement.id"), len((await p.state())['tonight'])], ['ka-guest-who', 0])
        await g.type_into('#ka-guest-who', 'Anna')
        await g.click_on('#ka-minelist .ka-song-go')
        check('and then it is on the list, on both', [await p.until("KA.inspect().tonight.length === 1", 5), (await p.state())['tonight'][0][:3], await g.until("KA.inspect().guest.list.length === 1", 5), await g.text('#ka-qnote'), await p.text('#ka-now')], [True, ['Anna', 'Morning Train', 'The Larks'], True, 'Morning Train is on the list, as number 1.', 'Anna puts up Morning Train'])
        check('her own turn is hers to take back, and she is next', [await g.js("document.querySelectorAll('#ka-guest-list [data-off]').length"), await g.text('#ka-guest-now')], [1, 'You are next: Morning Train'])
        await g.type_into('#ka-q', 'slow song')
        await g.enter()
        await g.until("(KA.inspect().results || []).length > 0", 6)
        await g.click_on('#ka-reslist .ka-song-go')
        check('one searched for goes there too, with nothing played on the phone', [await p.until("KA.inspect().tonight.length === 2", 5), (await p.state())['tonight'][1][:2], (await g.state())['view'], await g.js("__yt.made")], [True, ['Anna', 'Slow Song'], 'guest', 0])
        await g.type_into('#ka-q', 'https://youtu.be/' + INTRO)
        await g.enter()
        check('and a link, by the name of its song', [await p.until("KA.inspect().tonight.length === 3", 5), (await p.state())['tonight'][2][:3]], [True, ['Anna', 'Night Bus', 'The Larks']])

        # another, who has no way with hers
        h = await br.page(w=390, h=844, touch=True, name='guests bo', pre=at)
        await h.click_on('#ka-joinbtn')
        await h.type_into('#ka-code', 'x')
        await h.enter()
        a = await h.text('#ka-code-note')
        await h.type_into('#ka-code', code.lower())
        await h.enter()
        check('another comes in by the four letters, small ones too; one letter is not enough', [a, await h.until(inside, 10), len((await h.state())['guest']['list']), await h.js("document.querySelectorAll('#ka-guest-list [data-off]').length")], ['The code is four letters, as they stand on the screen.', True, 3, 0])

        # what the host writes is not disturbed
        await p.js("(i => (i.focus(), i.select(), 1))(document.querySelector('#ka-turns .ka-turn-who'))")
        await p.type_keys('Ann')
        await h.type_into('#ka-guest-who', 'Bo')
        await h.click_on('#ka-minelist li:nth-child(3) .ka-song-go')
        await p.until("KA.inspect().tonight.length === 4", 5)
        await p.type_keys('ika')
        check('a name being written on the page is written on while a phone puts up a song', [await p.js("document.activeElement.value"), [t[0] for t in (await p.state())['tonight']], (await p.state())['tonight'][3][1]], ['Annika', ['Annika', 'Anna', 'Anna', 'Bo'], 'My Own File'])
        await g.click_on('#ka-guest-list li:nth-child(3) [data-off]')
        check('her own song taken back is off the list', [await p.until("KA.inspect().tonight.length === 3", 5), [t[1] for t in (await p.state())['tonight']]], [True, ['Morning Train', 'Slow Song', 'My Own File']])

        # sung
        await p.click_on('#ka-turns .ka-turn-go')
        await p.until("KA.inspect().play === 'playing'", 6)
        check('the phone says whose turn it is', [await g.until("document.getElementById('ka-guest-now').textContent.startsWith('It is your turn')", 5), await h.until("document.getElementById('ka-guest-now').textContent.includes('Annika')", 5)], [True, True])
        await g.click_on('#ka-minelist li:nth-child(2) .ka-song-go')
        await p.until("document.getElementById('ka-now').textContent.includes('puts up')", 5)
        check('a song put up while one is sung: said in the bar, nothing over the player, and the song goes on', [await p.js(ON_PLAYER), (await p.state())['play'], await p.text('#ka-listcount')], [[], 'playing', '3'])
        await p.click_on('#ka-listbtn')
        check('the code is beside the show with the list', [await p.shown('#ka-qr svg'), await p.js(ON_PLAYER)], [True, []])
        await p.click_on('#ka-listpane-close')
        await p.at(59.8)
        await p.until("KA.inspect().play === 'ended'", 5)
        check('and at the song’s end', [await p.shown('#ka-encore-room'), code in (await p.text('#ka-encore-room'))], [True, True])

        # the page loaded anew, and closed
        await p.go(URL + '?again')
        check('the page loaded anew has the room again, and the phones come back by themselves', [await p.until("KA.inspect().room && KA.inspect().room.code === '" + code + "' && KA.inspect().room.phones === 2", 20), await g.until(inside, 15), len((await p.state())['tonight'])], [True, True, 3])
        await p.click_on('#ka-room-close')
        check('closed, the phones are told', [await g.until("KA.inspect().guest.state === 'gone'", 8), await g.text('#ka-guest-state'), await g.shown('#ka-codeform'), await p.shown('#ka-phonesbtn')], [True, await g.js("KA.words.en.goneOut"), True, True])
        await g.type_into('#ka-code', 'QQQQ')
        await g.enter()
        await g.until("KA.inspect().guest && KA.inspect().guest.gone === 'no room'", 8)
        check('a code that is no room’s is said to be none', 'QQQQ' in (await g.text('#ka-guest-state')))
        await g.click_on('#ka-guest-leave')
        check('Leave leads to a page of one’s own, with the picker back in it and nothing left of the party', [(await g.state())['view'], (await g.state())['guest'], await g.js("document.getElementById('ka-pickplace').contains(document.getElementById('ka-picker'))"), await g.js("location.hash"), await g.text('#ka-qnote'), (await g.state())['songs'], await g.shown('#ka-guest-sec')], ['start', None, True, '', '', [], False])
        await br.close(h)
        await br.close(g)
        await br.close(p)

        # sizes, both ways
        for name, w, hh in (('phone', 320, 568), ('tablet', 820, 1180), ('desk', 1440, 900)):
            p = await br.page(name=f'guests {name}', w=w, h=hh, store={'old': True, 'lang': 'sv', 'songs': [a_song(v, name=f'Sång {i}') for i, v in enumerate(VIDEOS)], 'tonight': [turn(LARKS, 'Anna')]}, pre=at, theme='light' if name == 'tablet' else 'dark')
            await p.click_on('#ka-phonesbtn')
            await p.until("KA.inspect().room && KA.inspect().room.state === 'open'", 10)
            wide = "document.documentElement.scrollWidth <= innerWidth && [...document.querySelectorAll('#ka-picker *')].every((e) => { const r = e.getBoundingClientRect(); return !r.width || r.right <= innerWidth + 1; })"
            a = await p.js(wide)
            q = await br.page(name=f'guests {name} in', w=w, h=hh, pre=at, url=None, theme='light' if name == 'tablet' else 'dark')
            await q.go(URL + '#r=' + (await p.state())['room']['code'])
            await q.until(inside, 10)
            await p.click_on('#ka-minelist .ka-song-go')
            await p.until("KA.inspect().play === 'playing'", 5)
            await p.click_on('#ka-listbtn')
            check(f'{w} by {hh}: nothing is wider than the window, on either, and nothing lies over the player', [a, await q.js(wide), await p.js("(document.getElementById('ka-stage').scrollTop = 0, 1)"), await p.js(ON_PLAYER)], [True, True, 1, []])
            ground = 'rgb(255, 246, 252)' if name == 'tablet' else 'rgb(13, 5, 25)'
            c = await q.js(CONTRAST + f"('#ka-guest .ka-lead, #ka-guest-state, #ka-guest .ka-label, #ka-guest .ka-note, #ka-guest .ka-linkbtn', '{ground}')")
            check(f'{w} by {hh}: every text of the guest’s page can be read', c[0] >= 4.5 or c)
            await br.close(q)
            await br.close(p)
    finally:
        relay.terminate()
        await br.end()


# ── mended, and mended-files: what was found wrong in January 2027, each met the way it was found ──
ROW = lambda n, part: f'#ka-rows .ka-row:nth-child({n}) {part}'
DROPPED = """((files) => { const dt = new DataTransfer(); for (const [n, t, x] of files) dt.items.add(new File([x], n, { type: t }));
  for (const k of ['dragenter', 'dragover', 'drop']) document.body.dispatchEvent(new DragEvent(k, { dataTransfer: dt, bubbles: true, cancelable: true })); return 1; })"""
NOTICE = "((e) => e && e.getClientRects().length ? e.textContent : '')(document.getElementById('ka-notice-text'))"
CALLED = "[...document.querySelectorAll('#ka-rows .ka-row')].map((li) => [...li.querySelectorAll('[aria-label]')].map((e) => e.getAttribute('aria-label').match(/\\d+/)[0]).concat(Number(li.dataset.i) + 1).join())"
# A music file made in the page: so many seconds of a tone, as the bytes of a WAV file.
WAVE_HERE = r"""(window.__wave = (secs, hz) => { const n = 44100 * secs, d = new DataView(new ArrayBuffer(44 + 2 * n)), w = (at, s) => [...s].forEach((c, i) => d.setUint8(at + i, c.charCodeAt(0)));
  w(0, 'RIFF'); d.setUint32(4, 36 + 2 * n, true); w(8, 'WAVEfmt '); d.setUint32(16, 16, true); d.setUint16(20, 1, true); d.setUint16(22, 1, true); d.setUint32(24, 44100, true); d.setUint32(28, 88200, true); d.setUint16(32, 2, true); d.setUint16(34, 16, true);
  w(36, 'data'); d.setUint32(40, 2 * n, true); for (let i = 0; i < n; i++) d.setInt16(44 + 2 * i, 8000 * Math.sin(2 * Math.PI * hz * i / 44100), true); return d.buffer; }, 1)"""
# The browser's database, in the test's hands: __db.silent, it answers nothing; __db.shut, it cannot be opened; __db.full, it takes
# no more; __db.on, the page's own hold on it; __db.open, how many transactions are under way; __db.undone, how many were taken back.
STORAGE = r"""
window.__db = { silent: false, shut: false, full: false, on: null, open: 0, undone: 0 };
{ const o = IDBFactory.prototype.open; IDBFactory.prototype.open = function (...a) {
    if (__db.silent) return new EventTarget();
    if (__db.shut) throw new DOMException('shut', 'UnknownError');
    const r = o.apply(this, a);
    r.addEventListener('success', () => { __db.on = r.result; });
    return r; };
  const t = IDBDatabase.prototype.transaction; IDBDatabase.prototype.transaction = function (...a) {
    if (__db.silent) return { objectStore: () => ({ get: () => ({}), put: () => ({}), getAll: () => ({}), delete: () => ({}) }), abort() {} };
    const x = t.apply(this, a);
    __db.open++;
    for (const k of ['complete', 'abort']) x.addEventListener(k, () => { __db.open--; if (k === 'abort') __db.undone++; });
    return x; };
  const p = IDBObjectStore.prototype.put; IDBObjectStore.prototype.put = function (...a) { if (__db.full && this.name === 'audio') throw new DOMException('no room', 'QuotaExceededError'); return p.apply(this, a); }; }
"""


async def each(section, parts):
    """Each by itself: one that cannot go on does not take the rest with it."""
    for part in parts:
        br = await Browser().start()
        try:
            await part(br)
        except Exception:
            traceback.print_exc()
            check(f'{section}, {part.__name__}: ran to its end', False)
        finally:
            await br.end()


async def guest_with_no_name(br):
    # 1: a guest who has not said a name yet finds a song and presses it
    port = a_port()
    relay = subprocess.Popen(['node', os.path.join(ROOT, 'cyklar', 'tests', 'relay-local.mjs'), str(port)], stdout=subprocess.PIPE, stderr=subprocess.STDOUT)
    relay.stdout.readline()
    at = f"\nwindow.__kvotRelay = 'ws://127.0.0.1:{port}';"
    try:
        p = await br.page(name='mended host', store={'old': True, 'songs': [a_song()]}, pre=at)
        await p.click_on('#ka-phonesbtn')
        await p.until("KA.inspect().room && KA.inspect().room.state === 'open'", 10)
        g = await br.page(w=390, h=844, touch=True, name='mended guest', pre=at, url=None)
        await g.go(URL + '#r=' + (await p.state())['room']['code'])
        await g.until("!!KA.inspect().guest && KA.inspect().guest.state === 'open' && !document.getElementById('ka-guest-in').hidden", 10)
        link = 'https://youtu.be/' + INTRO
        await g.type_into('#ka-q', link)
        await g.enter()
        check('a guest with no name sends a link: the name is asked for, and the link stays in its field', [await g.js('document.activeElement.id'), await g.js("document.getElementById('ka-q').value")], ['ka-guest-who', link])
        await g.type_into('#ka-q', 'slow song')
        await g.enter()
        await g.until("(KA.inspect().results || []).length > 0", 6)
        await g.click_on('#ka-reslist .ka-song-go')
        check('a guest with no name presses a song that was searched for: the name is asked for, and what was found is still there', [await g.js('document.activeElement.id'), await g.text('#ka-guest-state'), len((await g.state())['results'] or []), await g.js("document.querySelectorAll('#ka-reslist .ka-song-go').length")],
              ['ka-guest-who', await g.js('KA.words.en.guestNoName'), 1, 1])
        await g.type_into('#ka-guest-who', 'Anna')
        await g.click_on('#ka-reslist .ka-song-go')
        check('the name written and the song pressed again: it is on the list', [await p.until("KA.inspect().tonight.length === 1", 5), [x[:2] for x in (await p.state())['tonight']]], [True, [['Anna', 'Slow Song']]])
        check('and the search is done with', [(await g.state())['results'], await g.js("document.getElementById('ka-q').value"), g.errors], [None, '', []])
    finally:
        relay.terminate()


async def end_without_times(br):
    # 2: the end of a song whose words have no times, or that has none, on an evening with a list
    plain = a_song(PLAIN, name='Slow Song', artist='The Wrens', lines=[{'t': None, 'text': x} for x in ('Slow and low', 'Easy does it', 'Home we go')], src={'from': 'lrclib', 'id': 13, 'track': 'Slow Song', 'artist': 'The Wrens', 'by': 'line'})
    plain['orig'] = [dict(l) for l in plain['lines']]
    for what, song, v, words in (('words have no times', plain, PLAIN, 'plain'), ('words nobody has', None, NONE, 'none')):
        p = await br.page(name=f'mended end {words}', store={'old': True, 'songs': [x for x in (song, a_song(COVER, name='Other Song', artist='The Wrens')) if x], 'tonight': [turn(v, 'Anna'), turn(COVER, 'Bo')]})
        await p.click_on('#ka-turns .ka-turn-go')
        await p.until(f"KA.inspect().play === 'playing' && KA.inspect().words === '{words}'", 10)
        before = await p.shown('#ka-wordsmsg')
        await p.js(f"(__yt.players[0].t = {VIDEOS[v]['d'] - 0.2}, 1)")
        await p.until("KA.inspect().play === 'ended'", 6)
        check(f'the end of a song whose {what}: “Bravo” and the next in the list, as after any other song', [before, await p.until("document.getElementById('ka-encore').getClientRects().length > 0", 3), await p.shown('#ka-encore-next'), await p.shown('#ka-wordsmsg')], [True, True, True, False])
        await p.shot(f'mended-end-{words}')
        await p.click_on('#ka-encore-next')
        check('and the next is a press away', await p.until(f"KA.inspect().v === '{COVER}' && KA.inspect().play === 'playing'", 6))
        await br.close(p)


async def words_marked(br):
    # 3: some of the words written in the box for new words are marked with the mouse, which is let go outside the box
    p = await br.page(name='mended marked', store={'old': True, 'songs': [a_song()]})
    await p.click_on('#ka-minelist .ka-song-go')
    await p.until("KA.inspect().words === 'ok'", 8)
    await p.click_on('#ka-editbtn')
    await p.click_on('#ka-pastebtn')
    await p.until("document.getElementById('ka-paste').open", 3)
    await p.type_into('#ka-pastetext', 'My own first line\nAnd a second one')
    x, y = await p.js("((r) => [r.left + 60, r.top + 20])(document.getElementById('ka-pastetext').getBoundingClientRect())")
    left = await p.js("document.getElementById('ka-paste').getBoundingClientRect().left") - 30
    mouse = lambda kind, mx, **k: p.call('Input.dispatchMouseEvent', dict({'type': kind, 'x': mx, 'y': y}, **k))
    await mouse('mouseMoved', x)
    await mouse('mousePressed', x, button='left', clickCount=1, buttons=1)
    for k in range(1, 6):
        await mouse('mouseMoved', x + (left - x) * k / 5, button='left', buttons=1)
    marked = await p.js("((e) => e.value.slice(e.selectionStart, e.selectionEnd))(document.getElementById('ka-pastetext'))")
    await mouse('mouseReleased', left, button='left', clickCount=1)
    await asyncio.sleep(0.2)
    check('words marked with the mouse, let go outside the box: the box stays open, with what was written', [left > 0, len(marked) > 2, await p.js("document.getElementById('ka-paste').open"), (await p.js("document.getElementById('ka-pastetext').value"))[:17]], [True, True, True, 'My own first line'])
    await mouse('mousePressed', left, button='left', clickCount=1, buttons=1)
    await mouse('mouseReleased', left, button='left', clickCount=1)
    check('a press that begins outside it shuts it, as before', await p.until("!document.getElementById('ka-paste').open", 2))
    await br.close(p)


async def on_after_a_time(br):
    # 4: a time is written in the editor, and somebody goes on with a key or a press
    async def editor(name):
        p = await br.page(name=f'mended editor {name}', store={'old': True, 'songs': [a_song()]})
        await p.click_on('#ka-minelist .ka-song-go')
        await p.until("KA.inspect().words === 'ok'", 8)
        await p.click_on('#ka-editbtn')
        return p
    p = await editor('keys')
    await p.type_into(ROW(2, '.ka-row-t'), '0:08.2')
    await p.key('Tab', vk=9)
    check('a time written, then Tab: the keyboard is at the words of the same line', [await p.js(WHERE), await p.js('KA.song().lines[1].t')], [[1, 'text'], 8.2])
    # so late that the line goes two places down
    await p.type_into(ROW(2, '.ka-row-t'), '0:12')
    await p.key('Tab', vk=9)
    now = await p.js(TEXTS_NOW)
    check('a time by which the line goes to another place, then Tab: the keyboard has gone there with it', [await p.js(WHERE), now[:4], await p.js("document.activeElement.value")], [[2, 'text'], [LINES[0], LINES[2], LINES[1], LINES[3]], LINES[1]])
    check('the rows stand as the lines do, each with its own number on everything in it', [await p.js("[...document.querySelectorAll('.ka-row-text')].map((e) => e.value)"), await p.js(CALLED)], [now, [','.join([str(i + 1)] * 7) for i in range(len(now))]])
    await p.click_on('#ka-histundo')
    check('one press takes all of it back', [await p.js(TEXTS_NOW), await p.js('KA.song().lines[1].t'), await p.js("[...document.querySelectorAll('.ka-row-text')].map((e) => e.value)[1]")], [[*LINES[:4], '', *LINES[4:], ''], 8.2, LINES[1]])
    await br.close(p)
    p = await editor('presses')
    await p.type_into(ROW(2, '.ka-row-t'), '0:08.4')
    await p.click_on(ROW(4, '.ka-row-text'))
    await p.type_keys('!')
    check('a time written, then another line pressed: the keyboard is there, and writes there', [await p.js(WHERE), '!' in await p.js('KA.song().lines[3].text')], [[3, 'text'], True])
    n = await p.js('KA.song().lines.length')
    await p.type_into(ROW(2, '.ka-row-t'), '0:08.6')
    await p.click_on(ROW(4, '.ka-row-add'))
    check('a time written, then the + of another line: the line is there', [await p.js('KA.song().lines.length'), await p.js('KA.song().lines[4].text'), await p.js('KA.song().lines[1].t')], [n + 1, '', 8.6])
    await p.type_into(ROW(2, '.ka-row-t'), '0:08.8')
    await p.click_on(ROW(5, '.ka-row-del'))
    check('a time written, then the ✕ of it: the line is gone again', [await p.js('KA.song().lines.length'), await p.js('KA.song().lines[1].t')], [n, 8.8])
    # the line goes past the one that is pressed: the press is for the line under it all the same
    await p.type_into(ROW(1, '.ka-row-t'), '0:12')
    await p.click_on(ROW(2, '.ka-row-del'))
    check('a time by which the line goes past the one whose ✕ is pressed: that one is what goes', [LINES[1] in await p.js(TEXTS_NOW), (await p.js(TEXTS_NOW))[:2], await p.js('KA.song().lines.length')], [False, [LINES[2], LINES[0]], n - 1])
    await br.close(p)
    q = await br.page(w=390, h=844, touch=True, name='mended editor finger', store={'old': True, 'songs': [a_song()]})
    await q.click_on('#ka-minelist .ka-song-go')
    await q.until("KA.inspect().words === 'ok'", 8)
    await q.click_on('#ka-editbtn')
    await q.type_into(ROW(2, '.ka-row-t'), '0:08.4')
    r = await q.rect(ROW(3, '.ka-row-add'))
    spot = [{'x': r[0] + r[2] / 2, 'y': r[1] + r[3] / 2}]
    await q.call('Input.dispatchTouchEvent', {'type': 'touchStart', 'touchPoints': spot})
    await q.call('Input.dispatchTouchEvent', {'type': 'touchEnd', 'touchPoints': []})
    check('the same with a finger', [await q.until(f'KA.song().lines.length === {n + 1}', 3), await q.js('KA.song().lines[1].t')], [True, 8.4])
    await br.close(q)


async def repeat_at_the_end(br):
    # 5: the words go on after the video is over, and in its last seconds Repeat is pressed on a line that is never sung
    for d, loop, what in ((29.0, [3, 3], 'the line before it, which is the last that is sung'), (60.0, [5, 5], 'that line')):      # rows: four lines, the break, the fifth line, which begins at 30 s
        p = await br.page(name=f'mended repeat {d:.0f}', pre=f"\n__net.videos['vSHORT00001'] = {{ title: 'The Larks - Morning Train', author: 'TheLarksVEVO', d: {d} }};", store={'old': True, 'songs': [a_song('vSHORT00001', dur=0)]})
        await p.click_on('#ka-minelist .ka-song-go')
        await p.until("KA.inspect().play === 'playing' && KA.inspect().dur > 0", 8)
        await p.js("(__yt.speed = 0, 1)")
        await p.at(28.3)
        await p.js("(window.__sought = () => __yt.log.filter((l) => l[0] === 'seek').length, window.__was = __sought(), 1)")
        await p.click_on('#ka-repeatbtn')
        await p.click_on('#ka-repeatbtn')
        await asyncio.sleep(0.6)
        s = await p.state()
        check(f'a video of {d:.0f} s whose next line begins at 30: Repeat takes {what}', [s['loop'], s['play'], await p.js('__sought() - __was') <= 2, p.errors[:1]], [loop, 'playing', True, []])
        p.errors.clear()
        await br.close(p)
    # the length comes late, when the lines are chosen already: the repeating is let go
    p = await br.page(name='mended repeat late', store={'old': True, 'songs': [a_song(dur=0)]})
    await p.click_on('#ka-minelist .ka-song-go')
    await p.until("KA.inspect().play === 'playing' && KA.inspect().dur > 0", 8)
    await p.js("(__yt.speed = 0, 1)")
    await p.at(39.5)
    await p.click_on('#ka-repeatbtn')
    await p.click_on('#ka-repeatbtn')
    got = (await p.state())['loop']
    await p.js("(__yt.players[0].getDuration = () => 38, __yt.players[0].t = 37.9, 1)")
    await asyncio.sleep(0.6)
    check('lines repeated that turn out to come after the end: they are let go', [got is not None, (await p.state())['loop'], p.errors[:1]], [True, None, []])
    p.errors.clear()
    await br.close(p)


async def new_link_offline(br):
    # 6: a new video by its link while there is no connection, and the connection comes back
    p = await br.page(name='mended offline')
    await p.js("(__net.down = { oembed: 1, lrclib: 1, wikidata: 1 }, __yt.knows = 1e9, window.dispatchEvent(new Event('offline')), 1)")
    await p.type_into('#ka-q', 'https://youtu.be/' + LARKS)
    await p.enter()
    await p.until("KA.inspect().view === 'stage'", 5)
    await p.until("KA.inspect().words !== 'looking'", 20)
    check('a new video with no connection: the page says that it could not ask, not that there are no words', [(await p.state())['words'], await p.text('#ka-wordsmsg-text'), await p.shown('#ka-msg-retry')], ['failed', 'The words could not be looked for: YouTube did not say what the video is called.', True])
    await p.click_on('#ka-songsbtn')
    left = [(await p.state())['view'], await p.shown('#ka-stage'), list(p.errors)]
    await p.click_on('#ka-minelist .ka-song-go')
    await p.until("KA.inspect().view === 'stage' && KA.inspect().words === 'failed'", 20)
    check('such a song can be left, and come back to', [left, (await p.state())['v']], [['start', False, []], LARKS])
    await p.js("(__net.down = {}, __yt.knows = 0, window.dispatchEvent(new Event('online')), 1)")
    check('the connection back: its words are looked for by themselves, and found', [await p.until("KA.inspect().words === 'ok'", 10), (await p.state())['name']], [True, 'Morning Train'])
    await br.close(p)


async def link_over_own_words(br):
    # 10: a link to a song that is here with words of one's own; “Take the link's”, and the database does not answer
    own = a_song()
    own['lines'] = [{'t': 5, 'text': 'These are my own words'}, {'t': 9, 'text': 'an hour of work'}]
    p = await br.page(name='mended link', store={'old': True, 'songs': [own]})
    h = await p.js(f"KA_LINK.pack(KA_MODEL.song({json.dumps(a_song())}))")
    async def take():
        await p.js(f"(location.hash = {json.dumps('#' + h)}, 1)")
        await p.until("document.getElementById('ka-ask').open", 8)
        await p.click_on('#ka-ask-yes')
    await p.js("(__net.down = { lrclib: 1 }, 1)")
    await take()
    said = await p.until(f"{NOTICE} === KA.words.en.linkLost", 8)
    check('the link’s words taken while the database gives no answer: one’s own are still there, and the page says so', [said, await p.js(TEXTS_NOW), (await p.state())['words']], [True, ['These are my own words', 'an hour of work'], 'ok'])
    await p.js("(window.dispatchEvent(new Event('pagehide')), 1)")
    check('and are kept', [l['text'] for l in (await p.js(KEPT_NOW))['songs'][0]['lines']], ['These are my own words', 'an hour of work'])
    await p.js("(__net.down = {}, location.hash = '', 1)")
    await p.until("KA.inspect().view === 'start'", 3)
    await take()
    check('the link opened once more, when it does: its words are in their place', [await p.until(f"KA.song().lines[0].text === {json.dumps(LINES[0])}", 8), await p.js(NOTICE)], [True, ''])
    await br.close(p)


async def back_with_a_box_open(br):
    # 11: Back, in the browser, while the box for new words is open
    p = await br.page(name='mended back', store={'old': True, 'songs': [a_song(), a_song(COVER, name='Other Song', artist='The Wrens')]})
    await p.click_on(f'#ka-minelist .ka-song-go[data-v="{COVER}"]')
    await p.until("KA.inspect().play === 'playing'", 8)
    await p.js(f"(location.hash = '#v={LARKS}', 1)")
    await p.until(f"KA.inspect().v === '{LARKS}' && KA.inspect().words === 'ok'", 8)
    await p.click_on('#ka-editbtn')
    await p.click_on('#ka-pastebtn')
    await p.type_into('#ka-pastetext', 'words for the first song\nand more of them')
    await p.js("(history.back(), 1)")
    await p.until(f"KA.inspect().v === '{COVER}'", 5)
    check('Back with the box for new words open: the box is shut with its song', [await p.js("[...document.querySelectorAll('dialog[open]')].length"), (await p.state())['covered'], await p.js("KA.song().name")], [0, False, 'Other Song'])
    await p.js("(history.forward(), 1)")
    await p.until(f"KA.inspect().v === '{LARKS}' && KA.inspect().words === 'ok'", 8)
    await p.click_on('#ka-editbtn')
    await p.click_on('#ka-pastebtn')
    check('and what was written is there when it is opened for that song again', await p.js("document.getElementById('ka-pastetext').value"), 'words for the first song\nand more of them')
    await p.click_on('#ka-paste [data-close]')
    await p.click_on('#ka-pastebtn')
    check('once', (await p.js("document.getElementById('ka-pastetext').value"))[:len(LINES[0])], LINES[0])
    await br.close(p)


async def press_on_the_video(br):
    # 12: a browser that lets a video start only by a press on the video itself; the page's own Play pressed
    p = await br.page(name='mended refused', how={LARKS: 'silent'}, w=390, h=844, touch=True)
    await sing(p)
    await p.until("KA.inspect().play === 'blocked'", 8)
    a = await p.text('#ka-blocked')
    await p.js("(__yt.players[0].playVideo = () => { __yt.log.push(['refused']); }, 1)")
    await p.click_on('#ka-playbtn')
    await p.until("__yt.log.some((l) => l[0] === 'refused')", 2)
    check('the page’s own Play refused as well: it says where to press instead, and its button says Play', [a, await p.until("KA.inspect().play === 'blocked'", 8), await p.shown('#ka-blocked'), await p.text('#ka-blocked'), await p.js("document.getElementById('ka-playbtn').getAttribute('aria-label')")],
          ['Press play to start.', True, True, 'Press the video itself to start it.', 'Play'])
    await br.close(p)


async def mended():
    await each('mended', (guest_with_no_name, end_without_times, words_marked, on_after_a_time, repeat_at_the_end, new_link_offline, link_over_own_words, back_with_a_box_open, press_on_the_video))


async def key_anew(br):
    # 7: the script that moves the key does not come the first time
    lost = 'The key and the tempo could not be changed: a part of the page did not come. Press again to try once more.'
    off = "['ka-keydown', 'ka-keyup', 'ka-tempodown', 'ka-tempoup'].map((i) => document.getElementById(i).disabled)"
    port = a_port()
    serve = lambda: subprocess.Popen([sys.executable, os.path.join(ROOT, 'resources', 'tests', 'serve.py'), str(port), '--directory', SERVED], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    here = f'http://127.0.0.1:{port}/karaoke.html'
    srv = serve()
    try:
        for _ in range(200):
            with socket.socket() as s:
                if s.connect_ex(('127.0.0.1', port)) == 0:
                    break
            await asyncio.sleep(0.05)
        p = await br.page(w=390, h=844, touch=True, name='mended key', url=None)
        await p.go(here)
        await music(p, sounds()['larks'])
        srv.terminate()
        srv.wait()
        await p.click_on('#ka-keyup')
        gone = await p.until(f"{NOTICE} === {json.dumps(lost)}", 12)
        check('the key pressed while nothing can be fetched: the page says that it did not come, where a phone shows it, and the buttons stay', [gone, await p.js(off), await p.text('#ka-keyval'), (await p.state())['play']], [True, [False] * 4, 'Key ±0', 'playing'])
        await p.shot('mended-key')
        p.errors.clear()
        srv = serve()
        await p.until("fetch('karaoke/js/karaoke-shift.js', { cache: 'no-store' }).then((r) => r.ok)", 15)
        await p.click_on('#ka-keyup')
        check('pressed again when it can: the song is a semitone higher', [await p.until("KA.inspect().through", 8), await p.text('#ka-keyval'), tones_are(await p.js(TONES), MUSIC_HZ * 2 ** (1 / 12), VOICE_HZ * 2 ** (1 / 12))], [True, 'Key +1', True])
        await br.close(p)
    finally:
        srv.terminate()


async def storage_silent(br):
    # 8: a browser whose database gives no answer, as Safari's does while another page that was left half way is kept
    p = await br.page(name='mended silent', pre=STORAGE)
    await music(p, sounds()['wrens'])
    v = (await p.state())['v']
    await p.until("KA.inspect().kept.length === 1", 5)
    await p.click_on('#ka-songsbtn')
    await music(p, sounds()['night'])
    await p.until("KA.inspect().kept.length === 2", 5)
    await p.click_on('#ka-songsbtn')
    await p.js("(__db.silent = true, KA.test.secondMs = 40, 1)")      # fifteen seconds without an answer go by in 0.6 s
    await p.click_on(f'#ka-minelist .ka-song-go[data-v="{v}"]')
    gave_up = await p.until("KA.inspect().play === 'failed'", 6)
    check('the database gives no answer: the page says so, and offers to ask again', [gave_up, (await p.state())['fail'], (await p.text('#ka-wordsmsg-text') or '').startswith('This browser’s storage, where the music is kept, gives no answer.'), await p.js("['ka-msg-retry', 'ka-msg-reopen'].map((i) => !document.getElementById(i).hidden)")], [True, -5, True, [True, True]])
    await p.js("(__db.silent = false, KA.test.secondMs = 1000, 1)")
    await p.click_on('#ka-msg-retry')
    check('asked again when it does: the song plays', await p.until(f"KA.inspect().play === 'playing' && KA.inspect().v === '{v}'", 8))
    await br.close(p)


async def left_half_way(br):
    # 8: the page is left while a music file is being kept, and is itself kept by the browser for the way back
    p = await br.page(name='mended left', pre=STORAGE)
    await p.js("""(() => { window.__left = null; const put = IDBObjectStore.prototype.put; IDBObjectStore.prototype.put = function (...a) { const r = put.apply(this, a);
      if (this.name === 'audio' && !__left) { __left = [__db.open]; Promise.resolve().then(() => { window.dispatchEvent(new PageTransitionEvent('pagehide', { persisted: true })); }); } return r; }; return 1; })()""")
    await p.file('#ka-openmusic', sounds()['wrens'], '#ka-audiofile')
    await p.until("!!window.__left && __db.open === 0", 10)
    await asyncio.sleep(0.3)
    check('left while a file is being kept: what is half done is taken back, and nothing is left standing in the database', [await p.js('[__left[0], __db.undone, __db.open]'), (await p.state())['kept'], await p.js(NOTICE)], [[1, 1, 0], [], ''])
    await p.js("(window.dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true })), 1)")
    check('and the page shown again keeps it after all', await p.until("KA.inspect().kept.length === 1 && KA.inspect().kept[0].file > 0", 5))
    await br.close(p)


async def database_shut(br):
    # 9: the browser shuts the page's database, as it may while a tablet sleeps
    S = sounds()
    p = await br.page(name='mended shut', pre=SPLIT + STORAGE)
    await music(p, S['wrens'])
    v = (await p.state())['v']
    await p.click_on('#ka-singerbtn')
    await p.click_on('#ka-singer-go')
    await p.until("KA.inspect().hasVoice && KA.inspect().kept.some((k) => k.voice > 0)", 15)
    await close_dialog(p, '#ka-singerdlg')
    async def another():
        await p.click_on('#ka-songsbtn')
        await p.click_on(f'#ka-minelist .ka-song-go:not([data-v="{v}"])')
        await p.until(f"KA.inspect().v !== '{v}' && KA.inspect().play === 'playing'", 8)
        await p.click_on('#ka-songsbtn')
    await p.click_on('#ka-songsbtn')
    await music(p, S['unknown'])
    await p.until("KA.inspect().kept.length === 2", 5)
    await another()
    await p.js("(__db.on.close(), 1)")
    await p.click_on(f'#ka-minelist .ka-song-go[data-v="{v}"]')
    check('the database shut by the browser: it is opened again, and the song plays with its singer told', [await p.until("KA.inspect().play === 'playing'", 8), (await p.state())['hasVoice']], [True, True])
    await another()
    await p.js("(__db.on.close(), __db.shut = true, 1)")
    await p.click_on(f'#ka-minelist .ka-song-go[data-v="{v}"]')
    await p.until("KA.inspect().play === 'failed'", 8)
    await p.file('#ka-msg-reopen', S['wrens'], '#ka-audiofile')
    await p.until("KA.inspect().play === 'playing'", 10)
    await p.js("(window.dispatchEvent(new Event('pagehide')), 1)")
    voice = [s.get('voice') for s in (await p.js(KEPT_NOW))['songs'] if s['v'] == v]
    await p.go(URL + '?again')
    await p.click_on(f'#ka-minelist .ka-song-go[data-v="{v}"]')
    await p.until("KA.inspect().play === 'playing'", 8)
    check('it cannot be opened, and the song’s file is opened again: the voice that is kept is still the song’s, and is there the next time', [voice, (await p.state())['hasVoice']], [['split'], True])
    await br.close(p)


async def dropped_on_the_stage(br):
    # 13: a file that is no music, dropped while a song is on
    for w, h, touch in ((1440, 900, False), (390, 844, True)):
        p = await br.page(w=w, h=h, touch=touch, name=f'mended dropped {w}', pre='\n__kaTest.toldMs = 1500;', store={'old': True, 'songs': [a_song()]})
        await p.click_on('#ka-minelist .ka-song-go')
        await p.until("KA.inspect().play === 'playing'", 8)
        await p.js(DROPPED + "([['holiday.png', 'image/png', 'not a song at all']])")
        check(f'a picture dropped on the song that is on, {w} wide: the page says that it has no music, over the show and not over the video', [await p.until(f"{NOTICE} === KA.words.en.fileNoMusic", 5), (await p.state())['play'], await p.js(ON_PLAYER)], [True, 'playing', []])
        await p.shot(f'mended-dropped-{w}')
        check('and has said it after a while', await p.until(f"{NOTICE} === ''", 5))
        await br.close(p)


async def texts_together(br):
    # 14: several saved songs at once
    p = await br.page(name='mended texts', store={'old': True, 'songs': [a_song('vAAAAAAAAA1', name='Mine already')]})
    saved = "['vAAAAAAAAA1', 'vAAAAAAAAA2', 'vAAAAAAAAA3'].map((v, i) => [`song${i + 1}.json`, 'application/json', KA_MODEL.toFile(KA_MODEL.song({ v, name: 'Song ' + (i + 1), artist: 'Me', lines: [{ t: 1, text: 'la ' + i }] }))])"
    await p.js(DROPPED + f"([...{saved}, ['notes.txt', 'text/plain', '']])")
    check('three saved songs dropped together, and a text with none: all are in the list, one that is there already stays as it is, and the page says what became of them',
          [await p.until("KA.inspect().songs.length === 3 && !!KA.inspect().note", 5), (await p.state())['view'], await p.text('#ka-qnote'), await p.js("KA.inspect().songs.length && [...document.querySelectorAll('#ka-minelist .ka-song-name')].map((e) => e.textContent).sort()")],
          [True, 'start', 'Songs added: 2. Here already, and left as they are: 1. Not opened, since they hold no song of this page’s: 1.', ['Mine already', 'Song 2', 'Song 3']])
    await br.close(p)
    # with music among them: the one song is played, and the rest is said over it
    p = await br.page(name='mended mixed')
    await p.click_on('.ka-sign')      # a browser plays nothing on a page that nobody has pressed
    await p.js("(window.__two = " + saved.replace("['vAAAAAAAAA1', 'vAAAAAAAAA2', 'vAAAAAAAAA3']", "['vAAAAAAAAA1', 'vAAAAAAAAA2']") + ", 1)")
    await p.js(WAVE_HERE)
    await p.js(DROPPED + "([...__two, ['The Larks - Morning Train.wav', 'audio/wav', __wave(3, 440)]])")
    check('two saved songs and a music file: the music plays, and all three are in the list', [await p.until("KA.inspect().play === 'playing'", 8), len((await p.state())['songs']), await p.js(NOTICE)], [True, 3, 'Songs added: 2. Here already, and left as they are: 0.'])
    await br.close(p)


async def no_room_for_music(br):
    # 15: a browser that has no room for a music file, or for the voice told from it
    p = await br.page(name='mended no room', pre=SPLIT + STORAGE)
    await p.js("(__db.full = true, 1)")
    await music(p, sounds()['wrens'])
    check('a music file that the browser does not keep: the page says so while it plays', [await p.until(f"{NOTICE} === KA.words.en.notKept", 5), (await p.state())['kept'], (await p.state())['play']], [True, [], 'playing'])
    await p.click_on('#ka-notice-close')
    check('until somebody shuts it', await p.js(NOTICE), '')
    await p.click_on('#ka-singerbtn')
    await p.click_on('#ka-singer-go')
    await p.until("KA.inspect().hasVoice", 15)
    await close_dialog(p, '#ka-singerdlg')
    check('and so of the singer’s voice', [await p.until(f"{NOTICE} === KA.words.en.voiceNotKept", 5), (await p.state())['hasVoice']], [True, True])
    await p.go(URL + '?again')
    await p.click_on('#ka-minelist .ka-song-go')
    await p.until("KA.inspect().play === 'failed'", 8)
    check('the next day it asks for the file, and does not say that it was ever kept', await p.text('#ka-wordsmsg-text'), 'The music of this song is not kept in this browser. Open its file again: The Wrens - Morning Train.wav')
    await br.close(p)


def surround_file(name, secs, loud):
    """A WAV file of six channels: front left and right, centre, low, two behind; a tone for each in loud, {channel: (hz, how loud)}."""
    rate, n = 44100, 44100 * secs
    block = array.array('h', bytes(2 * 6 * n))
    for c, (hz, amp) in loud.items():
        for i in range(n):
            block[6 * i + c] = round(32767 * amp * math.sin(2 * math.pi * hz * i / rate))
    data = block.tobytes()
    fmt = struct.pack('<HHIIHHHHI', 0xFFFE, 6, rate, rate * 12, 12, 16, 22, 16, 0x3F) + bytes.fromhex('0100000000001000800000aa00389b71')
    path = os.path.join(tempfile.mkdtemp(prefix='katest-'), name)
    with open(path, 'wb') as f:
        f.write(b'RIFF' + struct.pack('<I', 4 + 8 + len(fmt) + 8 + len(data)) + b'WAVE' + b'fmt ' + struct.pack('<I', len(fmt)) + fmt + b'data' + struct.pack('<I', len(data)) + data)
    return path


async def six_channels(br):
    # 17: a film's sound, its singer in the channel in the middle
    p = await br.page(name='mended six')
    await music(p, surround_file('Six Channels.wav', 4, {0: (MUSIC_HZ, 0.25), 2: (VOICE_HZ, 0.25), 3: (MARK_HZ, 0.25)}))
    heard = await p.js(HEARD)
    check(f'a file of six channels: the singer in the middle one is heard with the rest, and what only a low loudspeaker has is not ({heard[:3]} dB)', [heard[0] > -50, heard[1] > -50, heard[2] < -60], [True, True, True])
    await br.close(p)
    p = await br.page(name='mended six loud', pre="\n{ const s = AudioBufferSourceNode.prototype.start; window.__top = 0; AudioBufferSourceNode.prototype.start = function (...a) { for (let c = 0; c < this.buffer.numberOfChannels; c++) for (const x of this.buffer.getChannelData(c)) __top = Math.max(__top, Math.abs(x)); return s.apply(this, a); }; }")
    await music(p, surround_file('Six Loud.wav', 2, {0: (MUSIC_HZ, 0.9), 2: (MUSIC_HZ, 0.9), 4: (MUSIC_HZ, 0.9)}))
    top = await p.js('__top')
    check(f'loud in all of them at once: nothing is cut off at the top ({top:.3f})', 0.95 < top <= 1.0001)
    await br.close(p)


async def picked_twice(br):
    # 18: a song is picked, left, and picked again while it is still being read
    p = await br.page(name='mended twice', pre="\n{ const f = OfflineAudioContext.prototype.decodeAudioData; window.__reads = []; OfflineAudioContext.prototype.decodeAudioData = async function (b) { if (window.__hold) await new Promise((r) => __reads.push(r)); return f.call(this, b); };"
                      " const s = AudioBufferSourceNode.prototype.start; window.__begun = 0; AudioBufferSourceNode.prototype.start = function (...a) { __begun++; return s.apply(this, a); }; }")
    await music(p, sounds()['larks'])
    v = (await p.state())['v']
    await p.click_on('#ka-songsbtn')
    await music(p, sounds()['night'])
    await p.click_on('#ka-songsbtn')
    await p.js("(window.__hold = true, 1)")
    go = f'#ka-minelist .ka-song-go[data-v="{v}"]'
    await p.click_on(go)
    await p.until("__reads.length === 1", 5)
    await p.click_on('#ka-songsbtn')
    await p.click_on(go)
    await p.until("__reads.length === 2", 5)
    await p.js("(window.__begun = 0, __reads[0](), 1)")
    await asyncio.sleep(0.8)
    early = await p.js("[KA.inspect().play, __begun]")
    await p.js("(__reads[1](), 1)")
    await p.until("KA.inspect().play === 'playing'", 6)
    await asyncio.sleep(1.2)
    check('a song picked again while it is being read: it begins once, and is not begun anew', [early, await p.js('__begun'), (await p.state())['time'] > 0.9], [['loading', 0], 1, True])
    await br.close(p)


async def mended_files():
    await each('mended-files', (key_anew, storage_silent, left_half_way, database_shut, dropped_on_the_stage, texts_together, no_room_for_music, six_channels, picked_twice))



SECTIONS = {'start': start, 'sing': sing_section, 'words': words, 'sync': sync, 'edit': edit, 'alt': alt, 'rules': rules, 'layouts': layouts, 'language': language, 'look': look, 'letters': letters, 'store': store, 'screen': screen,
            'files': files, 'singer': singer, 'deck': deck, 'byword': byword, 'about': about,
            'about-sizes': about_sizes, 'repeat': repeat, 'late': late, 'roll': roll, 'tune': tune, 'key': key, 'tonight': tonight, 'tonight-sizes': tonight_sizes, 'send': send,
            'undo': undo, 'safe': safe, 'ways': ways, 'guests': guests, 'mended': mended, 'mended-files': mended_files}
EXTRA = {'real': real}      # run by name only: it asks the network


async def main():
    names = sys.argv[1:] or list(SECTIONS)
    every = dict(SECTIONS, **EXTRA)
    for n in names:
        if n not in every:
            sys.exit(f'no section {n}: {", ".join(every)}')
    for n in names:
        print(f'\n── {n} ──')
        began = time.monotonic()
        try:
            await every[n]()
        except Exception:
            traceback.print_exc()
            check(f'{n}: ran to its end', False)
        print(f'      {n} took {time.monotonic() - began:.0f} s')
    for page, keys in missed:
        check(f'{page}: every text asked for exists', keys, [])
    print(f'\n{checks - len(failures)} of {checks} checks passed')
    if failures:
        print('failed:\n  ' + '\n  '.join(failures))
    sys.exit(1 if failures else 0)


if __name__ == '__main__':
    asyncio.run(main())
