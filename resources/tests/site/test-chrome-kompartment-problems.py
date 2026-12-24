"""Kompartment: the strip that says what is wrong with the model, and stops saying it.

The page looks for faults twice: a scan reads the equations at every edit, and
the model is built in the background for the values at its start, which finds
what only the builder can. In the page itself:
  - an equation that cannot be read is one problem, also once that build has
    failed over it, in the strip and in the block's settings; and none from the
    moment it is put right, by hand or by a step back;
  - a fault only the build finds is one problem too, gone when the edit is taken
    back, there again when it is made again, and the same for a text applied on
    the JSON tab;
  - a model opened after one with a warning at its start opens without it;
  - and the page raised nothing.

Serve the repository and start headless Chrome (the recipe is in README.md), by
default on ports 8765 and 9222; SITE_HTTP_PORT and SITE_CDP_PORT choose others.
Exit status is 0 when every check passes.
"""
import asyncio, json, os, sys, time, traceback, urllib.request
import websockets

HTTP = int(os.environ.get('SITE_HTTP_PORT', '8765'))
CDP = int(os.environ.get('SITE_CDP_PORT', '9222'))
PAGE = 'http://127.0.0.1:%d/kompartment/index.html?theme=light&model=exponential-decay.json' % HTTP

# Every error; and how many of the builds in the background have come back with
# a fault, which nothing on the page tells where the scan has said it already.
PRELUDE = """window.__errors = []; window.__failed = 0;
addEventListener('error', e => window.__errors.push(String(e.message)));
addEventListener('unhandledrejection', e => window.__errors.push('rejected: ' + e.reason));
window.Worker = class extends Worker {
  constructor(...a) { super(...a); this.addEventListener('message', e => { if (e.data?.type === 'start-values' && e.data.fault) window.__failed++; }); }
};"""

IDLE = "document.querySelector('#run').disabled === false && !document.querySelector('#run-progress.is-on')"
MODEL = {
    'name': 'As it should be',
    'simulation': {'start_time': 0, 'end_time': 10, 'output_points': 11, 'spacing': 'linear', 'time_unit': 'year',
                   'solver': 'ndf', 'rtol': 1e-6, 'abstol': 1e-9},
    'nuclides': ['Tc-99'],
    'parameters': [{'name': 'k', 'value': 0.3}, {'name': 'Kd', 'value': 2, 'index_lists': ['Radionuclides']}],
    'expressions': [{'name': 'Half', 'equation': 'k / 2'}],
    'compartments': [{'name': 'Lake', 'initial': 1, 'unit': 'Bq', 'index_lists': ['Radionuclides']}],
    'transfers': [{'name': 'Out', 'from': 'Lake', 'to': None, 'rate': 'Half'}],
}
# What the strip says, piece by piece, or nothing.
STRIP = """(() => { const e = document.querySelector('#error'), out = []; if (e.hidden) return '';
  const w = document.createTreeWalker(e, NodeFilter.SHOW_TEXT); while (w.nextNode()) { const s = w.currentNode.data.trim(); if (s) out.push(s); }
  return out.join(' | '); })()"""
TOP = "[...document.querySelectorAll('dialog.modal[open]')].at(-1)"
UNDO, REDO = "document.querySelector('#undo')", "document.querySelector('#redo')"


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

    async def comes(self, expression, holds, message, seconds=20):
        """A check of something that is on its way: what it was in the end, if not that."""
        got, end = None, time.time() + seconds
        while time.time() < end:
            got = await self.ev(expression)
            if holds(got):
                break
            await asyncio.sleep(0.05)
        self.check(holds(got), '%s: %r' % (message, got))

    def check(self, condition, message):
        if condition:
            self.passed += 1
        else:
            self.failures.append('%s: %s' % (self.name, message))

    async def press(self, expression, what):
        await self.wait(expression, what)
        await self.ev('(%s).click()' % expression)

    async def open(self):
        await self.cmd('Emulation.setDeviceMetricsOverride', {'width': 1500, 'height': 1000, 'deviceScaleFactor': 1, 'mobile': False})
        await self.cmd('Page.navigate', {'url': PAGE})
        await self.wait("document.title.includes(' — Kompartment') && %s" % IDLE, 'the page')
        await self.apply(MODEL)

    async def apply(self, model):
        """A model taken by the JSON tab."""
        await self.press("document.querySelector('.tab[data-tab=\"model\"]')", 'the JSON tab')
        await self.wait("document.querySelector('#json').value.length > 100", 'the model as text')
        await self.ev("""(() => { const e = document.querySelector('#json'); e.value = %s;
          e.dispatchEvent(new Event('input', { bubbles: true })); })()""" % json.dumps(json.dumps(model)))
        await self.press("document.querySelector('#apply:not(:disabled)')", 'Apply')
        await self.wait("document.querySelector('#apply').disabled", 'the model taken')
        await self.press("document.querySelector('.tab[data-tab=\"build\"]')", 'the Build tab')

    async def settings(self):
        row = "[...document.querySelectorAll('#blocklist .trow')].find((e) => e.querySelector('.tname')?.textContent === 'Half')"
        await self.wait(row, 'Half in the tree')
        await self.ev("(%s).dispatchEvent(new MouseEvent('dblclick', { bubbles: true, detail: 2 }))" % row)
        await self.wait("%s?.querySelector('input')?.value === 'Half'" % TOP, 'the settings of Half')

    async def type(self, old, new):
        """An equation in the open settings, in place of the one there; what the strip says in the same moment."""
        box = "[...%s.querySelectorAll('input.mono, textarea.mono')].find((i) => i.value === %s)" % (TOP, json.dumps(old))
        await self.wait(box, 'the box with %s' % old)
        return await self.ev("""(() => { const e = %s; e.value = %s; e.dispatchEvent(new Event('input', { bubbles: true }));
          e.dispatchEvent(new Event('change', { bubbles: true })); return %s; })()""" % (box, json.dumps(new), STRIP))

    async def shut(self):
        await self.ev("%s.querySelector('.modal-close').click()" % TOP)
        await self.wait("!document.querySelector('dialog.modal')", 'the window gone')

    async def failed(self, before):
        await self.wait('window.__failed > %d' % before, 'the build that fails over it')


async def scanned(p):
    """An equation that cannot be read, which the scan says and the build trips over as well."""
    await p.open()
    await p.settings()
    n = await p.ev('window.__failed')
    said = await p.type('k / 2', 'k * ')
    p.check(said.startswith('1 problem | ') and 'Unexpected' in said, 'at the edit: %r' % said)
    await p.failed(n)
    said = await p.ev(STRIP)
    p.check(said.startswith('1 problem | ') and 'will not build' not in said, 'once it has been built: %r' % said)
    own = "[...%s.querySelectorAll('.settings-problem')].map((e) => e.textContent)" % TOP
    in_settings = await p.ev(own)
    p.check(len(in_settings) == 1 and 'Unexpected' in in_settings[0], 'the settings of the block: %r' % in_settings)
    said = await p.type('k * ', 'k * 2')
    p.check(said == '', 'put right by hand: %r' % said)
    in_settings = await p.ev(own)
    p.check(not in_settings, 'the settings of the block, put right: %r' % in_settings)
    # The same taken back, which the settings are not open for.
    n = await p.ev('window.__failed')
    await p.type('k * 2', 'k * nobody')
    await p.failed(n)
    await p.shut()
    said = await p.ev(STRIP)
    p.check(said.startswith('1 problem | '), 'a name nobody has: %r' % said)
    said = await p.ev("(() => { %s.click(); return %s; })()" % (UNDO, STRIP))
    p.check(said == '', 'taken back: %r' % said)


async def built(p):
    """An index no list has, which only the build finds."""
    there = lambda s: s.startswith('1 problem | the model will not build as it stands | ') and 'Cs-137' in s
    gone = lambda s: s == ''
    await p.open()
    await p.settings()
    await p.type('k / 2', 'k * Kd[Cs-137]')
    await p.shut()
    await p.comes(STRIP, there, 'the fault of the build')
    await p.press(UNDO, 'Undo')
    await p.comes(STRIP, gone, 'the edit taken back')
    await p.press(REDO, 'Redo')
    await p.comes(STRIP, there, 'the edit made again')
    await p.apply(MODEL)
    await p.comes(STRIP, gone, 'a text applied without it')
    wrong = json.loads(json.dumps(MODEL))
    wrong['expressions'][0]['equation'] = 'k * Kd[Cs-137]'
    await p.apply(wrong)
    await p.comes(STRIP, there, 'a text applied with it')


async def another(p):
    """A model opened after one that comes to no number at its start."""
    odd = json.loads(json.dumps(MODEL))
    odd['name'] = 'No number'
    odd['expressions'].append({'name': 'Odd', 'equation': '0 / (k - 0.3)'})
    await p.open()
    await p.apply(odd)
    await p.comes(STRIP, lambda s: s.startswith('1 warning | ') and 'Odd' in s, 'the warning at the start')
    # Every text of the strip under the next model's name, from the first.
    await p.ev("""(() => { window.__said = [];
      const note = () => { if (document.title.startsWith('As it should be')) window.__said.push(%s); };
      const all = { attributes: true, childList: true, subtree: true, characterData: true };
      new MutationObserver(note).observe(document.querySelector('#error'), all); new MutationObserver(note).observe(document.head, all);
      const dt = new DataTransfer(); dt.items.add(new File([%s], 'next.json', { type: 'application/json' }));
      for (const type of ['dragenter', 'dragover', 'drop']) document.body.dispatchEvent(new DragEvent(type, { bubbles: true, cancelable: true, dataTransfer: dt }));
    })()""" % (STRIP, json.dumps(json.dumps(MODEL))))
    await p.wait("window.__said.length && %s" % IDLE, 'the next model')
    said = [s for s in await p.ev('window.__said') if s]
    p.check(not said, 'said of the next model: %r' % said[:2])


async def part(url, step):
    """One of them, in a window and a browsing context of its own, whose cache is empty."""
    async with websockets.connect(url, max_size=2 ** 28, ping_interval=None) as ws:
        p = Page(ws, step.__name__)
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
    done = await asyncio.gather(*(part(version['webSocketDebuggerUrl'], step) for step in (scanned, built, another)))
    passed, failures = sum(p.passed for p in done), [f for p in done for f in p.failures]
    print('%d/%d checks passed' % (passed, passed + len(failures)))
    for f in failures:
        print('  FAIL', f)
    sys.exit(1 if failures else 0)


asyncio.run(main())
