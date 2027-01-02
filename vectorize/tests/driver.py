"""Chrome, for test-ui.py: a tab for each part of the test, with storage
of its own, a real mouse, real keys and real fingers over the DevTools
protocol, and stand-ins for the clipboard, the printer and the saving of
files, so that nothing of the test's reaches the real ones.

Nothing is given a length of time to happen in. The page says on the drawing
itself whether it is still tracing (aria-busy on the SVG), and everything else
is asked for until it is so: at once where it is, and for LIMIT seconds at the
most.
"""
import asyncio
import base64
import json
import os
import time
import urllib.request

import websockets

HTTP = int(os.environ.get('VZ_HTTP_PORT', '8861'))
CDP = int(os.environ.get('VZ_CDP_PORT', '9361'))
SITE = os.environ.get('VZ_SITE') or f'http://127.0.0.1:{HTTP}/'   # or a copy of it, at an address of its own
URL = SITE + 'vectorize.html'
LIMIT = float(os.environ.get('VZ_WAIT', '40'))
ASK = 0.04
# To try the waits: the page's own thread slowed so many times (VZ_SLOW), and
# so many milliseconds added to every request (VZ_LAG).
SLOW = float(os.environ.get('VZ_SLOW', '0'))
LAG = float(os.environ.get('VZ_LAG', '0'))

ALT, CTRL, META, SHIFT = 1, 2, 4, 8
KEYS = {
    'Enter': (13, 'Enter', '\r'), 'Escape': (27, 'Escape', None), 'Tab': (9, 'Tab', None), ' ': (32, 'Space', ' '),
    'ArrowLeft': (37, 'ArrowLeft', None), 'ArrowUp': (38, 'ArrowUp', None), 'ArrowRight': (39, 'ArrowRight', None),
    'ArrowDown': (40, 'ArrowDown', None), 'Home': (36, 'Home', None), 'End': (35, 'End', None),
    '[': (219, 'BracketLeft', '['), ']': (221, 'BracketRight', ']'), '+': (187, 'Equal', '+'), '-': (189, 'Minus', '-'), ',': (188, 'Comma', ','),
}

# What every page of the test starts with.
STANDINS = r"""
(() => {
  // Each file saved: its name, its type and its bytes.
  window.__saved = [];
  const click = HTMLAnchorElement.prototype.click;
  HTMLAnchorElement.prototype.click = function () {
    if (!this.download) { click.call(this); return; }
    const name = this.download;
    window.__saved.push(fetch(this.href).then(r => r.blob()).then(async b => ({ name, type: b.type, bytes: new Uint8Array(await b.arrayBuffer()) })));
  };
  // The clipboard: what was written, by type, and what reading gives.
  window.__clip = { wrote: [], refuse: false, holds: null };
  const C = navigator.clipboard && Object.getPrototypeOf(navigator.clipboard), no = () => Promise.reject(new DOMException('Not allowed.', 'NotAllowedError'));
  if (C) {
    C.writeText = async (t) => { if (__clip.refuse) return no(); __clip.wrote.push({ 'text/plain': new Blob([t], { type: 'text/plain' }) }); };
    C.write = async (items) => { if (__clip.refuse) return no(); const out = {}; for (const t of items[0].types) out[t] = await items[0].getType(t); __clip.wrote.push(out); };
    C.read = async () => (__clip.holds ? __clip.holds : no());
    C.readText = no;
  }
  window.__prints = 0;
  window.print = () => { window.__prints++; };
  // The workers the page starts, the latest last, and what they are sent; the
  // threshold the last drawing's worker found by itself. The next run is lost
  // on its way where __lose says so: one that never ends.
  window.__workers = [];
  window.__sent = [];
  window.__lose = false;
  window.__auto = null;
  const W = window.Worker;
  window.Worker = class extends W {
    constructor(...a) { if (window.__noWorker) throw new Error('No worker.'); super(...a); window.__workers.push(this); this.addEventListener('message', e => { if (e.data.type === 'result') window.__auto = e.data.auto; }); }
    postMessage(m, t) {
      window.__sent.push(m.type === 'run' ? m : { type: m.type });
      if (window.__lose && m.type === 'run') window.__lose = false; else super.postMessage(m, t);
    }
  };

  const id = (n) => document.getElementById('vz-' + n), text = (n) => id(n).textContent.replace(/\s+/g, ' ').trim();
  const hold = (p, x, y) => p.isPointInFill(new DOMPoint(x, y));
  const T = window.__t = {
    id, text,
    shown: (s) => { const e = typeof s === 'string' ? document.querySelector(s) : s; return !!e && e.checkVisibility({ visibilityProperty: true }); },
    way: () => document.querySelector('input[name=vz-ink]:checked').value,
    done: () => !id('svg').hasAttribute('aria-busy'),
    /* Where the point (x, y) of what is traced is in the window. */
    at: (x, y) => { const m = id('svg').getScreenCTM(); return [x * m.a + m.e, y * m.d + m.f]; },
    /* Whether the drawing's ink is at (x, y), and in colour which colour is. */
    ink: (x, y) => hold(id('path'), x, y),
    colour: (x, y) => { for (const p of [id('path'), ...[...id('layers').children].reverse()]) if (p.getAttribute('fill') !== 'none' && hold(p, x, y)) return p.getAttribute('fill'); return ''; },
    /* All of the drawing, as path data. */
    d: () => [...id('layers').children, id('path')].map(p => p.getAttribute('d')).join('|'),
    outlines: () => (T.d().match(/M/g) || []).length,
    state: () => ({
      preset: id('preset').value, way: T.way(), status: text('status'), error: id('status').classList.contains('vz-error'),
      offer: T.shown('#vz-offer') ? text('offer-text') : '', acts: T.shown('#vz-offer') ? [...id('offer-acts').children].map(b => b.textContent) : [],
      edits: T.shown('#vz-edits') ? text('edits-text') : '', source: T.shown('#vz-source-row') ? text('source') : '', stats: text('stats'),
      tool: document.querySelector('#vz-tools [aria-pressed=true]').dataset.tool, undo: !id('undo').disabled, redo: !id('redo').disabled,
    }),
    /* A place to press the element at: its middle, where nothing is over it. */
    spot: (s) => {
      const e = document.querySelector(s);
      if (!T.shown(e) || e.disabled) return null;
      e.scrollIntoView({ block: 'nearest', inline: 'nearest' });
      const r = e.getBoundingClientRect(), x = r.x + r.width / 2, y = r.y + r.height / 2, on = document.elementFromPoint(x, y);
      return on && (e.contains(on) || on.contains(e) && on.tagName === 'LABEL') ? [x, y] : null;
    },
    set: (n, v, ...events) => { const e = id(n); if (e.type === 'checkbox') e.checked = v; else e.value = v; for (const t of events.length ? events : ['input', 'change']) e.dispatchEvent(new Event(t, { bubbles: true })); },
    picture: async (name, w, h, paint, type = 'image/png') => {
      const c = document.createElement('canvas'); c.width = w; c.height = h; paint(c.getContext('2d'), w, h);
      return new File([await new Promise(r => c.toBlob(r, type, 0.9))], name, { type });
    },
    drop: (files, on = '#vz') => {
      const dt = new DataTransfer();
      for (const f of files) dt.items.add(f);
      for (const t of ['dragenter', 'dragover', 'drop']) document.querySelector(on).dispatchEvent(new DragEvent(t, { dataTransfer: dt, bubbles: true, cancelable: true }));
    },
    pasted: (dt, on = document.body) => on.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true })),
    /* What is kept of the last picture. */
    kept: () => new Promise((resolve) => {
      const q = indexedDB.open('vectorize', 1);
      q.onupgradeneeded = () => q.result.createObjectStore('work');
      q.onerror = () => resolve(null);
      q.onsuccess = () => { const db = q.result, g = db.transaction('work').objectStore('work').get('last'); g.onsuccess = () => { db.close(); resolve(g.result || null); }; g.onerror = () => { db.close(); resolve(null); }; };
    }),
  };
})();
"""

WHOLE = "document.readyState === 'complete' && !!window.__t && !!document.querySelector('.kvot-info-slot[data-info-key=save] button') && __t.done()"


class Browser:
    """The browser, by one connection; each tab is a session of it."""

    def __init__(self):
        self.n = 0
        self.waiting = {}
        self.pages = {}

    async def start(self):
        v = json.loads(urllib.request.urlopen(f'http://127.0.0.1:{CDP}/json/version', timeout=20).read())
        self.ws = await websockets.connect(v['webSocketDebuggerUrl'], max_size=2 ** 28, ping_interval=None)
        self.reader = asyncio.create_task(self.pump())
        return self

    async def pump(self):
        async for raw in self.ws:
            m = json.loads(raw)
            if 'id' in m:
                fut = self.waiting.pop(m['id'], None)
                if fut and not fut.done():
                    fut.set_result(m)
            elif m.get('sessionId') in self.pages:
                self.pages[m['sessionId']].heard(m)

    async def call(self, method, params=None, session=None):
        self.n += 1
        fut = asyncio.get_running_loop().create_future()
        self.waiting[self.n] = fut
        msg = {'id': self.n, 'method': method, 'params': params or {}}
        if session:
            msg['sessionId'] = session
        await self.ws.send(json.dumps(msg))
        m = await asyncio.wait_for(fut, 180)
        if 'error' in m:
            raise RuntimeError(f"{method}: {m['error']}")
        return m['result']

    async def close(self):
        self.reader.cancel()
        await self.ws.close()


class Never(Exception):
    """What a part cannot go on without did not come."""


class Page:
    """One tab, with storage of its own, and the checks made in it."""

    turns = True    # the sheet of paper is laid the way the page asks for
    hovers = True   # what the mouse is over is :hover

    def __init__(self, browser, name):
        self.browser = browser
        self.name = name
        self.lines, self.passed, self.failed = [], 0, []
        self.errors, self.boxes = [], 0

    def check(self, label, got, want=True):
        ok = got == want
        if ok:
            self.passed += 1
        else:
            self.failed.append(f'{self.name}: {label}')
        self.lines.append(f'{"ok    " if ok else "FAIL  "}{label}' + ('' if ok else f': {got!r}, not {want!r}'))
        return ok

    def heard(self, m):
        kind, p = m.get('method'), m.get('params', {})
        if kind == 'Runtime.exceptionThrown':
            d = p['exceptionDetails']
            self.errors.append((d.get('exception') or {}).get('description') or d.get('text', ''))
        elif kind == 'Runtime.consoleAPICalled' and p['type'] in ('error', 'warning', 'assert'):
            self.errors.append(' '.join(str(a.get('value', a.get('description', ''))) for a in p['args']))
        elif kind == 'Page.javascriptDialogOpening':
            self.boxes += 1
            asyncio.create_task(self.call('Page.handleJavaScriptDialog', {'accept': False}))

    async def call(self, method, params=None):
        return await self.browser.call(method, params, self.session)

    async def open(self, width=1400, height=900, phone=False, dark=False, first='', ratio=1):
        """The page on a first visit; first is JavaScript run before the page's own."""
        self.context = (await self.browser.call('Target.createBrowserContext'))['browserContextId']
        self.target = (await self.browser.call('Target.createTarget', {'url': 'about:blank', 'browserContextId': self.context, 'width': width, 'height': height}))['targetId']
        self.session = (await self.browser.call('Target.attachToTarget', {'targetId': self.target, 'flatten': True}))['sessionId']
        self.browser.pages[self.session] = self
        for m in ('Runtime.enable', 'Page.enable', 'Network.enable'):
            await self.call(m)
        await self.call('Network.setCacheDisabled', {'cacheDisabled': True})
        await self.call('Emulation.setFocusEmulationEnabled', {'enabled': True})
        await self.call('Emulation.setEmulatedMedia', {'features': [{'name': 'prefers-color-scheme', 'value': 'dark' if dark else 'light'}]})
        if SLOW:
            await self.call('Emulation.setCPUThrottlingRate', {'rate': SLOW})
        if LAG:
            await self.call('Network.emulateNetworkConditions', {'offline': False, 'latency': LAG, 'downloadThroughput': -1, 'uploadThroughput': -1})
        self.script = (await self.call('Page.addScriptToEvaluateOnNewDocument', {'source': STANDINS + first}))['identifier']
        await self.call('Emulation.setDeviceMetricsOverride', {'width': width, 'height': height, 'deviceScaleFactor': ratio, 'mobile': phone})
        await self.call('Emulation.setTouchEmulationEnabled', {'enabled': phone, 'maxTouchPoints': 5})
        await self.go()
        return self

    async def go(self):
        await self.call('Page.navigate', {'url': URL})
        await self.need(WHOLE, 'the page')

    async def reload(self):
        await self.ev('window.__old = true, 1')
        await self.call('Page.reload')
        await self.need('!window.__old && ' + WHOLE, 'the page, loaded again')

    async def size(self, width, height, phone=False, ratio=1):
        await self.call('Emulation.setDeviceMetricsOverride', {'width': width, 'height': height, 'deviceScaleFactor': ratio, 'mobile': phone})
        await self.until(f'innerWidth === {width}')
        await self.frames()

    async def close(self):
        self.browser.pages.pop(self.session, None)
        await self.browser.call('Target.disposeBrowserContext', {'browserContextId': self.context})

    # ── Asking ──────────────────────────────────────────────────────────────

    async def ev(self, expr):
        r = await self.call('Runtime.evaluate', {'expression': expr, 'awaitPromise': True, 'returnByValue': True, 'userGesture': True})
        if 'exceptionDetails' in r:
            d = r['exceptionDetails']
            raise RuntimeError('in the page: ' + str((d.get('exception') or {}).get('description') or d)[:700] + '\n  asked: ' + expr[:300])
        return r['result'].get('value')

    async def until(self, expr, want=True, limit=None):
        """Asked until it is what is wanted: a value, or a function that says so. What it was last."""
        end = time.monotonic() + (limit or LIMIT)
        while True:
            try:
                got = await self.ev(expr)
            except RuntimeError as e:   # a page on its way out, or one not there yet
                got = str(e)
            if (want(got) if callable(want) else got == want) or time.monotonic() > end:
                return got
            await asyncio.sleep(ASK)

    async def need(self, expr, what, want=True):
        got = await self.until(expr, want)
        if not (want(got) if callable(want) else got == want):
            raise Never(f'{what} never came: {str(got)[:300]}')
        return got

    async def frames(self, n=2):
        """So many frames drawn: what the page puts off to its next one is done."""
        await self.ev(f'new Promise(r => {{ let n = {n}; const f = () => (n-- > 0 ? requestAnimationFrame(f) : r(1)); f(); }})')

    async def done(self):
        """All that was asked for has been traced, and drawn."""
        await self.need('__t.done()', 'the drawing')
        await self.frames()

    async def state(self):
        return await self.ev('__t.state()')

    async def ink(self, *points):
        return [await self.ev(f'__t.ink({x}, {y})') for x, y in points]

    async def seen(self, *points, of='window'):
        """The colours on the screen at these points: of the window, or with of='picture' of what is traced."""
        if of == 'picture':
            points = [await self.ev(f'__t.at({x}, {y})') for x, y in points]
        await self.frames()
        shot = await self.shot()
        return await self.ev("""(async (b, points) => {
          const bmp = await createImageBitmap(await (await fetch('data:image/png;base64,' + b)).blob()), k = bmp.width / innerWidth;
          const g = new OffscreenCanvas(bmp.width, bmp.height).getContext('2d'); g.drawImage(bmp, 0, 0);
          return points.map(([x, y]) => '#' + [...g.getImageData(Math.floor(x * k), Math.floor(y * k), 1, 1).data.slice(0, 3)].map(v => v.toString(16).padStart(2, '0')).join('')); })""" + f"('{shot}', {json.dumps(points)})")

    async def shot(self):
        """What is on the screen: a PNG, in base64."""
        return (await self.call('Page.captureScreenshot', {'format': 'png'}))['data']

    async def printed(self):
        """What the browser prints: a PDF."""
        return base64.b64decode((await self.call('Page.printToPDF', {'preferCSSPageSize': True}))['data'])

    async def saved(self, press=None):
        """The file that is saved when press, a selector, is pressed: { name, type, bytes }."""
        n = await self.ev('__saved.length')
        if press:
            await self.press(press)
        await self.need(f'__saved.length > {n}', 'the file')
        f = await self.ev(f"(async () => {{ const f = await __saved[{n}]; let s = ''; for (let i = 0; i < f.bytes.length; i += 32768) s += String.fromCharCode(...f.bytes.subarray(i, i + 32768)); return {{ name: f.name, type: f.type, bytes: btoa(s) }}; }})()")
        f['bytes'] = base64.b64decode(f['bytes'])
        return f

    # ── The mouse, the keys, the fingers ────────────────────────────────────

    async def mouse(self, kind, x, y, buttons=0, button='left', count=1, mods=0):
        await self.call('Input.dispatchMouseEvent', {'type': kind, 'x': x, 'y': y, 'button': button if kind != 'mouseMoved' or buttons else 'none', 'buttons': buttons, 'clickCount': count, 'modifiers': mods})

    async def click(self, x, y, mods=0, count=1):
        await self.mouse('mouseMoved', x, y, mods=mods)
        for k in range(1, count + 1):
            await self.mouse('mousePressed', x, y, 1, count=k, mods=mods)
            await self.mouse('mouseReleased', x, y, count=k, mods=mods)

    async def press(self, sel, mods=0):
        """The element pressed by the mouse, when it can be."""
        x, y = await self.need(f'__t.spot({json.dumps(sel)})', f'{sel}, to press', lambda v: isinstance(v, list))
        await self.click(x, y, mods)

    async def drag(self, *points, steps=8, mods=0, button='left', let_go=True):
        b = {'left': 1, 'middle': 4}[button]
        await self.mouse('mouseMoved', *points[0], mods=mods)
        await self.mouse('mousePressed', *points[0], b, button, mods=mods)
        for p, q in zip(points, points[1:]):
            for k in range(1, steps + 1):
                await self.mouse('mouseMoved', p[0] + (q[0] - p[0]) * k / steps, p[1] + (q[1] - p[1]) * k / steps, b, button, mods=mods)
        if let_go:
            await self.mouse('mouseReleased', *points[-1], 0, button, mods=mods)

    async def wheel(self, x, y, by):
        await self.call('Input.dispatchMouseEvent', {'type': 'mouseWheel', 'x': x, 'y': y, 'deltaX': 0, 'deltaY': by})

    async def on(self, *points):
        """Where these points of what is traced are in the window, once it is drawn as it is now."""
        await self.frames(1)
        return [await self.ev(f'__t.at({x}, {y})') for x, y in points]

    async def key(self, key, mods=0, down=True, up=True):
        vk, code, text = KEYS.get(key) or (ord(key.upper()), ('Digit' if key.isdigit() else 'Key') + key.upper(), key)
        p = {'key': key, 'code': code, 'modifiers': mods, 'windowsVirtualKeyCode': vk}
        if down:
            await self.call('Input.dispatchKeyEvent', dict(p, type='keyDown' if text and not mods & ~SHIFT else 'rawKeyDown', **({'text': text} if text and not mods & ~SHIFT else {})))
        if up:
            await self.call('Input.dispatchKeyEvent', dict(p, type='keyUp'))

    async def type(self, text):
        """Text put in at once, as by the clipboard or a phone's keyboard."""
        await self.call('Input.insertText', {'text': text})

    async def keys(self, text):
        """Text typed key by key."""
        for k in text:
            await self.key(k)

    async def touch(self, kind, *points):
        await self.call('Input.dispatchTouchEvent', {'type': kind, 'touchPoints': [{'x': x, 'y': y, 'id': i} for i, (x, y) in enumerate(points)]})

    async def tap(self, x, y):
        await self.touch('touchStart', (x, y))
        await self.touch('touchEnd')

    async def set(self, name, value, *events):
        """A setting's element given a value, as by hand."""
        await self.ev(f'__t.set({json.dumps(name)}, {json.dumps(value)}, ...{json.dumps(events)}), 1')

    async def menu(self, button, menu):
        """A menu opened by its button, and in its place."""
        await self.press(button)
        await self.need(f"document.querySelector({json.dumps(menu)}).matches(':popover-open.vz-menu-placed')", f'the menu {menu}')

    async def way(self, name):
        """What is traced, chosen."""
        await self.press(f'input[name=vz-ink][value={name}]')
        await self.done()

    # ── Pictures ────────────────────────────────────────────────────────────

    async def opened(self, name):
        """The picture of that name open, and traced."""
        await self.need(f"__t.text('source').startsWith({json.dumps(name + ' —')})", f'the picture {name}')
        await self.done()

    async def sample(self, which):
        """One of the page's samples, by the link on the empty page or else by the menu."""
        await self.ev("__t.id('source').textContent = '', 1")
        if await self.ev("__t.shown('#vz-empty')"):
            await self.press(f'.vz-empty [data-sample={which}]')
        else:
            await self.menu('[popovertarget=vz-sample-menu]', '#vz-sample-menu')
            await self.press(f'#vz-sample-menu [data-sample={which}]')
        await self.opened(f'sample-{which}')

    async def drop(self, *files, wait=True):
        """Files dropped on the page, each (name, width, height, how it is painted: JavaScript with g, w and h)."""
        await self.ev("__t.id('source').textContent = '', 1")
        made = ', '.join(f'await __t.picture({json.dumps(n)}, {w}, {h}, (g, w, h) => {{ {paint} }})' for n, w, h, paint in files)
        await self.ev(f'(async () => {{ __t.drop([{made}]); }})()')
        if wait:
            await self.opened(files[0][0].rsplit('.', 1)[0])
