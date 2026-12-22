"""The driver of the SL boards' browser tests: a page in the made-up world of sl-world.js.

A Chrome with a debugging port and a server of the repository are the caller's
to start; SITE_CDP_PORT and SITE_HTTP_PORT say where (9222 and 8765 if not):

    python3 resources/tests/serve.py 8765
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" --headless=new \\
        --mute-audio --remote-debugging-port=9222 --user-data-dir=/tmp/some-profile \\
        --disable-backgrounding-occluded-windows --disable-renderer-backgrounding \\
        --disable-features=MacWebContentsOcclusion,CalculateNativeWinOcclusion

The last three are for a Mac whose screen is locked: Chrome then calls every tab
hidden a second after it has opened, headless or not, and the boards pause.

Every tab is in a browser context of its own, so that tabs side by side do not
share a storage, and has a connection of its own, so that they can be driven at
the same time (asyncio.gather). Nothing waits a fixed time where there is
something to wait for: until() asks the page until it is so.
"""
import asyncio
import base64
import json
import os
import sys
import time
import urllib.request

import websockets

HTTP = int(os.environ.get('SITE_HTTP_PORT', '8765'))
CDP = int(os.environ.get('SITE_CDP_PORT', '9222'))
WORLD = open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'sl-world.js'), encoding='utf-8').read() \
    if os.path.exists(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'sl-world.js')) else None


# How the words in some elements can be read. See Tab.seen().
SEEN = r"""((selector) => {
  const vw = innerWidth, out = [], cut = [], faint = [];
  let words = 0;
  const parse = (c) => { const m = c.match(/[\d.]+/g).map(Number); return m.length < 4 ? [...m, 1] : m; };
  const over = ([r, g, b, a], under) => [r, g, b].map((v, i) => v * a + under[i] * (1 - a));
  const lum = (c) => c.map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }).reduce((sum, v, i) => sum + v * [0.2126, 0.7152, 0.0722][i], 0);
  const behind = (e) => { const all = []; for (let p = e; p; p = p.parentElement) all.push(parse(getComputedStyle(p).backgroundColor)); return all.reverse().reduce((c, layer) => over(layer, c), [255, 255, 255]); };
  for (const root of document.querySelectorAll(selector)) {
    const walk = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    while (walk.nextNode()) {
      const n = walk.currentNode, e = n.parentElement, said = n.data.trim().slice(0, 40);
      if (!said || !e.checkVisibility() || e.closest('svg, option, .sl-sr')) continue;
      words++;
      const r = document.createRange();
      r.selectNodeContents(n);
      const pieces = [...r.getClientRects()].filter((b) => b.width > 0);
      if (pieces.some((b) => b.left < -0.5 || b.right > vw + 0.5)) out.push(said);
      for (let p = e; p && root.contains(p); p = p.parentElement) {
        const o = getComputedStyle(p), b = p.getBoundingClientRect();
        if (o.overflowX !== 'visible' && pieces.some((x) => x.right > b.right + 1 || x.left < b.left - 1)) cut.push(said);
      }
      const back = behind(e), [x, y] = [lum(over(parse(getComputedStyle(e).color), back)), lum(back)].sort((v, w) => w - v), ratio = (x + 0.05) / (y + 0.05);
      if (ratio < 4.5) faint.push(`${said} ${ratio.toFixed(2)}`);
    }
  }
  return { words, out, cut, faint, scroll: document.scrollingElement.scrollWidth - vw };
})(%s)"""


class Tab:
    """One page. Use it as `async with Tab(...) as t`."""

    def __init__(self, page=None, width=1280, height=900, theme='light', setup=None, before='', still=True,
                 storage=None, zone=None, scale=1, world=True, clock_runs=False):
        self.args = (page, width, height)
        self.theme, self.setup, self.before, self.still = theme, setup or {}, before, still
        self.storage, self.zone, self.scale, self.world, self.clock_runs = storage or {}, zone, scale, world, clock_runs
        self.n, self.events = 0, []

    async def _raw(self, method, params=None, session=None):
        self.n += 1
        mid = self.n
        msg = {'id': mid, 'method': method, 'params': params or {}}
        if session:
            msg['sessionId'] = session
        await self.ws.send(json.dumps(msg))
        while True:
            m = json.loads(await self.ws.recv())
            if m.get('id') == mid:
                if 'error' in m:
                    raise RuntimeError(method + ': ' + json.dumps(m['error']))
                return m['result']
            if 'method' in m:
                self.events.append(m)

    async def call(self, method, params=None):
        return await self._raw(method, params, self.sid)

    async def __aenter__(self):
        # On a machine with much to do Chrome may not answer the first time.
        for left in (2, 1, 0):
            try:
                version = json.load(urllib.request.urlopen('http://127.0.0.1:%d/json/version' % CDP, timeout=10))
                break
            except OSError:
                if not left:
                    raise
        self.ws = await websockets.connect(version['webSocketDebuggerUrl'], max_size=200 * 1024 * 1024, open_timeout=30)
        self.context = (await self._raw('Target.createBrowserContext', {'disposeOnDetach': True}))['browserContextId']
        self.tid = (await self._raw('Target.createTarget', {'url': 'about:blank', 'browserContextId': self.context}))['targetId']
        self.sid = (await self._raw('Target.attachToTarget', {'targetId': self.tid, 'flatten': True}))['sessionId']
        for method in ('Page.enable', 'Runtime.enable', 'Network.enable', 'Log.enable'):
            await self.call(method)
        await self.call('Network.setCacheDisabled', {'cacheDisabled': True})
        await self.media()
        if self.zone:
            await self.call('Emulation.setTimezoneOverride', {'timezoneId': self.zone})
        page, width, height = self.args
        await self.size(width, height)
        # What is there before the page's own scripts: the theme, the world, and
        # whatever the test puts in.
        store = dict({'kvot-theme': self.theme}, **self.storage)
        first = 'try { const s = %s; for (const k in s) if (localStorage.getItem(k) === null) localStorage.setItem(k, s[k]); } catch (e) {}\n' % json.dumps(store)
        if self.world:
            first += 'window.__slSetup = %s;\n%s\n' % (json.dumps(self.setup), WORLD)
            if self.clock_runs:
                first += 'window.__sl.run();\n'
        await self.call('Page.addScriptToEvaluateOnNewDocument', {'source': first + self.before})
        if page:
            await self.go(page)
        return self

    async def __aexit__(self, *exc):
        try:
            await self._raw('Target.closeTarget', {'targetId': self.tid})
            await self._raw('Target.disposeBrowserContext', {'browserContextId': self.context})
        except Exception:
            pass
        await self.ws.close()

    async def media(self, still=None, theme=None):
        if still is not None:
            self.still = still
        if theme is not None:
            self.theme = theme
        await self.call('Emulation.setEmulatedMedia', {'features': [
            {'name': 'prefers-color-scheme', 'value': self.theme},
            {'name': 'prefers-reduced-motion', 'value': 'reduce' if self.still else 'no-preference'}]})

    async def size(self, width, height):
        await self.call('Emulation.setDeviceMetricsOverride',
                        {'width': width, 'height': height, 'deviceScaleFactor': self.scale, 'mobile': width < 600})

    async def go(self, page):
        url = page if '://' in page else 'http://127.0.0.1:%d/%s' % (HTTP, page)
        await self.call('Page.navigate', {'url': url})
        await self.until("document.readyState === 'complete'", 30, 'the page to load')

    async def js(self, expression):
        r = await self.call('Runtime.evaluate', {'expression': expression, 'awaitPromise': True, 'returnByValue': True,
                                                 'userGesture': True})
        if r.get('exceptionDetails'):
            raise RuntimeError(json.dumps(r['exceptionDetails'])[:900])
        return r['result'].get('value')

    async def until(self, expression, seconds=15, what=''):
        """Waits for the expression to be true, and says what never came if it does not."""
        start = time.time()
        while True:
            # An element comes back as an empty object, which Python takes for false.
            value = await self.js('(() => { try { const v = (%s); return v instanceof Node ? true : v; } catch (e) { return false; } })()' % expression)
            if value:
                return value
            if time.time() - start > seconds:
                raise RuntimeError('waited %d s for %s; the page said: %s' % (seconds, what or expression, self.errors()[:3] or 'nothing'))
            await asyncio.sleep(0.03)

    async def live(self, seconds):
        """So many seconds of the page's life, in as long as the work in them takes; after that its time stands still.

        The browser's own virtual time: timers come as they would, one after
        another without the waits between them, so a minute of a board is a few
        hundredths of a second. Date follows only a world whose clock runs
        (clock_runs, or __sl.run()). Load the page first: this is not for
        waiting on the network.
        """
        mark, over = len(self.events), 'Emulation.virtualTimeBudgetExpired'
        await self.call('Emulation.setVirtualTimePolicy', {'policy': 'advance', 'budget': seconds * 1000})
        while not any(e['method'] == over for e in self.events[mark:]):
            m = json.loads(await asyncio.wait_for(self.ws.recv(), 60))
            if 'method' in m:
                self.events.append(m)

    async def seen(self, selector):
        """How the words in some elements can be read.

        { words: how many pieces of text, out: those outside the window, cut:
        those cut off, faint: those under 4.5:1 against what is behind them,
        scroll: how far the page can be moved sideways }
        """
        return await self.js(SEEN % json.dumps(selector))

    async def press(self, x, y, touch=False):
        if touch:
            await self.call('Input.dispatchTouchEvent', {'type': 'touchStart', 'touchPoints': [{'x': x, 'y': y}]})
            await self.call('Input.dispatchTouchEvent', {'type': 'touchEnd', 'touchPoints': []})
            return
        for kind in ('mouseMoved', 'mousePressed', 'mouseReleased'):
            await self.call('Input.dispatchMouseEvent', {'type': kind, 'x': x, 'y': y, 'button': 'left', 'clickCount': 1})

    async def key(self, key, code=None, vk=0, modifiers=0):
        base = {'key': key, 'code': code or key, 'windowsVirtualKeyCode': vk, 'modifiers': modifiers}
        if len(key) == 1:
            base['text'] = key
        if key == 'Enter':
            base['text'] = '\r'
        await self.call('Input.dispatchKeyEvent', dict(base, type='keyDown'))
        await self.call('Input.dispatchKeyEvent', {k: v for k, v in dict(base, type='keyUp').items() if k != 'text'})

    async def shot(self, path):
        r = await self.call('Page.captureScreenshot', {'format': 'png'})
        open(path, 'wb').write(base64.b64decode(r['data']))

    def errors(self):
        """What went wrong in the page itself: exceptions, and errors and warnings on the console."""
        out = []
        for e in self.events:
            p = e.get('params', {})
            if e['method'] == 'Runtime.exceptionThrown':
                d = p['exceptionDetails']
                out.append((d.get('exception', {}).get('description') or d.get('text', ''))[:300])
            elif e['method'] == 'Runtime.consoleAPICalled' and p['type'] in ('error', 'warning'):
                out.append(p['type'] + ': ' + ' '.join(str(a.get('value', a.get('description', ''))) for a in p['args'])[:300])
            elif e['method'] == 'Log.entryAdded' and p['entry']['level'] == 'error':
                out.append('log: ' + p['entry']['text'][:200] + ' ' + p['entry'].get('url', '')[:160])
        return out


class Checks:
    """The results of a test, printed as they come."""

    def __init__(self):
        self.done = []

    def __call__(self, what, right, detail=''):
        self.done.append((what, bool(right)))
        print('%-5s %s%s' % ('ok' if right else 'FAIL', what, '' if right or detail == '' else ': ' + str(detail)[:500]), flush=True)
        return bool(right)

    def end(self):
        bad = [w for w, r in self.done if not r]
        print('\n%d/%d checks pass' % (len(self.done) - len(bad), len(self.done)))
        for w in bad:
            print('  FAILED: ' + w)
        sys.exit(1 if bad else 0)


async def together(check, *parts):
    """Runs parts of a test side by side; one that stops for an error is a failed check, not the end of the others."""
    async def guarded(part):
        try:
            await part
        except Exception as e:
            check('%s ran to its end' % part.__qualname__, False, repr(e))
    await asyncio.gather(*(guarded(p) for p in parts))
