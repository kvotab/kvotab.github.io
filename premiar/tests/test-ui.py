#!/usr/bin/env python3
"""premiar.html in a real browser: a big screen and phones, over real WebRTC.

The big screen is a tab of 1440 x 900; each phone is a tab of a phone's size
in a browser context of its own (storage of its own, as another device would
have). No trailer is fetched from anywhere: the films are sixty made up for
the test, each with the same small clip, premiar/tests/clip.mp4 (twenty
seconds of a test pattern made by ffmpeg), served by the test's own server.

The sections, each run by its name, and all of them one after another when
none is named (README.md, beside this file, says what each of them checks):

lobby     the waiting room: the code, players at the screen, how the game is
          played, the settings, the help; what a link to the page is shown with
local     a game at the screen with the mouse and the keys
phones    a game with two phones, one let in by the camera (a canvas standing
          in for a webcam) and one by its link, pasted
trailers  trailers that do not play
language  the two languages
layouts   the screens at the sizes of phones, tablets, laptops and TVs, with
          ten players: three parts at once, each of which can be named
          (layouts_ten, layouts_small, layouts_phone)
music     a game of music videos, with a stand-in for YouTube's player
look      the page's dress, a cinema for films and a stage for music, of
          which nothing may share any room with YouTube's player
room      a room at a relay: phones in by its code, connections cut and found
          again, the Wi-Fi as the other way, the relay out of reach and back
ways      everyone with the film at once, and everyone together with one line
crowd     those two with ten players, and a very long line, on big screens of
          many sizes
kept      a game that is there still when the page is loaded again
timed     the time to place a film
struck    a film that does not count, and the list of those taken out
own       a list of one's own
sound     how loud it is, the keys, and a screen that does not go off
late      players who come while a game is under way
ending    the end: what was shown, and the game as a text to copy
pocket    what a phone can do besides its turn: the rules, what a ticket
          buys, the trailer once more, the faces, an end of its own
ahead     the next trailer fetched while one plays; one that stops on its
          way, no internet, a browser with room for one video at a time
pause     the game held, and what the first phone in does as the big
          screen's remote control
people    who is in, during a game: taken out, gone, back, at the screen
contact   the relay gone and one phone gone: what waits, what is said, for how
          long; the phone's buzz; places pointed at by more than two
unpressed a big screen that nobody has pressed, which plays no sound
alone     a game alone, about how long one takes, who has won this evening
keeping   what is kept on the device and how it is cleared, Help's contents
faults    files that do not come, a browser too old, a fault in the page
older     a browser from before 2023, as a television's own can be

Nothing is given a length of time to happen in. What should come is waited
for, up to four times as long as it may take on a quiet computer (PM_PATIENCE
for another number of times), and goes on as soon as it has come. So sections
can be run side by side, each in a process of its own with the one browser:
four or five at a time where the computer has other work to do.

Every page is told which relay the site has before its scripts run
(window.__kvotRelay), and in most sections that is none. Those with a room
(room, kept, pause, people, contact, unpressed, alone, faults, older) start
the tests' own relay, cyklar/tests/relay-local.mjs, on a free port
(PM_RELAY_PORT for a certain one), and need node.

Start a server on the repository root and headless Chrome, by default on
ports 8873 and 9373 (PM_HTTP_PORT and PM_CDP_PORT for others). Check the
ports first with lsof -nP -iTCP:<port> -sTCP:LISTEN, other sessions use
ports too. Start Chrome with --mute-audio (the clip has a tone), and without
the throttling of tabs in the background: the big screen's clock must run
while a phone's tab is in front.

    python3 resources/tests/serve.py 8873
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" \\
      --headless=new --remote-debugging-port=9373 --no-first-run \\
      --user-data-dir=/tmp/pmtest --disable-gpu --mute-audio \\
      --disable-background-timer-throttling --disable-renderer-backgrounding \\
      --disable-backgrounding-occluded-windows about:blank

    python3 premiar/tests/test-ui.py [section ...]

With PM_SHOTS=<folder> it saves screenshots. Exit status is 0 when every
check passes.
"""
import asyncio
import base64
import json
import os
import re
import socket
import subprocess
import sys
import time
import traceback
import urllib.request

import websockets

HTTP = int(os.environ.get('PM_HTTP_PORT', '8873'))
CDP = int(os.environ.get('PM_CDP_PORT', '9373'))
ORIGIN = f'http://127.0.0.1:{HTTP}'
URL = f'{ORIGIN}/premiar.html'
CLIP = f'{ORIGIN}/premiar/tests/clip.mp4'
SHOTS = os.environ.get('PM_SHOTS')
# How many times longer than on a quiet computer a thing may take. (Waiting ends as soon as it has come: more of it only makes a failure slower.)
PATIENCE = float(os.environ.get('PM_PATIENCE', '4'))
WIRE = dict(max_size=2 ** 26, open_timeout=20 * PATIENCE, ping_interval=None)   # (the connections to Chrome's debugging port)
# A test presses sooner than a hand does: every press counts, however soon it comes. (Section slips has the page's own rule.)
EVERY_PRESS = "addEventListener('DOMContentLoaded', () => { if (typeof PM === 'object') PM.test.slipMs = 0; });"

failures = []
checks = 0
missed = []   # texts a page asked for that do not exist: (page, keys), gathered when a section's browser ends


def check(label, got, want=True):
    global checks
    checks += 1
    ok = got == want
    print(f'{"ok  " if ok else "FAIL"}  {label}' + ('' if ok else f': {got!r} (expected {want!r})'))
    if not ok:
        failures.append(label)


def films(n=60, clip=CLIP, first=1950):
    """Films made up for the test: one a year, each with the test's clip."""
    return [{'id': f't{i}', 'y': first + i, 't': f'Film {first + i}', 'sv': f'Filmen {first + i}', 'd': 20, 'h': False, 'k': 50, 'u': clip}
            for i in range(n)]


# A camera: a canvas that shows whatever code the test puts before it, its
# frames as a camera's stream.
CAMERA = r"""
(() => {
  const c = document.createElement('canvas');
  c.width = 640; c.height = 480;
  const ctx = c.getContext('2d');
  let text = null;
  let n = 0;
  function frame() {
    ctx.fillStyle = '#6b6f75';
    ctx.fillRect(0, 0, 640, 480);
    // CY_QR is a const of the page's scripts: no property of window
    if (text && typeof CY_QR !== 'undefined') {
      const qr = CY_QR.encode(text, { level: 'L' });
      const scale = Math.max(2, Math.floor(420 / (qr.size + 8)));
      const w = (qr.size + 8) * scale;
      CY_QR.draw(ctx, qr, { x: Math.round((640 - w) / 2), y: Math.round((480 - w) / 2), scale, border: 4 });
    }
    // a corner pixel that changes, so that the stream has new frames
    ctx.fillStyle = (n++ % 2) ? '#6b6f75' : '#6c6f75';
    ctx.fillRect(0, 0, 1, 1);
  }
  setInterval(frame, 100);
  window.__cam = { show: (t) => { text = t; frame(); return true; }, calls: 0 };
  let md = navigator.mediaDevices;
  if (!md) {
    md = {};
    try { Object.defineProperty(navigator, 'mediaDevices', { value: md, configurable: true }); } catch (e) { return; }
  }
  md.getUserMedia = async (constraints) => {
    window.__cam.calls++;
    if (window.__camRefuse) { const e = new Error('no'); e.name = 'NotAllowedError'; throw e; }
    if (window.__camNone) { const e = new Error('none'); e.name = 'NotFoundError'; throw e; }
    frame();
    return c.captureStream(15);
  };
  // The browser's own boxes (confirm, alert, prompt) stop a page until they are answered, and in a full screen may
  // never be shown: the page is to ask nothing by them. Counted here, should it.
  window.__boxes = 0;
  window.confirm = () => { window.__boxes++; return true; };
  window.alert = () => { window.__boxes++; };
  window.prompt = () => { window.__boxes++; return null; };
  if (!navigator.permissions || !navigator.permissions.query) return;
  const q = navigator.permissions.query.bind(navigator.permissions);
  navigator.permissions.query = (d) => (d && d.name === 'camera'
    ? Promise.resolve({ state: window.__camGranted ? 'granted' : 'prompt' })
    : q(d));
})();
"""


class Page:
    def __init__(self, ws, tid, ctx=None):
        self.ws = ws
        self.tid = tid
        self.ctx = ctx
        self.n = 0
        self.pending = {}
        self.errors = []
        self.name = ''
        self.on = {}   # what is to be done when the browser tells of something: its name -> an async function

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
                elif m in self.on:
                    asyncio.ensure_future(self.on[m](r['params']))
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
        return await self.js('PM.inspect()')

    async def until(self, expr, timeout=8.0):
        """Wait until a JavaScript expression is true; give back whether it came true."""
        end = time.monotonic() + timeout * PATIENCE
        while time.monotonic() < end:
            try:
                if await self.js(expr):
                    return True
            except RuntimeError:
                pass
            await asyncio.sleep(0.05)
        return False

    async def device(self, w, h, touch=False, dpr=3, landscape=False):
        self.touch = touch
        p = {'width': w, 'height': h, 'deviceScaleFactor': dpr, 'mobile': touch,
             'screenOrientation': {'type': 'landscapePrimary' if landscape else 'portraitPrimary', 'angle': 90 if landscape else 0}}
        await self.call('Emulation.setDeviceMetricsOverride', p)
        await self.call('Emulation.setTouchEmulationEnabled', {'enabled': touch, 'maxTouchPoints': 5 if touch else 1})

    async def go(self, url):
        await self.call('Page.navigate', {'url': url})
        await asyncio.sleep(0.2)
        await self.until("document.readyState === 'complete' && typeof PM === 'object'", 15)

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
        (after scrolling to it, where a person can scroll) and not under anything else."""
        return await self.js(f"""(e => {{
          if (!e) return 'missing';
          const up = [];
          for (let p = e.parentElement; p; p = p.parentElement) up.push([p, p.scrollLeft, p.scrollTop]);
          e.scrollIntoView({{ block: 'nearest', inline: 'nearest' }});
          for (const [p, x, y] of up) {{
            const s = getComputedStyle(p);
            if ((p.scrollTop !== y && s.overflowY === 'hidden') || (p.scrollLeft !== x && s.overflowX === 'hidden')) return 'by scrolling what no one can scroll: ' + p.tagName + '#' + p.id;
          }}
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

    async def tap_on(self, selector):
        r = await self.rect(selector)
        if r is None:
            raise RuntimeError(f'{self.name}: nothing to tap: {selector}')
        x, y = r[0] + r[2] / 2, r[1] + r[3] / 2
        await self.call('Input.dispatchTouchEvent', {'type': 'touchStart', 'touchPoints': [{'x': x, 'y': y, 'id': 1}]})
        await self.call('Input.dispatchTouchEvent', {'type': 'touchEnd', 'touchPoints': []})
        await asyncio.sleep(0.05)

    async def twice(self, selector):
        """Two presses at one place, 0.12 s apart by what the page is told of the time (however slow the computer is)."""
        r = await self.rect(selector)
        if r is None:
            raise RuntimeError(f'{self.name}: nothing to press: {selector}')
        x, y, t = r[0] + r[2] / 2, r[1] + r[3] / 2, time.time()
        for n, at in ((1, t), (2, t + 0.12)):
            if self.touch:
                await self.call('Input.dispatchTouchEvent', {'type': 'touchStart', 'touchPoints': [{'x': x, 'y': y, 'id': 1}], 'timestamp': at})
                await self.call('Input.dispatchTouchEvent', {'type': 'touchEnd', 'touchPoints': [], 'timestamp': at + 0.04})
            else:
                for kind in ('mousePressed', 'mouseReleased'):
                    await self.call('Input.dispatchMouseEvent', {'type': kind, 'x': x, 'y': y, 'button': 'left', 'clickCount': n, 'timestamp': at + 0.04 * (kind == 'mouseReleased')})
        await asyncio.sleep(0.05)

    async def key(self, key, code=None, vk=0, text=None):
        p = {'key': key, 'code': code or key, 'windowsVirtualKeyCode': vk, 'nativeVirtualKeyCode': vk}
        down = dict(p, type='keyDown')
        if text is not None:
            down['text'] = text
        await self.call('Input.dispatchKeyEvent', down)
        await self.call('Input.dispatchKeyEvent', dict(p, type='keyUp'))
        await asyncio.sleep(0.05)

    async def choose(self, selector, value):
        """A choice made in a list (a <select>), as a person's choice tells the page of it."""
        got = await self.js(f"((e, v) => {{ if (!e || e.disabled) return null; e.focus(); e.value = v; e.dispatchEvent(new Event('input', {{ bubbles: true }})); "
                            f"e.dispatchEvent(new Event('change', {{ bubbles: true }})); return e.value; }})(document.querySelector({json.dumps(selector)}), {json.dumps(value)})")
        if got != value:
            raise RuntimeError(f'{self.name}: {selector} has no {value} to choose: {got}')

    async def type_into(self, selector, text):
        await self.js(f"(e => (e.focus(), e.select && e.select(), 1))(document.querySelector({json.dumps(selector)}))")
        await self.call('Input.insertText', {'text': text})

    async def text(self, selector):
        return await self.js(f"(e => e ? e.textContent.trim() : null)(document.querySelector({json.dumps(selector)}))")

    async def shown(self, selector):
        """Whether the element is there and takes up room on the page."""
        return await self.js(f"(e => !!e && e.getClientRects().length > 0)(document.querySelector({json.dumps(selector)}))")


class Browser:
    def __init__(self, relay=''):
        self.b = None
        self.pages = []
        self.relay = relay   # the relay its pages are told that the site has ('': none; None: they are told nothing)

    async def start(self):
        info = json.loads(urllib.request.urlopen(f'http://127.0.0.1:{CDP}/json/version').read())
        ws = await websockets.connect(info['webSocketDebuggerUrl'], **WIRE)
        self.b = Page(ws, 'browser')
        asyncio.ensure_future(self.b.pump())
        return self

    async def page(self, w, h, name):
        """A tab in a browser context of its own: a device of its own."""
        ctx = await self.b.call('Target.createBrowserContext', {'disposeOnDetach': True})
        tgt = await self.b.call('Target.createTarget', {'url': 'about:blank', 'browserContextId': ctx['browserContextId'],
                                                         'newWindow': True, 'width': w, 'height': h})
        return await self.attach(tgt, ctx['browserContextId'], name)

    async def again(self, old, name):
        """Another tab in the same context as old: the same device, its storage kept."""
        tgt = await self.b.call('Target.createTarget', {'url': 'about:blank', 'browserContextId': old.ctx, 'newWindow': True})
        return await self.attach(tgt, old.ctx, name)

    async def attach(self, tgt, ctx, name):
        ws = await websockets.connect(f"ws://127.0.0.1:{CDP}/devtools/page/{tgt['targetId']}", **WIRE)
        p = Page(ws, tgt['targetId'], ctx)
        p.name = name
        asyncio.ensure_future(p.pump())
        await p.call('Runtime.enable')
        await p.call('Page.enable')
        # which relay the site has, said before the page's own scripts run
        if self.relay is not None:
            await p.call('Page.addScriptToEvaluateOnNewDocument', {'source': f'window.__kvotRelay = {json.dumps(self.relay)};'})
        await p.call('Page.addScriptToEvaluateOnNewDocument', {'source': EVERY_PRESS})
        self.pages.append(p)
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
                m = await asyncio.wait_for(p.js("typeof PM === 'object' && PM.test && PM.test.missed.length ? PM.test.missed : null"), 5)
                if m:
                    missed.append((p.name, m))
            except Exception:
                pass   # a page that is gone, or is no page of the game
            await self.close(p)
        for c in ctxs:
            try:
                await self.b.call('Target.disposeBrowserContext', {'browserContextId': c})
            except Exception:
                pass
        await self.b.ws.close()


async def big_screen(br, lang='en', settings=None, cards=None, w=1440, h=900, granted=False, pre='', rtc=True, before=None):
    """The big screen, with the test's films in place of the deck's. (rtc=False: a browser with no WebRTC, which makes no offer.
    before: what is to be done with the tab before the page is opened in it.)"""
    tv = await br.page(w, h, 'tv')
    await tv.device(w, h, touch=False, dpr=1)
    store = {'lang': lang}
    if settings:
        store['settings'] = settings
    src = CAMERA + f"\nwindow.__camGranted = {str(granted).lower()};"
    src += f"\ntry {{ if (!localStorage.getItem('premiar.v1')) localStorage.setItem('premiar.v1', {json.dumps(json.dumps(store))}); }} catch (e) {{}}" + pre
    await tv.call('Page.addScriptToEvaluateOnNewDocument', {'source': src})
    if before:
        await before(tv)
    await tv.go(URL)
    await tv.js(f"(PM.test.cards = {json.dumps(films() if cards is None else cards)}, PM.test.noAsk = true, 1)")
    if rtc:
        await tv.until("PM.inspect().offer", 10)
    if br.relay:
        await tv.until("PM.inspect().room", 10)
    return tv


async def add_local(tv, name):
    await tv.type_into('#pm-addplayer', name)
    await tv.key('Enter', vk=13, text='\r')
    return await tv.until(f"PM.inspect().players.some(p => p.name === {json.dumps(name)})", 3)


async def phone(br, name, w=390, h=664, touch=True, camera=False, again_of=None):
    ph = await (br.again(again_of, name) if again_of else br.page(w, h, name))
    await ph.device(w, h, touch=touch, dpr=3)
    if camera:
        await ph.call('Page.addScriptToEvaluateOnNewDocument', {'source': CAMERA})
    return ph


async def named(ph, name):
    """The player says who they are, and is in (the waiting room, or the game)."""
    await ph.until("['profile', 'wait', 'play'].includes(PM.inspect().screen)", 6)
    if await ph.js("PM.inspect().screen") == 'profile':
        await ph.type_into('#pm-ph-nameinput', name)
        await ph.tap_on('#pm-ph-ready')
    return await ph.until("['wait', 'play'].includes(PM.inspect().screen)", 5)


async def join(br, tv, name, by='camera', again_of=None, ready=True, w=390, h=664):
    """A phone joins: opens the address in the big screen's code, and its own
    code is shown to the big screen's camera, or its link is pasted there."""
    offer = await tv.js("PM.inspect().offer")
    ph = await phone(br, name, w=w, h=h, again_of=again_of)
    await ph.go(URL + '#j=' + offer)
    if not await ph.until("PM.inspect().answer", 15):
        raise RuntimeError(f'{name}: no code to show')
    if by == 'camera':
        answer = await ph.js("PM.inspect().answer")
        await tv.js(f"__cam.show({json.dumps(answer)})")
    else:
        link = await ph.js("PM.inspect().link")
        await tv.js(f"PM.test.paste({json.dumps(link)})")
    if not await ph.until("PM.inspect().connected && PM.inspect().v", 20):
        raise RuntimeError(f'{name}: no contact; the phone: {await ph.js("PM.inspect().screen")}, the game: {await tv.js("PM.inspect().camNote")}')
    await tv.js("__cam.show(null)")
    await tv.until(f"PM.inspect().offer !== {json.dumps(offer)}", 10)   # the next phone needs the next code
    if ready:
        await named(ph, name)
    return ph


async def turn(tv, pid=None):
    """The turn as the test needs it: who (the player on turn, or pid), the film's year, the years of the line it goes into, the place that is right and one that is wrong."""
    s = await tv.state()
    who = next(p for p in s['players'] if p['id'] == (pid or s['cur']['who']))
    years = [c['y'] for c in (s['team'] or who)['line']]
    y = s['cur']['card']['y']
    right = sum(1 for x in years if x <= y)
    wrong = next(i for i in range(len(years) + 1) if not ((i == 0 or years[i - 1] <= y) and (i == len(years) or years[i] >= y)))
    return {'s': s, 'who': who, 'y': y, 'years': years, 'right': right, 'wrong': wrong}


async def playing(tv, timeout=10):
    return await tv.until("PM.inspect().video.state === 'playing'", timeout)


# Ten minutes on the clock that runs: on a slow machine its time would be out before all of this has been looked at.
ENOUGH = "(PM.test.tv().clock.left = 600000, 1)"

# The clip played to where the page stops it: fast until it is near, and over the place at its own speed, which it then keeps. (The
# test's server does not serve parts of a file, so it cannot be wound on. Fast all the way, at eight times its speed, a fifth of a
# second's delay on a slow machine is a second and a half of the clip.)
TO_LIMIT = """(() => {
  const v = document.getElementById('pm-video'), near = PM.inspect().video.limit - 3;
  clearInterval(window.__near);
  v.playbackRate = 4;
  window.__near = setInterval(() => { if (v.currentTime >= near) { v.playbackRate = 1; clearInterval(window.__near); } }, 20);
  return 1; })()"""


async def place_here(tv, slot, year=None):
    """A film placed at the big screen with the mouse."""
    await tv.click_on(f'#pm-line .pm-slot[data-slot="{slot}"]')
    if year is not None:
        await tv.type_into('#pm-year', str(year))
    await tv.click_on('#pm-lock')


async def everyone_sees(pages, expr, timeout=6):
    r = await asyncio.gather(*[p.until(expr, timeout) for p in pages])
    return all(r)


# What the settings have, of those in sight: the name of each and its value.
SET = """Object.fromEntries([...document.querySelectorAll('#pm-settings input:checked, #pm-settings select')].filter((e) => e.parentNode.getClientRects().length)
  .map((e) => [e.name || e.id, e.value]))"""


# ── The waiting room ──────────────────────────────────────────────────────

async def lobby():
    br = await Browser().start()
    try:
        tv = await big_screen(br)
        s = await tv.state()
        check('the big screen waits', [s['role'], s['phase'], s['players']], ['tv', 'lobby', []])
        check('its code leads to the page with an offer', s['joinUrl'].startswith('https://kvotab.se/premiar.html#j=') and len(s['offer']) > 100)
        check('the code is drawn', await tv.js("!!document.querySelector('#pm-qr svg')"))
        check('no start with no one', await tv.js("document.getElementById('pm-start').disabled"))
        check('and why', [await tv.text('#pm-empty p'), await tv.text('#pm-note')], ['No one is in yet: scan the code, or write a name here.', ''])
        check('the settings are said', await tv.text('#pm-setsum'), 'First to 10 films · 2 tickets each · The best known')
        await tv.shot('lobby-empty')

        check('a player at the screen, by the keyboard', await add_local(tv, 'Anna'))
        check('the field is ready for the next', await tv.js("[document.getElementById('pm-addplayer').value, document.activeElement.id]"), ['', 'pm-addplayer'])
        await add_local(tv, 'Bo')
        await add_local(tv, '   ')
        s = await tv.state()
        check('two players, at the screen', [[p['name'], p['kind']] for p in s['players']], [['Anna', 'local'], ['Bo', 'local']])
        check('listed', await tv.js("[...document.querySelectorAll('#pm-plist .pm-player-name')].map(e => e.textContent)"), ['Anna', 'Bo'])
        check('each with a colour of its own', len({p['color'] for p in s['players']}), 2)
        check('the game can start', await tv.js("document.getElementById('pm-start').disabled"), False)
        await tv.click_on('#pm-plist li:nth-child(2) .pm-x')
        check('a player taken out', [p['name'] for p in (await tv.state())['players']], ['Anna'])
        await add_local(tv, 'Cecilia')

        # what is shown and how it is played, chosen on the card itself
        picks = "[...document.querySelectorAll('#pm-picks input:checked')].map(i => i.value)"
        check('what is shown and how it is played are on the card', [await tv.js("[...document.querySelectorAll('#pm-picks label')].map(l => l.textContent)"), await tv.js(picks)],
              [['Film trailers', 'Music videos', 'In turns', 'All at once', 'Together'], ['films', 'turns']])
        check('with a line on the way chosen', await tv.text('#pm-wayhint'), 'One player at a time; the others may doubt.')
        await tv.click_on('label[for="pm-lobby-way-all"]')
        check('another way holds at once, and its line is there', [(await tv.state())['settings']['way'], await tv.js(picks), await tv.text('#pm-wayhint')],
              ['all', ['films', 'all'], 'Everyone places every film, each in a line of their own.'])
        check('and is kept for the next visit', await tv.js("JSON.parse(localStorage.getItem('premiar.v1')).settings.way"), 'all')
        await tv.click_on('label[for="pm-lobby-way-team"]')
        check('a team has misses in place of a goal, and tickets to share', [await tv.text('#pm-wayhint'), await tv.text('#pm-setsum')],
              ['One line for all of you, until you have missed too often. One player can play it too.', 'Until 3 misses · 2 tickets to share · The best known'])
        await tv.key('ArrowLeft', vk=37)
        check('the arrow keys go along the choices, and the keyboard stays there', [(await tv.state())['settings']['way'], await tv.js("document.activeElement.id")], ['all', 'pm-lobby-way-all'])
        await tv.key('ArrowLeft', vk=37)
        check('back to turns', (await tv.state())['settings']['way'], 'turns')

        # the settings: each holds as it is chosen
        await tv.click_on('#pm-setbtn2')
        check('the settings open', await tv.js("document.getElementById('pm-settings').open"))
        check('with what is set', await tv.js(SET), {'pm-way': 'turns', 'pm-goal': '10', 'pm-tickets': '2', 'pm-place': '0', 'pm-doubt': '12', 'pm-what': 'films', 'pm-pool': 'known',
                                                     'pm-from': '0', 'pm-to': '0', 'pm-own': 'no', 'pm-horror': 'true', 'pm-clip': '60', 'pm-lang': 'en'})
        await tv.shot('settings')
        for name, value in [('pm-goal', '5'), ('pm-tickets', '3'), ('pm-doubt', '20'), ('pm-pool', 'all'), ('pm-from', '1980'), ('pm-horror', 'false'), ('pm-clip', '30'), ('pm-place', '30')]:
            if name == 'pm-from':
                await tv.choose('#pm-from', value)
            else:
                await tv.click_on(f'#pm-settings label[for="{name}-{value}"]')
        want = {'what': 'films', 'way': 'turns', 'goal': 5, 'misses': 3, 'tickets': 3, 'pool': 'all', 'own': 'no', 'from': 1980, 'to': 0, 'horror': False, 'clip': 30, 'placeSec': 30, 'doubtSec': 20}
        check('each is taken as it is chosen', (await tv.state())['settings'], want)
        check('and said in the waiting room behind', await tv.text('#pm-setsum'), 'First to 5 films · 3 tickets each · More films, 1980 on · 30 s to place')
        check('and kept for the next visit', await tv.js("JSON.parse(localStorage.getItem('premiar.v1')).settings"), want)
        await tv.click_on('#pm-settings label[for="pm-place-0"]')
        await tv.click_on('#pm-settings label[for="pm-tickets-0"]')
        check('with no tickets there is nothing to doubt with, and no time for it', [await tv.shown('#pm-set-doubt'), await tv.text('#pm-setsum')], [False, 'First to 5 films · no tickets · More films, 1980 on'])
        await tv.click_on('#pm-settings label[for="pm-tickets-3"]')
        await tv.click_on('#pm-settings label[for="pm-way-team"]')
        check('for a team: misses for the goal, and tickets to share', [await tv.shown('#pm-set-goal'), await tv.shown('#pm-set-misses'), await tv.shown('#pm-set-doubt'), await tv.text('#pm-leg-tickets')],
              [False, True, False, 'Tickets to share'])
        await tv.click_on('#pm-settings label[for="pm-misses-1"]')
        check('said', await tv.text('#pm-setsum'), 'Until the first miss · 3 tickets to share · More films, 1980 on')
        await tv.click_on('#pm-settings label[for="pm-way-turns"]')
        check('back in turns, the goal chosen is still there', await tv.text('#pm-setsum'), 'First to 5 films · 3 tickets each · More films, 1980 on')
        # the years: one that is later than the other moves the other
        await tv.choose('#pm-to', '2009')
        check('from one year to another', await tv.text('#pm-setsum'), 'First to 5 films · 3 tickets each · More films, 1980–2009')
        await tv.choose('#pm-from', '2010')
        check('a first year later than the last: ten years from it', [await tv.js(SET + "['pm-to']"), (await tv.state())['settings']['to']], ['2019', 2019])
        await tv.choose('#pm-to', '1979')
        check('a last year earlier than the first: the ten years up to it', [(await tv.state())['settings']['from'], (await tv.state())['settings']['to']], [1970, 1979])
        await tv.choose('#pm-to', '0')
        await tv.choose('#pm-from', '1980')
        await tv.click_on('#pm-settings [data-close]')

        # with the deck's own films, the settings say how many there are
        await tv.js("(PM.test.cards = null, 1)")
        await tv.click_on('#pm-setbtn')
        n_all = await tv.js("PM_DECK.count({pool: 'all', from: 1980, horror: false})")
        check('the settings say how many films they leave', await tv.text('#pm-set-count'), f'{n_all} films to draw from')
        await tv.choose('#pm-from', '0')
        n_more = await tv.js("PM_DECK.count({pool: 'all', from: 0, horror: false})")
        check('at once when one is changed', await tv.text('#pm-set-count'), f'{n_more} films to draw from')
        # a year to begin or to end with is offered where there are forty films on that side of it
        years = await tv.js("PM_DECK.pool({pool: 'all', from: 0, to: 0, horror: false}).map((c) => c.y)")
        offered = await tv.js("['from', 'to'].map((k) => [...document.querySelectorAll('#pm-' + k + ' option')].map((o) => Number(o.value)))")
        lists = await tv.js("[PM_GAME.FROMS, PM_GAME.TOS]")
        check('the years offered are those with some films to them', offered,
              [[0] + [y for y in lists[0] if y and sum(1 for x in years if x >= y) >= 40], [y for y in lists[1] if y and sum(1 for x in years if x <= y) >= 40] + [0]])
        check('which are not all there are', [len(offered[0]) < len(lists[0]) or len(offered[1]) < len(lists[1])], [True])
        await tv.key('Escape', vk=27)
        check('closed with Escape, and taken', [await tv.js("document.getElementById('pm-settings').open"), (await tv.state())['settings']['from']], [False, 0])
        await tv.js(f"(PM.test.cards = {json.dumps(films())}, 1)")

        # the help
        await tv.click_on('#pm-helpbtn')
        check('the help opens', await tv.js("document.getElementById('pm-help').open"))
        check('with its sections', await tv.js("document.querySelectorAll('#pm-help-body h3').length") >= 4)
        check('and scrolls inside the window', await tv.js("(d => d.getBoundingClientRect().bottom <= innerHeight + 1)(document.getElementById('pm-help'))"))
        await tv.shot('help')
        await tv.click_on('#pm-help [data-close]')

        await tv.shot('lobby')
        await tv.js("(document.activeElement.blur(), 1)")
        await tv.key('Enter', vk=13, text='\r')
        check('Enter starts the game', await tv.until("PM.inspect().phase === 'watch'", 5))
        s = await tv.state()
        check('each player has a film', [len(p['line']) for p in s['players']], [1, 1])
        check('and three tickets', [p['tickets'] for p in s['players']], [3, 3])
        check('the page is all the game', await tv.js("document.documentElement.classList.contains('pm-playing')"))
        await tv.click_on('#pm-setbtn')
        check('during a game the settings can be looked at, and only the language changed', [await tv.shown('#pm-set-note'),
              await tv.js("[...document.querySelectorAll('#pm-settings input:not([disabled]), #pm-settings select:not([disabled])')].map((e) => e.id)"), await tv.js("document.getElementById('pm-ownbtn').disabled")],
              [True, ['pm-lang-en', 'pm-lang-sv'], True])
        await tv.click_on('#pm-settings [data-close]')

        # Safari offers the contacts of whoever owns the device for a field whose id, label or hint says "name" or "namn": not for other people's
        for lang in ('en', 'sv'):
            await tv.js(f"(document.getElementById('pm-lang-{lang}').click(), 1)")
            check(f'no field for the players at the screen asks for a name in so many words ({lang})', await tv.js("""[...document.querySelectorAll('#pm-tv input[type="text"], dialog input[type="text"]')]
              .filter((e) => /name|namn/i.test([e.id, e.placeholder, e.getAttribute('aria-label'), ...[...(e.labels || [])].map((l) => l.textContent)].join(' '))).map((e) => e.id)"""), [])

        # what a link to the game is shown with
        for where in ('premiar.html', 'premiar/index.html'):
            html = urllib.request.urlopen(f'{ORIGIN}/{where}').read().decode()
            tags = dict(re.findall(r'<meta (?:property|name)="((?:og|twitter):[\w:]+)" content="([^"]*)">', html))
            size = await tv.js("new Promise((ok) => { const i = new Image(); i.onload = () => ok([i.naturalWidth, i.naturalHeight]); i.onerror = () => ok(null); i.src = %s; })"
                               % json.dumps(tags.get('og:image', '').replace('https://kvotab.se', ORIGIN)))
            check(f'{where} has words and a picture for whoever is sent a link to it, and the picture is there, of the size told',
                  [size, [int(tags.get('og:image:' + k, 0)) for k in ('width', 'height')], tags.get('twitter:card'), [k for k in ('og:title', 'og:description', 'og:url', 'og:image:alt') if not tags.get(k)]],
                  [[1200, 630], [1200, 630], 'summary_large_image', []])
        check('no errors', tv.errors, [])
    finally:
        await br.end()


# ── A game at the screen ──────────────────────────────────────────────────

# A browser that will not play sound before the page has been pressed (made up: headless Chrome plays):
# it refuses once, whichever of the page's two videos is asked.
REFUSE_ONCE = """(() => { const P = HTMLMediaElement.prototype, real = P.play; let n = 0;
  P.play = function () { return n++ ? real.call(this) : Promise.reject(new DOMException('not allowed', 'NotAllowedError')); }; return 1; })()"""


async def local():
    br = await Browser().start()
    try:
        tv = await big_screen(br, settings={'goal': 5, 'tickets': 2, 'clip': 30, 'doubtSec': 8})
        await add_local(tv, 'Anna')
        await add_local(tv, 'Bo')
        await tv.js(REFUSE_ONCE)
        await tv.click_on('#pm-start')
        check('the game starts', await tv.until("PM.inspect().phase === 'watch'", 5))
        check('a browser that refuses to play unasked: the page says so', await tv.until("PM.inspect().video.state === 'blocked'", 10))
        check('with a button', [await tv.text('#pm-curtain-text'), await tv.text('#pm-curtain-btn')], ['The browser wants a press before it plays sound.', 'Play'])
        await tv.shot('trailer-blocked')
        await tv.click_on('#pm-curtain-btn')
        check('the trailer plays', await tv.until("['playing', 'held'].includes(PM.inspect().video.state)", 10))
        s = await tv.state()
        check('from where the film says', s['video']['src'], CLIP)
        check('of a 20 second trailer, 12 are shown before the answer', [round(s['video']['duration']), round(s['video']['limit'])], [20, 12])
        t0 = await turn(tv)
        name = t0['who']['name']
        check('whose turn it is, over their line', await tv.text('#pm-turn-head'), f'{name}’s line')
        check('and what to do', await tv.text('#pm-turn-lead'), 'Where does the film belong? Choose a place in the line, then “Place it”.')
        check('the line has its film and a place on each side', await tv.js(
            "[document.querySelectorAll('#pm-line .pm-card-film').length, document.querySelectorAll('#pm-line .pm-slot').length]"), [1, 2])
        check('the film in the line shows its year and title', await tv.js("document.querySelector('#pm-line .pm-card-film').textContent"),
              f"{t0['years'][0]}Film {t0['years'][0]}")
        check('nothing on the page says the film on show', await tv.js(
            f"document.getElementById('pm-tv').innerText.includes('Film {t0['y']}') || document.getElementById('pm-tv').innerText.includes('{t0['y']}')"), False)
        check('nothing placed yet', await tv.js("document.getElementById('pm-lock').disabled"))
        check('the scores', await tv.js("[...document.querySelectorAll('#pm-score .pm-score-row')].map(r => r.textContent)"),
              [next(p['name'] for p in s['players'] if p['id'] == i) + '1/52' for i in s['order']])
        check('the one on turn is marked', await tv.js("document.querySelector('#pm-score .is-on .pm-score-name').textContent"), name)
        await tv.shot('game-watch')

        # the trailer: paused and played with the space bar, held before its end
        # (from its start again: on a slow machine it may be close to where it stops by now)
        await tv.js("(document.getElementById('pm-video').currentTime = 1, 1)")
        if (await tv.state())['video']['state'] == 'held':
            await tv.click_on('#pm-curtain-btn')
            await playing(tv)
        await tv.key(' ', code='Space', vk=32, text=' ')
        check('the space bar pauses', await tv.until("PM.inspect().video.state === 'paused' && PM.inspect().video.paused", 3))
        await tv.key(' ', code='Space', vk=32, text=' ')
        check('and plays', await playing(tv, 3))
        await tv.js(TO_LIMIT)
        check('the trailer stops before its end', await tv.until("PM.inspect().video.state === 'held'", 10))
        s = await tv.state()
        check('at the limit', [s['video']['paused'], 12 <= s['video']['time'] < 13.5], [True, True])
        check('and says why', await tv.text('#pm-curtain-text'), 'Where does it belong?')
        await tv.shot('game-held')
        await tv.click_on('#pm-curtain-btn')
        check('it can be watched again, from the start', await tv.until("PM.inspect().video.state === 'playing' && PM.inspect().video.time < 5", 5))
        await tv.js(TO_LIMIT)
        check('and stops at the same place', [await tv.until("PM.inspect().video.state === 'held'", 10), 12 <= (await tv.state())['video']['time'] < 13.5], [True, True])

        # pointing with the mouse and the keys; the year
        await tv.click_on(f'#pm-line .pm-slot[data-slot="{t0["wrong"]}"]')
        check('a place pointed at', (await tv.state())['cur']['slot'], t0['wrong'])
        check('is marked', await tv.js("document.querySelector('#pm-line .is-picked').dataset.slot"), str(t0['wrong']))
        await tv.key('ArrowRight' if t0['right'] > t0['wrong'] else 'ArrowLeft', vk=39 if t0['right'] > t0['wrong'] else 37)
        check('the arrow keys move it', (await tv.state())['cur']['slot'], t0['right'])
        await tv.type_into('#pm-year', str(t0['y']))
        check('the year is taken as it is typed', (await tv.state())['cur']['year'], t0['y'])
        check('and the field keeps it', await tv.js("document.getElementById('pm-year').value"), str(t0['y']))
        await tv.shot('game-picked')
        await tv.key('Enter', vk=13, text='\r')
        check('Enter places the film: the other may doubt', await tv.until("PM.inspect().phase === 'doubt'", 3))
        other = next(p for p in t0['s']['players'] if p['id'] != t0['who']['id'])
        check('the one who may doubt has a button', await tv.js("[...document.querySelectorAll('#pm-doubt-locals button')].map(b => b.textContent)"),
              [f"{other['name']} doubts"])
        check('the clock runs', await tv.until("PM.inspect().doubtLeft < 7800", 3))
        await tv.js(ENOUGH)
        await tv.shot('game-doubt')
        await tv.key('Enter', vk=13, text='\r')
        check('Enter shows the answer', await tv.until("PM.inspect().phase === 'reveal'", 3))
        s = await tv.state()
        check('right: the film is in the line', [s['cur']['result']['right'], sorted(c['y'] for c in next(p for p in s['players'] if p['id'] == t0['who']['id'])['line'])],
              [True, sorted(t0['years'] + [t0['y']])])
        check('the year named: a ticket', [s['cur']['result']['ticket'], next(p for p in s['players'] if p['id'] == t0['who']['id'])['tickets']], [True, 3])
        check('the answer is on the picture', [await tv.text('#pm-answer-year'), await tv.text('#pm-answer-title')], [str(t0['y']), f"Film {t0['y']}"])
        check('and said', await tv.text('#pm-turn-lead'), f'Right! The film joins the line. {name} named the year: a ticket.')
        check('the film is shown at its place', await tv.js("document.querySelector('#pm-line .is-right .pm-card-right').textContent"), f"{t0['y']}Film {t0['y']}")
        check('with the answer the rest of the trailer plays', await tv.until(
            "PM.inspect().video.state === 'playing' && PM.inspect().video.released && PM.inspect().video.time > 12.5", 5))
        await tv.js("(document.getElementById('pm-video').playbackRate = 4, 1)")
        check('to its end', await tv.until("PM.inspect().video.state === 'ended' && PM.inspect().video.time > 19.5", 6))
        check('with nothing over the picture but the answer', [await tv.shown('#pm-curtain'), await tv.shown('#pm-answer')], [False, True])
        await tv.shot('game-reveal')

        # the next turn: wrong, and the other doubts right
        await tv.key('Enter', vk=13, text='\r')
        check('Enter goes on', await tv.until("PM.inspect().phase === 'watch' && PM.inspect().film === 2", 3))
        t1 = await turn(tv)
        check('it is the other player\'s turn', t1['who']['id'], other['id'])
        check('the year field is empty for the new film', await tv.js("document.getElementById('pm-year').value"), '')
        await playing(tv)
        check('the next trailer plays from its start', (await tv.state())['video']['time'] < 5)
        await place_here(tv, t1['wrong'])
        await tv.until("PM.inspect().phase === 'doubt'", 3)
        await tv.js(ENOUGH)
        check('the film marked as placed', await tv.js("document.querySelector('#pm-line .is-locked').dataset.slot"), str(t1['wrong']))
        await tv.click_on('#pm-doubt-locals button')
        s = await tv.state()
        check('the doubter points', s['armed'], t0['who']['id'])
        left = s['doubtLeft']
        await asyncio.sleep(0.5)
        check('the clock waits meanwhile', (await tv.state())['doubtLeft'], left)
        check('every place but the one taken can be pressed', await tv.js("[...document.querySelectorAll('#pm-line .pm-slot:not([disabled])')].map(b => b.dataset.slot)"),
              [str(i) for i in range(len(t1['years']) + 1) if i != t1['wrong']])
        await tv.shot('game-doubt-armed')
        await tv.click_on(f'#pm-line .pm-slot[data-slot="{t1["right"]}"]')
        check('the doubt brings the answer, with no one else to wait for', await tv.until("PM.inspect().phase === 'reveal'", 3))
        s = await tv.state()
        check('wrong, and the doubter takes the film', [s['cur']['result']['right'], s['cur']['result']['taker']], [False, t0['who']['id']])
        check('it cost a ticket', next(p for p in s['players'] if p['id'] == t0['who']['id'])['tickets'], 2)
        check('the doubter has three films', len(next(p for p in s['players'] if p['id'] == t0['who']['id'])['line']), 3)
        check('said', await tv.text('#pm-turn-lead'), f'Wrong, but {name} doubted right and takes the film.')
        check('where it was put, and where it belonged', await tv.js(
            "[document.querySelector('#pm-line .is-wrong').dataset.slot, document.querySelector('#pm-line .is-answer').dataset.slot]"),
            [str(t1['wrong']), str(t1['right'])])
        await tv.shot('game-wrong')
        await tv.click_on('#pm-next')
        await tv.until("PM.inspect().phase === 'watch' && PM.inspect().round === 2", 3)

        # another trailer for a ticket
        t2 = await turn(tv)
        await tv.click_on('#pm-swap')
        s = await tv.state()
        check('another trailer for a ticket', [s['film'], s['cur']['swaps'], next(p for p in s['players'] if p['id'] == t2['who']['id'])['tickets']], [4, 1, 1])
        check('it is another film', s['cur']['card']['y'] != t2['y'])
        check('which plays', await playing(tv))
        check('of the film on show now', (await tv.state())['video']['id'], s['cur']['card']['id'])
        await tv.click_on('#pm-swap')
        check('no ticket, no swap', await tv.js("document.getElementById('pm-swap').disabled"))

        # played to the end: everything right (no clock: the time to doubt could run out between a look and a press)
        await tv.js("(PM.test.holdClock = true, 1)")
        for k in range(40):
            s = await tv.state()
            if s['phase'] == 'over':
                break
            if s['phase'] == 'watch':
                tt = await turn(tv)
                await place_here(tv, tt['right'])
            elif s['phase'] == 'doubt':
                await tv.click_on('#pm-reveal')
            elif s['phase'] == 'reveal':
                await tv.click_on('#pm-next')
            await asyncio.sleep(0.05)
        s = await tv.state()
        check('the game ends', s['phase'], 'over')
        best = max(len(p['line']) for p in s['players'])
        check('with a full line', best >= 5)
        check('won by the longest', s['winners'], [p['id'] for p in s['players'] if len(p['line']) == best])
        check('at the end of a round', s['turn'], 0)
        winner = next(p for p in s['players'] if p['id'] == s['winners'][0])
        check('the winner is said', await tv.text('#pm-over-head'), f"{winner['name']} wins!")
        check('everyone\'s films are shown', await tv.js("[...document.querySelectorAll('#pm-over-list .pm-over-row')].map(r => r.querySelectorAll('.pm-card-film').length)"),
              sorted((len(p['line']) for p in s['players']), reverse=True))
        check('the trailer is off', [s['video']['state'], s['video']['src']], ['idle', ''])
        await tv.shot('over')
        shown = s['recent']
        check('the films shown are remembered', shown >= 9 and await tv.js("JSON.parse(localStorage.getItem('premiar.v1')).recent.length") == shown)
        await tv.click_on('#pm-again')
        check('a new game, with the same players', await tv.until("PM.inspect().phase === 'watch' && PM.inspect().round === 1", 3))
        s = await tv.state()
        check('everyone starts again', [[len(p['line']), p['tickets']] for p in s['players']], [[1, 2], [1, 2]])
        # the end, asked for at the bar: the page asks first, itself (the tests otherwise end a game without being asked)
        await tv.js("(PM.test.noAsk = false, 1)")
        await playing(tv)
        await tv.click_on('#pm-endbtn')
        check('End the game asks first, in the page: a question of its own, and none of the browser\'s boxes',
              [await tv.until("document.getElementById('pm-ask').open", 3), await tv.text('#pm-ask-title'), await tv.js("__boxes"), (await tv.state())['phase']], [True, 'End the game now?', 0, 'watch'])
        check('its two answers are within reach, and the one that changes nothing has the keyboard',
              [await tv.reachable('#pm-ask-no'), await tv.reachable('#pm-ask-yes'), await tv.js("document.activeElement.id"), await tv.text('#pm-ask-no'), await tv.text('#pm-ask-yes')],
              [True, True, 'pm-ask-no', 'Keep playing', 'End the game'])
        check('the trailer plays on under it', (await tv.state())['video']['state'], 'playing')
        await tv.shot('local-ask')
        await tv.key('Enter', vk=13, text='\r')
        check('Enter is "Keep playing": the question goes and the game stays', [await tv.until("!document.getElementById('pm-ask').open", 3), (await tv.state())['phase']], [True, 'watch'])
        # in full screen, where a browser's own box left Safari's screen blank
        await tv.click_on('#pm-fsbtn')
        full = await tv.until("!!document.fullscreenElement", 4)
        await tv.click_on('#pm-endbtn')
        check('in full screen the question is in sight and on top', [full, await tv.until("document.getElementById('pm-ask').open", 3), await tv.reachable('#pm-ask-no'), await tv.reachable('#pm-ask-yes'), await tv.js("__boxes")],
              [True, True, True, True, 0])
        await tv.shot('local-ask-full')
        await tv.click_on('#pm-ask-yes')
        check('ended at the bar', [await tv.until("PM.inspect().phase === 'over'", 3), await tv.js("document.getElementById('pm-ask').open"), (await tv.state())['video']['state'] != 'playing'], [True, False, True])
        await tv.js("(document.fullscreenElement && document.exitFullscreen(), PM.test.noAsk = true, 1)")
        await tv.until("!document.fullscreenElement", 4)
        await tv.click_on('#pm-tolobby')
        check('back to the waiting room, the players kept', [(await tv.state())['phase'], [p['name'] for p in (await tv.state())['players']]], ['lobby', ['Anna', 'Bo']])
        check('the page has its chrome again', await tv.js("document.documentElement.classList.contains('pm-playing')"), False)

        # alone
        await tv.click_on('#pm-plist li:nth-child(2) .pm-x')
        await tv.click_on('#pm-start')
        await tv.until("PM.inspect().phase === 'watch'", 3)
        tt = await turn(tv)
        await place_here(tv, tt['right'])
        check('alone, the answer comes at once', await tv.until("PM.inspect().phase === 'reveal'", 3))
        await tv.click_on('#pm-endbtn')
        check('alone, the end says how many', await tv.text('#pm-over-head'), 'A line of 2 films')
        check('no errors', tv.errors, [])
    finally:
        await br.end()


# ── Phones ────────────────────────────────────────────────────────────────

async def phones():
    br = await Browser().start()
    try:
        tv = await big_screen(br, settings={'goal': 15, 'tickets': 2, 'doubtSec': 20})
        await tv.click_on('#pm-camon')
        check('the camera is on', await tv.until("PM.inspect().cam === 'on'", 6))
        ada = await join(br, tv, 'Ada', by='camera')
        check('a phone let in by the camera', (await ada.state())['screen'], 'wait')
        bea = await join(br, tv, 'Bea', by='paste')
        check('a phone let in by its link', (await bea.state())['screen'], 'wait')
        await tv.until("PM.inspect().players.filter(p => p.name).length === 2", 5)
        s = await tv.state()
        check('the big screen lists them, as phones', [[p['name'], p['kind'], p['online']] for p in s['players']], [['Ada', 'phone', True], ['Bea', 'phone', True]])
        check('a phone sees who is in', await bea.until("document.querySelectorAll('#pm-ph-plist li').length === 2", 3))
        check('the first phone in can start the game', [(await ada.state())['vip'], await ada.shown('#pm-ph-start'), (await bea.state())['vip'], await bea.shown('#pm-ph-start')],
              [True, True, False, False])
        await ada.shot('phone-wait')
        await tv.shot('lobby-phones')
        await add_local(tv, 'Cecilia')
        await ada.tap_on('#pm-ph-start')
        check('started from the phone', await tv.until("PM.inspect().phase === 'watch'", 5))
        check('every phone is in the game', await everyone_sees([ada, bea], "PM.inspect().screen === 'play'"))
        # the big screen has not been pressed: its browser may refuse the sound until it is
        await tv.until("['playing', 'blocked'].includes(PM.inspect().video.state)", 10)
        if (await tv.state())['video']['state'] == 'blocked':
            check('a browser that refuses to play says so, with a button', await tv.text('#pm-curtain-btn'), 'Play')
            await tv.click_on('#pm-curtain-btn')
        check('the trailer plays', await tv.until("['playing', 'held'].includes(PM.inspect().video.state)", 10))

        ids = {p['name']: p['id'] for p in (await tv.state())['players']}
        of = {ids['Ada']: ada, ids['Bea']: bea}

        async def to_turn_of(want, films_at_least=1):
            """Play on, everything right and no doubts, until it is `want`'s turn (a name), with a line that long."""
            for _ in range(40):
                s = await tv.state()
                if (s['phase'] == 'watch' and s['cur']['who'] == ids[want] and not s['cur']['locked']
                        and len(next(p for p in s['players'] if p['id'] == ids[want])['line']) >= films_at_least):
                    return True
                if s['phase'] == 'watch':
                    tt = await turn(tv)
                    if s['cur']['who'] in of:
                        p = of[s['cur']['who']]
                        await p.until(f"PM.inspect().v.film === {s['film']} && PM.inspect().v.phase === 'watch'", 3)
                        await p.tap_on(f'#pm-ph-line .pm-slot[data-slot="{tt["right"]}"]')
                        await p.tap_on('#pm-ph-lock')
                    else:
                        await place_here(tv, tt['right'])
                    await tv.until("PM.inspect().phase !== 'watch'", 3)
                elif s['phase'] == 'doubt':
                    await tv.click_on('#pm-reveal')
                    await tv.until("PM.inspect().phase === 'reveal'", 3)
                elif s['phase'] == 'reveal':
                    film = s['film']
                    await tv.click_on('#pm-next')
                    await tv.until(f"PM.inspect().film !== {film} || PM.inspect().phase === 'over'", 3)
            return False

        # a turn on a phone (with two films in the line, so that a doubt leaves a place for a second one)
        check('Ada\'s turn comes', await to_turn_of('Ada', 2))
        t0 = await turn(tv)
        await ada.until(f"PM.inspect().v.film === {t0['s']['film']}", 3)
        check('the phone says it is its turn', [await ada.text('#pm-ph-playh'), await bea.text('#pm-ph-playh')], ['Your turn', 'Ada’s turn'])
        check('nothing of the film is sent to a phone', [f"Film {t0['y']}" in json.dumps((await ada.state())['v']), str(t0['y']) in json.dumps((await bea.state())['v']['cur'])], [False, False])
        check('the big screen says who places', await tv.text('#pm-turn-lead'), 'Ada places the film on their phone.')
        check('and its line cannot be pressed', await tv.js("document.querySelectorAll('#pm-line .pm-slot:not([disabled])').length"), 0)
        await ada.shot('phone-turn')
        await ada.tap_on(f'#pm-ph-line .pm-slot[data-slot="{t0["wrong"]}"]')
        check('a place pointed at on the phone shows on the big screen', await tv.until(f"PM.inspect().cur.slot === {t0['wrong']}", 3))
        check('and on the other phone', await bea.until(f"PM.inspect().v.cur.slot === {t0['wrong']}", 3))
        await ada.type_into('#pm-ph-year', str(t0['y']))
        check('the year typed on the phone reaches the game', await tv.until(f"PM.inspect().cur.year === {t0['y']}", 3))
        check('but not the other phone', (await bea.state())['v']['cur']['year'], None)
        await ada.shot('phone-picked')
        await ada.tap_on('#pm-ph-lock')
        check('placed from the phone', await tv.until("PM.inspect().phase === 'doubt'", 3))
        check('the other phone is asked', await bea.until("PM.inspect().v.phase === 'doubt' && PM.inspect().v.cur.mayDoubt", 3))
        check('in words', await bea.text('#pm-ph-playh'), 'Do you doubt it?')
        check('the phone that placed waits', await ada.text('#pm-ph-playh'), 'Placed')
        check('the clock is drawn on the phone', await bea.shown('#pm-ph-clock'))
        check('the doubt cannot be sent before a place is pointed at', await bea.js("document.getElementById('pm-ph-doubt').disabled"))
        check('the place taken cannot be pointed at', await bea.js(f"document.querySelector('#pm-ph-line .pm-slot[data-slot=\"{t0['wrong']}\"]').disabled"))
        await bea.tap_on(f'#pm-ph-line .pm-slot[data-slot="{t0["right"]}"]')
        check('the doubter points, on the phone only', [(await bea.state())['dsel'], (await tv.state())['cur']['doubts']], [t0['right'], []])
        await bea.shot('phone-doubt')
        await tv.shot('game-doubt-phones')
        await bea.tap_on('#pm-ph-doubt')
        check('the doubt reaches the game', await tv.until("PM.inspect().cur.doubts.length === 1", 3))
        s = await tv.state()
        check('with its place and a ticket paid', [s['cur']['doubts'], next(p for p in s['players'] if p['name'] == 'Bea')['tickets']], [[{'pid': ids['Bea'], 'slot': t0['right']}], 1])
        check('the big screen shows who doubts where', await tv.js("document.querySelector('#pm-line .has-chip .pm-chip').textContent"), 'Bea')
        check('Cecilia, at the screen, is still waited for', s['phase'], 'doubt')
        await tv.click_on('#pm-reveal')
        check('the answer', await tv.until("PM.inspect().phase === 'reveal'", 3))
        s = await tv.state()
        check('Bea takes the film', [s['cur']['result']['right'], s['cur']['result']['taker']], [False, ids['Bea']])
        check('and Ada a ticket for the year', [s['cur']['result']['ticket'], next(p for p in s['players'] if p['name'] == 'Ada')['tickets']], [True, 3])
        await everyone_sees([ada, bea], "PM.inspect().v.phase === 'reveal'")
        check('the phones say so', [await ada.text('#pm-ph-playh'), await bea.text('#pm-ph-playh')], ['Wrong', 'Ada was wrong'])
        check('with the film', [await ada.text('#pm-ph-answer-year'), await bea.text('#pm-ph-answer-title')], [str(t0['y']), f"Film {t0['y']}"])
        check('and who took it', 'You doubted right' in (await bea.text('#pm-ph-playlead')), True)
        n_bea = len(next(p for p in s['players'] if p['name'] == 'Bea')['line'])
        check('the phone counts its films and tickets', await bea.text('#pm-ph-info'), f'{n_bea}/151')
        await ada.shot('phone-wrong')
        await bea.shot('phone-took')
        await bea.tap_on('#pm-ph-next')
        check('a phone goes on to the next film', await tv.until(f"PM.inspect().film === {s['film'] + 1}", 3))

        # a turn taken over at the big screen
        check('Bea\'s turn comes', await to_turn_of('Bea'))
        check('the big screen offers to place for a phone', await tv.shown('#pm-takeover'))
        await tv.click_on('#pm-takeover')
        check('taken over', (await tv.state())['here'])
        t1 = await turn(tv)
        await place_here(tv, t1['right'])
        check('placed at the screen for the phone\'s player', await tv.until("PM.inspect().phase === 'doubt' || PM.inspect().phase === 'reveal'", 3))
        await ada.until("PM.inspect().v.phase === 'doubt'", 3)
        await ada.tap_on('#pm-ph-pass')
        check('a phone says no to doubting', await tv.until(f"PM.inspect().cur.passed.includes({json.dumps(ids['Ada'])})", 3))
        check('and then waits', await ada.until("document.getElementById('pm-ph-pass').hidden", 3))
        await tv.click_on('#pm-reveal')
        await tv.until("PM.inspect().phase === 'reveal'", 3)
        await tv.click_on('#pm-next')

        # a phone lost during the game, and let in again
        await br.close(bea)
        check('a phone that is gone is marked', await tv.until(f"PM.inspect().players.find(p => p.name === 'Bea').online === false", 15))
        check('in the scores', await tv.js("document.querySelector('#pm-score .pm-off .pm-score-name').textContent"), 'Bea')
        check('its turn can be played at the screen', await to_turn_of('Bea') and (await tv.state())['here'])
        check('which says so', await tv.text('#pm-turn-lead'), 'Bea is out of contact: place the film here.')
        await tv.click_on('#pm-letin')
        check('the code is shown again during the game', (await tv.state())['rejoin'] and await tv.shown('#pm-qr2 svg'))
        await tv.shot('game-rejoin')
        bea2 = await join(br, tv, 'Bea', by='paste', again_of=bea, ready=False)
        check('the same phone is the same player', await tv.until(f"PM.inspect().players.find(p => p.name === 'Bea').online === true", 5))
        check('with its films', await bea2.until("PM.inspect().screen === 'play' && PM.inspect().v.me.name === 'Bea'", 5))
        check('three players still', len((await tv.state())['players']), 3)
        of[ids['Bea']] = bea2
        if (await tv.state())['rejoin']:
            await tv.click_on('#pm-rejoin-close')
        check('and its turn is on the phone again', (await tv.state())['here'], False)

        # a phone new to a game that has started
        offer = await tv.js("PM.inspect().offer")
        late = await phone(br, 'Late')
        await late.go(URL + '#j=' + offer)
        await late.until("PM.inspect().link", 15)
        await tv.js(f"PM.test.paste({json.dumps(await late.js('PM.inspect().link'))})")
        check('a phone new to a game under way is let in, and asked for a name', await late.until("PM.inspect().screen === 'profile'", 10))
        check('until it has one it is not in the game', [len((await tv.state())['order']), await tv.js("document.querySelectorAll('#pm-score .pm-score-row').length")], [3, 3])
        await named(late, 'Late')
        check('named, it is in', await late.until("PM.inspect().screen === 'play'", 5))
        s = await tv.state()
        newest = next(p for p in s['players'] if p['name'] == 'Late')
        check('with as many films as the shortest line has, the tickets of a start, and a turn after the others',
              [len(newest['line']), newest['tickets'], s['order'][-1] == newest['id'], len(s['order'])], [min(len(p['line']) for p in s['players'] if p['name'] != 'Late'), 2, True, 4])

        # a player taken out: back to the waiting room first is not needed
        await tv.click_on('#pm-endbtn')
        check('the end reaches the phones', await everyone_sees([ada, bea2], "PM.inspect().screen === 'over'"))
        check('the phone that runs the game can start a new one', [await ada.shown('#pm-ph-again'), await bea2.shown('#pm-ph-again')], [True, False])
        await ada.shot('phone-over')
        await tv.click_on('#pm-tolobby')
        await everyone_sees([ada, bea2], "PM.inspect().screen === 'wait'")
        await tv.click_on('#pm-plist li:nth-child(2) .pm-x')
        check('a phone taken out is told', await bea2.until("PM.inspect().screen === 'refused'", 5))
        check('in words', await bea2.text('#pm-ph-refh'), 'You were taken out of the game')
        check('and is gone from the game', [p['name'] for p in (await tv.state())['players']], ['Ada', 'Cecilia', 'Late'])

        # a new name from the phone
        await ada.tap_on('#pm-ph-edit')
        await ada.type_into('#pm-ph-nameinput', 'Adele')
        await ada.tap_on('#pm-ph-ready')
        check('a new name from the phone', await tv.until("PM.inspect().players[0].name === 'Adele'", 3))
        # what is chosen on the big screen's card
        await tv.click_on('label[for="pm-lobby-what-music"]')
        check('songs in place of films: the phones follow', await ada.until("document.documentElement.dataset.pmWhat === 'music'", 3))
        await tv.click_on('label[for="pm-lobby-what-films"]')
        check('and back', await ada.until("document.documentElement.dataset.pmWhat === 'films'", 3))
        for p in (tv, ada, bea2, late):
            check(f'no errors ({p.name})', p.errors, [])
    finally:
        await br.end()


# ── Trailers that do not play ─────────────────────────────────────────────

async def trailers():
    br = await Browser().start()
    try:
        # every third film has no trailer where it says
        cards = films()
        for i, c in enumerate(cards):
            if i % 3 == 0:
                c['u'] = f'{ORIGIN}/premiar/tests/none-{i}.mp4'
        tv = await big_screen(br, cards=cards, settings={'goal': 5, 'tickets': 2})
        await add_local(tv, 'Anna')
        await tv.click_on('#pm-start')
        await tv.until("PM.inspect().phase === 'watch'", 5)
        check('a trailer plays', await playing(tv, 15))
        seen_bad = 0
        for k in range(12):
            s = await tv.state()
            seen_bad += 1 if int(s['cur']['card']['id'][1:]) % 3 == 0 else 0
            tt = await turn(tv)
            await place_here(tv, tt['right'])
            await tv.until("PM.inspect().phase === 'reveal'", 3)
            await tv.click_on('#pm-next')
            if not await tv.until(f"PM.inspect().phase === 'over' || (PM.inspect().film > {s['film']} && PM.inspect().video.state === 'playing')", 15):
                break
            if (await tv.state())['phase'] == 'over':
                break
        s = await tv.state()
        check('films whose trailer does not play are passed over', [seen_bad, s['phase']], [0, 'over'])
        check('at no cost', s['players'][0]['tickets'], 2)
        check('the films with no trailer do not count as shown', s['shown'] <= 6)

        # one that never starts: another can be asked for
        await tv.click_on('#pm-tolobby')
        slow = films()
        await tv.js(f"""(PM.test.cards = {json.dumps(slow)}.map((c) => Object.assign(c, {{ u: URL.createObjectURL(new MediaSource()) }})),
                        PM.test.slowMs = 400, PM.test.noPreload = true, PM.test.sync(), 1)""")
        await tv.click_on('#pm-start')
        await tv.until("PM.inspect().phase === 'watch'", 5)
        check('a trailer that does not start is said to be slow', await tv.until("PM.inspect().video.slow", 5))
        check('in words', await tv.text('#pm-curtain-text'), 'This trailer is slow to start.')
        check('another can be asked for', await tv.shown('#pm-curtain-other'))
        await tv.shot('trailer-slow')
        s = await tv.state()
        await tv.click_on('#pm-curtain-other')
        s2 = await tv.state()
        check('another film, at no cost', [s2['film'], s2['cur']['card']['id'] != s['cur']['card']['id'], s2['players'][0]['tickets']], [s['film'] + 1, True, 2])
        check('the film can be placed all the same', await tv.js("document.querySelectorAll('#pm-line .pm-slot:not([disabled])').length"), 2)
        await tv.click_on('#pm-endbtn')
        await tv.click_on('#pm-tolobby')

        # none plays: the game says so, and stops trying
        dead = films()
        for c in dead:
            c['u'] = f'{ORIGIN}/premiar/tests/none.mp4'
        await tv.js(f"(PM.test.cards = {json.dumps(dead)}, PM.test.slowMs = 0, PM.test.noPreload = false, 1)")
        before = (await tv.state())['film']
        await tv.click_on('#pm-start')
        check('when no trailer plays, the game stops trying', await tv.until("PM.inspect().video.state === 'failed'", 20))
        s = await tv.state()
        check('after a few', [s['video']['fails'], s['film'] - before], [7, 7])
        check('and says so', await tv.text('#pm-curtain-text'), 'No trailer can be reached. Is the internet there?')
        check('trying again is offered', await tv.shown('#pm-curtain-other'))
        await tv.shot('trailer-none')
        check('the errors are the browser\'s own, for the files that are not there',
              [e for e in tv.errors if 'Failed to load resource' not in e and 'video failed to load' not in e], [])
    finally:
        await br.end()


# ── The two languages ─────────────────────────────────────────────────────

async def language():
    br = await Browser().start()
    try:
        tv = await big_screen(br, lang='sv', settings={'goal': 5, 'tickets': 2})
        w = await tv.js("PM.test.words()")
        check('every text is there in both languages', [sorted(set(w['en']) - set(w['sv'])), sorted(set(w['sv']) - set(w['en']))], [[], []])
        same = [k for k in w['en'] if isinstance(w['en'][k], str) and w['en'][k] == w['sv'][k] and len(w['en'][k]) > 3 and k not in ('title', 'mins', 'slotMid', 'film1', 'secs', 'fromTo')]
        check('and none was left untranslated', same, [])
        boxes = await tv.js("""(async () => (await Promise.all(['premiar.js', 'premiar-game.js'].map(async (f) => {
          const text = await (await fetch('./premiar/js/' + f, { cache: 'no-store' })).text();
          return [...text.matchAll(/(?<![\\w.$])(?:window\\.)?(confirm|alert|prompt)\\s*\\(/g)].map((m) => f + ': ' + m[1]);
        }))).flat())()""")
        check('the game\'s scripts ask nothing by the browser\'s own boxes (confirm, alert, prompt), which stop the page until answered', boxes, [])
        used = await tv.js("[...document.querySelectorAll('[data-t], [data-t-label], [data-t-ph]')].flatMap(e => ['data-t', 'data-t-label', 'data-t-ph'].map(a => e.getAttribute(a)).filter(Boolean))")
        check('every text the page names exists', sorted(k for k in set(used) if k not in w['en']), [])
        check('the page is in Swedish', [await tv.js("document.documentElement.lang"), await tv.text('#pm-start')], ['sv', 'Starta'])
        check('the settings in Swedish', await tv.text('#pm-setsum'), 'Först till 5 filmer · 2 biljetter var · De mest kända')
        await tv.shot('lobby-sv')
        ada = await join(br, tv, 'Ada', by='paste')
        check('a phone takes the game\'s language', [(await ada.state())['lang'], await ada.text('#pm-ph-start')], ['sv', 'Starta spelet'])
        await add_local(tv, 'Bo')
        await tv.click_on('#pm-start')
        await tv.until("PM.inspect().phase === 'watch'", 5)
        s = await tv.state()
        who = next(p for p in s['players'] if p['id'] == s['cur']['who'])
        check('whose films, in Swedish', await tv.text('#pm-turn-head'), f"{who['name']}s rad")
        tt = await turn(tv)
        if who['kind'] == 'phone':
            await tv.click_on('#pm-takeover')
        await place_here(tv, tt['right'])
        await tv.until("PM.inspect().phase === 'doubt'", 3)
        await tv.click_on('#pm-reveal')
        await tv.until("PM.inspect().phase === 'reveal'", 3)
        check('the answer has the Swedish title too', [await tv.text('#pm-answer-title'), await tv.text('#pm-answer-sv')], [f"Film {tt['y']}", f"Filmen {tt['y']}"])
        await ada.until("PM.inspect().v.phase === 'reveal'", 3)
        check('on the phone as well', await ada.text('#pm-ph-answer-title'), f"Film {tt['y']} (Filmen {tt['y']})")
        await tv.shot('game-reveal-sv')
        await ada.shot('phone-reveal-sv')
        # changed during the game
        await tv.click_on('#pm-setbtn')
        check('during a game the settings are shut, the language not', await tv.js(
            "[document.querySelector('#pm-settings input[name=pm-goal]').disabled, document.querySelector('#pm-settings input[name=pm-lang]').disabled]"), [True, False])
        await tv.click_on('#pm-settings label[for="pm-lang-en"]')
        await tv.click_on('#pm-settings [data-close]')
        check('the language changes at once', [await tv.js("document.documentElement.lang"), await tv.text('#pm-next')], ['en', 'Next film'])
        check('on the phone too', await ada.until("PM.inspect().lang === 'en'", 3))
        check('no errors', tv.errors + ada.errors, [])
    finally:
        await br.end()


# ── The screens at their sizes ────────────────────────────────────────────

async def inside(p, selectors, label, box=None):
    """Every element is on the screen (inside box, where one is given) and can be reached."""
    out = await p.js(f"""((sels, boxSel) => {{
      const bad = [];
      const b = boxSel ? document.querySelector(boxSel).getBoundingClientRect() : {{ left: 0, top: 0, right: innerWidth, bottom: innerHeight }};
      for (const s of sels) {{
        const all = [...document.querySelectorAll(s)].filter((e) => e.getClientRects().length);
        if (!all.length) {{ bad.push(s + ': not there'); continue; }}
        for (const e of all) {{
          const r = e.getBoundingClientRect();
          if (r.left < b.left - 1 || r.top < b.top - 1 || r.right > b.right + 1 || r.bottom > b.bottom + 1) {{
            bad.push(s + ': ' + [r.left, r.top, r.right, r.bottom].map(Math.round).join(',') + ' outside ' + [b.left, b.top, b.right, b.bottom].map(Math.round).join(','));
            break;
          }}
        }}
      }}
      return bad;
    }})({json.dumps(selectors)}, {json.dumps(box)})""")
    check(label, out, [])


# A face from a phone is on the big screen for a moment only: here it stays until the test has looked, and is then taken off.
FACES_STAY = "(PM.test.faceMs = 60000, 1)"
FACES_OFF = "(() => { const R = PM.test.tv().reacts; for (const r of R.values()) clearTimeout(r.timer); R.clear(); PM.test.sync(); return 1; })()"
# The words of those elements that are cut short for want of room.
CUT_SHORT = "((s) => [...document.querySelectorAll(s)].filter((e) => e.getClientRects().length && e.scrollWidth > e.clientWidth + 1).map((e) => e.textContent))"


async def settled(p):
    """The page as it is after a change of its size: two frames drawn since, and nothing gliding to its place any more."""
    await p.js("new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(() => done(1))))")
    await p.until("!document.getAnimations().some((a) => a instanceof CSSTransition && a.playState === 'running')", 3)


async def no_sideways(p, label):
    check(label, await p.js("document.documentElement.scrollWidth <= innerWidth + 1 && document.body.scrollWidth <= innerWidth + 1"))


async def layouts_ten():
    """Ten players, lines of up to fifteen films, on a TV, a computer and a tablet, and in low windows."""
    br = await Browser().start()
    try:
        tv = await big_screen(br, settings={'goal': 15, 'tickets': 3}, cards=films(120, first=1900))
        names = ['Anna', 'Bo', 'Cecilia', 'David', 'Elisabeth', 'Fredrik', 'Gunilla', 'Hans', 'Ingrid', 'Johan-Christoffer']
        columns = "new Set([...document.querySelectorAll('#pm-plist li')].map((e) => Math.round(e.getBoundingClientRect().left))).size"
        for i, n in enumerate(names):
            await add_local(tv, n)
            if i == 4:
                await tv.device(1366, 650, dpr=1)
                await settled(tv)
                check('five in a low window: two columns, and no name cut short', [await tv.js(columns), await tv.js(CUT_SHORT + "('#pm-plist .pm-player-name')")], [2, []])
                await tv.device(1440, 900, dpr=1)
                await settled(tv)
                check('and one in a taller', await tv.js(columns), 1)
        check('ten players are in', len((await tv.state())['players']), 10)
        check('and no eleventh is asked for', await tv.shown('#pm-addform'), False)
        check('no name on the list is cut short', await tv.js(CUT_SHORT + "('#pm-plist .pm-player-name')"), [])
        for w, h in [(1920, 1080), (1440, 900), (1280, 720), (1024, 768), (820, 1180)]:
            await tv.device(w, h, dpr=1)
            await settled(tv)
            await inside(tv, ['#pm-qr', '#pm-plist li', '#pm-start', '#pm-setbtn2'], f'waiting room with ten at {w}x{h}', box='#pm-lobby')
            await no_sideways(tv, f'waiting room at {w}x{h}: nothing sideways')
            await tv.shot(f'layout-lobby-{w}x{h}')
        # a low window (a laptop's, under the browser's own bars): what does not fit is scrolled to, but not the button to start
        edge = "Math.round(document.querySelector('.pm-startrow').getBoundingClientRect().bottom - document.getElementById('pm-lobby').getBoundingClientRect().bottom)"
        for w, h in [(1366, 650), (1280, 600), (1920, 760)]:
            await tv.device(w, h, dpr=1)
            await settled(tv)
            await inside(tv, ['#pm-plist li', '#pm-start'], f'waiting room with ten at {w}x{h}: everyone, and the button to start', box='#pm-lobby')
            check(f'waiting room with ten at {w}x{h}: it is at the very edge, on the card’s ground', [await tv.js(edge), await tv.js("getComputedStyle(document.querySelector('.pm-startrow')).backgroundImage.includes('gradient')")], [0, True])
            await tv.shot(f'layout-lobby-{w}x{h}')
        await tv.js("(() => { const T = PM.test.tv(); T.m.players[0].name = ''; PM.test.sync(); return 1; })()")
        await tv.until("document.getElementById('pm-start').disabled", 3)
        await inside(tv, ['#pm-start', '#pm-note'], 'why the game cannot start is in sight there too', box='#pm-lobby')
        await tv.js("(() => { const T = PM.test.tv(); T.m.players[0].name = 'Anna'; PM.test.sync(); return 1; })()")
        await tv.device(1440, 900, dpr=1)
        await tv.click_on('#pm-start')
        await tv.until("PM.inspect().phase === 'watch'", 5)
        # the line of the player on turn, grown to fourteen films
        await tv.js("""(() => {
          const T = PM.test.tv(), m = T.m, p = m.players.find((x) => x.id === m.cur.who);
          for (let y = 2001; p.line.length < 14; y += 1) p.line.push({ id: 'x' + y, y, t: 'A film with quite a long title ' + y, sv: '' });
          p.line.sort((a, b) => a.y - b.y);
          m.cur.card = { id: 'x0', y: 2040, t: 'The film on show', sv: '', u: m.cur.card.u };
          return 1; })()""")
        await tv.click_on('#pm-line .pm-slot[data-slot="0"]')
        for w, h in [(1920, 1080), (1440, 900), (1280, 720), (1024, 768), (820, 1180)]:
            await tv.device(w, h, dpr=1)
            await settled(tv)
            await inside(tv, ['#pm-stage', '#pm-score .pm-score-row', '#pm-turn-head', '#pm-lock', '#pm-swap', '#pm-year', '#pm-ctl button:not([hidden])', '#pm-endbtn', '#pm-setbtn'],
                         f'a game of ten at {w}x{h}')
            await inside(tv, ['#pm-line .pm-slot', '#pm-line .pm-card-film'], f'a line of fourteen films at {w}x{h}', box='#pm-turn')
            await no_sideways(tv, f'a game at {w}x{h}: nothing sideways')
            st = await tv.rect('#pm-stage')
            check(f'the picture keeps its shape and a fair size at {w}x{h}', [abs(st[2] / st[3] - 16 / 9) < 0.02, st[2] >= min(w * 0.5, 560)], [True, True])
            check(f'no name of nine letters is cut short beside it, or of seven on an upright tablet, at {w}x{h}', [n for n in await tv.js(CUT_SHORT + "('#pm-score .pm-score-name')") if len(n) <= (7 if w < 900 else 9)], [])
            await tv.shot(f'layout-game-{w}x{h}')
        # ten beside the picture in a low window: no one is out of sight, and their letters are smaller only where they must be
        letters = "['.pm-tv', '#pm-score'].map((s) => parseFloat(getComputedStyle(document.querySelector(s)).fontSize))"
        for w, h in [(1920, 1080), (1366, 650), (1280, 600), (1920, 860), (1920, 650)]:
            await tv.device(w, h, dpr=1)
            await settled(tv)
            await inside(tv, ['#pm-score .pm-score-row'], f'ten beside the picture at {w}x{h}: everyone in sight', box='.pm-side')
            page, own = await tv.js(letters)
            check(f'ten beside the picture at {w}x{h}: with letters of a fair size', [page == own if h == 1080 else own >= 11, own <= page], [True, True])
            await tv.shot(f'layout-low-{w}x{h}')
        await tv.device(1440, 900, dpr=1)
        await tv.js("(PM.test.holdClock = true, 1)")       # (the time to doubt would run out on a slow machine)
        await tv.click_on('#pm-lock')
        await tv.until("PM.inspect().phase === 'doubt'", 3)
        await inside(tv, ['#pm-doubt-locals button', '#pm-reveal', '#pm-clock'], 'nine who may doubt at 1440x900', box='#pm-turn')
        check('the time they have is beside the button', await tv.js(
            "(() => { const [a, b] = ['pm-clock', 'pm-reveal'].map((i) => document.getElementById(i).getBoundingClientRect()); return Math.abs(a.top + a.bottom - b.top - b.bottom) < b.height; })()"))
        await tv.device(1024, 768, dpr=1)
        await settled(tv)
        await inside(tv, ['#pm-doubt-locals button', '#pm-reveal', '#pm-clock'], 'nine who may doubt at 1024x768', box='#pm-turn')
        await tv.shot('layout-doubt-1024x768')
        await tv.device(1440, 900, dpr=1)
        await tv.click_on('#pm-endbtn')
        await tv.until("PM.inspect().phase === 'over'", 3)
        for w, h in [(1440, 900), (1024, 768)]:
            await tv.device(w, h, dpr=1)
            await settled(tv)
            await inside(tv, ['#pm-over-head', '#pm-again', '#pm-tolobby'], f'the end with ten at {w}x{h}')
            await no_sideways(tv, f'the end at {w}x{h}: nothing sideways')
            check(f'every player\'s films can be reached at {w}x{h}', await tv.reachable('#pm-over-list li:last-child'))
            await tv.shot(f'layout-over-{w}x{h}')
        check('no errors (ten)', tv.errors, [])
        await br.close(tv)
    finally:
        await br.end()


async def layouts_small():
    """The game's own page on a small screen: a phone used alone, upright and on its side."""
    br = await Browser().start()
    try:
        tv = await big_screen(br, settings={'goal': 10, 'tickets': 2}, w=390, h=664)
        await tv.device(390, 664, touch=True, dpr=2)
        check('small screen: the code and the name field can be reached', [await tv.reachable('#pm-qr'), await tv.reachable('#pm-addplayer'), await tv.reachable('#pm-start')], [True, True, True])
        await no_sideways(tv, 'small screen, waiting room: nothing sideways')
        # the dialogs there: whole on the screen with the button at their foot, what is between scrolling, nothing sideways
        fits = """((id) => { const d = document.getElementById(id), body = d.querySelector('.pm-dialog-body'), r = d.getBoundingClientRect(), f = d.querySelector('.pm-dialog-foot [data-close]').getBoundingClientRect();
          return [d.open, r.left >= 0 && r.top >= 0 && r.right <= innerWidth && r.bottom <= innerHeight + 1, f.height >= 40 && f.bottom <= innerHeight + 1, body.scrollWidth <= body.clientWidth + 1]; })"""
        await tv.tap_on('#pm-setbtn')
        check('small screen: Settings in the window', await tv.js(fits + "('pm-settings')"), [True] * 4)
        check('small screen: every choice in it can be reached', [x for x in ['#pm-set-way label:last-of-type', '#pm-from', '#pm-to', '#pm-ownbtn', '#pm-set-clip label:last-of-type', '#pm-set-lang label:last-of-type'] if await tv.reachable('#pm-settings ' + x) is not True], [])
        await tv.reachable('#pm-ownbtn')
        await tv.tap_on('#pm-ownbtn')
        check('small screen: a list of one’s own in the window', await tv.js(fits + "('pm-own')"), [True] * 4)
        check('no field has letters so small that Safari zooms to it', await tv.js(
            "[...document.querySelectorAll('input:not([type=radio]):not([type=range]), select, textarea')].filter((e) => parseFloat(getComputedStyle(e).fontSize) < 16).map((e) => e.id)"), [])
        await tv.tap_on('#pm-own .pm-dialog-foot [data-close]')
        await tv.tap_on('#pm-settings .pm-dialog-foot [data-close]')
        await add_local(tv, 'Anna')
        await add_local(tv, 'Bo')
        await tv.tap_on('#pm-start')
        await tv.until("PM.inspect().phase === 'watch'", 5)
        await tv.js("""(() => { const T = PM.test.tv(), m = T.m, p = m.players.find((x) => x.id === m.cur.who);
          for (let y = 2001; p.line.length < 9; y += 1) p.line.push({ id: 'x' + y, y, t: 'A film with quite a long title ' + y, sv: '' });
          p.line.sort((a, b) => a.y - b.y); PM.test.sync(); return 1; })()""")
        for w, h, side in [(390, 664, False), (664, 390, True)]:
            await tv.device(w, h, touch=True, dpr=2, landscape=side)
            await settled(tv)
            await tv.js("(document.getElementById('pm-game').scrollTop = 0, 1)")
            st = await tv.rect('#pm-stage')
            room = await tv.js("document.getElementById('pm-game').clientWidth")     # (a scroll bar may have some of the window)
            check(f'small screen {w}x{h}: the trailer takes the width, or most of the height', st[2] >= room - 24 or st[3] >= h * 0.55)
            check(f'small screen {w}x{h}: the picture keeps its shape', abs(st[2] / st[3] - 16 / 9) < 0.03)
            check(f'small screen {w}x{h}: the line and its buttons can be scrolled to',
                  [await tv.reachable(x) for x in ['#pm-line .pm-slot[data-slot="0"]', '#pm-line .pm-slot[data-slot="9"]', '#pm-year', '#pm-swap', '#pm-lock', '#pm-score .pm-score-row:last-child']], [True] * 6)
            await no_sideways(tv, f'small screen {w}x{h}: nothing sideways')
            await tv.shot(f'layout-small-{w}x{h}')
        wide = "[...document.querySelectorAll('.pm-bar-end > *')].filter((e) => e.getClientRects().length).map((e) => Math.round(e.getBoundingClientRect().width))"
        for w, least in [(320, 32), (390, 40)]:
            await tv.device(w, 664, touch=True, dpr=2)
            await settled(tv)
            await inside(tv, ['.pm-bar-end > *'], f'small screen, {w} wide: all seven buttons of the bar')
            check(f'small screen, {w} wide: wide enough for a finger', [len(await tv.js(wide)), min(await tv.js(wide)) >= least], [7, True])
        await tv.tap_on('#pm-line .pm-slot[data-slot="2"]')
        await tv.tap_on('#pm-lock')
        check('small screen: a film placed with a finger', await tv.until("PM.inspect().phase === 'doubt'", 3))
        check('small screen: the doubt and the answer can be reached', [await tv.reachable('#pm-doubt-locals button'), await tv.reachable('#pm-reveal')], [True, True])
        await tv.tap_on('#pm-reveal')
        await tv.until("PM.inspect().phase === 'reveal'", 3)
        check('small screen: on to the next', await tv.reachable('#pm-next'))
        check('no errors (small screen)', tv.errors, [])
        await br.close(tv)
    finally:
        await br.end()


async def layouts_phone():
    """A phone at the sizes Safari leaves a page, upright and on its side."""
    br = await Browser().start()
    try:
        tv = await big_screen(br, settings={'goal': 15, 'tickets': 3}, cards=films(120, first=1900))
        ada = await join(br, tv, 'Ada', by='paste')
        bea = await join(br, tv, 'Bea', by='paste')
        sizes = [(390, 664, False), (320, 454, False), (430, 739, False), (664, 390, True), (568, 320, True)]
        for w, h, side in sizes:
            await ada.device(w, h, touch=True, landscape=side)
            await settled(ada)
            await inside(ada, ['#pm-ph-start'], f'phone, waiting room at {w}x{h}')
            check(f'phone, waiting room at {w}x{h}: the rest can be scrolled to', [await ada.reachable('#pm-ph-door'), await ada.reachable('#pm-ph-edit')], [True, True])
            await ada.js("(document.querySelector('.pm-ph-screen[data-screen=wait]').scrollTop = 0, 1)")
            await no_sideways(ada, f'phone, waiting room at {w}x{h}: nothing sideways')
        await ada.device(390, 664, touch=True)
        await ada.tap_on('#pm-ph-start')
        await tv.until("PM.inspect().phase === 'watch'", 5)
        ids = {p['name']: p['id'] for p in (await tv.state())['players']}
        # Ada's line grown to fourteen, and her turn
        await tv.js(f"""(() => {{
          const T = PM.test.tv(), m = T.m, p = m.players.find((x) => x.name === 'Ada');
          for (let y = 2001; p.line.length < 14; y += 1) p.line.push({{ id: 'x' + y, y, t: 'A film with quite a long title ' + y, sv: '' }});
          p.line.sort((a, b) => a.y - b.y);
          m.order = [{json.dumps(ids['Ada'])}, {json.dumps(ids['Bea'])}]; m.turn = 0; m.cur.who = m.order[0];
          m.cur.card = {{ id: 'x0', y: 2040, t: 'The film on show', sv: '', u: m.cur.card.u }};
          m.seq++; T.takeover = null;
          PM.test.sync(); return 1; }})()""")
        await ada.until("PM.inspect().v.cur.who === PM.inspect().pid && PM.inspect().v.cur.line.length === 14", 3)
        for w, h, side in sizes:
            await ada.device(w, h, touch=True, landscape=side)
            await settled(ada)
            await inside(ada, ['#pm-ph-playh', '#pm-ph-lock', '#pm-ph-swap', '#pm-ph-year'], f'phone, its turn at {w}x{h}')
            await no_sideways(ada, f'phone, its turn at {w}x{h}: nothing sideways')
            check(f'phone at {w}x{h}: the first and the last place can be reached', [await ada.reachable('#pm-ph-line .pm-slot[data-slot="0"]'), await ada.reachable('#pm-ph-line .pm-slot[data-slot="14"]')], [True, True])
            if (w, h) == (320, 454):
                check('phone, low: the line has a third of the screen', await ada.js("document.getElementById('pm-ph-linebox').getBoundingClientRect().height >= innerHeight / 3"))
            check(f'phone at {w}x{h}: the year field does not make Safari zoom', await ada.js("parseFloat(getComputedStyle(document.getElementById('pm-ph-year')).fontSize) >= 16"))
            await ada.shot(f'layout-phone-turn-{w}x{h}')
        await ada.device(390, 664, touch=True)
        in_sight = """((s) => { const a = document.querySelector('#pm-ph-line ' + s).getBoundingClientRect(), b = document.getElementById('pm-ph-linebox').getBoundingClientRect();
          return a.top >= b.top - 1 && a.bottom <= b.bottom + 1; })"""
        await ada.reachable('#pm-ph-line .pm-slot[data-slot="14"]')
        await ada.tap_on('#pm-ph-line .pm-slot[data-slot="14"]')
        await ada.until("PM.inspect().v.cur.slot === 14", 3)
        check('a long line stays where it was scrolled to when a place is pointed at', await ada.js(in_sight + "('.pm-slot[data-slot=\"14\"]')"))
        await ada.reachable('#pm-ph-line .pm-slot[data-slot="0"]')
        await ada.tap_on('#pm-ph-line .pm-slot[data-slot="3"]')
        await tv.js("(PM.test.holdClock = true, 1)")       # (the time to doubt would run out on a slow machine)
        await ada.tap_on('#pm-ph-lock')
        await bea.until("PM.inspect().v.phase === 'doubt'", 3)
        for w, h, side in sizes:
            await bea.device(w, h, touch=True, landscape=side)
            await settled(bea)
            await inside(bea, ['#pm-ph-playh', '#pm-ph-pass', '#pm-ph-doubt', '#pm-ph-clock'], f'phone, doubting at {w}x{h}')
            check(f'phone at {w}x{h}: a place to doubt can be reached', await bea.reachable('#pm-ph-line .pm-slot[data-slot="14"]'))
            await bea.shot(f'layout-phone-doubt-{w}x{h}')
        await bea.device(390, 664, touch=True)
        await bea.tap_on('#pm-ph-pass')
        await ada.until("PM.inspect().v.phase === 'reveal'", 3)
        check('with the answer a long line is scrolled to where the film belonged', await ada.js(in_sight + "('.is-answer')"))
        for w, h, side in sizes:
            await ada.device(w, h, touch=True, landscape=side)
            await settled(ada)
            await inside(ada, ['#pm-ph-playh', '#pm-ph-answer', '#pm-ph-next'], f'phone, the answer at {w}x{h}')
            await ada.shot(f'layout-phone-reveal-{w}x{h}')
        for p in (tv, ada, bea):
            check(f'no errors ({p.name})', p.errors, [])
    finally:
        await br.end()


async def layouts():
    await asyncio.gather(layouts_ten(), layouts_small(), layouts_phone())


# ── Music videos ──────────────────────────────────────────────────────────

def songs(n=40, first=1960):
    """Songs made up for the test: one a year, each with a video id."""
    return [{'id': f'yv{i:02d}', 'y': first + i, 't': f'Song {first + i}', 'by': f'Singer {i}', 'd': 200, 'k': 20, 'v': f'v{i:02d}'}
            for i in range(n)]


# Stands in for YouTube's player: an empty frame where YouTube's would be,
# that says what a player says. __yt.how[id] (or how['*']) is what becomes of
# a video: 'play', 'error' (not to be played here), 'block' (refused its
# sound, and says so), 'silent' (refused, and says nothing).
TUBE = r"""
window.__yt = { players: [], log: [], how: {}, made: 0 };
window.__YT = { Player: function (id, opts) {
  const self = this;
  const frame = document.createElement('iframe');
  frame.id = id;
  document.getElementById(id).replaceWith(frame);
  Object.assign(self, { opts, state: -1, t: 0, d: 0, id: null, muted: false });
  const tell = (s) => { self.state = s; __yt.log.push(['state', s, self.id]); opts.events.onStateChange({ data: s }); };
  setInterval(() => {
    if (self.state !== 1) return;
    self.t += 0.1;
    if (self.d && self.t >= self.d) { self.t = self.d; tell(0); }
  }, 100);
  self.loadVideoById = (v) => {
    self.id = v; self.t = 0; self.d = 200;
    __yt.log.push(['load', v, getComputedStyle(document.getElementById('pm-ytbox')).visibility]);
    const how = __yt.how[v] || __yt.how['*'] || 'play';
    setTimeout(() => {
      if (self.id !== v) return;
      if (how === 'error') opts.events.onError({ data: 150 });
      else if (how === 'block') { tell(-1); opts.events.onAutoplayBlocked({}); }
      else if (how === 'silent') tell(-1);
      else { tell(3); setTimeout(() => { if (self.id === v) tell(1); }, 40); }
    }, 30);
  };
  self.playVideo = () => { __yt.log.push(['play', self.id, getComputedStyle(document.getElementById('pm-ytbox')).visibility]); if (self.id) { if (self.state === 0) self.t = 0; tell(1); } };
  self.pauseVideo = () => { __yt.log.push(['pause', self.id]); if (self.state === 1 || self.state === 3) tell(2); };
  self.stopVideo = () => { __yt.log.push(['stop', self.id]); self.id = null; self.state = -1; };
  self.seekTo = (s) => { self.t = s; };
  self.getCurrentTime = () => self.t;
  self.getDuration = () => self.d;
  self.getPlayerState = () => self.state;
  self.mute = () => { self.muted = true; };
  self.unMute = () => { self.muted = false; };
  __yt.players.push(self);
  __yt.made++;
  setTimeout(() => opts.events.onReady({ target: self }), 20);
} };
"""

# Whether two boxes on the page share any room.
OVERLAP = """((a, b) => { const x = document.querySelector(a).getBoundingClientRect(), y = document.querySelector(b).getBoundingClientRect();
  return x.width > 0 && y.width > 0 && x.left < y.right - 0.5 && y.left < x.right - 0.5 && x.top < y.bottom - 0.5 && y.top < x.bottom - 0.5; })"""
# What is on top at the middle of YouTube's player.
ON_TOP = """(() => { const f = document.querySelector('#pm-ytbox iframe'), r = f.getBoundingClientRect();
  const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return hit === f ? 'the player' : (hit ? hit.id || hit.tagName : 'nothing'); })()"""
PLAYER_SEEN = "(b => !b.hidden && getComputedStyle(b).visibility === 'visible' && b.getClientRects().length > 0)(document.getElementById('pm-ytbox'))"


async def music_screen(br, settings=None, lang='en', w=1440, h=900, before=None):
    tv = await big_screen(br, lang=lang, settings=dict({'what': 'music', 'goal': 5, 'tickets': 2, 'clip': 30, 'doubtSec': 20}, **(settings or {})),
                          cards=songs(), w=w, h=h, pre=TUBE, before=before)
    await tv.js("(PM.test.YT = window.__YT, 1)")
    return tv


async def music():
    br = await Browser().start()
    try:
        # the choice, in Settings
        tv = await big_screen(br, pre=TUBE)
        await tv.js("(PM.test.YT = window.__YT, PM.test.cards = null, 1)")
        check('a game is of film trailers unless chosen', [(await tv.state())['settings']['what'], await tv.shown('#pm-yt-terms')], ['films', False])
        await tv.click_on('#pm-setbtn2')
        check('Settings ask what is shown', await tv.js("[...document.querySelectorAll('#pm-set-what label')].map(l => l.textContent)"), ['Film trailers', 'Music videos'])
        n_films = await tv.js("PM_DECK.count(PM.inspect().settings)")
        check('and say how many films there are to draw from', await tv.text('#pm-set-count'), f'{n_films} films to draw from')
        await tv.click_on('#pm-settings label[for="pm-what-music"]')
        check('music videos chosen: the game is told at once', await tv.until("PM.inspect().settings.what === 'music'", 3))
        n_songs = await tv.js("PM_MUSIC.count(PM.inspect().settings)")
        check('the settings then speak of songs', await tv.js("['#pm-set-goal', '#pm-set-pool', '#pm-set-clip'].map(s => document.querySelector(s + ' legend').textContent)"),
              ['Songs in a line to win', 'The songs', 'How much of a video is shown first'])
        check('with the songs to draw from', await tv.text('#pm-set-count'), f'{n_songs} songs to draw from')
        check('and nothing of horror films', await tv.shown('#pm-set-horror'), False)
        check('the choice stays marked, and in hand', await tv.js("(i => [i.value, document.activeElement === i])(document.querySelector('#pm-settings input[name=\"pm-what\"]:checked'))"), ['music', True])
        check('the whole of a video can be shown', await tv.js("[...document.querySelectorAll('#pm-set-clip label')].map(l => l.textContent)"), ['30 s', '60 s', '90 s', 'All of it'])
        await tv.click_on('#pm-settings [data-close]')
        check('the waiting room says so', [await tv.text('#pm-setsum'), await tv.js("document.getElementById('pm-lobby-what-music').checked")], ['First to 10 songs · 2 tickets each · The best known', True])
        check('and where the videos are from', await tv.text('.pm-credit'), 'The music videos are played in YouTube’s own player; the songs and their years are Wikidata’s.')
        check('with YouTube’s terms and Google’s privacy policy to read', await tv.js(
            "(p => [p.hidden, p.textContent.replace(/\\s+/g, ' ').trim(), [...p.querySelectorAll('a')].map(a => a.href)])(document.getElementById('pm-yt-terms'))"),
            [False, 'YouTube’s Terms of Service and Google’s Privacy Policy apply to the player.',
             ['https://www.youtube.com/t/terms', 'https://policies.google.com/privacy']])
        check('YouTube’s player is not asked for before a video is shown', await tv.js("[__yt.made, !!document.querySelector('script[src*=\"youtube\"]'), !!document.querySelector('#pm-ytbox iframe')]"), [0, False, False])
        await tv.shot('music-lobby')
        await tv.click_on('#pm-setbtn2')
        await tv.click_on('#pm-settings label[for="pm-what-films"]')
        check('and back to trailers', [await tv.until("PM.inspect().settings.what === 'films'", 3), await tv.text('#pm-set-count'), await tv.shown('#pm-set-horror')],
              [True, f'{n_films} films to draw from', True])
        await tv.click_on('#pm-settings [data-close]')
        check('the waiting room follows', [await tv.text('#pm-setsum'), await tv.shown('#pm-yt-terms')], ['First to 10 films · 2 tickets each · The best known', False])
        await br.close(tv)

        # a game of songs at the screen
        tv = await music_screen(br)
        await add_local(tv, 'Anna')
        await tv.click_on('#pm-start')
        check('a game of music videos starts', await tv.until("PM.inspect().phase === 'watch'", 5))
        check('the song’s video plays', await playing(tv))
        s = await tv.state()
        card = s['cur']['card']
        check('in YouTube’s player, made once', [s['video']['kind'], await tv.js("__yt.made"), await tv.js("__yt.players[0].id")], ['yt', 1, card['id'][1:]])
        check('asked of YouTube’s address without cookies, and told this page', await tv.js(
            "(o => [o.host, o.playerVars.origin === location.origin, o.playerVars.controls === undefined])(__yt.players[0].opts)"), ['https://www.youtube-nocookie.com', True, True])
        check('the player was in sight when it was asked to play', await tv.js("__yt.log.find(e => e[0] === 'load')"), ['load', card['id'][1:], 'visible'])
        check('the player is seen, the trailers’ video is not', [await tv.js(PLAYER_SEEN), await tv.shown('#pm-video'), await tv.shown('#pm-curtain')], [True, False, False])
        check('nothing lies on the player', await tv.js(ON_TOP), 'the player')
        check('the buttons are under it, not on it', [await tv.js(OVERLAP + "('#pm-ctl', '#pm-ytbox iframe')"), await tv.shown('#pm-playbtn')], [False, True])
        r = await tv.rect('#pm-ytbox iframe')
        check('the player has the shape of a screen, and room', [abs(r[2] / r[3] - 16 / 9) < 0.02, r[2] >= 480 and r[3] >= 270], [True, True])
        check('what to do is said of a song', await tv.text('#pm-turn-lead'), 'Where does the song belong? Choose a place in the line, then “Place it”.')
        check('nothing on the page says the song on show', await tv.js(
            f"document.getElementById('pm-tv').innerText.includes('Song {card['y']}') || document.getElementById('pm-tv').innerText.includes('Singer')"), False)
        check('the status', await tv.text('#pm-status'), 'Round 1 · first to 5 songs')
        await tv.shot('music-watch')

        # paused and played; sound off
        await tv.key(' ', code='Space', vk=32, text=' ')
        check('the space bar pauses the video', [await tv.until("PM.inspect().video.state === 'paused'", 3), await tv.js("__yt.players[0].state")], [True, 2])
        check('and the player stays in sight, with nothing on it', [await tv.js(PLAYER_SEEN), await tv.shown('#pm-curtain'), await tv.js(ON_TOP)], [True, False, 'the player'])
        await tv.key(' ', code='Space', vk=32, text=' ')
        check('and plays it', await playing(tv, 3))
        await tv.click_on('#pm-mutebtn')
        check('the sound goes off in the player', await tv.until("__yt.players[0].muted === true", 2))
        await tv.click_on('#pm-mutebtn')
        check('and on', await tv.until("__yt.players[0].muted === false", 2))

        # Help or Settings over the page: the player is not to lie under them
        await tv.click_on('#pm-helpbtn')
        check('Help opened over the page: the video is paused and the player out of sight',
              [await tv.until("PM.inspect().video.state === 'paused'", 3), await tv.js("__yt.players[0].state"), await tv.js(PLAYER_SEEN)], [True, 2, False])
        plays = "__yt.log.filter((e) => e[0] === 'play').length"
        n = await tv.js(plays)
        await tv.js("(__yt.players[0].t = 5, PM.test.tube().restart(), 1)")     # (as the first phone in may ask)
        check('started again meanwhile it waits', await tv.js(LATER.format(f"[{plays}, __yt.players[0].state]")), [n, 2])
        await tv.click_on('#pm-help [data-close]')
        check('closed: it plays on, in sight, from where it was put', [await playing(tv, 3), await tv.js(PLAYER_SEEN), await tv.js(ON_TOP), await tv.js("__yt.players[0].t < 4")], [True, True, 'the player', True])
        # (the button that opened Help has the keyboard again: a space bar there would press it)
        await tv.js("(document.activeElement && document.activeElement.blur(), 1)")
        await tv.key(' ', code='Space', vk=32, text=' ')
        await tv.until("PM.inspect().video.state === 'paused'", 3)
        await tv.click_on('#pm-setbtn')
        check('Settings opened: the player is out of sight', [await tv.js("document.getElementById('pm-settings').open"), await tv.js(PLAYER_SEEN)], [True, False])
        await tv.click_on('#pm-settings [data-close]')
        check('a video paused by hand stays paused when Settings have been open', [(await tv.state())['video']['state'], await tv.js(PLAYER_SEEN)], ['paused', True])
        await tv.js("(document.activeElement && document.activeElement.blur(), 1)")
        await tv.key(' ', code='Space', vk=32, text=' ')
        check('and plays when asked', await playing(tv, 3))
        await tv.key(' ', code='Space', vk=32, text=' ')
        await tv.until("PM.inspect().video.state === 'paused'", 3)
        await tv.click_on('#pm-setbtn')
        await tv.js("(PM.test.tube().restart(), 1)")     # (as the first phone in may ask)
        still = await tv.js(LATER.format("__yt.players[0].state"))
        await tv.click_on('#pm-settings [data-close]')
        check('asked for from a phone while Settings are open, it waits, and plays when they are closed', [still, await playing(tv, 3)], [2, True])

        # stopped at the time set
        check('the video may play for the 30 seconds set', (await tv.state())['video']['limit'], 30)
        await tv.js("(__yt.players[0].t = 29.6, 1)")
        check('and stops there', await tv.until("PM.inspect().video.state === 'held'", 4))
        check('paused in the player, which goes out of sight behind the page’s words',
              [await tv.js("__yt.players[0].state"), await tv.js(PLAYER_SEEN), await tv.shown('#pm-curtain'), await tv.text('#pm-curtain-text')],
              [2, False, True, 'Where does it belong?'])
        await tv.shot('music-held')
        await tv.click_on('#pm-curtain-btn')
        check('watched again from the start', [await playing(tv, 3), await tv.js("__yt.players[0].t < 2"), await tv.js(PLAYER_SEEN), await tv.shown('#pm-curtain')], [True, True, True, False])
        check('the player was back in sight before it was asked to play', await tv.js("__yt.log.filter(e => e[0] === 'play').pop()"), ['play', card['id'][1:], 'visible'])
        await tv.js("(__yt.players[0].t = 29.8, 1)")
        await tv.until("PM.inspect().video.state === 'held'", 4)

        # placed: the answer, under the picture
        t0 = await turn(tv)
        await place_here(tv, t0['right'], t0['y'])
        check('the song is placed and the answer shown', await tv.until("PM.inspect().phase === 'reveal'", 3))
        i = int(card['id'][2:])
        check('the year, the song and who sings it', [await tv.text('#pm-answer-year'), await tv.text('#pm-answer-title'), await tv.text('#pm-answer-sv')],
              [str(card['y']), f'Song {card["y"]}', f'Singer {i}'])
        check('the rest of the video plays with the answer', [await playing(tv, 3), await tv.js(PLAYER_SEEN), await tv.shown('#pm-curtain')], [True, True, False])
        check('the answer is under the player, not on it', [await tv.js(OVERLAP + "('#pm-answer', '#pm-ytbox iframe')"), await tv.js(OVERLAP + "('#pm-ctl', '#pm-ytbox iframe')"),
                                                            await tv.js(OVERLAP + "('#pm-answer', '#pm-ctl')"), await tv.js(ON_TOP)], [False, False, False, 'the player'])
        check('and inside the stage', await tv.js("""(() => { const s = document.getElementById('pm-stage').getBoundingClientRect();
          return ['pm-answer', 'pm-ctl', 'pm-answer-title'].every(id => { const r = document.getElementById(id).getBoundingClientRect(); return r.left >= s.left - 1 && r.right <= s.right + 1 && r.top >= s.top - 1 && r.bottom <= s.bottom + 1; }); })()"""))
        check('said of a song', (await tv.text('#pm-turn-lead')).startswith('Right! The song joins the line.'))
        check('the line shows the song, and who sings it where it is pointed at', await tv.js(
            f"[...document.querySelectorAll('#pm-line .pm-card-film')].some(c => c.title === 'Singer {i}: Song {card['y']} ({card['y']})')"))
        await tv.js("(__yt.players[0].t = 45, 1)")
        await asyncio.sleep(0.5)
        check('past the time set the video plays on', (await tv.state())['video']['state'], 'playing')
        check('the button says a song is next', await tv.text('#pm-next'), 'Next song')
        await tv.shot('music-reveal')

        # the next song; one YouTube will not play here; one refused its sound
        s = await tv.state()
        up = await tv.js("PM.test.tv().m.deck.slice(-4).reverse().map(c => c.v)")
        await tv.js(f"(__yt.how[{json.dumps(up[1])}] = 'error', __yt.how[{json.dumps(up[2])}] = 'block', __yt.how[{json.dumps(up[3])}] = 'silent', PM.test.blockMs = 400, 1)")
        await tv.click_on('#pm-next')
        check('the next song plays in the same player', [await tv.until(f"PM.inspect().video.state === 'playing' && __yt.players[0].id === {json.dumps(up[0])}", 5), await tv.js("__yt.made")], [True, 1])
        t1 = await turn(tv)
        await place_here(tv, t1['right'])
        await tv.until("PM.inspect().phase === 'reveal'", 3)
        before = await tv.state()
        await tv.click_on('#pm-next')
        check('a video YouTube will not play here is passed over: the one after it is shown',
              await tv.until(f"__yt.players[0].id === {json.dumps(up[2])} && PM.inspect().cur.card.id === {json.dumps('y' + up[2])}", 5))
        after = await tv.state()
        check('at no cost', [p['tickets'] for p in after['players']], [p['tickets'] for p in before['players']])
        check('a video refused its sound: the page says so, with a button', [await tv.until("PM.inspect().video.state === 'blocked'", 4),
              await tv.text('#pm-curtain-text'), await tv.text('#pm-curtain-btn'), await tv.js(PLAYER_SEEN)],
              [True, 'The browser wants a press before it plays sound.', 'Play', False])
        await tv.click_on('#pm-curtain-btn')
        check('pressed, it plays, in sight', [await playing(tv, 3), await tv.js(PLAYER_SEEN), await tv.js("__yt.log.filter(e => e[0] === 'play').pop()[2]")], [True, True, 'visible'])
        t2 = await turn(tv)
        await place_here(tv, t2['wrong'])
        await tv.until("PM.inspect().phase === 'reveal'", 3)
        check('a song put wrong', await tv.text('#pm-turn-lead'), 'Wrong. No one gets the song.')
        await tv.click_on('#pm-next')
        check('a video that neither plays nor says why: the button comes by itself', await tv.until("PM.inspect().video.state === 'blocked'", 4))
        await tv.click_on('#pm-curtain-btn')
        check('and it plays', await playing(tv, 3))

        # the end
        await tv.click_on('#pm-endbtn')
        check('the game ended: the video is stopped', [await tv.until("PM.inspect().phase === 'over'", 3), await tv.js("__yt.log.some(e => e[0] === 'stop')"), await tv.js("__yt.players[0].state")], [True, True, -1])
        shown = (await tv.state())['shown']
        check('the end says how many songs', [await tv.text('#pm-over-lead'), 'songs' in await tv.text('#pm-over-list')], [f'{shown} songs were played.', True])
        check('no errors (music)', tv.errors, [])
        await br.close(tv)

        # the whole of a video; Swedish
        tv = await music_screen(br, settings={'clip': 0}, lang='sv')
        await add_local(tv, 'Anna')
        await tv.click_on('#pm-start')
        await playing(tv)
        check('with all of a video chosen there is no limit', await tv.js("PM.inspect().video.limit === Infinity"))
        await tv.js("(__yt.players[0].t = 199.5, 1)")
        check('a video at its end, the song not placed: it can be watched again',
              [await tv.until("PM.inspect().video.state === 'ended'", 4), await tv.text('#pm-curtain-btn'), await tv.js(PLAYER_SEEN)], [True, 'Se den igen', False])
        check('in Swedish a game of songs speaks of låtar', [await tv.text('#pm-turn-lead'), await tv.text('#pm-status')],
              ['Var hör låten hemma? Välj en plats i raden och sedan ”Placera”.', 'Runda 1 · först till 5 låtar'])
        w = await tv.js("[PM.test.words(), PM.test.songWords()]")
        check('every word of a game of songs stands for one of a game of films, in both languages',
              [sorted(k for k in w[1]['en'] if k not in w[0]['en']), sorted(w[1]['en']) == sorted(w[1]['sv'])], [[], True])
        check('and none says film or trailer', [k for lang in ('en', 'sv') for k, v in w[1][lang].items() if 'film' in v.lower() or 'trail' in v.lower()], [])
        check('and none was left untranslated', [k for k in w[1]['en'] if w[1]['en'][k] == w[1]['sv'][k]], [])
        await tv.click_on('#pm-helpbtn')
        check('Help tells of the music videos', await tv.js("[...document.querySelectorAll('#pm-help-body h3')].map(h => h.textContent).includes('Musikvideor')"))
        check('no errors (music, Swedish)', tv.errors, [])
        await br.close(tv)

        # YouTube's player cannot be had
        tv = await music_screen(br)
        await tv.js("(PM.test.YT = null, 1)")
        await tv.call('Network.enable')
        await tv.call('Network.setBlockedURLs', {'urls': ['*youtube.com/*', '*youtube-nocookie.com/*']})
        await add_local(tv, 'Anna')
        await tv.click_on('#pm-start')
        check('YouTube out of reach: the game gives up after a few songs and says so',
              [await tv.until("PM.inspect().video.state === 'failed'", 15), await tv.text('#pm-curtain-text')],
              [True, 'No video can be reached. Is the internet there, and is YouTube let through?'])
        check('no ticket was spent meanwhile', [p['tickets'] for p in (await tv.state())['players']], [2])
        await br.close(tv)

        # with phones: the words on the phone
        tv = await music_screen(br)
        ada = await join(br, tv, 'Ada', by='paste')
        bea = await join(br, tv, 'Bea', by='paste')
        await tv.until("PM.inspect().players.filter(p => p.name).length === 2", 5)
        await tv.click_on('#pm-start')
        await tv.until("PM.inspect().phase === 'watch'", 5)
        await playing(tv)
        s = await tv.state()
        on, off = (ada, bea) if s['cur']['who'] == (await ada.js("PM.inspect().pid")) else (bea, ada)
        check('the phone on turn is asked about a song', await on.until("document.getElementById('pm-ph-playlead').textContent === 'Watch the video on the big screen. Where does the song belong in your line?'", 4))
        check('the other is told to watch the video', await off.until("document.getElementById('pm-ph-playlead').textContent === 'Watch the video on the big screen.'", 4))
        check('a phone is told it is a game of music videos', await on.js("PM.inspect().v.what"), 'music')
        card = s['cur']['card']
        await on.tap_on('#pm-ph-line .pm-slot[data-slot="0"]')
        await on.tap_on('#pm-ph-lock')
        await off.until("PM.inspect().v.phase === 'doubt'", 4)
        await off.tap_on('#pm-ph-pass')
        check('the answer comes', await everyone_sees([on, off], "PM.inspect().v.phase === 'reveal'", 5))
        check('the phone says the year, who sings and the song', [await on.text('#pm-ph-answer-year'), await on.text('#pm-ph-answer-title')],
              [str(card['y']), f"Singer {int(card['id'][2:])}: Song {card['y']}"])
        await on.shot('music-phone-answer')

        # the panel that lets a phone back in lies over the picture's corner
        await playing(tv, 5)
        await tv.click_on('#pm-letin')
        check('a phone let back in during a video: the panel is not laid over the player',
              [await tv.shown('#pm-rejoin'), await tv.until("PM.inspect().video.state === 'paused'", 3), await tv.js(PLAYER_SEEN)], [True, True, False])
        await tv.click_on('#pm-rejoin-close')
        check('the panel closed: the video plays on, in sight', [await playing(tv, 3), await tv.js(PLAYER_SEEN)], [True, True])

        # the stage in smaller windows
        for w, h in ((1024, 640), (800, 500), (700, 900)):
            await tv.device(w, h, touch=False, dpr=1)
            await asyncio.sleep(0.2)
            r = await tv.rect('#pm-ytbox iframe')
            check(f'big screen at {w}x{h}: the player keeps its shape and is no smaller than YouTube asks',
                  [abs(r[2] / r[3] - 16 / 9) < 0.03, r[2] >= 200 and r[3] >= 200], [True, True])
            check(f'big screen at {w}x{h}: the answer and the buttons are off the player and on the page',
                  [await tv.js(OVERLAP + "('#pm-answer', '#pm-ytbox iframe')"), await tv.js(OVERLAP + "('#pm-ctl', '#pm-ytbox iframe')"),
                   await tv.reachable('#pm-playbtn'), await tv.js("document.documentElement.scrollWidth <= innerWidth + 1")], [False, False, True, True])
            await tv.shot(f'music-reveal-{w}x{h}')
        for p in (tv, ada, bea):
            check(f'no errors ({p.name}, music)', p.errors, [])
    finally:
        await br.end()


# ── The look ──────────────────────────────────────────────────────────────

# Everything of the page's that shares room with YouTube's player, whether or
# not it lets the pointer through: every element laid out and in sight that
# is neither the player nor around it, and what a pointer meets at 25 places
# over the player.
ON_PLAYER = """(() => { const f = document.querySelector('#pm-ytbox iframe'), r = f.getBoundingClientRect(), found = [];
  const said = (e) => e.id ? '#' + e.id : (typeof e.className === 'string' && e.className ? '.' + e.className.split(' ')[0] : e.tagName.toLowerCase());
  for (const e of document.querySelectorAll('body *')) {
    if (e === f || e.contains(f)) continue;
    const s = getComputedStyle(e);
    if (s.display === 'none' || s.visibility !== 'visible') continue;
    for (const b of e.getClientRects()) {
      if (b.width > 0 && b.height > 0 && b.left < r.right - 0.5 && r.left < b.right - 0.5 && b.top < r.bottom - 0.5 && r.top < b.bottom - 0.5) { found.push(said(e)); break; }
    }
  }
  for (let i = 0; i < 5; i++) for (let j = 0; j < 5; j++) {
    const hit = document.elementFromPoint(r.left + r.width * (i + 0.5) / 5, r.top + r.height * (j + 0.5) / 5);
    if (hit !== f) found.push('at ' + i + ',' + j + ': ' + (hit ? said(hit) : 'nothing'));
  }
  return found; })()"""
# Where the parts of the house are, seen from the stage: the pelmet, the two
# wings and the apron.
HOUSE = """(() => { const st = document.getElementById('pm-stage').getBoundingClientRect();
  return ['.pm-pelmet', '.pm-wing-l', '.pm-wing-r', '.pm-apron'].map((q) => { const e = document.querySelector(q), r = e.getBoundingClientRect();
    if (!e.getClientRects().length || r.width < 1 || r.height < 1) return 'away';
    return r.bottom <= st.top + 0.5 ? 'above' : r.top >= st.bottom - 0.5 ? 'below' : r.right <= st.left + 0.5 ? 'left' : r.left >= st.right - 0.5 ? 'right' : 'on the stage'; }); })()"""
AROUND = ['above', 'left', 'right', 'below']
# The curtain's two halves: drawn over the whole picture, parted off it, or between.
DRAPES = """(() => { const d = document.getElementById('pm-drapes'), p = document.getElementById('pm-pic').getBoundingClientRect();
  if (getComputedStyle(d).display === 'none') return 'away';
  const l = d.querySelector('.pm-drape-l').getBoundingClientRect(), r = d.querySelector('.pm-drape-r').getBoundingClientRect();
  if (l.right <= p.left + 1 && r.left >= p.right - 1) return 'parted';
  if (l.left <= p.left + 1 && r.right >= p.right - 1 && l.right >= r.left - 1 && l.top <= p.top + 1 && l.bottom >= p.bottom - 1) return 'drawn';
  return 'moving'; })()"""
VELVET = "getComputedStyle(document.getElementById('pm-tv')).getPropertyValue('--pm-velvet').trim()"
BULBS = "(s => [s.animationName, s.animationPlayState, s.animationDuration])(getComputedStyle(document.querySelector('.pm-bar'), '::before'))"
MOOD = "document.getElementById('pm-tv').dataset.mood"


async def look():
    br = await Browser().start()
    try:
        # a cinema, for films
        tv = await big_screen(br, settings={'goal': 5, 'tickets': 2, 'clip': 30, 'doubtSec': 8})
        await tv.js("(PM.test.holdClock = true, 1)")
        check('a game of films is dressed as a cinema', await tv.js("document.documentElement.dataset.pmWhat"), 'films')
        red = await tv.js(VELVET)
        bulbs = await tv.js(BULBS)
        check('the sign’s bulbs run', bulbs[:2], ['pm-bulbs', 'running'])
        check('nothing is thrown, and the sign is at rest', [await tv.js("document.getElementById('pm-confetti').childElementCount"), await tv.js(MOOD)], [0, ''])
        await add_local(tv, 'Anna')
        await add_local(tv, 'Bo')
        await tv.js(REFUSE_ONCE)
        await tv.click_on('#pm-start')
        await tv.until("PM.inspect().video.state === 'blocked'", 10)
        check('before a trailer plays the curtain is drawn over the picture', [await tv.js("document.getElementById('pm-drapes').dataset.drawn"), await tv.js(DRAPES)], ['true', 'drawn'])
        check('the page’s words are on it, and its button can be pressed', [await tv.shown('#pm-curtain-text'), await tv.reachable('#pm-curtain-btn')], [True, True])
        check('the house is around the picture, no part of it on the picture', await tv.js(HOUSE), AROUND)
        r = await tv.rect('#pm-stage')
        h = await tv.rect('#pm-house')
        check('the picture keeps its shape, with room', [abs(r[2] / r[3] - 16 / 9) < 0.02, r[2] >= 640], [True, True])
        check('the house is on the page', [h[0] >= 0, h[0] + h[2] <= 1440, await tv.js("document.documentElement.scrollWidth <= innerWidth + 1")], [True, True, True])
        await tv.click_on('#pm-curtain-btn')
        await playing(tv)
        check('the trailer plays: the curtain parts', [await tv.js("document.getElementById('pm-drapes').dataset.drawn"), await tv.until(DRAPES + " === 'parted'", 3)], ['false', True])
        check('and the picture is the trailer’s', await tv.js("""(() => { const p = document.getElementById('pm-pic').getBoundingClientRect();
          return [0.1, 0.5, 0.9].every(x => document.elementFromPoint(p.left + p.width * x, p.top + p.height / 2) === document.getElementById('pm-video')); })()"""))
        await tv.shot('look-films')
        await tv.js(TO_LIMIT)
        await tv.until("PM.inspect().video.state === 'held'", 10)
        check('a trailer held before its end: the curtain is drawn again', [await tv.js("document.getElementById('pm-drapes').dataset.drawn"), await tv.until(DRAPES + " === 'drawn'", 3)], ['true', True])
        t0 = await turn(tv)
        await place_here(tv, t0['right'])
        await tv.until("PM.inspect().phase === 'doubt'", 3)
        check('while the others may doubt, the sign is at rest', await tv.js(MOOD), '')
        await tv.click_on('#pm-reveal')
        await tv.until("PM.inspect().phase === 'reveal'", 5)
        fast = await tv.js(BULBS)
        check('a film placed right: the sign says so, its bulbs running faster', [await tv.js(MOOD), fast[1], float(fast[2][:-1]) < float(bulbs[2][:-1])], ['right', 'running', True])
        check('the film in the line is marked right', await tv.js("document.querySelectorAll('#pm-line .pm-card-right').length"), 1)
        check('and the curtain parts for the rest of the trailer', await tv.until(DRAPES + " === 'parted'", 3))
        await tv.click_on('#pm-next')
        await tv.until("PM.inspect().phase === 'watch' && PM.inspect().film === 2", 5)
        check('the next trailer: the sign is at rest again', await tv.js(MOOD), '')
        await playing(tv)
        t1 = await turn(tv)
        await place_here(tv, t1['wrong'])
        await tv.until("PM.inspect().phase === 'doubt'", 3)
        await tv.click_on('#pm-reveal')
        await tv.until("PM.inspect().phase === 'reveal'", 5)
        check('a film placed wrong: the sign’s bulbs stand still', [await tv.js(MOOD), (await tv.js(BULBS))[1]], ['wrong', 'paused'])
        await tv.shot('look-films-wrong')

        # the end
        await tv.click_on('#pm-endbtn')
        await tv.until("PM.inspect().phase === 'over'", 3)
        s = await tv.state()
        winners = [p['color'] for p in s['players'] if p['id'] in s['winners']]
        check('the end: paper is thrown, in the winners’ colours and gold', await tv.js(
            "(b => [b.childElementCount, [...new Set([...b.children].map(i => i.style.getPropertyValue('--c')))].sort()])(document.getElementById('pm-confetti'))"),
            [44, sorted(set(winners + ['#f2c14e', '#fff3d0']))])
        check('it falls', await tv.js("(s => [s.animationName, s.pointerEvents])(getComputedStyle(document.querySelector('#pm-confetti i')))"), ['pm-fall', 'none'])
        await tv.js("(PM.test.sync(), PM.test.sync(), 1)")
        check('the end drawn again: no more paper is thrown', await tv.js("document.getElementById('pm-confetti').childElementCount"), 44)
        check('and is in nobody’s way', [await tv.reachable('#pm-again'), await tv.reachable('#pm-tolobby'), await tv.js(MOOD),
                                         await tv.js("document.documentElement.scrollWidth <= innerWidth + 1")], [True, True, 'over', True])
        check('the winner’s row is marked', await tv.js("document.querySelectorAll('#pm-over-list .is-winner').length"), len(winners))
        await tv.shot('look-over')
        await tv.call('Emulation.setEmulatedMedia', {'features': [{'name': 'prefers-reduced-motion', 'value': 'reduce'}]})
        check('for someone who has asked for less movement: no paper, bulbs that stand still, a curtain that does not slide',
              [await tv.js("getComputedStyle(document.getElementById('pm-confetti')).display"), (await tv.js(BULBS))[0],
               await tv.js("getComputedStyle(document.querySelector('.pm-drape')).transitionDuration")], ['none', 'none', '0s'])
        await tv.call('Emulation.setEmulatedMedia', {'features': []})
        await tv.click_on('#pm-again')
        await tv.until("PM.inspect().phase === 'watch'", 5)
        check('a new game: the paper is gone, the sign at rest', [await tv.js("document.getElementById('pm-confetti').childElementCount"), await tv.js(MOOD)], [0, ''])
        await playing(tv)
        await tv.until(DRAPES + " === 'parted'", 3)

        # the house in windows of other sizes
        for w, h, want in ((1920, 1080, AROUND), (1280, 720, AROUND), (1024, 768, AROUND), (820, 1180, ['away'] * 4), (800, 500, ['away'] * 4), (390, 664, ['away'] * 4)):
            await tv.device(w, h, touch=False, dpr=1)
            # (the clip is twenty seconds long: on a slow machine it would end on the way)
            await tv.js("(document.getElementById('pm-video').currentTime = 1, 1)")
            if (await tv.state())['video']['state'] != 'playing':
                await tv.js("(document.getElementById('pm-curtain-btn').click(), 1)")
                await playing(tv, 4)
            await settled(tv)
            await tv.until(DRAPES + " !== 'moving'", 3)
            r = await tv.rect('#pm-stage')
            check(f'big screen at {w}x{h}: the house is {"around the picture" if want == AROUND else "left out, the picture has the room"}',
                  [await tv.js(HOUSE), abs(r[2] / r[3] - 16 / 9) < 0.03, r[0] >= -0.5 and r[0] + r[2] <= w + 0.5, await tv.js("document.documentElement.scrollWidth <= innerWidth + 1")],
                  [want, True, True, True])
            check(f'big screen at {w}x{h}: the curtain is off the picture while the trailer plays', await tv.js(DRAPES), 'parted')
        await tv.device(1440, 900, touch=False, dpr=1)

        # the theme: lights up and down
        seen = {}
        for theme in ('light', 'dark'):
            await tv.js(f"(document.documentElement.dataset.theme = {json.dumps(theme)}, 1)")
            seen[theme] = await tv.js("(s => [s.backgroundColor, s.color])(getComputedStyle(document.getElementById('pm-turn')))")
        check('the house has its colours with the lights up and with them down', seen['light'] != seen['dark'], True)
        check('no errors (the look, films)', tv.errors, [])
        await br.close(tv)

        # a stage, for music; nothing of it may lie on YouTube's player
        tv = await music_screen(br)
        check('a game of music videos is dressed as a stage', await tv.js("document.documentElement.dataset.pmWhat"), 'music')
        check('in colours of its own', [await tv.js(VELVET) != red, bool(red)], [True, True])
        await add_local(tv, 'Anna')
        await tv.click_on('#pm-start')
        await playing(tv)
        check('the video plays: the curtain is not there at all', [await tv.js(PLAYER_SEEN), await tv.js(DRAPES)], [True, 'away'])
        check('the house is around the stage', await tv.js(HOUSE), AROUND)
        check('nothing of the page’s shares any room with the player', await tv.js(ON_PLAYER), [])
        await tv.js("""(() => { const d = document.createElement('div'); d.id = 'veil';
          d.style.cssText = 'position:fixed;inset:0;pointer-events:none;opacity:0'; document.body.append(d); return 1; })()""")
        check('(something unseen laid over it, letting the pointer through, would be found)', await tv.js(ON_PLAYER), ['#veil'])
        await tv.js("(document.getElementById('veil').remove(), 1)")
        await tv.shot('look-music')
        await tv.key(' ', code='Space', vk=32, text=' ')
        await tv.until("PM.inspect().video.state === 'paused'", 3)
        check('paused: still nothing', [await tv.js(PLAYER_SEEN), await tv.js(ON_PLAYER)], [True, []])
        await tv.key(' ', code='Space', vk=32, text=' ')
        await playing(tv, 3)
        await tv.js("(__yt.players[0].t = 29.6, 1)")
        await tv.until("PM.inspect().video.state === 'held'", 4)
        check('stopped at the time set: the player is out of sight and the curtain drawn where it was', [await tv.js(PLAYER_SEEN), await tv.js(DRAPES)], [False, 'drawn'])
        await tv.click_on('#pm-curtain-btn')
        await playing(tv, 3)
        check('watched again: the curtain is gone at once, before the player is asked to play',
              [await tv.js(DRAPES), await tv.js(ON_PLAYER), await tv.js("__yt.log.filter(e => e[0] === 'play').pop()[2]")], ['away', [], 'visible'])
        await tv.js("(__yt.players[0].t = 29.8, 1)")
        await tv.until("PM.inspect().video.state === 'held'", 4)
        t0 = await turn(tv)
        await place_here(tv, t0['right'], t0['y'])
        await tv.until("PM.inspect().phase === 'reveal'", 3)
        await playing(tv, 3)
        check('the answer shown: the sign says right, and nothing is on the player', [await tv.js(MOOD), await tv.js(PLAYER_SEEN), await tv.js(ON_PLAYER)], ['right', True, []])
        for w, h, want in ((1920, 1080, AROUND), (1024, 768, AROUND), (1024, 640, AROUND), (800, 500, ['away'] * 4), (700, 900, ['away'] * 4)):
            await tv.device(w, h, touch=False, dpr=1)
            await asyncio.sleep(0.25)
            r = await tv.rect('#pm-ytbox iframe')
            check(f'big screen at {w}x{h}, music: the house is {"around the stage" if want == AROUND else "left out"}, nothing on the player, which keeps its shape and size',
                  [await tv.js(HOUSE), await tv.js(ON_PLAYER), abs(r[2] / r[3] - 16 / 9) < 0.03, r[2] >= 200 and r[3] >= 200, await tv.js("document.documentElement.scrollWidth <= innerWidth + 1")],
                  [want, [], True, True, True])
        # a line as long as a team's can be, in low windows: the page is scrolled then, and the player is not squeezed
        await tv.device(1440, 900, touch=False, dpr=1)
        await tv.click_on('#pm-next')
        await tv.until("PM.inspect().phase === 'watch'", 3)
        await playing(tv, 4)
        await tv.js("""(() => { const { m } = PM.test.tv(), p = m.players.find((x) => x.id === m.cur.who); p.line = [];
          for (let y = 1930; p.line.length < 45; y += 2) p.line.push({ id: 'l' + y, y, t: 'A song with quite a long title ' + y, by: 'Someone' }); PM.test.sync(); return 1; })()""")
        for w, h in ((1280, 600), (1024, 640), (910, 540)):
            await tv.device(w, h, touch=False, dpr=1)
            await settled(tv)
            r = await tv.rect('#pm-ytbox iframe')
            check(f'forty-five songs at {w}x{h}: nothing on the player, which keeps its shape and size, and the button to place can be scrolled to',
                  [await tv.js(ON_PLAYER), abs(r[2] / r[3] - 16 / 9) < 0.2, r[2] >= 300 and r[3] >= 200, await tv.reachable('#pm-lock')], [[], True, True, True])
            check(f'forty-five songs at {w}x{h}: every year whole on its label', await tv.js(CUT_SHORT + "('#pm-line .pm-card-year')"), [])
            await tv.js("(document.getElementById('pm-game').scrollTop = 0, 1)")
            await tv.shot(f'look-long-{w}x{h}')
        await tv.device(1440, 900, touch=False, dpr=1)
        await tv.click_on('#pm-endbtn')
        await tv.until("PM.inspect().phase === 'over'", 3)
        check('the end of a game of songs: paper, and the player out of sight', [await tv.js("document.getElementById('pm-confetti').childElementCount"), await tv.shown('#pm-ytbox iframe')], [44, False])
        check('no errors (the look, music)', tv.errors, [])
        await br.close(tv)

        # the look follows the choice in Settings, and reaches the phones
        tv = await big_screen(br, pre=TUBE)
        await tv.js("(PM.test.YT = window.__YT, PM.test.cards = null, 1)")
        ada = await join(br, tv, 'Ada', by='paste')
        check('a phone in a game of films has the cinema’s colours', await ada.js("document.documentElement.dataset.pmWhat"), 'films')
        await tv.click_on('#pm-setbtn2')
        await tv.click_on('#pm-settings label[for="pm-what-music"]')
        check('music videos chosen: the look changes at once, Settings with it',
              [await tv.until("document.documentElement.dataset.pmWhat === 'music'", 3), await tv.js(VELVET) != red,
               await tv.js("getComputedStyle(document.getElementById('pm-settings')).getPropertyValue('--pm-velvet').trim()") != red], [True, True, True])
        check('and on the phone', await ada.until("document.documentElement.dataset.pmWhat === 'music'", 4))
        await tv.click_on('#pm-settings label[for="pm-what-films"]')
        check('and back', [await tv.until("document.documentElement.dataset.pmWhat === 'films'", 3), await tv.js(VELVET), await ada.until("document.documentElement.dataset.pmWhat === 'films'", 4)],
              [True, red, True])
        for p in (tv, ada):
            check(f'no errors ({p.name}, the look)', p.errors, [])
    finally:
        await br.end()


# ── A room at the relay: phones in by its code ────────────────────────────

RELAY_PORT = int(os.environ.get('PM_RELAY_PORT', '0'))   # 0: any that is free
HERE = os.path.dirname(os.path.abspath(__file__))


class Relay:
    """The tests' own relay (cyklar/tests/relay-local.mjs), started and
    stopped as the section needs it. Started anew it has forgotten its rooms."""

    def __init__(self, port=RELAY_PORT):
        if not port:
            with socket.socket() as s:
                s.bind(('127.0.0.1', 0))
                port = s.getsockname()[1]
        self.port = port
        self.address = f'ws://127.0.0.1:{port}'
        self.p = None

    def up(self):
        try:
            socket.create_connection(('127.0.0.1', self.port), 0.3).close()
            return True
        except OSError:
            return False

    async def start(self):
        if self.up():
            raise RuntimeError(f'port {self.port} is taken: PM_RELAY_PORT for another')
        self.p = subprocess.Popen(['node', os.path.join(HERE, '..', '..', 'cyklar', 'tests', 'relay-local.mjs'), str(self.port), ORIGIN],
                                  stdout=subprocess.DEVNULL, stderr=subprocess.STDOUT)
        for _ in range(100):
            if self.up():
                return
            await asyncio.sleep(0.05)
        raise RuntimeError('the relay did not start')

    def stop(self):
        if self.p:
            self.p.terminate()
            try:
                self.p.wait(5)
            except subprocess.TimeoutExpired:
                self.p.kill()
            self.p = None


async def join_room(br, code, name, again_of=None, ready=True, w=390, h=664, camera=False):
    """A phone comes in by the room's code: the address in the big screen's
    code, as its camera opens it. One step."""
    ph = await phone(br, name, w=w, h=h, again_of=again_of, camera=camera)
    await ph.go(URL + '#r=' + code)
    if not await ph.until("PM.inspect().connected && PM.inspect().v", 10):
        raise RuntimeError(f'{name}: not in by the code {code}: ' + json.dumps(await ph.js(
            "(s => ({ screen: s.screen, relay: s.relay, lost: s.lost, note: document.getElementById('pm-ph-connote').textContent }))(PM.inspect())")))
    if ready:
        await named(ph, name)
    return ph


# On the big screen: which phones were ever seen out of contact, and the fewest players there were.
WATCH = """(() => {
  window.__away = [];
  window.__fewest = 99;
  setInterval(() => {
    const ps = PM.inspect().players;
    window.__fewest = Math.min(window.__fewest, ps.length);
    for (const p of ps) if (!p.online && !window.__away.includes(p.name)) window.__away.push(p.name);
  }, 20);
  return 1;
})()"""

# A code of the widest letters, and one of narrow ones, in the place of the room's: within its box, and its letters no
# smaller than a size in px.
WIDEST = """((id, least) => {
  const c = document.getElementById(id), keep = c.textContent, out = [];
  for (const s of ['WWWW', 'MWMW', 'JLJL']) { c.textContent = s; out.push(c.scrollWidth <= c.clientWidth + 1 && parseFloat(getComputedStyle(c).fontSize) >= least); }
  c.textContent = keep;
  return out;
})"""

# A connection cut, as a network does it, and found again: by another socket than the one cut.
CUT = "(window.__ws = PM.test.{0}().relay.ws, window.__ws.close(), 1)"
OPEN = "PM.inspect().relay === 'open' && PM.inspect().connected && !PM.inspect().away"
BACK = "!!PM.test.ph().relay && PM.test.ph().relay.ws !== window.__ws && " + OPEN
TV_BACK = "PM.test.tv().relay.ws !== window.__ws && PM.inspect().relay === 'open'"
# On a phone: every state its end of the relay was seen in.
SEEN = "(window.__seen = [], setInterval(() => { const s = PM.inspect().relay; if (!window.__seen.includes(s)) window.__seen.push(s); }, 5), 1)"
CODE = r'[BCDFGHJKLMNPQRSTVWXZ]{4}'


async def room():
    relay = Relay()
    await relay.start()
    try:
        await room_game(relay)
        await room_more(relay)
    finally:
        relay.stop()


async def room_game(relay):
    br = await Browser(relay=relay.address).start()
    try:
        # ── the big screen ──
        tv = await big_screen(br, granted=True, settings={'goal': 15, 'tickets': 2, 'doubtSec': 20})
        s = await tv.state()
        code = s['room']
        check('a site with a relay: the game opens a room, under four letters with no vowel', [s['way'], s['relay'], bool(re.fullmatch(CODE, code))], ['room', 'open', True])
        check('the big screen\'s code is the page\'s address with the room\'s letters', s['joinUrl'], 'https://kvotab.se/premiar.html#r=' + code)
        check('it is drawn as a code to scan', await tv.js("!!document.querySelector('#pm-qr svg') && !document.getElementById('pm-qr').dataset.num"))
        check('beside it the letters, and where to type them', [await tv.text('#pm-roomcode'), await tv.text('#pm-roomtext'), await tv.shown('#pm-step-code')],
              [code, 'Or go to kvotab.se/premiar on the phone and type the code', True])
        check('no second step, and no camera: none is started, though it was allowed before', [await tv.shown('#pm-step2'), s['cam'], await tv.js("__cam.calls")], [False, 'off', 0])
        check('no numbers on what are no steps', await tv.js("getComputedStyle(document.querySelector('#pm-join .pm-steptext b')).display"), 'none')
        check('under them, the other way in', [await tv.shown('#pm-wayline'), await tv.text('#pm-waybtn'), await tv.text('#pm-waytext')], [True, 'No internet? Join over the Wi-Fi instead', ''])
        check('and what the phones need', await tv.text('#pm-wifi'), 'The phones need the internet; they need not be on the same Wi-Fi. They are the players’ remote controls; the trailers play here.')
        check('a field for the code of a game to join, last in a wide window',
              [await tv.shown('#pm-codeform'), await tv.js("document.getElementById('pm-codeform').getBoundingClientRect().top > document.getElementById('pm-join').getBoundingClientRect().bottom - 1")], [True, True])
        await tv.shot('room-lobby')
        for w, h in [(1920, 1080), (1280, 720), (1024, 768), (700, 900)]:
            await tv.device(w, h, dpr=1)
            await asyncio.sleep(0.3)
            got = await tv.js("""(() => {
              const inside = (e) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.left >= -0.5 && r.right <= innerWidth + 0.5; };
              const c = document.getElementById('pm-roomcode');
              return [inside(document.getElementById('pm-qr')), inside(c), c.scrollWidth <= c.clientWidth + 1, inside(document.getElementById('pm-waybtn')),
                inside(document.getElementById('pm-codeform')), document.documentElement.scrollWidth <= innerWidth];
            })()""")
            check(f'the join card by a room\'s code at {w} x {h}: the code, the letters, the other way and the field within the screen', got, [True] * 6)
            check('... and so would the widest code there is, and one of narrow letters, at a size to read across a room', await tv.js(WIDEST + "('pm-roomcode', 40)"), [True, True, True])
            await tv.shot(f'room-lobby-{w}x{h}')
        await tv.device(1440, 900, dpr=1)
        await tv.js(WATCH)

        # ── in by the code scanned: one step ──
        ada = await join_room(br, code, 'Ada', ready=False, camera=True)
        a = await ada.state()
        check('a phone that scans the code is in, in one step: it shows no code of its own', [a['screen'], a['relay'], a['code'], a['answer'], await ada.shown('#pm-ph-qr')], ['profile', 'open', code, '', False])
        check('the big screen has it, as a phone', [[p['kind'], p['online']] for p in (await tv.state())['players']], [['phone', True]])
        # its connection goes while it chooses a name: it is back by itself, with what it typed
        await ada.type_into('#pm-ph-nameinput', 'Ad')
        pid = a['pid']
        await tv.js("(window.__fewest = 99, window.__away = [], 1)")
        await ada.js(CUT.format('ph'))
        check('a connection lost while a name is chosen: the phone is back by itself', await ada.until(BACK, 8))
        check('... with what was typed, as the same player', [await ada.js("document.getElementById('pm-ph-nameinput').value"), (await ada.state())['screen'], (await ada.state())['pid'] == pid], ['Ad', 'profile', True])
        await asyncio.sleep(0.3)
        check('... and the big screen never showed it gone', [await tv.js("__away"), await tv.js("__fewest"), len((await tv.state())['players'])], [[], 1, 1])
        await ada.type_into('#pm-ph-nameinput', 'Ada')
        await ada.tap_on('#pm-ph-ready')
        check('named, it waits', await ada.until("PM.inspect().screen === 'wait'", 5))
        await ada.shot('room-phone-wait')

        # ── in by the letters typed: the page opened by its address on a phone ──
        dan = await phone(br, 'Dan')
        await dan.go(URL)
        await dan.until("PM.inspect().room", 8)
        check('the page opened on a phone by its address: the field for a game\'s code is first',
              [await dan.shown('#pm-codeform'), await dan.js("document.getElementById('pm-codeform').getBoundingClientRect().bottom <= document.getElementById('pm-join').getBoundingClientRect().top + 1"),
               await dan.js("parseFloat(getComputedStyle(document.getElementById('pm-code')).fontSize) >= 16")], [True, True, True])
        await dan.shot('room-phone-lobby')
        await dan.type_into('#pm-code', 'ab')
        await dan.tap_on('#pm-codego')
        check('a code too short is said to be, and nothing is opened', [await dan.text('#pm-codenote'), (await dan.state())['role']], ['A code is four letters.', 'tv'])
        own = (await dan.state())['room']
        await dan.type_into('#pm-code', own.lower())
        await dan.tap_on('#pm-codego')
        check('its own code neither, which would be the end of its game', [await dan.text('#pm-codenote'), await dan.js(LATER.format('[PM.inspect().role, PM.inspect().room]'))], ['That is this game’s own code: type it on a phone.', ['tv', own]])
        none = next(c for c in ('BCDF', 'GHJK', 'LMNP') if c not in (code, own))
        await dan.type_into('#pm-code', none.lower())
        await dan.tap_on('#pm-codego')
        check('a code no game has: the phone says so, and asks for it again',
              [await dan.until("typeof PM === 'object' && PM.inspect().role === 'phone' && PM.inspect().screen === 'code'", 10), await dan.text('#pm-ph-codenote'),
               await dan.js("document.getElementById('pm-ph-code').value")], [True, f'No game has the code {none}. Check it on the big screen.', none])
        await dan.shot('room-phone-code')
        await dan.type_into('#pm-ph-code', code.lower()[:2] + ' ' + code.lower()[2:])
        await dan.tap_on('#pm-ph-codego')
        check('the right code typed, in small letters with a space: in', await dan.until("typeof PM === 'object' && PM.inspect().connected && !!PM.inspect().v", 10))
        await named(dan, 'Dan')
        check('... the address is the one a scanned code gives', await dan.js("location.hash"), '#r=' + code)
        # a device that is to be the big screen after all
        big = await phone(br, 'Big')
        await big.go(URL + '#r=' + none)
        await big.until("PM.inspect().screen === 'code'", 10)
        await big.tap_on('#pm-ph-codebig')
        check('"This is the big screen": the page without a code, as a big screen', await big.until("typeof PM === 'object' && PM.inspect().role === 'tv' && location.hash === ''", 10))
        await br.close(big)

        # ── a door on a phone ──
        await dan.tap_on('#pm-ph-door')
        await dan.until("PM.inspect().door.open", 3)
        d = (await dan.state())['door']
        check('Let a player in, on a phone: the room\'s code and its letters',
              [await dan.js("document.getElementById('pm-door-qr').dataset.url"), d['room'], await dan.text('#pm-door-code'), await dan.text('#pm-door-codetext')],
              ['https://kvotab.se/premiar.html#r=' + code, code, code, 'Or they go to kvotab.se/premiar on their phone and type the code'])
        check('... no camera: there is no answer to read', [d['cam'], await dan.shown('#pm-door-camstep'), await dan.js("typeof __cam")], ['off', False, 'undefined'])
        check('... the widest code there is fits there too', await dan.js(WIDEST + "('pm-door-code', 36)"), [True, True, True])
        check('... all of it on the screen', [await dan.reachable('#pm-door-qr'), await dan.reachable('#pm-door-code'), await dan.reachable('#pm-door [data-close]')], [True, True, True])
        await dan.shot('room-door')
        await dan.tap_on('#pm-door [data-close]')
        await dan.until("!PM.inspect().door.open", 3)

        # ── a place held in the waiting room ──
        bea = await join_room(br, code, 'Bea')
        await tv.until("PM.inspect().players.filter(p => p.name).length === 3", 5)
        await tv.js("(window.__fewest = 99, window.__away = [], 1)")
        await bea.js(CUT.format('ph'))
        check('a named phone\'s connection lost in the waiting room: back by itself', await bea.until(BACK, 8))
        await asyncio.sleep(0.3)
        check('... its place was held: never out of contact, never gone', [await tv.js("__away"), await tv.js("__fewest"), [p['name'] for p in (await tv.state())['players']], (await tv.state())['held']],
              [[], 3, ['Ada', 'Dan', 'Bea'], []])
        check('... and it is in the waiting room still', [(await bea.state())['screen'], await bea.js("document.querySelectorAll('#pm-ph-plist li').length")], ['wait', 3])
        # the page opened anew on the phone (a reload): the same player
        await bea.go(URL + '#r=' + code)
        check('the page opened anew on a phone: in again as the same player, with its name', await bea.until("PM.inspect().screen === 'wait' && PM.inspect().v.me.name === 'Bea'", 10))
        check('... three players still', [p['name'] for p in (await tv.state())['players']], ['Ada', 'Dan', 'Bea'])

        # ── a game ──
        await ada.tap_on('#pm-ph-start')
        check('started from the phone that runs the game', await tv.until("PM.inspect().phase === 'watch'", 5))
        check('every phone is in the game', await everyone_sees([ada, dan, bea], "PM.inspect().screen === 'play'"))
        await tv.until("['playing', 'blocked'].includes(PM.inspect().video.state)", 10)
        if (await tv.state())['video']['state'] == 'blocked':
            await tv.click_on('#pm-curtain-btn')
        await playing(tv)
        ids = {p['name']: p['id'] for p in (await tv.state())['players']}
        of = {ids['Ada']: ada, ids['Dan']: dan, ids['Bea']: bea}

        async def to_turn_of(want):
            """Play on, everything right and no doubts, until it is `want`'s turn (a name)."""
            for _ in range(40):
                s = await tv.state()
                if s['phase'] == 'watch' and s['cur']['who'] == ids[want] and not s['cur']['locked']:
                    return True
                if s['phase'] == 'watch':
                    tt = await turn(tv)
                    p = of.get(s['cur']['who'])
                    if p and not s['here']:
                        await p.until(f"PM.inspect().v.film === {s['film']} && PM.inspect().v.phase === 'watch'", 3)
                        await p.tap_on(f'#pm-ph-line .pm-slot[data-slot="{tt["right"]}"]')
                        await p.tap_on('#pm-ph-lock')
                    else:
                        await place_here(tv, tt['right'])
                    await tv.until("PM.inspect().phase !== 'watch'", 3)
                elif s['phase'] == 'doubt':
                    await tv.click_on('#pm-reveal')
                    await tv.until("PM.inspect().phase === 'reveal'", 3)
                elif s['phase'] == 'reveal':
                    film = s['film']
                    await tv.click_on('#pm-next')
                    await tv.until(f"PM.inspect().film !== {film} || PM.inspect().phase === 'over'", 3)
            return False

        # the connection of the phone on turn is lost, and found again
        check('Bea\'s turn comes', await to_turn_of('Bea'))
        t0 = await turn(tv)
        await bea.until(f"PM.inspect().v.film === {t0['s']['film']}", 3)
        await tv.js("(window.__fewest = 99, window.__away = [], 1)")
        await bea.tap_on(f'#pm-ph-line .pm-slot[data-slot="{t0["wrong"]}"]')
        await tv.until(f"PM.inspect().cur.slot === {t0['wrong']}", 3)
        await bea.js(CUT.format('ph'))
        check('the phone on turn loses its connection: it is back by itself', await bea.until(BACK, 8))
        await asyncio.sleep(0.3)
        s = await tv.state()
        check('... the big screen never showed it out of contact, and the turn is still its own', [await tv.js("__away"), s['here'], s['cur']['who'] == ids['Bea'], s['cur']['slot']], [[], False, True, t0['wrong']])
        check('... the phone is at its turn, with the place it pointed at', [(await bea.state())['screen'], await bea.text('#pm-ph-playh'), (await bea.state())['v']['cur']['slot']], ['play', 'Your turn', t0['wrong']])
        await bea.tap_on(f'#pm-ph-line .pm-slot[data-slot="{t0["right"]}"]')
        await bea.tap_on('#pm-ph-lock')
        check('... and places its film', await tv.until(f"PM.inspect().phase === 'doubt' && PM.inspect().cur.slot === {t0['right']}", 4))

        # the game's own connection is lost, and found again
        for p in (ada, dan, bea):
            await p.js(SEEN)
        await tv.js(CUT.format('tv'))
        check('the game\'s connection lost: it is back in its room by itself, under the same letters', [await tv.until(TV_BACK, 8), (await tv.state())['room']], [True, code])
        check('... the phones waited for it, and are in contact again', await everyone_sees([ada, dan, bea], "window.__seen.includes('waiting') && " + OPEN, 8))
        await asyncio.sleep(0.3)
        check('... nobody was out of contact, no place is held, and it is the same game', [await tv.js("__away"), (await tv.state())['held'], (await tv.state())['phase'], sorted((await tv.state())['links']) == sorted(ids.values())],
              [[], [], 'doubt', True])
        await ada.until("PM.inspect().v.phase === 'doubt'", 3)
        await ada.tap_on('#pm-ph-pass')
        check('... a phone\'s press reaches the game again', await tv.until(f"PM.inspect().cur.passed.includes({json.dumps(ids['Ada'])})", 3))
        await tv.click_on('#pm-reveal')
        await tv.until("PM.inspect().phase === 'reveal'", 3)
        await tv.click_on('#pm-next')

        # a phone's page closed: its place is held a while, then it is out of contact
        before = len(next(p for p in (await tv.state())['players'] if p['name'] == 'Dan')['line'])
        t_closed = time.monotonic()
        await br.close(dan)
        check('a phone\'s page closed: its place is held', await tv.until(f"PM.inspect().held.includes({json.dumps(ids['Dan'])})", 3))
        await asyncio.sleep(2.5)
        check('... for a while it is not shown out of contact', next(p for p in (await tv.state())['players'] if p['name'] == 'Dan')['online'], True)
        check('... then it is', await tv.until("PM.inspect().players.find(p => p.name === 'Dan').online === false", 12))
        held_for = time.monotonic() - t_closed
        check('... after about eight seconds', 6.5 < held_for < 13, True)
        check('... and its turn can be played at the screen', await to_turn_of('Dan') and (await tv.state())['here'])
        await tv.click_on('#pm-letin')
        check('Let a phone back in: the room\'s code and letters, and no camera',
              [(await tv.state())['rejoin'], await tv.shown('#pm-qr2 svg'), await tv.text('#pm-rejoin-code'), await tv.shown('#pm-cam-slot2'), (await tv.state())['cam'], await tv.js("__cam.calls")],
              [True, True, code, False, 'off', 0])
        check('... the widest code there is fits there too', await tv.js(WIDEST + "('pm-rejoin-code', 30)"), [True, True, True])
        check('... it says that a phone with the game open comes back by itself', await tv.text('#pm-rejoin-text'),
              f'A phone that still has the game open comes back by itself. One that does not, and anyone new: scan the code, or go to kvotab.se/premiar and type {code}. Whoever was in keeps their place and their films.')
        await tv.shot('room-rejoin')
        # the way in changes while the panel is open (as when the relay is lost for a while): the panel follows
        await tv.js("(document.getElementById('pm-waybtn').click(), 1)")
        check('the way in changed under the open panel: it shows the Wi-Fi\'s code, with the camera for the answer in it',
              [(await tv.state())['way'], (await tv.state())['rejoin'], (await tv.state())['joinUrl'].startswith('https://kvotab.se/premiar.html#j='), await tv.shown('#pm-qr2 svg'),
               await tv.js("document.getElementById('pm-cam-slot2').contains(document.getElementById('pm-cam'))"), await tv.shown('#pm-cam-slot2'), await tv.shown('#pm-rejoin-code'),
               await tv.text('#pm-rejoin-text')],
              ['direct', True, True, True, True, True, False, 'Scan the code, then hold the phone up to the camera. Whoever was in keeps their place and their films.'])
        await tv.js("(document.getElementById('pm-waybtn').click(), 1)")
        check('... and back: the room\'s code and letters again, the camera off and out of the panel',
              [(await tv.state())['way'], (await tv.state())['rejoin'], await tv.text('#pm-rejoin-code'), await tv.shown('#pm-cam-slot2'),
               await tv.js("document.getElementById('pm-cam-slot2').contains(document.getElementById('pm-cam'))"), (await tv.state())['cam']],
              ['room', True, code, False, False, 'off'])
        dan2 = await join_room(br, code, 'Dan', again_of=dan, ready=False)
        check('the same phone by the code again: the same player, in contact', await tv.until("PM.inspect().players.find(p => p.name === 'Dan').online === true", 5))
        check('... with its films, at its turn', [await dan2.until("PM.inspect().screen === 'play' && PM.inspect().v.me.name === 'Dan'", 5), len((await dan2.state())['v']['me']['line']) == before, len((await tv.state())['players'])], [True, True, 3])
        of[ids['Dan']] = dan2
        await tv.click_on('#pm-rejoin-close')
        check('... and its turn is on the phone again', (await tv.state())['here'], False)
        # someone new by the code, once the game has started
        late = await join_room(br, code, 'Late')
        s = await tv.state()
        check('a new phone by the code, once the game has started: it is in, last in the order, with as many films as the shortest line',
              [(await late.state())['screen'], s['players'][3]['name'], s['order'][3] == s['players'][3]['id'], len(s['players'][3]['line'])], ['play', 'Late', True, min(len(p['line']) for p in s['players'][:3])])

        # ── the other way: over the Wi-Fi ──
        await tv.click_on('#pm-endbtn')
        await everyone_sees([ada, dan2, bea], "PM.inspect().screen === 'over'")
        await tv.click_on('#pm-tolobby')
        await everyone_sees([ada, dan2, bea], "PM.inspect().screen === 'wait'")
        await tv.click_on('#pm-plist li:nth-child(4) .pm-x')
        check('a phone taken out is told, and stops looking for the game', [await late.until("PM.inspect().screen === 'refused'", 5), (await late.state())['relay'], (await late.state())['away'], len((await tv.state())['players'])],
              [True, '', False, 3])
        await ada.tap_on('#pm-ph-door')
        await ada.until("PM.inspect().door.open && PM.inspect().door.room", 3)
        await tv.click_on('#pm-waybtn')
        s = await tv.state()
        check('"Join over the Wi-Fi instead": the code to scan is the one with an offer, with its number', [s['way'], s['joinUrl'].startswith('https://kvotab.se/premiar.html#j='), await tv.js("!!document.getElementById('pm-qr').dataset.num")], ['direct', True, True])
        check('... the second step and its camera are there, the letters are not', [await tv.shown('#pm-step2'), await tv.shown('#pm-step-code'), await tv.until("PM.inspect().cam === 'on'", 6)], [True, False, True])
        check('... the note is the Wi-Fi\'s, and the way back is offered', [await tv.text('#pm-wifi'), await tv.text('#pm-waybtn'), await tv.text('#pm-waytext')],
              ['The phones must be on the same Wi-Fi as this screen. They are the players’ remote controls; the trailers play here.', 'Join by a room code instead', ''])
        check('... the phones that came by the code are in contact still', [(await p.state())['connected'] for p in (ada, dan2, bea)], [True, True, True])
        check('... a door open on a phone is shut, for the way in is another', await ada.until("!PM.inspect().door.open", 3))
        await ada.tap_on('#pm-ph-door')
        check('... opened again it is the Wi-Fi\'s: a code with an offer, and the camera for the answer', [await ada.until("PM.inspect().door.open && PM.inspect().door.url.includes('#j=')", 6), (await ada.state())['door']['room'], await ada.shown('#pm-door-camstep'), await ada.shown('#pm-door-codestep')],
              [True, '', True, False])
        await ada.tap_on('#pm-door [data-close]')
        cecilia = await join(br, tv, 'Cecilia', by='camera')
        check('a phone in over the Wi-Fi, beside those that came by the code', [(await cecilia.state())['screen'], (await cecilia.state())['relay'], [p['name'] for p in (await tv.state())['players']]],
              ['wait', '', ['Ada', 'Dan', 'Bea', 'Cecilia']])
        await tv.click_on('#pm-waybtn')
        s = await tv.state()
        check('"Join by a room code instead": the room\'s code again, and the camera off', [s['way'], s['joinUrl'], await tv.until("PM.inspect().cam === 'off'", 3), await tv.shown('#pm-step2')], ['room', 'https://kvotab.se/premiar.html#r=' + code, True, False])
        check('... the phone that came over the Wi-Fi stays', (await cecilia.state())['connected'], True)

        # ── a player taken out ──
        await tv.click_on('#pm-plist li:nth-child(3) .pm-x')
        check('a phone taken out is told, in words', [await bea.until("PM.inspect().screen === 'refused'", 5), await bea.text('#pm-ph-refh')], [True, 'You were taken out of the game'])
        await asyncio.sleep(1.5)
        check('... it does not come back by itself', [(await bea.state())['relay'], (await bea.state())['screen'], [p['name'] for p in (await tv.state())['players']]], ['', 'refused', ['Ada', 'Dan', 'Cecilia']])

        # ── Help ──
        await tv.click_on('#pm-helpbtn')
        text = await tv.text('#pm-help-body')
        check('Help says how to join by the code, and that a phone finds its way back',
              ['go to kvotab.se/premiar on the phone and type the four letters' in text, 'finds its way back by itself' in text, 'through a small server on the internet' in text, 'with no server between them' in text, '{' in text],
              [True, True, True, False, False])
        await tv.click_on('#pm-help [data-close]')

        # ── the relay out of reach ──
        slow = await phone(br, 'Fia')
        relay.stop()
        check('the relay out of reach: the game says so', [await tv.until("PM.inspect().relay === 'lost'", 6), await tv.until("document.getElementById('pm-qrnote').textContent === 'No contact with the game’s server. Trying again…'", 3)], [True, True])
        await slow.go(URL + '#r=' + code)
        check('... the phones say that they are looking for the game, over all they show', await everyone_sees([ada, dan2], "PM.inspect().away && document.getElementById('pm-ph-awaytext').textContent === 'No contact with the game. Trying again…'", 8))
        await asyncio.sleep(1.0)
        check('... which takes every touch meanwhile', await ada.js("""(() => { const a = document.getElementById('pm-ph-away'), r = a.getBoundingClientRect(), b = document.getElementById('pm-ph-body').getBoundingClientRect();
          const hit = document.elementFromPoint(innerWidth / 2, b.top + b.height / 2);
          return [Math.abs(r.width - b.width) < 1 && Math.abs(r.height - b.height) < 1, a.contains(hit), getComputedStyle(a).opacity]; })()"""), [True, True, '1'])
        await ada.shot('room-phone-away')
        check('... after a moment the phones are let in over the Wi-Fi instead', [await tv.until("PM.inspect().way === 'direct'", 8), await tv.text('#pm-waytext'), await tv.text('#pm-waybtn'), await tv.shown('#pm-step2')],
              [True, 'The game’s server cannot be reached, so the phones join over the Wi-Fi.', 'Try the server again', True])
        check('... the phone over the Wi-Fi is untouched', [(await cecilia.state())['connected'], (await cecilia.state())['away']], [True, False])
        await tv.shot('room-fallback')
        check('a phone that has not been in, and gets no contact: it says so, and has other ways to choose from',
              [await slow.until("document.getElementById('pm-ph-connote').textContent === 'No contact with the game. Trying again…'", 8), await slow.until("document.getElementById('pm-ph-connways').getClientRects().length > 0", 10),
               [await slow.reachable(f'#pm-ph-connways [data-way="{w}"]') for w in ('code', 'big')]], [True, True, [True, True]])
        await slow.shot('room-phone-slow')
        await slow.tap_on('#pm-ph-connways [data-way="code"]')
        check('... a code to type, say', await slow.until("PM.inspect().screen === 'code'", 3))
        await relay.start()
        await tv.click_on('#pm-waybtn')
        check('the relay back, "Try the server again": the room again, under the same letters', [await tv.until("PM.inspect().way === 'room' && PM.inspect().relay === 'open'", 10), (await tv.state())['room']], [True, code])
        # (this relay has forgotten the room: a phone that asked for it before the game had opened it again is told that there is none)
        for p in (ada, dan2):
            await p.until(OPEN + " || PM.inspect().screen === 'lost'", 15)
            if (await p.state())['screen'] == 'lost':
                check(f'{p.name}: told that the game is gone, with a way back', [await p.text('#pm-ph-losttext'), await p.shown('#pm-ph-retry')], ['The game is over, or its page was closed.', True])
                await p.tap_on('#pm-ph-retry')
                await p.until("typeof PM === 'object' && PM.inspect().connected && !!PM.inspect().v", 10)
        check('... and the phones are in again, as the same players', [await everyone_sees([ada, dan2], "PM.inspect().connected && PM.inspect().screen === 'wait'", 10), sorted(p['name'] for p in (await tv.state())['players']),
                                                                    all(p['online'] for p in (await tv.state())['players'])], [True, ['Ada', 'Cecilia', 'Dan'], True])

        check('... the one that was to type a code has not been taken in meanwhile', [(await slow.state())['screen'], (await slow.state())['connected']], ['code', False])
        await slow.type_into('#pm-ph-code', code.lower())
        await slow.tap_on('#pm-ph-codego')
        check('... and is, with the code typed', await slow.until("typeof PM === 'object' && PM.inspect().connected && PM.inspect().screen === 'profile'", 12))
        await br.close(slow)

        # ── the big screen's page closed ──
        await br.close(tv)
        check('the big screen\'s page closed: a phone says that the game is over, with a way to try again',
              [await ada.until("PM.inspect().screen === 'lost'", 15), await ada.text('#pm-ph-losttext'), await ada.shown('#pm-ph-retry'), (await ada.state())['away']],
              [True, 'The game is over, or its page was closed.', True, False])
        await ada.shot('room-phone-over')
        await ada.tap_on('#pm-ph-retry')
        check('... "Try again" with no game left: the code is asked for', [await ada.until("typeof PM === 'object' && PM.inspect().screen === 'code'", 10), await ada.text('#pm-ph-codenote')], [True, f'No game has the code {code}. Check it on the big screen.'])
        for p in (ada, dan2, bea, cecilia, late, slow):
            check(f'no errors ({p.name})', p.errors, [])
        check('no errors (the big screen)', tv.errors, [])
    finally:
        await br.end()


async def room_more(relay):
    # ── Swedish, a game of music videos, and a browser with no WebRTC ──
    br = await Browser(relay=relay.address).start()
    try:
        tv = await big_screen(br, lang='sv', settings={'what': 'music'}, rtc=False,
                              pre="\ntry { delete window.RTCPeerConnection; delete window.webkitRTCPeerConnection; } catch (e) {}")
        s = await tv.state()
        code = s['room']
        check('a browser with no WebRTC: the room is the way in, with no other offered', [s['way'], s['offer'], await tv.shown('#pm-join'), await tv.shown('#pm-wayline'), await tv.shown('#pm-step-code')], ['room', '', True, False, True])
        check('in Swedish, for a game of music videos', [await tv.text('#pm-roomtext'), await tv.text('#pm-wifi'), await tv.text('#pm-codeform label')],
              ['Eller gå till kvotab.se/premiar på mobilen och skriv koden',
               'Mobilerna behöver internet; de behöver inte vara på samma wifi. De är spelarnas fjärrkontroller; musikvideorna visas här.',
               'Ska du gå med i ett spel? Skriv dess kod:'])
        eva = await join_room(br, code, 'Eva')
        check('a phone is in by the code there', [(await eva.state())['screen'], (await eva.state())['lang'], [p['name'] for p in (await tv.state())['players']]], ['wait', 'sv', ['Eva']])
        # the short address: the folder of the game's files answers without .html, and sends a phone on with its code
        kort = await phone(br, 'Kort')
        await kort.go(ORIGIN + '/premiar#r=' + code)
        check('the short address, with no .html, and a room\'s code after it: sent on to the page, and in',
              [await kort.until("typeof PM === 'object' && PM.inspect().connected && !!PM.inspect().v", 10), await kort.js("[location.pathname, location.hash]")], [True, ['/premiar.html', '#r=' + code]])
        await kort.go(ORIGIN + '/premiar/?from=short')
        check('... and plainly, it is the page (what is after a ? goes along)', [await kort.until("typeof PM === 'object' && PM.inspect().role === 'tv'", 8), await kort.js("[location.pathname, location.search]")],
              [True, ['/premiar.html', '?from=short']])
        await br.close(kort)
        await eva.tap_on('#pm-ph-door')
        await eva.until("PM.inspect().door.open", 3)
        check('its door, in Swedish', await eva.text('#pm-door-codetext'), 'Eller så går de till kvotab.se/premiar på sin mobil och skriver koden')
        await eva.tap_on('#pm-door [data-close]')
        await tv.click_on('#pm-helpbtn')
        text = await tv.text('#pm-help-body')
        check('Help in Swedish says how to join by the code', ['gå till kvotab.se/premiar på mobilen och skriv de fyra bokstäverna' in text, 'utan någon server emellan' in text, '{' in text], [True, False, False])
        await tv.click_on('#pm-help [data-close]')
        relay.stop()
        lost = await tv.until("PM.inspect().relay === 'lost'", 6)
        await asyncio.sleep(6)
        check('the relay out of reach there: no Wi-Fi to fall back on, the room is waited for', [lost, (await tv.state())['way'], await tv.text('#pm-qrnote'), await tv.text('#pm-roomcode')],
              [True, 'room', 'Ingen kontakt med spelets server. Försöker igen…', '····'])
        check('... the phone says so in Swedish', [await eva.until("PM.inspect().away", 8), await eva.text('#pm-ph-awaytext')], [True, 'Ingen kontakt med spelet. Försöker igen…'])
        check('no errors', tv.errors + eva.errors, [])
    finally:
        await br.end()

    # ── a site with no relay ──
    br = await Browser().start()
    try:
        tv = await big_screen(br)
        s = await tv.state()
        check('a site with no relay: the join card is the Wi-Fi\'s, with nothing of a room', [s['way'], s['room'], s['relay'], await tv.shown('#pm-step2'), await tv.shown('#pm-step-code'), await tv.shown('#pm-wayline'), await tv.shown('#pm-codeform')],
              ['direct', '', '', True, False, False, False])
        await tv.click_on('#pm-helpbtn')
        text = await tv.text('#pm-help-body')
        check('... its Help speaks of no server', ['with no server between them' in text, 'four letters' in text, '{' in text], [True, False, False])
        await tv.click_on('#pm-help [data-close]')
        lost = await phone(br, 'Lost')
        await lost.go(URL + '#r=BCDF')
        check('... and a room\'s address leads nowhere: the phone says that the link does not work', (await lost.state())['screen'], 'bad')
        check('no errors', tv.errors + lost.errors, [])
    finally:
        await br.end()

    # ── a copy of the site at another address than the site's (as this test's is), told nothing ──
    # It goes by the page's own scripts, which give the site's relay to the site's pages only.
    br = await Browser(relay=None).start()
    try:
        tv = await big_screen(br)
        s = await tv.state()
        check('a copy of the site served from another address, told nothing: it has no relay, and asks nothing of the site\'s',
              [await tv.js("typeof window.__kvotRelay"), await tv.js("CY_NET.relayAddress()"), s['way'], s['relay'], await tv.js("PM.test.tv().relay === null"), await tv.shown('#pm-step-code'), await tv.shown('#pm-codeform')],
              ['undefined', '', 'direct', '', True, False, False])
        check('no errors', tv.errors, [])
    finally:
        await br.end()


# ── Three ways to play ────────────────────────────────────────────────────

# n films played by the rules alone, everything right (or wrong): no picture, no presses. What the phase is then.
PLAY = """((n, right) => { const G = PM_GAME, m = PM.test.tv().m;
  for (let k = 0; k < n && m.phase !== 'over'; k++) {
    if (m.phase === 'reveal') G.next(m);
    if (m.phase !== 'watch') break;
    const film = m.film, y = m.cur.card.y;
    for (const pid of m.cur.picks ? m.order.slice() : [m.cur.who]) {
      if (m.film !== film || m.phase !== 'watch') break;
      const line = (m.team || m.players.find((p) => p.id === pid)).line, at = line.filter((c) => c.y <= y).length;
      G.pick(m, pid, right ? at : at ? 0 : line.length);
      G.lock(m, pid);
    }
    if (m.phase === 'doubt') G.reveal(m);
  }
  PM.test.sync();
  return m.phase; })"""

SCORES = "[...document.querySelectorAll('#pm-score .pm-score-row')].map((r) => r.textContent)"
NAMES_ON = "[...document.querySelectorAll('#pm-score .pm-score-row.is-on .pm-score-name')].map((e) => e.textContent)"
CARDS = """[...document.querySelectorAll('#pm-everyone .pm-every')].map((e) => [e.querySelector('.pm-every-name').textContent,
  e.classList.contains('is-right') ? 'right' : e.classList.contains('is-wrong') ? 'wrong' : 'out', (e.querySelector('.pm-every-place, .pm-every-none') || {}).textContent, !!e.querySelector('.pm-every-ticket')])"""


def beside(t, slot):
    """The years on either side of a place, with the film between them, as a card with the answer has them."""
    a = str(t['years'][slot - 1]) if slot else ''
    b = str(t['years'][slot]) if slot < len(t['years']) else ''
    return f"{a}{'✓' if slot == t['right'] else '✕'} {t['y']}{b}"


async def ways():
    br = await Browser().start()
    try:
        # ── all at once ──
        tv = await big_screen(br, settings={'goal': 5, 'tickets': 2})
        ada = await join(br, tv, 'Ada', by='paste')
        bea = await join(br, tv, 'Bea', by='paste')
        await add_local(tv, 'Carl')
        await add_local(tv, 'Dora')
        await tv.click_on('label[for="pm-lobby-way-all"]')
        await tv.click_on('#pm-start')
        await tv.until("PM.inspect().phase === 'watch'", 5)
        s = await tv.state()
        ids = {p['name']: p['id'] for p in s['players']}
        name = {v: k for k, v in ids.items()}
        first, second = [name[i] for i in s['order'] if name[i] in ('Carl', 'Dora')]
        check('all at once: everyone has the film to place', [len(s['cur']['picks']), s['cur']['who']], [4, None])
        check('those at the screen place it one after another: the first has the line', [await tv.text('#pm-turn-head'), await tv.text('#pm-turn-lead'), await tv.js(NAMES_ON)],
              [f'{first}’s line', 'Where does the film belong? Choose a place in the line, then “Place it”.', [first]])
        await everyone_sees([ada, bea], "PM.inspect().v && PM.inspect().v.phase === 'watch'")
        check('the phones have it at the same time, each with its own line',
              [[await p.text('#pm-ph-playh'), await p.text('#pm-ph-lineh'), await p.js("document.querySelector('#pm-ph-line .pm-card-year').textContent")] for p in (ada, bea)],
              [['Everyone’s turn', 'Your line', str(next(p for p in s['players'] if p['name'] == n)['line'][0]['y'])] for n in ('Ada', 'Bea')])
        check('nothing of the film is told to a phone', [f"Film {s['cur']['card']['y']}" in json.dumps((await p.state())['v']) for p in (ada, bea)], [False, False])
        check('a ticket buys no other trailer here, for it would be everyone’s', [await tv.shown('#pm-swap'), await ada.shown('#pm-ph-swap'), await ada.shown('#pm-ph-yearbox')], [False, False, True])
        await tv.shot('all-watch')
        t1 = await turn(tv, ids[first])
        await place_here(tv, t1['right'])
        check('placed: the next at the screen has the line, and the first is ticked', [await tv.until(f"document.getElementById('pm-turn-head').textContent === '{second}’s line'", 3),
              await tv.js("[...document.querySelectorAll('#pm-score .pm-score-tick')].map((e) => e.parentNode.querySelector('.pm-score-name').textContent)")], [True, [first]])
        check('no answer yet: the others are waited for', [(await tv.state())['phase'], await tv.shown('#pm-reveal')], ['watch', True])
        t2 = await turn(tv, ids[second])
        await place_here(tv, t2['wrong'])
        waiting = "[...document.querySelectorAll('#pm-everyone .pm-every-wait')].map((e) => e.textContent)"
        check('then those who have not placed are named', [await tv.text('#pm-turn-head'), await tv.text('#pm-turn-lead'), await tv.text('#pm-everyone .pm-every-label'), sorted(await tv.js(waiting))],
              ['Everyone places the film', 'Each on their phone, in a line of their own.', 'Not placed yet:', ['Ada', 'Bea']])
        await tv.shot('all-waiting')
        ta = await turn(tv, ids['Ada'])
        await ada.tap_on(f'#pm-ph-line .pm-slot[data-slot="{ta["right"]}"]')
        await ada.type_into('#pm-ph-year', str(ta['y']))
        await tv.until(f"PM.inspect().cur.picks.some((h) => h.year === {ta['y']})", 3)
        await ada.tap_on('#pm-ph-lock')
        check('a phone that has placed waits for the others', [await ada.until("document.getElementById('pm-ph-playlead').textContent === 'Waiting for Bea.'", 3), await ada.text('#pm-ph-playh')], [True, 'Placed'])
        check('the first phone in can ask for the answer, the others cannot', [await ada.shown('#pm-ph-reveal'), await bea.shown('#pm-ph-reveal')], [True, False])
        await tv.click_on(f'#pm-everyone [data-pid="{ids["Bea"]}"]')
        check('a press on a name: the film is placed for them at the screen', [await tv.text('#pm-turn-head'), (await tv.state())['herePid'] == ids['Bea']], ['Bea’s line', True])
        tb = await turn(tv, ids['Bea'])
        await place_here(tv, tb['wrong'])
        check('when all have placed the answer comes by itself', await tv.until("PM.inspect().phase === 'reveal'", 3))
        s = await tv.state()
        check('it says how many were right, and who named the year', [await tv.text('#pm-turn-head'), await tv.text('#pm-turn-lead'), await tv.text('#pm-answer-title')],
              ['2 of 4 were right.', 'Ada named the year: a ticket.', f"Film {ta['y']}"])
        said = {'Ada': ['Ada', 'right', beside(ta, ta['right']), True], 'Bea': ['Bea', 'wrong', beside(tb, tb['wrong']), False],
                first: [first, 'right', beside(t1, t1['right']), False], second: [second, 'wrong', beside(t2, t2['wrong']), False]}
        check('with a card for each: the film between the years they put it between', await tv.js(CARDS), [said[name[h['pid']]] for h in s['cur']['picks']])
        check('those who were right have it, each in a line of their own', {p['name']: [len(p['line']), p['tickets']] for p in s['players']}, {'Ada': [2, 3], 'Bea': [1, 2], first: [2, 2], second: [1, 2]})
        check('and are marked in the scores', sorted(await tv.js(NAMES_ON)), sorted(['Ada', first]))
        await tv.shot('all-reveal')
        await everyone_sees([ada, bea], "PM.inspect().v.phase === 'reveal'")
        check('a phone that was right says so, and who else was', [await ada.text('#pm-ph-playh'), await ada.text('#pm-ph-playlead')], ['Right!', f'The film is yours. Right too: {first}. You named the year: a ticket!'])
        where = f"before {tb['years'][0]}" if tb['right'] == 0 else f"after {tb['years'][0]}"
        both = [name[i] for i in s['cur']['result']['got']]
        check('and one that was wrong where it belonged', [await bea.text('#pm-ph-playh'), await bea.text('#pm-ph-playlead')], ['Wrong', f'It belonged {where}. Right: {both[0]} and {both[1]}.'])
        await ada.shot('all-phone-right')

        # the answer asked for before everyone has placed
        await ada.tap_on('#pm-ph-next')
        check('the next film is everyone’s again', [await tv.until("PM.inspect().phase === 'watch' && PM.inspect().film === 2", 3), len((await tv.state())['cur']['picks'])], [True, 4])
        ta, tb = await turn(tv, ids['Ada']), await turn(tv, ids['Bea'])
        await everyone_sees([ada, bea], "PM.inspect().v.film === 2")
        check('and no place is pointed at on a phone that pointed at one before', [(await ada.state())['sel'], await ada.js("document.querySelectorAll('#pm-ph-line .is-picked').length"), await ada.js("document.getElementById('pm-ph-lock').disabled")], [None, 0, True])
        await bea.tap_on(f'#pm-ph-line .pm-slot[data-slot="{tb["right"]}"]')
        await tv.until(f"PM.inspect().cur.picks.some((h) => h.pid === {json.dumps(ids['Bea'])} && h.slot === {tb['right']})", 3)
        check('no answer can be asked for before anyone has placed', [await tv.shown('#pm-reveal'), await ada.shown('#pm-ph-reveal')], [False, False])
        await ada.tap_on(f'#pm-ph-line .pm-slot[data-slot="{ta["right"]}"]')
        await ada.tap_on('#pm-ph-lock')
        await ada.until("!document.getElementById('pm-ph-reveal').hidden", 3)
        await ada.tap_on('#pm-ph-reveal')
        check('asked for on the first phone', await tv.until("PM.inspect().phase === 'reveal'", 3))
        s = await tv.state()
        check('a place pointed at counts, and those who pointed at none get no film', {name[h['pid']]: [h['result']['right'], h['result']['late']] for h in s['cur']['picks']},
              {'Ada': [True, False], 'Bea': [True, False], first: [False, True], second: [False, True]})
        check('which their cards say', sorted(c[2] for c in await tv.js(CARDS) if c[0] in (first, second)), ['no place', 'no place'])

        # everyone right, and no one
        await tv.js(PLAY + '(1, true)')
        check('everyone right: said so', await tv.text('#pm-turn-head'), 'Everyone was right!')
        await tv.js(PLAY + '(1, false)')
        check('no one right: said so', await tv.text('#pm-turn-head'), 'No one was right.')

        # the answer before everyone has placed is for the first phone in to ask for
        await tv.click_on('#pm-next')
        s = await tv.state()
        await bea.until(f"PM.inspect().v.film === {s['film']}", 3)
        await bea.tap_on('#pm-ph-line .pm-slot[data-slot="0"]')
        await bea.tap_on('#pm-ph-lock')
        await bea.until("PM.inspect().v.cur.placed.length === 1", 3)
        shown = await bea.shown('#pm-ph-reveal')
        await tv.js(FACES_STAY)
        await bea.js("((send) => { send({ t: 'reveal', film: PM.inspect().v.film }); send({ t: 'react', k: 0 }); return 1; })((x) => PM.test.ph().link.send(x))")
        check('another phone that has placed has no button for it, and a message of its own brings none', [shown, await tv.until("PM.inspect().reacts.length === 1", 3), (await tv.state())['phase']], [False, True, 'watch'])
        await tv.js(FACES_OFF)

        # to the end: everyone right from here
        check('the game ends with the film that fills a line', await tv.js(PLAY + '(20, true)'), 'over')
        s = await tv.state()
        best = max(len(p['line']) for p in s['players'])
        check('no one waits for the end of a round', [best, sorted(s['winners']) == sorted(p['id'] for p in s['players'] if len(p['line']) == best)], [5, True])
        check('no errors (all at once)', tv.errors + ada.errors + bea.errors, [])

        # ── together ──
        await tv.click_on('#pm-tolobby')
        await tv.click_on('label[for="pm-lobby-way-team"]')
        await tv.click_on('#pm-start')
        await tv.until("PM.inspect().phase === 'watch'", 5)
        check('together: one line with its misses and its tickets, and the players without', [(await tv.js(SCORES))[0], sorted((await tv.js(SCORES))[1:])],
              ['Our line✕✕✕12', ['Ada✓ 0✕ 0', 'Bea✓ 0✕ 0', 'Carl✓ 0✕ 0', 'Dora✓ 0✕ 0']])
        check('how it stands', await tv.text('#pm-status'), 'Round 1 · 3 misses left')

        async def on_to(names, least):
            """Everything right, until it is the turn of one of `names` and the line has that many films."""
            for _ in range(30):
                s = await tv.state()
                if s['phase'] == 'watch' and name[s['cur']['who']] in names and len(s['team']['line']) >= least:
                    return name[s['cur']['who']]
                await tv.js(PLAY + '(1, true)')
                await tv.click_on('#pm-next')
                await tv.until("PM.inspect().phase === 'watch'", 3)

        who = await on_to(('Carl', 'Dora'), 4)
        t = await turn(tv)
        await playing(tv)
        check('whose turn it is with our line', await tv.text('#pm-turn-head'), f'Our line, {who}’s turn' if who != 'Carl' else 'Our line, Carl’s turn')
        film = t['s']['film']
        await everyone_sees([ada, bea], f"PM.inspect().v.film === {film} && PM.inspect().v.phase === 'watch'")
        check('the others’ phones are asked for advice, over our line', [await ada.text('#pm-ph-playh'), await ada.text('#pm-ph-playlead'), await ada.text('#pm-ph-lineh'), await ada.shown('#pm-ph-lock')],
              [f'{who}’s turn', f'Where would you put it? Point at a place to help {who}.', 'Our line', False])
        chips = "Object.fromEntries([...document.querySelectorAll('#pm-line .pm-slot.has-chip')].map((e) => [e.dataset.slot, [...e.querySelectorAll('.pm-chip')].map((c) => c.textContent)]))"
        await ada.tap_on(f'#pm-ph-line .pm-slot[data-slot="{t["right"]}"]')
        check('a place pointed at on a phone has its name on the big screen', await tv.until(f"JSON.stringify({chips}) === '{{\"{t['right']}\":[\"Ada\"]}}'", 3))
        await bea.until("PM.inspect().v.cur.tips.length === 1", 3)
        await bea.tap_on(f'#pm-ph-line .pm-slot[data-slot="{t["wrong"]}"]')
        check('and another’s beside it', [await tv.until("PM.inspect().cur.tips.length === 2", 3), await tv.js(chips)], [True, {str(t['right']): ['Ada'], str(t['wrong']): ['Bea']}])
        check('advice places nothing', (await tv.state())['cur']['slot'], None)
        await tv.shot('team-tips')
        await ada.shot('team-phone-tip')
        await bea.tap_on(f'#pm-ph-line .pm-slot[data-slot="{t["wrong"]}"]')
        check('pointed at again: taken back', [await tv.until("PM.inspect().cur.tips.length === 1", 3), await tv.js(chips)], [True, {str(t['right']): ['Ada']}])

        # half of the places struck out for a ticket
        n = len(t['years']) + 1
        check('half the places can be had for a ticket', [await tv.shown('#pm-halve'), await tv.text('#pm-halve')], [True, 'Half the places (1 ticket)'])
        await tv.click_on(f'#pm-line .pm-slot[data-slot="{t["wrong"]}"]')
        await tv.click_on('#pm-halve')
        s = await tv.state()
        out = s['cur']['out']
        check('half of them are struck out, the right one never, for one of our tickets', [len(out), t['right'] in out, s['team']['tickets']], [n // 2, False, 1])
        check('once a film', await tv.shown('#pm-halve'), False)
        check('they are crossed out and cannot be pressed', await tv.js("[...document.querySelectorAll('#pm-line .pm-slot.is-out')].map((e) => [e.dataset.slot, e.disabled])"), [[str(i), True] for i in out])
        check('on the phones too', await ada.until(f"JSON.stringify([...document.querySelectorAll('#pm-ph-line .pm-slot.is-out')].map((e) => Number(e.dataset.slot))) === '{json.dumps(out, separators=(',', ':'))}'", 3))
        left = [i for i in range(n) if i not in out]
        await tv.shot('team-halved')
        await tv.js("(document.activeElement.blur(), 1)")
        for _ in range(n):
            await tv.key('ArrowLeft', vk=37)
        went = [(await tv.state())['cur']['slot']]
        for _ in range(n):
            await tv.key('ArrowRight', vk=39)
            went.append((await tv.state())['cur']['slot'])
        check('the arrow keys go over them', [i for k, i in enumerate(went) if not k or went[k - 1] != i], left)
        # a miss
        t = await turn(tv)
        wrong = next(i for i in left if i != t['right'])
        await place_here(tv, wrong)
        check('wrong: no one is asked to doubt, the answer comes at once', await tv.until("PM.inspect().phase === 'reveal'", 3))
        check('with the misses left', [await tv.text('#pm-turn-lead'), (await tv.text('#pm-status')).split(' · ')[1], await tv.js("document.querySelectorAll('#pm-score .pm-score-misses .is-missed').length")],
              ['Wrong: 2 misses left.', '2 misses left', 1])
        check('and by the one who placed it', next(r for r in await tv.js(SCORES) if r.startswith(who)).endswith('✕ 1'))
        await ada.until("PM.inspect().v.phase === 'reveal'", 3)
        check('the phones say so', [await ada.text('#pm-ph-playh'), (await ada.text('#pm-ph-playlead')).endswith(' 2 misses left.'), await ada.js("document.querySelector('.pm-ph-play').dataset.mood")], [f'{who} was wrong', True, 'bad'])
        check('and count them', await ada.text('#pm-ph-info .pm-ph-misses'), '✕1/3')

        # the end, and the record
        check('three misses end it', [await tv.js(PLAY + '(4, true)'), await tv.js(PLAY + '(9, false)')], ['reveal', 'over'])
        n1 = len((await tv.state())['team']['line'])
        s = await tv.state()
        check('paper falls in every player’s colour', set(await tv.js("[...document.querySelectorAll('#pm-confetti i')].map((e) => e.style.getPropertyValue('--c'))")) >= {p['color'] for p in s['players']})
        check('the line is the result, and it is the first there is', [await tv.text('#pm-over-head'), await tv.text('#pm-over-lead')], [f'A line of {n1} films', f"{(await tv.state())['shown']} trailers were shown."])
        check('it is kept, for these settings', [list(b.values())[0]['n'] for b in [await tv.js("JSON.parse(localStorage.getItem('premiar.v1')).best")]], [n1])
        check('a team has its line once, and its players their figures', [await tv.js("document.querySelectorAll('#pm-over-list .pm-over-line').length"), await tv.js("document.querySelectorAll('#pm-over-list .pm-over-fig').length")], [1, 4])
        await ada.until("PM.inspect().screen === 'over'", 3)
        check('the phones have our line too', [await ada.text('#pm-ph-overh'), await ada.text('#pm-ph-overlineh'), await ada.js("document.querySelectorAll('#pm-ph-overline .pm-card-film').length"), await ada.shown('#pm-ph-standings')],
              [f'A line of {n1} films', 'Our line', n1, False])
        await tv.shot('team-over')
        await ada.shot('team-phone-over')
        await ada.tap_on('#pm-ph-again')
        await tv.until("PM.inspect().phase === 'watch'", 3)
        await tv.js(PLAY + f'({n1 + 1}, true)')
        await tv.js(PLAY + '(9, false)')
        check('a longer line is a record', await tv.text('#pm-over-lead'), f'{n1 + 4} trailers were shown. A new record with these settings!')
        await tv.click_on('#pm-again')
        await tv.js(PLAY + f'({n1 + 1}, true)')
        await tv.js(PLAY + '(9, false)')
        check('one as long is not', await tv.text('#pm-over-lead'), f'{n1 + 4} trailers were shown. The longest line with these settings: {n1 + 2} films.')
        await tv.click_on('#pm-again')
        await tv.js(PLAY + '(9, false)')
        check('a shorter one is told of it', [await tv.text('#pm-over-head'), await tv.text('#pm-over-lead')], ['A line of one film', f'3 trailers were shown. The longest line with these settings: {n1 + 2} films.'])
        await tv.click_on('#pm-tolobby')
        check('and so is the waiting room', (await tv.text('#pm-wayhint')).endswith(f' The longest line with these settings: {n1 + 2} films.'))
        await tv.click_on('#pm-setbtn2')
        await tv.click_on('#pm-settings label[for="pm-misses-5"]')
        await tv.click_on('#pm-settings [data-close]')
        check('other settings have a record of their own', 'longest' in await tv.text('#pm-wayhint'), False)
        for p in (tv, ada, bea):
            check(f'no errors ({p.name})', p.errors, [])
    finally:
        await br.end()


async def crowd():
    """Ten players in each of the new ways, at the sizes of a TV, a computer and a tablet."""
    sizes = [(1920, 1080), (1440, 900), (1280, 720), (1024, 768), (820, 1180)]
    names = ['Anna', 'Bo', 'Cecilia', 'David', 'Elisabeth', 'Fredrik', 'Gunilla', 'Hans', 'Ingrid', 'Johan-Christoffer']

    async def one(way):
        br = await Browser().start()
        try:
            tv = await big_screen(br, settings={'way': way, 'goal': 15, 'tickets': 3, 'placeSec': 60}, cards=films(120, first=1900))
            for n in names:
                await add_local(tv, n)
            await tv.js("(PM.test.holdClock = true, 1)")       # (the time to place would run out on a slow machine)
            await tv.click_on('#pm-start')
            await tv.until("PM.inspect().phase === 'watch'", 5)
            await tv.js(PLAY + '(1, true)')
            # lines grown long, and everyone with a phone: with no one at the screen the names of all who are waited for are there
            await tv.js("""(() => { const T = PM.test.tv(), m = T.m, grow = (line) => { for (let y = 2021; line.length < 14; y++) line.push({ id: 'x' + y, y, t: 'A film with quite a long title ' + y, sv: '' }); };
              PM_GAME.next(m);
              if (m.team) { grow(m.team.line); m.team.misses = 1; }
              else for (const p of m.players) { grow(p.line); p.line = p.line.slice(0, 6 + (p.name.length % 5)); }
              m.players.forEach((p) => { p.kind = 'phone'; });
              if (m.team) m.cur.tips = m.order.filter((id) => id !== m.cur.who).map((pid, i) => ({ pid, slot: i < 5 ? 3 : i }));
              PM.test.sync(); return 1; })()""")
            for w, h in sizes:
                await tv.device(w, h, dpr=1)
                await settled(tv)
                what = ['#pm-everyone .pm-every-label', '#pm-everyone .pm-every-wait'] if way == 'all' else ['#pm-line .pm-slot', '#pm-line .pm-card-film', '#pm-line .pm-chip', '#pm-takeover']
                await inside(tv, what + ['#pm-clock'], f'{way}, ten at {w}x{h}: all of what is under the picture', box='#pm-turn')
                await inside(tv, ['#pm-stage', '#pm-turn', '#pm-endbtn'], f'{way}, ten at {w}x{h}: the picture')
                await inside(tv, ['#pm-score .pm-score-row'], f'{way}, ten at {w}x{h}: every player', box='.pm-side')
                await no_sideways(tv, f'{way}, ten at {w}x{h}: nothing sideways')
                st = await tv.rect('#pm-stage')
                check(f'{way}, ten at {w}x{h}: a picture of a fair size', st[2] >= min(w * 0.45, 540))
                await tv.shot(f'crowd-{way}-watch-{w}x{h}')
            for w, h in [(1366, 650), (1280, 600), (1920, 800), (1024, 700)]:
                await tv.device(w, h, dpr=1)
                await settled(tv)
                await inside(tv, ['#pm-score .pm-score-row'], f'{way}, ten in a low window, {w}x{h}: every player', box='.pm-side')
            if way == 'team':
                # a line of its own that has grown far longer than a player's can, with places to press: the trailer keeps its size
                await tv.js("""(() => { const T = PM.test.tv(), m = T.m; T.long = m.team.line; m.team.line = []; m.players.find((p) => p.id === m.cur.who).kind = 'local';
                  for (let y = 1930; m.team.line.length < 45; y += 2) m.team.line.push({ id: 'l' + y, y, t: 'A film with quite a long title ' + y, sv: '' });
                  PM.test.sync(); return 1; })()""")
                for w, h in [(1920, 1080), (1440, 900), (1024, 768)]:
                    await tv.device(w, h, dpr=1)
                    await settled(tv)
                    await inside(tv, ['#pm-line .pm-slot', '#pm-line .pm-card-film', '#pm-line .pm-chip', '#pm-lock'], f'a team\'s forty-five films at {w}x{h}: every one, and every place', box='#pm-turn')
                    st = await tv.rect('#pm-stage')
                    check(f'a team\'s forty-five films at {w}x{h}: a picture of a fair size', st[2] >= w * 0.36)
                    check(f'a team\'s forty-five films at {w}x{h}: every year whole, and every place wide enough to press', [await tv.js(CUT_SHORT + "('#pm-line .pm-card-year')"),
                          await tv.js("Math.min(...[...document.querySelectorAll('#pm-line .pm-slot')].map((e) => e.getBoundingClientRect().width)) >= 24")], [[], True])
                    check(f'a team\'s forty-five films at {w}x{h}: films and places as small as they get', await tv.js("""(() => {
                      const em = parseFloat(getComputedStyle(document.getElementById('pm-line')).fontSize), of = (s) => { const r = document.querySelector(s).getBoundingClientRect(); return [r.width / em, r.height / em]; };
                      const film = of('#pm-line > .pm-card-film'), place = of('#pm-line > .pm-slot:not(.has-chip)'); return film[0] < 3.6 && film[1] < 3 && place[0] < 1.7; })()"""))
                    await tv.shot(f'crowd-long-{w}x{h}')
                await tv.device(1024, 560, dpr=1)
                await settled(tv)
                st = await tv.rect('#pm-stage')
                check('and in a window with no room for them all the picture is not squeezed away: the page scrolls', [st[2] >= 220, abs(st[2] / st[3] - 16 / 9) < 0.03, await tv.reachable('#pm-lock')], [True] * 3)
                await tv.js("(() => { const T = PM.test.tv(); T.m.team.line = T.long; T.m.players.forEach((p) => { p.kind = 'phone'; }); PM.test.sync(); return 1; })()")
            await tv.device(1440, 900, dpr=1)
            if way == 'all':
                await tv.js("(PM.test.tv().m.players.slice(1, 4).forEach((p) => { p.online = false; }), 1)")
                await tv.js("""(() => { const G = PM_GAME, m = PM.test.tv().m, y = m.cur.card.y;
                  m.order.forEach((pid, i) => { const p = m.players.find((q) => q.id === pid), at = p.line.filter((c) => c.y <= y).length;
                    if (i % 4 === 3) return; G.guess(m, pid, i % 3 ? null : y); G.pick(m, pid, i % 2 ? at : at ? 0 : p.line.length); G.lock(m, pid); });
                  G.reveal(m); PM.test.sync(); return 1; })()""")
            else:
                await tv.js(PLAY + '(1, false)')
            check(f'{way}: the answer', (await tv.state())['phase'], 'reveal')
            for w, h in sizes:
                await tv.device(w, h, dpr=1)
                await settled(tv)
                what = ['#pm-everyone .pm-every'] if way == 'all' else ['#pm-line .is-wrong', '#pm-line .is-answer', '#pm-line .pm-card-film']
                await inside(tv, what + ['#pm-next', '#pm-strike'], f'{way}, the answer with ten at {w}x{h}: all of what is under the picture', box='#pm-turn')
                await inside(tv, ['#pm-stage', '#pm-score .pm-score-row', '#pm-turn'], f'{way}, the answer with ten at {w}x{h}: the picture and every player')
                st = await tv.rect('#pm-stage')
                check(f'{way}, the answer with ten at {w}x{h}: a picture of a fair size', st[2] >= min(w * 0.45, 540))
                await tv.shot(f'crowd-{way}-reveal-{w}x{h}')
            if way == 'team':
                # eight, in a window where the team's own stub has two rows
                await tv.js("(() => { const { m } = PM.test.tv(); for (const id of m.order.filter((x) => x !== m.cur.who).slice(0, 2)) PM_GAME.remove(m, id); PM.test.sync(); return 1; })()")
                for h in range(600, 861, 20):
                    await tv.device(1024, h, dpr=1)
                    await settled(tv)
                    await inside(tv, ['#pm-score .pm-score-row'], f'a team of eight at 1024x{h}: every player', box='.pm-side')
            check(f'no errors ({way})', tv.errors, [])
        finally:
            await br.end()

    await asyncio.gather(one('all'), one('team'))


# ── A game kept ───────────────────────────────────────────────────────────

# The game as it is: all that must be the same when it is taken up again.
SAME = """(({ phase, round, turn, order, film, shown, deck, players, cur, team, log, gameId }) => JSON.stringify([phase, round, turn, order, film, shown, deck,
  players.map((p) => [p.id, p.name, p.kind, p.color, p.tickets, p.line]), cur && [cur.who, cur.card, cur.slot, cur.year, cur.out], team, log, gameId]))(PM.inspect())"""
# Whether the browser would ask before the page is left.
ASKS = "((e) => { window.dispatchEvent(e); return e.defaultPrevented; })(new Event('beforeunload', { cancelable: true }))"
STORED = "JSON.parse(localStorage.getItem('premiar.game.v1') || 'null')"


async def reload(tv):
    """The page loaded again, as a person does it. (What the test had set in it is gone.)"""
    await tv.js("(window.__old = true, 1)")
    await tv.call('Page.reload')
    await tv.until("!window.__old && document.readyState === 'complete' && typeof PM === 'object' && !!PM.test.tv().m", 15)


async def kept():
    relay = Relay()
    await relay.start()
    br = await Browser(relay=relay.address).start()
    try:
        tv = await big_screen(br, settings={'goal': 10, 'tickets': 2, 'doubtSec': 20})
        code = (await tv.state())['room']
        ada = await join_room(br, code, 'Ada')
        bea = await join_room(br, code, 'Bea')
        await add_local(tv, 'Carl')
        check('with no game under way the page is left without a question, and nothing is kept', [await tv.js(ASKS), await tv.js(STORED)], [False, None])
        await tv.click_on('#pm-start')
        await tv.until("PM.inspect().phase === 'watch'", 5)
        await tv.js(PLAY + '(4, true)')
        await tv.click_on('#pm-next')
        for _ in range(3):
            if (await turn(tv))['who']['name'] == 'Carl':
                break
            await tv.js(PLAY + '(1, true)')
            await tv.click_on('#pm-next')
        t = await turn(tv)
        await tv.click_on(f'#pm-line .pm-slot[data-slot="{t["right"]}"]')
        await tv.type_into('#pm-year', '1999')
        await tv.until("PM.inspect().cur.year === 1999", 3)
        was = await tv.js(SAME)
        check('a game under way is kept, so the page is left without a question', [await tv.js(ASKS), await tv.js(STORED + '.id === PM.inspect().gameId')], [False, True])
        film = (await tv.state())['film']

        # loaded again
        await ada.until(f"PM.inspect().v.film === {film}", 3)
        for p in (ada, bea):
            await p.js(SEEN)
        await reload(tv)
        check('loaded again in the middle of it: the page asks whether to go on', await tv.until("document.getElementById('pm-back').open", 5))
        text = await tv.text('#pm-back-text')
        check('with when it was', bool(re.fullmatch(r'The page was closed or loaded again in the middle of a game \(\d\d:\d\d\)\. It is as you left it\. Phones that still have the game open come back by themselves\.', text)), True)
        lines = {p['name']: len(p['line']) for p in t['s']['players']}
        check('and how it stood', [await tv.text('#pm-back-how'), await tv.js("Object.fromEntries([...document.querySelectorAll('#pm-back-list li')].map((e) => [e.querySelector('span:nth-child(2)').textContent, e.querySelector('b').textContent]))")],
              [f"In turns · Round {t['s']['round']} · first to 10 films", {n: '1 film' if k == 1 else f'{k} films' for n, k in lines.items()}])
        check('"Go on" has the keyboard', await tv.js("document.activeElement.id"), 'pm-back-go')
        check('the phones know that the game is away, and wait', await everyone_sees([ada, bea], "PM.inspect().away && document.getElementById('pm-ph-awaytext').textContent === 'The game is away. Waiting for it to come back…'", 5))
        await ada.shot('kept-phone-waits')
        await tv.shot('kept-asks')
        for _ in range(3):
            await tv.key('Escape', vk=27)
        check('it wants an answer: Escape does not put it away', [await tv.js("document.getElementById('pm-back').open"), (await tv.state())['kept'] != ''], [True, True])
        await tv.js(WATCH)
        await tv.key('Enter', vk=13, text='\r')
        check('Go on: the game is there, everything as it was', [await tv.until("PM.inspect().phase === 'watch' && !document.getElementById('pm-back').open", 3), await tv.js(SAME) == was], [True, True])
        check('the place and the year too', [await tv.js("(document.querySelector('#pm-line .is-picked') || { dataset: {} }).dataset.slot"), await tv.js("document.getElementById('pm-year').value")], [str(t['right']), '1999'])
        check('the trailer is on its way', (await tv.state())['video']['src'], CLIP)
        check('in the same room', [await tv.until("PM.inspect().relay === 'open'", 5), (await tv.state())['room']], [True, code])
        check('and its phones are back by themselves', await everyone_sees([ada, bea], "window.__seen.includes('waiting') && " + OPEN, 10))
        check('none of them was shown as out of contact', [await tv.js("__away"), await tv.until("!PM.inspect().held.length", 3)], [[], True])
        check('with the same turn on them', await ada.until(f"PM.inspect().v.film === {film} && PM.inspect().v.phase === 'watch'", 3))
        await tv.click_on('#pm-lock')
        await ada.until("PM.inspect().v.phase === 'doubt'", 3)
        await ada.tap_on('#pm-ph-pass')
        check('their presses reach the game', await tv.until("PM.inspect().cur.passed.length === 1", 3))

        # "Play alone" pressed at once, before the page has heard from the other tabs whether the game is open in one of them
        await tv.call('Page.addScriptToEvaluateOnNewDocument', {'source': """if (location.host && sessionStorage.getItem('early')) {
          sessionStorage.removeItem('early');
          const h = setInterval(() => {
            if (typeof PM === 'undefined' || !PM.test.tv().asking) return;
            clearInterval(h);
            document.getElementById('pm-alone').click();
            window.__early = PM.inspect().phase;
          }, 5);
        }"""})
        await tv.js("(sessionStorage.setItem('early', '1'), 1)")
        await reload(tv)
        check('a game cannot be begun before the one that was kept is offered', [await tv.until("document.getElementById('pm-back').open", 5), await tv.js('window.__early'), await tv.js(STORED + '.id === PM.inspect().kept')], [True, 'lobby', True])

        # afresh
        await tv.click_on('#pm-back-new')
        check('Start afresh: the waiting room, with the same players', [await tv.until("PM.inspect().phase === 'lobby'", 3), sorted(p['name'] for p in (await tv.state())['players'])], [True, ['Ada', 'Bea', 'Carl']])
        check('the game is no longer kept', await tv.js(STORED), None)
        check('the phones are there too', await everyone_sees([ada, bea], "PM.inspect().screen === 'wait' && PM.inspect().connected", 10))
        await tv.click_on('#pm-start')
        await tv.until("PM.inspect().phase === 'watch'", 5)
        await tv.js("(PM.test.noAsk = true, 1)")
        await tv.click_on('#pm-endbtn')
        await tv.until("PM.inspect().phase === 'over'", 3)
        check('a game that has ended is not kept', await tv.js(STORED), None)
        check('no errors (the big screen)', tv.errors, [])

        # one browser, two tabs
        await tv.click_on('#pm-again')
        await tv.until("PM.inspect().phase === 'watch'", 5)
        two = await br.again(tv, 'the second tab')
        await two.device(1440, 900, dpr=1)
        await two.go(URL)
        await two.until("PM.inspect().relay === 'open'", 8)
        s2 = await two.state()
        check('another tab of the same browser is not offered a game that is open in the first', [s2['kept'], await two.js("document.getElementById('pm-back').open"), s2['phase'], s2['room'] != code], ['', False, 'lobby', True])
        check('and leaves it alone', await two.js(STORED + '.id') == (await tv.state())['gameId'])
        # a game of its own there: what is kept is the one that changed last, and the end of one is not the end of the other
        await two.js(f"(PM.test.cards = {json.dumps(films())}, PM.test.noAsk = true, 1)")
        await add_local(two, 'Dora')
        await two.click_on('#pm-start')
        await two.until("PM.inspect().phase === 'watch'", 5)
        own_game = await two.js(STORED + '.id === PM.inspect().gameId')
        await tv.js('(PM.test.sync(), 1)')
        await two.click_on('#pm-endbtn')
        await two.until("PM.inspect().phase === 'over'", 3)
        check('the end of a game in the second tab leaves the first tab’s kept', [own_game, await two.js('(' + STORED + ' || {}).id') == (await tv.state())['gameId']], [True, True])
        await br.close(tv)
        check('the phones wait for the game that was closed', await everyone_sees([ada, bea], "PM.inspect().away", 8))
        await reload(two)
        check('the first closed: the second offers its game', await two.until("document.getElementById('pm-back').open", 5))
        three = await br.again(two, 'the third tab')
        await three.device(1440, 900, dpr=1)
        await three.go(URL)
        await three.until("document.getElementById('pm-back').open", 5)
        await two.js("(document.getElementById('pm-back-go').addEventListener('click', () => { window.__held = PM.inspect().held; }), 1)")
        await two.click_on('#pm-back-go')
        check('its phones have a while to come back in before they are out of contact', sorted(await two.js('window.__held')), sorted([(await p.state())['pid'] for p in (ada, bea)]))
        check('taken up in one tab, another that offered it puts its question away', [await two.until("PM.inspect().phase === 'watch'", 3), await three.until("!document.getElementById('pm-back').open && PM.inspect().phase === 'lobby'", 3)], [True, True])
        check('and has a room of its own', [await three.until("PM.inspect().relay === 'open'", 8), (await three.state())['room'] not in ('', code)], [True, True])
        check('the phones are with the game', [await everyone_sees([ada, bea], OPEN, 10), (await two.state())['room'], sorted((await two.state())['links'])], [True, code, sorted([(await p.state())['pid'] for p in (ada, bea)])])
        await br.close(three)
        # a tab that is slow to say that it has the game: the question is put, and goes when the word comes
        await two.js("(({ bc }) => { const said = bc.onmessage; bc.onmessage = (e) => setTimeout(() => said(e), 1200); return 1; })(PM.test.tv())")
        four = await br.again(two, 'the fourth tab')
        await four.device(1440, 900, dpr=1)
        await four.go(URL)
        check('a tab that is slow to say that it has the game: the question of the other goes when it does', [await four.until("document.getElementById('pm-back').open", 5), await four.until("!document.getElementById('pm-back').open", 5),
              await four.until("PM.inspect().relay === 'open'", 8), (await four.state())['kept'], (await four.state())['room'] not in ('', code)], [True, True, True, '', True])
        check('no errors (the fourth tab)', four.errors, [])
        await br.close(four)

        # kept too long ago, or not to be read
        await two.js("(() => { const k = JSON.parse(localStorage.getItem('premiar.game.v1')); window.__keep = JSON.stringify(k); sessionStorage.setItem('keep', window.__keep); return 1; })()")
        for label, change in [('more than twelve hours old', "k.at -= 12.1 * 3600000"), ('of another make', "k.match.v = 99"), ('with no films in it', "k.match.players = []"), ('that is no game', "k.match = 'x'")]:
            # (the page writes the game down as it goes: what is changed here must be the last word)
            await two.call('Page.navigate', {'url': ORIGIN + '/premiar/tests/clip.mp4'})
            await two.until("location.pathname.endsWith('clip.mp4')", 5)
            await two.js(f"(() => {{ const k = JSON.parse(sessionStorage.getItem('keep')); {change}; localStorage.setItem('premiar.game.v1', JSON.stringify(k)); return 1; }})()")
            await two.go(URL)
            await two.until("PM.inspect().relay === 'open'", 8)
            check(f'a game {label} is not offered, and is forgotten', [await two.js("document.getElementById('pm-back').open"), (await two.state())['phase'], await two.js(STORED)], [False, 'lobby', None])
        for p in (two, three, ada, bea):
            check(f'no errors ({p.name})', p.errors, [])

        # a browser that keeps nothing
        full = await big_screen(br, pre="""
          const put = Storage.prototype.setItem;
          Storage.prototype.setItem = function (k, v) { if (window.__full && k === 'premiar.game.v1') throw new DOMException('full', 'QuotaExceededError'); return put.call(this, k, v); };""")
        await full.js("(window.__full = true, 1)")
        await add_local(full, 'Eva')
        await full.click_on('#pm-start')
        await full.until("PM.inspect().phase === 'watch'", 5)
        check('where the game cannot be kept, the browser asks before the page is left', [await full.js(STORED), await full.js(ASKS)], [None, True])
        await full.js("(window.__full = false, 1)")
        await full.click_on('#pm-line .pm-slot')
        check('and no longer once it can', [await full.js(STORED + ' !== null'), await full.js(ASKS)], [True, False])
        # its page closed: the phones of a game that is kept wait, those of one that is not are told
        fay = await join_room(br, (await full.state())['room'], 'Fay')
        await fay.until("PM.inspect().screen === 'play'", 5)
        await full.js("(window.__full = true, 1)")
        await full.click_on('#pm-line .pm-slot:last-child')
        check('no errors (nothing kept)', full.errors, [])
        await br.close(full)
        check('its page closed: with nothing to come back to, a phone is told that it is over', [await fay.until("PM.inspect().lost", 10), await fay.text('#pm-ph-losttext')], [True, 'The game is over, or its page was closed.'])
        check('no errors (its phone)', fay.errors, [])
    finally:
        await br.end()
        relay.stop()


# ── The time to place a film ──────────────────────────────────────────────

CLOCK = "(({ clock }) => clock && [clock.kind, clock.total, clock.runs])(PM.inspect())"
CLOCK_SAYS = "((b) => [b.getClientRects().length > 0, b.querySelector('.pm-clock-secs').textContent, b.getAttribute('aria-label'), b.dataset.low])(document.getElementById('pm-clock'))"
LEFT = "PM.inspect().clock.left"


async def stands(tv, for_ms=350):
    """Whether the clock stands still: the same time left, that long after."""
    a = await tv.js(LEFT)
    await asyncio.sleep(for_ms / 1000)
    return await tv.js(LEFT) == a


async def timed():
    br = await Browser().start()
    try:
        tv = await big_screen(br, settings={'goal': 5, 'tickets': 2, 'placeSec': 15, 'doubtSec': 20, 'clip': 30})
        ada = await join(br, tv, 'Ada', by='paste')
        await add_local(tv, 'Bo')
        await tv.click_on('#pm-start')
        await tv.until("PM.inspect().phase === 'watch'", 5)
        await playing(tv)
        for _ in range(2):
            if (await turn(tv))['who']['name'] == 'Bo':
                break
            await tv.js(PLAY + '(1, true)')
            await tv.click_on('#pm-next')
            await playing(tv)
        check('a time to place the film: the clock is there from the start', [await tv.js(CLOCK), await tv.js(CLOCK_SAYS)], [['place', 15000, False], [True, '15', 'The time left to place it', 'false']])
        check('and stands still while the trailer plays', await stands(tv))
        await tv.js(TO_LIMIT)
        check('the picture has stopped: it runs', [await tv.until("PM.inspect().video.state === 'held'", 10), await tv.until(LEFT + ' < 14600', 3), await tv.js(CLOCK)], [True, True, ['place', 15000, True]])
        await tv.js(ENOUGH)
        check('on the phone as well', [await ada.until("PM.inspect().clock === 'place'", 3)], [True])
        await tv.click_on('#pm-helpbtn')
        await tv.until("!PM.inspect().clock.runs", 2)
        check('it stands still under Help', await stands(tv))
        await tv.click_on('#pm-help [data-close]')
        check('and runs again', await tv.until("PM.inspect().clock.runs", 2))
        await tv.shot('timed-place')
        await tv.click_on('#pm-curtain-btn')
        check('watched again: it stands still meanwhile', [await playing(tv, 4), await stands(tv)], [True, True])
        await tv.js(TO_LIMIT)
        await tv.until("PM.inspect().video.state === 'held'", 10)
        await tv.js("(PM.test.tv().clock.left = 4000, 1)")
        check('its last five seconds are marked', await tv.until("document.getElementById('pm-clock').dataset.low === 'true'", 2))
        await tv.js("(PM.test.tv().clock.left = 200, 1)")
        check('the time is up with no place pointed at: the answer, and no film', [await tv.until("PM.inspect().phase === 'reveal'", 3), (await tv.state())['cur']['result']['late'], await tv.text('#pm-turn-lead')],
              [True, True, 'The time is up, and no place was pointed at.'])
        check('the other could not doubt what was not placed', [next(p for p in (await tv.state())['players'] if p['name'] == 'Ada')['tickets'], await tv.shown('#pm-clock')], [2, False])

        # Ada, on the phone: a place pointed at counts
        await tv.click_on('#pm-next')
        await playing(tv)
        t = await turn(tv)
        check('Ada’s turn', t['who']['name'], 'Ada')
        await ada.until(f"PM.inspect().v.film === {t['s']['film']}", 3)
        check('Ada’s phone has the clock, still while the trailer plays', [await ada.shown('#pm-ph-clock'), await ada.js("document.querySelector('#pm-ph-clock .pm-clock-secs').textContent"), await ada.js("PM.test.ph().held")], [True, '15', True])
        # (as if it had stood so for four seconds: a press on the phone draws its clock again)
        check('no time goes from it when a place is pointed at meanwhile', await ada.js(f"""(PM.test.ph().leftAt -= 4000, document.querySelector('#pm-ph-line .pm-slot[data-slot="{t["wrong"]}"]').click(),
            document.querySelector('#pm-ph-clock .pm-clock-secs').textContent)"""), '15')
        await tv.js(TO_LIMIT)
        await tv.until("PM.inspect().video.state === 'held'", 10)
        check('and running when it has stopped', [await ada.until("!PM.test.ph().held", 3), await ada.until("Number(document.querySelector('#pm-ph-clock .pm-clock-secs').textContent) < 15", 3)], [True, True])
        await tv.js(ENOUGH)
        await ada.shot('timed-phone')
        await ada.tap_on(f'#pm-ph-line .pm-slot[data-slot="{t["right"]}"]')
        await tv.until(f"PM.inspect().cur.slot === {t['right']}", 3)
        await tv.js("(PM.test.tv().clock.left = 200, 1)")
        check('the time is up with a place pointed at: that is where it goes, and the other may doubt', await tv.until("PM.inspect().phase === 'doubt' && PM.inspect().cur.locked", 3))
        check('the clock is the doubt’s now', [(await tv.js(CLOCK))[:2], (await tv.js(CLOCK_SAYS))[2]], [['doubt', 20000], 'The time left to doubt'])
        await tv.js("(PM.test.tv().clock.left = 200, 1)")
        check('and when that is up the answer comes', [await tv.until("PM.inspect().phase === 'reveal'", 3), (await tv.state())['cur']['result']['right']], [True, True])
        for p in (tv, ada):
            check(f'no errors ({p.name})', p.errors, [])
    finally:
        await br.end()


# ── A film that does not count ────────────────────────────────────────────

async def struck():
    br = await Browser().start()
    try:
        tv = await big_screen(br, settings={'goal': 5, 'tickets': 2, 'doubtSec': 20})
        await add_local(tv, 'Anna')
        await add_local(tv, 'Bo')
        await tv.click_on('#pm-start')
        await tv.until("PM.inspect().phase === 'watch'", 5)
        await playing(tv)
        t = await turn(tv)
        me, other = t['who']['name'], next(p['name'] for p in t['s']['players'] if p['id'] != t['who']['id'])
        check('nothing to take out before the answer', await tv.shown('#pm-strike'), False)
        await place_here(tv, t['wrong'])
        await tv.until("PM.inspect().phase === 'doubt'", 3)
        await tv.click_on('#pm-doubt-locals button')
        await tv.click_on(f'#pm-line .pm-slot[data-slot="{t["right"]}"]')
        await tv.until("PM.inspect().phase === 'reveal'", 3)
        have = {p['name']: [len(p['line']), p['tickets']] for p in (await tv.state())['players']}
        check('a doubter took it, for a ticket', have, {me: [1, 2], other: [2, 1]})
        await tv.click_on('#pm-strike')
        check('"It does not count…" asks first, by the film’s name', [await tv.until("document.getElementById('pm-strikeask').open", 3), await tv.text('#pm-strikeask-title'), await tv.js("document.activeElement.id")],
              [True, f"Take “Film {t['y']}” out?", 'pm-strike-no'])
        await tv.shot('struck-asks')
        await tv.key('Enter', vk=13, text='\r')
        check('Enter keeps it', [await tv.js("document.getElementById('pm-strikeask').open"), (await tv.state())['phase'], (await tv.state())['struck']], [False, 'reveal', []])
        await tv.click_on('#pm-strike')
        await tv.click_on('#pm-strike-yes')
        s = await tv.state()
        check('taken out: films and tickets are as they were', [s['phase'], {p['name']: [len(p['line']), p['tickets']] for p in s['players']}], ['watch', {me: [1, 2], other: [1, 2]}])
        check('the same player has another film, and the game has shown none yet', [s['cur']['who'] == t['who']['id'], s['cur']['card']['y'] != t['y'], s['round'], s['shown'], s['log']], [True, True, 1, 1, []])
        check('it plays', await playing(tv))
        kept_as = [{'id': t['s']['cur']['card']['id'], 'y': t['y'], 't': f"Film {t['y']}", 'by': ''}]
        check('the film is remembered', [s['struck'], await tv.js("JSON.parse(localStorage.getItem('premiar.v1')).struck")], [kept_as, kept_as])
        # a question about a film that is no longer the one shown goes away
        t = await turn(tv)
        await place_here(tv, t['right'])
        await tv.click_on('#pm-reveal')
        await tv.until("PM.inspect().phase === 'reveal'", 3)
        await tv.click_on('#pm-strike')
        await tv.js("(PM_GAME.next(PM.test.tv().m), PM.test.sync(), 1)")
        check('the question goes when the next film is there', await tv.js("document.getElementById('pm-strikeask').open"), False)
        await tv.click_on('#pm-endbtn')
        await tv.click_on('#pm-tolobby')

        # in Settings, with the deck's own films
        real = await tv.js("(() => { const c = PM_DECK.pool(PM.inspect().settings)[0]; return { id: c.id, y: c.y, t: c.t }; })()")
        await tv.js("(PM.test.cards = null, 1)")
        await tv.click_on('#pm-setbtn2')
        n = int((await tv.text('#pm-set-count')).split()[0])
        await tv.js(f"(PM.test.tv().struck.push(Object.assign({json.dumps(real)}, {{ by: '' }})), 1)")
        await tv.click_on('#pm-settings [data-close]')
        await tv.click_on('#pm-setbtn2')
        check('a film taken out is not among those drawn from', await tv.text('#pm-set-count'), f'{n - 1} films to draw from')
        check('nor is it dealt', await tv.js(f"(() => {{ const T = PM.test.tv(); T.recent = []; return PM.test.gameCards().some((c) => c.id === {json.dumps(real['id'])}); }})()"), False)
        check('Settings name how many', [await tv.shown('#pm-struck'), await tv.text('#pm-struck-head')], [True, 'Taken out of the game: 2'])
        await tv.click_on('#pm-struck-head')
        check('and which, the last first', await tv.js("[...document.querySelectorAll('#pm-struck-list li > span')].map((e) => e.textContent)"), [f"{real['y']} {real['t']}", f"{kept_as[0]['y']} {kept_as[0]['t']}"])
        await tv.js("(document.getElementById('pm-struck').scrollIntoView({ block: 'end' }), 1)")
        await tv.shot('struck-settings')
        await tv.js("(navigator.clipboard.writeText = async (s) => { window.__copied = s; }, 1)")
        await tv.click_on('#pm-struck-copy')
        check('the list can be copied, with the page of each trailer', [await tv.until("document.getElementById('pm-struck-note').textContent === 'Copied.'", 3), (await tv.js("__copied")).split('\n')[0].startswith(f"{kept_as[0]['y']} {kept_as[0]['t']}"), 'https://' in (await tv.js("__copied")).split('\n')[1]], [True, True, True])
        await tv.click_on('#pm-struck-list li:first-child button')
        check('put back: it can be shown again', [await tv.text('#pm-set-count'), await tv.text('#pm-struck-head'), [x['id'] for x in await tv.js("JSON.parse(localStorage.getItem('premiar.v1')).struck")]],
              [f'{n} films to draw from', 'Taken out of the game: 1', [kept_as[0]['id']]])
        await tv.click_on('#pm-struck-list li:first-child button')
        check('with none left the list is gone', [await tv.shown('#pm-struck'), await tv.js("JSON.parse(localStorage.getItem('premiar.v1')).struck")], [False, []])
        check('no errors', tv.errors, [])
    finally:
        await br.end()


# ── A list of one's own ───────────────────────────────────────────────────

async def own():
    br = await Browser().start()
    try:
        tv = await big_screen(br, settings={'goal': 5, 'tickets': 2, 'clip': 0}, pre=TUBE)
        await tv.js("(PM.test.YT = window.__YT, PM.test.cards = null, 1)")
        await add_local(tv, 'Anna')
        await add_local(tv, 'Bo')
        await tv.click_on('#pm-setbtn2')
        n = int((await tv.text('#pm-set-count')).split()[0])
        check('a list of one’s own is not used until there is one', [await tv.js(SET + "['pm-own']"), await tv.text('#pm-ownbtn'), await tv.text('#pm-ownhas')], ['no', 'Write the list…', ''])
        await tv.click_on('#pm-ownbtn')
        check('the list opens over Settings, ready to be written', [await tv.js("document.getElementById('pm-own').open"), await tv.js("document.activeElement.id"), await tv.text('#pm-own-read')], [True, 'pm-own-text', ''])
        await tv.call('Input.insertText', {'text': '1994; First of Ours; https://youtu.be/aaaaaaaaa01\n'})
        check('what is written is read as it is typed', await tv.text('#pm-own-read'), '1 film can be shown.')
        await tv.call('Input.insertText', {'text': '1987; Second of Ours; https://www.youtube.com/watch?v=aaaaaaaaa02\nno year here; https://youtu.be/aaaaaaaaa03\n2001; No Address\n1999; Again; https://youtu.be/aaaaaaaaa01\n'})
        check('with what could not be, by its line and why', [await tv.text('#pm-own-read'), await tv.js("[...document.querySelectorAll('#pm-own-bad li')].map((e) => e.textContent)")],
              ['2 films can be shown.', ['Line 3: no year.', 'Line 4: no address of a video on YouTube.', 'Line 5: a video that is in the list already.']])
        await tv.shot('own-list')
        await tv.click_on('#pm-own [data-close].pm-go')
        check('Done: the list is among the others at once', [await tv.js("document.getElementById('pm-own').open"), await tv.js("document.getElementById('pm-settings').open"), await tv.js(SET + "['pm-own']"), await tv.text('#pm-ownbtn'), await tv.text('#pm-ownhas')],
              [False, True, 'mix', 'Change the list…', '2 in it'])
        check('and counted', await tv.text('#pm-set-count'), f'{n + 2} films to draw from')
        check('and kept', (await tv.js("JSON.parse(localStorage.getItem('premiar.v1')).own.films")).startswith('1994; First of Ours; '))
        await tv.click_on('#pm-settings label[for="pm-own-no"]')
        await tv.click_on('#pm-ownbtn')
        await tv.call('Input.insertText', {'text': ' '})
        await tv.click_on('#pm-own [data-close].pm-go')
        check('one that is not to be used is not when it is changed', [await tv.js(SET + "['pm-own']"), await tv.text('#pm-ownhas')], ['no', '2 in it'])
        await tv.click_on('#pm-settings label[for="pm-own-only"]')
        check('only these: the count says that they are too few', [await tv.text('#pm-set-count'), await tv.js("document.getElementById('pm-set-count').dataset.kind"), await tv.shown('#pm-set-pool'), await tv.shown('#pm-set-horror')],
              ['2 films to draw from. Too few for 2 players.', 'bad', False, False])
        await tv.click_on('#pm-settings [data-close].pm-go')
        check('the waiting room says whose list it is, and YouTube’s terms are there', [await tv.text('#pm-setsum'), await tv.shown('#pm-yt-terms')], ['First to 5 films · 2 tickets each · your own list', True])
        await tv.click_on('#pm-start')
        check('too few to start with', [(await tv.state())['phase'], await tv.text('#pm-note')], ['lobby', 'Too few films with these settings: widen them.'])

        # a longer one, written over it
        ours = [(1950 + i, f'Ours {i:02d}', f'https://youtu.be/bbbbbbbbb{i:02d}') for i in range(24)]
        await tv.click_on('#pm-setbtn2')
        await tv.click_on('#pm-ownbtn')
        check('what was written is still there, the lines that could not be read too', (await tv.js("document.getElementById('pm-own-text').value")).count('\n'), 5)
        await tv.type_into('#pm-own-text', '\n'.join(f'{1960 + i}; No Address {i}' for i in range(9)))
        check('of many lines that cannot be read the first are named, and how many more there are', [await tv.text('#pm-own-read'), await tv.js("[...document.querySelectorAll('#pm-own-bad li')].map((e) => e.textContent)")],
              ['0 films can be shown.', [f'Line {i}: no address of a video on YouTube.' for i in range(1, 7)] + ['And 3 lines more.']])
        await tv.type_into('#pm-own-text', '\n'.join('; '.join(map(str, x)) for x in ours))
        check('read', await tv.text('#pm-own-read'), '24 films can be shown.')
        await tv.key('Escape', vk=27)
        check('Escape closes the list and not Settings', [await tv.js("document.getElementById('pm-own').open"), await tv.js("document.getElementById('pm-settings').open"), await tv.text('#pm-ownhas')], [False, True, '24 in it'])
        await tv.key('Escape', vk=27)
        await tv.click_on('#pm-start')
        await tv.until("PM.inspect().phase === 'watch'", 5)
        check('a film of theirs plays in YouTube’s player', [await playing(tv), (await tv.state())['video']['kind'], await tv.js("__yt.players[0].id.startsWith('bbbbbbbbb')")], [True, 'yt', True])
        check('in a game of films still, by its look and its words', [await tv.js("document.documentElement.dataset.pmWhat"), await tv.text('#pm-turn-lead')], ['films', 'Where does the film belong? Choose a place in the line, then “Place it”.'])
        check('with nothing on the player', [await tv.js(ON_TOP), await tv.js(OVERLAP + "('#pm-ctl', '#pm-ytbox iframe')")], ['the player', False])
        check('its last eight seconds are kept for the answer, as any trailer’s', (await tv.state())['video']['limit'], 192)
        t = await turn(tv)
        await place_here(tv, t['right'])
        await tv.click_on('#pm-reveal')
        await tv.until("PM.inspect().phase === 'reveal'", 3)
        check('the answer has the title they wrote', [await tv.text('#pm-answer-title'), await tv.text('#pm-answer-year')], [next(x[1] for x in ours if x[0] == t['y']), str(t['y'])])
        await tv.shot('own-reveal')
        # it does not count: another in its place
        out = t['y']
        await tv.click_on('#pm-strike')
        await tv.click_on('#pm-strike-yes')
        await playing(tv)
        t = await turn(tv)
        await place_here(tv, t['right'])
        await tv.click_on('#pm-reveal')
        await tv.until("PM.inspect().phase === 'reveal'", 3)
        await tv.click_on('#pm-endbtn')
        await tv.click_on('label[for="pm-over-shown"]')
        i = t['y'] - 1950
        check('what was shown leads to its page at YouTube', await tv.js("(a => [a.href, a.getAttribute('aria-label')])(document.querySelector('#pm-shown-list a'))"),
              [f'https://www.youtube.com/watch?v=bbbbbbbbb{i:02d}', f'Open “Ours {i:02d}” at YouTube'])
        # kept for the next visit
        await reload(tv)
        check('the list is there on the next visit', [await tv.text('#pm-setsum'), await tv.js("PM.test.tv().own.films.split('\\n').length")], ['First to 5 films · 2 tickets each · your own list', 24])
        await add_local(tv, 'Anna')
        await add_local(tv, 'Bo')
        await tv.click_on('#pm-setbtn2')
        check('without the film that was taken out', [await tv.text('#pm-set-count'), await tv.js(f"(PM.test.tv().recent = [], PM.test.gameCards().some((c) => c.y === {out}))")], ['23 films to draw from', False])
        await tv.click_on('#pm-ownbtn')
        check('and in its field as it was written', (await tv.js("document.getElementById('pm-own-text').value")).split('\n')[0], '1950; Ours 00; https://youtu.be/bbbbbbbbb00')
        await tv.key('Escape', vk=27)
        await tv.choose('#pm-from', '1960')
        left = sum(1 for y in range(1960, 1974) if y != out)
        check('the years chosen hold for them too; and when they are few the page says so', await tv.text('#pm-set-count'), f'{left} films to draw from. They may run out before the game is over.')
        await tv.choose('#pm-from', '0')
        await tv.click_on('#pm-settings [data-close].pm-go')
        # songs have a list of their own
        await tv.click_on('label[for="pm-lobby-what-music"]')
        check('a game of songs has a list of its own, which is empty: nothing of it is said', [await tv.text('#pm-setsum'), await tv.js("PM.test.tv().own.music")], ['First to 5 songs · 2 tickets each · your own list', ''])
        check('no errors', tv.errors, [])
    finally:
        await br.end()


# ── How loud it is, the keys, and a screen that stays on ──────────────────

LOUD = "(({ video }) => [video.volume, Math.round(document.getElementById('pm-video').volume * 100), video.muted, document.getElementById('pm-vol').value, document.getElementById('pm-mutebtn').getAttribute('aria-pressed')])(PM.inspect())"
# Stands in for the browser's lock on the screen: which are held.
WAKE = """
window.__wake = { held: 0, asked: 0, refuse: false };
Object.defineProperty(navigator, 'wakeLock', { configurable: true, value: { request: async (kind) => {
  __wake.asked++;
  if (__wake.refuse) throw new DOMException('no', 'NotAllowedError');
  __wake.held++;
  const lock = new EventTarget();
  let on = true;
  lock.release = async () => { if (on) { on = false; __wake.held--; lock.dispatchEvent(new Event('release')); } };
  __wake.last = lock;
  return lock;
} } });"""


async def sound():
    br = await Browser().start()
    try:
        tv = await big_screen(br, settings={'goal': 5, 'tickets': 2}, pre=WAKE)
        await add_local(tv, 'Anna')
        await add_local(tv, 'Bo')
        check('in the waiting room the screen may go off', await tv.js("[__wake.asked, __wake.held]"), [0, 0])
        await tv.click_on('#pm-start')
        await playing(tv)
        check('during a game it stays on', await tv.until("__wake.held === 1", 3))
        # (as a browser does when the page is out of sight, and as it comes back)
        await tv.js("(__wake.last.release(), 1)")
        await tv.js("(document.dispatchEvent(new Event('visibilitychange')), 1)")
        check('let go of while the page was out of sight, it is asked for again', [await tv.until("__wake.held === 1", 3), await tv.js("__wake.asked")], [True, 2])
        check('nobody has chosen how loud: the browser’s own is left alone', await tv.js(LOUD), [None, 100, False, '100', 'false'])
        await tv.js("(document.activeElement.blur(), 1)")
        await tv.key('ArrowDown', vk=40)
        await tv.key('ArrowDown', vk=40)
        check('the down arrow: quieter, by a tenth at a time', await tv.js(LOUD), [80, 80, False, '80', 'false'])
        await tv.key('ArrowUp', vk=38)
        check('the up arrow: louder', await tv.js(LOUD), [90, 90, False, '90', 'false'])
        check('kept for the next visit', await tv.js("JSON.parse(localStorage.getItem('premiar.v1')).volume"), 90)
        await tv.key('ArrowUp', vk=38)
        await tv.key('ArrowUp', vk=38)
        check('no louder than it can be', await tv.js(LOUD), [100, 100, False, '100', 'false'])
        await tv.key('ArrowDown', vk=40)
        await tv.key('m', code='KeyM', vk=77, text='m')
        check('M: the sound off', await tv.js(LOUD), [90, 90, True, '0', 'true'])
        await tv.key('m', code='KeyM', vk=77, text='m')
        check('and on, as loud as it was', await tv.js(LOUD), [90, 90, False, '90', 'false'])
        r = await tv.rect('#pm-vol')
        for kind in ('mousePressed', 'mouseReleased'):
            await tv.call('Input.dispatchMouseEvent', {'type': kind, 'x': r[0] + r[2] / 2, 'y': r[1] + r[3] / 2, 'button': 'left', 'clickCount': 1})
        now = await tv.js(LOUD)
        check('the slider by the mouse', [40 <= now[0] <= 60, now[1] == now[0], await tv.js("JSON.parse(localStorage.getItem('premiar.v1')).volume") == now[0]], [True, True, True])
        await tv.js("(document.getElementById('pm-vol').focus(), 1)")
        await tv.key('Home', vk=36)
        check('down to nothing it is off', (await tv.js(LOUD))[1:], [0, True, '0', 'true'])
        await tv.key('ArrowRight', vk=39)
        check('the arrow keys at the slider are the slider’s, and turn it on', [(await tv.js(LOUD))[2:], (await tv.state())['cur']['slot']], [[False, '5', 'false'], None])
        await tv.key('Home', vk=36)
        await tv.click_on('#pm-mutebtn')
        check('the sound button, with the slider at nothing: half', await tv.js(LOUD), [50, 50, False, '50', 'false'])
        # letters in a field are letters
        await tv.js("(document.getElementById('pm-year').focus(), 1)")
        for k in 'mf?':
            await tv.key(k, text=k)
        await tv.key('ArrowUp', vk=38)
        check('in the year’s field the keys are the field’s', [(await tv.js(LOUD))[:3], await tv.js("document.getElementById('pm-year').value"), await tv.js("!!document.fullscreenElement"), await tv.js("document.getElementById('pm-help').open")],
              [[50, 50, False], '', False, False])
        await tv.js("(document.activeElement.blur(), 1)")
        await tv.key('?', text='?')
        check('?: the help', [await tv.js("document.getElementById('pm-help').open"), await tv.js("[...document.querySelectorAll('#pm-help .pm-keys dt')].map((e) => e.textContent)")], [True, ['←→', 'Enter', 'Space', 'P', '↑↓', 'M', 'F', '?']])
        await tv.key('m', text='m')
        await tv.key('Enter', vk=13)
        check('no key goes past an open dialog', [(await tv.js(LOUD))[2], (await tv.state())['phase']], [False, 'watch'])
        await tv.key('Escape', vk=27)
        await tv.js("(document.activeElement.blur(), 1)")
        await tv.key('f', text='f')
        check('F: full screen', await tv.until("!!document.fullscreenElement", 4))
        await tv.key('f', text='f')
        check('and back', await tv.until("!document.fullscreenElement", 4))
        # over: the screen may go off again
        await tv.click_on('#pm-endbtn')
        check('when the game is over the screen may go off again', await tv.until("__wake.held === 0", 3))
        await tv.js("(__wake.refuse = true, 1)")
        await tv.click_on('#pm-again')
        check('a browser that refuses to keep it on is no trouble', [await tv.until("PM.inspect().phase === 'watch'", 3), await playing(tv)], [True, True])
        # the next visit
        await tv.js("(document.activeElement.blur(), 1)")
        await tv.key('ArrowDown', vk=40)
        await reload(tv)
        await tv.until("document.getElementById('pm-back').open", 5)
        await tv.click_on('#pm-back-go')
        check('on the next visit it is as loud as it was left', [await playing(tv), (await tv.js(LOUD))[:2]], [True, [40, 40]])
        await tv.js("(document.getElementById('pm-vol').focus(), 1)")
        await tv.key('Home', vk=36)
        await reload(tv)
        await tv.until("document.getElementById('pm-back').open", 5)
        await tv.click_on('#pm-back-go')
        check('left with the slider at nothing, it is off on the next visit, and the button says so', [await playing(tv), await tv.js(LOUD)], [True, [0, 0, True, '0', 'true']])
        await tv.click_on('#pm-mutebtn')
        check('one press turns it on', await tv.js(LOUD), [50, 50, False, '50', 'false'])
        check('no errors', tv.errors, [])
        await br.close(tv)

        # in YouTube's player, and where a page cannot set it
        tv = await music_screen(br)
        heard = """(() => { const P = __YT.Player; __YT.Player = function (id, o) { P.call(this, id, o); this.loud = null; this.setVolume = (n) => { this.loud = n; }; }; PM.test.YT = __YT; return 1; })()"""
        await tv.js(heard)
        await add_local(tv, 'Anna')
        await tv.click_on('#pm-start')
        await playing(tv)
        check('YouTube’s player is left as loud as it is', await tv.js("__yt.players[0].loud"), None)
        await tv.js("(document.activeElement.blur(), 1)")
        await tv.key('ArrowDown', vk=40)
        check('until someone chooses', [await tv.js("__yt.players[0].loud"), await tv.js("__yt.players[0].muted")], [90, False])
        t = await turn(tv)
        await place_here(tv, t['right'])
        await tv.until("PM.inspect().phase === 'reveal'", 3)
        await tv.click_on('#pm-next')
        await playing(tv)
        check('for the next video too', await tv.js("__yt.players[0].loud"), 90)
        await reload(tv)
        await tv.js(heard)
        await tv.until("document.getElementById('pm-back').open", 5)
        await tv.click_on('#pm-back-go')
        check('and on the next visit, from the first', [await playing(tv), await tv.js("__yt.players[0].loud")], [True, 90])
        await br.close(tv)
        tv = await big_screen(br, pre="\nObject.defineProperty(HTMLMediaElement.prototype, 'volume', { configurable: true, get() { return 1; }, set() {} });")
        await add_local(tv, 'Anna')
        await tv.click_on('#pm-start')
        await playing(tv)
        await tv.js("(document.activeElement.blur(), 1)")
        await tv.key('ArrowDown', vk=40)
        check('where only the device’s own buttons do it (an iPhone, an iPad) there is no slider, and the keys do nothing', [await tv.shown('#pm-vol'), (await tv.state())['video']['volume'], await tv.shown('#pm-mutebtn')], [False, None, True])
        check('no errors (loudness)', tv.errors, [])
    finally:
        await br.end()


# ── Latecomers ────────────────────────────────────────────────────────────

async def late():
    br = await Browser().start()
    try:
        tv = await big_screen(br, settings={'goal': 7, 'tickets': 2})
        ada = await join(br, tv, 'Ada', by='paste')
        await add_local(tv, 'Bo')
        await tv.click_on('#pm-start')
        await playing(tv)
        await tv.js(PLAY + '(4, true)')
        await tv.click_on('#pm-next')
        # someone at the screen
        await tv.click_on('#pm-letin')
        check('the players’ panel: the code, and a name for a player at the screen', [await tv.text('.pm-rejoin-in h3'), await tv.shown('#pm-qr2 svg'), await tv.shown('#pm-lateplayer'), await tv.shown('#pm-rejoin-new'), await tv.text('#pm-rejoin-new')],
              ['Let someone in', True, True, True, 'Someone new begins with as many films as the shortest line has.'])
        await inside(tv, ['#pm-rejoin', '#pm-lateform', '#pm-qr2', '#pm-rejoin-close'], 'all of it in the window')
        await tv.shot('late-panel')
        await tv.type_into('#pm-lateplayer', '   ')
        await tv.click_on('#pm-latego')
        check('no name, no player', [await tv.shown('#pm-rejoin'), len((await tv.state())['players'])], [True, 2])
        await tv.type_into('#pm-lateplayer', 'Eva')
        await tv.key('Enter', vk=13, text='\r')
        s = await tv.state()
        eva = s['players'][-1]
        check('a name, and they are in', [await tv.shown('#pm-rejoin'), eva['name'], eva['kind'], s['order'][-1] == eva['id'], len(eva['line']), eva['tickets']], [False, 'Eva', 'local', True, min(len(p['line']) for p in s['players'][:2]), 2])
        check('with a line in order, of films no one else has', [[c['y'] for c in eva['line']] == sorted(c['y'] for c in eva['line']), {c['id'] for c in eva['line']} & {c['id'] for p in s['players'][:2] for c in p['line']}], [True, set()])
        # the film that was on show is not theirs to doubt
        t = await turn(tv)
        if t['who']['name'] == 'Ada':
            await ada.until(f"PM.inspect().v.film === {t['s']['film']}", 3)
            await ada.tap_on(f'#pm-ph-line .pm-slot[data-slot="{t["wrong"]}"]')
            await ada.tap_on('#pm-ph-lock')
        else:
            await place_here(tv, t['wrong'])
        await tv.until("PM.inspect().phase === 'doubt'", 3)
        check('the film they came in the middle of is not theirs to doubt', any('Eva' in x for x in await tv.js("[...document.querySelectorAll('#pm-doubt-locals button')].map((b) => b.textContent)")), False)
        await tv.click_on('#pm-reveal')
        await tv.until("PM.inspect().phase === 'reveal'", 3)
        # they have their turn
        who = []
        for _ in range(4):
            await tv.js(PLAY + '(1, true)') if (await tv.state())['phase'] == 'watch' else None
            await tv.click_on('#pm-next')
            await tv.until("PM.inspect().phase === 'watch'", 3)
            who.append((await turn(tv))['who']['name'])
        check('their turn comes with the others’', 'Eva' in who)

        # ten in the game
        for n in ('C', 'D', 'E', 'F', 'G', 'H', 'I'):
            await tv.click_on('#pm-letin')
            await tv.type_into('#pm-lateplayer', n)
            await tv.click_on('#pm-latego')
        check('ten are in', len((await tv.state())['order']), 10)
        offer = await tv.js("PM.inspect().offer")
        await tv.click_on('#pm-letin')
        check('there is no room for another: the panel is for those who were in', [await tv.shown('#pm-qr2'), await tv.shown('#pm-lateplayer'), await tv.shown('#pm-rejoin-new')], [True, False, False])
        await tv.until(f"PM.inspect().offer && PM.inspect().offer !== {json.dumps(offer)}", 5)
        extra = await phone(br, 'Extra')
        await extra.go(URL + '#j=' + await tv.js("PM.inspect().offer"))
        await extra.until("PM.inspect().link", 15)
        await tv.js(f"PM.test.paste({json.dumps(await extra.js('PM.inspect().link'))})")
        check('an eleventh phone is turned away, and told why', [await extra.until("PM.inspect().screen === 'refused'", 10), await extra.text('#pm-ph-refh'), await extra.text('#pm-ph-reftext')], [True, 'The game is full', 'Ten players is the most.'])
        await tv.click_on('#pm-rejoin-close')
        for p in (tv, ada, extra):
            check(f'no errors ({p.name})', p.errors, [])
        await tv.js("(PM.test.noAsk = true, 1)")
        await tv.click_on('#pm-endbtn')
        await tv.click_on('#pm-tolobby')
        for _ in range(8):
            await tv.click_on('#pm-plist li:last-child .pm-x')

        # when all place at once, and in a team
        await tv.click_on('label[for="pm-lobby-way-all"]')
        await tv.click_on('#pm-start')
        await playing(tv)
        fay = await join(br, tv, 'Fay', by='paste')
        await fay.until("PM.inspect().screen === 'play'", 5)
        check('all at once: someone new is in from the next film on, and is told so', [await fay.text('#pm-ph-playh'), await fay.text('#pm-ph-playlead'), await fay.shown('#pm-ph-lock'), len((await tv.state())['cur']['picks'])],
              ['Everyone’s turn', 'You are in from the next film on.', False, 2])
        await fay.shot('late-phone')
        await tv.js(PLAY + '(1, true)')
        await tv.click_on('#pm-next')
        check('then the film is theirs too', [await fay.until("!document.getElementById('pm-ph-lock').hidden", 3), len((await tv.state())['cur']['picks'])], [True, 3])
        await tv.click_on('#pm-endbtn')
        await tv.click_on('#pm-tolobby')
        await tv.click_on('label[for="pm-lobby-way-team"]')
        await tv.click_on('#pm-start')
        await playing(tv)
        await tv.click_on('#pm-letin')
        check('a team is told what someone new is to it', await tv.text('#pm-rejoin-new'), 'Someone new comes into the team.')
        await tv.type_into('#pm-lateplayer', 'Gus')
        await tv.click_on('#pm-latego')
        s = await tv.state()
        check('they have no line of their own', [s['players'][-1]['name'], s['players'][-1]['line'], len(s['order'])], ['Gus', [], 4])
        check('no errors (the other ways)', tv.errors + fay.errors, [])
    finally:
        await br.end()


# ── The end of a game ─────────────────────────────────────────────────────

SHOWN = """[...document.querySelectorAll('#pm-shown-list .pm-shown-row')].map((e) => [e.querySelector('.pm-shown-year').textContent, e.querySelector('.pm-shown-title').textContent,
  [...e.querySelectorAll('.pm-shown-who')].map((x) => x.textContent).join() || e.querySelector('.pm-shown-got').textContent, (e.querySelector('a') || {}).href || ''])"""


async def ending():
    br = await Browser().start()
    try:
        tv = await big_screen(br, settings={'goal': 5, 'tickets': 2, 'doubtSec': 20})
        await tv.js("(navigator.clipboard.writeText = async (s) => { if (window.__deny) throw new DOMException('no', 'NotAllowedError'); window.__copied = s; }, 1)")
        await add_local(tv, 'Anna')
        await add_local(tv, 'Bo')
        await tv.click_on('#pm-start')
        await tv.until("PM.inspect().phase === 'watch'", 5)
        # the first: placed right, the year named; the second: wrong, and taken by the one who doubts; the third: another asked for in its place; the fourth: wrong, for no one
        want = []
        t = await turn(tv)
        one, two = t['who']['name'], next(p['name'] for p in t['s']['players'] if p['id'] != t['who']['id'])
        await place_here(tv, t['right'], t['y'])
        await tv.click_on('#pm-reveal')
        want.append([str(t['y']), f"Film {t['y']}", one, ''])
        await tv.click_on('#pm-next')
        t = await turn(tv)
        await place_here(tv, t['wrong'])
        await tv.click_on('#pm-doubt-locals button')
        await tv.click_on(f'#pm-line .pm-slot[data-slot="{t["right"]}"]')
        await tv.until("PM.inspect().phase === 'reveal'", 3)
        want.append([str(t['y']), f"Film {t['y']}", one, ''])
        await tv.click_on('#pm-next')
        t = await turn(tv)
        await tv.click_on('#pm-swap')
        want.append([str(t['y']), f"Film {t['y']}", 'no answer', ''])
        t = await turn(tv)
        await place_here(tv, t['wrong'])
        await tv.click_on('#pm-reveal')
        want.append([str(t['y']), f"Film {t['y']}", 'no one', ''])
        await tv.click_on('#pm-endbtn')
        await tv.until("PM.inspect().phase === 'over'", 3)
        check('the winner first, each with what they did', await tv.js("[...document.querySelectorAll('#pm-over-list .pm-over-row')].map((e) => [e.querySelector('.pm-over-name').textContent, e.querySelector('.pm-over-count').textContent, e.querySelector('.pm-over-fig').textContent])"),
              [[one, '3 films', '1 right · 1 wrong · 1 taken by doubting · 1 year named'], [two, '1 film', '0 right · 1 wrong']])
        check('the lines first; what was shown is a press away', [await tv.shown('#pm-over-list'), await tv.shown('#pm-shown'), await tv.js("[...document.querySelectorAll('#pm-over-pick label')].map((e) => e.textContent)")], [True, False, ['The lines', 'What was shown']])
        # two of the deck's own among them, and a song of YouTube's: they have pages to go to
        real = await tv.js("""(() => { const m = PM.test.tv().m, all = PM_DECK.all(), c = all.find((x) => x.id[0] === 'c'), a = all.find((x) => x.id[0] === 'i');
          m.log[0].card = a; m.log[1].card = c; return [a, c].map((x) => [String(x.y), x.t, PM_DECK.page(x)]); })()""")
        want[0][0:2], want[0][3] = real[0][:2], real[0][2]
        want[1][0:2], want[1][3] = real[1][:2], real[1][2]
        await tv.click_on('label[for="pm-over-shown"]')
        check('what was shown: every film in order, with who got it and the page of its trailer', [await tv.shown('#pm-over-list'), await tv.js(SHOWN)], [False, want])
        check('those pages are the Archive’s and Commons’', [real[0][2].startswith('https://archive.org/details/'), real[1][2].startswith('https://commons.wikimedia.org/')], [True, True])
        check('said to whoever does not see it', await tv.js("[...document.querySelectorAll('#pm-shown-list a')].map((e) => e.getAttribute('aria-label'))"), [f'Open “{real[0][1]}” at archive.org', f'Open “{real[1][1]}” at Wikimedia Commons'])
        await tv.shot('ending-shown')
        await tv.click_on('#pm-shown-copy')
        check('copied as a text', [await tv.until("document.getElementById('pm-shown-note').textContent === 'Copied.'", 3), await tv.js("__copied")], [True, '\n'.join(f'{y} {t} ({w})' for y, t, w, _ in want)])
        await tv.js("(window.__deny = true, 1)")
        await tv.click_on('#pm-shown-copy')
        check('a browser that refuses: said', await tv.until("document.getElementById('pm-shown-note').textContent === 'The browser did not let the page copy it.'", 3))
        await tv.js("(document.getElementById('pm-over-shown').focus(), 1)")
        await tv.key('ArrowLeft', vk=37)
        check('back to the lines by the arrow key', [await tv.shown('#pm-over-list'), await tv.shown('#pm-shown')], [True, False])
        # another game ends as this one did, with its own list
        await tv.click_on('label[for="pm-over-shown"]')
        await tv.click_on('#pm-again')
        await tv.until("PM.inspect().phase === 'watch'", 3)
        await tv.click_on('#pm-endbtn')
        check('the next game’s end has the lines first again, and one trailer is one', [await tv.shown('#pm-over-list'), await tv.shown('#pm-shown'), await tv.text('#pm-over-lead')], [True, False, 'One trailer was shown.'])
        await tv.click_on('label[for="pm-over-shown"]')
        check('a game ended before a film was placed: nothing in the list', await tv.js(SHOWN), [])
        check('shared, with a film each', await tv.text('#pm-over-head'), 'Anna and Bo share the win!')
        # a long game: the list scrolls, and what is round it stays
        await tv.js("(() => { const { log } = PM.test.tv().m; for (let i = 0; i < 40; i++) log.push({ card: { id: 't' + i, y: 1950 + i, t: 'Film ' + i }, who: null, got: [], exact: [], away: false }); PM.test.sync(); return 1; })()")
        for w, h in [(1440, 900), (1024, 768), (820, 1180), (390, 664)]:
            await tv.device(w, h, dpr=1)
            await settled(tv)
            await tv.shot(f'ending-forty-{w}x{h}')
            if w > 400:
                await inside(tv, ['#pm-over-head', '#pm-over-pick', '#pm-shown-list', '#pm-shown-copy', '#pm-again', '#pm-tolobby'], f'forty films shown, at {w}x{h}: what is round the list stays in the window')
            check(f'forty films shown, at {w}x{h}: the first, the last and the buttons can be reached', [await tv.reachable(x) for x in ['#pm-shown-list li:first-child', '#pm-shown-list li:last-child', '#pm-shown-copy', '#pm-again', '#pm-tolobby']], [True] * 5)
        check('no errors', tv.errors, [])
    finally:
        await br.end()


# ── A phone's other buttons ───────────────────────────────────────────────

async def pocket():
    br = await Browser().start()
    try:
        tv = await big_screen(br, settings={'goal': 7, 'tickets': 2, 'clip': 30, 'doubtSec': 20})
        ada = await join(br, tv, 'Ada', by='paste')
        bea = await join(br, tv, 'Bea', by='paste')
        await tv.click_on('#pm-start')
        await playing(tv)
        await tv.js(PLAY + '(4, true)')
        await tv.click_on('#pm-next')
        if (await turn(tv))['who']['name'] != 'Ada':
            await tv.js(PLAY + '(1, true)')
            await tv.click_on('#pm-next')
        t = await turn(tv)
        await ada.until(f"PM.inspect().v.film === {t['s']['film']} && PM.inspect().v.phase === 'watch'", 3)
        # the rules, in the middle of a game
        await ada.tap_on('#pm-ph-helpbtn')
        check('the rules open on a phone in the middle of a game', [await ada.js("document.getElementById('pm-help').open"), await ada.reachable('#pm-help [data-close]')], [True, True])
        await ada.tap_on('#pm-help [data-close]')
        check('and close', await ada.js("document.getElementById('pm-help').open"), False)
        # half the places, and another trailer, for a ticket each
        n = len(t['years']) + 1
        check('what a ticket buys, on the phone', [await ada.text('#pm-ph-halve'), await ada.text('#pm-ph-swap'), await ada.js("document.getElementById('pm-ph-halve').getAttribute('aria-label')"), await bea.shown('#pm-ph-halve')],
              ['Half the places', 'Another trailer', 'Half the places, for a ticket', False])
        await ada.tap_on(f'#pm-ph-line .pm-slot[data-slot="{t["wrong"]}"]')
        await tv.until(f"PM.inspect().cur.slot === {t['wrong']}", 3)
        await ada.tap_on('#pm-ph-halve')
        await tv.until("PM.inspect().cur.out.length > 0", 3)
        s = await tv.state()
        me = next(p for p in s['players'] if p['name'] == 'Ada')
        check('half of them struck out from the phone', [len(s['cur']['out']), t['right'] in s['cur']['out'], me['tickets']], [n // 2, False, 1])
        check('and shown on it', [await ada.until(f"document.querySelectorAll('#pm-ph-line .pm-slot.is-out').length === {n // 2}", 3), await ada.shown('#pm-ph-halve'), await ada.text('#pm-ph-info .pm-ph-tickets')], [True, False, '1'])
        check('low rows that cannot be pressed, each with the years it stood for crossed out', await ada.js(
            "[...document.querySelectorAll('#pm-ph-line .pm-slot.is-out')].every((e) => { const l = e.querySelector('.pm-slot-label'); return e.disabled && e.offsetHeight > 10 && e.offsetHeight < 30 && /\\d{4}/.test(l.textContent) && l.getClientRects().length > 0 && getComputedStyle(l).textDecorationLine === 'line-through'; })"))
        check('a place pointed at that was struck out is pointed at no more', (await ada.state())['sel'] in s['cur']['out'], False)
        await ada.shot('pocket-halved')
        await ada.tap_on('#pm-ph-swap')
        check('another trailer from the phone, for the last ticket', [await tv.until(f"PM.inspect().film === {t['s']['film'] + 1}", 3), next(p for p in (await tv.state())['players'] if p['name'] == 'Ada')['tickets']], [True, 0])
        await ada.until(f"PM.inspect().v.film === {t['s']['film'] + 1}", 3)
        check('with no ticket left neither can be bought', await ada.js("[document.getElementById('pm-ph-halve').disabled, document.getElementById('pm-ph-swap').disabled]"), [True, True])

        # the picture has stopped: seen again, asked for on the phone
        await playing(tv)
        check('while the trailer plays there is nothing to ask for', await ada.shown('#pm-ph-pic'), False)
        # (messages no phone of ours sends; what comes after them on the same connection says that they have been read)
        by_hand = "((...all) => { for (const x of all) PM.test.ph().link.send(Object.assign({ film: PM.inspect().v.film }, x)); return 1; })"
        await tv.until("PM.inspect().video.time > 1", 5)
        film = (await tv.state())['film']
        await ada.js(by_hand + "({ t: 'replay' }, { t: 'other' }, { t: 'pick', slot: 0 })")
        check('nor to be had by a message', [await tv.until("PM.inspect().cur.slot === 0", 3), (await tv.state())['video']['time'] > 1, (await tv.state())['film'] == film], [True, True, True])
        await tv.js(TO_LIMIT)
        await tv.until("PM.inspect().video.state === 'held'", 10)
        check('the picture has stopped: the phone on turn can have it again, the other cannot', [await ada.until("!document.getElementById('pm-ph-replay').hidden", 3), await ada.shown('#pm-ph-replay'), await ada.shown('#pm-ph-other'), await bea.shown('#pm-ph-replay')], [True, True, False, False])
        await ada.shot('pocket-still')
        await tv.js(FACES_STAY)
        await bea.js(by_hand + "({ t: 'replay' }, { t: 'react', k: 0 })")
        check('the other not by a message either', [await tv.until("PM.inspect().reacts.length === 1", 3), (await tv.state())['video']['state']], [True, 'held'])
        await tv.js(FACES_OFF)
        await ada.tap_on('#pm-ph-replay')
        check('asked for on the phone, it plays from the start', [await playing(tv, 4), (await tv.state())['video']['time'] < 5, await ada.until("document.getElementById('pm-ph-pic').hidden", 3)], [True, True, True])
        # slow to start: another at no cost
        await tv.js("(PM.test.film().slow = true, PM.test.film().state = 'loading', PM.test.sync(), 1)")
        check('a trailer that is slow: another can be had, from the phone', [await ada.until("!document.getElementById('pm-ph-other').hidden", 3), await ada.shown('#pm-ph-other')], [True, True])
        film = (await tv.state())['film']
        await ada.tap_on('#pm-ph-other')
        check('at no cost', [await tv.until(f"PM.inspect().film === {film + 1}", 3), next(p for p in (await tv.state())['players'] if p['name'] == 'Ada')['tickets'], await playing(tv)], [True, 0, True])

        # claps and laughs
        t = await turn(tv)
        await ada.until(f"PM.inspect().v.film === {t['s']['film']}", 3)
        check('the player with something to place has no faces to press, the other has five', [await ada.shown('#pm-ph-react'), await bea.shown('#pm-ph-react'), await bea.js("[...document.querySelectorAll('#pm-ph-react button')].map((b) => b.getAttribute('aria-label'))")],
              [False, True, ['Applause', 'Laughter', 'Surprise', 'Ouch', 'A heart']])
        # what is no face of ours, in messages no phone of ours sends
        await bea.js(by_hand + "(...[-1, 5, 1.5, '2', null, { a: 1 }].map((k) => ({ t: 'react', k })), { t: 'name', name: 'Beatrice' })")
        check('what is no face of ours is not shown', [await tv.until("PM.inspect().players.some((p) => p.name === 'Beatrice')", 3), (await tv.state())['reacts']], [True, []])
        await bea.js(by_hand + "({ t: 'name', name: 'Bea' })")
        await tv.until("PM.inspect().players.some((p) => p.name === 'Bea')", 3)
        on_stub = "[...document.querySelectorAll('#pm-score .pm-react')].map((e) => [e.closest('.pm-score-row').querySelector('.pm-score-name').textContent, e.textContent, e.getAttribute('aria-label')])"
        await bea.tap_on('#pm-ph-react button:nth-child(2)')
        check('pressed, it is on their stub on the big screen', [await tv.until("document.querySelectorAll('#pm-score .pm-react').length === 1", 3), await tv.js(on_stub)], [True, [['Bea', '\U0001F602', 'Laughter']]])
        await tv.shot('pocket-react')
        await ada.tap_on(f'#pm-ph-line .pm-slot[data-slot="{t["right"]}"]')
        await tv.until(f"PM.inspect().cur.slot === {t['right']}", 3)
        check('it stays there as the game goes on', await tv.js(on_stub), [['Bea', '\U0001F602', 'Laughter']])
        await tv.until("[...PM.test.tv().reacts.values()].every((r) => Date.now() - r.at > 500)", 3)      # (the phone lets one press go at a time)
        await tv.js("""(() => { PM.test.faceMs = 0; window.__faces = [];
          new MutationObserver(() => { const e = document.querySelector('#pm-score .pm-react'); __faces.push(e ? e.textContent : ''); }).observe(document.getElementById('pm-score'), { childList: true, subtree: true }); return 1; })()""")
        await bea.tap_on('#pm-ph-react button:nth-child(3)')
        check('another takes its place, and is gone after a moment', await tv.until("__faces.includes('\U0001F62E') && !document.querySelector('#pm-score .pm-react') && !PM.inspect().reacts.length", 6))
        await tv.js(FACES_STAY)
        # one after another as fast as a finger can: the phone sends the first, and the big screen takes the first
        sent = await bea.js("""(() => { const { link } = PM.test.ph(), real = link.send, sent = []; link.send = function (x) { sent.push(x.k); return real.call(this, x); };
          const b = document.querySelectorAll('#pm-ph-react button'); b[0].click(); b[3].click(); b[4].click(); link.send = real; return sent; })()""")
        check('pressed over and over, one goes from the phone', [sent, await tv.until("PM.inspect().reacts.length === 1", 3), [x[1] for x in (await tv.state())['reacts']]], [[0], True, [0]])
        await tv.js(FACES_OFF)
        await bea.js(by_hand + "({ t: 'react', k: 1 }, { t: 'react', k: 3 }, { t: 'name', name: 'Beatrice' })")
        await tv.until("PM.inspect().players.some((p) => p.name === 'Beatrice')", 3)
        check('and of many sent at once the first is shown', [x[1] for x in (await tv.state())['reacts']], [1])
        await bea.js(by_hand + "({ t: 'name', name: 'Bea' })")
        await tv.js(FACES_OFF)

        # the end, on the phones
        await tv.js("(PM.test.noAsk = true, 1)")
        await tv.click_on('#pm-endbtn')
        await everyone_sees([ada, bea], "PM.inspect().screen === 'over'")
        s = await tv.state()
        me = next(p for p in s['players'] if p['name'] == 'Ada')
        check('a phone has its own line at the end, and what its player did', [await ada.js("[...document.querySelectorAll('#pm-ph-overline .pm-card-year')].map((e) => Number(e.textContent))"), bool(re.match(r'\d+ right · \d+ wrong', await ada.text('#pm-ph-figures')))],
              [[c['y'] for c in me['line']], True])
        check('and the faces, for the others to see', await ada.shown('#pm-ph-overreact'))
        await ada.tap_on('#pm-ph-overreact button:nth-child(1)')
        check('by their name at the end', await tv.until("(e => !!e && !!e.closest('.pm-over-who') && e.closest('.pm-over-row').querySelector('.pm-over-name').textContent === 'Ada')(document.querySelector('#pm-over-list .pm-react'))", 3))
        await ada.shot('pocket-over')
        for p in (tv, ada, bea):
            check(f'no errors ({p.name})', p.errors, [])
    finally:
        await br.end()


# ── Trailers fetched ahead of their time ──────────────────────────────────

LATER = "new Promise((done) => setTimeout(() => done({}), 400))"   # the value of an expression after a moment


# Each film's clip with an address of its own, so that it can be told which was fetched.
def own_addresses(n=60, gone=()):
    return [dict(c, u=f'{ORIGIN}/premiar/tests/none-{i}.mp4' if i in gone else c['u'] + f'?n={i}') for i, c in enumerate(films(n))]


# On to the next film: the one on show placed right, answered and left. (No clock runs meanwhile.)
async def next_film(tv):
    t = await turn(tv)
    film = t['s']['film']
    await tv.js(f"""(document.querySelector('#pm-line .pm-slot[data-slot="{t['right']}"]').click(), document.getElementById('pm-lock').click(), 1)""")
    if not await tv.until("PM.inspect().phase === 'reveal'", 0.5):
        await tv.js("(document.getElementById('pm-reveal').click(), 1)")
        await tv.until("PM.inspect().phase === 'reveal'", 3)
    await tv.js("(document.getElementById('pm-next').click(), 1)")
    return await tv.until(f"PM.inspect().film > {film} && PM.inspect().phase === 'watch'", 5)


async def network(p, off):
    await p.call('Network.enable')
    await p.call('Network.emulateNetworkConditions', {'offline': off, 'latency': 0, 'downloadThroughput': -1, 'uploadThroughput': -1})


# A browser with room for one video at a time, as some televisions have: the one on show stops, or fails, when the other is given something to fetch.
ONE_ROOM = """((how) => {
  const d = Object.getOwnPropertyDescriptor(HTMLMediaElement.prototype, 'src');
  window.__crowded = 0;
  Object.defineProperty(HTMLMediaElement.prototype, 'src', { configurable: true, get: d.get, set(x) {
    d.set.call(this, x);
    if (this.id !== 'pm-video-next') return;
    setTimeout(() => {
      const v = document.getElementById('pm-video');
      if (!v.getAttribute('src') || v.paused) return;
      window.__crowded++;
      if (how === 'pause') v.pause(); else v.dispatchEvent(new Event('error'));
    }, 200);
  } });
  return 1; })"""


# Why the next trailer is not there, as far as the page knows.
NOT_FETCHED = """((a, f, v) => ({ online: navigator.onLine, film: f.id, state: f.state, next: v.pre, ready: v.ready, crowded: [a.crowded, a.crowdedAt], dead: a.dead, aside: a.aside,
  since: Date.now() - a.at, network: document.getElementById('pm-video-next').networkState }))(PM.test.ahead(), PM.test.film(), PM.inspect().video)"""


async def ahead():
    await asyncio.gather(ahead_fetched(), ahead_waits(), ahead_slow(), ahead_one_room('pause'), ahead_one_room('error'), ahead_first_press(), ahead_cut_short())


async def ahead_fetched():
    br = await Browser().start()
    try:
        tv = await big_screen(br, cards=own_addresses(), settings={'goal': 15, 'tickets': 0})
        await tv.js("(PM.test.holdClock = true, 1)")
        check('with nobody in, no trailer is fetched', (await tv.state())['video']['pre'], None)
        await add_local(tv, 'Ada')
        check('someone is in: the first one is fetched', await tv.until("PM.inspect().video.pre && PM.inspect().video.ready === 4", 10))
        first = (await tv.state())['video']['pre']
        check('unseen and unheard', await tv.js("(v => [v.paused, v.muted, v.getClientRects().length])(document.getElementById('pm-video-next'))"), [True, True, 0])
        await tv.js("""(window.__said = [], new MutationObserver(() => __said.push(document.getElementById('pm-curtain-text').textContent))
          .observe(document.getElementById('pm-curtain-text'), { childList: true, characterData: true, subtree: true }), 1)""")
        await tv.click_on('#pm-start')
        check('the game begins with it', [await playing(tv), (await tv.state())['cur']['card']['id']], [True, first])
        # the films to come: after the one already fetched two in a row that are not there, one that is, and one more that is not
        await tv.until("PM.inspect().video.pre && PM.inspect().video.ready === 4", 10)
        await tv.js(f"""((m) => {{ m.deck.splice(-5, 4, ...m.deck.slice(-5, -1).map((c, i) => i === 1 ? c : Object.assign({{}}, c, {{ u: {json.dumps(ORIGIN)} + '/premiar/tests/none-' + i + '.mp4' }}))); return 1; }})(PM.test.tv().m)""")
        same = []
        for _ in range(5):
            await tv.until("PM.inspect().video.pre && PM.inspect().video.ready === 4", 10)
            pre = (await tv.state())['video']['pre']
            if not await next_film(tv) or not await playing(tv):
                break
            got = (await tv.state())['cur']['card']['id']
            same.append(got == pre or [pre, got, (await tv.state())['video']])
        check('while one plays the next is fetched, and is the one drawn', same, [True] * 5)
        s = await tv.state()
        check('a file that is not there is passed over before its film is drawn', [s['film'], s['video']['fails'], [x for x in await tv.js('__said') if 'not play' in x], await tv.js("PM.test.tv().m.deck.filter((c) => c.u.includes('none-')).length"), len([e for e in tv.errors if '/none-' in e and e.startswith('[resource-load]')])], [6, 0, [], 0, 3])
        check('the two take turns, the one that waits is out of sight', await tv.js("[...document.querySelectorAll('.pm-video')].map((v) => [v.id, v.getClientRects().length]).sort()"), [['pm-video', 1], ['pm-video-next', 0]])
        await tv.click_on('#pm-endbtn')
        check('at the end nothing plays, and the first of the next game is fetched', [await tv.until("PM.inspect().phase === 'over' && PM.inspect().video.pre", 8), (await tv.state())['video']['paused']], [True, True])
        check('no errors but for the files that are not there', [e for e in tv.errors if 'Failed to load resource' not in e and 'failed to load' not in e], [])
    finally:
        await br.end()


async def ahead_waits():
    br = await Browser().start()
    try:
        tv = await big_screen(br, cards=own_addresses(), settings={'goal': 15, 'tickets': 0})
        await tv.js("(PM.test.holdClock = true, PM.test.stallMs = 300, 1)")
        # the internet is gone before the game, and comes back in the waiting room
        await network(tv, True)
        await tv.until("navigator.onLine === false", 5)
        await add_local(tv, 'Ada')
        before = await tv.js("PM.test.ahead().card")
        await network(tv, False)
        check('the first trailer is fetched as the internet comes back', [before, await tv.until("PM.test.ahead().card && PM.inspect().video.ready === 4", 10)], [None, True])
        await tv.click_on('#pm-start')
        await playing(tv)
        # it stands still on its way, and goes on
        await tv.js("(v => (v.playbackRate = 0, setTimeout(() => v.dispatchEvent(new Event('waiting')), 600), 1))(document.getElementById('pm-video'))")
        check('a trailer that has stopped on its way says so, and another can be had', [await tv.until("PM.inspect().video.slow", 4), await tv.text('#pm-curtain-text'), await tv.shown('#pm-curtain-other')],
              [True, 'The trailer has stopped on its way. It plays on when more of it has come.', True])
        await tv.js("(v => (v.playbackRate = 1, v.dispatchEvent(new Event('playing')), 1))(document.getElementById('pm-video'))")
        check('it plays on when more has come', [await playing(tv, 4), await tv.shown('#pm-curtain')], [True, False])
        # the internet is gone, and comes back (with all of the next one there, and not its beginning alone)
        await tv.until("PM.inspect().video.pre && ((v) => v.buffered.length && v.buffered.end(v.buffered.length - 1) > v.duration - 0.3)(document.getElementById('pm-video-next'))", 10)
        await tv.js("(window.__next = [PM.inspect().video.pre, document.getElementById('pm-video-next')], window.addEventListener('offline', () => { window.__gone = true; }), 1)")
        await network(tv, True)
        # (it is the one that was fetched, and not the browser's own copy of the file, which it need not have)
        check('without the internet the next trailer, which is there, is kept', [await tv.until("window.__gone", 5), await tv.js("PM.inspect().video.pre === window.__next[0] && window.__next[1].readyState >= 3")], [True, True])
        check('and plays', [await next_film(tv), await playing(tv), await tv.js("PM.inspect().video.id === window.__next[0] && document.getElementById('pm-video') === window.__next[1]")], [True, True, True])
        # (this one plays already: nothing else than the line itself has the next one fetched. And it has done so for a while: Chrome
        # may stop one that has only just begun, and the page then leaves the next one alone while it is shown.)
        before = await tv.js("PM.inspect().video.pre || null")
        await tv.until("document.getElementById('pm-video').currentTime > 1.6", 10)
        await network(tv, False)
        check('back again while a film plays, the next is fetched at once', [before, await tv.until("PM.inspect().video.pre && PM.inspect().video.ready === 4", 10) or await tv.js(NOT_FETCHED)], [None, True])
        await network(tv, True)
        await tv.until("navigator.onLine === false", 5)
        await next_film(tv)
        await playing(tv)
        await next_film(tv)
        check('and the one after it waits, which the curtain says', [await tv.until("PM.inspect().video.state === 'offline'", 8), await tv.text('#pm-curtain-text'), await tv.text('#pm-curtain-btn')],
              [True, 'There is no internet. The trailer plays when it is back.', 'Try again'])
        s = await tv.state()
        await tv.click_on('#pm-curtain-btn')
        await tv.until("PM.inspect().video.state === 'offline'", 5)
        s2 = await tv.state()
        check('no film is spent on it', [s2['film'], s2['deck'], s2['video']['fails']], [s['film'], s['deck'], 0])
        await network(tv, False)
        check('back again, the same film plays by itself', [await playing(tv), (await tv.state())['cur']['card']['id']], [True, s['cur']['card']['id']])
        check('and the next is fetched again', await tv.until("PM.inspect().video.pre && PM.inspect().video.ready === 4", 10))
        # a browser that goes on saying that the internet is gone, when it is there
        await network(tv, True)
        await tv.until("navigator.onLine === false", 5)
        await next_film(tv)
        await playing(tv)
        await next_film(tv)
        await tv.until("PM.inspect().video.state === 'offline'", 8)
        await tv.js("(Object.defineProperty(navigator, 'onLine', { configurable: true, get: () => false }), 1)")
        await network(tv, False)
        s = await tv.state()
        await tv.click_on('#pm-curtain-btn')
        check('a browser that is wrong about the internet: Try again plays the film', [s['video']['state'], await playing(tv), (await tv.state())['cur']['card']['id']], ['offline', True, s['cur']['card']['id']])
        await tv.js("(delete navigator.onLine, 1)")
        # a browser that has no MP4
        await tv.click_on('#pm-endbtn')
        await tv.click_on('#pm-tolobby')
        await tv.js(f"(HTMLMediaElement.prototype.canPlayType = () => '', PM.test.cards = {json.dumps(own_addresses(gone=range(60)))}, PM.test.noPreload = true, PM.test.sync(), 1)")
        await tv.click_on('#pm-start')
        await tv.until("PM.inspect().video.state === 'failed'", 20)
        check('a browser that cannot play the films is told so, and not to look for the internet', await tv.text('#pm-curtain-text'),
              'This browser cannot play the trailers, which are MP4 films. Open Premiär in another one: Chrome, Edge, Firefox or Safari.')
    finally:
        await br.end()


async def ahead_slow():
    br = await Browser().start()
    try:
        tv = await big_screen(br, cards=own_addresses(), settings={'goal': 15, 'tickets': 0})
        # a server that takes the question, and does not answer
        asked = []

        async def unanswered(q):
            asked.append(q['requestId'])
        tv.on['Fetch.requestPaused'] = unanswered
        await tv.call('Fetch.enable', {'patterns': [{'urlPattern': '*slow-*'}]})
        await tv.js("(PM.test.holdClock = true, 1)")
        await add_local(tv, 'Ada')
        await tv.click_on('#pm-start')
        await playing(tv)
        await tv.until("PM.inspect().video.pre && PM.inspect().video.ready === 4", 10)
        # after the one already fetched come four such
        slow = await tv.js("""((m) => { m.deck.splice(-5, 4, ...m.deck.slice(-5, -1).map((c, i) => Object.assign({}, c, { u: c.u + '&slow-' + i })));
          PM.test.aheadMs = 500; return m.deck.slice(-5, -1).map((c) => c.id); })(PM.test.tv().m)""")
        n = (await tv.state())['deck']
        await next_film(tv)
        bottom = "PM.test.tv().m.deck.slice(0, 3).map((c) => c.id)"
        check('trailers that do not answer: their films go to the bottom of the deck, one after another', [await tv.until("PM.test.ahead().aside === 3", 6), sorted(await tv.js(bottom)), (await tv.state())['deck']], [True, sorted(slow[1:]), n - 1])
        check('after three it is the connection that is slow, and the next one is waited for', [await tv.js("new Promise((done) => setTimeout(() => done(PM.inspect().video.pre), 900))"), await tv.js("PM.test.ahead().aside")], [slow[0], 3])
        # (what the curtain says one thing after another, for a slow computer may look at it too late)
        await tv.js("""(window.__said = [], new MutationObserver(() => { const s = document.getElementById('pm-curtain-text').textContent; if (s && s !== __said[__said.length - 1]) __said.push(s); })
          .observe(document.getElementById('pm-curtain-text'), { childList: true, characterData: true, subtree: true }), 1)""")
        await next_film(tv)
        check('its turn come, it is waited for', [(await tv.state())['cur']['card']['id'], (await tv.state())['video']['state'], await tv.until("PM.inspect().video.late", 6)], [slow[0], 'loading', True])
        check('and the curtain says whose film it is, and after a while that the trailer is on its way', [(await tv.js('__said'))[-2:], await tv.shown('#pm-curtain-other')], [['Ada’s turn', 'The trailer is on its way…'], False])
        tv.on['Fetch.requestPaused'] = lambda q: tv.call('Fetch.continueRequest', {'requestId': q['requestId']})
        for i in asked:
            try:
                await tv.call('Fetch.continueRequest', {'requestId': i})
            except RuntimeError:
                pass   # (one that the page has let go of)
        check('it plays when it comes', [await playing(tv), (await tv.state())['cur']['card']['id']], [True, slow[0]])
        check('no errors with slow trailers', tv.errors, [])
    finally:
        await br.end()


async def ahead_first_press():
    """The very first press on the big screen is "Start the game", as where everybody came in by phone. (That press lets both of the
    page's videos be heard, for which the one that is there already plays for an instant.)"""
    br = await Browser().start()
    try:
        for how, ms in (('behind the curtain', 'null'), ('at once', '0')):
            tv = await big_screen(br, cards=own_addresses(), settings={'goal': 15, 'tickets': 0})
            await tv.js(f"(PM.test.holdClock = true, PM.test.curtainMs = {ms}, document.getElementById('pm-addplayer').value = 'Ada', document.getElementById('pm-addform').requestSubmit(), 1)")
            await tv.until("PM.inspect().video.ready === 4", 10)
            first = (await tv.state())['video']['pre']
            check(f'nobody has pressed anything yet ({how})', await tv.js("navigator.userActivation.hasBeenActive"), False)
            await tv.click_on('#pm-start')
            check(f'the first press starts the game: the trailer plays ({how})', [await playing(tv), (await tv.state())['video']['id'] == first], [True, True])
            check(f'and the next one is fetched, as after any other press ({how})', await tv.until("PM.inspect().video.pre && PM.inspect().video.ready >= 1", 10))
            check(f'no errors with that as the first press ({how})', tv.errors, [])
        # some other press first, with everybody in already: the trailer that waits is not to be heard in the waiting room
        tv = await big_screen(br, cards=own_addresses(), settings={'goal': 15, 'tickets': 0})
        await tv.js("(PM.test.holdClock = true, document.getElementById('pm-addplayer').value = 'Ada', document.getElementById('pm-addform').requestSubmit(), 1)")
        await tv.until("PM.inspect().video.ready === 4", 10)
        await tv.click_on('#pm-helpbtn')
        check('the first press is for Help: the trailer that waits its turn stays still',
              [await tv.js("navigator.userActivation.hasBeenActive"), await tv.js(LATER.format("((v) => [v.paused, v.currentTime < 0.2])(document.getElementById('pm-video-next'))"))], [True, [True, True]])
        await tv.key('Escape', vk=27)
        await tv.until("!document.getElementById('pm-help').open", 3)
        await tv.click_on('#pm-start')
        check('and plays when the game is started', await playing(tv))
        check('no errors with Help first', tv.errors, [])
    finally:
        await br.end()


async def ahead_cut_short():
    """The browser itself stops a trailer that has only just begun, as Chrome does now and then on a slow computer."""
    br = await Browser().start()
    try:
        tv = await big_screen(br, cards=own_addresses(), settings={'goal': 15, 'tickets': 0})
        await tv.js("(PM.test.holdClock = true, 1)")
        await add_local(tv, 'Ada')
        await tv.until("PM.inspect().video.ready === 4", 10)
        # stopped once by the browser, the moment that it plays, for each film
        await tv.js("""(window.__stops = 1, window.__stopped = 0, ['pm-video', 'pm-video-next'].forEach((id) => document.getElementById(id).addEventListener('playing', (e) => {
          if (__stops-- > 0) { __stopped++; e.target.pause(); } })), 1)""")
        await tv.click_on('#pm-start')
        check('stopped by the browser as it begins, it plays on', [await tv.until("__stopped === 1", 10), await tv.js(LATER.format("PM.inspect().video.state")), await playing(tv)], [True, 'playing', True])
        await tv.js('(__stops = 0, 1)')
        await next_film(tv)
        check('which once is no reason not to fetch the next one, from the next film on', [await playing(tv), await tv.until("PM.inspect().video.pre && PM.inspect().video.ready === 4", 10)], [True, True])
        await tv.js('(__stops = 1, __stopped = 0, 1)')
        await next_film(tv)
        await tv.until("__stopped === 1", 10)
        await tv.js('(__stops = 0, 1)')
        await next_film(tv)
        check('nor is it another time, when one has been fetched in between', [await playing(tv), await tv.until("PM.inspect().video.pre && PM.inspect().video.ready === 4", 10)], [True, True])
        # with none on its way: once more it is the browser's doing, a second time somebody's
        await tv.js('(PM.test.noPreload = true, __stops = 1, __stopped = 0, 1)')
        await next_film(tv)
        check('with none on its way it plays on too', [await tv.until("__stopped === 1", 10), await tv.js(LATER.format("PM.inspect().video.state")), await playing(tv)], [True, 'playing', True])
        await tv.js("(document.getElementById('pm-video').pause(), 1)")
        check('stopped a second time, it is somebody who wants it so', [await tv.until("PM.inspect().video.state === 'paused'", 3), await tv.js(LATER.format("PM.inspect().video.state"))], [True, 'paused'])
        check('no errors with trailers that the browser stops', tv.errors, [])
    finally:
        await br.end()


async def ahead_one_room(how):
    br = await Browser().start()
    try:
        what = 'stops' if how == 'pause' else 'fails'
        tv = await big_screen(br, cards=own_addresses(), settings={'goal': 15, 'tickets': 0})
        await tv.js("(PM.test.holdClock = true, 1)")
        await add_local(tv, 'Ada')
        await tv.until("PM.inspect().video.ready === 4", 8)
        await tv.js(f"{ONE_ROOM}({json.dumps(how)})")
        await tv.click_on('#pm-start')
        check(f'where a second video crowds the first out (it {what}), the first plays on', [await tv.until('__crowded === 1', 10), await playing(tv) or (await tv.state())['video'], (await tv.state())['film'], (await tv.state())['video']['fails']], [True, True, 1, 0])
        await tv.js(LATER.format('1'))
        check(f'({what}) the next one is not fetched once more while this one is shown', [(await tv.state())['video']['pre'], (await tv.state())['video']['state'], await tv.js('__crowded')], [None, 'playing', 1])
        ok = [await next_film(tv) and await playing(tv) and await tv.until('__crowded === 2', 5) and await playing(tv)]
        ok += [await next_film(tv) and await playing(tv) and await tv.js(LATER.format("PM.inspect().video.state === 'playing'")) for _ in range(2)]
        check(f'({what}) nor, when it has happened twice, ever again', [ok, await tv.js('__crowded'), (await tv.state())['video']['pre'], (await tv.state())['film']], [[True] * 3, 2, None, 4])
        check(f'({what}) no errors but the one that was made', [e for e in tv.errors if 'failed to load' not in e], [])
        if how == 'pause':
            # and a pause that somebody asked for as the next one is being fetched is theirs
            one = await big_screen(br, cards=own_addresses(), settings={'goal': 15, 'tickets': 0})
            await add_local(one, 'Ada')
            await one.click_on('#pm-start')
            await playing(one)
            await one.js("(document.getElementById('pm-playbtn').click(), 1)")
            check('a pause that somebody asked for is not undone', [await one.until("PM.inspect().video.state === 'paused'", 3), await one.js(LATER.format('PM.inspect().video.state'))], [True, 'paused'])
    finally:
        await br.end()


# ── The game held, a film passed over, the phone as a remote control ──────

async def pause():
    relay = Relay()
    await relay.start()
    br = await Browser(relay=relay.address).start()
    try:
        tv = await big_screen(br, settings={'goal': 10, 'tickets': 2, 'doubtSec': 20, 'way': 'turns'})
        code = (await tv.state())['room']
        ada = await join_room(br, code, 'Ada')
        bo = await join_room(br, code, 'Bo', w=360, h=560)
        check('there is nothing to pause in the waiting room', await tv.shown('#pm-pausebtn'), False)
        check('the first phone in is the remote control', [(await p.state())['vip'] for p in (ada, bo)], [True, False])
        await tv.click_on('#pm-start')
        await playing(tv)
        await tv.click_on('#pm-pausebtn')
        s = await tv.state()
        check('paused from the bar', [s['paused'], await tv.until("PM.inspect().video.state === 'paused'", 3), await tv.js("document.getElementById('pm-paused').open")], [True, True, True])
        check('both phones say so', await everyone_sees([ada, bo], "PM.inspect().paused && document.getElementById('pm-ph-paused').getClientRects().length > 0"))
        check('one of them has "Go on"', [await p.shown('#pm-ph-goon') for p in (ada, bo)], [True, False])
        at = (await tv.state())['video']['time']
        check('the picture stands still', await tv.js(LATER.format('PM.inspect().video.time')), at)
        t = await turn(tv)
        on, off = (ada, bo) if t['who']['name'] == 'Ada' else (bo, ada)
        await on.js(f"(PM.test.ph().link.send({{ t: 'pick', film: {t['s']['film']}, slot: 0 }}), 1)")
        check('a place chosen meanwhile is not taken', await tv.js(LATER.format('PM.inspect().cur.slot')), None)
        await tv.shot('pause-tv')
        await bo.shot('pause-phone')
        await ada.tap_on('#pm-ph-goon')
        check('on again from the phone', await tv.until("!PM.inspect().paused && PM.inspect().video.state === 'playing'", 4))
        check('and the phones are as they were', await everyone_sees([ada, bo], "document.getElementById('pm-ph-paused').hidden"))
        # the keys
        for key, vk, text, what in (('p', 80, 'p', 'P goes on'), ('Escape', 27, None, 'Escape goes on')):
            await tv.key('p', code='KeyP', vk=80, text='p')
            check('P pauses', [await tv.until("PM.inspect().paused && PM.inspect().video.state === 'paused'", 3)], [True])
            await tv.key(key, code='KeyP' if vk == 80 else key, vk=vk, text=text)
            check(what, await tv.until("!PM.inspect().paused && PM.inspect().video.state === 'playing'", 3))
        # the clock of a doubt stands too
        await on.tap_on(f'#pm-ph-line .pm-slot[data-slot="{t["right"]}"]')
        await on.tap_on('#pm-ph-lock')
        await tv.until("PM.inspect().phase === 'doubt' && PM.inspect().clock.runs", 4)
        await tv.click_on('#pm-pausebtn')
        await tv.until("PM.inspect().paused && !PM.inspect().clock.runs", 3)
        left = (await tv.state())['clock']['left']
        check('the time to doubt stands still', await tv.js(LATER.format('PM.inspect().clock.left')), left)
        await tv.click_on('#pm-goon')
        check('and goes on where it was', [await tv.until(f"PM.inspect().clock.left < {left}", 3), (await tv.state())['clock']['left'] > left - 5000], [True, True])
        await tv.js("(document.getElementById('pm-reveal').click(), 1)")
        await tv.until("PM.inspect().phase === 'reveal'", 3)
        await tv.click_on('#pm-next')
        await playing(tv)

        # the first phone's menu does what the big screen's own buttons do
        await ada.tap_on('#pm-ph-menubtn')
        await ada.until("document.getElementById('pm-ph-menu').open", 3)
        check('every button of its menu can be reached', [await ada.reachable('#pm-ph-r-' + k) for k in ('pause', 'again', 'quiet', 'mute', 'loud', 'skip', 'end')], [True] * 7)
        await ada.shot('pause-menu')
        await ada.tap_on('#pm-ph-r-quiet')
        check('quieter', await tv.until("PM.inspect().video.volume === 90 && document.getElementById('pm-video').volume === 0.9", 3))
        check('which the phone is told', await ada.until("!document.getElementById('pm-ph-r-loud').disabled", 3))
        await ada.tap_on('#pm-ph-r-loud')
        check('louder, as far as it goes', [await tv.until("PM.inspect().video.volume === 100", 3), await ada.until("document.getElementById('pm-ph-r-loud').disabled", 3)], [True, True])
        await ada.tap_on('#pm-ph-r-mute')
        check('the sound off', [await tv.until("document.getElementById('pm-video').muted", 3), await ada.until("document.getElementById('pm-ph-r-mute').getAttribute('aria-pressed') === 'true'", 3)], [True, True])
        await ada.tap_on('#pm-ph-r-mute')
        await tv.until("!document.getElementById('pm-video').muted", 3)
        await tv.until("PM.inspect().video.time > 1.5", 6)
        await ada.tap_on('#pm-ph-r-again')
        check('from the start', await tv.until("PM.inspect().video.time < 1.2 && PM.inspect().video.state === 'playing'", 4))
        # what is the first phone's alone, by hand from the other
        await bo.js("(['pause', 'skip', 'end', 'mute'].forEach((what) => PM.test.ph().link.send({ t: 'host', do: what, film: PM.inspect().v.film })), 1)")
        s = await tv.state()
        check('no other phone can do it', await tv.js(LATER.format("[PM.inspect().paused, PM.inspect().film, PM.inspect().phase, PM.inspect().video.muted]")), [False, s['film'], 'watch', False])

        # a film passed over from the phone, which asks first
        was = (await tv.state())['cur']
        await ada.tap_on('#pm-ph-r-skip')
        check('it asks, "Cancel" first, and the film stays meanwhile', [await ada.text('#pm-ph-askh'), await ada.js('document.activeElement.id'), await tv.js(LATER.format('PM.inspect().cur.card.id'))], ['Skip this film?', 'pm-ph-ask-no', was['card']['id']])
        await ada.tap_on('#pm-ph-ask-yes')
        check('yes: another film, for the same player', [await tv.until(f"PM.inspect().cur.card.id !== {json.dumps(was['card']['id'])}", 4), (await tv.state())['cur']['who']], [True, was['who']])
        s = await tv.state()
        check('it has cost nothing, and is not shown here again', [[p['tickets'] for p in s['players']], was['card']['id'] in [x['id'] for x in s['struck']]], [[2, 2], True])
        check('it stands among those shown, with nobody', [e['got'] for e in s['log'] if e['id'] == was['card']['id']], [[]])
        # and at the big screen
        await playing(tv)
        await tv.js("(PM.test.noAsk = false, 1)")
        was = (await tv.state())['cur']
        await tv.click_on('#pm-skipfilm')
        check('the big screen asks too, without the film\'s name', [await tv.js("document.getElementById('pm-skipask').open"), was['card']['t'] in await tv.text('#pm-skipask'), await tv.js('document.activeElement.id')], [True, False, 'pm-skip-no'])
        await tv.click_on('#pm-skip-no')
        check('"Keep it" keeps it', (await tv.state())['cur']['card']['id'], was['card']['id'])
        await tv.click_on('#pm-skipfilm')
        await tv.click_on('#pm-skip-yes')
        check('"Skip it" does not', await tv.until(f"PM.inspect().cur.card.id !== {json.dumps(was['card']['id'])}", 4))
        # a film passed over from the phone while everything stands still: the next one begins when it goes on
        await playing(tv)
        await tv.until("PM.inspect().video.pre && PM.inspect().video.ready === 4", 8)
        await tv.js("(document.getElementById('pm-video').currentTime = 0, PM.test.film().state = 'held', document.getElementById('pm-video').pause(), 1)")
        await tv.click_on('#pm-pausebtn')
        await tv.js("(window.__plays = 0, ['pm-video', 'pm-video-next'].forEach((id) => document.getElementById(id).addEventListener('playing', () => { window.__plays++; })), PM.test.curtainMs = 50, 1)")
        n = (await tv.state())['cur']['card']['id']
        await ada.until("PM.inspect().paused", 3)
        await ada.js("(PM.test.ph().link.send({ t: 'host', do: 'skip', film: PM.inspect().v.film }), 1)")
        check('passed over in a pause: the next one waits, and nothing is heard of it', [await tv.until(f"PM.inspect().cur.card.id !== {json.dumps(n)}", 4), await tv.js(LATER.format("[document.getElementById('pm-video').paused, window.__plays]"))],
              [True, [True, 0]])
        await ada.js("(PM.test.ph().link.send({ t: 'host', do: 'again' }), 1)")
        check('played again from the phone it waits too', await tv.js(LATER.format("[document.getElementById('pm-video').paused, window.__plays]")), [True, 0])
        await tv.click_on('#pm-goon')
        check('and plays when the game goes on', await playing(tv, 4))
        # paused while a film is on its way (the pause is no waiting for it)
        await tv.until("PM.inspect().video.pre && PM.inspect().video.ready === 4", 8)
        check('paused before a film has begun', [await tv.js("(window.__plays = 0, PM.test.slowMs = 200, ['pm-skipfilm', 'pm-skip-yes', 'pm-pausebtn'].forEach((id) => document.getElementById(id).click()), PM.inspect().video.state)"),
              await tv.js(LATER.format("[PM.inspect().paused, document.getElementById('pm-video').paused, window.__plays, PM.inspect().video.slow]"))], ['loading', [True, True, 0, True]])
        check('it is not said to be slow when the game goes on', await tv.js("""new Promise((done) => {
          document.getElementById('pm-paused').addEventListener('close', () => done([PM.inspect().paused, PM.inspect().video.slow, PM.inspect().video.late]), { once: true });
          document.getElementById('pm-goon').click(); })"""), [False, False, False])
        check('but plays', await playing(tv, 4))
        await tv.js("(PM.test.curtainMs = null, PM.test.slowMs = 0, 1)")
        t = await turn(tv)
        await tv.js("(document.getElementById('pm-takeover').hidden || document.getElementById('pm-takeover').click(), 1)")
        await place_here(tv, t['right'])
        await tv.until("PM.inspect().phase !== 'watch'", 3)
        check('a film that is placed cannot be passed over', [await tv.shown('#pm-skipfilm'), await ada.until("(PM.inspect().host || {}).skip === false", 3)], [False, True])
        # contact lost for good in the middle of a pause: the way back is not under the word of the pause
        await tv.click_on('#pm-pausebtn')
        await bo.until("PM.inspect().paused", 3)
        await bo.js("(PM.test.ph().relay.onGone('gone'), 1)")
        check('contact lost in a pause: "Try again" can be pressed', [await bo.until("PM.inspect().screen === 'lost'", 3), await bo.reachable('#pm-ph-retry')], [True, True])
        await bo.tap_on('#pm-ph-retry')
        check('and brings the phone back into the pause', await bo.until("typeof PM === 'object' && PM.inspect().connected && PM.inspect().screen === 'play' && PM.inspect().paused", 10))
        # the end of the game, from the phone, and of the pause with it
        await ada.tap_on('#pm-ph-menubtn')
        await ada.tap_on('#pm-ph-r-end')
        await ada.tap_on('#pm-ph-ask-yes')
        check('the game ended from the phone', await tv.until("PM.inspect().phase === 'over'", 4))
        check('and the pause it was in', [await tv.js("[PM.inspect().paused, document.getElementById('pm-paused').open]"), await everyone_sees([ada, bo], "!PM.inspect().paused && PM.inspect().screen === 'over'")], [[False, False], True])
        check('there is nothing to pause at the end', await tv.shown('#pm-pausebtn'), False)
        await ada.until("PM.inspect().screen === 'over'", 4)
        await ada.tap_on('#pm-ph-menubtn')
        await ada.tap_on('#pm-ph-r-lobby')
        check('and the waiting room from there', await tv.until("PM.inspect().phase === 'lobby'", 4))
        await ada.until("PM.inspect().screen === 'wait'", 4)
        await ada.tap_on('#pm-ph-menubtn')
        await ada.js("(document.querySelector('#pm-ph-pick-way input[value=all]').click(), document.querySelector('#pm-ph-pick-goal input[value=\"5\"]').click(), 1)")
        check('where the first phone chooses how it is played', await tv.until("PM.inspect().settings.way === 'all' && PM.inspect().settings.goal === 5", 4))
        for p in (tv, ada, bo):
            check(f'no errors ({p.name})', p.errors, [])
    finally:
        await br.end()
        relay.stop()


# ── Who is in, during a game ──────────────────────────────────────────────

async def people():
    relay = Relay()
    await relay.start()
    br = await Browser(relay=relay.address).start()
    try:
        tv = await big_screen(br, settings={'goal': 10, 'tickets': 2, 'way': 'turns'})
        code = (await tv.state())['room']
        ada = await join_room(br, code, 'Ada')
        bo = await join_room(br, code, 'Bo')
        await add_local(tv, 'Cilla')
        await tv.js("(PM.test.holdClock = true, PM.test.noAsk = false, 1)")
        await tv.click_on('#pm-start')
        await playing(tv)
        await tv.click_on('#pm-letin')
        rows = "[...document.querySelectorAll('#pm-inlist li')].map((e) => [e.querySelector('.pm-in-name').textContent, e.querySelector('.pm-in-kind').textContent]).sort()"
        check('the players and what each of them plays with', await tv.js(rows), [['Ada', 'phone'], ['Bo', 'phone'], ['Cilla', 'at the screen']])
        await tv.shot('people')
        # one is taken out, after a question
        out = "#pm-inlist [title='Take {0} out']"
        await tv.click_on(out.format('Cilla'))
        check('it asks first, "Cancel" under the keyboard', [await tv.text('#pm-outask-title'), await tv.js('document.activeElement.id')], ['Take Cilla out of the game?', 'pm-out-no'])
        await tv.click_on('#pm-out-no')
        check('no: Cilla is in', len((await tv.state())['players']), 3)
        await tv.click_on(out.format('Cilla'))
        await tv.click_on('#pm-out-yes')
        check('yes: out', [p['name'] for p in (await tv.state())['players']], ['Ada', 'Bo'])
        # a phone gives up: its player goes on at the screen, with the same films, and has the phone back when it is there again
        pid = (await bo.state())['pid']
        line = "PM.inspect().players.find((p) => p.id === " + json.dumps(pid) + ").line.map((c) => c.id)"
        had = await tv.js(line)
        await br.close(bo)
        check('a phone that is gone: said', await tv.until(f"PM.inspect().players.some((p) => p.id === {json.dumps(pid)} && !p.online)", 25))
        check('and to be seen among the players, with words for whoever does not see it', await tv.js(
            "[...document.querySelectorAll('#pm-score .pm-awayicon')].map((e) => [e.closest('.pm-score-row').querySelector('.pm-score-name').textContent, e.getAttribute('aria-label')])"), [['Bo', 'out of contact']])
        check('with a way on at the screen', await tv.shown('#pm-inlist .is-away .pm-in-here'))
        await tv.click_on('#pm-inlist .pm-in-here')
        check('taken: the player is at the screen, with the same films', [await tv.js(f"PM.inspect().players.filter((p) => p.id === {json.dumps(pid)}).map((p) => [p.kind, p.online])"), await tv.js(line)], [[['local', True]], had])
        back = await phone(br, 'Bo', again_of=bo)
        await back.go(URL + '#r=' + code)
        check('and the phone takes its place back when it comes', [await back.until("PM.inspect().screen === 'play'", 10), await tv.until(f"PM.inspect().players.some((p) => p.id === {json.dumps(pid)} && p.kind === 'phone' && p.online)", 5), await tv.js(line)], [True, True, had])
        await tv.click_on('#pm-rejoin-close')
        # the same phone in another tab: it plays there, and can be had back
        two = await phone(br, 'Bo, again', again_of=back)
        await two.go(URL + '#r=' + code)
        check('one player in two tabs plays in the last of them', [await two.until("PM.inspect().screen === 'play'", 10), await back.until("PM.inspect().screen === 'refused'", 4), await back.text('#pm-ph-refh'), await back.text('#pm-ph-comein')],
              [True, True, 'Playing somewhere else', 'Play here instead'])
        await back.tap_on('#pm-ph-comein')
        check('and here instead, where that is asked for', [await back.until("typeof PM === 'object' && PM.inspect().connected && PM.inspect().screen === 'play'", 12), await two.until("PM.inspect().screen === 'refused'", 4), len((await tv.state())['players'])], [True, True, 2])
        await br.close(two)
        # one leaves by choice, and changes their mind
        await ada.tap_on('#pm-ph-menubtn')
        await ada.tap_on('#pm-ph-m-leave')
        check('leaving asks first', await ada.text('#pm-ph-askh'), 'Leave the game?')
        await ada.tap_on('#pm-ph-ask-yes')
        check('out of the game at once', await tv.until("PM.inspect().players.length === 1", 4))
        check('the phone has a way in again', [await ada.until("PM.inspect().screen === 'refused'", 3), await ada.text('#pm-ph-refh'), await ada.reachable('#pm-ph-comein')], [True, 'You have left the game', True])
        check('and the remote control is the next phone\'s', await back.until('PM.inspect().vip', 4))
        await ada.shot('people-left')
        await ada.tap_on('#pm-ph-comein')
        check('pressed, Ada is in', await tv.until("PM.inspect().players.some((p) => p.name === 'Ada' && p.online)", 12))
        # two of one name are told apart
        await tv.click_on('#pm-letin')
        await tv.type_into('#pm-lateplayer', 'ada')
        await tv.key('Enter', vk=13, text='\r')
        check('a second Ada is Ada 2', await tv.until("PM.inspect().players.some((p) => p.name === 'ada 2')", 4))
        # a new name asked for, and thought better of
        await ada.until("PM.inspect().screen === 'play'", 6)
        await ada.tap_on('#pm-ph-menubtn')
        await ada.tap_on('#pm-ph-m-edit')
        await ada.type_into('#pm-ph-nameinput', 'Adam')
        says = await ada.text('#pm-ph-nameout')
        await ada.tap_on('#pm-ph-nameout')
        check('a new name thought better of: the name and the screen are as they were, and so is the keyboard', [says, (await ada.state())['screen'], await ada.text('#pm-ph-name'), await ada.js('document.activeElement.id')], ['Cancel', 'play', 'Ada', 'pm-ph-menubtn'])
        # somebody comes in, and goes again without having given a name
        shy = await join_room(br, code, 'Dan', ready=False)
        await shy.until("PM.inspect().screen === 'profile'", 6)
        n = len((await tv.state())['players'])
        says = await shy.text('#pm-ph-nameout')
        await shy.tap_on('#pm-ph-nameout')
        check('who has not given a name can go again', [says, await tv.until(f"PM.inspect().players.length === {n - 1}", 4), await shy.text('#pm-ph-refh'), await shy.reachable('#pm-ph-comein')], ['Leave the game', True, 'You have left the game', True])
        third = await join_room(br, code, 'Bo')
        check('a phone keeps its player\'s name without the number', [await third.until("document.getElementById('pm-ph-name').textContent === 'Bo 2'", 4), await third.js("JSON.parse(localStorage.getItem('premiar.v1')).me.name")], [True, 'Bo'])
        await third.js("(PM.test.ph().relay.onGone('removed'), 1)")
        check('let go of by the relay, without a word of the game\'s: it plays elsewhere', [await third.text('#pm-ph-refh'), await third.reachable('#pm-ph-comein')], ['Playing somewhere else', True])
        for p in (tv, ada, back, third, shy):
            check(f'no errors ({p.name})', p.errors, [])
    finally:
        await br.end()
        relay.stop()


# ── Contact with the phones, and what the big screen tells of them ────────

async def contact():
    await asyncio.gather(contact_lost(), contact_places())


async def contact_lost():
    relay = Relay()
    await relay.start()
    br = await Browser(relay=relay.address).start()
    try:
        tv = await big_screen(br, settings={'goal': 10, 'tickets': 2, 'way': 'turns', 'placeSec': 30})
        code = (await tv.state())['room']
        phones = {n: await join_room(br, code, n) for n in ('Ada', 'Bo')}
        for p in phones.values():
            await p.js("(window.__buzz = 0, navigator.vibrate = () => { __buzz++; return true; }, 1)")
        await tv.click_on('#pm-start')
        await playing(tv)
        s = await tv.state()
        on = next(p['name'] for p in s['players'] if p['id'] == s['cur']['who'])
        off = 'Bo' if on == 'Ada' else 'Ada'
        await phones[off].until("PM.inspect().screen === 'play'", 5)
        await phones[on].until('__buzz > 0', 5)
        await phones[on].tap_on('#pm-ph-line .pm-slot[data-slot="0"]')
        await phones[on].until("PM.inspect().v.slot === 0", 4)
        check('the phone whose turn it is buzzes, once, and no other', [await phones[on].js(LATER.format('__buzz')), await phones[off].js('__buzz')], [1, 0])
        await tv.js(TO_LIMIT)
        await tv.until("PM.inspect().clock && PM.inspect().clock.runs", 10)
        await tv.js(ENOUGH)
        sign = "(b => [b.textContent, b.dataset.kind || ''])(document.getElementById('pm-status'))"
        was = await tv.js(sign)
        # how long each place is held: what the page sets its timers to. (Here none of them runs out: what the game does then would tell the phones, and draw the sign, too.)
        await tv.js("(window.__waits = [], ((real) => { window.setTimeout = (f, ms, ...a) => { __waits.push(ms); return real(f, [8000, 45000].includes(ms) ? 600000 : ms, ...a); }; })(window.setTimeout), 1)")
        relay.stop()
        check('the relay gone, the sign says so', [await tv.until("document.getElementById('pm-status').dataset.kind === 'bad'", 6), (await tv.js(sign))[0]], [True, 'No contact with the phones. Trying again…'])
        check('the clock waits, and both places are held for longer than one phone\'s would be', [(await tv.state())['clock']['runs'], await stands(tv), await tv.js("__waits.filter((ms) => ms === 45000).length")], [False, True, 2])
        await relay.start()
        # (this relay has forgotten the room: a phone that asks for it before the game has opened it again is told that there is none)
        for q in phones.values():
            await q.until(OPEN + " || PM.inspect().screen === 'lost'", 15)
            if (await q.state())['screen'] == 'lost':
                await q.tap_on('#pm-ph-retry')
        check('back again: the sign as before, and the clock runs', [await tv.until(f"JSON.stringify({sign}) === {json.dumps(json.dumps(was, ensure_ascii=False, separators=(',', ':')))}", 15), await tv.until("PM.inspect().clock.runs && !PM.inspect().held.length", 15)], [True, True])
        # one phone alone
        await tv.js('(__waits.length = 0, 1)')
        await br.close(phones[on])
        check('the phone of the one on turn gone: the clock waits for it, for as long as a place is held', [await tv.until("PM.inspect().held.length === 1 && !PM.inspect().clock.runs", 5), await stands(tv), await tv.js("__waits.filter((ms) => ms === 8000).length")], [True, True, 1])
        check('which the other phone is told', await phones[off].until("PM.test.ph().held && PM.test.ph().clock === 'place'", 3))
        check('of which the sign says nothing', await tv.js(sign), was)
        back = await phone(br, on, again_of=phones[on])
        await back.go(URL + '#r=' + code)
        check('it is back, and the clock runs', await tv.until("PM.inspect().clock.runs && !PM.inspect().held.length", 10))
        await br.close(phones[off])
        check('that of another player is not waited for', [await tv.until("PM.inspect().held.length === 1", 5), (await tv.state())['clock']['runs']], [True, True])
        # the relay gone, and then the phone: the game knows by itself that it has the relay again
        relay.stop()
        cut = await tv.until("document.getElementById('pm-status').dataset.kind === 'bad'", 6)
        await br.close(back)
        await relay.start()
        check('the sign is as before when the game is back, before any phone is', [cut, await tv.until(f"JSON.stringify({sign}) === {json.dumps(json.dumps(was, ensure_ascii=False, separators=(',', ':')))}", 15), await tv.js('PM.inspect().held.length > 0')], [True, True, True])
        check('no errors with contact lost', tv.errors + back.errors, [])
    finally:
        await br.end()
        relay.stop()


async def contact_places():
    relay = Relay()
    await relay.start()
    br = await Browser(relay=relay.address).start()
    try:
        tv = await big_screen(br, settings={'way': 'team', 'misses': 5, 'tickets': 2})
        code = (await tv.state())['room']
        short = {'Ada': 'Ad', 'Anton': 'An', 'Bo': 'B', 'Cilla': 'C'}
        phones = dict(zip(short, await asyncio.gather(*[join_room(br, code, n) for n in short])))
        await tv.click_on('#pm-start')
        await playing(tv)
        s = await tv.state()
        others = [p['name'] for p in s['players'] if p['id'] != s['cur']['who']]
        for n in others:
            await phones[n].until("PM.inspect().screen === 'play'", 5)
            await phones[n].tap_on('#pm-ph-line .pm-slot[data-slot="0"]')
        marks = "[...document.querySelectorAll('#pm-line .pm-slot[data-slot=\"0\"] .pm-badge')]"
        await tv.until(f"{marks}.length === 3", 5)
        check('three who would put it in the same place are there by their initials, two letters where two names begin alike', sorted(await tv.js(f"{marks}.map((e) => e.textContent)")), sorted(short[n] for n in others))
        said = await tv.js(f"{marks}[0].parentNode.getAttribute('aria-label')")
        check('and by their names for whoever does not see them', [n for n in others if n not in said], [])
        check('in the ink that is read best on each one\'s colour', await tv.js(f"""{marks}.map((e) => {{ const c = getComputedStyle(e);
          const lum = (s) => s.match(/[\\d.]+/g).slice(0, 3).map((x) => x / 255).map((x) => (x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4)).reduce((n, x, i) => n + x * [0.2126, 0.7152, 0.0722][i], 0);
          const ratio = (a, b) => (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05), paper = lum(c.backgroundColor);
          const its = ratio(lum(c.color), paper); return its >= 4 && its >= ratio(1, paper) - 0.01 && its >= ratio(lum('rgb(27, 21, 18)'), paper) - 0.01; }})"""), [True] * 3)
        await tv.shot('contact-initials')
        check('no errors with the initials', [e for p in (tv, *phones.values()) for e in p.errors], [])
    finally:
        await br.end()
        relay.stop()


# ── One press is one press ────────────────────────────────────────────────

async def slips():
    """The second of two quick presses lands on what the first has brought up, and a press on a button that goes by itself on the one that comes in its place: neither does anything."""
    relay = Relay()
    await relay.start()
    br = await Browser(relay=relay.address).start()
    try:
        await asyncio.gather(slips_screen(br), slips_phone(br))
    finally:
        await br.end()
        relay.stop()


async def a_moment(p):
    """What the page shows has been there for a moment: twice the page's own, for the times that Page.twice gives to its presses are the computer's, and not to the millisecond the page's."""
    await p.js("new Promise((done) => setTimeout(() => done(1), 800))")


async def slips_screen(br):
    tv = await big_screen(br, settings={'goal': 10, 'tickets': 2, 'way': 'turns', 'doubtSec': 20})
    await tv.js('(PM.test.slipMs = null, PM.test.noAsk = false, PM.test.holdClock = true, 1)')
    for n in ('Ada', 'Bo', 'Cilla', 'Dan'):
        await add_local(tv, n)
    names = "PM.inspect().players.map((p) => p.name)"
    await tv.twice('#pm-plist li:nth-child(1) .pm-x')
    check('two quick presses on one player\'s ×: the next one is in still', await tv.js(names), ['Bo', 'Cilla', 'Dan'])
    await tv.click_on('#pm-start')
    await playing(tv)
    await a_moment(tv)
    before = await tv.state()
    await tv.twice('#pm-swap')
    s = await tv.state()
    check('two on "Another trailer": one other, for one ticket', [s['film'], [p['tickets'] for p in s['players'] if p['id'] == s['cur']['who']]], [before['film'] + 1, [1]])
    t = await turn(tv)
    await tv.click_on(f'#pm-line .pm-slot[data-slot="{t["right"]}"]')
    await tv.twice('#pm-lock')
    s = await tv.state()
    check('two on "Place it": the film is placed, and the others may doubt', [s['phase'], s['armed'], s['film']], ['doubt', None, t['s']['film']])
    who = await tv.js("document.querySelector('.pm-doubtbtn').dataset.pid")
    await tv.twice('.pm-doubtbtn')
    check('two on a player who doubts: that one doubts, and may point at a place', (await tv.state())['armed'], who)
    await tv.click_on('.pm-doubtbtn')
    await a_moment(tv)
    await tv.twice('#pm-reveal')
    s = await tv.state()
    check('two on "Show the answer": it is there to be seen', [s['phase'], s['film']], ['reveal', t['s']['film']])
    await a_moment(tv)
    await tv.twice('#pm-next')
    s = await tv.state()
    check('two on "Next film": one film further', [s['phase'], s['film']], ['watch', t['s']['film'] + 1])
    # the time to doubt runs out under the finger
    t = await turn(tv)
    await place_here(tv, t['right'])
    await tv.until("PM.inspect().phase === 'doubt'", 3)
    x, y, w, h = await tv.rect('#pm-reveal')
    await tv.js('(PM.test.slipMs = 60000, PM.test.holdClock = false, PM.test.tv().clock.left = 1, 1)')
    await tv.until("PM.inspect().phase === 'reveal'", 3)
    under = await tv.js(f"(document.elementFromPoint({x + w / 2}, {y + h / 2}).closest('button') || {{}}).id")
    for kind in ('mousePressed', 'mouseReleased'):
        await tv.call('Input.dispatchMouseEvent', {'type': kind, 'x': x + w / 2, 'y': y + h / 2, 'button': 'left', 'clickCount': 1})
    check('"Show the answer" pressed as the time to doubt runs out: "Next film" has come there, and is not pressed', [under, await tv.js(LATER.format('[PM.inspect().phase, PM.inspect().film]'))], ['pm-next', ['reveal', t['s']['film']]])
    await tv.js('(document.activeElement && document.activeElement.blur(), 1)')
    await tv.key('Enter', vk=13, text='\r')
    check('nor by Enter', await tv.js(LATER.format('[PM.inspect().phase, PM.inspect().film]')), ['reveal', t['s']['film']])
    await tv.js('(PM.test.slipMs = 0, PM.test.holdClock = true, 1)')
    await tv.click_on('#pm-next')
    check('but is, when it has been there a moment', await tv.until(f"PM.inspect().film === {t['s']['film'] + 1}", 3))
    # so does the time to place
    t = await turn(tv)
    await tv.click_on(f'#pm-line .pm-slot[data-slot="{t["right"]}"]')
    await tv.js('(PM.test.slipMs = 60000, PM_GAME.timeUp(PM.test.tv().m), PM.test.sync(), 1)')
    await tv.click_on('#pm-reveal')
    check('"Show the answer" that has just come up is not pressed: whoever doubts can say so', await tv.js(LATER.format('PM.inspect().phase')), 'doubt')
    await tv.js('(PM.test.slipMs = 0, 1)')
    await tv.click_on('#pm-reveal')
    await tv.click_on('#pm-next')
    # a key held down
    async def held_down(n):
        for i in range(n):
            await tv.call('Input.dispatchKeyEvent', {'type': 'keyDown', 'key': 'Enter', 'code': 'Enter', 'windowsVirtualKeyCode': 13, 'text': '\r', 'autoRepeat': i > 0})
        await tv.call('Input.dispatchKeyEvent', {'type': 'keyUp', 'key': 'Enter', 'code': 'Enter', 'windowsVirtualKeyCode': 13})
    t = await turn(tv)
    await tv.js("(document.getElementById('pm-mutebtn').focus(), 1)")
    await held_down(4)
    check('Enter held down on the sound\'s button turns it off, once', await tv.js("[PM.inspect().video.muted, document.activeElement.id]"), [True, 'pm-mutebtn'])
    await tv.click_on(f'#pm-line .pm-slot[data-slot="{t["right"]}"]')
    await tv.js('(document.activeElement && document.activeElement.blur(), 1)')
    await held_down(6)
    s = await tv.state()
    check('Enter held down places the film, and no more', [s['phase'], s['film']], ['doubt', t['s']['film']])
    # what a press opens is not closed by its second half
    await tv.js('(PM.test.slipMs = null, 1)')
    for b, d in (('#pm-endbtn', 'pm-ask'), ('#pm-helpbtn', 'pm-help'), ('#pm-pausebtn', 'pm-paused')):
        await tv.twice(b)
        check(f'two on {b}: what it opens stays open', await tv.js(LATER.format(f"document.getElementById('{d}').open")))
        await tv.js(f"(document.getElementById('{d}').close(), 1)")
    check('no errors at the big screen', tv.errors, [])


async def slips_phone(br):
    tv = await big_screen(br, settings={'goal': 10, 'tickets': 2, 'way': 'turns', 'doubtSec': 20})
    await tv.js('(PM.test.holdClock = true, 1)')
    code = (await tv.state())['room']
    # (on so small a phone "Start the game", or "Change your name", is where "Cancel" was)
    ada = await join_room(br, code, 'Ada', w=320, h=480)
    await ada.js('(PM.test.slipMs = null, 1)')
    await ada.until("PM.inspect().vip && document.getElementById('pm-ph-start').getClientRects().length", 5)
    await ada.js("(document.getElementById('pm-ph-edit').click(), 1)")
    await ada.twice('#pm-ph-nameout')
    check('two quick taps on "Cancel": back in the waiting room, and nothing there is pressed', [await tv.js(LATER.format('PM.inspect().phase')), (await ada.state())['screen']], ['lobby', 'wait'])
    bo = await join_room(br, code, 'Bo', w=360, h=560)
    await bo.js('(PM.test.slipMs = null, 1)')
    await tv.click_on('#pm-start')
    await playing(tv)
    for _ in range(2):
        s = await tv.state()
        on, off = (ada, bo) if next(p['name'] for p in s['players'] if p['id'] == s['cur']['who']) == 'Ada' else (bo, ada)
        await on.until("document.getElementById('pm-ph-swap').getClientRects().length", 5)
        await a_moment(on)
        await on.twice('#pm-ph-swap')
        check(f'two on "Another trailer" ({on.name}): one other, for one ticket', await tv.js(LATER.format('((s) => [s.film, s.players.find((p) => p.id === s.cur.who).tickets])(PM.inspect())')), [s['film'] + 1, 1])
        t = await turn(tv)
        await on.until(f"PM.inspect().v.film === {t['s']['film']} && document.getElementById('pm-ph-lock').getClientRects().length", 5)
        await on.tap_on(f'#pm-ph-line .pm-slot[data-slot="{t["right"]}"]')
        await on.until("!document.getElementById('pm-ph-lock').disabled", 3)
        await on.twice('#pm-ph-lock')
        check(f'two on "Place it" ({on.name}): the other may doubt', await tv.js(LATER.format('[PM.inspect().phase, PM.inspect().film]')), ['doubt', t['s']['film']])
        await off.until("document.getElementById('pm-ph-pass').getClientRects().length", 5)
        await a_moment(off)
        await off.twice('#pm-ph-pass')
        check(f'two on "No, it fits" ({off.name}): the answer is there to be seen', await tv.js(LATER.format('[PM.inspect().phase, PM.inspect().film]')), ['reveal', t['s']['film']])
        await on.until("document.getElementById('pm-ph-next').getClientRects().length", 5)
        await a_moment(on)
        await on.twice('#pm-ph-next')
        check(f'two on "Next film" ({on.name}): one film further', await tv.js(LATER.format('[PM.inspect().phase, PM.inspect().film]')), ['watch', t['s']['film'] + 1])
    # a question in the menu, with its "Yes" made to come up right under the finger
    await ada.js("(document.head.insertAdjacentHTML('beforeend', '<style>#pm-ph-ask-yes { position: fixed; inset: 0; }</style>'), 1)")
    was = await tv.state()
    await ada.tap_on('#pm-ph-menubtn')
    await a_moment(ada)
    # what stays under the finger as it was takes them both, and so it does for a key or a screen reader, whose presses have no place
    loud = "document.getElementById('pm-video').volume.toFixed(1)"
    await ada.twice('#pm-ph-r-quiet')
    check('two on "Quieter": both count', await tv.until(f"{loud} === '0.8'", 5))
    await ada.js("(document.getElementById('pm-ph-r-quiet').click(), document.getElementById('pm-ph-r-quiet').click(), 1)")
    check('and two that no hand has made', await tv.until(f"{loud} === '0.6'", 5))
    await ada.twice('#pm-ph-r-skip')
    check('two on what the menu asks about: it asks, and is not answered', [await tv.js(LATER.format('PM.inspect().film')), await ada.text('#pm-ph-askh')], [was['film'], 'Skip this film?'])
    await a_moment(ada)
    await ada.tap_on('#pm-ph-ask-yes')
    check('but is, when it is pressed after that', await tv.until(f"PM.inspect().film > {was['film']}", 5))
    # a doubt begins under the finger of one who claps
    t = await turn(tv)
    on, off = (ada, bo) if t['who']['name'] == 'Ada' else (bo, ada)
    await off.until("document.getElementById('pm-ph-react').getClientRects().length", 5)
    await off.js('(PM.test.slipMs = 60000, 1)')
    await on.until("document.getElementById('pm-ph-lock').getClientRects().length", 5)
    await on.js(f"(PM.test.ph().link.send({{ t: 'pick', film: {t['s']['film']}, slot: {t['right']} }}), PM.test.ph().link.send({{ t: 'lock', film: {t['s']['film']} }}), 1)")
    await off.until("document.getElementById('pm-ph-pass').getClientRects().length", 5)
    await off.tap_on('#pm-ph-pass')
    check('"No, it fits" that has just come under a finger is not pressed', await tv.js(LATER.format('PM.inspect().phase')), 'doubt')
    await off.js('(PM.test.slipMs = 0, 1)')
    await on.js('(PM.test.slipMs = 60000, 1)')
    await off.tap_on('#pm-ph-pass')
    check('but is, when it has been there a moment', await tv.until("PM.inspect().phase === 'reveal'", 3))
    # and so does the answer, for one who waited for it
    await on.until("document.getElementById('pm-ph-next').getClientRects().length", 5)
    await on.tap_on('#pm-ph-next')
    check('nor is "Next film" that has: the answer stays to be seen', await tv.js(LATER.format('[PM.inspect().phase, PM.inspect().film]')), ['reveal', t['s']['film']])
    for p in (tv, ada, bo):
        check(f'no errors ({p.name})', p.errors, [])


# ── The big screen that nobody has pressed ────────────────────────────────

async def unpressed():
    relay = Relay()
    await relay.start()
    br = await Browser(relay=relay.address).start()
    try:
        tv = await big_screen(br, settings={'goal': 5})
        ada = await join_room(br, (await tv.state())['room'], 'Ada')
        check('a browser plays no sound on a page nobody has pressed: said on the big screen', await tv.text('#pm-note'), await tv.js("PM.t('pressFirst')"))
        check('and on the first phone', await ada.until("document.getElementById('pm-ph-waittext').textContent === PM.t('waitTextPress')", 4))
        await ada.tap_on('#pm-ph-start')
        check('started all the same: the trailer waits for a press', await tv.until("PM.inspect().video.state === 'blocked'", 6))
        check('which the phone says too', await ada.until("document.getElementById('pm-ph-playlead').textContent === PM.t('phPress')", 4))
        await tv.click_on('#pm-curtain-btn')
        check('pressed: it plays, aloud', [await playing(tv), await tv.js("document.getElementById('pm-video').muted")], [True, False])
        check('and the phone is about the film', await ada.until("document.getElementById('pm-ph-playlead').textContent !== PM.t('phPress')", 4))
        other = await big_screen(br, settings={'goal': 5})
        bo = await join_room(br, (await other.state())['room'], 'Bo')
        asked = [await other.until("document.getElementById('pm-note').textContent === PM.t('pressFirst')", 4), await bo.until("document.getElementById('pm-ph-waittext').textContent === PM.t('waitTextPress')", 4)]
        await other.click_on('#pm-note')
        check('pressed anywhere before the game, nothing of that is said any more', asked + [await other.until("!document.getElementById('pm-note').textContent", 3), await bo.until("document.getElementById('pm-ph-waittext').textContent !== PM.t('waitTextPress')", 4)], [True] * 4)
        check('no errors', tv.errors + ada.errors + other.errors + bo.errors, [])
    finally:
        await br.end()
        relay.stop()


# ── Alone, how long it takes, and who has won this evening ────────────────

async def alone():
    await asyncio.gather(alone_played(), alone_wins(), alone_how())


async def alone_played():
    br = await Browser().start()
    try:
        tv = await big_screen(br, settings={'way': 'all', 'goal': 7, 'misses': 1})
        await tv.js("(PM.test.holdClock = true, 1)")
        r = await tv.rect('#pm-alone')
        await tv.call('Input.dispatchMouseEvent', {'type': 'mouseMoved', 'x': r[0] + r[2] / 2, 'y': r[1] + r[3] / 2})
        check('"Play alone" pointed at: the first trailer is on its way', await tv.until('PM.inspect().video.pre !== null', 4))
        await tv.click_on('#pm-alone')
        check('pressed, a game begins at once', await playing(tv))
        s = await tv.state()
        check('for a line of one\'s own, with the misses that end it', [s['settings']['way'], s['settings']['misses'], [p['name'] for p in s['players']], await tv.text('#pm-turn-head')], ['team', 1, ['Player 1'], 'Your line'])
        check('what was chosen for the others is what is kept', await tv.js("JSON.parse(localStorage.getItem('premiar.v1')).settings.way"), 'all')
        await tv.shot('alone')
        await reload(tv)
        await tv.until("document.getElementById('pm-back').open", 5)
        await tv.click_on('#pm-back-go')
        check('loaded again it goes on, alone still', [await tv.until("PM.inspect().phase === 'watch'", 5), ((await tv.state())['solo'] or {}).get('way')], [True, 'all'])
        await tv.js("(PM.test.holdClock = true, 1)")
        t = await turn(tv)
        await place_here(tv, t['wrong'])
        await tv.until("PM.inspect().phase === 'reveal'", 3)
        await tv.click_on('#pm-next')
        check('one film wrong ends it', await tv.until("PM.inspect().phase === 'over'", 3))
        await tv.click_on('#pm-tolobby')
        s = await tv.state()
        check('the waiting room is as it was', [s['phase'], s['players'], s['settings']['way'], s['solo']], ['lobby', [], 'all', None])
        # somebody comes in while one plays alone
        await tv.click_on('#pm-alone')
        await playing(tv)
        await tv.click_on('#pm-letin')
        await tv.type_into('#pm-lateplayer', 'Bo')
        await tv.key('Enter', vk=13, text='\r')
        check('someone else can come in: the line is the team\'s', [await tv.until("PM.inspect().players.length === 2", 4), (await tv.text('#pm-turn-head')).startswith('Our line')], [True, True])
        check('no errors', tv.errors, [])
    finally:
        await br.end()


async def alone_wins():
    br = await Browser().start()
    try:
        tv = await big_screen(br, settings={'way': 'turns', 'goal': 5, 'tickets': 0})
        await tv.js("(PM.test.holdClock = true, 1)")
        check('with nobody in, no time is said', await tv.shown('#pm-setabout'), False)
        for name in ('Anna', 'Bo'):
            await add_local(tv, name)
        said = [await tv.text('#pm-setabout')]
        for name in ('Cilla', 'David'):
            await add_local(tv, name)
        said.append(await tv.text('#pm-setabout'))
        check('about how long it takes, by how many they are', [bool(re.fullmatch(r'about\s\d+\smin', x)) for x in said] + [said[0] != said[1]], [True, True, True])
        await tv.click_on('#pm-setbtn')
        check('in Settings too', said[1] in await tv.text('#pm-set-about'))
        await tv.js("(document.querySelector('#pm-settings input[name=pm-goal][value=\"15\"]').click(), 1)")
        check('where another choice is another time', said[1] in await tv.text('#pm-set-about'), False)
        await tv.js("(document.querySelector('#pm-settings input[name=pm-goal][value=\"5\"]').click(), document.getElementById('pm-settings').close(), 1)")
        for k in (1, 2):
            await tv.js("(document.getElementById(PM.inspect().phase === 'over' ? 'pm-again' : 'pm-start').click(), 1)")
            await tv.until("PM.inspect().phase === 'watch'", 5)
            # (Anna's line is given what it lacks, and the round is played to its end)
            await tv.js("""(() => { const { m } = PM.test.tv(), p = m.players[0];
              for (let y = 2030; p.line.length < 5; y++) p.line.push({ id: 'w' + y, y, t: 'Film ' + y, sv: '' });
              for (let i = 0; i < 12 && m.phase !== 'over'; i++) { PM_GAME.pick(m, m.cur.who, 0); PM_GAME.lock(m, m.cur.who); PM_GAME.reveal(m); PM_GAME.next(m); }
              PM.test.sync(); return 1; })()""")
            check(f'Anna has won {k} this evening', [(await tv.state())['phase'], (await tv.state())['wins']], ['over', [['at the screen: anna', k]]])
        stars = "[...document.querySelectorAll('{0}')].map((e) => [e.textContent, e.getAttribute('aria-label')])"
        check('said at the end', await tv.js(stars.format('#pm-over-list .pm-wins')), [['★ 2', '2 wins so far']])
        await tv.shot('alone-wins')
        await tv.click_on('#pm-tolobby')
        check('and in the waiting room', await tv.js(stars.format('#pm-plist .pm-wins')), [['★ 2', '2 wins so far']])
        await tv.click_on('#pm-start')
        await tv.until("PM.inspect().phase === 'watch'", 5)
        await tv.click_on('#pm-endbtn')
        check('a game broken off has no winner', (await tv.state())['wins'], [['at the screen: anna', 2]])
        await tv.js("(PM.test.tv().wins.at = Date.now() - 13 * 3600e3, PM.test.sync(), 1)")
        check('the next evening begins anew', (await tv.state())['wins'], [])
        check('no errors', tv.errors, [])
    finally:
        await br.end()


async def alone_how():
    relay = Relay()
    await relay.start()
    br = await Browser(relay=relay.address).start()
    try:
        tv = await big_screen(br)
        got = {}
        for w, h in ((1440, 900), (1280, 720), (1024, 600), (820, 1180), (390, 844)):
            await tv.device(w, h, dpr=1)
            await settled(tv)
            await asyncio.sleep(0.15)      # (a size is told of a frame later)
            got[(w, h)] = await tv.js("""(() => { const l = document.getElementById('pm-lobby'), how = l.querySelector('.pm-join-how'), was = how.hidden, over = () => Math.max(0, l.scrollHeight - l.clientHeight);
              const now = over(); how.hidden = true; const without = over(); how.hidden = was; return [now <= without, l.scrollWidth <= l.clientWidth]; })()""")
        check('the pictures of how to play cost the waiting room no scrolling, at any size', got, {k: [True, True] for k in got})
        await tv.device(1440, 900, dpr=1)
        await settled(tv)
        check('where there is room there are three, with their words', [await tv.until("document.querySelectorAll('.pm-join .pm-howsteps li').length === 3 && !document.querySelector('.pm-join-how').hidden", 4),
              all(await tv.js("[...document.querySelectorAll('.pm-join .pm-howsteps li')].map((e) => e.textContent.trim().length > 8)"))], [True, True])
        ends = [await tv.text('.pm-join .pm-how3')]
        await tv.click_on('#pm-setbtn')
        for pick in ('pm-goal-5', 'pm-way-team', 'pm-misses-1'):
            await tv.click_on(f'#pm-settings label[for="{pick}"]')
            ends.append(await tv.text('.pm-join .pm-how3'))
        await tv.click_on('#pm-settings label[for="pm-way-turns"]')
        await tv.click_on('#pm-settings [data-close]')
        check('the last of them says what ends the game, as it is set', ends, ['Right? Then it is yours. First to 10 wins.', 'Right? Then it is yours. First to 5 wins.', 'Right? Then it stays. 3 misses end the game.', 'Right? Then it stays. The first miss ends the game.'])
        code = (await tv.state())['room']
        ada = await join_room(br, code, 'Ada')
        check('a phone that waits has them too', await ada.js("document.querySelectorAll('#pm-ph [data-screen=wait] .pm-howsteps li').length"), 3)
        check('and says about how long it will take', await ada.until("/about\\s\\d+\\s(h|min)/.test(document.querySelector('#pm-ph [data-screen=wait]').textContent)", 4))
        check('no errors', tv.errors + ada.errors, [])
    finally:
        await br.end()
        relay.stop()


# ── What is kept, and the contents of Help ────────────────────────────────

async def keeping():
    br = await Browser().start()
    try:
        tv = await big_screen(br)
        keep = {'lang': 'en', 'settings': {'way': 'team', 'misses': 5, 'pool': 'all'}, 'own': {'films': '1994; A film; https://youtu.be/abcdefghijk', 'music': ''},
                'struck': [{'id': 'x1', 'y': 1999, 't': 'Gone'}], 'best': {'k': {'n': 4, 'at': 1, 'names': ['A']}}, 'volume': 40, 'me': {'pid': 'p', 'name': 'Anna'}}
        ids = await tv.js("[PM_DECK.all().slice(0, 7).map((c) => c.id), PM_MUSIC.all().slice(0, 1).map((c) => c.id)]")
        await tv.js(f"(localStorage.setItem('premiar.v1', JSON.stringify(Object.assign({json.dumps(keep)}, {{ recent: {json.dumps(ids[0] + ids[1])}, wins: {{ at: Date.now(), by: [['Anna', 2]] }} }}))), 1)")
        await reload(tv)
        await tv.click_on('#pm-setbtn')
        check('how many were shown lately, of the films', [await tv.text('#pm-recent-has'), await tv.shown('#pm-recent-forget')], ['7 films are left out while there are others.', True])
        await tv.click_on('#pm-recent-forget')
        check('"Let them come again" does, and leaves the songs as they are', [await tv.shown('#pm-set-recent'), await tv.js("JSON.parse(localStorage.getItem('premiar.v1')).recent")], [False, ids[1]])
        await tv.click_on('#pm-clearbtn')
        check('clearing all asks first', [await tv.js("document.getElementById('pm-clearask').open"), await tv.js('document.activeElement.id')], [True, 'pm-clear-no'])
        await tv.shot('keeping-ask')
        await tv.click_on('#pm-clear-no')
        check('no: all is there', await tv.js("JSON.parse(localStorage.getItem('premiar.v1')).struck.length"), 1)
        await tv.click_on('#pm-clearbtn')
        await tv.click_on('#pm-clear-yes')
        check('yes: nothing is kept', await tv.js("Object.keys(localStorage).filter((k) => k.startsWith('premiar'))"), [])
        s = await tv.state()
        check('the settings are the first ones', [s['settings']['way'], s['settings']['misses'], s['settings']['pool'], s['struck'], s['wins'], s['best'], s['recent']], ['turns', 3, 'known', [], [], {}, 0])
        check('but for how loud it is: nobody is to be startled', s['video']['volume'], 40)
        check('said', [await tv.text('#pm-clear-note'), await tv.shown('#pm-struck')], ['Cleared.', False])
        await tv.js("(document.getElementById('pm-settings').close(), 1)")
        await add_local(tv, 'Anna')
        await tv.click_on('#pm-start')
        await tv.until("PM.inspect().phase === 'watch'", 5)
        await tv.click_on('#pm-setbtn')
        check('during a game there is nothing to clear by', await tv.js("[document.getElementById('pm-clearbtn').disabled, document.getElementById('pm-recent-forget').disabled]"), [True, True])
        await tv.js("(document.getElementById('pm-settings').close(), 1)")

        # Help: its contents
        for lang in ('en', 'sv'):
            for w, h in ((1440, 900), (390, 664)):
                p = await big_screen(br, lang=lang, w=w, h=h)
                await p.js("(document.getElementById('pm-helpbtn').click(), 1)")
                heads = await p.js("[...document.querySelectorAll('#pm-help-body h3')].map((e) => e.textContent)")
                got = await p.js("[...document.querySelectorAll('.pm-help-list button')].map((e) => e.textContent)")
                check(f'Help begins with its contents ({lang}, {w})', [len(heads) > 10, got == heads], [True, True])
                await p.click_on('.pm-help-list li:nth-child(8) button')
                check(f'pressed, that section is at the top, under the keyboard ({lang}, {w})', await p.until("""(() => { const b = document.getElementById('pm-help-body').getBoundingClientRect(), h = document.querySelectorAll('#pm-help-body h3')[7];
                  return Math.abs(h.getBoundingClientRect().top - b.top) < 40 && document.activeElement === h; })()""", 3))
                check(f'nothing of it goes out sideways ({lang}, {w})', await p.js("(b => b.scrollWidth <= b.clientWidth)(document.getElementById('pm-help-body'))"))
                await p.shot(f'help-{lang}-{w}')
                await br.close(p)
        check('no errors', tv.errors, [])
    finally:
        await br.end()


# ── When something is wrong with the page itself ──────────────────────────

SAID = "((e) => !e || e.hidden ? '' : e.querySelector('p').textContent)(document.getElementById('pm-oops'))"


async def faults():
    await asyncio.gather(faults_missing(0), faults_missing(1), faults_told())


async def faults_missing(part):
    files = [('premiar-words.js', False), ('premiar-own.js', False), ('premiar-deck.js', False), ('premiar-music.js', False), ('premiar-game.js', False), ('premiar.js', False),
             ('premiar.css', False), ('cyklar-net.js', False), ('cyklar-qr.js', False), ('site.js', True), ('kvot-errors.js', True)]
    br = await Browser().start()
    try:
        for i, (name, goes) in enumerate(files):
            if i % 2 != part:
                continue
            lang = 'sv' if i % 4 < 2 else 'en'
            p = await br.page(1200, 800, 'without ' + name)
            await p.device(1200, 800, dpr=1)
            await p.call('Page.addScriptToEvaluateOnNewDocument', {'source': f"try {{ localStorage.setItem('premiar.v1', JSON.stringify({{ lang: '{lang}' }})); }} catch (e) {{}}"})
            await p.call('Network.enable')
            await p.call('Network.setBlockedURLs', {'urls': [f'*/{name}*']})
            await p.call('Page.navigate', {'url': URL})
            if goes:
                check(f'without {name}, which it can do without, the game is there', [await p.until("typeof PM === 'object' && PM.inspect().phase === 'lobby'", 10), await p.js(SAID)], [True, ''])
            else:
                await p.until(SAID + " !== ''", 10)
                check(f'without {name} the page says that it is not whole ({lang})', [(await p.js(SAID)).split('.')[0], await p.reachable('#pm-oops-go'), await p.shown('#pm-oops-no')],
                      ['Sidan laddades inte helt' if lang == 'sv' else 'The page did not load completely', True, False])
            await br.close(p)
        if part:
            # too old a browser, at the big screen and on a phone
            for w, h, at, says in ((1200, 800, '', 'on a computer or a tablet'), (390, 664, '#r=BCDF', 'play at the big screen')):
                p = await br.page(w, h, 'too old')
                await p.device(w, h, dpr=1)
                await p.call('Page.addScriptToEvaluateOnNewDocument', {'source': 'delete window.WeakRef;'})
                await p.call('Page.navigate', {'url': URL + at})
                await p.until(SAID + " !== ''", 10)
                check(f'a browser too old for the game is told so ({w})', [says in await p.js(SAID), 'too old' in await p.js(SAID), await p.shown('#pm-oops-go'), await p.reachable('#pm-oops-text')], [True, True, False, True])
                await br.close(p)
    finally:
        await br.end()


async def faults_told():
    relay = Relay()
    await relay.start()
    br = await Browser(relay=relay.address).start()
    try:
        tv = await big_screen(br)
        await tv.js("(window.dispatchEvent(new ErrorEvent('error', { message: 'x', filename: 'chrome-extension://abc/inject.js' })), 1)")
        check('a fault that is not the page\'s own is not told of', await tv.js(SAID), '')
        ada = await join_room(br, (await tv.state())['room'], 'Ada')
        bo = await join_room(br, (await tv.state())['room'], 'Bo')
        got = await ada.js("performance.getEntriesByType('resource').map((r) => r.name.split('/').pop().split('?')[0]).filter((n) => /^premiar/.test(n)).sort()")
        check('a phone fetches the game and neither list', got, ['premiar-game.js', 'premiar-own.js', 'premiar-words.js', 'premiar.css', 'premiar.js'])
        await tv.js('(PM.test.fault(), 1)')
        check('a fault in the waiting room is told of, with what can be done', [await tv.until(SAID + " !== ''", 3), await tv.js(SAID), await tv.reachable('#pm-oops-go')], [True, 'Something went wrong in the page. If it does not go on, load it again.', True])
        await tv.click_on('#pm-oops-no')
        await tv.js('(PM.test.fault(), 1)')
        check('once, and not again', await tv.js(LATER.format(SAID)), '')
        await ada.js('(PM.test.fault(), 1)')
        check('on a phone too', [await ada.until(SAID + " !== ''", 3), 'you keep your place and your films' in await ada.js(SAID)], [True, True])
        await ada.tap_on('#pm-oops-go')
        await asyncio.sleep(0.3)
        check('loaded again, it is in as before', await ada.until("typeof PM === 'object' && PM.inspect().connected && PM.inspect().screen === 'wait'", 12))
        await tv.click_on('#pm-start')
        await tv.until("PM.inspect().phase === 'watch'", 5)
        await reload(tv)
        await tv.until("document.getElementById('pm-back').open", 5)
        await tv.click_on('#pm-back-go')
        await tv.until("PM.inspect().phase === 'watch'", 5)
        await tv.js('(PM.test.fault(), 1)')
        check('in the middle of a game it says that the game is kept', [await tv.until(SAID + " !== ''", 3), 'the game is kept' in await tv.js(SAID)], [True, True])
        await tv.shot('faults')
        check('the faults were the ones that were made', [[e for e in p.errors if 'a fault made by a test' not in e and 'inject.js' not in e] for p in (tv, ada, bo)], [[], [], []])
    finally:
        await br.end()
        relay.stop()


# ── A browser from before 2023 ────────────────────────────────────────────

# The page's style sheets as such a browser reads them: what is newer than it is no word it knows. (A television's own browser is often as
# old as the television. shapes: one from 2020, which has neither inset nor aspect-ratio.)
def as_old(css, shapes=False):
    css = css.replace('color-mix(', 'color-mixx(').replace('@container', '@containerr').replace('container-type', 'containerr-type').replace('text-wrap:', 'text-wrapp:')
    css = re.sub(r'(\d)cq([whi]|min|max)\b', r'\1zq\2', css)
    css = re.sub(r'(?<![-\w])(scale|translate|rotate)\s*:', r'x\1:', css)
    css = css.replace(':has(', ':hass(')
    css = re.sub(r'(\d)([dsl])v([hw])\b', r'\1\2vv\3', css)
    if shapes:
        css = re.sub(r'(?<![-\w])(inset|aspect-ratio)\s*:', r'x\1:', css)
    return css


async def old_browser(p, shapes=False):
    """Before the page is opened: its style sheets come as an old browser reads them, and the script is told the same."""
    async def sheet(q):
        i = q['requestId']
        try:
            b = await p.call('Fetch.getResponseBody', {'requestId': i})
            css = base64.b64decode(b['body']).decode() if b['base64Encoded'] else b['body']
            await p.call('Fetch.fulfillRequest', {'requestId': i, 'responseCode': 200, 'responseHeaders': [{'name': 'Content-Type', 'value': 'text/css; charset=utf-8'}],
                                                  'body': base64.b64encode(as_old(css, shapes).encode()).decode()})
        except RuntimeError:
            await p.call('Fetch.continueRequest', {'requestId': i})
    p.on['Fetch.requestPaused'] = sheet
    await p.call('Fetch.enable', {'patterns': [{'urlPattern': '*.css*', 'requestStage': 'Response'}]})
    await p.call('Page.addScriptToEvaluateOnNewDocument', {'source': "(() => { const s = CSS.supports.bind(CSS); CSS.supports = (...a) => (/cq[wh]|color-mix|dvh/.test(a.join(' ')) ? false : s(...a)); })();"})


# What can be seen of an element: whether its own background is there, and its size.
def ink(selector):
    return f"((e) => {{ const c = getComputedStyle(e), r = e.getBoundingClientRect(); return [c.backgroundColor !== 'rgba(0, 0, 0, 0)' || c.backgroundImage !== 'none', r.width > 40 && r.height > 20]; }})(document.querySelector({json.dumps(selector)}))"


# The picture: its shape, whether it is inside the room it has, and as large as that lets it be.
PICTURE = """(() => { const r = (id) => document.getElementById(id).getBoundingClientRect(), p = r('pm-pic'), b = r('pm-stagebox'), h = r('pm-house');
  return [Math.abs(p.width / p.height - 16 / 9) < 0.02, p.width > 300, h.left >= b.left - 1 && h.right <= b.right + 1 && h.bottom <= b.bottom + 1, h.width > b.width - 4 || h.height > b.height - 4]; })()"""


async def older():
    await asyncio.gather(older_game(False, 1440, 900), older_game(True, 1280, 720), older_music(False), older_music(True), older_phone())


async def older_game(shapes, w, h):
    year = '2020' if shapes else '2021'
    br = await Browser().start()
    try:
        tv = await big_screen(br, settings={'goal': 5, 'tickets': 2}, w=w, h=h, before=lambda p: old_browser(p, shapes))
        check(f'({year}) the page fills the window', await tv.js("(r => [Math.round(r.left), Math.round(r.width) === innerWidth, r.height > innerHeight * 0.8])(document.getElementById('pm-tv').getBoundingClientRect())"), [0, True, True])
        for name in ('Ada', 'Bo', 'Cilla', 'David', 'Eva', 'Fredrik', 'Gun'):
            await add_local(tv, name)
        check(f'({year}) seven players stand in two columns', len(set(await tv.js("[...document.querySelectorAll('#pm-plist li')].map((e) => Math.round(e.getBoundingClientRect().left))"))), 2)
        check(f'({year}) Start is a button to be seen, and in reach', [await tv.js(ink('#pm-start')), await tv.reachable('#pm-start')], [[True, True], True])
        await tv.click_on('#pm-start')
        await playing(tv)
        await settled(tv)
        check(f'({year}) the picture has its shape, and the room there is', await tv.until(PICTURE + '.every(Boolean)', 3) or await tv.js(PICTURE))
        await tv.js("(document.getElementById('pm-video').style.position = 'absolute', 1)")     # (the clip has the shape of the picture: here it gives it none)
        check(f'({year}) whatever shape the trailer has', await tv.until(PICTURE + '.every(Boolean)', 3) or await tv.js(PICTURE))
        await tv.js("(document.getElementById('pm-video').style.position = '', 1)")
        for a, b in ((1000, 540), (w, h)):
            await tv.device(a, b)
            check(f'({year}) and when the window is {a} by {b}', await tv.until(PICTURE + '.every(Boolean)', 3) or await tv.js(PICTURE))
        await settled(tv)
        check(f'({year}) every player is in sight beside it', await tv.js("""(() => { const box = document.getElementById('pm-side').getBoundingClientRect(); return [...document.querySelectorAll('#pm-score li')].every((e) => { const r = e.getBoundingClientRect(); return r.height > 10 && r.top >= box.top - 1 && r.bottom <= box.bottom + 1; }); })()"""))
        t = await turn(tv)
        await tv.click_on(f'#pm-line .pm-slot[data-slot="{t["right"]}"]')
        check(f'({year}) the button that places the film is one to be seen, and in reach', [await tv.js(ink('#pm-lock')), await tv.reachable('#pm-lock')], [[True, True], True])
        await tv.click_on('#pm-lock')
        await tv.until("PM.inspect().phase === 'doubt'", 3)
        await tv.click_on('#pm-reveal')
        check(f'({year}) the answer is on the picture', [await tv.until("PM.inspect().phase === 'reveal'", 3), await tv.js("(r => r.width > 100 && r.height > 20)(document.getElementById('pm-answer').getBoundingClientRect())")], [True, True])
        await tv.shot(f'older-{year}')
        await tv.click_on('#pm-setbtn')
        check(f'({year}) a dialog stands in the window', await tv.js("(r => r.width > 300 && r.height > 300 && r.top >= 0 && r.bottom <= innerHeight)(document.getElementById('pm-settings').getBoundingClientRect())"))
        await tv.js("(document.getElementById('pm-settings').close(), 1)")
        await tv.click_on('#pm-endbtn')
        await tv.until("PM.inspect().phase === 'over'", 3)
        check(f'({year}) the end has its lines, and the way on', [await tv.js("document.querySelectorAll('#pm-over-list .pm-over-row').length"), await tv.reachable('#pm-again')], [7, True])
        check(f'({year}) no errors', tv.errors, [])
    finally:
        await br.end()


async def older_music(shapes):
    year = '2020' if shapes else '2021'
    br = await Browser().start()
    try:
        tv = await music_screen(br, w=1280, h=720, before=lambda p: old_browser(p, shapes))
        for name in ('Ada', 'Bo'):
            await add_local(tv, name)
        await tv.click_on('#pm-start')
        await playing(tv)
        await settled(tv)
        got = await tv.js("""(() => { const p = document.getElementById('pm-pic').getBoundingClientRect(); const over = [];
          for (let x = p.left + 4; x < p.right; x += p.width / 9) for (let y = p.top + 4; y < p.bottom; y += p.height / 7) { const e = document.elementFromPoint(x, y); if (!e || !e.closest('#pm-ytbox')) over.push(e && e.id); }
          return [Math.abs(p.width / p.height - 16 / 9) < 0.03, p.width >= 200 && p.height >= 200, over]; })()""")
        check(f'({year}) YouTube\'s player has its shape and its size, and nothing over it', got, [True, True, []])
        check(f'({year}) no errors with a song', tv.errors, [])
    finally:
        await br.end()


async def older_phone():
    relay = Relay()
    await relay.start()
    br = await Browser(relay=relay.address).start()
    try:
        tv = await big_screen(br, settings={'goal': 5, 'tickets': 2})
        ph = await phone(br, 'Ada')
        await old_browser(ph)
        await ph.go(URL + '#r=' + (await tv.state())['room'])
        await ph.until("PM.inspect().connected && PM.inspect().v", 10)
        await named(ph, 'Ada')
        check('a phone as old: the waiting room', [await ph.js(ink('#pm-ph-start')), await ph.reachable('#pm-ph-start')], [[True, True], True])
        await ph.tap_on('#pm-ph-start')
        await ph.until("PM.inspect().screen === 'play'", 6)
        await ph.tap_on('#pm-ph-line .pm-slot[data-slot="0"]')
        check('and the turn', [await ph.js(ink('#pm-ph-lock')), await ph.reachable('#pm-ph-lock')], [[True, True], True])
        relay.stop()
        check('what covers a phone out of contact hides what is under it', [await ph.until("PM.inspect().away", 10), (await ph.js(ink('#pm-ph-away')))[0]], [True, True])
        check('no errors on the old phone', ph.errors, [])
    finally:
        await br.end()
        relay.stop()


async def main():
    which = sys.argv[1:] or ['lobby', 'local', 'phones', 'trailers', 'language', 'layouts', 'music', 'look', 'room', 'ways', 'crowd', 'kept', 'timed', 'struck', 'own', 'sound', 'late', 'ending', 'pocket',
                             'ahead', 'pause', 'people', 'contact', 'slips', 'unpressed', 'alone', 'keeping', 'faults', 'older']
    for name in which:
        print(f'\n== {name}')
        try:
            await globals()[name]()
        except Exception as e:  # a section that dies counts as a failure, and the rest still run
            traceback.print_exc()
            check(f'{name} ran to its end', repr(e)[:200], None)
        check(f'{name}: no page asked for a text that does not exist', missed[:], [])
        missed.clear()
    print(f'\n{checks - len(failures)}/{checks} checks passed')
    if failures:
        print('failed:\n  ' + '\n  '.join(failures))
        sys.exit(1)


if __name__ == '__main__':
    asyncio.run(main())
