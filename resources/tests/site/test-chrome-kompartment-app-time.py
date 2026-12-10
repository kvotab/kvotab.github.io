"""Kompartment: one time for a page of an app.

A Time slider gives its page a time on show: one of the run's output times,
which whoever uses the app moves, and at which every part of the page that
follows it is read. A chart marks it and a click on the chart moves it; a
value, a gauge and a bar chart show their number at it where they read At the
time on show; a table has a row at it; a scene is drawn at it and puts its own
slider away. See kompartment/src/ui/appclock.js, appwidgets.js, apprun.js and
chart.js, and `timeParts` in kompartment/src/domain/apps.js.

Checked with real presses, drags and keys, on the bundled biosphere model,
whose app has a page, Through time, laid out round a Time slider:
  - in the designer the part is in the list of parts, and before a run the
    page's slider waits and says so; its settings are a label, where it opens
    and what on the page follows it; a scene on the page says its time is the
    slider's and offers no Opens at of its own;
  - a value set to read At the time on show on a page with no Time slider says
    what it is missing, on the page and in the count over it; a Time slider
    added to that page serves it, and Undo takes both back;
  - Opens at, typed with a decimal comma, is read when the box is left;
  - the running app opens the page at the time its slider says: the slider,
    the time beside it, the value and the bars with the time under them, the
    table's row and the scene are all at it; the value is the bar of the same
    series, and the scene's shape holds what the table's row says it does;
  - at the first output time the doses are nought and the repository holds
    what the model file starts it with; Home, End and the arrow keys move the
    time, and a press on the track goes there;
  - a line down the chart, in the ink of the page's text, is where the time
    is: two decades along the logarithmic axis are as far from 100 to 10,000
    years as from 10,000 to a million, and on a light page it is in that
    page's ink;
  - the scene's picture is painted at the time: a shape that holds none of
    the nuclide at the first output time is in the palest colour of the
    look's ramp, and in two others at two later times;
  - a time between two of the table's rows has a row put in for it, in its
    place, and a time that is one of them marks that row and adds none; the
    marked row is tinted and has a bar at its head;
  - play steps through the run and every part follows; a second press pauses
    it; at the last time it starts again from the first; a press on the chart
    while it plays takes the time over;
  - a click on the chart moves the time there, a drag zooms and leaves it, and
    a double-click shows everything again and leaves it too;
  - saving the run from the scene's menu stops the page playing, and leaves
    the time where it stopped; a moving picture saved there is of every time
    play steps through, its first and its last filled as the page is at those
    times, while the page and the picture on it stay at the page's time;
  - a page left while it plays stops playing: back on it the time is where it
    was left, and stays;
  - a page without a Time slider is as it was: its scene has its own play
    button and slider, at its own time; the time is kept across the app's
    pages and through a new run at other controls, whose numbers it then shows;
  - on a window as narrow as a phone the slider fits its part, and on a wide
    one it is level with its play button and takes the row from it to the end;
  - back in the designer the page stands where it opens, its slider not to be
    moved; a value reading the time on show on a page with no Time slider
    shows the end of the run, and says what it is missing;
    a table made too short for its rows keeps the row at the time on
    show in sight, when it is drawn and as the time moves, by scrolling its
    own box; and the page raised nothing.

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

IN = "document.querySelector('#panel-app %s')"
PROP = "document.querySelector('#panel-app [data-prop=%s]')"
RUN = "document.querySelector('#app-run %s')"
DESIGNER_PAGE = "[...document.querySelectorAll('#panel-app .appd-pages:not(.appd-scenes) .appd-page')].find((b) => b.textContent.trim() === %s)"
RUN_PAGE = "[...document.querySelectorAll('#app-run .app-run-page')].find((b) => b.textContent === %s)"

# The designer: its pages, its parts and what the settings beside them say.
EDITOR = """JSON.stringify((() => {
  const q = (s) => document.querySelector('#panel-app ' + s);
  const all = (s) => [...document.querySelectorAll('#panel-app ' + s)];
  const flash = document.querySelector('#flash');
  return {
    pages: all('.appd-pages:not(.appd-scenes) .appd-page:not(.appd-page-add)').map((b) => b.textContent.trim()),
    page: all('.appd-pages:not(.appd-scenes) .appd-page.is-on').map((b) => b.textContent.trim())[0] ?? null,
    palette: all('.appd-pal-item').map((b) => [b.dataset.type, b.textContent.trim()]),
    parts: all('.appd-item').map((i) => [i.dataset.id, i.querySelector('.app-part')?.dataset.type ?? null, i.classList.contains('is-selected'), i.classList.contains('has-problem')]),
    head: q('.appd-props-head b')?.textContent ?? null,
    props: Object.fromEntries(all('[data-prop]').map((e) => [e.dataset.prop, [e.value ?? null, e.placeholder ?? null]])),
    notes: all('.appd-props .appd-note').map((p) => p.textContent),
    problem: q('.appd-problem')?.textContent ?? null,
    status: q('.appd-status')?.textContent ?? null,
    undo: document.querySelector('#undo').title,
    flash: flash && !flash.hidden ? flash.textContent : null,
  };
})())"""

# A page with a Time slider, wherever it is drawn: the slider and every part that follows it.
SHOWN = """JSON.stringify((() => {
  const root = document.querySelector(%s);
  const q = (s) => root.querySelector(s);
  const all = (s) => [...root.querySelectorAll(s)];
  const range = q('.app-time-range');
  const scene = q('.scene-view');
  const shown = (e) => !!e && getComputedStyle(e).display !== 'none';
  return {
    page: all('.app-run-page.is-on').map((b) => b.textContent)[0] ?? null,
    k: range ? Number(range.value) : null, max: range ? Number(range.max) : null, off: range ? range.disabled : null,
    said: range?.getAttribute('aria-valuetext') ?? null, label: range?.getAttribute('aria-label') ?? null,
    when: q('.app-time-when')?.textContent ?? null, waiting: q('.app-time')?.classList.contains('is-waiting') ?? null,
    glyph: q('.app-time-play')?.textContent ?? null, play: q('.app-time-play')?.getAttribute('aria-label') ?? null, playOff: q('.app-time-play')?.disabled ?? null,
    value: q('.app-value .app-value-number')?.textContent ?? null, valueAt: q('.app-value .app-value-caption')?.textContent ?? null,
    bars: all('.app-bar-row').map((r) => [r.querySelector('.app-bar-label').textContent, r.querySelector('.app-bar-value').textContent]),
    barsAt: q('.app-bars .app-value-caption')?.textContent ?? null,
    head: all('.app-table-grid thead th').map((th) => th.textContent.trim()),
    rows: all('.app-table-grid tbody tr').map((r) => ({ now: r.classList.contains('is-now'), current: r.getAttribute('aria-current'),
      time: r.querySelector('th').textContent, cells: [...r.querySelectorAll('td')].map((td) => td.textContent) })),
    inSight: (() => { const row = q('.app-table-grid tr.is-now'); const box = q('.app-table-wrap'); if (!row || !box) return null;
      const a = row.getBoundingClientRect(); const b = box.getBoundingClientRect(); const head = q('.app-table-grid thead').getBoundingClientRect().height;
      return a.top >= b.top + head - 1 && a.bottom <= b.bottom + 1; })(),
    scroll: q('.app-table-wrap') ? [q('.app-table-wrap').scrollTop, q('.app-table-wrap').scrollHeight - q('.app-table-wrap').clientHeight] : null,
    rowLook: (() => { const now = q('.app-table-grid tr.is-now th'); const plain = q('.app-table-grid tbody tr:not(.is-now) th'); if (!now || !plain) return null;
      const a = getComputedStyle(now); const b = getComputedStyle(plain);
      return { tint: a.backgroundColor, plain: b.backgroundColor, bar: a.boxShadow, weight: [a.fontWeight, b.fontWeight] }; })(),
    scene: scene ? { when: scene.querySelector('.holdings-when').textContent, caption: scene.querySelector('.scene-canvas').getAttribute('aria-label'),
      play: shown(scene.querySelector('.holdings-play')), slider: shown(scene.querySelector('.holdings-time')), k: Number(scene.querySelector('.holdings-time').value),
      nuclide: scene.querySelector('.holdings-family').value, readout: scene.querySelector('.scene-readout').textContent,
      save: shown(scene.querySelector('.scene-save')) } : null,
    problems: all('.app-part-problem').map((p) => p.textContent),
  };
})())"""

# Where the chart's line of the time on show is: the column of its canvas with the longest run of the ink of text.
MARK = """JSON.stringify((() => {
  const host = document.querySelector(%s + ' .app-chart-host');
  const canvas = host.querySelector('canvas');
  const probe = document.createElement('span');
  probe.style.color = getComputedStyle(host).getPropertyValue('--text-primary').trim();
  host.append(probe);
  const ink = getComputedStyle(probe).color.match(/[\\d.]+/g).slice(0, 3).map(Number);
  probe.remove();
  const { width, height } = canvas;
  const data = canvas.getContext('2d').getImageData(0, 0, width, height).data;
  let at = -1, most = 0;
  for (let x = 0; x < width; x++) {
    let n = 0;
    for (let y = 0; y < height; y++) {
      const i = 4 * (y * width + x);
      if (data[i] === ink[0] && data[i + 1] === ink[1] && data[i + 2] === ink[2]) n++;
    }
    if (n > most) { most = n; at = x; }
  }
  const box = canvas.getBoundingClientRect();
  const ratio = width / box.width;
  return { x: at / ratio, run: most / ratio, height: box.height, ink, box: [box.x, box.y, box.width, box.height] };
})())"""

# The colour of a scene's picture at a place given as fractions of its box, with the ground of the page it is on and
# the palest colour of the ramp its look fills shapes from.
PAINTED = """JSON.stringify((() => {
  const canvas = document.querySelector(%s + ' .scene-canvas');
  const colour = (token) => {
    const probe = document.createElement('span');
    probe.style.color = getComputedStyle(canvas).getPropertyValue(token).trim();
    canvas.parentNode.append(probe);
    const c = getComputedStyle(probe).color.match(/[\\d.]+/g).slice(0, 3).map(Number);
    probe.remove();
    return c;
  };
  const [fx, fy] = %s;
  const at = [...canvas.getContext('2d').getImageData(Math.round(fx * canvas.width), Math.round(fy * canvas.height), 1, 1).data].slice(0, 3);
  return { at, ground: colour('--surface-1'), palest: colour('--held-1'), size: [canvas.clientWidth, canvas.clientHeight] };
})())"""

# A GIF the page saved, read by the browser's own decoder: how many pictures it has, and the colour of the first and
# of the last at a place given as fractions of the picture on screen, under the line that says what it is of.
MOVING = """(async () => {
  const blob = window.__blob;
  const decoder = new ImageDecoder({ data: await blob.arrayBuffer(), type: 'image/gif' });
  await decoder.tracks.ready;
  await decoder.completed;
  const track = decoder.tracks.selectedTrack;
  const out = { name: window.__name, type: blob.type, frames: track.frameCount, size: null, at: {} };
  const [fx, fy] = %s;
  const [w, h] = %s;
  for (const i of [0, track.frameCount - 1]) {
    const { image } = await decoder.decode({ frameIndex: i });
    out.size = [image.displayWidth, image.displayHeight];
    const canvas = new OffscreenCanvas(image.displayWidth, image.displayHeight);
    const ctx = canvas.getContext('2d');
    ctx.drawImage(image, 0, 0);
    const scale = image.displayWidth / w;
    const head = image.displayHeight - Math.round(h * scale);
    out.at[i === 0 ? 'first' : 'last'] = [...ctx.getImageData(Math.round(fx * w * scale), head + Math.round(fy * h * scale), 1, 1).data].slice(0, 3);
    out.head = head / scale;
    image.close();
  }
  return JSON.stringify(out);
})()"""

MENU = """JSON.stringify([...document.querySelectorAll('.menu-layer .menu-panel:last-child .menu-item')].map((b) => [b.textContent.trim(), b.disabled]))"""
PICK = "[...document.querySelectorAll('.menu-layer .menu-panel:last-child .menu-item')].find((b) => b.textContent.trim() === %s)"

THROUGH = 'Through time'
NUCLIDES = ['I-129', 'Cl-36', 'Tc-99', 'Se-79']


def number(text):
    """A number as the page writes one."""
    return float(str(text).replace('−', '-').replace(',', ''))


def near(a, b, tol=2e-3):
    return abs(a - b) <= tol * max(abs(a), abs(b), 1e-300)


def apart(a, b):
    """How far two colours are from each other: the most any of red, green and blue differs by."""
    return max(abs(x - y) for x, y in zip(a, b))


# A place in the section's rock, clear of its name and of the repository drawn in it.
ROCK = [0.36, 0.36]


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

        async def mouse(kind, x, y, buttons=0, clicks=1):
            await cmd('Input.dispatchMouseEvent', {'type': kind, 'x': x, 'y': y,
                      'button': 'left' if kind != 'mouseMoved' or buttons else 'none',
                      'buttons': buttons, 'clickCount': clicks}, session)

        async def press(x, y, clicks=1, pause=0.3):
            await mouse('mouseMoved', x, y)
            for n in range(1, clicks + 1):
                await mouse('mousePressed', x, y, 1, n)
                await mouse('mouseReleased', x, y, 0, n)
            await asyncio.sleep(pause)

        async def drag(x0, y0, x1, y1, steps=6):
            await mouse('mouseMoved', x0, y0)
            await mouse('mousePressed', x0, y0, 1)
            for i in range(1, steps + 1):
                await mouse('mouseMoved', x0 + (x1 - x0) * i / steps, y0 + (y1 - y0) * i / steps, 1)
                await asyncio.sleep(0.03)
            await mouse('mouseReleased', x1, y1, 0)
            await asyncio.sleep(0.4)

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
            if name == 'Enter':
                await cmd('Input.dispatchKeyEvent', dict(base, type='char', text='\r'), session)
            await cmd('Input.dispatchKeyEvent', dict(base, type='keyUp'), session)
            if pause:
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

        async def shown(root='#app-run'):
            return json.loads(await ev(SHOWN % json.dumps(root)))

        async def mark(root='#app-run'):
            # A frame for the chart to have drawn what it was last told.
            await ev('new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)))')
            return json.loads(await ev(MARK % json.dumps(root)))

        async def painted(root='#app-run'):
            await ev('new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)))')
            return json.loads(await ev(PAINTED % (json.dumps(root), json.dumps(ROCK))))

        async def to(k):
            """The time at place `k`, by the keys: Home, and a step for each place."""
            await ev((RUN % '.app-time-range') + '.focus()')
            await key('Home', pause=0)
            for _ in range(k):
                await key('ArrowRight', pause=0)
            await asyncio.sleep(0.25)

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
        if not await ev('!!(%s)' % (IN % '.appd-pal-item[data-type=time]')):
            print('FAIL the App designer has no Time slider among its parts')
            return 1

        async def steps():
            page = next(p for p in MODEL['app']['pages'] if p['name'] == THROUGH)
            slider = next(c for c in page['components'] if c['type'] == 'time')
            value = next(c for c in page['components'] if c['type'] == 'value')
            scene = next(c for c in page['components'] if c['type'] == 'scene')
            table = next(c for c in page['components'] if c['type'] == 'table')
            unit = MODEL['simulation']['time_unit']
            points = MODEL['simulation']['output_points']
            start = float(next(c for c in MODEL['compartments'] if c['name'] == 'Repository')['initial']['I-129'])

            # --- the designer, before a run -----------------------------------------
            e = await editor()
            types = [t for t, _ in e['palette']]
            check(['time', 'Time slider'] in e['palette'] and types.index('time') < types.index('chart') and types.index('time') > types.index('slider'),
                  'the list of parts has the Time slider at %s' % e['palette'])
            check(e['pages'][-1] == THROUGH, 'the example’s pages are %s' % e['pages'])
            await click(DESIGNER_PAGE % json.dumps(THROUGH))
            e = await editor()
            s = await shown('#panel-app')
            check(e['page'] == THROUGH and [p[1] for p in e['parts']].count('time') == 1 and not any(p[3] for p in e['parts'])
                  and 'needs' not in (e['status'] or ''),
                  'the page %s is drawn with %s, and the designer says %s' % (e['page'], e['parts'], e['status']))
            check(s['off'] is True and s['playOff'] is True and s['waiting'] is True and s['when'] == 'after a run' and s['k'] == 0 and s['label'] == slider['label'],
                  'before a run the slider is %s' % {k: s[k] for k in ('off', 'playOff', 'waiting', 'when', 'k', 'label')})
            check(s['scene'] and not s['scene']['play'] and not s['scene']['slider'] and s['scene']['save'],
                  'before a run the scene’s strip shows %s' % s['scene'])

            # The slider's settings: a label, where it opens, and what follows it.
            await click(IN % ('.appd-item[data-id=%s]' % slider['id']))
            e = await editor()
            note = ' '.join(e['notes'])
            check(e['head'] == 'Time slider' and e['props'].get('label', [None])[0] == slider['label']
                  and number(e['props']['at'][0]) == slider['at'] and e['props']['at'][1] == 'the end of the run (%s)' % unit
                  and 'target' not in e['props'] and 'min' not in e['props'],
                  'the Time slider is set by %s under %s' % (e['props'], e['head']))
            check('2 results read at the time on show' in note and 'a chart, which marks it' in note and 'a table, with a row at it' in note
                  and 'a scene, drawn at it' in note,
                  'its settings say what follows it: %s' % note)
            # A scene on the page: its time is the slider's.
            await click(IN % ('.appd-item[data-id=%s]' % scene['id']))
            e = await editor()
            check('at' not in e['props'] and 'nuclide' in e['props'] and any('Time slider' in n for n in e['notes']),
                  'a scene on the page is set by %s and says %s' % (sorted(e['props']), e['notes']))
            # And a value: At the time on show is among what it reads.
            await click(IN % ('.appd-item[data-id=%s]' % value['id']))
            e = await editor()
            reads = await ev("[...%s.options].map((o) => [o.value, o.textContent])" % (PROP % 'statistic'))
            check(e['props']['statistic'][0] == 'now' and ['now', 'At the time on show'] in reads and 'at' not in e['props'] and e['problem'] is None,
                  'the value reads %s of %s, with %s' % (e['props']['statistic'], reads, e['problem']))

            # --- a result read at the time on show, on a page without a Time slider ----
            await click(DESIGNER_PAGE % json.dumps('Dose'))
            await click(IN % '.appd-item[data-id=c7]')
            await choose(PROP % 'statistic', 'now')
            e = await editor()
            c7 = next(p for p in e['parts'] if p[0] == 'c7')
            on_page = await ev("document.querySelector('#panel-app .appd-item[data-id=c7] .app-part-problem')?.textContent ?? null")
            check(e['problem'] and 'no Time slider' in e['problem'] and c7[3] and on_page == e['problem'] and '1 needs setting up' in e['status'],
                  'a value reading the time on show with no Time slider: %r, on the page %r, %s' % (e['problem'], on_page, e['status']))
            # A Time slider added to the page serves it.
            before = len(e['parts'])
            await click(IN % '.appd-pal-item[data-type=time]')
            e = await editor()
            added = [p for p in e['parts'] if p[1] == 'time']
            check(len(e['parts']) == before + 1 and len(added) == 1 and added[0][2] and e['head'] == 'Time slider'
                  and e['props']['at'] == ['', 'the end of the run (%s)' % unit] and e['props']['label'] == ['', 'Time']
                  and 'needs' not in e['status'] and not next(p for p in e['parts'] if p[0] == 'c7')[3]
                  and 'add a time slider' in e['undo'],
                  'a Time slider clicked in the list: %s, set by %s, %s, undo %r' % (e['parts'], e['props'], e['status'], e['undo']))
            note = ' '.join(e['notes'])
            check('a result read at the time on show' in note and 'a chart, which marks it' in note and 'scene' not in note.split('.')[0],
                  'the new slider says what follows it: %s' % note)
            # Opens at, typed as people here type a number, is read when the box is left.
            await typed(PROP % 'at', '2,5e3')
            still = await ev("document.activeElement === %s" % (PROP % 'at'))
            await key('Enter')
            e = await editor()
            check(still and e['props']['at'][0] == '2500' and e['flash'] is None, 'Opens at typed as 2,5e3 is %s, the box kept while typed in %s, %s' % (e['props'].get('at'), still, e['flash']))
            await typed(PROP % 'at', 'soon')
            await key('Enter')
            e = await editor()
            check(e['props']['at'][0] == '2500' and 'not a number' in (e['flash'] or ''), 'Opens at typed as a word: %s, %s' % (e['props'].get('at'), e['flash']))
            # Undo takes the time, the slider and the reading back, in three steps.
            for _ in range(3):
                await click("document.querySelector('#undo')")
            e = await editor()
            check(len(e['parts']) == before and not any(p[1] == 'time' for p in e['parts']) and 'needs' not in e['status'],
                  'undone, the page has %s and the designer says %s' % (e['parts'], e['status']))

            # --- the running app ------------------------------------------------------
            await click(DESIGNER_PAGE % json.dumps(THROUGH))
            await click("[...document.querySelectorAll('#panel-app button')].find((b) => b.textContent.includes('Run app'))")
            ran = await until("(() => { const r = %s; return !!r && !r.disabled; })()" % (RUN % '.app-time-range'), 40)
            await asyncio.sleep(0.8)
            s = await shown()
            check(ran and s['page'] == THROUGH and s['max'] == points - 1 and not s['off'] and not s['playOff'] and not s['waiting'],
                  'the app does not open on the page with a run: %s' % {k: s[k] for k in ('page', 'k', 'max', 'off', 'playOff', 'waiting')})
            opens = '%s %s' % ('{:g}'.format(slider['at']), unit)
            marked = [r for r in s['rows'] if r['now']]
            check(s['when'] == opens and s['said'] == opens and 0 < s['k'] < points - 1 and s['glyph'] == '▶' and s['play'] == 'Play',
                  'the page opens at %r (%r to a screen reader), place %s, its button %r: its slider says %s' % (s['when'], s['said'], s['k'], s['glyph'], slider['at']))
            check(s['valueAt'] == 'at ' + opens and ('at ' + opens) in (s['barsAt'] or '') and s['scene']['when'] == opens and opens in s['scene']['caption']
                  and len(marked) == 1 and number(marked[0]['time']) == slider['at'] and marked[0]['current'] == 'true',
                  'the parts are at: the value %r, the bars %r, the scene %r, the table %s' % (s['valueAt'], s['barsAt'], s['scene']['when'], [r['time'] for r in marked]))
            check([b[0] for b in s['bars']] == NUCLIDES and s['value'] == s['bars'][0][1] and number(s['value']) > 0,
                  'the value is %s and the bars are %s' % (s['value'], s['bars']))
            check(not s['scene']['play'] and not s['scene']['slider'] and s['scene']['save'] and s['scene']['nuclide'] == scene['nuclide'],
                  'on a page with a Time slider the scene’s strip shows %s' % s['scene'])
            check(len(s['rows']) == table['rows'] and s['inSight'] and s['head'][0] == 'Time (%s)' % unit and not s['problems'],
                  'the table has %d rows under %s, its marked row in sight %s; problems %s' % (len(s['rows']), s['head'], s['inSight'], s['problems']))
            # The scene's shape holds what the table's row says it does: two parts, read two ways.
            sbox = await box_of(RUN % '.scene-canvas')
            await mouse('mouseMoved', sbox[0] + sbox[2] / 2, sbox[1] + sbox[3] / 2)
            await asyncio.sleep(0.3)
            said = (await shown())['scene']['readout']
            col = s['head'].index('Geosphere Bq') - 1 if 'Geosphere Bq' in s['head'] else None
            m = re.match(r'Geosphere: ([\d.e+-]+) Bq', said or '')
            check(m and col is not None and near(number(m.group(1)), number(marked[0]['cells'][col])),
                  'the scene says %r; the table’s row at the time has %s under %s' % (said, marked and marked[0]['cells'], s['head']))
            await mouse('mouseMoved', 5, 5)

            # --- the keys, and a press on the track -------------------------------------
            opened = s
            await ev((RUN % '.app-time-range') + '.focus()')
            await key('ArrowRight')
            await key('ArrowRight')
            s = await shown()
            check(s['k'] == opened['k'] + 2 and number(s['when'].split()[0]) > slider['at'] and s['valueAt'] == 'at ' + s['when'] and s['scene']['when'] == s['when']
                  and s['value'] != opened['value'],
                  'two presses of the right arrow: place %s at %r, the value %s at %r, the scene at %r' % (s['k'], s['when'], s['value'], s['valueAt'], s['scene']['when']))
            await key('Home')
            s = await shown()
            first = [r for r in s['rows'] if r['now']]
            check(s['k'] == 0 and s['when'] == '0 ' + unit and s['value'] == '0' and all(b[1] == '0' for b in s['bars']),
                  'at the first output time: %r, the value %s, the bars %s' % (s['when'], s['value'], s['bars']))
            check(len(first) == 1 and first[0]['time'] == '0' and near(number(first[0]['cells'][0]), start) and all(number(c) == 0 for c in first[0]['cells'][1:])
                  and len(s['rows']) == table['rows'],
                  'at the first output time the table’s row is %s of %d; the repository starts with %s' % (first, len(s['rows']), start))
            empty = await painted()
            await key('End')
            s = await shown()
            check(s['k'] == points - 1 and number(s['when'].split()[0]) == MODEL['simulation']['end_time'] and s['rows'][-1]['now'] and number(s['value']) > 0,
                  'at the last output time: place %s, %r, the value %s' % (s['k'], s['when'], s['value']))
            last = await painted()
            track = await box_of(RUN % '.app-time-range')
            await press(track[0] + track[2] * 0.25, track[1] + track[3] / 2)
            s = await shown()
            check(abs(s['k'] - 0.25 * (points - 1)) <= 3 and s['valueAt'] == 'at ' + s['when'],
                  'a press a quarter along the track goes to place %s of %s' % (s['k'], points - 1))

            # --- the line on the chart -----------------------------------------------------
            # 100, 10,000 and a million years are a third and two thirds of the way along the run's
            # places and at its end: two decades apart on a logarithmic axis, and so as far apart.
            third = (points - 1) // 3
            places = {}
            for k in (third, 2 * third, points - 1):
                await to(k)
                s = await shown()
                places[k] = (await mark(), number(s['when'].split()[0]))
            xs = [places[k][0]['x'] for k in (third, 2 * third, points - 1)]
            times = [places[k][1] for k in (third, 2 * third, points - 1)]
            m0 = places[third][0]
            check(times == [100, 10000, 1e6] and all(p[0]['run'] > 0.5 * p[0]['height'] for p in places.values()),
                  'the chart’s line: at %s it runs %s of a canvas %s high' % (times, [round(p[0]['run']) for p in places.values()], m0['height']))
            check(xs[0] < xs[1] < xs[2] and abs((xs[2] - xs[1]) - (xs[1] - xs[0])) <= 1.5,
                  'the line is at %s for %s: two decades are %s and %s wide' % (xs, times, xs[1] - xs[0], xs[2] - xs[1]))

            # --- the scene's picture is painted at the time -----------------------------------
            await to(2 * third)
            full = await painted()
            check(empty['at'] == empty['palest'] and empty['palest'] != empty['ground'] and apart(full['at'], empty['at']) > 40 and apart(last['at'], empty['at']) > 10
                  and apart(full['at'], last['at']) > 20,
                  'the rock of the section is painted %s at the first time, the palest of the ramp being %s; %s at 10,000 years and %s at the last time'
                  % (empty['at'], empty['palest'], full['at'], last['at']))

            # --- a table's row put in ---------------------------------------------------------
            own = [r['time'] for r in (await shown())['rows']]
            await to(third + 7)
            s = await shown()
            put = [i for i, r in enumerate(s['rows']) if r['now']]
            order = [number(r['time']) for r in s['rows']]
            check(len(s['rows']) == table['rows'] + 1 and len(put) == 1 and s['rows'][put[0]]['time'] == s['when'].split()[0] and order == sorted(order)
                  and [r['time'] for i, r in enumerate(s['rows']) if i != put[0]] == own and s['inSight'],
                  'at %r the table has %d rows, %s marked: %s' % (s['when'], len(s['rows']), put, [r['time'] for r in s['rows']]))
            look = s['rowLook']
            check(look and look['tint'] != look['plain'] and look['bar'] != 'none' and int(look['weight'][0]) > int(look['weight'][1]),
                  'the row at the time on show looks %s' % look)
            cells = s['rows'][put[0]]['cells']
            below, above = s['rows'][put[0] - 1]['cells'], s['rows'][put[0] + 1]['cells']
            check(number(below[0]) >= number(cells[0]) >= number(above[0]) and number(below[3]) <= number(cells[3]) <= number(above[3]),
                  'the row put in holds %s between %s and %s' % (cells, below, above))
            await to(2 * third)
            s = await shown()
            check(len(s['rows']) == table['rows'] and [r['time'] for r in s['rows']] == own and [r['time'] for r in s['rows'] if r['now']] == ['10000'],
                  'back at one of its own times the table has %s' % [(r['time'], r['now']) for r in s['rows']])

            # --- a click on the chart, a drag and a double-click ----------------------------------
            cbox = m0['box']
            x = cbox[0] + cbox[2] * 0.45
            await press(x, cbox[1] + cbox[3] * 0.5)
            s = await shown()
            at = await mark()
            check(s['k'] != 2 * third and abs(at['x'] - (x - cbox[0])) <= 3 and s['valueAt'] == 'at ' + s['when'] and s['scene']['when'] == s['when'],
                  'a click on the chart at %s: the time is %r at place %s and the line at %s' % (x - cbox[0], s['when'], s['k'], at['x']))
            clicked = s
            await drag(cbox[0] + cbox[2] * 0.3, cbox[1] + cbox[3] * 0.3, cbox[0] + cbox[2] * 0.6, cbox[1] + cbox[3] * 0.7)
            s = await shown()
            zoomed = await mark()
            check(s['k'] == clicked['k'] and s['when'] == clicked['when'] and abs(zoomed['x'] - at['x']) > 20,
                  'a drag on the chart: the time %r at place %s, the line at %s where it was at %s' % (s['when'], s['k'], zoomed['x'], at['x']))
            # Long enough after the click that the next press begins a pair of its own.
            await asyncio.sleep(1.1)
            await press(cbox[0] + cbox[2] * 0.4, cbox[1] + cbox[3] * 0.5, clicks=2)
            s = await shown()
            back = await mark()
            check(s['k'] == clicked['k'] and abs(back['x'] - at['x']) <= 1,
                  'a double-click on the chart: the time %r at place %s (it was %s), the line at %s (it was at %s before the zoom)'
                  % (s['when'], s['k'], clicked['k'], back['x'], at['x']))

            # --- play ---------------------------------------------------------------------------
            await to(40)
            await click(RUN % '.app-time-play', pause=0.05)
            seen = []
            for _ in range(6):
                await asyncio.sleep(0.25)
                p = await shown()
                seen.append(p)
            ks = [p['k'] for p in seen]
            check(all(p['glyph'] == '❚❚' and p['play'] == 'Pause' for p in seen) and ks == sorted(ks) and ks[0] > 40 and ks[-1] > ks[0]
                  and all((k - 40) % 2 == 0 for k in ks),
                  'played from place 40 the slider goes through %s, its button %s' % (ks, [p['glyph'] for p in seen]))
            check(all(p['scene']['when'] == p['when'] and p['valueAt'] == 'at ' + p['when'] and len([r for r in p['rows'] if r['now']]) == 1 for p in seen),
                  'while it plays the parts are at %s' % [(p['when'], p['scene']['when'], p['valueAt']) for p in seen])
            await click(RUN % '.app-time-play')
            paused = await shown()
            await asyncio.sleep(0.5)
            s = await shown()
            check(paused['glyph'] == '▶' and s['k'] == paused['k'] and s['k'] >= ks[-1], 'paused at place %s, and half a second on at %s' % (paused['k'], s['k']))
            # At the last time, play starts again from the first.
            await ev((RUN % '.app-time-range') + '.focus()')
            await key('End')
            await click(RUN % '.app-time-play', pause=0.2)
            s = await shown()
            check(s['glyph'] == '❚❚' and s['k'] < 20, 'played at the last time it goes on from place %s' % s['k'])
            # A press on the chart while it plays takes the time over.
            x = cbox[0] + cbox[2] * 0.6
            await press(x, cbox[1] + cbox[3] * 0.4)
            s = await shown()
            at = await mark()
            await asyncio.sleep(0.5)
            later = await shown()
            check(s['glyph'] == '▶' and abs(at['x'] - (x - cbox[0])) <= 3 and later['k'] == s['k'],
                  'a press on the chart while it plays: the button %r, the line at %s for a press at %s, and place %s then %s'
                  % (s['glyph'], at['x'], x - cbox[0], s['k'], later['k']))

            # --- saving the run from the scene stops the page playing --------------------------------
            await ev("""(() => { window.__made = URL.createObjectURL; window.__press = HTMLAnchorElement.prototype.click; window.__blob = null; window.__name = null;
              URL.createObjectURL = (b) => { window.__blob = b; return window.__made.call(URL, b); };
              HTMLAnchorElement.prototype.click = function () { window.__name = this.download; }; })()""")
            await to(60)
            await click(RUN % '.app-time-play', pause=0.3)
            await click(RUN % '.scene-save')
            menu = json.loads(await ev(MENU))
            await click(PICK % json.dumps('For Tecplot'))
            made = await until('!!window.__blob', 60)
            s = await shown()
            await asyncio.sleep(0.5)
            later = await shown()
            name = await ev('window.__name')
            check(['For Tecplot', False] in menu and made and (name or '').endswith('.dat') and s['glyph'] == '▶' and later['k'] == s['k'] and s['k'] > 60,
                  'the run saved from the scene while the page played: %s, the file %r, the button %r, place %s then %s' % (menu, name, s['glyph'], s['k'], later['k']))
            # A moving picture is of every time play steps through, whatever time the page is at; and the page stays at its own.
            await to(2 * third)
            before = await painted()
            await ev('window.__blob = null; window.__name = null;')
            await click(RUN % '.scene-save')
            await click(PICK % json.dumps('Animation (GIF)'))
            made = await until('!!window.__blob', 120)
            gif = json.loads(await ev(MOVING % (json.dumps(ROCK), json.dumps(before['size'])))) if made else None
            s = await shown()
            after = await painted()
            await ev("URL.createObjectURL = window.__made; HTMLAnchorElement.prototype.click = window.__press;")
            steps_played = len(range(0, points, 2)) + (0 if (points - 1) % 2 == 0 else 1)
            check(gif and gif['type'] == 'image/gif' and gif['frames'] == steps_played and apart(gif['at']['first'], empty['at']) <= 12
                  and apart(gif['at']['last'], last['at']) <= 12 and apart(gif['at']['first'], gif['at']['last']) > 10,
                  'the moving picture saved from the page: %s; on the page the rock is %s at the first time and %s at the last' % (gif, empty['at'], last['at']))
            check(s['k'] == 2 * third and s['scene']['when'] == s['when'] and after['at'] == before['at'] and apart(after['at'], empty['at']) > 40,
                  'after it the page is at place %s, the scene at %r, its rock painted %s (it was %s)' % (s['k'], s['scene']['when'], after['at'], before['at']))

            # --- a page left while it plays --------------------------------------------------------------
            await to(100)
            await click(RUN % '.app-time-play', pause=0.2)
            leaving = await shown()
            await click(RUN_PAGE % json.dumps('Inventories'), pause=0.1)
            await asyncio.sleep(1.5)
            await click(RUN_PAGE % json.dumps(THROUGH))
            await asyncio.sleep(0.5)
            s = await shown()
            await asyncio.sleep(0.5)
            later = await shown()
            check(leaving['glyph'] == '❚❚' and s['glyph'] == '▶' and later['k'] == s['k'] and 100 <= s['k'] <= leaving['k'] + 12,
                  'left while it played at place %s: back on it the button is %r and the place %s, then %s' % (leaving['k'], s['glyph'], s['k'], later['k']))

            # --- another page, and a new run ---------------------------------------------------------
            await to(2 * third + 5)
            kept = await shown()
            await click(RUN_PAGE % json.dumps('Section'))
            await asyncio.sleep(0.5)
            other = await shown()
            check(other['page'] == 'Section' and other['k'] is None and other['scene'] and other['scene']['play'] and other['scene']['slider']
                  and other['scene']['when'] != kept['when'],
                  'a page without a Time slider: %s' % other['scene'])
            await click(RUN_PAGE % json.dumps('Dose'))
            await asyncio.sleep(0.4)
            control = await box_of("document.querySelector('#app-run .app-slider .app-range')")
            await press(control[0] + control[2] * 0.85, control[1] + control[3] / 2)
            await until("!document.querySelector('#app-run .app-run-body.is-running') && !document.querySelector('#app-run .app-run-status').textContent", 30)
            await asyncio.sleep(0.5)
            await click(RUN_PAGE % json.dumps(THROUGH))
            await asyncio.sleep(0.8)
            s = await shown()
            check(s['page'] == THROUGH and s['k'] == kept['k'] and s['when'] == kept['when'] and s['scene']['when'] == kept['when'] and s['valueAt'] == 'at ' + kept['when'],
                  'back on the page after a new run: place %s at %r; it was left at place %s, %r' % (s['k'], s['when'], kept['k'], kept['when']))
            check(number(s['value']) > 2 * number(kept['value']) and s['value'] == s['bars'][0][1],
                  'with more released from the waste form the value is %s; it was %s' % (s['value'], kept['value']))

            # --- a window as narrow as a phone -----------------------------------------------------------
            await window(390, 844)
            await asyncio.sleep(0.6)
            fit = json.loads(await ev("""JSON.stringify((() => { const part = document.querySelector('#app-run .app-time'); const range = part.querySelector('.app-time-range');
              const p = part.getBoundingClientRect(); const r = range.getBoundingClientRect(); const w = part.querySelector('.app-time-when').getBoundingClientRect();
              return { part: [p.left, p.right], range: [r.left, r.right], when: [w.left, w.right], wide: document.documentElement.clientWidth, over: part.scrollWidth - part.clientWidth }; })())"""))
            check(fit['part'][0] >= 0 and fit['part'][1] <= fit['wide'] and fit['range'][0] >= fit['part'][0] and fit['range'][1] <= fit['part'][1]
                  and fit['when'][1] <= fit['part'][1] and fit['range'][1] - fit['range'][0] >= 200 and fit['over'] <= 0,
                  'on a window %s wide the Time slider is laid out as %s' % (fit['wide'], fit))
            s = await shown()
            check(s['k'] == kept['k'] and s['scene']['when'] == kept['when'], 'narrowed, the page is at place %s, %r' % (s['k'], s['scene']['when']))
            await window(1500, 1000)
            await asyncio.sleep(0.5)
            row = json.loads(await ev("""JSON.stringify((() => { const part = document.querySelector('#app-run .app-time'); const b = (e) => { const r = e.getBoundingClientRect(); return [r.left, r.top, r.right, r.bottom]; };
              return { row: b(part.querySelector('.app-time-row')), play: b(part.querySelector('.app-time-play')), range: b(part.querySelector('.app-time-range')) }; })())"""))
            level = (row['range'][1] + row['range'][3]) / 2 - (row['play'][1] + row['play'][3]) / 2
            check(abs(level) <= 0.5 and 0 < row['range'][0] - row['play'][2] <= 12 and abs(row['range'][2] - row['row'][2]) <= 1 and abs(row['play'][0] - row['row'][0]) <= 1,
                  'the slider is level with its play button (%.2f px off) and takes the row from it to the end: the row %s, the button %s, the slider %s'
                  % (level, [round(v, 1) for v in row['row']], [round(v, 1) for v in row['play']], [round(v, 1) for v in row['range']]))

            # --- back in the designer ----------------------------------------------------------------------
            await click(RUN % '.app-run-edit')
            await until("!document.querySelector('#app.is-app-run')", 5)
            await asyncio.sleep(0.5)
            s = await shown('#panel-app')
            e = await editor()
            line = await mark('#panel-app')
            check(e['page'] == THROUGH and s['off'] is True and s['playOff'] is True and s['waiting'] is False and s['when'] == opens
                  and s['valueAt'] == 'at ' + opens and s['scene']['when'] == opens and [r['time'] for r in s['rows'] if r['now']] == ['10000']
                  and line['run'] > 0.5 * line['height'],
                  'in the designer the page stands at %r, its slider off %s: the value %r, the scene %r, the table %s, the chart’s line %s of %s'
                  % (s['when'], s['off'], s['valueAt'], s['scene']['when'], [r['time'] for r in s['rows'] if r['now']], round(line['run']), line['height']))
            # A press on the designer's chart selects the part: it moves no time.
            pbox = line['box']
            await press(pbox[0] + pbox[2] * 0.3, pbox[1] + pbox[3] * 0.5)
            s2 = await shown('#panel-app')
            check(s2['when'] == opens and s2['k'] == s['k'], 'a press on the chart in the designer leaves the page at %r' % s2['when'])

            # --- with a run, a reading of the time on show on a page with no Time slider -------------------
            VALUE = "document.querySelector('#panel-app .appd-item[data-id=c7] %s')?.textContent ?? null"
            await click(DESIGNER_PAGE % json.dumps('Dose'))
            await click(IN % '.appd-item[data-id=c7]')
            await choose(PROP % 'statistic', 'final')
            at_end = [await ev(VALUE % '.app-value-number'), await ev(VALUE % '.app-value-caption')]
            await choose(PROP % 'statistic', 'now')
            lone = [await ev(VALUE % '.app-value-number'), await ev(VALUE % '.app-value-caption'), await ev(VALUE % '.app-part-problem')]
            check(at_end[0] and lone[0] == at_end[0] and (at_end[1] or '').startswith('at the end')
                  and (lone[1] or '').startswith('at %s %s' % ('{:g}'.format(MODEL['simulation']['end_time']).replace('e+0', 'e'), unit))
                  and 'no Time slider' in (lone[2] or ''),
                  'with no Time slider on its page a value reading the time on show is %s; at the end of the run it is %s' % (lone, at_end))
            for _ in range(2):
                await click("document.querySelector('#undo')")
            e = await editor()
            check('needs' not in e['status'], 'undone, the designer says %s' % e['status'])
            await click(DESIGNER_PAGE % json.dumps(THROUGH))

            # --- a table too short for its rows keeps the row at the time on show in sight ---------------
            await click(IN % ('.appd-item[data-id=%s]' % table['id']))
            await typed(PROP % 'place-h', '4')
            await key('Enter')
            e = await editor()
            s = await shown('#panel-app')
            check(e['props']['place-h'][0] == '4' and s['scroll'] and s['scroll'][1] > 40 and s['inSight'] and s['scroll'][0] > 0,
                  'made four rows high the table in the designer scrolls by %s of %s, its marked row in sight %s' % (s['scroll'] and s['scroll'][0], s['scroll'] and s['scroll'][1], s['inSight']))
            await click("[...document.querySelectorAll('#panel-app button')].find((b) => b.textContent.includes('Run app'))")
            await until("(() => { const r = %s; return !!r && !r.disabled; })()" % (RUN % '.app-time-range'), 40)
            await asyncio.sleep(0.6)
            s = await shown()
            check(s['k'] == kept['k'] and s['inSight'] and s['scroll'][1] > 40,
                  'run again the app is at place %s (it was left at %s), the short table’s marked row in sight %s at %s of %s'
                  % (s['k'], kept['k'], s['inSight'], s['scroll'][0], s['scroll'][1]))
            await ev((RUN % '.app-time-range') + '.focus()')
            await key('End')
            end = await shown()
            await key('Home')
            home = await shown()
            check(end['inSight'] and end['scroll'][0] >= end['scroll'][1] - 1 and home['inSight'] and home['scroll'][0] == 0,
                  'at the last time the short table is scrolled to %s of %s, its row in sight %s; at the first to %s, in sight %s'
                  % (end['scroll'][0], end['scroll'][1], end['inSight'], home['scroll'][0], home['inSight']))
            # Drawn afresh at the last time -- another page and back -- it opens on that row.
            await key('End')
            await click(RUN_PAGE % json.dumps('Dose'))
            await click(RUN_PAGE % json.dumps(THROUGH))
            await asyncio.sleep(0.5)
            s = await shown()
            check(s['k'] == points - 1 and s['inSight'] and s['scroll'][0] > 0, 'drawn afresh at the last time the short table is at %s of %s, its row in sight %s' % (s['scroll'][0], s['scroll'][1], s['inSight']))
            await click(RUN % '.app-run-edit')
            await until("!document.querySelector('#app.is-app-run')", 5)
            await asyncio.sleep(0.4)

            # --- a light page: the line is in its ink ---------------------------------------------------
            await click(IN % ('.appd-item[data-id=%s]' % slider['id']))
            dark = await mark('#panel-app')
            theme = await ev('document.documentElement.dataset.theme ?? null')
            clicks = 0
            while clicks < 3 and await ev('document.documentElement.dataset.theme ?? null') != 'light':
                await click("document.querySelector('#theme')")
                clicks += 1
            await asyncio.sleep(0.4)
            light = await mark('#panel-app')
            check(await ev('document.documentElement.dataset.theme') == 'light' and light['ink'] != dark['ink'] and light['run'] > 0.5 * light['height']
                  and abs(light['x'] - dark['x']) <= 1,
                  'on a light page the line runs %s in the ink %s at %s; on the dark page it was %s in %s at %s'
                  % (round(light['run']), light['ink'], light['x'], round(dark['run']), dark['ink'], dark['x']))
            # The page's own theme, put back where it was.
            while clicks % 3:
                await click("document.querySelector('#theme')")
                clicks += 1
            check((await ev('document.documentElement.dataset.theme ?? null')) == theme, 'the page’s theme is not put back')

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
