"""Kompartment: a scene drawn of the model, and a run shown on it.

A scene is the model drawn as what it stands for: forms placed in space, in
metres, each showing some of the model's series. It is drawn in the App
designer, on a tab of its own after the app's pages, and a Scene part shows it
on a page: after a run each shape is filled by what it holds of one nuclide at
one of the run's output times, and a strip under the picture moves the time,
plays it and chooses the nuclide and the scale. See
kompartment/src/domain/scenes.js, scenegeom.js and scenevalues.js, and
kompartment/src/ui/sceneeditor.js, sceneview.js and scenepaint.js.

Checked with real presses, drags and keys, on the bundled biosphere model,
whose own scene is a section from the repository to the well:
  - the designer lists the model's scene after the app's pages, and + adds an
    empty one and opens it, its forms ready to draw;
  - a box dragged out on the plan lands where the pointer was, to a step of the
    grid, selected, the form put down, and is stored as its form, its place
    and its size and nothing else; Esc puts a form down; an outline is clicked
    corner by corner and Delete takes it off;
  - a size typed with a decimal comma is read when the box is left, and the
    box is not drawn again while it is typed in;
  - Add a series has the shape show a block, an index chosen names it, and
    the shape is called by what it shows;
  - a shape dragged moves by what the pointer moved, Undo puts it back, and
    three presses of an arrow key are three steps of the grid and one undo;
  - a row along the nuclides makes a shape a nuclide, each a step on and
    showing the next, says where the list ran out, and the view is fitted
    again so the whole row is in it;
  - from the south nothing is drawn, the cut is of the north, the pointer says
    east and up, and a cut that is no number is said and put back;
  - the table has a row a shape under the columns' names; a table with a
    wrong row says which rows and why and changes nothing; a table that reads
    becomes the scene, in one undo step;
  - Put it on the app places a Scene part on the page that was up, selected;
    a name already taken is refused and the box put back; a rename follows
    into the tab and the part;
  - on the running app the bundled scene opens on its part's nuclide at the
    first output time, the repository holding what the model file starts it
    with in the deepest colour of the look's ramp and the rest nothing in the
    palest; the slider takes its thumb to both ends of its track; Home, End
    and the arrow keys move it, a press on its track goes there, and a step
    keeps the canvas; play starts again from the first time, a second press
    pauses it, and a press on the track while it plays takes the time over;
    another nuclide and all of them together bring their own amounts; the
    time, the nuclide and the scale are kept across the app's pages; Save
    offers the picture and, once there is a run, the run: SVG writes a drawing
    named after the part with the caption, the shapes' names and the key in
    it, Animation (GIF) a picture for each time play steps through at twice
    the size, whose first, fifty-first and last are filled as the screen is at
    those times on the page's own ground, with the picture and its strip held
    while it is made and as they were after, and For Tecplot a text file of a
    zone a time;
  - back in the designer the part shows the same run, its colours follow the
    page from dark to light, and a dark look of the app paints it in that
    look's colours on a light page;
  - every Enter, Esc and Delete sent was taken by the page -- one it acts on
    and leaves is the browser's too, and this browser opens a page of its own
    on it, which hides the page under test -- and the page raised nothing.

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

# What an earlier visit left, where the page offers it back: the line over the tabs.
OFFERED = "(() => { const b = document.querySelector('#draft-offer'); return b && !b.hidden ? b.textContent : null; })()"

ERRORS = """window.__errors = [];
addEventListener('error', e => window.__errors.push(String(e.message)));
addEventListener('unhandledrejection', e => window.__errors.push('rejected: ' + e.reason));
window.__keys = [];
addEventListener('keydown', (e) => {
  if (!['Enter', 'Escape', 'Delete'].includes(e.key)) return;
  const sent = { key: e.key, on: e.target.dataset?.prop || e.target.className || e.target.tagName, taken: null };
  window.__keys.push(sent);
  setTimeout(() => { sent.taken = e.defaultPrevented; }, 0);
}, true);"""

IN = "document.querySelector('#panel-app %s')"
PROP = "document.querySelector('#panel-app [data-prop=%s]')"
CANVAS = IN % '.scene-edit-canvas'
RUN = "document.querySelector('#app-run %s')"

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

# The designer: its tabs, the scene editor's lists and boxes, and what the page last said.
EDITOR = """JSON.stringify((() => {
  const q = (s) => document.querySelector('#panel-app ' + s);
  const all = (s) => [...document.querySelectorAll('#panel-app ' + s)];
  const flash = document.querySelector('#flash');
  return {
    pages: all('.appd-pages:not(.appd-scenes) .appd-page:not(.appd-page-add)').map((b) => b.textContent.trim()),
    page: all('.appd-pages:not(.appd-scenes) .appd-page.is-on').map((b) => b.textContent.trim())[0] ?? null,
    scenes: all('.appd-scene-tab').map((b) => b.dataset.scene),
    scene: q('.appd-scene-tab.is-on')?.dataset.scene ?? null,
    editor: !!q('.scene-editor'),
    tools: Object.fromEntries(all('.scene-tool').map((b) => [b.dataset.form, [b.getAttribute('aria-pressed'), b.disabled]])),
    rows: all('.scene-shape-row').map((b) => [b.dataset.shape, b.textContent.trim(), b.classList.contains('is-on'), b.classList.contains('has-problem')]),
    none: q('.scene-none')?.textContent ?? null,
    view: all('.scene-views .appd-page.is-on').map((b) => b.dataset.view)[0] ?? null,
    cut: q('.scene-cut') ? [q('.scene-cut').getAttribute('aria-label'), q('.scene-cut').value, q('.scene-cut').placeholder] : null,
    hint: q('.scene-edit-hint')?.textContent ?? null,
    cursor: q('.scene-edit-canvas')?.style.cursor ?? null,
    props: Object.fromEntries(all('[data-prop]').map((e) => [e.dataset.prop, e.value ?? null])),
    head: q('.appd-props-head b')?.textContent ?? null,
    status: q('.appd-status')?.textContent ?? null,
    parts: all('.appd-item').map((i) => [i.dataset.id, i.querySelector('.app-part')?.dataset.type ?? null,
      i.querySelector('.app-part-label')?.textContent ?? null, i.classList.contains('is-selected')]),
    undo: document.querySelector('#undo').title, redo: document.querySelector('#redo').title,
    flash: flash && !flash.hidden ? flash.textContent : null,
  };
})())"""

# A Scene part's strip and picture, wherever it is drawn.
STRIP = """JSON.stringify((() => {
  const view = %s;
  if (!view) return null;
  const q = (s) => view.querySelector(s);
  const canvas = q('.scene-canvas');
  const r = canvas.getBoundingClientRect();
  const cs = getComputedStyle(view);
  return {
    off: [q('.holdings-play'), q('.holdings-time'), q('.holdings-family'), q('.holdings-scale')].map((e) => e.disabled),
    k: Number(q('.holdings-time').value), max: Number(q('.holdings-time').max),
    when: q('.holdings-when').hidden ? null : q('.holdings-when').textContent,
    nuclide: q('.holdings-family').hidden ? null : q('.holdings-family').value,
    nuclides: [...q('.holdings-family').options].map((o) => o.value),
    scale: q('.holdings-scale').value,
    glyph: q('.holdings-play').textContent, play: q('.holdings-play').getAttribute('aria-label'),
    readout: q('.scene-readout').textContent,
    caption: canvas.getAttribute('aria-label'),
    box: [r.x, r.y, r.width, r.height], track: (() => { const t = q('.holdings-time').getBoundingClientRect(); return [t.x, t.y, t.width, t.height]; })(),
    held: [1, 2, 3, 4, 5].map((i) => cs.getPropertyValue('--held-' + i).trim()),
    surface: cs.getPropertyValue('--surface-1').trim(),
  };
})())"""

# The colour of the picture at places given as fractions of its box, where it is flat round the place.
PIXELS = """JSON.stringify((() => {
  const canvas = %s.querySelector('.scene-canvas');
  const ctx = canvas.getContext('2d');
  // A place's colour where the picture is flat round it -- the same a pixel away on every side -- and
  // null where it is not: an edge or a letter is no shape's fill, and a place can fall on one.
  const flat = (ctx, x, y) => {
    const d = ctx.getImageData(x - 1, y - 1, 3, 3).data;
    const at = (i) => [d[4 * i], d[4 * i + 1], d[4 * i + 2]];
    const c = at(4);
    return [1, 3, 5, 7].every((i) => at(i).every((v, k) => v === c[k])) ? c : null;
  };
  return %s.map(([fx, fy]) => flat(ctx, Math.round(fx * canvas.width), Math.round(fy * canvas.height)));
})())"""

# The menu that is open: its headings, and each item with whether it is greyed and what it says beside its name.
MENU = """JSON.stringify((() => {
  const p = document.querySelector('.menu-layer .menu-panel:last-child');
  return !p ? null : { headings: [...p.querySelectorAll('.menu-heading')].map((h) => h.textContent.trim()),
    items: [...p.querySelectorAll('.menu-item')].map((b) => [b.querySelector('.menu-label').textContent.trim(), b.disabled, b.querySelector('.menu-hint')?.textContent ?? '']) };
})())"""

# A GIF the page saved, read by the browser's own decoder: how many pictures, how long each stays, and the colours
# of some of them at places given as fractions of the picture on screen, under the line that says what it is of.
MOVING = """(async () => {
  const blob = window.__blob;
  const decoder = new ImageDecoder({ data: await blob.arrayBuffer(), type: 'image/gif' });
  await decoder.tracks.ready;
  await decoder.completed;
  const track = decoder.tracks.selectedTrack;
  const out = { name: window.__name, type: blob.type, bytes: blob.size, frames: track.frameCount, forever: track.repetitionCount === Infinity,
    ms: [], size: null, at: {} };
  const want = %s;
  const places = %s;
  // A place's colour where the picture is flat round it -- the same a pixel away on every side -- and
  // null where it is not: an edge or a letter is no shape's fill, and a place can fall on one.
  const flat = (ctx, x, y) => {
    const d = ctx.getImageData(x - 1, y - 1, 3, 3).data;
    const at = (i) => [d[4 * i], d[4 * i + 1], d[4 * i + 2]];
    const c = at(4);
    return [1, 3, 5, 7].every((i) => at(i).every((v, k) => v === c[k])) ? c : null;
  };
  for (let i = 0; i < track.frameCount; i++) {
    const { image } = await decoder.decode({ frameIndex: i });
    out.ms.push(Math.round(image.duration / 1000));
    out.size = [image.displayWidth, image.displayHeight];
    if (want.includes(i)) {
      const canvas = new OffscreenCanvas(image.displayWidth, image.displayHeight);
      const ctx = canvas.getContext('2d');
      ctx.drawImage(image, 0, 0);
      const head = %d;
      out.at[i] = places.map(([fx, fy]) => flat(ctx, Math.round(fx * canvas.width), head + Math.round(fy * (canvas.height - head))));
    }
    image.close();
  }
  return JSON.stringify(out);
})()"""

NUCLIDES = ['I-129', 'Cl-36', 'Tc-99', 'Se-79']
SHAPES = ['Geosphere', 'Repository', 'Soil', 'Well']
COLUMNS = ['name', 'form', 'x', 'y', 'z', 'dx', 'dy', 'dz', 'radius', 'inner', 'height', 'axis', 'turn', 'points', 'colour', 'hollow', 'shows']


def rgb(hex_colour):
    """A stylesheet's #rrggbb as three numbers."""
    h = hex_colour.lstrip('#')
    return [int(h[i:i + 2], 16) for i in (0, 2, 4)]


def amount(text):
    """The number of `Repository: 8e13 Bq`."""
    return float(text.split(':')[1].split()[0])


def near(a, b, tol=6e-3):
    return abs(a - b) <= tol * max(abs(a), abs(b), 1e-300)


def parts_in(components):
    """How many parts a list of an app's parts holds, with what its panels and its tabs hold."""
    return sum(1 + parts_in(c.get('components', [])) + sum(parts_in(t.get('components', [])) for t in c.get('tabs', []))
               for c in components)


def most(colours):
    """The colour most of a shape's places are: its fill, whatever its words cover. A place read as None,
    where the picture is not flat round it, is not counted."""
    seen = {}
    for c in colours:
        if c is None:
            continue
        seen[tuple(c)] = seen.get(tuple(c), 0) + 1
    return list(max(seen, key=seen.get)) if seen else None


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

        async def click(expression):
            xy = await ev("""(() => { const e = %s; if (!e) return null; e.scrollIntoView({ block: 'nearest' });
              const b = e.getBoundingClientRect(); return [b.x + b.width / 2, b.y + b.height / 2]; })()""" % expression)
            if not xy:
                raise AssertionError('nothing to click: ' + expression[:90])
            await press(*xy)

        KEYS = {'ArrowRight': 39, 'ArrowLeft': 37, 'ArrowUp': 38, 'Home': 36, 'End': 35, 'Enter': 13, 'Escape': 27, 'Delete': 46}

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

        async def tab(name):
            await click("document.querySelector('.tab[data-tab=%s]')" % name)

        async def editor():
            return json.loads(await ev(EDITOR))

        async def model_now():
            """The model as the page holds it, read off the JSON tab."""
            await tab('model')
            m = await ev("JSON.parse(document.querySelector('#json').value)")
            await tab('app')
            return m

        async def choose(expression, value):
            # A list's own menu is the browser's and out of a page's reach: the
            # choice is made as the menu makes it.
            await ev("""(() => { const s = %s; s.value = %s;
              s.dispatchEvent(new Event('change', { bubbles: true })); })()""" % (expression, json.dumps(value)))
            await asyncio.sleep(0.3)

        async def canvas_box():
            return await ev("(() => { const r = %s.getBoundingClientRect(); return [r.x, r.y, r.width, r.height]; })()" % CANVAS)

        async def where(x, y):
            """What the line under the drawing says the pointer is at, in metres."""
            await mouse('mouseMoved', x, y)
            await asyncio.sleep(0.08)
            said = (await ev((IN % '.scene-edit-where') + '.textContent')).replace('−', '-')
            m = re.match(r'(\w+) (-?[\d.e+-]+) m · (\w+) (-?[\d.e+-]+) m', said)
            return {m.group(1): float(m.group(2)), m.group(3): float(m.group(4))} if m else {}

        async def strip(view):
            return json.loads(await ev(STRIP % view))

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

        async def pixels(view, places):
            return json.loads(await ev(PIXELS % (view, json.dumps(places))))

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

        # Loaded twice, to start with nothing of an earlier visit offered over the page. A page
        # writes what it has open as its draft whenever it is left, and every test of this
        # origin shares that; the first load leaves this model, and the second, opening the
        # same, is offered nothing.
        await load()
        await load()
        await tab('app')
        if not await ev('!!(%s)' % (IN % '.appd-scene-add')):
            print('FAIL the App designer has no scenes')
            return 1

        async def steps():
            start = {n: float(v) for n, v in next(c for c in MODEL['compartments'] if c['name'] == 'Repository')['initial'].items()}
            points = MODEL['simulation']['output_points']
            own_scene = MODEL['scenes'][0]
            own_pages = [p['name'] for p in MODEL['app']['pages']]
            own_parts = sum(parts_in(p['components']) for p in MODEL['app']['pages'])

            offered = await ev(OFFERED)
            check(offered is None, 'the page opens offered what an earlier visit left: %s' % offered)

            # --- the scenes of the model, after the app's pages --------------------
            e = await editor()
            check(e['pages'] == own_pages and own_pages[:3] == ['Dose', 'Inventories', 'Section'] and e['scenes'] == ['Section'] and e['scene'] is None and not e['editor'],
                  'the designer opens on %s with the scenes %s, %s open' % (e['pages'], e['scenes'], e['scene']))

            # --- a new scene --------------------------------------------------------
            await click(IN % '.appd-scene-add')
            e = await editor()
            check(e['scenes'] == ['Section', 'Scene 1'] and e['scene'] == 'Scene 1' and e['editor'] and e['rows'] == []
                  and (e['none'] or '').startswith('None yet') and e['props'].get('scene-name') == 'Scene 1'
                  and e['undo'].startswith('Undo a scene: add a scene'),
                  '+ does not add a scene and open it: %s' % {k: e[k] for k in ('scenes', 'scene', 'editor', 'rows', 'none', 'undo')})
            check(e['view'] == 'plan' and e['tools'] == {f: ['false', False] for f in ('box', 'cylinder', 'ring', 'outline')}
                  and e['cut'][0] == 'Cut at level',
                  'an empty scene is not ready to draw on its plan: %s %s %s' % (e['view'], e['tools'], e['cut']))

            # --- a box, dragged out on the plan -------------------------------------
            await click(IN % '.scene-tool[data-form=box]')
            e = await editor()
            check(e['tools']['box'] == ['true', False] and e['cursor'] == 'crosshair' and (e['hint'] or '').startswith('Drag from one corner to the other'),
                  'the box is not in hand: %s, %s, %s' % (e['tools']['box'], e['cursor'], e['hint']))
            x, y, w, h = await canvas_box()
            a = [x + 0.14 * w, y + 0.16 * h]
            b = [x + 0.42 * w, y + 0.42 * h]
            at_a = await where(*a)
            at_b = await where(*b)
            scale = (b[0] - a[0]) / (at_b['east'] - at_a['east'])
            step = 10 / scale
            await drag(*a, *b)
            e = await editor()
            p = e['props']
            box = None
            try:
                box = {'at': [float(p['shape-at-%d' % i]) for i in range(3)], 'size': [float(p['shape-size-%d' % i]) for i in range(3)]}
            except (KeyError, ValueError, TypeError):
                pass
            check(e['rows'] == [['s1', 'Box', True, False]] and e['tools']['box'] == ['false', False] and e['head'] == 'Box' and p.get('shape-form') == 'box',
                  'a drag with the box in hand: %s, the tool %s, the settings of %s' % (e['rows'], e['tools']['box'], e['head']))
            check(box and abs(box['at'][0] - box['size'][0] / 2 - at_a['east']) <= step and abs(box['at'][0] + box['size'][0] / 2 - at_b['east']) <= step
                  and abs(box['at'][1] + box['size'][1] / 2 - at_a['north']) <= step and abs(box['at'][1] - box['size'][1] / 2 - at_b['north']) <= step
                  and box['at'][2] == 0 and box['size'][2] > 0,
                  'the box is %s; the pointer went from %s to %s, a step being %.3g m' % (box, at_a, at_b, step))
            check(e['undo'].startswith('Undo a scene: draw a box'), 'the edit is recorded as: %s' % e['undo'])
            m = await model_now()
            made = m.get('scenes', [None, None])[1]
            check(made == {'name': 'Scene 1', 'shapes': [dict(id='s1', form='box', **box)]} and m['scenes'][0] == own_scene,
                  'the scene is stored as %s' % made)

            # Esc puts a form down, and the page takes the key.
            await click(IN % '.scene-tool[data-form=ring]')
            await ev(CANVAS + '.focus()')
            await key('Escape')
            e = await editor()
            check(e['tools']['ring'] == ['false', False] and e['cursor'] == '' and len(e['rows']) == 1, 'Esc does not put the ring down: %s' % e['tools'])

            # An outline: a click a corner, a double click the last, and Delete takes it off.
            await click(IN % '.scene-tool[data-form=outline]')
            x, y, w, h = await canvas_box()
            corners = [[x + 0.60 * w, y + 0.60 * h], [x + 0.80 * w, y + 0.60 * h], [x + 0.80 * w, y + 0.85 * h]]
            last = [x + 0.60 * w, y + 0.85 * h]
            for c in corners:
                await press(*c)
            await press(*last, clicks=2)
            e = await editor()
            m = await model_now()
            drawn = m['scenes'][1]['shapes'][1] if len(m['scenes'][1]['shapes']) > 1 else {}
            check(e['rows'] == [['s1', 'Box', False, False], ['s2', 'Outline', True, False]] and drawn.get('form') == 'outline'
                  and len(drawn.get('points', [])) == 4 and e['tools']['outline'] == ['false', False]
                  and e['undo'].startswith('Undo a scene: draw an outline'),
                  'four corners clicked: %s, stored as %s' % (e['rows'], drawn))
            wide = max(pt[0] for pt in drawn.get('points', [[0, 0]])) - min(pt[0] for pt in drawn.get('points', [[0, 0]]))
            check(abs(wide - 0.20 * w / scale) <= step, 'the outline is %.3g m wide; its corners were clicked %.3g m apart' % (wide, 0.20 * w / scale))
            await ev(CANVAS + '.focus()')
            await key('Delete')
            e = await editor()
            check(e['rows'] == [['s1', 'Box', False, False]] and e['undo'].startswith('Undo a scene: delete a shape'),
                  'Delete does not take the outline off: %s, %s' % (e['rows'], e['undo']))

            # --- a size typed, with a decimal comma ----------------------------------
            await click(IN % '.scene-shape-row[data-shape=s1]')
            await ev("window.__box = %s" % (PROP % json.dumps('shape-size-2')))
            await typed(PROP % json.dumps('shape-size-2'), '2,5')
            mid = await ev("[window.__box.isConnected, document.activeElement === window.__box, window.__box.value]")
            await key('Enter')
            await asyncio.sleep(0.3)
            e = await editor()
            check(mid == [True, True, '2,5'], 'while a size is typed its box is %s' % mid)
            check(e['props'].get('shape-size-2') == '2.5' and e['undo'].startswith('Undo a scene: size a shape'),
                  'a height typed as 2,5 is read as %s (%s)' % (e['props'].get('shape-size-2'), e['undo']))

            # --- what it shows ---------------------------------------------------------
            await click(PROP % json.dumps('series-add'))
            e = await editor()
            check(e['rows'] == [['s1', 'Repository', True, False]] and e['props'].get('series-0') == 'Repository'
                  and e['props'].get('series-0-Radionuclides') == '',
                  'Add a series: the shape is %s, showing %s' % (e['rows'], {k: v for k, v in e['props'].items() if k.startswith('series')}))
            await choose(PROP % json.dumps('series-0-Radionuclides'), '=I-129')
            e = await editor()
            m = await model_now()
            shape = m['scenes'][1]['shapes'][0]
            check(e['rows'] == [['s1', 'Repository [I-129]', True, False]]
                  and shape.get('series') == [{'block': 'Repository', 'index': {'Radionuclides': 'I-129'}}] and shape['size'][2] == 2.5,
                  'one nuclide of it chosen: %s, stored as %s' % (e['rows'], shape))

            # --- moved by a drag, put back by Undo, and stepped by the arrow keys ----------
            x, y, w, h = await canvas_box()
            cx, cy = (a[0] + b[0]) / 2, (a[1] + b[1]) / 2
            before = [float(e['props']['shape-at-%d' % i]) for i in range(3)]
            await drag(cx, cy, cx + 0.12 * w, cy)
            e = await editor()
            after = [float(e['props']['shape-at-%d' % i]) for i in range(3)]
            check(abs(after[0] - before[0] - 0.12 * w / scale) <= step and after[1:] == before[1:] and e['undo'].startswith('Undo a scene: move a shape'),
                  'dragged %.3g m east the shape went from %s to %s (%s)' % (0.12 * w / scale, before, after, e['undo']))
            await click("document.querySelector('#undo')")
            e = await editor()
            check([float(e['props'].get('shape-at-%d' % i, 'nan')) for i in range(3)] == before and e['redo'].startswith('Redo a scene: move a shape'),
                  'Undo does not put the shape back: %s' % {k: v for k, v in e['props'].items() if k.startswith('shape-at')})
            await press(cx, cy)
            for _ in range(3):
                await key('ArrowRight', pause=0.05)
            await key('ArrowUp')
            e = await editor()
            nudged = [float(e['props']['shape-at-%d' % i]) for i in range(3)]
            moved = [round(nudged[i] - before[i], 9) for i in range(3)]
            check(moved[0] > 0 and abs(moved[0] - 3 * moved[1]) < 1e-9 and moved[2] == 0 and moved[1] <= step + 1e-9
                  and await ev("document.activeElement === %s" % CANVAS),
                  'three arrows east and one north moved it by %s, a step being at most %.3g m' % (moved, step))
            await click("document.querySelector('#undo')")
            e = await editor()
            check([float(e['props'].get('shape-at-%d' % i, 'nan')) for i in range(3)] == before, 'the four steps are not one undo: %s' % e['undo'])

            # --- a row of it, along the nuclides --------------------------------------------
            await typed(PROP % json.dumps('row-step-0'), str(box['size'][0] * 1.5))
            await key('Enter')
            await choose(PROP % json.dumps('row-along'), 'Radionuclides')
            await click(PROP % json.dumps('row-make'))
            e = await editor()
            m = await model_now()
            row = m['scenes'][1]['shapes']
            check(e['rows'] == [['s%d' % (i + 1), 'Repository [%s]' % n, True, False] for i, n in enumerate(NUCLIDES)]
                  and (e['flash'] or '') == "The row is 4 long: 'Radionuclides' has no more after that." and e['head'] == '4 shapes'
                  and e['undo'].startswith('Undo a scene: make a row of shapes'),
                  'a row of five along four nuclides: %s, saying %s' % (e['rows'], e['flash']))
            check([(s.get('series') or [{}])[0].get('index', {}).get('Radionuclides') for s in row] == NUCLIDES
                  and all(near(s['at'][0], before[0] + i * box['size'][0] * 1.5, 1e-9) and s['at'][1:] == before[1:] and s['size'] == row[0]['size'] for i, s in enumerate(row)),
                  'the row is stored as %s' % [(s['at'], s.get('series')) for s in row])
            x, y, w, h = await canvas_box()
            left = (await where(x + 2, y + h / 2)).get('east')
            right = (await where(x + w - 2, y + h / 2)).get('east')
            check(left is not None and left <= row[0]['at'][0] - row[0]['size'][0] / 2 and right >= row[-1]['at'][0] + row[-1]['size'][0] / 2,
                  'the view runs from %s to %s m east; the row from %s to %s' % (left, right, row[0]['at'][0] - row[0]['size'][0] / 2, row[-1]['at'][0] + row[-1]['size'][0] / 2))

            # --- from the south ---------------------------------------------------------------
            await click(IN % '.scene-views .appd-page[data-view=front]')
            e = await editor()
            x, y, w, h = await canvas_box()
            seen = await where(x + w / 2, y + h / 2)
            check(e['view'] == 'front' and all(t == ['false', True] for t in e['tools'].values()) and e['cut'][0] == 'Cut north at'
                  and e['cut'][2].startswith('whole (') and 'drawn on the plan' in (e['hint'] or '') and sorted(seen) == ['east', 'up'],
                  'from the south: %s, %s, %s, the pointer at %s' % (e['tools'], e['cut'], e['hint'], seen))
            await typed(IN % '.scene-cut', 'abc')
            await key('Enter')
            e = await editor()
            check(e['flash'] == "'abc' is not a number." and e['cut'][1] == '', 'a cut that is no number: %s, the box %r' % (e['flash'], e['cut'][1]))
            await click(IN % '.scene-views .appd-page[data-view=plan]')

            # --- the scene as a table ------------------------------------------------------------
            await click(PROP % json.dumps('scene-table'))
            TABLE = "document.querySelector('.scene-table-dialog .scene-table-text')"
            USE = "[...document.querySelectorAll('.scene-table-dialog button')].find((b) => b.textContent.trim() === 'Use these shapes')"
            text = await ev("%s ? %s.value : null" % (TABLE, TABLE))
            lines = (text or '').rstrip('\n').split('\n')
            cells = [line.split('\t') for line in lines]
            check(len(lines) == 5 and cells[0] == COLUMNS and [c[1] for c in cells[1:]] == ['box'] * 4
                  and cells[2][COLUMNS.index('shows')] == 'Repository [Radionuclides=Cl-36]'
                  and [float(c[COLUMNS.index('dz')]) for c in cells[1:]] == [2.5] * 4,
                  'the table of the row reads %r' % text)
            wrong = lines + [lines[1].replace('box', 'sphere', 1), '\t'.join(['', '', '1', '2', '3'])]
            await ev("(() => { const t = %s; t.value = %s; t.dispatchEvent(new Event('input', { bubbles: true })); })()" % (TABLE, json.dumps('\n'.join(wrong))))
            await click(USE)
            said = await ev("[...document.querySelectorAll('.scene-table-problems p')].map((p) => p.textContent)")
            e = await editor()
            check(said == ["Row 6: 'sphere' is not a form (box, cylinder, ring, outline).", 'Row 7: No form is given (box, cylinder, ring, outline).']
                  and await ev('!!%s' % TABLE) and len(e['rows']) == 4,
                  'a table with two wrong rows says %s and leaves %d shapes' % (said, len(e['rows'])))
            first = list(cells[1])
            first[COLUMNS.index('name')] = 'First'
            first[COLUMNS.index('z')] = '2'
            ring = [''] * len(COLUMNS)
            for column, value in (('name', 'Shaft'), ('form', 'ring'), ('x', '1,5'), ('y', '-20'), ('radius', '3'), ('inner', '2'), ('height', '30'), ('colour', 'slate')):
                ring[COLUMNS.index(column)] = value
            good = [lines[0], '\t'.join(first)] + lines[2:] + ['\t'.join(ring)]
            await ev("(() => { const t = %s; t.value = %s; t.dispatchEvent(new Event('input', { bubbles: true })); })()" % (TABLE, json.dumps('\n'.join(good))))
            await click(USE)
            e = await editor()
            m = await model_now()
            shapes = m['scenes'][1]['shapes']
            check(not await ev('!!%s' % TABLE) and [r[1] for r in e['rows']] == ['First', 'Repository [Cl-36]', 'Repository [Tc-99]', 'Repository [Se-79]', 'Shaft']
                  and e['undo'].startswith('Undo a scene: set a scene from a table'),
                  'a table that reads: the shapes are %s (%s)' % ([r[1] for r in e['rows']], e['undo']))
            check(len(shapes) == 5 and shapes[0]['name'] == 'First' and shapes[0]['at'][2] == 2 and shapes[0]['series'] == row[0]['series']
                  and shapes[4] == {'id': 's5', 'name': 'Shaft', 'form': 'ring', 'at': [1.5, -20, 0], 'radius': 3, 'inner': 2, 'height': 30, 'colour': 'slate'},
                  'the table is stored as %s' % shapes)
            x, y, w, h = await canvas_box()
            low = (await where(x + w / 2, y + h - 2)).get('north')
            check(low is not None and low <= -23, 'the view reaches %s m north; the shaft the table added reaches -23' % low)

            # --- on the app, and called something else ---------------------------------------------
            await click(PROP % json.dumps('scene-place'))
            e = await editor()
            placed = [part for part in e['parts'] if part[1] == 'scene']
            check(e['scene'] is None and not e['editor'] and e['page'] == 'Dose' and len(placed) == 1 and placed[0][2] == 'Scene 1' and placed[0][3]
                  and (e['status'] or '').startswith('%d parts on %d pages' % (own_parts + 1, len(own_pages))) and e['props'].get('scene') == 'Scene 1'
                  and e['undo'].startswith('Undo the app: add a scene'),
                  'Put it on the app: page %s, the scene parts %s, %s (%s)' % (e['page'], placed, e['status'], e['undo']))
            # Before the model has run the part saves its picture; of a run it says when there will be one to save.
            # A part in the designer is drawn, not used, so its button is pressed by the page's own click here: on
            # the app this is what its menu holds for as long as a run takes.
            await ev("%s.click()" % (IN % '.scene-view .scene-save'))
            await asyncio.sleep(0.3)
            menu = json.loads(await ev(MENU))
            await key('Escape')
            check(menu and menu['headings'] == ['The picture', 'The run']
                  and menu['items'] == [[k, False, ''] for k in ('SVG', 'PNG', 'JPEG', 'Copy as picture')] + [[k, True, 'after a run'] for k in ('Animation (GIF)', 'For ParaView', 'For Tecplot')]
                  and not await ev("!!document.querySelector('.menu-layer .menu-panel')"),
                  'before a run Save offers %s' % menu)
            await click(IN % '.appd-scene-tab[data-scene="Scene 1"]')
            await typed(PROP % json.dumps('scene-name'), 'Section')
            await key('Enter')
            await asyncio.sleep(0.3)
            e = await editor()
            check(e['flash'] == "There is already a scene called 'Section'." and e['props'].get('scene-name') == 'Scene 1' and e['scenes'] == ['Section', 'Scene 1'],
                  'a name that is taken: %s, the box %r' % (e['flash'], e['props'].get('scene-name')))
            await typed(PROP % json.dumps('scene-name'), 'Row of four')
            await key('Enter')
            await asyncio.sleep(0.3)
            e = await editor()
            m = await model_now()
            part = next((c for c in m['app']['pages'][0]['components'] if c.get('type') == 'scene'), {})
            check(e['scenes'] == ['Section', 'Row of four'] and e['scene'] == 'Row of four' and part.get('scene') == 'Row of four'
                  and [s['name'] for s in m['scenes']] == ['Section', 'Row of four'] and e['undo'].startswith('Undo a scene: rename a scene'),
                  'renamed: the tabs %s, the part shows %s (%s)' % (e['scenes'], part.get('scene'), e['undo']))

            # --- the bundled scene on the running app ---------------------------------------------------
            VIEW = RUN % '.scene-view'
            await click("[...document.querySelectorAll('#panel-app button')].find((b) => b.textContent.includes('Run app'))")
            await until("!!document.querySelector('#app.is-app-run')", 5)
            await click("[...document.querySelectorAll('#app-run .app-run-page')].find((b) => b.textContent.trim() === 'Section')")
            check(await until("!!%s && !%s.querySelector('.holdings-time').disabled" % (VIEW, VIEW)), 'the run did not arrive on the scene')
            s = await strip(VIEW)
            # A part with no time of its own opens at the end of the run, as a page's Time slider does.
            check(s['max'] == points - 1 and s['k'] == s['max'] and s['when'] == '1e6 year' and not any(s['off']) and s['nuclides'] == NUCLIDES + ['*']
                  and s['nuclide'] == 'Tc-99' and s['scale'] == 'log6' and s['glyph'] == '▶'
                  and s['caption'] == 'From the repository to the well · Section 0 m north · 1e6 year · Tc-99',
                  'the strip opens as %s' % {k: s[k] for k in ('max', 'k', 'when', 'off', 'nuclides', 'nuclide', 'scale', 'caption')})
            # A slider is the browser's to draw, and a box given to it -- padding, a border -- lies
            # inside its track and stops the thumb short of both ends.
            gaps = await ends(VIEW + ".querySelector('.holdings-time')")
            check(flush(gaps), 'on the scene’s strip the thumb stops %s px from the ends of its track' % gaps)
            # Home takes it to the first time, where what follows reads it.
            await ev("%s.querySelector('.holdings-time').focus()" % VIEW)
            await key('Home')
            s = await strip(VIEW)
            check(s['k'] == 0 and s['when'] == '0 year' and s['caption'].endswith('· 0 year · Tc-99'), 'Home: %s, %s, %s' % (s['k'], s['when'], s['caption']))

            # Where each shape is on the picture, by what the strip says under the pointer.
            x, y, w, h = s['box']
            spots = {}
            says = {}
            bare = []       # and where no shape is: the ground
            for i in range(1, 30):
                for j in range(1, 20):
                    fx, fy = i / 30, j / 20
                    await mouse('mouseMoved', x + fx * w, y + fy * h)
                    said = await ev(VIEW + ".querySelector('.scene-readout').textContent")
                    if ' → ' in said:
                        continue    # an arrow over the shapes: what moves between them
                    if ':' in said:
                        spots.setdefault(said.split(':')[0], []).append([fx, fy])
                        says[said.split(':')[0]] = said
                    else:
                        bare.append([fx, fy])
            # A shape narrower than the grid's step can fall between its columns -- the well is 50 m across a section
            # 800 m wide, some 20 px on a picture whose columns are 30 px apart -- and is looked for again, between them.
            missing = [n for n in SHAPES if n not in spots]
            if missing:
                for i in range(1, 90):
                    if i % 3 == 0:
                        continue    # a column gone over already
                    for j in range(1, 20):
                        fx, fy = i / 90, j / 20
                        await mouse('mouseMoved', x + fx * w, y + fy * h)
                        said = await ev(VIEW + ".querySelector('.scene-readout').textContent")
                        if ' → ' not in said and said.split(':')[0] in missing:
                            spots.setdefault(said.split(':')[0], []).append([fx, fy])
                            says[said.split(':')[0]] = said
            await mouse('mouseMoved', x + w / 2, y + h + 60)
            check(sorted(spots) == SHAPES, 'under the pointer the picture has %s' % sorted(spots))
            check(sorted(spots) == SHAPES and near(amount(says['Repository']), start['Tc-99']) and says['Repository'].endswith(' Bq')
                  and all(says[n] == '%s: 0 Bq' % n for n in SHAPES if n != 'Repository'),
                  'at the start the shapes say %s; the repository starts with %g Bq of Tc-99' % (says, start['Tc-99']))
            fills = {n: most(await pixels(VIEW, spots[n])) for n in spots}
            check(fills.get('Repository') == rgb(s['held'][4]) and all(fills.get(n) == rgb(s['held'][0]) for n in SHAPES if n != 'Repository'),
                  'the shapes are filled %s; the ramp runs from %s to %s' % (fills, rgb(s['held'][0]), rgb(s['held'][4])))

            # The slider: keys, a press on the track, and a step that keeps the canvas.
            geo = spots.get('Geosphere', [[0.5, 0.3]])
            gx, gy = geo[len(geo) // 2]
            await mouse('mouseMoved', x + gx * w, y + gy * h)
            await ev("window.__canvas = %s.querySelector('.scene-canvas')" % VIEW)
            await ev("%s.querySelector('.holdings-time').focus()" % VIEW)
            await key('End')
            s = await strip(VIEW)
            check(s['k'] == s['max'] and s['when'] == '1e6 year' and s['caption'].endswith('· 1e6 year · Tc-99'), 'End: %s, %s, %s' % (s['k'], s['when'], s['caption']))
            await key('Home')
            for _ in range(3):
                await key('ArrowRight')
            s = await strip(VIEW)
            check(s['k'] == 3 and s['when'] != '0 year' and s['readout'].startswith('Geosphere: ') and amount(s['readout']) > 0,
                  'three steps on: %s, %s, and under the pointer %r' % (s['k'], s['when'], s['readout']))
            check(await ev("window.__canvas.isConnected && window.__canvas === %s.querySelector('.scene-canvas')" % VIEW), 'a step of the time made the canvas again')
            tx, ty, tw, th = s['track']
            await press(tx + tw / 2, ty + th / 2)
            s = await strip(VIEW)
            check(abs(s['k'] - s['max'] / 2) <= s['max'] * 0.05, 'a press on the middle of the track goes to %s of %s' % (s['k'], s['max']))

            # Play: from the first time when it is at the last; a second press pauses; a press on the track takes over.
            await ev("%s.querySelector('.holdings-time').focus()" % VIEW)
            await key('End')
            await click("%s.querySelector('.holdings-play')" % VIEW)
            await asyncio.sleep(0.6)
            s = await strip(VIEW)
            check(s['play'] == 'Pause' and s['glyph'] == '❚❚' and 0 < s['k'] < s['max'],
                  'played from the last time: %s' % {k: s[k] for k in ('play', 'glyph', 'k')})
            await click("%s.querySelector('.holdings-play')" % VIEW)
            paused = (await strip(VIEW))['k']
            await asyncio.sleep(0.5)
            s = await strip(VIEW)
            check(s['play'] == 'Play' and s['glyph'] == '▶' and s['k'] == paused and 0 < paused < s['max'],
                  'a second press does not pause it: %s at %s then %s' % (s['play'], paused, s['k']))
            await click("%s.querySelector('.holdings-play')" % VIEW)
            await asyncio.sleep(0.3)
            await press(tx + tw * 0.75, ty + th / 2)
            taken = (await strip(VIEW))['k']
            await asyncio.sleep(0.5)
            s = await strip(VIEW)
            check(s['play'] == 'Play' and s['k'] == taken and abs(taken - s['max'] * 0.75) <= s['max'] * 0.05,
                  'a press on the track while it plays: at %s, then %s of %s, %s' % (taken, s['k'], s['max'], s['play']))

            # Another nuclide, and all of them together.
            rx, ry = spots.get('Repository', [[0.3, 0.8]])[len(spots.get('Repository', [0])) // 2]
            await mouse('mouseMoved', x + rx * w, y + ry * h)
            await ev("%s.querySelector('.holdings-time').focus()" % VIEW)
            await key('Home')
            await choose("%s.querySelector('.holdings-family')" % VIEW, 'I-129')
            s = await strip(VIEW)
            check(s['nuclide'] == 'I-129' and s['caption'].endswith('· 0 year · I-129') and s['readout'].startswith('Repository: ')
                  and near(amount(s['readout']), start['I-129']),
                  'I-129: %s, %r; the repository starts with %g Bq of it' % (s['caption'], s['readout'], start['I-129']))
            await choose("%s.querySelector('.holdings-family')" % VIEW, '*')
            s = await strip(VIEW)
            check(s['nuclide'] == '*' and s['caption'].endswith('· 0 year · all nuclides') and near(amount(s['readout']), sum(start.values())),
                  'all together: %s, %r; the repository starts with %g Bq' % (s['caption'], s['readout'], sum(start.values())))

            # The time, the nuclide and the scale are the viewer's for as long as the page is open.
            await choose("%s.querySelector('.holdings-scale')" % VIEW, 'linear')
            await ev("%s.querySelector('.holdings-time').focus()" % VIEW)
            for _ in range(5):
                await key('ArrowRight', pause=0.05)
            await click("[...document.querySelectorAll('#app-run .app-run-page')].find((b) => b.textContent.trim() === 'Dose')")
            await click("[...document.querySelectorAll('#app-run .app-run-page')].find((b) => b.textContent.trim() === 'Section')")
            await until("!!%s && !%s.querySelector('.holdings-time').disabled" % (VIEW, VIEW), 5)
            s = await strip(VIEW)
            check([s['k'], s['nuclide'], s['scale']] == [5, '*', 'linear'], 'back on the page the picture is at %s' % [s['k'], s['nuclide'], s['scale']])

            # Save, the picture: an SVG of what is on show, its name the part's. With a run on it the run's three are there to choose.
            await ev("""(() => { window.__made = URL.createObjectURL; window.__press = HTMLAnchorElement.prototype.click; window.__blob = null; window.__name = null;
              URL.createObjectURL = (b) => { window.__blob = b; return window.__made.call(URL, b); };
              HTMLAnchorElement.prototype.click = function () { window.__name = this.download; }; })()""")
            pick = "[...document.querySelectorAll('.menu-layer .menu-panel:last-child .menu-item')].find((b) => b.textContent.trim() === %s)"
            await click("%s.querySelector('.scene-save')" % VIEW)
            menu = json.loads(await ev(MENU))
            await click(pick % json.dumps('SVG'))
            await until('!!window.__blob', 5)
            saved = json.loads(await ev("""(async () => { const t = window.__blob ? await window.__blob.text() : '';
              return JSON.stringify({ name: window.__name, type: window.__blob?.type ?? null, head: t.slice(0, 60), paths: (t.match(/<path/g) ?? []).length,
                title: (t.match(/<title>([^<]*)<\\/title>/) ?? [])[1] ?? null, texts: [...t.matchAll(/<text[^>]*>([^<]*)<\\/text>/g)].map((m) => m[1]) }); })()"""))
            s = await strip(VIEW)
            check(menu['headings'] == ['The picture', 'The run']
                  and menu['items'] == [[k, False, ''] for k in ('SVG', 'PNG', 'JPEG', 'Copy as picture', 'Animation (GIF)', 'For ParaView', 'For Tecplot')],
                  'with a run on the picture Save offers %s' % menu)
            check(saved['name'] == 'From the repository to the well - scene.svg' and saved['type'] == 'image/svg+xml'
                  and saved['head'].startswith('<?xml') and '<svg' in saved['head'],
                  'Save, SVG writes %s (%s): %r' % (saved['name'], saved['type'], saved['head']))
            check(saved['title'] == s['caption'] and s['caption'] in saved['texts'] and 'Geosphere' in saved['texts'] and 'all nuclides · Bq' in saved['texts']
                  and '0' in saved['texts'] and saved['paths'] >= 4 + 40,
                  'the picture saved says %s in %d paths; the one on show is %s' % (saved['texts'], saved['paths'], s['caption']))

            # Save, the run, as a moving picture: the times play steps through -- of this run's 400 every second, and
            # the last -- as the picture on show draws each, twice its size, each for as long as play shows it. What
            # the shapes are filled with at three of the times, read off the screen first, is what the pictures of
            # those times have.
            stride = max(1, -(-points // 240))
            played = list(range(0, points, stride))
            if played[-1] != points - 1:
                played.append(points - 1)
            # The first, the last, and one well into the run, where the shapes are filled as at neither.
            mid = played[50]
            places = [p for n in SHAPES for p in spots[n][:12]]
            owner = [n for n in SHAPES for _ in spots[n][:12]]

            def fills_of(colours):
                return {n: most([c for c, o in zip(colours, owner) if o == n]) for n in SHAPES}

            def fills_both(screen, saved):
                """Each shape's fill on the screen and in a picture saved of it, read at the same places: those where both
                are flat round them. Drawn twice the size, a place on an edge, a name or an arrow in one can be a
                pixel off it in the other, and a shape of two places is then filled by whichever comes first."""
                both = [(s, g, o) for s, g, o in zip(screen, saved, owner) if s is not None and g is not None]
                return ({n: most([s for s, _, o in both if o == n]) for n in SHAPES},
                        {n: most([g for _, g, o in both if o == n]) for n in SHAPES})

            await mouse('mouseMoved', x + w / 2, y + h + 60)
            # On the logarithmic scale, where what has reached the rock and the soil has a colour of its own.
            await choose("%s.querySelector('.holdings-scale')" % VIEW, 'log6')
            shown = {}
            seen_at = {}    # what each place is, where the picture is flat round it
            await ev("%s.querySelector('.holdings-time').focus()" % VIEW)
            for k, name in ((points - 1, 'End'), (0, 'Home')):
                await key(name)
                seen_at[k] = await pixels(VIEW, places)
                shown[k] = fills_of(seen_at[k])
            for _ in range(mid):
                await key('ArrowRight', pause=0.02)
            seen_at[mid] = await pixels(VIEW, places)
            shown[mid] = fills_of(seen_at[mid])
            before = await strip(VIEW)
            await ev("""(() => { window.__blob = null; window.__name = null; window.__said = [];
              const r = %s.querySelector('.scene-readout');
              window.__watch = new MutationObserver(() => { window.__said.push(r.textContent); });
              window.__watch.observe(r, { childList: true, characterData: true, subtree: true }); })()""" % VIEW)
            await click("%s.querySelector('.scene-save')" % VIEW)
            await click(pick % json.dumps('Animation (GIF)'))
            held = json.loads(await ev("JSON.stringify([%s.classList.contains('is-saving'), %s.querySelector('.scene-wrap').inert, [...%s.querySelectorAll('.holdings-row')].map((r) => r.inert)])" % (VIEW, VIEW, VIEW)))
            check(await until('!!window.__blob', 120), 'no moving picture was saved: the strip says %r' % await ev(VIEW + ".querySelector('.scene-readout').textContent"))
            moving = json.loads(await ev(MOVING % (json.dumps([0, 50, len(played) - 1]), json.dumps(places + bare), 40)))
            frame = {0: '0', mid: '50', points - 1: str(len(played) - 1)}
            after = await strip(VIEW)
            said = await ev('window.__said')
            free = json.loads(await ev("JSON.stringify([%s.classList.contains('is-saving'), %s.querySelector('.scene-wrap').inert, [...%s.querySelectorAll('.holdings-row')].map((r) => r.inert)])" % (VIEW, VIEW, VIEW)))
            check(moving['name'] == 'From the repository to the well - scene.gif' and moving['type'] == 'image/gif' and moving['forever']
                  and moving['frames'] == len(played) == 201 and stride == 2
                  and moving['size'] == [2 * round(w), 2 * (round(h) + 20)] and moving['ms'] == [90] * (len(played) - 1) + [1500],
                  'the moving picture is %s (%s): %s pictures of %s, %s; play steps through %d of the run’s %d output times and the picture is %d by %d on screen'
                  % (moving['name'], moving['type'], moving['frames'], moving['size'], sorted(set(moving['ms'])), len(played), points, round(w), round(h)))
            def off(a, b):
                return max(abs(u - v) for u, v in zip(a, b)) if a and b else 255
            apart = {}
            for k in shown:
                if frame[k] in moving['at']:
                    on_screen, in_picture = fills_both(seen_at[k], moving['at'][frame[k]])
                    apart[k] = {n: off(in_picture[n], on_screen[n]) for n in SHAPES}
            check(len(apart) == 3 and all(v <= 6 for d in apart.values() for v in d.values()) and shown[0] != shown[mid] != shown[points - 1] != shown[0],
                  'the pictures of the first time, of the fifty-first played and of the last are off what the screen shows at those times by %s of 255;'
                  ' the screen has %s' % (apart, shown))
            # The ground is the page's: the painter fills none, so it is whatever the picture was given to stand on.
            grounds = {i: most(at[len(places):]) for i, at in moving['at'].items()}
            surface = rgb(before['surface'])
            check(len(bare) >= 40 and len(grounds) == 3 and all(g is not None and max(abs(a - b) for a, b in zip(g, surface)) <= 6 for g in grounds.values()),
                  'where no shape is, at %d places, the moving picture is %s; the page’s ground is %s (%s)' % (len(bare), grounds, surface, before['surface']))
            check(held == [True, True, [True, True]] and free == [False, False, [False, False]]
                  and said[:1] == ['Saving the run…'] and 'Saving the run: picture %d of %d…' % (len(played), len(played)) in said
                  and after['readout'] == 'Saved as a moving picture: 201 times, from 0 to 1e6 year: every 2nd of the run\'s 400 output times, and the last.',
                  'while it is saved the picture and its strip are %s, and after %s; the strip said %s … and then %r' % (held, free, said[:3], after['readout']))
            check([after['k'], after['nuclide'], after['scale'], after['caption']] == [before['k'], before['nuclide'], before['scale'], before['caption']]
                  and after['k'] == mid and fills_of(await pixels(VIEW, places)) == shown[mid],
                  'after it the picture on show is at %s, and was at %s' % ([after['k'], after['caption']], [before['k'], before['caption']]))

            # And as a file for Tecplot, of a flat view as of any: what is written is the scene, not the view of it.
            await ev('window.__blob = null; window.__name = null; window.__said = []')
            await click("%s.querySelector('.scene-save')" % VIEW)
            await click(pick % json.dumps('For Tecplot'))
            check(await until('!!window.__blob', 60), 'no file for Tecplot was saved: the strip says %r' % await ev(VIEW + ".querySelector('.scene-readout').textContent"))
            tec = json.loads(await ev("""(async () => { const t = await window.__blob.text();
              window.__watch.disconnect(); URL.createObjectURL = window.__made; HTMLAnchorElement.prototype.click = window.__press;
              return JSON.stringify({ name: window.__name, type: window.__blob.type, notes: t.split('\\n').filter((l) => l.startsWith('#')),
                variables: (t.match(/^VARIABLES = (.*)$/m) ?? [])[1] ?? null, zones: [...t.matchAll(/^ZONE T="([^"]*)"$/gm)].map((m) => m[1]),
                times: [...t.matchAll(/SOLUTIONTIME=([^\\s,]+)/g)].map((m) => Number(m[1])) }); })()"""))
            told = await ev(VIEW + ".querySelector('.scene-readout').textContent")
            check(tec['name'] == 'From the repository to the well - Tecplot.dat' and tec['type'] == 'text/plain'
                  and tec['variables'] == '"X [m]" "Y [m]" "Z [m]" "Shape" ' + ' '.join('"%s [Bq]"' % n for n in NUCLIDES + ['All nuclides'])
                  and len(tec['zones']) == points and tec['zones'][0] == '0 year' and tec['times'][0] == 0 and tec['times'][-1] == 1e6
                  and tec['notes'][0] == '# From the repository to the well: a scene of a compartment model with a run on it, written by Kompartment for Tecplot.'
                  and told == 'Saved for Tecplot: %d times, from 0 to 1e6 year, with 5 variables.' % points,
                  'for Tecplot: %s (%s), %s, %d zones from %s; %r' % (tec['name'], tec['type'], tec['variables'], len(tec['zones']), tec['zones'][:1], told))

            # --- back in the designer: the same run, in the page's colours and in a look's -----------------
            await ev("%s.querySelector('.holdings-time').focus()" % VIEW)
            await key('Home')
            await choose("%s.querySelector('.holdings-scale')" % VIEW, 'log6')
            await click(RUN % '.app-run-edit')
            await until("!document.querySelector('#app.is-app-run')", 5)
            await click("[...document.querySelectorAll('#panel-app .appd-pages:not(.appd-scenes) .appd-page')].find((b) => b.textContent.trim() === 'Section')")
            DRAWN = IN % '.scene-view'
            s = await strip(DRAWN)
            ground = [[gx, gy]]
            theme = await ev('document.documentElement.dataset.theme ?? null')
            dark = most(await pixels(DRAWN, ground))
            check(s and not s['off'][1] and [s['k'], s['nuclide'], s['scale']] == [0, '*', 'log6'] and dark == rgb(s['held'][0]),
                  'in the designer the part is at %s, the geosphere %s; the palest of the ramp is %s'
                  % (s and [s['k'], s['nuclide'], s['scale']], dark, s and rgb(s['held'][0])))
            clicks = 0
            while clicks < 3 and await ev('document.documentElement.dataset.theme ?? null') != 'light':
                await click("document.querySelector('#theme')")
                clicks += 1
            await asyncio.sleep(0.4)
            s_light = await strip(DRAWN)
            light = most(await pixels(DRAWN, ground))
            check(await ev('document.documentElement.dataset.theme') == 'light' and light == rgb(s_light['held'][0]) and light != dark
                  and s_light['held'] != s['held'],
                  'on a light page the geosphere is %s; the palest of its ramp is %s, and it was %s' % (light, rgb(s_light['held'][0]), dark))
            # A dark look of the app, on the light page: the picture is in the look's colours.
            check(await ev('!!%s' % (PROP % json.dumps('app-theme'))), 'the page’s settings have no Looks to choose')
            await choose(PROP % json.dumps('app-theme'), 'terminal')
            await asyncio.sleep(0.4)
            s_look = await strip(DRAWN)
            look = most(await pixels(DRAWN, ground))
            worn = await ev("%s.closest('[data-app-theme]')?.dataset.appTheme ?? null" % DRAWN)
            check(worn == 'terminal' and look == rgb(s_look['held'][0]) and look != light and s_look['held'] != s_light['held'],
                  'in the look %s the geosphere is %s; the palest of the look’s ramp is %s, the page’s %s' % (worn, look, rgb(s_look['held'][0]), light))
            # The page's own theme, put back where it was.
            while clicks % 3:
                await click("document.querySelector('#theme')")
                clicks += 1
            check((await ev('document.documentElement.dataset.theme ?? null')) == theme, 'the page’s theme is not put back')

            # A colour scale of its own: chosen green, the part is drawn in the green its look has -- the geosphere,
            # holding nothing yet, in the palest of it -- and stores it; blue again, as it was.
            await click("[...document.querySelectorAll('#panel-app .appd-item')].find((i) => i.querySelector('.app-part')?.dataset.type === 'scene')")
            await asyncio.sleep(0.3)
            # The part chosen, by its id: the app has a Scene part on more than one page.
            chosen = await ev("document.querySelector('#panel-app .appd-item.is-selected')?.dataset.id ?? null")
            SCALE_ROW = PROP % json.dumps('colour_scale')
            options = await ev("%s ? [...%s.options].map((o) => o.value) : null" % (SCALE_ROW, SCALE_ROW))
            blue_ground = most(await pixels(DRAWN, ground))
            await choose(SCALE_ROW, 'green')
            await asyncio.sleep(0.4)
            tokens = await ev("[1, 2, 3, 4, 5].map((i) => getComputedStyle(%s).getPropertyValue('--held-green-' + i).trim())" % DRAWN)
            green_ground = most(await pixels(DRAWN, ground))
            m = await model_now()
            stored = next((c.get('colour_scale') for page in m['app']['pages'] for c in page['components'] if c.get('id') == chosen), None)
            check(chosen and options == ['blue', 'green', 'orange', 'grey'] and green_ground == rgb(tokens[0]) and green_ground != blue_ground and stored == 'green',
                  'the Colour scale offers %s; chosen green, the geosphere is %s (the palest green %s, blue %s), and the part stores %r'
                  % (options, green_ground, tokens[0], blue_ground, stored))
            await choose(SCALE_ROW, 'blue')
            await asyncio.sleep(0.4)
            again = most(await pixels(DRAWN, ground))
            stored = next((c.get('colour_scale') for page in (await model_now())['app']['pages'] for c in page['components'] if c.get('id') == chosen), None)
            check(again == blue_ground and stored == 'blue', 'blue again: the geosphere %s for %s, stored %r' % (again, blue_ground, stored))

            # Every Enter, Esc and Delete sent was the page's to take: one it leaves is the browser's, and
            # this browser makes a page of its own of it.
            keys = await ev('window.__keys')
            left = [k for k in keys if not k['taken']]
            pages = [t['url'] for t in (await cmd('Target.getTargets'))['result']['targetInfos'] if t['url'].startswith('chrome://settings')]
            check(len(keys) >= 3 and not left and not pages, 'keys the page acted on and did not take: %s; the browser opened %s' % (left, pages))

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
        await load()
        await ev("[...document.querySelectorAll('#draft-offer button')].find((b) => b.textContent.trim() === 'Discard')?.click()")
        await cmd('Target.closeTarget', {'targetId': target})
        total = passed[0] + len(failures)
        for f in failures:
            print('FAIL', f)
        print('%d/%d checks passed' % (passed[0], total))
        return 1 if failures else 0


sys.exit(asyncio.run(main()))
