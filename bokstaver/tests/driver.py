"""A page of a headless Chrome, driven as a child with a pencil would: real
presses, real strokes of a pen, and nothing given a length of time to happen
in.

Each Page is a tab in a browser context of its own, so that what one keeps in
localStorage no other sees, and several can be at work at once. Whatever is
waited for is asked for until it is so (when), and a press waits for its target
to be there, to stand still, and to be what the point reaches. What is still
not so after WAIT seconds is an error that says what was waited for.

The page's clock runs FAST times as fast as the one on the wall, so that the
pen that shows how a letter is written does not take all day. It can be made to
stand still (__hold in the page), and then what the page shows only for a moment
is there for as long as the test needs, however busy the computer is.

Printing and the share sheet are stand-ins: what was given to them is in the
page's __said, and so is every heading an exercise has shown.

It drives Safari's engine and Firefox as well, with pylab/tests/webkit.py or
pylab/tests/firefox.py listening where Chrome's debugging port would be. There
is no pencil in those, so its events are made in the page.
"""
import asyncio
import base64
import json
import os
import re
import urllib.request

import websockets

HTTP = int(os.environ.get('BK_HTTP_PORT', '8878'))
CDP = int(os.environ.get('BK_CDP_PORT', '9378'))
ORIGIN = f'http://127.0.0.1:{HTTP}'
URL = f'{ORIGIN}/bokstaver.html'
SHOTS = os.environ.get('BK_SHOTS')
WAIT = float(os.environ.get('BK_WAIT', '30'))
FAST = float(os.environ.get('BK_FAST', '5'))
SLOW = float(os.environ.get('BK_SLOW', '1'))        # a computer so many times slower; Chrome only
LONGEST = max(90, 3 * WAIT)                         # for the browser to answer at all

STAND_INS = r"""
(() => {
  // Every heading of the exercise as well, and every line that says that something was done: some stand there for the blink of an eye.
  const said = window.__said = { printed: [], shared: [], saved: [], heads: [], toasts: [] };
  const watch = (id, list) => { const e = document.getElementById(id); if (e) new MutationObserver(() => list.push(e.textContent)).observe(e, { childList: true, characterData: true, subtree: true }); };
  document.addEventListener('DOMContentLoaded', () => { watch('bk-say-head', said.heads); watch('bk-toast', said.toasts); });
  window.print = () => { const p = document.getElementById('bk-paper'); said.printed.push({ kind: p.dataset.kind, text: p.textContent, pictures: p.querySelectorAll('svg').length }); };
  try {
    Object.defineProperty(Navigator.prototype, 'share', { value: async o => { said.shared.push((o.files || []).map(f => [f.name, f.type, f.size])); }, configurable: true, writable: true });
    Object.defineProperty(Navigator.prototype, 'canShare', { value: () => true, configurable: true, writable: true });
  } catch (e) { /* as it is */ }
  const click = HTMLAnchorElement.prototype.click;
  HTMLAnchorElement.prototype.click = function () { if (this.download) { said.saved.push([this.download, this.href]); return; } click.call(this); };

  // The clock. __hold(ms) makes it stand still, that much further on; what rings meanwhile is kept until __go().
  const k = window.__fast = FAST, wall = performance.now.bind(performance), later = window.setTimeout.bind(window), never = window.clearTimeout.bind(window), due = new Map();
  let held = null, behind = 0;
  performance.now = () => held === null ? wall() * k - behind : held;
  window.setTimeout = (f, ms, ...a) => { const id = later(function ring() { if (held === null) f(...a); else due.set(id, ring); }, (ms || 0) / k); return id; };
  window.clearTimeout = id => { never(id); due.delete(id); };
  window.__hold = (ms = 0) => { held = performance.now() + ms; };
  window.__go = () => { if (held === null) return; behind = wall() * k - held; held = null; due.forEach((ring, id) => { due.delete(id); ring(); }); };

  /*
    How a letter is written in a box, as points in the window: { how } is
    'right', 'back' (every stroke from its other end), 'order' (the strokes the
    other way about), 'lift' (the pen lifted half way through the first),
    or a list of strokes in the letter's own units.
  */
  window.__pen = (ch, k, how = 'right', opt = {}) => {
    const s = BK.inspect().stage, pad = s.pad, cell = pad.cells[k], f = cell.f, box = pad.front.getBoundingClientRect(), g = s.glyph(ch) || BK_GLYPHS.sign(ch, s.style);
    let runs = Array.isArray(how) ? how.map(r => r.map(q => ({ x: q[0], y: q[1] }))) : g.strokes.map(r => r.points.filter((q, i) => i % 3 === 0 || i === r.points.length - 1).map(q => ({ x: q.x, y: q.y })));
    if (how === 'back') runs = runs.map(r => r.slice().reverse());
    if (how === 'order') runs = runs.reverse();
    if (how === 'lift') { const r = runs[0], m = r.length >> 1; runs = [r.slice(0, m + 1), r.slice(m), ...runs.slice(1)]; }
    const dx = opt.dx || 0, dy = opt.dy || 0, u = opt.size || 1;
    return runs.map(r => r.map(q => [box.left + f.left + (q.x * u + dx) * f.unit, box.top + f.base + (q.y * u + dy) * f.unit]));
  };
  /** A word on a row, one letter after another. Of each may be said how it is written, or { way, dy, size }. */
  window.__pens = (text, k, how = {}) => {
    const line = BK_DRAW.set(text, { style: BK.inspect().stage.style });
    return line.items.flatMap((i, n) => { const o = how[n] && !Array.isArray(how[n]) && typeof how[n] === 'object' ? how[n] : { way: how[n] }; return window.__pen(i.char, k, o.way || 'right', { ...o, dx: i.x + 6 }); });
  };
  /** How many pixels of the paper have a colour of the stylesheet, on the lower canvas or the upper: all, or those left of x. */
  window.__painted = (name, canvas, left) => {
    const p = BK.inspect().stage.pad, c = p[canvas], v = getComputedStyle(document.documentElement).getPropertyValue(name).trim(), want = [1, 3, 5].map(i => parseInt(v.slice(i, i + 2), 16));
    const d = c.getContext('2d').getImageData(0, 0, Math.max(1, Math.round((left === undefined ? p.w : left) * p.k)), c.height).data;
    let n = 0;
    for (let i = 0; i < d.length; i += 4) if (d[i + 3] > 250 && d[i] === want[0] && d[i + 1] === want[1] && d[i + 2] === want[2]) n++;
    return n;
  };
})();
"""

# A pencil for the engines that have none.
PENCIL = r"""((pts, down, up) => {
  const at = (q, on) => ({ clientX: q[0], clientY: q[1], bubbles: true, cancelable: true, composed: true, view: window, pointerId: 71, pointerType: 'pen', isPrimary: true, pressure: on ? .5 : 0, button: 0, buttons: on ? 1 : 0 });
  if (down) window.__under = document.elementFromPoint(pts[0][0], pts[0][1]) || document.body;
  // What the pen was put down on hears of it until it is lifted. If that is gone from the page by then, it is what lies there now.
  const to = q => (window.__under && window.__under.isConnected ? window.__under : document.elementFromPoint(q[0], q[1]) || document.body), held = down || window.__down, last = pts[pts.length - 1];
  if (down) to(pts[0]).dispatchEvent(new PointerEvent('pointerdown', at(pts[0], true)));
  for (const q of down ? pts.slice(1) : pts) to(q).dispatchEvent(new PointerEvent('pointermove', { ...at(q, held), button: -1 }));
  window.__down = held && !up;
  if (up) { to(last).dispatchEvent(new PointerEvent('pointerup', at(last, false))); window.__under = null; }
})"""

# A stroke that the system takes for something else in the middle of it: no browser can be told to do so, so its events are made in the page.
TAKEN = r"""(pts => {
  const f = BK.inspect().stage.pad.front, ev = (kind, q, on) => f.dispatchEvent(new PointerEvent(kind, { clientX: q[0], clientY: q[1], bubbles: true, cancelable: true, composed: true, view: window, pointerId: 72, pointerType: 'pen', isPrimary: true, pressure: on ? .5 : 0, button: kind === 'pointermove' ? -1 : 0, buttons: on ? 1 : 0 }));
  ev('pointerdown', pts[0], true);
  for (const q of pts.slice(1)) ev('pointermove', q, true);
  ev('pointercancel', pts[pts.length - 1], false);
})"""

KEYS = {'Enter': ('Enter', 13, '\r'), 'Escape': ('Escape', 27, None), 'Tab': ('Tab', 9, None), ' ': ('Space', 32, ' '),
        'ArrowLeft': ('ArrowLeft', 37, None), 'ArrowUp': ('ArrowUp', 38, None), 'ArrowRight': ('ArrowRight', 39, None), 'ArrowDown': ('ArrowDown', 40, None), 'Backspace': ('Backspace', 8, None)}


class Browser:
    """The connection to Chrome, shared by all the pages."""

    def __init__(self):
        self.n = 0
        self.pending = {}
        self.pages = {}

    async def open(self):
        for _ in range(5):
            try:
                v = json.loads(urllib.request.urlopen(f'http://127.0.0.1:{CDP}/json/version', timeout=20).read())
                break
            except OSError:
                await asyncio.sleep(1)
        else:
            raise SystemExit(f'no browser answers on port {CDP}')
        self.pencil = v['Browser'] not in ('WebKit', 'Firefox')     # else one is made in the page
        self.ws = await websockets.connect(v['webSocketDebuggerUrl'], max_size=2 ** 27, ping_interval=None)
        self.pump_task = asyncio.create_task(self.pump())
        return self

    async def pump(self):
        async for raw in self.ws:
            r = json.loads(raw)
            if 'id' in r:
                f = self.pending.pop(r['id'], None)
                if f and not f.done():
                    f.set_result(r)
                continue
            p = self.pages.get(r.get('sessionId'))
            if p:
                p.heard(r)

    def send(self, method, params=None, sid=None):
        self.n += 1
        msg = {'id': self.n, 'method': method, 'params': params or {}}
        if sid:
            msg['sessionId'] = sid
        f = asyncio.get_event_loop().create_future()
        self.pending[self.n] = f
        return f, self.ws.send(json.dumps(msg))

    async def call(self, method, params=None, sid=None, timeout=LONGEST):
        f, sent = self.send(method, params, sid)
        await sent
        r = await asyncio.wait_for(f, timeout)
        if 'error' in r:
            raise RuntimeError(f"{method}: {r['error'].get('message')}")
        return r.get('result', {})

    async def page(self, w=1180, h=746, touch=True, scale=1, **more):
        ctx = (await self.call('Target.createBrowserContext'))['browserContextId']
        tid = (await self.call('Target.createTarget', {'url': 'about:blank', 'browserContextId': ctx, 'width': 1280, 'height': 860}))['targetId']
        sid = (await self.call('Target.attachToTarget', {'targetId': tid, 'flatten': True}))['sessionId']
        p = Page(self, ctx, tid, sid)
        self.pages[sid] = p
        for d in ('Page', 'Runtime', 'Log', 'Network'):
            await p.call(f'{d}.enable')
        await p.call('Network.setCacheDisabled', {'cacheDisabled': True})
        await p.call('Page.addScriptToEvaluateOnNewDocument', {'source': STAND_INS.replace('FAST', str(more.get('fast', FAST)), 1)})
        await p.call('Emulation.setFocusEmulationEnabled', {'enabled': True})
        if SLOW > 1:
            await p.call('Emulation.setCPUThrottlingRate', {'rate': SLOW})
        await p.dark(False)
        await p.size(w, h, touch, scale)
        return p

    async def close(self):
        self.pump_task.cancel()
        await self.ws.close()


class Page:
    def __init__(self, browser, ctx, tid, sid):
        self.browser, self.ctx, self.tid, self.sid = browser, ctx, tid, sid
        self.errors = []
        self.boxes = 0
        self.kind = 'pen'
        self.url = URL      # where it finds the page

    def wrong(self, text):
        """What the browser told of as an error."""
        # Firefox says so of what a page was putting away for use without a connection when it was left. (test-offline.py has the worker.)
        if 'A ServiceWorker intercepted the request and encountered an unexpected error' not in text:
            self.errors.append(text[:600])

    def heard(self, r):
        m, q = r['method'], r['params']
        if m == 'Runtime.exceptionThrown':
            d = q['exceptionDetails']
            self.wrong(str(d.get('exception', {}).get('description') or d.get('text', '')))
        elif m == 'Runtime.consoleAPICalled' and q['type'] == 'error':
            self.wrong(' '.join(str(a.get('value', a.get('description', ''))) for a in q['args']))
        elif m == 'Log.entryAdded' and q['entry']['level'] == 'error':
            self.wrong(f"{q['entry']['text']} {q['entry'].get('url', '')}")
        elif m == 'Page.javascriptDialogOpening':
            self.boxes += 1
            asyncio.create_task(self.call('Page.handleJavaScriptDialog', {'accept': True}))

    def call(self, method, params=None, timeout=LONGEST):
        return self.browser.call(method, params, self.sid, timeout)

    async def faults(self, but=None):
        """What has gone wrong in the page; what was meant to go wrong has these words in it (a pattern) and is put aside.
        Safari's engine tells of an error with its next answer, so it is asked for one."""
        await self.ev('1')
        if but:
            self.errors[:] = [e for e in self.errors if not re.search(but, e)]
        return self.errors

    async def close(self):
        self.browser.pages.pop(self.sid, None)
        # Chrome shuts a context's pages with it. The stand-in for Safari's engine does not, and each keeps a process going.
        await self.browser.call('Target.closeTarget', {'targetId': self.tid})
        await self.browser.call('Target.disposeBrowserContext', {'browserContextId': self.ctx})

    # ── the window ───────────────────────────────────────────────────────

    async def size(self, w, h, touch=True, scale=1):
        await self.call('Emulation.setDeviceMetricsOverride', {'width': w, 'height': h, 'deviceScaleFactor': scale, 'mobile': touch})
        await self.call('Emulation.setTouchEmulationEnabled', {'enabled': touch, 'maxTouchPoints': 5 if touch else 1})

    async def dark(self, on=True):
        if not self.browser.pencil:
            await self.call('Page.addScriptToEvaluateOnNewDocument', {'source': "try { localStorage.setItem('kvot-theme', '%s'); } catch (e) { }" % ('dark' if on else 'light')})
            return
        await self.call('Emulation.setEmulatedMedia', {'features': [{'name': 'prefers-color-scheme', 'value': 'dark' if on else 'light'}]})

    async def load(self, writer=None, at=''):
        """The page, with a writer who has been here before if one is given:
        what of the store differs from somebody new."""
        await self.call('Page.navigate', {'url': f'{self.url}{at}'})
        await self.ready()
        if writer is not None:
            await self.ev("""(w => { const all = BK_STORE.fresh(), n = Object.assign(BK_STORE.writer(w.who || 'Kim', { left: !!w.left, slant: !!w.slant, hook: !!w.hook }), w); all.writers.push(n); all.now = n.id; localStorage.setItem(BK_STORE.KEY, JSON.stringify(all)); })(%s)""" % json.dumps(writer))
            await self.reload()

    async def reload(self):
        await self.ev('window.__old = true')
        await self.call('Page.reload')
        await self.when('typeof __old === "undefined"')
        await self.ready()

    async def ready(self):
        await self.when("typeof BK !== 'undefined' && document.readyState === 'complete' && (!document.getElementById('bk-hello').hidden || !document.getElementById('bk-home').hidden)")
        await self.ev('document.fonts.ready.then(() => 1)')

    # ── asking ───────────────────────────────────────────────────────────

    async def ev(self, expr):
        r = await self.call('Runtime.evaluate', {'expression': expr, 'returnByValue': True, 'awaitPromise': True, 'userGesture': True})
        if 'exceptionDetails' in r:
            raise RuntimeError('in the page: ' + str(r['exceptionDetails'].get('exception', {}).get('description', ''))[:500] + '\n  ' + expr[:300])
        return r.get('result', {}).get('value')

    async def js(self, expr):
        v = await self.ev(f'JSON.stringify({expr})')
        return None if v is None else json.loads(v)

    async def when(self, expr, what=None):
        """Until an expression in the page is true; what it came to."""
        t = asyncio.get_event_loop().time() + WAIT
        last = None
        while True:
            try:
                last = await self.ev(expr)
                if last:
                    return last
            except RuntimeError as e:
                last = e
            if asyncio.get_event_loop().time() > t:
                raise TimeoutError(f'never so: {what or expr} (last: {last!r}; it says {await self.say()})')
            await asyncio.sleep(0.03)

    async def text(self, sel):
        return await self.ev(f"(e => e && e.textContent.replace(/\\s+/g, ' ').trim())(document.querySelector({json.dumps(sel)}))")

    async def say(self):
        """What the stage says, or the heading of the page."""
        return await self.ev("document.getElementById('bk-stage').hidden ? 'not on the stage: ' + [...document.querySelectorAll('#bk-done h2, #bk-home h2, #bk-hello h2')].filter(e => e.getClientRects().length).map(e => e.textContent).slice(0, 2).join(' / ') : document.getElementById('bk-say-head').textContent + ' | ' + document.getElementById('bk-say-text').textContent")

    async def count(self, sel):
        return await self.ev(f'document.querySelectorAll({json.dumps(sel)}).length')

    async def seen(self, sel):
        return await self.ev(f"(e => !!e && e.getClientRects().length > 0 && getComputedStyle(e).visibility !== 'hidden')(document.querySelector({json.dumps(sel)}))")

    # ── pressing ─────────────────────────────────────────────────────────

    async def spot(self, sel, index=0, text=None):
        return await self.when(f"""(async () => {{
          const e = [...document.querySelectorAll({json.dumps(sel)})].filter(e => e.getClientRects().length && ({json.dumps(text)} === null || e.textContent.trim() === {json.dumps(text)}))[{index}];
          if (!e || e.disabled || !BK_DOM.settled()) return null;
          const box = () => {{ const r = e.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; }};
          const reached = at => {{ const on = document.elementFromPoint(at[0], at[1]); return !!on && (on === e || e.contains(on)); }};
          if (!reached(box())) e.scrollIntoView({{ block: 'center', inline: 'center' }});
          const a = box(); await new Promise(r => requestAnimationFrame(r)); const b = box();
          return Math.abs(a[0] - b[0]) <= .5 && Math.abs(a[1] - b[1]) <= .5 && reached(b) ? JSON.stringify(b) : null;
        }})()""", f'something to press at {sel} [{index}] {text or ""}')

    async def click(self, sel, index=0, text=None):
        x, y = json.loads(await self.spot(sel, index, text))
        for kind in ('mousePressed', 'mouseReleased'):
            await self.call('Input.dispatchMouseEvent', {'type': kind, 'x': x, 'y': y, 'button': 'left', 'clickCount': 1, 'pointerType': self.kind if self.kind != 'touch' else 'mouse'})

    async def press(self, text, sel='#bk-acts button, .bk-tools button, .bk button, dialog[open] button'):
        """The button that says this."""
        await self.click(sel, 0, text)

    async def tap(self, x, y):
        await self.call('Input.dispatchTouchEvent', {'type': 'touchStart', 'touchPoints': [{'x': x, 'y': y}]})
        await self.call('Input.dispatchTouchEvent', {'type': 'touchEnd', 'touchPoints': []})

    async def key(self, name, times=1):
        code, vk, text = KEYS.get(name, (None, ord(name[0].upper()), name if len(name) == 1 else None))
        base = {'key': name, 'windowsVirtualKeyCode': vk, **({'code': code} if code else {})}
        for _ in range(times):
            await self.call('Input.dispatchKeyEvent', dict(base, type='keyDown', **({'text': text} if text else {})))
            await self.call('Input.dispatchKeyEvent', dict(base, type='keyUp'))

    async def type(self, sel, text):
        await self.click(sel)
        await self.when(f'document.activeElement === document.querySelector({json.dumps(sel)})')
        await self.ev(f'document.querySelector({json.dumps(sel)}).select()')
        await self.key('Backspace')
        await self.call('Input.insertText', {'text': text})

    # ── the pen ──────────────────────────────────────────────────────────

    async def stroke(self, pts, kind=None, up=True):
        """One stroke through these points in the window."""
        kind = kind or self.kind
        waits = []
        if kind == 'pen' and not self.browser.pencil:
            await self.ev(f'{PENCIL}({json.dumps(pts)}, true, {json.dumps(up)})')
            return
        if kind == 'touch':
            ev = [('touchStart', pts[0])] + [('touchMove', q) for q in pts[1:]] + ([('touchEnd', None)] if up else [])
            for k, q in ev:
                f, sent = self.browser.send('Input.dispatchTouchEvent', {'type': k, 'touchPoints': [{'x': q[0], 'y': q[1]}] if q else []}, self.sid)
                await sent
                waits.append(f)
        else:
            ev = [('mousePressed', pts[0])] + [('mouseMoved', q) for q in pts[1:]] + ([('mouseReleased', pts[-1])] if up else [])
            for k, q in ev:
                f, sent = self.browser.send('Input.dispatchMouseEvent', {'type': k, 'x': q[0], 'y': q[1], 'button': 'left', 'buttons': 0 if k == 'mouseReleased' else 1, 'clickCount': 1, 'pointerType': kind, 'force': 0.5}, self.sid)
                await sent
                waits.append(f)
        for f in waits:
            r = await asyncio.wait_for(f, LONGEST)
            if 'error' in r:
                raise RuntimeError(r['error'].get('message'))

    async def pen_over(self, x, y):
        """The pencil held over the glass, not touching it."""
        if not self.browser.pencil:
            await self.ev(f'{PENCIL}([[{x}, {y}]], false, false)')
        else:
            await self.call('Input.dispatchMouseEvent', {'type': 'mouseMoved', 'x': x, 'y': y, 'buttons': 0, 'pointerType': 'pen'})

    async def pen_up(self, x, y):
        if not self.browser.pencil:
            await self.ev(f'{PENCIL}([[{x}, {y}]], false, true)')
        else:
            await self.call('Input.dispatchMouseEvent', {'type': 'mouseReleased', 'x': x, 'y': y, 'button': 'left', 'clickCount': 1, 'pointerType': 'pen'})

    async def taken(self, pts):
        """A stroke of the pen that the system takes away before it is lifted."""
        await self.ev(f'{TAKEN}({json.dumps(pts)})')

    async def write(self, ch, k=0, how='right', **opt):
        """A letter in box k."""
        for run in await self.js(f'__pen({json.dumps(ch)}, {k}, {json.dumps(how)}, {json.dumps(opt)})'):
            await self.stroke(run)

    async def write_asked(self, k, how='right'):
        """The letter that box k asks for, and which it was."""
        ch = await self.when(f'(s => s && s.pad && s.pad.cells[{k}] && s.pad.cells[{k}].ch)(BK.inspect().stage)', f'a letter in box {k}')
        await self.write(ch, k, how)
        return ch

    async def write_word(self, text, k=0, how=None):
        for run in await self.js(f'__pens({json.dumps(text)}, {k}, {json.dumps(how or {})})'):
            await self.stroke(run)

    async def stage(self, expr):
        """Something of the stage: s is the stage, p its paper."""
        return await self.js(f'((s, p) => ({expr}))(BK.inspect().stage, BK.inspect().stage && BK.inspect().stage.pad)')

    # ── pictures ─────────────────────────────────────────────────────────

    async def shot(self, name, full=False):
        if not SHOTS:
            return
        os.makedirs(SHOTS, exist_ok=True)
        r = await self.call('Page.captureScreenshot', {'format': 'png', 'captureBeyondViewport': full})
        with open(os.path.join(SHOTS, name), 'wb') as f:
            f.write(base64.b64decode(r['data']))

    async def pdf(self, name=None):
        r = await self.call('Page.printToPDF', {'preferCSSPageSize': True, 'printBackground': False, 'paperWidth': 8.27, 'paperHeight': 11.69})
        data = base64.b64decode(r['data'])
        if SHOTS and name:
            os.makedirs(SHOTS, exist_ok=True)
            with open(os.path.join(SHOTS, name), 'wb') as f:
                f.write(data)
        return data
