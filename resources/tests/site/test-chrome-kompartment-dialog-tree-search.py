"""Kompartment's import dialog and the two trees of a choice, folding a search's answer.

The left panel's tree, the import dialog's and the two trees a choice is made in
(the endpoints, Save…'s lists, the inputs of an analysis) open everything holding
a match while a search is on, and fold that answer with folds of its own: one
shut stays shut while the search finds nothing new in it, and opens once it does
(`openInAnswer` in kompartment/src/ui/parts.js; see kompartment/INTERNALS.md).

Checked with real clicks and keys. In the import dialog, on a file of four
sub-systems, one inside another, and a block at the top:
  - a search for `Kd` opens every sub-system holding a match, and their arrows say so;
  - a sub-system's arrow shuts it in the answer; narrowed (`Kd_`) and widened back
    it stays shut, and its tick still takes the matches folded away in it;
  - a search that finds something new in it opens it, and it stays open;
  - clearing the search brings back the tree folded as it was.
In the endpoint picker, on a model of the same shape:
  - a search opens everything holding a match; an arrow shuts a sub-system in the
    answer, and narrowed and widened back it stays shut;
  - the right-click menu's Collapse all and Expand all fold the answer;
  - left and right on a row shut and open it, each key the page's to take;
  - a block moved into a fold shut in the other tree's answer opens it there;
  - clearing the search brings back the tree folded as it was;
  - and the page raised nothing and the browser opened no page of its own.

Serve the repository and start headless Chrome (the recipe is in README.md),
by default on ports 8765 and 9222; SITE_HTTP_PORT and SITE_CDP_PORT choose
others. Exit status is 0 when every check passes.
"""
import asyncio, json, os, shutil, sys, tempfile, urllib.request
import websockets

HTTP = int(os.environ.get('SITE_HTTP_PORT', '8765'))
CDP = int(os.environ.get('SITE_CDP_PORT', '9222'))
PAGE = 'http://127.0.0.1:%d/kompartment/index.html?model=four-compartment.json' % HTTP

ERRORS = """window.__errors = [];
addEventListener('error', e => window.__errors.push(String(e.message)));
addEventListener('unhandledrejection', e => window.__errors.push('rejected: ' + e.reason));
window.__keys = [];
addEventListener('keydown', (e) => {
  if (!['ArrowLeft', 'ArrowRight'].includes(e.key)) return;
  const sent = { key: e.key, taken: null };
  window.__keys.push(sent);
  setTimeout(() => { sent.taken = e.defaultPrevented; }, 0);
}, true);"""

SIM = {'start_time': 0, 'end_time': 10, 'output_points': 5, 'spacing': 'linear', 'rtol': 1e-6, 'abstol': 1e-9}

# The model the app holds: a parameter with a spread, so that Probabilistic… is
# offered and its endpoint picker can be opened, and compartments to choose.
TARGET = {
    'name': 'Endpoints', 'simulation': SIM,
    'systems': ['NearField', 'NearField.Waste', 'Geosphere', 'Biosphere'],
    'parameters': [{'name': 'k', 'value': 0.1, 'pdf': {'kind': 'unif', 'params': {'min': 0.05, 'max': 0.2},
                                                      'values': None, 'trmin': None, 'trmax': None,
                                                      'inorder': True, 'pos': 0}}],
    'compartments': [
        {'name': 'Pore_water', 'system': 'NearField.Waste', 'initial': 1},
        {'name': 'Buffer_water', 'system': 'NearField', 'initial': 0},
        {'name': 'Rock_water', 'system': 'Geosphere', 'initial': 0},
        {'name': 'Soil_water', 'system': 'Biosphere', 'initial': 0},
        {'name': 'Well_water', 'system': 'Biosphere', 'initial': 0},
        {'name': 'Lake', 'initial': 0},
    ],
}

# The file blocks are imported from: nine blocks, all offered ticked.
SOURCE = {
    'name': 'Donor', 'simulation': SIM,
    'systems': ['NearField', 'NearField.Waste', 'Geosphere', 'Biosphere'],
    'parameters': [
        {'name': 'Kd', 'system': 'NearField.Waste', 'value': 1},
        {'name': 'Kd_buffer', 'system': 'NearField', 'value': 1},
        {'name': 'Kd_rock', 'system': 'Geosphere', 'value': 1},
        {'name': 'Kd_soil', 'system': 'Biosphere', 'value': 1},
        {'name': 'porosity', 'system': 'Biosphere', 'value': 0.3},
        {'name': 'Kd_top', 'value': 1},
    ],
    'compartments': [
        {'name': 'Water', 'system': 'NearField.Waste', 'initial': 0},
        {'name': 'Rock', 'system': 'Geosphere', 'initial': 0},
        {'name': 'Soil', 'system': 'Biosphere', 'initial': 0},
    ],
}

IMP_BEFORE = ['s:Biosphere', 's:Geosphere', 'b:Geosphere.Kd_rock', 'b:Geosphere.Rock', 's:NearField', 'b:Kd_top']
IMP_ANSWER = ['s:Biosphere', 'b:Biosphere.Kd_soil', 's:Geosphere', 'b:Geosphere.Kd_rock', 's:NearField',
              's:NearField.Waste', 'b:NearField.Waste.Kd', 'b:NearField.Kd_buffer', 'b:Kd_top']
IMP_SHUT = ['s:Biosphere', 'b:Biosphere.Kd_soil', 's:Geosphere', 'b:Geosphere.Kd_rock', 's:NearField', 'b:Kd_top']

EP_BEFORE = ['s:Biosphere', 's:Geosphere', 'i:Geosphere.Rock_water', 's:NearField', 'i:Lake']
EP_ANSWER = ['s:Biosphere', 'i:Biosphere.Soil_water', 'i:Biosphere.Well_water', 's:Geosphere', 'i:Geosphere.Rock_water',
             's:NearField', 's:NearField.Waste', 'i:NearField.Waste.Pore_water', 'i:NearField.Buffer_water']
EP_SHUT = ['s:Biosphere', 'i:Biosphere.Soil_water', 'i:Biosphere.Well_water', 's:Geosphere', 'i:Geosphere.Rock_water',
           's:NearField']

KEYS = {'ArrowLeft': 37, 'ArrowRight': 39, 'Backspace': 8}


async def main():
    folder = tempfile.mkdtemp(prefix='kompartment-dialog-trees-')
    source = os.path.join(folder, 'donor.json')
    with open(source, 'w') as f:
        json.dump(SOURCE, f)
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

        async def until(expression, what, tries=100, pause=0.1):
            for _ in range(tries):
                value = await ev(expression)
                if value:
                    return value
                await asyncio.sleep(pause)
            raise AssertionError('waited in vain for ' + what)

        async def mouse(kind, x, y, button='left', buttons=0, clicks=1):
            await cmd('Input.dispatchMouseEvent', {'type': kind, 'x': x, 'y': y,
                      'button': button if kind != 'mouseMoved' else 'none',
                      'buttons': buttons, 'clickCount': clicks}, session)

        async def place(expression):
            xy = await ev("""(() => { const e = %s; if (!e) return null; e.scrollIntoView({ block: 'nearest' });
              const b = e.getBoundingClientRect(); return [b.x + b.width / 2, b.y + b.height / 2]; })()""" % expression)
            if not xy:
                raise AssertionError('nothing to click: ' + expression[:120])
            return xy

        async def click(expression, clicks=1):
            xy = await place(expression)
            await mouse('mouseMoved', *xy)
            for n in range(1, clicks + 1):
                await mouse('mousePressed', *xy, 'left', 1, n)
                await mouse('mouseReleased', *xy, 'left', 0, n)
            await asyncio.sleep(0.35)

        async def right_click(expression):
            xy = await place(expression)
            await mouse('mouseMoved', *xy)
            await mouse('mousePressed', *xy, 'right', 2)
            await mouse('mouseReleased', *xy, 'right', 0)
            await asyncio.sleep(0.35)

        async def key(name):
            base = {'key': name, 'code': name, 'windowsVirtualKeyCode': KEYS[name], 'nativeVirtualKeyCode': KEYS[name]}
            await cmd('Input.dispatchKeyEvent', dict(base, type='rawKeyDown'), session)
            await cmd('Input.dispatchKeyEvent', dict(base, type='keyUp'), session)
            await asyncio.sleep(0.3)

        async def type_over(field, text):
            """Types over what a search box holds, as a person does; nothing typed empties it."""
            await ev("(() => { const i = %s; i.focus(); i.select(); })()" % field)
            if text:
                await cmd('Input.insertText', {'text': text}, session)
            else:
                await key('Backspace')
            await asyncio.sleep(0.45)

        async def press(text):
            ok = await ev("""(() => { const b = [...document.querySelectorAll('dialog.modal[open] button')]
              .find((x) => x.textContent.trim().startsWith(%s) && !x.disabled);
              if (!b) return false; b.click(); return true; })()""" % json.dumps(text))
            if not ok:
                raise AssertionError('no button %r in an open dialog' % text)
            await asyncio.sleep(0.5)

        async def tab(t):
            await ev("document.querySelector('.tab[data-tab=\"%s\"]').click()" % t)
            await asyncio.sleep(0.4)

        failures = []
        passed = [0]

        def check(condition, message):
            if condition:
                passed[0] += 1
            else:
                failures.append(message)

        # --- the import dialog's tree -------------------------------------------------------
        IMP = "document.querySelector('dialog.modal[open] .imp-tree')"
        imp_row = lambda k: ("[...%s.querySelectorAll(':scope > .imp-row')].find((r) => r.title.split(' — ')[0] === %s)"
                             % (IMP, json.dumps(k.split(':', 1)[1])))
        imp_arrow = lambda k: "%s?.querySelector('.imp-twisty')" % imp_row(k)
        IMP_SEARCH = "document.querySelector('dialog.modal[open] .imp-pick .search-input')"

        async def imp_rows():
            return await ev("""[...%s.querySelectorAll(':scope > .imp-row')].map((r) =>
              (r.classList.contains('imp-row-system') ? 's:' : 'b:') + r.title.split(' — ')[0])""" % IMP)

        async def imp_open(k):
            return await ev("%s?.getAttribute('aria-expanded') ?? null" % imp_arrow(k))

        # --- the endpoint picker's two trees ------------------------------------------------
        SIDE = lambda s: "document.querySelectorAll('dialog.modal[open] .dual-side')[%d]" % s
        TREE = lambda s: "%s.querySelector('.dual-tree')" % SIDE(s)
        FIND = lambda s: "%s.querySelector('.dual-search')" % SIDE(s)
        ep_row = lambda s, k: ("[...%s.querySelectorAll('.trow')].find((r) => r.dataset.node.replaceAll('\\u0000', ':') === %s)"
                               % (TREE(s), json.dumps(k)))
        ep_arrow = lambda s, k: "%s?.querySelector('.twisty')" % ep_row(s, k)
        ep_name = lambda s, k: "%s?.querySelector('.tname')" % ep_row(s, k)

        async def ep_rows(s):
            return await ev("[...%s.querySelectorAll('.trow')].map((r) => r.dataset.node.replaceAll('\\u0000', ':'))"
                            % TREE(s))

        async def menu(label):
            ok = await ev("""(() => { const b = [...document.querySelectorAll('.menu-layer .menu-item')]
              .find((x) => x.textContent.includes(%s) && !x.disabled);
              if (!b) return false; b.click(); return true; })()""" % json.dumps(label))
            if not ok:
                raise AssertionError('no menu item %r' % label)
            await asyncio.sleep(0.35)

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
              t.value = %s; t.dispatchEvent(new Event('input', { bubbles: true })); })()""" % json.dumps(json.dumps(TARGET)))
            for _ in range(50):
                await asyncio.sleep(0.1)
                if await ev("!document.querySelector('#apply').disabled"):
                    break
            else:
                raise AssertionError('Apply stayed off: %s' % await ev("document.querySelector('#json-check').textContent"))
            await ev("document.querySelector('#apply').click()")
            await asyncio.sleep(0.8)
            await tab('build')

            # === the import dialog ===============================================================
            await ev("document.querySelector('#import').click()")
            await until("!!document.querySelector('#file-picker')", 'the file picker')
            picker = (await cmd('Runtime.evaluate', {'expression': "document.querySelector('#file-picker')"}, session))
            await cmd('DOM.setFileInputFiles', {'files': [source], 'objectId': picker['result']['result']['objectId']}, session)
            await until("[...document.querySelectorAll('dialog.modal[open] button')].some((b) => b.textContent.startsWith('Import blocks'))",
                        'the chooser')
            await press('Import blocks')
            await until("!!%s" % IMP, 'the import dialog')

            # The tree, with one sub-system opened by hand.
            await click(imp_arrow('s:Geosphere'))
            check(await imp_rows() == IMP_BEFORE, 'the import dialog before the search: %s' % await imp_rows())

            # A search opens every sub-system holding a match, and the arrows say so.
            await type_over(IMP_SEARCH, 'Kd')
            check(await imp_rows() == IMP_ANSWER, 'the search did not open everything holding a match: %s' % await imp_rows())
            check(await imp_open('s:NearField') == 'true' and await imp_open('s:Biosphere') == 'true',
                  'the arrows do not say the answer is open: %s, %s' % (await imp_open('s:NearField'), await imp_open('s:Biosphere')))

            # An arrow shuts it in the answer; narrowed and widened back, it stays shut.
            await click(imp_arrow('s:NearField'))
            check(await imp_rows() == IMP_SHUT and await imp_open('s:NearField') == 'false',
                  'the arrow did not shut a sub-system in the answer: %s' % await imp_rows())
            await type_over(IMP_SEARCH, 'Kd_')
            check(await imp_rows() == ['s:Biosphere', 'b:Biosphere.Kd_soil', 's:Geosphere', 'b:Geosphere.Kd_rock', 's:NearField',
                                       'b:Kd_top'], 'narrowed, the fold opened: %s' % await imp_rows())
            await type_over(IMP_SEARCH, 'Kd')
            check(await imp_rows() == IMP_SHUT, 'widened back, the fold opened: %s' % await imp_rows())

            # Shut, its tick still takes the two matches folded away in it.
            said = await ev("%s.title" % imp_row('s:NearField'))
            before = await ev("[...document.querySelectorAll('dialog.modal[open] .imp-foot button')].pop().textContent")
            await click(imp_row('s:NearField'))
            after = await ev("[...document.querySelectorAll('dialog.modal[open] .imp-foot button')].pop().textContent")
            check(said == 'NearField — the tick takes the 2 blocks the filter leaves in it, shown or folded away'
                  and before == 'Import 9 blocks' and after == 'Import 7 blocks' and await imp_rows() == IMP_SHUT,
                  'the tick of a shut sub-system: %r; %r, then %r; rows %s' % (said, before, after, await imp_rows()))

            # A search that finds something new in it opens it, and it stays open.
            await type_over(IMP_SEARCH, 'Waste')
            check(await imp_rows() == ['s:NearField', 's:NearField.Waste', 'b:NearField.Waste.Kd', 'b:NearField.Waste.Water'],
                  'a search that found something new did not open the fold: %s' % await imp_rows())
            await type_over(IMP_SEARCH, 'Kd')
            check(await imp_rows() == IMP_ANSWER, 'opened by a new match, the fold shut again: %s' % await imp_rows())

            # Cleared, the tree is folded as it was.
            await type_over(IMP_SEARCH, '')
            check(await imp_rows() == IMP_BEFORE, 'cleared, the import dialog\'s tree is not as it was: %s' % await imp_rows())
            await press('Cancel')
            await until("!document.querySelector('dialog.modal[open]')", 'the import dialog to close')

            # === the endpoint picker ==============================================================
            # Probabilistic… is in the panel's settings, which the tree covers: pressed by
            # script, as the datafile test presses it. The trees are what is clicked.
            await until("!!document.querySelector('.sb-prob')", 'the Probabilistic button')
            await ev("document.querySelector('.sb-prob').click()")
            await until("!!document.querySelector('dialog.modal[open] .prob-endpoints')", 'the probabilistic dialog')
            await click("document.querySelector('dialog.modal[open] .prob-endpoints')")
            await until("document.querySelectorAll('dialog.modal[open] .dual-side').length === 2", 'the endpoint picker')

            await click(ep_arrow(0, 's:Geosphere'))
            check(await ep_rows(0) == EP_BEFORE, 'the picker before the search: %s' % await ep_rows(0))

            # A search opens everything holding a match; an arrow shuts one in the answer.
            await type_over(FIND(0), 'water')
            check(await ep_rows(0) == EP_ANSWER, 'the search did not open everything holding a match: %s' % await ep_rows(0))
            await click(ep_arrow(0, 's:NearField'))
            check(await ep_rows(0) == EP_SHUT
                  and await ev("%s.getAttribute('aria-expanded')" % ep_row(0, 's:NearField')) == 'false',
                  'the arrow did not shut a sub-system in the answer: %s' % await ep_rows(0))
            await type_over(FIND(0), 'e_water')
            narrowed = await ep_rows(0)
            await type_over(FIND(0), 'water')
            check(narrowed == ['s:NearField'] and await ep_rows(0) == EP_SHUT,
                  'narrowed and widened back, the fold opened: %s, then %s' % (narrowed, await ep_rows(0)))

            # The right-click menu folds the answer.
            await right_click(TREE(0))
            await menu('Collapse all')
            collapsed = await ep_rows(0)
            await right_click(TREE(0))
            await menu('Expand all')
            check(collapsed == ['s:Biosphere', 's:Geosphere', 's:NearField'] and await ep_rows(0) == EP_ANSWER,
                  'Collapse all and Expand all did not fold the answer: %s, then %s' % (collapsed, await ep_rows(0)))

            # The keys: left shuts, right opens.
            await click(ep_name(0, 's:NearField'))
            await key('ArrowLeft')
            left = await ep_rows(0)
            await key('ArrowRight')
            check(left == EP_SHUT and await ep_rows(0) == EP_ANSWER,
                  'left and right on a row did not shut and open it: %s, then %s' % (left, await ep_rows(0)))

            # A block moved into a fold shut in the other tree's answer opens it there.
            await click(ep_name(0, 'i:Biosphere.Soil_water'), clicks=2)
            await type_over(FIND(1), 'water')
            await click(ep_arrow(1, 's:Biosphere'))
            shut = await ep_rows(1)
            await click(ep_name(0, 'i:Biosphere.Well_water'), clicks=2)
            check(shut == ['s:Biosphere'] and await ep_rows(1) == ['s:Biosphere', 'i:Biosphere.Soil_water', 'i:Biosphere.Well_water'],
                  'a block moved into a shut fold: %s, then %s' % (shut, await ep_rows(1)))

            # Cleared, the tree is folded as it was, less what went across.
            await type_over(FIND(0), '')
            check(await ep_rows(0) == ['s:Geosphere', 'i:Geosphere.Rock_water', 's:NearField', 'i:Lake'],
                  'cleared, the picker\'s tree is not as it was: %s' % await ep_rows(0))
            await press('Cancel')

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
        shutil.rmtree(folder, ignore_errors=True)
        total = passed[0] + len(failures)
        for f in failures:
            print('FAIL', f)
        print('%d/%d checks passed' % (passed[0], total))
        return 1 if failures else 0


sys.exit(asyncio.run(main()))
