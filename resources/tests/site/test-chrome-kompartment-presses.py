"""Kompartment: a press on a button right after typing in a field.

The browser commits a field when it is left, which is after the button that
was pressed went down and before it comes up. The window is drawn again on
that change, and a browser sends no click for a button that is no longer
there, so the press used to do nothing. With a real pointer, in the page:
  - the button is clicked, once, and what was typed is in the model: in the
    window of limits and data, in Optimise, whose button could not be pressed
    until the value was typed, and in the Simulation section;
  - under a finger as under a mouse;
  - a field pressed so has the keyboard, with the caret where it was pressed,
    and a list has it too;
  - a press that follows no typing, and one on something that was not drawn
    again, is one click as before;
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
# A lake with a limit and measurements, and a rate that can be fitted.
MODEL = {
    'name': 'Presses',
    'simulation': {'start_time': 0, 'end_time': 50, 'output_points': 51, 'spacing': 'linear', 'time_unit': 'year',
                   'solver': 'ndf', 'rtol': 1e-6, 'abstol': 1e-9},
    'nuclides': ['I-129'],
    'parameters': [{'name': 'k', 'value': 0.1, 'index_lists': []}],
    'compartments': [{'name': 'Lake', 'initial': 1, 'unit': 'Bq', 'index_lists': ['Radionuclides']}],
    'transfers': [{'name': 'Out', 'from': 'Lake', 'to': None, 'rate': 'k'}],
    'references': [{'kind': 'limit', 'of': 'Lake', 'value': 2},
                   {'kind': 'data', 'of': 'Lake [I-129]', 'points': [[5, 0.6], [10, 0.4]]}],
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
        """A model taken by the JSON tab."""
        await self.tab('model')
        await self.wait("document.querySelector('#json').value.length > 100", 'the model as text')
        await self.set("document.querySelector('#json')", json.dumps(model))
        await self.press("document.querySelector('#apply:not(:disabled)')", 'Apply')
        await self.wait("document.querySelector('#apply').disabled", 'the model taken')


# Every click that reaches the page, and what it was on.
CLICKS = """window.__clicks = []; document.addEventListener('click', (ev) => {
  const b = ev.target.closest?.('button, input, select, textarea'); window.__clicks.push(b ? (b.textContent || b.getAttribute('aria-label') || b.tagName).trim() : ev.target.tagName); }, true)"""


async def middle(p, expression):
    return await p.ev("""(() => { const e = %s; e.scrollIntoView({ block: 'nearest' }); const b = e.getBoundingClientRect();
      return [b.x + b.width / 2, b.y + b.height / 2]; })()""" % expression)


async def mouse(p, expression, at=None):
    """A press with a real pointer: down, a moment, up."""
    x, y = at or await middle(p, expression)
    await p.cmd('Input.dispatchMouseEvent', {'type': 'mouseMoved', 'x': x, 'y': y})
    await p.cmd('Input.dispatchMouseEvent', {'type': 'mousePressed', 'x': x, 'y': y, 'button': 'left', 'buttons': 1, 'clickCount': 1})
    await p.cmd('Input.dispatchMouseEvent', {'type': 'mouseReleased', 'x': x, 'y': y, 'button': 'left', 'buttons': 0, 'clickCount': 1})


async def type_in(p, expression, text):
    """Types into a field as a person does, and stays in it."""
    await mouse(p, expression)
    await p.wait('document.activeElement === %s' % expression, 'the keyboard in the field')
    await p.ev('document.activeElement.select()')
    await p.cmd('Input.insertText', {'text': text})


async def shut(p):
    await p.ev("[...document.querySelectorAll('dialog.modal[open]')].reverse().forEach((d) => d.querySelector('.modal-close').click())")
    await p.wait("!document.querySelector('dialog.modal')", 'the windows gone')


def button(text, within='document'):
    return "[...%s.querySelectorAll('button')].find((b) => b.textContent.trim().startsWith(%s))" % (within, json.dumps(text))


async def limits(p):
    """The window of limits and data: a line typed, then a button of another row."""
    await p.tab('chart')
    await p.press("[...document.querySelectorAll('.pick-tools button')].find((b) => /^Limits and data/.test(b.textContent))", 'Limits and data…')
    await p.wait("document.querySelector('dialog.refs')", 'the window')
    await p.ev(CLICKS)
    await type_in(p, "document.querySelectorAll('.ref-from')[0]", 'The permit')
    await p.ev('window.__clicks.length = 0')
    await mouse(p, "document.querySelector('.ref-open')")
    await p.comes("document.querySelectorAll('.ref-points').length", 1, 'a press after typing does not open the points')
    p.check(await p.ev('window.__clicks') == ['2 points ▾'], 'the clicks of one press: %r' % await p.ev('window.__clicks'))
    p.check(await p.ev("document.querySelectorAll('.ref-from')[0].value") == 'The permit', 'what was typed is lost')
    # And with nothing typed before it, one click as ever.
    await p.ev('window.__clicks.length = 0')
    await mouse(p, "document.querySelector('.ref-open')")
    await p.comes("document.querySelectorAll('.ref-points').length", 0, 'a press by itself does not close the points')
    p.check(len(await p.ev('window.__clicks')) == 1, 'a press by itself is %r' % await p.ev('window.__clicks'))
    # A field left by a press on another: it has the keyboard, and the caret is where it was pressed.
    await type_in(p, "document.querySelectorAll('.ref-from')[0]", 'The permit of 2020')
    x, y = await middle(p, "document.querySelectorAll('.ref-from')[0]")
    left = await p.ev("document.querySelectorAll('.ref-from')[0].getBoundingClientRect().x")
    await mouse(p, "document.querySelectorAll('.ref-row .peak-name')[1]")
    await p.comes("document.activeElement === document.querySelectorAll('.ref-row .peak-name')[1]", True, 'a field pressed after typing has no keyboard')
    await type_in(p, "document.querySelectorAll('.ref-row .peak-name')[1]", 'Samples')
    await mouse(p, None, (left + 14, y))
    await p.comes("document.activeElement === document.querySelectorAll('.ref-from')[0]", True, 'the field before it has no keyboard either')
    caret = await p.ev('document.activeElement.selectionStart')
    p.check(caret is not None and caret <= 3, 'the caret is at %r, not where the field was pressed' % caret)
    await shut(p)


async def finger(p):
    """The same under a finger, whose field is committed by the mouse events after the touch."""
    await p.cmd('Emulation.setTouchEmulationEnabled', {'enabled': True, 'maxTouchPoints': 1})
    await p.press("[...document.querySelectorAll('.pick-tools button')].find((b) => /^Limits and data/.test(b.textContent))", 'Limits and data…')
    await p.wait("document.querySelector('dialog.refs')", 'the window')
    await type_in(p, "document.querySelectorAll('.ref-from')[0]", 'The permit of 2021')
    x, y = await middle(p, "document.querySelector('.ref-open')")
    await p.cmd('Input.dispatchTouchEvent', {'type': 'touchStart', 'touchPoints': [{'x': x, 'y': y}]})
    await p.cmd('Input.dispatchTouchEvent', {'type': 'touchEnd', 'touchPoints': []})
    await p.comes("document.querySelectorAll('.ref-points').length", 1, 'a tap after typing does not open the points')
    await p.cmd('Emulation.setTouchEmulationEnabled', {'enabled': False})
    await shut(p)


async def optimise(p):
    """Optimise, whose button cannot be pressed until every endpoint has a value."""
    await p.tab('build')
    await p.ev("for (const d of document.querySelectorAll('details')) if (/^(Simulation|Analys)/i.test(d.querySelector('summary')?.textContent.trim() ?? '')) d.open = true")
    # In the Simulation section: a number, then a button of the section.
    end = "[...document.querySelectorAll('details input[type=text]')].find((e) => e.value === '50' || e.value === '60')"
    await type_in(p, end, '60')
    await mouse(p, button('Optimise'))
    await p.comes("document.querySelector('dialog.modal .modal-title')?.textContent ?? ''", 'Optimise', 'a press in the Simulation section after typing')
    p.check(await p.ev(end + '?.value') == '60', 'the end time typed is lost')
    if not await p.ev("!!document.querySelector('dialog.modal')"):
        await p.press(button('Optimise'), 'Optimise…')
    for what in ('Add endpoints', 'Add parameters'):
        await p.press(button(what, "document.querySelector('dialog.modal')"), what)
        await p.wait("document.querySelectorAll('dialog.modal[open]').length === 2", 'the list')
        await p.press("%s.querySelector('input[type=checkbox]')" % TOP, 'the first of the list')
        await p.press("[...%s.querySelectorAll('button.primary:not(:disabled)')].find((b) => /^Add \\d/.test(b.textContent))" % TOP, 'Add')
        await p.wait("document.querySelectorAll('dialog.modal[open]').length === 1", 'the list gone')
    go = button('Optimise', "document.querySelector('dialog.modal .pdf-foot')")
    p.check(await p.ev(go + '.disabled') is True, 'Optimise can be pressed with no value to aim at')
    await type_in(p, "document.querySelector('.opt-num')", '0,3')
    await mouse(p, go)
    await p.comes("!!document.querySelector('.opt-result')", True, 'Optimise pressed right after the value is typed', 40)
    await shut(p)


async def quiet(p):
    errors = await p.ev('window.__errors')
    p.check(not errors, 'the page raised %r' % errors[:3])


PARTS = [('limits', limits), ('finger', finger), ('optimise', optimise), ('quiet', quiet)]


async def main():
    browser = json.load(urllib.request.urlopen('http://127.0.0.1:%d/json/version' % CDP, timeout=20))
    async with websockets.connect(browser['webSocketDebuggerUrl'], max_size=1 << 28, open_timeout=20) as ws:
        p = Page(ws, 'the page')
        # A context of its own, whose cache is empty: the page as it is on the disk now, whatever this Chrome has loaded before.
        own = (await p.cmd('Target.createBrowserContext', {'disposeOnDetach': True}, session=False))['result']['browserContextId']
        r = await p.cmd('Target.createTarget', {'url': 'about:blank', 'newWindow': True, 'browserContextId': own}, session=False)
        target = r['result']['targetId']
        r = await p.cmd('Target.attachToTarget', {'targetId': target, 'flatten': True}, session=False)
        p.session = r['result']['sessionId']
        try:
            await p.cmd('Page.enable')
            await p.cmd('Network.enable')
            await p.cmd('Network.setCacheDisabled', {'cacheDisabled': True})
            await p.cmd('Page.addScriptToEvaluateOnNewDocument', {'source': PRELUDE})
            await p.open('exponential-decay')
            await p.model(MODEL)
            await p.run()
            for name, part in PARTS:
                p.name = name
                try:
                    await part(p)
                except Exception as e:
                    p.failures.append('%s: %s' % (name, e if isinstance(e, AssertionError) else traceback.format_exc()))
                    await p.ev("[...document.querySelectorAll('dialog.modal[open]')].reverse().forEach((d) => d.querySelector('.modal-close').click())")
        finally:
            await p.cmd('Target.disposeBrowserContext', {'browserContextId': own}, session=False)
    print('%d checks passed, %d failed' % (p.passed, len(p.failures)))
    for f in p.failures:
        print('  FAIL', f)
    return 1 if p.failures else 0


if __name__ == '__main__':
    sys.exit(asyncio.run(main()))
