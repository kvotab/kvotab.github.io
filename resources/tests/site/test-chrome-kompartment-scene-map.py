"""Kompartment: a map under a scene's plan -- a site map or a drawing the shapes are drawn over.

A scene may carry a map: a picture kept in the model file and placed by its
edges, in metres. It is drawn under the plan, paled towards the picture's
ground and in greys where that is asked for, in the scene editor and in every
picture of the plan a Scene part makes -- on screen, saved, in a strip of times
and in a moving picture -- and not in the views from the south and the east. A
shape drawn hollow is its outline alone, so the map is seen inside it. See
kompartment/src/ui/scenemap.js, mapSettings in src/ui/sceneeditor.js, and
mapPart in src/ui/scenepaint.js.

Checked with real presses and keys on the bundled landscape example, whose
scene On the map has its three landscape objects and what lies downstream
drawn as outlines over a map of the site, and an app page that shows it:
  - on the running app the part draws the map where its edges put it, a
    quarter of the way paled to the part's ground: where the map is of one
    colour, outside the shapes and inside them, the picture is that colour
    paled -- the map read by the browser's own decoder;
  - saved as SVG the map is one picture, the size it was made, and one window
    onto it, whose edges lie where the shapes put them in metres and where the
    room of the picture cuts them, under the caption and over the key; the
    browser draws the file with the map as the screen has it;
  - a moving picture has the map under its first picture;
  - in the dark theme the map is paled towards the dark ground, and the
    page is opened light whatever the computer is set to, so that the theme
    changes;
  - from the south the part draws no map; a strip of times holds the map
    once, drawn in each of its pictures and in none beside it;
  - in the scene editor the map's settings say where it is, each edge under
    its name, how pale, in what colours and how large it is in the file; the
    drawing is fitted round the map and draws it as the scene says; an edge
    typed moves it, a paler look, greys and its own colours again are drawn as
    chosen, Take the map away takes it off, and Undo puts each back;
  - Replace... keeps the map's edges and takes the picture chosen as it is;
  - a shape drawn as its outline shows the map inside it and filled does not;
    four chosen are filled in one step;
  - on a scene with no map, Put a map under the plan... puts one across what
    the plan shows, its proportions kept, pale; a picture over 2,048 pixels
    across is made smaller and said to be, one too large as a PNG is kept as a
    JPEG, one too large even so is refused, and so are a file that is no
    picture a map can be and a picture that cannot be read; its (i) leads to
    the Guide.
And the page raised nothing.

The pictures chosen are made by the test, in a folder of its own.

Serve the repository and start headless Chrome (the recipe is in README.md),
by default on ports 8765 and 9222; SITE_HTTP_PORT and SITE_CDP_PORT choose
others. Exit status is 0 when every check passes.
"""
import asyncio, base64, json, math, os, re, shutil, struct, sys, tempfile, urllib.request, zlib
import websockets

HERE = os.path.dirname(os.path.abspath(__file__))
HTTP = int(os.environ.get('SITE_HTTP_PORT', '8765'))
CDP = int(os.environ.get('SITE_CDP_PORT', '9222'))
PAGE = 'http://127.0.0.1:%d/kompartment/index.html?model=landscape.json' % HTTP
EXAMPLES = os.path.normpath(os.path.join(HERE, '..', '..', '..', 'kompartment', 'examples'))
LANDSCAPE = json.load(open(os.path.join(EXAMPLES, 'landscape.json')))
SCENE = next(s for s in LANDSCAPE['scenes'] if s['name'] == 'On the map')
MAP = SCENE['map']
PART = next(c for p in LANDSCAPE['app']['pages'] if p['name'] == 'On the map' for c in p['components'] if c['type'] == 'scene')

ERRORS = """window.__errors = [];
addEventListener('error', e => window.__errors.push(String(e.message)));
addEventListener('unhandledrejection', e => window.__errors.push('rejected: ' + e.reason));"""

IN = "document.querySelector('#panel-app %s')"
PROP = "document.querySelector('#panel-app [data-prop=%s]')"
EDIT_CANVAS = IN % '.scene-edit-canvas'
RUN_VIEW = "document.querySelector('#app-run .app-part[data-id=%s] .scene-view')" % PART['id']
BUTTON = "[...document.querySelectorAll('#panel-app .appd-props button')].find((b) => b.textContent.trim() === %s)"

# The designer: the settings beside the scene or the part chosen, and what the page last said.
EDITOR = """JSON.stringify((() => {
  const q = (s) => document.querySelector('#panel-app ' + s);
  const all = (s) => [...document.querySelectorAll('#panel-app ' + s)];
  const flash = document.querySelector('#flash');
  return {
    scene: q('.appd-scene-tab.is-on')?.dataset.scene ?? null,
    head: q('.appd-props-head b')?.textContent ?? null,
    subs: all('.appd-props .appd-sub').map((d) => d.textContent.trim()),
    props: Object.fromEntries(all('[data-prop]').map((e) => [e.dataset.prop, e.value ?? null])),
    labels: Object.fromEntries(all('[data-prop]').map((e) => [e.dataset.prop, e.getAttribute('aria-label')])),
    options: Object.fromEntries(all('select[data-prop]').map((e) => [e.dataset.prop, [...e.options].map((o) => [o.value, o.textContent])])),
    notes: all('.appd-props .appd-note').map((n) => n.textContent.trim()),
    buttons: all('.appd-props button').map((b) => b.textContent.trim()).filter(Boolean),
    rows: all('.scene-shape-row').map((b) => [b.dataset.shape, b.classList.contains('is-on')]),
    undo: document.querySelector('#undo').title,
    flash: flash && !flash.hidden ? flash.textContent : null,
  };
})())"""

# The places of a map where it is of one colour for `radius` of its pixels every way, every `step` of them: its own
# size and, at each such place, its pixel and colour -- the picture read by the browser's own decoder.
MAP_FLAT = """(async (src, step, radius) => {
  const img = new Image();
  img.src = src;
  await img.decode();
  const W = img.naturalWidth, H = img.naturalHeight;
  const g = new OffscreenCanvas(W, H).getContext('2d');
  g.drawImage(img, 0, 0);
  const { data } = g.getImageData(0, 0, W, H);
  const out = [];
  for (let y = radius; y < H - radius; y += step) {
    for (let x = radius; x < W - radius; x += step) {
      const o = 4 * (y * W + x);
      let flat = true;
      for (let dy = -radius; dy <= radius && flat; dy++) {
        for (let dx = -radius; dx <= radius; dx++) {
          const i = 4 * ((y + dy) * W + x + dx);
          if (data[i] !== data[o] || data[i + 1] !== data[o + 1] || data[i + 2] !== data[o + 2] || data[i + 3] !== 255) { flat = false; break; }
        }
      }
      if (flat) out.push([x, y, data[o], data[o + 1], data[o + 2]]);
    }
  }
  return JSON.stringify({ W, H, out });
})"""

# A picture's colour at places given in its CSS pixels, where it is the same a pixel away on every side, and null
# where it is not: an edge, a line or a letter is no place of the map.
FLAT = """const flatAt = (ctx, k, w, h, places) => places.map(([x, y]) => {
  const px = Math.floor(x * k), py = Math.floor(y * k);
  if (px < 1 || py < 1 || px > w - 2 || py > h - 2) return null;
  const d = ctx.getImageData(px - 1, py - 1, 3, 3).data;
  for (let i = 4; i < 36; i += 4) if (d[i] !== d[0] || d[i + 1] !== d[1] || d[i + 2] !== d[2]) return null;
  return [d[0], d[1], d[2]];
});"""

CANVAS_AT = """(() => { %s
  const canvas = %s;
  const k = canvas.width / canvas.clientWidth;
  return JSON.stringify(flatAt(canvas.getContext('2d'), k, canvas.width, canvas.height, %s));
})()""" % (FLAT, '%s', '%s')

# A saved SVG drawn by the browser itself, read at places of it.
SVG_AT = """(async (svg, places) => { %s
  const url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }));
  const img = new Image();
  img.src = url;
  await img.decode();
  const c = new OffscreenCanvas(img.naturalWidth, img.naturalHeight);
  const g = c.getContext('2d');
  g.drawImage(img, 0, 0);
  URL.revokeObjectURL(url);
  return JSON.stringify({ size: [img.naturalWidth, img.naturalHeight], at: flatAt(g, 1, c.width, c.height, places) });
})""" % FLAT

# The first picture of a GIF the page saved, read by the browser's own decoder, at places of it.
GIF_AT = """(async (places) => { %s
  const decoder = new ImageDecoder({ data: await window.__blob.arrayBuffer(), type: 'image/gif' });
  await decoder.tracks.ready;
  const { image } = await decoder.decode({ frameIndex: 0 });
  const c = new OffscreenCanvas(image.displayWidth, image.displayHeight);
  const g = c.getContext('2d');
  g.drawImage(image, 0, 0);
  const out = { type: window.__blob.type, frames: decoder.tracks.selectedTrack.frameCount, size: [image.displayWidth, image.displayHeight],
    at: flatAt(g, 1, c.width, c.height, places) };
  image.close();
  return JSON.stringify(out);
})""" % FLAT

# A picture's size, as the browser decodes it.
DECODED = """(async (src) => { const img = new Image(); img.src = src; await img.decode(); return [img.naturalWidth, img.naturalHeight]; })"""

MENU_PICK = "[...document.querySelectorAll('.menu-layer .menu-panel:last-child .menu-item')].find((b) => b.textContent.trim().startsWith(%s))"

PALES = [['0', 'as it is'], ['0.25', 'a little pale'], ['0.5', 'pale'], ['0.75', 'very pale']]
MAP_MOST = 2 * 1024 * 1024


def rgb_of(text):
    """A stylesheet's colour as three numbers: #rgb, #rrggbb or rgb(); None for anything else."""
    t = (text or '').strip()
    m = re.match(r'^#([0-9a-f]{3}|[0-9a-f]{6})$', t, re.I)
    if m:
        h = m.group(1) if len(m.group(1)) == 6 else ''.join(c * 2 for c in m.group(1))
        return [int(h[i:i + 2], 16) for i in (0, 2, 4)]
    m = re.match(r'^rgba?\(\s*([\d.]+)[\s,]+([\d.]+)[\s,]+([\d.]+)', t, re.I)
    return [max(0, min(255, int(float(m.group(i)) + 0.5))) for i in (1, 2, 3)] if m else None


def paled(colour, ground, pale, grey=False):
    """A colour of the map as it is drawn: in greys of its lightness where asked, then `pale` of the way to the ground."""
    c = list(colour)
    if grey:
        y = 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]
        c = [y, y, y]
    return [math.floor(v * (1 - pale) + g * pale + 0.5) for v, g in zip(c, ground)]


def ring_of(shape):
    """A shape's outline on the plan, in metres."""
    x, y = shape['at'][0], shape['at'][1]
    if shape['form'] == 'outline':
        return [(x + p[0], y + p[1]) for p in shape['points']]
    dx, dy = shape['size'][0] / 2, shape['size'][1] / 2
    return [(x - dx, y - dy), (x + dx, y - dy), (x + dx, y + dy), (x - dx, y + dy)]


RINGS = {s['id']: ring_of(s) for s in SCENE['shapes']}


def inside(pt, ring):
    x, y = pt
    hit = False
    for (x1, y1), (x2, y2) in zip(ring, ring[1:] + ring[:1]):
        if (y1 > y) != (y2 > y) and x < x1 + (y - y1) * (x2 - x1) / (y2 - y1):
            hit = not hit
    return hit


def edge_gap(pt, ring):
    """How far a point is from the nearest side of a ring, in the ring's units."""
    best = float('inf')
    for (x1, y1), (x2, y2) in zip(ring, ring[1:] + ring[:1]):
        dx, dy = x2 - x1, y2 - y1
        t = max(0.0, min(1.0, ((pt[0] - x1) * dx + (pt[1] - y1) * dy) / (dx * dx + dy * dy or 1)))
        best = min(best, math.hypot(pt[0] - x1 - t * dx, pt[1] - y1 - t * dy))
    return best


class Port:
    """Where a place in metres is on a picture: `x0`, `y0` the pixel of the metres `X0`, `Y0`, `s` pixels a metre."""

    def __init__(self, s, x0, y0, X0, Y0):
        self.s, self.x0, self.y0, self.X0, self.Y0 = s, x0, y0, X0, Y0

    def x(self, X):
        return self.x0 + (X - self.X0) * self.s

    def y(self, Y):
        return self.y0 - (Y - self.Y0) * self.s

    def X(self, x):
        return self.X0 + (x - self.x0) / self.s

    def Y(self, y):
        return self.Y0 - (y - self.y0) / self.s

    def moved(self, dy):
        return Port(self.s, self.x0, self.y0 + dy, self.X0, self.Y0)


def places_of(flat, box, port, room, rings=RINGS, gap_px=10):
    """The flat places of a map on a picture: `[x, y, colour, where]`, `where` 'out' outside every ring, the ring's id
    inside one; places within `gap_px` of a ring's side, or outside the room, left out."""
    w0, s0, e0, n0 = box
    W, H = flat['W'], flat['H']
    out = []
    for mx, my, r, g, b in flat['out']:
        X = w0 + (mx + 0.5) * (e0 - w0) / W
        Y = n0 - (my + 0.5) * (n0 - s0) / H
        x, y = port.x(X), port.y(Y)
        if not (room[0] + 3 <= x <= room[2] - 3 and room[1] + 3 <= y <= room[3] - 3):
            continue
        if any(edge_gap((X, Y), ring) * port.s < gap_px for ring in rings.values()):
            continue
        where = next((i for i, ring in rings.items() if inside((X, Y), ring)), 'out')
        out.append([x, y, [r, g, b], where])
    return out


def matched(places, seen, want, tol=2):
    """Of the places whose picture is flat, how many are the colour `want` makes of the map's: (matched, flat)."""
    hit = flat = 0
    for p, got in zip(places, seen):
        if got is None:
            continue
        flat += 1
        if all(abs(a - b) <= tol for a, b in zip(got, want(p[2]))):
            hit += 1
    return hit, flat


def share(pair):
    return pair[0] / pair[1] if pair[1] else 0.0


def png(width, height, row):
    """A PNG of three bytes a pixel, its rows from `row(y)`."""
    def chunk(kind, data):
        return struct.pack('>I', len(data)) + kind + data + struct.pack('>I', zlib.crc32(kind + data) & 0xffffffff)
    z = zlib.compressobj(1)
    body = b''.join(z.compress(b'\x00' + row(y)) for y in range(height)) + z.flush()
    return (b'\x89PNG\r\n\x1a\n' + chunk(b'IHDR', struct.pack('>IIBBBBB', width, height, 8, 2, 0, 0, 0))
            + chunk(b'IDAT', body) + chunk(b'IEND', b''))


QUARTERS = [(200, 60, 40), (40, 160, 80), (50, 90, 200), (230, 200, 60)]


def quarters(width, height):
    """A picture of four colours, a quarter each: north-west, north-east, south-west, south-east."""
    top = bytes(QUARTERS[0]) * (width // 2) + bytes(QUARTERS[1]) * (width - width // 2)
    foot = bytes(QUARTERS[2]) * (width // 2) + bytes(QUARTERS[3]) * (width - width // 2)
    return png(width, height, lambda y: top if y < height // 2 else foot)


def grainy(width, height):
    """A picture smooth to the eye but grainy in its last bits: more than a map may be as a PNG, not as a JPEG."""
    base = int.from_bytes(bytes(v for x in range(width) for v in (20 + x * 200 // width, 0, 110)), 'big')
    grain = bytes(b & 7 for b in range(256))
    n = 3 * width

    def row(y):
        g = int.from_bytes(bytes((0, 20 + y * 200 // height, 0)) * width, 'big')
        return (base + g + int.from_bytes(os.urandom(n).translate(grain), 'big')).to_bytes(n, 'big')
    return png(width, height, row)


def noise(width, height):
    """A picture of nothing but noise: more than a map may be even as a JPEG."""
    return png(width, height, lambda y: os.urandom(3 * width))


async def main():
    folder = tempfile.mkdtemp(prefix='kompartment-map-')
    try:
        files = {
            'small.png': quarters(300, 200),
            'big.png': quarters(4096, 2048),
            'grainy.png': grainy(2048, 1200),
            'noise.png': noise(2048, 2048),
            'broken.png': b'\x89PNG\r\n\x1a\n' + b'this is no picture' * 40,
            'words.txt': b'A site map, in words.\n',
        }
        paths = {}
        for name, data in files.items():
            paths[name] = os.path.join(os.path.realpath(folder), name)
            with open(paths[name], 'wb') as f:
                f.write(data)
        return await run(files, paths)
    finally:
        shutil.rmtree(folder, ignore_errors=True)


async def run(files, paths):
    version = json.load(urllib.request.urlopen('http://127.0.0.1:%d/json/version' % CDP))
    async with websockets.connect(version['webSocketDebuggerUrl'], max_size=400 * 1024 * 1024) as bws:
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

        async def mouse(kind, x, y, buttons=0, modifiers=0):
            await cmd('Input.dispatchMouseEvent', {'type': kind, 'x': x, 'y': y,
                      'button': 'left' if kind != 'mouseMoved' or buttons else 'none',
                      'buttons': buttons, 'clickCount': 1, 'modifiers': modifiers}, session)

        async def press(x, y, pause=0.3, modifiers=0):
            await mouse('mouseMoved', x, y)
            await mouse('mousePressed', x, y, 1, modifiers)
            await mouse('mouseReleased', x, y, 0, modifiers)
            await asyncio.sleep(pause)

        async def click(expression, pause=0.3, modifiers=0):
            b = await ev("""(() => { const e = %s; if (!e) return null; e.scrollIntoView({ block: 'nearest' });
              const b = e.getBoundingClientRect(); return [b.x, b.y, b.width, b.height]; })()""" % expression)
            if not b:
                raise AssertionError('nothing to click: ' + expression[:90])
            await press(b[0] + b[2] / 2, b[1] + b[3] / 2, pause=pause, modifiers=modifiers)

        KEYS = {'Enter': 13, 'Escape': 27, 'Backspace': 8}

        async def key(name, pause=0.3):
            base = {'key': name, 'code': name, 'windowsVirtualKeyCode': KEYS[name], 'nativeVirtualKeyCode': KEYS[name]}
            await cmd('Input.dispatchKeyEvent', dict(base, type='rawKeyDown'), session)
            if name == 'Enter':
                await cmd('Input.dispatchKeyEvent', dict(base, type='char', text='\r'), session)
            await cmd('Input.dispatchKeyEvent', dict(base, type='keyUp'), session)
            await asyncio.sleep(pause)

        async def typed(expression, text):
            """Types over what a box holds, key by key, and leaves the caret in it."""
            await ev("(() => { const e = %s; e.focus(); e.select(); })()" % expression)
            for ch in text:
                await cmd('Input.dispatchKeyEvent', {'type': 'keyDown', 'text': ch, 'key': ch}, session)
                await cmd('Input.dispatchKeyEvent', {'type': 'keyUp', 'key': ch}, session)
            await asyncio.sleep(0.1)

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
                    if await ev("document.querySelectorAll('.graph-nodes .gnode').length > 1"):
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

        async def editor():
            return json.loads(await ev(EDITOR))

        async def model_now():
            """The model as the page holds it, read off the JSON tab."""
            await click("document.querySelector('.tab[data-tab=model]')")
            m = await ev("JSON.parse(document.querySelector('#json').value)")
            await click("document.querySelector('.tab[data-tab=app]')")
            return m

        async def scene_now(name):
            return next((s for s in (await model_now()).get('scenes', []) if s['name'] == name), None)

        async def ground_of(expression):
            return rgb_of(await ev("getComputedStyle(%s).getPropertyValue('--surface-1')" % expression))

        flats = {}

        async def map_flat(src, step=6, radius=4):
            key_ = (src, step, radius)
            if key_ not in flats:
                flats[key_] = json.loads(await ev('(%s)(%s, %d, %d)' % (MAP_FLAT, json.dumps(src), step, radius)))
            return flats[key_]

        async def canvas_at(canvas, places):
            return json.loads(await ev(CANVAS_AT % (canvas, json.dumps([[p[0], p[1]] for p in places]))))

        async def settled(measure, good, seconds=8):
            """A measure taken again until it is good, or the time is up: a map is made after the picture first draws."""
            got = None
            for _ in range(int(seconds / 0.25)):
                await frame()
                got = await measure()
                if good(got):
                    break
                await asyncio.sleep(0.25)
            return got

        async def edit_port():
            """The scene editor's drawing, read off the line under it that says where the pointer is, in metres."""
            box = await ev("(() => { const r = %s.getBoundingClientRect(); return [r.x, r.y, r.width, r.height]; })()" % EDIT_CANVAS)
            x, y, w, h = box
            seen = []
            for fx, fy in ((0.2, 0.2), (0.8, 0.75)):
                await mouse('mouseMoved', x + fx * w, y + fy * h)
                await asyncio.sleep(0.08)
                said = (await ev((IN % '.scene-edit-where') + '.textContent')).replace('−', '-')
                m = re.match(r'east (-?[\d.e+-]+) m · north (-?[\d.e+-]+) m', said)
                if not m:
                    raise AssertionError('the editor says the pointer is at %r' % said)
                seen.append((fx * w, fy * h, float(m.group(1)), float(m.group(2))))
            await mouse('mouseMoved', x + w / 2, y + h + 200)
            (xa, ya, Xa, Ya), (xb, yb, Xb, Yb) = seen
            s = (xb - xa) / (Xb - Xa)
            return Port(s, xa, ya, Xa, Ya), [w, h]

        async def edit_match(box, pale, grey=False, src=MAP['src'], rings=RINGS):
            """How the editor's drawing of the map compares with the map paled, outside the shapes and inside them."""
            port, (w, h) = await edit_port()
            ground = await ground_of(EDIT_CANVAS)
            flat = await map_flat(src)
            places = places_of(flat, box, port, [0, 0, w, h - 26], rings)
            seen = await canvas_at(EDIT_CANVAS, places)
            want = lambda c: paled(c, ground, pale, grey)
            return {
                'out': matched([p for p in places if p[3] == 'out'], [c for p, c in zip(places, seen) if p[3] == 'out'], want),
                'in': matched([p for p in places if p[3] != 'out'], [c for p, c in zip(places, seen) if p[3] != 'out'], want),
                'by': {i: matched([p for p in places if p[3] == i], [c for p, c in zip(places, seen) if p[3] == i], want) for i in rings},
                'port': port, 'size': [w, h], 'ground': ground,
            }

        async def catch_saves():
            await ev("""(() => { window.__made = URL.createObjectURL; window.__press = HTMLAnchorElement.prototype.click; window.__blob = null; window.__name = null;
              URL.createObjectURL = (b) => { window.__blob = b; return window.__made.call(URL, b); };
              HTMLAnchorElement.prototype.click = function () { window.__name = this.download; }; })()""")

        async def release_saves():
            await ev("URL.createObjectURL = window.__made; HTMLAnchorElement.prototype.click = window.__press;")

        async def save(view, kind, seconds=20):
            """A part's picture saved as `kind`, held in the page as window.__blob."""
            await catch_saves()
            try:
                await ev('window.__blob = null')
                await click("%s.querySelector('.scene-save')" % view)
                await click(MENU_PICK % json.dumps(kind))
                return await until('!!window.__blob', seconds)
            finally:
                await release_saves()

        async def saved_svg(view):
            await save(view, 'SVG')
            return await ev("(async () => window.__blob ? await window.__blob.text() : '')()")

        async def run_app(page):
            """Presses the designer's Run app and waits for the app, then opens its page `page`."""
            at = await ev("""(() => { const b = [...document.querySelectorAll('#panel-app button')].find((b) => b.textContent.includes('Run app'));
              if (!b) return null; b.scrollIntoView({ block: 'nearest' }); const r = b.getBoundingClientRect();
              return [r.x + r.width / 2, r.y + r.height / 2]; })()""")
            if not at:
                raise AssertionError('the designer has no Run app')
            await press(at[0], at[1])
            if not await until("!!document.querySelector('#app.is-app-run')", 10):
                raise AssertionError('Run app did not open the app')
            there = "[...document.querySelectorAll('#app-run .app-run-page')].find((b) => b.textContent.trim() === %s)" % json.dumps(page)
            if not await until('!!' + there, 10):
                raise AssertionError('the app has no page %r' % page)
            await click(there)
            # Its caption says when and of what once the part has the run: the scene, the view, the time and the nuclide.
            if not await until("!!%s && %s.querySelector('.scene-canvas').getAttribute('aria-label').split(' · ').length >= 4"
                               % (RUN_VIEW, RUN_VIEW), 60):
                said = await ev("(() => { const v = %s; return v ? [v.querySelector('.scene-canvas').getAttribute('aria-label'), v.querySelector('.scene-readout').textContent] : null; })()" % RUN_VIEW)
                raise AssertionError('the part on %r shows no run: %s' % (page, said))
            await asyncio.sleep(0.4)

        async def edit_app():
            await click("document.querySelector('#app-run .app-run-edit')")
            await until("!document.querySelector('#app.is-app-run')", 5)

        DESIGNER_PAGE = "[...document.querySelectorAll('#panel-app .appd-pages:not(.appd-scenes) .appd-page')].find((b) => b.textContent.trim() === %s)"

        async def open_part(page, part):
            await click(DESIGNER_PAGE % json.dumps(page))
            await click(IN % ('.appd-item[data-id=%s]' % part))
            return await editor()

        async def open_scene(name):
            await click(IN % ('.appd-scene-tab[data-scene="%s"]' % name))
            await until("!!%s" % EDIT_CANVAS, 5)
            await asyncio.sleep(0.4)
            return await editor()

        async def give(button, name, done, seconds=40):
            """A press on a button that opens a chooser of files, the file `name` chosen in it; then waits for `done`."""
            await cmd('Page.setInterceptFileChooserDialog', {'enabled': True}, session)
            await ev("(() => { const f = document.querySelector('#flash'); if (f) f.hidden = true; })()")
            await click(BUTTON % json.dumps(button))
            reply = await cmd('Runtime.evaluate', {'expression': "document.querySelector('#panel-app .scene-map-file')"}, session)
            object_id = reply['result']['result'].get('objectId')
            if not object_id:
                raise AssertionError('no chooser of files beside %r' % button)
            await cmd('DOM.setFileInputFiles', {'files': [paths[name]], 'objectId': object_id}, session)
            ok = await until(done, seconds)
            await asyncio.sleep(0.3)
            return ok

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
        await cmd('Emulation.setDeviceMetricsOverride', {'width': 1500, 'height': 1100, 'deviceScaleFactor': 1, 'mobile': False}, session)
        # Light, whatever this computer is set to: the page follows the system where no theme is chosen, and the map is
        # drawn first on a light ground, then on the dark theme's.
        await cmd('Emulation.setEmulatedMedia', {'features': [{'name': 'prefers-color-scheme', 'value': 'light'}]}, session)

        async def steps():
            box = MAP['box']
            pale = MAP.get('pale', 0)
            # Loaded twice, to start with nothing of an earlier visit offered over the page: a page writes what it
            # has open as its draft whenever it is left, every test of this origin shares that, and the second
            # load, opening the model the first left, is offered nothing.
            await load()
            await load()
            await click("document.querySelector('.tab[data-tab=app]')")
            flat = await map_flat(MAP['src'])
            check(flat['W'] == 1024 and flat['H'] == 452 and len(flat['out']) > 2000,
                  'the map of the example is %d × %d with %d places of one colour' % (flat['W'], flat['H'], len(flat['out'])))

            # --- the running app: the part on the map's page -------------------------------------------
            await run_app('On the map')
            svg = await saved_svg(RUN_VIEW)
            W, H = [float(v) for v in re.search(r'<svg [^>]*width="([\d.]+)" height="([\d.]+)"', svg).groups()]
            images = re.findall(r'<image id="(picture\d+)" width="([\d.]+)" height="([\d.]+)" preserveAspectRatio="none" xlink:href="([^"]*)"/>', svg)
            windows = re.findall(r'<svg x="([^"]+)" y="([^"]+)" width="([^"]+)" height="([^"]+)" viewBox="([^"]+)" '
                                 r'preserveAspectRatio="none" overflow="hidden"><use xlink:href="#(picture\d+)"/></svg>', svg)
            check(len(images) == 1 and images[0][1:3] == ('1024', '452') and images[0][3].startswith('data:image/png;base64,')
                  and len(windows) == 1 and windows[0][5] == images[0][0] and 'opacity' not in svg and 'clip-path' not in svg,
                  'saved as SVG the map is %d pictures %s and %d windows onto them' % (len(images), [i[:3] for i in images], len(windows)))
            # The shapes' own place on the picture: the band round what lies downstream, a box of 120 m by 460 m.
            down = next(s for s in SCENE['shapes'] if s['id'] == 's4')
            bands = []
            for attrs in re.findall(r'<path ([^>]*)/>', svg):
                if 'stroke-width="5"' not in attrs or 'transform' in attrs:
                    continue
                pts = [(float(a), float(b)) for a, b in re.findall(r'[ML] (-?[\d.]+) (-?[\d.]+)', re.search(r'\bd="([^"]*)"', attrs).group(1))]
                if len(pts) == 4 and len({round(p[0], 1) for p in pts}) == 2 and len({round(p[1], 1) for p in pts}) == 2:
                    bands.append(pts)
            port = None
            if len(bands) == 1:
                xs, ys = [p[0] for p in bands[0]], [p[1] for p in bands[0]]
                s = (max(xs) - min(xs)) / down['size'][0]
                port = Port(s, min(xs), min(ys), down['at'][0] - down['size'][0] / 2, down['at'][1] + down['size'][1] / 2)
                check(abs((max(ys) - min(ys)) / down['size'][1] - s) < 1e-3 * s, 'the box downstream is drawn %s' % bands[0])
            else:
                check(False, 'the picture saved has %d bands of a box' % len(bands))
            if port and windows:
                x, y, w, h = [float(v) for v in windows[0][:4]]
                sx, sy, sw, sh = [float(v) for v in windows[0][4].split()]
                kx, ky = 1024 / (box[2] - box[0]), 452 / (box[3] - box[1])
                # The room of the picture: from under its caption to over its foot, where the plan's frame is fitted.
                frame = [min(p[0] for r in RINGS.values() for p in r), min(p[1] for r in RINGS.values() for p in r),
                         max(p[0] for r in RINGS.values() for p in r), max(p[1] for r in RINGS.values() for p in r)]
                room_foot = 2 * port.y((frame[1] + frame[3]) / 2) - 20
                want = [max(port.x(box[0]), 0), max(port.y(box[3]), 20), min(port.x(box[2]), W), min(port.y(box[1]), room_foot)]
                got = [x, y, x + w, y + h]
                # What of the map is drawn there: the metres of its pixels are the metres of the picture's.
                said = [box[0] + sx / kx, box[3] - sy / ky, box[0] + (sx + sw) / kx, box[3] - (sy + sh) / ky]
                there = [port.X(x), port.Y(y), port.X(x + w), port.Y(y + h)]
                texts = [(float(a), t) for a, t in re.findall(r'<text [^>]*?y="([\d.]+)"[^>]*>([^<]*)</text>', svg)]
                caption = [t for t in texts if t[1].startswith('The landscape objects on a map of the site')]
                below = [t for t in texts if t[0] > y + h]
                # To a quarter of a pixel: the file writes its places to a hundredth of one, and the scale is read off a box of 120 m.
                check(all(abs(a - b) < 0.25 for a, b in zip(got, want)) and all(abs(a - b) * port.s < 0.25 for a, b in zip(said, there))
                      and caption and caption[0][0] < y and len(below) >= 3,
                      'the map is drawn at %s, against %s in the room; of its metres %s at the picture’s %s; the caption %s, under it %s'
                      % (got, want, said, there, caption, below[:4]))
                # The file drawn by the browser: the map paled as the screen has it, where the map is of one colour.
                ground = await ground_of(RUN_VIEW)
                places = places_of(flat, box, port, [x, y, x + w, y + h])
                drawn = json.loads(await ev('(%s)(%s, %s)' % (SVG_AT, json.dumps(svg), json.dumps([[p[0], p[1]] for p in places]))))
                out = matched([p for p in places if p[3] == 'out'], [c for p, c in zip(places, drawn['at']) if p[3] == 'out'], lambda c: paled(c, ground, pale))
                check(drawn['size'] == [W, H] and out[1] > 200 and share(out) > 0.85,
                      'the SVG drawn by the browser has the map paled at %d of %d places outside the shapes' % out)

                # On screen: the same picture, under no caption.
                screen = port.moved(-20)
                room = [x, y - 20, x + w, y - 20 + h]
                places = places_of(flat, box, screen, room)

                async def on_screen(ground_now, pale_now=pale):
                    seen = await canvas_at("%s.querySelector('.scene-canvas')" % RUN_VIEW, places)
                    want = lambda c: paled(c, ground_now, pale_now)
                    return {'out': matched([p for p in places if p[3] == 'out'], [c for p, c in zip(places, seen) if p[3] == 'out'], want),
                            'in': matched([p for p in places if p[3] != 'out'], [c for p, c in zip(places, seen) if p[3] != 'out'], want),
                            'by': {i: matched([p for p in places if p[3] == i], [c for p, c in zip(places, seen) if p[3] == i], want) for i in RINGS}}
                light = await settled(lambda: on_screen(ground), lambda m: share(m['out']) > 0.85)
                check(light['out'][1] > 200 and share(light['out']) > 0.85,
                      'on screen the map is paled towards %s at %d of %d places outside the shapes' % ((ground,) + light['out']))
                # Of each outline with five places or more where the map is of one colour: the mire is mostly
                # hatched on it, and has one or two.
                check(light['in'][1] > 300 and all(share(light['by'][i]) > 0.6 for i in RINGS if light['by'][i][1] >= 5),
                      'inside the outlines the map is seen at %s' % light['by'])

                # A moving picture: its first picture has the map, twice the size.
                ok = await save(RUN_VIEW, 'Animation', 180)
                gif = json.loads(await ev('(%s)(%s)' % (GIF_AT, json.dumps([[2 * p[0], 2 * p[1] + 40] for p in places])))) if ok else None
                if gif:
                    hit = matched([p for p in places if p[3] == 'out'], [c for p, c in zip(places, gif['at']) if p[3] == 'out'],
                                  lambda c: paled(c, ground, pale), tol=8)
                    check(gif['type'] == 'image/gif' and gif['size'] == [2 * W, 2 * H] and hit[1] > 200 and share(hit) > 0.8,
                          'the moving picture (%s, %s pictures of %s) has the map at %d of %d places' % ((gif['type'], gif['frames'], gif['size']) + hit))
                else:
                    check(False, 'no moving picture was saved')

                # The dark theme: the map paled towards the dark ground, and back.
                theme = await ev("document.documentElement.getAttribute('data-theme')")
                for _ in range(3):
                    if await ev("document.documentElement.getAttribute('data-theme')") == 'dark':
                        break
                    await ev("document.querySelector('#theme').click()")
                    await asyncio.sleep(0.3)
                dark = await ground_of(RUN_VIEW)
                darkened = await settled(lambda: on_screen(dark), lambda m: share(m['out']) > 0.85)
                check(ground and sum(ground) > 3 * 200 and dark and sum(dark) < 3 * 90 and darkened['out'][1] > 200 and share(darkened['out']) > 0.85,
                      'in the dark theme, from %s, the map is paled towards %s at %d of %d places' % ((ground, dark) + darkened['out']))
                for _ in range(3):
                    if await ev("document.documentElement.getAttribute('data-theme')") == theme:
                        break
                    await ev("document.querySelector('#theme').click()")
                    await asyncio.sleep(0.3)
                check(await ev("document.documentElement.getAttribute('data-theme')") == theme, 'the page’s theme is not put back')
            await edit_app()

            # --- from the south, no map; a strip of times, the map once and in each picture -------------------
            e = await open_part('On the map', PART['id'])
            await choose(PROP % 'view', 'front')
            await run_app('On the map')
            svg = await saved_svg(RUN_VIEW)
            check('<image' not in svg and '<use' not in svg and 'From the south' in svg,
                  'from the south the picture saved has %d pictures in it' % svg.count('<image'))
            await edit_app()
            await open_part('On the map', PART['id'])
            await choose(PROP % 'view', 'plan')
            await choose(PROP % 'shows', 'times')
            await typed(PROP % 'times', '100, 1000, 10000')
            await key('Enter', pause=0.6)
            await run_app('On the map')
            svg = await saved_svg(RUN_VIEW)
            images = re.findall(r'<image id="(picture\d+)"', svg)
            # Each window where its picture is moved to on the strip, by the transform round it.
            windows = []
            for matrix, *at in re.findall(r'(?:<g transform="matrix\(([^)]*)\)">)?<svg x="([^"]+)" y="([^"]+)" width="([^"]+)" height="([^"]+)" '
                                          r'viewBox="[^"]+" preserveAspectRatio="none" overflow="hidden"><use', svg):
                a, b, c, d, e, f = [float(v) for v in matrix.split()] if matrix else [1, 0, 0, 1, 0, 0]
                x, y, w, h = [float(v) for v in at]
                windows.append([a * x + c * y + e, b * x + d * y + f, a * w, d * h] if b == 0 and c == 0 else None)
            overlap = lambda p, q: max(0, min(p[0] + p[2], q[0] + q[2]) - max(p[0], q[0])) * max(0, min(p[1] + p[3], q[1] + q[3]) - max(p[1], q[1]))
            apart = None not in windows and all(overlap(p, q) < 0.01 for i, p in enumerate(windows) for q in windows[i + 1:])
            check(len(images) == 1 and len(windows) == 3 and svg.count('<use') == len(windows) and apart,
                  'a strip of times saved holds %d pictures of the map and %d windows onto it, each in its own: %s' % (len(images), len(windows), windows))
            await edit_app()
            await open_part('On the map', PART['id'])
            await typed(PROP % 'times', '')
            await key('Backspace')
            await key('Enter', pause=0.6)
            await choose(PROP % 'shows', 'time')
            e = await editor()
            part = next(c for p in (await model_now())['app']['pages'] if p['name'] == 'On the map' for c in p['components'] if c['id'] == PART['id'])
            check(part == PART, 'the part is not put back: %s' % {k: v for k, v in part.items() if PART.get(k) != v})

            # --- the scene editor --------------------------------------------------------------------------
            e = await open_scene('On the map')
            note = next((n for n in e['notes'] if 'in the model file' in n), '')
            check(e['scene'] == 'On the map' and 'Map under the plan' in e['subs'] and 'Its edges, in metres' in e['subs']
                  and [e['props'].get('scene-map-%d' % i) for i in range(4)] == [str(v) for v in box]
                  and [e['labels'].get('scene-map-%d' % i) for i in range(4)] == ['West', 'South', 'East', 'North']
                  and e['props'].get('scene-map-pale') == '0.25' and e['options'].get('scene-map-pale') == PALES
                  and e['props'].get('scene-map-grey') == '' and e['options'].get('scene-map-grey') == [['', 'its own'], ['grey', 'greys']]
                  and note == '41 kB in the model file. Under the plan here and in the app’s pictures of the plan; not in the views from the south and the east, nor in three dimensions.'
                  and 'Replace…' in e['buttons'] and 'Take the map away' in e['buttons'],
                  'the map’s settings: %s' % ({k: e[k] for k in ('scene', 'subs', 'notes', 'buttons')}
                                              | {'props': {k: (v, e['labels'].get(k)) for k, v in e['props'].items() if 'map' in k}},))
            m = await settled(lambda: edit_match(box, pale), lambda m: share(m['out']) > 0.85)
            corners = [(m['port'].x(X), m['port'].y(Y)) for X in (box[0], box[2]) for Y in (box[1], box[3])]
            w, h = m['size']
            check(m['out'][1] > 200 and share(m['out']) > 0.85 and all(0 <= cx <= w and 0 <= cy <= h - 26 for cx, cy in corners),
                  'the editor draws the map paled at %d of %d places, its corners at %s in %s' % (m['out'] + (corners, m['size'])))
            check(m['in'][1] > 300 and all(share(m['by'][i]) > 0.6 for i in RINGS if m['by'][i][1] >= 5),
                  'in the editor the map is seen inside the outlines at %s' % m['by'])

            # An edge typed: the map moves, and Undo puts it back.
            await typed(PROP % 'scene-map-0', '-600')
            await key('Enter', pause=0.6)
            e = await editor()
            moved = [-600] + box[1:]
            s = await scene_now('On the map')
            m = await settled(lambda: edit_match(moved, pale), lambda m: share(m['out']) > 0.85)
            check(s['map']['box'] == moved and e['undo'].startswith('Undo a scene: place the map') and share(m['out']) > 0.85,
                  'West typed as −600: the map at %s (%s), drawn there at %d of %d places' % ((s['map']['box'], e['undo']) + m['out']))
            await click("document.querySelector('#undo')")
            e = await editor()
            check(e['props'].get('scene-map-0') == str(box[0]), 'Undo leaves the west edge at %s' % e['props'].get('scene-map-0'))

            # Paler, then in greys: each drawn as chosen; taken away; and each put back by Undo.
            await choose(PROP % 'scene-map-pale', '0.75')
            e = await editor()
            s = await scene_now('On the map')
            m = await settled(lambda: edit_match(box, 0.75), lambda m: share(m['out']) > 0.85)
            check(s['map'].get('pale') == 0.75 and e['undo'].startswith('Undo a scene: pale the map') and share(m['out']) > 0.85,
                  'very pale: %s (%s), drawn so at %d of %d places' % ((s['map'].get('pale'), e['undo']) + m['out']))
            await choose(PROP % 'scene-map-grey', 'grey')
            e = await editor()
            s = await scene_now('On the map')
            m = await settled(lambda: edit_match(box, 0.75, grey=True), lambda m: share(m['out']) > 0.85)
            check(s['map'].get('grey') is True and e['undo'].startswith('Undo a scene: draw the map in greys') and share(m['out']) > 0.85,
                  'in greys: %s (%s), drawn so at %d of %d places' % ((s['map'].get('grey'), e['undo']) + m['out']))
            await choose(PROP % 'scene-map-grey', '')
            e = await editor()
            s = await scene_now('On the map')
            m = await settled(lambda: edit_match(box, 0.75), lambda m: share(m['out']) > 0.85)
            check('grey' not in s['map'] and e['undo'].startswith('Undo a scene: draw the map in its colours') and share(m['out']) > 0.85,
                  'in its own colours again: %s (%s), drawn so at %d of %d places' % ((s['map'].get('grey'), e['undo']) + m['out']))
            await click(BUTTON % json.dumps('Take the map away'))
            e = await editor()
            s = await scene_now('On the map')
            gone = await edit_match(box, 0.75)
            check('map' not in s and e['undo'].startswith('Undo a scene: take the map away') and 'Put a map under the plan…' in e['buttons']
                  and 'Its edges, in metres' not in e['subs'] and share(gone['out']) < 0.1,
                  'taken away: the scene keeps %s (%s), offers %s, and the map is drawn at %d of %d places' % ((s.get('map', {}).keys(), e['undo'], e['buttons']) + gone['out']))
            await click("document.querySelector('#undo')")
            s = await scene_now('On the map')
            back = s.get('map', {})
            check(back.get('src') == MAP['src'] and back.get('box') == box and back.get('pale') == 0.75 and 'grey' not in back,
                  'Undo puts back a map %s' % {k: v for k, v in back.items() if k != 'src'})
            for _ in range(3):
                await click("document.querySelector('#undo')")
            s = await scene_now('On the map')
            check(s.get('map') == MAP, 'three more Undo leave the map %s' % {k: v for k, v in s.get('map', {}).items() if k != 'src'})

            # Replace...: the map's edges kept, the picture chosen taken as it is.
            ok = await give('Replace…', 'small.png', "document.querySelector('#undo').title.startsWith('Undo a scene: replace the map')")
            s = await scene_now('On the map')
            small = 'data:image/png;base64,' + base64.b64encode(files['small.png']).decode()
            got = s.get('map', {})
            check(ok and got.get('src') == small and got.get('box') == box and got.get('pale') == pale,
                  'replaced: the map is %s… at %s, %s' % (str(got.get('src'))[:40], got.get('box'), got.get('pale')))
            # Drawn where its edges are: the picture's four quarters, each paled.
            quarter = {'W': 300, 'H': 200, 'out': [[x, y] + list(QUARTERS[(0 if y < 100 else 2) + (0 if x < 150 else 1)])
                                                    for y in range(8, 192, 8) for x in range(8, 292, 8)
                                                    if abs(x - 150) > 6 and abs(y - 100) > 6]}
            flats[(small, 6, 4)] = quarter
            m = await settled(lambda: edit_match(box, pale, src=small), lambda m: share(m['out']) > 0.85)
            check(m['out'][1] > 100 and share(m['out']) > 0.85, 'the picture put in its place is drawn at %d of %d places' % m['out'])
            await click("document.querySelector('#undo')")
            s = await scene_now('On the map')
            check(s.get('map') == MAP, 'Undo does not put the map back as it was: %s' % str(s.get('map', {}).get('src'))[:40])

            # A shape drawn as its outline shows the map inside it; filled, it does not.
            await click(IN % '.scene-shape-row[data-shape=s1]')
            e = await editor()
            check(e['head'] and e['props'].get('shape-hollow') == 'hollow' and e['options'].get('shape-hollow') == [['', 'filled'], ['hollow', 'as its outline']],
                  'the forest is drawn %r of %s' % (e['props'].get('shape-hollow'), e['options'].get('shape-hollow')))
            await choose(PROP % 'shape-hollow', '')
            e = await editor()
            s = await scene_now('On the map')
            filled = await settled(lambda: edit_match(box, pale), lambda m: share(m['by']['s1']) < 0.1)
            forest = next(x for x in s['shapes'] if x['id'] == 's1')
            check(not forest.get('hollow') and e['undo'].startswith('Undo a scene: draw a shape hollow')
                  and filled['by']['s1'][1] > 20 and share(filled['by']['s1']) < 0.1 and share(filled['by']['s3']) > 0.6,
                  'filled, the forest (%s, %s) shows the map at %s, the lake at %s' % (forest.get('hollow'), e['undo'], filled['by']['s1'], filled['by']['s3']))
            await click("document.querySelector('#undo')")
            # Four chosen: filled in one step, and hollow again in one.
            await click(IN % '.scene-shape-row[data-shape=s1]')
            for i in ('s2', 's3', 's4'):
                await click(IN % ('.scene-shape-row[data-shape=%s]' % i), modifiers=8)
            e = await editor()
            check(e['head'] == '4 shapes' and e['props'].get('shape-hollow') == 'hollow', 'four chosen: %s drawn %r' % (e['head'], e['props'].get('shape-hollow')))
            await choose(PROP % 'shape-hollow', '')
            e = await editor()
            s = await scene_now('On the map')
            check(not any(x.get('hollow') for x in s['shapes']) and e['undo'].startswith('Undo a scene: fill shapes'),
                  'the four filled: %s (%s)' % ([x.get('hollow') for x in s['shapes']], e['undo']))
            await click("document.querySelector('#undo')")
            s = await scene_now('On the map')
            check(all(x.get('hollow') for x in s['shapes']) and s.get('map') == MAP,
                  'one Undo leaves them %s' % [x.get('hollow') for x in s['shapes']])

            # --- a scene with no map: one put under its plan -------------------------------------------------
            e = await open_scene('Landscape')
            check('Put a map under the plan…' in e['buttons']
                  and 'A site map or a drawing under the plan, to draw the shapes over: a PNG, a JPEG or a WebP picture.' in e['notes'],
                  'a scene with no map offers %s and says %s' % (e['buttons'], e['notes']))
            await click("[...document.querySelectorAll('#panel-app .appd-props .appd-sub')].find((d) => d.textContent.trim() === 'Map under the plan').querySelector('.info-btn')")
            await until("!!document.querySelector('#info-panel') && !document.querySelector('#info-panel').getAnimations({ subtree: true }).length", 5)
            topic = json.loads(await ev("""JSON.stringify((() => { const p = document.querySelector('#info-panel');
              return [p?.querySelector('.info-panel-title')?.textContent ?? null,
                [...(p?.querySelectorAll('.info-panel-more') ?? [])].map((a) => a.textContent.trim()),
                (p?.querySelector('.info-panel-body')?.textContent ?? '').length]; })())"""))
            await click("document.querySelector('#info-panel .info-panel-close')")
            closed = await until("!document.querySelector('#info-panel')", 5)
            check(topic[0] == 'A map under the plan' and any('A map under the plan' in t for t in topic[1]) and topic[2] > 400 and closed,
                  'the (i) of the map opens %s, and is closed by its button: %s' % (topic, closed))

            # A picture larger than a map is kept at: made smaller, and placed across what the plan shows.
            before, (w, h) = await edit_port()
            frame = [before.X(0), before.Y(h - 26), before.X(w), before.Y(0)]
            ok = await give('Put a map under the plan…', 'big.png', "document.querySelector('#undo').title.startsWith('Undo a scene: put a map under a scene')")
            e = await editor()
            s = await scene_now('Landscape')
            put = s.get('map', {})
            size = await ev('(%s)(%s)' % (DECODED, json.dumps(put['src']))) if put.get('src') else None
            k = min((frame[2] - frame[0]) / 2048, (frame[3] - frame[1]) / 1024)
            cx, cy = (frame[0] + frame[2]) / 2, (frame[1] + frame[3]) / 2
            want = [cx - 1024 * k, cy - 512 * k, cx + 1024 * k, cy + 512 * k]
            check(ok and e['flash'] == 'The map was made 2,048 × 1,024 from 4,096 × 2,048.' and put.get('src', '').startswith('data:image/png;base64,')
                  and size == [2048, 1024] and put.get('pale') == 0.5 and all(abs(a - b) < 2e-3 * (frame[2] - frame[0]) for a, b in zip(put.get('box', []), want)),
                  'a picture of 4,096 × 2,048: %s; kept %s at %s, against %s, pale %s' % (e['flash'], size, put.get('box'), want, put.get('pale')))
            after, (w, h) = await edit_port()
            corners = [(after.x(X), after.y(Y)) for X in (put['box'][0], put['box'][2]) for Y in (put['box'][1], put['box'][3])] if put.get('box') else []
            check(corners and all(-1 <= cx <= w + 1 and -1 <= cy <= h - 25 for cx, cy in corners),
                  'the drawing is not fitted round the map put: its corners at %s in %s' % (corners, [w, h]))

            # One too large as a PNG: kept as a JPEG, where the map was.
            ok = await give('Replace…', 'grainy.png', "document.querySelector('#flash') && !document.querySelector('#flash').hidden")
            e = await editor()
            s = await scene_now('Landscape')
            got = s.get('map', {})
            size = await ev('(%s)(%s)' % (DECODED, json.dumps(got['src']))) if got.get('src') else None
            check(ok and e['flash'] == 'The map was kept as a JPEG.' and got.get('src', '').startswith('data:image/jpeg;base64,')
                  and len(got['src']) <= MAP_MOST and size == [2048, 1200] and got.get('box') == put.get('box'),
                  'a picture too large as a PNG: %s; kept %s, %s, %d characters, at %s' % (e['flash'], got.get('src', '')[:24], size, len(got.get('src', '')), got.get('box')))

            # Refused: too large even so, no picture a map can be, and one that cannot be read; the map kept.
            for name, said in (('noise.png', 'The picture is more than a map may be, 2 MB in the file, even at 2,048 pixels across as a JPEG: make it smaller first.'),
                               ('words.txt', 'A map is a PNG, a JPEG or a WebP picture.'),
                               ('broken.png', 'The picture could not be read.')):
                ok = await give('Replace…', name, "document.querySelector('#flash') && !document.querySelector('#flash').hidden", 60)
                e = await editor()
                s = await scene_now('Landscape')
                check(ok and e['flash'] == said and s.get('map', {}).get('src') == got.get('src') and e['undo'].startswith('Undo a scene: replace the map'),
                      '%s: the page says %r, and the map is %s' % (name, e['flash'], 'kept' if s.get('map', {}).get('src') == got.get('src') else 'changed'))

            errors = await ev('JSON.stringify(window.__errors)')
            check(errors == '[]', 'the page raised %s' % errors)

        try:
            await steps()
        finally:
            await cmd('Page.setInterceptFileChooserDialog', {'enabled': False}, session)
            await cmd('Target.closeTarget', {'targetId': target})

        for f in failures:
            print('FAIL', f)
        print('%d/%d checks passed' % (passed[0], passed[0] + len(failures)))
        return 1 if failures else 0


if __name__ == '__main__':
    sys.exit(asyncio.run(main()))
