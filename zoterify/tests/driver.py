#!/usr/bin/env python3
"""What the browser tests of zoterify.html are driven with.

A part of a test (test-ui.py, test-copy.py) is a function given a page. Each
has its page in a browser context of its own, which has its own storage: what
one part keeps in the browser is not there for another, and several run at
once. What a part says is printed when it has ended, so that the parts are not
mixed.

Nothing is given a length of time to happen in: the page is asked until the
thing is so (until, settle, need), and a press waits for its target to stand
still and to be what is under the pointer.

    ZF_PORT, ZF_CDP   the server and the browser (8765 and 9222)
    ZF_AT_ONCE        how many parts run at the same time (4)
    ZF_WAIT           how long the page is asked before a check fails (60 s)
    ZF_SLOW, ZF_LAG   to try the waits: the page's thread slowed so many
                      times, so many milliseconds added to every request

The page's saves, its copies and its file dialogs are stand-ins: a file saved
is kept in window.__saved, a text copied in window.__clip, and the dialogs
answer with files of the page's own private folder (window.__disk), which are
as real to the page as any: they are read again, written to, and kept for a
next visit.

After every part: no error of the page's, nothing on the console, no box of the
browser's own, and nothing asked of any address but the server's.
"""
import asyncio
import base64
import json
import os
import re
import sys
import time
import traceback
import urllib.request

import websockets

PORT = int(os.environ.get('ZF_PORT', '8765'))
CDP = int(os.environ.get('ZF_CDP', '9222'))
AT_ONCE = int(os.environ.get('ZF_AT_ONCE', '4'))
LIMIT = float(os.environ.get('ZF_WAIT', '60'))
SLOW = float(os.environ.get('ZF_SLOW', '0'))
LAG = float(os.environ.get('ZF_LAG', '0'))
ASK = 0.04
URL = f'http://127.0.0.1:{PORT}/{os.environ.get("ZF_PAGE", "zoterify.html")}'

STANDINS = r"""
(() => {
  // Saves: a link with a name is not followed; what it leads to is kept.
  window.__saved = [];
  const blobs = new Map();
  const make = URL.createObjectURL;
  URL.createObjectURL = (blob) => { const url = make.call(URL, blob); blobs.set(url, blob); return url; };
  const click = HTMLAnchorElement.prototype.click;
  HTMLAnchorElement.prototype.click = function () {
    if (this.download) window.__saved.push({ name: this.download, blob: blobs.get(this.href) }); else click.call(this);
  };
  // A link out of the page, to Zotero above all, is noted and not followed.
  window.__left = [];
  document.addEventListener('click', (ev) => {
    const a = ev.target.closest && ev.target.closest('a[href]');
    if (a && !/^(?:#|https?:\/\/127\.0\.0\.1)/.test(a.getAttribute('href'))) { ev.preventDefault(); window.__left.push(a.href); }
  }, true);
  // Copies.
  window.__clip = { text: null, refuse: false };
  const C = navigator.clipboard && Object.getPrototypeOf(navigator.clipboard);
  if (C) C.writeText = async (t) => { if (window.__clip.refuse) throw new DOMException('Write permission denied.', 'NotAllowedError'); window.__clip.text = String(t); };
  // The dialogs: files and folders of the origin's private file system.
  const bytesOf = (b64) => Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
  const folderOf = async (path, create) => {
    let at = await navigator.storage.getDirectory();
    const parts = path.split('/');
    for (const name of parts.slice(0, -1)) at = await at.getDirectoryHandle(name, { create });
    return [at, parts[parts.length - 1]];
  };
  window.__disk = {
    async put(path, b64) { const [at, name] = await folderOf(path, true); const w = await (await at.getFileHandle(name, { create: true })).createWritable(); await w.write(bytesOf(b64)); await w.close(); },
    async take(path) { const [at, name] = await folderOf(path); await at.removeEntry(name, { recursive: true }); },
    async file(path) { const [at, name] = await folderOf(path); return at.getFileHandle(name); },
    async folder(path) { const [at, name] = await folderOf(path); return at.getDirectoryHandle(name); },
    // what is in a file, or null where there is none
    async read(path) {
      let b; try { b = new Uint8Array(await (await (await window.__disk.file(path)).getFile()).arrayBuffer()); } catch (e) { return null; }
      let s = ''; for (let i = 0; i < b.length; i += 32768) s += String.fromCharCode.apply(null, b.subarray(i, i + 32768)); return btoa(s);
    },
  };
  window.__picks = { file: '', folder: '', save: '', asked: [] };
  const answer = (what, get) => async (options) => {
    window.__picks.asked.push([what, options && options.id]);
    const path = window.__picks[what];
    if (!path) throw new DOMException('The user aborted a request.', 'AbortError');
    return get(path, options);
  };
  window.showOpenFilePicker = answer('file', async (path) => [await window.__disk.file(path)]);
  window.showDirectoryPicker = answer('folder', (path) => window.__disk.folder(path));
  window.showSaveFilePicker = answer('save', async (path, options) => { window.__picks.suggested = options.suggestedName; const [at, name] = await folderOf(path, true); return at.getFileHandle(name, { create: true }); });
})();
"""

# key: (its virtual key code, its code, the text it types)
KEYS = {
    'Enter': (13, 'Enter', '\r'), 'Escape': (27, 'Escape', None), 'Tab': (9, 'Tab', None), ' ': (32, 'Space', ' '),
    'ArrowLeft': (37, 'ArrowLeft', None), 'ArrowRight': (39, 'ArrowRight', None), 'ArrowUp': (38, 'ArrowUp', None), 'ArrowDown': (40, 'ArrowDown', None),
    'Home': (36, 'Home', None), 'End': (35, 'End', None), '/': (191, 'Slash', '/'),
}
KEYS.update({c: (ord(c), f'Digit{c}', c) for c in '0123456789'})
KEYS.update({c: (ord(c.upper()), f'Key{c.upper()}', c) for c in 'abcdefghijklmnopqrstuvwxyz'})
CTRL, META, SHIFT = 2, 4, 8


class Browser:
    """The connection, and the pages of the parts."""

    def __init__(self, socket):
        self.socket = socket
        self.n = 0
        self.pending = {}
        self.pages = {}

    async def call(self, method, params=None, session=None):
        self.n += 1
        i = self.n
        msg = {'id': i, 'method': method, 'params': params or {}}
        if session:
            msg['sessionId'] = session
        self.pending[i] = asyncio.get_running_loop().create_future()
        await self.socket.send(json.dumps(msg))
        r = await asyncio.wait_for(self.pending[i], 600)
        if 'error' in r:
            raise RuntimeError(f'{method}: {r["error"].get("message")}')
        return r.get('result', {})

    async def pump(self):
        try:
            async for raw in self.socket:
                r = json.loads(raw)
                if 'id' in r:
                    waiting = self.pending.pop(r['id'], None)
                    if waiting and not waiting.done():
                        waiting.set_result(r)
                    continue
                page = self.pages.get(r.get('sessionId'))
                if page:
                    page.heard(r.get('method'), r.get('params', {}))
        except websockets.ConnectionClosed:
            pass
        for waiting in self.pending.values():  # whoever waits for an answer is told that none will come
            if not waiting.done():
                waiting.set_exception(ConnectionError('the browser is gone'))

    async def page(self, name, **how):
        """A page in a context of its own, with zoterify.html in it."""
        ctx = (await self.call('Target.createBrowserContext', {'disposeOnDetach': True}))['browserContextId']
        page = Page(self, name, ctx)
        await page.start(**how)
        return page


class Page:
    def __init__(self, browser, name, ctx):
        self.browser, self.name, self.ctx = browser, name, ctx
        self.sid = self.tid = None
        self.errors, self.dialogs, self.lines, self.failures = [], 0, [], []
        self.leaving, self.stay = 0, False  # the browser's own question when a page is left: how often, and the answer
        self.asked, self.refused = {}, []   # the addresses asked for, by the request; and those the page's own policy (its CSP) stopped
        self.checks = 0

    # ---- what a part says --------------------------------------------------
    def check(self, label, got, want=True):
        self.checks += 1
        ok = got == want
        self.lines.append(f'{"ok  " if ok else "FAIL"}  {label}' + ('' if ok else f': {got!r} (expected {want!r})'))
        if not ok:
            self.failures.append(f'{self.name}: {label}')
        return ok

    def took(self):
        """What the console was told till now, taken off the list: for a failure made on purpose."""
        said, self.errors[:] = list(self.errors), []
        return said

    async def told(self, words, times=1):
        """How often the console was told something with these words in it, asked till it is so many times (it may be told
        later than the page shows what happened). Those lines are taken off the list, any others stay."""
        end = time.monotonic() + LIMIT
        while sum(words in line for line in self.errors) < times and time.monotonic() < end:
            await asyncio.sleep(ASK)
        others = [line for line in self.errors if words not in line]
        count, self.errors[:] = len(self.errors) - len(others), others
        return count

    def note(self, *words):
        self.lines.append('      ' + ' '.join(str(w) for w in words))

    # ---- the page ----------------------------------------------------------
    async def start(self, width=1400, height=900, dark=False, mobile=False, url=URL, before=''):
        self.tid = (await self.browser.call('Target.createTarget', {'url': 'about:blank', 'browserContextId': self.ctx, 'width': 1400, 'height': 900}))['targetId']
        await self.browser.call('Browser.setDownloadBehavior', {'behavior': 'deny', 'browserContextId': self.ctx})
        self.sid = (await self.browser.call('Target.attachToTarget', {'targetId': self.tid, 'flatten': True}))['sessionId']
        self.browser.pages[self.sid] = self
        for method in ('Page.enable', 'Runtime.enable', 'Network.enable', 'DOM.enable'):
            await self.call(method)
        await self.call('Emulation.setFocusEmulationEnabled', {'enabled': True})
        await self.size(width, height, mobile)
        # The browser of a Mac in its dark mode is dark: a page says itself which it is tried in.
        await self.call('Emulation.setEmulatedMedia', {'features': [{'name': 'prefers-color-scheme', 'value': 'dark' if dark else 'light'}]})
        if SLOW:
            await self.call('Emulation.setCPUThrottlingRate', {'rate': SLOW})
        if LAG:
            await self.call('Network.emulateNetworkConditions', {'offline': False, 'latency': LAG, 'downloadThroughput': -1, 'uploadThroughput': -1})
        await self.call('Page.addScriptToEvaluateOnNewDocument', {'source': STANDINS + before})
        await self.go(url)

    async def call(self, method, params=None):
        return await self.browser.call(method, params, session=self.sid)

    def heard(self, method, params):
        if method == 'Runtime.exceptionThrown':
            d = params['exceptionDetails']
            said = str(d.get('exception', {}).get('description') or d.get('text', ''))[:300]
            if not said.startswith('XML Parsing Error'):  # (Firefox says so of every text the page tries that is no XML)
                self.errors.append(said)
        elif method == 'Runtime.consoleAPICalled' and params.get('type') in ('error', 'warning', 'assert'):
            self.errors.append(f"{params['type']}: " + ' '.join(str(a.get('value', a.get('description', ''))) for a in params['args'])[:300])
        elif method == 'Page.javascriptDialogOpening':
            if params.get('type') == 'beforeunload':
                self.leaving += 1
            else:
                self.dialogs += 1
            asyncio.ensure_future(self.call('Page.handleJavaScriptDialog', {'accept': params.get('type') == 'beforeunload' and not self.stay}))
        elif method == 'Network.requestWillBeSent':
            self.asked[params['requestId']] = params['request']['url']
        elif method == 'Network.loadingFailed' and params.get('blockedReason') == 'csp':
            self.refused.append(self.asked.pop(params['requestId'], ''))
        elif method == 'Fetch.requestPaused':
            asyncio.ensure_future(self.call('Fetch.fulfillRequest', {'requestId': params['requestId'], 'responseCode': 200, 'body': ''}))

    def elsewhere(self):
        """The addresses asked for that are not the server's."""
        return sorted({url[:120] for url in self.asked.values() if not url.startswith((f'http://127.0.0.1:{PORT}/', 'data:', 'blob:', 'about:'))})

    async def go(self, url=URL, need="typeof ZFPage === 'object'"):
        """To an address, and there: the browser may answer while the page that is left still stands (one that asks before it is left)."""
        await self.ev('window.__old = true')
        await self.call('Page.navigate', {'url': url})
        await self.need(f"!window.__old && document.readyState === 'complete' && {need}", 'the page')

    async def reload(self):
        await self.ev('window.__old = true')
        await self.call('Page.reload')
        await self.need("!window.__old && document.readyState === 'complete' && typeof ZFPage === 'object'", 'the page, loaded again')

    async def size(self, width, height, mobile=False):
        await self.call('Emulation.setDeviceMetricsOverride', {'width': width, 'height': height, 'deviceScaleFactor': 1, 'mobile': mobile})
        await self.call('Emulation.setTouchEmulationEnabled', {'enabled': mobile})

    async def paper(self):
        """The page as the browser's own command prints it: how many sheets."""
        r = await self.call('Page.printToPDF', {'paperWidth': 8.27, 'paperHeight': 11.69})
        return max(int(n) for n in re.findall(rb'/Count (\d+)', base64.b64decode(r['data'])))

    async def medium(self, name):
        """The page shown as on paper ('print'), or as on the screen ('')."""
        await self.call('Emulation.setEmulatedMedia', {'media': name, 'features': [{'name': 'prefers-color-scheme', 'value': 'light'}]})

    async def without(self, name, empty=False):
        """From now on a file of the page's does not come, or comes empty; None for all of them as they are."""
        await self.call('Network.setCacheDisabled', {'cacheDisabled': bool(name)})  # (what the browser has already is not asked for)
        await self.call('Network.setBlockedURLs', {'urls': [f'*/{name}*'] if name and not empty else []})
        await self.call('Fetch.disable')
        if name and empty:
            await self.call('Fetch.enable', {'patterns': [{'urlPattern': f'*/{name}*'}]})

    async def close(self):
        self.browser.pages.pop(self.sid, None)
        await self.browser.call('Target.disposeBrowserContext', {'browserContextId': self.ctx})

    # ---- asking ------------------------------------------------------------
    async def ev(self, expr):
        r = await self.call('Runtime.evaluate', {'expression': expr, 'returnByValue': True, 'awaitPromise': True})
        if 'exceptionDetails' in r:
            return 'EXCEPTION: ' + str(r['exceptionDetails'].get('exception', {}).get('description', ''))[:400]
        return r.get('result', {}).get('value')

    async def settle(self, expr, want=True, limit=None):
        """Asked until it gives what is wanted; what it gave last, for a check to judge."""
        end = time.monotonic() + (LIMIT if limit is None else limit)
        while True:
            try:
                got = await self.ev(expr)
            except RuntimeError as e:  # a page that is left does not answer: the next one is asked
                if 'navigated' not in str(e):
                    raise
                got = None
            if got == want or time.monotonic() >= end:
                return got
            await asyncio.sleep(ASK)

    async def need(self, expr, what, limit=None):
        """What a part cannot go on without."""
        got = await self.settle(f'!!({expr})', True, limit)
        if got is not True:
            said = await self.ev("(document.getElementById('zfStatus') || {}).textContent")
            raise RuntimeError(f'{what} never came ({got!r}); the status line says {said!r}')

    async def says(self, label, expr, want=True):
        """A check of what the page comes to say."""
        return self.check(label, await self.settle(expr, want), want)

    async def shot(self, path):
        r = await self.call('Page.captureScreenshot', {'format': 'png'})
        with open(path, 'wb') as f:
            f.write(base64.b64decode(r['data']))

    # ---- a hand on it --------------------------------------------------------
    async def spot(self, element, at=(0.5, 0.5)):
        """Where to press an element (a selector, or an expression in brackets that gives one): brought into view,
        standing still, and what is under the pointer there."""
        find = element if element.startswith('(') else f'document.querySelector({json.dumps(element)})'
        js = f"""(() => {{ const e = {find}; if (!e || !e.isConnected) return 'none';
            e.scrollIntoView({{ block: 'nearest', inline: 'nearest' }});
            const r = e.getBoundingClientRect(); if (!r.width || !r.height) return 'no size';
            const x = r.left + r.width * {at[0]}, y = r.top + r.height * {at[1]};
            const hit = document.elementFromPoint(x, y);
            return hit && (hit === e || e.contains(hit) || hit.contains(e)) ? [x, y] : `under ${{hit ? hit.tagName + '.' + hit.className : 'nothing'}}`; }})()"""
        end = time.monotonic() + LIMIT
        last = None
        while True:
            got = await self.ev(js)
            if isinstance(got, list) and got == last:
                return got
            if time.monotonic() >= end:
                raise RuntimeError(f'nothing to press at {element}: {got}')
            last = got
            await asyncio.sleep(ASK)

    async def press(self, element, at=(0.5, 0.5), count=1):
        x, y = await self.spot(element, at)
        await self.mouse('mouseMoved', x, y)
        for c in range(1, count + 1):
            await self.mouse('mousePressed', x, y, c)
            await self.mouse('mouseReleased', x, y, c)

    async def mouse(self, kind, x, y, count=1):
        await self.call('Input.dispatchMouseEvent', {'type': kind, 'x': x, 'y': y, **({} if kind == 'mouseMoved' else {'button': 'left', 'clickCount': count})})

    async def drag(self, element, by):
        x, y = await self.spot(element)
        await self.mouse('mouseMoved', x, y)
        await self.mouse('mousePressed', x, y)
        for k in range(1, 5):
            await self.call('Input.dispatchMouseEvent', {'type': 'mouseMoved', 'x': x + by * k / 4, 'y': y, 'button': 'left', 'buttons': 1})
        await self.mouse('mouseReleased', x + by, y)

    async def finger(self, x, y, by=0):
        """A finger put down, moved along, and lifted."""
        for kind, k in (('touchStart', 0), *(('touchMove', k) for k in range(1, 5) if by), ('touchEnd', 4)):
            await self.call('Input.dispatchTouchEvent', {'type': kind, 'touchPoints': [] if kind == 'touchEnd' else [{'x': x + by * k / 4, 'y': y}]})

    async def enter(self, what, key='Enter'):
        """A control pressed with the keyboard, which it then has (in Safari one that is pressed with the mouse has not): a selector, or an expression in brackets."""
        at = what if what.startswith('(') else f'document.querySelector({json.dumps(what)})'
        await self.need(f'!!{at}', what)
        await self.ev(f'void {at}.focus()')
        await self.key(key)

    async def key(self, *names, mods=0):
        for name in names:
            vk, code, text = KEYS[name]
            text = None if mods & ~SHIFT else text  # with Ctrl, Alt or Command nothing is typed
            p = {'key': name, 'code': code, 'windowsVirtualKeyCode': vk, 'modifiers': mods}
            await self.call('Input.dispatchKeyEvent', dict(p, type='keyDown' if text else 'rawKeyDown', **({'text': text} if text else {})))
            await self.call('Input.dispatchKeyEvent', dict(p, type='keyUp'))

    async def type(self, text):
        await self.call('Input.insertText', {'text': text})

    async def choose(self, selector, paths):
        """Files chosen in a file field, as its dialog would give them."""
        root = await self.call('DOM.getDocument', {'depth': 0})
        node = await self.call('DOM.querySelector', {'nodeId': root['root']['nodeId'], 'selector': selector})
        await self.call('DOM.setFileInputFiles', {'nodeId': node['nodeId'], 'files': [os.path.realpath(p) for p in paths]})

    async def drop(self, selector, paths):
        """Files or folders of the disk dropped on an element."""
        x, y = await self.spot(selector)
        data = {'items': [], 'files': [os.path.realpath(p) for p in paths], 'dragOperationsMask': 1}
        for kind in ('dragEnter', 'dragOver', 'drop'):
            await self.call('Input.dispatchDragEvent', {'type': kind, 'x': x, 'y': y, 'data': data})

    # ---- its files -----------------------------------------------------------
    async def give(self, *files):
        """Files given to the page as a dialog would give them: (name, bytes)."""
        js = ''.join(f"files.push(new File([Uint8Array.from(atob('{base64.b64encode(data).decode()}'), (c) => c.charCodeAt(0))], {json.dumps(name)}));" for name, data in files)
        return await self.ev(f"(async () => {{ const files = []; {js} await ZFPage.addFiles(files); return document.getElementById('zfStatus').textContent; }})()")

    async def put(self, path, data):
        """A file of the page's private folder, for its dialogs to answer with."""
        return await self.ev(f"__disk.put({json.dumps(path)}, '{base64.b64encode(data).decode()}')")

    async def saved(self, which=-1):
        """(name, bytes) of a file the page saved, the last one unless another is asked for."""
        await self.need(f'window.__saved.at({which})', 'a saved file')
        name, b64 = await self.ev(f"""(async () => {{ const {{ name, blob }} = window.__saved.at({which}); const b = new Uint8Array(await blob.arrayBuffer());
            let s = ''; for (let i = 0; i < b.length; i += 32768) s += String.fromCharCode.apply(null, b.subarray(i, i + 32768)); return [name, btoa(s)]; }})()""")
        return name, base64.b64decode(b64)


async def run_parts(parts, asked, before=None):
    """The parts asked for, or all: several at once, each printed when it has ended. The exit status.
    `before`: a script that a part has run before those of the page, at every load of it."""
    unknown = [a for a in asked if a not in parts]
    if unknown:
        print(f'No such part: {", ".join(unknown)}. The parts are: {", ".join(parts)}.')
        return 2
    version = json.load(urllib.request.urlopen(f'http://127.0.0.1:{CDP}/json/version', timeout=30))
    checks, failures = 0, []
    # (No pings: a busy computer answers them late, and the connection would be given up, and every page with it.)
    async with websockets.connect(version['webSocketDebuggerUrl'], max_size=400 * 1024 * 1024, ping_interval=None) as socket:
        browser = Browser(socket)
        pumping = asyncio.create_task(browser.pump())
        gate = asyncio.Semaphore(AT_ONCE)

        async def one(name):
            nonlocal checks
            async with gate:
                begun = time.monotonic()
                page = await browser.page(name, before=(before or {}).get(name, ''))
                try:
                    await parts[name](page)
                except Exception as e:  # a part that stops is a failure of the part, said, and the others still run
                    where = traceback.extract_tb(e.__traceback__)
                    line = next((f.lineno for f in reversed(where) if f.filename == sys.modules['__main__'].__file__), 0)
                    page.check(f'the part ran to its end (stopped at line {line})', f'{type(e).__name__}: {e}', True)
                page.check('no error of the page\'s, nothing on the console, no box of the browser\'s own, and nothing asked of anybody else', [page.errors, page.dialogs, page.elsewhere()], [[], 0, []])
                await page.close()
                print(f'--- {name}: {page.checks} checks, {time.monotonic() - begun:.1f} s ---')
                print('\n'.join(page.lines), flush=True)
                checks += page.checks
                failures.extend(page.failures)
        await asyncio.gather(*(one(name) for name in asked or parts))
        pumping.cancel()
    print(f'\n{checks} checks, {len(failures)} failed')
    for f in failures:
        print(f'  FAILED  {f}')
    return 1 if failures else 0
