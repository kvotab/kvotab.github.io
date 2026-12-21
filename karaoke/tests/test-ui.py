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
tells its length late; "First line now" and its way back; a step held);
edit (the words changed, a time typed, timed
by ear, new words, the original, files saved and opened, among them the
file this page's first version wrote); alt (a version without the singer);
rules (what YouTube asks of a page with its player: nothing over it at any
size or in any state, a dialog hides and pauses it, one player, asked to
play only in sight, no box of the browser's own); layouts (phones, tablets,
laptops, a television); language; look (the two themes, every text against
its ground, less movement); store (what is kept, the first version's song
taken over, a store that is rubbish); screen (the full screen: the stage
alone, a dialog and the page's own question in sight there).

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

With KA_SHOTS=<folder> it saves screenshots. Exit status is 0 when every
check passes.
"""
import asyncio
import base64
import json
import os
import re
import sys
import tempfile
import time
import traceback
import urllib.request

import websockets

HTTP = int(os.environ.get('KA_HTTP_PORT', '8876'))
CDP = int(os.environ.get('KA_CDP_PORT', '9376'))
ORIGIN = f'http://127.0.0.1:{HTTP}'
URL = f'{ORIGIN}/karaoke.html'
SHOTS = os.environ.get('KA_SHOTS')
HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.normpath(os.path.join(HERE, '..', '..'))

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
LARKS, PLAIN, NONE, LOCKED, GONE, KARA, COVER, INTRO = ('vLARKS00001', 'vPLAIN00001', 'vNONE000001', 'vBLOCK00001', 'vGONE000001', 'vKARAOKE001', 'vCOVER00001', 'vINTRO00001')
VIDEOS = {
    LARKS: {'title': 'The Larks - Morning Train (Official Video)', 'author': 'TheLarksVEVO', 'd': 60},
    PLAIN: {'title': 'The Wrens - Slow Song (Official Audio)', 'author': 'The Wrens', 'd': 50},
    NONE: {'title': 'Somebody - Unknown Thing', 'author': 'Somebody', 'd': 40},
    LOCKED: {'title': 'The Larks - Locked Away', 'author': 'TheLarksVEVO', 'd': 40},
    GONE: {'title': 'The Larks - Long Gone', 'author': 'TheLarksVEVO', 'd': 40},
    KARA: {'title': 'The Larks - Morning Train (Karaoke Version)', 'author': 'Sing Along Co', 'd': 62},
    COVER: {'title': 'The Wrens - Morning Train', 'author': 'The Wrens', 'd': 58},
    INTRO: {'title': 'The Larks - Night Bus (Official Video)', 'author': 'TheLarksVEVO', 'd': 120},      # a minute of film before the song
}
LINES = ['Up at five and out the door', 'Down the street and on the train', 'Morning comes and morning goes', 'Nobody knows my name',
         'Up at six and out again', 'Same old street, same old rain', 'Evening comes and evening goes', 'Somebody knows my name']
TIMES = [5, 8, 11, 14, 30, 33, 36, 39]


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
# __yt.speed times as fast; a video that only waits tells no length, as
# YouTube's does not. __yt.late (ms): no video tells its length before it has
# played for so long, as with YouTube's on a slow line, or where a browser
# lets nothing play before a press.
TUBE = r"""
window.__yt = { players: [], log: [], how: {}, speed: 1, made: 0 };
window.__YT = { Player: function (id, opts) {
  const self = this;
  const frame = document.createElement('iframe');
  frame.id = id;
  document.getElementById(id).replaceWith(frame);
  Object.assign(self, { opts, state: -1, t: 0, d: 0, id: null, muted: false, vol: 100 });
  const seen = () => getComputedStyle(document.getElementById('ka-ytbox')).visibility;
  const tell = (s) => { self.state = s; __yt.log.push(['state', s, self.id]); opts.events.onStateChange({ data: s }); };
  const len = (v) => (__net.videos[v] ? __net.videos[v].d : 200);
  const arg = (a) => (typeof a === 'string' ? { videoId: a, startSeconds: 0 } : a);
  const learn = (v) => { if (!__yt.late) { self.d = len(v); return; } setTimeout(() => { if (self.id === v) self.d = len(v); }, __yt.late); };
  setInterval(() => {
    if (self.state !== 1) return;
    self.t += 0.1 * __yt.speed;
    if (self.d && self.t >= self.d) { self.t = self.d; tell(0); }
  }, 100);
  self.loadVideoById = (a) => {
    const v = arg(a).videoId;
    self.id = v; self.t = arg(a).startSeconds || 0; self.d = __yt.late ? 0 : len(v); self.since = performance.now();
    __yt.log.push(['load', v, seen(), self.t]);
    const how = __yt.how[v] || 'play';
    setTimeout(() => {
      if (self.id !== v) return;
      if (how === 'error150') opts.events.onError({ data: 150 });
      else if (how === 'error100') opts.events.onError({ data: 100 });
      else if (how === 'block') { tell(-1); opts.events.onAutoplayBlocked({}); }
      else if (how === 'silent') tell(-1);
      else { tell(3); setTimeout(() => { if (self.id === v) { learn(v); tell(1); } }, 40); }
    }, 30);
  };
  self.cueVideoById = (a) => {
    const v = arg(a).videoId;
    self.id = v; self.t = arg(a).startSeconds || 0; self.d = 0; self.since = performance.now();
    __yt.log.push(['cue', v, seen(), self.t]);
    setTimeout(() => { if (self.id === v) tell(5); }, 30);
  };
  self.playVideo = () => {
    __yt.log.push(['play', self.id, seen()]);
    if (!self.id) return;
    const how = __yt.how[self.id] || 'play';
    if (how === 'error150') { opts.events.onError({ data: 150 }); return; }
    learn(self.id);
    if (self.state === 0) self.t = 0;
    tell(1);
  };
  self.pauseVideo = () => { __yt.log.push(['pause', self.id]); if (self.state === 1 || self.state === 3) tell(2); };
  self.stopVideo = () => { __yt.log.push(['stop', self.id]); self.id = null; self.state = -1; };
  self.seekTo = (s) => { __yt.log.push(['seek', s]); self.t = self.d ? Math.min(s, self.d) : s; if (self.state === 0) tell(2); };
  self.getCurrentTime = () => self.t;
  self.getDuration = () => self.d;
  self.getPlayerState = () => self.state;
  self.mute = () => { self.muted = true; };
  self.unMute = () => { self.muted = false; };
  self.setVolume = (v) => { self.vol = v; };
  // what a video is called is known a moment after the video is handed over (__yt.knows, in ms), as with YouTube's
  self.getVideoData = () => { const k = performance.now() - self.since >= (__yt.knows || 0) && __net.videos[self.id]; return { video_id: self.id, title: k ? k.title : '', author: k ? k.author : '' }; };
  __yt.players.push(self);
  __yt.made++;
  setTimeout(() => opts.events.onReady({ target: self }), __yt.slow || 20);      // __yt.slow: a player that takes its time, as YouTube's script does on a slow network
} };
"""

# Stands in for the network: what YouTube says of a link, the lyrics database
# and Wikidata. __net.down names what does not answer; __net.slow (ms) makes
# the lyrics database take its time.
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
    if (__net.slow) await new Promise((r) => setTimeout(r, __net.slow));      // a database that takes its time (ms)
    const q = u.searchParams.get('q'), tn = u.searchParams.get('track_name'), an = u.searchParams.get('artist_name');
    return __net.songs.filter((s) => (q !== null ? all(s.trackName + ' ' + s.artistName, q) : all(s.trackName, tn) && all(s.artistName, an || ''))).map((s) => Object.assign({}, s));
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

    async def file(self, button, path):
        """A file chosen by the button that asks for one."""
        await self.call('Page.setInterceptFileChooserDialog', {'enabled': True})
        await self.click_on(button)
        doc = await self.call('DOM.getDocument')
        node = await self.call('DOM.querySelector', {'nodeId': doc['root']['nodeId'], 'selector': '#ka-file'})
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
        """The line in the middle of the words: its text, what it is doing, the dots lit, how it lies in its box."""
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
         'lines': [{'t': t, 'text': x} for t, x in sorted(list(zip(TIMES, LINES)) + [(18, ''), (43, '')])], 'src': {'from': 'lrclib', 'id': 11, 'track': 'Morning Train', 'artist': 'The Larks'}, 'at': 1}
    s['orig'] = [dict(l) for l in s['lines']]
    s.update(more)
    return s


# ── start: the foyer ────────────────────────────────────────────────────────
async def start():
    br = await Browser().start()
    try:
        p = await br.page(name='start')
        s = await p.state()
        check('the page opens in the foyer, in English, with nothing asked of anybody', [s['view'], s['lang'], await p.js("document.title"), await p.js("__net.log.length"), await p.js("__yt.made"),
              await p.js("!!document.querySelector('script[src*=\"youtube\"], iframe')")], ['start', 'en', 'Karaoke — kvot ab', 0, 0, False])
        check('the site’s header names the page, and the sign is lit', [await p.text('header .title'), await p.text('.ka-sign-word'), await p.shown('.ka-ball i'), await p.shown('#ka-stage')], ['Karaoke', 'KARAOKE', True, False])
        check('with YouTube’s terms and Google’s privacy policy to read, and where the words are from',
              [await p.text('#ka-credit'), await p.js("[...document.querySelectorAll('#ka-credit a')].map(a => a.href)")],
              ['The videos are played in YouTube’s own player: YouTube’s Terms of Service and Google’s Privacy Policy apply to it. The words are fetched from LRCLIB, and the search asks Wikidata.',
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
        await p.js("(__net.log.length = 0, __yt.log.length = 0, 1)")
        await p.js(f"(q => {{ q.focus(); q.value = 'https://music.youtube.com/watch?v={PLAIN}&list=RDAMVM'; q.dispatchEvent(new ClipboardEvent('paste', {{ bubbles: true }})); return 1; }})(document.getElementById('ka-q'))")
        check('a link pasted is a song picked: no second press', [await p.until(f"KA.inspect().v === {json.dumps(PLAIN)}", 3), await p.js("document.getElementById('ka-q').value")], [True, ''])
        check('nothing is searched for then', await p.js("__net.log.filter(u => u.includes('wikidata')).length"), 0)
        await p.js("history.back()")
        check('the browser’s Back is “Another song”', [await p.until("KA.inspect().view === 'start'", 3), await p.js("location.hash")], [True, ''])
        check('the songs sung, the last one first', await p.js("[...document.querySelectorAll('#ka-minelist .ka-song-go')].map(b => b.dataset.v)"), [PLAIN, LARKS])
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
        check('of the recordings found, the one of the video’s length', [await p.js("KA.song().src"), await p.js("KA.song().lines[0]"), s['found']], [{'from': 'lrclib', 'id': 11, 'track': 'Morning Train', 'artist': 'The Larks', 'dur': 60, 'chosen': False}, {'t': 5, 'text': LINES[0]}, 2])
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

        # a song sung before
        await p.js("(__net.log.length = 0, 1)")
        await p.click_on(f'#ka-minelist .ka-song-go[data-v="{LARKS}"]')
        check('a song sung before has its words at once, and nothing is asked', [await p.until("KA.inspect().words === 'ok' && KA.inspect().play === 'playing'", 3), await p.js("__net.log.length")], [True, 0])

        # other words
        await paused(p, 6)
        await p.click_on('#ka-otherwords')
        await p.until("document.querySelectorAll('#ka-wlist .ka-song-go').length === 3", 3)
        check('“Other words…” asks the database by the song’s name', [await p.js("document.getElementById('ka-wq').value"), await p.js("__net.log.at(-1).split('?')[1]")], ['Morning Train The Larks', 'q=Morning+Train+The+Larks'])
        await p.js("[...document.querySelectorAll('#ka-wlist .ka-song-go')].find(b => b.textContent.includes('Station')).click()")
        check('the other recording’s words replace the ones nobody has changed, unasked', [await p.until("KA.song().src.id === 12", 2), await p.js("KA.song().lines[0].t"), await p.js("document.getElementById('ka-ask').open")], [True, 15, False])
        await p.js("(KA.song().lines[0].text = 'Up at seven', 1)")
        await p.click_on('#ka-otherwords')
        await p.until("document.querySelectorAll('#ka-wlist .ka-song-go').length === 3", 3)
        await p.js("[...document.querySelectorAll('#ka-wlist .ka-song-go')].find(b => b.textContent.includes('First')).click()")
        check('words that somebody has changed are asked about first, by the page itself', [await p.until("document.getElementById('ka-ask').open", 2), await p.text('#ka-ask-title'), await p.text('#ka-ask-yes'), await p.text('#ka-ask-no'), await p.js("__boxes")],
              [True, 'Replace the words you have changed?', 'Replace them', 'Keep mine', 0])
        await p.click_on('#ka-ask-no')
        await asyncio.sleep(0.2)
        check('“Keep mine” keeps them', [await p.js("KA.song().src.id"), await p.js("KA.song().lines[0].text")], [12, 'Up at seven'])
        await p.click_on('#ka-otherwords')
        await p.until("document.querySelectorAll('#ka-wlist .ka-song-go').length === 3", 3)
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
              [st['shift'], st['focus'], st['state'], await p.text('#ka-shiftval'), await p.js("KA.rowsNow().slice(0, 3).map(r => r.t0)"), await p.js("KA.song().shift"), (await p.focus_line())['text']],
              [60, 0, 'now', 'Words +60.0 s', [65, 68, 71], 60, LINES[0]])
        check('the line under the controls says what was done, with a way back', [await p.text('#ka-wordsby-text'), await p.shown('#ka-undo'), await p.text('#ka-undo'), await p.shown('#ka-otherwords'), await p.reachable('#ka-undo')],
              ['The words now start at 1:05.', True, 'Undo', False, True])
        await p.shot('sync-after')
        await p.click_on('#ka-undo')
        check('Undo puts the words back where they were', [(await p.state())['shift'], await p.text('#ka-shiftval'), await p.shown('#ka-undo'), await p.text('#ka-wordsby-text'), await p.shown('#ka-otherwords')],
              [0, 'Words ±0.0 s', False, whose + '. ' + note, True])
        await p.js("(__yt.players[0].t = 70, __yt.players[0].playVideo(), 1)")
        await p.until("KA.inspect().play === 'playing'", 2)
        await p.click_on('#ka-syncbtn')
        st = await p.state()
        check('while the video plays it takes the moment of the press', [65 <= st['shift'] <= 65.9, st['focus'], st['state'], await p.shown('#ka-undo')], [True, 0, 'now', True])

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
        p = await br.page(name='sync late', pre="\n__yt.late = 1200;" + ids)
        await sing(p, INTRO)
        changed = await p.until("KA.song().src.id === 22", 5)
        await p.until("__ids[__ids.length - 1] === 22", 1)
        check('a video that tells its length late: the words are the first recording’s until it does, and then the page takes those of the video’s length by itself',
              [changed, await p.js('__ids'), await p.js(took), (await p.state())['shift'], await p.text('#ka-wordsby-text'), (await p.state())['words']], [True, [None, 21, 22], [22, 120, False, 65], 0, whose, 'ok'])
        await br.close(p)

        p = await br.page(name='sync late, asking', pre="\n__yt.late = 700; __net.slow = 700;" + ids)
        await sing(p, INTRO)
        await p.until("KA.inspect().dur > 0 && __ids.length > 1", 3)
        await asyncio.sleep(0.4)
        check('a length that comes while the database is being asked is the one its answers are ranked by', [await p.js('__ids'), await p.js(took)], [[None, 22], [22, 120, False, 65]])
        await br.close(p)

        p = await br.page(name='sync late, moved', pre="\n__yt.late = 2200;" + ids)
        await sing(p, INTRO)
        await p.until("KA.inspect().play === 'playing'", 3)
        await p.click_on('#ka-later')
        early = (await p.state())['dur']
        await p.until("KA.inspect().dur > 0", 5)
        await asyncio.sleep(0.5)
        check('words that somebody has moved meanwhile are left as they are, with a word about their times, which a step does not mend',
              [early, await p.js('__ids'), await p.js(took), (await p.state())['shift'], await p.text('#ka-wordsby-text')], [0, [None, 21], [21, 60, False, 5], 0.1, whose + '. ' + note])
        await br.close(p)

        p = await br.page(name='sync late, chosen', pre="\n__yt.late = 2600;" + ids)
        await sing(p, INTRO)
        await p.click_on('#ka-otherwords')
        await p.until("document.getElementById('ka-pick').open", 2)
        await p.js("[...document.querySelectorAll('#ka-wlist .ka-song-go')].find(b => b.textContent.includes('Second')).click()")
        early = [(await p.state())['dur'], await p.js("KA.song().src.chosen")]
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
              await p.js("document.activeElement.closest('.ka-row').dataset.i")], [[5, 11, 12.5, 14], LINES[1], ['0:05.00', '0:11.00', '0:12.50', '0:14.00'], '2'])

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
              [True, 0, ['seek', 0], 'The song plays. Press Space, or the button, the moment each line begins. Esc ends.', 'NowOne', 'Done timing', 'ka-tapnow', ['0'], False])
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
        check('“Save…” offers the song and the words, in a menu by the button and off the player', [await p.until("document.getElementById('ka-savemenu').matches(':popover-open')", 2), await p.js("[...document.querySelectorAll('#ka-savemenu button b')].map(b => b.textContent)"),
              await p.js("(m => m[0] >= m[1] - 1)([document.getElementById('ka-savemenu').getBoundingClientRect().top, document.getElementById('ka-savebtn').getBoundingClientRect().bottom])"), await p.js(ON_PLAYER)], [True, ['The song', 'The words'], True, []])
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
              await p.js("__yt.log.find(l => l[0] === 'load')"), (await p.state())['v'], (await p.state())['useAlt']], [True, False, ['load', KARA, 'visible', 12], LARKS, True])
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
              [['Pick a song', 'The words', 'Sing something else', 'Without the singer', 'The video', 'Keys'], [True, True, True]])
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
        d = await br.page(name='rules waiting', url=None, pre="\n__yt.slow = 700;")
        await d.go(URL + '#v=' + LARKS)
        await d.click_on('#ka-helpbtn')
        await d.until("document.getElementById('ka-help').open", 2)
        await asyncio.sleep(1.2)
        check('a song named in the address, and Help opened before the player was ready: the video is not handed over under the dialog',
              [await d.js("__yt.made"), await d.js("__yt.log.filter(l => l[0] === 'cue' || l[0] === 'load')"), await d.js(PLAYER_SEEN), await d.js("document.getElementById('ka-help').open")], [1, [], False, True])
        await d.click_on('#ka-help [data-close]')
        check('it is handed over when the dialog is gone, in sight, and waits for a press', [await d.until("__yt.log.some(l => l[0] === 'cue')", 2), await d.js("__yt.log.find(l => l[0] === 'cue')"), await d.js(PLAYER_SEEN),
              await d.until("KA.inspect().play === 'idle'", 2)], [True, ['cue', LARKS, 'visible', 0], True, True])
        await d.click_on('#ka-playbtn')
        check('and plays at one', await d.until("KA.inspect().play === 'playing'", 3))
        check('no box of the browser’s own was shown', await p.js("__boxes"), 0)
        for name in ('karaoke.js', 'karaoke-model.js'):
            src = open(os.path.join(ROOT, 'karaoke', 'js', name), encoding='utf-8').read()
            check(f'{name} calls no box of the browser’s own', re.findall(r'\b(?:window\.)?(?:confirm|alert|prompt)\s*\(', src), [])
        terms = re.sub(r'\s+', ' ', open(os.path.join(ROOT, 'terms.html'), encoding='utf-8').read())
        privacy = re.sub(r'\s+', ' ', open(os.path.join(ROOT, 'privacy.html'), encoding='utf-8').read())
        youtube = re.search(r'<li><strong>YouTube\.</strong>(.*?)</li>', terms)
        check('the site’s terms name Karaoke where they say that YouTube’s Terms of Service apply', [bool(youtube) and 'href="karaoke.html"' in youtube.group(1), bool(youtube) and 'https://www.youtube.com/t/terms' in youtube.group(1)], [True, True])
        check('its privacy page says of Karaoke that it plays in YouTube’s player (YouTube API Services, Google’s privacy policy), where the words and the search are asked for, and what the browser keeps',
              [all(x in privacy for x in ('href="karaoke.html"', 'YouTube API Services', 'https://policies.google.com/privacy', 'LRCLIB', 'Wikidata')), bool(re.search(r'songs you have sung in <a href="karaoke.html">Karaoke</a>', privacy))], [True, True])
        html = open(os.path.join(ROOT, 'karaoke.html'), encoding='utf-8').read()
        check('the page’s own attributes are not the site’s superseded ones', re.findall(r'data-action\b', html + open(os.path.join(ROOT, 'karaoke', 'js', 'karaoke.js'), encoding='utf-8').read()), [])
    finally:
        await br.end()


# ── layouts ─────────────────────────────────────────────────────────────────
WIDE = "document.documentElement.scrollWidth > innerWidth + 1 || [...document.querySelectorAll('.ka-start, .ka-stage, .ka-bar, .ka-ctl, .ka-edit')].some(e => e.getClientRects().length && e.scrollWidth > e.clientWidth + 1)"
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
                  await p.reachable('#ka-minelist li:last-child .ka-song-rm'), await p.reachable('#ka-openfile'), await p.reachable('#ka-helpbtn'), await p.reachable('#ka-langbtn')], [True] * 8)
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
            ctl = ['#ka-playbtn', '#ka-againbtn', '#ka-seek', '#ka-vol', '#ka-voice-on', '#ka-voice-off', '#ka-sooner', '#ka-later', '#ka-syncbtn', '#ka-sizebtn', '#ka-editbtn', '#ka-otherwords', '#ka-songsbtn']
            check(f'{what}: every control can be pressed', [x for x in [(c, await p.reachable(c)) for c in ctl] if x[1] is not True], [])
            if touch:
                check(f'{what}: the buttons one presses while singing are a finger wide', await p.js("['ka-playbtn', 'ka-againbtn', 'ka-voice-on', 'ka-voice-off', 'ka-sooner', 'ka-later', 'ka-sizebtn', 'ka-editbtn'].map(id => document.getElementById(id).getBoundingClientRect()).filter(r => r.height < 36 || r.width < 36).length"), 0)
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
              'Videorna spelas i YouTubes egen spelare: YouTubes användarvillkor och Googles integritetspolicy gäller för den. Texterna hämtas från LRCLIB, och sökningen frågar Wikidata.')
        await p.click_on(f'#ka-minelist .ka-song-go[data-v="{LARKS}"]')
        await paused(p, 6)
        check('the stage in Swedish', [await p.text('#ka-voice-on'), await p.text('#ka-voice-off'), await p.text('#ka-sizebtn'), await p.text('#ka-editbtn'), await p.text('#ka-shiftval'), await p.text('#ka-wordsby-text'), await p.text('#ka-songsbtn'),
              await p.js("document.getElementById('ka-playbtn').getAttribute('aria-label')"), await p.js("document.getElementById('ka-seek').getAttribute('aria-label')")],
              ['Med sångaren', 'Utan', 'Större text', 'Ändra texten', 'Text ±0,0 s', 'Text: Morning Train · The Larks, från LRCLIB', 'En annan låt', 'Spela', 'Var i låten'])
        check('the player is asked to speak it too', await p.js("__yt.players[0].opts.playerVars.hl"), 'sv')
        await p.click_on('#ka-later')
        check('a number with a comma, as Swedes write it', await p.text('#ka-shiftval'), 'Text +0,1 s')
        await p.click_on('#ka-editbtn')
        check('the editor in Swedish', [await p.text('#ka-edit-h'), await p.text('#ka-tapbtn'), await p.text('#ka-pastebtn'), await p.js("document.querySelector('#ka-rows .ka-row-now').getAttribute('aria-label')")], ['Texten', 'Tidsätt raderna', 'Ny text…', 'Rad 1 börjar nu'])
        await p.shot('language-sv')
        await p.click_on('#ka-langbtn')
        check('the other language at a press, on everything in sight, and kept', [(await p.state())['lang'], await p.js("document.documentElement.lang"), await p.text('#ka-voice-on'), await p.text('#ka-edit-h'), await p.text('#ka-shiftval'), await p.text('#ka-langbtn'),
              await p.js("document.querySelector('#ka-rows .ka-row-now').getAttribute('aria-label')"), await p.js("JSON.parse(localStorage.getItem('karaoke.v2')).lang"), (await p.state())['v']],
              ['en', 'en', 'With the singer', 'The words', 'Words +0.1 s', 'Svenska', 'Line 1 begins now', 'en', LARKS])
        keys = await p.js("(w => [Object.keys(w.en).filter(k => !(k in w.sv)), Object.keys(w.sv).filter(k => !(k in w.en)), Object.keys(w.en).filter(k => !String(w.en[k]).trim() || !String(w.sv[k]).trim())])(KA.words)")
        check('the two languages have the same texts, none empty', keys, [[], [], []])
        check('every text the page’s markup asks for is there', await p.js("[...document.querySelectorAll('[data-t], [data-t-label], [data-t-ph], [data-t-title]')].flatMap(e => [e.dataset.t, e.dataset.tLabel, e.dataset.tPh, e.dataset.tTitle]).filter(k => k && !(k in KA.words.en))"), [])
        same = await p.js("Object.keys(KA.words.en).filter(k => typeof KA.words.en[k] === 'string' && KA.words.en[k] === KA.words.sv[k])")
        check('and only names and the like are the same in both', sorted(same), ['bravo', 'title'])
        check('the help is as long in both', await p.js("[KA.words.en.helpBody.map(s => s[1].length), KA.words.sv.helpBody.map(s => s[1].length)]"), [[2, 4, 3, 2, 2, 1]] * 2)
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
              [[{'t': 0, 'text': ''}, {'t': 19, 'text': 'First line / and a second'}, {'t': 22, 'text': 'Next'}, {'t': 30, 'text': ''}], 0.5, 2, 0, 'Your own words'])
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
        many = [a_song(v) for v in (f'v{i:010d}' for i in range(120))]
        r = await br.page(name='store many', store={'songs': many})
        check('eighty songs are kept, the last sung first', [len((await r.state())['songs']), (await r.state())['songs'][0]], [80, 'v0000000000'])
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


SECTIONS = {'start': start, 'sing': sing_section, 'words': words, 'sync': sync, 'edit': edit, 'alt': alt, 'rules': rules, 'layouts': layouts, 'language': language, 'look': look, 'store': store, 'screen': screen}


async def main():
    names = sys.argv[1:] or list(SECTIONS)
    for n in names:
        if n not in SECTIONS:
            sys.exit(f'no section {n}: {", ".join(SECTIONS)}')
    for n in names:
        print(f'\n── {n} ──')
        try:
            await SECTIONS[n]()
        except Exception:
            traceback.print_exc()
            check(f'{n}: ran to its end', False)
    for page, keys in missed:
        check(f'{page}: every text asked for exists', keys, [])
    print(f'\n{checks - len(failures)} of {checks} checks passed')
    if failures:
        print('failed:\n  ' + '\n  '.join(failures))
    sys.exit(1 if failures else 0)


if __name__ == '__main__':
    asyncio.run(main())
