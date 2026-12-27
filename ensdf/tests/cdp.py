"""A small driver of ensdf.html in headless Chrome, for the test-ui*.py, over
the Chrome DevTools Protocol.

    async with tab('dark') as page:      a tab of its own with a clean start
        await page.goto(BASE + '#60Co')
        await page.click('#nzLinesE')    a real mouse
        await page.type('661.7')         real keys
        await page.need('an expression', 'what is waited for')
        f = await page.save('chain', 'csv')      a choice of a Save menu, and its file
        check('what should hold', await page.js('an expression'), 'its value')

    run_parts(PARTS)                     a suite: {'name of a part': its function}

page.errors has every uncaught exception and every line the page writes to
the console as an error. Each tab has a storage of its own, let go when it is
closed or the run ends, so that nothing is left behind and the parts of a
suite can run side by side.
"""
import argparse
import asyncio
import base64
import contextlib
import contextvars
import csv
import io
import json
import os
import sys
import urllib.request
import zipfile

import websockets

# The ports the README starts the server and Chrome on; another pair where a
# second session is testing at the same time.
HTTP_PORT = os.environ.get('SITE_HTTP_PORT', '8765')
CDP_PORT = os.environ.get('SITE_CDP_PORT', '9222')
BASE = f'http://127.0.0.1:{HTTP_PORT}/ensdf.html'
FIXTURE = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'fixture', 'ensdf.003')

failures = []
checks = 0
# What a part that runs beside others has to say is kept until it ends, so that the parts do not talk into each other.
kept = contextvars.ContextVar('kept', default=None)


def say(text):
    if kept.get() is None:
        print(text, flush=True)
    else:
        kept.get().append(text)


def check(label, got, want=True):
    global checks
    checks += 1
    ok = want(got) if callable(want) else got == want
    say(f'{"ok  " if ok else "FAIL"}  {label}' + ('' if ok else f': {got!r}' + ('' if callable(want) else f' (expected {want!r})')))
    if not ok:
        failures.append(label)


# In every page before its own scripts: a stand-in for saving a file (what
# would be saved is kept, bytes and all, and nothing is written to the disk),
# and two readers of the chart's canvas.
HELPERS = r"""
window.__saved = [];
(() => {
  const click = HTMLAnchorElement.prototype.click;
  HTMLAnchorElement.prototype.click = function () {
    if (!this.download) return click.call(this);
    const name = this.download;
    fetch(this.href).then((r) => r.arrayBuffer()).then((b) => {
      const u = new Uint8Array(b);
      const f = { name, size: u.length, bom: u[0] === 0xEF && u[1] === 0xBB && u[2] === 0xBF, text: new TextDecoder().decode(u) };
      Object.defineProperty(f, 'bytes', { value: u });   /* for __base64, and left out of what is read as JSON */
      window.__saved.push(f);
    });
  };
})();
window.__base64 = (u) => { let s = ''; for (let i = 0; i < u.length; i += 8192) s += String.fromCharCode(...u.subarray(i, i + 8192)); return btoa(s); };
/* The colour that an element is seen on: the first behind it that is not see-through. */
window.__ground = (e) => { for (; e; e = e.parentElement) { const c = getComputedStyle(e).backgroundColor, a = (c.match(/[\d.]+/g) || []).map(Number); if (a.length < 4 || a[3] > 0.99) return c; } return null; };
/* A nuclide as it is chosen, [z, a, k], without what the page keeps of its level; and the one the chain is of. */
window.__key = (s) => (s ? [s.z, s.a, s.k].join(',') : null);
window.__now = () => [window.__key(ENSDFPage.state.sel), window.__key(ENSDFPage.state.root), ENSDFPage.state.view, ENSDFPage.state.tab];
window.__frames = (n = 3) => new Promise((ok) => { const step = () => (n-- > 0 ? requestAnimationFrame(step) : ok()); step(); });
/* The colour at the middle of a nuclide's cell, the chart drawn with cells of 20 px about it: a cell that small has no label. */
window.__cell = async (z, a) => {
  const ch = ENSDFPage.chart;
  ch.fit(); ch.centreOn(z, a, 20);
  await window.__frames();
  const c = document.querySelector('#nzChart canvas');
  const r = c.getBoundingClientRect(), k = c.width / r.width;
  const d = c.getContext('2d').getImageData(Math.round(r.width / 2 * k), Math.round(r.height / 2 * k), 1, 1).data;
  return [d[0], d[1], d[2]];
};
window.__cells = async (list) => { const out = []; for (const [z, a] of list) out.push(await window.__cell(z, a)); return out; };
/* The whole canvas, to compare two drawings of it. */
window.__canvas = async () => {
  await window.__frames();
  const c = document.querySelector('#nzChart canvas');
  return c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
};
/* Chrome draws a canvas by other means once its pixels have been read back a few times, and
   the two do not smooth an edge alike: a ring redrawn then differs from itself. So before two
   drawings are compared the canvas is read four times and drawn again, as it stands. */
window.__steady = async () => {
  for (let i = 0; i < 4; i++) await window.__canvas();
  ENSDFPage.chart.select(ENSDFPage.state.sel);   /* the nuclide it has already: drawn again, nothing changed */
  await window.__frames();
};
window.__differ = (p, q) => { let n = 0; for (let i = 0; i < p.length; i += 4) if (Math.abs(p[i] - q[i]) > 40 || Math.abs(p[i + 1] - q[i + 1]) > 40 || Math.abs(p[i + 2] - q[i + 2]) > 40) n++; return n; };
"""

# Named by the key pressed; the rest are typed.
KEYS = {'Enter': 13, 'Escape': 27, 'Tab': 9, 'ArrowDown': 40, 'ArrowUp': 38, 'ArrowLeft': 37, 'ArrowRight': 39, 'Home': 36, 'End': 35, 'Backspace': 8, ' ': 32}
MARKS = {'(': ('Digit8', 56), ')': ('Digit9', 57), '.': ('Period', 190), ',': ('Comma', 188), '-': ('Minus', 189), '+': ('Equal', 187), '/': ('Slash', 191), ' ': ('Space', 32), ';': ('Semicolon', 186)}


class Tab:
    def __init__(self, ws):
        self.ws = ws
        self.n = 0
        self.pending = {}
        self.sid = None
        self.errors = []
        self.asked = []    # the address of every request, blocked ones too
        self.held = []     # the requests kept without an answer, by hold()

    async def call(self, method, params=None, browser=False):
        self.n += 1
        i = self.n
        msg = {'id': i, 'method': method, 'params': params or {}}
        if not browser:
            msg['sessionId'] = self.sid
        fut = asyncio.get_event_loop().create_future()
        self.pending[i] = fut
        await self.ws.send(json.dumps(msg))
        return await asyncio.wait_for(fut, 180)

    async def pump(self):
        async for raw in self.ws:
            r = json.loads(raw)
            m = r.get('method')
            if m == 'Runtime.exceptionThrown':
                d = r['params']['exceptionDetails']
                self.errors.append(str(d.get('exception', {}).get('description') or d.get('text', ''))[:300])
            if m == 'Network.requestWillBeSent':
                self.asked.append(r['params']['request']['url'])
            if m == 'Fetch.requestPaused':
                self.held.append(r['params'])
            if m == 'Runtime.consoleAPICalled' and r['params']['type'] == 'error':
                self.errors.append(' '.join(str(a.get('value', a.get('description', ''))) for a in r['params']['args'])[:300])
            if 'id' in r and r['id'] in self.pending and not self.pending[r['id']].done():
                self.pending[r['id']].set_result(r)

    async def ev(self, expr):
        r = await self.call('Runtime.evaluate', {'expression': expr, 'returnByValue': True, 'awaitPromise': True})
        res = r.get('result', {})
        if 'exceptionDetails' in res:
            return 'EXCEPTION: ' + str(res['exceptionDetails'].get('exception', {}).get('description', ''))[:400]
        return res.get('result', {}).get('value')

    async def js(self, expr):
        """An expression's value, by way of JSON: lists and objects as Python's."""
        got = await self.ev(f'(async () => JSON.stringify(await ({expr})))()')
        if isinstance(got, str) and got.startswith('EXCEPTION'):
            raise RuntimeError(f'{got} in: {" ".join(expr.split())[:160]}')
        return json.loads(got) if isinstance(got, str) else got

    async def move(self, x, y):
        await self.call('Input.dispatchMouseEvent', {'type': 'mouseMoved', 'x': x, 'y': y})

    async def mouse(self, x, y):
        for typ in ('mouseMoved', 'mousePressed', 'mouseReleased'):
            await self.call('Input.dispatchMouseEvent', {'type': typ, 'x': x, 'y': y, 'button': 'left', 'buttons': 1 if typ == 'mousePressed' else 0, 'clickCount': 1})

    async def at(self, selector, nth=0):
        """The middle of an element, scrolled into view."""
        p = await self.js("""(() => { const e = document.querySelectorAll(%s)[%d]; if (!e) return null;
          e.scrollIntoView({ block: 'nearest', inline: 'nearest' });
          const r = e.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; })()""" % (json.dumps(selector), nth))
        if not p:
            raise RuntimeError(f'nothing matches {selector} [{nth}]')
        return p

    async def click(self, selector, nth=0):
        await self.mouse(*await self.at(selector, nth))

    async def hover(self, selector, nth=0):
        await self.move(*await self.at(selector, nth))

    async def drag(self, points, during=None):
        """The left button pressed at the first point and held through the rest; `during` is read while it is held, before it is let go."""
        async def send(typ, x, y, buttons):
            await self.call('Input.dispatchMouseEvent', {'type': typ, 'x': x, 'y': y, 'button': 'left', 'buttons': buttons, 'clickCount': 1})
        (x, y), last = points[0], points[-1]
        await send('mouseMoved', x, y, 0)
        await send('mousePressed', x, y, 1)
        for px, py in points[1:]:
            await send('mouseMoved', px, py, 1)
        held = await self.js(during) if during else None
        await send('mouseReleased', last[0], last[1], 0)
        return held

    async def key(self, key, shift=False, alt=False):
        prm = {'key': key, 'code': 'Space' if key == ' ' else key, 'windowsVirtualKeyCode': KEYS[key], 'modifiers': (8 if shift else 0) + (1 if alt else 0)}
        text = {'Enter': '\r', ' ': ' '}.get(key)
        await self.call('Input.dispatchKeyEvent', dict(prm, type='keyDown', **({'text': text} if text else {})))
        await self.call('Input.dispatchKeyEvent', dict(prm, type='keyUp'))

    async def type(self, text, pause=0.03):
        """A key at a time, each carrying its character, as from a keyboard."""
        for ch in text:
            code, vk = MARKS.get(ch) or (('Digit' if ch.isdigit() else 'Key') + ch.upper(), ord(ch.upper()))
            await self.call('Input.dispatchKeyEvent', {'type': 'keyDown', 'key': ch, 'code': code, 'windowsVirtualKeyCode': vk, 'text': ch})
            await self.call('Input.dispatchKeyEvent', {'type': 'keyUp', 'key': ch, 'code': code, 'windowsVirtualKeyCode': vk})
            if pause:
                await asyncio.sleep(pause)

    async def press(self, ch):
        """A key that writes a character, or that the page takes as a command: + − 0."""
        await self.type(ch, 0)

    async def retype(self, selector, text, pause=0.03):
        """A field's text replaced by typing: clicked, all of it selected, typed over (or deleted, for no text)."""
        await self.click(selector)
        await self.ev(f'document.querySelector({json.dumps(selector)}).select(); 1')
        if text:
            await self.type(text, pause)
        else:
            await self.key('Backspace')

    async def choose(self, selector, value):
        """A menu set to one of its values, as a press on it and on a row of it would."""
        await self.ev("""(() => { const s = document.querySelector(%s); if (![...s.options].some((o) => o.value === %s)) throw new Error('no such row in the menu');
          s.value = %s; s.dispatchEvent(new Event('input', { bubbles: true })); s.dispatchEvent(new Event('change', { bubbles: true })); })()""" % (json.dumps(selector), json.dumps(value), json.dumps(value)))

    async def pick(self, name):
        """A nuclide chosen as a search does it, and the page drawn after it."""
        await self.ev(f'ENSDFPage.select({json.dumps(name)}); 1')
        await self.ev('window.__frames(2).then(() => 1)')

    async def save(self, place, how, pressed=False):
        """A choice of a part's Save menu, by a press on the menu and one on the choice: the file it makes, {name, size, bom, text}.
        `pressed`: nothing is waited for, and nothing given."""
        n = await self.ev('window.__saved.length')
        await self.click(f'[data-save="{place}"] .nz-pop-btn')
        await self.need(f'!!document.querySelector(\'#nzPops [data-place="{place}"][data-how="{how}"]\')', f'the Save menu of {place}, with {how}')
        await self.click(f'#nzPops [data-place="{place}"][data-how="{how}"]')
        if pressed:
            return None
        await self.need(f'window.__saved.length > {n}', f'the file: {place}, {how}')
        return await self.js(f'window.__saved[{n}]')

    async def saved_bytes(self, name):
        """The bytes of a file saved, by its name: the last of that name."""
        return base64.b64decode(await self.ev(f'window.__base64(window.__saved.filter((f) => f.name === {json.dumps(name)}).pop().bytes)'))

    async def size(self, width, height, mobile=None):
        phone = width < 600 if mobile is None else mobile
        await self.call('Emulation.setDeviceMetricsOverride', {'width': width, 'height': height, 'deviceScaleFactor': 1, 'mobile': phone})
        await self.call('Emulation.setTouchEmulationEnabled', {'enabled': phone})

    async def holds(self):
        """Whether hold() and block() do anything: in Chrome, and not in what can stand in its place (tests/README.md)."""
        return await self.js("/Chrome\\//.test(navigator.userAgent)")

    async def hold(self, *addresses):
        """Requests for these, `*` for any characters, have no answer from now on, as when one is lost on its way; none given, no more are held."""
        if addresses:
            await self.call('Fetch.enable', {'patterns': [{'urlPattern': a} for a in addresses]})
        else:
            await self.call('Fetch.disable')

    async def let(self, n):
        """The answer to a request that was held, the n:th of page.held."""
        await self.call('Fetch.continueRequest', {'requestId': self.held[n]['requestId']})

    async def block(self, *addresses):
        """Requests for these fail at once; none given, none do."""
        await self.call('Network.setBlockedURLs', {'urls': list(addresses)})

    async def goto(self, url, width=1280, height=900):
        await self.size(width, height)
        for again in (False, True):
            seen = len(self.errors)
            # By way of an empty page: an address that differs only after the # does not load the page again.
            await self.call('Page.navigate', {'url': 'about:blank'})
            await self.until("location.href", 'about:blank')
            await self.call('Page.navigate', {'url': url})
            started = await self.ready()
            lost = [e for e in self.errors[seen:] if 'failed to load' in e]
            if started and not lost:
                return
            if not again:
                # The test server answers every request on a connection of its own, and a run makes
                # thousands: on a machine where other test runs do the same, one is now and then not
                # taken up (net::ERR_CONNECTION_TIMED_OUT), and the page stands without a file of
                # its own. Loaded once more; what fails twice stays failed, and is reported.
                say(f'      (a file did not arrive from the test server, so the page is loaded once more: {(lost or ["the page did not start"])[0][:160]})')
                del self.errors[seen:]

    async def reload(self):
        # Page.navigate to an address that differs only after the # does not load the page again.
        await self.ev("window.nzOldPage = true; 1")
        await self.call('Page.reload', {'ignoreCache': True})
        await self.ready()

    async def ready(self):
        started = await self.until("!window.nzOldPage && !!(window.ENSDFPage && ENSDFPage.state.idx && ENSDFPage.state.source)", tries=120)
        await asyncio.sleep(0.3)
        return started is True

    async def until(self, expr, want=True, tries=60, pause=0.25):
        """What an expression comes to, waited for: the value as it was last, when it does not come to what is wanted."""
        got = None
        for _ in range(tries):
            got = await self.ev(expr)
            if got == want:
                return got
            await asyncio.sleep(pause)
        return got

    async def need(self, expr, what, want=True, tries=400, pause=0.05):
        """The same for what the checks after it are about: where it does not come, none of them would be of what they say."""
        got = await self.until(expr, want, tries, pause)
        if got != want:
            raise RuntimeError(f'did not come: {what} ({got!r})')


@contextlib.asynccontextmanager
async def tab(theme='light'):
    """A tab of its own with a clean start: no remembered settings, the theme asked for."""
    ver = json.loads(urllib.request.urlopen(f'http://127.0.0.1:{CDP_PORT}/json/version').read())
    async with websockets.connect(ver['webSocketDebuggerUrl'], max_size=400 * 1024 * 1024) as ws:
        page = Tab(ws)
        pump = asyncio.ensure_future(page.pump())
        # A context of its own is a window of its own too: Chrome holds back the drawing of a tab that lies behind another.
        c = await page.call('Target.createBrowserContext', {'disposeOnDetach': True}, browser=True)
        ctx = c['result']['browserContextId']
        t = await page.call('Target.createTarget', {'url': 'about:blank', 'browserContextId': ctx}, browser=True)
        a = await page.call('Target.attachToTarget', {'targetId': t['result']['targetId'], 'flatten': True}, browser=True)
        page.sid = a['result']['sessionId']
        for m in ('Runtime.enable', 'Page.enable', 'Network.enable'):
            await page.call(m)
        # Network.setCacheDisabled does nothing unless Network.enable came first.
        await page.call('Network.setCacheDisabled', {'cacheDisabled': True})
        await page.call('Page.addScriptToEvaluateOnNewDocument', {'source': f"""
          try {{ if (!sessionStorage.getItem('nz-started')) {{
            sessionStorage.setItem('nz-started', '1'); localStorage.setItem('kvot-theme', '{theme}');
          }} }} catch (e) {{}}""" + HELPERS})
        try:
            yield page
        finally:
            try:
                await page.call('Target.disposeBrowserContext', {'browserContextId': ctx}, browser=True)
            except Exception:
                pass
            pump.cancel()


def table(text):
    """A CSV file's rows, each a list of its cells."""
    return list(csv.reader(io.StringIO(text, newline='')))


class Sheet:
    """A CSV file of the page: what it says of itself, a line each before an empty one (`about`: {'Database': 'ENSDF 2026-09-01', …}
    under its `title`), and then its table, the names of its columns in `head` and its `rows`. A file with several tables has a
    line with its name over each, and they are `tables`: {name: (head, rows)}, of which head and rows are the first."""
    def __init__(self, text):
        blocks = [[]]
        for r in table(text):
            if any(r):
                blocks[-1].append(r)
            elif blocks[-1]:
                blocks.append([])
        blocks = [b for b in blocks if b]
        bare = len(blocks) < 2
        self.title = '' if bare else blocks[0][0][0]
        self.about = {} if bare else {r[0]: r[1] for r in blocks[0][1:] if len(r) > 1}
        rest = blocks if bare else blocks[1:]
        self.tables = {b[0][0]: (b[1], b[2:]) for b in rest if len(b[0]) == 1} if len(rest) > 1 else {}
        self.head, self.rows = next(iter(self.tables.values())) if self.tables else (rest[0][0], rest[0][1:])

    def column(self, name):
        i = self.head.index(name)
        return [r[i] for r in self.rows]


def near(p, q, by=3):
    return all(abs(a - b) <= by for a, b in zip(p, q))


def faint(p, q):
    """p is q drawn faint: far from it in some channel."""
    return max(abs(a - b) for a, b in zip(p, q)) > 30


def fixture_zip_b64(change=()):
    """A = 3 of the 2026-09-01 release as a database to open; change: (old, new) texts of one length, to make another of it."""
    with open(FIXTURE, encoding='latin-1', newline='') as f:
        text = f.read()
    for old, new in change:
        assert old in text and len(old) == len(new), old
        text = text.replace(old, new)
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, 'w', zipfile.ZIP_DEFLATED) as z:
        z.writestr('ensdf.003', text.encode('latin-1'))
    return base64.b64encode(buf.getvalue()).decode()


async def open_zip(page, name, b64):
    """A database of fixture_zip_b64 opened in the page, as by its Open button."""
    await page.ev(f"""(async () => {{ const b = Uint8Array.from(atob('{b64}'), (c) => c.charCodeAt(0)); await ENSDFPage.openFiles([new File([b], '{name}')]); }})()""")


# What stands out from what: the contrast of two colours, and the colours of a page's texts.
def contrast(fg, bg):
    def lum(c):
        ch = [v / 255 for v in c]
        ch = [v / 12.92 if v <= 0.03928 else ((v + 0.055) / 1.055) ** 2.4 for v in ch]
        return 0.2126 * ch[0] + 0.7152 * ch[1] + 0.0722 * ch[2]
    a, b = lum(fg), lum(bg)
    return (max(a, b) + 0.05) / (min(a, b) + 0.05)


COLOURS = """(() => { const rgb = (s) => (s.match(/[\\d.]+/g) || []).map(Number);
  /* An element's own text colour over the first background under it that is not see-through. */
  const pair = (sel) => { const e = document.querySelector(sel); if (!e) return null; let b = e, bg = [0, 0, 0, 0];
    while (b) { bg = rgb(getComputedStyle(b).backgroundColor); if (bg.length < 4 || bg[3] > 0.99) break; b = b.parentElement; }
    return [rgb(getComputedStyle(e).color).slice(0, 3), bg.slice(0, 3)]; };
  return Object.fromEntries(Object.entries(%s).map(([k, sel]) => [k, pair(sel)])); })()"""


async def _run(parts, names, jobs):
    room = asyncio.Semaphore(jobs)

    async def one(name):
        async with room:
            if jobs > 1:
                kept.set([])
            say(f'--- {name}')
            try:
                await parts[name]()
            except Exception as e:   # a part that cannot go on is a failure, and the others still run
                check(f'{name}: ran to its end', f'{type(e).__name__}: {e}'[:400], 'no exception')
            if jobs > 1:
                print('\n'.join(kept.get()), flush=True)

    # A task each, so that what one keeps is its own.
    await asyncio.gather(*[asyncio.ensure_future(one(n)) for n in names])


def run_parts(parts):
    """The parts named on the command line, or all of them. Ends the run: 0 when every check passed."""
    ap = argparse.ArgumentParser(description=f'the parts: {", ".join(parts)}')
    ap.add_argument('part', nargs='*', help='a part to run; all of them where none is named')
    ap.add_argument('--jobs', type=int, default=1, metavar='N', help='so many parts side by side, each with a window of its own')
    asked = ap.parse_args()
    unknown = [n for n in asked.part if n not in parts]
    if unknown:
        sys.exit(f'no part called {", ".join(unknown)}: the parts are {", ".join(parts)}')
    asyncio.run(_run(parts, asked.part or list(parts), max(1, asked.jobs)))
    print(f'\n{checks - len(failures)} of {checks} checks pass')
    if failures:
        print('failed:\n  ' + '\n  '.join(failures))
        sys.exit(1)
