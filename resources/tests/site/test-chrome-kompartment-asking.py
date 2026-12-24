"""Kompartment: what the page asks before it goes on, in windows of its own.

A name, a comment, yes or no (kompartment/src/ui/ask.js). The rules are held to
in kompartment/test/asking.js; what the browser is needed for:
  - a sub-system renamed from its menu: the name is there to be typed over, one
    that is taken is told of over what was typed, Enter answers, Escape leaves all
    as it was, and the keyboard is back on the diagram, where Ctrl or ⌘ with Z
    takes it back;
  - a sub-system deleted: nothing goes before the answer, Escape is a no, and
    Enter is the button;
  - a group and a new sub-system made of what is picked, by the names typed;
  - a block approved with a name and a comment, and the name offered for the next;
  - what is on the chart and its axes saved by a name, and over one there is,
    which is said first;
  - a run goes on, and lands, while the page asks;
  - at the width of a phone the windows stand inside it;
  - the browser never asked in a box of its own, and the page raised nothing.

Serve the repository and start headless Chrome (the recipe is in README.md), by
default on ports 8765 and 9222; SITE_HTTP_PORT and SITE_CDP_PORT choose others.
Exit status is 0 when every check passes.
"""
import asyncio, json, os, sys, time, traceback, urllib.request
import websockets

HTTP = int(os.environ.get('SITE_HTTP_PORT', '8765'))
CDP = int(os.environ.get('SITE_CDP_PORT', '9222'))
PAGE = 'http://127.0.0.1:%d/kompartment/index.html?theme=light&model=biosphere.json' % HTTP

PRELUDE = """window.__errors = []; window.__runs = 0;
addEventListener('error', e => window.__errors.push(String(e.message)));
addEventListener('unhandledrejection', e => window.__errors.push('rejected: ' + e.reason));
addEventListener('DOMContentLoaded', () => new MutationObserver((all) => { for (const m of all) if (!m.target.disabled) window.__runs++; })
  .observe(document.querySelector('#run'), { attributes: true, attributeFilter: ['disabled'] }));"""

IDLE = "document.querySelector('#run').disabled === false && !document.querySelector('#run-progress.is-on')"
ASK = "document.querySelector('dialog.ask[open]')"
BOX = ASK + "?.querySelector('.ask-box')"
WHY = "[...(%s?.querySelectorAll('.ask-why') ?? [])].filter((e) => !e.hidden).map((e) => e.textContent).join()" % ASK
HINT = "[...(%s?.querySelectorAll('.ask-hint') ?? [])].filter((e) => !e.hidden).map((e) => e.textContent).join()" % ASK
TITLE = "%s?.querySelector('.modal-title').textContent ?? ''" % ASK
NODE = "document.querySelector('.graph-nodes .gnode[data-name=\"%s\"]')"
ITEM = "[...document.querySelectorAll('.menu-layer .menu-panel:last-child .menu-item')].find((b) => b.textContent.trim().startsWith(%s))"

MODEL = {
    'name': 'Asking', 'nuclides': ['I-129'], 'systems': ['Near', 'Far'],
    'simulation': {'time_unit': 'year', 'start_time': 0, 'end_time': 50, 'spacing': 'linear', 'output_points': 51,
                   'rtol': 1e-6, 'abstol': 1e-9, 'solver': 'ndf', 'qa': True},
    'compartments': [{'name': 'Lake', 'initial': '1', 'unit': 'Bq'}, {'name': 'Soil', 'initial': '0', 'unit': 'Bq'},
                     {'name': 'Rock', 'system': 'Near', 'initial': '0', 'unit': 'Bq'},
                     {'name': 'Clay', 'system': 'Near', 'initial': '0', 'unit': 'Bq'}],
    'transfers': [{'name': 'Down', 'from': 'Lake', 'to': 'Near.Rock', 'rate': '0.05'}, {'name': 'On', 'from': 'Lake', 'to': 'Soil', 'rate': '0.02'}],
    'layout': {'Lake': {'x': 120, 'y': 140}, 'Soil': {'x': 420, 'y': 140}, 'Near': {'x': 120, 'y': 360}, 'Far': {'x': 420, 'y': 360}},
}


class Page:
    def __init__(self, ws, name):
        self.ws, self.name, self.n, self.session = ws, name, 0, None
        self.passed, self.failures, self.boxes = 0, [], []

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
            if reply.get('method') == 'Page.javascriptDialogOpening':
                # One of the browser's: let through, and told of at the end.
                self.boxes.append(reply['params'].get('message'))
                self.n += 1
                await self.ws.send(json.dumps({'id': self.n, 'method': 'Page.handleJavaScriptDialog', 'params': {'accept': True},
                                               'sessionId': self.session}))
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

    async def mouse(self, expression, button='left', mod=0):
        """A press with a real pointer."""
        await self.wait(expression, 'something to press')
        x, y = await self.ev("(() => { const b = %s.getBoundingClientRect(); return [b.x + b.width / 2, b.y + b.height / 2]; })()" % expression)
        await self.cmd('Input.dispatchMouseEvent', {'type': 'mouseMoved', 'x': x, 'y': y})
        for kind in ('mousePressed', 'mouseReleased'):
            await self.cmd('Input.dispatchMouseEvent', {'type': kind, 'x': x, 'y': y, 'button': button, 'clickCount': 1, 'modifiers': mod,
                           'buttons': 0 if kind == 'mouseReleased' else 2 if button == 'right' else 1})

    async def key(self, name, mod=0):
        base = {'key': name, 'code': 'Key' + name.upper() if len(name) == 1 else name, 'modifiers': mod,
                'windowsVirtualKeyCode': {'Enter': 13, 'Escape': 27, 'Delete': 46, 'Tab': 9}.get(name) or ord(name.upper())}
        await self.cmd('Input.dispatchKeyEvent', dict(base, type='keyDown', **({'text': '\r'} if name == 'Enter' else {})))
        await self.cmd('Input.dispatchKeyEvent', dict(base, type='keyUp'))

    async def type(self, text):
        await self.cmd('Input.insertText', {'text': text})

    async def tab(self, name):
        await self.press("document.querySelector('.tab[data-tab=\"%s\"]')" % name, 'the %s tab' % name)

    async def open(self, width=1500, height=1000):
        await self.cmd('Emulation.setDeviceMetricsOverride', {'width': width, 'height': height, 'deviceScaleFactor': 1, 'mobile': False})
        await self.cmd('Page.navigate', {'url': PAGE})
        await self.wait("document.title.includes(' — Kompartment') && %s" % IDLE, 'the page')
        await self.tab('model')
        await self.wait("document.querySelector('#json').value.length > 1000", 'the model as text')
        await self.set("document.querySelector('#json')", json.dumps(MODEL))
        await self.press("document.querySelector('#apply:not(:disabled)')", 'Apply')
        await self.wait("document.querySelector('#apply').disabled", 'the model taken')
        await self.tab('build')
        await self.wait(NODE % 'Near', 'the diagram')

    async def run(self):
        n = await self.ev('window.__runs')
        await self.press("document.querySelector('#run')", 'the Run button')
        await self.wait('window.__runs > %d && %s' % (n, IDLE), 'the run')

    async def now(self):
        """The model as the JSON tab writes it, and back where the page was."""
        was = await self.ev("document.querySelector('.tab.active, .tab[aria-selected=true]').dataset.tab")
        await self.tab('model')
        m = json.loads(await self.ev("document.querySelector('#json').value"))
        await self.tab(was)
        return m

    async def asked(self, what):
        await self.wait(ASK, what)

    async def answered(self, what):
        await self.wait("!document.querySelector('dialog.ask')", what)


def systems(m):
    return sorted(s if isinstance(s, str) else s['name'] for s in m.get('systems', []))


async def diagram(p):
    """A sub-system renamed, a group and a sub-system made."""
    await p.open()

    async def rename():
        await p.mouse(NODE % 'Near', 'right')
        await p.press(ITEM % '"Rename"', 'Rename… in its menu')
        await p.asked('a name for it')

    await rename()
    picked = await p.ev("[%s.value, %s.selectionStart, %s.selectionEnd, document.activeElement === %s]" % (BOX, BOX, BOX, BOX))
    p.check(picked == ['Near', 0, 4, True], 'the name is not there to be typed over: %r' % picked)
    # One that a block has: said over what was typed, with the keyboard still in it.
    await p.type('Lake')
    await p.key('Enter')
    await p.wait(WHY, 'why not')
    p.check(await p.ev('[%s.value, document.activeElement === %s]' % (BOX, BOX)) == ['Lake', True] and 'Lake' in await p.ev(WHY),
            'a name that is taken: %r' % await p.ev(WHY))
    p.check(systems(await p.now()) == ['Far', 'Near'] if not await p.ev('!!%s' % ASK) else True, 'something was renamed all the same')
    # Mended there: a letter more, and the refusal is gone.
    await p.type('side')
    await p.comes(WHY, '', 'the refusal stands beside another name')
    await p.key('Enter')
    await p.answered('the name taken')
    await p.wait(NODE % 'Lakeside', 'the node under its new name')
    # The keyboard is on the diagram again, before another tab is looked at.
    where = await p.ev("document.activeElement.classList.contains('graph-svg') ? 'diagram' : document.activeElement.tagName")
    p.check(where == 'diagram', 'the keyboard is on %s after the answer' % where)
    m = await p.now()
    p.check(systems(m) == ['Far', 'Lakeside'] and m['transfers'][0]['to'] == 'Lakeside.Rock', 'renamed: %r, %r' % (systems(m), m['transfers'][0]))
    # Taken back, it is selected on the diagram it is on, and not opened.
    await p.key('z', 4)
    await p.wait(NODE % 'Near', 'the old name back')
    p.check(await p.ev("(%s).classList.contains('is-picked') || (%s).classList.contains('is-selected')" % (NODE % 'Near', NODE % 'Near')), 'what came back is not selected')
    # Escape is no answer.
    await rename()
    await p.type('Other')
    await p.key('Escape')
    await p.answered('Escape')
    p.check(systems(await p.now()) == ['Far', 'Near'], 'Escape renamed it: %r' % systems(await p.now()))

    # A group of two, by the name typed.
    await p.mouse(NODE % 'Lake')
    await p.mouse(NODE % 'Soil', mod=8)
    await p.ev("document.querySelector('.graph-svg').focus()")
    await p.key('g', 4)
    await p.asked('a name for the group')
    await p.type('Water')
    await p.mouse(ASK + ".querySelector('.primary')")
    await p.answered('the group')
    m = await p.now()
    p.check([g['name'] for g in m.get('groups', [])] == ['Water'] and [c.get('group') for c in m['compartments'][:2]] == ['Water', 'Water'],
            'the group: %r' % m.get('groups'))
    # And one of them into a sub-system: the name of one there is says that it goes into that.
    await p.mouse(NODE % 'Soil', 'right')
    await p.ev("(%s)?.dispatchEvent(new PointerEvent('pointerenter', { bubbles: false }))" % (ITEM % '"Move"'))
    await p.press("[...document.querySelectorAll('.menu-item')].find((b) => /^Move into new|^New sub-system|new sub-system/i.test(b.textContent.trim()))", 'a new sub-system in its menu')
    await p.asked('a name for the sub-system')
    await p.type('Far')
    await p.wait(HINT, 'a word about the one there is')
    p.check('Far already' in await p.ev(HINT), 'the word is %r' % await p.ev(HINT))
    await p.ev('%s.select()' % BOX)
    await p.type('Deep')
    await p.comes(HINT, '', 'the word stands beside another name')
    await p.key('Enter')
    await p.answered('the sub-system')
    m = await p.now()
    p.check('Deep' in systems(m) and [c.get('system') for c in m['compartments'] if c['name'] == 'Soil'] == ['Deep'], 'moved: %r' % systems(m))


async def deletes(p):
    """A sub-system deleted: nothing before the answer, and a no unless it is a yes."""
    await p.open()
    for answer, left in (('Escape', ['Far', 'Near']), ('Enter', ['Far'])):
        await p.mouse(NODE % 'Near')
        await p.ev("document.querySelector('.graph-svg').focus()")
        await p.key('Delete')
        await p.asked('whether to')
        says = await p.ev("%s.querySelector('.ask-says').textContent" % ASK)
        p.check('Near' in await p.ev(TITLE) and '2 blocks' in says and await p.ev('!!%s' % (NODE % 'Near')), 'asked %r: %r' % (await p.ev(TITLE), says))
        await p.key(answer)
        await p.answered(answer)
        m = await p.now()
        p.check(systems(m) == left and len(m['compartments']) == (4 if len(left) == 2 else 2), 'after %s: %r' % (answer, systems(m)))
    await p.ev("document.querySelector('.graph-svg').focus()")
    await p.key('z', 4)
    await p.wait(NODE % 'Near', 'all of it back')
    # A press beside the window is a no as well.
    await p.mouse(NODE % 'Near')
    await p.ev("document.querySelector('.graph-svg').focus()")
    await p.key('Delete')
    await p.asked('whether to, again')
    for kind in ('mousePressed', 'mouseReleased'):
        await p.cmd('Input.dispatchMouseEvent', {'type': kind, 'x': 5, 'y': 600, 'button': 'left', 'clickCount': 1, 'buttons': int(kind == 'mousePressed')})
    await p.answered('a press beside it')
    p.check(systems(await p.now()) == ['Far', 'Near'], 'a press beside the window deleted it')


async def review(p):
    """Two blocks approved after one another."""
    await p.open()
    for block, comment in (('Lake', 'As in the report; table 3.'), ('Soil', '')):
        await p.ev("""[...document.querySelectorAll('#blocklist .trow')].find((r) => r.querySelector('.tname')?.textContent === %s)
          .dispatchEvent(new MouseEvent('dblclick', { bubbles: true }))""" % json.dumps(block))
        approve = "[...document.querySelectorAll('dialog.modal .qa-buttons button')].find((b) => b.textContent === 'Approve')"
        await p.wait(approve, 'the settings of ' + block)
        await p.press(approve, 'Approve')
        await p.asked('who approves ' + block)
        if block == 'Lake':
            p.check(await p.ev(BOX + '.value') == '', 'a name out of nowhere')
            await p.type('A. Reader')
            await p.key('Tab')
            await p.type(comment)
            # A box of several lines is a field like the one of one line, there and in the settings behind: a code panel's grey says it is off.
            grounds = await p.ev("""[...document.querySelectorAll('dialog[open] :is(input[type=text], textarea):not(.eq-field), #sidebar .model-desc')].filter((e) => e.getClientRects().length)
              .map((e) => [e.tagName, getComputedStyle(e).backgroundColor])""")
            p.check(len({g for _, g in grounds}) == 1 and sum(t == 'TEXTAREA' for t, _ in grounds) >= 2, 'the grounds of the boxes typed in: %r' % grounds)
        else:
            p.check(await p.ev(BOX + '.value') == 'A. Reader', 'the name is not offered for the next: %r' % await p.ev(BOX + '.value'))
        await p.key('Enter')
        await p.answered('the review of ' + block)
        await p.wait("document.querySelector('dialog.modal .qa-state.is-approved')", block + ' approved')
        await p.press("document.querySelector('dialog.modal .modal-close')", 'the way out')
        await p.wait("!document.querySelector('dialog.modal')", 'the settings gone')
    m = await p.now()
    last = [c['qa']['history'][-1] for c in m['compartments'][:2]]
    p.check([(h['status'], h['reviewer'], h['comment']) for h in last]
            == [('approved', 'A. Reader', 'As in the report; table 3.'), ('approved', 'A. Reader', '')], 'recorded: %r' % last)


async def saved(p):
    """The chart and its axes by a name, and a run that lands while the page asks."""
    await p.open()
    await p.tab('chart')
    await p.run()
    await p.press("document.querySelector('#blocklist .trow[data-key=\"b:Soil\"] .ttick')", 'the box of Soil')

    async def save_as(name, end):
        await p.press("[...document.querySelectorAll('.pick-views')].find((b) => b.getClientRects().length)", 'Views')
        await p.press(ITEM % '"Save as a view"', 'Save as a view…')
        await p.asked('its name')
        p.check(await p.ev("%s.querySelector('.primary').disabled" % ASK), 'a view with no name can be saved')
        await p.type(name)
        hint = await p.ev(HINT)
        await p.key(end)
        await p.answered(end)
        return hint

    first = await save_as('Soil alone', 'Enter')
    p.check(first == '' and [v['name'] for v in (await p.now())['view']['chart_views']] == ['Soil alone'], 'the first view: %r' % first)
    again = await save_as('Soil alone', 'Enter')
    p.check('over' in again and len((await p.now())['view']['chart_views']) == 1, 'saved over it: %r' % again)
    left = await save_as('Another', 'Escape')
    p.check(left == '' and len((await p.now())['view']['chart_views']) == 1, 'Escape saved one')
    # The axes.
    await p.set("document.querySelector('.axes-preset')", 'save')
    await p.asked('a name for the axes')
    await p.type('Whole run')
    await p.key('Enter')
    await p.answered('the axes')
    await p.comes("document.querySelector('.axes-preset').selectedOptions[0].textContent", 'Whole run', 'the axes chosen')
    # A run begun, and landing, while the page asks: the browser's own box stops everything behind it.
    await p.press("[...document.querySelectorAll('.pick-views')].find((b) => b.getClientRects().length)", 'Views')
    await p.press(ITEM % '"Save as a view"', 'Save as a view…')
    await p.asked('a name, with a run behind it')
    n = await p.ev('window.__runs')
    await p.ev("document.querySelector('#run').click()")
    await p.wait('window.__runs > %d && %s' % (n, IDLE), 'the run behind the window')
    p.check(await p.ev('!!%s' % ASK), 'the run took the question with it')
    await p.key('Escape')
    await p.answered('Escape')


async def narrow(p):
    """At the width of a phone."""
    await p.open(390, 844)
    for ask in ("m.askName({ title: 'Rename the sub-system with the longest of names', says: 'What is in it is reached by the new name from everywhere else in the model.', value: 'A_name_of_forty_letters_without_any_space', ok: 'Rename' }, () => { throw new Error('A_name_of_forty_letters_without_any_space_is_there_already'); })",
                "void m.askYes({ title: 'Delete it?', says: ['The 1,234 blocks inside go too.', 'Undo brings all of it back.'], ok: 'Delete' })",
                "m.askFor({ title: 'Label', fields: [{ key: 'a', label: 'Label', lines: 5, optional: true }, { key: 'b', label: 'Comment', optional: true }], ok: 'Set' }, () => {})"):
        await p.ev("import('./src/ui/ask.js').then((m) => { %s; })" % ask)
        await p.asked('the window')
        await p.key('Enter')
        if 'askYes' in ask:
            await p.answered('Enter')
            continue
        out = await p.ev("""(() => { const d = %s, w = d.getBoundingClientRect(), out = [];
          if (w.left < 0 || w.right > innerWidth || w.top < 0 || w.bottom > innerHeight) out.push(['the window', w.left, w.right, w.top, w.bottom]);
          for (const e of d.querySelectorAll('*')) { const b = e.getBoundingClientRect(); if (b.width && (b.left < w.left - 0.5 || b.right > w.right + 0.5)) out.push([e.className || e.tagName, b.left, b.right]); }
          return out; })()""" % ASK)
        p.check(not out, 'stands out of the window: %r' % out[:4])
        await p.key('Escape')
        await p.answered('Escape')


async def part(url, step):
    """One of them, in a window of its own: a tab behind another is not drawn, and its dialogs do not close."""
    async with websockets.connect(url, max_size=2 ** 28, ping_interval=None) as ws:
        p = Page(ws, step.__name__)
        # A context of its own, whose cache is empty: the page as it is on the disk now, whatever this Chrome has loaded before.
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
            p.check(not p.boxes, 'the browser asked in a box of its own: %r' % p.boxes)
        except Exception as e:
            at = traceback.extract_tb(e.__traceback__)
            line = next((f.lineno for f in reversed(at) if f.name == step.__name__), at[-1].lineno)
            p.failures.append('%s, line %d: %s' % (p.name, line, e))
        await p.cmd('Target.disposeBrowserContext', {'browserContextId': own}, session=False)
        return p


async def main():
    steps = [diagram, deletes, review, saved, narrow]
    # Named on the command line, those parts only.
    if sys.argv[1:]:
        steps = [s for s in steps if s.__name__ in sys.argv[1:]]
    version = json.load(urllib.request.urlopen('http://127.0.0.1:%d/json/version' % CDP))
    done = await asyncio.gather(*(part(version['webSocketDebuggerUrl'], step) for step in steps))
    passed, failures = sum(p.passed for p in done), [f for p in done for f in p.failures]
    print('%d/%d checks passed' % (passed, passed + len(failures)))
    for f in failures:
        print('  FAIL', f)
    sys.exit(1 if failures else 0)


asyncio.run(main())
