"""Kompartment: a page left for another lets go of the runs its workers hold, and says so when it is back.

Chrome keeps a page left for another in its tab, to go back to (its back/forward cache), frozen with its workers and
all they hold, and the pages of a site in one tab share a process: an assessment's run is 1.6 GB in the page's worker,
and a tab in which the tool was opened again from another page a few times, an assessment run in each, ran out of
memory. So the page lets go of its runs as it is left (`letRunsGo` in kompartment/src/ui/app.js). Checked with real
presses on the bundled scenarios example:
  - left for another page of the site and gone back to, it is the page that was left, not one loaded again; while it
    is away the worker that held the run is ended, read off Chrome's own list of its workers, and the one that works
    out the values at the start is not;
  - what was drawn is drawn, the status line still describes the run, and the page says it let its runs go;
  - a series not drawn before, picked, is refused, with why;
  - left again with nothing run since, it says nothing when it is back;
  - with a second scenario run beside the selected one, Run runs it again in the same steps and draws the series picked;
  - with the run kept beside it as well, left and gone back to, the workers of the run, the scenario and the run kept
    are ended, the page says how a run beside comes back, and a series picked is refused for them in one line;
  - left while a sample of the far-field example runs, its leach rate given a distribution in the JSON tab, the sample
    is stopped: while the page is away only the worker of the values at the start is alive -- none of the sample's --
    and back, nothing runs, the page says it let its runs go, and Run runs the model;
  - and the page raised nothing.

Serve the repository and start headless Chrome (the recipe is in README.md), by default on ports 8765 and 9222;
SITE_HTTP_PORT and SITE_CDP_PORT choose others. Exit status is 0 when every check passes.
"""
import asyncio, json, os, sys, time, urllib.request
import websockets

HTTP = int(os.environ.get('SITE_HTTP_PORT', '8765'))
CDP = int(os.environ.get('SITE_CDP_PORT', '9222'))
BASE = 'http://127.0.0.1:%d' % HTTP
PAGE = BASE + '/kompartment/index.html?model=scenarios.json'
FARFIELD = BASE + '/kompartment/index.html?model=farfield.json'
# Another page of the site.
AWAY = BASE + '/404.html'
# A distribution on the far field's leach rate, for a sample to leave running.
LEACH = {'kind': 'logu', 'params': {'min': 5e-5, 'max': 2e-4}, 'values': None, 'trmin': None, 'trmax': None,
         'inorder': True, 'pos': 0}

# What the page says of itself, recorded from its first script on: whether each showing was from the back/forward
# cache, whether a run was going as it was left, and what it raised.
PRELUDE = """window.__shows = []; window.__goingAtHide = []; window.__errors = [];
addEventListener('pageshow', (e) => window.__shows.push(e.persisted));
addEventListener('pagehide', () => window.__goingAtHide.push(!!document.querySelector('#run-progress.is-on')));
addEventListener('error', (e) => window.__errors.push(String(e.message)));
addEventListener('unhandledrejection', (e) => window.__errors.push('rejected: ' + e.reason));"""

IDLE = "document.querySelector('#run').disabled === false && !document.querySelector('#run-progress.is-on')"
# The last of what is said: a notice that nobody can have read yet stays over the next.
NOTICE = "(() => { const n = document.querySelector('#flash'); return n && !n.hidden ? n.lastElementChild?.textContent ?? '' : ''; })()"
LEGEND = "[...document.querySelectorAll('#legend .legend-item')].map((e) => e.textContent)"
STATUS = "document.querySelector('#status')?.textContent ?? ''"
# The run's steps, as the status line gives them.
STEPS = ("[...document.querySelectorAll('#status .stat')].find((s) => s.firstChild?.textContent.trim() === 'steps')"
         "?.querySelector('b')?.textContent ?? null")

LET_GO = ('The page let its runs go when it was left, to free the memory they held: what is drawn stays, '
          'and running the model again brings back the rest.')
BESIDE = ' The runs beside it come back when they are kept or opened again.'
REFUSED = ('Some series were not worked out before the page was left, which let its runs go: '
           'run the model again to see them.')


class Page:
    def __init__(self, ws):
        self.ws, self.n, self.session = ws, 0, None
        self.passed, self.failures, self.events = 0, [], []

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
            if 'method' in reply:
                self.events.append(reply)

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

    async def click(self, expression, button='left'):
        xy = await self.ev("""(() => { const e = %s; if (!e) return null; e.scrollIntoView({block: 'nearest', behavior: 'instant'});
          const b = e.getBoundingClientRect(); return [b.x + b.width / 2, b.y + b.height / 2]; })()""" % expression)
        if not xy:
            raise AssertionError('nothing to click: ' + expression)
        pressed = 1 if button == 'left' else 2
        for kind, buttons in (('mouseMoved', 0), ('mousePressed', pressed), ('mouseReleased', 0)):
            await self.cmd('Input.dispatchMouseEvent', {'type': kind, 'x': xy[0], 'y': xy[1],
                           'button': button if kind != 'mouseMoved' else 'none', 'buttons': buttons, 'clickCount': 1})
        await asyncio.sleep(0.15)

    async def type_into(self, expression, value):
        """A value typed into a box and the box left, as a reader leaves it."""
        await self.click(expression)
        await self.ev("""(() => { const i = %s; i.select(); return true; })()""" % expression)
        await self.cmd('Input.insertText', {'text': value})
        await self.cmd('Input.dispatchKeyEvent', {'type': 'keyDown', 'key': 'Tab', 'code': 'Tab', 'windowsVirtualKeyCode': 9})
        await self.cmd('Input.dispatchKeyEvent', {'type': 'keyUp', 'key': 'Tab', 'code': 'Tab', 'windowsVirtualKeyCode': 9})
        await asyncio.sleep(0.3)

    async def press(self, text):
        """A button of the dialog that is open, by what it says."""
        await self.click("[...document.querySelectorAll('dialog.modal[open] button')].find((b) => b.textContent.trim() === %s)"
                         % json.dumps(text))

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

    async def workers(self):
        """The workers alive in this browser, frozen ones included, by Chrome's own list of its targets: DevTools lets
        go of a page's workers as it goes into the back/forward cache and does not take them up again, so the workers
        it is attached to say nothing of the ones still there."""
        got = await self.cmd('Target.getTargets', {'filter': [{'type': 'worker'}]}, session=False)
        return {x['targetId'] for x in got['result']['targetInfos'] if x['type'] == 'worker'}

    async def menu(self, label):
        """An item of the menu that is open, by what it says."""
        await self.click("[...document.querySelectorAll('.menu-item')].find((b) => b.querySelector('.menu-label')?.textContent === %s)"
                         % json.dumps(label))

    def check(self, condition, message):
        if condition:
            self.passed += 1
        else:
            self.failures.append(message)

    async def open(self, url):
        await self.cmd('Page.navigate', {'url': url})
        await self.wait("document.readyState === 'complete' && location.href === %s && !!document.querySelector('#run')"
                        % json.dumps(url), 'the page')
        await asyncio.sleep(1.0)

    async def leave_and_return(self, gone=frozenset()):
        """To another page of the site and back, as Back goes: whether it came back to the page it left, from the
        back/forward cache, and the workers alive while it was away -- once those in `gone` are, or after six seconds:
        a worker whose own workers are solving takes a second or two to end."""
        await self.ev("window.__mark = %s; true" % json.dumps(str(time.time())))
        mark = await self.ev('window.__mark')
        await self.cmd('Page.navigate', {'url': AWAY})
        await self.wait("location.href === %s && document.readyState === 'complete'" % json.dumps(AWAY), 'the other page')
        for _ in range(60):
            await asyncio.sleep(0.1)
            away = await self.workers()
            if not (away & gone):
                break
        hist = (await self.cmd('Page.getNavigationHistory'))['result']
        entry = hist['entries'][hist['currentIndex'] - 1]
        await self.cmd('Page.navigateToHistoryEntry', {'entryId': entry['id']})
        await self.wait("location.href === %s && document.readyState === 'complete'" % json.dumps(entry['url']), 'the way back')
        await asyncio.sleep(1.0)
        same = await self.ev('window.__mark ?? null') == mark
        shown = await self.ev('window.__shows ?? []')
        back = same and bool(shown) and shown[-1] is True
        if not back:
            # Why Chrome did not keep it, as it says (`Page.backForwardCacheNotUsed`).
            why = [e['params'].get('notRestoredExplanations') for e in self.events
                   if e.get('method') == 'Page.backForwardCacheNotUsed']
            print('not kept for Back:', json.dumps(why[-1:])[:600])
        return back, away

    async def run_to_end(self):
        """Run, pressed, and waited for to its end."""
        await self.click("document.querySelector('#run')")
        await self.wait("!!document.querySelector('#run-progress.is-on') || /step/.test(document.querySelector('#status')?.textContent || '')",
                        'the run to start')
        await self.wait(IDLE + " && /step/.test(document.querySelector('#status')?.textContent || '')", 'the run to end', tries=1200)
        await asyncio.sleep(0.5)


async def opened(p, url):
    """The page opened, and the workers it started as it opened -- the one that works out the values at the start --
    apart from those alive before it: what pages left before it keep."""
    prior = await p.workers()
    await p.open(url)
    for _ in range(100):
        mine = await p.workers() - prior
        if mine:
            break
        await asyncio.sleep(0.1)
    p.check(bool(mine), 'the page started no worker of the values at the start as it opened')
    return prior, mine


def let_go(p, label, prior, mine, before, alive):
    """Of the page's workers alive before it was left, only the one of the values at the start is in `alive`."""
    held = before - prior - mine
    p.check(not (held & alive), '%s: %d of the %d workers that held runs were alive' % (label, len(held & alive), len(held)))
    p.check(mine <= alive, '%s: the worker of the values at the start was ended too' % label)


async def pick_one(p):
    """A series not drawn yet, picked among every series the chart's finder lists: its name."""
    await p.ev("document.querySelector('#pick-drawer').hidden && document.querySelector('button.pick-find').click(), true")
    pick = "document.querySelector('button.pick[aria-pressed=\"false\"]')"
    await p.wait('!!' + pick, 'a series to pick')
    picked = await p.ev(pick + '.textContent')
    await p.ev(pick + '.click(), true')
    await asyncio.sleep(0.5)
    return picked


async def runs_let_go(p):
    prior, mine = await opened(p, PAGE)
    await p.run_to_end()
    await p.tab('chart')
    legend, status, steps, before = await p.ev(LEGEND), await p.ev(STATUS), await p.ev(STEPS), await p.workers()
    held = before - prior - mine
    p.check(len(held) >= 1, 'the run is not held by a worker of the page\'s: %d' % len(held))

    came, away = await p.leave_and_return(gone=held)
    p.check(came, 'gone back to, the page was not the one left (not kept for Back?)')
    let_go(p, 'away', prior, mine, before, away)
    let_go(p, 'back', prior, mine, before, await p.workers())
    said = await p.ev(NOTICE)
    p.check(said == LET_GO, 'what the page said on coming back: %r' % said)
    p.check(await p.ev(LEGEND) == legend, 'what was drawn changed: %r' % await p.ev(LEGEND))
    p.check(await p.ev(STATUS) == status, 'the status line changed: %r' % await p.ev(STATUS))
    # A series not drawn before, asked of the run on show alone: refused, with why.
    picked = await pick_one(p)
    said = await p.ev(NOTICE)
    p.check(said == REFUSED, 'a series not drawn, picked: %r' % said)

    # Left again with nothing run since: nothing to let go of, and nothing said.
    await p.ev("document.querySelector('#flash').hidden = true, true")
    came, again = await p.leave_and_return()
    p.check(came, 'left a second time, the page was not the one left')
    said = await p.ev(NOTICE)
    p.check(said == '', 'left with nothing held, the page said %r' % said)
    p.check(mine <= again, 'left with nothing held, the worker of the values at the start was ended')

    # A second scenario run beside the selected one, in a worker of its own, pressed as the other tests press the
    # panel's buttons -- at this size something lies over it -- and Run: the same steps, and the series picked drawn.
    chip = "document.querySelector('.sb-scenarios .search-chip:not(.is-fixed)')"
    await p.tab('build')
    await p.wait('!!' + chip, 'the scenario chips')
    beside_name = await p.ev(chip + '.textContent')
    await p.ev(chip + '.click(), true')
    await p.run_to_end()
    await p.wait("%s.some((s) => s.includes(%s))" % (LEGEND, json.dumps(beside_name)), 'the scenario beside', tries=300)
    redone = await p.ev(STEPS)
    p.check(steps and redone == steps, 'run again, its steps are not the run before\'s: %r against %r' % (redone, steps))
    p.check(any(picked in s for s in await p.ev(LEGEND)), 'the series picked is not drawn after the run: %r' % picked)

    # The run kept beside as well, in a worker of its own -- Run beside > Keep this run, from the chart's menu -- and
    # the page left once more: they go too, and the page says how a run beside comes back.
    await p.tab('chart')
    await p.click("document.querySelector('#chart-shell')", button='right')
    await p.menu('Run beside')
    await p.menu('Keep this run')
    await p.wait("(%s).startsWith('Kept as')" % NOTICE, 'the run kept', tries=300)
    await asyncio.sleep(0.5)
    before = await p.workers()
    held = before - prior - mine
    p.check(len(held) >= 3, 'the page, the scenario beside and the run kept: %d workers' % len(held))
    came, away = await p.leave_and_return(gone=held)
    p.check(came, 'left with a scenario and a run kept, the page was not the one left')
    let_go(p, 'away with a scenario and a run kept', prior, mine, before, away)
    said = await p.ev(NOTICE)
    p.check(said == LET_GO + BESIDE, 'what the page said on coming back with a run kept: %r' % said)
    # Asked of the run on show, the scenario and then the run beside, the last saying both.
    await pick_one(p)
    said = await p.ev(NOTICE)
    p.check(said == REFUSED + ' A run beside it comes back when it is kept or opened again.',
            'a series not drawn, picked with a run kept: %r' % said)


async def run_going(p):
    prior, mine = await opened(p, FARFIELD)
    await p.apply("m.parameters.find((q) => q.name === 'leach_rate').pdf = %s" % json.dumps(LEACH))
    # A sample of two hundred, from the panel's Probabilistic... and its dialog, left once it is going.
    await p.ev("document.querySelector('.sb-prob').click()")
    await p.wait("!!document.querySelector('dialog.modal[open] .prob-summary')", 'the Probabilistic dialog')
    realisations = ("[...document.querySelectorAll('dialog.modal[open] .pdf-row')]"
                    ".find((r) => r.querySelector('label')?.textContent === 'Realisations').querySelector('input')")
    await p.type_into(realisations, '200')
    await p.press('Run')
    await p.wait("!!document.querySelector('#run-progress.is-on')", 'the sample to start')
    await asyncio.sleep(1.5)
    before = await p.workers()
    p.check(len(before - prior - mine) >= 2, 'the sample is not solved by workers of its own beside the page\'s: %d'
            % len(before - prior - mine))
    came, away = await p.leave_and_return(gone=before - prior - mine)
    p.check(came, 'left while the sample went, the page was not the one left')
    going = await p.ev('window.__goingAtHide')
    p.check(going and going[-1] is True, 'the sample had ended before the page was left: %r' % going)
    let_go(p, 'away while the sample went', prior, mine, before, away)
    p.check(await p.ev(IDLE), 'back, the page is still running')
    said = await p.ev(NOTICE)
    p.check(said == LET_GO, 'what the page said on coming back: %r' % said)
    await p.run_to_end()
    p.check('step' in await p.ev(STATUS), 'Run did not run the model again')


async def main():
    version = json.load(urllib.request.urlopen('http://127.0.0.1:%d/json/version' % CDP))
    async with websockets.connect(version['webSocketDebuggerUrl'], max_size=200 * 1024 * 1024) as ws:
        p = Page(ws)
        # A context of its own, whose cache is empty: the page as it is on the disk now, whatever this Chrome has loaded before;
        # rather than the cache switched off, which is no setting of the page's.
        own = (await p.cmd('Target.createBrowserContext', {'disposeOnDetach': True}, session=False))['result']['browserContextId']
        target = (await p.cmd('Target.createTarget', {'url': 'about:blank', 'newWindow': True, 'browserContextId': own}, session=False))['result']['targetId']
        p.session = (await p.cmd('Target.attachToTarget', {'targetId': target, 'flatten': True},
                                 session=False))['result']['sessionId']
        await p.cmd('Page.enable')
        await p.cmd('Network.enable')
        await p.cmd('Page.addScriptToEvaluateOnNewDocument', {'source': PRELUDE})
        await p.cmd('Emulation.setDeviceMetricsOverride', {'width': 1500, 'height': 950, 'deviceScaleFactor': 1, 'mobile': False})
        try:
            for step in (runs_let_go, run_going):
                p.events = []
                try:
                    await step(p)
                except AssertionError as e:
                    p.failures.append('%s: %s' % (step.__name__, e))
                errors = await p.ev('window.__errors')
                p.check(not errors, '%s: the page raised %r' % (step.__name__, errors))
        finally:
            await p.cmd('Target.disposeBrowserContext', {'browserContextId': own}, session=False)
    total = p.passed + len(p.failures)
    for f in p.failures:
        print('FAIL', f)
    print('%d/%d checks passed' % (p.passed, total))
    return 0 if not p.failures else 1


sys.exit(asyncio.run(main()))
