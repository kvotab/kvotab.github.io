#!/usr/bin/env python3
"""tangent.html in a real browser.

Players join and play as they would: by keys, by the mouse's buttons (left,
middle, right and the side buttons), and on a touch screen by tapping the
edge where they sit, several fingers at once. Matches are started, paused,
played to their end and started again; names, colours, the settings, the
help, the language and the theme are tried; an iPad lies on its side, is
turned upright under the seats, and phones are held upright (390 x 664) and
on their side (844 x 340), at the sizes Safari leaves a page.

Start a server on the repository root and headless Chrome, by default on
ports 8866 and 9366 (TG_HTTP_PORT and TG_CDP_PORT for others). Check the
ports first with lsof -nP -iTCP:<port> -sTCP:LISTEN, other sessions use
ports too. The game makes sounds: start Chrome with --mute-audio.

    python3 resources/tests/serve.py 8866
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" \\
      --headless=new --remote-debugging-port=9366 --no-first-run \\
      --user-data-dir=/tmp/tgtest --disable-gpu --mute-audio about:blank

    python3 tangent/tests/test-ui.py                 # everything, five parts at a time
    python3 tangent/tests/test-ui.py people board    # some of the parts

Each part has tabs of its own, in a browser context of its own, so that the
parts do not see what the others keep in the browser and can run at once
(TG_JOBS=<n> for another number). Nothing is given a length of time to
happen in: the page is asked until it is so, and what was pressed is given
the page's own frames to be played in. TG_SLOW=<n> slows the page n times,
to see that this holds. TG_URL is another address of the page (a copy with a
fault put into it, say), with TG_STOP=1 the first check that fails ends it
all, and TG_SHOTS=<folder> saves screenshots. Exit status is 0 when every
check passes.
"""
import asyncio
import base64
import contextvars
import json
import math
import os
import re
import sys
import time
import traceback
import urllib.request

import websockets

HTTP = int(os.environ.get('TG_HTTP_PORT', '8866'))
CDP = int(os.environ.get('TG_CDP_PORT', '9366'))
URL = os.environ.get('TG_URL', f'http://127.0.0.1:{HTTP}/tangent.html')
SHOTS = os.environ.get('TG_SHOTS')
SLOW = float(os.environ.get('TG_SLOW', '1'))
JOBS = int(os.environ.get('TG_JOBS', '5'))
STOP = bool(os.environ.get('TG_STOP'))

failures = []
checks = 0
lines = contextvars.ContextVar('lines')   # what the part that is running has said


def check(label, got, want=True):
    global checks
    checks += 1
    ok = got == want
    lines.get().append(f'{"ok  " if ok else "FAIL"}  {label}' + ('' if ok else f': {got!r} (expected {want!r})'))
    if not ok:
        failures.append(label)
        if STOP:
            raise SystemExit(f'caught by: {label}: {got!r} (expected {want!r})')


# In every page the test opens: a clock that can be slowed, for what stands on
# the screen for a second or two to be there still when the test looks. Until
# __slow is called it is the browser's own. After __even it goes on by the same
# little in every frame, however long the frame took: nothing is stepped over.
# And the word why that the waiting room says for four seconds stands for a
# minute.
CLOCK = """(() => {
  const now = performance.now.bind(performance), frame = window.requestAnimationFrame.bind(window), later = window.setTimeout.bind(window);
  let from = 0, shown = 0, rate = 1, even = 0;
  const read = (t) => (even ? shown : shown + (t - from) * rate);
  performance.now = () => read(now());
  window.requestAnimationFrame = (f) => frame((t) => f(read(t)));
  window.setTimeout = (f, ms, ...more) => later(f, ms === 4000 ? 60000 : ms, ...more);
  window.__slow = (k) => { const t = now(); shown = read(t); from = t; rate = 1 / k; even = 0; return true; };
  window.__even = (ms) => { shown = read(now()); if (!even) frame(function on() { if (even) { shown += even; frame(on); } }); even = ms; return true; };
})();"""


class Page:
    def __init__(self, ws):
        self.ws = ws
        self.n = 0
        self.pending = {}
        self.errors = []
        self.browser = None

    async def call(self, method, params=None, timeout=60):
        self.n += 1
        i = self.n
        fut = asyncio.get_running_loop().create_future()
        self.pending[i] = fut
        await self.ws.send(json.dumps({'id': i, 'method': method, 'params': params or {}}))
        r = await asyncio.wait_for(fut, timeout * max(1, SLOW / 2))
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
        """The value of a JavaScript expression (of a promise, what it comes to)."""
        r = await self.call('Runtime.evaluate', {'expression': f'(async () => JSON.stringify(await ({expr})))()', 'returnByValue': True, 'awaitPromise': True})
        if 'exceptionDetails' in r:
            raise RuntimeError(str(r['exceptionDetails'].get('exception', {}).get('description', r['exceptionDetails']))[:400])
        v = r.get('result', {}).get('value')
        return json.loads(v) if v is not None else None

    async def state(self):
        return await self.js('TG.inspect()')

    async def until(self, expr, timeout=8.0, first='0'):
        """Wait until a JavaScript expression is true; give back whether it came
        true. `first` is done before, in the same call: what it brings about may
        be there for a moment only, and gone when another call comes."""
        return await self.js(
            f"new Promise(r => {{ {first}; const t0 = Date.now(), f = () => {{ let v = false; try {{ v = !!({expr}); }} catch (e) {{ v = false; }}"
            f" if (v) r(true); else if (Date.now() - t0 > {timeout * 1000 * SLOW}) r(false); else setTimeout(f, 12); }}; f(); }})")

    async def hurried(self, expr, timeout=8.0, k=12, after=1):
        """`until`, the game k times as fast meanwhile. From the very frame the
        expression is true it goes at `after` of its speed: what comes next is
        not over before the next call is there."""
        return await self.js(
            f"new Promise(r => {{ const t0 = Date.now(), f = () => {{ let v = false; try {{ v = !!({expr}); }} catch (e) {{ v = false; }}"
            f" const out = Date.now() - t0 > {timeout * 1000 * SLOW}; TG.test.warp(v || out ? {after} : {k}); if (v || out) r(v); else requestAnimationFrame(f); }}; f(); }})")

    async def comes(self, expr, want, timeout=4.0):
        """The value of an expression once it is `want`, or what it is when the time is out."""
        await self.until(f'JSON.stringify({expr}) === {json.dumps(json.dumps(want, separators=(",", ":"), ensure_ascii=False))}', timeout)
        return await self.js(expr)

    async def slow(self, k=1):
        """The page's clock k times slower than it goes, the game's with it."""
        await self.js(f'__slow({k})')

    async def seconds(self, done, value='0'):
        """How long it takes until `done` is true (`took` in it: so far), in the
        page's own seconds: a frame of more than a tenth counts as a tenth, as it
        does for the game, so that a computer busy with other work measures the
        same. And a value before and after, each read as the page has drawn a
        frame: what goes on before the first is not in `took`."""
        return await self.js(f'new Promise(r => {{ let last = 0, took = 0, was; const f = (now) => {{ if (last) took += Math.min(0.1, (now - last) / 1000); else was = {value}; last = now;'
                             f' if ({done}) r({{ took, was, now: {value} }}); else requestAnimationFrame(f); }}; requestAnimationFrame(f); }})')

    async def frames(self, n=2):
        """Wait while the page draws n frames: what was pressed is played by then."""
        await self.js(f'new Promise(r => {{ let n = {n}; const f = () => (n-- > 0 ? requestAnimationFrame(f) : r(1)); f(); }})')

    async def device(self, w, h, touch=False, angle=None, dpr=2):
        p = {'width': w, 'height': h, 'deviceScaleFactor': dpr, 'mobile': touch}
        if angle is not None:
            p['screenOrientation'] = {'type': 'landscapePrimary' if angle in (90, 270) else 'portraitPrimary', 'angle': angle}
        await self.call('Emulation.setDeviceMetricsOverride', p)
        await self.call('Emulation.setTouchEmulationEnabled', {'enabled': touch, 'maxTouchPoints': 10 if touch else 1})

    async def media(self, theme='light', motion='no-preference'):
        await self.call('Emulation.setEmulatedMedia', {'features': [
            {'name': 'prefers-color-scheme', 'value': theme}, {'name': 'prefers-reduced-motion', 'value': motion}]})

    async def asks_for(self, languages):
        """The languages the browser asks a page for."""
        await self.call('Emulation.setUserAgentOverride', {'userAgent': (await self.call('Runtime.evaluate', {'expression': 'navigator.userAgent'}))['result']['value'],
                                                           'acceptLanguage': languages})

    async def before(self, script):
        """A script run in every page this tab opens, before the page's own."""
        await self.call('Page.addScriptToEvaluateOnNewDocument', {'source': script})

    async def ready(self):
        for _ in range(int(600 * SLOW)):
            try:
                if await self.js("document.readyState === 'complete' && !window.__left && typeof TG === 'object' && !!TG.inspect().sim"):
                    break
            except RuntimeError:   # one page gone and the next not there yet
                pass
            await asyncio.sleep(0.03)
        await self.js('document.fonts.ready.then(() => 1)')
        await self.frames()

    async def go(self, kept=None, url=None):
        """The page, with nothing kept from before, or with `kept` as its settings."""
        if kept is not None:
            text = kept if isinstance(kept, str) else json.dumps(kept)
            await self.before("try { if (!sessionStorage.getItem('put')) { sessionStorage.setItem('put', '1'); "
                              f"localStorage.setItem('tangent.v1', {json.dumps(text)}); }} }} catch (e) {{ /* no page yet */ }}")
        await self.call('Page.navigate', {'url': url or URL})
        await self.ready()

    async def reload(self):
        await self.js('(window.__left = true, 1)')
        await self.call('Page.reload', {'ignoreCache': True})
        await self.ready()

    async def shot(self, name):
        if not SHOTS:
            return
        os.makedirs(SHOTS, exist_ok=True)
        r = await self.call('Page.captureScreenshot', {'format': 'png'})
        with open(os.path.join(SHOTS, name + '.png'), 'wb') as f:
            f.write(base64.b64decode(r['data']))

    async def key(self, code, key, text=None):
        await self.key_down(code, key, text)
        await self.key_up(code, key)

    @staticmethod
    def key_base(code, key):
        named = {'Space': 32, 'Enter': 13, 'Escape': 27, 'Tab': 9, 'Semicolon': 186, 'Backspace': 8, 'ArrowLeft': 37, 'ArrowRight': 39}
        kc = named.get(code, ord(key.upper()) if len(key) == 1 else 0)
        return {'code': code, 'key': key, 'windowsVirtualKeyCode': kc, 'nativeVirtualKeyCode': kc}

    async def key_down(self, code, key, text=None):
        """A key pressed and held."""
        down = dict(self.key_base(code, key), type='keyDown')
        if text:
            down['text'] = text
        await self.call('Input.dispatchKeyEvent', down)
        await self.frames()

    async def key_up(self, code, key):
        await self.call('Input.dispatchKeyEvent', dict(self.key_base(code, key), type='keyUp'))
        await self.frames()

    async def enter(self):
        await self.key('Enter', 'Enter', '\r')

    async def escape(self):
        await self.key('Escape', 'Escape')

    async def type(self, text):
        """A text typed, letter by letter."""
        for ch in text:
            code = 'Space' if ch == ' ' else 'Key' + ch.upper() if ch.isascii() and ch.isalpha() else ''
            for kind in ('keyDown', 'keyUp'):
                await self.call('Input.dispatchKeyEvent', dict(self.key_base(code, ch), type=kind, **({'text': ch} if kind == 'keyDown' else {})))
        await self.frames()

    async def click(self, x, y, button='left'):
        for kind in ('mousePressed', 'mouseReleased'):
            await self.call('Input.dispatchMouseEvent', {'type': kind, 'x': x, 'y': y, 'button': button, 'clickCount': 1})
        await self.frames()

    async def centre(self, selector, index=0):
        """The middle of an element on the screen, scrolled into view first (as
        a person would scroll to it), once a press there would reach it."""
        q = f'document.querySelectorAll({json.dumps(selector)})[{index}]'
        reach = (f"(e => {{ if (!e) return false; e.scrollIntoView({{ block: 'nearest' }}); const r = e.getBoundingClientRect(),"
                 " h = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return !!h && (e.contains(h) || h.contains(e)); })")
        if not await self.until(f'{reach}({q})', 5):
            raise RuntimeError(f'nothing to press: {selector} [{index}]')
        return await self.js(f'(e => {{ const r = e.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; }})({q})')

    async def let_go(self):
        """A button pressed by the mouse or a finger lets go of the focus a
        moment later, as does the one a closing dialog gives it back to: a key
        pressed before that would go to the button."""
        await self.until("TG.inspect().mode !== 'lobby' || !document.activeElement.closest('.tg button')", 3)

    async def click_on(self, selector, index=0):
        await self.click(*await self.centre(selector, index))
        await self.let_go()

    async def touch(self, points):
        await self.touch_down(points)
        await self.touch_up()

    async def touch_down(self, points):
        """Fingers put down and kept there."""
        await self.call('Input.dispatchTouchEvent', {'type': 'touchStart', 'touchPoints': [{'x': x, 'y': y, 'id': k} for k, (x, y) in enumerate(points)]})
        await self.frames()

    async def touch_move(self, points):
        """The fingers that are down, drawn to these places."""
        await self.call('Input.dispatchTouchEvent', {'type': 'touchMove', 'touchPoints': [{'x': x, 'y': y, 'id': k} for k, (x, y) in enumerate(points)]})
        await self.frames()

    async def touch_up(self):
        """Every finger lifted."""
        await self.call('Input.dispatchTouchEvent', {'type': 'touchEnd', 'touchPoints': []})
        await self.frames()

    async def tap_on(self, selector, index=0):
        await self.touch([await self.centre(selector, index)])
        await self.let_go()

    async def drawn(self):
        """What the canvas gets in one frame. texts: each one drawn, `s`, with
        its middle (x, y) in the window, how it is turned (degrees), its
        letters' size and its width in CSS px and how faint it is; pictures:
        the sources of the images drawn."""
        return await self.js(
            "new Promise(done => { const P = CanvasRenderingContext2D.prototype, text = P.fillText, image = P.drawImage; let texts = [], pictures = [];"
            " P.fillText = function (s, x, y) { if (this.canvas.id === 'tg-canvas') { const m = this.getTransform(), k = Math.min(devicePixelRatio || 1, 2), w = this.measureText(s).width,"
            " u = this.textAlign === 'left' ? x + w / 2 : x, z = Math.hypot(m.a, m.b) / k;"
            " texts.push({ s, x: (m.a * u + m.c * y + m.e) / k, y: (m.b * u + m.d * y + m.f) / k, turn: Math.round(Math.atan2(m.b, m.a) * 180 / Math.PI), size: parseFloat(/([\\d.]+)px/.exec(this.font)[1]) * z, w: w * z, alpha: this.globalAlpha }); }"
            " return text.apply(this, arguments); };"
            " P.drawImage = function (img) { if (this.canvas.id === 'tg-canvas' && img.src) pictures.push(img.src); return image.apply(this, arguments); };"
            " requestAnimationFrame(() => { texts = []; pictures = []; requestAnimationFrame(() => { P.fillText = text; P.drawImage = image; done({ texts, pictures, state: TG.inspect() }); }); }); })")

    async def pixel(self, x, y):
        """The canvas's colour at (x, y) in the window."""
        return await self.js(f"((c, k) => Array.from(c.getContext('2d').getImageData(Math.round({x} * k), Math.round({y} * k), 1, 1).data.slice(0, 3)))"
                             "(document.getElementById('tg-canvas'), Math.min(devicePixelRatio || 1, 2))")


def ask(path):
    """A question to the browser's debugging port."""
    return json.loads(urllib.request.urlopen(f'http://127.0.0.1:{CDP}{path}', timeout=60).read())


async def open_page(theme='light', motion='no-preference', languages='en-GB,en'):
    """A tab in a browser context of its own: its own storage, and like a
    window with the keyboard's focus whichever other tabs there are."""
    top = Page(await websockets.connect((await asyncio.to_thread(ask, '/json/version'))['webSocketDebuggerUrl'], max_size=2 ** 26))
    asyncio.ensure_future(top.pump())
    context = (await top.call('Target.createBrowserContext', {'disposeOnDetach': True}))['browserContextId']
    tid = (await top.call('Target.createTarget', {'url': 'about:blank', 'browserContextId': context}))['targetId']
    page = Page(await websockets.connect(f'ws://127.0.0.1:{CDP}/devtools/page/{tid}', max_size=2 ** 26))
    page.browser = top
    asyncio.ensure_future(page.pump())
    await page.call('Runtime.enable')
    await page.call('Page.enable')
    await page.call('Emulation.setFocusEmulationEnabled', {'enabled': True})
    await page.media(theme, motion)
    await page.asks_for(languages)
    await page.before(CLOCK)
    if SLOW > 1:
        await page.call('Emulation.setCPUThrottlingRate', {'rate': SLOW})
    return page


async def close_page(page):
    for ws in (page.ws, page.browser.ws):   # the context goes with the browser's connection, and the tab with it
        try:
            await ws.close()
        except Exception:
            pass


async def to_play(page, then='0'):
    """Through the count to the round itself, hurried; and no one is hurt in
    it until the test has it so. `then` is done the moment it begins: what
    must come before the round has a turn of its own."""
    return await page.js("new Promise(r => { const t0 = Date.now(); TG.test.warp(10); const f = () => { const s = TG.inspect(), on = s.mode === 'play' && s.sim.phase === 'play';"
                         f" if (on || Date.now() - t0 > {10000 * SLOW}) {{ TG.test.warp(1); if (on) {{ TG.test.shield(true); {then}; }} r(on); }} else requestAnimationFrame(f); }}; f(); }})")


# the page's clock twenty times slower: what stands on the screen for a moment
# only (a word, a banner) is still there when the next call comes, however late
HOLD = '__slow(20)'


async def to_last(page, left, then='0'):
    """To the last `left` seconds of the count, hurried (0: the round's first
    moment), which then go on at a tenth of the speed, `then` done first: there
    is time to look at what stands there for a moment only."""
    await page.js(f"new Promise(r => {{ const f = () => {{ const s = TG.inspect().sim, now = s.phase === 'countdown' ? s.countdown - s.t : 0;"
                  f" TG.test.warp(now > {left} + 1.5 ? 10 : now > {left} ? 1 : 0.1); if (now > {left}) {{ requestAnimationFrame(f); return; }} if (!now) TG.test.shield(true); {then}; r(1); }}; f(); }})")


# at a tenth of the speed: no ship comes to a wall, which would knock it off
# its circle, between two presses
SLOWLY = 'TG.test.warp(0.1)'


async def slowly(page):
    """A round in which no one can be hit, slowly."""
    await page.js(f'(TG.test.shield(true), {SLOWLY}, 1)')


async def begin(page, touch=False):
    """A match started, by Enter or a finger on Start, its count slowly: what
    there is to see while it counts is there however late the next call comes.
    `to_play` and `to_last` take it from there, at their own speed."""
    await page.js(f'({SLOWLY}, 1)')
    if touch:
        await page.tap_on('#tg-start')
    else:
        await page.enter()


# Red's ship in the middle, far from every wall, flying
MIDDLE = "(s => (TG.test.place(0, s.w / 2, s.h / 2, 20, 0), 1))(TG.inspect().sim)"


async def played(page):
    """The state once every press so far has been played."""
    return await page.js(f"new Promise(r => {{ const t0 = Date.now(), f = () => {{ const s = TG.inspect(); if (!s.waiting || Date.now() - t0 > {8000 * SLOW}) r(s); else setTimeout(f, 12); }}; f(); }})")


# the end card is there; and what there was at that moment is kept (the
# confetti falls, and is gone)
OVER = "TG.inspect().mode === 'over' && (window.__over = TG.inspect())"


async def win_match(page, u=0, rounds=3):
    """Round after round to u, so many of them, hurried, until the end card is
    there. It is all done in the page: no round goes by while a call is on its
    way. (Football goes on after a goal, once the ball is back in the middle.)"""
    return await page.js(
        "new Promise(r => { const t0 = Date.now(); let won = 0, at = ''; const f = () => { const s = TG.inspect(), q = s.sim;"
        f" if ({OVER}) {{ TG.test.warp(1); r(true); return; }} if (Date.now() - t0 > {min(50, 10 + 5 * rounds) * 1000 * max(1, SLOW / 2)}) {{ TG.test.warp(1); r(false); return; }}"
        f" const goes = s.mode === 'play' && q.phase === 'play', no = q.game === 'ball' ? 'goals ' + q.teams[{u}] : 'round ' + q.round;"
        f" if (goes && won < {rounds} && no !== at && (q.game !== 'ball' || q.balls.some(b => b.live))) {{ at = no; won++; TG.test.shield(true); TG.test.win({u}); }}"
        " TG.test.warp(12); requestAnimationFrame(f); }; f(); })") and await ready(page)


async def ready(page):
    """The card that has come up takes presses (for its first moment it takes
    none: one meant for the game must not start the next thing)."""
    return await page.until('!TG.inspect().fresh', 5)


async def ended(page):
    """The end card there, hurried to, and taking presses."""
    return await page.hurried(OVER, 10) and await ready(page)


async def end_match(page, touch=False):
    """The paused match ended, and back to the players: at once in its first
    round, and after that by way of the card that says how it stood."""
    press = page.tap_on if touch else page.click_on
    await press('#tg-endmatch')
    if (await page.state())['mode'] == 'over':
        await ready(page)
        await press('#tg-toplayers')


async def fly_lap(page, sec, i=0):
    """Player i's ship from checkpoint to checkpoint round the island, the lap done at so many seconds."""
    points = (await page.state())['sim']['course']
    for k, q in enumerate(points):
        clock = f'TG.test.clock({sec}), ' if k == len(points) - 1 else ''
        await page.js(f'({clock}TG.test.place({i}, {q["x"]}, {q["y"]}, 0.001, 0), 1)')
        await page.until(f'TG.inspect().sim.prog[{i}] === {k + 1}', 4)


async def pick(page, game, touch=False):
    """A game from the list the Game button opens, by the mouse or a finger."""
    press = page.tap_on if touch else page.click_on
    await press('#tg-modebtn')
    await press(f'#tg-modelist [data-mode="{game}"]')


async def join(page, *letters):
    """A player for each key."""
    for ch in letters:
        await page.key('Key' + ch.upper(), ch, ch)


async def listen(page):
    """From here on the sounds the page asks for are written down, in place of being made."""
    await page.js('(window.__heard = [], TG_SOUND.play = (name, arg) => { window.__heard.push([name, arg]); }, 1)')


async def heard(page, *names):
    """What has been asked for since: of the sounds named, or every one."""
    return [q for q in await page.js('window.__heard') if not names or q[0] in names]


NO_SOUND = '[...new Set(window.__heard.map(q => q[0]))].filter(q => !TG_SOUND.names.includes(q))'


def dist(a, b):
    return math.hypot(a['x'] - b['x'], a['y'] - b['y'])


def text(id_):
    return f"document.getElementById('{id_}').textContent"


def opened(id_):
    return f"document.getElementById('{id_}').open"


def hidden(id_):
    return f"document.getElementById('{id_}').hidden"


def shown(*selectors):
    return f"{json.dumps(selectors)}.map(q => getComputedStyle(document.querySelector(q)).display !== 'none')"


KEPT = "JSON.parse(localStorage.getItem('tangent.v1'))"
NOTE = text('tg-note')
SAID = text('tg-say')
TITLE = text('tg-over-title')
NAMES_SHOWN = "[...document.querySelectorAll('.tg-pl-name > span')].map(e => e.textContent)"
# the list of players with teams: each team's name, then its players
TEAMS_SHOWN = "[...document.querySelectorAll('#tg-players > li')].map(e => (e.classList.contains('tg-teamhead') ? e.textContent + ':' : e.querySelector('.tg-pl-name > span').textContent))"
# the end card's lines: name, what was done, matches won, points
LINES = ("[...document.querySelectorAll('#tg-standings li')].map(e => ['.tg-st-name', '.tg-st-did', '.tg-st-cups', '.tg-st-score']"
         ".map(q => (e.querySelector(q) || { textContent: '' }).textContent))")
ROUNDS = "[...document.querySelectorAll('#tg-rounds li')].map(e => e.getAttribute('aria-label'))"
FOCUS = 'document.activeElement.id || document.activeElement.tagName'
DONE = '#tg-settings .tg-dialog-foot [data-close]'
START_DIM = "document.getElementById('tg-start').getAttribute('aria-disabled')"
CHOSEN = "[...document.querySelectorAll('#tg-settings input[type=radio]:checked')].map(r => r.name + '=' + r.value)"
EN = {'ships': 'Last ship', 'ball': 'Football', 'paint': 'Paint', 'tag': 'Tag', 'collect': 'Collect', 'king': 'King of the circle',
      'coop': 'Together', 'trails': 'Light trails', 'race': 'Race', 'mix': 'Mixed'}
MIXED = ['collect', 'king', 'paint', 'race', 'ships', 'tag', 'trails']   # what mixed plays, by the alphabet


# ── A computer: keys, mouse buttons, a whole match ──────────────────────────

async def desktop():
    p = await open_page()
    try:
        await p.device(1280, 800)
        await p.go()
        s = await p.state()
        check('desktop: the page loads, waiting for players', [s['mode'], s['touchy'], len(s['players'])], ['lobby', False, 0])
        check('desktop: the waiting room\'s arena is under the whole card, with no strip for points', s['frame']['strip'], 0)
        check('desktop: the site\'s header and footer are shown', await p.js(shown('body > header', 'body > footer')), [True, True])
        check('desktop: the card has the name, help and settings; home and theme are the site\'s', await p.js(
            shown('.tg-title', '#tg-helpbtn', '#tg-setbtn', '.tg-homelink', '.tg-head-end > .theme-toggle')), [True, True, True, False, False])
        check('desktop: keys and the mouse are offered, the touch screen is not', await p.js(f"[{hidden('tg-lead-keys')}, {hidden('tg-lead-touch')}, {hidden('tg-enter')}]"),
              [False, True, False])
        check('desktop: no players yet', await p.js("document.querySelector('.tg-none') ? document.querySelector('.tg-none').textContent : ''"), 'No players yet.')
        await p.enter()
        check('Enter with no players: no match, and a word why', [(await p.state())['mode'], await p.js(NOTE)], ['lobby', 'Two players at least, or add the computer.'])
        await p.shot('d1-empty')

        # keys
        await join(p, 'a', 'l')
        s = await p.state()
        check('two keys, two players', [(q['colour'], q['kind'], q['how']) for q in s['players']], [('Red', 'key', 'key A'), ('Blue', 'key', 'key L')])
        check('... each in the list, with the key', await p.js("[...document.querySelectorAll('.tg-player')].map(e => [e.querySelector('.tg-pl-name').textContent, e.querySelector('.tg-pl-how').textContent])"), [['Red', 'key A'], ['Blue', 'key L']])
        taps = s['sim']['ships'][0]['taps']
        await p.key('KeyA', 'a', 'a')
        s = await p.state()
        check('the same key again: no new player, a tap in the waiting room', [len(s['players']), s['sim']['ships'][0]['taps']], [2, taps + 1])
        await p.key('Semicolon', 'ö', 'ö')
        check('a key is named as the keyboard has it (Swedish ö)', (await p.state())['players'][2]['how'], 'key Ö')
        await p.click_on('.tg-pl-x', 2)
        check('a player\'s key does nothing else (Space does not scroll)', await p.js(
            "(() => { const e = new KeyboardEvent('keydown', { code: 'Space', key: ' ', bubbles: true, cancelable: true }); document.body.dispatchEvent(e); return e.defaultPrevented; })()"), True)
        await p.click_on('.tg-pl-x', 2)
        check('... (that player gone again)', len((await p.state())['players']), 2)

        # the mouse's buttons, on the arena outside the card
        await p.js("(window.__menu = [], window.addEventListener('contextmenu', e => window.__menu.push(e.defaultPrevented)), 1)")
        hist = await p.js('history.length')
        for button in ('left', 'right', 'middle', 'back'):
            await p.click(200, 700, button)
        s = await p.state()
        check('mouse buttons join as players', [(q['colour'], q['how']) for q in s['players']][-4:],
              [('Yellow', 'left mouse button'), ('Green', 'right mouse button'), ('Purple', 'middle mouse button'), ('Teal', 'back mouse button')])
        check('the right button opens no menu', await p.js('window.__menu'), [True])
        check('the back button goes nowhere', [await p.js('location.href'), await p.js('history.length')], [URL, hist])

        # computer players
        await p.click_on('#tg-addbot')
        s = await p.state()
        check('+ Computer adds a computer player', [s['players'][-1][k] for k in ('colour', 'kind', 'level')], ['Pink', 'bot', 'normal'])
        check('a button clicked lets go of the focus (Enter is the game\'s)', await p.comes("document.activeElement === document.getElementById('tg-addbot')", False), False)
        await p.click_on('.tg-pl-level')
        await p.click_on('.tg-pl-level')
        check('the computer\'s level goes round: normal, hard, easy', [(await p.state())['players'][-1]['level'], await p.js("document.querySelector('.tg-pl-level').textContent")], ['easy', 'easy'])
        await p.click_on('.tg-pl-x', 5)
        check('a player is removed by ×', [q['colour'] for q in (await p.state())['players']], ['Red', 'Blue', 'Yellow', 'Green', 'Purple', 'Pink'])
        await p.click_on('[data-target="3"]')
        check('first to 3: chosen and kept', [await p.js("document.querySelector('[data-target=\"3\"]').getAttribute('aria-pressed')"), await p.js(KEPT + '.target')], ['true', 3])
        await p.shot('d2-lobby')

        # the match (its count at a tenth of the speed until it is measured)
        await p.js('(TG.test.warp(0.1), 1)')
        await p.enter()
        s = await p.state()
        check('Enter starts the match', [s['mode'], s['sim']['practice'], s['sim']['phase'], len(s['sim']['ships']), s['sim']['target']], ['play', False, 'countdown', 6, 3])
        check('a match covers the window, the site\'s header too', await p.js(
            "(r => [r.left, r.top, r.width, r.height])(document.getElementById('tg-stage').getBoundingClientRect())"), [0, 0, 1280, 800])
        check('... the header is hidden', await p.js(shown('body > header')), [False])
        check('... the arena is as wide as the window lets it', 1.65 < s['sim']['w'] / s['sim']['h'] < 1.75, True)
        await p.key('KeyA', 'a', 'a')
        s = await p.state()
        check('no tap counts during the count', [s['sim']['phase'], s['sim']['ships'][0]['taps']], ['countdown', 0])
        await p.shot('d3-countdown')
        d = await p.seconds("TG.inspect().sim.phase === 'play'", '(TG.test.warp(1), TG.inspect().sim.t)')
        check(f'the round starts after three seconds ({d["was"] + d["took"]:.2f})', abs(d['was'] + d['took'] - 3) < 0.15, True)
        await slowly(p)
        m0 = (await p.state())['sim']['ships'][0]['mode']
        await p.key('KeyA', 'a', 'a')
        s = await played(p)
        check('key A taps Red\'s ship: off its circle', [m0, s['sim']['ships'][0]['mode'], s['sim']['ships'][0]['taps']], ['orbit', 'fly', 1])
        await p.key('KeyA', 'a', 'a')
        check('... and onto a new one', (await played(p))['sim']['ships'][0]['mode'], 'orbit')
        await p.click(640, 400, 'left')
        await p.click(640, 400, 'right')
        s = await played(p)
        check('the left and right buttons tap Yellow\'s and Green\'s ships', [s['sim']['ships'][2]['taps'], s['sim']['ships'][3]['taps']], [1, 1])
        await p.js("window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyL', key: 'l', repeat: true, bubbles: true, cancelable: true }))")
        await p.frames()
        check('a key held down: its repeats are no taps', (await played(p))['sim']['ships'][1]['taps'], 0)
        await p.js('(TG.test.warp(1), 1)')
        check('spheres are thrown', await p.until('TG.inspect().sim.bullets > 12', 5), True)
        await p.shot('d4-play')

        # pause
        await p.escape()
        t0 = (await p.state())['sim']['t']
        await p.frames(20)
        s = await p.state()
        check('Esc pauses: time stands still', [s['paused'], s['sim']['t'] == t0], [True, True])
        check('... the pause card shows, its first button has the focus', [await p.js(hidden('tg-pause')), await p.js(FOCUS)], [False, 'tg-resume'])
        await p.shot('d5-paused')
        await p.escape()
        moved = await p.until(f'TG.inspect().sim.t > {t0}', 5)
        check('Esc again plays on', [(await p.state())['paused'], moved], [False, True])
        await p.click_on('#tg-pausebtn')
        check('the pause button pauses', (await p.state())['paused'], True)
        await p.click_on('#tg-resume')
        check('"Play on" plays on', (await p.state())['paused'], False)

        # rounds and the end of the match
        await p.js('TG.test.shield(false)')
        await p.js('TG.test.finishRound(0)')
        ok = await p.until("TG.inspect().sim.phase === 'roundEnd'", 6)
        s = await p.state()
        check('the last ship left takes the round', [ok, s['sim']['winner'], s['players'][0]['score']], [True, 0, 1])
        check('... and it is said', await p.js(SAID), 'Red takes the round')
        await p.shot('d6-round')
        ok = await win_match(p, 0, 2)
        s = await p.state()
        check('three rounds: the match is won', [ok, s['sim']['champion'], s['players'][0]['score']], [True, 0, 3])
        check('... the end card names the winner', await p.js(TITLE), 'Red wins!')
        check('... and lists everyone, the winner first', [f'{q[0]} {q[3]}' for q in await p.js(LINES)],
              ['Red 3 points', 'Blue 0 points', 'Yellow 0 points', 'Green 0 points', 'Purple 0 points', 'Pink 0 points'])
        check('... "Play again" has the focus', await p.js(FOCUS), 'tg-again')
        await p.shot('d7-over')
        await p.enter()
        s = await p.state()
        check('Enter plays again, from nothing', [s['mode'], s['sim']['round'], [q['score'] for q in s['players']]], ['play', 1, [0] * 6])
        await p.escape()
        await end_match(p)
        s = await p.state()
        check('"End the match" goes back to the players, who stay', [s['mode'], s['sim']['practice'], len(s['players'])], ['lobby', True, 6])
        check('... with the site\'s header back', await p.js(shown('body > header')), [True])

        # the keyboard alone: Tab to Start, Space
        await p.js("document.getElementById('tg-start').focus()")
        await p.key('Space', ' ', ' ')
        s = await p.state()
        check('Space on the focused Start starts (and joins no one)', [s['mode'], len(s['players'])], ['play', 6])
        await p.escape()
        await end_match(p)

        # help, settings, language
        await p.click_on('#tg-helpbtn')
        check('help opens, in seven parts', [await p.js(opened('tg-help')), await p.js("[...document.querySelectorAll('#tg-help-body h3')].map(h => h.textContent)")],
              [True, ['In short', 'The games', 'Buttons', 'Players', 'During a match', 'Something not working?', 'About the game']])
        await p.key('KeyQ', 'q', 'q')
        check('keys go to the open dialog, not the game', len((await p.state())['players']), 6)
        await p.click_on('#tg-help [data-close]')
        check('... and closes', await p.js(opened('tg-help')), False)
        await p.click_on('#tg-helpbtn')
        await p.click(1200, 400)
        check('a click outside a dialog closes it, and seats no one', [await p.js(opened('tg-help')), len((await p.state())['players'])], [False, 6])
        await p.click_on('#tg-setbtn')
        await p.click_on('input[name="tg-lang"][value="sv"]')
        check('Svenska: the page speaks Swedish', [await p.js('document.documentElement.lang'), await p.js(text('tg-start')), (await p.state())['players'][0]['how']], ['sv', 'Starta', 'tangent A'])
        await p.click_on(DONE)
        await p.reload()
        check('... and still does after a reload', [await p.js('document.documentElement.lang'), await p.js(text('tg-start'))], ['sv', 'Starta'])
        await p.click_on('#tg-helpbtn')
        check('help in Swedish, in seven parts too', await p.js("[...document.querySelectorAll('#tg-help-body h3')].map(h => h.textContent)"),
              ['I korthet', 'Spelen', 'Knapparna', 'Spelarna', 'Under matchen', 'Fungerar något inte?', 'Om spelet'])
        await p.shot('d8-swedish')
        await p.escape()
        await p.click_on('#tg-setbtn')
        await p.click_on('#tg-sound')
        check('sound off is kept', await p.js(KEPT + '.sound'), False)
        await p.click_on('input[name="tg-lang"][value="en"]')
        await p.click_on(DONE)
        check('English again', await p.js(text('tg-start')), 'Start')

        # the full window: the site's header and footer away, the way home and
        # the theme switch in the card
        check('the full-window button is in the card, not pressed', await p.js(
            "(b => !!b && b.getAttribute('aria-pressed'))(document.querySelector('.tg-head-end .kvot-fullbtn'))"), 'false')
        await p.click_on('.tg-head-end .kvot-fullbtn')
        full = f"{shown('body > header', 'body > footer', '.tg-homelink', '.tg-head-end > .theme-toggle')}.concat((r => [r.top, r.height])(document.getElementById('tg-stage').getBoundingClientRect()))"
        check('... it takes the site\'s header and footer away, and the card gets the way home and the theme switch', await p.comes(full, [False, False, True, True, 0, 800]),
              [False, False, True, True, 0, 800])
        await p.click_on('.tg-head-end .kvot-fullbtn')
        check('... and brings them back', await p.comes(shown('body > header'), [True]), [True])
        check('the full screen\'s button does not look like the full window\'s', await p.js(
            "!!document.querySelector('#tg-fsbtn .tg-fs-out') && document.querySelector('#tg-fsbtn path').getAttribute('d') !== document.querySelector('.kvot-fullbtn path').getAttribute('d')"), True)

        # the theme: the canvas follows it
        light = await p.pixel(40, 200)
        await p.click_on('footer .theme-toggle')
        await p.until("document.documentElement.getAttribute('data-theme') === 'dark'")
        await p.frames()
        dark = await p.pixel(40, 200)
        check('the arena is light in the light theme and dark in the dark one', [sum(light) > 600, sum(dark) < 120], [True, True])
        await p.shot('d9-dark')
        check('desktop: nothing scrolls sideways', await p.js('document.scrollingElement.scrollWidth <= innerWidth'), True)
        check('desktop: no errors', p.errors, [])
    finally:
        await close_page(p)


# ── The first visit, and what is kept ───────────────────────────────────────

async def visits():
    """The language a browser asks for; settings that make no sense; a browser that keeps nothing."""
    p = await open_page(languages='sv-SE,sv,en')
    try:
        await p.device(1280, 800)
        await p.go()
        check('a browser that asks for Swedish gets it at the first visit', [await p.js('document.documentElement.lang'), await p.js(text('tg-start')), await p.js(text('tg-solo-how'))],
              ['sv', 'Starta', 'Din knapp: mellanslag'])
        await join(p, 'a', 'l')
        await pick(p, 'race')
        await p.enter()
        await to_play(p)
        await fly_lap(p, 12.34)
        await win_match(p, 0, 5)
        check('Swedish: the end card, a lap with a decimal comma', [await p.js(TITLE), await p.js(LINES)], ['Röd vinner!', [['Röd', 'bästa varv 12,3 s', '1', '5 poäng'], ['Blå', '', '', '0 poäng']]])
        check('Swedish: no errors', p.errors, [])
    finally:
        await close_page(p)
    p = await open_page()
    try:
        await p.device(1280, 800)
        await p.go({'lang': 'xx', 'mode': 'chess', 'target': 99, 'balls': 'many', 'teams': 1, 'extras': 'yes', 'speed': 'warp', 'spin': 0, 'buttons': 3, 'hold': 1,
                    'names': [5, {'n': '\u202e  '}, {'n': 'Eva', 'c': 77}], 'last': [{'kind': 'ghost'}, 7, {'kind': 'key', 'info': {'code': 'KeyQ', 'key': 'q'}, 'colour': 3}],
                    'best': {'9': 5, '1': 'long', '2': 41.5, '3f': 12}})
        s = await p.state()
        check('settings that make no sense are left out, what does is kept', [s['lang'], s['game'], s['balls'], s['teams'], s['extras'], s['speed'], s['controls'], s['names'], s['last'], s['best']],
              ['en', 'ships', 1, False, False, 'normal', {'spin': 1, 'buttons': 1, 'hold': False}, [{'n': 'Eva', 'c': 0}], 1, {'2': 41.5, '3f': 12}])
        check('... no errors', p.errors, [])
    finally:
        await close_page(p)
    p = await open_page()
    try:
        await p.device(1280, 800)
        await p.go({'lang': 'en', 'mode': 'paint', 'target': 7, 'balls': 3, 'teams': True, 'extras': True, 'speed': 'slow', 'spin': -1, 'buttons': 2, 'hold': True, 'sound': False,
                    'last': [{'kind': 'key', 'info': {'code': 'KeyA', 'key': 'a'}, 'kind2': 'key', 'info2': {'code': 'KeyS', 'key': 's'}, 'name': 'Anna', 'colour': 3, 'team': 1},
                             {'kind': 'bot', 'level': 'hard', 'colour': 5, 'team': 0}]})
        s = await p.state()
        check('what was chosen before is back: the game and how it is played', [s['game'], s['balls'], s['teams'], s['extras'], s['speed'], s['controls'], s['sim']['game'],
              await p.js("['[data-target]', '[data-balls]'].map(q => [...document.querySelectorAll(q + '[aria-pressed=\"true\"]')].map(b => b.textContent).join())"), await p.js("['tg-teams', 'tg-extras'].map(q => document.getElementById(q).getAttribute('aria-pressed'))")],
              ['paint', 3, True, True, 'slow', {'spin': -1, 'buttons': 2, 'hold': True}, 'paint', ['7', '3'], ['true', 'true']])
        await p.click_on('#tg-setbtn')
        check('... and the settings show it, and that names are kept', [await p.js(CHOSEN), await p.js("document.getElementById('tg-sound').checked"), await p.js(hidden('tg-forget'))], [['tg-buttons=2', 'tg-spin=-1', 'tg-hold=1', 'tg-speed=slow', 'tg-lang=en'], False, False])
        await p.click_on(DONE)
        await p.click_on('#tg-same')
        check('the same players: names, colours, buttons, levels and teams', [[q[k] for k in ('name', 'colour', 'how', 'level', 'team')] for q in (await p.state())['players']],
              [['Anna', 'Green', 'left: key A; right: key S', 'normal', 1], ['', 'Teal', 'computer', 'hard', 0]])
        await p.click_on('.tg-pl-x')
        await p.click_on('.tg-pl-x')
        words = await p.js(text('tg-solo-how'))
        await p.click_on('#tg-solo')
        s = await p.state()
        check('Play now with two buttons each: the arrow keys', [words, s['mode'], [q['how'] for q in s['players']]], ['Your buttons: ← for left, → for right', 'play', ['left: key ←; right: key →'] + ['computer'] * 3])
        check('... no errors', p.errors, [])
    finally:
        await close_page(p)
    p = await open_page()
    try:
        await p.device(1280, 800)
        await p.go('{"mode":')
        check('settings cut short: the page starts from nothing', [(await p.state())['mode'], p.errors], ['lobby', []])
    finally:
        await close_page(p)
    p = await open_page()
    try:
        await p.device(1280, 800)
        await p.before("Object.defineProperty(window, 'localStorage', { get() { throw new DOMException('no', 'SecurityError'); } });")
        await p.go()
        await join(p, 'a', 'l')
        await p.enter()
        check('a browser that keeps nothing: the game is played all the same', [(await p.state())['mode'], p.errors], ['play', []])
    finally:
        await close_page(p)


# ── An iPad on the table ────────────────────────────────────────────────────

async def ipad():
    p = await open_page()
    try:
        await p.device(1024, 768, touch=True)
        await p.go()
        s = await p.state()
        rb = s['frame']['rb']
        check('iPad: a touch screen, the site\'s header and footer hidden', [s['touchy'], await p.js(shown('body > header', 'body > footer'))], [True, [False, False]])
        check('iPad: the card has the way home and the theme switch', await p.js(shown('.tg-homelink', '.tg-head-end > .theme-toggle')), [True, True])
        check('iPad: no full-window button: the page is always without the site\'s header and footer here', await p.js(shown('.tg-head-end > .kvot-fullwin')), [False])
        check('iPad: the touch screen is offered, not the keys', await p.js(f"[{hidden('tg-lead-touch')}, {hidden('tg-lead-keys')}]"), [False, True])
        for x, y in [(200, 766), (820, 766), (1022, 380), (500, 2)]:
            await p.touch([(x, y)])
        s = await p.state()
        check('four taps at the edges: four seats, each on its edge', [(q['kind'], q['seat']['edge']) for q in s['players']], [('touch', 2), ('touch', 2), ('touch', 1), ('touch', 0)])
        at = [q['seatAt'] for q in s['players']]
        check('... a seat is where the finger came down, by the edge', [round(at[0]['x']), round(at[0]['y']), round(at[2]['x']), round(at[3]['y'])],
              [200, round(768 - rb - 6), round(1024 - rb - 6), round(rb + 6)])
        taps = s['sim']['ships'][0]['taps']
        await p.touch([(at[0]['x'] + rb * 0.6, at[0]['y'])])
        s = await p.state()
        check('a tap on one\'s own seat: no new seat, a tap in the waiting room', [len(s['players']), s['sim']['ships'][0]['taps']], [4, taps + 1])
        await p.touch([(at[0]['x'] + rb * 1.7, 766)])
        s = await p.state()
        gaps = [dist(a['seatAt'], b['seatAt']) for i, a in enumerate(s['players']) for b in s['players'][i + 1:]]
        check('a tap just beside a seat: a new seat, moved along to fit', [len(s['players']), min(gaps) >= 2 * rb + 4 - 0.5], [5, True])
        await p.tap_on('.tg-lead')
        check('a tap on the card is no seat', len((await p.state())['players']), 5)
        for x, y in [(1022, 120), (1022, 640), (2, 380)]:
            await p.touch([(x, y)])
        check('eight seats, and no computer to add to them', [len((await p.state())['players']), await p.js("document.getElementById('tg-addbot').disabled")], [8, True])
        await p.touch([(2, 120)])
        check('a ninth: no seat, and a word why', [len((await p.state())['players']), await p.js(NOTE)], [8, 'Eight players is the most.'])
        await p.shot('i1-lobby8')
        for _ in range(4):
            await p.tap_on('.tg-pl-x', 4)
        check('seats are removed by ×', len((await p.state())['players']), 4)
        await begin(p, touch=True)
        s = await p.state()
        check('Start, tapped: the match', [s['mode'], s['sim']['phase']], ['play', 'countdown'])
        check('no ship starts under a seat', all(min(dist(sh['screen'], q['seatAt']) for q in s['players']) > rb + 8 for sh in s['sim']['ships']), True)
        pb = await p.js("(r => ({ x: r.left + r.width / 2, y: r.top + r.height / 2 }))(document.getElementById('tg-pausebtn').getBoundingClientRect())")
        check('the pause button is clear of every seat', min(dist(pb, q['seatAt']) for q in s['players']) > rb + 20, True)
        check('the round starts', await to_play(p), True)
        await p.js('TG.test.shield(true)')
        await p.touch([(q['seatAt']['x'], q['seatAt']['y']) for q in s['players']])
        check('four fingers at once: each taps its own ship', [sh['taps'] for sh in (await p.state())['sim']['ships']], [1, 1, 1, 1])
        await p.touch([(512, 384)])
        check('a tap in the middle of the arena is no one\'s', [sh['taps'] for sh in (await p.state())['sim']['ships']], [1, 1, 1, 1])
        q = s['players'][2]['seatAt']
        await p.touch([(q['x'] - rb * 2, q['y'] + rb * 0.5)])
        check('a tap near a seat counts for it', [sh['taps'] for sh in (await p.state())['sim']['ships']], [1, 1, 2, 1])
        await p.shot('i2-play')
        await p.tap_on('#tg-pausebtn')
        check('the pause button, tapped, pauses', (await p.state())['paused'], True)
        await p.shot('i3-paused')
        # (the strips that an iPad in full screen, and a phone with a notch, keep for themselves are painted with <html>)
        strips = "[document.documentElement, document.querySelector('.tg-stage')].map(e => getComputedStyle(e).backgroundColor)"
        light = await p.js(strips)
        await p.js("(document.documentElement.setAttribute('data-theme', 'dark'), 1)")
        dark = await p.js(strips)
        check('the floor round the arena goes on beside the page, light and dark', [light[0] == light[1], dark[0] == dark[1], light != dark], [True, True, True])
        check('iPad: no errors', p.errors, [])
    finally:
        await close_page(p)


# ── An iPad turned under the seats ──────────────────────────────────────────

# What an iPad says of itself: window.orientation as every device, but screen.orientation from its long side, and the other way round.
IPAD = """Object.defineProperty(screen, 'orientation', { configurable: true, value: { get angle() { return (450 - window.orientation) % 360; }, type: 'any',
  addEventListener() {}, removeEventListener() {} } });"""

# and its full screen: there it says only that it is upright again, its screen
# is as wide and as high for the page however it lies, and on the way out the
# window is left first
IPAD_FULL = """(() => {
  const its = (k) => { const d = Object.getOwnPropertyDescriptor(window, k) || Object.getOwnPropertyDescriptor(Object.getPrototypeOf(window), k); return () => (d.get ? d.get.call(window) : d.value); };
  const turned = its('orientation'), wide = its('innerWidth');
  const real = () => (window.__says === undefined ? turned() : window.__says);
  let full = null, said = 0;
  const now = (o, k, get) => Object.defineProperty(o, k, { configurable: true, get }), tell = (o, k) => o.dispatchEvent(new Event(k));
  now(window, 'orientation', () => { if (!full || real() === 0) said = real(); return said; });
  now(screen, 'width', () => 768); now(screen, 'height', () => 1024); now(window, 'innerWidth', () => window.__wide || wide());
  now(document, 'fullscreenEnabled', () => true); now(document, 'fullscreenElement', () => full); now(navigator, 'vendor', () => window.__vendor || 'Apple Computer, Inc.');
  Element.prototype.requestFullscreen = function () { real(); full = this; setTimeout(() => tell(document, 'fullscreenchange')); return Promise.resolve(); };
  document.exitFullscreen = () => { tell(window, 'blur'); full = null; setTimeout(() => { tell(window, 'orientationchange'); tell(document, 'fullscreenchange'); }); return Promise.resolve(); };
})();"""
STAYS = "new Promise(r => setTimeout(() => r(!!document.fullscreenElement), 900))"      # (0.4 s after a turn that was not told it is left)


async def turned_in_full_screen():
    """Part of `turning`: an iPad in full screen, turned."""
    p = await open_page()
    try:
        await p.device(768, 1024, touch=True, angle=0)
        await p.before(IPAD_FULL)
        await p.go()
        await p.touch([(150, 1022)])
        await p.touch([(2, 600)])
        before = [q['seatAt'] for q in (await p.state())['players']]
        await p.tap_on('#tg-fsbtn')
        await p.until('!!document.fullscreenElement')
        await p.device(768, 600, touch=True, angle=0)
        check('full screen on an iPad: a keyboard on the screen is not taken for a turn', await p.js(STAYS), True)
        await p.device(768, 1024, touch=True, angle=0)
        await p.until('TG.inspect().frame.lh === 1024')
        await p.device(1024, 768, touch=True, angle=90)
        left = await p.until('!document.fullscreenElement && TG.inspect().frame.angle === 90', 6)
        at = [q['seatAt'] for q in (await p.state())['players']]
        # the same spot of the glass, as the page lies now: (x, y) -> (y, 768 - x)
        check('turned there, which it does not say: full screen is left, and the seats stay under the fingers',
              [left, [round(dist(a, {'x': b['y'], 'y': 768 - b['x']})) for a, b in zip(at, before)]], [True, [0, 0]])
        check('... and why', await p.js(text('tg-note')), 'The screen was turned. In full screen the browser does not say which way, so full screen was left.')
        await p.shot('t4-left')

        # in a match: upright again is said, and played on; the other side is not
        await p.tap_on('#tg-fsbtn')
        await p.tap_on('#tg-start')
        await to_play(p)
        # (the angle comes a moment before the size)
        await p.js("(() => { __says = 0; __wide = 1024; dispatchEvent(new Event('orientationchange')); setTimeout(() => { __wide = 768; dispatchEvent(new Event('orientationchange')); }, 120); return 1; })()")
        stays = [await p.js(STAYS)]
        await p.device(768, 1024, touch=True, angle=0)
        await p.js('(delete window.__says, delete window.__wide, 1)')
        stays.append(await p.js(STAYS))
        s = await p.state()
        check('a match there, turned upright, which it says: played on', [stays, s['frame']['angle'], s['paused']], [[True, True], 0, False])
        await p.device(1024, 768, touch=True, angle=270)
        left = await p.until('!document.fullscreenElement && TG.inspect().frame.angle === 270', 6)
        s = await p.state()
        at = [q['seatAt'] for q in s['players']]
        check('... turned the other way, which it does not: out of full screen, the match waits, the seats under the fingers',
              [left, s['paused'], s['why'], [round(dist(a, {'x': 1024 - b['y'], 'y': b['x']})) for a, b in zip(at, before)]], [True, True, 'why_turned', [0, 0]])
        check('... its card says why, and has the button for full screen', [await p.js(text('tg-pause-why')), await p.js(text('tg-pause-fs'))],
              ['The screen was turned. In full screen the browser does not say which way, so full screen was left.', 'Full screen'])
        await p.shot('t5-paused')
        # full screen left by the player, in the middle of it
        await p.tap_on('#tg-pause-fs')
        await p.tap_on('#tg-resume')
        await p.until('!!document.fullscreenElement && TG.inspect().countIn === 0 && !TG.inspect().paused')
        await p.js('document.exitFullscreen().then(() => 1)')
        await p.until("TG.inspect().why === 'why_fullscreen'", 3)
        check('left by the player while playing: the match waits, and says that it was full screen that was left', [(await p.state())['paused'], await p.js(text('tg-pause-why'))], [True, 'Paused because full screen was left.'])
        await p.tap_on('#tg-endmatch')

        # from a part of the screen (two apps side by side) to the whole of it
        await p.device(500, 768, touch=True, angle=90)
        await p.until('TG.inspect().frame.lw === 500')
        await p.tap_on('#tg-fsbtn')
        await p.until('!!document.fullscreenElement')
        for w in (760, 1024):         # (it grows there, and is not at once as wide as the screen)
            await p.device(w, 768, touch=True, angle=90)
            await p.until(f'TG.inspect().frame.lw === {w}')
        check('from half of the screen into full screen: that is no turn', await p.js(STAYS), True)
        # one that tells of every turn, but has its size a second after its angle
        await p.js("(() => { __vendor = 'Google Inc.'; __says = 0; __wide = 1024; dispatchEvent(new Event('orientationchange')); return 1; })()")
        check('a tablet that is not Apple\'s, slow to turn: full screen stays', await p.js(STAYS), True)
        check('full screen on an iPad: no errors', p.errors, [])
    finally:
        await close_page(p)


async def turning():
    await turned_in_full_screen()
    p = await open_page()
    try:
        await p.device(1024, 768, touch=True, angle=90)
        await p.before(IPAD)
        await p.go()
        await p.touch([(150, 766)])
        x = (await p.state())['players'][0]['seatAt']['x']
        await p.device(768, 1024, touch=True, angle=0)
        await p.until('TG.inspect().frame.lw === 768 && TG.inspect().frame.angle === 0')
        s = await p.state()
        at = s['players'][0]['seatAt']
        check('an iPad turned upright, which counts its turns in a way of its own: the seat stays under the finger', [round(x), s['frame']['angle'], at['x'] < 60, round(at['y'])], [150, 0, True, 150])
        check('... no errors', p.errors, [])
    finally:
        await close_page(p)
    p = await open_page()
    try:
        # built upright (768 x 1024), lying on its side: the browser has turned the picture 90 degrees
        await p.device(1024, 768, touch=True, angle=90)
        await p.go()
        s = await p.state()
        check('turned: the page knows how the device is built', [s['frame']['angle'], s['frame']['pw'], s['frame']['ph']], [90, 768, 1024])
        await p.touch([(150, 766)])
        await p.touch([(1022, 600)])
        s = await p.state()
        before = [q['seatAt'] for q in s['players']]
        check('turned: the seats are where the fingers came down', [round(before[0]['x']), round(before[1]['y'])], [150, 600])
        await p.shot('t1-side')
        # the device is turned upright: the browser turns its picture back
        await p.device(768, 1024, touch=True, angle=0)
        await p.until('TG.inspect().frame.angle === 0 && TG.inspect().frame.lw === 768')
        await p.frames()
        s = await p.state()
        after = [q['seatAt'] for q in s['players']]
        # the same spot of the glass, as the upright page has it: (x, y) -> (768 - y, x)
        want = [{'x': 768 - b['y'], 'y': b['x']} for b in before]
        check('turned upright: the page follows', [s['frame']['angle'], s['frame']['pw'], s['frame']['ph']], [0, 768, 1024])
        check('... and the seats stay under the players\' fingers', [round(dist(a, w)) for a, w in zip(after, want)], [0, 0])
        await p.shot('t2-upright')
        await p.tap_on('#tg-addbot')
        await p.tap_on('#tg-start')
        await to_play(p)
        s = await p.state()
        await p.touch([(s['players'][0]['seatAt']['x'], s['players'][0]['seatAt']['y'])])
        check('turned: a tap on a seat taps its ship', (await p.state())['sim']['ships'][0]['taps'], 1)

        # the score's strip lies along what is the top, however the device is held
        await p.tap_on('#tg-pausebtn')
        await end_match(p, touch=True)
        for _ in range(3):
            await p.tap_on('.tg-pl-x')
        for angle, w, h in [(0, 768, 1024), (90, 1024, 768), (180, 768, 1024), (270, 1024, 768)]:
            await p.device(w, h, touch=True, angle=angle)
            await p.until(f'TG.inspect().frame.angle === {angle} && TG.inspect().frame.lw === {w}')
            await p.tap_on('#tg-addbot')
            await p.tap_on('#tg-addbot')
            await p.tap_on('#tg-start')
            await p.frames()
            d = await p.drawn()
            s = d['state']
            v, m, f = s['view'], s['sim'], s['frame']
            # the arena's upper edge as the screen is held, from its box on the screen as the device is built
            top = {0: v['oy'], 90: f['lh'] - v['ox'] - m['w'] * v['k'], 180: f['lh'] - v['oy'] - m['h'] * v['k'], 270: v['ox']}[angle]
            chips = s['chips']
            check(f'computers alone, the screen at {angle} degrees: the score in a strip at the top, upright, over the arena',
                  [s['frame']['strip'], chips['y'] + chips['h'] <= 48, all(q['turn'] == 0 and q['y'] < 48 for q in d['texts'] if q['s'] == '0'), top > 47.5], [48, True, True, True])
            await p.tap_on('#tg-pausebtn')
            await end_match(p, touch=True)
            await p.tap_on('.tg-pl-x')
            await p.tap_on('.tg-pl-x')
        check('turned: no errors', p.errors, [])
    finally:
        await close_page(p)


# ── Phones ──────────────────────────────────────────────────────────────────

async def card_fits(p, label):
    """The waiting room's card on the screen: whole, Start and the bar's
    buttons inside it and in reach, no word cut, nothing sideways, every
    player's last button to be scrolled to, and on a touch screen the edges
    at its sides left to the fingers."""
    await p.frames()
    fit = await p.js(
        "(() => { const card = document.getElementById('tg-lobby'), c = card.getBoundingClientRect(), s = document.getElementById('tg-stage').getBoundingClientRect(), out = [];"
        " const seen = (e) => e.getClientRects().length > 0, at = (e) => { const r = e.getBoundingClientRect(), h = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return !!h && (e.contains(h) || h.contains(e)); };"
        " if (!(c.left >= s.left && c.right <= s.right && c.top >= s.top && c.bottom <= s.bottom)) out.push('the card is off the screen');"
        " if (navigator.maxTouchPoints > 0 && Math.min(c.left - s.left, s.right - c.right) < TG.inspect().frame.rb + 12) out.push('no room for a finger beside the card');"
        " for (const e of [...document.querySelectorAll('.tg-head-end > *, #tg-start')].filter(seen)) { const r = e.getBoundingClientRect();"
        "   if (r.right > c.right - 4 || r.left < c.left || r.bottom > c.bottom || r.top < c.top || !at(e)) out.push('out of reach: ' + (e.id || e.className)); }"
        " for (const e of [card, ...card.querySelectorAll('.tg-lobby-body, .tg-lobby-main, .tg-lobby-side, .tg-btn, .tg-toggle, .tg-seg button, .tg-seg, .tg-quickbtn, .tg-title')].filter(seen))"
        "   if (e.scrollWidth > e.clientWidth + 1) out.push('wider than its room: ' + (e.id || e.className) + ' ' + e.scrollWidth + ' > ' + e.clientWidth);"
        " if (document.scrollingElement.scrollWidth > innerWidth) out.push('the page scrolls sideways');"
        " const x = [...document.querySelectorAll('.tg-pl-x')].pop(); if (x) { x.scrollIntoView({ block: 'nearest' }); if (!at(x)) out.push('the last player cannot be reached'); }"
        " document.querySelectorAll('.tg-lobby-body, .tg-lobby-main').forEach(e => { e.scrollTop = 0; });"
        " return out; })()")
    check(f'{label}: the card is on the screen, everything in it in reach', fit, [])


async def phones():
    p = await open_page()
    try:
        await p.device(390, 664, touch=True, dpr=3)
        await p.go()
        await card_fits(p, 'phone upright')
        ctl = await p.js(shown('.tg-ctl'))
        await p.touch([(195, 2)])
        s = await p.state()
        check('phone upright: the top edge is a seat (no button is in the way)', [len(s['players']), s['players'][0]['seat']['edge'] if s['players'] else None,
                                                                                  await p.js("!!document.querySelector('dialog[open]')")], [1, 0, False])
        await p.touch([(195, 662)])
        await p.tap_on('#tg-addbot')
        await card_fits(p, 'phone upright, three players')
        check('phone upright: how the buttons are set is said until someone is there, then the room is the players\'', [ctl, await p.js(shown('.tg-ctl'))], [[True], [False]])
        await p.shot('p1-upright-lobby')
        await p.js('(TG.test.warp(0.1), 1)')
        await p.tap_on('#tg-start')
        d = await p.drawn()
        rule = await p.js(text('tg-modedesc'))
        rows = [q for q in d['texts'] if len(q['s']) > 3 and q['s'] in rule]
        check('phone upright: before the first round the rule, in lines of much the same length', [' '.join(q['s'] for q in rows) == rule, len(rows) > 1, min([q['w'] for q in rows] or [0]) > 0.7 * max([q['w'] for q in rows] or [1])],
              [True, True, True])
        await to_play(p)
        await p.frames()
        s = await p.state()
        rb, chips = s['frame']['rb'], s['chips']
        seats = [q['seatAt'] for q in s['players'] if q['seatAt']]

        def clear(c):
            return all(max(c['x'] - q['x'], 0, q['x'] - c['x'] - c['w']) ** 2 + max(c['y'] - q['y'], 0, q['y'] - c['y'] - c['h']) ** 2 > (rb + 8) ** 2 for q in seats)
        check('phone upright: the computer\'s points are shown clear of the seats', bool(chips) and clear(chips), True)
        await p.shot('p2-upright-play')
        ok = await win_match(p, 0, 5)
        check('phone upright: at the end the three buttons on the card, each on one line', [ok, await p.js(
            "[...document.querySelectorAll('.tg-over-foot .tg-btn')].map(b => { const r = document.createRange(); r.selectNodeContents(b); return new Set([...r.getClientRects()].map(q => Math.round(q.top))).size; })")],
            [True, [1, 1, 1]])
        await p.shot('p2b-upright-over')
        check('phone upright: no errors', p.errors, [])
    finally:
        await close_page(p)
    p = await open_page()
    try:
        await p.device(844, 340, touch=True, dpr=3)
        await p.go()
        await card_fits(p, 'phone on its side')
        await p.touch([(2, 170)])
        await p.touch([(842, 170)])
        await card_fits(p, 'phone on its side, two players')
        check('phone on its side: the card in two columns', await p.js(
            "document.querySelector('.tg-lobby-side').getBoundingClientRect().left >= document.querySelector('.tg-lobby-main').getBoundingClientRect().right"), True)
        await p.shot('p3-side-lobby')
        await p.tap_on('#tg-start')
        await to_play(p)
        s = await p.state()
        await p.touch([(q['seatAt']['x'], q['seatAt']['y']) for q in s['players']])
        check('phone on its side: two thumbs, two taps', [sh['taps'] for sh in (await p.state())['sim']['ships']], [1, 1])
        await p.shot('p4-side-play')
        check('phone on its side: no errors', p.errors, [])
    finally:
        await close_page(p)


# ── Full screen ─────────────────────────────────────────────────────────────

async def fullscreen():
    """Brought to the front: headless Chrome refuses full screen ("not
    granted") to a tab without the focus, and after an Escape the page left
    to the browser (one that closed a dialog, say)."""
    p = await open_page()
    try:
        await p.device(1280, 800)
        await p.go()
        await p.call('Page.bringToFront')
        await p.click_on('#tg-setbtn')
        await p.js("(window.__closes = 0, document.getElementById('tg-settings').addEventListener('close', () => window.__closes++), 1)")
        await p.click_on('#tg-set-fs')
        ok = await p.until('!!document.fullscreenElement && window.__closes >= 1', 5)
        check('full screen from the settings: on, and the settings shown again on top of it', [ok, await p.js(opened('tg-settings')),
              await p.js("(r => !!document.elementFromPoint(r.left + r.width / 2, r.top + 20).closest('#tg-settings'))(document.getElementById('tg-settings').getBoundingClientRect())"),
              await p.js(text('tg-set-fs'))], [True, True, True, 'Leave full screen'])
        await p.click_on('#tg-set-fs')
        ok = await p.until('!document.fullscreenElement', 5)
        check('... and left from there too, the settings still in front', [ok, await p.js(opened('tg-settings'))], [True, True])
        await p.click_on('#tg-settings [data-close]')

        # a match in full screen: leaving it, by Esc or a swipe, pauses
        await join(p, 'a', 'l')
        await p.enter()
        await to_play(p)
        await p.escape()
        await p.click_on('#tg-pause-fs')
        on = await p.until('!!document.fullscreenElement', 5)
        check('full screen from the pause card, which stays, its button saying how to leave', [on, (await p.state())['paused'], await p.js(text('tg-pause-fs'))], [True, True, 'Leave full screen'])
        await p.click_on('#tg-resume')
        await p.until('TG.inspect().countIn === 0', 5)
        playing = not (await p.state())['paused']
        await p.js('document.exitFullscreen().then(() => 1)')
        check('leaving the full screen while playing pauses the match', [playing, await p.until('TG.inspect().paused', 5), await p.js(text('tg-pause-why'))], [True, True, 'Paused because full screen was left.'])
        check('full screen: no errors', p.errors, [])
    finally:
        await close_page(p)


# ── Football ────────────────────────────────────────────────────────────────

async def football():
    p = await open_page()
    try:
        await p.device(1280, 800)
        await p.go()
        await join(p, 'a', 'l')
        await p.click_on('#tg-addbot')
        check('football: off at first, the balls\' count hidden', [(await p.state())['game'], await p.js(hidden('tg-balls'))], ['ships', True])
        await pick(p, 'ball')
        s = await p.state()
        check('football chosen: shown, kept, the balls\' count offered, no teams to choose and no extras', [s['game'], await p.js("document.querySelector('[data-mode=\"ball\"]').getAttribute('aria-pressed')"),
              await p.js(KEPT + '.mode'), await p.js(f"[{hidden('tg-balls')}, {hidden('tg-teams')}, {hidden('tg-extras')}]")], ['ball', 'true', 'ball', [False, True, True]])
        check('... the players in two teams, by turns, listed under their teams by their shapes', [[q['team'] for q in s['players']], await p.js(TEAMS_SHOWN)],
              [[0, 1, 0], ['Red team:', 'Circle', 'Triangle', 'Blue team:', 'Square']])
        check('... each with a button that says where it would move them', await p.js("[...document.querySelectorAll('.tg-pl-team')].map(b => b.getAttribute('aria-label'))"),
              ['Circle: move to the Blue team', 'Triangle: move to the Blue team', 'Square: move to the Red team'])
        check('... the waiting room plays football: a ball, no spheres', [s['sim']['game'], len(s['sim']['balls']), s['sim']['bullets']], ['ball', 1, 0])
        await p.click_on('.tg-pl-team', 2)
        check('the arrows move the player to the other team', [[q['team'] for q in (await p.state())['players']], await p.js(SAID)], [[0, 0, 0], 'Square now plays for the Red team'])
        dim = await p.js(START_DIM)
        await p.enter()
        check('one team empty: no match, and a word why', [dim, (await p.state())['mode'], await p.js(NOTE)],
              ['true', 'lobby', 'Each team needs a player: the arrows by a name move that player to the other team.'])
        await p.click_on('.tg-pl-team', 1)
        await p.click_on('[data-balls="2"]')
        await p.click_on('[data-target="3"]')
        s = await p.state()
        check('two balls chosen: the waiting room has two', [s['balls'], len(s['sim']['balls']), [q['team'] for q in s['players']], await p.js(START_DIM)], [2, 2, [0, 1, 0], 'false'])
        await p.shot('f1-lobby')
        await begin(p)
        s = await p.state()
        check('Enter starts the football match', [s['mode'], s['sim']['game'], s['sim']['practice'], len(s['sim']['balls']), s['sim']['teams']], ['play', 'ball', False, 2, [0, 0]])
        check('... each team in its own half', [sh['x'] < s['sim']['w'] / 2 for sh in s['sim']['ships']], [True, False, True])
        check('the round starts', await to_play(p), True)
        await p.key('KeyA', 'a', 'a')
        check('a key taps its ship in football too', (await p.state())['sim']['ships'][0]['taps'], 1)
        await p.until('TG.inspect().sim.roundTime > 1', 5)
        check('no spheres in football', (await p.state())['sim']['bullets'], 0)
        ok = await p.until(f'TG.inspect().sim.teams[0] === 1 && {HOLD}', 3, 'TG.test.goal(0)')
        check('a goal: the Red team\'s point, and it is said', [ok, await p.js(SAID)], [True, 'Red team scores!'])
        d = await p.drawn()
        check('... and written on the floor for a moment', 'Red team scores!' in [q['s'] for q in d['texts']], True)
        await p.slow()
        await p.shot('f2-goal')
        ok = await win_match(p, 0, 2)
        s = await p.state()
        check('three goals: the Red team wins the match', [ok, s['sim']['champTeam'], s['sim']['teams']], [True, 0, [3, 0]])
        check('... the end card names the team', await p.js(TITLE), 'Red team wins!')
        got = await p.js(LINES)
        check('... and lists the teams with their goals, and under each its players', [[q[0], q[3]] for q in got], [['Red team', '3 goals'], ['Circle', ''], ['Triangle', ''], ['Blue team', '0 goals'], ['Square', '']])
        check('... with what each player did', all(re.fullmatch(r'(1 goal|\d+ goals)(, (1 own goal|\d+ own goals))?', q[1]) for q in got if q[0] in ('Circle', 'Triangle', 'Square')), True)
        check('... and who scored, goal by goal', await p.js(ROUNDS), ['Round 1: Red team', 'Round 2: Red team', 'Round 3: Red team'])
        await p.shot('f3-over')
        await p.enter()
        s = await p.state()
        check('Enter plays again, from nothing', [s['sim']['teams'], s['mode']], [[0, 0], 'play'])
        await p.escape()
        await end_match(p)
        await pick(p, 'ships')
        s = await p.state()
        check('back to the last ship: no balls, the players by their colours', [s['game'], s['sim']['game'], await p.js(hidden('tg-balls')), await p.js(NAMES_SHOWN)],
              ['ships', 'ships', True, ['Red', 'Blue', 'Yellow']])
        check('football: no errors', p.errors, [])
    finally:
        await close_page(p)
    p = await open_page()
    try:
        await p.device(1024, 768, touch=True)
        await p.go()
        await pick(p, 'ball', touch=True)
        for x, y in [(2, 250), (1022, 250), (2, 520), (1022, 520)]:
            await p.touch([(x, y)])
        check('football on an iPad: players start in the team whose goal is on their side', [q['team'] for q in (await p.state())['players']], [0, 1, 0, 1])
        await begin(p, touch=True)
        s = await p.state()
        check('... and in their own half, by their seats', [sh['screen']['x'] < 512 for sh in s['sim']['ships']], [True, False, True, False])
        await to_play(p)
        s = await p.state()
        await p.touch([(q['seatAt']['x'], q['seatAt']['y']) for q in s['players']])
        check('... four fingers, four ships', [sh['taps'] for sh in (await p.state())['sim']['ships']], [1, 1, 1, 1])
        await p.shot('f4-ipad')
        check('football on an iPad: no errors', p.errors, [])
    finally:
        await close_page(p)


# ── The other games ─────────────────────────────────────────────────────────

# what each game must show a moment into its first round
SIGN = {
    'paint': "TG.inspect().sim.painted > 0",
    'tag': "TG.inspect().sim.it >= 0 && TG.inspect().sim.fuse <= 12",
    'collect': "TG.inspect().sim.stars.filter(q => q.live).length >= 3",
    'king': "!!TG.inspect().sim.zone",
    'coop': "TG.inspect().sim.hazards > 0",
    'trails': "TG.inspect().sim.trail > 0",
    'race': "TG.inspect().sim.prog.length === 2",
}
# what the end card says each player did
DID = {
    'paint': r'at best \d+ % of the floor', 'tag': r'passed it on (once|\d+ times)', 'collect': r'1 star|\d+ stars', 'king': r'1 second in the circle|\d+ seconds in the circle',
    'trails': r'1 hit|\d+ hits', 'race': r'best lap 12\.3 s|',
}


async def games():
    p = await open_page()
    try:
        await p.device(1280, 800)
        await p.go()
        await p.click_on('#tg-modebtn')
        check('the Game button opens the list of the ten games, the one being played marked', [
            await p.js(opened('tg-modes')),
            await p.js("[...document.querySelectorAll('#tg-modelist [data-mode]')].map(b => b.querySelector('.tg-modeitem-name').textContent)"),
            await p.js("[...document.querySelectorAll('#tg-modelist [aria-pressed=\"true\"]')].map(b => b.getAttribute('data-mode'))")],
            [True, list(EN.values()), ['ships']])
        check('... each with a picture of its own', await p.js(
            "[...document.querySelectorAll('#tg-modelist [data-mode]')].every(b => b.querySelector('use').getAttribute('href') === '#tg-pic-' + b.getAttribute('data-mode') && !!document.getElementById('tg-pic-' + b.getAttribute('data-mode')))"), True)
        await p.click_on('#tg-modes [data-close]')
        await p.click_on('[data-target="3"]')
        await join(p, 'a', 'l')
        for game in ['paint', 'tag', 'collect', 'king', 'trails', 'race']:
            await pick(p, game)
            s = await p.state()
            check(f'{game}: chosen, named, said what it is, pictured, and played in the waiting room', [
                s['game'], await p.js(text('tg-modename')), len(await p.js(text('tg-modedesc'))) > 20, await p.js("document.getElementById('tg-modepic').getAttribute('href')"),
                s['sim']['game'], s['sim']['practice']], [game, EN[game], True, '#tg-pic-' + game, game, True])
            check(f'{game}: teams offered only where the game has them, extras only in the last ship and mixed', await p.js(f"[{hidden('tg-teams')}, {hidden('tg-extras')}]"),
                  [game not in ('paint', 'collect', 'king'), True])
            await p.enter()
            ok = await to_play(p)
            shows = await p.until(SIGN[game], 4)
            check(f'{game}: the match starts and the game is on', [ok, shows, (await p.state())['sim']['game']], [True, True, game])
            if game == 'race':
                await fly_lap(p, 12.34)
            ok = await win_match(p)
            s = await p.state()
            check(f'{game}: three rounds to Red, and the match is won', [ok, s['sim']['champion'], s['players'][0]['score'], await p.js(TITLE)], [True, 0, 3, 'Red wins!'])
            got = await p.js(LINES)
            check(f'{game}: what each player did', [bool(got[0][1]), [q[1] for q in got if not re.fullmatch(DID[game], q[1])]], [True, []])
            await p.shot(f'g-{game}')
            await p.click_on('#tg-toplayers')

        # teams in paint
        await pick(p, 'paint')
        await p.click_on('#tg-teams')
        s = await p.state()
        check('paint in teams: chosen and kept, the players on two teams', [s['teams'], await p.js(KEPT + '.teams'), await p.js("document.getElementById('tg-teams').getAttribute('aria-pressed')"),
              await p.js(TEAMS_SHOWN), s['sim']['teamsOn']], [True, True, 'true', ['Red team:', 'Circle', 'Blue team:', 'Square'], True])
        await p.enter()
        ok = await win_match(p)
        s = await p.state()
        got = await p.js(LINES)
        check('paint in teams: the Red team wins, by points; the floor is said of the team, not of its players', [ok, s['sim']['champTeam'], s['sim']['teams'], await p.js(TITLE), got[0][3],
              [bool(re.fullmatch(DID['paint'], q[1])) for q in got]], [True, 0, [3, 0], 'Red team wins!', '3 points', [True, False, True, False]])
        await p.click_on('#tg-toplayers')
        await p.click_on('#tg-teams')
        check('teams off again', [(await p.state())['sim']['teamsOn'], await p.js(NAMES_SHOWN)], [False, ['Red', 'Blue']])

        # together: one player can play; how long they lasted, and the best kept
        await p.click_on('.tg-pl-x', 1)
        await pick(p, 'coop')
        check('together: no points to play to, and one player is enough', [await p.js(hidden('tg-target')), await p.js("getComputedStyle(document.querySelector('.tg-opts')).display"), await p.js(START_DIM)], [True, 'none', 'false'])
        await p.enter()
        ok = await to_play(p)
        shows = await p.until(SIGN['coop'], 5)
        check('together: alone against the cannon, which fires', [ok, shows], [True, True])
        await p.js('(TG.test.shield(true), 1)')
        # it ends at 3.96 s or a little more: 0:03 whoever says it, now and later
        await p.until('TG.inspect().sim.roundTime > 1 && (TG.test.clock(3.955), TG.test.win(0))', 6)
        ok = await ended(p)
        s = await p.state()
        lasted = s['sim']['survived']
        check('together: when everyone is down it is over, and says how long', [ok, 3.955 < lasted < 4, (await p.js(TITLE)).startswith('You lasted 0:03')], [True, True, True])
        check('... and the best for one player is kept, and said, with no confetti for the first', [0 <= lasted - s['best'].get('1', 0) < 0.011, 0 <= lasted - (await p.js(KEPT + ".best['1']") or 0) < 0.011,
              await p.js("document.querySelector('.tg-st-coop').textContent"), await p.js('window.__over.confetti')], [True, True, 'Best so far: 0:03', 0])
        await p.shot('g-coop')
        await p.enter()
        await to_play(p)
        d = await p.drawn()
        check('... and shown beside the next one\'s time', d['state']['line'], 'Together · best 0:03')
        await p.js('(TG.test.shield(true), 1)')
        await p.hurried(f'TG.inspect().sim.roundTime > {lasted + 3} && TG.test.win(0)', 6, 8)
        await ended(p)
        s = await p.state()
        check('... beaten, a new best, with confetti', [await p.js("document.querySelector('.tg-st-coop').textContent"), 0 <= s['sim']['survived'] - s['best']['1'] < 0.011, await p.js('window.__over.confetti') > 0],
              ['A new best!', True, True])
        await p.click_on('#tg-toplayers')
        check('the other games: no errors', p.errors, [])
    finally:
        await close_page(p)


async def faster():
    """Fast forward while only computer players are left in a round."""
    why, label = "document.querySelector('#tg-ffbtn .tg-ff-why').textContent", text('tg-ff-label')
    async def rate():
        """How fast the round goes: the game's seconds in one of the page's."""
        d = await p.seconds('took > 0.7', 'TG.inspect().sim.roundTime')
        return (d['now'] - d['was']) / d['took']
    p = await open_page()
    try:
        await p.device(1280, 800)
        await p.go()
        await join(p, 'a')
        await p.click_on('#tg-addbot')
        await p.click_on('#tg-addbot')
        await p.js('TG.test.seed(5)')
        await p.enter()
        ok = await to_play(p)
        await p.frames(10)
        s = await p.state()
        check('fast forward: not offered while a person still plays the round', [ok, s['ffShown'], await p.js(hidden('tg-ffbtn'))], [True, False, True])
        await p.js('TG.test.out(0)')
        there = await p.until('TG.inspect().ffShown', 3)
        check('the person out, only computers left: Fast forward, saying why', [there, await p.js(hidden('tg-ffbtn')), await p.js(why), await p.js(label)],
              [True, False, 'Only computer players left', 'Fast forward'])
        mid = await p.js("(() => { const r = document.getElementById('tg-ffbtn').getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; })()")
        check('... in the middle of the arena, below the centre', [abs(mid[0] - 640) <= 2, 480 < mid[1] < 620], [True, True])
        await p.shot('ff-offered')
        normal = await rate()
        await p.click_on('#tg-ffbtn')
        s = await p.state()
        check('a click: fast forward on, and the button says how to go back', [s['ff'], s['ffSpeed'], await p.js("document.getElementById('tg-ffbtn').getAttribute('aria-pressed')"), await p.js(label)],
              [True, 5, 'true', 'Normal speed'])
        quick = await rate()
        check(f'... the round goes several times as fast ({quick / max(normal, 1e-6):.1f} times)', quick > 3 * normal, True)
        await p.click_on('#tg-ffbtn')
        check('another click: the normal speed again', [(await p.state())['ff'], await p.js(label)], [False, 'Fast forward'])
        await p.click_on('#tg-ffbtn')
        await p.js('TG.test.finishRound(1)')
        ended = await p.until("TG.inspect().sim.phase !== 'play'", 4)
        s = await p.state()
        check('the round over: fast forward off, the button gone', [ended, s['ff'], await p.js(hidden('tg-ffbtn'))], [True, False, True])
        await to_play(p)
        await p.frames(5)
        s = await p.state()
        check('the next round, the person back in it: no button', [s['ffShown'], s['sim']['ships'][0]['alive']], [False, True])
        await p.js('(TG.test.shield(true), TG.test.out(0), 1)')
        await p.until('TG.inspect().ffShown', 3)
        await p.click_on('#tg-pausebtn')
        check('paused: the button is not over the pause card', await p.js(hidden('tg-ffbtn')), True)
        count = await p.js("(document.getElementById('tg-resume').click(), TG.inspect().countIn)")
        back = await p.until('TG.inspect().ffShown', 3)
        await p.js("(document.querySelector('[name=\"tg-lang\"][value=\"sv\"]').click(), 1)")
        check('playing on, it is back, with no count (no one is taken by surprise); in Swedish', [back, count, await p.js(why), await p.js(label)],
              [True, 0, 'Bara datorspelare kvar', 'Spola fram'])
        await p.js("(document.querySelector('[name=\"tg-lang\"][value=\"en\"]').click(), 1)")
        await p.click_on('#tg-pausebtn')
        await end_match(p)

        # computers alone: offered from the start, in a game where no one is out too
        await p.click_on('.tg-pl-x')
        await p.enter()
        await to_play(p)
        there = await p.until('TG.inspect().ffShown', 3)
        check('two computers alone, the last ship: offered from the start', [there, [q['kind'] for q in (await p.state())['players']]], [True, ['bot', 'bot']])
        await p.js("window.dispatchEvent(new Event('blur'))")
        check('... and the window left for another: they play on, no one is waited for', (await p.state())['paused'], False)
        await p.click_on('#tg-pausebtn')
        await end_match(p)
        await pick(p, 'ball')
        await p.enter()
        await to_play(p)
        check('... and at football', await p.until('TG.inspect().ffShown', 3), True)
        await p.click_on('#tg-pausebtn')
        await end_match(p)
        check('fast forward: no errors', p.errors, [])
    finally:
        await close_page(p)
    p = await open_page()
    try:
        await p.device(1024, 768, touch=True)
        await p.go()
        await p.touch([(200, 766)])
        await p.tap_on('#tg-addbot')
        await p.tap_on('#tg-addbot')
        await p.tap_on('#tg-start')
        await to_play(p)
        await p.js('(TG.test.shield(true), TG.test.out(0), 1)')
        there = await p.until('TG.inspect().ffShown', 3)
        await p.tap_on('#tg-ffbtn')
        check('iPad: a finger on Fast forward', [there, (await p.state())['ff']], [True, True])
        await p.shot('ff-ipad')
        check('iPad, fast forward: no errors', p.errors, [])
    finally:
        await close_page(p)


CTL_TEXT = text('tg-ctl-text')


async def way(p, i):
    """How ship i goes, every press played: a right (clockwise) or left circle, or straight on."""
    sh = (await played(p))['sim']['ships'][i]
    return 'fly' if sh['mode'] == 'fly' else ('cw' if sh['spin'] == 1 else 'ccw')


async def controls():
    """The buttons, from the settings: which way one button turns, two
    buttons each (left and right), and hold to turn."""
    p = await open_page()
    try:
        await p.device(1280, 800)
        await p.go()
        check('controls: the waiting room says how the buttons are set', await p.js(CTL_TEXT), 'One button each: tap to circle clockwise, tap again to fly straight on.')
        await p.click_on('#tg-ctl')
        check('... a click on it opens the settings: one button, clockwise, taps, the normal speed', [await p.js(opened('tg-settings')), await p.js(CHOSEN),
              await p.js("document.getElementById('tg-set-spin').disabled")], [True, ['tg-buttons=1', 'tg-spin=1', 'tg-hold=0', 'tg-speed=normal', 'tg-lang=en'], False])
        await p.click_on('input[name="tg-spin"][value="-1"]')
        s = await p.state()
        check('anticlockwise: chosen, kept, said, and the waiting room turns that way', [s['controls'], await p.js(KEPT + '.spin'), await p.js(CTL_TEXT), s['sim']['spin']],
              [{'spin': -1, 'buttons': 1, 'hold': False}, -1, 'One button each: tap to circle anticlockwise, tap again to fly straight on.', -1])
        await p.shot('c0-settings')
        await p.click_on(DONE)
        await join(p, 'a')
        th = (await p.state())['sim']['ships'][0]['th']
        await p.frames(8)
        s = await p.state()
        check('... a player who joins circles anticlockwise', [s['sim']['ships'][0]['spin'], s['sim']['ships'][0]['th'] < th], [-1, True])
        await p.js(f'({SLOWLY}, 1)')
        await p.key('KeyA', 'a', 'a')
        w1 = await way(p, 0)
        await p.js(MIDDLE)
        await p.key('KeyA', 'a', 'a')
        check('... and a tap there and another: straight on, then a left circle', [w1, await way(p, 0)], ['fly', 'ccw'])
        await p.js('(TG.test.warp(1), 1)')

        # two buttons each
        await p.click_on('#tg-setbtn')
        await p.click_on('input[name="tg-buttons"][value="2"]')
        s = await p.state()
        check('two buttons each: chosen and kept, one button\'s way set aside, and the words say so', [
            s['controls']['buttons'], await p.js(KEPT + '.buttons'), await p.js("document.getElementById('tg-set-spin').disabled"), await p.js(CTL_TEXT), await p.js(text('tg-lead-keys'))],
            [2, 2, True, 'Two buttons each: tap one to turn that way, the same one again to fly straight on.',
             'Try your buttons while you wait. More players: press a key or a mouse button for turning left, then another for turning right.'])
        check('... Red waits for a second button, and is told so; the ships start clockwise', [s['players'][0]['how'], s['players'][0]['waiting'], await p.js(NOTE),
              s['sim']['spin'], s['sim']['buttons']], ['left: key A; right: press one', True, 'Red: press a key or button for turning right.', 1, 2])
        await p.click_on(DONE)
        await p.key('KeyS', 's', 's')
        s = await p.state()
        check('a second key is Red\'s right one', [len(s['players']), s['players'][0]['control2'], s['players'][0]['how'], s['players'][0]['waiting'], await p.js(NOTE)],
              [1, 'k:KeyS', 'left: key A; right: key S', False, ''])
        await join(p, 'l')
        await p.enter()
        s = await p.state()
        check('Blue joins by L, and no match starts while Blue has no right key', [s['mode'], s['players'][1]['how'], await p.js(NOTE), await p.js(START_DIM)],
              ['lobby', 'left: key L; right: press one', 'Blue: press a key or button for turning right.', 'true'])
        await p.key('Semicolon', 'ö', 'ö')
        await p.click(200, 700, 'left')
        await p.click(200, 700, 'right')
        check('Blue\'s right is Ö; the mouse\'s left and right buttons are one player', [q['how'] for q in (await p.state())['players']],
              ['left: key A; right: key S', 'left: key L; right: key Ö', 'left: left mouse button; right: right mouse button'])
        await p.shot('c1-two-lobby')
        hows = [q['how'] for q in (await p.state())['players']]
        await p.enter()
        await p.reload()
        await p.click_on('#tg-same')
        s = await p.state()
        check('two buttons each: the same players the next time, each with both', [[q['how'] for q in s['players']], [q['waiting'] for q in s['players']], await p.js(START_DIM)], [hows, [False] * 3, 'false'])
        await begin(p)
        s = await p.state()
        check('the match starts with two buttons each', [s['mode'], s['sim']['buttons'], s['sim']['spin']], ['play', 2, 1])
        d = await p.drawn()
        check('... each ship\'s two buttons written by it, left and right', [q for q in ('A  ↺ ↻  S', 'L  ↺ ↻  Ö', 'left click  ↺ ↻  right click') if q not in [r['s'] for r in d['texts']]], [])
        await p.shot('c1b-two-countdown')
        await to_play(p, SLOWLY)
        ways = [await way(p, 0)]
        for ch in 'ssaaa':
            if ways[-1] == 'fly':
                await p.js(MIDDLE)
            await p.key('Key' + ch.upper(), ch, ch)
            ways.append(await way(p, 0))
        check('Red circling right: S (right) straight on, S a right circle, A (left) a left circle, A straight on, A a left circle', ways, ['cw', 'fly', 'cw', 'ccw', 'fly', 'ccw'])
        await p.click(640, 400, 'right')
        w1 = await way(p, 2)
        await p.click(640, 400, 'left')
        check('the mouse: the right button flies Yellow straight on from its right circle, the left one a left circle', [w1, await way(p, 2)], ['fly', 'ccw'])
        await p.shot('c2-two-play')

        # hold to turn
        await p.escape()
        await end_match(p)
        await p.click_on('#tg-setbtn')
        await p.click_on('input[name="tg-hold"][value="1"]')
        await p.click_on(DONE)
        check('hold to turn: chosen, kept and said', [await p.js(KEPT + '.hold'), await p.js(CTL_TEXT)], [True, 'Two buttons each: hold one to turn that way, let go to fly straight on.'])
        await p.enter()
        await to_play(p, SLOWLY)
        await p.frames(12)
        check('held, the round starts with no button down: every ship flies straight on', [sh['mode'] for sh in (await p.state())['sim']['ships']], ['fly', 'fly', 'fly'])
        await p.js(MIDDLE)
        ways = []
        for press, ch in [(p.key_down, 'a'), (p.key_down, 's'), (p.key_up, 's'), (p.key_up, 'a')]:
            await press('Key' + ch.upper(), ch)
            ways.append(await way(p, 0))
        check('Red holds A: a left circle; S too: right, the last pressed; S let go: left again; A let go: straight on', ways, ['ccw', 'cw', 'ccw', 'fly'])
        await p.escape()
        await end_match(p)
        await p.key_down('KeyA', 'a', 'a')
        await p.enter()
        await to_play(p, SLOWLY)
        await p.frames(12)
        check('A held through the start: Red circles left from the first moment, Blue flies', [await way(p, 0), await way(p, 1)], ['ccw', 'fly'])
        await p.key_up('KeyA', 'a')
        check('... and straight on when A comes up', await way(p, 0), 'fly')

        # back to one button: everyone keeps their first
        await p.escape()
        await end_match(p)
        await p.click_on('#tg-setbtn')
        await p.click_on('input[name="tg-buttons"][value="1"]')
        s = await p.state()
        check('back to one button: each player keeps the first, the way chosen before is back', [[q['how'] for q in s['players']], s['sim']['spin'],
              await p.js("document.getElementById('tg-set-spin').disabled")], [['key A', 'key L', 'left mouse button'], -1, False])
        await p.click_on(DONE)
        await p.enter()
        await to_play(p, SLOWLY)
        await p.frames(12)
        ways = [await way(p, 0)]
        await p.key_down('KeyA', 'a', 'a')
        ways.append(await way(p, 0))
        await p.key_up('KeyA', 'a')
        ways.append(await way(p, 0))
        check('one button held, anticlockwise: straight on from the start, a left circle while A is down, straight on when it comes up', ways, ['fly', 'ccw', 'fly'])
        await p.escape()
        await end_match(p)
        await p.click_on('#tg-setbtn')
        await p.click_on('input[name="tg-lang"][value="sv"]')
        check('the settings in Swedish', await p.js("[...document.querySelectorAll('#tg-settings legend')].map(l => l.textContent)"),
              ['Ljud och bild', 'Knappar per spelare', 'Med en knapp svänger skeppen', 'Tryck', 'Spelets fart', 'Språk', 'Som app, och utan uppkoppling', 'Sparat i den här webbläsaren'])
        check('... and the line in the waiting room', await p.js(CTL_TEXT), 'En knapp var: håll inne för att cirkla moturs, släpp för att flyga rakt fram.')
        await p.click_on('input[name="tg-lang"][value="en"]')
        await p.click_on(DONE)
        check('controls on a computer: no errors', p.errors, [])
    finally:
        await close_page(p)


async def pills():
    """Two buttons each on a touch screen: a seat is a pill of two halves."""
    p = await open_page()
    try:
        await p.device(1024, 768, touch=True)
        await p.go()
        await p.tap_on('#tg-setbtn')
        await p.tap_on('input[name="tg-buttons"][value="2"]')
        await p.tap_on(DONE)
        check('iPad, two buttons each: the touch screen\'s words say so', await p.js(text('tg-lead-touch')),
              'Tap the edge of the screen where you sit: that spot is your two buttons, the left half turning left and the right half right.')
        check('... and Play now\'s', await p.js(text('tg-solo-how')), 'Your two buttons: at the bottom edge')
        for x, y in [(300, 766), (600, 2), (1022, 380)]:
            await p.touch([(x, y)])
        s = await p.state()
        rb, half = s['frame']['rb'], s['frame']['half']
        a, b, c = s['players']
        check('... a seat is a pill twice as long as a round one, its halves on the player\'s left and right: the bottom seat\'s left on the left, '
              'the top seat\'s on the right, the right-hand seat\'s at the bottom', [half == 2 * rb, a['halves'][0]['x'] < a['halves'][1]['x'],
              b['halves'][0]['x'] > b['halves'][1]['x'], c['halves'][0]['y'] > c['halves'][1]['y']], [True, True, True, True])
        await p.touch([(a['seatAt']['x'] + half * 1.4, 766)])
        s = await p.state()
        gaps = [dist(x['seatAt'], y['seatAt']) for k, x in enumerate(s['players']) for y in s['players'][k + 1:]]
        check('a tap beside a pill: a new seat, moved along to fit', [len(s['players']), min(gaps) >= 2 * half + 4 - 0.5], [4, True])
        await p.shot('c3-ipad-pills')
        await p.tap_on('#tg-start')
        await to_play(p, SLOWLY)
        s = await p.state()
        pb = await p.js("(r => ({ x: r.left + r.width / 2, y: r.top + r.height / 2 }))(document.getElementById('tg-pausebtn').getBoundingClientRect())")
        check('the pause button is clear of every pill', min(dist(pb, q['seatAt']) for q in s['players']) > half + 20, True)
        ways = [await way(p, 0)]
        for k in [0, 1, 1]:
            q = s['players'][0]['halves'][k]
            await p.touch([(q['x'], q['y'])])
            ways.append(await way(p, 0))
        check('Red taps the left half: a left circle; the right half: a right circle; again: straight on', ways, ['cw', 'ccw', 'cw', 'fly'])
        q = s['players'][1]['halves'][0]
        await p.touch([(q['x'], q['y'])])
        check('Blue, across the table, taps the left half as Blue sees it (the screen\'s right): a left circle', await way(p, 1), 'ccw')
        await p.tap_on('#tg-pausebtn')
        await end_match(p, touch=True)
        await p.tap_on('#tg-setbtn')
        await p.tap_on('input[name="tg-hold"][value="1"]')
        await p.tap_on(DONE)
        await p.tap_on('#tg-start')
        await to_play(p, SLOWLY)
        await p.frames(12)
        q = (await p.state())['players'][0]['halves'][0]
        ways = [await way(p, 0)]
        await p.touch_down([(q['x'], q['y'])])
        ways.append(await way(p, 0))
        await p.frames(12)
        await p.shot('c4-ipad-held')
        ways.append(await way(p, 0))
        await p.touch_up()
        ways.append(await way(p, 0))
        check('held: straight on from the start, a finger kept on the left half a left circle, lifted straight on', ways, ['fly', 'ccw', 'ccw', 'fly'])
        check('two buttons on an iPad: no errors', p.errors, [])
    finally:
        await close_page(p)

    p = await open_page()
    try:
        await p.device(844, 340, touch=True, dpr=3)
        near = [{'kind': 'touch', 'seat': {'edge': 2, 'f': f}, 'colour': k, 'team': k, 'name': ''} for k, f in enumerate((0.5, 0.58))]
        await p.go({'buttons': 2, 'last': near})
        await p.tap_on('#tg-same')
        s = await p.state()
        a, b = s['players']
        check('the same players with two buttons each, whose seats were round the last time: moved apart to fit, each ship in front of its seat', [dist(a['seatAt'], b['seatAt']) >= 2 * s['frame']['half'] + 3.5,
              [abs(q['seatAt']['x'] - (sh['screen']['x'] - 8 * s['view']['k'] * math.cos(sh['th']))) < 3 for q, sh in zip(s['players'], s['sim']['ships'])]], [True, [True, True]])
        await p.tap_on('.tg-pl-x')
        await p.tap_on('.tg-pl-x')
        await p.js("(document.querySelector('[name=\"tg-hold\"][value=\"1\"]').click(), 1)")
        await p.touch([(2, 170)])
        await p.touch([(842, 170)])
        await card_fits(p, 'two buttons each, held, on a phone on its side')
        s = await p.state()
        half = s['frame']['half']
        check('... two pills, inside the screen', all(half + 6 <= q['seatAt']['y'] <= 340 - half - 6 for q in s['players']) and len(s['players']) == 2, True)
        await p.shot('c5-phone-pills')
    finally:
        await close_page(p)

    p = await open_page()
    try:
        await p.device(320, 1024, touch=True)
        await p.go({'last': [{'kind': 'touch', 'seat': {'edge': e, 'f': f}, 'colour': e, 'team': 0, 'name': ''} for e, f in ((1, 0.35), (3, 0.7))]})
        await p.tap_on('#tg-same')
        s = await p.state()
        check('a tall window, the arena in the middle of it: each ship at its seat\'s height', [s['view']['oy'] > 60,
              [abs(q['seatAt']['y'] - (sh['screen']['y'] - 8 * s['view']['k'] * math.sin(sh['th']))) < 3 for q, sh in zip(s['players'], s['sim']['ships'])]], [True, [True, True]])
    finally:
        await close_page(p)


# ── The waiting room on every screen ────────────────────────────────────────

def kept_players(n, touch, named=True):
    """A last match of n players as the page keeps one: by keys, or at the edges of a touch screen."""
    names = ['Anna', 'Birger', 'Cecilia', 'Maximiliana', 'Elsa', 'Farfar', 'Gunnel', 'Åke']
    seats = [(2, 0.2), (2, 0.5), (2, 0.8), (0, 0.2), (0, 0.5), (0, 0.8), (3, 0.5), (1, 0.5)]
    out = []
    for k in range(n):
        q = {'name': names[k] if named else '', 'colour': k, 'team': k % 2, 'shield': k == 2}
        q.update({'kind': 'touch', 'seat': {'edge': seats[k][0], 'f': seats[k][1]}} if touch else {'kind': 'key', 'info': {'code': 'Key' + 'AFKZQTUP'[k], 'key': 'afkzqtup'[k]}})
        out.append(q)
    return out


async def room():
    """The waiting room: on thirteen screens, with no one there and with eight players, in teams or not, in both languages."""
    for touch, sizes in [(False, [(1920, 1080), (1280, 800), (1280, 720), (1024, 600), (700, 560), (320, 480)]),
                         (True, [(1024, 768), (768, 1024), (390, 664), (844, 340), (360, 560), (667, 320), (320, 480)])]:
        p = await open_page()
        try:
            await p.device(*sizes[0], touch=touch)
            await p.go({'last': kept_players(8, touch), 'extras': True})
            # a computer's scrollbars, which take their room (headless Chrome has none)
            await p.js("(document.head.append(Object.assign(document.createElement('style'), { id: 'bars', textContent:"
                       " '* { scrollbar-width: auto !important; scrollbar-color: auto !important; } ::-webkit-scrollbar { width: 15px; height: 15px; }' })), 1)")
            for lang in ('en', 'sv'):
                await p.js(f"(document.querySelector('[name=\"tg-lang\"][value=\"{lang}\"]').click(), 1)")
                for w, h in sizes:
                    where = f'{w} x {h}, {lang}'
                    await p.device(w, h, touch=touch)
                    await p.until(f'innerWidth === {w} && TG.inspect().frame.lw === {w}')
                    # not on a phone or a tablet; the smallest of them stands for a laptop with a touch screen too, zoomed in
                    await p.js(f"(document.getElementById('bars').disabled = {json.dumps(touch and w > 320)}, 1)")
                    await card_fits(p, f'{where}, no one there')
                    if lang == 'en':
                        await p.shot(f'r-{w}x{h}-empty')
                    await p.js("(document.getElementById('tg-same').click(), 1)")
                    check(f'{where}: eight players are back', len((await p.state())['players']), 8)
                    await card_fits(p, f'{where}, eight players')
                    if w == 320:
                        check(f'{where}: beside the card\'s scrollbar', await p.js("(e => e.offsetWidth - e.clientWidth >= 15)(document.querySelector('#tg-lobby .tg-lobby-body'))"), True)
                    await p.js("(document.getElementById('tg-teams').click(), 1)")
                    await card_fits(p, f'{where}, eight in teams')
                    check(f'{where}: no name is written over the button beside it', await p.js(
                        "[...document.querySelectorAll('.tg-player')].filter(li => Math.max(...[...li.querySelectorAll('.tg-pl-name, .tg-pl-name *')].map(e => e.getBoundingClientRect().right)) > li.querySelector('.tg-pl-end').getBoundingClientRect().left + 1).length"), 0)
                    if lang == 'sv':
                        await p.shot(f'r-{w}x{h}-teams')
                    await p.js("(document.getElementById('tg-teams').click(), [...document.querySelectorAll('.tg-pl-x')].forEach(() => document.querySelector('.tg-pl-x').click()), 1)")
            check(f'the waiting room, {"touch" if touch else "keys"}: no errors', p.errors, [])
        finally:
            await close_page(p)
    # the dialogs, on the smallest screens
    p = await open_page()
    try:
        await p.device(390, 664, touch=True)
        await p.go({'last': kept_players(3, True), 'names': [{'n': n, 'c': 0} for n in ['Maja', 'Oskar', 'Ture', 'Ingrid', 'Karin', 'Bo', 'Saga', 'Nils', 'Ebba']]})
        await p.tap_on('#tg-same')
        for w, h in [(390, 664), (844, 340), (320, 480)]:
            await p.device(w, h, touch=True)
            await p.until(f'innerWidth === {w} && TG.inspect().frame.lw === {w}')
            for name, opener in [('tg-help', '#tg-helpbtn'), ('tg-settings', '#tg-setbtn'), ('tg-modes', '#tg-modebtn'), ('tg-who', '.tg-pl-name')]:
                await p.tap_on(opener)
                fit = await p.js(
                    f"(d => {{ const r = d.getBoundingClientRect(), b = d.querySelector('.tg-dialog-body'), out = []; if (r.left < 0 || r.right > innerWidth || r.top < 0 || r.bottom > innerHeight) out.push('off the screen');"
                    " if (b.scrollWidth > b.clientWidth + 1) out.push('sideways'); if (b.clientHeight < 90) out.push('no room: ' + b.clientHeight);"
                    " for (const e of d.querySelectorAll('.tg-dialog-head .tg-iconbtn, .tg-dialog-foot .tg-btn')) { const q = e.getBoundingClientRect(), h = document.elementFromPoint(q.left + q.width / 2, q.top + q.height / 2); if (!h || !e.contains(h)) out.push('out of reach: ' + (e.textContent || e.className)); }"
                    f" return out; }})(document.getElementById('{name}'))")
                check(f'{w} x {h}: {name} is on the screen, its buttons in reach', fit, [])
                await p.shot(f'r-{w}x{h}-{name}')
                await p.tap_on(f'#{name} [data-close]')
        check('the dialogs on small screens: no errors', p.errors, [])
    finally:
        await close_page(p)


# ── The players: names, colours, a shield ───────────────────────────────────

WHO = f"[{opened('tg-who')}, {text('tg-who-title')}, document.getElementById('tg-who-name').value]"
KNOWN = "[...document.querySelectorAll('#tg-who-known button')].map(b => b.textContent)"


async def people():
    p = await open_page()
    try:
        await p.device(1280, 800)
        await p.go()
        check('no one there: no last players to bring back, but a match against computers, and with which button', [
            await p.js(hidden('tg-quick')), await p.js(hidden('tg-same')), await p.js("document.querySelector('#tg-solo .tg-quick-what').textContent"), await p.js(text('tg-solo-how'))],
            [False, True, 'Play now, against computers', 'Your button: space'])
        await join(p, 'a', 'l')
        await p.click_on('#tg-addbot')
        check('someone there: those offers are gone', await p.js(hidden('tg-quick')), True)

        # a name
        await p.click_on('.tg-pl-name')
        check('a click on a name opens the player, the keyboard in the name\'s field, and no level to choose', [await p.js(WHO), await p.js(FOCUS), await p.js(f"[{hidden('tg-who-namerow')}, {hidden('tg-who-levels')}]")],
              [[True, 'Red', ''], 'tg-who-name', [False, True]])
        await p.type('Anna')
        s = await p.state()
        check('a name typed: at once in the list and over the dialog, and no letter of it a player', [await p.js(NAMES_SHOWN), await p.js(WHO), len(s['players']), s['sim']['ships'][0]['taps']],
              [['Anna', 'Blue', 'Yellow'], [True, 'Anna', 'Anna'], 3, 0])
        x, y = await p.centre('#tg-who-name')
        for kind, at in [('mousePressed', x), ('mouseMoved', 1200), ('mouseReleased', 1200)]:
            await p.call('Input.dispatchMouseEvent', {'type': kind, 'x': at, 'y': y, 'button': 'left', 'buttons': 0 if kind == 'mouseReleased' else 1, 'clickCount': 1})
        await p.frames()
        check('letters selected by the mouse, let go outside the dialog: it stays', await p.js(WHO), [True, 'Anna', 'Anna'])
        await p.enter()
        s = await p.state()
        check('Enter there is Done: the dialog closed, no match started, the name kept', [await p.js(opened('tg-who')), s['mode'], await p.js(KEPT + '.names')], [False, 'lobby', [{'n': 'Anna', 'c': 0}]])
        await p.click_on('.tg-pl-name', 1)
        await p.type('  Maximiliana Karolina')
        check('a longer one stops at twelve letters, and the blanks at its ends are not of it', [(await p.state())['players'][1]['name'], await p.js("document.getElementById('tg-who-name').value")],
              ['Maximilian', '  Maximilian'])
        await p.click_on('#tg-who .tg-btn-go')
        check('... Done by a click', [await p.js(opened('tg-who')), await p.js(NAMES_SHOWN)], [False, ['Anna', 'Maximilian', 'Yellow']])

        # colours
        await p.click_on('.tg-pl-name')
        check('opened again: the name selected, for another to be typed over it', await p.js("(e => [e.selectionStart, e.selectionEnd])(document.getElementById('tg-who-name'))"), [0, 4])
        await p.js("(document.dispatchEvent(new Event('fullscreenchange')), 1)")   # into or out of full screen: shown again on top, and still this player's
        await p.frames()
        check('the eight colours and shapes, one\'s own marked, the others\' with whose they are', [
            await p.js("[...document.querySelectorAll('.tg-swatch')].map(b => b.getAttribute('aria-label'))"),
            await p.js("[...document.querySelectorAll('.tg-swatch[aria-pressed=\"true\"]')].map(b => b.getAttribute('data-id'))")],
            [['Red, Circle', 'Blue, Square: swap with Maximilian', 'Yellow, Triangle: swap with Yellow', 'Green, Diamond', 'Purple, Star', 'Teal, Hexagon', 'Pink, Plus', 'Grey, Cross'], ['colour-0']])
        await p.click_on('[data-id="colour-4"]')
        s = await p.state()
        check('a free colour, taken', [(q['colour'], q['shape']) for q in s['players']], [('Purple', 'star'), ('Blue', 'square'), ('Yellow', 'triangle')])
        await p.click_on('[data-id="colour-1"]')
        s = await p.state()
        check('a colour someone has: the two swap', [(q['label'], q['colour']) for q in s['players']], [('Anna', 'Blue'), ('Maximilian', 'Purple'), ('Yellow', 'Yellow')])

        # a shield
        await p.click_on('.tg-who-shieldrow')
        s = await p.state()
        check('a shield, for the player and at once in the waiting room', [[q['shield'] for q in s['players']], [q['shield'] for q in s['sim']['ships']]], [[True, False, False], [True, False, False]])
        check('... shown in the list, and said', await p.js("(b => [b.getAttribute('aria-label'), b.querySelectorAll('.tg-pic').length])(document.querySelector('.tg-pl-name'))"),
              ['Anna, with a shield: name, colour and more', 1])
        await p.shot('n1-who')
        await p.enter()
        check('Enter is Done after a click elsewhere in the dialog too', [await p.js(opened('tg-who')), (await p.state())['mode']], [False, 'lobby'])
        await p.click_on('.tg-pl-name')
        await p.click_on('[data-id="colour-1"]')
        await p.enter()
        check('... and after a colour, whose button is made anew', [await p.js(opened('tg-who')), (await p.state())['mode']], [False, 'lobby'])

        # a computer player: its level, no name
        await p.click_on('.tg-pl-name', 2)
        check('a computer\'s dialog: its level in place of a name', [await p.js(f"[{hidden('tg-who-namerow')}, {hidden('tg-who-levels')}]"),
              await p.js("document.querySelector('#tg-who-level [aria-pressed=\"true\"]').textContent")], [[True, False], 'normal'])
        await p.click_on('[data-level="hard"]')
        check('... changed there, and in the list', [(await p.state())['players'][2]['level'], await p.js("document.querySelector('.tg-pl-level').textContent")], ['hard', 'hard'])
        await p.click_on('#tg-who-remove')
        check('Remove takes the player out', [await p.js(opened('tg-who')), len((await p.state())['players'])], [False, 2])

        # names used before
        await p.click_on('.tg-pl-x', 0)
        await join(p, 'q')
        await p.click_on('.tg-pl-name', 1)
        check('names used before are offered, but not the ones in use', await p.js(KNOWN), ['Anna'])
        await p.click_on('#tg-who-known button')
        s = await p.state()
        check('... one taken: the name, and its colour, which is free', [(q['label'], q['colour']) for q in s['players']], [('Maximilian', 'Purple'), ('Anna', 'Blue')])
        await p.click_on('#tg-who .tg-btn-go')

        # by the keyboard alone
        await p.js("document.querySelectorAll('.tg-pl-name')[1].focus()")
        await p.enter()
        check('by the keyboard: Enter on a name opens the player', await p.js(WHO), [True, 'Anna', 'Anna'])
        chosen = []
        for k in (5, 1):
            await p.js(f"document.querySelector('[data-id=\"colour-{k}\"]').focus()")
            await p.enter()
            chosen.append([await p.js(opened('tg-who')), (await p.state())['players'][1]['colour'], await p.js("document.activeElement.getAttribute('data-id')")])
        check('... Enter on a colour chooses it, and stays there', chosen, [[True, 'Teal', 'colour-5'], [True, 'Blue', 'colour-1']])
        await p.escape()
        await p.frames()
        check('... Esc closes it, the keyboard back on the name', [await p.js(opened('tg-who')), await p.js("document.activeElement.getAttribute('data-id')")],
              [False, f"name-{(await p.state())['players'][1]['id']}"])
        await join(p, 'z')
        ids = [q['id'] for q in (await p.state())['players']]
        await p.js("document.querySelectorAll('.tg-pl-x')[0].focus()")
        await p.enter()
        check('... a player taken out by it: the keyboard on the next one\'s ×', [[q['id'] for q in (await p.state())['players']], await p.js("document.activeElement.getAttribute('data-id')")], [ids[1:], f'x-{ids[1]}'])
        await p.click_on('.tg-pl-name', 1)
        await p.click_on('#tg-who-known button')
        check('a name used before whose colour someone else has by now: the name alone', [(q['label'], q['colour']) for q in (await p.state())['players']], [('Anna', 'Blue'), ('Maximilian', 'Red')])
        await p.click_on('#tg-who .tg-btn-go')
        await p.click_on('.tg-pl-x', 1)

        # the last match's players
        await p.click_on('.tg-pl-name')
        await p.click_on('.tg-who-shieldrow')
        await p.enter()
        await p.click_on('#tg-addbot')
        await p.click_on('.tg-pl-level')
        await begin(p)
        s = await p.state()
        was = [[q[k] for k in ('name', 'colour', 'kind', 'how', 'level', 'shield')] for q in s['players']]
        check('a match with them', [s['mode'], was], ['play', [['Anna', 'Blue', 'key', 'key Q', 'normal', True], ['', 'Red', 'bot', 'computer', 'hard', False]]])
        d = await p.drawn()
        check('... while it counts down, who is who by the ships: the name and the button', [q for q in ('Anna · Q', 'CPU') if q not in [r['s'] for r in d['texts']]], [])
        await p.reload()
        check('the page opened again: the players of the last match are offered, by name', [len((await p.state())['players']), await p.js(hidden('tg-same')),
              await p.js("[...document.querySelectorAll('#tg-same-who .tg-quick-one')].map(e => e.textContent)")], [0, False, ['Anna', 'Red']])
        await p.click_on('#tg-same')
        s = await p.state()
        check('... and all come back as they were, on the same buttons', [[q[k] for k in ('name', 'colour', 'kind', 'how', 'level', 'shield')] for q in s['players']], was)
        taps = s['sim']['ships'][0]['taps']
        await p.key('KeyQ', 'q', 'q')
        check('... Anna\'s key is Anna\'s', [len((await p.state())['players']), (await p.state())['sim']['ships'][0]['taps']], [2, taps + 1])

        # a match at once
        await p.click_on('.tg-pl-x')
        await p.click_on('.tg-pl-x')
        await p.click_on('#tg-solo')
        s = await p.state()
        check('Play now: a match at once, against three computers', [s['mode'], [(q['kind'], q['how']) for q in s['players']]], ['play', [('key', 'key space')] + [('bot', 'computer')] * 3])
        await to_play(p)
        await p.key('Space', ' ', ' ')
        check('... played with the space bar', (await p.state())['sim']['ships'][0]['taps'], 1)
        await p.escape()
        await end_match(p)

        # the names forgotten
        await p.click_on('.tg-pl-name')
        await p.type('Ebba')
        await p.enter()
        await p.enter()
        await p.escape()
        await end_match(p)
        await p.click_on('#tg-setbtn')
        check('the settings say that names are kept', [await p.js(hidden('tg-forget')), [q['n'] for q in await p.js(KEPT + '.names')], [q['name'] for q in await p.js(KEPT + '.last')]],
              [False, ['Ebba', 'Anna', 'Maximilian'], ['Ebba', '', '', '']])
        await p.click_on('#tg-forget')
        check('Forget the names: gone from what is kept, and the offer with them', [await p.js(hidden('tg-forget')), await p.js(KEPT + '.names'), [q['name'] for q in await p.js(KEPT + '.last')],
              'Ebba' in await p.js("localStorage.getItem('tangent.v1')")], [True, [], ['', '', '', ''], False])
        await p.click_on(DONE)
        check('people: no errors', p.errors, [])
    finally:
        await close_page(p)

    # a touch screen: the seats have the names, and come back where they were
    p = await open_page()
    try:
        await p.device(1024, 768, touch=True)
        await p.go()
        check('iPad, no one there: Play now, with the button at the bottom edge', await p.js(text('tg-solo-how')), 'Your button: at the bottom edge')
        for x, y in [(200, 766), (700, 2), (1022, 300)]:
            await p.touch([(x, y)])
        await p.tap_on('.tg-pl-name')
        check('iPad: a name tapped opens the player, and the screen\'s keyboard is not brought up over the rest', [await p.js(opened('tg-who')), await p.js(FOCUS) != 'tg-who-name'], [True, True])
        check('... the name\'s field in letters of 16 px or more, or an iPhone would zoom in on it', await p.js("parseFloat(getComputedStyle(document.getElementById('tg-who-name')).fontSize)") >= 16, True)
        await p.tap_on('#tg-who-name')
        await p.call('Input.insertText', {'text': 'Åsa'})
        await p.tap_on('#tg-who .tg-btn-go')
        d = await p.drawn()
        at = d['state']['players'][0]['seatAt']
        there = [q for q in d['texts'] if q['s'] == 'Åsa']
        check('iPad: the name on the seat', [len(there), bool(there) and dist(there[0], at) < d['state']['frame']['rb']], [1, True])
        seats = [q['seat'] for q in d['state']['players']]
        await p.tap_on('#tg-start')
        await p.reload()
        await p.tap_on('#tg-same')
        s = await p.state()
        check('iPad: the page opened again, the same players in their seats', [[q['name'] for q in s['players']],
              all(a['edge'] == b['seat']['edge'] and abs(a['f'] - b['seat']['f']) < 0.001 for a, b in zip(seats, s['players']))], [['Åsa', '', ''], True])
        for _ in range(3):
            await p.tap_on('.tg-pl-x')
        await p.tap_on('#tg-solo')
        s = await p.state()
        check('iPad: Play now: a seat at the bottom, and three computers', [s['mode'], [q['kind'] for q in s['players']], s['players'][0]['seat']['edge'], round(s['players'][0]['seatAt']['x'])],
              ['play', ['touch', 'bot', 'bot', 'bot'], 2, 512])
        check('people on an iPad: no errors', p.errors, [])
    finally:
        await close_page(p)


# ── Mixed: another game each round ──────────────────────────────────────────

async def mixed():
    p = await open_page()
    try:
        await p.device(1280, 800)
        await p.go()
        await join(p, 'a', 'l')
        await listen(p)
        await pick(p, 'mix')
        s = await p.state()
        check('mixed: chosen, no teams to choose, extras offered', [s['game'], await p.js(text('tg-modename')), await p.js(f"[{hidden('tg-teams')}, {hidden('tg-extras')}, {hidden('tg-target')}]")],
              ['mix', 'Mixed', [True, False, False]])
        await p.click_on('[data-target="10"]')
        await p.js('(TG.test.seed(11), TG.test.warp(0.1), 1)')
        await p.enter()
        d = await p.drawn()
        for _ in range(20):   # the picture is an image of its own, there in a moment
            if d['pictures']:
                break
            d = await p.drawn()

        async def comes(d):
            """Which game it is, what is written on the floor, and that game's rule."""
            game = d['state']['sim']['game']
            return game, [q['s'] for q in d['texts']], await p.js(f"document.querySelector('[data-mode=\"{game}\"] .tg-modeitem-desc').textContent")
        s = d['state']
        game, said, rule = await comes(d)
        check('mixed: before the round the game that comes, its number and its rule', [s['sim']['chosen'], game in MIXED, f'{EN[game]} · Round 1' in said, rule in ' '.join(said)], ['mix', True, True, True])
        check('... read out too', await p.js(SAID), f'Round 1: {EN[game]}. {rule}')
        first = await p.js(f"document.querySelector('#tg-pic-{game} path, #tg-pic-{game} circle').outerHTML.match(/ (?:d|r)=\"([^\"]+)\"/)[1]")
        check('... and its picture, before the count', [len(d['pictures']) > 0 and first in urllib.request.unquote(d['pictures'][0]), any(q in said for q in '123')], [True, False])
        await p.shot('m1-comes')
        await to_last(p, 2.9)
        d = await p.drawn()
        check('... then the count, in its place', [any(q['s'] in '123' for q in d['texts']), d['pictures']], [True, []])
        check('... there is longer to look than before a round of one game', s['sim']['countdown'] > 4, True)
        seen = []
        for k in range(8):
            wins = f'TG.test.win({k % 2}); TG.test.warp(0.1)'
            await to_play(p, 'window.__game = TG.inspect().sim.game' + ('' if k == 1 else '; ' + wins))
            seen.append(await p.js('window.__game'))
            if k == 1:
                await p.frames()
                check('while it is played: what it is, at the top', (await p.state())['line'], f'Mixed: {EN[seen[1]]} · Round 2 · first to 10')
                await p.shot('m2-play')
                await p.js(f'(() => {{ {wins}; return 1; }})()')
            await p.hurried(f'TG.inspect().sim.round > {k + 1}', 8, after=0.1)
            if k == 0:
                game, said, rule = await comes(await p.drawn())
                check('... and before the next round, the next game', [game != seen[0], f'{EN[game]} · Round 2' in said, rule in ' '.join(said)], [True, True, True])
        check('seven rounds: every game of the mix once', sorted(seen[:7]), MIXED)
        check('... and the eighth is another than the seventh', seen[7] != seen[6], True)
        ok = await win_match(p, 0, 7)
        check('mixed: won by the points chosen', [ok, (await p.state())['players'][0]['score'], await p.js(TITLE)], [True, 10, 'Red wins!'])
        rounds = await p.js("[...document.querySelectorAll('#tg-rounds li')].map(e => [e.getAttribute('aria-label'), e.querySelector('use').getAttribute('href')])")
        check('... the end card has each round\'s game and who took it', [rounds[k] for k in range(8)],
              [[f'Round {k + 1}: {["Red", "Blue"][k % 2]}, {EN[g]}', '#tg-pic-' + g] for k, g in enumerate(seen)])
        check('... in the colour of whoever took it', await p.js("[...document.querySelectorAll('#tg-rounds li')].slice(0, 4).map(e => getComputedStyle(e).color)"), ['rgb(212, 65, 44)', 'rgb(44, 107, 211)'] * 2)
        check('... all of them on the card', await p.js("(l => l.scrollWidth <= l.clientWidth && document.querySelectorAll('#tg-rounds li').length)(document.getElementById('tg-rounds'))"), 14)
        await p.shot('m3-over')
        check('mixed: every sound asked for is one there is', await p.js(NO_SOUND), [])
        check('mixed: no errors', p.errors, [])
    finally:
        await close_page(p)


# ── Extras, and a player's shield ───────────────────────────────────────────

RED, BLUE, GOLD = (212, 65, 44), (44, 107, 211), (217, 163, 0)


async def ringed(p, i, radii, rgb, frames=40):
    """Whether a ring of a colour lies round ship i, so many of its radii out, in
    one of the next frames, and for a quarter of a second at least (a ship
    that cannot be hit blinks)."""
    return await p.js(
        f"new Promise(r => {{ let left = {frames}; const t0 = performance.now(), want = {list(rgb)}, k = Math.min(devicePixelRatio || 1, 2), c = document.getElementById('tg-canvas').getContext('2d');"
        f" const look = () => {{ const s = TG.inspect(), q = s.sim.ships[{i}].screen, R = {radii} * TG_GAME.SHIP_R * s.view.k; let n = 0;"
        " for (let a = 0.2; a < 2 * Math.PI; a += Math.PI / 6) { const d = c.getImageData(Math.round((q.x + R * Math.cos(a)) * k), Math.round((q.y + R * Math.sin(a)) * k), 1, 1).data;"
        " if (Math.abs(d[0] - want[0]) + Math.abs(d[1] - want[1]) + Math.abs(d[2] - want[2]) < 60) n++; }"
        " if (n >= 9) r(true); else if (left-- <= 0 && performance.now() - t0 > 250) r(false); else requestAnimationFrame(look); }; look(); })")


async def ring_out(p, x, y, act):
    """How far out a red ring round a place in the arena is, frame by frame,
    once `act` is done, and the words by the ships meanwhile. It is where three
    rays from the place (right, up and down) are red at one and the same
    distance, to half a unit: a red sphere or something gold is on one of them
    only. The ring is thin and quick, so it is looked for wherever it is, not
    waited for at one distance; and it is over when it has not been seen for a
    twelfth of a second of the page's own."""
    return await p.js(
        f"new Promise(r => {{ const out = [], said = new Set(), k = Math.min(devicePixelRatio || 1, 2), c = document.getElementById('tg-canvas').getContext('2d'); let last = 0, took = 0, lost = 0; {act};"
        " const look = (now) => { const dt = last ? Math.min(0.1, (now - last) / 1000) : 0; last = now; took += dt;"
        f" const s = TG.inspect(), v = s.view, u = v.k * k, x = Math.round((v.ox + {x} * v.k) * k), y = Math.round((v.oy + {y} * v.k) * k), a = Math.round(8 * u), n = Math.round((TG_GAME.SWEEP_R - 8) * u);"
        " const ray = (d, back) => { const red = new Set(); for (let q = 0; q < n; q++) { const j = 4 * (back ? n - 1 - q : q);"
        "   if (Math.abs(d[j + 1] - d[j + 2]) < 40 && d[j] - (d[j + 1] + d[j + 2]) / 2 > 25) red.add(Math.round((a + q) / u * 2) / 2); } return red; };"
        " const right = ray(c.getImageData(x + a, y, n, 1).data), up = ray(c.getImageData(x, y - a - n + 1, 1, n).data, true), down = ray(c.getImageData(x, y + a, 1, n).data);"
        " const at = [...right].filter(q => up.has(q) && down.has(q)); if (at.length) { out.push(at[0]); lost = 0; } else if (out.length) lost += dt; s.words.forEach(w => said.add(w.text));"
        " if (lost > 1 / 12 || took > 1.5) r([out, [...said]]); else requestAnimationFrame(look); }; requestAnimationFrame(look); })")


async def extras():
    p = await open_page()
    try:
        await p.device(1280, 800)
        await p.go()
        await listen(p)
        await join(p, 'a', 'l')
        await p.enter()
        await to_play(p)
        check('extras: off unless chosen', (await p.state())['sim']['extrasOn'], False)
        await p.escape()
        await end_match(p)
        await p.click_on('#tg-extras')
        check('... chosen, kept', [await p.js("document.getElementById('tg-extras').getAttribute('aria-pressed')"), await p.js(KEPT + '.extras')], ['true', True])
        await p.enter()
        await to_play(p)
        check('extras: on in the match', (await p.state())['sim']['extrasOn'], True)
        some = await p.hurried('TG.inspect().sim.extras.length > 0', 6)
        check('extras: one comes up by itself', some, True)

        # each of them, laid under Red's ship
        await p.js('(TG.test.place(0, 30, 50, 0.001, 0), TG.test.place(1, 130, 50, 0.001, 0), 1)')
        got = await p.until(f'TG.inspect().sim.ships[0].shield && {HOLD}', 3, "TG.test.lay('shield', 30, 50)")
        d = await p.drawn()
        s = d['state']
        check('a shield picked up: the ship has it, and the word by it', [got, s['words'], [q['s'] for q in d['texts'] if q['s'] == 'Shield!']], [True, [{'i': 0, 'text': 'Shield!'}], ['Shield!']])
        await p.shot('x1-shield')
        await p.slow()
        check('... and a ring round the ship, in its colour', [await ringed(p, 0, 1.95, RED), await ringed(p, 1, 1.95, BLUE, 12)], [True, False])
        await p.until(f'!TG.inspect().sim.ships[0].shield && {HOLD}', 3, 'TG.test.strike(0, 1)')
        s = await p.state()
        await p.js('(TG.test.shield(true), __slow(1))')   # Blue threw spheres before: none of them is to hit now
        check('... a hit: the shield gone and the ship still there, no hit of Blue\'s', [s['sim']['ships'][0]['shield'], s['sim']['ships'][0]['alive'], [q['text'] for q in s['words']], s['stats']['who'][1]['hits']],
              [False, True, ['The shield took it!'], 0])
        check('... the ring gone with it', await ringed(p, 0, 1.95, RED, 12), False)
        got = await p.until(f'TG.inspect().sim.ships[0].triple > 0 && {HOLD}', 3, "TG.test.lay('triple', 30, 50)")
        s = await p.state()
        check('three at a time: for a while', [got, 5 < s['sim']['ships'][0]['triple'] <= 6, [q['text'] for q in s['words']]], [True, True, ['Three at a time!']])
        check('... a gold ring round the ship while it lasts', await ringed(p, 0, 2.5, GOLD), True)
        await p.slow()
        check('... and the word gone after a moment', await p.until('TG.inspect().words.length === 0', 4), True)
        # a sweep: the others' spheres round about, not one's own nor those far away
        ring, said = await ring_out(p, 30, 50, "__even(8); TG.test.lay('sweep', 30, 50)")
        await p.slow()
        check('a sweep: said by the ship', said, ['Swept clean!'])
        far = await p.js('TG_GAME.SWEEP_R')
        check(f'... and a ring from where it was goes out over what it clears ({len(ring)} frames of it)',
              [ring == sorted(ring), len(ring) > 1 and ring[-1] - ring[0] > 3, bool(ring) and far / 2 < ring[-1] < far], [True, True, True])
        check('each of them heard', [q[0] for q in await heard(p, 'extra', 'shield', 'sweep')], ['extra', 'shield', 'extra', 'sweep'])
        await p.shot('x2-sweep')
        # the disc on the floor, in the star's gold
        await p.js("(TG.test.place(0, 30, 80, 0.001, 0), TG.test.lay('triple', 90, 30), 1)")
        await p.until('TG.inspect().sim.extras.some(q => q.x === 90)', 3)
        await p.frames(30)   # it grows as it comes up
        v = (await p.state())['view']
        got = await p.pixel(v['ox'] + (90 - 2.6) * v['k'], v['oy'] + 30 * v['k'])
        check('extras: a gold disc on the floor', [abs(a - b) < 12 for a, b in zip(got, (217, 163, 0))], [True, True, True])
        await p.js('TG.test.strike(0, 1)')
        gone = await p.until('!TG.inspect().sim.ships[0].alive', 3)
        check('no shield left: a hit is a hit, and Blue\'s', [gone, (await p.state())['stats']['who'][1]['hits']], [True, 1])
        await p.escape()
        await end_match(p)

        # the shield of a player who needs a little help: every round again
        await p.click_on('.tg-pl-name')
        await p.click_on('.tg-who-shieldrow')
        await p.click_on('#tg-who .tg-btn-go')
        await p.enter()
        for n in (1, 2):
            await to_play(p)
            before = [q['shield'] for q in (await p.state())['sim']['ships']]
            await p.until(f'!TG.inspect().sim.ships[0].shield && {HOLD}', 3, 'TG.test.strike(0, 1)')
            s = await p.state()
            await p.slow()
            check(f'a player\'s shield, round {n}: there at the start, and the first hit does nothing', [before, s['sim']['ships'][0]['alive']], [[True, False], True])
            await p.js('TG.test.finishRound(1)')
            await p.hurried(f'TG.inspect().sim.round > {n}', 6, after=0.1)
        check('extras: every sound asked for is one there is', await p.js(NO_SOUND), [])
        check('extras: no errors', p.errors, [])
    finally:
        await close_page(p)


# ── A match put aside, and going on again ───────────────────────────────────

async def pausing():
    p = await open_page()
    try:
        await p.device(1280, 800)
        await p.go()
        await join(p, 'a')
        await p.key('Space', ' ', ' ')
        await p.js(f'({SLOWLY}, 1)')
        await p.enter()
        await p.escape()
        await p.escape()
        s = await p.state()
        check('paused before the round and played on: no count, it is counting already', [s['paused'], s['countIn'], s['sim']['phase']], [False, 0, 'countdown'])
        await to_play(p)
        await p.escape()
        t0 = (await p.state())['sim']['t']
        # a press on the pause card's button by the player whose key Space is
        await p.key('Space', ' ', ' ')
        s = await p.state()
        check('paused, "Play on" with the focus: the player with the space bar does not play on by it, and it is no tap', [await p.js(FOCUS), s['paused'], s['sim']['ships'][1]['taps']], ['tg-resume', True, 0])
        await p.key('KeyA', 'a', 'a')
        count = await p.js("(document.getElementById('tg-resume').click(), TG.inspect().countIn)")
        d = await p.seconds(f'TG.inspect().sim.t > {t0}', 'TG.inspect().countIn')
        check(f'played on: a short count first, everything still ({count - d["was"] + d["took"]:.2f} s)', [count, abs(count - d['was'] + d['took'] - 1.5) < 0.15], [1.5, True])
        s = await p.state()
        check('... and no press from while it stood still is played', [sh['taps'] for sh in s['sim']['ships']], [0, 0])
        # the count is written large, and a press during it is no tap either
        # (it goes at a tenth of its speed, for a look at it)
        await p.js('(TG.test.warp(0.1), 1)')
        await p.escape()
        await p.escape()
        d = await p.drawn()
        big = [q for q in d['texts'] if q['s'] in '123' and q['size'] > 60]
        check('the count is written large in the middle', [len(big), bool(big) and abs(big[0]['x'] - 640) < 2 and abs(big[0]['y'] - 400) < 2], [1, True])
        await p.shot('u1-count')
        await p.key('KeyA', 'a', 'a')
        counting = (await p.state())['countIn'] > 0
        await p.hurried('TG.inspect().countIn === 0', 5, 1, after=0.1)
        check('a press while it counts is no tap', [counting, (await played(p))['sim']['ships'][0]['taps']], [True, 0])
        # paused again in the middle of the count
        await p.escape()
        await p.escape()
        await p.escape()
        s = await p.state()
        check('paused while it counts: paused', [s['paused'], s['countIn']], [True, 0])
        await p.enter()
        check('Enter plays on', [(await p.state())['paused'], await p.hurried('TG.inspect().countIn === 0', 5, 1)], [False, True])

        # nobody at the buttons
        await p.js("window.dispatchEvent(new Event('blur'))")
        check('the window left for another: the match waits', [(await p.state())['paused'], await p.js(hidden('tg-pause'))], [True, False])
        await p.click_on('#tg-resume')
        await p.until('TG.inspect().countIn === 0', 5)
        await p.js("(Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true }), document.dispatchEvent(new Event('visibilitychange')), delete document.visibilityState, 1)")
        check('... another tab: it waits too', (await p.state())['paused'], True)
        await p.click_on('#tg-resume')

        # between two rounds there is nothing to count for
        await p.until('TG.inspect().countIn === 0', 5)
        await p.js('TG.test.finishRound(0)')
        await p.until("TG.inspect().sim.phase === 'roundEnd'", 5)
        await p.escape()
        await p.escape()
        check('paused between two rounds and played on: no count', [(await p.state())['paused'], (await p.state())['countIn']], [False, 0])

        # a turn held through a pause goes on as the button is
        await p.escape()
        await end_match(p)
        await p.click_on('#tg-setbtn')
        await p.click_on('input[name="tg-hold"][value="1"]')
        await p.click_on(DONE)
        await p.enter()
        await to_play(p, SLOWLY)
        await p.key_down('KeyA', 'a', 'a')
        before = await way(p, 0)
        await p.escape()
        await p.key_up('KeyA', 'a')
        await p.key_down('Space', ' ', ' ')
        await p.js('(TG.test.warp(1), 1)')
        await p.escape()
        await p.until('TG.inspect().countIn === 0', 5)
        await slowly(p)
        await p.frames(12)
        check('hold to turn: a button let go while paused flies the ship straight on, and one held since turns it', [before, await way(p, 0), await way(p, 1)], ['cw', 'fly', 'cw'])
        await p.key_up('Space', ' ')

        # the end card has its own button in focus: Space is the player's there too
        await p.js("(document.querySelector('[data-target=\"3\"]').click(), 1)")
        await p.escape()
        await end_match(p)
        await p.enter()
        await win_match(p)
        await p.key('Space', ' ', ' ')
        over = [(await p.state())['mode'], await p.js(FOCUS)]
        await p.enter()
        check('the match over: the player with the space bar does not start the next by it, Enter does', [over, (await p.state())['mode']], [['over', 'tg-again'], 'play'])
        await win_match(p)
        await p.escape()
        check('Esc on the end card: back to the players', (await p.state())['mode'], 'lobby')
        check('pausing: no errors', p.errors, [])
    finally:
        await close_page(p)


# ── The end of a match ──────────────────────────────────────────────────────

async def ending():
    p = await open_page()
    try:
        await p.device(1280, 800)
        await p.go({'target': 3})
        await join(p, 'a', 'l')
        await p.enter()
        for n in (1, 2, 3):
            await to_play(p, f'TG.test.strike({0 if n == 2 else 1}, {1 if n == 2 else 0}); TG.test.warp(0.1)')
            await p.hurried(f'TG.inspect().sim.round > {n}', 8, 8, after=0.1)
        await to_play(p)
        # the last blow, and the moment the card comes up
        d = await p.js("new Promise(r => { TG.test.strike(1, 0); const f = () => { if (TG.inspect().mode !== 'over') { requestAnimationFrame(f); return; } window.__over = TG.inspect(); const b = document.getElementById('tg-again').getBoundingClientRect();"
                       " const at = () => { const e = document.elementFromPoint(b.left + b.width / 2, b.top + b.height / 2); return !!(e && e.closest('#tg-again')); }, first = at(), t0 = performance.now();"
                       " const g = () => (at() ? r({ first, after: performance.now() - t0 }) : setTimeout(g, 10)); g(); }; f(); })")
        check(f'the match over: for a moment no press reaches the card, then it does ({d["after"]:.0f} ms)', [d['first'], 400 < d['after'] < 5000], [False, True])
        s = await p.state()
        check('... won by three rounds to one, the winner\'s match counted', [await p.js(TITLE), await p.js(LINES)], ['Red wins!', [['Red', '3 hits', '1', '3 points'], ['Blue', '1 hit', '', '1 point']]])
        check('... round by round', await p.js(ROUNDS), ['Round 1: Red', 'Round 2: Blue', 'Round 3: Red', 'Round 4: Red'])
        check('... with confetti', await p.js('window.__over.confetti') > 0, True)
        await p.shot('e1-over')

        # another game with the same players, at once
        await p.click_on('#tg-another')
        check('Another game: the list of games', await p.js(opened('tg-modes')), True)
        await p.click_on('#tg-modelist [data-mode="trails"]')
        s = await p.state()
        check('... one chosen: it starts at once with the same players, from nothing, and is kept as the game', [s['mode'], s['sim']['game'], [q['score'] for q in s['players']], s['game'], s['confetti']],
              ['play', 'trails', [0, 0], 'trails', 0])
        await win_match(p)
        check('a second match won: counted, and its rounds on their own', [[q[2] for q in await p.js(LINES)], await p.js(ROUNDS)], [['2', ''], [f'Round {n}: Red' for n in (1, 2, 3)]])
        await p.click_on('#tg-another')
        await p.click_on('#tg-modes [data-close]')
        check('the list closed again: the end card still there', [(await p.state())['mode'], await p.js(hidden('tg-over'))], ['over', False])
        await p.click_on('#tg-toplayers')
        check('the matches won are by the names in the list too', await p.js("[...document.querySelectorAll('.tg-player')].map(e => (e.querySelector('.tg-st-cups') || { textContent: '' }).textContent)"), ['2', ''])

        # a game that cannot start as things are
        await pick(p, 'ball')
        await p.click_on('.tg-pl-team', 1)
        await pick(p, 'ships')
        await p.enter()
        await win_match(p, 1)
        check('Blue wins this one', [await p.js(TITLE), [q[2] for q in await p.js(LINES)]], ['Blue wins!', ['1', '2']])
        await p.click_on('#tg-another')
        await p.click_on('#tg-modelist [data-mode="ball"]')
        s = await p.state()
        check('Another game that cannot start (football, everyone in one team): to the players, with a word why', [s['mode'], s['game'], await p.js(NOTE)],
              ['lobby', 'ball', 'Each team needs a player: the arrows by a name move that player to the other team.'])
        check('... where it is the game chosen, and kept', [await p.js(text('tg-modename')), await p.js("document.getElementById('tg-balls').hidden"), await p.js(KEPT + '.mode')], ['Football', False, 'ball'])
        await p.click_on('.tg-pl-team', 1)
        await p.click_on('#tg-addbot')
        await p.enter()
        await win_match(p, 0)
        check('football won by a team: a match won for each player in it', [await p.js(TITLE), {q[0]: q[2] for q in await p.js(LINES)}], ['Red team wins!', {'Red team': '', 'Circle': '3', 'Triangle': '1', 'Blue team': '', 'Square': '1'}])
        await p.shot('e2-football')
        await p.click_on('#tg-toplayers')
        await p.click_on('.tg-pl-x[data-id="x-3"]')
        await pick(p, 'ships')

        # three rounds at most to a row that no one took
        await p.enter()
        await to_play(p, 'TG.test.out(0); TG.test.out(1); TG.test.warp(0.1)')
        await p.hurried('TG.inspect().sim.round > 1', 6, after=0.1)
        await win_match(p)
        check('a round no one took: a dash among the others', [(await p.js(ROUNDS))[:2], await p.js("document.querySelectorAll('#tg-rounds .tg-rd-none').length")], [['Round 1: no one', 'Round 2: Red'], 1])
        check('ending: no errors', p.errors, [])
    finally:
        await close_page(p)
    p = await open_page(motion='reduce')
    try:
        await p.device(1280, 800)
        await p.go({'target': 3})
        await join(p, 'a', 'l')
        await p.enter()
        ok = await win_match(p)
        check('someone who asks for less motion: no confetti', [ok, await p.js('window.__over.confetti'), p.errors], [True, 0, []])
    finally:
        await close_page(p)


# ── What is on the screen while a round is played ───────────────────────────

async def seen(p, x, y):
    """Red's ship (a disc) put at (x, y) in the window: whether it is to be
    seen whole there, in one of the next forty frames and a quarter of a
    second at least (a ship that cannot be hit blinks). A patch of it is read,
    its nose, which has the floor's colour, and a spark or two let by."""
    return await p.js(
        f"new Promise(r => {{ const X = {x}, Y = {y}, t0 = performance.now(); let left = 40;"
        " const c = document.getElementById('tg-canvas').getContext('2d'), k = Math.min(devicePixelRatio || 1, 2);"
        " const put = () => { const v = TG.inspect().view; TG.test.place(0, (X - v.ox) / v.k, (Y - v.oy) / v.k, 0.001, 0); };"
        " const look = () => { const s = TG.inspect(), q = s.sim.ships[0].screen, R = 1.4 * s.view.k; let n = 0, all = 0;"
        "   for (let a = -4; a <= 4; a++) for (let b = -4; b <= 4; b++) { const d = c.getImageData(Math.round((q.x + a * R / 4) * k), Math.round((q.y + b * R / 4) * k), 1, 1).data; all++;"
        "     if (Math.abs(d[0] - 212) + Math.abs(d[1] - 65) + Math.abs(d[2] - 44) < 6) n++; }"
        "   if (n / all > 0.7) r(true); else if (left-- <= 0 && performance.now() - t0 > 250) r(false); else { put(); requestAnimationFrame(look); } };"
        " put(); requestAnimationFrame(() => requestAnimationFrame(look)); })")


async def board():
    # computers and keys: the score in a strip of its own over the arena
    p = await open_page()
    try:
        await p.device(1280, 800)
        await p.go({'last': kept_players(4, False)})
        await p.click_on('#tg-same')
        await p.enter()
        await to_play(p)
        await p.frames()
        s = await p.state()
        check('no one with a seat: the points in a strip over the arena, by name, and what is played beside them', [s['frame']['strip'], s['view']['oy'] >= 48, s['chips']['names'], s['chips']['texts'], s['line']],
              [48, True, True, ['Anna\u20020', 'Birger\u20020', 'Cecilia\u20020', 'Maximiliana\u20020'], 'Last ship · Round 1 · first to 5'])
        pb = await p.js("(r => [r.left, r.right, r.top, r.bottom])(document.getElementById('tg-pausebtn').getBoundingClientRect())")
        check('... with the pause button in it too, beside them', [pb[0] > s['chips']['x'] + s['chips']['w'], pb[2] >= 0 and pb[3] <= 48], [True, True])
        await p.js('TG.test.out(1)')
        await p.frames()
        d = await p.drawn()
        check('a player out of the round: their points faint', [round(q['alpha'], 2) for q in d['texts'] if '\u2002' in q['s']], [1, 0.45, 1, 1])
        await p.shot('b1-strip')
        await p.escape()
        await end_match(p)

        # what each game shows there while it is played
        before = []
        for game, line in [('paint', 'Paint'), ('collect', 'Collect'), ('king', 'King of the circle'), ('tag', 'Tag'), ('race', 'Race')]:
            await pick(p, game)
            await p.slow(5)
            await p.enter()
            d = await p.drawn()
            before.append([d['state']['sim']['phase'], [q.split('\u2002')[-1] for q in d['state']['chips']['texts']]])
            await p.slow()
            await to_play(p)
            await p.until('TG.inspect().sim.roundTime > 1', 5)
            # something of Red's to count, and not the points: a star, a second in the circle, a lap
            m = (await p.state())['sim']
            there = next((q for q in m['stars'] if q['live']), None) if game == 'collect' else m['zone'] if game == 'king' else None
            if there:
                await p.js(f'(TG.test.place(0, {there["x"]}, {there["y"]}, 0.001, 0), 1)')
                await p.until('TG.inspect().sim.tally[0] >= 1', 6)
            elif game == 'race':
                await fly_lap(p, 5)
            d = await p.drawn()
            m, texts = d['state']['sim'], [q.split('\u2002')[-1] for q in d['state']['chips']['texts']]
            cells = math.ceil(m['w'] / 4) * math.ceil(m['h'] / 4)
            want = {'paint': ['0:40' if m['roundTime'] < 1e-9 else f'0:{math.ceil(40 - m["roundTime"]):02d}'] + [f'{math.floor(100 * v / cells + 0.5)}%' for v in m['tally']],
                    'collect': [str(v) for v in m['tally']], 'king': [str(int(v)) for v in m['tally']], 'tag': [str(max(0, math.ceil(m['fuse'])))] + ['0'] * 4, 'race': ['2/3'] + ['1/3'] * 3}[game]
            counts = m['tally'][0] >= 1 if game in ('paint', 'collect', 'king') else True
            check(f'{game}: how each is doing in the round, by the name' + {'paint': ', after the time left', 'tag': ', after who is it and for how long'}.get(game, ''), [counts, texts, [q['s'] for q in d['texts'] if ' · ' in q['s']]], [True, want, [f'{line} · Round 1 · first to 5']])
            await p.escape()
            await end_match(p)

        check('... and while a round counts down, the points alone', before, [['countdown', ['0'] * 4]] * 5)

        # narrower and narrower
        await pick(p, 'ships')
        for q in range(4):
            await p.click_on('.tg-pl-x')
        await p.js(f"(localStorage.setItem('tangent.v1', JSON.stringify(Object.assign({KEPT}, {{ last: {json.dumps(kept_players(8, False))} }}))), 1)")
        await p.reload()
        await p.click_on('#tg-same')
        await p.enter()
        await to_play(p)
        for w, names, rows in [(1280, True, 1), (900, False, 1), (560, False, 1), (400, False, 2)]:
            await p.device(w, 700)
            await p.until(f'TG.inspect().frame.lw === {w}')
            await p.frames()
            d = await p.drawn()
            c, line = d['state']['chips'], [q for q in d['texts'] if q['s'] == d['state']['line']]
            check(f'eight players in a window {w} wide: the points in the strip, clear of the pause button and of what is played', [c['names'], c['rows'], c['x'] >= 8, c['x'] + c['w'] <= w - 60, c['y'] >= 0 and c['y'] + c['h'] <= 48,
                  all(q['x'] + q['w'] / 2 < c['x'] for q in line)], [names, rows, True, True, True, True])
        await p.shot('b2-narrow')
        check('the board: no errors', p.errors, [])
    finally:
        await close_page(p)

    # an iPad: each seat has its own player's points and how they are doing, turned to them
    p = await open_page()
    try:
        await p.device(1024, 768, touch=True)
        await p.go({'last': kept_players(8, True), 'mode': 'paint', 'extras': True})
        await p.tap_on('#tg-same')
        d = await p.drawn()
        rb = d['state']['frame']['rb']
        TURN = {0: 180, 1: -90, 2: 0, 3: 90}
        bad = []
        for q in d['state']['players']:
            at = [t for t in d['texts'] if t['s'] == q['name']]
            if len(at) != 1 or dist(at[0], q['seatAt']) > rb or abs(at[0]['turn']) != abs(TURN[q['seat']['edge']]) or at[0]['w'] > 1.9 * rb:
                bad.append(q['name'])
        check('eight seats: each has its player\'s name, turned to them and within the seat', bad, [])
        await p.tap_on('#tg-start')
        await to_play(p)
        await p.until('TG.inspect().sim.roundTime > 2', 6)
        d = await p.drawn()
        m = d['state']['sim']
        cells = math.ceil(m['w'] / 4) * math.ceil(m['h'] / 4)
        bad = []
        for i, q in enumerate(d['state']['players']):
            mine = [t for t in d['texts'] if dist(t, q['seatAt']) < rb]
            want = ['0', f'{math.floor(100 * m["tally"][i] / cells + 0.5)}%']
            if [t['s'] for t in mine] != want or any((t['turn'] - TURN[q['seat']['edge']]) % 360 for t in mine) or mine[1]['size'] <= mine[0]['size']:
                bad.append([q['name'], [t['s'] for t in mine], want])
        check('paint on an iPad: on each seat its player\'s points, and larger the floor so far, turned to them', bad, [])
        c = d['state']['chips']
        check('... on the board only the time that is left', [len(c['texts']), c['texts'][0][:2]], [1, '0:'])
        check('... clear of every seat', min(math.hypot(max(c['x'] - q['seatAt']['x'], 0, q['seatAt']['x'] - c['x'] - c['w']), max(c['y'] - q['seatAt']['y'], 0, q['seatAt']['y'] - c['y'] - c['h']))
                                                for q in d['state']['players']) > rb, True)
        await p.shot('b3-seats')

        # nothing hides a ship: under the seat, the time, the large letters and the words
        await p.js('TG.test.shield(true)')
        at = d['state']['players'][3]['seatAt']
        check('a ship by a seat is drawn over it', await seen(p, at['x'], at['y'] + rb * 0.3), True)
        check('... and over the board', await seen(p, c['x'] + c['w'] / 2, c['y'] + c['h'] / 2), True)
        await listen(p)
        await p.js(f'(TG.test.clock(36.2), {HOLD})')
        await p.frames()
        d = await p.drawn()
        big = [q for q in d['texts'] if q['s'] in '4321' and q['size'] > 100]
        check('paint: its last seconds large on the floor', len(big), 1)
        check('... and ships over them', await seen(p, big[0]['x'], big[0]['y']) if big else None, True)
        await p.slow()
        await p.until("window.__heard.filter(q => q[0] === 'tick').length >= 2", 4)
        check('... and heard, one by one', (await heard(p, 'tick'))[:2], [['tick', 4], ['tick', 3]])
        await p.shot('b4-last-seconds')
        await p.tap_on('#tg-pausebtn')
        await end_match(p, touch=True)
        await pick(p, 'ships', touch=True)
        await begin(p, touch=True)
        await to_last(p, 0, HOLD)
        d = await p.drawn()
        go = [q for q in d['texts'] if q['s'] == 'Go!']
        check('"Go!" is on the floor, a ship over it', [len(go), await seen(p, 512, 384)], [1, True])
        await p.until(f'TG.inspect().words.length === 1 && {HOLD}', 3, "__slow(1), TG.test.warp(1), TG.test.place(1, 60, 60, 0.001, 0), TG.test.lay('triple', 60, 60)")
        d = await p.drawn()
        word = [q for q in d['texts'] if q['s'] == 'Three at a time!'][0]
        check('a word by another ship: a ship is over it too', await seen(p, word['x'], word['y']), True)
        closing = await p.until(f'TG.inspect().sim.closing && {HOLD}', 4, '__slow(1), TG.test.clock(39.9)')
        d = await p.drawn()
        word = [q for q in d['texts'] if q['s'] == 'The walls are closing in']
        check('the walls closing in: said on the floor, a ship over it', [closing, len(word), await seen(p, word[0]['x'], word[0]['y']) if word else None], [True, 1, True])
        check('the pause button lets a ship be seen through it', await p.js("(c => Number((/\\/ ([\\d.]+)\\)/.exec(c) || /, ([\\d.]+)\\)$/.exec(c) || [0, 1])[1]) <= 0.5)(getComputedStyle(document.getElementById('tg-pausebtn')).backgroundColor)"), True)
        await p.slow()
        await p.tap_on('#tg-pausebtn')
        await end_match(p, touch=True)
        await pick(p, 'ball', touch=True)
        await p.tap_on('#tg-start')
        await to_play(p)
        await p.until(f"TG.inspect().banner === 'Red team scores!' && {HOLD}", 4, 'TG.test.goal(0)')
        check('a goal: the banner lies on the floor, a ship over it', await seen(p, 512, 384), True)
        check('the board on an iPad: every sound asked for is one there is', await p.js(NO_SOUND), [])
        check('the board on an iPad: no errors', p.errors, [])
    finally:
        await close_page(p)


# ── The game's speed ────────────────────────────────────────────────────────

async def pace():
    p = await open_page()
    try:
        await p.device(1280, 800)
        await p.go({'mode': 'coop'})
        await join(p, 'a')
        for n, (speed, want, says, key) in enumerate([('slow', 0.75, ' Slow speed.', '1s'), ('fast', 1.25, ' Fast speed.', '1f'), ('normal', 1, '', '1')]):
            await p.click_on('#tg-setbtn')
            await p.click_on(f'input[name="tg-speed"][value="{speed}"]')
            await p.click_on(DONE)
            check(f'{speed}: kept, and said in the waiting room', [await p.js(KEPT + '.speed'), await p.js(CTL_TEXT)], [speed, 'One button each: tap to circle clockwise, tap again to fly straight on.' + says])
            await p.enter()
            await to_play(p)
            d = await p.seconds('took > 1.5', 'TG.inspect().sim.roundTime')
            rate = (d['now'] - d['was']) / d['took']
            check(f'{speed}: the game goes {want} times as fast ({rate:.3f})', abs(rate - want) < 0.05, True)
            await p.js('TG.test.win(0)')
            await ended(p)
            s = await p.state()
            check(f'{speed}: the best time is kept for that speed', [abs(s['best'].get(key, 0) - s['sim']['survived']) < 0.11, len(s['best'])], [True, n + 1])
            await p.click_on('#tg-toplayers')
        check('the speeds: no errors', p.errors, [])
    finally:
        await close_page(p)


# the parts, the longest first
PARTS = [room, desktop, people, board, games, ending, controls, mixed, faster, pausing, football, extras, ipad, pace, pills, turning, phones, fullscreen, visits]


async def run(part, gate):
    """One part, what it says kept together."""
    said = []
    lines.set(said)
    async with gate:
        t0 = time.monotonic()
        try:
            await part()
        except Exception as e:   # a part that stops short counts as a failure, and the rest still run
            said.append(traceback.format_exc())
            check(f'{part.__name__} ran to its end', repr(e)[:300], None)
        print(f'\n== {part.__name__} ({time.monotonic() - t0:.0f} s)\n' + '\n'.join(said), flush=True)


async def main():
    names = [q.__name__ for q in PARTS]
    unknown = [q for q in sys.argv[1:] if q not in names]
    if unknown:
        sys.exit(f'no such part: {" ".join(unknown)} (there are {" ".join(names)})')
    gate = asyncio.Semaphore(JOBS)
    await asyncio.gather(*(run(part, gate) for part in PARTS if not sys.argv[1:] or part.__name__ in sys.argv[1:]))
    print(f'\n{checks - len(failures)}/{checks} checks passed')
    if failures:
        print('failed:\n  ' + '\n  '.join(failures))
        sys.exit(1)


if __name__ == '__main__':
    asyncio.run(main())
