"""Kompartment: a run again after a change, and the numbers and lines it gives.

A run is not solved again where the states it has are still right, and a chart
keeps its lines from one run to the next. This holds both to what a change
does, in the page itself:
  - another scenario chosen in the Simulation section gives, after a run, the
    numbers of the same model solved afresh in that scenario, and not those of
    the scenario before;
  - a source that opens between two times the solver has not been told of is
    said under *Switch times*, with the times; the link there writes them in,
    and the next run has the whole of what the source brought;
  - a line on the chart stays there over a rename of its block and of its
    index, before and after the next run, and over undoing the two;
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
# The table as it stands: the heads, and every row as numbers.
TABLE = """(() => ({ heads: [...document.querySelectorAll('#table-body th')].map((h) => h.textContent.trim()),
  rows: [...document.querySelectorAll('#table-body tbody tr')].map((r) => [...r.children].map((c) => Number(c.textContent))) }))()"""
LINES = "[...document.querySelectorAll('#legend .legend-line')].map((e) => e.textContent.trim())"
CHIPS = "[...document.querySelectorAll('.pick-chip')].filter((e) => e.getClientRects().length).map((e) => e.textContent.replace(/[\\d×]+$/, '').trim())"

# A source of 100 Bq a year that is open for five years out of a thousand, in a
# box nothing leaves before the year 700.
SOURCE = {
    'name': 'A short source',
    'simulation': {'start_time': 0, 'end_time': 1000, 'output_points': 101, 'spacing': 'linear', 'time_unit': 'year',
                   'solver': 'ndf', 'rtol': 1e-6, 'abstol': 1e-9},
    'parameters': [{'name': 't_on', 'value': 400}, {'name': 't_off', 'value': 405}],
    'compartments': [{'name': 'Lake', 'initial': 0, 'unit': 'Bq'}],
    'inflows': [{'name': 'Leak', 'to': 'Lake', 'rate': 'if(time > t_on && time <= t_off, 100, 0)'}],
    'transfers': [{'name': 'Out', 'from': 'Lake', 'to': None, 'rate': 'if(time > 700, 0.001, 0)'}],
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

    async def simulation(self):
        """The Simulation section open, and the fold in it that has the solver's times."""
        await self.ev("""document.querySelectorAll('#sb-top details').forEach((d) => { if (/imulation/.test(d.textContent.slice(0, 40))) d.open = true; });
          document.querySelectorAll('.sim-opts').forEach((d) => { d.open = true; });""")

    async def table(self, *series):
        """Those columns of the table, once it has them."""
        await self.tab('table')
        await self.wait('((t) => %s.every((s) => t.heads.some((h) => h.startsWith(s))) && t.rows.length > 2)(%s)' % (json.dumps(series), TABLE), 'the columns %r' % (series,))
        t = await self.ev(TABLE)
        at = [next(i for i, h in enumerate(t['heads']) if h.startswith(s)) for s in series]
        return [[r[0]] + [r[i] for i in at] for r in t['rows']]


async def scenario(p):
    """Chosen in the menu and run, against the same scenario solved from nothing."""
    await p.open('scenarios')
    m = json.loads(await p.ev("fetch('examples/scenarios.json').then((r) => r.text())"))
    # A recorder is a state of its own, and a model with one is always solved again.
    del m['min_maxes']
    await p.model(m)
    await p.simulation()
    await p.run()
    present = (await p.table('Soil', 'Lake'))[-1]
    await p.set("document.querySelector('[data-sim=scenario]')", 'Drier')
    await p.run()
    drier = (await p.table('Soil', 'Lake'))[-1]
    p.check(drier != present, 'the numbers of the scenario before: %r' % drier)
    m['scenario'] = 'Drier'
    await p.model(m)
    await p.run()
    afresh = (await p.table('Soil', 'Lake'))[-1]
    p.check(drier == afresh, 'after the menu %r, and solved afresh %r' % (drier, afresh))
    # Leached at 0.005 a year for 300 years: what is left of 1e12 Bq.
    p.check(abs(afresh[1] / (1e12 * 2.718281828459045 ** -1.5) - 1) < 1e-3, 'what is left in the soil: %r' % afresh)


async def corners(p):
    """The times a source opens and shuts at, found and written in."""
    await p.open('exponential-decay')
    await p.model(SOURCE)
    await p.simulation()
    await p.run()
    line = "document.querySelector('.sim-corners')?.textContent ?? null"
    await p.wait(line, 'the line under Switch times')
    said = await p.ev(line)
    p.check(all(t in said for t in ('t_on', 't_off', '700')), 'what it says: %r' % said)
    await p.press("document.querySelector('.sim-corners .link-btn')", 'the link')
    await p.comes(line, None, 'it is still said')
    box = await p.ev("document.querySelector('[data-sim=switch_times]').value")
    p.check(all(t in box for t in ('t_on', 't_off', '700')), 'the box: %r' % box)
    await p.run()
    rows = await p.table('Lake')
    held = [r for r in rows if 405 < r[0] < 700]
    p.check(len(held) > 20 and all(abs(r[1] - 500) < 0.01 for r in held), 'what the source brought: %r' % held[:3])
    last = rows[-1]
    p.check(abs(last[1] - 500 * 2.718281828459045 ** -0.3) < 0.05, 'what is left at the end: %r' % last)
    await p.press("document.querySelector('#undo')", 'Undo')
    await p.simulation()
    await p.wait(line, 'the line under Switch times again')


async def renamed(p):
    """A block's lines on the chart, through another name for it and for its index."""
    await p.open('biosphere')
    await p.tab('chart')
    await p.run()
    await p.comes(LINES + '.sort()', ['Cl-36', 'I-129', 'Se-79', 'Tc-99', 'Total'], 'the lines at first')
    p.check(await p.ev(CHIPS) == ['Well'], 'what is picked at first: %r' % await p.ev(CHIPS))

    # The block, by its own settings.
    await p.tab('build')
    row = "[...document.querySelectorAll('#blocklist .trow')].find((e) => e.querySelector('.tname')?.textContent === 'Well')"
    await p.wait(row, 'the block in the tree')
    await p.ev("(%s).dispatchEvent(new MouseEvent('dblclick', { bubbles: true, detail: 2 }))" % row)
    box = "[...document.querySelectorAll('input')].find((i) => i.value === 'Well' && i.getClientRects().length)"
    await p.wait(box, 'the box with its name')
    await p.set(box, 'Borehole')
    # The index, by its chip on the Index lists tab.
    await p.tab('indexlists')
    was = "document.querySelector('.ix-chips > .chip-wrap[data-index=\"Tc-99\"] .chip-toggle')"
    await p.wait(was, 'the index on its tab')
    await p.ev("(%s).dispatchEvent(new MouseEvent('dblclick', { bubbles: true, detail: 2 }))" % was)
    chip = "document.querySelector('.ix-chips .chip-rename')"
    await p.wait(chip, 'the box with the index’s name')
    # Another nuclide the page has a half-life for: of one it has none for it would not run.
    await p.set(chip, 'Tc-98')
    await p.ev("(%s).dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))" % chip)
    await p.wait("document.querySelector('.ix-chips > .chip-wrap[data-index=\"Tc-98\"]')", 'the index by its new name')
    await p.tab('chart')
    # What is on the screen is the run before, with the names it had.
    await p.comes(LINES + '.sort()', ['Cl-36', 'I-129', 'Se-79', 'Tc-99', 'Total'], 'the lines before the next run')
    await p.run()
    await p.comes(LINES + '.sort()', ['Cl-36', 'I-129', 'Se-79', 'Tc-98', 'Total'], 'the lines after a run')
    p.check(await p.ev(CHIPS) == ['Borehole'], 'picked after a run: %r' % await p.ev(CHIPS))
    await p.press("document.querySelector('#undo')", 'Undo')
    await p.press("document.querySelector('#undo')", 'Undo')
    await p.run()
    await p.comes(LINES + '.sort()', ['Cl-36', 'I-129', 'Se-79', 'Tc-99', 'Total'], 'the lines after both were undone')
    p.check(await p.ev(CHIPS) == ['Well'], 'picked after both were undone: %r' % await p.ev(CHIPS))


async def part(url, step):
    """One of them, in a tab of its own."""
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
    version = json.load(urllib.request.urlopen('http://127.0.0.1:%d/json/version' % CDP))
    done = await asyncio.gather(*(part(version['webSocketDebuggerUrl'], step) for step in (scenario, corners, renamed)))
    passed, failures = sum(p.passed for p in done), [f for p in done for f in p.failures]
    print('%d/%d checks passed' % (passed, passed + len(failures)))
    for f in failures:
        print('  FAIL', f)
    sys.exit(1 if failures else 0)


asyncio.run(main())
