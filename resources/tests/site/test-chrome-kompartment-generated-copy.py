"""Kompartment: Copy on the Generated code tab.

The tab's box shows the derivative code a run in the browser was compiled
from, some two hundred lines on the bundled biosphere model and megabytes on
an assessment's; Copy, beside the tab's two views, puts all of it on the
clipboard (`generatedCode`, `syncCodeCopy` and `copyGeneratedCode` in
kompartment/src/ui/app.js). Checked with real presses on the biosphere model:
  - before a run the box says to run the model, and Copy is there, grey, with
    no tooltip, in the row of the two views after them;
  - after a run it can be pressed; pressed, what goes to the clipboard is the
    box's text to the character, with the heading of each of its parts, and
    the line at the top of the page says how many lines went;
  - beside the Jacobian it is away, and back with the code;
  - a browser that refuses the clipboard is told what to do instead, and
    nothing is said to have been copied;
  - with the keyboard on it, Enter presses it;
  - at 700 px of window it is still in the row, on the screen, and can be pressed;
  - and the page raised nothing.

The clipboard is a stand-in the test puts in the page before any of its
scripts run, and the older way of copying (`document.execCommand`) is a
stand-in that refuses: nothing of the test's reaches the real clipboard, which
is the user's.

Serve the repository and start headless Chrome (the recipe is in README.md), by
default on ports 8765 and 9222; SITE_HTTP_PORT and SITE_CDP_PORT choose others.
Exit status is 0 when every check passes.
"""
import asyncio, json, os, sys, urllib.request
import websockets

HTTP = int(os.environ.get('SITE_HTTP_PORT', '8765'))
CDP = int(os.environ.get('SITE_CDP_PORT', '9222'))
PAGE = 'http://127.0.0.1:%d/kompartment/index.html?model=biosphere.json' % HTTP

ERRORS = """window.__errors = [];
addEventListener('error', e => window.__errors.push(String(e.message)));
addEventListener('unhandledrejection', e => window.__errors.push('rejected: ' + e.reason));"""

# The clipboard, and the older way of copying: both the test's own. `__refuse`
# makes the first throw, as a browser that will not let a page write does.
CLIPBOARD = """window.__copied = []; window.__older = 0; window.__refuse = false;
Object.defineProperty(navigator, 'clipboard', { configurable: true, value: {
  writeText: async (t) => { if (window.__refuse) throw new DOMException('refused', 'NotAllowedError'); window.__copied.push(String(t)); },
  readText: async () => '' } });
document.execCommand = () => { window.__older++; return false; };"""

COPY = "document.querySelector('#codecopy')"
STATE = """(() => { const c = document.querySelector('#codecopy'), r = c.getBoundingClientRect();
  const row = c.closest('.code-views'), chips = [...row.querySelectorAll('[data-codeview]')];
  const last = chips[chips.length - 1].getBoundingClientRect(), hint = document.querySelector('#codehint').getBoundingClientRect();
  return { shown: !c.hidden && r.width > 0, off: c.disabled, says: c.textContent.trim(), title: c.getAttribute('title'),
    after: chips.every((b) => b.compareDocumentPosition(c) & Node.DOCUMENT_POSITION_FOLLOWING),
    sameRow: Math.abs((r.top + r.bottom) / 2 - (last.top + last.bottom) / 2) <= 3, gap: Math.round(r.left - last.right),
    clear: r.right <= hint.left + 1 || r.bottom <= hint.top + 1, onScreen: r.left >= 0 && r.right <= innerWidth,
    box: document.querySelector('#codeview').textContent, boxShown: !document.querySelector('#codeview').hidden,
    flash: document.querySelector('#flash')?.textContent ?? '', copied: window.__copied.length, older: window.__older }; })()"""


class Page:
    def __init__(self, ws):
        self.ws, self.n, self.session = ws, 0, None
        self.passed, self.failures = 0, []

    async def cmd(self, method, params=None, session=True):
        self.n += 1
        mid = self.n
        msg = {'id': mid, 'method': method, 'params': params or {}}
        if session and self.session:
            msg['sessionId'] = self.session
        await self.ws.send(json.dumps(msg))
        while True:
            reply = json.loads(await self.ws.recv())
            if reply.get('id') == mid:
                return reply

    async def ev(self, expression):
        reply = await self.cmd('Runtime.evaluate', {'expression': expression, 'awaitPromise': True,
                                                    'returnByValue': True, 'timeout': 60000})
        result = reply.get('result', {})
        if 'exceptionDetails' in result:
            raise AssertionError('page threw: ' + json.dumps(result['exceptionDetails'])[:400])
        return result.get('result', {}).get('value')

    async def wait(self, expression, what, tries=600, pause=0.1):
        for _ in range(tries):
            try:
                if await self.ev(expression):
                    return
            except AssertionError:
                pass
            await asyncio.sleep(pause)
        raise AssertionError('waited in vain for ' + what)

    async def click(self, expression):
        xy = await self.ev("""(() => { const e = %s; if (!e) return null; e.scrollIntoView({block: 'nearest', behavior: 'instant'});
          const b = e.getBoundingClientRect(); return [b.x + b.width / 2, b.y + b.height / 2]; })()""" % expression)
        if not xy:
            raise AssertionError('nothing to click: ' + expression)
        for kind, buttons in (('mouseMoved', 0), ('mousePressed', 1), ('mouseReleased', 0)):
            await self.cmd('Input.dispatchMouseEvent', {'type': kind, 'x': xy[0], 'y': xy[1],
                           'button': 'left' if kind != 'mouseMoved' else 'none', 'buttons': buttons, 'clickCount': 1})
        await asyncio.sleep(0.3)

    async def enter(self):
        base = {'key': 'Enter', 'code': 'Enter', 'windowsVirtualKeyCode': 13, 'nativeVirtualKeyCode': 13}
        await self.cmd('Input.dispatchKeyEvent', dict(base, type='keyDown', text='\r'))
        await self.cmd('Input.dispatchKeyEvent', dict(base, type='keyUp'))
        await asyncio.sleep(0.3)

    def check(self, condition, message):
        if condition:
            self.passed += 1
        else:
            self.failures.append(message)

    async def tab(self, name):
        await self.click("document.querySelector('.tab[data-tab=\"%s\"]')" % name)
        await asyncio.sleep(0.4)

    async def state(self):
        return await self.ev(STATE)

    async def width(self, px):
        await self.cmd('Emulation.setDeviceMetricsOverride', {'width': px, 'height': 950, 'deviceScaleFactor': 1, 'mobile': False})
        await asyncio.sleep(0.4)


async def copy(p):
    await p.tab('code')

    # --- before a run ---------------------------------------------------------
    s = await p.state()
    p.check(s['shown'] and s['off'] and s['says'] == 'Copy' and s['title'] is None,
            'before a run Copy is %s, %s, says %r, tooltip %r'
            % ('there' if s['shown'] else 'away', 'grey' if s['off'] else 'live', s['says'], s['title']))
    p.check(s['after'] and s['sameRow'] and 0 <= s['gap'] <= 12 and s['clear'] and s['onScreen'],
            'Copy is not in the row of the two views, after them: after %s, same row %s, %s px from the second, clear of the note %s'
            % (s['after'], s['sameRow'], s['gap'], s['clear']))
    p.check(s['box'].startswith('Run the model to see') and s['boxShown'], 'before a run the box says %r' % s['box'][:80])

    # --- a run in the browser, and Copy pressed ------------------------------
    await p.click("document.querySelector('#run')")
    await p.wait("!%s.disabled" % COPY, 'the run to give Copy its code', tries=900)
    ran = await p.state()
    parts = [h for h in ('// ===== dy/dt, on every call', '// ===== worked out once') if h in ran['box']]
    p.check(not ran['off'] and ran['shown'] and len(ran['box'].split('\n')) > 50 and len(parts) == 2,
            'after a run Copy is %s and the box holds %d lines, with the headings %s'
            % ('grey' if ran['off'] else 'live', len(ran['box'].split('\n')), parts))
    await p.click(COPY)
    copied = await p.ev('window.__copied')
    after = await p.state()
    lines = len(ran['box'].split('\n'))
    p.check(len(copied) == 1 and copied[0] == ran['box'],
            'pressed, %d texts went to the clipboard; the first is %s the box\'s (%d characters against %d)'
            % (len(copied), 'the same as' if copied and copied[0] == ran['box'] else 'not',
               len(copied[0]) if copied else 0, len(ran['box'])))
    p.check(after['flash'] == 'Copied the generated code — all %s lines.' % format(lines, ','),
            'the page said %r for %d lines' % (after['flash'], lines))
    p.check(after['older'] == 0, 'the older way of copying was tried though the clipboard took it')

    # --- beside the Jacobian it is away ---------------------------------------
    await p.click("document.querySelector('[data-codeview=jacobian]')")
    await asyncio.sleep(0.6)
    jac = await p.state()
    await p.click("document.querySelector('[data-codeview=code]')")
    back = await p.state()
    p.check(not jac['shown'] and not jac['boxShown'] and back['shown'] and not back['off'] and back['boxShown'],
            'beside the Jacobian Copy is %s, and back with the code it is %s'
            % ('there' if jac['shown'] else 'away', 'there' if back['shown'] else 'away'))

    # --- a browser that refuses -------------------------------------------------
    await p.ev('(window.__refuse = true)')
    await p.click(COPY)
    no = await p.state()
    p.check(no['copied'] == 1 and no['older'] == 1 and no['flash'].startswith('This browser would not copy it.'),
            'refused: %d texts on the clipboard, the older way tried %d times, and the page said %r'
            % (no['copied'], no['older'], no['flash']))
    await p.ev('(window.__refuse = false)')

    # --- from the keyboard ------------------------------------------------------
    await p.ev("(%s.focus(), true)" % COPY)
    await p.enter()
    keyed = await p.ev('window.__copied')
    p.check(len(keyed) == 2 and keyed[1] == ran['box'], 'Enter on Copy sent %d texts in all' % len(keyed))

    # --- a narrow window ----------------------------------------------------------
    await p.width(700)
    small = await p.state()
    await p.click(COPY)
    n = await p.ev('window.__copied.length')
    p.check(small['shown'] and small['onScreen'] and small['sameRow'] and n == 3,
            'at 700 px: Copy %s, on the screen %s, in the row %s, pressed %s'
            % ('there' if small['shown'] else 'away', small['onScreen'], small['sameRow'], n == 3))
    await p.width(1500)


async def main():
    version = json.load(urllib.request.urlopen('http://127.0.0.1:%d/json/version' % CDP))
    async with websockets.connect(version['webSocketDebuggerUrl'], max_size=200 * 1024 * 1024) as ws:
        p = Page(ws)
        target = (await p.cmd('Target.createTarget', {'url': 'about:blank'}, session=False))['result']['targetId']
        p.session = (await p.cmd('Target.attachToTarget', {'targetId': target, 'flatten': True},
                                 session=False))['result']['sessionId']
        await p.cmd('Page.enable')
        await p.cmd('Network.enable')
        await p.cmd('Network.setCacheDisabled', {'cacheDisabled': True})
        await p.cmd('Page.addScriptToEvaluateOnNewDocument', {'source': ERRORS + '\n' + CLIPBOARD})
        await p.width(1500)
        try:
            await p.cmd('Page.navigate', {'url': PAGE})
            try:
                await p.wait("document.readyState === 'complete' && !!document.querySelector('#run')", 'the page')
                await asyncio.sleep(1.0)
                stood_in = await p.ev("typeof window.__copied === 'object' && /__older/.test(String(document.execCommand))")
                if not stood_in:
                    raise AssertionError('the stand-ins for the clipboard are not in the page: nothing is pressed')
                await copy(p)
            except AssertionError as e:
                p.failures.append(str(e))
            errors = await p.ev('window.__errors')
            p.check(not errors, 'the page raised %r' % errors)
        finally:
            await p.cmd('Target.closeTarget', {'targetId': target}, session=False)
    total = p.passed + len(p.failures)
    for f in p.failures:
        print('FAIL', f)
    print('%d/%d checks passed' % (p.passed, total))
    return 0 if not p.failures else 1


sys.exit(asyncio.run(main()))
