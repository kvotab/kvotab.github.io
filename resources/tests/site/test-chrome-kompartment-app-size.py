"""Kompartment: the size a running app is drawn at.

At 100% a running app's page is 1400 pixels wide at most, whatever the
window: on a wide window it stood in the middle at that size. Its user can
choose a size at the end of the app's bar -- smaller, back to 100%, larger,
and Fit, the whole page in the window as large as it will go -- and the page
is drawn at it by CSS `zoom` on the sheet it is on. A canvas is drawn in its
own pixels and a pointer is read in the window's, which the chart, the scene
and the profile allow for. See `the size the page is drawn at` in
kompartment/src/ui/apprun.js, `cssZoom` and `pointerIn` in canvasparts.js,
and `.app-run-sheet` and `.app-run-size` in kompartment/css/app.css. The
arithmetic is tested in kompartment/test/apps.js.

This test starts a server and a browser of its own, as the scenes' 3D test
does, since a scene drawn in 3D needs a Chrome that has its graphics card.
CHROME names another browser binary. Nothing else has to be running.

Checked with real presses, drags, keys and turns of the wheel, on the bundled
biosphere model and the far field one:
  - the four buttons stand after Edit, as tall as it and level with it, each
    saying what it does, in a group that says it is the page's size;
  - at 100% the page is as it was: 1400 pixels wide in the middle of a wide
    window, no zoom on its sheet;
  - Larger and Smaller step through a browser's sizes, from half to four
    times, each greyed out at its end, and the size itself goes back to 100%;
  - every canvas on the page holds as many dots as it is drawn large on the
    screen: its own size times the screen's dots a pixel times the size, at
    every size, and on a screen of two dots a pixel too;
  - Fit draws each of the app's pages at the size that has the whole page in
    the room, and no larger: no scrollbar, and a hundredth more would not fit;
    the page's height is its rows and the gaps between them;
  - with Fit on, the size follows the window, smaller than 100% on a small
    one; Fit pressed again keeps the size it was at, and the window then
    leaves it alone; Fit pressed while the page has a scrollbar beside it
    fits it as Fit pressed at 100% does;
  - the size chosen is kept by the browser: Fit, a size, a size out of range
    (kept as the nearest end) and nonsense (100%) across a reload;
  - on a window as narrow as a phone the buttons are not shown and the page is
    at 100%, in one column; made wide again, the size chosen is back;
  - a page drawn so large that it is as narrow as a phone's is laid out in one
    column, and at a size that leaves it wider, as it was;
  - at 200%: the chart says the time under the pointer, its readout beside the
    pointer, and a click sets the page's time there; a flat scene says the
    shape under the pointer where its own pixels say another; a table made too
    short for its rows keeps the time's row in sight as the time jumps; a
    scene in 3D says the shape under the pointer, offers its menu, is moved by
    shift-drag by as much as the pointer went, and the wheel keeps what is
    under the pointer there; the far field app's profile says the place under
    the pointer, on its map and its curve;
  - an app whose Size, in the designer, is Fit to the window: written into the
    model, it opens at Fit whatever its user chose, from Run app each time and
    from a link; a size chosen while it runs is its user's, kept, and another
    page keeps it; set back to as its user chose, it opens at their size;
  - no page raised anything, and the browser logged no error.
"""
import asyncio, functools, http.server, json, math, os, shutil, signal, subprocess, sys, tempfile, threading, time
import urllib.request
import websockets

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.normpath(os.path.join(HERE, '..', '..', '..'))
sys.path.insert(0, os.path.join(HERE, '..'))
from serve import Server  # noqa: E402  (the page tests' server: a listen queue long enough for a page's modules)

CHROME = os.environ.get('CHROME', '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome')

WATCH = """window.__errors = [];
addEventListener('error', e => window.__errors.push(String(e.message)));
addEventListener('unhandledrejection', e => window.__errors.push('rejected: ' + e.reason));"""

# As the bar says them, and as apprun.js steps through them.
SIZES = [0.5, 0.67, 0.75, 0.8, 0.9, 1, 1.1, 1.25, 1.5, 1.75, 2, 2.5, 3, 4]
ROW, GAP, WIDE = 28, 8, 1400
PAGES = ['Dose', 'Inventories', 'Section', 'Through time', 'The spread']
KEY = 'kompartment.appSize'
MINUS = '\N{MINUS SIGN}'


def fit_of(width, height, rows):
    """Fit's size, worked out here as css/app.css lays a page out: its rows and gaps in the height, 1400 pixels in the width."""
    tall = rows * ROW + (rows - 1) * GAP
    k = math.floor(100 * min(max(1, width / WIDE), height / tall)) / 100
    return min(4, max(0.5, k))


def text_of(k):
    return '%d%%' % round(k * 100)


def size(s):
    """The size the sheet is drawn at, as it was given it: `currentCSSZoom` is the browser's single-precision copy."""
    return float(s['zoom'] or 1)


# The page as drawn: the size, the bar's buttons, the room, the grid and every canvas on the sheet.
STATE = """JSON.stringify((() => {
  const q = (s) => document.querySelector('#app-run ' + s);
  const body = q('.app-run-body'), sheet = q('.app-run-sheet'), grid = q('.app-run-grid'), group = q('.app-run-size');
  const s = getComputedStyle(body);
  const box = (e) => { const r = e.getBoundingClientRect(); return [r.left, r.top, r.width, r.height]; };
  return {
    zoom: sheet.style.zoom, z: sheet.currentCSSZoom, big: sheet.classList.contains('is-larger'),
    level: q('.app-run-level')?.textContent ?? null, said: q('.app-run-level')?.getAttribute('aria-label') ?? null,
    fit: q('.app-run-fit')?.getAttribute('aria-pressed') ?? null,
    smallest: q('.app-run-smaller')?.disabled ?? null, largest: q('.app-run-larger')?.disabled ?? null,
    shown: !!group && !group.hidden && getComputedStyle(group).display !== 'none',
    room: [body.offsetWidth - parseFloat(s.paddingLeft) - parseFloat(s.paddingRight), body.offsetHeight - parseFloat(s.paddingTop) - parseFloat(s.paddingBottom)],
    bar: body.offsetWidth - body.clientWidth,
    rows: Number(grid.style.getPropertyValue('--rows')),
    own: [grid.offsetWidth, grid.offsetHeight], grid: box(grid), sheet: box(sheet), sheetOwn: sheet.clientWidth,
    scroll: [body.scrollWidth, body.clientWidth, body.scrollHeight, body.clientHeight],
    page: [...document.querySelectorAll('#app-run .app-run-page.is-on')].map((b) => b.textContent)[0] ?? null,
    items: [...grid.children].filter((i) => i.classList.contains('app-item')).map(box),
    canvases: [...sheet.querySelectorAll('canvas')].filter((c) => c.clientWidth > 0 && c.getClientRects().length)
      .map((c) => [c.className || c.parentNode.className, c.width, c.height, c.clientWidth, c.clientHeight, c.currentCSSZoom]),
    dpr: devicePixelRatio, kept: localStorage.getItem('""" + KEY + """'), errors: window.__errors,
  };
})())"""

# The bar's group and Edit beside it.
GROUP = """JSON.stringify((() => {
  const bar = document.querySelector('#app-run .app-run-bar');
  const g = bar.querySelector('.app-run-size'), edit = bar.querySelector('.app-run-edit');
  const kids = [...bar.children];
  const mid = (e) => { const r = e.getBoundingClientRect(); return Math.round((r.top + r.height / 2) * 10) / 10; };
  return { role: g.getAttribute('role'), label: g.getAttribute('aria-label'), after: kids.indexOf(g) === kids.indexOf(edit) + 1,
    buttons: [...g.children].map((b) => [b.tagName, b.type, b.textContent, b.title, b.getAttribute('aria-label'), Math.round(b.getBoundingClientRect().height * 10) / 10, mid(b)]),
    edit: [Math.round(edit.getBoundingClientRect().height * 10) / 10, mid(edit)] };
})())"""

# Every part of the app drawn on a canvas, as it is drawn: caught as each draws, from here on.
CATCH = """(async () => {
  const c = await import('/kompartment/src/ui/chart.js');
  const s = await import('/kompartment/src/ui/sceneview.js');
  const p = await import('/kompartment/src/ui/profileview.js');
  window.__paint = await import('/kompartment/src/ui/scenepaint.js');
  window.__arrows = await import('/kompartment/src/ui/scenearrows.js');
  window.__kinds = { chart: c.TimeChart, scene: s.SceneView, profile: p.ProfileView };
  window.__views = new Set();
  for (const [kind, m] of [[c.TimeChart, 'draw'], [s.SceneView, 'paint'], [p.ProfileView, 'paint']]) {
    const was = kind.prototype[m];
    kind.prototype[m] = function (...a) { window.__views.add(this); return was.apply(this, a); };
  }
  return true;
})()"""

LIVE = "[...window.__views].filter((v) => v instanceof window.__kinds.%s && v.canvas.isConnected && v.canvas.closest('#app-run'))"

# A point of the chart: the time a fraction along its times, in the window's pixels.
CHART_AT = """JSON.stringify((() => {
  const ch = """ + (LIVE % 'chart') + """[0];
  const r = ch.canvas.getBoundingClientRect(); const z = ch.canvas.currentCSSZoom; const t = ch.data.t;
  const k = Math.round((t.length - 1) * %f); const x = ch.sx(t[k]); const y = ch.plot.y + ch.plot.h / 2;
  return { k, n: t.length, z, vx: r.left + x * z, vy: r.top + y * z };
})())"""

CHART_SAYS = """JSON.stringify((() => {
  const ch = """ + (LIVE % 'chart') + """[0]; const r = ch.tooltip.getBoundingClientRect();
  return { hover: ch.hover, hidden: ch.tooltip.hidden, left: r.left, right: r.right, head: ch.tooltip.querySelector('.tt-head')?.textContent ?? null };
})())"""

# A point of a flat scene inside a shape, and off every arrow, that its own pixels read as that shape and the
# window's, taken as its own, as another or none.
FLAT_AT = """JSON.stringify((() => {
  const v = """ + (LIVE % 'scene') + """.find((x) => !x.spatial());
  const r = v.canvas.getBoundingClientRect(); const z = v.canvas.currentCSSZoom; const w = v.canvas.clientWidth, h = v.canvas.clientHeight;
  const b = document.querySelector('#app-run .app-run-body').getBoundingClientRect();
  const at = (x, y) => window.__paint.shapeAt(v.items, v.port.X(x), v.port.Y(y))?.shape.id ?? null;
  const arrow = (x, y) => !!window.__arrows.arrowAt(v.drawnArrows, x, y);
  for (let y = 4; y < h - 4; y += 2) for (let x = 4; x < w - 4; x += 2) {
    const vy = r.top + y * z; if (vy < b.top + 6 || vy > b.bottom - 6) continue;
    const id = at(x, y); if (!id || arrow(x, y) || arrow(x - 3, y) || arrow(x + 3, y) || arrow(x, y - 3) || arrow(x, y + 3)) continue;
    const naive = x * z < w && y * z < h ? at(x * z, y * z) : 'outside';
    if (naive !== id) return { id, naive, z, vx: r.left + x * z, vy };
  }
  return null;
})())"""

FLAT_SAYS = """JSON.stringify((() => { const v = """ + (LIVE % 'scene') + """.find((x) => !x.spatial());
  return { hover: v.hover, arrow: v.hoverArrow, readout: v.el.querySelector('.scene-readout')?.textContent ?? null }; })())"""

# The short table: its marked row, in sight inside its own box below its head.
TABLE = """JSON.stringify((() => {
  const wrap = document.querySelector('#app-run .app-table-wrap'); const row = wrap?.querySelector('tr.is-now');
  if (!row) return null;
  const a = row.getBoundingClientRect(), b = wrap.getBoundingClientRect(), head = wrap.querySelector('thead').getBoundingClientRect().height;
  const z = wrap.currentCSSZoom, inside = b.top + (wrap.clientTop + wrap.clientHeight) * z;
  return { inSight: a.top >= b.top + wrap.clientTop * z + head - 1 && a.bottom <= inside + 1, across: wrap.scrollWidth > wrap.clientWidth,
    top: wrap.scrollTop, most: wrap.scrollHeight - wrap.clientHeight,
    k: Number(document.querySelector('#app-run .app-time-range').value), time: row.querySelector('th').textContent };
})())"""

SPACE = "(" + (LIVE % 'scene') + ".find((x) => x.spatial()))"

# Down a column of the 3D picture from a point of the window: the window's y at which the shape there ends.
EDGE = """JSON.stringify((() => { const v = """ + SPACE + """; const r = v.canvas.getBoundingClientRect(); const z = v.canvas.currentCSSZoom;
  const x = (%f - r.left) / z; let y = (%f - r.top) / z; const id = v.space.shapeAt(x, y)?.id ?? null;
  while (y < v.canvas.clientHeight && (v.space.shapeAt(x, y)?.id ?? null) === id) y += 0.25;
  return { id, edge: r.top + y * z, z, zoom: v.state.look.zoom }; })())"""

# A point to press on the soil in 3D: half way down a column of it, in the part of the picture the window shows.
SOIL = """JSON.stringify((() => { const v = """ + SPACE + """; const r = v.canvas.getBoundingClientRect(); const z = v.canvas.currentCSSZoom;
  const w = v.canvas.clientWidth, h = v.canvas.clientHeight;
  const b = document.querySelector('#app-run .app-run-body').getBoundingClientRect();
  const y0 = Math.max(2, (b.top + 10 - r.top) / z), y1 = Math.min(h - 2, (b.bottom - 10 - r.top) / z);
  for (let x = Math.round(w * 0.35); x < w - 2; x += 3) { let top = null, bottom = null;
    for (let y = y0; y < y1; y += 1) { const id = v.space.shapeAt(x, y)?.id; if (id === 's3') { top ??= y; bottom = y; } else if (top != null) break; }
    if (top != null && bottom - top > 14) return { vx: r.left + x * z, vy: r.top + ((top + bottom) / 2) * z, z };
  }
  return null; })())"""

# A point of each profile on the page whose place its own pixels read, and the window's, taken as its own, misread.
PROFILE_AT = """JSON.stringify(""" + (LIVE % 'profile') + """.map((v) => {
  const r = v.canvas.getBoundingClientRect(); const z = v.canvas.currentCSSZoom; const w = v.canvas.clientWidth, h = v.canvas.clientHeight;
  const b = document.querySelector('#app-run .app-run-body').getBoundingClientRect();
  // As the profile holds what is under the pointer: a cell of its map, or a place on its curve, row nought.
  const read = (x, y) => { if (!v.painted) return null; if (v.painted.cellAt) return JSON.stringify(v.painted.cellAt(x, y));
    const place = v.painted.placeAt(x, y); return JSON.stringify(place == null ? null : { place, row: 0 }); };
  for (let y = h * 0.2; y < h * 0.8; y += 3) for (let x = w * 0.15; x < w * 0.45; x += 3) {
    const vy = r.top + y * z; if (vy < b.top + 10 || vy > b.bottom - 10) continue;
    const want = read(x, y); if (want == null || want === 'null') continue;
    const naive = read(x * z, y * z);
    if (naive !== want) return { want, naive, vx: r.left + x * z, vy, z, map: !!v.painted.cellAt };
  }
  return null;
}))"""

# The biosphere's app with its Section scene in 3D and its table on Through time four rows high, as a link.
LINK = """(async () => {
  const { encodeModel, linkFor } = await import('/kompartment/src/io/applink.js');
  const m = await (await fetch('/kompartment/examples/biosphere.json')).json();
  const page = (name) => m.app.pages.find((p) => p.name === name).components;
  page('Section').find((c) => c.type === 'scene').view = '3d';
  page('Through time').find((c) => c.type === 'table').h = 4;
  return linkFor(location.origin + '/kompartment/index.html', await encodeModel(m));
})()"""

# The biosphere's app as a link, saying it opens at Fit.
FIT_LINK = """(async () => {
  const { encodeModel, linkFor } = await import('/kompartment/src/io/applink.js');
  const m = await (await fetch('/kompartment/examples/biosphere.json')).json();
  m.app.size = 'fit';
  return linkFor(location.origin + '/kompartment/index.html', await encodeModel(m));
})()"""

# The designer's Size: its label, its choices, the one chosen, and the row before it.
SIZE_ROW = """JSON.stringify((() => {
  const s = document.querySelector('#panel-app [data-prop=app-size]');
  if (!s) return null;
  const row = s.closest('.appd-row');
  return { label: row.querySelector('label').textContent, value: s.value,
    options: [...s.options].map((o) => [o.value, o.textContent]),
    after: row.previousElementSibling?.querySelector('label')?.textContent ?? null };
})())"""
SIZE_CHOICE = "document.querySelector('#panel-app [data-prop=app-size]')"
RUN_APP = "[...document.querySelectorAll('#panel-app button')].find((b) => b.textContent.includes('Run app'))"
EDITOR_READY = "document.querySelectorAll('.graph-nodes .gnode').length > 3"
LEFT = "!document.querySelector('#app.is-app-run')"

PAGE_TAB = "[...document.querySelectorAll('#app-run .app-run-page')].find((b) => b.textContent === %s)"
READY = "!!document.querySelector('#app.is-app-run .app-run-grid')"
RAN = "!document.querySelector('#app-run .app-run-body.is-running') && !document.querySelector('#app-run .app-run-status').textContent"
MENU = "JSON.stringify([...document.querySelectorAll('.menu-layer .menu-item')].map((b) => b.textContent.trim()))"


class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *args):  # noqa: D102
        pass


def start_server():
    """The repository served on a port of its own: (server, port)."""
    httpd = Server(('127.0.0.1', 0), functools.partial(Quiet, directory=ROOT))
    threading.Thread(target=httpd.serve_forever, daemon=True).start()
    return httpd, httpd.socket.getsockname()[1]


def start_chrome(profile):
    """A headless Chrome with its graphics card, heard by nobody: (process, port)."""
    proc = subprocess.Popen(
        [CHROME, '--headless=new', '--remote-debugging-port=0', '--user-data-dir=' + profile,
         '--no-first-run', '--no-default-browser-check', '--mute-audio', '--disable-background-networking',
         '--disable-component-update', '--window-size=1500,950', 'about:blank'],
        stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    port_file = os.path.join(profile, 'DevToolsActivePort')
    end = time.time() + 30
    while time.time() < end:
        if proc.poll() is not None:
            raise RuntimeError('Chrome stopped at once (exit %s)' % proc.returncode)
        try:
            with open(port_file, encoding='ascii') as fh:
                return proc, int(fh.readline())
        except (OSError, ValueError):
            time.sleep(0.1)
    proc.terminate()
    raise RuntimeError('Chrome did not say which port it listens on')


async def run(http_port, cdp_port):
    base = 'http://127.0.0.1:%d/kompartment/index.html' % http_port
    version = json.load(urllib.request.urlopen('http://127.0.0.1:%d/json/version' % cdp_port))
    async with websockets.connect(version['webSocketDebuggerUrl'], max_size=200 * 1024 * 1024) as bws:
        counter = [0]
        logged = []
        failures = []
        passed = [0]
        tab = {'sid': None, 'target': None}

        def check(condition, message):
            if condition:
                passed[0] += 1
            else:
                failures.append(message)

        async def cmd(method, params=None, sid=None, seconds=60):
            counter[0] += 1
            mid = counter[0]
            message = {'id': mid, 'method': method, 'params': params or {}}
            if sid:
                message['sessionId'] = sid
            await bws.send(json.dumps(message))
            end = time.monotonic() + seconds
            while True:
                try:
                    reply = json.loads(await asyncio.wait_for(bws.recv(), max(0.1, end - time.monotonic())))
                except asyncio.TimeoutError:
                    what = (params or {}).get('expression', '')
                    raise AssertionError('the browser did not answer %s in %d s%s' % (method, seconds, ': ' + ' '.join(what.split())[:160] if what else '')) from None
                if reply.get('id') == mid:
                    if 'error' in reply:
                        raise AssertionError('%s: %s' % (method, reply['error']))
                    return reply
                if reply.get('method') == 'Log.entryAdded':
                    entry = reply['params']['entry']
                    if entry.get('level') == 'error':
                        logged.append('%s: %s' % (entry.get('source'), entry.get('text', '')[:200]))
                elif reply.get('method') == 'Runtime.consoleAPICalled' and reply['params'].get('type') == 'error':
                    logged.append('console: %s' % ' '.join(str(a.get('value', a.get('description', ''))) for a in reply['params'].get('args', []))[:200])

        async def ev(expression, seconds=60):
            reply = await cmd('Runtime.evaluate', {'expression': expression, 'awaitPromise': True, 'returnByValue': True,
                                                   'timeout': seconds * 1000}, tab['sid'], seconds + 20)
            result = reply.get('result', {})
            if 'exceptionDetails' in result:
                raise AssertionError('page threw: ' + json.dumps(result['exceptionDetails'])[:400])
            return result.get('result', {}).get('value')

        async def until(expression, seconds=60):
            end = time.monotonic() + seconds
            while time.monotonic() < end:
                try:
                    if await ev(expression):
                        return True
                except AssertionError:
                    pass
                await asyncio.sleep(0.2)
            raise AssertionError('waited %d s for %s' % (seconds, ' '.join(expression.split())[:160]))

        async def state():
            # A size takes the next frame to reach every canvas: two frames, then read.
            await ev('new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(done, 60))))')
            return json.loads(await ev(STATE))

        async def metrics(width, height, scale=1):
            await cmd('Emulation.setDeviceMetricsOverride', {'width': width, 'height': height, 'deviceScaleFactor': scale, 'mobile': False}, tab['sid'])
            await asyncio.sleep(0.6)

        async def open_tab(width, height, url, scale=1):
            """A tab of its own at this size, the one in front: the last one is closed."""
            if tab['target']:
                await cmd('Target.closeTarget', {'targetId': tab['target']})
            target = (await cmd('Target.createTarget', {'url': 'about:blank'}))['result']['targetId']
            sid = (await cmd('Target.attachToTarget', {'targetId': target, 'flatten': True}))['result']['sessionId']
            tab.update(sid=sid, target=target)
            for method in ('Page.enable', 'Runtime.enable', 'Log.enable'):
                await cmd(method, None, sid)
            await cmd('Page.bringToFront', None, sid)
            await cmd('Emulation.setEmulatedMedia', {'features': [{'name': 'prefers-color-scheme', 'value': 'light'}]}, sid)
            await metrics(width, height, scale)
            await cmd('Page.addScriptToEvaluateOnNewDocument', {'source': WATCH}, sid)
            await cmd('Page.navigate', {'url': url}, sid)

        async def ready(ran=True):
            await until(READY, 60)
            if ran:
                await until(RAN, 120)
            await asyncio.sleep(0.6)

        async def reload():
            await cmd('Page.reload', {'ignoreCache': True}, tab['sid'])
            await asyncio.sleep(0.5)
            await ready()

        async def mouse(kind, x, y, button='none', buttons=0, clicks=0, modifiers=0):
            await cmd('Input.dispatchMouseEvent', {'type': kind, 'x': x, 'y': y, 'button': button, 'buttons': buttons,
                                                   'clickCount': clicks, 'modifiers': modifiers}, tab['sid'])

        async def press(x, y, button='left', modifiers=0, pause=0.3):
            await mouse('mouseMoved', x, y, modifiers=modifiers)
            await mouse('mousePressed', x, y, button, 1 if button == 'left' else 2, 1, modifiers)
            await mouse('mouseReleased', x, y, button, 0, 1, modifiers)
            await asyncio.sleep(pause)

        async def click(expression, pause=0.3):
            xy = await ev("""(() => { const e = %s; if (!e) return null; const b = e.getBoundingClientRect();
              return [b.x + b.width / 2, b.y + b.height / 2]; })()""" % expression)
            if not xy:
                raise AssertionError('nothing to click: ' + expression[:90])
            await press(*xy, pause=pause)

        async def key(name, code, pause=0.15):
            base_key = {'key': name, 'code': name, 'windowsVirtualKeyCode': code, 'nativeVirtualKeyCode': code}
            await cmd('Input.dispatchKeyEvent', dict(base_key, type='rawKeyDown'), tab['sid'])
            await cmd('Input.dispatchKeyEvent', dict(base_key, type='keyUp'), tab['sid'])
            await asyncio.sleep(pause)

        async def choose(expression, value):
            # A list's own menu is the browser's and out of a page's reach: the
            # choice is made as the menu makes it.
            await ev("""(() => { const s = %s; s.value = %s;
              s.dispatchEvent(new Event('change', { bubbles: true })); })()""" % (expression, json.dumps(value)))
            await asyncio.sleep(0.3)

        def bar_button(name):
            return "document.querySelector('#app-run .app-run-%s')" % name

        def dots(s):
            """The canvases that hold other than their size on the screen in dots: (name, width, height, wanted)."""
            wrong = []
            for name, w, h, cw, ch, z in s['canvases']:
                ratio = s['dpr'] * z
                if abs(w - round(cw * ratio)) > 1 or abs(h - round(ch * ratio)) > 1:
                    wrong.append((name, w, h, round(cw * ratio), round(ch * ratio)))
            return wrong

        def fits(s, k):
            """Whether the page at size k has the room it needs, and no more than a hundredth of a size to spare."""
            rows = s['rows']
            tall = rows * ROW + (rows - 1) * GAP
            whole = s['scroll'][2] <= s['scroll'][3] and s['scroll'][0] <= s['scroll'][1]
            snug = k >= 4 or (k + 0.01) * tall > s['room'][1] or ((k + 0.01) > max(1, s['room'][0] / WIDE))
            return whole and snug and s['own'][1] == tall

        try:
            # --- the bar's buttons, and 100% as it was -----------------------------------------------------
            await open_tab(2560, 1440, base + '?model=biosphere.json&app')
            await ready()
            g = json.loads(await ev(GROUP))
            names = [b[2:5] for b in g['buttons']]
            check(g['role'] == 'group' and g['label'] == 'Size of the page' and g['after']
                  and names == [[MINUS, 'Smaller', 'Smaller'], ['100%', 'Back to 100%', '100%: back to 100%'], ['+', 'Larger', 'Larger'],
                                ['Fit', 'Fit: the whole page in the window, as large as it will go', 'Fit: the whole page in the window, as large as it will go']]
                  and all(b[0] == 'BUTTON' and b[1] == 'button' for b in g['buttons']),
                  'the size is a group after Edit of four buttons, each saying what it does: %s' % g)
            check(all(b[5] == g['edit'][0] and abs(b[6] - g['edit'][1]) <= 0.5 for b in g['buttons']),
                  'the size buttons are as tall as Edit and level with it: %s, Edit %s' % ([b[5:] for b in g['buttons']], g['edit']))
            s = await state()
            mid = (s['grid'][0] - s['sheet'][0]) - (s['sheet'][0] + s['sheet'][2] - s['grid'][0] - s['grid'][2])
            check(s['zoom'] == '' and s['z'] == 1 and s['level'] == '100%' and s['fit'] == 'false' and not s['smallest'] and not s['largest']
                  and s['shown'] and s['kept'] is None and s['own'][0] == WIDE and s['grid'][2] == WIDE and abs(mid) <= 1 and not s['big'],
                  'at 100%% the page is 1400 pixels wide in the middle of a wide window, no zoom on its sheet: %s' % {k: s[k] for k in ('zoom', 'level', 'fit', 'own', 'grid', 'sheet', 'kept')})
            check(not dots(s) and s['canvases'], 'at 100%% the canvases hold their size in dots: %s of %d' % (dots(s), len(s['canvases'])))

            # --- Larger and Smaller step through a browser's sizes ----------------------------------------
            seen, wrong = [], []
            for _ in range(len(SIZES)):
                if (await state())['largest']:
                    break
                await click(bar_button('larger'))
                s = await state()
                seen.append(s['level'])
                wrong += [(s['level'], w) for w in dots(s)]
            check(seen == [text_of(k) for k in SIZES if k > 1] and s['largest'] and not s['smallest'] and s['zoom'] == '4' and s['z'] == 4
                  and s['said'] == '400%: back to 100%' and s['kept'] == '4' and abs(s['own'][0] - s['sheetOwn']) <= 1 and abs(s['grid'][2] - s['sheet'][2]) <= 1,
                  'Larger goes through %s, greyed out at 400%%, the page as wide as the window: %s'
                  % (seen, {k: s[k] for k in ('zoom', 'largest', 'said', 'kept', 'own', 'sheetOwn', 'grid', 'sheet')}))
            check(not wrong, 'every canvas holds its size on the screen in dots at every larger size: %s' % wrong[:4])
            await click(bar_button('level'))
            s = await state()
            check(s['zoom'] == '' and s['level'] == '100%' and s['kept'] == '1' and s['grid'][2] == WIDE and not dots(s),
                  'the size itself goes back to 100%%: %s' % {k: s[k] for k in ('zoom', 'level', 'kept', 'grid')})
            seen = []
            for _ in range(len(SIZES)):
                if (await state())['smallest']:
                    break
                await click(bar_button('smaller'))
                s = await state()
                seen.append(s['level'])
                wrong += [(s['level'], w) for w in dots(s)]
            mid = (s['grid'][0] - s['sheet'][0]) - (s['sheet'][0] + s['sheet'][2] - s['grid'][0] - s['grid'][2])
            check(seen == [text_of(k) for k in reversed(SIZES) if k < 1] and s['smallest'] and not s['largest'] and s['zoom'] == '0.5'
                  and abs(s['grid'][2] - WIDE / 2) <= 0.5 and abs(mid) <= 1 and not s['big'],
                  'Smaller goes through %s, greyed out at 50%%, the page in the middle: %s' % (seen, {k: s[k] for k in ('zoom', 'smallest', 'grid', 'sheet')}))
            check(not wrong, 'every canvas holds its size on the screen in dots at every smaller size: %s' % wrong[:4])

            # --- Fit: each page as large as it goes, the window followed ----------------------------------
            await click(bar_button('fit'))
            sizes = {}
            for name in PAGES:
                await click(PAGE_TAB % json.dumps(name), pause=0.8)
                s = await state()
                want = fit_of(s['room'][0], s['room'][1], s['rows'])
                sizes[name] = s['level']
                check(s['page'] == name and s['fit'] == 'true' and s['kept'] == 'fit' and abs(size(s) - want) < 1e-9 and abs(s['z'] - want) < 1e-6 and s['level'] == text_of(want)
                      and fits(s, want) and not dots(s),
                      'Fit draws %s at %s (%s worked out from %s rows in %s), the whole page in the room and no more: %s'
                      % (name, s['level'], text_of(want), s['rows'], s['room'], {k: s[k] for k in ('own', 'scroll', 'fit', 'kept')}))
            check(sizes == {'Dose': '180%', 'Inventories': '180%', 'Section': '180%', 'Through time': '155%', 'The spread': '148%'},
                  'on a window of 2560 by 1440 the wide pages fit the width and the tall ones the height: %s' % sizes)
            for width, height in ((1920, 1080), (1280, 800)):
                await metrics(width, height)
                s = await state()
                want = fit_of(s['room'][0], s['room'][1], s['rows'])
                check(abs(size(s) - want) < 1e-9 and s['level'] == text_of(want) and fits(s, want) and not dots(s),
                      'with Fit on a window of %d by %d draws The spread at %s (%s worked out): %s'
                      % (width, height, s['level'], text_of(want), {k: s[k] for k in ('room', 'own', 'scroll')}))
            small = want
            check(small < 1, 'on a small window Fit draws a tall page smaller than 100%%: %s' % s['level'])
            await click(bar_button('fit'))
            s = await state()
            check(s['fit'] == 'false' and size(s) == small and s['kept'] == json.dumps(small),
                  'Fit pressed again keeps the size it was at: %s, kept %s' % (s['level'], s['kept']))
            await metrics(2560, 1440)
            s = await state()
            check(size(s) == small and s['level'] == text_of(small), 'Fit off, the window leaves the size alone: %s' % s['level'])
            await click(bar_button('larger'))
            s = await state()
            step = next(k for k in SIZES if k > small)
            check(s['level'] == text_of(step), 'from a size Fit chose Larger goes to the next step, %s: %s' % (text_of(step), s['level']))
            # Fit pressed where the page has a scrollbar beside it fits it as from where it has none.
            await click(PAGE_TAB % json.dumps('Dose'), pause=0.8)
            await click(bar_button('level'))
            for _ in range(6):
                await click(bar_button('larger'), pause=0.1)
            s = await state()
            scrolled = s['level'] == '250%' and s['scroll'][2] > s['scroll'][3] and s['bar'] > 0 and s['room'][0] == 2520
            await click(bar_button('fit'))
            s = await state()
            check(scrolled and s['level'] == sizes['Dose'] and fits(s, size(s)) and s['bar'] == 0,
                  'Fit pressed at 250%%, a scrollbar beside the page, draws Dose at %s as from 100%%: %s (%s)' % (sizes['Dose'], s['level'], scrolled))
            await click(bar_button('fit'))

            # --- kept by the browser --------------------------------------------------------------------
            await click(bar_button('fit'))
            await reload()
            s = await state()
            want = fit_of(s['room'][0], s['room'][1], s['rows'])
            check(s['kept'] == 'fit' and s['fit'] == 'true' and s['page'] == 'Dose' and abs(size(s) - want) < 1e-9 and fits(s, want),
                  'Fit is kept across a reload: %s at %s' % (s['page'], s['level']))
            await click(bar_button('larger'))
            await reload()
            s = await state()
            check(s['kept'] == '2' and s['zoom'] == '2' and s['level'] == '200%' and s['fit'] == 'false' and not dots(s),
                  'a size is kept across a reload: %s, kept %s' % (s['level'], s['kept']))
            for kept, level in (('9', '400%'), ('0.1', '50%'), ('big', '100%'), ('-2', '100%')):
                await ev("localStorage.setItem('%s', %s)" % (KEY, json.dumps(kept)))
                await reload()
                s = await state()
                check(s['level'] == level and size(s) == float(level[:-1]) / 100,
                      'kept as %s the page opens at %s: %s' % (kept, level, s['level']))

            # --- a phone, and a page as narrow as one ----------------------------------------------------
            await ev("localStorage.setItem('%s', '1.5')" % KEY)
            await metrics(1500, 950)
            await reload()
            await metrics(600, 900)
            s = await state()
            check(not s['shown'] and s['zoom'] == '' and s['z'] == 1 and s['kept'] == '1.5'
                  and all(abs(i[2] - s['grid'][2]) <= 1 for i in s['items']),
                  'on a window as narrow as a phone the size is not shown, and the page is at 100%%, in one column: %s' % {k: s[k] for k in ('shown', 'zoom', 'kept')})
            await metrics(1500, 950)
            s = await state()
            check(s['shown'] and s['zoom'] == '1.5' and s['level'] == '150%' and not dots(s), 'made wide again the size chosen is back: %s' % s['level'])
            for clicks, one in ((5, False), (6, True), (8, True)):
                await click(bar_button('level'))
                for _ in range(clicks):
                    await click(bar_button('larger'), pause=0.1)
                s = await state()
                full = [abs(i[2] - s['grid'][2]) <= 1 for i in s['items']]
                stacked = all(b[1] >= a[1] + a[3] - 1 for a, b in zip(s['items'], s['items'][1:]))
                check(s['big'] and (all(full) and stacked if one else not all(full)) and (s['sheetOwn'] <= 608) == one,
                      'at %s the page, %d of its own pixels wide, is laid out %s: %s full width'
                      % (s['level'], s['sheetOwn'], 'in one column' if one else 'as at 100%', sum(full)))
            errors = await ev('JSON.stringify(window.__errors)')
            check(errors == '[]', 'the page raised nothing: %s' % errors)

            # --- on a screen of two dots a pixel --------------------------------------------------------
            await ev("localStorage.setItem('%s', '1.5')" % KEY)
            await open_tab(1500, 950, base + '?model=biosphere.json&app', scale=2)
            await ready()
            wrong = []
            for name in PAGES:
                await click(PAGE_TAB % json.dumps(name), pause=0.8)
                s = await state()
                wrong += dots(s)
            check(s['dpr'] == 2 and s['z'] == 1.5 and not wrong, 'at 150%% on a screen of two dots a pixel every canvas holds three dots a pixel of its own: %s' % wrong[:4])

            # --- a pointer at 200%: the chart, a flat scene, a short table, a scene in 3D ------------------
            await ev("localStorage.setItem('%s', '2')" % KEY)
            await open_tab(1500, 950, base + '?model=biosphere.json&app')
            await until(READY, 60)
            link = await ev(LINK)
            await cmd('Page.navigate', {'url': link}, tab['sid'])
            await asyncio.sleep(0.5)
            await ready()
            await ev(CATCH)
            await click(PAGE_TAB % json.dumps('Through time'), pause=1.2)
            await ev("(%s)[0].canvas.scrollIntoView({ block: 'center' })" % (LIVE % 'chart'))
            await asyncio.sleep(0.5)
            at = json.loads(await ev(CHART_AT % 0.3))
            await mouse('mouseMoved', at['vx'], at['vy'])
            await asyncio.sleep(0.4)
            says = json.loads(await ev(CHART_SAYS))
            beside = abs(says['left'] - (at['vx'] + 14 * at['z'])) <= 1.5 or abs(says['right'] - (at['vx'] - 14 * at['z'])) <= 1.5
            check(at['z'] == 2 and says['hover'] == at['k'] and not says['hidden'] and beside,
                  'at 200%% the chart reads the time under the pointer, %s of %s, its readout beside it: %s' % (at['k'], at['n'], says))
            await press(at['vx'], at['vy'], pause=0.6)
            t = json.loads(await ev(TABLE))
            check(t and t['k'] == at['k'], 'a click on the chart sets the page’s time there: %s, the chart said %s' % (t and t['k'], at['k']))
            # The short table follows jumps of the time: from the chart, and the keys at the ends.
            jumps = []
            for frac in (0.85, 0.1, 0.6, 0.35):
                await asyncio.sleep(1.1)  # a second press within one is a double-click to the chart
                at = json.loads(await ev(CHART_AT % frac))
                await press(at['vx'], at['vy'], pause=0.6)
                jumps.append(json.loads(await ev(TABLE)))
            check(all(j and j['inSight'] for j in jumps) and any(j['top'] > 0 for j in jumps) and max(j['most'] for j in jumps) > 40,
                  'the short table keeps the time’s row in sight as the time jumps: %s' % [(j['k'], j['top'], j['inSight']) for j in jumps])
            await ev("document.querySelector('#app-run .app-time-range').focus()")
            await key('End', 35, 0.4)
            end = json.loads(await ev(TABLE))
            await key('Home', 36, 0.4)
            home = json.loads(await ev(TABLE))
            check(end['inSight'] and end['top'] >= end['most'] - 1 and home['inSight'] and home['top'] == 0 and end['across'],
                  'and at the last time and the first, its last row clear of the bar it scrolls across by: %s, %s' % (end, home))
            # A flat scene: the shape under the pointer.
            await ev("(%s).find((x) => !x.spatial()).canvas.scrollIntoView({ block: 'center' })" % (LIVE % 'scene'))
            await asyncio.sleep(0.6)
            spot = json.loads(await ev(FLAT_AT))
            if spot:
                await mouse('mouseMoved', spot['vx'], spot['vy'])
                await asyncio.sleep(0.5)
                says = json.loads(await ev(FLAT_SAYS))
            check(spot and says['hover'] == spot['id'] and not says['arrow'] and says['readout'],
                  'at 200%% a flat scene says the shape under the pointer, %s, where its own pixels would read %s: %s'
                  % (spot and spot['id'], spot and spot['naive'], spot and says))
            # In 3D.
            await click(PAGE_TAB % json.dumps('Section'), pause=1.2)
            await ev("%s.canvas.scrollIntoView({ block: 'center' })" % SPACE)
            await asyncio.sleep(1.5)
            soil = json.loads(await ev(SOIL))
            check(soil is not None, 'the soil is on the 3D picture at 200%')
            if soil:
                x0, y0 = soil['vx'], soil['vy']
                await mouse('mouseMoved', x0, y0)
                await asyncio.sleep(0.6)
                hover = await ev('%s.hover' % SPACE)
                readout = await ev("document.querySelector('#app-run .app-scene .scene-readout').textContent")
                check(hover == 's3' and readout.startswith('Soil'), 'at 200%% a scene in 3D says the shape under the pointer: %s, %r' % (hover, readout[:60]))
                await press(x0, y0, button='right', pause=0.5)
                menu = json.loads(await ev(MENU))
                check(any(m.startswith('Hide Soil') for m in menu), 'its menu is the shape’s under the pointer: %s' % menu)
                await key('Escape', 27, 0.4)
                before = json.loads(await ev(EDGE % (x0, y0)))
                dy = 30
                await mouse('mouseMoved', x0, y0, modifiers=8)
                await mouse('mousePressed', x0, y0, 'left', 1, 1, 8)
                for i in range(1, 9):
                    await mouse('mouseMoved', x0, y0 + dy * i / 8, 'left', 1, 0, 8)
                    await asyncio.sleep(0.03)
                await mouse('mouseReleased', x0, y0 + dy, 'left', 0, 1, 8)
                await asyncio.sleep(1.5)
                after = json.loads(await ev(EDGE % (x0, y0 + dy)))
                check(before['id'] == after['id'] == 's3' and abs(after['edge'] - before['edge'] - dy) <= 1,
                      'shift-drag moves the picture by as much as the pointer went: %.2f for %d' % (after['edge'] - before['edge'], dy))
                x1, y1 = x0, after['edge'] - 12
                e0 = json.loads(await ev(EDGE % (x1, y1)))
                for _ in range(4):
                    await cmd('Input.dispatchMouseEvent', {'type': 'mouseWheel', 'x': x1, 'y': y1, 'deltaX': 0, 'deltaY': -100, 'modifiers': 2}, tab['sid'])
                    await asyncio.sleep(0.05)
                await asyncio.sleep(1.5)
                e1 = json.loads(await ev(EDGE % (x1, y1)))
                f = e1['zoom'] / e0['zoom']
                check(f > 1.3 and abs((e1['edge'] - y1) - (e0['edge'] - y1) * f) <= e1['z'] + 0.5,
                      'the wheel brings it closer about the pointer: the edge %.2f below it is %.2f, %.2f wanted'
                      % (e0['edge'] - y1, e1['edge'] - y1, (e0['edge'] - y1) * f))
            errors = await ev('JSON.stringify(window.__errors)')
            check(errors == '[]', 'the page raised nothing: %s' % errors)

            # --- the far field's profile at 200% ---------------------------------------------------------
            await open_tab(1500, 950, base + '?model=farfield.json&app')
            await ready(ran=False)
            await ev(CATCH)
            await click(bar_button('go'))
            await asyncio.sleep(1)
            await until("!document.querySelector('#app-run .app-run-body.is-running') && !/Running|press Run/i.test(document.querySelector('#app-run .app-run-status').textContent)", 300)
            await asyncio.sleep(1.5)  # its one page: no tabs
            spots = json.loads(await ev(PROFILE_AT))
            read = []
            for i, spot in enumerate(spots):
                if not spot:
                    continue
                await mouse('mouseMoved', spot['vx'], spot['vy'])
                await asyncio.sleep(0.6)
                hover = await ev('JSON.stringify((%s)[%d].hover)' % (LIVE % 'profile', i))
                read.append((spot['map'], hover == spot['want'], spot['want'], spot['naive'], hover))
            check(len(read) >= 2 and {m for m, *_ in read} == {True, False} and all(ok for _, ok, *_ in read),
                  'at 200%% the profile says the place under the pointer, on its map and its curve: %s' % read)
            errors = await ev('JSON.stringify(window.__errors)')
            check(errors == '[]', 'the page raised nothing: %s' % errors)

            # --- an app that opens at Fit: the designer's Size -----------------------------------------
            # Its user last chose 75%; the app is to open at Fit all the same, each time it is opened.
            await ev("localStorage.setItem('%s', '0.75')" % KEY)
            await open_tab(2560, 1440, base + '?model=biosphere.json')
            await until(EDITOR_READY, 60)
            # Loaded twice, as the designer's own tests are: the first leaves this model as the draft,
            # and the second, opening the same, is offered nothing over the page.
            await cmd('Page.reload', {'ignoreCache': True}, tab['sid'])
            await asyncio.sleep(0.5)
            await until(EDITOR_READY, 60)
            await asyncio.sleep(0.6)
            await click("document.querySelector('.tab[data-tab=app]')")
            await until('!!' + SIZE_CHOICE, 20)
            r = json.loads(await ev(SIZE_ROW))
            check(r == {'label': 'Size', 'value': 'chosen', 'options': [['chosen', 'as its user chose'], ['fit', 'Fit to the window']], 'after': 'Opens as'},
                  'the designer offers Size after Opens as, at the size its user chose to start with: %s' % r)
            await choose(SIZE_CHOICE, 'fit')
            r = json.loads(await ev(SIZE_ROW))
            await click("document.querySelector('.tab[data-tab=model]')")
            await asyncio.sleep(0.6)
            written = await ev("JSON.parse(document.querySelector('#json').value).app.size")
            check(r['value'] == 'fit' and written == 'fit', 'Fit chosen in the designer is the app’s, in the model: %s, written %s' % (r['value'], written))
            await click("document.querySelector('.tab[data-tab=app]')")
            await click(RUN_APP)
            await ready()
            s = await state()
            want = fit_of(s['room'][0], s['room'][1], s['rows'])
            check(s['fit'] == 'true' and s['kept'] == '0.75' and abs(size(s) - want) < 1e-9 and s['level'] == text_of(want) and fits(s, want) and not dots(s),
                  'Run app opens it at Fit, %s worked out, whatever its user chose: %s, kept %s' % (text_of(want), s['level'], s['kept']))
            # A size chosen while it runs is its user's: kept, and not undone by another page.
            await click(bar_button('larger'))
            step = next(k for k in SIZES if k > want)
            await click(PAGE_TAB % json.dumps('Through time'), pause=0.8)
            s = await state()
            check(s['fit'] == 'false' and size(s) == step and s['kept'] == json.dumps(step) and s['page'] == 'Through time',
                  'Larger from Fit, %s, is kept, and another page keeps it: %s on %s, kept %s' % (text_of(step), s['level'], s['page'], s['kept']))
            # Opened again: at Fit again.
            await click(bar_button('edit'))
            await until(LEFT, 20)
            await click(RUN_APP)
            await ready()
            s = await state()
            want = fit_of(s['room'][0], s['room'][1], s['rows'])
            check(s['fit'] == 'true' and abs(size(s) - want) < 1e-9 and fits(s, want) and s['kept'] == json.dumps(step),
                  'opened again it is at Fit again, %s: %s, its user’s %s kept' % (text_of(want), s['level'], s['kept']))
            # Set back to the size its user chose: it opens at theirs.
            await click(bar_button('edit'))
            await until(LEFT, 20)
            await choose(SIZE_CHOICE, 'chosen')
            await click(RUN_APP)
            await ready()
            s = await state()
            check(s['fit'] == 'false' and size(s) == step and s['level'] == text_of(step),
                  'as its user chose, it opens at the size they last chose, %s: %s' % (text_of(step), s['level']))
            # A link whose app says so opens at Fit, and its user's size stays theirs.
            link = await ev(FIT_LINK)
            await open_tab(1920, 1080, link)
            await ready()
            s = await state()
            want = fit_of(s['room'][0], s['room'][1], s['rows'])
            check(s['fit'] == 'true' and abs(size(s) - want) < 1e-9 and fits(s, want) and s['kept'] == json.dumps(step),
                  'a link whose app opens at Fit opens at %s: %s, kept %s' % (text_of(want), s['level'], s['kept']))
            errors = await ev('JSON.stringify(window.__errors)')
            check(errors == '[]', 'the page raised nothing: %s' % errors)
            await ev("localStorage.removeItem('%s')" % KEY)
        except AssertionError as e:
            failures.append(str(e))

        check(not logged, 'the browser logged: %s' % logged[:6])
        total = passed[0] + len(failures)
        for f in failures:
            print('FAIL', f)
        print('%d/%d checks passed' % (passed[0], total))
        return 1 if failures else 0


def main():
    def stopped(*_):
        raise SystemExit(143)
    signal.signal(signal.SIGTERM, stopped)
    httpd, http_port = start_server()
    profile = tempfile.mkdtemp(prefix='kvot-app-size-')
    proc = None
    try:
        proc, cdp_port = start_chrome(profile)
        return asyncio.run(run(http_port, cdp_port))
    finally:
        if proc:
            proc.terminate()
            try:
                proc.wait(10)
            except subprocess.TimeoutExpired:
                proc.kill()
        httpd.shutdown()
        httpd.server_close()
        shutil.rmtree(profile, ignore_errors=True)


if __name__ == '__main__':
    sys.exit(main())
