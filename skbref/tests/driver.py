"""A tab on skbref.html for its browser tests: a real mouse and real keys,
files given to it, and what it saves and copies.

Every tab is opened in a browser context of its own, so nothing an earlier
visit kept is there and two tabs at work at once do not see each other. What
the page saves is really downloaded, into a folder that goes with the tab;
the clipboard is a stand-in, for the real one belongs to whoever is at the
computer. Requests to Zotero's servers are blocked, or answered here
(Page.answer).

Nothing is given a length of time to happen in: the page is asked until the
thing is so, at once where it is and for LIMIT seconds at the most.

SKBREF_PORT and SKBREF_CDP name the server's and the browser's ports.
SKBREF_WAIT is LIMIT. To try the waits, SKBREF_SLOW slows the page's own
thread so many times, and SKBREF_LAG adds so many milliseconds to every
request.
"""
import asyncio
import base64
import contextlib
import json
import os
import shutil
import tempfile
import time
import urllib.request

import websockets

PORT = int(os.environ.get('SKBREF_PORT', '8765'))
CDP = int(os.environ.get('SKBREF_CDP', '9222'))
URL = f'http://127.0.0.1:{PORT}/skbref.html'
HERE = os.path.dirname(os.path.abspath(__file__))
# Normalised: a file given to a file field by a path with ".." in it cannot
# be read ("NotReadableError").
ROOT = os.path.normpath(os.path.join(HERE, '..', '..'))
LIMIT = float(os.environ.get('SKBREF_WAIT', '60'))
SLOW = float(os.environ.get('SKBREF_SLOW', '0'))
LAG = float(os.environ.get('SKBREF_LAG', '0'))
ASK = 0.05

ALT, CTRL, META, SHIFT = 1, 2, 4, 8
# key: (the virtual key code, the code, the text it types)
KEYS = {
    'Enter': (13, 'Enter', '\r'), 'Escape': (27, 'Escape', None), 'Tab': (9, 'Tab', None), ' ': (32, 'Space', ' '),
    'ArrowLeft': (37, 'ArrowLeft', None), 'ArrowUp': (38, 'ArrowUp', None),
    'ArrowRight': (39, 'ArrowRight', None), 'ArrowDown': (40, 'ArrowDown', None),
    'Home': (36, 'Home', None), 'End': (35, 'End', None), '/': (191, 'Slash', '/'),
    **{letter: (ord(letter.upper()), f'Key{letter.upper()}', letter) for letter in 'abcdefghijklmnopqrstuvwxyz'},
}

# The clipboard, as the page finds it: what it is handed is kept in
# window.__clip. Every key that goes down is kept with whether the page took
# it: an Escape or an Enter nobody takes goes to the browser, which may open a
# window of its own for it.
STANDINS = r"""
(() => {
  window.__clip = [];
  const C = navigator.clipboard && Object.getPrototypeOf(navigator.clipboard);
  if (C) {
    C.write = async items => {
      const kept = {};
      for (const type of items[0].types) kept[type] = await (await items[0].getType(type)).text();
      window.__clip.push(kept);
    };
    C.writeText = async text => { window.__clip.push({ 'text/plain': String(text) }); };
  }
  window.__keys = [];
  window.addEventListener('keydown', event => setTimeout(() => window.__keys.push([event.key, event.defaultPrevented])), true);
})();
"""


class Tally:
    """The checks of a run, said as they are made."""

    def __init__(self):
        self.checks = 0
        self.failures = []

    def check(self, label, got, want=True):
        self.checks += 1
        ok = got == want
        print(f'{"ok  " if ok else "FAIL"}  {label}' + ('' if ok else f': {got!r} (expected {want!r})'), flush=True)
        if not ok:
            self.failures.append(label)
        return ok

    def end(self):
        print(f'\n{self.checks} checks, {len(self.failures)} failed')
        return 1 if self.failures else 0


class Browser:
    """The connection to the browser, which the tabs share."""

    def __init__(self, socket):
        self.socket = socket
        self.sent = 0
        self.waiting = {}
        self.pages = {}

    async def call(self, method, params=None, session=None, timeout=300):
        self.sent += 1
        number = self.sent
        message = {'id': number, 'method': method, 'params': params or {}}
        if session:
            message['sessionId'] = session
        answer = self.waiting[number] = asyncio.get_running_loop().create_future()
        await self.socket.send(json.dumps(message))
        try:
            result = await asyncio.wait_for(answer, timeout)
        finally:
            self.waiting.pop(number, None)
        if 'error' in result:
            raise RuntimeError(f"{method}: {result['error'].get('message')}")
        return result.get('result', {})

    async def listen(self):
        async for raw in self.socket:
            message = json.loads(raw)
            if 'id' in message:
                answer = self.waiting.get(message['id'])
                if answer and not answer.done():
                    answer.set_result(message)
            elif message.get('sessionId') in self.pages:
                self.pages[message['sessionId']].heard(message['method'], message.get('params', {}))
            elif message.get('method', '').startswith('Browser.download'):
                for page in self.pages.values():
                    page.heard(message['method'], message['params'])

    async def tab(self, **options):
        page = Page(self)
        await page.open(**options)
        return page


@contextlib.asynccontextmanager
async def browser():
    with urllib.request.urlopen(f'http://127.0.0.1:{CDP}/json/version', timeout=30) as answer:
        address = json.load(answer)['webSocketDebuggerUrl']
    async with websockets.connect(address, max_size=400 * 1024 * 1024) as socket:
        connection = Browser(socket)
        listening = asyncio.create_task(connection.listen())
        try:
            yield connection
        finally:
            for page in list(connection.pages.values()):
                await page.close()
            listening.cancel()


class Page:
    """One tab, in a browser context of its own."""
    HANDLES = True   # a dropped file can be read again (test-webkit.py: not in Safari)

    def __init__(self, connection):
        self.browser = connection
        self.context = self.target = self.session = self.folder = None
        self.errors = []      # what the page threw, or said as an error
        self.dialogs = []     # boxes of the browser's own: there are to be none
        self.downloads = []   # [name, state], in the order they began
        self.asked = []       # the addresses asked for that answer() took
        self.answers = None

    async def call(self, method, params=None, timeout=300):
        return await self.browser.call(method, params, self.session, timeout)

    def heard(self, method, params):
        if method == 'Runtime.exceptionThrown':
            details = params['exceptionDetails']
            self.errors.append(str(details.get('exception', {}).get('description') or details.get('text', ''))[:300])
        elif method == 'Runtime.consoleAPICalled' and params.get('type') == 'error':
            self.errors.append(' '.join(str(part.get('value', part.get('description', ''))) for part in params['args'])[:300])
        elif method == 'Page.javascriptDialogOpening':
            self.dialogs.append(params.get('message', ''))
            asyncio.ensure_future(self.call('Page.handleJavaScriptDialog', {'accept': False}))
        elif method == 'Browser.downloadWillBegin' and params.get('frameId') == self.target:
            self.downloads.append([params['suggestedFilename'], 'begun', params['guid']])
        elif method == 'Browser.downloadProgress':
            for download in self.downloads:
                if download[2] == params['guid']:
                    download[1] = params['state']
        elif method == 'Fetch.requestPaused':
            asyncio.ensure_future(self._answer(params))

    async def open(self, width=1400, height=900, mobile=False, dark=False, fragment=''):
        """A tab on the page, loaded and at rest."""
        call = self.browser.call
        self.folder = tempfile.mkdtemp(prefix='skbref-saved-')
        self.context = (await call('Target.createBrowserContext', {'disposeOnDetach': True}))['browserContextId']
        self.target = (await call('Target.createTarget', {'url': 'about:blank', 'browserContextId': self.context}))['targetId']
        self.session = (await call('Target.attachToTarget', {'targetId': self.target, 'flatten': True}))['sessionId']
        self.browser.pages[self.session] = self
        await call('Browser.setDownloadBehavior', {'behavior': 'allow', 'downloadPath': self.folder, 'browserContextId': self.context, 'eventsEnabled': True})
        for method in ('Runtime.enable', 'Page.enable', 'Network.enable', 'DOM.enable'):
            await self.call(method)
        # After Network.enable: before it the cache is not turned off, and a
        # file changed since the browser last read it is served as it was.
        await self.call('Network.setCacheDisabled', {'cacheDisabled': True})
        await self.call('Network.setBlockedURLs', {'urls': ['*://api.zotero.org/*']})
        await self.call('Emulation.setFocusEmulationEnabled', {'enabled': True})
        # Not the computer's own: a Mac set to dark opens the page dark.
        await self.call('Emulation.setEmulatedMedia', {'features': [{'name': 'prefers-color-scheme', 'value': 'dark' if dark else 'light'}]})
        if SLOW > 1:
            await self.call('Emulation.setCPUThrottlingRate', {'rate': SLOW})
        if LAG > 0:
            await self.call('Network.emulateNetworkConditions', {'offline': False, 'latency': LAG, 'downloadThroughput': -1, 'uploadThroughput': -1})
        await self.call('Page.addScriptToEvaluateOnNewDocument', {'source': STANDINS})
        await self.size(width, height, mobile)
        await self.goto(fragment)

    async def goto(self, fragment=''):
        """The page loaded afresh, by way of a blank one: an address that
        differs only after its # loads nothing."""
        await self.call('Page.navigate', {'url': 'about:blank'})
        await self.settle('location.href', 'about:blank')
        await self.call('Page.navigate', {'url': URL + fragment})
        await self.need("location.pathname.endsWith('/skbref.html') && document.readyState === 'complete' && typeof viewsChanged === 'function' && !!document.querySelector('#help-list a')", 'the page')

    async def close(self):
        self.browser.pages.pop(self.session, None)
        with contextlib.suppress(Exception):
            await self.browser.call('Target.disposeBrowserContext', {'browserContextId': self.context}, timeout=20)
        if self.folder:
            shutil.rmtree(self.folder, ignore_errors=True)
            self.folder = None

    async def size(self, width, height, mobile=False):
        await self.call('Emulation.setDeviceMetricsOverride', {'width': width, 'height': height, 'deviceScaleFactor': 1, 'mobile': mobile})
        await self.call('Emulation.setTouchEmulationEnabled', {'enabled': mobile})
        await self.until(f'window.innerWidth === {width}', 10)
        await self.frames()

    # ── Asking the page ─────────────────────────────────────────────────────

    async def ev(self, expression, timeout=300):
        answer = await self.call('Runtime.evaluate', {'expression': expression, 'returnByValue': True, 'awaitPromise': True}, timeout)
        if 'exceptionDetails' in answer:
            return 'EXCEPTION: ' + str(answer['exceptionDetails'].get('exception', {}).get('description', ''))[:400]
        return answer.get('result', {}).get('value')

    async def script(self, source):
        """A script of ours run as one of the page's own; '' or what it threw."""
        details = (await self.call('Runtime.evaluate', {'expression': source, 'returnByValue': True})).get('exceptionDetails')
        return details.get('exception', {}).get('description', details.get('text')) if details else ''

    async def settle(self, expression, want, limit=None):
        """Asked until it gives what is wanted; what it gave last."""
        end = time.monotonic() + (LIMIT if limit is None else limit)
        while True:
            got = await self.ev(expression)
            if got == want or time.monotonic() >= end:
                return got
            await asyncio.sleep(ASK)

    async def until(self, expression, limit=None):
        return await self.settle(f'!!({expression})', True, limit) is True

    async def need(self, expression, what, limit=None):
        """What the rest cannot go on without."""
        if not await self.until(expression, limit):
            raise RuntimeError(f"{what} never came; the page says {await self.ev('document.getElementById(`status-msg`)?.textContent')!r}, and threw {self.errors!r}")

    async def frames(self, count=2):
        """So many frames drawn: what the page puts off to the next is done."""
        await self.ev('new Promise(done => { let left = %d; const next = () => left-- > 0 ? requestAnimationFrame(next) : done(true); next(); })' % count)

    # ── The mouse, the keys, files ──────────────────────────────────────────

    async def spot(self, element):
        """Where to press an element (an expression that gives it): its
        middle, once it is there, stands still, and is what is reached there."""
        ask = ("(() => { const element = %s; if (!element) return 'not there'; element.scrollIntoView({ block: 'nearest', inline: 'nearest' });"
               " const box = element.getBoundingClientRect(); if (!box.width || !box.height) return 'not shown';"
               " const x = box.left + box.width / 2, y = box.top + box.height / 2, hit = document.elementFromPoint(x, y);"
               " return hit && (hit === element || element.contains(hit)) ? [x, y] : 'under ' + (hit ? hit.tagName + '#' + hit.id + '.' + hit.className : 'nothing'); })()" % element)
        end = time.monotonic() + LIMIT
        at = await self.ev(ask)
        while True:
            await asyncio.sleep(ASK)
            before, at = at, await self.ev(ask)
            if isinstance(at, list) and at == before:
                return at
            if time.monotonic() >= end:
                raise RuntimeError(f'nothing to press at {element}: {at}')

    async def click(self, selector, text=None):
        """A press of the mouse on an element, or on the first of them that
        says text."""
        chosen = json.dumps(selector)
        element = f'document.querySelector({chosen})' if text is None else f'[...document.querySelectorAll({chosen})].find(one => one.textContent.trim().startsWith({json.dumps(text)}))'
        x, y = await self.spot(element)
        for kind in ('mouseMoved', 'mousePressed', 'mouseReleased'):
            await self.call('Input.dispatchMouseEvent', {'type': kind, 'x': x, 'y': y, 'button': 'none' if kind == 'mouseMoved' else 'left', 'clickCount': 0 if kind == 'mouseMoved' else 1})

    async def drag(self, selector, by):
        """An element dragged sideways, in steps."""
        x, y = await self.spot(f'document.querySelector({json.dumps(selector)})')
        await self.call('Input.dispatchMouseEvent', {'type': 'mouseMoved', 'x': x, 'y': y})
        await self.call('Input.dispatchMouseEvent', {'type': 'mousePressed', 'x': x, 'y': y, 'button': 'left', 'clickCount': 1})
        for step in range(1, 6):
            await self.call('Input.dispatchMouseEvent', {'type': 'mouseMoved', 'x': x + by * step / 5, 'y': y, 'button': 'left', 'buttons': 1})
        await self.call('Input.dispatchMouseEvent', {'type': 'mouseReleased', 'x': x + by, 'y': y, 'button': 'left', 'clickCount': 1})

    async def key(self, name, held=0):
        """A key pressed and let go. With Ctrl or Command it types nothing."""
        code_number, code, text = KEYS[name]
        event = {'key': name, 'code': code, 'windowsVirtualKeyCode': code_number, 'nativeVirtualKeyCode': code_number, 'modifiers': held}
        typed = text if text and not held & (CTRL | META | ALT) else None
        await self.call('Input.dispatchKeyEvent', {'type': 'keyDown' if typed else 'rawKeyDown', **event, **({'text': typed} if typed else {})})
        await self.call('Input.dispatchKeyEvent', {'type': 'keyUp', **event})

    async def write(self, selector, text):
        """A field given new text: pressed, all of it chosen, typed over."""
        await self.click(selector)
        await self.ev(f'document.querySelector({json.dumps(selector)}).select()')
        if text:
            await self.call('Input.insertText', {'text': text})
        else:
            await self.ev("document.execCommand('delete')")

    async def choose(self, selector, value):
        """A choice made in a select, whose list is the browser's own."""
        await self.spot(f'document.querySelector({json.dumps(selector)})')
        return await self.ev("(() => { const field = document.querySelector(%s); field.value = %s; field.dispatchEvent(new Event('input', { bubbles: true }));"
                             " field.dispatchEvent(new Event('change', { bubbles: true })); return field.value; })()" % (json.dumps(selector), json.dumps(value)))

    async def give(self, selector, *paths):
        """Files chosen in a file field."""
        top = await self.call('DOM.getDocument', {'depth': 0})
        node = await self.call('DOM.querySelector', {'nodeId': top['root']['nodeId'], 'selector': selector})
        await self.call('DOM.setFileInputFiles', {'nodeId': node['nodeId'], 'files': [os.path.realpath(path) for path in paths]})

    async def drop(self, *paths, at=(700, 450), stop_before_drop=False):
        """Files dragged over the page from outside, and dropped there."""
        event = {'x': at[0], 'y': at[1], 'data': {'items': [], 'files': [os.path.realpath(path) for path in paths], 'dragOperationsMask': 1}}
        for kind in ('dragEnter', 'dragOver') + (() if stop_before_drop else ('drop',)):
            await self.call('Input.dispatchDragEvent', {'type': kind, **event})

    async def report(self, *paths):
        """A report opened by the page's file field, and checked."""
        before = await self.ev('currentDocument?.readAt.getTime() ?? 0')
        await self.give('#file-input', *paths)
        await self.need(f'analysis && analysis.document === currentDocument && analysis.document.readAt.getTime() !== {before}', f'the result of {os.path.basename(paths[0])}')

    # ── What it saves, copies and asks for ──────────────────────────────────

    async def saved(self, act):
        """What was saved by act: [(name, bytes)], each download at its end."""
        count = len(self.downloads)
        await act
        end = time.monotonic() + LIMIT
        while time.monotonic() < end and (len(self.downloads) == count or any(state in ('begun', 'inProgress') for _, state, _ in self.downloads[count:])):
            await asyncio.sleep(ASK)
        files = []
        for name, state, _ in self.downloads[count:]:
            with open(os.path.join(self.folder, name), 'rb') as handle:
                files.append((name, handle.read()) if state == 'completed' else (name, state))
        return files

    async def copied(self, act):
        """What act put on the clipboard: {type: text}, or None."""
        count = await self.ev('window.__clip.length')
        await act
        await self.until(f'window.__clip.length > {count}', 10)
        return await self.ev(f'window.__clip[{count}] ?? null')

    async def answer(self, answers, *servers):
        """Requests to api.zotero.org, and to the servers named, answered here:
        answers(address) gives (status, headers, body). None goes out."""
        self.answers = answers
        await self.call('Network.setBlockedURLs', {'urls': []})
        await self.call('Fetch.enable', {'patterns': [{'urlPattern': f'*://{server}/*'} for server in ('api.zotero.org', *servers)]})

    async def _answer(self, params):
        address = params['request']['url']
        # What a browser asks first, whether it may ask, is not the page's.
        if params['request']['method'] == 'OPTIONS':
            status, headers, body = 204, {}, ''
        else:
            self.asked.append(address)
            status, headers, body = self.answers(address)
        if asyncio.iscoroutine(body):
            body = await body
        await self.call('Fetch.fulfillRequest', {
            'requestId': params['requestId'], 'responseCode': status, 'body': base64.b64encode(body.encode()).decode(),
            'responseHeaders': [{'name': name, 'value': value} for name, value in {'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*', 'Access-Control-Expose-Headers': '*', **headers}.items()]
        })
