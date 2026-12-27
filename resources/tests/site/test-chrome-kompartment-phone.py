"""Kompartment in a small window and under a finger.

A window the size of a phone's is laid out another way
(kompartment/src/ui/compact.js and the part of css/app.css for it), and a finger
has gestures of its own (src/ui/touch.js, graph.js, chart.js, matrix.js,
sceneview.js, sceneeditor.js). What the browser is needed for:
  - upright, the work has the whole width, the panel is a drawer over it, and
    each bar is one row that slides and says so; no view is wider than the
    window, in the tool on its own and in the site's page;
  - on its side the bars leave the drawing its height; a diagram seen whole is
    seen whole again, and a desk is a desk again;
  - on the diagram one finger moves the view from anywhere, a tap picks, a
    picked block is moved and its port drawn from, two bring it closer, one held
    still opens the menu, two taps the settings, and *Select several* picks more;
  - on the chart a finger reads the lines, two zoom, one held still has the menu;
  - on the Matrix two zoom and one scrolls; an index held still has its menu,
    which moves it, and is not switched by the way; on a scene in an app a finger reads,
    and in the scene editor two bring the drawing closer without moving a shape,
    while one that rests before it drags still drags;
  - every window opens within the screen with its buttons in reach, at a phone's
    size both ways and on a desk, no fixed word of a form is cut short, and what
    is drawn in one is lettered large enough to read;
  - a wide table keeps its bar and its first column in sight;
  - in a running app nothing of a part is out of reach;
  - and the page raised nothing.

Serve the repository and start headless Chrome (the recipe is in README.md), by
default on ports 8765 and 9222; SITE_HTTP_PORT and SITE_CDP_PORT choose others.
Exit status is 0 when every check passes.
"""
import asyncio, json, math, os, sys, time, traceback, urllib.request
import websockets

HTTP = int(os.environ.get('SITE_HTTP_PORT', '8765'))
CDP = int(os.environ.get('SITE_CDP_PORT', '9222'))
TOOL = 'http://127.0.0.1:%d/kompartment/index.html?model=%%s.json' % HTTP
SITE = 'http://127.0.0.1:%d/kompartment.html?model=%%s.json' % HTTP

UPRIGHT, SIDE, DESK = (390, 664), (844, 340), (1280, 800)

PRELUDE = """window.__errors = []; window.__runs = 0;
addEventListener('error', e => window.__errors.push(String(e.message)));
addEventListener('unhandledrejection', e => window.__errors.push('rejected: ' + e.reason));
addEventListener('DOMContentLoaded', () => { const run = document.querySelector('#run'); if (run) new MutationObserver((all) => {
  for (const m of all) if (!m.target.disabled) window.__runs++; }).observe(run, { attributes: true, attributeFilter: ['disabled'] }); });"""

IDLE = "document.querySelector('#run').disabled === false && !document.querySelector('#run-progress.is-on')"
PICKED = "[...document.querySelectorAll('.gnode.is-selected')].map((n) => n.dataset.name).sort()"
VIEW = "document.querySelector('.graph-svg > g').getAttribute('transform')"
SCALE = "Number(/scale\\(([^ ,)]+)/.exec(%s)[1])" % VIEW
MENU = "document.querySelector('.menu-layer .menu-panel:last-child')"
TITLE = "document.querySelector('.menu-title')?.textContent ?? null"
READOUT = "(() => { const t = document.querySelector('#chart .chart-tooltip'); return !t || t.hidden ? null : t.querySelector('.tt-head').textContent; })()"
AXES = "[...document.querySelectorAll('#chart-settings .axis-box')].map((i) => Number(String(i.value || i.placeholder).replace('\\u2212', '-')))"
SAID = "document.querySelector('.scene-readout')?.textContent ?? ''"
UNDO = "document.querySelector('#undo').disabled ? null : document.querySelector('#undo').title"
IN = "(() => { const r = %s.getBoundingClientRect(); return [r.left, r.top, r.right, r.bottom].map(Math.round); })()"
# Buttons, boxes and lists that are on show and past the sides of the window, but for what a row or a panel that slides
# sideways has further along.
OUTSIDE = """(() => { const wide = innerWidth, out = [];
  const slides = (e) => { for (let p = e.parentElement; p; p = p.parentElement) {
    if (p.scrollWidth > p.clientWidth + 1 && /auto|scroll/.test(getComputedStyle(p).overflowX)) return true; } return false; };
  for (const e of (%s).querySelectorAll('button, input, select, textarea, a[href], canvas, .hint')) {
    const r = e.getBoundingClientRect();
    if (r.width < 2 || r.height < 2 || getComputedStyle(e).visibility === 'hidden' || e.closest('svg') || slides(e)) continue;
    if (r.left < -1 || r.right > wide + 1) out.push([e.tagName, e.className || e.id || e.textContent.slice(0, 20), Math.round(r.left), Math.round(r.right)].join(' ')); }
  return out; })()"""
# What a window's form says that is not all to be read: its names, its buttons, its ticks. What the model names may be cut.
CUT = """(() => { const d = [...document.querySelectorAll('dialog[open]')].pop(), out = [];
  for (const e of d.querySelectorAll('.pdf-row > :first-child, .pdf-row label, .pdf-foot button, .modal-heading > *, .pdf-row > .ghost')) {
    if (!e.getClientRects().length || ['INPUT', 'SELECT'].includes(e.tagName)) continue;
    const s = getComputedStyle(e);
    if (s.overflowX !== 'visible' && e.scrollWidth > e.clientWidth + 1 && !e.querySelector('code') && e.tagName !== 'CODE') out.push(e.textContent.trim().slice(0, 50)); }
  return out; })()"""


class Page:
    def __init__(self, ws, name):
        self.ws, self.name, self.ids, self.session = ws, name, 0, None
        self.passed, self.failures, self.down = 0, [], []

    async def cmd(self, method, params=None, session=True, limit=120):
        self.ids += 1
        mid = self.ids
        msg = {'id': mid, 'method': method, 'params': params or {}}
        if session and self.session:
            msg['sessionId'] = self.session
        await self.ws.send(json.dumps(msg))
        end = time.time() + limit
        while True:
            try:
                reply = json.loads(await asyncio.wait_for(self.ws.recv(), timeout=max(0.1, end - time.time())))
            except asyncio.TimeoutError:
                raise AssertionError('no answer to %s (did the tab crash?)' % method)
            if reply.get('id') == mid:
                return reply

    async def ev(self, expression):
        reply = await self.cmd('Runtime.evaluate', {'expression': expression, 'awaitPromise': True,
                                                    'returnByValue': True, 'timeout': 60000})
        result = reply.get('result', {})
        if 'exceptionDetails' in result:
            raise AssertionError('page threw: ' + json.dumps(result['exceptionDetails'])[:400])
        return result.get('result', {}).get('value')

    async def wait(self, expression, what, seconds=30):
        end = time.time() + seconds
        while time.time() < end:
            try:
                if await self.ev('!!(%s)' % expression):
                    return
            except AssertionError:
                pass
            await asyncio.sleep(0.05)
        raise AssertionError('waited in vain for ' + what)

    async def comes(self, expression, want, message, seconds=20):
        """A check of something that is on its way: what it was in the end, if not that."""
        got, end = None, time.time() + seconds
        while time.time() < end:
            got = await self.ev(expression)
            if (want(got) if callable(want) else got == want):
                break
            await asyncio.sleep(0.05)
        self.check(want(got) if callable(want) else got == want, '%s: %r%s' % (message, got, '' if callable(want) else ', not %r' % (want,)))
        return got

    def check(self, condition, message):
        if condition:
            self.passed += 1
        else:
            self.failures.append('%s: %s' % (self.name, message))

    async def still(self, expression, frames=4):
        """What something is once it has stopped changing: the same for so many frames of the page."""
        return await self.ev("""(async () => { const frame = () => new Promise((go) => requestAnimationFrame(go)); const read = () => JSON.stringify(%s);
          let was = read(), same = 0; for (let i = 0; i < 600 && same < %d; i++) { await frame(); const now = read(); same = now === was ? same + 1 : 0; was = now; }
          return JSON.parse(was); })()""" % (expression, frames))

    # --- a window and what is in it

    async def size(self, wide, high):
        phone = wide < 1000
        await self.cmd('Emulation.setDeviceMetricsOverride', {'width': wide, 'height': high, 'deviceScaleFactor': 1, 'mobile': phone})
        await self.cmd('Emulation.setTouchEmulationEnabled', {'enabled': phone, 'maxTouchPoints': 5})

    async def open(self, example, size, url=TOOL, run=True):
        await self.size(*size)
        await self.cmd('Page.navigate', {'url': url % example})
        if url is not TOOL:
            return
        await self.wait("document.title.includes(' — Kompartment') && document.querySelectorAll('.graph-nodes .gnode').length > 1 && %s" % IDLE, 'the page')
        if run:
            await self.run()

    async def run(self):
        n = await self.ev('window.__runs')
        await self.ev("document.querySelector('#run').click()")
        await self.wait('window.__runs > %d && %s' % (n, IDLE), 'the run', 60)

    async def tab(self, name):
        await self.ev("document.querySelector('.tab[data-tab=\"%s\"]').click()" % name)
        await self.wait("document.querySelector('#panel-%s').getClientRects().length" % name, 'the %s tab' % name)

    async def press(self, expression, what):
        await self.wait(expression, what)
        await self.ev('void (%s).click()' % expression)

    async def panel(self, on):
        """The panel, in a small window: opened, or put away."""
        await self.ev("""(() => { const b = document.querySelector('.pane-toggle');
          if (document.documentElement.classList.contains('is-compact') && (b.getAttribute('aria-expanded') === 'true') !== %s) b.click(); })()""" % json.dumps(on))

    async def rect(self, expression):
        return await self.ev("(() => { const r = (%s).getBoundingClientRect(); return [r.x, r.y, r.width, r.height]; })()" % expression)

    async def middle(self, expression):
        x, y, w, h = await self.rect(expression)
        return x + w / 2, y + h / 2

    async def node(self, name):
        return await self.middle("document.querySelector('.graph-nodes .gnode[data-name=\"%s\"] .gnode-body')" % name)

    # --- fingers

    async def fingers(self, *orders):
        """Orders sent without waiting for each answer: on a busy computer the wait between two is a finger held still."""
        waiting = set()
        for kind, *at in orders:
            self.ids += 1
            waiting.add(self.ids)
            await self.ws.send(json.dumps({'id': self.ids, 'method': 'Input.dispatchTouchEvent', 'sessionId': self.session, 'params': {
                'type': kind, 'touchPoints': [{'x': x, 'y': y, 'id': i} for i, (x, y) in enumerate(at)]}}))
        while waiting:
            waiting.discard(json.loads(await asyncio.wait_for(self.ws.recv(), 120)).get('id'))

    async def tap(self, x, y):
        await self.fingers(('touchStart', (x, y)), ('touchEnd',))

    async def drag(self, a, b, steps=8, rest=0.0, lift=True):
        """One finger from a to b, after a rest where it is put down."""
        along = [('touchMove', tuple(u + (v - u) * k / steps for u, v in zip(a, b))) for k in range(1, steps + 1)]
        # Down and on its way at once; one that rests does so before it sets off.
        if rest:
            await self.fingers(('touchStart', a))
            await asyncio.sleep(rest)
            await self.fingers(*along[:3])
        else:
            await self.fingers(('touchStart', a), *along[:3])
        for step in along[3:]:
            await self.fingers(step)
        if lift:
            await self.fingers(('touchEnd',))

    async def two(self, a, b, to_a, to_b, steps=8):
        """Two fingers, put down one after the other, from where they are to where they go."""
        along = lambda p, q, k: tuple(u + (v - u) * k / steps for u, v in zip(p, q))
        await self.fingers(('touchStart', a), ('touchStart', a, b), ('touchMove', along(a, to_a, 1), along(b, to_b, 1)))
        for k in range(2, steps + 1):
            await self.fingers(('touchMove', along(a, to_a, k), along(b, to_b, k)))
        await self.fingers(('touchEnd',))


# --- the window ---------------------------------------------------------------------------------

async def upright(p):
    """A phone held upright: the work has the width, the panel is a drawer, the bars slide."""
    await p.open('landscape', UPRIGHT)
    p.check(await p.ev("document.documentElement.classList.contains('is-compact')"), 'not taken for a small window')
    p.check(await p.ev("document.querySelector('.pane-toggle').getAttribute('aria-expanded')") == 'false', 'the panel is open over the work from the start')
    wide = await p.ev("document.querySelector('.graph-svg').getBoundingClientRect().width")
    p.check(wide > 370, 'the diagram has %s px of 390' % wide)
    # The row of tabs slides, says so, and brings the one that is chosen into sight.
    ends = "['runs-on-before', 'runs-on-after'].map((c) => document.querySelector('.tabs').classList.contains(c))"
    await p.comes(ends, [False, True], 'the row of tabs says there is more')
    for name in ('table', 'matrix', 'chart', 'app', 'indexlists', 'model', 'code', 'help', 'build'):
        await p.tab(name)
        left, _, right, _ = await p.still(IN % ("document.querySelector('.tab[data-tab=%s]')" % name))
        p.check(left >= 0 and right <= 390, 'the %s tab is at %d to %d once chosen' % (name, left, right))
        out = await p.ev(OUTSIDE % 'document')
        p.check(not out, 'on the %s tab there is past the edge: %r' % (name, out[:4]))
        p.check(await p.ev('document.documentElement.scrollWidth') <= 390, 'the %s tab makes the page wider than the window' % name)
    await p.tab('help')
    await p.comes(ends, [True, False], 'at the end of the row')
    # Turned on its side and back, the one that is chosen is still in sight.
    for name in ('help', 'table'):
        await p.tab(name)
        for size in (SIDE, UPRIGHT):
            await p.size(*size)
            left, _, right, _ = await p.still(IN % ("document.querySelector('.tab[data-tab=%s]')" % name))
            p.check(left >= 0 and right <= size[0], 'the %s tab is at %d to %d of %d once the phone is turned' % (name, left, right, size[0]))
    await p.tab('build')
    # The drawer: over the work, at the first button; a tab puts it away.
    await p.press("document.querySelector('.pane-toggle')", 'the panel’s button')
    await p.comes("document.querySelector('main').classList.contains('is-covered')", True, 'the panel over the work')
    left, top, right, bottom = await p.still(IN % "document.querySelector('#sidebar')")
    p.check(left >= 0 and 280 < right <= 390 and bottom - top > 400, 'the panel is at %r' % [left, top, right, bottom])
    out = await p.ev(OUTSIDE % "document.querySelector('#sidebar')")
    p.check(not out, 'the panel has past the edge: %r' % out[:4])
    await p.tab('chart')
    await p.comes("document.querySelector('.pane-toggle').getAttribute('aria-expanded')", 'false', 'the panel after a tab was chosen')
    # The legend is under the chart, and the chart has the most of the height.
    _, _, w, h = await p.rect("document.querySelector('.chart-canvas')")
    p.check(w > 340 and h > 180, 'the chart is %d by %d' % (w, h))


async def framed(p):
    """The site's page: the tool fits between its header and its footer, and is a small window too."""
    await p.open('four-compartment', UPRIGHT, url=SITE)
    inner = "document.querySelector('iframe').contentDocument"
    await p.wait("%s?.querySelectorAll('.graph-nodes .gnode').length > 3" % inner, 'the tool in its frame')
    p.check(await p.ev("%s.documentElement.classList.contains('is-compact')" % inner), 'not taken for a small window')
    p.check(await p.ev('document.documentElement.scrollWidth') <= 390, 'the page is wider than the window')
    seen = await p.still("""(() => { const d = document.querySelector('iframe').contentDocument, f = document.querySelector('iframe').getBoundingClientRect();
      const r = (e) => { const b = e?.getBoundingClientRect(); return b && b.height ? [Math.round(b.top), Math.round(b.bottom)] : null; };
      const bar = r(document.querySelector('nav, header')), foot = r(document.querySelector('footer'));
      return { frame: [Math.round(f.top), Math.round(f.bottom)], bar, foot, strip: r(d.querySelector('#head-strip')), canvas: r(d.querySelector('.graph-svg')) }; })()""")
    p.check(seen['bar'] and seen['strip'] and seen['strip'][0] + seen['frame'][0] >= seen['bar'][1] - 1, 'the tool begins under the site’s bar: %r' % seen)
    p.check(seen['canvas'][1] - seen['canvas'][0] > 250, 'the diagram is low: %r' % seen)
    p.check(not seen['foot'] or seen['canvas'][1] + seen['frame'][0] <= seen['foot'][0] + 1, 'the diagram ends under the footer: %r' % seen)


async def turned(p):
    """A phone turned on its side and back, and a window made large again."""
    await p.open('landscape', DESK)
    # Waited for: on a loaded machine the page is told of its size a while after it is up.
    was = await p.comes("Math.round(document.querySelector('#sidebar').getBoundingClientRect().width)", 330, 'the panel on a desk')
    p.check(was > 200 and not await p.ev("document.documentElement.classList.contains('is-compact')"), 'a desk is laid out as a phone: the panel is %s wide' % was)
    whole = """(() => { const s = document.querySelector('.graph-svg').getBoundingClientRect(), b = document.querySelector('.canvas-bar')?.getBoundingClientRect();
      const nodes = [...document.querySelectorAll('.graph-nodes .gnode-body')].map((n) => n.getBoundingClientRect());
      return nodes.length > 1 && nodes.every((r) => r.left >= s.left - 1 && r.right <= s.right + 1 && r.top >= s.top - 1 && r.bottom <= s.bottom + 1); })()"""
    await p.size(*UPRIGHT)
    await p.comes("document.documentElement.classList.contains('is-compact')", True, 'made as small as a phone')
    await p.press("[...document.querySelectorAll('.canvas-bar button')].find((b) => /^Fit/.test(b.getAttribute('aria-label')))", 'Fit')
    await p.comes(whole, True, 'the diagram fitted upright')
    await p.size(*SIDE)
    await p.comes(whole, True, 'seen whole again on its side')
    _, _, w, h = await p.rect("document.querySelector('.graph-svg')")
    p.check(h > 340 * 0.5, 'on its side the diagram is %d px high of 340' % h)
    await p.tab('chart')
    _, _, w, h = await p.still("(() => { const r = document.querySelector('.chart-canvas').getBoundingClientRect(); return [r.x, r.y, r.width, r.height]; })()")
    p.check(h > 340 * 0.4 and w > 600, 'on its side the chart is %d by %d' % (w, h))
    out = await p.ev(OUTSIDE % 'document')
    p.check(not out, 'on its side there is past the edge: %r' % out[:4])
    # Beside the work there, not over it.
    await p.panel(True)
    beside = "(() => { const a = document.querySelector('#sidebar').getBoundingClientRect(), b = document.querySelector('.chart-canvas').getBoundingClientRect(); return a.width > 150 && a.right <= b.left + 1; })()"
    await p.comes(beside, True, 'the panel beside the work')
    await p.size(*DESK)
    await p.comes("document.documentElement.classList.contains('is-compact')", False, 'large again')
    await p.comes("Math.round(document.querySelector('#sidebar').getBoundingClientRect().width)", was, 'the panel as it was')
    p.check(await p.ev("document.querySelector('.tabs').className.includes('runs-on')") is False, 'a row fades on a desk')


# --- fingers --------------------------------------------------------------------------------------

async def diagram(p):
    await p.open('four-compartment', UPRIGHT, run=False)
    await p.press("[...document.querySelectorAll('.canvas-bar button')].find((b) => /^Fit/.test(b.getAttribute('aria-label')))", 'Fit')
    # A drag that begins on a block nobody has picked moves the view, and nothing else.
    x, y = await p.node('C2')
    was = await p.ev(VIEW)
    await p.drag((x, y), (x + 40, y + 60))
    await p.comes('%s !== %s' % (VIEW, json.dumps(was)), True, 'the view after a drag')
    now = await p.node('C2')
    # From where the finger was clearly on its way, which a burst of moves may put some way along.
    p.check(20 < now[0] - x < 41 and 30 < now[1] - y < 61 and await p.ev(PICKED) == [] and await p.ev(UNDO) is None, 'a drag over a block: it is at %r, was at %r, picked %r' % (now, (x, y), await p.ev(PICKED)))
    # A tap picks it, and then a drag has hold of it.
    x, y = await p.node('C2')
    await p.tap(x, y)
    await p.comes(PICKED, ['C2'], 'a tap')
    stands = await p.ev(VIEW)
    other = await p.node('C4')
    await p.drag((x, y), (x + 20, y + 70))
    await p.comes(UNDO, lambda u: bool(u), 'a block moved can be undone')
    now = await p.node('C2')
    p.check(abs(now[0] - x - 20) < 12 and abs(now[1] - y - 70) < 12 and await p.ev(VIEW) == stands, 'the block went from %r to %r' % ((x, y), now))
    # From its port to another block: a transfer between them, though the port is smaller than the finger
    # and, as small as the diagram is here, a few pixels from the grip that would make the block larger.
    port = await p.middle("document.querySelector('.gnode[data-name=\"C2\"] [data-port]')")
    n = await p.ev("document.querySelectorAll('.graph-svg [data-edge]').length")
    await p.drag((port[0] + 5, port[1] + 4), other, steps=12)
    await p.comes("document.querySelectorAll('.graph-svg [data-edge]').length > %d" % n, True, 'a transfer drawn from the port')
    p.check('C4' in (await p.ev("document.querySelector('#undo').title") or '') or await p.ev(UNDO), 'it cannot be undone')
    await p.ev("document.querySelector('#undo').click()")
    await p.comes("document.querySelectorAll('.graph-svg [data-edge]').length", n, 'undone')
    # Two of them: closer, and what is picked stays picked.
    await p.tap(*(await p.node('C2')))
    await p.comes(PICKED, ['C2'], 'picked again')
    was = await p.ev(SCALE)
    await p.two((165, 400), (225, 400), (125, 400), (265, 420))
    await p.comes('%s / %r' % (SCALE, was), lambda by: 2.1 < by < 2.6, 'two fingers apart, how much closer')
    p.check(await p.ev(PICKED) == ['C2'], 'two fingers changed what is picked: %r' % await p.ev(PICKED))
    p.check(await p.ev('window.visualViewport.scale') == 1, 'the browser enlarged the page')
    await p.press("[...document.querySelectorAll('.canvas-bar button')].find((b) => /^Fit/.test(b.getAttribute('aria-label')))", 'Fit')
    # Held still: its menu, which stays when the finger is lifted and goes with a tap elsewhere.
    x, y = await p.still("(() => { const r = document.querySelector('.gnode[data-name=\"C3\"] .gnode-body').getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; })()")
    await p.fingers(('touchStart', (x, y)))
    await p.comes(TITLE, lambda t: bool(t) and 'C3' in t, 'a finger held on a block')
    await p.fingers(('touchEnd',))
    left, top, right, bottom = await p.still(IN % MENU)
    p.check(left >= 0 and right <= 390 and top >= 0 and bottom <= 664, 'its menu is at %r' % [left, top, right, bottom])
    p.check(await p.ev(TITLE) is not None, 'the menu went with the finger')
    await p.tap(8, 655)
    await p.comes("!document.querySelector('.menu-layer')", True, 'the menu after a tap elsewhere')
    # Twice: its settings.
    await p.fingers(('touchStart', (x, y)), ('touchEnd',), ('touchStart', (x, y)), ('touchEnd',))
    await p.comes("[...document.querySelectorAll('dialog[open] .modal-heading')].map((e) => e.textContent).join().includes('C3')", True, 'two taps')
    await p.ev("document.querySelector('dialog[open] .modal-close').click()")
    await p.wait("!document.querySelector('dialog[open]')", 'the window gone')
    # Several.
    several = "document.querySelector('.canvas-bar-btn[aria-label=\"Select several\"]')"
    p.check(await p.ev('%s.getClientRects().length > 0' % several), 'Select several is not there for a finger')
    await p.tap(8, 640)
    await p.press(several, 'Select several')
    for name in ('C1', 'C2', 'C3', 'C2'):
        await p.tap(*(await p.node(name)))
    await p.comes(PICKED, ['C1', 'C3'], 'four taps with Select several on')
    p.check(await p.ev("%s.getAttribute('aria-pressed')" % several) == 'true', 'its button does not show that it is on')
    await p.press(several, 'Select several')
    await p.tap(*(await p.node('C1')))
    await p.comes(PICKED, ['C1'], 'and one with it off')


async def chart(p):
    await p.open('four-compartment', UPRIGHT)
    await p.tab('chart')
    x, y, w, h = await p.still("(() => { const r = document.querySelector('.chart-canvas').getBoundingClientRect(); return [r.x, r.y, r.width, r.height]; })()")
    cx, cy = x + w * 0.6, y + h * 0.5
    whole = await p.ev(AXES)
    await p.tap(cx, cy)
    tapped = await p.comes(READOUT, lambda t: bool(t), 'the readout after a tap')
    # Drawn sideways it goes along, and it stays when the finger is lifted.
    await p.drag((cx, cy), (cx - 100, cy), lift=False)
    await p.comes(READOUT, lambda t: t and t != tapped, 'the readout drawn along')
    along = await p.still(READOUT)
    await p.fingers(('touchEnd',))
    p.check(await p.still(READOUT) == along, 'lifted: %r' % await p.ev(READOUT))
    p.check(await p.ev(AXES) == whole, 'one finger zoomed: %r' % await p.ev(AXES))
    left, top, right, bottom = await p.ev(IN % "document.querySelector('#chart .chart-tooltip')")
    p.check(left >= 0 and right <= 390, 'the readout is at %r' % [left, right])
    await p.tap(8, 655)
    await p.comes(READOUT, None, 'the readout after a tap elsewhere')
    # Apart sideways: closer in time, the values as they were. Twice: everything again.
    await p.two((cx - 40, cy), (cx + 40, cy + 4), (cx - 80, cy), (cx + 80, cy + 4))
    await p.comes(AXES, lambda a: a != whole, 'two fingers')
    near = await p.still(AXES)
    span = lambda a: math.log(a[1] / a[0])
    p.check(abs(span(near) / span(whole) - 0.5) < 0.06 and near[2:] == whole[2:], 'two fingers apart: %r of %r' % (near, whole))
    p.check(await p.ev(READOUT) is None, 'two fingers read the chart too')
    await p.fingers(('touchStart', (cx, cy)), ('touchEnd',), ('touchStart', (cx, cy)), ('touchEnd',))
    await p.comes(AXES, whole, 'two taps')
    await p.fingers(('touchStart', (cx, cy)))
    await p.comes("document.querySelectorAll('.menu-item').length > 3", True, 'a finger held on the chart')
    await p.fingers(('touchEnd',))
    p.check(await p.ev(READOUT) is None, 'the readout is under the menu')
    await p.tap(8, 655)
    await p.comes("!document.querySelector('.menu-layer')", True, 'the menu after a tap elsewhere')
    # The tree in its drawer: a row's menu.
    await p.panel(True)
    rx, ry, rw, rh = await p.still("(() => { const r = [...document.querySelectorAll('#blocklist .trow')].find((n) => n.querySelector('.tname')?.textContent === 'C2').getBoundingClientRect(); return [r.x, r.y, r.width, r.height]; })()")
    await p.fingers(('touchStart', (rx + rw * 0.4, ry + rh / 2)))
    await p.comes(TITLE, lambda t: bool(t) and 'C2' in t, 'a finger held on a row')
    await p.fingers(('touchEnd',))


async def matrix(p):
    await p.open('biosphere', UPRIGHT)
    await p.tab('matrix')
    wide = "Math.round(document.querySelector('.matrix').getBoundingClientRect().width)"
    host = "(() => { let h = document.querySelector('.matrix').parentElement; while (h && getComputedStyle(h).overflowX === 'visible') h = h.parentElement; return h; })()"
    x, y, w, h = await p.rect(host)
    cx, cy = x + w / 2, y + h / 2
    was = await p.still(wide)
    await p.two((cx - 30, cy), (cx + 30, cy), (cx - 90, cy), (cx + 90, cy))
    big = await p.comes('%s > %d' % (wide, was * 1.8), True, 'two fingers apart on the Matrix, wider than %d' % was)
    await p.two((cx - 90, cy), (cx + 90, cy), (cx - 45, cy), (cx + 45, cy))
    await p.comes('%s < %s' % (wide, was * 1.8), True, 'and together')
    p.check(await p.ev('window.visualViewport.scale') == 1, 'the browser enlarged the page')
    # One finger scrolls it, and creates nothing.
    at = "[%s.scrollLeft, %s.scrollTop]" % (host, host)
    before = await p.still(at)
    await p.drag((cx + 40, cy + 40), (cx - 60, cy - 50), steps=12)
    await p.comes(at, lambda a: a != before, 'one finger on the Matrix')
    p.check(await p.ev(UNDO) is None, 'a finger on the Matrix changed the model: %r' % await p.ev(UNDO))


async def lists(p):
    """An index by finger, which scrolls the panel and carries no chip: held still it has a menu, and that moves it."""
    await p.open('biosphere', UPRIGHT, run=False)
    await p.tab('indexlists')
    await p.press("[...document.querySelectorAll('.ix-nav-item')].find((b) => /^Radionuclides/.test(b.textContent))", 'the radionuclides')
    order = "[...document.querySelectorAll('.ix-chips > .chip-wrap')].map((w) => w.dataset.index)"
    was = await p.still(order)
    chip = "document.querySelector('.ix-chips > .chip-wrap[data-index=\"%s\"] .chip-toggle')" % was[0]
    await p.ev("%s.scrollIntoView({ block: 'center' })" % chip)
    x, y = await p.middle(chip)
    # Drawn over the chips, a finger is the panel's: nothing is carried, and nothing switched.
    await p.drag((x, y), (x + 60, y + 20))
    x, y = await p.middle(chip)
    await p.fingers(('touchStart', (x, y)))
    await p.comes(TITLE, was[0], 'a finger held on an index')
    await p.fingers(('touchEnd',))
    await asyncio.sleep(0.4)
    p.check(await p.ev(order) == was and not await p.ev("document.querySelectorAll('.ix-chips .chip-toggle.is-off').length"),
            'an index drawn over and held was changed: %r' % await p.ev(order))
    await p.tap(*await p.middle("[...document.querySelectorAll('.menu-item')].find((b) => b.textContent.startsWith('Move a place later'))"))
    await p.comes(order, [was[1], was[0]] + was[2:], 'the index moved from its menu')
    p.check(await p.ev(UNDO) and 'Move %s' % was[0] in await p.ev(UNDO), 'Undo says %r' % await p.ev(UNDO))


async def scene(p):
    """A scene in a running app: a finger reads it, and the page scrolls under one drawn up."""
    await p.open('biosphere', UPRIGHT)
    await p.tab('app')
    await p.press("document.querySelector('.appd-run')", 'Run app')
    await p.press("[...document.querySelectorAll('#app-run .app-run-page')].find((b) => b.textContent.trim() === 'Section')", 'the page with a scene')
    await p.wait("document.querySelector('.scene-canvas') && !document.querySelector('.holdings-time').disabled", 'the scene')
    await p.ev("document.querySelector('.scene-canvas').scrollIntoView({ block: 'center' })")
    x, y, w, h = await p.still("(() => { const r = document.querySelector('.scene-canvas').getBoundingClientRect(); return [r.x, r.y, r.width, r.height]; })()")
    p.check(await p.ev(SAID) == '', 'something is said before it is touched: %r' % await p.ev(SAID))
    found = None
    for fx, fy in ((0.5, 0.5), (0.5, 0.75), (0.3, 0.4), (0.7, 0.3), (0.5, 0.9)):
        await p.tap(x + w * fx, y + h * fy)
        said = await p.still(SAID)
        if said:
            found = (x + w * fx, y + h * fy, said)
            break
    p.check(found is not None, 'no tap on the scene is answered')
    if found:
        await p.tap(20, 100)
        await p.comes(SAID, '', 'after a tap elsewhere')
        # Resting before it is drawn along changes nothing: there is no menu here for a finger held still.
        await p.drag((found[0] - 60, found[1]), (found[0], found[1]), rest=0.75)
        await p.comes(SAID, found[2], 'drawn along to the same place after a rest')
    # The strip under it: every control within the part, which is what the finger can reach.
    lost = """(() => { const part = document.querySelector('.scene-view').getBoundingClientRect();
      return [...document.querySelectorAll('.scene-bar button, .scene-bar select, .scene-bar input')].filter((e) => { const r = e.getBoundingClientRect();
        return r.width && (r.right > part.right + 1 || r.left < part.left - 1); }).map((e) => e.className + e.textContent.slice(0, 12)); })()"""
    p.check(await p.ev(lost) == [], 'past the part’s edge: %r' % await p.ev(lost))


async def editor(p):
    """The scene editor: two fingers bring it closer and move no shape, one moves a shape, even after a rest."""
    await p.open('biosphere', UPRIGHT, run=False)
    await p.tab('app')
    await p.press("document.querySelector('.appd-scenes .appd-page')", 'the scene')
    await p.wait("document.querySelector('.scene-edit-canvas')", 'its editor')
    await p.ev("document.querySelector('.scene-edit-canvas').scrollIntoView({ block: 'center' })")
    x, y, w, h = await p.still("(() => { const r = document.querySelector('.scene-edit-canvas').getBoundingClientRect(); return [r.x, r.y, r.width, r.height]; })()")
    cx, cy = x + w / 2, y + h / 2
    on = "[...document.querySelectorAll('.scene-shape-row.is-on')].length"
    ink = """(() => { const c = document.querySelector('.scene-edit-canvas'), d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
      let n = 0; for (let i = 0; i < d.length; i += 4 * 97) n = (n * 31 + d[i] + 3 * d[i + 1] + 7 * d[i + 2]) % 1000003; return n; })()"""
    was = await p.still(ink)
    await p.two((cx - 40, cy), (cx + 40, cy), (cx - 100, cy), (cx + 100, cy))
    await p.comes('%s !== %d' % (ink, was), True, 'two fingers on the drawing')
    p.check(await p.ev(on) == 0 and await p.ev(UNDO) is None, 'two fingers chose %s shapes, and Undo says %r' % (await p.ev(on), await p.ev(UNDO)))
    await p.two((cx - 100, cy), (cx + 100, cy), (cx - 40, cy), (cx + 40, cy))
    # A tap chooses the shape under it.
    for fx, fy in ((0.5, 0.5), (0.5, 0.7), (0.4, 0.4), (0.6, 0.3), (0.5, 0.85)):
        await p.tap(x + w * fx, y + h * fy)
        if await p.still(on):
            break
    p.check(await p.ev(on) == 1, 'a tap chose %s shapes' % await p.ev(on))
    tx, ty = x + w * fx, y + h * fy
    # It may rest as long as it likes before it drags: nothing here has a menu.
    await p.drag((tx, ty), (tx + 50, ty), rest=0.75)
    await p.comes(UNDO, lambda u: bool(u), 'a shape dragged after a rest')


# --- windows ----------------------------------------------------------------------------------------

ANALYSE = "(() => { document.querySelector('.sb-more').click(); return true; })()"
ITEM = "[...document.querySelectorAll('.menu-item')].find((b) => b.textContent.trim().startsWith(%s))"
WINDOWS = [
    ('Save', "document.querySelector('#save')", None), ('the run log', "document.querySelector('#status button')", None),
    ('Check the run', "document.querySelector('.sb-check')", None), ('Where it goes', "document.querySelector('.sb-flows')", None),
    ('Sensitivity to a parameter', "document.querySelector('.sb-dydp')", None), ('Optimise', "document.querySelector('.sb-opt')", None),
    ('Probabilistic', "document.querySelector('.sb-prob')", None), ('Ask the model', "document.querySelector('.sb-why')", None),
    ('Distribution summary', "document.querySelector('.sb-more')", 'Distribution summary'), ('Categories', "document.querySelector('.sb-more')", 'Categories'),
    ('Tornado', "document.querySelector('.sb-more')", 'Tornado'), ('Global sensitivity', "document.querySelector('.sb-more')", 'Global sensitivity'),
    ('Replay', "document.querySelector('.sb-more')", 'Replay'),
]
FRONT = "[...document.querySelectorAll('dialog[open]')].pop()"
# What a window waits for before it has the size it stays at.
READY = {'Check the run': "document.querySelector('.check-run-verdict')", 'Where it goes': FRONT + "?.querySelectorAll('svg text').length > 6"}


async def sampled(p, size):
    """The biosphere model with a sample of it, at this size."""
    await p.open('biosphere', size)
    await p.panel(True)
    await p.ev("document.querySelectorAll('#sidebar details').forEach((d) => { d.open = true; })")
    n = await p.ev('window.__runs')
    await p.press("document.querySelector('.sb-prob')", 'Probabilistic')
    await p.press("document.querySelector('dialog[open] .primary')", 'its Run button')
    await p.wait("window.__runs > %d && %s && document.querySelector('.sb-why')?.getClientRects().length && !document.querySelector('dialog[open]')" % (n, IDLE), 'the sample', 90)


async def windows(p, size, some):
    """Each window opened: within the screen, its buttons to be reached, nothing of it past the edge, no word of its form cut."""
    await sampled(p, size)
    wide, high = size
    for name, button, item in some:
        await p.panel(True)
        await p.ev("document.querySelectorAll('#sidebar details').forEach((d) => { d.open = true; })")
        await p.press(button, 'the button for ' + name)
        if item:
            await p.press(ITEM % json.dumps(item), item)
        await p.wait(FRONT, 'the window ' + name)
        await p.wait(READY.get(name, 'true'), 'what is in ' + name)
        left, top, right, bottom = await p.still(IN % FRONT, frames=8)
        p.check(left >= 0 and top >= 0 and right <= wide and bottom <= high, '%s at %d x %d is at %r' % (name, wide, high, [left, top, right, bottom]))
        close = await p.ev(IN % (FRONT + ".querySelector('.modal-close')"))
        p.check(close[2] <= right and close[1] >= top, '%s: its × is at %r' % (name, close))
        # What a window asks for is at its foot: on the screen, or in a body that scrolls to it.
        foot = await p.ev("""(() => { const d = %s, b = [...d.querySelectorAll('.pdf-foot button')].pop(); if (!b) return null;
          b.scrollIntoView({ block: 'nearest' }); return [b, d].map((e) => { const r = e.getBoundingClientRect(); return [r.left, r.top, r.right, r.bottom].map(Math.round); }); })()""" % FRONT)
        p.check(foot is None or (foot[0][0] >= foot[1][0] and foot[0][2] <= foot[1][2] and foot[0][3] <= foot[1][3] <= high), '%s: its last button is at %r' % (name, foot))
        out = await p.ev(OUTSIDE % FRONT)
        p.check(not out, '%s: past the edge %r' % (name, out[:4]))
        cut = await p.ev(CUT)
        p.check(not cut, '%s: cut short %r' % (name, cut[:4]))
        if wide > 1000:
            p.check(abs((left + right) / 2 - wide / 2) <= 2, '%s is not in the middle: %r' % (name, [left, right]))
        else:
            p.check([left, right] == [8, wide - 8], '%s takes %r of a window %d px wide: not all but 8 px at each side' % (name, [left, right], wide))
        if name == 'Where it goes':
            # Lettered as the page is, whatever the width: a drawing made for a desk was scaled to 4 px here.
            low = await p.ev("Math.min(...[...%s.querySelectorAll('svg text')].filter((t) => t.textContent.trim()).map((t) => t.getBoundingClientRect().height))" % FRONT)
            p.check(low >= 9, 'Where it goes is lettered %.1f px high' % low)
            # One on another: of those that stand upright, since what is round a turned one is not its words.
            over = await p.ev("""(() => { const all = [...%s.querySelectorAll('svg')].flatMap((s) => { const rs = [...s.querySelectorAll('text')].filter((t) => t.textContent.trim() && !t.getScreenCTM().b).map((t) => [t.textContent, t.getBoundingClientRect()]);
              return rs.flatMap(([a, r], i) => rs.slice(i + 1).filter(([, q]) => r.left < q.right - 1 && q.left < r.right - 1 && r.top < q.bottom - 3 && q.top < r.bottom - 3).map(([b]) => a + ' / ' + b)); }); return all; })()""" % FRONT)
            p.check(not over, 'Where it goes has one label on another: %r' % over[:4])
        await p.ev("for (const d of [...document.querySelectorAll('dialog[open]')].reverse()) d.querySelector('.modal-close').click()")
        await p.wait("!document.querySelector('dialog[open]') && !document.querySelector('.menu-layer')", '%s closed' % name)


async def windows_upright(p):
    await windows(p, UPRIGHT, WINDOWS[:6])


async def windows_upright_2(p):
    await windows(p, UPRIGHT, WINDOWS[6:])


async def windows_side(p):
    await windows(p, SIDE, WINDOWS[::2])


async def windows_desk(p):
    await windows(p, DESK, WINDOWS)


async def table(p):
    """A table wider than its panel: its bars and its first column stay where they are, on a desk and on a phone."""
    await p.open('biosphere', DESK)
    await p.tab('table')
    await p.ev("(() => { const b = [...document.querySelectorAll('#blocklist .ttick')]; b.forEach((t) => { if (t.getAttribute('aria-checked') !== 'true') t.click(); }); })()")
    for size in (DESK, UPRIGHT):
        await p.size(*size)
        await p.wait("(() => { const t = document.querySelector('#table-body table'); return t && t.scrollWidth > document.querySelector('#panel-table').clientWidth * 1.5; })()", 'a table wider than its panel at %d px' % size[0])
        moved = await p.still("""(() => { const pane = document.querySelector('#panel-table'); let s = document.querySelector('#table-body table');
          while (s && !(s.scrollWidth > s.clientWidth + 1 && /auto|scroll/.test(getComputedStyle(s).overflowX))) s = s.parentElement;
          s.scrollLeft = 600; const at = Math.round(s.scrollLeft), seen = pane.getBoundingClientRect();
          const r = (e) => { const b = e.getBoundingClientRect(); return [Math.round(b.left - seen.left), Math.round(b.right - seen.left)]; };
          const buttons = [...pane.querySelectorAll('.toolbar button, #table-pick-bar button, #table-settings button')].filter((b) => b.getClientRects().length).map(r);
          return { at, wide: Math.round(seen.width), first: r(document.querySelector('#table-body tbody tr :first-child')),
            buttons: [Math.min(...buttons.map((b) => b[0])), Math.max(...buttons.map((b) => b[1]))], page: Math.round(scrollX) }; })()""")
        p.check(moved['at'] > 300 and moved['page'] == 0, 'at %d px the table does not go sideways within its panel: %r' % (size[0], moved))
        p.check(-14 <= moved['first'][0] <= 14 and moved['first'][1] > 30, 'at %d px the first column has gone: %r' % (size[0], moved))
        if size is DESK:
            p.check(moved['buttons'][0] >= -1 and moved['buttons'][1] <= moved['wide'] + 1, 'at %d px its buttons are at %r of %d' % (size[0], moved['buttons'], moved['wide']))


async def apps(p):
    """Every page of the bundled apps on a phone: what a finger needs is within its part."""
    lost = """(() => { const out = [];
      for (const it of document.querySelectorAll('.app-run-body .app-item')) { if (it.querySelector('.app-item')) continue; const r = it.getBoundingClientRect(); if (!r.width) continue;
        const slides = (n) => { for (let q = n.parentElement; q && q !== it.parentElement; q = q.parentElement) if (/auto|scroll/.test(getComputedStyle(q).overflowX) && q.scrollWidth > q.clientWidth) return true; return false; };
        for (const n of it.querySelectorAll('button, select, input')) { const b = n.getBoundingClientRect(); if (b.width < 2 || b.height < 2 || slides(n)) continue;
          if (b.right > r.right + 2 || b.left < r.left - 2 || b.bottom > r.bottom + 2) out.push((n.className || n.tagName) + ' ' + Math.round(b.right - r.right) + ' ' + Math.round(b.bottom - r.bottom)); } }
      return out; })()"""
    for name in ('biosphere', 'landscape'):
        await p.open(name, UPRIGHT)
        await p.tab('app')
        await p.press("document.querySelector('.appd-run')", 'Run app')
        await p.wait("document.querySelector('#app-run .app-item')?.getClientRects().length", 'the app')
        for k in range(await p.ev("document.querySelectorAll('#app-run .app-run-page').length")):
            await p.ev("document.querySelectorAll('#app-run .app-run-page')[%d].click()" % k)
            title = await p.ev("document.querySelectorAll('#app-run .app-run-page')[%d].textContent" % k)
            got = await p.still(lost, frames=10)
            p.check(not got, '%s, %s: out of reach %r' % (name, title, got[:4]))
        p.check(await p.ev('document.documentElement.scrollWidth') <= 390, '%s: the app is wider than the window' % name)
        # On a desk its bar has the title at one end and the buttons at the other.
        await p.size(*DESK)
        bar = await p.still("""(() => { const r = (s) => document.querySelector(s).getBoundingClientRect(); return { titles: Math.round(r('.app-run-titles').left), edit: Math.round(r('.app-run-edit').left),
          size: Math.round(r('.app-run-size').right), bar: Math.round(r('.app-run-bar').right) }; })()""", frames=8)
        p.check(bar['titles'] <= 24 and bar['bar'] - bar['size'] <= 24 and bar['edit'] > 900, '%s: the app’s bar on a desk is %r' % (name, bar))


async def part(url, step):
    """One of them, in a window of its own: a tab behind another is not drawn, and its dialogs do not close."""
    async with websockets.connect(url, max_size=2 ** 28, ping_interval=None) as ws:
        p = Page(ws, step.__name__)
        # A context of its own, whose cache is empty: the page as it is on the disk now, whatever this Chrome has loaded before.
        own = (await p.cmd('Target.createBrowserContext', {'disposeOnDetach': True}, session=False))['result']['browserContextId']
        target = (await p.cmd('Target.createTarget', {'url': 'about:blank', 'newWindow': True, 'browserContextId': own}, session=False))['result']['targetId']
        p.session = (await p.cmd('Target.attachToTarget', {'targetId': target, 'flatten': True}, session=False))['result']['sessionId']
        await p.cmd('Page.enable')
        await p.cmd('Page.addScriptToEvaluateOnNewDocument', {'source': PRELUDE})
        await p.cmd('Network.enable')
        await p.cmd('Network.setCacheDisabled', {'cacheDisabled': True})
        try:
            await step(p)
            errors = await p.ev('window.__errors')
            p.check(not errors, 'the page raised %r' % errors)
        except Exception as e:
            at = traceback.extract_tb(e.__traceback__)
            line = next((f.lineno for f in reversed(at) if f.filename == __file__ and f.name not in ('wait', 'ev', 'cmd', 'press')), at[-1].lineno)
            p.failures.append('%s, line %d: %s' % (p.name, line, e))
        await p.cmd('Target.disposeBrowserContext', {'browserContextId': own}, session=False)
        return p


async def main():
    steps = [upright, framed, turned, diagram, chart, matrix, lists, scene, editor, windows_upright, windows_upright_2, windows_side, windows_desk, table, apps]
    # Named on the command line, those parts only.
    if sys.argv[1:]:
        steps = [s for s in steps if s.__name__ in sys.argv[1:]]
    version = json.load(urllib.request.urlopen('http://127.0.0.1:%d/json/version' % CDP))
    # A few at a time: a dozen windows drawn at once on a busy computer wait for each other.
    room = asyncio.Semaphore(5)

    async def one(step):
        async with room:
            return await part(version['webSocketDebuggerUrl'], step)
    done = await asyncio.gather(*(one(step) for step in steps))
    passed, failures = sum(p.passed for p in done), [f for p in done for f in p.failures]
    print('%d/%d checks passed' % (passed, passed + len(failures)))
    for f in failures:
        print('  FAIL', f)
    sys.exit(1 if failures else 0)


asyncio.run(main())
