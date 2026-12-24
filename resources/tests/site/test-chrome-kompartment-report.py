"""Kompartment: the model written out as a report, from Save... (kompartment/src/ui/reportfile.js).

What is said in one, and the three files as files, are held by kompartment/test/report.js.
What the browser is needed for is the pictures and the way there:
  - the window offers what can be in one, remembers what was left out, and says
    why the results cannot be in it while the model is ahead of its run;
  - each format is saved with its pictures in it, in the dark as well: on white,
    with the diagram of every sub-system and the chart with its lines;
  - the model is not changed, nothing is left on the page, and there is nothing
    more to undo;
  - the chart is as it was zoomed, and is drawn as wide as paper on any window;
  - after a sample its bands, its distributions or its scatter are the picture,
    and the realisations have a table;
  - the web page opens in a tab of its own, and closes nothing there;
  - an open group is whole in a picture of the diagram, its band too;
  - and the page raised nothing.

Serve the repository and start headless Chrome (the recipe is in README.md), by
default on ports 8765 and 9222; SITE_HTTP_PORT and SITE_CDP_PORT choose others.
Name parts on the command line to run those alone. REPORT_KEEP names a folder to
keep the files in. Exit status is 0 when every check passes.
"""
import asyncio, base64, io, json, os, re, sys, time, traceback, urllib.request, zipfile
import websockets

HTTP = int(os.environ.get('SITE_HTTP_PORT', '8765'))
CDP = int(os.environ.get('SITE_CDP_PORT', '9222'))
KEEP = os.environ.get('REPORT_KEEP')
PAGE = 'http://127.0.0.1:%d/kompartment/index.html?theme=%%s&brand=kvotab&model=%%s' % HTTP

# Every error, how many runs there have been, and what is saved instead of being put in a file.
PRELUDE = """window.__errors = []; window.__runs = 0; window.__saved = [];
addEventListener('error', e => window.__errors.push(String(e.message)));
addEventListener('unhandledrejection', e => window.__errors.push('rejected: ' + e.reason));
addEventListener('DOMContentLoaded', () => { const run = document.querySelector('#run'); if (run) new MutationObserver((all) => { for (const m of all) if (!m.target.disabled) window.__runs++; })
  .observe(run, { attributes: true, attributeFilter: ['disabled'] }); });
{ const { createObjectURL } = URL;
  URL.createObjectURL = (b) => { window.__blob = b; return createObjectURL.call(URL, b); };
  const { click } = HTMLAnchorElement.prototype;
  HTMLAnchorElement.prototype.click = function () { if (this.download) window.__saved.push([this.download, window.__blob]); else click.call(this); };
  try { delete window.showSaveFilePicker; } catch { /* not there */ } window.showSaveFilePicker = undefined; }"""

IDLE = "document.querySelector('#run').disabled === false && !document.querySelector('#run-progress.is-on')"
NOTICE = "document.querySelector('#flash:not([hidden])')?.textContent ?? ''"
BUTTON = "[...document.querySelectorAll('%s')].filter((b) => b.getClientRects().length).find((b) => b.textContent.trim() === %s)"
KIND = "[...document.querySelectorAll('dialog[open] .save-kind')].find((b) => b.querySelector('.save-kind-name').textContent === 'Report')"
TICKS = "[...document.querySelectorAll('dialog[open] .save-parts input')].map((t) => [t.dataset.part, t.checked, t.disabled])"
FORMAT = "document.querySelector('dialog[open] .save-how select')"

MODEL = {
    'name': 'Lake and wells', 'nuclides': ['Cs-137', 'I-129'], 'systems': ['Near'],
    'groups': [{'name': 'Water', 'x': 20, 'y': -90, 'w': 700, 'h': 420}],
    'layout': {'Lake': {'x': 100, 'y': 60, 'group': 'Water'}, 'Sediment': {'x': 400, 'y': 60, 'group': 'Water'}, 'Near': {'x': 100, 'y': 420}},
    'simulation': {'time_unit': 'year', 'start_time': 0, 'end_time': 200, 'spacing': 'linear', 'output_points': 21,
                   'rtol': 1e-8, 'abstol': 1e-10, 'solver': 'ndf', 'iterations': 60, 'seed': 3},
    'parameters': [{'name': 'settling', 'value': 0.05, 'unit': '1/year', 'index_lists': [], 'pdf': {'kind': 'logu', 'params': {'min': 0.01, 'max': 0.4}}},
                   {'name': 'release', 'value': 1e6, 'unit': 'Bq/year', 'index_lists': [], 'pdf': {'kind': 'unif', 'params': {'min': 5e5, 'max': 1.5e6}}}],
    'compartments': [{'name': 'Lake', 'initial': '0', 'unit': 'Bq'}, {'name': 'Sediment', 'initial': '0', 'unit': 'Bq'}],
    'inflows': [{'name': 'Release', 'to': 'Lake', 'rate': 'release'}],
    'transfers': [{'name': 'Settling', 'from': 'Lake', 'to': 'Sediment', 'rate': 'settling'}, {'name': 'Out', 'from': 'Lake', 'to': None, 'rate': '0.1'}],
    'expressions': [{'name': 'Dose', 'system': 'Near', 'equation': 'Lake*7.8e-12', 'unit': 'Sv/year'}],
    'references': [{'kind': 'limit', 'name': 'Dose limit', 'of': 'Near.Dose', 'value': 4e-5}],
}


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



    async def size(self, width, height=1000):
        await self.cmd('Emulation.setDeviceMetricsOverride', {'width': width, 'height': height, 'deviceScaleFactor': 1, 'mobile': False})

    async def open(self, model, width=1500, height=1000, theme='light', name='biosphere.json'):
        """The page with a model of its own in it, run: `None` for the one of that name as it is."""
        await self.size(width, height)
        await self.cmd('Page.navigate', {'url': PAGE % (theme, name)})
        await self.wait("document.title.includes(' — Kompartment') && %s" % IDLE, 'the page')
        if model is not None:
            await self.tab('model')
            await self.wait("document.querySelector('#json').value.length > 1000", 'the model as text')
            await self.set("document.querySelector('#json')", json.dumps(model))
            await self.press("document.querySelector('#apply:not(:disabled)')", 'Apply')
            await self.wait("document.querySelector('#apply').disabled", 'the model taken')
        await self.tab('chart')
        n = await self.ev('window.__runs')
        await self.press("document.querySelector('#run')", 'the Run button')
        await self.wait('window.__runs > %d && %s' % (n, IDLE), 'the run')

    async def tab(self, name):
        await self.press("document.querySelector('.tab[data-tab=\"%s\"]')" % name, 'the %s tab' % name)

    async def sample(self, *blocks):
        """A sample, with these blocks on the chart and nothing else."""
        await self.ev("document.querySelectorAll('details').forEach((d) => { d.open = true; })")
        n = await self.ev('window.__runs')
        await self.press("[...document.querySelectorAll('button')].find((b) => /^Probabilistic/.test(b.textContent.trim()))", 'Probabilistic')
        await self.press(BUTTON % ('dialog[open] button.primary', '"Run"'), 'Run')
        await self.wait("!document.querySelector('dialog[open]')", 'the dialog gone')
        await self.wait('window.__runs > %d && %s' % (n, IDLE), 'the sample', 60)
        await self.ev("[...document.querySelectorAll('.pick-tools button')].find((b) => b.textContent === 'Clear')?.click()")
        for name in blocks:
            await self.press("document.querySelector('#blocklist .trow[data-key=\"b:%s\"] .ttick')" % name, 'the box of ' + name)
        await self.wait("!document.querySelector('#chart-mode-row').hidden", 'the choice of pictures')

    async def show(self, mode, **how):
        """One of the pictures of the sample, drawn in this way."""
        if await self.ev("document.querySelector('#chart-mode').value") != mode:
            await self.set("document.querySelector('#chart-mode')", mode)
        await self.wait(DRAWN % mode, 'the %s drawn' % mode)
        for key, value in how.items():
            control = "document.querySelector('.hist-view [data-k=%s]')" % key
            await self.wait(control, key)
            if await self.ev(control + '.value') != value:
                await self.set(control, value)
                await self.wait("document.querySelector('.hist-view [data-k=%s]').value === %s && %s" % (key, json.dumps(value), DRAWN % mode), '%s as %s' % (key, value))



    async def copied(self):
        """The picture copied last: its kind and how large it is, and that it is one, not a blank."""
        return await self.ev("""(async () => { const [type, made] = window.__copied.at(-1); const blob = await made; const b = await createImageBitmap(blob);
          const c = new OffscreenCanvas(b.width, b.height), x = c.getContext('2d'); x.drawImage(b, 0, 0);
          const d = x.getImageData(0, 0, b.width, b.height).data, seen = new Set();
          for (let i = 0; i < d.length; i += 4 * 7) { seen.add((d[i] << 16) | (d[i + 1] << 8) | d[i + 2]); if (seen.size > 12) break; }
          return { type, blob: blob.type, w: b.width, h: b.height, colours: seen.size }; })()""")

    async def numbers(self):
        """The numbers of the picture on show, as they are copied: a head and rows."""
        n = await self.ev('window.__words.length')
        await self.menu("document.querySelector('.hist-canvas')", 'Copy the numbers')
        await self.wait('window.__words.length > %d' % n, 'the numbers')
        rows = [line.split('\t') for line in (await self.ev('window.__words.at(-1)')).split('\n')]
        return rows[0], rows[1:]

    async def writing(self, format=None, open_='Save…'):
        """The Save window at Report, in a format; pressed, if a button is named."""
        await self.press("document.querySelector('#save')", 'Save')
        await self.press(KIND, 'Report')
        await self.wait("document.querySelector('dialog[open] .save-parts')", 'what can be in one')
        if format:
            await self.set(FORMAT, format)
            await self.wait(FORMAT + ".value === '%s'" % format, 'the format')
        if open_:
            await self.press(BUTTON % ('dialog[open] .pdf-foot button', json.dumps(open_)), open_)

    async def report(self, format):
        """One saved: its name and its bytes, and what the notice said."""
        await self.ev('window.__saved = []')
        await self.writing(format)
        await self.wait('window.__saved.length', 'the file')
        await self.wait(NOTICE + ".startsWith('The report')", 'the notice')
        name, data = await self.ev("""(async () => { const [name, blob] = window.__saved[0], u = new Uint8Array(await blob.arrayBuffer());
          let s = ''; for (let i = 0; i < u.length; i += 32768) s += String.fromCharCode(...u.subarray(i, i + 32768)); return [name, btoa(s)]; })()""")
        data = base64.b64decode(data)
        if KEEP:
            open(os.path.join(KEEP, '%s-%s' % (self.name, name)), 'wb').write(data)
        return name, data, await self.ev(NOTICE)

    async def look(self, urls):
        """Of each picture: how large it is, its colour in the corner, and how many colours it has that are none of the greys."""
        return await self.ev("""Promise.all(%s.map(async (src) => { const i = new Image(); i.src = src; await i.decode();
          const c = document.createElement('canvas'); c.width = i.naturalWidth; c.height = i.naturalHeight; const g = c.getContext('2d'); g.drawImage(i, 0, 0);
          const d = g.getImageData(0, 0, c.width, c.height).data, seen = new Map(); let dark = 0;
          for (let k = 0; k < d.length; k += 4) { const m = Math.max(d[k], d[k + 1], d[k + 2]), n = Math.min(d[k], d[k + 1], d[k + 2]); if (m < 60) dark++;
            if (m - n > 90) { const h = [d[k], d[k + 1], d[k + 2]].map((v) => v >> 5).join(); seen.set(h, (seen.get(h) ?? 0) + 1); } }
          return { w: c.width, h: c.height, corner: [...d.slice(0, 3)], colours: [...seen.values()].filter((n) => n > 60).length, dark: dark * 4 / d.length }; }))""" % json.dumps(urls))


def pictures(page):
    return re.findall(r'<img src="(data:image/svg[^"]+)"', page)


def svg(url):
    return base64.b64decode(url.split(',', 1)[1]).decode()


def png(data):
    return 'data:image/png;base64,' + base64.b64encode(data).decode()


async def formats(p):
    """Each of the three, from a page in the dark."""
    await p.cmd('Emulation.setEmulatedMedia', {'features': [{'name': 'prefers-color-scheme', 'value': 'dark'}]})
    await p.open(MODEL, theme='dark')
    before = await p.ev("document.querySelector('#json').value")
    name, page, said = await p.report('html')
    page = page.decode()
    p.check(name == 'lake-and-wells-report.html', 'called %s' % name)
    p.check(re.match(r'The report, with \d+ equations and 3 figures, is written', said), 'said %r' % said)
    all_ = pictures(page)
    p.check(len(all_) == 3, '%d pictures, not the model, the sub-system and the chart' % len(all_))
    for what, it in zip(('the model', 'the sub-system', 'the chart'), await p.look(all_)):
        p.check(it['corner'] == [255, 255, 255], '%s is on %r' % (what, it['corner']))
        p.check(it['dark'] < 0.2, '%s is %d %% dark' % (what, 100 * it['dark']))
    p.check('Sediment' in svg(all_[0]) and 'Water' in svg(all_[0]) and 'Dose' in svg(all_[1]), 'a diagram is of something else')
    p.check('Figure 3.' in page and 'The largest value of each line' in page and 'Dose limit' in page, 'the results are not in it')
    # The dose is not on the chart, and its limit is held against it all the same.
    beside = re.sub('<[^>]+>', '', page.split('How the results stand to the limits')[-1]) if 'How the results stand to the limits' in page else ''
    p.check(re.search(r'Near\.Dose \[I.129\]', beside), 'the limit has nothing beside it: %r' % beside[:300])
    name, data, _ = await p.report('docx')
    word = zipfile.ZipFile(io.BytesIO(data))
    media = sorted(n for n in word.namelist() if n.startswith('word/media/'))
    p.check(name.endswith('-report.docx') and len(media) == 3 and word.testzip() is None, '%s has %r' % (name, media))
    for it in await p.look([png(word.read(n)) for n in media]):
        p.check(it['corner'] == [255, 255, 255] and it['w'] >= 700, 'in Word a picture is %r' % it)
    name, data, _ = await p.report('tex')
    tex = zipfile.ZipFile(io.BytesIO(data))
    text = tex.read('lake-and-wells-report.tex').decode()
    named = re.findall(r'\\includegraphics\[[^]]*\]\{([^}]+)\}', text)
    p.check(name.endswith('-report.zip') and len(named) == 3 and set(named) == {n for n in tex.namelist() if n.startswith('figures/')},
            'the text has %r and the ZIP %r' % (named, tex.namelist()))
    p.check(await p.ev("!document.querySelector('.paper')"), 'the paper is left on the page')
    p.check(await p.ev("document.querySelector('#undo').disabled || document.querySelector('#json').value") in (True, before), 'the model is changed by being written out')


async def window(p):
    """What can be in one: remembered, and the results refused while the model is ahead of them."""
    await p.open(MODEL)
    await p.writing('html', None)
    p.check(await p.ev(TICKS) == [[k, True, False] for k in ('diagrams', 'equations', 'data', 'settings', 'results')], 'at first %r' % await p.ev(TICKS))
    await p.ev("['equations', 'data', 'settings'].forEach((k) => document.querySelector(`dialog[open] [data-part=${k}]`).click())")
    await p.press(BUTTON % ('dialog[open] .pdf-foot button', '"Save…"'), 'Save')
    await p.wait('window.__saved.length', 'the file')
    page = await p.ev('window.__saved[0][1].text()')
    p.check('Simulation</h2>' not in page and 'id="eq_1"' not in page and len(pictures(page)) == 3, 'what was left out is in it')
    await p.writing(None, None)
    p.check([t[0] for t in await p.ev(TICKS) if t[1]] == ['diagrams', 'results'], 'not remembered: %r' % await p.ev(TICKS))
    p.check(await p.ev(FORMAT + '.value') == 'html', 'the format is not remembered')
    await p.press("document.querySelector('dialog[open] .modal-close')", 'close')
    # Ahead of its run: by a setting, with the results still on the screen; and by another model.
    await p.ev("document.querySelectorAll('details').forEach((d) => { d.open = true; })")
    END = "document.querySelector('[data-sim=end_time]')"
    await p.set(END, '300')
    await p.writing(None, None)
    p.check((await p.ev(TICKS))[-1] == ['results', False, True], 'results of an older end time are offered')
    p.check(await p.ev("/press Run/.test(document.querySelector('dialog[open] [data-part=results]').closest('label').textContent)"), 'it does not say what to do about it')
    await p.press("document.querySelector('dialog[open] .modal-close')", 'close')
    changed = dict(MODEL, transfers=[dict(MODEL['transfers'][0], rate='settling*2'), MODEL['transfers'][1]])
    await p.tab('model')
    await p.set("document.querySelector('#json')", json.dumps(changed))
    await p.press("document.querySelector('#apply:not(:disabled)')", 'Apply')
    await p.wait("document.querySelector('#apply').disabled", 'the model taken')
    await p.writing(None, None)
    p.check((await p.ev(TICKS))[-1] == ['results', False, True], 'results of another model are offered')
    p.check(await p.ev("/run/i.test(document.querySelector('dialog[open] [data-part=results]').closest('label').textContent)"), 'it does not say why')
    await p.press(BUTTON % ('dialog[open] .pdf-foot button', '"Save…"'), 'Save')
    await p.wait('window.__saved.length > 1', 'the file')
    p.check('Results' not in re.sub(r'<style.*?</style>', '', await p.ev('window.__saved[1][1].text()'), flags=re.S), 'and they are in the report')


async def chart(p):
    """The chart as it stands, on paper: zoomed as it is, and as wide on a narrow window as on a wide one."""
    await p.open(MODEL)
    _, page, _ = await p.report('html')
    whole = svg(pictures(page.decode())[2])
    await p.ev("""(() => { const c = document.querySelector('#chart .chart-canvas'), r = c.getBoundingClientRect();
      c.dispatchEvent(new WheelEvent('wheel', { bubbles: true, cancelable: true, deltaY: -400, ctrlKey: true, clientX: r.x + r.width * 0.6, clientY: r.y + r.height * 0.5 })); })()""")
    await asyncio.sleep(0.4)
    _, page, _ = await p.report('html')
    near = svg(pictures(page.decode())[2])
    words = lambda s: re.findall(r'<text[^>]*>([^<]+)<', s)
    p.check(words(whole) != words(near), 'zoomed, and the same picture')
    # The unit of the axis with its prefix, as on the screen.
    PREFIX = "[...document.querySelectorAll('.prefix-select')].find((s) => /values/i.test(s.ariaLabel))"
    await p.set(PREFIX, 'M')
    await asyncio.sleep(0.4)
    _, page, _ = await p.report('html')
    mega = svg(pictures(page.decode())[2])
    p.check('MBq' in ' '.join(words(mega)), 'the prefix is not on it: %r' % words(mega))
    # And the numbers beside it are of that unit: a million times smaller.
    numbers = lambda s: [w for w in words(s) if re.match(r'[\d.]+(e[\d-]+)?$', w)]
    p.check(numbers(mega) != numbers(near), 'MBq over the numbers of Bq: %r' % numbers(mega))
    near = mega
    await p.size(700, 700)
    await asyncio.sleep(0.4)
    _, page, _ = await p.report('html')
    small = svg(pictures(page.decode())[2])
    size = lambda s: re.search(r'<svg[^>]*width="([\d.]+)"', s).group(1)
    p.check(size(small) == size(near) == '820', 'it is %s wide on a small window and %s on a large one' % (size(small), size(near)))
    p.check(words(small) == words(near), 'a small window has another picture: %r, not %r' % (words(small), words(near)))


async def sample(p):
    """After a sample: its bands, its distributions and its scatter, and a table of what the realisations came to."""
    await p.open(MODEL)
    await p.sample('Lake', 'Sediment')
    seen = {}
    for mode in ('time', 'dist', 'scatter'):
        await p.set("document.querySelector('#chart-mode')", mode)
        _, page, _ = await p.report('html')
        page = page.decode()
        caption = re.sub('<[^>]+>', '', re.search(r'<figcaption><b>Figure 3.*?</figcaption>', page, re.S).group(0))
        seen[mode] = svg(pictures(page)[2])
        p.check('60 realisations' in caption and 'Lake' in caption, '%s: the caption is %r' % (mode, caption))
        p.check('60 realisations came to' in page and '95th percentile' in page and 'in the model’s own run' in page, '%s: no table of them' % mode)
        it = (await p.look([pictures(page)[2]]))[0]
        p.check(it['corner'] == [255, 255, 255] and it['w'] == 820 and it['h'] >= 400, '%s: %r' % (mode, it))
    p.check(len(set(seen.values())) == 3, 'three views and not three pictures')
    p.check(await p.ev("!document.querySelector('.paper')"), 'the paper is left on the page')


async def tab(p):
    """Opened instead of saved: a tab with the report in it, and none where there is none to open."""
    await p.open(MODEL)
    await p.ev("window.__open = window.open; window.open = (...a) => (window.__tab = window.__open(...a))")
    await p.writing('html', None)
    await p.wait(BUTTON % ('dialog[open] .save-open', '"Open in a new tab"'), 'the button')
    await p.cmd('Runtime.evaluate', {'expression': "(%s).click()" % (BUTTON % ('dialog[open] .save-open', '"Open in a new tab"')), 'userGesture': True})
    await p.wait("window.__tab && window.__tab.document.querySelectorAll('figure img').length === 3", 'the report in the tab')
    p.check('Lake and wells' in await p.ev("window.__tab.document.title"), 'the tab is called %r' % await p.ev("window.__tab.document.title"))
    p.check(await p.ev("[...window.__tab.document.images].every((i) => i.complete && i.naturalWidth > 0)"), 'a picture in it is not drawn')
    p.check(await p.ev("window.__tab.getComputedStyle(window.__tab.document.querySelector('main')).maxWidth !== 'none'"), 'it has lost its style')
    p.check(await p.ev('window.__saved.length') == 0, 'it is saved as well')
    await p.ev("window.__tab.close(); window.open = () => null")
    if not await p.ev("!!document.querySelector('dialog[open] .save-parts')"):
        await p.writing('html', None)
    await p.press(BUTTON % ('dialog[open] .save-open', '"Open in a new tab"'), 'again')
    await p.wait(NOTICE + ".includes('allow pop-ups')", 'why there is none')
    p.check(await p.ev(FORMAT + ".value = 'docx', " + FORMAT + ".dispatchEvent(new Event('change', { bubbles: true })), !document.querySelector('dialog[open] .save-open')"), 'a Word file can be opened in a tab')


async def group(p):
    """A picture of the diagram holds the area of an open group, which reaches past its blocks."""
    await p.open(MODEL)
    _, page, _ = await p.report('html')
    text = svg(pictures(page.decode())[0])
    x, y, w, h = map(float, re.search(r'viewBox="([^"]+)"', text).group(1).split())
    p.check(x <= 20 and y <= -90 and x + w >= 720 and y + h >= 330, 'it shows %r and the group is from 20, -90 to 720, 330' % [x, y, x + w, y + h])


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
    steps = [formats, window, chart, sample, tab, group]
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
