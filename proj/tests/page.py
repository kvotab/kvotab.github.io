"""A page of the test browser, for test-ui.py: proj.html in a browser context
of its own, with a storage, permissions and a cache that no other part of the
test sees, so that the parts can run side by side.

What the page would fetch from others is answered here: the map's pictures
with one grey one, and Wikidata, OpenStreetMap's Nominatim and the site's proxy
in front of it with what the test gives them (Page.wikidata, Page.nominatim,
Page.proxy). Leaflet comes from its real sources. The clipboard is a stand-in in
the page (window.__copied), so that the one of whoever runs the test is left
alone. With Page.at_home the page is opened at its own address on the site, and
the files that it asks for there come from the test's server.
"""
import asyncio
import base64
import json
import os
import re
import struct
import time
import urllib.error
import urllib.parse
import urllib.request
import zlib

import websockets

HTTP = int(os.environ.get('PJ_HTTP_PORT', '8874'))
CDP = int(os.environ.get('PJ_CDP_PORT', '9374'))
ORIGIN = f'http://127.0.0.1:{HTTP}'
URL = f'{ORIGIN}/proj.html'
PREFERENCES = 'kvot-proj-preferences-v2'
TILES = ('https://tile.jawg.io/', 'https://server.arcgisonline.com/')
LEAFLET = ('https://unpkg.com/leaflet@1.9.2/dist/', 'https://cdn.jsdelivr.net/npm/leaflet@1.9.2/dist/')
WIKIDATA = 'https://www.wikidata.org/'
NOMINATIM = 'https://nominatim.openstreetmap.org/'
HOME = 'https://kvotab.se/'
PROXY = 'https://kvot-address-search.kvotab.workers.dev/'
COUNTER = 'https://kvotab.goatcounter.com/'     # of the visits to HOME, which a test is none of

# Before the page's own scripts: the clipboard stands in for itself, and every
# note the page shows for a few seconds is written down, for a test that comes
# to read it when it has gone.
STAND_INS = """
Clipboard.prototype.writeText = function (text) {
  if (window.__no_clipboard) return Promise.reject(new DOMException('not allowed', 'NotAllowedError'));
  window.__copied = text;
  return Promise.resolve();
};
window.__said = [];
new MutationObserver(changes => {
  for (const change of changes) for (const node of change.addedNodes)
    if (node.classList && node.classList.contains('toast'))
      window.__said.push((node.classList.contains('error') ? 'error: ' : '') + node.textContent);
}).observe(document, { childList: true, subtree: true });
"""


def grey_picture():
    """A PNG of 256 by 256 grey dots."""
    def chunk(kind, data):
        return struct.pack('>I', len(data)) + kind + data + struct.pack('>I', zlib.crc32(kind + data))
    rows = (b'\0' + b'\xe8' * 256) * 256
    return (b'\x89PNG\r\n\x1a\n' + chunk(b'IHDR', struct.pack('>IIBBBBB', 256, 256, 8, 0, 0, 0, 0))
            + chunk(b'IDAT', zlib.compress(rows)) + chunk(b'IEND', b''))


GREY = base64.b64encode(grey_picture()).decode()
KEYS = {'Enter': 13, 'Tab': 9, 'Escape': 27, 'ArrowDown': 40, 'ArrowUp': 38, 'ArrowLeft': 37, 'ArrowRight': 39, 'Home': 36, 'End': 35, '/': 191}


def parameters(address):
    return dict(urllib.parse.parse_qsl(urllib.parse.urlsplit(address).query))


def of_the_server(address):
    """What the test's server has for an address of the site: its status, its kind and itself, in base 64."""
    try:
        with urllib.request.urlopen(address.replace(HOME, ORIGIN + '/', 1), timeout=60) as r:
            return r.status, r.headers['Content-Type'], base64.b64encode(r.read()).decode()
    except urllib.error.HTTPError as e:
        return e.code, 'text/plain', ''


class NoAnswer(Exception):
    """A call the browser never answered."""


class Browser:
    """The connection that makes and ends browser contexts."""

    async def open(self):
        with urllib.request.urlopen(f'http://127.0.0.1:{CDP}/json/version', timeout=60) as r:
            address = json.load(r)['webSocketDebuggerUrl']
        self.wire = await Wire().open(address)
        return self

    async def page(self, name):
        context = (await self.wire.call('Target.createBrowserContext', {'disposeOnDetach': True}))['browserContextId']
        target = (await self.wire.call('Target.createTarget', {
            'url': 'about:blank', 'browserContextId': context, 'newWindow': True, 'width': 1280, 'height': 900}))['targetId']
        p = Page(self, name, context)
        await p.open(f'ws://127.0.0.1:{CDP}/devtools/page/{target}')
        return p

    async def close(self):
        await self.wire.ws.close()


class Wire:
    """One connection to the browser: calls, their answers, and events."""

    async def open(self, address):
        self.n, self.pending = 0, {}
        self.ws = await websockets.connect(address, max_size=200_000_000, open_timeout=60)
        self.pump = asyncio.ensure_future(self.listen())
        return self

    async def call(self, method, params=None):
        return (await self.calls(method, [params or {}]))[0]

    async def calls(self, method, several):
        """Calls of one method, sent together, and their results."""
        answers = []
        for params in several:
            self.n += 1
            answers.append(asyncio.get_running_loop().create_future())
            self.pending[self.n] = answers[-1]
            await self.ws.send(json.dumps({'id': self.n, 'method': method, 'params': params}))
        try:
            # On a Mac with much to do a page has stood still for over three
            # minutes, using no processor time and running no script, in the
            # middle of a part that passed.
            answers = await asyncio.wait_for(asyncio.gather(*answers), 300)
        except asyncio.TimeoutError:
            raise NoAnswer(f'{method}: {json.dumps(several)[:300]}') from None
        for r in answers:
            if 'error' in r:
                raise RuntimeError(f"{method}: {r['error'].get('message')}")
        return [r.get('result', {}) for r in answers]

    async def listen(self):
        try:
            async for raw in self.ws:
                r = json.loads(raw)
                if 'id' in r:
                    waiting = self.pending.pop(r['id'], None)
                    if waiting and not waiting.done():
                        waiting.set_result(r)
                elif 'method' in r:
                    self.event(r['method'], r['params'])
        except websockets.exceptions.ConnectionClosed:
            pass

    def event(self, method, params):
        pass


class Page(Wire):
    def __init__(self, browser, name, context):
        self.browser, self.name, self.context = browser, name, context
        self.lines, self.checks, self.failures = [], 0, []
        self.errors = []        # exceptions and console errors
        self.asked = []         # addresses asked for, of others than the test's server
        self.headers = {}       # ... and the headers each was last asked for with
        self.refused = ()       # starts of addresses that no one answers
        self.changed = ()       # ... and of ones that answer with another text than theirs
        self.held = ()          # ... and of ones that wait in self.waiting for let_through()
        self.waiting = []
        self.choosers = 0       # how often the browser was to open its window for a file
        self.wikidata = None    # what Wikidata answers: a function of the question's parameters
        self.nominatim = None   # ... and Nominatim
        self.proxy = None       # ... and the site's proxy in front of it
        self.at_home = False    # whether the page is opened at its own address on the site
        self.started = time.monotonic()

    async def open(self, address):
        await super().open(address)
        for method in ('Page.enable', 'Runtime.enable', 'DOM.enable'):
            await self.call(method)
        await self.call('Emulation.setFocusEmulationEnabled', {'enabled': True})
        await self.call('Emulation.setEmulatedMedia', {'features': [{'name': 'prefers-color-scheme', 'value': 'light'}]})
        await self.call('Page.addScriptToEvaluateOnNewDocument', {'source': STAND_INS})
        await self.call('Fetch.enable', {'patterns': [{'urlPattern': 'https://*'}]})
        await self.window(1280, 900)

    async def close(self):
        await self.ws.close()
        await self.browser.wire.call('Target.disposeBrowserContext', {'browserContextId': self.context})

    # ── What the page asks others for ─────────────────────────────────────

    def event(self, method, params):
        if method == 'Runtime.exceptionThrown':
            d = params['exceptionDetails']
            self.errors.append(str(d.get('exception', {}).get('description') or d.get('text', ''))[:300])
        elif method == 'Runtime.consoleAPICalled' and params['type'] == 'error':
            self.errors.append(' '.join(str(a.get('value', a.get('description', ''))) for a in params['args'])[:300])
        elif method == 'Page.fileChooserOpened':
            self.choosers += 1
        elif method == 'Fetch.requestPaused':
            address = params['request']['url']
            self.asked.append(address)
            self.headers[address] = params['request']['headers']
            if address.startswith(tuple(self.held)):
                self.waiting.append(params)
            else:
                asyncio.ensure_future(self.answer(params))

    async def answer(self, request):
        address, i = request['request']['url'], request['requestId']
        stand_in = next((given for start, given in ((WIKIDATA, self.wikidata), (NOMINATIM, self.nominatim), (PROXY, self.proxy)) if address.startswith(start)), None)
        try:
            if address.startswith(tuple(self.refused)):
                await self.call('Fetch.failRequest', {'requestId': i, 'errorReason': 'ConnectionRefused'})
            elif address.startswith(TILES):
                await self.fulfil(i, 200, 'image/png', GREY)
            elif stand_in:
                status, body = stand_in(parameters(address))
                await self.fulfil(i, status, 'application/json', base64.b64encode(json.dumps(body).encode()).decode())
            elif address.startswith(tuple(self.changed)):
                await self.fulfil(i, 200, 'text/javascript', base64.b64encode(b'window.__changed = true;').decode())
            elif address.startswith(LEAFLET):
                await self.call('Fetch.continueRequest', {'requestId': i})
            elif self.at_home and address.startswith(HOME):
                await self.fulfil(i, *await asyncio.to_thread(of_the_server, address))
            elif self.at_home and address.startswith(COUNTER):
                await self.call('Fetch.failRequest', {'requestId': i, 'errorReason': 'BlockedByClient'})
            else:
                self.errors.append('an address no one here answers: ' + address)
                await self.call('Fetch.failRequest', {'requestId': i, 'errorReason': 'BlockedByClient'})
        except (RuntimeError, NoAnswer, websockets.exceptions.ConnectionClosed):
            pass    # the page has gone on, or was closed

    async def fulfil(self, i, status, kind, body):
        await self.call('Fetch.fulfillRequest', {'requestId': i, 'responseCode': status, 'body': body, 'responseHeaders': [
            {'name': 'Content-Type', 'value': kind}, {'name': 'Access-Control-Allow-Origin', 'value': '*'}]})

    async def let_through(self):
        """The held requests answered; how many there were."""
        waiting, self.waiting, self.held = self.waiting, [], ()
        for request in waiting:
            await self.answer(request)
        return len(waiting)

    # ── Checks ────────────────────────────────────────────────────────────

    def check(self, label, got, want=True):
        self.checks += 1
        if got == want:
            self.lines.append(f'ok    {label}')
        else:
            self.failures.append(label)
            self.lines.append(f'FAIL  {label}: {got!r}\n      expected {want!r}')

    async def looks(self, timeout):
        """The turns of a wait, until the time is out and ten have been had: on
        a machine with much to do a single one can take all of the time."""
        end, n = time.monotonic() + timeout, 0
        while n < 10 or time.monotonic() < end:
            yield n
            n += 1
            await asyncio.sleep(0.04)

    async def becomes(self, label, expr, want=True, timeout=10.0):
        """A check of what an expression comes to: its value once that is want,
        or what it is when the time is out."""
        got = None
        async for _ in self.looks(timeout):
            try:
                got = await self.js(expr)
            except (RuntimeError, NoAnswer) as e:
                got = str(e)
            if got == want:
                break
        self.check(label, got, want)

    async def until(self, expr, timeout=10.0):
        """Whether an expression comes true in time."""
        async for _ in self.looks(timeout):
            try:
                if await self.js(expr):
                    return True
            except (RuntimeError, NoAnswer):
                pass
        return False

    async def need(self, expr, timeout=20.0):
        """What the checks after it stand on: without it the part ends here."""
        if not await self.until(expr, timeout):
            raise RuntimeError('never came true: ' + expr)

    # ── The page ──────────────────────────────────────────────────────────

    async def js(self, expr):
        """The value of an expression, or of the promise it gives, through JSON."""
        r = await self.call('Runtime.evaluate', {
            'expression': f'Promise.resolve({expr}).then(v => JSON.stringify(v))', 'returnByValue': True, 'awaitPromise': True})
        if 'exceptionDetails' in r:
            raise RuntimeError(str(r['exceptionDetails'].get('exception', {}).get('description', r['exceptionDetails']))[:300])
        value = r.get('result', {}).get('value')
        return json.loads(value) if value is not None else None

    async def run(self, statements):
        return await self.js(f'(() => {{ {statements} }})()')

    async def go(self, query='', with_map=True):
        """The page opened anew, once it has started (proj_init, at load) and,
        unless with_map is False, has made its map."""
        await self.js('window.__left = true')
        await self.call('Page.navigate', {'url': (HOME + 'proj.html' if self.at_home else URL) + query})
        await self.need("!window.__left && document.readyState === 'complete' && typeof bulkRefresh === 'function'"
                        " && document.getElementById('lat_dd').value !== ''" + (' && !!window.map' if with_map else ''), 90)

    async def window(self, width, height, phone=False):
        await self.call('Emulation.setDeviceMetricsOverride', {
            'width': width, 'height': height, 'deviceScaleFactor': 2 if phone else 1, 'mobile': phone})
        await self.call('Emulation.setTouchEmulationEnabled', {'enabled': phone})

    async def value(self, selector):
        return await self.js(f'document.querySelector({json.dumps(selector)}).value')

    async def text(self, selector):
        return await self.js(f'document.querySelector({json.dumps(selector)}).textContent')

    async def said(self, action):
        """The notes that come and go which an action brings."""
        await self.quiet()
        await action
        await self.until('window.__said.length > 0', 5)
        return await self.js('window.__said')

    async def chooser(self, action):
        """How often an action opens the browser's own window for a file,
        which is kept shut."""
        self.choosers = 0
        await self.call('Page.setInterceptFileChooserDialog', {'enabled': True})
        await action
        async for _ in self.looks(5):
            if self.choosers:
                break
        await self.call('Page.setInterceptFileChooserDialog', {'enabled': False})
        return self.choosers

    async def quiet(self):
        """The notes there are put away, on the page and as written down."""
        await self.run("document.getElementById('toast_region').textContent = ''; window.__said.length = 0;")

    # ── Hands ─────────────────────────────────────────────────────────────

    async def type_into(self, selector, text):
        """Text typed over what a field holds."""
        await self.run(f'const e = document.querySelector({json.dumps(selector)}); e.focus(); e.select();')
        if text:
            await self.call('Input.insertText', {'text': text})
        else:
            await self.key('Backspace', 8)

    async def paste_into(self, selector, text):
        """Text pasted over what a field holds: the paste, which the page may
        take for itself, and then the change, as a browser does it."""
        await self.run(f'''
            const e = document.querySelector({json.dumps(selector)}), text = {json.dumps(text)};
            e.focus(); e.select();
            const data = new DataTransfer();
            data.setData('text/plain', text);
            if (!e.dispatchEvent(new ClipboardEvent('paste', {{ clipboardData: data, bubbles: true, cancelable: true }}))) return;
            /* Browsers put a space for a line break in a field of one line. */
            e.setRangeText(e.tagName === 'INPUT' ? text.trimEnd().replace(/[\\r\\n]+/g, ' ') : text, e.selectionStart, e.selectionEnd, 'end');
            e.dispatchEvent(new InputEvent('input', {{ inputType: 'insertFromPaste', data: text, bubbles: true }}));''')

    async def key(self, key, code=None, modifiers=0):
        base = {'key': key, 'code': key, 'windowsVirtualKeyCode': code or KEYS[key], 'modifiers': modifiers}
        text = {'Enter': '\r', '/': '/'}.get(key)
        await self.call('Input.dispatchKeyEvent', dict(base, type='keyDown' if text else 'rawKeyDown', **({'text': text} if text and not modifiers else {})))
        await self.call('Input.dispatchKeyEvent', dict(base, type='keyUp'))

    async def mouse(self, *moves):
        """What the mouse does, sent together: (kind, x, y, count, buttons),
        the count that of the press and the buttons those held. The events say
        they are 20 ms apart, however slowly the browser takes them up."""
        now = time.time()
        await self.calls('Input.dispatchMouseEvent', [
            {'type': 'mouse' + kind, 'x': x, 'y': y, 'button': 'left' if count or buttons else 'none', 'clickCount': count, 'buttons': buttons,
             'timestamp': now + 0.02 * i} for i, (kind, x, y, count, buttons) in enumerate(moves)])

    async def click_at(self, x, y, times=1):
        """A click, or a double-click."""
        presses = [move for n in range(1, times + 1) for move in (('Pressed', x, y, n, 1), ('Released', x, y, n, 0))]
        await self.mouse(('Moved', x, y, 0, 0), *presses)

    async def middle(self, selector):
        """The middle of what a selector finds, brought into view, once it
        stands still there and is what the point reaches."""
        place = f'''(() => {{ const e = document.querySelector({json.dumps(selector)}); if (!e) return null;
            const r = e.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2;
            const hit = document.elementFromPoint(x, y);
            return hit && (e === hit || e.contains(hit) || hit.contains(e)) ? [x, y] : null; }})()'''
        await self.js(f'document.querySelector({json.dumps(selector)}).scrollIntoView({{ block: "center", behavior: "instant" }})')
        last = None
        async for _ in self.looks(10):
            at = await self.js(place)
            if at and at == last:
                return at
            last = at
        raise RuntimeError('cannot be reached by the mouse: ' + selector)

    async def press(self, selector):
        """A press of the mouse on what a selector finds."""
        await self.click_at(*await self.middle(selector))

    async def click(self, selector):
        """A press as the page's own code would give it, wherever it is."""
        await self.js(f'document.querySelector({json.dumps(selector)}).click()')

    async def choose(self, selector, value):
        """A choice in a list, as a hand makes it: its value, then change."""
        await self.run(f'const e = document.querySelector({json.dumps(selector)}); e.value = {json.dumps(value)};'
                       f' if (e.value !== {json.dumps(value)}) throw new Error("no such choice");'
                       ' e.dispatchEvent(new Event("change", { bubbles: true }));')

    # ── The list ──────────────────────────────────────────────────────────

    async def list(self, text):
        """A list pasted over the one there is, and what it became."""
        await self.paste_into('#bulk_input', text)
        return await self.outcome()

    async def outcome(self):
        """What is said under the list, and under what it became."""
        return [await self.text('#import_status'), await self.text('#bulk_status')]

    async def convert(self, timeout=40):
        """Convert pressed, and its end awaited; what is said then."""
        await self.js("document.getElementById('bulk_status').textContent = ''")
        await self.click('#bulk_convert')
        await self.need("document.getElementById('bulk_status').textContent !== ''", timeout)
        return await self.text('#bulk_status')

    async def columns(self):
        return await self.js("['import_col1', 'import_col2', 'import_id'].map(id => document.getElementById(id).value)")

    def questions(self, whom=WIKIDATA):
        """What was asked of a search, as its parameters."""
        return [parameters(a) for a in self.asked if a.startswith(whom)]

    def others(self):
        """The servers asked besides the test's own."""
        return sorted({re.sub(r'^https://([^/]+)/.*$', r'\1', a) for a in self.asked})
