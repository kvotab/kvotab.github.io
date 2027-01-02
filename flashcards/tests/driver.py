"""What the browser tests of flashcards.html share.

A tab with a storage of its own (a browser context), so that parts of a test
can run at the same time in one browser; keys, typing, presses and taps as
trusted CDP events; a stand-in for speech, since a test is never to be heard;
and waiting for what is to happen instead of pausing for a while.

Start a server on the repository root and headless Chrome, by default on
ports 8848 and 9348 (FC_HTTP_PORT and FC_CDP_PORT for others; check them first
with lsof -nP -iTCP:<port> -sTCP:LISTEN, other sessions use ports too):

    python3 resources/tests/serve.py 8848
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" \\
      --headless=new --remote-debugging-port=9348 --no-first-run --mute-audio \\
      --user-data-dir=/tmp/fctest --disable-gpu about:blank

With FC_SHOTS=<folder> the tests save pictures there.
"""
import asyncio
import base64
import contextlib
import datetime
import json
import os
import sys
import time
import urllib.request

import websockets

HTTP = int(os.environ.get('FC_HTTP_PORT', '8848'))
CDP = int(os.environ.get('FC_CDP_PORT', '9348'))
ORIGIN = f'http://127.0.0.1:{HTTP}'
URL = f'{ORIGIN}/flashcards.html'
SHOTS = os.environ.get('FC_SHOTS')
# How long a thing may take before it counts as not happening: longer on a machine at work.
PATIENCE = float(os.environ.get('FC_PATIENCE', '30'))
# And how long the page may take to answer at all: longer than what waits in the page itself, and than a look at every word
# in a look of the cards on a computer with ten things to do for each it can do.
ANSWERS = max(180, PATIENCE + 30)

KEYS = {
    'Enter': ('Enter', 13, '\r'), ' ': ('Space', 32, ' '), 'Escape': ('Escape', 27, ''), 'Tab': ('Tab', 9, ''),
    'Backspace': ('Backspace', 8, ''), 'ArrowRight': ('ArrowRight', 39, ''), 'ArrowLeft': ('ArrowLeft', 37, ''),
    'ArrowUp': ('ArrowUp', 38, ''), 'ArrowDown': ('ArrowDown', 40, ''),
}

# A thing on the page: by a selector, or 'text=Spara listan' for the button that says so.
FIND = """(selector => {
  if (!selector.startsWith('text=')) return document.querySelector(selector);
  const words = e => e.textContent.replace(/\\s+/g, ' ').trim();
  return [...document.querySelectorAll('button, label, summary, a')].find(e => e.checkVisibility({ visibilityProperty: true }) && words(e) === selector.slice(5)) || null;
})"""

# What is marked as hidden and is on the screen all the same: a rule that sets display does that.
UNHIDDEN = "[...document.querySelectorAll('[hidden]')].filter(e => e.checkVisibility()).map(e => e.id || e.className || e.tagName)"

# Speech as a stand-in: the voices given, and a record of what is said and by whom. It takes 20 ms to say anything.
SPEECH = """(() => {
  window.__voices = %s;
  window.__spoken = [];
  let saying = 0;
  const stub = Object.assign(new EventTarget(), {
    getVoices: () => window.__voices, speaking: false,
    speak: (u) => {
      const id = ++saying;
      window.__spoken.push({ text: u.text, lang: u.lang, rate: u.rate, voice: u.voice && u.voice.name, at: performance.now() });
      setTimeout(() => { if (id === saying && u.onend) u.onend(); }, 20);
    },
    cancel: () => { saying++; },
  });
  Object.defineProperty(window, 'speechSynthesis', { value: stub, configurable: true });
  window.SpeechSynthesisUtterance = function (text) { this.text = text; };
})();"""
VOICES = "[{ lang: 'en-GB', name: 'Test English', voiceURI: 'en1' }, { lang: 'es-ES', name: 'Test Español', voiceURI: 'es1' }]"


def day(ago=0):
    """A day as the page writes it, so many days ago."""
    return (datetime.date.today() - datetime.timedelta(days=ago)).isoformat()


def store(facts=None, lists=None, settings=None, name='Kim', **profile):
    """What the page would have kept: one person, their words and the lists."""
    person = {'name': name, 'settings': settings or {}, 'facts': facts or {}, **profile}
    return json.dumps({'v': 1, 'current': 'p1', 'profiles': {'p1': person}, 'lists': lists or []})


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

    def note(self, text):
        self.lines.append(f'      {text}')


class Stop(Exception):
    """A part cannot go on: what it needed never came."""


class Page:
    def __init__(self, ws, report):
        self.ws, self.report = ws, report
        self.n, self.pending, self.sid = 0, {}, None
        self.errors, self.console, self.dialogs = [], [], []
        self.script, self.touch, self.context = None, False, None
        self.last = (-99, -99), 0  # where and when something was pressed

    # ── The browser ──────────────────────────────────────────────────────

    async def call(self, method, params=None):
        self.n += 1
        i = self.n
        msg = {'id': i, 'method': method, 'params': params or {}}
        if self.sid and not method.startswith(('Target.', 'Browser.')):
            msg['sessionId'] = self.sid
        future = asyncio.get_event_loop().create_future()
        self.pending[i] = future
        await self.ws.send(json.dumps(msg))
        try:
            reply = await asyncio.wait_for(future, ANSWERS)
        except asyncio.TimeoutError:
            raise TimeoutError(f'{method} was not answered in {ANSWERS:.0f} s: {json.dumps(params)[:160]}') from None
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
            elif kind == 'Page.javascriptDialogOpening':
                self.dialogs.append(r['params']['type'])
                asyncio.create_task(self.call('Page.handleJavaScriptDialog', {'accept': True}))
            if 'id' in r and r['id'] in self.pending and not self.pending[r['id']].done():
                self.pending[r['id']].set_result(r)

    async def ev(self, expr):
        r = await self.call('Runtime.evaluate', {'expression': expr, 'returnByValue': True, 'awaitPromise': True})
        if 'exceptionDetails' in r:
            what = str(r['exceptionDetails'].get('exception', {}).get('description', ''))[:300]
            self.errors.append(f'{what} - in {expr[:120]}')
            return f'EXCEPTION: {what}'
        return r.get('result', {}).get('value')

    async def until(self, expr, want=True, seconds=None):
        """Ask until the answer is the wanted one, and give back the last answer."""
        end = time.monotonic() + (seconds or PATIENCE)
        while True:
            got = await self.ev(expr)
            if got == want or time.monotonic() > end:
                return got
            await asyncio.sleep(0.03)

    async def when(self, cond, expr, seconds=None):
        """What something is at the moment another thing comes true: looked at in the page itself, before it has gone on."""
        ms = 1000 * (seconds or PATIENCE)
        return await self.ev(f"""new Promise((ok) => {{
          const end = performance.now() + {ms};
          const look = () => {{ if ({cond}) ok({expr}); else if (performance.now() > end) ok('it never came'); else setTimeout(look, 10); }};
          look();
        }})""")

    async def need(self, what, expr, want=True, seconds=None):
        """As until, where nothing after it means anything without it."""
        got = await self.until(expr, want, seconds)
        if got != want:
            self.report.check(f'needed: {what}', got, want)
            raise Stop(what)
        return got

    # ── Hands ────────────────────────────────────────────────────────────

    async def key(self, k, shift=False, repeat=0):
        """A key pressed, and with repeat held down for so many turns of it."""
        if k in KEYS:
            code, vk, text = KEYS[k]
        else:
            code, vk, text = (f'Key{k.upper()}' if k.isascii() and k.isalpha() else f'Digit{k}' if k.isdigit() else ''), ord(k.upper()), k
        down = {'type': 'keyDown', 'key': k, 'code': code, 'windowsVirtualKeyCode': vk, 'modifiers': 8 if shift else 0}
        if text:
            down['text'] = text
        await self.call('Input.dispatchKeyEvent', down)
        for _ in range(repeat):
            await asyncio.sleep(0.03)
            await self.call('Input.dispatchKeyEvent', {**down, 'autoRepeat': True})
        await self.call('Input.dispatchKeyEvent', {'type': 'keyUp', 'key': k, 'code': code, 'windowsVirtualKeyCode': vk})

    async def type(self, text):
        await self.call('Input.insertText', {'text': text})

    async def place(self, selector):
        """The middle of a thing, once it stands still and is what a press there would reach."""
        expr = f"""(() => {{
          const e = {FIND}({json.dumps(selector)});
          if (!e) return 'not there';
          if (!e.checkVisibility({{ visibilityProperty: true }})) return 'not shown';
          const at = () => {{
            const r = e.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2;
            const top = document.elementFromPoint(x, y);
            return top && (e.contains(top) || top.contains(e)) ? [Math.round(x * 10) / 10, Math.round(y * 10) / 10] : 'covered by ' + (top ? top.tagName + '.' + top.className : 'nothing');
          }};
          if (typeof at() !== 'string') return at();
          e.scrollIntoView({{ block: 'center' }});
          return at();
        }})()"""
        end = time.monotonic() + PATIENCE
        before = None
        while True:
            got = await self.ev(expr)
            if isinstance(got, list) and got == before:
                return got
            before = got if isinstance(got, list) else None
            if time.monotonic() > end:
                self.report.check(f'needed: a place to press {selector}', got, 'somewhere')
                raise Stop(selector)
            await asyncio.sleep(0.03)

    async def press(self, selector):
        """The mouse's left button, pressed for real - or a finger, on a page loaded for touch."""
        await self.once(await self.place(selector), self.touch)

    async def tap(self, selector):
        """A finger."""
        await self.once(await self.place(selector), True)

    async def twice(self, selector):
        """A double click, or a double tap: both in the same place, whatever is there the second time. The browser is told of
        both at once: on a computer with much to do half a second may go by before it has answered the first."""
        where = await self.place(selector)
        await self.apart(where)
        await asyncio.gather(*self.told(where, self.touch), *self.told(where, self.touch, count=2))
        self.last = where, time.monotonic()

    async def beside(self, one, other):
        """Two things beside each other, in a row, pressed one right after the other close to where they meet."""
        a, b = [await self.ev(f"(r => [r.left, r.top, r.right, r.bottom])({FIND}({json.dumps(s)}).getBoundingClientRect())") for s in (one, other)]
        one, other = (a[2] - 3, (a[1] + a[3]) / 2), (b[0] + 3, (b[1] + b[3]) / 2)
        await self.apart(one)
        await asyncio.gather(*self.told(one, self.touch), *self.told(other, self.touch, count=2))
        self.last = other, time.monotonic()

    async def once(self, where, finger):
        await self.apart(where)
        for told in self.told(where, finger):
            await told
        self.last = where, time.monotonic()

    async def apart(self, where):
        """Two presses in one place are a double click to the page, unless there is half a second between them."""
        if max(abs(a - b) for a, b in zip(where, self.last[0])) < 30:
            await asyncio.sleep(max(0, self.last[1] + 0.6 - time.monotonic()))

    def told(self, where, finger, count=1):
        """What the browser is told of one press, in two steps."""
        at = {'x': where[0], 'y': where[1]}
        if finger:
            return [self.call('Input.dispatchTouchEvent', {'type': 'touchStart', 'touchPoints': [at]}),
                    self.call('Input.dispatchTouchEvent', {'type': 'touchEnd', 'touchPoints': []})]
        return [self.call('Input.dispatchMouseEvent', {'type': kind, **at, 'button': 'left', 'clickCount': count}) for kind in ('mousePressed', 'mouseReleased')]

    async def write(self, selector, text):
        """A field emptied, and text typed in it."""
        await self.press(selector)
        await self.need(f'{selector} in focus', f"document.activeElement === {FIND}({json.dumps(selector)})")
        await self.ev('document.activeElement.select()')
        if text:
            await self.type(text)
        else:
            await self.key('Backspace')

    async def files(self, selector, *paths):
        """Files chosen in a file field."""
        root = (await self.call('DOM.getDocument'))['root']['nodeId']
        node = (await self.call('DOM.querySelector', {'nodeId': root, 'selector': selector}))['nodeId']
        await self.call('DOM.setFileInputFiles', {'nodeId': node, 'files': list(paths)})

    async def back(self):
        """The browser's own Back."""
        h = await self.call('Page.getNavigationHistory')
        await self.call('Page.navigateToHistoryEntry', {'entryId': h['entries'][h['currentIndex'] - 1]['id']})

    # ── The page ─────────────────────────────────────────────────────────

    READY = "document.readyState === 'complete' && typeof FC !== 'undefined' && document.querySelectorAll('#fc-groups .wk-tile').length > 0"

    async def load(self, width=1400, height=900, theme='light', storage=None, touch=False, voices=VOICES, hash='', fresh=True):
        """A fresh page: this size and theme, its storage as given, and speech with these voices. Not fresh, it has the
        storage as another tab has left it."""
        await self.call('Emulation.setDeviceMetricsOverride', {'width': width, 'height': height, 'deviceScaleFactor': 1, 'mobile': touch})
        await self.call('Emulation.setTouchEmulationEnabled', {'enabled': touch, 'maxTouchPoints': 5 if touch else 1})
        self.touch, self.size = touch, (width, height)
        if self.script:
            await self.call('Page.removeScriptToEvaluateOnNewDocument', {'identifier': self.script})
        self.script = (await self.call('Page.addScriptToEvaluateOnNewDocument', {'source': SPEECH % voices}))['identifier']
        if fresh:
            await self.call('Page.navigate', {'url': f'{ORIGIN}/robots.txt'})
            await self.until("location.pathname === '/robots.txt' && document.readyState", 'complete')
            await self.ev(f"localStorage.clear(); localStorage.setItem('kvot-theme', {json.dumps(theme)});"
                          + (f"localStorage.setItem('flashcards.v1', {json.dumps(storage)});" if storage is not None else ''))
        await self.call('Page.navigate', {'url': URL + hash})
        await self.need('the page', self.READY)

    async def keyboard(self, room, over=False):
        """A phone's keyboard up, so that this many pixels of the window are left; none puts it away. The page itself gets
        that low, as on an Android, or stays as high as it was with the keyboard over it, as on an iPhone."""
        width, height = self.size
        if over:
            seen = 'delete visualViewport.height' if room is None else f"Object.defineProperty(visualViewport, 'height', {{ get: () => {room}, configurable: true }})"
            await self.ev(f"{seen}; visualViewport.dispatchEvent(new Event('resize'))")
        else:
            await self.call('Emulation.setDeviceMetricsOverride', {'width': width, 'height': room or height, 'deviceScaleFactor': 1, 'mobile': True,
                                                                   'screenWidth': width, 'screenHeight': height + 100})
            await self.need('the window that low', 'innerHeight', room or height)

    async def window(self, width, height):
        """The window made as large as this, with the page in it."""
        self.size = (width, height)
        await self.call('Emulation.setDeviceMetricsOverride', {'width': width, 'height': height, 'deviceScaleFactor': 1, 'mobile': self.touch})
        await self.need('the window that large', '[innerWidth, innerHeight]', [width, height])

    async def front(self):
        """This tab in front of the others in its window."""
        await self.call('Page.bringToFront')
        await self.need('the tab in front', 'document.hidden', False)

    async def reload(self):
        await self.ev('window.__before = 1')
        await self.call('Page.reload', {'ignoreCache': True})
        await self.need('the page again', f'!window.__before && {self.READY}')

    async def state(self, what='round'):
        s = await self.ev(f"JSON.stringify(FC.inspect(){'.' + what if what else ''})")
        return json.loads(s) if s and s not in ('null', 'undefined') else None

    async def view(self, want):
        await self.need(f'the view {want}', "FC.inspect().view", want)

    async def phase(self, want):
        return await self.need(f'the round at {want}', "FC.inspect().round && FC.inspect().round.phase", want)

    async def choose(self, *ids):
        """These themes, and no others."""
        await self.ev("document.getElementById('fc-clear').click()")
        for i in ids:
            await self.press(f'.wk-tile[data-set="{i}"]')
            await self.need(f'{i} chosen', f"FC.inspect().selected.includes('{i}')")

    async def set(self, **settings):
        """Settings, through the page's own fields."""
        for name, value in settings.items():
            await self.ev(f"""(() => {{
              const e = document.querySelector('#fc-settings input[name={name}]' + ({json.dumps(value)} === true || {json.dumps(value)} === false ? '' : '[value="{value}"]'));
              e.checked = {json.dumps(value) if isinstance(value, bool) else 'true'};
              e.dispatchEvent(new Event('change', {{ bubbles: true }}));
            }})()""")

    async def begin(self, *ids, **settings):
        """A round with these themes, asked this way. Gives back its first card."""
        if settings:
            await self.set(**settings)
        await self.choose(*ids)
        await self.press('#fc-start')
        await self.phase('answer')
        return await self.state()

    async def next_card(self, i):
        await self.need(f'card {i + 1}', f"(r => !r || r.phase === 'done' || (r.phase === 'answer' && r.i === {i}))(FC.inspect().round)")

    async def on(self, i=None):
        """On from card i, or from this one, to the next or the summary. Gives back the round."""
        i = (await self.state())['i'] if i is None else i
        # In the page and not by a key: a right answer goes on by itself, and a key that comes late lands on what is there then.
        await self.ev(f"(r => {{ if (r && r.phase === 'feedback' && r.i === {i}) document.getElementById('fc-next').click(); }})(FC.inspect().round)")
        await self.next_card(i + 1)
        return await self.state()

    async def until_card(self, fits):
        """Answer right until a card comes that the test can use. Gives back that card."""
        while True:
            r = await self.state()
            if not r or r['phase'] != 'answer':
                self.report.check('needed: a card the test can use', None, 'one in the round')
                raise Stop('no such card')
            if fits(r):
                return r
            await (self.choose_right() if r['mode'] == 'valj' else self.answer())

    async def finish(self, *wrong):
        """The rest of the round, right but for the cards with these numbers, to the summary."""
        r = await self.state()
        for i in range(r['i'], r['n']):
            await self.answer('qqqq' if i in wrong else None)
        await self.view('summary')

    async def home(self):
        """Back to the themes. A card that is answered may go on by itself at any moment, and the last one to the summary: then
        the button is pressed in the page itself, or on a computer with much to do it is gone before the press gets there."""
        if await self.ev("""(() => {
          const { view, round } = FC.inspect();
          if (view !== 'practice' || !round || round.phase !== 'feedback') return false;
          document.querySelector('#fc-practice [data-on-click="fc:quit"]').click();
          return true; })()"""):
            return await self.view('home')
        await self.press({'practice': '#fc-practice [data-on-click="fc:quit"]', 'quiz': '#fc-quiz [data-on-click="fc:quit"]',
                          'study': '#fc-study [data-on-click="fc:home"]', 'summary': '#fc-sum-actions [data-on-click="fc:home"]'}[await self.state('view')])
        await self.view('home')

    async def answer(self, text=None, go_on=True):
        """Type an answer to the card, the right one if none is given, and go on to the next. Gives back the card."""
        r = await self.state()
        await self.need('the field in focus', "document.activeElement.id", 'fc-input')
        await self.type(r['answer'] if text is None else text)
        await self.key('Enter')
        if go_on:
            await self.need('an answer to the answer', f"(r => !r || r.i > {r['i']} || r.phase !== 'answer')(FC.inspect().round)")
            await self.on(r['i'])
        return r

    async def choose_right(self):
        """Press the right one of the four, and go on to the next card."""
        r = await self.state()
        await self.press(f'.fc-choice[data-i="{r["options"].index(r["answer"])}"]')
        await self.on(r['i'])

    async def said(self):
        """The card and how it was taken, looked at as soon as it was: the piles, what the page says and offers."""
        return await self.when("(FC.inspect().round || {}).phase === 'feedback'", """(() => {
          const text = id => document.getElementById(id).textContent.replace(/\\s+/g, ' ').trim();
          const marked = id => [...document.querySelectorAll(`#${id} .fc-off`)].map(e => e.textContent);
          return { ...FC.inspect().round, side: document.getElementById('fc-card').dataset.side, verdict: text('fc-verdict'), feedback: text('fc-feedback'),
            shown: text('fc-answer'), typed: marked('fc-verdict'), right: marked('fc-answer'), focus: document.activeElement.id,
            piles: ['kan', 'ova'].map(p => Number(text(`fc-pile-${p}-n`))),
            buttons: [...document.querySelectorAll('#fc-actions button')].map(b => b.textContent.trim()),
            choices: [...document.querySelectorAll('.fc-choice')].map(b => b.dataset.state || '') };
        })()""")

    async def taken(self, act):
        """Something done that answers the card, and how it was taken. The looking starts first: a right answer goes on by itself."""
        said = asyncio.create_task(self.said())
        await asyncio.sleep(0)
        await act
        said = await said
        if not isinstance(said, dict):
            self.report.check('needed: the card taken', said, 'how')
            raise Stop('the card was not taken')
        return said

    async def reply(self, text=None):
        """An answer, and what the page says to it: the card and how it was taken in one."""
        return await self.taken(self.answer(text, go_on=False))

    async def text(self, selector):
        return await self.ev(f"(e => e && e.textContent.replace(/\\s+/g, ' ').trim())({FIND}({json.dumps(selector)}))")

    async def texts(self, selector):
        """What each of these says, those that are shown."""
        return await self.ev(f"[...document.querySelectorAll({json.dumps(selector)})].filter(e => e.checkVisibility({{ visibilityProperty: true }})).map(e => e.textContent.replace(/\\s+/g, ' ').trim())")

    async def shown(self, selector):
        return await self.ev(f"(e => !!e && e.checkVisibility({{ visibilityProperty: true }}))({FIND}({json.dumps(selector)}))")

    async def notice(self):
        """What the page's own notice says, while it is up."""
        return await self.text('#failureBanner.show .failure-banner-text')

    async def spoken(self):
        return await self.ev('window.__spoken')

    async def shot(self, name, folder=None):
        folder = folder or SHOTS
        if not folder:
            return
        os.makedirs(folder, exist_ok=True)
        await asyncio.sleep(0.5)  # what moves has come to rest
        r = await self.call('Page.captureScreenshot', {'format': 'png'})
        with open(os.path.join(folder, name), 'wb') as f:
            f.write(base64.b64decode(r['data']))


@contextlib.asynccontextmanager
async def tab(report, beside=None):
    """A tab in a browser context of its own, closed with it afterwards; or one more beside a page, in its window and with its storage."""
    ver = json.load(urllib.request.urlopen(f'http://127.0.0.1:{CDP}/json/version', timeout=20))
    async with websockets.connect(ver['webSocketDebuggerUrl'], max_size=200 * 1024 * 1024, ping_interval=None) as ws:
        page = Page(ws, report)
        pump = asyncio.create_task(page.pump())
        if beside:
            page.errors, page.console, page.dialogs = beside.errors, beside.console, beside.dialogs
        page.context = context = beside.context if beside else (await page.call('Target.createBrowserContext'))['browserContextId']
        target = None
        try:
            target = (await page.call('Target.createTarget', {'url': 'about:blank', 'browserContextId': context}))['targetId']
            page.sid = (await page.call('Target.attachToTarget', {'targetId': target, 'flatten': True}))['sessionId']
            for domain in ('Runtime', 'Page', 'Network'):
                await page.call(f'{domain}.enable')
            await page.call('Network.setCacheDisabled', {'cacheDisabled': True})
            await page.call('Browser.grantPermissions', {'origin': ORIGIN, 'browserContextId': context,
                                                         'permissions': ['clipboardReadWrite', 'clipboardSanitizedWrite']})
            yield page
        finally:
            page.sid = None
            if not beside:
                await page.call('Target.disposeBrowserContext', {'browserContextId': context})
            elif target:
                await page.call('Target.closeTarget', {'targetId': target})
            pump.cancel()


async def run_part(name, part, gate):
    report = Report(name)
    started = time.monotonic()
    async with gate:
        try:
            async with tab(report) as page:
                try:
                    await part(page, report.check)
                    report.check('what is hidden is not on the screen', await page.ev(UNHIDDEN), [])
                except Stop:
                    pass
                report.check('no script errors', page.errors, [])
                report.check('nothing reported on the console', page.console, [])
                report.check("no box of the browser's own", page.dialogs, [])
        except Exception as e:  # noqa: BLE001 - a part that breaks is a part that fails
            report.check('the part ran to its end', repr(e)[:300], '')  # repr: a TimeoutError has no text of its own
    print(f'── {name} ({time.monotonic() - started:.0f} s)', *report.lines, sep='\n', flush=True)
    return report


def run(parts, at_once=6):
    """Run the parts named on the command line, or all of them, some at a time."""
    names = [a for a in sys.argv[1:] if not a.startswith('-')]
    unknown = [n for n in names if n not in parts]
    if unknown:
        sys.exit(f'No part {", ".join(unknown)}. There are: {", ".join(parts)}')

    async def everything():
        gate = asyncio.Semaphore(int(os.environ.get('FC_AT_ONCE', at_once)))
        return await asyncio.gather(*(run_part(n, parts[n], gate) for n in (names or parts)))

    reports = asyncio.run(everything())
    failures = [f for r in reports for f in r.failures]
    total = sum(r.n for r in reports)
    print(f'\n{total - len(failures)} of {total} checks passed.')
    for f in failures:
        print(f'  FAIL  {f}')
    sys.exit(1 if failures else 0)
