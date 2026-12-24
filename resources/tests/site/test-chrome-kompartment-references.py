"""Kompartment: limits and measured data, what a model's results are set against.

The list of them is a window (kompartment/src/ui/refsdialog.js) opened from the
line above the chart, and what is in it is drawn by the chart. What the browser
is needed for:
  - a limit typed with a decimal comma is on the chart at once, under its name and
    in the legend; the results are not out of date for it, and the row says how
    high they come and which index is over it;
  - points pasted with a heading and a line that is neither are read, told of and
    drawn, the pointer reads one beside the model, and the points are changed in
    their row;
  - undone and done again they leave the chart and come back, the tick puts them
    away, which a saved view remembers, and a renamed block takes its limit with
    it, under its new name;
  - they are in a saved picture, as lines and marks and as pixels, on both
    layouts, and at the edge of a chart zoomed away from them;
  - one of a block nobody has is told of on the strip, whose link opens the window
    at a row that says why, and choosing a block there puts it right;
  - results are saved at the measured times when that is asked for, and the points
    are what the values of the model are looked for by: the search ends where the
    points were made;
  - with a sample on the screen a limit says in how many realisations it is passed;
  - at the width of a phone the window's rows stand inside it;
  - and the page raised nothing.

Serve the repository and start headless Chrome (the recipe is in README.md), by
default on ports 8765 and 9222; SITE_HTTP_PORT and SITE_CDP_PORT choose others.
Exit status is 0 when every check passes.
"""
import asyncio, json, math, os, re, sys, time, traceback, urllib.request
import websockets

HTTP = int(os.environ.get('SITE_HTTP_PORT', '8765'))
CDP = int(os.environ.get('SITE_CDP_PORT', '9222'))
PAGE = 'http://127.0.0.1:%d/kompartment/index.html?theme=light&model=biosphere.json' % HTTP

# Every error, how many times the Run button has come back from a run, every word
# put on a canvas, and what is saved instead of being put in a file.
PRELUDE = """window.__errors = []; window.__runs = 0; window.__texts = []; window.__saved = [];
addEventListener('error', e => window.__errors.push(String(e.message)));
addEventListener('unhandledrejection', e => window.__errors.push('rejected: ' + e.reason));
addEventListener('DOMContentLoaded', () => new MutationObserver((all) => { for (const m of all) if (!m.target.disabled) window.__runs++; })
  .observe(document.querySelector('#run'), { attributes: true, attributeFilter: ['disabled'] }));
{ const { fillText } = CanvasRenderingContext2D.prototype;
  CanvasRenderingContext2D.prototype.fillText = function (t, ...at) { window.__texts.push(String(t)); return fillText.call(this, t, ...at); };
  const { createObjectURL } = URL;
  URL.createObjectURL = (b) => { window.__blob = b; return createObjectURL.call(URL, b); };
  const { click } = HTMLAnchorElement.prototype;
  HTMLAnchorElement.prototype.click = function () { if (this.download) window.__saved.push([this.download, window.__blob]); else click.call(this); };
  try { delete window.showSaveFilePicker; } catch { /* not there */ } window.showSaveFilePicker = undefined; }"""

IDLE = "document.querySelector('#run').disabled === false && !document.querySelector('#run-progress.is-on')"
WINDOW = "document.querySelector('dialog.refs[open]')"
ROWS = """[...document.querySelectorAll('dialog.refs .ref-row')].map((r) => ({ name: r.querySelector('.peak-name').value,
  of: r.querySelector('.peak-of-name').textContent, num: r.querySelector('.peak-num')?.value ?? null,
  says: r.querySelector('.ref-says')?.textContent ?? null, over: !!r.querySelector('.is-over'), times: r.querySelector('.ref-times')?.textContent ?? null,
  why: r.querySelector('.peak-why')?.textContent ?? null }))"""
LEGEND = "[...document.querySelectorAll('#legend > *')].filter((e) => !e.hidden && e.getClientRects().length).map((e) => e.textContent.trim())"
TOOL = "[...document.querySelectorAll('.pick-tools button')].filter((b) => b.getClientRects().length).find((b) => /^Limits and data/.test(b.textContent))"
BUTTON = "[...document.querySelectorAll('%s')].filter((b) => b.getClientRects().length).find((b) => b.textContent.trim() === %s)"
TOP = "[...document.querySelectorAll('dialog[open]')].pop()"
DRAWN = "window.__texts.some((t) => t.includes(%s))"
WORKED = 'document.querySelector("#status").textContent'

SETTLING, RELEASE, OUT = 0.05, 1e6, 0.1
TIMES = [5, 12, 21, 33.3, 55, 90, 140]


def lake(references=None, sampled=False):
    """A lake that a release runs into, with what is in it and what that gives."""
    out = {'name': 'Lake', 'nuclides': ['Cs-137', 'I-129'],
           'simulation': {'time_unit': 'year', 'start_time': 0, 'end_time': 200, 'spacing': 'linear', 'output_points': 101,
                          'rtol': 1e-8, 'abstol': 1e-10, 'solver': 'ndf', 'iterations': 60, 'seed': 3},
           'parameters': [{'name': 'settling', 'value': SETTLING, 'unit': '1/year', 'index_lists': []},
                          {'name': 'release', 'value': RELEASE, 'unit': 'Bq/year', 'index_lists': []}],
           'compartments': [{'name': 'Lake', 'initial': '0', 'unit': 'Bq'}, {'name': 'Sediment', 'initial': '0', 'unit': 'Bq'}],
           'inflows': [{'name': 'Release', 'to': 'Lake', 'rate': 'release'}],
           'transfers': [{'name': 'Settling', 'from': 'Lake', 'to': 'Sediment', 'rate': 'settling'},
                         {'name': 'Out', 'from': 'Lake', 'to': None, 'rate': str(OUT)}],
           'expressions': [{'name': 'Conc', 'equation': 'Lake/1e6', 'unit': 'Bq/m3'},
                           {'name': 'Dose', 'equation': 'Conc*7.8e-6', 'unit': 'Sv/year'}]}
    if sampled:
        out['parameters'][1]['pdf'] = {'kind': 'unif', 'params': {'min': 0.5 * RELEASE, 'max': 1.5 * RELEASE}}
    if references is not None:
        out['references'] = references
    return out


def conc(t, settling=SETTLING, release=RELEASE, half=1.57e7):
    """What the lake's water holds of a nuclide: of I-129, unless its half-life is another's."""
    lam = math.log(2) / half + settling + OUT
    return release / lam * (1 - math.exp(-lam * t)) / 1e6


def read(t, step=2):
    """The same off a run that saves every other year: along a straight line between the two years about it."""
    a = math.floor(t / step) * step
    return conc(a) + (conc(a + step) - conc(a)) * (t - a) / step


class Page:
    def __init__(self, ws, name):
        self.ws, self.name, self.n, self.session = ws, name, 0, None
        self.passed, self.failures = 0, []

    async def cmd(self, method, params=None, session=True, limit=120):
        self.n += 1
        mid = self.n
        msg = {'id': mid, 'method': method, 'params': params or {}}
        if session and self.session:
            msg['sessionId'] = self.session
        await self.ws.send(json.dumps(msg))
        end = time.time() + limit
        while True:
            try:
                reply = json.loads(await asyncio.wait_for(self.ws.recv(), timeout=max(0.1, end - time.time())))
            except asyncio.TimeoutError:
                raise AssertionError('no answer to %s (did the tab crash?)' % method)
            if reply.get('id') == mid:
                return reply

    async def ev(self, expression):
        reply = await self.cmd('Runtime.evaluate', {'expression': expression, 'awaitPromise': True,
                                                    'returnByValue': True, 'timeout': 60000})
        result = reply.get('result', {})
        if 'exceptionDetails' in result:
            raise AssertionError('page threw: ' + json.dumps(result['exceptionDetails'])[:400])
        return result.get('result', {}).get('value')

    async def wait(self, expression, what, seconds=30):
        end = time.time() + seconds
        while time.time() < end:
            try:
                if await self.ev('!!(%s)' % expression):
                    return
            except AssertionError:
                pass
            await asyncio.sleep(0.05)
        raise AssertionError('waited in vain for ' + what)

    async def comes(self, expression, want, message, seconds=20):
        """A check of something that is on its way: what it was in the end, if not that."""
        got, end = None, time.time() + seconds
        while time.time() < end:
            got = await self.ev(expression)
            if got == want:
                break
            await asyncio.sleep(0.05)
        self.check(got == want, '%s: %r, not %r' % (message, got, want))

    def check(self, condition, message):
        if condition:
            self.passed += 1
        else:
            self.failures.append('%s: %s' % (self.name, message))

    async def set(self, expression, value):
        """Types into a box and leaves it, or chooses in a list."""
        await self.ev("""(() => { const e = %s; e.value = %s; e.dispatchEvent(new Event('input', { bubbles: true }));
          e.dispatchEvent(new Event('change', { bubbles: true })); })()""" % (expression, json.dumps(value)))

    async def press(self, expression, what):
        await self.wait(expression, what)
        await self.ev('(%s).click()' % expression)

    async def move(self, x, y):
        await self.cmd('Input.dispatchMouseEvent', {'type': 'mouseMoved', 'x': x, 'y': y})

    async def run(self, press="document.querySelector('#run')"):
        n = await self.ev('window.__runs')
        await self.press(press, 'the Run button')
        await self.wait('window.__runs > %d && %s' % (n, IDLE), 'the run')

    async def tab(self, name):
        await self.press("document.querySelector('.tab[data-tab=\"%s\"]')" % name, 'the %s tab' % name)

    async def open(self, model, width=1500, height=1000):
        """The page with a model of its own in it, run, on the Chart."""
        await self.cmd('Emulation.setDeviceMetricsOverride', {'width': width, 'height': height, 'deviceScaleFactor': 1, 'mobile': False})
        await self.cmd('Page.navigate', {'url': PAGE})
        await self.wait("document.title.includes(' — Kompartment') && %s" % IDLE, 'the page')
        await self.tab('model')
        await self.wait("document.querySelector('#json').value.length > 1000", 'the model as text')
        await self.set("document.querySelector('#json')", json.dumps(model))
        await self.press("document.querySelector('#apply:not(:disabled)')", 'Apply')
        await self.wait("document.querySelector('#apply').disabled", 'the model taken')
        await self.tab('chart')
        await self.run()

    async def chart(self, *blocks):
        """These blocks on the chart, and nothing else."""
        clear = "[...document.querySelectorAll('.pick-tools button')].find((b) => b.textContent === 'Clear')"
        await self.ev("(%s)?.click()" % clear)
        for name in blocks:
            await self.press("document.querySelector('#blocklist .trow[data-key=\"b:%s\"] .ttick')" % name, 'the box of ' + name)
        await self.wait(LEGEND + ".some((t) => /^I-129/.test(t))", 'the lines')

    async def window(self):
        await self.press(TOOL, 'the button')
        await self.wait(WINDOW + "?.querySelector('.ref-add')", 'the window')

    async def close(self):
        await self.press("document.querySelector('dialog.refs[open] .modal-close')", 'the way out')
        await self.wait("!%s" % WINDOW, 'the window gone')

    async def choose(self, button, name):
        """One of a list of series or blocks, looked for by its name."""
        await self.press(button, 'what it is of')
        await self.wait(TOP + ".querySelector('input[type=radio]')", 'the list to choose from')
        n = await self.ev(TOP + ".querySelectorAll('input[type=radio]').length")
        await self.set(TOP + ".querySelector('input[type=search], input[type=text]')", name)
        await self.wait(TOP + ".querySelectorAll('input[type=radio]').length < %d" % n, 'the few that answer')
        one = "[...%s.querySelectorAll('input[type=radio]')].find((r) => [...r.closest('label').querySelectorAll('*')].some((e) => e.textContent === %s))"
        await self.press(one % (TOP, json.dumps(name)), name + ' in the list')
        await self.wait("document.querySelectorAll('dialog[open]').length === 1", 'the list gone')

    async def picture(self, kind):
        """The chart saved by its own menu: the file's name and what is in it."""
        n = await self.ev('window.__saved.length')
        await self.ev("""(() => { const c = document.querySelector('#chart canvas').getBoundingClientRect();
          document.querySelector('#chart canvas').dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: c.x + 200, clientY: c.y + 60 })); })()""")
        item = "[...document.querySelectorAll('.menu-item')].find((e) => e.querySelector('.menu-label')?.textContent === '%s')"
        await self.press(item % 'Save as picture', 'the menu')
        await self.press(item % kind, 'the kind of picture')
        await self.wait('window.__saved.length > %d' % n, 'the picture')
        return await self.ev("""(async () => { const [name, blob] = window.__saved.at(-1); return { name, type: blob.type, size: blob.size,
          text: blob.type.includes('svg') ? await blob.text() : '' }; })()""")


async def by_hand(p):
    """A limit and measured data, added, read, changed, undone, renamed and put away."""
    await p.open(lake())
    await p.chart('Conc', 'Dose')
    await p.window()
    p.check(await p.ev(ROWS) == [], 'the list is not empty at first')
    add = "document.querySelector('.ref-add %s')"
    await p.choose(add % '.peak-of', 'Dose')
    p.check(await p.ev((add % '.peak-of-name') + '.textContent') == 'Dose', 'the block was not taken')
    # Nothing typed is no limit, and said in words that can be read over the window.
    await p.press(add % '.primary', 'Add')
    await p.wait("!document.querySelector('#flash').hidden && /Type the value/.test(document.querySelector('#flash').textContent)", 'a word of what it lacks')
    p.check(await p.ev(ROWS) == [], 'a limit without a value was added')
    await p.ev('window.__texts = []')
    await p.set(add % '.peak-num', '0,00005')
    await p.press(add % '.primary', 'Add')
    await p.wait(ROWS + '.length === 1', 'the limit')
    row = (await p.ev(ROWS))[0]
    # The highest of the two, and then the two added up; the first year saved when each is over it.
    one, both = [conc(t) * 7.8e-6 / 5e-5 for t in range(0, 201, 2)], [(conc(t) + conc(t, half=30.1671)) * 7.8e-6 / 5e-5 for t in range(0, 201, 2)]
    since = [next(2 * i for i, x in enumerate(k) if x > 1) for k in (one, both)]
    want = ('Highest of 2 is I-129, 5.200e-5 Sv/year at 200 year: %.3g times the limit. Over it from %d to 200 year. '
            'Both together come to %.3g times the limit. Over it from %d to 200 year.' % (max(one), since[0], max(both), since[1]))
    p.check(row['name'] == 'Limit on Dose' and row['num'] == '0.00005' and row['over'] and row['says'] == want,
            'the limit’s row: %r, not %r' % (row, want))
    await p.wait(DRAWN % '"Limit on Dose  5e-5"', 'its name on the chart')
    p.check(any(t.startswith('Limit on Dose') for t in await p.ev(LEGEND)), 'not in the legend: %r' % await p.ev(LEGEND))
    p.check(await p.ev("document.querySelectorAll('.stale').length") == 0, 'the results are said to be out of date for a limit')
    # Points: a heading, a comma for a point, a line that is nothing, and two kinds of bar.
    await p.press("[...document.querySelectorAll('.ref-add .seg-btn')][1]", 'Measured data')
    await p.wait(add % 'textarea', 'the box for points')
    await p.choose(add % '.peak-of', 'Conc [I-129]')
    text = 'Year\tBq/m3\tlow\thigh\n5\t3,1\t2,4\t4\n12\t5.2\t0.8\nabout then\n33.3\t7.4\t6.2\t8.5\n260\t6'
    await p.ev("(() => { const e = %s; e.value = %s; e.dispatchEvent(new Event('input', { bubbles: true })); })()" % (add % 'textarea', json.dumps(text)))
    said = await p.ev((add % '[role=status]') + '.textContent')
    p.check(said.startswith('4 points, 5 to 260 year.') and '‘Year' in said and '‘about then’' in said, 'what was made of the lines: %r' % said)
    await p.set(add % '.ref-name', 'Sampled')
    await p.press(add % '.primary', 'Add')
    await p.wait(ROWS + '.length === 2', 'the data')
    row = (await p.ev(ROWS))[1]
    model = [read(t) for t in (5, 12, 33.3)]
    mean = math.exp(sum(math.log(m / v) for m, v in zip(model, (3.1, 5.2, 7.4))) / 3)
    got = re.search(r'On average the model is ([\d.]+) times what was measured', row['says'] or '')
    p.check(row['name'] == 'Sampled' and got and abs(float(got[1]) - mean) < 0.006 and 'within a factor of two at all 3 points' in row['says']
            and '1 of its points is outside the run' in row['says'], 'the data’s row, with a mean of %.4f: %r' % (mean, row))
    inside = sum(low <= m <= high for m, (low, high) in zip(model, ((2.4, 4), (4.4, 6), (6.2, 8.5))))
    p.check('inside %s bars' % ('all 3' if inside == 3 else '%d of 3' % inside) in row['says'], 'the bars, %d of 3: %r' % (inside, row['says']))
    # Its points, opened and one of them changed.
    await p.press("document.querySelector('.ref-open')", 'the points')
    await p.wait("document.querySelectorAll('.ref-table tbody tr').length === 4", 'point by point')
    cells = await p.ev("[...document.querySelectorAll('.ref-table tbody tr')].map((r) => [...r.children].map((c) => c.textContent))")
    p.check(cells[1][1] == '5.2 (4.4 – 6)' and abs(float(cells[1][2]) - model[1]) < 2e-3 and cells[3][2] == 'outside the run', 'point by point: %r' % cells)
    box = "document.querySelector('.ref-opened textarea')"
    await p.set(box, (await p.ev(box + '.value')).replace('260\t6', '55\t6'))
    await p.comes("[...document.querySelectorAll('.ref-table tbody tr')].map((r) => r.children[0].textContent)", ['5', '12', '33.3', '55'], 'a point moved')
    await p.close()
    # The pointer over one.
    where = await p.ev("""(() => { const c = [...document.querySelectorAll('#chart canvas')][0].getBoundingClientRect(); return [c.x, c.y, c.width, c.height]; })()""")
    lin = "[...document.querySelectorAll('.seg-btn')].filter((b) => b.textContent === 'lin' && b.getClientRects().length)"
    for i in (0, 1):
        await p.ev("%s[%d].click()" % (lin, i))
    readout = None
    for step in range(60):
        await p.move(where[0] + 62 + (where[2] - 200) * step / 60, where[1] + where[3] / 2)
        readout = await p.ev("[...document.querySelectorAll('.chart-tooltip')].filter((t) => !t.hidden).map((t) => t.textContent).join(' ')")
        if 'Sampled' in readout:
            break
    p.check('Sampled' in readout, 'the pointer never read a point: %r' % readout)
    # Undone and done again, from the page.
    has = "[/^Limit on Dose/, /^Sampled/].map((r) => %s.some((t) => r.test(t)))" % LEGEND
    await p.comes(has, [True, True], 'the legend has both')
    undo, redo = "document.querySelector('#undo')", "document.querySelector('#redo')"
    for want in ([True, True], [True, True], [True, True], [True, False], [False, False]):
        # Back over the scales, the point moved, the data and the limit.
        await p.press(undo, 'Undo')
        await p.comes(has, want, 'after an undo')
    await p.press(redo, 'Redo')
    await p.comes(has, [True, False], 'after a redo')
    await p.press(redo, 'Redo')
    await p.comes(has, [True, True], 'after another')
    # Put away and back by the tick.
    tick = "[...document.querySelectorAll('#chart-settings label, .chart-settings label, label')].find((l) => l.textContent.trim() === 'Limits and data')?.querySelector('input')"
    await p.press(tick, 'the tick')
    await p.comes(has, [False, False], 'put away')
    # A saved view remembers which: this one without them, put on again after they are back.
    views = "[...document.querySelectorAll('.pick-views')].find((b) => b.getClientRects().length)"
    item = "[...document.querySelectorAll('.menu-item')].find((b) => b.textContent.replace('\u2713', '').trim().startsWith(%s))"
    await p.press(views, 'Views')
    await p.press(item % '"Save as a view"', 'Save as a view…')
    await p.set("document.querySelector('dialog.ask .ask-box')", 'Without them')
    await p.press("document.querySelector('dialog.ask .primary')", 'Save')
    await p.wait("!document.querySelector('dialog.ask')", 'the view saved')
    await p.press(tick, 'the tick')
    await p.comes(has, [True, True], 'and back')
    await p.press(views, 'Views')
    await p.press(item % '"Without them"', 'the saved view')
    await p.comes(has, [False, False], 'the view saved without them')
    await p.press(tick, 'the tick')
    await p.comes(has, [True, True], 'and back again')
    # Another name for the block, and the limit nobody named is called after it.
    await p.tab('build')
    row = "[...document.querySelectorAll('#blocklist .trow')].find((e) => e.querySelector('.tname')?.textContent === 'Dose')"
    await p.wait(row, 'the block in the tree')
    await p.ev("(%s).dispatchEvent(new MouseEvent('dblclick', { bubbles: true, detail: 2 }))" % row)
    name = "[...document.querySelectorAll('input')].find((i) => i.value === 'Dose' && i.getClientRects().length)"
    await p.wait(name, 'the box with its name')
    await p.set(name, 'Exposure')
    await p.tab('chart')
    await p.run()
    await p.wait(LEGEND + ".some((t) => /^Limit on Exposure/.test(t))", 'the limit under the new name')
    p.check(not any('Dose' in t for t in await p.ev(LEGEND)), 'the old name is still there: %r' % await p.ev(LEGEND))


REFS = [{'kind': 'limit', 'name': 'Constraint', 'of': 'Dose', 'value': 5e-5},
        {'kind': 'data', 'name': 'Sampled', 'of': 'Conc [I-129]', 'points': [[t, round(conc(t), 6)] for t in TIMES]}]


async def pictures(p):
    """In both layouts, in a saved picture, zoomed away from, and one of a block nobody has."""
    await p.open(lake(REFS + [{'kind': 'limit', 'of': 'Doze', 'value': 1}, {'kind': 'data', 'of': 'Conc [I129]', 'points': [[1, 2]]}]))
    await p.chart('Conc', 'Dose')
    svg = await p.picture('SVG')
    p.check(svg['type'] == 'image/svg+xml' and 'Constraint' in svg['text'] and 'Sampled' in svg['text'] and 'stroke-dasharray' in svg['text'],
            'the picture in lines: %s, %d bytes' % (svg['name'], svg['size']))
    parsed = await p.ev("new DOMParser().parseFromString(%s, 'image/svg+xml').querySelector('parsererror')?.textContent ?? ''" % json.dumps(svg['text']))
    p.check(parsed == '', 'the picture is no SVG: %r' % parsed)
    png = await p.picture('PNG')
    p.check(png['type'] == 'image/png' and png['size'] > 20000, 'the picture in pixels: %r' % png)
    # Without them it is another picture.
    tick = "[...document.querySelectorAll('label')].find((l) => l.textContent.trim() === 'Limits and data')?.querySelector('input')"
    await p.press(tick, 'the tick')
    bare = await p.picture('SVG')
    p.check('Constraint' not in bare['text'] and 'Sampled' not in bare['text'], 'put away, they are in the picture all the same')
    await p.press(tick, 'the tick')
    # All in one chart.
    await p.ev('window.__texts = []')
    await p.press(BUTTON % ('.pick-tools .seg-btn', '"Same chart"'), 'Same chart')
    await p.comes("document.querySelector('#panel-chart .chart-stack').dataset.panels", '1', 'one chart')
    await p.wait("[...window.__texts].some((t) => /Constraint  5e-5/.test(t))", 'the limit in the one chart')
    p.check(any(t.startswith('Sampled') for t in await p.ev(LEGEND)), 'the data in the one chart: %r' % await p.ev(LEGEND))
    await p.press(BUTTON % ('.pick-tools .seg-btn', '"Panels"'), 'Panels')
    await p.comes("document.querySelector('#panel-chart .chart-stack').dataset.panels", '2', 'two again')
    # Away from the limit by the axes' boxes: it is named at the edge.
    await p.chart('Dose')
    await p.ev('window.__texts = []')
    boxes = "[...document.querySelectorAll('.cs-axes input, #chart-settings input[type=text], .chart-settings input[type=text]')].filter((b) => b.getClientRects().length)"
    p.check(await p.ev(boxes + '.length') == 4, 'the boxes for the axes: %r' % await p.ev(boxes + '.length'))
    await p.set(boxes + '[3]', '2e-5')
    await p.wait("window.__texts.some((t) => /^↑ Constraint/.test(t))", 'the limit at the edge it is beyond')
    # The strip has the two that are of nothing, and the way to them.
    link = "[...document.querySelectorAll('button, a')].find((e) => e.textContent.trim() === %s && e.getClientRects().length)"
    await p.wait(link % '"Limit on Doze"', 'the strip')
    p.check(await p.ev('!(%s)' % (link % '"Constraint"')), 'one that is right is on the strip')
    await p.press(link % '"Limit on Doze"', 'the link')
    await p.wait(WINDOW + "?.querySelector('.ref-add')", 'the window')
    rows = await p.ev(ROWS)
    p.check(rows[0]['why'] is None and rows[1]['why'] is None and 'Doze' in (rows[2]['why'] or '') and "as in 'Conc [" in (rows[3]['why'] or ''),
            'what the rows say: %r' % rows)
    await p.choose("document.querySelectorAll('.ref-row .peak-of')[2]", 'Sediment')
    await p.comes(ROWS + '.map((r) => [r.name, r.why === null])', [['Constraint', True], ['Sampled', True], ['Limit on Sediment', True],
                                                                   ['Measured Conc [I129]', False]], 'one put right')
    await p.press("document.querySelectorAll('.ref-row')[3].querySelector('button[aria-label^=Remove]')", 'its ×')
    await p.comes(ROWS + '.map((r) => r.name)', ['Constraint', 'Sampled', 'Limit on Sediment'], 'after one was removed')
    await p.close()
    p.check(await p.ev('!(%s)' % (link % '"Limit on Doze"')), 'one put right is still on the strip')


async def fitted(p):
    """The values of the model looked for by what was measured, and results saved when it was."""
    m = lake(REFS)
    m['parameters'][0]['value'], m['parameters'][1]['value'] = 0.12, 2.2e6
    await p.open(m)
    await p.chart('Conc')
    await p.window()
    row = (await p.ev(ROWS))[1]
    p.check('saves no result at 4 of its times' in (row['times'] or ''), 'the times that are not saved: %r' % row)
    await p.press(BUTTON % ('.ref-times button', '"Save results at these times too"'), 'Save results at these times too')
    await p.close()
    await p.run()
    await p.window()
    await p.comes(ROWS + '[1].times', None, 'the run has not the times that were asked for')
    before = (await p.ev(ROWS))[1]['says']
    off = re.search(r'On average the model is ([\d.]+) times', before)
    p.check(off and float(off[1]) > 1.3, 'the values are right before they are looked for: %r' % before)
    # What was measured, as what the model should come to.
    await p.press("document.querySelector('.ref-fit')", 'Fit the model to them')
    await p.wait("document.querySelectorAll('.opt-row').length === 7", 'a target a point')
    ats = await p.ev("[...document.querySelectorAll('.opt-row .opt-at')].map((b) => Number(b.value))")
    p.check(ats == TIMES, 'each at its own time: %r' % ats)
    go = BUTTON % ('dialog[open] button', '"Optimise"')
    p.check(await p.ev('(%s).disabled' % go), 'a search can be started with nothing to vary')
    await p.press(BUTTON % ('dialog[open] button', '"Add parameters…"'), 'Add parameters')
    await p.wait(TOP + ".querySelectorAll('input[type=checkbox]').length >= 2", 'the parameters')
    await p.ev(TOP + ".querySelectorAll('input[type=checkbox]').forEach((b) => b.click())")
    await p.press("[...%s.querySelectorAll('button')].find((b) => /^Add \\d/.test(b.textContent))" % TOP, 'Add them')
    await p.wait('(%s) && !(%s).disabled' % (go, go), 'a search that can be started')
    await p.press(go, 'Optimise')
    await p.wait("document.querySelector('.opt-result')", 'an answer', 90)
    found = await p.ev("[...document.querySelectorAll('.opt-result .opt-table')].flatMap((t) => [...t.querySelectorAll('tr')].map((r) => [...r.children].map((c) => c.textContent)))")
    at = next((i for i, cells in enumerate(found) if cells[:3] == ['Parameter', 'Was', 'Becomes']), len(found))
    values = {cells[0]: float(cells[2]) for cells in found[at + 1:at + 3]}
    p.check(values.keys() == {'settling', 'release'} and abs(values['settling'] / SETTLING - 1) < 5e-3 and abs(values['release'] / RELEASE - 1) < 5e-3,
            'the values the points were made with, %g and %g: %r in %r' % (SETTLING, RELEASE, values, found[:12]))
    p.check([cells[1] for cells in found[1:8]] == ['%g year' % t for t in TIMES], 'when each is read: %r' % found[1:8])


async def sampled(p):
    """In how many realisations a limit is passed."""
    # Half of the releases end over it: what the lake holds is as much larger as the release is.
    limit = conc(200) * 7.8e-6
    await p.open(lake([{'kind': 'limit', 'name': 'Constraint', 'of': 'Dose [I-129]', 'value': limit}], sampled=True))
    await p.chart('Dose')
    await p.ev("document.querySelectorAll('details').forEach((d) => { d.open = true; })")
    n = await p.ev('window.__runs')
    await p.press("[...document.querySelectorAll('button')].find((b) => /^Probabilistic/.test(b.textContent.trim()))", 'Probabilistic')
    await p.press(BUTTON % ('dialog[open] button.primary', '"Run"'), 'Run')
    await p.wait("!document.querySelector('dialog[open]')", 'the dialog gone')
    await p.wait('window.__runs > %d && %s' % (n, IDLE), 'the sample', 60)
    await p.window()
    says = "(%s)[0].says ?? ''" % ROWS
    await p.wait("/of 60 realisations go over it/.test(%s)" % says, 'the realisations counted')
    said = await p.ev(says)
    over = re.search(r'(\d+) of 60 realisations go over it \(([\d.]+) %\)', said)
    p.check(over and 20 <= int(over[1]) <= 40 and abs(float(over[2]) - int(over[1]) / 0.6) < 0.6, 'the count: %r' % said)
    # A limit none of them reaches, and one that all do.
    await p.set("document.querySelector('.ref-row .peak-num')", str(limit * 1.6))
    await p.wait("/None of 60 realisations go over it/.test(%s)" % says, 'none over a limit out of reach')
    await p.set("document.querySelector('.ref-row .peak-num')", str(limit * 0.4))
    await p.wait("/60 of 60 realisations go over it \\(100 %%\\)/.test(%s)" % says, 'all over a low one')
    p.check(True, '')


async def narrow(p):
    """The window at the width of a phone."""
    await p.open(lake([{'kind': 'limit', 'name': 'What the authority allows for the most exposed group', 'of': 'Dose', 'value': 5e-5, 'comment': 'Its decision of last year'},
                       {'kind': 'data', 'of': 'Conc [I-129]', 'points': [[5, 3.1, 2.4, 4], [33.3, 7.4]]}, {'kind': 'limit', 'of': 'Doze', 'value': 1}]), 390, 844)
    await p.window()
    await p.press("document.querySelector('.ref-open')", 'the points')
    await p.press("[...document.querySelectorAll('.ref-add .seg-btn')][1]", 'Measured data')
    await p.wait("document.querySelector('.ref-add textarea') && document.querySelector('.ref-table')", 'everything open')
    out = await p.ev("""(() => { const d = document.querySelector('dialog.refs'), w = d.getBoundingClientRect(), out = [];
      if (w.left < 0 || w.right > innerWidth || w.bottom > innerHeight || w.top < 0) out.push(['the window', w.left, w.right, w.top, w.bottom]);
      for (const e of d.querySelectorAll('.ref-row, .ref-row > *, .ref-top > *, .peak-what > *, .ref-opened > *, .ref-add > *, .pdf-foot > *')) {
        const b = e.getBoundingClientRect(); if (b.width && (b.left < w.left - 0.5 || b.right > w.right + 0.5)) out.push([e.className || e.tagName, b.left, b.right]); }
      return out; })()""")
    p.check(not out, 'stands out of the window: %r' % out[:4])
    over = await p.ev("""(() => { const out = []; for (const r of document.querySelectorAll('.ref-row, .ref-top, .peak-what, .ref-add')) {
      const k = [...r.children].map((e) => [e.className || e.tagName, e.getBoundingClientRect()]).filter(([, b]) => b.width);
      for (let i = 0; i < k.length; i++) for (let j = i + 1; j < k.length; j++) { const [a, b] = [k[i][1], k[j][1]];
        if (a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1) out.push([k[i][0], k[j][0]]); } }
      return out; })()""")
    p.check(not over, 'one on top of another: %r' % over[:4])
    # Under one another there, with room to be read in, where a wide window has them side by side.
    wide = await p.ev("[...document.querySelectorAll('.ref-opened > *')].map((e) => Math.round(e.getBoundingClientRect().width))")
    p.check(len(wide) == 2 and min(wide) > 250, 'the points and the table are squeezed: %r' % wide)


async def part(url, step):
    """One of them, in a window of its own: a tab behind another is not drawn, and its dialogs do not close."""
    async with websockets.connect(url, max_size=2 ** 28, ping_interval=None) as ws:
        p = Page(ws, step.__name__)
        # A context of its own, whose cache is empty: the page as it is on the disk now, whatever this Chrome has loaded before.
        own = (await p.cmd('Target.createBrowserContext', {'disposeOnDetach': True}, session=False))['result']['browserContextId']
        target = (await p.cmd('Target.createTarget', {'url': 'about:blank', 'newWindow': True, 'browserContextId': own}, session=False))['result']['targetId']
        p.session = (await p.cmd('Target.attachToTarget', {'targetId': target, 'flatten': True}, session=False))['result']['sessionId']
        await p.cmd('Page.enable')
        await p.cmd('Page.addScriptToEvaluateOnNewDocument', {'source': PRELUDE})
        await p.cmd('Network.enable')
        await p.cmd('Network.setCacheDisabled', {'cacheDisabled': True})
        try:
            await step(p)
            errors = await p.ev('window.__errors')
            p.check(not errors, 'the page raised %r' % errors)
        except Exception as e:
            at = traceback.extract_tb(e.__traceback__)
            line = next((f.lineno for f in reversed(at) if f.name == step.__name__), at[-1].lineno)
            p.failures.append('%s, line %d: %s' % (p.name, line, e))
        await p.cmd('Target.disposeBrowserContext', {'browserContextId': own}, session=False)
        return p


async def main():
    steps = [by_hand, pictures, fitted, sampled, narrow]
    # Named on the command line, those parts only.
    if sys.argv[1:]:
        steps = [s for s in steps if s.__name__ in sys.argv[1:]]
    version = json.load(urllib.request.urlopen('http://127.0.0.1:%d/json/version' % CDP))
    done = await asyncio.gather(*(part(version['webSocketDebuggerUrl'], step) for step in steps))
    passed, failures = sum(p.passed for p in done), [f for p in done for f in p.failures]
    print('%d/%d checks passed' % (passed, passed + len(failures)))
    for f in failures:
        print('  FAIL', f)
    sys.exit(1 if failures else 0)


asyncio.run(main())
