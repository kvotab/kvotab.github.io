"""Kompartment: the bar of a replayed realisation and of dy/dp counts from the start.

The bar counts the output times a run has reached, from the first (`setProgress`
and `countAgainst` in kompartment/src/ui/app.js). A replayed realisation and dy/dp
report the run's clock as a run does, and were counted from where the run before
them had got to: after a run to its end, their bar stood at 99% from their first
report. Checked with real presses on the bundled far-field model, whose run
takes long enough to report its clock to nearly its last output time -- a model
that solves at once reports it only at the start:
  - its leach rate given a distribution in the JSON tab, run to its end and then
    sampled four times, Analyse > Replay a realisation..., realisation 2: every
    percentage the bar shows with the run's clock beside it is one the replay has
    reached -- the first under a half, none going back -- and the status line
    then names the realisation;
  - dy/dp > Sensitivity..., for one parameter, after a run to its end: the same,
    and the sensitivities come;
  - and the page raised nothing.

Serve the repository and start headless Chrome (the recipe is in README.md), by
default on ports 8765 and 9222; SITE_HTTP_PORT and SITE_CDP_PORT choose others.
Exit status is 0 when every check passes.
"""
import asyncio, json, os, re, sys, urllib.request
import websockets

HTTP = int(os.environ.get('SITE_HTTP_PORT', '8765'))
CDP = int(os.environ.get('SITE_CDP_PORT', '9222'))
PAGE = 'http://127.0.0.1:%d/kompartment/index.html?model=farfield.json' % HTTP

# A distribution on the far field's leach rate, for a sample to replay a realisation of.
LEACH = {'kind': 'logu', 'params': {'min': 5e-5, 'max': 2e-4}, 'values': None, 'trmin': None, 'trmax': None,
         'inorder': True, 'pos': 0}

ERRORS = """window.__errors = [];
addEventListener('error', e => window.__errors.push(String(e.message)));
addEventListener('unhandledrejection', e => window.__errors.push('rejected: ' + e.reason));"""

# Every text the bar shows from now on, as it changes.
WATCH = """(() => { window.__bar = []; const t = document.querySelector('#progress-pct');
  if (window.__barSeen) window.__barSeen.disconnect();
  window.__barSeen = new MutationObserver(() => window.__bar.push(t.textContent));
  window.__barSeen.observe(t, { childList: true, characterData: true, subtree: true }); return true; })()"""

IDLE = "document.querySelector('#run').disabled === false && !document.querySelector('#run-progress.is-on')"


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
        await asyncio.sleep(0.15)

    async def press(self, text):
        """A button of the dialog that is open, by what it says."""
        await self.click("[...document.querySelectorAll('dialog.modal[open] button')].find((b) => b.textContent.trim() === %s)"
                         % json.dumps(text))

    async def type_into(self, expression, value):
        """A value typed into a box and the box left, as a reader leaves it."""
        await self.click(expression)
        await self.ev("""(() => { const i = %s; i.select(); return true; })()""" % expression)
        await self.cmd('Input.insertText', {'text': value})
        await self.cmd('Input.dispatchKeyEvent', {'type': 'keyDown', 'key': 'Tab', 'code': 'Tab', 'windowsVirtualKeyCode': 9})
        await self.cmd('Input.dispatchKeyEvent', {'type': 'keyUp', 'key': 'Tab', 'code': 'Tab', 'windowsVirtualKeyCode': 9})
        await asyncio.sleep(0.3)

    def check(self, condition, message):
        if condition:
            self.passed += 1
        else:
            self.failures.append(message)

    async def tab(self, name):
        await self.click("document.querySelector('.tab[data-tab=\"%s\"]')" % name)
        await asyncio.sleep(0.4)

    async def apply(self, change_js):
        """The model edited through the JSON tab, as a reader edits it there."""
        await self.tab('model')
        await self.wait("document.querySelector('#json').value.length > 10", 'the JSON tab')
        await self.ev("(() => { const box = document.querySelector('#json'); const m = JSON.parse(box.value); %s; "
                      "box.value = JSON.stringify(m, null, 2); box.dispatchEvent(new Event('input', {bubbles: true})); return true; })()"
                      % change_js)
        await self.wait("!document.querySelector('#apply').disabled", 'Apply')
        await self.click("document.querySelector('#apply')")
        await asyncio.sleep(0.6)
        await self.tab('build')

    async def run_to_end(self):
        """Run, pressed, and waited for: the bar's count then stands at the run's last output time."""
        await self.click("document.querySelector('#run')")
        await self.wait("!!document.querySelector('#run-progress.is-on') || /step/.test(document.querySelector('#status')?.textContent || '')",
                        'the run to start')
        await self.wait(IDLE + " && /step/.test(document.querySelector('#status')?.textContent || '')", 'the run to end')
        await asyncio.sleep(0.5)

    async def counted(self):
        """What the bar said while the run went: the percentages shown with its clock beside them."""
        await self.wait(IDLE, 'the bar to go', tries=1200)
        await asyncio.sleep(0.3)
        said = await self.ev('window.__bar')
        return said, [int(m.group(1)) for m in (re.match(r'\s*(\d+)%\s+\S', s) for s in said) if m]


def counts_from_the_start(p, name, said, shown):
    """The bar's percentages with the clock beside them: some, the first under a half, none going back."""
    p.check(len(shown) >= 1, '%s: the bar never showed the clock: %r' % (name, said[:6]))
    p.check(bool(shown) and shown[0] < 50, '%s: the bar started at %r%%, as though the run before it were this one: %r'
            % (name, shown[0] if shown else None, said[:6]))
    p.check(all(b >= a for a, b in zip(shown, shown[1:])), '%s: the bar went back: %r' % (name, shown))


async def replay(p):
    await p.apply("m.parameters.find((q) => q.name === 'leach_rate').pdf = %s" % json.dumps(LEACH))
    await p.run_to_end()
    # A sample of four, from the panel's Probabilistic... and its dialog. The panel's buttons are in a
    # section folded at this size, and pressed as the other tests of the panel press them.
    await p.ev("document.querySelector('.sb-prob').click()")
    await p.wait("!!document.querySelector('dialog.modal[open] .prob-summary')", 'the Probabilistic dialog')
    realisations = ("[...document.querySelectorAll('dialog.modal[open] .pdf-row')]"
                    ".find((r) => r.querySelector('label')?.textContent === 'Realisations').querySelector('input')")
    await p.type_into(realisations, '4')
    await p.press('Run')
    await p.wait("!document.querySelector('#chart-discard').hidden", 'the sample', tries=1200)
    await p.wait(IDLE, 'the sample to end', tries=1200)
    await asyncio.sleep(0.5)
    await p.ev(WATCH)
    await p.ev("document.querySelector('.sb-more').click()")
    await p.wait("[...document.querySelectorAll('.menu-item')].some((b) => (b.querySelector('.menu-label')?.textContent ?? '').startsWith('Replay a realisation'))",
                 'the Analyse menu')
    await p.click("[...document.querySelectorAll('.menu-item')].find((b) => (b.querySelector('.menu-label')?.textContent ?? '').startsWith('Replay a realisation'))")
    await p.wait("!!document.querySelector('dialog.modal[open] input.mono')", 'the Replay dialog')
    await p.type_into("document.querySelector('dialog.modal[open] input.mono')", '2')
    await p.press('Run')
    said, shown = await p.counted()
    counts_from_the_start(p, 'a replay', said, shown)
    status = await p.ev("document.querySelector('#status .stat-replay')?.textContent ?? ''")
    p.check('realisation 2 of 4' in status, 'the status line does not name the realisation: %r' % status)


async def dydp(p):
    await p.run_to_end()
    await p.ev(WATCH)
    await p.ev("document.querySelector('.sb-dydp').click()")
    await p.wait("!!document.querySelector('dialog.modal[open] .prob-item.is-pick input[type=checkbox]')", 'the dy/dp picker')
    await p.click("document.querySelector('dialog.modal[open] .prob-item.is-pick input[type=checkbox]')")
    await p.press('Run')
    said, shown = await p.counted()
    counts_from_the_start(p, 'dy/dp', said, shown)
    # The sensitivities, in a window of their own.
    await p.wait("!!document.querySelector('dialog.modal[open]')", 'the sensitivities', tries=300)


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
        await p.cmd('Page.addScriptToEvaluateOnNewDocument', {'source': ERRORS})
        await p.cmd('Emulation.setDeviceMetricsOverride', {'width': 1500, 'height': 950, 'deviceScaleFactor': 1, 'mobile': False})
        try:
            for step in (replay, dydp):
                await p.cmd('Page.navigate', {'url': 'about:blank'})
                await asyncio.sleep(0.2)
                await p.cmd('Page.navigate', {'url': PAGE})
                try:
                    await p.wait("document.readyState === 'complete' && !!document.querySelector('#run')", 'the page')
                    await asyncio.sleep(1.0)
                    await step(p)
                except AssertionError as e:
                    p.failures.append('%s: %s' % (step.__name__, e))
                errors = await p.ev('window.__errors')
                p.check(not errors, '%s: the page raised %r' % (step.__name__, errors))
        finally:
            await p.cmd('Target.closeTarget', {'targetId': target}, session=False)
    total = p.passed + len(p.failures)
    for f in p.failures:
        print('FAIL', f)
    print('%d/%d checks passed' % (p.passed, total))
    return 0 if not p.failures else 1


sys.exit(asyncio.run(main()))
