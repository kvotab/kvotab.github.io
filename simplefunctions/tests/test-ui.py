#!/usr/bin/env python3
"""SimpleFunctions.html in a real browser: does the page do the thing.

test-model.js proves the arithmetic and test-rules.js the rules, which have no
page in them. This proves the wiring, with a real mouse, real keys and a
finger's touches: that what is pressed, typed, dropped or pasted reaches the
rule, and that what the page then shows, saves and copies is what the
calculation gave. The percentiles, correlations and distances are worked out
again here, from the realisations the page saves.

Eighteen parts, each in a browser context of its own, which has its own
storage: first, settings, summary, dist, sens, samples, compare, water, sweep,
table, open, long, data, case, panel, help, phone, alone. All of them, or those
named:

    python3 simplefunctions/tests/test-ui.py
    python3 simplefunctions/tests/test-ui.py sweep data

Start the server and the browser as in ../../rb/tests/README.md (other ports
with SF_HTTP_PORT and SF_CDP_PORT). SF_AT_ONCE parts run at the same time (3).
In Safari's engine, which ../../rb/tests/webkit.py puts in Chrome's place, they
run one after another, and phone, which needs a finger, is left out.

Nothing of the test's reaches the real clipboard or a real file: the page is
given stand-ins for both, and what it hands them is what is read. The Excel
workbooks and the charts need the network once, for JSZip and Plotly.

Exit status is 0 when every check passes.
"""
import asyncio
import base64
import csv
import io
import json
import math
import os
import re
import struct
import sys
import tempfile
import time
import urllib.request
import xml.etree.ElementTree as ET
import zipfile

import websockets

HTTP = int(os.environ.get('SF_HTTP_PORT', '8765'))
CDP = int(os.environ.get('SF_CDP_PORT', '9222'))
AT_ONCE = int(os.environ.get('SF_AT_ONCE', '3'))
URL = os.environ.get('SF_URL', f'http://127.0.0.1:{HTTP}/SimpleFunctions.html')
# Nothing is given a length of time to happen in: the page is asked until the thing is so, at once where it is and for
# LIMIT seconds at the most, ASK seconds between two askings. SF_SLOW slows the page's own thread so many times, to try
# the waits.
LIMIT = float(os.environ.get('SF_WAIT', '60'))
ASK = 0.04
SLOW = float(os.environ.get('SF_SLOW', '0'))
# A part ends at its first check that fails: enough to know that a fault put in on purpose is seen.
STOP = bool(os.environ.get('SF_STOP'))
# So many realisations where the number does not matter: a run of them takes a moment.
FEW = 400

# What every document of the test starts with: storage that is empty, or has in it what the part begins from; and the
# clipboard and the saving of files, which keep what they are handed.
STANDINS = r"""
(() => {
  try {
    if (/^http/.test(location.protocol) && window.name !== 'sf-test') {
      window.name = 'sf-test';
      localStorage.clear();
      sessionStorage.clear();
      const start = START;
      if (start) localStorage.setItem('kvot-sf-v1', JSON.stringify(start));
    }
  } catch (e) { /* a page with no storage */ }
  // Whether something was asked of the browser in the press itself, which is all that Safari allows.
  let pressed = false;
  for (const type of ['click', 'keydown']) addEventListener(type, () => { pressed = true; setTimeout(() => { pressed = false; }, 0); }, true);
  window.__clip = { text: null, inPress: null, refuse: false };
  const no = () => Promise.reject(new DOMException('Write permission denied.', 'NotAllowedError'));
  Object.defineProperty(navigator, 'clipboard', { configurable: true, value: {
    async write(items) {
      window.__clip.inPress = pressed;
      if (window.__clip.refuse) return no();
      window.__clip.text = await (await items[0].getType('text/plain')).text();
      return undefined;
    },
    async writeText(t) { window.__clip.inPress = pressed; if (window.__clip.refuse) return no(); window.__clip.text = String(t); return undefined; },
  } });
  window.__saved = [];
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
  // A press of the test's that the page has moved away from under when it comes (a chart grown, a font arrived) is not made, and the test presses again.
  window.__aim = null;
  window.__missed = false;
  window.__on = (el, at) => !!el && !!at && (el.contains(at) || !!at.closest?.('label, button, a, summary')?.contains(el));
  for (const type of ['pointerdown', 'mousedown', 'pointerup', 'mouseup', 'click']) addEventListener(type, (e) => {
    if (type === 'pointerdown' && window.__aim) { window.__missed = !window.__on(document.querySelector(window.__aim), e.target); window.__aim = null; }
    if (window.__missed) { e.stopImmediatePropagation(); e.preventDefault(); }
  }, true);
  // The texts a highlight of the page's marks, in the order of the page.
  window.__marks = (name) => { const m = CSS.highlights?.get(name); return m ? [...m].map((r) => { const x = document.createRange(); x.setStart(r.startContainer, r.startOffset); x.setEnd(r.endContainer, r.endOffset); return x.toString(); }) : []; };
  window.__text = (el) => el.textContent.replace(/\s+/g, ' ').trim();
  MORE
})();
"""

KEYS = {
    'Enter': (13, 'Enter', '\r'), 'Escape': (27, 'Escape', None), 'Tab': (9, 'Tab', None), 'Home': (36, 'Home', None), 'End': (35, 'End', None),
    'ArrowLeft': (37, 'ArrowLeft', None), 'ArrowUp': (38, 'ArrowUp', None), 'ArrowRight': (39, 'ArrowRight', None), 'ArrowDown': (40, 'ArrowDown', None),
    'Delete': (46, 'Delete', None), ' ': (32, 'Space', ' '), 'z': (90, 'KeyZ', 'z'),
}
ALT, CTRL, META, SHIFT = 1, 2, 4, 8


def same(a, b):
    """Whether two values are the same, a 1 not taken for true."""
    if isinstance(a, bool) or isinstance(b, bool):
        return a is b
    if isinstance(a, (list, tuple)) and isinstance(b, (list, tuple)):
        return len(a) == len(b) and all(same(x, y) for x, y in zip(a, b))
    if isinstance(a, dict) and isinstance(b, dict):
        return a.keys() == b.keys() and all(same(v, b[k]) for k, v in a.items())
    return a == b


class Enough(Exception):
    """The first check of a part that failed, where no more is asked (SF_STOP)."""


class Browser:
    """The browser's own connection; every tab of the test is a session on it."""

    def __init__(self):
        self.n = 0
        self.pending = {}
        self.pages = {}

    async def start(self):
        info = json.loads(urllib.request.urlopen(f'http://127.0.0.1:{CDP}/json/version', timeout=20).read())
        self.safari = info['Browser'] == 'WebKit'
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

    def __init__(self, browser, part):
        self.b, self.part, self.safari = browser, part, browser.safari
        self.lines, self.failures, self.checks, self.errors, self.dialogs, self.loads = [], [], 0, [], 0, 0
        self.sid = self.tid = self.ctx = None

    # ---- what is checked
    def check(self, label, got, want=True):
        self.checks += 1
        ok = same(got, want)
        self.lines.append(f'{"ok  " if ok else "FAIL"}  {self.part}: {label}' + ('' if ok else f': {got!r}' + ('' if want is True else f' (expected {want!r})')))
        if not ok:
            self.failures.append(f'{self.part}: {label}')
            if STOP:
                raise Enough

    def near(self, label, got, want, off=1e-9):
        """Numbers, one or a list of them, no farther from what they should be than `off`; the first that is, said."""
        a, b = (got, want) if isinstance(want, (list, tuple)) else ([got], [want])
        far = [(i, x, y) for i, (x, y) in enumerate(zip(a, b)) if not (isinstance(x, (int, float)) and abs(x - y) <= off)] if isinstance(a, (list, tuple)) else a
        self.check(label, [len(a or []), (far or ['none'])[0] if isinstance(far, list) else far], [len(b), 'none'])

    def told(self, method, params):
        if method == 'Runtime.exceptionThrown':
            d = params['exceptionDetails']
            self.errors.append(str(d.get('exception', {}).get('description') or d.get('text', ''))[:300])
        elif method == 'Runtime.consoleAPICalled' and params.get('type') in ('error', 'warning', 'assert'):
            self.errors.append(' '.join(str(a.get('value', a.get('description', ''))) for a in params.get('args', []))[:300])
        elif method == 'Page.javascriptDialogOpening':
            self.dialogs += 1
            asyncio.create_task(self.call('Page.handleJavaScriptDialog', {'accept': False}))

    # ---- the tab
    def call(self, method, params=None):
        return self.b.call(method, params, self.sid)

    async def open(self, start=None, frag='', width=1360, height=900, mobile=False, more='', ready=True):
        """The part's tab, the page loaded in it with what its storage is to hold (`start`), and settled."""
        self.width, self.height = width, height
        if not self.safari:
            self.ctx = (await self.b.call('Target.createBrowserContext', {'disposeOnDetach': True}))['browserContextId']
        self.tid = (await self.b.call('Target.createTarget', {'url': 'about:blank', **({'browserContextId': self.ctx} if self.ctx else {})}))['targetId']
        self.sid = (await self.b.call('Target.attachToTarget', {'targetId': self.tid, 'flatten': True}))['sessionId']
        self.b.pages[self.sid] = self
        for m in ('Runtime.enable', 'Page.enable', 'Network.enable'):
            await self.call(m)
        await self.call('Network.setCacheDisabled', {'cacheDisabled': True})
        await self.call('Page.addScriptToEvaluateOnNewDocument', {'source': STANDINS.replace('START', json.dumps(start)).replace('MORE', more)})
        if not self.safari:
            await self.call('Emulation.setEmulatedMedia', {'features': [{'name': 'prefers-color-scheme', 'value': 'light'}, {'name': 'prefers-reduced-motion', 'value': 'reduce'}]})
            await self.call('Emulation.setFocusEmulationEnabled', {'enabled': True})
        if SLOW:
            await self.call('Emulation.setCPUThrottlingRate', {'rate': SLOW})
        await self.size(width, height, mobile)
        await self.goto(frag, ready)

    async def size(self, width, height, mobile=False):
        await self.call('Emulation.setDeviceMetricsOverride', {'width': width, 'height': height, 'deviceScaleFactor': 1, 'mobile': mobile})
        await self.call('Emulation.setTouchEmulationEnabled', {'enabled': mobile})
        await self.until(f'innerWidth === {width}', 10)

    async def close(self):
        try:
            await self.b.call('Target.closeTarget', {'targetId': self.tid})
            if self.ctx:
                await self.b.call('Target.disposeBrowserContext', {'browserContextId': self.ctx})
        except Exception:
            pass

    async def goto(self, frag='', ready=True):
        """The page loaded afresh at an address, whatever it was at, and its first run done where it makes one."""
        self.loads += 1
        await self.call('Page.navigate', {'url': f'{URL}?load={self.loads}{frag}'})
        await self.need(f"location.search === '?load={self.loads}' && document.readyState === 'complete' && !!window.SFPage && [...document.querySelectorAll('.kvot-info-slot')].every((s) => s.querySelector('button'))", 'the page')
        if ready:
            await self.idle()

    async def idle(self):
        """Nothing being calculated, and what was drawn there."""
        await self.need("!SFUI.state.running && document.getElementById('sfStatus').textContent !== 'Loading…'", 'the end of a calculation')
        await self.turn()

    # ---- what it is asked
    async def ev(self, expr):
        r = await self.call('Runtime.evaluate', {'expression': expr, 'returnByValue': True, 'awaitPromise': True})
        if 'exceptionDetails' in r:
            return 'EXCEPTION: ' + str(r['exceptionDetails'].get('exception', {}).get('description', ''))[:300]
        return r.get('result', {}).get('value')

    async def until(self, expr, limit=None):
        """Asked until the expression is true: True, or what it gave last."""
        return await self.settle(expr, True, limit)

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
            raise RuntimeError(f'{what} never came ({got!r}); the status line says {await self.ev("document.getElementById(`sfStatus`)?.textContent")!r}')

    async def turn(self, n=2):
        """Some turns of the page's own, in which it draws what it was told to."""
        await self.ev('new Promise((r) => { let n = %d; const f = () => (n-- > 0 ? setTimeout(f, 0) : r(true)); f(); })' % n)

    async def frames(self, n=2):
        await self.ev('new Promise((r) => { let n = %d; const f = () => (n-- > 0 ? requestAnimationFrame(f) : r(true)); f(); })' % n)

    async def said(self, text, limit=None):
        """The status line, once it has a text in it: that text, or what it says instead."""
        got = await self.until(f"document.getElementById('sfStatus').textContent.includes({json.dumps(text)})", limit)
        return text if got is True else await self.status()

    def status(self):
        return self.text('#sfStatus')

    def text(self, sel):
        return self.ev(f'(() => {{ const e = document.querySelector({json.dumps(sel)}); return e ? window.__text(e) : null; }})()')

    def value(self, sel):
        return self.ev(f'document.querySelector({json.dumps(sel)})?.value')

    def seen(self, sel):
        """Whether there is something to see at a selector."""
        return self.ev(f'!!document.querySelector({json.dumps(sel)})?.getClientRects().length')

    def cells(self, sel, part='tbody'):
        """A table's rows, each the texts of its cells."""
        return self.ev(f"[...document.querySelectorAll({json.dumps(f'{sel} {part} tr')})].map((tr) => [...tr.cells].map((c) => window.__text(c)))")

    def why(self, sel):
        """What is said beside a field that is refused, or None. A text left beside one that is not marked by it is said to be that."""
        return self.ev(f"""(() => {{ const f = document.querySelector({json.dumps(sel)}), w = (f.closest('.sf-row, .sf-field, td, th') || f.parentElement).querySelector(':scope > .sf-why');
          const marked = f.getAttribute('aria-invalid') === 'true'; if (!w) return marked ? 'marked, and nothing said' : null;
          return marked && f.getAttribute('aria-describedby') === w.id ? w.textContent : `said, and not marked: ${{w.textContent}}`; }})()""")

    # ---- what is done to it
    async def press(self, sel, mods=0, times=1):
        """A real press on what a selector finds, once it stands still in sight and is what the point is on; again where the page moved it away meanwhile."""
        name = json.dumps(sel)
        at = """(() => { const e = document.querySelector(%s); if (!e) return null; const b = [...e.getClientRects()].find((r) => r.width && r.height); if (!b) return null;
          const x = b.left + b.width / 2, y = b.top + b.height / 2; return { x, y, on: window.__on(e, document.elementFromPoint(x, y)) }; })()""" % name
        await self.need(f'!!document.querySelector({name})?.getClientRects().length', f'something to press at {sel}')
        end = time.monotonic() + LIMIT
        while True:
            await self.ev(f"document.querySelector({name})?.scrollIntoView({{ block: 'nearest', inline: 'nearest', behavior: 'instant' }})")
            now, last = None, False
            while not (now and now['on'] and now == last):
                if time.monotonic() >= end:
                    raise RuntimeError(f'{sel} never came to be pressed: {now!r}')
                if last is not False and now and not now['on']:
                    await self.ev(f"document.querySelector({name})?.scrollIntoView({{ block: 'center', inline: 'center', behavior: 'instant' }})")
                last = now
                await self.frames(1)
                now = await self.ev(at)
            await self.ev(f'window.__aim = {name}')
            await self.mouse('mouseMoved', now['x'], now['y'], mods)
            for k in range(1, times + 1):
                await self.mouse('mousePressed', now['x'], now['y'], mods, k)
                await self.mouse('mouseReleased', now['x'], now['y'], mods, k)
            if not await self.ev('(() => { const m = window.__missed; window.__missed = false; window.__aim = null; return m; })()'):
                await self.turn()
                return

    def mouse(self, kind, x, y, mods=0, count=1, held=False):
        moved = kind == 'mouseMoved'
        return self.call('Input.dispatchMouseEvent', {'type': kind, 'x': x, 'y': y, 'button': 'none' if moved and not held else 'left', 'buttons': 1 if held or kind == 'mousePressed' else 0, 'clickCount': 0 if moved else count, 'modifiers': mods})

    async def drag(self, x, y, dx):
        """The mouse pressed at a place, moved sideways and let go."""
        await self.mouse('mouseMoved', x, y)
        await self.mouse('mousePressed', x, y)
        for k in range(1, 6):
            await self.mouse('mouseMoved', x + dx * k / 5, y, held=True)
        await self.mouse('mouseReleased', x + dx, y)
        await self.turn()

    async def key(self, name, mods=0):
        code, id_, text = KEYS[name]
        plain = text and not mods & (CTRL | META | ALT)
        down = {'type': 'keyDown' if plain else 'rawKeyDown', 'key': name, 'code': id_, 'windowsVirtualKeyCode': code, 'modifiers': mods, **({'text': text} if plain else {})}
        await self.call('Input.dispatchKeyEvent', down)
        await self.call('Input.dispatchKeyEvent', {'type': 'keyUp', 'key': name, 'code': id_, 'windowsVirtualKeyCode': code, 'modifiers': mods})
        await self.turn()

    async def enter(self, sel):
        """What a selector finds, come to by the keyboard and pressed with Enter. (A mouse's press gives a button no focus in Safari.)"""
        await self.need(f'!!document.querySelector({json.dumps(sel)})?.getClientRects().length', f'something to press at {sel}')
        await self.ev(f'document.querySelector({json.dumps(sel)}).focus()')
        await self.key('Enter')

    async def type(self, sel, text, leave='Tab'):
        """A field pressed, what it has selected, a text typed in its place, and the field left by a key, or not."""
        await self.press(sel)
        await self.ev(f'document.querySelector({json.dumps(sel)}).select()')
        if text:
            await self.call('Input.insertText', {'text': text})
        else:
            await self.key('Delete')
        if leave:
            await self.key(leave)

    async def choose(self, sel, value):
        """A choice of a list taken, as the list tells the page."""
        got = await self.ev(f"(() => {{ const e = document.querySelector({json.dumps(sel)}); e.value = {json.dumps(value)}; if (e.value !== {json.dumps(value)}) return 'there is no such choice'; e.dispatchEvent(new Event('input', {{ bubbles: true }})); e.dispatchEvent(new Event('change', {{ bubbles: true }})); return true; }})()")
        if got is not True:
            raise RuntimeError(f'{sel} has no {value!r}: {got!r}')
        await self.turn()

    async def files(self, sel, paths):
        """Files chosen in a file field."""
        root = (await self.call('DOM.getDocument'))['root']['nodeId']
        node = (await self.call('DOM.querySelector', {'nodeId': root, 'selector': sel}))['nodeId']
        await self.call('DOM.setFileInputFiles', {'nodeId': node, 'files': paths})

    async def drop(self, paths, x=700, y=500):
        """Files brought over the page and let go of there; whether it said, while they were over it, what it takes."""
        data = {'items': [], 'files': paths, 'dragOperationsMask': 1}
        for kind in ('dragEnter', 'dragOver'):
            await self.call('Input.dispatchDragEvent', {'type': kind, 'x': x, 'y': y, 'data': data})
        shown = await self.seen('#sfDrop')
        await self.call('Input.dispatchDragEvent', {'type': 'drop', 'x': x, 'y': y, 'data': data})
        return shown

    async def paste(self, text, at='body'):
        """Cells pasted where a selector says, as the clipboard hands them over."""
        await self.ev(f"(() => {{ const e = new Event('paste', {{ bubbles: true, cancelable: true }}); Object.defineProperty(e, 'clipboardData', {{ value: {{ getData: () => {json.dumps(text)} }} }}); document.querySelector({json.dumps(at)}).dispatchEvent(e); }})()")

    async def tab(self, name):
        await self.press(f'#sfTab-{name}')
        await self.need(f"SFUI.state.tab === '{name}' && !document.getElementById('pane-{name}').hidden", f'the {name} tab')
        await self.turn()

    async def run(self):
        """Run pressed, and the run done."""
        before = await self.ev('SFUI.state.result?.made ?? null')
        await self.press('#sfRun')
        await self.need(f'!SFUI.state.running && !!SFUI.state.result && SFUI.state.result.made !== {json.dumps(before)}', 'the run')
        await self.turn()

    async def entry(self, tab, label):
        """An entry of a tab's Export menu, by its name."""
        await self.press(f'#pane-{tab} [popovertarget="sfExport-{tab}"]')
        i = await self.ev(f"[...document.querySelectorAll('#sfExport-{tab} .sf-menu-item')].find((b) => b.textContent === {json.dumps(label)})?.dataset.i")
        if i is None:
            raise RuntimeError(f'the menu of {tab} has no {label}')
        await self.press(f'#sfExport-{tab} [data-i="{i}"]')

    async def saved(self, do, what):
        """The file that comes of what is done: (name, bytes)."""
        n = await self.ev('window.__saved.length')
        await do
        await self.need(f'window.__saved.length > {n}', what)
        name, data = await self.ev(f'window.__bytes({n})')
        return name, base64.b64decode(data)

    def save(self, tab, label):
        return self.saved(self.entry(tab, label), f'the file {label} of {tab}')

    async def rows(self, tab, label='CSV', mark=','):
        """A tab's CSV file as rows, numbers as numbers."""
        _, data = await self.save(tab, label)
        return rows_of(data.decode('utf-8-sig'), mark)

    async def copied(self, tab):
        """What a tab copies for a spreadsheet: (its rows, whether the clipboard was asked in the press)."""
        await self.ev('window.__clip.text = null')
        await self.entry(tab, 'Copy for a spreadsheet')
        await self.need('window.__clip.text !== null', f'the copy of {tab}')
        got = await self.ev('window.__clip')
        return [[num(c) for c in line.split('\t')] for line in got['text'].split('\n')], got['inPress']


# ---------------------------------------------------------------------------
# What the page writes, read
# ---------------------------------------------------------------------------
def num(text):
    """A cell's number, or its text."""
    try:
        return float(text)
    except ValueError:
        return text


def rows_of(text, mark=','):
    rows = [r for r in csv.reader(io.StringIO(text), delimiter=mark) if r]
    return [[num(c.replace(',', '.') if mark == ';' and re.fullmatch(r'-?\d+(,\d+)?(e-?\d+)?', c) else c) for c in r] for r in rows]


def shown(text):
    """A number as the page prints it, −8.13 or 1.23·10−5 or +0.02."""
    m = re.fullmatch(r'([+−]?)(?:([\d.]+))?(?:·?10([−]?\d+))?', text.replace(' %', ''))
    if not m or (m[2] is None and m[3] is None):
        return text
    return (-1 if m[1] == '−' else 1) * float(m[2] or 1) * 10 ** int((m[3] or '0').replace('−', '-'))


def sheets_of(data):
    """The sheets of a workbook the page wrote: {name: rows}."""
    ns = {'m': 'http://schemas.openxmlformats.org/spreadsheetml/2006/main'}
    rel = '{http://schemas.openxmlformats.org/officeDocument/2006/relationships}id'
    z = zipfile.ZipFile(io.BytesIO(data))
    names = z.namelist()
    texts = [''.join(t.text or '' for t in si.iter(f'{{{ns["m"]}}}t')) for si in ET.fromstring(z.read('xl/sharedStrings.xml')).findall('m:si', ns)] if 'xl/sharedStrings.xml' in names else []
    where = {r.get('Id'): r.get('Target') for r in ET.fromstring(z.read('xl/_rels/workbook.xml.rels'))}
    out = {}
    for s in ET.fromstring(z.read('xl/workbook.xml')).iter(f'{{{ns["m"]}}}sheet'):
        rows = []
        for row in ET.fromstring(z.read('xl/' + where[s.get(rel)].removeprefix('/xl/'))).iter(f'{{{ns["m"]}}}row'):
            cells = []
            for c in row.findall('m:c', ns):
                at = 0
                for ch in re.match(r'[A-Z]+', c.get('r'))[0]:
                    at = 26 * at + ord(ch) - 64
                cells += [None] * (at - 1 - len(cells))
                v = c.find('m:v', ns)
                text = ''.join(t.text or '' for t in c.iter(f'{{{ns["m"]}}}t'))
                cells.append(text if c.get('t') == 'inlineStr' else None if v is None else texts[int(v.text)] if c.get('t') == 's' else v.text if c.get('t') == 'str' else float(v.text))
            rows.append(cells)
        out[s.get('name')] = rows
    return out


# ---------------------------------------------------------------------------
# The figures, worked out from the realisations
# ---------------------------------------------------------------------------
ELEMENTS = 'Sr Ra Zr Nb Tc Ni Pd Ag Sn Se Th Pa U Np Pu Am Cm Sm Ho Pb'.split()


def quantile(s, p):
    """Of a list in order, by the line between the two values next to the place."""
    h = (len(s) - 1) * p
    k = min(int(h), len(s) - 2) if len(s) > 1 else 0
    return s[k] + (h - k) * (s[k + 1] - s[k]) if len(s) > 1 else s[0]


def ranks(a):
    order = sorted(range(len(a)), key=a.__getitem__)
    out = [0.0] * len(a)
    i = 0
    while i < len(a):
        j = i
        while j + 1 < len(a) and a[order[j + 1]] == a[order[i]]:
            j += 1
        for k in range(i, j + 1):
            out[order[k]] = (i + j) / 2 + 1
        i = j + 1
    return out


def spearman(a, b):
    x, y = ranks(a), ranks(b)
    mx, my = sum(x) / len(x), sum(y) / len(y)
    return sum((p - mx) * (q - my) for p, q in zip(x, y)) / math.sqrt(sum((p - mx) ** 2 for p in x) * sum((q - my) ** 2 for q in y))


def distance(a, b):
    """Kolmogorov and Smirnov's between two samples."""
    a, b = sorted(a), sorted(b)
    i = j = 0
    most = 0.0
    while i < len(a) and j < len(b):
        x = min(a[i], b[j])
        while i < len(a) and a[i] <= x:
            i += 1
        while j < len(b) and b[j] <= x:
            j += 1
        most = max(most, abs(i / len(a) - j / len(b)))
    return most


def chance(d, n, m):
    """How often two samples of one distribution, of n and m values, are so far apart: Kolmogorov's series with Stephens' correction."""
    e = math.sqrt(n * m / (n + m))
    x = (e + 0.12 + 0.11 / e) * d
    return min(1, 2 * sum((-1) ** (k - 1) * math.exp(-2 * k * k * x * x) for k in range(1, 101)))


class Samples:
    """The realisations of a run, from the CSV file of the Samples tab."""

    def __init__(self, rows):
        head = rows[0]
        self.head, self.rows, self.n = head, rows[1:], len(rows) - 1
        self.elements = [h.split(' ')[0] for h in head[3:] if h.endswith('(mol/kg)')]
        self.S = {el: [r[head.index(f'{el} (mol/kg)')] for r in rows[1:]] for el in self.elements}
        self.solid = {el: [r[head.index(f'{el} solid')] for r in rows[1:]] for el in self.elements}
        self.water = [int(r[1]) for r in rows[1:]]
        self.name = [r[2] for r in rows[1:]]
        self.logs = {el: [math.log10(x) for x in v] for el, v in self.S.items()}
        self.order = {el: sorted(v) for el, v in self.logs.items()}

    def p(self, el, p):
        return quantile(self.order[el], p / 100)


async def samples(p):
    return Samples(await p.rows('samples'))


def percent(share):
    """As the page prints a share: whole per cent, and tenths where it is all but none or all but all."""
    x = 100 * share
    return '0' if x <= 0 else '100' if x >= 100 else '<0.1' if x < 0.1 else '>99.9' if x > 99.9 else f'{x:.1f}' if x < 1 or x > 99 else str(math.floor(x + 0.5))


def solids_of(s, el):
    """What the summary has to say of the solids of an element."""
    there = sorted(((s.solid[el].count(x) / s.n, x.replace('(am,aged)', '(am, aged)')) for x in set(s.solid[el])), key=lambda x: -x[0])
    named = [x for i, x in enumerate(there) if i == 0 or x[0] >= 0.005]
    rest = len(there) - len(named)
    return [name + (f' {percent(share)} %' if len(there) > 1 else '') for share, name in named] + ([f'{rest} other{"s" if rest > 1 else ""}, under 0.5 %'] if rest else [])


# ---------------------------------------------------------------------------
# Files to open
# ---------------------------------------------------------------------------
def workbook(sheets, rels=True):
    """A workbook of sheets [(name, rows)], each row a list of (cell, value)
    pairs: text written inline as it is given (entities and all), numbers
    as numbers. Without rels, no xl/_rels/workbook.xml.rels."""
    ns = 'xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"'
    rns = 'xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"'
    out = io.BytesIO()
    with zipfile.ZipFile(out, 'w', zipfile.ZIP_DEFLATED) as z:
        z.writestr('[Content_Types].xml', '<?xml version="1.0"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">'
                   '<Default Extension="xml" ContentType="application/xml"/></Types>')
        z.writestr('xl/workbook.xml', f'<?xml version="1.0"?><workbook {ns} {rns}><sheets>'
                   + ''.join(f'<sheet name="{n}" sheetId="{k + 1}" r:id="rId{k + 1}"/>' for k, (n, _) in enumerate(sheets)) + '</sheets></workbook>')
        if rels:
            z.writestr('xl/_rels/workbook.xml.rels', '<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
                       + ''.join(f'<Relationship Id="rId{k + 1}" Target="worksheets/sheet{k + 1}.xml"/>' for k in range(len(sheets))) + '</Relationships>')
        for k, (_, rows) in enumerate(sheets):
            cells = lambda row: ''.join(f'<c r="{ref}"><v>{v}</v></c>' if isinstance(v, (int, float)) else f'<c r="{ref}" t="inlineStr"><is><t>{v}</t></is></c>' for ref, v in row)
            z.writestr(f'xl/worksheets/sheet{k + 1}.xml', f'<?xml version="1.0"?><worksheet {ns}><sheetData>'
                       + ''.join(f'<row>{cells(row)}</row>' for row in rows) + '</sheetData></worksheet>')
    return out.getvalue()


def grid(rows, first=1):
    """Rows of plain values as a workbook's: [[(cell, value)]]."""
    return [[(f'{chr(65 + c)}{first + r}', v) for c, v in enumerate(row) if v != ''] for r, row in enumerate(rows)]


class Folder:
    """Files of the test's, in a folder that goes with it."""

    def __init__(self):
        self.t = tempfile.TemporaryDirectory(prefix='sf-ui-')

    def put(self, name, content):
        path = os.path.join(self.t.name, name)
        with open(path, 'wb') as f:
            f.write(content.encode() if isinstance(content, str) else content)
        return path


# Two waters as a laboratory gives them, decimal commas and mg/L, and headings that begin as an ion's symbol does.
LABORATORY = '''Name;Site;Climate;pH;Ca (mg/L);Mg (mg/L);Na (mg/L);K (mg/L);Cl (mg/L);SO4 (mg/L);HCO3 (mg/L);SiO2 (mg/L);Eh (mV);Fe (mg/L)
KFM01A;Forsmark;Temperate;7,65;874;142;1740;25,6;4562;315;61;10,3;-195;0,953
KLX13A;Laxemar;Glacial;8,4;12;2,1;90;1,9;60;<0,5;210;8,8;-287;0,02
KLX99;Laxemar;Glacial;84;12;2,1;90;1,9;60;0,5;210;8,8;-287;0,02
'''
WEIGHT = {'Ca': 40.078, 'Mg': 24.305, 'Cl': 35.453, 'Na': 22.98977, 'K': 39.0983, 'SO4': 96.06, 'HCO3': 61.0168, 'SiO2': 60.0843, 'Fe': 55.845}


def start(**more):
    """What a part begins from: the six waters of TR-10-61, and few realisations of them."""
    out = {'example': 'tr1061range', 'run': {'n': FEW}}
    for k, v in more.items():
        out[k] = {**out[k], **v} if isinstance(v, dict) and k in out else v
    return out


# ---------------------------------------------------------------------------
# The parts
# ---------------------------------------------------------------------------
# Chrome's rule for a control inside a <summary> ("An interactive element was
# found within a <summary> element"): the summaries that break it, or ''.
NO_CONTROL_IN_SUMMARY = (
    "[...document.querySelectorAll('summary')].filter((s) => s.querySelector('a[href], audio[controls], button,"
    " details, embed, iframe, img[usemap], input:not([type=hidden]), label, object[usemap], select, textarea,"
    " video[controls], [tabindex], [contenteditable]')).map((s) => s.textContent.trim()).join(' | ')")
# The headings whose (i), in the slot before their <details>, is not centred
# on the summary's line and at its end, or ''.
HEADING_I_OFF = (
    "[...document.querySelectorAll('.kvot-info-sec > details')].filter((d) => {"
    " const s = d.querySelector(':scope > summary');"
    " const b = d.previousElementSibling && d.previousElementSibling.querySelector('.info-btn');"
    " if (!s || !b || !s.getClientRects().length) return !b;"
    " const cs = getComputedStyle(s), r = s.getBoundingClientRect(), q = b.getBoundingClientRect();"
    " const px = (v) => parseFloat(v) || 0;"
    " const top = r.top + px(cs.borderTopWidth) + px(cs.paddingTop);"
    " const bottom = r.bottom - px(cs.borderBottomWidth) - px(cs.paddingBottom);"
    " const right = r.right - px(cs.borderRightWidth) - px(cs.paddingRight);"
    " return Math.abs((q.top + q.bottom) / 2 - (top + bottom) / 2) > 0.5 || Math.abs(q.right - right) > 0.5;"
    "}).map((d) => d.querySelector('summary').textContent.trim()).join(' | ')")
# Ids that are there twice; what has none of the ways a control is named by; and buttons that say what they open.
DOUBLE_IDS = "(() => { const n = {}; document.querySelectorAll('[id]').forEach((e) => { n[e.id] = (n[e.id] || 0) + 1; }); return Object.keys(n).filter((k) => n[k] > 1).join(' '); })()"
NAMELESS = ("[...document.querySelectorAll('.sf input:not([type=file]), .sf select, .sf textarea, .sf button, dialog input, dialog select')].filter((e) => e.getClientRects().length"
            " && !(e.getAttribute('aria-label') || document.getElementById((e.getAttribute('aria-labelledby') || ' ').split(' ')[0]) || (e.labels && [...e.labels].some((l) => l.textContent.trim())) || (e.tagName === 'BUTTON' && e.textContent.trim())))"
            ".map((e) => e.outerHTML.slice(0, 90)).join(' | ')")
# What of the open tab, of the settings and of a box over them reaches out of the window, but for what moves sideways in
# a box that does not (a wide table, the row of tabs), or ''.
TOO_WIDE = """(() => { const out = document.documentElement.scrollWidth > innerWidth ? [`the page, ${document.documentElement.scrollWidth}`] : [];
  const moves = (e) => { for (let a = e.parentElement; a && a !== document.body; a = a.parentElement) if (/auto|scroll|hidden/.test(getComputedStyle(a).overflowX) && a.getBoundingClientRect().right <= innerWidth + 1) return true; return false; };
  for (const e of document.querySelectorAll('.sf-pane:not([hidden]) *, .sf-side *, dialog[open] *')) {
    const r = e.getBoundingClientRect();
    if (r.width && (r.right > innerWidth + 1 || r.left < -1) && !moves(e) && !e.closest('svg, [popover]') && getComputedStyle(e).visibility !== 'hidden') out.push(`${e.id || e.className || e.tagName} ${Math.round(r.right)}`);
  }
  return out.slice(0, 4).join('; '); })()"""
TABS = ['summary', 'dist', 'sens', 'samples', 'compare', 'water', 'sweep', 'table', 'data', 'help']


async def part_first(p):
    await p.open()
    p.check('a first visit has the waters of TR-10-61 that are in the range, and a run of them', [await p.said('6,916 realisations in'), await p.text('#sfWaterCount'), await p.value('#sfExample')], ['6,916 realisations in', '6 waters', 'tr1061range'])
    p.check('the summary has a line for every element', [r[0] for r in await p.cells('#sfSumTable')], ELEMENTS)
    p.check('every (i) has its text, and every text its place in the Help', await p.ev("(() => { const a = KvotInfo.audit(); return [a.noTopic, a.brokenMore, a.inSummary, a.buttons === a.slots]; })()"), [[], [], [], True])
    p.check('no control is inside a <summary>', await p.ev(NO_CONTROL_IN_SUMMARY), '')
    p.check('each heading’s (i) is centred on its line, at its end', await p.ev(HEADING_I_OFF), '')
    wide, unnamed = [], []
    for name in TABS:
        await p.tab(name)
        wide.append(await p.ev(TOO_WIDE))
        unnamed.append(await p.ev(NAMELESS))
        p.check(f'the {name} tab draws without an error, and is named by its button', [p.errors, await p.ev(f"document.getElementById('pane-{name}').getAttribute('aria-labelledby')"), await p.ev(f"document.getElementById('pane-{name}').innerText.trim().length > 40")], [[], f'sfTab-{name}', True])
    p.check('nothing on them is wider than the window', [x for x in wide if x], [])
    p.check('and every field and button has a name', [x for x in unnamed if x], [])
    p.check('no id is there twice', await p.ev(DOUBLE_IDS), '')
    p.check('a share is said to be none or all only where it is', await p.ev('[0, 0.0005, 0.005, 0.12, 0.995, 0.9995, 1].map((x) => SFUI.percent(x))'), ['0', '<0.1', '0.5', '12', '99.5', '>99.9', '100'])
    # The colours: those of the page, and in a file the light ones whatever the page has.
    await p.tab('dist')
    paper = "document.getElementById('sfChartDist')._fullLayout.paper_bgcolor"
    light = await p.ev(paper)
    await p.press('.theme-toggle:not(.kvot-fullonly)')
    p.check('a chart follows the page’s colours', [light, await p.settle(paper, '#0d1015', 20)], ['#ffffff', '#0d1015'])
    await p.choose('#sfDistEl', 'Am')
    name, data = await p.save('dist', 'SVG drawing')
    text = data.decode()
    p.check('a drawing saved from the dark page is in the light colours, with the names of the solids in it',
            [name, 'rgb(255, 255, 255)' in text, '13, 16, 21' in text, 'rgb(37, 125, 224)' in text, 'rgb(51, 140, 237)' in text, text.count('class="legendtext"')], ['simplefunctions_Am_hist.svg', True, False, True, False, 4])
    name, data = await p.save('dist', 'PNG picture')
    p.check('and so is a picture', [name, data[:8]], ['simplefunctions_Am_hist.png', b'\x89PNG\r\n\x1a\n'])


async def part_settings(p):
    await p.open(start())
    n, stale, strip = '#sfN', "!document.getElementById('sfStale').hidden", '#sfStaleText'
    # What is typed in a field for a whole number
    got = []
    for text in ('1,5', 'abc', '0', '2000000', ''):
        await p.type(n, text)
        got.append([await p.value(n), await p.why(n), await p.ev('SFUI.state.run.n')])
    p.check('what is no number of realisations is refused in words, left in the field and not taken', got, [
        ['1,5', '“1,5” is not a whole number.', FEW], ['abc', '“abc” is not a whole number from 1 to 1,000,000.', FEW],
        ['0', 'Type a whole number from 1 to 1,000,000.', FEW], ['2000000', 'Type a whole number from 1 to 1,000,000.', FEW], ['', 'Type a whole number from 1 to 1,000,000.', FEW]])
    await p.type(n, '1 000')
    p.check('thousands parted by a blank are read, and what was refused is forgotten', [await p.ev('SFUI.state.run.n'), await p.why(n)], [1000, None])
    p.check('the results are said to be of other settings, and which', [await p.until(stale), await p.text(strip), len(await p.cells('#sfSumTable'))], [True, 'Changed since this run: Realisations.', 20])
    await p.type('#sfSeed', '7')
    p.check('both of them', await p.settle(f"window.__text(document.querySelector('{strip}'))", 'Changed since this run: Realisations, Seed.', 10), 'Changed since this run: Realisations, Seed.')
    await p.type(n, str(FEW))
    await p.type('#sfSeed', '1')
    p.check('and the results true again when they are set back', [await p.said('The settings are those of the results again.'), await p.settle(stale, False)], ['The settings are those of the results again.', False])
    await p.press('#sfAddMg')
    p.check('what is added to the calcium is a setting like the others', [await p.until(stale), await p.text(strip), await p.press('#sfAddMg'), await p.settle(stale, False)], [True, 'Changed since this run: Mg added to Ca.', None, False])
    # A run by the keyboard takes what is typed and not yet left
    await p.type(n, '500', leave=None)
    await p.key('Enter', META)
    p.check('⌘ Enter in a field takes what is typed there, and runs', await p.said('500 realisations in'), '500 realisations in')
    await p.idle()
    await p.type(n, '600', leave=None)
    await p.key('Enter', CTRL)
    p.check('and so does Ctrl+Enter', await p.said('600 realisations in'), '600 realisations in')
    await p.idle()
    await p.ev("(() => { SFPage.run(); const f = document.getElementById('sfSeed'); f.value = '9'; f.dispatchEvent(new Event('change', { bubbles: true })); })()")
    await p.idle()
    p.check('a setting changed while a run is being made is not that run’s', [await p.ev('SFUI.state.result.cfg.seed'), await p.until(stale), await p.text(strip)], [1, True, 'Changed since this run: Seed.'])
    await p.type('#sfSeed', '1')
    # The draw
    await p.choose('#sfDraw', 'randnorep')
    await p.press('#sfRun')
    p.check('without replacement no more can be drawn than there are', [await p.said('Without replacement'), await p.status()], ['Without replacement', 'Without replacement no more than 6 realisations can be drawn from 6 waters.'])
    await p.type(n, '6')
    await p.run()
    p.check('six of six: each once', sorted((await samples(p)).water if await p.tab('samples') is None else []), [1, 2, 3, 4, 5, 6])
    await p.choose('#sfDraw', 'inorder')
    await p.type(n, '8')
    await p.run()
    s = await samples(p)
    p.check('in table order: from the first again after the last', [s.water, s.name[:3]], [[1, 2, 3, 4, 5, 6, 1, 2], ['Forsmark', 'Laxemar', 'Finnsjön']])
    await p.choose('#sfDraw', 'fixed')
    p.check('one water only: chosen by its name', [await p.seen('#sfFixed'), await p.seen('#sfFixedAt'), await p.ev("[...document.getElementById('sfFixed').options].slice(0, 3).map((o) => o.text)")], [True, False, ['1. Forsmark', '2. Laxemar', '3. Finnsjön']])
    await p.choose('#sfFixed', '4')
    await p.type(n, str(FEW))
    await p.run()
    s = await samples(p)
    p.check('and every realisation takes it', [set(s.water), set(s.name)], [{5}, {'Grimsel (interacted glacial meltwater)'}])
    await p.press('#sfVaryTD')
    await p.run()
    s = await samples(p)
    p.check('with the constants not sampled there is one solubility', [len(set(s.S['U'])), len(set(s.S['Th']))], [1, 1])
    await p.press('#sfVaryTD')
    await p.choose('#sfDraw', 'randrep')
    # The limit and the units
    await p.press('#sec-output > summary')
    limit = '#sfLimit'
    got = []
    for text in ('-1', '0', 'ten', '0,02'):
        await p.type(limit, text)
        got.append([await p.why(limit), await p.ev('SFUI.state.options.limit'), await p.value(limit)])
    p.check('the limit takes a decimal comma, and nothing that is none', got, [['Type a number above 0 and not above 1,000,000.', 0.01, '-1'], ['Type a number above 0 and not above 1,000,000.', 0.01, '0'], ['“ten” is not a number.', 0.01, 'ten'], [None, 0.02, '0,02']])
    await p.run()
    await p.tab('summary')
    a = [r[2:5] for r in await p.cells('#sfSumTable')]
    await p.choose('#sfUnits', 'molm3')
    p.near('in mol/m³ every log is higher by three', [shown(x) for r in await p.cells('#sfSumTable') for x in r[2:5]], [shown(x) + 3 for r in a for x in r], 1.01e-2)
    p.check('and the results are the same still', await p.ev(stale), False)
    await p.choose('#sfUnits', 'molkg')
    # Version A
    await p.choose('#sfExample', 'tr1061ex')
    await p.choose('#sfVersion', 'A')
    await p.tab('water')
    p.check('TR-10-61’s example with Version A: U −8.13 under UO2·2H2O(am), as in its table 3-2', await p.ev("(() => { const tr = [...document.querySelectorAll('#sfWaterTable tbody tr')].find((r) => window.__text(r.cells[0]) === 'U'); return [window.__text(tr.cells[2]), window.__text(tr.cells[4])]; })()"), ['−8.13', 'UO2·2H2O(am)'])
    await p.choose('#sfExample', 'tr1061')
    await p.press('#sfRun')
    p.check('waters without an Eh are named when Version A is asked of them', [await p.said('Version A takes'), await p.status()], ['Version A takes', 'Version A takes the Eh and the total iron of every water, and Cement pore water, with 2 more, has no Eh. Choose Version B, or a table that has them.'])
    await p.choose('#sfVersion', 'B')
    # Stop
    await p.run()
    made = await p.ev('SFUI.state.result.made')
    await p.type(n, '1000000')
    await p.press('#sfRun')
    await p.need("!document.getElementById('sfStop').hidden && document.getElementById('sfRun').hidden", 'Stop')
    p.check('while it runs, what would start another is not to be pressed', await p.ev("[...document.querySelectorAll('[data-idle]')].every((b) => b.disabled)"))
    await p.press('#sfStop')
    p.check('Stop stops a run, and what there was stays', [await p.said('The run was stopped. The results are those of the run before.'), await p.ev('SFUI.state.result.made'), await p.seen('#sfRun'), await p.seen('#sfStop'), await p.ev("[...document.querySelectorAll('[data-idle]')].some((b) => b.disabled)")],
            ['The run was stopped. The results are those of the run before.', made, True, False, False])


async def part_summary(p):
    await p.open(start())
    s = await in_tab(p, 'samples', samples)
    await p.tab('summary')
    head = lambda: p.ev("[...document.querySelectorAll('#sfSumTable thead th')].map((t) => window.__text(t))")
    rows = await p.cells('#sfSumTable')
    p.near('the percentiles are those of the realisations', [shown(x) for r in rows for x in r[2:5]], [s.p(el, q) for el in ELEMENTS for q in (5, 50, 95)], 5.1e-3)
    p.near('and so are they in the CSV file, in full', [x for r in (await p.rows('summary'))[1:] for x in r[1:5]], [v for el in ELEMENTS for v in (s.p(el, 5), s.p(el, 50), s.p(el, 95), s.p(el, 95) - s.p(el, 5))])
    p.check('and each solid that controls, the one that does so most first, with its share where there are more', await p.ev("[...document.querySelectorAll('#sfSumTable tbody tr')].map((r) => [...r.querySelectorAll('.sf-solids > span')].map((x) => window.__text(x)))"), [solids_of(s, el) for el in ELEMENTS])
    # What is shown of them
    await p.choose('[name="summary-set"]', 'all')
    rows = await p.cells('#sfSumTable')
    mean = {el: sum(s.logs[el]) / s.n for el in ELEMENTS}
    want = [v for el in ELEMENTS for v in (s.order[el][0], s.p(el, 1), s.p(el, 5), s.p(el, 25), s.p(el, 50), s.p(el, 75), s.p(el, 95), s.p(el, 99), s.order[el][-1], mean[el])]
    p.near('from the least to the largest, with the mean', [shown(x) for r in rows for x in r[2:12]], want, 5.1e-3)
    p.near('and the standard deviation', [shown(r[12]) for r in rows], [math.sqrt(sum((x - mean[el]) ** 2 for x in s.logs[el]) / (s.n - 1)) for el in ELEMENTS], 5.1e-4)
    await p.choose('[name="summary-set"]', 'own')
    own = '#sfSumOwn'
    p.check('percentiles of one’s own begin with three', [await p.value(own), (await head())[2:5]], ['10, 50, 90', ['P10', 'P50', 'P90']])
    await p.type(own, '2,5; 50; 97,5')
    p.check('typed with decimal commas', (await head())[2:5], ['P2.5', 'P50', 'P97.5'])
    p.near('and as good as the others', [shown(r[2]) for r in await p.cells('#sfSumTable')], [s.p(el, 2.5) for el in ELEMENTS], 5.1e-3)
    await p.type(own, '10, 120')
    p.check('one over a hundred is refused, and the ones before stay', [await p.why(own), await p.value(own), (await head())[2:5]], ['Type percentiles from 0 to 100, parted by commas or semicolons.', '10, 120', ['P2.5', 'P50', 'P97.5']])
    await p.type(own, '5 95')
    p.check('blanks part them too', [await p.why(own), (await head())[2:4]], [None, ['P5', 'P95']])
    await p.choose('[name="summary-set"]', '3')
    await p.choose('[name="summary-as"]', 'value')
    got = [shown(x) for r in await p.cells('#sfSumTable') for x in r[2:5]]
    p.near('as numbers', [math.log10(x) for x in got], [s.p(el, q) for el in ELEMENTS for q in (5, 50, 95)], 2.3e-3)
    await p.choose('#sfUnits', 'molm3')
    rows = await p.rows('summary')
    p.check('in the file in the units chosen', rows[0][:4], ['Element', 'P5 (mol/m³)', 'P50 (mol/m³)', 'P95 (mol/m³)'])
    p.near('as large as they are in them', [math.log10(x) - 3 for r in rows[1:] for x in r[1:4]], [s.p(el, q) for el in ELEMENTS for q in (5, 50, 95)])
    await p.choose('#sfUnits', 'molkg')
    await p.choose('[name="summary-as"]', 'log')
    await p.press('[name="summary-limits"]')
    name, data = await p.save('summary', 'Excel')
    book = sheets_of(data)
    p.check('the workbook has the settings, the percentiles and the solids', [name, list(book), [r[0] for r in book['Percentiles'][1:21]], book['Settings'][0]], ['simplefunctions_summary.xlsx', ['Settings', 'Percentiles', 'Solids'], ELEMENTS, ['Setting', 'Value']])
    at = {h: i for i, h in enumerate(book['Percentiles'][0])}
    low, high = zip(*((r[at['P50 from']], r[at['P50 to']]) for r in book['Percentiles'][1:21]))
    ranked = [[s.order[el].index(min(s.order[el], key=lambda v: abs(v - x))) + 1 for el, x in zip(ELEMENTS, side)] for side in (low, high)]
    p.check('the limits of a middle value are two of the realisations, as far from the middle one on either side', [len(set(ranked[0])), len(set(ranked[1])), ranked[0][0] + ranked[1][0]], [1, 1, s.n + 1])
    text = [re.search(r'(−[\d.]+) to (−[\d.]+)', r[3]) for r in await p.cells('#sfSumTable')]
    p.near('and the table has the same', [shown(m[1]) for m in text], list(low), 5.1e-3)
    await p.press('[name="summary-limits"]')
    # The order
    first, sort = lambda: p.ev("[...document.querySelectorAll('#sfSumTable tbody tr')].slice(0, 20).map((r) => window.__text(r.cells[0]))"), '#sfSumTable [data-sort="p50"]'
    by = sorted(ELEMENTS, key=lambda el: s.p(el, 50))
    aria = lambda: p.ev(f"document.querySelector('{sort}').closest('th').getAttribute('aria-sort')")
    got = []
    for _ in range(3):
        await p.press(sort)
        got.append([await first(), await aria()])
    p.check('a heading sorts, downwards, then upwards, then not', got, [[by[::-1], 'descending'], [by, 'ascending'], [ELEMENTS, None]])
    await p.enter(sort)
    await p.key('Enter')
    p.check('the keyboard stays on the heading it pressed', [await p.ev("document.activeElement.dataset.sort"), await aria()], ['p50', 'ascending'])
    await p.key('Enter')
    # Copied
    rows, in_press = await p.copied('summary')
    p.check('a copy has the table’s cells, and asks for the clipboard in the press', [rows[0][:4], [r[0] for r in rows[1:]], in_press, await p.said('Copied: 20 rows, to paste in a spreadsheet.')], [['Element', 'P5 (log10 mol/kg)', 'P50 (log10 mol/kg)', 'P95 (log10 mol/kg)'], ELEMENTS, True, 'Copied: 20 rows, to paste in a spreadsheet.'])
    await p.ev('window.__clip.refuse = true; document.execCommand = () => false')
    await p.entry('summary', 'Copy for a spreadsheet')
    p.check('one the browser refuses is said', await p.said('The browser did not allow the copy.'), 'The browser did not allow the copy.')
    # The split, with the constants alone in the water that is looked at
    await p.tab('water')
    await p.type('#sfWaterRow', '2')
    await p.tab('summary')
    await p.press('#sfSplit')
    p.check('the variability is split', await p.said('Split: the groundwater alone, and the constants alone in Laxemar, 400 realisations each.'), 'Split: the groundwater alone, and the constants alone in Laxemar, 400 realisations each.')
    rows = {r[0]: r for r in await p.cells('#sfSumTable')}
    p.check('uranium’s spread is the constants’, and strontium’s the waters’', [rows['U'][8].split(',')[0], rows['Sr'][8].split(',')[0], await p.seen('#sfSplit')], ['the constants', 'the waters', False])
    _, data = await p.save('summary', 'Excel')
    split = sheets_of(data)['Split']
    p.near('and in the workbook in full', [r[1] for r in split[1:]], [s.p(el, 95) - s.p(el, 5) for el in ELEMENTS])
    # The chart
    await p.press('[data-view="summary.show"] [data-value="chart"]')
    host = "document.getElementById('sfChartSum')"
    p.check('the chart has a box to each of the three, and is one picture with a name', [await p.ev(f'{host}.data.map((t) => [t.type, t.x.length])'), await p.ev(f"{host}.getAttribute('role')"), (await p.ev(f"{host}.getAttribute('aria-label')"))[:33]], [[['box', 20]] * 3, 'img', 'The solubility of each element: t'])
    p.near('whose middle lines are the P50', await p.ev(f'{host}.data[0].median'), [s.p(el, 50) for el in ELEMENTS])
    await p.press('[data-view="summary.show"] [data-value="table"]')
    # What is worth knowing of the waters drawn
    await p.choose('#sfExample', 'tr1061')
    await p.run()
    waters, drawn = await p.ev('SFUI.waters().map((w) => [w.pH, w.I])'), await p.ev('[...SFUI.state.result.res.waterIndex]')
    odd, strong = [percent(sum(f(*waters[i]) for i in drawn) / len(drawn)) for f in (lambda pH, I: not 6 < pH < 11, lambda pH, I: I > 0.2)]
    notes = await p.text('#sfNotes')
    p.check('how many of the realisations have a water the tool was not built for', [f'{odd} % of the realisations have a water with a pH outside 6 to 11' in notes, f'{strong} % of the realisations have a water with an ionic strength above 0.2 mol/kg' in notes, odd != '0'], [True, True, True])
    await p.press('#sfSumTable [data-key="el:Th"]')
    p.check('an element pressed opens its distribution', [await p.ev('SFUI.state.tab'), await p.value('#sfDistEl')], ['dist', 'Th'])


async def in_tab(p, name, get):
    await p.tab(name)
    return await get(p)


async def part_dist(p):
    await p.open(start())
    s = await in_tab(p, 'samples', samples)
    await p.tab('dist')
    host = "document.getElementById('sfChartDist')"
    u = s.order['U']
    rows = await p.rows('dist')
    bars = [r[0:3] for r in rows[1:]]
    p.near('the bars are the shares between their edges', [b[2] for b in bars], [sum(b[0] <= x < b[1] or (x == b[1] and b is bars[-1]) for x in u) / s.n for b in bars])
    p.near('and make up all there is, a tenth of a log unit wide', [sum(b[2] for b in bars), min(b[1] - b[0] for b in bars), max(b[1] - b[0] for b in bars)], [1, 0.1, 0.1])
    await p.choose('#sfDistEl', 'Am')
    data = await p.ev(f'{host}.data.map((t) => t.y.reduce((a, b) => a + b, 0))')
    legend = await p.ev("[...document.querySelectorAll('#sfDistLegend > span')].map((x) => window.__text(x))")
    those = [(x, s.solid['Am'].count(x) / s.n) for x in await p.ev("SFUI.plan().elements.find((E) => E.el === 'Am').solids.map((x) => x.id)") if x in s.solid['Am']]
    p.check('a colour to each solid that controls, named with its share', [len(those) > 2, legend], [True, [f"{x.replace('(am,aged)', '(am, aged)')} {percent(k)} %" for x, k in those]])
    p.near('and as high as that', data, [100 * k for _, k in those])
    await p.choose('#sfDistEl', 'U')
    await p.choose('[name="dist-width"]', '0.5')
    p.near('in wider bins', [r[1] - r[0] for r in (await p.rows('dist'))[1:]], [0.5] * (math.ceil(u[-1] / 0.5) - math.floor(u[0] / 0.5)))
    await p.press('[data-view="dist.kind"] [data-value="cdf"]')
    rows = (await p.rows('dist'))[1:]
    p.near('the cumulative curve', [x for r in rows for x in r], [x for i, v in enumerate(u) for x in (v, (i + 1) / s.n)])
    p.check('what has to do with bars alone is not offered with it', [await p.seen('#sfDistPhaseWrap'), await p.seen('#sfDistWidthWrap')], [False, False])
    await p.press('[data-view="dist.kind"] [data-value="ccdf"]')
    y = await p.ev(f'{host}.data[0].y')
    p.near('the exceedance falls from all to the last one', [y[0], y[-1]], [1, 1 / s.n])
    await p.press('[data-view="dist.kind"] [data-value="hist"]')
    # Read off
    at, above, pc, value = '#sfDistAt', '#sfDistAbove', '#sfDistP', '#sfDistValue'
    middle = 10 ** s.p('U', 50)
    await p.type(at, f'{middle:.4e}'.replace('.', ','), leave=None)
    over = sum(x > math.log10(float(f'{middle:.4e}')) for x in u)
    p.check('the share above a solubility typed with a comma', await p.settle(f"window.__text(document.querySelector('{above}'))", f'{100 * over / s.n:.0f} %, {over} of {s.n}', 10), f'{100 * over / s.n:.0f} %, {over} of {s.n}')
    await p.choose('#sfUnits', 'molm3')
    await p.type(at, f'{1000 * middle:.4e}', leave=None)
    p.check('in mol/m³ that of a thousand times as much', [await p.text('#sfDistAtUnit'), await p.settle(f"window.__text(document.querySelector('{above}'))", f'{100 * over / s.n:.0f} %, {over} of {s.n}', 10)], ['mol/m³', f'{100 * over / s.n:.0f} %, {over} of {s.n}'])
    await p.choose('#sfUnits', 'molkg')
    await p.type(at, '2e-', leave=None)
    half = await p.text(above)
    await p.type(at, 'much', leave=None)
    p.check('a number on its way says nothing, and what is none is said to be none', [half, await p.text(above)], ['', 'not such a number'])
    await p.type(at, '')
    await p.type(pc, '97,5', leave=None)
    p.check('a percentile', (await p.text(value)).split(', log ')[1][:5], f'{s.p("U", 97.5):.2f}'.replace('-', '−'))
    # Fitted
    await p.press('[name="dist-fit"]')
    await p.need("/fitted: /.test(document.getElementById('sfDistLegend').textContent)", 'the fit')
    name, data = await p.save('dist', 'Fitted distributions')
    rows = rows_of(data.decode())
    p.check('a distribution is fitted to every element', [name, [r[0] for r in rows[1:]], {r[1] for r in rows[1:]} <= {'normal', 'skew-normal'}], ['simplefunctions_fits.csv', ELEMENTS, True])
    p.near('whose normal one has the mean and the spread of the logs', [x for r in rows[1:] for x in r[2:4]], [x for el in ELEMENTS for m in [sum(s.logs[el]) / s.n] for x in (m, math.sqrt(sum((v - m) ** 2 for v in s.logs[el]) / s.n))], 2e-4)
    p.check('the better one is the one whose criterion is the lower by more than 2, or the normal', [r[0] for r in rows[1:] if (r[1] == 'skew-normal') != (r[7] - r[8] > 2)], [])
    p.near('its curve is in the chart, with as much under it as under the bars', await p.ev(f"(() => {{ const t = {host}.data.find((x) => /^fitted/.test(x.name)); return t.y.reduce((a, y) => a + y, 0) * (t.x[1] - t.x[0]) / Number(SFUI.state.view.dist.width); }})()"), 100, 4)
    fits, got = {r[0]: r for r in rows[1:]}, []
    minus = lambda x: f'{x:.3f}'.replace('-', '−')
    for kind in ('normal', 'skew-normal'):
        r = next(r for r in fits.values() if r[1] == kind)
        await p.choose('#sfDistEl', r[0])
        want = f'fitted: normal, mean {minus(r[2])}, standard deviation {minus(r[3])}' if kind == 'normal' else f'fitted: skew-normal, ξ {minus(r[4])}, ω {minus(r[5])}, α '
        got.append(want in await p.text('#sfDistLegend') or [want, await p.text('#sfDistLegend')])
    p.check('and said in words, one of either kind', got, [True, True])
    # All of them
    await p.press('[data-view="dist.show"] [data-value="all"]')
    p.check('all the elements, small, each a button that says its figures', [await p.ev("[...document.querySelectorAll('#sfChartDistAll .sf-mini b')].map((b) => b.textContent)"), await p.ev("document.querySelector('#sfChartDistAll [data-el=U]').getAttribute('aria-label')")],
            [ELEMENTS, f'Uranium: P5 {s.p("U", 5):.2f}, P50 {s.p("U", 50):.2f}, P95 {s.p("U", 95):.2f}. Show it large'.replace('-', '−')])
    rows = await p.rows('dist')
    p.near('as shares in their file', [sum(r[k] for r in rows[1:]) for k in range(2, 22)], [1] * 20)
    name, data = await p.save('dist', 'SVG drawing')
    p.check('and in one drawing', [name, sum(f'<b>{el}</b>' in data.decode() or f'>{el}<' in data.decode() for el in ELEMENTS)], ['simplefunctions_all_hist.svg', 20])
    await p.press('#sfChartDistAll [data-el="Th"]')
    p.check('one pressed is shown large', [await p.value('#sfDistEl'), await p.ev("document.querySelector('[data-view=\"dist.show\"] [data-value=one]').getAttribute('aria-pressed')")], ['Th', 'true'])
    # Another run beside it
    p.check('with no other run nothing is offered to lay beside it', await p.seen('#sfDistOthersWrap'), False)
    await p.tab('summary')
    await p.press('#pane-summary [data-on-click="sf:keepRun"]')
    await p.type('#sfSeed', '2')
    await p.type('#sfN', '300')
    await p.run()
    await p.tab('dist')
    p.near('of another run every bar is a share of its own realisations', await p.ev(f"{host}.data.find((t) => t.name === 'Run 1').y.reduce((a, y) => a + y, 0) / 2"), 100)
    p.check('a run that was kept is drawn beside this one', [await p.seen('#sfDistOthersWrap'), await p.ev(f"{host}.data.some((t) => t.name === 'Run 1')"), [r[0] for r in await p.cells('#sfDistNote')]], [True, True, ['this run', 'Run 1']])
    await p.press('[name="dist-others"]')
    p.check('and left out when it is not wanted', await p.ev(f"{host}.data.some((t) => t.name === 'Run 1')"), False)


async def part_sens(p):
    await p.open(start())
    await p.tab('samples')
    s = await samples(p)
    _, data = await p.save('samples', 'Sampled constants')
    rows = rows_of(data.decode())
    K = {h: [r[i] for r in rows[1:]] for i, h in enumerate(rows[0]) if i > 1}
    p.check('the constants of every realisation are written', [len(rows) - 1, [int(r[1]) for r in rows[1:]] == s.water, len(K)], [s.n, True, 224])
    await p.tab('sens')
    waters = await p.ev("SFUI.waters().map((w) => ({ ...w }))")
    prop = {'pH': lambda w: w['pH'], 'I': lambda w: w['I'], **{k: (lambda w, k=k: math.log10(w[k])) for k in ('HCO3', 'SO4', 'Cl', 'Ca', 'Na', 'Si')}}
    of = lambda k: [prop[k](waters[i - 1]) for i in s.water]
    rows = await p.rows('sens')
    names = {'pH': 'pH', 'Ionic strength': 'I', 'free HCO3-': 'HCO3', 'SO4 total': 'SO4', 'Cl total': 'Cl', 'Ca total': 'Ca', 'Na total': 'Na'}
    want = [spearman(of(names[r[0]]) if r[1] == 'property of the water' else K[f'{"major" if r[2] == "Major ions" else r[2]}:{r[0]}'], s.logs['U']) for r in rows[1:]]
    p.near('the rank correlations of uranium, with every constant and property', [r[3] for r in rows[1:]], want)
    p.check('the strongest first', [abs(r[3]) for r in rows[1:]] == sorted((abs(r[3]) for r in rows[1:]), reverse=True))
    table = await p.cells('#sfSensTable')
    p.check('and twelve of them on the page', len(table), 12)
    p.near('with the same figures', [shown(r[1]) for r in table], [r[3] for r in rows[1:13]], 5.1e-3)
    p.check('over how many realisations, and what may be chance', (await p.text('#sfSensLine')).endswith('over 400 realisations. Within ±0.10 it may be chance.'))
    shown_ = []
    for top in ('25', 'all', '12'):
        await p.choose('[name="sens-top"]', top)
        shown_.append(len(await p.cells('#sfSensTable')))
    p.check('or more of them', shown_, [25, len(rows) - 1, 12])
    await p.enter('#sfSensTable tbody tr:nth-child(3) button')
    p.check('one chosen by the keyboard keeps it', await p.ev("[document.activeElement.dataset.input === SFUI.state.view.sens.input, document.activeElement.getAttribute('aria-pressed')]"), [True, 'true'])
    await p.choose('#sfSensEl', 'Th')
    other = await p.rows('sens')
    p.near('those of another element are its own', [r[3] for r in other[1:]], [spearman(of(names[r[0]]) if r[1] == 'property of the water' else K[f'{"major" if r[2] == "Major ions" else r[2]}:{r[0]}'], s.logs['Th']) for r in other[1:]])
    await p.choose('#sfSensEl', 'U')
    # One pressed: the realisations over it
    await p.press('#sfSensTable tbody tr:nth-child(2) button')
    second = rows[2]
    host = "document.getElementById('sfChartScatter')"
    xs = await p.ev(f"(() => {{ const out = []; {host}.data.forEach((t) => t.customdata.forEach((i, k) => {{ out[i] = [t.x[k], t.y[k]]; }})); return out; }})()")
    across = of(names[second[0]]) if second[1] == 'property of the water' else K[f'{"major" if second[2] == "Major ions" else second[2]}:{second[0]}']
    p.near('a press on an input draws the realisations over it', [v for x in xs for v in x], [v for x, y in zip(across, s.logs['U']) for v in (x, y)])
    p.check('and marks it', await p.ev("[...document.querySelectorAll('#sfSensTable tbody tr')].map((r) => r.querySelector('button').getAttribute('aria-pressed')).slice(0, 3)"), ['false', 'true', 'false'])
    # A point pressed: that realisation
    spot = await p.ev(f"""(() => {{ const h = {host}; h.scrollIntoView({{ block: 'center' }}); const b = h.getBoundingClientRect(), l = h._fullLayout, all = [];
      h.data.forEach((t) => t.x.forEach((x, k) => all.push([b.left + l.xaxis._offset + l.xaxis.l2p(x), b.top + l.yaxis._offset + l.yaxis.l2p(t.y[k]), t.customdata[k]])));
      const far = (a) => Math.min(...all.filter((b) => b !== a).map((b) => Math.hypot(a[0] - b[0], a[1] - b[1]))); return all.reduce((a, b) => (far(b) > far(a) ? b : a)); }})()""")
    await p.mouse('mouseMoved', spot[0] - 3, spot[1])
    await p.mouse('mouseMoved', spot[0], spot[1])
    await p.need(f'{host}._hoverdata?.length > 0', 'the point under the pointer')
    await p.mouse('mousePressed', spot[0], spot[1])
    await p.mouse('mouseReleased', spot[0], spot[1])
    p.check('a point pressed is looked at as the realisation it is', [await p.until("SFUI.state.tab === 'water'", 10), await p.ev('SFUI.state.water.realisation')], [True, spot[2] + 1])
    # All of them, and between them
    await p.tab('sens')
    await p.press('[data-view="sens.show"] [data-value="all"]')
    await p.need("document.querySelectorAll('#sfSensTable tbody tr').length === 20", 'the correlations of all')
    rows = await p.rows('sens')
    heads = rows[0][1:rows[0].index('constant 1')]
    p.near('every element with every property of the water', [r[1 + k] for r in rows[1:] for k, h in enumerate(heads) if h in names], [spearman(of(names[h]), s.logs[r[0]]) for r in rows[1:] for h in heads if h in names])
    p.check('silicon, which is the same in all these waters, goes with nothing', [await p.ev("window.__text(document.querySelector('#sfSensTable tbody tr').cells[%d])" % (1 + heads.index('Si total'))), rows[1][1 + heads.index('Si total')]], ['–', ''])
    p.check('and says why', 'where one of the two was the same in every realisation' in await p.text('#sfSensTable > p'))
    tints = await p.ev("[...document.querySelectorAll('#sfSensTable td.heat:not(.none)')].map((c) => [window.__text(c), ...getComputedStyle(c).backgroundColor.match(/\\d+/g).map(Number)])")
    p.check('red where the solubility rises with it, blue where it falls', [x for x in tints if abs(shown(x[0])) > 0.2 and (x[1] > x[3]) != (shown(x[0]) > 0)], [])
    at = rows[0].index('constant 1')
    best = {r[0]: (r[at], r[at + 1]) for r in rows[1:]}
    p.near('each with its strongest constant', [best[el][1] for el in ELEMENTS], [max((spearman(v, s.logs[el]) for k, v in K.items() if k.split(':')[0] in (el, 'major')), key=abs) for el in ELEMENTS])
    await p.press('[data-view="sens.show"] [data-value="between"]')
    await p.need("document.querySelectorAll('#sfSensTable tbody td.same').length === 20", 'the table between the elements')
    rows = await p.rows('sens')
    p.near('and the elements with one another', [x for r in rows[1:] for x in r[1:]], [spearman(s.logs[a], s.logs[b]) for a in ELEMENTS for b in ELEMENTS])
    await p.press('#sfSensTable [data-pair="Cm Am"]')
    p.check('a pair pressed is drawn', [(await p.text('#sfScatterHead')).split(',')[0], await p.ev("document.querySelector('#sfSensTable [data-pair=\"Cm Am\"]').getAttribute('aria-pressed')")], ['log S of Cm against that of Am', 'true'])
    rows, in_press = await p.copied('sens')
    p.check('the table is copied whole, asked for in the press', [rows[0], len(rows), in_press], [['Element', *ELEMENTS], 21, True])
    name, data = await p.save('sens', 'Excel')
    p.check('and all three are in the workbook', [name, list(sheets_of(data))], ['simplefunctions_sensitivity.xlsx', ['Settings', 'U', 'All elements', 'Between elements']])
    name, data = await p.save('sens', 'SVG drawing')
    p.check('and the table as a drawing', [name, b'<svg' in data[:200]], ['simplefunctions_between.svg', True])
    # A run in which no water varies
    await p.choose('#sfDraw', 'fixed')
    await p.press('#sfVaryTD')
    await p.run()
    await p.press('[data-view="sens.show"] [data-value="one"]')
    p.check('with nothing that varied there is nothing to follow, which is said', [await p.text('#sfSensLine'), await p.seen('#sfScatter')], ['Nothing that this element hangs on varied in this run.', False])


async def part_samples(p):
    await p.open(start())
    await p.tab('samples')
    s = await samples(p)
    table = lambda: p.cells('#sfSamplesTable')
    first = await table()
    p.check('a hundred to a page, in the order they were made', [len(first), [r[0] for r in first[:3]], [r[1] for r in first] == s.name[:100], await p.text('#sfSamplesPager span')], [100, ['1', '2', '3'], True, '1–100 of 400 realisations'])
    p.near('with their solubilities', [math.log10(shown(r[3 + k])) for r in first for k in range(20)], [s.logs[el][i] for i in range(100) for el in ELEMENTS], 2.3e-3)
    await p.press('#sfSamplesPager [data-key="page:Next page"]')
    second = (await table())[0][0]
    await p.enter('#sfSamplesPager [data-key="page:Last page"]')
    p.check('the next page, and the last, where the way on is dead and the keyboard still there', [second, (await table())[-1][0], await p.ev("document.activeElement.dataset.key"), await p.ev("document.activeElement.getAttribute('aria-disabled')")], ['101', '400', 'page:Last page', 'true'])
    go = '#sfGoTo'
    await p.type(go, '250', leave='Enter')
    p.check('a realisation gone to is on its page and marked', [await p.text('#sfSamplesPager span'), await p.text('#sfSamplesTable tr.selected th'), await p.ev("(() => { const r = document.querySelector('#sfSamplesTable tr.selected').getBoundingClientRect(); return r.top > 0 && r.bottom < innerHeight; })()")], ['201–300 of 400 realisations', '250', True])
    got = []
    for text in ('401', '0', 'x'):
        await p.type(go, text)
        got.append(await p.why(go))
    p.check('one there is not is refused', got, ['Type a whole number from 1 to 400.', 'Type a whole number from 1 to 400.', '“x” is not a whole number from 1 to 400.'])
    # The order
    await p.press('#sfSamplesTable [data-sort="el:U"]')
    down = sorted(range(s.n), key=lambda i: -s.S['U'][i])
    got = [int(r[0]) - 1 for r in await table()]
    p.check('sorted by uranium, the largest first', [s.S['U'][i] for i in got], [s.S['U'][i] for i in down[:100]])
    await p.press('#sfSamplesTable [data-sort="pH"]')
    ph = [shown(r[2]) for r in await table()]
    p.check('and by pH, the lowest first', ph, sorted(ph))
    await p.type(go, '1', leave='Enter')
    p.check('one gone to is found in that order too', await p.text('#sfSamplesTable tr.selected th'), '1')
    await p.press('#sfSamplesTable [data-sort="pH"]')
    await p.press('#sfSamplesTable [data-sort="pH"]')
    await p.choose('[name="samples-as"]', 'log')
    await p.press('[name="samples-solids"]')
    row = (await table())[0]
    p.check('as logarithms, with the solids', [row[3].startswith(f'{s.logs["Sr"][0]:.2f}'.replace('-', '−')), len(row[3]) > 6], [True, True])
    await p.choose('[name="samples-as"]', 'value')
    # One realisation taken apart
    await p.press('#sfSamplesTable tbody tr:nth-child(3) button')
    p.check('a realisation opens on the One water tab', [await p.ev('SFUI.state.tab'), await p.ev('SFUI.state.water.realisation'), 'as realisation 3 drew it' in await p.text('#sfWaterOf'), await p.value('#sfWaterK')], ['water', 3, True, '3'])
    rows = await p.rows('water')
    p.near('with the solubilities it had', [r[2] for r in rows[1:]], [s.logs[el][2] for el in ELEMENTS], 1e-9)
    p.check('and what they are held against', rows[0][3], 'log units higher than the nominal constants')
    await p.choose('#sfWaterK', 'nominal')
    nominal = [r[2] for r in (await p.rows('water'))[1:]]
    p.near('which is so many log units from the nominal ones', [r[3] for r in rows[1:]], [s.logs[el][2] - x for el, x in zip(ELEMENTS, nominal)])
    await p.choose('#sfWaterK', '3')
    p.near('and back to its own', [r[2] for r in (await p.rows('water'))[1:]], [s.logs[el][2] for el in ELEMENTS])
    # The files
    await p.tab('samples')
    await p.press('#sec-output > summary')
    await p.choose('#sfDecimal', 'comma')
    _, data = await p.save('samples', 'CSV')
    text = data.decode()
    again = Samples(rows_of(text, ';'))
    p.check('with a decimal comma there are semicolons between the cells, and the numbers are the same', [text.count(';', 0, text.index('\n')), again.S == s.S], [42, True])
    await p.choose('#sfDecimal', 'point')
    name, data = await p.save('samples', 'JSON')
    doc = json.loads(data)
    p.check('the results as JSON', [name, doc['kind'], doc['n'], doc['S'] == s.S, doc['settings']['Realisations']], ['simplefunctions_results.json', 'results', 400, True, '400'])
    name, data = await p.save('samples', 'Excel')
    book = sheets_of(data)
    p.check('a workbook of them, with the summary', [name, list(book), len(book['Realisations'])], ['simplefunctions_samples.xlsx', ['Realisations', 'Settings', 'Percentiles', 'Solids'], 401])
    name, data = await p.save('samples', 'MATLAB, CSOL')
    said = await p.status()
    _, more = await p.save('samples', 'MATLAB, CSOL, all')
    p.check('and for MATLAB, with the elements no solid limits or without', [name, data[:19], said, len(more) > len(data), 'and 1017 for Ac, C, Ca, Cd, Cl, Cs, Eu, H, I, Mo, Rn.' in await p.status()], ['CSOL.mat', b'MATLAB 5.0 MAT-file', 'CSOL.mat written: 400 realisations of 20 elements, in mol/kg.', True, True])
    p.check('every solubility in full, and 1e17 for each of those', [all(struct.pack('<d', x) in data for x in s.S['U']), data.count(struct.pack('<d', 1e17)), more.count(struct.pack('<d', 1e17))], [True, 0, 11 * 400])
    # Another table since: the realisations are of the one they were drawn from
    await p.choose('#sfExample', 'tr1061ex')
    p.check('after another table is opened the realisations keep the names of their waters', [[r[1] for r in (await table())] == s.name[:100], await p.text('#sfStaleText')], [True, 'Changed since this run: Groundwater, Waters.'])


async def part_compare(p):
    await p.open(start())
    folder = Folder()
    one = await in_tab(p, 'samples', samples)
    _, mat = await p.save('samples', 'MATLAB, CSOL')
    _, results = await p.save('samples', 'JSON')
    await p.tab('compare')
    p.check('with nothing to lay beside the run the tab says how to come by it', (await p.text('#sfCmpNone')).startswith('Press Keep this run, change something and run again to see what it does'))
    keep = '#pane-compare [data-on-click="sf:keepRun"]'
    await p.press(keep)
    p.check('a run is kept', [await p.said('Kept as “Run 1”, to compare with later runs.'), await p.text('#sfCmpLine')], ['Kept as “Run 1”, to compare with later runs.', 'Run 1 is this run. Change something on the left and run again.'])
    await p.press(keep)
    p.check('and not twice', await p.said('This run is kept already, as “Run 1”.'), 'This run is kept already, as “Run 1”.')
    await p.type('#sfSeed', '2')
    await p.run()
    two = await in_tab(p, 'samples', samples)
    await p.tab('compare')
    rows = await p.rows('compare')
    p.near('beside another run: the percentiles of both, and how far they are apart', [x for r in rows[1:] for x in r[1:9]],
           [x for el in ELEMENTS for x in (*(two.p(el, q) for q in (5, 50, 95)), *(one.p(el, q) for q in (5, 50, 95)), two.p(el, 50) - one.p(el, 50), distance(one.logs[el], two.logs[el]))])
    far = sum(r[9] < 0.05 for r in rows[1:])
    p.check('in words', (await p.text('#sfCmpLine')).startswith('This run, 400 realisations, beside Run 1. ' + ('All 20 elements can have the same distribution in both.' if not far else f'{far} of 20 elements')))
    p.check('and what was set otherwise', await p.cells('#sfCmpSettings'), [['Seed', '2', '1']])
    await p.press(keep)
    names = "[...document.querySelectorAll('#sfKept input[name=kept]')].map((f) => f.value)"
    p.check('a run kept after another is called by what it differs in', await p.ev(names), ['Run 1', 'Seed: 2'])
    await p.type('#sfKept li:nth-child(1) input[name=kept]', 'The first')
    await p.choose('#sfCmpWith', await p.ev('SFUI.state.kept[0].made'))
    p.check('a name of one’s own', [await p.ev(names), await p.text('#sfCmpTable thead tr:first-child th:nth-child(3)')], [['The first', 'Seed: 2'], 'The first'])
    await p.press('#sfKept li:nth-child(1) [data-on-click="sf:keptSettings"]')
    p.check('its settings taken back', [await p.value('#sfSeed'), await p.said('The options and the sampling are those of “The first”. Press Run.')], ['1', 'The options and the sampling are those of “The first”. Press Run.'])
    await p.run()
    p.check('give the same run again', (await in_tab(p, 'samples', samples)).S == one.S)
    # More than the charts have colours for
    await p.tab('compare')
    for seed in ('3', '4'):
        await p.type('#sfSeed', seed)
        await p.run()
        await p.press(keep)
    colours, ticks = "[...document.querySelectorAll('#sfKept li > .sf-swatch')].map((x) => x.style.background)", "[...document.querySelectorAll('#sfKept input[name=shown]')].map((b) => [b.checked, b.disabled])"
    hues = await p.ev(colours)
    p.check('three kept runs are in the charts, each in a colour of its own, and a fourth is not', [len(set(hues[:3])), '' in hues[:3], hues[3], await p.ev(ticks)], [3, False, '', [[True, False]] * 3 + [[False, True]]])
    await p.press('#sfKept li:nth-child(2) input[name=shown]')
    await p.press('#sfKept li:nth-child(4) input[name=shown]')
    p.check('until one is taken out, whose colour it has then', [await p.ev(colours), await p.ev(ticks)], [[hues[0], '', hues[2], hues[1]], [[True, False], [False, True], [True, False], [True, False]]])
    await p.type('#sfSeed', '1')
    await p.run()
    # References
    await p.files('#sfRefFile', [folder.put('CSOL.mat', mat)])
    p.check('solubilities from a MATLAB file', [await p.said('CSOL.mat: solubilities of 20 elements'), await p.until("SFUI.state.tab === 'compare'", 10)], ['CSOL.mat: solubilities of 20 elements', True])
    rows = await p.cells('#sfCmpTable')
    p.check('its own, written and read back: no distance at all', [len(rows), {(r[7], r[8], r[9]) for r in rows}, 'All 20 elements can have the same distribution in both.' in await p.text('#sfCmpLine')], [20, {('0.00', '0', '1.000')}, True])
    over = await p.drop([folder.put('results.json', results)])
    p.check('the results of this page, dropped on it', [over or p.safari, await p.said('results.json: solubilities of 20 elements'), {r[8] for r in await p.cells('#sfCmpTable')}], [True, 'results.json: solubilities of 20 elements', {'0'}])
    plain = ['Sr', 'U', 'Th', 'Np']
    await p.files('#sfRefFile', [folder.put('m3.csv', '\n'.join([','.join(plain), *(','.join(repr(1000 * one.S[el][i]) for el in plain) for i in range(one.n))]))])
    await p.said('m3.csv: solubilities of 4 elements')
    p.check('a thousandfold is asked about', 'it may be in mol/m³' in await p.text('#sfCmpLine'))
    await p.press('#sfCmpLine [data-on-click="sf:refUnit"]')
    rows = await p.cells('#sfCmpTable')
    p.check('and read as mol/m³ it is the same, 16 elements not in it', [[r[7] for r in rows], '16 elements are not in it.' in await p.text('#sfCmpLine'), await p.value('#sfKept [name=refUnits]')], [['0.00'] * 4, True, 'molm3'])
    await p.press('[data-view="compare.show"] [data-value="chart"]')
    p.check('as a chart', await p.ev("document.getElementById('sfChartCmp').data.map((t) => t.name)"), ['this run', 'm3.csv'])
    name, data = await p.save('compare', 'Excel')
    p.check('and as a workbook', [name, list(sheets_of(data))], ['simplefunctions_compare.xlsx', ['Comparison', 'This run']])
    await p.press('#sfKept [data-on-click="sf:refRemove"]')
    for _ in range(4):
        await p.press('#sfKept [data-on-click="sf:keptRemove"]')
    p.check('all of them taken away again', [await p.seen('#sfKept'), await p.seen('#sfCmpNone')], [False, True])
    # Kept as fewer quantiles than there were values: how likely the distance is hangs on the values
    await p.type('#sfN', '30000')
    await p.run()
    await p.press(keep)
    await p.type('#sfSeed', '2')
    await p.run()
    rows = [r for r in (await p.rows('compare'))[1:] if r[8] > 0.004]
    p.near('of a long run that is kept the distance is as likely as its own number of values makes it', [r[9] for r in rows], [chance(r[8], 30000, 30000) for r in rows], 1e-6)
    p.check('for most of the elements', len(rows) > 10)
    # Workbooks that are damaged or odd: a cell past column XFD does not fill its row out to it, and is said.
    good = [[('A1', 'Sr'), ('B1', 'U')], [('A2', 1e-3), ('B2', 1e-9)], [('A3', 2e-3), ('B3', 2e-9)]]
    read = """(async (b64) => { const bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
      try { const r = await SFIO.readReference({ name: 'x.xlsx', buffer: bytes.buffer }); return `read ${r.format}: ${r.elements.join(' ')}`; } catch (e) { return `${e.name}: ${e.message}`; } })(%s)"""
    ref = lambda sheets, **kw: p.ev(read % json.dumps(base64.b64encode(workbook(sheets, **kw)).decode()))
    p.check('a sheet with a cell past column XFD is passed over, and the next sheet read',
            await ref([('Bad', [[('A1', 'Sr'), ('ZZZZZZZZZ1', 1)]]), ('Solubilities', good)]), 'read Excel, sheet “Solubilities”: Sr U')
    p.check('... and alone, said', await ref([('Bad', [[('A1', 'Sr'), ('B1', 'U')], [('A2', 1), ('ZZZZZZZZZ2', 2)]])]),
            'Error: x.xlsx: no element columns or fields found (expected names such as Sr, Ra, U, Np); a sheet could not be read: Bad: a cell, ZZZZZZZZZ2, lies past column XFD, the last Excel has')
    p.check('a workbook without the part that says where its sheets are: said', await ref([('Solubilities', good)], rels=False),
            'Error: not an Excel workbook (no xl/_rels/workbook.xml.rels, which says where its sheets are)')
    p.check('a character past Unicode’s last is the replacement character, and the sheet read',
            await ref([('Solubilities', [good[0] + [('C1', 'note &#1114112;')]] + good[1:])]), 'read Excel, sheet “Solubilities”: Sr U')


async def part_water(p):
    await p.open(start())
    await p.tab('water')
    name, form = '#sfWaterOf', '#sfWaterForm'
    p.check('the first water of the table', [await p.value('#sfWaterRow'), await p.text(name), await p.value('#sfW-pH')], ['1', 'of 6 · Forsmark', '7.2'])
    await p.press('[data-on-click="sf:waterStep"][data-by="-1"]')
    last = [await p.value('#sfWaterRow'), await p.text(name)]
    await p.press('[data-on-click="sf:waterStep"][data-by="1"]')
    p.check('round the ends', [last[0], await p.value('#sfWaterRow')], ['6', '1'])
    await p.type('#sfWaterRow', '9')
    refused = await p.why('#sfWaterRow')
    await p.type('#sfWaterRow', '3')
    p.check('by its number, one there is', [refused, await p.text(name)], ['Type a whole number from 1 to 6.', 'of 6 · Finnsjön'])
    # Changed here
    before = {r[0]: r for r in (await p.rows('water'))[1:]}
    ph, strength = '#sfW-pH', '#sfW-I'
    await p.type(ph, '7,5')
    rows = await p.rows('water')
    p.check('a pH typed with a comma stays as it was typed, the table’s beside it', [await p.value(ph), await p.text('#sfW-pH-was'), await p.text(name)], ['7,5', 'the table has 7.9', 'of 6 · Finnsjön, changed here'])
    p.near('and the solubilities say how far they are from the table’s water', [r[4] for r in rows[1:]], [r[2] - before[r[0]][2] for r in rows[1:]])
    p.check('which some are', max(abs(r[4]) for r in rows[1:]) > 0.1)
    got = []
    for sel, text in ((ph, '72'), (ph, '7..5'), (strength, '-0,1'), ('#sfW-SO4', '0'), ('#sfW-SO4', '5,2*10^-3')):
        await p.type(sel, text)
        got.append([await p.why(sel), await p.value(sel)])
    p.check('what a water cannot have is refused; a power of ten is read', got, [['Type a number from 0 to 14.', '72'], ['“7..5” is not a number.', '7..5'], ['Type a number from 0 to 30.', '-0,1'], ['Type a number above 0 and not above 20.', '0'], [None, '5,2*10^-3']])
    p.check('and only what is a number is calculated with', await p.ev('SFUI.state.water.edits'), {'pH': 7.5, 'SO4': 0.0052})
    await p.goto()
    p.check('a water looked at is the one looked at when the page is loaded again, what was changed in it still changed', [await p.value('#sfWaterRow'), await p.text(name), await p.value(ph), await p.ev('SFUI.state.water.edits')], ['3', 'of 6 · Finnsjön, changed here', '7.5', {'pH': 7.5, 'SO4': 0.0052}])
    await p.type(ph, '')
    p.check('an emptied field has the table’s value again', [await p.value(ph), await p.ev('SFUI.state.water.edits')], ['7.9', {'SO4': 0.0052}])
    await p.press('#sfWaterSaid [data-on-click="sf:waterStrength"]')
    used = await p.ev('SFUI.state.water.edits.I')
    p.check('the strength of the ions taken for the one stated', [used > 0.025, await p.ev("!!document.querySelector('#sfWaterSaid [data-on-click=\"sf:waterStrength\"]')")], [True, False])
    # Added to the table, its magnesium neither lost nor counted twice
    edited = [r[2] for r in (await p.rows('water'))[1:]]
    await p.press('#sfWaterAdd')
    p.check('it is added to the table, which is one’s own then', [await p.said('“Finnsjön, changed” is the last water of the table now.'), await p.value('#sfWaterRow'), await p.text(name), await p.value('#sfExample'), await p.text('#sfTableCard b')], ['“Finnsjön, changed” is the last water of the table now.', '7', 'of 7 · Finnsjön, changed', '', 'TR-10-61, the 6 waters of table A-1 in the tool’s range, and more'])
    p.near('and gives what it gave', [r[2] for r in (await p.rows('water'))[1:]], edited)
    await p.type('#sfWaterRow', '3')
    await p.press('#sfAddMg')
    await p.type(ph, '7')
    edited = [r[2] for r in (await p.rows('water'))[1:]]
    await p.press('#sfWaterAdd')
    p.near('and so does one added while the magnesium is left out of the calcium', [r[2] for r in (await p.rows('water'))[1:]], edited)
    p.check('which has its magnesium by itself, and a name of its own', await p.ev('[SFUI.state.table.waters[7].Mg, SFUI.state.table.waters[7].id]'), [0.0007, 'Finnsjön, changed 2'])
    await p.press('#sfAddMg')
    # A finger on a button leaves the keyboard in the field: another water's number stands there all the same
    await p.type('#sfWaterRow', '1')
    await p.type(ph, '8,8', leave=None)
    await p.ev("document.querySelector('[data-on-click=\"sf:waterStep\"][data-by=\"1\"]').click()")
    await p.turn()
    p.check('a field that somebody is in has the number of the water that is gone to', [await p.value('#sfWaterRow'), await p.value(ph), await p.ev('SFUI.state.water.edits')], ['2', '7.9', {}])
    # What it is taken apart into
    await p.enter('#sfWaterTable [data-key="el:Pu"]')
    p.check('an element pressed is taken apart', [await p.text('#sfWaterDetail h3'), await p.ev("document.activeElement.dataset.key")], ['Plutonium in this water', 'el:Pu'])
    name, data = await p.save('water', 'Excel')
    book = sheets_of(data)
    share, total = {}, {}
    for r in book['Species'][1:]:
        share[r[0]] = share.get(r[0], 0) + r[3]
    for r in book['Uncertainty'][1:]:
        total[r[0]] = total.get(r[0], 0) + r[4]
    p.check('the workbook of it', [name, list(book)], ['simplefunctions_water.xlsx', ['Water', 'Solubilities', 'Solids', 'Species', 'Uncertainty']])
    p.near('whose species make up each element', [share[el] for el in ELEMENTS], [1] * 20, 1e-6)
    p.near('and whose constants make up its uncertainty', [total[el] for el in ELEMENTS], [1] * 20, 1e-6)
    least = {}
    for r in book['Solids'][1:]:
        if r[3] == 'yes':
            least[r[0]] = min(least.get(r[0], 99), r[2])
    p.near('and whose lowest solid is the solubility', [least[r[0]] for r in book['Solubilities'][1:]], [r[2] for r in book['Solubilities'][1:]])
    # Version A
    await p.choose('#sfVersion', 'A')
    p.check('with Version A the Eh and the iron are asked for', [await p.seen('#sfW-Eh'), await p.seen('#sfW-Fe')], [True, True])
    await p.choose('#sfVersion', 'B')
    p.check('and without it not', await p.seen('#sfW-Eh'), False)


async def part_sweep(p):
    await p.open(start())
    await p.tab('sweep')
    ends = ('#sfSweepFrom', '#sfSweepTo')
    host = "document.getElementById('sfChartSweep')"
    rows = await p.rows('sweep')
    of = {h: [r[i] for r in rows[1:]] for i, h in enumerate(rows[0])}
    solids = [h for h in rows[0][3:]]
    p.check('every solid of uranium over the usual range of pH', [rows[0][:3], len(rows) - 1, rows[1][0], rows[-1][0]], [['pH', 'U, log10 S (mol/kg)', 'Controlling solid'], 201, float(await p.value(ends[0])), float(await p.value(ends[1]))])
    p.near('the solubility is the lowest of them', of['U, log10 S (mol/kg)'], [min(x) for x in zip(*(of[h] for h in solids))])
    await p.tab('water')
    table = await p.rows('water')
    here, spread = [{r[0]: r[i] for r in table[1:]} for i in (2, 3)]
    await p.tab('sweep')
    k = min(range(201), key=lambda i: abs(rows[1 + i][0] - 7.2))
    p.near('and at the water’s own pH that of the One water tab', rows[1 + k][1], here['U'], 1e-6 if abs(rows[1 + k][0] - 7.2) < 1e-9 else 0.05)
    # Strontium's solids give way to one another twice
    await p.choose('#sfSweepEl', 'Sr')
    rows = await p.rows('sweep')
    change = [(a[0], b[0]) for a, b in zip(rows[1:], rows[2:]) if a[2] != b[2]]
    at = [float(x) for x in re.findall(r' at (\d+(?:\.\d+)?)', await p.text('#sfSweepNote'))]
    p.check('where one solid gives way to another is said', [len(change), len(at), all(a <= x <= b for x, (a, b) in zip(at, change))], [2, 2, True])
    beside = await p.ev(f"{json.dumps(at)}.map((x) => [-0.002, 0.002].map((d) => SFModel.evaluateWater(SFUI.plan(), SFResults.withProperty(SFUI.waters()[0], 'pH', x + d), SFUI.plan().nominal, false).elements[0].control))")
    p.check('to the thousandth', [a != b for a, b in beside], [True, True])
    thick = await p.ev(f"{host}.data.filter((t) => t.line.width === 4).map((t) => [t.x[0], t.x[t.x.length - 1], t.line.color])")
    p.check('the line of the lowest is whole, from end to end, a part to a solid', [len(thick), [a[1] == b[0] for a, b in zip(thick, thick[1:])], [a[2] != b[2] for a, b in zip(thick, thick[1:])], [thick[0][0], thick[-1][1]]], [3, [True, True], [True, True], [rows[1][0], rows[-1][0]]])
    await p.choose('#sfSweepEl', 'U')
    # The range
    for sel, text in zip(ends, ('7,5', '9,5')):
        await p.type(sel, text)
    rows = await p.rows('sweep')
    p.check('typed with commas it is that range', [rows[1][0], rows[-1][0], await p.value(ends[0]), await p.why(ends[0])], [7.5, 9.5, '7,5', None])
    got = []
    for text in ('9,6', '15', 'x'):
        await p.type(ends[0], text)
        got.append([await p.why(ends[0]), await p.ev(f'{host}.layout.xaxis.range')])
    p.check('one that is not is refused, and what is drawn stays', got, [['The first number has to be below the second.', [7.5, 9.5]], ['Type a number from 0 to 14.', [7.5, 9.5]], ['“x” is not a number.', [7.5, 9.5]]])
    await p.ev('SFUI.draw()')
    await p.turn()
    p.check('also when it is drawn anew', await p.ev(f'{host}.layout.xaxis.range'), [7.5, 9.5])
    await p.type(ends[0], '')
    p.check('an emptied end is the usual one again', [await p.why(ends[0]), float(await p.value(ends[0])) < 7.5], [None, True])
    await p.choose('#sfSweepV', 'I')
    await p.type(ends[0], '-1')
    p.check('no ionic strength below nought', (await p.why(ends[0]) or '')[:21], 'Type a number from 0 ')
    await p.choose('#sfSweepV', 'pH')
    p.check('another property has its own range, and no refusal of the one before', [await p.why(ends[0]), (await p.rows('sweep'))[0][0]], [None, 'pH'])
    # The others
    await p.press('[name="sweep-band"]')
    low, high = await p.ev(f'{host}.data.slice(0, 2).map((t) => [t.x, t.y, t.name || null])')
    k = min(range(len(low[0])), key=lambda i: abs(low[0][i] - 7.2))
    p.near('a band of the constants’ uncertainty, two standard deviations to either side', [low[1][k], high[1][k]], [here['U'] - spread['U'], here['U'] + spread['U']], 0.05)
    p.check('which has its name', high[2], '± 2σ of the constants')
    drawn = f"{host}.data.filter((t) => t.line.width === 4).flatMap((t) => t.y)"
    was = await p.ev(drawn)
    await p.ev("(() => { const d = SFData.clone(SFUI.state.data); d.elements.find((E) => E.el === 'U').solids.forEach((x) => { x.logK += 1; }); SFUI.setData(d); })()")
    await p.turn()
    now, rows = await p.ev(drawn), await p.rows('sweep')
    p.check('a constant changed, the lines are those of the new one', [now[0] - was[0] > 0.3, abs(now[0] - rows[1][1]) < 1e-9, abs(now[-1] - rows[-1][1]) < 1e-9], [True, True, True])
    await p.ev('SFUI.setData(SFData.clone(SFData.SRSITE))')
    await p.press('[data-view="sweep.show"] [data-value="all"]')
    minis = "[...document.querySelectorAll('#sfSweepAll .sf-mini b')].map((b) => b.textContent)"
    p.check('all the elements', await p.ev(minis), ELEMENTS)
    rows = await p.rows('sweep')
    k = min(range(201), key=lambda i: abs(rows[1 + i][0] - 7.2))
    p.near('each with its own solubility', rows[1 + k][1:21], [here[el] for el in ELEMENTS], 0.1)
    await p.press('#sfSweepAll [data-el="Ni"]')
    p.check('one pressed is shown with its solids', [await p.value('#sfSweepEl'), await p.ev("document.querySelector('[data-view=\"sweep.show\"] [data-value=one]').getAttribute('aria-pressed')")], ['Ni', 'true'])
    await p.press('[data-view="sweep.show"] [data-value="species"]')
    rows = await p.rows('sweep')
    shares = [i for i, h in enumerate(rows[0]) if h.endswith(', share')]
    p.near('the species make up all that is dissolved', [sum(r[i] for i in shares) for r in rows[1:]], [1] * 201, 1e-9)
    p.near('and are drawn as per cent, those of any weight', await p.ev(f'(() => {{ const at = {host}.data.map((t) => t.y); return at[0].map((_, i) => Math.max(...at.map((y) => y[i]))); }})()'), [100 * max(r[i] for i in shares) for r in rows[1:]], 1e-6)
    await p.choose('[name="sweep-amount"]', 'log')
    p.check('or as concentrations', await p.ev(f'{host}.layout.yaxis.title.text'), 'log<sub>10</sub> of the concentration, mol/kg')
    each = [i for i, h in enumerate(rows[0]) if h.endswith(' (mol/kg)')]
    p.near('which they are', await p.ev(f'(() => {{ const at = {host}.data.map((t) => t.y); return at[0].map((_, i) => Math.max(...at.map((y) => y[i]))); }})()'), [math.log10(max(r[i] for i in each)) for r in rows[1:]])
    await p.press('[data-view="sweep.show"] [data-value="map"]')
    p.check('a map over two properties', [await p.seen('#sfSweepV2'), await p.ev(f'{host}.data.slice(0, 2).map((t) => t.type)'), await p.ev("[...document.getElementById('sfSweepV2').options].some((o) => o.value === document.getElementById('sfSweepV').value)")], [True, ['heatmap', 'contour'], False])
    rows = await p.rows('sweep')
    p.check('as numbers', [rows[0], len(rows) - 1], [['pH', 'log free HCO3- (mol/kg)', 'Ni, log10 S (mol/kg)', 'Controlling solid'], 81 * 81])
    lines = await p.ev(f'(() => {{ const t = {host}.data[1]; return [t.x[0], t.x[80], t.y[0], t.y[80], t.z.flat()]; }})()')
    p.near('what is drawn is over the ranges in the fields', lines[:4], [float(await p.value(x)) for x in (*ends, '#sfSweepFrom2', '#sfSweepTo2')])
    p.near('and has the numbers of the file', lines[4], [r[2] for r in rows[1:]])
    # Samarium's first solid controls nowhere on its map
    plain = lambda x: re.sub(r'[^\w()+-]', '', x)
    for el in ('Sm', 'Ni'):
        await p.choose('#sfSweepEl', el)
        rows = await p.rows('sweep')
        named = [plain(x) for x in await p.ev("[...document.querySelectorAll('#sfSweepLegend > span:not(.sf-muted)')].map((x) => window.__text(x))")]
        fields = await p.ev(f'(() => {{ const t = {host}.data[0]; return [t.z.flat(), t.colorscale.length / 2]; }})()')
        p.check(f'{el}: coloured by the solid that controls, as the names under it say', [len(named), fields[1], sorted({(named[int(k)], plain(r[3])) for k, r in zip(fields[0], rows[1:])})], [len(set(r[3] for r in rows[1:])), len(named), sorted({(plain(r[3]), plain(r[3])) for r in rows[1:]})])
    names = []
    for label in ('CSV', 'SVG drawing', 'PNG picture'):
        names.append((await p.save('sweep', label))[0])
    p.check('its files are called by what they are of', names, ['simplefunctions_sweep_Ni_pH_HCO3.csv', 'simplefunctions_Ni_map.svg', 'simplefunctions_Ni_map.png'])
    # Ends typed for one water that come out on the wrong side for another
    await p.press('[data-view="sweep.show"] [data-value="one"]')
    await p.choose('#sfSweepV', 'Cl')
    usual = [float(await p.value(e)) for e in ends]
    await p.ev("SFUI.lookAt(5)")
    await p.tab('sweep')
    other = [float(await p.value(e)) for e in ends]
    p.check('the usual range is another for another water', other[1] < usual[1])
    await p.type(ends[1], f'{usual[0] - 1:.2f}')
    p.check('and an end typed for it is taken', [await p.why(ends[1]), (await p.rows('sweep'))[-1][0]], [None, round(usual[0] - 1, 2)])
    await p.ev("SFUI.lookAt(1)")
    await p.tab('sweep')
    got = [float(await p.value(e)) for e in ends]
    rows = await p.rows('sweep')
    p.check('an end typed for a dilute water gives way to the usual range where it would turn the axis round', [got, [await p.why(e) for e in ends], rows[1][0] < rows[-1][0], await p.ev('[SFUI.state.view.sweep.from, SFUI.state.view.sweep.to]')], [usual, [None, None], True, ['', '']])


async def part_table(p):
    await p.open(start(example='tr1061'))
    folder = Folder()
    await p.tab('table')
    ids = lambda: p.ev("[...document.querySelectorAll('#sfTableTable tbody:not(.sf-stats) tr')].map((r) => window.__text(r.cells[1]))")
    every = await ids()
    p.check('every water of the table, and what they are drawn from', [len(every), await p.text('#sfTableLine')], [12, 'TR-10-61, the 12 reference waters of table A-1: 12 waters. The runs draw from them all.'])
    await p.need("!/…/.test(document.getElementById('sfTableTable').textContent)", 'what is worked out of the waters')
    waters = await p.ev('SFUI.state.table.waters.map((w) => ({ ...w }))')
    stats = {r[0]: r for r in await p.cells('#sfTableTable', 'tbody.sf-stats')}
    p.near('over them the figures of the columns', [shown(stats[k][1]) for k in ('largest', 'P50', 'least')], [f(sorted(w['pH'] for w in waters)) for f in (max, lambda s: quantile(s, 0.5), min)], 5e-2)
    p.check('and what is worth knowing of them, in words', [bool(re.search(r'\d+ of 12 by an ionic strength above 0\.2 mol/kg', await p.text('#sfTableNotes'))), bool(re.search(r'1 of 12 by a pH outside 6 to 11', await p.text('#sfTableNotes')))], [True, True])
    # The order
    await p.press('#sfTableTable [data-sort="pH"]')
    p.check('sorted by pH, the lowest first', await ids(), [w['id'] for w in sorted(waters, key=lambda w: w['pH'])])
    await p.press('#sfTableTable [data-sort="pH"]')
    await p.press('#sfTableTable [data-sort="pH"]')
    got = []
    for _ in range(3):
        await p.press('#sfTableTable [data-sort="Eh"]')
        got.append(await ids())
    has = sorted((w for w in waters if w['Eh'] is not None), key=lambda w: w['Eh'])
    none = [w['id'] for w in waters if w['Eh'] is None]
    p.check('by the Eh, the waters without one last, whichever way it goes', got, [[w['id'] for w in has] + none, [w['id'] for w in has[::-1]] + none, [w['id'] for w in waters]])
    # The filter
    await p.type('#sfTableFind', 'salin', leave=None)
    p.check('those whose name has a word, as it is typed', [await p.settle("document.querySelectorAll('#sfTableTable tbody:not(.sf-stats) tr').length", 3, 10), await p.value('#sfTableFind'), await p.ev("document.activeElement.id")], [3, 'salin', 'sfTableFind'])
    await p.type('#sfTableFind', '')
    await p.press('#sfTableRange')
    use = '#sfTableUse'
    inside = [w for w in waters if w['I'] <= 0.2 and 6 < w['pH'] < 11]
    p.check('those in the tool’s range', [await ids(), await p.text(use)], [[w['id'] for w in inside], 'Draw only from these 6'])
    stats = {r[0]: r for r in await p.cells('#sfTableTable', 'tbody.sf-stats')}
    p.near('with the figures of them alone', [shown(stats[k][1]) for k in ('largest', 'least')], [f(w['pH'] for w in inside) for f in (max, min)], 5e-2)
    made = await p.ev('SFUI.state.result.made')
    await p.press(use)
    p.check('drawn from alone', [await p.said('The runs draw from 6 waters, those in the tool’s range.'), await p.text('#sfWaterCount'), await p.seen(use)], ['The runs draw from 6 waters, those in the tool’s range.', '6 waters', False])
    await p.run()
    await p.tab('summary')
    p.check('and the run is of those', [' 6 waters of ' in await p.text('#sfRunLine'), await p.ev('SFUI.state.result.made') != made], [True, True])
    await p.goto()
    p.check('which the page loaded again still draws from', [await p.text('#sfWaterCount'), ' 6 waters of ' in await p.text('#sfRunLine'), 'those in the tool’s range' in await p.text('#sfTableCard')], ['6 waters', True, True])
    await p.tab('table')
    p.check('and its table shows', [len(await ids()), await p.ev("document.getElementById('sfTableRange').checked"), await p.seen(use)], [6, True, False])
    await p.press('#sfTableRange')
    p.check('the others are shown as not drawn from, and lead nowhere', [len(await ids()), await p.ev("document.querySelectorAll('#sfTableTable tr.unused button').length"), await p.ev("document.querySelectorAll('#sfTableTable tr.unused').length"), await p.text(use)], [12, 0, 6, 'Draw from all 12'])
    await p.press('#sfTableTable [data-key="w4"]')
    p.check('a water’s number leads to it, also where the runs draw from some of them', [await p.ev('SFUI.state.tab'), await p.text('#sfWaterOf')], ['water', f'of 6 · {waters[4]["id"]}'])
    await p.tab('table')
    await p.press(use)
    # The chart
    await p.press('[data-view="table.show"] [data-value="chart"]')
    await p.choose('#sfTableX', 'I')
    await p.choose('#sfTableY', 'logS')
    host = "document.getElementById('sfChartTable')"
    p.near('a chart of any two of their quantities', await p.ev(f'{host}.data[0].x'), [w['I'] for w in waters])
    await p.choose('#sfTableX', 'Cl')
    p.near('a concentration as its logarithm', await p.ev(f'{host}.data[0].x'), [math.log10(w['Cl']) for w in waters])
    await p.choose('#sfTableX', 'I')
    p.check('with the solubility of an element among them, which is chosen beside it', [await p.seen('#sfTableEl'), await p.ev(f'{host}.data[0].y.every(Number.isFinite)'), await p.ev(f"{host}.getAttribute('aria-label')")], [True, True, 'The waters of the table: log S of U against Ionic strength'])
    await p.press('[data-view="table.show"] [data-value="waters"]')
    # Written, and read back
    name, data = await p.save('table', 'CSV')
    await p.files('#sfWaterFile', [folder.put(name, data)])
    p.check('the file of it is read without a question', [await p.said('groundwater.csv: 12 waters. Press Run.'), await p.ev("document.getElementById('sfColumns').open")], ['groundwater.csv: 12 waters. Press Run.', False])
    again = await p.ev('SFUI.state.table.waters.map((w) => ({ ...w }))')
    keys = ('pH', 'I', 'HCO3', 'SO4', 'Cl', 'Ca', 'Mg', 'Na', 'K', 'Si', 'Fe')
    p.check('and has the same waters', [[w['id'] for w in again], [[w[k] for k in keys] for w in again], [w['Eh'] for w in again]], [[w['id'] for w in waters], [[w[k] for k in keys] for w in waters], [w['Eh'] for w in waters]])
    name, data = await p.save('table', 'Excel')
    p.check('as a workbook too', [name, len(sheets_of(data)['Groundwater'])], ['groundwater.xlsx', 13])
    # A water added to a table of which some are drawn from
    await p.press('#sfTableRange')
    await p.press(use)
    await p.tab('water')
    await p.type('#sfW-pH', '5,5')
    await p.press('#sfWaterAdd')
    p.check('one that is not like those drawn from is in the table, and not drawn from, which is said', [await p.said('“Forsmark, changed” is in the table now. The runs do not draw from it: it is not in the tool’s range.'), await p.ev('[SFUI.state.table.waters.length, SFUI.waters().length]')], ['“Forsmark, changed” is in the table now. The runs do not draw from it: it is not in the tool’s range.', [13, 6]])


async def part_open(p):
    await p.open(start())
    folder = Folder()
    waters = 'SFUI.state.table.waters.map((w) => ({ ...w }))'
    is_open = "document.getElementById('sfColumns').open"
    old = await p.ev('SFUI.state.table.name')
    # A laboratory's table: nothing to ask about
    await p.files('#sfWaterFile', [folder.put('laboratory.csv', LABORATORY)])
    p.check('a table whose headings have the units is read at once, the row that cannot be left out', [await p.said('laboratory.csv: 2 waters, 1 row left out. Press Run.'), await p.ev(is_open)], ['laboratory.csv: 2 waters, 1 row left out. Press Run.', False])
    got = await p.ev(waters)
    a = {'Ca': 874, 'Mg': 142, 'Na': 1740, 'K': 25.6, 'Cl': 4562, 'SO4': 315, 'HCO3': 61, 'Fe': 0.953}
    p.near('mg/L become mol/kg, with commas for decimal marks', [got[0]['pH'], got[0]['Eh'], *(got[0][k] for k in a), got[0]['Si']], [7.65, -195, *(v / 1000 / WEIGHT[k] for k, v in a.items()), 10.3 / 1000 / WEIGHT['SiO2']], 1e-15)
    p.check('a heading that begins as an ion’s symbol does is not that ion: Name, Site, Climate', [[w.get('id') for w in got], sorted(k for k in got[0] if k in ('id', 'domain')), got[0]['Cl'] > 0.1], [['KFM01A', 'KLX13A'], ['domain', 'id'], True])
    p.near('a value below a limit counts as the limit', got[1]['SO4'], 0.5 / 1000 / WEIGHT['SO4'], 1e-15)
    ions = lambda w: 0.5 * (4 * (w['Ca'] + w['Mg'] + w['SO4']) + w['Na'] + w['K'] + w['Cl'] + w['HCO3'])
    p.check('the ionic strength is worked out from the ions, less what is bound in pairs', [0.7 * ions(w) < w['I'] < 1.02 * ions(w) for w in got], [True, True])
    card = await p.text('#sfTableCard')
    p.check('and the card says so', ['The ionic strength is worked out' in card, '1 value below a limit' in card, '1 row left out' in card], [True, True, True])
    await p.tab('table')
    p.check('the row left out is named, with why', 'row 4 (KLX99), pH 84 is not between 0 and 14' in await p.text('#sfTableNotes'))
    # Values marked as approximate, and a row of remarks between the headings and the units
    rough = '\n'.join(['Name;pH;I;Ca;Na;Cl;SO4;HCO3;Si', 'remarks;field;;;;;;;', ';;mol/kg;mg/L;mg/L;mg/L;mg/L;mg/L;mg/L', 'A;7,2;0,1;ca 900;1700;4500;~ 300;60;5', 'B;77;0,1;900;1700;4500;300;60;5'])
    await p.files('#sfWaterFile', [folder.put('rough.csv', rough)])
    await p.said('rough.csv')
    if await p.ev(is_open):
        await p.press('#sfColumnsUse')
    await p.need("SFUI.state.table.name === 'rough.csv'", 'the table')
    await p.tab('table')
    notes = await p.text('#sfTableNotes')
    p.check('what is marked as approximate is taken as given, which is said', ['2 values marked as approximate' in notes, await p.ev("Math.round(SFUI.state.table.waters[0].Ca * 40078)")], [True, 900])
    p.check('and a row is called by its number in the file', 'row 5 (B)' in notes)
    await p.files('#sfWaterFile', [folder.put('laboratory.csv', LABORATORY)])
    await p.need("SFUI.state.table.name === 'laboratory.csv'", 'the table')
    # No units: a box shows what was taken for what
    bare = re.sub(r' \(m[gV]/?L?\)', '', LABORATORY)
    await p.files('#sfWaterFile', [folder.put('bare.csv', bare)])
    await p.need(is_open, 'the box of the columns')
    p.check('without units a box shows what was guessed, and why', ['cannot be mol/kg. Taken for mg/L' in await p.text('#sfColumnsBody .sf-notes'), await p.text('#sfColumnsTitle'), await p.ev('SFUI.state.table.name'), await p.text('#sfColumnsUse')], [True, 'bare.csv', 'laboratory.csv', 'Use these 2 waters'])
    p.check('every field in it has a name', await p.ev(NAMELESS), '')
    await p.key('Escape')
    p.check('Escape leaves the table there is', [await p.ev(is_open), await p.ev('SFUI.state.table.name')], [False, 'laboratory.csv'])
    await p.files('#sfWaterFile', [folder.put('bare.csv', bare)])
    await p.need(is_open, 'the box again')
    column = lambda name: p.ev(f"[...document.querySelectorAll('#sfColumnsBody tr[data-i]')].find((r) => window.__text(r.cells[0]) === {json.dumps(name)}).dataset.i")
    ca, si, so4 = [await column(x) for x in ('Ca', 'SiO2', 'SO4')]
    await p.choose(f'[name="unit-{ca}"]', 'mmol/L')
    p.check('a unit chosen for one is that of the others that were guessed with it', [await p.value(f'[name="unit-{so4}"]'), 'which is much: a unit may be wrong' in await p.text('#sfColOutcome') or 'is the unit right' in await p.text('#sfColOutcome')], ['mmol/L', True])
    await p.choose(f'[name="unit-{ca}"]', 'mg/L')
    p.check('and back with it', [await p.value(f'[name="unit-{x}"]') for x in (ca, so4)], ['mg/L', 'mg/L'])
    await p.choose(f'[name="unit-{so4}"]', 'mmol/L')
    alone = [await p.value(f'[name="unit-{x}"]') for x in (ca, so4)]
    await p.choose(f'[name="unit-{ca}"]', 'mol/L')
    p.check('but one that was chosen for a column of its own stays that column’s', [alone, [await p.value(f'[name="unit-{x}"]') for x in (ca, so4)]], [['mg/L', 'mmol/L'], ['mol/L', 'mmol/L']])
    for i in (await p.ev("[...document.querySelectorAll('#sfColumnsBody select[name^=unit-]')].filter((s) => [...s.options].some((o) => o.value === 'mg/L')).map((s) => s.name)")):
        await p.choose(f'[name="{i}"]', 'mg/L')
    # An alkalinity, and what it is a weight of
    hco3 = await column('HCO3')
    await p.choose(f'[name="holds-{hco3}"]', 'HCO3:alk')
    await p.choose(f'[name="basis-{hco3}"]', 'CaCO3')
    p.check('an alkalinity can be a weight of CaCO3', await p.value(f'[name="basis-{hco3}"]'), 'CaCO3')
    await p.choose(f'[name="holds-{hco3}"]', 'HCO3:tic')
    p.check('a total carbon cannot, and is of its own weight', [await p.value(f'[name="basis-{hco3}"]'), await p.ev(f"[...document.querySelector('[name=\"basis-{hco3}\"]').options].map((o) => o.value)")], ['C', ['C', 'HCO3', 'CO2']])
    await p.choose(f'[name="holds-{hco3}"]', 'HCO3:free')
    # Below a limit
    await p.choose('#sfColBelow', 'out')
    gone = await p.text('#sfColumnsUse')
    await p.choose('#sfColBelow', 'half')
    p.check('rows with a value below a limit can be left out', [gone, await p.text('#sfColumnsUse')], ['Use this water', 'Use these 2 waters'])
    # A column that is not used, and one value for every water instead
    await p.choose(f'[name="holds-{si}"]', '')
    fill = '#sfFill-Si'
    await p.type(fill, '1e-4', leave='Enter')
    p.check('one value for every water, taken by Enter, and the box still open', [await p.ev(is_open), await p.why(fill), (re.findall(r'Silicon is not in the table: ([^ ]+ mol/kg)', await p.text('#sfColOutcome')) or [await p.text('#sfColOutcome')])[0]], [True, None, '10−4 mol/kg'])
    na = await column('Na')
    await p.choose(f'[name="holds-{na}"]', '')
    p.check('what is needed and not there is asked for, and nothing can be used', [await p.text('#sfColOutcome'), await p.ev("document.getElementById('sfColumnsUse').disabled")], ['Missing: Na total. Say which column holds it, or give one value for every water.', True])
    await p.choose(f'[name="holds-{na}"]', 'Na')
    if await p.value(f'[name="unit-{na}"]') != 'mg/L':
        await p.choose(f'[name="unit-{na}"]', 'mg/L')
    await p.press('#sfColumnsUse')
    p.check('used', [await p.settle(is_open, False), await p.ev('SFUI.state.table.name'), (await p.ev(waters))[0]['Si']], [False, 'bare.csv', 1e-4])
    p.near('as they were read before, but for the limit taken at half', [(await p.ev(waters))[i][k] for i in (0, 1) for k in ('Ca', 'Na', 'Cl', 'SO4', 'HCO3')], [got[i][k] * (0.5 if (i, k) == (1, 'SO4') else 1) for i in (0, 1) for k in ('Ca', 'Na', 'Cl', 'SO4', 'HCO3')], 1e-15)
    await p.press('#sfTableCard [data-on-click="sf:columns"]')
    p.check('and its columns can be looked at again', [await p.ev(is_open), await p.value(fill)], [True, '1e-4'])
    await p.choose(f'[name="unit-{ca}"]', 'mol/L')
    await p.type(fill, '2e-4')
    await p.press('#sfColumns [data-on-click="sf:columnsCancel"]')
    await p.press('#sfTableCard [data-on-click="sf:columns"]')
    p.check('what is tried in the box and not used is not kept', [await p.value(f'[name="unit-{ca}"]'), await p.value(fill), (await p.ev(waters))[0]['Si']], ['mg/L', '1e-4', 1e-4])
    await p.press('#sfColumns [data-on-click="sf:columnsCancel"]')
    # A workbook of two sheets, one of which cannot be read
    head = ['Name', 'pH', 'I (mol/kg)', 'Ca (mol/kg)', 'Na (mol/kg)', 'Cl (mol/kg)', 'SO4 (mol/kg)', 'HCO3 (mol/kg)', 'Si (mol/kg)']
    rows = [head, ['A', 7.5, 0.1, 0.01, 0.08, 0.09, 0.004, 0.002, 1e-4], ['B', 8, 0.05, 0.005, 0.04, 0.045, 0.002, 0.003, 1e-4]]
    notes = [['pH', 'Ca (mol/kg)', 'Na (mol/kg)', 'Cl (mol/kg)'], [7.1, 0.02, 0.02, 0.06]]
    await p.files('#sfWaterFile', [folder.put('two.xlsx', workbook([('Notes', grid(notes)), ('Groundwater', grid(rows)), ('Odd', [[('A1', 'pH'), ('ZZZZZZZZZ1', 1)]])]))])
    p.check('of a workbook’s sheets the one that is a groundwater table', [await p.said('two.xlsx: 2 waters. Press Run.'), 'Sheet “Groundwater”.' in await p.text('#sfTableCard')], ['two.xlsx: 2 waters. Press Run.', True])
    await p.press('#sfTableCard [data-on-click="sf:columns"]')
    await p.choose('#sfColSheet', '2')
    p.check('a sheet that cannot be read says so, and the one before stands', [await p.settle("/^The sheet “Odd” could not be read: a cell, ZZZZZZZZZ1/.test(document.getElementById('sfColumnsSaid').textContent)", True, 10), await p.value('#sfColSheet'), await p.text('#sfColumnsUse')], [True, '1', 'Use these 2 waters'])
    await p.choose('#sfColSheet', '0')
    p.check('another sheet is read in its place', await p.settle("window.__text(document.getElementById('sfColOutcome'))", 'Missing: SO4 total, free HCO3−. Say which column holds them, or give one value for every water.', 10), 'Missing: SO4 total, free HCO3−. Say which column holds them, or give one value for every water.')
    await p.key('Escape')
    # Pasted, dropped
    cells = '\n'.join('\t'.join(str(c) for c in r) for r in rows)
    await p.paste(cells)
    p.check('cells pasted anywhere on the page', [await p.said('Pasted table: 2 waters. Press Run.'), await p.ev('SFUI.state.own')], ['Pasted table: 2 waters. Press Run.', 'Pasted table'])
    await p.paste(cells.replace('\nA\t', '\n=1+1\t'))
    await p.need("SFUI.state.table.waters[0].id === '=1+1'", 'a water with such a name')
    _, data = await p.save('table', 'Excel')
    p.check('a name that begins as a formula does is none in a workbook', [r[0] for r in sheets_of(data)['Groundwater']], ['Name', ' =1+1', 'B'])
    await p.paste(cells)
    await p.said('Pasted table: 2 waters. Press Run.')
    await p.press('#sfN')
    await p.paste('7\n8', '#sfN')
    await p.paste('one line only')
    p.check('but not what is pasted in a field, nor a line of text', await p.status(), 'Pasted table: 2 waters. Press Run.')
    await p.press('[data-on-click="sf:pasteWater"]')
    await p.press('#sfPaste [data-on-click="sf:pasteRead"]')
    nothing = await p.text('#sfPasteSaid')
    await p.ev("document.getElementById('sfPasteText').value = 'a;b\\n1;2'")
    await p.press('#sfPaste [data-on-click="sf:pasteRead"]')
    wrong = await p.text('#sfPasteSaid')
    await p.ev(f"document.getElementById('sfPasteText').value = {json.dumps(LABORATORY)}")
    await p.press('#sfPaste [data-on-click="sf:pasteRead"]')
    p.check('or in the box for it, which says what is wrong', [nothing, wrong, await p.said('Pasted table: 2 waters, 1 row left out.'), await p.ev("document.getElementById('sfPaste').open")], ['Nothing is pasted yet.', 'It could not be read: there is no row in it that names pH and the ions.', 'Pasted table: 2 waters, 1 row left out.', False])
    over = await p.drop([folder.put('dropped.csv', LABORATORY)])
    p.check('a file dropped on the page, which says before what it takes', [over or p.safari, await p.said('dropped.csv: 2 waters, 1 row left out.'), await p.until("document.getElementById('sfDrop').hidden", 10)], [True, 'dropped.csv: 2 waters, 1 row left out.', True])
    # What is something else
    got = []
    for name, content in (('old.xls', b'\xd0\xcf\x11\xe0\xa1\xb1\x1a\xe1' + bytes(600)), ('nothing.csv', ''), ('letter.csv', 'Dear all,\nthis is a letter.\n'), ('broken.json', '{"app": "kvot-simplef')):
        await p.files('#sfWaterFile', [folder.put(name, content)])
        await p.said(f'{name} could not be read')
        got.append(await p.status())
    p.check('what is none of them is said to be none, and the table there is stays', [[x.split(':')[0] for x in got], await p.ev('SFUI.state.table.name'), any('undefined' in x or 'null' in x for x in got)], [[f'{x} could not be read' for x in ('old.xls', 'nothing.csv', 'letter.csv', 'broken.json')], 'dropped.csv', False])
    p.check('an old workbook is told how to become a new one, a file cut short that it is', ['.xlsx' in got[0], got[3]], [True, 'broken.json could not be read: it is not JSON, or it is cut short.'])
    await p.files('#sfWaterFile', [folder.put('solubilities.csv', 'U,Th\n1e-9,2e-9\n2e-9,3e-9\n')])
    p.check('a table of solubilities is taken for what it is, wherever it is opened', [await p.said('solubilities.csv: solubilities of 2 elements'), await p.ev('SFUI.state.table.name')], ['solubilities.csv: solubilities of 2 elements', 'dropped.csv'])
    await p.press('#sfTableCard [data-on-click="sf:removeTable"]')
    await p.press('#sfRun')
    p.check('with the table taken away a run asks for one', [await p.said('Choose the groundwater first'), await p.text('#sfTableCard')], ['Choose the groundwater first', 'No table is open. A file can be dropped anywhere on the page.'])


def many_waters(n):
    """A long table: so many waters around those of a laboratory's."""
    lines = ['Name;Site;pH;Ca (mg/L);Na (mg/L);Cl (mg/L);SO4 (mg/L);HCO3 (mg/L);SiO2 (mg/L)']
    lines += [f'W{i + 1};{"North" if i % 3 else "South"};{6.5 + (i % 29) / 10:.1f};{20 + i % 700};{300 + i % 1100};{400 + i % 2300};{10 + i % 170};{30 + i % 240};{5 + i % 9}' for i in range(n)]
    return '\n'.join(lines) + '\n'


async def part_long(p):
    await p.open(start())
    folder = Folder()
    # The data have a mistake: the table is worked out with SR-Site's meanwhile
    await p.ev("(() => { const d = SFData.clone(SFUI.state.data); d.elements.find((E) => E.el === 'U').solids.forEach((s) => { s.use = false; }); SFUI.setData(d); })()")
    path = folder.put('long.csv', many_waters(5000))
    await p.files('#sfWaterFile', [path])
    p.check('a table of five thousand waters is read, though the data cannot be calculated with', await p.said('long.csv: 5,000 waters. Press Run.'), 'long.csv: 5,000 waters. Press Run.')
    p.check('and is told what is wrong with them when it is to be run', [await p.press('#sfRun'), await p.said('The data have a mistake: U: no solid phase is used in the minimum. Put it right on the Data tab.'), await p.ev('SFUI.state.tab')], [None, 'The data have a mistake: U: no solid phase is used in the minimum. Put it right on the Data tab.', 'data'])
    await p.tab('sweep')
    p.check('and so says every tab that calculates', (await p.text('#sfSweepNote'))[:24], 'The data have a mistake:')
    await p.ev('SFUI.setData(SFData.clone(SFData.SRSITE))')
    await p.tab('table')
    p.check('a hundred waters to a page', [await p.text('#sfTablePager span'), await p.ev("document.querySelectorAll('#sfTableTable tbody:not(.sf-stats) tr').length")], ['1–100 of 5,000 waters', 100])
    await p.press('#sfTablePager [data-key="page:Last page"]')
    p.check('the last of them', await p.ev("window.__text([...document.querySelectorAll('#sfTableTable tbody:not(.sf-stats) tr')].pop().cells[1])"), 'W5000')
    await p.choose('#sfTableGroup', 'South')
    p.check('one group of them', [await p.text('#sfTablePager span'), await p.text('#sfTableUse')], ['1–100 of 1,667 waters', 'Draw only from these 1,667'])
    # The one water that is drawn: by its number where there are many
    await p.choose('#sfDraw', 'fixed')
    p.check('one water of so many is given by its number', [await p.seen('#sfFixed'), await p.seen('#sfFixedAt'), await p.text('#sfFixedLabel')], [False, True, 'The water, 1 to 5,000: W1'])
    await p.type('#sfFixedAt', '5001')
    refused = await p.why('#sfFixedAt')
    await p.type('#sfFixedAt', '1 234')
    p.check('one there is', [refused, await p.text('#sfFixedLabel'), await p.ev('SFUI.state.run.fixedWater')], ['Type a whole number from 1 to 5,000.', 'The water, 1 to 5,000: W1234', 1233])
    await p.choose('#sfDraw', 'randrep')
    # Another table opened while a run goes on
    await p.type('#sfN', '1000000')
    await p.press('#sfRun')
    await p.need('!!SFUI.state.running', 'the long run')
    await p.files('#sfWaterFile', [folder.put('other.csv', many_waters(900))])
    p.check('a table is read while a run goes on, which it leaves alone', [await p.said('other.csv: 900 waters. Press Run.'), await p.ev('SFUI.state.running?.what')], ['other.csv: 900 waters. Press Run.', 'Calculating 1,000,000 realisations'])
    await p.press('#sfStop')
    await p.said('The run was stopped.')
    # A link has no room for so many
    await p.press('[popovertarget="sfCaseMenu"]')
    await p.press('[data-on-click="sf:linkCase"]')
    p.check('a link to it leaves the waters out, and says so', [await p.said('A link to this case is copied, without its groundwater, which is too long for one'), len(await p.ev('window.__clip.text')) < 2000, await p.ev('window.__clip.inPress')], ['A link to this case is copied, without its groundwater, which is too long for one', True, True])


async def part_data(p):
    await p.open(start(dataEl='Sm', tab='data'))
    folder = Folder()
    field = lambda key: f'#sfDataTable [data-key="{key}"]'
    count, said, undo, redo = '#sfDataCount', '#sfDataSaid', '#sfUndo', '#sfRedo'
    dead = lambda sel: p.ev(f"document.querySelector('{sel}').getAttribute('aria-disabled')")
    was = await p.value(field('solid:0:logK'))
    p.check('SR-Site’s data: nothing changed and nothing to undo', [await p.text(count), await p.text(said), await dead(undo), await dead(redo)], ['', '', 'true', 'true'])
    # A constant changed
    got = []
    for text in ('abc', '2000', ''):
        await p.type(field('solid:0:logK'), text)
        got.append([await p.why(field('solid:0:logK')), await p.text(count)])
    p.check('a constant that is none is refused, and nothing changes', got, [['“abc” is not a number.', ''], ['Type a number from −1,000 to 1,000.', ''], ['Type a number.', '']])
    await p.type(field('solid:0:logK'), '−8,0')
    p.check('one typed with a real minus and a comma is taken', [await p.ev("SFUI.state.data.elements.find((E) => E.el === 'Sm').solids[0].logK"), await p.value(field('solid:0:logK')), await p.text(count), await p.ev(f"document.querySelector('{field('solid:0:logK')}').classList.contains('changed')")], [-8, '−8,0', '1 change', True])
    p.check('it is listed against SR-Site’s, and the results are not of it', ['→ −8' in await p.text(said), await p.ev('SFUI.isStale()')], [True, True])
    await p.type(field('solid:0:dlogK'), '0,5')
    await p.type(field('solid:0:dlogK'), '0.50')
    await p.press(undo)
    p.check('Undo takes the last step back, and one that changed nothing is none', [await p.ev("SFUI.state.data.elements.find((E) => E.el === 'Sm').solids[0].dlogK") != 0.5, await p.text(count), await p.said('Undone. The data differ from SR-Site’s in 1 place.')], [True, '1 change', 'Undone. The data differ from SR-Site’s in 1 place.'])
    await p.press(redo)
    p.check('and Redo makes it again', [await p.ev("SFUI.state.data.elements.find((E) => E.el === 'Sm').solids[0].dlogK"), await dead(redo)], [0.5, 'true'])
    await p.key('z', CTRL)
    await p.key('z', META)
    p.check('by the keyboard too', [await p.text(count), await dead(undo)], ['', 'true'])
    await p.key('z', CTRL | SHIFT)
    p.check('both ways', await p.text(count), '1 change')
    await p.press(field('solid:0:back'))
    p.check('an entry is put back by itself', [await p.text(count), await p.value(field('solid:0:logK'))], ['', was])
    await p.type(field('solid:0:logK'), '3')
    again = await p.text(count)
    await p.press(field('solid:0:logK'))
    await p.key('z', META)
    p.check('changed once more it is a change once more; and ⌘ Z in a field is the field’s own', [again, await p.text(count)], ['1 change', '1 change'])
    await p.press(field('solid:0:back'))
    p.check('put back again', [await p.text(count), await p.value(field('solid:0:logK'))], ['', was])
    # A reaction
    rx = field('species:0:rx')
    whole = await p.value(rx)
    await p.type(rx, 'Sm+3 + H2O = SmOH+2')
    p.check('a reaction that does not balance is said, and where', ['charge does not balance' in await p.text(said), 'charge does not balance' in await p.text('#sfDataTable tr[data-row="species:0"] [data-d="remark"]')], [True, True])
    await p.type(rx, 'Sm+3 + = = SmOH+2')
    await p.press('#sfRun')
    p.check('with one that cannot be read there is no run', [await p.said('The data have a mistake:'), await p.ev('SFUI.state.running')], ['The data have a mistake:', None])
    await p.press('#sfDataSaid [data-on-click="sf:changeBack"]')
    p.check('put back from the list', [await p.value(rx), await p.text(said)], [whole, ''])
    # A solid left out
    await p.run()
    before = await p.ev("SFUI.waters().map((w) => SFModel.evaluateWater(SFUI.plan(), w, SFUI.plan().nominal, false).elements[17].control)")
    await p.press(field(f'solid:{before[0]}:use'))
    after = await p.ev("SFUI.waters().map((w) => SFModel.evaluateWater(SFUI.plan(), w, SFUI.plan().nominal, false).elements[17].control)")
    p.check('a solid that is not used controls nothing', [before[0] in after, 'left out of the minimum' in await p.text(said)], [False, True])
    out = await p.ev(f"SFUI.state.data.elements.find((E) => E.el === 'Sm').solids[{before[0]}].id")
    await p.tab('water')
    row = next(r for r in await p.rows('water') if r[0] == 'Sm')
    p.check('nor is it called the next one', [out in row, row[-1] >= 0], [False, True])
    await p.tab('data')
    await p.press(undo)
    # An entry of SR-Site's deleted, and put back where it was
    order = "SFUI.state.data.elements.find((E) => E.el === 'Sm').species.map((x) => x.id)"
    ids = await p.ev(order)
    await p.press(field('species:1:x'))
    fewer = await p.ev(order)
    await p.press('#sfDataSaid [data-on-click="sf:changeBack"]')
    p.check('one deleted is put back in its own place', [fewer, await p.ev(order), await p.text(count)], [ids[:1] + ids[2:], ids, ''])
    # One of one's own
    await p.press('#sfAddSolid')
    n = await p.ev("SFUI.state.data.elements.find((E) => E.el === 'Sm').solids.length - 1")
    p.check('a new solid is not counted before it is whole', [await p.ev('document.activeElement.dataset.key'), await p.text(count), (await p.text(f'#sfDataTable tr[data-row="solid:{n}"] [data-d="remark"]'))[:15]], [f'solid:{n}:rx', '', 'Not in use yet:'])
    await p.type(field(f'solid:{n}:rx'), 'Sm(OH)3(cr) + 2 H+ = Sm+3 + 3 H2O')
    await p.type(field(f'solid:{n}:id'), 'Sm(OH)3(cr)')
    await p.type(field(f'solid:{n}:logK'), '-5')
    half = await p.text(count)
    p.check('nor one whose reaction does not balance', [half, 'does not balance' in await p.text(f'#sfDataTable tr[data-row="solid:{n}"] [data-d="remark"]')], ['', True])
    await p.type(field(f'solid:{n}:rx'), 'Sm(OH)3(cr) + 3 H+ = Sm+3 + 3 H2O')
    p.check('and is when it has its reaction and its constant', [half, await p.said('Sm(OH)3(cr) is used from now on.'), await p.text(count), await p.ev(f"SFModel.evaluateWater(SFUI.plan(), SFUI.waters()[0], SFUI.plan().nominal, false).elements[17].control")], ['', 'Sm(OH)3(cr) is used from now on.', '1 change', n])
    await p.type(field(f'solid:{n}:id'), await p.value(field('solid:0:id')))
    p.check('two of one name there cannot be', await p.why(field(f'solid:{n}:id')), 'There is one of that name already.')
    await p.run()
    s = await in_tab(p, 'samples', samples)
    p.check('the run is made with it', set(s.solid['Sm']), {'Sm(OH)3(cr)'})
    # Kept in a file, and opened again
    await p.tab('data')
    name, data = await p.save('data', 'JSON')
    name2, book = await p.save('data', 'Excel')
    book = sheets_of(book)
    p.check('the data as a file, and as a workbook with the changes', [name, name2, list(book), book['Changes'][1][:2]], ['simplefunctions_data.json', 'simplefunctions_data.xlsx', ['Data', 'Changes'], ['Sm', 'Sm(OH)3(cr)']])
    await p.press(field(f'solid:{n}:x'))
    gone = [await p.said('is deleted. Undo brings it back.'), await p.text(count)]
    await p.files('#sfDataFile', [folder.put(name, data)])
    p.check('deleted, and back again from the file', [gone, await p.said('thermodynamic data with 1 change from SR-Site’s.'), await p.text(count)], [['is deleted. Undo brings it back.', ''], 'thermodynamic data with 1 change from SR-Site’s.', '1 change'])
    await p.press('#sec-data > summary')
    await p.press('#sfResetData')
    p.check('all of it SR-Site’s again', [await p.text(count), await p.seen('#sfResetData'), await p.said('The thermodynamic data are SR-Site’s again.')], ['', False, 'The thermodynamic data are SR-Site’s again.'])
    # A file with one element fewer, one more, one under another master species, and an entry that is none
    doc = json.loads(data)
    whole = doc.get('data', doc)
    els = whole['elements']
    of = {E['el']: E for E in els}
    of['U']['master'] = 'U+4'
    of['Sr']['species'].append({'id': '', 'rx': '', 'logK': None})
    of['Sr']['solids'].append({'id': 'nonsense'})
    new = {**json.loads(json.dumps(of['Ni'])), 'el': 'Co', 'name': 'Cobalt', 'master': 'Co+2', 'species': [], 'solids': [{'id': 'Co(OH)2(cr)', 'rx': 'Co(OH)2(cr) + 2 H+ = Co+2 + 2 H2O', 'logK': 12.2, 'dlogK': 0.5}]}
    whole['elements'] = [E for E in els if E['el'] not in ('Tc', 'Sm')] + [of['Sm'], new]
    of['Sm']['solids'] = [x for x in of['Sm']['solids'] if x['id'] != 'Sm(OH)3(cr)']
    await p.files('#sfDataFile', [folder.put('others.json', json.dumps(doc))])
    told = await p.said('of its entries are left out')
    listed = "SFUI.edits().filter((c) => c.kind === 'element').map((c) => [c.el, c.what])"
    p.check('a file whose elements are others: what is unusable in it is said', ['others.json' in await p.status(), 'nonsense' in await p.status(), bool(told)], [True, True, True])
    p.check('and what is another is listed', sorted(await p.ev(listed)), [['Co', 'added'], ['Tc', 'removed'], ['U', 'changed']])
    await p.press('[popovertarget="sfCaseMenu"]')
    await p.press('[data-on-click="sf:linkCase"]')
    await p.said('A link that opens this page with this case is copied.')
    link = await p.ev('window.__clip.text')
    mine = 'JSON.stringify(SFUI.state.data)'
    kept = await p.ev(mine)
    await p.goto()
    p.check('kept over a reload', await p.ev(mine) == kept)
    await p.ev("window.name = ''")
    await p.goto(link[link.index('#'):])
    p.check('data that cannot be run with are opened, and why there is no run is said', await p.said('The case in the link is open. The data have a mistake: U'), 'The case in the link is open. The data have a mistake: U')
    p.check('and by a link', [sorted(await p.ev(listed)), await p.ev("SFUI.state.data.elements.find((E) => E.el === 'Co').solids.length")], [[['Co', 'added'], ['Tc', 'removed'], ['U', 'changed']], 1])
    await p.tab('data')
    for _ in range(3):
        i = await p.ev("SFUI.edits().findIndex((c) => c.kind === 'element')")
        await p.press(f'#sfDataSaid [data-on-click="sf:changeBack"][data-i="{i}"]')
    p.check('each is put back from the list, in its own place', await p.ev("[SFUI.edits().length, SFUI.state.data.elements.map((E) => E.el).join() === SFData.SRSITE.elements.map((E) => E.el).join(), SFUI.state.data.elements.find((E) => E.el === 'U').master]"), [0, True, 'UO2+2'])
    # A solid that is only begun
    await p.choose('#sfDataEl', 'Sm')
    await p.press('#sfAddSolid')
    n = await p.ev("SFUI.state.data.elements.find((E) => E.el === 'Sm').solids.length - 1")
    await p.type(field(f'solid:{n}:rx'), 'Sm(OH)3(cr) + 3 H+ = Sm+3 + 3 H2O')
    await p.goto()
    p.check('a solid that is only begun is there after a reload, and not in use', [await p.value(field(f'solid:{n}:rx')), await p.text(count), (await p.text(f'#sfDataTable tr[data-row="solid:{n}"] [data-d="remark"]'))[:15]], ['Sm(OH)3(cr) + 3 H+ = Sm+3 + 3 H2O', '', 'Not in use yet:'])
    await p.press(field(f'solid:{n}:x'))
    # The water's own ions
    await p.choose('#sfDataEl', 'major')
    p.check('the ions of the water have their constants there too, and nothing is added to them', [await p.seen('#sfAddSpecies'), await p.ev("!!document.querySelector('#sfDataTable tr[data-row^=major]')"), await p.ev("document.querySelector('#sfDataTable [name^=id-major]').readOnly")], [False, True, True])
    rows = await p.rows('data')
    p.check('every constant in the CSV file, SR-Site’s beside it', [rows[0][:5], all(r[4] == r[7] for r in rows[1:]), len(rows) > 200], [['Element', 'Kind', 'Name', 'Reaction', 'log K'], True, True])


async def part_case(p):
    await p.open(start())
    folder = Folder()
    # A case of one's own: a table, a change in the data, settings, a changed water
    await p.files('#sfWaterFile', [folder.put('mine.csv', LABORATORY)])
    await p.said('mine.csv: 2 waters')
    await p.type('#sfSeed', '11')
    await p.press('#sfLhs')
    await p.ev("(() => { const d = SFData.clone(SFUI.state.data); d.elements.find((E) => E.el === 'U').solids[0].logK += 0.25; SFUI.setData(d); })()")
    await p.press('#sec-output > summary')
    await p.choose('#sfUnits', 'molm3')
    await p.run()
    s = await in_tab(p, 'samples', samples)
    await p.tab('water')
    await p.type('#sfWaterRow', '2')
    await p.type('#sfW-pH', '9')
    menu = '[popovertarget="sfCaseMenu"]'
    await p.press(menu)
    name, case = await p.saved(p.press('[data-on-click="sf:saveCase"]'), 'the case')
    p.check('a case is written, its groundwater with it', [name, await p.said('The case is written, its groundwater with it.'), [w['id'] for w in json.loads(case)['groundwater']['waters']]], ['simplefunctions_case.json', 'The case is written, its groundwater with it.', ['KFM01A', 'KLX13A']])
    await p.press(menu)
    await p.press('[data-on-click="sf:linkCase"]')
    p.check('and a link to it, asked for in the press', [await p.said('A link that opens this page with this case is copied. The case is in the link itself; nothing was sent.'), await p.ev('window.__clip.inPress')], ['A link that opens this page with this case is copied. The case is in the link itself; nothing was sent.', True])
    link = await p.ev('window.__clip.text')
    settings = "[SFUI.state.run.seed, SFUI.state.run.lhs, SFUI.state.units, SFUI.state.table?.name, SFUI.edits().map((c) => [c.el, c.what]), SFUI.state.water.row, SFUI.state.water.edits, document.getElementById('sfSeed').value, document.getElementById('sfLhs').checked, document.getElementById('sfUnits').value]"
    mine = [11, False, 'molm3', 'mine.csv', [['U', 'changed']], 2, {'pH': 9}, '11', False, 'molm3']
    # As it was left
    await p.goto()
    p.check('the page loaded again is as it was left, the table of one’s own with it', [await p.ev(settings), await p.ev('SFUI.state.tab'), await p.ev("document.getElementById('sec-output').open"), await p.value('#sfW-pH')], [mine, 'water', True, '9'])
    p.check('and has the same run', (await in_tab(p, 'samples', samples)).S == s.S)
    one = json.loads(case)
    one['groundwater']['use'] = {'text': 'klx'}
    await p.files('#sfCaseFile', [folder.put('one.json', json.dumps(one))])
    await p.need('SFUI.waters().length === 1', 'the case')
    await p.idle()
    drawn = [await p.text('#sfWaterCount'), await p.ev('SFUI.waters().map((w) => w.id)')]
    await p.goto()
    p.check('a case that draws from some of its waters does so, also when the page is loaded again', [drawn, [await p.text('#sfWaterCount'), await p.ev('SFUI.waters().map((w) => w.id)')], (await in_tab(p, 'table', lambda q: q.value('#sfTableFind')))], [['1 water', ['KLX13A']], ['1 water', ['KLX13A']], 'klx'])
    one['run'].update({'draw': 'fixed', 'fixedWater': 1})
    del one['groundwater']['use']
    await p.files('#sfCaseFile', [folder.put('second.json', json.dumps(one))])
    await p.need('SFUI.waters().length === 2', 'the case')
    await p.idle()
    p.check('and one that draws one water draws that one', [await p.value('#sfFixed'), set((await in_tab(p, 'samples', samples)).name)], ['1', {'KLX13A'}])
    await p.ev("sessionStorage.clear()")
    await p.goto()
    p.check('in another browser tab the table is not there, which is said', [await p.ev('SFUI.state.table'), (await p.status()).split('.')[1], await p.value('#sfSeed')], [None, 'csv” was open last', '11'])
    # Opened from the file, over something else
    clean = "window.name = ''"  # by which the next document begins as the first of the part did
    await p.ev(clean)
    await p.goto()
    p.check('(a visit that knows nothing of it)', [await p.value('#sfSeed'), await p.text('#sfDataCount')], ['1', ''])
    await p.drop([folder.put(name, case)])
    await p.until("SFUI.state.table?.name === 'mine.csv'")
    await p.said(f'{FEW} realisations in')
    await p.idle()
    p.check('the case opened from its file, by a drop, runs at once', [await p.ev(settings), (await in_tab(p, 'samples', samples)).S == s.S], [mine, True])
    # One made with a built-in example, which is in it by its name
    await p.choose('#sfExample', 'tr1061ex')
    await p.press(menu)
    _, small = await p.saved(p.press('[data-on-click="sf:saveCase"]'), 'the case')
    await p.choose('#sfExample', 'tr1061')
    await p.files('#sfCaseFile', [folder.put('example.json', small)])
    p.check('one with a built-in example has its waters again', [await p.until("SFUI.state.example === 'tr1061ex'"), await p.ev('SFUI.waters().length'), 'waters' in json.loads(small)['groundwater']], [True, 1, False])
    await p.idle()
    # From the link
    await p.ev(clean)
    await p.goto(link[link.index('#'):])
    await p.said(f'{FEW} realisations in')
    await p.idle()
    p.check('and from the link, whose address is a plain one again', [await p.ev(settings), await p.ev('location.hash'), await p.ev('SFUI.state.tab'), (await in_tab(p, 'samples', samples)).S == s.S], [mine, '', 'water', True])
    # Changes that are in the data give way to a case's, and are not lost
    await p.ev("(() => { const d = SFData.clone(SFUI.state.data); d.elements.find((E) => E.el === 'Th').solids[0].logK += 1; SFUI.setData(d); })()")
    await p.files('#sfCaseFile', [folder.put(name, case)])
    p.check('changes there were in the data gave way to it, and the line says where they are', await p.said('Your 2 changes in the data gave way to it: Undo on the Data tab brings them back.'), 'Your 2 changes in the data gave way to it: Undo on the Data tab brings them back.')
    await p.idle()
    await p.tab('data')
    await p.press('#sfUndo')
    p.check('and there they are', sorted(await p.ev('SFUI.edits().map((c) => c.el)')), ['Th', 'U'])
    # A link that lost some of itself
    await p.ev(clean)
    whole = link[link.index('#'):]
    await p.goto(whole[:60] + whole[62:])
    p.check('a link that is not whole says so, and the page is a first visit’s', [await p.said('The link could not be read: it is not whole: characters are missing from it or have been changed.'), await p.ev('SFUI.state.example'), await p.ev('!!SFUI.state.result')], ['The link could not be read: it is not whole: characters are missing from it or have been changed.', 'tr1061range', True])
    # One that comes while the page is open
    await p.ev(f'location.hash = {json.dumps(whole)}')
    p.check('one followed on the open page is opened there', [await p.settle('SFUI.state.run.seed', 11), await p.until("SFUI.state.table?.name === 'mine.csv'")], [11, True])
    await p.idle()
    # What a file has that no page wrote
    doc = json.loads(case)
    doc['run'].update({'n': 'many', 'seed': -4, 'draw': 'all'})
    doc['units'] = 'grams'
    doc['groundwater']['waters'][1]['pH'] = 'x'
    doc['groundwater']['name'] = '<img src=x onerror=window.__bad=1>'
    await p.files('#sfCaseFile', [folder.put('odd.json', json.dumps(doc))])
    p.check('of a file with odd things in it what is right is taken, and the rest said', [await p.said('odd.json is open.'), await p.ev('[SFUI.state.run.n, SFUI.state.run.seed, SFUI.state.run.draw, SFUI.state.units]'), '1 of its waters could not be used.' in await p.status(), await p.ev('SFUI.state.table.waters.length')], ['odd.json is open.', [6916, 1, 'randrep', 'molkg'], True, 1])
    p.check('and a name is a text, whatever it looks like', [await p.text('#sfTableCard b'), await p.ev('window.__bad ?? null')], ['<img src=x onerror=window.__bad=1>', None])


async def part_panel(p):
    await p.open(start())
    focus = "document.activeElement.id"
    # The row of tabs by the keyboard
    p.check('the row of tabs is one stop for the keyboard', await p.ev("[...document.querySelectorAll('.sf-tabs [role=tab]')].filter((b) => b.tabIndex === 0).map((b) => [b.id, b.getAttribute('aria-selected')])"), [['sfTab-summary', 'true']])
    await p.press('#sfTab-summary')
    got = []
    for k in ('ArrowRight', 'ArrowLeft', 'ArrowLeft', 'Home', 'End'):
        await p.key(k)
        got.append([await p.ev(focus), await p.ev('SFUI.state.tab')])
    p.check('the arrows go from tab to tab, round the ends', got, [['sfTab-dist', 'dist'], ['sfTab-summary', 'summary'], ['sfTab-help', 'help'], ['sfTab-summary', 'summary'], ['sfTab-help', 'help']])
    # A menu
    await p.tab('summary')
    button, menu = '#pane-summary [popovertarget="sfExport-summary"]', "document.getElementById('sfExport-summary').matches(':popover-open')"
    await p.enter(button)
    first = await p.ev('window.__text(document.activeElement)')
    await p.key('ArrowDown')
    second = await p.ev('window.__text(document.activeElement)')
    await p.key('End')
    last = await p.ev('window.__text(document.activeElement)')
    await p.key('Escape')
    p.check('a menu takes the keyboard to its first entry, the arrows go through it and Escape shuts it', [first, second, last, await p.ev(menu), await p.ev(f"document.activeElement === document.querySelector('{button}')")], ['CSV', 'Excel', 'SVG drawing', False, True])
    await p.press(button)
    inside = await p.ev("(() => { const m = document.getElementById('sfExport-summary').getBoundingClientRect(); return m.left >= 0 && m.right <= innerWidth && m.top >= 0 && m.bottom <= innerHeight; })()")
    b = await p.ev("(() => { const r = document.querySelector('#sfRunLine').getBoundingClientRect(); return [r.left + 40, r.top + r.height / 2]; })()")
    await p.mouse('mousePressed', *b)
    await p.mouse('mouseReleased', *b)
    p.check('it lies within the window, and a press beside it shuts it', [inside, await p.settle(menu, False, 10)], [True, False])
    # A button held down holds back the drawing; the browser's own menu takes the release for itself
    drawn = "document.querySelector('#sfSumTable tbody tr td:nth-child(3)').textContent"
    log = await p.ev(drawn)
    await p.ev("document.querySelector('#sfRunLine').dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, button: 0 }))")
    await p.ev("SFUI.setView('summary.as', 'value')")
    await p.turn()
    still = await p.ev(drawn)
    await p.ev("document.querySelector('#sfRunLine').dispatchEvent(new MouseEvent('contextmenu', { bubbles: true }))")
    p.check('nothing is drawn under a button that is held down, until it is let go or the browser’s own menu has come', [still == log, await p.until(f'{drawn} !== {json.dumps(log)}')], [True, True])
    await p.ev("SFUI.setView('summary.as', 'log')")
    # The edge
    width = "Math.round(document.getElementById('sfSide').getBoundingClientRect().width)"
    own = await p.ev(width)
    edge = "(() => { const r = document.getElementById('sfResize').getBoundingClientRect(); return [r.left + r.width / 2, r.top + 300]; })()"
    x, y = await p.ev(edge)
    await p.drag(x, y, 85)
    wide = await p.ev(width)
    p.check('the edge of the settings is drawn along with the mouse', [wide, await p.ev("document.getElementById('sfResize').getAttribute('aria-valuenow')")], [own + 85, str(own + 85)])
    x, y = await p.ev(edge)
    await p.drag(x, y, -900)
    narrow = await p.ev(width)
    await p.goto()
    p.check('no narrower than the fields need, and is kept', [narrow, await p.ev(width)], [260, 260])
    await p.press('#sfResize', times=2)
    p.check('a double click gives it its own width', await p.ev(width), own)
    await p.key('ArrowRight')
    await p.key('ArrowRight', SHIFT)
    by_keys = await p.ev(width)
    await p.key('Enter')
    p.check('the keyboard draws it too, and Enter gives it back', [by_keys, await p.ev(width)], [own + 80, own])
    # The sections, and an (i)
    await p.press('#sec-water > summary')
    await p.goto()
    p.check('a section that was shut is shut again', [await p.ev("document.getElementById('sec-water').open"), await p.ev("document.getElementById('sec-sampling').open")], [False, True])
    await p.press('#sec-water > summary')
    info, panel = '[data-info="set:draw"]', "document.querySelector('.info-panel-title')?.textContent ?? null"
    now = "document.querySelector('.info-choices dt.is-current')?.textContent ?? null"
    await p.press(info)
    p.check('an (i) opens its panel, the choice that is set marked', [await p.settle(panel, 'Groundwater draw', 10), await p.ev(now)], ['Groundwater draw', 'At random, with replacement'])
    await p.choose('#sfDraw', 'inorder')
    p.check('which follows the setting', await p.settle(now, 'In table order', 10), 'In table order')
    await p.press('.info-panel .info-more, .info-panel [data-info-more], .info-panel-more')
    p.check('and leads to the Help', [await p.settle('SFUI.state.tab', 'help', 10), await p.ev("document.querySelector('#sfHelpToc [aria-current]')?.textContent")], ['help', 'The sampling'])
    await p.press(info)
    await p.press(info)
    p.check('the same (i) shuts it', await p.settle(panel, None, 10), None)


async def part_help(p):
    await p.open(start())
    await p.tab('help')
    heads = await p.ev("[...document.querySelectorAll('#sfHelpText h3, #sfHelpText h4')].map((h) => [h.id, window.__text(h)])")
    p.check('every section is in the list, with an address of its own', [await p.ev("[...document.querySelectorAll('#sfHelpToc a')].map((a) => [a.getAttribute('href').slice(1), window.__text(a)])"), len({i for i, _ in heads})], [heads, len(heads)])
    links = await p.ev("[...document.querySelectorAll('#sfHelpText a[href^=\"#\"]')].filter((a) => !document.getElementById(a.getAttribute('href').slice(1))).map((a) => a.outerHTML)")
    p.check('no link in the text leads nowhere', links, [])
    said = await p.ev("Object.entries(SFUI.topics).map(([k, t]) => [k, (typeof t === 'function' ? t() : t).more]).filter(([, m]) => m && window.__text(document.getElementById(m.id)) !== m.label).map(([k, m]) => `${k}: ${m.label}`)")
    p.check('and what an (i) says it leads to is what the section is called', said, [])
    # Going to them
    at = "document.querySelector('#sfHelpToc [aria-current]')?.textContent ?? null"
    top = "(() => { const a = document.getElementById('sfHelpText').getBoundingClientRect(), h = document.getElementById('%s').getBoundingClientRect(); return h.top >= a.top && h.top < a.bottom; })()"
    got = []
    for i in ('help-percentiles', 'help-check', 'help-refs', 'help-start'):
        await p.press(f'#sfHelpToc a[href="#{i}"]')
        got.append([i, await p.ev(at) == dict(heads)[i], await p.ev(top % i)])
    p.check('a section pressed is in sight and marked, also those near the end', got, [[i, True, True] for i in ('help-percentiles', 'help-check', 'help-refs', 'help-start')])
    await p.ev("document.getElementById('sfHelpText').scrollTop = document.getElementById('help-data').offsetTop - document.getElementById('sfHelpText').offsetTop")
    p.check('and the mark goes along when the text is moved', await p.settle(at, 'The thermodynamic data', 10), 'The thermodynamic data')
    # The search
    find = '#sfHelpFind'
    await p.type(find, 'ionic strength', leave=None)
    n = await p.ev("document.querySelectorAll('#sfHelpHits a').length")
    p.check('words looked for: the places that have them, where the sections were', [n > 3, await p.text('#sfHelpSaid'), await p.seen('#sfHelpToc')], [True, f'{n} places.', False])
    await p.key('Enter')
    here = await p.ev("window.__marks('sf-help-at').map((x) => x.toLowerCase())")
    p.check('Enter goes to the first, its words marked', [await p.ev("[...document.querySelectorAll('#sfHelpHits a')].findIndex((a) => a.hasAttribute('aria-current'))"), {w for x in here for w in x.split()} <= {'ionic', 'strength'}, len(here) > 0], [0, True, True])
    await p.key('Enter', SHIFT)
    p.check('with Shift to the one before, round the end', await p.ev("[...document.querySelectorAll('#sfHelpHits a')].findIndex((a) => a.hasAttribute('aria-current'))"), n - 1)
    await p.type(find, 'hco3', leave=None)
    p.check('an ion is found however its digits stand', await p.ev("document.querySelectorAll('#sfHelpHits a').length > 0"))
    await p.type(find, 'k', leave=None)
    p.check('a letter by itself is not looked for', [await p.text('#sfHelpSaid'), await p.seen('#sfHelpHits a')], ['Two letters or more are looked for.', False])
    await p.type(find, 'xyzzy', leave=None)
    p.check('what is not there is said not to be', await p.text('#sfHelpSaid'), 'No place in the Help has this.')
    await p.key('Escape')
    p.check('Escape gives the sections back', [await p.value(find), await p.seen('#sfHelpToc'), await p.ev("window.__marks('sf-help-find').length")], ['', True, 0])
    # By an address
    await p.goto('#help-split')
    p.check('an address with a section’s name opens the Help there', [await p.ev('SFUI.state.tab'), await p.settle(at, 'Groundwater or constants', 10)], ['help', 'Groundwater or constants'])
    await p.tab('summary')
    await p.ev("location.hash = '#help-reactions'")
    p.check('also on a page that is open', [await p.settle('SFUI.state.tab', 'help', 10), await p.settle(at, 'Writing a reaction', 10)], ['help', 'Writing a reaction'])


async def part_phone(p):
    await p.open(start(), width=390, height=664, mobile=True)

    async def tap(sel):
        await p.need(f'!!document.querySelector({json.dumps(sel)})?.getClientRects().length', f'something to tap at {sel}')
        last, now = False, None
        while now is None or now != last:
            last = now
            await p.ev(f"document.querySelector({json.dumps(sel)}).scrollIntoView({{ block: 'nearest', inline: 'nearest', behavior: 'instant' }})")
            await p.frames(2)
            now = await p.ev(f"(() => {{ const r = document.querySelector({json.dumps(sel)}).getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; }})()")
        await p.call('Input.dispatchTouchEvent', {'type': 'touchStart', 'touchPoints': [{'x': now[0], 'y': now[1]}]})
        await p.call('Input.dispatchTouchEvent', {'type': 'touchEnd', 'touchPoints': []})
        await p.turn(3)
    p.check('on a phone the settings are folded to their buttons', [await p.seen('#sfN'), await p.seen('#sfRun'), await p.seen('#sfSideMore'), await p.seen('#sfResize')], [False, True, True, False])
    small = "[...document.querySelectorAll('.sf input:not([type=checkbox]):not([type=file]), .sf select, .sf textarea')].filter((e) => e.getClientRects().length && parseFloat(getComputedStyle(e).fontSize) < 16).map((e) => e.id || e.name).join(' ')"
    wide, tiny = [], []
    for name in TABS:
        await tap(f'#sfTab-{name}')
        await p.need(f"SFUI.state.tab === '{name}'", f'the {name} tab')
        await p.turn(3)
        wide.append([name, await p.ev(TOO_WIDE)])
        tiny.append([name, await p.ev(small)])
        p.check(f'its tab is in sight when {name} is open', await p.ev(f"(() => {{ const r = document.getElementById('sfTab-{name}').getBoundingClientRect(); return r.left >= 0 && r.right <= innerWidth; }})()"))
    p.check('nothing is wider than the window, on any tab', [x for x in wide if x[1]], [])
    p.check('and no table of the Help has to be moved sideways', await p.ev("[...document.querySelectorAll('#sfHelpText table')].filter((t) => t.scrollWidth > t.clientWidth + 1).map((t) => t.textContent.trim().slice(0, 40))"), [])
    p.check('no field has letters under 16 px, which would have the page enlarged', [x for x in tiny if x[1]], [])
    p.check('arrows lead to the tabs out of sight', [await p.seen('#sfTabsBack'), await p.seen('#sfTabsOn')], [True, False])
    await tap('#sfTabsBack')
    p.check('back towards the first', await p.settle("!document.getElementById('sfTabsOn').hidden", True, 10))
    await tap('#sfSideMore')
    p.check('the settings unfold', [await p.seen('#sfN'), await p.ev("document.getElementById('sfSideMore').getAttribute('aria-expanded')"), await p.ev(TOO_WIDE)], [True, 'true', ''])
    await tap('#sfN')
    await p.ev("document.getElementById('sfN').select()")
    await p.call('Input.insertText', {'text': '300'})
    await tap('#sfRun')
    p.check('a number typed and Run tapped at once: the run has that many', await p.said('300 realisations in'), '300 realisations in')
    await p.idle()
    await tap('#sfSideMore')
    # A line of the summary, and an element of a water, whose detail stands under the table
    await tap('#sfTab-summary')
    await tap('#sfSumTable [data-key="el:Np"]')
    p.check('an element tapped opens its distribution', [await p.settle('SFUI.state.tab', 'dist', 10), await p.value('#sfDistEl')], ['dist', 'Np'])
    await tap('#sfTab-water')
    await tap('#sfWaterTable [data-key="el:Se"]')
    p.check('one tapped in a water is brought into sight, taken apart', await p.settle("(() => { const h = document.querySelector('#sfWaterDetail h3').getBoundingClientRect(); return document.querySelector('#sfWaterDetail h3').textContent === 'Selenium in this water' && h.top > 0 && h.bottom < innerHeight; })()", True, 10))
    # The menu, and the Help's list
    await tap('#sfTab-table')
    await tap('#pane-table [popovertarget="sfExport-table"]')
    p.check('a menu lies within the window', await p.ev("(() => { const m = document.getElementById('sfExport-table'); const r = m.getBoundingClientRect(); return m.matches(':popover-open') && r.left >= 0 && r.right <= innerWidth && r.bottom <= innerHeight; })()"))
    await tap('#sfExport-table [data-i="0"]')
    p.check('and its entries can be tapped', await p.said('groundwater.csv written.'), 'groundwater.csv written.')
    await tap('#sfTab-help')
    await tap('#sfHelpTocToggle')
    await tap('#sfHelpToc a[href="#help-columns"]')
    p.check('the Help’s sections unfold, and fold again when one is chosen', [await p.seen('#sfHelpToc'), await p.ev("(() => { const h = document.getElementById('help-columns').getBoundingClientRect(); return h.top >= 0 && h.top < innerHeight; })()")], [False, True])
    # The box of the columns
    folder = Folder()
    await p.files('#sfWaterFile', [folder.put('bare.csv', re.sub(r' \(m[gV]/?L?\)', '', LABORATORY))])
    await p.need("document.getElementById('sfColumns').open", 'the box of the columns')
    p.check('the box of the columns fits the window, and its button is in it', [await p.ev(TOO_WIDE), await p.ev("(() => { const r = document.getElementById('sfColumnsUse').getBoundingClientRect(); return r.left >= 0 && r.right <= innerWidth && r.bottom <= innerHeight; })()")], ['', True])
    await tap('#sfColumnsUse')
    p.check('which uses them', await p.said('bare.csv: 2 waters, 1 row left out.'), 'bare.csv: 2 waters, 1 row left out.')
    # On its side
    await p.size(664, 390, True)
    wide = []
    for name in TABS:
        await p.ev(f"SFPage.showTab('{name}')")
        await p.turn(3)
        wide.append([name, await p.ev(TOO_WIDE)])
    p.check('nor is anything wider when the phone is held sideways', [x for x in wide if x[1]], [])
    # A tablet: the edge of the settings under a finger, which to a browser has tapped when it went only a little way
    await p.size(1024, 768, True)
    await p.ev("SFPage.showTab('summary')")
    await p.frames(3)
    await p.ev("window.__clicks = []; document.addEventListener('click', (e) => window.__clicks.push(e.target.id || e.target.tagName), true)")
    x, y, was = await p.ev("(() => { const r = document.getElementById('sfResize').getBoundingClientRect(); return [r.left + r.width / 2, r.top + 220, document.getElementById('sfSide').getBoundingClientRect().width]; })()")
    for k in range(7):
        await p.call('Input.dispatchTouchEvent', {'type': 'touchMove' if k else 'touchStart', 'touchPoints': [{'x': x + 2 * k, 'y': y, 'radiusX': 10, 'radiusY': 10}]})
        await p.frames(1)
    await p.call('Input.dispatchTouchEvent', {'type': 'touchEnd', 'touchPoints': []})
    await p.ev('new Promise((r) => setTimeout(r, 400))')  # longer than a browser waits for a second tap
    p.check('the edge goes along with a finger a short way, which is no tap on what is beside it', [round(await p.ev("document.getElementById('sfSide').getBoundingClientRect().width") - was), await p.ev('window.__clicks')], [12, []])


async def part_alone(p):
    # Without what comes from elsewhere, and with no worker: the page does the calculation itself
    more = """for (const name of ['Plotly', 'JSZip']) Object.defineProperty(window, name, { configurable: true, get() { return undefined; }, set() {} });
      window.__workers = 0; const W = window.Worker; window.Worker = class extends W { constructor(...a) { window.__workers++; if (location.hash !== '#lost') throw new Error('no worker here'); super(a[0].replace('sf-worker', 'no-such-worker'), ...a.slice(1)); } };"""
    await p.open(start(), more=more)
    p.check('where no worker can be started the page does the run itself', [await p.said(f'{FEW} realisations in'), await p.ev('window.__workers')], [f'{FEW} realisations in', 1])
    here = await in_tab(p, 'samples', samples)
    await p.tab('dist')
    p.check('without the charts’ library the tab says so, and its figures are there', [await p.text('#sfChartDist'), len(await p.cells('#sfDistNote'))], ['The charts are drawn by Plotly, which could not be loaded. The tables and the files do without it.', 1])
    for name in TABS:
        await p.tab(name)
    p.check('every tab does without it', p.errors, [])
    await p.tab('summary')
    await p.entry('summary', 'Excel')
    p.check('a workbook needs its own, and CSV does not', [await p.said('The Excel writer could not be loaded. CSV does without it.'), (await p.save('summary', 'CSV'))[0]], ['The Excel writer could not be loaded. CSV does without it.', 'simplefunctions_summary.csv'])
    await p.press('#sfSplit')
    p.check('the split is done here too', await p.said('Split: the groundwater alone'), 'Split: the groundwater alone')
    await p.type('#sfN', '1000000')
    await p.press('#sfRun')
    await p.need("parseFloat(document.getElementById('sfProgressBar').style.width) > 0", 'the bar')
    await p.press('#sfStop')
    p.check('and can be stopped', await p.said('The run was stopped. The results are those of the run before.'), 'The run was stopped. The results are those of the run before.')
    # A worker whose script does not come
    await p.type('#sfN', str(FEW))
    await p.goto('#lost')
    p.check('nor does one whose script does not come keep the page from it', [await p.said(f'{FEW} realisations in'), await p.ev('window.__workers'), (await in_tab(p, 'samples', samples)).S == here.S], [f'{FEW} realisations in', 1, True])


PARTS = {k[5:]: v for k, v in list(globals().items()) if k.startswith('part_')}


async def main():
    asked = sys.argv[1:] or list(PARTS)
    unknown = [a for a in asked if a not in PARTS]
    if unknown:
        print(f'no part named {", ".join(unknown)}; there are {", ".join(PARTS)}')
        return 2
    browser = Browser()
    await browser.start()
    if browser.safari and 'phone' in asked:
        print('phone is left out: there is no finger in this engine')
        asked = [a for a in asked if a != 'phone']
    gate = asyncio.Semaphore(1 if browser.safari else max(1, AT_ONCE))
    total, failures, began = 0, [], time.monotonic()

    async def one(name):
        nonlocal total
        async with gate:
            page, t0 = Page(browser, name), time.monotonic()
            try:
                await PARTS[name](page)
                page.check('no error of the page’s, and no box of the browser’s own', [page.errors, page.dialogs], [[], 0])
            except Enough:
                pass
            except Exception as err:  # what a part cannot go on without: it stops there, and says so
                try:
                    page.check(f'the part ends ({type(err).__name__}: {str(err)[:300]}; the page’s errors: {page.errors})', False)
                except Enough:
                    pass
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
