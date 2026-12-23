"""What the browser test of inkomstdeklaration.html is made of.

A tab with a storage of its own (a browser context), so that the parts of the
test run at the same time in one browser; keys, typing, presses and taps as
trusted CDP events; files put in the page's file field or dropped on it; and
waiting for what is to happen instead of pausing for a while.

Start a server on the repository root and headless Chrome, by default on
ports 8884 and 9384 (SRU_HTTP_PORT and SRU_CDP_PORT for others; check them
first with lsof -nP -iTCP:<port> -sTCP:LISTEN, other programs use ports too):

    python3 resources/tests/serve.py 8884
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" \\
      --headless=new --remote-debugging-port=9384 --no-first-run --mute-audio \\
      --user-data-dir=/tmp/srutest --disable-gpu about:blank

With SRU_SHOTS=<folder> the test saves pictures there.
"""
import asyncio
import base64
import contextlib
import itertools
import json
import os
import shutil
import subprocess
import sys
import tempfile
import time
import urllib.request

import websockets

HTTP = int(os.environ.get('SRU_HTTP_PORT', '8884'))
CDP = int(os.environ.get('SRU_CDP_PORT', '9384'))
ORIGIN = f'http://127.0.0.1:{HTTP}'
URL = f'{ORIGIN}/inkomstdeklaration.html'
SHOTS = os.environ.get('SRU_SHOTS')
# How long a thing may take before it counts as not happening: longer on a machine at work.
PATIENCE = float(os.environ.get('SRU_PATIENCE', '15'))
ANSWER = max(60, 4 * PATIENCE)   # and for one answer of the browser
# What Chrome answers a question that reaches a page in the moment it gives way to another.
LEAVING = ('Inspected target navigated or closed', 'Execution context was destroyed', 'Cannot find context with specified id')
# The page's scripts, which the test files are made with. A copy with a fault in it is tested with its own.
JS = os.environ.get('SRU_JS') or os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), 'js')

# The page's clock stands at a day in the filing season, so that the periods and the last days are the same every day.
CLOCK = """(() => {
  if (window.__clock) return;
  window.__clock = 1;
  const Real = Date, ahead = Real.UTC(2027, 1, 1, 9) - Real.now();
  window.Date = class extends Real {
    constructor(...a) { if (a.length) super(...a); else super(Real.now() + ahead); }
    static now() { return Real.now() + ahead; }
  };
})()"""

KEYS = {
    'Enter': ('Enter', 13, '\r'), ' ': ('Space', 32, ' '), 'Escape': ('Escape', 27, ''), 'Tab': ('Tab', 9, ''),
    'Backspace': ('Backspace', 8, ''), 'ArrowRight': ('ArrowRight', 39, ''), 'ArrowLeft': ('ArrowLeft', 37, ''),
    'ArrowUp': ('ArrowUp', 38, ''), 'ArrowDown': ('ArrowDown', 40, ''), 'Home': ('Home', 36, ''), 'End': ('End', 35, ''),
}


class Report:
    """The checks of one part, printed together when it is done."""

    def __init__(self, name):
        self.name, self.lines, self.failures, self.n = name, [], [], 0

    def check(self, label, got, want=True):
        self.n += 1
        ok = got == want
        self.lines.append(f'{"ok  " if ok else "FAIL"}  {label}' + ('' if ok else f': {got!r} (expected {want!r})'))
        if not ok:
            self.failures.append(f'{self.name}: {label}')
        return ok


class Stop(Exception):
    """A part cannot go on: what it needed never came."""


class Page:
    # What the page says when the work is kept in the browser.
    SAYS_KEPT = r'Sparat i webbläsaren \d\d:\d\d'

    def __init__(self, ws, report, folder, context):
        self.ws, self.report, self.folder, self.context = ws, report, folder, context
        self.ids, self.pending, self.sid, self.before, self.front = itertools.count(1), {}, None, None, [self]
        self.errors, self.console, self.dialogs, self.requests, self.choosers = [], [], [], [], []

    async def attach(self):
        """A tab of this page's own, with the clock set."""
        target = (await self.call('Target.createTarget', {'url': 'about:blank', 'browserContextId': self.context}))['targetId']
        self.sid = (await self.call('Target.attachToTarget', {'targetId': target, 'flatten': True}))['sessionId']
        for domain in ('Runtime', 'Page', 'Network'):
            await self.call(f'{domain}.enable')
        await self.call('Network.setCacheDisabled', {'cacheDisabled': True})
        await self.call('Emulation.setFocusEmulationEnabled', {'enabled': True})
        await self.call('Page.addScriptToEvaluateOnNewDocument', {'source': CLOCK})

    async def second(self):
        """Another tab in the same browser: the same storage, and what goes wrong there is reported here."""
        other = Page(self.ws, self.report, self.folder, self.context)
        other.ids, other.pending, other.front = self.ids, self.pending, self.front
        await other.attach()
        self.front[0] = other
        await other.call('Emulation.setDeviceMetricsOverride', {'width': 1400, 'height': 900, 'deviceScaleFactor': 1, 'mobile': False})
        await other.call('Page.navigate', {'url': URL})
        await other.need('the page in the second tab', self.READY)
        return other

    # ── The browser ──────────────────────────────────────────────────────

    async def call(self, method, params=None):
        if method.startswith('Input.') and self.front[0] is not self:
            # A tab behind another takes about a second for each key.
            self.front[0] = self
            await self.call('Page.bringToFront')
        i = next(self.ids)
        msg = {'id': i, 'method': method, 'params': params or {}}
        if self.sid and not method.startswith(('Target.', 'Browser.')):
            msg['sessionId'] = self.sid
        future = asyncio.get_event_loop().create_future()
        self.pending[i] = future
        await self.ws.send(json.dumps(msg))
        reply = await asyncio.wait_for(future, ANSWER)
        if 'error' in reply:
            raise RuntimeError(f"{method}: {reply['error'].get('message')}")
        return reply['result']

    async def pump(self):
        async for raw in self.ws:
            r = json.loads(raw)
            kind = r.get('method')
            if kind == 'Runtime.exceptionThrown':
                d = r['params']['exceptionDetails']
                self.errors.append(str(d.get('exception', {}).get('description') or d.get('text', ''))[:400])
            elif kind == 'Runtime.consoleAPICalled' and r['params']['type'] == 'error':
                self.console.append(' '.join(str(a.get('value', a.get('description', ''))) for a in r['params']['args'])[:400])
            elif kind == 'Network.requestWillBeSent':
                self.requests.append(r['params']['request']['url'])
            elif kind == 'Page.fileChooserOpened':
                self.choosers.append(r['params']['mode'])
            elif kind == 'Page.javascriptDialogOpening':
                self.dialogs.append(r['params']['type'])
                asyncio.create_task(self.call('Page.handleJavaScriptDialog', {'accept': True}))
            if 'id' in r and r['id'] in self.pending and not self.pending[r['id']].done():
                self.pending[r['id']].set_result(r)

    async def ev(self, expr):
        r = await self.call('Runtime.evaluate', {'expression': expr, 'returnByValue': True, 'awaitPromise': True})
        if 'exceptionDetails' in r:
            return 'EXCEPTION: ' + str(r['exceptionDetails'].get('exception', {}).get('description', ''))[:300]
        return r.get('result', {}).get('value')

    async def until(self, expr, want=True, seconds=None):
        """Ask until the answer is the wanted one, and give back the last answer. On a machine at work one answer can take
        longer than all of the patience, so it is always asked a few times. A page on its way to another gives none."""
        end = time.monotonic() + (seconds or PATIENCE)
        for tries in itertools.count(1):
            try:
                got = await self.ev(expr)
            except RuntimeError as e:
                if not any(s in str(e) for s in LEAVING):
                    raise
                got = None
            if got == want or (tries > 5 and time.monotonic() > end):
                return got
            await asyncio.sleep(0.03)

    async def need(self, what, expr, want=True, seconds=None):
        """As until, where nothing after it means anything without it."""
        got = await self.until(expr, want, seconds)
        if got != want:
            self.report.check(f'needed: {what}', got, want)
            raise Stop(what)
        return got

    # ── Hands ────────────────────────────────────────────────────────────

    async def key(self, k, shift=False):
        if k in KEYS:
            code, vk, text = KEYS[k]
        else:
            code, vk, text = '', ord(k.upper()), k
        down = {'type': 'keyDown', 'key': k, 'code': code, 'windowsVirtualKeyCode': vk, 'modifiers': 8 if shift else 0}
        if text:
            down['text'] = text
        await self.call('Input.dispatchKeyEvent', down)
        await self.call('Input.dispatchKeyEvent', {'type': 'keyUp', 'key': k, 'code': code, 'windowsVirtualKeyCode': vk})

    async def type(self, text):
        """Key after key, in order, without waiting for the answer to each."""
        await asyncio.gather(*(self.call('Input.dispatchKeyEvent', {'type': kind, 'key': c, **({'text': c} if kind == 'keyDown' else {})})
                               for c in text for kind in ('keyDown', 'keyUp')))

    async def place(self, selector):
        """The middle of a thing, once it stands still and is what a press there would reach."""
        expr = f"""(() => {{
          const e = document.querySelector({json.dumps(selector)});
          if (!e) return 'not there';
          if (!e.checkVisibility({{ visibilityProperty: true }})) return 'not shown';
          const middle = () => {{ const r = e.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; }};
          const reaches = ([x, y]) => {{ const at = document.elementFromPoint(x, y); return at && (e.contains(at) || at.contains(e)) ? null : at || document.documentElement; }};
          if (reaches(middle())) e.scrollIntoView({{ block: 'center' }});
          const m = middle(), other = reaches(m);
          return other ? 'covered by ' + other.tagName + '.' + other.className : m.map(v => Math.round(v * 10) / 10);
        }})()"""
        end = time.monotonic() + PATIENCE
        before = None
        for tries in itertools.count(1):
            got = await self.ev(expr)
            if isinstance(got, list) and got == before:
                return got
            before = got if isinstance(got, list) else None
            if tries > 5 and time.monotonic() > end:
                self.report.check(f'needed: a place to press {selector}', got, 'somewhere')
                raise Stop(selector)
            await asyncio.sleep(0.03)

    async def press(self, selector):
        """The mouse's left button, pressed for real."""
        x, y = await self.place(selector)
        for kind in ('mousePressed', 'mouseReleased'):
            await self.call('Input.dispatchMouseEvent', {'type': kind, 'x': x, 'y': y, 'button': 'left', 'clickCount': 1})

    async def tap(self, selector):
        """A finger."""
        x, y = await self.place(selector)
        await self.call('Input.dispatchTouchEvent', {'type': 'touchStart', 'touchPoints': [{'x': x, 'y': y}]})
        await self.call('Input.dispatchTouchEvent', {'type': 'touchEnd', 'touchPoints': []})

    async def write(self, selector, text, leave=True):
        """Go into a field with the mouse, put text in place of what is there, and leave it by Tab."""
        await self.press(selector)
        await self.need(f'the keyboard in {selector}', f'document.activeElement === document.querySelector({json.dumps(selector)})')
        await self.ev('document.activeElement.select()')
        if text:
            await self.type(text)
        else:
            await self.key('Backspace')
        if leave:
            await self.key('Tab')

    async def choose(self, selector, value):
        """Choose in a list. The list itself is the browser's own and cannot be pressed from here."""
        await self.ev(f"""(e => {{ e.focus(); e.value = {json.dumps(value)}; e.dispatchEvent(new Event('input', {{ bubbles: true }}));
          e.dispatchEvent(new Event('change', {{ bubbles: true }})); }})(document.querySelector({json.dumps(selector)}))""")

    # ── Files ────────────────────────────────────────────────────────────

    def file(self, name, content):
        path = os.path.join(self.folder, name)
        with open(path, 'wb') as f:
            f.write(content if isinstance(content, bytes) else content.encode('utf-8'))
        return path

    async def open(self, *paths):
        """Files through the page's own file field."""
        doc = await self.call('DOM.getDocument')
        node = await self.call('DOM.querySelector', {'nodeId': doc['root']['nodeId'], 'selector': '#sru-fil'})
        await self.call('DOM.setFileInputFiles', {'files': list(paths), 'nodeId': node['nodeId']})

    async def chooser(self):
        """What the browser's own box for files was asked for, when it has been told to keep it shut."""
        end = time.monotonic() + PATIENCE
        while not self.choosers and time.monotonic() < end:
            await asyncio.sleep(0.03)
        return self.choosers.pop(0) if self.choosers else None

    async def drop(self, *paths, end='drop'):
        """Files dragged over the page and let go, or with end='dragCancel' taken away again. over says whether the page showed that they could be let go there."""
        await self.ev("""window.__over = false; new MutationObserver(() => { window.__over ||= getComputedStyle(document.documentElement, '::after').content.includes('Släpp'); })
          .observe(document.documentElement, { attributes: true })""")
        for kind in ('dragEnter', 'dragOver', end):
            await self.call('Input.dispatchDragEvent', {'type': kind, 'x': 300, 'y': 300, 'data': {'items': [], 'files': list(paths), 'dragOperationsMask': 1}})
        self.over = await self.ev('window.__over')

    async def downloads(self, want):
        """What the browser has saved, when there are as many as wanted: name to bytes."""
        folder = os.path.join(self.folder, 'saved')
        end = time.monotonic() + PATIENCE
        while True:
            there = [n for n in os.listdir(folder) if not n.startswith('.')] if os.path.isdir(folder) else []
            names = [n for n in there if not n.endswith('.crdownload')]
            # A name can be there, and empty, before the file is.
            whole = len(names) == len(there) and all(os.path.getsize(os.path.join(folder, n)) for n in names)
            if (len(names) >= want and whole) or time.monotonic() > end:
                out = {}
                for n in sorted(names):
                    with open(os.path.join(folder, n), 'rb') as f:
                        out[n] = f.read()
                    os.remove(os.path.join(folder, n))
                return out
            await asyncio.sleep(0.03)

    # ── The page ─────────────────────────────────────────────────────────

    READY = "document.readyState === 'complete' && typeof KVOT_SRU_UI === 'object' && !!KVOT_SRU_UI.arbete"

    async def load(self, width=1400, height=900, theme='light', touch=False, before=None):
        """A fresh page with an empty storage. before is a script run ahead of the page's own."""
        await self.call('Emulation.setDeviceMetricsOverride', {'width': width, 'height': height, 'deviceScaleFactor': 1, 'mobile': touch})
        await self.call('Emulation.setTouchEmulationEnabled', {'enabled': touch, 'maxTouchPoints': 5 if touch else 1})
        await self.call('Page.navigate', {'url': f'{ORIGIN}/robots.txt'})
        await self.until("location.pathname === '/robots.txt' && document.readyState", 'complete')
        await self.ev(f"localStorage.clear(); sessionStorage.clear(); localStorage.setItem('kvot-theme', {json.dumps(theme)})")
        if self.before:
            await self.call('Page.removeScriptToEvaluateOnNewDocument', {'identifier': self.before})
        self.before = (await self.call('Page.addScriptToEvaluateOnNewDocument', {'source': before}))['identifier'] if before else None
        await self.call('Page.navigate', {'url': URL})
        await self.need('the page', self.READY)

    async def reload(self):
        await self.ev('window.__before = 1')
        await self.call('Page.reload', {'ignoreCache': True})
        await self.need('the page again', f'!window.__before && {self.READY}')

    async def example(self, declaration='INK2', period=None):
        await self.choose('#sru-deklaration', declaration)
        if period:
            await self.choose('#sru-period', period)
        await self.press('#sru-exempel')
        await self.need('the example read', '!!KVOT_SRU_UI.arbete.bok')

    async def answer(self, value):
        """Press one of the answers in the page's question box; '' is Avbryt."""
        await self.need('a question', "document.getElementById('sru-fraga').open")
        await self.press(f'#sru-fraga [data-svar="{value}"]')
        await self.need('the question answered', "document.getElementById('sru-fraga').open", False)

    async def banner(self):
        """What the page says went wrong, taken away once it is read."""
        text = "(document.querySelector('#failureBanner.show .failure-banner-text') || {}).textContent || ''"
        await self.until(f'({text}) !== ""')
        got = await self.ev(text)
        await self.ev('typeof hideFailureBanner === "function" && hideFailureBanner()')
        return got

    async def saved(self):
        """Until the page has put the work in the browser's storage."""
        await self.need('the work kept', "JSON.stringify(KVOT_SRU_UTKAST.sparade().find(p => p.id === KVOT_SRU_UI.arbete.id) || {}, (k, v) => (k === 'sparat' ? undefined : v))"
                        " === JSON.stringify(KVOT_SRU_UTKAST.packa(KVOT_SRU_UI.arbete, false), (k, v) => (k === 'sparat' ? undefined : v))")

    async def tab_named(self, name):
        """Go to a form by its tab."""
        await self.press(f'#{await self.tab_id(name)}')
        await self.need(f'{name} shown', "document.querySelector('.sru-flik[aria-selected=true] b').textContent", name)

    async def tab_id(self, name):
        return await self.ev(f"([...document.querySelectorAll('.sru-flik')].find(e => e.querySelector('b').textContent === {json.dumps(name)}) || {{}}).id")

    async def field(self, code):
        return await self.ev(f"(e => e && (e.type === 'checkbox' ? e.checked : e.value))(document.querySelector('#sru-blad [data-kod=\"{code}\"]:is(input, textarea, select)'))")

    async def row(self, code, part):
        """A part of a row's text: s where it comes from, t the text, f last year."""
        return await self.ev(f"(e => e && e.closest('tr').querySelector('.{part}').textContent.trim())(document.querySelector('#sru-blad [data-kod=\"{code}\"]:is(input, select)'))")

    async def text(self, selector):
        """The text of a thing, its lines as one. The hard spaces of an amount are left as they are."""
        return await self.ev(f"(e => e && e.innerText.replace(/[ \\t\\r\\n]+/g, ' ').trim())(document.querySelector({json.dumps(selector)}))")

    async def shown(self, selector):
        return await self.ev(f"(e => !!e && e.checkVisibility({{ visibilityProperty: true }}))(document.querySelector({json.dumps(selector)}))")

    async def nameless(self):
        """What a screen reader finds to use and has no name for."""
        used = {'button', 'textbox', 'searchbox', 'combobox', 'checkbox', 'radio', 'tab', 'tabpanel', 'tablist', 'link', 'dialog', 'DisclosureTriangle'}
        out = []
        for n in (await self.call('Accessibility.getFullAXTree'))['nodes']:
            role, name = (str(n.get(k, {}).get('value', '')) for k in ('role', 'name'))
            if not n.get('ignored') and role in used and not name.strip():
                node = (await self.call('DOM.describeNode', {'backendNodeId': n['backendDOMNodeId']}))['node']
                out.append(f"{role} {node['nodeName']} {' '.join(node.get('attributes', []))}"[:120])
        return out

    async def work(self, expr):
        """Something of the work the page has open."""
        return await self.ev(f'(d => {expr})(KVOT_SRU_UI.arbete)')

    def keep(self, name, content):
        """Something the test made, for a person to look at."""
        if SHOTS:
            os.makedirs(SHOTS, exist_ok=True)
            with open(os.path.join(SHOTS, name), 'wb') as f:
                f.write(content)

    async def shot(self, name):
        if SHOTS:
            await self.ev('new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)))')
            self.keep(name, base64.b64decode((await self.call('Page.captureScreenshot', {'format': 'png'}))['data']))


def made(expr):
    """Text made by the page's own scripts in Node: S, SIE, A, R, X stand for sru, sru-sie, sru-arbete, sru-rakna and sru-exempel."""
    names = {'S': 'sru', 'SIE': 'sru-sie', 'A': 'sru-arbete', 'R': 'sru-rakna', 'X': 'sru-exempel'}
    head = ''.join(f'const {k} = require({json.dumps(os.path.join(JS, v + ".js"))});' for k, v in names.items())
    return subprocess.run(['node', '-e', f'{head} process.stdout.write({expr})'], check=True, capture_output=True, text=True).stdout


@contextlib.asynccontextmanager
async def tab(report):
    """A tab in a browser context of its own, closed with it afterwards."""
    ver = json.load(urllib.request.urlopen(f'http://127.0.0.1:{CDP}/json/version', timeout=20))
    folder = tempfile.mkdtemp(prefix='srutest-')
    async with websockets.connect(ver['webSocketDebuggerUrl'], max_size=200 * 1024 * 1024, ping_interval=None) as ws:
        page = Page(ws, report, folder, None)
        pump = asyncio.create_task(page.pump())
        page.context = (await page.call('Target.createBrowserContext'))['browserContextId']
        try:
            await page.attach()
            await page.call('Browser.setDownloadBehavior', {'behavior': 'allow', 'browserContextId': page.context,
                                                            'downloadPath': os.path.join(folder, 'saved')})
            yield page
        finally:
            page.sid = None
            await page.call('Target.disposeBrowserContext', {'browserContextId': page.context})
            pump.cancel()
            shutil.rmtree(folder, ignore_errors=True)


async def run_part(name, part, gate):
    report = Report(name)
    async with gate:
        started = time.monotonic()
        try:
            async with tab(report) as page:
                try:
                    await part(page, report.check)
                except Stop:
                    pass
                report.check('no script errors', page.errors, [])
                report.check('nothing reported on the console', page.console, [])
                report.check("no box of the browser's own", page.dialogs, [])
        except Exception as e:  # noqa: BLE001 - a part that breaks is a part that fails
            report.check('the part ran to its end', repr(e)[:300], '')
    print(f'── {name} ({time.monotonic() - started:.0f} s)', *report.lines, sep='\n', flush=True)
    return report


def run(parts, at_once=6):
    """Run the parts named on the command line, or all of them, some at a time."""
    names = [a for a in sys.argv[1:] if not a.startswith('-')]
    unknown = [n for n in names if n not in parts]
    if unknown:
        sys.exit(f'No part {", ".join(unknown)}. There are: {", ".join(parts)}')

    async def everything():
        gate = asyncio.Semaphore(int(os.environ.get('SRU_AT_ONCE', at_once)))
        return await asyncio.gather(*(run_part(n, parts[n], gate) for n in (names or parts)))

    reports = asyncio.run(everything())
    failures = [f for r in reports for f in r.failures]
    total = sum(r.n for r in reports)
    print(f'\n{total - len(failures)} of {total} checks passed.')
    for f in failures:
        print(f'  FAIL  {f}')
    sys.exit(1 if failures else 0)
