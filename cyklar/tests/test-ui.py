#!/usr/bin/env python3
"""cyklar.html in a real browser: a big screen and phones, over real WebRTC.

The big screen is a tab of 1440 x 900; each phone is a tab of a phone's size
in a browser context of its own (storage of its own, as another device would
have). The phones join as players do. Each opens the address in the big
screen's code; the big screen's camera, a canvas standing in for a webcam
(getUserMedia is replaced before the page loads), is then shown the code
on the phone, and the big screen reads it with BarcodeDetector, or with jsQR
where there is none. From then on the two talk over a WebRTC data channel,
as on a Wi-Fi.

Then the sections: the waiting room (the codes, names, colours, a drawn
face, the settings, a player removed); a match of three rounds played to
its end (the cards held, turns drawn with the mouse and with a finger, undo,
ink running out, a turn timed out, votes with a tie and a second ballot, a
guess right, one judged and one not given, the points on the big screen and
on every phone, the gallery and its PNG); a phone lost and let back in
during a round; the language, and
that every text is there in both; the cameras; joining with no camera at
the big screen (a phone's link pasted there or opened in its browser, and
a player who is in letting the next in from their phone); a game with
phones only, one of them running it; the players' own words; the phones'
screens at the sizes Safari leaves a page, upright and on their side, and
the big screen's at four; and ten players, with an eleventh turned away, on
the big screen at three sizes; and a room at a relay (the section room: the
room's code on the big screen, phones in by it scanned and typed, connections
cut and found again, a place held, the Wi-Fi as the other way in and as what
the game falls back on, the relay out of reach and back, a game with phones
only, and a site with no relay); the page's dress (the section look); and
one line a turn (the section line: the setting, a game in which a line of
any length ends its turn when the finger lifts, a tap, a line cut short by
its phone's connection going, a long line sent in pieces, and a game with
ink and one with phones only beside it).

And what goes on around a round: a game kept in its browser and taken up
again (the sections keep, keeptabs, keepscan and keepphone); a player who
comes in during a game (late); the picture looked at again (again); the game
led from the first player's phone (remote), and the big screen's buttons
held down while someone draws (held); presses that come just as the game
goes on, meant for the step before (soon); the end, with what stood out and
the pictures on every phone (end); the keys, the sounds, the screen kept on
and the bar at every width (keys); and the link to a room, the categories, a
vote changed and what the players show each other (extras).

And what comes between: a game that stands still for a phone without contact
(the section stand); a player who leaves or is taken out, and the way on
from each dead end (leave); time to vote, to guess and to judge (think); what
the settings say of themselves, and an evening's wins (setup); practice, one
player with three made-up ones (practice); the start page, the ways in and
what a link to the game is shown with (front); a fault in the page, a file
of it missing and a picture that can not be saved (faults); and what a
phone's screen reader is told (told).

And the faults that a search of the whole game found in January 2027, each
tried as it was found: the ink used up by lines as hands draw them (the
section spent); who one is, said as the game begins, into a connection that
is dead or before the game has answered (naming); drawn faces of any length
(faces); a match that ends before its last round (lastround); what is said
and done while one phone is out of contact (gap); browsers without WebRTC
(nortc); styles that an older television does not know (oldtv); a contrast
theme (contrast_theme); and Swedish labels, boxes and codes (corners).

Every page is told before its scripts run which relay the site has
(window.__kvotRelay). That is none, or in the sections room, line, keep,
keeptabs, keepphone, late, again, remote, held, soon, end, keys, extras and
all after them the tests' own, relay-local.mjs, which they start on
port 8972 (CY_RELAY_PORT for another), and which needs node.

Start a server on the repository root and headless Chrome, by default on
ports 8872 and 9372 (CY_HTTP_PORT and CY_CDP_PORT for others). Check the
ports first with lsof -nP -iTCP:<port> -sTCP:LISTEN, other sessions use
ports too. Start Chrome with --mute-audio, and without the throttling of
tabs in the background: the big screen's clock must run while a phone's
tab is in front.

    python3 resources/tests/serve.py 8872
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" \\
      --headless=new --remote-debugging-port=9372 --no-first-run \\
      --user-data-dir=/tmp/cytest --disable-gpu --mute-audio \\
      --disable-background-timer-throttling --disable-renderer-backgrounding \\
      --disable-backgrounding-occluded-windows about:blank

    python3 cyklar/tests/test-ui.py [section ...]

With CY_SHOTS=<folder> it saves screenshots. Exit status is 0 when every
check passes.
"""
import asyncio
import base64
import json
import math
import os
import random
import re
import socket
import subprocess
import sys
import tempfile
import time
import traceback
import unicodedata
import urllib.request

import websockets

HTTP = int(os.environ.get('CY_HTTP_PORT', '8872'))
CDP = int(os.environ.get('CY_CDP_PORT', '9372'))
ORIGIN = f'http://127.0.0.1:{HTTP}'
URL = f'{ORIGIN}/cyklar.html'
SHOTS = os.environ.get('CY_SHOTS')
# Every wait lasts this many times what is written where it is asked for: enough when the computer is busy with other
# things, and it takes time only where a thing does not come at all.
PATIENCE = float(os.environ.get('CY_PATIENCE', '3'))
WIRE = dict(max_size=2 ** 26, open_timeout=20 * PATIENCE, ping_interval=None)   # (the connections to Chrome's debugging port)

# Once the window is w wide: whether nothing in the page has changed its place or its size for four frames running. (A
# page sizes itself anew over a few frames, and later when the computer is busy. What only looks moved, by a transform,
# does not count, and a page that will not come to rest is waited for no longer than some seconds.)
STILL = """new Promise((done) => {
  const t0 = performance.now(), meta = document.querySelector('meta[name="viewport"]');
  let was = '', same = 0;
  const sum = () => {
    let n = 7;
    for (const e of document.querySelectorAll('body *')) {
      if (e.offsetWidth !== undefined) for (const v of [e.offsetLeft, e.offsetTop, e.offsetWidth, e.offsetHeight]) n = (n * 31 + v) %% 1000000007;
    }
    return n + ' ' + innerWidth + ' ' + innerHeight;
  };
  const step = () => {
    const now = sum();
    same = now === was && (!meta || document.documentElement.clientWidth === %d) ? same + 1 : 0;
    was = now;
    if (same >= 3 || performance.now() - t0 > 8000) done(same >= 3);
    else requestAnimationFrame(step);
  };
  setTimeout(() => done(false), 10000);
  requestAnimationFrame(step);
})"""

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


# A camera (the big screen's, or a phone's that lets others in): a canvas
# that shows whatever code the test puts before it, its frames as a camera's
# stream. Whether the camera was allowed before is up to the test
# (__camGranted), as it would be up to the browser; so is whether it is
# refused (__camRefuse) or there is none (__camNone).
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
  // (a page that is not served safely has no mediaDevices; Safari's engine may have no permissions)
  let md = navigator.mediaDevices;
  if (!md) {
    md = {};
    try { Object.defineProperty(navigator, 'mediaDevices', { value: md, configurable: true }); } catch (e) { return; }
  }
  // Held on to: what nothing in a page holds, Safari's engine throws away and makes again when it is next asked for,
  // without what was set on it. The page would then be asking for this computer's own camera.
  window.__cam.md = md;
  md.getUserMedia = async (constraints) => {
    window.__cam.calls++;
    window.__cam.constraints = constraints;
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


# The buttons that end something count only when their step has been on the page for a moment (meant() in cyklar.js), so
# that a press meant for the step before does nothing. The tests press them as a person does who has seen the step, but
# where they say at_once.
ENDS = {'#cy-start', '#cy-skip', '#cy-next', '#cy-again', '#cy-newplayers', '#cy-turn .cy-linkbtn', '#cy-host-skip', '#cy-ph-start',
        '#cy-ph-next', '#cy-ph-again', '#cy-ph-newplayers', '#cy-ph-done', '#cy-ph-noidea', '#cy-ph-yes', '#cy-ph-no', '#cy-host-away'}
SEEN = 'CY.inspect().since >= CY.test.holds'
# ... and those in the notice that the game stands still, once that has been there as long: since when it has. So does the
# end of a game in the waiting room, which comes where the name was given.
STOOD = {'#cy-stand-go': 'CY.test.tv().standAt', '#cy-ph-standgo': 'CY.test.ph().standAt', '#cy-ph-close': 'CY.test.ph().screenAt'}


class Page:
    def __init__(self, ws, tid, ctx=None):
        self.ws = ws
        self.tid = tid
        self.ctx = ctx
        self.n = 0
        self.pending = {}
        self.errors = []
        self.leaving = 0    # how often the browser asked whether to leave this page: answered yes each time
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
                elif m == 'Page.javascriptDialogOpening':
                    self.leaving += r['params']['type'] == 'beforeunload'
                    asyncio.ensure_future(self.call('Page.handleJavaScriptDialog', {'accept': True}))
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
        return await self.js('CY.inspect()')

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
        p = {'width': w, 'height': h, 'deviceScaleFactor': dpr, 'mobile': touch,
             'screenOrientation': {'type': 'landscapePrimary' if landscape else 'portraitPrimary', 'angle': 90 if landscape else 0}}
        await self.call('Emulation.setDeviceMetricsOverride', p)
        await self.call('Emulation.setTouchEmulationEnabled', {'enabled': touch, 'maxTouchPoints': 5 if touch else 1})
        return await self.js(STILL % w)

    async def go(self, url):
        await self.call('Page.navigate', {'url': url})
        await asyncio.sleep(0.2)
        await self.until("document.readyState === 'complete' && typeof CY === 'object'", 15)

    async def reload(self):
        """The page loaded again, as by the browser's own button."""
        await self.js("(window.__before = 1, 1)")
        await self.call('Page.reload')
        return await self.until("!window.__before && document.readyState === 'complete' && typeof CY === 'object'", 15)

    async def key(self, key, mods=0, down=True, up=True):
        """A key pressed: a letter or a sign, Enter, Escape, ' ' or an arrow. mods: 2 for Ctrl, 4 for Command."""
        if key in ('Enter', ' ') and down:
            await self.until(SEEN, 2)
        code = {'Enter': 13, 'Escape': 27, ' ': 32, 'ArrowLeft': 37, 'ArrowRight': 39, '?': 191}.get(key) or ord(key.upper())
        text = {'Enter': '\r'}.get(key, key if len(key) == 1 else '')
        base = {'key': key, 'windowsVirtualKeyCode': code, 'modifiers': mods}
        if down:
            await self.call('Input.dispatchKeyEvent', dict(base, type='keyDown' if text and not mods else 'rawKeyDown', **({'text': text} if text and not mods else {})))
        if up:
            await self.call('Input.dispatchKeyEvent', dict(base, type='keyUp'))

    async def shot(self, name):
        if not SHOTS:
            return
        os.makedirs(SHOTS, exist_ok=True)
        r = await self.call('Page.captureScreenshot', {'format': 'png'})
        with open(os.path.join(SHOTS, name + '.png'), 'wb') as f:
            f.write(base64.b64decode(r['data']))

    async def rect(self, selector):
        return await self.js(f"(e => {{ if (!e) return null; e.scrollIntoView({{ block: 'nearest' }}); const r = e.getBoundingClientRect(); "
                             f"return [r.left, r.top, r.width, r.height]; }})(document.querySelector({json.dumps(selector)}))")

    async def reachable(self, selector):
        """Whether a person could put a finger on the element: on the screen
        (after scrolling to it) and not under anything else."""
        return await self.js(f"""(e => {{
          if (!e) return 'missing';
          e.scrollIntoView({{ block: 'nearest' }});
          const r = e.getBoundingClientRect();
          if (r.width < 1 || r.height < 1) return 'no size';
          const x = r.left + r.width / 2, y = r.top + r.height / 2;
          if (x < 0 || y < 0 || x > innerWidth || y > innerHeight) return 'off the screen';
          const hit = document.elementFromPoint(x, y);
          return hit && (hit === e || e.contains(hit)) ? true : 'covered by ' + (hit ? hit.tagName + '#' + hit.id + '.' + hit.className : 'nothing');
        }})(document.querySelector({json.dumps(selector)}))""")

    async def seen(self, selector):
        """Wait until a press on this button counts, if it is one of those that count only then."""
        if selector in ENDS:
            await self.until(SEEN, 2)
        elif selector in STOOD:
            await self.until(f'(at => at > 0 && Date.now() - at >= CY.test.holds)({STOOD[selector]})', 2)

    async def click_on(self, selector, at_once=False):
        if not at_once:
            await self.seen(selector)
        r = await self.rect(selector)
        if r is None:
            raise RuntimeError(f'{self.name}: nothing to click: {selector}')
        x, y = r[0] + r[2] / 2, r[1] + r[3] / 2
        await self.call('Input.dispatchMouseEvent', {'type': 'mouseMoved', 'x': x, 'y': y})
        await self.call('Input.dispatchMouseEvent', {'type': 'mousePressed', 'x': x, 'y': y, 'button': 'left', 'clickCount': 1, 'buttons': 1})
        await self.call('Input.dispatchMouseEvent', {'type': 'mouseReleased', 'x': x, 'y': y, 'button': 'left', 'clickCount': 1})
        await asyncio.sleep(0.05)

    async def tap_on(self, selector, at_once=False):
        if not at_once:
            await self.seen(selector)
        r = await self.rect(selector)
        if r is None:
            raise RuntimeError(f'{self.name}: nothing to tap: {selector}')
        x, y = r[0] + r[2] / 2, r[1] + r[3] / 2
        await self.call('Input.dispatchTouchEvent', {'type': 'touchStart', 'touchPoints': [{'x': x, 'y': y, 'id': 1}]})
        await self.call('Input.dispatchTouchEvent', {'type': 'touchEnd', 'touchPoints': []})
        await asyncio.sleep(0.05)

    async def press(self, selector, touch=False):
        """A finger (or the mouse button) put down on an element and kept there."""
        await self.seen(selector)
        r = await self.rect(selector)
        x, y = r[0] + r[2] / 2, r[1] + r[3] / 2
        if touch:
            await self.call('Input.dispatchTouchEvent', {'type': 'touchStart', 'touchPoints': [{'x': x, 'y': y, 'id': 1}]})
        else:
            await self.call('Input.dispatchMouseEvent', {'type': 'mousePressed', 'x': x, 'y': y, 'button': 'left', 'clickCount': 1, 'buttons': 1})
        return x, y

    async def release(self, x, y, touch=False):
        if touch:
            await self.call('Input.dispatchTouchEvent', {'type': 'touchEnd', 'touchPoints': []})
        else:
            await self.call('Input.dispatchMouseEvent', {'type': 'mouseReleased', 'x': x, 'y': y, 'button': 'left', 'clickCount': 1})
        await asyncio.sleep(0.05)

    async def stroke(self, selector, pts, touch=False, pause=0.012):
        """A line drawn on a canvas: pts in fractions of its width and height."""
        r = await self.rect(selector)

        def at(u, v):
            return r[0] + u * r[2], r[1] + v * r[3]

        x, y = at(*pts[0])
        if touch:
            await self.call('Input.dispatchTouchEvent', {'type': 'touchStart', 'touchPoints': [{'x': x, 'y': y, 'id': 1}]})
        else:
            await self.call('Input.dispatchMouseEvent', {'type': 'mousePressed', 'x': x, 'y': y, 'button': 'left', 'clickCount': 1, 'buttons': 1})
        for u, v in pts[1:]:
            x, y = at(u, v)
            if touch:
                await self.call('Input.dispatchTouchEvent', {'type': 'touchMove', 'touchPoints': [{'x': x, 'y': y, 'id': 1}]})
            else:
                await self.call('Input.dispatchMouseEvent', {'type': 'mouseMoved', 'x': x, 'y': y, 'button': 'left', 'buttons': 1})
            await asyncio.sleep(pause)
        if touch:
            await self.call('Input.dispatchTouchEvent', {'type': 'touchEnd', 'touchPoints': []})
        else:
            await self.call('Input.dispatchMouseEvent', {'type': 'mouseReleased', 'x': x, 'y': y, 'button': 'left', 'clickCount': 1})
        await asyncio.sleep(0.1)

    async def type_into(self, selector, text):
        await self.js(f"(e => (e.focus(), e.select && e.select(), 1))(document.querySelector({json.dumps(selector)}))")
        await self.call('Input.insertText', {'text': text})


class Browser:
    def __init__(self):
        self.b = None
        self.pages = []

    async def start(self):
        info = json.loads(urllib.request.urlopen(f'http://127.0.0.1:{CDP}/json/version').read())
        ws = await websockets.connect(info['webSocketDebuggerUrl'], **WIRE)
        self.b = Page(ws, 'browser')
        asyncio.ensure_future(self.b.pump())

    async def page(self, w, h, name):
        """A tab in a browser context of its own: a device of its own."""
        ctx = await self.b.call('Target.createBrowserContext', {'disposeOnDetach': True})
        tgt = await self.b.call('Target.createTarget', {'url': 'about:blank', 'browserContextId': ctx['browserContextId'],
                                                         'newWindow': True, 'width': w, 'height': h})
        ws = await websockets.connect(f"ws://127.0.0.1:{CDP}/devtools/page/{tgt['targetId']}", **WIRE)
        p = Page(ws, tgt['targetId'], ctx['browserContextId'])
        p.name = name
        asyncio.ensure_future(p.pump())
        await p.call('Runtime.enable')
        await p.call('Page.enable')
        self.pages.append(p)
        return p

    async def again(self, old, name):
        """Another tab in the same context as old: the same device, its
        storage kept (a phone opening the page anew)."""
        tgt = await self.b.call('Target.createTarget', {'url': 'about:blank', 'browserContextId': old.ctx, 'newWindow': True})
        ws = await websockets.connect(f"ws://127.0.0.1:{CDP}/devtools/page/{tgt['targetId']}", **WIRE)
        p = Page(ws, tgt['targetId'], old.ctx)
        p.name = name
        asyncio.ensure_future(p.pump())
        await p.call('Runtime.enable')
        await p.call('Page.enable')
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
                m = await asyncio.wait_for(p.js("typeof CY === 'object' && CY.test && CY.test.missed.length ? CY.test.missed : null"), 5)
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


def relay_named(relay):
    """Before a page's scripts: where its relay is. None for none, whatever
    address the site's own scripts name: the phones then come in over the
    Wi-Fi, as they do on a site with no relay. False: the page is told
    nothing, and goes by its own scripts."""
    return THEMED + ('' if relay is False else f"window.__kvotRelay = {json.dumps(relay or '')};\n")


# CY_THEME=light or dark: every page in that theme, whatever this computer's own is (for looking at screenshots).
THEME = os.environ.get('CY_THEME', '')
THEMED = f"try {{ localStorage.setItem('kvot-theme', {json.dumps(THEME)}); }} catch (e) {{}}\n" if THEME in ('light', 'dark') else ''


async def big_screen(br, granted=False, lang='en', settings=None, no_detector=False, relay=None, w=1440, h=900, pre='', offer=True):
    tv = await br.page(w, h, 'tv')
    await tv.device(w, h, touch=False, dpr=1)
    pre = pre + relay_named(relay) + CAMERA + f"\nwindow.__camGranted = {str(granted).lower()};"
    store = {'lang': lang}
    if settings:
        store['settings'] = settings
    pre += f"\ntry {{ localStorage.setItem('cyklar.v1', {json.dumps(json.dumps(store))}); }} catch (e) {{}}"
    if no_detector:
        pre += "\ndelete window.BarcodeDetector;"
    await tv.call('Page.addScriptToEvaluateOnNewDocument', {'source': pre})
    await tv.go(URL)
    if offer:   # (a code for a phone on the Wi-Fi, which a browser without WebRTC never has)
        await tv.until("CY.inspect().offer", 10)
    if relay:
        await tv.until("CY.inspect().room", 10)
    return tv


async def camera_on(tv):
    await tv.click_on('#cy-camon')
    return await tv.until("CY.inspect().cam === 'on'", 6)


# Whether a phone can hand files to its own sheet for sending and keeping them: not, unless the test says so
# (__canShare), whatever this computer's browser can: the sheet is the system's, and would stay open. What is handed
# to it then is in __sent.
SHARING = """
window.__sent = [];
navigator.canShare = (d) => !!window.__canShare && !!d.files;
window.__shareTo = () => {
  window.__canShare = true;
  navigator.share = async (d) => { __sent.push({ title: d.title, text: d.text, url: d.url, files: (d.files || []).map((f) => [f.name, f.type, f.size]) }); };
  return 1;
};
"""


async def phone(br, name, w=390, h=664, touch=False, camera=False, again_of=None, pre='', relay=None):
    """A phone's tab before it opens any page: a device of its own, or
    again_of's (its storage kept). With camera, it has the stand-in for one."""
    ph = await (br.again(again_of, name) if again_of else br.page(w, h, name))
    await ph.device(w, h, touch=touch, dpr=3)
    await ph.call('Page.addScriptToEvaluateOnNewDocument', {'source': relay_named(relay) + SHARING + (CAMERA if camera else '') + pre})
    return ph


async def end_game(tv):
    """The game ended at the big screen: its button, and yes to the page's question."""
    await tv.click_on('#cy-end')
    await tv.until("document.getElementById('cy-ask').open", 3)
    await tv.click_on('#cy-ask-yes')


async def named(ph, name, touch=False):
    """The player says who they are, and is in the waiting room."""
    await ph.until("CY.inspect().screen === 'profile' || CY.inspect().screen === 'wait'", 6)
    if await ph.js("CY.inspect().screen") == 'profile':
        await ph.type_into('#cy-ph-nameinput', name)
        await (ph.tap_on if touch else ph.click_on)('#cy-ph-ready')
    return await ph.until("CY.inspect().screen === 'wait'", 5)


# A phone that got no contact: what each side knows of the handshake, for
# whoever reads the failure. The game's side (where the page runs one): its
# camera, whether it read this phone's code, and each offer still waiting
# with the addresses it carried (4, 6, m for a made-up .local name) and how
# far its connection came; the phone's: the same for its own connection.
GAME_SIDE = """(() => {
  try {
    const T = CY.test.tv(), h = T.host, now = Date.now();
    if (!h) return 'runs no game';
    return JSON.stringify({ cam: T.camState, note: T.camNote, read: T.lastRead === %s, readAgo: T.lastReadAt ? now - T.lastReadAt : null,
      links: T.links.size, offers: [...h.offers.values()].map((e) => ({ num: e.num, used: e.used, door: e.door, age: now - e.made,
        addr: e.info.cands.map((c) => c.kind).join(''), ice: e.pc.iceConnectionState, conn: e.pc.connectionState, dc: e.dc.readyState })) });
  } catch (e) { return 'unknown (' + e + ')'; }
})()"""
PHONE_SIDE = """(() => {
  try {
    const P = CY.test.ph(), g = P.guest, pc = g && g.pc;
    return JSON.stringify({ screen: P.screen, lost: P.lost, door: CY.inspect().door,
      offered: g ? g.offer.cands.map((c) => c.kind).join('') : null,
      own: pc && pc.localDescription ? (pc.localDescription.sdp.match(/^a=candidate:/gm) || []).length : null,
      ice: pc ? pc.iceConnectionState : null, conn: pc ? pc.connectionState : null, dc: g && g.dc ? g.dc.readyState : null });
  } catch (e) { return 'unknown (' + e + ')'; }
})()"""


async def no_contact(name, ph, answer, game=None, door=None):
    """The error for a phone that did not get in, with both sides' account."""
    said = [f'{name}: no contact', 'the phone: ' + str(await ph.js(PHONE_SIDE))]
    if door is not None:
        said.append('the phone that showed the code: ' + str(await door.js(PHONE_SIDE)))
    for page in (game, door):
        if page is not None:
            side = await page.js(GAME_SIDE % json.dumps(answer))
            if side != 'runs no game':
                said.append('the game: ' + str(side))
    return RuntimeError('; '.join(said))


async def door_open(ph, selector='#cy-ph-door', touch=False):
    """Let a player in, on a phone that is in: its code, once it has one."""
    await (ph.tap_on if touch else ph.click_on)(selector)
    ok = await ph.until("CY.inspect().door.open && CY.inspect().door.url", 8)
    return (await ph.js("CY.inspect().door.url")) if ok else ''


async def door_close(ph):
    await ph.click_on('#cy-door [data-close]')
    return await ph.until("!CY.inspect().door.open", 3)


async def join_at_door(br, door_ph, name, camera=False, touch=False, again_of=None, ready=True, w=390, h=664):
    """A phone joins through the code on a phone that is in, whose door is
    open: it opens the address in that code, and shows its own code to that
    phone's camera."""
    url = await door_ph.js("CY.inspect().door.url")
    ph = await phone(br, name, w=w, h=h, touch=touch, camera=camera, again_of=again_of)
    await ph.go(URL + '#j=' + url.split('#j=')[1])
    if not await ph.until("CY.inspect().answer", 15):
        raise RuntimeError(f'{name}: no code to show')
    answer = await ph.js('CY.inspect().answer')
    await door_ph.js(f"__cam.show({json.dumps(answer)})")
    ok = await ph.until("CY.inspect().connected && CY.inspect().v", 20)
    if not ok:
        raise await no_contact(name, ph, answer, door=door_ph)
    await door_ph.js("__cam.show(null)")
    # the next phone needs the next code
    await door_ph.until(f"CY.inspect().door.url && CY.inspect().door.url !== {json.dumps(url)}", 10)
    if ready:
        await named(ph, name, touch)
    return ph


async def join(br, tv, name, colour=None, touch=False, w=390, h=664, face=None, ready=True, again_of=None, refused=False, camera=False):
    """A phone joins: opens the big screen's address, shows its code to the
    big screen's camera, and (ready) gives its name."""
    offer = await tv.js("CY.inspect().offer")
    ph = await phone(br, name, w=w, h=h, touch=touch, camera=camera, again_of=again_of)
    await ph.go(URL + '#j=' + offer)
    if not await ph.until("CY.inspect().answer", 15):
        raise RuntimeError(f'{name}: no code to show')
    answer = await ph.js("CY.inspect().answer")
    await tv.js(f"__cam.show({json.dumps(answer)})")
    if refused:
        ok = await ph.until("CY.inspect().lost", 20)
    else:
        ok = await ph.until("CY.inspect().connected && CY.inspect().v", 20)
    if not ok:
        raise await no_contact(name, ph, answer, game=tv)
    await tv.js("__cam.show(null)")
    # the next phone needs the next code
    await tv.until(f"CY.inspect().offer !== {json.dumps(offer)}", 10)
    if ready and not refused:
        await ph.until("CY.inspect().screen === 'profile' || CY.inspect().screen === 'wait'", 5)
        if await ph.js("CY.inspect().screen") == 'profile':
            await ph.type_into('#cy-ph-nameinput', name)
            if colour is not None:
                await ph.click_on(f'#cy-ph-colours button:nth-of-type({colour + 1})')
            if face:
                for line in face:
                    await ph.stroke('#cy-ph-face', line, touch=touch)
            await (ph.tap_on if touch else ph.click_on)('#cy-ph-ready')
        await ph.until("CY.inspect().screen === 'wait'", 5)
    return ph


async def table(br, names, **kw):
    tv = await big_screen(br, **kw)
    await camera_on(tv)
    phones = []
    for k, n in enumerate(names):
        phones.append(await join(br, tv, n, touch=(k % 2 == 1)))
    await tv.until(f"CY.inspect().players.filter(p => p.name).length === {len(names)}", 5)
    return tv, phones


def by_id(tv_state, phones):
    """The phone of each player id."""
    return {p['id']: ph for p in tv_state['players'] for ph in phones if ph.name == p['name']}


async def at_rest(p, expr):
    """What an expression gives once it gives the same three times running, a tenth of a second between."""
    was, same = None, 0
    while same < 2:
        now = await p.js(expr)
        same = same + 1 if now == was else 0
        was = now
        await asyncio.sleep(0.1)
    return was


# How long an expression is true in a page, by the page's own clock: __lasted is that in seconds, once it is no longer.
LASTS = """(() => { let from = 0; window.__lasted = null;
  const at = setInterval(() => { const on = !!(%s); if (on && !from) from = performance.now(); if (!on && from) { __lasted = (performance.now() - from) / 1000; clearInterval(at); } }, 20); return 1; })()"""


async def everyone_sees(phones, expr, timeout=6):
    r = await asyncio.gather(*[ph.until(expr, timeout) for ph in phones])
    return all(r)


async def hold_card(ph, touch):
    """Hold the card, read it, let go, and say it was seen."""
    x, y = await ph.press('#cy-ph-card', touch)
    shown = await ph.js("document.getElementById('cy-ph-card').classList.contains('cy-shown')")
    text = await ph.js("document.getElementById('cy-ph-cardface').innerText")
    seen_ok = await ph.js("!document.getElementById('cy-ph-seen').disabled")
    await ph.release(x, y, touch)
    hidden_again = await ph.js("!document.getElementById('cy-ph-card').classList.contains('cy-shown')")
    await (ph.tap_on if touch else ph.click_on)('#cy-ph-seen')
    return shown, text, seen_ok, hidden_again


def zigzag(y0, n=6, x0=0.15, x1=0.85, dy=0.05, steps=6):
    """A zigzag line across the board, its points close together as a finger's."""
    pts = []
    for k in range(n):
        a, b = (x0, x1) if k % 2 == 0 else (x1, x0)
        for s in range(steps + 1):
            pts.append((a + (b - a) * s / steps, y0 + dy * (k + s / steps)))
    return pts


# ── The waiting room ─────────────────────────────────────────────────────────

async def lobby():
    br = Browser()
    await br.start()
    try:
        tv = await big_screen(br)
        s = await tv.state()
        check('the big screen starts in the waiting room, with an offer for a phone', (s['phase'], len(s['offer']) > 40), ('lobby', True))
        check('... the code on a test server points to the site (a phone can not reach 127.0.0.1)',
              s['joinUrl'].startswith('https://kvotab.se/cyklar.html#j=' + s['offer']), True)
        read = await tv.js("""(async () => {
          const svg = document.querySelector('#cy-qr svg');
          const img = new Image();
          img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg.outerHTML);
          await img.decode();
          const c = document.createElement('canvas'); c.width = c.height = 600;
          const x = c.getContext('2d'); x.imageSmoothingEnabled = false; x.drawImage(img, 0, 0, 600, 600);
          const r = await new BarcodeDetector({ formats: ['qr_code'] }).detect(c);
          return r.map(q => q.rawValue);
        })()""")
        check('... the code on the screen reads back as the address', read, [s['joinUrl']])
        # The same codes as test-net.js reads with jsQR: each version 1 to 40 at
        # each level, the text just too long for the version before.
        every = await tv.js("""(async () => {
          let seed = 7;
          const rnd = () => (seed = (Math.imul(seed, 1103515245) + 12345) >>> 0) / 4294967296;
          const alpha = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789-_';
          const bytes = (t) => new TextEncoder().encode(t).length;
          const detector = new BarcodeDetector({ formats: ['qr_code'] });
          const c = document.createElement('canvas');
          const unread = [];
          let n = 0;
          for (const level of ['L', 'M', 'Q', 'H']) {
            const row = CY_QR.LEVELS[level][1];
            const cap = (v) => Math.floor((CY_QR.dataCodewords(v, row) * 8 - 4 - (v <= 9 ? 8 : 16)) / 8);
            for (let v = 1; v <= 40; v++) {
              const len = v === 1 ? 5 : cap(v - 1) + 1;
              let t = 'åÖ';
              while (bytes(t) < len) t += alpha[Math.floor(rnd() * 64)];
              const qr = CY_QR.encode(t, { level });
              c.width = c.height = (qr.size + 8) * 3;
              CY_QR.draw(c.getContext('2d'), qr, { scale: 3, border: 4 });
              const r = await detector.detect(c);
              n++;
              if (qr.version !== v || r.length !== 1 || r[0].rawValue !== t) unread.push(level + v);
            }
          }
          return [n, unread];
        })()""")
        check("... and so does every code the encoder makes, each version 1 to 40 at each level, in Chrome's own reader", every, [160, []])
        check('... the camera is off until asked for (it was not allowed before)', (s['cam'], await tv.js("__cam.calls")), ('off', 0))
        check('... Start can not be pressed with no one in', await tv.js("document.getElementById('cy-start').disabled"), True)
        await tv.shot('l0-empty')

        check('the camera goes on at the button', await camera_on(tv), True)
        check('... a camera facing the room, the user', await tv.js("__cam.constraints.video.facingMode"), 'user')
        ada = await join(br, tv, 'Ada', colour=4, face=[[(0.3, 0.3), (0.35, 0.32), (0.4, 0.3)], [(0.6, 0.3), (0.65, 0.32), (0.7, 0.3)],
                                                   [(0.3, 0.65), (0.5, 0.75), (0.7, 0.65)]])
        check('a phone that is in shows its own screens, not the code',
              (await ada.js("CY.inspect().screen"), await ada.js("document.getElementById('cy-ph-qr').offsetParent === null")), ('wait', True))
        s = await tv.state()
        check('... Ada is in, with the colour she chose and her face', (len(s['players']), s['players'][0]['name'], s['players'][0]['color'],
                                                                      await tv.js("CY.test.tv().avatars[CY.inspect().players[0].id].length")),
              (1, 'Ada', '#8e4ec6', 3))
        check('... the big screen says so', await tv.js("document.getElementById('cy-camnote').textContent"), 'Ada is in!')
        bo = await join(br, tv, 'Bo', touch=True)
        check('the code changes once a phone has used it, the old one goes', await tv.js("CY.inspect().offers") >= 1, True)
        await tv.until("CY.inspect().players.length === 2 && CY.inspect().players[1].name === 'Bo'", 4)
        s = await tv.state()
        check('... Bo is in, with the first colour no one has', s['players'][1]['color'], '#e5484d')
        check('... two are too few to start', (await tv.js("document.getElementById('cy-start').disabled"),
                                               await tv.js("document.getElementById('cy-note').textContent")), (True, 'At least 3 players are needed.'))
        check('... the first in starts the game from the phone; the others wait', (await ada.js("CY.inspect().v.vip"), await bo.js("CY.inspect().v.vip"),
                                                                                    await ada.js("!document.getElementById('cy-ph-start').hidden"),
                                                                                    await bo.js("document.getElementById('cy-ph-start').hidden")),
              (True, False, True, True))
        # a colour someone has can not be taken
        await bo.tap_on('#cy-ph-edit')
        await bo.until("CY.inspect().screen === 'profile'", 3)
        taken = await bo.js("[...document.querySelectorAll('#cy-ph-colours button')].filter(b => b.disabled).map(b => b.getAttribute('aria-label'))")
        check("Bo, changing his colour: Ada's can not be chosen", taken, ['Purple'])
        await bo.tap_on('#cy-ph-colours button:nth-of-type(7)')
        await bo.tap_on('#cy-ph-ready')
        await tv.until("CY.inspect().players[1].color === '#0c9a8a'", 3)
        check('... his new colour on the big screen, and on the others\' phones', (await tv.js("CY.inspect().players[1].color"),
                                                                                    await ada.until("CY.inspect().v.players[1].color === '#0c9a8a'", 3)),
              ('#0c9a8a', True))
        check("... Ada's face reached Bo's phone", await bo.js("(CY.test.ph().avatars[CY.inspect().v.players[0].id] || []).length"), 3)
        await bo.shot('l1-phone-wait')

        # the settings, from the big screen
        await tv.click_on('#cy-setbtn2')
        await tv.until("document.getElementById('cy-settings').open", 3)
        await tv.click_on('#cy-set-rounds label:nth-of-type(1)')   # 3
        await tv.click_on('#cy-set-turns label:nth-of-type(1)')    # 1
        await tv.click_on('#cy-set-ink label:nth-of-type(1)')      # a little
        await tv.click_on('#cy-set-timer label:nth-of-type(1)')    # 20 s
        await tv.shot('l2-settings')
        await tv.click_on('#cy-settings .cy-dialog-foot button')
        await tv.until("!document.getElementById('cy-settings').open", 3)
        check('the settings: three rounds, one turn each, a little ink, 20 s', await tv.js("document.getElementById('cy-setsum').textContent"),
              '3 rounds · 1 turn each · a little ink · 20 s a turn')
        check('... kept for the next visit', await tv.js("JSON.parse(localStorage.getItem('cyklar.v1')).settings.rounds"), 3)

        cecilia = await join(br, tv, 'Cecilia')
        dan = await join(br, tv, 'Dan')
        await tv.until("CY.inspect().players.length === 4", 4)
        check('four in: Start can be pressed', await tv.js("document.getElementById('cy-start').disabled"), False)
        await tv.shot('l3-four')
        # the big screen takes one out
        await tv.click_on('#cy-plist li:nth-of-type(4) .cy-pl-x')
        check('Dan taken out by the big screen: three left', await tv.until("CY.inspect().players.length === 3", 3), True)
        check("... Dan's phone is told", await dan.until("CY.inspect().screen === 'lost' || CY.inspect().lost", 5), True)
        check('... and the others see three', await ada.until("CY.inspect().v.players.length === 3", 3), True)
        await br.close(dan)

        await ada.click_on('#cy-ph-start')
        check('Ada starts the game from her phone', await tv.until("CY.inspect().phase === 'reveal'", 4), True)
        check('... the camera goes off with the start, and the code with the waiting room',
              (await tv.js("CY.inspect().cam"), await tv.js("document.getElementById('cy-video').srcObject"),
               await tv.js("document.getElementById('cy-qr').offsetParent")), ('off', None, None))
        for p in [tv, ada, bo, cecilia]:
            check(f'the waiting room: no errors ({p.name})', p.errors, [])
    finally:
        await br.end()


# ── A match ──────────────────────────────────────────────────────────────────

# On the big screen, by its own clock: when each step of the first round was first seen there (draw0, draw1, draw2, vote),
# and when a line had ended with no ink left (out), with the ink there was then.
WHEN = """(() => {
  window.__at = {};
  setInterval(() => {
    const m = CY.test.tv().m, c = m.cur;
    if (!c || m.round !== 1) return;
    const step = m.phase === 'draw' ? 'draw' + c.turn : m.phase;
    if (!(step in __at)) __at[step] = performance.now();
    if (!__at.out && m.phase === 'draw' && c.turn === 1 && c.strokes.length && !c.drawing && c.ink <= 0) { __at.out = performance.now(); window.__ink = c.ink; }
  }, 20);
  return 1;
})()"""


async def match():
    br = Browser()
    await br.start()
    try:
        tv, phones = await table(br, ['Ada', 'Bo', 'Cecilia'],
                                 settings={'rounds': 3, 'turns': 1, 'ink': 'little', 'timer': 20, 'cats': None, 'custom': ''})
        ada, bo, cecilia = phones
        touch = {ada.name: False, bo.name: True, cecilia.name: False}
        await tv.js(WHEN)
        await ada.click_on('#cy-ph-start')
        check('the match starts', await tv.until("CY.inspect().phase === 'reveal' && CY.inspect().round === 1", 4), True)
        s = await tv.state()
        ph_of = by_id(s, phones)
        for rnd in (1, 2, 3):
            await tv.until(f"CY.inspect().phase === 'reveal' && CY.inspect().round === {rnd}", 6)
            s = await tv.state()
            cur = s['cur']
            word, cyclist = cur['word'], cur['cyclist']
            cy_ph = ph_of[cyclist]
            artists = [ph for pid, ph in ph_of.items() if pid != cyclist]
            check(f'round {rnd}: every phone shows the card, face down', await everyone_sees(phones, "CY.inspect().screen === 'reveal'"), True)
            check(f'... the big screen shows neither the word nor the cyclist',
                  word.lower() in (await tv.js("document.getElementById('cy-tv').innerText")).lower(), False)
            check(f'... every player in the order of drawing once', sorted(cur['order']) == sorted(p['id'] for p in s['players']), True)
            if rnd == 1:
                await cy_ph.shot('m1-card-back')
            for ph in phones:
                shown, text, seen_ok, hidden_again = await hold_card(ph, touch[ph.name])
                if ph is cy_ph:
                    check(f'... {ph.name}, the cyclist: the card says so, and no word', ('out cycling' in text, word in text), (True, False))
                else:
                    check(f'... {ph.name}: the card shows the word while held', (shown, word in text, seen_ok, hidden_again), (True, True, True, True))
            check(f'... all seen: the drawing starts', await tv.until("CY.inspect().phase === 'draw'", 4), True)
            # the turns
            for turn in range(3):
                await tv.until(f"CY.inspect().phase === 'draw' && CY.inspect().cur.turn === {turn}", 4)
                s = await tv.state()
                who = s['cur']['who']
                ph = ph_of[who]
                others = [p for p in phones if p is not ph]
                check(f'... turn {turn + 1}: {ph.name} draws, with the tools; the others watch',
                      (await ph.until("CY.inspect().screen === 'board' && !document.getElementById('cy-ph-tools').hidden", 3),
                       all([await o.until("CY.inspect().screen === 'board' && document.getElementById('cy-ph-tools').hidden", 3) for o in others])),
                      (True, True))
                before = s['cur']['strokes']
                t = touch[ph.name]
                if rnd == 1 and turn == 0:
                    clock_tv = await tv.js("(document.querySelector('#cy-turn .cy-clock') || {}).textContent || ''")
                    clock_ph = await ph.js("document.getElementById('cy-ph-time').textContent")
                    check('... the first turn has its clock, on the big screen and the phone',
                          (clock_tv in ('20 s', '19 s', '18 s'), clock_ph in ('20 s', '19 s', '18 s')), (True, True))
                    await ph.stroke('#cy-ph-board', [(0.2, 0.2), (0.3, 0.25), (0.4, 0.3), (0.5, 0.35)], touch=t)
                    await tv.until(f"CY.inspect().cur.strokes === {before + 1}", 3)
                    n_tv = await tv.js("CY.test.tv().m.cur.strokes.at(-1).pts.length")
                    n_ph = await ph.js("CY.inspect().pic.at(-1).n * 2")
                    check('... the line reaches the big screen point for point', n_tv, n_ph)
                    seen_by = [await o.until(f"CY.inspect().pic.length === {before + 1} && CY.inspect().pic.at(-1).n * 2 === {n_tv}", 3) for o in others]
                    check("... and the other phones' boards", seen_by, [True, True])
                    ink_tv = await tv.js("CY.inspect().cur.ink")
                    ink_ph = await ph.js("CY.inspect().ink")
                    check('... the ink left, the same on the phone and the big screen', abs(ink_tv - ink_ph) < 1.5, True)
                    await ph.stroke('#cy-ph-board', [(0.6, 0.6), (0.62, 0.7)], touch=t)
                    await tv.until(f"CY.inspect().cur.strokes === {before + 2}", 3)
                    await (ph.tap_on if t else ph.click_on)('#cy-ph-undo')
                    check('... undo takes the last line back, on the big screen and the phones',
                          (await tv.until(f"CY.inspect().cur.strokes === {before + 1}", 3),
                           all([await o.until(f"CY.inspect().pic.length === {before + 1}", 3) for o in others])), (True, True))
                    check('... and its ink', await tv.until(f"Math.abs(CY.inspect().cur.ink - {ink_tv}) < 1", 3), True)
                    await ph.shot('m2-phone-drawing')
                    await tv.shot('m2-tv-drawing')
                    await (ph.tap_on if t else ph.click_on)('#cy-ph-done')
                elif rnd == 1 and turn == 1:
                    # a long line: the ink runs out, and the turn ends by itself
                    await ph.stroke('#cy-ph-board', zigzag(0.2, n=5), touch=t)
                    check('... a long line runs the ink out', await tv.until("__at.out && __ink === 0", 4), True)
                    check('... the phone says so', await ph.until("/ink/i.test(document.getElementById('cy-ph-turn').textContent)", 1), True)
                    ok = await tv.until("CY.inspect().cur.turn === 2 && !!__at.draw2", 4)
                    took = await tv.js("(__at.draw2 - __at.out) / 1000")
                    check('... and the turn ends a moment after the finger is lifted', (ok, 0.7 < took < 3.2 or took), (True, True))
                elif rnd == 1 and turn == 2:
                    # the time runs out: the big screen moves on
                    await ph.stroke('#cy-ph-board', [(0.7, 0.2), (0.8, 0.3)], touch=t)
                    check('... a turn not ended ends when its time is up (20 s)', await tv.until("CY.inspect().phase === 'vote' && !!__at.vote", 25), True)
                    took = await tv.js("(__at.vote - __at.draw2) / 1000")
                    check('... no sooner', took > 19 or took, True)
                else:
                    await ph.stroke('#cy-ph-board', [(0.3 + 0.1 * turn, 0.5), (0.35 + 0.1 * turn, 0.6), (0.4 + 0.1 * turn, 0.5)], touch=t)
                    await (ph.tap_on if t else ph.click_on)('#cy-ph-done')
            check(f'round {rnd}: the votes', await tv.until("CY.inspect().phase === 'vote'", 6), True)
            check('... every phone asks for one', await everyone_sees(phones, "CY.inspect().screen === 'vote'"), True)
            ids = [p['id'] for p in s['players']]
            name_of = {p['id']: p['name'] for p in s['players']}

            async def vote(ph, target):
                t = touch[ph.name]
                idx = await ph.js(f"CY.inspect().v.canVote.indexOf({json.dumps(target)})")
                await (ph.tap_on if t else ph.click_on)(f'#cy-ph-votes .cy-votebtn:nth-of-type({idx + 1})')
                await ph.until("!!document.getElementById('cy-ph-voteok')", 2)
                await (ph.tap_on if t else ph.click_on)('#cy-ph-voteok')
                await ph.until("CY.inspect().v.myVote", 3)

            if rnd == 1:
                # each votes for the next: a tie of all three, twice
                for k, pid in enumerate(ids):
                    await vote(ph_of[pid], ids[(k + 1) % 3])
                check('... a three-way tie: a second ballot between the tied', await tv.until("CY.inspect().cur.ballot === 2", 3), True)
                check('... the phones ask again', await everyone_sees(phones, "CY.inspect().v.ballot === 2 && !CY.inspect().v.myVote && CY.inspect().screen === 'vote'"), True)
                await tv.shot('m3-tie')
                for k, pid in enumerate(ids):
                    await vote(ph_of[pid], ids[(k + 1) % 3])
                check('... tied again: no one is caught, and the cyclist guesses', await tv.until("CY.inspect().phase === 'guess'", 3), True)
                check('... no one accused', await tv.js("CY.inspect().cur.accused"), None)
            else:
                for pid, ph in ph_of.items():
                    target = cyclist if pid != cyclist else [i for i in ids if i != cyclist][0]
                    await vote(ph, target)
                check(f'... the artists all vote for the cyclist: caught', await tv.until("CY.inspect().phase === 'guess' && CY.inspect().cur.caught", 3), True)
            # the guess
            check('... the cyclist gets the guess; the others wait', (await cy_ph.until("CY.inspect().screen === 'guess' && !document.getElementById('cy-ph-guessform').hidden", 3),
                                                                       all([await a.until("CY.inspect().screen === 'guess' && document.getElementById('cy-ph-guessform').hidden", 3) for a in artists])),
                  (True, True))
            t = touch[cy_ph.name]
            if rnd == 1:
                await cy_ph.type_into('#cy-ph-guessinput', '  ' + word.upper() + ' ')
                await (cy_ph.tap_on if t else cy_ph.click_on)('#cy-ph-guessgo')
                check('round 1: the word guessed (in capitals, with spaces): right, no judging', await tv.until("CY.inspect().phase === 'result'", 3), True)
                s = await tv.state()
                pts = s['cur']['points']
                check('... the cyclist got away (+2) and guessed right (+1); the artists voted for each other',
                      {name_of[k]: v for k, v in pts.items()}, {name_of[k]: (3 if k == cyclist else (1 if s['cur']['votes'].get(k) == cyclist else 0)) for k in ids})
            elif rnd == 2:
                await cy_ph.type_into('#cy-ph-guessinput', 'zz' + word[:3] + 'qq')
                await (cy_ph.tap_on if t else cy_ph.click_on)('#cy-ph-guessgo')
                check('round 2: a guess not the word: the artists judge it', await tv.until("CY.inspect().phase === 'judge'", 3), True)
                check('... the artists are asked, the cyclist waits', (all([await a.until("CY.inspect().screen === 'judge'", 3) for a in artists]),
                                                                         await cy_ph.until("CY.inspect().screen === 'guess'", 3)), (True, True))
                await artists[0].shot('m4-judge')
                await tv.shot('m4-tv-judge')
                await (artists[0].tap_on if touch[artists[0].name] else artists[0].click_on)('#cy-ph-yes')
                await (artists[1].tap_on if touch[artists[1].name] else artists[1].click_on)('#cy-ph-no')
                check('... one yes and one no: it does not count', await tv.until("CY.inspect().phase === 'result' && CY.inspect().cur.right === false", 3), True)
                s = await tv.state()
                pts = s['cur']['points']
                check('... caught and wrong: each artist +1 for the vote and +1 more; the cyclist nothing',
                      {name_of[k]: v for k, v in pts.items()}, {name_of[k]: (0 if k == cyclist else 2) for k in ids})
            else:
                await (cy_ph.tap_on if t else cy_ph.click_on)('#cy-ph-noidea')
                check('round 3: no guess at all: wrong', await tv.until("CY.inspect().phase === 'result' && CY.inspect().cur.right === false", 3), True)
            # the result, on every phone
            s = await tv.state()
            pts = s['cur']['points']
            for pid, ph in ph_of.items():
                want = f'+{pts[pid]} point' + ('' if pts[pid] == 1 else 's') if pts[pid] else 'No points'
                got = await ph.until(f"CY.inspect().screen === 'result' && document.getElementById('cy-ph-respoints').textContent === {json.dumps(want)}", 3)
                check(f'... {ph.name} sees "{want}"', got, True)
            note = await tv.js("document.getElementById('cy-result').innerText")
            check('... the big screen shows the word and the cyclist, beside the picture', (word in note, name_of[cyclist] in note, await tv.js("!!document.querySelector('#cy-turn > #cy-result')")), (True, True, True))
            score_tv = {p['name']: p['score'] for p in s['players']}
            score_ph = {ph.name: await ph.js("CY.inspect().v.players.find(p => p.id === CY.inspect().pid).score") for ph in phones}
            check('... the scores, the same on the big screen and the phones', score_ph, score_tv)
            await tv.shot(f'm5-result-{rnd}')
            await ada.shot(f'm5-phone-result-{rnd}')
            await ada.click_on('#cy-ph-next')
        check('after three rounds: the end of the match', await tv.until("CY.inspect().phase === 'final'", 4), True)
        s = await tv.state()
        check('... the gallery has the three pictures', s['gallery'], 3)
        st = await ada.js("CY.inspect().v.standings")
        check('... the phones have the standings, best first', [e['score'] for e in st] == sorted([e['score'] for e in st], reverse=True), True)
        check('... the same as the big screen', sorted((e['name'], e['score']) for e in st), sorted((p['name'], p['score']) for p in s['players']))
        await tv.shot('m6-final')
        await ada.shot('m6-phone-final')
        # the pictures as one PNG
        folder = tempfile.mkdtemp(prefix='cy-dl-')
        await br.b.call('Browser.setDownloadBehavior', {'behavior': 'allow', 'downloadPath': folder, 'browserContextId': tv.ctx})
        await tv.click_on('#cy-savepics')
        got = False
        for _ in range(60):
            if os.path.exists(os.path.join(folder, 'ute-och-cyklar.png')):
                got = True
                break
            await asyncio.sleep(0.1)
        check('Save the pictures: a PNG', got, True)
        if got:
            with open(os.path.join(folder, 'ute-och-cyklar.png'), 'rb') as f:
                check('... a real PNG', f.read(8), b'\x89PNG\r\n\x1a\n')
        # again, from the phone
        await ada.click_on('#cy-ph-again')
        check('Play again: the same players, the scores back at 0', (await tv.until("CY.inspect().phase === 'reveal' && CY.inspect().round === 1", 4),
                                                                     await tv.js("CY.inspect().players.map(p => p.score)")), (True, [0, 0, 0]))
        check('... the phones follow', await everyone_sees(phones, "CY.inspect().screen === 'reveal'"), True)
        # the big screen ends it: the page asks first, itself
        await tv.click_on('#cy-end')
        check('End the game asks first, in the page: a question of its own, and none of the browser\'s boxes',
              (await tv.until("document.getElementById('cy-ask').open", 3), await tv.js("document.getElementById('cy-ask-title').textContent"), await tv.js("__boxes"), await tv.js("CY.inspect().phase")),
              (True, 'End the game now?', 0, 'reveal'))
        check('... its two answers are within reach, and the one that changes nothing has the keyboard',
              (await tv.reachable('#cy-ask-no'), await tv.reachable('#cy-ask-yes'), await tv.js("document.activeElement.id"), await tv.js("document.getElementById('cy-ask-yes').textContent")),
              (True, True, 'cy-ask-no', 'End the game'))
        await tv.shot('m-ask')
        await tv.click_on('#cy-ask-no')
        check('... "Keep playing": the question goes and the game stays', (await tv.until("!document.getElementById('cy-ask').open", 3), await tv.js("CY.inspect().phase")), (True, 'reveal'))
        # in full screen, where a browser's own box left Safari's screen blank
        await tv.click_on('#cy-fsbtn')
        full = await tv.until("!!document.fullscreenElement", 4)
        await tv.click_on('#cy-end')
        check('... in full screen the question is in sight and on top', (full, await tv.until("document.getElementById('cy-ask').open", 3), await tv.reachable('#cy-ask-no'), await tv.reachable('#cy-ask-yes'), await tv.js("__boxes")),
              (True, True, True, True, 0))
        await tv.shot('m-ask-full')
        await tv.click_on('#cy-ask-yes')
        check('End the game: back to the waiting room', (await tv.until("CY.inspect().phase === 'lobby'", 3), await tv.js("document.getElementById('cy-ask').open")), (True, False))
        await tv.js("(document.fullscreenElement && document.exitFullscreen(), 1)")
        await tv.until("!document.fullscreenElement", 4)
        check('... the phones too', await everyone_sees(phones, "CY.inspect().screen === 'wait'"), True)
        for p in [tv] + phones:
            check(f'the match: no errors ({p.name})', p.errors, [])
    finally:
        await br.end()


# ── A phone lost, and let back in ────────────────────────────────────────────

async def rejoin():
    br = Browser()
    await br.start()
    try:
        tv, phones = await table(br, ['Ada', 'Bo', 'Cecilia', 'Dan'],
                                 settings={'rounds': 3, 'turns': 1, 'ink': 'some', 'timer': 0, 'cats': None, 'custom': ''})
        await phones[0].click_on('#cy-ph-start')
        await tv.until("CY.inspect().phase === 'reveal'", 4)
        for ph in phones:
            await hold_card(ph, False)
        await tv.until("CY.inspect().phase === 'draw'", 4)
        s = await tv.state()
        ph_of = by_id(s, phones)
        order = s['cur']['order']
        first, second, third = ph_of[order[0]], ph_of[order[1]], ph_of[order[2]]
        await first.stroke('#cy-ph-board', [(0.2, 0.5), (0.4, 0.55), (0.6, 0.5)])
        # the second to draw loses contact (the tab is closed) during the first turn
        await br.close(second)
        check(f'{second.name} gone: the big screen marks them away', await tv.until(
            f"!CY.inspect().players.find(p => p.id === {json.dumps(order[1])}).online", 12), True)
        check('... and offers to let a phone back in', await tv.js("[!document.getElementById('cy-letin').hidden, document.getElementById('cy-letin').textContent]"), [True, 'Let a phone back in'])
        check('... the scores say away', 'away' in await tv.js("document.getElementById('cy-score').innerText"), True)
        await first.click_on('#cy-ph-done')
        check(f'... their turn goes by: {third.name} draws next', await tv.until(f"CY.inspect().cur.who === {json.dumps(order[2])}", 4), True)
        await tv.click_on('#cy-letin')
        check('Let a phone back in: the panel, its code, the camera on', (await tv.js("!document.getElementById('cy-rejoin').hidden"),
                                                                         await tv.until("CY.inspect().cam === 'on'", 4),
                                                                         await tv.js("!!document.querySelector('#cy-qr2 svg')")), (True, True, True))
        check('... headed so, and it tells of new players too', await tv.js("[document.getElementById('cy-rejoin-title').textContent, document.getElementById('cy-rejoin-text').textContent]"),
              ['Back in the game', 'Scan the code, then hold the phone up to the camera. A new player plays from the next round.'])
        await tv.shot('r1-rejoin-panel')
        # a picture far bigger than a channel's message: 300 lines of 100 points
        await tv.js("""(() => {
          const c = CY.test.tv().m.cur;
          for (let k = 0; k < 300; k++) c.strokes.push({ id: c.who, pts: Array.from({ length: 200 }, (_, i) => (i * 7 + k * 3) % 1000), turn: c.turn });
          return 1;
        })()""")
        # the lost phone opens the page again, with the same storage
        back = await join(br, tv, second.name, ready=False, again_of=second)
        check(f'{second.name} back: the same player, online again', await tv.until(
            f"CY.inspect().players.find(p => p.id === {json.dumps(order[1])}).online", 4), True)
        check('... no new player made', await tv.js("CY.inspect().players.length"), 4)
        check('... the phone goes straight to the game (no name asked again)', await back.until("CY.inspect().screen === 'board'", 4), True)
        n = await tv.js("CY.inspect().cur.strokes")
        check('... with the picture so far, every line of it (sent in parts)', await back.until(
            f"CY.inspect().pic.length === {n} && CY.inspect().pic.slice(-300).every(s => s.n === 100)", 4), True)
        check('... the panel closes by itself, and the camera goes off', (await tv.until("document.getElementById('cy-rejoin').hidden", 3),
                                                                           await tv.until("CY.inspect().cam === 'off'", 3)), (True, True))
        phones = [p for p in phones if p is not second] + [back]
        # the player drawing now leaves: the turn goes by at once
        await br.close(third)
        check(f'{third.name}, drawing, gone: the turn goes on to the next', await tv.until(
            f"CY.inspect().cur.who === {json.dumps(order[3])}", 12), True)
        # the phone first takes in the picture, 300 lines of it: Done is there when it has
        await ph_of[order[3]].until("!document.getElementById('cy-ph-tools').hidden", 6)
        await ph_of[order[3]].click_on('#cy-ph-done')
        await tv.until("CY.inspect().phase === 'draw' && CY.inspect().cur.turn === 4 || CY.inspect().phase === 'vote'", 4)
        check('... and the round reaches the votes', await tv.until("CY.inspect().phase === 'vote'", 4), True)
        check('... the votes do not wait for the one away', await tv.js("CY.inspect().cur.votes && 1"), 1)
        for p in [tv] + [p for p in phones if p is not third]:
            check(f'lost and back: no errors ({p.name})', p.errors, [])
    finally:
        await br.end()


# ── The language ─────────────────────────────────────────────────────────────

# The texts: the keys of both languages, and those the page (data-t...) and
# its script (t('...'), also where the key is one of two) ask for by name.
TEXTS = r"""(async () => {
  const W = CY.test.words();
  const en = Object.keys(W.en), sv = Object.keys(W.sv);
  const blanks = (s) => (String(s).match(/\{\w+\}/g) || []).sort().join();
  const src = await (await fetch('./cyklar/js/cyklar.js', { cache: 'no-store' })).text();
  const asked = new Set();
  const begins = ['word_'];   // (a key made of a name and more: a word's fate, and those in the calls below)
  // the first argument of each call of t(...), or of a function that takes a key for it (say, refused, stopped):
  // the names quoted in it; orGoTo, put and under take theirs after another, and said two of them after the button
  for (const m of src.matchAll(/(?<![\w.$])(t|say|refused|stopped|orGoTo|put|under|said)\(/g)) {
    const whole = ['orGoTo', 'put', 'under', 'said'].includes(m[1]);
    let i = m.index + m[0].length, depth = 0, quote = '', arg = '';
    for (; i < src.length; i++) {
      const c = src[i];
      if (quote) { if (c === '\\') { arg += c + src[++i]; continue; } if (c === quote) quote = ''; arg += c; continue; }
      if (c === "'" || c === '"' || c === '`') { quote = c; arg += c; continue; }
      if (c === '(' || c === '[' || c === '{') depth++;
      if (c === ')' || c === ']' || c === '}') { if (!depth) break; depth--; }
      if (c === ',' && !depth && !whole) break;
      arg += c;
    }
    // (not what something is compared with: why === 'full' ? 'camFull' : ...)
    for (const k of arg.replace(/[!=]==?\s*'[^']*'/g, '').matchAll(/'([A-Za-z][A-Za-z0-9_]*)'(\s*\+)?/g)) {
      if (k[2]) begins.push(k[1]);
      else asked.add(k[1]);
    }
  }
  for (const m of src.matchAll(/(?:TAKE_WHY|DOOR_WHY|PASS_WHY|COLOUR_WORDS) = \{([^}]*)\}/g)) for (const k of m[1].matchAll(/:\s*'([A-Za-z0-9_]+)'/g)) asked.add(k[1]);
  // what a phone says when it is over for it -> its heading, and the words of the button that goes in again
  for (const m of src.matchAll(/STOPPED = \{([\s\S]*?)\n  \};/g)) for (const k of m[1].matchAll(/([A-Za-z0-9_]+)(?=:)|'([A-Za-z0-9_]+)'/g)) asked.add(k[1] || k[2]);
  for (const a of ['data-t', 'data-t-label', 'data-t-ph']) for (const e of document.querySelectorAll('[' + a + ']')) asked.add(e.getAttribute(a));
  const H = src.match(/const HELP = \{[\s\S]*?\n  \};/)[0];
  const heads = (lang) => (H.split(/\n    sv: \[/)[lang === 'sv' ? 1 : 0].match(/\n      \['/g) || []).length;
  return {
    onlyEn: en.filter((k) => !(k in W.sv)), onlySv: sv.filter((k) => !(k in W.en)),
    vars: en.filter((k) => k in W.sv && blanks(W.en[k]) !== blanks(W.sv[k])),
    empty: en.concat(sv).filter((k) => !String(W.en[k] || '').trim() || !String(W.sv[k] || '').trim()),
    missing: [...asked].filter((k) => !(k in W.en)), asked: asked.size,
    begins,
    // a name put together is one of these with something after it
    nothingBegins: begins.filter((b) => !en.some((k) => k.startsWith(b) && k !== b)),
    // (asked for by a name put together, or kept in a variable: why Start did not start)
    idle: en.filter((k) => !asked.has(k) && !begins.some((b) => k.startsWith(b)) && !['needCat', 'ownNone'].includes(k)),
    help: heads('en') > 5 && heads('en') === heads('sv'),
    // what a copy button says for a moment, where that is wider than its own words: it keeps its width meanwhile
    wide: Object.keys(W).flatMap((l) => {
      const c = document.createElement('canvas').getContext('2d');
      c.font = getComputedStyle(document.getElementById('cy-door-copy')).font;
      const width = (k) => c.measureText(W[l][k]).width;
      return ['copiedRoom', 'copyRoomHere'].filter((k) => width(k) > width('copyRoom')).map((k) => l + ': ' + W[l][k]);
    }),
    // a call of one of the browser's own boxes, in any of the game's scripts
    boxes: (await Promise.all(['cyklar.js', 'cyklar-net.js', 'cyklar-board.js', 'cyklar-game.js', 'cyklar-qr.js', 'cyklar-words.js', 'cyklar-sound.js', 'cyklar-practice.js'].map(async (f) => {
      const text = await (await fetch('./cyklar/js/' + f, { cache: 'no-store' })).text();
      return [...text.matchAll(/(?<![\w.$])(?:window\.)?(confirm|alert|prompt)\s*\(/g)].map((m) => f + ': ' + m[1]);
    }))).flat(),
  };
})()"""


async def language():
    br = Browser()
    await br.start()
    try:
        tv, phones = await table(br, ['Ada', 'Bo', 'Cecilia'])
        check('English to start with', (await tv.js("document.documentElement.lang"), await tv.js("document.getElementById('cy-start').textContent")),
              ('en', 'Start'))
        await tv.click_on('#cy-setbtn')
        await tv.until("document.getElementById('cy-settings').open", 3)
        await tv.click_on('#cy-set-lang label:nth-of-type(1)')   # Svenska
        await tv.click_on('#cy-settings .cy-dialog-foot button')
        check('Svenska: the big screen', (await tv.js("document.documentElement.lang"), await tv.js("document.getElementById('cy-start').textContent"),
                                          await tv.js("document.getElementById('cy-setsum').textContent")),
              ('sv', 'Starta', '5 rundor · 2 drag var · lagom med bläck · 45 s per drag'))
        check('... the phones follow', all([await ph.until("document.documentElement.lang === 'sv' && document.getElementById('cy-ph-edit').textContent === 'Ändra namn eller färg'", 3) for ph in phones]), True)
        check('... kept for the next visit', await tv.js("JSON.parse(localStorage.getItem('cyklar.v1')).lang"), 'sv')
        await phones[0].click_on('#cy-ph-start')
        await tv.until("CY.inspect().phase === 'reveal'", 4)
        s = await tv.state()
        check('... a Swedish word and category', await tv.js("document.getElementById('cy-status').textContent.startsWith('Runda 1 av 5 · Kategori: ')"), True)
        await tv.click_on('#cy-helpbtn')
        await tv.until("document.getElementById('cy-help').open", 3)
        heads = await tv.js("[...document.querySelectorAll('#cy-help-body h3')].map(h => h.textContent)")
        check('the help, in Swedish, in sections', (len(heads) >= 6, heads[0]), (True, 'Spelet'))
        await tv.shot('g1-help-sv')
        await tv.click_on('#cy-help .cy-dialog-head button')
        check('... and it closes', await tv.until("!document.getElementById('cy-help').open", 3), True)
        await tv.click_on('#cy-setbtn')
        await tv.until("document.getElementById('cy-settings').open", 3)
        check('during a game only the language can be changed', await tv.js(
            "[...document.querySelectorAll('#cy-settings input, #cy-settings textarea')].filter(i => !i.disabled).map(i => i.name)"), ['cy-lang', 'cy-lang'])
        await tv.click_on('#cy-set-lang label:nth-of-type(2)')   # English
        await tv.click_on('#cy-settings .cy-dialog-foot button')
        check('... back to English mid-game, phones too', (await tv.js("document.getElementById('cy-status').textContent.startsWith('Round 1 of 5 · Category: ')"),
                                                           all([await ph.until("document.documentElement.lang === 'en'", 3) for ph in phones])), (True, True))
        # every text there is
        r = await tv.js(TEXTS)
        check('every text is there in both languages, with the same blanks to fill in', (r['onlyEn'], r['onlySv'], r['vars'], r['empty']), ([], [], [], []))
        check('... and every text that the page and its script ask for by name exists, one put together too', (r['missing'], r['nothingBegins'], r['asked'] > 250), ([], [], True))
        check('... and none is left that nothing asks for', r['idle'], [])
        check('the game\'s scripts ask nothing by the browser\'s own boxes (confirm, alert, prompt), which stop the page until answered', r['boxes'], [])
        check('... the help has the same sections in both', r['help'], True)
        check('... and what a copy button says for a moment takes no more room than its own words', r['wide'], [])
        for p in [tv] + phones:
            check(f'the language: no errors ({p.name})', p.errors, [])
    finally:
        await br.end()


# ── The cameras ──────────────────────────────────────────────────────────────

# The big screen's setRemoteDescription, given an answer, resolves only when
# __answerGo() is called; from then on it is the browser's own again.
HOLD_ANSWER = """(() => {
  const P = RTCPeerConnection.prototype, srd = P.setRemoteDescription;
  let go = null;
  P.setRemoteDescription = async function (d) {
    const r = await srd.call(this, d);
    if (d && d.type === 'answer') await new Promise((resolve) => { go = resolve; });
    return r;
  };
  window.__answerGo = () => { P.setRemoteDescription = srd; if (go) go(); return !!go; };
  return true;
})()"""


async def cameras():
    br = Browser()
    await br.start()
    try:
        tv = await big_screen(br, no_detector=True, granted=True)
        check('a camera allowed before goes on by itself', await tv.until("CY.inspect().cam === 'on'", 4), True)
        ada = await join(br, tv, 'Ada')
        check('with no BarcodeDetector the phone is read by jsQR', (await tv.js("typeof jsQR"), await ada.js("CY.inspect().screen")), ('function', 'wait'))
        check('... no errors', (tv.errors, ada.errors), ([], []))
        await br.close(ada)
        await br.close(tv)

        tv = await big_screen(br)
        await tv.js("(window.__camRefuse = true, 1)")
        await tv.click_on('#cy-camon')
        await tv.until("CY.inspect().cam === 'denied'", 4)
        check('a camera not allowed: said so, and the button stays', (await tv.js("CY.inspect().cam"),
                                                                     await tv.js("document.getElementById('cy-camnote').textContent.startsWith('The camera was not allowed')"),
                                                                     await tv.js("!document.getElementById('cy-camon').hidden")), ('denied', True, True))
        await tv.js("(window.__camRefuse = false, 1)")
        await tv.click_on('#cy-camon')
        check('... allowed at the second try', await tv.until("CY.inspect().cam === 'on'", 4), True)
        # a code that is not this game's
        await tv.js("__cam.show('wQAuxxxxxxxx')")
        await asyncio.sleep(0.6)
        check('a code that is no answer is passed over', (await tv.js("CY.inspect().players.length"), tv.errors), (0, []))
        await tv.js("__cam.show('https://example.com/')")
        await asyncio.sleep(0.6)
        check('... and so is an address', (await tv.js("CY.inspect().players.length"), tv.errors), (0, []))
        # The browser connects on threads of its own: the channel can open,
        # and the phone's hello come, before the big screen's
        # setRemoteDescription resolves. Held here until the phone has sent it.
        await tv.js("__cam.show(null)")
        await tv.js(HOLD_ANSWER)
        bo = await phone(br, 'Bo')
        await bo.go(URL + '#j=' + await tv.js("CY.inspect().offer"))
        await bo.until("CY.inspect().answer", 15)
        await tv.js(f"__cam.show({json.dumps(await bo.js('CY.inspect().answer'))})")
        sent = await bo.until("CY.test.ph().link && CY.test.ph().link.sent > 0", 10)
        await asyncio.sleep(0.3)
        held = await tv.js("__answerGo()")
        check('a phone whose hello comes before the big screen has taken its answer gets in',
              (sent, held, await bo.until("CY.inspect().connected && CY.inspect().v", 10), tv.errors, bo.errors), (True, True, True, [], []))
    finally:
        await br.end()


# ── Joining without the big screen's camera ──────────────────────────────────

# What a code on the page says, read by the browser's own reader.
READ_QR = """(async (sel) => {
  const svg = document.querySelector(sel + ' svg');
  if (!svg) return null;
  const img = new Image();
  img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg.outerHTML);
  await img.decode();
  const c = document.createElement('canvas'); c.width = c.height = 600;
  const x = c.getContext('2d'); x.imageSmoothingEnabled = false; x.drawImage(img, 0, 0, 600, 600);
  const r = await new BarcodeDetector({ formats: ['qr_code'] }).detect(c);
  return r.map(q => q.rawValue);
})(%s)"""

# Something pasted on the page with nothing in focus; gives whether the page took it.
PASTE = """((text) => {
  const dt = new DataTransfer();
  dt.setData('text/plain', text);
  return !document.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }));
})(%s)"""


async def nocamera():
    br = Browser()
    await br.start()
    try:
        tv = await big_screen(br, settings={'rounds': 3, 'turns': 1, 'ink': 'some', 'timer': 0, 'cats': None, 'custom': ''})
        check('the way in with no camera is there from the start, folded', (await tv.js("document.getElementById('cy-nocam').open"),
                                                                           await tv.reachable('#cy-nocam summary')), (False, True))
        await tv.js("(window.__camNone = true, 1)")
        await tv.click_on('#cy-camon')
        check('a computer with no camera: the big screen says so, and where to look', (
            await tv.until("CY.inspect().cam === 'none'", 4), await tv.js("document.getElementById('cy-camnote').textContent")),
            (True, 'No camera found. The phones can join all the same: see “No camera?” below.'))
        check('... the way in with no camera is laid open, its field within reach', (await tv.js("document.getElementById('cy-nocam').open"),
                                                                                    await tv.reachable('#cy-paste'), await tv.reachable('#cy-pastego')), (True, True, True))
        await tv.shot('n0-no-camera')

        # the first phone: its code as a link, copied, and pasted on the big screen
        offer = await tv.js("CY.inspect().offer")
        ada = await phone(br, 'Ada', camera=True)
        await br.b.call('Browser.grantPermissions', {'permissions': ['clipboardReadWrite', 'clipboardSanitizedWrite'], 'browserContextId': ada.ctx})
        await ada.call('Emulation.setFocusEmulationEnabled', {'enabled': True})
        await ada.go(URL + '#j=' + offer)
        await ada.until("CY.inspect().answer", 15)
        s = await ada.state()
        check("a phone's code is there as a link too, to the site and with nothing but the code after the #",
              (s['link'], s['viaPhone']), ('https://kvotab.se/cyklar.html#a=' + s['answer'], False))
        check('... Copy as a link is within reach under the code', (await ada.reachable('#cy-ph-copy'), await ada.reachable('#cy-ph-qr')), (True, True))
        check('... Send… only where the browser can hand a link to another app', await ada.js(
            "document.getElementById('cy-ph-send').hidden === !navigator.share"), True)
        await ada.click_on('#cy-ph-copy')
        check('Copy as a link: the phone says where to paste it', await ada.until(
            "document.getElementById('cy-ph-connote').textContent === 'Copied. Paste it on the big screen, under “No camera?”.'", 3), True)
        check('... the link is on the clipboard', await ada.js("navigator.clipboard.readText()"), s['link'])
        await ada.shot('n1-phone-code')
        await tv.type_into('#cy-paste', s['link'])
        await tv.click_on('#cy-pastego')
        check('the link pasted on the big screen and let in: the phone is in contact', await ada.until("CY.inspect().connected && CY.inspect().v", 20), True)
        check('... the field is empty again, and the big screen says a phone is in', (
            await tv.js("document.getElementById('cy-paste').value"), await tv.js("document.getElementById('cy-camnote').textContent")),
            ('', 'A phone is in: its player is choosing a name.'))
        await named(ada, 'Ada')
        check('... Ada is in the waiting room, the first in', (await tv.js("CY.inspect().players.map(p => p.name)"), await ada.js("CY.inspect().v.vip")), (['Ada'], True))
        check('... and the big screen shows a new code', await tv.until(f"CY.inspect().offer !== {json.dumps(offer)}", 10), True)

        # the second: a browser that will not copy shows the link to be copied by hand; pasted with nothing in focus
        offer = await tv.js("CY.inspect().offer")
        bo = await phone(br, 'Bo', touch=True, pre="navigator.clipboard.writeText = () => Promise.reject(new Error('no'));"
                         "navigator.share = (d) => { window.__shared = d; return Promise.resolve(); };")
        await bo.go(URL + '#j=' + offer)
        await bo.until("CY.inspect().answer", 15)
        link = await bo.js("CY.inspect().link")
        await bo.tap_on('#cy-ph-copy')
        check('a phone that can not copy shows the link, to be copied by hand', (
            await bo.until("!document.getElementById('cy-ph-linktext').hidden", 3), await bo.js("document.getElementById('cy-ph-linktext').value"),
            await bo.js("document.getElementById('cy-ph-connote').textContent")),
            (True, link, 'Copy this link, and paste it on the big screen under “No camera?”:'))
        check('... its field is 16 px or more (iOS zooms into a smaller one)', await bo.js(
            "parseFloat(getComputedStyle(document.getElementById('cy-ph-linktext')).fontSize) >= 16"), True)
        await bo.tap_on('#cy-ph-send')
        check('Send…: the link handed to another app, with what it is for', await bo.js("[__shared.url, __shared.text]"),
              [link, 'Ute och cyklar: open this link in the browser that shows the game.'])
        check('something else pasted on the big screen is left alone', (await tv.js(PASTE % json.dumps('hello there')), await tv.js("CY.inspect().links.length")), (False, 1))
        check("a phone's link pasted on the big screen with nothing in focus is taken", await tv.js(PASTE % json.dumps(link)), True)
        check('... the phone is in', await bo.until("CY.inspect().connected && CY.inspect().v", 20), True)
        await named(bo, 'Bo', touch=True)

        # the third: the link opened in the browser that shows the game
        offer = await tv.js("CY.inspect().offer")
        cecilia = await phone(br, 'Cecilia')
        await cecilia.go(URL + '#j=' + offer)
        await cecilia.until("CY.inspect().answer", 15)
        answer = await cecilia.js("CY.inspect().answer")
        tab = await br.again(tv, 'link')
        await tab.go(URL + '#a=' + answer)
        check("a phone's link opened in the big screen's browser: handed to the game, and the tab says the phone is in", (
            await tab.until("CY.inspect().pass === 'passDone'", 20), await tab.js("CY.inspect().screen"),
            await tab.js("document.getElementById('cy-ph-passnote').textContent")), (True, 'pass', 'The phone is in. You can close this tab.'))
        check('... the phone is in contact', await cecilia.until("CY.inspect().connected && CY.inspect().v", 10), True)
        check('... the tab is a plain page: no site header, nothing of the big screen', await tab.js(
            "[getComputedStyle(document.querySelector('body > header')).display, getComputedStyle(document.getElementById('cy-tv')).display]"), ['none', 'none'])
        await tab.shot('n2-link-tab')
        await named(cecilia, 'Cecilia')
        check('three in, none of them through a camera', (await tv.js("CY.inspect().players.map(p => p.name)"), await tv.js("__cam.calls")), (['Ada', 'Bo', 'Cecilia'], 1))

        # what does not get in
        async def pasted(text):
            await tv.js("(document.getElementById('cy-camnote').textContent = '', 1)")
            await tv.type_into('#cy-paste', text)
            await tv.click_on('#cy-pastego')
            await tv.until("document.getElementById('cy-camnote').textContent", 5)
            return await tv.js("document.getElementById('cy-camnote').textContent")
        check('pasted and let in, but no link of a phone: the big screen says what goes there', await pasted('hello there'),
              'That is not a phone’s link. On the phone, press “Copy as a link” under its code.')
        check("... the big screen's own link to join by", await pasted(await tv.js("CY.inspect().joinUrl")),
              'That is the link to join by. It is the link from the phone’s own code that goes here.')
        check('... a link that was used', await pasted(link), 'That code is too old: scan the big screen’s code again.')
        other = await tv.js(f"CY_NET.pack(CY_NET.unpack({json.dumps(answer)}), 'a', [9, 9, 9, 9, 0, 1])")
        check("... a link from another game's phone", await pasted('https://kvotab.se/cyklar.html#a=' + other), 'That code belongs to another game.')
        check('... none of them let anyone in', await tv.js("CY.inspect().players.length"), 3)
        # a link opened where no game is, and a link that is none
        lone = await phone(br, 'lone')
        await lone.go(URL + '#a=' + answer)
        check('a link opened in a browser with no game: the tab says so, and shows the link to take to the one that has', (
            await lone.until("CY.inspect().pass === 'passNoGame'", 10), await lone.js("document.getElementById('cy-ph-passlink').value"),
            await lone.reachable('#cy-ph-passcopy')), (True, 'https://kvotab.se/cyklar.html#a=' + answer, True))
        await lone.go('about:blank')
        await lone.go(URL + '#a=nonsense')
        check('... a link that is none: the tab says it does not work', await lone.js("[CY.inspect().screen, document.querySelector('.cy-ph-screen[data-screen=bad] .cy-ph-h').textContent]"),
              ['bad', 'This link does not work'])
        await br.close(lone)
        await br.close(tab)

        # a player who is in lets the others in from the phone
        url = await door_open(ada)
        d = await ada.state()
        check('Let a player in, on a phone: a code of its own from the game, not the one on the big screen', (
            bool(url), url.startswith('https://kvotab.se/cyklar.html#j='), url != await tv.js("CY.inspect().joinUrl"),
            await ada.js(f"CY_NET.unpack({json.dumps(url.split('#j=')[-1])}).door")), (True, True, True, True))
        check('... the code on the phone reads as that address', await ada.js(READ_QR % json.dumps('#cy-door-qr')), [url])
        check("... the phone's camera is on, the one at its back, and the phone says where to point it", (
            await ada.until("CY.inspect().door.cam === 'on'", 5), await ada.js("__cam.constraints.video.facingMode"),
            await ada.js("document.getElementById('cy-door-note').textContent"),
            await ada.js("document.getElementById('cy-door-video').classList.contains('cy-mirror')")),
            (True, 'environment', 'Point the camera at the code on their phone.', False))
        check('... who is in is told there', await ada.js("document.getElementById('cy-door-who').textContent"), 'In the game: Ada, Bo and Cecilia')
        await ada.shot('n3-door')
        dan = await phone(br, 'Dan', touch=True, camera=True)
        await dan.go(URL + '#j=' + url.split('#j=')[1])
        await dan.until("CY.inspect().answer", 15)
        check('a phone that scanned a code on a phone is told to show its own to that phone, and has no link to copy', (
            await dan.js("CY.inspect().viaPhone"), await dan.js("document.getElementById('cy-ph-connlead').textContent"),
            await dan.js("document.getElementById('cy-ph-connote').textContent"), await dan.js("document.getElementById('cy-ph-linkrow').hidden")),
            (True, 'Show this code to the phone whose code you scanned.', 'Waiting for that phone to read it.', True))
        await ada.js(f"__cam.show({json.dumps(await dan.js('CY.inspect().answer'))})")
        check("its code shown to the first phone's camera: it is in contact with the game", await dan.until("CY.inspect().connected && CY.inspect().v", 20), True)
        await ada.js("__cam.show(null)")
        check('... the phone that let it in says so, and has a new code for the next', (
            await ada.until("CY.inspect().door.note === 'In! The code above is a new one, for the next player.'", 5),
            await ada.until(f"CY.inspect().door.url && CY.inspect().door.url !== {json.dumps(url)}", 8)), (True, True))
        await named(dan, 'Dan', touch=True)
        check('... Dan is in, and the list on the phone that let him in follows', (
            await tv.until("CY.inspect().players.length === 4 && CY.inspect().players[3].name === 'Dan'", 5),
            await ada.until("document.getElementById('cy-door-who').textContent === 'In the game: Ada, Bo, Cecilia and Dan'", 5)), (True, True))
        eva = await join_at_door(br, ada, 'Eva', camera=True)
        check('the next comes in by the new code on the same phone', await tv.until("CY.inspect().players.length === 5 && CY.inspect().players[4].name === 'Eva'", 5), True)
        # the camera on the wrong code, and on another game's
        await ada.js(f"__cam.show({json.dumps(await ada.js('CY.inspect().door.url'))})")
        check('the camera shown a code to join by: the phone says which code it should see', await ada.until(
            "CY.inspect().door.note === 'That is a code to join by. The camera should see the code that their phone shows after scanning the one above.'", 5), True)
        await ada.js(f"__cam.show({json.dumps(other)})")
        check("... shown the code of another game's phone", await ada.until("CY.inspect().door.note === 'That code belongs to another game.'", 5), True)
        await ada.js("__cam.show(null)")
        check('... no one came in by those', await tv.js("CY.inspect().players.length"), 5)
        # put away and shown again: the same code, as someone may just have scanned it
        url2 = await ada.js("CY.inspect().door.url")
        check('the code put away: the camera goes off', (await door_close(ada), await ada.js("CY.inspect().door.cam"),
                                                         await ada.js("document.getElementById('cy-door-video').srcObject === null")), (True, 'off', True))
        check('... shown again within the minute: the same code', await door_open(ada), url2)
        await door_close(ada)
        # a phone whose camera is refused, then allowed; and one with none
        await dan.js("(window.__camRefuse = true, 1)")
        await door_open(dan, touch=True)
        check('a phone whose camera is refused says so, with a button to try again', (
            await dan.until("CY.inspect().door.cam === 'denied'", 5), await dan.js("document.getElementById('cy-door-note').textContent"),
            await dan.reachable('#cy-door-camon')), (True, 'The camera was not allowed. Allow it for this page in the browser, then try again.', True))
        await dan.js("(window.__camRefuse = false, 1)")
        await dan.tap_on('#cy-door-camon')
        check('... allowed at the second try', await dan.until("CY.inspect().door.cam === 'on'", 5), True)
        await door_close(dan)
        await eva.js("(window.__camNone = true, 1)")
        await door_open(eva)
        check('a phone with no camera to use says that another can let them in', (
            await eva.until("CY.inspect().door.cam === 'none'", 5), await eva.js("document.getElementById('cy-door-note').textContent")),
            (True, 'This phone’s camera cannot be used here. Another player who is in can let them in.'))
        await door_close(eva)
        await eva.js("(window.__camNone = false, 1)")
        check('ten codes asked for by the phones: the game keeps two for each at most', await tv.js("CY.inspect().offers") <= 2 * 5 + 8, True)

        # in the game: someone away is let back in from a phone, and the code is put away when its phone's turn comes
        phones = [ada, bo, cecilia, dan, eva]
        check('no way in is asked for at the top of a phone while everyone is there', await ada.js("document.getElementById('cy-ph-doorbtn').hidden"), True)
        await ada.click_on('#cy-ph-start')
        await tv.until("CY.inspect().phase === 'reveal'", 4)
        for k, ph in enumerate(phones):
            await hold_card(ph, k in (1, 3))
        await tv.until("CY.inspect().phase === 'draw'", 4)
        s = await tv.state()
        ph_of = by_id(s, phones)
        order = s['cur']['order']
        gone = ph_of[order[4]]
        await br.close(gone)
        check(f'{gone.name} gone during the game: the big screen marks them away', await tv.until(
            f"!CY.inspect().players.find(p => p.id === {json.dumps(order[4])}).online", 12), True)
        # (a phone with a camera's stand-in lets them back in: the first of the
        # second, third and fourth to draw that has one; of three, two at most have none)
        doorman = next(ph_of[i] for i in order[1:4] if ph_of[i] in (ada, dan, eva))
        check('... every phone has the way in at its top', await everyone_sees([p for p in phones if p is not gone], "!document.getElementById('cy-ph-doorbtn').hidden"), True)
        check('... within reach of a finger, on a phone as narrow as 360 px', await doorman.reachable('#cy-ph-doorbtn'), True)
        url = await door_open(doorman, '#cy-ph-doorbtn')
        check('Let a player back in, from the top of a phone: its code', (bool(url), await doorman.js("document.getElementById('cy-door-title').textContent")),
              (True, 'Let a player back in'))
        back = await join_at_door(br, doorman, gone.name, again_of=gone, ready=False, camera=True)
        check(f'{gone.name} back through the phone: the same player, in the game at once', (
            await tv.until(f"CY.inspect().players.find(p => p.id === {json.dumps(order[4])}).online", 5), await tv.js("CY.inspect().players.length"),
            await back.until("CY.inspect().screen === 'board'", 5)), (True, 5, True))
        phones = [p for p in phones if p is not gone] + [back]
        ph_of[order[4]] = back
        check('... with everyone there the way in leaves the top of the phones, and the code stays up until put away', (
            await ph_of[order[0]].until("document.getElementById('cy-ph-doorbtn').hidden", 4), await doorman.js("CY.inspect().door.open")), (True, True))
        # the turns up to the phone that shows the code
        k = order.index(next(i for i in order if ph_of[i] is doorman))
        for i in order[:k]:
            await ph_of[i].until("!document.getElementById('cy-ph-tools').hidden", 5)
            await ph_of[i].click_on('#cy-ph-done')
            await tv.until(f"CY.inspect().cur.who !== {json.dumps(i)}", 4)
        check("the turn of the phone that shows a code: the code is put away, and the board is there to draw on", (
            await doorman.until("!CY.inspect().door.open", 4), await doorman.js("CY.inspect().door.cam"),
            await doorman.until("!document.getElementById('cy-ph-tools').hidden", 4), await doorman.reachable('#cy-ph-done')), (True, 'off', True, True))
        for p in [tv] + phones:
            check(f'no camera: no errors ({p.name})', p.errors, [])
    finally:
        await br.end()


# ── With phones only ─────────────────────────────────────────────────────────

# Whether a canvas has anything drawn on it but its paper: the colours it holds.
INKED = """((id) => {
  const c = document.getElementById(id);
  if (!c || !c.width) return 0;
  const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
  const seen = new Set();
  for (let i = 0; i < d.length; i += 4 * 7) seen.add(d[i] >> 5 << 6 | d[i + 1] >> 5 << 3 | d[i + 2] >> 5);
  return seen.size;
})(%s)"""

POCKET_SETTINGS = {'rounds': 3, 'turns': 1, 'ink': 'some', 'timer': 20, 'cats': None, 'custom': ''}


async def pocket_host(br, name='Ada', settings=None, lang='en', w=390, h=664, touch=False, relay=None):
    """A phone that opens the page plainly, as from a bookmark: with a camera's stand-in."""
    store = {'lang': lang, 'settings': settings or POCKET_SETTINGS}
    ph = await phone(br, name, w=w, h=h, touch=touch, camera=True, relay=relay,
                     pre=f"\ntry {{ if (!localStorage.getItem('cyklar.v1')) localStorage.setItem('cyklar.v1', {json.dumps(json.dumps(store))}); }} catch (e) {{}}")
    await ph.go(URL)
    return ph


async def host_sheet(ph, touch=False):
    await (ph.tap_on if touch else ph.click_on)('#cy-ph-hostbtn')
    return await ph.until("document.getElementById('cy-hostsheet').open", 3)


async def host_do(ph, button, touch=False):
    """One of the game's buttons, in the sheet behind the gear on the phone that runs it."""
    if not await host_sheet(ph, touch):
        raise RuntimeError('the sheet of the game did not open')
    await (ph.tap_on if touch else ph.click_on)(button)
    await ph.until("!document.getElementById('cy-hostsheet').open", 3)


# The game holds back one phone's 'seen' and takes it, from a message event,
# right after it has taken that of its own phone: the moment when the views it
# then sends its own phone could cross, if that phone's button was pressed
# deep in nested timers (as a loop of timers on that phone presses it).
HOLD_SEEN = """((pid) => {
  const tv = CY.test.tv();
  const theirs = tv.links.get(pid), own = tv.links.get(CY.inspect().pid);
  const take = theirs.onmessage, mine = own.onmessage;
  let held = null;
  const go = new MessageChannel();
  go.port2.onmessage = () => { theirs.onmessage = take; const m = held; held = null; if (m) take(m); };
  theirs.onmessage = (m) => { if (m.t === 'seen' && !held) held = m; else take(m); };
  own.onmessage = (m) => { mine(m); if (m.t === 'seen') { own.onmessage = mine; go.port1.postMessage(0); } };
  window.__heldSeen = () => !!held;
  return own.local === true;
})(%s)"""

# The button pressed from a timer 14 deep in nested timers: Chrome holds back a
# timer set there by 4 ms, Safari's engine (from about 11 deep) by 4 to 9.
SEEN_DEEP = """new Promise((done) => {
  let k = 0;
  const step = () => { if (++k < 14) { setTimeout(step, 0); return; } document.getElementById('cy-ph-seen').click(); done(k); };
  setTimeout(step, 0);
})"""


async def pocket():
    br = Browser()
    await br.start()
    try:
        # the page opened plainly on a phone
        ada = await pocket_host(br)
        check('the page opened plainly on a phone asks what the phone is to be', (
            await ada.js("CY.inspect().role"), await ada.js("CY.inspect().screen"),
            await ada.js("[getComputedStyle(document.querySelector('body > header')).display, getComputedStyle(document.getElementById('cy-tv')).display]"),
            await ada.js("document.querySelector('.cy-ph-screen[data-screen=start] .cy-ph-lead').textContent")),
            ('choose', 'start', ['none', 'none'], 'A drawing game for 3 to 10 players, each on a phone of their own.'))
        check('... no game is run, and no camera asked for, before the choice', await ada.js("[CY.test.tv().m === null, __cam.calls]"), [True, 0])
        await fits(ada, 'start', ['#cy-ph-pocket', '#cy-ph-astv', '#cy-ph-help0'], 'start (the choice on a phone)')
        await ada.device(390, 664, touch=False)
        await ada.shot('p0-start')
        await ada.click_on('#cy-ph-help0')
        heads = await ada.js("[...document.querySelectorAll('#cy-help-body h3')].map(e => e.textContent)")
        check('How to play is there before any game, with phones only and words of one’s own in it', (
            await ada.js("document.getElementById('cy-help').open"), 'With phones only' in heads, 'Your own words' in heads), (True, True, True))
        await ada.click_on('#cy-help [data-close]')
        await ada.click_on('#cy-ph-pocket')
        check('Start a game on this phone: the phone runs a game, and is a player in it', (
            await ada.until("CY.inspect().role === 'pocket' && CY.inspect().screen === 'profile'", 5), await ada.js("location.hash"),
            await ada.js("CY.inspect().connected")), (True, '#p', True))
        check('... nothing of the big screen is shown, and no code is made to rotate', (
            await ada.js("getComputedStyle(document.getElementById('cy-tv')).display"), await ada.js("CY.inspect().tv.offer"),
            await ada.js("CY.inspect().tv.offers")), ('none', '', 0))
        await named(ada, 'Ada')
        s = await ada.state()
        check('... in the waiting room it is the one who starts, told to let the others in first', (
            s['v']['vip'], s['v']['pocket'], await ada.js("document.getElementById('cy-ph-waittext').textContent"),
            await ada.js("document.getElementById('cy-ph-start').disabled"), await ada.js("document.getElementById('cy-ph-waitnote').textContent"),
            await ada.js("document.getElementById('cy-ph-door').classList.contains('cy-go')")),
            (True, True, 'Let the others in: at least 3 players are needed.', True, '', True))
        check('... with the game’s settings and its button', (
            await ada.js("document.getElementById('cy-ph-setsum').textContent"), await ada.reachable('#cy-ph-setbtn'), await ada.reachable('#cy-ph-hostbtn')),
            ('3 rounds · 1 turn each · some ink · 20 s a turn', True, True))
        await ada.shot('p1-host-alone')

        # the others come in through the code on the phone
        url = await door_open(ada)
        check('Let a player in: a code from the game on this phone, and its camera', (
            url.startswith('https://kvotab.se/cyklar.html#j='), await ada.until("CY.inspect().door.cam === 'on'", 5),
            await ada.js(READ_QR % json.dumps('#cy-door-qr'))), (True, True, [url]))
        bo = await join_at_door(br, ada, 'Bo', camera=True, touch=True)
        cecilia = await join_at_door(br, ada, 'Cecilia')
        check('two come in by the codes on the first phone', await ada.until(
            "CY.inspect().tv.players.map(p => p.name).join() === 'Ada,Bo,Cecilia'", 5), True)
        await door_close(ada)
        # ... and through the phone of one who came in that way
        await door_open(bo, touch=True)
        dan = await join_at_door(br, bo, 'Dan', touch=True)
        await door_close(bo)
        check('a fourth by the code on the phone of one who came in so', await ada.until(
            "CY.inspect().tv.players.map(p => p.name).join() === 'Ada,Bo,Cecilia,Dan'", 5), True)
        phones = [ada, bo, cecilia, dan]
        touch = {'Ada': False, 'Bo': True, 'Cecilia': False, 'Dan': True}
        check('with three in, the first can start; the others wait, and have the button of every player, but neither Start nor the settings', (
            await ada.until("!document.getElementById('cy-ph-start').disabled", 3), await ada.js("document.getElementById('cy-ph-waittext').textContent"),
            await bo.js("[document.getElementById('cy-ph-start').hidden, document.getElementById('cy-ph-hostbtn').hidden, document.getElementById('cy-ph-setline').hidden]"),
            await bo.js("document.getElementById('cy-ph-waittext').textContent")),
            (True, 'Start the game when everyone is in.', [True, False, True], 'Waiting for the game to start.'))
        check('... every phone knows there is no big screen', [await p.js("CY.inspect().v.pocket") for p in phones], [True] * 4)

        # the game's own buttons, on the phone that runs it
        await host_sheet(bo, touch=True)
        check('... behind theirs: the way in for others, the rules and the way out', await bo.js(HOST_BUTTONS), ['Let a player in', 'How to play', 'Leave the game'])
        await bo.tap_on('#cy-hostsheet [data-close]')
        check('the button at the top of the phone that runs the game: the game’s sheet', await host_sheet(ada), True)
        check('... in the waiting room: the others to take out, the way in, the settings, the help, the end of the game', (
            await ada.js("document.getElementById('cy-host-status').textContent"),
            await ada.js("[...document.querySelectorAll('.cy-host-players li span:not(.cy-dot)')].map(e => e.textContent).filter(Boolean)"),
            await ada.js("[...document.querySelectorAll('#cy-host-body > button')].map(e => e.textContent)"),
            await ada.js("document.querySelector('.cy-host-keep').textContent")),
            ('The waiting room', ['Bo', 'Cecilia', 'Dan'], ['Let a player in', 'Settings', 'How to play', 'End the game'],
             'This phone runs the game: keep it awake and on this page until the game is over.'))
        await ada.shot('p2-host-sheet')
        await fits(ada, 'wait', ['#cy-host-settings', '#cy-host-help', '#cy-host-end', '.cy-host-players li:last-child button', '#cy-hostsheet [data-close]'], 'sheet (the game, in the waiting room)')
        await ada.device(390, 664, touch=False)
        await ada.click_on('.cy-host-players li:last-child button')
        check('a player taken out there: gone from the game, and told on their phone', (
            await ada.until("CY.inspect().tv.players.length === 3", 4),
            await dan.until("CY.inspect().screen === 'lost' && document.getElementById('cy-ph-losttext').textContent === 'You were taken out of the game.'", 4)), (True, True))
        await ada.click_on('#cy-host-settings')
        check('Settings, from the sheet: the sheet gives way to them', (
            await ada.until("document.getElementById('cy-settings').open", 3), await ada.js("document.getElementById('cy-hostsheet').open")), (True, False))
        await ada.click_on('#cy-set-ink label:nth-of-type(3)')
        await ada.click_on('#cy-settings .cy-dialog-foot [data-close]')
        check('... a setting changed there shows in the waiting room at once', await ada.until(
            "document.getElementById('cy-ph-setsum').textContent === '3 rounds · 1 turn each · lots of ink · 20 s a turn'", 3), True)
        await ada.click_on('#cy-ph-setbtn')
        check('Change, in the waiting room: the settings again', await ada.until("document.getElementById('cy-settings').open", 3), True)
        await fits(ada, 'wait', ['#cy-set-rounds label:nth-of-type(1)', '#cy-set-source label:nth-of-type(2)', '#cy-settings .cy-dialog-foot [data-close]'], 'settings (on the phone that runs the game)')
        await ada.device(390, 664, touch=False)
        await ada.click_on('#cy-set-ink label:nth-of-type(2)')
        await ada.click_on('#cy-settings .cy-dialog-foot [data-close]')
        await ada.until("!document.getElementById('cy-settings').open", 3)
        phones = [ada, bo, cecilia]
        await br.close(dan)
        await fits(ada, 'wait', ['#cy-ph-door', '#cy-ph-start', '#cy-ph-setbtn', '#cy-ph-edit', '#cy-ph-close'], 'wait (on the phone that runs the game)')
        await ada.device(390, 664, touch=False)
        await ada.click_on('#cy-ph-edit')
        check('a name changed later: that screen leads back to the waiting room, and not out of the game', (await ada.until("CY.inspect().screen === 'profile'", 3), await ada.js(SHOWN + "('cy-ph-back')")), (True, False))
        await ada.click_on('#cy-ph-ready')
        await ada.until("CY.inspect().screen === 'wait'", 4)

        # a round with no big screen
        await ada.click_on('#cy-ph-start')
        check('Start: the round begins, on every phone', (
            await ada.until("CY.inspect().tv.phase === 'reveal' && CY.inspect().tv.round === 1", 4),
            await everyone_sees(phones, "CY.inspect().screen === 'reveal'")), (True, True))
        s = (await ada.state())['tv']
        ph_of = by_id(s, phones)
        name_of = {p['id']: p['name'] for p in s['players']}
        word, cyclist = s['cur']['word'], s['cur']['cyclist']
        check('... no camera is on, on any phone', [await p.js("typeof __cam === 'undefined' ? 'off' : CY.inspect().door.cam") for p in phones], ['off'] * 3)
        for ph in phones:
            shown, text, seen_ok, hidden_again = await hold_card(ph, touch[ph.name])
            if ph is ph_of[cyclist]:
                check(f'... {ph.name}, the cyclist: the card says so, and no word', ('out cycling' in text, word in text), (True, False))
            else:
                check(f'... {ph.name}: the card shows the word while held', (shown, word in text, hidden_again), (True, True, True))
        check('... all seen: the drawing starts', await ada.until("CY.inspect().tv.phase === 'draw'", 4), True)
        s = (await ada.state())['tv']
        order = s['cur']['order']
        first, second, third = [ph_of[i] for i in order]
        check('the one to draw has the tools; the others are told who draws, and how far the round has come', (
            await first.until("CY.inspect().screen === 'board' && !document.getElementById('cy-ph-tools').hidden", 4),
            await second.until("CY.inspect().screen === 'board' && document.getElementById('cy-ph-tools').hidden", 4),
            await second.js("document.getElementById('cy-ph-turn').textContent")),
            (True, True, f'{first.name} is drawing · Turn 1 of 3'))
        await first.stroke('#cy-ph-board', [(0.2, 0.2), (0.4, 0.3), (0.6, 0.25), (0.8, 0.4)], touch=touch[first.name])
        check('a line drawn reaches the game and the other phones', (
            await ada.until("CY.inspect().tv.cur.strokes === 1", 3),
            all([await p.until("CY.inspect().pic.length === 1", 3) for p in phones])), (True, True))
        # the game's buttons during a turn: the clock stopped and started, the turn skipped
        await host_sheet(ada)
        check('the game’s sheet during a turn: the round and whose turn it is, and its buttons', (
            await ada.js("document.getElementById('cy-host-status').textContent"),
            await ada.js("[...document.querySelectorAll('#cy-host-body > button')].map(e => e.textContent)")),
            (f"Round 1 of 3 · Category: {s['cur']['cat']}" + ('' if first is ada else f' · {first.name} is drawing'), ['Skip this turn', 'Pause', 'Deal new cards', 'Let a player in', 'Settings', 'How to play', 'End the game']))
        await ada.shot('p3-host-sheet-turn')
        await ada.click_on('#cy-host-pause')
        check('Pause: the clock stands still, on the phone that draws too', (
            await ada.until("CY.inspect().tv.paused", 3), await first.until("document.getElementById('cy-ph-time').textContent === 'Paused'", 3)), (True, True))
        await host_sheet(ada)
        check('... the button then says Play on', await ada.js("document.getElementById('cy-host-pause').textContent"), 'Play on')
        await ada.click_on('#cy-host-pause')
        check('Play on: the clock runs again', (
            await ada.until("!CY.inspect().tv.paused", 3), await first.until("/^\\d+ s$/.test(document.getElementById('cy-ph-time').textContent)", 3)), (True, True))
        await (first.tap_on if touch[first.name] else first.click_on)('#cy-ph-done')
        check('Done: the next draws', await ada.until(f"CY.inspect().tv.cur.who === {json.dumps(order[1])}", 4), True)
        await host_do(ada, '#cy-host-skip')
        check('Skip this turn, from the sheet: the turn goes by', await ada.until(f"CY.inspect().tv.cur.who === {json.dumps(order[2])}", 4), True)
        await third.stroke('#cy-ph-board', [(0.3, 0.7), (0.5, 0.6), (0.7, 0.7)], touch=touch[third.name])
        await ada.until("CY.inspect().tv.cur.strokes === 2", 3)
        await (third.tap_on if touch[third.name] else third.click_on)('#cy-ph-done')

        # the votes: the picture is on the phones
        check('the votes: every phone asks for one', (
            await ada.until("CY.inspect().tv.phase === 'vote'", 4), await everyone_sees(phones, "CY.inspect().screen === 'vote'")), (True, True))
        check('... with the picture, small, above the names', [await p.js(
            "(t => !t.hidden && t.previousElementSibling.id === 'cy-ph-votelead' && t.querySelector('#cy-ph-thumb').getBoundingClientRect().width >= 110)(document.getElementById('cy-ph-thumbbox'))")
            for p in phones], [True] * 3)
        check('... the lines drawn are in it', [await p.js(INKED % json.dumps('cy-ph-thumbc')) > 1 for p in phones], [True] * 3)
        # (a short phone: there is less room beside the votes than the phone is wide)
        await bo.device(375, 548, touch=True)
        size = """(() => { const t = document.getElementById('cy-ph-thumb').getBoundingClientRect(), s = document.querySelector('.cy-ph-screen:not([hidden])');
          return [t.width, s.scrollHeight - s.clientHeight]; })()"""
        await bo.until(size + '[1] <= 1', 3)
        small, over = await bo.js(size)
        check('... as large as leaves everything else in sight', (110 <= small < 260, over <= 1), (True, True))
        await bo.tap_on('#cy-ph-thumb')
        big = await bo.js("document.getElementById('cy-ph-thumb').getBoundingClientRect().width")
        check('... a tap makes it as wide as the phone, and the lines are still in it', (
            big > small * 1.3, big > 0.85 * 375, await bo.js("document.getElementById('cy-ph-thumb').getAttribute('aria-pressed')"),
            await bo.js(INKED % json.dumps('cy-ph-thumbc')) > 1), (True, True, 'true', True))
        await bo.shot('p4-vote-big')
        await bo.tap_on('#cy-ph-thumb')
        check('... and another small again', abs(await bo.js("document.getElementById('cy-ph-thumb').getBoundingClientRect().width") - small) < 1.5, True)
        await bo.shot('p4-vote')
        await fits(bo, 'vote', ['#cy-ph-thumb', '#cy-ph-replay', '#cy-ph-votes .cy-votebtn:nth-of-type(1)', '#cy-ph-votes .cy-votebtn:nth-of-type(2)'], 'vote (with the picture)')
        await bo.device(375, 548, touch=True)
        await bo.until(size + f'[0] < {small} + 1.5', 3)
        check('... the picture is small again at the size the phone came back to, and still drawn', (
            abs(await bo.js("document.getElementById('cy-ph-thumb').getBoundingClientRect().width") - small) < 1.5, await bo.js(INKED % json.dumps('cy-ph-thumbc')) > 1), (True, True))
        ids = [p['id'] for p in s['players']]

        async def vote(ph, target):
            t = touch[ph.name]
            idx = await ph.js(f"CY.inspect().v.canVote.indexOf({json.dumps(target)})")
            await (ph.tap_on if t else ph.click_on)(f'#cy-ph-votes .cy-votebtn:nth-of-type({idx + 1})')
            await ph.until("!!document.getElementById('cy-ph-voteok')", 2)
            await (ph.tap_on if t else ph.click_on)('#cy-ph-voteok')
            await ph.until("CY.inspect().v.myVote", 3)

        artists = [i for i in ids if i != cyclist]
        await vote(ph_of[artists[0]], cyclist)
        check('one vote in: that phone says how many have voted', await ph_of[artists[0]].until(
            f"document.getElementById('cy-ph-votenote').textContent === 'You voted for {name_of[cyclist]}. Waiting for the others. Voted: 1 of 3. Change my vote'", 3), True)
        await host_sheet(ada)
        check('the game’s sheet during the votes can go on without the rest', await ada.js(
            "[...document.querySelectorAll('#cy-host-body > button')].map(e => e.textContent)"), ['Go on without them', 'Deal new cards', 'Let a player in', 'Settings', 'How to play', 'End the game'])
        await ada.click_on('#cy-hostsheet [data-close]')
        await vote(ph_of[artists[1]], cyclist)
        await vote(ph_of[cyclist], artists[0])
        check('all voted: the cyclist guesses', await ada.until("CY.inspect().tv.phase === 'guess'", 4), True)
        cy_ph = ph_of[cyclist]
        other = ph_of[artists[0]]
        check('... the phones say where the votes fell, and show the picture', (
            [await p.until(f"CY.inspect().screen === 'guess' && document.getElementById('cy-ph-guess{'note' if p is cy_ph else 'lead'}').textContent === 'Most votes: {name_of[cyclist]}'", 3) for p in phones],
            # (under the field of the one who writes, so that a phone's keyboard does not cover the field)
            [await p.js("(t => !t.hidden && t.previousElementSibling.id)(document.getElementById('cy-ph-thumbbox'))") for p in phones]),
            ([True] * 3, ['cy-ph-guessnote' if p is cy_ph else 'cy-ph-guesslead' for p in phones]))
        await fits(cy_ph, 'guess', ['#cy-ph-thumb', '#cy-ph-guessinput', '#cy-ph-guessgo', '#cy-ph-noidea'], 'guess (the cyclist, with the picture)')
        await cy_ph.device(390, 664, touch=touch[cy_ph.name])
        await cy_ph.shot('p5-guess')
        await cy_ph.type_into('#cy-ph-guessinput', word)
        await (cy_ph.tap_on if touch[cy_ph.name] else cy_ph.click_on)('#cy-ph-guessgo')
        check('the word guessed: the result', await ada.until("CY.inspect().tv.phase === 'result'", 4), True)
        s = (await ada.state())['tv']
        want = sorted(((p['name'], p['score']) for p in s['players']), key=lambda e: -e[1])
        check('... every phone has the picture, the word, and everyone’s points, best first', [
            (await p.until("CY.inspect().screen === 'result' && !document.getElementById('cy-ph-resboard').hidden", 3),
             await p.js("!document.getElementById('cy-ph-thumbbox').hidden"),
             word in await p.js("document.getElementById('cy-ph-restext').textContent"),
             sorted(await p.js("[...document.querySelectorAll('#cy-ph-resboard li')].map(li => [li.querySelector('span:not(.cy-dot)').textContent, Number(li.querySelector('b').textContent)])"),
                    key=lambda e: -e[1]) == [list(e) for e in want],
             await p.js("(l => l.every((n, k) => !k || l[k - 1] >= n))([...document.querySelectorAll('#cy-ph-resboard b')].map(b => Number(b.textContent)))"))
            for p in phones], [(True, True, True, True, True)] * 3)
        gain = {name_of[i]: n for i, n in s['cur']['points'].items()}
        check('... with what each got in the round', await other.js(
            "[...document.querySelectorAll('#cy-ph-resboard li')].map(li => [li.querySelector('span:not(.cy-dot)').textContent, (li.querySelector('em') || {}).textContent || ''])"),
            [[n, f'+{gain[n]}' if gain.get(n) else ''] for n, _ in want])
        check('... Next round on the phone that starts the game, on no other', [await p.js("document.getElementById('cy-ph-next').hidden") for p in phones], [False, True, True])
        await ada.shot('p6-result')
        await fits(ada, 'result', ['#cy-ph-thumb', '#cy-ph-resboard li:last-child', '#cy-ph-next'], 'result (with the picture and the points)')
        await ada.device(390, 664, touch=False)
        await ada.click_on('#cy-ph-next')

        # round 2: a phone loses contact, and comes back through another phone
        await ada.until("CY.inspect().tv.phase === 'reveal' && CY.inspect().tv.round === 2", 4)
        # the last card seen is Cecilia's, taken right after that of the phone that runs the game
        cid = next(i for i, p in ph_of.items() if p is cecilia)
        await ada.js(HOLD_SEEN % json.dumps(cid))
        for ph in (bo, cecilia):
            await hold_card(ph, touch[ph.name])
        await ada.until("window.__heldSeen()", 3)
        x, y = await ada.press('#cy-ph-card', touch['Ada'])
        await ada.release(x, y, touch['Ada'])
        await ada.js(SEEN_DEEP)
        await ada.until("CY.inspect().tv.phase === 'draw'", 4)
        await ada.until("CY.inspect().v.phase === 'draw' && CY.inspect().screen !== 'reveal'", 3)
        await asyncio.sleep(0.3)   # (time for an older view to come after it)
        check('the last card seen comes right after that of the phone that runs the game, its button pressed deep in nested timers: '
              'that phone shows the drawing, as the game does (what the game sends it comes in the order sent)',
              await ada.js("[CY.inspect().tv.phase, CY.inspect().v.phase, CY.inspect().screen === 'reveal']"), ['draw', 'draw', False])
        await ada.js(f"(CY.test.tv().links.get({json.dumps(cid)}).close('test'), 1)")
        check('a phone that loses contact says where the way back is: a code on another phone', (
            await cecilia.until("CY.inspect().screen === 'lost'", 12), await cecilia.js("document.getElementById('cy-ph-losttext').textContent")),
            (True, 'This phone lost contact with the game. To come back, scan a code on the phone of a player who is in (Let a player back in): you keep your place and your points.'))
        check('... with two left the game stands still for her, and the others are told so, the one who runs it with the way on', (
            await ada.until(f"CY.inspect().tv.stand && CY.inspect().tv.awaited.join() === {json.dumps(cid)}", 12), await everyone_sees([ada, bo], STAND_PH + " !== ''"),
            [await p.js(STAND_PH) for p in (ada, bo)]),
            (True, True, [['Waiting for Cecilia. The game stands still meanwhile. The phone comes back by scanning the game’s code.', b] for b in ('Go on without them', '')]))
        check('... they have the way in at the top of their phones', await everyone_sees([ada, bo], "!document.getElementById('cy-ph-doorbtn').hidden"), True)
        await ada.shot('p7-someone-away')
        if await ada.js("CY.inspect().screen") == 'board':
            await fits(ada, 'board', ['#cy-ph-doorbtn', '#cy-ph-hostbtn', '#cy-ph-peek', '#cy-ph-board'], 'top (the buttons of the phone that runs the game, with someone away)')
            await ada.device(360, 560, touch=True)
            whole = ("(n => { const r = document.createRange(); r.selectNodeContents(n); return r.getBoundingClientRect().width <= n.getBoundingClientRect().width + 0.01; })"
                     "(document.getElementById('%s'))")
            check('... the name is whole there on a phone 360 px wide; the points give way', await ada.js(whole % 'cy-ph-name'), True)
            info = await ada.js("document.getElementById('cy-ph-info').textContent")
            check('... to few letters, which are whole too', (bool(re.fullmatch(r'\d+ pts?', info)) or info, await ada.js(whole % 'cy-ph-info')), (True, True))
            await ada.device(390, 664, touch=False)
        # (the phone that draws now has the board to draw on: the other lets Cecilia in)
        who = (await ada.state())['tv']['cur']['who']
        doorman = bo if ph_of[who] is ada else ada
        if ph_of[who] is cecilia:
            doorman = bo
        url = await door_open(doorman, '#cy-ph-doorbtn', touch=touch[doorman.name])
        check('Let a player back in, on a phone: a code', bool(url), True)
        await br.close(cecilia)
        back = await join_at_door(br, doorman, 'Cecilia', again_of=cecilia, ready=False)
        had = next(p['score'] for p in s['players'] if p['id'] == cid)
        check('Cecilia back through that phone: the same player, with her points, in the game at once, which goes on', (
            await ada.until("!CY.inspect().tv.stand && !CY.inspect().tv.awaited.length && CY.inspect().tv.links.length === 3", 5), await ada.js("CY.inspect().tv.players.length"),
            await back.until("CY.inspect().screen === 'board'", 5),
            await back.js("CY.inspect().v.players.find(p => p.id === CY.inspect().pid).score")), (True, 3, True, had))
        await door_close(doorman)
        info = (await ada.until("document.getElementById('cy-ph-doorbtn').hidden", 4), await ada.js("document.getElementById('cy-ph-info').textContent"))
        check('... with everyone there the points at the top are in full again', (info[0], bool(re.fullmatch(r'\d+ points? in all', info[1])) or info[1]), (True, True))
        phones = [ada, bo, back]
        ph_of[cid] = back
        touch['Cecilia'] = False
        # the rest of the round and the next, moved on from the game's sheet
        for rnd in (2, 3):
            if rnd == 3:
                await ada.until("CY.inspect().tv.phase === 'reveal' && CY.inspect().tv.round === 3", 4)
                await host_do(ada, '#cy-host-skip')   # go on without the cards seen
            await ada.until("CY.inspect().tv.phase === 'draw'", 4)
            for _ in range(4):
                if await ada.js("CY.inspect().tv.phase") != 'draw':
                    break
                turn = await ada.js("CY.inspect().tv.cur.turn")
                await host_do(ada, '#cy-host-skip')
                await ada.until(f"CY.inspect().tv.phase !== 'draw' || CY.inspect().tv.cur.turn !== {turn}", 4)
            await ada.until("CY.inspect().tv.phase === 'vote'", 4)
            await host_do(ada, '#cy-host-skip')
            await ada.until("CY.inspect().tv.phase === 'guess'", 4)
            if rnd == 2:
                check('no votes given: the phones say that no one got the most', await bo.until(
                    "['cy-ph-guessnote', 'cy-ph-guesslead'].some((id) => document.getElementById(id).textContent === 'No one got the most votes.')", 3), True)
            await host_do(ada, '#cy-host-skip')
            await ada.until("CY.inspect().tv.phase === 'result'", 4)
            if rnd == 3:
                check('the last round: the button says See who won', await ada.js("document.getElementById('cy-ph-next').textContent"), 'See who won')
            await ada.click_on('#cy-ph-next')
        check('every step can be moved on from the sheet: the end of the match', await ada.until("CY.inspect().tv.phase === 'final'", 4), True)
        check('... the standings on every phone', await everyone_sees(phones, "CY.inspect().screen === 'final' && document.querySelectorAll('#cy-ph-standings li').length === 3"), True)
        check('... the phone that runs the game has Play again and Change players, the others have not; the pictures are on them all', (
            [await p.until("!document.getElementById('cy-ph-savepics').hidden && document.querySelectorAll('#cy-ph-gallery canvas').length === 3", 4) for p in phones],
            [await p.js("[document.getElementById('cy-ph-newplayers').hidden, document.getElementById('cy-ph-again').hidden]") for p in phones]), ([True] * 3, [[False, False], [True, True], [True, True]]))
        await ada.shot('p8-final')
        await fits(ada, 'final', ['#cy-ph-standings li:last-child', '#cy-ph-again', '#cy-ph-newplayers', '#cy-ph-savepics'], 'final (on the phone that runs the game)')
        await ada.device(390, 664, touch=False)
        await host_sheet(ada)
        check('... its sheet has the end of the game too, now that no round is left to end', await ada.js(HOST_BUTTONS), ['Change players', 'Settings', 'How to play', 'End the game'])
        await ada.click_on('#cy-host-end')
        check('... which asks first, for the sake of the pictures', (await ada.until("document.getElementById('cy-ask').open", 3), await ada.js(TEXT + "('cy-ask-title')"), await ada.js(ASK_BUTTONS)),
              (True, 'End the game? Its pictures go from all the phones: first save those you want to keep.', ['Cancel', 'End the game']))
        await ada.click_on('#cy-ask-no')
        check('... Cancel: everything is as it was', (await ada.until("!document.getElementById('cy-ask').open", 3), await everyone_sees(phones, "CY.inspect().screen === 'final'", 2)), (True, True))
        folder = tempfile.mkdtemp(prefix='cy-dl-')
        await br.b.call('Browser.setDownloadBehavior', {'behavior': 'allow', 'downloadPath': folder, 'browserContextId': ada.ctx})
        await ada.click_on('#cy-ph-savepics')
        got = False
        for _ in range(60):
            if os.path.exists(os.path.join(folder, 'ute-och-cyklar.png')):
                got = True
                break
            await asyncio.sleep(0.1)
        check('Save the pictures, on that phone: a PNG of the three', (got, (await ada.state())['tv']['gallery']), (True, 3))
        if got:
            with open(os.path.join(folder, 'ute-och-cyklar.png'), 'rb') as f:
                check('... a real PNG', f.read(8), b'\x89PNG\r\n\x1a\n')
        await ada.click_on('#cy-ph-again')
        check('Play again: a new match with the same players', (
            await ada.until("CY.inspect().tv.phase === 'reveal' && CY.inspect().tv.round === 1", 4),
            await ada.js("CY.inspect().tv.players.map(p => p.score)"), await everyone_sees(phones, "CY.inspect().screen === 'reveal'")), (True, [0, 0, 0], True))
        if not await host_sheet(ada):
            raise RuntimeError('the sheet of the game did not open')
        await ada.click_on('#cy-host-end')
        check('End the game, from the sheet: the page asks, over the sheet, by no box of the browser\'s',
              (await ada.until("document.getElementById('cy-ask').open", 3), await ada.reachable('#cy-ask-no'), await ada.reachable('#cy-ask-yes'), await ada.js("window.__boxes || 0")), (True, True, True, 0))
        await ada.shot('p-ask')
        await ada.click_on('#cy-ask-yes')
        check('... yes: everyone is back in the waiting room', (
            await ada.until("CY.inspect().tv.phase === 'lobby'", 4), await everyone_sees(phones, "CY.inspect().screen === 'wait'")), (True, True))
        check('... where new players can be let in, from any phone', [await p.reachable('#cy-ph-door') for p in phones], [True] * 3)
        # ... and the end of the game altogether, for phones that are in over the Wi-Fi
        await ada.click_on('#cy-ph-close')
        await ada.until("document.getElementById('cy-ask').open", 3)
        await ada.click_on('#cy-ask-yes')
        check('End the game, in the waiting room: the phone that ran it is at the start page, and no game is left', (await ada.until(AT_START, 8), await ada.js(NONE_LEFT)), (True, ['#start', False, None]))
        check('... the others are told, by the game itself', (await everyone_sees(phones[1:], "CY.inspect().screen === 'lost'", 4), [await p.js(OUT) for p in phones[1:]]),
              (True, [['The game is gone', 'The game is over, or its page was closed.', ['To the start page']]] * 2))
        for p in phones:
            check(f'phones only: no errors ({p.name})', p.errors, [])

        # the other choice: a tablet as the big screen
        pad = await phone(br, 'pad', w=600, h=900, camera=True)
        await pad.go(URL)
        check('a tablet held upright is asked too', await pad.js("[CY.inspect().role, CY.inspect().screen]"), ['choose', 'start'])
        await pad.click_on('#cy-ph-astv')
        check('This is the big screen: the big screen it is, with its code to join by', (
            await pad.until("CY.inspect().role === 'tv' && CY.inspect().offer", 8), await pad.js("location.hash"),
            await pad.js("document.documentElement.classList.contains('cy-phone')"),
            await pad.js("[getComputedStyle(document.getElementById('cy-tv')).display !== 'none', getComputedStyle(document.getElementById('cy-ph')).display]"),
            await pad.js("!!document.querySelector('#cy-qr svg')")), (True, '#tv', False, [True, 'none'], True))
        check('... nothing wider than the tablet, and the code and Start within reach', (
            await pad.js("document.documentElement.scrollWidth <= innerWidth"), await pad.reachable('#cy-qr'), await pad.reachable('#cy-start')), (True, True, True))
        await pad.shot('p9-tablet-big-screen')
        await pad.call('Page.reload')
        await asyncio.sleep(0.3)
        check('opened again at that address: the big screen, with no question', (
            await pad.until("document.readyState === 'complete' && typeof CY === 'object' && CY.inspect().role === 'tv' && !!CY.inspect().offer", 15),
            await pad.js("[location.hash, document.getElementById('cy-ph').hidden]")), (True, ['#tv', True]))
        check('a wide screen is the big screen from the start', await (await big_screen(br)).js("CY.inspect().role"), 'tv')
        check('the tablet: no errors', pad.errors, [])
    finally:
        await br.end()


# ── The players' own words ───────────────────────────────────────────────────

async def hand_in(ph, cat, word, touch=False):
    """A category and a word written on a phone and handed in; gives what the phone says of it."""
    await ph.js("(CY.test.ph().wordNote = '', document.getElementById('cy-ph-wordnote').textContent = '', 1)")
    await ph.type_into('#cy-ph-wcat', cat)
    await ph.type_into('#cy-ph-wword', word)
    await (ph.tap_on if touch else ph.click_on)('#cy-ph-wadd')
    await ph.until("document.getElementById('cy-ph-wordnote').textContent", 4)
    return await ph.js("document.getElementById('cy-ph-wordnote').textContent")


async def source(tv, own):
    """The big screen's setting of whose words are drawn."""
    await tv.click_on('#cy-setbtn2')
    await tv.until("document.getElementById('cy-settings').open", 3)
    await tv.click_on(f"#cy-set-source label:nth-of-type({2 if own else 1})")
    seen = await tv.js("[document.getElementById('cy-set-cats').hidden, document.getElementById('cy-set-ownbox').hidden, "
                       "(document.querySelector('#cy-set-source .cy-setnote') || {}).textContent || '']")
    await tv.click_on('#cy-settings .cy-dialog-foot [data-close]')
    await tv.until("!document.getElementById('cy-settings').open", 3)
    return seen


async def skip_round(tv, phones, touch):
    """A round moved on from the big screen, from the cards to its result."""
    for ph in phones:
        await hold_card(ph, touch[ph.name])
    await tv.until("CY.inspect().phase === 'draw'", 4)
    for _ in range(len(phones) + 1):
        if await tv.js("CY.inspect().phase") != 'draw':
            break
        turn = await tv.js("CY.inspect().cur.turn")
        await tv.click_on('#cy-turn .cy-linkbtn')
        await tv.until(f"CY.inspect().phase !== 'draw' || CY.inspect().cur.turn !== {turn}", 4)
    await tv.until("CY.inspect().phase === 'vote'", 4)
    await tv.click_on('#cy-turn .cy-linkbtn')
    await tv.until("CY.inspect().phase === 'guess'", 4)
    await tv.click_on('#cy-turn .cy-linkbtn')
    return await tv.until("CY.inspect().phase === 'result'", 4)


async def words():
    br = Browser()
    await br.start()
    try:
        tv, phones = await table(br, ['Ada', 'Bo', 'Cecilia', 'Dan'],
                                 settings={'rounds': 3, 'turns': 1, 'ink': 'some', 'timer': 0, 'cats': None, 'custom': ''})
        ada, bo, cecilia, dan = phones
        touch = {'Ada': False, 'Bo': True, 'Cecilia': False, 'Dan': True}
        check('with the game’s words no phone asks for any', [await p.js("document.getElementById('cy-ph-words').hidden") for p in phones], [True] * 4)
        # the setting
        await tv.click_on('#cy-setbtn2')
        check('the settings ask whose words: the game’s to start with, its categories below', (
            await tv.js("[...document.querySelectorAll('#cy-set-source label')].map(l => [l.textContent, l.querySelector('input').checked])"),
            await tv.js("[document.getElementById('cy-set-cats').hidden, document.getElementById('cy-set-ownbox').hidden]")),
            ([['The game’s', True], ['The players’ own', False]], [False, False]))
        await tv.click_on('#cy-settings .cy-dialog-foot [data-close]')
        seen = await source(tv, True)
        check('The players’ own: the categories and the list are put away, and the rule is told', seen, [
            True, True, 'Each player writes categories and words on their phone in the waiting room. Whoever wrote a round’s word is never the one out cycling in it.'])
        check('... the waiting room goes by it at once: Start waits for a word from each', (
            await tv.js("CY.inspect().source"), await tv.js("document.getElementById('cy-setsum').textContent"),
            await tv.js("document.getElementById('cy-start').disabled"), await tv.js("document.getElementById('cy-note').textContent")),
            ('players', '3 rounds · 1 turn each · some ink · no clock · the players’ own words', True, 'Waiting for words from Ada, Bo, Cecilia and Dan.'))
        check('... each player’s line says how many words they have handed in', await tv.js(
            "[...document.querySelectorAll('#cy-plist .cy-pl-vip')].map(e => e.textContent)"),
            ['no word yet · starts the game', 'no word yet', 'no word yet', 'no word yet'])
        check('... every phone asks for words, and says the game cannot start without', [
            (await p.until("!document.getElementById('cy-ph-words').hidden", 4), await p.js("document.getElementById('cy-ph-waitnote').textContent"))
            for p in phones], [(True, 'Write at least one word: the game cannot start without it.')] * 4)
        check('... the fields are 16 px or more (iOS zooms into smaller ones), and offer the game’s categories', (
            await ada.js("['cy-ph-wcat', 'cy-ph-wword'].map(id => parseFloat(getComputedStyle(document.getElementById(id)).fontSize) >= 16)"),
            await ada.js("document.querySelectorAll('#cy-ph-catlist option').length"),
            await ada.js("document.getElementById('cy-ph-wcat').getAttribute('list')")), ([True, True], 17, 'cy-ph-catlist'))
        check('... the one who starts can not yet', await ada.js("[document.getElementById('cy-ph-start').hidden, document.getElementById('cy-ph-start').disabled]"), [False, True])
        await ada.shot('w1-phone-no-word')

        # a word handed in
        check('a category and a word handed in: taken', await hand_in(ada, 'Animals', 'Hedgehog'), 'Added.')
        check('... the phone lists its category, and the word is nowhere on it', (
            await ada.js("[...document.querySelectorAll('#cy-ph-wordlist li')].map(li => [li.querySelector('.cy-ph-wcat').textContent, li.querySelector('.cy-ph-wdots').textContent])"),
            'hedgehog' in (await ada.js("document.getElementById('cy-ph').innerText + [...document.querySelectorAll('#cy-ph input')].map(i => i.value).join(' ')")).lower(),
            await ada.js("[document.getElementById('cy-ph-wcat').value, document.getElementById('cy-ph-wword').value]")),
            ([['Animals', '•••']], False, ['Animals', '']))
        check('... the big screen counts it, and shows it nowhere', (
            await tv.until("CY.inspect().words.join() === '1,0,0,0'", 4),
            await tv.js("[...document.querySelectorAll('#cy-plist .cy-pl-vip')].map(e => e.textContent)[0]"),
            'hedgehog' in (await tv.js("document.body.innerText")).lower(),
            await tv.js("document.getElementById('cy-note').textContent")),
            (True, '1 word · starts the game', False, 'Waiting for words from Bo, Cecilia and Dan.'))
        check('... the other phones are told how many, and nothing of what', [
            (await p.until("CY.inspect().v.players[0].words === 1", 4), 'hedgehog' in json.dumps(await p.js("CY.inspect().v")).lower(),
             await p.js("document.querySelector('#cy-ph-plist li .cy-ph-pwords').textContent")) for p in (bo, cecilia, dan)], [(True, False, '1 word')] * 3)
        check('... her own phone now waits for the others', await ada.until(
            "document.getElementById('cy-ph-waitnote').textContent === 'Waiting for words from Bo, Cecilia and Dan.'", 4), True)
        # what is not taken
        await ada.js("(CY.test.ph().wordNote = '', document.getElementById('cy-ph-wordnote').textContent = '', 1)")
        await ada.type_into('#cy-ph-wcat', 'Animals')
        await ada.type_into('#cy-ph-wword', '   ')
        await ada.click_on('#cy-ph-wadd')
        check('a category with no word is not handed in', (await ada.until("document.getElementById('cy-ph-wordnote').textContent === 'Write both a category and a word.'", 3),
                                                            await tv.js("CY.inspect().words[0]")), (True, 1))
        check('the same word once more, in capitals', await hand_in(ada, 'Pets', 'the HEDGEHOG'), 'You have that word already.')
        for k, (c, w) in enumerate([('Animals', 'Otter'), ('Food', 'Waffle'), ('At home', 'Doormat'), ('Food', 'Crispbread')]):
            await hand_in(ada, c, w)
        check('five words waiting: the list has their categories, and the phone takes no more', (
            await ada.js("[...document.querySelectorAll('#cy-ph-wordlist .cy-ph-wcat')].map(e => e.textContent)"),
            await ada.until("document.getElementById('cy-ph-wadd').disabled", 3), await ada.js("document.getElementById('cy-ph-wordnote').textContent")),
            (['Animals', 'Animals', 'Food', 'At home', 'Food'], True, '5 words waiting is the most.'))
        await ada.js("(CY.test.ph().link.send({ t: 'word', cat: 'Food', word: 'Sixth' }), 1)")
        await asyncio.sleep(0.4)
        check('... nor does the game, asked past the phone’s button', await tv.js("CY.inspect().words[0]"), 5)
        await ada.shot('w2-phone-five-words')
        await tv.shot('w2-tv-lobby')
        await fits(ada, 'wait', ['#cy-ph-wcat', '#cy-ph-wword', '#cy-ph-wordlist li:last-child button', '#cy-ph-door', '#cy-ph-start', '#cy-ph-edit'], 'wait (words of one’s own)')
        await ada.device(390, 664, touch=False)
        await ada.click_on('#cy-ph-wordlist li:nth-of-type(5) button')
        check('a word taken back: gone from the phone and the game, and there is room again', (
            await ada.until("document.querySelectorAll('#cy-ph-wordlist li').length === 4", 3), await tv.until("CY.inspect().words[0] === 4", 3),
            await ada.js("document.getElementById('cy-ph-wadd').disabled")), (True, True, False))
        for k in (4, 3):
            await ada.click_on(f'#cy-ph-wordlist li:nth-of-type({k}) button')
            await ada.until(f"document.querySelectorAll('#cy-ph-wordlist li').length === {k - 1}", 3)
        # the others' words; a word far too long, and one that is another's too
        await bo.js("(CY.test.ph().link.send({ t: 'word', cat: 'C'.repeat(60), word: 'Lighthouse keeper’s ' + 'x'.repeat(60) }), 1)")
        check('a word longer than the fields allow is cut to their length by the game', (
            await tv.until("CY.inspect().words[1] === 1", 3), await tv.js("CY.test.tv().m.own.filter(e => e.cat[0] === 'C').map(e => [e.cat.length, e.word.length])")),
            (True, [[24, 24]]))
        await bo.tap_on('#cy-ph-wordlist li:nth-of-type(1) button')
        await tv.until("CY.inspect().words[1] === 0", 3)
        check('Bo hands one in', await hand_in(bo, 'By the sea', 'Lighthouse', touch=True), 'Added.')
        check('Cecilia the same word as Ada: taken, and neither is told', (await hand_in(cecilia, 'Small animals', 'hedgehog'), await tv.js("CY.inspect().words")), ('Added.', [2, 1, 1, 0]))
        # (which of the two would be drawn is random, and the other then never: another word for the match)
        x, y = await cecilia.press('#cy-ph-wordlist li:nth-of-type(1) button')
        await hand_in(bo, 'By the sea', 'Shell', touch=True)
        await cecilia.until("CY.inspect().v.players[1].words === 2", 3)
        await cecilia.release(x, y)
        check('... she takes it back, the button held as a word of another player comes in', await tv.until("CY.inspect().words[2] === 0", 3), True)
        await bo.tap_on('#cy-ph-wordlist li:nth-of-type(2) button')
        await tv.until("CY.inspect().words[1] === 1", 3)
        await hand_in(cecilia, 'Small animals', 'Mole')
        await tv.until("CY.inspect().words[2] === 1", 3)
        check('... Start still waits for Dan, on the big screen and on the phone that starts', (
            await tv.js("[document.getElementById('cy-start').disabled, document.getElementById('cy-note').textContent]"),
            await ada.until("document.getElementById('cy-ph-waitnote').textContent === 'Waiting for words from Dan.'", 3)), ([True, 'Waiting for words from Dan.'], True))
        check('Dan hands one in', await hand_in(dan, 'Music', 'Triangle', touch=True), 'Added.')
        check('all have words: the game can start, and says how far the words go (who is picked is random)', (
            await tv.until("!document.getElementById('cy-start').disabled", 3), await tv.js("document.getElementById('cy-note').textContent"),
            await ada.until("!document.getElementById('cy-ph-start').disabled && document.getElementById('cy-ph-waitnote').textContent === 'The words are enough for 2 to 3 rounds.'", 3),
            await bo.js("document.getElementById('cy-ph-waitnote').textContent")), (True, 'The words are enough for 2 to 3 rounds.', True, ''))
        await ada.click_on('#cy-ph-wordlist li:nth-of-type(2) button')
        check('one word each: enough for two rounds', await tv.until("document.getElementById('cy-note').textContent === 'The words are enough for 2 rounds.'", 3), True)
        await tv.shot('w3-tv-ready')

        # a phone opened anew in the waiting room hands its words in again
        kept = await bo.js("JSON.parse(localStorage.getItem('cyklar.phone.v1')).words.list")
        check('a phone keeps the words it has waiting', kept, [{'cat': 'By the sea', 'word': 'Lighthouse'}])
        await br.close(bo)
        check('Bo’s phone gone from the waiting room: his place and his words go with it', (
            await tv.until("CY.inspect().players.length === 3", 12), await tv.js("CY.inspect().words")), (True, [1, 1, 1]))
        bo = await join(br, tv, 'Bo', touch=True, again_of=bo)
        check('... opened anew, it hands them in again', (
            await tv.until("CY.inspect().players.length === 4 && CY.inspect().words.join() === '1,1,1,1'", 5),
            await bo.js("[...document.querySelectorAll('#cy-ph-wordlist .cy-ph-wcat')].map(e => e.textContent)")), (True, ['By the sea']))
        phones = [ada, cecilia, dan, bo]

        # the rounds
        written = {'hedgehog': 'Ada', 'lighthouse': 'Bo', 'mole': 'Cecilia', 'triangle': 'Dan'}
        cats = {'Ada': 'Animals', 'Bo': 'By the sea', 'Cecilia': 'Small animals', 'Dan': 'Music'}
        await ada.click_on('#cy-ph-start')
        played = []
        for rnd in (1, 2):
            check(f'round {rnd} starts', await tv.until(f"CY.inspect().phase === 'reveal' && CY.inspect().round === {rnd}", 5), True)
            s = await tv.state()
            ph_of = by_id(s, phones)
            name_of = {p['id']: p['name'] for p in s['players']}
            cur = s['cur']
            by = await tv.js("CY.test.tv().m.cur.by")
            writer = name_of.get(by)
            played.append(cur['word'])
            check(f'... its word is one a player wrote, in the category they gave it', (
                written.get(cur['word'].lower()), cur['cat']), (writer, cats.get(writer)))
            check(f'... {writer}, who wrote it, is not the one out cycling', cur['cyclist'] != by, True)
            check('... the rounds are not counted against a total, on the big screen or the phones', (
                await tv.js("document.getElementById('cy-status').textContent"),
                await ada.until(f"document.getElementById('cy-ph-revh').textContent === 'Round {rnd} · Category: {cur['cat']}'", 4)),
                (f"Round {rnd} · Category: {cur['cat']}", True))
            check('... no phone is told whose word it is, nor does the big screen show the word', (
                [('by' in (await p.js("CY.inspect().v"))) for p in phones], cur['word'].lower() in (await tv.js("document.getElementById('cy-tv').innerText")).lower()),
                ([False] * 4, False))
            x, y = await ph_of[by].press('#cy-ph-card', touch[writer])
            text = await ph_of[by].js("document.getElementById('cy-ph-cardface').innerText")
            await ph_of[by].release(x, y, touch[writer])
            check('... the writer’s card shows the word, as any artist’s', cur['word'] in text, True)
            check('... the word is taken from those waiting', await tv.js(f"CY.test.tv().m.own.some(e => e.by === {json.dumps(by)})"), False)
            check('... the round can be played to its result', await skip_round(tv, phones, touch), True)
            check('the result tells whose word it was, on the big screen', await tv.js(
                "(document.querySelector('.cy-result-by') || {}).textContent"), f'The word came from {writer}.')
            check('... and on the phones: the writer’s says it was theirs', [
                ('The word was yours.' if p is ph_of[by] else f'The word came from {writer}.') in await p.js("document.getElementById('cy-ph-restext').textContent")
                for p in phones if await p.until("CY.inspect().screen === 'result'", 4)], [True] * 4)
            if rnd == 1:
                check('... three still have words: Next round', (await tv.js("document.getElementById('cy-next').textContent"),
                                                                await ada.js("document.getElementById('cy-ph-next').textContent")), ('Next round', 'Next round'))
                await tv.shot('w4-tv-result')
                await ada.shot('w4-phone-result')
            else:
                check('... two have words left, too few for a round: See who won, though a third round was set', (
                    await tv.js("document.getElementById('cy-next').textContent"), await ada.js("document.getElementById('cy-ph-next').textContent"),
                    await tv.js("CY.test.tv().m.settings.rounds")), ('See who won', 'See who won', 3))
            await ada.click_on('#cy-ph-next')
        check('the match ends when the words do', (await tv.until("CY.inspect().phase === 'final'", 4), (await tv.state())['gallery']), (True, 2))
        check('... two rounds with two different words', len(set(w.lower() for w in played)), 2)
        check('... the players’ words are not put among the game’s words lately played', await tv.js(
            "(JSON.parse(localStorage.getItem('cyklar.v1')).recent || []).length"), 0)

        # again: back to the waiting room, for more words
        await ada.click_on('#cy-ph-again')
        await tv.until("CY.inspect().phase === 'lobby'", 4)
        s = await tv.state()
        left = await tv.js("CY.inspect().words")
        without = [p['name'] for p, n in zip(s['players'], left) if n == 0]
        check('Play again with words missing: the waiting room, which says whose', (
            await tv.until("CY.inspect().phase === 'lobby'", 4), sorted(left), len(without),
            await tv.js("document.getElementById('cy-note').textContent")),
            (True, [0, 0, 1, 1], 2, f'Waiting for words from {without[0]} and {without[1]}.'))
        check('... the phones are back there too, with the words they still have', (
            await everyone_sees(phones, "CY.inspect().screen === 'wait' && !document.getElementById('cy-ph-words').hidden"),
            sorted([await p.js("document.querySelectorAll('#cy-ph-wordlist li').length") for p in phones])), (True, [0, 0, 1, 1]))
        check('... and the big screen has its code and camera for new players', (await tv.until("CY.inspect().cam === 'on'", 5), bool(await tv.js("CY.inspect().offer"))), (True, True))
        first = next(p for p in phones if p.name == without[0])
        check('a word that has been played is not taken again', await hand_in(first, 'Again', played[0].upper(), touch[first.name]),
              'That word has been played: write another.')
        check('... another is', await hand_in(first, 'Again', 'Windmill', touch[first.name]), 'Added.')

        # back to the game's words
        seen = await source(tv, False)
        check('The game’s, in the settings: the categories are back', seen, [False, False, ''])
        check('... the phones ask for no words, and the game can start', (
            await everyone_sees(phones, "document.getElementById('cy-ph-words').hidden"), await tv.js("document.getElementById('cy-start').disabled"),
            await tv.js("document.getElementById('cy-note').textContent"), await tv.js("document.getElementById('cy-setsum').textContent")),
            (True, False, '', '3 rounds · 1 turn each · some ink · no clock'))
        await ada.click_on('#cy-ph-start')
        check('... a round with a word of the game’s, counted against the rounds set', (
            await tv.until("CY.inspect().phase === 'reveal'", 4), (await tv.js("document.getElementById('cy-status').textContent")).startswith('Round 1 of 3 · '),
            await tv.js("CY.test.tv().m.cur.by == null")), (True, True, True))
        await end_game(tv)
        await tv.until("CY.inspect().phase === 'lobby'", 3)
        # a phone takes its words to no other game
        seen = await source(tv, True)
        await tv.until("CY.inspect().source === 'players'", 3)
        check('the words written wait there still', sorted(await tv.js("CY.inspect().words")), [0, 1, 1, 1])
        tv2 = await big_screen(br, settings={'rounds': 3, 'turns': 1, 'ink': 'some', 'timer': 0, 'cats': None, 'custom': '', 'source': 'players'})
        await camera_on(tv2)
        keeper = None
        for p in phones:
            if await p.js("document.querySelectorAll('#cy-ph-wordlist li').length") == 1:
                keeper = p
                break
        stray = await join(br, tv2, keeper.name, again_of=keeper, touch=touch[keeper.name])
        check('a phone with words waiting in one game hands none in to another', (
            await tv2.js("CY.inspect().source"), await tv2.js("CY.inspect().words"), await stray.js("document.querySelectorAll('#cy-ph-wordlist li').length")),
            ('players', [0], 0))
        for p in [tv, tv2] + phones:
            check(f'own words: no errors ({p.name})', p.errors, [])
    finally:
        await br.end()


# ── The screens' sizes ───────────────────────────────────────────────────────

# Phones as Safari leaves a page to them: upright with its bars, and on the
# side; a small Android; an iPad.
SIZES = [(390, 664, False), (375, 548, False), (360, 560, False), (844, 340, True), (667, 325, True), (820, 1080, False)]


async def fits(ph, screen, must, label):
    """Every size: the screen shown, nothing wider than the phone, and each
    of must reachable by a finger."""
    for w, h, side in SIZES:
        await ph.device(w, h, touch=True, landscape=side)
        on = await ph.js("CY.inspect().screen")
        wide = await ph.js("""(() => {
          const s = document.querySelector('.cy-ph-screen:not([hidden])');
          return Math.max(document.documentElement.scrollWidth - innerWidth, s ? s.scrollWidth - s.clientWidth : 0);
        })()""")
        bad = {}
        for sel in must:
            r = await ph.reachable(sel)
            if r is not True:
                bad[sel] = r
        check(f'{label} at {w} x {h}: on its screen, nothing too wide, all within reach', (on, wide <= 0, bad), (screen, True, {}))
        await ph.shot(f's-{label.split()[0]}-{w}x{h}')
        await ph.js("(document.querySelector('.cy-ph-screen:not([hidden])').scrollTop = 0, 1)")
    await ph.device(390, 664, touch=True)


# Whether each of these is whole on the screen, with nothing scrolled.
IN_SIGHT = """((...sel) => {
  const s = document.querySelector('.cy-ph-screen:not([hidden])');
  s.scrollTop = 0;
  return sel.map((q) => { const r = document.querySelector(q).getBoundingClientRect(); return r.width > 0 && r.top >= 0 && r.left >= -0.5 && r.right <= innerWidth + 0.5 && r.bottom <= innerHeight + 0.5; });
})"""
# Whether the secret card has room for all that is written on it, on either side: nothing sticks out over what is under it.
HOLDS = """((c) => [...document.querySelectorAll('#cy-ph-card *')].map((e) => e.getBoundingClientRect()).filter((r) => r.width && r.height)
  .every((r) => r.left >= c.left - 1 && r.right <= c.right + 1 && r.top >= c.top - 1 && r.bottom <= c.bottom + 1))(document.getElementById('cy-ph-card').getBoundingClientRect())"""


async def layouts():
    br = Browser()
    await br.start()
    try:
        tv = await big_screen(br, settings={'rounds': 3, 'turns': 1, 'ink': 'some', 'timer': 0, 'cats': None, 'custom': ''})
        await camera_on(tv)
        ada = await br.page(390, 664, 'Ada')
        await ada.device(390, 664, touch=True)
        offer = await tv.js("CY.inspect().offer")
        await ada.go(URL + '#j=' + offer)
        await ada.until("CY.inspect().answer", 15)
        await fits(ada, 'connect', ['#cy-ph-qr', '#cy-ph-giveup'], 'connect (the code to show)')
        qr = await ada.rect('#cy-ph-qr')
        check('... the code is big enough to read: at least 200 px on the smallest phone upright', qr[2] >= 200, True)
        await tv.js(f"__cam.show({json.dumps(await ada.js('CY.inspect().answer'))})")
        await ada.until("CY.inspect().screen === 'profile'", 20)
        await tv.js("__cam.show(null)")
        await tv.until(f"CY.inspect().offer !== {json.dumps(offer)}", 10)
        await fits(ada, 'profile', ['#cy-ph-nameinput', '#cy-ph-colours button:nth-of-type(10)', '#cy-ph-face', '#cy-ph-ready', '#cy-ph-back'], 'profile (name, colour, face)')
        check('... the name field is 16 px or more (iOS zooms into a smaller one)', await ada.js(
            "parseFloat(getComputedStyle(document.getElementById('cy-ph-nameinput')).fontSize) >= 16"), True)
        await ada.type_into('#cy-ph-nameinput', 'Ada')
        await ada.tap_on('#cy-ph-ready')
        bo = await join(br, tv, 'Bo', touch=True)
        cecilia = await join(br, tv, 'Cecilia', touch=True)
        phones = [ada, bo, cecilia]
        await fits(ada, 'wait', ['#cy-ph-start', '#cy-ph-edit'], 'wait (the waiting room)')
        await ada.tap_on('#cy-ph-start')
        await tv.until("CY.inspect().phase === 'reveal'", 4)
        await fits(ada, 'reveal', ['#cy-ph-card', '#cy-ph-seen'], 'reveal (the card)')
        s = await tv.state()
        out = by_id(s, phones)[s['cur']['cyclist']]
        for ph, who in ((out, 'whoever is out cycling'), (next(p for p in phones if p is not out), 'one who knows the word')):
            got = []
            for w, h, side in SIZES:
                await ph.device(w, h, touch=True, landscape=side)
                got.append(await ph.js(IN_SIGHT + "('#cy-ph-revh', '#cy-ph-card', '#cy-ph-seen')") + [await ph.js(HOLDS)])
            check(f'... the round, the card and its button in sight at once at each of those sizes, and the card has room for its text: {who}', got, [[True] * 4] * len(SIZES))
            await ph.device(390, 664, touch=True)
        for ph in phones:
            await hold_card(ph, True)
        await tv.until("CY.inspect().phase === 'draw'", 4)
        s = await tv.state()
        ph_of = by_id(s, phones)
        order = s['cur']['order']
        drawer = ph_of[order[0]]
        watcher = ph_of[order[1]]
        await drawer.stroke('#cy-ph-board', [(0.1, 0.1), (0.3, 0.3), (0.45, 0.2)], touch=True)   # within the ink
        await fits(drawer, 'board', ['#cy-ph-board', '#cy-ph-undo', '#cy-ph-done', '#cy-ph-peek'], 'board (drawing)')
        for w, h, side in SIZES:
            await drawer.device(w, h, touch=True, landscape=side)
            r = await drawer.js("(() => { const r = document.getElementById('cy-ph-board').getBoundingClientRect(); return [r.left, r.top, r.width, r.height, innerWidth, innerHeight]; })()")
            whole = r[0] >= 0 and r[1] >= 0 and r[0] + r[2] <= r[4] + 0.5 and r[1] + r[3] <= r[5] + 0.5
            check(f'... the board at {w} x {h}: square, all of it on the screen, and big', (abs(r[2] - r[3]) < 1.5, whole, r[2] >= 0.55 * min(w, h)), (True, True, True))
        await drawer.device(390, 664, touch=True)
        # a line drawn on a phone turned on its side lands where it was drawn
        await drawer.device(844, 340, touch=True, landscape=True)
        n0 = await tv.js("CY.inspect().cur.strokes")
        await drawer.stroke('#cy-ph-board', [(0.3, 0.75), (0.6, 0.75)], touch=True)
        await tv.until(f"CY.inspect().cur.strokes === {n0 + 1}", 3)
        pts = await tv.js("CY.test.tv().m.cur.strokes.at(-1).pts")
        check('... a line drawn on a phone on its side lands where it was drawn (board units)',
              (abs(pts[0] - 300) <= 3, abs(pts[1] - 750) <= 3, abs(pts[-2] - 600) <= 3, abs(pts[-1] - 750) <= 3), (True, True, True, True))
        await drawer.device(390, 664, touch=True)
        await fits(watcher, 'board', ['#cy-ph-board', '#cy-ph-peek'], 'watching (another draws)')
        # the peek at the card, held
        x, y = await watcher.press('#cy-ph-peek', True)
        peek = await watcher.js("(e => e ? e.innerText : null)(document.getElementById('cy-ph-peekcard'))")
        await watcher.release(x, y, True)
        check('Hold: your card, while held, and gone after', (bool(peek), await watcher.js("!document.getElementById('cy-ph-peekcard')")), (True, True))
        while await tv.js("CY.inspect().phase") == 'draw':
            turn, who = await tv.js("[CY.inspect().cur.turn, CY.inspect().cur.who]")
            await ph_of[who].tap_on('#cy-ph-done')
            await tv.until(f"CY.inspect().phase !== 'draw' || CY.inspect().cur.turn !== {turn}", 4)
        check('the turns all drawn: the votes', await tv.until("CY.inspect().phase === 'vote'", 4), True)
        await fits(ada, 'vote', ['#cy-ph-votes .cy-votebtn:nth-of-type(2)'], 'vote')
        await ada.tap_on('#cy-ph-votes .cy-votebtn:nth-of-type(1)')
        await fits(ada, 'vote', ['#cy-ph-voteok'], 'vote (chosen)')
        s = await tv.state()
        cyclist = s['cur']['cyclist']
        for pid, ph in ph_of.items():
            target = cyclist if pid != cyclist else [i for i in ph_of if i != cyclist][0]
            idx = await ph.js(f"CY.inspect().v.canVote.indexOf({json.dumps(target)})")
            await ph.tap_on(f'#cy-ph-votes .cy-votebtn:nth-of-type({idx + 1})')
            await ph.until("!!document.getElementById('cy-ph-voteok')", 2)
            await ph.tap_on('#cy-ph-voteok')
        await tv.until("CY.inspect().phase === 'guess'", 4)
        cy_ph = ph_of[cyclist]
        await fits(cy_ph, 'guess', ['#cy-ph-guessinput', '#cy-ph-guessgo', '#cy-ph-noidea'], 'guess (the cyclist)')
        check('... the guess field is 16 px or more', await cy_ph.js(
            "parseFloat(getComputedStyle(document.getElementById('cy-ph-guessinput')).fontSize) >= 16"), True)
        await cy_ph.type_into('#cy-ph-guessinput', 'qqqq')
        await cy_ph.tap_on('#cy-ph-guessgo')
        await tv.until("CY.inspect().phase === 'judge'", 4)
        judge = [ph for pid, ph in ph_of.items() if pid != cyclist][0]
        await fits(judge, 'judge', ['#cy-ph-yes', '#cy-ph-no'], 'judge')
        for pid, ph in ph_of.items():
            if pid != cyclist:
                await ph.tap_on('#cy-ph-no')
        await tv.until("CY.inspect().phase === 'result'", 4)
        await fits(ada, 'result', ['#cy-ph-next'], 'result')
        await tv.shot('s-tv-result-1440')
        for w, h in [(1920, 1080), (1280, 720), (1024, 768), (800, 1000)]:
            await tv.device(w, h, dpr=1)
            r = await tv.js("""(() => {
              const b = document.getElementById('cy-paper').getBoundingClientRect();
              const t = document.getElementById('cy-turn').getBoundingClientRect();
              return { board: [b.left, b.top, b.width, b.height], wide: document.documentElement.scrollWidth - innerWidth, turnW: t.width,
                       next: (n => { const r = n.getBoundingClientRect(); return [r.top, r.bottom]; })(document.getElementById('cy-next')) };
            })()""")
            bw = r['board']
            check(f'the big screen at {w} x {h}: the picture square and whole, nothing too wide',
                  (abs(bw[2] - bw[3]) < 1.5, bw[0] >= 0 and bw[0] + bw[2] <= w, r['wide'] <= 0, bw[2] >= (0.6 * min(w, h) if w > 860 else 0.5 * w)), (True, True, True, True))
            await tv.shot(f's-tv-result-{w}x{h}')
        await tv.device(1440, 900, dpr=1)
        await ada.tap_on('#cy-ph-next')
        for k in range(2):
            await tv.until("CY.inspect().phase === 'reveal'", 4)
            for ph in phones:
                await hold_card(ph, True)
            await tv.until("CY.inspect().phase === 'draw'", 4)
            await tv.click_on('#cy-turn .cy-linkbtn')   # skip
            await tv.click_on('#cy-turn .cy-linkbtn')
            await tv.click_on('#cy-turn .cy-linkbtn')
            await tv.until("CY.inspect().phase === 'vote'", 4)
            await tv.click_on('#cy-turn .cy-linkbtn')   # go on without the votes
            await tv.until("CY.inspect().phase === 'guess'", 4)
            await tv.click_on('#cy-turn .cy-linkbtn')   # go on without a guess
            await tv.until("CY.inspect().phase === 'result'", 4)
            await ada.tap_on('#cy-ph-next')
        check('the host can move every step on from the big screen', await tv.until("CY.inspect().phase === 'final'", 4), True)
        await fits(ada, 'final', ['#cy-ph-again'], 'final')
        await tv.shot('s-tv-final')
        for p in [tv] + phones:
            check(f'the sizes: no errors ({p.name})', p.errors, [])
    finally:
        await br.end()


# ── Ten players ──────────────────────────────────────────────────────────────

TEN = ['Ada', 'Bo', 'Cecilia', 'Dan', 'Eva', 'Maximiliana Berg', 'Gun', 'Hugo', 'Wilhelmina Öberg', 'Jon']
TV_SIZES = [(1920, 1080), (1280, 720), (1024, 768)]

# Of the elements `sel`: how many, how many not wholly in the window, and how
# far `box` (if any) would have to scroll to show all it holds.
ON_SCREEN = """((sel, box) => {
  const items = [...document.querySelectorAll(sel)];
  const b = box && document.querySelector(box);
  const out = items.filter((e) => { const r = e.getBoundingClientRect();
    return r.top < 0 || r.left < 0 || r.bottom > innerHeight + 0.5 || r.right > innerWidth + 0.5; }).length;
  return [items.length, out, b ? Math.max(0, b.scrollHeight - b.clientHeight) : 0, document.documentElement.scrollWidth > innerWidth];
})(%s, %s)"""


# A text in the big screen's column that takes a line more where a scrollbar makes the column narrower: gives how much
# room is left over the column's foot.
LONGER_BESIDE_A_BAR = """(() => {
  const box = document.getElementById('cy-turn'), p = box.querySelector('h2 + p'), foot = box.querySelector('.cy-turnfoot');
  const high = (w) => { p.style.width = w + 'px'; const h = p.offsetHeight; p.style.width = ''; return h; };
  for (p.textContent = 'x'; high(box.clientWidth) === high(box.clientWidth - 15);) p.textContent += ' x';
  return Math.floor(foot.getBoundingClientRect().top - foot.previousElementSibling.getBoundingClientRect().bottom - parseFloat(getComputedStyle(box).rowGap));
})()"""


async def all_on_screen(tv, sel, box, n, label):
    for w, h in TV_SIZES:
        await tv.device(w, h, dpr=1)
        got = await tv.js(ON_SCREEN % (json.dumps(sel), json.dumps(box)))
        check(f'{label} at {w} x {h}: all {n} on the screen, no scrolling', got, [n, 0, 0, False])
        await tv.shot(f't-{label.split()[0]}-{w}x{h}')
    await tv.device(1440, 900, dpr=1)


async def ten():
    br = Browser()
    await br.start()
    try:
        tv, phones = await table(br, TEN, settings={'rounds': 3, 'turns': 1, 'ink': 'some', 'timer': 0, 'cats': None, 'custom': ''})
        ada = phones[0]
        check('ten phones in', len((await tv.state())['players']), 10)
        kalle = await join(br, tv, 'Kalle', refused=True)
        check('an eleventh is turned away, and told why, on the phone and the big screen',
              (await kalle.js("['cy-ph-losth', 'cy-ph-losttext'].map((i) => document.getElementById(i).textContent)"),
               await tv.js("document.getElementById('cy-camnote').textContent"), len((await tv.state())['players'])),
              (['The game is full', 'Ten players is the most. Try again when someone has left.'], 'The game is full: ten players is the most.', 10))
        await br.close(kalle)
        check('the waiting room puts seven or more in two columns',
              await tv.js("getComputedStyle(document.getElementById('cy-plist')).gridTemplateColumns.split(' ').length"), 2)
        await all_on_screen(tv, '#cy-plist > li, #cy-start', None, 11, 'lobby: the players and Start')
        # with the players' own words each line says how many words, too
        await source(tv, True)
        check('with the players’ own words every line has its count', await tv.js(
            "[...document.querySelectorAll('#cy-plist .cy-pl-vip')].map(e => e.textContent).filter(x => /^no word yet/.test(x)).length"), 10)
        check('... and what the game waits for is told by number, with so many', (
            await tv.js("document.getElementById('cy-note').textContent"), await ada.until(
                "document.getElementById('cy-ph-waitnote').textContent === 'Write at least one word: the game cannot start without it.'", 3)),
            ('Waiting for words from 10 players.', True))
        await all_on_screen(tv, '#cy-plist > li, #cy-start, #cy-note', None, 12, 'words-lobby (the players’ own words): the players, Start and what it waits for')
        await tv.device(1280, 720, dpr=1)
        check('... the count is whole in the first line too, which is cut in columns as narrow as these', await tv.js(
            "(e => { const n = e.firstChild, r = document.createRange(); r.setStart(n, 0); r.setEnd(n, 'no word yet'.length); "
            "return [e.textContent, r.getBoundingClientRect().right <= e.getBoundingClientRect().right - 8]; })(document.querySelector('#cy-plist .cy-pl-vip'))"),
            ['no word yet · starts the game', True])
        await tv.device(1440, 900, dpr=1)
        await fits(ada, 'wait', ['#cy-ph-plist li:last-child', '#cy-ph-wcat', '#cy-ph-wword', '#cy-ph-wadd', '#cy-ph-door', '#cy-ph-start'], 'wait-words (ten in, words of their own)')
        await source(tv, False)
        await ada.device(390, 664, touch=False)
        await fits(ada, 'wait', ['#cy-ph-plist li:last-child', '#cy-ph-start'], 'wait (ten in)')
        await ada.click_on('#cy-ph-start')
        await tv.until("CY.inspect().phase === 'reveal'", 5)
        for k, ph in enumerate(phones):
            await hold_card(ph, k % 2 == 1)
        await tv.until("CY.inspect().phase === 'draw'", 5)
        s = await tv.state()
        ph_of = by_id(s, phones)
        drawn = 0
        for turn in range(10):
            if not await tv.until(f"CY.inspect().phase === 'draw' && CY.inspect().cur.turn === {turn}", 5):
                break
            s = await tv.state()
            ph = ph_of[s['cur']['who']]
            y = 0.1 + 0.08 * turn
            await ph.stroke('#cy-ph-board', [(0.2, y), (0.5, y + 0.02), (0.8, y)], touch=True)
            await tv.until(f"CY.inspect().cur.strokes === {turn + 1}", 3)
            await ph.tap_on('#cy-ph-done')
            drawn += 1
            if turn == 4:
                await all_on_screen(tv, '#cy-score > li', '.cy-side', 10, 'drawing: the scores')
        check('ten turns, one each', drawn, 10)
        await tv.until("CY.inspect().phase === 'vote'", 5)
        s = await tv.state()
        cyclist = s['cur']['cyclist']
        voters = [ph for pid, ph in ph_of.items() if pid != cyclist]
        await fits(voters[0], 'vote', ['#cy-ph-votes .cy-votebtn:nth-of-type(1)', '#cy-ph-votes .cy-votebtn:nth-of-type(9)'], 'vote (nine to choose from)')
        await all_on_screen(tv, '#cy-turn li, #cy-turn .cy-chip', '#cy-turn', 10, 'votes: who has voted')
        other = [pid for pid in ph_of if pid != cyclist][0]
        for pid, ph in ph_of.items():
            target = cyclist if pid != cyclist else other
            idx = await ph.js(f"CY.inspect().v.canVote.indexOf({json.dumps(target)})")
            await ph.tap_on(f'#cy-ph-votes .cy-votebtn:nth-of-type({idx + 1})')
            await ph.until("!!document.getElementById('cy-ph-voteok')", 2)
            await ph.tap_on('#cy-ph-voteok')
        await tv.until("CY.inspect().phase === 'guess'", 5)
        check('the count lists those who had votes, no one else', await tv.js(
            "[...document.querySelectorAll('#cy-turn .cy-bar-name')].map(e => e.textContent)"),
            [p['name'] for p in s['players'] if p['id'] == cyclist] + [p['name'] for p in s['players'] if p['id'] == other])
        cy_ph = ph_of[cyclist]
        await cy_ph.type_into('#cy-ph-guessinput', 'qqqq')
        await cy_ph.tap_on('#cy-ph-guessgo')
        await tv.until("CY.inspect().phase === 'judge'", 5)
        await all_on_screen(tv, '#cy-turn .cy-barrow, #cy-turn .cy-chip, #cy-turn .cy-linkbtn', '#cy-turn', 14,
                            'judging: the two voted for, the nine judges and the three buttons')
        await tv.device(1024, 768, dpr=1)
        bar = "(b => [b.offsetWidth - b.clientWidth, b.scrollHeight - b.clientHeight])(document.getElementById('cy-turn'))"
        high = 768 - await tv.js(LONGER_BESIDE_A_BAR) + 3
        await tv.device(1024, high - 60, dpr=1)
        had = await tv.js(bar)
        await tv.device(1024, high, dpr=1)
        check('... a scrollbar that came as the window was lower goes when all has room again', (had[0] > 0, await tv.js(bar)), (True, [0, 0]))
        await tv.device(1440, 900, dpr=1)
        for ph in voters:
            await ph.tap_on('#cy-ph-no')
        await tv.until("CY.inspect().phase === 'result'", 5)
        await ada.tap_on('#cy-ph-next')
        for k in range(2):
            await tv.until("CY.inspect().phase === 'reveal'", 5)
            for ph in phones:
                await hold_card(ph, True)
            await tv.until("CY.inspect().phase === 'draw'", 5)
            for _ in range(10):
                if await tv.js("CY.inspect().phase") != 'draw':
                    break
                await tv.click_on('#cy-turn .cy-linkbtn')   # skip the turn
            await tv.until("CY.inspect().phase === 'vote'", 5)
            await tv.click_on('#cy-turn .cy-linkbtn')
            await tv.until("CY.inspect().phase === 'guess'", 5)
            await tv.click_on('#cy-turn .cy-linkbtn')
            await tv.until("CY.inspect().phase === 'result'", 5)
            await ada.tap_on('#cy-ph-next')
        check('three rounds: the end', await tv.until("CY.inspect().phase === 'final'", 5), True)
        await all_on_screen(tv, '.cy-standings li', None, 10, 'final: the standings')
        await fits(ada, 'final', ['#cy-ph-standings li:last-child', '#cy-ph-again'], 'final (ten in)')
        for p in [tv] + phones:
            check(f'ten: no errors ({p.name})', p.errors, [])
    finally:
        await br.end()


# ── By a room's code, through a relay ────────────────────────────────────────

RELAY_PORT = int(os.environ.get('CY_RELAY_PORT', '8972'))
RELAY = f'ws://127.0.0.1:{RELAY_PORT}'
HERE = os.path.dirname(os.path.abspath(__file__))


class Relay:
    """The tests' own relay (relay-local.mjs), started and stopped as a
    section needs it."""

    def __init__(self, port=RELAY_PORT):
        self.port = port
        self.p = None

    def up(self):
        try:
            socket.create_connection(('127.0.0.1', self.port), 0.3).close()
            return True
        except OSError:
            return False

    async def start(self):
        for _ in range(50):   # (one that has just been stopped may take a moment to go)
            if not self.up():
                break
            await asyncio.sleep(0.1)
        else:
            raise RuntimeError(f'port {self.port} is taken: CY_RELAY_PORT for another')
        self.p = subprocess.Popen(['node', os.path.join(HERE, 'relay-local.mjs'), str(self.port), f'{ORIGIN}'],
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


async def join_room(br, code, name, touch=False, again_of=None, ready=True, w=390, h=664, camera=False):
    """A phone comes in by the room's code: the address in the big screen's
    code, as its camera opens it. One step."""
    ph = await phone(br, name, w=w, h=h, touch=touch, again_of=again_of, camera=camera, relay=RELAY)
    await ph.go(URL + '#r=' + code)
    if not await ph.until("CY.inspect().connected && CY.inspect().v", 10):
        raise RuntimeError(f'{name}: not in by the code {code}: ' + json.dumps(await ph.js(
            "(s => ({ screen: s.screen, relay: s.relay, lost: s.lost, note: document.getElementById('cy-ph-connote').textContent }))(CY.inspect())")))
    if ready:
        await named(ph, name, touch)
    return ph


# On the big screen: who was ever seen away, and the fewest players there were.
WATCH = """(() => {
  window.__away = [];
  window.__fewest = 99;
  setInterval(() => {
    const ps = CY.inspect().players;
    window.__fewest = Math.min(window.__fewest, ps.length);
    for (const p of ps) if (!p.online && !window.__away.includes(p.name)) window.__away.push(p.name);
  }, 20);
  return 1;
})()"""

TEXT = "(id => document.getElementById(id).textContent)"
# A code of the widest letters, and one of narrow ones, in the place of the room's: within its box, and its letters no
# smaller than a size in px.
WIDEST = """((id, least) => {
  const c = document.getElementById(id), keep = c.textContent, out = [];
  for (const s of ['WWWW', 'MWMW', 'JLJL']) { c.textContent = s; out.push(c.scrollWidth <= c.clientWidth + 1 && parseFloat(getComputedStyle(c).fontSize) >= least); }
  c.textContent = keep;
  return out;
})"""
SHOWN = "(id => { const e = document.getElementById(id); return !!e && !e.hidden && e.getClientRects().length > 0; })"


async def room():
    relay = Relay()
    await relay.start()
    br = Browser()
    await br.start()
    try:
        # ── the big screen ──
        tv = await big_screen(br, granted=True, relay=RELAY,
                              settings={'rounds': 3, 'turns': 1, 'ink': 'some', 'timer': 0, 'cats': None, 'custom': ''})
        s = await tv.state()
        code = s['room']
        check('a site with a relay: the game opens a room, under four letters with no vowel', (s['way'], s['relay'], bool(re.fullmatch(r'[BCDFGHJKLMNPQRSTVWXZ]{4}', code))),
              ('room', 'open', True))
        check('... the big screen\'s code is the page\'s address with the room\'s letters', s['joinUrl'], 'https://kvotab.se/cyklar.html#r=' + code)
        check('... and is drawn as a code to scan', await tv.js("!!document.querySelector('#cy-qr svg') && !document.getElementById('cy-qr').dataset.num"), True)
        check('... beside it the letters, and where to type them', (await tv.js(TEXT + "('cy-roomcode')"), await tv.js(TEXT + "('cy-roomtext')"), await tv.js(SHOWN + "('cy-step-code')")),
              (code, 'Or go to kvotab.se/cyklar on the phone and type the code', True))
        check('... no second step, and no camera: none is started, though it was allowed before',
              (await tv.js(SHOWN + "('cy-step2')"), s['cam'], await tv.js("__cam.calls")), (False, 'off', 0))
        check('... no numbers on what are no steps', await tv.js("getComputedStyle(document.querySelector('#cy-join .cy-steptext b')).display"), 'none')
        check('... under them, the other way in', (await tv.js(SHOWN + "('cy-wayline')"), await tv.js(TEXT + "('cy-waybtn')"), await tv.js(TEXT + "('cy-waytext')")),
              (True, 'No internet? Join over the Wi-Fi instead', ''))
        check('... the letters fit their box', await tv.js("(e => e.scrollWidth <= e.clientWidth + 1)(document.getElementById('cy-roomcode'))"), True)
        await tv.shot('k1-room-lobby')
        for w, h in TV_SIZES:
            await tv.device(w, h, dpr=1)
            got = await tv.js("""(() => {
              const inside = (e) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.left >= -0.5 && r.right <= innerWidth + 0.5; };
              const c = document.getElementById('cy-roomcode');
              return [inside(document.getElementById('cy-qr')), inside(c), c.scrollWidth <= c.clientWidth + 1, inside(document.getElementById('cy-waybtn')),
                document.documentElement.scrollWidth <= innerWidth];
            })()""")
            check(f'the join card by a room\'s code at {w} x {h}: the code, the letters and the other way within the screen', got, [True, True, True, True, True])
            check('... and so would the widest code there is, and one of narrow letters, at a size to read across a room', await tv.js(WIDEST + "('cy-roomcode', 56)"), [True, True, True])
            await tv.shot(f'k1-room-lobby-{w}x{h}')
        await tv.device(1440, 900, dpr=1)
        await tv.js(WATCH)

        # ── in by the code scanned: one step ──
        ada = await join_room(br, code, 'Ada', ready=False)
        check('a phone opens the address in the code: it is in, with nothing to show to a camera',
              (await ada.until("CY.inspect().screen === 'profile'", 5), await ada.js(SHOWN + "('cy-ph-qr')"), await ada.js("CY.inspect().relay")), (True, False, 'open'))
        check('... the big screen says a phone is in, beside the letters', (await tv.until(SHOWN + "('cy-roomnote') && " + TEXT + "('cy-roomnote') !== ''", 4),
                                                                           await tv.js(TEXT + "('cy-roomnote')")), (True, 'A phone is in: its player is choosing a name.'))
        # its connection goes while it chooses a name: what was typed stays
        await ada.type_into('#cy-ph-nameinput', 'Ad')
        await ada.js("(CY.test.ph().relay.ws.close(), 1)")
        check('a phone choosing its name loses its connection for a moment: it is back by itself', await ada.until("CY.inspect().relay === 'open' && CY.inspect().connected", 6), True)
        await asyncio.sleep(0.4)
        check('... still choosing, with what it had typed', (await ada.js("CY.inspect().screen"), await ada.js("document.getElementById('cy-ph-nameinput').value")), ('profile', 'Ad'))
        await ada.type_into('#cy-ph-nameinput', 'Ada')
        await ada.click_on('#cy-ph-ready')
        check('... and in the waiting room once it has a name', (await ada.until("CY.inspect().screen === 'wait'", 5), await tv.until("CY.inspect().players.some(p => p.name === 'Ada')", 4)), (True, True))

        # ── in by the letters typed ──
        bo = await phone(br, 'Bo', touch=True, relay=RELAY)
        await bo.go(URL)
        check('the page opened plainly on a phone: a game is joined by its letters', (await bo.until("CY.inspect().screen === 'start'", 5), await bo.js(SHOWN + "('cy-ph-codeform')"),
                                                                                    await bo.reachable('#cy-ph-code'), await bo.reachable('#cy-ph-codego')), (True, True, True, True))
        check('... its field is 16 px or more (iOS zooms into a smaller one)', await bo.js("parseFloat(getComputedStyle(document.getElementById('cy-ph-code')).fontSize) >= 16"), True)
        await fits(bo, 'start', ['#cy-ph-code', '#cy-ph-codego', '#cy-ph-pocket', '#cy-ph-astv'], 'start (the letters to type)')
        await bo.shot('k2-start-code')
        await bo.type_into('#cy-ph-code', 'abc')
        await bo.tap_on('#cy-ph-codego')
        check('... three letters are no code, and it says so', (await bo.js(TEXT + "('cy-ph-codenote')"), await bo.js("CY.inspect().screen")), ('A code is four letters.', 'start'))
        wrong = 'ZZZZ' if code != 'ZZZZ' else 'XXXX'
        await bo.type_into('#cy-ph-code', wrong.lower())
        await bo.tap_on('#cy-ph-codego')
        check('... letters that no game has: it says so, and asks again', (await bo.until(TEXT + "('cy-ph-codenote').includes('No game')", 8), await bo.js(TEXT + "('cy-ph-codenote')"),
                                                                         await bo.js("CY.inspect().screen"), await bo.js(SHOWN + "('cy-ph-codeform')")),
              (True, f'No game has the code {wrong}. Check it on the big screen.', 'start', True))
        await bo.type_into('#cy-ph-code', f' {code[:2].lower()} {code[2:].lower()}')
        await bo.tap_on('#cy-ph-codego')
        check('... the game\'s letters, in small letters with a space among them: in', await bo.until("CY.inspect().connected && CY.inspect().screen === 'profile'", 10), True)
        check('... at the address a scanned code gives', await bo.js("location.hash"), '#r=' + code)
        await named(bo, 'Bo', True)
        cecilia = await join_room(br, code, 'Cecilia')
        dan = await join_room(br, code, 'Dan', touch=True, camera=True)
        phones = [ada, bo, cecilia, dan]
        check('four phones in by the code', (await tv.until("CY.inspect().players.filter(p => p.name).length === 4", 5), await tv.js("CY.inspect().links.length")), (True, 4))
        await tv.js("(window.__fewest = 99, 1)")

        # ── a phone lets others in: the same code, no camera ──
        check('a phone is told the room\'s letters', await dan.until("CY.inspect().v.room === " + json.dumps(code), 4), True)
        url = await door_open(dan, touch=True)
        d = await dan.js("CY.inspect().door")
        check('Let a player in, on a phone: the room\'s code and its letters', (url, d['room'], await dan.js(TEXT + "('cy-door-code')"), await dan.js(TEXT + "('cy-door-codetext')")),
              ('https://kvotab.se/cyklar.html#r=' + code, code, code, 'Or they go to kvotab.se/cyklar on their phone and type the code'))
        check('... no camera: there is no answer to read', (d['cam'], await dan.js("__cam.calls"), await dan.js(SHOWN + "('cy-door-camstep')")), ('off', 0, False))
        check('... the widest code there is fits there too', await dan.js(WIDEST + "('cy-door-code', 36)"), [True, True, True])
        await dan.shot('k3-door-room')
        await door_close(dan)

        # ── the waiting room: connections that go for a moment ──
        await cecilia.js("(CY.test.ph().relay.ws.close(), 1)")
        check('a phone in the waiting room loses its connection: its place is held', await tv.until("CY.inspect().held.length === 1", 3), True)
        check('... it is back by itself, and its place let go of', (await cecilia.until("CY.inspect().relay === 'open' && CY.inspect().connected", 6),
                                                                 await tv.until("CY.inspect().held.length === 0 && CY.inspect().links.length === 4", 4)), (True, True))
        check('... never out of the players, and still in the waiting room with its name', (await tv.js("__fewest"), await cecilia.js("CY.inspect().screen"),
                                                                                           [p['name'] for p in (await tv.state())['players']]), (4, 'wait', ['Ada', 'Bo', 'Cecilia', 'Dan']))
        # the page opened anew: the same player, no name asked
        cecilia2 = await phone(br, 'Cecilia', again_of=cecilia, relay=RELAY)
        await br.close(cecilia)
        await cecilia2.go(URL + '#r=' + code)
        check('a phone that opens the page anew in the waiting room: back as itself, no name asked', (await cecilia2.until("CY.inspect().screen === 'wait'", 8),
                                                                                                    await tv.js("__fewest"), await tv.js("CY.inspect().players.length")), (True, 4, 4))
        phones[2] = cecilia = cecilia2

        # ── a game ──
        await ada.click_on('#cy-ph-start')
        await tv.until("CY.inspect().phase === 'reveal'", 4)
        for ph in phones:
            await hold_card(ph, ph in (bo, dan))
        await tv.until("CY.inspect().phase === 'draw'", 4)
        s = await tv.state()
        ph_of = by_id(s, phones)
        order = s['cur']['order']
        first, second = ph_of[order[0]], ph_of[order[1]]
        t1 = first in (bo, dan)
        await first.stroke('#cy-ph-board', [(0.2, 0.3), (0.4, 0.35), (0.6, 0.3)], touch=t1)
        check('a line drawn reaches the game through the relay, and the other phones', (await tv.until("CY.inspect().cur.strokes === 1", 4),
                                                                                       await second.until("CY.inspect().pic.length === 1", 4)), (True, True))
        # the one drawing loses the connection
        await first.js("(CY.test.ph().relay.ws.close(), 1)")
        check('the phone that is drawing loses its connection: it says so, over its board', (await first.until("CY.inspect().away", 3),
                                                                                             await first.js(TEXT + "('cy-ph-awaytext')")), (True, 'No contact with the game. Trying again…'))
        check('... and is back by itself', await first.until("CY.inspect().relay === 'open' && CY.inspect().connected && !CY.inspect().away", 6), True)
        await tv.until("CY.inspect().held.length === 0", 4)
        s = await tv.state()
        check('... it is still its turn, no one was marked away, and its line is there', (s['cur']['who'], await tv.js("__away"), s['cur']['strokes']), (order[0], [], 1))
        ink = await first.js("CY.inspect().ink")
        check('... the phone has the picture and its ink again, and can take its line back', (await first.until("CY.inspect().pic.length === 1", 3), ink == s['cur']['ink'],
                                                                                              await first.js("!document.getElementById('cy-ph-undo').disabled")), (True, True, True))
        await first.stroke('#cy-ph-board', [(0.2, 0.6), (0.5, 0.65)], touch=t1)
        check('... and draws on', await tv.until("CY.inspect().cur.strokes === 2", 4), True)
        await (first.tap_on if t1 else first.click_on)('#cy-ph-undo')
        await (first.tap_on if t1 else first.click_on)('#cy-ph-undo')
        check('... both lines taken back, the one from before the gap too', (await tv.until("CY.inspect().cur.strokes === 0", 4), await first.until("CY.inspect().pic.length === 0", 3),
                                                                             await second.until("CY.inspect().pic.length === 0", 3)), (True, True, True))
        await first.stroke('#cy-ph-board', [(0.3, 0.4), (0.5, 0.5), (0.7, 0.4)], touch=t1)
        await tv.until("CY.inspect().cur.strokes === 1", 4)

        # the game's own connection goes
        await tv.js("(CY.test.tv().relay.ws.close(), 1)")
        check('the game loses its connection: the phones say that it is away', (await second.until("CY.inspect().away", 3), await second.js(TEXT + "('cy-ph-awaytext')")),
              (True, 'The game is away. Waiting for it to come back…'))
        check('... the game finds its way back, and every phone with it', (await tv.until("CY.inspect().relay === 'open' && CY.inspect().links.length === 4 && CY.inspect().held.length === 0", 8),
                                                                           await everyone_sees(phones, "CY.inspect().connected && !CY.inspect().away", 6)), (True, True))
        s = await tv.state()
        check('... the same room, the same turn, no one marked away', (s['room'], s['cur']['who'], s['cur']['strokes'], await tv.js("__away")), (code, order[0], 1, []))
        await (first.tap_on if t1 else first.click_on)('#cy-ph-done')
        check('... and the game goes on: the next player draws', await tv.until(f"CY.inspect().cur.who === {json.dumps(order[1])}", 4), True)

        # a phone's page is closed: held a while, then away
        t2 = second in (bo, dan)
        await second.stroke('#cy-ph-board', [(0.3, 0.7), (0.6, 0.75)], touch=t2)
        await tv.until("CY.inspect().cur.strokes === 2", 4)
        await tv.js(LASTS % 'CY.inspect().held.length')
        await br.close(second)
        check('a phone whose page is closed: its place is held at first, and it is not yet away', (await tv.until("CY.inspect().held.length === 1", 3),
                                                                                                   (await tv.state())['players'][[p['id'] for p in s['players']].index(order[1])]['online']), (True, True))
        gone = await tv.until(f"!CY.inspect().players.find(p => p.id === {json.dumps(order[1])}).online", 14)
        took = await tv.js('__lasted') if await tv.until("__lasted !== null", 2) else None
        check('... then it is away, some eight seconds on', (gone, took is not None and 7.5 < took < 12 or took), (True, True))
        check('... its turn goes by, and the big screen offers to let a phone back in', (await tv.until(f"CY.inspect().cur.who === {json.dumps(order[2])}", 4),
                                                                                        await tv.js("!document.getElementById('cy-letin').hidden")), (True, True))
        await tv.click_on('#cy-letin')
        check('Let a phone back in: the room\'s code and letters, and no camera', (await tv.js("!document.getElementById('cy-rejoin').hidden"), await tv.js("!!document.querySelector('#cy-qr2 svg')"),
                                                                                  await tv.js(TEXT + "('cy-rejoin-code')"), await tv.js(SHOWN + "('cy-cam-slot2')"), await tv.js("CY.inspect().cam"), await tv.js("__cam.calls")),
              (True, True, code, False, 'off', 0))
        check('... the widest code there is fits there too', await tv.js(WIDEST + "('cy-rejoin-code', 36)"), [True, True, True])
        check('... it says that a phone with the game open comes back by itself', await tv.js(TEXT + "('cy-rejoin-text')"),
              f'A phone that still has the game open comes back by itself. One that does not: scan the code, or go to kvotab.se/cyklar and type {code}. A new player plays from the next round.')
        await tv.shot('k4-rejoin-room')
        # the way in changes while the panel is open (as when the relay is lost for a while): the panel follows
        await tv.js("(document.getElementById('cy-waybtn').click(), 1)")
        check('the way in changed under the open panel: it shows the Wi-Fi\'s code, with the camera for the answer in it',
              ((await tv.state())['way'], await tv.js("!document.getElementById('cy-rejoin').hidden"), (await tv.state())['joinUrl'].startswith('https://kvotab.se/cyklar.html#j='),
               await tv.js("!!document.querySelector('#cy-qr2 svg')"), await tv.js("document.getElementById('cy-cam-slot2').contains(document.getElementById('cy-cam'))"),
               await tv.js(SHOWN + "('cy-cam-slot2')"), await tv.js(SHOWN + "('cy-rejoin-code')")),
              ('direct', True, True, True, True, True, False))
        await tv.js("(document.getElementById('cy-waybtn').click(), 1)")
        check('... and back: the room\'s code and letters again, the camera off and out of the panel',
              ((await tv.state())['way'], await tv.js("!document.getElementById('cy-rejoin').hidden"), await tv.js(TEXT + "('cy-rejoin-code')"), await tv.js(SHOWN + "('cy-cam-slot2')"),
               await tv.js("document.getElementById('cy-cam-slot2').contains(document.getElementById('cy-cam'))"), await tv.js("CY.inspect().cam")),
              ('room', True, code, False, False, 'off'))
        back = await join_room(br, code, second.name, again_of=second, ready=False, touch=t2)
        check('the phone opens the page again: the same player, back with the picture', (await tv.until(f"CY.inspect().players.find(p => p.id === {json.dumps(order[1])}).online", 5),
                                                                                         await tv.js("CY.inspect().players.length"), await back.until("CY.inspect().screen === 'board' && CY.inspect().pic.length === 2", 5)),
              (True, 4, True))
        check('... the panel closes by itself', await tv.until("document.getElementById('cy-rejoin').hidden", 3), True)
        phones = [back if p is second else p for p in phones]

        # ── the waiting room again: the Wi-Fi way chosen, a phone in by two scans beside the others ──
        await end_game(tv)
        check('the game ended at the big screen: the waiting room, by the room\'s code as before', (await tv.until("CY.inspect().phase === 'lobby'", 4), await tv.js("CY.inspect().way"),
                                                                                                    await tv.js("CY.inspect().cam"), await tv.js("CY.inspect().links.length")), (True, 'room', 'off', 4))
        await tv.click_on('#cy-waybtn')
        s = await tv.state()
        check('the Wi-Fi chosen: the big screen\'s own code and the step with the camera', (s['way'], '#j=' in s['joinUrl'], await tv.js(SHOWN + "('cy-step2')"), await tv.js(SHOWN + "('cy-step-code')"),
                                                                                           await tv.js(TEXT + "('cy-waybtn')"), await tv.js("document.getElementById('cy-qr').dataset.num !== undefined")),
              ('direct', True, True, False, 'Join by a room code instead', True))
        check('... the camera, allowed before, starts by itself', await tv.until("CY.inspect().cam === 'on'", 6), True)
        check('... the phones that are in stay in, and are no longer told the letters', (await tv.js("CY.inspect().links.length"), await everyone_sees(phones, "CY.inspect().connected && CY.inspect().v.room === ''", 4)),
              (4, True))
        await tv.shot('k5-wifi-chosen')
        eve = await join(br, tv, 'Eve')
        check('a phone in over the Wi-Fi, by two scans, beside those in by the code', (await tv.until("CY.inspect().players.filter(p => p.name).length === 5", 5), await eve.js("CY.inspect().relay"),
                                                                                      await tv.js("CY.inspect().links.length")), (True, '', 5))
        await tv.click_on('#cy-waybtn')
        check('back to the room\'s code: the same letters, the camera off again', (await tv.until("CY.inspect().way === 'room' && CY.inspect().cam === 'off'", 4), await tv.js(TEXT + "('cy-roomcode')"),
                                                                                  await tv.js(SHOWN + "('cy-step2')"), await tv.js("CY.inspect().links.length")), (True, code, False, 5))

        # ── a player taken out ──
        dan = [p for p in phones if p.name == 'Dan'][0]
        n = await tv.js("[...document.querySelectorAll('#cy-plist li')].findIndex(li => li.textContent.includes('Dan')) + 1")
        await tv.click_on(f'#cy-plist li:nth-of-type({n}) .cy-pl-x')
        check('a player taken out in the waiting room: their phone is told so', (await dan.until("CY.inspect().lost && CY.inspect().relay === 'gone'", 5), await dan.js(TEXT + "('cy-ph-losttext')"),
                                                                              await dan.js("CY.inspect().away")), (True, 'You were taken out of the game.', False))
        await asyncio.sleep(1.2)
        check('... and does not come back by itself', sorted(p['name'] for p in (await tv.state())['players']), ['Ada', 'Bo', 'Cecilia', 'Eve'])
        phones = [p for p in phones if p is not dan]

        # ── How to play ──
        await tv.click_on('#cy-helpbtn')
        text = await tv.js("document.getElementById('cy-help-body').innerText")
        check('How to play, on a site with a relay: the code or its letters, the server, the Wi-Fi as the other way, phones that come back by themselves',
              ['type the four letters' in text, 'kvotab.se/cyklar' in text, 'small server on the internet' in text, 'No internet? Join over the Wi-Fi instead' in text,
               'finds its way back by itself' in text, 'No server is used' in text, '{addr}' in text], [True, True, True, True, True, False, False])
        await tv.click_on('#cy-help [data-close]')

        # ── the relay out of reach, and back ──
        # (one phone's own connection goes first, and its place is held for a moment: that is over while the relay is away)
        await tv.js("(tv => { const p = tv.m.players.find(p => p.name === 'Ada'); tv.links.get(p.id).onclose('left'); return 1; })(CY.test.tv())")
        # (what the big screen says as it finds out, kept by the page: a moment later it lets the phones in another way)
        await tv.js("""(window.__lost = null, (function look() {
          const s = CY.inspect();
          if (s.relay === 'lost') window.__lost = [s.way, document.getElementById('cy-qrnote').textContent];
          else setTimeout(look, 20);
        })(), 1)""")
        relay.stop()
        check('the relay out of reach: a phone in by the code says that it has no contact', (await phones[0].until("CY.inspect().away", 12), await phones[0].js(TEXT + "('cy-ph-awaytext')")),
              (True, 'No contact with the game. Trying again…'))
        await asyncio.sleep(1.0)
        check('... over all of what it shows, which takes no touch meanwhile', await phones[0].js("""(() => {
          const a = document.getElementById('cy-ph-away').getBoundingClientRect();
          const hit = document.elementFromPoint(innerWidth / 2, innerHeight * 0.45);
          return [a.width >= innerWidth - 1, a.height >= innerHeight - 1, !!hit && !!hit.closest('#cy-ph-away'), getComputedStyle(document.getElementById('cy-ph-away')).opacity];
        })()"""), [True, True, True, '1'])
        await phones[0].shot('k6-phone-no-contact')
        check('... the big screen says so too, and waits a moment', (await tv.until("!!__lost", 12), await tv.js("__lost")), (True, ['room', 'No contact with the game’s server. Trying again…']))
        check('... then it lets the phones in over the Wi-Fi, and says why', (await tv.until("CY.inspect().way === 'direct'", 9), await tv.js(TEXT + "('cy-waytext')"), await tv.js(TEXT + "('cy-waybtn')"),
                                                                             '#j=' in await tv.js("CY.inspect().joinUrl"), await tv.until("CY.inspect().cam === 'on'", 6)),
              (True, 'The game’s server cannot be reached, so the phones join over the Wi-Fi.', 'Try the server again', True, True))
        check('... the phone in over the Wi-Fi is still in; those in by the code keep their places, and are told of as on their way back', (await tv.until("CY.inspect().awaited.length === 3", 12),
              sorted(await tv.js("[...document.querySelectorAll('#cy-plist li')].map(li => [li.querySelector('.cy-pl-name').textContent, li.innerText.includes('on the way back')])"))),
              (True, [['Ada', True], ['Bo', True], ['Cecilia', True], ['Eve', False]]))
        check('... no game starts without them, and it says why', (await tv.js("document.getElementById('cy-start').disabled"), await tv.js(TEXT + "('cy-note')")), (True, 'No contact with the game’s server. Trying again…'))
        await tv.shot('k6-relay-gone')
        await relay.start()
        check('the relay back: the game opens its room again under its letters, and the big screen shows them again', (await tv.until("CY.inspect().relay === 'open' && CY.inspect().way === 'room'", 14),
                                                                                                                    await tv.js("CY.inspect().room"), await tv.js("CY.inspect().cam"), await tv.js(TEXT + "('cy-waytext')")),
              (True, code, 'off', ''))
        # Each phone is back by itself, or at Try again: the tests' relay,
        # started anew, has forgotten the room (the real one keeps a room
        # for ten minutes), so a phone that comes before the game has opened
        # it again finds no game. Their places have been kept.
        tried = 0
        for ph in phones:
            await ph.until("CY.inspect().connected || CY.inspect().lost", 14)
            if await ph.js("CY.inspect().lost"):
                tried += 1
                check(f'... {ph.name}, back before the game: told that the game is over, with Try again', (await ph.js(TEXT + "('cy-ph-losttext')"), await ph.reachable('#cy-ph-retry')),
                      ('The game is over, or its page was closed.', True))
                await (ph.tap_on if ph.name == 'Bo' else ph.click_on)('#cy-ph-retry')
                await ph.until("typeof CY === 'object' && CY.inspect().connected", 10)
            await named(ph, ph.name, ph.name == 'Bo')
        back = [await ph.until("CY.inspect().connected && CY.inspect().screen === 'wait' && !CY.inspect().away", 8) for ph in phones]
        print(f'      ({tried} of {len(phones)} phones needed Try again)')
        check('... and the phones in by them are back in the waiting room, by themselves or at Try again, in the places they had', (back, await tv.until("CY.inspect().links.length === 4 && !CY.inspect().awaited.length", 6),
                                                                                                                            sorted(p['name'] for p in (await tv.state())['players'])),
              ([True, True, True], True, ['Ada', 'Bo', 'Cecilia', 'Eve']))

        # ── the big screen's page is closed ──
        await br.close(tv)
        check('the big screen\'s page is closed: a phone is told that the game is over', (await phones[0].until("CY.inspect().lost && CY.inspect().screen === 'lost'", 10),
                                                                                        await phones[0].js(TEXT + "('cy-ph-losttext')"), await phones[0].reachable('#cy-ph-retry')),
              (True, 'The game is over, or its page was closed.', True))
        await phones[0].shot('k7-game-over')
        await phones[0].click_on('#cy-ph-retry')
        check('... Try again finds no game under the letters, and asks for others', (await phones[0].until("typeof CY === 'object' && CY.inspect().screen === 'start' && " + TEXT + "('cy-ph-codenote') !== ''", 8),
                                                                                    await phones[0].js(TEXT + "('cy-ph-codenote')")), (True, f'No game has the code {code}. Check it on the big screen.'))
        for p in br.pages:
            check(f'by a room\'s code: no errors ({p.name})', p.errors, [])
    finally:
        await br.end()

    # ── with phones only, in Swedish, and a site with no relay ──
    br = Browser()
    await br.start()
    try:
        hanna = await pocket_host(br, 'Hanna', relay=RELAY)
        await hanna.click_on('#cy-ph-pocket')
        await hanna.until("CY.inspect().role === 'pocket' && CY.inspect().screen === 'profile'", 5)
        await named(hanna, 'Hanna')
        check('a game on a phone has a room too, and its phone is told the letters', await hanna.until("CY.inspect().tv.room && CY.inspect().v.room === CY.inspect().tv.room", 6), True)
        pcode = await hanna.js("CY.inspect().tv.room")
        url = await door_open(hanna)
        check('... Let a player in shows the room\'s code and letters, and starts no camera', (url, await hanna.js(TEXT + "('cy-door-code')"), await hanna.js("CY.inspect().door.cam"), await hanna.js("__cam.calls")),
              ('https://kvotab.se/cyklar.html#r=' + pcode, pcode, 'off', 0))
        await fits(hanna, 'wait', ['#cy-door-qr', '#cy-door-code', '#cy-door [data-close]'], 'door (the room\'s code on a phone)')
        ivar = await join_room(br, pcode, 'Ivar', touch=True)
        check('... a phone comes in by them, and the code stays up for the next', (await hanna.until("CY.inspect().tv.players.filter(p => p.name).length === 2", 5), await hanna.js("CY.inspect().door.open"),
                                                                                  await hanna.js("CY.inspect().door.url")), (True, True, url))
        await door_close(hanna)
        await br.close(hanna)
        check('the phone that runs the game closes its page: the others are told that the game is over', (await ivar.until("CY.inspect().lost && CY.inspect().screen === 'lost'", 10),
                                                                                                        await ivar.js(TEXT + "('cy-ph-losttext')")), (True, 'The game is over, or its page was closed.'))

        tv = await big_screen(br, lang='sv', relay=RELAY)
        scode = await tv.js("CY.inspect().room")
        check('in Swedish: the letters, where to type them, and the other way', (await tv.js(TEXT + "('cy-roomtext')"), await tv.js(TEXT + "('cy-waybtn')"),
                                                                              await tv.js("document.querySelector('#cy-step-code [data-t=roomNeeds]').textContent")),
              ('Eller gå till kvotab.se/cyklar på telefonen och skriv koden', 'Inget internet? Gå med över wifi i stället', 'Telefonerna behöver internet; de behöver inte vara på samma wifi.'))
        await tv.click_on('#cy-helpbtn')
        text = await tv.js("document.getElementById('cy-help-body').innerText")
        check('... and How to play', ['en liten server på internet' in text, 'kvotab.se/cyklar' in text, 'hittar tillbaka av sig själv' in text, 'Ingen server används' in text], [True, True, True, False])
        await tv.click_on('#cy-help [data-close]')
        jon = await join_room(br, scode, 'Jon')
        await jon.js("(CY.test.ph().relay.ws.close(), 1)")
        check('... a phone that loses its connection says so in Swedish', (await jon.until("CY.inspect().away", 3), await jon.js(TEXT + "('cy-ph-awaytext')")), (True, 'Ingen kontakt med spelet. Försöker igen…'))
        await jon.shot('k8-away-sv')
        check('... and is back', await jon.until("CY.inspect().connected && !CY.inspect().away", 6), True)
        await br.close(tv)

        # no relay: everything as on a site without one
        tv = await big_screen(br)
        s = await tv.state()
        check('a site with no relay: no room, the big screen\'s own code and the camera\'s step, no other way offered',
              (s['way'], s['room'], s['relay'], '#j=' in s['joinUrl'], await tv.js(SHOWN + "('cy-step2')"), await tv.js(SHOWN + "('cy-step-code')"), await tv.js(SHOWN + "('cy-wayline')")),
              ('direct', '', '', True, True, False, False))
        await tv.click_on('#cy-helpbtn')
        text = await tv.js("document.getElementById('cy-help-body').innerText")
        check('... How to play says that the phones talk directly, and of no letters to type', ['No server is used' in text, 'four letters' in text, '{addr}' in text], [True, False, False])
        await tv.click_on('#cy-help [data-close]')
        lone = await phone(br, 'Lone', touch=True)
        await lone.go(URL)
        check('... the page opened plainly on a phone asks for no letters', (await lone.until("CY.inspect().screen === 'start'", 5), await lone.js(SHOWN + "('cy-ph-codeform')")), (True, False))
        await lone.go(URL + '#r=BCDF')
        check('... and an address with a room\'s letters does not work there', await lone.until("typeof CY === 'object' && CY.inspect().screen === 'bad'", 5), True)
        # the short address: the folder of the game's files answers without .html, and sends a phone on to the page
        await lone.go(ORIGIN + '/cyklar')
        check('the short address, with no .html: the game\'s page', (await lone.until("typeof CY === 'object' && CY.inspect().screen === 'start'", 8), await lone.js("location.pathname")), (True, '/cyklar.html'))
        await lone.go(ORIGIN + '/cyklar/?from=short#j=abc')
        check('... what follows it in the address goes along: a code after the #, and what is after a ?',
              (await lone.until("typeof CY === 'object' && CY.inspect().role === 'phone'", 8), await lone.js("[location.pathname, location.search, location.hash]")), (True, ['/cyklar.html', '?from=short', '#j=abc']))
        # a copy of the site at another address than the site's (as this test's is), told nothing: it goes by the
        # page's own scripts, which give the site's relay to the site's pages only
        copy = await big_screen(br, relay=False)
        check('a copy of the site served from another address, told nothing: it has no relay, and asks nothing of the site\'s',
              (await copy.js("typeof window.__kvotRelay"), await copy.js("CY_NET.relayAddress()"), (await copy.state())['way'], (await copy.state())['relay'], await copy.js("CY.test.tv().relay === null"),
               await copy.js(SHOWN + "('cy-step-code')")),
              ('undefined', '', 'direct', '', True, False))
        for p in br.pages:
            check(f'phones only, Swedish, no relay: no errors ({p.name})', p.errors, [])
    finally:
        await br.end()
        relay.stop()


# ── The look: a sketchbook by day, a blackboard by night ──────────────────

def _lum(rgb):
    def f(c):
        c /= 255
        return c / 12.92 if c <= 0.03928 else ((c + 0.055) / 1.055) ** 2.4
    return 0.2126 * f(rgb[0]) + 0.7152 * f(rgb[1]) + 0.0722 * f(rgb[2])


def contrast(a, b):
    """The contrast of two colours written #rrggbb, as WCAG counts it."""
    la, lb = (_lum([int(c[i:i + 2], 16) for i in (1, 3, 5)]) for c in (a, b))
    return (max(la, lb) + 0.05) / (min(la, lb) + 0.05)


# The look's colours on one of the game's surfaces, as the browser has them.
PALETTE = """((sel) => { const s = getComputedStyle(document.querySelector(sel)), o = {};
  for (const k of ['--bg-primary', '--bg-secondary', '--cy-bg', '--text-primary', '--text-secondary', '--text-muted', '--link-color', '--accent-fill',
    '--cy-good', '--cy-bad', '--cy-hurry', '--cy-go-ink', '--cy-line']) o[k] = s.getPropertyValue(k).trim();
  return o; })"""

# Where the cyclist under the bar is at a share of its ride, and what it touches there: [left, top, right, bottom], and
# every button, link, field, picture and row of the page that it shares any room with.
RIDER = """((share) => {
  const bar = document.querySelector('.cy-bar');
  const a = bar.getAnimations({ subtree: true }).find((x) => x.animationName === 'cy-ride');
  if (!a) return null;
  const whole = a.effect.getComputedTiming().duration;
  a.pause(); a.currentTime = whole * share;
  const s = getComputedStyle(bar, '::after'), b = bar.getBoundingClientRect();
  const tx = new DOMMatrixReadOnly(s.transform).m41;
  const r = { left: b.left + tx, top: b.bottom + parseFloat(s.marginTop || 0), w: parseFloat(s.width), h: parseFloat(s.height) };
  r.right = r.left + r.w; r.bottom = r.top + r.h;
  const hit = [...document.querySelectorAll('#cy-tv button, #cy-tv a, #cy-tv input, #cy-tv canvas, #cy-tv video, #cy-tv .cy-sc, #cy-tv .cy-pl, #cy-tv .cy-card, #cy-tv .cy-paper')]
    .filter((e) => e.getClientRects().length && !e.closest('.cy-bar')).filter((e) => { const q = e.getBoundingClientRect();
      return q.left < r.right - 0.5 && q.right > r.left + 0.5 && q.top < r.bottom - 0.5 && q.bottom > r.top + 0.5; })
    .map((e) => e.id || e.className);
  a.play();
  return { box: [r.left, r.top, r.right, r.bottom].map((v) => Math.round(v * 10) / 10), hit, opacity: s.opacity, takes: s.pointerEvents, wide: innerWidth, high: r.h };
})"""

LOOK_PAIRS = [(fg, bg) for fg in ('--text-primary', '--text-secondary', '--text-muted', '--link-color', '--accent-fill', '--cy-good', '--cy-bad', '--cy-hurry')
              for bg in ('--bg-primary', '--bg-secondary', '--cy-bg')] + [('--cy-go-ink', '--accent-fill')]


async def look():
    br = Browser()
    await br.start()
    try:
        tv, phones = await table(br, ['Ada', 'Bo', 'Cecilia'], settings={'rounds': 3, 'turns': 1, 'ink': 'some', 'timer': 0, 'cats': None, 'custom': ''})
        ada, bo, cecilia = phones
        theme = lambda t: f"(document.documentElement.setAttribute('data-theme', '{t}'), 1)"
        site = {}
        for t, desk, sheet, line in (('light', '#efe5cf', '#fffdf6', '#2b2620'), ('dark', '#14201b', '#1d2924', '#e8eee2')):
            for p in [tv] + phones:
                await p.js(theme(t))
            pal = await tv.js(PALETTE + "('#cy-tv')")
            check(f'{t}: the big screen is the {"desk of brown paper" if t == "light" else "blackboard"}, its sheets outlined in {"ink" if t == "light" else "chalk"}',
                  (pal['--cy-bg'], pal['--bg-primary'], pal['--cy-line']), (desk, sheet, line))
            low = [(fg, bg, round(contrast(pal[fg], pal[bg]), 2)) for fg, bg in LOOK_PAIRS if contrast(pal[fg], pal[bg]) < 4.5]
            check(f'{t}: every colour of text reads on every ground it may lie on (4.5 to 1 or more)', low, [])
            check(f'{t}: a phone and a dialog have the same colours', (await ada.js(PALETTE + "('#cy-ph')"), await tv.js(PALETTE + "('#cy-help')")), (pal, pal))
            site[t] = await tv.js("getComputedStyle(document.querySelector('body > header')).getPropertyValue('--bg-primary').trim()")
            check(f'{t}: the site\'s header keeps the site\'s colours', site[t] != pal['--bg-primary'], True)
            check(f'{t}: the code to scan is dark on white', await tv.js("getComputedStyle(document.getElementById('cy-qr')).backgroundColor"), 'rgb(255, 255, 255)')
            await tv.shot(f'o1-lobby-{t}')
            await ada.shot(f'o1-phone-wait-{t}')
        # drawn by hand
        radii = "(e => { const s = getComputedStyle(e); return [s.borderTopLeftRadius, s.borderTopRightRadius, s.borderBottomRightRadius, s.borderBottomLeftRadius]; })"
        for sel, what in (('.cy-lobby > .cy-card', 'a sheet'), ('#cy-start', 'a button'), ('.cy-pl', 'a player\'s row')):
            r = await tv.js(radii + f"(document.querySelector({json.dumps(sel)}))")
            check(f'drawn by hand: {what} has no two corners alike', len(set(r)), 4)
        check('... a button has its shadow beside it, as a stamp has', await tv.js("getComputedStyle(document.getElementById('cy-start')).boxShadow.includes('inset') && getComputedStyle(document.getElementById('cy-start')).boxShadow.split('px').length > 6"), True)
        check('... a sheet is held by tape, which takes no touch', await tv.js(
            "(s => [s.content !== 'none', s.backgroundColor !== 'rgba(0, 0, 0, 0)', s.pointerEvents])(getComputedStyle(document.querySelector('.cy-lobby > .cy-card'), '::before'))"), [True, True, 'none'])
        check('... a heading has a squiggle under it', await tv.js("(s => [s.textDecorationLine, s.textDecorationStyle])(getComputedStyle(document.querySelector('.cy-card h2')))"), ['underline', 'wavy'])
        # the cyclist under the bar, in the waiting room
        sizes = [(1920, 1080), (1440, 900), (1280, 720), (1024, 768), (700, 900), (390, 664)]
        async def ride(where):
            for w, h in sizes:
                await tv.device(w, h, dpr=1)
                spots = [await tv.js(RIDER + f"({x})") for x in (0.03, 0.2, 0.4, 0.6, 0.8, 0.96)]
                check(f'the cyclist, {where} at {w} x {h}: on the screen all the way, in the gap under the bar, over nothing that is pressed, read or looked at',
                      (all(s and s['box'][0] >= -0.5 and s['box'][2] <= s['wide'] + 0.5 for s in spots), [s['hit'] for s in spots if s and s['hit']], {s['takes'] for s in spots if s},
                       spots[0]['box'][0] < spots[2]['box'][0] < spots[5]['box'][0], all(s['high'] >= 14 for s in spots if s)),
                      (True, [], {'none'}, True, True))
            await tv.device(1440, 900, dpr=1)
        await ride('in the waiting room')
        check('the bicycle in the name does a wheelie now and then', await tv.js("getComputedStyle(document.querySelector('.cy-title .cy-bike')).animationName"), 'cy-wheelie')

        # a game
        await ada.click_on('#cy-ph-start')
        await tv.until("CY.inspect().phase === 'reveal'", 5)
        for t in ('light', 'dark'):
            await bo.js(theme(t))
            c = await bo.js("""(() => { const b = getComputedStyle(document.querySelector('.cy-ph-cardback')), f = getComputedStyle(document.querySelector('.cy-ph-cardface'));
              return [b.backgroundImage.includes('data:image/svg+xml'), b.backgroundColor, b.color, f.backgroundColor, f.color]; })()""")
            check(f'{t}: a card is the same on paper and on slate: bicycles on its back, ruled white paper for its face', c, [True, 'rgb(181, 56, 26)', 'rgb(255, 255, 255)', 'rgb(255, 253, 246)', 'rgb(35, 32, 27)'])
            await bo.shot(f'o2-card-{t}')
        check('... white on the card\'s back, and ink on its face, read (4.5 to 1 or more)', (contrast('#ffffff', '#b5381a') >= 4.5, contrast('#23201b', '#fffdf6') >= 4.5, contrast('#4d463b', '#fffdf6') >= 4.5), (True, True, True))
        # everyone has seen their card: the drawing
        for p in phones:
            await hold_card(p, False)
        await tv.until("CY.inspect().phase === 'draw'", 6)
        for t in ('light', 'dark'):
            await tv.js(theme(t))
            for p in phones:
                await p.js(theme(t))
            check(f'{t}: the picture is on white paper, on a pad of sheets, held by tape', await tv.js("""(() => { const p = document.querySelector('.cy-paper'), s = getComputedStyle(p), a = getComputedStyle(p, '::before'), b = getComputedStyle(p, '::after');
              return [s.backgroundColor, s.boxShadow.split('px').length > 12, a.content !== 'none', b.content !== 'none', a.pointerEvents, b.pointerEvents]; })()"""),
                  ['rgb(255, 255, 255)', True, True, True, 'none', 'none'])
            check(f'{t}: a phone\'s board is white paper too', [await p.js("getComputedStyle(document.getElementById('cy-ph-board')).backgroundColor") for p in phones], ['rgb(255, 255, 255)'] * 3)
            check(f'{t}: the ink is filled in crayon, in the colour of whoever draws', await tv.js("""(() => { const f = getComputedStyle(document.querySelector('#cy-tv .cy-ink-fill')); return [f.backgroundImage.includes('repeating-linear-gradient'), f.backgroundColor !== 'rgba(0, 0, 0, 0)']; })()"""), [True, True])
            await tv.shot(f'o3-draw-{t}')
        check('whoever draws has the pencil, on the big screen', await tv.js("(s => [s.content, s.animationName])(getComputedStyle(document.querySelector('.cy-sc.cy-now .cy-sc-name'), '::after'))"), ['"✎"', 'cy-scribble'])
        check('... and no other row has one', await tv.js("[...document.querySelectorAll('.cy-sc:not(.cy-now) .cy-sc-name')].every(e => getComputedStyle(e, '::after').content === 'none')"), True)
        # the black player: seen on the blackboard too, and black on paper in both themes
        who = (await tv.state())['cur']['who']
        ph = by_id(await tv.state(), phones)[who]
        await tv.js("(() => { const m = CY.test.tv().m, p = m.players.find((q) => q.id === %s), o = m.players.find((q) => q !== p && q.color === '#3b4048'); if (o) o.color = p.color; p.color = '#3b4048'; "
                    "document.getElementById('cy-settings').dispatchEvent(new Event('close')); return 1; })()" % json.dumps(who))
        await ph.until("CY.inspect().v.players.find((p) => p.id === CY.inspect().pid).color === '#3b4048'", 4)
        await ph.stroke('#cy-ph-board', [(0.3, 0.5), (0.5, 0.5), (0.7, 0.5)], touch=False)
        await tv.until("CY.inspect().cur.strokes === 1", 4)
        colour = "((e, what) => { const c = document.createElement('canvas').getContext('2d'); c.fillStyle = getComputedStyle(e)[what]; return c.fillStyle; })"
        await tv.until("(c => c.getContext('2d').getImageData(Math.round(c.width * 0.5), Math.round(c.height * 0.5), 1, 1).data[0] < 200)(document.getElementById('cy-board'))", 4)   # (it is on the paper)
        for t, seen in (('light', '#3b4048'), ('dark', '#b4bcb6')):
            for p in [tv, ph]:
                await p.js(theme(t))
            sheet = (await tv.js(PALETTE + "('#cy-tv')"))['--bg-primary']
            got = await tv.js(f"[{colour}(document.querySelector('.cy-sc.cy-now'), 'borderTopColor'), {colour}(document.querySelector('#cy-tv .cy-ink-fill'), 'backgroundColor'), {colour}(document.querySelector('.cy-order .cy-order-now .cy-ini'), 'borderTopColor')]")
            check(f'{t}: the black player\'s row, ink and ring in the order of drawing are seen on the sheet (4.5 to 1 or more)', (got, contrast(seen, sheet) >= 4.5), ([seen] * 3, True))
            check(f'{t}: ... on their phone too', await ph.js(colour + "(document.querySelector('#cy-ph .cy-ink-fill'), 'backgroundColor')"), seen)
            check(f'{t}: ... the ring and the letter of their face, and their lines on the paper, are black', (await tv.js(f"[{colour}(document.querySelector('.cy-sc.cy-now .cy-face'), 'borderTopColor'), {colour}(document.querySelector('.cy-sc.cy-now .cy-initial'), 'color')]"),
                  await tv.js("(() => { const c = document.getElementById('cy-board'), x = c.getContext('2d').getImageData(Math.round(c.width * 0.5), Math.round(c.height * 0.5), 1, 1).data; return [x[0], x[1], x[2]]; })()")), (['#3b4048', '#3b4048'], [59, 64, 72]))
            await tv.shot(f'o5-black-{t}')
            await ph.shot(f'o5-black-phone-{t}')
        await ride('during a game')

        # asked for less movement: nothing moves
        await tv.call('Emulation.setEmulatedMedia', {'features': [{'name': 'prefers-reduced-motion', 'value': 'reduce'}]})
        still = await tv.js("""(() => { const bar = document.querySelector('.cy-bar'), r = getComputedStyle(bar, '::after');
          return [r.animationName, r.content !== 'none', new DOMMatrixReadOnly(r.transform).m41 > 0,
            getComputedStyle(document.querySelector('.cy-title .cy-bike')).animationName,
            getComputedStyle(document.querySelector('.cy-sc.cy-now .cy-sc-name'), '::after').animationName,
            getComputedStyle(document.querySelector('.cy-btn')).transitionDuration,
            document.getAnimations().filter((a) => a.playState === 'running' && a.animationName).map((a) => a.animationName)]; })()""")
        check('asked for less movement: the cyclist stands by the name, no wheelie, the pencil is still, and nothing else of the page moves', still, ['none', True, True, 'none', 'none', '0s', []])
        await tv.shot('o4-still')
        await tv.call('Emulation.setEmulatedMedia', {'features': [{'name': 'prefers-reduced-motion', 'value': 'no-preference'}]})
        for p in [tv] + phones:
            check(f'the look: no errors ({p.name})', p.errors, [])
    finally:
        await br.end()


# ── One line a turn ──────────────────────────────────────────────────────────

async def finger_down(ph, pts, touch=False, pause=0.012):
    """A finger put down on the board, moved along pts (fractions of the
    board's size) and kept down. Gives back where it is."""
    r = await ph.rect('#cy-ph-board')

    def at(u, v):
        return r[0] + u * r[2], r[1] + v * r[3]

    x, y = at(*pts[0])
    if touch:
        await ph.call('Input.dispatchTouchEvent', {'type': 'touchStart', 'touchPoints': [{'x': x, 'y': y, 'id': 1}]})
    else:
        await ph.call('Input.dispatchMouseEvent', {'type': 'mousePressed', 'x': x, 'y': y, 'button': 'left', 'clickCount': 1, 'buttons': 1})
    for u, v in pts[1:]:
        x, y = at(u, v)
        if touch:
            await ph.call('Input.dispatchTouchEvent', {'type': 'touchMove', 'touchPoints': [{'x': x, 'y': y, 'id': 1}]})
        else:
            await ph.call('Input.dispatchMouseEvent', {'type': 'mouseMoved', 'x': x, 'y': y, 'button': 'left', 'buttons': 1})
        await asyncio.sleep(pause)
    return x, y


# What the phone on turn shows of its tools: the turn's line, the hint, the ink's bar, Undo, and the button's word.
LINE_TOOLS = ("[document.getElementById('cy-ph-turn').textContent, " + SHOWN + "('cy-ph-linehint'), document.getElementById('cy-ph-linehint').textContent, "
              + SHOWN + "('cy-ph-ink'), " + SHOWN + "('cy-ph-undo'), document.getElementById('cy-ph-done').textContent]")
# The big screen's turn: what is in the ink's place, how many lines of text it takes, the ink's bars, and whether the page scrolls.
LINE_TV = """(() => {
  const row = document.querySelector('#cy-turn .cy-linerow'), span = row && row.querySelector('span');
  const d = document.documentElement;
  return [row ? row.textContent : '', span ? span.getClientRects().length : 0, document.querySelectorAll('#cy-turn .cy-ink').length,
          d.scrollHeight > innerHeight + 1 || d.scrollWidth > innerWidth + 1];
})()"""
# On the big screen: every message of the picture that the game sends from now on, as [kind, [numbers, more] of each piece, characters].
PIC_SPY = """(() => {
  const L = CY_NET.RelayLink.prototype, send = L.send;
  window.__pics = [];
  L.send = function (m) {
    if (m && (m.t === 'pic' || m.t === 'pic+')) window.__pics.push([m.t, m.s.map((x) => [x.pts.length, !!x.more]), JSON.stringify(m).length]);
    return send.call(this, m);
  };
  return 1;
})()"""
# A phone draws a line of 5,500 points, 44 boards long, straight through its link (no finger is that quick in a test).
LONG_LINE = """(() => {
  const l = CY.test.ph().link, pts = [];
  for (let k = 0; k < 5500; k++) { const v = (k * 8) % 1600; pts.push(100 + (v <= 800 ? v : 1600 - v), 100 + Math.floor(k / 200) * 8); }
  l.send({ t: 'sb', x: pts[0], y: pts[1] });
  for (let i = 2; i < pts.length; i += 1000) l.send({ t: 'sm', p: pts.slice(i, i + 1000) });
  l.send({ t: 'se' });
  return pts.length;
})()"""
SUM = "(list => list.map((s) => [s.id, s.pts.length, s.pts.reduce((a, b) => (a * 31 + b) % 1000003, 7)]))"
# On the big screen: the game is kept from hearing that a phone's finger lifted, until __letGo().
HOLD_SE = """((pid) => {
  const l = CY.test.tv().links.get(pid), take = l.onmessage;
  window.__held = null;
  l.onmessage = (m) => { if (m.t === 'se' && !window.__held) { window.__held = m; return; } take(m); };
  window.__letGo = () => { l.onmessage = take; const m = window.__held; window.__held = null; if (m) take(m); return 1; };
  return 1;
})(%s)"""


async def line():
    relay = Relay()
    await relay.start()
    try:
        await line_game()
        await line_ink()
        await line_pocket()
    finally:
        relay.stop()


async def line_game():
    br = Browser()
    await br.start()
    try:
        # ── the setting ──
        tv = await big_screen(br, granted=True, relay=RELAY, settings={'rounds': 3, 'turns': 2, 'ink': 'some', 'timer': 0, 'cats': None, 'custom': ''})
        await tv.click_on('#cy-setbtn2')
        await tv.until("document.getElementById('cy-settings').open", 3)
        notes = "[...document.querySelectorAll('#cy-set-ink .cy-setnote')].map(p => p.textContent)"
        check('Settings: the ink a turn, or one line', await tv.js("[...document.querySelectorAll('#cy-set-ink label')].map(l => l.textContent)"), ['A little', 'Some', 'Lots', 'One line'])
        check('... with ink chosen nothing is said under it', await tv.js(notes), [])
        await tv.click_on('#cy-set-ink label:nth-of-type(4)')
        check('... One line says what it is', await tv.js(notes), ['No end of ink, but one line a turn: the turn ends when the finger lifts.'])
        await tv.click_on('#cy-set-ink label:nth-of-type(2)')
        check('... and the words go with it', await tv.js(notes), [])
        await tv.click_on('#cy-set-ink label:nth-of-type(4)')
        await tv.shot('n1-settings')
        await tv.click_on('#cy-settings .cy-dialog-foot button')
        await tv.until("!document.getElementById('cy-settings').open", 3)
        check('the waiting room says how the game is drawn', await tv.js(TEXT + "('cy-setsum')"), '3 rounds · 2 turns each · one line a turn · no clock')
        check('... and the choice is kept for the next game', await tv.js("JSON.parse(localStorage.getItem('cyklar.v1')).settings.ink"), 'line')
        await tv.click_on('#cy-helpbtn')
        text = await tv.js("document.getElementById('cy-help-body').innerText")
        check('How to play tells of it', ['With One line chosen in the settings the ink has no end' in text, 'a tap alone leaves no mark' in text, 'or one line a turn with no end of ink' in text], [True, True, True])
        await tv.click_on('#cy-help [data-close]')

        # ── a game ──
        code = await tv.js("CY.inspect().room")
        ada = await join_room(br, code, 'Ada')
        bo = await join_room(br, code, 'Bo', touch=True)
        cecilia = await join_room(br, code, 'Cecilia')
        phones = [ada, bo, cecilia]
        touch = {'Ada': False, 'Bo': True, 'Cecilia': False}
        await tv.until("CY.inspect().players.filter(p => p.name).length === 3", 5)
        check('the phones are told how the game is drawn', [await p.js("CY.inspect().v.settings.ink") for p in phones], ['line'] * 3)
        await tv.click_on('#cy-start')
        await tv.until("CY.inspect().phase === 'reveal'", 5)
        for p in phones:
            await p.until("CY.inspect().screen === 'reveal'", 5)
            await hold_card(p, touch[p.name])
        check('the drawing starts', await tv.until("CY.inspect().phase === 'draw'", 5), True)
        s = await tv.state()
        ph_of = by_id(s, phones)
        order = s['cur']['order']
        first, second, third = [ph_of[i] for i in order]
        turn_is = "[CY.inspect().cur.turn, CY.inspect().cur.who]"

        # the first turn: what is shown, a tap, a long line, the finger lifted
        t = touch[first.name]
        others = [second, third]
        await first.until("CY.inspect().screen === 'board' && !document.getElementById('cy-ph-tools').hidden", 4)
        check('the phone on turn: one line, with no ink to watch, nothing to take back, and a way to pass', await first.js(LINE_TOOLS),
              ['Your turn: one line!', True, 'Lift your finger and the turn is over.', False, False, 'Pass'])
        check('... the big screen says it in the place of the ink, on one line', await tv.js(LINE_TV), ['One line, until the finger lifts', 1, 0, False])
        await fits(first, 'board', ['#cy-ph-board', '#cy-ph-linehint', '#cy-ph-done'], 'board (one line a turn)')
        await first.device(390, 664, touch=t)
        for w, h in TV_SIZES + [(800, 1000)]:
            await tv.device(w, h, dpr=1)
            check(f'the big screen\'s turn at {w} x {h}: said on one line, nothing to scroll to', await tv.js(LINE_TV), ['One line, until the finger lifts', 1, 0, False])
        await tv.device(1440, 900, dpr=1)
        await first.stroke('#cy-ph-board', [(0.5, 0.5)], touch=t)
        await asyncio.sleep(0.4)
        await everyone_sees([tv], "CY.inspect().cur.strokes === 0", 3)
        await everyone_sees(phones, "CY.inspect().pic.length === 0", 3)
        check('a tap is no line: nothing is left of it on any screen, and the turn goes on',
              (await tv.js("CY.inspect().cur.strokes"), await tv.js(turn_is), [await p.js("CY.inspect().pic.length") for p in phones], (await first.js(LINE_TOOLS))[1]),
              (0, [0, order[0]], [0, 0, 0], True))
        x, y = await finger_down(first, zigzag(0.12, n=14), touch=t)
        await tv.until("CY.inspect().cur.strokes === 1", 3)
        n_ph = await at_rest(first, "CY.inspect().pic.at(-1).n * 2")
        check('a line as long as the player likes, far beyond what lots of ink is: point for point on the big screen and the other phones',
              (await tv.until(f"CY.test.tv().m.cur.strokes.at(-1).pts.length === {n_ph}", 3),
               await tv.js("CY_GAME.strokeInk(CY.test.tv().m.cur.strokes.at(-1).pts) > 6 * CY_GAME.INK.lots * CY_GAME.SIDE"),
               [await o.until(f"CY.inspect().pic.length === 1 && CY.inspect().pic.at(-1).n * 2 === {n_ph}", 3) for o in others]), (True, True, [True, True]))
        check('... the turn is theirs while the finger is down', await tv.js(turn_is), [0, order[0]])
        await first.shot('n2-phone-line')
        await tv.shot('n2-tv-line')
        await first.release(x, y, t)
        check('the finger lifts: the turn is over, the line stays, and the next player is on',
              (await tv.until("CY.inspect().cur.turn === 1", 3), await tv.js("CY.inspect().cur.strokes"), await first.until("document.getElementById('cy-ph-tools').hidden", 3),
               await second.until("CY.inspect().screen === 'board' && !document.getElementById('cy-ph-tools').hidden", 3)), (True, 1, True, True))
        await first.stroke('#cy-ph-board', [(0.2, 0.92), (0.4, 0.92), (0.6, 0.92)], touch=t)
        await asyncio.sleep(0.3)
        check('... whoever drew draws no more', (await tv.js("CY.inspect().cur.strokes"), await first.js("CY.inspect().pic.length")), (1, 1))

        # the second turn: the phone's connection goes under the finger
        t = touch[second.name]
        await tv.js(WATCH)
        x, y = await finger_down(second, [(0.2, 0.2), (0.3, 0.3), (0.4, 0.4), (0.5, 0.5)], touch=t)
        check('the next line is begun', await tv.until("CY.inspect().cur.strokes === 2", 3), True)
        # (the phone is kept from finding its way back for a moment, to see what the game does meanwhile)
        await second.js("(R => { window.__ws = R.ws; R.connect = () => {}; R.ws.close(); return 1; })(CY.test.ph().relay)")
        check('the phone that draws loses its connection under the finger: what it had drawn is taken back at once, on the big screen and the other phones',
              (await tv.until("CY.inspect().cur.strokes === 1", 4), [await o.until("CY.inspect().pic.length === 1", 4) for o in (first, third)]), (True, [True, True]))
        check('... while the phone is still away, its place and its turn held', await tv.js(f"[CY.inspect().links.includes({json.dumps(order[1])}), CY.inspect().held, CY.inspect().cur.turn, CY.inspect().cur.who]"),
              [False, [order[1]], 1, order[1]])
        await second.release(x, y, t)
        await second.js("(R => { delete R.connect; R.connect(); return 1; })(CY.test.ph().relay)")
        check('... back, it was never shown gone, and the turn is still its own',
              (await second.until("CY.test.ph().relay.ws !== window.__ws && CY.inspect().connected && !CY.inspect().away", 8), await tv.js("__away"), await tv.js(turn_is)),
              (True, [], [1, order[1]]))
        check('... with the picture as it was, and its one line to draw', (await second.until("CY.inspect().pic.length === 1", 3), (await second.js(LINE_TOOLS))[:2]), (True, ['Your turn: one line!', True]))
        # the game hears of the finger lifting a moment late: no second line is begun meanwhile
        await tv.until(f"CY.inspect().links.includes({json.dumps(order[1])})", 3)
        await tv.js(HOLD_SE % json.dumps(order[1]))
        await second.stroke('#cy-ph-board', [(0.2, 0.2), (0.4, 0.3), (0.6, 0.2)], touch=t)
        await tv.until("!!window.__held", 3)
        await second.stroke('#cy-ph-board', [(0.2, 0.5), (0.4, 0.6), (0.6, 0.5)], touch=t)
        await asyncio.sleep(0.3)
        check('its line drawn anew: the phone lets no second one be begun, even before the game has said that the turn is over',
              (await second.js("CY.inspect().pic.length"), await tv.js("[CY.inspect().cur.strokes, CY.inspect().cur.turn]")), (2, [2, 1]))
        await tv.js("__letGo()")
        check('... and the line ends its turn', (await tv.until("CY.inspect().cur.turn === 2", 3), await tv.js("CY.inspect().cur.strokes")), (True, 2))

        # the third turn: the same phone opens the page anew in the middle of its line
        t = touch[third.name]
        await third.until("CY.inspect().screen === 'board' && !document.getElementById('cy-ph-tools').hidden", 3)
        x, y = await finger_down(third, [(0.7, 0.2), (0.7, 0.3), (0.7, 0.4)], touch=t)
        await tv.until("CY.inspect().cur.strokes === 3", 3)
        third2 = await join_room(br, code, third.name, touch=t, again_of=third, ready=False)
        check('a phone that opens the page anew in the middle of its line: the line is taken back, and the turn is its own on the new page',
              (await tv.until("CY.inspect().cur.strokes === 2", 4), await tv.js(turn_is), await third2.until("CY.inspect().screen === 'board' && !document.getElementById('cy-ph-tools').hidden", 5),
               await third2.js("CY.inspect().pic.length")), (True, [2, order[2]], True, 2))
        await br.close(third)
        third = third2
        phones = [first, second, third]
        await third.stroke('#cy-ph-board', [(0.7, 0.2), (0.75, 0.35), (0.7, 0.5)], touch=t)
        check('... its one line there ends the turn', (await tv.until("CY.inspect().cur.turn === 3", 3), await tv.js("CY.inspect().cur.strokes")), (True, 3))

        # the fourth turn: passed
        t = touch[first.name]
        await first.until("!document.getElementById('cy-ph-tools').hidden", 3)
        await (first.tap_on if t else first.click_on)('#cy-ph-done')
        check('Pass: the turn goes by with no line', (await tv.until("CY.inspect().cur.turn === 4", 3), await tv.js("CY.inspect().cur.strokes")), (True, 3))

        # the fifth turn, in Swedish: the host moves on while the line is drawn
        await tv.click_on('#cy-setbtn')
        await tv.until("document.getElementById('cy-settings').open", 3)
        await tv.click_on('#cy-set-lang label:nth-of-type(1)')   # Svenska
        await tv.click_on('#cy-settings .cy-dialog-foot button')
        await tv.until("!document.getElementById('cy-settings').open", 3)
        t = touch[second.name]
        check('Swedish: the phone on turn', (await second.until("CY.inspect().lang === 'sv' && !document.getElementById('cy-ph-tools').hidden", 4), await second.js(LINE_TOOLS)),
              (True, ['Din tur: ett streck!', True, 'Lyft fingret och draget är slut.', False, False, 'Stå över']))
        check('... the big screen', await tv.js(LINE_TV), ['Ett streck, tills fingret lyfts', 1, 0, False])
        for w, h in TV_SIZES + [(800, 1000)]:
            await tv.device(w, h, dpr=1)
            check(f'... at {w} x {h}: on one line, nothing to scroll to', await tv.js(LINE_TV), ['Ett streck, tills fingret lyfts', 1, 0, False])
        await tv.device(1440, 900, dpr=1)
        await fits(second, 'board', ['#cy-ph-board', '#cy-ph-linehint', '#cy-ph-done'], 'board (one line a turn, Swedish)')
        await second.device(390, 664, touch=t)
        await tv.click_on('#cy-setbtn')
        await tv.until("document.getElementById('cy-settings').open", 3)
        check('... the settings', (await tv.js("[...document.querySelectorAll('#cy-set-ink label')].map(l => l.textContent)"), await tv.js(notes)),
              (['Lite', 'Lagom', 'Mycket', 'Ett streck'], ['Bläcket tar aldrig slut, men det blir ett streck per drag: draget tar slut när fingret lyfts.']))
        await tv.click_on('#cy-settings .cy-dialog-foot button')
        await tv.until("!document.getElementById('cy-settings').open", 3)
        await tv.click_on('#cy-helpbtn')
        text = await tv.js("document.getElementById('cy-help-body').innerText")
        check('... and How to play', ['Med Ett streck valt i inställningarna tar bläcket aldrig slut' in text, 'eller ett streck per drag utan slut på bläcket' in text], [True, True])
        await tv.click_on('#cy-help [data-close]')
        x, y = await finger_down(second, [(0.2, 0.7), (0.3, 0.75), (0.4, 0.7)], touch=t)
        await tv.until("CY.inspect().cur.strokes === 4", 3)
        await tv.click_on('#cy-skip')
        check('the host moves on under the finger: the turn goes by, and the line stays as far as it came',
              (await tv.until("CY.inspect().cur.turn === 5", 3), await tv.js("CY.inspect().cur.strokes"), await second.until("document.getElementById('cy-ph-tools').hidden", 3)), (True, 4, True))
        await second.release(x, y, t)
        await asyncio.sleep(0.3)
        check('... the finger lifted after that ends no turn of another', await tv.js(turn_is), [5, order[2]])

        # the last turn: a line longer than one message of the picture holds, and a phone that comes back to it
        t = touch[third.name]
        await third.until("!document.getElementById('cy-ph-tools').hidden", 3)
        await tv.js(PIC_SPY)
        sent = await third.js(LONG_LINE)
        check('the last line of the round, of 5,500 points: all of it is in the picture, and the votes come',
              (sent, await tv.until("CY.inspect().phase === 'vote'", 4), await tv.js("CY.test.tv().m.cur.strokes.at(-1).pts.length"), await tv.js("CY.inspect().cur.strokes")), (11000, True, 11000, 5))
        check('... and on the other phones', [await o.until("CY.inspect().pic.length === 5 && CY.inspect().pic.at(-1).n === 5500", 4) for o in (first, second)], [True, True])
        # (the game sends every phone the picture anew when a turn ends: three phones, two messages each)
        pics = await tv.js("__pics")
        check('... each sent the whole picture at the turn\'s end, in messages of a size that goes through', (len(pics), all(p[2] <= 48000 for p in pics)), (6, True))
        await tv.js("(window.__pics = [], 1)")
        back = await join_room(br, code, first.name, touch=touch[first.name], again_of=first, ready=False)
        await back.until("CY.inspect().pic.length === 5 && CY.inspect().pic.at(-1).n === 5500", 5)
        pics = await tv.js("__pics")
        check('a phone that comes back is sent the picture in messages of a size that goes through, the long line in pieces',
              (len(pics) > 1, all(p[2] <= 48000 for p in pics), [k for p in pics for k in p[1] if k[1]] == [[3000, True]], sum(k[0] for p in pics for k in p[1])),
              (True, True, True, await tv.js("CY.test.tv().m.cur.strokes.reduce((a, s) => a + s.pts.length, 0)")))
        check('... and has it whole, line for line and point for point', await back.js(SUM + "(CY.test.ph().pic)"), await tv.js(SUM + "(CY.test.tv().m.cur.strokes)"))
        await br.close(first)
        first = back
        await tv.shot('n3-tv-vote')
        await end_game(tv)
        check('back in the waiting room, in Swedish', (await tv.until("CY.inspect().phase === 'lobby'", 3), await tv.js(TEXT + "('cy-setsum')")), (True, '3 rundor · 2 drag var · ett streck per drag · ingen klocka'))
        for p in [tv, first, second, third]:
            check(f'one line a turn: no errors ({p.name})', p.errors, [])
    finally:
        await br.end()


async def line_ink():
    """With ink, as it was: a finger lifted ends no turn."""
    br = Browser()
    await br.start()
    try:
        tv = await big_screen(br, granted=True, relay=RELAY, settings={'rounds': 3, 'turns': 1, 'ink': 'lots', 'timer': 0, 'cats': None, 'custom': ''})
        code = await tv.js("CY.inspect().room")
        phones = [await join_room(br, code, n, touch=(n == 'Bo')) for n in ('Ada', 'Bo', 'Cecilia')]
        touch = {'Ada': False, 'Bo': True, 'Cecilia': False}
        await tv.click_on('#cy-start')
        await tv.until("CY.inspect().phase === 'reveal'", 5)
        for p in phones:
            await p.until("CY.inspect().screen === 'reveal'", 5)
            await hold_card(p, touch[p.name])
        await tv.until("CY.inspect().phase === 'draw'", 5)
        s = await tv.state()
        first = by_id(s, phones)[s['cur']['who']]
        t = touch[first.name]
        await first.until("!document.getElementById('cy-ph-tools').hidden", 3)
        tools = await first.js(LINE_TOOLS)
        check('with ink: the ink\'s bar, Undo and Done, and no word of one line', tools[:2] + tools[3:], ['Your turn: add to the picture!', False, True, True, 'Done'])
        check('... the big screen shows the ink', await tv.js("[document.querySelectorAll('#cy-turn .cy-linerow').length, document.querySelectorAll('#cy-turn .cy-ink').length]"), [0, 1])
        await first.stroke('#cy-ph-board', [(0.5, 0.5)], touch=t)
        await first.stroke('#cy-ph-board', [(0.2, 0.2), (0.4, 0.3), (0.6, 0.2)], touch=t)
        await first.stroke('#cy-ph-board', [(0.2, 0.6), (0.4, 0.7)], touch=t)
        check('... a tap is a dot, a finger lifted ends no turn, and line follows line', (await tv.until("CY.inspect().cur.strokes === 3", 3), await tv.js("CY.inspect().cur.turn")), (True, 0))
        await (first.tap_on if t else first.click_on)('#cy-ph-undo')
        check('... Undo takes one back', await tv.until("CY.inspect().cur.strokes === 2", 3), True)
        await (first.tap_on if t else first.click_on)('#cy-ph-done')
        check('... and Done ends the turn', await tv.until("CY.inspect().cur.turn === 1", 3), True)
        for p in [tv] + phones:
            check(f'with ink: no errors ({p.name})', p.errors, [])
    finally:
        await br.end()


async def line_pocket():
    """With phones only."""
    br = Browser()
    await br.start()
    try:
        hanna = await pocket_host(br, 'Hanna', relay=RELAY, settings={'rounds': 3, 'turns': 1, 'ink': 'line', 'timer': 0, 'cats': None, 'custom': ''})
        await hanna.click_on('#cy-ph-pocket')
        await hanna.until("CY.inspect().role === 'pocket' && CY.inspect().screen === 'profile'", 5)
        await named(hanna, 'Hanna')
        await hanna.until("CY.inspect().tv.room", 6)
        check('phones only: the waiting room of the phone that runs the game says how it is drawn', await hanna.js(TEXT + "('cy-ph-setsum')"), '3 rounds · 1 turn each · one line a turn · no clock')
        await hanna.click_on('#cy-ph-setbtn')
        check('... its settings have the choice', (await hanna.until("document.getElementById('cy-settings').open", 3), await hanna.js("[...document.querySelectorAll('#cy-set-ink label')].map(l => l.textContent)"),
                                                  await hanna.js("document.querySelectorAll('#cy-set-ink .cy-setnote').length")), (True, ['A little', 'Some', 'Lots', 'One line'], 1))
        await fits(hanna, 'wait', ['#cy-set-ink label:nth-of-type(1)', '#cy-set-ink label:nth-of-type(4)', '#cy-set-ink .cy-setnote', '#cy-settings .cy-dialog-foot [data-close]'], 'settings (one line, on the phone that runs the game)')
        await hanna.device(390, 664, touch=False)
        await hanna.click_on('#cy-settings .cy-dialog-foot [data-close]')
        await hanna.until("!document.getElementById('cy-settings').open", 3)
        pcode = await hanna.js("CY.inspect().tv.room")
        ivar = await join_room(br, pcode, 'Ivar', touch=True)
        jon = await join_room(br, pcode, 'Jon')
        phones = [hanna, ivar, jon]
        touch = {'Hanna': False, 'Ivar': True, 'Jon': False}
        await hanna.until("CY.inspect().tv.players.filter(p => p.name).length === 3", 5)
        await hanna.click_on('#cy-ph-start')
        await hanna.until("CY.inspect().tv.phase === 'reveal'", 5)
        for p in phones:
            await p.until("CY.inspect().screen === 'reveal'", 5)
            await hold_card(p, touch[p.name])
        await hanna.until("CY.inspect().tv.phase === 'draw'", 5)
        g = await hanna.js("CY.inspect().tv")
        ph_of = by_id(g, phones)
        for k, pid in enumerate(g['cur']['order']):
            p = ph_of[pid]
            await p.until("CY.inspect().screen === 'board' && !document.getElementById('cy-ph-tools').hidden", 4)
            if k == 0:
                check(f'... the phone on turn ({p.name}): one line, and how far the round has come', (await p.js(LINE_TOOLS))[1:], [True, 'Lift your finger and the turn is over.', False, False, 'Pass'])
            await p.stroke('#cy-ph-board', [(0.2 + 0.2 * k, 0.2), (0.3 + 0.2 * k, 0.5), (0.2 + 0.2 * k, 0.8)], touch=touch[p.name])
            done = await hanna.until(f"CY.inspect().tv.phase === 'vote' || CY.inspect().tv.cur.turn === {k + 1}", 4)
            check(f'... {p.name}\'s line ends the turn' + (' (the phone that runs the game, on its own link)' if p is hanna else ''), (done, await hanna.js("CY.inspect().tv.cur.strokes")), (True, k + 1))
        check('... three lines, and the votes come on every phone', await everyone_sees(phones, "CY.inspect().screen === 'vote' && CY.inspect().pic.length === 3"), True)
        for p in phones:
            check(f'phones only, one line a turn: no errors ({p.name})', p.errors, [])
    finally:
        await br.end()


# ── Tables for the sections that follow ──────────────────────────────────────

SETTINGS = {'rounds': 3, 'turns': 1, 'ink': 'some', 'timer': 0, 'cats': None, 'custom': ''}


async def room_table(br, names, w=1440, h=900, lang='en', **settings):
    """A big screen with a room at the relay, and players in by its code: every other one has a finger, the rest a mouse."""
    tv = await big_screen(br, relay=RELAY, lang=lang, settings=dict(SETTINGS, **settings), w=w, h=h)
    code = await tv.js("CY.inspect().room")
    phones, touch = [], {}
    for k, n in enumerate(names):
        touch[n] = k % 2 == 1
        phones.append(await join_room(br, code, n, touch=touch[n]))
    await tv.until(f"CY.inspect().players.filter(p => p.name).length === {len(names)}", 6)
    return tv, code, phones, touch


async def press(ph, selector, touch):
    await (ph.tap_on if touch[ph.name] else ph.click_on)(selector)


async def deal_in(tv, phones, touch, game='CY.inspect()'):
    """Every card seen, and the drawing on."""
    for p in phones:
        await p.until("CY.inspect().screen === 'reveal'", 6)
        await hold_card(p, touch[p.name])
    return await tv.until(f"{game}.phase === 'draw'", 6)


async def draw_all(tv, phones, touch, game='CY.inspect()', skip=()):
    """Each in turn draws one line across the paper, at a height of its own, and is done; those in skip pass theirs.
    Gives the players' ids in the order they drew."""
    s = await tv.js(game)
    ph_of = by_id(s, phones)
    done = []
    for k, pid in enumerate(s['cur']['order']):
        ph = ph_of[pid]
        await ph.until("CY.inspect().screen === 'board' && !document.getElementById('cy-ph-tools').hidden", 6)
        if ph.name not in skip:
            y = 0.15 + 0.7 * k / max(1, len(s['cur']['order']) - 1)
            await ph.stroke('#cy-ph-board', [(0.15, y), (0.4, y), (0.6, y), (0.8, y)], touch=touch[ph.name])
            done.append(pid)
            await tv.until(f"{game}.cur.strokes === {len(done)}", 4)
        await press(ph, '#cy-ph-done', touch)
        await tv.until(f"{game}.phase !== 'draw' || {game}.cur.turn === {k + 1}", 4)
    return done


async def vote_for(ph, pid, touch):
    """A player chosen on a phone, and the vote given."""
    await ph.until("CY.inspect().screen === 'vote'", 5)
    await press(ph, f'[id="cy-vote-{pid}"]', touch)
    await ph.until("!document.getElementById('cy-ph-voteok').disabled", 3)
    await press(ph, '#cy-ph-voteok', touch)
    return await ph.until(f"CY.inspect().v.myVote === {json.dumps(pid)} && !document.querySelector('.cy-votebtn')", 4)


async def screen_again(br, old, relay=None, lang='en', at='', w=1440, h=900, name='tv', pre=''):
    """The page that runs a game opened anew in the same browser, once its tab has been closed: what it kept is there."""
    tv = await br.again(old, name)
    await tv.device(w, h, dpr=1 if w > 600 else 3)
    await tv.call('Page.addScriptToEvaluateOnNewDocument', {'source': relay_named(relay) + SHARING + CAMERA + '\nwindow.__camGranted = true;\n' + pre})
    await tv.go(URL + at)
    return tv


# ── A game kept ──────────────────────────────────────────────────────────────

# What the browser has written down of a game: null for none.
KEPT = "JSON.parse(localStorage.getItem('cyklar.game.v1'))"
# A game as it stands, but for its clock and who is there.
FACTS = """((g) => [g.phase, g.round, g.cur.word, g.cur.cat, g.cur.cyclist, g.cur.order.join(), g.cur.turn, g.cur.strokes, g.cur.ink, g.players.map((p) => [p.name, p.color, p.score])])"""
ASKED = "document.getElementById('cy-back').open"
# A wait of so many milliseconds in a page's script made shorter, for one that would take the test too long.
SHORT = "(() => { const st = window.setTimeout; window.setTimeout = (f, ms, ...a) => st(f, ms === %d ? %d : ms, ...a); return 1; })()"


async def keep():
    """By a room's code: the page of the big screen closed and opened anew, one answer after the other."""
    relay = Relay()
    await relay.start()
    br = Browser()
    await br.start()
    try:
        tv, code, phones, touch = await room_table(br, ['Ada', 'Bo', 'Cecilia'], timer=60)
        ada, bo, cecilia = phones
        for p in phones:   # (a face each, so that whoever's page is closed further down has one)
            await press(p, '#cy-ph-edit', touch)
            await p.until("CY.inspect().screen === 'profile'", 3)
            await p.stroke('#cy-ph-face', [(0.3, 0.3), (0.5, 0.7), (0.7, 0.3)], touch=touch[p.name])
            await press(p, '#cy-ph-ready', touch)
        faces = "[...document.querySelectorAll('.cy-sc')].map(li => !!li.querySelector('.cy-face canvas'))"
        await tv.until("Object.values(CY.test.tv().avatars).filter(a => a.length === 1).length === 3", 5)
        check('in the waiting room no game is written down', await tv.js(KEPT), None)
        await ada.click_on('#cy-ph-start')
        check('a game that starts is written down in the browser', await tv.until(f"({KEPT} || {{}}).id === CY.inspect().game && CY.inspect().written", 5), True)
        await deal_in(tv, phones, touch)
        s = await tv.state()
        ph_of = by_id(s, phones)
        order = s['cur']['order']
        first = ph_of[order[0]]
        await first.stroke('#cy-ph-board', [(0.2, 0.3), (0.4, 0.35), (0.6, 0.3)], touch=touch[first.name])
        check('... and a line drawn, a moment after it', await tv.until(f"{KEPT}.match.cur.strokes.length === 1 && {KEPT}.match.cur.strokes[0].pts.length > 4", 5), True)
        was = await tv.js(FACTS + "(CY.inspect())")
        t0 = time.monotonic()
        left = await tv.js("(CY.test.tv().m.cur.deadline - Date.now()) / 1000")

        # one phone's page goes, then the game's own
        gone = next(p for p in phones if p is not first)
        rest = [p for p in phones if p is not gone]
        await br.close(gone)
        await tv.until("CY.inspect().held.length === 1", 4)
        await br.close(tv)
        spent = time.monotonic() - t0
        check('the big screen\'s page closed in the middle of the game: its phones are told that it is away, not that it is over',
              (await everyone_sees(rest, "CY.inspect().away && !CY.inspect().lost", 8), [await p.js(TEXT + "('cy-ph-awaytext')") for p in rest]), (True, ['The game is away. Waiting for it to come back…'] * 2))
        tv = await screen_again(br, tv, relay=RELAY)
        check('opened anew it asks whether to go on, and until that is answered opens no room',
              (await tv.until(ASKED, 6), await tv.js(TEXT + "('cy-back-title')"), await tv.js("[CY.inspect().phase, CY.inspect().room]"), await everyone_sees(rest, "CY.inspect().away")),
              (True, 'Go on with the game?', ['lobby', ''], True))
        text = await tv.js(TEXT + "('cy-back-text')")
        check('... it says when that was, and that the phones come back by themselves', bool(re.fullmatch(
            r'The page was closed or loaded again in the middle of a game \(\d\d:\d\d\)\. It is as you left it\. Phones that still have the game open come back by themselves\.', text)) or text, True)
        check('... which round it was in, and who plays, with their points', (await tv.js(TEXT + "('cy-back-how')"), sorted(await tv.js("[...document.querySelectorAll('#cy-back-list li')].map(li => [li.children[1].textContent, li.children[2].textContent])"))),
              ('Round 1 of 3', [['Ada', '0 points'], ['Bo', '0 points'], ['Cecilia', '0 points']]))
        check('... the keyboard is at Go on, and both answers are within reach', (await tv.js("document.activeElement.id"), await tv.reachable('#cy-back-go'), await tv.reachable('#cy-back-new')), ('cy-back-go', True, True))
        await tv.shot('t1-asked')
        for _ in range(3):
            await tv.key('Escape')
        await tv.js("document.getElementById('cy-back').dispatchEvent(new MouseEvent('click', { bubbles: true }))")
        check('... neither Escape nor a press beside it puts the question away', (await tv.until(ASKED, 3), await tv.js("CY.inspect().kept !== ''"), await tv.js("document.activeElement.id")), (True, True, 'cy-back-go'))
        await tv.js(WATCH)
        await asyncio.sleep(1.5)   # (time that must not count: the turn's clock stands while the question is open)
        await tv.click_on('#cy-back-go')
        check('Go on: the round as it was, the word, the cyclist, the order, the picture and the points', (await tv.until("CY.inspect().phase === 'draw'", 4), await tv.js(FACTS + "(CY.inspect())") == was), (True, True))
        check('... in its room, where its phones find it by themselves', (await everyone_sees(rest, "CY.inspect().connected && !CY.inspect().away && CY.inspect().screen === 'board'", 10), await tv.js("CY.inspect().room")), (True, code))
        check('... and with them the picture', await everyone_sees(rest, "CY.inspect().pic.length === 1 && CY.inspect().pic[0].n > 2"), True)
        gid = next(i for i, p in ph_of.items() if p is gone)
        check('... the clock waits for the one who is not back, on the big screen and on the phones', (
            await tv.until("CY.inspect().awaited.length === 1 && CY.inspect().paused && CY.inspect().stand", 4), await tv.js(TEXT + "('cy-clock')"), await first.until("document.getElementById('cy-ph-time').textContent === 'Waiting'", 3),
            await tv.js(f"document.querySelector('.cy-sc[data-pid=\"{gid}\"]').innerText.includes('away')")), (True, 'Waiting for the phones', True, True))
        check('... and says for whom, with the way on', await tv.js(STAND_TV), [f'Waiting for {gone.name}', 'The game stands still meanwhile. A phone that still has the game open comes back by itself.', 'Show the code, Go on without them'])
        check('... the way in is offered, for a phone that is out', await tv.js("[document.getElementById('cy-letin').hidden, document.getElementById('cy-letin').textContent]"), [False, 'Let a phone back in'])
        await tv.shot('t2-waiting')
        stood = await tv.js("CY.test.tv().pausedLeft / 1000")
        check('... and everyone has the face they drew, the one who is not back too', await tv.js(faces), [True] * 3)
        check('... at what was left of the turn when the page was closed', left - spent - 0.1 < stood <= left or (left, spent, stood), True)
        await asyncio.sleep(1.2)   # (time that must not count)
        t0 = time.monotonic()
        back = await join_room(br, code, gone.name, again_of=gone, ready=False, touch=touch[gone.name])
        on = await tv.until("!CY.inspect().paused && !CY.inspect().awaited.length", 6)
        left = await tv.js("(CY.test.tv().m.cur.deadline - Date.now()) / 1000")
        spent = time.monotonic() - t0
        check('... with the last one back the clock goes on from where it stood', (on, stood - spent - 0.1 < left <= stood + 0.05 or (stood, spent, left)), (True, True))
        check('... no one was out of the game or marked away meanwhile', (await tv.js("__away"), await tv.js("CY.inspect().links.length")), ([], 3))
        phones = [back if p is gone else p for p in phones]
        ph_of = by_id(await tv.state(), phones)
        await first.stroke('#cy-ph-board', [(0.3, 0.6), (0.6, 0.65)], touch=touch[first.name])
        check('... whoever was drawing draws on', await tv.until("CY.inspect().cur.strokes === 2", 4), True)
        await press(first, '#cy-ph-done', touch)
        await tv.until("CY.inspect().cur.turn === 1", 4)

        # the clock stopped by hand stays so; and one who does not come back
        await tv.click_on('#cy-pausebtn')
        await tv.until("CY.inspect().paused", 3)
        gone = ph_of[order[2]]
        await br.close(gone)
        await tv.until("CY.inspect().held.length === 1", 4)
        check('the page of a game that is kept is loaded again: the browser does not ask first', (await tv.reload(), tv.leaving), (True, 0))
        await tv.until(ASKED, 6)
        await tv.js(SHORT % (20000, 1500))
        await tv.key('Enter')
        check('Enter goes on', await tv.until("CY.inspect().phase === 'draw'", 4), True)
        rest = [p for p in phones if p is not gone]
        check('... a phone that has not come back in twenty seconds (here made shorter) is waited for still, where only two others play', (
            await everyone_sees(rest, "CY.inspect().connected && !CY.inspect().away", 10), await tv.until(f"CY.inspect().stand && CY.inspect().awaited.join() === {json.dumps(order[2])} && !CY.test.tv().held.get({json.dumps(order[2])}).timer", 8)), (True, True))
        await tv.click_on('#cy-stand-go')
        check('... until someone chooses to go on without it: then it is away', (await tv.until(f"!CY.inspect().awaited.length && !CY.inspect().players.find(p => p.id === {json.dumps(order[2])}).online", 4), await tv.js("CY.inspect().stand")), (True, False))
        check('... a clock that had been stopped by hand still stands', (await tv.js("CY.inspect().paused"), await tv.js(TEXT + "('cy-clock')")), (True, 'Paused'))
        await tv.click_on('#cy-pausebtn')
        check('... until it is started by hand', (await tv.until("!CY.inspect().paused", 3), bool(re.fullmatch(r'\d+ s', await tv.js(TEXT + "('cy-clock')")))), (True, True))

        # start afresh
        await tv.reload()
        await tv.until(ASKED, 6)
        await tv.click_on('#cy-back-new')
        check('Start afresh: the waiting room, the same players in it with no points, and the game kept no more', (
            await tv.until("CY.inspect().phase === 'lobby' && !document.getElementById('cy-back').open", 4), await everyone_sees(rest, "CY.inspect().connected && CY.inspect().screen === 'wait'", 10),
            sorted((p['name'], p['score']) for p in (await tv.state())['players']), await tv.js(KEPT), await tv.js("CY.inspect().room")),
            (True, True, sorted((p.name, 0) for p in rest), None, code))
        for p in [tv] + rest:
            check(f'a game kept: no errors ({p.name})', p.errors, [])
    finally:
        await br.end()
        relay.stop()


async def keeptabs():
    """A game kept, and the other tabs of the browser; what is no longer offered; and a browser that keeps nothing."""
    relay = Relay()
    await relay.start()
    br = Browser()
    await br.start()
    try:
        tv, code, phones, touch = await room_table(br, ['Ada', 'Bo', 'Cecilia'])
        await tv.click_on('#cy-start')
        await deal_in(tv, phones, touch)
        await draw_all(tv, phones, touch)
        await tv.until("CY.inspect().phase === 'vote'", 4)
        await tv.until(f"{KEPT}.match.phase === 'vote'", 4)
        # another tab while the game goes on in this one
        other = await screen_again(br, tv, relay=RELAY, name='another tab')
        check('another tab of the same browser while the game goes on: it is not asked, and has a room of its own', (
            await other.until("CY.inspect().room", 10), await other.js(ASKED), await other.js("CY.inspect().room") != code), (True, False, True))
        await br.close(other)
        check('... the game in the first is still the one written down', (await tv.js("CY.inspect().phase"), await tv.js(f"{KEPT}.id === CY.inspect().game")), ('vote', True))
        # ... also where the tab with the game is busy, and answers after the question has been put
        await tv.js("(() => { const bc = CY.test.tv().bc, f = bc.onmessage; bc.onmessage = (e) => { if (e.data.t === 'running?') window.__asked = () => f(e); else f(e); }; return 1; })()")
        other = await screen_again(br, tv, relay=RELAY, name='another tab')
        check('... a tab with the game that is too busy to say so in time: the question is there', (await other.until(ASKED, 6), await tv.until("!!window.__asked", 4)), (True, True))
        await tv.js("(__asked(), 1)")
        check('... and goes when it does say so', (await other.until(f"!{ASKED} && CY.inspect().room", 10), await other.js("CY.inspect().phase"), await tv.js("CY.inspect().phase")), (True, 'lobby', 'vote'))
        await br.close(other)
        copy = await tv.js(KEPT)
        # both opened after it was closed: both ask, and one takes it
        await br.close(tv)
        a = await screen_again(br, tv, relay=RELAY, name='one tab')
        b = await screen_again(br, tv, relay=RELAY, name='the other tab')
        check('two tabs opened after the game\'s page was closed: both ask', (await a.until(ASKED, 6), await b.until(ASKED, 6)), (True, True))
        await a.click_on('#cy-back-go')
        check('... one takes it, with its phones', (await a.until("CY.inspect().phase === 'vote'", 4), await everyone_sees(phones, "CY.inspect().connected && !CY.inspect().away && CY.inspect().screen === 'vote'", 10), await a.js("CY.inspect().room")), (True, True, code))
        check('... the other\'s question goes by itself, and it has a room of its own', (await b.until(f"!{ASKED} && CY.inspect().room", 10), await b.js("CY.inspect().phase"), await b.js("CY.inspect().room") != code), (True, 'lobby', True))
        await br.close(b)
        # played on, then ended by hand: nothing is kept
        s = await a.state()
        for p in phones:
            await vote_for(p, next(q['id'] for q in s['players'] if q['name'] != p.name), touch)
        check('... and the game goes on where it was: the votes, and the guess', await a.until("['guess', 'vote'].includes(CY.inspect().phase) && (CY.inspect().phase === 'guess' || CY.inspect().cur.ballot === 2)", 5), True)
        await end_game(a)
        await a.until("CY.inspect().phase === 'lobby'", 4)
        check('a game that is ended is kept no more', await a.js(KEPT), None)

        # a game kept too long, one that is over, one that is damaged
        put = "(k => (localStorage.setItem('cyklar.game.v1', JSON.stringify(k)), 1))"
        hour = 3600000

        async def offered(what):
            """The page opened with this written down: whether it asks, once it has had the time to."""
            await a.js(f"{put}({json.dumps(what)})")
            await a.js("(CY.test.tv().left = true, 1)")   # (this page's own say about it is not wanted)
            await a.reload()
            await a.until(f"{ASKED} || CY.inspect().room", 12)
            return await a.js(ASKED)

        now = await a.js("Date.now()")
        check('a game kept eleven hours ago is offered', await offered(dict(copy, at=now - 11 * hour)), True)
        check('... one of thirteen hours ago is not, and is thrown away', (await offered(dict(copy, at=now - 13 * hour)), await a.js(KEPT)), (False, None))
        over = await a.js("""((k) => { const G = CY_GAME, now = Date.now(), m = G.unpack(k.match, 7, now), c = m.cur;
          m.settings.rounds = 1;
          for (const id of c.ids) G.vote(m, id, id === c.cyclist ? c.ids.find((x) => x !== id) : c.cyclist);
          G.makeGuess(m, c.cyclist, c.word);
          if (m.phase === 'judge') for (const id of c.ids) G.judge(m, id, true);
          G.next(m);
          return Object.assign({}, k, { match: G.pack(m, now) }); })(%s)""" % json.dumps(copy))
        check('(a game that is over, by the rules themselves)', (over['match']['phase'], len(over['match']['history'])), ('final', 1))
        check('one that was over an hour and a half ago is not offered', await offered(dict(over, at=now - 1.5 * hour)), False)
        check('... half an hour ago it is, as one that is over with its pictures', (await offered(dict(over, at=now - 0.5 * hour)), await a.js(TEXT + "('cy-back-how')")), (True, 'Over, with its pictures kept'))
        await a.click_on('#cy-back-go')
        check('... Go on shows its end again: the points and the picture', (await a.until("CY.inspect().phase === 'final'", 4), await a.js("document.querySelectorAll('.cy-standings li').length"), await a.js("document.querySelectorAll('#cy-over .cy-gallery canvas').length")), (True, 3, 1))
        for what, k in (('of another form', dict(copy, match=dict(copy['match'], v=99))), ('with no match in it', dict(copy, match=None)), ('that is no game', {'id': 'x', 'at': now, 'match': 'nonsense'})):
            check(f'something {what} is not offered, and breaks nothing', (await offered(dict(k, at=now)), a.errors), (False, []))

        # a browser that keeps nothing
        full = await screen_again(br, a, relay=RELAY, name='no room to keep it', pre="""
          { const set = Storage.prototype.setItem; Storage.prototype.setItem = function (k, v) { if (k === 'cyklar.game.v1') throw new DOMException('full', 'QuotaExceededError'); return set.call(this, k, v); }; }""")
        code = await full.until("CY.inspect().room", 10) and await full.js("CY.inspect().room")
        phones = [await join_room(br, code, n, touch=touch[n]) for n in ('Dan', 'Eva', 'Fia') if touch.setdefault(n, False) is False]
        await full.until("CY.inspect().players.filter(p => p.name).length === 3", 5)
        await full.click_on('#cy-start')
        await full.until("CY.inspect().phase === 'reveal'", 4)
        check('a browser that will not keep the game: it is played all the same', (await full.js("CY.inspect().written"), await full.js(KEPT), full.errors), (False, None, []))
        await full.reload()
        check('... and then the browser asks before its page is left, and the phones are told that the game is over', (full.leaving, await phones[0].until("CY.inspect().lost", 8), await phones[0].js(TEXT + "('cy-ph-losttext')")),
              (1, True, 'The game is over, or its page was closed.'))
        for p in [a, full] + phones:
            check(f'a game kept, and other tabs: no errors ({p.name})', p.errors, [])
    finally:
        await br.end()
        relay.stop()


async def keepscan():
    """Over the Wi-Fi: the phones scan their way back."""
    br = Browser()
    await br.start()
    try:
        tv, phones = await table(br, ['Ada', 'Bo', 'Cecilia'], settings=dict(SETTINGS, timer=30))
        await phones[0].click_on('#cy-ph-start')
        await tv.until("CY.inspect().phase === 'reveal'", 4)
        touch = {'Ada': False, 'Bo': True, 'Cecilia': False}
        await deal_in(tv, phones, touch)
        s = await tv.state()
        first = by_id(s, phones)[s['cur']['order'][0]]
        await first.stroke('#cy-ph-board', [(0.2, 0.3), (0.5, 0.35), (0.7, 0.3)], touch=touch[first.name])
        await tv.until(f"{KEPT}.match.cur.strokes.length === 1", 5)
        was = await tv.js(FACTS + "(CY.inspect())")
        check('over the Wi-Fi the browser asks before the page is left: the phones would have to scan their way back', (await tv.reload(), tv.leaving), (True, 1))
        check('... opened anew it asks whether to go on, and says how the phones come back', (await tv.until(ASKED, 6), (await tv.js(TEXT + "('cy-back-text')")).endswith(
            'The phones come back by scanning a code again: it is shown when you go on.')), (True, True))
        check('... they have lost contact', await everyone_sees(phones, "CY.inspect().screen === 'lost'", 15), True)
        await tv.click_on('#cy-back-go')
        check('Go on: the game as it was, and the code to come back by shown at once', (await tv.until("CY.inspect().phase === 'draw' && !document.getElementById('cy-rejoin').hidden", 4), await tv.js(FACTS + "(CY.inspect())") == was,
                                                                                    await tv.js(TEXT + "('cy-rejoin-title')"), await tv.until("!!document.querySelector('#cy-qr2 svg')", 4)), (True, True, 'Back in the game', True))
        # (the camera was not allowed before: its button is in the panel)
        if not await tv.until("CY.inspect().cam === 'on'", 4):
            await camera_on(tv)
        check('... with the camera for their codes, and the clock waiting', (await tv.js("CY.inspect().cam"), await tv.js("CY.inspect().awaited.length"), await tv.until(TEXT + "('cy-clock') === 'Waiting for the phones'", 4)), ('on', 3, True))
        # (no one is there to go on without them)
        check('... it says for whom, and that they have to scan', await tv.js(STAND_TV), ['Waiting for Ada, Bo and Cecilia', 'The game stands still meanwhile. The phone comes back by scanning the game’s code.', 'Show the code'])
        await tv.shot('t3-scan-back')
        back = []
        for k, p in enumerate(phones):
            await br.close(p)
            q = await join(br, tv, p.name, again_of=p, ready=False, touch=touch[p.name])
            back.append(q)
            check(f'... {p.name} back by a scan: the same player, in the game at once', (await q.until("CY.inspect().screen === 'board' && CY.inspect().pic.length === 1", 6), await tv.js("CY.inspect().players.length"), await tv.js("CY.inspect().awaited.length")),
                  (True, 3, 2 - k))
            if k < 2:
                check('... the code stays up for the others', await tv.js("[document.getElementById('cy-rejoin').hidden, CY.inspect().paused]"), [False, True])
        check('... all back: the code is put away, and the clock runs', (await tv.until("document.getElementById('cy-rejoin').hidden && !CY.inspect().paused", 4), await tv.until("CY.inspect().cam === 'off'", 3)), (True, True))
        for p in [tv] + back:
            check(f'a game kept, by scans: no errors ({p.name})', p.errors, [])
    finally:
        await br.end()


async def keepphone():
    """With phones only: the page of the phone that runs the game."""
    relay = Relay()
    await relay.start()
    br = Browser()
    await br.start()
    try:
        hanna = await pocket_host(br, 'Hanna', relay=RELAY, settings=dict(SETTINGS, timer=60))
        await hanna.click_on('#cy-ph-pocket')
        await named(hanna, 'Hanna')
        await hanna.until("CY.inspect().tv.room", 8)
        code = await hanna.js("CY.inspect().tv.room")
        ivar = await join_room(br, code, 'Ivar', touch=True)
        jon = await join_room(br, code, 'Jon')
        phones = [hanna, ivar, jon]
        touch = {'Hanna': False, 'Ivar': True, 'Jon': False}
        await hanna.until("CY.inspect().tv.players.filter(p => p.name).length === 3", 5)
        await hanna.click_on('#cy-ph-start')
        await deal_in(hanna, phones, touch, 'CY.inspect().tv')
        await draw_all(hanna, phones, touch, 'CY.inspect().tv')
        await hanna.until("CY.inspect().tv.phase === 'vote'", 4)
        was = await hanna.js(FACTS + "(CY.inspect().tv)")
        check('the phone that runs the game keeps it too', await hanna.js(f"{KEPT}.id === CY.inspect().tv.game && {KEPT}.pocket"), True)
        await hanna.reload()
        check('its page loaded again: the phone asks whether to go on, and the others wait for it', (await hanna.until(ASKED, 6), await hanna.reachable('#cy-back-go'), await hanna.reachable('#cy-back-new'),
                                                                                              await everyone_sees([ivar, jon], "CY.inspect().away && !CY.inspect().lost", 8)), (True, True, True, True))
        await hanna.shot('t4-phone-asked')
        await hanna.click_on('#cy-back-go')
        check('... Go on: the round as it was, its own player in it, and the others back by themselves', (
            await everyone_sees(phones, "CY.inspect().connected && !CY.inspect().away && CY.inspect().screen === 'vote' && CY.inspect().pic.length === 3", 10), await hanna.js(FACTS + "(CY.inspect().tv)") == was, await hanna.js("CY.inspect().tv.room")), (True, True, code))
        await br.close(hanna)
        # the page opened plainly: the choice, with the game first
        again = await screen_again(br, hanna, relay=RELAY, w=390, h=664, name='Hanna')
        check('the page opened plainly on that phone: the game is the first thing to choose', (await again.until("CY.inspect().screen === 'start' && !document.getElementById('cy-ph-kept').hidden", 6), await again.js(ASKED), await again.reachable('#cy-ph-goon'),
                                                                                              await again.js("[...document.querySelectorAll('.cy-ph-screen:not([hidden]) .cy-btn.cy-go')].filter(e => e.getClientRects().length && !e.closest('form')).map(e => e.id)")), (True, False, True, ['cy-ph-goon']))
        text = await again.js(TEXT + "('cy-ph-kepttext')")
        check('... with when it was, its round and its players', bool(re.fullmatch(r'\d\d:\d\d · Round 1 of 3 · (Hanna|Ivar|Jon), (Hanna|Ivar|Jon) and (Hanna|Ivar|Jon)', text)) or text, True)
        await fits(again, 'start', ['#cy-ph-goon', '#cy-ph-code', '#cy-ph-pocket', '#cy-ph-astv', '#cy-ph-help0'], 'start (with a game to go on with)')
        await again.device(390, 664)
        await again.shot('t5-choice-kept')
        await again.click_on('#cy-ph-goon')
        phones[0] = again
        check('... chosen, it goes on at once: the phone runs it again, and the others are back', (
            await again.until("CY.inspect().role === 'pocket' && CY.inspect().tv.phase === 'vote'", 6), await again.js(ASKED), await everyone_sees(phones, "CY.inspect().connected && !CY.inspect().away && CY.inspect().screen === 'vote'", 10), await again.js("location.hash")), (True, False, True, '#p'))
        # its own player leads the game from the sheet, whoever is first in the list
        await again.js("(CY.test.tv().m.players.reverse(), document.getElementById('cy-settings').dispatchEvent(new Event('close')), 1)")
        check('(its player is not the first in the list now)', await again.until("CY.inspect().v.players[0].id !== CY.inspect().pid", 4), True)
        await host_do(again, '#cy-host-skip')
        check('the phone that runs the game leads it, first in the list or not', await again.until("CY.inspect().tv.phase === 'guess'", 5), True)
        # the page opened once more in that browser, while the game goes on in this tab
        await again.js("(() => { const bc = CY.test.tv().bc, f = bc.onmessage; bc.onmessage = (e) => { if (e.data.t === 'running?') window.__asked = () => f(e); else f(e); }; return 1; })()")
        third = await screen_again(br, hanna, relay=RELAY, w=390, h=664, name='a third')
        kept_there = SHOWN + "('cy-ph-goon')"
        check('the game in a tab that is too busy to say so: it is offered in another', (await third.until(kept_there, 6), await again.until("!!window.__asked", 4)), (True, True))
        await again.js("(__asked(), 1)")
        check('... and no longer when it has said so: a game of one\'s own is the first thing to choose again', (await third.until("!" + kept_there, 4), await third.js("document.getElementById('cy-ph-pocket').classList.contains('cy-go')")), (True, True))
        await br.close(third)
        await br.close(again)
        # ... or another game chosen in its place
        other = await screen_again(br, hanna, relay=RELAY, w=390, h=664, name='Hanna')
        await other.until("!document.getElementById('cy-ph-kept').hidden", 6)
        await other.click_on('#cy-ph-pocket')
        check('another game started in its place: no more questions, and a room of its own', (await other.until("CY.inspect().role === 'pocket' && CY.inspect().tv.room", 10), await other.js(ASKED), await other.js("CY.inspect().tv.phase"), await other.js("CY.inspect().tv.room") != code), (True, False, 'lobby', True))
        for p in [other, ivar, jon]:
            check(f'a game kept on a phone: no errors ({p.name})', p.errors, [])
    finally:
        await br.end()
        relay.stop()


# ── A player who comes in during a game ──────────────────────────────────────

async def late():
    relay = Relay()
    await relay.start()
    br = Browser()
    await br.start()
    try:
        tv, code, phones, touch = await room_table(br, ['Ada', 'Bo', 'Cecilia'])
        ada, bo, cecilia = phones
        await ada.click_on('#cy-ph-start')
        await tv.until("CY.inspect().phase === 'reveal'", 4)
        check('during a game the big screen offers to let a player in', await tv.js("[document.getElementById('cy-letin').hidden, document.getElementById('cy-letin').textContent]"), [False, 'Let a player in'])
        await tv.click_on('#cy-letin')
        check('... the room\'s code and letters, for a phone that is new', (await tv.js(TEXT + "('cy-rejoin-title')"), await tv.js(TEXT + "('cy-rejoin-text')"), await tv.js(TEXT + "('cy-rejoin-code')"), await tv.js("!!document.querySelector('#cy-qr2 svg')")),
              ('Let a player in', f'Scan the code with the phone’s camera, or go to kvotab.se/cyklar on the phone and type {code}. A new player plays from the next round.', code, True))
        await tv.shot('u1-let-in')
        eve = await join_room(br, code, 'Eve', touch=True, ready=False)
        touch['Eve'] = True
        check('a phone that comes in while the cards are looked at says who it is first', (await eve.until("CY.inspect().screen === 'profile'", 5), await eve.js("CY.inspect().v.role == null")), (True, True))
        check('... the code is put away on the big screen', await tv.until("document.getElementById('cy-rejoin').hidden", 4), True)
        eid = await eve.js("CY.inspect().pid")
        row = f"document.querySelector('.cy-sc[data-pid=\"{eid}\"]').innerText.replace(/\\s+/g, ' ')"
        check('... where it stands among the players, as one of the next round', await tv.js(f"[{row}.includes('choosing a name'), {row}.includes('next round')]"), [True, True])
        await eve.type_into('#cy-ph-nameinput', 'Eve')
        await eve.tap_on('#cy-ph-ready')
        check('named, it looks on: no card to see, and it is told when it plays', (await eve.until("CY.inspect().screen === 'board'", 5), await eve.js(TEXT + "('cy-ph-turn')"), await eve.js(TEXT + "('cy-ph-watchnote')"), await eve.js(SHOWN + "('cy-ph-peek')"), await eve.js(SHOWN + "('cy-ph-tools')")),
              (True, 'The others are looking at their cards.', 'You play from the next round.', False, False))
        await fits(eve, 'board', ['#cy-ph-board', '#cy-ph-watchnote'], 'board (a player who looks on, the cards)')
        s = await tv.state()
        check('... the round is the others\': no card, no turn and no chance to be out cycling for one who came late', (len(s['cur']['order']), eid in s['cur']['order'], s['cur']['cyclist'] == eid, await eve.js("CY.inspect().v.secret == null")), (3, False, False, True))
        check('... nor is the word told on that phone in any other way', s['cur']['word'].lower() in (await eve.js("JSON.stringify(CY.inspect().v)")).lower(), False)
        await deal_in(tv, phones, touch)
        check('the cards seen by the three, the drawing starts: the late one is not waited for', await eve.until("CY.inspect().v.phase === 'draw' && document.getElementById('cy-ph-turn').textContent.includes('is drawing')", 4), True)
        await fits(eve, 'board', ['#cy-ph-board', '#cy-ph-watchnote', '#cy-ph-reacts button:last-child'], 'board (a player who looks on)')
        ids = await draw_all(tv, phones, touch)
        check('... and sees every line', await eve.until("CY.inspect().pic.length === 3", 4), True)
        await tv.until("CY.inspect().phase === 'vote'", 4)
        check('the votes: the late one has none to give', (await eve.until("CY.inspect().v.phase === 'vote' && CY.inspect().screen === 'board'", 4), await eve.js(TEXT + "('cy-ph-turn')"), await eve.js("document.querySelectorAll('.cy-votebtn').length")), (True, 'Who is out cycling?', 0))
        ph_of = by_id(s, phones)
        cyc = s['cur']['cyclist']
        check('... and none of the others can vote for them', [await p.js(f"CY.inspect().v.canVote.includes({json.dumps(eid)})") for p in phones], [False] * 3)
        for pid, p in ph_of.items():
            await vote_for(p, cyc if pid != cyc else next(i for i in ids if i != cyc), touch)
        check('... when the three have voted the game goes on', await tv.until("CY.inspect().phase === 'guess'", 4), True)
        await ph_of[cyc].type_into('#cy-ph-guessinput', 'zzz')
        await press(ph_of[cyc], '#cy-ph-guessgo', touch)
        await tv.until("CY.inspect().phase === 'judge'", 4)
        check('... the judging is the others\' too', (await eve.until("CY.inspect().v.phase === 'judge' && CY.inspect().screen === 'guess'", 4), await eve.js(SHOWN + "('cy-ph-yes')")), (True, False))
        for pid, p in ph_of.items():
            if pid != cyc:
                await press(p, '#cy-ph-no', touch)
        await tv.until("CY.inspect().phase === 'result'", 4)
        check('the result: no points of a round that was not theirs, and when they play', (await eve.until("CY.inspect().screen === 'result'", 4), await eve.js(TEXT + "('cy-ph-respoints')"), (await eve.js(TEXT + "('cy-ph-restext')")).endswith('You play from the next round.')), (True, '', True))
        check('... the others have theirs', all([re.fullmatch(r'\+\d+ points?|No points', await p.js(TEXT + "('cy-ph-respoints')")) for p in phones]), True)
        await eve.shot('u2-late-result')
        await tv.click_on('#cy-next')
        phones.append(eve)
        check('the next round: a card for the late one too, and a turn', (await everyone_sees(phones, "CY.inspect().screen === 'reveal' && ['artist', 'cyclist'].includes(CY.inspect().v.role)", 5), eid in (await tv.state())['cur']['order'], await tv.js("CY.inspect().players.some(p => p.late)")), (True, True, False))
        await deal_in(tv, phones, touch)
        await tv.until("CY.inspect().phase === 'draw'", 4)
        s = await tv.state()
        nxt = by_id(s, phones)[s['cur']['order'][1]]
        check('whoever draws next is told so, and no other', [(await p.until("CY.inspect().v.phase === 'draw'", 3), await p.js(TEXT + "('cy-ph-watchnote')")) for p in phones], [(True, 'You are next!' if p is nxt else '') for p in phones])

        # one who comes in and has not said who they are
        mute = await join_room(br, code, 'Fia', ready=False)
        mid = await mute.js("CY.inspect().pid")
        await draw_all(tv, phones, touch)
        for step in ('vote', 'guess'):
            await tv.until(f"CY.inspect().phase === '{step}'", 4)
            await tv.click_on('#cy-skip')
        await tv.until("CY.inspect().phase === 'result'", 4)
        await tv.click_on('#cy-next')
        await tv.until("CY.inspect().phase === 'reveal' && CY.inspect().round === 3", 4)
        check('one who has not said who they are by then is not dealt in: they still can say it, and play the round after', (mid in (await tv.state())['cur']['order'], await mute.js("CY.inspect().screen")), (False, 'profile'))
        await tv.click_on('#cy-skip')
        await tv.until("CY.inspect().phase === 'draw'", 4)
        while await tv.js("CY.inspect().phase") == 'draw':
            turn = await tv.js("CY.inspect().cur.turn")
            await tv.click_on('#cy-skip')
            await tv.until(f"CY.inspect().phase !== 'draw' || CY.inspect().cur.turn !== {turn}", 4)
        for step in ('vote', 'guess'):
            await tv.until(f"CY.inspect().phase === '{step}'", 4)
            await tv.click_on('#cy-skip')
        await tv.until("CY.inspect().phase === 'result'", 4)
        await tv.click_on('#cy-next')
        await tv.until("CY.inspect().phase === 'final'", 4)
        check('the end: whoever has played is in the list with their points, whoever only looked on is not', sorted(await tv.js("[...document.querySelectorAll('.cy-standings .cy-st-name')].map(e => e.textContent)")), ['Ada', 'Bo', 'Cecilia', 'Eve'])
        check('... the big screen no longer offers to let anyone in: that is for the waiting room', await tv.js("document.getElementById('cy-letin').hidden"), True)
        for p in [tv, mute] + phones:
            check(f'late: no errors ({p.name})', p.errors, [])
    finally:
        await br.end()
        relay.stop()

    # over the Wi-Fi, by the two scans; and a game that is full
    br = Browser()
    await br.start()
    try:
        tv, phones = await table(br, ['Ada', 'Bo', 'Cecilia'], settings=SETTINGS)
        await tv.click_on('#cy-start')
        await tv.until("CY.inspect().phase === 'reveal'", 4)
        await tv.click_on('#cy-letin')
        check('over the Wi-Fi the same: the code, and the camera for the phone\'s own', (await tv.until("CY.inspect().cam === 'on'", 6), await tv.js(TEXT + "('cy-rejoin-title')"), await tv.js(TEXT + "('cy-rejoin-text')")),
              (True, 'Let a player in', 'Scan the code, then hold the phone up to the camera. A new player plays from the next round.'))
        eve = await join(br, tv, 'Eve', ready=False)
        check('... a new phone is in by its scan, and the panel and the camera go', (await eve.until("CY.inspect().screen === 'profile'", 5), await tv.until("document.getElementById('cy-rejoin').hidden && CY.inspect().cam === 'off'", 4)), (True, True))
        # the first player's phone lets one in as well
        await phones[0].until("!document.getElementById('cy-ph-hostbtn').hidden", 4)
        await phones[0].click_on('#cy-ph-hostbtn')
        await phones[0].until("document.getElementById('cy-hostsheet').open", 3)
        await phones[0].click_on('#cy-host-door')
        check('... and the first player\'s phone shows a code too, from the gear', (await phones[0].until("CY.inspect().door.open && CY.inspect().door.url", 8), await phones[0].js(TEXT + "('cy-door-title')"), (await phones[0].js(TEXT + "('cy-door-who')")).startswith('A new player plays from the next round. In the game: Ada, Bo')),
              (True, 'Let a player in', True))
        # ten in: no more
        await tv.js("""(() => { const m = CY.test.tv().m; while (m.players.length < 10) CY_GAME.join(m, { id: 'x' + m.players.length, name: 'X' + m.players.length, ready: true });
          document.getElementById('cy-settings').dispatchEvent(new Event('close')); return 1; })()""")
        check('with ten players in, and all there, no one more is offered a place', (await tv.js("[CY.inspect().players.length, document.getElementById('cy-letin').hidden]"), await phones[0].until("CY.inspect().v.players.length === 10", 4),
                                                                                  await phones[0].js("(document.getElementById('cy-ph-hostbtn').click(), !!document.getElementById('cy-host-door'))")), ([10, True], True, False))
        for p in [tv, eve] + phones:
            check(f'late, over the Wi-Fi: no errors ({p.name})', p.errors, [])
    finally:
        await br.end()


# ── The picture looked at again ──────────────────────────────────────────────

# How strong each player's lines are in a picture, at the middle of every piece of them: 1 for their own colour, 0 for
# the paper; the least and the most of it, for each player.
STRONG = """((canvas, strokes, colourOf) => {
  const x = canvas.getContext('2d'), k = canvas.width / 1000, out = {};
  for (const s of strokes) {
    const hex = colourOf(s.id), own = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
    for (let i = 0; i + 3 < s.pts.length; i += 2) {
      const at = [(s.pts[i] + s.pts[i + 2]) / 2 * k, (s.pts[i + 1] + s.pts[i + 3]) / 2 * k].map(Math.round);
      const got = x.getImageData(at[0], at[1], 1, 1).data;
      const c = [0, 1, 2].reduce((a, b) => (own[a] < own[b] ? a : b));   // where the colour is farthest from white
      const f = (255 - got[c]) / (255 - own[c]);
      const o = out[s.id] || (out[s.id] = [9, -9]);
      o[0] = Math.min(o[0], f); o[1] = Math.max(o[1], f);
    }
  }
  return out;
})"""
STRONG_TV = STRONG + "(document.getElementById('cy-board'), CY.test.tv().m.cur.strokes, (id) => CY.inspect().players.find((p) => p.id === id).color)"
STRONG_PH = STRONG + "(document.getElementById('cy-ph-thumbc'), CY.test.ph().pic, (id) => CY.inspect().v.players.find((p) => p.id === id).color)"
# The names a tag over a picture shows from now on, in turn.
TAGS = """((id) => { const e = document.getElementById(id); window.__tags = [];
  new MutationObserver(() => { const n = e.hidden ? '' : e.textContent; if (n && __tags[__tags.length - 1] !== n) __tags.push(n); }).observe(e, { childList: true, attributes: true }); return 1; })(%s)"""


def strengths(got, whole):
    """Whether those in whole have all of their colour, and every other a faint one."""
    return {pid: ('whole' if lo > 0.93 else 'faint' if 0.05 < lo and hi < 0.3 else f'{lo:.2f} to {hi:.2f}') for pid, (lo, hi) in got.items()} == \
        {pid: ('whole' if pid in whole else 'faint') for pid in got} or got


async def again():
    relay = Relay()
    await relay.start()
    br = Browser()
    await br.start()
    try:
        tv, code, phones, touch = await room_table(br, ['Ada', 'Bo', 'Cecilia'])
        await tv.click_on('#cy-start')
        await deal_in(tv, phones, touch)
        check('while the picture is drawn there is nothing to press for whose lines are whose, and it is not drawn again', await tv.js("[document.querySelectorAll('.cy-lines').length, !!document.getElementById('cy-replay')]"), [0, False])
        await tv.js(TAGS % json.dumps('cy-whotag'))
        ids = await draw_all(tv, phones, touch)
        name = {p['id']: p['name'] for p in (await tv.state())['players']}
        check('the votes begin: the big screen draws the picture once more by itself', await tv.until("CY.inspect().phase === 'vote' && CY.inspect().view.running", 3), True)
        check('... with a button to have all of it at once', (await tv.js(TEXT + "('cy-replay')"), await tv.reachable('#cy-replay')), ('Show all of it', True))
        await tv.until("!document.getElementById('cy-whotag').hidden", 3)
        await tv.shot('v1-again')
        check('... it comes to its end by itself, the button then being for once more', (await tv.until("!CY.inspect().view.running", 14), await tv.js(TEXT + "('cy-replay')"), await tv.js("document.getElementById('cy-whotag').hidden")), (True, 'Show how it was drawn', True))
        check('... it named whoever drew each line, in the order they were drawn', await tv.js('__tags'), [name[i] for i in ids])
        check('... and the picture is whole again', strengths(await tv.js(STRONG_TV), ids), True)
        # half way: what is not drawn yet is faint
        half = await tv.js("""(() => { const v = CY.test.tv().view; v.again(); v.run.from = performance.now() - v.run.ms * 0.5; cancelAnimationFrame(v.run.frame); v.paint(); return """ + STRONG_TV + """; })()""")
        check('drawn once more, half way: the first line is whole and the last one faint', (half[ids[0]][0] > 0.93, half[ids[2]][1] < 0.3), (True, True))
        await tv.js("(CY.test.tv().view.reset(), 1)")
        # one player's lines
        await tv.click_on(f'[id="cy-lines-{ids[1]}"]')
        check('a player pressed on the big screen: their lines stand out, and theirs alone', (strengths(await tv.js(STRONG_TV), ids[1:2]), await tv.js("[...document.querySelectorAll('.cy-lines')].map(b => [b.dataset.pid, b.getAttribute('aria-pressed')])")),
              (True, [[p['id'], 'true' if p['id'] == ids[1] else 'false'] for p in sorted((await tv.state())['players'], key=lambda p: -p['score'])]))
        await tv.shot('v2-lines')
        check('... and the button says whose, to one who does not see it', await tv.js(f"document.querySelector('[id=\"cy-lines-{ids[1]}\"]').getAttribute('aria-label')"), f'The lines of {name[ids[1]]}')
        await tv.click_on(f'[id="cy-lines-{ids[2]}"]')
        check('... another pressed: theirs instead', strengths(await tv.js(STRONG_TV), ids[2:]), True)
        await tv.click_on(f'[id="cy-lines-{ids[2]}"]')
        check('... pressed again: all of them', strengths(await tv.js(STRONG_TV), ids), True)
        await tv.click_on('#cy-replay')
        check('Show how it was drawn: once more', await tv.until("CY.inspect().view.running", 2), True)
        await tv.click_on('#cy-replay')
        check('... and Show all of it ends that', (await tv.until("!CY.inspect().view.running", 2), strengths(await tv.js(STRONG_TV), ids)), (True, True))

        # on a phone, in a game with a big screen
        s = await tv.state()
        cyc = s['cur']['cyclist']
        ph_of = by_id(s, phones)
        ada = phones[0]
        check('a phone has the picture too, from the votes on', (await ada.until("CY.inspect().screen === 'vote' && !document.getElementById('cy-ph-thumbbox').hidden", 4), strengths(await ada.js(STRONG_PH), ids)), (True, True))
        await ada.js(TAGS % json.dumps('cy-ph-who'))
        await ada.click_on('#cy-ph-replay')
        check('... with a button that draws it once more, and says whose line it is', (await ada.until("CY.inspect().view.running", 2), await ada.js("document.getElementById('cy-ph-replay').getAttribute('aria-label')"), await ada.until("!CY.inspect().view.running", 14), await ada.js('__tags')),
              (True, 'Show all of it', True, [name[i] for i in ids]))
        me = await ada.js("CY.inspect().pid")
        one = next(i for i in ids if i != me)
        await ada.click_on(f'[id="cy-vote-{one}"]')
        check('whoever is chosen in the votes has their lines stand out on that phone', (await ada.js("CY.inspect().view.lit"), strengths(await ada.js(STRONG_PH), [one])), (one, True))
        check('... and on no other', [await p.js("CY.inspect().view.lit") for p in phones[1:]] + [await tv.js("CY.inspect().view.lit")], [None, None, None])
        await ada.shot('v3-phone-chosen')
        # the votes go on without that one: nothing is left standing out where it cannot be taken back
        for p in phones[1:]:
            pid = await p.js("CY.inspect().pid")
            await vote_for(p, cyc if pid != cyc else next(i for i in ids if i != cyc), touch)
        await tv.click_on('#cy-skip')
        check('the votes over before that vote was given: all the lines again in the next step', (await ada.until("['guess', 'vote'].includes(CY.inspect().v.phase) && !(CY.inspect().v.phase === 'vote' && CY.inspect().v.ballot === 1)", 4), await ada.until("CY.inspect().view.lit === null", 3), strengths(await ada.js(STRONG_PH), ids)), (True, True, True))
        for _ in range(4):
            if await tv.js("CY.inspect().phase") == 'result':
                break
            here = await tv.js("CY.inspect().phase + CY.inspect().cur.ballot")
            await tv.click_on('#cy-skip')
            await tv.until(f"CY.inspect().phase + CY.inspect().cur.ballot !== {json.dumps(here)}", 4)
        check('the result: the picture is still there to look at, on both', (await tv.reachable('#cy-replay'), await tv.js("document.querySelectorAll('.cy-lines').length"), await ada.until("CY.inspect().screen === 'result' && document.querySelectorAll('#cy-ph-resboard .cy-lines').length === 3", 4)), (True, 3, True))
        await ada.click_on(f'#cy-ph-resboard [id="cy-lines-{ids[0]}"]')
        check('... a player pressed on a phone\'s list of points: their lines stand out', (strengths(await ada.js(STRONG_PH), ids[:1]), await ada.js("[...document.querySelectorAll('#cy-ph-resboard .cy-lines')].filter(b => b.getAttribute('aria-pressed') === 'true').map(b => b.dataset.pid)")), (True, ids[:1]))
        # the next round: a picture of its own
        await tv.click_on(f'[id="cy-lines-{ids[0]}"]')
        await tv.click_on('#cy-next')
        await tv.until("CY.inspect().phase === 'reveal'", 4)
        check('the next round begins with all lines whole again, on the big screen', await tv.js("[CY.inspect().view.lit, CY.inspect().view.running]"), [None, False])

        # asked for less movement: it does not start by itself
        await tv.call('Emulation.setEmulatedMedia', {'features': [{'name': 'prefers-reduced-motion', 'value': 'reduce'}]})
        await deal_in(tv, phones, touch)
        await tv.js("(() => { const v = CY.test.tv().view, a = v.again.bind(v); window.__ran = 0; v.again = () => { __ran++; a(); }; return 1; })()")
        await draw_all(tv, phones, touch)
        await tv.until("CY.inspect().phase === 'vote'", 4)
        await tv.until("!!document.getElementById('cy-replay')", 3)
        check('asked for less movement: the picture is not drawn once more by itself', await tv.js("[__ran, CY.inspect().view.running]"), [0, False])
        await tv.click_on('#cy-replay')
        check('... but at its button', await tv.js("[__ran, CY.inspect().view.running]"), [1, True])
        for p in [tv] + phones:
            check(f'looked at again: no errors ({p.name})', p.errors, [])
    finally:
        await br.end()
        relay.stop()


# ── The game led from a phone, and from the big screen's own buttons ──────────

HOST_BUTTONS = "[...document.querySelectorAll('#cy-host-body > button')].map(e => e.textContent)"
# Something said to the game by a phone's link itself, as a page changed by hand could.
SAY = "(CY.test.ph().link.send(%s), 1)"


async def remote():
    relay = Relay()
    await relay.start()
    br = Browser()
    await br.start()
    try:
        tv, code, phones, touch = await room_table(br, ['Ada', 'Bo', 'Cecilia'], timer=60, turns=2)
        ada, bo, cecilia = phones
        check('every phone has a button for the game at the top, in the waiting room', [await p.js(SHOWN + "('cy-ph-hostbtn')") for p in phones], [True] * 3)
        await ada.click_on('#cy-ph-start')
        await everyone_sees(phones, "CY.inspect().screen === 'reveal'")
        check('... and during a game', [await p.js(SHOWN + "('cy-ph-hostbtn')") for p in phones], [True] * 3)
        await host_sheet(bo, touch=True)
        check('... behind it, where the phone does not lead the game: the way in for others, the rules and the way out', (await bo.js(HOST_BUTTONS), await bo.js("!!document.querySelector('.cy-host-keep')")), (['Let a player in', 'How to play', 'Leave the game'], False))
        await bo.tap_on('#cy-hostsheet [data-close]')
        await host_sheet(ada)
        check('... the first player\'s leads it: what the big screen\'s buttons do, while the cards are looked at', (await ada.js(HOST_BUTTONS), await ada.js(TEXT + "('cy-host-status')") == 'Round 1 of 3 · Category: ' + await tv.js("CY.inspect().cur.cat"), await ada.js("document.querySelector('.cy-host-keep').textContent")),
              (['Go on without them', 'Deal new cards', 'Let a player in', 'How to play', 'End the game', 'Leave the game'], True, 'You were the first one in, so your phone can do what the buttons on the big screen do.'))
        await ada.shot('w1-remote')
        await fits(ada, 'reveal', ['#cy-host-skip', '#cy-host-deal', '#cy-host-door', '#cy-host-end', '#cy-hostsheet [data-close]'], 'sheet (the first player\'s, during a game)')
        await ada.device(390, 664)

        # new cards, with nothing drawn: at once
        for p in phones[1:]:
            await hold_card(p, touch[p.name])
        before = (await tv.state())['cur']
        await ada.click_on('#cy-host-deal')
        check('new cards dealt from that phone, with nothing drawn yet: at once, with another word', (await tv.until(f"CY.inspect().cur.deal === {before['deal'] + 1}", 4), await tv.js("CY.inspect().cur.word") != before['word'], await tv.js("[CY.inspect().phase, CY.inspect().round, document.getElementById('cy-ask').open]"), await ada.js("document.getElementById('cy-ask').open")),
              (True, True, ['reveal', 1, False], False))
        check('... everyone has a card to look at again', await everyone_sees(phones, "CY.inspect().screen === 'reveal' && document.getElementById('cy-ph-seen').disabled && !document.getElementById('cy-ph-seen').hidden && document.getElementById('cy-ph-revnote').textContent === ''", 4), True)
        check('... the word that was not played is left alone for some games', await tv.js(f"CY.test.tv().recent.includes(CY_GAME.fold({json.dumps(before['word'])}))"), True)
        await deal_in(tv, phones, touch)
        s = await tv.state()
        order = s['cur']['order']
        ph_of = by_id(s, phones)

        # the clock: stopped, and a turn skipped while it stands
        check('while someone draws the sheet has the clock too, and says whose turn it is', (await host_sheet(ada), await ada.js(HOST_BUTTONS), await ada.js(TEXT + "('cy-host-status')")),
              (True, ['Skip this turn', 'Pause', 'Deal new cards', 'Let a player in', 'How to play', 'End the game', 'Leave the game'], f"Round 1 of 3 · Category: {s['cur']['cat']}" + ('' if ph_of[order[0]] is ada else f' · {ph_of[order[0]].name} is drawing')))
        await tv.js("(CY.test.tv().m.cur.deadline = Date.now() + 9000, 1)")   # (most of the turn's time has gone)
        await ada.click_on('#cy-host-pause')
        check('Pause from the phone: the clock stands, and the big screen says so', (await tv.until("CY.inspect().paused", 4), await tv.js("document.getElementById('cy-clock').textContent"), await tv.js("document.getElementById('cy-pausebtn').getAttribute('aria-pressed')")), (True, 'Paused', 'true'))
        check('... nothing is drawn meanwhile', (await ph_of[order[0]].stroke('#cy-ph-board', [(0.2, 0.2), (0.5, 0.3)], touch=touch[ph_of[order[0]].name]), await ph_of[order[0]].js("CY.inspect().pic.length"), await tv.js("CY.inspect().cur.strokes")), (None, 0, 0))
        tools = "['cy-ph-undo', 'cy-ph-done'].map((i) => document.getElementById(i).disabled)"
        check('... and Undo and Done, which would do nothing, are greyed out', await ph_of[order[0]].js(tools), [True, True])
        await host_do(ada, '#cy-host-skip')
        check('the turn skipped while the clock stands: the next one\'s turn, and the clock still stands', (await tv.until(f"CY.inspect().cur.who === {json.dumps(order[1])}", 4), await tv.js("CY.inspect().paused")), (True, True))
        await host_sheet(ada)
        check('... the sheet says Play on', await ada.js(TEXT + "('cy-host-pause')"), 'Play on')
        await ada.click_on('#cy-host-pause')
        check('... started again: with all of the next one\'s time, not what was left of the last', (await tv.until("!CY.inspect().paused", 4), await tv.js("(CY.test.tv().m.cur.deadline - Date.now()) / 1000 > 55")), (True, True))

        # what only the first player's phone may, and only in the step it was meant for
        step = await tv.js("(c => [c.deal, 'draw', c.turn, c.ballot].join(':'))(CY.inspect().cur)")
        for what in ('skip', 'pause', 'deal', 'end', 'lobby'):
            await bo.js(SAY % json.dumps({'t': 'host', 'do': what}))
        await bo.js(SAY % json.dumps({'t': 'react', 'k': 2}))
        await tv.until("CY.inspect().reacts.length === 1", 4)   # (all that Bo's phone said before has been heard too)
        check('another phone that asks for the same is not heeded', await tv.js("(c => [CY.inspect().phase, CY.inspect().paused, c && [c.deal, 'draw', c.turn, c.ballot].join(':')])(CY.inspect().cur)"), ['draw', False, step])
        await ada.js(SAY % json.dumps({'t': 'host', 'do': 'skip', 'at': step}))
        await tv.until("CY.inspect().cur.turn === 2", 4)
        await ada.js(SAY % json.dumps({'t': 'host', 'do': 'skip', 'at': step}))
        for what in ('toString', 'constructor', '__proto__', None, 7):   # (names that every object in JavaScript answers to)
            await ada.js(SAY % json.dumps({'t': 'host', 'do': what}))
        await ada.js(SAY % json.dumps({'t': 'react', 'k': 1}))
        await tv.until("CY.inspect().reacts.length === 2", 4)
        check('a turn skipped twice from the same step: once, so that the next one keeps their turn; and nothing else that is asked for does anything', (await tv.js("CY.inspect().cur.turn"), tv.errors), (2, []))

        # the big screen's own: new cards once something is drawn are asked about
        ph = ph_of[order[2]]
        await ph.until("!document.getElementById('cy-ph-tools').hidden", 4)
        await ph.stroke('#cy-ph-board', [(0.2, 0.5), (0.6, 0.5)], touch=touch[ph.name])
        await tv.until("CY.inspect().cur.strokes === 1", 4)
        deal = await tv.js("CY.inspect().cur.deal")
        await tv.click_on('#cy-deal')
        check('Deal new cards at the big screen, with something drawn: it asks first', (await tv.until("document.getElementById('cy-ask').open", 3), await tv.js(TEXT + "('cy-ask-title')"), await tv.js(TEXT + "('cy-ask-yes')"), await tv.js("CY.inspect().cur.deal")),
              (True, 'Deal the round again, with a new word? The picture is lost.', 'Deal new cards', deal))
        await tv.click_on('#cy-ask-no')
        check('... no: the round goes on', (await tv.until("!document.getElementById('cy-ask').open", 3), await tv.js("[CY.inspect().cur.deal, CY.inspect().cur.strokes]")), (True, [deal, 1]))
        # ... and from the phone
        await host_sheet(ada)
        await ada.click_on('#cy-host-deal')
        check('... the phone asks too', (await ada.until("document.getElementById('cy-ask').open", 3), await ada.reachable('#cy-ask-yes'), await tv.js("CY.inspect().cur.deal")), (True, True, deal))
        await ada.click_on('#cy-ask-yes')
        check('... yes: new cards, on a clean sheet', (await tv.until(f"CY.inspect().cur.deal === {deal + 1} && CY.inspect().phase === 'reveal'", 4), await tv.js("CY.inspect().cur.strokes"), await everyone_sees(phones, "CY.inspect().screen === 'reveal' && CY.inspect().pic.length === 0", 4)), (True, 0, True))

        # a pause is over when the drawing is
        await deal_in(tv, phones, touch)
        for turn in range(6):
            if turn == 5:
                await tv.click_on('#cy-pausebtn')
                await tv.until("CY.inspect().paused", 3)
            await tv.click_on('#cy-skip')
            await tv.until(f"CY.inspect().phase !== 'draw' || CY.inspect().cur.turn === {turn + 1}", 4)
        check('the last turn skipped while the clock stands: the votes, and no pause left over for the next round', (await tv.until("CY.inspect().phase === 'vote'", 4), await tv.js("CY.inspect().paused"), await ada.until("CY.inspect().v.phase === 'vote' && !CY.inspect().v.paused", 4)), (True, False, True))
        await tv.click_on('#cy-skip')
        await tv.until("CY.inspect().phase === 'guess'", 4)
        check('once the votes are counted no new cards are dealt', (await tv.js("!!document.getElementById('cy-deal')"), await host_sheet(ada), await ada.js(HOST_BUTTONS)), (False, True, ['Go on without them', 'Let a player in', 'How to play', 'End the game', 'Leave the game']))
        await ada.click_on('#cy-host-skip')
        await tv.until("CY.inspect().phase === 'result'", 4)

        # the first player's phone goes: the next one's leads
        await br.close(ada)
        check('the first player\'s phone out of contact: the game waits for it, and the next one\'s leads meanwhile', await bo.until("CY.inspect().v.lead && !!CY.inspect().v.stand", 14), True)
        await bo.tap_on('#cy-ph-hostbtn')
        await bo.until("document.getElementById('cy-hostsheet').open", 3)
        check('... with the way on without the one who is out, and their way back in', await bo.js(HOST_BUTTONS), ['Go on without them', 'Let a player back in', 'How to play', 'End the game', 'Leave the game'])
        await bo.tap_on('#cy-host-door')
        check('... the room\'s code and letters', (await bo.until("CY.inspect().door.open", 3), await bo.js(TEXT + "('cy-door-title')"), await bo.js(TEXT + "('cy-door-code')")), (True, 'Let a player back in', code))
        await bo.js("(document.querySelector('#cy-door [data-close]').click(), 1)")
        await bo.tap_on('#cy-ph-hostbtn')
        await bo.until("document.getElementById('cy-hostsheet').open", 3)
        await bo.tap_on('#cy-host-end')
        check('End the game, from the phone: it asks first', (await bo.until("document.getElementById('cy-ask').open", 3), await tv.js("CY.inspect().phase")), (True, 'result'))
        await bo.tap_on('#cy-ask-yes')
        check('... yes: everyone is in the waiting room', (await tv.until("CY.inspect().phase === 'lobby'", 4), await everyone_sees([bo, cecilia], "CY.inspect().screen === 'wait'", 4)), (True, True))
        for p in [tv, bo, cecilia]:
            check(f'led from a phone: no errors ({p.name})', p.errors, [])
    finally:
        await br.end()
        relay.stop()


async def held():
    """Buttons pressed as people press: down, a moment, and up; while the clock runs, the ink goes and the others play."""
    relay = Relay()
    await relay.start()
    br = Browser()
    await br.start()
    try:
        tv, code, phones, touch = await room_table(br, ['Ada', 'Bo', 'Cecilia', 'Dan'], timer=90, turns=3)   # (a clock that runs, and does not run out)
        ada, bo, cecilia, dan = phones

        # ── in the waiting room ──
        await ada.click_on('#cy-ph-edit')
        await ada.until("CY.inspect().screen === 'profile'", 3)
        mine, other = (await ada.js("[...document.querySelectorAll('#cy-ph-colours button:not(:disabled)')].filter(b => b.getAttribute('aria-checked') !== 'true').map(b => b.dataset.c)"))[:2]
        x, y = await ada.press(f'#cy-ph-colours [data-c="{mine}"]')
        await dan.js(f"CY.test.ph().link.send({{ t: 'me', color: '{other}' }})")
        await ada.until(f"document.querySelector('#cy-ph-colours [data-c=\"{other}\"]').disabled", 3)
        await ada.release(x, y)
        check('a colour, held as another player takes theirs: chosen, and the other one taken', (await tv.until(f"CY.test.tv().m.players[0].color === '{mine}'", 3), await tv.js("CY.test.tv().m.players[3].color")), (True, other))
        await ada.click_on('#cy-ph-ready')

        # ── the turns: on the big screen, and in the sheet on the first player's phone ──
        await tv.click_on('#cy-start')
        await deal_in(tv, phones, touch)
        ph_of = by_id(await tv.state(), phones)
        pid = await ada.js("CY.inspect().pid")
        places = {'screen': (tv, '#cy-skip', 'CY.inspect().cur.turn'), 'phone': (ada, '#cy-host-skip', 'CY.inspect().v.turn')}
        times, missed = dict.fromkeys(places, 0), []
        while (s := await tv.state())['phase'] == 'draw' and (turn := s['cur']['turn']) < 11:
            who = ph_of[s['cur']['who']]
            await who.until("!document.getElementById('cy-ph-tools').hidden", 4)
            place = 'phone' if who is not ada and times['phone'] <= times['screen'] else 'screen'
            page, button, turn_there = places[place]
            by_itself = not times[place]
            times[place] += 1
            lines = await tv.js("CY.inspect().cur.strokes")
            high = 0.05 + 0.08 * turn
            # the one whose turn it is draws meanwhile: every point of it moves the ink on the big screen, and is told to the phones
            line = asyncio.ensure_future(who.stroke('#cy-ph-board', [(0.1 + 0.8 * k / 60, high) for k in range(4 if by_itself else 60)], touch=touch[who.name], pause=0.02))
            await tv.until(f"CY.inspect().cur.strokes > {lines}", 3)
            if page is ada:
                await ada.click_on('#cy-ph-hostbtn')
                await ada.until("document.getElementById('cy-hostsheet').open", 3)
            if by_itself:
                await line
                x, y = await page.press(button)
                await press(who, '#cy-ph-done', touch)
                await page.until(f"{turn_there} === {turn + 1}", 4)
                await page.release(x, y)
                if page is ada:   # (what the phone had asked for has come when a face sent after it has)
                    await ada.js("CY.test.ph().link.send({ t: 'react', k: 0 })")
                    await tv.until(f"CY.test.tv().reacts.has({json.dumps(pid)})", 3)
                check(f"Skip this turn, held on the {place} as the turn goes by of itself: the next one keeps theirs", await tv.js("CY.inspect().cur.turn"), turn + 1)
            else:
                x, y = await page.press(button)
                await asyncio.sleep(0.15)   # (how long the button is held is what is tried)
                await page.release(x, y)
                if not await tv.until(f"CY.inspect().cur.turn === {turn + 1}", 2):
                    missed.append([place, turn])
                    await tv.click_on('#cy-skip')
                await line
            if await ada.js("document.getElementById('cy-hostsheet').open"):
                await ada.click_on('#cy-hostsheet [data-close]')
        check('Skip this turn, held for a moment as a finger holds it while someone draws: the turn goes by, each time', missed, [])
        check('... tried at least four times on the screen, and four on the phone', (times['screen'] > 4, times['phone'] > 4), (True, True))

        # ── the votes ──
        await tv.click_on('#cy-skip')
        await tv.until("CY.inspect().phase === 'vote'", 4)
        id_of = {p.name: i for i, p in ph_of.items()}
        await tv.js(f"(CY.test.tv().m.cur.cyclist = {json.dumps(id_of['Dan'])}, 1)")   # (whoever it was: Ada leads the game, and is to have her hands free for it)
        await vote_for(ada, id_of['Dan'], touch)
        x, y = await ada.press('#cy-ph-revote')
        await vote_for(bo, id_of['Dan'], touch)
        await ada.until("CY.inspect().v.voted.length === 2", 4)
        await ada.release(x, y)
        check('Change my vote, held as the vote of another comes in: there is a choice again', await ada.until("!!document.getElementById('cy-ph-voteok')", 3), True)

        # ── the guess: the sheet says the same as in the step after it, and its button is another ──
        for p, to in ((ada, 'Dan'), (cecilia, 'Dan'), (dan, 'Ada')):
            await vote_for(p, id_of[to], touch)
        await ada.until("CY.inspect().v.phase === 'guess'", 4)
        await host_sheet(ada)
        x, y = await ada.press('#cy-host-skip')
        await dan.type_into('#cy-ph-guessinput', 'zzz')
        await press(dan, '#cy-ph-guessgo', touch)
        await ada.until("CY.inspect().v.phase === 'judge' && " + SEEN, 6)   # (held for longer than a new step keeps its buttons back)
        await ada.release(x, y)
        await ada.js("CY.test.ph().link.send({ t: 'react', k: 3 })")
        await tv.until(f"(r => !!r && r.k === 3)(CY.test.tv().reacts.get({json.dumps(pid)}))", 3)
        check('Go on without them, held on the phone as the guess is given: it is judged all the same', await tv.js("CY.inspect().phase"), 'judge')
        for p in [tv] + phones:
            check(f'a button held: no errors ({p.name})', p.errors, [])
    finally:
        await br.end()
        relay.stop()


# ── Presses that come just as the game goes on ───────────────────────────────

# Each of a phone's buttons that end something, but Done: pressed as its step has just come, and later. What it then asks
# the game for is noted here and goes no further.
ALL_ENDS = """(() => {
  const link = CY.test.ph().link, send = link.send, holds = CY.test.holds, out = [];
  for (const ms of [1e9, 0]) {
    const said = [];
    link.send = (m) => { said.push([m.t, m.do, m.yes].filter((x) => x !== undefined).join(' ')); return true; };
    CY.test.holds = ms;
    for (const id of ['start', 'next', 'again', 'newplayers', 'noidea', 'yes', 'no']) document.getElementById('cy-ph-' + id).click();
    out.push(said);
  }
  link.send = send;
  CY.test.holds = holds;
  return out;
})()"""


async def soon():
    """The game goes from step to step by itself too. A press meant for the step before does nothing in the next, whether
    it began before the step came or just after; and a button stays under the finger as the others vote."""
    relay = Relay()
    await relay.start()
    br = Browser()
    await br.start()

    async def early(page, on=True):
        """What is a moment to a person is six seconds from now, so that a press at once is one on a busy computer too."""
        await page.js("(CY.test.holds = " + ("CY.inspect().since + 6000" if on else "700") + ", 1)")

    async def heard(ph, k):
        """All that a phone has asked for has come to the game: a face sent after it has."""
        await ph.js(SAY % json.dumps({'t': 'react', 'k': k}))
        await tv.until(f"(r => r && r.k === {k})(CY.test.tv().reacts.get({json.dumps(await ph.js('CY.inspect().pid'))}))", 4)

    try:
        tv, code, phones, touch = await room_table(br, ['Ada', 'Bo', 'Cecilia', 'Dan'], timer=0, turns=1)
        ada, bo, cecilia, dan = phones
        check('a button in a new step waits for less than a second, and a press holds up the big screen for no more than one', ([500 <= await p.js("CY.test.holds") <= 1000 for p in (tv, ada)], await tv.js("CY.test.press <= 1000")), ([True, True], True))

        # ── the waiting room ──
        eva = await join_room(br, code, 'Eva')
        await tv.js("(CY.test.press = 60000, 1)")   # (a press is as long here as what is to happen during it takes)
        await tv.until("CY.inspect().players.filter((p) => p.name).length === 5", 6)
        x, y = await tv.press('#cy-plist li:last-child .cy-pl-x')
        await dan.js(SAY % json.dumps({'t': 'me', 'name': 'Dana'}))
        await tv.until("CY.inspect().players[3].name === 'Dana'", 4)
        await tv.release(x, y)
        check('a player taken out in the waiting room, ✕ held as another one changes their name: out, and the list has the new name', (
            await tv.until("CY.inspect().players.length === 4", 3), await tv.until("document.getElementById('cy-plist').textContent.includes('Dana')", 3)), (True, True))
        await br.close(eva)
        await tv.js("(CY.test.press = 1000, document.getElementById('cy-start').dispatchEvent(new PointerEvent('pointerdown', { bubbles: true })), CY.test.press = 60000, 1)")
        await dan.js(SAY % json.dumps({'t': 'me', 'name': 'Dan'}))
        await tv.until("CY.inspect().players[3].name === 'Dan'", 4)
        check('a press whose end is never told: the screen is drawn all the same, a second later', await tv.until("!document.getElementById('cy-plist').textContent.includes('Dana')", 4), True)
        await early(tv)
        await tv.click_on('#cy-start', at_once=True)
        check('Start, pressed at once: the waiting room is still there', await tv.js("CY.inspect().phase"), 'lobby')
        await early(tv, False)
        said = await ada.js(ALL_ENDS)
        check('of the buttons on a phone that end something none does it at once, and each does a moment later', said, [[], ['start', 'next', 'again', 'host lobby', 'guess', 'judge true', 'judge false']])

        # ── the cards ──
        await tv.click_on('#cy-start')
        await tv.until("CY.inspect().phase === 'reveal' && !!document.getElementById('cy-skip')", 4)
        await early(tv)
        await tv.click_on('#cy-skip', at_once=True)
        check('Go on without them, pressed just as the cards are dealt: they are still to be looked at', await tv.js("CY.inspect().phase"), 'reveal')
        await early(tv, False)
        for p in phones[:3]:
            await p.until("CY.inspect().screen === 'reveal'", 6)
            await hold_card(p, touch[p.name])
        await tv.until("Object.keys(CY.test.tv().m.cur.seen).length === 3", 4)
        await dan.until("CY.inspect().screen === 'reveal'", 6)
        x, y = await tv.press('#cy-skip')
        await hold_card(dan, touch['Dan'])
        await tv.until("CY.inspect().phase === 'draw'", 4)
        await tv.release(x, y)
        s = await tv.state()
        order, cyc, ph_of = s['cur']['order'], s['cur']['cyclist'], by_id(s, phones)
        check('Go on without them, held as the last card is seen: the first one has their turn, and the big screen says so', (
            await tv.js("[CY.inspect().phase, CY.inspect().cur.turn]"), await tv.until(f"document.querySelector('#cy-turn h2').textContent.includes({json.dumps(ph_of[order[0]].name)})", 3)), (['draw', 0], True))

        # ── the turns ──
        await early(tv, False)
        await tv.click_on('#cy-skip')
        await early(tv)
        await tv.until("CY.inspect().cur.turn === 1 && !!document.getElementById('cy-skip')", 4)
        await tv.click_on('#cy-skip', at_once=True)
        check('Skip this turn, pressed twice at once: one turn goes by', await tv.js("CY.inspect().cur.turn"), 1)
        second, third, fourth = (ph_of[i] for i in order[1:])
        await early(third)
        await third.until("CY.inspect().v.turn === 1 && !document.getElementById('cy-ph-reacts').hidden", 4)
        await press(second, '#cy-ph-done', touch)
        await third.until("!document.getElementById('cy-ph-tools').hidden", 4)
        await (third.tap_on if touch[third.name] else third.click_on)('#cy-ph-done', at_once=True)
        await heard(third, 1)
        check("Done, which comes where the faces were, pressed just as one's turn begins: the turn is not over", await tv.js("CY.inspect().cur.turn"), 2)
        await early(third, False)
        for k, p in enumerate((third, fourth)):
            await p.until("!document.getElementById('cy-ph-tools').hidden", 4)
            await p.stroke('#cy-ph-board', [(0.2, 0.3 + 0.3 * k), (0.5, 0.3 + 0.3 * k), (0.8, 0.3 + 0.3 * k)], touch=touch[p.name])
            await tv.until(f"CY.inspect().cur.strokes === {k + 1}", 4)
            await press(p, '#cy-ph-done', touch)
        await tv.until("CY.inspect().phase === 'vote'", 4)

        # ── the votes ──
        votes = 'Object.keys(CY.inspect().cur.votes).length'
        artists = [i for i in order if i != cyc]
        await vote_for(ph_of[artists[0]], cyc, touch)
        await tv.until(f"{votes} === 1", 4)
        x, y = await tv.press(f'#cy-lines-{order[2]}')
        await vote_for(ph_of[artists[1]], cyc, touch)
        await tv.until(f"{votes} === 2", 4)
        await tv.release(x, y)
        check("a player's row on the big screen, held as a vote comes in: their lines stand out, and the vote is counted", (
            await tv.until(f"CY.inspect().view.lit === {json.dumps(order[2])}", 3), await tv.until("document.getElementById('cy-turn').textContent.includes('2 of 4')", 3),
            await tv.until(f"document.getElementById('cy-lines-{order[2]}').getAttribute('aria-pressed') === 'true'", 3)), (True, True, True))
        await early(tv, False)
        x, y = await tv.press('#cy-skip')
        await vote_for(ph_of[cyc], artists[0], touch)
        await tv.until(f"{votes} === 3", 4)
        await tv.release(x, y)
        check('Go on without them, held as one more vote comes in: the votes are counted, without the one that is missing', (await tv.until("CY.inspect().phase === 'guess'", 3), await tv.js(votes)), (True, 3))

        # ── the guess, and the judging of it ──
        guesser, judge = ph_of[cyc], ph_of[artists[0]]
        await guesser.until("!document.getElementById('cy-ph-noidea').hidden && document.getElementById('cy-ph-noidea').getClientRects().length > 0", 4)
        await early(guesser)
        await (guesser.tap_on if touch[guesser.name] else guesser.click_on)('#cy-ph-noidea', at_once=True)
        await heard(guesser, 2)
        check('I have no idea, pressed just as one is to guess: the guess is still to come', await tv.js("CY.inspect().phase"), 'guess')
        await early(judge)
        await guesser.type_into('#cy-ph-guessinput', 'zzz')
        await press(guesser, '#cy-ph-guessgo', touch)
        await judge.until("CY.inspect().screen === 'judge' && !document.getElementById('cy-ph-yes').hidden", 4)
        await (judge.tap_on if touch[judge.name] else judge.click_on)('#cy-ph-yes', at_once=True)
        await heard(judge, 3)
        judges = 'Object.keys(CY.test.tv().m.cur.judges)'
        check('Yes, which comes where the faces were, pressed just as the question comes: nothing is said yet', (await tv.js("CY.inspect().phase"), await tv.js(judges), await judge.reachable('#cy-ph-yes')), ('judge', [], True))
        await early(judge, False)
        for i in artists[:2]:
            await ph_of[i].until("CY.inspect().screen === 'judge'", 4)
            await press(ph_of[i], '#cy-ph-no', touch)
        await tv.until(f"{judges}.length === 2", 4)
        x, y = await tv.press('#cy-skip')
        await press(ph_of[artists[2]], '#cy-ph-no', touch)
        await tv.until("CY.inspect().phase === 'result'", 4)
        await early(tv)
        await tv.release(x, y)
        await tv.until("!!document.getElementById('cy-next')", 3)
        check('Go on without them, held as the last one judges: the result', await tv.js("[CY.inspect().phase, CY.inspect().round]"), ['result', 1])
        await tv.click_on('#cy-next', at_once=True)
        check('... and Next round, which comes there, pressed at once: the result is still there to be seen', await tv.js("[CY.inspect().phase, CY.inspect().round]"), ['result', 1])
        await early(tv, False)
        await tv.click_on('#cy-next')
        check('... a moment later: the next round', await tv.until("CY.inspect().round === 2", 4), True)

        # ── the last round: the last vote, and the end ──
        await tv.js("(CY.test.tv().m.settings.rounds = 2, 1)")   # (a match set to its fewest rounds has three)
        await deal_in(tv, phones, touch)
        s = await tv.state()
        cyc = s['cur']['cyclist']
        artists = [i for i in s['cur']['order'] if i != cyc]
        sheet = False
        for turn in range(4):
            who = ph_of[(await tv.state())['cur']['who']]
            if turn < 3 and who is not ada and not sheet:
                sheet = True
                await host_sheet(ada)
                await early(ada)
                await who.until("!document.getElementById('cy-ph-tools').hidden", 4)
                await press(who, '#cy-ph-done', touch)
                await ada.until(f"CY.inspect().v.turn === {turn + 1}", 4)
                await ada.click_on('#cy-host-skip', at_once=True)
                await heard(ada, 0)
                check("Skip this turn, in the sheet on the first player's phone, pressed just as the next turn begins: it goes on, and the sheet stays", (
                    await tv.js("CY.inspect().cur.turn"), await ada.js("document.getElementById('cy-hostsheet').open")), (turn + 1, True))
                await early(ada, False)
                await ada.click_on('#cy-hostsheet [data-close]')
                continue
            await tv.click_on('#cy-skip')
            await tv.until(f"CY.inspect().phase !== 'draw' || CY.inspect().cur.turn === {turn + 1}", 4)
        await early(tv)
        await tv.until("document.querySelector('#cy-turn h2').textContent === 'Who is out cycling?'", 3)
        await tv.click_on('#cy-skip', at_once=True)
        check('... pressed just as the votes begin: there is still a vote', await tv.js("CY.inspect().phase"), 'vote')
        await early(tv, False)
        for i, to in ((artists[0], cyc), (artists[1], cyc), (cyc, artists[0])):
            await vote_for(ph_of[i], to, touch)
        await tv.until(f"{votes} === 3", 4)
        x, y = await tv.press('#cy-skip')
        await vote_for(ph_of[artists[2]], cyc, touch)
        await tv.until("CY.inspect().phase === 'guess'", 4)
        await early(tv)
        await tv.release(x, y)
        check('Go on without them, held as the last vote comes in: the one who was out cycling has their guess', await tv.js("CY.inspect().phase"), 'guess')
        await tv.until("document.getElementById('cy-turn').textContent.includes('guess')", 3)
        await tv.click_on('#cy-skip', at_once=True)
        check('... pressed just after it: the same', await tv.js("CY.inspect().phase"), 'guess')
        await early(tv, False)
        await tv.click_on('#cy-skip')
        check('... a moment later it goes on: no guess, and the result', await tv.until("CY.inspect().phase === 'result'", 4), True)
        await tv.until("!!document.getElementById('cy-next')", 3)
        await tv.click_on('#cy-next')
        await early(tv)
        await tv.until("!!document.getElementById('cy-again')", 4)
        for name, button in (('Play again', '#cy-again'), ('Change players', '#cy-newplayers')):
            if await tv.js(f"!!document.querySelector('{button}')"):
                await tv.click_on(button, at_once=True)
            check(f'at the end, {name} pressed at once, as by the second of two clicks: the standings stay', (await tv.js("CY.inspect().phase"), await tv.js("document.querySelectorAll('.cy-standings li').length")), ('final', 4))
        await ada.until("!document.getElementById('cy-ph-again').hidden", 4)
        await early(ada)
        await ada.click_on('#cy-ph-again', at_once=True)
        await heard(ada, 4)
        check("... on the first player's phone the same", await tv.js("CY.inspect().phase"), 'final')
        await early(ada, False)
        await ada.click_on('#cy-ph-again')
        check('... a moment later: a new match', await tv.until("CY.inspect().phase === 'reveal' && CY.inspect().round === 1", 4), True)
        for p in [tv] + phones:
            check(f'presses as the game goes on: no errors ({p.name})', p.errors, [])
    finally:
        await br.end()
        relay.stop()


# ── The end of a match ───────────────────────────────────────────────────────

async def play_round(tv, phones, touch, game='CY.inspect()', guess='zzz', lines=True, tell=None):
    """A round from the cards to its result: everyone draws a line, those who know the word vote for the cyclist (or
    whoever tell says), and the cyclist guesses (the word itself for 'right', or what a function makes of it)."""
    await deal_in(tv, phones, touch, game)
    await draw_all(tv, phones, touch, game, skip=() if lines else [p.name for p in phones])
    await tv.until(f"{game}.phase === 'vote'", 4)
    s = await tv.js(game)
    ph_of, cyc = by_id(s, phones), s['cur']['cyclist']
    ids = [p['id'] for p in s['players']]
    for pid, p in ph_of.items():
        to = (tell or (lambda i: cyc if i != cyc else next(j for j in ids if j != cyc)))(pid)
        await vote_for(p, to, touch)
    if not await tv.until(f"{game}.phase === 'guess'", 5):
        raise RuntimeError('no guess after the votes')
    p = ph_of[cyc]
    await p.until("!document.getElementById('cy-ph-guessform').hidden", 4)
    await p.type_into('#cy-ph-guessinput', s['cur']['word'] if guess == 'right' else guess(s['cur']['word']) if callable(guess) else guess)
    await press(p, '#cy-ph-guessgo', touch)
    await tv.until(f"['judge', 'result'].includes({game}.phase)", 4)
    if await tv.js(f"{game}.phase") == 'judge':
        for pid, q in ph_of.items():
            if pid != cyc:
                await q.until("CY.inspect().screen === 'judge'", 4)
                await press(q, '#cy-ph-no', touch)
    return await tv.until(f"{game}.phase === 'result'", 4)


PIC = "document.getElementById('cy-pic').open"
STRONG_PIC = STRONG + "(document.getElementById('cy-pic-board'), (h => h.strokes)(%s), (id) => %s.find((p) => p.id === id).color)"


async def end():
    relay = Relay()
    await relay.start()
    br = Browser()
    await br.start()
    try:
        tv, code, phones, touch = await room_table(br, ['Ada', 'Bo', 'Cecilia', 'Dan'])
        ada, bo, cecilia, dan = phones
        await tv.click_on('#cy-start')
        for rnd in (1, 2, 3):
            await tv.until(f"CY.inspect().phase === 'reveal' && CY.inspect().round === {rnd}", 5)
            await play_round(tv, phones, touch, guess='right' if rnd == 2 else 'zzz')
            if rnd == 1:
                # a picture longer than one message holds
                await tv.js("""(() => { const c = CY.test.tv().m.history[0]; for (let k = 0; k < 40; k++) c.strokes.push({ id: c.ids[k % 4], turn: 0,
                  pts: Array.from({ length: 1200 }, (_, i) => (i % 2 ? 60 + k * 20 : Math.abs((i * 9) % 1800 - 900) + 50)) }); return 1; })()""")
            await tv.click_on('#cy-next')
        check('after the last round: the end of the match', await tv.until("CY.inspect().phase === 'final'", 5), True)
        # what stood out
        want = await tv.js("CY_GAME.awards(CY.test.tv().m).map(a => [CY.t('award_' + a.key), a.ids.map(id => CY.inspect().players.find(p => p.id === id).name), CY.t('awardWhy_' + a.key + (a.n === 1 ? '1' : ''), { n: a.n })])")
        shown = "[...document.querySelectorAll('%s .cy-award')].map(li => [li.querySelector('b').textContent, [...li.querySelectorAll('.cy-award-who > span')].map(e => e.textContent), li.querySelector('.cy-award-why').textContent])"
        check('what stood out in the match, as the rules have it, on the big screen', (await tv.js(shown % '#cy-turn'), len(want) >= 2), (want, True))
        check('... and on every phone', [await p.until(f"JSON.stringify({shown % '#cy-ph-awards'}) === {json.dumps(json.dumps(want, ensure_ascii=False, separators=(',', ':')))}", 4) for p in phones], [True] * 4)
        check('... no sentence of it with a blank left in it', [t for a in want for t in (a[0], a[2]) if '{' in t], [])
        await tv.shot('x1-final')
        # the pictures, on the big screen
        n = await tv.js("CY.test.tv().m.history.map(h => h.strokes.length)")
        words = await tv.js("CY.test.tv().m.history.map(h => h.word)")
        check('the three pictures, each with its word and who was out cycling', (await tv.js("[...document.querySelectorAll('#cy-over .cy-gallery figcaption b')].map(e => e.textContent)"), all(t.startswith('out cycling: ') for t in await tv.js("[...document.querySelectorAll('#cy-over .cy-gallery figcaption span')].map(e => e.textContent)"))), (words, True))
        await tv.click_on('#cy-over .cy-gallery figure:nth-of-type(2) .cy-picbtn')
        h = await tv.js("(h => ({ cat: h.cat, cyc: CY.inspect().players.find(p => p.id === h.cyclist).name, caught: h.caught, ids: h.ids }))(CY.test.tv().m.history[1])")
        check('a picture pressed: large, with its round, its word, its category and how it went', (await tv.until(PIC, 3), await tv.js(TEXT + "('cy-pic-title')"), await tv.js(TEXT + "('cy-pic-cap')")),
              (True, f'Round 2: {words[1]}', f"Category: {h['cat']} · {h['cyc']} was out cycling and got {'caught' if h['caught'] else 'away'}"))
        big = await tv.js("(r => [r.width, r.bottom <= innerHeight + 0.5, r.right <= innerWidth + 0.5])(document.getElementById('cy-pic-board').getBoundingClientRect())")
        check('... as large as the window has room for', (big[0] > 560, big[1:]), (True, [True, True]))
        await tv.shot('x2-picture')
        his = "CY.test.tv().m.history[1]"
        who = await tv.js("[...document.querySelectorAll('#cy-pic-names .cy-lines')].map(b => b.dataset.pid)")
        check('... the players who drew in it, to press for their lines', (sorted(who) == sorted(h['ids']), strengths(await tv.js(STRONG_PIC % (his, 'CY.inspect().players')), who)), (True, True))
        await tv.click_on(f'#cy-pic-names [id="cy-lines-{who[2]}"]')
        check('... one pressed: theirs stand out', (strengths(await tv.js(STRONG_PIC % (his, 'CY.inspect().players')), who[2:3]), await tv.js("document.querySelectorAll('#cy-pic-names [aria-pressed=true]').length")), (True, 1))
        await tv.js(TAGS % json.dumps('cy-pic-who'))
        await tv.click_on('#cy-pic-again')
        check('... drawn once more there too, with whose line it is', (await tv.until("document.getElementById('cy-pic-again').textContent === 'Show all of it'", 2), await tv.until("document.getElementById('cy-pic-again').textContent === 'Show how it was drawn'", 14), len(await tv.js('__tags'))), (True, True, 4))
        # from one to the next, by button and by key
        await tv.click_on('#cy-pic-next')
        check('the next picture', (await tv.js(TEXT + "('cy-pic-title')"), await tv.js("[document.getElementById('cy-pic-prev').disabled, document.getElementById('cy-pic-next').disabled]")), (f'Round 3: {words[2]}', [False, True]))
        await tv.key('ArrowRight')
        check('... after the last there is none', (await tv.js(TEXT + "('cy-pic-title')"), await tv.js("document.activeElement.id")), (f'Round 3: {words[2]}', 'cy-pic-prev'))
        await tv.key('ArrowLeft')
        await tv.key('ArrowLeft')
        check('... and back to the first with the arrow keys', (await tv.js(TEXT + "('cy-pic-title')"), await tv.js("[document.getElementById('cy-pic-prev').disabled, document.getElementById('cy-pic-next').disabled]")), (f'Round 1: {words[0]}', [True, False]))
        # saved, one of them
        folder = tempfile.mkdtemp(prefix='cy-dl-')
        await br.b.call('Browser.setDownloadBehavior', {'behavior': 'allow', 'downloadPath': folder, 'browserContextId': tv.ctx})

        async def saved(name):
            path = os.path.join(folder, name)
            for _ in range(80):
                if os.path.exists(path):
                    with open(path, 'rb') as f:
                        b = f.read(24)
                    if len(b) == 24:
                        return b[:8] == b'\x89PNG\r\n\x1a\n', int.from_bytes(b[16:20], 'big'), int.from_bytes(b[20:24], 'big')
                await asyncio.sleep(0.1)
            return None
        await tv.click_on('#cy-pic-save')
        check('Save, under a picture: a file with that one', await saved('ute-och-cyklar-1.png'), (True, 460, 578))
        await tv.key('Escape')
        check('Escape puts it away', await tv.until(f"!{PIC}", 3), True)
        await tv.click_on('#cy-savepics')
        check('Save the pictures: a file with them all', await saved('ute-och-cyklar.png'), (True, 1340, 578))

        # on a phone
        check('every phone has the pictures, line for line, one that is longer than a message holds too', ([await p.until("CY.inspect().gallery === 3 && document.querySelectorAll('#cy-ph-gallery canvas').length === 3", 8) for p in phones], [await p.js("CY.test.ph().gallery.map(g => g.strokes.length)") for p in phones]),
              ([True] * 4, [n] * 4))
        check('... point for point', await bo.js("CY.test.ph().gallery.map(g => g.strokes.reduce((a, s) => s.pts.reduce((b, v) => (b * 31 + v) % 1000003, a), 7))"), await tv.js("CY.test.tv().m.history.map(g => g.strokes.reduce((a, s) => s.pts.reduce((b, v) => (b * 31 + v) % 1000003, a), 7))"))
        await fits(bo, 'final', ['#cy-ph-standings li:last-child', '#cy-ph-awards .cy-award:last-child', '#cy-ph-gallery figure:last-child .cy-picbtn', '#cy-ph-savepics', '#cy-ph-reacts button:first-child'], 'final (on a phone)')
        await bo.device(390, 664, touch=True)
        await bo.tap_on('#cy-ph-gallery figure:nth-of-type(2) .cy-picbtn')
        check('a picture pressed on a phone: large there too, with all there is to press within reach', (await bo.until(PIC, 3), await bo.js(TEXT + "('cy-pic-title')"),
              [await bo.reachable(q) for q in ('#cy-pic-board', '#cy-pic-names .cy-chip:last-child', '#cy-pic-prev', '#cy-pic-again', '#cy-pic-save', '#cy-pic-next', '#cy-pic [data-close]')], await bo.js("document.getElementById('cy-pic-board').getBoundingClientRect().width > 300")),
              (True, f'Round 2: {words[1]}', [True] * 7, True))
        await bo.shot('x3-phone-picture')
        await bo.js('__shareTo()')
        await bo.tap_on('#cy-pic-save')
        check('Save on a phone hands the picture to its own sheet for sending and keeping', (await bo.until('__sent.length === 1', 4), (await bo.js('__sent[0].files'))[0][:2]), (True, ['ute-och-cyklar-2.png', 'image/png']))
        await cecilia.js('__shareTo()')
        await cecilia.click_on('#cy-ph-savepics')
        check('... and Save the pictures all of them, on the phone of anyone', (await cecilia.until('__sent.length === 1', 4), (await cecilia.js('__sent[0].files'))[0][:2]), (True, ['ute-och-cyklar.png', 'image/png']))
        # a phone that opens the page anew at the end
        await tv.js("(e => { e.focus(); window.__savepics = e; return 1; })(document.getElementById('cy-savepics'))")
        await br.close(dan)
        dan2 = await join_room(br, code, 'Dan', again_of=dan, ready=False, touch=True)
        check('a phone whose page is opened anew at the end has them again', await dan2.until("CY.inspect().screen === 'final' && document.querySelectorAll('#cy-ph-gallery canvas').length === 3", 8), True)
        phones[3] = dan2
        check('... and the end on the big screen stands as it was, the keyboard at the button where it was', await tv.js("[__savepics.isConnected, document.activeElement === __savepics]"), [True, True])

        # and on: from the first player's phone
        check('Play again and Change players are on the first player\'s phone alone', [await p.js("[document.getElementById('cy-ph-again').hidden, document.getElementById('cy-ph-newplayers').hidden]") for p in phones], [[False, False]] + [[True, True]] * 3)
        await tv.click_on('#cy-over .cy-gallery figure:nth-of-type(1) .cy-picbtn')
        await tv.until(PIC, 3)
        await ada.click_on('#cy-ph-again')
        check('Play again: the next match begins, and a picture that was open on a phone or on the big screen is put away', (await tv.until("CY.inspect().phase === 'reveal' && CY.inspect().round === 1 && CY.inspect().gallery === 0", 5), await bo.until(f"CY.inspect().screen === 'reveal' && !{PIC}", 5), await tv.until(f"!{PIC}", 3)), (True, True, True))
        check('... with none of the last match\'s pictures left on the phones', [await p.js("[CY.test.ph().gallery.length, CY.inspect().gallery]") for p in phones], [[0, 0]] * 4)
        for rnd in (1, 2, 3):
            await tv.until(f"CY.inspect().phase === 'reveal' && CY.inspect().round === {rnd}", 5)
            while await tv.js("CY.inspect().phase") != 'result':
                here = "CY.inspect().phase + ':' + CY.inspect().cur.turn + ':' + CY.inspect().cur.ballot"
                was = await tv.js(here)
                await tv.click_on('#cy-skip')
                await tv.until(f"{here} !== {json.dumps(was)}", 4)
            await tv.click_on('#cy-next')
        await tv.until("CY.inspect().phase === 'final'", 5)
        check('a match in which nothing was drawn or guessed: no picture with anything in it, nothing odd in what stood out, and no errors', (await ada.until("CY.inspect().screen === 'final' && CY.inspect().gallery === 3", 6), [t for t in await tv.js("[...document.querySelectorAll('.cy-award')].map(e => e.textContent)") if 'NaN' in t or 'undefined' in t], tv.errors), (True, [], []))
        await ada.click_on('#cy-ph-newplayers')
        check('Change players, from that phone: the waiting room', (await tv.until("CY.inspect().phase === 'lobby'", 4), await everyone_sees(phones, "CY.inspect().screen === 'wait'", 5)), (True, True))
        for p in [tv] + phones:
            check(f'the end: no errors ({p.name})', p.errors, [])
    finally:
        await br.end()
        relay.stop()


# ── Keys, sounds, and what the players show each other ───────────────────────

# Before the page's scripts: every sound it asks for from now on, with whether the browser let it be heard, in __heard
# (the test browser is muted), and how often the screen was asked to stay on.
LISTEN = """
window.__awake = 0;
if (navigator.wakeLock) {
  navigator.wakeLock.request = async (what) => { window.__awake++; return { release: async () => { window.__awake--; }, addEventListener() {} }; };
}
"""
# (and of each tick how many seconds the turn had left)
HEAR = """(() => { const play = CY_SOUND.play; window.__heard = []; window.__left = [];
  CY_SOUND.play = (name) => { const r = play(name); __heard.push([name, r]);
    if (name === 'tick') __left.push(Math.ceil((CY.test.tv().m.cur.deadline - Date.now()) / 1000)); return r; }; return 1; })()"""
HEARD = "__heard.splice(0)"
# A way out for sound that leads nowhere: one that only reckons (an OfflineAudioContext), and says that it is heard. What
# is asked for begins at __at, in seconds, and __nowhere has it.
NOWHERE = """(() => {
  window.__at = 0;
  for (const name of ['AudioContext', 'webkitAudioContext']) {
    window[name] = function () {
      const c = new OfflineAudioContext(1, 44100 * 40, 44100);
      Object.defineProperty(c, 'state', { get: () => 'running' });
      Object.defineProperty(c, 'currentTime', { get: () => window.__at });
      return (window.__nowhere = c);
    };
  }
  return 1;
})()"""
# Each of the game's sounds, reckoned there: its name, how loud it is at the most (1 is all there is), and when the last of it is heard.
SOUNDS = """(async () => {
  CY_SOUND.wake();
  CY_SOUND.names.forEach((n, k) => { window.__at = 4 * (k + 1); CY_SOUND.play(n); });
  const d = (await window.__nowhere.startRendering()).getChannelData(0);
  return CY_SOUND.names.map((n, k) => {
    let top = 0, last = 0;
    for (let i = 0; i < 4 * 44100; i++) {
      const a = Math.abs(d[4 * (k + 1) * 44100 + i]);
      if (a > top) top = a;
      if (a > 0.002) last = i / 44100;
    }
    return [n, top, last];
  });
})()"""


def as_sounds(got):
    """Whether the seven sounds are as they should be: heard, none loud, each over in two seconds."""
    odd = [(n, round(top, 3), round(last, 2)) for n, top, last in got if not (0.03 < top < 0.5 and 0.03 < last < 2)]
    return (len(got) == 7 and not odd) or (len(got), odd)


REACT_IN = """((pid) => { const e = document.querySelector('.cy-sc[data-pid="' + pid + '"] .cy-react'); return e ? [e.textContent, e.getAttribute('aria-label')] : null; })(%s)"""
FACES = SHOWN + "('cy-ph-reacts')"
# From now on all that an element says, one text after the other: some of it is there for a moment only.
# With an element's id after it, its own or another's: whether the words of that one began elsewhere meanwhile.
SAYS = """((id, by) => { const e = document.getElementById(id), b = document.getElementById(by), list = [];
  const place = () => { const r = document.createRange(); r.selectNodeContents(b); const at = r.getBoundingClientRect(); return [at.left, at.top].map(Math.round).join(); }, was = b && place();
  (window.__says = window.__says || {})[id] = list;
  new MutationObserver(() => list.push(e.textContent + (b && place() !== was ? ', and ' + by + ' moved' : ''))).observe(e, { childList: true, characterData: true, subtree: true }); return 1; })('%s', '%s')"""


# The big screen's bar: the buttons shown, those that stick out of the window, and whether the round and category are cut.
BAR = """(() => { const st = document.getElementById('cy-status'), all = [...document.querySelectorAll('.cy-bar button, .cy-bar a')].filter((e) => e.getClientRects().length);
  return { buttons: all.filter((e) => e.matches('button')).length, cut: st.scrollWidth > st.clientWidth || st.scrollHeight > st.clientHeight + 1,
    out: all.filter((e) => { const r = e.getBoundingClientRect(); return r.right > innerWidth || r.left < 0; }).map((e) => e.id || e.className) }; })()"""


async def keys():
    relay = Relay()
    await relay.start()
    br = Browser()
    await br.start()
    try:
        quiet = await big_screen(br, pre=NOWHERE + ';\n')
        check('the sounds, reckoned and not played: seven, each heard and none loud, and over in two seconds', as_sounds(await quiet.js(SOUNDS)), True)
        # (the one field with no window around it is where a phone's link goes)
        await quiet.js("(document.getElementById('cy-nocam').open = true, document.getElementById('cy-paste').focus(), 1)")
        for k in ('m', '?', 'r', ' ', 'f'):
            await quiet.key(k)
        check('keys typed into the field for a phone\'s link are letters of it, and nothing else', (await quiet.js("document.getElementById('cy-paste').value"), await quiet.js("[CY_SOUND.on, document.getElementById('cy-help').open, !!document.fullscreenElement]")), ('m?r f', [True, False, False]))
        await br.close(quiet)
        tv = await big_screen(br, relay=RELAY, settings=dict(SETTINGS, timer=60), pre=LISTEN)
        code = await tv.js("CY.inspect().room")
        await tv.js(HEAR)
        check('nothing is heard, and the screen is not kept on, before anyone is in', (await tv.js('__heard'), await tv.js('__awake')), ([], 0))
        await tv.key('Enter')
        check('Enter with no one in: nothing', await tv.js("CY.inspect().phase"), 'lobby')
        phones, touch = [], {'Ada': False, 'Bo': True, 'Cecilia': False}
        for n in touch:
            phones.append(await join_room(br, code, n, touch=touch[n]))
        await tv.until("CY.inspect().players.filter(p => p.name).length === 3", 5)
        check('with players in, the big screen is kept on', await tv.until('__awake === 1', 4), True)
        # keys that are typed into something are that
        await tv.click_on('#cy-setbtn2')
        await tv.until("document.getElementById('cy-settings').open", 3)
        await tv.js("(document.getElementById('cy-set-own').focus(), 1)")
        for k in ('m', '?', 'r', ' ', 'f'):
            await tv.key(k)
        check('keys typed into a list of words are letters of it, and nothing else', (await tv.js("document.getElementById('cy-set-own').value"), await tv.js("[CY_SOUND.on, document.getElementById('cy-help').open, !!document.fullscreenElement, CY.inspect().phase]")), ('m?r f', [True, False, False, 'lobby']))
        await tv.js("(document.getElementById('cy-set-own').value = '', 1)")
        await tv.click_on('#cy-settings .cy-dialog-foot button')
        await tv.until("!document.getElementById('cy-settings').open", 3)
        await tv.js("(document.activeElement.blur(), 1)")
        # the help
        await tv.key('?')
        check('?: How to play', await tv.until("document.getElementById('cy-help').open", 3), True)
        heads = await tv.js("[...document.querySelectorAll('#cy-help-body h3')].map(h => h.textContent)")
        check('... with a part on the keys and the sounds', 'Keys and sounds' in heads, True)
        await tv.key('m')
        await tv.key('Enter', down=False)
        check('... no other key does anything while it is open', await tv.js("[CY_SOUND.on, CY.inspect().phase]"), [True, 'lobby'])
        await tv.key('Escape')
        await tv.until("!document.getElementById('cy-help').open", 3)
        # the sound
        await tv.js("(document.activeElement.blur(), 1)")
        await tv.key('m')
        check('M: the sound off, at its button too, and kept for the next visit', await tv.js("[CY_SOUND.on, document.getElementById('cy-soundbtn').getAttribute('aria-pressed'), JSON.parse(localStorage.getItem('cyklar.v1')).sound]"), [False, 'false', False])
        await tv.js(HEARD)
        await tv.key('m')
        check('... M again: on, and heard at once', (await tv.js("[CY_SOUND.on, document.getElementById('cy-soundbtn').getAttribute('aria-pressed'), JSON.parse(localStorage.getItem('cyklar.v1')).sound]"), await tv.js(HEARD)), ([True, 'true', True], [['turn', True]]))
        # with a key held down that belongs to the browser: left to it
        check('Command or Ctrl with a letter is left to the browser', await tv.js("""['r', 'f', 'm', 'Enter'].map((key) => ['metaKey', 'ctrlKey', 'altKey'].map((mod) => {
          const e = new KeyboardEvent('keydown', { key, [mod]: true, bubbles: true, cancelable: true }); document.body.dispatchEvent(e); return e.defaultPrevented; })).flat().some(Boolean)"""), False)
        check('... and does nothing', await tv.js("[CY_SOUND.on, CY.inspect().phase, !!document.fullscreenElement]"), [True, 'lobby', False])
        # a button that has the keyboard is pressed by it, and no other
        await tv.js("(document.getElementById('cy-helpbtn').focus(), 1)")
        await tv.key('Enter')
        check('Enter at a button presses that button alone', (await tv.until("document.getElementById('cy-help').open", 3), await tv.js("CY.inspect().phase")), (True, 'lobby'))
        await tv.key('Escape')
        await tv.until("!document.getElementById('cy-help').open", 3)
        await tv.js("(document.activeElement.blur(), 1)")
        await tv.js(HEARD)
        await tv.key('Enter')
        check('Enter in the waiting room: Start', await tv.until("CY.inspect().phase === 'reveal'", 4), True)
        check('... a bicycle bell', await tv.js(HEARD), [['bell', True]])
        await tv.key('Enter')
        check('... Enter while the cards are looked at: nothing, no one is passed over by it', await tv.js("CY.inspect().phase"), 'reveal')
        await deal_in(tv, phones, touch)
        check('the first turn is heard', await tv.until("__heard.some((h) => h[0] === 'turn')", 3), True)
        # the bar in windows of every width, with the longest category there is; and a tablet held upright
        drawn = "new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => r(true))))"
        for lang in ('sv', 'en'):
            line = await tv.js("(() => { const c = CY_WORDS.CATS.map((x) => x[%s]).sort((a, b) => b.length - a.length)[0], e = document.getElementById('cy-status'); e.textContent = e.textContent.replace(/[^:]*$/, ' ' + c).replace('1', '10').replace('3', '10'); return e.textContent; })()" % json.dumps(lang))
            bad = {}
            for w in (320, 360, 390, 430, 480, 560, 600, 744, 768, 860, 861, 900, 980, 1024, 1280):
                await tv.device(w, 900, dpr=1)
                await tv.until(drawn, 3)
                r = await tv.js(BAR)
                if r['out'] or r['cut'] or r['buttons'] != 6:
                    bad[w] = r
            check(f'the bar at every width from 320 to 1280: six buttons in the window, and the round and its category in full ("{line}")', bad, {})
        for w, h in ((744, 1059), (768, 1024), (768, 954), (800, 1000), (810, 1006), (820, 1106), (834, 1120)):
            await tv.device(w, h, dpr=1)
            await tv.until(drawn, 3)
            see = await tv.js("['#cy-turn h2', '#cy-turn .cy-ink', '#cy-clock'].map((s) => document.querySelector(s).getBoundingClientRect().bottom <= innerHeight)")
            check(f'a tablet held upright, {w} x {h}: who draws, the ink and the clock are in sight under the picture', see, [True] * 3)
        await tv.device(1440, 900, dpr=1)
        await tv.key(' ')
        check('the space bar while someone draws stops the clock', await tv.until("CY.inspect().paused", 3), True)
        await tv.key(' ')
        check('... and starts it', await tv.until("!CY.inspect().paused", 3), True)
        await tv.js("(window.__presses = 0, document.getElementById('cy-pausebtn').addEventListener('click', () => { window.__presses++; }), 1)")
        await tv.key(' ', up=False)
        for _ in range(4):
            await tv.call('Input.dispatchKeyEvent', {'type': 'keyDown', 'key': ' ', 'windowsVirtualKeyCode': 32, 'text': ' ', 'autoRepeat': True})
        await tv.key(' ', down=False)
        check('... held down: once, however long', (await tv.js('__presses'), await tv.js("CY.inspect().paused")), (1, True))
        await tv.key(' ')
        await tv.until("!CY.inspect().paused", 3)
        await tv.key('Enter')
        check('... Enter does not', await tv.js("CY.inspect().paused"), False)
        # the last seconds of a turn
        await tv.js(HEARD)
        await tv.js("(__left.length = 0, CY.test.tv().m.cur.deadline = Date.now() + 8000, 1)")
        await tv.until("CY.inspect().cur.turn === 1", 12)
        heard, left = await tv.js(HEARD), await tv.js('__left')
        check('the last seconds are heard, and then the next one\'s turn', (heard[:-1], heard[-1:]), ([['tick', True]] * len(left), [['turn', True]]))
        # (a page that is held up for a second passes it over)
        check('... from the fifth on, one by one, and none before', left[:1] in ([5], [4]) and len(left) >= 3 and left == sorted(set(left), reverse=True) or left, True)
        await draw_rest(tv, phones, touch)
        await tv.until("CY.inspect().phase === 'vote'", 4)
        check('the votes are heard', await tv.until("__heard.some((h) => h[0] === 'vote')", 3), True)
        await tv.js("(CY.test.tv().view.reset(), document.activeElement.blur(), 1)")
        await tv.key('r')
        check('R at the votes: the picture drawn once more', await tv.until("CY.inspect().view.running", 2), True)
        await tv.key('r')
        check('... and R again: all of it', await tv.until("!CY.inspect().view.running", 2), True)
        await tv.click_on('#cy-skip')
        await tv.until("CY.inspect().phase === 'guess'", 4)
        await tv.js(HEARD)
        await tv.click_on('#cy-skip')
        await tv.until("CY.inspect().phase === 'result'", 4)
        check('how it went is heard: caught or away', await tv.js(HEARD), [['away', True]])
        await tv.js("(document.activeElement.blur(), 1)")
        await tv.key(' ')
        check('the space bar at the result: the next round', await tv.until("CY.inspect().phase === 'reveal' && CY.inspect().round === 2", 4), True)
        await tv.key('f')
        check('F: full screen', await tv.until("!!document.fullscreenElement", 4), True)
        await tv.key('f')
        check('... and back', await tv.until("!document.fullscreenElement", 4), True)
        # the sound turned off stays off, whatever the page is there the next time
        await tv.click_on('#cy-soundbtn')
        check('the button with the loudspeaker: off', await tv.js("[CY_SOUND.on, document.getElementById('cy-soundbtn').getAttribute('aria-pressed')]"), [False, 'false'])
        await tv.js(HEARD)
        await tv.click_on('#cy-skip')
        await tv.until("CY.inspect().phase === 'draw'", 4)
        check('... and nothing is heard', [h for h in await tv.js(HEARD) if h[1]], [])
        for p in [tv] + phones:
            check(f'the keys: no errors ({p.name})', p.errors, [])
        await tv.js("(CY.test.tv().left = true, localStorage.removeItem('cyklar.game.v1'), 1)")
        small = await screen_again(br, tv, w=390, h=664, name='small')
        await small.until("CY.inspect().screen === 'start'", 5)
        await small.click_on('#cy-ph-pocket')
        await small.until("CY.inspect().role === 'pocket'", 5)
        await named(small, 'Ada')
        await small.click_on('#cy-ph-setbtn')
        await small.until("document.getElementById('cy-settings').open", 3)
        await small.click_on('#cy-settings .cy-dialog-foot [data-close]')
        await small.until("!document.getElementById('cy-settings').open", 3)
        check('... the choice is kept, also when that browser has run a game as a phone meanwhile', await small.js("JSON.parse(localStorage.getItem('cyklar.v1')).sound"), False)
    finally:
        await br.end()
        relay.stop()


async def draw_rest(tv, phones, touch):
    """The turns that are left, each with a short line."""
    ph_of = by_id(await tv.state(), phones)
    while await tv.js("CY.inspect().phase") == 'draw':
        c = (await tv.state())['cur']
        p = ph_of[c['who']]
        await p.until("!document.getElementById('cy-ph-tools').hidden", 4)
        await p.stroke('#cy-ph-board', [(0.2, 0.1 + 0.1 * c['turn']), (0.6, 0.1 + 0.1 * c['turn'])], touch=touch[p.name])
        await press(p, '#cy-ph-done', touch)
        await tv.until(f"CY.inspect().phase !== 'draw' || CY.inspect().cur.turn > {c['turn']}", 4)


async def extras():
    relay = Relay()
    await relay.start()
    br = Browser()
    await br.start()
    try:
        # ── the waiting room ──
        tv = await big_screen(br, relay=RELAY, settings=SETTINGS, pre="window.__clip = []; window.__clipOk = true; navigator.clipboard.writeText = async (t) => { if (!window.__clipOk) throw new Error('no'); window.__clip.push(t); };")
        code = await tv.js("CY.inspect().room")
        room_link = f'https://kvotab.se/cyklar.html#r={code}'
        how = """(() => { const e = document.getElementById('cy-how'), l = document.getElementById('cy-lobby'); return [e.hidden ? 0 : [...e.children].filter(li => li.getClientRects().length && li.querySelector('svg').getBoundingClientRect().width > 60 && li.querySelector('span').textContent).length,
          l.scrollHeight <= l.clientHeight + 1]; })()"""
        check('what the game is, in three small drawings, where the window has room for them', await tv.until(f"JSON.stringify({how}) === '[3,true]'", 3), True)
        for w, h, want in ((1920, 1080, 3), (1280, 720, 0), (1024, 600, 0), (820, 1180, 0)):
            await tv.device(w, h, dpr=1)
            await tv.until("new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => r(true))))", 3)
            await tv.until(f"{how}[0] === {want}", 1.5)
            got = await tv.js(how)
            check(f'... at {w} x {h}: {"there" if want else "not in the way"}', (got[0] in ((3,) if want else (0, 3)), got[0] == 0 or got[1]), (True, True))
        await tv.device(1440, 900, dpr=1)
        # the link to the room
        await tv.js(SAYS % ('cy-copyroom', 'cy-copyroom'))
        await tv.click_on('#cy-copyroom')
        check('Copy the link: the room\'s, on the clipboard, and the button says so for a moment', (await tv.until("__clip.length === 1", 3), await tv.js('__clip[0]'), await tv.until("__says['cy-copyroom'].length === 2", 5), await tv.js("__says['cy-copyroom'].splice(0)")),
              (True, room_link, True, ['Copied', 'Copy the link']))
        await tv.js("(window.__clipOk = false, 1)")
        await tv.click_on('#cy-copyroom')
        check('... a browser that will not copy shows it, marked, to be copied by hand', (await tv.until("!document.getElementById('cy-roomlink').hidden", 3), await tv.js("[document.getElementById('cy-roomlink').value, document.activeElement.id, getSelection().toString() || document.getElementById('cy-roomlink').value.slice(document.getElementById('cy-roomlink').selectionStart, document.getElementById('cy-roomlink').selectionEnd)]"), await tv.js("__says['cy-copyroom'][0]")),
              (True, [room_link, 'cy-roomlink', room_link], 'Copy here:'))
        check('... and all of it can be seen', await tv.js("(f => f.scrollWidth <= f.clientWidth)(document.getElementById('cy-roomlink'))"), True)
        # all of the categories, or none
        await tv.click_on('#cy-setbtn2')
        await tv.until("document.getElementById('cy-settings').open", 3)
        ticked = "document.querySelectorAll('#cy-set-cats input:checked').length"
        check('Settings: seventeen categories, all of them chosen to begin with', await tv.js(f"[document.querySelectorAll('#cy-set-cats input').length, {ticked}]"), [17, 17])
        await tv.click_on('#cy-cats-none')
        check('... None takes them all out', await tv.js(ticked), 0)
        await tv.click_on('#cy-set-cats label:nth-of-type(16)')
        await tv.click_on('#cy-settings .cy-dialog-foot button')
        await tv.until("!document.getElementById('cy-settings').open", 3)
        cat = await tv.js("CY_WORDS.CATS[15]")
        check('... so that one alone is two presses', await tv.js("JSON.parse(localStorage.getItem('cyklar.v1')).settings.cats"), [cat['id']])
        await tv.click_on('#cy-setbtn2')
        await tv.until("document.getElementById('cy-settings').open", 3)
        await tv.click_on('#cy-cats-all')
        check('... All puts them back', await tv.js(ticked), 17)
        await tv.click_on('#cy-cats-none')
        await tv.click_on('#cy-set-cats label:nth-of-type(16)')
        await tv.click_on('#cy-settings .cy-dialog-foot button')
        await tv.until("!document.getElementById('cy-settings').open", 3)

        phones, touch = [], {'Ada': False, 'Bo': True, 'Cecilia': False, 'Dan': True}
        for n in touch:
            phones.append(await join_room(br, code, n, touch=touch[n]))
        await tv.until("CY.inspect().players.filter(p => p.name).length === 4", 5)
        # a phone hands the link on as well
        ada, bo, cecilia, dan = phones
        await ada.js("(window.__clip = [], navigator.clipboard.writeText = async (t) => { __clip.push(t); }, __shareTo())")
        await door_open(ada)
        await ada.js(SAYS % ('cy-door-copy', 'cy-door-send'))
        await ada.click_on('#cy-door-copy')
        check('Let a player in, on a phone: the link to copy', (await ada.until("__clip.length === 1", 3), await ada.js('__clip[0]'), await ada.until("!!__says['cy-door-copy'].length", 3), await ada.js("__says['cy-door-copy'][0]")), (True, room_link, True, 'Copied'))
        await ada.click_on('#cy-door-send')
        check('... or, pressed right after, to hand to another app, with what it is', (await ada.until("__sent.length === 1", 3), await ada.js("__sent.map((s) => [s.url, s.text])")), (True, [[room_link, 'Come and play Ute och cyklar: open the link on your phone.']]))
        check('... nothing having moved beside the button that said so', (await ada.until("__says['cy-door-copy'].length === 2", 5), await ada.js("__says['cy-door-copy']")), (True, ['Copied', 'Copy the link']))
        await door_close(ada)

        # ── a round: what the players show each other ──
        await tv.click_on('#cy-start')
        await tv.until("CY.inspect().phase === 'reveal'", 4)
        check('the word is of the one category chosen', await tv.js("CY.inspect().cur.cat"), cat['en'])
        check('no faces to press while the cards are looked at', [await p.js(FACES) for p in phones], [False] * 4)
        await deal_in(tv, phones, touch)
        s = await tv.state()
        ph_of = by_id(s, phones)
        order, cyc = s['cur']['order'], s['cur']['cyclist']
        first = ph_of[order[0]]
        await everyone_sees(phones, "CY.inspect().screen === 'board'")
        check('while someone draws the others have a row of faces to press, whoever draws has not', [await p.js(FACES) for p in phones], [p is not first for p in phones])
        waits = next(p for p in phones if p is not first and not touch[p.name])
        wid = await waits.js("CY.inspect().pid")
        check('... each with a name for one who does not see it', await waits.js("[...document.querySelectorAll('.cy-ph-reactbtn')].map(b => b.getAttribute('aria-label'))"), ['Applause', 'Laughter', 'Surprise', 'Hmm', 'A heart'])
        await tv.js(LASTS % (REACT_IN % json.dumps(wid)))
        await waits.click_on('.cy-ph-reactbtn:nth-of-type(2)')
        check('one pressed: the big screen shows it by that player\'s name', (await tv.until(REACT_IN % json.dumps(wid), 3), await tv.js(REACT_IN % json.dumps(wid))), (True, ['😂', 'Laughter']))
        await tv.shot('y1-react')
        # the list drawn anew meanwhile keeps it
        await press(first, '#cy-ph-done', touch)
        await tv.until("CY.inspect().cur.turn === 1", 4)
        gone = await tv.until("__lasted !== null", 5)
        took = await tv.js('__lasted')
        check('... for a moment, also when the list is drawn anew meanwhile: then it is gone', (gone, took is not None and 2.4 < took < 6 or took), (True, True))
        # (each of these alone, before the thirty: one that was taken would be the one that is shown)
        await waits.js("(() => { const say = (k) => CY.test.ph().link.send({ t: 'react', k }); ['constructor', 'length', '0', 77, -1, 1.5, null].forEach(say); for (let k = 0; k < 30; k++) say(k % 5); return 1; })()")
        await tv.until("CY.inspect().reacts.length === 1", 3)
        check('some that are no faces, and thirty that are, at once: the first of the thirty, and no errors', (await tv.js("CY.inspect().reacts.map(r => r[1])"), tv.errors), ([0], []))
        await draw_rest(tv, phones, touch)
        await tv.until("CY.inspect().phase === 'vote'", 4)

        # ── a vote changed ──
        await everyone_sees(phones, "CY.inspect().screen === 'vote'")
        ids = [p['id'] for p in s['players']]
        me = next(i for i in ids if i != cyc)
        voter = ph_of[me]
        a, b = [i for i in ids if i != me][:2]
        name = {p['id']: p['name'] for p in s['players']}
        check('with a vote to give there are no faces to press', [await p.js(FACES) for p in phones], [False] * 4)
        await vote_for(voter, a, touch)
        check('a vote given: it is told whom for, how many have voted, and that it can be changed', (await voter.until(TEXT + "('cy-ph-votenote').includes('1 of 4')", 4), await voter.js(TEXT + "('cy-ph-votenote')"), await voter.js(FACES)),
              (True, f'You voted for {name[a]}. Waiting for the others. Voted: 1 of 4. Change my vote', True))
        await press(voter, '#cy-ph-revote', touch)
        check('Change my vote: the names again, with the one chosen, whose lines stand out', (await voter.until("document.querySelectorAll('.cy-votebtn').length === 3", 3), await voter.js("[...document.querySelectorAll('.cy-votebtn[aria-pressed=true]')].map(e => e.id)"), await voter.js("CY.inspect().view.lit"), await voter.js(FACES)), (True, [f'cy-vote-{a}'], a, False))
        check('... until another is given, the first vote stands', await tv.js(f"CY.inspect().cur.votes[{json.dumps(me)}]"), a)
        await press(voter, f'[id="cy-vote-{b}"]', touch)
        early = next(i for i in ids if i != me)
        await vote_for(ph_of[early], cyc if early != cyc else me, touch)
        await voter.until("CY.inspect().v.voted.length === 2", 4)
        said = await voter.js("(document.getElementById('cy-ph-voteok').click(), document.getElementById('cy-ph-votenote').textContent)")
        check('... another given, someone else\'s having come in meanwhile: the phone says so at once', said.startswith(f'You voted for {name[b]}.') or said, True)
        check('... and it counts in the first one\'s place', (await tv.until(f"CY.inspect().cur.votes[{json.dumps(me)}] === {json.dumps(b)}", 4), await tv.js("Object.keys(CY.inspect().cur.votes).length")), (True, 2))
        for pid, p in ph_of.items():
            if pid not in (me, early):
                await vote_for(p, cyc if pid != cyc else me, touch)
        await tv.until("CY.inspect().phase === 'guess' || CY.inspect().cur.ballot === 2", 4)
        if await tv.js("CY.inspect().phase") == 'vote':
            await tv.click_on('#cy-skip')
            await tv.until("CY.inspect().phase === 'guess'", 4)
        # who is out cycling is not to be told by a row that is missing
        check('while the cyclist guesses every phone has the faces, the cyclist\'s too: one without would tell who it is', (await everyone_sees(phones, "CY.inspect().screen === 'guess'", 4), [await p.js(FACES) for p in phones]), (True, [True] * 4))
        cy_ph = ph_of[cyc]
        await cy_ph.type_into('#cy-ph-guessinput', 'zzz')
        await press(cy_ph, '#cy-ph-guessgo', touch)
        await tv.until("CY.inspect().phase === 'judge'", 4)
        artists = [p for p in phones if p is not cy_ph]
        await everyone_sees(artists, "CY.inspect().screen === 'judge'")
        check('those who are to say whether it counts have no faces until they have', [await p.js(FACES) for p in artists], [False] * 3)
        await press(artists[0], '#cy-ph-no', touch)
        check('... then they have', await artists[0].until(FACES, 3), True)
        for p in artists[1:]:
            await press(p, '#cy-ph-no', touch)
        check('at the result everyone has them', (await tv.until("CY.inspect().phase === 'result'", 4), [await p.until("CY.inspect().screen === 'result' && " + FACES, 4) for p in phones]), (True, [True] * 4))
        for p in [tv] + phones:
            check(f'faces, votes, links: no errors ({p.name})', p.errors, [])
        for p in phones:
            await br.close(p)
        await br.close(tv)

        # ── with phones only: seen on the others' phones ──
        hanna = await pocket_host(br, 'Hanna', relay=RELAY, settings=SETTINGS)
        await hanna.click_on('#cy-ph-pocket')
        await named(hanna, 'Hanna')
        await hanna.until("CY.inspect().tv.room", 8)
        code = await hanna.js("CY.inspect().tv.room")
        ivar, jon = await join_room(br, code, 'Ivar', touch=True), await join_room(br, code, 'Jon')
        phones, touch = [hanna, ivar, jon], {'Hanna': False, 'Ivar': True, 'Jon': False}
        await hanna.until("CY.inspect().tv.players.filter(p => p.name).length === 3", 5)
        await hanna.click_on('#cy-ph-start')
        await deal_in(hanna, phones, touch, 'CY.inspect().tv')
        await everyone_sees(phones, "CY.inspect().screen === 'board'")
        who = (await hanna.state())['tv']['cur']['who']
        drawing = by_id((await hanna.state())['tv'], phones)[who]
        waits = next(p for p in phones if p is not drawing)
        await press(waits, '.cy-ph-reactbtn:nth-of-type(5)', touch)
        bubble = "(e => e.hidden ? '' : e.textContent)(document.getElementById('cy-ph-bubble'))"
        check('with phones only, a face pressed is seen on every phone, with whose it is', await everyone_sees(phones, f"{bubble} === {json.dumps('❤️ ' + waits.name)}", 3), True)
        await hanna.shot('y2-bubble')
        check('... over the line with the round at the most: not over the picture, who draws or anything that is pressed', await phones[0].js("""(() => { const b = document.getElementById('cy-ph-bubble').getBoundingClientRect();
          return [...document.querySelectorAll('#cy-ph button, #cy-ph canvas, #cy-ph-turn, #cy-ph-watchnote')].filter((e) => e.getClientRects().length).filter((e) => { const r = e.getBoundingClientRect(); return r.left < b.right && r.right > b.left && r.top < b.bottom && r.bottom > b.top; }).map((e) => e.id); })()"""), [])
        check('... for a moment', await phones[0].until(f"{bubble} === ''", 5), True)
        for p in phones:
            check(f'faces, with phones only: no errors ({p.name})', p.errors, [])
    finally:
        await br.end()
        relay.stop()


# ── The game stands still ────────────────────────────────────────────────────

# What the big screen and a phone say of it: '' while it does not.
STAND_TV = """((e) => e.hidden ? '' : [document.getElementById('cy-stand-head').textContent, document.getElementById('cy-stand-text').textContent,
  [...e.querySelectorAll('button')].filter((b) => !b.hidden).map((b) => b.textContent).join(', ')])(document.getElementById('cy-stand'))"""
STAND_PH = """((e) => e.hidden ? '' : [document.getElementById('cy-ph-standtext').textContent, [...e.querySelectorAll('button')].filter((b) => !b.hidden).map((b) => b.textContent).join(', ')])(document.getElementById('cy-ph-stand'))"""
CLOCK_LEFT = "(CY.test.tv().paused ? CY.test.tv().pausedLeft : CY.test.tv().m.cur.deadline - Date.now())"


async def stand():
    """Fewer than three of the round in contact, or the game's own contact with the relay gone: the game waits."""
    relay = Relay()
    await relay.start()
    br = Browser()
    await br.start()
    try:
        tv, code, phones, touch = await room_table(br, ['Ada', 'Bo', 'Cecilia'], timer=60, turns=2)
        ada, bo, cecilia = phones
        await tv.js(SHORT % (8000, 700))   # (how long a place is held for its phone, here made shorter)
        await tv.click_on('#cy-start')
        await deal_in(tv, phones, touch)
        s = await tv.state()
        order, ph_of = s['cur']['order'], by_id(s, phones)
        first = ph_of[order[0]]
        gone = next(p for p in (cecilia, bo) if p is not first)
        gid = next(i for i, p in ph_of.items() if p is gone)
        rest = [p for p in phones if p is not gone]
        await tv.js(WATCH)
        await br.close(gone)
        text = 'The game stands still meanwhile. A phone that still has the game open comes back by itself.'
        check('one of three out of contact: the game stands still, and the big screen says for whom', (await tv.until(STAND_TV + " !== ''", 6), await tv.js(STAND_TV)),
              (True, [f'Waiting for {gone.name}', text, 'Show the code, Go on without them']))
        check('... so do the phones that are there, the first player\'s with the way on', (await everyone_sees(rest, STAND_PH + " !== ''", 4), [await p.js(STAND_PH) for p in rest]),
              (True, [[f'Waiting for {gone.name}. {text}', 'Go on without them' if p is ada else ''] for p in rest]))
        check('... and is said to one who does not see it, on both', (await tv.js("document.getElementById('cy-stand').getAttribute('role')"), await ada.js("document.getElementById('cy-ph-stand').getAttribute('role')")), ('status', 'status'))
        t0, stood = await tv.js("[performance.now(), " + CLOCK_LEFT + "]")
        await asyncio.sleep(1.2)   # (time that must not count)
        check('... the clock stands, on the big screen and on the phones', (await tv.js(CLOCK_LEFT) == stood, await tv.js(TEXT + "('cy-clock')"), await first.js(TEXT + "('cy-ph-time')")), (True, 'Waiting for the phones', 'Waiting'))
        check('... it is no turn to skip and no clock to stop: the way on is the one over the picture', (await tv.js("[!!document.getElementById('cy-skip'), document.getElementById('cy-pausebtn').hidden]"),), ([False, True],))
        check('... nothing is drawn meanwhile', (await first.stroke('#cy-ph-board', [(0.2, 0.2), (0.5, 0.3)], touch=touch[first.name]), await first.js("CY.inspect().pic.length"), await tv.js("CY.inspect().cur.strokes")), (None, 0, 0))
        check('... and Done is greyed out', await first.js("document.getElementById('cy-ph-done').disabled"), True)
        row = f"document.querySelector('.cy-sc[data-pid=\"{gid}\"]').innerText.includes('away')"
        check('... the one who is gone is marked so, and is still in the game, with their turn to come', (await tv.js(row), await tv.js("__away"), await tv.js("[CY.inspect().phase, CY.inspect().cur.turn]")), (True, [], ['draw', 0]))
        await tv.shot('ss1-stand')
        await rest[0].shot('ss1-stand-phone')
        await tv.click_on('#cy-stand-code')
        check('Show the code: the way back in, in its panel', (await tv.until("!document.getElementById('cy-rejoin').hidden", 3), await tv.js(TEXT + "('cy-rejoin-title')")), (True, 'Back in the game'))
        back = await join_room(br, code, gone.name, again_of=gone, ready=False, touch=touch[gone.name])
        check('back: the game goes on by itself, from where its clock stood', (await tv.until(STAND_TV + " === '' && !CY.inspect().paused", 5), await everyone_sees(rest + [back], STAND_PH + " === ''", 4), 0 <= stood - await tv.js(CLOCK_LEFT) < 6000),
              (True, True, True))
        check('... with whoever was drawing', (await first.stroke('#cy-ph-board', [(0.2, 0.2), (0.5, 0.3)], touch=touch[first.name]), await tv.until("CY.inspect().cur.strokes === 1", 4), await tv.js("CY.inspect().cur.turn")), (None, True, 0))
        check('... and with both their buttons', await first.js("['cy-ph-undo', 'cy-ph-done'].map((i) => document.getElementById(i).disabled)"), [False, False])

        # on without them, from the big screen: a press as the notice comes is not for it
        gone, rest = back, [p for p in phones if p is not gone]
        await tv.js("(CY.test.holds = 1e9, 1)")
        await br.close(gone)
        await tv.until(STAND_TV + " !== ''", 6)
        await tv.click_on('#cy-stand-go', at_once=True)
        check('Go on without them, pressed just as it comes: not meant, and nothing happens', await tv.js("[CY.inspect().stand, CY.inspect().awaited.length]"), [True, 1])
        await tv.js("(CY.test.holds = 700, 1)")
        await tv.click_on('#cy-stand-go')
        check('... pressed when it has been there a moment: the game goes on, the one who is out is away', (await tv.until("!CY.inspect().stand && !CY.inspect().awaited.length", 4), await tv.js(f"CY.inspect().players.find(p => p.id === {json.dumps(gid)}).online"), await tv.js("CY.inspect().paused"),
                                                                                                             await everyone_sees(rest, STAND_PH + " === ''", 4)), (True, False, False, True))
        back = await join_room(br, code, gone.name, again_of=gone, ready=False, touch=touch[gone.name])
        check('... and back in the game when they come back', (await tv.until(f"CY.inspect().players.find(p => p.id === {json.dumps(gid)}).online", 4), await back.until("CY.inspect().screen === 'board'", 5)), (True, True))

        # ... and from the first player's phone
        gone = back
        await br.close(gone)
        await ada.until(STAND_PH + " !== ''", 6)
        await host_sheet(ada, touch['Ada'])
        check('while it stands still the first player\'s sheet has the way on first, and no turn to skip', (await ada.js(HOST_BUTTONS))[0:1] + [x for x in await ada.js(HOST_BUTTONS) if x.startswith('Skip') or x in ('Pause', 'Play on')], ['Go on without them'])
        await ada.click_on('#cy-hostsheet [data-close]')
        await ada.click_on('#cy-ph-standgo')
        check('Go on without them, on the first player\'s phone: the game goes on', (await tv.until("!CY.inspect().stand && !CY.inspect().awaited.length", 4), await ada.until(STAND_PH + " === ''", 4)), (True, True))
        back = await join_room(br, code, gone.name, again_of=gone, ready=False, touch=touch[gone.name])
        await tv.until(f"CY.inspect().players.find(p => p.id === {json.dumps(gid)}).online", 4)
        phones = rest + [back]

        # the relay out of reach: everyone at once
        await tv.js("(window.__away = [], 1)")
        turn = await tv.js("CY.inspect().cur.turn")
        relay.stop()
        check('the game\'s server out of reach, and with it every phone: the game stands still, and says why', (await tv.until(STAND_TV + " !== ''", 8), await tv.js(STAND_TV)),
              (True, ['No contact with the game’s server', 'The game stands still, and goes on by itself as soon as the contact is back.', '']))
        check('... the phones wait too, and none is told that the game is over', (await everyone_sees(phones, "CY.inspect().away && !CY.inspect().lost", 10), [await p.js(TEXT + "('cy-ph-awaytext')") for p in phones]), (True, ['No contact with the game. Trying again…'] * 3))
        stood = await tv.js(CLOCK_LEFT)
        await asyncio.sleep(1.5)   # (longer than a place is held, here)
        check('... for as long as it takes: no one is out of the game, and no one\'s time goes', (await tv.js("__away"), await tv.js("[CY.inspect().phase, CY.inspect().cur.turn, CY.inspect().players.filter(p => p.online).length]"), await tv.js(CLOCK_LEFT) == stood), ([], ['draw', turn, 3], True))
        await tv.shot('ss2-server')
        await relay.start()
        # (the tests' own, started anew, knows no rooms: a phone that comes before the game is told that it is gone)
        for p in phones:
            await p.until("CY.inspect().lost || (CY.inspect().connected && !CY.inspect().away)", 20)
            if await p.js("CY.inspect().lost"):
                await press(p, '#cy-ph-retry', touch)
        check('the server back: so are the phones, and the game goes on by itself with whoever was drawing', (await tv.until(STAND_TV + " === '' && !CY.inspect().paused && CY.inspect().links.length === 3", 20), await everyone_sees(phones, "CY.inspect().connected && !CY.inspect().away", 15),
                                                                                                               await tv.js("__away"), await tv.js("CY.inspect().cur.turn")), (True, True, [], turn))
        for p in [tv] + phones:
            check(f'standing still: no errors ({p.name})', p.errors, [])
        for p in phones:
            await br.close(p)
        await br.close(tv)

        # four players: one can be spared
        tv, code, phones, touch = await room_table(br, ['Dan', 'Eva', 'Fia', 'Gun'], timer=0)
        await tv.js(SHORT % (8000, 700))
        await tv.click_on('#cy-start')
        await deal_in(tv, phones, touch)
        s = await tv.state()
        ph_of = by_id(s, phones)
        last = s['cur']['order'][3]
        await br.close(ph_of[last])
        check('one of four out of contact: the game goes on without them, and says so in the scores only', (await tv.until(f"!CY.inspect().players.find(p => p.id === {json.dumps(last)}).online", 6), await tv.js(STAND_TV), await tv.js(f"document.querySelector('.cy-sc[data-pid=\"{last}\"]').innerText.includes('away')")), (True, '', True))
        check('four players, one gone: no errors', tv.errors, [])
    finally:
        await br.end()
        relay.stop()


# ── Leaving, and what a phone says when it is over for it ────────────────────

# The screen of a phone that is out: its heading, its text and its buttons.
OUT = """[document.getElementById('cy-ph-losth').textContent, document.getElementById('cy-ph-losttext').textContent,
  [...document.querySelectorAll('.cy-ph-screen[data-screen="lost"] button')].filter((b) => !b.hidden).map((b) => b.textContent)]"""


async def leave():
    """The sheet on every player's phone; a player who leaves, or is taken out; and the way on from each dead end."""
    relay = Relay()
    await relay.start()
    br = Browser()
    await br.start()
    try:
        tv, code, phones, touch = await room_table(br, ['Ada', 'Bo', 'Cecilia', 'Dan', 'Eva'], timer=60)
        ada, bo, cecilia, dan, eva = phones
        ids = {p.name: await p.js("CY.inspect().pid") for p in phones}
        check('every player\'s phone has a button for the game at the top, with a name', [await p.js("[" + SHOWN + "('cy-ph-hostbtn'), !!document.getElementById('cy-ph-hostbtn').getAttribute('aria-label')]") for p in phones], [[True, True]] * 5)
        await host_sheet(bo, touch['Bo'])
        check('... behind it, in the waiting room: the way in for others, the rules and the way out', await bo.js(HOST_BUTTONS), ['Let a player in', 'How to play', 'Leave the game'])
        await bo.tap_on('#cy-host-leave')
        check('Leave the game: it asks first', (await bo.until("document.getElementById('cy-ask').open", 3), await bo.js(TEXT + "('cy-ask-title')"), await bo.js("[document.getElementById('cy-ask-no').textContent, document.getElementById('cy-ask-yes').textContent]")), (True, 'Leave the game?', ['Stay', 'Leave the game']))
        await bo.tap_on('#cy-ask-no')
        check('... Stay: nothing has happened', (await bo.until("!document.getElementById('cy-ask').open", 3), await bo.js("CY.inspect().screen"), await tv.js("CY.inspect().players.length")), (True, 'wait', 5))
        await host_sheet(ada)
        check('the first player\'s has the others too, each with a button that takes them out', (await ada.js("[...document.querySelectorAll('#cy-host-body .cy-host-players li')].map(l => [l.querySelector('span:nth-of-type(2)').textContent, l.querySelector('button').getAttribute('aria-label')])")),
              [[n, f'Take {n} out'] for n in ('Bo', 'Cecilia', 'Dan', 'Eva')])
        await ada.shot('lv1-sheet')
        await ada.click_on('#cy-hostsheet [data-close]')

        await tv.click_on('#cy-start')
        await deal_in(tv, phones, touch)
        s = await tv.state()
        order, ph_of = s['cur']['order'], by_id(s, phones)
        # a player whose turn it is leaves
        goer = ph_of[order[0]]
        await host_sheet(goer, touch[goer.name])
        await press(goer, '#cy-host-leave', touch)
        check('Leave, during the game: asked too, and that they can come back', (await goer.until("document.getElementById('cy-ask').open", 3), await goer.js(TEXT + "('cy-ask-title')")), (True, 'Leave the game? You can come back to it, with your points.'))
        await press(goer, '#cy-ask-yes', touch)
        check('... yes: the phone says so, with the ways on', (await goer.until("CY.inspect().screen === 'lost'", 4), await goer.js(OUT)),
              (True, ['You have left the game', 'Your place and your points are kept for as long as the game goes on.', ['Join again', 'To the start page']]))
        check('... the game does not wait for them: the next one draws, and the scores say who has left', (await tv.until(f"CY.inspect().cur.who === {json.dumps(order[1])}", 4), await tv.js(f"document.querySelector('.cy-sc[data-pid=\"{order[0]}\"]').innerText.includes('has left')"), await tv.js("[CY.inspect().held.length, CY.inspect().stand]")), (True, True, [0, False]))
        await goer.shot('lv2-left')
        await press(goer, '#cy-ph-retry', touch)
        check('Join again: in the same place', (await goer.until("CY.inspect().connected && CY.inspect().screen === 'board'", 8), await tv.until(f"CY.inspect().players.find(p => p.id === {json.dumps(order[0])}).online", 4), await tv.js("CY.inspect().players.length")), (True, True, 5))

        # taken out, at the big screen
        who = (await tv.state())['cur']['who']
        out = next(p for p in (eva, dan) if ids[p.name] != who)
        await tv.click_on('#cy-takeout')
        check('Take a player out, at the big screen: the players who are in, by name', (await tv.until("document.getElementById('cy-outs').open", 3), sorted(await tv.js("[...document.querySelectorAll('#cy-outs-body li')].map(l => l.querySelector('span:nth-of-type(2)').textContent)"))), (True, ['Ada', 'Bo', 'Cecilia', 'Dan', 'Eva']))
        await tv.shot('lv3-outs')
        await tv.click_on(f'[id="cy-out-{ids[out.name]}"]')
        check('... one of them: it asks', (await tv.until("document.getElementById('cy-ask').open", 3), await tv.js(TEXT + "('cy-ask-title')"), await tv.js("[document.getElementById('cy-ask-no').textContent, document.getElementById('cy-ask-yes').textContent]")), (True, f'Take {out.name} out of the game?', ['Cancel', 'Take out']))
        await tv.click_on('#cy-ask-yes')
        check('... yes: their phone says so, and how to come back', (await out.until("CY.inspect().screen === 'lost'", 5), (await out.js(OUT))[0], (await out.js(OUT))[2]), (True, 'Out of the game', ['Join again', 'To the start page']))
        check('... the scores say who has gone, and the game does not wait', (await tv.until(f"document.querySelector('.cy-sc[data-pid=\"{ids[out.name]}\"]').innerText.includes('has left')", 4), await tv.js("[CY.inspect().held.length, CY.inspect().stand]")), (True, [0, False]))

        # ... and from the first player's phone
        who = (await tv.state())['cur']['who']
        other = next(p for p in (bo, cecilia, dan, eva) if p is not out and ids[p.name] != who)
        await host_sheet(ada, touch['Ada'])
        await press(ada, f'[id="cy-out-{ids[other.name]}"]', touch)
        check('... from the first player\'s phone it asks too', (await ada.until("document.getElementById('cy-ask').open", 3), await ada.js(TEXT + "('cy-ask-title')")), (True, f'Take {other.name} out of the game?'))
        await press(ada, '#cy-ask-yes', touch)
        check('... yes: out, and the game goes on with the three who are left', (await other.until("CY.inspect().screen === 'lost'", 5), await tv.js("[CY.inspect().phase, CY.inspect().players.filter(p => p.online).length, CY.inspect().stand]")), (True, ['draw', 3, False]))
        # another phone that asks for it by itself is not heeded
        third = next(p for p in (bo, cecilia, dan, eva) if p not in (out, other))
        await third.js(SAY % json.dumps({'t': 'host', 'do': 'out', 'id': ids['Ada']}))
        await third.js(SAY % json.dumps({'t': 'react', 'k': 1}))
        await tv.until("CY.inspect().reacts.length === 1", 4)
        check('a phone that does not lead the game can take no one out', await tv.js("CY.inspect().players.filter(p => p.online).length"), 3)
        await press(other, '#cy-ph-tostart', touch)
        check('To the start page: a phone\'s choices, as when it opens the page plainly', (await other.until("typeof CY === 'object' && CY.inspect().screen === 'start'", 8), await other.js("location.hash")), (True, '#start'))
        for p in [tv] + phones:
            check(f'leaving: no errors ({p.name})', p.errors, [])
        for p in phones:
            await br.close(p)
        await br.close(tv)

        # ── the other dead ends ──
        tv, code, phones, touch = await room_table(br, [f'P{k}' for k in range(1, 11)], timer=0)
        late = await phone(br, 'eleventh', relay=RELAY)
        await late.go(URL + '#r=' + code)
        check('the eleventh: the game is full, and can be asked again', (await late.until("CY.inspect().screen === 'lost'", 10), await late.js(OUT)), (True, ['The game is full', 'Ten players is the most. Try again when someone has left.', ['Try again', 'To the start page']]))
        await tv.click_on('#cy-plist li:last-child button')
        await tv.until("CY.inspect().players.length === 9", 4)
        await late.click_on('#cy-ph-retry')
        check('... again, when one has been taken out: in', (await late.until("CY.inspect().connected && CY.inspect().screen === 'profile'", 8), await tv.js("CY.inspect().players.length")), (True, 10))
        two = await phone(br, 'in another tab', relay=RELAY, again_of=phones[3])
        await two.go(URL + '#r=' + code)
        check('a phone\'s game opened in another of its tabs: the first says so, and can take it back', (await phones[3].until("CY.inspect().screen === 'lost'", 10), (await phones[3].js(OUT))[0], (await phones[3].js(OUT))[2]), (True, 'Open somewhere else', ['Play here instead', 'To the start page']))
        await press(phones[3], '#cy-ph-retry', touch)
        check('... it does', (await phones[3].until("CY.inspect().connected && CY.inspect().screen === 'wait'", 8), await two.until("CY.inspect().screen === 'lost'", 8)), (True, True))
        await br.close(tv)
        check('the game\'s page closed in the waiting room: the game is gone, and there are ways on', (await phones[0].until("CY.inspect().screen === 'lost'", 15), (await phones[0].js(OUT))[0], (await phones[0].js(OUT))[2]), (True, 'The game is gone', ['Try again', 'To the start page']))
        bad = await phone(br, 'a bad code', relay=RELAY)
        await bad.go(URL + '#j=nonsense')
        check('a code that is no code has a way on too', (await bad.until("CY.inspect().screen === 'bad'", 6), await bad.reachable('.cy-ph-screen[data-screen="bad"] button')), (True, True))
        await bad.click_on('.cy-ph-screen[data-screen="bad"] button')
        check('... to the start page', (await bad.until("typeof CY === 'object' && CY.inspect().screen === 'start'", 8), await bad.js("location.hash")), (True, '#start'))
        for p in [phones[0], phones[3], late, two, bad]:
            check(f'dead ends: no errors ({p.name})', p.errors, [])
    finally:
        await br.end()
        relay.stop()


# ── Out of a game that no one comes to, and back to the start page ───────────

AT_START = "typeof CY === 'object' && CY.inspect().screen === 'start'"
# At the start page: its address, whether a game is offered to go on with, and whether one is kept.
NONE_LEFT = "[location.hash, " + SHOWN + "('cy-ph-kept'), localStorage.getItem('cyklar.game.v1')]"
ASK_BUTTONS = "[document.getElementById('cy-ask-no').textContent, document.getElementById('cy-ask-yes').textContent]"
# I'm ready, and a second press on what is there the moment the waiting room comes: the end of the game. Whether that
# was there, and what came of it.
READY_TWICE = """new Promise((done) => {
  const end = document.getElementById('cy-ph-close'), room = document.querySelector('.cy-ph-screen[data-screen="wait"]');
  new MutationObserver((_, o) => {
    if (room.hidden) return;
    o.disconnect();
    const there = end.getClientRects().length > 0;
    end.click();
    setTimeout(() => done([there, CY.inspect().screen, document.getElementById('cy-ask').open]), 100);
  }).observe(room, { attributes: true, attributeFilter: ['hidden'] });
  document.getElementById('cy-ph-ready').click();
})"""


async def wayout():
    """The way back to the start page: from a game on this phone, alone in it, with others in it and after its last round;
    for one who has come into a game by mistake, or does not get in; and from a tablet that is the big screen."""
    relay = Relay()
    await relay.start()
    br = Browser()
    await br.start()
    try:
        ada = await pocket_host(br, relay=RELAY, touch=True)

        async def begin(name=''):
            """A game started on her phone, as far as the name, or the waiting room: its code."""
            await ada.tap_on('#cy-ph-pocket')
            await ada.until("CY.inspect().screen === 'profile' && CY.inspect().tv.room", 10)
            if name:
                await named(ada, name, True)
            return await ada.js("CY.inspect().tv.room")

        async def asks():
            return [await ada.until("document.getElementById('cy-ask').open", 3), await ada.js(TEXT + "('cy-ask-title')"), await ada.js(ASK_BUTTONS)]

        code = await begin()
        check('a game started on a phone: before a name is given there is a way back', await ada.reachable('#cy-ph-back'), True)
        await ada.shot('wo1-name')
        await ada.tap_on('#cy-ph-back')
        check('... it leads to the start page at once, and no game is left', (await ada.until(AT_START, 8), await ada.js(NONE_LEFT)), (True, ['#start', False, None]))
        bo = await phone(br, 'Bo', touch=True, relay=RELAY)
        await bo.go(URL + '#r=' + code)
        check('... nor does its code lead anywhere', (await bo.until(AT_START, 10), await bo.js(TEXT + "('cy-ph-codenote')")), (True, f'No game has the code {code}. Check it on the big screen.'))

        await begin()
        await ada.type_into('#cy-ph-nameinput', 'Ada')
        check('End the game is there in the waiting room, but not for the second of two quick presses on I’m ready', await ada.js(READY_TWICE), [True, 'wait', False])
        code = await ada.js("CY.inspect().tv.room")
        check('... within reach', await ada.reachable('#cy-ph-close'), True)
        await ada.shot('wo2-alone')
        await ada.tap_on('#cy-ph-close')
        check('no one has come, and it is pressed: the start page, unasked, and no game is left', (await ada.until(AT_START, 8), await ada.js(NONE_LEFT)), (True, ['#start', False, None]))
        await bo.go(URL + '#r=' + code)
        check('... nor does its code lead anywhere', (await bo.until(AT_START, 10), await bo.js(TEXT + "('cy-ph-codenote')")), (True, f'No game has the code {code}. Check it on the big screen.'))
        await begin('Ada')
        await host_sheet(ada, True)
        check('it is in the game’s sheet too, last', await ada.js(HOST_BUTTONS), ['Let a player in', 'Settings', 'How to play', 'End the game'])
        await ada.tap_on('#cy-host-end')
        check('... where it does the same', (await ada.until(AT_START, 8), await ada.js(NONE_LEFT)), (True, ['#start', False, None]))

        # others are in
        code = await begin('Ada')
        await bo.go(URL + '#r=' + code)
        await bo.until("CY.inspect().connected && CY.inspect().v", 10)
        await named(bo, 'Bo', True)
        cecilia = await join_room(br, code, 'Cecilia', ready=False)
        await ada.until("CY.inspect().tv.players.length === 3", 5)
        check('one who has come into a game by mistake has the way back too, before the name', (await cecilia.until("CY.inspect().screen === 'profile'", 5), await cecilia.reachable('#cy-ph-back')), (True, True))
        await cecilia.click_on('#cy-ph-back')
        check('... to the start page, and the game has them no more', (await cecilia.until(AT_START, 8), await ada.until("CY.inspect().tv.players.map((p) => p.name).join() === 'Ada,Bo' && CY.inspect().tv.links.length === 2", 5)), (True, True))
        check('a player who does not run the game has no End the game, but the way out of it', (await bo.js(SHOWN + "('cy-ph-close')"), await host_sheet(bo, True), await bo.js(HOST_BUTTONS)), (False, True, ['Let a player in', 'How to play', 'Leave the game']))
        await bo.tap_on('#cy-hostsheet [data-close]')
        await ada.tap_on('#cy-ph-close')
        check('End the game with others in the waiting room: it asks first', await asks(), [True, 'End the game now?', ['Cancel', 'End the game']])
        await ada.tap_on('#cy-ask-no')
        check('... Cancel: everything is as it was', (await ada.until("!document.getElementById('cy-ask').open", 3), await ada.js("[CY.inspect().screen, CY.inspect().tv.players.length]"), await bo.js("[CY.inspect().screen, CY.inspect().connected]")), (True, ['wait', 2], ['wait', True]))
        await ada.tap_on('#cy-ph-close')
        await asks()
        await ada.tap_on('#cy-ask-yes')
        gone = ['The game is gone', 'The game is over, or its page was closed.', ['Try again', 'To the start page']]
        check('... yes: the start page, and no game is left', (await ada.until(AT_START, 8), await ada.js(NONE_LEFT)), (True, ['#start', False, None]))
        check('... and the other is told', (await bo.until("CY.inspect().screen === 'lost'", 4), await bo.js(OUT)), (True, gone))

        # after the last round
        code = await begin('Ada')
        for p in (bo, cecilia):
            await p.go(URL + '#r=' + code)
            await p.until("CY.inspect().connected && CY.inspect().v", 10)
            await named(p, p.name, p is bo)
        await ada.until("CY.inspect().tv.players.filter((p) => p.name).length === 3", 5)
        await ada.js("(CY.test.tv().m.settings.rounds = CY.test.tv().settings.rounds = 1, 1)")   # (the dialog has no match so short)
        await ada.tap_on('#cy-ph-start')
        at = "((s) => s.phase + ' ' + (s.cur ? s.cur.turn : ''))(CY.inspect().tv)"
        await ada.until("CY.inspect().tv.phase === 'reveal'", 5)
        for _ in range(9):
            now = await ada.js(at)
            if now.startswith('result'):
                break
            await host_do(ada, '#cy-host-skip', True)
            await ada.until(f"{at} !== {json.dumps(now)}", 4)
        await ada.tap_on('#cy-ph-next')
        check('a match is over', await everyone_sees([ada, bo, cecilia], "CY.inspect().screen === 'final'"), True)
        check('... and kept, should the page be loaded again', await ada.until("!!localStorage.getItem('cyklar.game.v1')", 4), True)
        await host_do(ada, '#cy-host-end', True)
        check('End the game, after the last round: it asks, for the sake of the pictures', await asks(), [True, 'End the game? Its pictures go from all the phones: first save those you want to keep.', ['Cancel', 'End the game']])
        await ada.shot('wo3-over')
        await ada.tap_on('#cy-ask-yes')
        check('... yes: the start page, and no game is left', (await ada.until(AT_START, 8), await ada.js(NONE_LEFT)), (True, ['#start', False, None]))
        check('... and the others are told', (await everyone_sees([bo, cecilia], "CY.inspect().screen === 'lost'", 4), [await p.js(OUT) for p in (bo, cecilia)]), (True, [gone] * 2))

        # with no relay: a phone that does not get in, and a tablet that is the big screen
        pad = await phone(br, 'a tablet', w=1024, h=768, touch=True)
        await pad.go(URL)
        await pad.until("CY.inspect().offer", 15)
        late = await phone(br, 'not in yet', touch=True)
        await late.go(URL + '#j=' + await pad.js("CY.inspect().offer"))
        check('a phone that is not in yet, with its code to show: a way back there too', (await late.until("CY.inspect().screen === 'connect' && CY.inspect().answer", 15), await late.reachable('#cy-ph-giveup')), (True, True))
        await late.tap_on('#cy-ph-giveup')
        check('... to the start page', (await late.until(AT_START, 8), await late.js("location.hash")), (True, '#start'))
        check('a tablet that is the big screen has one, on a site with no relay as well', (await pad.js("CY.inspect().role"), await pad.js(TEXT + "('cy-herebtn')"), await pad.reachable('#cy-herebtn')), ('tv', 'To the start page', True))
        await pad.tap_on('#cy-herebtn')
        check('... to the start page', (await pad.until(AT_START, 8), await pad.js("location.hash")), (True, '#start'))
        for p in (ada, bo, cecilia, late, pad):
            check(f'the way back: no errors ({p.name})', p.errors, [])
    finally:
        await br.end()
        relay.stop()


# ── Time to vote, guess and judge ────────────────────────────────────────────

THINK = "(CY.test.tv().m.settings.think = %d, 1)"   # so many seconds from the next step on (the dialog has none so short)
TOP = "[document.getElementById('cy-ph-info').textContent, document.getElementById('cy-ph-info').classList.contains('cy-ph-count')]"
# Keeps the seconds that a clock shows from now on, those in the colour of the last ones with a mark: COUNTED % (what it is in, the clock).
COUNTED = """((box, clock) => { window.__count = []; new MutationObserver(() => { const c = document.getElementById(clock), s = c && /^(\\d+) s$/.exec(c.textContent); if (s) __count.push(s[1] + (c.classList.contains('cy-hurry') ? '!' : '')); }).observe(document.getElementById(box), { childList: true, subtree: true, characterData: true, attributes: true }); return 1; })('%s', '%s')"""


def coloured(count):
    """Whether a clock showed seconds before the last five and some of those, only the five coloured."""
    return {c.endswith('!') for c in count} == {True, False} and all(c.endswith('!') == (int(c.rstrip('!')) <= 5) for c in count) or count


async def think():
    """A clock for the votes, the guess and the judging; what is chosen or written when the time is up is sent."""
    relay = Relay()
    await relay.start()
    br = Browser()
    await br.start()
    try:
        tv, code, phones, touch = await room_table(br, ['Ada', 'Bo', 'Cecilia', 'Dan'], timer=0, rounds=5, think=60)
        await tv.click_on('#cy-start')
        await deal_in(tv, phones, touch)
        check('a time to vote, and none for the turns: no clock while someone draws', (await tv.js("!!document.getElementById('cy-clock')"), await tv.js("document.getElementById('cy-pausebtn').hidden")), (False, True))
        await draw_all(tv, phones, touch)
        s = await tv.state()
        ph_of, cyc = by_id(s, phones), s['cur']['cyclist']
        others = [i for i in ph_of if i != cyc]
        await everyone_sees(phones, "CY.inspect().screen === 'vote'")
        count = r'(5\d|60) s'
        check('the votes have their clock: on the big screen, and at the top of each phone', (bool(re.fullmatch(count, await tv.js(TEXT + "('cy-clock')"))), [(bool(re.fullmatch(count, t[0])), t[1]) for t in [await p.js(TOP) for p in phones]]),
              (True, [(True, True)] * 4))
        await tv.shot('th1-votes')
        await phones[0].shot('th1-votes-phone')
        # the page's clock, late by so many seconds: how many tens of them the votes have been given
        late = """(async () => { const tv = CY.test.tv(), left = () => tv.m.cur.deadline - Date.now(), out = [];
          for (const [hidden, gap] of [[false, 30000], [true, 30000], [true, 90000]]) {
            Object.defineProperty(document, 'hidden', { get: () => hidden, configurable: true });
            const was = left(), at = tv.tickAt -= gap;
            while (tv.tickAt === at) await new Promise((r) => setTimeout(r, 20));
            out.push(Math.round((left() - was) / 10000));
          }
          delete document.hidden;
          return out; })()"""
        check('a computer that has slept has taken no one\'s time; one whose page is behind others, and ticks once a minute, goes on with the clock', await tv.js(late), [3, 0, 9])
        await tv.click_on('#cy-pausebtn')
        check('... which can be stopped, as a turn\'s', (await tv.until("CY.inspect().paused", 3), await tv.js(TEXT + "('cy-clock')"), await everyone_sees(phones, "document.getElementById('cy-ph-info').textContent === 'Paused'", 4)), (True, 'Paused', True))
        # one has voted, one has chosen without voting, and the others have done nothing
        await tv.js("(CY.test.tv().pausedLeft = 4000, 1)")
        await vote_for(ph_of[others[0]], cyc, touch)
        await press(ph_of[others[1]], f'[id="cy-vote-{cyc}"]', touch)
        await ph_of[others[1]].until("!document.getElementById('cy-ph-voteok').disabled", 3)
        check('... a vote given while it stands counts, and the clock still stands', (await tv.js("Object.keys(CY.inspect().cur.votes).length"), await tv.js("CY.inspect().paused")), (1, True))
        check('... though it stands at its last seconds they are not coloured, on the big screen or on a phone', (await tv.js("(e => [e.textContent, e.classList.contains('cy-hurry')])(document.getElementById('cy-clock'))"), await everyone_sees(phones, "CY.inspect().v.left === 4000 && document.getElementById('cy-ph-info').textContent === 'Paused' && !document.getElementById('cy-ph-info').classList.contains('cy-hurry')", 4)), (['Paused', False], True))
        await tv.js(THINK % 9)
        await tv.js(COUNTED % ('cy-turn', 'cy-clock'))
        await ph_of[cyc].js(COUNTED % ('cy-ph-top', 'cy-ph-info'))
        await tv.click_on('#cy-pausebtn')
        check('... started again it runs out, and what is left of it is coloured on every phone', await everyone_sees(phones, "document.getElementById('cy-ph-info').classList.contains('cy-hurry')", 4), True)
        check('the time to vote is up: the votes are counted, with the one that had only been chosen', (await tv.until("CY.inspect().phase === 'guess'", 8), await tv.js("Object.entries(CY.inspect().cur.votes).sort().join('; ')"), await tv.js("CY.inspect().cur.caught")),
              (True, '; '.join(sorted(f'{i},{cyc}' for i in others[:2])), True))
        # the guess: written, and not sent
        cy_ph = ph_of[cyc]
        await cy_ph.until("CY.inspect().screen === 'guess'", 4)
        check('the guess has its own clock', bool(re.fullmatch(r'[1-9] s', await cy_ph.js("document.getElementById('cy-ph-info').textContent"))), True)
        await cy_ph.type_into('#cy-ph-guessinput', 'zzz')
        await tv.js(THINK % 5)
        check('... when it is up, what is written is sent as the guess', (await tv.until("CY.inspect().phase === 'judge'", 14), await tv.js("CY.inspect().cur.guess")), (True, 'zzz'))
        check('... and its last five seconds were coloured, on the phone and on the big screen', [coloured(await p.js('__count')) for p in (cy_ph, tv)], [True, True])
        artists = [ph_of[i] for i in others]
        await everyone_sees(artists, "CY.inspect().screen === 'judge'")
        await press(artists[0], '#cy-ph-yes', touch)
        check('the judging too: when it is up, those who have answered decide', (await tv.until("CY.inspect().phase === 'result'", 10), await tv.js("CY.inspect().cur.right"), (await tv.js("CY.inspect().cur.points"))[cyc]), (True, True, 1))
        check('... and the result has none', (await tv.js("!!document.getElementById('cy-clock')"), [t[1] for t in [await p.js(TOP) for p in phones if await p.until("CY.inspect().screen === 'result'", 4)]]), (False, [False] * 4))

        # nobody does anything at all: the round goes to its end by itself
        await tv.js(THINK % 2)
        await tv.click_on('#cy-next')
        await deal_in(tv, phones, touch)
        for k in range(4):
            await tv.click_on('#cy-skip')
            await tv.until(f"CY.inspect().phase !== 'draw' || CY.inspect().cur.turn === {k + 1}", 4)
        check('a round in which no one votes or guesses goes to its result by itself', (await tv.until("CY.inspect().phase === 'result'", 15), await tv.js("[CY.inspect().cur.accused, CY.inspect().cur.guess, CY.inspect().cur.right]")), (True, [None, '', False]))
        # the list of whom to take out, open on the big screen as the first player's phone ends the game
        await tv.click_on('#cy-takeout')
        await tv.until("document.getElementById('cy-outs').open", 3)
        await host_do(phones[0], '#cy-host-end')
        await phones[0].until("document.getElementById('cy-ask').open", 3)
        await press(phones[0], '#cy-ask-yes', touch)
        check('the list of whom to take out, open as the game is ended from a phone, is put away', (await tv.until("CY.inspect().phase === 'lobby'", 5), await tv.until("!document.getElementById('cy-outs').open", 3)), (True, True))

        for p in [tv] + phones:
            check(f'time to vote: no errors ({p.name})', p.errors, [])
    finally:
        await br.end()
        relay.stop()


# ── The settings ─────────────────────────────────────────────────────────────

# What the dialog says of what is chosen: how long, the words, the host's own words, and which quick choice it is.
SAID = """[...['cy-set-about', 'cy-set-count', 'cy-set-ownnote'].map((i) => document.getElementById(i).textContent), (document.querySelector('input[name="cy-quick"]:checked') || {}).value || '']"""
CHOSEN = """['cy-rounds', 'cy-turns', 'cy-timer'].map((n) => Number(document.querySelector(`input[name="${n}"]:checked`).value))"""


async def setup():
    """The settings say what they come to, while they are chosen; and the wins of an evening."""
    relay = Relay()
    await relay.start()
    br = Browser()
    await br.start()
    try:
        tv, code, phones, touch = await room_table(br, ['Ada', 'Bo', 'Cecilia', 'Dan'], rounds=5, turns=2, timer=45)
        mins = await tv.js("CY_GAME.minutes(CY.test.tv().settings, 4)")
        check('the waiting room says about how long a game takes, as it is set and with those who are in', (await tv.js(TEXT + "('cy-setabout')"), mins), (f' · about {mins} min', 20))
        await tv.click_on('#cy-setbtn2')
        await tv.until("document.getElementById('cy-settings').open", 3)
        words = await tv.js("[CY_WORDS.count(), CY_WORDS.count(true)]")
        check('the dialog says so too, how many words there are, and which quick choice it is', await tv.js(SAID), ['About 20 minutes with 4 players.', f'{words[0]} words in the categories chosen.', '', 'usual'])
        check('... its settings are in groups with headings', await tv.js("[...document.querySelectorAll('#cy-settings .cy-setgroup h3')].map(h => h.textContent)"), ['How long', 'The drawing', 'The words', 'Language'])
        got = []
        for k in (1, 2, 3):
            await tv.click_on(f'#cy-set-quick label:nth-of-type({k})')
            got.append((await tv.js(SAID + "[3]"), await tv.js(CHOSEN)))
        check('a quick choice sets the rounds, the turns and the time a turn', got, [('short', [3, 1, 30]), ('usual', [5, 2, 45]), ('long', [8, 2, 60])])
        await tv.click_on('#cy-set-rounds label:nth-of-type(6)')
        check('... any of them set by itself: none of the three any more, and another length', (await tv.js(SAID + "[3]"), await tv.js(CHOSEN), await tv.js(SAID + "[0]")), ('', [10, 2, 60], 'About 45 minutes with 4 players.'))
        await tv.click_on('#cy-set-easy')
        check('Easy words only: fewer words', await tv.js(SAID + "[1]"), f'{words[1]} words in the categories chosen.')
        await tv.click_on('#cy-cats-none')
        check('no category: the game takes words from all, and says so', await tv.js(SAID + "[1]"), 'No category is chosen: the game takes words from all of them.')
        await tv.type_into('#cy-set-own', 'grandma\ngrandpa, cousin Al / Al')
        check('with words of one\'s own and no category, only those: and there are too few for the rounds', await tv.js(SAID + ".slice(1, 3)"), ['There are words for 3 rounds only.', '3 words of your own.'])
        await tv.type_into('#cy-set-own', 'grandma\na word that is far too long to go on any card')
        check('... one that is cut is told of', await tv.js(SAID + "[2]"), '2 words of your own. Words of more than 30 characters are cut.')
        await tv.type_into('#cy-set-own', '\n'.join(f'w{k}' for k in range(310)))
        check('... and that there are too many', await tv.js(SAID + "[2]"), '300 words of your own. Only the first 300 are used.')
        await tv.type_into('#cy-set-own', 'grandma')
        await tv.click_on('#cy-set-source label:nth-of-type(2)')
        asked = "['cy-set-easybox', 'cy-set-cats', 'cy-set-ownbox'].map((i) => document.getElementById(i).hidden)"
        check('with the players\' own words, the game\'s are not asked about', await tv.js(asked), [True] * 3)
        await tv.click_on('#cy-set-source label:nth-of-type(1)')
        await tv.click_on('#cy-set-think label:nth-of-type(2)')
        await tv.shot('st1-settings')
        await tv.click_on('#cy-settings .cy-dialog-foot button')
        want = {'rounds': 10, 'turns': 2, 'ink': 'some', 'timer': 60, 'think': 60, 'cats': [], 'custom': 'grandma', 'easy': True, 'source': 'game'}
        kept = "(s => s && Object.fromEntries(Object.keys(s).sort().map((k) => [k, s[k]])))(JSON.parse(localStorage.getItem('cyklar.v1')).settings)"
        check('closed: they are the game\'s, and kept for the next time', (await tv.until("!document.getElementById('cy-settings').open", 3), await tv.js(kept), await tv.js("(s => [s.rounds, s.think, s.easy])(CY.test.tv().m.settings)")), (True, dict(sorted(want.items())), [10, 60, True]))
        check('... and the waiting room has them in a line', await tv.js(TEXT + "('cy-setsum')"), '10 rounds · 2 turns each · some ink · 60 s a turn · easy words')

        # what a browser has kept from another version, or that someone has changed by hand
        odd = {'rounds': 7, 'turns': 'x', 'timer': 5, 'think': 7, 'easy': 'yes', 'cats': ['nonsense'], 'custom': 5, 'source': 'elsewhere', 'ink': 'gallons'}
        await br.close(tv)
        got = []
        for kept in (odd, dict(odd, custom='grandma'), {'rounds': 8, 'turns': 1, 'timer': 0, 'think': 90, 'easy': True, 'cats': ['nonsense', 'animals'], 'custom': 'grandma', 'source': 'players', 'ink': 'line'}):
            # (a page that is given no settings by the test: those kept are the ones it finds)
            tv = await screen_again(br, tv, relay=RELAY, pre="try { localStorage.setItem('cyklar.v1', %s); } catch (e) {}" % json.dumps(json.dumps({'lang': 'en', 'settings': kept})))
            await tv.until("CY.inspect().room", 10)
            got.append(await tv.js("(s => [s.rounds, s.turns, s.timer, s.think, s.easy, s.cats, s.custom, s.source, s.ink])(CY.test.tv().settings)"))
            check('settings kept: no errors', tv.errors, [])
            await br.close(tv)
        check('settings kept that are none are the usual ones, with all of the categories where none is left and there are no words of one\'s own; the rest are as they were', got,
              [[5, 2, 45, 0, False, None, '', 'game', 'some'], [5, 2, 45, 0, False, [], 'grandma', 'game', 'some'], [8, 1, 0, 90, True, ['animals'], 'grandma', 'players', 'line']])
        for p in phones:
            check(f'the settings: no errors ({p.name})', p.errors, [])
        for p in phones:
            await br.close(p)

        # ── the evening's wins ──
        tv, code, phones, touch = await room_table(br, ['Ada', 'Bo', 'Cecilia'], timer=0)
        shown = "[...document.querySelectorAll('.cy-standings li')].map((l) => [l.querySelector('.cy-st-name').textContent, (l.querySelector('.cy-wins') || {}).textContent || ''])"
        on_phone = "[...document.querySelectorAll('#cy-ph-standings li')].map((l) => [l.querySelector('span:nth-of-type(2)').textContent, (l.querySelector('.cy-wins') || {}).textContent || ''])"
        for match in (1, 2):
            await tv.js("(CY.test.tv().m.settings.rounds = CY.test.tv().settings.rounds = 1, 1)")   # (a match of one round: the dialog has none so short)
            await tv.click_on('#cy-start' if match == 1 else '#cy-again')
            await tv.until("CY.inspect().phase === 'reveal'", 5)
            await tv.js("(CY.test.tv().m.cur.cyclist = CY.inspect().players[1].id, 1)")   # (Bo: whoever it was)
            await tv.click_on('#cy-skip')
            while await tv.js("CY.inspect().phase") == 'draw':
                turn = await tv.js("CY.inspect().cur.turn")
                await tv.click_on('#cy-skip')
                await tv.until(f"CY.inspect().phase !== 'draw' || CY.inspect().cur.turn !== {turn}", 4)
            await tv.click_on('#cy-skip')   # no votes: Bo gets away, and gets no word
            await tv.until("CY.inspect().phase === 'guess'", 4)
            await tv.click_on('#cy-skip')
            await tv.until("CY.inspect().phase === 'result'", 4)
            await tv.click_on('#cy-next')
            await tv.until("CY.inspect().phase === 'final'", 4)
            if match == 1:
                check('after the first match no wins are told: whoever won is in the heading', (await tv.js(shown), await phones[0].until("CY.inspect().screen === 'final'", 4), await phones[0].js(on_phone)), ([['Bo', ''], ['Ada', ''], ['Cecilia', '']], True, [['Bo', ''], ['Ada', ''], ['Cecilia', '']]))
        check('after the second they are, on the big screen and on the phones', (await tv.js(shown), await phones[0].until("document.querySelectorAll('#cy-ph-standings .cy-wins').length === 1", 4), await phones[0].js(on_phone)), ([['Bo', '2 wins'], ['Ada', ''], ['Cecilia', '']], True, [['Bo', '2 wins'], ['Ada', ''], ['Cecilia', '']]))
        await tv.shot('st2-wins')
        await tv.click_on('#cy-newplayers')
        await tv.until("CY.inspect().phase === 'lobby'", 4)
        check('... and in the waiting room, where the points are gone', (await tv.js("[...document.querySelectorAll('#cy-plist li')].map(l => l.innerText.includes('2 wins'))"), await phones[2].until("CY.inspect().screen === 'wait' && document.getElementById('cy-ph').innerText.includes('2 wins')", 4)), ([False, True, False], True))
        for p in [tv] + phones:
            check(f'wins: no errors ({p.name})', p.errors, [])
    finally:
        await br.end()
        relay.stop()


# ── Practice ─────────────────────────────────────────────────────────────────

# What practice says at each step, by the step's name, kept from now on as it is written (a step of the made-up players'
# can be over before the test has asked).
COACHED = """(() => {
  const p = document.getElementById('cy-ph-coach');
  window.__said = {};
  const note = () => {
    const v = CY.inspect().v;
    const step = [v.phase, v.round, v.phase === 'vote' ? v.ballot : v.phase === 'draw' ? v.who === CY.inspect().pid : 0].join();
    if (p.textContent && !(step in __said)) __said[step] = p.textContent;
  };
  new MutationObserver(note).observe(p, { childList: true, characterData: true, subtree: true });
  note();
  return 1;
})()"""
# Before a page's scripts: every connection it opens and every page it asks for is counted.
QUIET = """
window.__net = [];
{ const WS = window.WebSocket; window.WebSocket = function (...a) { __net.push('ws ' + a[0]); return new WS(...a); };
  const RT = window.RTCPeerConnection; window.RTCPeerConnection = function (...a) { __net.push('rtc'); return new RT(...a); };
  const f = window.fetch; window.fetch = function (...a) { __net.push('fetch ' + a[0]); return f.apply(this, a); }; }
"""


async def practise(ph, touch, votes, guess, judge=None, look=None):
    """The whole practice, played by hand: votes are the made-up players to vote for, by round and ballot; look() is what
    is to be done at each round's card. Gives what the page said at each step."""
    act = ph.tap_on if touch else ph.click_on
    cards = {}
    for n in (1, 2):
        await ph.until(f"CY.inspect().v && CY.inspect().v.phase === 'reveal' && CY.inspect().v.round === {n}", 8)
        if n == 1:
            await ph.js(COACHED)
        if look:
            await look()
        card = await hold_card(ph, touch)
        cards[f'card {n}'] = card[1]
        await ph.until("CY.inspect().v.phase === 'draw'", 8)
        while await ph.js("CY.inspect().v.phase") == 'draw':
            if await ph.js("CY.inspect().v.who === CY.inspect().pid && !document.getElementById('cy-ph-tools').hidden"):
                await ph.stroke('#cy-ph-board', [(0.3, 0.7), (0.4, 0.75), (0.6, 0.72)], touch=touch)
                await act('#cy-ph-done')
            await asyncio.sleep(0.05)
        for ballot in (1, 2):
            if not await ph.until(f"CY.inspect().v.phase !== 'vote' || (CY.inspect().v.ballot === {ballot} && CY.inspect().screen === 'vote')", 6) or await ph.js("CY.inspect().v.phase") != 'vote':
                break
            await act(f'#cy-vote-practice-{votes[n - 1][ballot - 1]}')
            await act('#cy-ph-voteok')
            await ph.until(f"CY.inspect().v.phase !== 'vote' || CY.inspect().v.ballot !== {ballot}", 10)
        if n == 2:
            await ph.until("CY.inspect().v.phase === 'guess'", 6)
            await ph.type_into('#cy-ph-guessinput', guess)
            await act('#cy-ph-guessgo')
        await ph.until("!['vote', 'guess'].includes(CY.inspect().v.phase)", 8)
        if n == 1 and await ph.js("CY.inspect().v.phase") == 'judge':
            await act('#cy-ph-yes' if judge else '#cy-ph-no')
        await ph.until("CY.inspect().v.phase === 'result' && CY.inspect().screen === 'result'", 8)
        await act('#cy-ph-next')
    await ph.until("CY.inspect().v.phase === 'final' && CY.inspect().screen === 'final'", 6)
    return dict(await ph.js('__said'), **cards)


async def practice():
    """Two rounds with three made-up players: from the start page, from the big screen and by its address."""
    relay = Relay()
    await relay.start()
    br = Browser()
    await br.start()
    try:
        # ── on a phone, from the start page, in Swedish ──
        lang = "\ntry { if (!localStorage.getItem('cyklar.v1')) localStorage.setItem('cyklar.v1', JSON.stringify({ lang: '%s' })); } catch (e) {}\n"
        fast = "document.addEventListener('DOMContentLoaded', () => { CY.test.pace = 0.05; });\n"
        ph = await phone(br, 'practice', touch=True, relay=RELAY, pre=QUIET + lang % 'sv' + fast)
        await ph.go(URL)
        await ph.tap_on('#cy-ph-try')
        check('Practise on your own, on a phone\'s start page: a game with three made-up players, at its cards at once', (await ph.until("typeof CY === 'object' && CY.inspect().role === 'try' && CY.inspect().v && CY.inspect().v.phase === 'reveal'", 10), await ph.js("location.hash"),
              await ph.js("CY.inspect().v.players.map(p => [p.id.startsWith('practice-'), p.name, p.online])")), (True, '#try', [[False, 'Du', True], [True, 'Kim', True], [True, 'Robin', True], [True, 'Alex', True]]))
        await ph.shot('pr1-card')
        sizes = []

        async def at_all_sizes():
            for w, h, side in SIZES:
                await ph.device(w, h, touch=True, landscape=side)
                sizes.append(await ph.js(IN_SIGHT + "('#cy-ph-coach', '#cy-ph-revh', '#cy-ph-card', '#cy-ph-seen')") + [await ph.js(HOLDS)])
            await ph.device(390, 664, touch=True)

        said = await practise(ph, True, [[1, 1], [1, 2]], 'en båt', look=at_all_sizes)
        check('... at every size of phone its words, the round, the card and its button in sight at once, and the card has room for its text, with the word on it and with the bicycle', sizes, [[True] * 5] * 2 * len(SIZES))
        s = await ph.state()
        steps = ['reveal,1,0', 'draw,1,false', 'draw,1,true', 'vote,1,1', 'vote,1,2', 'guess,1,0', 'result,1,0', 'reveal,2,0', 'draw,2,false', 'draw,2,true', 'vote,2,1', 'guess,2,0', 'judge,2,0', 'result,2,0', 'final,2,0']
        check('... played by hand to its end: a few words at each step, and no two the same but for the tie\'s', ([k for k in steps if not said.get(k)], len({said.get(k) for k in steps}) == len(steps)), ([], True))
        check('... in the first round the player knows the word, in the second they are the one out cycling', ('katt' in said['card 1'], 'segelbåt' in said['card 2'], [k for k in said['card 2'].split('\n') if k.strip()][:1] != []), (True, False, True))
        check('... the pictures of both at the end', await ph.until("document.querySelectorAll('#cy-ph-gallery canvas').length === 2", 4), True)
        check('... its buttons: again, and done', await ph.js("['cy-ph-again', 'cy-ph-newplayers'].map((i) => document.getElementById(i).textContent)"), ['Öva igen', 'Klar'])
        await ph.shot('pr2-final')
        check('nothing of it was sent anywhere', await ph.js("__net"), [])
        check('... and nothing is kept: no game, no name and no settings', await ph.js("[localStorage.getItem('cyklar.game.v1'), Object.keys(JSON.parse(localStorage.getItem('cyklar.v1'))), (JSON.parse(localStorage.getItem('cyklar.phone.v1') || '{}')).name || '']"), [None, ['lang'], ''])
        await host_sheet(ph, True)
        check('its sheet has the rules and the way out', await ph.js(HOST_BUTTONS), ['Så spelar ni', 'Avsluta övningen'])
        await ph.tap_on('#cy-hostsheet [data-close]')
        await ph.tap_on('#cy-ph-again')
        check('Practise again: from the beginning', await ph.until("typeof CY === 'object' && CY.inspect().role === 'try' && CY.inspect().v && CY.inspect().v.phase === 'reveal' && CY.inspect().v.round === 1", 10), True)
        await host_sheet(ph, True)
        await ph.tap_on('#cy-host-end')
        check('End the practice: back at the start page', (await ph.until("typeof CY === 'object' && CY.inspect().screen === 'start'", 10), await ph.js("location.hash")), (True, ''))
        check('practice on a phone: no errors', ph.errors, [])

        # ── from the big screen, in a tab of its own ──
        tv = await big_screen(br, relay=RELAY)
        await tv.click_on('#cy-trybtn')
        tid = None
        for _ in range(int(40 * PATIENCE)):
            infos = (await br.b.call('Target.getTargets'))['targetInfos']
            tid = next((t['targetId'] for t in infos if t['type'] == 'page' and t.get('browserContextId') == tv.ctx and t['url'].endswith('#try')), None)
            if tid:
                break
            await asyncio.sleep(0.1)
        check('Practise on your own, in the big screen\'s waiting room: another tab', bool(tid), True)
        ws = await websockets.connect(f"ws://127.0.0.1:{CDP}/devtools/page/{tid}", **WIRE)
        tab = Page(ws, tid, tv.ctx)
        tab.name = 'practice, a tab'
        asyncio.ensure_future(tab.pump())
        await tab.call('Runtime.enable')
        await tab.call('Page.enable')
        br.pages.append(tab)
        await tab.device(1280, 800, dpr=1)
        check('... on a computer too, in the language of the big screen, with a mouse', (await tab.until("CY.inspect().role === 'try' && CY.inspect().v && CY.inspect().v.phase === 'reveal'", 10), await tab.js("CY.inspect().v.players[0].name")), (True, 'You'))
        frame = "(r => [r.width <= 440, r.left > 300, r.bottom <= innerHeight])(document.getElementById('cy-ph').getBoundingClientRect())"
        check('... in a frame of a phone\'s size', await tab.js(frame), [True] * 3)
        check('the big screen is as it was, with its room open', (await tv.js("[CY.inspect().phase, CY.inspect().players.length]"), bool(await tv.js("CY.inspect().room"))), (['lobby', 0], True))
        await tab.js("(CY.test.pace = 0.05, 1)")
        said = await practise(tab, False, [[3], [2, 1]], 'sailboat')
        s = await tab.state()
        mine = next(p for p in s['v']['standings'] if not p['id'].startswith('practice-'))
        check('... the player who saw the first cyclist, was not seen by the others and knew the word has won', (mine['place'], mine['score']), (1, 5))
        check('practice in a tab: no errors', tab.errors, [])
        await tab.js("(setTimeout(() => document.getElementById('cy-ph-newplayers').click(), 900), 1)")
        gone = False
        for _ in range(int(40 * PATIENCE)):
            if tid not in [t['targetId'] for t in (await br.b.call('Target.getTargets'))['targetInfos']]:
                gone = True
                break
            await asyncio.sleep(0.1)
        check('Done: the tab is closed, and the big screen is in front again', gone, True)
        br.pages.remove(tab)
        p = await join_room(br, await tv.js("CY.inspect().room"), 'Ada')
        check('with a player in, the big screen offers no practice any more', await tv.until("document.getElementById('cy-tryline').hidden", 4), True)
        for q in (tv, p):
            check(f'practice beside a room: no errors ({q.name})', q.errors, [])

        # ── the made-up players keep to their part ──
        ph = await phone(br, 'stopped', relay=RELAY, pre=lang % 'en' + fast)
        await ph.go(URL + '#try')
        await ph.until("CY.inspect().v && CY.inspect().v.phase === 'reveal'", 10)
        await ph.js(SAY % json.dumps({'t': 'host', 'do': 'end'}))
        check('practice has no waiting room to go back to: ended as a game is, it leaves the page as it opens plainly', (await ph.until("typeof CY === 'object' && CY.inspect().screen === 'start'", 10), await ph.js("location.hash")), (True, ''))
        await ph.go(URL + '#try')
        await ph.until("typeof CY === 'object' && CY.inspect().role === 'try'", 10)
        for w, h, side in SIZES:
            await ph.device(w, h, touch=True, landscape=side)
            await ph.reload()
            await ph.until("CY.inspect().v && CY.inspect().v.phase === 'reveal' && CY.inspect().screen === 'reveal'", 10)
            over = await ph.js("((c) => [c.scrollHeight > c.clientHeight + 1, document.documentElement.scrollWidth > innerWidth])(document.getElementById('cy-ph-coach'))")
            check(f'practice at {w} x {h}: its words whole, and in sight with the round, the card and its button', (over, await ph.js(IN_SIGHT + "('#cy-ph-coach', '#cy-ph-revh', '#cy-ph-card', '#cy-ph-seen')")), ([False, False], [True] * 4))
        check('practice at all sizes: no errors', ph.errors, [])
    finally:
        await br.end()
        relay.stop()


# ── The start page, and the ways in ──────────────────────────────────────────

async def front():
    """What a phone can choose to be, the same on any device, and what a link to the game is shown with."""
    relay = Relay()
    await relay.start()
    br = Browser()
    await br.start()
    try:
        ph = await phone(br, 'start page', touch=True, relay=RELAY)
        await ph.go(URL)
        await ph.until("CY.inspect().screen === 'start'", 6)
        check('a phone that opens the page plainly has the choices, and Help and practice', await ph.js("[...document.querySelectorAll('.cy-ph-screen[data-screen=\"start\"] button')].filter(b => b.getClientRects().length).map(b => b.id || b.textContent)"),
              ['cy-ph-codego', 'cy-ph-pocket', 'cy-ph-astv', 'cy-ph-help0', 'cy-ph-try'])
        await fits(ph, 'start', ['#cy-ph-code', '#cy-ph-pocket', '#cy-ph-astv', '#cy-ph-help0', '#cy-ph-try'], 'start page')
        await ph.tap_on('#cy-ph-help0')
        check('... Help opens there', await ph.until("document.getElementById('cy-help').open", 3), True)
        heads = "[...document.querySelectorAll('#cy-help-body h3')].map(h => h.textContent)"
        parts = "[...document.querySelectorAll('.cy-help-list button')].map(b => b.textContent)"
        check('... with its parts listed at the top', (await ph.js(parts) == await ph.js(heads), len(await ph.js(heads)) > 10), (True, True))
        k = (await ph.js(heads)).index('If something goes wrong')
        await ph.tap_on(f'.cy-help-list li:nth-child({k + 1}) button')
        check('... each a way to that part, which gets the keyboard', (await ph.until("document.activeElement.textContent === 'If something goes wrong'", 3), -1 < await ph.js("document.activeElement.getBoundingClientRect().top - document.getElementById('cy-help-body').getBoundingClientRect().top") < 60), (True, True))
        await ph.key('Escape')

        # on a computer the page is the big screen; where a finger can draw, that device can join a game itself
        tv = await big_screen(br, relay=RELAY)
        there = SHOWN + "('cy-hereline')"
        check('a computer with a mouse is the big screen, and is not asked to join as a player', (await tv.js("CY.inspect().role"), await tv.js(there), await tv.js(SHOWN + "('cy-tryline')")), ('tv', False, True))
        pad = await phone(br, 'a tablet', w=1024, h=768, touch=True, relay=RELAY)
        await pad.go(URL)
        await pad.until("CY.inspect().room", 10)
        check('a tablet with a finger to draw with is the big screen too, and says how to join a game from it', (await pad.js("CY.inspect().role"), await pad.js(there)), ('tv', True))
        await pad.tap_on('#cy-herebtn')
        check('... to the same choices as on a phone', (await pad.until("typeof CY === 'object' && CY.inspect().screen === 'start'", 8), await pad.js("location.hash")), (True, '#start'))
        code = await tv.js("CY.inspect().room")
        await pad.type_into('#cy-ph-code', code)
        await pad.tap_on('#cy-ph-codego')
        await pad.until("CY.inspect().connected && CY.inspect().v", 10)
        check('... where the code of a game lets it in', (await named(pad, 'Ida', True), await tv.until("CY.inspect().players.filter(p => p.name === 'Ida').length === 1", 5)), (True, True))
        comp = await phone(br, 'a computer', w=1280, h=800, relay=RELAY)
        await comp.go(URL + '#start')
        check('the address with #start gives them on a computer as well', await comp.until("CY.inspect().screen === 'start'", 6), True)

        # with no relay a phone has no code to type
        alone = await phone(br, 'no relay', touch=True)
        await alone.go(URL)
        await alone.until("CY.inspect().screen === 'start'", 6)
        check('on a site with no relay a phone is told to scan the code of a game', (await alone.js(SHOWN + "('cy-ph-joinnote')"), await alone.js(SHOWN + "('cy-ph-code')")), (True, False))

        # what a link to the game is shown with
        for where in ('cyklar.html', 'cyklar/index.html'):
            html = urllib.request.urlopen(f'{ORIGIN}/{where}').read().decode()
            tags = dict(re.findall(r'<meta (?:property|name)="((?:og|twitter):[\w:]+)" content="([^"]*)">', html))
            pic = tags.get('og:image', '')
            size = await comp.js("new Promise((ok) => { const i = new Image(); i.onload = () => ok([i.naturalWidth, i.naturalHeight]); i.onerror = () => ok(null); i.src = %s; })" % json.dumps(pic.replace('https://kvotab.se', ORIGIN)))
            check(f'{where} has a picture and words for whoever is sent a link to it, and the picture is there, of the size told', (size == [int(tags.get('og:image:width', 0)), int(tags.get('og:image:height', 0))], size, tags.get('twitter:card'), all(tags.get(k) for k in ('og:title', 'og:description', 'og:url', 'og:image:alt'))),
                  (True, [1200, 630], 'summary_large_image', True))
        for p in (ph, tv, pad, comp, alone):
            check(f'the start page: no errors ({p.name})', p.errors, [])
    finally:
        await br.end()
        relay.stop()


# ── What goes wrong ──────────────────────────────────────────────────────────

OOPS = "((e) => e.hidden ? '' : e.querySelector('p').textContent)(document.getElementById('cy-oops'))"


async def faults():
    """A fault in the page's own scripts, a script that is missing, and a picture that can not be saved."""
    relay = Relay()
    await relay.start()
    br = Browser()
    await br.start()
    try:
        tv, code, phones, touch = await room_table(br, ['Ada', 'Bo', 'Cecilia'], timer=0)
        # what is not the game's is no concern of its players
        await tv.js("(window.dispatchEvent(new ErrorEvent('error', { message: 'x', filename: 'chrome-extension://abc/inject.js' })), window.dispatchEvent(new ErrorEvent('error', { message: 'Script error.', filename: '' })), 1)")
        check('a fault in something else in the page, an extension of the browser\'s say, is not told of', await tv.js(OOPS), '')
        await tv.js("(CY.test.fault(), 1)")
        check('a fault in the game\'s own scripts that no one foresaw: the page says so, and what to do', (await tv.until(OOPS + " !== ''", 3), await tv.js(OOPS)), (True, 'Something went wrong in the page. If it does not go on, load it again.'))
        check('... to one who does not see it too, with both its buttons within reach', (await tv.js("document.getElementById('cy-oops').getAttribute('role')"), await tv.reachable('#cy-oops-go'), await tv.reachable('#cy-oops-no')), ('alert', True, True))
        await tv.shot('fa1-oops')
        await tv.click_on('#cy-oops-no')
        await tv.js("(CY.test.fault(), new Promise((ok) => setTimeout(ok, 100)))")
        check('... once: closed, it does not come again for the next', await tv.js(OOPS), '')
        check('(the site\'s own banner, in the words of a program, is not shown here)', await tv.js("[...document.querySelectorAll('.failure-banner')].filter(e => e.getClientRects().length).length"), 0)
        await tv.click_on('#cy-start')
        check('the game goes on all the same', await deal_in(tv, phones, touch), True)
        bo = phones[1]
        await bo.js("(CY.test.fault(), 1)")
        check('on a player\'s phone it says that their place is kept', (await bo.until(OOPS + " !== ''", 3), await bo.js(OOPS)), (True, 'Something went wrong in the page. If it does not go on, load it again: you keep your place and your points.'))
        await bo.shot('fa2-oops-phone')
        await bo.js("(window.__before = 1, 1)")
        await bo.tap_on('#cy-oops-go')
        check('... Load the page again: so it is', (await bo.until("!window.__before && typeof CY === 'object' && CY.inspect().connected && CY.inspect().screen === 'board'", 12), await tv.js("CY.inspect().players.length")), (True, 3))
        await tv.until(f"{KEPT}.match.phase === 'draw'", 5)
        await tv.reload()
        await tv.until(ASKED, 6)
        await tv.click_on('#cy-back-go')
        await tv.until("CY.inspect().phase === 'draw' && CY.inspect().written", 5)
        await tv.js("(CY.test.fault(), 1)")
        check('... and on the big screen in the middle of a game, that the game is kept', (await tv.until(OOPS + " !== ''", 3), await tv.js(OOPS)), (True, 'Something went wrong in the page. If the game does not go on, load the page again and choose “Go on”: the game is kept.'))
        for p in [tv] + phones:
            p.errors = [e for e in p.errors if not re.search(r'a fault made by a test|inject\.js|Script error\.', e)]
            check(f'faults: no others ({p.name})', p.errors, [])
        for p in phones:
            await br.close(p)
        await br.close(tv)

        # ── a file of the page's that does not come ──
        for miss, starts in (('cyklar-words.js', False), ('cyklar-practice.js', False), ('cyklar.js', False), ('site.js', True)):
            for lang, text in (('en', 'The page did not load completely'), ('sv', 'Sidan laddades inte helt')):
                p = await phone(br, f'without {miss}', w=1200, h=800, relay=RELAY, pre="\ntry { localStorage.setItem('cyklar.v1', JSON.stringify({ lang: '%s' })); } catch (e) {}" % lang)
                await p.call('Network.enable')
                await p.call('Network.setBlockedURLs', {'urls': ['*/' + miss + '*']})
                await p.call('Page.navigate', {'url': URL})
                await p.until("document.readyState === 'complete' && " + (OOPS + " !== ''" if not starts else "typeof CY === 'object' && !!CY.inspect().role"), 10)
                said = await p.js(OOPS)
                if starts:
                    check(f'without {miss} ({lang}), which is the site\'s and not the game\'s, the game goes', (said, await p.js("CY.inspect().role")), ('', 'tv'))
                else:
                    check(f'without {miss} ({lang}) the page says that it is not whole, and has a button for another try', (said.startswith(text) or said, await p.reachable('#cy-oops-go')), (True, True))
                await br.close(p)

        # ── a picture that can not be saved ──
        ph = await phone(br, 'saving', touch=True, relay=RELAY, pre="document.addEventListener('DOMContentLoaded', () => { CY.test.pace = 0.05; });\n")
        await ph.go(URL + '#try')
        await practise(ph, True, [[3], [2]], 'yacht')
        await ph.js("(window.__files = [], HTMLAnchorElement.prototype.click = function () { __files.push(this.download); }, 1)")
        label = "document.getElementById('cy-ph-savepics').textContent"

        async def save(what, setup, want):
            await ph.js(f"((() => {{ {setup} }})(), __files.length = 0, __sent.length = 0, 1)")
            await ph.tap_on('#cy-ph-savepics')
            ok = await ph.until(want, 4)
            check(what, (ok, await ph.js("[__files, __sent.length, " + label + "]") if not ok else True), (True, True))

        await save('Save the pictures, on a phone that can hand them on: to its own sheet', "__shareTo()", "__sent.length === 1 && !__files.length && " + label + " === 'Save the pictures'")
        await save('... put away there: no file instead, and nothing amiss', "navigator.share = async () => { window.__put = 1; throw new DOMException('x', 'AbortError'); };", "window.__put === 1 && !__files.length && " + label + " === 'Save the pictures'")
        await save('... a sheet that will not take them: a file', "navigator.share = async () => { throw new DOMException('x', 'NotAllowedError'); };", "__files.join() === 'ute-och-cyklar.png'")
        await save('... no picture made of them: the button says so', "window.__canShare = false; window.__blob = HTMLCanvasElement.prototype.toBlob; HTMLCanvasElement.prototype.toBlob = function (f) { f(null); };", label + " === 'Not saved' && !__files.length")
        check('... for a moment', await ph.until(label + " === 'Save the pictures'", 6), True)
        await save('... no room for the file: the same', "HTMLCanvasElement.prototype.toBlob = window.__blob; URL.createObjectURL = () => { throw new Error('none'); };", label + " === 'Not saved' && !__files.length")
        check('... and the game goes on without a word of a fault', (await ph.js(OOPS), [e[:14] for e in ph.errors]), ('', ['[savePictures]'] * 2))
    finally:
        await br.end()
        relay.stop()


# ── What a screen reader is told ─────────────────────────────────────────────

AT = "((e) => [e.tagName, e.textContent.trim()])(document.activeElement)"


async def told():
    """On a phone each new screen's heading gets the keyboard where the last had it; and what changes on one that stays is said."""
    relay = Relay()
    await relay.start()
    br = Browser()
    await br.start()
    try:
        tv, code, phones, touch = await room_table(br, ['Ada', 'Bo', 'Cecilia', 'Dan'], timer=60)
        bo = phones[1]
        say = TEXT + "('cy-ph-say')"
        check('what is said has a place of its own, which speaks when it can', await bo.js("((e) => [e.getAttribute('aria-live'), getComputedStyle(e).position])(document.getElementById('cy-ph-say'))"), ['polite', 'absolute'])
        await tv.click_on('#cy-start')
        got = [(await bo.until("CY.inspect().screen === 'reveal'", 5) and await bo.until("document.activeElement !== document.body", 3), (await bo.js(AT))[0])]
        await deal_in(tv, phones, touch)
        s = await tv.state()
        ph_of, order = by_id(s, phones), s['cur']['order']
        if ph_of[s['cur']['cyclist']] is bo:
            bo = phones[0]   # (it is the others who judge the guess, at the end)
        got.append((await bo.until("CY.inspect().screen === 'board' && document.activeElement.id === 'cy-ph-turn'", 5), (await bo.js(AT))[1] != ''))
        check('a new screen\'s heading has the keyboard: the card, and whose turn it is', got, [(True, 'H2'), (True, True)])
        await tv.click_on('#cy-pausebtn')
        check('the clock stopped is said', await bo.until(say + " === 'Paused'", 4), True)
        await tv.click_on('#cy-pausebtn')
        check('... and no more when it goes', await bo.until(say + " === ''", 4), True)
        await draw_all(tv, phones, touch)
        await bo.until("CY.inspect().screen === 'vote'", 5)
        check('the votes: at the question', (await bo.until("document.activeElement.closest('.cy-ph-screen') && document.activeElement.closest('.cy-ph-screen').dataset.screen === 'vote'", 4), (await bo.js(AT))[0] in ('H2', 'P')), (True, True))
        ids = list(ph_of)
        for k, pid in enumerate(ids):   # two votes each for the first two
            await vote_for(ph_of[pid], ids[1] if k in (0, 2) else ids[0], touch)
        await tv.until("CY.inspect().cur.ballot === 2", 4)
        check('a second ballot is said, on a screen that is otherwise the same', (await bo.until(say + " !== ''", 4), await bo.js(say) == await bo.js(TEXT + "('cy-ph-votelead')")), (True, True))
        # a dialog that is open keeps the keyboard, whatever goes on under it
        await bo.tap_on('#cy-ph-hostbtn')
        await bo.until("document.getElementById('cy-hostsheet').open", 3)
        await tv.click_on('#cy-skip')
        await bo.until("CY.inspect().screen === 'guess'", 4)
        await asyncio.sleep(0.3)   # (that nothing takes it is what is tried)
        check('with a dialog open the keyboard stays in it as the game goes on', await bo.js("!!document.activeElement.closest('#cy-hostsheet')"), True)
        head = "((s) => s.querySelector('.cy-ph-title, .cy-ph-h, .cy-ph-turn').textContent)(document.querySelector('.cy-ph-screen:not([hidden])'))"
        await bo.tap_on('#cy-hostsheet [data-close]')
        check('... closed: the keyboard is at the button that opened it, and the screen that came meanwhile is said', (await bo.until(say + " !== ''", 4), await bo.js(say), await bo.js("document.activeElement.id")), (True, await bo.js(head), 'cy-ph-hostbtn'))
        s = await tv.state()
        cyc = s['cur']['cyclist']
        await ph_of[cyc].type_into('#cy-ph-guessinput', 'zzz')
        was = await bo.js(say)
        await press(ph_of[cyc], '#cy-ph-guessgo', touch)
        check('at a button in the top line the keyboard stays as the next screen comes, and that is said', (await bo.until(f"CY.inspect().screen === 'judge' && {say} === {head}", 4), await bo.js("document.activeElement.id"), await bo.js(say) != was), (True, 'cy-ph-hostbtn', True))
        for p in [tv] + phones:
            check(f'what is said: no errors ({p.name})', p.errors, [])
    finally:
        await br.end()
        relay.stop()


# ── What a search of the whole game for faults found, in January 2027 ────────

def wander(seed, n, step=0.02):
    """A line as a hand draws it, along no edge of the paper: n points in fractions of its size, for a seed the same each time."""
    rnd = random.Random(seed)
    a, x, y = rnd.random() * 2 * math.pi, 0.5, 0.5
    pts = [(x, y)]
    while len(pts) < n:
        a += (rnd.random() - 0.5) * 0.9
        u, v = x + step * math.cos(a), y + step * math.sin(a)
        if not (0.06 < u < 0.94 and 0.06 < v < 0.94):
            a += 2.2
            continue
        x, y = u, v
        pts.append((x, y))
    return pts


async def spent():
    """The ink used up by lines as hands draw them: the turn ends by itself, as the phone says that it does."""
    relay = Relay()
    await relay.start()
    br = Browser()
    await br.start()
    try:
        tv, code, phones, touch = await room_table(br, ['Ada', 'Bo', 'Cecilia'], ink='little', turns=3)
        await tv.click_on('#cy-start')
        await deal_in(tv, phones, touch)
        ph_of = by_id(await tv.state(), phones)

        async def drawer():
            ph = ph_of[await tv.js("CY.inspect().cur.who")]
            await ph.until("CY.inspect().screen === 'board' && !document.getElementById('cy-ph-tools').hidden", 6)
            return ph

        ph = await drawer()
        await ph.stroke('#cy-ph-board', wander(3, 12), touch=touch[ph.name])
        await tv.until("CY.inspect().cur.strokes === 1", 4)
        await press(ph, '#cy-ph-undo', touch)
        await tv.until("CY.inspect().cur.strokes === 0", 4)
        check('a line taken back: all of its ink is there again, on the phone and in the game', (await ph.js("CY.inspect().ink === CY.inspect().v.inkFull"), await tv.js("CY.inspect().cur.ink === CY.test.tv().m.cur.inkFull")), (True, True))
        got = []
        for turn in range(6):
            ph = await drawer()
            await ph.stroke('#cy-ph-board', wander(40 + turn, 45), touch=touch[ph.name], pause=0.004)
            said = await ph.js(TEXT + "('cy-ph-turn')")
            over = await tv.until(f"CY.inspect().cur.turn === {turn + 1}", 2)
            got.append((said, over))
            if not over:
                await press(ph, '#cy-ph-done', touch)
                await tv.until(f"CY.inspect().cur.turn === {turn + 1}", 4)
        check('six turns of lines as hands draw them, each until there is no ink left: the phone says that the turn ends, and it does', got, [('Out of ink: the turn ends.', True)] * 6)
        ph = await drawer()
        x, y = await finger_down(ph, wander(60, 45), touch[ph.name], pause=0.004)
        await tv.until("CY.inspect().cur.ink < 1", 4)
        await ph.js("(CY.test.ph().relay.ws.close(), 1)")
        check('the contact gone as the last of the ink is drawn, the finger still on the glass: the turn ends all the same', await tv.until("CY.inspect().cur.turn === 7", 4), True)
        await ph.release(x, y, touch[ph.name])
        check('... and that phone is back, looking on as the next one draws', (await ph.until("CY.inspect().connected && !CY.inspect().away && !document.getElementById('cy-ph-watch').hidden", 8), await tv.js("CY.inspect().players.every(p => p.online)")), (True, True))
        for p in [tv] + phones:
            check(f'the ink used up: no errors ({p.name})', p.errors, [])
    finally:
        await br.end()
        relay.stop()


# The phone's connection dead, and neither side aware of it: nothing that is sent arrives. (Left to themselves the phone
# finds out in some ten seconds and the big screen in fourteen, which a busy computer can take to press two buttons: the
# phone asks no more by itself, and the big screen is made to wait.)
DEAF = "((r) => { r.ws.send = () => {}; clearInterval(r.timer); return 1; })(CY.test.ph().relay)"
PATIENT = "(CY.test.tv().relay.quietMs = 1e9, 1)"
# ... and noticed.
CUT = "(CY.test.ph().relay.cut(), 1)"
# What the game says to this phone arrives so many milliseconds late.
SLOW = "((l) => { const f = l.onmessage; l.onmessage = (m) => setTimeout(() => f(m), %d); return 1; })(CY.test.ph().link)"
NAMES = "CY.inspect().players.map(p => p.name)"
NAMED = "[" + SHOWN + "('cy-ph-hostbtn'), document.getElementById('cy-ph-name').textContent]"


async def naming():
    """Who one is: still being written as the game begins, said into a dead connection, or faster than the game answers; and names of signs that are no letters."""
    relay = Relay()
    await relay.start()
    br = Browser()
    await br.start()
    try:
        # ── the game begins meanwhile ──
        tv, code, phones, touch = await room_table(br, ['Ada', 'Bo', 'Cecilia'])
        ada, bo, cecilia = phones
        dan = await join_room(br, code, 'Dan', ready=False)
        await dan.stroke('#cy-ph-face', [(0.3, 0.3), (0.5, 0.6), (0.7, 0.3)])
        await dan.type_into('#cy-ph-nameinput', 'Dan')
        eva = await join_room(br, code, 'Eva', ready=False)
        await press(bo, '#cy-ph-edit', touch)
        await bo.type_into('#cy-ph-nameinput', 'Bosse')
        check('two are still choosing a name, and one is changing theirs', [await p.js("CY.inspect().screen") for p in (bo, dan, eva)], ['profile'] * 3)
        await tv.click_on('#cy-start')
        want = ['Ada', 'Bosse', 'Cecilia', 'Dan', 'Player 5']
        check('the game begins: what they had written by then is their name, and who had written nothing has a number', (await tv.until(f"{NAMES}.join() === {json.dumps(','.join(want))}", 4), await tv.js(NAMES)), (True, want))
        check('... what they had drawn is their face', await tv.js("CY.inspect().players.map(p => !!CY.test.tv().avatars[p.id])"), [False, False, False, True, False])
        five = phones + [dan, eva]
        await everyone_sees(five, "CY.inspect().screen === 'reveal'", 5)
        check('... and every phone has its button for the game, and its name, at the top', (await everyone_sees(five, f"{NAMED}[0]", 3), [await p.js(NAMED) for p in five]), (True, [[True, n] for n in want]))
        await host_sheet(eva)
        check('... behind it, the way out', (await eva.js(HOST_BUTTONS))[-1:], ['Leave the game'])
        for p in [tv] + five:
            check(f'named as the game begins: no errors ({p.name})', p.errors, [])
        for p in [tv] + five:
            await br.close(p)

        # ── into a connection that is dead ──
        tv, code, phones, touch = await room_table(br, ['Ada', 'Bo'])
        ada, bo = phones
        cecilia = await join_room(br, code, 'Cecilia', ready=False)
        pid = await cecilia.js("CY.inspect().pid")
        await cecilia.type_into('#cy-ph-nameinput', 'Cecilia')
        await cecilia.stroke('#cy-ph-face', [(0.3, 0.3), (0.5, 0.6), (0.7, 0.3)])
        await tv.js(PATIENT)
        await cecilia.js(DEAF)
        await cecilia.click_on('#cy-ph-colours button:nth-of-type(6)')
        pink = await cecilia.js("document.querySelector('#cy-ph-colours button:nth-of-type(6)').dataset.c")
        await cecilia.click_on('#cy-ph-ready')
        check('I\'m ready, into a connection that is dead and not yet known to be: nothing has come to the game', (await cecilia.js("CY.inspect().screen"), await tv.js(NAMES)), ('wait', ['Ada', 'Bo', '']))
        await cecilia.js(CUT)
        me = f"((p) => [p.name, p.color, !!CY.test.tv().avatars[p.id]])(CY.inspect().players.find(p => p.id === {json.dumps(pid)}))"
        check('... in contact again: the game knows their name, their colour and their face', (await tv.until(f"{me}[0] !== ''", 8), await tv.js(me)), (True, ['Cecilia', pink, True]))
        await press(bo, '#cy-ph-edit', touch)
        await bo.type_into('#cy-ph-nameinput', 'Bosse')
        await bo.js(DEAF)
        await press(bo, '#cy-ph-ready', touch)
        await bo.js(CUT)
        check('a name changed into one: the same', (await tv.until(f"{NAMES}.includes('Bosse')", 8), await tv.js(NAMES)), (True, ['Ada', 'Bosse', 'Cecilia']))

        # ── faster than the game answers ──
        dan = await join_room(br, code, 'Dan', ready=False)
        await dan.type_into('#cy-ph-nameinput', 'Dan')
        await dan.js(SLOW % 500)
        b = '#cy-ph-colours button:nth-of-type(9)'
        await dan.click_on(b)
        at_once = await dan.js(f"document.querySelector('{b}').getAttribute('aria-checked')")
        await dan.click_on('#cy-ph-ready')
        ninth = await dan.js(f"document.querySelector('{b}').dataset.c")
        check('a colour chosen, and I\'m ready at once, on a slow connection: it is marked as chosen, and is theirs',
              (at_once, await tv.until(f"{NAMES}.includes('Dan')", 4), await tv.js("CY.inspect().players.find(p => p.name === 'Dan').color") == ninth, await dan.until(f"CY.inspect().v.players.some(p => p.name === 'Dan' && p.color === '{ninth}')", 4)), ('true', True, True, True))
        # two want the same one: the second, whose phone has not heard of it yet, keeps the one they had, and sees that
        eva = await join_room(br, code, 'Eva', ready=False)
        fia = await join_room(br, code, 'Fia', ready=False)
        b = '#cy-ph-colours button:nth-of-type(8)'
        marked = "((b) => b && b.dataset.c)(document.querySelector('#cy-ph-colours button[aria-checked=\"true\"]'))"
        had = await fia.js(marked)
        await fia.js(SLOW % 2500)
        await eva.click_on(b)
        await tv.until(f"CY.inspect().players.some(p => p.color === {json.dumps(await eva.js(marked))})", 3)
        await fia.click_on(b)
        eighth = await fia.js(marked)
        check('a colour that someone else took a moment ago: the one they had is still theirs, and is the one marked once that is known', (eighth != had, await fia.until(f"{marked} === {json.dumps(had)}", 6), await tv.js(f"CY.inspect().players.find(p => p.id === {json.dumps(await fia.js('CY.inspect().pid'))}).color") == had), (True, True, True))
        for p in [tv, ada, bo, cecilia, dan, eva, fia]:
            check(f'named in a hurry: no errors ({p.name})', p.errors, [])
        for p in [tv, ada, bo, cecilia, dan, eva, fia]:
            await br.close(p)

        # ── no letters ──
        tv, code, phones, touch = await room_table(br, ['🐸 Pär', '🇸🇪Eva', 'åsa'])
        first = "(sel => [...document.querySelectorAll(sel + ' .cy-initial')].map(e => e.textContent))"
        check('a name that begins with a picture has that as its sign, whole, on the big screen and on the phones', (await tv.js(first + "('#cy-plist')"), await phones[2].js(first + "('#cy-ph-plist')")), (['🐸', '🇸🇪', 'Å'],) * 2)
        await tv.shot('fd1-signs')
        for p in [tv] + phones:
            check(f'names with pictures: no errors ({p.name})', p.errors, [])
    finally:
        await br.end()
        relay.stop()


# A face drawn on a phone in so many lines of so many points, which come a hundred at a time, as from a pen with a quick
# hand. Gives the two ends of each line.
SCRAWL = """((lines, each) => {
  const c = document.getElementById('cy-ph-face'), r = c.getBoundingClientRect(), out = [];
  const ev = (t, [x, y], all) => new PointerEvent(t, { pointerId: 7, isPrimary: true, bubbles: true, cancelable: true, clientX: r.left + x * r.width, clientY: r.top + y * r.height, coalescedEvents: all || [] });
  for (let k = 0; k < lines; k++) {
    const y = 0.15 + 0.7 * k / Math.max(1, lines - 1), pts = [];
    for (let i = 0; i < each; i++) pts.push([0.2 + 0.6 * ((i %% 60) / 60), y + 0.01 * (i %% 2)]);
    c.dispatchEvent(ev('pointerdown', pts[0]));
    for (let i = 1; i < each; i += 100) {
      const some = pts.slice(i, i + 100);
      c.dispatchEvent(ev('pointermove', some[some.length - 1], some.map((p) => ev('pointermove', p))));
    }
    c.dispatchEvent(ev('pointerup', pts[each - 1]));
    out.push([...pts[0], ...pts[each - 1]].map((v) => Math.round(v * 1000)).join());
  }
  return out;
})(%d, %d)"""
# The two ends of each line of a face, on the big screen.
FACE_ENDS = "((a) => a && a.map((s) => [s[0], s[1], s[s.length - 2], s[s.length - 1]].join()))(CY.test.tv().avatars[%s])"


async def faces():
    """A face drawn with care: all of it is seen by the others, however long it took, and it never keeps its phone out of the game."""
    relay = Relay()
    await relay.start()
    br = Browser()
    await br.start()
    try:
        tv = await big_screen(br, relay=RELAY, settings=SETTINGS)
        code = await tv.js("CY.inspect().room")
        pages = [tv]
        for name, lines, each in (('Ada', 12, 200), ('Bo', 90, 12), ('Cecilia', 20, 1000)):
            ph = await join_room(br, code, name, ready=False)
            pages.append(ph)
            drew = await ph.js(SCRAWL % (lines, each))
            await ph.type_into('#cy-ph-nameinput', name)
            await ph.click_on('#cy-ph-ready')
            pid = json.dumps(await ph.js("CY.inspect().pid"))
            there = await tv.until(f"{NAMES}.includes('{name}') && CY.test.tv().avatars[{pid}]", 5)
            check(f'a face of {lines} lines and {lines * each} points: every line of it is on the big screen, from its one end to its other', (there, await tv.js(FACE_ENDS % pid) == drew), (True, True))
            check('... and the phone is in the waiting room', await ph.js("[CY.inspect().screen, CY.inspect().connected]"), ['wait', True])
        await ph.reload()
        check('the phone with the longest opens its page again: in, and its face is there', (await ph.until("CY.inspect().connected && CY.inspect().v", 8), await tv.until(f"CY.inspect().players.every(p => p.online) && !!CY.test.tv().avatars[{pid}]", 5)), (True, True))

        # one kept by an earlier version of the page, which thinned nothing
        old = await phone(br, 'Dan', relay=RELAY, pre="""
try { localStorage.setItem('cyklar.phone.v1', JSON.stringify({ pid: 'dan-of-old', name: 'Dan', color: '', words: null,
  avatar: [...Array(20)].map((_, k) => [...Array(2000)].map((_, i) => (i % 2 ? 100 + k * 40 + i % 9 : 100 + (i * 7) % 800))) })); } catch (e) {}
""")
        pages.append(old)
        await old.go(URL + '#r=' + code)
        check('a phone that has kept a face longer than the way to the game can take: in all the same, and with it', (await old.until("CY.inspect().connected && CY.inspect().v", 8), await tv.until("(CY.test.tv().avatars['dan-of-old'] || []).length === 20", 5)), (True, True))

        # as full as it gets
        full = await join_room(br, code, 'Eva', ready=False)
        pages.append(full)
        note = SHOWN + "('cy-ph-facenote')"
        for _ in range(16):   # (fifty at a time: every line of them is drawn anew at each, which takes its time)
            await full.js(SCRAWL % (50, 2))
        before = await full.js(note)
        await full.js(SCRAWL % (1, 2))
        check('more lines than a face has room for: the phone says so, and draws no more', (before, await full.js(note), await full.js(TEXT + "('cy-ph-facenote')"), await full.js("CY.test.ph().face.length")), (False, True, 'There is no room for more. Clear it to draw again.', 800))
        await full.shot('fd2-face-full')
        await full.click_on('#cy-ph-faceclear')
        await full.js(SCRAWL % (1, 2))
        check('... cleared: it draws again, and the note is gone', (await full.js(note), await full.js("CY.test.ph().face.length")), (False, 1))
        for p in pages:
            check(f'long faces: no errors ({p.name})', p.errors, [])
    finally:
        await br.end()
        relay.stop()


# The big screen's note with a round's result, and the match's end: the sentence that says why there is no other round, and the button.
WHY_TV = "((e) => e && e.textContent)(document.querySelector('.cy-result-ends'))"
EARLY_TV = "((e) => e && e.textContent)(document.querySelector('.cy-final-early'))"


def plain(word):
    """A word in capitals, without its accents, as some write it."""
    return ''.join(c for c in unicodedata.normalize('NFD', word.upper()) if not unicodedata.combining(c))


async def lastround():
    """A match that ends before its last round, said on the button that ends it and at its end; the settings open as a phone begins the game; words in another alphabet."""
    relay = Relay()
    await relay.start()
    br = Browser()
    await br.start()
    try:
        # ── the settings open on the big screen ──
        tv, code, phones, touch = await room_table(br, ['Ada', 'Bo', 'Cecilia', 'Dan'])
        ada, bo, cecilia, dan = phones
        await tv.click_on('#cy-setbtn2')
        await tv.until("document.getElementById('cy-settings').open", 3)
        for name, value in (('rounds', '8'), ('ink', 'lots')):
            await tv.click_on(f'#cy-settings input[name="cy-{name}"][value="{value}"]')
        await press(ada, '#cy-ph-start', touch)
        check('the first player starts the game from the phone as the settings are open on the big screen: what is chosen there counts, and the box is gone',
              (await tv.until("CY.inspect().phase === 'reveal'", 5), await tv.js("document.getElementById('cy-settings').open"), await tv.js("((s) => [s.rounds, s.ink])(CY.test.tv().m.settings)"), await tv.js("((s) => [s.rounds, s.ink])(CY.test.tv().settings)")), (True, False, [8, 'lots'], [8, 'lots']))
        check('... and is kept for the next time', await tv.js("((s) => [s.rounds, s.ink])(JSON.parse(localStorage.getItem('cyklar.v1')).settings)"), [8, 'lots'])

        # ── too few are left ──
        await skip_round(tv, phones, touch)
        check('a round over with others to come: the button says so, on the big screen and on the first player\'s phone', (await tv.js(TEXT + "('cy-next')"), await tv.js(WHY_TV), await ada.until(TEXT + "('cy-ph-next') === 'Next round'", 4)), ('Next round', None, True))
        for p in (cecilia, dan):
            await host_sheet(p, touch[p.name])
            await press(p, '#cy-host-leave', touch)
            await p.until("document.getElementById('cy-ask').open", 3)
            await press(p, '#cy-ask-yes', touch)
        few = 'There are too few players left for another round.'
        check('two of the four leave: no other round can be dealt, and the button and a line over it say so',
              (await tv.until(TEXT + "('cy-next') === 'See who won'", 5), await tv.js(WHY_TV)), (True, few))
        check('... on the phones too', (await everyone_sees([ada, bo], f"document.getElementById('cy-ph-restext').textContent.endsWith({json.dumps(few)})", 4), await ada.js(TEXT + "('cy-ph-next')")), (True, 'See who won'))
        await tv.shot('fd3-too-few')
        await ada.shot('fd3-too-few-phone')
        await tv.click_on('#cy-next')
        early = 'The match ended early: too few players were left.'
        check('... pressed: who won, and why it is over after one round of eight', (await tv.until("CY.inspect().phase === 'final'", 4), await tv.until(EARLY_TV + " !== null", 3), await tv.js(EARLY_TV), await everyone_sees([ada, bo], TEXT + f"('cy-ph-early') === {json.dumps(early)}", 4)), (True, True, early, True))
        await tv.shot('fd4-early')
        await bo.shot('fd4-early-phone')
        for p in [tv] + phones:
            check(f'too few left: no errors ({p.name})', p.errors, [])
        for p in [tv] + phones:
            await br.close(p)

        # ── the words used up, and a guess in another alphabet ──
        tv, code, phones, touch = await room_table(br, ['Eva', 'Fia', 'Gun'], cats=[], custom='Γάτα, Ήλιος')
        await tv.click_on('#cy-start')
        words = []
        for k in range(2):
            await play_round(tv, phones, touch, guess=plain, lines=False)
            s = await tv.state()
            words.append(s['cur']['word'])
            check(f'a Greek word guessed in capitals without its accent (round {k + 1}): right, with no one asked', (s['phase'], s['cur']['right'], await tv.js("CY.test.tv().m.cur.exact")), ('result', True, True))
            if k == 0:
                check('... another word is left: another round', (await tv.js(TEXT + "('cy-next')"), await tv.js(WHY_TV)), ('Next round', None))
                await tv.click_on('#cy-next')
        check('two words of one\'s own: one each round', sorted(words), sorted(['Γάτα', 'Ήλιος']))
        out = 'There are not enough words left for another round.'
        check('... and then none for the third: the button and a line over it say so, on the big screen and on the phones', (await tv.js(TEXT + "('cy-next')"), await tv.js(WHY_TV), await everyone_sees(phones, f"document.getElementById('cy-ph-restext').textContent.endsWith({json.dumps(out)})", 4)), ('See who won', out, True))
        await tv.click_on('#cy-next')
        early = 'The match ended early: there were no words left.'
        check('... pressed: who won, and why it is over after two rounds of three', (await tv.until("CY.inspect().phase === 'final'", 4), await tv.until(EARLY_TV + " !== null", 3), await tv.js(EARLY_TV), await everyone_sees(phones, TEXT + f"('cy-ph-early') === {json.dumps(early)}", 4)), (True, True, early, True))
        for p in [tv] + phones:
            check(f'no words left: no errors ({p.name})', p.errors, [])
    finally:
        await br.end()
        relay.stop()


# A phone's way to the relay shut for so many milliseconds, from now.
SHUT = "((r, ms) => { const s = r.socket; r.socket = () => { throw new Error('no network'); }; r.cut(); setTimeout(() => { r.socket = s; }, ms); return 1; })(CY.test.ph().relay, %d)"


class Mute:
    """A door to the relay that says nothing at all to the first who knock, as a network in trouble does, and lets in those who come after them."""

    def __init__(self, first=1):
        self.first = first
        self.knocks = 0
        self.srv = None

    async def start(self):
        self.srv = await asyncio.start_server(self.knock, '127.0.0.1', 0)
        return f"ws://127.0.0.1:{self.srv.sockets[0].getsockname()[1]}"

    async def knock(self, r, w):
        self.knocks += 1
        try:
            if self.knocks <= self.first:
                await r.read(65536)
                await asyncio.sleep(600)
                return
            r2, w2 = await asyncio.open_connection('127.0.0.1', RELAY_PORT)
            await asyncio.gather(self.pipe(r, w2), self.pipe(r2, w))
        except (OSError, asyncio.CancelledError):
            pass

    async def pipe(self, r, w):
        try:
            while True:
                b = await r.read(65536)
                if not b:
                    break
                w.write(b)
                await w.drain()
        except OSError:
            pass
        w.close()

    def stop(self):
        if self.srv:
            self.srv.close()


async def gap():
    """While one phone is out of contact: what the others are told, a pause pressed meanwhile, a player who leaves, and a connection that gets no answer."""
    relay = Relay()
    await relay.start()
    mute = Mute()
    br = Browser()
    await br.start()
    try:
        tv, code, phones, touch = await room_table(br, ['Ada', 'Bo', 'Cecilia', 'Dan', 'Eva'], timer=60, turns=2)
        ada = phones[0]
        await tv.js(SHORT % (8000, 60000))   # (how long a place is held for its phone: here longer, as the test takes its time)
        await tv.click_on('#cy-start')
        await deal_in(tv, phones, touch)
        s = await tv.state()
        ph_of = by_id(s, phones)
        ids = {p.name: i for i, p in ph_of.items()}
        if s['cur']['who'] == ids['Ada']:   # (that phone leads the game: another one is to lose contact)
            await tv.click_on('#cy-skip')
            await tv.until("CY.inspect().cur.turn === 1", 4)
        who = ph_of[await tv.js("CY.inspect().cur.who")]
        turn = await tv.js("CY.inspect().cur.turn")
        rest = [p for p in phones if p is not who]
        await who.js(SHUT % 600000)
        check('whoever draws is out of contact: the clock stands still by itself', await tv.until("CY.inspect().paused", 4), True)
        await asyncio.sleep(0.5)
        seconds = "/^\\d+ s$/.test"
        check('... and no one is told that the game is paused: the big screen shows the second it stopped at, its button is not pressed', (await tv.js(f"{seconds}({TEXT}('cy-clock'))"), await tv.js("document.getElementById('cy-pausebtn').getAttribute('aria-pressed')")), (True, 'false'))
        said = "document.getElementById('cy-ph').textContent.includes('Paused')"   # (what is said to one who does not see it is in there too)
        check('... nor do the phones say so', [await p.js(said) for p in rest], [False] * 4)
        await host_sheet(ada)
        check('... the first player\'s sheet offers to pause, not to play on', [b for b in await ada.js(HOST_BUTTONS) if b in ('Pause', 'Play on')], ['Pause'])
        await ada.click_on('#cy-host-pause')
        check('Pause, pressed meanwhile: now it is paused, and everyone is told', (await tv.until(TEXT + "('cy-clock') === 'Paused'", 4), await tv.js("document.getElementById('cy-pausebtn').getAttribute('aria-pressed')"), await everyone_sees(rest, TEXT + "('cy-ph-say') === 'Paused'", 4)), (True, 'true', True))
        await who.js("((r) => { r.socket = (address) => new WebSocket(address); r.nudge(); return 1; })(CY.test.ph().relay)")
        check('... in contact again: it is paused still, until someone plays on', (await who.until("CY.inspect().connected && !CY.inspect().away", 8), await tv.until("!CY.inspect().held.length", 4), await tv.js("CY.inspect().paused"), await tv.js(TEXT + "('cy-clock')")), (True, True, True, 'Paused'))
        await tv.click_on('#cy-pausebtn')
        check('... Play on: the clock goes, and it is their turn still', (await tv.until("!CY.inspect().paused", 3), await tv.js("CY.inspect().cur.turn"), await who.until("!document.getElementById('cy-ph-done').disabled", 3)), (True, turn, True))

        # ── leaving without contact ──
        out = "((id) => { const r = document.querySelector(`.cy-sc[data-pid=\"${id}\"]`); return !!r && r.innerText.includes('has left'); })(%s)"

        async def leave_now(p):
            await press(p, '#cy-host-leave', touch)
            await p.until("document.getElementById('cy-ask').open", 3)
            await press(p, '#cy-ask-yes', touch)
            return await p.until("CY.inspect().screen === 'lost'", 4)

        goer, other = [p for p in rest if p is not ada][:2]
        await host_sheet(goer, touch[goer.name])
        await goer.js(SHUT % 2500)
        check('Leave the game, pressed out of contact: the phone says that they have left', (await leave_now(goer), (await goer.js(OUT))[0]), (True, 'You have left the game'))
        check('... and the game is told as soon as there is contact: no one waits for them', (await tv.until(out % json.dumps(ids[goer.name]), 8), await tv.js("[CY.inspect().held.length, CY.inspect().stand, CY.inspect().phase]")), (True, [0, False, 'draw']))
        await host_sheet(other, touch[other.name])
        await other.js(DEAF)
        check('... pressed into a connection that is dead and not yet known to be: the same', (await leave_now(other), await tv.until(out % json.dumps(ids[other.name]), 10)), (True, True))
        check('... and both phones have let go of the relay, and still say that they have left', [(await p.until("CY.test.ph().relay.done", 8), (await p.js(OUT))[0]) for p in (goer, other)], [(True, 'You have left the game')] * 2)
        await press(goer, '#cy-ph-retry', touch)
        check('... Join again: in their place', (await goer.until("CY.inspect().connected && CY.inspect().v", 8), await tv.until(f"CY.inspect().players.find(p => p.id === {json.dumps(ids[goer.name])}).online", 4), await tv.js("CY.inspect().players.length")), (True, True, 5))
        for p in [tv] + phones:
            check(f'out of contact: no errors ({p.name})', p.errors, [])

        # ── a connection that gets no answer ──
        fia = await phone(br, 'Fia', relay=await mute.start())
        await fia.go(URL + '#r=' + code)
        # (some ten seconds: when it is asked anew at once, test-net.js tries)
        check('a phone whose way to the game gives no answer at all at first: it gives that up by itself, asks anew and is in', (await fia.until("CY.inspect().connected && CY.inspect().v", 15), mute.knocks > 1), (True, True))
        check('no answer: no errors', fia.errors, [])
    finally:
        mute.stop()
        await br.end()
        relay.stop()


# A browser that can not connect to another by itself: some have that left out or turned off.
NO_RTC = "\ndelete window.RTCPeerConnection;\ndelete window.webkitRTCPeerConnection;\n"


async def nortc():
    """Browsers without WebRTC: a room at the relay is all they need; and where there is none, the page says what to do."""
    relay = Relay()
    await relay.start()
    br = Browser()
    await br.start()
    try:
        tv = await big_screen(br, relay=RELAY, settings=SETTINGS, pre=NO_RTC, offer=False)
        code = await tv.js("CY.inspect().room")
        check('the big screen in a browser without WebRTC: a room, and no word of a fault', (bool(re.fullmatch('[A-Z]{4}', code)), await tv.js("typeof RTCPeerConnection"), await tv.js(OOPS), tv.errors), (True, 'undefined', '', []))
        check('... and no way offered that it does not have', await tv.js(SHOWN + "('cy-wayline')"), False)
        await tv.shot('fd5-nortc')
        phones, touch = [], {'Ada': False, 'Bo': False, 'Cecilia': True}
        for name in touch:
            ph = await phone(br, name, touch=touch[name], relay=RELAY, pre=NO_RTC if name != 'Bo' else '')
            await ph.go(URL + '#r=' + code)
            phones.append(ph)
            await named(ph, name, touch[name])
        check('... phones come in, without it and with', (await tv.until("CY.inspect().players.filter(p => p.name).length === 3", 5), await tv.js(NAMES)), (True, ['Ada', 'Bo', 'Cecilia']))
        await tv.click_on('#cy-start')
        check('... and the game goes', (await deal_in(tv, phones, touch), await tv.js(OOPS)), (True, ''))
        await tv.click_on('#cy-letin')
        check('... Let a player in, during it: the room\'s code', (await tv.until("!document.getElementById('cy-rejoin').hidden", 3), await tv.js(TEXT + "('cy-rejoin').includes(CY.inspect().room)"), await tv.js(OOPS)), (True, True, ''))
        await press(phones[0], '#cy-ph-hostbtn', touch)
        await phones[0].until("document.getElementById('cy-hostsheet').open", 3)
        await phones[0].click_on('#cy-host-door')
        check('... from a phone: the same', (await phones[0].until("CY.inspect().door.open && CY.inspect().door.room", 5), await phones[0].js("CY.inspect().door.room === " + json.dumps(code)), await phones[0].js(OOPS)), (True, True, ''))
        for p in [tv] + phones:
            check(f'without WebRTC: no errors ({p.name})', p.errors, [])
        for p in [tv] + phones:
            await br.close(p)

        # a game on a phone
        po = await phone(br, 'Dan', relay=RELAY, pre=NO_RTC)
        await po.go(URL)
        await po.until("CY.inspect().screen === 'start'", 6)
        await po.click_on('#cy-ph-pocket')
        await named(po, 'Dan')
        check('a game with phones only, run by one without it: a room too', (await po.until("CY.inspect().tv && /^[A-Z]{4}$/.test(CY.inspect().tv.room)", 8), await po.js(OOPS), po.errors), (True, '', []))
        await po.click_on('#cy-ph-door')
        check('... and its code to let the others in by', (await po.until("CY.inspect().door.open && CY.inspect().door.room === CY.inspect().tv.room", 5), await po.js(OOPS), po.errors), (True, '', []))
        await br.close(po)

        # no relay either
        alone = await big_screen(br, settings=SETTINGS, pre=NO_RTC, offer=False)
        text = 'This browser has no way of its own to let phones in. Open the page in another one, such as Chrome, Edge, Firefox or Safari.'
        check('without a relay as well there is no way in, and the page says so, and what to do', (await alone.until(TEXT + "('cy-qrnote') !== ''", 5), await alone.js(TEXT + "('cy-qrnote')"), await alone.js(OOPS), alone.errors), (True, text, '', []))
        check('... with nothing to scan and no camera to hold a phone up to', await alone.js(f"['cy-qr', 'cy-step2', 'cy-step-code', 'cy-wayline'].map({SHOWN})"), [False] * 4)
        await alone.shot('fd6-no-way-in')

        # a phone without it, and a code for the Wi-Fi
        direct = await big_screen(br, settings=SETTINGS)
        packed = await direct.js("CY.inspect().offer")
        ph = await phone(br, 'Eva', pre=NO_RTC)
        await ph.go(URL + '#j=' + packed)
        text = 'This browser can only come in by the four letters of a game, not by this code. Try another browser, or let the big screen show the letters.'
        check('a phone without it that has scanned a code for the Wi-Fi: it is told what it can do, not to scan the code again', (
            await ph.until("CY.inspect().screen === 'bad'", 5), await ph.js("document.querySelector('.cy-ph-screen[data-screen=bad] .cy-ph-lead').textContent"), ph.errors), (True, text, []))
        await ph.shot('fd6-no-way-in-phone')
        await ph.click_on('.cy-ph-screen[data-screen=bad] [data-tostart]')
        check('... and where to type the letters is a press away', (await ph.until("CY.inspect().screen === 'start'", 5), ph.errors), (True, []))
    finally:
        await br.end()
        relay.stop()


# The page's styles as a television of 2021 reads them (Chrome 79): what it does not know has a name that no browser knows.
OLD_TV = r"""(async () => {
  const q = (css) => css.replace(/(\d)(dvh|svh|lvh|dvw|dvmin)\b/g, '$1q$2').replace(/(\d)cq(w|h|i|b|min|max)\b/g, '$1qcq$2')
    .replace(/:has\(/g, ':q-has(').replace(/color-mix\(/g, 'q-color-mix(').replace(/@container/g, '@q-container').replace(/\btext-wrap(-style)?:/g, 'q-text-wrap:')
    .replace(/(^|[^-\w])aspect-ratio\s*:(?=[^){]*[;}])/g, '$1q-aspect-ratio:').replace(/:is\(/g, ':q-is(').replace(/:where\(/g, ':q-where(')
    .replace(/(^|[^-\w])(inset|inset-inline|inset-block|padding-inline|padding-block|margin-inline|margin-block)\s*:/g, '$1q-$2:').replace(/:focus-visible/g, ':q-focus-visible');
  let n = 0;
  for (const l of document.querySelectorAll('link[rel="stylesheet"]')) {
    if (!l.href.startsWith(location.origin)) continue;
    const s = document.createElement('style');
    s.textContent = q(await (await fetch(l.href)).text());
    l.replaceWith(s);
    n++;
  }
  dispatchEvent(new Event('resize'));
  await new Promise((done) => setTimeout(done, 400));
  return n > 0;
})()"""
# Whether an element is on the screen, whole and of some size, and can be seen: what a part of no height cuts off has its place and is not there.
WHOLE = """((sel) => { const e = document.querySelector(sel), r = e.getBoundingClientRect();
  const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
  return r.width > 20 && r.height > 20 && r.left >= -0.5 && r.top >= -0.5 && r.right <= innerWidth + 0.5 && r.bottom <= innerHeight + 0.5 && !!hit && e.contains(hit); })"""


async def oldtv():
    """The page with its styles as a television some years old reads them."""
    relay = Relay()
    await relay.start()
    br = Browser()
    await br.start()
    try:
        tv, code, phones, touch = await room_table(br, ['Ada', 'Bo', 'Cecilia'], w=1920, h=1080, timer=45)
        for p in [tv] + phones:
            await p.js(OLD_TV)
        check('the page as a television of 2021 reads its styles: the code, its letters and Start are there', [await tv.js(WHOLE + f"('{s}')") for s in ('#cy-qr svg', '#cy-roomcode', '#cy-start')], [True] * 3)
        await tv.shot('fd7-old-tv')
        check('... on a phone of that age too, the waiting room', [await p.reachable('#cy-ph-door') for p in phones], [True] * 3)
        await tv.click_on('#cy-start')
        await deal_in(tv, phones, touch)
        ph = by_id(await tv.state(), phones)[await tv.js("CY.inspect().cur.who")]
        check('... and as someone draws: the picture, whose turn it is, and the phone\'s own', (await tv.js(WHOLE + "('#cy-board')"), await tv.js(WHOLE + "('#cy-turn h2')"), await ph.js(WHOLE + "('#cy-ph-board')"), await ph.js(WHOLE + "('#cy-ph-done')")), (True,) * 4)
        for p in [tv] + phones:
            check(f'old styles: no errors ({p.name})', p.errors, [])
    finally:
        await br.end()
        relay.stop()


CONTRAST = {'features': [{'name': 'forced-colors', 'value': 'active'}]}
# How many colours some things are painted in.
PAINTED = "((sel) => new Set([...document.querySelectorAll(sel)].map((e) => getComputedStyle(e).%s)).size)"


async def contrast_theme():
    """One of Windows' contrast themes, which paints everything in the system's few colours: the players are told apart all the same."""
    relay = Relay()
    await relay.start()
    br = Browser()
    await br.start()
    try:
        tv, code, phones, touch = await room_table(br, ['Ada', 'Bo', 'Cecilia', 'Dan'])
        eva = await join_room(br, code, 'Eva', ready=False)
        for p in [tv, eva] + phones:
            await p.call('Emulation.setEmulatedMedia', CONTRAST)
        check('with a contrast theme the ten colours to choose from are ten', (await eva.js("matchMedia('(forced-colors: active)').matches"), await eva.js(PAINTED % 'backgroundColor' + "('.cy-swatch')")), (True, 10))
        check('... and the one that is theirs is marked in the theme\'s own colour', await eva.js("((b) => getComputedStyle(b).boxShadow !== getComputedStyle(document.querySelector('.cy-swatch[aria-checked=\"false\"]')).boxShadow)(document.querySelector('.cy-swatch[aria-checked=\"true\"]'))"), True)
        check('... the players\' faces have their rings, five of them', await tv.js(PAINTED % 'borderTopColor' + "('#cy-plist .cy-face')"), 5)
        await eva.shot('fd8-contrast-colours')
        await named(eva, 'Eva')
        phones.append(eva)
        touch['Eva'] = False
        await tv.click_on('#cy-start')
        await deal_in(tv, phones, touch)
        await asyncio.sleep(0.2)
        check('... who draws now and who comes after, by their colours', (await tv.js(PAINTED % 'borderTopColor' + "('.cy-order .cy-ini')"), await tv.js("getComputedStyle(document.querySelector('.cy-order-now')).outlineStyle")), (5, 'solid'))
        who = by_id(await tv.state(), phones)[await tv.js("CY.inspect().cur.who")]
        check('... the ink in the drawer\'s, on the big screen and on the phone', (await tv.js("getComputedStyle(document.querySelector('.cy-turn .cy-ink-fill')).backgroundColor") == await who.js("getComputedStyle(document.querySelector('#cy-ph-ink .cy-ink-fill')).backgroundColor"), await who.js("((a, b) => getComputedStyle(a).backgroundColor !== getComputedStyle(b).backgroundColor)(document.querySelector('#cy-ph-ink .cy-ink-fill'), document.getElementById('cy-ph-ink'))")), (True, True))
        await draw_all(tv, phones, touch, skip=[p.name for p in phones])
        bo = phones[1]
        await bo.until("CY.inspect().screen === 'vote'", 5)
        await press(bo, '.cy-votebtn', touch)
        check('... and a vote that is chosen looks it', await bo.js(PAINTED % 'backgroundColor' + "('.cy-votebtn')"), 2)
        await bo.shot('fd9-contrast-vote')
        for p in [tv] + phones:
            check(f'a contrast theme: no errors ({p.name})', p.errors, [])
    finally:
        await br.end()
        relay.stop()


async def corners():
    """A Swedish phone that is read aloud, a box not meant to be closed, and a code misread."""
    relay = Relay()
    await relay.start()
    br = Browser()
    await br.start()
    try:
        # ── in Swedish, for a screen reader ──
        tv, code, phones, touch = await room_table(br, ['Ada', 'Bo', 'Cecilia'], lang='sv')
        label = "((id) => document.getElementById(id).getAttribute('aria-label'))"
        check('on a Swedish phone what is drawn and the ink have Swedish names', [await phones[1].js(f"{label}('{i}')") for i in ('cy-ph-face', 'cy-ph-board', 'cy-ph-ink')], ['Ditt ritade ansikte', 'Bilden', 'Bläck kvar'])
        check('... and both cameras', (await tv.js(f"{label}('cy-video')"), await phones[1].js(f"{label}('cy-door-video')")), ('Kameran', 'Kameran'))

        # ── text marked in a box, and the mouse let go of beside it ──
        await tv.click_on('#cy-setbtn2')
        await tv.until("document.getElementById('cy-settings').open", 3)
        await tv.js("(document.getElementById('cy-set-own').value = 'mormors sommarstuga, katten Sixten', 1)")
        r = await tv.rect('#cy-set-own')
        box = await tv.js("((r) => [r.left, r.top])(document.getElementById('cy-settings').getBoundingClientRect())")
        at = lambda kind, x, y, held=1: tv.call('Input.dispatchMouseEvent', {'type': kind, 'x': x, 'y': y, 'button': 'left', 'clickCount': 1, 'buttons': held})
        await at('mousePressed', r[0] + 200, r[1] + 16)
        for x in range(int(r[0]) + 190, int(box[0]) - 40, -30):
            await at('mouseMoved', x, r[1] + 16)
        await at('mouseReleased', box[0] - 40, r[1] + 16, 0)
        await asyncio.sleep(0.2)   # (that nothing closes it is what is tried)
        check('text marked with the mouse in a box, and let go of beside the box: it stays open', await tv.js("document.getElementById('cy-settings').open"), True)
        await at('mousePressed', box[0] - 40, r[1] + 16)
        await at('mouseReleased', box[0] - 40, r[1] + 16, 0)
        # (it is read at the box's own word that it has closed, which comes a moment after)
        check('... pressed beside it: it closes, and what was written is kept', (await tv.until("!document.getElementById('cy-settings').open && !!CY.test.tv().settings.custom", 3), await tv.js("CY.test.tv().settings.custom")), (True, 'mormors sommarstuga, katten Sixten'))

        # ── four letters that are no code ──
        dan = await phone(br, 'Dan', relay=RELAY)
        await dan.go(URL)
        await dan.until("CY.inspect().screen === 'start'", 5)
        tried = []
        for text in ('kyrt', 'KYR', ''):
            await dan.type_into('#cy-ph-code', text)
            await dan.js("(document.getElementById('cy-ph-codenote').textContent = '', 1)")
            await dan.click_on('#cy-ph-codego')
            tried.append(await dan.js(TEXT + "('cy-ph-codenote')"))
        four = 'No game has the code KYRT. Check it on the big screen.'
        check('four letters with one that no code has (a Y): no game has it, and it is not said that four letters are what is missing', tried, [four, 'A code is four letters.', 'A code is four letters.'])
        await dan.go(URL + '?anew#r=KYRT')
        check('... the same at such an address', (await dan.until("CY.inspect().screen === 'start'", 5), await dan.js(TEXT + "('cy-ph-codenote')")), (True, four))
        for p in [tv, dan] + phones:
            check(f'labels, boxes and codes: no errors ({p.name})', p.errors, [])
    finally:
        await br.end()
        relay.stop()


async def main():
    which = sys.argv[1:] or ['lobby', 'match', 'rejoin', 'language', 'cameras', 'nocamera', 'pocket', 'words', 'layouts', 'ten', 'room', 'look', 'line',
                             'keep', 'keeptabs', 'keepscan', 'keepphone', 'late', 'again', 'remote', 'held', 'soon', 'end', 'keys', 'extras',
                             'stand', 'leave', 'wayout', 'think', 'setup', 'practice', 'front', 'faults', 'told',
                             'spent', 'naming', 'faces', 'lastround', 'gap', 'nortc', 'oldtv', 'contrast_theme', 'corners']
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
