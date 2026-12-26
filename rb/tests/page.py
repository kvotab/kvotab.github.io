"""A page of the Data Browser in headless Chrome, as its reader meets it.

driver.py hears the browser only while it waits for an answer, and its tests
call the page's functions. A test that uses this one presses, types and drops
files, answers the page's requests in the servers' place, and waits for what
it goes on from instead of for a time:

    async def main():
        async with Browser() as browser:
            page = await browser.page('/rb.html')
            await page.click('#rbOpen')
            await page.until("document.querySelector('#rbOpenMenu').matches(':popover-open')", 'the menu open')
            check('its first item has the keyboard', await page.ev('…'))
        return report()

The ports are those of driver.py (see README.md), or RB_TEST_HTTP and
RB_TEST_CDP. What a page writes to the console as an error is in page.logs.

RB_TEST_FAULT is the path of a JSON file, [script, words, others]: every page
gets that script (rb-scales.js, say), or stylesheet, with the words replaced by
the others. A test that is worth its time fails then; the files are not touched.
RB_TEST_WAIT is for how many seconds a test waits for what does not come: 30,
which a loaded computer may need; fewer show sooner what is wrong.
"""
import asyncio
import base64
import json
import os
import urllib.request

import websockets

HTTP = 'http://127.0.0.1:' + os.environ.get('RB_TEST_HTTP', '8765')
CDP = 'http://127.0.0.1:' + os.environ.get('RB_TEST_CDP', '9222')
HERE = os.path.dirname(os.path.abspath(__file__))
FAULT = json.load(open(os.environ['RB_TEST_FAULT'], encoding='utf-8')) if os.environ.get('RB_TEST_FAULT') else None
WAIT = float(os.environ.get('RB_TEST_WAIT', '30'))

ALT, CTRL, META, SHIFT = 1, 2, 4, 8
KEYS = {'Escape': (27, ''), 'Enter': (13, '\r'), 'Tab': (9, ''), 'ArrowUp': (38, ''), 'ArrowDown': (40, ''), 'ArrowLeft': (37, ''),
        'ArrowRight': (39, ''), 'Home': (36, ''), 'End': (35, ''), 'F10': (121, ''), 'Delete': (46, ''), 'Backspace': (8, ''),
        'PageDown': (34, ''), 'PageUp': (33, ''), 'F6': (117, '')}

_done = {'checks': 0, 'failed': []}


def check(label, got, want=True):
    """One thing that should be so; what is not is printed as it is."""
    _done['checks'] += 1
    ok = got == want
    print(f'{"ok  " if ok else "FAIL"}  {label}' + ('' if ok else f': {got!r} (expected {want!r})'), flush=True)
    if not ok:
        _done['failed'].append(label)
    return ok


def report():
    """The last line of a test, and its exit code."""
    failed = _done['failed']
    print(f'\n{_done["checks"] - len(failed)} of {_done["checks"]} checks passed')
    for label in failed:
        print(f'   failed: {label}')
    return 1 if failed else 0


def fixture(name):
    """The path of a file of fixtures/."""
    return os.path.join(HERE, 'fixtures', name)


def get_json(address):
    """The debugging port's answer, asked again where it is slow to come (driver.py has why)."""
    for attempt in range(8):
        try:
            with urllib.request.urlopen(address, timeout=4) as answer:
                return json.load(answer)
        except OSError:
            if attempt == 7:
                raise
    return None


def faulty(fault, hold):
    """A handler for Page.hold that gives a script with a fault planted in it, and leaves the rest to `hold`."""
    script, words, others = fault

    def handler(url, kind):
        if url.split('?')[0].endswith('/' + script):
            with urllib.request.urlopen(url, timeout=20) as answer:
                text = answer.read().decode('utf-8')
            if text.count(words) != 1:
                print(f'FAULT: {text.count(words)} places in {script} have the words', flush=True)
                os._exit(3)
            return 200, ('text/css' if script.endswith('.css') else 'text/javascript') + '; charset=utf-8', text.replace(words, others).encode('utf-8')
        return hold(url, kind) if hold else None
    return handler


class Connection:
    """A connection to the browser or to one of its pages, read all the time."""

    def __init__(self, ws):
        self.ws = ws
        self.number = 0
        self.waiting = {}
        self.heard = {}
        self.reader = asyncio.ensure_future(self._read())

    async def _read(self):
        try:
            async for raw in self.ws:
                said = json.loads(raw)
                if 'id' in said:
                    answer = self.waiting.pop(said['id'], None)
                    if answer and not answer.done():
                        answer.set_result(said)
                    continue
                for handler in self.heard.get(said.get('method'), []):
                    got = handler(said.get('params', {}))
                    if asyncio.iscoroutine(got):
                        asyncio.ensure_future(got)
        except websockets.ConnectionClosed:
            pass

    def on(self, method, handler):
        self.heard.setdefault(method, []).append(handler)

    async def send(self, method, timeout=90, **params):
        self.number += 1
        answer = asyncio.get_running_loop().create_future()
        self.waiting[self.number] = answer
        await self.ws.send(json.dumps({'id': self.number, 'method': method, 'params': params}))
        try:
            said = await asyncio.wait_for(answer, timeout)
        except asyncio.TimeoutError:
            raise TimeoutError(f'no answer to {method} in {timeout} s') from None
        if 'error' in said:
            raise RuntimeError(f'{method}: {said["error"].get("message")}')
        return said['result']


class Browser:
    """The browser on the debugging port. Its pages are closed as the test ends, and with them what they kept: each
    test has a storage of its own, so that several can go at the same time.

    proxy  'host:port' of a proxy of the test's own that everything goes by, 127.0.0.1 too, and what a service worker
           asks for, which Page.hold does not see (test-offline.py; a planted fault is the proxy's to plant then)
    """

    def __init__(self, proxy=''):
        self.pages = []
        self.link = None
        self.own = {}
        self.proxy = proxy

    async def __aenter__(self):
        address = get_json(CDP + '/json/version')['webSocketDebuggerUrl']
        self.link = Connection(await websockets.connect(address, max_size=1 << 28))
        try:
            by = {'proxyServer': self.proxy, 'proxyBypassList': '<-loopback>'} if self.proxy else {}
            self.own = {'browserContextId': (await self.link.send('Target.createBrowserContext', **by))['browserContextId']}
        except (RuntimeError, KeyError):
            pass   # (webkit.py has no such thing)
        return self

    async def __aexit__(self, *_):
        for page in list(self.pages):
            try:
                await page.close()
            except (OSError, RuntimeError, TimeoutError, websockets.ConnectionClosed):
                pass
        if self.own:
            await self.link.send('Target.disposeBrowserContext', **self.own)
        self.link.reader.cancel()
        await self.link.ws.close()

    async def page(self, address='/rb.html', size=(1400, 1000), mobile=False, theme='light', before='', hold=None, wait=True, keep=False):
        """A page of its own.

        before  a script that runs before the page's own
        hold    what is done with requests, before the page asks for any: see Page.hold
        wait    whether to wait until the page is loaded and ready
        keep    whether what other tests left in the browser's storage stays (a reader's next visit)
        """
        made = await self.link.send('Target.createTarget', url='about:blank', **self.own)
        tid = made['targetId']
        ws = [x['webSocketDebuggerUrl'] for x in get_json(CDP + '/json/list') if x['id'] == tid][0]
        page = Page(self, tid, Connection(await websockets.connect(ws, max_size=1 << 28)))
        self.pages.append(page)
        await page.set_up(size, mobile, theme, before, keep)
        if FAULT and not self.proxy:
            await page.hold(faulty(FAULT, hold), ('*',) if hold else (f'*/{FAULT[0]}*',))
        elif hold:
            await page.hold(hold)
        await page.go(address, wait)
        return page


class Page:
    """One page, with a reader's hands."""

    def __init__(self, browser, tid, link):
        self.browser, self.tid, self.link = browser, tid, link
        self.logs = []
        self.send = link.send
        self.on = link.on
        link.on('Runtime.consoleAPICalled', self._said)
        link.on('Runtime.exceptionThrown', self._threw)

    def _said(self, p):
        if p['type'] in ('error', 'warning'):
            self.logs.append(f"{p['type']}: " + ' '.join(str(a.get('value', a.get('description', '?')))[:300] for a in p['args']))

    def _threw(self, p):
        d = p['exceptionDetails']
        self.logs.append('exception: ' + (d.get('exception', {}).get('description') or d.get('text', ''))[:400])

    async def set_up(self, size, mobile, theme, before, keep):
        for domain in ('Page', 'Runtime', 'Network'):
            await self.send(f'{domain}.enable')
        await self.send('Network.setCacheDisabled', cacheDisabled=True)
        await self.resize(*size, mobile=mobile)
        if mobile:
            await self.send('Emulation.setTouchEmulationEnabled', enabled=True, maxTouchPoints=5)
        await self.send('Emulation.setEmulatedMedia', features=[{'name': 'prefers-color-scheme', 'value': theme}])
        first = '' if keep else ("try { if (!sessionStorage.getItem('testBegun')) { sessionStorage.setItem('testBegun', '1'); "
                                 "for (const k of Object.keys(localStorage)) if (/^(rb|kvot)[.-]/.test(k)) localStorage.removeItem(k); "
                                 "indexedDB.deleteDatabase('rb-recent'); indexedDB.deleteDatabase('rb-session'); } } catch (e) { /* no storage */ }")
        await self.send('Page.addScriptToEvaluateOnNewDocument', source=first + before)

    async def resize(self, w, h, mobile=False, scale=1):
        await self.send('Emulation.setDeviceMetricsOverride', width=w, height=h, deviceScaleFactor=scale, mobile=mobile)

    async def go(self, address, wait=True):
        await self.send('Page.navigate', url=address if '://' in address else HTTP + address)
        if wait:
            await self.ready()

    async def ready(self):
        await self.until("document.readyState === 'complete' && location.href !== 'about:blank' && !window.__before && typeof openFiles === 'function'",
                         'the page loaded', 90)

    async def again(self):
        """Loaded once more, as by its reader."""
        await self.ev('window.__before = true')
        await self.send('Page.reload')
        await self.ready()

    async def ev(self, expr, gesture=True, timeout=90):
        r = await self.send('Runtime.evaluate', timeout=timeout, expression=expr, returnByValue=True, awaitPromise=True, userGesture=gesture)
        if 'exceptionDetails' in r:
            e = r['exceptionDetails']
            # (raised, not given back: a step whose answer is not looked at would fail unseen)
            raise RuntimeError(f"{str(e.get('exception', {}).get('description', e.get('text')))[:600]}\n    in the page, at {expr[:200]}")
        return r['result'].get('value')

    async def until(self, expr, what, seconds=WAIT):
        """Until `expr` is true in the page; the test ends where it never is."""
        got = None
        for _ in range(int(seconds * 20)):
            try:
                got = await self.ev(f'!!({expr})', timeout=30)
            except RuntimeError as e:   # (the page is on its way to another)
                got = str(e)
            if got is True:
                return
            await asyncio.sleep(0.05)
        raise TimeoutError(f'not in {seconds} s: {what} (last: {got})')

    # ── requests ─────────────────────────────────────────────────────────

    async def hold(self, handler, patterns=('*',)):
        """Requests go by `handler(url, kind)` first: None lets one through, 'fail' fails it,
        an Event holds it until it is set, a tuple (status, type, bytes) is its answer, and
        (Event, answer) its answer once that is set.
        The kind is Chrome's: 'Script' for a tag's, 'Fetch' for one a script or a worker makes."""
        async def paused(p):
            how = handler(p['request']['url'], p.get('resourceType'))
            who = {'requestId': p['requestId']}
            try:
                if isinstance(how, asyncio.Event):
                    how = (how, None)
                if isinstance(how, tuple) and isinstance(how[0], asyncio.Event):
                    await how[0].wait()
                    how = how[1]
                if how is None:
                    await self.send('Fetch.continueRequest', **who)
                elif how == 'fail':
                    await self.send('Fetch.failRequest', **who, errorReason='ConnectionRefused')
                else:
                    status, kind, body = how
                    await self.send('Fetch.fulfillRequest', **who, responseCode=status, body=base64.b64encode(body).decode(),
                                    responseHeaders=[{'name': 'Content-Type', 'value': kind}, {'name': 'Access-Control-Allow-Origin', 'value': '*'}])
            except (RuntimeError, websockets.ConnectionClosed):
                pass   # (its page has gone on, or the test has ended)
        self.on('Fetch.requestPaused', paused)
        await self.send('Fetch.enable', patterns=[{'urlPattern': p, 'requestStage': 'Request'} for p in patterns])

    # ── hands ────────────────────────────────────────────────────────────

    async def at(self, where):
        """The middle of an element that is in view and not under another, as a press finds it."""
        if not isinstance(where, str):
            return where
        find = where if where.startswith(('(', 'document', '[...')) else f'document.querySelector({json.dumps(where)})'
        got = await self.ev(f"""(async () => {{
          const e = {find};
          if (!e) return 'nothing there';
          e.scrollIntoView({{ block: 'nearest', inline: 'nearest' }});
          let was = '';
          for (let i = 0; i < 40; i++) {{
            const r = e.getBoundingClientRect();
            const now = [r.left, r.top, r.width, r.height].join();
            if (now === was && r.width > 0 && r.height > 0) {{
              const x = r.left + r.width / 2, y = r.top + r.height / 2;
              const top = document.elementFromPoint(x, y);
              if (top && (top === e || e.contains(top) || top.contains(e))) return [x, y];
              was = `under ${{top && (top.id || top.className || top.tagName)}}`;
            }} else was = now;
            await new Promise(r => setTimeout(r, 50));
          }}
          return `not to be pressed: ${{was}}`;
        }})()""")
        if not isinstance(got, list):
            raise RuntimeError(f'{where}: {got}')
        return got

    async def move(self, where):
        x, y = await self.at(where)
        await self.send('Input.dispatchMouseEvent', type='mouseMoved', x=x, y=y)
        return x, y

    async def click(self, where, button='left', modifiers=0, count=1):
        x, y = await self.at(where)
        await self.send('Input.dispatchMouseEvent', type='mouseMoved', x=x, y=y, modifiers=modifiers)
        for n in range(1, count + 1):
            for kind in ('mousePressed', 'mouseReleased'):
                await self.send('Input.dispatchMouseEvent', type=kind, x=x, y=y, button=button, clickCount=n, modifiers=modifiers)

    async def drag(self, start, end, steps=8):
        x0, y0 = await self.at(start)
        x1, y1 = await self.at(end)
        await self.send('Input.dispatchMouseEvent', type='mouseMoved', x=x0, y=y0)
        await self.send('Input.dispatchMouseEvent', type='mousePressed', x=x0, y=y0, button='left', clickCount=1)
        for i in range(1, steps + 1):
            await self.send('Input.dispatchMouseEvent', type='mouseMoved', x=x0 + (x1 - x0) * i / steps, y=y0 + (y1 - y0) * i / steps, button='left', buttons=1)
        await self.send('Input.dispatchMouseEvent', type='mouseReleased', x=x1, y=y1, button='left', clickCount=1)

    async def tap(self, where):
        x, y = await self.at(where)
        await self.send('Input.dispatchTouchEvent', type='touchStart', touchPoints=[{'x': x, 'y': y}])
        await self.send('Input.dispatchTouchEvent', type='touchEnd', touchPoints=[])

    async def key(self, name, modifiers=0):
        if name in KEYS:
            code, text = KEYS[name]
            what = {'key': name, 'code': name, 'windowsVirtualKeyCode': code, 'nativeVirtualKeyCode': code, 'modifiers': modifiers}
        else:
            text = name if not modifiers & (CTRL | META | ALT) else ''
            what = {'key': name, 'code': f'Key{name.upper()}' if name.isalpha() else '', 'windowsVirtualKeyCode': ord(name.upper()) if name.isalnum() else 0, 'modifiers': modifiers}   # (46, a full stop's own, is Delete's)
        await self.send('Input.dispatchKeyEvent', type='keyDown' if text else 'rawKeyDown', text=text, **what)
        await self.send('Input.dispatchKeyEvent', type='keyUp', **what)

    async def type(self, text):
        for c in text:
            await self.key(c)

    async def drop(self, paths, where=(700, 500)):
        """Files of this computer dropped on the page."""
        x, y = await self.at(where)
        what = {'items': [], 'files': list(paths), 'dragOperationsMask': 1}
        for kind in ('dragEnter', 'dragOver', 'drop'):
            await self.send('Input.dispatchDragEvent', type=kind, x=x, y=y, data=what)

    async def shot(self, path):
        r = await self.send('Page.captureScreenshot', format='png')
        with open(path, 'wb') as f:
            f.write(base64.b64decode(r['data']))

    async def close(self):
        if self in self.browser.pages:
            self.browser.pages.remove(self)
        await self.browser.link.send('Target.closeTarget', targetId=self.tid)
        self.link.reader.cancel()
        await self.link.ws.close()
