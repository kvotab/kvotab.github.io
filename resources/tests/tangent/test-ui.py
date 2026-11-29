#!/usr/bin/env python3
"""tangent.html in a real browser.

Players join and play as they would: by keys, by the mouse's buttons (left,
middle, right and the side buttons), and on a touch screen by tapping the
edge where they sit, several fingers at once. A match is started, paused,
played to its end and started again; the settings, the help, the language
and the theme are tried; an iPad lies on its side, is turned upright under
the seats, and phones are held upright (390 x 664) and on their side
(844 x 340), at the sizes Safari leaves a page.

Start a server on the repository root and headless Chrome, by default on
ports 8866 and 9366 (TG_HTTP_PORT and TG_CDP_PORT for others). Check the
ports first with lsof -nP -iTCP:<port> -sTCP:LISTEN, other sessions use
ports too. The game makes sounds: start Chrome with --mute-audio.

    python3 resources/tests/serve.py 8866
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" \\
      --headless=new --remote-debugging-port=9366 --no-first-run \\
      --user-data-dir=/tmp/tgtest --disable-gpu --mute-audio about:blank

    python3 resources/tests/tangent/test-ui.py

With TG_SHOTS=<folder> it saves screenshots. Exit status is 0 when every
check passes.
"""
import asyncio
import base64
import json
import math
import os
import sys
import traceback
import urllib.request

import websockets

HTTP = int(os.environ.get('TG_HTTP_PORT', '8866'))
CDP = int(os.environ.get('TG_CDP_PORT', '9366'))
ORIGIN = f'http://127.0.0.1:{HTTP}'
URL = f'{ORIGIN}/tangent.html'
SHOTS = os.environ.get('TG_SHOTS')

failures = []
checks = 0


def check(label, got, want=True):
    global checks
    checks += 1
    ok = got == want
    print(f'{"ok  " if ok else "FAIL"}  {label}' + ('' if ok else f': {got!r} (expected {want!r})'))
    if not ok:
        failures.append(label)


class Page:
    def __init__(self, ws, tid):
        self.ws = ws
        self.tid = tid
        self.n = 0
        self.pending = {}
        self.errors = []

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
        r = await self.call('Runtime.evaluate', {'expression': f'JSON.stringify({expr})', 'returnByValue': True, 'awaitPromise': True})
        if 'exceptionDetails' in r:
            raise RuntimeError(str(r['exceptionDetails'].get('exception', {}).get('description', r['exceptionDetails']))[:300])
        v = r.get('result', {}).get('value')
        return json.loads(v) if v is not None else None

    async def state(self):
        return await self.js('TG.inspect()')

    async def until(self, expr, timeout=8.0):
        """Wait until a JavaScript expression is true; give back whether it came true."""
        for _ in range(int(timeout / 0.05)):
            try:
                if await self.js(expr):
                    return True
            except RuntimeError:
                pass
            await asyncio.sleep(0.05)
        return False

    async def device(self, w, h, touch=False, angle=None, dpr=2):
        p = {'width': w, 'height': h, 'deviceScaleFactor': dpr, 'mobile': touch}
        if angle is not None:
            p['screenOrientation'] = {'type': 'landscapePrimary' if angle in (90, 270) else 'portraitPrimary', 'angle': angle}
        await self.call('Emulation.setDeviceMetricsOverride', p)
        await self.call('Emulation.setTouchEmulationEnabled', {'enabled': touch, 'maxTouchPoints': 10 if touch else 1})

    async def go(self, url=URL):
        await self.call('Page.navigate', {'url': url})
        await self.until("document.readyState === 'complete' && typeof TG === 'object' && !!TG.inspect().sim", 15)
        await asyncio.sleep(0.25)

    async def reload(self):
        await self.call('Page.reload', {'ignoreCache': True})
        await asyncio.sleep(0.3)
        await self.until("document.readyState === 'complete' && typeof TG === 'object' && !!TG.inspect().sim", 15)
        await asyncio.sleep(0.25)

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
        named = {'Space': 32, 'Enter': 13, 'Escape': 27, 'Tab': 9, 'Semicolon': 186}
        kc = named.get(code, ord(key.upper()) if len(key) == 1 else 0)
        return {'code': code, 'key': key, 'windowsVirtualKeyCode': kc, 'nativeVirtualKeyCode': kc}

    async def key_down(self, code, key, text=None):
        """A key pressed and held."""
        down = dict(self.key_base(code, key), type='keyDown')
        if text:
            down['text'] = text
        await self.call('Input.dispatchKeyEvent', down)

    async def key_up(self, code, key):
        await self.call('Input.dispatchKeyEvent', dict(self.key_base(code, key), type='keyUp'))
        await asyncio.sleep(0.05)

    async def click(self, x, y, button='left'):
        for kind in ('mousePressed', 'mouseReleased'):
            await self.call('Input.dispatchMouseEvent', {'type': kind, 'x': x, 'y': y, 'button': button, 'clickCount': 1})
        await asyncio.sleep(0.06)

    async def centre(self, selector, index=0):
        """The middle of an element on the screen, scrolled into view first
        (a dialog's lower rows, as a person would scroll to them)."""
        return await self.js(f"(e => {{ if (!e) return null; e.scrollIntoView({{ block: 'nearest' }}); const r = e.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; }})"
                             f"(document.querySelectorAll({json.dumps(selector)})[{index}])")

    async def click_on(self, selector, index=0):
        xy = await self.centre(selector, index)
        if xy is None:
            raise RuntimeError(f'nothing to click: {selector}')
        await self.click(*xy)

    async def touch(self, points):
        await self.touch_down(points)
        await self.touch_up()

    async def touch_down(self, points):
        """Fingers put down and kept there."""
        await self.call('Input.dispatchTouchEvent', {'type': 'touchStart', 'touchPoints': [{'x': x, 'y': y, 'id': k} for k, (x, y) in enumerate(points)]})

    async def touch_up(self):
        """Every finger lifted."""
        await self.call('Input.dispatchTouchEvent', {'type': 'touchEnd', 'touchPoints': []})
        await asyncio.sleep(0.06)

    async def tap_on(self, selector, index=0):
        xy = await self.centre(selector, index)
        if xy is None:
            raise RuntimeError(f'nothing to tap: {selector}')
        await self.touch([xy])


async def open_page():
    req = urllib.request.Request(f'http://127.0.0.1:{CDP}/json/new?about:blank', method='PUT')
    info = json.loads(urllib.request.urlopen(req).read())
    ws = await websockets.connect(info['webSocketDebuggerUrl'], max_size=2 ** 26)
    page = Page(ws, info['id'])
    asyncio.ensure_future(page.pump())
    await page.call('Runtime.enable')
    await page.call('Page.enable')
    return page


async def close_page(page):
    try:
        urllib.request.urlopen(f'http://127.0.0.1:{CDP}/json/close/{page.tid}').read()
    except Exception:
        pass
    try:
        await page.ws.close()
    except Exception:
        pass


async def fresh(page, theme='light'):
    """A clean start: nothing kept from before, the light theme unless asked."""
    await page.go()
    await page.js(f"(localStorage.removeItem('tangent.v1'), localStorage.setItem('kvot-theme', {json.dumps(theme)}), 1)")
    await page.reload()


async def to_play(page):
    return await page.until("TG.inspect().mode === 'play' && TG.inspect().sim.phase === 'play'", 10)


async def pick(page, game, touch=False):
    """A game from the list the Game button opens, by the mouse or a finger."""
    if touch:
        await page.tap_on('#tg-modebtn')
        await page.tap_on(f'#tg-modelist [data-mode="{game}"]')
    else:
        await page.click_on('#tg-modebtn')
        await page.click_on(f'#tg-modelist [data-mode="{game}"]')
    await asyncio.sleep(0.15)


def dist(a, b):
    return math.hypot(a['x'] - b['x'], a['y'] - b['y'])


# ── A computer: keys, mouse buttons, a whole match ──────────────────────────

async def desktop():
    p = await open_page()
    try:
        await p.device(1280, 800)
        await fresh(p)
        s = await p.state()
        check('desktop: the page loads, waiting for players', [s['mode'], s['touchy'], len(s['players'])], ['lobby', False, 0])
        check('desktop: the site\'s header and footer are shown', await p.js(
            "['header', 'footer'].map(t => getComputedStyle(document.querySelector('body > ' + t)).display !== 'none')"), [True, True])
        check('desktop: the card has the name, help and settings; home and theme are the site\'s', await p.js(
            "['.tg-title', '#tg-helpbtn', '#tg-setbtn', '.tg-homelink', '.tg-head-end > .theme-toggle'].map(q => getComputedStyle(document.querySelector(q)).display !== 'none')"),
            [True, True, True, False, False])
        check('desktop: keys and the mouse are offered, the touch screen is not', await p.js(
            "[document.getElementById('tg-lead-keys').hidden, document.getElementById('tg-lead-touch').hidden, document.getElementById('tg-enter').hidden]"),
            [False, True, False])
        check('desktop: no players yet', await p.js("document.querySelector('.tg-none') ? document.querySelector('.tg-none').textContent : ''"), 'No players yet.')
        await p.key('Enter', 'Enter', '\r')
        s = await p.state()
        check('Enter with no players: no match, and a word why', [s['mode'], await p.js("document.getElementById('tg-note').textContent")],
              ['lobby', 'Two players at least, or add the computer.'])
        await p.shot('d1-empty')

        # keys
        await p.key('KeyA', 'a', 'a')
        await p.key('KeyL', 'l', 'l')
        s = await p.state()
        check('two keys, two players', [(q['colour'], q['kind'], q['how']) for q in s['players']], [('Red', 'key', 'key A'), ('Blue', 'key', 'key L')])
        taps = s['sim']['ships'][0]['taps']
        await p.key('KeyA', 'a', 'a')
        await asyncio.sleep(0.1)
        s = await p.state()
        check('the same key again: no new player, a tap in the waiting room', [len(s['players']), s['sim']['ships'][0]['taps']], [2, taps + 1])
        await p.key('Semicolon', 'ö', 'ö')
        s = await p.state()
        check('a key is named as the keyboard has it (Swedish ö)', s['players'][2]['how'], 'key Ö')
        await p.js("document.querySelectorAll('.tg-pl-x')[2].click()")
        check('a player\'s key does nothing else (Space does not scroll)', await p.js(
            "(() => { const e = new KeyboardEvent('keydown', { code: 'Space', key: ' ', bubbles: true, cancelable: true }); document.body.dispatchEvent(e); return e.defaultPrevented; })()"), True)
        await p.js("document.querySelectorAll('.tg-pl-x')[2].click()")
        check('... (that player gone again)', len((await p.state())['players']), 2)

        # the mouse's buttons, on the arena outside the card
        await p.js("(window.__menu = [], window.addEventListener('contextmenu', e => window.__menu.push(e.defaultPrevented)), 1)")
        hist = await p.js('history.length')
        await p.click(200, 700, 'left')
        await p.click(200, 700, 'right')
        await p.click(200, 700, 'middle')
        await p.click(200, 700, 'back')
        await asyncio.sleep(0.3)
        s = await p.state()
        names = [(q['colour'], q['how']) for q in s['players']]
        check('mouse buttons join as players', names[-4:], [('Yellow', 'left mouse button'), ('Green', 'right mouse button'),
                                                           ('Purple', 'middle mouse button'), ('Teal', 'back mouse button')])
        check('the right button opens no menu', await p.js('window.__menu'), [True])
        check('the back button goes nowhere', [await p.js('location.href'), await p.js('history.length')], [URL, hist])

        # computer players
        await p.click_on('#tg-addbot')
        s = await p.state()
        check('+ Computer adds a computer player', (s['players'][-1]['colour'], s['players'][-1]['kind'], s['players'][-1]['level']), ('Pink', 'bot', 'normal'))
        check('a button clicked lets go of the focus (Enter is the game\'s)', await p.js("document.activeElement === document.getElementById('tg-addbot')"), False)
        await p.click_on('.tg-pl-level')
        await p.click_on('.tg-pl-level')
        s = await p.state()
        check('the computer\'s level goes round: normal, hard, easy', s['players'][-1]['level'], 'easy')
        check('... and says so', await p.js("document.querySelector('.tg-pl-level').textContent"), 'easy')
        await p.click_on('.tg-pl-x', 5)
        s = await p.state()
        check('a player is removed by ×', [q['colour'] for q in s['players']], ['Red', 'Blue', 'Yellow', 'Green', 'Purple', 'Pink'])
        await p.click_on('[data-target="3"]')
        check('first to 3: chosen and kept', [await p.js("document.querySelector('[data-target=\"3\"]').getAttribute('aria-pressed')"),
                                               await p.js("JSON.parse(localStorage.getItem('tangent.v1')).target")], ['true', 3])
        await p.shot('d2-lobby')

        # the match
        await p.key('Enter', 'Enter', '\r')
        s = await p.state()
        check('Enter starts the match', [s['mode'], s['sim']['practice'], s['sim']['phase'], len(s['sim']['ships']), s['sim']['target']],
              ['play', False, 'countdown', 6, 3])
        check('a match covers the window, the site\'s header too', await p.js(
            "(r => [r.left, r.top, r.width, r.height])(document.getElementById('tg-stage').getBoundingClientRect())"), [0, 0, 1280, 800])
        check('... the header is hidden', await p.js("getComputedStyle(document.querySelector('body > header')).display"), 'none')
        check('... the arena is as wide as the window lets it', 1.4 < s['sim']['w'] / s['sim']['h'] < 1.7, True)
        await p.key('KeyA', 'a', 'a')
        s = await p.state()
        check('no tap counts during the count', s['sim']['ships'][0]['taps'], 0)
        await p.shot('d3-countdown')
        check('the round starts', await to_play(p), True)
        await p.js('TG.test.shield(true)')
        m0 = (await p.state())['sim']['ships'][0]['mode']
        await p.key('KeyA', 'a', 'a')
        await asyncio.sleep(0.05)
        s = await p.state()
        check('key A taps Red\'s ship: off its circle', [m0, s['sim']['ships'][0]['mode'], s['sim']['ships'][0]['taps']], ['orbit', 'fly', 1])
        await p.key('KeyA', 'a', 'a')
        await asyncio.sleep(0.05)
        check('... and onto a new one', (await p.state())['sim']['ships'][0]['mode'], 'orbit')
        await p.click(640, 400, 'left')
        await p.click(640, 400, 'right')
        await asyncio.sleep(0.05)
        s = await p.state()
        check('the left and right buttons tap Yellow\'s and Green\'s ships', [s['sim']['ships'][2]['taps'], s['sim']['ships'][3]['taps']], [1, 1])
        await p.js("window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyL', key: 'l', repeat: true, bubbles: true, cancelable: true }))")
        await asyncio.sleep(0.05)
        check('a key held down: its repeats are no taps', (await p.state())['sim']['ships'][1]['taps'], 0)
        await asyncio.sleep(1.0)
        await p.shot('d4-play')
        check('spheres are thrown', (await p.state())['sim']['bullets'] > 0, True)

        # pause
        await p.key('Escape', 'Escape')
        t0 = (await p.state())['sim']['t']
        await asyncio.sleep(0.4)
        s = await p.state()
        check('Esc pauses: time stands still', [s['paused'], s['sim']['t'] == t0], [True, True])
        check('... the pause card shows, its first button has the focus', [await p.js("document.getElementById('tg-pause').hidden"),
                                                                           await p.js("document.activeElement.id")], [False, 'tg-resume'])
        await p.shot('d5-paused')
        await p.key('Escape', 'Escape')
        await asyncio.sleep(0.2)
        s = await p.state()
        check('Esc again plays on', [s['paused'], s['sim']['t'] > t0], [False, True])
        await p.click_on('#tg-pausebtn')
        check('the pause button pauses', (await p.state())['paused'], True)
        await p.click_on('#tg-resume')
        check('"Play on" plays on', (await p.state())['paused'], False)

        # rounds and the end of the match
        await p.js('TG.test.shield(false)')
        await p.js('TG.test.finishRound(0)')
        ok = await p.until("TG.inspect().sim.phase === 'roundEnd'", 4)
        s = await p.state()
        check('the last ship left takes the round', [ok, s['sim']['winner'], s['players'][0]['score']], [True, 0, 1])
        check('... and it is said', await p.js("document.getElementById('tg-say').textContent"), 'Red takes the round')
        await p.shot('d6-round')
        await p.js('TG.test.warp(12)')
        for _ in range(2):
            await p.until("['countdown', 'play'].includes(TG.inspect().sim.phase)", 8)
            await p.js('TG.test.finishRound(0)')
            await p.until("['roundEnd', 'matchEnd'].includes(TG.inspect().sim.phase)", 6)
        ok = await p.until("TG.inspect().mode === 'over'", 10)
        await p.js('TG.test.warp(1)')
        s = await p.state()
        check('three rounds: the match is won', [ok, s['sim']['champion'], s['players'][0]['score']], [True, 0, 3])
        check('... the end card names the winner', await p.js("document.getElementById('tg-over-title').textContent"), 'Red wins!')
        check('... and lists everyone, the winner first', await p.js(
            "[...document.querySelectorAll('#tg-standings li')].map(li => li.querySelector('.tg-st-name').textContent + ' ' + li.querySelector('.tg-st-score').textContent)"),
            ['Red 3 points', 'Blue 0 points', 'Yellow 0 points', 'Green 0 points', 'Purple 0 points', 'Pink 0 points'])
        check('... "Play again" has the focus', await p.js("document.activeElement.id"), 'tg-again')
        await p.shot('d7-over')
        await p.key('Enter', 'Enter', '\r')
        s = await p.state()
        check('Enter plays again, from nothing', [s['mode'], s['sim']['round'], [q['score'] for q in s['players']]], ['play', 1, [0] * 6])
        await p.key('Escape', 'Escape')
        await p.click_on('#tg-endmatch')
        s = await p.state()
        check('"End the match" goes back to the players, who stay', [s['mode'], s['sim']['practice'], len(s['players'])], ['lobby', True, 6])
        check('... with the site\'s header back', await p.js("getComputedStyle(document.querySelector('body > header')).display !== 'none'"), True)

        # the keyboard alone: Tab to Start, Space
        await p.js("document.getElementById('tg-start').focus()")
        await p.key('Space', ' ', ' ')
        await asyncio.sleep(0.1)
        s = await p.state()
        check('Space on the focused Start starts (and joins no one)', [s['mode'], len(s['players'])], ['play', 6])
        await p.key('Escape', 'Escape')
        await p.click_on('#tg-endmatch')

        # help, settings, language
        await p.click_on('#tg-helpbtn')
        check('help opens, in three parts', [await p.js("document.getElementById('tg-help').open"),
                                             await p.js("[...document.querySelectorAll('#tg-help-body h3')].map(h => h.textContent)")],
              [True, ['Playing', 'The games', 'Buttons', 'Good to know']])
        await p.key('KeyA', 'a', 'a')
        check('keys go to the open dialog, not the game', len((await p.state())['players']), 6)
        await p.click_on('#tg-help [data-close]')
        check('... and closes', await p.js("document.getElementById('tg-help').open"), False)
        await p.click_on('#tg-setbtn')
        await p.click_on('input[name="tg-lang"][value="sv"]')
        check('Svenska: the page speaks Swedish', [await p.js('document.documentElement.lang'), await p.js("document.getElementById('tg-start').textContent"),
                                                   (await p.state())['players'][0]['how']], ['sv', 'Starta', 'tangent A'])
        await p.click_on('#tg-settings .tg-dialog-foot [data-close]')
        await p.reload()
        check('... and still does after a reload', [await p.js('document.documentElement.lang'), await p.js("document.getElementById('tg-start').textContent")], ['sv', 'Starta'])
        await p.shot('d8-swedish')
        await p.click_on('#tg-setbtn')
        await p.click_on('#tg-sound')
        check('sound off is kept', await p.js("JSON.parse(localStorage.getItem('tangent.v1')).sound"), False)
        await p.click_on('input[name="tg-lang"][value="en"]')
        await p.click_on('#tg-settings .tg-dialog-foot [data-close]')
        check('English again', await p.js("document.getElementById('tg-start').textContent"), 'Start')

        # the full window: the site's header and footer away, the way home and
        # the theme switch in the card
        check('the full-window button is in the card, not pressed', await p.js(
            "(b => !!b && b.getAttribute('aria-pressed'))(document.querySelector('.tg-head-end .kvot-fullbtn'))"), 'false')
        await p.click_on('.tg-head-end .kvot-fullbtn')
        await asyncio.sleep(0.3)
        check('... it takes the site\'s header and footer away, and the card gets the way home and the theme switch', await p.js(
            "[getComputedStyle(document.querySelector('body > header')).display, getComputedStyle(document.querySelector('body > footer')).display,"
            " getComputedStyle(document.querySelector('.tg-homelink')).display !== 'none',"
            " getComputedStyle(document.querySelector('.tg-head-end > .theme-toggle')).display !== 'none',"
            " (r => [r.top, r.height])(document.getElementById('tg-stage').getBoundingClientRect())]"), ['none', 'none', True, True, [0, 800]])
        await p.click_on('.tg-head-end .kvot-fullbtn')
        await asyncio.sleep(0.3)
        check('... and brings them back', await p.js("getComputedStyle(document.querySelector('body > header')).display !== 'none'"), True)
        check('the full screen\'s button does not look like the full window\'s', await p.js(
            "!!document.querySelector('#tg-fsbtn .tg-fs-out') && document.querySelector('#tg-fsbtn path').getAttribute('d') !== document.querySelector('.kvot-fullbtn path').getAttribute('d')"), True)

        # the theme: the canvas follows it
        light = await p.js("Array.from(document.getElementById('tg-canvas').getContext('2d').getImageData(40, 300, 1, 1).data.slice(0, 3))")
        await p.click_on('footer .theme-toggle')
        await asyncio.sleep(0.3)
        dark = await p.js("Array.from(document.getElementById('tg-canvas').getContext('2d').getImageData(40, 300, 1, 1).data.slice(0, 3))")
        check('the arena is light in the light theme and dark in the dark one', [sum(light) > 600, sum(dark) < 120], [True, True])
        await p.shot('d9-dark')
        check('desktop: nothing scrolls sideways', await p.js('document.scrollingElement.scrollWidth <= innerWidth'), True)
        check('desktop: no errors', p.errors, [])
    finally:
        await close_page(p)


# ── An iPad on the table ────────────────────────────────────────────────────

async def ipad():
    p = await open_page()
    try:
        await p.device(1024, 768, touch=True)
        await fresh(p)
        s = await p.state()
        rb = s['frame']['rb']
        check('iPad: a touch screen, the site\'s header and footer hidden', [s['touchy'], await p.js(
            "['header', 'footer'].map(t => getComputedStyle(document.querySelector('body > ' + t)).display)")], [True, ['none', 'none']])
        check('iPad: the card has the way home and the theme switch', await p.js(
            "['.tg-homelink', '.tg-head-end > .theme-toggle'].map(q => getComputedStyle(document.querySelector(q)).display !== 'none')"), [True, True])
        check('iPad: no full-window button: the page is always without the site\'s header and footer here', await p.js(
            "getComputedStyle(document.querySelector('.tg-head-end > .kvot-fullwin')).display"), 'none')
        check('iPad: the touch screen is offered, not the keys', await p.js(
            "[document.getElementById('tg-lead-touch').hidden, document.getElementById('tg-lead-keys').hidden]"), [False, True])
        for x, y in [(200, 766), (820, 766), (1022, 380), (500, 2)]:
            await p.touch([(x, y)])
        s = await p.state()
        check('four taps at the edges: four seats, each on its edge', [(q['kind'], q['seat']['edge']) for q in s['players']],
              [('touch', 2), ('touch', 2), ('touch', 1), ('touch', 0)])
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
        await p.touch([(1022, 120)])
        await p.touch([(1022, 640)])
        await p.touch([(2, 380)])
        s = await p.state()
        check('eight seats', len(s['players']), 8)
        await p.touch([(2, 120)])
        check('a ninth: no seat, and a word why', [len((await p.state())['players']), await p.js("document.getElementById('tg-note').textContent")],
              [8, 'Eight players is the most.'])
        await p.shot('i1-lobby8')
        for _ in range(4):
            await p.tap_on('.tg-pl-x', 4)
        s = await p.state()
        check('seats are removed by ×', len(s['players']), 4)
        await p.tap_on('#tg-start')
        s = await p.state()
        check('Start, tapped: the match', [s['mode'], s['sim']['phase']], ['play', 'countdown'])
        check('no ship starts under a seat', all(
            min(dist(sh['screen'], q['seatAt']) for q in s['players']) > rb + 8 for sh in s['sim']['ships']), True)
        pb = await p.js("(r => ({ x: r.left + r.width / 2, y: r.top + r.height / 2 }))(document.getElementById('tg-pausebtn').getBoundingClientRect())")
        check('the pause button is clear of every seat', min(dist(pb, q['seatAt']) for q in s['players']) > rb + 20, True)
        check('the round starts', await to_play(p), True)
        await p.js('TG.test.shield(true)')
        s = await p.state()
        await p.touch([(q['seatAt']['x'], q['seatAt']['y']) for q in s['players']])
        s = await p.state()
        check('four fingers at once: each taps its own ship', [sh['taps'] for sh in s['sim']['ships']], [1, 1, 1, 1])
        await p.touch([(512, 384)])
        s = await p.state()
        check('a tap in the middle of the arena is no one\'s', [sh['taps'] for sh in s['sim']['ships']], [1, 1, 1, 1])
        q = s['players'][2]['seatAt']
        await p.touch([(q['x'] - rb * 2, q['y'] + rb * 0.5)])
        s = await p.state()
        check('a tap near a seat counts for it', [sh['taps'] for sh in s['sim']['ships']], [1, 1, 2, 1])
        await asyncio.sleep(1.2)
        await p.shot('i2-play')
        await p.tap_on('#tg-pausebtn')
        check('the pause button, tapped, pauses', (await p.state())['paused'], True)
        await p.shot('i3-paused')
        check('iPad: no errors', p.errors, [])
    finally:
        await close_page(p)


# ── An iPad turned under the seats ──────────────────────────────────────────

async def turning():
    p = await open_page()
    try:
        # built upright (768 x 1024), lying on its side: the browser has turned the picture 90 degrees
        await p.device(1024, 768, touch=True, angle=90)
        await fresh(p)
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
        await asyncio.sleep(0.5)
        s = await p.state()
        after = [q['seatAt'] for q in s['players']]
        # the same spot of the glass, as the upright page has it: (x, y) -> (768 - y, x)
        want = [{'x': 768 - b['y'], 'y': b['x']} for b in before]
        check('turned upright: the page follows', [s['frame']['angle'], s['frame']['pw'], s['frame']['ph']], [0, 768, 1024])
        check('... and the seats stay under the players\' fingers', [round(dist(a, w_)) for a, w_ in zip(after, want)], [0, 0])
        await p.shot('t2-upright')
        await p.tap_on('#tg-addbot')
        await p.tap_on('#tg-start')
        await to_play(p)
        s = await p.state()
        await p.touch([(s['players'][0]['seatAt']['x'], s['players'][0]['seatAt']['y'])])
        check('turned: a tap on a seat taps its ship', (await p.state())['sim']['ships'][0]['taps'], 1)
        check('turned: no errors', p.errors, [])
    finally:
        await close_page(p)


# ── Phones ──────────────────────────────────────────────────────────────────

async def card_fits(p, label):
    fit = await p.js(
        "(() => { const c = document.getElementById('tg-lobby').getBoundingClientRect(), s = document.getElementById('tg-stage').getBoundingClientRect();"
        " const head = [...document.querySelectorAll('.tg-head-end > *')].filter(e => getComputedStyle(e).display !== 'none').map(e => e.getBoundingClientRect());"
        " const card = document.getElementById('tg-lobby');"
        " return { inside: c.left >= s.left && c.right <= s.right && c.top >= s.top && c.bottom <= s.bottom,"
        "          head: head.every(r => r.right <= c.right - 4 && r.left >= c.left), sideways: card.scrollWidth <= card.clientWidth,"
        "          page: document.scrollingElement.scrollWidth <= innerWidth }; })()")
    check(f'{label}: the card fits, its buttons inside it, nothing scrolls sideways', fit,
          {'inside': True, 'head': True, 'sideways': True, 'page': True})


async def phones():
    p = await open_page()
    try:
        await p.device(390, 664, touch=True, dpr=3)
        await fresh(p)
        await card_fits(p, 'phone upright')
        await p.touch([(195, 2)])
        s = await p.state()
        check('phone upright: the top edge is a seat (no button is in the way)', [len(s['players']), s['players'][0]['seat']['edge'] if s['players'] else None,
                                                                                  await p.js("!!document.querySelector('dialog[open]')")], [1, 0, False])
        await p.touch([(195, 662)])
        await p.tap_on('#tg-addbot')
        await card_fits(p, 'phone upright, three players')
        await p.shot('p1-upright-lobby')
        await p.tap_on('#tg-start')
        await to_play(p)
        await asyncio.sleep(0.3)
        s = await p.state()
        rb = s['frame']['rb']
        chips = s['chips']
        seats = [q['seatAt'] for q in s['players'] if q['seatAt']]
        def clear(c):
            return all(max(c['x'] - q['x'], 0, q['x'] - c['x'] - c['w']) ** 2 + max(c['y'] - q['y'], 0, q['y'] - c['y'] - c['h']) ** 2 > (rb + 8) ** 2 for q in seats)
        check('phone upright: the computer\'s points are shown clear of the seats', bool(chips) and clear(chips), True)
        await p.shot('p2-upright-play')
        check('phone upright: no errors', p.errors, [])
    finally:
        await close_page(p)
    p = await open_page()
    try:
        await p.device(844, 340, touch=True, dpr=3)
        await fresh(p)
        await card_fits(p, 'phone on its side')
        await p.touch([(2, 170)])
        await p.touch([(842, 170)])
        await card_fits(p, 'phone on its side, two players')
        check('phone on its side: the card in two columns', await p.js(
            "document.querySelector('.tg-lobby-side').getBoundingClientRect().left > document.querySelector('.tg-lobby-main').getBoundingClientRect().right"), True)
        await p.shot('p3-side-lobby')
        await p.tap_on('#tg-start')
        await to_play(p)
        s = await p.state()
        await p.touch([(q['seatAt']['x'], q['seatAt']['y']) for q in s['players']])
        s = await p.state()
        check('phone on its side: two thumbs, two taps', [sh['taps'] for sh in s['sim']['ships']], [1, 1])
        await asyncio.sleep(1)
        await p.shot('p4-side-play')
        check('phone on its side: no errors', p.errors, [])
    finally:
        await close_page(p)


# ── Full screen from the settings ───────────────────────────────────────────

async def fullscreen():
    """In a tab of its own, brought to the front: headless Chrome refuses full
    screen ("not granted") to a tab without the focus, as one opened by
    /json/new is, and after an Escape the page left to the browser (one that
    closed a dialog, say)."""
    p = await open_page()
    try:
        await p.device(1280, 800)
        await fresh(p)
        await p.call('Page.bringToFront')
        await p.click_on('#tg-setbtn')
        await p.js("(window.__closes = 0, document.getElementById('tg-settings').addEventListener('close', () => window.__closes++), 1)")
        await p.click_on('#tg-set-fs')
        ok = await p.until('!!document.fullscreenElement', 3)
        await asyncio.sleep(0.2)
        check('full screen from the settings: on, and the settings shown again on top of it', [ok, await p.js("document.getElementById('tg-settings').open"),
              await p.js('window.__closes >= 1'),
              await p.js("(r => !!document.elementFromPoint(r.left + r.width / 2, r.top + 20).closest('#tg-settings'))(document.getElementById('tg-settings').getBoundingClientRect())"),
              await p.js("document.getElementById('tg-set-fs').textContent")], [True, True, True, True, 'Leave full screen'])
        await p.click_on('#tg-set-fs')
        ok = await p.until('!document.fullscreenElement', 3)
        check('... and left from there too, the settings still in front', [ok, await p.js("document.getElementById('tg-settings').open")], [True, True])
        await p.click_on('#tg-settings [data-close]')

        check('full screen: no errors', p.errors, [])
    finally:
        await close_page(p)


# ── Football ────────────────────────────────────────────────────────────────

async def football():
    p = await open_page()
    try:
        await p.device(1280, 800)
        await fresh(p)
        await p.key('KeyA', 'a', 'a')
        await p.key('KeyL', 'l', 'l')
        await p.click_on('#tg-addbot')
        check('football: off at first, the balls\' count hidden', [(await p.state())['game'], await p.js("document.getElementById('tg-balls').hidden")], ['ships', True])
        await pick(p, 'ball')
        s = await p.state()
        check('football chosen: shown, kept, the balls\' count offered', [s['game'], await p.js("document.querySelector('[data-mode=\"ball\"]').getAttribute('aria-pressed')"),
              await p.js("JSON.parse(localStorage.getItem('tangent.v1')).mode"), await p.js("document.getElementById('tg-balls').hidden")], ['ball', 'true', 'ball', False])
        check('... the players in two teams, by turns', [q['team'] for q in s['players']], [0, 1, 0])
        check('... each with its team on a button', await p.js("[...document.querySelectorAll('.tg-pl-team')].map(b => b.textContent)"), ['Red', 'Blue', 'Red'])
        check('... the waiting room plays football: a ball, no spheres', [s['sim']['game'], len(s['sim']['balls']), s['sim']['bullets']], ['ball', 1, 0])
        await p.click_on('.tg-pl-team', 1)
        s = await p.state()
        check('a team\'s button moves the player to the other team', [q['team'] for q in s['players']], [0, 0, 0])
        await p.key('Enter', 'Enter', '\r')
        s = await p.state()
        check('one team empty: no match, and a word why', [s['mode'], await p.js("document.getElementById('tg-note').textContent")],
              ['lobby', 'Each team needs a player: tap a player\u2019s team to move them.'])
        await p.click_on('.tg-pl-team', 1)
        await p.click_on('[data-balls="2"]')
        await p.click_on('[data-target="3"]')
        s = await p.state()
        check('two balls chosen: the waiting room has two', [s['balls'], len(s['sim']['balls'])], [2, 2])
        await p.shot('f1-lobby')
        await p.key('Enter', 'Enter', '\r')
        s = await p.state()
        check('Enter starts the football match', [s['mode'], s['sim']['game'], s['sim']['practice'], len(s['sim']['balls']), s['sim']['teams']], ['play', 'ball', False, 2, [0, 0]])
        check('... each team in its own half', [sh['x'] < s['sim']['w'] / 2 for sh in s['sim']['ships']], [True, False, True])
        check('the round starts', await to_play(p), True)
        await p.key('KeyA', 'a', 'a')
        await asyncio.sleep(0.05)
        check('a key taps its ship in football too', (await p.state())['sim']['ships'][0]['taps'], 1)
        await asyncio.sleep(0.8)
        check('no spheres in football', (await p.state())['sim']['bullets'], 0)
        await p.js('TG.test.goal(0)')
        ok = await p.until("TG.inspect().sim.teams[0] === 1", 3)
        check('a goal: the Red team\'s point, and it is said', [ok, await p.js("document.getElementById('tg-say').textContent")], [True, 'Red team scores!'])
        await asyncio.sleep(0.3)
        await p.shot('f2-goal')
        await p.js('TG.test.warp(10)')
        for _ in range(2):
            await p.until("TG.inspect().sim.balls.some(b => b.live)", 4)
            await p.js('TG.test.goal(0)')
            await asyncio.sleep(0.1)
        ok = await p.until("TG.inspect().mode === 'over'", 10)
        await p.js('TG.test.warp(1)')
        s = await p.state()
        check('three goals: the Red team wins the match', [ok, s['sim']['champTeam'], s['sim']['teams']], [True, 0, [3, 0]])
        check('... the end card names the team', await p.js("document.getElementById('tg-over-title').textContent"), 'Red team wins!')
        check('... and lists the teams with their goals and players', await p.js(
            "[...document.querySelectorAll('#tg-standings li')].map(li => [li.querySelector('.tg-st-name').textContent, li.querySelectorAll('.tg-shape').length, li.querySelector('.tg-st-score').textContent])"),
            [['Red team', 2, '3 goals'], ['Blue team', 1, '0 goals']])
        await p.shot('f3-over')
        await p.key('Enter', 'Enter', '\r')
        check('Enter plays again, from nothing', [(await p.state())['sim']['teams'], (await p.state())['mode']], [[0, 0], 'play'])
        await p.key('Escape', 'Escape')
        await p.click_on('#tg-endmatch')
        await pick(p, 'ships')
        s = await p.state()
        check('back to the last ship: no balls, the players by their colours', [s['game'], s['sim']['game'], await p.js("document.getElementById('tg-balls').hidden"),
              await p.js("[...document.querySelectorAll('.tg-pl-name')].map(e => e.textContent)")], ['ships', 'ships', True, ['Red', 'Blue', 'Yellow']])
        check('football: no errors', p.errors, [])
    finally:
        await close_page(p)
    p = await open_page()
    try:
        await p.device(1024, 768, touch=True)
        await fresh(p)
        await pick(p, 'ball', touch=True)
        for x, y in [(2, 250), (1022, 250), (2, 520), (1022, 520)]:
            await p.touch([(x, y)])
        s = await p.state()
        check('football on an iPad: players start in the team whose goal is on their side', [q['team'] for q in s['players']], [0, 1, 0, 1])
        await p.tap_on('#tg-start')
        s = await p.state()
        check('... and in their own half, by their seats', [sh['screen']['x'] < 512 for sh in s['sim']['ships']], [True, False, True, False])
        await to_play(p)
        s = await p.state()
        await p.touch([(q['seatAt']['x'], q['seatAt']['y']) for q in s['players']])
        check('... four fingers, four ships', [sh['taps'] for sh in (await p.state())['sim']['ships']], [1, 1, 1, 1])
        await asyncio.sleep(1)
        await p.shot('f4-ipad')
        check('football on an iPad: no errors', p.errors, [])
    finally:
        await close_page(p)
    p = await open_page()
    try:
        await p.device(844, 340, touch=True, dpr=3)
        await fresh(p)
        await pick(p, 'ball', touch=True)
        await p.touch([(2, 170)])
        await p.touch([(842, 170)])
        await card_fits(p, 'football on a phone on its side')
        await p.shot('f5-phone')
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
NAMES = {'paint': 'Paint', 'tag': 'Tag', 'collect': 'Collect', 'king': 'King of the circle', 'coop': 'Together',
         'trails': 'Light trails', 'race': 'Race'}


async def games():
    p = await open_page()
    try:
        await p.device(1280, 800)
        await fresh(p)
        await p.click_on('#tg-modebtn')
        check('the Game button opens the list of the nine games, the one being played marked', [
            await p.js("document.getElementById('tg-modes').open"),
            await p.js("[...document.querySelectorAll('#tg-modelist [data-mode]')].map(b => b.getAttribute('data-mode'))"),
            await p.js("[...document.querySelectorAll('#tg-modelist [aria-pressed=\"true\"]')].map(b => b.getAttribute('data-mode'))")],
            [True, ['ships', 'ball', 'paint', 'tag', 'collect', 'king', 'coop', 'trails', 'race'], ['ships']])
        await p.click_on('#tg-modes [data-close]')
        await p.click_on('[data-target="3"]')
        await p.key('KeyA', 'a', 'a')
        await p.key('KeyL', 'l', 'l')
        for game in ['paint', 'tag', 'collect', 'king', 'trails', 'race']:
            await pick(p, game)
            s = await p.state()
            check(f'{game}: chosen, named, said what it is, and played in the waiting room', [
                s['game'], await p.js("document.getElementById('tg-modename').textContent"),
                len(await p.js("document.getElementById('tg-modedesc').textContent")) > 20, s['sim']['game'], s['sim']['practice']],
                [game, NAMES[game], True, game, True])
            check(f'{game}: teams offered only where the game has them', await p.js("document.getElementById('tg-teams').hidden"),
                  game not in ('paint', 'collect', 'king'))
            await p.key('Enter', 'Enter', '\r')
            ok = await to_play(p)
            shows = await p.until(SIGN[game], 4)
            check(f'{game}: the match starts and the game is on', [ok, shows, (await p.state())['sim']['game']], [True, True, game])
            await p.js('TG.test.warp(12)')
            for _ in range(3):
                await p.until("TG.inspect().sim.phase === 'play' || TG.inspect().mode === 'over'", 8)
                if (await p.state())['mode'] == 'over':
                    break
                await p.js('TG.test.win(0)')
                await p.until("TG.inspect().sim.phase !== 'play'", 6)
            ok = await p.until("TG.inspect().mode === 'over'", 10)
            await p.js('TG.test.warp(1)')
            s = await p.state()
            check(f'{game}: three rounds to Red, and the match is won', [ok, s['sim']['champion'], s['players'][0]['score']], [True, 0, 3])
            check(f'{game}: the end card names the winner', await p.js("document.getElementById('tg-over-title').textContent"), 'Red wins!')
            await p.shot(f'g-{game}')
            await p.click_on('#tg-toplayers')

        # teams in paint
        await pick(p, 'paint')
        await p.click_on('[data-teams="1"]')
        s = await p.state()
        check('paint in teams: chosen and kept, the players on two teams', [s['teams'], await p.js("JSON.parse(localStorage.getItem('tangent.v1')).teams"),
              await p.js("[...document.querySelectorAll('.tg-pl-team')].map(b => b.textContent)"), s['sim']['teamsOn']], [True, True, ['Red', 'Blue'], True])
        await p.key('Enter', 'Enter', '\r')
        await to_play(p)
        await p.js('TG.test.warp(12)')
        for _ in range(3):
            await p.until("TG.inspect().sim.phase === 'play' || TG.inspect().mode === 'over'", 8)
            if (await p.state())['mode'] == 'over':
                break
            await p.js('TG.test.win(0)')
            await p.until("TG.inspect().sim.phase !== 'play'", 6)
        await p.until("TG.inspect().mode === 'over'", 10)
        await p.js('TG.test.warp(1)')
        s = await p.state()
        check('paint in teams: the Red team wins, by points', [s['sim']['champTeam'], s['sim']['teams'], await p.js("document.getElementById('tg-over-title').textContent"),
              await p.js("document.querySelector('#tg-standings .tg-st-score').textContent")], [0, [3, 0], 'Red team wins!', '3 points'])
        await p.click_on('#tg-toplayers')
        await p.click_on('[data-teams="0"]')

        # together: one player can play; how long they lasted, and the best kept
        await p.js("document.querySelectorAll('.tg-pl-x')[1].click()")
        await pick(p, 'coop')
        check('together: no points to play to, and one player is enough', [await p.js("document.getElementById('tg-target').hidden"),
              await p.js("document.getElementById('tg-start').getAttribute('aria-disabled')")], [True, 'false'])
        await p.key('Enter', 'Enter', '\r')
        ok = await to_play(p)
        shows = await p.until(SIGN['coop'], 5)
        check('together: alone against the cannon, which fires', [ok, shows], [True, True])
        await asyncio.sleep(1.0)
        await p.js('TG.test.win(0)')
        ok = await p.until("TG.inspect().mode === 'over'", 10)
        s = await p.state()
        lasted = s['sim']['survived']
        check('together: when everyone is down it is over, and says how long', [ok, lasted > 2,
              (await p.js("document.getElementById('tg-over-title').textContent")).startswith('You lasted 0:0')], [True, True, True])
        check('... and the best for one player is kept', abs(s['best'].get('1', 0) - lasted) < 0.11, True)
        await p.shot('g-coop')
        await p.click_on('#tg-toplayers')
        check('the other games: no errors', p.errors, [])
    finally:
        await close_page(p)
    p = await open_page()
    try:
        await p.device(844, 340, touch=True, dpr=3)
        await fresh(p)
        await pick(p, 'paint', touch=True)
        await p.tap_on('[data-teams="1"]')
        await p.touch([(2, 170)])
        await p.touch([(842, 170)])
        await card_fits(p, 'paint in teams on a phone on its side')
        await p.shot('g-phone')
    finally:
        await close_page(p)


FF_HIDDEN = "document.getElementById('tg-ffbtn').hidden"
FF_WHY = "document.querySelector('#tg-ffbtn .tg-ff-why').textContent"
FF_LABEL = "document.getElementById('tg-ff-label').textContent"


async def faster():
    """Fast forward while only computer players are left in a round."""
    p = await open_page()
    try:
        await p.device(1280, 800)
        await fresh(p)
        await p.key('KeyA', 'a', 'a')
        await p.click_on('#tg-addbot')
        await p.click_on('#tg-addbot')
        await p.js('TG.test.seed(5)')
        await p.key('Enter', 'Enter', '\r')
        ok = await to_play(p)
        await p.js('TG.test.shield(true)')   # the computers stay in the round
        await asyncio.sleep(0.4)
        s = await p.state()
        check('fast forward: not offered while a person still plays the round', [ok, s['ffShown'], await p.js(FF_HIDDEN)], [True, False, True])
        await p.js('TG.test.out(0)')
        shown = await p.until('TG.inspect().ffShown', 3)
        check('the person out, only computers left: Fast forward, saying why', [shown, await p.js(FF_HIDDEN), await p.js(FF_WHY), await p.js(FF_LABEL)],
              [True, False, 'Only computer players left', 'Fast forward'])
        mid = await p.js("(() => { const r = document.getElementById('tg-ffbtn').getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; })()")
        check('... in the middle of the arena, below the centre', [abs(mid[0] - 640) <= 2, 480 < mid[1] < 620], [True, True])
        await p.shot('ff-offered')
        t0 = (await p.state())['sim']['roundTime']
        await asyncio.sleep(1.0)
        normal = (await p.state())['sim']['roundTime'] - t0
        await p.click_on('#tg-ffbtn')
        s = await p.state()
        check('a click: fast forward on, and the button says how to go back', [s['ff'], s['ffSpeed'],
              await p.js("document.getElementById('tg-ffbtn').getAttribute('aria-pressed')"), await p.js(FF_LABEL)], [True, 5, 'true', 'Normal speed'])
        t1 = (await p.state())['sim']['roundTime']
        await asyncio.sleep(1.0)
        quick = (await p.state())['sim']['roundTime'] - t1
        check(f'... the round goes several times as fast ({quick / max(normal, 1e-6):.1f} times)', quick > 3 * normal, True)
        await p.click_on('#tg-ffbtn')
        check('another click: the normal speed again', [(await p.state())['ff'], await p.js(FF_LABEL)], [False, 'Fast forward'])
        await p.click_on('#tg-ffbtn')
        await p.js('TG.test.finishRound(1)')
        ended = await p.until("TG.inspect().sim.phase !== 'play'", 4)
        s = await p.state()
        check('the round over: fast forward off, the button gone', [ended, s['ff'], await p.js(FF_HIDDEN)], [True, False, True])
        await to_play(p)
        await asyncio.sleep(0.3)
        s = await p.state()
        check('the next round, the person back in it: no button', [s['ffShown'], s['sim']['ships'][0]['alive']], [False, True])
        await p.js('(TG.test.shield(true), TG.test.out(0), 1)')
        await p.until('TG.inspect().ffShown', 3)
        await p.click_on('#tg-pausebtn')
        check('paused: the button is not over the pause card', await p.js(FF_HIDDEN), True)
        await p.click_on('#tg-resume')
        back = await p.until('TG.inspect().ffShown', 3)
        await p.js("(document.querySelector('[name=\"tg-lang\"][value=\"sv\"]').click(), 1)")
        check('playing on, it is back; in Swedish', [back, await p.js(FF_WHY), await p.js(FF_LABEL)], [True, 'Bara datorspelare kvar', 'Spola fram'])
        await p.js("(document.querySelector('[name=\"tg-lang\"][value=\"en\"]').click(), 1)")
        await p.click_on('#tg-pausebtn')
        await p.click_on('#tg-endmatch')

        # computers alone: offered from the start, in a game where no one is out too
        await p.js("(document.querySelectorAll('.tg-pl-x')[0].click(), 1)")
        await p.key('Enter', 'Enter', '\r')
        await to_play(p)
        shown = await p.until('TG.inspect().ffShown', 3)
        check('two computers alone, the last ship: offered from the start', [shown, [q['kind'] for q in (await p.state())['players']]], [True, ['bot', 'bot']])
        await p.click_on('#tg-pausebtn')
        await p.click_on('#tg-endmatch')
        await pick(p, 'ball')
        await p.key('Enter', 'Enter', '\r')
        await to_play(p)
        check('... and at football', await p.until('TG.inspect().ffShown', 3), True)
        await p.click_on('#tg-pausebtn')
        await p.click_on('#tg-endmatch')
        await pick(p, 'ships')
        check('fast forward: no errors', p.errors, [])
    finally:
        await close_page(p)
    p = await open_page()
    try:
        await p.device(1024, 768, touch=True)
        await fresh(p)
        await p.touch([(200, 766)])
        await p.tap_on('#tg-addbot')
        await p.tap_on('#tg-addbot')
        await p.tap_on('#tg-start')
        await to_play(p)
        await p.js('(TG.test.shield(true), TG.test.out(0), 1)')
        shown = await p.until('TG.inspect().ffShown', 3)
        await p.tap_on('#tg-ffbtn')
        s = await p.state()
        check('iPad: a finger on Fast forward', [shown, s['ff']], [True, True])
        await p.shot('ff-ipad')
        check('iPad, fast forward: no errors', p.errors, [])
    finally:
        await close_page(p)


CTL_TEXT = "document.getElementById('tg-ctl-text').textContent"
CHOSEN = "[...document.querySelectorAll('#tg-settings input[type=radio]:checked')].map(r => r.name + '=' + r.value)"
NOTE = "document.getElementById('tg-note').textContent"
DONE = '#tg-settings .tg-dialog-foot [data-close]'


async def way(p, i):
    """How ship i goes a moment after a press: a right (clockwise) or left circle, or straight on."""
    await asyncio.sleep(0.05)
    sh = (await p.state())['sim']['ships'][i]
    return 'fly' if sh['mode'] == 'fly' else ('cw' if sh['spin'] == 1 else 'ccw')


async def controls():
    """The buttons, from the settings: which way one button turns, two
    buttons each (left and right), and hold to turn."""
    p = await open_page()
    try:
        await p.device(1280, 800)
        await fresh(p)
        check('controls: the waiting room says how the buttons are set', await p.js(CTL_TEXT),
              'One button each: tap to circle clockwise, tap again to fly straight on.')
        await p.click_on('#tg-ctl')
        check('... a click on it opens the settings: one button, clockwise, taps', [await p.js("document.getElementById('tg-settings').open"),
              await p.js(CHOSEN), await p.js("document.getElementById('tg-set-spin').disabled")],
              [True, ['tg-buttons=1', 'tg-spin=1', 'tg-hold=0', 'tg-lang=en'], False])
        await p.click_on('input[name="tg-spin"][value="-1"]')
        s = await p.state()
        check('anticlockwise: chosen, kept, said, and the waiting room turns that way', [s['controls'], await p.js("JSON.parse(localStorage.getItem('tangent.v1')).spin"),
              await p.js(CTL_TEXT), s['sim']['spin']],
              [{'spin': -1, 'buttons': 1, 'hold': False}, -1, 'One button each: tap to circle anticlockwise, tap again to fly straight on.', -1])
        await p.shot('c0-settings')
        await p.click_on(DONE)
        await p.key('KeyA', 'a', 'a')
        s0 = await p.state()
        await asyncio.sleep(0.25)
        s1 = await p.state()
        check('... a player who joins circles anticlockwise', [s1['sim']['ships'][0]['spin'], s1['sim']['ships'][0]['th'] < s0['sim']['ships'][0]['th']], [-1, True])
        await p.key('KeyA', 'a', 'a')
        w1 = await way(p, 0)
        await p.key('KeyA', 'a', 'a')
        check('... and a tap there and another: straight on, then a left circle', [w1, await way(p, 0)], ['fly', 'ccw'])

        # two buttons each
        await p.click_on('#tg-setbtn')
        await p.click_on('input[name="tg-buttons"][value="2"]')
        s = await p.state()
        check('two buttons each: chosen and kept, one button\'s way set aside, and the words say so', [
            s['controls']['buttons'], await p.js("JSON.parse(localStorage.getItem('tangent.v1')).buttons"),
            await p.js("document.getElementById('tg-set-spin').disabled"), await p.js(CTL_TEXT), await p.js("document.getElementById('tg-lead-keys').textContent")],
            [2, 2, True, 'Two buttons each: tap one to turn that way, the same one again to fly straight on.',
             'Press a key, or click a mouse button, for turning left, then another for turning right: they are yours.'])
        check('... Red waits for a second button, and is told so; the ships start clockwise', [s['players'][0]['how'], s['players'][0]['waiting'], await p.js(NOTE),
              s['sim']['spin'], s['sim']['buttons']], ['left: key A; right: press one', True, 'Red: press a key or button for turning right.', 1, 2])
        await p.click_on(DONE)
        await p.key('KeyS', 's', 's')
        s = await p.state()
        check('a second key is Red\'s right one', [len(s['players']), s['players'][0]['control2'], s['players'][0]['how'], s['players'][0]['waiting'], await p.js(NOTE)],
              [1, 'k:KeyS', 'left: key A; right: key S', False, ''])
        await p.key('KeyL', 'l', 'l')
        await p.key('Enter', 'Enter', '\r')
        s = await p.state()
        check('Blue joins by L, and no match starts while Blue has no right key', [s['mode'], s['players'][1]['how'], await p.js(NOTE)],
              ['lobby', 'left: key L; right: press one', 'Blue: press a key or button for turning right.'])
        await p.key('Semicolon', 'ö', 'ö')
        await p.click(200, 700, 'left')
        await p.click(200, 700, 'right')
        s = await p.state()
        check('Blue\'s right is Ö; the mouse\'s left and right buttons are one player', [q['how'] for q in s['players']],
              ['left: key A; right: key S', 'left: key L; right: key Ö', 'left: left mouse button; right: right mouse button'])
        await p.shot('c1-two-lobby')
        await p.key('Enter', 'Enter', '\r')
        s = await p.state()
        check('the match starts with two buttons each', [s['mode'], s['sim']['buttons'], s['sim']['spin']], ['play', 2, 1])
        await asyncio.sleep(0.3)
        await p.shot('c1b-two-countdown')
        await to_play(p)
        await p.js('TG.test.shield(true)')
        ways = [await way(p, 0)]
        for code, key in [('KeyS', 's'), ('KeyS', 's'), ('KeyA', 'a'), ('KeyA', 'a'), ('KeyA', 'a')]:
            await p.key(code, key, key)
            ways.append(await way(p, 0))
        check('Red circling right: S (right) straight on, S a right circle, A (left) a left circle, A straight on, A a left circle',
              ways, ['cw', 'fly', 'cw', 'ccw', 'fly', 'ccw'])
        await p.click(640, 400, 'right')
        w1 = await way(p, 2)
        await p.click(640, 400, 'left')
        check('the mouse: the right button flies Yellow straight on from its right circle, the left one a left circle', [w1, await way(p, 2)], ['fly', 'ccw'])
        await asyncio.sleep(0.3)
        await p.shot('c2-two-play')

        # hold to turn
        await p.key('Escape', 'Escape')
        await p.click_on('#tg-endmatch')
        await p.click_on('#tg-ctl')
        await p.click_on('input[name="tg-hold"][value="1"]')
        await p.click_on(DONE)
        check('hold to turn: chosen, kept and said', [await p.js("JSON.parse(localStorage.getItem('tangent.v1')).hold"), await p.js(CTL_TEXT)],
              [True, 'Two buttons each: hold one to turn that way, let go to fly straight on.'])
        await p.key('Enter', 'Enter', '\r')
        await to_play(p)
        await p.js('TG.test.shield(true)')
        await asyncio.sleep(0.05)
        check('held, the round starts with no button down: every ship flies straight on', [sh['mode'] for sh in (await p.state())['sim']['ships']], ['fly', 'fly', 'fly'])
        ways = []
        await p.key_down('KeyA', 'a', 'a')
        ways.append(await way(p, 0))
        await p.key_down('KeyS', 's', 's')
        ways.append(await way(p, 0))
        await p.key_up('KeyS', 's')
        ways.append(await way(p, 0))
        await p.key_up('KeyA', 'a')
        ways.append(await way(p, 0))
        check('Red holds A: a left circle; S too: right, the last pressed; S let go: left again; A let go: straight on', ways, ['ccw', 'cw', 'ccw', 'fly'])
        await p.key('Escape', 'Escape')
        await p.click_on('#tg-endmatch')
        await p.key_down('KeyA', 'a', 'a')
        await p.key('Enter', 'Enter', '\r')
        await to_play(p)
        await asyncio.sleep(0.05)
        s = await p.state()
        check('A held through the start: Red circles left from the first moment, Blue flies', [(sh['mode'], sh['spin']) for sh in s['sim']['ships']][:2],
              [('orbit', -1), ('fly', 1)])
        await p.key_up('KeyA', 'a')
        check('... and straight on when A comes up', await way(p, 0), 'fly')

        # back to one button: everyone keeps their first
        await p.key('Escape', 'Escape')
        await p.click_on('#tg-endmatch')
        await p.click_on('#tg-ctl')
        await p.click_on('input[name="tg-buttons"][value="1"]')
        s = await p.state()
        check('back to one button: each player keeps the first, the way chosen before is back', [[q['how'] for q in s['players']], s['sim']['spin'],
              await p.js("document.getElementById('tg-set-spin').disabled")], [['key A', 'key L', 'left mouse button'], -1, False])
        await p.click_on(DONE)
        await p.key('Enter', 'Enter', '\r')
        await to_play(p)
        await p.js('TG.test.shield(true)')
        ways = [await way(p, 0)]
        await p.key_down('KeyA', 'a', 'a')
        ways.append(await way(p, 0))
        await p.key_up('KeyA', 'a')
        ways.append(await way(p, 0))
        check('one button held, anticlockwise: straight on from the start, a left circle while A is down, straight on when it comes up', ways, ['fly', 'ccw', 'fly'])
        await p.key('Escape', 'Escape')
        await p.click_on('#tg-endmatch')
        await p.click_on('#tg-setbtn')
        await p.click_on('input[name="tg-lang"][value="sv"]')
        check('the settings in Swedish', await p.js("[...document.querySelectorAll('#tg-settings legend')].map(l => l.textContent)"),
              ['Knappar per spelare', 'Med en knapp svänger skeppen', 'Tryck', 'Språk'])
        check('... and the line in the waiting room', await p.js(CTL_TEXT), 'En knapp var: håll inne för att cirkla moturs, släpp för att flyga rakt fram.')
        await p.click_on('input[name="tg-lang"][value="en"]')
        await p.click_on(DONE)
        check('controls on a computer: no errors', p.errors, [])
    finally:
        await close_page(p)

    p = await open_page()
    try:
        await p.device(1024, 768, touch=True)
        await fresh(p)
        await p.tap_on('#tg-setbtn')
        await p.tap_on('input[name="tg-buttons"][value="2"]')
        await p.tap_on(DONE)
        check('iPad, two buttons each: the touch screen\'s words say so', await p.js("document.getElementById('tg-lead-touch').textContent"),
              'Tap the edge of the screen where you sit: that spot is your two buttons, the left half turning left and the right half right.')
        await p.touch([(300, 766)])
        await p.touch([(600, 2)])
        await p.touch([(1022, 380)])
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
        await to_play(p)
        await p.js('TG.test.shield(true)')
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
        await p.tap_on('#tg-endmatch')
        await p.tap_on('#tg-setbtn')
        await p.tap_on('input[name="tg-hold"][value="1"]')
        await p.tap_on(DONE)
        await p.tap_on('#tg-start')
        await to_play(p)
        await p.js('TG.test.shield(true)')
        s = await p.state()
        q = s['players'][0]['halves'][0]
        w0 = await way(p, 0)
        await p.touch_down([(q['x'], q['y'])])
        w1 = await way(p, 0)
        await asyncio.sleep(0.2)
        await p.shot('c4-ipad-held')
        w2 = await way(p, 0)
        await p.touch_up()
        check('held: straight on from the start, a finger kept on the left half a left circle, lifted straight on', [w0, w1, w2, await way(p, 0)], ['fly', 'ccw', 'ccw', 'fly'])
        check('controls on an iPad: no errors', p.errors, [])
    finally:
        await close_page(p)

    p = await open_page()
    try:
        await p.device(844, 340, touch=True, dpr=3)
        await fresh(p)
        await p.js("(localStorage.setItem('tangent.v1', JSON.stringify({ buttons: 2, hold: true })), 1)")
        await p.reload()
        await p.touch([(2, 170)])
        await p.touch([(842, 170)])
        await card_fits(p, 'two buttons each, held, on a phone on its side')
        s = await p.state()
        half = s['frame']['half']
        check('... two pills, inside the screen', all(half + 6 <= q['seatAt']['y'] <= 340 - half - 6 for q in s['players']) and len(s['players']) == 2, True)
        await p.shot('c5-phone-pills')
    finally:
        await close_page(p)


async def main():
    which = sys.argv[1:] or ['desktop', 'fullscreen', 'ipad', 'turning', 'phones', 'football', 'games', 'faster', 'controls']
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


asyncio.run(main())
