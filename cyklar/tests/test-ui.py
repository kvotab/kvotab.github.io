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
during a round, and one turned away after the start; the language, and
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

No section but room and line has a relay: every page is told which relay
the site has before its scripts run (window.__kvotRelay), and that is none.
Those two start the tests' own relay, relay-local.mjs, on port 8972
(CY_RELAY_PORT for another), and need node.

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
import os
import re
import socket
import subprocess
import sys
import tempfile
import time
import traceback
import urllib.request

import websockets

HTTP = int(os.environ.get('CY_HTTP_PORT', '8872'))
CDP = int(os.environ.get('CY_CDP_PORT', '9372'))
ORIGIN = f'http://127.0.0.1:{HTTP}'
URL = f'{ORIGIN}/cyklar.html'
SHOTS = os.environ.get('CY_SHOTS')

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
        return await self.js('CY.inspect()')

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

    async def device(self, w, h, touch=False, dpr=3, landscape=False):
        p = {'width': w, 'height': h, 'deviceScaleFactor': dpr, 'mobile': touch,
             'screenOrientation': {'type': 'landscapePrimary' if landscape else 'portraitPrimary', 'angle': 90 if landscape else 0}}
        await self.call('Emulation.setDeviceMetricsOverride', p)
        await self.call('Emulation.setTouchEmulationEnabled', {'enabled': touch, 'maxTouchPoints': 5 if touch else 1})

    async def go(self, url):
        await self.call('Page.navigate', {'url': url})
        await asyncio.sleep(0.2)
        await self.until("document.readyState === 'complete' && typeof CY === 'object'", 15)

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

    async def press(self, selector, touch=False):
        """A finger (or the mouse button) put down on an element and kept there."""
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
        ws = await websockets.connect(info['webSocketDebuggerUrl'], max_size=2 ** 26)
        self.b = Page(ws, 'browser')
        asyncio.ensure_future(self.b.pump())

    async def page(self, w, h, name):
        """A tab in a browser context of its own: a device of its own."""
        ctx = await self.b.call('Target.createBrowserContext', {'disposeOnDetach': True})
        tgt = await self.b.call('Target.createTarget', {'url': 'about:blank', 'browserContextId': ctx['browserContextId'],
                                                         'newWindow': True, 'width': w, 'height': h})
        ws = await websockets.connect(f"ws://127.0.0.1:{CDP}/devtools/page/{tgt['targetId']}", max_size=2 ** 26)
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
        ws = await websockets.connect(f"ws://127.0.0.1:{CDP}/devtools/page/{tgt['targetId']}", max_size=2 ** 26)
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


async def big_screen(br, granted=False, lang='en', settings=None, no_detector=False, relay=None, w=1440, h=900):
    tv = await br.page(w, h, 'tv')
    await tv.device(w, h, touch=False, dpr=1)
    pre = relay_named(relay) + CAMERA + f"\nwindow.__camGranted = {str(granted).lower()};"
    store = {'lang': lang}
    if settings:
        store['settings'] = settings
    pre += f"\ntry {{ localStorage.setItem('cyklar.v1', {json.dumps(json.dumps(store))}); }} catch (e) {{}}"
    if no_detector:
        pre += "\ndelete window.BarcodeDetector;"
    await tv.call('Page.addScriptToEvaluateOnNewDocument', {'source': pre})
    await tv.go(URL)
    await tv.until("CY.inspect().offer", 10)
    if relay:
        await tv.until("CY.inspect().room", 10)
    return tv


async def camera_on(tv):
    await tv.click_on('#cy-camon')
    return await tv.until("CY.inspect().cam === 'on'", 6)


async def phone(br, name, w=390, h=664, touch=False, camera=False, again_of=None, pre='', relay=None):
    """A phone's tab before it opens any page: a device of its own, or
    again_of's (its storage kept). With camera, it has the stand-in for one."""
    ph = await (br.again(again_of, name) if again_of else br.page(w, h, name))
    await ph.device(w, h, touch=touch, dpr=3)
    await ph.call('Page.addScriptToEvaluateOnNewDocument', {'source': relay_named(relay) + (CAMERA if camera else '') + pre})
    return ph


async def end_game(tv):
    """The game ended at the big screen: its button, and yes to the page's question."""
    await tv.click_on('.cy-endgame')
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
        check("Bo, changing his colour: Ada's can not be chosen", taken, ['#8e4ec6'])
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

        # Ada starts; a phone after that is turned away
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

async def match():
    br = Browser()
    await br.start()
    try:
        tv, phones = await table(br, ['Ada', 'Bo', 'Cecilia'],
                                 settings={'rounds': 3, 'turns': 1, 'ink': 'little', 'timer': 20, 'cats': None, 'custom': ''})
        ada, bo, cecilia = phones
        touch = {ada.name: False, bo.name: True, cecilia.name: False}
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
                    ink = await tv.js("CY.inspect().cur.ink")
                    check('... a long line runs the ink out', ink, 0)
                    check('... the phone says so', 'ink' in (await ph.js("document.getElementById('cy-ph-turn').textContent")).lower(), True)
                    t0 = time.monotonic()
                    ok = await tv.until("CY.inspect().cur.turn === 2", 4)
                    check('... and the turn ends a moment after the finger is lifted', (ok, 1.0 < time.monotonic() - t0 + 0.3 < 3.5), (True, True))
                elif rnd == 1 and turn == 2:
                    # the time runs out: the big screen moves on
                    t0 = time.monotonic()
                    await ph.stroke('#cy-ph-board', [(0.7, 0.2), (0.8, 0.3)], touch=t)
                    check('... a turn not ended ends when its time is up (20 s)', await tv.until("CY.inspect().phase === 'vote'", 25), True)
                    check('... no sooner', time.monotonic() - t0 > 17, True)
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
                want = f'+{pts[pid]} point' + ('' if pts[pid] == 1 else 's')
                got = await ph.until(f"CY.inspect().screen === 'result' && document.getElementById('cy-ph-respoints').textContent === {json.dumps(want)}", 3)
                check(f'... {ph.name} sees "{want}"', got, True)
            check('... the big screen shows the word and the cyclist', (word in await tv.js("document.getElementById('cy-over').innerText"),
                                                                        name_of[cyclist] in await tv.js("document.getElementById('cy-over').innerText")), (True, True))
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
        await tv.click_on('.cy-endgame')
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
        await tv.click_on('.cy-endgame')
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
        check('... and offers to let a phone back in', await tv.js("!document.getElementById('cy-letin').hidden"), True)
        check('... the scores say away', 'away' in await tv.js("document.getElementById('cy-score').innerText"), True)
        await first.click_on('#cy-ph-done')
        check(f'... their turn goes by: {third.name} draws next', await tv.until(f"CY.inspect().cur.who === {json.dumps(order[2])}", 4), True)
        await tv.click_on('#cy-letin')
        check('Let a phone back in: the panel, its code, the camera on', (await tv.js("!document.getElementById('cy-rejoin').hidden"),
                                                                         await tv.until("CY.inspect().cam === 'on'", 4),
                                                                         await tv.js("!!document.querySelector('#cy-qr2 svg')")), (True, True, True))
        await tv.shot('r1-rejoin-panel')
        # a stranger can not come in during the game
        eve = await join(br, tv, 'Eve', refused=True)
        check('a new phone during the game is turned away', (await eve.js("document.getElementById('cy-ph-connote').textContent"),
                                                              await tv.js("CY.inspect().players.length")),
              ('The game has already started. You can join when it is over.', 4))
        await br.close(eve)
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
  // the first argument of each call of t(...), or of a function that takes a key for it (say, refused, lostContact):
  // the names quoted in it; orGoTo takes its key second
  for (const m of src.matchAll(/(?<![\w.$])(t|say|refused|lostContact|orGoTo)\(/g)) {
    const whole = m[1] === 'orGoTo';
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
    for (const k of arg.replace(/[!=]==?\s*'[^']*'/g, '').matchAll(/'([A-Za-z][A-Za-z0-9_]*)'/g)) if (!k[1].endsWith('_')) asked.add(k[1]);
  }
  for (const m of src.matchAll(/(?:TAKE_WHY|DOOR_WHY|PASS_WHY) = \{([^}]*)\}/g)) for (const k of m[1].matchAll(/:\s*'([A-Za-z0-9_]+)'/g)) asked.add(k[1]);
  for (const a of ['data-t', 'data-t-label', 'data-t-ph']) for (const e of document.querySelectorAll('[' + a + ']')) asked.add(e.getAttribute(a));
  const H = src.match(/const HELP = \{[\s\S]*?\n  \};/)[0];
  const heads = (lang) => (H.split(/\n    sv: \[/)[lang === 'sv' ? 1 : 0].match(/\n      \['/g) || []).length;
  return {
    onlyEn: en.filter((k) => !(k in W.sv)), onlySv: sv.filter((k) => !(k in W.en)),
    vars: en.filter((k) => k in W.sv && blanks(W.en[k]) !== blanks(W.sv[k])),
    empty: en.concat(sv).filter((k) => !String(W.en[k] || '').trim() || !String(W.sv[k] || '').trim()),
    missing: [...asked].filter((k) => !(k in W.en)), asked: asked.size,
    // (asked for by a name put together, or kept in a variable: the ink's, a word's fate, why Start did not start, where the way back is)
    idle: en.filter((k) => !asked.has(k) && !/^(inkWord_|inkOpt_|word_)/.test(k) && !['needCat', 'ownNone', 'lostTextDoor'].includes(k)),
    help: heads('en') > 5 && heads('en') === heads('sv'),
    // a call of one of the browser's own boxes, in any of the game's scripts
    boxes: (await Promise.all(['cyklar.js', 'cyklar-net.js', 'cyklar-board.js', 'cyklar-game.js', 'cyklar-qr.js', 'cyklar-words.js'].map(async (f) => {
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
        check('... and every text that the page and its script ask for by name exists', (r['missing'], r['asked'] > 200), ([], True))
        check('... and none is left that nothing asks for', r['idle'], [])
        check('the game\'s scripts ask nothing by the browser\'s own boxes (confirm, alert, prompt), which stop the page until answered', r['boxes'], [])
        check('... the help has the same sections in both', r['help'], True)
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
            (True, 'This phone’s camera can not be used here. Another player who is in can let them in.'))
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
        check('with three in, the first can start; the others wait, and have none of the game’s buttons', (
            await ada.until("!document.getElementById('cy-ph-start').disabled", 3), await ada.js("document.getElementById('cy-ph-waittext').textContent"),
            await bo.js("[document.getElementById('cy-ph-start').hidden, document.getElementById('cy-ph-hostbtn').hidden, document.getElementById('cy-ph-setline').hidden]"),
            await bo.js("document.getElementById('cy-ph-waittext').textContent")),
            (True, 'Start the game when everyone is in.', [True, True, True], 'Waiting for the game to start.'))
        check('... every phone knows there is no big screen', [await p.js("CY.inspect().v.pocket") for p in phones], [True] * 4)

        # the game's own buttons, on the phone that runs it
        check('the gear at the top of that phone: the game’s sheet', await host_sheet(ada), True)
        check('... in the waiting room: the others to take out, the settings, the help', (
            await ada.js("document.getElementById('cy-host-status').textContent"),
            await ada.js("[...document.querySelectorAll('.cy-host-players li span:not(.cy-dot)')].map(e => e.textContent).filter(Boolean)"),
            await ada.js("[...document.querySelectorAll('#cy-host-body > button')].map(e => e.textContent)"),
            await ada.js("document.querySelector('.cy-host-keep').textContent")),
            ('The waiting room', ['Bo', 'Cecilia', 'Dan'], ['Settings', 'How to play'],
             'This phone runs the game: keep it awake and on this page until the game is over.'))
        await ada.shot('p2-host-sheet')
        await fits(ada, 'wait', ['#cy-host-settings', '#cy-host-help', '.cy-host-players li:last-child button', '#cy-hostsheet [data-close]'], 'sheet (the game, in the waiting room)')
        await ada.device(390, 664, touch=False)
        await ada.click_on('.cy-host-players li:last-child button')
        check('a player taken out there: gone from the game, and told on their phone', (
            await ada.until("CY.inspect().tv.players.length === 3", 4),
            await dan.until("document.getElementById('cy-ph-connote').textContent === 'You were taken out of the game.'", 4)), (True, True))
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
        check('the game’s sheet during a turn: the round, and its buttons', (
            await ada.js("document.getElementById('cy-host-status').textContent"),
            await ada.js("[...document.querySelectorAll('#cy-host-body > button')].map(e => e.textContent)")),
            (f"Round 1 of 3 · Category: {s['cur']['cat']}", ['Skip this turn', 'Pause', 'Settings', 'How to play', 'End the game']))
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
            "(t => !t.hidden && t.previousElementSibling.id === 'cy-ph-votelead' && t.getBoundingClientRect().width >= 110)(document.getElementById('cy-ph-thumb'))")
            for p in phones], [True] * 3)
        check('... the lines drawn are in it', [await p.js(INKED % json.dumps('cy-ph-thumbc')) > 1 for p in phones], [True] * 3)
        small = await bo.js("document.getElementById('cy-ph-thumb').getBoundingClientRect().width")
        await bo.tap_on('#cy-ph-thumb')
        big = await bo.js("document.getElementById('cy-ph-thumb').getBoundingClientRect().width")
        check('... a tap makes it big, and the lines are still in it', (
            big > small * 1.3, await bo.js("document.getElementById('cy-ph-thumb').getAttribute('aria-pressed')"),
            await bo.js(INKED % json.dumps('cy-ph-thumbc')) > 1), (True, 'true', True))
        await bo.shot('p4-vote-big')
        await bo.tap_on('#cy-ph-thumb')
        check('... and another small again', abs(await bo.js("document.getElementById('cy-ph-thumb').getBoundingClientRect().width") - small) < 1.5, True)
        await bo.shot('p4-vote')
        await fits(bo, 'vote', ['#cy-ph-thumb', '#cy-ph-votes .cy-votebtn:nth-of-type(1)', '#cy-ph-votes .cy-votebtn:nth-of-type(2)'], 'vote (with the picture)')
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
            f"document.getElementById('cy-ph-votenote').textContent === 'You voted for {name_of[cyclist]}. Waiting for the others. Voted: 1 of 3.'", 3), True)
        await host_sheet(ada)
        check('the game’s sheet during the votes can go on without the rest', await ada.js(
            "[...document.querySelectorAll('#cy-host-body > button')].map(e => e.textContent)"), ['Go on without them', 'Settings', 'How to play', 'End the game'])
        await ada.click_on('#cy-hostsheet [data-close]')
        await vote(ph_of[artists[1]], cyclist)
        await vote(ph_of[cyclist], artists[0])
        check('all voted: the cyclist guesses', await ada.until("CY.inspect().tv.phase === 'guess'", 4), True)
        cy_ph = ph_of[cyclist]
        other = ph_of[artists[0]]
        check('... the phones say where the votes fell, and show the picture', (
            [await p.until(f"CY.inspect().screen === 'guess' && document.getElementById('cy-ph-guessnote').textContent === 'Most votes: {name_of[cyclist]}'", 3) for p in phones],
            [await p.js("(t => !t.hidden && t.previousElementSibling.id === 'cy-ph-guesslead')(document.getElementById('cy-ph-thumb'))") for p in phones]),
            ([True] * 3, [True] * 3))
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
             await p.js("!document.getElementById('cy-ph-thumb').hidden"),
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
        await asyncio.sleep(0.3)
        check('the last card seen comes right after that of the phone that runs the game, its button pressed deep in nested timers: '
              'that phone shows the drawing, as the game does (what the game sends it comes in the order sent)',
              await ada.js("[CY.inspect().tv.phase, CY.inspect().v.phase, CY.inspect().screen === 'reveal']"), ['draw', 'draw', False])
        await ada.js(f"(CY.test.tv().links.get({json.dumps(cid)}).close('test'), 1)")
        check('a phone that loses contact says where the way back is: a code on another phone', (
            await cecilia.until("CY.inspect().screen === 'lost'", 12), await cecilia.js("document.getElementById('cy-ph-losttext').textContent")),
            (True, 'This phone lost contact with the game. To come back, scan a code on the phone of a player who is in (Let a player back in): you keep your place and your points.'))
        check('... the others have the way in at the top of their phones', (
            await ada.until(f"!CY.inspect().tv.players.find(p => p.id === {json.dumps(cid)}).online", 12),
            await everyone_sees([ada, bo], "!document.getElementById('cy-ph-doorbtn').hidden")), (True, True))
        await ada.shot('p7-someone-away')
        if await ada.js("CY.inspect().screen") == 'board':
            await fits(ada, 'board', ['#cy-ph-doorbtn', '#cy-ph-hostbtn', '#cy-ph-peek', '#cy-ph-board'], 'top (the buttons of the phone that runs the game, with someone away)')
            await ada.device(360, 560, touch=True)
            await asyncio.sleep(0.25)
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
        check('Cecilia back through that phone: the same player, with her points, in the game at once', (
            await ada.until(f"CY.inspect().tv.players.find(p => p.id === {json.dumps(cid)}).online", 5), await ada.js("CY.inspect().tv.players.length"),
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
                    "document.getElementById('cy-ph-guessnote').textContent === 'No one got the most votes.'", 3), True)
            await host_do(ada, '#cy-host-skip')
            await ada.until("CY.inspect().tv.phase === 'result'", 4)
            if rnd == 3:
                check('the last round: the button says See who won', await ada.js("document.getElementById('cy-ph-next').textContent"), 'See who won')
            await ada.click_on('#cy-ph-next')
        check('every step can be moved on from the sheet: the end of the match', await ada.until("CY.inspect().tv.phase === 'final'", 4), True)
        check('... the standings on every phone', await everyone_sees(phones, "CY.inspect().screen === 'final' && document.querySelectorAll('#cy-ph-standings li').length === 3"), True)
        check('... the phone that runs the game has the pictures and Change players; the others have not', (
            await ada.js("[document.getElementById('cy-ph-hostfinal').hidden, document.getElementById('cy-ph-again').hidden]"),
            await bo.js("[document.getElementById('cy-ph-hostfinal').hidden, document.getElementById('cy-ph-again').hidden]")), ([False, False], [True, True]))
        await ada.shot('p8-final')
        await fits(ada, 'final', ['#cy-ph-standings li:last-child', '#cy-ph-again', '#cy-ph-newplayers', '#cy-ph-savepics'], 'final (on the phone that runs the game)')
        await ada.device(390, 664, touch=False)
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
        check('... every phone asks for words, and says the game can not start without', [
            (await p.until("!document.getElementById('cy-ph-words').hidden", 4), await p.js("document.getElementById('cy-ph-waitnote').textContent"))
            for p in phones], [(True, 'Write at least one word: the game can not start without it.')] * 4)
        check('... the fields are 16 px or more (iOS zooms into smaller ones), and offer the game’s categories', (
            await ada.js("['cy-ph-wcat', 'cy-ph-wword'].map(id => parseFloat(getComputedStyle(document.getElementById(id)).fontSize) >= 16)"),
            await ada.js("document.querySelectorAll('#cy-ph-catlist option').length"),
            await ada.js("document.getElementById('cy-ph-wcat').getAttribute('list')")), ([True, True], 13, 'cy-ph-catlist'))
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
        await cecilia.click_on('#cy-ph-wordlist li:nth-of-type(1) button')
        await tv.until("CY.inspect().words[2] === 0", 3)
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
        await asyncio.sleep(0.25)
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
    await asyncio.sleep(0.2)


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
        await fits(ada, 'connect', ['#cy-ph-qr'], 'connect (the code to show)')
        qr = await ada.rect('#cy-ph-qr')
        check('... the code is big enough to read: at least 200 px on the smallest phone upright', qr[2] >= 200, True)
        await tv.js(f"__cam.show({json.dumps(await ada.js('CY.inspect().answer'))})")
        await ada.until("CY.inspect().screen === 'profile'", 20)
        await tv.js("__cam.show(null)")
        await tv.until(f"CY.inspect().offer !== {json.dumps(offer)}", 10)
        await fits(ada, 'profile', ['#cy-ph-nameinput', '#cy-ph-colours button:nth-of-type(10)', '#cy-ph-face', '#cy-ph-ready'], 'profile (name, colour, face)')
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
        await ada.device(390, 664, touch=True)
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
            await asyncio.sleep(0.25)
            r = await drawer.js("(() => { const r = document.getElementById('cy-ph-board').getBoundingClientRect(); return [r.left, r.top, r.width, r.height, innerWidth, innerHeight]; })()")
            whole = r[0] >= 0 and r[1] >= 0 and r[0] + r[2] <= r[4] + 0.5 and r[1] + r[3] <= r[5] + 0.5
            check(f'... the board at {w} x {h}: square, all of it on the screen, and big', (abs(r[2] - r[3]) < 1.5, whole, r[2] >= 0.55 * min(w, h)), (True, True, True))
        await drawer.device(390, 664, touch=True)
        await asyncio.sleep(0.2)
        # a line drawn on a phone turned on its side lands where it was drawn
        await drawer.device(844, 340, touch=True, landscape=True)
        await asyncio.sleep(0.3)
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
            await asyncio.sleep(0.3)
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


async def all_on_screen(tv, sel, box, n, label):
    for w, h in TV_SIZES:
        await tv.device(w, h, dpr=1)
        await asyncio.sleep(0.3)
        got = await tv.js(ON_SCREEN % (json.dumps(sel), json.dumps(box)))
        check(f'{label} at {w} x {h}: all {n} on the screen, no scrolling', got, [n, 0, 0, False])
        await tv.shot(f't-{label.split()[0]}-{w}x{h}')
    await tv.device(1440, 900, dpr=1)
    await asyncio.sleep(0.2)


async def ten():
    br = Browser()
    await br.start()
    try:
        tv, phones = await table(br, TEN, settings={'rounds': 3, 'turns': 1, 'ink': 'some', 'timer': 0, 'cats': None, 'custom': ''})
        ada = phones[0]
        check('ten phones in', len((await tv.state())['players']), 10)
        kalle = await join(br, tv, 'Kalle', refused=True)
        full = 'The game is full: ten players is the most.'
        check('an eleventh is turned away, and told why, on the phone and the big screen',
              (await kalle.js("document.getElementById('cy-ph-connote').textContent"),
               await tv.js("document.getElementById('cy-camnote').textContent"), len((await tv.state())['players'])), (full, full, 10))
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
                "document.getElementById('cy-ph-waitnote').textContent === 'Write at least one word: the game can not start without it.'", 3)),
            ('Waiting for words from 10 players.', True))
        await all_on_screen(tv, '#cy-plist > li, #cy-start, #cy-note', None, 12, 'words-lobby (the players’ own words): the players, Start and what it waits for')
        await tv.device(1280, 720, dpr=1)
        await asyncio.sleep(0.3)
        check('... the count is whole in the first line too, which is cut in columns as narrow as these', await tv.js(
            "(e => { const n = e.firstChild, r = document.createRange(); r.setStart(n, 0); r.setEnd(n, 'no word yet'.length); "
            "return [e.textContent, r.getBoundingClientRect().right <= e.getBoundingClientRect().right - 8]; })(document.querySelector('#cy-plist .cy-pl-vip'))"),
            ['no word yet · starts the game', True])
        await tv.device(1440, 900, dpr=1)
        await asyncio.sleep(0.2)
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
        await all_on_screen(tv, '#cy-turn .cy-barrow, #cy-turn .cy-chip, #cy-turn .cy-linkbtn', '#cy-turn', 13,
                            'judging: the two voted for, the nine judges and both buttons')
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
        if self.up():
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
            await asyncio.sleep(0.3)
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
        t0 = time.monotonic()
        await br.close(second)
        check('a phone whose page is closed: its place is held at first, and it is not yet away', (await tv.until("CY.inspect().held.length === 1", 3),
                                                                                                   (await tv.state())['players'][[p['id'] for p in s['players']].index(order[1])]['online']), (True, True))
        gone = await tv.until(f"!CY.inspect().players.find(p => p.id === {json.dumps(order[1])}).online", 14)
        took = time.monotonic() - t0
        check('... then it is away, some eight seconds on', (gone, 6.5 < took < 11), (True, True))
        check('... its turn goes by, and the big screen offers to let a phone back in', (await tv.until(f"CY.inspect().cur.who === {json.dumps(order[2])}", 4),
                                                                                        await tv.js("!document.getElementById('cy-letin').hidden")), (True, True))
        await tv.click_on('#cy-letin')
        check('Let a phone back in: the room\'s code and letters, and no camera', (await tv.js("!document.getElementById('cy-rejoin').hidden"), await tv.js("!!document.querySelector('#cy-qr2 svg')"),
                                                                                  await tv.js(TEXT + "('cy-rejoin-code')"), await tv.js(SHOWN + "('cy-cam-slot2')"), await tv.js("CY.inspect().cam"), await tv.js("__cam.calls")),
              (True, True, code, False, 'off', 0))
        check('... the widest code there is fits there too', await tv.js(WIDEST + "('cy-rejoin-code', 36)"), [True, True, True])
        check('... it says that a phone with the game open comes back by itself', await tv.js(TEXT + "('cy-rejoin-text')"),
              f'A phone that still has the game open comes back by itself. One that does not: scan the code, or go to kvotab.se/cyklar and type {code}.')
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

        stranger = await phone(br, 'Eve', relay=RELAY)
        await stranger.go(URL + '#r=' + code)
        check('a new phone during the game is turned away, by the code as by the scans', (await stranger.until("CY.inspect().lost", 8), await stranger.js(TEXT + "('cy-ph-connote')"),
                                                                                         await tv.js("CY.inspect().players.length")),
              (True, 'The game has already started. You can join when it is over.', 4))
        await br.close(stranger)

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
        check('a player taken out in the waiting room: their phone is told so', (await dan.until("CY.inspect().lost && CY.inspect().relay === 'gone'", 5), await dan.js(TEXT + "('cy-ph-connote')"),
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
        check('... the big screen says so too, and waits a moment', (await tv.until("CY.inspect().relay === 'lost'", 12), await tv.js("CY.inspect().way"), await tv.js(TEXT + "('cy-qrnote')")),
              (True, 'room', 'No contact with the game’s server. Trying again…'))
        check('... then it lets the phones in over the Wi-Fi, and says why', (await tv.until("CY.inspect().way === 'direct'", 9), await tv.js(TEXT + "('cy-waytext')"), await tv.js(TEXT + "('cy-waybtn')"),
                                                                             '#j=' in await tv.js("CY.inspect().joinUrl"), await tv.until("CY.inspect().cam === 'on'", 6)),
              (True, 'The game’s server cannot be reached, so the phones join over the Wi-Fi.', 'Try the server again', True, True))
        check('... the phone in over the Wi-Fi is still in; those in by the code are let go of', (await tv.until("CY.inspect().players.length === 1", 12), [p['name'] for p in (await tv.state())['players']]),
              (True, ['Eve']))
        await tv.shot('k6-relay-gone')
        await relay.start()
        check('the relay back: the game opens its room again under its letters, and the big screen shows them again', (await tv.until("CY.inspect().relay === 'open' && CY.inspect().way === 'room'", 14),
                                                                                                                    await tv.js("CY.inspect().room"), await tv.js("CY.inspect().cam"), await tv.js(TEXT + "('cy-waytext')")),
              (True, code, 'off', ''))
        # Each phone is back by itself, or at Try again: the tests' relay,
        # started anew, has forgotten the room (the real one keeps a room
        # for ten minutes), so a phone that comes before the game has opened
        # it again finds no game. Their places in the waiting room were let
        # go of, so they come in as new players, with the names they had.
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
        check('... and the phones in by them are back in the waiting room, by themselves or at Try again, with their names', (back, await tv.until("CY.inspect().players.filter(p => p.name).length === 4", 6),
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
                await asyncio.sleep(0.25)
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
        check('How to play tells of it', ['With One line chosen in the settings the ink has no end' in text, 'a tap alone leaves no mark' in text, 'or one line a turn, with no end of ink' in text], [True, True, True])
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
        await asyncio.sleep(0.2)
        for w, h in TV_SIZES + [(800, 1000)]:
            await tv.device(w, h, dpr=1)
            await asyncio.sleep(0.25)
            check(f'the big screen\'s turn at {w} x {h}: said on one line, nothing to scroll to', await tv.js(LINE_TV), ['One line, until the finger lifts', 1, 0, False])
        await tv.device(1440, 900, dpr=1)
        await asyncio.sleep(0.2)
        await first.stroke('#cy-ph-board', [(0.5, 0.5)], touch=t)
        await asyncio.sleep(0.4)
        check('a tap is no line: nothing is left of it on any screen, and the turn goes on',
              (await tv.js("CY.inspect().cur.strokes"), await tv.js(turn_is), [await p.js("CY.inspect().pic.length") for p in phones], (await first.js(LINE_TOOLS))[1]),
              (0, [0, order[0]], [0, 0, 0], True))
        x, y = await finger_down(first, zigzag(0.12, n=14), touch=t)
        await tv.until("CY.inspect().cur.strokes === 1", 3)
        await asyncio.sleep(0.3)
        n_ph = await first.js("CY.inspect().pic.at(-1).n * 2")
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
            await asyncio.sleep(0.25)
            check(f'... at {w} x {h}: on one line, nothing to scroll to', await tv.js(LINE_TV), ['Ett streck, tills fingret lyfts', 1, 0, False])
        await tv.device(1440, 900, dpr=1)
        await asyncio.sleep(0.2)
        await fits(second, 'board', ['#cy-ph-board', '#cy-ph-linehint', '#cy-ph-done'], 'board (one line a turn, Swedish)')
        await second.device(390, 664, touch=t)
        await asyncio.sleep(0.2)
        await tv.click_on('#cy-setbtn')
        await tv.until("document.getElementById('cy-settings').open", 3)
        check('... the settings', (await tv.js("[...document.querySelectorAll('#cy-set-ink label')].map(l => l.textContent)"), await tv.js(notes)),
              (['Lite', 'Lagom', 'Mycket', 'Ett streck'], ['Bläcket tar aldrig slut, men det blir ett streck per drag: draget tar slut när fingret lyfts.']))
        await tv.click_on('#cy-settings .cy-dialog-foot button')
        await tv.until("!document.getElementById('cy-settings').open", 3)
        await tv.click_on('#cy-helpbtn')
        text = await tv.js("document.getElementById('cy-help-body').innerText")
        check('... and How to play', ['Med Ett streck valt i inställningarna tar bläcket aldrig slut' in text, 'eller ett streck per drag, utan slut på bläcket' in text], [True, True])
        await tv.click_on('#cy-help [data-close]')
        x, y = await finger_down(second, [(0.2, 0.7), (0.3, 0.75), (0.4, 0.7)], touch=t)
        await tv.until("CY.inspect().cur.strokes === 4", 3)
        await tv.js("(document.querySelector('#cy-turn .cy-linkbtn').click(), 1)")   # Skip this turn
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


async def main():
    which = sys.argv[1:] or ['lobby', 'match', 'rejoin', 'language', 'cameras', 'nocamera', 'pocket', 'words', 'layouts', 'ten', 'room', 'look', 'line']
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
