"""Kompartment: numbers typed and pasted with a decimal comma.

A comma is the decimal mark on a Swedish keyboard and in what a Swedish
spreadsheet copies. In the page itself:
  - the box of a parameter's value, of one index of it, of a half-life, of a decay
    constant and of a decay pair's share takes `0,5`, and the model has a half; where another reader
    would read a number a thousand times larger it is said how it was read; and
    text that is no number is refused, with the number before put back;
  - a list of values pasted into the distribution editor and a table's points
    are the numbers they were, and what is no number among them is said;
  - bands and a tornado can be set at percentages with decimals, and the window
    says what will be drawn;
  - an equation written with one is refused with the number with a point on a
    button, under the box and on the problem strip, and one undo takes it back;
  - and the page raised nothing.

Serve the repository and start headless Chrome (the recipe is in README.md), by
default on ports 8765 and 9222; SITE_HTTP_PORT and SITE_CDP_PORT choose others.
Exit status is 0 when every check passes.
"""
import asyncio, json, os, sys, time, traceback, urllib.request
import websockets

HTTP = int(os.environ.get('SITE_HTTP_PORT', '8765'))
CDP = int(os.environ.get('SITE_CDP_PORT', '9222'))
PAGE = 'http://127.0.0.1:%d/kompartment/index.html?theme=light&model=%%s.json' % HTTP

# Every error, and how many times the Run button has come back from a run.
PRELUDE = """window.__errors = []; window.__runs = 0;
addEventListener('error', e => window.__errors.push(String(e.message)));
addEventListener('unhandledrejection', e => window.__errors.push('rejected: ' + e.reason));
addEventListener('DOMContentLoaded', () => new MutationObserver((all) => { for (const m of all) if (!m.target.disabled) window.__runs++; })
  .observe(document.querySelector('#run'), { attributes: true, attributeFilter: ['disabled'] }));"""

IDLE = "document.querySelector('#run').disabled === false && !document.querySelector('#run-progress.is-on')"
# One of each thing a number is typed into.
MODEL = {
    'name': 'Typed numbers',
    'simulation': {'start_time': 0, 'end_time': 10, 'output_points': 11, 'spacing': 'linear', 'time_unit': 'year',
                   'solver': 'ndf', 'rtol': 1e-6, 'abstol': 1e-9},
    'nuclides': ['Tc-99', 'I-129'],
    'parameters': [{'name': 'k', 'value': 0.3, 'pdf': {'kind': 'pg', 'values': [0.1, 0.2]}},
                   {'name': 'Kd', 'value': 2, 'index_lists': ['Radionuclides']}],
    'lookups': [{'name': 'Rain', 'points': [[0, 1], [10, 2]]}],
    'expressions': [{'name': 'Half', 'equation': 'k / 2'}],
    'compartments': [{'name': 'Lake', 'initial': 1, 'unit': 'Bq', 'index_lists': ['Radionuclides']}],
    'transfers': [{'name': 'Out', 'from': 'Lake', 'to': None, 'rate': 'Half * Rain / Kd'}],
}
# What the page says in passing, and the open window.
FLASH = "document.querySelector('#flash').hidden ? '' : document.querySelector('#flash').textContent.trim()"
TOP = "[...document.querySelectorAll('dialog.modal[open]')].at(-1)"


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

    async def run(self):
        n = await self.ev('window.__runs')
        await self.press("document.querySelector('#run')", 'the Run button')
        await self.wait('window.__runs > %d && %s' % (n, IDLE), 'the run')

    async def tab(self, name):
        await self.press("document.querySelector('.tab[data-tab=\"%s\"]')" % name, 'the %s tab' % name)

    async def open(self, example):
        await self.cmd('Emulation.setDeviceMetricsOverride', {'width': 1500, 'height': 1100, 'deviceScaleFactor': 1, 'mobile': False})
        await self.cmd('Page.navigate', {'url': PAGE % example})
        await self.wait("document.title.includes(' — Kompartment') && %s" % IDLE, 'the page')

    async def model(self, model):
        """A model taken by the JSON tab, which has it run once."""
        await self.tab('model')
        await self.wait("document.querySelector('#json').value.length > 100", 'the model as text')
        await self.set("document.querySelector('#json')", json.dumps(model))
        await self.press("document.querySelector('#apply:not(:disabled)')", 'Apply')
        await self.wait("document.querySelector('#apply').disabled", 'the model taken')


async def held(p):
    """The model as the page has it, read off the JSON tab."""
    await p.tab('model')
    await p.wait("document.querySelector('#json').value.length > 100", 'the model as text')
    m = json.loads(await p.ev("document.querySelector('#json').value"))
    await p.tab('build')
    return m


def block(m, kind, name):
    return next(b for b in m[kind] if b['name'] == name)


async def shut(p):
    """Every open window closed, by its own button."""
    await p.ev("[...document.querySelectorAll('dialog.modal[open]')].reverse().forEach((d) => d.querySelector('.modal-close').click())")
    await p.wait("!document.querySelector('dialog.modal')", 'the windows gone')


async def settings(p, name):
    """A block's settings, by a double click on it in the tree."""
    await shut(p)
    row = "[...document.querySelectorAll('#blocklist .trow')].find((e) => e.querySelector('.tname')?.textContent === %s)" % json.dumps(name)
    await p.wait(row, 'the block %s in the tree' % name)
    await p.ev("(%s).dispatchEvent(new MouseEvent('dblclick', { bubbles: true, detail: 2 }))" % row)
    await p.wait("%s?.querySelector('input')?.value === %s" % (TOP, json.dumps(name)), 'the settings of %s' % name)


def box(value):
    return "[...%s.querySelectorAll('input.mono, textarea.mono')].find((i) => i.value === %s)" % (TOP, json.dumps(value))


async def boxes(p):
    """One number to a box."""
    await p.open('exponential-decay')
    await p.model(MODEL)
    await p.tab('build')
    await settings(p, 'k')
    await p.set(box('0.3'), '0,45')
    await p.wait(box('0.45'), 'the box with what it was read as')
    p.check(block(await held(p), 'parameters', 'k')['value'] == 0.45, 'the value: %r' % block(await held(p), 'parameters', 'k')['value'])
    await settings(p, 'k')
    await p.set(box('0.45'), 'soon')
    await p.comes(FLASH, "'soon' is not a number", 'what is said of a word')
    await p.wait(box('0.45'), 'the number before, put back')
    await p.set(box('0.45'), '1,500')
    await p.wait("(%s).includes('1,500 is read as 1.5')" % FLASH, 'how 1,500 was read')
    p.check(block(await held(p), 'parameters', 'k')['value'] == 1.5, 'the value after 1,500: %r' % block(await held(p), 'parameters', 'k')['value'])

    # One of a parameter's indices.
    await settings(p, 'Kd')
    cell = "[...%s.querySelectorAll('input.mono')].filter((i) => i.value === '2').at(-1)" % TOP
    await p.wait(cell, 'a cell of Kd')
    await p.set(cell, '2,75')
    await p.wait(box('2.75'), 'the cell with what it was read as')
    kd = block(await held(p), 'parameters', 'Kd')
    p.check(2.75 in [e.get('value') for e in kd.get('entries', [])], 'the entries of Kd: %r' % kd)

    # A half-life, and a decay constant, on the Index lists tab.
    await shut(p)
    await p.tab('indexlists')
    await p.press("[...document.querySelectorAll('#panel-indexlists .ix-nav-item')].find((b) => /^Radionuclides/.test(b.textContent.trim()))", 'the list of nuclides')
    cells = "[...document.querySelectorAll('#panel-indexlists table input.mono')]"
    await p.wait(cells + '.length >= 4', 'the half-lives')
    await p.set(cells + '.at(0)', '1,5e7')
    await p.wait(cells + ".at(0).value === '1.5e7' || Number(%s.at(0).value) === 1.5e7" % cells, 'the half-life as it was read')
    await p.set(cells + '.at(3)', '6,931471805599453e-4')
    await p.wait("Math.abs(Number(%s.at(2).value) / 1000 - 1) < 1e-6" % cells, 'the half-life of a constant')
    lives = (await held(p)).get('half_lives', {})
    p.check(sorted(round(v, 3) for v in lives.values()) == [1000.0, 15000000.0], 'the half-lives: %r' % lives)

    # A decay pair's branching ratio, added and edited, and back to the pairs worked out.
    await p.tab('indexlists')
    pair = "[...document.querySelectorAll('#panel-indexlists .ix-pair-add input')][0]"
    await p.set(pair, '0,25')
    await p.press("[...document.querySelectorAll('#panel-indexlists .ix-pair-add button')][0]", 'Add chain')
    ratio = "[...document.querySelectorAll('#panel-indexlists .ix-chain-edit tbody input')]"
    await p.wait(ratio + ".some((i) => i.value === '0.25')", 'the pair with its ratio')
    await p.set(ratio + '.at(-1)', '0,75')
    await p.wait(ratio + ".some((i) => i.value === '0.75')", 'the ratio as it was read')
    chains = (await held(p)).get('chains', [])
    p.check([c[2] for c in chains] == [0.75], 'the pairs: %r' % chains)
    await p.tab('indexlists')
    await p.press("document.querySelector('#panel-indexlists .ix-follow')", 'Work them out again')
    await p.wait("!document.querySelector('#panel-indexlists .ix-follow')", 'the pairs worked out again')
    p.check('chains' not in await held(p), 'the pairs are still the model\u2019s own')


async def lists(p):
    """Many numbers to a box: what is pasted out of a spreadsheet."""
    await p.open('exponential-decay')
    await p.model(MODEL)
    await p.tab('build')
    await settings(p, 'k')
    await p.press("%s.querySelector('.insp-pdf')" % TOP, 'the distribution of k')
    area = "%s.querySelector('textarea.pdf-values')" % TOP
    await p.wait(area, 'the list of values')
    await p.set(area, '0,5\n1,5\nn/a\n2,25')
    await p.wait("%s.textContent.includes(\"'n/a' is not a number, and is left out\")" % TOP, 'what is said of a word among them')
    await p.set(area, '0,5\n1,5\n2,25')
    p.check(await p.ev("!/is not a number/.test(%s.textContent)" % TOP), 'it is still said')
    await p.press("[...%s.querySelectorAll('button')].find((b) => b.textContent === 'Done')" % TOP, 'Done')
    await p.wait("!document.querySelector('textarea.pdf-values')", 'the editor shut')
    pdf = block(await held(p), 'parameters', 'k')['pdf']
    p.check(pdf.get('values') == [0.5, 1.5, 2.25] if isinstance(pdf, dict) else '0.5' in pdf and '2.25' in pdf and '0.5;1.5' in pdf.replace(' ', '').replace(',', ';'), 'the list: %r' % pdf)

    await settings(p, 'Rain')
    await p.press("%s.querySelector('details:not([open]) > summary') ?? document.body" % TOP, 'the points')
    points = "[...%s.querySelectorAll('textarea')].find((a) => /^0\\D+1\\s/.test(a.value))" % TOP
    await p.wait(points, 'the box of points')
    await p.set(points, '0\t0,5\n2,5\t1,25\n10\t2')
    got = block(await held(p), 'lookups', 'Rain')['points']
    p.check(got == [[0, 0.5], [2.5, 1.25], [10, 2]], 'the points: %r' % got)

    # The bands: what is typed, what will be drawn, and what the model keeps.
    await shut(p)
    await p.ev("document.querySelectorAll('#sb-top details').forEach((d) => { if (/imulation/.test(d.textContent.slice(0, 40))) d.open = true; })")
    await p.press("[...document.querySelectorAll('.sb-more')].find((b) => /^Analyse/.test(b.textContent))", 'the Analyse menu')
    await p.press("[...document.querySelectorAll('.menu-item')].find((b) => /^Bands/.test(b.textContent.trim()))", 'Bands…')
    pairs = "%s.querySelector('input.mono')" % TOP
    await p.wait(pairs, 'the box of pairs')
    await p.set(pairs, '2,5–97,5; 10–80')
    said = "%s.querySelector('[role=status]').textContent" % TOP
    await p.wait("(%s).startsWith('Drawn: 2.5–97.5 and the median. 10–80 is no band')" % said, 'what will be drawn')
    await p.set(pairs, '2,5–97,5')
    await p.press("[...%s.querySelectorAll('button')].find((b) => b.textContent === 'Apply')" % TOP, 'Apply')
    kept = (await held(p))['simulation'].get('percentiles')
    p.check(kept == [0.025, 0.5, 0.975], 'the percentiles kept: %r' % kept)


async def equations(p):
    """An equation, where a comma parts arguments."""
    await p.open('exponential-decay')
    await p.model(MODEL)
    await p.tab('build')
    await settings(p, 'Half')
    await p.set(box('k / 2'), 'k * 0,5 + 1,25')
    fix = "%s.querySelector('.insp-fix-btn')" % TOP
    await p.wait(fix, 'the button under the box')
    p.check(await p.ev(fix + '.textContent') == 'Change to 0.5 and 1.25', 'the button: %r' % await p.ev(fix + '.textContent'))
    # On the strip as well: put in there, and taken back.
    await shut(p)
    strip = "document.querySelector('#error .problem-fix-btn')"
    await p.wait(strip, 'the button on the problem strip')
    p.check(await p.ev(strip + '.textContent') == 'Change to 0.5 and 1.25', 'the button on the strip: %r' % await p.ev(strip + '.textContent'))
    await p.ev(strip + '.click()')
    await p.wait('!%s' % strip, 'the problem gone')
    p.check(block(await held(p), 'expressions', 'Half')['equation'] == 'k * 0.5 + 1.25', 'the equation: %r' % block(await held(p), 'expressions', 'Half'))
    await p.press("document.querySelector('#undo')", 'Undo')
    await p.wait(strip, 'the problem back')
    await settings(p, 'Half')
    await p.press(fix, 'the button under the box')
    await p.wait(box('k * 0.5 + 1.25'), 'the box with the equation put right')
    await shut(p)
    await p.run()
    p.check(await p.ev("document.querySelector('#error').hidden || !document.querySelector('#error').textContent.trim()"), 'a problem is left')


async def part(url, step):
    """One of them, in a tab of its own."""
    async with websockets.connect(url, max_size=2 ** 28, ping_interval=None) as ws:
        p = Page(ws, step.__name__)
        # A window each, not a tab: a tab behind another is not drawn, and there a
        # closed dialog is not cleared away.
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
    version = json.load(urllib.request.urlopen('http://127.0.0.1:%d/json/version' % CDP))
    only = [s for s in (boxes, lists, equations) if s.__name__ in os.environ.get("ONLY", "boxes lists equations").split()]
    done = await asyncio.gather(*(part(version['webSocketDebuggerUrl'], step) for step in only))
    passed, failures = sum(p.passed for p in done), [f for p in done for f in p.failures]
    print('%d/%d checks passed' % (passed, passed + len(failures)))
    for f in failures:
        print('  FAIL', f)
    sys.exit(1 if failures else 0)


asyncio.run(main())
