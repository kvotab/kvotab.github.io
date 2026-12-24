"""Kompartment: equations set as mathematics, in the Information view and under
the box they are typed in (kompartment/src/ui/mathview.js).

What is set is held to the numbers it stands for by kompartment/test/formula.js.
What the browser is needed for:
  - a fraction has its two parts one over the other, a power stands up, and the
    rows of a condition begin in one line; the names in one are links, by the
    mouse and by the keyboard, and a right-click on one opens that block's menu;
  - a compartment has its rate of change, with the rates it names below it and
    what the letters stand for; a long one waits until it is asked for;
  - one button turns them all into what was typed, there and under the boxes, the
    browser remembers it, and another turns them back;
  - an equation is copied as LaTeX, as MathML that a reader of XML takes, and as
    it was typed, and it is said when the browser keeps the clipboard;
  - a long sum goes on to another line and a wide fraction into smaller print, or
    slides in its row, without making the panel wider; given room it grows back;
  - under a box the equation follows each key; half typed it pales and stays, a
    name nobody has is red, a plain one is not repeated; a box that opens over the
    form takes it along, and nothing else in the form moves;
  - on a phone the equation of the block picked is seen, inside the panel;
  - and the page raised nothing.

Serve the repository and start headless Chrome (the recipe is in README.md), by
default on ports 8765 and 9222; SITE_HTTP_PORT and SITE_CDP_PORT choose others.
Name parts on the command line to run those alone. Exit status is 0 when every
check passes.
"""
import asyncio, json, os, sys, time, traceback, urllib.request
import websockets

HTTP = int(os.environ.get('SITE_HTTP_PORT', '8765'))
CDP = int(os.environ.get('SITE_CDP_PORT', '9222'))
PAGE = 'http://127.0.0.1:%d/kompartment/index.html?theme=light' % HTTP

# Every error, and what is put on the clipboard -- or refused, where a test has it so.
PRELUDE = """window.__errors = []; window.__copied = []; window.__refuse = false;
addEventListener('error', e => window.__errors.push(String(e.message)));
addEventListener('unhandledrejection', e => window.__errors.push('rejected: ' + e.reason));
Object.defineProperty(Navigator.prototype, 'clipboard', { configurable: true, get: () => ({
  writeText: async (t) => { if (window.__refuse) throw new DOMException('no', 'NotAllowedError'); window.__copied.push(t); } }) });"""

TYPED = 'Soil/(rootDepth*(1 + rho_b*Kd/waterContent))'
MODEL = {
    'name': 'Equations', 'nuclides': ['U-238', 'U-234', 'Th-230'],
    'simulation': {'start_time': 0, 'end_time': 100, 'output_points': 5, 'rtol': 1e-6, 'abstol': 1e-9, 'time_unit': 'year'},
    'parameters': [{'name': n, 'value': 1, 'index_lists': []} for n in ('rootDepth', 'rho_b', 'waterContent', 'percolation', 'erosionRate')]
                  + [{'name': 'Kd', 'value': 1}],
    'compartments': [{'name': 'Soil', 'initial': '1'}, {'name': 'Lake', 'initial': '0'}] + [{'name': 'Box%d' % (k + 1), 'initial': '0'} for k in range(13)],
    'transfers': [{'name': 'Leach', 'from': 'Soil', 'to': 'Lake', 'rate': 'percolation/(rootDepth*(waterContent + rho_b*Kd))'},
                  {'name': 'Up', 'from': 'Lake', 'to': 'Soil', 'rate': '0.01'}]
                 + [{'name': 'T%d' % (k + 1), 'from': 'Lake', 'to': 'Box%d' % (k + 1), 'rate': '0.0%d' % (10 + k)} for k in range(13)],
    'expressions': [{'name': 'Conc', 'equation': TYPED},
                    {'name': 'Which', 'equation': 'if(time() < 10, percolation^2, sqrt(erosionRate))'},
                    {'name': 'Plain', 'equation': 'Soil + Lake'},
                    {'name': 'Long', 'equation': 'Soil*percolation + Lake*erosionRate + Box1*rootDepth + Box2*waterContent + Box3*percolation - Box4*erosionRate'},
                    {'name': 'Wide', 'equation': '(percolation + erosionRate + rootDepth + waterContent + rho_b + Soil + Lake + Box1 + Box2)/(1 + percolation*erosionRate*rootDepth*waterContent)'}],
}
CONC = (r'\mathit{Conc}_{i} = \frac{\mathit{Soil}_{i}}{\mathit{rootDepth} \cdot \left(1 + '
        r'\frac{\rho_{\mathrm{b}} \cdot K_{\mathrm{d},i}}{\mathit{waterContent}}\right)}')
CHANGE = (r'\frac{\mathrm{d} \mathit{Soil}_{i}}{\mathrm{d} t} &= 0.01 \cdot \mathit{Lake}_{i} - \mathit{Leach}_{i} \cdot \mathit{Soil}_{i} - \lambda_{i} \cdot \mathit{Soil}_{i}'
          r' + \lambda_{i} \cdot \sum_{p \to i} b_{p \to i} \cdot \mathit{Soil}_{p}')

NAME = "document.querySelector('#info .info-name')?.textContent.trim()"
ROW = "[...document.querySelectorAll('#info .info-equation')].find((r) => r.querySelector('.info-label')?.textContent.trim() === %s)"
TOP = "[...document.querySelectorAll('dialog.modal[open]:not(.is-info-window)')].at(-1)"
SMALL = "[...%s.querySelectorAll('button')].find((b) => b.textContent.trim() === %s)"
FLASH = "document.querySelector('#flash').hidden ? '' : document.querySelector('#flash').textContent.trim()"
BOX = "(() => { const b = (%s).getBoundingClientRect(); return { left: b.left, top: b.top, right: b.right, bottom: b.bottom, w: b.width, h: b.height }; })()"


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
        reply = await self.cmd('Runtime.evaluate', {'expression': expression, 'awaitPromise': True, 'returnByValue': True, 'timeout': 60000})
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

    async def still(self, expression, frames=4):
        """A value that is on its way, once it is the same for a few drawings of the page."""
        return await self.ev("""new Promise((done) => { let was, same = 0, left = 400;
          const look = () => { const now = JSON.stringify(%s); same = now === was ? same + 1 : 0; was = now;
            if (same >= %d || !left--) done(JSON.parse(now ?? 'null')); else requestAnimationFrame(look); }; look(); })""" % (expression, frames))

    def check(self, condition, message):
        if condition:
            self.passed += 1
        else:
            self.failures.append('%s: %s' % (self.name, message))

    async def set(self, expression, value):
        await self.ev("""(() => { const e = %s; e.value = %s; e.dispatchEvent(new Event('input', { bubbles: true }));
          e.dispatchEvent(new Event('change', { bubbles: true })); })()""" % (expression, json.dumps(value)))

    async def press(self, expression, what):
        await self.wait(expression, what)
        await self.ev('(%s).click()' % expression)

    async def at(self, expression, button='left', clicks=1):
        """A press of the mouse itself, in the middle of something."""
        await self.ev("(%s).scrollIntoView({ block: 'nearest' })" % expression)
        b = await self.still(BOX % expression)
        x, y = (b['left'] + b['right']) / 2, (b['top'] + b['bottom']) / 2
        await self.cmd('Input.dispatchMouseEvent', {'type': 'mouseMoved', 'x': x, 'y': y})
        for k in range(1, clicks + 1):
            for kind in ('mousePressed', 'mouseReleased'):
                await self.cmd('Input.dispatchMouseEvent', {'type': kind, 'x': x, 'y': y, 'button': button, 'clickCount': k})

    async def key(self, key, vk):
        for kind in ('rawKeyDown', 'keyUp'):
            await self.cmd('Input.dispatchKeyEvent', {'type': kind, 'key': key, 'code': key, 'windowsVirtualKeyCode': vk, 'nativeVirtualKeyCode': vk})

    async def typed(self, text):
        await self.cmd('Input.insertText', {'text': text})

    async def tab(self, name):
        await self.press("document.querySelector('.tab[data-tab=\"%s\"]')" % name, 'the %s tab' % name)

    async def size(self, width, height, mobile=False):
        await self.cmd('Emulation.setDeviceMetricsOverride', {'width': width, 'height': height, 'deviceScaleFactor': 1, 'mobile': mobile})

    async def open(self, width=1500, height=1000, mobile=False):
        """The page with the model above in it, on the diagram."""
        await self.size(width, height, mobile)
        await self.cmd('Page.navigate', {'url': PAGE})
        await self.wait("document.title.includes(' — Kompartment')", 'the page')
        await self.tab('model')
        await self.wait("document.querySelector('#json').value.length > 100", 'the model as text')
        await self.set("document.querySelector('#json')", json.dumps(MODEL))
        await self.press("document.querySelector('#apply:not(:disabled)')", 'Apply')
        await self.wait("document.querySelector('#apply').disabled", 'the model taken')
        await self.tab('build')

    async def pick(self, name):
        """A block picked in the tree, and its page in the Information view."""
        await self.press("[...document.querySelectorAll('#blocklist .trow .tname')].find((n) => n.textContent.trim() === %s)" % json.dumps(name), name + ' in the tree')
        await self.wait("%s === %s" % (NAME, json.dumps(name)), 'the page of ' + name)

    async def settings(self, name):
        await self.ev("[...document.querySelectorAll('dialog.modal[open]')].reverse().forEach((d) => d.querySelector('.modal-close').click())")
        await self.wait("!document.querySelector('dialog.modal')", 'the windows gone')
        row = "[...document.querySelectorAll('#blocklist .trow .tname')].find((n) => n.textContent.trim() === %s)" % json.dumps(name)
        await self.wait(row, name + ' in the tree')
        await self.ev("(%s).dispatchEvent(new MouseEvent('dblclick', { bubbles: true, detail: 2 }))" % row)
        await self.wait("%s?.querySelector('textarea.eq-field')" % TOP, 'the settings of ' + name)


async def view(p):
    """How they stand on the page, and where the names in them go."""
    await p.open()
    await p.pick('Conc')
    row = ROW % json.dumps('Equation')
    await p.wait(row + "?.querySelector('.math-eq math mfrac')", 'the equation')
    stands = await p.still("""(() => { const f = (%s).querySelector('mfrac'), r = (n) => n.getBoundingClientRect(), [over, under] = [...f.children].map(r);
      const nested = r(f.querySelector('mfrac')); return { above: over.bottom <= under.top + 1, middle: Math.abs((over.left + over.right) / 2 - (under.left + under.right) / 2) < 2,
        inside: nested.top >= under.top - 1 && nested.bottom <= under.bottom + 1, high: r(f).height > 30 }; })()""" % row)
    p.check(all(stands.values()), 'the fraction stands wrong: %r' % stands)
    names = await p.ev("[...(%s).querySelectorAll('.math-link')].map((n) => [n.getAttribute('aria-label'), n.getAttribute('role'), n.tabIndex])" % row)
    p.check(names == [[n, 'link', 0] for n in ('Soil, compartment', 'rootDepth, parameter', 'rho_b, parameter', 'Kd, parameter', 'waterContent, parameter')], 'the links: %r' % names)
    await p.comes("[...document.querySelectorAll('#info .math-legend dd')].map((d) => d.textContent)", ['Radionuclides'], 'what the letters stand for')

    link = "[...(%s).querySelectorAll('.math-link')].find((n) => n.getAttribute('aria-label') === %s)"
    # Read before the press, which draws the page anew.
    await p.at(link % (row, json.dumps('Kd, parameter')))
    await p.comes(NAME, 'Kd', 'a press on Kd goes to')
    p.check(await p.ev("!!document.querySelector('#blocklist .trow[aria-selected=\"true\"] .tname') && document.querySelector('#blocklist .trow[aria-selected=\"true\"] .tname').textContent.trim() === 'Kd'"), 'the tree has not gone along')
    await p.press("[...document.querySelectorAll('#info .info-arrow')].find((b) => b.textContent === '←')", 'the way back')
    await p.comes(NAME, 'Conc', 'back')
    await p.ev("(%s).focus()" % (link % (row, json.dumps('waterContent, parameter'))))
    await p.key('Enter', 13)
    await p.comes(NAME, 'waterContent', 'Enter goes to')
    await p.pick('Conc')
    await p.ev("(%s).focus()" % (link % (row, json.dumps('Soil, compartment'))))
    await p.key(' ', 32)
    await p.comes(NAME, 'Soil', 'the space bar goes to')
    await p.pick('Conc')
    await p.at(link % (row, json.dumps('rootDepth, parameter')), 'right')
    await p.wait("document.querySelector('.menu-layer .menu-title')", 'the menu of a name')
    p.check('rootDepth' in (await p.ev("document.querySelector('.menu-layer .menu-title').textContent")), 'the menu is another block’s')
    await p.key('Escape', 27)
    await p.wait("!document.querySelector('.menu-layer')", 'the menu gone')

    # A condition: its rows begin in one line, and its power and root stand as such.
    await p.pick('Which')
    row = ROW % json.dumps('Equation')
    rows = await p.still("""(() => { const m = [...(%s).querySelectorAll('.math-cases mtr')].map((r) => [...r.children].map((c) => { const b = c.firstElementChild.getBoundingClientRect(); return [b.left, b.top]; }));
      const up = (%s).querySelector('msup'); const [base, power] = [...up.children].map((n) => n.getBoundingClientRect());
      return { first: Math.abs(m[0][0][0] - m[1][0][0]), when: Math.abs(m[0][1][0] - m[1][1][0]), below: m[1][0][1] > m[0][0][1] + 8, up: power.bottom < base.bottom - 2 && power.height < base.height, root: !!(%s).querySelector('msqrt') }; })()""" % (row, row, row))
    p.check(rows['first'] < 1 and rows['when'] < 1 and rows['below'] and rows['up'] and rows['root'], 'the condition stands wrong: %r' % rows)


async def change(p):
    """What nobody typed: the flux of a transfer and the rate of change of a compartment."""
    await p.open()
    await p.pick('Leach')
    await p.wait((ROW % json.dumps('Flux')) + "?.querySelector('.math-eq')", 'the flux')
    p.check((await p.ev("[...(%s).querySelectorAll('.math-link')].map((n) => n.getAttribute('aria-label'))" % (ROW % json.dumps('Flux')))) == ['Soil, compartment'], 'what the flux is made of')
    await p.pick('Soil')
    rate = ROW % json.dumps('Rate of change')
    await p.wait(rate + "?.querySelector('.math-eq')", 'the rate of change')
    p.check(await p.ev("(%s).querySelectorAll('.math-where').length" % rate) == 1, 'the rate it names is not below it')
    p.check('Leach, transfer' in await p.ev("[...(%s).querySelectorAll('.math-where .math-link, .math-eq .math-link')].map((n) => n.getAttribute('aria-label'))" % rate), 'the transfer in it is no link')
    letters = await p.ev("[...document.querySelectorAll('#info .math-legend dd')].map((d) => d.textContent)")
    p.check(letters[:1] == ['Radionuclides'] and any('decay constant' in t for t in letters) and any('each nuclide that decays to it' in t for t in letters), 'the letters: %r' % letters)
    # Seventeen terms wait to be asked for, and come with their letters and fitted.
    await p.pick('Lake')
    p.check(await p.ev("!(%s).querySelector('.math-eq')" % rate), 'a long one is there unasked')
    await p.press(SMALL % ("(%s)" % rate, json.dumps('show all 17 terms')), 'the button of a long one')
    await p.wait(rate + "?.querySelector('.math-eq')", 'the long one')
    long = await p.still("""(() => { const e = (%s).querySelector('.math-eq'), m = [...e.querySelectorAll('math')].map((n) => n.getBoundingClientRect());
      return { lines: new Set(m.map((b) => Math.round(b.bottom / 12))).size, over: e.scrollWidth - e.clientWidth, letters: document.querySelectorAll('#info .math-legend').length, decay: /decay constant/.test(document.querySelector('#info .math-legend').textContent) }; })()""" % rate)
    p.check(long['lines'] >= 4 and long['over'] <= 1 and long['letters'] == 1 and long['decay'], 'the long one: %r' % long)


async def switch(p):
    """As typed, and as mathematics again: everywhere, and remembered."""
    await p.open()
    await p.pick('Conc')
    row = ROW % json.dumps('Equation')
    await p.press(SMALL % ("(%s)" % row, json.dumps('as typed')), 'the switch')
    await p.wait(row + "?.querySelector('.info-code')", 'the equation as it was typed')
    p.check((await p.ev("(%s).querySelector('.info-code').textContent" % row)) == TYPED and await p.ev("!document.querySelector('#info .math-eq')"), 'what is there instead')
    await p.settings('Conc')
    p.check(await p.ev("!%s.querySelector('.math-read')" % TOP), 'the line under the box is still there')
    await p.open()
    await p.pick('Conc')
    await p.wait(row + "?.querySelector('.info-code')", 'the choice remembered')
    await p.press(SMALL % ("(%s)" % row, json.dumps('as mathematics')), 'the switch back')
    await p.wait(row + "?.querySelector('.math-eq')", 'mathematics again')
    await p.settings('Conc')
    await p.wait("%s.querySelector('.math-read .math-eq')" % TOP, 'the line under the box again')
    p.check(True, '')


async def copied(p):
    """LaTeX, MathML and the text."""
    await p.open()
    await p.pick('Conc')
    row = ROW % json.dumps('Equation')
    item = "[...document.querySelectorAll('.menu-layer .menu-item')].find((b) => b.querySelector('.menu-label').textContent.startsWith(%s))"
    await p.press(SMALL % ("(%s)" % row, json.dumps('copy')), 'copy')
    await p.press(item % json.dumps('Copy as LaTeX'), 'as LaTeX')
    await p.comes('window.__copied.at(-1)', CONC, 'the LaTeX')
    await p.comes(FLASH, 'The equation in LaTeX is on the clipboard.', 'what is said of it')
    # The menu by the right button, beside the names of the equation.
    await p.ev("(%s).querySelector('.math-eq').dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 200, clientY: 700 }))" % row)
    await p.press(item % json.dumps('Copy as MathML'), 'as MathML')
    await p.wait("window.__copied.at(-1).startsWith('<math')", 'the MathML')
    xml = await p.ev("""(() => { const d = new DOMParser().parseFromString(window.__copied.at(-1), 'application/xml'); return { bad: !!d.querySelector('parsererror'), root: d.documentElement.localName,
      ns: d.documentElement.namespaceURI, fracs: d.getElementsByTagName('mfrac').length, text: d.documentElement.textContent }; })()""")
    p.check(xml == {'bad': False, 'root': 'math', 'ns': 'http://www.w3.org/1998/Math/MathML', 'fracs': 2, 'text': 'Conci=SoilirootDepth⋅(1+ρb⋅Kd,iwaterContent)'}, 'the MathML: %r' % xml)
    await p.press(SMALL % ("(%s)" % row, json.dumps('copy')), 'copy')
    await p.press(item % json.dumps('Copy as typed'), 'as typed')
    await p.comes('window.__copied.at(-1)', TYPED, 'the text')
    # A rate of change with the rate it names.
    await p.pick('Soil')
    await p.press(SMALL % ("(%s)" % (ROW % json.dumps('Rate of change')), json.dumps('copy')), 'copy, of the rate of change')
    await p.press(item % json.dumps('Copy as LaTeX, with the one below it'), 'both')
    await p.wait('window.__copied.at(-1).startsWith(%s)' % json.dumps(r'\begin{aligned}'), 'both in one')
    both = (await p.ev('window.__copied.at(-1)')).split('\n')
    p.check(len(both) == 4 and both[1] == CHANGE + ' \\\\' and both[2].startswith(r'\mathit{Leach}_{i} &= \frac{') and both[3] == r'\end{aligned}', 'both in one: %r' % both)
    await p.ev('window.__refuse = true')
    await p.press(SMALL % ("(%s)" % (ROW % json.dumps('Rate of change')), json.dumps('copy')), 'copy again')
    await p.press(item % json.dumps('Copy as LaTeX'), 'as LaTeX')
    await p.comes(FLASH, 'The browser kept the clipboard to itself.', 'what is said when it is refused')


async def fitted(p):
    """The width of the panel is the panel's."""
    await p.open()
    row = ROW % json.dumps('Equation')
    look = """(() => { const e = (%s).querySelector('.math-eq'), m = [...e.querySelectorAll('math')].map((n) => n.getBoundingClientRect());
      return { lines: new Set(m.map((b) => Math.round(b.bottom / 12))).size, over: e.scrollWidth - e.clientWidth, print: getComputedStyle(e).fontSize, slides: e.classList.contains('is-sliding'),
        panel: Math.round(document.querySelector('#info').getBoundingClientRect().width), body: document.querySelector('#info .info-body')?.scrollWidth - document.querySelector('#info .info-body')?.clientWidth }; })()""" % row
    await p.pick('Plain')
    await p.wait(row + "?.querySelector('.math-eq')", 'a short one')
    plain = await p.still(look)
    p.check(plain['lines'] == 1 and plain['print'] == '14px' and not plain['slides'], 'a short one: %r' % plain)
    await p.pick('Long')
    long = await p.still(look)
    p.check(long['lines'] >= 3 and long['over'] <= 1 and not long['slides'] and long['panel'] == plain['panel'], 'a long sum: %r, beside %r' % (long, plain))
    await p.pick('Wide')
    wide = await p.still(look)
    p.check(wide['slides'] and wide['over'] > 40 and wide['print'] == '11px' and wide['panel'] == plain['panel'] and wide['body'] <= 0, 'a wide fraction: %r, beside %r' % (wide, plain))
    slid = await p.ev("(() => { const e = (%s).querySelector('.math-eq'); e.scrollLeft = 1000; return e.scrollLeft; })()" % row)
    p.check(slid > 40, 'it does not slide: %r' % slid)
    # Out in a window of its own, made wide, it is full print again; and small once more in a narrow one.
    await p.press("document.querySelector('#info .info-pop')", 'the way out into a window')
    win = "document.querySelector('dialog.is-info-window')"
    await p.wait(win + "?.querySelector('.math-eq')", 'the window')
    seen = "(() => { const e = %s.querySelector('.math-eq'); return [getComputedStyle(e).fontSize, e.classList.contains('is-sliding')]; })()" % win
    await p.ev(win + ".style.width = '1100px'")
    await p.comes(seen, ['14px', False], 'given room')
    await p.ev(win + ".style.width = '330px'")
    await p.comes(seen, ['11px', True], 'and in a narrow window')
    await p.press(win + ".querySelector('.info-pop, .modal-close')", 'the way back')
    await p.wait("!%s" % win, 'the window gone')


async def under(p):
    """The line under a box, as it is typed."""
    await p.open()
    await p.settings('Conc')
    field, read = TOP + ".querySelector('textarea.eq-field')", TOP + ".querySelector('.math-read')"
    seen = "(() => { const n = %s; return n.hidden ? null : { text: n.textContent, old: n.classList.contains('is-old'), gone: [...n.querySelectorAll('.math-gone')].map((g) => g.textContent), links: n.querySelectorAll('.math-link').length }; })()" % read
    await p.wait(read + "?.querySelector('mfrac')", 'the equation under its box')
    # At rest, right under the box, inside its column.
    rest = await p.still("(() => { const f = (%s).getBoundingClientRect(), r = (%s).getBoundingClientRect(); return [Math.round(r.top - f.bottom), r.left >= f.left - 1 && r.right <= f.right + 1]; })()" % (field, read))
    p.check(rest == [0, True], 'at rest it stands %r' % rest)
    p.check(await p.ev(TOP + ".querySelectorAll('.insp-entry .math-read').length") == 0, 'the rows of the grid have one each')

    await p.at(field)
    await p.ev("(%s).select()" % field)
    await p.typed('Soil^2/(rootDepth + 1')
    await p.wait("(%s).classList.contains('is-old')" % read, 'a half typed one paled')
    p.check('waterContent' in (await p.ev(seen))['text'], 'what could be read last is gone')
    await p.typed(')')
    await p.comes(seen, {'text': 'Soili2rootDepth+1', 'old': False, 'gone': [], 'links': 0}, 'typed to its end')
    await p.ev("(%s).select()" % field)
    await p.typed('Soil^2/(rootDepht + 1)')
    await p.comes(seen, {'text': 'Soili2rootDepht+1', 'old': False, 'gone': ['rootDepht'], 'links': 0}, 'a name nobody has')
    p.check(await p.ev("getComputedStyle((%s).querySelector('.math-gone')).color !== getComputedStyle(%s).color" % (read, read)), 'it is not told apart')
    for plain in ('0.25', 'Soil', 'Soil + Lake - 1', ''):
        await p.ev("(%s).select()" % field)
        await (p.typed(plain) if plain else p.key('Backspace', 8))
        await p.comes(seen, None, '%r is repeated' % plain)

    # A long one opens the box over the form, and takes the line along; the rest stays where it is.
    await p.ev("(%s).select()" % field)
    where = "(() => { const d = %s, f = (%s).getBoundingClientRect(), r = (%s).getBoundingClientRect(); return { after: Math.round(r.top - f.bottom), tall: Math.round(f.height), lifted: (%s).classList.contains('is-lifted'), " \
            "grid: Math.round(d.querySelector('.insp-entries, .insp-entry').getBoundingClientRect().top) }; })()" % (TOP, field, read, read)
    await p.typed('Soil/(rootDepth*(1 + rho_b*Kd/waterContent))')
    one = await p.still(where)
    await p.typed(' + Soil/(rootDepth*(1 + rho_b*Kd/waterContent)) + Soil/(rootDepth*(1 + rho_b*Kd/waterContent))')
    more = await p.still(where)
    p.check(more['tall'] > one['tall'] + 10 and more['lifted'] and abs(more['after']) <= 1, 'under an open box: %r' % more)
    p.check(await p.ev("(() => { const r = (%s).getBoundingClientRect(), at = document.elementFromPoint(r.left + r.width / 2, r.bottom - 6); return (%s).contains(at); })()" % (read, read)), 'it is covered by the form')
    # Shut, and opened again with nothing typed: the same form either way.
    await p.ev('document.activeElement.blur()')
    await p.wait("!(%s).classList.contains('is-lifted')" % read, 'the box shut')
    # What it comes to at the start is worked out a moment after an edit, and has a line of its own.
    await p.wait(TOP + ".querySelector('.insp-atstart:not([hidden])')", 'what it comes to')
    shut = await p.still(where, frames=12)
    await p.at(field)
    await p.wait("(%s).classList.contains('is-lifted')" % read, 'the box open again')
    again = await p.still(where)
    p.check(abs(shut['after']) <= 1 and shut['tall'] < 30 and again['tall'] > 40 and again['grid'] == shut['grid'], 'the form moves as the box opens: %r, then %r' % (shut, again))


async def phone(p):
    """The equation of the block picked, on a phone held upright."""
    await p.cmd('Emulation.setTouchEmulationEnabled', {'enabled': True, 'maxTouchPoints': 5})
    await p.open(390, 760, True)
    await p.wait("document.documentElement.classList.contains('is-compact')", 'the small layout')
    await p.press("document.querySelector('.pane-toggle')", 'the panel')
    await p.wait("document.querySelector('main').classList.contains('has-drawer')", 'the panel open')
    for name in ('Conc', 'Wide', 'Long'):
        await p.pick(name)
        await p.wait((ROW % json.dumps('Equation')) + "?.querySelector('.math-eq')", 'the equation of ' + name)
        at = await p.still("""(() => { const e = document.querySelector('#info .math-eq').getBoundingClientRect(), s = document.querySelector('#sidebar').getBoundingClientRect();
          return { seen: e.top >= s.top && Math.min(e.bottom, e.top + 40) <= s.bottom, inside: e.left >= s.left && e.right <= s.right, page: document.documentElement.scrollWidth, tree: Math.round(document.querySelector('#blocklist').getBoundingClientRect().height) }; })()""")
        p.check(at['seen'] and at['inside'] and at['page'] <= 390 and at['tree'] >= 200, '%s on a phone: %r' % (name, at))
    # In the settings too: the box, and the equation under it.
    await p.settings('Which')
    await p.wait(TOP + ".querySelector('.math-read .math-cases')", 'the settings')
    inside = await p.still("(() => { const d = %s.getBoundingClientRect(), r = %s.querySelector('.math-read').getBoundingClientRect(); return [d.left >= 0 && d.right <= innerWidth, r.left >= d.left && r.right <= d.right]; })()" % (TOP, TOP))
    p.check(inside == [True, True], 'the settings on a phone: %r' % inside)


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
        except Exception as e:
            at = traceback.extract_tb(e.__traceback__)
            line = next((f.lineno for f in reversed(at) if f.name == step.__name__), at[-1].lineno)
            p.failures.append('%s, line %d: %s' % (p.name, line, e))
        await p.cmd('Target.disposeBrowserContext', {'browserContextId': own}, session=False)
        return p


async def main():
    steps = [view, change, switch, copied, fitted, under, phone]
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
