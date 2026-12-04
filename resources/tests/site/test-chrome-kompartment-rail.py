"""Kompartment's left panel keeping up with a selection without drawing itself again.

A click on the diagram selects a block, and the tree of blocks and the
Information view follow. The tree is marked as it stands rather than drawn
again (`markTreeSelection` in kompartment/src/ui/tree.js), and the Information
view reads the model's facts kept while the model is unchanged (`modelFacts`
in kompartment/src/ui/app.js). See kompartment/INTERNALS.md, *A big
sub-system on the Build tab*.

Checked with real presses, on a model of two sub-systems:
  - a press on the empty canvas with nothing selected -- how every pan starts
    -- pans, and leaves the Information view and the tree as they are, the
    same elements; with blocks selected, the same press clears them and the
    Information view shows the sub-system;
  - a click on a block on the diagram marks its row in the tree -- selected,
    the one described -- and a second click moves the mark without drawing the
    tree again: the rows are the same elements;
  - a ⌘-click on a row afterwards adds it to the selection that is on screen,
    not to the one the tree was drawn with;
  - a block selected in a sub-system whose row is folded is revealed: the tree
    is drawn again, with that sub-system open;
  - a block dragged on the diagram leaves the tree as it is, and the next click
    is still marked on it;
  - an edit that adds a block draws the tree again, with its row, and the
    Information view of the block it reads lists it under Used by;
  - the panel's edge and the divider in it move by as much as the pointer,
    with the resize cursor on an element over the whole window meanwhile,
    gone at the release; the width and the shares are on the elements that
    read them and reach nothing under them, and no restyle in either drag
    touches half the page (counted from a trace);
  - and that the page raised nothing.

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
addEventListener('unhandledrejection', e => window.__errors.push('rejected: ' + e.reason));"""

SIM = {'start_time': 0, 'end_time': 10, 'rtol': 1e-6, 'abstol': 1e-9}


def model(reader=False):
    """Thirty compartments in a chain in A, five in B, a parameter at the top."""
    comps, transfers, layout = [], [], {}
    for i in range(30):
        comps.append({'name': 'C%02d' % i, 'initial': 1 if i == 0 else 0, 'system': 'A'})
        layout['A.C%02d' % i] = {'x': (i % 6) * 200, 'y': (i // 6) * 130}
        if i:
            transfers.append({'name': 'T%02d' % i, 'from': 'A.C%02d' % (i - 1), 'to': 'A.C%02d' % i,
                              'rate': 'k', 'system': 'A'})
    for i in range(5):
        comps.append({'name': 'D%d' % i, 'initial': 0, 'system': 'B'})
        layout['B.D%d' % i] = {'x': i * 200, 'y': 0}
    exprs = [{'name': 'Reader', 'equation': 'C20 * k', 'system': 'A'}] if reader else []
    if reader:
        layout['A.Reader'] = {'x': 1250, 'y': 520}
    layout['A'] = {'x': 0, 'y': 0}
    layout['B'] = {'x': 300, 'y': 0}
    return {'name': 'rail', 'simulation': SIM, 'systems': ['A', 'B'], 'parameters': [{'name': 'k', 'value': 0.1}],
            'compartments': comps, 'transfers': transfers, 'expressions': exprs, 'layout': layout}


ROW = "document.querySelector('#blocklist [data-key=%s]')"
NODE_BODY = "document.querySelector('.graph-nodes .gnode[data-name=%s] .gnode-body')"


def q(s):
    return '"%s"' % s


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
            reply = await cmd('Runtime.evaluate',
                              {'expression': expression, 'awaitPromise': True,
                               'returnByValue': True, 'timeout': 30000}, session)
            result = reply.get('result', {})
            if 'exceptionDetails' in result:
                raise AssertionError('page threw: ' + json.dumps(result['exceptionDetails'])[:300])
            return result.get('result', {}).get('value')

        async def mouse(kind, x, y, buttons=0, clicks=1, button='left', modifiers=0):
            await cmd('Input.dispatchMouseEvent', {'type': kind, 'x': x, 'y': y,
                      'button': button if kind != 'mouseMoved' or buttons else 'none',
                      'buttons': buttons, 'clickCount': clicks, 'modifiers': modifiers}, session)

        async def centre(expression):
            return await ev("""(() => { const e = %s; if (!e) return null; e.scrollIntoView({ block: 'nearest' });
              const b = e.getBoundingClientRect(); return [b.x + Math.min(b.width / 2, 40), b.y + b.height / 2]; })()""" % expression)

        async def click(expression, modifiers=0):
            xy = await centre(expression)
            if not xy:
                raise AssertionError('nothing to click: ' + expression[:80])
            await mouse('mouseMoved', *xy, modifiers=modifiers)
            await mouse('mousePressed', *xy, 1, 1, 'left', modifiers)
            await mouse('mouseReleased', *xy, 0, 1, 'left', modifiers)
            await asyncio.sleep(0.35)

        async def tab(name):
            await ev("document.querySelector('.tab[data-tab=\"%s\"]').click()" % name)
            await asyncio.sleep(0.4)

        async def load_model(m):
            await tab('model')
            await ev("""(() => { const t = document.querySelector('#json');
              t.value = %s; t.dispatchEvent(new Event('input', { bubbles: true })); })()""" % json.dumps(json.dumps(m)))
            for _ in range(50):
                await asyncio.sleep(0.1)
                if await ev("!document.querySelector('#apply').disabled"):
                    break
            else:
                raise AssertionError('Apply stayed off: %s' % await ev("document.querySelector('#json-check').textContent"))
            await ev("document.querySelector('#apply').click()")
            await asyncio.sleep(0.8)
            await tab('build')

        async def into_a():
            # A plain click on a sub-system's row shows it on the diagram.
            await click(ROW % q('A'))
            await ev("document.querySelector('.canvas-bar button[aria-label=\"Fit to view\"]')?.click(), true")
            await asyncio.sleep(0.3)

        async def press_background():
            spot = await ev("""(() => { const svg = document.querySelector('.graph-svg'); const r = svg.getBoundingClientRect();
              for (let y = r.bottom - 40; y > r.y + 80; y -= 11) for (let x = r.x + 40; x < r.right - 300; x += 13)
                if (document.elementFromPoint(x, y) === svg) return [x, y];
              return null; })()""")
            if not spot:
                raise AssertionError('no empty canvas to press on')
            await mouse('mouseMoved', *spot)
            await mouse('mousePressed', *spot, 1)
            # Panning: the closed hand's rect is over the canvas, and it is
            # what the pointer is on.
            panning = await ev("""(() => { const shield = document.querySelector('.graph-svg > .gshield.is-pan');
              return !!shield && document.elementFromPoint(%r, %r) === shield; })()""" % tuple(spot))
            await mouse('mouseReleased', *spot, 0)
            await asyncio.sleep(0.3)
            return panning

        async def row_state(key):
            return await ev("""(() => { const r = %s; return r ? { selected: r.classList.contains('is-selected'),
              primary: r.classList.contains('is-primary'), aria: r.getAttribute('aria-selected'), kept: r.__kept ?? null } : null; })()"""
                            % (ROW % q(key)))

        failures = []
        passed = [0]

        def check(condition, message):
            if condition:
                passed[0] += 1
            else:
                failures.append(message)

        target = (await cmd('Target.createTarget', {'url': 'about:blank'}))['result']['targetId']
        session = (await cmd('Target.attachToTarget',
                             {'targetId': target, 'flatten': True}))['result']['sessionId']
        await cmd('Page.enable', {}, session)
        await cmd('Network.enable', {}, session)
        await cmd('Network.setCacheDisabled', {'cacheDisabled': True}, session)
        await cmd('Page.addScriptToEvaluateOnNewDocument', {'source': ERRORS}, session)
        await cmd('Emulation.setDeviceMetricsOverride',
                  {'width': 1500, 'height': 950, 'deviceScaleFactor': 1, 'mobile': False}, session)
        await cmd('Page.navigate', {'url': PAGE}, session)
        for _ in range(100):
            await asyncio.sleep(0.15)
            try:
                if await ev("!!document.querySelector('#json') && document.querySelectorAll('.graph-nodes .gnode').length > 1"):
                    break
            except AssertionError:
                pass
        await load_model(model())
        await into_a()

        # --- a press on the empty canvas with nothing selected changes nothing beside it ------
        # It is how every pan starts, and drawing the panels again held the pan back.
        await ev("(document.querySelector('#info').firstElementChild.__kept = 'info', true)")
        await ev("(%s.__kept = 'row', true)" % (ROW % q('b:A.C03')))
        panning = await press_background()
        still = [await ev("document.querySelector('#info').firstElementChild?.__kept ?? null"),
                 (await row_state('b:A.C03') or {}).get('kept')]
        check(panning and still == ['info', 'row'],
              'a press on the empty canvas: panning %s, the Information view and the tree kept %s' % (panning, still))

        # --- a click on the diagram marks the row; a second moves the mark, rows kept ---------
        await click(NODE_BODY % q('A.C05'))
        c05 = await row_state('b:A.C05')
        await ev("(%s.__kept = 'first', true)" % (ROW % q('b:A.C10')))
        await click(NODE_BODY % q('A.C10'))
        c10 = await row_state('b:A.C10')
        c05b = await row_state('b:A.C05')
        marked = await ev("document.querySelectorAll('#blocklist .trow.is-selected').length")
        check(c05 and c05['selected'] and c05['primary'] and c05['aria'] == 'true', 'the first click: %s' % c05)
        check(c10 and c10['selected'] and c10['primary'] and c10['kept'] == 'first' and c05b and not c05b['selected']
              and c05b['aria'] is None and marked == 1,
              'the second click: C10 %s, C05 %s, %s rows marked (the row should be the one drawn before)' % (c10, c05b, marked))

        # --- ⌘ on a row adds to the selection on screen ---------------------------------------
        await click(ROW % q('b:A.C12'), modifiers=4)
        both = [await row_state('b:A.C10'), await row_state('b:A.C12')]
        on_canvas = await ev("[...document.querySelectorAll('.graph-nodes .gnode.is-selected')].map((n) => n.dataset.name).sort()")
        check(all(r and r['selected'] for r in both) and both[0]['kept'] == 'first' and on_canvas == ['A.C10', 'A.C12'],
              'a ⌘-click after a click on the diagram: rows %s, selected on the diagram %s' % (both, on_canvas))

        # --- with blocks selected, the same press clears them and the panel says so ----------------
        panning = await press_background()
        cleared = [await ev("document.querySelectorAll('.graph-nodes .gnode.is-selected').length"),
                   await ev("document.querySelectorAll('#blocklist .trow.is-selected').length")]
        info = await ev("document.querySelector('#info')?.textContent ?? ''")
        check(panning and cleared == [0, 0] and 'Holds' in info and 'C12' not in info,
              'a press on the empty canvas with blocks selected: panning %s, still selected on the diagram and in '
              'the tree %s, the Information view shows the sub-system %s' % (panning, cleared, 'Holds' in info))

        # --- a block in a folded sub-system is revealed -----------------------------------------
        await click(ROW % q('A') + ".querySelector('.twisty')")
        folded = await ev("!%s" % (ROW % q('b:A.C15')))
        await click(NODE_BODY % q('A.C15'))
        c15 = await row_state('b:A.C15')
        check(folded and c15 and c15['selected'] and c15['primary'],
              'a block in a folded sub-system: folded first %s, then %s' % (folded, c15))

        # --- a drag on the diagram leaves the tree as it is ---------------------------------------
        await ev("(%s.__kept = 'second', true)" % (ROW % q('b:A.C20')))
        start = await centre(NODE_BODY % q('A.C15'))
        await mouse('mouseMoved', *start)
        await mouse('mousePressed', *start, 1)
        for i in range(1, 9):
            await mouse('mouseMoved', start[0] + i * 4, start[1] + i * 2, 1)
            await asyncio.sleep(0.02)
        await mouse('mouseReleased', start[0] + 32, start[1] + 16, 0)
        await asyncio.sleep(0.5)
        after_drop = await row_state('b:A.C20')
        await click(NODE_BODY % q('A.C20'))
        c20 = await row_state('b:A.C20')
        check(after_drop and after_drop['kept'] == 'second' and c20 and c20['selected'] and c20['kept'] == 'second',
              'after a drag on the diagram: the row %s, after a click %s (both should be the row drawn before)'
              % (after_drop, c20))

        # --- an edit that adds a block draws the tree again, and Used by lists it ---------------
        await load_model(model(reader=True))
        await into_a()
        drawn = await row_state('b:A.C20')
        reader = await row_state('b:A.Reader')
        await click(NODE_BODY % q('A.C20'))
        info = await ev("document.querySelector('#info')?.textContent ?? ''")
        check(drawn and drawn['kept'] is None and reader is not None and 'Used by' in info and 'Reader' in info,
              'after an edit: the row %s, the new row %s, Used by in the Information view: %s'
              % (drawn, reader, ('Used by' in info, 'Reader' in info)))

        # --- the splitters restyle only what they move ------------------------------------------------
        # The panel's width was on `#app`, inherited by every element of the
        # page and changed at every move of its edge; the shares were on the
        # panel; and both drags closed their cursor with a class on the body
        # and a rule for every element.
        async def styled_by(gesture):
            await cmd('Tracing.start', {'transferMode': 'ReportEvents', 'traceConfig': {
                'includedCategories': ['devtools.timeline', 'disabled-by-default-devtools.timeline']}}, session)
            out = await gesture()
            counter[0] += 1
            await bws.send(json.dumps({'id': counter[0], 'method': 'Tracing.end', 'params': {}, 'sessionId': session}))
            events = []
            while True:
                m = json.loads(await bws.recv())
                if m.get('method') == 'Tracing.dataCollected':
                    events.extend(m['params']['value'])
                elif m.get('method') == 'Tracing.tracingComplete':
                    break
            return out, max([(e.get('args') or {}).get('elementCount') or 0
                             for e in events if e.get('name') == 'UpdateLayoutTree'] or [0])

        page = await ev("document.querySelectorAll('*').length")
        unseen = await ev("""(() => { const row = document.querySelector('#blocklist .trow');
          return { canvas: getComputedStyle(document.querySelector('.graph-svg')).getPropertyValue('--left-w'),
            row: row ? getComputedStyle(row).getPropertyValue('--tree-share') : '',
            main: getComputedStyle(document.querySelector('main')).getPropertyValue('--left-w'),
            share: getComputedStyle(document.querySelector('#blocklist')).getPropertyValue('--tree-share') }; })()""")
        check(unseen['canvas'] == '' and unseen['row'] == '' and unseen['main'].strip().endswith('px') and unseen['share'].strip(),
              'the splitters\' numbers reach past what reads them: %s' % unseen)
        SHIELD = """((x, y, kind) => { const s = document.querySelector('.drag-shield.is-' + kind); if (!s) return null;
          const r = s.getBoundingClientRect();
          return { covers: r.x <= 0 && r.y <= 0 && r.right >= innerWidth && r.bottom >= innerHeight,
            over: document.elementFromPoint(x, y) === s, cursor: getComputedStyle(s).cursor }; })"""

        async def split(selector, dx, dy, kind, measure):
            at = await ev("""(() => { const e = document.querySelector(%s); if (!e) return null; const r = e.getBoundingClientRect();
              return [r.x + r.width / 2, r.y + r.height / 2]; })()""" % json.dumps(selector))
            if not at:
                return None
            before = await ev(measure)
            await mouse('mouseMoved', *at)
            await mouse('mousePressed', *at, 1)
            for i in range(1, 5):
                await mouse('mouseMoved', at[0] + dx * i / 4, at[1] + dy * i / 4, 1)
                await asyncio.sleep(0.05)
            end = [at[0] + dx, at[1] + dy]
            during = await ev('%s(%r, %r, %s)' % (SHIELD, end[0], end[1], json.dumps(kind)))
            await mouse('mouseReleased', *end, 0)
            await asyncio.sleep(0.3)
            return {'moved': (await ev(measure)) - before, 'during': during,
                    'after': await ev("!!document.querySelector('.drag-shield')")}

        edge = lambda: split('.pane-grip', 40, 0, 'cols', "document.querySelector('#sidebar').getBoundingClientRect().width")
        widened, restyled = await styled_by(edge)
        check(widened and abs(widened['moved'] - 40) < 1.5 and widened['during'] and widened['during']['covers']
              and widened['during']['over'] and widened['during']['cursor'] == 'col-resize' and not widened['after'],
              'the panel\'s edge dragged 40 to the right: %s' % widened)
        check(restyled < page / 2, 'a drag of the panel\'s edge restyled %d elements at once, of a page of %d' % (restyled, page))
        divider = lambda: split('#rail-split', 0, -30, 'rows', "document.querySelector('#blocklist').getBoundingClientRect().height")
        shared, restyled = await styled_by(divider)
        check(shared and abs(shared['moved'] + 30) < 1.5 and shared['during'] and shared['during']['covers']
              and shared['during']['over'] and shared['during']['cursor'] == 'ns-resize' and not shared['after'],
              'the divider dragged 30 up: %s' % shared)
        check(restyled < page / 2, 'a drag of the divider restyled %d elements at once, of a page of %d' % (restyled, page))

        errors = await ev('window.__errors')
        check(not errors, 'the page raised: %s' % errors)

        await cmd('Target.closeTarget', {'targetId': target})
        total = passed[0] + len(failures)
        for f in failures:
            print('FAIL', f)
        print('%d/%d checks passed' % (passed[0], total))
        return 1 if failures else 0


sys.exit(asyncio.run(main()))
