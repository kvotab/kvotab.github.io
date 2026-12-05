"""Kompartment's transfer grid drawn as a sheet: only what is on it is drawn,
and the diagram behind the tab is drawn when it is shown.

The Matrix tab's grid is n squares by n, and nearly all of them are empty on a
model of any size. It is drawn as a sheet of squares: the tiles on the
diagonal and the squares that hold a flux are placed on it by row and column,
under them the strips of squares no flux may fill and the bands along an open
header, over them the frames and the lines between squares -- and nothing at
all where a square is empty. What an empty square says on hover and what its
right-click offers are found from where the pointer is. See
kompartment/src/ui/matrix.js (`renderMatrix`, `matrixFills`, `matrixEdges`,
`cellAt`, `emptyTitle`). The diagram, meanwhile, is not drawn while another
tab is in front: a click on the grid that selects something in another
sub-system opens that sub-system on the diagram, and it is drawn -- and fitted
-- when the Build tab is shown (`setShown` in kompartment/src/ui/graph.js).

Checked with real presses, moves and right-clicks:
  - a grid of 121 rows, a chain of 120 compartments, is drawn in under a
    quarter of the elements a square each would take, one box for each tile
    on the diagonal and one for each square that holds a flux;
  - each of those is where its row and column put it, a square of 96 pixels;
  - the pointer resting on an empty square gets what that square says: a fold
    in the way, a pair no flux may join, the band of an open sub-system, or
    nothing for a plain one; and nothing from the sheet over a tile;
  - the right-click on an empty square offers the transfer between its two
    blocks, and picking it puts the new transfer in that square, selected;
  - a block in another sub-system, selected on the grid, leaves the diagram
    behind the tab as it was drawn; shown, the diagram is of that sub-system,
    every block of it in view, the block selected;
  - a model opened while another tab is in front is drawn whole in view when
    the Build tab is shown;
  - and that the page raised nothing.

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
addEventListener('unhandledrejection', e => window.__errors.push('rejected: ' + e.reason));"""

SIM = {'start_time': 0, 'end_time': 10, 'rtol': 1e-6, 'abstol': 1e-9}
MODEL = {
    'name': 'sheet', 'simulation': SIM, 'systems': ['NF', 'Far'],
    'groups': [{'name': 'Wells', 'system': 'NF'}],
    'compartments': [
        {'name': 'A', 'initial': 1}, {'name': 'B', 'initial': 0}, {'name': 'C', 'initial': 0},
        {'name': 'N1', 'system': 'NF', 'group': 'Wells', 'initial': 0},
        {'name': 'N2', 'system': 'NF', 'group': 'Wells', 'initial': 0},
        {'name': 'N3', 'system': 'NF', 'initial': 0},
        {'name': 'F1', 'system': 'Far', 'initial': 0}, {'name': 'F2', 'system': 'Far', 'initial': 0},
    ],
    'waste_packages': [{'name': 'WP', 'packages': 10, 'inventory': '1', 'irf': '0', 'degradation_rate': '0'}],
    'transfers': [
        {'name': 'AB', 'from': 'A', 'to': 'B', 'rate': '0.1*A'},
        {'name': 'AN1', 'from': 'A', 'to': 'NF.N1', 'rate': '0.1*A'},
        {'name': 'N1N2', 'system': 'NF', 'from': 'NF.N1', 'to': 'NF.N2', 'rate': '0.1'},
        {'name': 'AF1', 'from': 'A', 'to': 'Far.F1', 'rate': '0.1'},
        {'name': 'WPN3', 'from': 'WP', 'to': 'NF.N3', 'rate': 'WP', 'multiply_by_donor': False},
        {'name': 'Out', 'from': 'C', 'to': None, 'rate': '0.1'},
    ],
    'layout': {
        'A': {'x': 60, 'y': 60}, 'B': {'x': 260, 'y': 60}, 'C': {'x': 460, 'y': 60}, 'WP': {'x': 60, 'y': 260},
        'NF': {'x': 260, 'y': 260}, 'Far': {'x': 460, 'y': 260},
        'NF.N1': {'x': 2000, 'y': 1500}, 'NF.N2': {'x': 2600, 'y': 1500}, 'NF.N3': {'x': 2300, 'y': 2100},
    },
}
CHAIN = {
    'name': 'chain', 'simulation': SIM,
    'compartments': [{'name': 'K%03d' % i, 'initial': 0} for i in range(120)],
    'transfers': [{'name': 'T%03d' % i, 'from': 'K%03d' % i, 'to': 'K%03d' % (i + 1), 'rate': '0.1'}
                  for i in range(119)],
}

TILE = "[...document.querySelectorAll('#panel-matrix .matrix-self > button')].find((b) => b.dataset.name === %s)"
# The window point at the middle of the square at row i, column j.
SQUARE = """(() => { const s = document.querySelector('#panel-matrix .matrix'); const r = s.getBoundingClientRect();
  const n = Number(s.style.getPropertyValue('--n')); const w = r.width / n;
  return [r.left + (%s + 0.5) * w, r.top + (%s + 0.5) * w]; })()"""
SLOT = """(() => { const b = %s; const i = Number(b?.closest('.matrix-self')?.dataset.i);
  return Number.isInteger(i) ? i : -1; })()"""
ITEM = "[...document.querySelectorAll('.menu-layer .menu-panel:last-child .menu-item')].find((b) => b.textContent.replace('\\u2713', '').trim().startsWith(%s))"
NODES = "[...document.querySelectorAll('.graph-nodes .gnode')].map((g) => g.dataset.name).sort()"
# Whether every block drawn on the diagram is inside the part of the canvas
# that can be seen.
IN_VIEW = """(() => { const c = document.querySelector('#graph svg, .graph-svg').getBoundingClientRect();
  const nodes = [...document.querySelectorAll('.graph-nodes .gnode')];
  return nodes.length > 0 && nodes.every((g) => { const b = g.getBoundingClientRect();
    return b.left >= c.left - 1 && b.right <= c.right + 1 && b.top >= c.top - 1 && b.bottom <= c.bottom + 1; }); })()"""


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

        async def mouse(kind, x, y, buttons=0, clicks=1, button='left'):
            await cmd('Input.dispatchMouseEvent', {'type': kind, 'x': x, 'y': y,
                      'button': button if kind != 'mouseMoved' or buttons else 'none',
                      'buttons': buttons, 'clickCount': clicks}, session)

        async def centre(expression):
            # In sight first: an off-screen press hits nothing.
            return await ev("""(() => { const e = %s; if (!e) return null;
              e.scrollIntoView({ block: 'nearest', inline: 'nearest' });
              const b = e.getBoundingClientRect(); return [b.x + b.width / 2, b.y + b.height / 2]; })()""" % expression)

        async def click(expression):
            xy = await centre(expression)
            if not xy:
                return False
            await mouse('mouseMoved', *xy)
            await mouse('mousePressed', *xy, 1)
            await mouse('mouseReleased', *xy, 0)
            await asyncio.sleep(0.3)
            return True

        async def right_click(xy):
            if not xy:
                return
            await mouse('mouseMoved', *xy)
            await mouse('mousePressed', *xy, 2, 1, 'right')
            await mouse('mouseReleased', *xy, 0, 1, 'right')
            await asyncio.sleep(0.3)

        async def tab(name):
            await ev("document.querySelector('.tab[data-tab=\"%s\"]').click()" % name)
            await asyncio.sleep(0.4)

        async def load_model(model, then='matrix'):
            # Through the JSON tab, as a model would be pasted there.
            await tab('model')
            await ev("""(() => { const t = document.querySelector('#json');
              t.value = %s; t.dispatchEvent(new Event('input', { bubbles: true })); })()""" % json.dumps(json.dumps(model)))
            for _ in range(50):
                await asyncio.sleep(0.1)
                if await ev("!document.querySelector('#apply').disabled"):
                    break
            else:
                raise AssertionError('Apply stayed off: %s' % await ev("document.querySelector('#json-check').textContent"))
            await ev("document.querySelector('#apply').click()")
            await asyncio.sleep(0.6)
            await tab(then)

        async def slot(name):
            return await ev(SLOT % (TILE % json.dumps(name)))

        async def square(i, j):
            # The grid scrolled home first: the squares looked at are near
            # its corner, and an earlier press may have scrolled it.
            await ev("document.querySelector('#panel-matrix').scrollTo(0, 0)")
            return await ev(SQUARE % (j, i))

        async def hover_title(i, j):
            """What the page shows for the square at (i, j) when the pointer
            rests on it: the title of the nearest thing under it that has one."""
            xy = await square(i, j)
            await mouse('mouseMoved', xy[0] - 3, xy[1] - 3)
            await mouse('mouseMoved', *xy)
            await asyncio.sleep(0.05)
            return await ev("""(() => { const e = document.elementFromPoint(%s, %s);
              const t = e?.closest('[title]'); return t ? t.title : null; })()""" % (xy[0], xy[1]))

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
                  {'width': 1400, 'height': 900, 'deviceScaleFactor': 1, 'mobile': False}, session)
        await cmd('Page.navigate', {'url': PAGE}, session)
        for _ in range(100):
            await asyncio.sleep(0.15)
            try:
                if await ev("!!document.querySelector('#json') && document.querySelectorAll('.graph-nodes .gnode').length > 1"):
                    break
            except AssertionError:
                pass
        await ev("localStorage.removeItem('kompartment.matrixZoom')")
        await cmd('Page.reload', {'ignoreCache': True}, session)
        for _ in range(100):
            await asyncio.sleep(0.15)
            try:
                if await ev("!!document.querySelector('#json') && document.querySelectorAll('.graph-nodes .gnode').length > 1"):
                    break
            except AssertionError:
                pass

        # --- only what is there is drawn ------------------------------------------
        await load_model(CHAIN)
        counts = await ev("""(() => { const s = document.querySelector('#panel-matrix .matrix');
          return s ? { n: Number(s.style.getPropertyValue('--n')), all: s.querySelectorAll('*').length,
            self: s.querySelectorAll('.matrix-self').length, pairs: s.querySelectorAll('.matrix-pair').length } : null; })()""")
        check(counts and counts['n'] == 120 and counts['self'] == 120 and counts['pairs'] == 119
              and counts['all'] < counts['n'] ** 2 / 4,
              'a chain of 120: %s' % counts)
        # Each where its row and column put it, a square of 96 pixels.
        placed = await ev("""(() => { const s = document.querySelector('#panel-matrix .matrix').getBoundingClientRect();
          const at = (e) => { const b = e.getBoundingClientRect(); return [Math.round(b.left - s.left), Math.round(b.top - s.top), Math.round(b.width), Math.round(b.height)]; };
          const self = document.querySelector('#panel-matrix .matrix-self[data-i="7"]');
          const pair = document.querySelector('#panel-matrix .matrix-pair[data-i="7"]');
          return self && pair ? { self: at(self), pair: at(pair), j: pair.dataset.j } : null; })()""")
        check(placed and placed['self'] == [672, 672, 96, 96] and placed['pair'] == [768, 672, 96, 96] and placed['j'] == '8',
              'the squares are at %s' % placed)

        # --- an empty square says what it is, and offers what it can hold ----------
        # The diagram shown once, at the top level, before the grid is used.
        await load_model(MODEL, then='build')
        await asyncio.sleep(0.3)
        before = await ev(NODES)
        await tab('matrix')
        await click(TILE % json.dumps('NF'))
        await click(TILE % json.dumps('group:NF.Wells'))
        a, b, c, wp, nf, far = [await slot(x) for x in ('A', 'B', 'C', 'WP', 'NF', 'Far')]
        n1 = await slot('NF.N1')
        check(min(a, b, c, wp, nf, far) >= 0 and n1 > nf, 'the grid: %s' % [a, b, c, wp, nf, far, n1])
        check('Far is folded up' in (await hover_title(b, far) or ''), 'a fold in the way says nothing')
        check('nothing flows into them' in (await hover_title(b, wp) or ''), 'a pair that cannot be joined says nothing')
        check('everything inside it is framed here' in (await hover_title(nf, n1) or ''), 'an open band says nothing')
        check(await hover_title(a, c) in (None, ''), 'a plain empty square says something')
        flux = await hover_title(a, b)
        check(flux and flux.startswith('AB:'), 'over a tile, the sheet says something of its own: %s' % flux)
        await right_click(await square(b, c))
        title = await ev("document.querySelector('.menu-layer .menu-panel:last-child .menu-title')?.textContent ?? null")
        item = await ev("(() => { const b = %s; return b ? b.textContent.trim() : null; })()" % (ITEM % json.dumps('Transfer from B to C')))
        check(item == 'Transfer from B to C', 'an empty square offers %s (menu %s)' % (item, title))
        await click(ITEM % json.dumps('Transfer from B to C'))
        made = await ev("""(() => { const box = document.querySelector(`#panel-matrix .matrix-pair[data-i="%d"][data-j="%d"]`);
          return box ? { names: box.dataset.names, selected: box.classList.contains('is-selected') } : null; })()""" % (b, c))
        check(made and made['names'] and made['selected'], 'the new transfer is in its square, selected: %s' % made)
        await ev("document.querySelector('#undo').click()")
        await asyncio.sleep(0.4)

        # --- the diagram behind the tab ------------------------------------------
        # Opening NF on the grid, opening its group, adding and taking back a
        # transfer, and now selecting a block inside it: none of it is drawn on
        # the diagram while the diagram is not in front.
        await click(TILE % json.dumps('NF.N1'))
        check(await ev("document.querySelector('.rail-info, #info')?.textContent.includes('N1') ?? false"),
              'the block is not selected')
        behind = await ev(NODES)
        check(behind == before and 'A' in behind, 'the diagram behind the tab was drawn again: %s' % behind)
        await tab('build')
        shown = await ev(NODES)
        check(shown == ['NF.N1', 'NF.N2', 'NF.N3'] or set(['NF.N1', 'NF.N2', 'NF.N3']) <= set(shown),
              'shown, the diagram is of %s' % shown)
        check(await ev(IN_VIEW), 'the sub-system is not fitted into the canvas')
        check(await ev("!!document.querySelector('.graph-nodes .gnode.is-selected[data-name=\"NF.N1\"]')"),
              'the block selected on the grid is not selected on the diagram')

        # --- a model opened on another tab ----------------------------------------
        # A file dropped on the page with the grid in front, too wide for the
        # canvas at any but a small zoom.
        await tab('matrix')
        folder = tempfile.mkdtemp(prefix='kompartment-sheet-')
        try:
            path = os.path.join(folder, 'chain.json')
            with open(path, 'w') as f:
                json.dump(CHAIN, f)
            drop = {'items': [], 'files': [path], 'dragOperationsMask': 1}
            for kind in ('dragEnter', 'dragOver', 'drop'):
                await cmd('Input.dispatchDragEvent', {'type': kind, 'x': 700, 'y': 450, 'data': drop}, session)
            for _ in range(100):
                await asyncio.sleep(0.1)
                if await ev("document.querySelectorAll('#panel-matrix .matrix-self').length") == 120:
                    break
        finally:
            shutil.rmtree(folder, ignore_errors=True)
        check(await ev("document.querySelectorAll('#panel-matrix .matrix-self').length") == 120,
              'the dropped model did not open')
        await tab('build')
        await asyncio.sleep(0.3)
        check(await ev(IN_VIEW), 'a model opened on the Matrix tab is not fitted into the canvas')

        errors = await ev('JSON.stringify(window.__errors)')
        check(errors == '[]', 'the page raised %s' % errors)
        await cmd('Target.closeTarget', {'targetId': target})

    for f in failures:
        print('FAIL', f)
    print('%d/%d checks passed' % (passed[0], passed[0] + len(failures)))
    return 1 if failures else 0


if __name__ == '__main__':
    sys.exit(asyncio.run(main()))
