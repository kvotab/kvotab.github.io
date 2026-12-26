"""A small Chrome DevTools Protocol driver for the pylab.html tests.

    page = await open_page(url)          # a new tab, cache off, light theme
                                         # (dark=True, mobile=True: a phone;
                                         # own=True: with a storage of its own,
                                         # so that several can run side by side;
                                         # beside=page: in that page's storage)
    await wait_engine(page)              # until PL.engine is ready (or failed)
    value = await page.ev('js expression, may return a promise')
    value = await until(page, 'js expression', 5)
                                         # its value once that counts as true,
                                         # None (and a line that says so) when
                                         # it did not within 5 s
    await page.shot('file.png')
    await page.close()

    sys.exit(asyncio.run(run_parts(PARTS, check)))
                                         # a suite of parts: those named on the
                                         # command line, --jobs N at a time

page.errors collects uncaught exceptions, page.console console errors and
warnings. The ports come from PYLAB_HTTP_PORT and PYLAB_CDP_PORT (defaults
8811 and 9311); start the server on the repository root and headless Chrome
on those ports (see README.md).
"""
import asyncio
import base64
import contextvars
import json
import os
import sys
import urllib.request

import websockets

HTTP = int(os.environ.get('PYLAB_HTTP_PORT', '8811'))
CDP = int(os.environ.get('PYLAB_CDP_PORT', '9311'))
BASE = f'http://127.0.0.1:{HTTP}'


OPENED = contextvars.ContextVar('opened', default=None)   # the pages opened by the part of a suite that runs


class Page:
    def __init__(self, bws):
        self.bws = bws
        self.n = 0
        self.pending = {}
        self.sid = None
        self.tid = None
        self.errors = []
        self.console = []
        self.drags = []       # the drags Chrome intercepts (Input.dragIntercepted), for drag_to()
        self.ctx = None       # the browser context of a page opened with own=True
        self.handlers = {}    # a method's name -> async handler(params), for other events (Fetch.requestPaused)
        self.closed = False
        if OPENED.get() is not None:
            OPENED.get().append(self)

    async def call(self, method, params=None, session=None, timeout=120):
        self.n += 1
        i = self.n
        msg = {'id': i, 'method': method, 'params': params or {}}
        if session:
            msg['sessionId'] = session
        fut = asyncio.get_event_loop().create_future()
        self.pending[i] = fut
        await self.bws.send(json.dumps(msg))
        try:
            return await asyncio.wait_for(fut, timeout)
        except asyncio.TimeoutError:
            raise TimeoutError(f'no answer in {timeout} s to {method} {json.dumps(params or {})[:300]}') from None

    async def pump(self):
        try:
            async for raw in self.bws:
                r = json.loads(raw)
                m = r.get('method')
                if m == 'Input.dragIntercepted':
                    self.drags.append(r['params'])
                elif m == 'Runtime.exceptionThrown':
                    d = r['params']['exceptionDetails']
                    self.errors.append(str(d.get('exception', {}).get('description') or d.get('text', ''))[:600])
                elif m == 'Runtime.consoleAPICalled' and r['params'].get('type') in ('error', 'warning'):
                    self.console.append(' '.join(str(a.get('value', a.get('description', ''))) for a in r['params'].get('args', []))[:400])
                elif m in self.handlers:
                    asyncio.create_task(self.handlers[m](r['params']))
                if 'id' in r and r['id'] in self.pending and not self.pending[r['id']].done():
                    self.pending[r['id']].set_result(r)
        except websockets.ConnectionClosed:
            pass

    async def allow(self, *permissions):
        """What a person would be asked about (the clipboard, the microphone), allowed in this page's storage."""
        where = {'browserContextId': self.ctx} if self.ctx else {}
        await self.call('Browser.grantPermissions', {'permissions': list(permissions), 'origin': BASE, **where})

    async def downloads(self, folder):
        """The files this page gives a person to save, written into a folder (None: as the browser would)."""
        where = {'browserContextId': self.ctx} if self.ctx else {}
        how = {'behavior': 'allow', 'downloadPath': folder, 'eventsEnabled': False} if folder else {'behavior': 'default'}
        await self.call('Browser.setDownloadBehavior', {**how, **where})

    async def ev(self, expr, timeout=120):
        """Evaluate in the page; promises are awaited; the value comes back
        as JSON. An exception comes back as a string 'EXCEPTION: ...'."""
        r = await self.call('Runtime.evaluate', {'expression': expr, 'returnByValue': True, 'awaitPromise': True}, session=self.sid, timeout=timeout)
        if 'reference chain' in r.get('error', {}).get('message', ''):
            raise TypeError(f'an object that holds itself does not come over from the page: ask for what is wanted of it in {expr[:200]}')
        res = r.get('result', {})
        if 'exceptionDetails' in res:
            return 'EXCEPTION: ' + str(res['exceptionDetails'].get('exception', {}).get('description', ''))[:600]
        return res.get('result', {}).get('value')

    async def shot(self, path):
        r = await self.call('Page.captureScreenshot', {'format': 'png'}, session=self.sid)
        with open(path, 'wb') as f:
            f.write(base64.b64decode(r['result']['data']))

    async def mouse(self, kind, x, y, button='left', clicks=1, modifiers=0):
        await self.call('Input.dispatchMouseEvent', {'type': kind, 'x': x, 'y': y, 'button': button, 'clickCount': clicks, 'modifiers': modifiers}, session=self.sid)

    async def click(self, x, y, modifiers=0):
        await self.mouse('mouseMoved', x, y)
        await self.mouse('mousePressed', x, y, modifiers=modifiers)
        await self.mouse('mouseReleased', x, y, modifiers=modifiers)

    async def drag_to(self, x0, y0, x1, y1):
        """A drag with the mouse, as a user makes it: pressed at (x0, y0), the
        page's own dragstart sets the data (Chrome hands it over through drag
        interception), and it is dropped at (x1, y1). True when a drag began."""
        await self.call('Input.setInterceptDrags', {'enabled': True}, session=self.sid)
        self.drags.clear()
        try:
            await self.mouse('mouseMoved', x0, y0)
            await self.mouse('mousePressed', x0, y0)
            for k in range(1, 8):
                await self.mouse('mouseMoved', x0 + 6 * k, y0 + 3 * k)
                await asyncio.sleep(0.05)
                if self.drags:
                    break
            if not self.drags:
                await self.mouse('mouseReleased', x0, y0)
                return False
            data = self.drags[-1]['data']
            for kind in ('dragEnter', 'dragOver', 'drop'):
                await self.call('Input.dispatchDragEvent', {'type': kind, 'x': x1, 'y': y1, 'data': data}, session=self.sid)
            await self.mouse('mouseReleased', x1, y1)
            return True
        finally:
            await self.call('Input.setInterceptDrags', {'enabled': False}, session=self.sid)

    async def key(self, key, code=None, text=None, modifiers=0):
        base = {'key': key, 'code': code or key, 'modifiers': modifiers}
        if text:
            base['text'] = text
        await self.call('Input.dispatchKeyEvent', {'type': 'keyDown', **base}, session=self.sid)
        await self.call('Input.dispatchKeyEvent', {'type': 'keyUp', **base}, session=self.sid)

    async def close(self):
        self.closed = True
        try:
            await self.call('Target.closeTarget', {'targetId': self.tid}, timeout=10)
            if self.ctx:
                await self.call('Target.disposeBrowserContext', {'browserContextId': self.ctx}, timeout=20)
        finally:
            await self.bws.close()


async def open_page(url, width=1500, height=950, dark=False, mobile=False, own=False, beside=None, start=False, scale=1, proxy=None, store=None, init=''):
    """A tab with the page in it. own: storage of its own; beside: the storage of that page. PyLAB opens without its Start
    page unless start says that it is to be there, as it is for a visitor. proxy: 'host:port' of one that all of this tab's
    traffic goes through, loopback too (with own). store: {name: value} set in PyLAB's settings at every load.
    init: a script that every document runs before its own."""
    ver = json.load(urllib.request.urlopen(f'http://127.0.0.1:{CDP}/json/version'))
    bws = await websockets.connect(ver['webSocketDebuggerUrl'], max_size=400 * 1024 * 1024)
    page = Page(bws)
    asyncio.create_task(page.pump())
    where = {'url': 'about:blank'}
    if own:
        through = {'proxyServer': f'http://{proxy}', 'proxyBypassList': '<-loopback>'} if proxy else {}
        page.ctx = (await page.call('Target.createBrowserContext', through))['result']['browserContextId']
        where['browserContextId'] = page.ctx
    elif beside is not None and beside.ctx:
        where['browserContextId'] = beside.ctx
    page.tid = (await page.call('Target.createTarget', where))['result']['targetId']
    page.sid = (await page.call('Target.attachToTarget', {'targetId': page.tid, 'flatten': True}))['result']['sessionId']
    for m in ('Runtime.enable', 'Page.enable', 'Network.enable'):
        await page.call(m, session=page.sid)
    await page.call('Network.setCacheDisabled', {'cacheDisabled': True}, session=page.sid)
    await page.call('Emulation.setDeviceMetricsOverride', {'width': width, 'height': height, 'deviceScaleFactor': scale, 'mobile': mobile}, session=page.sid)
    if mobile:
        await page.call('Emulation.setTouchEmulationEnabled', {'enabled': True, 'maxTouchPoints': 5}, session=page.sid)
    theme = 'dark' if dark else 'light'
    kept = f"localStorage.setItem('kvot-theme','{theme}');" + ('' if start else "localStorage.setItem('pylab.startPage','false');")
    kept += ''.join(f'localStorage.setItem({json.dumps("pylab." + k)},{json.dumps(json.dumps(v))});' for k, v in (store or {}).items())
    await page.call('Page.addScriptToEvaluateOnNewDocument', {'source': f"try{{{kept}}}catch(e){{}}"}, session=page.sid)
    if init:
        await page.call('Page.addScriptToEvaluateOnNewDocument', {'source': init}, session=page.sid)
    await page.call('Page.navigate', {'url': url}, session=page.sid)
    return page


def changed_worker(js):
    """A script for a document's beginning (open_page's init): the engine's worker is made of its file's text as js, an
    expression of `text`, changes it; once the page has window.CHANGED = false, of the file as it is. (Every browser does
    this. Another answer for an address, Fetch.fulfillRequest, does not reach a worker in all of them.)"""
    return """(() => {
  const Plain = window.Worker, change = """ + json.dumps('return ' + js) + """;
  window.CHANGED = true;
  window.Worker = class extends Plain {
    constructor(url, o) {
      const at = new URL(url, location.href).href;
      super(!window.CHANGED ? at : URL.createObjectURL(new Blob([`(async () => {
        const at = ${JSON.stringify(at)}, early = [], hold = (e) => { e.stopImmediatePropagation(); early.push(e.data); };
        self.addEventListener('message', hold);
        const text = new Function('text', ${JSON.stringify(change)})(await (await fetch(at)).text());
        await import(URL.createObjectURL(new Blob([text.replaceAll('import.meta.url', JSON.stringify(at)).replaceAll('./pylab-store.mjs', new URL('pylab-store.mjs', at).href)], { type: 'text/javascript' })));
        self.removeEventListener('message', hold);
        for (const data of early) self.dispatchEvent(new MessageEvent('message', { data }));
      })();`], { type: 'text/javascript' })), o);
    }
  };
})();"""


async def until(page, expr, secs=30):
    """The value of expr as soon as that counts as true, asked for ten times a second; None when it did not in time,
    which is said: a wait in vain takes long, and what is checked after it may not be what the test means. A question put
    just as the page is changed for another may never be answered: it is put again."""
    for _ in range(int(secs * 10)):
        try:
            v = await page.ev(expr, timeout=40)
        except TimeoutError as e:
            print(f'      {e}: asked again')
            continue
        if v == {}:
            raise TypeError(f'an element does not come over from the page, only {{}}: ask for !!(...) in {expr[:200]}')
        if v and not (isinstance(v, str) and v.startswith('EXCEPTION')):
            return v
        await asyncio.sleep(0.1)
    print(f'      waited {secs} s in vain for {expr[:200]}')
    return None


async def wait_engine(page, seconds=240):
    """Wait until the Python engine is ready or has failed; return its state."""
    st = None
    for _ in range(int(seconds * 2)):
        st = await page.ev('window.PL && PL.engine && PL.engine.state')
        if st in ('ready', 'error'):
            break
        await asyncio.sleep(0.5)
    if st != 'ready':
        said = await page.ev("window.PL && PL.app ? [PL.app.stateEl, PL.app.statusText, PL.app.cmd.out].map((e) => e.textContent.slice(-400)).join(' / ') : document.body.innerText.slice(0, 200)")
        print(f'      the engine did not start; the page says: {said!r}')
    return st


class Checks:
    """ok/FAIL lines and a count, for a test's exit status."""

    def __init__(self):
        self.n = 0
        self.failed = []

    def __call__(self, label, got, want=True):
        self.n += 1
        ok = got == want
        print(f'{"ok  " if ok else "FAIL"}  {label}' + ('' if ok else f': {got!r} (expected {want!r})'))
        if not ok:
            self.failed.append(label)
        return ok

    def near(self, label, got, want, tol=1e-6):
        ok = isinstance(got, (int, float)) and isinstance(want, (int, float)) and abs(got - want) <= tol * max(1.0, abs(want))
        return self(label + f' ≈ {want}', True if ok else got, True if ok else want)

    def done(self):
        print(f'\n{self.n - len(self.failed)} of {self.n} checks passed')
        if self.failed:
            print('failed:', *self.failed, sep='\n  ')
        return 0 if not self.failed else 1


async def run_parts(parts, check, run=None):
    """A suite's parts (functions by name, or what run(name) makes of them): those named on the command line, or all;
    --jobs N of them side by side, as each has a tab and a storage of its own. A part that breaks off is a failed check,
    not the end of the others. The suite's exit status."""
    args = sys.argv[1:]
    jobs = 1
    if '--jobs' in args:
        k = args.index('--jobs')
        jobs = max(1, int(args[k + 1]))
        del args[k:k + 2]
    unknown = [a for a in args if a not in parts]
    if unknown:
        print(f'there is no {", ".join(unknown)}: the parts are {", ".join(parts)}')
        return 2
    gate = asyncio.Semaphore(jobs)

    async def one(name):
        async with gate:
            print(f'-- {name}', flush=True)
            mine = []
            OPENED.set(mine)
            try:
                await (run(name) if run else parts[name]())
            except Exception as e:  # noqa: BLE001
                check(f'{name}: ran to its end', f'{type(e).__name__}: {e}', 'no exception')
                for page in mine:   # (left open they would go on loading beside the parts that come after)
                    if not page.closed:
                        try:
                            await page.close()
                        except Exception as left:  # noqa: BLE001
                            print(f'      a page of {name} was not closed: {type(left).__name__}: {left}')
    await asyncio.gather(*(one(name) for name in args or parts))
    return check.done()
