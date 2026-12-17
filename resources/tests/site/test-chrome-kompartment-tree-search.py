"""Kompartment's block tree folding a search's answer, with folds of its own.

A search opens every sub-system and group that holds a match. They fold as the
tree's do, and the answer's folds are kept apart from the tree's
(`searchShut` beside `open` in kompartment/src/ui/tree.js; see
kompartment/INTERNALS.md, *The panel beside it*).

Checked with real clicks and keys, on a model of four sub-systems, one inside
another, a group and a block at the top:
  - a search for `Kd` opens everything that holds a match;
  - a sub-system's arrow and a group's shut them in the answer, and their rows
    say so; narrowed (`Kd_`) and widened back, they stay shut;
  - Collapse shuts the whole answer down to its top row, and Expand all opens
    it, each saying so in its title;
  - left and right on a row shut and open it in the answer, and each key is the
    page's to take;
  - a block clicked on the diagram behind a fold shut in the answer opens the
    fold, and its row is selected;
  - Clear brings back the tree folded as it was before the search, with what
    the clicks in it opened;
  - with no search, a click on a shut sub-system's name opens its row as well
    as showing it on the diagram;
  - and that the page raised nothing and the browser opened no page of its own.

Serve the repository and start headless Chrome (the recipe is in README.md),
by default on ports 8765 and 9222; SITE_HTTP_PORT and SITE_CDP_PORT choose
others. Exit status is 0 when every check passes.
"""
import asyncio, json, os, sys, urllib.request
import websockets

HTTP = int(os.environ.get('SITE_HTTP_PORT', '8765'))
CDP = int(os.environ.get('SITE_CDP_PORT', '9222'))
PAGE = 'http://127.0.0.1:%d/kompartment/index.html?model=four-compartment.json' % HTTP

ERRORS = """window.__errors = [];
addEventListener('error', e => window.__errors.push(String(e.message)));
addEventListener('unhandledrejection', e => window.__errors.push('rejected: ' + e.reason));
window.__keys = [];
addEventListener('keydown', (e) => {
  if (!['ArrowLeft', 'ArrowRight', 'Enter', 'Escape', 'Delete'].includes(e.key)) return;
  const sent = { key: e.key, on: e.target.dataset?.key ?? e.target.tagName, taken: null };
  window.__keys.push(sent);
  setTimeout(() => { sent.taken = e.defaultPrevented; }, 0);
}, true);"""

SIM = {'start_time': 0, 'end_time': 10, 'rtol': 1e-6, 'abstol': 1e-9}

MODEL = {
    'name': 'Folds', 'simulation': SIM,
    'systems': ['NearField', 'NearField.Waste', 'Geosphere', 'Biosphere', 'Empty'],
    'groups': [{'name': 'Wells', 'system': 'Biosphere'}],
    'parameters': [
        {'name': 'Kd', 'system': 'NearField.Waste', 'value': 1},
        {'name': 'Kd_buffer', 'system': 'NearField', 'value': 1},
        {'name': 'Kd_rock', 'system': 'Geosphere', 'value': 1},
        {'name': 'Kd_soil', 'system': 'Biosphere', 'value': 1, 'group': 'Wells'},
        {'name': 'porosity', 'system': 'Biosphere', 'value': 0.3},
        {'name': 'Kd_top', 'value': 1},
    ],
    'compartments': [
        {'name': 'Water', 'system': 'NearField.Waste', 'initial': 0},
        {'name': 'Rock', 'system': 'Geosphere', 'initial': 0},
        {'name': 'Soil', 'system': 'Biosphere', 'initial': 0},
    ],
    'layout': {
        'NearField.Waste.Kd': {'x': 100, 'y': 100},
        'NearField.Waste.Water': {'x': 400, 'y': 100},
    },
    # Parameters drawn on the diagram, so the one the search finds there can be clicked.
    'view': {'show_parameters': True},
}

ANSWER = ['', 'Biosphere', 'group:Biosphere.Wells', 'b:Biosphere.Kd_soil', 'Geosphere', 'b:Geosphere.Kd_rock',
          'NearField', 'NearField.Waste', 'b:NearField.Waste.Kd', 'b:NearField.Kd_buffer', 'b:Kd_top']
SHUT_TWO = ['', 'Biosphere', 'group:Biosphere.Wells', 'Geosphere', 'b:Geosphere.Kd_rock', 'NearField', 'b:Kd_top']
TREE_BEFORE = ['', 'Biosphere', 'Empty', 'Geosphere', 'b:Geosphere.Kd_rock', 'b:Geosphere.Rock', 'NearField', 'b:Kd_top']

KEYS = {'ArrowLeft': 37, 'ArrowRight': 39}


async def main():
    version = json.load(urllib.request.urlopen('http://127.0.0.1:%d/json/version' % CDP))
    async with websockets.connect(version['webSocketDebuggerUrl'], max_size=100 * 1024 * 1024) as bws:
        counter = [0]

        async def cmd(method, params=None, session=None):
            counter[0] += 1
            mid = counter[0]
            message = {'id': mid, 'method': method, 'params': params or {}}
            if session:
                message['sessionId'] = session
            await bws.send(json.dumps(message))
            while True:
                reply = json.loads(await bws.recv())
                if reply.get('id') == mid:
                    return reply

        async def ev(expression):
            reply = await cmd('Runtime.evaluate', {'expression': expression, 'awaitPromise': True,
                                                   'returnByValue': True, 'timeout': 30000}, session)
            result = reply.get('result', {})
            if 'exceptionDetails' in result:
                raise AssertionError('page threw: ' + json.dumps(result['exceptionDetails'])[:300])
            return result.get('result', {}).get('value')

        async def mouse(kind, x, y, buttons=0, clicks=1):
            await cmd('Input.dispatchMouseEvent', {'type': kind, 'x': x, 'y': y,
                      'button': 'left' if kind != 'mouseMoved' else 'none',
                      'buttons': buttons, 'clickCount': clicks}, session)

        async def click(expression):
            xy = await ev("""(() => { const e = %s; if (!e) return null; e.scrollIntoView({ block: 'nearest' });
              const b = e.getBoundingClientRect(); return [b.x + b.width / 2, b.y + b.height / 2]; })()""" % expression)
            if not xy:
                raise AssertionError('nothing to click: ' + expression[:100])
            await mouse('mouseMoved', *xy)
            await mouse('mousePressed', *xy, 1)
            await mouse('mouseReleased', *xy, 0)
            await asyncio.sleep(0.35)

        async def key(name):
            base = {'key': name, 'code': name, 'windowsVirtualKeyCode': KEYS[name], 'nativeVirtualKeyCode': KEYS[name]}
            await cmd('Input.dispatchKeyEvent', dict(base, type='rawKeyDown'), session)
            await cmd('Input.dispatchKeyEvent', dict(base, type='keyUp'), session)
            await asyncio.sleep(0.25)

        row = lambda k: "document.querySelector('#blocklist [data-key=%s]')" % json.dumps(k)
        arrow = lambda k: "document.querySelector('#blocklist [data-key=%s] .twisty')" % json.dumps(k)
        name = lambda k: "document.querySelector('#blocklist [data-key=%s] .tname')" % json.dumps(k)
        tool = lambda label: "[...document.querySelectorAll('.tree-tools button')].find((b) => b.textContent === %s)" % json.dumps(label)

        async def keys():
            return await ev("[...document.querySelectorAll('#blocklist .tree > [data-key]')].map((r) => r.dataset.key)")

        async def expanded(k):
            return await ev("%s?.getAttribute('aria-expanded') ?? null" % row(k))

        async def tab(t):
            await ev("document.querySelector('.tab[data-tab=\"%s\"]').click()" % t)
            await asyncio.sleep(0.4)

        async def search(text):
            """Types over what the search box holds, as a person does."""
            await ev("(() => { const i = document.querySelector('#search-name'); i.focus(); i.select(); })()")
            await cmd('Input.insertText', {'text': text}, session)
            await asyncio.sleep(0.4)

        failures = []
        passed = [0]

        def check(condition, message):
            if condition:
                passed[0] += 1
            else:
                failures.append(message)

        target = (await cmd('Target.createTarget', {'url': 'about:blank'}))['result']['targetId']
        session = (await cmd('Target.attachToTarget', {'targetId': target, 'flatten': True}))['result']['sessionId']
        await cmd('Page.enable', {}, session)
        await cmd('Network.enable', {}, session)
        await cmd('Network.setCacheDisabled', {'cacheDisabled': True}, session)
        await cmd('Emulation.setEmulatedMedia', {'features': [{'name': 'prefers-color-scheme', 'value': 'light'}]}, session)
        await cmd('Page.addScriptToEvaluateOnNewDocument', {'source': ERRORS}, session)
        await cmd('Emulation.setDeviceMetricsOverride', {'width': 1500, 'height': 950, 'deviceScaleFactor': 1, 'mobile': False}, session)
        await cmd('Page.navigate', {'url': PAGE}, session)
        for _ in range(100):
            await asyncio.sleep(0.15)
            try:
                if await ev("!!document.querySelector('#json') && document.querySelectorAll('.graph-nodes .gnode').length > 1"):
                    break
            except AssertionError:
                pass

        async def steps():
            # The model, through the JSON tab.
            await tab('model')
            await ev("""(() => { const t = document.querySelector('#json');
              t.value = %s; t.dispatchEvent(new Event('input', { bubbles: true })); })()""" % json.dumps(json.dumps(MODEL)))
            for _ in range(50):
                await asyncio.sleep(0.1)
                if await ev("!document.querySelector('#apply').disabled"):
                    break
            else:
                raise AssertionError('Apply stayed off: %s' % await ev("document.querySelector('#json-check').textContent"))
            await ev("document.querySelector('#apply').click()")
            await asyncio.sleep(0.8)
            await tab('build')

            # The tree, with one sub-system opened by hand.
            await click(arrow('Geosphere'))
            check(await keys() == TREE_BEFORE, 'the tree before the search: %s' % await keys())

            # --- a search opens everything holding a match, and its folds fold ------------------
            await search('Kd')
            check(await keys() == ANSWER, 'the search did not open everything holding a match: %s' % await keys())
            await click(arrow('NearField'))
            await click(arrow('group:Biosphere.Wells'))
            check(await keys() == SHUT_TWO, 'the arrows did not shut a sub-system and a group in the answer: %s' % await keys())
            check(await expanded('NearField') == 'false' and await expanded('group:Biosphere.Wells') == 'false'
                  and await expanded('Geosphere') == 'true', 'the rows do not say which are shut')

            # Narrowed and widened back, the search finds nothing new in either: both stay shut.
            await search('Kd_')
            check(await keys() == ['', 'Biosphere', 'group:Biosphere.Wells', 'Geosphere', 'b:Geosphere.Kd_rock', 'NearField',
                                   'b:Kd_top'], 'narrowed, a shut fold opened: %s' % await keys())
            await search('Kd')
            check(await keys() == SHUT_TWO, 'widened back, a shut fold opened: %s' % await keys())

            # --- Collapse and Expand all fold the answer ----------------------------------------
            titles = await ev("[%s.title, %s.title]" % (tool('Expand all'), tool('Collapse')))
            check(titles == ['Open every sub-system holding a match', 'Close every sub-system holding a match'],
                  'the buttons\' titles: %s' % titles)
            await click(tool('Collapse'))
            check(await keys() == [''], 'Collapse did not shut the answer: %s' % await keys())
            await click(tool('Expand all'))
            check(await keys() == ANSWER, 'Expand all did not open the answer: %s' % await keys())

            # --- the keys: left shuts, right opens ----------------------------------------------
            # The click shows the sub-system on the diagram and leaves the keyboard on its row.
            await click(name('NearField'))
            await key('ArrowLeft')
            left = await keys()
            await key('ArrowRight')
            check(left == ['', 'Biosphere', 'group:Biosphere.Wells', 'b:Biosphere.Kd_soil', 'Geosphere', 'b:Geosphere.Kd_rock',
                           'NearField', 'b:Kd_top'] and await keys() == ANSWER,
                  'left and right on a row did not shut and open it: %s, then %s' % (left, await keys()))

            # --- a block clicked on the diagram behind a shut fold ------------------------------
            await click(name('NearField.Waste'))
            await ev("document.querySelector('.canvas-bar button[aria-label=\"Fit to view\"]')?.click(), true")
            await asyncio.sleep(0.3)
            await click(arrow('NearField'))
            check('b:NearField.Waste.Kd' not in await keys(), 'the fold did not shut: %s' % await keys())
            await click("document.querySelector('.graph-nodes .gnode[data-name=\"NearField.Waste.Kd\"] .gnode-body')")
            chosen = await ev("%s?.classList.contains('is-selected') ?? null" % row('b:NearField.Waste.Kd'))
            check(chosen is True and await keys() == ANSWER,
                  'a block clicked on the diagram behind a shut fold: selected %s, rows %s' % (chosen, await keys()))

            # --- Clear: the tree folded as it was, with what the clicks opened in it ------------
            await click("document.querySelector('#search .search-clear')")
            check(await keys() == ['', 'Biosphere', 'Empty', 'Geosphere', 'b:Geosphere.Kd_rock', 'b:Geosphere.Rock', 'NearField',
                                   'NearField.Waste', 'b:NearField.Waste.Kd', 'b:NearField.Waste.Water', 'b:NearField.Kd_buffer',
                                   'b:Kd_top'], 'cleared, the tree is not as it was: %s' % await keys())
            titles = await ev("[%s.title, %s.title]" % (tool('Expand all'), tool('Collapse')))
            check(titles == ['Open every sub-system', 'Close every sub-system'], 'the buttons\' titles after a clear: %s' % titles)

            # --- no search: a click on a shut sub-system's name opens its row -------------------
            await click(tool('Collapse'))
            await click(arrow(''))
            shut = await keys()
            await click(name('Geosphere'))
            current = await ev("document.querySelector('#blocklist .trow.is-current')?.dataset.key ?? null")
            check(shut == ['', 'Biosphere', 'Empty', 'Geosphere', 'NearField', 'b:Kd_top']
                  and await keys() == ['', 'Biosphere', 'Empty', 'Geosphere', 'b:Geosphere.Kd_rock', 'b:Geosphere.Rock',
                                       'NearField', 'b:Kd_top'] and current == 'Geosphere',
                  'a click on a shut sub-system\'s name: %s, then %s, on the diagram %s' % (shut, await keys(), current))

            # Every key sent was the page's to take, and the browser opened no page of its own.
            sent = await ev('window.__keys')
            left_over = [k for k in sent if not k['taken']]
            pages = [t['url'] for t in (await cmd('Target.getTargets'))['result']['targetInfos']
                     if t['url'].startswith('chrome://settings')]
            check(len(sent) >= 2 and not left_over and not pages,
                  'keys the page did not take: %s; the browser opened %s' % (left_over, pages))
            errors = await ev('window.__errors')
            check(not errors, 'the page raised: %s' % errors)

        try:
            await steps()
        except Exception as error:  # noqa: BLE001
            failures.append('the test stopped: %s: %s' % (type(error).__name__, error))
        await cmd('Target.closeTarget', {'targetId': target})
        total = passed[0] + len(failures)
        for f in failures:
            print('FAIL', f)
        print('%d/%d checks passed' % (passed[0], total))
        return 1 if failures else 0


sys.exit(asyncio.run(main()))
