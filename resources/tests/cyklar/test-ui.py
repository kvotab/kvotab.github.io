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
during a round, and one turned away after the start; the language; the
cameras; the phones' screens at the sizes Safari leaves a page, upright and
on their side, and the big screen's at four; and ten players, with an
eleventh turned away, on the big screen at three sizes.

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

    python3 resources/tests/cyklar/test-ui.py [section ...]

With CY_SHOTS=<folder> it saves screenshots. Exit status is 0 when every
check passes.
"""
import asyncio
import base64
import json
import os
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


def check(label, got, want=True):
    global checks
    checks += 1
    ok = got == want
    print(f'{"ok  " if ok else "FAIL"}  {label}' + ('' if ok else f': {got!r} (expected {want!r})'))
    if not ok:
        failures.append(label)


# The big screen's camera: a canvas that shows whatever code the test puts
# before it, its frames as a camera's stream. Whether the camera was allowed
# before is up to the test (__camGranted), as it would be up to the browser.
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
  const md = navigator.mediaDevices;
  md.getUserMedia = async (constraints) => {
    window.__cam.calls++;
    window.__cam.constraints = constraints;
    if (window.__camRefuse) { const e = new Error('no'); e.name = 'NotAllowedError'; throw e; }
    frame();
    return c.captureStream(15);
  };
  const q = navigator.permissions.query.bind(navigator.permissions);
  navigator.permissions.query = (d) => (d && d.name === 'camera'
    ? Promise.resolve({ state: window.__camGranted ? 'granted' : 'prompt' })
    : q(d));
  window.confirm = () => true;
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
            await self.close(p)
        for c in ctxs:
            try:
                await self.b.call('Target.disposeBrowserContext', {'browserContextId': c})
            except Exception:
                pass
        await self.b.ws.close()


async def big_screen(br, granted=False, lang='en', settings=None, no_detector=False):
    tv = await br.page(1440, 900, 'tv')
    await tv.device(1440, 900, touch=False, dpr=1)
    pre = CAMERA + f"\nwindow.__camGranted = {str(granted).lower()};"
    store = {'lang': lang}
    if settings:
        store['settings'] = settings
    pre += f"\ntry {{ localStorage.setItem('cyklar.v1', {json.dumps(json.dumps(store))}); }} catch (e) {{}}"
    if no_detector:
        pre += "\ndelete window.BarcodeDetector;"
    await tv.call('Page.addScriptToEvaluateOnNewDocument', {'source': pre})
    await tv.go(URL)
    await tv.until("CY.inspect().offer", 10)
    return tv


async def camera_on(tv):
    await tv.click_on('#cy-camon')
    return await tv.until("CY.inspect().cam === 'on'", 6)


async def join(br, tv, name, colour=None, touch=False, w=390, h=664, face=None, ready=True, again_of=None, refused=False):
    """A phone joins: opens the big screen's address, shows its code to the
    big screen's camera, and (ready) gives its name."""
    offer = await tv.js("CY.inspect().offer")
    if again_of:
        ph = await br.again(again_of, name)
    else:
        ph = await br.page(w, h, name)
    await ph.device(w, h, touch=touch, dpr=3)
    await ph.go(URL + '#j=' + offer)
    if not await ph.until("CY.inspect().answer", 15):
        raise RuntimeError(f'{name}: no code to show')
    answer = await ph.js("CY.inspect().answer")
    await tv.js(f"__cam.show({json.dumps(answer)})")
    if refused:
        ok = await ph.until("CY.inspect().lost", 20)
    else:
        ok = await ph.until("CY.inspect().connected && CY.inspect().v", 20)
    await tv.js("__cam.show(null)")
    if not ok:
        raise RuntimeError(f'{name}: no contact')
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
            check(f'... the cyclist never draws first', cur['order'][0] != cyclist, True)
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
        # the big screen ends it
        await tv.click_on('.cy-endgame')
        check('End the game: back to the waiting room', await tv.until("CY.inspect().phase === 'lobby'", 3), True)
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
        await ph_of[order[3]].click_on('#cy-ph-done')
        await tv.until("CY.inspect().phase === 'draw' && CY.inspect().cur.turn === 4 || CY.inspect().phase === 'vote'", 4)
        check('... and the round reaches the votes', await tv.until("CY.inspect().phase === 'vote'", 4), True)
        check('... the votes do not wait for the one away', await tv.js("CY.inspect().cur.votes && 1"), 1)
        for p in [tv] + [p for p in phones if p is not third]:
            check(f'lost and back: no errors ({p.name})', p.errors, [])
    finally:
        await br.end()


# ── The language ─────────────────────────────────────────────────────────────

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
        for p in [tv] + phones:
            check(f'the language: no errors ({p.name})', p.errors, [])
    finally:
        await br.end()


# ── The cameras ──────────────────────────────────────────────────────────────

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


async def main():
    which = sys.argv[1:] or ['lobby', 'match', 'rejoin', 'language', 'cameras', 'layouts', 'ten']
    for name in which:
        print(f'\n== {name}')
        try:
            await globals()[name]()
        except Exception as e:  # a section that dies counts as a failure, and the rest still run
            traceback.print_exc()
            check(f'{name} ran to its end', repr(e)[:200], None)
    print(f'\n{checks - len(failures)}/{checks} checks passed')
    if failures:
        print('failed:\n  ' + '\n  '.join(failures))
        sys.exit(1)


if __name__ == '__main__':
    asyncio.run(main())
