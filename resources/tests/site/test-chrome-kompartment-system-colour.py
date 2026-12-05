"""Kompartment's sub-systems in a colour of their own.

A sub-system has no settings window -- a double-click opens it -- so its colour
is on its menu: Colour, with the theme's, the colours the model already uses
(each saying who wears it), and Other colour..., which opens the browser's
colour picker from an input the diagram keeps out of sight. Copy format and
Paste format take a sub-system's colour too. The colour is kept in the
sub-system's layout entry (`setSystemColor` in kompartment/src/domain/edit.js),
and the diagram's node, its tab, the map and the Matrix tile are painted in it.

Checked with real presses and keys:
  - the sub-system's menu has Colour, Copy format and Paste format, and Colour
    offers the theme's (ticked), the colours in use with who wears them, and
    Other colour...;
  - a colour from the list paints the node and its tab, inks its name to be
    read on it, moves the tick in the menu left open, is the model's, puts it
    on the map, and leaves the results current;
  - Cmd+Z takes it away again;
  - Other colour... puts its input where the item was, shows every colour the
    picker passes over, and the sweep is one step to undo;
  - Copy format on a compartment and Paste format on the sub-system give it
    the compartment's colour;
  - on the Matrix the sub-system's tile is painted in it, its name inked for
    it; opened, its frame and its tile's edge are in it, carried a quarter of
    the way to the text's colour; and Colour > Default from the tile's own
    menu takes it away there and then;
  - a group's Colour, from its band's menu, is its area's outline and the
    model's, and folded, its node's and its tab's, with the button that opens
    it where the band's was; and its tile on the Matrix;
  - opened on the Matrix, a tint of that colour lies over what it frames, as
    the screen shows it: an empty square inside is the page with the colour
    laid over it, the band along its header the colour mixed into the page
    with the tint over that, a square outside it the page, and a tile inside
    it its own colour still; its dashed frame and its tile's edge are in the
    colour too; folded again, the tint and the frame are gone;
  - and that the page raised nothing.

Serve the repository and start headless Chrome (the recipe is in README.md),
by default on ports 8765 and 9222; SITE_HTTP_PORT and SITE_CDP_PORT choose
others. Exit status is 0 when every check passes.
"""
import asyncio, base64, io, json, os, re, sys, urllib.request
import websockets
from PIL import Image

HTTP = int(os.environ.get('SITE_HTTP_PORT', '8765'))
CDP = int(os.environ.get('SITE_CDP_PORT', '9222'))
PAGE = 'http://127.0.0.1:%d/kompartment/index.html?model=four-compartment.json' % HTTP

ERRORS = """window.__errors = [];
addEventListener('error', e => window.__errors.push(String(e.message)));
addEventListener('unhandledrejection', e => window.__errors.push('rejected: ' + e.reason));"""

SIM = {'start_time': 0, 'end_time': 10, 'rtol': 1e-6, 'abstol': 1e-9}
MODEL = {
    'name': 'coloured', 'simulation': SIM, 'systems': ['Near', 'Far'],
    'compartments': [
        {'name': 'A', 'system': 'Near', 'initial': 1, 'color': '#aa3300'},
        {'name': 'B', 'system': 'Far', 'initial': 0, 'color': '#aa3300'},
        {'name': 'C', 'initial': 0, 'color': '#0055ff', 'group': 'Pair'},
        {'name': 'D', 'initial': 0, 'group': 'Pair'},
    ],
    'groups': [{'name': 'Pair'}],
    'transfers': [
        {'name': 'AB', 'from': 'Near.A', 'to': 'Far.B', 'rate': '0.1', 'system': 'Near'},
        {'name': 'CD', 'from': 'C', 'to': 'D', 'rate': '0.1'},
    ],
    'layout': {'Near': {'x': 120, 'y': 140}, 'Far': {'x': 460, 'y': 140},
               'C': {'x': 120, 'y': 380}, 'D': {'x': 460, 'y': 380}},
}

RECT = """(() => { const e = %s; if (!e) return null; const r = e.getBoundingClientRect();
  return [r.x, r.y, r.width, r.height]; })()"""
NODE = "document.querySelector('.graph-nodes .gnode[data-name=%s]')"
# What the node is painted in: its body, its tab and its name.
PAINT = """(() => { const g = document.querySelector('.graph-nodes .gnode[data-name=%s]'); if (!g) return null;
  const body = g.querySelector('.gnode-body'); const tab = g.querySelector('.gsystem-tab');
  return { own: body.style.fill, body: getComputedStyle(body).fill, tab: getComputedStyle(tab).fill,
    tabOwn: tab.style.fill, name: getComputedStyle(g.querySelector('.gnode-name')).fill }; })()"""
ITEMS = "[...document.querySelectorAll('.menu-layer .menu-panel:last-child > *')].map((b) => [b.className, b.textContent.replace('\\u2713', '').trim()])"
ITEM = "[...document.querySelectorAll('.menu-layer .menu-panel:last-child .menu-item')].find((b) => b.textContent.replace('\\u2713', '').trim().startsWith(%s))"
TICKED = "[...document.querySelectorAll('.menu-layer .menu-panel:last-child .menu-item')].filter((b) => b.querySelector('.menu-tick')?.textContent === '\\u2713').map((b) => b.querySelector('.menu-label').textContent)"
MODEL_NOW = "JSON.parse(document.querySelector('#json').value)"
WELL = "document.querySelector('.graph-colour-well')"
TILE = "document.querySelector('#panel-matrix .matrix-system[data-name=%s]')"
BAND = "document.querySelector('.graph-groups .ggroup[data-group=%s] .ggroup-head')"
FOLD = "document.querySelector('.graph-groups .ggroup[data-group=%s] .ggroup-fold')"
AREA_STROKE = "getComputedStyle(document.querySelector('.graph-groups .ggroup[data-group=%s] .ggroup-body')).stroke"
# The open frames on the grid: each strip's own colour and what it is drawn in,
# the edge of an open tile, and the colour they ought to be in, which the page
# works out itself from the theme's text. Filled with the colour given, then an
# expression for the tile.
FRAME = """(() => { const sheet = document.querySelector('#panel-matrix .matrix'); if (!sheet) return null;
  const probe = document.createElement('div');
  probe.style.color = 'color-mix(in oklab, %s 75%%, var(--text-primary))';
  sheet.append(probe); const want = getComputedStyle(probe).color; probe.remove();
  const strips = [...sheet.querySelectorAll('.matrix-edge')].map((e) => ({
    own: e.style.getPropertyValue('--own'), dashed: e.classList.contains('is-dashed'),
    drawn: getComputedStyle(e).backgroundImage + ' ' + getComputedStyle(e).boxShadow }));
  const t = %s;
  return { want, strips, tile: t ? getComputedStyle(t).borderTopColor : null }; })()"""
# The diagram itself, caught by the module the page loaded (same address, same module).
CATCH = """(async () => {
  const m = await import('/kompartment/src/ui/graph.js');
  const P = m.GraphEditor.prototype;
  if (!P.__caught) { const was = P._applyView;
    P._applyView = function (...a) { window.__graph = this; return was.apply(this, a); }; P.__caught = true; }
  return true; })()"""


def q(s):
    """An attribute value in a selector that is itself in a single-quoted string."""
    return '"%s"' % s


def rgb_of(css):
    """A colour, `#rrggbb`, `rgb(...)`, `rgba(...)` or `color(srgb ...)`, as three 0-255 numbers."""
    m = re.match(r'#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$', (css or '').lower())
    if m:
        return [int(v, 16) for v in m.groups()]
    m = re.match(r'color\(srgb ([\d.e-]+) ([\d.e-]+) ([\d.e-]+)', css or '')
    if m:
        return [float(v) * 255 for v in m.groups()]
    m = re.match(r'rgba?\(([\d.]+), ([\d.]+), ([\d.]+)', css or '')
    return [float(v) for v in m.groups()] if m else None


def over(ground, colour, alpha):
    """`colour` laid over `ground` at `alpha`, as the screen composes them."""
    return [g * (1 - alpha) + c * alpha for g, c in zip(ground, colour)]


def near(a, b, by=3):
    return a is not None and b is not None and all(abs(x - y) <= by for x, y in zip(a, b))


async def main():
    version = json.load(urllib.request.urlopen('http://127.0.0.1:%d/json/version' % CDP))
    async with websockets.connect(version['webSocketDebuggerUrl'], max_size=100 * 1024 * 1024) as bws:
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
                               'returnByValue': True, 'timeout': 30000}, session)
            result = reply.get('result', {})
            if 'exceptionDetails' in result:
                raise AssertionError('page threw: ' + json.dumps(result['exceptionDetails'])[:300])
            return result.get('result', {}).get('value')

        async def mouse(kind, x, y, buttons=0, clicks=1, button='left', modifiers=0):
            await cmd('Input.dispatchMouseEvent', {'type': kind, 'x': x, 'y': y,
                      'button': button if kind != 'mouseMoved' or buttons else 'none',
                      'buttons': buttons, 'clickCount': clicks, 'modifiers': modifiers}, session)

        async def middle(expression):
            r = await ev(RECT % expression)
            return None if not r else [r[0] + r[2] / 2, r[1] + r[3] / 2]

        async def click(xy):
            if not xy:
                return False
            await mouse('mouseMoved', *xy)
            await mouse('mousePressed', *xy, 1, 1)
            await mouse('mouseReleased', *xy, 0, 1)
            await asyncio.sleep(0.3)
            return True

        async def right_click(xy):
            if not xy:
                return False
            await mouse('mouseMoved', *xy)
            await mouse('mousePressed', *xy, 2, 1, 'right')
            await mouse('mouseReleased', *xy, 0, 1, 'right')
            await asyncio.sleep(0.3)
            return True

        async def item(label):
            """Presses a menu item of the panel on top, brought into sight first."""
            await ev("%s?.scrollIntoView({ block: 'nearest' })" % (ITEM % json.dumps(label)))
            return await click(await middle(ITEM % json.dumps(label)))

        async def empty_spot():
            return await ev("""(() => { const svg = document.querySelector('.graph-svg'); const r = svg.getBoundingClientRect();
              for (let y = r.bottom - 40; y > r.y + 60; y -= 11) for (let x = r.right - 60; x > r.x + r.width / 2; x -= 13)
                if (document.elementFromPoint(x, y) === svg) return [x, y];
              return null; })()""")

        KEYS = {'z': 90, 'c': 67, 'v': 86}

        async def key(name, modifiers=0):
            base = {'key': name, 'code': 'Key' + name.upper(), 'windowsVirtualKeyCode': KEYS[name],
                    'nativeVirtualKeyCode': KEYS[name], 'modifiers': modifiers}
            await cmd('Input.dispatchKeyEvent', dict(base, type='rawKeyDown'), session)
            await cmd('Input.dispatchKeyEvent', dict(base, type='keyUp'), session)
            await asyncio.sleep(0.35)

        async def tab(name):
            await ev("document.querySelector('.tab[data-tab=\"%s\"]').click()" % name)
            await asyncio.sleep(0.4)

        async def model_now():
            await tab('model')
            m = await ev(MODEL_NOW)
            await tab('build')
            return m

        async def load_model(model):
            await tab('model')
            await ev("""(() => { const t = document.querySelector('#json');
              t.value = %s; t.dispatchEvent(new Event('input', { bubbles: true })); })()""" % json.dumps(json.dumps(model)))
            for _ in range(50):
                await asyncio.sleep(0.1)
                if await ev("!document.querySelector('#apply').disabled"):
                    break
            else:
                raise AssertionError('Apply stayed off: %s' % await ev("document.querySelector('#json-check').textContent"))
            await ev("document.querySelector('#apply').click()")
            await asyncio.sleep(0.6)
            await tab('build')

        async def colour_menu(target):
            """Opens Colour on the menu of `target`, an expression for the element right-clicked."""
            await right_click(await middle(target))
            await item('Colour')
            await asyncio.sleep(0.2)

        failures = []
        passed = [0]

        def check(condition, message):
            if condition:
                passed[0] += 1
            else:
                failures.append(message)

        target = (await cmd('Target.createTarget', {'url': 'about:blank'}))['result']['targetId']
        session = (await cmd('Target.attachToTarget',
                             {'targetId': target, 'flatten': True}))['result']['sessionId']
        try:
            await cmd('Page.enable', {}, session)
            await cmd('Network.enable', {}, session)
            await cmd('Network.setCacheDisabled', {'cacheDisabled': True}, session)
            await cmd('Page.addScriptToEvaluateOnNewDocument', {'source': ERRORS}, session)
            await cmd('Emulation.setDeviceMetricsOverride',
                      {'width': 1500, 'height': 950, 'deviceScaleFactor': 1, 'mobile': False}, session)
            await cmd('Page.navigate', {'url': PAGE}, session)
            for _ in range(100):
                await asyncio.sleep(0.15)
                try:
                    if await ev("!!document.querySelector('#json') && document.querySelectorAll('.graph-nodes .gnode').length > 1"):
                        break
                except AssertionError:
                    pass
            await ev(CATCH)
            await load_model(MODEL)
            mod = 4 if sys.platform == 'darwin' else 2

            # --- the menu ------------------------------------------------------------------
            before = await ev(PAINT % q('Near'))
            await right_click(await middle(NODE % q('Near')))
            menu = [t for c, t in await ev(ITEMS) or []]
            check(any(t.startswith('Colour') for t in menu) and any(t.startswith('Copy format') for t in menu)
                  and any(t.startswith('Paste format') for t in menu), 'the sub-system menu: %s' % menu)
            await click(await middle(ITEM % json.dumps('Colour')))
            await asyncio.sleep(0.2)
            sub = await ev(ITEMS)
            labels = [t for c, t in sub or []]
            check(labels and labels[0].startswith('Default') and 'In this model' in labels
                  and any(t.startswith('#aa3300') and 'A +1' in t for t in labels)
                  and any(t.startswith('#0055ff') and t.endswith('C') for t in labels)
                  and labels[-1].startswith('Other colour') and await ev(TICKED) == ['Default'],
                  'the Colour menu: %s, ticked %s' % (labels, await ev(TICKED)))

            # --- a colour in use -----------------------------------------------------------
            await click(await middle(ITEM % json.dumps('#aa3300')))
            await asyncio.sleep(0.3)
            paint = await ev(PAINT % q('Near'))
            check(before and not before['own'] and paint and paint['body'] == 'rgb(170, 51, 0)'
                  and paint['tab'] == 'rgb(170, 51, 0)' and paint['name'] == 'rgb(255, 255, 255)',
                  'painted: before %s, after %s' % (before, paint))
            check(await ev(TICKED) == ['#aa3300'], 'the tick did not move in the open menu: %s' % await ev(TICKED))
            mapped = await ev("""(() => { const n = window.__graph.map.gather().nodes;
              return n.filter((x) => x.kind === 'system').map((x) => x.color); })()""")
            check(mapped and '#aa3300' in mapped and None in mapped, 'the map: %s' % mapped)
            await click(await empty_spot())
            check(not await ev("!!document.querySelector('.menu-layer')"), 'the menu stayed up')
            m = await model_now()
            check(m.get('layout', {}).get('Near', {}).get('color') == '#aa3300'
                  and m['layout']['Near'].get('x') == 120,
                  'the model: %s' % m.get('layout', {}).get('Near'))
            check(await ev("!document.querySelector('#run-badge')?.classList.contains('is-stale')") is not False,
                  'colouring a sub-system made the results stale')
            await key('z', mod)
            undone = await ev(PAINT % q('Near'))
            check(undone and not undone['own'] and undone['body'] == before['body'],
                  'Cmd+Z left it painted: %s' % undone)

            # --- any other colour ---------------------------------------------------------
            await colour_menu(NODE % q('Near'))
            other = await middle(ITEM % json.dumps('Other colour'))
            await click(other)
            well = await ev("""(() => { const w = %s; if (!w) return null;
              return { left: parseFloat(w.style.left), top: parseFloat(w.style.top), value: w.value,
                hidden: getComputedStyle(w).opacity === '0' }; })()""" % WELL)
            check(well and well['hidden'] and well['value'] == '#c0c0c0' and other
                  and abs(well['left'] - (other[0] - 200)) < 400 and abs(well['top'] - other[1]) < 40,
                  'the picker\'s input: %s, item at %s' % (well, other))
            # The picker passing over three colours, then let go on the last.
            for colour in ('#111111', '#222222', '#3366cc'):
                await ev("(() => { const w = %s; w.value = '%s'; w.dispatchEvent(new Event('input', { bubbles: true })); })()"
                         % (WELL, colour))
                await asyncio.sleep(0.05)
            await ev("(() => { const w = %s; w.dispatchEvent(new Event('change', { bubbles: true })); })()" % WELL)
            await asyncio.sleep(0.4)
            picked = await ev(PAINT % q('Near'))
            check(picked and picked['body'] == 'rgb(51, 102, 204)', 'the picked colour: %s' % picked)
            # The picker has the keys while it is open, as it has a person's:
            # a press elsewhere puts it away, as it would theirs.
            await click(await empty_spot())
            await key('z', mod)
            swept = await ev(PAINT % q('Near'))
            check(swept and not swept['own'], 'the sweep was more than one step to undo: %s' % swept)

            # --- Copy format and Paste format ------------------------------------------------
            await right_click(await middle(NODE % q('C')))
            await item('Copy format')
            await right_click(await middle(NODE % q('Near')))
            await item('Paste format')
            pasted = await ev(PAINT % q('Near'))
            check(pasted and pasted['body'] == 'rgb(0, 85, 255)', 'Paste format onto it: %s' % pasted)

            # --- the Matrix ----------------------------------------------------------------
            await tab('matrix')
            tile = await ev("""(() => { const t = %s; if (!t) return null;
              return { bg: getComputedStyle(t).backgroundColor,
                name: getComputedStyle(t.querySelector('.matrix-system-name')).color }; })()""" % (TILE % q('Near')))
            check(tile and tile['bg'] == 'rgb(0, 85, 255)' and tile['name'] == 'rgb(255, 255, 255)',
                  'the tile on the grid: %s' % tile)
            # Opened, its frame is in its colour, and so is its tile's edge --
            # read with the pointer off the tile and nothing selected, which
            # draw edges of their own.
            await click(await middle(TILE % q('Near')))
            await asyncio.sleep(0.3)
            await click(await middle("document.querySelector('#panel-matrix')"))
            frame = await ev(FRAME % ('#0055ff', TILE % q('Near')))
            check(frame and len(frame['strips']) == 4
                  and all(s['own'] == '#0055ff' and not s['dashed'] and frame['want'] in s['drawn'] for s in frame['strips'])
                  and frame['tile'] == frame['want'],
                  'the open sub-system\'s frame: %s' % frame)
            await click(await middle(TILE % q('Near')))
            await asyncio.sleep(0.3)
            await colour_menu(TILE % q('Near'))
            await item('Default')
            await asyncio.sleep(0.3)
            await click(await middle("document.querySelector('#panel-matrix')"))
            plain = await ev("(() => { const t = %s; return t ? t.style.backgroundColor : null; })()" % (TILE % q('Near')))
            check(plain == '', 'Default from the tile did not take the colour off it: %r' % plain)
            await tab('build')

            # --- a group's colour -------------------------------------------------------
            await right_click(await middle(BAND % q('group:Pair')))
            await item('Colour')
            await asyncio.sleep(0.2)
            labels = [t for c, t in await ev(ITEMS) or []]
            check(labels and labels[0].startswith('Default') and any(t.startswith('#0055ff') for t in labels),
                  'the group\'s Colour menu: %s' % labels)
            await item('#0055ff')
            await asyncio.sleep(0.3)
            # Read once the press elsewhere has put the menu away and taken the
            # selection, which draws an outline of its own.
            await click(await empty_spot())
            check(await ev(AREA_STROKE % q('group:Pair')) == 'rgb(0, 85, 255)',
                  'the area\'s outline: %s' % await ev(AREA_STROKE % q('group:Pair')))
            m = await model_now()
            check([g.get('color') for g in m.get('groups', [])] == ['#0055ff'], 'the model\'s groups: %s' % m.get('groups'))
            # Folded, its node and tab are in it, and its button is where the band's was.
            fold_at = await middle(FOLD % q('group:Pair'))
            await click(fold_at)
            folded = await ev(PAINT % q('group:Pair'))
            button = await middle("document.querySelector('.graph-nodes .gnode[data-name=\"group:Pair\"] [data-groupfold]')")
            check(folded and folded['body'] == 'rgb(0, 85, 255)' and folded['tab'] == 'rgb(0, 85, 255)'
                  and button and fold_at and abs(button[0] - fold_at[0]) < 1.5 and abs(button[1] - fold_at[1]) < 1.5,
                  'folded: %s, its button at %s, the band\'s at %s' % (folded, button, fold_at))
            await tab('matrix')
            tile = await ev("(() => { const t = document.querySelector('#panel-matrix .matrix-group'); "
                            "return t ? getComputedStyle(t).backgroundColor : null; })()")
            check(tile == 'rgb(0, 85, 255)', 'the group\'s tile on the grid: %s' % tile)

            # --- opened on the grid, a tint of its colour over what it frames --------------
            async def pixel(x, y):
                clip = {'x': x - 1, 'y': y - 1, 'width': 3, 'height': 3, 'scale': 1}
                data = (await cmd('Page.captureScreenshot', {'format': 'png', 'clip': clip}, session))['result']['data']
                return list(Image.open(io.BytesIO(base64.b64decode(data))).convert('RGB').getpixel((1, 1)))

            async def square(row, column):
                """The middle of the square on the row of tile `row` and the column of tile `column`."""
                a = await middle(row)
                b = await middle(column)
                return await pixel(b[0], a[1]) if a and b else None

            await click(await middle("document.querySelector('#panel-matrix .matrix-group')"))
            await asyncio.sleep(0.3)
            OWN = [0, 85, 255]
            C_TILE = "document.querySelector('#panel-matrix .matrix-block[data-name=\"C\"]')"
            D_TILE = "document.querySelector('#panel-matrix .matrix-block[data-name=\"D\"]')"
            HEAD = "document.querySelector('#panel-matrix .matrix-group.is-open')"
            areas = await ev("[...document.querySelectorAll('#panel-matrix .matrix-area')].map((a) => a.style.getPropertyValue('--own'))")
            band = await ev("""(() => { const b = [...document.querySelectorAll('#panel-matrix .matrix-band')];
              return b.map((x) => [x.style.getPropertyValue('--own'), getComputedStyle(x).backgroundColor]); })()""")
            # The page, where nothing is: the row of D, down the column of a
            # sub-system folded up, between which nothing flows.
            ground = await square(D_TILE, TILE % q('Near'))
            inside = await square(D_TILE, C_TILE)
            on_band = await square(HEAD, C_TILE)
            corner = await ev(RECT % D_TILE)
            tile_px = await pixel(corner[0] + 6, corner[1] + 6) if corner else None
            tile_bg = rgb_of(await ev("getComputedStyle(%s).backgroundColor" % D_TILE))
            band_bg = rgb_of(band[0][1]) if band else None
            check(areas == ['#0055ff'] and band and all(b[0] == '#0055ff' for b in band) and len(band) == 2,
                  'the tint and the band of the open group: %s, %s' % (areas, band))
            check(near(inside, over(ground, OWN, 0.14)),
                  'an empty square inside the group: %s, where the page is %s' % (inside, ground))
            # The band: the colour mixed into the page's ground, then the tint
            # laid over it as over everything inside.
            sheet_ground = rgb_of(await ev("getComputedStyle(document.querySelector('#panel-matrix .matrix'))"
                                           ".getPropertyValue('--matrix-ground').trim()"))
            check(near(band_bg, over(sheet_ground, OWN, 0.10), 2) and near(on_band, over(band_bg, OWN, 0.14)),
                  'the band of the group: %s on the screen, %s its own, on %s' % (on_band, band_bg, sheet_ground))
            check(near(tile_px, tile_bg, 2) and not near(inside, ground, 6),
                  'a tile inside the group was tinted, or the square inside was not: %s for %s, %s and %s'
                  % (tile_px, tile_bg, inside, ground))
            # Its dashed frame in its colour, and its tile's edge.
            await click(await middle("document.querySelector('#panel-matrix')"))
            frame = await ev(FRAME % ('#0055ff', HEAD))
            check(frame and len(frame['strips']) == 4
                  and all(s['own'] == '#0055ff' and s['dashed'] and frame['want'] in s['drawn'] for s in frame['strips'])
                  and frame['tile'] == frame['want'],
                  'the open group\'s frame: %s' % frame)
            await click(await middle(HEAD))
            await asyncio.sleep(0.3)
            gone = await ev("document.querySelectorAll('#panel-matrix .matrix-area, #panel-matrix .matrix-band, "
                            "#panel-matrix .matrix-edge').length")
            check(gone == 0, 'folded again, the group left %s tints, bands and frames' % gone)
            await tab('build')

            errors = await ev('window.__errors')
            check(not errors, 'the page raised: %s' % errors)
        finally:
            await cmd('Target.closeTarget', {'targetId': target})

    for f in failures:
        print('FAIL', f)
    print('%d passed, %d failed' % (passed[0], len(failures)))
    return 1 if failures else 0


sys.exit(asyncio.run(main()))
