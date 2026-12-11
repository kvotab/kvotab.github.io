"""Kompartment: pictures of a scene for print -- the peak over the run, the time of the peak, several times side by side.

A Scene part's When says what its colours are of in time: what each shape holds
at the time on show, which the strip moves; the most each shape holds over the
whole run; when it first holds that most; or the scene at several times named,
a picture each, side by side on one scale. The last three stand still. See
SCENE_SHOWS in kompartment/src/domain/apps.js, and src/ui/sceneview.js and
scenepaint.js.

Checked with real presses and a moving pointer, first on the bundled landscape
example, whose page For a report shows its scene each of the three ways:
  - in the designer a part's When offers the four, its (i) opens its topic,
    which leads to the Guide; a still part is not opened at a time, and one at
    several times asks for them, and keeps those typed, read as numbers
    whatever is between them;
  - on the running app each part has no slider and no play button, and its
    strip says what it is of; pointing at each shape says, against a run of
    the test's own, the most it holds and when -- or, on the strip of times,
    what it holds at the time of the picture pointed at;
  - each picture saved as SVG has each shape in the colour of its peak, of the
    time of its peak on a ramp of times, or of what it holds at each time
    named, and the times are written over the pictures of the strip, with one
    key under them all;
  - a moving picture is not offered of a still one, and why is said;
  - the strip in three dimensions draws a picture of each time.
Then on the bundled biosphere example, whose page Through time has a Time
slider: the part there set to its peaks stands still when the slider moves,
and the slider's note in the designer names it among what follows the slider
until then, and not after. And on its page The spread, of the section coloured
by the spread of the app's sample:
  - in the designer a part's Of offers the run and the statistics, a chance
    asks for its limit in the colours' unit, arrows are said not to be drawn,
    and its (i) leads to the Guide;
  - on the running app each part says the spread is to be run; once the
    page's Run the spread has run, pointing at each shape says its median,
    its 95th percentile and its chance of holding more than the limit, each
    the number a sample of the test's own -- drawn in the page with the same
    seed, every realisation's sum sorted by the test -- gives;
  - the chance saved as SVG has each shape in the colour of its chance, on a
    scale from nothing to certain, under a key in percent; the files of the
    run are not offered for it, and why is said;
  - a control moved makes the spread one of the controls as they were.
And the page raised nothing.

Serve the repository and start headless Chrome (the recipe is in README.md),
by default on ports 8765 and 9222; SITE_HTTP_PORT and SITE_CDP_PORT choose
others. Exit status is 0 when every check passes.
"""
import asyncio, json, math, os, re, sys, urllib.request
import websockets

HERE = os.path.dirname(os.path.abspath(__file__))
HTTP = int(os.environ.get('SITE_HTTP_PORT', '8765'))
CDP = int(os.environ.get('SITE_CDP_PORT', '9222'))
PAGE = 'http://127.0.0.1:%d/kompartment/index.html?model=%%s' % HTTP
EXAMPLES = os.path.normpath(os.path.join(HERE, '..', '..', '..', 'kompartment', 'examples'))
LANDSCAPE = json.load(open(os.path.join(EXAMPLES, 'landscape.json')))
BIOSPHERE = json.load(open(os.path.join(EXAMPLES, 'biosphere.json')))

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
    notes: all('.appd-props .appd-note').map((n) => n.textContent.trim()),
  };
})())"""

# A Scene part's strip and picture.
STRIP = """JSON.stringify((() => {
  const view = %s;
  if (!view) return null;
  const q = (s) => view.querySelector(s);
  const canvas = q('.scene-canvas');
  const r = canvas.getBoundingClientRect();
  return {
    k: Number(q('.holdings-time').value), max: Number(q('.holdings-time').max),
    play: !q('.holdings-play').hidden, slider: !q('.holdings-time').hidden, disabled: q('.holdings-time').disabled,
    when: q('.holdings-when').hidden ? null : q('.holdings-when').textContent,
    nuclide: q('.holdings-family').hidden ? null : q('.holdings-family').value,
    readout: q('.scene-readout').textContent, caption: canvas.getAttribute('aria-label'),
    box: [r.x, r.y, r.width, r.height], ratio: canvas.width / r.width,
  };
})())"""

MENU_PICK = "[...document.querySelectorAll('.menu-layer .menu-panel:last-child .menu-item')].find((b) => b.textContent.trim().startsWith(%s))"
MENU_ITEMS = """JSON.stringify([...document.querySelectorAll('.menu-layer .menu-panel:last-child .menu-item')].map((b) =>
  [b.querySelector('.menu-label')?.textContent.trim() ?? b.textContent.trim(), b.disabled, b.querySelector('.menu-hint')?.textContent.trim() ?? '']))"""

# What each shape of a scene shows of a run of the test's own, by the modules the worker runs it with, of the
# nuclide named: what it adds up at each output time, its words on a picture, and the order a plan draws them in.
OWN_VALUES = """(async () => {
  const { Project } = await import('/kompartment/src/domain/project.js');
  const { run } = await import('/kompartment/src/sim/runner.js');
  const sv = await import('/kompartment/src/domain/scenevalues.js');
  const sc = await import('/kompartment/src/domain/scenes.js');
  const sg = await import('/kompartment/src/domain/scenegeom.js');
  const { pictureLabel } = await import('/kompartment/src/ui/sceneview.js');
  const { fmtTime } = await import('/kompartment/src/ui/summary.js');
  const model = await (await fetch(%s, { cache: 'no-store' })).json();
  const r = run(new Project(model));
  const outs = r.outputs();
  const shapes = sc.findScene(sc.readScenes(model), %s).shapes;
  const picks = sv.scenePicks(outs, shapes, %s);
  const { values } = sv.sceneValues(shapes, picks, (i) => r.series(outs[i]), r.t.length, 'amount');
  return JSON.stringify({
    t: [...r.t], times: [...r.t].map(fmtTime), unit: sv.sceneUnit(outs, picks),
    order: sg.pictureOf(shapes, %s, null).map((it) => it.shape.id),
    names: Object.fromEntries(shapes.map((s) => [s.id, pictureLabel(s)])),
    values: Object.fromEntries([...values].map(([id, v]) => [id, [...v]])),
  });
})()"""

# The colour a shape is filled in on a part's picture, by the page's own ramps: of amounts on the part's scale up to
# the most there is, or of times from the run's first time after nought to its last.
TINTS = """(async () => {
  const H = await import('/kompartment/src/ui/holdings.js');
  const cs = getComputedStyle(%s);
  const ramp = (name) => H.rampOf([1, 2, 3, 4, 5].map((i) => cs.getPropertyValue('--' + name + '-' + i).trim()));
  const amounts = H.scaleFor(%r, 'log6');
  const times = H.timeScaleFor(%s, 'log6');
  return JSON.stringify(%s.map(([kind, v]) => {
    if (v == null) return cs.getPropertyValue('--surface-1').trim().toLowerCase() || null;
    return kind === 'time' ? H.tintAt(ramp('when'), H.positionInTime(times, v)).fill : H.tintAt(ramp('held'), H.positionOn(amounts, v)).fill;
  }));
})()"""

# How many colours the middle of each picture of a strip is painted in: where something is drawn. The pictures are
# where the page lays them out (panelsOf), for a scene of the proportions one in three dimensions is given.
BUSY = """(async () => {
  const { panelsOf } = await import('/kompartment/src/ui/scenepaint.js');
  const canvas = %s.querySelector('.scene-canvas');
  const r = canvas.getBoundingClientRect();
  const ratio = canvas.width / r.width;
  const ctx = canvas.getContext('2d');
  const d = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
  return JSON.stringify(panelsOf(%d, 4 / 3, r.width, r.height, { foot: 26 }).map((p) => {
    const seen = new Set();
    for (let y = p.y + p.h * 0.3; y < p.y + p.h * 0.7; y += 2) {
      for (let x = p.x + p.w * 0.25; x < p.x + p.w * 0.75; x += 2) {
        const k = 4 * (Math.round(y * ratio) * canvas.width + Math.round(x * ratio));
        seen.add((d[k] >> 3) + ',' + (d[k + 1] >> 3) + ',' + (d[k + 2] >> 3));
      }
    }
    return seen.size;
  }));
})()"""

# A canvas's pixels kept, and then how many of those inside a fill -- the same as the four beside them, away from
# the edges, which a canvas the page reads back may smooth otherwise when it paints it again -- are of another
# colour now: whether a picture was painted again as another.
KEEP = """(() => { const c = %s.querySelector('.scene-canvas'); window.__kept = c.getContext('2d').getImageData(0, 0, c.width, c.height); return true; })()"""
CHANGED = """JSON.stringify((() => {
  const c = %s.querySelector('.scene-canvas');
  const a = window.__kept;
  const b = c.getContext('2d').getImageData(0, 0, c.width, c.height);
  if (a.width !== b.width || a.height !== b.height) return { flat: 0, changed: 1 };
  const W = a.width, H = a.height, d = a.data, e = b.data;
  const same = (i, j) => d[i] === d[j] && d[i + 1] === d[j + 1] && d[i + 2] === d[j + 2] && d[i + 3] === d[j + 3];
  let flat = 0, changed = 0;
  for (let y = 1; y < H - 1; y += 2) {
    for (let x = 1; x < W - 1; x += 2) {
      const i = 4 * (y * W + x);
      if (d[i + 3] === 0 || !same(i, i - 4) || !same(i, i + 4) || !same(i, i - 4 * W) || !same(i, i + 4 * W)) continue;
      flat++;
      if (Math.abs(d[i] - e[i]) + Math.abs(d[i + 1] - e[i + 1]) + Math.abs(d[i + 2] - e[i + 2]) > 12) changed++;
    }
  }
  return { flat, changed: flat ? changed / flat : 1 };
})())"""

# A sample of the test's own, as the app samples its spread (runAppSample in kompartment/src/ui/app.js): the model
# at its own values, the app's number of realisations, the model's seed and way of sampling. Of each shape of the
# scene, for the nuclide named, at the output time nearest the time given: every realisation's sum, sorted here, and
# the median, the 95th percentile and the chance of being over the limit read off it as anyone would by hand.
SPREAD_OWN = """(async () => {
  const raw = await (await fetch(%s, { cache: 'no-store' })).json();
  const { sampleModel } = await import('/kompartment/src/domain/appinputs.js');
  const { runProbabilistic } = await import('/kompartment/src/sim/probabilistic.js');
  const sv = await import('/kompartment/src/domain/scenevalues.js');
  const sc = await import('/kompartment/src/domain/scenes.js');
  const sg = await import('/kompartment/src/domain/scenegeom.js');
  const { pictureLabel } = await import('/kompartment/src/ui/sceneview.js');
  const { fmtTime } = await import('/kompartment/src/ui/summary.js');
  const shapes = sc.findScene(sc.readScenes(raw), %s).shapes;
  const blocks = new Set(shapes.flatMap((s) => (s.series ?? []).map((x) => x.block)));
  const r = runProbabilistic(sampleModel(raw, []), {
    iterations: raw.app.realisations, seed: Math.round(raw.simulation?.seed ?? 1), latin: raw.simulation?.sampling !== 'random',
    keep: (name) => blocks.has(name),
  });
  const picks = sv.scenePicks(r.outputs, shapes, %s);
  const n = r.iterations, T = r.t.length, at = %s, limit = %s;
  let k = 0;
  for (let j = 1; j < T; j++) if (Math.abs(r.t[j] - at) < Math.abs(r.t[k] - at)) k = j;
  const out = {};
  for (const shape of shapes) {
    const list = picks.get(shape.id) ?? [];
    if (!list.length) continue;
    const sums = [];
    for (let i = 0; i < n; i++) {
      let s = 0;
      for (const p of list) s += r.values[p][i * T + k];
      if (Number.isFinite(s)) sums.push(s);
    }
    sums.sort((a, b) => a - b);
    const pick = (q) => sums[Math.round(q * (sums.length - 1))];
    const chance = sums.filter((v) => v > limit).length / sums.length;
    out[pictureLabel(shape)] = { id: shape.id, p50: fmtTime(pick(0.5)), p95: fmtTime(pick(0.95)), over: fmtTime(100 * chance), chance, ran: sums.length };
  }
  return JSON.stringify({
    k, when: fmtTime(r.t[k]), unit: sv.sceneUnit(r.outputs, picks), limit: fmtTime(limit), out, failed: r.stats.failed,
    order: sg.pictureOf(shapes, %s, %s).map((it) => it.shape.id),
  });
})()"""

# The colour a chance is painted in, by the page's own ramp: on a scale from nothing to certain.
CHANCE_TINTS = """(async () => {
  const H = await import('/kompartment/src/ui/holdings.js');
  const cs = getComputedStyle(%s);
  const ramp = H.rampOf([1, 2, 3, 4, 5].map((i) => cs.getPropertyValue('--held-' + i).trim()));
  const scale = H.scaleFor(1, %s);
  return JSON.stringify(%s.map((v) => H.tintAt(ramp, H.positionOn(scale, v)).fill));
})()"""

PEAK = re.compile(r'^(.+): at most ([^ ]+) ([^ ,]+), at ([^ ]+) year$')
MEDIAN = re.compile(r'^(.+): median ([^ ]+) ([^ ]+)$')
P95 = re.compile(r'^(.+): 95th percentile ([^ ]+) ([^ ]+)$')
CHANCE = re.compile(r'^(.+): ([^ ]+)% chance over ([^ ]+) ([^ ]+)$')
NEVER = re.compile(r'^(.+): nothing above nought at any time$')
AT_TIME = re.compile(r'^(.+) at ([^ ]+) year: ([^ ]+) ([^ ]+)$')


def number(text):
    """A number as the page writes one."""
    return float(str(text).replace('−', '-').replace(',', ''))


def near(a, b, tol=2e-3):
    return abs(a - b) <= tol * max(abs(a), abs(b), 1e-300)


def nearest(times, t):
    return min(range(len(times)), key=lambda k: abs(times[k] - t))


def peak_of(series):
    """The most a series comes to, by number, and the first place it does: what the page's peak is."""
    best, at = None, -1
    for k, v in enumerate(series):
        if v is None or not math.isfinite(v):
            continue
        if at < 0 or v > best:
            best, at = v, k
    return best, at


def fills(svg):
    """The colour of each shape of a picture saved as SVG, in the order painted: a shape is filled even-odd."""
    return [re.search(r'fill="(#[0-9a-f]{6})"', a).group(1) for a in re.findall(r'<path ([^>]*)/>', svg) if 'fill-rule="evenodd"' in a]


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

        KEYS = {'ArrowRight': 39, 'ArrowLeft': 37, 'Home': 36, 'End': 35, 'Escape': 27}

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

        async def load(model):
            await cmd('Page.navigate', {'url': PAGE % model}, session)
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
            """Waits for the part's run: the shapes read, and what moves worked out."""
            ok = await until("!!%s && !%s.querySelector('.holdings-time').disabled" % (view, view), seconds)
            ok = ok and await until("!%s.querySelector('.scene-readout').textContent.startsWith('Working out')" % view, seconds)
            await frame()
            return ok

        async def said_over(view, cols=48, rows=24):
            """What the strip says with the pointer over each of a grid of places on the picture, above its foot."""
            s = await strip(view)
            x0, y0, w, h = s['box']
            out = []
            for j in range(1, rows):
                for i in range(1, cols):
                    x, y = w * i / cols, (h - 30) * j / rows
                    await mouse('mouseMoved', x0 + x, y0 + y)
                    out.append([x, y, await ev(view + ".querySelector('.scene-readout').textContent")])
            await mouse('mouseMoved', x0 + w / 2, y0 + h + 120)
            await asyncio.sleep(0.2)
            return out

        async def catch_saves():
            await ev("""(() => { window.__made = URL.createObjectURL; window.__press = HTMLAnchorElement.prototype.click; window.__blob = null; window.__name = null;
              URL.createObjectURL = (b) => { window.__blob = b; return window.__made.call(URL, b); };
              HTMLAnchorElement.prototype.click = function () { window.__name = this.download; }; })()""")

        async def release_saves():
            await ev("URL.createObjectURL = window.__made; HTMLAnchorElement.prototype.click = window.__press;")

        async def saved(view, kind='SVG'):
            """A part's picture saved, as the page hands it over: the text of an SVG, or a PNG's size."""
            await catch_saves()
            try:
                await ev('window.__blob = null')
                await click("%s.querySelector('.scene-save')" % view)
                await click(MENU_PICK % json.dumps(kind))
                await until('!!window.__blob', 20)
                if kind == 'SVG':
                    return await ev("(async () => window.__blob ? await window.__blob.text() : '')()")
                return json.loads(await ev("""(async () => { if (!window.__blob) return 'null';
                  const b = await createImageBitmap(window.__blob); return JSON.stringify([window.__blob.type, b.width, b.height]); })()"""))
            finally:
                await release_saves()

        async def run_app(page=None):
            """Presses the designer's Run app and waits for the app, and for its page `page` if one is named."""
            at = await ev("""(() => { const b = [...document.querySelectorAll('#panel-app button')].find((b) => b.textContent.includes('Run app'));
              if (!b) return null; b.scrollIntoView({ block: 'nearest' }); const r = b.getBoundingClientRect();
              return [r.x + r.width / 2, r.y + r.height / 2]; })()""")
            if not at:
                raise AssertionError('the designer has no Run app')
            await press(at[0], at[1])
            if not await until("!!document.querySelector('#app.is-app-run')", 10):
                raise AssertionError('Run app did not open the app')
            if page:
                there = "[...document.querySelectorAll('#app-run .app-run-page')].find((b) => b.textContent.trim() === %s)" % json.dumps(page)
                if not await until('!!' + there, 10):
                    raise AssertionError('the app has no page %r' % page)
                await click(there)

        async def edit_app():
            await click("document.querySelector('#app-run .app-run-edit')")
            await until("!document.querySelector('#app.is-app-run')", 5)

        DESIGNER_PAGE = "[...document.querySelectorAll('#panel-app .appd-pages:not(.appd-scenes) .appd-page')].find((b) => b.textContent.trim() === %s)"

        async def open_part(page, part):
            await click(DESIGNER_PAGE % json.dumps(page))
            await click(IN % ('.appd-item[data-id=%s]' % part))
            return json.loads(await ev(EDITOR))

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

        async def steps():
            report = next(p for p in LANDSCAPE['app']['pages'] if p['name'] == 'For a report')
            parts = {c['shows']: c for c in report['components'] if c['type'] == 'scene'}
            # Loaded twice, to start with nothing of an earlier visit offered over the page: a page writes what it
            # has open as its draft whenever it is left, every test of this origin shares that, and the second
            # load, opening the model the first left, is offered nothing.
            await load('landscape.json')
            await load('landscape.json')
            await click("document.querySelector('.tab[data-tab=app]')")

            # --- the designer ------------------------------------------------------------------------
            e = await open_part('For a report', parts['peak']['id'])
            rows = e['rows']
            check(e['head'] == 'Scene' and 'When' in rows and rows.index('Colours') < rows.index('When') < rows.index('Scale')
                  and e['props'].get('shows') == 'peak' and 'Opens at' not in rows and 'Times' not in rows
                  and e['options'].get('shows') == [['time', 'at the time on show'], ['times', 'at several times, side by side'],
                                                    ['peak', 'at the peak over the run'], ['peak_time', 'the time of the peak']],
                  'the peak’s part is set by %s, When %r of %s' % (rows, e['props'].get('shows'), e['options'].get('shows')))
            e = await open_part('For a report', parts['times']['id'])
            rows = e['rows']
            check('Times' in rows and rows.index('Times') == rows.index('When') + 1 and e['props'].get('times') == '100, 1000, 10000, 100000'
                  and 'Opens at' not in rows,
                  'the strip’s part is set by %s, its times %r' % (rows, e['props'].get('times')))
            # Moved to the time on show, it is opened at a time again; and back.
            await choose(PROP % 'shows', 'time')
            e = json.loads(await ev(EDITOR))
            check('Opens at' in e['rows'] and 'Times' not in e['rows'], 'at the time on show the part is set by %s' % e['rows'])
            await choose(PROP % 'shows', 'times')
            e = json.loads(await ev(EDITOR))
            check(e['props'].get('times') == '100, 1000, 10000, 100000', 'the times were lost on the way: %r' % e['props'].get('times'))
            # Times typed are the part's, read as numbers whatever is between them: opened again, it has them; and back.
            await choose(PROP % 'times', '50; 5000 abc')
            e = await open_part('For a report', parts['times']['id'])
            check(e['props'].get('times') == '50, 5000', 'the times typed are kept as %r' % e['props'].get('times'))
            await choose(PROP % 'times', '100, 1000, 10000, 100000')
            e = await open_part('For a report', parts['times']['id'])
            check(e['props'].get('times') == '100, 1000, 10000, 100000', 'the times typed back are kept as %r' % e['props'].get('times'))
            e = await open_part('For a report', parts['peak_time']['id'])
            check(e['props'].get('shows') == 'peak_time' and e['props'].get('arrows') == 'none' and not any('draws no arrows' in n for n in e['notes']),
                  'the time of the peak: %s, notes %s' % (e['props'], e['notes']))
            await choose(PROP % 'arrows', 'net')
            e = json.loads(await ev(EDITOR))
            check(any('draws no arrows' in n for n in e['notes']), 'with arrows asked for, the time of the peak says %s' % e['notes'])
            await choose(PROP % 'arrows', 'none')
            await click("%s.closest('.appd-row').querySelector('.info-btn')" % (PROP % 'shows'))
            await until("!!document.querySelector('#info-panel') && !document.querySelector('#info-panel').getAnimations({ subtree: true }).length", 5)
            topic = json.loads(await ev("""JSON.stringify((() => { const p = document.querySelector('#info-panel');
              return [p?.querySelector('.info-panel-title')?.textContent ?? null,
                [...(p?.querySelectorAll('.info-panel-more') ?? [])].map((a) => a.textContent.trim()),
                (p?.querySelector('.info-panel-body')?.textContent ?? '').length]; })())"""))
            await click("document.querySelector('#info-panel .info-panel-close')")
            gone = await until("!document.querySelector('#info-panel')", 5)
            check(topic[0] == 'When a scene is drawn at' and any('At several times, and at the peak' in m for m in topic[1]) and topic[2] > 400 and gone,
                  'the (i) of When opens %s, and is closed by its button: %s' % (topic, gone))

            # --- the running app ------------------------------------------------------------------------
            await run_app('For a report')
            VIEW = {shows: "document.querySelector('#app-run .app-part[data-id=%s] .scene-view')" % c['id'] for shows, c in parts.items()}
            for shows, view in VIEW.items():
                check(await settled(view), 'the %s part did not settle: %s' % (shows, (await strip(view) or {}).get('readout')))
            s = {shows: await strip(view) for shows, view in VIEW.items()}
            check(all(not x['play'] and not x['slider'] for x in s.values())
                  and [s[k]['when'] for k in ('peak', 'peak_time', 'times')] == ['Peak over the run', 'Time of the peak', 'At 4 times']
                  and s['peak']['caption'].startswith('The peak over the run · Plan · peak over the run'),
                  'the still parts’ strips: %s' % {k: [x['play'], x['slider'], x['when'], x['caption']] for k, x in s.items()})
            nuclide = s['peak']['nuclide']
            own = json.loads(await ev(OWN_VALUES % (json.dumps('/kompartment/examples/landscape.json'), json.dumps(parts['peak']['scene']),
                                                    json.dumps(nuclide), json.dumps('plan'))))
            T = own['t']
            values = own['values']
            names = own['names']
            peaks = {i: peak_of(v) for i, v in values.items()}
            top = max(abs(v) for series in values.values() for v in series if math.isfinite(v))
            by_name = {names[i]: i for i in values}

            # Pointed at: the most each shape holds, and when.
            said = await said_over(VIEW['peak'])
            found = {}
            for _, _, words in said:
                m = PEAK.match(words)
                if m:
                    found[m.group(1)] = (number(m.group(2)), m.group(3), number(m.group(4)))
            wrong = {n: (got, peaks[by_name[n]][0], T[peaks[by_name[n]][1]]) for n, got in found.items()
                     if n not in by_name or not near(got[0], peaks[by_name[n]][0]) or got[1] != own['unit'] or not near(got[2], T[peaks[by_name[n]][1]], 1e-3)}
            check(len(found) >= len(values) - 1 and not wrong,
                  'pointing at the peaks found %d of %d shapes; wrong: %s' % (len(found), len(values), wrong))
            said = await said_over(VIEW['peak_time'])
            found = {}
            for _, _, words in said:
                m = PEAK.match(words) or NEVER.match(words)
                if m:
                    found[m.group(1)] = (number(m.group(2)), number(m.group(4))) if m.re is PEAK else None
            wrong = {n: got for n, got in found.items() if n not in by_name
                     or (got is None) != (peaks[by_name[n]][0] <= 0) or (got and not near(got[1], T[peaks[by_name[n]][1]], 1e-3))}
            check(len(found) >= len(values) - 1 and not wrong, 'pointing at the times of the peaks found %d; wrong: %s' % (len(found), wrong))
            said = await said_over(VIEW['times'], cols=64, rows=24)
            found = {}
            for _, _, words in said:
                m = AT_TIME.match(words)
                if m:
                    found.setdefault(m.group(2), {})[m.group(1)] = number(m.group(3))
            named = parts['times']['times']
            steps_at = [nearest(T, t) for t in named]
            wrong = {}
            for when, shapes in found.items():
                k = next((k for k in steps_at if near(T[k], number(when), 1e-3)), None)
                for n, v in shapes.items():
                    if k is None or n not in by_name or not near(v, values[by_name[n]][k]):
                        wrong['%s at %s' % (n, when)] = (v, values[by_name[n]][k] if k is not None and n in by_name else None)
            check(len(found) == len(named) and all(len(x) >= len(values) - 2 for x in found.values()) and not wrong,
                  'pointing at the strip found the times %s, with %s shapes; wrong: %s' % (sorted(found), [len(x) for x in found.values()], wrong))

            # Saved: each shape in the colour of its peak, of when it falls, of each time named.
            svg_peak = await saved(VIEW['peak'])
            svg_when = await saved(VIEW['peak_time'])
            svg_strip = await saved(VIEW['times'])
            order = own['order']
            want = json.loads(await ev(TINTS % (VIEW['peak'], top, json.dumps(T), json.dumps(
                [['amount', peaks[i][0]] for i in order]
                + [['time', T[peaks[i][1]] if peaks[i][0] > 0 else None] for i in order]
                + [['amount', values[i][k]] for k in steps_at for i in order]))))
            n = len(order)
            check(fills(svg_peak) == want[:n], 'the peaks saved are in %s; their peaks make them %s' % (fills(svg_peak), want[:n]))
            check(fills(svg_when) == want[n:2 * n], 'the times of the peaks saved are in %s; the times make them %s' % (fills(svg_when), want[n:2 * n]))
            check(fills(svg_strip) == want[2 * n:], 'the strip saved has %d shapes in %s; the times make them %s' % (len(fills(svg_strip)), fills(svg_strip)[:n], want[2 * n:3 * n]))
            texts = re.findall(r'<text[^>]*>([^<]*)</text>', svg_strip)
            captions = ['%s year' % own['times'][k] for k in steps_at]
            at = [texts.index(c) if c in texts else -1 for c in captions]
            # The nuclide as a picture writes it: all of them together, where the part names none, as 'all nuclides'.
            written = 'all nuclides' if nuclide == '*' else nuclide
            check(all(a >= 0 for a in at) and at == sorted(at) and all(texts.count(c) == 1 for c in captions)
                  and texts.count('%s · Plan · at 4 times · %s' % (parts['times']['title'], written)) == 1
                  and texts.count('%s · %s' % (written, own['unit'])) == 1,
                  'the strip saved writes %s' % texts)
            texts = re.findall(r'<text[^>]*>([^<]*)</text>', svg_when)
            check('Time of the peak · year' in texts and any(t.startswith('≤ ') for t in texts), 'the key of the times of the peaks says %s' % texts[-4:])

            # No moving picture of a picture that stands still, and why; a strip saved as PNG is as wide as the part.
            await click("%s.querySelector('.scene-save')" % VIEW['peak'])
            items = json.loads(await ev(MENU_ITEMS))
            await key('Escape')
            gif = next((i for i in items if i[0].startswith('Animation')), None)
            others = [i for i in items if i[0].startswith('For ')]
            check(gif and gif[1] and gif[2] == 'of a picture at the time on show' and len(others) == 2 and not any(i[1] for i in others),
                  'the Save menu of the peaks offers %s' % items)
            png = await saved(VIEW['times'], 'PNG')
            check(png and png[0] == 'image/png' and png[1] >= s['times']['box'][2] - 2, 'the strip saved as PNG is %s; the part is %s wide' % (png, s['times']['box'][2]))

            # --- the strip in three dimensions: a picture of each time ----------------------------------
            await edit_app()
            await open_part('For a report', parts['times']['id'])
            await choose(PROP % 'view', '3d')
            await run_app('For a report')
            ok = await settled(VIEW['times'])
            await asyncio.sleep(1.0)
            s3 = await strip(VIEW['times'])
            busy = json.loads(await ev(BUSY % (VIEW['times'], len(parts['times']['times']))))
            check(ok and s3['when'] == 'At 4 times' and not s3['slider'] and 'cannot' not in s3['readout'] and len(busy) == 4 and min(busy) >= 3,
                  'the strip in three dimensions: %s, the middles of its pictures in %s colours' % ([s3['when'], s3['readout']], busy))
            await edit_app()

            # --- a page with a Time slider: a still part stands still --------------------------------------
            through = next(p for p in BIOSPHERE['app']['pages'] if p['name'] == 'Through time')
            late = next(c for c in through['components'] if c['type'] == 'scene')
            await load('biosphere.json')
            await load('biosphere.json')
            await click("document.querySelector('.tab[data-tab=app]')")
            e = await open_part('Through time', late['id'])
            check('Opens at' not in e['rows'] and any('Time slider' in n for n in e['notes']), 'at the page’s time the part says %s' % e['notes'])
            # The Time slider's own note counts the scene among what follows it, while the scene is at the time on show.
            slider = next(c for c in through['components'] if c['type'] == 'time')
            e = await open_part('Through time', slider['id'])
            followed = [n for n in e['notes'] if n.startswith('Followed on this page by')]
            check(len(followed) == 1 and 'a scene, drawn at it' in followed[0], 'the Time slider says %s' % e['notes'])
            await open_part('Through time', late['id'])
            LATE = "document.querySelector('#app-run .app-part[data-id=%s] .scene-view')" % late['id']
            SLIDER = "document.querySelector('#app-run .app-time-range')"

            async def moved_by_page(end):
                """How much of the part's picture is painted otherwise once the page's slider is moved to an end."""
                await run_app('Through time')
                await settled(LATE)
                before = await strip(LATE)
                await ev(KEEP % LATE)
                await ev("%s.focus()" % SLIDER)
                await key(end)
                await asyncio.sleep(0.5)
                await frame()
                after = await strip(LATE)
                changed = json.loads(await ev(CHANGED % LATE))
                await edit_app()
                return before, after, changed

            # At the time on show, a picture the page's slider moves: much of it painted otherwise.
            before, after, moving = await moved_by_page('End')
            check(before['when'] != after['when'] and moving['flat'] > 1000 and moving['changed'] > 0.05,
                  'at the time on show, moved by the page’s slider from %s to %s, %s of the picture’s fills changed'
                  % (before['when'], after['when'], moving))
            await open_part('Through time', late['id'])
            await choose(PROP % 'shows', 'peak')
            e = json.loads(await ev(EDITOR))
            check(any(n == 'It stands still: the page’s Time slider does not move it.' for n in e['notes']), 'set to its peaks the part says %s' % e['notes'])
            # And the Time slider no longer counts it.
            e = await open_part('Through time', slider['id'])
            followed = [n for n in e['notes'] if n.startswith('Followed on this page by')]
            check(len(followed) == 1 and 'scene' not in followed[0] and 'a chart, which marks it' in followed[0],
                  'with the scene at its peaks the Time slider says %s' % e['notes'])
            before, after, still = await moved_by_page('Home')
            check(before['when'] == after['when'] == 'Peak over the run' and not after['slider'] and still['flat'] > 1000 and still['changed'] == 0,
                  'at its peaks, moved by the page’s slider, it says %s and then %s, and %s of its fills changed' % (before['when'], after['when'], still))

            # --- the section coloured by the spread -------------------------------------------------------------
            spread = next(p for p in BIOSPHERE['app']['pages'] if p['name'] == 'The spread')
            sp = {c['curve']: c for c in spread['components'] if c['type'] == 'scene'}
            button = next(c for c in spread['components'] if c['type'] == 'button')
            at = next(c for c in spread['components'] if c['type'] == 'time')['at']
            e = await open_part('The spread', sp['p50']['id'])
            rows = e['rows']
            check('Of' in rows and rows.index('Colours') < rows.index('Of') < rows.index('When') and e['props'].get('curve') == 'p50'
                  and 'Limit' not in rows and [v for v, _ in e['options'].get('curve', [])] == ['run', 'mean', 'p50', 'p5', 'p25', 'p75', 'p95', 'over']
                  and any(n.startswith('The spread is sampled, 200 realisations, when Run the spread is pressed') for n in e['notes']),
                  'the median’s part is set by %s, Of %r of %s, notes %s' % (rows, e['props'].get('curve'), e['options'].get('curve'), e['notes']))
            await choose(PROP % 'arrows', 'net')
            e = json.loads(await ev(EDITOR))
            check(any(n.startswith('A picture of the spread draws no arrows') for n in e['notes']), 'with arrows asked for, the spread says %s' % e['notes'])
            await choose(PROP % 'arrows', 'none')
            e = await open_part('The spread', sp['over']['id'])
            box = json.loads(await ev("JSON.stringify([%s?.value ?? null, %s?.placeholder ?? null])" % (PROP % 'limit', PROP % 'limit')))
            check('Limit' in e['rows'] and e['rows'].index('Limit') == e['rows'].index('Of') + 1 and box[0] and number(box[0]) == sp['over']['limit']
                  and box[1] == 'Bq', 'the chance’s part is set by %s, its limit %s' % (e['rows'], box))
            await click("%s.closest('.appd-row').querySelector('.info-btn')" % (PROP % 'curve'))
            await until("!!document.querySelector('#info-panel') && !document.querySelector('#info-panel').getAnimations({ subtree: true }).length", 5)
            topic = json.loads(await ev("""JSON.stringify((() => { const p = document.querySelector('#info-panel');
              return [p?.querySelector('.info-panel-title')?.textContent ?? null,
                [...(p?.querySelectorAll('.info-panel-more') ?? [])].map((a) => a.textContent.trim())]; })())"""))
            await click("document.querySelector('#info-panel .info-panel-close')")
            check(topic[0] == 'A scene of the spread' and any('Coloured by the spread' in m for m in topic[1]) and await until("!document.querySelector('#info-panel')", 5),
                  'the (i) of Of opens %s' % topic)

            await run_app('The spread')
            SV = {curve: "document.querySelector('#app-run .app-part[data-id=%s] .scene-view')" % c['id'] for curve, c in sp.items()}
            # Once the app's own run is in: until then each part says the model has to run.
            NO_SPREAD = 'The spread appears once it has been run: Run the spread.'
            await until(' && '.join("%s?.querySelector('.scene-readout').textContent === %s" % (v, json.dumps(NO_SPREAD)) for v in SV.values()), 30)
            await frame()
            before = {curve: (await strip(v))['readout'] for curve, v in SV.items()}
            check(all(r == NO_SPREAD for r in before.values()), 'before the spread is run the parts say %s' % before)
            await click("document.querySelector('#app-run .app-part[data-id=%s] button.app-go')" % button['id'])
            ran = await until("%s.querySelector('.scene-readout').textContent === 'Median of 200 realisations.'" % SV['p50'], 240)
            ran = ran and await until("%s.querySelector('.scene-readout').textContent.startsWith('Chance over ')" % SV['over'], 30)
            own = json.loads(await ev(SPREAD_OWN % (json.dumps('/kompartment/examples/biosphere.json'), json.dumps(sp['p50']['scene']),
                                                   json.dumps(sp['p50']['nuclide']), json.dumps(at), json.dumps(sp['over']['limit']),
                                                   json.dumps(sp['over']['view']), json.dumps(sp['over']['cut']))))
            limit = '%s %s' % (own['limit'], own['unit'])
            # At the time the page opens at: a time moved on another page is the app's (appclock.js), and the page Through
            # time's was moved above. As a hand on the slider moves it.
            await ev("""(() => { const r = document.querySelector('#app-run .app-time-range'); r.value = %d;
              r.dispatchEvent(new Event('input', { bubbles: true })); })()""" % own['k'])
            await until("%s.querySelector('.holdings-when').textContent === %s" % (SV['over'], json.dumps('%s year' % own['when'])), 10)
            await frame()
            after = {curve: await strip(v) for curve, v in SV.items()}
            check(ran and own['failed'] == 0 and after['p95']['readout'] == '95th percentile of 200 realisations.'
                  and after['over']['readout'] == 'Chance over %s of 200 realisations.' % limit
                  and all(x['when'] == '%s year' % own['when'] and not x['slider'] for x in after.values())
                  and after['p50']['caption'].startswith('The median of the realisations · Section 0 m north · %s year · median of 200 realisations · ' % own['when']),
                  'once the spread has run the parts say %s, at %s; the test’s own run is at %s year, with %d failed'
                  % ({k: [x['readout'], x['when']] for k, x in after.items()}, after['p50']['caption'], own['when'], own['failed']))

            # Pointed at: each shape's median, 95th percentile and chance, as the test's own sample has them.
            names = own['out']
            for curve, pattern, field in (('p50', MEDIAN, 'p50'), ('p95', P95, 'p95'), ('over', CHANCE, 'over')):
                found = {}
                for _, _, words in await said_over(SV[curve]):
                    m = pattern.match(words)
                    if m:
                        found[m.group(1)] = m.groups()[1:]
                if curve == 'over':
                    wrong = {n: got for n, got in found.items() if n not in names or got != (names[n]['over'], own['limit'], own['unit'])}
                else:
                    wrong = {n: got for n, got in found.items() if n not in names or got != (names[n][field], own['unit'])}
                check(len(found) == len(names) and not wrong,
                      'pointing at the %s found %d of %d shapes; wrong: %s, against %s' % (curve, len(found), len(names), wrong,
                                                                                        {n: names[n][field] for n in wrong if n in names}))
            # Of a chance that is neither none nor all, somewhere: or the picture says too little to check.
            check(any(0 < x['chance'] < 1 for x in names.values()) and any(x['chance'] in (0, 1) for x in names.values()),
                  'the chances are %s' % {n: x['chance'] for n, x in names.items()})

            # Saved: each shape in the colour of its chance, under a key in percent; no file of the run, and why.
            svg_chance = await saved(SV['over'])
            by_id = {x['id']: x['chance'] for x in names.values()}
            want = json.loads(await ev(CHANCE_TINTS % (SV['over'], json.dumps(sp['over']['scale']), json.dumps([by_id[i] for i in own['order']]))))
            texts = re.findall(r'<text[^>]*>([^<]*)</text>', svg_chance)
            check(fills(svg_chance) == want and 'Chance over %s · %s' % (limit, sp['over']['nuclide']) in texts and '≤ 0.1%' in texts and '100%' in texts,
                  'the chance saved is in %s, against %s; it writes %s' % (fills(svg_chance), want, texts[-6:]))
            await click("%s.querySelector('.scene-save')" % SV['over'])
            items = json.loads(await ev(MENU_ITEMS))
            await key('Escape')
            gif = next((i for i in items if i[0].startswith('Animation')), None)
            others = [i for i in items if i[0].startswith('For ')]
            check(gif and not gif[1] and len(others) == 2 and all(i[1] and i[2] == 'of the run, not of its spread' for i in others),
                  'the Save menu of the chance offers %s' % items)

            # A control moved: the spread is of the controls as they were.
            await click("[...document.querySelectorAll('#app-run .app-run-page')].find((b) => b.textContent.trim() === 'Dose')")
            first = next(c for p in BIOSPHERE['app']['pages'] if p['name'] == 'Dose' for c in p['components'] if c['type'] == 'slider')
            await ev("document.querySelector('#app-run .app-part[data-id=%s] input.app-range').focus()" % first['id'])
            await key('End', pause=0.6)
            await click("[...document.querySelectorAll('#app-run .app-run-page')].find((b) => b.textContent.trim() === 'The spread')")
            stale = await until("%s?.querySelector('.scene-readout').textContent === 'The spread is of the controls as they were: run it again for these.'" % SV['p50'], 20)
            check(stale, 'with a control moved the median says %r' % (await strip(SV['p50']) or {}).get('readout'))
            await edit_app()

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
