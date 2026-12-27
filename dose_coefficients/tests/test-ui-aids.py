#!/usr/bin/env python3
"""dose_coefficients.html's aids in a real browser: the Help's contents and
search, the row of tabs, the keys, what e is made of, the dose of an intake
or a stay, saving and copying, the Retention tab's numbers, the chain and the
drawing, Compare, the batch's table, links, a tab on paper and a phone.

test-help-find.mjs, test-numbers.mjs, test-link.mjs, test-forms.mjs and
test-retention.mjs prove the rules, which have no page in them. This proves
the wiring, with real keys, a real mouse and a finger's touches: that what is
pressed, tapped or typed reaches the rule, also where the page draws it anew
meanwhile, and that what the page then shows, saves and copies is what the
calculation gave. The numbers are worked out again here from the tables the
page saves, which have six figures.

Eighteen parts, each in a browser context of its own, which has its own
storage: help, narrow, tabs, keys, redrawn, heard, coef, external, retention,
chain, compare, batch, radon, links, print, phone, touch, tablet. All of them,
or those named:

    python3 dose_coefficients/tests/test-ui-aids.py
    python3 dose_coefficients/tests/test-ui-aids.py compare batch

Start a server and a browser as test-ui.py says (DC_HTTP_PORT, DC_CDP_PORT).
DC_AT_ONCE parts run at the same time (3). Nothing of the test's reaches the
real clipboard or a real file: the page is given stand-ins for both, and what
it hands them is what is read. The Excel workbooks need the network once, for
JSZip.

Exit status is 0 when every check passes.
"""
import asyncio
import base64
import calendar
import csv
import io
import json
import math
import os
import re
import sys
import time
import urllib.request
import xml.etree.ElementTree as ET
import zipfile

import websockets

HTTP = int(os.environ.get('DC_HTTP_PORT', '8765'))
CDP = int(os.environ.get('DC_CDP_PORT', '9222'))
AT_ONCE = int(os.environ.get('DC_AT_ONCE', '3'))
URL = os.environ.get('DC_URL', f'http://127.0.0.1:{HTTP}/dose_coefficients.html')
# Nothing is given a length of time to happen in: the page is asked until the thing is so, at once where it is and
# for LIMIT seconds at the most, ASK seconds between two askings. DC_SLOW slows the page's own thread so many times,
# to try the waits.
LIMIT = float(os.environ.get('DC_WAIT', '60'))
ASK = 0.05
SLOW = float(os.environ.get('DC_SLOW', '0'))

# What every document of the test starts with. The clipboard and the saving of files are stand-ins that keep what they
# are handed; every calculation that ends well is counted, by the line that says so.
STANDINS = r"""
(() => {
  window.__clip = { text: null, html: null, refuse: false };
  window.__saved = [];
  window.__done = 0;
  const no = () => Promise.reject(new DOMException('Write permission denied.', 'NotAllowedError'));
  const C = navigator.clipboard && Object.getPrototypeOf(navigator.clipboard);
  if (C) {
    C.write = async function (items) {
      if (window.__clip.refuse) return no();
      const get = async (t) => (items[0].types.includes(t) ? (await items[0].getType(t)).text() : null);
      window.__clip.text = await get('text/plain');
      window.__clip.html = await get('text/html');
      return undefined;
    };
    C.writeText = async function (t) { if (window.__clip.refuse) return no(); window.__clip.text = String(t); window.__clip.html = null; return undefined; };
  }
  const blobs = new Map(), make = URL.createObjectURL.bind(URL), press = HTMLAnchorElement.prototype.click;
  URL.createObjectURL = (b) => { const u = make(b); if (b instanceof Blob) blobs.set(u, b); return u; };
  HTMLAnchorElement.prototype.click = function () {
    if (this.download && blobs.has(this.href)) window.__saved.push({ name: this.download, blob: blobs.get(this.href) }); else press.call(this);
  };
  window.__bytes = async (i) => {
    const a = new Uint8Array(await window.__saved[i].blob.arrayBuffer());
    let s = '';
    for (let k = 0; k < a.length; k += 8192) s += String.fromCharCode(...a.subarray(k, k + 8192));
    return [window.__saved[i].name, btoa(s)];
  };
  document.addEventListener('DOMContentLoaded', () => {
    const line = document.getElementById('dcStatus');
    if (line) new MutationObserver(() => { if (line.classList.contains('ok') && /: done in/.test(line.textContent) && line.textContent !== window.__line) { window.__done += 1; } window.__line = line.classList.contains('ok') ? line.textContent : null; })
      .observe(line, { childList: true, characterData: true, subtree: true, attributes: true });
  });
  // A press of the test's that the page has moved away from under when it comes (a line of the settings grown, a font arrived) is not made, and the test presses again.
  window.__aim = null;
  window.__missed = false;
  window.__on = (el, at) => !!el && !!at && (el.contains(at) || !!at.closest?.('label, button, a, summary')?.contains(el));
  for (const type of ['pointerdown', 'mousedown', 'pointerup', 'mouseup', 'click']) addEventListener(type, (e) => {
    if (type === 'pointerdown' && window.__aim) { window.__missed = !window.__on(document.querySelector(window.__aim), e.target); window.__aim = null; }
    if (window.__missed) { e.stopImmediatePropagation(); e.preventDefault(); }
  }, true);
  // How many calculations have been asked of the page's workers, and how many more they are given (__hold; the inhalations of Radon at home too): those after them wait, until so many more of them are let go (__go).
  window.__asked = 0;
  let given = Infinity;
  const held = [], post = Worker.prototype.postMessage;
  window.__hold = (n) => { held.length = 0; given = n; };
  window.__go = (n = Infinity) => { given = n; while (given > 0 && held.length) { given -= 1; held.shift()(); } };
  Worker.prototype.postMessage = function (m, ...rest) {
    const go = () => post.call(this, m, ...rest);
    if (m?.type === 'run') window.__asked += 1;
    if (['run', 'radon-job'].includes(m?.type) && --given < 0) { held.push(go); return; }
    go();
  };
  // What a pen tells the page, or a finger where the browser has none: down at a place, and lifted there, or so far beside it, or, where the page is moved with it, let go of.
  window.__stroke = async (x, y, { type = 'touch', hold = 0, moves = 0, slides = 0 } = {}) => {
    const on = document.elementFromPoint(x, y), at = { bubbles: true, cancelable: true, composed: true, clientX: x, clientY: y, view: window };
    const point = (kind, target = on, bubbles = true) => target.dispatchEvent(new PointerEvent(kind, { ...at, bubbles, pointerType: type, isPrimary: true, pointerId: 7 }));
    const touch = (kind) => { const e = new Event(kind, at); e.touches = e.targetTouches = kind === 'touchend' ? [] : [at]; e.changedTouches = [at]; on.dispatchEvent(e); };
    point('pointerover'); point('pointerdown'); touch('touchstart');
    await new Promise((r) => setTimeout(r, hold));
    window.__during = document.querySelector('.dc-tip.on')?.textContent ?? null;
    if (moves) scrollBy({ top: moves, behavior: 'instant' });
    for (let k = 1; slides && k <= 4; k += 1) { at.clientX = x + slides * k / 4; point('pointermove'); }
    point(moves ? 'pointercancel' : 'pointerup'); point('pointerout');
    for (let e = on; e; e = e.parentElement) point('pointerleave', e, false);
    touch('touchend');
    if (moves || slides) return;
    if (!on.closest('a, button, input, select, textarea')) document.activeElement?.blur();
    on.dispatchEvent(new MouseEvent('click', at));
  };
  // (a pointer that is made up cannot be held to a thing: it is given to it all the same)
  const hold = Element.prototype.setPointerCapture;
  Element.prototype.setPointerCapture = function (id) { if (id !== 7) hold.call(this, id); };
  // The texts a highlight of the page's marks, in the order of the page.
  window.__marks = (name) => { const m = CSS.highlights?.get(name); return m ? [...m].map((r) => r.toString()) : []; };
})();
"""

KEYS = {
    'Enter': (13, 'Enter', '\r'), 'Escape': (27, 'Escape', None), 'Tab': (9, 'Tab', None), 'Home': (36, 'Home', None), 'End': (35, 'End', None),
    'ArrowLeft': (37, 'ArrowLeft', None), 'ArrowUp': (38, 'ArrowUp', None), 'ArrowRight': (39, 'ArrowRight', None), 'ArrowDown': (40, 'ArrowDown', None),
    '/': (191, 'Slash', '/'), 'Delete': (46, 'Delete', None), 'Space': (32, 'Space', ' '),
}
ALT, CTRL, META, SHIFT = 1, 2, 4, 8


def same(a, b):
    """Whether two values are the same, a 1 not taken for true."""
    if isinstance(a, bool) or isinstance(b, bool):
        return a is b
    if type(a) is type(b) and isinstance(a, (list, tuple)):
        return len(a) == len(b) and all(same(x, y) for x, y in zip(a, b))
    if isinstance(a, dict) and isinstance(b, dict):
        return a.keys() == b.keys() and all(same(v, b[k]) for k, v in a.items())
    return a == b


class Browser:
    """The browser's own connection; every tab of the test is a session on it."""

    def __init__(self):
        self.n = 0
        self.pending = {}
        self.pages = {}

    async def start(self):
        info = json.loads(urllib.request.urlopen(f'http://127.0.0.1:{CDP}/json/version', timeout=20).read())
        self.ws = await websockets.connect(info['webSocketDebuggerUrl'], max_size=400_000_000)
        self.task = asyncio.create_task(self.pump())

    async def call(self, method, params=None, session=None):
        self.n += 1
        msg = {'id': self.n, 'method': method, 'params': params or {}}
        if session:
            msg['sessionId'] = session
        fut = asyncio.get_running_loop().create_future()
        self.pending[self.n] = fut
        await self.ws.send(json.dumps(msg))
        r = await asyncio.wait_for(fut, 300)
        if 'error' in r:
            raise RuntimeError(f'{method}: {r["error"]}')
        return r['result']

    async def pump(self):
        async for raw in self.ws:
            r = json.loads(raw)
            if 'id' in r:
                fut = self.pending.pop(r['id'], None)
                if fut and not fut.done():
                    fut.set_result(r)
                continue
            page = self.pages.get(r.get('sessionId'))
            if page:
                page.told(r['method'], r['params'])


class Page:
    """A part of the test: its tab, its checks and what went wrong in its page."""

    TURNS = True   # it prints on the paper's long side where a page asks for it

    def __init__(self, browser, part):
        self.b, self.part = browser, part
        self.lines, self.failures, self.checks, self.errors, self.dialogs = [], [], 0, [], 0
        self.sid = self.tid = self.ctx = None

    def check(self, label, got, want=True):
        self.checks += 1
        ok = same(got, want)
        self.lines.append(f'{"ok  " if ok else "FAIL"}  {self.part}: {label}' + ('' if ok else f': {got!r}' + ('' if want is True else f' (expected {want!r})')))
        if not ok:
            self.failures.append(f'{self.part}: {label}')

    def told(self, method, params):
        if method == 'Runtime.exceptionThrown':
            d = params['exceptionDetails']
            self.errors.append(str(d.get('exception', {}).get('description') or d.get('text', ''))[:300])
        elif method == 'Runtime.consoleAPICalled' and params.get('type') in ('error', 'warning', 'assert'):
            self.errors.append(' '.join(str(a.get('value', a.get('description', ''))) for a in params.get('args', []))[:300])
        elif method == 'Page.javascriptDialogOpening':
            self.dialogs += 1
            asyncio.create_task(self.call('Page.handleJavaScriptDialog', {'accept': False}))

    def call(self, method, params=None):
        return self.b.call(method, params, self.sid)

    async def open(self, width=1280, height=900, mobile=False):
        self.ctx = (await self.b.call('Target.createBrowserContext', {'disposeOnDetach': True}))['browserContextId']
        self.tid = (await self.b.call('Target.createTarget', {'url': 'about:blank', 'browserContextId': self.ctx}))['targetId']
        self.sid = (await self.b.call('Target.attachToTarget', {'targetId': self.tid, 'flatten': True}))['sessionId']
        self.b.pages[self.sid] = self
        for m in ('Runtime.enable', 'Page.enable', 'Network.enable'):
            await self.call(m)
        await self.call('Network.setCacheDisabled', {'cacheDisabled': True})
        await self.call('Page.addScriptToEvaluateOnNewDocument', {'source': STANDINS})
        await self.call('Emulation.setEmulatedMedia', {'features': [{'name': 'prefers-color-scheme', 'value': 'light'}, {'name': 'prefers-reduced-motion', 'value': 'reduce'}]})
        await self.call('Emulation.setFocusEmulationEnabled', {'enabled': True})
        if SLOW:
            await self.call('Emulation.setCPUThrottlingRate', {'rate': SLOW})
        await self.size(width, height, mobile)

    async def size(self, width, height, mobile=False):
        await self.call('Emulation.setDeviceMetricsOverride', {'width': width, 'height': height, 'deviceScaleFactor': 1, 'mobile': mobile})
        await self.call('Emulation.setTouchEmulationEnabled', {'enabled': mobile})
        await self.until(f'innerWidth === {width}', 10)
        await self.frames()

    async def close(self):
        try:
            await self.b.call('Target.closeTarget', {'targetId': self.tid})
            await self.b.call('Target.disposeBrowserContext', {'browserContextId': self.ctx})
        except Exception:
            pass

    async def ev(self, expr):
        r = await self.call('Runtime.evaluate', {'expression': expr, 'returnByValue': True, 'awaitPromise': True})
        if 'exceptionDetails' in r:
            return 'EXCEPTION: ' + str(r['exceptionDetails'].get('exception', {}).get('description', ''))[:300]
        return r.get('result', {}).get('value')

    async def until(self, expr, limit=None):
        """Asked until the expression is true: True, or what it gave last."""
        end = time.monotonic() + (LIMIT if limit is None else limit)
        while True:
            got = await self.ev(expr)
            if got is True or time.monotonic() >= end:
                return got
            await asyncio.sleep(ASK)

    async def settle(self, expr, want, limit=None):
        """Asked until the expression gives what is wanted; what it gave last, for a check to judge."""
        end = time.monotonic() + (LIMIT if limit is None else limit)
        while True:
            got = await self.ev(expr)
            if same(got, want) or time.monotonic() >= end:
                return got
            await asyncio.sleep(ASK)

    async def need(self, expr, what, limit=None):
        """What the part cannot go on without."""
        got = await self.until(expr, limit)
        if got is not True:
            raise RuntimeError(f'{what} never came ({got!r}); the status line says {await self.ev("document.getElementById(`dcStatus`)?.textContent")!r}')

    async def frames(self, n=2):
        await self.ev('new Promise((r) => { let n = %d; const f = () => (n-- > 0 ? requestAnimationFrame(f) : r(true)); f(); })' % n)

    async def goto(self, frag=''):
        """The page loaded afresh at an address, its catalogue there and its (i) made."""
        await self.call('Page.navigate', {'url': 'about:blank'})
        await self.settle('location.href', 'about:blank')
        await self.call('Page.navigate', {'url': URL + frag})
        await self.need("document.readyState === 'complete' && /nuclides/.test(document.getElementById('dcNuclideCount')?.textContent || '')"
                        " && [...document.querySelectorAll('.kvot-info-slot')].every((s) => s.querySelector('button'))", 'the page')

    async def result(self, frag):
        """The page loaded at a result's address, and the result there."""
        await self.goto(frag)
        await self.need('window.__done >= 1', 'the result')

    async def press(self, sel, mods=0):
        """A real press: on what a selector finds, once it stands still in sight and is what the point is on; again where the page moved it away meanwhile."""
        name = json.dumps(sel)
        at = """(() => { const e = document.querySelector(%s); if (!e) return null; const b = [...e.getClientRects()].find((r) => r.width && r.height); if (!b) return null;
          const x = b.left + b.width / 2, y = b.top + b.height / 2; return { x, y, on: window.__on(e, document.elementFromPoint(x, y)) }; })()""" % name
        await self.need(f'!!document.querySelector({name})?.getClientRects().length', f'something to press at {sel}')
        end = time.monotonic() + LIMIT
        while True:
            await self.ev(f"document.querySelector({name})?.scrollIntoView({{ block: 'center', inline: 'center', behavior: 'instant' }})")
            now, last = None, False
            while not (now and now['on'] and now == last):
                if time.monotonic() >= end:
                    raise RuntimeError(f'{sel} never came to be pressed: {now!r}')
                last = now
                await self.frames(1)
                now = await self.ev(at)
            await self.ev(f'window.__aim = {name}')
            for kind in ('mouseMoved', 'mousePressed', 'mouseReleased'):
                await self.call('Input.dispatchMouseEvent', {'type': kind, 'x': now['x'], 'y': now['y'], 'button': 'none' if kind == 'mouseMoved' else 'left', 'clickCount': 0 if kind == 'mouseMoved' else 1, 'modifiers': mods})
            if not await self.ev('(() => { const m = window.__missed; window.__missed = false; window.__aim = null; return m; })()'):
                return

    async def place(self, expr):
        """Where something is in the window ([x, y], as an expression gives it), once it stands still."""
        end, last = time.monotonic() + LIMIT, None
        while True:
            now = await self.ev(expr)
            if now == last and isinstance(now, list):
                return now
            if time.monotonic() >= end:
                raise RuntimeError(f'no place to tap: {now!r} from {expr[:120]}')
            last = now
            await self.frames()

    async def seen(self, what, fx=0.5, fy=0.5):
        """A place on a thing, brought to the middle of the window: where to tap it."""
        await self.ev(f"({what}).scrollIntoView({{ block: 'center', inline: 'center', behavior: 'instant' }})")
        return await self.place(f"(() => {{ const r = ({what}).getBoundingClientRect(); return r.width && r.height ? [r.left + {fx} * r.width, r.top + {fy} * r.height] : null; }})()")

    async def tap(self, x, y, hold=0.03, moves=0, across=0):
        """A finger put down on the window and lifted, or drawn so many pixels up first (it moves the page) or to the right; what the page said while it was down is in __during."""
        touch = lambda kind, k=0: self.call('Input.dispatchTouchEvent', {'type': kind, 'touchPoints': [] if kind == 'touchEnd' else [{'x': x + k * across / 10, 'y': y - k * moves / 10}]})
        await touch('touchStart')
        await asyncio.sleep(hold)
        await self.ev("window.__during = document.querySelector('.dc-tip.on')?.textContent ?? null")
        for k in range(1, 11 if moves or across else 1):
            await touch('touchMove', k)
            await self.frames(1)
        await touch('touchEnd')
        await self.place('[scrollX, scrollY]')
        await self.frames(4)

    async def strike(self, *moves):
        """The mouse's events, each right after the one before, nothing waited for between them."""
        await asyncio.gather(*(self.call('Input.dispatchMouseEvent', m) for m in moves))

    async def wheel(self, sel, by):
        """The mouse's wheel turned over what a selector finds, in the middle of what is in the window of it."""
        b = await self.ev(f"(() => {{ const r = document.querySelector({json.dumps(sel)}).getBoundingClientRect(); return [r.left + r.width / 2, (Math.max(r.top, 0) + Math.min(r.bottom, innerHeight)) / 2]; }})()")
        await self.call('Input.dispatchMouseEvent', {'type': 'mouseWheel', 'x': b[0], 'y': b[1], 'deltaX': 0, 'deltaY': by})

    async def key(self, name, mods=0):
        code, id_, text = KEYS[name]
        name = ' ' if name == 'Space' else name
        down = {'type': 'keyDown' if text and not mods & (CTRL | META | ALT) else 'rawKeyDown', 'key': name, 'code': id_, 'windowsVirtualKeyCode': code, 'modifiers': mods}
        if text and not mods & (CTRL | META | ALT):
            down['text'] = text
        await self.call('Input.dispatchKeyEvent', down)
        await self.call('Input.dispatchKeyEvent', {'type': 'keyUp', 'key': name, 'code': id_, 'windowsVirtualKeyCode': code, 'modifiers': mods})

    async def type(self, sel, text, leave=False):
        """A field pressed, what it has selected, and a text typed in its place; left by the Tab key where that is asked."""
        await self.press(sel)
        await self.ev(f'document.querySelector({json.dumps(sel)}).select()')
        if text:
            await self.call('Input.insertText', {'text': text})
        else:
            await self.key('Delete')
        if leave:
            await self.key('Tab')

    async def choose(self, sel, value):
        """A list's value chosen, as a choice in it tells the page."""
        await self.ev(f"(() => {{ const e = document.querySelector({json.dumps(sel)}); e.value = {json.dumps(value)}; e.dispatchEvent(new Event('input', {{ bubbles: true }})); e.dispatchEvent(new Event('change', {{ bubbles: true }})); }})()")

    async def tab(self, name):
        await self.press(f'.dc-tabs button[data-tab="{name}"]')
        await self.need(f"!document.getElementById('pane-{name}').hidden", f'the {name} tab')

    async def save(self, tab, kind):
        """A tab's menu opened and its file asked for: (name, bytes)."""
        n = await self.ev('window.__saved.length')
        await self.press(f'#pane-{tab} [aria-controls="{MENU[tab]}"]')
        await self.press(f'#{MENU[tab]} [data-as="{kind}"]')
        await self.need(f'window.__saved.length > {n}', f'the {kind} file of {tab}')
        name, data = await self.ev(f'window.__bytes({n})')
        return name, base64.b64decode(data)

    async def tables(self, tab):
        """A tab's tables as its CSV file has them: {name: (head, rows)}, and what they are of."""
        _, data = await self.save(tab, 'csv')
        return tables_of(data.decode('utf-8-sig'))


MENU = {'coef': 'dcCoefMenu', 'retention': 'dcRetMenu', 'model': 'dcModelMenu', 'chain': 'dcChainMenu', 'compare': 'dcCompareMenu', 'batch': 'dcBatchMenu', 'radon': 'dcRadonMenu'}


def num(text):
    """A cell's number, or its text."""
    try:
        return float(text)
    except ValueError:
        return text


def tables_of(text):
    """The tables of a CSV file of the page's: below what they are of, a blank line, each under its name where there are several."""
    rows = list(csv.reader(io.StringIO(text)))
    blank = next(i for i, r in enumerate(rows) if not any(r))
    about = {r[0]: r[1] for r in rows[:blank]}
    blocks, cur = [], []
    for r in rows[blank + 1:] + [[]]:
        if any(r):
            cur.append(r)
        elif cur:
            blocks.append(cur)
            cur = []
    out = {}
    for b in blocks:
        named = len(blocks) > 1
        out[b[0][0] if named else ''] = (b[1 if named else 0], [[num(c) for c in r] for r in b[2 if named else 1:]])
    return out, about


def workbook(data):
    """The sheets of an .xlsx, {name: rows}."""
    ns = {'m': 'http://schemas.openxmlformats.org/spreadsheetml/2006/main'}
    rel = '{http://schemas.openxmlformats.org/officeDocument/2006/relationships}id'
    z = zipfile.ZipFile(io.BytesIO(data))
    shared = [''.join(t.text or '' for t in si.iter('{%s}t' % ns['m'])) for si in ET.fromstring(z.read('xl/sharedStrings.xml'))] if 'xl/sharedStrings.xml' in z.namelist() else []
    where = {r.get('Id'): r.get('Target') for r in ET.fromstring(z.read('xl/_rels/workbook.xml.rels'))}
    out = {}
    for s in ET.fromstring(z.read('xl/workbook.xml')).find('m:sheets', ns):
        rows = []
        for r in ET.fromstring(z.read('xl/' + where[s.get(rel)].lstrip('/').removeprefix('xl/'))).iter('{%s}row' % ns['m']):
            row = {}
            for c in r:
                v = c.find('m:v', ns)
                col = 0
                for ch in re.match(r'[A-Z]+', c.get('r')).group():
                    col = col * 26 + ord(ch) - 64
                row[col] = (shared[int(v.text)] if c.get('t') == 's' else ''.join(t.text or '' for t in c.iter('{%s}t' % ns['m'])) if c.get('t') == 'inlineStr' else float(v.text)) if v is not None or c.get('t') == 'inlineStr' else None
            rows.append([row.get(k) for k in range(1, max(row, default=0) + 1)])
        out[s.get('name')] = rows
    return out


def looks(data):
    """How the sheets of an .xlsx are shown, {name: (each cell's number format, columns and rows that stay, widths)}."""
    ns = '{http://schemas.openxmlformats.org/spreadsheetml/2006/main}'
    z = zipfile.ZipFile(io.BytesIO(data))
    styles = ET.fromstring(z.read('xl/styles.xml'))
    codes = {'0': 'General', '1': '0', '2': '0.00', '11': '0.00E+00', **{f.get('numFmtId'): f.get('formatCode') for f in styles.iter(f'{ns}numFmt')}}
    kinds = [codes[x.get('numFmtId', '0')] for x in styles.find(f'{ns}cellXfs')]
    where = {r.get('Id'): r.get('Target') for r in ET.fromstring(z.read('xl/_rels/workbook.xml.rels'))}
    out = {}
    for s in ET.fromstring(z.read('xl/workbook.xml')).find(f'{ns}sheets'):
        x = ET.fromstring(z.read('xl/' + where[s.get('{http://schemas.openxmlformats.org/officeDocument/2006/relationships}id')].lstrip('/').removeprefix('xl/')))
        pane = next(x.iter(f'{ns}pane'), None)
        widths = {k: float(c.get('width')) for c in x.iter(f'{ns}col') for k in range(int(c.get('min')), min(int(c.get('max')), 200) + 1)}
        out[s.get('name')] = ({c.get('r'): kinds[int(c.get('s', '0'))] for c in x.iter(f'{ns}c')}, (int(pane.get('xSplit', 0)), int(pane.get('ySplit', 0))) if pane is not None else None, [widths.get(k) for k in range(1, max(widths, default=0) + 1)])
    return out


def shown_as(v, digits=2):
    """The number format a number is given: a whole one as it is, others to three figures, very small and very large ones with a power of ten."""
    a = abs(v)
    if v == int(v) and a < 1e9:
        return 'General'
    if a < 1e-2 or a >= 1e5:
        return f"0.{'0' * (digits - 1)}E+00"
    return '0' if a >= 100 else '0.' + '0' * (2 - math.floor(math.log10(a)))


def percent(v):
    """A percentage as the page writes it."""
    return '100 %' if v >= 99.95 else f'{v:.1f} %' if v > 99 or 1 <= v < 10 else f'{v:.0f} %' if v >= 10 else f'{v:.2f} %' if v >= 0.01 else '< 0.01 %'


# What is drawn of a drawing, in its order: each element that shows, with the colours, lines and letters it has.
DRAWN = r"""((svg) => { const rgb = (v) => v.replace(/color\(srgb ([\d.e-]+) ([\d.e-]+) ([\d.e-]+)\)/g, (_, ...c) => `rgb(${c.slice(0, 3).map((x) => Math.round(255 * Math.min(1, Math.max(0, Number(x))))).join(', ')})`);
  const view = svg.ownerDocument.defaultView, out = [], own = ['fill', 'stroke', 'stroke-width', 'stroke-dasharray', 'opacity', 'fill-opacity', 'stroke-opacity', 'font-size', 'font-weight', 'text-anchor', 'marker-end'];
  const walk = (e) => { const css = view.getComputedStyle(e); if (e.classList.contains('hit') || (css.display === 'none' && !e.closest('defs'))) return;
    const text = /^(text|tspan)$/.test(e.tagName) && !e.children.length ? (css.textTransform === 'uppercase' ? e.textContent.toUpperCase() : e.textContent) : '';
    if (!e.closest('defs')) out.push([e.tagName, ...own.map((k) => rgb(css.getPropertyValue(k)).replace(/url\("[^#]*#/, 'url("#')), text].join(' ')); for (const k of e.children) walk(k); };
  walk(svg); return out; })(%s)"""


def figures(x, d=3):
    """A number to d figures as the page writes it plainly."""
    if x == 0:
        return '0'
    m, e = f'{x:.{d - 1}e}'.split('e')
    if abs(x) >= 1e5 or abs(x) < 1e-3:
        return f'{m}E{int(e):+03d}'
    r = float(f'{m}e{e}')
    return f'{r:.{max(0, d - 1 - math.floor(math.log10(abs(r))))}f}'


def sci(x, d=2):
    m, e = f'{x:.{d - 1}e}'.split('e')
    return f'{m}E{int(e):+03d}'


UNITS = {'dose': [('pSv', 1e-12), ('nSv', 1e-9), ('µSv', 1e-6), ('mSv', 1e-3), ('Sv', 1)],
         'activity': [('mBq', 1e-3), ('Bq', 1), ('kBq', 1e3), ('MBq', 1e6), ('GBq', 1e9), ('TBq', 1e12)]}


def suited(kind, values):
    """The unit for a column: the one in which its largest value is between 1 and 1000."""
    top = max(values)
    return next((u for u in reversed(UNITS[kind]) if top >= u[1]), UNITS[kind][0])


def near(a, b, tol=1e-5):
    return abs(a - b) <= tol * abs(b)


TABS = ['coef', 'retention', 'model', 'chain', 'compare', 'batch', 'risk', 'radon', 'help']
CS = '#system=103&nuclide=Cs-137&route=ingestion&form=soluble'
FOCUS = 'document.activeElement?.id'
ROWS = "((sel) => [...document.querySelectorAll(sel)].map((r) => [...r.cells].map((c) => c.innerText.replace(/\\s+/g, ' ').trim())))"


# ---- the parts -------------------------------------------------------------------------------------------------------
async def part_help(p):
    # How far under the text's upper edge a heading lies: 8 where it is within a pixel of that, as Safari scrolls by whole ones
    top = "((y) => (Math.abs(y - 8) < 1 ? 8 : Math.round(y)))(document.getElementById('%s').getBoundingClientRect().top - document.getElementById('dcHelpText').getBoundingClientRect().top)"
    reading = "document.querySelector('#dcHelpToc a[aria-current]')?.textContent"
    await p.open()
    await p.goto('#help-keys')
    p.check('the address of a section opens the Help at it', [await p.ev("!document.getElementById('pane-help').hidden"), await p.settle(top % 'help-keys', 8)], [True, 8])
    p.check('and the list has that section marked as the one being read', await p.settle(reading, 'The keys'), 'The keys')
    p.check('the list has every section, each a link with its address', await p.ev("(() => { const a = [...document.querySelectorAll('.dc-toc-section')], h = [...document.querySelectorAll('#dcHelpText h3')];"
            " return a.length >= 20 && a.length === h.length && a.every((x, i) => x.getAttribute('href') === '#' + h[i].id && x.textContent === h[i].textContent.replace(/\\s+/g, ' ').trim()); })()"))
    await p.press('#dcHelpToc a[href="#help-radon"]')
    p.check('a section pressed in the list is gone to', [await p.settle(top % 'help-radon', 8), await p.settle(reading, 'Radon and thoron at home')], [8, 'Radon and thoron at home'])
    await p.press('#dcHelpToc a[href="#help-tabs"]')
    await p.press('#dcHelpText a[href="#help-retention"]')
    p.check('a link in the text goes to its section, and is in the address', [await p.settle(top % 'help-retention', 8), await p.ev('location.hash')], [8, '#help-retention'])
    await p.wheel('#dcHelpText', 2000)
    p.check('scrolled by hand, the text takes the mark in the list with it', await p.until("(() => { const t = document.getElementById('dcHelpText').getBoundingClientRect().top + 16, over = [...document.querySelectorAll('#dcHelpText h3')].filter((x) => x.getBoundingClientRect().top <= t), at = over[over.length - 1];"
            " const a = document.querySelector('#dcHelpToc a[aria-current]'), sections = [...document.querySelectorAll('.dc-toc-section')]; const s = a && (sections.includes(a) ? a : sections.filter((x) => x.compareDocumentPosition(a) & 4).pop()); return at.id !== 'help-retention' && s?.getAttribute('href') === '#' + at.id; })()"))
    await p.press('#dcHelpToc a[href="#help-retention"]')
    under = "[...document.querySelectorAll('#dcHelpToc .dc-toc-lead')].filter((a) => a.getClientRects().length).map((a) => a.textContent).join('|')"
    p.check('under the section being read stand its items, and no other’s', await p.settle(under, 'Half and nine tenths of the dose|At a time|A measurement'), 'Half and nine tenths of the dose|At a time|A measurement')
    await p.press('#dcHelpToc a[href="#help-retention-a-measurement"]')
    p.check('an item is gone to as a section is, and marked while it is read', [await p.settle(top % 'help-retention-a-measurement', 8), await p.settle(reading, 'A measurement')], [8, 'A measurement'])
    # In a window lower than the list
    insight = "(() => { const t = document.getElementById('%s'), b = t.getBoundingClientRect(), a = t.querySelector('[aria-current]')?.getBoundingClientRect(); return !!a && t.scrollTop > 0 && a.top >= b.top && a.bottom <= b.bottom; })()"
    await p.size(1360, 420)
    await p.wheel('#dcHelpText', 100000)
    p.check('at the end of the text its last section is the one marked, and in sight in the list', [await p.settle(reading, 'References'), await p.settle(insight % 'dcHelpToc', True)], ['References', True])
    # In one so high that the last section never comes to the top of it
    await p.size(1360, 2600)
    await p.press('#dcHelpToc a[href="#help-radon"]')
    await p.settle(reading, 'Radon and thoron at home')
    await p.wheel('#dcHelpText', 100000)
    p.check('also where its heading is far from the top', [await p.settle(reading, 'References'), await p.until("document.getElementById('help-refs').getBoundingClientRect().top - document.getElementById('dcHelpText').getBoundingClientRect().top > 300")], ['References', True])
    await p.size(1360, 900)
    await p.press('#dcHelpToc a[href="#help-retention"]')
    # The search
    await p.press('#dcHelpText h3#help-retention')
    await p.key('/')
    p.check('/ puts the keyboard in the search', [await p.settle(FOCUS, 'dcHelpFind'), await p.ev("document.getElementById('dcHelpFind').value")], ['dcHelpFind', ''])
    await p.call('Input.insertText', {'text': 'retention'})
    await p.need("document.querySelectorAll('.dc-hit').length > 3", 'the places found')
    got = await p.ev("(() => { const n = document.querySelectorAll('.dc-hit').length, said = document.getElementById('dcHelpSaid').textContent; return [document.getElementById('dcHelpToc').hidden, document.getElementById('dcHelpHits').hidden, said === n + ' places.', document.querySelector('.dc-hit').textContent]; })()")
    p.check('what is typed is looked for at once: the places in place of the sections, counted, the section of that name first', got, [True, False, True, 'Retention, excretion and a measurement'])
    n = await p.ev("document.querySelectorAll('.dc-hit').length")
    marks = await p.ev("window.__marks('dc-help-find')")
    p.check('and marked where they stand, every one the word', [len(marks) >= n, {m.lower() for m in marks}], [True, {'retention'}])
    p.check('in a colour, and the one gone to in another', await p.ev("(() => { const of = (name) => getComputedStyle(document.querySelector('#dcHelpText h3'), `::highlight(${name})`).backgroundColor, a = of('dc-help-find'), b = of('dc-help-at'); return [a, b].every((c) => c && !/^rgba\\(.*, 0\\)$|^transparent$/.test(c)) && a !== b; })()"))
    await p.key('Enter')
    p.check('Enter goes to the first', [await p.settle("[...document.querySelectorAll('.dc-hit')].findIndex((a) => a.getAttribute('aria-current'))", 0), await p.settle(top % 'help-retention', 8)], [0, 8])
    await p.key('Enter')
    seen = "(() => { const m = [...(CSS.highlights.get('dc-help-at') || [])]; if (!m.length) return null; const r = m[0].getBoundingClientRect(), b = document.getElementById('dcHelpText').getBoundingClientRect(); return r.top >= b.top && r.bottom <= b.bottom; })()"
    p.check('again to the next, whose words are in sight and marked more strongly', [await p.settle("[...document.querySelectorAll('.dc-hit')].findIndex((a) => a.getAttribute('aria-current'))", 1), await p.settle(seen, True)], [1, True])
    await p.key('Enter', SHIFT)
    await p.key('Enter', SHIFT)
    at = "[...document.querySelectorAll('.dc-hit')].findIndex((a) => a.getAttribute('aria-current'))"
    p.check('Shift+Enter to the one before, round the ends', await p.settle(at, n - 1), n - 1)
    await p.key('Enter')
    p.check('and Enter round them the other way', await p.settle(at, 0), 0)
    await p.press('.dc-hit:nth-child(3)')
    p.check('a place pressed is gone to', [await p.settle("[...document.querySelectorAll('.dc-hit')].findIndex((a) => a.getAttribute('aria-current'))", 2), await p.settle(seen, True)], [2, True])
    await p.type('#dcHelpFind', 'K-40')
    p.check('K-40 finds what is written 40K', await p.until("document.querySelectorAll('.dc-hit').length > 0 && window.__marks('dc-help-find').some((t) => t.replace(/\\s/g, '') === '40K')"))
    await p.type('#dcHelpFind', '"shift + enter"')
    p.check('a row of a table reads with a blank between its cells', await p.until("[...document.querySelectorAll('.dc-hit-text')].some((x) => /The search of this Help Enter, Shift \\+ Enter, Esc the next place found/.test(x.textContent))"))
    await p.type('#dcHelpFind', '"compared rounded"')
    p.check('an item within another is one place, not two', await p.settle("document.getElementById('dcHelpSaid').textContent", '1 place.'), '1 place.')
    await p.type('#dcHelpFind', 'hermaphrodite')
    paths = "[...document.querySelectorAll('.dc-hit-path')].map((x) => x.textContent).join('|')"
    p.check('each place says its section and its item', await p.settle(paths, 'External exposure › Photons|External exposure › Effective dose'), 'External exposure › Photons|External exposure › Effective dose')
    await p.type('#dcHelpFind', 'dose')
    p.check('of very many the first hundred are listed, and all are counted', [await p.until("(() => { const m = /^(\\d+) places, the first 100 listed\\.$/.exec(document.getElementById('dcHelpSaid').textContent); return !!m && Number(m[1]) > 100; })()"), await p.ev("document.querySelectorAll('.dc-hit').length")], [True, 100])
    p.check('one before the first section has the address of the beginning', await p.ev("document.querySelector('.dc-hit').getAttribute('href')"), '#help-top')
    await p.key('Enter', SHIFT)
    p.check('the place gone to is in sight in the list too', [await p.settle(at, 99), await p.settle(insight % 'dcHelpHits', True)], [99, True])
    await p.type('#dcHelpFind', 'nowhereword')
    p.check('what is nowhere is said to be', await p.settle("document.getElementById('dcHelpSaid').textContent", 'No place in the Help has this.'), 'No place in the Help has this.')
    await p.type('#dcHelpFind', 'a')
    p.check('one letter is not looked for', await p.settle("document.getElementById('dcHelpSaid').textContent", 'Two letters or more are looked for.'), 'Two letters or more are looked for.')
    await p.key('Escape')
    p.check('Escape empties the box: the sections again, nothing marked', await p.settle("[document.getElementById('dcHelpFind').value, document.getElementById('dcHelpToc').hidden, document.getElementById('dcHelpHits').hidden, window.__marks('dc-help-find').length, document.getElementById('dcHelpSaid').textContent].join('|')", '|false|true|0|'), '|false|true|0|')
    # A link of the list pressed with Command held is the browser's own, for another tab: what the test does with it is to stop it there
    await p.press('#dcHelpToc a[href="#help-keys"]')
    await p.settle(top % 'help-keys', 8)
    await p.ev("window.addEventListener('click', (e) => { window.__left = !e.defaultPrevented; e.preventDefault(); }, { once: true })")
    await p.press('#dcHelpToc a[href="#help-radon"]', META)
    p.check('a link pressed with Command held is left to the browser', [await p.settle('window.__left', True), await p.ev(top % 'help-keys')], [True, 8])
    # An (i), and its way to the Help
    await p.press('[data-info-key="help:search"] button')
    await p.press('#kvot-info-panel .info-panel-more')
    p.check('the (i) of the search sends to the section on it', await p.settle(top % 'help-find', 8), 8)


async def part_narrow(p):
    """A window too narrow for the list beside the text and for the row of tabs."""
    await p.open(700, 900)
    await p.goto('#help-radon')
    p.check('in a narrow window the sections are behind a button', await p.settle("[!!document.getElementById('dcHelpTocToggle').getClientRects().length, !!document.getElementById('dcHelpToc').getClientRects().length].join()", 'true,false'), 'true,false')
    await p.press('#dcHelpTocToggle')
    p.check('which shows them', [await p.settle("!!document.getElementById('dcHelpToc').getClientRects().length", True), await p.ev("document.getElementById('dcHelpTocToggle').getAttribute('aria-expanded')")], [True, 'true'])
    p.check('the one being read in sight among them, though the list is longer than its box', await p.until("(() => { const t = document.getElementById('dcHelpToc'), b = t.getBoundingClientRect(), a = t.querySelector('[aria-current]')?.getBoundingClientRect(); return t.scrollHeight > t.clientHeight + 50 && t.scrollTop > 0 && a.top >= b.top && a.bottom <= b.bottom; })()"))
    await p.press('#dcHelpToc a[href="#help-limits"]')
    p.check('and they go when one is chosen, the text at it', await p.until("!document.getElementById('dcHelpToc').getClientRects().length && Math.abs(document.getElementById('help-limits').getBoundingClientRect().top - document.getElementById('dcHelpSide').getBoundingClientRect().bottom) < 40"))
    # The list keeps its place while it is shut, and is opened at the section being read all the same
    current = "(() => { const t = document.getElementById('dcHelpToc'), b = t.getBoundingClientRect(), e = t.querySelector('[aria-current]'), a = e?.getBoundingClientRect(); return !!a && a.height > 0 && a.top >= b.top && a.bottom <= b.bottom && e.textContent; })()"
    await p.ev("location.hash = '#help-keys'")
    await p.settle("document.querySelector('#dcHelpToc a[aria-current]')?.textContent", 'The keys')
    await p.press('#dcHelpTocToggle')
    p.check('opened again further up, it has the section being read there in sight', await p.settle(current, 'The keys'), 'The keys')
    await p.press('#dcHelpTocToggle')
    await p.wheel('#dcHelpText', 100000)
    await p.settle("document.querySelector('#dcHelpToc a[aria-current]')?.textContent", 'References')
    await p.press('#dcHelpTocToggle')
    p.check('opened at the end of the text, the list has its end in sight', await p.until("(() => { const t = document.getElementById('dcHelpToc'), b = t.getBoundingClientRect(), a = t.querySelector('[aria-current]')?.getBoundingClientRect(); return !!a && a.height > 0 && a.top >= b.top && a.bottom <= b.bottom && t.querySelector('[aria-current]').textContent === 'References'; })()"))
    # The row of tabs, at a width that has not room for it
    row = "(() => { const l = document.querySelector('.dc-tabs'), r = l.getBoundingClientRect(), a = l.querySelector('.active').getBoundingClientRect(); return { over: l.scrollWidth > l.clientWidth + 1, back: document.getElementById('dcTabsBack').getClientRects().length > 0, on: document.getElementById('dcTabsOn').getClientRects().length > 0, left: l.scrollLeft, seen: a.left >= r.left - 1 && a.right <= r.right + 1, fade: [l.classList.contains('more-back'), l.classList.contains('more-on')].join(), mask: getComputedStyle(l).maskImage !== 'none' }; })()"
    await p.size(430, 900)
    await p.goto('#tab=help')
    got = await p.ev(row)
    p.check('where the row of tabs does not fit, the open tab is in sight in it and a button is at the end that has more', [got['over'], got['seen'], got['back'], got['on']], [True, True, True, False])
    p.check('towards which the row fades', [got['fade'], got['mask']], ['true,false', True])
    # The buttons follow the row a frame after it has moved: a state is read when they have.
    after = "(() => { const s = %s; return s.left < %s && s.back === (s.left > 1) && s.on; })()"
    await p.press('#dcTabsBack')
    p.check('the button moves the row', await p.until(after % (row, got['left'] - 50)) or [got, await p.ev(row)], True)
    for _ in range(4):
        now = await p.ev(row)
        if not now['back']:
            break
        await p.press('#dcTabsBack')
        await p.until(after % (row, now['left']))
    now = await p.ev(row)
    p.check('to its start, where that button goes', [now['left'], now['back'], now['on'], now['fade']], [0, False, True, 'false,true'])
    await p.press('.dc-tabs button[data-tab="coef"]')
    # Along the row and back: each tab in sight, and not under a button that stands at an end
    clear = "(() => { const a = document.querySelector('.dc-tabs .active'), r = a.getBoundingClientRect(), under = ['dcTabsBack', 'dcTabsOn'].map((id) => document.getElementById(id)).filter((b) => !b.hidden).map((b) => b.getBoundingClientRect()); return a.dataset.tab + ' ' + under.every((b) => b.right <= r.left + 1 || b.left >= r.right - 1); })()"
    lost = []
    for name, way in (('ArrowRight', TABS[1:]), ('ArrowLeft', TABS[-2::-1])):
        for tab in way:
            await p.key(name)
            if await p.settle(clear, f'{tab} true') != f'{tab} true' or not (await p.ev(row))['seen']:
                lost.append(f'{name} {tab}')
    p.check('a tab gone to with the keyboard comes into sight, clear of the buttons at the ends', lost, [])
    p.check('the page itself does not scroll sideways', await p.ev('document.scrollingElement.scrollWidth <= innerWidth'))
    await p.frames(4)   # (at rest: the event of a scroll just made would measure the row too)
    await p.size(1360, 900)
    p.check('in a window wide enough again the row has neither button nor fade', [await p.settle(f"(() => {{ const s = {row}; return [s.over, s.back, s.on, s.fade, s.mask].join(); }})()", 'false,false,false,false,false,false')], ['false,false,false,false,false,false'])


async def part_tabs(p):
    await p.open()
    await p.goto('')
    p.check('each tab names the pane it shows, and the pane the tab', await p.ev("[...document.querySelectorAll('.dc-tabs [role=tab]')].every((b) => { const q = document.getElementById(b.getAttribute('aria-controls')); return q?.getAttribute('role') === 'tabpanel' && q.getAttribute('aria-labelledby') === b.id; })"))
    state = "(() => { const on = document.querySelector('.dc-tabs .active'), panes = [...document.querySelectorAll('.dc-pane')].filter((q) => !q.hidden).map((q) => q.id); return [on.dataset.tab, panes.join(), document.activeElement.dataset.tab ?? '', [...document.querySelectorAll('.dc-tabs [role=tab]')].filter((b) => b.tabIndex === 0).map((b) => b.dataset.tab).join(), on.getAttribute('aria-selected')].join(' '); })()"
    await p.press('.dc-tabs button[data-tab="coef"]')
    for key, tab in (('ArrowRight', 'retention'), ('End', 'help'), ('ArrowRight', 'coef'), ('ArrowLeft', 'help'), ('Home', 'coef')):
        await p.key(key)
        want = f'{tab} pane-{tab} {tab} {tab} true'
        p.check(f'{key} shows the {tab} tab, with the keyboard on it and the Tab key’s one stop', await p.settle(state, want), want)
    await p.key('ArrowRight', CTRL)
    p.check('with Ctrl an arrow is the browser’s', await p.settle(state, 'coef pane-coef coef coef true'), 'coef pane-coef coef coef true')
    await p.tab('batch')
    p.check('a tab is in the address', await p.settle('location.hash', '#tab=batch'), '#tab=batch')
    await p.goto('')
    p.check('and the page without an address opens on the tab last shown', await p.ev("document.querySelector('.dc-tabs .active').dataset.tab"), 'batch')


async def part_keys(p):
    await p.open()
    await p.goto('')
    done, head, title = 'window.__done', "document.getElementById('dcHeadline').innerText", await p.ev('document.title')
    await p.ev('window.__hold(2)')
    await p.type('#dcNuclide', 'sr90')
    await p.key('Escape')
    await p.key('Enter')
    p.check('while it is calculated, the title of the browser’s tab says how far it has come', await p.settle('document.title', f'33 % · {title}'), f'33 % · {title}')
    await p.ev('window.__go(); window.__hold(Infinity)')
    p.check('Enter in the nuclide’s field calculates what is typed', [await p.settle(done, 1), (await p.ev(head))[:5]], [1, 'Sr-90'])
    p.check('and then the title is the page’s', await p.ev('document.title'), title)
    await p.type('#dcNuclide', 'cs-13')
    await p.need("!document.getElementById('dcNuclideList').hidden", 'the suggestions')
    await p.key('ArrowDown')
    first = await p.ev("document.querySelector('#dcNuclideList [aria-selected=true]')?.textContent.trim()")
    await p.key('Enter')
    p.check('with a suggestion gone to, Enter takes that one and calculates nothing', [await p.settle("document.getElementById('dcNuclideList').hidden", True), (first or '').startswith(await p.ev("document.getElementById('dcNuclide').value")), await p.ev(done)], [True, True, 1])
    await p.type('#dcNuclide', 'Xx-999')
    await p.key('Escape')
    await p.key('Enter')
    await p.until("document.getElementById('dcRun').disabled")
    p.check('what is no radionuclide is calculated by no key, and Calculate is off', [await p.ev("document.getElementById('dcRun').disabled"), await p.ev(done), bool(await p.ev("document.getElementById('dcNuclideNote').textContent"))], [True, 1, True])
    # Nothing asked for is seen in what the workers are asked, some frames after the key.
    async def none(key, *mods):
        was = await p.ev('window.__asked')
        await p.key(key, *mods)
        await p.frames(10)
        return await p.ev('window.__asked') - was
    p.check('not by Ctrl+Enter either', await none('Enter', CTRL), 0)
    # / from the page, and in a field
    await p.press('#dcHeadline')
    await p.key('/')
    p.check('/ goes to the nuclide’s field and selects what is in it', await p.settle(f"[{FOCUS}, getSelection().toString() || document.activeElement.value.slice(document.activeElement.selectionStart, document.activeElement.selectionEnd)].join('|')", 'dcNuclide|Xx-999'), 'dcNuclide|Xx-999')
    await p.key('/')
    p.check('in a field it is a sign like another', await p.settle("document.getElementById('dcNuclide').value", '/'), '/')
    await p.type('#dcNuclide', 'I-131')
    await p.key('Escape')
    await p.press('#dcForm')
    await p.key('Escape')
    await p.key('Enter', CTRL)
    p.check('Ctrl+Enter calculates from another field', [await p.settle(done, 2), (await p.ev(head))[:5]], [2, 'I-131'])
    await p.type('#dcNuclide', 'K-40')
    await p.key('Escape')
    await p.press('#dcForm')
    await p.key('Escape')
    await p.key('Enter', META)
    p.check('Command+Enter too', [await p.settle(done, 3), (await p.ev(head))[:4]], [3, 'K-40'])
    await p.type('#dcNuclide', 'co 60')
    await p.key('Escape')
    await p.key('Enter', CTRL)
    p.check('from the nuclide’s field it is what was just typed', [await p.settle(done, 4), (await p.ev(head))[:5]], [4, 'Co-60'])
    p.check('not with Alt, which with Ctrl is AltGr', await none('Enter', CTRL | ALT), 0)
    await p.type('#dcNuclide', 'Yy-1')
    await p.key('Escape')
    p.check('and what was typed last, where it is no radionuclide, calculates not the one before', [await none('Enter', CTRL), await p.ev("document.getElementById('dcRun').disabled")], [0, True])
    # The field in a section of the settings that is folded
    await p.press('details:has(#dcNuclide) > summary')
    await p.need("!document.querySelector('details:has(#dcNuclide)').open", 'the section folded')
    await p.press('#dcHeadline')
    await p.key('/')
    p.check('/ opens the section its field is folded in', [await p.settle(FOCUS, 'dcNuclide'), await p.ev("document.querySelector('details:has(#dcNuclide)').open")], ['dcNuclide', True])
    # The Batch tab's own
    await p.tab('batch')
    await p.need("/radionuclide/.test(document.getElementById('dcBatchParsed').textContent)", 'the batch’s form')
    await p.press('#pane-batch .dc-headline')
    await p.key('/')
    p.check('on the Batch tab / goes to its radionuclides', await p.settle(FOCUS, 'dcBatchText'), 'dcBatchText')
    await p.type('#dcBatchText', 'K-40')
    await p.need("/^1 radionuclide/.test(document.getElementById('dcBatchParsed').textContent)", 'the radionuclide read')
    await p.press('#pane-batch .dc-headline')
    await p.key('/')
    p.check('at the end of what is there', await p.settle("[document.activeElement.id, document.activeElement.selectionStart, document.activeElement.selectionEnd].join()", 'dcBatchText,4,4'), 'dcBatchText,4,4')
    await p.press('#dcBatchPick')
    await p.need("!!document.querySelector('dialog[open]')", 'the picker')
    await p.ev("document.getElementById('dcPickRoute').focus()")
    p.check('under an open window the keys rest', [await none('Enter', CTRL), await p.ev("document.getElementById('dcBatchTools').hidden"), await p.ev("!!document.querySelector('dialog[open]')")], [0, True, True])
    await p.key('Escape')
    await p.need("!document.querySelector('dialog[open]')", 'the page without the picker')
    await p.press('#dcBatchText')
    await p.key('Enter', CTRL)
    p.check('Ctrl+Enter calculates the batch, and no single one', [await p.settle("document.querySelectorAll('#dcBatchTable tbody tr').length > 0", True), await p.ev(done)], [True, 4])
    # The edge of the settings: by the keys, by the mouse, and told
    await p.tab('coef')
    side, edge = "document.getElementById('dcSide').getBoundingClientRect().width", "document.getElementById('dcResize')"
    told = f"Number({edge}.getAttribute('aria-valuenow')) - Math.round(100 * {side} / innerWidth)"
    own = await p.ev(side)
    p.check('how much of the window the settings take is told', [await p.ev(told), await p.ev(f"Number({edge}.getAttribute('aria-valuenow')) > 9")], [0, True])
    await p.ev(f'{edge}.focus()')
    for key in ('ArrowRight', 'ArrowRight', 'ArrowRight', 'ArrowLeft'):
        await p.key(key)
    p.check('the arrows make them wider and narrower', [await p.settle(side, own + 40), await p.ev(told)], [own + 40, 0])
    await p.key('ArrowRight', CTRL)
    await p.frames(2)
    was = await p.ev(side)
    await p.key('Enter')
    p.check('and Enter as wide as they were; with Ctrl an arrow is the browser’s', [was, await p.settle(side, own), await p.ev(told)], [own + 40, own, 0])

    async def mouse(*steps, at=None):
        """The mouse taken to the edge, unless it has been, and there pressed, moved and lifted."""
        x, y = at or await p.place(f"(() => {{ const r = {edge}.getBoundingClientRect(); return [r.right - 1, r.top + r.height / 2]; }})()")
        if not at:
            await p.call('Input.dispatchMouseEvent', {'type': 'mouseMoved', 'x': x, 'y': y, 'button': 'none'})
        for kind, by, n in steps:
            await p.call('Input.dispatchMouseEvent', {'type': kind, 'x': x + by, 'y': y, 'button': 'left', 'buttons': 0 if kind == 'mouseReleased' else 1, 'clickCount': n})
        await p.frames(2)
        return x, y
    at = await mouse(('mousePressed', 0, 1), ('mouseMoved', 1, 0))
    first = await p.ev(side)
    await mouse(('mouseMoved', 61, 0), ('mouseReleased', 61, 1), at=at)
    p.check('dragged, the edge goes with the mouse, from where it was', [first, await p.ev(side), await p.ev(told)], [own + 1, own + 61, 0])
    after = []
    for by in (58, 200):   # (still on the edge, and off it)
        await p.call('Input.dispatchMouseEvent', {'type': 'mouseMoved', 'x': at[0] + by, 'y': at[1], 'button': 'none'})
        await p.frames(2)
        after.append(await p.ev(side))
    p.check('and no longer than it is pressed', after, [own + 61] * 2)
    await p.goto('')
    p.check('the width is kept for the next visit, and told', [await p.ev(side), await p.ev(told)], [own + 61, 0])
    await mouse(('mousePressed', 0, 1), ('mouseReleased', 0, 1), ('mousePressed', 0, 2), ('mouseReleased', 0, 2))
    double = await p.settle(side, own)
    await p.goto('')
    p.check('a double click takes it back, for the next visit too', [double, await p.ev(side)], [own, own])
    await p.ev(f"""(() => {{ const e = {edge}, go = (kind, button, clientX) => e.dispatchEvent(new PointerEvent(kind, {{ bubbles: true, pointerType: 'mouse', pointerId: 1, button, clientX }})); go('pointerdown', 2, {own}); go('pointermove', -1, {own + 90}); }})()""")
    p.check('the other button, which opens a menu, takes no hold of it', await p.ev(side), own)
    await mouse(('mousePressed', 0, 1), ('mouseMoved', -300, 0), ('mouseReleased', -300, 1))
    p.check('they are never too narrow to be read', await p.ev(side), 240)
    await mouse(('mousePressed', 0, 1), ('mouseMoved', 3000, 0), ('mouseReleased', 3000, 1))
    share, most = f'Math.round(100 * {side} / innerWidth)', await p.ev(side)
    wide = [await p.ev(share)]
    await p.size(900, 800)
    p.check('they leave the results their room, in a narrower window too', wide + [await p.settle(share, 60, 5), await p.settle(told, 0, 5)], [60, 60, 0])
    await p.size(1500, 800)
    p.check('and in a wider one they are as wide as they were made, not more, a smaller part of it', [await p.settle(side, most, 5), await p.settle(told, 0, 5), await p.ev(share)], [most, 0, 51])


async def part_redrawn(p):
    """What is drawn anew while it is in use: a press on it does what it is for, and the keyboard stays."""
    await p.open()
    await p.result(CS)
    head, done = "document.getElementById('dcHeadline').innerText.split(' ')[0]", 'window.__done'
    # The notice over a result that the settings have left: pressed with the keyboard still in the field, which that press leaves
    got = []
    for tab, notice, name in (('coef', '#dcCoefStale', 'Sr-90'), ('retention', '#dcRetStale', 'I-131'), ('risk', '#dcRisk .dc-stale-note', 'K-40')):
        await p.tab(tab)
        await p.type('#dcNuclide', name)
        await p.need(f"document.querySelector('{notice}')?.innerText.includes('now {name}')", f'the notice on {tab}')
        await p.press(f'{notice} button')
        got.append(await p.settle(head, name, 15))
    p.check('Calculate on the notice of the three tabs calculates at the first press, a radionuclide just typed', got, ['Sr-90', 'I-131', 'K-40'])
    await p.tab('coef')
    await p.ev('window.__hold(0)')
    await p.press('#dcRun')
    await p.need("/^Calculating/.test(document.getElementById('dcStatus').textContent)", 'the calculation')
    was = await p.ev(done)
    await p.choose('#dcRtol', '1e-4')
    await p.ev('window.__go(); window.__hold(Infinity)')
    await p.need(f'{done} > {was}', 'its result')
    works = "document.querySelector('#dcCoefStale button')?.disabled ?? null"
    p.check('of settings changed while it calculated the notice has a Calculate that works', await p.settle(works, False, 5), False)
    await p.press('#dcCoefStale button')
    p.check('and is gone when they are calculated', [await p.settle(done, was + 2), await p.settle("document.getElementById('dcCoefStale').hidden", True, 5)], [was + 2, True])
    # The risk tab is of the system chosen, whether there is a result or not; its list of ages
    await p.tab('risk')
    risk = "(document.getElementById('dcRisk').innerText.match(/Publication (60|103)/) || [])[1]"
    systems = [await p.ev(risk)]
    await p.press('label:has(> input[name="dcSystem"][value="60"])')
    systems.append(await p.settle(risk, '60', 10))
    await p.goto('#tab=risk')
    await p.press('label:has(> input[name="dcSystem"][value="103"])')
    p.check('the risk tab follows the system, with a result and without one', systems + [await p.settle(risk, '103', 10)], ['103', '60', '103'])
    await p.result(CS + '&tab=risk')
    on = "(() => { const a = document.activeElement; return [a.tagName, a.id || a.name || a.dataset.by || a.dataset.onClick || '', a.value ?? '', a.isConnected && a.getClientRects().length > 0].join(' '); })()"
    await p.ev("document.getElementById('dcRiskAge').focus()")
    await p.choose('#dcRiskAge', '0')
    p.check('a list drawn with what it chooses keeps the keyboard', await p.ev(on), 'SELECT dcRiskAge 0 true')
    # The model of what the settings ask for, which comes as a heading of the last result is pressed
    await p.tab('chain')
    x, y = await p.seen("document.querySelector('#dcUTable .dc-sort[data-by=E]')")
    mouse = lambda kind: p.call('Input.dispatchMouseEvent', {'type': kind, 'x': x, 'y': y, 'button': 'none' if kind == 'mouseMoved' else 'left', 'clickCount': 0 if kind == 'mouseMoved' else 1})
    size, heading = "document.getElementById('dcSizeSum').textContent", "document.querySelector('#dcUTable .dc-sort')"
    was = await p.ev(size)
    await mouse('mouseMoved')
    await mouse('mousePressed')
    await p.ev("(() => { const r = document.querySelector('input[name=dcRoute][value=inhalation]'); r.checked = true; r.dispatchEvent(new Event('change', { bubbles: true })); })()")   # (a click of it would be the press's end)
    came = await p.until(f'{size} !== {json.dumps(was)}')
    stays = await p.ev(f'!!{heading}')
    await mouse('mouseReleased')
    p.check('a heading of the chain pressed as another model comes stays until the press ends', [came, stays, await p.settle(f'!{heading}', True, 10)], [True, True, True])
    # The Batch's settings, some of which are drawn anew as others change
    await p.tab('batch')
    await p.need("/radionuclide/.test(document.getElementById('dcBatchParsed').textContent)", 'the batch’s form')
    got = []
    await p.ev("document.querySelector('input[name=dcBatchSystem]:checked').focus()")
    await p.key('ArrowLeft')
    got.append(await p.ev(on))
    await p.ev("document.querySelector('input[name=dcBatchRoute]:checked').focus()")
    for _ in range(2):   # (from ingestion to inhalation, and past injection, which this system has not)
        await p.key('ArrowRight')
        got.append(await p.ev(on))
    p.check('the arrows go on along the Batch’s systems and routes', got, ['INPUT dcBatchSystem 60 true', 'INPUT dcBatchRoute inhalation true', 'INPUT dcBatchRoute external true'])
    await p.press('label:has(> input[name="dcBatchSystem"][value="103"])')
    await p.press('label:has(> input[name="dcBatchRoute"][value="ingestion"])')
    await p.ev("document.querySelector('input[name=dcBatchShown][value=weighted]').focus()")
    got = []
    for _ in range(2):
        await p.key('Space')
        got.append([await p.ev(on), await p.ev('document.activeElement.checked'), await p.ev("document.querySelector('input[name=dcBatchShown][value=sexes]').disabled")])
    p.check('and a result ticked and unticked keeps it', got, [['INPUT dcBatchShown weighted true', True, False], ['INPUT dcBatchShown weighted true', False, True]])
    await p.type('#dcBatchText', 'H-3, K-40')
    await p.need("/^2 radionuclides/.test(document.getElementById('dcBatchParsed').textContent)", 'the radionuclides read')
    await p.ev('window.__hold(1)')
    await p.press('#dcBatchRun')
    there = "[...document.querySelectorAll('#dcBatchTable tbody td')].filter((c) => Number(c.textContent) > 0).length"
    await p.need(f'{there} === 1', 'the batch’s first result')
    # (in order of what the youngest get of it, potassium comes to the top with its first result, from under all of tritium's)
    await p.press('#dcBatchTable [data-by="e|100"]')
    last = "[...document.querySelectorAll('#dcBatchTable tbody a')].find((a) => a.textContent === 'K-40')"
    place = f"[...document.querySelectorAll('#dcBatchTable tbody tr')].indexOf({last}.closest('tr'))"
    under = await p.ev(place)
    await p.size(1280, 480)
    await p.ev(f"(window.__was = {last}).focus({{ preventScroll: true }}); document.getElementById('pane-batch').scrollTop = 0")
    away = f"[document.getElementById('pane-batch').scrollTop, {last}.getBoundingClientRect().top > innerHeight]"
    p.check('(the page is scrolled away from a name that has the keyboard)', [under > 0, await p.settle(away, [0, True], 5)], [True, [0, True]])
    await p.ev(f'window.__go({6 * under})')
    p.check('a name in the Batch’s table keeps it as results come, wherever its row goes', [await p.settle(there, 6 * under + 1), await p.ev(place), await p.ev(f'document.activeElement === {last} && {last} !== window.__was')], [6 * under + 1, 0, True])
    p.check('and the page is not scrolled to it', await p.ev(away), [0, True])
    await p.size(1280, 900)
    # A press that is not told of its end does not hold them back: the other button's and one with Ctrl, which open a menu, one on a list, and a finger's that turns out to scroll
    got, name = [], '#dcBatchTable tbody a'
    for sel, button, then in ((name, 2, None), (name, 0, 'contextmenu'), ('#dcBatchLayout', 0, None), (name, 0, 'pointercancel')):
        for kind in ['pointerdown'] + [then] * bool(then):
            await p.ev(f"document.querySelector('{sel}').dispatchEvent(new PointerEvent('{kind}', {{ bubbles: true, button: {button} }}))")
        await p.ev('window.__go(1)')
        got.append(await p.settle(there, 6 * under + 2 + len(got), 5))
    p.check('a press for a menu or a list, or one that scrolls, holds no result back', got, [6 * under + 2 + k for k in range(4)])
    await p.ev('window.__go(); window.__hold(Infinity)')
    # Compare, by the keyboard from its first step on
    await p.goto(CS + '&tab=compare')
    await p.need(f'{done} >= 1', 'the result')
    await p.need("!!document.querySelector('#dcCompareStart [data-add=routes]')", 'what can be compared')
    await p.ev("window.__hold(1); document.querySelector('#dcCompareStart [data-add=routes]').focus()")
    await p.key('Enter')
    radio = lambda k: f"document.querySelectorAll('#dcCompareTables input[type=radio]')[{k}]"
    p.check('what is compared first by a key has the keyboard on what was added last', await p.settle(f"document.querySelectorAll('#dcCompareTables input[type=radio]').length === 3 && document.activeElement === {radio(2)}", True, 15))
    left = "[...document.querySelectorAll('#dcCompareTables .dc-table')][0].querySelectorAll('td.dim').length"
    await p.need(f'{left} === 11', 'the first of what is calculated')
    got = []
    for what in (radio(1), "document.querySelector('#dcCompareTables .dc-x')", "document.querySelector('#dcCompareTables tbody a')", "document.querySelector('#dcCompareTables h3 select')"):
        await p.ev(f'(window.__was = {what}).focus()')
        n = await p.ev(left)
        await p.ev('window.__go(1)')
        got.append([await p.settle(left, n - 1), await p.ev(f'document.activeElement === {what}'), await p.ev(f'window.__was === {what}')])
    p.check('its controls keep it as results come, and the list of ages, which could be open, is the same list', got, [[10, True, False], [9, True, False], [8, True, False], [7, True, True]])
    # A press on a cross as a result comes: by the mouse, whose click comes at once, and as a finger's, whose click comes after it is lifted
    rows = "document.querySelectorAll('#dcCompareTables input[type=radio]').length"
    x, y = await p.seen("document.querySelectorAll('#dcCompareTables .dc-x')[2]")
    await p.ev("window.__was = document.querySelectorAll('#dcCompareTables .dc-x')[2]")
    pause = lambda ms: p.ev(f'new Promise((r) => setTimeout(r, {ms}, true))')
    await mouse('mouseMoved')
    await mouse('mousePressed')
    await p.ev('window.__go(1)')
    await pause(700)   # (a result is drawn 150 ms after it comes: were it to be drawn under the press, it would be by now)
    stays = await p.ev('window.__was.isConnected')
    await mouse('mouseReleased')
    p.check('a cross pressed as a result comes stays under the press, and removes its row', [stays, await p.settle(rows, 2, 10)], [True, 2])
    finger = lambda *kinds: p.ev(f"for (const kind of {json.dumps(kinds)}) window.__was.dispatchEvent(new PointerEvent(kind, {{ bubbles: true, pointerType: 'touch' }}))")
    await p.ev("window.__was = document.querySelectorAll('#dcCompareTables .dc-x')[1]")
    await finger('pointerdown', 'pointerup', 'pointerdown')   # (the first slips off, and has no click)
    await p.ev('window.__go(1)')
    await pause(700)
    # (lifted, and 0.12 s later its click, as a finger's comes: in one piece, whatever else the computer does meanwhile)
    stays = await p.ev("""(async () => { const x = window.__was; x.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, pointerType: 'touch' }));
      await new Promise((r) => setTimeout(r, 120, true)); const there = x.isConnected; x.click(); return there; })()""")
    p.check('and under a finger, until its click has come', [stays, await p.settle(rows, 1, 10)], [True, 1])
    await p.ev('window.__go(); window.__hold(Infinity)')
    await p.press('[aria-controls="dcCompareAdd"]')
    await p.press('#dcCompareAdd [data-add="system"]')
    await p.need(f"{rows} === 2 && !/…/.test(document.getElementById('dcCompareTables').innerText)", 'the two systems')
    await p.ev("document.querySelector('#dcCompareTables h3 select').focus()")
    await p.choose('#dcCompareTables h3 select', '365')
    p.check('the age of the tissues’ doses, chosen, keeps the keyboard', await p.ev(on), 'SELECT  365 true')
    await p.ev("document.querySelector('[data-on-click=\"dc:compareClear\"]').focus()")
    await p.key('Enter')
    p.check('and cleared by a key it is on the first of what can be compared', await p.settle("document.activeElement === document.querySelector('#dcCompareStart button')", True, 10))


# What has to have a name for who hears the page and does not see it.
NAMED = {'button', 'link', 'textbox', 'searchbox', 'combobox', 'checkbox', 'radio', 'slider', 'spinbutton', 'tab', 'tabpanel', 'listbox', 'menuitem', 'radiogroup', 'splitter',
         'table', 'columnheader', 'rowheader', 'image', 'DisclosureTriangle', 'DisclosureTriangleGrouped'}
CELLS = ('cell', 'gridcell', 'rowheader', 'columnheader')
# The headings of rows on the open tab that do not look like the plain cell beside them; its face is a number's only where the heading is neither the row's first cell nor words.
ODD = """(() => { const look = (c, words) => { const s = getComputedStyle(c); return [s.fontWeight, s.color, s.backgroundColor, s.position, s.verticalAlign, s.paddingTop, s.fontSize, words || s.fontFamily].join(); };
  return [...document.querySelectorAll('.dc-pane:not([hidden]) :is(.dc-table, .dc-ref:not(.dc-named)) tbody th')].filter((t) => t.getClientRects().length)
    .filter((t) => { const td = [...t.parentElement.cells].find((c) => c.tagName === 'TD' && (!c.classList.length || c.className === 'num')); const words = !t.cellIndex || t.classList.contains('text'); return td && look(t, words) !== look(td, words); }).map((t) => t.textContent.trim()); })()"""


async def heard(p):
    """What the page tells a program that reads it aloud (Chrome's accessibility tree): what has no name, or one with a mark in it that is only drawn; its tables, each with its name and its rows, a cell as its role and name; its pictures, each with its name and how much is told of their insides."""
    nodes = (await p.call('Accessibility.getFullAXTree'))['nodes']
    by = {n['nodeId']: n for n in nodes}
    role = lambda n: n.get('role', {}).get('value')
    name = lambda n: ' '.join(str(n.get('name', {}).get('value') or '').split())

    def inside(n):
        for k in n.get('childIds', []):
            if k in by:
                yield by[k]
                yield from inside(by[k])
    told = [n for n in nodes if not n.get('ignored')]
    bare = []
    for n in told:
        if role(n) in NAMED and (not name(n) or re.search('[▸▾▴]', name(n))):
            bare.append([role(n), name(n), (await p.call('DOM.getOuterHTML', {'backendNodeId': n['backendDOMNodeId']}))['outerHTML'][:120]])
    tables = [[name(n), [[[role(c), name(c)] for c in inside(x) if role(c) in CELLS] for x in inside(n) if role(x) == 'row']] for n in told if role(n) == 'table']
    pictures = [[name(n), sum(not x.get('ignored') for x in inside(n))] for n in told if role(n) == 'image']
    return bare, tables, pictures


async def everywhere(p):
    """The tabs one after the other, with every kind of table and chart there is on them: what is there is said as it is reached."""
    await p.open()
    await p.result(CS)
    yield 'coef'
    await p.tab('retention')
    await p.need("document.querySelectorAll('#pane-retention .js-plotly-plot').length === 3", 'the charts')
    yield 'retention'
    await p.tab('model')
    await p.need("!!document.querySelector('#dcTransfers tbody tr')", 'the model')
    yield 'model'
    await p.tab('chain')
    yield 'chain'
    await p.tab('compare')
    await p.press('#dcCompareStart [data-add="system"]')
    ready = lambda n: f"(() => {{ const c = [...document.querySelectorAll('#dcCompareTables .dc-table')]; return c.length === {n} && !c.some((t) => /…/.test(t.innerText)); }})()"
    await p.need(ready(2), 'the two calculations')
    yield 'compare'
    await p.choose('#dcCompareTables h3 select', '1825')
    await p.press('input[name="dcRoute"][value="external"]')
    await p.press('#dcCompareResult')
    await p.need(ready(4), 'the external one')
    yield 'compare, in two units at 5 years'
    await p.tab('batch')
    await p.need("/radionuclide/.test(document.getElementById('dcBatchParsed').textContent)", 'the batch’s form')
    await p.press('input[name="dcBatchRoute"][value="inhalation"]')
    await p.type('#dcBatchText', 'Cs-137')
    await p.need("/^1 radionuclide/.test(document.getElementById('dcBatchParsed').textContent)", 'the radionuclide read')
    await p.press('#dcBatchRun')
    await p.need("/ in /.test(document.getElementById('dcBatchProgressText').textContent)", 'the batch')
    await p.press('#dcBatchTable .dc-sort[data-by="nuclide"]')   # (an arrow upwards in its heading; the chain's table has the one downwards)
    await p.need("document.querySelector('#dcBatchTable .dc-sort[data-by=nuclide]').parentElement.ariaSort === 'ascending'", 'the order of the names')
    yield 'batch'
    await p.tab('radon')
    await p.need("!!document.querySelector('#dcRadon .dc-radon-main')", 'the radon tables')
    yield 'radon'
    await p.tab('help')
    yield 'help'
    await p.result('#system=103&nuclide=Cs-137&route=inhalation&tab=risk')
    yield 'risk'
    await p.choose('#dcRiskAge', '1')
    yield 'risk, at 1 year'
    await p.tab('model')
    yield 'model, breathed in'
    await p.result('#system=60&nuclide=Ra-226&route=ingestion&tab=risk')
    yield 'risk, ICRP 60'
    await p.result('#system=60&nuclide=Co-60&route=external')
    for tab in ('coef', 'chain', 'model'):
        await p.tab(tab)
        yield f'{tab}, external'


async def part_heard(p):
    bare, headless, twice, odd, tables, charts, titles = [], [], [], [], {}, {}, {}
    async for tab in everywhere(p):
        odd += [[tab, t] for t in await p.ev(ODD)]
        without, there, pictures = await heard(p)
        bare += [[tab, *x] for x in without]
        headless += [[tab, name, [c[1] for c in row][:3]] for name, rows in there for row in rows if len(row) > 1 and not any(c[0] in ('rowheader', 'columnheader') for c in row)]
        tables[tab], names = dict(there), [name for name, _ in there]
        twice += [[tab, n] for n in set(names) if names.count(n) > 1]
        titles[tab] = await p.ev("[...document.querySelectorAll('.dc-pane:not([hidden]) .js-plotly-plot')].map((c) => c.layout.title.text.replace(/<br>/g, ' '))")
        charts[tab] = [x for x in pictures if x[0] in titles[tab]]
    p.check('on every tab whatever is pressed, chosen, typed in or looked at has a name, of words only, and so has a column’s heading', bare, [])
    p.check('every row of a table has a heading that says which it is', headless, [])
    p.check('no two tables beside each other have the same name', twice, [])
    p.check('(there are tables on every tab but Retention)', [t for t, x in tables.items() if not x], ['retention'])
    p.check('and who sees the page sees no difference: a row’s heading looks as its other cells do', odd, [])
    p.check('a chart is one picture, called what its title says, and nothing of its insides is told', [charts['retention'], charts['model, external']], [[[t, 0] for t in titles['retention']], [['Dose rate per particle emitted, adult', 0]]])
    heads = lambda row: [c[1] for c in row if c[0] == 'rowheader']
    rows = tables['model'].get('Transfer coefficients per day', [[], []])
    p.check('a transfer is headed by where from and where to, and its numbers are under their ages', [[c[1] for c in rows[0]][-1:], [c[0] for c in rows[1]], heads(rows[1])[:1]], [['Adult'], ['rowheader'] * 2 + ['cell'] * 6, ['Blood']])
    p.check('what is compared, by all that tells one from the other', heads(tables['compare'].get('The calculations compared', [[], []])[1])[:2], ['Cs-137', 'ICRP 103'])
    p.check('and a row of the batch by its radionuclide, its form and its size', heads(tables['batch'].get('The batch’s results', [[]])[-1])[::2], ['Cs-137', '1 µm AMAD'])
    p.check('a table is called after the age it shows, and after what it is of where there are two units', [list(tables['compare, in two units at 5 years']), [t for t in tables['risk, at 1 year'] if 'tissue by tissue,' in t]],
            [['Intakes: the calculations compared', 'Intakes: equivalent dose, 5 years', 'External exposure in air, water or soil: the calculations compared', 'External exposure in air, water or soil: equivalent dose rate, 5 years'], ['Nominal detriment tissue by tissue, 1 year']])


async def part_coef(p):
    await p.open()
    await p.result(CS)
    tables, about = await p.tables('coef')
    ages = 6
    head, rows = tables['Coefficients']
    by = {r[0]: r[-ages:] for r in rows}
    e = by['Committed effective dose e (Sv/Bq)']
    shown = [r[1] for r in await p.ev(ROWS + "('#dcETable tbody tr')")]
    p.check('the CSV file has the effective dose the table shows, in full', [sci(v) for v in e], shown)
    p.check('and says what it is of', [about.get('Radionuclide', '')[:6], about.get('System', '')[:8], about.get('Link')], ['Cs-137', 'ICRP 103', 'https://kvotab.se/dose_coefficients.html' + CS])
    at = re.match(r'(\d{4}-\d\d-\d\d \d\d:\d\d) UTC, ', about.get('Calculated', ''))
    p.check('and when it was calculated: now, within minutes', at is not None and abs(calendar.timegm(time.strptime(at.group(1), '%Y-%m-%d %H:%M')) - time.time()) < 900, True)
    # What e is made of
    bars = "[...document.querySelectorAll('#dcPartsBars .dc-parts-bar')].map((b) => [...b.children].map((s) => [s.className, Number(s.style.flexGrow), s.dataset.tip]))"
    got = await p.ev(bars)
    p.check('a bar for each age, its parts all of e', [len(got), all(abs(sum(x[1] for x in b) - 1) < 1e-4 for b in got)], [6, True])
    p.check('six parts with a colour, and one grey for the others', {tuple(x[0] for x in b) for b in got}, {('s1', 's2', 's3', 's4', 's5', 's6', 's0')})
    p.check('no figure in a bar is wider than its part', await p.ev("[...document.querySelectorAll('#dcPartsBars .dc-parts-bar b')].filter((b) => b.scrollWidth > b.parentElement.clientWidth || b.getBoundingClientRect().width > b.parentElement.getBoundingClientRect().width).length"), 0)
    marrow = by['H Red marrow (Sv/Bq)']
    p.check('the red marrow’s part is its weighting factor times its dose', all(abs(b[0][1] - 0.12 * h / x) < 2e-5 and b[0][2].startswith('Red marrow') for b, h, x in zip(got, marrow, e)))
    key = await p.ev("[...document.querySelectorAll('#dcPartsKey li')].map((l) => l.textContent.trim())")
    p.check('the key names them in the bars’ order', [k.split(',')[0] == x[2].split(',')[0] for k, x in zip(key, got[0])], [True] * 7)
    said = await p.ev(r"""[...document.querySelectorAll('#dcPartsBars .dc-parts-row')].map((r) => { const b = r.querySelector('.dc-parts-bar'); return [b.getAttribute('role'), b.getAttribute('aria-label'),
      `${r.querySelector('.dc-parts-age').textContent}: ${[...b.children].map((s) => s.dataset.tip.replace(/^(.*), [^,:]*: (.*?) of e, .*$/s, '$1 $2')).join(', ')}`]; })""")
    p.check('each bar says its age and its parts in words', [x[0] == 'img' and x[1] == x[2] and x[1].count(' %') == 7 for x in said], [True] * 6)
    colours = await p.ev("[...document.querySelectorAll('#dcPartsBars .dc-parts-row:first-child .dc-parts-bar span')].map((s) => getComputedStyle(s).backgroundColor)")
    dots = await p.ev("[...document.querySelectorAll('#dcPartsKey .dc-parts-dot')].map((s) => getComputedStyle(s).backgroundColor)")
    p.check('each in a colour of its own, the key’s the same', [len(set(colours)), colours == dots], [7, True])
    phead, prows = tables['What e is made of']
    ways = {}
    for r in prows:
        ways.setdefault(r[0], []).append(r)
    sums = {w: [sum(r[3 + k] or 0 for r in l) for k in range(ages)] for w, l in ways.items()}
    p.check('the file has every part of the three ways, each way adding up to e at every age', [list(ways), all(near(s, v, 2e-5) for l in sums.values() for s, v in zip(l, e))], [['Tissue', 'Chain member', 'Source region'], True])
    p.check('and the percent beside', all(near(r[9 + k], 100 * r[3 + k] / e[k], 2e-5) for l in ways.values() for r in l for k in range(ages)), True)
    for way, word in (('member', 'Chain member'), ('region', 'Source region')):
        await p.choose('#dcPartsBy', way)
        most = max(ways[word], key=lambda r: max(r[9:15]))
        await p.until(f"({bars})[0]?.[0]?.[2].startsWith({json.dumps(most[1])})")
        now = await p.ev(bars)
        named = {r[1]: f'{r[2]} in the publications’ tables' if r[2] else None for r in ways[word]}
        tips = [x for x in await p.ev("[...document.querySelectorAll('#dcPartsKey li')].map((l) => [l.textContent.trim(), l.dataset.tip ?? null])") if not x[0].endswith(' others')]
        p.check(f'by {word.lower()}: the code of a region in the publications is with its name, in the key and in the file', [all(tip == named[n] for n, tip in tips), any(tip for _, tip in tips)], [True, way == 'region'])
        p.check(f'by {word.lower()}: the first part is the file’s largest, at every age', all(abs(b[0][1] - most[9 + k] / 100) < 2e-5 for k, b in enumerate(now)) and now[0][0][2].startswith(most[1]), True)
    await p.result(CS)
    p.check('the way last chosen is kept for the next visit', await p.settle("document.getElementById('dcPartsBy').value", 'region'), 'region')
    # The dose of an intake
    p.check('an intake has no length of stay to fill in', await p.ev("document.getElementById('dcStay').getClientRects().length"), 0)
    cols = "[...document.querySelectorAll('#dcETable thead th')].map((c) => c.innerText.replace(/\\s+/g, ' ').trim())"
    await p.type('#dcAmount', '1000')
    unit, size = suited('dose', [1000 * v for v in e])
    want = f'Dose of 1000 Bq, {unit}'
    p.check('a number typed gives the table one more column, in the unit that suits it', want in (await p.settle(f'({cols}).includes({json.dumps(want)}) && ({cols})', None, 5) or []), True)
    cells = f"(() => {{ const i = ({cols}).findIndex((t) => /^(Dose|Intake|Concentration)/.test(t)); return i < 0 ? null : [...document.querySelectorAll('#dcETable tbody tr')].map((r) => r.cells[i].innerText.trim()); }})()"
    p.check('which is e, in full, times the intake', await p.ev(cells), [figures(1000 * v / size) for v in e])
    await p.type('#dcAmount', '1,5')
    await p.choose('#dcAmountUnit', 'kBq')
    unit, size = suited('dose', [1500 * v for v in e])
    p.check('a comma is a decimal mark, and the unit is the intake’s', await p.settle(cells, [figures(1500 * v / size) for v in e]), [figures(1500 * v / size) for v in e])
    p.check('what is typed is left as it was typed', await p.ev("document.getElementById('dcAmount').value"), '1,5')
    now, _ = await p.tables('coef')
    h2, r2 = now['Coefficients']
    row = next((r for r in r2 if '1,5 kBq' in str(r[0]) or '1.5 kBq' in str(r[0])), None)
    p.check('the file has it too, in Sv', [row and row[0], row is not None and all(near(a, 1500 * v) for a, v in zip(row[-ages:], e))], ['Dose of 1,5 kBq (Sv)', True])
    await p.choose('#dcAmountWhat', 'amount')
    await p.choose('#dcAmountUnit', 'mSv')
    await p.type('#dcAmount', '1')
    unit, size = suited('activity', [1e-3 / v for v in e])
    p.check('the intake that gives a dose is the dose divided by e', [await p.settle(cells, [figures(1e-3 / v / size) for v in e]), f'Intake for 1 mSv, {unit}' in await p.ev(cols)], [[figures(1e-3 / v / size) for v in e], True])
    await p.type('#dcAmount', '12a')
    p.check('while it is typed, what is no number yet is not marked', [await p.settle(cells, None), await p.ev("document.getElementById('dcAmount').getAttribute('aria-invalid')")], [None, None])
    await p.type('#dcAmount', '12a', leave=True)
    p.check('what is no number is marked when the field is left, said, and gives no column', [await p.settle("document.getElementById('dcAmount').getAttribute('aria-invalid')", 'true'), '12a' in await p.ev("document.getElementById('dcAmountSaid').textContent"), await p.ev(cells)], ['true', True, None])
    await p.type('#dcAmount', '', leave=True)
    p.check('an empty field is no fault', await p.settle("[document.getElementById('dcAmount').getAttribute('aria-invalid'), document.getElementById('dcAmountSaid').textContent].join('|')", '|'), '|')
    # The menu
    menu = "[document.getElementById('dcCoefMenu').hidden, document.querySelector('[aria-controls=dcCoefMenu]').getAttribute('aria-expanded'), [...document.querySelectorAll('#dcCoefMenu [role=menuitem]')].indexOf(document.activeElement), document.activeElement === document.querySelector('[aria-controls=dcCoefMenu]')].join()"
    await p.ev("document.querySelector('[aria-controls=dcCoefMenu]').focus()")
    for key, want in (('ArrowDown', 'false,true,0,false'), ('ArrowDown', 'false,true,1,false'), ('End', 'false,true,3,false'), ('ArrowDown', 'false,true,0,false'), ('ArrowUp', 'false,true,3,false'), ('Home', 'false,true,0,false'), ('Escape', 'true,false,-1,true'),
                      ('Enter', 'false,true,0,false'), ('Tab', 'true,false,-1,false')):
        if key == 'Enter':
            await p.ev("document.querySelector('[aria-controls=dcCoefMenu]').focus()")
        await p.key(key)
        p.check(f'the menu by keyboard: {key}', await p.settle(menu, want), want)
    await p.press('[aria-controls=dcCoefMenu]')
    await p.until("!document.getElementById('dcCoefMenu').hidden")
    await p.key('ArrowDown')
    p.check('opened by a press, it has the arrows too', await p.settle(menu, 'false,true,0,false'), 'false,true,0,false')
    await p.press('#dcHHead')
    p.check('a press elsewhere shuts it', await p.settle("document.getElementById('dcCoefMenu').hidden", True), True)
    await p.press('[aria-controls=dcCoefMenu]')
    await p.until("!document.getElementById('dcCoefMenu').hidden")
    await p.press('[aria-controls=dcCoefMenu]')
    p.check('and so does a second press on its button', await p.settle("document.getElementById('dcCoefMenu').hidden", True), True)
    # Saved and copied
    name, data = await p.save('coef', 'xlsx')
    book = workbook(data)
    p.check('the workbook has a sheet for each table and one that says what they are of', [name.endswith('.xlsx') and 'Cs-137' in name, list(book)], [True, ['Coefficients', 'What e is made of', 'About']])
    flat = [c for r in book['Coefficients'] for c in r if isinstance(c, float)]
    p.check('its numbers are the calculation’s own, to more figures than the CSV file has', all(any(near(c, v, 6e-6) for c in flat) for v in e) and any(near(c, e[0], 6e-6) and float(f'{c:.5e}') != c for c in flat), True)
    said = {r[0]: r[1] for r in book['About']}
    when = [bool(re.match(r'\d{4}-\d\d-\d\d \d\d:\d\d UTC, ', d.pop('Calculated', ''))) for d in (said, about)]  # (the minute may have changed between the two files)
    p.check('its last sheet says of them what the CSV file does, with the link', [said == about, when, about.get('Link')], [True, [True, True], 'https://kvotab.se/dose_coefficients.html' + CS])
    look = looks(data)
    off = [(sheet, k) for sheet in ('Coefficients', 'What e is made of') for i, r in enumerate(book[sheet]) for j, v in enumerate(r) if isinstance(v, float) and look[sheet][0][k := f'{chr(65 + j)}{i + 1}'] != shown_as(v)]
    p.check('a number is shown to three figures, or with a power of ten and the page’s digits', [len(flat) > 100, off[:3]], [True, []])
    p.check('the headings and the names stay in sight, and the columns are as wide as they need', [look[x][1] for x in ('Coefficients', 'What e is made of')] + [look['Coefficients'][2][:2]], [(1, 1), (2, 1), [46, 12]])
    p.check('a text that a spreadsheet would take for a formula goes in with a blank before it', await p.ev("import(new URL('./dose_coefficients/js/ui-save.js', location.href)).then((m) => ['=1+1', '@x', '-', 'Cs-137', 5].map(m.plainText))"), [' =1+1', ' @x', ' -', 'Cs-137', 5])
    p.check('the file is said beside the button', await p.settle("document.querySelector('#pane-coef .dc-menu-said').textContent", f'Saved: {name}'), f'Saved: {name}')
    await p.press('[aria-controls=dcCoefMenu]')
    await p.press('#dcCoefMenu [data-as="copy"]')
    await p.need('window.__clip.text !== null', 'the copied tables')
    text, html = await p.ev('[window.__clip.text, window.__clip.html]')
    p.check('copied, the tables are text for a spreadsheet and tables for a document', [text.startswith('Coefficients\n'), any(near(num(c), e[0], 1e-5) for l in text.split('\n') for c in l.split('\t') if isinstance(num(c), float)), html.count('<table'), html.count('<tr>') == sum(len(r) + 1 for _, r in tables.values())], [True, True, 2, True])
    p.check('every one of them in both', [(b.split('\n')[0], len(b.split('\n')) - 2) for b in text.split('\n\n')], [(k, len(r)) for k, (_, r) in tables.items()])
    await p.press('[aria-controls=dcCoefMenu]')
    await p.press('#dcCoefMenu [data-on-click="dc:copyLink"]')
    await p.until("/^http/.test(window.__clip.text)")
    p.check('the link copied is the result’s', await p.ev('window.__clip.text'), URL + CS)
    await p.ev('window.__clip.refuse = true')
    await p.press('[aria-controls=dcCoefMenu]')
    await p.press('#dcCoefMenu [data-as="copy"]')
    refused = 'Not copied: the browser refused (Write permission denied).'
    p.check('a browser that refuses the clipboard is said to have, in its words', await p.settle("document.querySelector('#pane-coef .dc-menu-said').textContent", refused), refused)


async def part_external(p):
    await p.open()
    await p.result('#system=103&nuclide=Cs-137&route=external&form=surface')
    tables, _ = await p.tables('coef')
    head, rows = tables['Coefficients']
    bars = "[...document.querySelectorAll('#dcPartsBars .dc-parts-bar')].map((b) => [...b.children].map((s) => [s.dataset.tip.split(',')[0], Number(s.style.flexGrow)]))"
    p.check('external exposure of the nuclide alone parts by radiation', await p.ev("[...document.getElementById('dcPartsBy').options].map((o) => o.value)"), ['tissue', 'radiation'])
    await p.choose('#dcPartsBy', 'radiation')
    await p.until(f"({bars})[0].some((x) => x[0] === 'Bremsstrahlung')")
    got = await p.ev(bars)
    p.check('into photons, bremsstrahlung and electrons to the skin, all of e', [len(got), all(abs(sum(x[1] for x in b) - 1) < 1e-4 for b in got), {x[0] for b in got for x in b} <= {'Photons', 'Bremsstrahlung', 'Electrons (skin)'}], [6, True, True])
    # A stay: the dose in a concentration for some time
    cols = "[...document.querySelectorAll('#dcETable thead th')].map((c) => c.innerText.replace(/\\s+/g, ' ').trim())"
    cells = f"(() => {{ const i = ({cols}).findIndex((t) => /^(Dose in|Concentration for)/.test(t)); return i < 0 ? null : [...document.querySelectorAll('#dcETable tbody tr')].map((r) => r.cells[i].innerText.trim()); }})()"
    by = {r[0]: r[1:] for r in rows}
    values = by['Effective dose rate e (Sv/s per Bq/m2)']
    p.check('the file’s effective dose rates are those shown', [sci(v) for v in values], [r[1] for r in await p.ev(ROWS + "('#dcETable tbody tr')")])
    p.check('a stay has a field of its own there', await p.ev("!document.getElementById('dcAmountStay').hidden"))
    await p.type('#dcStay', '100')
    await p.choose('#dcStayUnit', 'hours')
    await p.type('#dcAmount', '2500')
    want = [values[k] * 2500 * 360000 for k in range(6)]
    unit, size = suited('dose', want)
    p.check('the dose of a stay is e times the concentration times its length', await p.settle(cells, [figures(v / size) for v in want]), [figures(v / size) for v in want])
    p.check('and says what of', await p.ev(f"({cols}).find((t) => /^Dose in/.test(t))"), f'Dose in 2500 Bq m−2 for 100 hours, {unit}')
    await p.type('#dcStay', '1')
    await p.choose('#dcStayUnit', 'years')
    year = [v * 2500 * 365.25 * 86400 for v in values]
    yunit, ysize = suited('dose', year)
    p.check('of a year, 365.25 days', [await p.settle(cells, [figures(v / ysize) for v in year]), await p.ev(f"({cols}).find((t) => /^Dose in/.test(t))")], [[figures(v / ysize) for v in year], f'Dose in 2500 Bq m−2 for 1 year, {yunit}'])
    await p.type('#dcStay', '100')
    await p.choose('#dcStayUnit', 'hours')
    await p.press('label:has(> input[name="dcProgeny"][value="with"])')
    p.check('with the progeny in equilibrium: by chain member', await p.settle("[...document.getElementById('dcPartsBy').options].map((o) => o.value).join()", 'tissue,member'), 'tissue,member')
    want = [v * 2500 * 360000 for v in by['Effective dose rate e with the progeny in equilibrium (Sv/s per Bq/m2)']]
    unit, size = suited('dose', want)
    p.check('and the stay’s dose is with it too', [await p.settle(cells, [figures(v / size) for v in want]), await p.ev(f"({cols}).find((t) => /^Dose in/.test(t))")], [[figures(v / size) for v in want], f'Dose in 2500 Bq m−2 for 100 hours, {unit}'])
    await p.choose('#dcPartsBy', 'member')
    await p.until(f"({bars})[0][0][0] === 'Ba-137m'")
    got = await p.ev(bars)
    p.check('nearly all of it Ba-137m’s', [got[0][0][0], got[0][0][1] > 0.95], ['Ba-137m', True])
    p.check('and all of e with the progeny', [len(got), all(abs(sum(x[1] for x in b) - 1) < 1e-4 for b in got)], [6, True])
    # The concentration that gives a dose in a stay
    word = "document.getElementById('dcStayWord').textContent"
    p.check('a dose is of a concentration for some time', await p.ev(word), 'for')
    await p.choose('#dcAmountWhat', 'amount')
    await p.choose('#dcAmountUnit', 'mSv')
    await p.type('#dcAmount', '1')
    full = by['Effective dose rate e with the progeny in equilibrium (Sv/s per Bq/m2)']
    want = [1e-3 / (v * 360000) for v in full]
    unit, size = suited('activity', want)
    p.check('and a concentration gives a dose in some time: the dose divided by e and the time', [await p.settle(cells, [figures(v / size) for v in want]), await p.ev(f"({cols}).find((t) => /^Concentration for/.test(t))"), await p.ev(word)],
            [[figures(v / size) for v in want], f'Concentration for 1 mSv in 100 hours, {unit} m−2', 'in'])
    # Another unit of time
    await p.choose('#dcRate', 'h')
    tip = "[...document.querySelectorAll('#dcPartsBars .dc-parts-bar')].map((b) => [Number(b.firstChild.style.flexGrow), b.firstChild.dataset.tip])"
    got = await p.ev(tip)
    p.check('a part’s dose rate is in the unit of time chosen', [near(num(t.split(' of e, ')[1].split()[0]), s * v * 3600, 0.06) and 'Sv h⁻¹' in t for (s, t), v in zip(got, full)], [True] * 6)
    hourly = {r[0]: r[1:] for r in (await p.tables('coef'))[0]['Coefficients'][1]}
    p.check('and so are the file’s', [near(a, 3600 * b, 1e-5) for a, b in zip(hourly['Effective dose rate e with the progeny in equilibrium (Sv/h per Bq/m2)'], full)], [True] * 6)
    await p.tab('chain')
    ct, _ = await p.tables('chain')
    h, r = ct['']
    of = lambda start, i: r[i][next(k for k, c in enumerate(h) if c.startswith(start))]
    p.check('the chain’s file has each member’s own rate and its part of e with the progeny, in that unit', [len(r), near(of('e alone, Newborn (Sv/h per Bq/m2)', 0), 3600 * values[0], 1e-5), near(of('Part of e with the progeny, Newborn (Sv/h per Bq/m2)', 0) + of('Part of e with the progeny, Newborn', 1), 3600 * full[0], 1e-5),
            of('Part of e with the progeny, Newborn', 1) < 0.96 * of('e alone, Newborn', 1)], [2, True, True, True])
    await p.tab('coef')
    await p.choose('#dcRate', 's')
    # The model of external exposure: a chart and the photon lines, no drawing to save
    await p.tab('model')
    await p.need("!!document.querySelector('#dcIntakeModel table')", 'the photon lines')
    lines = [[num(c) for c in r[:3]] for r in await p.ev(ROWS + "('#dcIntakeModel table tbody tr')")]
    mt, _ = await p.tables('model')
    file = [r for r in mt['Photon lines'][1] if r[0] == 'Reference adult' or r[0] == 'Adult']
    p.check('the photon lines are the file’s, in keV', [len(lines) > 0 and len(lines) == len(file), all(near(a[0], b[1], 1e-2) and near(a[1], b[2], 1e-2) and near(a[2], b[3], 1e-2) for a, b in zip(lines, file))], [True, True])
    p.check('and there is no drawing to save', await p.ev("[document.getElementById('dcModelDrawing').hidden, !document.querySelector('#dcDiagram svg.dc-model, #dcDiagram .node')]"), [True, True])
    chart = "(() => { const e = document.getElementById('dcPlotMono'); return [e.clientWidth, Math.round(e.querySelector('.main-svg').getBoundingClientRect().width)]; })()"
    want = [(await p.ev(chart))[0] - 120] * 2
    await p.ev("document.getElementById('dcResize').focus()")
    for _ in range(6):
        await p.key('ArrowRight')
    p.check('the chart keeps to its box when the settings are made wider', await p.settle(chart, want), want)


async def part_retention(p):
    await p.open()
    await p.result(CS + '&tab=retention')
    tables, about = await p.tables('retention')
    p.check('the curves’ file has the activity, the chain, the excretion and the dose received', list(tables), ['Activity of Cs-137', 'Chain members', 'Excretion rate', 'Dose received'])
    p.check('at the calculation’s times, ten to a decade', [round(math.log10(tables['Chain members'][1][i + 1][0] / tables['Chain members'][1][i][0]), 4) for i in (5, 30)], [0.1, 0.1])
    act = {r[0]: r for r in tables['Activity of Cs-137'][1]}
    dose = tables['Dose received'][1]
    total = dose[-1][1]
    p.check('the dose received by the end is e, whatever it is parted by', [near(sum(v for h, v in zip(tables['Dose received'][0], dose[-1]) if h.startswith(w)), total, 1e-4) for w in ('From activity in', 'From region', 'From:', 'Tissue')], [True] * 4)
    places = lambda head, start: {c[len(start):] for c in head if c.startswith(start)}
    regions, given = places(tables['Activity of Cs-137'][0], 'Region: '), places(tables['Dose received'][0], 'From region: ')
    p.check('by the regions the activity is in, and by the larger parts of the body', [len(given) > 10, given <= regions, places(tables['Dose received'][0], 'From activity in: ') & regions], [True, True, set()])
    says = "[...document.querySelectorAll('#dcAtSays > span')].map((s) => s.innerText.trim())"
    body = act[1][tables['Activity of Cs-137'][0].index('Whole body')]
    p.check('at one day the activity in the body is the curve’s', (await p.ev(says))[0], f'{figures(body)} Bq in the body')
    one = await p.ev(says)
    p.check('with a day’s urine and faeces and the part of the dose received', [len(one), one[1].endswith('Bq in 24 hours’ urine'), one[2].endswith('Bq in 24 hours’ faeces'), one[3].endswith('of the dose received')], [4, True, True, True])
    d1 = next(r for r in dose if r[0] == 1)[1] / total
    p.check('that part is the curve’s', one[3].startswith(f'{figures(100 * d1, 2)} %'), True)
    await p.type('#dcAtTime', '24')
    await p.choose('#dcAtUnit', 'hours')
    p.check('24 hours are one day', await p.settle(says, one), one)
    await p.type('#dcAtTime', '0,02')
    p.check('a minute after the intake it is all there, and the excreta are those since the intake', await p.settle(f"(({says})[0] || '') + '|' + (({says})[1] || '').replace(/^\\S+ /, '')", '1.00 Bq in the body|Bq in the urine since the intake'), '1.00 Bq in the body|Bq in the urine since the intake')
    await p.type('#dcAtTime', '51')
    await p.choose('#dcAtUnit', 'years')
    p.check('after the end of what is followed it says so', await p.until("/^beyond the 50 y/.test(document.getElementById('dcAtSays').textContent)"))
    await p.type('#dcAtTime', 'soon', leave=True)
    p.check('what is no time is marked, and said', [await p.settle("document.getElementById('dcAtTime').getAttribute('aria-invalid')", 'true'), await p.ev("document.getElementById('dcAtSays').textContent")], ['true', 'not a time after the intake'])
    # A measurement
    await p.type('#dcAtTime', '1')
    await p.choose('#dcAtUnit', 'days')
    e = total
    for M, unit, size, typed in ((500, 'Bq', 1, '500'), (2.5, 'kBq', 1e3, '2,5')):
        await p.type('#dcMeasured', typed)
        await p.choose('#dcMeasuredUnit', unit)
        intake = M * size / body
        (iu, isz), (du, ds) = suited('activity', [intake]), suited('dose', [intake * e])
        want = f'means an intake of {figures(intake / isz)} {iu} and a committed dose of {figures(intake * e / ds)} {du}'
        p.check(f'{typed} {unit} measured in the body tells of its intake and dose', await p.settle("document.getElementById('dcMeasuredSays').innerText.replace(/\\s+/g, ' ').trim()", want), want)
    await p.choose('#dcMeasuredIn', 'urine')
    urine = float(one[1].split()[0])
    got = await p.settle("document.getElementById('dcMeasuredSays').innerText.replace(/\\s+/g, ' ').trim().split(' ')[4]", figures(2500 / urine / 1e3), 5)
    p.check('measured in the urine, by a day’s urine', near(num(got), 2500 / urine / 1e3, 0.01), True)
    await p.choose('#dcRetNuclide', '1')
    at = await p.until("/^Ba-137m in the body/.test(document.querySelector('#dcRetMarks > span:last-child').innerText)")
    rose = await p.ev("document.querySelector('#dcRetMarks > span:last-child').innerText.replace(/\\s+/g, ' ')")
    pt, _ = await p.tables('retention')
    ph, pr = pt['Activity of Ba-137m']
    col = pt['Chain members'][0].index('Ba-137m')
    top = max(pr, key=lambda r: r[1])[0]
    parts = [ph.index(c) for c in ph[2:] if not c.startswith('Region: ')]
    p.check('a progeny’s curves are its own: the whole body’s is the chain’s, and the parts of the body’s add up to it', [all(near(a[1], b[col], 1e-6) for a, b in zip(pr, pt['Chain members'][1])), len(parts) > 1, all(near(r[1], sum(r[i] for i in parts), 1e-4) for r in pr if r[1] > 1e-20)], [True] * 3)
    p.check('and it is highest some time after the intake', [at, rose.split(' after the intake')[0]], [True, f'Ba-137m in the body is highest {float(f"{top * 1440:.2g}"):g} minutes'])
    p.check('for a progeny there are no excreta to measure, and the intake is still the one of what is taken in', await p.until("![...document.getElementById('dcMeasuredIn').options].some((o) => o.value === 'urine') && / of Cs-137 and /.test(document.getElementById('dcMeasuredSays').textContent)"))
    await p.choose('#dcRetNuclide', '0')
    # When: half of the dose, half of the activity
    marks = await p.ev("document.getElementById('dcRetMarks').innerText.replace(/\\s+/g, ' ')")
    days = [float(m) * {'days': 1, 'd': 1, 'y': 365.25, 'years': 365.25, 'h': 1 / 24}[u] for m, u in re.findall(r'([\d.]+) (days|years|y|d|h)\b', marks)]
    def between(rows, col, level, rising):
        i = next(k for k in range(1, len(rows)) if (rows[k][col] >= level if rising else all(r[col] < level for r in rows[k:])))
        return rows[i - 1][0], rows[i][0]
    want = [between(dose, 1, 0.5 * total, True), between(dose, 1, 0.9 * total, True)]
    a = tables['Activity of Cs-137'][1]
    want += [between(a, 1, 0.5, False), between(a, 1, 0.1, False)]
    p.check('half and nine tenths of the dose, a half and a tenth of the activity, are when the curves come there', [len(days), all(lo * 0.98 <= d <= hi * 1.02 for d, (lo, hi) in zip(days, want))], [4, True])
    # The axes
    kinds = "[document.getElementById('dcPlotRet').layout.xaxis.type, document.getElementById('dcPlotRet').layout.yaxis.type, document.getElementById('dcPlotDose').layout.xaxis.type].join()"
    p.check('the charts’ axes are logarithmic', await p.settle(kinds, 'log,log,log'), 'log,log,log')
    await p.choose('#dcRetTime', 'linear')
    await p.choose('#dcRetValues', 'linear')
    p.check('and linear when asked for', (await p.settle(kinds, 'linear,linear,linear')).startswith('linear,linear,linear'), True)
    p.check('a linear axis of values from nought to over the highest', await p.ev("['dcPlotRet', 'dcPlotExc', 'dcPlotDose'].map((id) => { const g = document.getElementById(id), top = Math.max(...g.data.flatMap((t) => t.y.filter((y) => y > 0))), [a, b] = g.layout.yaxis.range; return a === 0 && b > top && b < 1.2 * top; })"), [True] * 3)
    end = await p.ev("document.getElementById('dcPlotRet').layout.xaxis.range[1]")
    lo, hi = between(dose, 1, 0.99 * total, True)
    p.check('the linear time ends when 99 % of the dose has been received', lo <= end <= hi * 1.001, True)
    await p.goto(CS + '&tab=retention')
    await p.need('window.__done >= 1', 'the result')
    p.check('the axes are kept for the next visit', await p.settle(kinds, 'linear,linear,linear'), 'linear,linear,linear')
    p.check('the result’s address has the tab', await p.ev('location.hash'), CS + '&tab=retention')
    # Iodine inhaled: the lungs, the thyroid, and a day's urine at the end of its collection
    await p.result('#system=60&nuclide=I-131&route=inhalation&form=M%7C%7C%7C&amad=1&tab=retention')
    it, _ = await p.tables('retention')
    head, rows = it['Activity of I-131']
    r1 = next(r for r in rows if r[0] == 1)
    lungs = sum(v for h, v in zip(head, r1) if h.startswith('Region') and re.search(r'\b(BBi-\w+|bbe-\w+|AI|LN-Th)\)?$', h))
    says1 = {x.split(' Bq in ')[1]: x.split(' ')[0] for x in await p.ev(says) if ' Bq in ' in x}
    p.check('inhaled: the lungs are the sum of the regions of the chest, the thyroid its own', [says1.get('the lungs'), says1.get('the thyroid')], [figures(lungs), figures(next(v for h, v in zip(head, r1) if re.fullmatch('Region: Thyroid', h)))])
    h, x = it['Excretion rate']
    col, lam = h.index('I-131, urine'), math.log(2) / 8.02
    pts = [(r[0], r[col]) for r in x if r[0] <= 1]
    whole = sum((b[0] - a[0]) * (a[1] * math.exp(-lam * (1 - a[0])) + b[1] * math.exp(-lam * (1 - b[0]))) / 2 for a, b in zip(pts, pts[1:]))
    raw = sum((b[0] - a[0]) * (a[1] + b[1]) / 2 for a, b in zip(pts, pts[1:]))
    got = num(says1.get('24 hours’ urine', '0'))
    p.check('a day’s urine is what is left in it when it is whole', [near(got, whole, 0.01), abs(raw / whole - 1) > 0.02], [True, True])
    # Two years on there is none of it
    await p.type('#dcMeasured', '1')
    await p.choose('#dcMeasuredIn', 'body')
    await p.type('#dcAtTime', '2')
    await p.choose('#dcAtUnit', 'years')
    p.check('when nothing is left to measure it says so', [await p.settle("document.getElementById('dcMeasuredSays').textContent", 'there would be no I-131 to measure then'), (await p.ev(says))[0]], ['there would be no I-131 to measure then', '0 Bq in the body'])
    # Plutonium, which stays: in the lymph nodes of the lungs too, and its dose comes for as long as it is followed
    await p.result('#system=60&nuclide=Pu-239&route=inhalation&form=S%7C%7C%7C&amad=1&ages=adult&tab=retention')
    pt, _ = await p.tables('retention')
    head, rows = pt['Activity of Pu-239']
    r3 = next(r for r in rows if r[0] == 10000)
    chest = {re.search(r'\((\S+)\)$', h).group(1): v for h, v in zip(head, r3) if re.match(r'Region: .*\((BBi-\w+|bbe-\w+|AI|LN-Th)\)$', h)}
    await p.type('#dcAtTime', '10000')
    await p.choose('#dcAtUnit', 'days')
    d3 = next(r for r in pt['Dose received'][1] if r[0] == 10000)[1] / pt['Dose received'][1][-1][1]
    want = [f"{figures(sum(chest.values()))} Bq in the lungs", f'{figures(100 * d3, 2)} % of the dose received']
    p.check('the lungs have their lymph nodes with them, and the dose is still to come', [[await p.settle(f"({says}).filter((t) => / the lungs$| of the dose received$/.test(t)).join('|')", '|'.join(want)), chest['LN-Th'] > 0.02 * sum(chest.values()), 0.1 < d3 < 0.9]], [['|'.join(want), True, True]])
    # The mouse: over a chart whose times lie far apart, on a linear axis, pressed there, and gone
    await p.choose('#dcRetTime', 'linear')
    await p.need("document.getElementById('dcPlotRet')._fullLayout.xaxis.type === 'linear'", 'the linear axis')
    await p.ev("document.getElementById('dcPlotRet').scrollIntoView({ block: 'center', behavior: 'instant' })")
    left, y, wide = await p.place("(() => { const r = document.querySelector('#dcPlotRet .nsewdrag').getBoundingClientRect(); return [r.left, r.top + r.height / 2, r.width]; })()")
    mouse = lambda kind, x, y: p.call('Input.dispatchMouseEvent', {'type': kind, 'x': x, 'y': y, 'button': 'none' if kind == 'mouseMoved' else 'left', 'clickCount': 0 if kind == 'mouseMoved' else 1})
    on = "[!!document.querySelector('.dc-plot-tip.on'), document.querySelectorAll('#dcPlotRet .hoverlayer line').length > 0]"
    # (the time whose values are shown, and of the chart's own the nearest to the place)
    times = lambda x: f"""(() => {{ const gd = document.getElementById('dcPlotRet'), xa = gd._fullLayout.xaxis, off = (v) => Math.abs(xa.d2p(v) - {x - left});
      const all = [...new Set(gd.data.flatMap((d) => d.x.filter((_, i) => d.y[i] != null)))].filter((v) => xa.d2p(v) < xa._length + 1).sort((a, b) => off(a) - off(b));
      return gd._hoverdata && document.querySelector('.dc-plot-tip.on') ? [gd._hoverdata[0].x === all[0], off(all[0]) > 21] : null; }})()"""
    got, lines, far = [], [], []
    for share in (0.15, 0.4, 0.62, 0.86):
        x = left + share * wide
        await mouse('mouseMoved', x, y)
        got.append(await p.settle(f'({times(x)})?.[0]', True, 5))
        lines.append((await p.settle(on, [True, True], 5))[1])
        far.append((await p.ev(times(x)) or [None, None])[1])
    p.check('over a chart the mouse has the values of the nearest time there is, and the line at it, however far', [got, lines, any(far)], [[True] * 4, [True] * 4, True])
    over = await p.settle(on, [True, True], 10)
    await mouse('mousePressed', x, y)
    await mouse('mouseReleased', x, y)
    await p.frames(6)
    pressed = await p.ev(on)
    await mouse('mouseMoved', 3, 3)
    p.check('while it is there, pressed or not, and no longer', [over, pressed, await p.settle(on, [False, False], 10)], [[True, True], [True, True], [False, False]])
    # (Safari's engine is in two minds about a mouse that leaves right after a press: some of several times it does not say so)
    left = []
    for _ in range(5):
        await mouse('mouseMoved', x, y)
        await p.settle(on, [True, True], 10)
        await mouse('mousePressed', x, y)
        await p.strike({'type': 'mouseReleased', 'x': x, 'y': y, 'button': 'left', 'clickCount': 1}, {'type': 'mouseMoved', 'x': 3, 'y': 3, 'button': 'none'})
        left.append(await p.settle(on, [False, False], 5))
    p.check('nor when it leaves right after a press', left, [[False, False]] * 5)


async def part_chain(p):
    await p.open()
    await p.result(CS + '&tab=chain')
    tables, _ = await p.tables('chain')
    (mhead, members), (head, rows) = tables['Decay chain'], tables['Source regions']
    p.check('the chain’s file has the members and the source regions', list(tables), ['Decay chain', 'Source regions'])
    adults = [r[head.index('Transformations per Bq, Adult')] for r in rows]
    p.check('in the file those with most transformations in the adult come first', [len(adults) > 20, adults == sorted(adults, reverse=True)], [True, True])
    await p.tab('coef')
    coef, _ = await p.tables('coef')
    e = coef['Coefficients'][1][0][1:]
    added = lambda h, rs: [sum(r[i] for r in rs if isinstance(r[i], float)) for i, c in enumerate(h) if c.startswith('Dose from it')]
    p.check('at every age the doses from the members add up to e, and those from the regions', [len(e), all(near(a, b, 1e-4) for a, b in zip(added(mhead, members), e)), all(near(a, b, 1e-4) for a, b in zip(added(head, rows), e))], [6, True, True])
    made, summed = {}, {}
    for r in coef['What e is made of'][1]:
        made.setdefault(r[0], {})[r[1]] = r[3:9]
    for key, h, table, name in (('Chain member', mhead, members, 0), ('Source region', head, rows, 2)):
        for r in table:
            at = summed.setdefault(key, {}).setdefault(r[name], [0] * 6)
            for k, i in enumerate(i for i, c in enumerate(h) if c.startswith('Dose from it')):
                at[k] += r[i] or 0
    p.check('and are what e is made of by chain member and by source region', [[set(made[k]) == {n for n, v in summed[k].items() if any(v)}, all(near(a, b, 2e-5) for n, v in made[k].items() for a, b in zip(v, summed[k].get(n, [0] * 6)))] for k in ('Chain member', 'Source region')], [[True, True]] * 2)
    await p.tab('chain')
    shown = await p.ev(ROWS + "('#dcUTable tbody tr')")
    n_at, e_at = (await p.ev("[...document.querySelectorAll('#dcUTable thead th')].map((t) => t.innerText.trim()).map((t, i) => [t, i]).filter(([t]) => /^Transformations per Bq|^Dose/.test(t)).map(([, i]) => i)"))
    ns = [num(r[n_at]) for r in shown]
    p.check('the regions with most transformations come first', ns == sorted(ns, reverse=True) and len(ns) > 5, True)
    # Where the tables are wider than their place: words have room, and no row is a word to a line high
    tall = "Math.max(...[...document.querySelectorAll('#dcChainTable tbody tr, #dcUTable tbody tr')].map((r) => Math.round((r.offsetHeight - 6) / 16)))"
    await p.size(1000, 900)
    p.check('in a narrow window no row of words is more than three lines high', [await p.ev("(() => { const w = document.getElementById('dcChainTable').closest('.dc-table-wrap'); return w.scrollWidth > w.clientWidth; })()"), await p.ev(tall) <= 3], [True, True])
    await p.size(1280, 900)
    await p.press('#dcUTable [data-by="E"]')
    order = "[...document.querySelectorAll('#dcUTable [data-by]')].map((b) => [b.dataset.by, b.closest('th').getAttribute('aria-sort')].join(' ')).join()"
    p.check('a heading says that the table is ordered by it', await p.settle(order, 'n none,E descending'), 'n none,E descending')
    es = [num(r[e_at]) for r in await p.ev(ROWS + "('#dcUTable tbody tr')")]
    es = [v for v in es if isinstance(v, float)]
    p.check('a press on Dose puts the largest dose first', [es == sorted(es, reverse=True), es[0] > 0, await p.ev("document.activeElement.dataset.by")], [True, True, 'E'])
    adult = await p.ev("document.getElementById('dcChainAge').selectedOptions[0].textContent")
    share = await p.ev("(() => { const i = [...document.querySelectorAll('#dcChainTable thead th')].findIndex((t) => t.textContent.trim() === 'Share of e'); return [...document.querySelectorAll('#dcChainTable tbody tr')].map((r) => parseFloat(r.cells[i].textContent)); })()")
    file = sorted(((r[8], r[14]) for r in rows), reverse=True)
    p.check('the table is the adult’s, and its numbers are the file’s', [adult, len(ns), all(near(a, b[0], 0.06) for a, b in zip(ns, file)), all(near(a, b, 0.06) for a, b in zip(es, sorted((b[1] for b in file if isinstance(b[1], float)), reverse=True)))], ['Adult', len(file), True, True])
    p.check('and the members’ shares to all of it', abs(sum(share) - 100) <= 1, True)
    whole = sum(r[8] for r in rows)
    said = {(r[0], re.sub(r'\s+', ' ', r[1])): r[3] for r in shown}
    want = {(r[0], r[2] if r[1] == r[2] else f'{r[2]} {r[1]}'): percent(100 * r[8] / whole) for r in rows}
    p.check('a region is in words with its code after them, and its share is of all the transformations', [len(said), [(k, v, want.get(k)) for k, v in said.items() if want.get(k) != v]], [len(rows), []])
    p.check('a region is in words, its code beside', await p.ev("[...document.querySelectorAll('#dcUTable tbody tr')].some((r) => /^Right colon contents\\s*RC-cont$/.test(r.cells[1].innerText.replace(/\\s+/g, ' ').trim()))"))
    p.check('a member’s name leads to it on the Chart of Nuclides', await p.ev("[...document.querySelectorAll('#dcChainTable tbody tr')].map((r) => [r.cells[0].innerText.trim(), r.cells[0].querySelector('a').getAttribute('href')].join(' '))"), ['Cs-137 ./ensdf.html#Cs-137', 'Ba-137m ./ensdf.html#Ba-137m'])
    # The drawing
    await p.tab('model')
    await p.need("!!document.querySelector('#dcDiagram svg')", 'the drawing')
    name, svg = await p.save('model', 'svg')
    root = ET.fromstring(svg.decode('utf-8'))
    texts = [''.join(t.itertext()) for t in root.iter('{http://www.w3.org/2000/svg}text')]
    p.check('the drawing saved as SVG stands by itself: its own size, its font within it, nothing of the page’s left in it',
            [name.endswith('.svg'), float(root.get('width')) > 200, svg.count(b'@font-face') >= 1 and b'data:font/woff2;base64,' in svg, len(texts) > 5, re.search(rb'\sclass=|data-tip=|var\(--', svg) is None], [True] * 5)
    pname, png = await p.save('model', 'png')
    width = int.from_bytes(png[16:20], 'big')
    p.check('its colours are written as every program reads them', re.findall(rb'color\([^)]*\)|color-mix[^;"]*|light-dark[^;"]*', svg), [])
    p.check('and as a picture, twice as large', [png[:8] == b'\x89PNG\r\n\x1a\n', width], [True, round(2 * float(root.get('width')))])
    mt, _ = await p.tables('model')
    page = await p.ev(DRAWN % "document.querySelector('#dcDiagram svg')")
    alone = await p.ev("(async () => { const f = document.createElement('iframe'); f.style.cssText = 'position:absolute;width:2000px;height:2000px;left:0;top:0;visibility:hidden'; document.body.append(f); f.contentDocument.body.innerHTML = %s; const s = f.contentDocument.querySelector('svg'); s.querySelector('style').remove(); const g = s.querySelector('rect'), first = [g.getAttribute('width'), g.getAttribute('height'), f.contentWindow.getComputedStyle(g).fill]; g.remove(); const all = %s; f.remove(); return [first, all]; })()" % (json.dumps(re.sub(r'<\?xml.*?\?>', '', svg.decode('utf-8'))), DRAWN % 's'))
    p.check('every line, box and word of it is drawn as on the page, and nothing more', [len(page) > 40, len(alone[1]) - len(page), [(a, b) for a, b in zip(page, alone[1]) if a != b][:2]], [True, 0, []])
    p.check('on the ground it has there, as large as itself', alone[0], [root.get('width'), root.get('height'), await p.ev("getComputedStyle(document.getElementById('dcDiagram')).backgroundColor")])
    await p.choose('#dcModelMember', '1')
    await p.need("document.getElementById('dcModelMember').selectedOptions[0].textContent === 'Ba-137m'", 'the other member’s model')
    other, _ = await p.save('model', 'svg')
    p.check('the drawing of another member is named for it', [name, other], ['model-Cs-137-ingestion-103.svg', 'model-Cs-137-ingestion-103-Ba-137m.svg'])
    await p.choose('#dcModelMember', '0')
    p.check('the models’ tables are saved', [k for k in ('Transfer coefficients', 'Compartments', 'Intake') if k in mt], ['Transfer coefficients', 'Compartments', 'Intake'])
    words = {r[2]: r[3] for r in mt['Compartments'][1]}
    p.check('a compartment’s source region is in words beside its code', [words.get('RC-cont'), words.get('Blood'), [c for c, w in words.items() if c and not w]], ['Right colon contents', 'Blood', []])
    first = (await p.ev(ROWS + "('#dcTransfers tbody tr')"))[0]
    row = next((r for r in mt['Transfer coefficients'][1] if first[0] in [str(x) for x in r] and first[1] in [str(x) for x in r]), None)
    p.check('with the coefficients the tab shows', row is not None and near(num(first[-1]), row[-1], 0.01), True)
    count = await p.ev("[...document.querySelectorAll('#dcTransfers tbody tr:not(.group)')].length")
    p.check('all of them, the gut’s and the bladder’s too', [sum(1 for r in mt['Transfer coefficients'][1] if r[0] == 'Cs-137'), len({r[3] for r in mt['Transfer coefficients'][1]})], [count, 2])
    # Strontium, whose adult is 25 years old at the intake
    await p.type('#dcNuclide', 'Sr-90')
    await p.key('Escape')
    await p.key('Tab')
    await p.need("/^Sr-90/.test(document.getElementById('dcModelHead').innerText) && document.querySelectorAll('#dcTransfers tbody tr:not(.group)').length > 5", 'the model of strontium')
    await p.choose('#dcModelAge', '7300')
    shown = [r for r in await p.ev(ROWS + "('#dcTransfers tbody tr:not(.group)')")]
    file = {(r[1], r[2]): r[4:] for r in (await p.tables('model'))[0]['Transfer coefficients'][1] if r[0] == 'Sr-90'}
    p.check('before any calculation the chosen radionuclide’s model is there to save, the adult’s column the adult’s', [len(shown) == len(file), [(r[0], r[1]) for r in shown if (r[0], r[1]) not in file or not near(num(r[-1]), file[(r[0], r[1])][-1], 0.01)]], [True, []])
    # A long chain: the first rows, and all of them; a second isomer
    await p.result('#system=103&nuclide=Ra-226&route=ingestion&form=all&ages=adult&tab=chain')
    long = "[...document.querySelectorAll('#dcUTable tbody tr')].filter((r) => r.cells.length > 2).length"
    n = len([r for r in (await p.tables('chain'))[0]['Source regions'][1] if r[3] > 0])
    p.check('of many regions the first eighty, and how many more there are', [n > 80, await p.ev(long), await p.ev("document.querySelector('#dcUTable [data-on-click=\"dc:chainAll\"]').textContent")], [True, 80, f'Show the {n - 80} more'])
    await p.press('#dcUTable [data-on-click="dc:chainAll"]')
    p.check('which a press shows', [await p.settle(long, n), await p.ev("!document.querySelector('#dcUTable [data-on-click=\"dc:chainAll\"]')")], [n, True])
    await p.type('#dcNuclide', 'Sb-124n')
    await p.key('Escape')
    await p.key('Tab')
    href = "[...document.querySelectorAll('#dcChainTable tbody tr')].map((r) => [r.cells[0].innerText.trim(), r.cells[0].querySelector('a').getAttribute('href')].join(' ')).join('|')"
    want = 'Sb-124n ./ensdf.html#Sb-124|Sb-124m ./ensdf.html#Sb-124m|Sb-124 ./ensdf.html#Sb-124'
    p.check('a second isomer leads to its radionuclide there, which has it', await p.settle(href, want), want)


async def part_compare(p):
    await p.open()
    await p.goto('#tab=compare')
    await p.type('#dcNuclide', 'Cs-137')
    await p.key('Escape')
    await p.key('Tab')
    offers = "[...document.querySelectorAll('#dcCompareStart [data-add]')].map((b) => b.dataset.add)"
    await p.need(f"({offers}).includes('system')", 'what can be compared')
    p.check('an empty list says what the settings ask for and what goes beside it, the decay data of each release among it', [await p.ev("/Cs-137 ingested/.test(document.getElementById('dcCompareStart').innerText)"), [o.split(':')[0] for o in await p.ev(offers)]], [True, ['system', 'forms', 'routes', 'decay', 'decay', 'settings']])
    # (pressed twice, the second time while the other system's radionuclides are still on their way)
    await p.ev("(() => { const b = document.querySelector('#dcCompareStart [data-add=\"system\"]'); b.click(); b.click(); })()")
    listed = lambda n: f"document.querySelectorAll('#dcCompareTables input[type=radio]').length === {n}"
    ready = "(() => { const c = [...document.querySelectorAll('#dcCompareTables .dc-table')]; return c.length > 0 && !c.some((t) => /…/.test(t.innerText)); })()"
    await p.need(f'{listed(2)} && {ready}', 'the two calculations')
    table = "document.querySelector('#dcCompareTables .dc-table')"
    got = await p.ev(f"[...{table}.tBodies[0].rows].map((r) => [...r.cells].map((c) => c.innerText.replace(/\\s+/g, ' ').trim()))")
    heads = await p.ev(f"[...{table}.tHead.rows[0].cells].map((c) => c.innerText.trim())")
    p.check('one press sets the two systems side by side, in the columns in which they differ', [len(got), heads[:4]], [2, ['Reference', 'Radionuclide', 'System', 'Form']])
    p.check('what they share is said once over the table', await p.ev("document.querySelector('#dcCompareTables .dc-cmp-common').innerText.replace(/\\s+/g, ' ').trim()"), 'All of them: Cs-137, ingestion. Committed effective dose e, Sv per Bq; under it its ratio to the reference’s.')
    csvt, _ = await p.tables('compare')
    h, r = csvt['Effective dose']
    es = {row[1]: [row[i] for i, c in enumerate(h) if c.startswith('e, ')] for row in r}
    ratio = [row[i] for row in r for i, c in enumerate(h) if c.startswith('Ratio')]
    ref, other = r[0][1], r[1][1]
    want = [f'× {figures(b / a)}' for a, b in zip(es[ref], es[other])]
    p.check('each number has its ratio to the reference’s under it', [re.sub(r'^\S+ ', '', c) for c in got[1][-7:-1]], want)
    p.check('the file has the numbers and the ratios', [all(near(x, 1, 1e-9) for x in ratio[:6]), all(near(x, b / a, 2e-5) for x, a, b in zip(ratio[6:], es[ref], es[other]))], [True, True])
    p.check('the two are the coefficients themselves', [sci(es[ref][0]), sci(es[other][-1])], [got[0][-7].split()[0], got[1][-2].split()[0]])
    await p.choose('#dcCompareDigits', '3')
    p.check('in as many digits as asked for', [c.split()[0] for c in (await p.ev(f"[...{table}.tBodies[0].rows].map((r) => [...r.cells].map((c) => c.innerText.replace(/\\s+/g, ' ').trim()))"))[0][-7:-1]], [sci(v, 3) for v in es[ref]])
    await p.choose('#dcCompareDigits', '2')
    # Another reference
    await p.press('#dcCompareTables tbody tr:nth-child(2) input[type=radio]')
    want = [f'× {figures(a / b)}' for a, b in zip(es[ref], es[other])]
    again = f"[...{table}.tBodies[0].rows].map((r) => [...r.cells].map((c) => c.innerText.replace(/\\s+/g, ' ').trim()))"
    await p.until(f"({again})[1].slice(-7, -1).every((t) => !/×/.test(t))")
    got = await p.ev(again)
    p.check('another reference turns the ratios', [re.sub(r'^\S+ ', '', c) for c in got[0][-7:-1]], want)
    # The tissues under it, at another age
    await p.choose('#dcCompareTables h3 select', '100')
    H, R = csvt['Equivalent doses']
    marrow = next(x for x in R if x[0] == 'Red marrow' and x[1] == '3 months')
    tissue = "(() => { const t = [...document.querySelectorAll('#dcCompareTables .dc-table')][1]; const r = [...t.tBodies[0].rows].find((x) => x.cells[0].innerText.trim() === 'Red marrow'); return [...r.cells].slice(1).map((c) => c.innerText.trim().split(/\\s+/)[0]); })()"
    p.check('the tissues are at the age chosen', await p.settle(tissue, [sci(marrow[2]), sci(marrow[3])]), [sci(marrow[2]), sci(marrow[3])])
    # Another radionuclide: typed, and Add pressed with the keyboard still in its field
    await p.type('#dcNuclide', 'I-131')
    await p.need("!document.getElementById('dcCompareResult').hidden", 'the Add of the settings’ calculation')
    await p.press('#dcCompareResult')
    p.check('a radionuclide typed is added by one press, the keyboard still in its field', await p.settle(f"({again}).length", 3), 3)
    await p.need(ready, 'the third calculation')
    p.check('and the columns say what differs', 'I-131' in json.dumps(await p.ev(again)), True)
    await p.press('#dcCompareTables tbody tr:nth-child(3) .dc-x')
    p.check('a row is removed by its cross, the keyboard on the cross that took its place', [await p.settle(f"({again}).length", 2), await p.ev("document.activeElement.classList.contains('dc-x')")], [2, True])
    # External exposure apart, of a nuclide whose gamma rays are its daughter's
    await p.type('#dcNuclide', 'Cs-137')
    await p.key('Escape')
    await p.key('Tab')
    await p.press('label:has(> input[name="dcRoute"][value="external"])')
    await p.need("!document.getElementById('dcCompareResult').hidden && /external|air|ground|water|soil/i.test(document.getElementById('dcCompareResult').innerText)", 'the Add of external exposure')
    await p.press('#dcCompareResult')
    p.check('external exposure stands in tables of its own', await p.settle("[...document.querySelectorAll('#dcCompareTables > h3.dc-h3:not(.dc-cmp-h)')].map((x) => x.firstChild.data).join('|')", 'Intakes|External exposure in air, water or soil'), 'Intakes|External exposure in air, water or soil')
    await p.need(f'{listed(3)} && {ready}', 'the external exposure')
    await p.press('[aria-controls="dcCompareAdd"]')
    heads = "[...document.querySelectorAll('#dcCompareAdd .dc-menu-head')].map((x) => x.textContent)"
    p.check('Add has what goes beside each table’s reference', await p.settle(heads, ['Intakes, beside the reference:', 'External exposure in air, water or soil, beside the reference:']), ['Intakes, beside the reference:', 'External exposure in air, water or soil, beside the reference:'])
    await p.press('#dcCompareAdd [data-per="m3"][data-add="system"]')
    marked = "[...document.querySelectorAll('#dcCompareTables input[type=radio]:checked')].map((i) => [i.name, [...i.closest('tbody').rows].indexOf(i.closest('tr'))].join(' ')).join()"
    p.check('the other system’s goes to its table', await p.settle("[...document.querySelectorAll('#dcCompareTables tbody')].map((b) => b.querySelectorAll('input[type=radio]').length).filter(Boolean).join()", '2,2'), '2,2')
    await p.need(f'{listed(4)} && {ready}', 'the other system’s external exposure')
    was = await p.ev(marked)
    await p.press('#dcCompareTables tr:nth-child(2) input[name="dcCompareRefm3"]')
    p.check('each table keeps a reference of its own', [was, await p.settle(marked, 'dcCompareRef 1,dcCompareRefm3 1')], ['dcCompareRef 1,dcCompareRefm3 0', 'dcCompareRef 1,dcCompareRefm3 1'])
    ground = lambda t: [row[i] for row in t['Effective dose, external'][1] for i, c in enumerate(t['Effective dose, external'][0]) if c.startswith('e, ') and isinstance(row[i], float)]
    alone, _ = await p.tables('compare')
    await p.choose('#dcCompareWith', 'with')
    both, _ = await p.tables('compare')
    p.check('external exposure with the progeny in equilibrium, where that is chosen', [len(ground(both)) > 6 and all(b > 50 * a for a, b in zip(ground(alone), ground(both))), alone['Effective dose, intakes'] == both['Effective dose, intakes']], [True, True])
    await p.choose('#dcCompareWith', 'alone')
    name, data = await p.save('compare', 'xlsx')
    p.check('and in the workbook in sheets of their own', [k for k in workbook(data) if k != 'About'], ['Effective dose, intakes', 'Equivalent doses, intakes', 'Effective dose, external', 'Equivalent doses, external'])
    # A name says what it does to the keyboard as to the mouse; it opens the calculation, and the list stays
    words, first = "document.querySelector('.dc-tip.on')?.textContent ?? null", "document.querySelector('#dcCompareTables tbody tr:first-child a')"
    for held in (0, ALT):   # (Safari's Tab key stops at links or passes them by as the Mac is set, and with Option the other way)
        await p.ev("document.querySelector('#dcCompareTables tbody tr:first-child input').focus()")
        await p.key('Tab', held)
        got = [await p.ev(f'document.activeElement === {first}'), await p.ev(words)]
        if got[0] is True:
            break
    await p.key('Tab', held)
    p.check('the keyboard on a name has its words, and takes them away again', got + [await p.ev(words)], [True, await p.ev(f"{first}.getAttribute('data-tip')"), None])
    done = await p.ev('window.__done')
    href = await p.ev(f"{table}.tBodies[0].rows[0].cells[1].querySelector('a').getAttribute('href')")
    await p.press('#dcCompareTables tbody tr:first-child a')
    await p.need(f"window.__done > {done} && !document.getElementById('pane-coef').hidden", 'the calculation of the row')
    p.check('a name opens that calculation', [await p.ev('location.hash'), await p.ev("document.getElementById('dcHeadline').innerText.slice(0, 6)")], [href, 'Cs-137'])
    p.check('and leaves none of its words behind', await p.settle(words, None, 5), None)
    await p.tab('compare')
    p.check('and the list is still there', await p.ev("document.querySelectorAll('#dcCompareTables input[type=radio]').length"), 4)
    await p.press('[data-on-click="dc:compareClear"]')
    p.check('cleared, it begins again', await p.settle("document.querySelectorAll('#dcCompareTables table').length + '|' + document.getElementById('dcCompareTools').hidden + '|' + !document.getElementById('dcCompareStart').hidden", '0|true|true'), '0|true|true')
    # What the page has as its result is not calculated again
    was = await p.ev('window.__asked')
    await p.press('label:has(> input[name="dcRoute"][value="ingestion"])')
    await p.need("/Cs-137 ingested/.test(document.getElementById('dcCompareStart').innerText)", 'the settings’ calculation in words')
    await p.press('#dcCompareStart [data-add="settings"]')
    p.check('the page’s result is taken into the list as it is', [await p.settle(f"({again})[0]?.slice(-7, -1).join()", ','.join(sci(v) for v in es[ref])), await p.ev('window.__asked') - was], [','.join(sci(v) for v in es[ref]), 0])
    await p.press('[data-on-click="dc:compareClear"]')
    # The form nearest to it in the other system, by what of it an adult absorbs: trivalent chromium, 1 %, where the other form's is 10 %
    await p.type('#dcNuclide', 'Cr-51')
    await p.key('Escape')
    await p.key('Tab')
    await p.need("[...document.getElementById('dcForm').options].some((o) => o.value === 'CrIII')", 'the forms of chromium')
    await p.choose('#dcForm', 'CrIII')
    await p.need("/Cr-51 ingested · Trivalent/.test(document.getElementById('dcCompareStart').innerText)", 'trivalent chromium')
    await p.press('#dcCompareStart [data-add="system"]')
    p.check('beside a form the other system’s nearest', await p.settle(f"({again}).map((r) => r[3]).join('|')", 'Trivalent state Cr(III) (adult fA 0.01)|f1 = 0.01'), 'Trivalent state Cr(III) (adult fA 0.01)|f1 = 0.01')
    await p.press('[data-on-click="dc:compareClear"]')
    # Inhaled, by its type: of the three there the one in the middle
    await p.press('label:has(> input[name="dcRoute"][value="inhalation"])')
    await p.need("[...document.getElementById('dcForm').options].some((o) => o.value === 'S')", 'the types of chromium')
    await p.choose('#dcForm', 'M')
    await p.need("/Cr-51 inhaled · Type M/.test(document.getElementById('dcCompareStart').innerText)", 'chromium of Type M')
    await p.press('#dcCompareStart [data-add="system"]')
    p.check('and inhaled the one of its type', await p.settle(f"({again}).map((r) => r[3]).join('|')", 'Type M|Type M, f1 = 0.1'), 'Type M|Type M, f1 = 0.1')
    await p.press('[data-on-click="dc:compareClear"]')
    # Many at once, and stopped
    await p.type('#dcNuclide', 'U-238')
    await p.key('Escape')
    await p.key('Tab')
    await p.need(f"/U-238 inhaled/.test(document.getElementById('dcCompareStart').innerText) && ({offers}).includes('forms')", 'the other forms of uranium')
    p.check('the other aerosol sizes are those it has not', await p.ev("document.querySelector('#dcCompareStart [data-add=\"sizes\"]').textContent"), 'with an aerosol of 0.3, 3, 5, 10 and 20 µm')
    # (three calculations come through, all of the first row's; the others are asked for and not done)
    await p.ev('window.__hold(3)')
    await p.press('#dcCompareStart [data-add="forms"]')
    # Of each row how many of its ages have a value, wait for one, and will have none; or what it says instead
    rows = f"[...{table}.tBodies[0].rows].map((r) => {{ const c = [...r.cells], n = (t) => c.filter((x) => x.textContent === t).length; return c.some((x) => x.colSpan > 1) ? c.find((x) => x.colSpan > 1).textContent : [r.querySelectorAll('.dc-cmp-v').length, n('…'), n('–')].join(' '); }})"
    half = await p.until(f"(() => {{ const r = {rows}; return r.length > 3 && r[0] === '3 3 0' && r.slice(1).every((x) => x === '0 6 0'); }})()")
    n = await p.ev(f'({rows}).length')
    p.check('a list as it is calculated: the values there are, and … where one is waited for', [half, await p.ev("document.getElementById('dcCompareStop').hidden")], [True, False])
    await p.press('#dcCompareStop')
    stopped = ['3 0 3'] + ['Stopped before it was calculated.'] * (n - 1)
    p.check('Stop ends it and goes; what was calculated stays, and a row without a result says so', [await p.settle(rows, stopped), await p.settle("document.getElementById('dcCompareStop').hidden", True)], [stopped, True])
    await p.ev('window.__hold(Infinity)')
    # A form's name, which says what is of its type, cut short on the button; and what the other system has not
    at = await p.ev(f"({again}).findIndex((r) => r.some((c) => /^Type F: uranium hexafluoride/.test(c))) + 1")
    await p.press(f'#dcCompareTables tbody tr:nth-child({at}) .dc-x')
    await p.choose('#dcForm', 'F')
    p.check('the button that adds a form has its name in short', [at > 1, await p.settle("document.getElementById('dcCompareResult').innerText.trim()", 'Add U-238 inhaled · Type F, 1 µm, ICRP 103')], [True, 'Add U-238 inhaled · Type F, 1 µm, ICRP 103'])
    await p.press('[data-on-click="dc:compareClear"]')
    await p.type('#dcNuclide', 'Cs-121')
    await p.key('Escape')
    await p.key('Tab')
    await p.need("/Cs-121/.test(document.getElementById('dcCompareStart').innerText)", 'a radionuclide of one system')
    await p.press('#dcCompareStart [data-add="system"]')
    p.check('what the other system has not is said, and the rest is in the list', [await p.settle("document.getElementById('dcCompareSaid').textContent", 'Not added: Cs-121 is not in the ICRP 60 system.'), await p.settle(f'({again}).length', 1)], ['Not added: Cs-121 is not in the ICRP 60 system.', 1])


async def part_batch(p):
    await p.open()
    await p.goto('#tab=batch')
    title = await p.ev('document.title')
    await p.need("/radionuclide/.test(document.getElementById('dcBatchParsed').textContent)", 'the batch’s form')
    await p.type('#dcBatchText', 'Tc-101, Cs-137, I-131, K-40, Pu-239, Tc-99, H-3')
    await p.need("/^7 radionuclides/.test(document.getElementById('dcBatchParsed').textContent)", 'the radionuclides read')
    rows, last = ROWS + "('#dcBatchTable tbody tr')", '#dcBatchTable [data-by="e|7300"]'
    # Six calculations come through, the first row's; the others wait
    await p.ev('window.__hold(6)')
    await p.press('#dcBatchRun')
    whole = "[...document.querySelectorAll('#dcBatchTable tbody tr')].map((r) => [...r.cells].slice(3, 9).map((c) => (c.textContent === '…' ? '…' : Number(c.textContent) > 0 ? '1' : c.textContent)).join(''))"
    n = await p.ev("document.querySelectorAll('#dcBatchTable tbody tr').length")
    want = ['111111'] + ['…' * 6] * (n - 1)
    p.check('as it is calculated the values there are stand in the table, and … where one is waited for', [n > 7, await p.settle(whole, want)], [True, want])
    p.check('and the title of the browser’s tab says how far it has come', await p.settle('document.title', f'{100 // n} % · {title}'), f'{100 // n} % · {title}')
    # A press that is held while a result comes: the heading stands until it ends, and it sorts
    await p.ev(f"document.querySelector({json.dumps(last)}).scrollIntoView({{ block: 'center', inline: 'center', behavior: 'instant' }})")
    await p.frames(2)
    head = f"(() => {{ const b = document.querySelector({json.dumps(last)}), r = b.getBoundingClientRect(); window.__head = b; return [r.left + r.width / 2, r.top + r.height / 2]; }})()"
    mouse = lambda kind, at: p.call('Input.dispatchMouseEvent', {'type': kind, 'x': at[0], 'y': at[1], 'button': 'left', 'clickCount': 1})
    at = await p.ev(head)
    await mouse('mousePressed', at)
    await p.ev('window.__go(1)')
    more = f'{700 // (6 * n)} % · {title}'
    came = await p.settle('document.title', more)
    await p.ev('new Promise((r) => setTimeout(r, 650))')  # (the page draws the table 300 ms after a result: this is asked for later, and comes later)
    p.check('a heading pressed as a result comes stays under the press', [came, await p.ev('window.__head.isConnected')], [more, True])
    await mouse('mouseReleased', at)
    sort = "[...document.querySelectorAll('#dcBatchTable .dc-sort')].filter((b) => b.closest('th').getAttribute('aria-sort') !== 'none').map((b) => [b.dataset.by, b.closest('th').getAttribute('aria-sort')].join(' ')).join()"
    p.check('and sorts when it ends', await p.settle(sort, 'e|7300 descending'), 'e|7300 descending')
    p.check('the result that came is in the table then', await p.settle(f"({whole}).join('').replace(/[^1]/g, '').length", 7), 7)
    # Where there is no value yet a row is last, whichever way it is sorted
    first = await p.ev(f'({whole})[0]')
    await p.press(last)
    p.check('rows without a value are last, largest first and smallest first', [first, await p.settle(sort, 'e|7300 ascending'), await p.ev(f'({whole})[0]')], ['111111', 'e|7300 ascending', '111111'])
    await p.press(last)
    # Stopped
    await p.press('#dcBatchStop')
    p.check('stopped, it keeps what it has and says so', [await p.settle("document.getElementById('dcBatchProgressText').textContent.replace(/, in .*?:/, ':')", f'Stopped after 7 of {6 * n} calculations: the table holds what was done.'), await p.ev(whole), await p.settle('document.title', title)],
            [f'Stopped after 7 of {6 * n} calculations: the table holds what was done.', ['111111', '1–––––'] + ['–' * 6] * (n - 2), title])
    # The whole of it, a heading pressed as it ends, while the page is looked away from
    await p.ev("window.__hold(0); Object.defineProperty(document, 'hidden', { value: true, configurable: true })")
    await p.press('#dcBatchRun')
    await p.need(f"({whole}).every((r) => r === '{'…' * 6}')", 'the table of what is asked for')
    await p.ev(f"document.querySelector({json.dumps(last)}).scrollIntoView({{ block: 'center', inline: 'center', behavior: 'instant' }})")
    await p.frames(2)
    at = await p.ev(head)
    await mouse('mousePressed', at)
    await p.ev('window.__go(); window.__hold(Infinity)')
    p.check('a batch that ends out of sight says so in the title of the browser’s tab', await p.settle('document.title', f'Done · {title}'), f'Done · {title}')
    p.check('a heading pressed as it ends stays under the press too', [await p.settle("document.getElementById('dcBatchStop').hidden", True), await p.ev('window.__head.isConnected')], [True, True])
    await mouse('mouseReleased', at)
    p.check('and sorts, all of it there', [await p.settle(sort, 'e|7300 descending'), await p.settle(f"({whole}).every((r) => r === '111111')", True)], ['e|7300 descending', True])
    for way in ('e|7300 ascending', ''):
        await p.press(last)
        await p.settle(sort, way)
    await p.ev("Object.defineProperty(document, 'hidden', { value: false, configurable: true }); document.dispatchEvent(new Event('visibilitychange'))")
    p.check('until the page is looked at again', await p.ev('document.title'), title)
    first = await p.ev(rows)
    # Sorted by the adult's e, and by the names
    heads = await p.ev("[...document.querySelectorAll('#dcBatchTable thead .dc-sort')].map((b) => b.innerText.trim())")
    order = lambda r: [num(x[-2]) for x in r]  # the adult's, before the note
    for what, way, want in (('largest first', 'e|7300 descending', lambda v: sorted(v, reverse=True)), ('then the smallest', 'e|7300 ascending', sorted), ('then as calculated', '', None)):
        await p.press(last)
        said = await p.settle(sort, way)
        now = await p.ev(rows)
        p.check(f'a heading sorts: {what}, which it says, the keyboard still on it', [said, len(set(order(first))) > 5 and order(now) == want(order(first)) and order(now) != order(first) if want else now == first, await p.ev('document.activeElement.dataset.by')], [way, True, 'e|7300'])
    names = "[...new Set([...document.querySelectorAll('#dcBatchTable tbody tr')].map((r) => r.cells[0].innerText.trim()))].join()"
    for key, want in (('Enter', 'Cs-137,H-3,I-131,K-40,Pu-239,Tc-99,Tc-101'), ('Enter', 'Tc-101,Tc-99,Pu-239,K-40,I-131,H-3,Cs-137')):
        await p.ev("""document.querySelector('#dcBatchTable [data-by="nuclide"]').focus()""")
        await p.key(key)
        p.check(f'by the name it begins with A, and mass numbers go by their size: {want[:6]}', await p.settle(names, want), want)
    await p.key('Enter')
    p.check('every column has such a heading but the ones that only name', [len(heads) >= 7, await p.settle(names, ','.join(dict.fromkeys(r[0] for r in first)))], [True, ','.join(dict.fromkeys(r[0] for r in first))])
    # In a window lower than the table its headings stay
    await p.size(1280, 480)
    top = "(() => { const w = document.getElementById('dcBatchTable').closest('.dc-table-wrap'); w.scrollTop = 80; const a = w.getBoundingClientRect(), b = w.querySelector('thead').getBoundingClientRect(), c = w.querySelector('tbody tr').getBoundingClientRect(); return [w.scrollTop > 40, Math.abs(b.top - a.top) <= 1, c.top < a.top]; })()"
    p.check('the headings stay as the table is scrolled', await p.settle(top, [True, True, True]), [True, True, True])
    await p.size(1280, 900)
    # Found
    await p.type('#dcBatchFind', 'cs137')
    p.check('Find in the table takes a name as it is typed', await p.settle(names, 'Cs-137'), 'Cs-137')
    n = len(await p.ev(rows))
    p.check('and says how many of the rows there are', await p.ev("document.getElementById('dcBatchRows').textContent"), f'{n} of {len(first)} rows')
    _, data = await p.save('batch', 'csv')
    lines = list(csv.reader(io.StringIO(data.decode('utf-8-sig'))))
    p.check('the file has the rows found and shown, under one row of headings', [lines[0][:5], [l[2:5] + [sci(float(v)) for v in l[5:11]] for l in lines[1:]]], [['System', 'Route', 'Nuclide', 'Half-life', 'Form'], [r[:9] for r in await p.ev(rows)]])
    p.check('and the line beside the button says so', await p.until(f"/\\({n} of {len(first)} rows/.test(document.querySelector('#pane-batch .dc-menu-said').textContent)"))
    await p.choose('#dcBatchDigits', '3')
    name, data = await p.save('batch', 'xlsx')
    book, look = workbook(data), looks(data)
    p.check('the workbook has the same rows and the settings they were calculated with', [name, list(book), [[c for c in r[:5]] for r in book['Results'][1:]], all(near(a, b, 6e-6) for r, l in zip(book['Results'][1:], lines[1:]) for a, b in zip(r[5:11], map(float, l[5:11])))],
            ['dose-batch-icrp103-ingestion.xlsx', ['Results', 'Settings'], [l[:5] for l in lines[1:]], True])
    kept = {r[0]: r[1] for r in book['Settings']}
    p.check('and which rows they are', [kept.get('Route'), kept.get('Calculations'), kept.get('Rows'), kept.get('System', '')[:8]], ['ingestion', f'{6 * len(first)} of {6 * len(first)}', f'{n} of {len(first)} rows: those with “cs137”', 'ICRP 103'])
    p.check('every number in it with a power of ten and the table’s digits, under headings and beside names that stay', [{look['Results'][0][f'{chr(65 + k)}{i}'] for i in range(2, n + 2) for k in range(5, 11)}, look['Results'][1]], [{'0.00E+00'}, (3, 1)])
    p.check('as the table has them', [x[3:9] for x in await p.ev(rows)], [[sci(float(v), 3) for v in l[5:11]] for l in lines[1:]])
    await p.choose('#dcBatchDigits', '2')
    await p.type('#dcBatchFind', 'insoluble cs137')
    p.check('several words must all be in the row', [await p.settle(f'({rows}).length', 1), 'nsoluble' in (await p.ev(rows))[0][2]], [1, True])
    await p.type('#dcBatchFind', 'plutonium nowhere')
    p.check('nothing found is said, and leaves no row', await p.settle("document.querySelector('#dcBatchTable tbody').innerText.trim()", 'No row has “plutonium nowhere”.'), 'No row has “plutonium nowhere”.')
    await p.type('#dcBatchFind', '')
    p.check('an empty box has them all again', await p.settle(f'({rows}).length', len(first)), len(first))
    # A name opens the row's own calculation
    e = next(r for r in first[1:] if r[0] == first[0][0])  # its other form
    await p.press(f'#dcBatchTable tbody tr:nth-child({first.index(e) + 1}) a')
    await p.need("window.__done >= 1 && !document.getElementById('pane-coef').hidden", 'the row’s own calculation')
    p.check('a name opens the row’s own calculation, whose e is the row’s', [(await p.ev("document.getElementById('dcHeadline').innerText"))[:len(e[0])], [r[1] for r in await p.ev(ROWS + "('#dcETable tbody tr')")]], [e[0], e[3:9]])
    await p.tab('batch')
    p.check('and the batch is still on its tab', len(await p.ev(rows)), len(first))


async def part_radon(p):
    await p.open()
    await p.goto('')
    await p.ev('window.__hold(3)')
    await p.tab('radon')
    ids = ['dcRadonFp', 'dcRadonFpn', 'dcRadonF', 'dcRadonC', 'dcRadonHours']
    fields = f"{json.dumps(ids)}.map((i) => document.getElementById(i).value)"
    ready = "!document.getElementById('dcRadonSave').hidden"
    p.check('the fields have the publication’s values before any dose is there', [await p.settle(f'({fields}).every(Boolean)', True), await p.ev(ready)], [True, False])
    usual = await p.ev(fields)
    await p.type('#dcRadonFp', '0,3')
    await p.ev('window.__go(); window.__hold(Infinity)')
    await p.need(ready, 'the doses of radon at home')

    async def result():
        t, about = await p.tables('radon')
        (h, rows), (mh, modes) = t['Dose per exposure'], t['By aerosol mode']
        fp, fpn, F, C, hours = [float(about[k]) for k in ('Unattached fraction fp', 'Nucleation share of the attached, fpn', 'Equilibrium factor F', 'Radon concentration, Bq/m3', 'Hours a year at home')]
        year, gas = h.index('Dose of a year, mSv'), h.index('Gas and progeny, mSv per Bq h/m3 of gas')
        return [fp, fpn, F, C, hours], all(near(r[4], fp * r[1] + (1 - fp) * (fpn * r[2] + (1 - fpn) * r[3]), 1e-4) for r in modes), all(near(r[year], r[gas] * C * hours, 1e-4) for r in rows), rows

    used, *_ = await result()
    p.check('what is typed while they are calculated stays, and is in use', [used, await p.ev(fields)], [[0.3] + [float(x) for x in usual[1:]], ['0,3'] + usual[1:]])
    await p.press('[data-on-click="dc:radonDefaults"]')
    await p.settle(fields, usual)
    used, mixed, dose, was = await result()
    p.check('the publication’s values put back are those in use', used, [float(x) for x in usual])
    p.check('the progeny’s dose is its aerosol modes’ by their shares, and a year’s the dose per exposure times the gas and the hours', [mixed, dose], [True, True])
    table = "document.getElementById('dcRadonResults')?.innerText ?? document.getElementById('pane-radon').innerText"
    before = await p.ev(table)
    await p.type('#dcRadonFp', '0,2')
    await p.until(f'({table}) !== {json.dumps(before)}')
    used, mixed, dose, now = await result()
    p.check('a number typed is in use at once, a comma its decimal mark', [used[0], mixed, dose, now != was, await p.ev("document.getElementById('dcRadonFp').value")], [0.2, True, True, True, '0,2'])
    await p.type('#dcRadonFp', '2')
    p.check('while it is typed, what the field cannot have is not marked', [await p.settle("document.getElementById('dcRadonFp').value", '2'), await p.ev("document.getElementById('dcRadonFp').getAttribute('aria-invalid')")], ['2', None])
    await p.type('#dcRadonFp', '2', leave=True)
    p.check('one outside the field’s limits is marked when it is left, and the last one stays in use, which is said', [await p.settle("document.getElementById('dcRadonFp').getAttribute('aria-invalid')", 'true'), await p.ev("document.getElementById('dcRadonSaid').textContent"), (await result())[0][0]],
            ['true', 'Unattached fraction fp: “2” is not a number from 0 to 1. The results are for 0.2.', 0.2])
    await p.type('#dcRadonFp', '0,2')
    await p.key('ArrowUp')
    p.check('the up arrow steps it', [await p.settle("document.getElementById('dcRadonFp').value", '0.21'), (await result())[0][0]], ['0.21', 0.21])
    # The equilibrium factor goes by 0.05 between 0.01 and 1
    await p.type('#dcRadonF', '0,42')
    await p.frames(2)
    said, went, new = await p.ev(table), [], []
    for typed, keys in ((None, ('ArrowUp', 'ArrowDown', 'ArrowDown')), ('0,43', ('ArrowDown',)), ('0,98', ('ArrowUp', 'ArrowUp')), ('0,03', ('ArrowDown', 'ArrowDown'))):
        if typed:
            await p.type('#dcRadonF', typed)
        for key in keys:
            await p.key(key)
            await p.frames(2)
            went.append(await p.ev("document.getElementById('dcRadonF').value"))
            new.append(await p.ev(table) != said)
    p.check('from a number between two steps to the next of them, and never past the field’s limits', went, ['0.45', '0.4', '0.35', '0.4', '1', '1', '0.01', '0.01'])
    p.check('what a step makes of the number is in use at once', new, [True] * 8)
    await p.type('#dcRadonHours', '5000')
    await p.type('#dcRadonC', '150')
    p.check('a year’s dose is of the hours and the concentration typed', [await p.until(f"/Year at 150 Bq/.test({table}) && /5000 h/.test({table})"), (await result())[:3]], [True, ([0.21, used[1], 0.01, 150, 5000], True, True)])
    await p.type('#dcRadonFp', '2', leave=True)
    await p.settle("document.getElementById('dcRadonFp').getAttribute('aria-invalid')", 'true')
    await p.press('[data-on-click="dc:radonDefaults"]')
    p.check('and the publication’s values are a press away', [await p.settle(fields, usual), await p.ev("document.getElementById('dcRadonFp').getAttribute('aria-invalid')"), (await result())[0]], [usual, None, [float(x) for x in usual]])
    # What is typed is the gas's: there again after the other gas, and whichever decay data are chosen (none of them calculated here)
    await p.type('#dcRadonF', '0,55')
    await p.type('#dcRadonC', '120')
    await p.ev('window.__hold(0)')
    await p.press('label:has(> input[name="dcRadonKind"][value="thoron"])')
    p.check('thoron has the publication’s values for it at once', await p.settle(f"({fields}).filter((v, i) => i !== 2)", ['0.02', '0.14', '1', '7000']), ['0.02', '0.14', '1', '7000'])
    await p.type('#dcRadonFp', '0,05')
    await p.type('#dcRadonHours', '6500')
    await p.press('label:has(> input[name="dcRadonKind"][value="radon"])')
    mine = ['0.1', '0.2', '0.55', '120', '6500']
    p.check('and radon again what was typed for it, with the hours as they are now', [await p.settle(fields, mine), (await result())[0]], [mine, [float(x) for x in mine]])
    await p.choose('#dcRadonDecay', 'ensdf:261207')
    await p.settle(ready, False)
    p.check('other decay data leave what is typed as it is', await p.ev(fields), mine)
    await p.choose('#dcRadonDecay', '')
    await p.need(ready, 'the doses of the first decay data')
    await p.press('label:has(> input[name="dcRadonKind"][value="thoron"])')
    p.check('and so does the way back', [await p.settle("document.getElementById('dcRadonFp').value", '0.05'), (await p.ev(fields))[4]], ['0.05', '6500'])
    await p.press('label:has(> input[name="dcRadonKind"][value="radon"])')
    await p.ev('window.__go(); window.__hold(Infinity)')
    # Hours that are no number, and the other gas: the field has those in use again
    await p.type('#dcRadonHours', '6000')
    await p.type('#dcRadonHours', 'all', leave=True)
    await p.settle("document.getElementById('dcRadonHours').getAttribute('aria-invalid')", 'true')
    await p.press('label:has(> input[name="dcRadonKind"][value="thoron"])')
    p.check('with thoron the hours are those in use, and what was no number is gone', [await p.settle("document.getElementById('dcRadonHours').value", '6000'), await p.ev("document.getElementById('dcRadonHours').getAttribute('aria-invalid')"), await p.until("/Year at 1 Bq/.test(document.getElementById('pane-radon').innerText) && /6000 h/.test(document.getElementById('pane-radon').innerText)")], ['6000', None, True])


async def part_links(p):
    await p.open()
    frag = CS + '&ages=1y+adult&cutoff=0&rtol=1e-8&tab=chain'
    await p.result(frag)
    got = await p.ev("[[...document.querySelectorAll('#dcAges input:checked')].map((i) => i.value).join(), document.getElementById('dcCutoff').value, document.getElementById('dcRtol').value, document.getElementById('dcNuclide').value, document.querySelector('.dc-tabs .active').dataset.tab, location.hash]")
    p.check('an address has its choices in the settings, its result and its tab', got, ['365,7300', '0', '1e-8', 'Cs-137', 'chain', frag])
    await p.tab('coef')
    p.check('and the ages asked for only', [r[0] for r in await p.ev(ROWS + "('#dcETable tbody tr')")], ['1 year', 'Adult'])
    await p.ev(f"location.hash = '{CS}'")
    p.check('a link followed in the page is calculated there, what it leaves out as usual', [await p.settle('window.__done', 2), await p.ev("[...document.querySelectorAll('#dcAges input:checked')].length"), await p.ev("document.getElementById('dcCutoff').value + document.getElementById('dcRtol').value"), await p.settle("document.querySelectorAll('#dcETable tbody tr').length", 6)], [2, 6, '1e-41e-6', 6])
    await p.ev("location.hash = '#system=103&nuclide=U-238&route=ingestion&form=' + 'soluble'; setTimeout(() => { location.hash = '#system=60&nuclide=K-40&route=injection&form=all'; }, 60)")
    p.check('of two links one after the other the last is what there is in the end', [await p.settle("document.getElementById('dcStatus').classList.contains('ok') && document.getElementById('dcHeadline').innerText.slice(0, 4)", 'K-40'), (await p.ev('location.hash'))[:26]], ['K-40', '#system=60&nuclide=K-40&rou'[:26]])
    await p.ev("window.__hold(0); location.hash = '#system=103&nuclide=Sr-90&route=ingestion&form=soluble'")
    await p.need("/^Calculating Sr-90/.test(document.getElementById('dcStatus').textContent)", 'the calculation of the first link')
    await p.ev("window.__hold(Infinity); location.hash = '#system=103&nuclide=Co-60&route=ingestion&form=soluble'")
    p.check('a link followed while another’s is calculated: that one gives way', await p.settle("document.getElementById('dcStatus').classList.contains('ok') && document.getElementById('dcHeadline').innerText.slice(0, 5)", 'Co-60'), 'Co-60')
    await p.ev("location.hash = '#help-103'")
    p.check('and one to a place of the Help opens the Help', await p.settle("document.querySelector('.dc-tabs .active').dataset.tab", 'help'), 'help')
    await p.goto('#system=103&nuclide=Xx-1&route=ingestion&form=soluble')
    p.check('an address of a radionuclide there is not has it in its field, said to be none', [await p.until("document.getElementById('dcNuclide').value === 'Xx-1' && /^Not a radionuclide/.test(document.getElementById('dcNuclideNote').textContent)"), await p.ev("document.getElementById('dcRun').disabled"), await p.ev('window.__done')], [True, True, 0])
    await p.goto('#tab=radon')
    p.check('one of a tab alone calculates nothing of the settings’', [await p.ev("document.querySelector('.dc-tabs .active').dataset.tab"), await p.ev('window.__done')], ['radon', 0])


async def part_print(p):
    await p.open(1280, 900)   # (wider than the stylesheet's narrow windows: what the paper has it has by its own rules)
    await p.result(CS + '&tab=chain')
    # As the page is while it is printed, taken when it has made itself ready.
    await p.ev("""(() => {
      const shown = (e) => e.getClientRects().length > 0, fading = () => document.getAnimations().filter((a) => a.playState === 'running' && shown(a.effect.target)).length;
      const lines = (el) => { const r = document.createRange(), tops = []; r.selectNodeContents(el); for (const q of r.getClientRects()) if (!tops.some((t) => Math.abs(t - q.top) < 3)) tops.push(q.top); return tops.length; };
      addEventListener('beforeprint', () => {
        const root = document.documentElement, pane = [...document.querySelectorAll('.dc-pane')].find((q) => !q.hidden), all = (s) => [...pane.querySelectorAll(s)].filter(shown), edge = pane.getBoundingClientRect().right;
        const boxes = all('.dc-table-wrap, .dc-diagram');
        window.__paper = { on: root.classList.contains('dc-printing'), long: root.classList.contains('dc-long'), theme: root.getAttribute('data-theme'), side: shown(document.querySelector('.dc-side')), tabs: shown(document.querySelector('.dc-tabbar')),
          buttons: all('button').filter((b) => getComputedStyle(b).visibility !== 'hidden').length, about: pane.querySelector('.dc-print-about')?.innerText || '', sorts: pane.querySelectorAll('.dc-sort').length, said: all('.dc-menu-said').some((e) => e.textContent),
          ground: document.getElementById('dcPlotRet')?.layout?.paper_bgcolor ?? null, small: boxes.filter((b) => b.style.zoom).length, wide: [...boxes.map((b) => b.firstElementChild), ...all('.main-svg')].filter((e) => e.getBoundingClientRect().right > edge + 2).length, charts: all('.js-plotly-plot').map((e) => Math.round(e.querySelector('.main-svg').getBoundingClientRect().width) - e.clientWidth),
          type: Math.min(...all('.dc-table :is(td, th)').map((c) => parseFloat(getComputedStyle(c).fontSize) * (Number(c.closest('.dc-table-wrap').style.zoom) || 1))), fading: fading(), whole: all('.dc-piece').map(lines), words: all('.dc-words').map(lines),
          links: all('.dc-table a').map((a) => { const s = getComputedStyle(a); return s.color === getComputedStyle(a.parentElement).color && s.textDecorationLine === 'none'; }),
          fields: all('select, .dc-num').map((e) => { const c = getComputedStyle(e), q = getComputedStyle(e.parentElement); return [c.fontSize, c.fontFamily === q.fontFamily || c.fontFamily.includes('Mono')].join(' '); }) };
      });
      addEventListener('afterprint', () => { window.__left = fading(); });
    })()""")
    await p.ev("document.documentElement.setAttribute('data-theme', 'dark')")
    await p.save('chain', 'csv')
    await p.until("/^Saved: /.test(document.querySelector('#pane-chain .dc-menu-said').textContent)")
    after = "[document.querySelectorAll('#pane-chain .dc-sort').length, document.documentElement.getAttribute('data-theme'), document.documentElement.className, !!document.querySelector('.dc-print-about'), [...document.querySelectorAll('.dc-table-wrap, .dc-diagram')].some((b) => b.style.zoom)].join()"
    before = await p.ev(after)
    await p.settle("document.getAnimations().filter((a) => a.playState === 'running').length", 0)   # (the fade to the dark theme, begun here, is over)
    pdf = base64.b64decode((await p.call('Page.printToPDF', {'preferCSSPageSize': True}))['data'])
    got = await p.ev('window.__paper')
    p.check('on paper: the tab alone, in the light theme, without settings, tabs and buttons, nor what a button said', [pdf[:5] == b'%PDF-', got['on'], got['theme'], got['side'], got['tabs'], got['buttons'], got['said']], [True, True, 'light', False, False, 0, False])
    p.check('with what the numbers are of under it, and nothing wider than the paper, which is upright', ['Cs-137' in got['about'] and 'ICRP 103' in got['about'], got['sorts'], got['wide'], got['long']], [True, 0, 0, False])
    p.check('no colour is still fading when the page is ready for it, nor afterwards', [got['fading'], await p.settle('window.__left', 0)], [0, 0])
    p.check('a parent and its share are on one line, and the last column has room for its words', [got['whole'], max(got['words']) <= 3], [[1], True])
    p.check('and after it the page is as it was', await p.settle(after, before), before)
    await p.press('#dcUTable [data-by="E"]')
    p.check('its headings still sort', await p.settle("document.querySelector('#dcUTable [data-by=\"E\"]').closest('th').getAttribute('aria-sort')", 'descending'), 'descending')
    # The charts, whose colours are in them: the light theme's on paper, the dark one's again on the screen
    await p.tab('retention')
    ground = "document.getElementById('dcPlotRet')?.layout?.paper_bgcolor ?? null"
    await p.need(f'({ground}) !== null', 'the charts')
    dark = await p.ev("getComputedStyle(document.documentElement).getPropertyValue('--bg-primary').trim()")
    was = await p.ev(ground)
    await p.call('Page.printToPDF', {'preferCSSPageSize': True})
    p.check('a chart is drawn in the light theme’s colours for the paper, and in the page’s again after it', [was, (await p.ev('window.__paper'))['ground'], await p.settle(ground, dark)], [dark, await p.ev("(() => { const r = document.documentElement, t = r.getAttribute('data-theme'); r.setAttribute('data-theme', 'light'); const v = getComputedStyle(r).getPropertyValue('--bg-primary').trim(); r.setAttribute('data-theme', t); return v; })()"), dark])
    got = await p.ev('window.__paper')
    width = "[...document.querySelectorAll('#pane-retention .js-plotly-plot')].map((e) => Math.round(e.querySelector('.main-svg').getBoundingClientRect().width) - e.clientWidth)"
    p.check('and as wide as the paper there, as its place here', [got['charts'], got['wide'], await p.settle(width, [0, 0, 0])], [[0, 0, 0], 0, [0, 0, 0]])
    # Paper is narrower than a phone turned on its side, where a field's text is larger so that a tap does not zoom the page
    await p.size(700, 900)
    await p.frames(3)
    here = await p.ev("getComputedStyle(document.getElementById('dcRetAge')).fontSize")
    await p.call('Page.printToPDF', {'preferCSSPageSize': True})
    got = await p.ev('window.__paper')
    p.check('what the lists and fields say is in the text’s face and size, as small as in a wide window', [here, len(got['fields']) > 4, sorted(set(got['fields']))], ['16px', True, ['12px true']])
    await p.size(1280, 900)
    await p.frames(3)
    await p.tab('model')
    await p.need("!!document.querySelector('#dcDiagram svg')", 'the drawing')
    await p.call('Page.printToPDF', {'preferCSSPageSize': True})
    got = await p.ev('window.__paper')
    p.check('the model’s drawing is made smaller to fit the paper', [got['small'] > 0, got['wide']], [True, 0])
    p.check('and is its own size again on the screen', await p.settle("[...document.querySelectorAll('.dc-table-wrap, .dc-diagram')].filter((b) => b.style.zoom).length", 0), 0)
    # A table much wider than the paper: the weighted tissues as columns
    await p.tab('batch')
    await p.type('#dcBatchText', 'I-131')
    await p.need("/^1 radionuclide/.test(document.getElementById('dcBatchParsed').textContent)", 'the radionuclide read')
    await p.choose('#dcBatchLayout', 'rows')
    await p.press('#dcBatchShow label:has(> input[value="weighted"])')
    await p.press('#dcBatchRun')
    await p.need("/calculations in/.test(document.getElementById('dcBatchProgressText').textContent)", 'the batch')
    left = "[document.documentElement.className, document.querySelectorAll('head > style').length, document.querySelectorAll('.dc-fit').length, document.getElementById('dcBatchTable').closest('.dc-table-wrap').style.zoom].join()"
    before = await p.ev(left)
    pdf = base64.b64decode((await p.call('Page.printToPDF', {'preferCSSPageSize': True}))['data'])
    got = await p.ev('window.__paper')
    p.check('a table much wider than the paper is laid out for its long side, whole, and in type that is still read', [got['long'], got['small'], got['wide'], got['type'] > 6], [True, 1, 0, True])
    p.check('with nothing in it that looks like a link', [len(got['links']) > 0, all(got['links'])], [True, True])
    if p.TURNS:
        w, h = (float(x) for x in re.search(rb'/MediaBox\s*\[\s*0 0 (\S+) ([^\s\]]+)', pdf).groups())
        p.check('and the paper is turned for it', w > h)
    p.check('of which nothing is left on the screen', await p.settle(left, before), before)


async def part_phone(p):
    await p.open(390, 844, True)
    await p.goto('')
    model = "!document.getElementById('dcSize').hidden && !document.getElementById('dcRun').disabled"
    # What comes when the page has been drawn, the radionuclide's line and the model's, has its room before: all else is under it here
    place = "document.querySelector('.dc-tabbar').getBoundingClientRect().top + scrollY"
    await p.need(model, 'the settings’ model')
    with_them = await p.ev(place)
    await p.ev("(() => { const f = document.getElementById('dcNuclide'); f.value = ''; f.dispatchEvent(new Event('change', { bubbles: true })); })()")
    await p.need("document.getElementById('dcSize').hidden && !document.getElementById('dcNuclideNote').textContent", 'the settings without a radionuclide')
    p.check('the lines that come once the page is drawn move nothing', [with_them > 300, await p.ev(place)], [True, with_them])
    await p.type('#dcNuclide', 'Cs-137')
    await p.key('Escape')
    await p.key('Tab')
    await p.need(model, 'the settings’ model')
    await p.press('#dcRun')
    await p.need('window.__done >= 1', 'the result')
    p.check('after Calculate the results are in sight, which lie under the settings', await p.until("(() => { const t = document.querySelector('.dc-tabbar').getBoundingClientRect().top; return t > -5 && t < innerHeight / 3; })()", 10))
    # A comparison, whose tables are the widest and whose headings hold a list
    await p.press('.dc-tabs button[data-tab="compare"]')
    # (where the bullet is: on the line that a thing without any height, put before the words, stands on)
    p.check('an offer of two lines has its bullet at the first', await p.ev("""(() => { const all = [...document.querySelectorAll('#dcCompareStart li')].map((li) => { const mark = document.createElement('span'); mark.style.display = 'inline-block'; li.prepend(mark);
      const y = mark.getBoundingClientRect().bottom - li.querySelector('button').getBoundingClientRect().top, line = parseFloat(getComputedStyle(li).lineHeight) || 20, two = li.querySelector('button').getBoundingClientRect().height > 1.5 * line; mark.remove(); return [two, y > 0 && y < line]; });
      return [all.some((x) => x[0]), all.every((x) => x[1])]; })()"""), [True, True])
    await p.press('#dcCompareStart [data-add="system"]')
    await p.need("!!document.querySelector('#dcCompareTables h3 select') && !/…/.test(document.getElementById('dcCompareTables').innerText)", 'the comparison')
    along = "document.querySelector('#dcCompareTables .dc-table-wrap').scrollLeft"
    await p.ev(f'{along} = 90')
    was = [await p.ev(along), await p.ev("document.querySelector('#dcCompareTables .dc-cmp-v').textContent")]
    await p.choose('#dcCompareDigits', '3')
    p.check('a table moved to the side is as far to the side when it is drawn anew', [was[0] > 50, await p.ev(along), await p.ev("document.querySelector('#dcCompareTables .dc-cmp-v').textContent.length") > len(was[1])], [True, was[0], True])
    await p.choose('#dcCompareDigits', '2')
    wide, large = [], []
    for tab in TABS:
        await p.press(f'.dc-tabs button[data-tab="{tab}"]')
        await p.need(f"!document.getElementById('pane-{tab}').hidden", f'the {tab} tab')
        await p.frames(3)
        large += await p.ev(f"""(() => {{ dispatchEvent(new Event('beforeprint'));
          const got = [...document.querySelectorAll('#pane-{tab} :is(select, textarea, input:not([type=checkbox], [type=radio]))')].filter((e) => e.getClientRects().length && parseFloat(getComputedStyle(e).fontSize) > 12).map((e) => e.id || e.className || e.outerHTML.slice(0, 80));
          dispatchEvent(new Event('afterprint')); return got; }})()""")
        if not await p.ev('document.scrollingElement.scrollWidth <= innerWidth && document.body.scrollWidth <= innerWidth'):
            wide.append(tab)
    p.check('no tab makes the page scroll sideways', wide, [])
    small = await p.ev("[...document.querySelectorAll('input:not([type=checkbox], [type=radio], [type=file], [type=range]), textarea, select')].filter((e) => parseFloat(getComputedStyle(e).fontSize) < 16).map((e) => e.id || e.className || e.outerHTML.slice(0, 80))")
    p.check('no field’s text is so small that a tap zooms the page', small, [])
    p.check('and none is larger than the text beside it on paper', large, [])
    p.check('a field for a number asks for a keyboard of digits, and one for names for no spelling of them', await p.ev("""[[...document.querySelectorAll('.dc-num, .dc-radon-inputs input')].map((e) => e.inputMode), ['dcNuclide', 'dcBatchText', 'dcBatchFind', 'dcHelpFind'].map((id) => document.getElementById(id).getAttribute('autocorrect')), document.getElementById('dcNuclide').enterKeyHint]"""), [['decimal'] * 9, ['off'] * 4, 'go'])
    await p.tab('retention')
    p.check('a chart’s title has room in its width, under the chart’s buttons, and the legend under the axis and within the chart', await p.until("(() => { const all = [...document.querySelectorAll('#pane-retention .js-plotly-plot')]; return all.length === 3 && all.every((c) => { const b = (s) => c.querySelector(s)?.getBoundingClientRect(), box = c.getBoundingClientRect(), t = b('.gtitle'), l = b('.legend'), first = b('.legendtext'), x = b('.xtitle'), m = b('.modebar'), plot = b('.nsewdrag');"
            " return t && x && l && m && t.left >= box.left - 1 && t.right <= box.right + 1 && t.top >= m.bottom - 1 && t.bottom <= plot.top + 1 && first.top >= x.bottom && l.bottom <= box.bottom + 1; }); })()", 15))
    names = await p.ev("[...document.querySelectorAll('#pane-retention .js-plotly-plot')].map((c) => [c.layout.title.text, c.getAttribute('aria-label')])")
    p.check('and its name is the title in one piece', [any('<br>' in t for t, _ in names), [n for _, n in names]], [True, [t.replace('<br>', ' ') for t, _ in names]])
    await p.tab('coef')
    wrap = "document.getElementById('dcHTable').closest('.dc-table-wrap')"
    await p.ev(f"{wrap}.scrollIntoView({{ block: 'start', behavior: 'instant' }}); scrollBy({{ top: -160, behavior: 'instant' }}); {wrap}.scrollLeft = 150")
    await p.frames(3)
    got = await p.ev(f"""(() => {{ const w = {wrap}, b = w.getBoundingClientRect(), t = document.getElementById('dcHTable'), row = [...t.tBodies[0].rows].find((r) => r.cells.length > 2), th = t.tHead.rows[0].cells[0], span = t.querySelector('tr.group td > span').getBoundingClientRect();
      const c = th.getBoundingClientRect(), on = document.elementFromPoint(c.left + 8, c.top + c.height / 2);
      return [w.scrollLeft > 50, Math.abs(row.cells[0].getBoundingClientRect().left - b.left) < 2, Math.abs(c.left - b.left) < 2, on === th || th.contains(on), span.left >= b.left && span.left < b.left + 20,
        [...t.tBodies[0].rows].filter((r) => r.cells.length > 2).every((r) => {{ const c = getComputedStyle(r.cells[0]).backgroundColor; return c === getComputedStyle(r).backgroundColor && !/, 0\\)$/.test(c); }})]; }})()""")
    p.check('a wide table moves under its first column, which hides it and whose heading and group names stay', got, [True] * 6)


# With a finger: the words shown, those of a thing, a piece of a bar too short for its percentage, and a chart's values
SAID = "document.querySelector('.dc-tip.on:not(.dc-plot-tip)')?.textContent ?? null"
WORDS = "({}).getAttribute('data-tip')"
PIECE = "[...document.querySelectorAll('#dcPartsBars [data-tip]')].filter((e) => !e.querySelector('b'))[{}]"
VALUES = "!!document.querySelector('.dc-plot-tip.on')"


async def part_touch(p):
    await p.open(390, 844, True)
    await p.result(CS)
    said, seen, piece, words = SAID, p.seen, PIECE.format, lambda what: p.ev(WORDS.format(what))

    # What e is made of: a piece says what it is when tapped
    one, other = await words(piece(0)), await words(piece(1))
    await p.ev("document.getElementById('dcNuclide').focus({ preventScroll: true })")   # (a field that the tap takes the keyboard from)
    await p.tap(*await seen(piece(0)))
    p.check('a tap on a piece of a bar says what it is, and goes on saying it', [await p.ev(said), 'of e, ' in one], [one, True])
    x, y = await seen(piece(1))
    await p.tap(x, y, hold=0.3)
    p.check('a tap on another says that one’s, not before the finger is lifted', [await p.ev(said), await p.ev('window.__during'), one != other], [other, one, True])
    p.check('beside the place, in the window', await p.ev(f"""(() => {{ const r = document.querySelector('.dc-tip.on').getBoundingClientRect(), off = Math.hypot(Math.max(r.left - {x}, {x} - r.right, 0), Math.max(r.top - {y}, {y} - r.bottom, 0));
      return [r.left >= 0 && r.right <= innerWidth && r.top >= 0 && r.bottom <= innerHeight, off > 4 && off < 40]; }})()"""), [True, True])
    # (on the name of a bar, which is in sight: to bring something else there would move the page, and that puts them away too)
    await p.tap(*await p.ev("(() => { const r = document.querySelector('#dcPartsBars .dc-parts-age').getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; })()"))
    p.check('a tap beside puts the words away', await p.ev(said), None)
    x, y = await seen(piece(0))
    top = await p.ev('scrollY')
    await p.tap(x, y, hold=0.3, moves=160)
    p.check('a finger that moves the page says nothing', [await p.ev('scrollY') > top + 80, await p.ev('window.__during'), await p.ev(said)], [True, None, None])
    x, y = await seen(piece(0))
    await p.ev(f'window.__stroke({x}, {y}, {{ slides: -40 }})')
    p.check('nor does one that slides, where the page has nowhere to go', await p.ev(said), None)
    await p.ev(f"window.__stroke({x}, {y}, {{ type: 'pen' }})")
    p.check('a pen does as a finger', await p.settle(said, one), one)

    # What has words, and something to do
    tick = "document.querySelector('.dc-shares-check')"
    was = await p.ev(f'{tick}.control.checked')
    await p.tap(*await seen(tick, 0.7))
    p.check('a box with words of its own is ticked by a tap, and says nothing', [await p.settle(f'{tick}.control.checked', not was, 10), await p.ev(said), bool(await words(tick))], [not was, None, True])
    await p.tap(*await seen(tick, 0.7))

    # The model: an arrow, its row, a box, an organ
    await p.tap(*await seen("document.querySelector('.dc-tabs [data-tab=model]')"))
    await p.need("!!document.querySelector('#dcDiagram .edge-g') && !!document.querySelector('#dcTransfers tbody tr')", 'the model')
    lit = """(() => { const keys = (s) => [...new Set([...document.querySelectorAll(s)].map((e) => e.getAttribute('data-t')))].sort();
      return { arrows: keys('#dcDiagram .tlit'), rows: keys('#dcTransfers .tlit'), ends: document.querySelectorAll('#dcDiagram .tend').length, box: document.querySelector('#dcDiagram .nsel')?.getAttribute('data-names') ?? null, organs: document.querySelectorAll('#dcModel [data-part].lit').length }; })()"""
    none = {'arrows': [], 'rows': [], 'ends': 0, 'box': None, 'organs': 0}
    # An arrow's line, and a blank place beside it from which there is no other within a finger's width
    arrow = """(() => { const says = '[data-tip], [data-t], [data-part]', near = (x, y) => { const s = new Set(); for (let r = 0; r <= 12; r += 3) for (let k = 0; k < 16; k++) { const t = document.elementFromPoint(x + r * Math.cos(k * Math.PI / 8), y + r * Math.sin(k * Math.PI / 8))?.closest(says); if (t) s.add(t); } return [...s]; };
      for (const g of document.querySelectorAll('#dcDiagram .edge-g')) {
        if (![...document.querySelectorAll('#dcTransfers tbody tr:not(.tract)')].some((r) => r.getAttribute('data-t') === g.getAttribute('data-t'))) continue;
        g.scrollIntoView({ block: 'center', inline: 'center', behavior: 'instant' });
        const path = g.querySelector('path'), q = path.getPointAtLength(path.getTotalLength() / 2).matrixTransform(path.getScreenCTM());
        for (const [dx, dy] of [[0, 7], [0, -7], [7, 0], [-7, 0]]) {
          const [x, y] = [q.x + dx, q.y + dy], all = near(x, y);
          if (document.elementFromPoint(q.x, q.y)?.closest(says) === g && !document.elementFromPoint(x, y)?.closest(says) && all.length === 1 && all[0] === g) return [g.getAttribute('data-t'), q.x, q.y, x, y];
        }
      }
      return null; })()"""
    key, x, y, bx, by = await p.place(arrow)
    row = await p.ev(f"[...[...document.querySelectorAll('#dcTransfers tbody tr')].find((r) => r.getAttribute('data-t') === {json.dumps(key)}).cells].map((c) => c.textContent)")
    want = {**none, 'arrows': [key], 'rows': [key], 'ends': 2}
    await p.tap(x, y)
    p.check('a tap on an arrow says its transfer coefficient, as its row of the table has it', (await p.ev(said) or '').startswith(f'{row[0]} → {row[1]}: {row[-1]} d−1'))
    p.check('and lights the arrow, its row and the boxes at its ends', await p.ev(lit), want)
    await p.tap(*await seen("document.querySelector('#dcModel .dc-note')"))
    p.check('until something else is tapped', [await p.ev(said), await p.ev(lit)], [None, none])
    _, _, _, bx, by = await p.place(arrow)
    await p.tap(bx, by)
    p.check('a tap that just misses an arrow is meant for it', await p.ev(lit), want)
    # The page moved by a finger that goes down on a box: to where the row is
    x, y = await seen("document.querySelector('#dcDiagram .node[data-names]')")
    await p.tap(x, y, hold=0.15, moves=200)
    p.check('it stays lit while the page is moved to its row, and the words, which were beside the arrow, go', [await p.ev(lit), await p.ev(said)], [want, None])
    rows = "[...document.querySelectorAll('#dcTransfers tbody tr:not(.tract)')]"
    away = await p.ev(f"{rows}.map((r) => r.getAttribute('data-t')).find((k) => k !== {json.dumps(key)} && [...document.querySelectorAll('#dcDiagram .edge-g')].some((g) => g.getAttribute('data-t') === k))")
    await p.tap(*await seen(f"{rows}.find((r) => r.getAttribute('data-t') === {json.dumps(away)}).cells[0]"))
    p.check('a tap on a row lights its arrow instead', await p.ev(lit), {**none, 'arrows': [away], 'rows': [away], 'ends': 2})
    await p.tap(*await seen("document.querySelector('#dcDiagram .node[data-names=\"Liver\"] rect')", 0.5, 0.75))
    got = await p.ev("""(() => { const at = (c) => [...document.querySelectorAll(`#dcTransfers .${c}`)].map((r) => r.getAttribute('data-t')).sort(), all = [...document.querySelectorAll('#dcTransfers [data-t]')].map((r) => r.getAttribute('data-t'));
      const want = (k) => all.filter((t) => t.split('\u2192')[k] === 'Liver').sort();
      return [document.querySelector('#dcDiagram .nsel')?.getAttribute('data-names'), want(1).length > 1 && want(0).length > 0, JSON.stringify([at('tin'), at('tout')]) === JSON.stringify([want(1), want(0)]),
        [...document.querySelectorAll('#dcTransfers :is(.tin, .tout)')].every((r) => getComputedStyle(r.cells[0]).boxShadow !== 'none')]; })()""")
    p.check('a tap on a box lights what goes into it and out of it, each row with its mark', got, ['Liver', True, True, True])
    p.check('and the organ it stands for', await p.ev("document.querySelectorAll('#dcBody .lit[data-part~=\"liver\"]').length > 0"))
    await p.tap(*await seen("document.querySelector('#dcModel .dc-note')"))
    p.check('a tap beside puts all of it out', [await p.ev(lit), await p.ev("document.querySelectorAll('#dcModel .tin, #dcModel .tout').length")], [none, 0])

    # The charts: the values at the time tapped, not over the place
    await p.tap(*await seen("document.querySelector('.dc-tabs [data-tab=retention]')"))
    await p.need("document.querySelectorAll('#pane-retention .nsewdrag').length === 3", 'the charts')
    lines = "['dcPlotRet', 'dcPlotExc'].map((id) => document.querySelectorAll(`#${id} .hoverlayer line`).length > 0)"
    for share in (0.2, 0.8):
        x, y = await seen("document.querySelector('#dcPlotRet .nsewdrag')", share, 0.4)
        await p.tap(x, y)
        await p.until(VALUES, 10)
        got = await p.ev(f"""(() => {{ const t = document.querySelector('.dc-plot-tip.on'); if (!t) return null; const b = t.getBoundingClientRect(), el = document.getElementById('dcPlotRet'), l = el.querySelector('.hoverlayer line')?.getBoundingClientRect();
          const time = el._hoverdata[0].x, s = el.data.map((d) => [d.name, d.y[d.x.indexOf(time)]]).filter((d) => d[1] > 0).sort((a, b) => b[1] - a[1]);
          const rows = [...t.querySelectorAll('tr')].map((r) => [r.cells[1].textContent, Number(r.cells[2].textContent.replace('−', '-'))]);
          return [rows.length > 2 && rows.length === s.length && rows.every((r, i) => r[0] === s[i][0] && Math.abs(r[1] / s[i][1] - 1) < 0.006), !!l && Math.abs(l.left - {x}) < 12,
            b.left >= 0 && b.right <= innerWidth && b.top >= 0 && b.bottom <= innerHeight, {y} < b.top || {y} > b.bottom || {x} < b.left - 8 || {x} > b.right + 8]; }})()""")
        p.check(f'a tap on a chart ({share:.0%} across) gives the values there, with the line at them, in the window and beside the place', got, [True] * 4)
    await p.tap(*await seen("document.querySelector('#dcPlotExc .nsewdrag')"))
    p.check('a tap on the next chart takes them there', [await p.until(VALUES, 10), await p.ev(lines)], [True, [False, True]])
    # (on its title, which is in sight)
    x, y = await p.ev("(() => { const r = document.querySelector('#dcPlotExc .gtitle').getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; })()")
    await p.tap(x, y)
    p.check('and one beside puts them away, with the line', [await p.ev(VALUES), await p.ev(lines)], [False, [False, False]])
    # The words beside a box to tick, though the tap is nearly on those of one that cannot be ticked yet
    await p.tap(*await seen("document.querySelector('.dc-tabs [data-tab=batch]')"))
    tick = "[...document.querySelectorAll('#pane-batch label')].find((l) => /^Other equivalent doses/.test(l.textContent.trim()))"
    near = "[...document.querySelectorAll('#pane-batch label[data-tip]')].find((l) => l.control.disabled)"
    await p.need(f'!!{tick} && !!{near}', 'the choices of the batch’s table')
    x, y = await seen(tick, 0.7, 1)
    close = await p.ev(f'{near}.getBoundingClientRect().top - {y}')
    await p.tap(x, y - 2)
    p.check('a box is ticked by a tap on its words, and nothing said', [await p.settle(f'{tick}.control.checked', True, 10), await p.ev(said), close < 8], [True, None, True])


async def part_tablet(p):
    # (held on its side: the settings are beside the results, the page stands still, and only its parts move)
    await p.open(1024, 768, True)
    await p.result(CS)
    said, seen, piece, words = SAID, p.seen, PIECE.format, lambda what: p.ev(WORDS.format(what))
    one = await words(piece(0))
    await p.tap(*await seen(piece(0)))
    first = await p.ev(said)
    await p.size(768, 1024, True)
    p.check('the words go when the tablet is turned', [first, await p.settle(said, None, 5)], [one, None])
    await p.tap(*await seen("document.querySelector('.dc-tabs [data-tab=retention]')"))
    await p.need("document.querySelectorAll('#pane-retention .nsewdrag').length === 3", 'the charts')
    await p.tap(*await seen("document.querySelector('#dcPlotRet .nsewdrag')"))
    first = await p.until(VALUES, 10)
    await p.size(1024, 768, True)
    p.check('and so do a chart’s values', [first, await p.settle(VALUES, False, 5)], [True, False])
    # The edge of the settings, taken hold of beside it: the chart is at another place then (its pane at the top, where nothing scrolls meanwhile)
    pane = "document.getElementById('pane-retention')"
    await p.ev(f'{pane}.scrollTop = 0')
    await p.tap(*await p.place(f"(() => {{ const r = document.querySelector('#dcPlotRet .nsewdrag').getBoundingClientRect(), end = {pane}.getBoundingClientRect().bottom; return [r.left + r.width / 2, (r.top + Math.min(r.bottom, end)) / 2]; }})()"))
    first = await p.until(VALUES, 10)
    side = "document.getElementById('dcSide').getBoundingClientRect().width"
    was = await p.ev(side)
    x, y = await p.place("(() => { const r = document.getElementById('dcResize').getBoundingClientRect(); return [r.right + 6, r.top + r.height / 2]; })()")
    tabs = await p.ev(f"(() => {{ const r = document.querySelector('.dc-tabbar').getBoundingClientRect(); return !!document.elementFromPoint({x}, r.top + r.height / 2).closest('.dc-tabbar'); }})()")
    await p.tap(x, y, across=90)
    p.check('a finger drags the edge of the settings, not of the row of tabs, and a chart’s values go', [tabs, first, await p.settle(side, was + 90, 5), await p.settle(VALUES, False, 5)], [True, True, was + 90, False])
    # What a tap does goes before what it would say
    await p.tap(*await seen("document.querySelector('.dc-tabs [data-tab=compare]')"))
    await p.tap(*await seen("document.querySelector('#dcCompareStart [data-add=\"system\"]')"))
    link = "document.querySelector('#dcCompareTables a[data-tip]')"
    await p.need(f"!!{link} && !/…/.test(document.getElementById('dcCompareTables').innerText)", 'the comparison')
    # (the first tap goes nowhere: what is said on a page that is left is not seen)
    await p.ev(f"{link}.addEventListener('click', (ev) => ev.preventDefault(), {{ once: true }})")
    await p.tap(*await seen(link))
    quiet = [await p.ev(said), await p.ev("document.getElementById('pane-coef').hidden")]
    await p.tap(*await seen(link))
    p.check('a tap on a link follows it, and says nothing', [quiet, await p.until("!document.getElementById('pane-coef').hidden", 10), await p.ev(said)], [[None, True], True, None])
    await p.result('#system=60&nuclide=Sr-90&route=ingestion')
    route = "document.querySelector('input[name=dcRoute][value=injection]').closest('label')"
    await p.tap(*await seen(route))
    p.check('a route that cannot be chosen says why', [await p.ev(said), 'Not available' in (await words(route) or '')], [await words(route), True])
    beside = "document.querySelector('input[name=dcRoute][value=external]').closest('label')"
    x, y = await seen(beside, 0)
    await p.tap(x + 4, y)
    p.check('one that can is chosen, though the tap was nearly on the other', [await p.settle(f'{beside}.control.checked', True, 10), await p.ev(said), await p.ev(f'{beside}.previousElementSibling === {route}')], [True, None, True])


PARTS = {k[5:]: v for k, v in list(globals().items()) if k.startswith('part_')}


async def main():
    asked = sys.argv[1:] or list(PARTS)
    unknown = [a for a in asked if a not in PARTS]
    if unknown:
        print(f'no part named {", ".join(unknown)}; there are {", ".join(PARTS)}')
        return 2
    browser = Browser()
    await browser.start()
    gate = asyncio.Semaphore(max(1, AT_ONCE))
    total, failures, began = 0, [], time.monotonic()

    async def one(name):
        nonlocal total
        async with gate:
            page, t0 = Page(browser, name), time.monotonic()
            try:
                await PARTS[name](page)
                page.check('no error of the page’s, and no box of the browser’s own', [page.errors, page.dialogs], [[], 0])
            except Exception as err:  # what a part cannot go on without: it stops there, and says so
                page.check(f'the part ends ({type(err).__name__}: {str(err)[:300]}; the page’s errors: {page.errors})', False)
            finally:
                await page.close()
            print('\n'.join(page.lines), f'\n      {name}: {page.checks} checks in {time.monotonic() - t0:.0f} s', flush=True)
            total += page.checks
            failures.extend(page.failures)

    await asyncio.gather(*(one(n) for n in asked))
    browser.task.cancel()
    print(f'\n{total - len(failures)} of {total} checks passed in {time.monotonic() - began:.0f} s')
    if failures:
        print('failed:\n  ' + '\n  '.join(failures))
    return 1 if failures else 0


if __name__ == '__main__':
    sys.exit(asyncio.run(main()))
