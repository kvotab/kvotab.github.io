"""A small Chrome DevTools Protocol driver for the smui.html tests.

    page = await open_page(url)          # a new tab, cache off, light theme
    await wait_engine(page)              # until SM.engine is ready (or failed)
    value = await page.ev('js expression, may return a promise')
    await page.shot('file.png')
    await page.close()

    hand = Hand(page)                    # the mouse and the keys, as real input
    await hand.click((x, y), n=2)        # a double click; button='right'
    await hand.drag((x0, y0), (x1, y1))
    await hand.type('2,5'); await hand.key('Enter')

page.errors collects uncaught exceptions, page.console console errors and
warnings, and page.dialogs the browser's own boxes (its question before a
page with unsaved work is left, an alert): each is answered at once, so
that the page goes on, with yes (leave) unless page.accept_dialogs is False,
and after page.dialog_wait seconds where a test has the box stand a while,
as it does before a person answers. The ports come from SMUI_HTTP_PORT and SMUI_CDP_PORT (defaults
8791 and 9291); start the server on the repository root and headless Chrome
as ../../rb/tests/README.md shows, on those ports.
"""
import asyncio
import base64
import json
import os
import time
import urllib.request

import websockets

HTTP = int(os.environ.get('SMUI_HTTP_PORT', '8791'))
CDP = int(os.environ.get('SMUI_CDP_PORT', '9291'))
BASE = f'http://127.0.0.1:{HTTP}'
ENGINE = 'chrome'      # ('webkit' where test-webkit.py puts Safari's engine in its place)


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
        self.dialogs = []     # the browser's own boxes, as they opened: {'type': 'beforeunload', 'message': ...}
        self.accept_dialogs = True
        self.dialog_wait = 0

    async def call(self, method, params=None, session=None, timeout=120):
        self.n += 1
        i = self.n
        msg = {'id': i, 'method': method, 'params': params or {}}
        if session:
            msg['sessionId'] = session
        fut = asyncio.get_event_loop().create_future()
        self.pending[i] = fut
        await self.bws.send(json.dumps(msg))
        return await asyncio.wait_for(fut, timeout)

    async def pump(self):
        try:
            async for raw in self.bws:
                r = json.loads(raw)
                m = r.get('method')
                if m == 'Input.dragIntercepted':
                    self.drags.append(r['params'])
                elif m == 'Page.javascriptDialogOpening':
                    # (answered from a task of its own: the answer's reply comes through this loop)
                    self.dialogs.append({'type': r['params'].get('type'), 'message': r['params'].get('message', '')})
                    asyncio.create_task(self._answer())
                elif m == 'Runtime.exceptionThrown':
                    d = r['params']['exceptionDetails']
                    self.errors.append(str(d.get('exception', {}).get('description') or d.get('text', ''))[:600])
                elif m == 'Runtime.consoleAPICalled' and r['params'].get('type') in ('error', 'warning'):
                    self.console.append(' '.join(str(a.get('value', a.get('description', ''))) for a in r['params'].get('args', []))[:400])
                if 'id' in r and r['id'] in self.pending and not self.pending[r['id']].done():
                    self.pending[r['id']].set_result(r)
        except websockets.ConnectionClosed:
            pass

    async def _answer(self):
        try:
            if self.dialog_wait:
                await asyncio.sleep(self.dialog_wait)
            await self.call('Page.handleJavaScriptDialog', {'accept': self.accept_dialogs}, session=self.sid, timeout=10)
        except Exception:      # (the box is gone already)
            pass

    async def ev(self, expr, timeout=120):
        """Evaluate in the page; promises are awaited; the value comes back
        as JSON. An exception comes back as a string 'EXCEPTION: ...'."""
        r = await self.call('Runtime.evaluate', {'expression': expr, 'returnByValue': True, 'awaitPromise': True}, session=self.sid, timeout=timeout)
        res = r.get('result', {})
        if 'exceptionDetails' in res:
            return 'EXCEPTION: ' + str(res['exceptionDetails'].get('exception', {}).get('description', ''))[:600]
        return res.get('result', {}).get('value')

    async def reload(self, stays=None, limit=60):
        """The page loaded again, as by the browser's own button; back when the
        new page is there. stays: the browser asks and is told no; an expression
        that is true once the page that stays has had that."""
        await self.ev('window.__leaving = 1')
        try:
            await self.call('Page.reload', {}, session=self.sid, timeout=8)
        except asyncio.TimeoutError:
            pass             # (no answer while the browser's question stands)
        end = time.monotonic() + limit
        while await self.ev(stays or '!window.__leaving') is not True and time.monotonic() < end:
            await asyncio.sleep(0.05)

    async def drawn(self, report, n, only='true', limit=60):
        """Wait until n graphs of a report are drawn, `limit` seconds at most (one
        draws when it comes near the view, a while after the report is done).
        report: an expression; only: which of its graphs count, said of p."""
        await self.ev(f'''(async () => {{ for (let i = 0; i < {20 * limit}; i++) {{
          const rep = {report};
          if (!rep.body.classList.contains('is-running') && rep.plots.filter((p) => p.drawn && ({only})).length >= {n}) return;
          await new Promise((r) => setTimeout(r, 50)); }} }})()''', timeout=limit + 60)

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

    async def away(self):
        """The pointer out of the way, to the window's corner. Left where it was
        after a click, it opens and shuts the submenus of a menu that a test
        opens under it, sooner or later as the computer is busy or not."""
        await self.mouse('mouseMoved', 1, 1)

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
        try:
            await self.call('Target.closeTarget', {'targetId': self.tid}, timeout=10)
        finally:
            await self.bws.close()


class Hand:
    """The mouse and the keys as a person's: real input events, with the
    buttons held while a drag lasts, a second press that says it is one, and
    a moment for the page to answer each."""

    CTRL, META, SHIFT = 2, 4, 8

    def __init__(self, page):
        self.page = page

    async def _m(self, kind, x, y, n=0, buttons=0, mods=0, button='left'):
        await self.page.call('Input.dispatchMouseEvent', {'type': kind, 'x': x, 'y': y, 'button': button if n else 'none', 'buttons': buttons, 'clickCount': n, 'modifiers': mods}, session=self.page.sid)

    async def click(self, at, mods=0, n=1, button='left'):
        x, y = at
        await self._m('mouseMoved', x, y)
        for k in range(1, n + 1):
            await self._m('mousePressed', x, y, k, 2 if button == 'right' else 1, mods, button)
            await self._m('mouseReleased', x, y, k, 0, mods, button)
        await asyncio.sleep(0.03)

    async def drag(self, a, b, mods=0, steps=5, stay=0):
        await self._m('mouseMoved', *a)
        await self._m('mousePressed', *a, 1, 1, mods)
        for k in range(1, steps + 1):
            await self._m('mouseMoved', a[0] + (b[0] - a[0]) * k / steps, a[1] + (b[1] - a[1]) * k / steps, 0, 1, mods)
        if stay:
            await asyncio.sleep(stay)
        await self._m('mouseReleased', *b, 1, 0, mods)
        await asyncio.sleep(0.04)

    async def key(self, key, mods=0, command=None, code=None, vk=0):
        base = {'key': key, 'code': code or key, 'modifiers': mods, 'windowsVirtualKeyCode': vk}
        if len(key) == 1 and not mods & (self.CTRL | self.META):
            base['text'] = key
        if key == 'Enter' and not mods:
            base['text'] = '\r'
        if command:
            base['commands'] = [command]
        await self.page.call('Input.dispatchKeyEvent', {'type': 'keyDown', **base}, session=self.page.sid)
        base.pop('text', None)
        base.pop('commands', None)
        await self.page.call('Input.dispatchKeyEvent', {'type': 'keyUp', **base}, session=self.page.sid)

    async def type(self, text):
        for ch in text:
            await self.key(ch)


async def open_page(url, width=1500, height=950, dark=False):
    ver = json.load(urllib.request.urlopen(f'http://127.0.0.1:{CDP}/json/version'))
    bws = await websockets.connect(ver['webSocketDebuggerUrl'], max_size=400 * 1024 * 1024)
    page = Page(bws)
    asyncio.create_task(page.pump())
    page.tid = (await page.call('Target.createTarget', {'url': 'about:blank'}))['result']['targetId']
    page.sid = (await page.call('Target.attachToTarget', {'targetId': page.tid, 'flatten': True}))['result']['sessionId']
    for m in ('Runtime.enable', 'Page.enable', 'Network.enable'):
        await page.call(m, session=page.sid)
    await page.call('Network.setCacheDisabled', {'cacheDisabled': True}, session=page.sid)
    await page.call('Emulation.setDeviceMetricsOverride', {'width': width, 'height': height, 'deviceScaleFactor': 1, 'mobile': False}, session=page.sid)
    theme = 'dark' if dark else 'light'
    await page.call('Page.addScriptToEvaluateOnNewDocument', {'source': f"try{{localStorage.setItem('kvot-theme','{theme}')}}catch(e){{}}"}, session=page.sid)
    await page.call('Page.navigate', {'url': url}, session=page.sid)
    return page


async def wait_engine(page, seconds=240):
    """Wait until the Python engine is ready or has failed; return its state."""
    st = None
    for _ in range(int(seconds * 2)):
        st = await page.ev('window.SM && SM.engine && SM.engine.state')
        if st in ('ready', 'error'):
            return st
        await asyncio.sleep(0.5)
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


# A file on the disk, and the browser's file dialog that gives it to the page:
# __opfs(name, what), __rm(name), __picker(file, or null: closed without one),
# and __asked, what the page asked for. Chrome gives a page a handle: here a real
# one, to a file of the browser's private file system. Safari has no such dialog
# for a page: the page's own field for files is given the file.
DISK = r'''
window.__handles = typeof window.showOpenFilePicker === 'function';
window.__opfs = async (name, what) => {
  if (!__handles) return new File([what], name);
  const dir = await navigator.storage.getDirectory(), h = await dir.getFileHandle(name, { create: true }), w = await h.createWritable();
  await w.write(what); await w.close(); return h;
};
window.__rm = async (name) => { if (!__handles) return false; const dir = await navigator.storage.getDirectory(); try { await dir.removeEntry(name); return true; } catch (e) { return false; } };
window.__click = HTMLInputElement.prototype.click;
window.__picker = (h) => {
  window.__asked = [];
  if (__handles) window.showOpenFilePicker = async (o) => { __asked.push({ multiple: o.multiple, accept: Object.values(o.types[0].accept)[0] }); if (!h) throw new DOMException('closed', 'AbortError'); return [h]; };
  else HTMLInputElement.prototype.click = function () {
    if (this.type !== 'file') return __click.call(this);
    __asked.push({ multiple: this.multiple, accept: this.accept.split(',') });
    if (!h) return;
    const dt = new DataTransfer(); dt.items.add(h); this.files = dt.files; this.dispatchEvent(new Event('change', { bubbles: true }));
  };
};
'''


# The JavaScript every test uses: open a report and wait for it.
OPEN_REPORT = '''
(async (platform, roles, options) => {
  const t = SM.app.current; const P = SM.platforms.get(platform);
  const ids = {};
  for (const [k, names] of Object.entries(roles)) ids[k] = names.map(n => { const c = t.col(n); if (!c) throw new Error('no column ' + n); return c.id; });
  const rep = SM.app.openReport(P, { roles: ids, options: options || {} }, t);
  await new Promise(res => rep.on('done', res));
  return {
    title: rep.title,
    outlines: [...rep.body.querySelectorAll('.sm-ob-head h2, .sm-ob-head h3, .sm-ob-head h4')].map(h => h.textContent),
    errors: [...rep.body.querySelectorAll('.sm-ob-error')].map(e => e.textContent.slice(0, 500)),
    warnings: [...rep.body.querySelectorAll('.sm-ob-warn')].map(e => e.textContent.slice(0, 300)),
    plots: rep.plots.length,
  };
})
'''


def open_report_js(platform, roles, options=None):
    return f'({OPEN_REPORT})({json.dumps(platform)}, {json.dumps(roles)}, {json.dumps(options or {})})'


# The rows of the report table under an outline titled `title` (the first
# match), as lists of cell texts, header first.
TABLE_UNDER = '''
((title, n) => {
  const rep = SM.app.reports[SM.app.reports.length - 1];
  const heads = [...rep.body.querySelectorAll('.sm-ob-head')].filter(h => h.textContent.trim() === title);
  if (!heads.length) return null;
  const body = heads[0].parentElement.querySelector(':scope > .sm-ob-body');
  const t = body.querySelectorAll('table.sm-rt, table.sm-kv')[n || 0];
  if (!t) return null;
  return [...t.querySelectorAll('tr')].map(tr => [...tr.children].map(c => c.textContent.trim()));
})
'''


def table_under_js(title, n=0):
    return f'({TABLE_UNDER})({json.dumps(title)}, {n})'
