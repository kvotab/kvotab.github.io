"""The edge between a page's settings and its work area, dragged by a finger.

Eleven tool pages have a panel at one side, most of them with the settings at the
left, and the edge between the panel and the rest is dragged to make it wider
or narrower. By a
mouse that always worked. A finger that moves on a page is taken to scroll it,
though, and what it was dragging is taken away from it after a few pixels
(pointercancel), unless the thing dragged says that it is not for scrolling
(touch-action: none). The edges did not say so until 2026-12-23 and 24, and by a
finger they moved a few pixels and stopped. For each page, with real touches on
a page as large as a tablet on its side:

  - the edge goes along with a finger, as far as the finger goes, and the
    browser takes nothing away from it, also where the finger wanders up or
    down on the way;
  - it can be taken hold of beside it, on either side, as a finger is wider
    than the edge, and moves from where it is held: it does not jump to the
    finger first;
  - a short drag is not a tap: to a browser a finger that has gone only a
    little way has tapped as well (in Chrome up to 15 px, in Safari further),
    and the tap goes to the nearest thing that can be pressed. A short drag
    beside a button pressed the button, here and in the Safari of a simulated
    iPad (2026-12-23: Run, and another set of dose coefficients), until the
    edges said that a finger that has moved does not tap. Two quick taps still
    are a double click, which on most of the pages gives the edge its own place
    back;
  - all that can be pressed near it can still be pressed: no button, link or
    field has the edge over it;
  - the width is there at the next visit;
  - on a phone on its side it goes along too; on an upright one, where the
    panel is above the rest, there is no edge.

And with a mouse, on a wide window: the edge takes no more room than its own,
since the panel's scroll bar is just beside it; it moves from where it is held,
one pixel for one; let go of, it stays; and the other button, which opens a
menu in which its release is lost, does not take hold of it. Drawn as far as it
goes on a large screen, it gives way when the window is made smaller, or the
page is opened again in a smaller one: else the panel had all of the window,
and the edge lay outside it, where no mouse could draw it back.

Along the edge there is a line while it is held, and when it is let go of, by a
finger or a mouse, nothing of the line is left. On FARF31, SimpleFunctions and
facsimile it stayed until 2026-12-24: they give the edge the keyboard at a press,
for its arrow keys, and the browser marked where the keyboard was. The arrow keys
have to go on with the edge after a press all the same, and whoever comes to it
by the Tab key has to see the line, which says where the keyboard is.

rtm.html has a second edge, over the area with its Run button, which goes up
and down. It is held to the same, and is there on a phone as well.

(smui.html has more of them between the parts of its work area, which its own
smui/tests/test-ui-dock.py tries.)

Serve the repository and start headless Chrome (the recipe is in README.md),
by default on ports 8765 and 9222; SITE_HTTP_PORT and SITE_CDP_PORT choose
others. EDGE_PAGES (comma-separated names without .html) runs some of the
pages only. Exit status is 0 when every check passes.
"""
import asyncio, json, os, sys, time, urllib.request
import websockets

HTTP = int(os.environ.get('SITE_HTTP_PORT', '8765'))
CDP = int(os.environ.get('SITE_CDP_PORT', '9222'))
LIMIT = float(os.environ.get('SITE_WAIT', '60'))  # seconds a page has for what is waited for
AT_ONCE = 3
FINGER = {'radiusX': 10, 'radiusY': 10}  # as wide as a finger is on the glass, which is what a browser looks for things to press under

# page: its edges, each with the panel it makes larger, and which way that is
PAGES = {
    'FARF31': [('#f31Resize', '#f31Side', 'right')],
    'SimpleFunctions': [('#sfResize', '#sfSide', 'right')],
    'distributions': [('#dsResize', '#dsSide', 'right')],
    'dose_coefficients': [('#dcResize', '#dcSide', 'right')],
    'ensdf': [('#nzResize', '#nzPanel', 'left')],
    'erosion_corrosion': [('#ecResize', '#ecSide', 'right')],
    'facsimile': [('#facResize', '#facSide', 'right')],
    'rtm': [('#rtmResize', '#rtmSide', 'right'), ('#rtmFootResize', '#rtmSideFoot', 'up')],
    'skbref': [('#side-resize', '.sr-side', 'right')],
    'smui': [('.sm-handle', '.sm-side', 'right')],
    'zoterify': [('#zfResize', '.zf-side', 'right')],
}
NO_KEYS = {'rtm', 'skbref', 'smui'}  # where a press on an edge does not bring the keyboard to it, so that the arrow keys do not go on with it
NO_TAB = {'#rtmResize'}  # what the Tab key does not come to
NEAR = {'smui': 9}  # how far from its middle an edge can be taken hold of, where that is not 11 px
# What the work area shows once something is open in it, where that brings buttons beside the edge: how it is opened, and what has come then.
OPENED = {'smui': ("document.querySelector('.sm-exitem').click()", "!!document.querySelector('.sm-gridbar')")}

FIRST = r"""(() => {
  window.__errors = [];
  addEventListener('error', (e) => window.__errors.push(String(e.message)));
  addEventListener('unhandledrejection', (e) => window.__errors.push('rejected: ' + e.reason));
  // Which edges the page has made to work, and how often the browser has taken a pointer away.
  window.__works = new Set();
  window.__taken = 0;
  const add = EventTarget.prototype.addEventListener;
  EventTarget.prototype.addEventListener = function (type, ...rest) {
    if (type === 'pointerdown' && this instanceof Element) window.__works.add(this);
    return add.call(this, type, ...rest);
  };
  addEventListener('pointercancel', () => { window.__taken += 1; }, true);
  window.__tapped = { click: [], dblclick: [] };
  for (const kind of ['click', 'dblclick']) addEventListener(kind, (e) => window.__tapped[kind].push(e.target.id || e.target.className || e.target.tagName), true);
  // How an edge is drawn, the line along it among the rest, in whichever part of it a page has that.
  window.__drawn = (edge) => [null, '::before', '::after'].map((part) => {
    const s = getComputedStyle(document.querySelector(edge), part);
    return [s.backgroundColor, s.borderColor, s.boxShadow, s.outlineStyle, s.opacity].join(' ');
  }).join(' | ');
  // What can be pressed or typed in, at a place where the edge lies over it: for the edge at the side, anywhere on the
  // page; for the one over the Run button, among what is under it (the list above it goes on beneath its foot).
  window.__covered = (edge, among) => {
    const e = document.querySelector(edge), out = new Set();
    const without = (x, y) => { e.style.pointerEvents = 'none'; const on = document.elementFromPoint(x, y); e.style.pointerEvents = ''; return on; };
    for (const b of document.querySelectorAll(`${among} :is(button, a[href], input, select, textarea, summary, label, [role=tab], [role=button])`)) {
      const r = b.getBoundingClientRect();
      if (r.width < 4 || r.height < 4) continue;
      for (const x of [r.left + 1, r.left + r.width / 2, r.right - 1]) for (const y of [r.top + 1, r.top + r.height / 2, r.bottom - 1]) {
        if (e.contains(document.elementFromPoint(x, y)) && b.contains(without(x, y))) out.add(`${b.id || b.tagName} ${b.textContent.trim().slice(0, 20)}`);
      }
    }
    return [...out];
  };
})();"""


class Browser:
    def __init__(self, ws):
        self.ws, self.n, self.waiting = ws, 0, {}
        self.reader = asyncio.create_task(self.read())

    async def read(self):
        async for message in self.ws:
            message = json.loads(message)
            waiting = self.waiting.pop(message.get('id'), None)
            if waiting and not waiting.done():
                waiting.set_result(message)

    async def call(self, method, params=None, session=None):
        self.n += 1
        n, self.waiting[n] = self.n, asyncio.get_running_loop().create_future()
        await self.ws.send(json.dumps({'id': n, 'method': method, 'params': params or {}, **({'sessionId': session} if session else {})}))
        reply = await asyncio.wait_for(self.waiting[n] if n in self.waiting else asyncio.sleep(0), 120)
        if 'error' in reply:
            raise RuntimeError(f'{method}: {reply["error"]}')
        return reply['result']


class Page:
    def __init__(self, browser, name):
        self.b, self.name, self.lines, self.passed = browser, name, [], 0

    def check(self, label, got, want=True):
        ok = got == want and isinstance(got, bool) == isinstance(want, bool)
        self.passed += ok
        self.lines.append(('ok    ' if ok else 'FAIL  ') + f'{self.name}: {label}' + ('' if ok else f': {got!r}' + ('' if want is True else f' (expected {want!r})')))

    def call(self, method, params=None):
        return self.b.call(method, params, self.session)

    async def ev(self, expression):
        r = await self.call('Runtime.evaluate', {'expression': expression, 'awaitPromise': True, 'returnByValue': True})
        if 'exceptionDetails' in r:
            raise RuntimeError('the page threw: ' + json.dumps(r['exceptionDetails'])[:300])
        return r['result'].get('value')

    async def settle(self, expression, want, limit=LIMIT):
        """Asked until the expression gives what is wanted; what it gave last, for a check to judge."""
        end = time.monotonic() + limit
        while True:
            got = await self.ev(expression)
            if got == want or time.monotonic() >= end:
                return got
            await asyncio.sleep(0.05)

    async def frames(self, n=2):
        await self.ev('new Promise((r) => { let n = %d; const f = () => (n-- > 0 ? requestAnimationFrame(f) : r(1)); f(); })' % n)

    async def size(self, width, height, mobile):
        await self.call('Emulation.setDeviceMetricsOverride', {'width': width, 'height': height, 'deviceScaleFactor': 1, 'mobile': mobile})
        await self.call('Emulation.setTouchEmulationEnabled', {'enabled': mobile})
        await self.settle(f'innerWidth === {width} && innerHeight === {height}', True, 10)
        await self.frames()

    async def open(self):
        self.context = (await self.b.call('Target.createBrowserContext', {'disposeOnDetach': True}))['browserContextId']
        target = (await self.b.call('Target.createTarget', {'url': 'about:blank', 'browserContextId': self.context}))['targetId']
        self.session = (await self.b.call('Target.attachToTarget', {'targetId': target, 'flatten': True}))['sessionId']
        for method in ('Page.enable', 'Runtime.enable'):
            await self.call(method)
        await self.call('Page.addScriptToEvaluateOnNewDocument', {'source': FIRST})
        await self.call('Emulation.setEmulatedMedia', {'features': [{'name': 'prefers-reduced-motion', 'value': 'reduce'}]})

    async def load(self, edges):
        """The page loaded afresh, its edges ready to be dragged."""
        await self.call('Page.navigate', {'url': 'about:blank'})
        await self.settle('location.href', 'about:blank')
        await self.call('Page.navigate', {'url': f'http://127.0.0.1:{HTTP}/{self.name}.html'})
        ready = f"document.readyState === 'complete' && {json.dumps([e for e, _, _ in edges])}.every((e) => window.__works?.has(document.querySelector(e)))"
        if await self.settle(ready, True) is not True:
            raise RuntimeError(f'the page or its edge never came: {await self.ev("[document.readyState, [...(window.__works || [])].map((e) => e.id || e.className).join()]")}')
        await self.frames(4)

    async def box(self, selector):
        """Where a thing is, once it stands still: left, top, right, bottom."""
        last = None
        for _ in range(200):
            now = await self.ev(f'(() => {{ const r = document.querySelector({json.dumps(selector)})?.getBoundingClientRect(); return r ? [r.left, r.top, r.right, r.bottom] : null; }})()')
            if now and now == last:
                return now
            last = now
            await self.frames(1)
        raise RuntimeError(f'{selector} does not stand still: {last}')

    async def finger(self, x, y, across, down, steps=10):
        """A finger put down in the window, drawn so far to the right and so far down, and lifted."""
        for k in range(steps + 1):
            await self.call('Input.dispatchTouchEvent', {'type': 'touchMove' if k else 'touchStart', 'touchPoints': [{'x': x + across * k / steps, 'y': y + down * k / steps, **FINGER}]})
            await self.frames(1)
        await self.call('Input.dispatchTouchEvent', {'type': 'touchEnd', 'touchPoints': []})
        await self.frames(3)

    async def two_taps(self, x, y):
        """Two quick taps: quick by the times the events carry, however slow the computer is."""
        at = time.time()
        for after in (0, 0.12):
            await self.call('Input.dispatchTouchEvent', {'type': 'touchStart', 'timestamp': at + after, 'touchPoints': [{'x': x, 'y': y, **FINGER}]})
            await self.call('Input.dispatchTouchEvent', {'type': 'touchEnd', 'timestamp': at + after + 0.04, 'touchPoints': []})
        await self.frames(3)

    async def key(self, name, code, shift=False):
        for kind in ('rawKeyDown', 'keyUp'):
            await self.call('Input.dispatchKeyEvent', {'type': kind, 'key': name, 'code': name, 'windowsVirtualKeyCode': code, 'modifiers': 8 if shift else 0})
        await self.frames()

    async def mouse(self, kind, x, y, button='left', held=1):
        await self.call('Input.dispatchMouseEvent', {'type': kind, 'x': x, 'y': y, 'button': 'none' if kind == 'mouseMoved' and not held else button,
                                                     'buttons': 0 if kind == 'mouseReleased' or not held else {'left': 1, 'right': 2}[button], 'clickCount': 0 if kind == 'mouseMoved' else 1})


async def run(page, edges):
    """One page: by a finger, at the next visit, on a phone, and by the mouse."""
    await page.open()
    await page.size(1180, 820, True)
    await page.load(edges)
    left = {}
    for edge, panel, way in edges:
        which = 'the edge' if len(edges) == 1 else f'the edge {edge}'
        up, out = way == 'up', -1 if way == 'left' else 1
        size = f"Math.round(10 * document.querySelector({json.dumps(panel)}).getBoundingClientRect().{'height' if up else 'width'}) / 10"
        drawn = f'window.__drawn({json.dumps(edge)})'
        plain = await page.ev(drawn)

        async def drag(beside, by, wander):
            """Whether a finger put down so far beside the edge is on it, how much larger the panel is when it has gone so far, and how often it was taken away."""
            l, t, r, b = await page.box(edge)
            x, y = ((l + r) / 2, (t + b) / 2 + beside) if up else ((l + r) / 2 + beside, (t + b) / 2)
            on, was, taken = await page.ev(f'document.elementFromPoint({x}, {y}).matches({json.dumps(edge)})'), await page.ev(size), await page.ev('window.__taken')
            await (page.finger(x, y, wander, -by) if up else page.finger(x, y, out * by, wander))
            now = await page.settle(size, was + by, 3)
            return [on, round(now - was), await page.ev('window.__taken') - taken]

        await page.ev("window.__tapped.click.length = window.__tapped.dblclick.length = 0")
        page.check(f'{which} goes along with a finger a short way too, begun beside it', await drag(6 if up else -NEAR.get(page.name, 11), 10, 0), [True, 10, 0])
        page.check('and that was no tap, which would press what is nearest', await page.ev('window.__tapped.click'), [])
        page.check('when the finger is lifted, nothing is left of the line along it', await page.settle(drawn, plain, 3), plain)
        l, t, r, b = await page.box(edge)
        await page.two_taps((l + r) / 2, (t + b) / 2)
        page.check('two quick taps on it still are a double click', await page.settle('window.__tapped.dblclick', [edge[1:]], 3), [edge[1:]])
        page.check(f'{which} goes along with a finger', await drag(0, 80, 0), [True, 80, 0])
        page.check(f'and back, also where the finger wanders', await drag(0, -30, 45), [True, -30, 0])
        # Beside it: a finger needs some 24 px, so 11 px to either side of the middle. (Chrome gives a touch to the nearest thing that can be used, Safari to
        # what is under it: so what is under it is asked for as well.) The one that goes up and down has buttons 9 px under it.
        # In smui.html fields and buttons begin 7 px from the edge, so there is less room.
        near = NEAR.get(page.name, 11)
        for where, beside in (('above', -10), ('below', 6)) if up else (('to the left of', -near), ('to the right of', near)):
            page.check(f'taken hold of {where} it, it goes as far as the finger, and does not jump to it', await drag(beside, 20, 12), [True, 20, 0])
        page.check(f'{which} lies over nothing that can be pressed', await page.ev(f"window.__covered({json.dumps(edge)}, '{panel if up else 'body'}')"), [])
        left[size] = await page.ev(size)
    if page.name in OPENED:
        how, come = OPENED[page.name]
        await page.ev(how)
        page.check('something is opened', await page.settle(come, True), True)
        await page.frames(4)
        page.check('and the edge lies over nothing that can be pressed there either', await page.ev(f"window.__covered({json.dumps(edges[0][0])}, 'body')"), [])
    page.check('nothing was scrolled, and nothing is wider than the window', await page.ev('[scrollX, scrollY, document.documentElement.scrollWidth <= innerWidth]'), [0, 0, True])
    for width in left.values():  # (a page may keep what has changed half a second later)
        await page.settle(f"Object.values(localStorage).some((kept) => kept.includes('{round(width)}'))", True, 5)
    await page.load(edges)
    page.check('at the next visit it is as it was left', [await page.settle(s, w, 5) for s, w in left.items()], list(left.values()))
    await page.size(844, 390, True)
    edge, panel, way = edges[0]
    if await page.ev(f'document.querySelector({json.dumps(edge)}).getClientRects().length'):  # (rtm.html and SimpleFunctions.html have the panel above the rest there)
        size = f"Math.round(10 * document.querySelector({json.dumps(panel)}).getBoundingClientRect().width) / 10"
        l, t, r, b = await page.box(edge)
        was, taken = await page.ev(size), await page.ev('window.__taken')
        by = -70 if way == 'left' else -40  # (ensdf.html's panel is first brought within what the phone has room for)
        await page.finger((l + r) / 2, (t + b) / 2, -by if way == 'left' else by, 25)
        page.check('on a phone on its side it goes along too', [round(await page.settle(size, was + by, 3) - was), await page.ev('window.__taken') - taken], [by, 0])
    await page.size(390, 844, True)
    page.check('an upright phone has no edge at the side', await page.settle(f"document.querySelector({json.dumps(edges[0][0])}).getClientRects().length", 0, 5), 0)
    for edge, panel, way in edges[1:]:
        # The one over the Run button goes along there too, but has no more room than for a mouse: many a swipe through the list above it begins just there.
        size = f"Math.round(10 * document.querySelector({json.dumps(panel)}).getBoundingClientRect().height) / 10"
        l, t, r, b = await page.box(edge)
        x, y = (l + r) / 2, (t + b) / 2
        beside, was, taken = await page.ev(f'document.elementFromPoint({x}, {y - 7}).matches({json.dumps(edge)})'), await page.ev(size), await page.ev('window.__taken')
        await page.finger(x, y, 10, -40)
        page.check(f'the edge {edge} goes along with a finger there, held on it and not beside it', [beside, round(await page.settle(size, was + 40, 3) - was), await page.ev('window.__taken') - taken], [False, 40, 0])

    # By the mouse, on a wide window
    await page.size(1280, 800, False)
    await page.load(edges)
    for edge, panel, way in edges:
        which = 'the edge' if len(edges) == 1 else f'the edge {edge}'
        up, out = way == 'up', -1 if way == 'left' else 1
        size = f"Math.round(10 * document.querySelector({json.dumps(panel)}).getBoundingClientRect().{'height' if up else 'width'}) / 10"
        drawn = f'window.__drawn({json.dumps(edge)})'
        plain = await page.ev(drawn)
        l, t, r, b = await page.box(edge)
        rim = [((l + r) / 2, (t + b) / 2 - 7), ((l + r) / 2, (t + b) / 2 + 7)] if up else [(l - 3, (t + b) / 2), (r + 3, (t + b) / 2)]
        page.check(f'for the mouse {which} takes no more room than its own: beside it lie the panel\'s scroll bar and what can be read there',
                   [await page.ev(f'document.elementFromPoint({x}, {y}).matches({json.dumps(edge)})') for x, y in rim], [False, False])
        x, y = ((l + r) / 2, (t + b) / 2 + 3) if up else (r - 1.5, (t + b) / 2)
        to = lambda by: (x, y - by) if up else (x + out * by, y)
        was = await page.ev(size)
        await page.mouse('mouseMoved', *to(0), held=0)
        await page.mouse('mousePressed', *to(0))
        await page.mouse('mouseMoved', *to(2))
        await page.frames()
        first = round(await page.settle(size, was + 2, 2) - was)
        await page.mouse('mouseMoved', *to(31))
        await page.mouse('mouseReleased', *to(31))
        await page.frames()
        then = round(await page.settle(size, was + 31, 2) - was)
        await page.mouse('mouseMoved', *to(38), held=0)
        await page.frames(3)
        page.check(f'the mouse moves {which} a pixel for a pixel from where it is held, and lets it go', [first, then, round(await page.ev(size) - was)], [2, 31, 31])
        await page.mouse('mouseMoved', *to(90), held=0)  # (well clear of it: it goes a few pixels further than it looks)
        page.check('and nothing is left of the line along it, which came with the mouse', await page.settle(drawn, plain, 3), plain)
        if page.name not in NO_KEYS:
            was = await page.ev(size)
            await page.key('ArrowRight', 39)
            page.check('the arrow keys go on with it', await page.settle(f"{size} {'<' if way == 'left' else '>'} {was}", True, 3), True)
        l, t, r, b = await page.box(edge)
        x, y = ((l + r) / 2, (t + b) / 2) if up else ((l + r) / 2, (t + b) / 2)
        was = await page.ev(size)
        await page.mouse('mouseMoved', *to(0), held=0)
        await page.mouse('mousePressed', *to(0), button='right')
        await page.mouse('mouseMoved', *to(25), button='right')
        await page.frames(3)
        now = round(await page.ev(size) - was)
        await page.mouse('mouseReleased', *to(25), button='right')
        await page.frames()
        page.check(f'and its other button does not take hold of {which}', [now, round(await page.ev(size) - was)], [0, 0])
        if edge not in NO_TAB:
            await page.ev(f'document.querySelector({json.dumps(edge)}).focus()')
            await page.key('Tab', 9)
            await page.key('Tab', 9, shift=True)
            page.check('come to by the Tab key it has its line, which says where the keyboard is',
                       [await page.ev(f'document.activeElement === document.querySelector({json.dumps(edge)})'), await page.settle(f'{drawn} !== {json.dumps(plain)}', True, 3)], [True, True])

    # As far as it goes on a large screen, and then a smaller window: whether the edge is in it, and whether what is beside the panel has 300 px at the least.
    edge, panel, way = edges[0]
    await page.size(2200, 1000, False)
    l, t, r, b = await page.box(edge)
    x, y, far = (l + r) / 2, (t + b) / 2, 5 if way == 'left' else 2195
    await page.mouse('mouseMoved', x, y, held=0)
    await page.mouse('mousePressed', x, y)
    for k in range(1, 5):
        await page.mouse('mouseMoved', x + (far - x) * k / 4, y)
        await page.frames(1)
    await page.mouse('mouseReleased', far, y)
    await page.frames()
    width = f"document.querySelector({json.dumps(panel)}).getBoundingClientRect().width"
    room = f"(() => {{ const e = document.querySelector({json.dumps(edge)}).getBoundingClientRect(), at = (e.left + e.right) / 2; return [at > 0 && at < innerWidth, innerWidth - {width} >= 300]; }})()"
    await page.settle(f"Object.values(localStorage).some((kept) => kept.includes('{round(await page.ev(width))}'))", True, 5)
    await page.size(1000, 800, False)
    now = await page.settle(room, [True, True], 3)
    await page.load(edges)
    page.check('drawn as far as it goes on a large screen, the edge is still in a window made smaller, and the work area has its room; and so at the next visit there',
               [now, await page.settle(room, [True, True], 3)], [[True, True], [True, True]])
    page.check('nothing was raised', await page.ev('window.__errors'), [])


async def main():
    only = [p for p in os.environ.get('EDGE_PAGES', '').split(',') if p]
    unknown = [p for p in only if p not in PAGES]
    if unknown:
        sys.exit(f'no such page here: {", ".join(unknown)}')
    version = json.load(urllib.request.urlopen(f'http://127.0.0.1:{CDP}/json/version'))
    async with websockets.connect(version['webSocketDebuggerUrl'], max_size=None) as ws:
        browser, room, pages = Browser(ws), asyncio.Semaphore(AT_ONCE), []

        async def one(name):
            async with room:
                page = Page(browser, name)
                pages.append(page)
                try:
                    await run(page, PAGES[name])
                except Exception as err:
                    page.check(f'the page is gone through ({type(err).__name__}: {str(err)[:300]})', False)
                finally:
                    try:
                        await browser.call('Target.disposeBrowserContext', {'browserContextId': page.context})
                    except Exception:
                        pass
                    print('\n'.join(page.lines), flush=True)
        await asyncio.gather(*(one(name) for name in PAGES if not only or name in only))
        browser.reader.cancel()
    passed, checks = sum(p.passed for p in pages), sum(len(p.lines) for p in pages)
    print(f'\n{passed} of {checks} checks passed.')
    return 0 if passed == checks else 1


if __name__ == '__main__':
    sys.exit(asyncio.run(main()))
