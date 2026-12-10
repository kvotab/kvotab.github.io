"""Kompartment: the last run shown on the diagram and on the transfer grid.

Results, on the bar over the diagram and beside the grid's zoom, shows the run
on the model: each block that holds some of one nuclide filled by how much it
holds at one of the run's output times, with the amount under its name, and
each transfer drawn as wide as what it carries -- on the grid, its square
coloured. A strip over the foot of the diagram, and one under the grid's zoom,
moves the time, plays it, and chooses the nuclide and the scale; the two views
share all of it. See kompartment/src/ui/holdings.js, holdingsbar.js and
`heldAndCarried` in kompartment/src/sim/flows.js.

Checked with real presses and keys, on the bundled biosphere model, whose
numbers at the start are the file's own:
  - nothing is shown until it is asked for; asked for with no run, the strip
    says so and its controls are off;
  - after a run the strip opens at the last output time on the nuclide with
    the most to begin with, the four compartments are filled and say an amount
    in Bq, every other block is left as it was, and the four transfers have a
    weight between the least and the most;
  - at the first output time the repository holds what the model file starts
    it with and is the deepest colour of the theme's ramp, the well holds
    nothing and is the palest, the release is the heaviest line and the
    flushing the lightest; the keys read to the most held and carried over the
    run, six decades down;
  - Home, End and the arrow keys move the slider over the output times, a
    press on its track takes it there, and a step redraws nothing: the block's
    element is the one that was there;
  - the play button plays from the first time when it is at the last, a second
    press pauses it, and a key on the slider takes the time over;
  - another nuclide brings its own numbers and its own keys; the linear scale
    reads from nothing and is remembered by the browser;
  - Fit, with the strip up, leaves every block clear of it;
  - the grid has a strip of its own saying the same time and nuclide, its
    tiles say what the diagram's blocks say, its transfers are coloured with
    their flux in Bq/year, and a step there is the diagram's step too;
  - the slider of each strip, and the one in Where it goes, takes its thumb
    to both ends of its track: at its least and its most the thumb's edge is
    at the track's end, read off a picture of the slider;
  - an edit leaves the picture, with a line saying it is out of date and what
    changed; a new run clears the line and stays at the same time;
  - closing the strip puts every block, line and tile back as the model has
    them, on both views; the canvas menu's Show brings it back; and a reload
    opens with it put away;
  - blocks that state mol, in a model whose decay unit is Bq, say mol on the
    diagram, on the grid, in the keys and in Where it goes, as the run's own
    series say; blocks in more than one unit say their numbers bare, and the
    keys and Where it goes say they are in mixed units;
  - and that the page raised nothing.

Serve the repository and start headless Chrome (the recipe is in README.md),
by default on ports 8765 and 9222; SITE_HTTP_PORT and SITE_CDP_PORT choose
others. Exit status is 0 when every check passes.
"""
import asyncio, json, os, re, sys, urllib.request
import websockets

HERE = os.path.dirname(os.path.abspath(__file__))
HTTP = int(os.environ.get('SITE_HTTP_PORT', '8765'))
CDP = int(os.environ.get('SITE_CDP_PORT', '9222'))
PAGE = 'http://127.0.0.1:%d/kompartment/index.html?model=biosphere.json' % HTTP
MODEL = json.load(open(os.path.normpath(os.path.join(HERE, '..', '..', '..', 'kompartment', 'examples', 'biosphere.json'))))

ERRORS = """window.__errors = [];
addEventListener('error', e => window.__errors.push(String(e.message)));
addEventListener('unhandledrejection', e => window.__errors.push('rejected: ' + e.reason));"""

BUTTON = "[...document.querySelectorAll('.canvas-bar button')].find((b) => b.getAttribute('aria-label') === %s)"
ITEM = "[...document.querySelectorAll('.menu-layer .menu-panel:last-child .menu-item')].find((b) => b.textContent.replace('\\u2713', '').trim().startsWith(%s))"
RESULTS = BUTTON % json.dumps('Show the run on the diagram')

# How far the thumb of a slider stands from each end of its track, in CSS pixels, read off a
# picture of the slider: the browser draws one, and nothing of the drawing can be asked of the
# page. The picture is decoded by the browser itself. It is taken with the thumb at one end, so
# the middle column of the picture crosses the track alone, and what is drawn above and below
# the track is the thumb.
ENDS = """(async (png, cssWidth, end) => {
  const bytes = Uint8Array.from(atob(png), (c) => c.charCodeAt(0));
  const picture = await createImageBitmap(new Blob([bytes], { type: 'image/png' }));
  const g = new OffscreenCanvas(picture.width, picture.height).getContext('2d');
  g.drawImage(picture, 0, 0);
  const { data, width: W, height: H } = g.getImageData(0, 0, picture.width, picture.height);
  const at = 4 * (H >> 1) * W;
  const ground = [data[at], data[at + 1], data[at + 2]];
  const drawn = (x, y) => { const i = 4 * (y * W + x);
    return Math.max(Math.abs(data[i] - ground[0]), Math.abs(data[i + 1] - ground[1]), Math.abs(data[i + 2] - ground[2])) > 6; };
  const track = [];
  for (let y = 0; y < H; y++) if (drawn(W >> 1, y)) track.push(y);
  if (!track.length) return null;
  const top = track[0], foot = track[track.length - 1];
  const thumb = [];
  for (let y = 0; y < H; y++) {
    if (y >= top && y <= foot) continue;
    for (let x = 0; x < W; x++) if (drawn(x, y)) { thumb.push(y); break; }
  }
  const chord = [];
  for (let x = 0; x < W; x++) if (drawn(x, top - 1)) chord.push(x);
  if (!thumb.length || !chord.length) return null;
  const centre = (chord[0] + chord[chord.length - 1] + 1) / 2;
  const radius = (thumb[thumb.length - 1] - thumb[0] + 1) / 2;
  const line = (top + foot) >> 1;
  let left = 0;
  while (left < W && !drawn(left, line)) left++;
  let right = W - 1;
  while (right >= 0 && !drawn(right, line)) right--;
  const k = W / cssWidth;
  return (end === 'min' ? centre - radius - left : right + 1 - centre - radius) / k;
})"""


def flush(gaps):
    """Whether the thumb stood at the ends of its slider's track, by `ends`: within a pixel and a half of each."""
    return bool(gaps) and all(g is not None and abs(g) <= 1.5 for g in gaps)
ON_DIAGRAM = "document.querySelector('#graph .holdings-bar')"
ON_GRID = "document.querySelector('#panel-matrix .holdings-bar')"

# A strip: what its controls are at and what it says.
STRIP = """JSON.stringify((() => {
  const strip = %s;
  if (!strip) return null;
  const q = (s) => strip.querySelector(s);
  const said = (e) => (e.hidden ? null : e.textContent);
  return {
    hidden: strip.hidden,
    off: [q('.holdings-play'), q('.holdings-time'), q('.holdings-family'), q('.holdings-scale')].map((e) => e.disabled),
    k: Number(q('.holdings-time').value), max: Number(q('.holdings-time').max), when: said(q('.holdings-when')),
    family: q('.holdings-family').value, families: [...q('.holdings-family').options].map((o) => o.value),
    scale: q('.holdings-scale').value,
    playing: q('.holdings-play').dataset.playing, glyph: q('.holdings-play').textContent,
    keys: [...strip.querySelectorAll('.holdings-key')].map((key) => (key.hidden || q('.holdings-row:not(.holdings-controls):not(.holdings-end)').hidden
      ? null : [...key.querySelectorAll('.holdings-number')].map((n) => n.textContent))),
    note: q('.holdings-note').hidden ? null : [q('.holdings-note').className.replace('holdings-note', '').trim(), q('.holdings-note').textContent],
    box: (() => { const r = strip.getBoundingClientRect(); return [r.x, r.y, r.width, r.height]; })(),
  };
})())"""

# The diagram: each block's fill, ink and second line, and each line's weight.
DIAGRAM = """JSON.stringify({
  nodes: Object.fromEntries([...document.querySelectorAll('.graph-nodes .gnode')].map((n) => {
    const r = n.getBoundingClientRect();
    return [n.dataset.name, { fill: n.querySelector('.gnode-body').style.fill, ink: n.querySelector('.gnode-name').style.fill,
      sub: n.querySelector('.gnode-sub')?.textContent ?? null, bottom: r.bottom }]; })),
  lines: Object.fromEntries([...document.querySelectorAll('.gedge[data-edge]')].filter((e) => !e.dataset.influence)
    .map((e) => [e.dataset.edge, e.querySelector('.gedge-line')?.style.getPropertyValue('--edge-own-width') ?? ''])),
  arrows: [...document.querySelectorAll('.gedge[data-influence] .gedge-line')].map((e) => e.style.getPropertyValue('--edge-own-width')),
  pressed: (%s)?.getAttribute('aria-pressed'),
  ramp: [1, 2, 3, 4, 5].map((i) => getComputedStyle(document.documentElement).getPropertyValue('--held-' + i).trim()),
})""" % RESULTS

# The grid: each tile's fill and what it says it holds, each transfer's fill and flux.
GRID = """JSON.stringify({
  pressed: document.querySelector('#panel-matrix .matrix-run')?.getAttribute('aria-pressed'),
  tiles: Object.fromEntries([...document.querySelectorAll('#panel-matrix button.matrix-block[data-name]')].map((t) => [t.dataset.name,
    { fill: t.style.backgroundColor, held: t.querySelector('.matrix-held, .matrix-system-held')?.textContent ?? null }])),
  flows: Object.fromEntries([...document.querySelectorAll('#panel-matrix button.matrix-flow[data-name]')].map((t) => [t.dataset.name,
    { fill: t.style.backgroundColor, rate: t.querySelector('.matrix-rate')?.textContent ?? null }])),
})"""

COMPARTMENTS = ['Repository', 'Geosphere', 'Soil', 'Well']
LINES = ['Release', 'Migration', 'Leaching', 'Flushing']


def rgb(hex_colour):
    """A stylesheet's #rrggbb as the browser writes an inline colour."""
    h = hex_colour.lstrip('#')
    return 'rgb(%d, %d, %d)' % tuple(int(h[i:i + 2], 16) for i in (0, 2, 4))


def amount(text):
    """The number of `8e13 Bq`, `≤ 320` or `3.2e8 Bq/year`."""
    return float(text.replace('≤', '').split()[0])


def near(a, b, tol=2e-3):
    return abs(a - b) <= tol * max(abs(a), abs(b), 1e-300)


def boxes(units):
    """Two boxes and two nuclides that do not decay, A handing on to B, in a model whose decay unit is Bq: `units`
    what each box states it holds, None for none."""
    return {
        'name': 'Units',
        'nuclides': ['N1', 'N2'],
        'half_lives': {'N1': 'stable', 'N2': 'stable'},
        'simulation': {'start_time': 0, 'end_time': 10, 'output_points': 21, 'spacing': 'linear', 'solver': 'ndf',
                       'rtol': 1e-10, 'abstol': 1e-14, 'time_unit': 'year'},
        'parameters': [],
        'compartments': [dict({'name': name, 'initial': {'N1': '100', 'N2': '50'} if name == 'A' else '0'},
                              **({'unit': unit} if unit else {})) for name, unit in zip('AB', units)],
        'transfers': [{'name': 'There', 'from': 'A', 'to': 'B', 'rate': '0.5'}],
    }


def bare(text):
    """Whether an amount is said with no unit: `1.5e2`, `≤ 3.2e-4`."""
    return bool(re.fullmatch(r'(≤ )?[−-]?[0-9.]+(e[−+-]?[0-9]+)?', text or ''))


# Where it goes: what its chart's upright axis, its table's column of amounts and its first sentence say.
ACCOUNT = """JSON.stringify({
  y: [...document.querySelectorAll('.flows-stack text.flows-tick-label')]
    .find((t) => (t.getAttribute('transform') || '').startsWith('rotate(-90'))?.textContent ?? null,
  carried: [...document.querySelectorAll('.flows-routes th')][3]?.textContent ?? null,
  summary: document.querySelector('.flows-summary')?.textContent ?? null,
})"""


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
            await cmd('Input.dispatchMouseEvent', {'type': kind, 'x': x, 'y': y,
                      'button': button if kind != 'mouseMoved' or buttons else 'none',
                      'buttons': buttons, 'clickCount': clicks}, session)

        async def press(x, y):
            await mouse('mouseMoved', x, y)
            await mouse('mousePressed', x, y, 1)
            await mouse('mouseReleased', x, y, 0)
            await asyncio.sleep(0.3)

        async def click(expression):
            xy = await ev("""(() => { const e = %s; if (!e) return null; e.scrollIntoView({ block: 'nearest' });
              const b = e.getBoundingClientRect(); return [b.x + b.width / 2, b.y + b.height / 2]; })()""" % expression)
            if not xy:
                raise AssertionError('nothing to click: ' + expression[:80])
            await press(*xy)

        KEYS = {'ArrowRight': 39, 'ArrowLeft': 37, 'Home': 36, 'End': 35}

        async def key(name, pause=0.15):
            base = {'key': name, 'code': name, 'windowsVirtualKeyCode': KEYS[name], 'nativeVirtualKeyCode': KEYS[name]}
            await cmd('Input.dispatchKeyEvent', dict(base, type='rawKeyDown'), session)
            await cmd('Input.dispatchKeyEvent', dict(base, type='keyUp'), session)
            if pause:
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

        async def strip(which=ON_DIAGRAM):
            return json.loads(await ev(STRIP % which))

        async def diagram():
            return json.loads(await ev(DIAGRAM))

        async def grid():
            return json.loads(await ev(GRID))

        async def choose(which, selector, value):
            # A list's own menu is the browser's and out of a page's reach: the
            # choice is made as the menu makes it.
            await ev("""(() => { const s = %s.querySelector(%s); s.value = %s;
              s.dispatchEvent(new Event('change', { bubbles: true })); })()""" % (which, json.dumps(selector), json.dumps(value)))
            await asyncio.sleep(0.2)

        async def run_model():
            await click("document.querySelector('#run')")
            return await until("!%s.querySelector('.holdings-time').disabled && !%s.querySelector('.holdings-note:not([hidden])')"
                               % (ON_DIAGRAM, ON_DIAGRAM))

        async def ends(slider):
            """How far the thumb stands from each end of a slider's track, at the slider's least and its most.

            The slider is set from the script, with no event, and put back: the page goes on as it was."""
            await ev("document.activeElement?.blur(), true")
            was = await ev("%s.value" % slider)
            gaps = []
            for end in ('min', 'max'):
                x, y, w, h = await ev("""(() => { const e = %s; e.scrollIntoView({ block: 'nearest' }); e.value = e.%s;
                  const r = e.getBoundingClientRect(); return [r.x - 3, r.y - 3, r.width + 6, r.height + 6]; })()""" % (slider, end))
                await asyncio.sleep(0.2)
                shot = await cmd('Page.captureScreenshot', {'format': 'png', 'clip': {'x': x, 'y': y, 'width': w, 'height': h, 'scale': 1}}, session)
                gaps.append(await ev('%s(%s, %s, %s)' % (ENDS, json.dumps(shot['result']['data']), w, json.dumps(end))))
            await ev("%s.value = %s, true" % (slider, json.dumps(was)))
            return gaps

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

        # From a fresh start: whatever scale an earlier run left in this profile goes.
        await load()
        await ev("localStorage.removeItem('kompartment.holdingsScale')")
        await load()
        if not await ev('!!(%s)' % RESULTS):
            print('FAIL the bar over the diagram has no Results')
            return 1

        # What the model file starts with, which is what the run starts with.
        start = {n: float(v) for n, v in next(c for c in MODEL['compartments'] if c['name'] == 'Repository')['initial'].items()}
        leach = next(p for p in MODEL['parameters'] if p['name'] == 'leachRate')['values_by_nuclide']
        by_most = sorted(start, key=lambda n: -start[n])
        points = MODEL['simulation']['output_points']

        # --- put away until asked for --------------------------------------
        before = await diagram()
        s = await strip()
        check(s['hidden'] and before['pressed'] == 'false' and not any(n['fill'] for n in before['nodes'].values())
              and not any(before['lines'].values()),
              'a run is shown before it is asked for: %s' % {'hidden': s['hidden'], 'pressed': before['pressed']})

        # --- asked for with no run -----------------------------------------
        await click(RESULTS)
        s = await strip()
        d = await diagram()
        check(not s['hidden'] and d['pressed'] == 'true' and all(s['off']) and s['keys'] == [None, None]
              and s['note'] == ['is-info', 'There is no run to show yet: run the model.'] and s['scale'] == 'log6',
              'with no run the strip does not say so: %s' % s)
        check(not any(n['fill'] for n in d['nodes'].values()), 'blocks are filled with no run to fill them by')

        # --- a run: the last time, the nuclide with the most ----------------
        check(await run_model(), 'the run did not arrive on the strip')
        s = await strip()
        d = await diagram()
        check(s['families'] == by_most and s['family'] == by_most[0],
              'the nuclides are %s, on %s; the model starts with %s' % (s['families'], s['family'], by_most))
        check(s['max'] == points - 1 and s['k'] == s['max'] and s['when'] == '1e6 year' and not any(s['off']) and s['note'] is None,
              'the strip does not open at the last of %d output times: %s' % (points, s))
        filled = [n for n in COMPARTMENTS if d['nodes'][n]['fill'] and d['nodes'][n]['ink'] and (d['nodes'][n]['sub'] or '').endswith(' Bq')]
        check(filled == COMPARTMENTS, 'compartments filled and saying an amount: %s' % filled)
        others = {n: v for n, v in d['nodes'].items() if n not in COMPARTMENTS}
        check(others and all(not v['fill'] and v['sub'] == before['nodes'][n]['sub'] for n, v in others.items()),
              'a block that holds nothing was touched: %s' % {n: v for n, v in others.items() if v['fill']})
        check(sorted(d['lines']) == sorted(LINES) and all(0.8 <= float(d['lines'][n]) <= 4 for n in LINES) and not any(d['arrows']),
              'the transfers are not weighed, or something else is: %s / %s' % (d['lines'], d['arrows']))
        # The keys: up to the most held and carried over the run, six decades down.
        top = start[by_most[0]]
        flux = top * leach[by_most[0]]
        keys = s['keys']
        check(keys[0] and keys[1] and near(amount(keys[0][1]), top) and near(amount(keys[0][0]), top / 1e6)
              and keys[0][1].endswith(' Bq') and keys[0][0].startswith('≤')
              and near(amount(keys[1][1]), flux) and near(amount(keys[1][0]), flux / 1e6) and keys[1][1].endswith(' Bq/year'),
              'the keys read %s; the most held is %g Bq and the most carried %g Bq/year' % (keys, top, flux))

        # --- the first time: the file's own numbers --------------------------
        await ev("window.__kept = document.querySelector('.graph-nodes .gnode[data-name=\"Repository\"]')")
        await ev("%s.querySelector('.holdings-time').focus()" % ON_DIAGRAM)
        await key('Home')
        s = await strip()
        d = await diagram()
        check(s['k'] == 0 and s['when'] == '0 year', 'Home does not take the slider to the first time: %s %s' % (s['k'], s['when']))
        check(near(amount(d['nodes']['Repository']['sub']), top) and d['nodes']['Repository']['fill'] == rgb(d['ramp'][4]),
              'the repository starts with %g Bq in the deepest colour %s; it says %s in %s'
              % (top, rgb(d['ramp'][4]), d['nodes']['Repository']['sub'], d['nodes']['Repository']['fill']))
        check(d['nodes']['Well']['sub'] == '0 Bq' and d['nodes']['Well']['fill'] == rgb(d['ramp'][0]),
              'the well starts empty in the palest colour %s; it says %s in %s'
              % (rgb(d['ramp'][0]), d['nodes']['Well']['sub'], d['nodes']['Well']['fill']))
        check(d['lines']['Release'] == '4' and d['lines']['Flushing'] == '0.8',
              'at the start the release is the heaviest line and the flushing the lightest: %s' % d['lines'])
        check(await ev("window.__kept.isConnected && window.__kept === document.querySelector('.graph-nodes .gnode[data-name=\"Repository\"]')"),
              'a step of the time drew the diagram again')

        # --- the keys, and a press on the track -------------------------------
        for _ in range(3):
            await key('ArrowRight')
        s3 = await strip()
        d3 = await diagram()
        check(s3['k'] == 3 and s3['when'] != '0 year' and amount(d3['nodes']['Geosphere']['sub']) > 0,
              'three steps on: %s, %s, the geosphere %s' % (s3['k'], s3['when'], d3['nodes']['Geosphere']['sub']))
        await key('End')
        await key('ArrowLeft')
        s = await strip()
        check(s['k'] == s['max'] - 1, 'End and a step back: %s of %s' % (s['k'], s['max']))
        track = await ev("""(() => { const r = %s.querySelector('.holdings-time').getBoundingClientRect();
          return [r.x + r.width / 2, r.y + r.height / 2]; })()""" % ON_DIAGRAM)
        await press(*track)
        s = await strip()
        check(abs(s['k'] - s['max'] / 2) <= s['max'] * 0.05, 'a press on the middle of the track goes to %s of %s' % (s['k'], s['max']))

        # --- play -------------------------------------------------------------
        await ev("%s.querySelector('.holdings-time').focus()" % ON_DIAGRAM)
        await key('End')
        await click("%s.querySelector('.holdings-play')" % ON_DIAGRAM)
        await asyncio.sleep(0.6)
        s = await strip()
        check(s['playing'] == 'true' and s['glyph'] == '❚❚' and 0 < s['k'] < s['max'],
              'played from the last time, it does not start again from the first: %s' % {k: s[k] for k in ('playing', 'glyph', 'k')})
        await click("%s.querySelector('.holdings-play')" % ON_DIAGRAM)
        paused = (await strip())['k']
        await asyncio.sleep(0.5)
        s = await strip()
        check(s['playing'] == 'false' and s['glyph'] == '▶' and s['k'] == paused and 0 < paused < s['max'],
              'a second press does not pause it: %s at %s then %s' % (s['playing'], paused, s['k']))
        await click("%s.querySelector('.holdings-play')" % ON_DIAGRAM)
        await ev("%s.querySelector('.holdings-time').focus()" % ON_DIAGRAM)
        await key('ArrowLeft')
        taken = (await strip())['k']
        await asyncio.sleep(0.5)
        s = await strip()
        check(s['playing'] == 'false' and s['k'] == taken, 'a key on the slider does not take the time over: %s' % {k: s[k] for k in ('playing', 'k')})

        # --- another nuclide, another scale -------------------------------------
        await key('Home')
        other = by_most[1]
        await choose(ON_DIAGRAM, '.holdings-family', other)
        check(await until("%s.querySelector('.holdings-family').value === %s && /^%s /.test((document.querySelector('.graph-nodes .gnode[data-name=\"Repository\"] .gnode-sub') || {}).textContent || '')"
                          % (ON_DIAGRAM, json.dumps(other), ('%g' % start[other]).replace('+', ''))),
              'the repository does not come to hold %g Bq of %s' % (start[other], other))
        s = await strip()
        check(s['family'] == other and near(amount(s['keys'][0][1]), start[other]) and near(amount(s['keys'][1][1]), start[other] * leach[other]),
              'the keys of %s read %s' % (other, s['keys']))
        await choose(ON_DIAGRAM, '.holdings-scale', 'linear')
        s = await strip()
        d = await diagram()
        check(s['scale'] == 'linear' and s['keys'][0][0] == '0' and s['keys'][1][0] == '0'
              and await ev("localStorage.getItem('kompartment.holdingsScale')") == 'linear',
              'the linear scale does not read from nothing, or is not remembered: %s' % s['keys'])
        check(d['nodes']['Repository']['fill'] == rgb(d['ramp'][4]) and d['nodes']['Geosphere']['fill'] == rgb(d['ramp'][0]),
              'on a linear scale the most is not the deepest or nothing the palest: %s' % {n: d['nodes'][n]['fill'] for n in COMPARTMENTS})
        await choose(ON_DIAGRAM, '.holdings-scale', 'log6')

        # --- a fit leaves the strip clear ------------------------------------------
        await click(BUTTON % json.dumps('Fit to view'))
        s = await strip()
        d = await diagram()
        lowest = max(n['bottom'] for n in d['nodes'].values())
        check(lowest <= s['box'][1], 'fitted, a block reaches %.0f and the strip starts at %.0f' % (lowest, s['box'][1]))

        # --- the grid ------------------------------------------------------------
        # Forty steps on from the first time, without the pause between keys.
        await ev("%s.querySelector('.holdings-time').focus()" % ON_DIAGRAM)
        for _ in range(40):
            await key('ArrowRight', pause=0)
        await asyncio.sleep(0.3)
        on_diagram = await strip()
        d = await diagram()
        await click("document.querySelector('.tab[data-tab=matrix]')")
        await until("!!%s && !%s.hidden" % (ON_GRID, ON_GRID), 5)
        g = await grid()
        s = await strip(ON_GRID)
        check(s and not s['hidden'] and g['pressed'] == 'true' and on_diagram['k'] == 40
              and [s[k] for k in ('k', 'max', 'when', 'family', 'scale')] == [on_diagram[k] for k in ('k', 'max', 'when', 'family', 'scale')],
              'the grid’s strip is at %s, the diagram’s at %s'
              % (s and [s[k] for k in ('k', 'when', 'family', 'scale')], [on_diagram[k] for k in ('k', 'when', 'family', 'scale')]))
        check(all(g['tiles'].get(n, {}).get('fill') and g['tiles'][n]['held'] == d['nodes'][n]['sub'] for n in COMPARTMENTS),
              'the tiles say %s, the blocks %s' % ({n: g['tiles'].get(n) for n in COMPARTMENTS}, {n: d['nodes'][n]['sub'] for n in COMPARTMENTS}))
        check(sorted(g['flows']) == sorted(LINES) and all(v['fill'] and (v['rate'] or '').endswith(' Bq/year') for v in g['flows'].values()),
              'the transfers are not coloured with their flux: %s' % g['flows'])
        check(near(amount(g['flows']['Release']['rate']), leach[other] * amount(g['tiles']['Repository']['held']), 5e-3),
              'the release carries %s, and the repository holds %s at %g a year' % (g['flows']['Release']['rate'], g['tiles']['Repository']['held'], leach[other]))
        check(s['keys'][1] and s['keys'][1][1].endswith(' Bq/year'), 'the grid’s key for what is carried: %s' % s['keys'])
        await ev("window.__tile = document.querySelector('#panel-matrix button.matrix-block[data-name=\"Geosphere\"]')")
        await ev("%s.querySelector('.holdings-time').focus()" % ON_GRID)
        await key('ArrowRight')
        s = await strip(ON_GRID)
        g2 = await grid()
        check(s['k'] == 41 and g2['tiles']['Geosphere']['held'] != g['tiles']['Geosphere']['held']
              and await ev("window.__tile.isConnected && window.__tile === document.querySelector('#panel-matrix button.matrix-block[data-name=\"Geosphere\"]')"),
              'a step on the grid: %s, the geosphere %s then %s' % (s['k'], g['tiles']['Geosphere']['held'], g2['tiles']['Geosphere']['held']))
        inside = await ev("""(() => { const p = document.querySelector('#panel-matrix').getBoundingClientRect();
          const b = %s.getBoundingClientRect(); return b.left >= p.left && b.right <= p.right + 0.5; })()""" % ON_GRID)
        check(inside, 'the grid’s strip runs out of its panel')
        gaps = await ends(ON_GRID + ".querySelector('.holdings-time')")
        check(flush(gaps), 'on the grid’s strip the thumb stops %s px from the ends of its track' % gaps)
        await click("document.querySelector('.tab[data-tab=build]')")
        s = await strip()
        d = await diagram()
        check(s['k'] == 41 and d['nodes']['Geosphere']['sub'] == g2['tiles']['Geosphere']['held'],
              'back on the diagram the time is %s and the geosphere %s' % (s['k'], d['nodes']['Geosphere']['sub']))

        # --- the thumb goes the whole of its track -------------------------------------
        # A slider is the browser's to draw, and a box given to it -- padding, a border --
        # lies inside its track and stops the thumb short of both ends.
        gaps = await ends(ON_DIAGRAM + ".querySelector('.holdings-time')")
        check(flush(gaps), 'on the diagram’s strip the thumb stops %s px from the ends of its track' % gaps)
        await ev("document.querySelector('.sb-flows').click(), true")
        await until("!!document.querySelector('.flows-svg')")
        gaps = await ends("document.querySelector('.flows-slider input')")
        check(flush(gaps), 'in Where it goes the thumb stops %s px from the ends of its track' % gaps)
        await click("[...document.querySelectorAll('dialog[open] .pdf-foot button')].find((b) => b.textContent === 'Close')")
        await until("!document.querySelector('dialog[open]')", 5)

        # --- out of date, and run again ---------------------------------------------
        changed = await ev("""(() => { const i = [...document.querySelectorAll('aside input')].find((x) => x.value === '0.000001');
          if (!i) return false; i.focus(); i.value = '0.00001';
          i.dispatchEvent(new Event('input', { bubbles: true })); i.dispatchEvent(new Event('change', { bubbles: true })); i.blur(); return true; })()""")
        await asyncio.sleep(0.8)
        s = await strip()
        d = await diagram()
        check(changed and s['note'] and s['note'][0] == 'is-warn' and s['note'][1].startswith('Out of date')
              and 'tolerance' in s['note'][1] and d['nodes']['Repository']['fill'] and s['k'] == 41,
              'after an edit the run is not left in view and said to be out of date: %s' % s['note'])
        check(await run_model(), 'the new run did not arrive on the strip')
        s = await strip()
        check(s['note'] is None and s['k'] == 41 and s['family'] == other, 'a new run is not shown where the last one was: %s' % {k: s[k] for k in ('note', 'k', 'family')})

        # --- put away ---------------------------------------------------------------
        await click("%s.querySelector('.holdings-close')" % ON_DIAGRAM)
        s = await strip()
        d = await diagram()
        check(s['hidden'] and d['pressed'] == 'false'
              and all(d['nodes'][n]['fill'] == '' and d['nodes'][n]['sub'] == before['nodes'][n]['sub'] for n in before['nodes'])
              and not any(d['lines'].values()),
              'put away, the diagram is not as the model has it: %s' % {n: d['nodes'][n] for n in COMPARTMENTS})
        await click("document.querySelector('.tab[data-tab=matrix]')")
        await asyncio.sleep(0.5)
        g = await grid()
        check(g['pressed'] == 'false' and (await strip(ON_GRID))['hidden']
              and all(not g['tiles'][n]['fill'] and g['tiles'][n]['held'] is None for n in COMPARTMENTS)
              and all(not v['fill'] and not (v['rate'] or '').endswith('Bq/year') for v in g['flows'].values()),
              'put away, the grid is not as the model has it: %s' % g)
        # The grid's own switch brings it back, for both.
        await click("document.querySelector('#panel-matrix .matrix-run')")
        check(await until("!!%s && !%s.querySelector('.holdings-time').disabled" % (ON_GRID, ON_GRID), 10), 'the grid’s Results shows nothing')
        g = await grid()
        check(g['pressed'] == 'true' and all(g['tiles'][n]['fill'] for n in COMPARTMENTS), 'the grid’s Results does not paint it: %s' % g['tiles'])
        await click("document.querySelector('.tab[data-tab=build]')")
        d = await diagram()
        check(d['pressed'] == 'true' and all(d['nodes'][n]['fill'] for n in COMPARTMENTS), 'shown from the grid, the diagram is not painted')
        # And the canvas menu's Show is the same switch.
        await click(BUTTON % json.dumps('Show'))
        await click(ITEM % json.dumps('the run, on the diagram'))
        if await ev("!!document.querySelector('.menu-layer .menu-panel')"):
            await click(BUTTON % json.dumps('Show'))
        s = await strip()
        d = await diagram()
        check(s['hidden'] and d['pressed'] == 'false' and not any(n['fill'] for n in d['nodes'].values()),
              'Show ▸ the run, on the diagram does not put it away')

        # --- a reload opens with it put away, the scale remembered -------------------
        await click(RESULTS)
        await choose(ON_DIAGRAM, '.holdings-scale', 'log9')
        await load()
        s = await strip()
        d = await diagram()
        check(s['hidden'] and d['pressed'] == 'false', 'a page opens with the run shown')
        await click(RESULTS)
        s = await strip()
        check(s['scale'] == 'log9', 'the scale is not remembered: %s' % s['scale'])
        await ev("localStorage.removeItem('kompartment.holdingsScale')")

        # --- counted in what the run's own series say -----------------------------------
        # Blocks that state mol, though the model's decay unit is Bq, say mol everywhere the run is
        # shown; blocks in more than one unit -- one in mol, the other in the model's Bq -- say their
        # numbers bare, and the keys and Where it goes say why.
        for units, unit in ((['mol', 'mol'], 'mol'), (['mol', None], None)):
            await ev("document.querySelector('.tab[data-tab=\"model\"]').click()")
            await asyncio.sleep(0.4)
            await ev("""(() => { const t = document.querySelector('#json'); t.value = %s;
              t.dispatchEvent(new Event('input', { bubbles: true })); })()""" % json.dumps(json.dumps(boxes(units))))
            await asyncio.sleep(0.8)
            await ev("document.querySelector('#apply').click()")
            await asyncio.sleep(0.8)
            await click("document.querySelector('.tab[data-tab=build]')")
            if (await strip())['hidden']:
                await click(RESULTS)
            ran = await run_model()
            await ev("%s.querySelector('.holdings-time').focus()" % ON_DIAGRAM)
            await key('End')
            s = await strip()
            d = await diagram()
            subs = [(d['nodes'].get(n) or {}).get('sub') for n in 'AB']
            if unit:
                said = ran and all((t or '').endswith(' mol') for t in subs) and s['keys'][0] and s['keys'][0][1].endswith(' mol') \
                    and s['keys'][1] and s['keys'][1][1].endswith(' mol/year')
            else:
                said = ran and all(bare(t) for t in subs) and s['keys'][0] and s['keys'][0][1].endswith(' mixed units') \
                    and s['keys'][1] and s['keys'][1][1].endswith(' mixed units')
            check(said, 'blocks in %s: the blocks say %s, the keys %s' % (units, subs, s['keys']))
            await click("document.querySelector('.tab[data-tab=matrix]')")
            await until("!!%s && !%s.hidden" % (ON_GRID, ON_GRID), 5)
            g = await grid()
            sg = await strip(ON_GRID)
            held = [(g['tiles'].get(n) or {}).get('held') for n in 'AB']
            rate = (g['flows'].get('There') or {}).get('rate')
            if unit:
                said = all((t or '').endswith(' mol') for t in held) and (rate or '').endswith(' mol/year') \
                    and sg['keys'][1] and sg['keys'][1][1].endswith(' mol/year')
            else:
                said = all(bare(t) for t in held) and bare(rate) and sg['keys'][1] and sg['keys'][1][1].endswith(' mixed units')
            check(said, 'blocks in %s: on the grid the tiles say %s, the transfer %s, the key %s' % (units, held, rate, sg['keys']))
            await click("document.querySelector('.tab[data-tab=build]')")
            await ev("document.querySelector('.sb-flows').click(), true")
            await until("!!document.querySelector('.flows-stack') && !!document.querySelector('.flows-routes')")
            a = json.loads(await ev(ACCOUNT))
            if unit:
                said = a['y'] == 'mol' and a['carried'] == 'Carried (mol)' and re.match(r'Of \S+ mol at the start', a['summary'] or '')
            else:
                said = a['y'] == 'mixed units' and a['carried'] == 'Carried (mixed units)' and re.match(r'Of [−0-9.e+-]+ at the start', a['summary'] or '')
            check(said, 'blocks in %s: Where it goes says %s' % (units, a))
            await click("[...document.querySelectorAll('dialog[open] .pdf-foot button')].find((b) => b.textContent === 'Close')")
            await until("!document.querySelector('dialog[open]')", 5)

        errors = await ev('window.__errors')
        check(not errors, 'the page raised: %s' % errors)

        await cmd('Target.closeTarget', {'targetId': target})
        total = passed[0] + len(failures)
        for f in failures:
            print('FAIL', f)
        print('%d/%d checks passed' % (passed[0], total))
        return 1 if failures else 0


sys.exit(asyncio.run(main()))
