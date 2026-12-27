"""A family of devices in a headless browser, for the tests of the family link
and for those of the games that take part in it.

    async with House() as house:
        a = await house.device('winnetkakort.html')
        b = await house.device('winnetkakort.html', w=390, h=844)

House starts what is needed on free ports and stops it again: the repository's
own test server, the family link's server for tests (server-local.mjs) and a
Chrome without sound. Each device is a browser context with storage of its own;
beside() gives another tab of the same one. All pages are told of the server by
window.__kvotFamily; device(server=None) gives one that is not. When a part
(Checks.parts) is over its devices are closed, and when the house is left, or
the run is told to stop, whatever is still open: in a browser that was running
already the pages would otherwise go on working.

Nothing is given a length of time to happen in: when() asks until it is so, and
a press waits for what is to be pressed to be there, to stand still with its
fonts in place and to be what the point reaches. What is still not so after WAIT
seconds, and LOOKS looks, is an error. A browser on a machine at work can leave
a question unanswered for a minute, and then answers it: PATIENCE is for that.

    FAM_CDP_PORT=9311  a browser that is running already, such as Safari's
                       engine (pylab/tests/webkit.py) or Firefox
                       (pylab/tests/firefox.py), in Chrome's place
    FAM_SERVER=http://127.0.0.1:8788
                       a server that is running already, such as the Worker
                       itself in Cloudflare's runtime, in the place of the
                       tests' own; for suites that make no trouble at it
    FAM_WAIT=60        waits longer; FAM_SLOW=6 makes the pages slower
    FAM_SHOTS=folder   saves pictures
"""
import asyncio
import base64
import contextlib
import contextvars
import functools
import importlib.util
import json
import os
import shutil
import signal
import socket
import subprocess
import sys
import tempfile
import threading
import traceback
import urllib.request

import websockets

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
CHROME = os.environ.get('CHROME', '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome')
WAIT = float(os.environ.get('FAM_WAIT', '20'))
LOOKS = 40
PATIENCE = 240
SLOW = float(os.environ.get('FAM_SLOW', '1'))
SHOTS = os.environ.get('FAM_SHOTS')
RUNNING = os.environ.get('FAM_CDP_PORT')
SERVER = os.environ.get('FAM_SERVER')
OPENED = contextvars.ContextVar('opened')   # what the running part has opened: each part is a task of its own, and sees only its own list

KEYS = {'Enter': ('Enter', 13, '\r'), 'Escape': ('Escape', 27, None), 'Tab': ('Tab', 9, None), ' ': ('Space', 32, ' '), 'Backspace': ('Backspace', 8, None)}


def free_port():
    with socket.socket() as s:
        s.bind(('127.0.0.1', 0))
        return s.getsockname()[1]


def page_server():
    """The test server of the repository (resources/tests/serve.py), in this process and without its log."""
    spec = importlib.util.spec_from_file_location('serve', os.path.join(ROOT, 'resources', 'tests', 'serve.py'))
    serve = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(serve)

    class Quiet(serve.Handler):
        def log_message(self, *a):
            pass
    server = serve.Server(('127.0.0.1', 0), functools.partial(Quiet, directory=ROOT))
    threading.Thread(target=server.serve_forever, daemon=True).start()
    return server


class House:
    """What the devices need, and the way to them."""

    async def __aenter__(self):
        self.n, self.pending, self.tabs, self.devices, self.procs, self.folder = 0, {}, {}, set(), [], tempfile.mkdtemp(prefix='kvot-family-')
        self.pages, self.ws, self.pump_task = page_server(), None, None
        for sign in (signal.SIGTERM, signal.SIGHUP):   # (either would otherwise end the run at once, and leave its pages open)
            if signal.getsignal(sign) == signal.SIG_DFL:
                asyncio.get_running_loop().add_signal_handler(sign, asyncio.current_task().cancel)
        try:
            await self.begin()
        except BaseException:
            await self.__aexit__()  # nobody else does, and what has been started would stay
            raise
        return self

    async def begin(self):
        self.origin = f'http://127.0.0.1:{self.pages.server_address[1]}'
        self.port = free_port()
        self.family = SERVER or f'http://127.0.0.1:{self.port}'
        if not SERVER:
            self.start_family()
        cdp = RUNNING or free_port()
        if not RUNNING:
            self.procs.append(subprocess.Popen([CHROME, '--headless=new', f'--remote-debugging-port={cdp}', '--no-first-run', f'--user-data-dir={self.folder}/chrome', '--disable-gpu', '--mute-audio',
                                                '--disable-background-timer-throttling', '--disable-backgrounding-occluded-windows', '--disable-renderer-backgrounding', 'about:blank'],
                                               stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL))
        version = json.loads(await self.until(lambda: urllib.request.urlopen(f'http://127.0.0.1:{cdp}/json/version', timeout=5).read(), 'a browser'))
        self.chrome, self.firefox = ('Chrome' in version['Browser']), ('Firefox' in version['Browser'])
        self.ws = await websockets.connect(version['webSocketDebuggerUrl'], max_size=2 ** 27, ping_interval=None)
        self.pump_task = asyncio.create_task(self.pump())
        await self.until(lambda: urllib.request.urlopen(SERVER, timeout=10).read() if SERVER else self.test(), 'the family server')

    async def __aexit__(self, *_):
        try:
            if RUNNING:   # (a Chrome that was started here is ended below, with all its pages)
                await self.away(self.devices)
            if self.pump_task:
                self.pump_task.cancel()
            if self.ws:
                await self.ws.close()
        finally:   # (also when the run is told to stop once more meanwhile: nobody else ends these)
            for p in self.procs:
                p.terminate()
            for p in self.procs:
                try:
                    p.wait(10)
                except subprocess.TimeoutExpired:
                    p.kill()
            self.pages.shutdown()
            shutil.rmtree(self.folder, ignore_errors=True)

    def start_family(self):
        self.server = subprocess.Popen(['node', '--no-warnings', os.path.join(ROOT, 'family', 'tests', 'server-local.mjs'), str(self.port)], stdout=subprocess.DEVNULL)
        self.procs.append(self.server)

    async def until(self, what, name):
        for _ in range(int(WAIT * 20)):
            try:
                return await asyncio.to_thread(what)
            except OSError:
                await asyncio.sleep(0.05)
        raise TimeoutError(f'{name} never answered')

    def test(self, **trouble):
        """Makes trouble at the family's server (server-local.mjs says which there are); what it has counted."""
        q = urllib.request.Request(f'{self.family}/test', data=json.dumps(trouble).encode(), method='POST')
        return json.loads(urllib.request.urlopen(q, timeout=10).read())

    async def puts(self, tab):
        """How many boxes this device's family has put."""
        family = await tab.ev('FAM_LOCK.open(FAM_LOCK.readSecret(KVOT_FAMILY.inspect().home.secret)).then(k => k.id)')
        return self.test()['by'].get(family, 0)

    # ── the browser ──────────────────────────────────────────────────────

    async def pump(self):
        try:
            async for raw in self.ws:
                r = json.loads(raw)
                if 'id' in r:
                    f = self.pending.pop(r['id'], None)
                    if f and not f.done():
                        f.set_result(r)
                elif r.get('sessionId') in self.tabs:
                    self.tabs[r['sessionId']].heard(r)
        finally:   # (nobody answers any more: whoever waits for an answer is told so at once)
            for f in self.pending.values():
                if not f.done():
                    f.set_exception(ConnectionError('the browser has gone'))
                    f.exception()   # (looked at: not every question is waited for)

    async def call(self, method, params=None, sid=None, timeout=PATIENCE):
        self.n += 1
        f = self.pending[self.n] = asyncio.get_running_loop().create_future()
        await self.ws.send(json.dumps({'id': self.n, 'method': method, 'params': params or {}, **({'sessionId': sid} if sid else {})}))
        if self.pump_task.done():   # (nobody hears the answers any more; what was asked is done all the same, as when a page is to be closed)
            raise ConnectionError('the browser has gone')
        try:
            r = await asyncio.wait_for(f, timeout)
        except asyncio.TimeoutError:
            raise TimeoutError(f'the browser never answered {method} {json.dumps(params or {})[:300]}') from None
        if 'error' in r:
            raise RuntimeError(f"{method}: {r['error'].get('message')}")
        return r.get('result', {})

    async def device(self, page, at='', w=900, h=760, touch=False, server=True, before='', ua=None, calm=0):
        """A device with this page open. `before` is run before the page's own scripts, each time it is loaded; `calm` is how
        many seconds must be between two presses, for a game that takes the second of two quick ones for a slip."""
        ctx = (await self.call('Target.createBrowserContext', {'disposeOnDetach': True}))['browserContextId']   # (so that Chrome closes it by itself when the run is killed)
        self.devices.add(ctx)
        OPENED.get([]).append((self, ctx))
        return await self.tab(ctx, page, at, dict(w=w, h=h, touch=touch, server=server, before=before, ua=ua, calm=calm))

    async def away(self, devices):
        """Closes these devices, with their tabs and all they have kept. One that the browser has not closed after WAIT seconds is tried again when the house is left."""
        async def one(ctx):
            await asyncio.gather(*(t.close() for t in list(self.tabs.values()) if t.ctx == ctx))   # (the stand-in for Safari's engine keeps them open otherwise)
            await self.call('Target.disposeBrowserContext', {'browserContextId': ctx})
            self.devices.discard(ctx)
        with contextlib.suppress(asyncio.TimeoutError):
            await asyncio.wait_for(asyncio.gather(*(one(ctx) for ctx in self.devices & set(devices)), return_exceptions=True), WAIT)

    async def tab(self, ctx, page, at, how):
        tid = (await self.call('Target.createTarget', {'url': 'about:blank', 'browserContextId': ctx}))['targetId']
        sid = (await self.call('Target.attachToTarget', {'targetId': tid, 'flatten': True}))['sessionId']
        t = self.tabs[sid] = Tab(self, ctx, tid, sid, page, how)
        for d in ('Page', 'Runtime', 'Log', 'Network'):
            await t.call(f'{d}.enable')
        await t.call('Network.setCacheDisabled', {'cacheDisabled': True})
        script = ''.join([f'window.__kvotFamily = {json.dumps(self.family)};' if how['server'] else '', how['before']])
        if script:
            await t.call('Page.addScriptToEvaluateOnNewDocument', {'source': script})
        if how['ua']:
            await t.call('Emulation.setUserAgentOverride', {'userAgent': how['ua']})
        await t.call('Emulation.setFocusEmulationEnabled', {'enabled': True})
        if SLOW > 1:
            await t.call('Emulation.setCPUThrottlingRate', {'rate': SLOW})
        await t.size(how['w'], how['h'], how['touch'])
        await t.go(at)
        return t


class Tab:
    def __init__(self, house, ctx, tid, sid, page, how):
        self.house, self.ctx, self.tid, self.sid, self.page, self.how = house, ctx, tid, sid, page, how
        self.errors, self.asked, self.boxes, self.query, self.pressed = [], [], 0, '', 0

    def heard(self, r):
        m, p = r['method'], r['params']
        if m == 'Runtime.exceptionThrown':
            d = p['exceptionDetails']
            said = str(d.get('exception', {}).get('description') or d.get('text', ''))[:600]
            if self.house.firefox:
                if said.startswith('SecurityError: The operation is insecure'):
                    return   # it runs what comes before a page in the empty one it begins with too, which has no storage
                nobody = said.startswith('Cross-Origin Request Blocked') and 'did not succeed' in said
                left = 'download failed' in said and 'status=2152398850' in said or 'A ServiceWorker intercepted the request and encountered' in said
                said = f'net::ERR {said}' if nobody or left else said   # nobody answered; the page was left before a font had come, or what its service worker was fetching
            self.errors.append(said)
        elif m == 'Runtime.consoleAPICalled' and p['type'] == 'error':
            self.errors.append(' '.join(str(a.get('value', a.get('description', ''))) for a in p['args'])[:600])
        elif m == 'Network.requestWillBeSent' and not p['request']['url'].startswith(('data:', 'blob:')):
            self.asked.append(p['request']['url'])
        elif m == 'Page.javascriptDialogOpening':
            self.boxes += 1
            asyncio.ensure_future(self.call('Page.handleJavaScriptDialog', {'accept': True}))

    def call(self, method, params=None):
        return self.house.call(method, params, self.sid)

    async def beside(self, at='', page=None):
        """Another tab of the same device, with the same page in it or another one."""
        return await self.house.tab(self.ctx, page or self.page, at, self.how)

    async def close(self):
        self.house.tabs.pop(self.sid, None)
        await self.house.call('Target.closeTarget', {'targetId': self.tid})

    async def size(self, w, h, touch=False):
        await self.call('Emulation.setDeviceMetricsOverride', {'width': w, 'height': h, 'deviceScaleFactor': 1, 'mobile': touch})
        await self.call('Emulation.setTouchEmulationEnabled', {'enabled': touch, 'maxTouchPoints': 5 if touch else 1})

    async def go(self, at='', page=None):
        """Opens the page; `at` is what comes after its name. A # alone is put after the address it has."""
        query, sharp, rest = at.partition('#')
        if query or not sharp:
            self.query = query
        if sharp and not query and not page and await self.ev('window.__here === true'):
            await self.ev(f'location.hash = {json.dumps(rest)}')    # a link opened in the page that is there already
            return
        await self.call('Page.navigate', {'url': f'{self.house.origin}/{page or self.page}{self.query}{sharp}{rest}'})
        await self.ready()

    async def reload(self):
        await self.ev('window.__here = "old"')
        await self.call('Page.reload')
        await self.when('window.__here !== "old"')
        await self.ready()

    async def ready(self):
        await self.when("document.readyState === 'complete' && typeof KVOT_FAMILY !== 'undefined'", 'the page')
        await self.ev('window.__here = true')

    async def hide(self, on=True):
        """The tab goes out of sight, or comes back."""
        await self.ev(f"Object.defineProperty(document, 'hidden', {{ value: {json.dumps(on)}, configurable: true }}); Object.defineProperty(document, 'visibilityState', {{ value: {json.dumps('hidden' if on else 'visible')}, configurable: true }}); document.dispatchEvent(new Event('visibilitychange')); 1")

    async def offline(self, on=True):
        """The device has no network, or has it again."""
        if self.house.chrome:
            await self.call('Network.emulateNetworkConditions', {'offline': on, 'latency': 0, 'downloadThroughput': -1, 'uploadThroughput': -1})
        else:   # nobody answers at port 1
            await self.ev(f"window.__kvotFamily = {json.dumps('http://127.0.0.1:1' if on else self.house.family)}; dispatchEvent(new Event({json.dumps('offline' if on else 'online')})); 1")

    # ── asking ───────────────────────────────────────────────────────────

    async def ev(self, expr):
        r = await self.call('Runtime.evaluate', {'expression': expr, 'returnByValue': True, 'awaitPromise': True, 'userGesture': True})
        if 'exceptionDetails' in r:
            raise RuntimeError('in the page: ' + str(r['exceptionDetails'].get('exception', {}).get('description', ''))[:500] + '\n  ' + expr[:300])
        return r.get('result', {}).get('value')

    async def js(self, expr):
        v = await self.ev(f'(async () => JSON.stringify(await ({expr})))()')
        return None if v is None else json.loads(v)

    async def when(self, expr, what=None, wait=WAIT):
        """Until an expression in the page is true; what it came to."""
        end, last, looks = asyncio.get_running_loop().time() + wait, None, 0
        while True:
            looks += 1
            try:
                last = await self.ev(expr)
                if last:
                    return last
            except RuntimeError as e:
                last = e
            if asyncio.get_running_loop().time() > end and looks > LOOKS:
                raise TimeoutError(f'never so: {what or expr}\n        last: {last!r}\n        the dialog: {await self.dialog()!r}')
            await asyncio.sleep(0.03)

    async def dialog(self):
        """All that the family's dialog says, or nothing when it is shut."""
        try:
            return await self.ev("(d => d ? d.innerText.replace(/\\s+/g, ' ').trim() : '')(document.querySelector('.kvf-dialog[open]'))")
        except RuntimeError as e:
            return str(e)

    async def section(self):
        return await self.ev("(e => e && e.getClientRects().length ? e.innerText.replace(/\\s+/g, ' ').trim() : '')(document.querySelector('[data-family]'))")

    async def view(self, name):
        """Until the dialog shows this view and nothing is under way in it."""
        await self.when(f"KVOT_FAMILY.inspect().view === {json.dumps(name)} && !!document.querySelector('.kvf-dialog[open]:not([aria-busy])')", f'the view {name}')

    async def now(self):
        """Brings the device in step at once."""
        return await self.js('KVOT_FAMILY.now()')

    async def later(self, seconds):
        """The device's clock is so much further on: what is done from here on is done later. Timers that run already do not notice."""
        await self.ev(f"(now => {{ Date.now = () => now() + {seconds * 1000}; }})(Date.now.bind(Date)); 1")

    async def shared(self, game):
        """Until all that has been done here has gone to the others, by itself: at once, or within half a minute when much is done."""
        it = f'KVOT_FAMILY.inspect().games[{json.dumps(game)}]'
        try:
            await self.when(f'(g => g.shares && !g.dirty && !g.running && !g.timer)({it})', 'all of it has been shared', WAIT + 30)
        except TimeoutError as e:
            raise TimeoutError(f'{e}\n        {game}: {await self.js(it)} {self.errors[-3:]}') from None

    # ── pressing ─────────────────────────────────────────────────────────

    async def spot(self, sel, text=None, index=0):
        return json.loads(await self.when(f"""(async () => {{
          const plain = s => s.replace(/\\s+/g, ' ').trim();
          const e = [...document.querySelectorAll({json.dumps(sel)})].filter(e => e.getClientRects().length && ({json.dumps(text)} === null || plain(e.textContent) === {json.dumps(text)}))[{index}];
          if (!e || e.disabled) return null;
          const box = () => {{ const r = e.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; }};
          const reached = at => {{ const on = document.elementFromPoint(at[0], at[1]); return !!on && (on === e || e.contains(on)); }};
          if (!reached(box())) e.scrollIntoView({{ block: 'center', inline: 'center' }});
          // The text is set anew when its fonts have come, and what is under it moves: a frame or two after they are said to be there.
          const waits = document.fonts.status === 'loading', a = box();
          for (let n = 0; n < 3; n++) await new Promise(r => requestAnimationFrame(r));
          const b = box();
          if (waits || document.fonts.status === 'loading') return null;
          return Math.abs(a[0] - b[0]) <= .5 && Math.abs(a[1] - b[1]) <= .5 && reached(b) ? JSON.stringify(b) : null;
        }})()""", f'something to press at {sel} [{index}] {text or ""}'))

    async def click(self, sel, text=None, index=0):
        clock = asyncio.get_running_loop().time
        await asyncio.sleep(max(0, self.pressed + self.how['calm'] - clock()))
        x, y = await self.spot(sel, text, index)   # after the wait: it may move meanwhile
        for kind in ('mousePressed', 'mouseReleased'):
            await self.call('Input.dispatchMouseEvent', {'type': kind, 'x': x, 'y': y, 'button': 'left', 'clickCount': 1})
        self.pressed = clock()   # when the page has had it: it may have been busy

    async def press(self, text, index=0):
        """The button of the family's dialog that says this."""
        await self.click('.kvf-dialog[open] button, .kvf-dialog[open] summary', text, index)

    async def key(self, name, times=1, **more):
        code, vk, text = KEYS[name]
        for _ in range(times):
            await self.call('Input.dispatchKeyEvent', {'type': 'keyDown', 'key': name, 'code': code, 'windowsVirtualKeyCode': vk, **({'text': text} if text else {}), **more})
            await self.call('Input.dispatchKeyEvent', {'type': 'keyUp', 'key': name, 'code': code, 'windowsVirtualKeyCode': vk, **more})

    async def type(self, text, sel='.kvf-dialog[open] input.kvf-field:not([readonly])'):
        await self.click(sel)
        await self.when(f'document.activeElement === document.querySelector({json.dumps(sel)})')
        await self.ev(f'document.querySelector({json.dumps(sel)}).select()')
        await self.key('Backspace')
        if self.house.firefox:   # its stand-in types into the tab that was opened last, whichever is asked: so the page does it
            await self.ev(f'document.execCommand("insertText", false, {json.dumps(text)})')
        else:
            await self.call('Input.insertText', {'text': text})

    # ── a family, the short way ──────────────────────────────────────────

    async def make(self, who, then=None):
        """Makes a family from the game's settings, wherever they are: they are open. Gives the link."""
        await self.click('[data-family] button')
        await self.press('Skapa en familj')
        await self.type(who)
        await self.press('Skapa')
        if then:
            await then()
        await self.view('invite')
        return await self.ev("document.querySelector('.kvf-link').value")

    async def join(self, link, who=None, new=None):
        """Opens a family's link in this page, and says who uses the device: somebody there, or a new one."""
        await self.go('#' + link.split('#')[1])
        await self.view('invited')
        await self.press('Gå med')
        await self.view('who')
        if who:
            await self.press(who)
        else:
            await self.type(new)
            await self.press('Klar')
        await self.when("KVOT_FAMILY.inspect().view !== 'who'")

    async def shut(self):
        await self.click('.kvf-dialog[open] .kvf-shut')
        await self.when("!document.querySelector('.kvf-dialog[open]')")

    async def shot(self, name):
        if not SHOTS:
            return
        os.makedirs(SHOTS, exist_ok=True)
        r = await self.call('Page.captureScreenshot', {'format': 'png'})
        with open(os.path.join(SHOTS, name), 'wb') as f:
            f.write(base64.b64decode(r['data']))


class Checks:
    """What was held to be so, and how it went."""

    def __init__(self):
        self.good, self.bad = 0, []

    def ok(self, what, so, more=''):
        if so:
            self.good += 1
        else:
            self.bad.append(what)
            print(f'FAILED  {what}{f": {more}" if more != "" else ""}', flush=True)

    def same(self, what, got, want):
        self.ok(what, got == want, f'\n        got  {got!r}\n        want {want!r}')

    async def parts(self, parts, wanted, at_once=4):
        """Runs the parts, some at a time; one that breaks off is a failure of its own."""
        turn = asyncio.Semaphore(at_once)
        names = [n for n in parts if not wanted or n in wanted]
        unknown = [n for n in wanted if n not in parts]
        if unknown:
            raise SystemExit(f'no such part: {", ".join(unknown)} (there are {", ".join(parts)})')

        async def run(name):
            async with turn:
                OPENED.set(opened := [])
                try:
                    await parts[name]()
                except (Exception, asyncio.CancelledError) as e:
                    if isinstance(e, asyncio.CancelledError) and asyncio.current_task().cancelling():   # (the run is told to stop)
                        raise
                    at = [str(f.lineno) for f in traceback.extract_tb(e.__traceback__) if os.path.basename(f.filename) == os.path.basename(sys.argv[0])]
                    self.ok(f'{name} was broken off', False, f'{type(e).__name__}: {e} [line {", ".join(at)}]')
                finally:
                    for house in {h for h, _ in opened}:
                        await house.away({ctx for h, ctx in opened if h is house})
        async with asyncio.TaskGroup() as group:   # (when the run is told to stop this waits until each of them has closed what it opened)
            for name in names:
                group.create_task(run(name))

    def end(self):
        print(f'{self.good} of {self.good + len(self.bad)} checks passed')
        sys.exit(1 if self.bad else 0)
