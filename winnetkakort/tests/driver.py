"""What the browser tests of winnetkakort.html share (test-ui.py, test-ui-more.py,
test-looks.py).

Each test is a number of parts. A part has a tab of its own with storage of its
own (a browser context), so several run at the same time and any of them runs
alone:

    python3 winnetkakort/tests/test-ui.py              every part
    python3 winnetkakort/tests/test-ui.py phones sound only these

Keys, the mouse and a finger are trusted events (CDP Input), so the page's own
handling of them is what is tested. Nothing is given a length of time to happen
in: the page is asked until the thing is so.

The page's clock runs at a tenth of its pace: performance.now, which times an
answer, and whatever the page puts off by a quarter of a second or more. So a
machine at work never makes a quick answer a slow one, and a card never goes on
before the test has looked at it. Where time is what is tested the test moves
the clock on (Page.skip). A part that wants the real clock says so.

Ports: WK_HTTP_PORT (8847) for the server on the repository root, WK_CDP_PORT
(9347) for headless Chrome, WK_AT_ONCE (4) parts at a time. WK_SHOTS=<folder>
saves screenshots. WK_SLOWED=6 makes the page six times slower and
WK_PATIENCE=60 waits longer for it, to see that nothing here depends on speed.
"""
import asyncio
import base64
import json
import os
import sys
import time
import urllib.request
from datetime import date, timedelta
from urllib.parse import urlsplit

import websockets

HTTP = int(os.environ.get('WK_HTTP_PORT', '8847'))
CDP = int(os.environ.get('WK_CDP_PORT', '9347'))
AT_ONCE = int(os.environ.get('WK_AT_ONCE', '4'))
ORIGIN = f'http://127.0.0.1:{HTTP}'
URL = f'{ORIGIN}/winnetkakort.html'
SHOTS = os.environ.get('WK_SHOTS')
PATIENCE = float(os.environ.get('WK_PATIENCE', '20'))  # seconds before a wait gives up
LOOKS = 8  # and never before it has looked this many times
SLOWED = float(os.environ.get('WK_SLOWED', '1'))  # how many times slower the page's thread is made

NAMED = {
    'Enter': ('Enter', 13, '\r'), ' ': ('Space', 32, ' '), 'Tab': ('Tab', 9, ''), 'Escape': ('Escape', 27, ''),
    'ArrowRight': ('ArrowRight', 39, ''), 'ArrowLeft': ('ArrowLeft', 37, ''), 'ArrowUp': ('ArrowUp', 38, ''),
    'ArrowDown': ('ArrowDown', 40, ''), 'Home': ('Home', 36, ''), 'End': ('End', 35, ''), 'Backspace': ('Backspace', 8, ''),
}

# The page's clock: slower, and moved on when a test says so. What is due when
# it is moved on comes then, in its order.
CLOCK = """(() => {
  const real = performance.now.bind(performance), start = real(), waiting = new Map();
  const set = window.setTimeout.bind(window), clear = window.clearTimeout.bind(window);
  let more = 0, last = 1e9;
  performance.now = () => start + (real() - start) * RATE + more;
  const wait = (id, w) => {
    clear(w.timer);
    w.timer = set(() => { waiting.delete(id); w.run(); }, Math.max(0, w.due - performance.now()) / RATE);
  };
  window.setTimeout = (f, ms, ...rest) => {
    if (!(ms >= 250)) return set(f, ms, ...rest);
    const w = { run: () => f(...rest), due: performance.now() + ms };
    waiting.set(++last, w);
    wait(last, w);
    return last;
  };
  window.clearTimeout = id => {
    const w = waiting.get(id);
    clear(w ? w.timer : id);
    waiting.delete(id);
  };
  // A machine at work can leave a window undrawn for half a minute, and what
  // moves in it stands still: it is finished when its time is long past.
  const first = new WeakMap(), still = () => {
    for (const a of document.getAnimations()) {
      const t = a.effect && a.effect.getComputedTiming();
      if (!t || a.playState !== 'running' || t.endTime === Infinity) continue;
      if (!first.has(a)) first.set(a, real());
      else if (real() - first.get(a) > t.endTime + 2000) a.finish();
    }
    set(still, 500);
  };
  set(still, 500);
  window.__skip = ms => {
    more += ms;
    for (const [id, w] of [...waiting].sort((a, b) => a[1].due - b[1].due)) wait(id, w);
  };
})()"""

# The keys of a Swedish keyboard's signs, by the code Windows gives them: a
# sign's own number is another key's (that of ! is Page Up).
SIGNS = {',': 188, '-': 189, '.': 190}

# A phone's keyboard, which lies over the page, and two fingers that make it all
# larger, as the browser tells of them. Without a window Chrome has neither.
KEYBOARD = """((height, zoom, up) => {
  const told = window.__told ??= window.visualViewport;
  Object.defineProperty(window, 'visualViewport', { configurable: true, value: { width: innerWidth / zoom, height, scale: zoom, offsetTop: up, offsetLeft: 0 } });
  told.dispatchEvent(new Event(up ? 'scroll' : 'resize'));
})(%s, %s, %s)"""

# What an iPhone leaves for a page when it prints, in points: of A4, and of the American letter it now and then counts its
# papers by. Its Safari goes by neither the size nor the margins a page asks for, and has rules of its own.
IPHONE = ((497.5, 705), (514, 655))
ON_AN_IPHONE = """((width, height) => {
  const own = [], look = rules => { for (const r of rules) if (r.conditionText === '(-webkit-touch-callout: none)') own.push(...[...r.cssRules].map(o => o.cssText)); else if (r.cssRules) look(r.cssRules); };
  for (const s of document.styleSheets) look(s.cssRules);
  document.head.insertAdjacentHTML('beforeend', `<style id="iphone">@page { size: ${width}pt ${height}pt !important; margin: 0 !important } @page diplom { margin: 0 !important } @media print { ${own.join(' ')} }</style>`);
})(%s, %s)"""

READY = "typeof WK !== 'undefined' && document.querySelectorAll('.wk-tile').length > 0"


class Stopped(Exception):
    """A part that cannot go on: what it waited for never came."""


def quote(text):
    return json.dumps(text)


def count(pdf):
    """The pages of a PDF, Chrome's or Safari's."""
    return pdf.count(b'/Type /Page') - pdf.count(b'/Type /Pages')


def day(n=0):
    """The day n days from today, as the page writes it."""
    return (date.today() + timedelta(days=n)).isoformat()


def swedish(x):
    """The answer as a child types it: decimal comma, hyphen for minus."""
    s = f'{x:.10f}'.rstrip('0').rstrip('.') if isinstance(x, float) else str(x)
    return s.replace('.', ',')


def rec(kind='kan', ago=0, n=1, step=1, t=2000):
    """A card's record: known, on its way or missed, last answered so many days ago."""
    s, w = {'kan': (n, 0), 'nara': (1, 1), 'ova': (0, 1)}[kind]
    return {'n': max(n, s + w), 'w': w, 's': s, 't': t, 'd': day(-ago), 'b': step if kind == 'kan' else 0}


def table(n, **kw):
    """The ten cards of a table, all with such a record."""
    return {f'mul:{k}:{n}': rec(**kw) for k in range(1, 11)}


def store(own=(), others=(), **profile):
    """A store as the page keeps it, with Elsa in it and whoever else is given."""
    me = {'name': 'Elsa', 'look': 'kvot', 'settings': {}, 'facts': {}, 'best': {}, 'minute': {}, 'days': {}, 'folded': [], 'last': '', 'round': None, **profile}
    return {'v': 1, 'current': 'p1', 'profiles': {'p1': me, **{f'p{i + 2}': o for i, o in enumerate(others)}}, 'own': list(own)}


OWN = [{'id': 'e1', 'name': 'Läxa vecka 51', 'text': '7·8\n12·13\n45+38\n25 % av 80'},
       {'id': 'e2', 'name': 'Djuren', 'text': 'Hur många ben har en spindel? = 8\nHur många ben har en myra? = 6'}]


class Page:
    """A tab with storage of its own, or another tab beside one of those."""

    def __init__(self, bws, name):
        self.bws, self.name = bws, name
        self.n, self.pending, self.sid = 0, {}, None
        self.errors, self.lines, self.checks, self.failed = [], [], 0, []
        self.pressed = None  # where a finger or the mouse was last

    # ── the browser ───────────────────────────────────────────────────────

    async def call(self, method, params=None, timeout=240):
        self.n += 1
        i = self.n
        msg = {'id': i, 'method': method, 'params': params or {}}
        if self.sid and not method.startswith('Target.'):
            msg['sessionId'] = self.sid
        fut = asyncio.get_running_loop().create_future()
        self.pending[i] = fut
        await self.bws.send(json.dumps(msg))
        r = await asyncio.wait_for(fut, timeout)
        if 'error' in r:
            raise Stopped(f'{method}: {r["error"].get("message")}')
        return r.get('result', {})

    async def pump(self):
        try:
            await self.listen()
        finally:
            for fut in self.pending.values():  # nothing more is coming
                if not fut.done():
                    fut.set_exception(Stopped('the browser is gone'))

    async def listen(self):
        async for raw in self.bws:
            r = json.loads(raw)
            if r.get('method') == 'Runtime.exceptionThrown':
                d = r['params']['exceptionDetails']
                self.errors.append(str(d.get('exception', {}).get('description') or d.get('text', ''))[:300])
            if r.get('method') == 'Runtime.consoleAPICalled' and r['params']['type'] == 'error':
                self.errors.append(' '.join(str(a.get('value', a.get('description', ''))) for a in r['params']['args'])[:300])
            fut = self.pending.pop(r['id'], None) if 'id' in r else None
            if fut and not fut.done():
                fut.set_result(r)

    async def open(self, context=None, rate=0.1):
        self.own_context = context is None
        self.context = context or (await self.call('Target.createBrowserContext'))['browserContextId']
        # a window of its own: a tab behind another is out of sight, and what moves in it stands still
        self.target = (await self.call('Target.createTarget', {'url': 'about:blank', 'browserContextId': self.context, 'newWindow': True}))['targetId']
        self.sid = (await self.call('Target.attachToTarget', {'targetId': self.target, 'flatten': True}))['sessionId']
        for m in ('Runtime.enable', 'Page.enable', 'Network.enable'):
            await self.call(m)
        await self.call('Network.setCacheDisabled', {'cacheDisabled': True})
        if SLOWED > 1:
            await self.call('Emulation.setCPUThrottlingRate', {'rate': SLOWED})
        await self.media()
        if rate != 1:
            await self.call('Page.addScriptToEvaluateOnNewDocument', {'source': CLOCK.replace('RATE', str(rate))})

    async def close(self):
        try:
            await self.call('Target.closeTarget', {'targetId': self.target}, 20)
            if self.own_context:
                await self.call('Target.disposeBrowserContext', {'browserContextId': self.context}, 20)
        except (Stopped, asyncio.TimeoutError):
            pass  # it goes with the browser
        await self.bws.close()

    async def beside(self):
        """Another tab with the same storage."""
        other = await connect(f'{self.name} (the other tab)')
        await other.open(self.context)
        return other

    async def ev(self, expr):
        res = await self.call('Runtime.evaluate', {'expression': expr, 'returnByValue': True, 'awaitPromise': True})
        if 'exceptionDetails' in res:
            return 'EXCEPTION: ' + str(res['exceptionDetails'].get('exception', {}).get('description', ''))[:300]
        return res.get('result', {}).get('value')

    async def js(self, expr):
        """A value of any shape, by JSON: an element or a map would come back empty otherwise."""
        got = await self.ev(f'JSON.stringify({expr})')
        if isinstance(got, str) and got.startswith('EXCEPTION'):
            raise Stopped(f'{expr[:120]}: {got}')
        return json.loads(got) if got is not None else None

    # ── waiting ───────────────────────────────────────────────────────────

    async def until(self, expr, want=True, seconds=None):
        """Ask until `expr` is `want`; what it was last, if it never is.

        A machine at work can leave one question unanswered for longer than
        the patience there is, so it is not over before a few have been."""
        end, asked = time.monotonic() + (seconds or PATIENCE), 0
        while True:
            got = await self.ev(expr)
            asked += 1
            if got == want or (time.monotonic() > end and asked >= LOOKS):
                return got
            await asyncio.sleep(0.03)

    async def need(self, expr, want=True, seconds=None):
        """As until, for what the rest of the part stands on."""
        got = await self.until(expr, want, seconds)
        if got != want:
            raise Stopped(f'never {want!r}: {expr[:160]} (last {got!r})')
        return got

    async def skip(self, ms):
        """Move the page's clock on."""
        await self.ev(f'window.__skip({ms})')

    # ── hands ─────────────────────────────────────────────────────────────

    async def key(self, k, modifiers=0, held=0):
        """A key, held down until it has repeated so many times, half a second between them."""
        if k in NAMED:
            code, vk, text = NAMED[k]
        else:
            letter = k.isascii() and k.isalpha()
            code, vk, text = f'Digit{k}' if k.isdigit() else f'Key{k.upper()}' if letter else '', ord(k.upper()) if letter or k.isdigit() else SIGNS.get(k, 0), k
        down = {'type': 'keyDown', 'key': k, 'code': code, 'windowsVirtualKeyCode': vk, 'modifiers': modifiers}
        if text and not modifiers:
            down['text'] = text
        await self.call('Input.dispatchKeyEvent', down)
        for _ in range(held):
            await self.skip(500)
            await self.call('Input.dispatchKeyEvent', {**down, 'autoRepeat': True})
        await self.call('Input.dispatchKeyEvent', {'type': 'keyUp', 'key': k, 'code': code, 'windowsVirtualKeyCode': vk, 'modifiers': modifiers})

    async def type(self, text):
        for ch in text:
            await self.key(ch)

    async def paste(self, text):
        await self.call('Input.insertText', {'text': text})

    async def spot(self, selector):
        """The middle of an element, once it is in view, stands still and is what a press there would reach."""
        find = f"""(e => {{
          if (!e || !e.getClientRects().length) return null;
          e.scrollIntoView({{ block: 'center' }});
          const r = e.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2, hit = document.elementFromPoint(x, y);
          return hit && (e.contains(hit) || hit.contains(e)) && !e.disabled ? [x, y] : null;
        }})(document.querySelector({quote(selector)}))"""
        end, asked, last = time.monotonic() + PATIENCE, 0, None
        while time.monotonic() < end or asked < LOOKS:
            at = await self.ev(find)
            asked += 1
            if isinstance(at, str):
                raise Stopped(f'{selector}: {at}')
            if at and at == last:
                return at
            last = at
            await asyncio.sleep(0.03)
        raise Stopped(f'nothing to press at {selector}: ' + str(await self.ev(f"""(e => {{
          if (!e) return 'it is not there';
          const r = e.getBoundingClientRect(), hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2), box = document.querySelector('dialog[open]');
          return `${{[r.left, r.top, r.width, r.height].map(Math.round)}} in ${{innerWidth}} × ${{innerHeight}}${{e.disabled ? ', switched off' : ''}}, there is ${{hit ? hit.id || hit.className || hit.tagName : 'nothing'}}${{box ? `, ${{box.id}} is open` : ''}}`;
        }})(document.querySelector({quote(selector)}))""")))

    async def click(self, selector):
        """A real click, with the mouse: unlike element.click(), it counts as the
        tap after which a browser lets a page make sound."""
        await self.mouse(*await self.apart(*await self.spot(selector)))

    async def tap(self, selector):
        """A finger, on a page that has touch."""
        await self.finger(*await self.apart(*await self.spot(selector)))

    async def apart(self, x, y):
        """A press where the last one was is one of its own, not the second of two quick ones."""
        if self.pressed and abs(x - self.pressed[0]) < 40 and abs(y - self.pressed[1]) < 40:
            if not await self.ev('!!window.__skip && (window.__skip(401), true)'):  # the real clock
                await asyncio.sleep(0.45)
        return x, y

    async def mouse(self, x, y):
        """A click on a place, whatever is there now."""
        self.pressed = x, y
        for kind in ('mousePressed', 'mouseReleased'):
            await self.call('Input.dispatchMouseEvent', {'type': kind, 'x': x, 'y': y, 'button': 'left', 'clickCount': 1})

    async def finger(self, x, y):
        """A tap on a place, whatever is there now."""
        self.pressed = x, y
        await self.call('Input.dispatchTouchEvent', {'type': 'touchStart', 'touchPoints': [{'x': x, 'y': y}]})
        await self.call('Input.dispatchTouchEvent', {'type': 'touchEnd', 'touchPoints': []})

    async def file(self, selector, path):
        """A file chosen in a file field."""
        node = await self.call('DOM.getDocument')
        field = await self.call('DOM.querySelector', {'nodeId': node['root']['nodeId'], 'selector': selector})
        await self.call('DOM.setFileInputFiles', {'files': [path], 'nodeId': field['nodeId']})

    # ── the page ──────────────────────────────────────────────────────────

    async def media(self, *features, media=''):
        """Light, whatever this machine is set to, and what else is asked for."""
        await self.call('Emulation.setEmulatedMedia', {
            'media': media, 'features': [{'name': 'prefers-color-scheme', 'value': 'light'}, *({'name': n, 'value': v} for n, v in features)]})

    async def size(self, width, height, mobile=False):
        await self.call('Emulation.setDeviceMetricsOverride', {'width': width, 'height': height, 'deviceScaleFactor': 1, 'mobile': mobile})
        await self.call('Emulation.setTouchEmulationEnabled', {'enabled': mobile, 'maxTouchPoints': 5 if mobile else 1})

    async def shape(self, width, height):
        """The phone is turned, or its keyboard makes the page lower: once the page has taken it in."""
        await self.size(width, height, mobile=True)
        await self.need(f"innerHeight === {height} && document.documentElement.style.getPropertyValue('--wk-vh') === '{height}px'")

    async def covered(self, height, zoom=1, up=0):
        """This much of the page is seen, and it is as large as before."""
        await self.ev(KEYBOARD % (height, zoom, up))

    async def go(self, address=URL, ready=READY):
        await self.call('Page.navigate', {'url': address})
        await self.need(f"location.pathname === {quote(urlsplit(address).path)} && document.readyState === 'complete' && {ready}")

    async def load(self, width=1400, height=900, theme='light', storage=None, mobile=False, address=URL, ready=READY):
        """A fresh page in this theme, its storage as given (None: nothing stored).

        The storage is written from another page of the same origin, so the
        page under test finds it on its first load, as a returning visitor's."""
        await self.size(width, height, mobile)
        await self.call('Page.navigate', {'url': f'{ORIGIN}/robots.txt'})
        await self.need("location.pathname === '/robots.txt' && document.readyState === 'complete'")
        if storage is not None and not isinstance(storage, str):
            storage = json.dumps(storage)
        await self.ev(f"localStorage.clear(); localStorage.setItem('kvot-theme', {quote(theme)});"
                      + (f"localStorage.setItem('winnetkakort.v1', {quote(storage)});" if storage is not None else ''))
        await self.go(address, ready)

    async def reload(self, ready=READY):
        """The same page again, storage kept."""
        await self.ev('window.__before = 1')
        await self.call('Page.reload', {'ignoreCache': True})
        await self.need(f"!window.__before && document.readyState === 'complete' && {ready}")

    async def rest(self):
        """Past what moves for a moment: a card that turns is wider than one that has turned."""
        await self.need("document.getAnimations().every(a => a.playState !== 'running' || a.effect.getTiming().iterations === Infinity || a.effect.getTiming().duration > 2000)")

    async def shot(self, name):
        if not SHOTS:
            return
        os.makedirs(SHOTS, exist_ok=True)
        await self.rest()
        r = await self.call('Page.captureScreenshot', {'format': 'png'})
        with open(os.path.join(SHOTS, name), 'wb') as f:
            f.write(base64.b64decode(r['data']))

    async def pdf(self, name='', iphone=None):
        """The page as printed, on the paper it asks for or on one of an iPhone's."""
        if iphone:
            await self.ev(ON_AN_IPHONE % iphone)
        r = await self.call('Page.printToPDF', {'preferCSSPageSize': True, 'printBackground': True})
        if iphone:
            await self.ev("document.getElementById('iphone').remove()")
        data = base64.b64decode(r['data'])
        if SHOTS and name:
            os.makedirs(SHOTS, exist_ok=True)
            with open(os.path.join(SHOTS, name), 'wb') as f:
                f.write(data)
        return data

    async def sheets(self, name=''):
        """How many papers it takes: as the page asks for them, and the two ways an iPhone counts."""
        return [count(await self.pdf(name)), *[count(await self.pdf(iphone=paper)) for paper in IPHONE]]

    # ── practising ────────────────────────────────────────────────────────

    async def text(self, selector):
        return await self.ev(f"(e => e && e.textContent)(document.querySelector({quote(selector)}))")

    async def round(self):
        return await self.js('WK.inspect().round')

    async def me(self):
        """The record of whoever practises, as it lies in memory."""
        return await self.js('(s => s.profiles[s.current])(WK.inspect().store)')

    async def kept(self):
        """The same as it lies in the storage, where a reload finds it."""
        return await self.js("(s => s.profiles[s.current])(JSON.parse(localStorage.getItem('winnetkakort.v1')))")

    async def phase(self, want):
        return await self.need('(r => r && r.phase)(WK.inspect().round)', want)

    async def turned(self):
        """The time it takes a card to turn: until then no press goes on from a miss, or says which pile."""
        await self.skip(450)

    async def flipped(self):
        """A card turned by hand has turned, and waits to be told which pile."""
        await self.phase('judge')
        await self.turned()

    async def choose(self, *ids):
        """These piles and no others, by the page's own buttons."""
        await self.ev("document.querySelector('[data-on-click=\"wk:clear\"]').click()")
        for i in ids:
            await self.ev(f"document.querySelector('.wk-tile[data-set=\"{i}\"]').click()")

    async def start(self, *ids):
        if ids:
            await self.choose(*ids)
        await self.ev("document.getElementById('wk-start').click()")
        await self.phase('answer')
        # past the card's coming in, which scales it while it runs
        await self.need("document.getElementById('wk-card').getAnimations().length === 0")

    async def setting(self, name, value):
        await self.ev(f"document.querySelector('#wk-settings input[name={name}][value=\"{value}\"]').click()")

    async def act(self, action):
        """The button on show that does this."""
        done = await self.ev(f"(b => b ? (b.click(), true) : false)([...document.querySelectorAll('[data-on-click=\"{action}\"]')].find(b => b.getClientRects().length))")
        if done is not True:
            raise Stopped(f'no button for {action}')

    async def play_card(self, answer=None, advance=True):
        """Answer the card in front of us, by keyboard; the round after it."""
        await self.phase('answer')
        r = await self.round()
        await self.ev("document.getElementById('wk-input').focus()")
        await self.type(swedish(r['answer']) if answer is None else answer)
        await self.key('Enter')
        await self.need(f"(r => !r || r.phase !== 'answer' || r.i > {r['i']})(WK.inspect().round)")
        after = await self.round()
        if advance:
            if after and after['phase'] == 'feedback':  # with the real clock it may have gone on already
                if after['ova'] > r['ova']:
                    await self.turned()
                await self.key('Enter')
            await self.need(f"(r => !r || r.phase === 'done' || (r.i > {r['i']} && r.phase === 'answer'))(WK.inspect().round)")
        return after

    async def play_round(self, wrong=()):
        """Every card left of the round, right except the ones listed by index."""
        r = await self.round()
        for i in range(r['i'], r['n']):
            await self.play_card('999' if i in wrong else None)
        await self.need("!document.getElementById('wk-summary').hidden")

    # ── checks ────────────────────────────────────────────────────────────

    async def hidden(self, when):
        """What the scripts hide is out of sight: a display of its own wins over the attribute."""
        self.check(f'{when}: nothing hidden is on show',
                   await self.js("[...document.querySelectorAll('[hidden]')].filter(e => e.getClientRects().length).map(e => e.id || e.className || e.tagName)"), [])

    def check(self, label, got, want=True):
        self.checks += 1
        ok = got == want
        self.lines.append(f'{"ok  " if ok else "FAIL"}  {label}' + ('' if ok else f': {got!r} (expected {want!r})'))
        if not ok:
            self.failed.append(label)

    async def no_errors(self, label='no script errors'):
        self.check(label, self.errors, [])


async def connect(name):
    ver = json.loads(await asyncio.to_thread(lambda: urllib.request.urlopen(f'http://127.0.0.1:{CDP}/json/version', timeout=30).read()))
    # no pings: on a machine at work the browser can be longer than their patience with an answer
    page = Page(await websockets.connect(ver['webSocketDebuggerUrl'], max_size=200 * 1024 * 1024, ping_interval=None), name)
    page.pumping = asyncio.create_task(page.pump())
    return page


async def run_part(name, part, gate):
    async with gate:
        t0 = time.monotonic()
        page = await connect(name)
        await page.open(rate=getattr(part, 'rate', 0.1))
        try:
            await asyncio.wait_for(part(page), 400)
        except Exception as e:  # whatever it was, the other parts go on
            page.check(f'the part goes to its end [{type(e).__name__}: {str(e)[:260]}] script errors: {page.errors[:2]}', False)
        finally:
            await page.close()
        print(f'\n── {name}: {page.checks - len(page.failed)} of {page.checks}, {time.monotonic() - t0:.0f} s')
        print('\n'.join(page.lines), flush=True)
        return page


def main(parts):
    """Run the parts named on the command line, or all; exit 0 when every check passes."""
    parts = {f.__name__: f for f in parts}
    names = sys.argv[1:] or list(parts)
    unknown = [n for n in names if n not in parts]
    if unknown:
        sys.exit(f'no part {", ".join(unknown)}; there are {", ".join(parts)}')

    async def every():
        gate = asyncio.Semaphore(AT_ONCE)
        return await asyncio.gather(*(run_part(n, parts[n], gate) for n in names))

    t0 = time.monotonic()
    pages = asyncio.run(every())
    checks, failed = sum(p.checks for p in pages), [f'{p.name}: {label}' for p in pages for label in p.failed]
    print(f'\n{checks - len(failed)} of {checks} checks passed, in {time.monotonic() - t0:.0f} s.')
    for f in failed:
        print('FAIL ', f)
    sys.exit(1 if failed else 0)


def real_clock(part):
    """For a part that wants the clock as it is."""
    part.rate = 1
    return part
