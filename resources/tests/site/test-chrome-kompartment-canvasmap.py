"""Kompartment's diagram on a big sub-system: what is drawn, how far out, and the map.

Only what is in view, or nearly, is in the document at a time, in the order
it was drawn; the rest is drawn and kept aside. The zoom goes below 25% only
where the diagram needs it to be seen whole, and the words go below 25%. While
some of the diagram is out of view, a map of all of it sits in the corner. See
kompartment/src/ui/graph.js (`_cull`) and kompartment/src/ui/canvasmap.js.

Checked with real presses, drags and the wheel, on a model of 140 blocks laid
out over 4,800 by 3,000:
  - fitted, it is all in the document, drawn without its words, and the map is
    not there, since there is nowhere else to go;
  - with influences shown for the selection only, no arrow is in the document
    while nothing is selected, and selecting a block brings in its arrows,
    and only those, in their places;
  - a drag on the empty canvas moves the view and keeps the selection, and the
    arrows shown for it; the middle button moves the view from on a block,
    and moves neither the block nor the selection; a click on the empty
    canvas clears the selection;
  - a press and a release on the empty canvas restyle almost nothing of the
    drawing, the closed hand being a rect put over the canvas for the pan;
  - just below 25% a line and its arrowhead put as much on the screen as just
    above it, the lines and outlines held at the weight they have at 25% and
    the arrowheads drawn in the diagram's units, and a picture taken out there
    has the lines and arrowheads of 100%;
  - at 100%, only the blocks near the view are in the document, in the order
    they were drawn, the words are back, and the map is there, as wide as the
    diagram is;
  - a pan brings in what comes into view, in its place;
  - a press on the map brings that place to the middle of the canvas, a drag of
    the view's mark moves the view with it, and the wheel over the map zooms
    about the middle of the view and nothing else;
  - × puts the map away, and Canvas ▸ Show map brings it back;
  - a block dragged draws again only the lines at it, and they are the lines a
    whole drawing gives;
  - a picture taken at 100% has every block and line in it, and no influence
    arrow the screen does not show;
  - the zoom out stops where the whole diagram fits twice over;
  - a block selected out of view is kept in the document;
  - and that the page raised nothing.

Serve the repository and start headless Chrome (the recipe is in README.md),
by default on ports 8765 and 9222; SITE_HTTP_PORT and SITE_CDP_PORT choose
others. Exit status is 0 when every check passes.
"""
import asyncio, base64, io, json, math, os, re, sys, urllib.request
import websockets
from PIL import Image

HTTP = int(os.environ.get('SITE_HTTP_PORT', '8765'))
CDP = int(os.environ.get('SITE_CDP_PORT', '9222'))
PAGE = 'http://127.0.0.1:%d/kompartment/index.html?model=four-compartment.json' % HTTP

ERRORS = """window.__errors = [];
addEventListener('error', e => window.__errors.push(String(e.message)));
addEventListener('unhandledrejection', e => window.__errors.push('rejected: ' + e.reason));"""

SIM = {'start_time': 0, 'end_time': 10, 'rtol': 1e-6, 'abstol': 1e-9}
ROWS, COLS = 10, 12


def spread_model():
    """A grid of compartments far apart, each row a chain, with expressions reading them."""
    comps, transfers, exprs, layout = [], [], [], {}
    for r in range(ROWS):
        for c in range(COLS):
            name = 'C%02d_%02d' % (r, c)
            comps.append({'name': name, 'initial': 1 if c == 0 else 0})
            layout[name] = {'x': c * 420, 'y': r * 320}
            if c:
                transfers.append({'name': 'T%02d_%02d' % (r, c), 'from': 'C%02d_%02d' % (r, c - 1),
                                  'to': name, 'rate': '0.1'})
    for i in range(20):
        r, c = divmod(i * 6, COLS)
        name = 'E%02d' % i
        exprs.append({'name': name, 'equation': 'C%02d_%02d + C%02d_%02d' % (r, c, (r + 1) % ROWS, c)})
        layout[name] = {'x': c * 420 + 200, 'y': r * 320 + 150}
    return {'name': 'spread', 'simulation': SIM, 'compartments': comps, 'transfers': transfers,
            'expressions': exprs, 'layout': layout}


MODEL = spread_model()
NODES = len(MODEL['compartments']) + len(MODEL['expressions'])
LINES = len(MODEL['transfers'])

BUTTON = "[...document.querySelectorAll('.canvas-bar button')].find((b) => b.getAttribute('aria-label') === %s)"
ITEM = "[...document.querySelectorAll('.menu-layer .menu-panel:last-child .menu-item')].find((b) => b.textContent.replace('\\u2713', '').trim().startsWith(%s))"
# The diagram itself, caught by the module the page loaded (same address, same module).
CATCH = """(async () => {
  const m = await import('/kompartment/src/ui/graph.js');
  const P = m.GraphEditor.prototype;
  if (!P.__caught) { const was = P._applyView;
    P._applyView = function (...a) { window.__graph = this; return was.apply(this, a); }; P.__caught = true; }
  return true; })()"""
G = 'window.__graph'
# What is in the document, and whether it is in the order drawn.
IN_DOC = """(() => { const g = %s; const ins = [...g.nodeLayer.children];
  const order = g._els('node').filter((el) => el.isConnected);
  return { n: ins.length, ordered: ins.length === order.length && ins.every((el, i) => el === order[i]),
    names: ins.map((el) => el.dataset.name) }; })()""" % G
# The model point at the middle of the canvas.
MIDDLE = """(() => { const g = %s; const s = g._size; return [(s.w / 2 - g.camera.x) / g.camera.k, (s.h / 2 - g.camera.y) / g.camera.k]; })()""" % G
MAP = "document.querySelector('.canvas-map')"
# The lines, all of them, as drawn, in a form that does not depend on the order
# a class was put on in: every one put into the document for the asking.
EDGES = """(() => { const g = %s;
  const canon = (el) => `<${el.tagName} ${[...el.attributes].map((a) => `${a.name}=${a.name === 'class'
    ? a.value.split(/\\s+/).filter(Boolean).sort().join(' ') : a.value}`).sort().join(' ')}>`
    + [...el.childNodes].map((c) => (c.nodeType === 1 ? canon(c) : c.textContent)).join('') + `</${el.tagName}>`;
  const back = g._showEverything();
  try { return g._els('edge').map(canon).join('\\n'); } finally { back(); } })()""" % G
# Where a line's point is on the screen.
TIP = """(() => { const g = %s; const line = g.edgeLayer.querySelector('[data-edge=%%s] .gedge-line');
  const p = line.getPointAtLength(line.getTotalLength()); const m = line.getScreenCTM();
  return [m.a * p.x + m.c * p.y + m.e, m.b * p.x + m.d * p.y + m.f]; })()""" % G
# How wide a line and an outline are on the screen, and how the arrowheads are sized.
WEIGHTS = """(() => { const g = %s; const k = g.camera.k;
  const screen = (el) => { const cs = getComputedStyle(el); const w = parseFloat(cs.strokeWidth);
    return cs.vectorEffect === 'non-scaling-stroke' ? w : w * k; };
  const m = g.defs.querySelector('#arrow');
  return { k, line: screen(g.edgeLayer.querySelector('.gedge-line')), outline: screen(g.nodeLayer.querySelector('.gnode-body')),
    arrow: [m.getAttribute('markerUnits'), m.getAttribute('markerWidth')], far: g.root.classList.contains('is-far') }; })()""" % G
# The picture's text, taken where the diagram is.
PICTURE_TEXT = """(async () => { const g = %s;
  const made = URL.createObjectURL; const click = HTMLAnchorElement.prototype.click; let blob = null;
  URL.createObjectURL = (b) => { blob = b; return made.call(URL, b); };
  HTMLAnchorElement.prototype.click = function () {};
  try { await g.savePicture('svg'); } finally { URL.createObjectURL = made; HTMLAnchorElement.prototype.click = click; }
  return blob.text(); })()""" % G
PICTURE = """(async () => { const g = %s;
  const made = URL.createObjectURL; const click = HTMLAnchorElement.prototype.click; let blob = null;
  URL.createObjectURL = (b) => { blob = b; return made.call(URL, b); };
  HTMLAnchorElement.prototype.click = function () {};
  try { await g.savePicture('svg'); } finally { URL.createObjectURL = made; HTMLAnchorElement.prototype.click = click; }
  const text = await blob.text();
  return { names: (text.match(/data-name="/g) ?? []).length, lines: (text.match(/data-edge="/g) ?? []).length,
    arrows: (text.match(/data-influence="/g) ?? []).length, far: text.includes('>C09_11<') }; })()""" % G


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

        async def mouse(kind, x, y, buttons=0, clicks=1, button='left'):
            # A move with a button held says which, as a real mouse's does:
            # sent as `none`, Chrome takes it for a hover and the pointer
            # capture a drag asked for is never given.
            await cmd('Input.dispatchMouseEvent', {'type': kind, 'x': x, 'y': y,
                      'button': button if kind != 'mouseMoved' or buttons else 'none',
                      'buttons': buttons, 'clickCount': clicks}, session)

        async def centre(expression):
            return await ev("""(() => { const e = %s; if (!e) return null; e.scrollIntoView({ block: 'nearest' });
              const b = e.getBoundingClientRect(); return [b.x + b.width / 2, b.y + b.height / 2]; })()""" % expression)

        async def click(expression):
            xy = await centre(expression)
            if not xy:
                raise AssertionError('nothing to click: ' + expression[:80])
            await mouse('mouseMoved', *xy)
            await mouse('mousePressed', *xy, 1)
            await mouse('mouseReleased', *xy, 0)
            await asyncio.sleep(0.3)

        async def drag(start, end, steps=10, before_release=None):
            await mouse('mouseMoved', *start)
            await mouse('mousePressed', *start, 1)
            for i in range(1, steps + 1):
                await mouse('mouseMoved', start[0] + (end[0] - start[0]) * i / steps,
                            start[1] + (end[1] - start[1]) * i / steps, 1)
                await asyncio.sleep(0.02)
            out = await before_release() if before_release else None
            await mouse('mouseReleased', *end, 0)
            await asyncio.sleep(0.4)
            return out

        async def right_click_canvas():
            x, y = await ev("""(() => { const r = document.querySelector('.graph-svg').getBoundingClientRect();
              for (let y = r.bottom - 30; y > r.y + 60; y -= 11) for (let x = r.x + 30; x < r.x + r.width / 2; x += 13)
                if (document.elementFromPoint(x, y) === document.querySelector('.graph-svg')) return [x, y];
              return [r.x + 30, r.bottom - 30]; })()""")
            await mouse('mouseMoved', x, y)
            await mouse('mousePressed', x, y, 2, 1, 'right')
            await mouse('mouseReleased', x, y, 0, 1, 'right')
            await asyncio.sleep(0.3)

        async def empty_spot():
            return await ev("""(() => { const svg = document.querySelector('.graph-svg'); const r = svg.getBoundingClientRect();
              for (let y = r.y + r.height / 2; y < r.bottom - 40; y += 11) for (let x = r.x + 60; x < r.x + r.width / 2; x += 13)
                if (document.elementFromPoint(x, y) === svg) return [x, y];
              return null; })()""")

        async def tab(name):
            await ev("document.querySelector('.tab[data-tab=\"%s\"]').click()" % name)
            await asyncio.sleep(0.4)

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
            await asyncio.sleep(0.8)
            await tab('build')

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
        await ev("localStorage.removeItem('kompartment.canvasMap'), true")
        await ev(CATCH)
        await load_model(MODEL)

        # --- fitted: all of it, without its words, and no map ---------------------------------
        await click(BUTTON % json.dumps('Fit to view'))
        await asyncio.sleep(0.3)
        fitted = await ev("""(() => { const g = %s; const word = g.nodeLayer.querySelector('.gnode-name');
          return { k: g.camera.k, far: g.root.classList.contains('is-far'), words: getComputedStyle(word).display,
            nodes: g.nodeLayer.children.length, label: document.querySelector('.canvas-bar-level').textContent,
            map: %s.hidden }; })()""" % (G, MAP))
        check(fitted['k'] < 0.25 and fitted['far'] and fitted['words'] == 'none' and fitted['nodes'] == NODES
              and fitted['map'] and fitted['label'] == '%d%%' % round(fitted['k'] * 100),
              'fitted: %s' % fitted)

        # --- influences for the selection only: in the document only when chosen ------------------
        # Every arrow is drawn and kept; those no block selected chooses stay
        # out of the document, where hidden they still cost every zoom.
        ARROWS = """(() => { const g = %s; const all = g._els('edge').filter((el) => el.dataset.influence);
          const inDoc = [...g.edgeLayer.children]; const order = g._els('edge').filter((el) => el.isConnected);
          return { drawn: all.length, shown: all.filter((el) => el.isConnected).map((el) => el.dataset.influence),
            touching: all.filter((el) => el.dataset.influence.split('->').includes('E09')).length,
            chosen: all.filter((el) => el.isConnected).every((el) => el.classList.contains('is-chosen')),
            ordered: inDoc.length === order.length && inDoc.every((el, i) => el === order[i]) }; })()""" % G
        unchosen = await ev(ARROWS)
        await ev("%s.setSelection({ kind: 'expression', name: 'E09' }, ['E09']), true" % G)
        await asyncio.sleep(0.3)
        chosen = await ev(ARROWS)
        await ev("%s.setSelection(null, []), true" % G)
        await asyncio.sleep(0.3)
        cleared = await ev(ARROWS)
        check(unchosen['drawn'] >= 20 and not unchosen['shown'] and chosen['touching'] >= 1
              and len(chosen['shown']) == chosen['touching'] and all('E09' in a.split('->') for a in chosen['shown'])
              and chosen['chosen'] and chosen['ordered'] and not cleared['shown'],
              'influence arrows in the document: nothing selected %s, E09 selected %s, cleared %s'
              % (unchosen, chosen, cleared))

        # --- a pan keeps the selection, and the arrows shown for it ----------------------------------
        # Following a selected block's influence arrow to its far end takes a
        # pan, and a pan that cleared the selection took the arrows with it.
        SEL = """(() => { const g = %s; return { picked: [...g.picked], cam: [g.camera.x, g.camera.y],
          shown: g._els('edge').filter((el) => el.dataset.influence && el.isConnected).length }; })()""" % G
        await ev("%s.setSelection({ kind: 'expression', name: 'E09' }, ['E09']), true" % G)
        await asyncio.sleep(0.3)
        before = await ev(SEL)
        spot = await empty_spot()
        await drag(spot, [spot[0] + 60, spot[1] + 30], steps=6)
        dragged = await ev(SEL)
        moved = [dragged['cam'][0] - before['cam'][0], dragged['cam'][1] - before['cam'][1]]
        check(before['shown'] >= 1 and dragged['picked'] == ['E09'] and dragged['shown'] == before['shown']
              and abs(moved[0] - 60) < 1 and abs(moved[1] - 30) < 1,
              'a drag on the empty canvas: before %s, after %s, the view moved %s' % (before, dragged, moved))
        # The middle button, pressed on a block: the view moves, the block
        # does not, and the selection is what it was.
        on = await ev("""(() => { const g = %s; const svg = g.root.getBoundingClientRect();
          for (const el of g.nodeLayer.querySelectorAll('.gnode')) { const r = el.querySelector('.gnode-body').getBoundingClientRect();
            const x = r.x + r.width / 2, y = r.y + r.height / 2;
            if (x > svg.x + 80 && x < svg.right - 80 && y > svg.y + 90 && y < svg.bottom - 60
                && document.elementFromPoint(x, y)?.closest('.gnode') === el && el.dataset.name !== 'E09')
              return { name: el.dataset.name, at: [x, y] }; }
          return null; })()""" % G)
        place = "(() => { const p = %s.project.layout[%s]; return p ? [p.x, p.y] : null; })()"
        was = await ev(place % (G, json.dumps(on['name']))) if on else None
        if on:
            await mouse('mouseMoved', *on['at'])
            await mouse('mousePressed', *on['at'], 4, 1, 'middle')
            for i in range(1, 7):
                await mouse('mouseMoved', on['at'][0] - 8 * i, on['at'][1] - 4 * i, 4, 1, 'middle')
                await asyncio.sleep(0.02)
            await mouse('mouseReleased', on['at'][0] - 48, on['at'][1] - 24, 0, 1, 'middle')
            await asyncio.sleep(0.3)
        middled = await ev(SEL)
        now = await ev(place % (G, json.dumps(on['name']))) if on else None
        moved = [middled['cam'][0] - dragged['cam'][0], middled['cam'][1] - dragged['cam'][1]]
        check(on and was == now and middled['picked'] == ['E09'] and middled['shown'] == before['shown']
              and abs(moved[0] + 48) < 1 and abs(moved[1] + 24) < 1,
              'the middle button on %s: it went from %s to %s, the view moved %s, selected %s'
              % (on and on['name'], was, now, moved, middled['picked']))
        # A click on the empty canvas clears it, and the arrows go.
        spot = await empty_spot()
        await mouse('mouseMoved', *spot)
        await mouse('mousePressed', *spot, 1)
        await mouse('mouseReleased', *spot, 0)
        await asyncio.sleep(0.3)
        clicked = await ev(SEL)
        check(clicked['picked'] == [] and clicked['shown'] == 0, 'a click on the empty canvas: %s' % clicked)

        # --- a pan's press and release restyle almost nothing ----------------------------------------
        # The closed hand is a rect over the canvas for the length of the pan.
        # It was a class on the canvas, and the cursor is inherited: every
        # element of the drawing was restyled at the press and again at the
        # release, a tenth of a second each on a sub-system of 37,000.
        async def styled_by(gesture):
            await cmd('Tracing.start', {'transferMode': 'ReportEvents', 'traceConfig': {
                'includedCategories': ['devtools.timeline', 'disabled-by-default-devtools.timeline']}}, session)
            out = await gesture()
            counter[0] += 1
            await bws.send(json.dumps({'id': counter[0], 'method': 'Tracing.end', 'params': {}, 'sessionId': session}))
            events = []
            while True:
                m = json.loads(await bws.recv())
                if m.get('method') == 'Tracing.dataCollected':
                    events.extend(m['params']['value'])
                elif m.get('method') == 'Tracing.tracingComplete':
                    break
            return out, sum((e.get('args') or {}).get('elementCount') or 0 for e in events if e.get('name') == 'UpdateLayoutTree')

        drawing = await ev("%s.root.querySelectorAll('*').length" % G)
        spot = await empty_spot()

        async def press_and_release():
            await mouse('mouseMoved', *spot)
            await mouse('mousePressed', *spot, 1)
            await asyncio.sleep(0.15)
            during = await ev("""(() => { const shield = document.querySelector('.graph-svg > .gshield.is-pan');
              return { over: !!shield && document.elementFromPoint(%r, %r) === shield,
                cursor: shield ? getComputedStyle(shield).cursor : null }; })()""" % tuple(spot))
            await mouse('mouseReleased', *spot, 0)
            await asyncio.sleep(0.25)
            during['after'] = await ev("!!document.querySelector('.graph-svg > .gshield.is-pan')")
            return during
        during, restyled = await styled_by(press_and_release)
        check(spot and during['over'] and during['cursor'] == 'grabbing' and not during['after'],
              'the closed hand over the canvas during a press: %s' % during)
        check(restyled < drawing / 10,
              'a press and a release on the canvas restyled %d elements of a drawing of %d' % (restyled, drawing))

        # --- below 25%: as heavy as at 25%, and the arrowheads smaller with the blocks -----------
        # The ink a line and its point put in a box round the point: the screen
        # less the same box with the lines put away, so the blocks and the grid
        # cancel. Just above 25% and just below it, about the same; with the
        # lines their whole width in pixels below 25%, and the arrowheads sized
        # by them, it was several times as much.
        async def ink(edge):
            tip = await ev(TIP % json.dumps(edge))
            clip = {'x': tip[0] - 12, 'y': tip[1] - 12, 'width': 24, 'height': 24, 'scale': 1}

            async def shot():
                data = (await cmd('Page.captureScreenshot', {'format': 'png', 'clip': clip}, session))['result']['data']
                return Image.open(io.BytesIO(base64.b64decode(data))).convert('RGB')
            drawn = await shot()
            await ev("(%s.edgeLayer.style.visibility = 'hidden', true)" % G)
            await asyncio.sleep(0.2)
            ground = await shot()
            await ev("(%s.edgeLayer.style.visibility = '', true)" % G)
            await asyncio.sleep(0.2)
            return sum(max(abs(a - b) for a, b in zip(p, q)) for p, q in zip(drawn.getdata(), ground.getdata()))

        weights = {}
        inks = {}
        for z in (0.26, 0.24):
            await ev("(() => { const g = %s; g.zoomTo(%r); g.centreOn('C04_06'); return true; })()" % (G, z))
            await asyncio.sleep(0.4)
            weights[z] = await ev(WEIGHTS)
            inks[z] = await ink('T04_06')
        above, below = weights[0.26], weights[0.24]
        check(not above['far'] and below['far'] and abs(below['line'] - 0.45) < 1e-6 and abs(below['outline'] - 0.375) < 1e-6
              and 0.9 < below['line'] / above['line'] <= 1 and 0.9 < below['outline'] / above['outline'] <= 1,
              'the weights either side of 25%%: %s, then %s' % (above, below))
        check(above['arrow'] == [None, '6'] and below['arrow'] == ['userSpaceOnUse', '10.8'],
              'the arrowheads either side of 25%%: %s, then %s' % (above['arrow'], below['arrow']))
        check(inks[0.26] > 0 and 0.6 < inks[0.24] / inks[0.26] < 1.4,
              'a line and its point put %s on the screen at 26%% and %s at 24%%' % (inks[0.26], inks[0.24]))
        # A picture taken out there is of the diagram at 100%: the lines and
        # outlines their own widths, the arrowheads sized by their lines, and
        # no width a program reading the file would not take.
        text = await ev(PICTURE_TEXT)
        after = await ev(WEIGHTS)
        check('stroke-width:1.8px' in text and 'stroke-width:1.5px' in text and 'userSpaceOnUse' not in text
              and 'calc(' not in text and 'markerWidth="6"' in text,
              'a picture taken at 24%%: widths %s, markerUnits %s, calc %s'
              % (sorted(set(re.findall(r'stroke-width:([^;"]+)', text)))[:8],
                 'userSpaceOnUse' in text, 'calc(' in text))
        check(after['far'] and after['arrow'] == ['userSpaceOnUse', '10.8'] and abs(after['line'] - 0.45) < 1e-6,
              'after the picture the diagram is not as it was: %s' % after)

        # --- at 100%: what is near the view, in order, words back, and the map ----------------
        await click(BUTTON % json.dumps('Back to 100%'))
        await asyncio.sleep(0.4)
        near = await ev("""(() => { const g = %s; const s = g._size; const k = g.camera.k;
          const view = { x0: -g.camera.x / k, y0: -g.camera.y / k, x1: (s.w - g.camera.x) / k, y1: (s.h - g.camera.y) / k };
          // Leaving aside what is never taken out: the one node Tab lands on.
          const far = [...g.nodeLayer.children].filter((el) => !g._pins?.has(el)).filter((el) => { const n = g._nodes().find((m) => m.name === el.dataset.name);
            return n.x > view.x1 + s.w * 0.7 || n.x + n.w < view.x0 - s.w * 0.7 || n.y > view.y1 + s.h * 0.7 || n.y + n.h < view.y0 - s.h * 0.7; });
          const m = %s.getBoundingClientRect();
          return { k, far: g.root.classList.contains('is-far'), words: getComputedStyle(g.nodeLayer.querySelector('.gnode-name')).display,
            tooFar: far.map((el) => el.dataset.name), map: !%s.hidden, w: m.width, h: m.height }; })()""" % (G, MAP, MAP))
        doc = await ev(IN_DOC)
        check(abs(near['k'] - 1) < 1e-9 and not near['far'] and near['words'] != 'none' and 0 < doc['n'] < NODES
              and doc['ordered'] and not near['tooFar'],
              'at 100%%: %s, in the document %d of %d, in order %s' % (near, doc['n'], NODES, doc['ordered']))
        check(near['map'] and near['w'] > near['h'], 'the map at 100%%: %s' % near)

        # --- a pan brings in what comes into view, in its place --------------------------------
        # Twice, since what is out of view stays in the document out to three
        # fifths of the view's size beyond it, so that a short pan moves nothing.
        before = set(doc['names'])
        cam0 = await ev(G + '.camera')
        spots = []
        for _ in range(2):
            spot = await empty_spot()
            spots.append(spot)
            if spot:
                await drag(spot, [spot[0] - 500, spot[1] - 250], steps=12)
        cam1 = await ev(G + '.camera')
        doc = await ev(IN_DOC)
        came = set(doc['names']) - before
        check(all(spots) and came and doc['ordered'], 'panned from %s: %d came in, in order %s; camera %s -> %s'
              % (spots, len(came), doc['ordered'], cam0, cam1))

        # --- the map: a press, a drag of the view's mark, the wheel -----------------------------
        pressed = await ev("""(() => { const g = %s; const r = g.map.canvas.getBoundingClientRect(); const { scale, ox, oy } = g.map.at;
          const x = r.x + r.width * 0.85, y = r.y + r.height * 0.85;
          return { at: [x, y], want: [(x - r.x - ox) / scale, (y - r.y - oy) / scale] }; })()""" % G)
        await mouse('mouseMoved', *pressed['at'])
        await mouse('mousePressed', *pressed['at'], 1)
        await mouse('mouseReleased', *pressed['at'], 0)
        await asyncio.sleep(0.3)
        mid = await ev(MIDDLE)
        check(math.dist(mid, pressed['want']) < 1, 'a press on the map: the middle is %s, wanted %s' % (mid, pressed['want']))

        mark = await ev("""(() => { const g = %s; const r = g.map.canvas.getBoundingClientRect(); const { scale, ox, oy } = g.map.at;
          const s = g._size, k = g.camera.k; const cx = (s.w / 2 - g.camera.x) / k, cy = (s.h / 2 - g.camera.y) / k;
          return { at: [r.x + ox + cx * scale, r.y + oy + cy * scale], scale }; })()""" % G)
        was = await ev(MIDDLE)
        await drag(mark['at'], [mark['at'][0] + 15, mark['at'][1] + 10], steps=6)
        now = await ev(MIDDLE)
        moved = [now[0] - was[0], now[1] - was[1]]
        check(abs(moved[0] - 15 / mark['scale']) < 1.5 and abs(moved[1] - 10 / mark['scale']) < 1.5,
              'a drag of the view on the map moved the middle by %s, wanted %s' % (moved, [15 / mark['scale'], 10 / mark['scale']]))

        seen = """(() => { const g = %s; const s = g._seen(); return [(s.w / 2 - g.camera.x) / g.camera.k, (s.top + s.h / 2 - g.camera.y) / g.camera.k]; })()""" % G
        k0 = await ev(G + '.camera.k')
        held = await ev(seen)
        m = await centre(MAP)
        await cmd('Input.dispatchMouseEvent', {'type': 'mouseWheel', 'x': m[0], 'y': m[1], 'deltaX': 0, 'deltaY': -100}, session)
        await asyncio.sleep(0.3)
        k1 = await ev(G + '.camera.k')
        kept = await ev(seen)
        check(abs(k1 / k0 - math.exp(0.15)) < 0.01 and math.dist(held, kept) < 1 and await ev('scrollY') == 0,
              'the wheel over the map: zoom %s -> %s (wanted x%.3f), middle %s -> %s' % (k0, k1, math.exp(0.15), held, kept))

        # --- put away, and back ----------------------------------------------------------------
        await click(MAP + ".querySelector('.canvas-map-close')")
        away = [await ev(MAP + '.hidden'), await ev("localStorage.getItem('kompartment.canvasMap')")]
        await right_click_canvas()
        await click(ITEM % json.dumps('Canvas'))
        await click(ITEM % json.dumps('Show map'))
        await ev("document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })), true")
        await asyncio.sleep(0.3)
        back = [await ev(MAP + '.hidden'), await ev("localStorage.getItem('kompartment.canvasMap')")]
        check(away == [True, 'off'] and back == [False, 'on'], 'put away %s, then brought back %s' % (away, back))

        # --- a block dragged draws again only its own lines, as a whole drawing would ---------------
        # One that E09 reads, so that its influence arrows are drawn again too.
        await ev("(() => { const g = %s; g.zoomTo(1); g.centreOn('C04_06'); return true; })()" % G)
        await asyncio.sleep(0.3)
        block = await centre(G + "._nodeEl('C04_06').querySelector('.gnode-body')")

        async def compare():
            some = await ev(EDGES)
            whole = await ev("(() => { %s._redrawEdges(); return true; })()" % G) and await ev(EDGES)
            return some, whole
        some, whole = await drag([block[0] - 30, block[1]], [block[0] + 50, block[1] + 40], steps=8, before_release=compare)
        check(some == whole and some.count('data-edge=') == LINES,
              'the lines drawn again during a drag differ from a whole drawing (%d and %d lines)'
              % (some.count('data-edge='), whole.count('data-edge=')))
        moved = await ev("(() => { const p = %s.project.layout['C04_06']; return [p.x, p.y]; })()" % G)
        check(moved != [6 * 420, 4 * 320], 'the block was not put down where it was dragged: %s' % moved)

        # --- a picture at 100% is of all of it -----------------------------------------------------
        spot = await empty_spot()
        await mouse('mouseMoved', *spot)
        await mouse('mousePressed', *spot, 1)
        await mouse('mouseReleased', *spot, 0)
        await asyncio.sleep(0.3)
        picture = await ev(PICTURE)
        check(picture['names'] == NODES and picture['lines'] == LINES and picture['arrows'] == 0 and picture['far'],
              'the picture: %s (wanted %d blocks, %d lines, no arrows)' % (picture, NODES, LINES))

        # --- out as far as the diagram needs, and no further ---------------------------------------
        for _ in range(30):
            await ev(BUTTON % json.dumps('Zoom out') + '.click()')
        await asyncio.sleep(0.3)
        floor = await ev("""(() => { const g = %s; const fit = g._fitZoom(g._extentNow(), g._size);
          return { k: g.camera.k, want: Math.min(0.25, fit / 2) }; })()""" % G)
        check(abs(floor['k'] / floor['want'] - 1) < 1e-9, 'the zoom out stopped at %s' % floor)

        # --- a block selected out of view stays in the document --------------------------------------
        await ev("(() => { const g = %s; g.zoomTo(1); g.centreOn('C00_00'); return true; })()" % G)
        await asyncio.sleep(0.2)
        out = await ev("!%s._nodeEl('C09_11').isConnected" % G)
        await ev("%s.setSelection({ kind: 'compartment', name: 'C09_11' }, ['C09_11']), true" % G)
        kept = await ev("%s._nodeEl('C09_11').isConnected" % G)
        check(out and kept, 'a block selected out of view: out before %s, in after %s' % (out, kept))

        errors = await ev('window.__errors')
        check(not errors, 'the page raised: %s' % errors)

        await ev("localStorage.removeItem('kompartment.canvasMap'), true")
        await cmd('Target.closeTarget', {'targetId': target})
        total = passed[0] + len(failures)
        for f in failures:
            print('FAIL', f)
        print('%d/%d checks passed' % (passed[0], total))
        return 1 if failures else 0


sys.exit(asyncio.run(main()))
