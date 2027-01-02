#!/usr/bin/env python3
"""rdc.html's aids in a real browser: finding a nuclide, a nuclide's card, the
chain by the keyboard, the time the circles show, the table, the addresses,
the pictures and files, a phone, and the smaller things about them.

test-rdc-rules.js and test-rdc-data.js prove the rules, which have no page in
them. This proves the wiring, with real keys, a real mouse and a real finger:
that what is pressed reaches the rule, and that what the rule answers is what
the page then shows. What a chain decays to is worked out here again, from the
half-lives, for strontium-90, yttrium-90 and stable zirconium-90.

Eleven parts, each in a tab of its own: search, typing, card, keys, time,
table, address, sources, save, phone, small. All of them, or those named:

    python3 resources/tests/site/test-chrome-rdc-aids.py
    python3 resources/tests/site/test-chrome-rdc-aids.py card phone

Serve the repository and start headless Chrome (the recipe is in README.md),
by default on ports 8765 and 9222; SITE_HTTP_PORT and SITE_CDP_PORT choose
others. The workbook is read with openpyxl. Nothing of the test's reaches the
real clipboard or a real file: the page is given stand-ins for both, and what
it hands them is what is read. Nothing is given a length of time to happen in:
the page is asked until the thing is so.

Exit status is 0 when every check passes.
"""
import asyncio
import base64
import io
import json
import math
import os
import re
import sys
import time
import traceback
import urllib.request
import xml.etree.ElementTree as ET

import openpyxl
import websockets

HTTP = int(os.environ.get('SITE_HTTP_PORT', '8765'))
CDP = int(os.environ.get('SITE_CDP_PORT', '9222'))
ORIGIN = f'http://127.0.0.1:{HTTP}'
URL = ORIGIN + '/rdc.html'
LIMIT = float(os.environ.get('SITE_WAIT', '30'))
ASK = 0.04

checks = 0
failures = []


def check(label, got, want=True):
    global checks
    checks += 1
    ok = got == want
    print(f'{"ok  " if ok else "FAIL"}  {label}' + ('' if ok else f': {got!r} (expected {want!r})'))
    if not ok:
        failures.append(label)


def close(label, got, want, within=1e-9):
    """A number that is another to a share of it."""
    ok = isinstance(got, (int, float)) and abs(got - want) <= within * abs(want)
    check(label if ok else f'{label}: {got!r}, expected {want!r}', ok)


# ── What the page should come to ─────────────────────────────────────────────
YEAR_DAYS = 365.242196
YEAR = YEAR_DAYS * 86400
AVOGADRO = 6.02214076e23
SR, Y = math.log(2) / 28.79, math.log(2) / 0.007312499     # per year, ICRP 107's half-lives
MASS = {'Sr-90': 89.90772787, 'Y-90': 89.907141749, 'Zr-90': 89.904698755}


def strontium(years, sr=1.0, y=0.0):
    """Sr-90's chain after some years, from becquerels of the two that decay: activities (Bq) and moles."""
    a = sr * math.exp(-SR * years)
    b = y * math.exp(-Y * years) + sr * Y / (Y - SR) * (math.exp(-SR * years) - math.exp(-Y * years))
    mol = lambda bq, per_year: bq / per_year * YEAR / AVOGADRO
    amounts = {'Sr-90': mol(a, SR), 'Y-90': mol(b, Y)}
    amounts['Zr-90'] = mol(sr, SR) + mol(y, Y) - amounts['Sr-90'] - amounts['Y-90']
    return {'Sr-90': a, 'Y-90': b, 'Zr-90': 0.0}, amounts


RAISED = str.maketrans('⁻⁰¹²³⁴⁵⁶⁷⁸⁹', '-0123456789')


def number(text):
    """A number as the page writes it to be read: 3.66×10¹⁰."""
    m = re.match(r'^≈?\s*([\d.]+)(?:×10([⁻⁰¹²³⁴⁵⁶⁷⁸⁹]+))?', str(text or '').strip())
    return float(m.group(1)) * 10 ** int((m.group(2) or '0').translate(RAISED)) if m else math.nan


# ── The browser ──────────────────────────────────────────────────────────────
# What every document starts with: stand-ins for the clipboard and for
# FileSaver's saveAs, which it leaves alone where there is one already.
STANDINS = r"""
(() => {
  window.__clip = { text: null, picture: null, refuse: false };
  window.__saved = [];
  const no = () => Promise.reject(new DOMException('Write permission denied.', 'NotAllowedError'));
  const C = navigator.clipboard && Object.getPrototypeOf(navigator.clipboard);
  if (C) {
    C.writeText = async function (text) { if (window.__clip.refuse) return no(); window.__clip.text = String(text); };
    C.write = async function (items) {
      if (window.__clip.refuse) return no();
      window.__clip.picture = await items[0].getType('image/png');
    };
    C.readText = C.read = async function () { return no(); };
  }
  window.saveAs = (blob, name) => { window.__saved.push({ blob, name }); };
  window.__data = async (blob) => {
    const bytes = new Uint8Array(await blob.arrayBuffer());
    let text = '';
    for (let i = 0; i < bytes.length; i += 8192) text += String.fromCharCode.apply(null, bytes.subarray(i, i + 8192));
    return btoa(text);
  };
  /* A picture's size, and the colours at its corner and down its middle. */
  window.__picture = async (blob) => {
    const image = await createImageBitmap(blob);
    const canvas = new OffscreenCanvas(image.width, image.height), ctx = canvas.getContext('2d', { willReadFrequently: true });
    ctx.drawImage(image, 0, 0);
    const dots = ctx.getImageData(0, 0, image.width, image.height).data, seen = {};
    for (let i = 0; i < dots.length; i += 4) { const k = dots[i] + ',' + dots[i + 1] + ',' + dots[i + 2] + ',' + dots[i + 3]; seen[k] = (seen[k] || 0) + 1; }
    const most = Object.entries(seen).sort((p, q) => q[1] - p[1])[0];
    return { type: blob.type, width: image.width, height: image.height, corner: [...dots.slice(0, 4)], most: most[0], share: most[1] / (dots.length / 4), colours: Object.keys(seen).length };
  };
})();
"""

ALT, CTRL, META, SHIFT = 1, 2, 4, 8
KEYS = {
    'Enter': (13, 'Enter', '\r'), 'Escape': (27, 'Escape', None), 'Tab': (9, 'Tab', None), ' ': (32, 'Space', ' '),
    'ArrowLeft': (37, 'ArrowLeft', None), 'ArrowUp': (38, 'ArrowUp', None), 'ArrowRight': (39, 'ArrowRight', None), 'ArrowDown': (40, 'ArrowDown', None),
    'Home': (36, 'Home', None), 'End': (35, 'End', None), 'F10': (121, 'F10', None), 'Backspace': (8, 'Backspace', None),
    '/': (191, 'Slash', '/'), '+': (187, 'Equal', '+'), '-': (189, 'Minus', '-'), '0': (48, 'Digit0', '0'),
    '.': (190, 'Period', '.'), ',': (188, 'Comma', ','), ';': (186, 'Semicolon', ';'),
}

READY = """typeof CY !== 'undefined' && document.readyState === 'complete' && typeof elementTree === 'function' && !dbLoading
  && !!elementTree() && !!$('#search-input').data('custom-catcomplete') && CHARTDIALOG.hasClass('ui-dialog-content')
  && (CY.nodes().length > 0 || document.getElementById('info').classList.contains('show'))"""


class Browser:
    def __init__(self, ws):
        self.ws, self.n, self.waiting, self.pages = ws, 0, {}, {}
        self.task = asyncio.ensure_future(self.read())

    async def read(self):
        async for raw in self.ws:
            m = json.loads(raw)
            if 'id' in m:
                f = self.waiting.pop(m['id'], None)
                if f and not f.done():
                    f.set_result(m)
            elif m.get('sessionId') in self.pages:
                self.pages[m['sessionId']].heard(m)

    async def cmd(self, method, params=None, session=None):
        self.n += 1
        message = {'id': self.n, 'method': method, 'params': params or {}}
        if session:
            message['sessionId'] = session
        f = self.waiting[self.n] = asyncio.get_event_loop().create_future()
        await self.ws.send(json.dumps(message))
        r = await asyncio.wait_for(f, 120)
        if 'error' in r:
            raise RuntimeError(f'{method}: {r["error"]}')
        return r['result']


class Page:
    """A tab of its own, with nothing kept from an earlier visit."""

    def __init__(self, browser):
        self.b, self.errors, self.boxes = browser, [], 0

    def heard(self, m):
        if m['method'] == 'Runtime.exceptionThrown':
            d = m['params']['exceptionDetails']
            self.errors.append(str(d.get('exception', {}).get('description') or d.get('text'))[:300])
        elif m['method'] == 'Runtime.consoleAPICalled' and m['params']['type'] in ('error', 'assert'):
            self.errors.append('console: ' + ' '.join(str(a.get('value', a.get('description', ''))) for a in m['params']['args'])[:300])
        elif m['method'] == 'Page.javascriptDialogOpening':
            # A box of the browser's own: counted, and answered so that the run goes on.
            self.boxes += 1
            asyncio.ensure_future(self.cmd('Page.handleJavaScriptDialog', {'accept': True}))

    async def open(self, address='', width=1400, height=900, mobile=False, scheme='light', fresh=True):
        self.target = (await self.b.cmd('Target.createTarget', {'url': 'about:blank'}))['targetId']
        self.s = (await self.b.cmd('Target.attachToTarget', {'targetId': self.target, 'flatten': True}))['sessionId']
        self.b.pages[self.s] = self
        for method in ('Page.enable', 'Runtime.enable', 'Network.enable'):
            await self.cmd(method)
        await self.cmd('Network.setCacheDisabled', {'cacheDisabled': True})
        await self.cmd('Page.addScriptToEvaluateOnNewDocument', {'source': STANDINS})
        await self.cmd('Emulation.setEmulatedMedia', {'features': [{'name': 'prefers-color-scheme', 'value': scheme}]})
        await self.cmd('Emulation.setFocusEmulationEnabled', {'enabled': True})
        await self.size(width, height, mobile)
        if fresh:
            await self.cmd('Storage.clearDataForOrigin', {'origin': ORIGIN, 'storageTypes': 'local_storage'})
        await self.go(address)
        return self

    async def cmd(self, method, params=None):
        return await self.b.cmd(method, params, self.s)

    async def size(self, width, height, mobile=False):
        await self.cmd('Emulation.setDeviceMetricsOverride', {'width': width, 'height': height, 'deviceScaleFactor': 2 if mobile else 1, 'mobile': mobile})
        await self.cmd('Emulation.setTouchEmulationEnabled', {'enabled': mobile, 'maxTouchPoints': 5 if mobile else 1})
        self.mobile = mobile

    async def go(self, address=''):
        """The page loaded afresh at an address: one that differs from the one shown only after its # loads nothing."""
        await self.cmd('Page.navigate', {'url': 'about:blank'})
        await self.until("location.href === 'about:blank'")
        await self.cmd('Page.navigate', {'url': URL + address})
        await self.need(READY, 'the page')
        await self.still()

    async def reload(self):
        await self.ev('window.__old = true')
        await self.cmd('Page.reload')
        await self.need('!window.__old && ' + READY, 'the page loaded again')
        await self.still()

    async def ev(self, expression):
        r = await self.cmd('Runtime.evaluate', {'expression': expression, 'awaitPromise': True, 'returnByValue': True})
        if 'exceptionDetails' in r:
            d = r['exceptionDetails']
            raise RuntimeError('page threw: ' + str(d.get('exception', {}).get('description') or d)[:500])
        return r['result'].get('value')

    async def js(self, expression):
        """An object of the page's, by way of JSON."""
        text = await self.ev(f'JSON.stringify({expression})')
        return None if text is None else json.loads(text)

    async def settle(self, expression, want, limit=None):
        """The page asked until the expression gives what is wanted; what it gave last, for a check to judge."""
        end = time.monotonic() + (limit or LIMIT)
        while True:
            try:
                got = await self.js(expression)
            except RuntimeError as error:
                got = str(error)
            if (want(got) if callable(want) else got == want) or time.monotonic() > end:
                return got
            await asyncio.sleep(ASK)

    async def until(self, expression, limit=None):
        return await self.settle(f'!!({expression})', True, limit)

    async def need(self, expression, what, limit=None):
        """What a part cannot go on without: it stops, saying what never came."""
        got = await self.until(expression, limit)
        if got is not True:
            raise RuntimeError(f'{what} never came ({got!r})')

    async def frames(self, n=2):
        """Frames drawn: what the page puts off to its next one has then been done."""
        await self.ev('new Promise((r) => { let n = %d; const f = () => (n-- > 0 ? requestAnimationFrame(f) : r(true)); f(); })' % n)

    async def still(self):
        """The chain drawn, its levels where they are going and the graph's box at rest."""
        await self.frames(3)
        await self.until("""!levelFrame && !document.getAnimations().some((a) => a.playState === 'running')
          && Math.abs(CY.width() - GRAPH.clientWidth) < 2 && Math.abs(CY.height() - GRAPH.clientHeight) < 2""", 10)
        await self.frames(2)

    # The mouse, a finger and the keys.
    async def move(self, x, y, button='none', buttons=0):
        await self.cmd('Input.dispatchMouseEvent', {'type': 'mouseMoved', 'x': x, 'y': y, 'button': button, 'buttons': buttons, 'pointerType': 'mouse'})

    async def click(self, x, y, button='left'):
        await self.move(x, y)
        for kind, buttons in (('mousePressed', 2 if button == 'right' else 1), ('mouseReleased', 0)):
            await self.cmd('Input.dispatchMouseEvent', {'type': kind, 'x': x, 'y': y, 'button': button, 'clickCount': 1, 'buttons': buttons, 'pointerType': 'mouse'})

    async def drag(self, x, y, to_x, to_y):
        await self.move(x, y)
        await self.cmd('Input.dispatchMouseEvent', {'type': 'mousePressed', 'x': x, 'y': y, 'button': 'left', 'clickCount': 1, 'buttons': 1, 'pointerType': 'mouse'})
        for part in (0.2, 0.6, 1):
            await self.move(x + part * (to_x - x), y + part * (to_y - y), 'left', 1)
        await self.cmd('Input.dispatchMouseEvent', {'type': 'mouseReleased', 'x': to_x, 'y': to_y, 'button': 'left', 'clickCount': 1, 'buttons': 0, 'pointerType': 'mouse'})

    async def tap(self, x, y):
        await self.cmd('Input.dispatchTouchEvent', {'type': 'touchStart', 'touchPoints': [{'x': x, 'y': y}]})
        await self.cmd('Input.dispatchTouchEvent', {'type': 'touchEnd', 'touchPoints': []})

    async def key(self, key, modifiers=0):
        code, name, text = KEYS.get(key) or (ord(key.upper()), '', key)
        if modifiers & (CTRL | META | ALT):
            text = None
        down = {'type': 'keyDown' if text else 'rawKeyDown', 'key': key, 'code': name, 'windowsVirtualKeyCode': code, 'nativeVirtualKeyCode': code, 'modifiers': modifiers}
        await self.cmd('Input.dispatchKeyEvent', {**down, 'text': text} if text else down)
        await self.cmd('Input.dispatchKeyEvent', {'type': 'keyUp', 'key': key, 'code': name, 'windowsVirtualKeyCode': code, 'nativeVirtualKeyCode': code, 'modifiers': modifiers})

    async def type(self, text):
        for ch in text:
            await self.key(ch)

    async def place(self, selector):
        """The middle of an element that stands still and is what a press there would reach."""
        look = """(() => { const e = document.querySelector(%s); if (!e || !e.getClientRects().length) return null;
          const r = e.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2, at = document.elementFromPoint(x, y);
          return at && (e === at || e.contains(at)) ? [x, y] : null; })()""" % json.dumps(selector)
        end, last = time.monotonic() + LIMIT, None
        while time.monotonic() < end:
            at = await self.js(look)
            if at and at == last:
                return at
            last = at
            await self.frames(1)
        raise RuntimeError(f'nothing to press at {selector}')

    async def press(self, selector, button='left'):
        x, y = await self.place(selector)
        if self.mobile:
            await self.tap(x, y)
        else:
            await self.click(x, y, button)

    async def circle(self, name):
        """The middle of a member's circle on the screen, once the graph stands still."""
        await self.still()
        return await self.js("(() => { const p = CY.getElementById(%s).renderedPosition(), b = GRAPH.getBoundingClientRect(); return [b.left + p.x, b.top + p.y]; })()" % json.dumps(name))

    async def press_circle(self, name, button='left'):
        x, y = await self.circle(name)
        if self.mobile:
            await self.tap(x, y)
        else:
            await self.click(x, y, button)

    async def fill(self, selector, text):
        """A field pressed, what it holds selected, and other text typed over it."""
        await self.press(selector)
        await self.ev(f'document.querySelector({json.dumps(selector)}).select()')
        await self.type(text)

    async def choose(self, selector, value):
        """A choice of a menu of the browser's own, whose list no test can press."""
        await self.ev('(() => { const e = document.querySelector(%s); e.value = %s; e.dispatchEvent(new Event("change", { bubbles: true })); })()' % (json.dumps(selector), json.dumps(value)))

    # What the page has.
    async def active(self):
        return await self.ev("(document.activeElement.id || document.activeElement.textContent || document.activeElement.tagName).trim()")

    async def start(self):
        return await self.ev('CY.nodes().empty() ? null : CY.nodes().first().id()')

    async def says(self):
        """The message at the foot of the page."""
        return await self.ev("(() => { const b = document.getElementById('failureBanner'); return b && !b.hidden ? b.querySelector('.failure-banner-text').textContent : ''; })()")

    async def file(self, n):
        """The n-th file handed over, counted from one: its name, its type and its bytes."""
        await self.need(f'window.__saved.length >= {n}', f'file {n}')
        one = f'window.__saved[{n - 1}]'
        name, kind = await self.js(f'[{one}.name, {one}.blob.type]')
        return name, kind, base64.b64decode(await self.ev(f'__data({one}.blob)'))

    async def picture(self, blob):
        """What a picture handed over is: its type, its size, the colour at its corner."""
        return json.loads(await self.ev(f'__picture({blob}).then(JSON.stringify)'))

    async def end(self):
        check('no box of the browser\'s own, and nothing thrown or logged as an error', [self.boxes, self.errors], [0, []])
        await self.close()

    async def close(self):
        self.b.pages.pop(self.s, None)
        await self.b.cmd('Target.closeTarget', {'targetId': self.target})


# The nuclide chosen in the element list: its name, whether its row is in view, and the half-life written after it.
ROW = """(() => { const t = elementTree(), id = t.get_selected()[0]; if (!id) return null;
  const a = t.get_node(id, true)[0].querySelector('.jstree-anchor'), r = a.getBoundingClientRect(), b = document.getElementById('tree').getBoundingClientRect();
  return { name: t.get_node(id).text, view: r.height > 0 && r.top >= b.top - 1 && r.bottom <= b.bottom + 1, life: getComputedStyle(a, '::after').content.replace(/"/g, '') }; })()"""
# What the search field offers: each line's text, the heading it stands under, and the half-life beside it.
OFFERED = """(() => { const ul = $('#search-input').catcomplete('widget')[0]; if (!ul || getComputedStyle(ul).display === 'none') return null;
  let under = ''; const out = [];
  for (const li of ul.children) { if (li.classList.contains('ui-autocomplete-category')) under = li.textContent; else { const d = li.firstElementChild; out.push([d.textContent, under, d.getAttribute('data-life') || '']); } }
  return out; })()"""


# ── Finding a nuclide ────────────────────────────────────────────────────────
async def search(p):
    await p.open()
    await p.ev('document.activeElement.blur()')
    await p.key('/')
    check('the / key puts the keyboard in the search field', [await p.active(), await p.ev('SEARCH_FIELD.value')], ['search-input', ''])
    await p.type('x/y')
    check('  where it is a character like another', await p.ev('SEARCH_FIELD.value'), 'x/y')
    await p.settle(OFFERED, None)   # the list for the x alone would take the Escape for itself
    await p.key('Escape')
    check('  and Escape empties the field', await p.ev('SEARCH_FIELD.value'), '')
    await p.ev('document.activeElement.blur()')
    await p.key('/', CTRL)
    check('  a / with Ctrl is the browser\'s', await p.ev('document.activeElement === SEARCH_FIELD'), False)

    for text, first in (('I', ['I-']), ('A', ['Al-']), ('Li', ['Lithium', 'Li-'])):
        await p.fill('#search-input', text)
        got = await p.settle(OFFERED, lambda v: bool(v) and v[0][0].startswith(tuple(first)))
        check(f'{text} typed: the chain on show stays, and {first[0]} is offered first', [await p.start(), (await p.js(ROW))['name'], bool(got) and got[0][0].startswith(tuple(first))], ['U-238', 'U-238', True])

    await p.fill('#search-input', 'cs13')
    got = await p.settle(OFFERED, lambda v: bool(v) and v[0][0].startswith('Cs-13'))
    names = [g[0] for g in got]
    check('cs13 typed: caesium-130 to 139 in order, and no other', [names[0], names[-1], all(n.startswith('Cs-13') for n in names), names == sorted(names, key=lambda n: int(re.search(r'\d+', n).group()))], ['Cs-130', 'Cs-139', True, True])
    check('  under caesium, each with its half-life', [{g[1] for g in got}, dict((g[0], g[2]) for g in got)['Cs-137']], [{'Caesium'}, '30.1671 y'])
    await p.fill('#search-input', 'urani')
    got = await p.settle(OFFERED, lambda v: bool(v) and v[0][0] == 'Uranium')
    check('urani typed: uranium first, then its nuclides', [got[0][:2], got[1][0].startswith('U-')], [['Uranium', 'Element'], True])
    await p.fill('#search-input', '137')
    got = await p.settle(OFFERED, lambda v: bool(v) and all('-137' in g[0] for g in v))   # not what 13 was answered with
    check('137 typed: every nuclide of that mass number', [all('-137' in g[0] for g in got), len(got) > 5, 'Cs-137' in [g[0] for g in got]], [True, True, True])

    await p.fill('#search-input', 'zz')
    seen = "[...document.querySelectorAll('#tree .jstree-node')].filter((e) => e.getClientRects().length).length"
    check('zz typed: nothing in the list, and the chain stays', [await p.settle(seen, 0), await p.start()], [0, 'U-238'])
    await p.key('Escape')
    check('  and Escape brings the list back', await p.settle(seen, lambda n: n > 90) > 90)

    # A name in full is drawn at once, its row in view with its half-life after it.
    await p.fill('#search-input', '99mTc')
    await p.need("CY.nodes().first().id() === 'Tc-99m'", 'the chain of Tc-99m')
    row = await p.settle(ROW, lambda v: bool(v) and v['view'])
    check('99mTc typed: the chain of Tc-99m, its row in view with its half-life', row, {'name': 'Tc-99m', 'view': True, 'life': '6.015 h'})
    await p.fill('#search-input', 'pu24')
    await p.settle(OFFERED, lambda v: bool(v) and v[0][0].startswith('Pu-24'))
    for _ in range(3):
        await p.key('ArrowDown')
    await p.need("CY.nodes().first().id() === 'Pu-242'", 'the chain of the third nuclide walked to')
    check('walked to by the arrow keys, a nuclide is drawn', (await p.settle(ROW, lambda v: bool(v) and v['view'] and v['name'] == 'Pu-242'))['view'])
    await p.key('Enter')
    check('  and Enter closes the list on it', [await p.settle(OFFERED, None), await p.ev('SEARCH_FIELD.value'), await p.start()], [None, 'Pu-242', 'Pu-242'])

    # Sorting the list, or asking again for the chain on show, leaves the chain as it is.
    await p.ev("CY.getElementById('Pu-242').data('IC', 7); inventoryChanged(); setShownTime(1000); 1")
    await p.fill('#timeinput', '5e6')
    await p.key('Tab')
    await p.settle('timeEnd()', 5e6)
    before = await p.js('chainKeep()')
    first = "(() => { const t = elementTree(); return t.get_node(t.get_node('#').children[0]).text; })()"
    for name in ('Actinium', 'Hydrogen'):
        await p.press('#sortToggle')
        got = [await p.settle(first, name), await p.js('chainKeep()') == before, await p.settle(ROW, lambda v: bool(v) and v['view'])]
        check(f'the list sorted, {name} first: the chain keeps its amounts and times, its row is in view', [got[0], got[1], got[2]['name'], got[2]['view']], [name, True, 'Pu-242', True])
    await p.fill('#search-input', 'pu242')
    await p.key('Enter')
    await p.settle('SEARCH_FIELD.value', '')
    check('the chain on show asked for again stays as it is', await p.js('chainKeep()'), before)

    # Where a member of the chain stands in the list.
    await p.go()
    await p.press('#treeToggle')
    await p.need("document.body.classList.contains('tree-collapsed')", 'the list put away')
    await p.press_circle('Po-210', 'right')
    await p.need('!NODE_MENU.hidden', 'the menu')
    await p.press('[data-node-action=select-initial]')
    look = """(() => { const a = document.activeElement, r = a.getBoundingClientRect(), b = document.getElementById('tree').getBoundingClientRect();
      return [a.textContent.trim(), a.classList.contains('jstree-search'), r.top >= b.top - 1 && r.bottom <= b.bottom + 1 && r.left >= 0]; })()"""
    check('a member\'s menu: its place in the list, which comes back, lit and with the keyboard on it', await p.settle(look, ['Po-210', True, True]), ['Po-210', True, True])
    check('  and the chain stays', await p.start(), 'U-238')
    await p.key('Enter')
    await p.need("CY.nodes().first().id() === 'Po-210'", 'the chain of Po-210')
    check('  until Enter there draws its own', await p.ev('location.hash'), '#Po-210')

    # Escape: one thing at a time, and kept from the browser, whose full screen it would end.
    await p.fill('#search-input', 'Radium')
    await p.key('Enter')
    open_ = "[document.querySelector('#info.show .elem-name') ? document.querySelector('#info.show .elem-name').textContent : null, SEARCH_FIELD.value]"
    await p.settle(open_, ['Radium', ''])
    await p.type('zz')
    await p.settle(OFFERED, None)   # and so would the list for the first z
    await p.ev("window.addEventListener('keydown', (e) => setTimeout(() => { window.__kept.push(e.defaultPrevented); }), true); window.__kept = []; 1")
    seen = [await p.js(open_)]
    for _ in range(2):
        await p.key('Escape')
        seen.append(await p.js(open_))
    check('Escape empties the search field, then closes the element\'s box', seen, [['Radium', 'zz'], ['Radium', ''], [None, '']])
    check('  and neither press goes on to the browser', await p.settle('window.__kept', lambda v: len(v) == 2), [True, True])
    await p.end()


# ── Typing while the chart comes and goes ────────────────────────────────────
# Every field as Safari's are: the caret is put where the press was after the click, unless the page has told it not to when the button is let go.
CARET = "window.addEventListener('mouseup', (e) => { const at = e.target; if (at.matches('input[type=text], input:not([type])') && !e.defaultPrevented) setTimeout(() => at.setSelectionRange(1, 1)); }); 1"


async def typing(p):
    # The chart is up because there is something to show; a chain with nothing closes it again, and the keyboard stays where it is.
    something = "CY.nodes().first().data('IC', 1); inventoryChanged(); 1"
    await p.open('#Co-60')
    for text, name, before in (('Th-232', 'Th-232', 'T'), ('Ag-110m', 'Ag-110m', 'Ag-110')):
        await p.ev(something)
        await p.need('chartIsOpen() && chartChoice === null', 'the chart, up by itself')
        was = await p.start()
        await p.press('#search-input')
        await p.type(before)
        if before == 'T':
            await p.settle(OFFERED, lambda v: bool(v))
            check('T typed, the chart up: the chain stays, for Tc and Th begin with it too', [await p.start(), await p.active()], [was, 'search-input'])
        else:
            await p.need(f"CY.nodes().first().id() === '{before}'", f'the chain of {before}')
            check(f'{before} on the way to {name}: its chain, the chart closed, and the keyboard still in the search', [await p.settle('chartIsOpen()', False), await p.active()], [False, 'search-input'])
        await p.type(text[len(before):])
        check(f'{text} typed to its end is {name}', [await p.settle('CY.nodes().first().id()', name), await p.ev('SEARCH_FIELD.value'), await p.active()], [name, text, 'search-input'])
        await p.key('Enter')
        await p.settle('SEARCH_FIELD.value', '')
    await p.fill('#search-input', 'T')
    await p.key('Enter')
    check('T and Enter is tritium', await p.settle('CY.nodes().first().id()', 'H-3'), 'H-3')

    # A name still in the field is not taken again when an address brings another chain, and the chart with it.
    await p.fill('#search-input', 'pu-240')
    await p.need("CY.nodes().first().id() === 'Pu-240'", 'the chain of Pu-240')
    await p.ev("location.hash = '#Sr-90;start=Sr-90:5'; 1")
    await p.settle("chartIsOpen() && CY.nodes().first().id() === 'Sr-90'", True)
    await p.ev('document.activeElement.blur(); 1')
    await p.still()
    check('a link gone to over a name left in the search: its chain and its amount stay, and the field is empty', [await p.start(), await p.ev("CY.getElementById('Sr-90').data('IC')"), await p.ev('SEARCH_FIELD.value')], ['Sr-90', 5, ''])

    # A number pressed is typed over, whatever the browser does to the selection when the button is let go.
    await p.go('#Sr-90;start=Sr-90:5')
    await p.need('chartIsOpen()', 'the chart')
    await p.press('#chartTabTable')
    field = '.table-start input'
    await p.need(f"!!document.querySelector('{field}')", 'the table')
    await p.ev(CARET)
    await p.press(field)
    await p.ev('new Promise((r) => setTimeout(r, 50))')
    await p.type('7')
    await p.key('Enter')
    check('a start pressed in the table and typed over is the number typed', await p.settle("CY.getElementById('Sr-90').data('IC')", 7), 7)
    await give(p, 'Sr-90', '12345')
    selected = "(() => { const e = document.querySelector('.table-start input'); return [document.activeElement === e, e.selectionEnd - e.selectionStart]; })()"
    await p.ev('document.activeElement.blur(); 1')
    await p.press(field)
    await p.ev('new Promise((r) => setTimeout(r, 50))')
    once = await p.js(selected)
    await p.ev('new Promise((r) => setTimeout(r, 700))')
    await p.press(field)
    await p.ev('new Promise((r) => setTimeout(r, 50))')
    check('  a second press puts the caret into it', [once, await p.js(selected)], [[True, 5], [True, 0]])
    await p.key('Escape')
    await p.ev("updateIC(CY.getElementById('Sr-90')); 1")
    await p.need('icDialog.open', 'the dialog of the initial amount')
    await p.press('#ic-gram')
    await p.ev('new Promise((r) => setTimeout(r, 50))')
    await p.type('2')
    check('  and so in the dialog of an amount', await p.ev('icGramInput.value'), '2')
    await p.press('#ic-cancel')

    # The theme changed behind the table, when the chart last drawn is of another chain.
    await p.go('#Sr-90;start=Sr-90:5')
    await p.need('!!chartRun', 'the chart')
    await p.press('#chartTabTable')
    await p.ev("location.hash = '#Co-60;start=Co-60:1'; 1")
    await p.need("CY.nodes().first().id() === 'Co-60' && !!document.querySelector('.table-start input[data-name=\\'Co-60\\']')", 'the table of Co-60')
    await p.ev('document.querySelector("footer .theme-toggle").click(); 1')
    await p.need("document.documentElement.dataset.theme === 'dark'", 'the dark theme')
    await p.frames(3)
    await p.press('#chartTabChart')
    lines = await p.settle("[chartRun && chartRun.start, CHARTDIALOG[0].data.map((d) => d.name), CHARTDIALOG[0].layout.paper_bgcolor === themeColour('paper', true)]", lambda v: v[0] == 'Co-60')
    check('the theme changed while the table is on show: the chart is the new chain\'s, in the new theme, when its tab is pressed', lines, ['Co-60', ['Co-60'], True])

    # With ENSDF, whose list has over four thousand rows: a key does not go through all of them.
    await p.go('#U-238;db=ensdf-261207')
    await p.ev("window.__asked = 0; (() => { const t = elementTree(), real = t.get_json; t.get_json = function () { window.__asked++; return real.apply(this, arguments); }; })(); 1")
    await p.fill('#search-input', 'pu-242')
    await p.need("CY.nodes().first().id() === 'Pu-242'", 'the chain of Pu-242')
    check('six keys typed ask for the whole list once at most', await p.ev('window.__asked <= 1'))
    await p.ev("document.getElementById('sortToggle').click(); 1")
    await p.fill('#search-input', 'pu-239')
    check('  and names are found in the list made again', await p.settle('CY.nodes().first().id()', 'Pu-239'), 'Pu-239')
    await p.end()


# ── A nuclide's card ─────────────────────────────────────────────────────────
# The card's link to the Chart of Nuclides: beside this page here, on kvotab.se in the tool's own repository, which does not hold it.
ELSEWHERE = "document.querySelector('#cardActions a').getAttribute('href')"
CARD = """(() => { const c = document.getElementById('nuclideCard'); if (!c.getClientRects().length) return null;
  const facts = {}, dl = (e) => { const out = {}; e.querySelectorAll('dt').forEach((t) => { out[t.textContent] = t.nextElementSibling.textContent; }); return out; };
  c.querySelectorAll('.card-section').forEach((s) => { const none = s.querySelector('.card-none');
    facts[s.querySelector('h4').firstChild.textContent] = none ? none.textContent : s.querySelector('dl') ? dl(s) : [...s.querySelectorAll('.card-branch')].map((b) => [...b.children].map((x) => x.textContent)); });
  return { title: document.getElementById('cardTitle').textContent, element: document.getElementById('cardElement').textContent,
    first: dl(document.querySelector('#cardBody > .card-facts')), amounts: dl(c.querySelector('.card-amounts')), sections: facts,
    actions: [...document.querySelectorAll('#cardActions > *')].map((a) => a.textContent), current: CY.nodes('.current').map((n) => n.id()) }; })()"""


async def card(p):
    await p.open()
    await p.press_circle('Ra-226')
    await p.need('cardIsOpen()', 'the card')
    c = await p.js(CARD)
    check('a click on a circle opens its card, and marks it', [c['title'], c['element'], c['current']], ['Ra-226', 'Radium · Z\u2009=\u200988, A\u2009=\u2009226', ['Ra-226']])
    decay = math.log(2) / (1600 * YEAR)
    check('  its half-life', c['first']['Half-life'], '1600 y')
    close('  its decay constant', number(c['first']['Decay constant']), decay, 5e-4)
    close('  its specific activity', number(c['first']['Specific activity']), decay * AVOGADRO / 226.025408186, 5e-4)
    check('  its part of the chain', c['first']['Reached by'], '100% of U-238’s decays')
    check('  what it decays to', c['sections']['Decays to'], [['α', 'Rn-222', '100%', '3.8235 d']])
    check('  what decays to it, in the chain and outside it', c['sections']['Comes from'], [['α', 'Th-230', '100%', '75.38 ky'], ['EC', 'Ac-226', '17%', '29.37 h']])
    check('  the energy of a decay', c['sections']['Energy of a decay'], {'Alpha': '4.86 MeV', 'Electrons, beta too': '0.00391 MeV', 'Photons': '0.00739 MeV', 'Together': '4.872 MeV'})
    check('  its dose coefficients', c['sections']['Dose coefficients'], {'Ingestion, adult': '2.80×10⁻⁷ Sv/Bq', 'External, soil': '1.63×10⁻¹⁹ (Sv/s)/(Bq/m³)'})
    check('  no amount while there is none', c['amounts'], {})
    check('  what can be done from it', c['actions'], ['Initial amount…', 'Start the chain here', 'Find in the list', 'Chart of Nuclides'])
    check('  the Chart of Nuclides at the same nuclide', (await p.ev(ELSEWHERE)).split('/')[-1], 'ensdf.html#Ra-226')
    check('the keyboard is on the graph, whose arrow keys go on from there', [await p.active(), await p.ev('currentMember')], ['cy', 'Ra-226'])
    # A slow click: held as long as a finger that asks for the menu.
    await p.press('#cardClose')
    await p.settle('cardIsOpen()', False)
    await p.ev("CY.one('taphold', () => { window.__menu = !NODE_MENU.hidden; }); 1")
    x, y = await p.circle('Ra-226')
    await p.move(x, y)
    held = {'x': x, 'y': y, 'button': 'left', 'clickCount': 1, 'pointerType': 'mouse'}
    await p.cmd('Input.dispatchMouseEvent', {'type': 'mousePressed', 'buttons': 1, **held})
    menu = await p.settle('window.__menu', False)
    await p.cmd('Input.dispatchMouseEvent', {'type': 'mouseReleased', 'buttons': 0, **held})
    check('a slow click opens the card all the same, and no menu', [menu, (await p.settle(CARD, lambda v: bool(v)))['title']], [False, 'Ra-226'])

    async def way(name):
        """A nuclide named in the card, pressed."""
        await p.ev("[...document.querySelectorAll('.card-way')].find((b) => b.textContent === %s).setAttribute('data-try', '')" % json.dumps(name))
        await p.press('[data-try]')

    await way('Rn-222')
    c = await p.settle(CARD, lambda v: bool(v) and v['title'] == 'Rn-222')
    check('a member named in it: the card goes on to it, in the same chain', [c['title'], c['current'], await p.start()], ['Rn-222', ['Rn-222'], 'U-238'])
    await p.press_circle('Ra-226')
    await p.settle(CARD, lambda v: bool(v) and v['title'] == 'Ra-226')
    await way('Ac-226')
    await p.need("CY.nodes().first().id() === 'Ac-226'", 'the chain of Ac-226')
    check('one outside the chain: its own chain, and no card', [await p.ev('cardIsOpen()'), await p.ev('location.hash')], [False, '#Ac-226'])

    # A stable one, one that is not reached by every decay, and one by fission.
    await p.go()
    await p.press_circle('Pb-206', 'right')
    c = await p.settle(CARD, lambda v: bool(v) and v['title'] == 'Pb-206')
    check('a stable member: no decay, energy or dose, and nothing to give it', [c['first']['Half-life'], sorted(c['sections']), c['actions']], ['Stable', ['Comes from'], ['Chart of Nuclides']])
    check('  what comes to it', sorted(b[1] for b in c['sections']['Comes from']), ['Bi-206', 'Po-210', 'Tl-206'])
    await p.press('#cardClose')
    check('× closes the card, takes the mark away and gives the graph the keyboard', [await p.settle(CARD, None), await p.js("CY.nodes('.current').map((n) => n.id())"), await p.active()], [None, [], 'cy'])
    await p.press_circle('Pb-206', 'right')
    await p.settle(CARD, lambda v: bool(v) and v['title'] == 'Pb-206')
    # Safari gives a pressed button no keyboard, and takes it from what had it.
    await p.ev("document.getElementById('cardClose').addEventListener('mousedown', (e) => { e.preventDefault(); document.activeElement.blur(); }, { once: true }); 1")
    await p.press('#cardClose')
    check('  in a browser too where a pressed button never has it', [await p.settle(CARD, None), await p.active()], [None, 'cy'])
    await p.press_circle('Pa-234')
    c = await p.settle(CARD, lambda v: bool(v) and v['title'] == 'Pa-234')
    check('one that few of the start\'s decays reach says how many', c['first']['Reached by'], '0.16% of U-238’s decays')
    await p.press('#cardClose')
    await p.press_circle('U-238')
    c = await p.settle(CARD, lambda v: bool(v) and v['title'] == 'U-238')
    check('the start: fission is named, and there is no chain to start', [c['sections']['Decays to'][1][:3], 'Start the chain here' in c['actions'], 'Reached by' in c['first']], [['SF', 'fission', '5.4×10⁻⁵%'], False, False])
    await p.press('#myBtn')
    await p.need('HELP.open', 'the help')
    await p.key('Escape')
    check('Escape with the help over it closes the help, and leaves the card', [await p.settle('HELP.open', False), await p.ev('cardIsOpen()')], [False, True])
    await p.ev("window.addEventListener('keydown', (e) => setTimeout(() => { window.__kept = e.defaultPrevented; }), { capture: true, once: true }); 1")
    await p.key('Escape')
    check('Escape closes it too, and does not go on to the browser', [await p.settle(CARD, None), await p.settle('window.__kept', True)], [None, True])

    # A chain moved to show a member beside the card moves back when the card goes.
    await p.ev("CY.panBy({ x: 60 - CY.getElementById('U-238').renderedPosition('x'), y: 0 }); 1")
    before = await p.js('CY.pan()')
    left = await p.js("CY.nodes().filter((n) => !isFission(n)).toArray().sort((a, b) => a.renderedPosition('x') - b.renderedPosition('x'))[0].id()")
    await p.press_circle(left)
    await p.settle(CARD, lambda v: bool(v) and v['title'] == left)
    clear = await p.ev("(() => { const n = CY.getElementById(%s), b = GRAPH.getBoundingClientRect(); return b.left + n.renderedPosition('x') - n.renderedWidth() / 2 >= CARD.getBoundingClientRect().right; })()" % json.dumps(left))
    check(f'the member furthest left, {left}, is shown beside its card', [clear, await p.js('CY.pan()') != before], [True, True])
    await p.press('#cardClose')
    check('  and the chain is back when the card is closed', await p.settle('CY.pan()', before), before)

    # What a fission gives off, in both databases: the fragments and the neutrons have a line, and count in the sum.
    rows = {}
    for db in ('icrp107', 'ensdf-261207'):
        await p.go(f'#Cf-252;db={db}')
        await p.press_circle('Cf-252')
        c = await p.settle(CARD, lambda v: bool(v) and v['title'] == 'Cf-252')
        rows[db] = c['sections']['Energy of a decay']
    check('Cf-252, which splits: its fragments and neutrons have a line, and count in the sum', rows['icrp107'],
          {'Alpha': '6.018 MeV', 'Electrons, beta too': '0.2516 MeV', 'Photons': '0.4572 MeV', 'Fission fragments, neutrons': '6.084 MeV', 'Together': '12.81 MeV'})
    check('  with ENSDF too, estimated', [rows['ensdf-261207']['Fission fragments, neutrons'], rows['ensdf-261207']['Together']], ['≈ 6.104 MeV', '≈ 12.8 MeV'])
    await p.go('#Cf-251;db=ensdf-261207')
    await p.press_circle('Cf-251')
    c = await p.settle(CARD, lambda v: bool(v) and v['title'] == 'Cf-251')
    check('  and Cf-251, of which nobody knows how often it does: not known, and at least the rest', [c['sections']['Energy of a decay']['Fission fragments, neutrons'], c['sections']['Energy of a decay']['Together'][:2]], ['not known', '≥ '])

    # A way with no percentage on it, made here, for a later release may have one: the share that comes that way is not known.
    await p.go('#He-8;db=ensdf-261207')
    await p.ev("Object.assign(CHAIN_RECORDS.get('Li-8').Progenies.find((g) => g.name === 'Be-8'), { br: 0, counts: 0, known: false }); 1")
    await p.press_circle('Be-8')
    c = await p.settle(CARD, lambda v: bool(v) and v['title'] == 'Be-8')
    known = await p.js("[sharesReaching(systemShown(), 'He-8')[systemShown().at.get('Be-8')], sharesOpen(systemShown(), 'He-8')[systemShown().at.get('Be-8')]]")
    check('a member past a branch with no percentage: reached by a share that is not known, and not by none', [c['first']['Reached by'], known], ['a share of He-8’s decays that is not known', [0, True]])

    # The members left out of a chain are named where they are counted.
    await p.go('#Ra-226;life=1y')
    await p.press_circle('Ra-226')
    c = await p.settle(CARD, lambda v: bool(v) and v['title'] == 'Ra-226')
    check('with members under a year left out, those counted with it, the greatest shares first', c['first']['Counted with it'], 'Rn-222 100%, Po-218 100%, Bi-214 100%, Pb-214 99.98%, Po-214 99.98%, Tl-210 0.021% and 2 more')

    # The amounts, at the start and at the time shown.
    await p.go('#Sr-90')
    await p.press_circle('Sr-90')
    await p.press('#cardActions > button')
    await p.need('icDialog.open', 'the dialog of the initial amount')
    await p.type('5')
    await p.key('Enter')
    c = await p.settle(CARD, lambda v: bool(v) and v['amounts'])
    check('an amount given from the card: it says so', c['amounts'], {'At the start': '5 Bq', 'In the circle': '5 Bq (100% of the chain’s)'})
    await p.ev('setShownTime(10)')
    a, _ = strontium(10, 5)
    c = await p.settle(CARD, lambda v: bool(v) and 'After 10 y' in v['amounts'])
    close('  and what there is of it at the time the circles show', number(c['amounts']['After 10 y']), a['Sr-90'], 5e-4)
    check('    its share too', c['amounts']['After 10 y'].split(' Bq ')[1], '(50% of the chain’s)')
    await way('Y-90')
    c = await p.settle(CARD, lambda v: bool(v) and v['title'] == 'Y-90')
    close('  a daughter\'s', number(c['amounts']['After 10 y']), a['Y-90'], 5e-4)
    await p.choose('#chartunit', 'Mole')
    _, mol = strontium(10, 5)
    c = await p.settle(CARD, lambda v: bool(v) and ' mol' in v['amounts'].get('After 10 y', ''))
    close('  in the quantity chosen', number(c['amounts']['After 10 y']), mol['Y-90'], 5e-4)
    await p.press('#cardActions > button:nth-child(2)')
    await p.need("CY.nodes().first().id() === 'Y-90'", 'the chain of Y-90')
    check('Start the chain here draws its chain, with an address', await p.ev('location.hash'), '#Y-90')

    # ENSDF, whose isomer Bi-213m has no half-life; and the names the two databases have for an isomer.
    await p.go('#Bi-213;db=ensdf-261207')
    await p.press_circle('Bi-213')
    c = await p.settle(CARD, lambda v: bool(v) and v['title'] == 'Bi-213')
    check('with ENSDF, what comes to Bi-213 there', c['sections']['Comes from'], [['IT', 'Bi-213m', '100%*', '?'], ['β-', 'Pb-213', '100%', '10.2 m'], ['α', 'At-217', '99.99%', '32.6 ms']])
    check('  and what it decays to', sorted(b[:2] for b in c['sections']['Decays to']), [['α', 'Tl-209'], ['β-', 'Po-213']])
    await way('Bi-213m')
    message = await p.settle("[document.querySelector('.failure-banner-text').textContent, CY.nodes().first().id()]", lambda v: 'Bi-213m' in v[0])
    check('  one with no half-life there: said, and the chain stays', message, ['Bi-213m has no half-life in ENSDF 2026-12-07, so no chain can start from it.', 'Bi-213'])
    for name, what, says in (('Be-11', 'estimated', {'Alpha': '–', 'Electrons, beta too': '≈ 4.653 MeV', 'Photons': '≈ 1.751 MeV', 'Together': '≈ 6.403 MeV'}),
                             ('Rn-207', 'known only in part', {'Alpha': '≥ 1.313 MeV', 'Electrons, beta too': '≥ 0.1762 MeV', 'Photons': '≥ 0.6462 MeV', 'Together': '≥ 2.135 MeV'}),
                             ('Be-15', 'not known', 'The decay data sets give no energies.')):
        await p.go(f'#{name};db=ensdf-261207')
        await p.press_circle(name)
        c = await p.settle(CARD, lambda v: bool(v) and v['title'] == name)
        check(f'  {name}, whose energies are {what}: it says so', c['sections']['Energy of a decay'], says)
    await p.go('#Eu-152n')
    await p.press_circle('Eu-152n')
    await p.need('cardIsOpen()', 'the card of Eu-152n')
    check('ICRP 107\'s second isomer is m2 on the Chart of Nuclides', (await p.ev(ELSEWHERE)).split('/')[-1], 'ensdf.html#Eu-152m2')
    await p.end()


# ── The chain by the keyboard ────────────────────────────────────────────────
async def keys(p):
    await p.open()
    mark = "[CY.nodes('.current').map((n) => n.id()).join(), GRAPH.classList.contains('by-keys')]"
    await p.ev("document.getElementById('sortToggle').focus()")
    stops = []
    for _ in range(6):
        await p.key('Tab')
        stops.append(await p.ev("document.activeElement.id === 'cy' ? 'cy' : document.activeElement.closest('#tree') ? 'tree' : document.activeElement.id"))
        if stops[-1] == 'cy':
            break
    check('Tab goes from the element list, one stop, to the chain, one stop', stops, ['tree', 'cy'])
    check('  whose frame is shown then, and its first member marked', await p.settle(mark, ['U-238', True]), ['U-238', True])
    check('  and said: its half-life and its decays', await p.ev("document.getElementById('graphSay').textContent"), 'U-238, half-life 4.468 By. α to Th-234 100%; SF 5.4×10⁻⁵%.')
    label = await p.ev("GRAPH.getAttribute('aria-label')")
    check('  the graph has a name', label.startswith('Decay chain of U-238.'))

    async def at(key, modifiers=0):
        await p.key(key, modifiers)
        return (await p.js(mark))[0]
    check('the arrow keys go to the member on that side', [await at('ArrowDown'), await at('ArrowRight'), await at('ArrowRight'), await at('ArrowLeft'), await at('ArrowLeft'), await at('ArrowUp')],
          ['Th-234', 'Pa-234', 'U-234', 'Pa-234', 'Th-234', 'U-238'])
    check('  and stay where there is none', await at('ArrowUp'), 'U-238')
    await p.ev("goToMember('U-234')")
    check('  and pass over one that is far more aside than along', await at('ArrowRight'), 'Rn-218')
    last = await p.ev('chainMembers().pop()')
    check('End goes to the last, Home to the first', [await at('End'), await at('Home')], [last, 'U-238'])
    check('with Ctrl or Alt they are the browser\'s', [await at('ArrowDown', CTRL), await at('ArrowDown', ALT)], ['U-238', 'U-238'])

    await p.key('ArrowDown')
    await p.key('Enter')
    check('Enter opens the card of the one marked', await p.settle("cardIsOpen() && document.getElementById('cardTitle').textContent", 'Th-234'), 'Th-234')
    await p.key('ArrowRight')
    check('  which goes with the keys', [await p.settle("document.getElementById('cardTitle').textContent", 'Pa-234'), await p.active()], ['Pa-234', 'cy'])
    await p.key('F10', SHIFT)
    await p.need('!NODE_MENU.hidden', 'the menu by Shift+F10')
    check('Shift+F10 opens its menu, the keyboard on the first line', [await p.ev("document.getElementById('node-menu-title').textContent"), await p.ev('nodeMenuItems()[0] === document.activeElement')], ['Pa-234', True])
    count = await p.ev('nodeMenuItems().length')
    await p.key('ArrowUp')
    up = await p.ev(f'nodeMenuItems()[{count - 1}] === document.activeElement')
    await p.key('ArrowDown')
    check('  Up from there is the last, Down again the first', [up, await p.ev('nodeMenuItems()[0] === document.activeElement')], [True, True])
    await p.key('Escape')
    check('  Escape closes it and gives the graph the keyboard', [await p.settle('NODE_MENU.hidden', True), await p.active()], [True, 'cy'])
    await p.key('Escape')
    await p.ev("goToMember('Pb-206')")
    await p.key('F10', SHIFT)
    check('a stable member has no menu: its card opens', [await p.settle("cardIsOpen() && document.getElementById('cardTitle').textContent", 'Pb-206'), await p.ev('NODE_MENU.hidden')], ['Pb-206', True])
    await p.key('Escape')
    check('Escape closes the card', [await p.settle('cardIsOpen()', False), await p.active()], [False, 'cy'])

    await p.key('0')
    fitted = await p.ev('CY.zoom()')
    await p.key('+')
    close('+ is a quarter closer', await p.ev('CY.zoom()'), fitted * 1.25, 1e-6)
    await p.key('-')
    await p.key('-')
    close('- a fifth further', await p.ev('CY.zoom()'), max(fitted / 1.25, await p.ev('CY.minZoom()')), 1e-6)
    await p.ev("CY.getElementById('Ra-226').position({ x: 900, y: 900 }); 1")
    await p.key('0')
    home = "(() => { const n = CY.getElementById('Ra-226'), at = n.position(), home = n.data('home'); return at.x === home.x && at.y === home.y; })()"
    check('0 fits the chain, and puts a circle moved by hand back', [abs(await p.ev('CY.zoom()') - fitted) < 1e-6, await p.ev(home)], [True, True])
    x, y = await p.js("(() => { const b = GRAPH.getBoundingClientRect(); return [b.right - 30, b.top + 30]; })()")
    await p.click(x, y)
    check('a press on the graph takes the frame away', (await p.js(mark))[1], False)
    await p.ev("document.getElementById('sortToggle').focus()")
    await p.press_circle('Ra-226')
    check('  and a focus the mouse gives shows none', [await p.active(), (await p.js(mark))[1]], ['cy', False])
    await p.press('#cardClose')
    await p.press_circle('Rn-222', 'right')
    await p.need('!NODE_MENU.hidden', 'the menu')
    await p.key('Escape')
    await p.settle('NODE_MENU.hidden', True)
    check('  from a circle whose menu was opened by the mouse they go on', await at('ArrowDown'), 'Po-218')

    # A member out of view is brought into it.
    await p.key('Escape')
    await p.ev('CY.zoom(2); CY.pan({ x: -4000, y: -4000 }); 1')
    view = "(() => { const n = CY.getElementById(chainMembers().pop()), at = n.renderedPosition(), r = n.renderedWidth() / 2; return at.x - r >= 0 && at.y - r >= 0 && at.x + r <= CY.width() && at.y + r <= CY.height(); })()"
    out = await p.ev(view)
    await p.key('End')
    check('a member out of view that the keys go to is brought into it', [out, await p.settle(view, True)], [False, True])

    # An arrow whose straight way lies behind a circle is bent past it, and followed when a circle is moved by hand.
    await p.go('#Am-242m')
    bent = "CY.edges('[bend]').map((e) => e.data('source') + ' ' + e.data('target')).includes('Am-242m Np-238')"
    near = """(() => { const e = CY.edges('[bend]')[0], a = e.sourceEndpoint(), q = e.controlPoints()[0], b = e.targetEndpoint(), out = {};
      CY.nodes().filter((n) => !isFission(n) && !n.same(e.source()) && !n.same(e.target())).forEach((n) => { const c = n.position(), way = (bend) => { let least = Infinity;
        for (let i = 0; i <= 200; i++) { const t = i / 200, u = 1 - t, m = bend ? q : { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }; least = Math.min(least, Math.hypot(u * u * a.x + 2 * u * t * m.x + t * t * b.x - c.x, u * u * a.y + 2 * u * t * m.y + t * t * b.y - c.y)); }
        return least - NUCLIDE_SIZE / 2; }; out[n.id()] = [way(false), way(true)]; }); return out; })()"""
    check('Am-242m\'s arrow to Np-238 is bent, and no other', [await p.js(bent), await p.ev("CY.edges('[bend]').length")], [True, 1])
    ways = await p.js(near)
    behind = [n for n, (straight, _) in ways.items() if straight < 0]
    check('  past the one circle it would run behind, and clear of every other', [len(behind), all(w > 0 for _, w in ways.values())], [1, True])
    x, y = await p.circle(behind[0])
    await p.drag(x, y, x + 260, y + 10)
    check('  the circle dragged away, it is straight', await p.settle(bent, False), False)
    await p.ev('GRAPH.focus()')
    await p.key('0')
    check('  and bent again when it is put back', await p.settle(bent, True), True)
    await p.end()


# ── The time the circles show ────────────────────────────────────────────────
# The dashed line in the chart is where the time shown is; the chart's plot on
# the screen; and the time, in years, at a part of the way along its logarithmic axis.
MARK = """(() => { const m = document.getElementById('chartTimeMark'), a = CHARTDIALOG[0]._fullLayout.xaxis; if (m.hidden) return null;
  const t = shownTime / yearsIn(chartRun.timeunit), r = a.range, part = a.type === 'log' ? (Math.log10(t) - r[0]) / (r[1] - r[0]) : (t - r[0]) / (r[1] - r[0]);
  const b = m.getBoundingClientRect(), plot = CHARTDIALOG[0].querySelector('.nsewdrag').getBoundingClientRect();
  return Math.abs(b.left + b.width / 2 - (plot.left + part * plot.width)) < 1.5 && Math.abs(b.top - plot.top) < 2 && Math.abs(b.height - plot.height) < 3; })()"""
PLOT = "(() => { const r = CHARTDIALOG[0].querySelector('.nsewdrag').getBoundingClientRect(); return [r.left, r.top, r.width, r.height]; })()"


async def times_under(p):
    a, b, unit = await p.js("CHARTDIALOG[0]._fullLayout.xaxis.range.concat(yearsIn(chartRun.timeunit))")
    return lambda part: 10 ** (a + part * (b - a)) * unit


STRIP = "({ hidden: !document.getElementById('timeStrip').getClientRects().length, step: Number(TIME_SLIDER.value), text: document.getElementById('timeShown').textContent, time: shownTime, name: document.getElementById('timePlay').getAttribute('aria-label') })"


async def give(p, name, text):
    """An initial amount, in becquerels, by the menu and the dialog."""
    await p.press_circle(name, 'right')
    await p.need('!NODE_MENU.hidden', 'the menu')
    await p.press('[data-node-action=inventory-set]')
    await p.need('icDialog.open', 'the dialog')
    await p.type(text)
    await p.key('Enter')
    await p.need('!icDialog.open', 'the dialog closed')


async def time_(p):
    await p.open('#Sr-90')
    check('no amount given: no slider under the chain', (await p.js(STRIP))['hidden'])
    await give(p, 'Sr-90', '1')
    s = await p.settle(STRIP, lambda v: not v['hidden'])
    check('one given: the slider, at the start', [s['hidden'], s['step'], s['text'], s['name']], [False, 0, 'Start', 'Play the decay'])
    horizon = await p.js("[document.getElementById('timeinput').value, document.getElementById('timeunit').value]")
    check('the horizon is a power of ten past ten half-lives', horizon, ['1e3', 'year'])

    async def levels(unit='Bq', y=0.0):
        """The circles' levels against what the chain should have at the time shown, with y becquerels of Y-90 at the start."""
        await p.still()
        t = await p.ev('shownTime')
        bq, mol = strontium(t, y=y)
        want = {'Bq': bq, 'Mole': mol, 'Mass': {n: v * MASS[n] for n, v in mol.items()}}[unit]
        total = sum(want.values())
        got = await p.js("Object.fromEntries(CY.nodes().map((n) => [n.id(), n.data('level')]))")
        # A mole of the daughter is the difference of two far larger numbers here, so it is held to the whole.
        return all(abs(got[n] - want[n] / total) < 1e-7 for n in want)

    await p.ev('TIME_SLIDER.focus()')
    await p.key('ArrowRight')
    s = await p.js(STRIP)
    check('one step of it is a millionth of the horizon', [s['step'], abs(s['time'] / 1e-3 - 1) < 1e-9, s['text']], [1, True, '8.77 h'])
    check('  the circles are filled to the shares at that time', await levels())
    x, y = await p.place('#timeSlider')
    await p.click(x, y)
    s = await p.js(STRIP)
    check('pressed in its middle it stands in the middle, a thousandth of the way to the horizon', [abs(s['step'] - 500) < 8, abs(math.log10(s['time']) - (3 - 6 * (1000 - s['step']) / 999)) < 1e-9], [True, True])
    check('  and the circles follow', await levels())
    # Another amount at the same time: the becquerel more is Y-90's, and then taken away again; hours
    # after the start, when most of it is still there.
    await p.ev('setShownTime(1e-3)')
    for action, y in (('inventory-add-bq', 1), ('inventory-clear', 0)):
        await p.press_circle('Y-90', 'right')
        await p.need('!NODE_MENU.hidden', 'the menu')
        await p.press(f'[data-node-action={action}]')
        check(f'  another amount at the start, {y} Bq of Y-90, is in them at once', await levels(y=y))
    await p.ev('TIME_SLIDER.focus()')
    await p.key('End')
    s = await p.js(STRIP)
    check('its end is the horizon', [s['step'], s['time'], s['text']], [1000, 1000, '1000 y'])
    check('  the circles', await levels())
    check('  what a screen reader is told', await p.ev("TIME_SLIDER.getAttribute('aria-valuetext')"), '1000 y')

    # The dashed line in the chart, at the same time.
    await p.ev('setShownTime(28.79)')
    check('the chart has its line at the same time', await p.settle(MARK, True), True)
    await p.press('#chartLogX')
    check('  on a linear axis too', await p.settle(MARK, True), True)
    s = await p.js(STRIP)
    check('  where the slider runs evenly', s['step'], 29)
    await p.click(*await p.place('#timeSlider'))
    s = await p.js(STRIP)
    check('  to the horizon: pressed in its middle, half of it', [abs(s['step'] - 500) < 8, abs(s['time'] - s['step']) < 1e-9], [True, True])
    await p.ev('setShownTime(28.79)')
    await p.press('#chartLogX')
    # The pointer over the chart, and a press there: anywhere over the plot, a line near or not. The circles
    # take the values of the chart's nearest point, of its 600 over six powers of ten: most of the places
    # are in the first month, while Y-90 grows in.
    box, under = await p.js(PLOT), await times_under(p)
    before = await p.js(STRIP)
    for up, along in ((0.03, 0.12), (0.5, 0.6), (0.97, 0.17), (0.5, 0.08), (0.5, 0.21)):
        x = round(box[0] + box[2] * along)
        at = under((x - box[0]) / box[2])
        await p.move(x, box[1] + box[3] * up)
        s = await p.settle(STRIP, lambda v: v['text'] != before['text'])
        near = strontium(10 ** (round((math.log10(at) + 3) / 6 * 599) / 599 * 6 - 3))[0]
        got = await p.js('levelTargets')
        check(f'the pointer over the chart, {along:.0%} along and {up:.0%} down it: the slider and the circles go with it', [abs(s['step'] - (1000 + (math.log10(at) - 3) / 6 * 999)) <= 1, abs(got['Sr-90'] - near['Sr-90'] / sum(near.values())) < 1e-6, s['time'] == before['time']], [True, True, True])
        await p.move(5, 5)
        check('  and back when it leaves', [await p.settle(STRIP, before) == before, await levels()], [True, True])
    await p.click(box[0] + box[2] * 0.7, box[1] + box[3] * 0.97)
    got = await p.settle('shownTime', lambda v: v > 0 and abs(math.log10(v / under(0.7))) < 0.02)
    check('a press on the chart holds the circles at that time', abs(math.log10(got / under(0.7))) < 0.02)
    await p.move(5, 5)
    s = await p.settle(STRIP, lambda v: v['time'] == got)
    check('  and the slider and the line stay there', [abs(s['step'] - (1000 + (math.log10(got) - 3) / 6 * 999)) <= 1, await p.settle(MARK, True)], [True, True])
    check('  the circles', await levels())
    x, y = box[0] + box[2] * 0.4, box[1] + box[3] * 0.4
    await p.move(x, y)
    # Plotly's own limit for a double press is 0.3 s, which a busy machine does not keep; it reads the limit as it makes the plot.
    await p.ev('CHARTDIALOG[0]._context.doubleClickDelay = 60000; Plotly.redraw(CHARTDIALOG[0]).then(() => 1)')
    await p.still()
    await p.ev("""CHARTDIALOG[0]._mouseDownTime = 0; window.__held = [];
      { const own = setShownTime; setShownTime = (time) => { __held.push(time); own(time); }; window.__own = own; } 1""")
    for count in (1, 2):
        for kind, buttons in (('mousePressed', 1), ('mouseReleased', 0)):
            await p.cmd('Input.dispatchMouseEvent', {'type': kind, 'x': x, 'y': y, 'button': 'left', 'clickCount': count, 'buttons': buttons, 'pointerType': 'mouse'})
    held = await p.settle('__held', lambda v: len(v) == 2)
    check('  a double press, which zooms out, leaves the time as it was: the first holds, the second lets go', [abs(math.log10(held[0] / under(0.4))) < 0.02, held[1:], await p.ev('shownTime')], [True, [got], got])
    await p.ev("setShownTime = __own; CHARTDIALOG[0]._mouseDownTime = 0; CHARTDIALOG[0]._context.doubleClickDelay = 300; Plotly.redraw(CHARTDIALOG[0]).then(() => 1)")
    await p.move(5, 5)

    # The quantity: a stable member has a share of an amount.
    await p.choose('#chartunit', 'Mole')
    check('in moles the stable member has its share', [await levels('Mole'), await p.ev("levelTargets['Zr-90'] > 0.01")], [True, True])
    await p.choose('#chartunit', 'Mass')
    check('  in grams too', await levels('Mass'))
    await p.choose('#chartunit', 'Bq')
    check('  and none of the activity', [await levels(), await p.ev("levelTargets['Zr-90']")], [True, 0])

    # Playing.
    await p.ev("""PLAY_SECONDS = 1.2; setShownTime(0); window.__steps = [];
      (function look() { const at = Number(TIME_SLIDER.value); window.__steps.push(at); if (at < 1000) requestAnimationFrame(look); })(); 1""")
    await p.press('#timePlay')
    check('the button before it plays, and says Pause', await p.settle("document.getElementById('timePlay').getAttribute('aria-label')", 'Pause'), 'Pause')
    await p.need('window.__steps[window.__steps.length - 1] === 1000', 'the end of the play')
    steps = await p.js('window.__steps')
    check('  from the start to the horizon, never back, by way of the middle', [steps == sorted(steps), steps[-1], any(300 < s < 700 for s in steps)], [True, 1000, True])
    check('  and is a play button again', await p.settle("[document.getElementById('timePlay').getAttribute('aria-label'), playFrame]", ['Play the decay', 0]), ['Play the decay', 0])
    await p.ev('PLAY_SECONDS = 30; 1')
    await p.press('#timePlay')
    await p.need('Number(TIME_SLIDER.value) > 0 && Number(TIME_SLIDER.value) < 500', 'the play from the start again')
    await p.press('#timePlay')
    held = await p.js(STRIP)
    await p.frames(6)
    check('played from the end it starts over, and pressed again it holds', [await p.js(STRIP) == held, held['name']], [True, 'Play the decay'])
    await p.press('#timePlay')
    await p.need('!!playFrame', 'the play')
    await p.ev('TIME_SLIDER.focus()')
    await p.key('Home')
    check('the slider moved by hand stops the play', [await p.ev('playFrame'), (await p.js(STRIP))['text']], [0, 'Start'])

    # A shorter horizon, and nothing left to show.
    await p.key('End')
    await p.fill('#timeinput', '10')
    await p.key('Tab')
    s = await p.settle(STRIP, lambda v: v['time'] == 10)
    check('a shorter time horizon takes the time with it', [s['time'], s['step'], s['text']], [10, 1000, '10 y'])
    await p.press_circle('Sr-90', 'right')
    await p.need('!NODE_MENU.hidden', 'the menu')
    await p.press('[data-node-action=inventory-clear]')
    s = await p.settle(STRIP, lambda v: v['hidden'])
    check('the amount cleared: no slider, and the start again', [s['hidden'], s['time']], [True, 0])
    await p.end()


# ── The table ────────────────────────────────────────────────────────────────
TABLE = """(() => { const t = document.querySelector('#chartTable table'); if (!t || !t.getClientRects().length) return null;
  const text = (c) => c.querySelector('input') ? c.querySelector('input').value : c.textContent;
  return { head: [...t.tHead.rows[0].cells].map((c) => c.textContent), rows: [...t.tBodies[0].rows].map((r) => [...r.cells].map(text)), foot: [...t.tFoot.rows[0].cells].map((c) => c.textContent) }; })()"""


async def table(p):
    await p.open('#Sr-90')
    await p.press('#chartToggle')
    await p.need('chartIsOpen()', 'the chart window')
    check('with no amount given the window says what there is to do', [await p.ev("document.getElementById('chartEmpty').getClientRects().length > 0"), await p.ev("document.getElementById('chartFill').textContent")], [True, '1 Bq of Sr-90'])
    check('  and whose decay it is of', await p.ev("document.querySelector('.rdc-chart-window .ui-dialog-title').textContent"), 'Decay of Sr-90')
    await p.ev("document.getElementById('chartTabChart').focus()")
    await p.key('ArrowRight')
    tabs = "[...document.querySelectorAll('#chartTabs [role=tab]')].map((t) => [t.textContent, t.getAttribute('aria-selected'), t.tabIndex])"
    check('the tabs by the arrow keys', [await p.js(tabs), await p.active()], [[['Chart', 'false', -1], ['Table', 'true', 0]], 'chartTabTable'])
    t = await p.settle(TABLE, lambda v: v is not None)
    check('the table: a row for each member that decays', [t['head'][:3], [r[:3] for r in t['rows']], t['foot'][:3]],
          [['Nuclide', 'Half-life', 'At the start, Bq'], [['Sr-90', '28.79 y', ''], ['Y-90', '64.1 h', '']], ['Total', '', '0']])
    check('  at the horizon and the four powers of ten before it', [t['head'][3:], await p.ev('TABLE_TIMES.value')], [['0.1 years', '1 year', '10 years', '100 years', '1000 years'], '0.1 1 10 100 1000'])

    await p.press('#chartTabChart')
    await p.fill('#timeinput', '500')
    await p.key('Tab')
    await p.press('#chartTabTable')
    check('  which it follows', (await p.settle(TABLE, lambda v: bool(v) and v['head'][-1] == '500 years'))['head'][3:], ['0.05 years', '0.5 years', '5 years', '50 years', '500 years'])
    await p.press('#chartTabChart')
    await p.fill('#timeinput', '1e3')
    await p.key('Tab')
    await p.press('#chartTabTable')
    await p.settle(TABLE, lambda v: bool(v) and v['head'][-1] == '1000 years')

    # Typed in.
    field = lambda name: f'.table-start input[data-name="{name}"]'
    await p.press(field('Sr-90'))
    await p.type('6,21e12')
    check('while it is typed nothing is taken, or written over it', [await p.ev("CY.getElementById('Sr-90').data('IC')"), (await p.js(TABLE))['rows'][0][2]], [0, '6,21e12'])
    await p.key('Enter')
    check('Enter takes it, and goes to the next row', [await p.settle("CY.getElementById('Sr-90').data('IC')", 6.21e12), await p.ev("document.activeElement.dataset.name")], [6.21e12, 'Y-90'])
    t = await p.settle(TABLE, lambda v: v['rows'][0][2] == '6.21e12')
    good = []
    for i, years in enumerate((0.1, 1, 10, 100, 1000)):
        a, _ = strontium(years, 6.21e12)
        for r, name in enumerate(('Sr-90', 'Y-90')):
            good.append(abs(number(t['rows'][r][3 + i]) / a[name] - 1) < 6e-4)
        good.append(abs(number(t['foot'][3 + i]) / (a['Sr-90'] + a['Y-90']) - 1) < 6e-4)
    check('the values are the chain\'s, and the last row their sum', [all(good), t['foot'][2]], [True, '6.210×10¹²'])
    exact = await p.js('tableShown.rows.map((r) => r.values)')
    ends = [max(abs(exact[0][i] / strontium(y, 6.21e12)[0]['Sr-90'] - 1), abs(exact[1][i] / strontium(y, 6.21e12)[0]['Y-90'] - 1)) for i, y in enumerate((0.1, 1, 10, 100, 1000))]
    check('  to nine digits and more', max(ends) < 1e-9)
    await p.type('2')
    await p.key('ArrowUp')
    check('Up goes to the row above, and takes what was typed', [await p.settle("CY.getElementById('Y-90').data('IC')", 2), await p.ev("document.activeElement.dataset.name")], [2, 'Sr-90'])
    await p.type('6.x')
    await p.key('Enter')
    bad = "[document.activeElement.dataset.name, document.activeElement.value, document.activeElement.getAttribute('aria-invalid'), CY.getElementById('Sr-90').data('IC')]"
    check('what is no number is marked and left as it is, and nothing is taken', await p.js(bad), ['Sr-90', '6.x', 'true', 6.21e12])
    await p.key('Backspace')
    await p.key('Backspace')
    await p.type('e3')
    await p.key('ArrowDown')
    check('  put right, it is taken', [await p.settle("CY.getElementById('Sr-90').data('IC')", 6000), await p.ev("document.querySelectorAll('.table-start [aria-invalid]').length")], [6000, 0])
    await p.key('Enter')
    check('Enter in the last row stays there', await p.ev("document.activeElement.dataset.name"), 'Y-90')
    # Wrong, and then as it was; wrong, and then filled by a button.
    marked = "(() => { const i = document.querySelector('.table-start input[data-name=\"Y-90\"]'); return [i.value, i.getAttribute('aria-invalid'), i.validity.valid]; })()"
    await p.type('x')
    await p.key('Enter')
    wrong = await p.js(marked)
    await p.key('Backspace')
    await p.type('2')
    await p.key('Enter')
    check('  wrong and then as it was, it is not marked any more', [wrong, await p.js(marked)], [['x', 'true', False], ['2', None, True]])
    await p.type('x')
    await p.key('Enter')
    await p.press('#tableEquilibrium')
    check('  nor filled by a button', await p.settle(marked, lambda v: v[0] != 'x'), ['6001.52', None, True])

    # The buttons.
    await p.press('#tableOne')
    ics = "CY.nodes().map((n) => n.data('IC'))"
    check('1 Bq of the start, and nothing else', await p.settle(ics, [1, 0, 0]), [1, 0, 0])
    await p.press('#tableEquilibrium')
    got = await p.settle(ics, lambda v: v[1] > 0)
    check('daughters in equilibrium', [got[0], abs(got[1] / (Y / (Y - SR)) - 1) < 1e-12, got[2]], [1, True, 0])
    await p.press(field('Y-90'))
    shown = await p.ev('document.activeElement.value')
    await p.key('Enter')
    check('  gone through without a change, a start keeps all its digits, not the six shown', [shown, await p.js(ics)], ['1.00025', got])
    await p.press('#tableClear')
    check('Clear leaves none, and the window up', [await p.settle(ics, [0, 0, 0]), await p.ev('chartIsOpen()')], [[0, 0, 0], True])
    await p.press('#tableOne')
    await p.settle(ics, [1, 0, 0])

    # The times.
    await p.fill('#tabletimes', '100 0 2,5; 28.79 100')
    await p.key('Enter')
    t = await p.settle(TABLE, lambda v: len(v['head']) == 7)
    check('times typed: in order, each once, a comma for the decimal', t['head'][3:], ['0 years', '2.5 years', '28.79 years', '100 years'])
    check('  half of it is left after a half-life', t['rows'][0][5], '0.5')
    await p.fill('#tabletimes', '1 ten')
    await p.key('Enter')
    said = await p.settle("[TABLE_TIMES.getAttribute('aria-invalid'), TABLE_TIMES.value, !document.getElementById('rdc-status').hidden]", ['true', '1 ten', True])
    check('what are no times is marked, and said', said, ['true', '1 ten', True])
    check('  and the table stays', (await p.js(TABLE))['head'][3:], ['0 years', '2.5 years', '28.79 years', '100 years'])
    await p.fill('#tabletimes', '10 20')
    await p.key('Enter')
    check('  put right, it is drawn, and nothing is said any more', [(await p.settle(TABLE, lambda v: len(v['head']) == 5))['head'][3:], await p.js("[TABLE_TIMES.getAttribute('aria-invalid'), document.getElementById('rdc-status').hidden]")], [['10 years', '20 years'], [None, True]])
    await p.fill('#tabletimes', '')
    await p.key('Backspace')
    await p.key('Enter')
    check('  taken away, they follow the time horizon again', [(await p.settle(TABLE, lambda v: len(v['head']) == 8))['head'][3:], await p.ev('TABLE_TIMES.value')], [['0.1 years', '1 year', '10 years', '100 years', '1000 years'], '0.1 1 10 100 1000'])
    await p.fill('#tabletimes', '10 20')
    await p.key('Enter')
    await p.settle(TABLE, lambda v: len(v['head']) == 5)
    await p.choose('#timeunit', 'day')
    t = await p.settle(TABLE, lambda v: v['head'][3] == '10 days')
    close('in another unit of time', number(t['rows'][1][3]), strontium(10 / YEAR_DAYS)[0]['Y-90'], 6e-4)
    await p.choose('#timeunit', 'year')

    # In moles: the start in moles, and the stable member.
    await p.choose('#chartunit', 'Mole')
    t = await p.settle(TABLE, lambda v: 'mol' in v['head'][2])
    _, mol = strontium(20)
    check('in moles the start is in moles, and the stable member has a row, with nothing to give it', [t['head'][2], t['rows'][2][:3], abs(number(t['rows'][2][4]) / mol['Zr-90'] - 1) < 6e-4, t['foot'][2] == t['foot'][3] == t['foot'][4]], ['At the start, mol', ['Zr-90', 'Stable', '–'], True, True])
    await p.press(field('Sr-90'))
    await p.type('1')
    await p.key('Enter')
    got = await p.settle("CY.getElementById('Sr-90').data('IC')", lambda v: v > 1e6)
    close('  a mole typed is that many becquerels', got, AVOGADRO * SR / YEAR, 1e-12)
    await p.choose('#chartunit', 'DCC_ing')
    t = await p.settle(TABLE, lambda v: v['head'][2].endswith('Bq'))
    check('in another quantity the start is in becquerels, with a column of its values', [t['head'][2:4], abs(number(t['rows'][0][3]) / (got * 2.8e-8) - 1) < 6e-4], [['At the start, Bq', '0 years'], True])

    # The chart says the same; a name in the table is a way to its circle.
    await p.choose('#chartunit', 'Bq')
    await p.press('#chartTabChart')
    await p.need('chartRun && CHARTDIALOG[0].data.length === 2', 'the chart')
    a = strontium(1000, got)[0]
    ends = await p.js('chartRun.rows.map((r) => r.values[r.values.length - 1])')
    check('the chart\'s last values are the chain\'s at the horizon', [abs(ends[0] / a['Sr-90'] - 1) < 1e-9, abs(ends[1] / a['Y-90'] - 1) < 1e-9], [True, True])
    await p.press('#chartTabTable')
    await p.settle(TABLE, lambda v: v is not None)
    await p.press('.decay-table tbody tr:nth-child(2) .table-name')
    check('a name in the table is a way to its circle', await p.settle("CY.nodes('.current').map((n) => n.id())", ['Y-90']), ['Y-90'])
    x, y = await p.place('.decay-table tbody tr:nth-child(2) .table-life')
    await p.move(x, y)
    check('  and the row pointed at lights it', await p.settle("Number(CY.getElementById('Y-90').style('background-opacity'))", 0.2), 0.2)
    await p.move(5, 5)
    check('  until the pointer leaves', await p.settle("Number(CY.getElementById('Y-90').style('background-opacity'))", 1), 1)
    mark = "(() => { const b = getComputedStyle([...document.querySelectorAll('.table-name')].find((n) => n.textContent === 'Y-90').querySelector('.table-line')); return [b.borderTopColor, b.borderTopStyle]; })()"
    before = await p.js(mark)
    await p.press_circle('Y-90', 'right')
    await p.need('!NODE_MENU.hidden', 'the menu')
    await p.press('.node-menu-swatch[data-colour-index="3"]')
    await p.press('.node-menu-style[data-line-style=dot]')
    check('the mark at its name is its line in the chart, and follows its menu', [before, await p.settle(mark, ['rgb(214, 39, 40)', 'dotted'])], [['rgb(255, 127, 14)', 'solid'], ['rgb(214, 39, 40)', 'dotted']])

    # A long one; and a window that came up by itself.
    await p.go('#U-238;start=U-238:1;log=xy')
    await p.need('chartIsOpen() && !!chartRun', 'the chart')
    least = await p.js("(() => { const v = chartRun.rows.flatMap((r) => r.values).filter((x) => x > 0); return [Math.log10(Math.min(...v)), Math.log10(Math.max(...v)), CHARTDIALOG[0]._fullLayout.yaxis.range]; })()")
    check('a logarithmic quantity: twelve powers of ten under the greatest value, however far down the members go', [least[0] < least[1] - 14, abs(least[2][0] - (least[1] - 12)) < 0.5], [True, True])
    await p.press('#chartTabTable')
    await p.need('!!tableShown', 'the table')
    scroll = "[document.getElementById('chartTable').scrollLeft, document.getElementById('chartTable').scrollTop]"
    await p.ev("Object.assign(document.getElementById('chartTable'), { scrollLeft: 90, scrollTop: 170 })")
    await p.choose('#chartunit', 'Mole')
    await p.settle(TABLE, lambda v: 'mol' in v['head'][2])
    check('in another quantity the table is scrolled as it was', await p.js(scroll), [90, 170])
    await p.press_circle('U-238', 'right')
    await p.need('!NODE_MENU.hidden', 'the menu')
    await p.press('[data-node-action=inventory-clear]')
    await p.settle('inventoryGiven()', False)
    check('a window worked in stays up when the last amount is cleared', await p.ev('chartIsOpen()'))
    await p.end()


# ── The addresses ────────────────────────────────────────────────────────────
async def address(p):
    await p.open()
    check('the page as it opens has no address of a chain', [await p.start(), await p.ev('location.hash'), (await p.ev('document.title')).split(' · ')[0]], ['U-238', '', 'U-238'])
    length = await p.ev('history.length')
    await p.fill('#search-input', 'Sr-90')
    await p.key('Enter')
    await p.need("CY.nodes().first().id() === 'Sr-90'", 'Sr-90')
    check('a nuclide chosen has one, and the window its name', [await p.ev('location.hash'), (await p.ev('document.title')).split(' · ')[0]], ['#Sr-90', 'Sr-90'])
    await give(p, 'Sr-90', '3')
    await p.press_circle('Y-90', 'right')
    await p.need('!NODE_MENU.hidden', 'the menu')
    await p.press('.node-menu-swatch[data-colour-index="3"]')
    await p.key('Escape')
    await p.fill('#timeinput', '50')
    await p.key('Tab')
    await p.settle('timeEnd()', 50)
    await p.ev('setShownTime(12)')
    await p.press('#chartTabTable')
    await p.fill('#tabletimes', '3 30')
    await p.key('Enter')
    left = await p.js('chainKeep()')
    check('what a chain is left with: the amounts, a line whose colour was chosen, the horizon, the time and the table\'s times', [left['ic'], left['lines'], left['time'], left['at'], left['times']], [{'Sr-90': 3}, {'Y-90': {'color': [214, 39, 40], 'dash': 'solid'}}, ['50', 'year'], 12, '3 30'])
    # Names typed on the way to another share one step of Back.
    await p.press('.ui-dialog-titlebar-close')
    await p.fill('#search-input', 'Cs-134')
    await p.need("CY.nodes().first().id() === 'Cs-134'", 'Cs-134')
    await p.key('Backspace')
    await p.type('7')
    await p.need("CY.nodes().first().id() === 'Cs-137'", 'Cs-137')
    await p.key('Enter')
    check('two chains chosen, by three names: two steps', [await p.ev('history.length') - length, await p.ev('location.hash')], [2, '#Cs-137'])
    check('  the new chain has nothing of the last one\'s', await p.js('Object.keys(chainKeep().ic)'), [])
    await p.ev('history.back()')
    await p.need("CY.nodes().first().id() === 'Sr-90'", 'Back')
    check('Back: the chain as it was left, amounts, line, horizon and time', await p.settle('chainKeep()', left), left)
    check('  and its circles', await p.settle('Math.round(levelTargets["Sr-90"] * 1000)', 500), 500)
    await p.ev('history.back()')
    await p.need("CY.nodes().first().id() === 'U-238'", 'Back again')
    check('Back again: the page as it opened', await p.ev('location.hash'), '')
    await p.ev('history.go(2)')
    await p.need("CY.nodes().first().id() === 'Cs-137'", 'Forward')
    await p.ev('history.back()')
    await p.need("CY.nodes().first().id() === 'Sr-90'", 'Back')
    await p.reload()
    check('the page loaded again: the same chain, as it was', [await p.start(), await p.settle('chainKeep()', left)], ['Sr-90', left])
    await p.ev("location.hash = '#Co-60'")
    await p.need("CY.nodes().first().id() === 'Co-60'", 'the address typed')
    check('an address typed over the one there', (await p.js(ROW))['name'], 'Co-60')

    # A full link, opened by somebody else.
    await p.go('#Sr-90')
    await give(p, 'Sr-90', '3')
    await p.choose('#chartunit', 'DCC_ing')
    await p.press('#chartLogY')
    await p.press('#chartTotal')
    await p.fill('#timeinput', '250')
    await p.key('Tab')
    await p.settle('timeEnd()', 250)
    await p.ev('setShownTime(20)')
    await p.choose('#chainLife', '1y')
    await p.need("chainMembers().join() === 'Sr-90,Zr-90'", 'the chain without Y-90')
    link = await p.ev('placeLink().url')
    want = await p.js('chainKeep()')
    check('a full link says the database, the settings, the amounts and the chart', sorted(link.split('#')[1].split(';')),
          sorted(['Sr-90', 'db=icrp107', 'life=1y', 'start=Sr-90:3', 'until=250y', 'show=DCC_ing', 'at=20', 'log=xy']))
    other = Page(p.b)
    await other.open(link.split('rdc.html')[1])
    got = await other.js("[chainKeep(), document.getElementById('chartunit').value, XAXISTYPE, YAXISTYPE, chainSettings(), chainMembers()]")
    check('  opened elsewhere it shows the same', got, [want, 'DCC_ing', 'log', 'log', {'minBranch': '0', 'life': '1y'}, ['Sr-90', 'Zr-90']])
    check('  and keeps nothing of it for the visitor\'s next visit', await other.js("[localStorage.getItem('kvot.rdc.chain.icrp'), localStorage.getItem('kvot.rdc.chart'), localStorage.getItem('kvot.rdc.db')]"), [None, None, None])
    await other.ev('setShownTime(5); placeChanged()')
    check('  something changed, the address names the chain and what the link brought', await other.ev('location.hash'), '#Sr-90;branches=0;life=1y')
    await other.fill('#search-input', 'Cs-137')
    await other.key('Enter')
    await other.need("CY.nodes().first().id() === 'Cs-137'", 'Cs-137')
    check('  the link\'s settings go on to the next chain, and into its address', [await other.js('chainMembers()'), await other.ev('location.hash')], [['Cs-137', 'Ba-137'], '#Cs-137;branches=0;life=1y'])
    await other.ev("location.hash = '#Sr-90'")
    check('  an address without them typed over it has the visitor\'s own', await other.settle('chainMembers()', ['Sr-90', 'Y-90', 'Zr-90']), ['Sr-90', 'Y-90', 'Zr-90'])
    await other.go('#Cs-137')
    check('  and the page opened plainly', await other.js('chainMembers()'), ['Cs-137', 'Ba-137m', 'Ba-137'])

    # The settings a link brought for ENSDF do not stay there when the visitor has gone on to ICRP 107.
    await other.ev("localStorage.setItem('kvot.rdc.chain', JSON.stringify({ minBranch: '0.001', life: '10y' })); 1")
    await other.go('#U-238;db=ensdf-261207;branches=0;life=1y')
    brought = await other.js('chainSettings()')
    await other.ev("location.hash = '#Cs-137'; 1")
    await other.need("DB.key === 'icrp' && CY.nodes().nonempty()", 'the visitor\'s own database')
    await other.choose('#dbSelect', 'b:261207')
    await other.need("DB.key === 'b:261207' && CY.nodes().nonempty()", 'ENSDF')
    check('the settings of a link to ENSDF, left for ICRP 107: the visitor\'s own when they choose ENSDF', [brought, await other.js('chainSettings()'), await other.ev('location.hash')], [{'minBranch': '0', 'life': '1y'}, {'minBranch': '0.001', 'life': '10y'}, '#Cs-137'])
    await other.ev('localStorage.clear(); 1')

    # A link to a release of ENSDF, and links that cannot be followed.
    await other.go('#Sr-90;db=ensdf-261207')
    check('a link to a release of ENSDF reads it', await other.js("[DB.key, chainMembers(), document.getElementById('dbSelect').value, localStorage.getItem('kvot.rdc.db')]"), ['b:261207', ['Sr-90', 'Y-90', 'Zr-90'], 'b:261207', None])
    await give(other, 'Sr-90', '7')
    await other.reload()
    check('  loaded again, it has the amounts it had', await other.js("[DB.key, chainKeep().ic, location.hash]"), ['b:261207', {'Sr-90': 7}, '#Sr-90;db=ensdf-261207'])
    said = "[CY.nodes().first().id(), document.getElementById('rdc-status').textContent]"
    await other.go('#Xx-999')
    check('a nuclide there is not', await other.js(said), ['U-238', 'There is no “Xx-999” with a half-life in ICRP Publication 107; this is the chain of U-238.'])
    await other.go('#Sr-90;db=ensdf-990101')
    check('a release there is not', await other.js(said), ['Sr-90', 'The link is to a release of ENSDF (990101) that is not on this site; this is ICRP Publication 107.'])
    await other.go('#Sr-90;db=icrp107;start=Sr-90:3,Cs-137:5,Zr-90:1')
    check('an amount for a nuclide that is not in the chain, and one that does not decay', [await other.js(said), await other.js('chainKeep().ic')],
          [['Sr-90', 'The link gives an amount to Cs-137 and Zr-90, which are not among the nuclides that decay in this chain.'], {'Sr-90': 3}])
    await other.go('#Sr-90;db=icrp107;start=Sr-90:3')
    check('  and where all are, nothing is said', await other.js(said), ['Sr-90', ''])
    await other.go('#' + '%3Cimg%20src%3Dx%20onerror%3Dalert(1)%3E')
    check('markup in an address is text', [(await other.js(said))[0], await other.ev("document.querySelectorAll('#rdc-status *').length")], ['U-238', 0])
    await other.go('#Radium')
    check('an element\'s name opens its box', [await other.start(), await other.ev("document.querySelector('#info .elem-name').textContent")], [None, 'Radium'])
    await other.go('#help-keys')
    await other.ev('new Promise((r) => setTimeout(r, 200))')
    at = await other.js("(() => { const h = document.getElementById('help-keys').getBoundingClientRect(), b = HELP.querySelector('.modal-content').getBoundingClientRect(); return [HELP.open, h.top >= b.top && h.top < b.top + 40]; })()")
    check('a section of the help', [at, await other.start()], [[True, True], 'U-238'])
    await other.end()

    # An address gone to while the first database is being read, which a stand-in holds back until told to go.
    slow = await Page(p.b).open()
    await slow.cmd('Page.addScriptToEvaluateOnNewDocument', {'source': """Object.defineProperty(window, 'KVOT_ENSDF_SOURCES', { configurable: true, set(all) {
      const own = all.builtinSource; all.builtinSource = (rel) => new Promise((go) => { window.__go = () => { const read = own(rel); go(read); return read.then(() => 1); }; });
      Object.defineProperty(window, 'KVOT_ENSDF_SOURCES', { value: all }); } });"""})
    for then, first, what in (('#Th-232;db=ensdf-261207', ['Th-232', 'b:261207'], 'in the same database: shown when that is read'), ('#Th-232;db=icrp107', ['Th-232', 'icrp'], 'in another: shown at once, and the first is not wanted any more')):
        await slow.cmd('Page.navigate', {'url': 'about:blank'})
        await slow.until("location.href === 'about:blank'")
        await slow.cmd('Page.navigate', {'url': URL + '#Ra-226;db=ensdf-261207'})
        await slow.need('!!window.__go', 'the release asked for')
        await slow.ev(f"location.hash = '{then}'; 1")
        now = '[CY.nodes().nonempty() ? CY.nodes().first().id() : null, DB.key]'
        if first[1] == 'icrp':
            await slow.settle(now, first)
        await slow.ev('__go()')
        await slow.settle(now, first)
        await slow.still()
        check(f'an address gone to while a database is read, {what}', [*await slow.js(now), await slow.ev("document.getElementById('dbSelect').value"), await slow.ev("document.getElementById('rdc-status').hidden")], [*first, first[1], True])
    await slow.end()

    # What only this browser has cannot be named.
    await p.ev("DB = Object.assign({}, DB, { key: 'o:mine', label: 'mine.ens' }); 1")
    check('a database only this browser has is not in the link, which says so', [await p.ev('/;db=/.test(placeLink().url)'), await p.ev('placeLink().note.startsWith("It does not name mine.ens")')], [False, True])
    await p.end()


# ── Where the chains come from ───────────────────────────────────────────────
FIXTURE = os.path.normpath(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', '..', 'ensdf', 'tests', 'fixture', 'ensdf.003'))
# The release on this site comes when it is let: window.__let().
HELD = "(() => { const real = SRC.builtinSource; SRC.builtinSource = function (rel) { const coming = real.call(this, rel); return new Promise((r) => { window.__let = () => { window.__let = null; r(coming); }; }); }; })(); 1"
MENU_SAYS = "[DB.key, document.getElementById('dbSelect').value, document.getElementById('dbStatus').classList.contains('busy')]"


async def sources(p):
    await p.open('#Sr-90')
    await p.need('DBS.ready', 'the releases')
    release = await p.ev("'b:' + DBS.releases[0].id")
    await p.ev(HELD)

    # Another wanted, and then the one in use after all.
    await p.choose('#dbSelect', release)
    await p.need('!!window.__let', 'the release asked for')
    await p.choose('#dbSelect', 'icrp')
    check('the database in use chosen again while another is read: that one is not wanted any more', await p.settle(MENU_SAYS, ['icrp', 'icrp', False]), ['icrp', 'icrp', False])
    await p.ev('window.__let(); 1')
    await p.ev('new Promise((r) => setTimeout(r, 300))')
    check('  and does not come', [await p.ev('DB.key'), await p.start(), await p.ev("localStorage.getItem('kvot.rdc.db')")], ['icrp', 'Sr-90', None])

    # A database that comes while an amount is being given.
    await p.ev('localStorage.clear(); 1')
    await p.go('#Sr-90')
    await p.need('DBS.ready', 'the releases')
    await p.ev(HELD)
    await p.choose('#dbSelect', release)
    await p.need('!!window.__let', 'the release asked for')
    await p.press_circle('Sr-90', 'right')
    await p.press('[data-node-action=inventory-set]')
    await p.need('icDialog.open', 'the dialog of the initial amount')
    await p.ev('window.__let(); 1')
    await p.ev('new Promise((r) => setTimeout(r, 300))')
    check('a database that comes while an amount is given waits for it', [await p.ev('icDialog.open'), await p.ev('DB.key')], [True, 'icrp'])
    await p.type('25')
    await p.key('Enter')
    await p.need(f"DB.key === '{release}' && CY.nodes().nonempty()", 'the other database')
    check('  and the amount goes with the chain', [await p.start(), await p.ev("CY.getElementById('Sr-90').data('IC')")], ['Sr-90', 25])

    # Back while an amount is being given: the amount was for the chain now left.
    await p.fill('#search-input', 'cs-137')
    await p.key('Enter')
    await p.need("CY.nodes().first().id() === 'Cs-137'", 'the chain of Cs-137')
    await p.ev("updateIC(CY.getElementById('Cs-137')); 1")
    await p.need('icDialog.open', 'the dialog of the initial amount')
    await p.ev('history.back(); 1')
    await p.need("CY.nodes().first().id() === 'Sr-90'", 'the chain gone back to')
    check('Back while an amount is given closes its dialog', await p.settle('icDialog.open', False), False)

    # A link's database is being read, and the chain on show is still another's: what is done to that one leaves the link's address alone.
    await p.ev('localStorage.clear(); 1')
    await p.go('#Sr-90;start=Sr-90:5')
    await p.need('DBS.ready && chartIsOpen()', 'the releases, and the chart')
    await p.press('#chartTabTable')
    await p.ev(HELD)
    code = 'ensdf-' + release[2:]
    await p.ev(f"location.hash = '#Cs-137;db={code}'; 1")
    await p.need('!!window.__let', 'the release asked for')
    await p.press('.table-start input')
    await p.type('7')
    await p.key('Enter')
    await p.settle("CY.getElementById('Sr-90').data('IC')", 7)
    check('an amount typed while a link\'s database is read: the address is the link\'s', await p.ev('location.hash'), f'#Cs-137;db={code}')
    await p.ev('window.__let(); 1')
    check('  and so is the chain that comes', [await p.settle("CY.nodes().nonempty() && CY.nodes().first().id()", 'Cs-137'), await p.ev('DB.key'), await p.ev('location.hash')], ['Cs-137', release, f'#Cs-137;db={code}'])
    await p.ev('history.back(); 1')
    await p.need("DB.key === 'icrp' && CY.nodes().nonempty() && CY.nodes().first().id() === 'Sr-90'", 'the chain gone back to')
    await p.ev(f"location.hash = '#I-131;db={code}'; 1")
    await p.need('!!window.__let', 'the release asked for again')
    await p.fill('#search-input', 'ra-226')
    await p.key('Enter')
    await p.need("CY.nodes().first().id() === 'Ra-226'", 'the chain of Ra-226')
    await p.ev('window.__let(); 1')
    await p.ev('new Promise((r) => setTimeout(r, 300))')
    check('a nuclide chosen meanwhile: that chain stays, and the link\'s does not come over it', [await p.start(), await p.ev('DB.key'), await p.ev('location.hash'), await p.ev("document.getElementById('dbStatus').classList.contains('busy')")], ['Ra-226', 'icrp', '#Ra-226', False])

    # A circle's menu goes with its chain.
    await p.press_circle('Ra-226', 'right')
    await p.need('!NODE_MENU.hidden', 'the menu')
    await p.ev("location.hash = '#Pu-239'; 1")
    await p.need("CY.nodes().nonempty() && CY.nodes().first().id() === 'Pu-239'", 'another chain')
    check('an address gone to with a circle\'s menu open closes it', [await p.ev('NODE_MENU.hidden'), await p.active()], [True, 'cy'])
    await p.press_circle('Pu-239', 'right')
    await p.need('!NODE_MENU.hidden', 'the menu')
    await p.ev("selectExactTreeNode('Lead', { userInitiated: true }); 1")
    await p.need('CY.nodes().empty()', 'an element in its place')
    check('  and so does an element chosen', await p.ev('NODE_MENU.hidden'))
    await p.ev("localStorage.setItem('kvot.rdc.db', %s); 1" % json.dumps(release))
    await p.go('#Sr-90')
    await p.need(f"DB.key === '{release}'", 'the other database')

    # The list is whole again before anything else can be pressed or gone to.
    await p.ev("document.getElementById('sortToggle').click(); setTimeout(() => { window.__found = selectExactTreeNode('Co-60', { userInitiated: true }); }); 1")
    check('a nuclide chosen as soon as the list has been sorted is found, and stays', [await p.settle('window.__found', True), await p.settle('CY.nodes().first().id()', 'Co-60'), await p.settle("elementTree().get_selected(true).map((n) => n.text)", ['Co-60'])], [True, 'Co-60', ['Co-60']])
    await p.go('#Sr-90')
    await p.need(f"DB.key === '{release}' && CY.nodes().nonempty()", 'the other database')
    for address, there in (('#Co-60', 'Co-60'), ('#Cs-137;db=icrp107', 'Cs-137')):
        await p.ev(f"location.hash = '{address}'; 1")
        await p.need(f"CY.nodes().nonempty() && CY.nodes().first().id() === '{there}'", address)
        await p.still()
    await p.ev("(() => { const real = window.useDatabase; window.useDatabase = function () { real.apply(this, arguments); window.useDatabase = real; history.back(); }; })(); history.back(); 1")
    shown = "[location.hash.slice(1).split(';')[0], CY.nodes().nonempty() && CY.nodes().first().id(), elementTree().get_selected(true).map((n) => n.text).join()]"
    await p.settle(shown, ['Sr-90'] * 3)
    await p.ev('new Promise((r) => setTimeout(r, 300))')
    check('two steps of Back, the second as another database comes: the chain and the list are the address\'s', await p.js(shown), ['Sr-90'] * 3)

    # What the visitor chose is kept, though it could not be had this once.
    for held_back, word in (('*261207/summary.js*', 'could not be opened'), ('*data/releases.js*', 'did not load')):
        await p.ev(f"localStorage.setItem('kvot.rdc.db', '{release}'); 1")
        await p.cmd('Network.setBlockedURLs', {'urls': [held_back.replace('261207', release[2:])]})
        await p.go('')
        said = await p.settle("document.querySelector('.failure-banner-text') ? document.querySelector('.failure-banner-text').textContent : ''", lambda v: word in (v or ''))
        check(f'{held_back.strip("*")} held back: ICRP 107 instead, and said', [await p.ev('DB.key'), await p.start(), word in said], ['icrp', 'U-238', True])
        await p.cmd('Network.setBlockedURLs', {'urls': []})
        await p.go('')
        check('  and the visitor\'s own at the next visit', await p.settle('DB.key', release), release)
    p.errors = [e for e in p.errors if 'did not arrive' not in e and 'could not load' not in e and 'summary.js' not in e and 'releases.js' not in e]

    # A file of one mass number, which has no U-238; and one the browser will not let go of.
    with open(FIXTURE, 'rb') as f:
        text = base64.b64encode(f.read()).decode()
    await p.go('#U-238')
    await p.ev(f"openChosen([new File([Uint8Array.from(atob('{text}'), (c) => c.charCodeAt(0))], 'ensdf.003')]); 1")
    await p.need("DB.key.indexOf('s:') === 0 && CY.nodes().nonempty()", 'the file as a database')
    check('a file without U-238 shows the first nuclide it has', [await p.start(), await p.ev('DB.ensdf.states.size')], ['H-3', 1])
    check('  and has 1 radioactive state, not states', [await p.ev("document.getElementById('dbStatus').textContent.endsWith('1 radioactive state')"), await p.settle("/: 1 radioactive state read in/.test(document.querySelector('.failure-banner-text').textContent)", True)], [True, True])
    await p.go('')
    await p.need("DB.key.indexOf('s:') === 0", 'the file read again')
    check('  so too at the next visit', await p.start(), 'H-3')
    await p.ev("(() => { const real = SRC.IDB.remove; window.__free = () => { SRC.IDB.remove = real; }; SRC.IDB.remove = () => Promise.reject(new Error('the disk is full')); })(); 1")
    await p.press('#dbForget')
    said = await p.settle("document.querySelector('.failure-banner-text').textContent", lambda v: 'still kept' in v)
    check('a database the browser will not let go of stays, and is said to', ['still kept' in said, await p.ev("DB.key.indexOf('s:')"), await p.ev("document.getElementById('dbForget').hidden")], [True, 0, False])
    p.errors = [e for e in p.errors if 'the disk is full' not in e]
    await p.ev('window.__free(); 1')
    await p.press('#dbForget')
    check('  and one it does is gone', [await p.settle('DB.key', release), await p.js("SRC.IDB.list().then((l) => 0) && DBS.stored.length")], [release, 0])
    await p.end()


# ── Pictures, files and the link ─────────────────────────────────────────────
MENU = """(() => { const m = [...document.querySelectorAll('.rdc-menu')].find((x) => x.getClientRects().length); return m ? [...m.querySelectorAll('[role=menuitem]')].filter((i) => i.getClientRects().length).map((i) => i.dataset.command) : null; })()"""


async def save(p):
    await p.open('#Sr-90')
    await p.ev("document.getElementById('chainSave').focus()")
    await p.key('Enter')
    check('the bar\'s menu by the keyboard', [await p.settle(MENU, lambda v: v is not None), await p.active()], [['png', 'svg', 'copy', 'xlsx', 'link'], 'print-decay-chain'])
    await p.key('ArrowUp')
    check('  Up from the first is the last', await p.active(), 'Copy link')
    await p.key('Escape')
    check('  Escape closes it, and the button has the keyboard', [await p.js(MENU), await p.active(), await p.ev("document.getElementById('chainSave').getAttribute('aria-expanded')")], [None, 'chainSave', 'false'])

    async def chain(command, n=None):
        await p.press('#chainSave')
        await p.settle(MENU, lambda v: v is not None)
        await p.press(f'#chainSaveMenu [data-command={command}]')
        return await p.file(n) if n else None

    async def chart(command, n=None):
        await p.press('#chartSave')
        await p.settle(MENU, lambda v: v is not None)
        await p.press(f'#chartSaveMenu [data-command={command}]')
        return await p.file(n) if n else None

    WHITE = [255, 255, 255, 255]
    name, kind, svg = await chain('svg', 1)
    root = ET.fromstring(svg)
    ns = '{http://www.w3.org/2000/svg}'
    width, height = float(root.get('width')), float(root.get('height'))
    words = ' '.join(t for t in root.itertext())
    check('the chain as SVG: a document of its own, with every member', [name, kind, len(list(root.iter(ns + 'circle'))) >= 3, all(w in words for w in ('Sr', 'Zr', '28.79 y', '64.1 h', 'Stable', 'β-', '100%'))], ['Sr-90.svg', 'image/svg+xml', True, True])
    check('  with no page\'s markup in it, which a drawing program cannot show', list(root.iter(ns + 'foreignObject')), [])
    name, kind, _ = await chain('png', 2)
    picture = await p.picture('window.__saved[1].blob')
    check('the chain as PNG: three dots to a pixel, on white', [name, kind, abs(picture['width'] - 3 * width) <= 1, abs(picture['height'] - 3 * height) <= 1, picture['corner'], picture['colours'] > 20], ['Sr-90.png', 'image/png', True, True, WHITE, True])
    await p.ev("document.documentElement.setAttribute('data-theme', 'dark')")
    await p.frames()
    _, _, dark = await chain('svg', 3)
    check('  the same in the dark theme', dark == svg)
    await chain('png', 4)
    picture = await p.picture('window.__saved[3].blob')
    check('  and on white', picture['corner'], WHITE)

    # The clipboard.
    await chain('copy')
    await p.need('!!window.__clip.picture', 'the picture copied')
    picture = await p.picture('window.__clip.picture')
    check('the picture copied is the same', [picture['type'], abs(picture['width'] - 3 * width) <= 1, picture['corner'], await p.settle("document.querySelector('.failure-banner-text').textContent", 'Picture copied.')], ['image/png', True, WHITE, 'Picture copied.'])
    await chain('link')
    check('the link copied', [await p.settle('window.__clip.text', lambda v: bool(v)), await p.settle("document.querySelector('.failure-banner-text').textContent", 'Link copied.')], [URL + '#Sr-90;db=icrp107', 'Link copied.'])
    await p.ev('window.__clip.refuse = true')
    await chain('link')
    check('refused by the browser: said, and the link is in the address bar', [(await p.settle("document.querySelector('.failure-banner-text').textContent", lambda v: 'did not let' in v)), await p.settle('location.hash', '#Sr-90;db=icrp107')],
          ['The browser did not let the page copy. The link is in the address bar now: copy it from there.', '#Sr-90;db=icrp107'])
    await chain('copy')
    check('  a picture refused: said, and what to do', await p.settle("document.querySelector('.failure-banner-text').textContent", lambda v: 'PNG' in v), 'The browser did not let the page copy. Save it as a PNG file instead.')
    await p.ev('window.__clip.refuse = false')

    # The workbook asked for again while its scripts are on their way: each is loaded once.
    both = json.loads(await p.ev("Promise.all([chainWorkbook(), chainWorkbook()]).then((books) => JSON.stringify(books.map((book) => book.size > 1000)), (error) => JSON.stringify(String(error)))"))
    check('the workbook asked for twice at once: made twice, by scripts loaded once', [both, await p.ev("document.querySelectorAll('script[src*=\"xlsxwrite\"]').length"), p.errors], [[True, True], 1, []])

    # The workbook, first with nothing to decay.
    name, kind, data = await chain('xlsx', 5)
    book = openpyxl.load_workbook(io.BytesIO(data))
    check('the workbook with no amount given: the nuclides, the branches and what it is', [name, book.sheetnames], ['Sr-90.xlsx', ['Nuclides', 'Branches', 'About']])
    await give(p, 'Sr-90', '1e6')
    await p.need('chartIsOpen() && !!chartRun', 'the chart')
    name, kind, data = await chain('xlsx', 6)
    book = openpyxl.load_workbook(io.BytesIO(data))
    check('  and with one: the table and the chart too', book.sheetnames, ['Nuclides', 'Branches', 'Table', 'Over time', 'About'])
    check('  its headings bold, and in view however far one scrolls', [[book[s]['A1'].font.b, bool(book[s]['A2'].font.b), book[s].freeze_panes] for s in book.sheetnames[:4]], [[True, False, 'B2']] * 4)
    rows = list(book['Nuclides'].values)
    column = {h: i for i, h in enumerate(rows[0])}
    sr = rows[1]
    check('  a row for each member', [[r[0] for r in rows[1:]], sr[column['Half-life']], rows[3][column['Half-life (s)']]], [['Sr-90', 'Y-90', 'Zr-90'], '28.79 y', None])
    close('    the decay constant', sr[column['Decay constant (1/s)']], SR / YEAR, 1e-12)
    close('    the specific activity', sr[column['Specific activity (Bq/g)']], SR / YEAR * AVOGADRO / MASS['Sr-90'], 1e-12)
    check('    the coefficients and the amount', [sr[column['Ingestion, adult (Sv/Bq)']], sr[column['At the start (Bq)']]], [2.8e-8, 1e6])
    check('  a row for each branch', [list(r[:4]) for r in list(book['Branches'].values)[1:]], [['Sr-90', 'β-', 'Y-90', 1], ['Y-90', 'β-', 'Zr-90', 1]])
    over = list(book['Over time'].values)
    good = all(abs(r[1] / strontium(r[0], 1e6)[0]['Sr-90'] - 1) < 1e-9 and abs(r[2] / max(strontium(r[0], 1e6)[0]['Y-90'], 1e-300) - 1) < 1e-6 for r in over[2:])
    check('  the chart\'s values are the chain\'s', [list(over[0]), len(over) - 1, good], [['Time (years)', 'Sr-90', 'Y-90', 'Total'], 601, True])
    about = dict((r[0], r[1]) for r in book['About'].values)
    check('  and what it is of', [about['Decay chain of'], about['Data source']], ['Sr-90', 'ICRP Publication 107'])

    # The chart window's menu.
    await p.press('#chartSave')
    check('the chart\'s menu: what the chart can give', await p.settle(MENU, lambda v: v is not None), ['chart-png', 'chart-svg', 'chart-copy', 'chart-csv', 'xlsx'])
    await p.key('Escape')
    name, kind, _ = await chart('chart-png', 7)
    picture = await p.picture('window.__saved[6].blob')
    light = [int(c) for c in re.findall(r'\d+', await p.ev("themeColour('paper', false)"))] + [255]
    check('the chart as PNG: large, and on white in the dark theme too', [name, picture['width'], picture['height'], picture['corner']], ['Sr-90_Activity_Bq.png', 2250, 1400, light])
    name, kind, data = await chart('chart-svg', 8)
    text = data.decode()
    root = ET.fromstring(text)
    check('  as SVG', [name, root.tag.endswith('svg'), 'Decay of Sr-90' in text, 'Y-90' in text], ['Sr-90_Activity_Bq.svg', True, True, True])
    name, kind, data = await chart('chart-csv', 9)
    lines = data.decode('utf-8-sig').split('\r\n')
    last = [float(v) for v in lines[-1].split(',')]
    check('  its values as CSV', [name, lines[0], lines[1], last[0], abs(last[1] / strontium(1000, 1e6)[0]['Sr-90'] - 1) < 1e-9], ['Sr-90_Activity_Bq.csv', 'RDC export', 'Data source,ICRP Publication 107', 1000, True])
    await p.ev('window.__clip.picture = null')
    await chart('chart-copy')
    await p.need('!!window.__clip.picture', 'the chart copied')
    check('  copied', (await p.picture('window.__clip.picture'))['width'], 2250)
    await p.ev("Plotly.relayout(CHARTDIALOG[0], { 'xaxis.range': [0, 2] }).then(() => Plotly.restyle(CHARTDIALOG[0], { visible: 'legendonly' }, [1])).then(() => 1)")
    _, _, data = await chart('chart-svg', 10)
    ticks = lambda svg: {''.join(g.itertext()).replace('\u200b', '') for g in ET.fromstring(svg).iter(ns + 'g') if g.get('class') == 'xtick'}
    check('  zoomed in to 100 years, and a line put away: as it is on show', [{'1', '102', '103'} <= ticks(text), {'1', '102'} <= ticks(data.decode()), '103' in ticks(data.decode()), 'Y-90' in data.decode()], [True, True, False, False])
    await p.press('#chartTabTable')
    await p.need('!!tableShown', 'the table')
    await p.press('#chartSave')
    check('the table\'s menu', await p.settle(MENU, lambda v: v is not None), ['table-copy', 'table-csv', 'xlsx'])
    await p.key('Escape')
    name, kind, data = await chart('table-csv', 11)
    lines = data.decode('utf-8-sig').split('\r\n')
    check('  as CSV', [name, lines[5].split(',')[:3], lines[6].split(',')[:3], lines[-1].split(',')[0]], ['Sr-90_Activity_Bq_table.csv', ['Nuclide', 'Half-life', 'At the start (Bq)'], ['Sr-90', '28.79 y', '1000000.00000'], 'Total'])
    await p.ev('window.__clip.text = null')
    await chart('table-copy')
    lines = (await p.settle('window.__clip.text', lambda v: bool(v))).split('\n')
    check('  copied for a spreadsheet', [len(lines), {len(row.split('\t')) for row in lines}, lines[1].split('\t')[:3]], [4, {8}, ['Sr-90', '28.79 y', '1000000']])
    await p.ev("DB = Object.assign({}, DB, { label: '=1+1' }); 1")
    _, _, data = await chain('xlsx', 12)
    check('a file\'s name that begins with = is text in the workbook, not a formula', dict((r[0], r[1]) for r in openpyxl.load_workbook(io.BytesIO(data))['About'].values)['Data source'], ' =1+1')

    # Nothing chosen.
    await p.ev("elementTree().deselect_all(); 1")
    await p.need('CY.nodes().empty()', 'an empty graph')
    files = await p.ev('window.__saved.length')
    for command in ('png', 'xlsx', 'link'):
        await p.ev("document.querySelector('.failure-banner-text').textContent = ''")
        await chain(command)
        check(f'with nothing chosen, {command}: a word to choose first', (await p.settle("document.querySelector('.failure-banner-text').textContent", lambda v: bool(v))).startswith('Choose a radionuclide first'))
    check('  and no file', await p.ev('window.__saved.length'), files)
    await p.end()


# ── A phone ──────────────────────────────────────────────────────────────────
# What of the chain lies under something of the page's, and what of the page is outside the screen.
COVERED = """(() => { const g = GRAPH.getBoundingClientRect(), out = [];
  const over = ['#chartToggle', '#graphZoom', '#timeStrip', '#treeShow', '#databar', 'footer'].map((q) => document.querySelector(q)).filter((e) => e && e.getClientRects().length).map((e) => [e.id || e.tagName, e.getBoundingClientRect()]);
  CY.nodes().filter((n) => !isFission(n)).forEach((n) => { const p = n.renderedPosition(), r = n.renderedWidth() / 2, x = g.left + p.x, y = g.top + p.y;
    if (x - r < 0 || x + r > innerWidth) out.push(n.id() + ' outside');
    for (const [id, b] of over) if (Math.hypot(Math.max(b.left - x, 0, x - b.right), Math.max(b.top - y, 0, y - b.bottom)) < r) out.push(n.id() + ' under ' + id); });
  return out; })()"""
OUTSIDE = """[...document.querySelectorAll('body *')].filter((e) => { const r = e.getBoundingClientRect(), s = getComputedStyle(e);
  return r.width > 0 && r.height > 0 && s.visibility !== 'hidden' && (r.right > innerWidth + 1 || r.left < -1) && !e.closest('header h1, #chartTable, #cy, #elementList, svg, .visually-hidden, .modebar-container, .ui-autocomplete'); }).map((e) => (e.id || e.className || e.tagName) + '').slice(0, 5)"""


async def phone(p):
    first = True
    for width, height in ((390, 664), (360, 560)):
        at = f'{width}×{height}: '
        if first:
            await p.open('', width, height, mobile=True)
            first = False
        else:
            await p.size(width, height, True)
            await p.go()
        check(at + 'the chain clear of everything, and nothing wider than the screen', [await p.js(COVERED), await p.js(OUTSIDE), await p.ev('document.documentElement.scrollWidth <= innerWidth')], [[], [], True])
        small = """[...document.querySelectorAll('input:not([type=range]):not([type=file]), select')].filter((e) => e.getClientRects().length && parseFloat(getComputedStyle(e).fontSize) < 16).map((e) => e.id)"""
        check(at + 'every field in letters that make no phone zoom', await p.js(small), [])
        await p.press_circle('Ra-226')
        await p.need('!NODE_MENU.hidden', 'the menu by a tap')
        inside = "(() => { const r = NODE_MENU.getBoundingClientRect(); return r.left >= 0 && r.right <= innerWidth && r.top >= 0 && r.bottom <= innerHeight; })()"
        check(at + 'a tap on a circle opens its menu, inside the screen', [await p.ev("document.getElementById('node-menu-title').textContent"), await p.ev(inside)], ['Ra-226', True])
        await p.press('[data-node-action=nuclide-data]')
        await p.need('cardIsOpen()', 'the card')
        await p.still()
        sheet = await p.js("""(() => { const c = CARD.getBoundingClientRect(), g = GRAPH.getBoundingClientRect(), n = CY.getElementById('Ra-226'), y = g.top + n.renderedPosition('y'), f = document.querySelector('body > footer').getBoundingClientRect();
          const x = document.getElementById('cardClose').getBoundingClientRect();
          return { wide: c.left <= 8 && c.right >= innerWidth - 8, foot: c.bottom <= innerHeight + 1 && c.bottom >= Math.min(innerHeight, f.top) - 12, above: y + n.renderedHeight() / 2 <= c.top + 1 && y - n.renderedHeight() / 2 >= g.top - 1, close: Math.min(x.width, x.height) >= 36, scrolls: document.getElementById('cardBody').scrollWidth <= document.getElementById('cardBody').clientWidth + 1 }; })()""")
        check(at + 'its card along the foot, the member over it', sheet, {'wide': True, 'foot': True, 'above': True, 'close': True, 'scrolls': True})
        check(at + '  nothing of it outside the screen', await p.js(OUTSIDE), [])
        await p.press('#cardClose')
        await p.settle('cardIsOpen()', False)
        await p.press_circle('Pb-206')
        check(at + 'a stable one has no menu: its card opens', await p.settle("cardIsOpen() && document.getElementById('cardTitle').textContent", 'Pb-206'), 'Pb-206')
        await p.press('#cardClose')

        # A finger held on a circle: the menu comes before it is let go, and goes when the circle is dragged.
        x, y = await p.circle('Ra-226')
        await p.cmd('Input.dispatchTouchEvent', {'type': 'touchStart', 'touchPoints': [{'x': x, 'y': y}]})
        came = await p.settle('!NODE_MENU.hidden', True)
        for step in range(1, 7):
            await p.cmd('Input.dispatchTouchEvent', {'type': 'touchMove', 'touchPoints': [{'x': x - 8 * step, 'y': y + 6 * step}]})
        gone = await p.settle('NODE_MENU.hidden', True)
        await p.cmd('Input.dispatchTouchEvent', {'type': 'touchEnd', 'touchPoints': []})
        to = await p.circle('Ra-226')
        check(at + 'held on a circle, a finger opens the menu too, and dragging the circle closes it', [came, gone, abs(to[0] - x + 48) < 10, abs(to[1] - y - 36) < 10], [True, True, True, True])
        await p.press('#zoomFit')

        # The chart window is the screen; the strip is over the foot of the chain.
        await p.press('#chartToggle')
        await p.need("document.body.classList.contains('chart-fullscreen')", 'the chart over the screen')
        await p.press('#chartFillAll')
        await p.need('!!chartRun', 'the chart')
        await p.still()
        head = await p.js("""(() => { const d = document.querySelector('.rdc-chart-window').getBoundingClientRect(), plot = CHARTDIALOG[0].querySelector('.nsewdrag').getBoundingClientRect(), bar = CHARTDIALOG[0].querySelector('.modebar').getBoundingClientRect(), h = document.getElementById('chartHead').getBoundingClientRect();
          return { wide: d.left === 0 && Math.round(d.right) === innerWidth, plot: plot.width > innerWidth * 0.5 && plot.height > 90, under: plot.top >= h.bottom - 1, tools: bar.right <= innerWidth && bar.bottom <= plot.top + 1 }; })()""")
        check(at + 'the chart over the screen, its plot under the settings', head, {'wide': True, 'plot': True, 'under': True, 'tools': True})
        check(at + '  nothing of it outside', await p.js(OUTSIDE), [])
        check(at + '  every field in 16 px there too', await p.js(small), [])
        box, under = await p.js(PLOT), await times_under(p)
        await p.tap(box[0] + box[2] * 0.6, box[1] + box[3] * 0.4)
        held = await p.settle('shownTime', lambda v: v > 0)
        check(at + 'a tap on the chart holds the time there, and its line is on it', [held > 0 and abs(math.log10(held / under(0.6))) < 0.02, await p.settle(MARK, True)], [True, True])
        await p.press('#chartTabTable')
        await p.settle(TABLE, lambda v: v is not None)
        scrolled = await p.js("""(() => { const t = document.getElementById('chartTable'), name = t.querySelector('tbody .table-name'), was = name.getBoundingClientRect().left; t.scrollLeft = 150; const now = name.getBoundingClientRect().left, moved = t.scrollLeft; t.scrollLeft = 0; return { moved: moved > 0, name: Math.abs(now - was) < 2 }; })()""")
        check(at + 'the table scrolls sideways under the names', scrolled, {'moved': True, 'name': True})
        await p.press('.ui-dialog-titlebar-close')
        await p.settle('chartIsOpen()', False)
        await p.still()
        strip = await p.js("""(() => { const s = document.getElementById('timeStrip').getBoundingClientRect(), r = TIME_SLIDER.getBoundingClientRect(), f = document.querySelector('body > footer').getBoundingClientRect(), b = document.getElementById('timePlay').getBoundingClientRect();
          return { shown: s.width > 0, inside: s.left >= 0 && s.right <= innerWidth && s.bottom <= f.top + 1, slider: r.width >= 90, play: Math.min(b.width, b.height) >= 32 }; })()""")
        check(at + 'the slider under the chain, long enough for a finger', strip, {'shown': True, 'inside': True, 'slider': True, 'play': True})
        check(at + '  at the time tapped on the chart', (await p.js(STRIP))['time'], held)
        await p.press('#zoomFit')
        await p.still()
        check(at + '  and the chain clear of it', await p.js(COVERED), [])
        await p.press('#chainSave')
        await p.settle(MENU, lambda v: v is not None)
        menu = await p.js("(() => { const r = document.getElementById('chainSaveMenu').getBoundingClientRect(); return [r.left >= 0 && r.right <= innerWidth && r.bottom <= innerHeight, [...document.querySelectorAll('#chainSaveMenu [role=menuitem]')].every((i) => i.getBoundingClientRect().height >= 38)]; })()")
        check(at + 'the save menu inside the screen, its lines tall enough', menu, [True, True])
        await p.tap(width / 2, height / 2)
        check(at + '  and a press elsewhere closes it', await p.settle(MENU, None), None)
    # Held on its side.
    await p.size(664, 390, True)
    await p.go('#Ra-226')
    check('on its side: nothing outside the screen', [await p.js(OUTSIDE), await p.ev('document.documentElement.scrollWidth <= innerWidth')], [[], True])
    for width, height in ((664, 340), (844, 390), (932, 430)):
        await p.size(width, height, True)
        await p.go('#Ra-226;start=Ra-226:1')
        await p.need('chartIsOpen() && !!chartRun', 'the chart')
        await p.still()
        got = await p.js("""(() => { const d = document.querySelector('.rdc-chart-window').getBoundingClientRect(), plot = CHARTDIALOG[0].querySelector('.nsewdrag').getBoundingClientRect();
          return [Math.round(d.left), Math.round(d.top), Math.round(d.width) === innerWidth, Math.round(d.height) === innerHeight, plot.height > innerHeight * 0.35, document.body.classList.contains('chart-fullscreen')]; })()""")
        check(f'  {width}×{height}: the chart is the screen there too, with room for its plot', got, [0, 0, True, True, True, True])
        await p.press('.ui-dialog-titlebar-close')
        check('    and its × gives the chain back', [await p.settle('chartIsOpen()', False), await p.ev("document.body.classList.contains('chart-fullscreen')")], [False, False])
    await p.end()


# ── The smaller things ───────────────────────────────────────────────────────
# The texts on show that are faint on what they stand on (under 4.5:1, or 3:1 where they are large), and those in another typeface than the page's.
# What a text stands on are the colours behind it, one over the other as the browser lays them. A sign alone has no typeface to keep, and the name of a
# button that shows only its icon is written far to its left.
TEXTS = """(() => {
  const ctx = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
  const rgba = (colour) => { ctx.clearRect(0, 0, 1, 1); ctx.fillStyle = colour; ctx.fillRect(0, 0, 1, 1); const d = ctx.getImageData(0, 0, 1, 1).data; return [d[0], d[1], d[2], d[3] / 255]; };
  const over = (top, under) => [0, 1, 2].map((i) => top[i] * top[3] + under[i] * (1 - top[3])).concat(1);
  const light = (colour) => { const [r, g, b] = colour.map((v) => (v / 255 <= 0.04045 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4)); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
  const faint = [], face = [];
  let read = 0;
  for (const e of document.querySelectorAll('body *')) {
    if (e.disabled || e.closest('svg, #cy, script, style, noscript, option, input[type=range], input[type=file]')) continue;
    const field = e.matches('input, select');
    const words = (field ? e.value || e.placeholder || '' : [...e.childNodes].filter((n) => n.nodeType === 3).map((n) => n.textContent).join(' ')).trim();
    const r = e.getBoundingClientRect(), s = getComputedStyle(e);
    if (!words || !r.width || !r.height || r.bottom <= 0 || r.top >= innerHeight || s.visibility !== 'visible') continue;
    const at = document.elementFromPoint(Math.min(innerWidth - 1, Math.max(0, r.left + Math.min(6, r.width / 2))), Math.min(innerHeight - 1, Math.max(0, r.top + r.height / 2)));
    if (!at || !(e.contains(at) || at.contains(e))) continue;
    const layers = [];
    let see = 1, picture = false;
    for (let x = e; x; x = x.parentElement) {
      const look = getComputedStyle(x);
      see *= Number(look.opacity);
      if (layers.length && layers[layers.length - 1][3] === 1) continue;
      if (look.backgroundImage !== 'none' && !field) picture = true;
      layers.push(rgba(look.backgroundColor));
    }
    if (picture || see === 0) continue;
    const ground = layers.reverse().reduce((under, top) => over(top, under), [255, 255, 255, 1]);
    const ink = rgba(field && !e.value ? getComputedStyle(e, '::placeholder').color : s.color);
    ink[3] *= see;
    const a = light(over(ink, ground)), b = light(ground), ratio = (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
    const large = parseFloat(s.fontSize) >= 24 || (parseFloat(s.fontSize) >= 18.66 && Number(s.fontWeight) >= 700);
    read++;
    if (ratio < (large ? 3 : 4.5)) faint.push([words.slice(0, 30), Math.round(ratio * 100) / 100]);
    if (/[\\p{L}\\p{N}]{2}/u.test(words) && parseFloat(s.textIndent) >= 0 && !/^"?IBM Plex/.test(s.fontFamily)) face.push([words.slice(0, 30), s.fontFamily.slice(0, 30)]);
  }
  return { faint, face, read };
})()"""


async def small(p):
    await p.open('#Sr-90')
    # A line chosen before there is a chart.
    await p.press_circle('Y-90', 'right')
    await p.need('!NODE_MENU.hidden', 'the menu')
    await p.press('.node-menu-swatch[data-colour-index="4"]')
    await p.press('.node-menu-style[data-line-style=dot]')
    check('the menu shows the line chosen', await p.js("[...NODE_MENU.querySelectorAll('[aria-checked=true]')].map((b) => b.dataset.colourIndex || b.dataset.lineStyle)"), ['4', 'dot'])
    await p.key('Escape')
    await p.press_circle('Sr-90', 'right')
    await p.need('!NODE_MENU.hidden', 'the menu')
    check('the start\'s menu has no line to start its chain', await p.ev("document.querySelector('[data-node-action=start-here]').getClientRects().length"), 0)
    await p.press('[data-node-action=inventory-add-bq]')
    await p.need('!!chartRun', 'the chart')
    line = await p.js("(() => { const t = CHARTDIALOG[0].data.find((d) => d.name === 'Y-90'); return [t.line.color, t.line.dash]; })()")
    check('a line chosen before the chart was up is drawn so', line, ['rgb(148,103,189)', 'dot'])

    # The initial amount.
    await p.press_circle('Sr-90', 'right')
    await p.need('!NODE_MENU.hidden', 'the menu')
    await p.press('[data-node-action=inventory-set]')
    await p.need('icDialog.open', 'the dialog')
    check('the initial amount: the becquerels selected, to be typed over', await p.js('[document.activeElement.id, icBqInput.value, icBqInput.selectionStart, icBqInput.selectionEnd]'), ['ic-bq', '1', 0, 1])
    await p.type('5')
    got = await p.js('[icBqInput.value, Number(icMolInput.value), Number(icGramInput.value)]')
    mol = 5 / SR * YEAR / AVOGADRO
    check('  the moles and grams follow', [got[0], abs(got[1] / mol - 1) < 1e-12, abs(got[2] / mol / MASS['Sr-90'] - 1) < 1e-12], ['5', True, True])
    await p.key('Enter')
    check('  Enter takes it', [await p.settle('icDialog.open', False), await p.ev("CY.getElementById('Sr-90').data('IC')")], [False, 5])
    await p.press_circle('Sr-90', 'right')
    await p.press('[data-node-action=inventory-set]')
    await p.need('icDialog.open', 'the dialog')
    await p.type('6.2.1')
    await p.key('Enter')
    check('  what is no number keeps the dialog open, marked', await p.js("[icDialog.open, icBqInput.getAttribute('aria-invalid'), icBqInput.value, CY.getElementById('Sr-90').data('IC')]"), [True, 'true', '6.2.1', 5])
    await p.key('Escape')
    await p.settle('icDialog.open', False)
    check('  Escape leaves the amount', await p.ev("CY.getElementById('Sr-90').data('IC')"), 5)

    # The chart's switches, kept for the next visit.
    check('the switches as they begin', await p.js("['chartLogX', 'chartLogY', 'chartTotal'].map((id) => document.getElementById(id).getAttribute('aria-pressed'))"), ['true', 'false', 'false'])
    await p.press('#chartTotal')
    total = await p.settle("CHARTDIALOG[0].data.map((t) => t.name)", ['Sr-90', 'Y-90', 'Total'])
    sums = await p.ev("(() => { const [a, b, t] = CHARTDIALOG[0].data.map((d) => d.y); return Math.max(...t.map((v, i) => Math.abs(v / (a[i] + b[i]) - 1))) < 1e-12; })()")
    check('Sum: a line for all together', [total, sums], [['Sr-90', 'Y-90', 'Total'], True])
    # Zoomed in by the mouse.
    span = "(() => { const r = CHARTDIALOG[0]._fullLayout.xaxis.range; return [r[0], r[1]]; })()"
    whole, box = await p.js(span), await p.js(PLOT)
    await p.drag(box[0] + box[2] * 0.3, box[1] + box[3] * 0.5, box[0] + box[2] * 0.7, box[1] + box[3] * 0.5 + 3)
    near = await p.settle(span, lambda v: v[1] - v[0] < 0.5 * (whole[1] - whole[0]))
    await p.press('#chartTotal')
    await p.settle('CHARTDIALOG[0].data.length', 2)
    check('zoomed in on by the mouse, the chart stays so with a line fewer, and no time is held', [abs((near[1] - near[0]) / (whole[1] - whole[0]) - 0.4) < 0.02, await p.js(span) == near, await p.ev('shownTime')], [True, True, 0])
    await p.press('#chartTotal')
    await p.settle('CHARTDIALOG[0].data.length', 3)
    await p.fill('#timeinput', '1e4')
    await p.key('Tab')
    wide = await p.settle(span, lambda v: abs(v[1] - whole[1] - 1) < 1e-9)
    check('  and shows the whole of another time horizon', [round(a - b, 9) for a, b in zip(wide, whole)], [1, 1])
    await p.press('#chartLogY')
    axis = await p.settle("[CHARTDIALOG[0]._fullLayout.yaxis.type, Math.round(CHARTDIALOG[0]._fullLayout.yaxis.range[1] - CHARTDIALOG[0]._fullLayout.yaxis.range[0])]", lambda v: v[0] == 'log')
    check('Log quantity: by powers of ten', [axis[0], axis[1] <= 13], ['log', True])
    await p.press('#chartLogX')
    await p.settle('CHARTDIALOG[0]._fullLayout.xaxis.type', 'linear')
    await p.go('#Sr-90')
    check('all three kept for the next visit', await p.js("['chartLogX', 'chartLogY', 'chartTotal'].map((id) => document.getElementById(id).getAttribute('aria-pressed'))"), ['false', 'true', 'true'])
    await p.press('#chartToggle')
    await p.press('#chartFill')
    await p.need('!!chartRun', 'the chart')
    check('  and drawn so', await p.js("[CHARTDIALOG[0]._fullLayout.xaxis.type, CHARTDIALOG[0]._fullLayout.yaxis.type, CHARTDIALOG[0].data.length]"), ['linear', 'log', 3])
    ticks = await p.js("[...CHARTDIALOG[0].querySelectorAll('.ytick text, .xtick text')].map((t) => t.textContent)")
    check('  the numbers on the axes are plain or powers of ten: no M, G or B', [len(ticks) > 5, [t for t in ticks if re.search(r'[A-Za-zµ]', t)]], [True, []])

    # The unit of the external radiotoxicity: an activity times (Sv/s)/(Bq/m³).
    option = await p.ev("document.querySelector('#chartunit [value=DCC_ext]').textContent")
    check('the external radiotoxicity is in Sv·m³/s', [option, await p.ev('QUANTITY_UNITS.DCC_ext')], ['External radiotoxicity (Sv·m³/s)', 'Sv·m³/s'])

    # A circle lit goes out when the pointer leaves the graph from it.
    x, y = await p.circle('Y-90')
    lit = "Number(CY.getElementById('Y-90').style('background-opacity'))"
    await p.move(x, y)
    check('the circle under the pointer is lit', await p.settle(lit, 0.2), 0.2)
    bar = await p.place('#dbSelect')
    await p.move(*bar)
    check('  and put out when the pointer goes straight to something else', await p.settle(lit, 1), 1)
    await p.move(x, y)
    check('  and lit again when it comes back', await p.settle(lit, 0.2), 0.2)

    # The help and the (i).
    ids = await p.js("[[...document.querySelectorAll('.help-contents a')].map((a) => a.getAttribute('href').slice(1)), [...HELP.querySelectorAll('h3[id^=help-]')].map((h) => h.id).filter((id) => id !== 'help-dialog-title')]")
    check('the help\'s contents are its sections, in order', ids[0], ids[1])
    await p.press('#myBtn')
    await p.need('HELP.open', 'the help')
    await p.press('.help-contents a[href="#help-method"]')
    top = "(() => { const h = document.getElementById('help-method').getBoundingClientRect(), c = HELP.querySelector('.modal-content').getBoundingClientRect(); return h.top >= c.top - 1 && h.top <= c.top + 40; })()"
    check('  a line of them goes to its section, and leaves the address alone', [await p.settle(top, True), await p.ev('location.hash')], [True, '#Sr-90'])
    await p.key('Escape')
    await p.settle('HELP.open', False)
    # From an (i): the help opens at the section, and is still there when the browser has shown what has the keyboard.
    await p.ev("KvotInfo.open('set:chain'); 1")
    await p.need("!!document.querySelector('.info-panel .info-panel-more')", 'the (i)\'s line to the help')
    await p.still()
    await p.press('.info-panel .info-panel-more')
    await p.need('HELP.open', 'the help')
    await p.frames(4)
    await p.ev('new Promise((r) => setTimeout(r, 200))')
    check('an (i)\'s line to the help opens it at its section, and the keyboard is there', [await p.ev(top.replace('help-method', 'help-settings')), await p.active()], [True, 'help-settings'])
    await p.key('Escape')
    await p.settle('HELP.open', False)
    audit = await p.js('KvotInfo.audit()')
    check('every (i) has a topic, and every topic a section of the help', [audit['noTopic'], audit['brokenMore'], audit['inSummary'], audit['slots'], audit['buttons']], [[], [], [], 5, 5])
    # Nothing that is put away is on show for want of a rule of its own.
    shown = "[...document.querySelectorAll('[hidden]')].filter((e) => getComputedStyle(e).display !== 'none').map((e) => e.id || e.className)"
    check('what is hidden is not on show', await p.js(shown), [])

    # The texts of the page with everything up, of its two dialogs and of the help.
    await p.go('#U-238;start=U-238:1;until=1e6y;at=2e5')
    await p.press('#chartTabTable')
    await p.need("DBS.ready && !!document.querySelector('#dbSelect option[value^=\\'n:\\']')", 'the releases at NNDC')
    for theme in ('light', 'dark'):
        await p.ev("showCard('Po-210'); findInList('Po-210'); 1")
        await p.need("document.querySelector('#tree .jstree-search')", 'the row found')
        await p.still()
        texts = {'page': await p.js(TEXTS)}
        await p.press_circle('Po-210', 'right')
        await p.press('[data-node-action=inventory-set]')
        await p.need('icDialog.open', 'the dialog')
        await p.type('12')
        texts['amount'] = await p.js(TEXTS)
        await p.key('Escape')
        await p.settle('icDialog.open', False)
        await p.choose('#dbSelect', await p.ev("'n:' + DBS.archive.releases.find((r) => r.missing).id"))   # one with a warning
        await p.need("document.querySelector('#dbGet[open] .db-get-warn')", 'where to get a release')
        texts['release'] = await p.js(TEXTS)
        await p.key('Escape')
        await p.settle("document.getElementById('dbGet').open", False)
        await p.press('#myBtn')
        await p.need('HELP.open', 'the help')
        texts['help'] = await p.js(TEXTS)
        await p.key('Escape')
        await p.settle('HELP.open', False)
        check(f'every text can be read, {theme}', {k: v['faint'] for k, v in texts.items()}, {k: [] for k in texts})
        check('  and is in the page\'s own typeface', [{k: v['face'] for k, v in texts.items()}, texts['page']['read'] > 60, min(v['read'] for v in texts.values()) > 5], [{k: [] for k in texts}, True, True])
        await p.press('footer .theme-toggle')
        await p.need(f"(document.documentElement.dataset.theme === 'dark') === {'true' if theme == 'light' else 'false'}", 'the other theme')
    await p.end()


PARTS = {'search': search, 'typing': typing, 'card': card, 'keys': keys, 'time': time_, 'table': table, 'address': address, 'sources': sources, 'save': save, 'phone': phone, 'small': small}


async def main(names):
    version = json.load(urllib.request.urlopen(f'http://127.0.0.1:{CDP}/json/version', timeout=20))
    async with websockets.connect(version['webSocketDebuggerUrl'], max_size=300 * 1024 * 1024, ping_interval=None) as ws:
        browser = Browser(ws)
        for name in names:
            print(f'\n{name}')
            page = Page(browser)
            try:
                await PARTS[name](page)
            except Exception as error:
                # A part that cannot go on is a check that failed, and says where.
                where = [f.lineno for f in traceback.extract_tb(error.__traceback__) if f.filename == __file__ and f.name in (PARTS[name].__name__, 'give')]
                check(f'{name} went to its end: {error} (line {where[-1] if where else "?"}; errors {page.errors[:3]})', False)
                try:
                    await page.close()
                except Exception:
                    pass
        browser.task.cancel()


if __name__ == '__main__':
    asked = sys.argv[1:] or list(PARTS)
    unknown = [a for a in asked if a not in PARTS]
    if unknown:
        sys.exit(f'no such part: {", ".join(unknown)}; the parts are {", ".join(PARTS)}')
    asyncio.run(main(asked))
    print(f'\n{checks} checks, {len(failures)} failed' + (':\n  ' + '\n  '.join(failures) if failures else ''))
    sys.exit(1 if failures else 0)
