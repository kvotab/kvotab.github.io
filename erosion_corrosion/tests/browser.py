"""What test-ui.py drives the page with: a tab of a headless Chrome over its debugging port, with real keys, a real mouse
and a finger, and a list of checks.

Every tab has a browser context of its own, so that nothing kept in one is met by another and several can be open at the
same time. Nothing reaches the real clipboard, a real file or a printer: the page is given stand-ins, and what it hands
them is what is read.

Nothing is given a length of time to happen in: the page is asked until the thing is so, for LIMIT seconds at the most.

A library that the page has from a CDN is fetched once and given to every tab, also of the next runs (LIBRARIES, a folder
among the system's temporary files); the page's integrity attribute has the browser check that it is the right one.

rb/tests/webkit.py can stand where Chrome's debugging port would be: Safari's engine then runs the tests. Its pages share
one storage, so only one part at a time runs there, and it has no finger, no paper and nothing held back from the page
(Browser.webkit, which a part asks where it needs those).
"""
import asyncio
import base64
import hashlib
import json
import os
import re
import tempfile
import time

HTTP = int(os.environ.get('EC_HTTP_PORT', '8765'))
CDP = int(os.environ.get('EC_CDP_PORT', '9222'))
URL = f'http://127.0.0.1:{HTTP}/{os.environ.get("EC_PATH", "")}erosion_corrosion.html'
LIMIT = float(os.environ.get('EC_WAIT', '30'))
ASK = 0.04
CDN = ('https://cdn.plot.ly/*', 'https://cdnjs.cloudflare.com/*')
LIBRARIES = os.path.join(tempfile.gettempdir(), 'erosion-corrosion-libraries')

# A clipboard, a way of saving files and a printer that keep what they are handed.
STANDINS = r"""
(() => {
  window.__clip = { text: null, refuse: false };
  window.__saved = []; window.__saving = 0; window.__printed = 0;
  const no = () => Promise.reject(new DOMException('Write permission denied.', 'NotAllowedError'));
  const C = navigator.clipboard && Object.getPrototypeOf(navigator.clipboard);
  if (C) { C.writeText = async (t) => { if (window.__clip.refuse) return no(); window.__clip.text = String(t); return undefined; }; C.readText = no; C.read = no; }
  const exec = Document.prototype.execCommand;
  Document.prototype.execCommand = function (command, ...rest) {
    if (!/^(copy|cut)$/i.test(command)) return exec.call(this, command, ...rest);
    window.__clip.old = document.activeElement && document.activeElement.value;
    return !window.__clip.refuseAll;
  };
  const base64 = async (blob) => { const b = new Uint8Array(await blob.arrayBuffer()); let s = ''; for (let i = 0; i < b.length; i += 9000) s += String.fromCharCode(...b.subarray(i, i + 9000)); return btoa(s); };
  const click = HTMLAnchorElement.prototype.click;
  HTMLAnchorElement.prototype.click = function () {
    if (!this.download) return click.call(this);
    const name = this.download;
    window.__saving += 1;
    fetch(this.href).then((r) => r.blob()).then(async (blob) => { window.__saved.push({ name, type: blob.type, base64: await base64(blob) }); window.__saving -= 1; });
    return undefined;
  };
  window.print = () => { window.__printed += 1; };
})();
"""

KEYS = {'Enter': (13, 'Enter', '\r'), 'Escape': (27, 'Escape', None), 'Tab': (9, 'Tab', None), ' ': (32, 'Space', ' '), 'Backspace': (8, 'Backspace', None), 'Delete': (46, 'Delete', None),
        'ArrowLeft': (37, 'ArrowLeft', None), 'ArrowUp': (38, 'ArrowUp', None), 'ArrowRight': (39, 'ArrowRight', None), 'ArrowDown': (40, 'ArrowDown', None),
        'Home': (36, 'Home', None), 'End': (35, 'End', None), 'z': (90, 'KeyZ', 'z'), 'y': (89, 'KeyY', 'y')}
CTRL, META, SHIFT = 2, 4, 8

# The run that belongs to the case as it is has been made.
DONE = "typeof ECPage !== 'undefined' && (() => { const s = ECPage.getState(); return !EC.busy() && !!s.run && !s.stale; })()"
# Nothing is being read or run. The page starts without data: this is all there is to wait for until some are opened.
QUIET = "typeof ECPage !== 'undefined' && !EC.busy() && document.readyState === 'complete'"


class Checks:
    """What one part of the test has found."""

    def __init__(self, part):
        self.part, self.n, self.failed, self.lines, self.began = part, 0, [], [], time.monotonic()

    def check(self, label, got, want=True):
        self.n += 1
        ok = got == want
        self.lines.append(f'{"ok  " if ok else "FAIL"} {time.monotonic() - self.began:4.0f} s  {self.part}: {label}' + ('' if ok else f': {str(got)[:600]!s} (expected {str(want)[:600]!s})'))
        if not ok:
            self.failed.append(f'{self.part}: {label}')
        return ok

    def near(self, label, got, want, rel=1e-9):
        try:
            ok = abs(float(got) - want) <= rel * abs(want) if want else float(got) == 0
        except (TypeError, ValueError):
            ok = False
        return self.check(label, True if ok else got, True if ok else want)

    def note(self, text):
        self.lines.append(f'      {self.part}: {text}')


class Browser:
    """The connection to the browser, shared by the tabs."""

    def __init__(self, ws, webkit=False):
        self.ws, self.webkit, self.n, self.pending, self.tabs, self.libraries = ws, webkit, 0, {}, {}, {}

    async def call(self, method, params=None, sid=None):
        self.n += 1
        i = self.n
        message = {'id': i, 'method': method, 'params': params or {}}
        if sid:
            message['sessionId'] = sid
        future = asyncio.get_running_loop().create_future()
        self.pending[i] = future
        await self.ws.send(json.dumps(message))
        r = await asyncio.wait_for(future, 180)
        if 'error' in r:
            raise RuntimeError(f'{method}: {r["error"].get("message")}')
        return r.get('result', {})

    async def pump(self):
        async for raw in self.ws:
            r = json.loads(raw)
            tab = self.tabs.get(r.get('sessionId'))
            if tab and 'method' in r:
                tab.heard(r['method'], r['params'])
            f = self.pending.pop(r.get('id'), None)
            if f and not f.done():
                f.set_result(r)


class Tab:
    def __init__(self, browser):
        self.browser, self.sid, self.tid, self.context = browser, None, None, None
        self.errors, self.console, self.vain, self.boxes, self.no_cdn = [], [], [], 0, False

    def heard(self, method, p):
        if method == 'Runtime.exceptionThrown':
            d = p['exceptionDetails']
            self.errors.append(str(d.get('exception', {}).get('description') or d.get('text', ''))[:300])
        elif method == 'Runtime.consoleAPICalled' and p.get('type') in ('error', 'warning', 'assert'):
            self.console.append(' '.join(str(a.get('value', a.get('description', ''))) for a in p['args'])[:300])
        elif method == 'Page.javascriptDialogOpening':
            self.boxes += 1
            asyncio.ensure_future(self.call('Page.handleJavaScriptDialog', {'accept': True}))
        elif method == 'Fetch.requestPaused':
            asyncio.ensure_future(self.library(p))

    async def library(self, p):
        """A script from a CDN: from the folder, from the tab that is fetching it, or fetched here."""
        url, this, all_ = p['request']['url'], {'requestId': p['requestId']}, self.browser.libraries
        path = os.path.join(LIBRARIES, hashlib.sha256(url.encode()).hexdigest()[:20])
        try:
            if self.no_cdn:
                await self.call('Fetch.failRequest', {**this, 'errorReason': 'InternetDisconnected'})
                return
            if 'responseStatusCode' in p or 'responseErrorReason' in p:      # what this tab asked for has come
                data = None
                if p.get('responseStatusCode') == 200:
                    r = await self.call('Fetch.getResponseBody', this)
                    data = r['body'] if r['base64Encoded'] else base64.b64encode(r['body'].encode()).decode()
                    os.makedirs(LIBRARIES, exist_ok=True)
                    with open(f'{path}.{os.getpid()}', 'w') as f:
                        f.write(data)
                    os.replace(f'{path}.{os.getpid()}', path)
                all_[url].set_result(data)
                await self.call('Fetch.continueRequest', this)
                return
            if url not in all_:
                all_[url] = asyncio.get_running_loop().create_future()
                if not os.path.exists(path):
                    await self.call('Fetch.continueRequest', {**this, 'interceptResponse': True})
                    return
                with open(path) as f:
                    all_[url].set_result(f.read())
            data = await asyncio.wait_for(asyncio.shield(all_[url]), 60)
            if data is None:
                await self.call('Fetch.continueRequest', this)
            else:
                await self.call('Fetch.fulfillRequest', {**this, 'responseCode': 200, 'body': data, 'responseHeaders': [
                    {'name': 'content-type', 'value': 'text/javascript'}, {'name': 'access-control-allow-origin', 'value': '*'}]})
        except (RuntimeError, asyncio.TimeoutError):
            pass                                                             # the tab has been shut meanwhile

    async def call(self, method, params=None):
        return await self.browser.call(method, params, self.sid)

    async def ev(self, expression):
        r = await self.call('Runtime.evaluate', {'expression': expression, 'returnByValue': True, 'awaitPromise': True})
        if 'exceptionDetails' in r:
            return 'EXCEPTION: ' + str(r['exceptionDetails'].get('exception', {}).get('description', ''))[:300]
        got = r.get('result', {})
        return float(got['unserializableValue']) if 'unserializableValue' in got else got.get('value')      # -0, NaN, Infinity

    async def settle(self, expression, want=True, limit=None):
        """The page asked until the expression gives what is wanted. What it gave last, for a check to judge."""
        return await self.until(expression, lambda got: got == want, limit)

    async def until(self, expression, will_do=bool, limit=None):
        end = time.monotonic() + (LIMIT if limit is None else limit)
        while True:
            got = await self.ev(expression)
            if will_do(got) and not str(got).startswith('EXCEPTION'):
                return got
            if time.monotonic() >= end:
                self.vain.append(f'{expression[:160]}: {str(got)[:120]}')
                return got
            await asyncio.sleep(ASK)

    async def need(self, expression, want=True, limit=None):
        """As settle, for a step on the way: the part ends here if it does not come to that."""
        got = await self.settle(expression, want, limit)
        if got != want:
            raise RuntimeError(f'waited in vain for {expression[:200]} to be {want!r}: {str(got)[:200]!r}')

    async def done(self):
        """The run of the case as it is has been made, and drawn."""
        return await self.settle(DONE)

    # --- opening ---

    async def open(self, fragment='', width=1500, height=950, theme='light', store=None, before='', ready=QUIET):
        """A tab of its own with nothing kept from before, and the page in it. `store` is put into the browser's store
        first; `before` is run in every page before its own scripts."""
        own = {}
        if not self.browser.webkit:
            self.context = (await self.browser.call('Target.createBrowserContext', {'disposeOnDetach': True}))['browserContextId']
            own['browserContextId'] = self.context
        self.tid = (await self.browser.call('Target.createTarget', {'url': 'about:blank', **own}))['targetId']
        self.sid = (await self.browser.call('Target.attachToTarget', {'targetId': self.tid, 'flatten': True}))['sessionId']
        self.browser.tabs[self.sid] = self
        for domain in ('Runtime', 'Page', 'Network'):
            await self.call(f'{domain}.enable')
        await self.call('Network.setCacheDisabled', {'cacheDisabled': True})
        await self.call('Emulation.setFocusEmulationEnabled', {'enabled': True})
        if not self.browser.webkit:
            await self.call('Fetch.enable', {'patterns': [{'urlPattern': u, 'requestStage': 'Request'} for u in CDN]})
            await self.call('Emulation.setEmulatedMedia', {'features': [{'name': 'prefers-color-scheme', 'value': theme}]})
        await self.size(width, height)
        await self.call('Page.addScriptToEvaluateOnNewDocument', {'source': STANDINS + before})
        await self.call('Page.navigate', {'url': f'http://127.0.0.1:{HTTP}/resources/css/kvot-info.css'})
        await self.settle("location.pathname.endsWith('.css') && document.readyState === 'complete'")
        await self.ev('localStorage.clear()')
        for key, value in {'kvot-theme': theme, **(store or {})}.items():
            await self.ev(f'localStorage.setItem({json.dumps(key)}, {json.dumps(value)})')
        await self.goto(fragment, ready)

    async def goto(self, fragment='', ready=QUIET):
        await self.call('Page.navigate', {'url': 'about:blank'})
        await self.settle('location.href', 'about:blank')
        await self.call('Page.navigate', {'url': URL + fragment})
        got = await self.settle(f"document.readyState === 'complete' && ({ready})", True, 60)
        if got is not True:
            raise RuntimeError(f'the page did not come up: {got!r} {self.errors} {self.console[-3:]}')

    async def close(self):
        if self.tid:
            self.browser.tabs.pop(self.sid, None)
            await self.browser.call('Target.closeTarget', {'targetId': self.tid})
            if self.context:
                await self.browser.call('Target.disposeBrowserContext', {'browserContextId': self.context})
        self.tid = self.sid = None

    async def size(self, width, height):
        phone = width < 700
        await self.call('Emulation.setDeviceMetricsOverride', {'width': width, 'height': height, 'deviceScaleFactor': 1, 'mobile': phone})
        await self.call('Emulation.setTouchEmulationEnabled', {'enabled': phone})

    async def show(self, name):
        """A tab of the page, by its button."""
        await self.press(f'#ecTabs [data-tab="{name}"]')
        await self.need("document.querySelector('.ec').dataset.tab", name)

    # --- acting ---

    async def at(self, selector):
        """The middle of an element, of its first line where it is a link on two, waited for until it stands still and is what a
        press there reaches."""
        spot = ("(() => { const e = document.querySelector(%s); if (!e) return 'not there'; e.scrollIntoView({ block: 'nearest', inline: 'nearest' }); const r = e.getClientRects()[0]; if (!r || !r.width) return 'not shown';"
                " const x = r.left + r.width / 2, y = r.top + r.height / 2, hit = document.elementFromPoint(x, y);"
                " return hit && (hit === e || e.contains(hit) || (e.labels && [...e.labels].some((l) => l.contains(hit)))) ? [x, y] : 'under ' + (hit && (hit.id || hit.className || hit.tagName)); })()" % json.dumps(selector))
        end, was = time.monotonic() + LIMIT, None
        while True:
            got = await self.ev(spot)
            if isinstance(got, list) and got == was:
                return got
            if time.monotonic() >= end:
                raise RuntimeError(f'nothing to press at {selector}: {got}')
            was = got
            await asyncio.sleep(ASK)

    async def mouse(self, kind, x, y, **more):
        await self.call('Input.dispatchMouseEvent', {'type': kind, 'x': x, 'y': y, **more})

    async def press(self, selector):
        await self.press_at(*await self.at(selector))

    async def press_at(self, x, y):
        await self.mouse('mouseMoved', x, y)
        await self.mouse('mousePressed', x, y, button='left', buttons=1, clickCount=1)
        await self.mouse('mouseReleased', x, y, button='left', clickCount=1)
        await self.drawn()

    async def drawn(self):
        """Until the page has drawn what it owes: that waits while a button is held, and until the keyboard has gone on after Tab."""
        await self.ev('new Promise((go) => { setTimeout(go, 1); })')

    async def double(self, x, y):
        """Two presses that are one: sent without waiting for the page in between, since they have 300 ms."""
        await self.mouse('mouseMoved', x, y)
        await asyncio.gather(*[self.mouse(kind, x, y, button='left', buttons=int(kind == 'mousePressed'), clickCount=n) for n in (1, 2) for kind in ('mousePressed', 'mouseReleased')])

    async def drag(self, x0, y0, x1, y1, steps=8):
        await self.mouse('mouseMoved', x0, y0)
        await self.mouse('mousePressed', x0, y0, button='left', buttons=1, clickCount=1)
        for k in range(1, steps + 1):
            await self.mouse('mouseMoved', x0 + (x1 - x0) * k / steps, y0 + (y1 - y0) * k / steps, button='left', buttons=1)
        await self.mouse('mouseReleased', x1, y1, button='left', clickCount=1)

    async def tap(self, selector):
        """A finger, on and off (a press, where there is no finger)."""
        x, y = await self.at(selector)
        if self.browser.webkit:
            await self.press_at(x, y)
            return
        await self.call('Input.dispatchTouchEvent', {'type': 'touchStart', 'touchPoints': [{'x': x, 'y': y}]})
        await self.call('Input.dispatchTouchEvent', {'type': 'touchEnd', 'touchPoints': []})

    async def key(self, name, mods=0):
        code, where, text = KEYS[name]
        down = {'type': 'keyDown' if text and not mods & ~SHIFT else 'rawKeyDown', 'key': name.upper() if mods & SHIFT and len(name) == 1 else name, 'code': where, 'windowsVirtualKeyCode': code, 'modifiers': mods}
        if down['type'] == 'keyDown':
            down['text'] = text
        await self.call('Input.dispatchKeyEvent', down)
        await self.call('Input.dispatchKeyEvent', {'type': 'keyUp', 'key': down['key'], 'code': where, 'windowsVirtualKeyCode': code, 'modifiers': mods})
        await self.drawn()

    async def type(self, text):
        """Typed where the keyboard is, one character after another."""
        for c in text:
            await self.call('Input.dispatchKeyEvent', {'type': 'keyDown', 'key': c, 'text': c, 'unmodifiedText': c})
            await self.call('Input.dispatchKeyEvent', {'type': 'keyUp', 'key': c})

    async def fill(self, selector, text, leave=None):
        """A field pressed, and its text typed over; `leave` is the key it is left with."""
        await self.press(selector)
        await self.ev('document.activeElement.select()')
        if text:
            await self.type(text)
        else:
            await self.key('Backspace')
        if leave:
            await self.key(leave)

    async def write(self, selector, text):
        """A field's text put in at once, and the field left."""
        await self.ev("(() => { const e = document.querySelector(%s); e.focus(); e.value = %s; e.dispatchEvent(new Event('input', { bubbles: true })); e.dispatchEvent(new Event('change', { bubbles: true })); })()" % (json.dumps(selector), json.dumps(text)))

    async def paste(self, selector, text):
        """Cells pasted into a field, as a spreadsheet's copy has them: whether that is left to the field itself."""
        return await self.ev("(() => { const e = document.querySelector(%s), d = new DataTransfer(); e.focus(); d.setData('text/plain', %s); return e.dispatchEvent(new ClipboardEvent('paste', { clipboardData: d, bubbles: true, cancelable: true })); })()" % (json.dumps(selector), json.dumps(text)))

    async def choose(self, selector, value):
        await self.write(selector, value)

    async def drop(self, files, x=160, y=120):
        """Files let go over the page, as the system does it."""
        data = {'items': [], 'files': files, 'dragOperationsMask': 1}
        for kind in ('dragEnter', 'dragOver', 'drop'):
            await self.call('Input.dispatchDragEvent', {'type': kind, 'x': x, 'y': y, 'data': data})

    async def give(self, selector, files):
        """Files chosen in a file input."""
        root = (await self.call('DOM.getDocument'))['root']['nodeId']
        node = (await self.call('DOM.querySelector', {'nodeId': root, 'selector': selector}))['nodeId']
        await self.call('DOM.setFileInputFiles', {'files': files, 'nodeId': node})

    async def menu(self, which, item, hint=''):
        """An item of a menu, by its text and, where two have the same, its hint; `which` is the data-menu of the tab that is
        open, or the id of another menu's box."""
        button = f'[data-menu="{which}"] .ec-menu-btn, #{which} .ec-menu-btn'
        await self.press(button)
        await self.need("!!document.querySelector('.ec-menu:popover-open')")
        n = await self.ev("[...document.querySelectorAll('.ec-menu:popover-open .ec-menu-item')].findIndex((e) => e.querySelector('span').textContent === %s && (!%s || (e.querySelector('small') || {}).textContent === %s))" % (json.dumps(item), json.dumps(hint), json.dumps(hint)))
        if n is None or n < 0:
            raise RuntimeError(f'no “{item}” in the menu {which}: ' + str(await self.items()))
        await self.ev(f"document.querySelectorAll('.ec-menu:popover-open .ec-menu-item')[{n}].dataset.test = 'this'")
        await self.press('.ec-menu:popover-open .ec-menu-item[data-test="this"]')
        await self.ev("document.querySelectorAll('[data-test]').forEach((e) => { delete e.dataset.test; })")

    async def items(self):
        """The entries of the menu that is open; one that cannot be pressed is in brackets."""
        return await self.ev("[...document.querySelectorAll('.ec-menu:popover-open .ec-menu-item')].map((e) => { const t = [...e.children].map((x) => x.textContent).filter(Boolean).join(', '); return e.disabled || e.getAttribute('aria-disabled') === 'true' ? `(${t})` : t; })")

    async def saved(self, act, n=1):
        """The files an action hands the visitor: [(name, type, bytes)]."""
        await self.ev('window.__saved.length = 0')
        await act
        await self.until(f'window.__saved.length >= {n} && !window.__saving')
        return [(f['name'], f['type'], base64.b64decode(f['base64'])) for f in await self.ev('window.__saved')]

    async def copied(self, act):
        """What an action puts on the clipboard."""
        await self.ev('window.__clip.text = null')
        await act
        return await self.until('window.__clip.text', lambda text: text is not None)

    async def printed(self, name=None):
        """The page on A4, as the browser prints it: its bytes, and how many pages."""
        r = await self.call('Page.printToPDF', {'paperWidth': 8.27, 'paperHeight': 11.69, 'printBackground': True, 'preferCSSPageSize': False})
        data = base64.b64decode(r['data'])
        if name:
            with open(name, 'wb') as f:
                f.write(data)
        return data, len(re.findall(rb'/Type\s*/Page\b(?!s)', data))

    async def picture(self, name):
        r = await self.call('Page.captureScreenshot', {'format': 'png'})
        with open(name, 'wb') as f:
            f.write(base64.b64decode(r['data']))

    # --- reading ---

    async def text(self, selector):
        return await self.ev("(document.querySelector(%s) || {}).textContent" % json.dumps(selector))

    async def value(self, selector):
        return await self.ev("document.querySelector(%s).value" % json.dumps(selector))

    async def shown(self, selector):
        return await self.ev("[...document.querySelectorAll(%s)].some((e) => e.getClientRects().length > 0 && getComputedStyle(e).visibility !== 'hidden')" % json.dumps(selector))

    async def state(self, what):
        """Something of the page's state: `kase.params.tw`."""
        return await self.ev(f'(() => {{ const s = ECPage.getState(); return s.{what}; }})()')

    async def table(self, selector):
        """A table's cells as texts, its heading first."""
        return await self.ev("(() => { const t = document.querySelector(%s); return t && [...t.rows].map((r) => [...r.cells].map((c) => (c.querySelector('input[type=text]') ? c.querySelector('input[type=text]').value : c.textContent.trim()))); })()" % json.dumps(selector))
