"""Kompartment's import chooser and import dialog, each drawn by rules of its own.

The chooser (what a file holds, and what can be done with each) and the import
dialog (the tree of blocks to take, and what taking them means) once built
their rows under the same class names, and app.css styled both under them, the
chooser's rules further down. So the chooser's reached the import dialog: its
`padding` took the depth's indent off the tree, its `justify-content` spread a
block's box, icon and name across the pane, and its labels' `display: block`
put each of the plan's labels on a line of their own. The chooser's names are
its own now (kompartment/css/app.css, kompartment/src/ui/importchooser.js).

Opened as a person opens them, by Import with a file the test writes and the
chooser's Import blocks…, and measured as drawn:
  - the chooser's rows look as they did: spaced, a line under each, a bold
    label and a small detail, highlighted under the pointer;
  - a chooser row is not a control, its buttons are, so the pointer is no hand;
  - every row of the import dialog's tree is indented 14 pixels a level, from
    the top of the tree to a block two sub-systems down;
  - its rows are its own: 2 pixels above and below, no line under them;
  - a block's box, icon and name sit together at the start of its row;
  - the plan's label and the names it labels share a line;
  - and the page raised nothing.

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

SIM = {'start_time': 0, 'end_time': 10, 'output_points': 5, 'spacing': 'linear', 'rtol': 1e-6, 'abstol': 1e-9}

# The file blocks are imported from: three levels of sub-system, and at the top
# an expression that reads a parameter, so that leaving the parameter out
# brings it along and the plan says so.
SOURCE = {
    'name': 'Donor', 'simulation': SIM,
    'systems': ['NearField', 'NearField.Waste', 'Geosphere'],
    'parameters': [
        {'name': 'Kd', 'system': 'NearField.Waste', 'value': 1},
        {'name': 'Kd_buffer', 'system': 'NearField', 'value': 1},
        {'name': 'Kd_rock', 'system': 'Geosphere', 'value': 1},
        {'name': 'rate', 'value': 0.5},
    ],
    'compartments': [{'name': 'Water', 'system': 'NearField.Waste', 'initial': 0}],
    'expressions': [{'name': 'Twice', 'equation': 'rate*2'}],
}

# A colour or background as the page resolves one of its own tokens, for
# comparing with what an element is drawn in.
RESOLVE = """((prop, value) => { const p = document.createElement('span'); p.style[prop] = value;
  document.querySelector('dialog.modal[open]').append(p); const c = getComputedStyle(p)[prop]; p.remove(); return c; })"""


async def main():
    folder = tempfile.mkdtemp(prefix='kompartment-import-rows-')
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

        async def click(expression):
            xy = await place(expression)
            await mouse('mouseMoved', *xy)
            await mouse('mousePressed', *xy, 'left', 1, 1)
            await mouse('mouseReleased', *xy, 'left', 0, 1)
            await asyncio.sleep(0.35)

        async def press(text):
            ok = await ev("""(() => { const b = [...document.querySelectorAll('dialog.modal[open] button')]
              .find((x) => x.textContent.trim().startsWith(%s) && !x.disabled);
              if (!b) return false; b.click(); return true; })()""" % json.dumps(text))
            if not ok:
                raise AssertionError('no button %r in an open dialog' % text)
            await asyncio.sleep(0.5)

        failures = []
        passed = [0]

        def check(condition, message):
            if condition:
                passed[0] += 1
            else:
                failures.append(message)

        CHOSEN = """[...document.querySelectorAll('dialog.modal[open] button')]
          .find((b) => b.textContent.startsWith('Import blocks'))?.parentElement?.parentElement"""
        IMP = "document.querySelector('dialog.modal[open] .imp-tree')"
        imp_row = lambda name: ("[...%s.querySelectorAll(':scope > .imp-row')].find((r) => r.title.split(' — ')[0] === %s)"
                                % (IMP, json.dumps(name)))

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
                if await ev("!!document.querySelector('#import') && document.querySelectorAll('.graph-nodes .gnode').length > 1"):
                    break
            except AssertionError:
                pass

        async def steps():
            # === the chooser =====================================================================
            await ev("document.querySelector('#import').click()")
            await until("!!document.querySelector('#file-picker')", 'the file picker')
            picker = (await cmd('Runtime.evaluate', {'expression': "document.querySelector('#file-picker')"}, session))
            await cmd('DOM.setFileInputFiles', {'files': [source], 'objectId': picker['result']['result']['objectId']}, session)
            await until("!!(%s)" % CHOSEN, 'the chooser')

            look = await ev("""(() => { const row = %s, s = getComputedStyle(row);
              const label = getComputedStyle(row.firstElementChild.children[0]);
              const detail = getComputedStyle(row.firstElementChild.children[1]);
              const token = %s;
              return { justify: s.justifyContent, padding: s.padding, gap: s.columnGap, line: s.borderBottomWidth + ' ' + s.borderBottomStyle,
                radius: s.borderTopLeftRadius, label: [label.display, label.fontWeight, label.fontSize, label.lineHeight].join(' '),
                labelInk: label.color === token('color', 'var(--text-secondary)'),
                detail: [detail.display, detail.fontSize].join(' '), detailInk: detail.color === token('color', 'var(--text-muted)') }; })()"""
                           % (CHOSEN, RESOLVE))
            check(look == {'justify': 'space-between', 'padding': '9px 2px', 'gap': '12px', 'line': '1px solid', 'radius': '4px',
                           'label': 'block 600 12.5px 18.75px', 'labelInk': True, 'detail': 'block 11px', 'detailInk': True},
                  'the chooser\'s rows do not look as they did: %s' % look)

            # Under the pointer a row is highlighted, as it was; but the pointer is no hand.
            xy = await place("%s.firstElementChild" % CHOSEN)
            await mouse('mouseMoved', *xy)
            await asyncio.sleep(0.2)
            hover = await ev("""(() => { const s = getComputedStyle(%s); return [s.backgroundColor === %s('backgroundColor', 'var(--surface-sunken)'), s.cursor]; })()"""
                             % (CHOSEN, RESOLVE))
            check(hover[0], 'a chooser row is not highlighted under the pointer')
            check(hover[1] in ('auto', 'default'), 'a chooser row, which is not a control, shows the pointer as %r' % hover[1])

            # === the import dialog ===============================================================
            await press('Import blocks')
            await until("!!%s" % IMP, 'the import dialog')
            await click("%s.querySelector('.imp-twisty')" % imp_row('NearField'))
            await click("%s.querySelector('.imp-twisty')" % imp_row('NearField.Waste'))
            await until("!!%s" % imp_row('NearField.Waste.Kd'), 'the block two sub-systems down')

            rows = await ev("""[...%s.querySelectorAll(':scope > .imp-row')].map((r) => { const s = getComputedStyle(r);
              return { name: r.title.split(' — ')[0], depth: Number(r.style.getPropertyValue('--depth')), left: parseFloat(s.paddingLeft),
                box: [s.paddingTop, s.paddingRight, s.paddingBottom, s.borderBottomWidth, s.columnGap, s.justifyContent].join(' ') }; })"""
                            % IMP)
            depths = sorted({r['depth'] for r in rows})
            crooked = [(r['name'], r['depth'], r['left']) for r in rows if r['left'] != 4 + 14 * r['depth']]
            check(depths == [0, 1, 2] and not crooked,
                  'the tree\'s rows are not indented 14 pixels a level (name, depth, indent): %s; depths %s' % (crooked, depths))
            boxes = sorted({r['box'] for r in rows})
            check(boxes == ['2px 4px 2px 0px 6px normal'],
                  'the tree\'s rows are not drawn by their own rule (padding top, right, bottom, line, gap, justify): %s' % boxes)

            # A block's box, icon and name sit together at the start of its row: 6 pixels
            # between each and the next, and the room left over at the end.
            together = await ev("""(() => { const row = %s, r = row.getBoundingClientRect();
              const parts = [...row.children].map((e) => { const b = e.getBoundingClientRect(), s = getComputedStyle(e);
                return { left: b.left - parseFloat(s.marginLeft), right: b.right + parseFloat(s.marginRight) }; });
              const gaps = parts.slice(1).map((p, i) => Math.round(p.left - parts[i].right));
              return { gaps, rest: Math.round(r.right - parseFloat(getComputedStyle(row).paddingRight) - parts.at(-1).right), width: Math.round(r.width) }; })()"""
                                % imp_row('NearField.Waste.Kd'))
            check(together['gaps'] == [6, 6] and together['rest'] > together['width'] / 2,
                  'a block\'s box, icon and name are not together at the start of its row: %s' % together)

            # Left out, the parameter the expression reads comes anyway, and the plan says
            # so on one line: its label, then the names.
            await click(imp_row('rate'))
            line = await until("""(() => { const l = [...document.querySelectorAll('dialog.modal[open] .imp-plan .imp-line .imp-label')]
              .find((e) => e.textContent.startsWith('Brought along')); if (!l) return null;
              const after = document.createRange(); after.selectNodeContents(l.nextSibling ?? l.parentElement);
              const s = getComputedStyle(l);
              return { text: l.parentElement.textContent, display: s.display, weight: s.fontWeight,
                ink: s.color === %s('color', 'var(--text-secondary)'),
                drop: Math.round(after.getBoundingClientRect().top - l.getBoundingClientRect().top) }; })()""" % RESOLVE,
                               'the plan to say what is brought along')
            check(line['text'] == 'Brought along: rate' and line['display'] == 'inline' and line['weight'] == '400'
                  and line['ink'] and line['drop'] == 0,
                  'the plan\'s label is not on the line with the names it labels: %s' % line)
            await press('Cancel')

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
