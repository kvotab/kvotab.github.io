"""Kompartment: arrows over a Scene part, for what the model's transfers carry between the shapes.

A Scene part set to draw arrows asks the page what the run carries from what
one shape shows to what another shows; the page reads it where the run is held
and the part draws each arrow as wide as what it carries at the time on show.
See kompartment/src/sim/sceneflows.js, src/ui/scenearrows.js, and the arrows
in src/ui/sceneview.js and scenepaint.js.

Checked with real presses, keys and a moving pointer, first on the bundled
biosphere example, whose Section page shows its scene with the net flux:
  - in the designer the part's Arrows offers none, the net flux and one each
    way, set to the net flux; the key's tick is called the keys to the colours
    and the arrows, and the key to the colours alone with none; the (i) opens
    its topic, which leads to the Guide;
  - on the running app, at the first output time, one arrow: from the
    repository to the geosphere, across the repository's top, and pointing at
    it says what it carries and by which transfer, the number a run of the
    test's own gives; it is marked while pointed at;
  - at the last time all four: up into the soil across its foot, into the well
    across its side, and out of the well; each says its number, the well's
    that it goes out of the model;
  - the picture saved as SVG has the four, thinnest first, each as wide as the
    test works out from its own run on the part's scale, and the key to them;
  - another nuclide, with the question held back on its way to the worker:
    the arrows on show stay up and the strip says the new ones are being
    worked out; and a moving picture asked for meanwhile waits for them, and
    its first picture has them where the screen has;
  - with another run going -- the app's spread, held on its way to the worker
    -- another nuclide's arrows come all the same: they are of the run on
    show, not of the one going;
  - seen from above, the two arrows of the shapes under the soil are not drawn,
    and the strip says so;
  - on the page with a Time slider the arrows are at the page's time, and
    follow the slider.
Then on a model written here, three boxes in a row, the first two touching,
fed from a source, with a transfer back between the two and one out of the
model at the far end; a part draws the net flux and one beside it each way:
  - the net arrow between the touching two points the way more goes and says
    what goes each way, and turns round when the flux does: in the picture
    saved as SVG its head is on the first box's side at the first time and on
    the second's at the last; the source enters the first box from outside,
    what leaves the last goes out of the model, and the box apart is reached
    by a longer arrow;
  - one each way: both directions, each its own number, by its own transfer;
  - on the same boxes with two nuclides, one of which goes no further than
    the second box, a part showing that one and switched to the other --
    whose reading the part beside it holds, so that it is there at once --
    draws the arrow it had not, placed anew;
  - and the page raised nothing.

Serve the repository and start headless Chrome (the recipe is in README.md),
by default on ports 8765 and 9222; SITE_HTTP_PORT and SITE_CDP_PORT choose
others. Exit status is 0 when every check passes.
"""
import asyncio, json, math, os, re, sys, urllib.request
import websockets

HERE = os.path.dirname(os.path.abspath(__file__))
HTTP = int(os.environ.get('SITE_HTTP_PORT', '8765'))
CDP = int(os.environ.get('SITE_CDP_PORT', '9222'))
PAGE = 'http://127.0.0.1:%d/kompartment/index.html?model=biosphere.json' % HTTP
MODEL = json.load(open(os.path.normpath(os.path.join(HERE, '..', '..', '..', 'kompartment', 'examples', 'biosphere.json'))))

ERRORS = """window.__errors = [];
addEventListener('error', e => window.__errors.push(String(e.message)));
addEventListener('unhandledrejection', e => window.__errors.push('rejected: ' + e.reason));"""

IN = "document.querySelector('#panel-app %s')"
PROP = "document.querySelector('#panel-app [data-prop=%s]')"

# The designer: what the settings beside the part chosen say.
EDITOR = """JSON.stringify((() => {
  const all = (s) => [...document.querySelectorAll('#panel-app ' + s)];
  return {
    head: document.querySelector('#panel-app .appd-props-head b')?.textContent ?? null,
    rows: all('.appd-props .appd-row').map((r) => r.firstElementChild?.textContent.trim() ?? ''),
    props: Object.fromEntries(all('[data-prop]').map((e) => [e.dataset.prop, e.type === 'checkbox' ? e.checked : e.value])),
    options: Object.fromEntries(all('select[data-prop]').map((e) => [e.dataset.prop, [...e.options].map((o) => [o.value, o.textContent])])),
    ticks: all('.appd-actions label').map((l) => l.textContent.trim()),
  };
})())"""

# A Scene part's strip and picture.
STRIP = """JSON.stringify((() => {
  const view = %s;
  if (!view) return null;
  const q = (s) => view.querySelector(s);
  const canvas = q('.scene-canvas');
  const r = canvas.getBoundingClientRect();
  const cs = getComputedStyle(view);
  // A colour of the page's as the canvas paints it.
  const paint = (css) => { const c = document.createElement('canvas'); c.width = c.height = 1; const x = c.getContext('2d');
    x.fillStyle = css; x.fillRect(0, 0, 1, 1); return [...x.getImageData(0, 0, 1, 1).data].slice(0, 3); };
  return {
    k: Number(q('.holdings-time').value), max: Number(q('.holdings-time').max),
    when: q('.holdings-when').hidden ? null : q('.holdings-when').textContent,
    nuclide: q('.holdings-family').hidden ? null : q('.holdings-family').value,
    readout: q('.scene-readout').textContent, caption: canvas.getAttribute('aria-label'),
    box: [r.x, r.y, r.width, r.height], ratio: canvas.width / r.width,
    ink: paint(cs.getPropertyValue('--text-primary').trim()), select: paint(cs.getPropertyValue('--select').trim()),
  };
})())"""

# The places of a picture painted in the arrows' ink, a cell of twelve pixels at a time, above its foot: where
# arrows may be, in the page's pixels. Names may be in that ink too; what the strip says there tells them apart.
INKED = """JSON.stringify((() => {
  const view = %s;
  const canvas = view.querySelector('.scene-canvas');
  const r = canvas.getBoundingClientRect();
  const ratio = canvas.width / r.width;
  const ink = %s;
  const foot = Math.round(%d * ratio);
  const W = canvas.width;
  const H = canvas.height - foot;
  const d = canvas.getContext('2d').getImageData(0, 0, W, H).data;
  const cells = new Map();
  for (let y = 1; y < H - 1; y++) {
    for (let x = 1; x < W - 1; x++) {
      const i = 4 * (y * W + x);
      if (Math.abs(d[i] - ink[0]) + Math.abs(d[i + 1] - ink[1]) + Math.abs(d[i + 2] - ink[2]) > 6) continue;
      // Inside a fill of it, not on the edge of a letter: the four beside it are of the ink too.
      if (![-4, 4, -4 * W, 4 * W].every((o) => Math.abs(d[i + o] - ink[0]) + Math.abs(d[i + o + 1] - ink[1]) + Math.abs(d[i + o + 2] - ink[2]) <= 6)) continue;
      const key = Math.floor(x / 12) + ',' + Math.floor(y / 12);
      if (!cells.has(key)) cells.set(key, [x / ratio, y / ratio]);
    }
  }
  return [...cells.values()];
})())"""

# A picture's colour at places given in the page's pixels from its corner.
COLOURS = """JSON.stringify((() => {
  const canvas = %s.querySelector('.scene-canvas');
  const r = canvas.getBoundingClientRect();
  const ratio = canvas.width / r.width;
  const ctx = canvas.getContext('2d');
  return %s.map(([x, y]) => [...ctx.getImageData(Math.round(x * ratio), Math.round(y * ratio), 1, 1).data].slice(0, 3));
})())"""

MENU_PICK = "[...document.querySelectorAll('.menu-layer .menu-panel:last-child .menu-item')].find((b) => b.textContent.trim() === %s)"

# A run of the test's own of a model, by the modules the worker runs it with: what each of a list of series is
# at each output time, by its label.
OWN_RUN = """(async () => {
  const { Project } = await import('/kompartment/src/domain/project.js');
  const { run } = await import('/kompartment/src/sim/runner.js');
  const model = %s;
  const r = run(new Project(model));
  const outs = r.outputs();
  const want = %s;
  const series = {};
  for (const label of want) {
    const o = outs.find((x) => x.label === label);
    series[label] = o ? [...r.series(o)] : null;
  }
  return JSON.stringify({ t: [...r.t], series });
})()"""

# Numbers as the page writes them, by its own writer.
AMOUNTS = """(async () => { const { amountText } = await import('/kompartment/src/ui/holdings.js'); return JSON.stringify(%s.map((v) => amountText(v))); })()"""

# A GIF the page saved: its first picture's colours at places of the picture on screen, under the line that says what it is of.
MOVING_FIRST = """(async () => {
  const blob = window.__blob;
  const decoder = new ImageDecoder({ data: await blob.arrayBuffer(), type: 'image/gif' });
  await decoder.tracks.ready;
  await decoder.completed;
  const { image } = await decoder.decode({ frameIndex: 0 });
  const canvas = new OffscreenCanvas(image.displayWidth, image.displayHeight);
  const ctx = canvas.getContext('2d');
  ctx.drawImage(image, 0, 0);
  image.close();
  const scale = %f;
  const head = 20 * scale;
  return JSON.stringify({ name: window.__name, size: [canvas.width, canvas.height],
    at: %s.map(([x, y]) => [...ctx.getImageData(Math.round(x * scale), Math.round(head + y * scale), 1, 1).data].slice(0, 3)) });
})()"""

# Three boxes in a row in plan, the first two touching and the third apart. B starts full: at first more goes back
# from B to A than from A to B, and later, with the source filling A, the other way.
EXCHANGE = {
    'name': 'Exchange',
    'simulation': {'start_time': 0, 'end_time': 20, 'output_points': 41, 'spacing': 'linear', 'solver': 'ndf',
                   'rtol': 1e-10, 'abstol': 1e-14, 'time_unit': 'year'},
    'parameters': [],
    'compartments': [
        {'name': 'A', 'initial': '0', 'unit': 'mol', 'index_lists': []},
        {'name': 'B', 'initial': '100', 'unit': 'mol', 'index_lists': []},
        {'name': 'C', 'initial': '0', 'unit': 'mol', 'index_lists': []},
    ],
    'inflows': [{'name': 'Feed', 'to': 'A', 'rate': '2', 'index_lists': []}],
    'transfers': [
        {'name': 'There', 'from': 'A', 'to': 'B', 'rate': '0.5', 'index_lists': []},
        {'name': 'Back', 'from': 'B', 'to': 'A', 'rate': '0.1', 'index_lists': []},
        {'name': 'On', 'from': 'B', 'to': 'C', 'rate': '0.2', 'index_lists': []},
        {'name': 'Away', 'from': 'C', 'to': None, 'rate': '0.3', 'index_lists': []},
    ],
    'scenes': [{'name': 'Row', 'shapes': [
        {'id': 'sa', 'name': 'A', 'form': 'box', 'at': [5, 5, 0], 'size': [10, 10, 1], 'series': [{'block': 'A'}]},
        {'id': 'sb', 'name': 'B', 'form': 'box', 'at': [15, 5, 0], 'size': [10, 10, 1], 'series': [{'block': 'B'}]},
        {'id': 'sc', 'name': 'C', 'form': 'box', 'at': [35, 5, 0], 'size': [10, 10, 1], 'series': [{'block': 'C'}]},
    ]}],
    'app': {'pages': [{'name': 'Main', 'components': [
        {'id': 'c31', 'type': 'scene', 'x': 0, 'y': 0, 'w': 6, 'h': 10, 'title': 'Net', 'scene': 'Row', 'view': 'plan',
         'per': 'amount', 'scale': 'log6', 'labels': True, 'key': True, 'arrows': 'net'},
        {'id': 'c32', 'type': 'scene', 'x': 6, 'y': 0, 'w': 6, 'h': 10, 'title': 'Each', 'scene': 'Row', 'view': 'plan',
         'per': 'amount', 'scale': 'log6', 'labels': True, 'key': True, 'arrows': 'each'},
    ]}]},
}


# The same boxes with two nuclides: N1 goes on from B to C, N2 no further than B. One part shows each.
PAIRS = {
    'name': 'Pairs',
    'nuclides': ['N1', 'N2'],
    'half_lives': {'N1': 'stable', 'N2': 'stable'},
    'simulation': {'start_time': 0, 'end_time': 20, 'output_points': 41, 'spacing': 'linear', 'solver': 'ndf',
                   'rtol': 1e-10, 'abstol': 1e-14, 'time_unit': 'year'},
    'parameters': [{'name': 'onward', 'values_by_nuclide': {'N1': 0.2, 'N2': 0}, 'default': 0, 'unit': '1/year'}],
    'compartments': [
        {'name': 'A', 'initial': {'N1': '100', 'N2': '100'}, 'unit': 'mol'},
        {'name': 'B', 'initial': '0', 'unit': 'mol'},
        {'name': 'C', 'initial': '0', 'unit': 'mol'},
    ],
    'transfers': [
        {'name': 'There', 'from': 'A', 'to': 'B', 'rate': '0.5'},
        {'name': 'On', 'from': 'B', 'to': 'C', 'rate': 'onward'},
    ],
    'scenes': EXCHANGE['scenes'],
    'app': {'pages': [{'name': 'Main', 'components': [
        {'id': 'c41', 'type': 'scene', 'x': 0, 'y': 0, 'w': 6, 'h': 10, 'title': 'First', 'scene': 'Row', 'view': 'plan',
         'per': 'amount', 'scale': 'log6', 'labels': True, 'key': True, 'arrows': 'net', 'nuclide': 'N1'},
        {'id': 'c42', 'type': 'scene', 'x': 6, 'y': 0, 'w': 6, 'h': 10, 'title': 'Second', 'scene': 'Row', 'view': 'plan',
         'per': 'amount', 'scale': 'log6', 'labels': True, 'key': True, 'arrows': 'net', 'nuclide': 'N2'},
    ]}]},
}


def number(text):
    """A number as the page writes one."""
    return float(str(text).replace('−', '-').replace(',', ''))


def near(a, b, tol=2e-3):
    return abs(a - b) <= tol * max(abs(a), abs(b), 1e-300)


def apart(a, b):
    """How far two colours are from each other: the sum of how much red, green and blue differ."""
    return sum(abs(x - y) for x, y in zip(a[:3], b[:3]))


def nearest(times, t):
    return min(range(len(times)), key=lambda k: abs(times[k] - t))


SAID = re.compile(r'^(.+?) → (.+?): ([^ ]+) ([^ ,]+)(?: net \(([^ ]+) this way, ([^ ]+) back\))?(?:, by (.+))?$')


def parse(said):
    """What the strip says of an arrow: from, to, the number, its unit, each way of a net one, and by what."""
    m = SAID.match(said)
    if not m:
        return None
    f, t, v, unit, there, back, by = m.groups()
    return {'from': f, 'to': t, 'value': number(v), 'unit': unit,
            'there': number(there) if there else None, 'back': number(back) if back else None, 'by': by}


def width_of(top, value, decades=6):
    """The width an arrow is drawn at, as the page works it out: from 1.5 to 10 pixels over the scale's decades."""
    v = abs(value)
    if v == 0:
        return None
    floor = top / 10 ** decades
    p = 0 if v <= floor else min(1, math.log10(v / floor) / decades)
    return round((1.5 + 8.5 * p) * 100) / 100


def points_of(attrs):
    """The points of a path, from its attributes as written."""
    return [[float(a), float(b)] for a, b in re.findall(r'(-?[\d.]+) (-?[\d.]+)', re.search(r'\bd="([^"]*)"', attrs).group(1))]


def rings_of(svg, ink):
    """The arrows of a picture saved as SVG, each the points of its outline, from the tail's one side round the head
    to its other. An arrow is its outline twice: a line of the page's colour three wide round it, and then the outline
    filled with the ink."""
    ink_hex = '#%02x%02x%02x' % tuple(ink)
    drawn = re.findall(r'<path ([^>]*)/>', svg)
    out = []
    for ring, filled in zip(drawn, drawn[1:]):
        if ('stroke-width="3"' in ring and 'fill="none"' in ring and re.search(r'fill="%s"' % ink_hex, filled, re.I)
                and points_of(ring) == points_of(filled)):
            out.append(points_of(filled))
    return out


def shape_boxes(svg):
    """The box of each shape of a picture saved as SVG, from the left: a shape is filled even-odd, so that a ring's
    bore is left out of it."""
    boxes = []
    for attrs in re.findall(r'<path ([^>]*)/>', svg):
        if 'fill-rule="evenodd"' in attrs:
            pts = points_of(attrs)
            boxes.append([min(x for x, _ in pts), min(y for _, y in pts), max(x for x, _ in pts), max(y for _, y in pts)])
    return sorted(boxes)


def way_across(rings, x):
    """Which way the arrow drawn across an upright line points: how far its tip is from the middle of its tail, along
    the picture; None where no arrow lies across it."""
    for r in rings:
        tail = [(r[0][0] + r[-1][0]) / 2, (r[0][1] + r[-1][1]) / 2]
        tip = r[len(r) // 2]
        if abs((tail[0] + tip[0]) / 2 - x) <= 3 and abs(tip[1] - tail[1]) < 1:
            return tip[0] - tail[0]
    return None


async def main():
    version = json.load(urllib.request.urlopen('http://127.0.0.1:%d/json/version' % CDP))
    async with websockets.connect(version['webSocketDebuggerUrl'], max_size=200 * 1024 * 1024) as bws:
        counter = [0]

        async def cmd(method, params=None, session=None):
            counter[0] += 1
            mid = counter[0]
            message = {'id': mid, 'method': method, 'params': params or {}}
            if session:
                message['sessionId'] = session
            await bws.send(json.dumps(message))
            while True:
                reply = json.loads(await bws.recv())
                if reply.get('id') == mid:
                    return reply

        async def ev(expression):
            reply = await cmd('Runtime.evaluate',
                              {'expression': expression, 'awaitPromise': True,
                               'returnByValue': True, 'timeout': 120000}, session)
            result = reply.get('result', {})
            if 'exceptionDetails' in result:
                raise AssertionError('page threw: ' + json.dumps(result['exceptionDetails'])[:400])
            return result.get('result', {}).get('value')

        async def mouse(kind, x, y, buttons=0):
            await cmd('Input.dispatchMouseEvent', {'type': kind, 'x': x, 'y': y,
                      'button': 'left' if kind != 'mouseMoved' or buttons else 'none',
                      'buttons': buttons, 'clickCount': 1}, session)

        async def press(x, y, pause=0.3):
            await mouse('mouseMoved', x, y)
            await mouse('mousePressed', x, y, 1)
            await mouse('mouseReleased', x, y, 0)
            await asyncio.sleep(pause)

        async def click(expression, pause=0.3):
            b = await ev("""(() => { const e = %s; if (!e) return null; e.scrollIntoView({ block: 'nearest' });
              const b = e.getBoundingClientRect(); return [b.x, b.y, b.width, b.height]; })()""" % expression)
            if not b:
                raise AssertionError('nothing to click: ' + expression[:90])
            await press(b[0] + b[2] / 2, b[1] + b[3] / 2, pause=pause)

        KEYS = {'ArrowRight': 39, 'ArrowLeft': 37, 'Home': 36, 'End': 35}

        async def key(name, pause=0.2):
            base = {'key': name, 'code': name, 'windowsVirtualKeyCode': KEYS[name], 'nativeVirtualKeyCode': KEYS[name]}
            await cmd('Input.dispatchKeyEvent', dict(base, type='rawKeyDown'), session)
            await cmd('Input.dispatchKeyEvent', dict(base, type='keyUp'), session)
            await asyncio.sleep(pause)

        async def until(expression, seconds=20):
            for _ in range(int(seconds / 0.1)):
                if await ev(expression):
                    return True
                await asyncio.sleep(0.1)
            return False

        async def load():
            await cmd('Page.navigate', {'url': PAGE}, session)
            for _ in range(100):
                await asyncio.sleep(0.15)
                try:
                    if await ev("document.querySelectorAll('.graph-nodes .gnode').length > 3"):
                        break
                except AssertionError:
                    pass
            await asyncio.sleep(0.6)

        async def choose(expression, value):
            # A list's own menu is the browser's and out of a page's reach: the choice is made as the menu makes it.
            await ev("""(() => { const s = %s; s.value = %s;
              s.dispatchEvent(new Event('change', { bubbles: true })); })()""" % (expression, json.dumps(value)))
            await asyncio.sleep(0.4)

        async def frame():
            await ev('new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)))')

        async def strip(view):
            await frame()
            return json.loads(await ev(STRIP % view))

        async def settled(view, seconds=30):
            """Waits for the part's arrows: the run on it and what moves worked out."""
            ok = await until("!!%s && !%s.querySelector('.holdings-time').disabled" % (view, view), seconds)
            ok = ok and await until("!%s.querySelector('.scene-readout').textContent.startsWith('Working out')" % view, seconds)
            await frame()
            return ok

        async def arrows(view):
            """Every arrow on a picture: what the strip says pointing at it, and where it was found, in the canvas's own pixels."""
            s = await strip(view)
            x0, y0 = s['box'][0], s['box'][1]
            spots = json.loads(await ev(INKED % (view, json.dumps(s['ink']), 50)))
            found = {}
            for x, y in spots:
                await mouse('mouseMoved', x0 + x, y0 + y)
                said = await ev(view + ".querySelector('.scene-readout').textContent")
                if ' → ' in said:
                    name = said.split(':')[0]
                    found.setdefault(name, {'said': said, 'at': []})['at'].append([x, y])
            await mouse('mouseMoved', x0 + s['box'][2] / 2, y0 + s['box'][3] + 120)
            await asyncio.sleep(0.2)
            return found

        async def shapes(view, names):
            """Where each shape is on a picture, by what the strip says under the pointer over a grid: the box of its points."""
            s = await strip(view)
            x0, y0, w, h = s['box']
            boxes = {}
            for i in range(1, 50):
                for j in range(1, 26):
                    x, y = w * i / 50, h * j / 26
                    await mouse('mouseMoved', x0 + x, y0 + y)
                    said = await ev(view + ".querySelector('.scene-readout').textContent")
                    name = said.split(':')[0]
                    if name in names and ' → ' not in said:
                        b = boxes.setdefault(name, [x, y, x, y])
                        boxes[name] = [min(b[0], x), min(b[1], y), max(b[2], x), max(b[3], y)]
            await mouse('mouseMoved', x0 + w / 2, y0 + h + 120)
            return boxes

        def middle(points):
            return [sum(p[0] for p in points) / len(points), sum(p[1] for p in points) / len(points)]

        async def saved_svg(view):
            """A part's picture saved as SVG, taken as the page hands it over."""
            await ev("""(() => { window.__made = URL.createObjectURL; window.__press = HTMLAnchorElement.prototype.click; window.__blob = null;
              URL.createObjectURL = (b) => { window.__blob = b; return window.__made.call(URL, b); };
              HTMLAnchorElement.prototype.click = function () {}; })()""")
            try:
                await click("%s.querySelector('.scene-save')" % view)
                await click(MENU_PICK % json.dumps('SVG'))
                await until('!!window.__blob', 10)
                return await ev("(async () => window.__blob ? await window.__blob.text() : '')()")
            finally:
                await ev("URL.createObjectURL = window.__made; HTMLAnchorElement.prototype.click = window.__press;")

        async def run_app(page=None):
            """Presses the designer's Run app and waits for the app, and for its page `page` if one is named: what lay
            over the button if the press did not open it."""
            at = await ev("""(() => { const b = [...document.querySelectorAll('#panel-app button')].find((b) => b.textContent.includes('Run app'));
              if (!b) return null; b.scrollIntoView({ block: 'nearest' }); const r = b.getBoundingClientRect();
              const x = r.x + r.width / 2, y = r.y + r.height / 2, o = document.elementFromPoint(x, y);
              return [x, y, !!o && (o === b || b.contains(o)), o ? o.tagName + '.' + o.className : null, b.disabled]; })()""")
            if not at:
                raise AssertionError('the designer has no Run app')
            await press(at[0], at[1])
            if not await until("!!document.querySelector('#app.is-app-run')", 10):
                raise AssertionError('Run app did not open the app: pressed at %s, on %s (the button %s, disabled %s)'
                                     % ([round(v) for v in at[:2]], at[3], 'uncovered' if at[2] else 'covered', at[4]))
            if page:
                there = "[...document.querySelectorAll('#app-run .app-run-page')].find((b) => b.textContent.trim() === %s)" % json.dumps(page)
                if not await until('!!' + there, 10):
                    raise AssertionError('the app has no page %r: %s' % (page, await ev("[...document.querySelectorAll('#app-run .app-run-page')].map((b) => b.textContent.trim()).join(', ')")))
                await click(there)

        failures = []
        passed = [0]

        def check(condition, message):
            if condition:
                passed[0] += 1
            else:
                failures.append(message)

        target = (await cmd('Target.createTarget', {'url': 'about:blank'}))['result']['targetId']
        session = (await cmd('Target.attachToTarget', {'targetId': target, 'flatten': True}))['result']['sessionId']
        await cmd('Page.enable', {}, session)
        await cmd('Network.enable', {}, session)
        await cmd('Network.setCacheDisabled', {'cacheDisabled': True}, session)
        await cmd('Page.addScriptToEvaluateOnNewDocument', {'source': ERRORS}, session)
        await cmd('Emulation.setDeviceMetricsOverride', {'width': 1500, 'height': 1000, 'deviceScaleFactor': 1, 'mobile': False}, session)

        # Loaded twice, to start with nothing of an earlier visit offered over the page: a page writes what it has
        # open as its draft whenever it is left, every test of this origin shares that, and the second load,
        # opening the model the first left, is offered nothing.
        await load()
        await load()
        await click("document.querySelector('.tab[data-tab=app]')")

        async def steps():
            pages = "[...document.querySelectorAll('#panel-app .appd-pages:not(.appd-scenes) .appd-page')]"
            section = next(p for p in MODEL['app']['pages'] if p['name'] == 'Section')
            part = next(c for c in section['components'] if c['type'] == 'scene')
            through = next(p for p in MODEL['app']['pages'] if p['name'] == 'Through time')
            late = next(c for c in through['components'] if c['type'] == 'scene')
            slider = next(c for c in through['components'] if c['type'] == 'time')

            # --- the designer ------------------------------------------------------------------------
            await click(pages + ".find((b) => b.textContent.trim() === 'Section')")
            await click(IN % ('.appd-item[data-id=%s]' % part['id']))
            e = json.loads(await ev(EDITOR))
            rows = e['rows']
            check(e['head'] == 'Scene' and 'Arrows' in rows and rows.index('Arrows') == rows.index('Colour scale') + 1 == rows.index('Scale') + 2
                  and e['props'].get('arrows') == 'net'
                  and e['options'].get('arrows') == [['none', 'none'], ['net', 'the net flux between shapes'], ['each', 'one each way']]
                  and 'Keys to the colours and the arrows' in e['ticks'],
                  'the Scene part is set by %s, arrows %r of %s, its ticks %s' % (rows, e['props'].get('arrows'), e['options'].get('arrows'), e['ticks']))
            await choose(PROP % 'arrows', 'none')
            e = json.loads(await ev(EDITOR))
            check(e['props'].get('arrows') == 'none' and 'A key to the colours' in e['ticks'] and 'Keys to the colours and the arrows' not in e['ticks'],
                  'with no arrows the ticks are %s' % e['ticks'])
            await choose(PROP % 'arrows', 'net')
            await click("%s.closest('.appd-row').querySelector('.info-btn')" % (PROP % 'arrows'))
            # The panel slides in: pressed while it moves, its close button is not where it was measured.
            await until("!!document.querySelector('#info-panel') && !document.querySelector('#info-panel').getAnimations({ subtree: true }).length", 5)
            topic = json.loads(await ev("""JSON.stringify((() => { const p = document.querySelector('#info-panel');
              return [p?.querySelector('.info-panel-title')?.textContent ?? null,
                [...(p?.querySelectorAll('.info-panel-more') ?? [])].map((a) => a.textContent.trim()),
                (p?.querySelector('.info-panel-body')?.textContent ?? '').length]; })())"""))
            await click("document.querySelector('#info-panel .info-panel-close')")
            gone = await until("!document.querySelector('#info-panel')", 5)
            check(topic[0] == 'Arrows between the shapes' and any('Arrows between the shapes' in m for m in topic[1]) and topic[2] > 400 and gone,
                  'the (i) of Arrows opens %s, and is closed by its button: %s' % (topic, gone))

            # --- the running app: the section ----------------------------------------------------------
            VIEW = "document.querySelector('#app-run .scene-view')"
            await run_app('Section')
            check(await settled(VIEW), 'the run and its arrows did not arrive on the scene: the strip says %r' % (await strip(VIEW))['readout'])
            s = await strip(VIEW)
            own = json.loads(await ev(OWN_RUN % ("await (await fetch('/kompartment/examples/biosphere.json', { cache: 'no-store' })).json()",
                                                   json.dumps(['%s [%s]' % (b, n) for b in ('Release', 'Migration', 'Leaching', 'Flushing', 'Repository', 'Geosphere', 'Soil', 'Well')
                                                               for n in ('Tc-99', 'I-129')]))))
            T = own['t']
            ser = own['series']

            def flux(line, donor, nuclide, k):
                return ser['%s [%s]' % (line, nuclide)][k] * ser['%s [%s]' % (donor, nuclide)][k]

            # It opens at the end of the run, as a page's Time slider does; Home takes it to the first time.
            check(s['k'] == s['max'] and s['nuclide'] == part['nuclide'] and len(T) == s['max'] + 1,
                  'the section opens at %s of %s on %s' % (s['k'], s['max'], s['nuclide']))
            await ev("%s.querySelector('.holdings-time').focus()" % VIEW)
            await key('Home')
            s = await strip(VIEW)
            check(s['k'] == 0 and s['readout'] == '', 'Home: at %s, the strip saying %r' % (s['k'], s['readout']))
            where = await shapes(VIEW, ['Repository', 'Geosphere', 'Soil', 'Well'])
            check(sorted(where) == ['Geosphere', 'Repository', 'Soil', 'Well'], 'the shapes found are %s' % sorted(where))
            first = await arrows(VIEW)
            one = first.get('Repository → Geosphere')
            said = parse(one['said']) if one else None
            check(list(first) == ['Repository → Geosphere'] and said and said['by'] == 'Release' and said['unit'] == 'Bq/year'
                  and near(said['value'], flux('Release', 'Repository', 'Tc-99', 0)),
                  'at the first time the arrows are %s; the release is %g Bq/year' % ({n: a['said'] for n, a in first.items()}, flux('Release', 'Repository', 'Tc-99', 0)))
            if one and 'Repository' in where:
                rx0, ry0, rx1, ry1 = where['Repository']
                mx, my = middle(one['at'])
                check(rx0 - 5 <= mx <= rx1 + 5 and abs(my - ry0) <= 28,
                      'the release is drawn about %s; the repository is seen over %s' % ([round(mx), round(my)], [round(v) for v in where['Repository']]))
                # Pointed at, it is marked.
                px, py = one['at'][len(one['at']) // 2]
                await mouse('mouseMoved', s['box'][0] + px, s['box'][1] + py)
                await frame()
                marked = json.loads(await ev(COLOURS % (VIEW, json.dumps([[px, py]]))))[0]
                await mouse('mouseMoved', s['box'][0] + s['box'][2] / 2, s['box'][1] + s['box'][3] + 120)
                await frame()
                plain = json.loads(await ev(COLOURS % (VIEW, json.dumps([[px, py]]))))[0]
                check(apart(marked, s['select']) <= 6 and apart(plain, s['ink']) <= 6,
                      'pointed at, the arrow is %s (a choice is %s); left, %s (the ink is %s)' % (marked, s['select'], plain, s['ink']))

            # The last time: all four.
            await ev("%s.querySelector('.holdings-time').focus()" % VIEW)
            await key('End')
            s = await strip(VIEW)
            last = len(T) - 1
            end = await arrows(VIEW)
            want = {
                'Repository → Geosphere': ('Release', flux('Release', 'Repository', 'Tc-99', last)),
                'Geosphere → Soil': ('Migration', flux('Migration', 'Geosphere', 'Tc-99', last)),
                'Soil → Well': ('Leaching', flux('Leaching', 'Soil', 'Tc-99', last)),
                'Well → outside the model': ('Flushing', flux('Flushing', 'Well', 'Tc-99', last)),
            }
            got = {n: parse(a['said']) for n, a in end.items()}
            check(s['k'] == last and sorted(got) == sorted(want) and all(got[n] and got[n]['by'] == want[n][0] and near(got[n]['value'], want[n][1]) for n in want),
                  'at the last time the arrows say %s; the run says %s' % ({n: a['said'] for n, a in end.items()}, {n: '%g' % v for n, (_, v) in want.items()}))
            if sorted(got) == sorted(want) and len(where) == 4:
                soil, well = where['Soil'], where['Well']
                up = middle(end['Geosphere → Soil']['at'])
                side = middle(end['Soil → Well']['at'])
                out = end['Well → outside the model']['at']
                check(abs(up[1] - soil[3]) <= 16 and abs(side[0] - well[0]) <= 26 and abs(side[1] - (soil[1] + soil[3]) / 2) <= 16
                      and all(well[0] - 8 <= x <= well[2] + 8 for x, _ in out) and min(y for _, y in out) < well[1] + 10,
                      'the arrows are about %s into the soil, %s into the well and %s out of it; the soil is over %s and the well %s'
                      % ([round(v) for v in up], [round(v) for v in side], [[round(v) for v in p] for p in out[:3]], soil, well))

            # Save, the picture: an SVG with the four, thinnest first, each as wide as its flux on the part's scale.
            await ev("""(() => { window.__made = URL.createObjectURL; window.__press = HTMLAnchorElement.prototype.click; window.__blob = null; window.__name = null;
              URL.createObjectURL = (b) => { window.__blob = b; return window.__made.call(URL, b); };
              HTMLAnchorElement.prototype.click = function () { window.__name = this.download; }; })()""")
            await click("%s.querySelector('.scene-save')" % VIEW)
            await click(MENU_PICK % json.dumps('SVG'))
            await until('!!window.__blob', 10)
            svg = await ev("(async () => window.__blob ? await window.__blob.text() : '')()")
            rings = rings_of(svg, s['ink'])
            widths = [round(math.dist(r[0], r[-1]), 2) for r in rings]
            top = max(abs(flux(line, donor, 'Tc-99', k)) for line, donor in (('Release', 'Repository'), ('Migration', 'Geosphere'), ('Leaching', 'Soil'), ('Flushing', 'Well'))
                      for k in range(len(T)))
            expect = sorted(width_of(top, v) for _, v in want.values())
            texts = re.findall(r'<text[^>]*>([^<]*)</text>', svg)
            low, high = json.loads(await ev(AMOUNTS % json.dumps([top / 1e6, top])))
            check(len(rings) == 4 and all(abs(a - b) <= 0.02 for a, b in zip(widths, expect)) and widths == sorted(widths),
                  'the picture saved has %d arrows %s wide; the run makes them %s' % (len(rings), widths, expect))
            check('Flux · Bq/year' in texts and '≤ %s' % low in texts and high in texts,
                  'the key to the arrows says %s; the most carried is %g' % ([t for t in texts if 'Flux' in t or t.startswith('≤')], top))

            # Another nuclide, the question held back on its way to the worker: the arrows on show stay up meanwhile.
            await ev("""(() => { window.__post = Worker.prototype.postMessage; window.__held = [];
              Worker.prototype.postMessage = function (m, ...rest) {
                if (m && m.type === 'scene-flows') { window.__held.push([this, m, rest]); return undefined; }
                return window.__post.call(this, m, ...rest); };
              window.__send = () => { const held = window.__held; window.__held = []; for (const [w, m, rest] of held) window.__post.call(w, m, ...rest); return held.length; }; })()""")
            spots = [p for a in end.values() for p in a['at']]
            await choose("%s.querySelector('.holdings-family')" % VIEW, 'I-129')
            meanwhile = await strip(VIEW)
            kept = json.loads(await ev(COLOURS % (VIEW, json.dumps(spots))))
            asked = await ev('window.__held.length')
            check(asked == 1 and meanwhile['nuclide'] == 'I-129' and meanwhile['readout'] == 'Working out what moves between the shapes…'
                  and sum(apart(c, s['ink']) <= 6 for c in kept) >= len(spots) * 0.8,
                  'while I-129’s arrows are on their way (%d asked) the strip says %r, and of %d places of the arrows %d still have them'
                  % (asked, meanwhile['readout'], len(spots), sum(apart(c, s['ink']) <= 6 for c in kept)))
            # A moving picture asked for meanwhile waits for them.
            await ev("""(() => { window.__blob = null; window.__name = null; window.__said = [];
              const r = %s.querySelector('.scene-readout');
              window.__watch = new MutationObserver(() => { window.__said.push(r.textContent); });
              window.__watch.observe(r, { childList: true, characterData: true, subtree: true }); })()""" % VIEW)
            await ev("%s.querySelector('.holdings-time').focus()" % VIEW)
            await key('Home')
            await click("%s.querySelector('.scene-save')" % VIEW)
            await click(MENU_PICK % json.dumps('Animation (GIF)'))
            await asyncio.sleep(1.5)
            waiting = await ev('!window.__blob')
            sent = await ev('window.__send()')
            await ev('Worker.prototype.postMessage = window.__post;')
            check(await until('!!window.__blob', 120), 'no moving picture was saved: the strip says %r' % (await strip(VIEW))['readout'])
            said_while = await ev('window.__said')
            check(waiting and sent == 1 and 'Working out what moves between the shapes…' in said_while,
                  'the moving picture waited %s for the %d answer held, the strip saying %s' % (waiting, sent, said_while[:4]))
            await ev('window.__watch.disconnect()')
            await settled(VIEW)
            s = await strip(VIEW)
            early = await arrows(VIEW)
            got = {n: parse(a['said']) for n, a in early.items()}
            check(s['k'] == 0 and list(got) == ['Repository → Geosphere'] and near(got['Repository → Geosphere']['value'], flux('Release', 'Repository', 'I-129', 0)),
                  'I-129 at the first time: %s; the release is %g' % ({n: a['said'] for n, a in early.items()}, flux('Release', 'Repository', 'I-129', 0)))
            if early:
                pts = early['Repository → Geosphere']['at']
                scale = 2 if 4 * s['box'][2] * (s['box'][3] + 20) <= 8e6 else 1
                moving = json.loads(await ev(MOVING_FIRST % (scale, json.dumps(pts))))
                inked = sum(apart(c, s['ink']) <= 24 for c in moving['at'])
                check(inked >= len(pts) * 0.8, 'the moving picture’s first picture has the ink at %d of the arrow’s %d places: %s' % (inked, len(pts), moving['at'][:4]))
            await ev("URL.createObjectURL = window.__made; HTMLAnchorElement.prototype.click = window.__press;")

            # Another run going -- the app's spread, held on its way to the worker -- and another nuclide asked for
            # meanwhile: its arrows come all the same, an answer about the run on show and not about the one going.
            RUN_PAGE = "[...document.querySelectorAll('#app-run .app-run-page')].find((b) => b.textContent.trim() === %s)"
            await ev("""(() => { window.__post = Worker.prototype.postMessage; window.__held = []; window.__asked = 0;
              Worker.prototype.postMessage = function (m, ...rest) {
                if (m && m.type === 'probabilistic') { window.__held.push([this, m, rest]); return undefined; }
                if (m && m.type === 'scene-flows') window.__asked++;
                return window.__post.call(this, m, ...rest); };
              window.__send = () => { const held = window.__held; window.__held = []; for (const [w, m, rest] of held) window.__post.call(w, m, ...rest); return held.length; }; })()""")
            await click(RUN_PAGE % json.dumps('Dose'))
            await asyncio.sleep(0.4)
            await click("[...document.querySelectorAll('#app-run button')].find((b) => b.textContent.trim() === 'Run the spread')")
            going = await until("!!document.querySelector('#app-run .app-run-body.is-running') && window.__held.length === 1", 5)
            await click(RUN_PAGE % json.dumps('Section'))
            await asyncio.sleep(0.4)
            other = await ev("[...%s.querySelector('.holdings-family').options].map((o) => o.value).find((v) => v !== 'I-129' && v !== '*')" % VIEW)
            await ev('window.__asked = 0')
            await choose("%s.querySelector('.holdings-family')" % VIEW, other)
            came = await until("!%s.querySelector('.scene-readout').textContent.startsWith('Working out')" % VIEW, 20)
            s = await strip(VIEW)
            still = await ev("!!document.querySelector('#app-run .app-run-body.is-running') && window.__held.length === 1")
            asked = await ev('window.__asked')
            check(going and still and asked >= 1 and came and s['nuclide'] == other
                  and not any(w in s['readout'] for w in ('Working out', 'no longer', 'could not')),
                  'with the spread going (%s, and still %s) %s’s arrows were asked (%d) and came: %s; the strip says %r'
                  % (going, still, other, asked, came, s['readout']))
            # I-129 again, and the spread let go to run and end.
            await choose("%s.querySelector('.holdings-family')" % VIEW, 'I-129')
            back = await until("!%s.querySelector('.scene-readout').textContent.startsWith('Working out')" % VIEW, 20)
            sent = await ev('window.__send()')
            await ev('Worker.prototype.postMessage = window.__post;')
            ended = await until("!document.querySelector('#app-run .app-run-body.is-running')", 240)
            check(back and sent == 1 and ended and await settled(VIEW) and (await strip(VIEW))['nuclide'] == 'I-129',
                  'back on I-129 (%s), the spread let go (%d) and ended (%s)' % (back, sent, ended))

            # --- seen from above: the shapes under the soil, and their arrows, are not seen ----------------
            await click("document.querySelector('#app-run .app-run-edit')")
            await until("!document.querySelector('#app.is-app-run')", 5)
            await click(pages + ".find((b) => b.textContent.trim() === 'Section')")
            await click(IN % ('.appd-item[data-id=%s]' % part['id']))
            await choose(PROP % 'view', 'plan')
            await run_app('Section')
            await settled(VIEW)
            await ev("%s.querySelector('.holdings-time').focus()" % VIEW)
            await key('End')
            s = await strip(VIEW)
            above = await arrows(VIEW)
            check(s['readout'] == '2 arrows are not drawn: a shape at one end is hidden from this view.'
                  and sorted(above) == ['Soil → Well', 'Well → outside the model'],
                  'from above the strip says %r and the arrows are %s' % (s['readout'], sorted(above)))

            # --- the page with a Time slider -------------------------------------------------------------
            VIEW2 = "document.querySelector('#app-run .scene-view')"
            await click("[...document.querySelectorAll('#app-run .app-run-page')].find((b) => b.textContent.trim() === 'Through time')")
            await settled(VIEW2)
            s = await strip(VIEW2)
            k = nearest(T, slider['at'])
            page_arrows = {n: parse(a['said']) for n, a in (await arrows(VIEW2)).items()}
            nucl = late['nuclide']
            check(s['nuclide'] == nucl and 'Repository → Geosphere' in page_arrows
                  and near(page_arrows['Repository → Geosphere']['value'], flux('Release', 'Repository', nucl, k))
                  and near(page_arrows.get('Geosphere → Soil', {}).get('value', -1), flux('Migration', 'Geosphere', nucl, k)),
                  'at the page’s time, %g, the arrows say %s; the run says %g and %g'
                  % (T[k], page_arrows, flux('Release', 'Repository', nucl, k), flux('Migration', 'Geosphere', nucl, k)))
            await ev("document.querySelector('#app-run .app-time-range').focus()")
            await key('End')
            moved = {n: parse(a['said']) for n, a in (await arrows(VIEW2)).items()}
            check('Repository → Geosphere' in moved and near(moved['Repository → Geosphere']['value'], flux('Release', 'Repository', nucl, last)),
                  'with the page’s slider at the end the arrows say %s; the run says %g' % (moved, flux('Release', 'Repository', nucl, last)))

            # --- a model of three boxes: the net flux and one each way --------------------------------
            await click("document.querySelector('#app-run .app-run-edit')")
            await until("!document.querySelector('#app.is-app-run')", 5)
            await ev("document.querySelector('.tab[data-tab=\"model\"]').click()")
            await asyncio.sleep(0.4)
            await ev("""(() => { const t = document.querySelector('#json'); t.value = %s; t.dispatchEvent(new Event('input', { bubbles: true })); })()""" % json.dumps(json.dumps(EXCHANGE)))
            await asyncio.sleep(0.8)
            await ev("document.querySelector('#apply').click()")
            await asyncio.sleep(0.8)
            await click("document.querySelector('.tab[data-tab=app]')")
            await run_app()
            NET = "document.querySelectorAll('#app-run .scene-view')[0]"
            EACH = "document.querySelectorAll('#app-run .scene-view')[1]"
            check(await settled(NET) and await settled(EACH), 'the three boxes’ arrows did not arrive')
            mine = json.loads(await ev(OWN_RUN % (json.dumps(EXCHANGE), json.dumps(['A', 'B', 'C']))))
            A, B, C = mine['series']['A'], mine['series']['B'], mine['series']['C']
            check(A is not None and B is not None, 'the test’s own run has no series of the boxes: %s' % list(mine['series']))
            if A is None or B is None:
                return
            # Both open at the end of the run; Home takes the one of the net flux to the first time.
            await ev("%s.querySelector('.holdings-time').focus()" % NET)
            await key('Home')
            net0 = {n: parse(a['said']) for n, a in (await arrows(NET)).items()}
            check(set(net0) == {'B → A', 'B → C', 'Feed → A'}
                  and near(net0['B → A']['value'], 0.1 * B[0] - 0.5 * A[0]) and net0['B → A']['there'] == 0.1 * B[0] and net0['B → A']['back'] == 0
                  and near(net0['B → C']['value'], 0.2 * B[0]) and net0['B → C']['by'] == 'On' and net0['Feed → A']['value'] == 2 and net0['Feed → A']['by'] == 'Feed',
                  'at the first time the net arrows say %s' % net0)
            # Which way it points, read off the picture saved: its tip from the middle of its tail, across the edge
            # the two boxes share.
            ink = (await strip(NET))['ink']
            svg0 = await saved_svg(NET)
            boxes = shape_boxes(svg0)
            edge = (boxes[0][2] + boxes[1][0]) / 2 if len(boxes) == 3 else None
            way0 = way_across(rings_of(svg0, ink), edge) if edge is not None else None
            await ev("%s.querySelector('.holdings-time').focus()" % NET)
            await key('End')
            n = len(mine['t']) - 1
            net1_found = await arrows(NET)
            net1 = {k: parse(a['said']) for k, a in net1_found.items()}
            check(set(net1) == {'A → B', 'B → C', 'C → outside the model', 'Feed → A'}
                  and near(net1['A → B']['value'], 0.5 * A[n] - 0.1 * B[n]) and near(net1['A → B']['there'], 0.5 * A[n]) and near(net1['A → B']['back'], 0.1 * B[n])
                  and near(net1['C → outside the model']['value'], 0.3 * C[n]) and net1['C → outside the model']['by'] == 'Away',
                  'at the last time the net arrows say %s' % net1)
            way1 = way_across(rings_of(await saved_svg(NET), ink), edge) if edge is not None else None
            check(way0 is not None and way0 < 0 and way1 is not None and way1 > 0,
                  'across the edge A and B share, at %s of the boxes %s, the net arrow points %s at the first time and %s at the last: '
                  'to A, then to B' % (edge, boxes, way0, way1))
            if set(net1) >= {'A → B', 'B → C'}:
                where = await shapes(NET, ['A', 'B', 'C'])
                ab = middle(net1_found['A → B']['at'])
                bc = net1_found['B → C']['at']
                check(len(where) == 3 and abs(ab[0] - (where['A'][2] + where['B'][0]) / 2) <= 14
                      and min(x for x, _ in bc) >= where['B'][2] - 12 and max(x for x, _ in bc) <= where['C'][0] + 12,
                      'the net arrow is about %s between A %s and B %s, and the one to C over %s'
                      % ([round(v) for v in ab], where.get('A'), where.get('B'), sorted(round(x) for x, _ in bc)[::max(1, len(bc) // 6)]))
            # One each way.
            await ev("%s.querySelector('.holdings-time').focus()" % EACH)
            await key('End')
            each = {k: parse(a['said']) for k, a in (await arrows(EACH)).items()}
            check(set(each) == {'A → B', 'B → A', 'B → C', 'C → outside the model', 'Feed → A'}
                  and near(each['A → B']['value'], 0.5 * A[n]) and each['A → B']['by'] == 'There' and each['A → B']['there'] is None
                  and near(each['B → A']['value'], 0.1 * B[n]) and each['B → A']['by'] == 'Back',
                  'one each way, the arrows say %s' % each)

            # --- two nuclides that do not go the same way: the arrows of the other placed anew ---------------
            # The second part shows N2, which goes no further than B. Chosen there, N1 -- whose reading the first part
            # holds, so that it is there at once and the part is not drawn afresh -- has an arrow on to C, placed and drawn.
            await click("document.querySelector('#app-run .app-run-edit')")
            await until("!document.querySelector('#app.is-app-run')", 5)
            await ev("document.querySelector('.tab[data-tab=\"model\"]').click()")
            await asyncio.sleep(0.4)
            await ev("""(() => { const t = document.querySelector('#json'); t.value = %s; t.dispatchEvent(new Event('input', { bubbles: true })); })()""" % json.dumps(json.dumps(PAIRS)))
            await asyncio.sleep(0.8)
            await ev("document.querySelector('#apply').click()")
            await asyncio.sleep(0.8)
            await click("document.querySelector('.tab[data-tab=app]')")
            await run_app()
            FIRST = "document.querySelectorAll('#app-run .scene-view')[0]"
            SECOND = "document.querySelectorAll('#app-run .scene-view')[1]"
            check(await settled(FIRST) and await settled(SECOND), 'the two nuclides’ arrows did not arrive')
            for v in (FIRST, SECOND):
                await ev("%s.querySelector('.holdings-time').focus()" % v)
                await key('End')
            first = await arrows(FIRST)
            second = await arrows(SECOND)
            await ev("""(() => { window.__post = Worker.prototype.postMessage; window.__asked = 0;
              Worker.prototype.postMessage = function (m, ...rest) {
                if (m && m.type === 'scene-flows') window.__asked++;
                return window.__post.call(this, m, ...rest); }; })()""")
            await choose("%s.querySelector('.holdings-family')" % SECOND, 'N1')
            asked = await ev('window.__asked')
            await ev('Worker.prototype.postMessage = window.__post;')
            switched = await arrows(SECOND)
            check(sorted(first) == ['A → B', 'B → C'] and sorted(second) == ['A → B'] and asked == 0
                  and sorted(switched) == ['A → B', 'B → C'] and switched['B → C']['said'].endswith(', by On'),
                  'N1 in the first part %s, N2 in the second %s; N1 chosen in the second (%d asked of the worker): %s'
                  % (sorted(first), sorted(second), asked, {n: a['said'] for n, a in switched.items()}))

            errors = await ev('JSON.stringify(window.__errors)')
            check(errors == '[]', 'the page raised %s' % errors)

        try:
            await steps()
        finally:
            await cmd('Target.closeTarget', {'targetId': target})

        for f in failures:
            print('FAIL', f)
        print('%d/%d checks passed' % (passed[0], passed[0] + len(failures)))
        return 1 if failures else 0


if __name__ == '__main__':
    sys.exit(asyncio.run(main()))
