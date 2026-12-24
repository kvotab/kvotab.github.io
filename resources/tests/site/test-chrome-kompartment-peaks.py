"""Kompartment: peaks and totals, the numbers a model reads off its finished curves.

The list of them is a window (kompartment/src/ui/peaksdialog.js) opened from
the chart, the table, the Simulation section and the strip of problems. What
the browser is needed for:
  - of the lines on the chart, a press adds one each, named and with what it
    comes to at once, read off the run on screen; the run that follows says the
    same numbers, and does not solve the model again for them;
  - a time typed with a decimal comma is taken, one that is no time is refused
    in words that can be read over the window, and changes nothing;
  - they stand in a section of their own in the tree, and one that is ticked is
    drawn over the curve it was read off, in that curve's colour;
  - renaming the block takes the name with it, on the chart as in the tree, and
    undoing gives it back;
  - one of a series no run has is told of on the strip, whose link opens the
    window at a row that says why, and choosing a series there puts it right;
  - a search by name finds one in the tree, where nothing else answers;
  - at the width of a phone the window's rows stand inside it;
  - and the page raised nothing.

Serve the repository and start headless Chrome (the recipe is in README.md), by
default on ports 8765 and 9222; SITE_HTTP_PORT and SITE_CDP_PORT choose others.
Exit status is 0 when every check passes.
"""
import asyncio, json, os, sys, time, traceback, urllib.request
import websockets

HTTP = int(os.environ.get('SITE_HTTP_PORT', '8765'))
CDP = int(os.environ.get('SITE_CDP_PORT', '9222'))
PAGE = 'http://127.0.0.1:%d/kompartment/index.html?theme=light&model=biosphere.json' % HTTP

# Every error, and how many times the Run button has come back from a run.
PRELUDE = """window.__errors = []; window.__runs = 0;
addEventListener('error', e => window.__errors.push(String(e.message)));
addEventListener('unhandledrejection', e => window.__errors.push('rejected: ' + e.reason));
addEventListener('DOMContentLoaded', () => new MutationObserver((all) => { for (const m of all) if (!m.target.disabled) window.__runs++; })
  .observe(document.querySelector('#run'), { attributes: true, attributeFilter: ['disabled'] }));"""

IDLE = "document.querySelector('#run').disabled === false && !document.querySelector('#run-progress.is-on')"
WINDOW = "document.querySelector('dialog.peaks[open]')"
ROWS = """[...document.querySelectorAll('dialog.peaks .peak-row')].map((r) => ({ name: r.querySelector('.peak-name').value,
  kind: r.querySelector('.peak-kind').value, of: r.querySelector('.peak-of-name').textContent, num: r.querySelector('.peak-num')?.value ?? null,
  value: r.querySelector('.peak-value').textContent, why: r.querySelector('.peak-why')?.textContent ?? null }))"""
FOOT = "[...document.querySelectorAll('dialog.peaks .pdf-foot button')].map((b) => b.textContent)"
# The tree beside the chart: the names in the section of peaks, and every row.
TREE = "[...document.querySelectorAll('#blocklist .trow')].map((e) => (e.querySelector('.tname') ?? e).textContent.trim())"
LEGEND = """[...document.querySelectorAll('#legend .legend-line')].map((e) => [e.textContent.trim(),
  getComputedStyle(e.querySelector('.series-swatch')).getPropertyValue('--swatch').trim()])"""
TOOL = "[...document.querySelectorAll('.pick-tools button')].filter((b) => b.getClientRects().length).find((b) => /Peaks and totals/.test(b.textContent))"
BUTTON = "[...document.querySelectorAll('%s')].find((b) => b.textContent.trim() === %s)"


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

    async def run(self, press="document.querySelector('#run')"):
        n = await self.ev('window.__runs')
        await self.press(press, 'the Run button')
        await self.wait('window.__runs > %d && %s' % (n, IDLE), 'the run')

    async def tab(self, name):
        await self.press("document.querySelector('.tab[data-tab=\"%s\"]')" % name, 'the %s tab' % name)

    async def open(self, width=1500, height=1000):
        await self.cmd('Emulation.setDeviceMetricsOverride', {'width': width, 'height': height, 'deviceScaleFactor': 1, 'mobile': False})
        await self.cmd('Page.navigate', {'url': PAGE})
        await self.wait("document.title.includes(' — Kompartment') && %s" % IDLE, 'the page')

    async def model(self, change):
        """The page's example with something changed, by the JSON tab."""
        await self.tab('model')
        await self.wait("document.querySelector('#json').value.length > 1000", 'the model as text')
        m = json.loads(await self.ev("document.querySelector('#json').value"))
        change(m)
        await self.set("document.querySelector('#json')", json.dumps(m))
        await self.press("document.querySelector('#apply:not(:disabled)')", 'Apply')
        await self.wait("document.querySelector('#apply').disabled", 'the model taken')

    async def windows(self):
        """The window from the tab's own button."""
        await self.press(TOOL, 'the button')
        await self.wait(WINDOW + "?.querySelector('.peak-add')", 'the window')

    async def close(self):
        await self.press("document.querySelector('dialog.peaks[open] .modal-close')", 'the way out')
        await self.wait("!%s" % WINDOW, 'the window gone')

    async def add(self, kind, how=None):
        await self.set("document.querySelector('.peak-add .peak-kind')", kind)
        await self.wait("document.querySelector('.peak-add .peak-kind').value === %s" % json.dumps(kind), 'the kind')
        if how is not None:
            await self.wait("document.querySelector('.peak-add .peak-num')", 'the box for a number')
            await self.set("document.querySelector('.peak-add .peak-num')", how)
        n = await self.ev(ROWS + '.length')
        await self.ev("document.querySelector('.peak-add .primary').click()")
        await self.wait('%s.length > %d' % (ROWS, n), 'one more')


async def asked_for(p):
    """Asked for from the chart, run, drawn, renamed and undone."""
    await p.open()
    await p.tab('chart')
    await p.run()
    await p.windows()
    p.check(await p.ev(ROWS) == [], 'the list is not empty at first')
    p.check('the 4 lines on the chart' in await p.ev("document.querySelector('.peak-add').textContent"), 'the lines on the chart are not offered')
    await p.add('max')
    rows = await p.ev(ROWS)
    names = ['Peak of Well ' + n for n in ('I-129', 'Cl-36', 'Tc-99', 'Se-79')]
    p.check([r['name'] for r in rows] == names, 'one of each line: %r' % rows)
    await p.wait(ROWS + ".every((r) => / Bq$/.test(r.value))", 'what they come to')
    before = await p.ev(ROWS)
    # A decimal comma, and a time that is none.
    await p.add('at_time', '1234,5')
    await p.wait(ROWS + ".every((r) => / Bq$/.test(r.value))", 'what they come to')
    at = (await p.ev(ROWS))[4]
    p.check(at['name'] == 'Well I-129 at 1234.5' and at['num'] == '1234.5', 'a decimal comma: %r' % at)
    await p.set("document.querySelector('.peak-row .peak-num')", 'soon')
    await p.wait("!document.querySelector('#flash').hidden", 'a word of why')
    p.check("'soon' is not a time" in await p.ev("document.querySelector('#flash').textContent"), 'why it was refused')
    p.check(await p.ev("""(() => { const b = document.querySelector('#flash').getBoundingClientRect();
      return document.elementFromPoint(b.x + b.width / 2, b.y + b.height / 2)?.closest('#flash') !== null; })()"""), 'the refusal is behind the window')
    await p.comes(ROWS + '[4]', at, 'after a time that is none')
    # The run says what the window said, and is not solved again for it.
    p.check('Run' in await p.ev(FOOT), 'no way to run from the window')
    rows = await p.ev(ROWS)
    await p.run(BUTTON % ('dialog.peaks .pdf-foot button', '"Run"'))
    await p.comes(FOOT, ['Close'], 'a run is still asked for')
    await p.wait(ROWS + ".every((r) => / Bq$/.test(r.value))", 'what they come to')
    p.check(await p.ev(ROWS) == rows and rows[:4] == before, 'the run says other numbers: %r, not %r' % (await p.ev(ROWS), rows))
    p.check('not repeated' in await p.ev("document.querySelector('#status').textContent"), 'the model was solved again for a peak')
    await p.close()
    # In the tree, and over its curve.
    tree = await p.ev(TREE)
    p.check(tree[:5] == ['Peaks and totals'] + names, 'the tree: %r' % tree[:6])
    await p.press("[...document.querySelectorAll('#blocklist .trow')].find((e) => e.querySelector('.tname')?.textContent === 'Peak of Well I-129')", 'its row')
    await p.wait("%s.some(([t]) => t === 'Peak of Well I-129')" % LEGEND, 'the peak on the chart')
    legend = dict(await p.ev(LEGEND))
    p.check(legend['Peak of Well I-129'] == legend['I-129'] and legend['I-129'] != legend['Tc-99'], 'not in its curve’s colour: %r' % legend)
    p.check(await p.ev("document.querySelector('#panel-chart .chart-stack').dataset.panels") == '1', 'not over its curve')
    # The table reads the same number, on every row of the column.
    await p.tab('table')
    await p.wait("[...document.querySelectorAll('#table-body th')].some((h) => /^Peak of Well I-129/.test(h.textContent))", 'its column')
    column = await p.ev("""(() => { const at = [...document.querySelectorAll('#table-body th')].findIndex((h) => /^Peak of Well I-129/.test(h.textContent));
      return [...new Set([...document.querySelectorAll('#table-body tbody tr')].map((r) => r.children[at]?.textContent).filter(Boolean))]; })()""")
    p.check(len(column) == 1 and abs(float(column[0]) - float(before[0]['value'].split()[0])) < 1e-3 * float(column[0]), 'the column: %r' % column[:4])
    # Another name for the block.
    await p.tab('build')
    row = "[...document.querySelectorAll('#blocklist .trow')].find((e) => e.querySelector('.tname')?.textContent === 'Well')"
    await p.wait(row, 'the block in the tree')
    await p.ev("(%s).dispatchEvent(new MouseEvent('dblclick', { bubbles: true, detail: 2 }))" % row)
    box = "[...document.querySelectorAll('input')].find((i) => i.value === 'Well' && i.getClientRects().length)"
    await p.wait(box, 'the box with its name')
    await p.set(box, 'Borehole')
    await p.tab('chart')
    now = ['Peak of Borehole ' + n for n in ('I-129', 'Cl-36', 'Tc-99', 'Se-79')]
    await p.comes(TREE + '.slice(0, 5)', ['Peaks and totals'] + now, 'the names after the block’s')
    await p.run()
    await p.wait("%s.some(([t]) => /^Peak of/.test(t))" % LEGEND, 'the peak on the chart')
    p.check('Peak of Borehole I-129' in dict(await p.ev(LEGEND)), 'on the chart: %r' % await p.ev(LEGEND))
    await p.press("document.querySelector('#undo')", 'Undo')
    await p.comes(TREE + '.slice(0, 5)', ['Peaks and totals'] + names, 'the names after an undo')


async def put_right(p):
    """One of a series no run has: told of, opened, put right; chosen, removed, searched for."""
    await p.open()
    await p.model(lambda m: m.update(derived=[
        {'name': 'Peak dose', 'kind': 'max', 'of': 'Dose [I-129]'}, {'name': 'Lost', 'kind': 'max', 'of': 'Dose [I129]'},
        {'name': 'Gone', 'kind': 'time_of_max', 'of': 'Doze [I-129]'}]))
    await p.tab('build')
    link = "[...document.querySelectorAll('button, a')].find((e) => e.textContent.trim() === %s && e.getClientRects().length)"
    await p.wait(link % '"Lost"', 'the strip')
    p.check(await p.ev('!(%s)' % (link % '"Peak dose"')), 'one that is right is on the strip')
    await p.press(link % '"Lost"', 'the link')
    await p.wait(WINDOW + "?.querySelector('.peak-add')", 'the window')
    rows = await p.ev(ROWS)
    p.check(rows[0]['why'] is None and "as in 'Dose [I-129]'" in (rows[1]['why'] or '') and "no block called 'Doze'" in (rows[2]['why'] or ''),
            'what the rows say: %r' % rows)
    # Another series, by its name: pressing it is choosing it, and a name that was typed stays.
    await p.ev("document.querySelectorAll('.peak-row .peak-of')[1].click()")
    top = "[...document.querySelectorAll('dialog[open]')].pop()"
    await p.wait(top + ".querySelector('input[type=radio]')", 'the series to choose from')
    await p.set(top + ".querySelector('input[type=search], input[type=text]')", 'Dose [Tc')
    await p.wait(top + ".querySelectorAll('input[type=radio]').length === 1", 'one that answers')
    await p.ev(top + ".querySelector('input[type=radio]').click()")
    await p.wait("document.querySelectorAll('dialog[open]').length === 1", 'the list gone')
    rows = await p.ev(ROWS)
    p.check(rows[1]['name'] == 'Lost' and rows[1]['of'] == 'Dose [Tc-99]' and rows[1]['why'] is None, 'put right: %r' % rows[1])
    # A name that is a block's, and one that is not.
    await p.set("document.querySelectorAll('.peak-name')[1]", 'Dose')
    await p.comes(ROWS + '[1].name', 'Lost', 'a block’s name was taken')
    await p.set("document.querySelectorAll('.peak-name')[1]", 'Found')
    await p.comes(ROWS + '[1].name', 'Found', 'a name of its own')
    await p.ev("document.querySelectorAll('.peak-row')[2].querySelector('button[aria-label^=Remove]').click()")
    await p.comes(ROWS + '.map((r) => r.name)', ['Peak dose', 'Found'], 'after one was removed')
    # Several at once, where the chart has no lines to start from.
    p.check(await p.ev("document.querySelector('.peak-add .primary').disabled"), 'Add can be pressed with nothing chosen')
    await p.ev("document.querySelector('.peak-add .peak-of').click()")
    await p.wait(top + ".querySelector('input[type=checkbox]')", 'the series to choose from')
    await p.set(top + ".querySelector('input[type=search], input[type=text]')", 'WellConc')
    await p.wait(top + ".querySelectorAll('input[type=checkbox]').length === 4", 'the four that answer')
    await p.ev(top + ".querySelectorAll('input[type=checkbox]').forEach((b, i) => { if (i < 2) b.click(); })")
    await p.press(BUTTON % ('dialog[open] .pdf-foot button', '"Take 2"'), 'Take 2')
    await p.wait("document.querySelector('.peak-add .primary')?.textContent === 'Add 2'", 'two to add')
    await p.add('integral')
    p.check([r['name'] for r in await p.ev(ROWS)][2:] == ['Total of WellConc I-129', 'Total of WellConc Cl-36'], 'two totals: %r' % await p.ev(ROWS))
    await p.run(BUTTON % ('dialog.peaks .pdf-foot button', '"Run"'))
    await p.wait(ROWS + ".every((r) => r.value && r.value !== '…')", 'what they come to')
    p.check(all(r['value'].endswith(' year at the end') for r in (await p.ev(ROWS))[2:]), 'a total: %r' % (await p.ev(ROWS))[2:])
    await p.close()
    p.check(await p.ev('!(%s)' % (link % '"Found"')), 'one that was put right is still on the strip')
    # Found by its name, in the tree beside the table, where the window opens too.
    await p.tab('table')
    search = "document.querySelector('input[placeholder^=\"Find a block\"]')"
    await p.wait(search, 'the box to search in')
    await p.set(search, 'Total of WellC')
    await p.comes(TREE, ['Peaks and totals', 'Total of WellConc I-129', 'Total of WellConc Cl-36'], 'a search')
    await p.windows()
    p.check(len(await p.ev(ROWS)) == 4, 'the window from the table')


async def narrow(p):
    """The window at the width of a phone."""
    await p.open(390, 844)
    await p.model(lambda m: m.update(derived=[
        {'name': 'Mean of the dose from technetium, a hundred years at a time', 'kind': 'period_mean', 'of': 'Dose [Tc-99]', 'period': 100},
        {'name': 'Peak', 'kind': 'max', 'of': 'Dose [I-129]'}, {'name': 'Lost', 'kind': 'max', 'of': 'Dose [I129]'}]))
    await p.tab('chart')
    await p.run()
    await p.windows()
    await p.wait(ROWS + ".slice(0, 2).every((r) => r.value && r.value !== '…')", 'what they come to')
    out = await p.ev("""(() => { const d = document.querySelector('dialog.peaks'), w = d.getBoundingClientRect(), out = [];
      if (w.left < 0 || w.right > innerWidth || w.bottom > innerHeight || w.top < 0) out.push(['the window', w.left, w.right, w.top, w.bottom]);
      for (const e of d.querySelectorAll('.peak-row, .peak-row > *, .peak-what > *, .peak-add > *, .pdf-foot > *')) {
        const b = e.getBoundingClientRect(); if (b.width && (b.left < w.left - 0.5 || b.right > w.right + 0.5)) out.push([e.className || e.tagName, b.left, b.right]); }
      return out; })()""")
    p.check(not out, 'stands out of the window: %r' % out[:4])
    over = await p.ev("""(() => { const out = []; for (const r of document.querySelectorAll('.peak-row')) {
      const k = [...r.children].map((e) => [e.className, e.getBoundingClientRect()]).filter(([, b]) => b.width);
      for (let i = 0; i < k.length; i++) for (let j = i + 1; j < k.length; j++) { const [a, b] = [k[i][1], k[j][1]];
        if (a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1) out.push([k[i][0], k[j][0]]); } }
      return out; })()""")
    p.check(not over, 'one on top of another: %r' % over[:4])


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
    done = await asyncio.gather(*(part(version['webSocketDebuggerUrl'], step) for step in (asked_for, put_right, narrow)))
    passed, failures = sum(p.passed for p in done), [f for p in done for f in p.failures]
    print('%d/%d checks passed' % (passed, passed + len(failures)))
    for f in failures:
        print('  FAIL', f)
    sys.exit(1 if failures else 0)


asyncio.run(main())
