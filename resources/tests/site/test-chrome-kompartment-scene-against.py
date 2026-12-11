"""Kompartment: a scene set against a run kept -- the difference from it, either side of nought.

A Scene part's Against sets the run on show against a run kept beside it: each
shape is then coloured by what it holds in this run less what it holds in that
one, red where more and blue where less, on a scale either side of nought; of
peaks, by the difference of the two peaks, and of when they fall, by how much
later or sooner. A button of the app keeps the run. See SCENE_AGAINST in
kompartment/src/domain/apps.js, readAgainst in src/ui/sceneview.js, and
keepRun and appBeside in src/ui/app.js.

Checked with real presses and a moving pointer on the bundled landscape
example, whose page Against a run kept has a slider on the drainage, a button
that keeps the run, and a scene set against the run kept each of three ways:
  - in the designer a Scene part's Against comes after Of and offers nothing or
    a run kept, says a button of the app keeps one, says no arrows are drawn
    where they are asked for, and its (i) leads to the Guide; the button's
    Does is Keep this run;
  - on the running app each part first says no run is kept, and has no choice
    of one; Keep this run is pressed: each says there is no difference, and
    offers the run kept; the slider is moved to its end: each says which way
    is red;
  - pointing at each shape says by how much it differs at the time on show,
    how much higher or lower its peak is, or how much later or sooner it
    comes, and the two numbers -- each against two runs of the test's own,
    the model as it is and with the drainage the slider gave it;
  - the picture at the time on show saved as SVG has every shape in the
    colour of its difference on the ramp of differences, under a key from
    minus the most to plus it; the files of the run are not offered for it,
    and why is said;
  - a second run kept is offered too, the picture set against it; the first
    chosen again, the picture is set against that.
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
  const against = q('.holdings-against');
  return {
    k: Number(q('.holdings-time').value), when: q('.holdings-when').hidden ? null : q('.holdings-when').textContent,
    nuclide: q('.holdings-family').hidden ? null : q('.holdings-family').value,
    against: against.hidden ? null : [...against.options].map((o) => [o.value, o.textContent]), chosen: against.value,
    readout: q('.scene-readout').textContent, caption: canvas.getAttribute('aria-label'),
    box: [r.x, r.y, r.width, r.height],
  };
})())"""

MENU_PICK = "[...document.querySelectorAll('.menu-layer .menu-panel:last-child .menu-item')].find((b) => b.textContent.trim().startsWith(%s))"
MENU_ITEMS = """JSON.stringify([...document.querySelectorAll('.menu-layer .menu-panel:last-child .menu-item')].map((b) =>
  [b.querySelector('.menu-label')?.textContent.trim() ?? b.textContent.trim(), b.disabled, b.querySelector('.menu-hint')?.textContent.trim() ?? '']))"""

# What each shape of a scene holds in two runs of the test's own, by the modules the worker runs a model with: the
# model as it is -- the run the app keeps before its slider moves -- and the model with the app's changes written in
# as the app writes them; of the nuclide named, at each output time, with the order a plan draws the shapes in. The
# model settled first as the page settles one it opens, which is what the app's controls are written into: a
# parameter a per-nuclide transfer reads is then per nuclide, and a factor on it is written nuclide by nuclide.
OWN_TWO = """(async () => {
  const { Project } = await import('/kompartment/src/domain/project.js');
  const { run } = await import('/kompartment/src/sim/runner.js');
  const ai = await import('/kompartment/src/domain/appinputs.js');
  const ed = await import('/kompartment/src/domain/edit.js');
  const sv = await import('/kompartment/src/domain/scenevalues.js');
  const sc = await import('/kompartment/src/domain/scenes.js');
  const sg = await import('/kompartment/src/domain/scenegeom.js');
  const { pictureLabel } = await import('/kompartment/src/ui/sceneview.js');
  const model = ed.migrateKeys(await (await fetch(%s, { cache: 'no-store' })).json());
  ed.materialiseShorthand(model);
  ed.syncDerivedUnits(model);
  const shapes = sc.findScene(sc.readScenes(model), %s).shapes;
  const of = (m) => {
    const r = run(new Project(m));
    const outs = r.outputs();
    const picks = sv.scenePicks(outs, shapes, %s);
    const { values } = sv.sceneValues(shapes, picks, (i) => r.series(outs[i]), r.t.length, 'amount');
    return { t: [...r.t], unit: sv.sceneUnit(outs, picks), values: Object.fromEntries([...values].map(([id, v]) => [id, [...v]])) };
  };
  const kept = of(structuredClone(model));
  const moved = structuredClone(model);
  const { applied } = ai.applyInputs(moved, %s);
  const now = of(moved);
  return JSON.stringify({
    kept, now, applied, order: sg.pictureOf(shapes, 'plan', null).map((it) => it.shape.id),
    names: Object.fromEntries(shapes.map((s) => [s.id, pictureLabel(s)])),
  });
})()"""

# The colour each difference is filled in, by the page's own ramp of differences, on the part's scale up to the most.
DIFF_TINTS = """(async () => {
  const H = await import('/kompartment/src/ui/holdings.js');
  const cs = getComputedStyle(%s);
  const ramp = H.rampOf([1, 2, 3, 4, 5].map((i) => cs.getPropertyValue('--diff-' + i).trim()), H.DIFF_STOPS);
  const scale = H.scaleFor(%r, 'log6');
  return JSON.stringify(%s.map((v) => H.tintAt(ramp, H.positionAcross(scale, v)).fill));
})()"""

AT_TIME = re.compile(r'^(.+): ([^ ]+) ([^ ]+)(?: \([^)]*%\))? (more|less) than in the run (.+?) \(([^ ]+) [^ ]+ against ([^ ]+) [^ ]+\)$')
AS_MUCH = re.compile(r'^(.+): as much as in the run (.+?) \(([^ ]+) [^ ]+\)$')
PEAKS = re.compile(r'^(.+): a peak (?:([^ ]+) [^ ]+(?: \([^)]*%\))? (higher|lower) than|as high as) in the run (.+?) '
                   r'\(([^ ]+) [^ ]+ at ([^ ]+) year against ([^ ]+) [^ ]+ at ([^ ]+) year\)$')
WHEN = re.compile(r'^(.+): its peak comes (?:([^ ]+) year (later|sooner) than|when it does) in the run (.+?) \(at ([^ ]+) year against ([^ ]+) year\)$')
NEVER = re.compile(r'^(.+): nothing above nought at any time in (.+)$')
NAMED = re.compile(r'^No difference from the run (kept at [0-9:]+(?: \(\d+\))?)\.$')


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

        async def strip(view):
            await frame()
            return json.loads(await ev(STRIP % view))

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
            """A part's picture saved as SVG, as the page hands it over."""
            await catch_saves()
            try:
                await ev('window.__blob = null')
                await click("%s.querySelector('.scene-save')" % view)
                await click(MENU_PICK % json.dumps(kind))
                await until('!!window.__blob', 20)
                return await ev("(async () => window.__blob ? await window.__blob.text() : '')()")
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
            page = next(p for p in LANDSCAPE['app']['pages'] if p['name'] == 'Against a run kept')
            parts = {c['shows']: c for c in page['components'] if c['type'] == 'scene'}
            slider = next(c for c in page['components'] if c['type'] == 'slider')
            button = next(c for c in page['components'] if c['type'] == 'button')
            # Loaded twice, to start with nothing of an earlier visit offered over the page: a page writes what it
            # has open as its draft whenever it is left, every test of this origin shares that, and the second
            # load, opening the model the first left, is offered nothing.
            await load('landscape.json')
            await load('landscape.json')
            await click("document.querySelector('.tab[data-tab=app]')")

            # --- the designer ------------------------------------------------------------------------
            e = await open_part('Against a run kept', parts['time']['id'])
            rows = e['rows']
            check(e['head'] == 'Scene' and 'Against' in rows and rows.index('Of') < rows.index('Against') < rows.index('When')
                  and e['props'].get('against') == 'kept'
                  and e['options'].get('against') == [['none', 'nothing: the run as it is'], ['kept', 'a run kept: the difference from it']],
                  'the part is set by %s, Against %r of %s' % (rows, e['props'].get('against'), e['options'].get('against')))
            check(any('A button of the app keeps the run: Keep this run.' in n for n in e['notes'])
                  and not any('draws no arrows' in n for n in e['notes']), 'the notes say %s' % e['notes'])
            await choose(PROP % 'arrows', 'net')
            e = json.loads(await ev(EDITOR))
            check(any('A picture set against a run kept draws no arrows' in n for n in e['notes']), 'with arrows asked for it says %s' % e['notes'])
            await choose(PROP % 'arrows', 'none')
            await click("%s.closest('.appd-row').querySelector('.info-btn')" % (PROP % 'against'))
            await until("!!document.querySelector('#info-panel') && !document.querySelector('#info-panel').getAnimations({ subtree: true }).length", 5)
            topic = json.loads(await ev("""JSON.stringify((() => { const p = document.querySelector('#info-panel');
              return [p?.querySelector('.info-panel-title')?.textContent ?? null,
                [...(p?.querySelectorAll('.info-panel-more') ?? [])].map((a) => a.textContent.trim()),
                (p?.querySelector('.info-panel-body')?.textContent ?? '').length]; })())"""))
            await click("document.querySelector('#info-panel .info-panel-close')")
            gone = await until("!document.querySelector('#info-panel')", 5)
            check(topic[0] == 'A scene set against a run kept' and any('Set against a run kept' in m for m in topic[1]) and topic[2] > 400 and gone,
                  'the (i) of Against opens %s, and is closed by its button: %s' % (topic, gone))
            e = await open_part('Against a run kept', button['id'])
            check(e['props'].get('action') == 'keep' and ['keep', 'Keep this run'] in e['options'].get('action', []),
                  'the button does %r of %s' % (e['props'].get('action'), e['options'].get('action')))

            # --- the running app: before a run is kept ------------------------------------------------
            await run_app('Against a run kept')
            VIEW = {shows: "document.querySelector('#app-run .app-part[data-id=%s] .scene-view')" % c['id'] for shows, c in parts.items()}
            none = 'No run is kept to set this one against: keep this run, then change the controls.'
            for shows, view in VIEW.items():
                ok = await until("%s?.querySelector('.scene-readout').textContent === %s" % (view, json.dumps(none)), 40)
                s = await strip(view)
                check(ok and s['against'] is None and 'difference' not in s['caption'],
                      'before a run is kept the %s part says %r, offers %s' % (shows, s['readout'], s['against']))

            # Kept: no difference, and the run kept offered.
            await click("document.querySelector('#app-run .app-part[data-id=%s] button.app-go')" % button['id'])
            for shows, view in VIEW.items():
                ok = await until("%s.querySelector('.scene-readout').textContent.startsWith('No difference from the run kept at')" % view, 40)
                s = await strip(view)
                check(ok and s['against'] and len(s['against']) == 1 and s['against'][0][1].startswith('Against kept at'),
                      'once kept the %s part says %r, offers %s' % (shows, s['readout'], s['against']))
            first = NAMED.match((await strip(VIEW['time']))['readout'])
            name = first.group(1) if first else '?'

            # The slider to its end: each part set against the run kept.
            await ev("document.querySelector('#app-run .app-part[data-id=%s] input.app-range').focus()" % slider['id'])
            await key('End', pause=0.6)
            reds = {'time': 'Red where this run holds more than the run %s, blue where it holds less.' % name,
                    'peak': 'Red where a peak is higher than in the run %s, blue where lower.' % name,
                    'peak_time': 'Red where a peak comes later than in the run %s, blue where sooner.' % name}
            for shows, view in VIEW.items():
                ok = await until("%s.querySelector('.scene-readout').textContent.startsWith(%s)" % (view, json.dumps(reds[shows])), 60)
                check(ok, 'with the slider moved the %s part says %r' % (shows, (await strip(view))['readout']))

            # The parts name no nuclide, and open on all of them together: one is chosen on each, as a reader would.
            for view in VIEW.values():
                await ev("""(() => { const s = %s.querySelector('.holdings-family');
                  s.value = [...s.options].map((o) => o.value).find((v) => v !== '*');
                  s.dispatchEvent(new Event('change', { bubbles: true })); })()""" % view)
            for view in VIEW.values():
                await until("!/^(Working out|Reading|Waiting)/.test(%s.querySelector('.scene-readout').textContent)" % view, 60)

            # Two runs of the test's own: the model as it is, and with the drainage the slider gave it.
            nuclide = (await strip(VIEW['time']))['nuclide']
            value = await ev("Number(document.querySelector('#app-run .app-part[data-id=%s] input.app-box')?.value ?? NaN)" % slider['id'])
            changes = [{'key': 'drainage', 'target': slider['target'], 'value': value}]
            own = json.loads(await ev(OWN_TWO % (json.dumps('/kompartment/examples/landscape.json'), json.dumps(parts['time']['scene']),
                                                 json.dumps(nuclide), json.dumps(changes))))
            check(own['applied'] == 1 and value == 10, 'the slider gave the drainage ×%r, written %r' % (value, own['applied']))
            T = own['now']['t']
            unit = own['now']['unit']
            names = own['names']
            by_name = {names[i]: i for i in own['now']['values']}
            mine, theirs = own['now']['values'], own['kept']['values']
            diff = {i: [a - b for a, b in zip(mine[i], theirs[i])] for i in mine}
            top = max(abs(v) for series in diff.values() for v in series if math.isfinite(v))

            # At a time of the test's own, pointed at: by how much each shape differs, and the two numbers.
            k = nearest(T, 1000)
            await ev("""(() => { const r = %s.querySelector('.holdings-time'); r.value = '%d';
              r.dispatchEvent(new Event('input', { bubbles: true })); })()""" % (VIEW['time'], k))
            await asyncio.sleep(0.3)
            s = await strip(VIEW['time'])
            check(s['k'] == k and s['caption'] == 'Against the run kept · Plan · %s · difference from the run %s · %s' % (s['when'], name, nuclide),
                  'the picture at the time on show is %s' % s)
            found = {}
            for _, _, words in await said_over(VIEW['time']):
                m = AT_TIME.match(words)
                if m:
                    found[m.group(1)] = (number(m.group(2)) * (1 if m.group(4) == 'more' else -1), m.group(5), number(m.group(6)), number(m.group(7)), m.group(3))
                    continue
                m = AS_MUCH.match(words)
                if m:
                    found[m.group(1)] = (0.0, m.group(2), number(m.group(3)), number(m.group(3)), unit)
            wrong = {n: (got, diff[by_name[n]][k], mine[by_name[n]][k], theirs[by_name[n]][k]) for n, got in found.items()
                     if n not in by_name or got[1] != name or got[4] != unit or not near(got[0], diff[by_name[n]][k])
                     or not near(got[2], mine[by_name[n]][k]) or not near(got[3], theirs[by_name[n]][k])}
            check(len(found) == len(mine) and not wrong and any(v[0] > 0 for v in found.values()) and any(v[0] < 0 for v in found.values()),
                  'pointing at the time on show found %d of %d shapes; wrong: %s; found %s' % (len(found), len(mine), wrong, found))

            # Of the peaks: the difference of the two, wherever each falls.
            found = {}
            for _, _, words in await said_over(VIEW['peak']):
                m = PEAKS.match(words)
                if m:
                    d = 0.0 if m.group(2) is None else number(m.group(2)) * (1 if m.group(3) == 'higher' else -1)
                    found[m.group(1)] = (d, m.group(4), number(m.group(5)), number(m.group(6)), number(m.group(7)), number(m.group(8)))
            wrong = {}
            for n, got in found.items():
                i = by_name.get(n)
                a, ka = peak_of(mine[i]) if i else (None, -1)
                b, kb = peak_of(theirs[i]) if i else (None, -1)
                if i is None or got[1] != name or not near(got[0], a - b) or not near(got[2], a) or not near(got[3], T[ka], 1e-3) \
                        or not near(got[4], b) or not near(got[5], T[kb], 1e-3):
                    wrong[n] = (got, a, T[ka], b, T[kb])
            check(len(found) == len(mine) and not wrong, 'pointing at the peaks found %d of %d shapes; wrong: %s' % (len(found), len(mine), wrong))

            # Of when they fall: how much later or sooner, or never above nought.
            found = {}
            for _, _, words in await said_over(VIEW['peak_time']):
                m = WHEN.match(words)
                if m:
                    d = 0.0 if m.group(2) is None else number(m.group(2)) * (1 if m.group(3) == 'later' else -1)
                    found[m.group(1)] = (d, m.group(4), number(m.group(5)), number(m.group(6)))
                    continue
                m = NEVER.match(words)
                if m:
                    found[m.group(1)] = None
            wrong = {}
            for n, got in found.items():
                i = by_name.get(n)
                a, ka = peak_of(mine[i]) if i else (None, -1)
                b, kb = peak_of(theirs[i]) if i else (None, -1)
                if i is None:
                    wrong[n] = got
                elif got is None:
                    if a > 0 and b > 0:
                        wrong[n] = ('said never', a, b)
                elif not (a > 0 and b > 0) or got[1] != name or not near(got[0], T[ka] - T[kb], 1e-3) or not near(got[2], T[ka], 1e-3) \
                        or not near(got[3], T[kb], 1e-3):
                    wrong[n] = (got, T[ka], T[kb])
            check(len(found) == len(mine) and not wrong and any(v and v[0] != 0 for v in found.values()),
                  'pointing at when the peaks fall found %d of %d shapes; wrong: %s; found %s' % (len(found), len(mine), wrong, found))

            # Saved: each shape in the colour of its difference, under a key from minus the most to plus it.
            svg = await saved(VIEW['time'])
            values = [diff[i][k] for i in own['order'] if i in diff]
            want = json.loads(await ev(DIFF_TINTS % (VIEW['time'], top, json.dumps(values))))
            got = [f for f, i in zip(fills(svg), own['order']) if i in diff]
            texts = re.findall(r'<text[^>]*>([^<]*)</text>', svg)
            key_title = next((t for t in texts if t.startswith('Difference from the run %s · %s · %s · grey within ±' % (name, nuclide, unit))), None)
            ends = [t for t in texts if re.match(r'^[−+][0-9]', t)]
            check(len(fills(svg)) == len(own['order']) and got == want and key_title and len(ends) == 2 and near(-number(ends[0]), top) and near(number(ends[1]), top),
                  'the difference saved is in %s, against %s; its key says %r and %s (the most is %g)' % (got, want, key_title, ends, top))
            await click("%s.querySelector('.scene-save')" % VIEW['time'])
            items = json.loads(await ev(MENU_ITEMS))
            await key('Escape')
            gif = next((i for i in items if i[0].startswith('Animation')), None)
            others = [i for i in items if i[0].startswith('For ')]
            check(gif and not gif[1] and len(others) == 2 and all(i[1] and i[2] == 'of the run, not of a difference' for i in others),
                  'the Save menu of the difference offers %s' % items)

            # A second run kept: offered too, and set against; the first chosen again, set against that.
            await click("document.querySelector('#app-run .app-part[data-id=%s] button.app-go')" % button['id'])
            two = await until("%s.querySelector('.holdings-against').options.length === 2" % VIEW['time'], 40)
            ok = await until("%s.querySelector('.scene-readout').textContent.startsWith('No difference from the run kept at')" % VIEW['time'], 40)
            s = await strip(VIEW['time'])
            check(two and ok and s['chosen'] == s['against'][1][0] and s['against'][0][1] == 'Against %s' % name,
                  'with a second run kept the part offers %s, set against %r, and says %r' % (s['against'], s['chosen'], s['readout']))
            await choose("%s.querySelector('.holdings-against')" % VIEW['time'], s['against'][0][0])
            s = await strip(VIEW['time'])
            check(s['chosen'] == s['against'][0][0] and s['readout'].startswith(reds['time']),
                  'the first run kept chosen again, the part says %r' % s['readout'])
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
