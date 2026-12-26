"""What the browser tests of sudoku.html share: a tab driven over the
browser's own debugging protocol, the page asked until a thing is so, real
keys, a real mouse and a real finger, and the running of a test's parts.

Used by test-ui-more.py and test-ui-play.py, which say how the server and
the browser are started. Nothing reaches the real clipboard, the device's
sharing or a real file: the page is given stand-ins that keep what they
are handed. What the server answers can be made to fail, too (faults).

Nothing is given a length of time to happen in: the page is asked until
the thing is so, for SU_WAIT seconds at the most (60). Only the hand has a
pace: two things in one place are not pressed within half a second, which
the page takes for a double tap. A question the
browser leaves unanswered for twice that (two minutes at least) ends the
part, naming the question. SU_SLOW slows the page's thread so many times,
SU_LAG adds so many milliseconds to every request, to try the waits.
"""
import asyncio
import base64
import json
import math
import os
import sys
import time
import urllib.request
from pathlib import Path

import websockets

HTTP = int(os.environ.get('SU_HTTP_PORT', '8867'))
CDP = int(os.environ.get('SU_CDP_PORT', '9367'))
ORIGIN = f'http://127.0.0.1:{HTTP}'
URL = f'{ORIGIN}/sudoku.html'
LIMIT = float(os.environ.get('SU_WAIT', '60'))
ASK = 0.05
SLOW = float(os.environ.get('SU_SLOW', '0'))
LAG = float(os.environ.get('SU_LAG', '0'))
ROOT = Path(__file__).resolve().parents[2]

P1 = '530070000600195000098000060800060003400803001700020006060000280000419005000080079'
S1 = '534678912672195348198342567859761423426853791713924856961537284287419635345286179'

checks = 0
failures = []


def check(label, got, want=True):
    global checks
    checks += 1
    ok = got == want
    print(f'{"ok  " if ok else "FAIL"}  {label}' + ('' if ok else f': {got!r} (expected {want!r})'), flush=True)
    if not ok:
        failures.append(label)


def library(level, count, skip=0):
    """Puzzles of the library's own files, as the page's chunk holds them."""
    lines = (ROOT / 'sudoku' / 'data' / f'l{level}-00.txt').read_text().split('\n')
    return [ln[:81] for ln in lines if ln][skip:skip + count]


def blank_store(**parts):
    s = {'settings': {}, 'current': None, 'games': {}, 'solved': {}, 'times': {}, 'stats': {}, 'daily': {}, 'dailyLate': {},
         'training': {}, 'history': [], 'savedAt': 0}
    s.update(parts)
    return s


# What every document of the test starts with: the clipboard, the device's
# sharing and a file saved are stand-ins that keep what they are handed
# (window.__clip, window.__shared, window.__saved); window.__shareOn says
# whether the page finds the device's sharing at all. The browser's own
# question about the page as an app, which comes when it will, never reaches
# the page: a test hands it one of its own (askToInstall).
STANDINS = r"""
(() => {
  window.__clip = { text: null, calls: 0 };
  window.__shared = [];
  window.__shareOn = true;
  window.__saved = [];
  const C = navigator.clipboard && Object.getPrototypeOf(navigator.clipboard);
  if (C) {
    C.writeText = async function (t) { window.__clip.calls += 1; window.__clip.text = String(t); };
    C.write = async function () { window.__clip.calls += 1; };
  }
  const share = async (o) => { window.__shared.push({ title: o.title, text: o.text, url: o.url }); };
  Object.defineProperty(Navigator.prototype, 'share', { configurable: true, get() { return window.__shareOn ? share : undefined; } });
  const click = HTMLAnchorElement.prototype.click;
  HTMLAnchorElement.prototype.click = function () {
    if (this.download) {
      const entry = { name: this.download, text: null };
      window.__saved.push(entry);
      fetch(this.href).then((r) => r.text()).then((t) => { entry.text = t; });
      return;
    }
    return click.call(this);
  };
  window.addEventListener('beforeinstallprompt', (e) => { if (e.isTrusted) { e.preventDefault(); e.stopImmediatePropagation(); } }, true);
  // `answers`: what each press gives, 'accepted', 'dismissed' or 'no' (it will not ask just then)
  window.askToInstall = (answers) => {
    const e = new Event('beforeinstallprompt', { cancelable: true });
    window.__prompts = 0;
    e.prompt = () => {
      const a = answers[window.__prompts++ % answers.length];
      e.userChoice = Promise.resolve({ outcome: a });
      return a === 'no' ? Promise.reject(new DOMException('not now', 'NotAllowedError')) : Promise.resolve();
    };
    dispatchEvent(e);
    return true;
  };
  // the toasts the page shows, in order, the one it starts with too
  window.__toasts = [];
  document.addEventListener('DOMContentLoaded', () => {
    const el = document.getElementById('su-toast');
    if (!el) return;
    const see = () => { if (!el.hidden && el.textContent) window.__toasts.push(el.textContent); };
    see();
    new MutationObserver(see).observe(el, { childList: true, characterData: true, subtree: true, attributes: true, attributeFilter: ['hidden'] });
  });
})();
"""

KEYS = {
    'Enter': (13, 'Enter', '\r'), 'Escape': (27, 'Escape', None), 'Tab': (9, 'Tab', None), 'Backspace': (8, 'Backspace', None),
    'ArrowLeft': (37, 'ArrowLeft', None), 'ArrowRight': (39, 'ArrowRight', None), 'ArrowUp': (38, 'ArrowUp', None),
    'ArrowDown': (40, 'ArrowDown', None), 'Home': (36, 'Home', None), 'End': (35, 'End', None), 'c': (67, 'KeyC', 'c'),
    'n': (78, 'KeyN', 'n'), 'p': (80, 'KeyP', 'p'), 'y': (89, 'KeyY', 'y'), 'z': (90, 'KeyZ', 'z'), ' ': (32, 'Space', ' '),
}
for _d in '123456789':
    KEYS[_d] = (48 + int(_d), 'Digit' + _d, _d)
ALT, CTRL, META, SHIFT = 1, 2, 4, 8


class Page:
    def __init__(self, bws):
        self.bws, self.n, self.pending, self.sid, self.tid = bws, 0, {}, None, None
        self.errors, self.console, self.dialogs = [], [], 0
        self.chooser = None  # the file input a chooser the page opened is for (backendNodeId)
        self.quiet = False   # while the offline part has the network away, errors are kept apart (muted), not dropped
        self.muted = []
        self.pressed = None  # what was pressed last, where and when
        self.said = []       # what the test's own script in the page has told as it went (window.__say, see listen)
        self.faults = {}     # what becomes of the requests (see faults)

    async def call(self, method, params=None, session=None):
        self.n += 1
        i = self.n
        msg = {'id': i, 'method': method, 'params': params or {}}
        if session:
            msg['sessionId'] = session
        fut = asyncio.get_event_loop().create_future()
        self.pending[i] = fut
        await self.bws.send(json.dumps(msg))
        # a call the browser leaves unanswered this long is a page stuck: said so, with the call
        wait = max(LIMIT * 2, 120)
        try:
            return await asyncio.wait_for(fut, wait)
        except asyncio.TimeoutError:
            raise RuntimeError(f'the browser gave no answer to {method} in {wait:.0f} s') from None

    async def short(self, *events):
        """Events that follow each other at once: a finger or a button that is down for half a second, as it would be on a
        slow computer, is a long press, and does something else."""
        await asyncio.gather(*[self.call(method, params, session=self.sid) for method, params in events])

    async def pump(self):
        async for raw in self.bws:
            r = json.loads(raw)
            m = r.get('method')
            if m == 'Runtime.exceptionThrown':
                d = r['params']['exceptionDetails']
                (self.muted if self.quiet else self.errors).append(str(d.get('exception', {}).get('description') or d.get('text', ''))[:300])
            elif m == 'Runtime.consoleAPICalled' and r['params'].get('type') in ('error', 'assert'):
                (self.muted if self.quiet else self.console).append(' '.join(str(a.get('value', a.get('description', ''))) for a in r['params'].get('args', []))[:300])
            elif m == 'Runtime.bindingCalled':
                self.said.append(r['params'].get('payload'))
            elif m == 'Page.fileChooserOpened':
                self.chooser = r['params'].get('backendNodeId')
            elif m == 'Fetch.requestPaused':
                asyncio.create_task(self.served(r['params'], r.get('sessionId')))
            elif m == 'Page.javascriptDialogOpening':
                self.dialogs += 1
                asyncio.create_task(self.call('Page.handleJavaScriptDialog', {'accept': False}, session=r.get('sessionId')))
            if 'id' in r and r['id'] in self.pending and not self.pending[r['id']].done():
                self.pending[r['id']].set_result(r)

    async def served(self, p, session):
        how = next((h for part, h in self.faults.items() if part in p['request']['url']), None)
        if how == 'silent':
            return           # taken, and never answered
        if how == 'fail':
            await self.call('Fetch.failRequest', {'requestId': p['requestId'], 'errorReason': 'ConnectionReset'}, session=session)
        elif how is None:
            await self.call('Fetch.continueRequest', {'requestId': p['requestId']}, session=session)
        else:                # a text in its place, '' for an empty file
            await self.call('Fetch.fulfillRequest', {'requestId': p['requestId'], 'responseCode': 200, 'body': base64.b64encode(how.encode()).decode()}, session=session)

    async def ev(self, expr):
        # a promise is waited for, and what it gives is what comes back
        r = await self.call('Runtime.evaluate', {'expression': f'Promise.resolve(({expr})).then((v) => JSON.stringify(v))', 'returnByValue': True, 'awaitPromise': True},
                            session=self.sid)
        res = r.get('result', {})
        if 'exceptionDetails' in res:
            return 'EXCEPTION: ' + str(res['exceptionDetails'].get('exception', {}).get('description', ''))[:300]
        v = res.get('result', {}).get('value')
        return json.loads(v) if isinstance(v, str) else v


# ── Waiting ─────────────────────────────────────────────────────────────────

async def until(page, expr, limit=None):
    """The page asked until the expression is true: True, or what it gave last."""
    end = time.monotonic() + (LIMIT if limit is None else limit)
    while True:
        got = await page.ev(expr)
        if got is True or time.monotonic() >= end:
            return got
        await asyncio.sleep(ASK)


async def settle(page, expr, want, limit=None):
    """The page asked until the expression gives what is wanted; what it gave last."""
    end = time.monotonic() + (LIMIT if limit is None else limit)
    while True:
        got = await page.ev(expr)
        if got == want or time.monotonic() >= end:
            return got
        await asyncio.sleep(ASK)


async def need(page, expr, what, limit=None):
    """What a part cannot go on without; the part stops, saying what never came."""
    got = await until(page, expr, limit)
    if got is not True:
        raise RuntimeError(f'{what} never came ({str(got)[:200]!r})')


async def frames(page, n=2):
    await page.ev("new Promise((r) => { let n = %d; const f = () => (n-- > 0 ? requestAnimationFrame(f) : r(true)); f(); })" % n)


async def state(page):
    return await page.ev('SU.inspect()')


async def listen(page):
    """From here on what the test's script in the page says by __say(text) is kept (page.said), also when that page is left."""
    page.said = []
    await page.call('Runtime.addBinding', {'name': '__say'}, session=page.sid)


async def faults(page, what):
    """From here on each request whose address has one of the parts in it is broken ('fail'), taken and never answered
    ('silent') or answered with another text ('' for an empty file); {} mends it all."""
    page.faults = what
    # (past the page's own copy for playing offline, which would answer in the server's place)
    await page.call('Network.setBypassServiceWorker', {'bypass': bool(what)}, session=page.sid)
    await page.call('Fetch.enable' if what else 'Fetch.disable', {'patterns': [{'urlPattern': '*'}]} if what else {}, session=page.sid)


# ── Tabs and pages ──────────────────────────────────────────────────────────

async def size(page, w, h, touch=False):
    await page.call('Emulation.setDeviceMetricsOverride', {'width': w, 'height': h, 'deviceScaleFactor': 1, 'mobile': touch}, session=page.sid)
    await page.call('Emulation.setTouchEmulationEnabled', {'enabled': touch, 'maxTouchPoints': 5 if touch else 1}, session=page.sid)
    await until(page, f'window.innerWidth === {w}', limit=10)
    await frames(page)


READY = "document.readyState === 'complete' && typeof SU === 'object' && !!SU.inspect() && !!document.getElementById('su-levels').children.length"


async def load(page, url=URL):
    """The page loaded, by way of about:blank (an address that differs only after its # loads nothing)."""
    await page.call('Page.navigate', {'url': 'about:blank'}, session=page.sid)
    await settle(page, 'location.href', 'about:blank')
    await page.call('Page.navigate', {'url': url}, session=page.sid)
    await need(page, READY, 'the page')


async def seed(page, store, url=URL, origin=ORIGIN):
    """What the page keeps, set from a file of the same origin that runs no script; then the page."""
    await page.call('Page.navigate', {'url': f'{origin}/sudoku/data/index.json'}, session=page.sid)
    await settle(page, 'document.readyState', 'complete')
    text = 'null' if store is None else json.dumps(json.dumps(store))
    await page.ev(f"(localStorage.removeItem('sudoku.v1'), localStorage.setItem('kvot-theme', 'light'), localStorage.removeItem('kvot.full.sudoku'),"
                  f" {text} !== null && localStorage.setItem('sudoku.v1', {text}), true)")
    await load(page, url)


async def open_tab(page, w=1280, h=800, touch=False, store=None):
    page.tid = (await page.call('Target.createTarget', {'url': 'about:blank'}))['result']['targetId']
    page.sid = (await page.call('Target.attachToTarget', {'targetId': page.tid, 'flatten': True}))['result']['sessionId']
    for m in ('Runtime.enable', 'Page.enable', 'Network.enable'):
        await page.call(m, session=page.sid)
    await page.call('Page.setInterceptFileChooserDialog', {'enabled': True}, session=page.sid)
    await page.call('Network.setCacheDisabled', {'cacheDisabled': True}, session=page.sid)
    await page.call('Emulation.setFocusEmulationEnabled', {'enabled': True}, session=page.sid)
    if SLOW > 1:
        await page.call('Emulation.setCPUThrottlingRate', {'rate': SLOW}, session=page.sid)
    if LAG > 0:
        await page.call('Network.emulateNetworkConditions', {'offline': False, 'latency': LAG, 'downloadThroughput': -1, 'uploadThroughput': -1}, session=page.sid)
    await page.call('Page.addScriptToEvaluateOnNewDocument', {'source': STANDINS}, session=page.sid)
    await size(page, w, h, touch)
    await seed(page, store)


async def close_tab(page):
    if page.tid:
        try:
            await page.call('Target.closeTarget', {'targetId': page.tid})
        except Exception:
            pass
    page.tid = page.sid = None
    page.faults = {}


# ── Pressing ────────────────────────────────────────────────────────────────

SPOT = ("(() => { const e = document.querySelector(%s); if (!e) return null; e.scrollIntoView({ block: 'nearest', inline: 'nearest' });"
        " const r = e.getBoundingClientRect(); if (!r.width || !r.height) return null;"
        " const x = r.left + r.width * %s, y = r.top + r.height * %s; const hit = document.elementFromPoint(x, y);"
        " return hit && (hit === e || e.contains(hit)) ? [x, y] : null; })()")


async def spot(page, sel, fx=0.5, fy=0.5):
    """Where a press on an element lands on it: waited for until it is there, stands still and is what a press at that
    point reaches."""
    expr = SPOT % (json.dumps(sel), fx, fy)
    end = time.monotonic() + LIMIT
    at = await page.ev(expr)
    while True:
        await asyncio.sleep(ASK)
        was, at = at, await page.ev(expr)
        if (isinstance(at, list) and at == was) or time.monotonic() >= end:
            break
    if not isinstance(at, list):
        raise RuntimeError(f'nothing to press at {sel}')
    return at


async def as_a_hand(page, sel, at):
    """Waits while a press here would be the second of a double tap (QUICK_MS in sudoku.js), unless it is on the same thing."""
    last = page.pressed
    if last and last[0] != sel and math.dist(last[1], at) < 40:
        await asyncio.sleep(max(0, last[2] + 0.5 - time.monotonic()))


async def press(page, sel, mods=0, button='left', fx=0.5, fy=0.5):
    x, y = await spot(page, sel, fx, fy)
    await as_a_hand(page, sel, (x, y))
    await page.call('Input.dispatchMouseEvent', {'type': 'mouseMoved', 'x': x, 'y': y}, session=page.sid)
    await page.short(('Input.dispatchMouseEvent', {'type': 'mousePressed', 'x': x, 'y': y, 'button': button, 'buttons': 1 if button == 'left' else 2,
                                                   'clickCount': 1, 'modifiers': mods}),
                     ('Input.dispatchMouseEvent', {'type': 'mouseReleased', 'x': x, 'y': y, 'button': button, 'buttons': 0, 'clickCount': 1,
                                                   'modifiers': mods}))
    page.pressed = (sel, (x, y), time.monotonic())


async def tap(page, sel):
    x, y = await spot(page, sel)
    await as_a_hand(page, sel, (x, y))
    await page.short(('Input.dispatchTouchEvent', {'type': 'touchStart', 'touchPoints': [{'x': x, 'y': y}]}),
                     ('Input.dispatchTouchEvent', {'type': 'touchEnd', 'touchPoints': []}))
    page.pressed = (sel, (x, y), time.monotonic())


def cell(i):
    return f'#su-board .su-cell[data-cell="{i}"]'


# The small pictures of boards that are shown, and how many of them do not lie in the place they have.
SMALL = """((all) => [all.length, all.filter((s) => { const a = s.getBoundingClientRect(), b = s.parentElement.getBoundingClientRect();
  return ['left', 'top', 'right', 'bottom'].some((k) => Math.abs(a[k] - b[k]) > 1); }).length])
  ([...document.querySelectorAll('svg.su-smallboard')].filter((s) => s.getClientRects().length))"""


async def drag(page, points, touch=False, mods=0):
    """A drag through points of the window, by the mouse or by a finger."""
    if touch:
        await page.call('Input.dispatchTouchEvent', {'type': 'touchStart', 'touchPoints': [{'x': points[0][0], 'y': points[0][1]}]}, session=page.sid)
        for x, y in points[1:]:
            await page.call('Input.dispatchTouchEvent', {'type': 'touchMove', 'touchPoints': [{'x': x, 'y': y}]}, session=page.sid)
        await page.call('Input.dispatchTouchEvent', {'type': 'touchEnd', 'touchPoints': []}, session=page.sid)
        return
    x0, y0 = points[0]
    await page.call('Input.dispatchMouseEvent', {'type': 'mouseMoved', 'x': x0, 'y': y0}, session=page.sid)
    await page.call('Input.dispatchMouseEvent', {'type': 'mousePressed', 'x': x0, 'y': y0, 'button': 'left', 'buttons': 1, 'clickCount': 1, 'modifiers': mods},
                    session=page.sid)
    for x, y in points[1:]:
        await page.call('Input.dispatchMouseEvent', {'type': 'mouseMoved', 'x': x, 'y': y, 'button': 'left', 'buttons': 1, 'modifiers': mods}, session=page.sid)
    x1, y1 = points[-1]
    await page.call('Input.dispatchMouseEvent', {'type': 'mouseReleased', 'x': x1, 'y': y1, 'button': 'left', 'buttons': 0, 'clickCount': 1, 'modifiers': mods},
                    session=page.sid)


async def cells_at(page, cells):
    return [await spot(page, cell(i)) for i in cells]


async def key(page, k, mods=0):
    vk, code, text = KEYS[k]
    typed = text if text and not mods & (CTRL | META) else None
    down = {'type': 'keyDown' if typed else 'rawKeyDown', 'key': k, 'code': code, 'windowsVirtualKeyCode': vk, 'nativeVirtualKeyCode': vk, 'modifiers': mods}
    if typed:
        down['text'] = typed
    await page.call('Input.dispatchKeyEvent', down, session=page.sid)
    await page.call('Input.dispatchKeyEvent', {'type': 'keyUp', 'key': k, 'code': code, 'windowsVirtualKeyCode': vk, 'nativeVirtualKeyCode': vk, 'modifiers': mods},
                    session=page.sid)


async def start(page, puzzle, level=0, kind='own'):
    """A game of a puzzle, as the page's own start makes one, waited for on the board."""
    await page.ev(f"SU.test.start('{puzzle}', {{ level: {level}, kind: '{kind}' }})")
    await need(page, f"SU.inspect().view === 'game' && SU.inspect().game && SU.inspect().game.givens.replace(/\\./g, '0') === '{puzzle.replace('.', '0')}'",
               'the game on the board')


async def solved_card(page):
    await need(page, "document.getElementById('su-solved').open", 'the card at the end of the game')


ASKED = "document.getElementById('su-ask').open"


async def answer(page, label):
    """The page's own question answered by the button of that label."""
    await need(page, ASKED, 'the page\'s question')
    n = await page.ev(f"[...document.querySelectorAll('#su-ask-foot button')].findIndex((b) => b.textContent === {json.dumps(label)})")
    if not isinstance(n, int) or n < 0:
        raise RuntimeError(f'no button {label!r} in the question')
    await press(page, f'#su-ask-foot button:nth-child({n + 1})')
    await need(page, f'!({ASKED})', 'the question closed')


# ── Running ─────────────────────────────────────────────────────────────────

async def run(parts):
    """The parts named on the command line, or all of them, each in a tab of its own; exit status 0 when every check passes."""
    asked = [a for a in sys.argv[1:] if not a.startswith('-')]
    unknown = [a for a in asked if a not in parts]
    if unknown:
        print(f'No such part: {", ".join(unknown)}. The parts are: {", ".join(parts)}.')
        sys.exit(2)
    ver = json.load(urllib.request.urlopen(f'http://127.0.0.1:{CDP}/json/version'))
    async with websockets.connect(ver['webSocketDebuggerUrl'], max_size=200 * 1024 * 1024) as bws:
        page = Page(bws)
        asyncio.create_task(page.pump())
        await page.call('Browser.setDownloadBehavior', {'behavior': 'deny'})
        for name in asked or list(parts):
            print(f'--- {name} ---', flush=True)
            before = (len(page.errors), len(page.console))
            try:
                await parts[name](page)
            except Exception as e:
                check(f'{name}: the part ran to its end', f'{type(e).__name__}: {e}', True)
            check(f'{name}: no error of the page\'s, and nothing on the console', [page.errors[before[0]:], page.console[before[1]:]], [[], []])
            await close_tab(page)
        check('no box of the browser\'s own was opened in any part', page.dialogs, 0)
    print(f'\n{checks - len(failures)} of {checks} checks passed')
    if failures:
        print('FAILED: ' + '; '.join(failures))
        sys.exit(1)
