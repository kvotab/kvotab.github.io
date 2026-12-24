"""Kompartment: a Profile part of an app, a chain of the model drawn by place.

A run lists a chain by its ends. A Profile part reads every place between out
of the run the page has -- each slice of a transport, each cell of a far-field
path -- and draws what each holds at one of the run's output times against
where it is: a curve along the chain, and of a path a map as well, along it
one way and into the rock the other. See kompartment/src/sim/profiles.js,
src/domain/profiles.js, src/ui/profileview.js and profilepaint.js, and
`profilePart` in src/ui/appwidgets.js.

Checked with real presses, keys and a moving pointer, first on the bundled
far-field example, whose app has a page with a Time slider, a map of its path
and a curve of it:
  - in the designer the part is in the list of parts, after the Scene; before
    a run the two pictures wait and say so, with their own play buttons and
    sliders put away; the map is set by its chain, its picture, its colours,
    its depth axis, its scale, a length and a nuclide, the curve by what it is
    of and the times it is drawn at besides, and neither by a time of its own;
    the (i) of Along and of Picture each open their topic, which leads to the
    Guide; and the Time slider's settings count two profiles;
  - the running app draws both at the time the slider opens at, of the
    nuclide they open on, with the path's three nuclides and All together to
    choose from; the map is deep in colour at the wall by the inlet and pale
    deep in the rock at the far end;
  - pointing at a cell of the map says its name, what it holds a metre of
    depth and how deep it lies; at the band along the top, the fracture cell;
    and at a place of the curve, the fracture cell with the rock beside it;
  - Save is a menu of the picture and of the numbers; the table of the curve
    has a column for the time on show and one for each time named, and what
    its places this side of the release point hold together is what the run
    says the path holds, worked out by a run of the test's own; the table of
    the map has the fracture and every layer, per metre of depth, and each
    place of it times the depths is that place of the curve; the number the
    pointer was told is the table's;
  - the picture saved as SVG says what it is of in a line over it, letters
    its axes, marks the release point and carries a key; the curve's is
    lettered in decades on its logarithmic scale and from nought on a linear
    one, with a legend of its four curves;
  - another nuclide is read without the picture going away, on that part
    alone -- seen with the question held back on its way to the worker, the
    picture it had still up and the strip saying it is being read; All
    together is offered; the page's slider moves both pictures, by a key and
    while it plays;
  - the pictures follow the page's theme, and so does the ground a picture is
    saved on;
  - set to what they are not by themselves and run again -- the curve to what
    is in the fracture, with no nuclide named and then another, the map to
    amounts with its depths laid out evenly -- the curve is called one of the
    fracture and its numbers are the map's first column, and the point of
    the map that was a shallow layer is a deep one; a map taken off its path
    and put back is a curve.
Then on a model written here, a column as a transport of twelve slices whose
answer is known in closed form:
  - the designer offers the transport as a chain, by its sub-system's name,
    and no map of it; a length typed gives the places a distance and a unit,
    which is typed over; times typed with spaces and a semicolon are read; a
    part added from the list says what it is missing until a chain is chosen,
    and lists blocks instead where that is chosen; it is given the chain
    again, and another is added and left as it comes;
  - the running app draws the column at the time the part opens at, on a
    strip of its own with a play button and a slider; the table has the
    slices by name and by distance, and each number is the closed form's;
    pointing at a slice says its name and its amount; the keys step the time,
    play moves it and a second press stops it;
  - blocks listed are a place each, read off the run's series: the sink holds
    what has left the column, by the closed form;
  - saved as SVG the column's axis is a distance in its unit, the part with no
    length is slice by slice at the first time, and the blocks listed stand
    under their names;
  - a part with no chain says it is not connected, and has no table to save;
  - on a window as narrow as a phone each picture fits its part;
  - back in the designer the parts show the run;
  - with the column's transport switched off, the part that names it says so
    in the run's own words, and a part of one block listed with no title is
    called by the block; and the page raised nothing.

Serve the repository and start headless Chrome (the recipe is in README.md),
by default on ports 8765 and 9222; SITE_HTTP_PORT and SITE_CDP_PORT choose
others. Exit status is 0 when every check passes.
"""
import asyncio, copy, json, math, os, re, sys, urllib.request
import websockets

HERE = os.path.dirname(os.path.abspath(__file__))
HTTP = int(os.environ.get('SITE_HTTP_PORT', '8765'))
CDP = int(os.environ.get('SITE_CDP_PORT', '9222'))
PAGE = 'http://127.0.0.1:%d/kompartment/index.html?model=farfield.json' % HTTP
MODEL = json.load(open(os.path.normpath(os.path.join(HERE, '..', '..', '..', 'kompartment', 'examples', 'farfield.json'))))

ERRORS = """window.__errors = [];
addEventListener('error', e => window.__errors.push(String(e.message)));
addEventListener('unhandledrejection', e => window.__errors.push('rejected: ' + e.reason));"""

IN = "document.querySelector('#panel-app %s')"
PROP = "document.querySelector('#panel-app [data-prop=%s]')"
RUN = "document.querySelector('#app-run %s')"

# The designer: its parts and what the settings beside them say.
EDITOR = """JSON.stringify((() => {
  const q = (s) => document.querySelector('#panel-app ' + s);
  const all = (s) => [...document.querySelectorAll('#panel-app ' + s)];
  return {
    pages: all('.appd-pages:not(.appd-scenes) .appd-page:not(.appd-page-add)').map((b) => b.textContent.trim()),
    palette: all('.appd-pal-item').map((b) => [b.dataset.type, b.textContent.trim()]),
    parts: all('.appd-item').map((i) => [i.dataset.id, i.querySelector('.app-part')?.dataset.type ?? null, i.classList.contains('is-selected'), i.classList.contains('has-problem')]),
    head: q('.appd-props-head b')?.textContent ?? null,
    props: Object.fromEntries(all('[data-prop]').map((e) => [e.dataset.prop, [e.value ?? null, e.placeholder ?? null]])),
    options: Object.fromEntries(all('select[data-prop]').map((e) => [e.dataset.prop, [...e.options].map((o) => o.textContent)])),
    rows: all('.appd-props .appd-row').map((r) => r.firstElementChild?.textContent.trim() ?? ''),
    notes: all('.appd-props .appd-note').map((p) => p.textContent),
    problem: q('.appd-problem')?.textContent ?? null,
    status: q('.appd-status')?.textContent ?? null,
  };
})())"""

# A Profile part, wherever it is drawn: its strip, what it says and where its picture is.
VIEW = """JSON.stringify((() => {
  const v = document.querySelectorAll(%s + ' .profile-view')[%d];
  if (!v) return null;
  const q = (s) => v.querySelector(s);
  const canvas = q('.profile-canvas');
  const part = v.closest('.app-part');
  const b = canvas.getBoundingClientRect();
  const p = part.getBoundingClientRect();
  return {
    title: part.querySelector('.app-part-label')?.textContent ?? null,
    problem: part.querySelector('.app-part-problem')?.textContent ?? null,
    when: q('.holdings-when').hidden ? null : q('.holdings-when').textContent,
    play: !q('.holdings-play').hidden, playOff: q('.holdings-play').disabled, playSays: q('.holdings-play').getAttribute('aria-label'),
    slider: !q('.holdings-time').hidden, k: Number(q('.holdings-time').value), max: Number(q('.holdings-time').max),
    nuclides: q('.holdings-family').hidden ? [] : [...q('.holdings-family').options].map((o) => o.textContent),
    nuclide: q('.holdings-family').hidden ? null : q('.holdings-family').value,
    scale: q('.holdings-scale').value, scaleOff: q('.holdings-scale').disabled,
    said: q('.scene-readout').textContent, label: canvas.getAttribute('aria-label'),
    box: [b.x, b.y, b.width, b.height], part: [p.x, p.y, p.width, p.height], bar: q('.scene-bar').getBoundingClientRect().height,
  };
})())"""

# The colour of a picture at a place given as fractions of its box.
PIXEL = """JSON.stringify((() => {
  const canvas = document.querySelectorAll(%s + ' .profile-canvas')[%d];
  const [fx, fy] = %s;
  return [...canvas.getContext('2d').getImageData(Math.round(fx * canvas.width), Math.round(fy * canvas.height), 1, 1).data];
})())"""

MENU = """JSON.stringify([...document.querySelectorAll('.menu-layer .menu-panel:last-child > *')].map((b) => [b.textContent.trim(), b.disabled === true]).filter(([t]) => t))"""
PICK = "[...document.querySelectorAll('.menu-layer .menu-panel:last-child .menu-item')].find((b) => b.textContent.trim().startsWith(%s))"

# What the page saved last: its name, its kind and its text.
SAVED = """(async () => { const b = window.__blob; return JSON.stringify({ name: window.__name, type: b?.type ?? null, text: b ? await b.text() : '' }); })()"""

# A run of the test's own, in the page: the example, by the modules the worker runs it with. What the path holds of
# one nuclide at the output time nearest a time is a series of the run; the depths are the path's own.
OWN_RUN = """(async () => {
  const { Project } = await import('/kompartment/src/domain/project.js');
  const { run } = await import('/kompartment/src/sim/runner.js');
  const model = await (await fetch('/kompartment/examples/farfield.json', { cache: 'no-store' })).json();
  const r = run(new Project(model));
  const outs = r.outputs();
  const near = (time) => { let k = 0; for (let j = 1; j < r.t.length; j++) if (Math.abs(r.t[j] - time) < Math.abs(r.t[k] - time)) k = j; return k; };
  const held = (nuclide, time) => r.series(outs.find((o) => o.label === 'Rock held [' + nuclide + ']'))[near(time)];
  const geo = r.system.paths[0].geometryAt(r.system.evaluateAlgebraic(r.t[0], r.y[0]), 0);
  return JSON.stringify({ times: r.t.length, last: r.t[r.t.length - 1], at: r.t[near(1e4)],
    held: { now: held('U-238', 1e4), early: held('U-238', 100), late: held('U-238', 1e5) },
    depth: [1 / geo.aw, ...geo.d] });
})()"""

# A column of twelve slices, each handing on to the next at a rate k, the last to a sink: started with 100 mol in the
# first slice, slice j holds 100 (kt)^(j-1) / (j-1)! e^(-kt) at time t, and the sink what has left the twelfth.
SLICES = 12
RATE = 0.5
COLUMN = {
    'name': 'A column',
    'simulation': {'start_time': 0, 'end_time': 40, 'output_points': 81, 'spacing': 'linear', 'solver': 'ndf',
                   'rtol': 1e-10, 'abstol': 1e-14, 'time_unit': 'year'},
    'parameters': [{'name': 'k', 'value': RATE, 'index_lists': []}],
    'transports': ['Column'],
    'compartments': [
        {'name': 'Top', 'system': 'Column', 'transport': 'begin', 'initial': 'if(i == 1, 100, 0)', 'unit': 'mol'},
        {'name': 'Foot', 'system': 'Column', 'transport': 'end', 'initial': '0', 'unit': 'mol'},
        {'name': 'Sink', 'initial': '0', 'unit': 'mol'},
    ],
    'expressions': [
        {'name': 'N', 'system': 'Column', 'transport': 'number', 'equation': str(SLICES), 'index_lists': []},
        {'name': 'i', 'system': 'Column', 'transport': 'counter', 'index_lists': []},
    ],
    'transfers': [
        {'name': 'Down', 'system': 'Column', 'from': 'Column.Top', 'to': 'Column.Foot', 'rate': 'k'},
        {'name': 'Out', 'system': 'Column', 'from': 'Column.Foot', 'to': 'Sink', 'rate': 'k'},
    ],
    # Ids of their own: what whoever looks has chosen on a part is kept under the part's id while the page is open.
    'app': {'pages': [{'name': 'Main', 'components': [
        {'id': 'c11', 'type': 'profile', 'x': 0, 'y': 0, 'w': 6, 'h': 8, 'chain': {'block': 'Column.Top'}, 'scale': 'linear', 'at': 5, 'times': [2, 10]},
        {'id': 'c12', 'type': 'profile', 'x': 6, 'y': 0, 'w': 6, 'h': 8, 'title': 'Three listed', 'scale': 'linear', 'at': 20,
         'series': [{'block': 'Column.Top'}, {'block': 'Column.Foot'}, {'block': 'Sink'}]},
    ]}]},
}

# The same column with its transport switched off, which a part still names: the run has no such chain, and says so.
# Beside it a part of one block listed, with no title of its own.
OFF = copy.deepcopy(COLUMN)
OFF['name'] = 'A column, switched off'
OFF['compartments'][0]['enabled'] = False
# What left the column for the sink goes with the column.
OFF['transfers'] = [t for t in OFF['transfers'] if t['name'] != 'Out']
OFF['app'] = {'pages': [{'name': 'Main', 'components': [
    {'id': 'c21', 'type': 'profile', 'x': 0, 'y': 0, 'w': 6, 'h': 8, 'chain': {'block': 'Column.Top'}},
    {'id': 'c22', 'type': 'profile', 'x': 6, 'y': 0, 'w': 6, 'h': 8, 'scale': 'linear', 'series': [{'block': 'Sink'}]},
]}]}


def slice_holds(j, t):
    """What slice `j`, from 1, holds at time `t`."""
    x = RATE * t
    return 100 * x ** (j - 1) / math.factorial(j - 1) * math.exp(-x)


def sink_holds(t):
    return 100 - sum(slice_holds(j, t) for j in range(1, SLICES + 1))


def number(text):
    """A number as the page writes one."""
    return float(str(text).replace('−', '-').replace(',', ''))


def near(a, b, tol=2e-3):
    return abs(a - b) <= tol * max(abs(a), abs(b), 1e-300)


def apart(a, b):
    """How far two colours are from each other: the most any of red, green and blue differs by."""
    return max(abs(x - y) for x, y in zip(a[:3], b[:3]))


def table(text):
    """A CSV the page saved: the line over it, its head and its rows."""
    lines = [l for l in text.split('\n') if l]
    return lines[0], lines[1].split(','), [l.split(',') for l in lines[2:]]


def words(svg):
    return [m for m in re.findall(r'<text[^>]*>([^<]*)</text>', svg)]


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
                               'returnByValue': True, 'timeout': 60000}, session)
            result = reply.get('result', {})
            if 'exceptionDetails' in result:
                raise AssertionError('page threw: ' + json.dumps(result['exceptionDetails'])[:300])
            return result.get('result', {}).get('value')

        async def mouse(kind, x, y, buttons=0, clicks=1):
            await cmd('Input.dispatchMouseEvent', {'type': kind, 'x': x, 'y': y,
                      'button': 'left' if kind != 'mouseMoved' or buttons else 'none',
                      'buttons': buttons, 'clickCount': clicks}, session)

        async def press(x, y, pause=0.3):
            await mouse('mouseMoved', x, y)
            await mouse('mousePressed', x, y, 1)
            await mouse('mouseReleased', x, y, 0)
            await asyncio.sleep(pause)

        async def box_of(expression):
            return await ev("""(() => { const e = %s; if (!e) return null; e.scrollIntoView({ block: 'nearest' });
              const b = e.getBoundingClientRect(); return [b.x, b.y, b.width, b.height]; })()""" % expression)

        async def click(expression, pause=0.3):
            b = await box_of(expression)
            if not b:
                raise AssertionError('nothing to click: ' + expression[:90])
            await press(b[0] + b[2] / 2, b[1] + b[3] / 2, pause=pause)

        KEYS = {'ArrowRight': 39, 'ArrowLeft': 37, 'Home': 36, 'End': 35, 'Enter': 13, 'Escape': 27, 'Tab': 9}

        async def key(name, pause=0.15):
            base = {'key': name, 'code': name, 'windowsVirtualKeyCode': KEYS[name], 'nativeVirtualKeyCode': KEYS[name]}
            await cmd('Input.dispatchKeyEvent', dict(base, type='rawKeyDown'), session)
            await cmd('Input.dispatchKeyEvent', dict(base, type='keyUp'), session)
            if pause:
                await asyncio.sleep(pause)

        async def typed(expression, text):
            """Types over what a box holds, key by key, and leaves it."""
            await ev("(() => { const e = %s; e.focus(); e.select(); })()" % expression)
            for ch in text:
                await cmd('Input.dispatchKeyEvent', {'type': 'keyDown', 'text': ch, 'key': ch}, session)
                await cmd('Input.dispatchKeyEvent', {'type': 'keyUp', 'key': ch}, session)
            await key('Tab')
            await asyncio.sleep(0.3)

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
            # A list's own menu is the browser's and out of a page's reach: the
            # choice is made as the menu makes it.
            await ev("""(() => { const s = %s; s.value = %s;
              s.dispatchEvent(new Event('change', { bubbles: true })); })()""" % (expression, json.dumps(value)))
            await asyncio.sleep(0.3)

        async def editor():
            return json.loads(await ev(EDITOR))

        async def view(i, root='#app-run'):
            await ev('new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)))')
            return json.loads(await ev(VIEW % (json.dumps(root), i)))

        def part(i, inner, root='#app-run'):
            return "document.querySelectorAll('%s .profile-view')[%d].querySelector('%s')" % (root, i, inner)

        async def pixel(i, at, root='#app-run'):
            await ev('new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)))')
            return json.loads(await ev(PIXEL % (json.dumps(root), i, json.dumps(at))))

        async def point(i, fx, fy):
            """The pointer at a place of a picture, given as fractions of its box; the strip's words then."""
            v = await view(i)
            await mouse('mouseMoved', v['box'][0] + v['box'][2] * fx, v['box'][1] + v['box'][3] * fy)
            await asyncio.sleep(0.3)
            return (await view(i))['said']

        async def save(i, item):
            """Opens a part's Save and takes an item of it; what was saved, once it is."""
            await ev('window.__blob = null; window.__name = null;')
            await click(part(i, '.scene-save'))
            await click(PICK % json.dumps(item))
            await until('!!window.__blob', 10)
            return json.loads(await ev(SAVED))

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

        async def window(width, height):
            await cmd('Emulation.setDeviceMetricsOverride',
                      {'width': width, 'height': height, 'deviceScaleFactor': 1, 'mobile': False}, session)

        await window(1500, 1000)

        # Loaded twice, to start with nothing of an earlier visit offered over the page. A page
        # writes what it has open as its draft whenever it is left, and every test of this
        # origin shares that; the first load leaves this model, and the second, opening the
        # same, is offered nothing.
        await load()
        await load()
        await click("document.querySelector('.tab[data-tab=app]')")
        if not await ev('!!(%s)' % (IN % '.appd-pal-item[data-type=profile]')):
            print('FAIL the App designer has no Profile among its parts')
            return 1

        async def steps():
            parts = MODEL['app']['pages'][0]['components']
            slider = next(c for c in parts if c['type'] == 'time')
            chart, curve = [c for c in parts if c['type'] == 'profile']
            unit = MODEL['simulation']['time_unit']
            nuclides = MODEL['nuclides']
            names = [n if isinstance(n, str) else n['name'] for n in nuclides]
            path = MODEL['farfields'][0]
            cells, layers = int(path['n_f']) + 5, int(path['n_m'])

            # --- the designer, before a run ------------------------------------------------
            e = await editor()
            types = [t for t, _ in e['palette']]
            check(['profile', 'Profile'] in e['palette'] and types.index('profile') == types.index('scene') + 1,
                  'the list of parts has the Profile at %s' % e['palette'])
            check([p[1] for p in e['parts']] == ['time', 'profile', 'profile', 'text'] and not any(p[3] for p in e['parts'])
                  and 'needs' not in (e['status'] or ''),
                  'the example’s page is drawn with %s, and the designer says %s' % (e['parts'], e['status']))
            before = [await view(i, '#panel-app') for i in (0, 1)]
            check(all(v and not v['play'] and not v['slider'] and v['when'] is None and v['scaleOff']
                      and v['said'] == 'Results appear here once the model has run.' for v in before)
                  and [v['title'] for v in before] == [chart['title'], curve['title']],
                  'before a run the pictures say %s' % [[v['title'], v['said'], v['play'], v['slider']] for v in before])

            # The map's settings.
            await click(IN % ('.appd-item[data-id=%s]' % chart['id']))
            e = await editor()
            check(e['head'] == 'Profile'
                  and e['rows'][:9] == ['Title', 'Along', 'Picture', 'Colours', 'Depth', 'Colour scale', 'Scale', 'Length', 'Opens on']
                  and {k: v[0] for k, v in e['props'].items() if k in ('chain', 'view', 'per', 'depth_scale', 'colour_scale', 'scale', 'length', 'nuclide')}
                  == {'chain': 'Rock', 'view': 'map', 'per': 'depth', 'depth_scale': 'log', 'colour_scale': 'blue', 'scale': 'log6', 'length': '', 'nuclide': 'U-238'}
                  and not {'at', 'what', 'times', 'length_unit'} & set(e['props']) and e['problem'] is None,
                  'the map is set by %s: %s' % (e['rows'], {k: v[0] for k, v in e['props'].items()}))
            check(e['options']['chain'] == ['the blocks listed below', 'Rock (far-field path)']
                  and e['options']['view'] == ['a curve along the path', 'a map, along it and into the rock']
                  and e['options']['per'] == ['what each cell holds per metre of depth', 'what each cell holds']
                  and e['options']['colour_scale'] == ['blue', 'green', 'orange', 'grey']
                  and e['options']['nuclide'] == ['all together'] + names
                  and e['props']['length'][1] == 'places by number'
                  and any('Time slider' in n for n in e['notes']),
                  'the map’s choices are %s, and it says %s' % (e['options'], e['notes']))
            # The curve's.
            await click(IN % ('.appd-item[data-id=%s]' % curve['id']))
            e = await editor()
            check(e['rows'][:8] == ['Title', 'Along', 'Picture', 'Of', 'Scale', 'Length', 'Also at', 'Opens on']
                  and e['props']['view'][0] == 'curve' and e['props']['what'][0] == 'all' and e['props']['times'][0] == '100, 1000, 100000'
                  and e['options']['what'] == ['everything at each place', 'what is in the fracture', 'what is in the rock beside it']
                  and not {'at', 'per', 'depth_scale'} & set(e['props']),
                  'the curve is set by %s: %s' % (e['rows'], {k: v[0] for k, v in e['props'].items()}))
            # The (i) of Along and of Picture: each its topic, each leading to the Guide.
            topics = []
            for prop in ('chain', 'view'):
                await click("%s.closest('.appd-row').querySelector('.info-btn')" % (PROP % prop))
                topics.append(json.loads(await ev("""JSON.stringify((() => { const p = document.querySelector('#info-panel');
                  return [p?.querySelector('.info-panel-title')?.textContent ?? null, p?.querySelector('.info-panel-kicker')?.textContent ?? null,
                    [...(p?.querySelectorAll('.info-panel-more') ?? [])].map((a) => a.textContent.trim()).filter((t) => t.includes('A profile on an app')).length,
                    (p?.querySelector('.info-panel-body')?.textContent ?? '').length]; })())""")))
                await click("document.querySelector('#info-panel .info-panel-close')")
            check([t[0] for t in topics] == ['The chain a profile is along', 'A curve or a map'] and all(t[2] == 1 and t[3] > 300 for t in topics),
                  'the two (i) open %s' % topics)
            # The Time slider counts what follows it.
            await click(IN % ('.appd-item[data-id=%s]' % slider['id']))
            e = await editor()
            check(any('Followed on this page by 2 profiles, drawn at it.' in n for n in e['notes']), 'the Time slider says %s' % e['notes'])

            # --- the running app ------------------------------------------------------------
            own = json.loads(await ev(OWN_RUN))
            await click("[...document.querySelectorAll('#panel-app button')].find((b) => b.textContent.includes('Run app'))")
            await click(RUN % '.app-run-go')
            ran = await until("[...document.querySelectorAll('#app-run .profile-view .holdings-when')].filter((w) => !w.hidden && w.textContent).length === 2", 90)
            check(ran, 'the app did not draw its two profiles: %s' % [await view(i) for i in (0, 1)])
            await asyncio.sleep(0.5)
            a, b = await view(0), await view(1)
            when = '10000 %s' % unit
            check(own['at'] == slider['at'] == 10000 and a['when'] == when and b['when'] == when
                  and (await ev((RUN % '.app-time-when') + '.textContent')) == when,
                  'the pictures are at %r and %r, the slider opening at %s' % (a['when'], b['when'], slider['at']))
            check(all(not v['play'] and not v['slider'] and v['nuclides'] == names + ['All together'] and v['nuclide'] == 'U-238'
                      and v['scale'] == 'log6' and not v['scaleOff'] and v['problem'] is None and v['said'] == '' for v in (a, b)),
                  'the strips show %s' % [{k: v[k] for k in ('play', 'slider', 'nuclides', 'nuclide', 'scale', 'said', 'problem')} for v in (a, b)])
            check(a['label'] == '%s · along it and into the rock · %s · U-238' % (chart['title'], when)
                  and b['label'] == '%s · by place · %s · U-238' % (curve['title'], when),
                  'the pictures are called %r and %r' % (a['label'], b['label']))
            # The map: deep in colour at the wall by the inlet, pale deep in the rock at the far end.
            WALL, DEEP = [0.16, 0.2], [0.93, 0.74]
            wall, deep = await pixel(0, WALL), await pixel(0, DEEP)
            check(wall[3] == 255 and deep[3] == 255 and apart(wall, deep) > 90, 'the map is %s at the wall by the inlet and %s deep at the far end' % (wall, deep))

            # --- the pointer ---------------------------------------------------------------
            said = await point(0, 0.3, 0.45)
            cell = re.match(r'^M(\d+)_(\d+): ([\d.e+-]+) Bq/m, ([\d.]+ (?:mm|cm|m)) to ([\d.]+ (?:mm|cm|m)) deep$', said or '')
            check(cell is not None, 'a cell of the map says %r' % said)
            band = await point(0, 0.3, 22 / a['box'][3])
            check(re.match(r'^F\d+: [\d.e+-]+ Bq/m, in the fracture$', band or '') is not None, 'the fracture’s band says %r' % band)
            place = await point(1, 0.55, 0.3)
            check(re.match(r'^F\d+: [\d.e+-]+ Bq, with the rock beside it$', place or '') is not None, 'a place of the curve says %r' % place)
            past = await point(1, 0.97, 0.3)
            check(re.match(r'^F2[1-5]: [\d.e+-]+ Bq, with the rock beside it, past the release point$', past or '') is not None,
                  'a place past the release point says %r' % past)
            await mouse('mouseMoved', 5, 5)

            # --- Save: the numbers ----------------------------------------------------------
            await ev("""(() => { window.__made = URL.createObjectURL; window.__press = HTMLAnchorElement.prototype.click; window.__blob = null; window.__name = null;
              URL.createObjectURL = (b) => { window.__blob = b; return window.__made.call(URL, b); };
              HTMLAnchorElement.prototype.click = function () { window.__name = this.download; }; })()""")
            await click(part(1, '.scene-save'))
            menu = json.loads(await ev(MENU))
            await key('Escape')
            check(menu == [['The picture', False], ['SVG', False], ['PNG', False], ['JPEG', False], ['Copy as picture', False],
                           ['The numbers', False], ['Table (CSV)', False]],
                  'Save offers %s' % menu)
            saved = await save(1, 'Table (CSV)')
            line, head, rows = table(saved['text'])
            told = (await view(1))['said']
            check(saved['name'] == '%s - profile.csv' % curve['title'] and saved['type'] == 'text/csv' and line == '# ' + b['label']
                  and head == ['place', 'number', '10000 year (Bq)', '100 year (Bq)', '1000 year (Bq)', '1e5 year (Bq)']
                  and [r[0] for r in rows] == ['F%d' % (i + 1) for i in range(cells)] and [r[1] for r in rows] == [str(i + 1) for i in range(cells)]
                  and told == 'Saved the numbers at %s.' % when,
                  'the curve’s table is %s (%s): %r, %s, %d rows from %s; the strip says %r' % (saved['name'], saved['type'], line, head, len(rows), rows[:1], told))
            # What the places this side of the release point hold together is what the run says the path holds.
            along = [[number(v) for v in r[2:]] for r in rows]
            sums = [sum(r[c] for r in along[:int(path['n_f'])]) for c in range(4)]
            check(near(sums[0], own['held']['now'], 1e-7) and near(sums[1], own['held']['early'], 1e-7) and near(sums[3], own['held']['late'], 1e-7),
                  'the curve adds up to %s, and the path holds %s' % (sums, own['held']))
            check(all(along[i][0] > along[i + 1][0] > 0 for i in range(cells - 1)) and along[0][1] > 1e6 * along[10][1],
                  'at %s the curve does not fall along the path: %s' % (when, [r[0] for r in along]))
            # The map's: the fracture and every layer, per metre of depth; times the depths, each place is the curve's.
            saved = await save(0, 'Table (CSV)')
            line, head, rows = table(saved['text'])
            grid = [[number(v) for v in r[2:]] for r in rows]
            check(saved['name'] == '%s - profile.csv' % chart['title'] and line == '# ' + a['label']
                  and head == ['place', 'number', 'fracture (Bq/m)'] + ['layer %d (Bq/m)' % j for j in range(1, layers + 1)] and len(rows) == cells,
                  'the map’s table is %s: %r, %s ..., %d rows' % (saved['name'], line, head[:4], len(rows)))
            back = [sum(v * d for v, d in zip(r, own['depth'])) for r in grid]
            check(len(own['depth']) == layers + 1 and all(near(x, y[0], 1e-7) for x, y in zip(back, along)),
                  'the map times its depths is %s, and the curve %s' % (back[:3], [r[0] for r in along[:3]]))
            if cell:
                i, j = int(cell.group(1)), int(cell.group(2))
                check(near(number(cell.group(3)), grid[i - 1][j], 1e-3), 'the pointer was told %s of M%d_%d, and the table has %s' % (cell.group(3), i, j, grid[i - 1][j]))

            # --- Save: the picture ----------------------------------------------------------
            saved = await save(0, 'SVG')
            said = words(saved['text'])
            title = (re.search(r'<title>([^<]*)</title>', saved['text']) or [None, None])[1]
            check(saved['name'] == '%s - profile.svg' % chart['title'] and saved['type'] == 'image/svg+xml' and title == a['label'] and said[0] == a['label']
                  and all(w in said for w in ('Fracture', 'Depth into the rock', 'Fracture cell', 'release point', 'U-238 · Bq/m', '1 cm', '10 cm', '1 m', '10 m'))
                  and len(re.findall(r'<path', saved['text'])) >= cells * (layers + 1),
                  'the map saved as SVG is %s, titled %r, and says %s' % (saved['name'], title, said))
            saved = await save(1, 'SVG')
            said = words(saved['text'])
            check(all(w in said for w in ('U-238 · Bq', 'Fracture cell', 'release point', '10000 year (on show)', '100 year', '1000 year', '1e5 year', '1e11', '1e6'))
                  and '0' not in said,
                  'the curve saved as SVG says %s' % said)
            await choose(part(1, '.holdings-scale'), 'linear')
            saved = await save(1, 'SVG')
            said = words(saved['text'])
            check('0' in said and '1e6' not in said and (await view(1))['scale'] == 'linear' and (await view(0))['scale'] == 'log6',
                  'on a linear scale the curve says %s' % said)
            saved = await save(0, 'PNG')
            check(saved['name'] == '%s - profile.png' % chart['title'] and saved['type'] == 'image/png', 'the map saved as PNG is %s (%s)' % (saved['name'], saved['type']))

            # --- another nuclide, on one part ------------------------------------------------
            # The question is held back on its way to the worker, so that the picture is seen while the reading is on its way:
            # the one it had stays up, and the strip says what is asked for and that it is being read.
            await ev("""(() => { window.__post = Worker.prototype.postMessage;
              Worker.prototype.postMessage = function (m, ...rest) {
                if (m && m.type === 'profile') { setTimeout(() => window.__post.call(this, m, ...rest), 2000); return undefined; }
                return window.__post.call(this, m, ...rest); }; })()""")
            await choose(part(0, '.holdings-family'), 'Th-230')
            mid = await pixel(0, WALL)
            meanwhile = await view(0)
            await ev("Worker.prototype.postMessage = window.__post;")
            got = await until("document.querySelectorAll('#app-run .profile-canvas')[0].getAttribute('aria-label').endsWith('Th-230')", 20)
            a, b = await view(0), await view(1)
            check(mid[3] == 255 and apart(mid, wall) <= 3 and meanwhile['said'] == 'Reading the chain…' and meanwhile['label'].endswith('U-238')
                  and meanwhile['nuclide'] == 'Th-230',
                  'while another nuclide is read the picture is %s at the wall (it was %s), called %r, and the strip says %r of %s'
                  % (mid, wall, meanwhile['label'], meanwhile['said'], meanwhile['nuclide']))
            check(got and a['nuclide'] == 'Th-230' and a['said'] != 'Reading the chain…' and b['nuclide'] == 'U-238' and b['label'].endswith('U-238'),
                  'after another nuclide is chosen: %r and %r, the strip saying %r' % (a['label'], b['label'], a['said']))
            await choose(part(0, '.holdings-family'), '*')
            got = await until("document.querySelectorAll('#app-run .profile-canvas')[0].getAttribute('aria-label').endsWith('all nuclides')", 20)
            saved = await save(0, 'SVG')
            check(got and 'all nuclides · Bq/m' in words(saved['text']), 'all together: %r' % (await view(0))['label'])
            await choose(part(0, '.holdings-family'), 'U-238')
            await until("document.querySelectorAll('#app-run .profile-canvas')[0].getAttribute('aria-label').endsWith('U-238')", 20)

            # --- the page's time --------------------------------------------------------------
            await ev((RUN % '.app-time-range') + '.focus()')
            await key('Home')
            a, b = await view(0), await view(1)
            first = await pixel(0, WALL)
            check(a['when'] == '0 %s' % unit and b['when'] == a['when'] and apart(first, wall) > 60,
                  'at the first time the pictures are at %r and %r, and the map %s at the wall' % (a['when'], b['when'], first))
            await key('End')
            a, b = await view(0), await view(1)
            end = '%s %s' % ('1e6', unit)
            check(a['when'] == end and b['when'] == end and a['label'].split(' · ')[2] == end, 'at the last time: %r, %r, %r' % (a['when'], b['when'], a['label']))
            await click(RUN % '.app-time-play')
            moved = await until("(() => { const w = document.querySelector('#app-run .profile-view .holdings-when').textContent; return w !== %s && w !== %s; })()"
                                % (json.dumps(end), json.dumps('0 %s' % unit)), 10)
            await click(RUN % '.app-time-play')
            a, b = await view(0), await view(1)
            check(moved and a['when'] == b['when'] == await ev((RUN % '.app-time-when') + '.textContent'),
                  'played, the pictures are at %r and %r' % (a['when'], b['when']))

            # --- the page's theme -------------------------------------------------------------
            # At the first time, where the rock is empty and every cell is the ground of the page.
            await ev((RUN % '.app-time-range') + '.focus()')
            await key('Home')
            theme = await ev('document.documentElement.dataset.theme ?? null')

            async def ground():
                # The ground a picture is saved on: the theme's, as the picture on the page has it.
                found = re.search(r'<rect x="0" y="0"[^>]* fill="([^"]+)"', (await save(0, 'SVG'))['text'])
                return found.group(1) if found else None

            seen, grounds = [await pixel(0, WALL)], [await ground()]
            await ev("document.querySelector('#theme').click()")
            await asyncio.sleep(0.5)
            seen.append(await pixel(0, WALL))
            grounds.append(await ground())
            await ev("document.querySelector('#theme').click()")
            await asyncio.sleep(0.5)
            seen.append(await pixel(0, WALL))
            grounds.append(await ground())
            await ev("document.querySelector('#theme').click()")
            await asyncio.sleep(0.5)
            check(max(apart(seen[0], s) for s in seen[1:]) > 150 and apart(seen[0], await pixel(0, WALL)) == 0
                  and (await ev('document.documentElement.dataset.theme ?? null')) == theme,
                  'through the page’s themes the map is %s at the wall' % seen)
            check(all(grounds) and len(set(grounds)) >= 2, 'through the page’s themes a picture is saved on %s' % grounds)
            await click(RUN % '.app-run-edit')

            # --- settings that are not the example's own -----------------------------------------
            # The curve of what is in the fracture, opening on another nuclide; the map by amount, its depths laid out evenly.
            await click(IN % ('.appd-item[data-id=%s]' % curve['id']))
            await choose(PROP % 'what', 'fracture')
            # A part that names no nuclide still has them to choose from, and opens on all of them together.
            await choose(PROP % 'nuclide', '')
            e = await editor()
            check('Opens on' in e['rows'] and e['props'].get('nuclide', [None])[0] == '' and e['options'].get('nuclide') == ['all together'] + names,
                  'with no nuclide named the curve opens on %s of %s' % (e['props'].get('nuclide'), e['options'].get('nuclide')))
            await choose(PROP % 'nuclide', 'Th-230')
            await click(IN % ('.appd-item[data-id=%s]' % chart['id']))
            await choose(PROP % 'per', 'amount')
            await choose(PROP % 'depth_scale', 'linear')
            # And drawn in orange.
            await choose(PROP % 'colour_scale', 'orange')
            e = await editor()
            check({k: e['props'][k][0] for k in ('per', 'depth_scale', 'colour_scale')} == {'per': 'amount', 'depth_scale': 'linear', 'colour_scale': 'orange'}
                  and e['problem'] is None,
                  'the map is now set to %s' % {k: v[0] for k, v in e['props'].items()})
            await click("[...document.querySelectorAll('#panel-app button')].find((b) => b.textContent.includes('Run app'))")
            drawn = "[...document.querySelectorAll('#app-run .profile-view .holdings-when')].filter((w) => !w.hidden && w.textContent).length === 2"
            if not await until(drawn, 3):
                await click(RUN % '.app-run-go')
            again = await until("%s && document.querySelectorAll('#app-run .profile-canvas')[1].getAttribute('aria-label').endsWith('Th-230')" % drawn, 90)
            await ev((RUN % '.app-time-range') + '.focus()')
            await key('End')
            a, b = await view(0), await view(1)
            place = await point(1, 0.55, 0.3)
            check(again and b['nuclide'] == 'Th-230' and a['nuclide'] == 'U-238'
                  and b['label'] == '%s · by place, in the fracture · %s · Th-230' % (curve['title'], end)
                  and re.match(r'^F\d+: [\d.e+-]+ Bq, in the fracture$', place or '') is not None,
                  'the curve of the fracture, opening on Th-230, is %r (%s) and says %r' % (b['label'], b['nuclide'], place))
            # The same point of the map is now a cell deep in the rock, the deepest layers being the thickest, and it holds an amount.
            said = await point(0, 0.3, 0.45)
            even = re.match(r'^M(\d+)_(\d+): ([\d.e+-]+) Bq, ([\d.]+ (?:mm|cm|m)) to ([\d.]+ m) deep$', said or '')
            await mouse('mouseMoved', 5, 5)
            check(even is not None and cell is not None and int(even.group(2)) >= int(cell.group(2)) + 5 and int(cell.group(2)) < 14,
                  'with its depths laid out evenly the map says %r where it said %r' % (said, cell and cell.group(0)))
            # In orange: a cell that holds something is red over green over blue, as no step of the blue scale is.
            r, g, b, _ = json.loads(await ev(PIXEL % (json.dumps('#app-run'), 0, json.dumps([0.3, 0.45]))))
            check(r > g > b and r - b > 30, 'in the orange scale that cell of the map is %s' % [r, g, b])
            # The curve's numbers are the fracture's alone: of the nuclide the map is of, they are the map's first column.
            await choose(part(1, '.holdings-family'), 'U-238')
            await until("document.querySelectorAll('#app-run .profile-canvas')[1].getAttribute('aria-label').endsWith('U-238')", 20)
            line, head, rows = table((await save(1, 'Table (CSV)'))['text'])
            mline, mhead, mrows = table((await save(0, 'Table (CSV)'))['text'])
            check(head[2] == '%s (Bq)' % end and mhead[2:4] == ['fracture (Bq)', 'layer 1 (Bq)'] and len(rows) == len(mrows) == cells
                  and all(near(number(r[2]), number(m[2]), 1e-7) for r, m in zip(rows, mrows)) and number(rows[0][2]) > 0
                  and line == '# %s · by place, in the fracture · %s · U-238' % (curve['title'], end),
                  'the curve of the fracture is %s under %s, and the map’s fracture %s under %s (%r)'
                  % ([r[2] for r in rows[:3]], head[2], [m[2] for m in mrows[:3]], mhead[2:4], line))
            await click(RUN % '.app-run-edit')
            # A chain that is no path has no map: with the blocks listed chosen the picture is a curve, and it stays one.
            await click(IN % ('.appd-item[data-id=%s]' % chart['id']))
            await choose(PROP % 'chain', '')
            await choose(PROP % 'chain', 'Rock')
            e = await editor()
            check(e['props']['chain'][0] == 'Rock' and e['props']['view'][0] == 'curve' and e['problem'] is None,
                  'a map taken off its path and put back is %s, %r' % ({k: v[0] for k, v in e['props'].items() if k in ('chain', 'view')}, e['problem']))

            # --- a column: a transport, in the designer ---------------------------------------
            await ev("document.querySelector('.tab[data-tab=\"model\"]').click()")
            await asyncio.sleep(0.4)
            await ev("""(() => { const t = document.querySelector('#json'); t.value = %s; t.dispatchEvent(new Event('input', { bubbles: true })); })()""" % json.dumps(json.dumps(COLUMN)))
            await asyncio.sleep(0.8)
            await ev("document.querySelector('#apply').click()")
            await asyncio.sleep(0.8)
            await click("document.querySelector('.tab[data-tab=app]')")
            await click(IN % '.appd-item[data-id=c11]')
            e = await editor()
            check(e['options']['chain'] == ['the blocks listed below', 'Column (transport)'] and e['props']['chain'][0] == 'Column.Top'
                  and e['rows'][:6] == ['Title', 'Along', 'Scale', 'Length', 'Also at', 'Opens at']
                  and not {'view', 'what', 'per', 'depth_scale', 'nuclide', 'length_unit'} & set(e['props'])
                  and e['props']['times'][0] == '2, 10' and number(e['props']['at'][0]) == 5 and e['props']['at'][1] == 'the end of the run (year)'
                  and e['props']['title'][1] == 'from its chain' and not any(p[3] for p in e['parts']),
                  'a transport’s profile is set by %s: %s, of %s' % (e['rows'], {k: v[0] for k, v in e['props'].items()}, e['options']['chain']))
            # A length gives the places a distance, and a unit to say it in.
            await typed(PROP % 'length', '6')
            e = await editor()
            check(number(e['props']['length'][0]) == 6 and e['props'].get('length_unit', [None])[0] == 'm' and 'Unit' in e['rows'],
                  'with a length typed: %s' % {k: v[0] for k, v in e['props'].items() if k.startswith('length')})
            await typed(PROP % 'length_unit', 'cm')
            e = await editor()
            check(e['props']['length_unit'][0] == 'cm', 'the unit typed is read as %r' % e['props']['length_unit'][0])
            await typed(PROP % 'times', '2; 10 30')
            e = await editor()
            check(e['props']['times'][0] == '2, 10, 30', 'the times typed are read as %r' % e['props']['times'][0])
            # A part from the list: nothing chosen, and it says so; a chain chosen, and it is content; blocks instead.
            await click(IN % '.appd-pal-item[data-type=profile]')
            e = await editor()
            new = next((p[0] for p in e['parts'] if p[0] not in ('c11', 'c12')), None)
            check(new and e['head'] == 'Profile' and e['problem'] == 'Choose the chain it shows, or list the blocks along it.'
                  and '1 needs setting up' in (e['status'] or '') and e['props']['chain'][0] == '' and 'series-add' in e['props'],
                  'a Profile added says %r under %s, and the designer %r' % (e['problem'], e['head'], e['status']))
            await choose(PROP % 'chain', 'Column.Top')
            e = await editor()
            check(e['problem'] is None and 'needs' not in (e['status'] or '') and 'series-add' not in e['props'] and 'length' in e['props'],
                  'with a chain chosen: %r, %r, %s' % (e['problem'], e['status'], sorted(e['props'])))
            await choose(PROP % 'chain', '')
            e = await editor()
            check(e['problem'] == 'Choose the chain it shows, or list the blocks along it.' and 'series-add' in e['props'] and 'length' not in e['props']
                  and 'A place each, in the order they are listed.' in e['notes'],
                  'with the blocks listed chosen: %r, %s, %s' % (e['problem'], sorted(e['props']), e['notes']))
            # The chain again, with no length; and another part from the list, left as it comes.
            await choose(PROP % 'chain', 'Column.Top')
            await click(IN % '.appd-pal-item[data-type=profile]')
            e = await editor()
            check(len(e['parts']) == 4 and [p[3] for p in e['parts']].count(True) == 1 and '1 needs setting up' in (e['status'] or ''),
                  'with a second part added the designer has %s and says %r' % (e['parts'], e['status']))

            # --- the column, running -----------------------------------------------------------
            await click("[...document.querySelectorAll('#panel-app button')].find((b) => b.textContent.includes('Run app'))")
            ran = await until("[...document.querySelectorAll('#app-run .profile-view .holdings-when')].filter((w) => !w.hidden && w.textContent).length === 3", 60)
            await asyncio.sleep(0.5)
            a, b, plain, c = await view(0), await view(1), await view(2), await view(3)
            check(ran and a['title'] == 'Column' and a['when'] == '5 year' and a['play'] and a['slider'] and not a['playOff'] and a['k'] == 10 and a['max'] == 80
                  and a['nuclides'] == [] and a['scale'] == 'linear' and a['label'] == 'Column · by place · 5 year',
                  'the column is drawn as %s' % {k: a[k] for k in ('title', 'when', 'play', 'slider', 'k', 'max', 'nuclides', 'scale', 'label')})
            saved = await save(0, 'Table (CSV)')
            line, head, rows = table(saved['text'])
            slices = ['Top'] + ['Top_%d' % j for j in range(2, SLICES)] + ['Foot']
            check(saved['name'] == 'Column - profile.csv' and head == ['place', 'distance (cm)', '5 year (mol)', '2 year (mol)', '10 year (mol)', '30 year (mol)']
                  and [r[0] for r in rows] == slices and [number(r[1]) for r in rows] == [0.25 + 0.5 * j for j in range(SLICES)],
                  'the column’s table: %s, %s, %s' % (saved['name'], head, [r[:2] for r in rows]))
            worst = max(abs(number(r[2 + c]) - slice_holds(j + 1, t)) / max(slice_holds(j + 1, t), 1e-6)
                        for j, r in enumerate(rows) for c, t in enumerate((5, 2, 10, 30))) if len(rows) == SLICES and len(head) == 6 else 1
            check(worst < 1e-6, 'a slice is %.3g of itself away from the closed form: %s' % (worst, [r[2] for r in rows]))
            said = await point(0, 0.5, 0.4)
            slot = re.match(r'^(Top(?:_(\d+))?|Foot): ([\d.e+-]+) mol$', said or '')
            check(slot is not None and near(number(slot.group(3)), slice_holds(int(slot.group(2) or 1) if slot.group(1) != 'Foot' else SLICES, 5), 1e-3),
                  'a slice under the pointer says %r' % said)
            await mouse('mouseMoved', 5, 5)
            # Its own strip: the keys, and play.
            await ev(part(0, '.holdings-time') + '.focus()')
            await key('ArrowRight')
            step = (await view(0))['when']
            await key('End')
            a = await view(0)
            check(step == '5.5 year' and a['when'] == '40 year' and a['k'] == 80 and (await view(1))['when'] == '20 year',
                  'a step is %r and the end %r, the other part at %r' % (step, a['when'], (await view(1))['when']))
            await click(part(0, '.holdings-play'))
            playing = (await view(0))['playSays']
            moved = await until("(() => { const k = Number(%s.value); return k > 0 && k < 80; })()" % part(0, '.holdings-time'), 10)
            await click(part(0, '.holdings-play'))
            a = await view(0)
            await asyncio.sleep(0.4)
            check(playing == 'Pause' and moved and a['playSays'] == 'Play' and (await view(0))['k'] == a['k'] and 0 < a['k'] < 80,
                  'played from the end: %r, at place %s, then %r' % (playing, a['k'], a['playSays']))
            # Blocks listed: a place each, off the run's series.
            saved = await save(1, 'Table (CSV)')
            line, head, rows = table(saved['text'])
            check(b['title'] == 'Three listed' and b['when'] == '20 year' and b['label'] == 'Three listed · by place · 20 year'
                  and head == ['place', 'number', '20 year (mol)'] and [r[0] for r in rows] == ['Top', 'Foot', 'Sink']
                  and near(number(rows[0][2]), slice_holds(1, 20), 1e-6) and near(number(rows[1][2]), slice_holds(SLICES, 20), 1e-6)
                  and near(number(rows[2][2]), sink_holds(20), 1e-6),
                  'the blocks listed: %s at %r, %s, %s against %s' % (b['title'], b['when'], head, rows, [slice_holds(1, 20), slice_holds(SLICES, 20), sink_holds(20)]))
            # The pictures saved: the column by its length, in the unit it was given; the part with no length slice by slice,
            # at the end of the run and on the scale a part comes with; the blocks listed a place each, under their names.
            said = words((await save(0, 'SVG'))['text'])
            check(all(w in said for w in ('Distance along it (cm)', 'mol', '%s (on show)' % a['when'], '2 year', '10 year', '30 year')) and 'Top' not in said,
                  'the column saved as SVG says %s' % said)
            said = words((await save(2, 'SVG'))['text'])
            check(plain['title'] == 'Column' and plain['when'] == '40 year' and plain['scale'] == 'log6' and plain['k'] == 80
                  and 'Slice' in said and 'mol' in said and not any('on show' in w for w in said),
                  'the part with no length is %s and says %s' % ({k: plain[k] for k in ('title', 'when', 'scale', 'k')}, said))
            said = words((await save(1, 'SVG'))['text'])
            check(all(w in said for w in ('Place', 'Top', 'Foot', 'Sink', 'mol')), 'the blocks listed saved as SVG say %s' % said)
            # No chain: not connected, and no table to save.
            await click(part(3, '.scene-save'))
            menu = json.loads(await ev(MENU))
            await key('Escape')
            check(c['problem'] == 'This part of the app is not connected to the model.' and c['when'] is None and c['playOff']
                  and next((m for m in menu if m[0].startswith('Table (CSV)')), [None, False])[1] is True,
                  'a part with no chain says %r, and its Save offers %s' % (c['problem'], menu))

            # --- a window as narrow as a phone ---------------------------------------------------
            await window(390, 800)
            await asyncio.sleep(0.6)
            narrow = [await view(i) for i in (0, 1)]
            check(all(v['box'][2] > 200 and v['box'][0] >= v['part'][0] and v['box'][0] + v['box'][2] <= v['part'][0] + v['part'][2] + 0.5
                      and v['part'][0] + v['part'][2] <= 390.5 and v['box'][3] >= 120 for v in narrow),
                  'on a narrow window the pictures are at %s in parts at %s' % ([v['box'] for v in narrow], [v['part'] for v in narrow]))
            await window(1500, 1000)
            await asyncio.sleep(0.4)

            # --- back in the designer: the same run ------------------------------------------------
            await click(RUN % '.app-run-edit')
            await asyncio.sleep(0.5)
            d = await view(0, '#panel-app')
            check(d and d['when'] is not None and d['label'].startswith('Column · by place · ') and d['said'] == '',
                  'back in the designer the column is %s' % (d and {k: d[k] for k in ('when', 'label', 'said')}))

            # --- a chain the run does not have ---------------------------------------------------------
            await ev("document.querySelector('.tab[data-tab=\"model\"]').click()")
            await asyncio.sleep(0.4)
            await ev("""(() => { const t = document.querySelector('#json'); t.value = %s; t.dispatchEvent(new Event('input', { bubbles: true })); })()""" % json.dumps(json.dumps(OFF)))
            await asyncio.sleep(0.8)
            await ev("document.querySelector('#apply').click()")
            await asyncio.sleep(0.8)
            await click("document.querySelector('.tab[data-tab=app]')")
            e = await editor()
            await click("[...document.querySelectorAll('#panel-app button')].find((b) => b.textContent.includes('Run app'))")
            ran = await until("[...document.querySelectorAll('#app-run .profile-view .holdings-when')].filter((w) => !w.hidden && w.textContent).length === 1", 60)
            await asyncio.sleep(0.5)
            off, listed = await view(0), await view(1)
            check(ran and not any(p[3] for p in e['parts']) and off['title'] == 'Column' and off['when'] is None and off['playOff']
                  and off['said'] == "'Column' is switched off, or is no chain in this run: it has no compartments to show.",
                  'a transport that is switched off is drawn as %s' % {k: off[k] for k in ('title', 'when', 'playOff', 'said', 'problem')})
            check(listed['title'] == 'Sink' and listed['label'].startswith('Sink · by place · ') and listed['said'] in ('', 'Nothing above zero to show.'),
                  'a part of one block listed is called %r, %r, and says %r' % (listed['title'], listed['label'], listed['said']))
            await click(RUN % '.app-run-edit')

            await ev("URL.createObjectURL = window.__made; HTMLAnchorElement.prototype.click = window.__press;")
            errors = await ev('window.__errors')
            check(not errors, 'the page raised: %s' % errors)

        # A check that meets a page it did not expect says so; what was found before it is still said.
        try:
            await steps()
        except Exception as error:  # noqa: BLE001
            failures.append('the test stopped: %s: %s' % (type(error).__name__, error))

        # What this visit leaves the next one. Loaded afresh, the page is offered the model this
        # test edited, and discards it, out of the models put aside as well; closed, it leaves
        # the example as it comes, as any visit does.
        await window(1500, 1000)
        await load()
        await ev("[...document.querySelectorAll('#draft-offer button')].find((b) => b.textContent.trim() === 'Discard')?.click()")
        await cmd('Target.closeTarget', {'targetId': target})
        total = passed[0] + len(failures)
        for f in failures:
            print('FAIL', f)
        print('%d/%d checks passed' % (passed[0], total))
        return 1 if failures else 0


sys.exit(asyncio.run(main()))
