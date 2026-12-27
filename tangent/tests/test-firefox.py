#!/usr/bin/env python3
"""tangent.html in Firefox: the parts of test-ui.py and test-ui-more.py, with
the same checks.

What those ask of Chrome's debugging port is asked of Firefox here, by its own
protocol (WebDriver BiDi), through the line to it that the drawing game's tests
have (cyklar/tests/test-firefox.py). Every page is a Firefox of its own, without
a window, with a profile and a home folder that go when it does: nothing is
written in yours, and nothing is heard. What it is told by its settings is what
a screen says of itself: that it is touched, light or dark, less motion, the
languages it asks for.

    FIREFOX=<the program> python3 tangent/tests/test-firefox.py [part ...]

FIREFOX is the program inside the application, as in
/Applications/Firefox.app/Contents/MacOS/firefox (where it is looked for if
none is named); it can also be a copy that is not installed. The same server as
for test-ui.py is needed (port 8866, TG_HTTP_PORT for another), and no Chrome.
TG_JOBS=<n> runs n parts at a time (three unless it is given), TG_SHOTS=<folder>
keeps pictures.

A finger that is put down and lifted by its remote control is a click to Firefox
only now and then: a button is pressed by the mouse here, where Chrome's is
tapped.
"""
import asyncio
import importlib.util
import json
import os
import sys

sys.dont_write_bytecode = True
HERE = os.path.dirname(os.path.abspath(__file__))


def load(name, *path):
    spec = importlib.util.spec_from_file_location(name, os.path.join(HERE, *path))
    m = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(m)
    return m


MORE = load('tgmore', 'test-ui-more.py')
LINE = load('cyfirefox', '..', '..', 'cyklar', 'tests', 'test-firefox.py')
T = MORE.T
T.JOBS = int(os.environ.get('TG_JOBS', '3'))

LEFT_OUT = ()
KEYS = dict(LINE.KEYS, Backspace='\ue003', Shift='\ue008', Control='\ue009', Alt='\ue00a', Meta='\ue03d', Home='\ue011', End='\ue010')
BUTTONS = {'left': 0, 'middle': 1, 'right': 2, 'back': 3, 'forward': 4}

# In every page, for a screen that is touched: Firefox on a computer says that it has no fingers. And which way it is turned.
SCREEN = """
  if (@TOUCH@) Object.defineProperty(Navigator.prototype, 'maxTouchPoints', { get: () => 10 });
  if (@ANGLE@ !== null) { window.__angle = @ANGLE@; Object.defineProperty(screen, 'orientation', { configurable: true, value: { get angle() { return window.__angle; }, type: 'any', addEventListener() {}, removeEventListener() {} } });
    Object.defineProperty(window, 'orientation', { configurable: true, get: () => window.__angle > 180 ? window.__angle - 360 : window.__angle }); }
"""


class Firefox(T.Page):
    """A page of Firefox that answers to what test-ui.py asks of one of Chrome's."""

    def __init__(self, fox, tid):
        super().__init__(None)
        self.fox, self.tid, self.touched, self.angle, self.down = fox, tid, False, None, []
        self.scripts, self.blocked = {}, []

    async def pump(self):
        """(What Firefox tells comes by the line: Fox.pump.)"""

    async def js(self, expr):
        # (what goes wrong in the question is no error of the page's)
        r = await self.fox.call('script.evaluate', {
            'expression': f'(async () => {{ try {{ return JSON.stringify([await ({expr})]); }} catch (e) {{ return "!" + e; }} }})()',
            'target': {'context': self.tid}, 'awaitPromise': True, 'userActivation': False}, timeout=120)
        if r.get('type') == 'exception':
            raise RuntimeError(str(r['exceptionDetails'].get('text'))[:300])
        v = r['result'].get('value')
        if v is None or v.startswith('!'):
            raise RuntimeError(str(v)[1:300])
        return json.loads(v)[0]

    async def set(self, name, value):
        """One of Firefox's own settings, while it runs."""
        await self.fox.set(name, value)

    async def device(self, w, h, touch=False, angle=None, dpr=2):
        await self.fox.call('browsingContext.setViewport', {'context': self.tid, 'viewport': {'width': w, 'height': h}, 'devicePixelRatio': dpr})
        if touch != self.touched:
            await self.set('ui.primaryPointerCapabilities', 1 if touch else 6)
            await self.set('ui.allPointerCapabilities', 1 if touch else 6)
        if (touch, angle) != (self.touched, self.angle):
            self.touched, self.angle = touch, angle
            if 'screen' in self.scripts:
                await self.fox.call('script.removePreloadScript', {'script': self.scripts.pop('screen')})
            self.scripts['screen'] = await self.script(SCREEN.replace('@TOUCH@', json.dumps(touch)).replace('@ANGLE@', json.dumps(angle)))
            if angle is not None:
                await self.js(f"('__angle' in window && (window.__angle = {angle}, window.dispatchEvent(new Event('orientationchange'))), 1)")

    async def script(self, source):
        # (not in the empty page, of no address, that a window has at first)
        return (await self.fox.call('script.addPreloadScript', {'functionDeclaration': '() => { if (!location.host) return;\n' + source + '\n}', 'contexts': [self.tid]}))['script']

    async def fingers(self, *acts):
        """What each finger does, all at once: its acts, one list a finger."""
        await self.fox.call('input.performActions', {'context': self.tid, 'actions': [
            {'type': 'pointer', 'id': f'finger {k}', 'parameters': {'pointerType': 'touch'}, 'actions': list(a)} for k, a in enumerate(acts)]})

    async def tap_on(self, selector, index=0):
        await self.click_on(selector, index)

    async def call(self, method, params=None, timeout=60):
        p = params or {}

        def there(q):
            return {'type': 'pointerMove', 'x': max(0, round(q['x'])), 'y': max(0, round(q['y']))}
        if method == 'Page.addScriptToEvaluateOnNewDocument':
            await self.script(p['source'])
        elif method == 'Page.navigate':
            await self.fox.call('browsingContext.navigate', {'context': self.tid, 'url': p['url'], 'wait': 'none'})
        elif method == 'Page.reload':
            await self.fox.call('browsingContext.reload', {'context': self.tid, 'wait': 'none'})
        elif method == 'Page.captureScreenshot':
            return await self.fox.call('browsingContext.captureScreenshot', {'context': self.tid})
        elif method == 'Input.dispatchTouchEvent':
            if p['type'] == 'touchStart':
                self.down = p['touchPoints']
                await self.fingers(*([there(q), {'type': 'pointerDown', 'button': 0}] for q in self.down))
            elif p['type'] == 'touchMove':
                await self.fingers(*([there(q)] for q in p['touchPoints']))
            else:
                await self.fingers(*([{'type': 'pointerUp', 'button': 0}] for _ in self.down))
                self.down = []
        elif method == 'Input.dispatchMouseEvent':
            b = BUTTONS[p.get('button', 'left')]
            act = {'mousePressed': [{'type': 'pointerDown', 'button': b}], 'mouseReleased': [{'type': 'pointerUp', 'button': b}]}.get(p['type'], [])
            await self.fox.call('input.performActions', {'context': self.tid, 'actions': [{'type': 'pointer', 'id': 'the mouse', 'parameters': {'pointerType': 'mouse'}, 'actions': [there(p)] + act}]})
        elif method == 'Input.dispatchKeyEvent':
            await self.fox.call('input.performActions', {'context': self.tid, 'actions': [
                {'type': 'key', 'id': 'the keys', 'actions': [{'type': 'keyUp' if p['type'] == 'keyUp' else 'keyDown', 'value': KEYS.get(p['key'], p['key'])}]}]})
        elif method == 'Input.insertText':
            await self.js(f"(document.execCommand('insertText', false, {json.dumps(p['text'])}), 1)")
        elif method == 'Network.setBlockedURLs':
            for one in self.blocked:
                await self.fox.call('network.removeIntercept', {'intercept': one})
            self.blocked = [(await self.fox.call('network.addIntercept', {'phases': ['beforeRequestSent'], 'contexts': [self.tid],
                                                                          'urlPatterns': [{'type': 'pattern', 'pathname': '/tangent/js/' + u.strip('*')}]}))['intercept'] for u in p['urls']]
        elif method not in ('Network.enable', 'Page.bringToFront'):
            raise RuntimeError(f'Firefox is not told how to do {method}')
        return {}


async def open_page(theme='light', motion='no-preference', languages='en-GB,en'):
    # (written into the profile before anything is waited for: the next page's settings are not this one's)
    LINE.PREFS.update({'layout.css.prefers-color-scheme.content-override': 0 if theme == 'dark' else 1, 'ui.prefersReducedMotion': int(motion == 'reduce'),
                       'intl.accept_languages': languages, 'full-screen-api.transition-duration.enter': '0 0', 'full-screen-api.transition-duration.leave': '0 0',
                       'full-screen-api.warning.timeout': 0})
    fox = LINE.Fox()
    await fox.start()
    tid = (await fox.call('browsingContext.getTree'))['contexts'][0]['context']
    page = Firefox(fox, tid)
    fox.pages[tid] = page
    # its window has the keyboard, as one in front has: without it Enter and Space press no button
    await fox.set('ui.prefersReducedMotion', int(motion == 'reduce'))
    await fox.call('script.evaluate', {'expression': '(Services.focus.activeWindow = window, window.focus(), gBrowser.selectedBrowser.focus(), 1)', 'target': {'context': fox.window}, 'awaitPromise': False})
    await page.before(T.CLOCK)
    return page


async def close_page(page):
    await page.fox.end()


if __name__ == '__main__':
    if not os.path.exists(LINE.PROGRAM):
        sys.exit(f'no Firefox at {LINE.PROGRAM}: name one by FIREFOX')
    T.open_page, T.close_page, MORE.STILL = open_page, close_page, True
    T.PARTS = [q for q in MORE.BOTH if q.__name__ not in LEFT_OUT]
    asyncio.run(T.main())
