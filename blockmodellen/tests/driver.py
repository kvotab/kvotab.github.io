"""A page of a headless Chrome, driven as a pupil would: real presses, real
keys, and nothing given a length of time to happen in.

Each Page is a tab in a browser context of its own, so that what one keeps
in localStorage no other sees, and several can be at work at once. Whatever
is waited for is asked for until it is so (until, when), and a press waits
for its target to be there, to stand still, and to be what the point
reaches. What is still not so after WAIT seconds is an error that says what
was waited for and how the page stood.

Printing, the clipboard and the share sheet are stand-ins: what was given
to them is in the page's __said.
"""
import asyncio
import base64
import json
import os
import urllib.request

import websockets

HTTP = int(os.environ.get('BM_HTTP_PORT', '8863'))
CDP = int(os.environ.get('BM_CDP_PORT', '9363'))
ORIGIN = f'http://127.0.0.1:{HTTP}'
URL = f'{ORIGIN}/blockmodellen.html'
SHOTS = os.environ.get('BM_SHOTS')
WAIT = float(os.environ.get('BM_WAIT', '30'))

STAND_INS = r"""
(() => {
  const said = window.__said = { printed: [], copied: [], shared: [], saved: [], refuse: false, hold: false, asked: 0 };
  window.print = () => {
    if (said.hold) { said.asked++; return; }
    dispatchEvent(new Event('beforeprint'));
    const p = document.getElementById('bm-paper');
    said.printed.push({ kind: p.getAttribute('data-kind'), text: p.textContent, pictures: p.querySelectorAll('svg.bm-paper-svg').length, rooms: p.querySelectorAll('.bm-ws-room').length });
    dispatchEvent(new Event('afterprint'));
  };
  const clip = { writeText: async t => { if (said.refuse) throw new Error('refused'); said.copied.push(t); } };
  try { Object.defineProperty(Navigator.prototype, 'clipboard', { get: () => clip, configurable: true }); } catch (e) { /* as it is */ }
  try {
    Object.defineProperty(Navigator.prototype, 'share', { value: async o => { said.shared.push({ url: o.url || null, files: (o.files || []).map(f => [f.name, f.type, f.size]) }); }, configurable: true, writable: true });
    Object.defineProperty(Navigator.prototype, 'canShare', { value: () => true, configurable: true, writable: true });
  } catch (e) { /* as it is */ }
  const click = HTMLAnchorElement.prototype.click;
  HTMLAnchorElement.prototype.click = function () { if (this.download) { said.saved.push([this.download, this.href]); return; } click.call(this); };
})();
"""

KEYS = {
    'Enter': ('Enter', 13, '\r'), 'Escape': ('Escape', 27, None), 'Tab': ('Tab', 9, None), ' ': ('Space', 32, ' '),
    'ArrowLeft': ('ArrowLeft', 37, None), 'ArrowUp': ('ArrowUp', 38, None), 'ArrowRight': ('ArrowRight', 39, None), 'ArrowDown': ('ArrowDown', 40, None),
    'Home': ('Home', 36, None), 'End': ('End', 35, None), 'Backspace': ('Backspace', 8, None),
}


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
            raise SystemExit(f'no Chrome answers on port {CDP}')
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

    async def call(self, method, params=None, sid=None, timeout=90):
        self.n += 1
        msg = {'id': self.n, 'method': method, 'params': params or {}}
        if sid:
            msg['sessionId'] = sid
        f = asyncio.get_event_loop().create_future()
        self.pending[self.n] = f
        await self.ws.send(json.dumps(msg))
        r = await asyncio.wait_for(f, timeout)
        if 'error' in r:
            raise RuntimeError(f"{method}: {r['error'].get('message')}")
        return r.get('result', {})

    async def page(self, **size):
        ctx = (await self.call('Target.createBrowserContext'))['browserContextId']
        tid = (await self.call('Target.createTarget', {'url': 'about:blank', 'browserContextId': ctx, 'width': 1280, 'height': 860}))['targetId']
        sid = (await self.call('Target.attachToTarget', {'targetId': tid, 'flatten': True}))['sessionId']
        p = Page(self, ctx, tid, sid)
        self.pages[sid] = p
        for d in ('Page', 'Runtime', 'Log'):
            await p.call(f'{d}.enable')
        await p.call('Network.enable')
        await p.call('Network.setCacheDisabled', {'cacheDisabled': True})
        await p.call('Page.addScriptToEvaluateOnNewDocument', {'source': STAND_INS})
        await p.call('Emulation.setFocusEmulationEnabled', {'enabled': True})
        await p.dark(False)
        if size:
            await p.size(**size)
        return p

    async def close(self):
        self.pump_task.cancel()
        await self.ws.close()


class Page:
    def __init__(self, browser, ctx, tid, sid):
        self.browser, self.ctx, self.tid, self.sid = browser, ctx, tid, sid
        self.errors = []
        self.boxes = 0
        self.held = None                              # told of each request held back (Fetch.enable)

    def heard(self, r):
        m = r['method']
        if m == 'Runtime.exceptionThrown':
            d = r['params']['exceptionDetails']
            self.errors.append(str(d.get('exception', {}).get('description') or d.get('text', ''))[:400])
        elif m == 'Runtime.consoleAPICalled' and r['params']['type'] == 'error':
            self.errors.append(' '.join(str(a.get('value', a.get('description', ''))) for a in r['params']['args'])[:400])
        elif m == 'Log.entryAdded' and r['params']['entry']['level'] == 'error':
            e = r['params']['entry']
            self.errors.append(f"{e['text']} {e.get('url', '')}"[:400])
        elif m == 'Page.javascriptDialogOpening':
            self.boxes += 1
            asyncio.create_task(self.call('Page.handleJavaScriptDialog', {'accept': True}))
        elif m == 'Fetch.requestPaused' and self.held:
            asyncio.create_task(self.held(r['params']))

    def call(self, method, params=None, timeout=90):
        return self.browser.call(method, params, self.sid, timeout)

    async def close(self):
        self.browser.pages.pop(self.sid, None)
        await self.browser.call('Target.disposeBrowserContext', {'browserContextId': self.ctx})

    # ── the window ───────────────────────────────────────────────────────

    async def size(self, w=1280, h=860, touch=False):
        await self.call('Emulation.setDeviceMetricsOverride', {'width': w, 'height': h, 'deviceScaleFactor': 2 if touch else 1, 'mobile': touch})
        await self.call('Emulation.setTouchEmulationEnabled', {'enabled': touch, 'maxTouchPoints': 5 if touch else 1})

    async def dark(self, on=True):
        await self.call('Emulation.setEmulatedMedia', {'features': [{'name': 'prefers-color-scheme', 'value': 'dark' if on else 'light'}]})

    async def still(self):
        """Somebody who has asked for no motion: nothing slides, so that a
        place can be measured at once."""
        await self.call('Emulation.setEmulatedMedia', {'features': [{'name': 'prefers-reduced-motion', 'value': 'reduce'}, {'name': 'prefers-color-scheme', 'value': 'light'}]})

    async def load(self, at='', day='2026-12-22', seed=None):
        """The page at an address of its own, as somebody would open it."""
        await self.call('Page.navigate', {'url': 'about:blank'})
        await self.call('Page.navigate', {'url': f'{URL}{at}'})
        await self.ready(day, seed)

    async def reload(self, day='2026-12-22', seed=None):
        await self.ev('window.__old = true')
        await self.call('Page.reload')
        await self.when('typeof __old === "undefined"')
        await self.ready(day, seed)

    async def keep(self, store, key='blockmodellen.v1'):
        """What the browser has from an earlier visit, and the page opened anew."""
        await self.ev(f'localStorage.setItem({json.dumps(key)}, {json.dumps(json.dumps(store))})')
        await self.reload()

    async def back(self, n=-1):
        """The browser's own Back; with 1, Forward."""
        h = await self.call('Page.getNavigationHistory')
        await self.call('Page.navigateToHistoryEntry', {'entryId': h['entries'][h['currentIndex'] + n]['id']})

    async def ready(self, day, seed):
        await self.when("typeof BM !== 'undefined' && document.readyState === 'complete' && !!BM.inspect().view && !!document.querySelector('#bm-paper')")
        await self.ev('document.fonts.ready.then(() => 1)')
        if day:
            await self.ev(f'BM.test.today({json.dumps(day)})')
        if seed is not None:
            await self.ev(f'BM.test.seed({seed})')

    # ── asking ───────────────────────────────────────────────────────────

    async def ev(self, expr):
        r = await self.call('Runtime.evaluate', {'expression': expr, 'returnByValue': True, 'awaitPromise': True, 'userGesture': True})
        if 'exceptionDetails' in r:
            raise RuntimeError('in the page: ' + str(r['exceptionDetails'].get('exception', {}).get('description', ''))[:400] + '\n  ' + expr[:200])
        return r.get('result', {}).get('value')

    async def js(self, expr):
        v = await self.ev(f'JSON.stringify({expr})')
        return None if v is None else json.loads(v)

    async def state(self):
        return await self.js('BM.inspect()')

    async def said(self):
        return await self.js('__said')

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
                raise TimeoutError(f'never so: {what or expr} (last: {last!r})')
            await asyncio.sleep(0.03)

    async def until(self, pred, what='the page is as asked'):
        """Until what the page says of itself is so; what it said."""
        t = asyncio.get_event_loop().time() + WAIT
        while True:
            s = await self.state()
            if pred(s):
                return s
            if asyncio.get_event_loop().time() > t:
                p = s.get('play') or {}
                raise TimeoutError(f"never so: {what} (view {s['view']}, tab {s['tab']}, step {p.get('step')}, feedback {s['feedback']!r})")
            await asyncio.sleep(0.03)

    async def text(self, sel):
        return await self.ev(f"(e => e && e.textContent.replace(/\\s+/g, ' ').trim())(document.querySelector({json.dumps(sel)}))")

    async def count(self, sel):
        return await self.ev(f'document.querySelectorAll({json.dumps(sel)}).length')

    async def seen(self, sel):
        """Is it in the page, and to be seen?"""
        return await self.ev(f"(e => !!e && e.getClientRects().length > 0 && getComputedStyle(e).visibility !== 'hidden')(document.querySelector({json.dumps(sel)}))")

    async def focus(self):
        """What has the keyboard: its id, or its class and text."""
        return await self.ev("(e => !e || e === document.body ? 'body' : e.id || `${e.getAttribute('class') || e.tagName}|${(e.textContent || '').trim().slice(0, 24)}`)(document.activeElement)")

    # ── pressing ─────────────────────────────────────────────────────────

    async def spot(self, sel, index=0):
        """Where to press: the target is there (of several, the first to be
        seen), stands still, and is what the point reaches. The page is
        scrolled for what is out of sight, and for nothing else."""
        return await self.when(f"""(async () => {{
          const e = [...document.querySelectorAll({json.dumps(sel)})].filter(e => e.getClientRects().length)[{index}];
          if (!e || e.disabled) return null;
          const frame = () => new Promise(r => setTimeout(r, 17));
          const box = () => {{ const r = e.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; }};
          const reached = at => {{ const on = document.elementFromPoint(at[0], at[1]); return !!on && (on === e || e.contains(on) || on.contains(e) && !!on.closest('label, button, svg')); }};
          if (!reached(box())) e.scrollIntoView({{ block: 'center', inline: 'center' }});
          const a = box(); await frame(); const b = box();
          return Math.abs(a[0] - b[0]) <= .5 && Math.abs(a[1] - b[1]) <= .5 && reached(b) ? JSON.stringify(b) : null;
        }})()""", f'something to press at {sel} [{index}]')

    async def click(self, sel, index=0):
        x, y = json.loads(await self.spot(sel, index))
        for kind in ('mousePressed', 'mouseReleased'):
            await self.call('Input.dispatchMouseEvent', {'type': kind, 'x': x, 'y': y, 'button': 'left', 'clickCount': 1})

    async def tap(self, sel, index=0):
        """The same with a finger."""
        x, y = json.loads(await self.spot(sel, index))
        await self.call('Input.dispatchTouchEvent', {'type': 'touchStart', 'touchPoints': [{'x': x, 'y': y}]})
        await self.call('Input.dispatchTouchEvent', {'type': 'touchEnd', 'touchPoints': []})

    async def key(self, name, times=1, held=False):
        code, vk, text = KEYS.get(name, (None, ord(name[0].upper()), name if len(name) == 1 else None))
        base = {'key': name, 'windowsVirtualKeyCode': vk}
        if code:
            base['code'] = code
        for i in range(times):
            await self.call('Input.dispatchKeyEvent', dict(base, type='keyDown', autoRepeat=held and i > 0, **({'text': text} if text else {})))
            if not held:
                await self.call('Input.dispatchKeyEvent', dict(base, type='keyUp'))
        if held:
            await self.call('Input.dispatchKeyEvent', dict(base, type='keyUp'))

    async def type(self, text):
        for ch in str(text):
            await self.key(ch)

    async def tab_to(self, sel, each=None, limit=120):
        """The keyboard's own way to a thing: Tab, until it is there. each: an
        expression asked at every stop on the way; what it came to there.
        Where the page has put the keyboard there already, no key is needed."""
        said = []
        if await self.ev(f'!!document.activeElement && document.activeElement.matches({json.dumps(sel)})'):
            return [await self.ev(each)] if each else said
        for _ in range(limit):
            await self.key('Tab')
            if each:
                said.append(await self.ev(each))
            if await self.ev(f'!!document.activeElement && document.activeElement.matches({json.dumps(sel)})'):
                return said
        raise RuntimeError(f'Tab never comes to {sel}')

    async def write(self, sel, text, enter=False):
        """What stands in a field is taken out, and this is typed."""
        await self.click(sel)
        await self.when(f'document.activeElement === document.querySelector({json.dumps(sel)})', f'the keyboard in {sel}')
        await self.ev(f'document.querySelector({json.dumps(sel)}).select()')
        await self.key('Backspace')
        await self.type(text)
        if enter:
            await self.key('Enter')

    # ── pictures ─────────────────────────────────────────────────────────

    async def shot(self, name, full=False):
        if not SHOTS:
            return
        os.makedirs(SHOTS, exist_ok=True)
        r = await self.call('Page.captureScreenshot', {'format': 'png', 'captureBeyondViewport': full})
        with open(os.path.join(SHOTS, name), 'wb') as f:
            f.write(base64.b64decode(r['data']))

    async def pdf(self, name=None, press=None, scale=1, paper=(8.27, 11.69)):
        """What the printer would get, as a PDF: what is on screen, or what
        the button `press` prints. Of `scale` 1.25 the page is laid out a
        quarter wider than the paper and made smaller, as Safari does."""
        if press:
            n = await self.ev('(__said.hold = true, __said.asked)')
            await self.click(press)
            await self.when(f'__said.asked > {n}')
        r = await self.call('Page.printToPDF', {'preferCSSPageSize': True, 'printBackground': False, 'scale': scale, 'paperWidth': paper[0], 'paperHeight': paper[1]})
        if press:
            await self.ev('__said.hold = false')
        data = base64.b64decode(r['data'])
        if SHOTS and name:
            os.makedirs(SHOTS, exist_ok=True)
            with open(os.path.join(SHOTS, name), 'wb') as f:
                f.write(data)
        return data


# ── a problem done as a pupil would ──────────────────────────────────────

async def step_right(p):
    """The step on screen done right: one press of what is to be pressed."""
    s = await p.state()
    pl = s['play']
    if not pl:
        if s['go']:
            await p.click('#bm-go')
        else:                                  # the eight steps in order
            await p.click(f'.bm-order-card[data-n="{await p.count(".bm-order-slot.is-done") + 1}"]')
        return
    st = pl['step']
    if pl['mode'] == 'demo' or (s['go'] and s['go'] != 'Kolla'):
        await p.click('#bm-go')
    elif st == 'who':
        t = next(t for t in pl['whoTokens'] if t['who'] not in pl['found'])
        await p.click(f'.bm-w[data-s="{t["s"]}"][data-t="{t["t"]}"]')
    elif st == 'build':
        await build_right(p, s)
    elif st == 'place':
        f = pl['facts'][pl['fi']]
        await p.click(f'#bm-screen .bm-model [data-slot="{f["at"]}"]')
    elif st == 'ask':
        await p.click(f'#bm-screen .bm-model [data-slot="{pl["ask"]}"]')
    elif st == 'calc':
        await p.write(f'input[data-line="{pl["ci"]}"]', pl['calc'][pl['ci']]['v'], enter=True)
    elif st in ('answer', 'solve'):
        await p.write('.bm-answer-input', pl['answer'], enter=True)
    elif st == 'choose':
        await p.click(f'.bm-choice[data-type="{pl["type"]}"]')
    else:
        raise RuntimeError(f'no way on from step {st}')


async def build_right(p, s):
    pl = s['play']
    sub = pl['build'][pl['sub']]
    if sub['do'] == 'shape':
        for k, want in sub['rows'].items():
            have = pl['shape'].get(k, {'bits': 1, 'x': 0})
            if 'n' in want:                    # so many parts, of any size
                want = {'bits': want['n']}
            for kind in ('bits', 'x'):
                n, to = have.get(kind, 0), want.get(kind, 0)
                while n != to:
                    d = 1 if to > n else -1
                    n += d
                    await p.click(f'.bm-stepbtn[data-row="{k}"][data-kind="{kind}"][data-d="{d}"]')
                    await p.when(f'BM.inspect().play.shape[{json.dumps(k)}].{kind} === {n}')
    else:
        for j in range(sub['count']):
            free = await p.js(f"[...document.querySelectorAll('#bm-screen .bm-model [data-piece^=\"{sub['row']}.\"]')].filter(e => e.getAttribute('aria-pressed') !== 'true').map(e => e.getAttribute('data-piece'))")
            await p.click(f'#bm-screen .bm-model [data-piece="{free[0]}"]')
            await p.when(f"(BM.inspect().play.marks[{json.dumps(sub['row'])}] || []).length === {j + 1}")
    await p.click('#bm-go')


def mark(s):
    """Where a lesson has come to, for telling that a press did something."""
    pl = s['play'] or {}
    return (s['view'], (s['run'] or {}).get('i'), pl.get('step'), pl.get('sub'), pl.get('fi'), pl.get('ci'), len(pl.get('found', [])), pl.get('answered'), s['feedback'], s['go'])


async def walk(p, pred, limit=160):
    """On and on, everything right, until the page is as asked."""
    for _ in range(limit):
        s = await p.state()
        if pred(s):
            return s
        was = mark(s)
        await step_right(p)
        await p.until(lambda t: mark(t) != was, f'something came of the press at {was}')
    raise RuntimeError('a lesson without an end')
