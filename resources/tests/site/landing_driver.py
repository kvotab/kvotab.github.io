"""What the two tests of the landing page and test-chrome-page-rule.py share:
headless Chrome with a tab in a browser context of its own for each part, so that
nothing is kept from one to another and the parts can run side by side, and the
count of the checks."""
import asyncio, json, os, sys, time, traceback, urllib.request

import websockets

HTTP = int(os.environ.get('SITE_HTTP_PORT', '8765'))
CDP = int(os.environ.get('SITE_CDP_PORT', '9222'))
SITE = f'http://127.0.0.1:{HTTP}'

# The character a Mac gives a key: without one, a key the page leaves alone
# opens Chrome's own menu entry for it.
KEYS = {'Escape': (27, '\x1b'), 'Tab': (9, '\t'), 'Enter': (13, '\r'), ' ': (32, ' '), 'PageDown': (34, None), 'End': (35, None),
        'Home': (36, None), 'ArrowLeft': (37, None), 'ArrowUp': (38, None), 'ArrowRight': (39, None), 'ArrowDown': (40, None), '/': (191, '/')}

failures = []
checks = 0


class Part:
    """One part of the test: its lines are kept, and printed together."""

    def __init__(self, name):
        self.name, self.lines = name, []

    def check(self, label, got, want=True):
        global checks
        checks += 1
        ok = got == want
        self.lines.append(f'{"ok  " if ok else "FAIL"}  {self.name}: {label}' + ('' if ok else f': {got!r} (expected {want!r})'))
        if not ok:
            failures.append(f'{self.name}: {label}')
        return ok


class Chrome:
    """The browser: one connection, every tab a session of it."""

    async def start(self):
        ver = json.load(urllib.request.urlopen(f'http://127.0.0.1:{CDP}/json/version', timeout=30))
        self.ws = await websockets.connect(ver['webSocketDebuggerUrl'], max_size=64 * 1024 * 1024)
        self.n, self.waiting, self.tabs, self.contexts = 0, {}, {}, set()
        self.reader = asyncio.create_task(self.read())
        return self

    async def read(self):
        async for raw in self.ws:
            r = json.loads(raw)
            if 'id' in r:
                f = self.waiting.pop(r['id'], None)
                if f and not f.done():
                    f.set_result(r)
            elif r.get('sessionId') in self.tabs:
                self.tabs[r['sessionId']].heard(r['method'], r['params'])

    async def call(self, method, params=None, session=None):
        self.n += 1
        f = self.waiting[self.n] = asyncio.get_running_loop().create_future()
        await self.ws.send(json.dumps({'id': self.n, 'method': method, 'params': params or {}, **({'sessionId': session} if session else {})}))
        r = await asyncio.wait_for(f, 60)
        if 'error' in r:
            raise RuntimeError(f'{method}: {r["error"]["message"]}')
        return r['result']

    async def stop(self):
        for context in list(self.contexts):          # of a part that ended before its end
            await self.call('Target.disposeBrowserContext', {'browserContextId': context})
        self.reader.cancel()
        await self.ws.close()


class Tab:
    """A tab in a browser context of its own."""

    def __init__(self, chrome):
        self.chrome, self.faults, self.asked = chrome, [], []

    async def open(self, width=1440, height=900, phone=False, theme='light', before='', outside=False):
        self.context = (await self.chrome.call('Target.createBrowserContext'))['browserContextId']
        self.chrome.contexts.add(self.context)
        self.target = (await self.chrome.call('Target.createTarget', {'url': 'about:blank', 'browserContextId': self.context,
                                                                       'width': width, 'height': height}))['targetId']
        self.session = (await self.chrome.call('Target.attachToTarget', {'targetId': self.target, 'flatten': True}))['sessionId']
        self.chrome.tabs[self.session] = self
        for domain in ('Page', 'Runtime', 'Network', 'Log'):
            await self.call(f'{domain}.enable')
        await self.call('Network.setCacheDisabled', {'cacheDisabled': True})
        # The visits are not counted; and `outside` says whether anything else is asked of the network, as the
        # map's tiles and the libraries that some projects have from a CDN.
        await self.call('Network.setBlockedURLs', {'urls': ['*goatcounter*', '*cloudflareinsights*'] + ([] if outside else ['*jawg.io*', '*openstreetmap*', '*cloudflare*', '*googleapis*', '*jsdelivr*', '*plot.ly*'])})
        await self.call('Emulation.setFocusEmulationEnabled', {'enabled': True})
        await self.screen(width, height, phone, theme)
        if before:
            await self.call('Page.addScriptToEvaluateOnNewDocument', {'source': before})
        return self

    def heard(self, method, p):
        if method == 'Runtime.exceptionThrown':
            d = p['exceptionDetails']
            self.faults.append((d.get('exception', {}).get('description') or d.get('text', ''))[:300])
        elif method == 'Runtime.consoleAPICalled' and p['type'] in ('error', 'warning'):
            self.faults.append(' '.join(str(a.get('value', a.get('description', '')))[:200] for a in p['args']))
        elif method == 'Network.requestWillBeSent':
            self.asked.append(p['request']['url'])
        elif method == 'Network.responseReceived' and p['response']['status'] >= 400 and p['type'] != 'Document' and not p['response']['url'].endswith('/favicon.ico'):
            self.faults.append(f'{p["response"]["status"]} {p["response"]["url"]}')

    async def call(self, method, params=None):
        return await self.chrome.call(method, params, self.session)

    async def ev(self, expression):
        r = await self.call('Runtime.evaluate', {'expression': expression, 'returnByValue': True, 'awaitPromise': True})
        if 'exceptionDetails' in r:
            d = r['exceptionDetails']
            return 'RAISED ' + (d.get('exception', {}).get('description') or d.get('text', ''))[:300]
        return r['result'].get('value')

    async def js(self, body):
        """What a function body returns, by way of JSON."""
        value = await self.ev(f'JSON.stringify((() => {{ {body} }})())')
        return json.loads(value) if isinstance(value, str) and not value.startswith('RAISED') else value

    async def until(self, expression, seconds=45):
        """Waits until the expression holds; its value, or None if it never does."""
        end, tries = time.monotonic() + seconds, 0
        while True:
            try:
                value = await self.ev(expression)
            except RuntimeError:              # between two pages
                value = None
            if value and not (isinstance(value, str) and value.startswith('RAISED')):
                return value
            tries += 1
            if time.monotonic() > end and tries > 20:
                return None
            await asyncio.sleep(0.03)

    async def screen(self, width, height, phone=False, theme='light'):
        await self.call('Emulation.setDeviceMetricsOverride', {'width': width, 'height': height, 'deviceScaleFactor': 1, 'mobile': phone})
        await self.call('Emulation.setTouchEmulationEnabled', {'enabled': phone, 'maxTouchPoints': 5 if phone else 1})
        await self.call('Emulation.setEmulatedMedia', {'features': [{'name': 'prefers-color-scheme', 'value': theme}]})
        await self.settled()

    async def settled(self):
        """Two frames drawn: what a scroll or a new size sets off has been done."""
        await self.ev('new Promise(r => requestAnimationFrame(() => requestAnimationFrame(() => r(1))))')

    async def load(self, page='index.html'):
        self.faults.clear()
        self.asked.clear()
        await self.call('Page.navigate', {'url': f'{SITE}/{page}'})
        await self.until("location.href !== 'about:blank' && document.readyState === 'complete' && !!document.querySelector('.project-card')")
        await self.ev('document.fonts.ready.then(() => 1)')
        await self.settled()

    async def key(self, key, shift=False):
        code, text = KEYS[key] if key in KEYS else (ord(key.upper()), key)
        base = {'key': key, 'code': {'/': 'Slash', ' ': 'Space'}.get(key, key if len(key) > 1 else f'Key{key.upper()}'),
                'windowsVirtualKeyCode': code, 'modifiers': 8 if shift else 0}
        await self.call('Input.dispatchKeyEvent', {'type': 'keyDown' if text else 'rawKeyDown', **base, **({'text': text} if text else {})})
        await self.call('Input.dispatchKeyEvent', {'type': 'keyUp', **base})

    async def type(self, text):
        await self.call('Input.insertText', {'text': text})

    async def search(self, text):
        """The field emptied and this put into it, as if typed."""
        await self.ev("(() => { const f = document.querySelector('.finder-field'); f.focus({ preventScroll: true }); f.select(); })()")
        if text:
            await self.type(text)
        else:
            await self.key('Escape')

    async def middle(self, selector):
        return await self.js(f'''const el = document.querySelector({json.dumps(selector)});
            const r = el.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2];''')

    async def press(self, selector, button='left'):
        x, y = await self.middle(selector)
        await self.call('Input.dispatchMouseEvent', {'type': 'mouseMoved', 'x': x, 'y': y})
        for kind in ('mousePressed', 'mouseReleased'):
            await self.call('Input.dispatchMouseEvent', {'type': kind, 'x': x, 'y': y, 'button': button, 'clickCount': 1})

    async def opened(self, seconds=20):
        """The tab that this one has opened, or None."""
        end = time.monotonic() + seconds
        while time.monotonic() < end:
            for x in (await self.chrome.call('Target.getTargets'))['targetInfos']:
                if x.get('browserContextId') == self.context and x['type'] == 'page' and x['targetId'] != self.target:
                    tab = Tab(self.chrome)
                    tab.context, tab.target = self.context, x['targetId']
                    tab.session = (await self.chrome.call('Target.attachToTarget', {'targetId': tab.target, 'flatten': True}))['sessionId']
                    self.chrome.tabs[tab.session] = tab
                    for domain in ('Page', 'Runtime'):
                        await tab.call(f'{domain}.enable')
                    return tab
            await asyncio.sleep(0.05)
        return None

    async def close(self):
        """The context, with every tab in it."""
        self.chrome.tabs.pop(self.session, None)
        self.chrome.contexts.discard(self.context)
        await self.chrome.call('Target.disposeBrowserContext', {'browserContextId': self.context})


async def run(parts, chosen, together=9):
    """Runs the parts side by side, `together` at a time, those named in `chosen` or all."""
    wanted = [p for p in parts if not chosen or p.__name__ in chosen]
    if not wanted:
        sys.exit('no such part; there are ' + ', '.join(p.__name__ for p in parts))
    chrome = await Chrome().start()
    room = asyncio.Semaphore(together)

    async def one(part):
        async with room:
            t = Part(part.__name__)
            began = time.monotonic()
            try:
                await part(t, chrome)
            except Exception:
                t.check('the part ran to its end', traceback.format_exc()[-700:], '')
            print('\n'.join(t.lines) + f'\n      {t.name}: {time.monotonic() - began:.0f} s', flush=True)

    await asyncio.gather(*(one(p) for p in wanted))
    await chrome.stop()
    print(f'\n{checks - len(failures)} of {checks} checks passed')
    if failures:
        print('failed:', *failures, sep='\n  ')
    sys.exit(1 if failures else 0)
