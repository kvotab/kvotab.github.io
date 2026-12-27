"""Kompartment: the pictures of a sample at one time, and pictures copied to the clipboard.

The Chart draws a sample as a distribution and as a scatter
(kompartment/src/ui/histview.js, scatterview.js, plotview.js), and every picture
of the page can be copied as well as saved (src/ui/picture.js). What the browser
is needed for:
  - a distribution in each of its ways: what is written on its axes, its limits,
    and the shares read under the pointer, which are the ones its own numbers give;
  - the controls of the chart over time are away while it is up, and back after;
  - it is drawn again at the size it has when the window changes;
  - on a scatter the pointer names a realisation, with a category leaving some of
    them out, and the Table shows that one: the same numbers;
  - its line is the one the copied numbers give, on each pair of axes;
  - both are saved, under their names, and copied as text;
  - the chart, the diagram, the bar over it, a scene and a profile are copied
    within the press that asks for it, as PNG at twice their size; what cannot be
    copied is said, and a profile that shows nothing is not offered;
  - both views at the width of a phone, in the dark as well;
  - and the page raised nothing.

The clipboard is a stand-in from the page's first line to its last: the computer's
own is not written to.

Serve the repository and start headless Chrome (the recipe is in README.md), by
default on ports 8765 and 9222; SITE_HTTP_PORT and SITE_CDP_PORT choose others.
Exit status is 0 when every check passes.
"""
import asyncio, json, math, os, re, sys, time, traceback, urllib.request
import websockets

HTTP = int(os.environ.get('SITE_HTTP_PORT', '8765'))
CDP = int(os.environ.get('SITE_CDP_PORT', '9222'))
PAGE = 'http://127.0.0.1:%d/kompartment/index.html?theme=%%s&model=%%s' % HTTP

# Every error, how many runs there have been, every word put on a canvas by the canvas it
# is on, what is saved instead of being put in a file, and what is copied instead of being
# put on the clipboard.
PRELUDE = """window.__errors = []; window.__runs = 0; window.__saved = []; window.__copied = []; window.__words = [];
addEventListener('error', e => window.__errors.push(String(e.message)));
addEventListener('unhandledrejection', e => window.__errors.push('rejected: ' + e.reason));
addEventListener('DOMContentLoaded', () => new MutationObserver((all) => { for (const m of all) if (!m.target.disabled) window.__runs++; })
  .observe(document.querySelector('#run'), { attributes: true, attributeFilter: ['disabled'] }));
{ const proto = CanvasRenderingContext2D.prototype, { fillText, clearRect } = proto;
  proto.fillText = function (t, ...at) { (this.canvas.__texts ??= []).push(String(t)); return fillText.call(this, t, ...at); };
  proto.clearRect = function (...at) { this.canvas.__texts = []; return clearRect.apply(this, at); };
  const { createObjectURL } = URL;
  URL.createObjectURL = (b) => { window.__blob = b; return createObjectURL.call(URL, b); };
  const { click } = HTMLAnchorElement.prototype;
  HTMLAnchorElement.prototype.click = function () { if (this.download) window.__saved.push([this.download, window.__blob]); else click.call(this); };
  try { delete window.showSaveFilePicker; } catch { /* not there */ } window.showSaveFilePicker = undefined;
  Object.defineProperty(navigator, 'clipboard', { configurable: true, value: {
    write: (items) => { const one = items[0].getType(items[0].types[0]); one.catch(() => {}); window.__copied.push([items[0].types.join(), one]); return one.then(() => {}); },
    writeText: (t) => { window.__words.push(t); return Promise.resolve(); }, read: () => Promise.reject(new Error('no')), readText: () => Promise.reject(new Error('no')) } }); }"""

IDLE = "document.querySelector('#run').disabled === false && !document.querySelector('#run-progress.is-on')"
VIEW = "document.querySelector('.hist-view[data-kind=%s]:not(.is-waiting)')"
DRAWN = VIEW + "?.querySelector('.hist-canvas')?.__texts?.length"
SEEN = "[...document.querySelectorAll('%s')].filter((e) => e.getClientRects().length)"
TEXTS = "[...document.querySelectorAll('.hist-canvas')].map((c) => c.__texts ?? [])"
ITEM = "[...document.querySelectorAll('.menu-item')].find((e) => e.querySelector('.menu-label')?.textContent === %s)"
NOTICE = "document.querySelector('#flash:not([hidden])')?.textContent ?? ''"
BUTTON = "[...document.querySelectorAll('%s')].filter((b) => b.getClientRects().length).find((b) => b.textContent.trim() === %s)"
READOUT = "(() => { const t = document.querySelector('.hist-view > .chart-tooltip:not([hidden])'); return t && [t.querySelector('.tt-head').textContent, ...[...t.querySelectorAll('.tt-row')].map((r) => [r.querySelector('.tt-name').textContent, r.querySelector('.tt-val').textContent])]; })()"

# The colour each series has in the picture's key, and the one it has among the series beside the chart.
IN_KEY = """[...document.querySelectorAll('.hist-key-item')].map((e) => e.textContent.trim() + ' ' + e.querySelector('.series-swatch').style.getPropertyValue('--swatch')).sort().join()"""
BESIDE = """[...document.querySelectorAll('#picker .pick[aria-pressed="true"]')].map((e) => [...e.childNodes].find((n) => n.nodeType === 3).textContent + ' ' + e.querySelector('.series-swatch').style.getPropertyValue('--swatch')).sort().join()"""

N = 120
LIMIT, FAR = 4e-5, 1e-2


def lake(categories=None, limits=True):
    """A lake with a release and a rate that are not known, what is in it and what that gives."""
    out = {'name': 'Lake', 'nuclides': ['Cs-137', 'I-129'],
           'simulation': {'time_unit': 'year', 'start_time': 0, 'end_time': 200, 'spacing': 'linear', 'output_points': 21,
                          'rtol': 1e-8, 'abstol': 1e-10, 'solver': 'ndf', 'iterations': N, 'seed': 3},
           'parameters': [{'name': 'settling', 'value': 0.05, 'unit': '1/year', 'index_lists': [], 'pdf': {'kind': 'logu', 'params': {'min': 0.01, 'max': 0.4}}},
                          {'name': 'release', 'value': 1e6, 'unit': 'Bq/year', 'index_lists': [], 'pdf': {'kind': 'unif', 'params': {'min': 5e5, 'max': 1.5e6}}}],
           'compartments': [{'name': 'Lake', 'initial': '0', 'unit': 'Bq'}, {'name': 'Sediment', 'initial': '0', 'unit': 'Bq'}],
           'inflows': [{'name': 'Release', 'to': 'Lake', 'rate': 'release'}],
           'transfers': [{'name': 'Settling', 'from': 'Lake', 'to': 'Sediment', 'rate': 'settling'},
                         {'name': 'Out', 'from': 'Lake', 'to': None, 'rate': '0.1'}],
           'expressions': [{'name': 'Dose', 'equation': 'Lake*7.8e-12', 'unit': 'Sv/year'}]}
    if limits:
        out['references'] = [{'kind': 'limit', 'name': 'Dose limit', 'of': 'Dose', 'value': LIMIT}, {'kind': 'limit', 'name': 'Constraint', 'of': 'Dose', 'value': FAR}]
    if categories:
        out['simulation']['categories'] = categories
    return out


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

    async def mouse(self, kind, x, y, **more):
        await self.cmd('Input.dispatchMouseEvent', {'type': kind, 'x': x, 'y': y, **more})

    async def rect(self, expression):
        return await self.ev("(() => { const e = %s, r = e.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; })()" % expression)

    async def size(self, width, height=1000):
        await self.cmd('Emulation.setDeviceMetricsOverride', {'width': width, 'height': height, 'deviceScaleFactor': 1, 'mobile': False})

    async def open(self, model, width=1500, height=1000, theme='light', name='biosphere.json', run=True):
        """The page with a model of its own in it, run unless told: `None` for the one of that name as it is."""
        await self.size(width, height)
        await self.cmd('Page.navigate', {'url': PAGE % (theme, name)})
        await self.wait("document.title.includes(' — Kompartment') && %s" % IDLE, 'the page')
        if model is not None:
            await self.tab('model')
            await self.wait("document.querySelector('#json').value.length > 1000", 'the model as text')
            await self.set("document.querySelector('#json')", json.dumps(model))
            await self.press("document.querySelector('#apply:not(:disabled)')", 'Apply')
            await self.wait("document.querySelector('#apply').disabled", 'the model taken')
        if run:
            await self.run()

    async def run(self):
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

    async def menu(self, where, *path):
        """A right click in the middle of something, and through its menu; gives how many pictures were copied by then."""
        await self.ev("""(() => { const e = %s, r = e.getBoundingClientRect();
          e.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: r.x + r.width / 2, clientY: r.y + r.height / 2 })); })()""" % where)
        return await self.through(*path)

    async def through(self, *path):
        for name in path[:-1]:
            await self.press(ITEM % json.dumps(name), name)
        last = ITEM % json.dumps(path[-1])
        await self.wait(last, path[-1])
        # Counted in the press itself: a browser takes nothing that comes after it.
        return await self.ev('(() => { const n = window.__copied.length; (%s).click(); return window.__copied.length - n; })()' % last)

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


def share(text):
    return float(text.rstrip('%')) / 100


async def distribution(p):
    """A sample as a distribution: each of its ways, what is read off it, and what it is set against."""
    await p.open(lake())
    axes = "document.querySelector('#chart-settings').getClientRects().length > 0"
    layout = "%s.some((b) => /^(Panels|Same chart)$/.test(b.textContent))" % (SEEN % '#panel-chart .seg-btn')
    await p.sample('Dose')
    p.check(await p.ev(axes) and await p.ev(layout), 'the axes and the layout of the chart over time')
    await p.show('dist', arrange='one')
    p.check(not await p.ev(axes) and not await p.ev(layout), 'the axes or the layout of the chart over time beside a distribution')
    words = (await p.ev(TEXTS))[0]
    p.check('Sv/year' in words and 'realisations' in words and 'Dose limit  4e-5' in words and any(re.match(r'Constraint +0\.01 →', w) for w in words), 'on the picture: %r' % words)
    # Every realisation is in the bins, whatever lies past their ends.
    head, rows = await p.numbers()
    p.check(head == ['from', 'to', 'Dose [Cs-137] (Sv/year)', 'Dose [I-129] (Sv/year)'] and len(rows) == 36, 'the bins: %r, %d' % (head, len(rows)))
    p.check([sum(int(r[k]) for r in rows) for k in (2, 3)] == [N, N], 'counted: %r' % [sum(int(r[k]) for r in rows) for k in (2, 3)])
    # As many as asked for.
    await p.set("document.querySelector('#chart-bins')", '9')
    await p.wait("%s && (%s)[0].length" % (DRAWN % 'dist', TEXTS), 'nine bins')
    await p.wait("/into 9 bins/.test(document.querySelector('.hist-foot').textContent)", 'nine bins said')
    p.check(len((await p.numbers())[1]) == 9, 'nine bins asked for')

    # How much of it is over a value: the numbers, what is said of the limit and what the pointer reads are one.
    await p.show('dist', **{'as': 'over'})
    p.check(await p.ev("document.querySelector('#chart-bins').getClientRects().length") == 0, 'a number of bins beside a curve')
    head, rows = await p.numbers()
    values = {name: sorted(float(r[1]) for r in rows if r[0].startswith(name)) for name in ('Dose [Cs-137]', 'Dose [I-129]')}
    p.check(head == ['series', 'value', 'share at or below', 'share over'] and all(len(v) == N for v in values.values()), 'the curve as numbers: %r' % head)
    over = lambda name, v: sum(x > v for x in values[name]) / N
    said = await p.ev("[...document.querySelectorAll('.scatter-line')].map((e) => [...e.children].map((c) => c.textContent))")
    p.check(len(said) == 2 and said[0][0] == 'Over Dose limit (4e-5)' and said[1][0] == 'Over Constraint (0.01)', 'the limits under it: %r' % said)
    for text in said[0][1:]:
        name, much = text.rsplit(' ', 1)
        p.check(abs(share(much) - over(name, LIMIT)) < 6e-4 and 0.05 < over(name, LIMIT) < 0.95, '%s: %g of the realisations are' % (text, over(name, LIMIT)))
    p.check(all(t.endswith(' 0%') for t in said[1][1:]), 'over a limit out of reach: %r' % said[1])
    for tall in ('linear', 'log'):
        await p.show('dist', tall=tall)
        box = await p.rect("document.querySelector('.hist-canvas')")
        for f in (0.35, 0.6, 0.85):
            await p.mouse('mouseMoved', box['x'] + box['w'] * f, box['y'] + box['h'] * 0.5)
            await p.wait(READOUT, 'the readout')
            read = await p.ev(READOUT)
            at = float(read[0].split()[1].replace('−', '-'))
            close = [abs(share(much) - over(name, at)) < 1.5 / N for name, much in read[1:]]
            p.check(read[0].startswith('over ') and close == [True, True], '%s, at %g: %r, and %r are' % (tall, at, read[1:], [over(n, at) for n in values]))
    await p.show('dist', **{'as': 'under'})
    await p.mouse('mouseMoved', box['x'] + box['w'] * 0.5, box['y'] + box['h'] * 0.5)
    await p.wait("(%s)?.[0].startsWith('at or below ')" % READOUT, 'the share at or below')
    read = await p.ev(READOUT)
    at = float(read[0].split()[3].replace('−', '-'))
    p.check(all(abs(1 - share(much) - over(name, at)) < 1.5 / N for name, much in read[1:]), 'at or below %g: %r' % (at, read[1:]))
    await p.mouse('mouseMoved', 5, 5)
    await p.comes(READOUT, None, 'the readout when the pointer has left')

    # At another time the picture before stays until this one is counted, and what is picked
    # meanwhile has the colour of the picture beside the chart too.
    await p.ev("""(() => { const shell = document.querySelector('.chart-shell'); window.__blank = 0;
      new MutationObserver(() => { if (!shell.querySelector('.hist-canvas')) window.__blank++; }).observe(shell, { childList: true, subtree: true }); })()""")
    for of_time in ('0', '1'):
        n = await p.ev("document.querySelector('#chart-at').value = document.querySelectorAll('#chart-at option')[%s + 3].value" % of_time)
        await p.set("document.querySelector('#chart-at')", n)
        await p.wait("%s && document.querySelector('.hist-foot').textContent.length" % (DRAWN % 'dist'), 'the picture at another time')
    p.check(await p.ev('window.__blank') == 0, 'the picture went and came: %r times' % await p.ev('window.__blank'))
    find = BUTTON % ('.pick-tools button', '"Find lines…"')
    await p.press(find, 'Find lines…')
    await p.press("document.querySelector('#blocklist .trow[data-key=\"b:Sediment\"] .ttick')", 'the box of Sediment')
    await p.wait("document.querySelectorAll('.hist-key-item').length === 4 && %s" % (DRAWN % 'dist'), 'the picture of four')
    key = await p.ev(IN_KEY)
    p.check(len(set(re.findall(r'#\w+', key))) == 4, 'four series in four colours: %r' % key)
    await p.comes(BESIDE, key, 'the colours beside the picture')
    await p.press(find, 'Find lines… again')
    await p.press("document.querySelector('#blocklist .trow[data-key=\"b:Sediment\"] .ttick')", 'the box of Sediment again')
    await p.wait("document.querySelectorAll('.hist-key-item').length === 2 && %s" % (DRAWN % 'dist'), 'the picture of two')

    # One each, and drawn again at the size it has.
    await p.show('dist', arrange='each', **{'as': 'bars'})
    p.check(await p.ev("[...document.querySelectorAll('.hist-name')].map((e) => e.textContent)") == ['Dose [Cs-137]', 'Dose [I-129]'], 'a panel each')
    sizes = "[...document.querySelectorAll('.hist-canvas')].map((c) => c.width === c.clientWidth && c.height === c.clientHeight && c.width)"
    was = await p.ev(sizes)
    await p.size(1100)
    await p.wait("(%s).every((w) => w && w !== %d)" % (sizes, was[0]), 'the panels drawn at their new size')
    p.check(all(was) and all(await p.ev(sizes)), 'drawn at %r and then %r' % (was, await p.ev(sizes)))
    # Out of the limits with the tick of the chart over time, which is theirs too.
    await p.set("document.querySelector('#chart-mode')", 'time')
    await p.wait(axes, 'the axes of the chart over time again')
    p.check(await p.ev(layout) and not await p.ev("document.querySelector('.hist-view')"), 'the chart over time is not back as it was')


async def scatter(p):
    """One against another, with the realisations a category leaves out: which each point is, and the line."""
    # The realisations with a small release are left out: about a third of them.
    await p.open(lake([{'label': 'small', 'output': 'release', 'stat': 'max', 'op': '<', 'value': 8e5, 'include': False}]))
    await p.sample('Lake', 'Dose', 'Sediment')
    await p.show('scatter', arrange='one')
    head, rows = await p.numbers()
    numbers = [int(r[0]) for r in rows]
    p.check(head[0] == 'realisation' and len(head) == 7 and N * 0.5 < len(rows) < N * 0.9 and numbers != list(range(1, len(rows) + 1)) and numbers == sorted(set(numbers)),
            'the realisations kept: %r, %r' % (head, numbers[:12]))
    said = await p.ev("document.querySelector('.hist-foot').textContent")
    p.check(said.startswith('%d of %d realisations at 200 year, against ' % (len(rows), N)), 'what it is of: ' + said)

    # The line on each pair of axes is the one these numbers give.
    x, y = head[1], next(k for k, h in enumerate(head) if h.startswith('Sediment [I-129]'))
    columns = [(float(r[1]), float(r[y])) for r in rows]
    for across, up in (('linear', 'linear'), ('log', 'log'), ('log', 'linear'), ('linear', 'log')):
        await p.show('scatter', xScale=across, yScale=up)
        lx = [math.log(a) if across == 'log' else a for a, _ in columns]
        ly = [math.log(b) if up == 'log' else b for _, b in columns]
        mx, my = sum(lx) / len(lx), sum(ly) / len(ly)
        sxy = sum((a - mx) * (b - my) for a, b in zip(lx, ly))
        r2 = sxy ** 2 / sum((a - mx) ** 2 for a in lx) / sum((b - my) ** 2 for b in ly)
        slope = sxy / sum((a - mx) ** 2 for a in lx)
        said = await p.ev("[...document.querySelectorAll('.scatter-line')].map((e) => [...e.children].map((c) => c.textContent)).find((c) => c[0].startsWith('Sediment [I-129]'))")
        form = {('linear', 'linear'): r'^y = \S+ [+−] (\S+)·x$', ('log', 'log'): r'^y = \S+·x\^(\S+)$', ('log', 'linear'): r'^y = \S+ [+−] (\S+)·log₁₀ x$',
                ('linear', 'log'): r'^y = \S+·e\^\((\S+)·x\)$'}[across, up]
        got = re.match(form, said[1])
        want = abs(slope) * (math.log(10) if (across, up) == ('log', 'linear') else 1)
        p.check(got and abs(abs(float(got[1].replace('−', '-'))) / want - 1) < 2e-3 and said[2] == 'R² = %.3f' % r2, '%s across, %s up: %r, where the slope is %g and R² %.4f' % (across, up, said, slope, r2))

    # The pointer names a realisation, and the Table shows that one.
    await p.show('scatter', arrange='each', xScale='linear', yScale='linear')
    p.check(await p.ev("document.querySelectorAll('.hist-canvas').length") == 5, 'a panel for each of the others')
    box = await p.rect("document.querySelectorAll('.hist-canvas')[0]")
    read = None
    for k in range(40):
        await p.mouse('mouseMoved', box['x'] + box['w'] * (0.3 + 0.011 * k), box['y'] + box['h'] * (0.3 + 0.013 * (k % 20)))
        read = await p.ev(READOUT)
        if read and int(read[0].split()[1]) > numbers.index(int(read[0].split()[1])) + 3:
            break
    p.check(bool(read), 'no realisation under the pointer')
    n = int(read[0].split()[1])
    row = rows[numbers.index(n)] if n in numbers else []
    p.check(read[0].startswith('Realisation ') and n in numbers and read[1][0] == x.split(' (')[0]
            and all(abs(float(value.split()[0].replace('−', '-')) / float(row[k]) - 1) < 1e-3 for k, (_, value) in ((1, read[1]), (2, read[2]))), 'read %r, where it is %r' % (read, row[:3]))
    marks = """[...document.querySelectorAll('.hist-over')].map((c) => { const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let n = 0;
      for (let i = 3; i < d.length; i += 4) if (d[i]) n++; return n > 20; })"""
    p.check(await p.ev(marks) == [True] * 5, 'marked in every panel: %r' % await p.ev(marks))
    at = await p.ev("(() => { const t = document.querySelector('.hist-view > .chart-tooltip').getBoundingClientRect(); return [t.width > 60, t.right <= innerWidth && t.bottom <= innerHeight]; })()")
    p.check(at == [True, True], 'the readout is not all on the screen')
    await p.ev("""(() => { const c = document.querySelector('.hist-canvas'); c.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: %g, clientY: %g })); })()"""
               % (box['x'] + box['w'] / 2, box['y'] + box['h'] / 2))
    p.check(await p.ev("[...document.querySelectorAll('.menu-layer .menu-heading, .menu-layer [class*=heading]')].some((e) => e.textContent === 'Realisation %d')" % n), 'the menu does not name it')
    await p.press(ITEM % '"Show it in the Table"', 'the Table')
    await p.wait("document.querySelector('.tab[data-tab=table].is-active, .tab[data-tab=table][aria-selected=true]')", 'the Table')
    await p.comes("[document.querySelector('#table-series').value, document.querySelector('#table-real').value]", ['realisation', str(n)], 'the realisation of the Table')
    last = "[...document.querySelectorAll('#panel-table table')].filter((t) => t.getClientRects().length).map((t) => [[...t.querySelectorAll('thead th')].map((e) => e.textContent), [...t.querySelectorAll('tbody tr')].map((r) => [...r.children].map((c) => c.textContent))])[0]"
    await p.wait("(%s)?.[1].some((r) => r[0] === '200')" % last, 'its numbers')
    titles, lines = await p.ev(last)
    end = next(r for r in lines if r[0] == '200')
    k = next(i for i, t in enumerate(titles) if t.startswith(x.split(' (')[0]))
    p.check(abs(float(end[k].replace('−', '-')) / float(row[1]) - 1) < 1e-3, 'at 200 year the Table has %s for realisation %d, the scatter %s' % (end[k], n, row[1]))


async def keeping(p):
    """Both pictures saved and copied, and their numbers as a file."""
    await p.open(lake())
    await p.sample('Dose')
    for mode, what in (('dist', 'distribution'), ('scatter', 'scatter')):
        await p.show(mode)
        n = await p.ev('window.__saved.length')
        await p.menu("document.querySelector('.hist-canvas')", 'Save as picture', 'SVG')
        await p.wait('window.__saved.length > %d' % n, 'the picture')
        got = await p.ev("(async () => { const [name, blob] = window.__saved.at(-1); return [name, blob.type, await blob.text()]; })()")
        words = re.findall(r'<text[^>]*>([^<]*)</text>', got[2])
        p.check(got[0] == 'Lake - %s.svg' % what and got[1] == 'image/svg+xml' and any(w.startswith('%d realisations' % N) for w in words) and 'Dose [I-129]' in ' '.join(words)
                and 'var(--' not in got[2] and 'NaN' not in got[2], '%s saved: %r, %r' % (what, got[:2], words[:20]))
        view = await p.rect(VIEW % mode)
        during = await p.menu("document.querySelector('.hist-canvas')", 'Copy as picture')
        got = await p.copied()
        p.check(during == 1 and got['type'] == 'image/png' and got['blob'] == 'image/png' and got['colours'] > 5 and abs(got['w'] - 2 * view['w']) < 60 and got['h'] > 600,
                '%s copied: %r, in a view %r' % (what, got, view))
        await p.wait("/^Copied the chart, \\d+×\\d+ at 2×/.test(%s)" % NOTICE, 'said')
        n = await p.ev('window.__saved.length')
        await p.menu("document.querySelector('.hist-canvas')", 'Export the numbers to CSV…')
        await p.wait('window.__saved.length > %d' % n, 'the numbers')
        got = await p.ev("(async () => { const [name, blob] = window.__saved.at(-1); return [name, await blob.text()]; })()")
        lines = got[1].strip().split('\n')
        p.check(got[0].endswith('%s.csv' % what) and len(lines) == (37 if mode == 'dist' else N + 1) and 'Dose [I-129] (Sv/year)' in lines[0], '%s as a table: %s, %d lines, %s' % (what, got[0], len(lines), lines[0]))
    # The chart over time has its own menu, and its own picture.
    await p.set("document.querySelector('#chart-mode')", 'time')
    await p.wait("document.querySelector('#chart canvas')?.getClientRects().length", 'the chart over time')
    chart = await p.rect("document.querySelector('#chart')")
    during = await p.menu("document.querySelector('#chart canvas')", 'Copy as picture')
    got = await p.copied()
    p.check(during == 1 and got['blob'] == 'image/png' and got['colours'] > 5 and abs(got['w'] - 2 * chart['w']) < 60, 'the chart copied: %r, in %r' % (got, chart))


async def copying(p):
    """The diagram, a scene and a profile copied within the press; and a browser that lets no page do it."""
    await p.open(None, name='landscape.json')
    await p.tab('build')
    await p.wait("document.querySelector('.graph-svg .gnode')", 'the diagram')
    during = await p.menu("document.querySelector('.graph-svg')", 'Copy as picture')
    first = await p.copied()
    p.check(during == 1 and first['blob'] == 'image/png' and first['colours'] > 5 and first['w'] > 800, 'the diagram copied: %r' % first)
    await p.wait("/^Copied the whole /.test(%s)" % NOTICE, 'said of the diagram')
    await p.press("[...document.querySelectorAll('.canvasbar button, .canvas-bar button, .graph-bar button')].concat([...document.querySelectorAll('button')]).filter((b) => b.getClientRects().length).find((b) => /^Picture/.test(b.textContent.trim()))", 'Picture on the bar')
    during = await p.through('Copy as picture')
    again = await p.copied()
    p.check(during == 1 and again == first, 'from the bar over the diagram: %r, not %r' % (again, first))

    # A scene, from its Save. Without a map, and with one, whose picture has to be made first.
    await p.tab('app')
    save = SEEN % '#panel-app .scene-save'
    pages = "[...document.querySelectorAll('#panel-app .appd-pages:not(.appd-scenes) .appd-page')]"
    names = await p.ev(pages + '.map((b) => b.textContent.trim())')
    seen = 0
    for name in names:
        await p.press("%s.find((b) => b.textContent.trim() === %s)" % (pages, json.dumps(name)), 'the page ' + name)
        await asyncio.sleep(0.3)
        if not await p.ev(save + '.length'):
            continue
        await p.wait("(%s)[0].closest('[class*=scene]') && !document.querySelector('#panel-app .scene-view.is-waiting')" % save, 'the scene')
        await p.press('(%s)[0]' % save, 'Save')
        # Where there is a map it may still be made; then the picture waits for it.
        during = await p.through('Copy as picture')
        await p.wait('window.__copied.length > %d' % (2 + seen), 'the copy of the scene on ' + name)
        got = await p.copied()
        p.check(got['blob'] == 'image/png' and got['colours'] > 5 and got['w'] > 400, 'the scene on %s copied: %r' % (name, got))
        await p.wait("%s.some((e) => /Copied the picture\\./.test(e.textContent))" % (SEEN % '#panel-app .scene-readout'), 'said on the strip of ' + name)
        p.check(during == 1, 'the scene on %s copied after its press' % name)
        seen += 1
    p.check(seen >= 2, 'the scenes of %r: %d' % (names, seen))

    # A profile, along a chain of cells: before a run there is nothing to have a picture of.
    await p.open(None, name='farfield.json', run=False)
    await p.tab('app')
    await p.press('(%s)[0]' % save, 'Save')
    await p.wait(ITEM % '"Copy as picture"', 'its menu')
    open_ones = await p.ev("[...document.querySelectorAll('.menu-item:not([disabled])')].map((e) => e.textContent)")
    p.check(open_ones == [], 'offered before a run: %r' % open_ones)
    await p.ev("document.activeElement.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }))")
    await p.run()
    await p.tab('app')
    # Its controls are there to be used once the chain has been read.
    await p.wait("(%s)[0]?.closest('.profile-view')?.querySelector('.holdings-scale')?.disabled === false" % save, 'the chain read')
    n = await p.ev('window.__copied.length')
    await p.press('(%s)[0]' % save, 'Save')
    during = await p.through('Copy as picture')
    got = await p.copied()
    p.check(during == 1 and got['blob'] == 'image/png' and got['colours'] > 5 and await p.ev('window.__copied.length') == n + 1, 'the profile copied: %r' % got)

    # Where a page may not: said, and nothing broken.
    await p.tab('chart')
    await p.wait("document.querySelector('#chart canvas')?.getClientRects().length", 'the chart')
    await p.ev("Object.defineProperty(navigator, 'clipboard', { configurable: true, value: {} })")
    await p.menu("document.querySelector('#chart canvas')", 'Copy as picture')
    await p.wait("/could not be copied: this browser does not let a page copy one\\. Save it as PNG instead\\./.test(%s)" % NOTICE, 'why it is not copied')
    await p.ev("Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { write: () => Promise.reject(new Error('Write permission denied.')) } })")
    await p.menu("document.querySelector('#chart canvas')", 'Copy as picture')
    await p.wait("/could not be copied: Write permission denied\\./.test(%s)" % NOTICE, 'the browser’s own reason')
    p.check(True, '')


async def narrow(p):
    """Both at the width of a phone, in the dark: nothing outside, and nothing on top of anything."""
    await p.cmd('Emulation.setEmulatedMedia', {'features': [{'name': 'prefers-color-scheme', 'value': 'dark'}]})
    await p.open(lake(), 1500, 1000, 'dark')
    await p.sample('Dose', 'Lake')
    ground = "(() => { const c = document.querySelector('.hist-canvas'), s = getComputedStyle(c.closest('.hist-panel')); return s.backgroundColor; })()"
    for mode in ('dist', 'scatter'):
        await p.show(mode, arrange='one')
        await p.size(390, 844)
        await p.wait("(() => { const c = document.querySelector('.hist-canvas'); return c && c.width === c.clientWidth && c.clientWidth < 400; })()", 'drawn at the width of a phone')
        out = await p.ev("""(() => { const v = document.querySelector('.hist-view'), w = v.getBoundingClientRect(), out = [];
          for (const e of v.querySelectorAll('select, .hist-panel, .hist-canvas, .hist-choice, .hist-key-item, .scatter-line span')) {
            const r = e.getBoundingClientRect(); if (r.width && (r.left < w.left - 1 || r.right > w.right + 1)) out.push(e.className + ' ' + Math.round(r.right - w.right)); }
          if (v.scrollWidth > v.clientWidth + 1) out.push('the view is ' + v.scrollWidth + ' in ' + v.clientWidth);
          return out; })()""")
        p.check(not out, '%s: outside it %r' % (mode, out[:5]))
        words = (await p.ev(TEXTS))[0]
        p.check(sum(bool(re.match(r'^[\d.]+(e-?\d+)?$', w)) for w in words) >= 4, '%s: hardly a number on its axes: %r' % (mode, words))
        rgb = [int(v) for v in re.findall(r'\d+', await p.ev(ground))[:3]]
        p.check(sum(rgb) < 200, '%s: a light panel in the dark: %r' % (mode, rgb))
        await p.size(1500, 1000)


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
    steps = [distribution, scatter, keeping, copying, narrow]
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
