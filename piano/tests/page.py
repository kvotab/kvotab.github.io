"""What the browser tests of piano.html share: a page in Chrome, driven over
its debugging port, and the ways of a pupil at it - to start a lesson, to
answer what is asked, to play a melody in time.

A test file has its parts, one function each, and ends with run(PARTS):

    python3 piano/tests/test-ui.py              # every part, one after another
    python3 piano/tests/test-ui.py mic phones   # only these

The server and the browser are started beforehand (README.md here). The parts
need nothing of one another, so that they can run at the same time, each in a
Chrome of its own (its own port and --user-data-dir: what the page keeps is
shared by the tabs of one browser).

Nothing is given a length of time to happen in: a test asks the page until
the thing is so (settle), and a press waits for its target to stand still and
to be what the point reaches (click).
"""
import asyncio
import atexit
import base64
import json
import os
import sys
import urllib.request

import websockets

HTTP = int(os.environ.get('PN_HTTP_PORT', '8851'))
CDP = int(os.environ.get('PN_CDP_PORT', '9351'))
ORIGIN = f'http://127.0.0.1:{HTTP}'
URL = f'{ORIGIN}/piano.html'
SHOTS = os.environ.get('PN_SHOTS')
HERE = os.path.dirname(os.path.abspath(__file__))
SYNTH = (open(os.path.join(HERE, '..', '..', 'gitarr', 'tests', 'synth.js'), encoding='utf-8').read()
         + open(os.path.join(HERE, 'synth.js'), encoding='utf-8').read())

# The progress as the page would have it if it were opened again: what is kept
# in the browser, and not what the page holds, which is right even when
# nothing was saved.
KEPT = "PN_GAME.validate(JSON.parse(localStorage.getItem('piano.v1')))"

failures = []
done = []


def check(label, got, want=True):
    ok = got == want
    done.append(label)
    print(f'{"ok  " if ok else "FAIL"}  {label}' + ('' if ok else f': {got!r} (expected {want!r})'), flush=True)
    if not ok:
        failures.append(label)


class Page:
    resizes = True               # the window can be given another size

    def __init__(self, bws):
        self.bws = bws
        self.n = 0
        self.pending = {}
        self.sid = None
        self.errors = []
        self.console = []
        self.boxes = []          # the browser's own alert, confirm and prompt boxes: there are to be none

    async def call(self, method, params=None, timeout=120):
        self.n += 1
        i = self.n
        msg = {'id': i, 'method': method, 'params': params or {}}
        if self.sid and not method.startswith('Target.'):
            msg['sessionId'] = self.sid
        fut = asyncio.get_event_loop().create_future()
        self.pending[i] = fut
        await self.bws.send(json.dumps(msg))
        return await asyncio.wait_for(fut, timeout)

    async def pump(self):
        async for raw in self.bws:
            r = json.loads(raw)
            if r.get('method') == 'Runtime.exceptionThrown':
                d = r['params']['exceptionDetails']
                self.errors.append(str(d.get('exception', {}).get('description') or d.get('text', ''))[:300])
            if r.get('method') == 'Runtime.consoleAPICalled' and r['params']['type'] == 'error':
                self.console.append(' '.join(str(a.get('value', a.get('description', ''))) for a in r['params']['args'])[:300])
            if r.get('method') == 'Page.javascriptDialogOpening':
                self.boxes.append(r['params'].get('message', ''))
                asyncio.create_task(self.call('Page.handleJavaScriptDialog', {'accept': True}))
            if 'id' in r and r['id'] in self.pending and not self.pending[r['id']].done():
                self.pending[r['id']].set_result(r)

    def trouble(self):
        """What went wrong on the page: errors, reported failures, and boxes
        of the browser's own."""
        return self.errors + self.console + self.boxes

    async def ev(self, expr):
        r = await self.call('Runtime.evaluate', {'expression': expr, 'returnByValue': True, 'awaitPromise': True})
        res = r.get('result', {})
        if 'exceptionDetails' in res:
            return 'EXCEPTION: ' + str(res['exceptionDetails'].get('exception', {}).get('description', ''))[:300]
        return res.get('result', {}).get('value')

    async def js(self, expr):
        """A JSON-returning expression, parsed."""
        v = await self.ev(f'JSON.stringify({expr})')
        if isinstance(v, str) and v.startswith('EXCEPTION'):
            raise RuntimeError(v)
        return json.loads(v) if v is not None else None

    async def state(self):
        """What the page is at, and its progress as that is kept."""
        return await self.js(f"""((s, kept) => {{ kept.badges = Object.keys(kept.badges);
          for (const k of Object.keys(s.store)) s.store[k] = kept[k];
          return s; }})(PN.inspect(), {KEPT})""")

    async def texts(self, selector):
        return await self.js(f'[...document.querySelectorAll({json.dumps(selector)})].map(e => e.textContent)')

    async def shown(self, selector):
        return await self.ev(f'{SHOWN}({json.dumps(selector)})')

    async def click_xy(self, x, y):
        for kind in ('mousePressed', 'mouseReleased'):
            await self.call('Input.dispatchMouseEvent', {'type': kind, 'x': x, 'y': y, 'button': 'left', 'clickCount': 1})

    async def place(self, selector, down=0.5):
        """The middle of an element (down: how far down it), once it is there,
        stands still and is what a press at that point reaches."""
        at = f"""(async () => {{
          const e = document.querySelector({json.dumps(selector)});
          if (!e) return null;
          e.scrollIntoView({{ block: 'center' }});
          const at = () => {{ const r = e.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height * {down}]; }};
          const a = at();
          await new Promise(r => setTimeout(r, 30));
          const b = at();
          const hit = document.elementFromPoint(b[0], b[1]);
          const label = hit && hit.closest('label');
          const reached = hit && (e.contains(hit) || (label && label.contains(e)));
          return reached && Math.hypot(a[0] - b[0], a[1] - b[1]) < 1 ? JSON.stringify(b) : null;
        }})()"""
        for _ in range(200):
            got = await self.ev(at)
            if got and not got.startswith('EXCEPTION'):
                return json.loads(got)
            await asyncio.sleep(0.05)
        raise RuntimeError(f'nothing to press at {selector}')

    async def click(self, selector):
        """A real click, with the mouse: unlike element.click(), it counts as
        the tap after which a browser lets a page use sound."""
        await self.click_xy(*await self.place(selector))

    async def tap(self, selector):
        """A finger on a touch screen."""
        x, y = await self.place(selector, 0.8)
        await self.call('Input.dispatchTouchEvent', {'type': 'touchStart', 'touchPoints': [{'x': x, 'y': y}]})
        await self.call('Input.dispatchTouchEvent', {'type': 'touchEnd', 'touchPoints': []})

    async def key(self, k, code, vk):
        down = {'type': 'keyDown', 'key': k, 'code': code, 'windowsVirtualKeyCode': vk}
        if len(k) == 1:
            down['text'] = k
        await self.call('Input.dispatchKeyEvent', down)
        await self.call('Input.dispatchKeyEvent', {'type': 'keyUp', 'key': k, 'code': code, 'windowsVirtualKeyCode': vk})

    async def fill(self, selector, value):
        """A field, or a list to choose from, given a value as by hand."""
        await self.ev(f"(e => {{ e.value = {json.dumps(value)};"
                      f" e.dispatchEvent(new Event(e.tagName === 'SELECT' ? 'change' : 'input', {{ bubbles: true }})); }})(document.querySelector({json.dumps(selector)}))")

    async def choose(self, selector, path):
        """A file chosen, as in the browser's own window for that."""
        doc = (await self.call('DOM.getDocument'))['result']['root']['nodeId']
        node = (await self.call('DOM.querySelector', {'nodeId': doc, 'selector': selector}))['result']['nodeId']
        await self.call('DOM.setFileInputFiles', {'files': [path], 'nodeId': node})

    async def size(self, width=1280, height=800, mobile=False):
        await self.call('Emulation.setDeviceMetricsOverride',
                        {'width': width, 'height': height, 'deviceScaleFactor': 1, 'mobile': mobile})
        await self.call('Emulation.setTouchEmulationEnabled', {'enabled': mobile, 'maxTouchPoints': 5 if mobile else 0})

    async def load(self, width=1280, height=800, theme='light', mobile=False, store=None, address=''):
        """A fresh page; what it has stored as given (None: nothing), and what
        follows piano.html in the address."""
        await self.size(width, height, mobile)
        await self.call('Page.navigate', {'url': f'{ORIGIN}/robots.txt'})
        await settle(self, 'document.readyState', 'complete')
        await self.ev(f"localStorage.clear(); localStorage.setItem('kvot-theme', {json.dumps(theme)});"
                      + (f"localStorage.setItem('piano.v1', {json.dumps(json.dumps(store))});" if store is not None else ''))
        await self.reload(address)

    async def reload(self, address=''):
        await self.call('Page.navigate', {'url': URL + address})
        # typeof, not window.PN: a top-level const is not a property of window
        await settle(self, "typeof PN !== 'undefined' && document.readyState === 'complete' && document.querySelectorAll('.pn-node').length > 10", True)
        await self.ev(SYNTH)

    async def shot(self, name):
        if not SHOTS:
            return
        os.makedirs(SHOTS, exist_ok=True)
        await asyncio.sleep(0.35)
        r = await self.call('Page.captureScreenshot', {'format': 'png'})
        with open(os.path.join(SHOTS, name), 'wb') as f:
            f.write(base64.b64decode(r['result']['data']))


async def settle(page, expr, want=True, tries=300, pause=0.05):
    """Ask the page until expr is what is wanted; the last answer it gave."""
    got = None
    for _ in range(tries):
        got = await page.ev(expr)
        if got == want:
            return got
        await asyncio.sleep(pause)
    return got


def close_at_exit(port, target_id):
    """Close the test's tab however the run ends: a tab left open goes on
    playing what the suite played into it, and keeps its page running."""
    def close():
        try:
            urllib.request.urlopen(f'http://127.0.0.1:{port}/json/close/{target_id}', timeout=5).read()
        except Exception:
            pass   # closed already
    atexit.register(close)


async def attach(port=CDP):
    ver = json.load(urllib.request.urlopen(f'http://127.0.0.1:{port}/json/version'))
    bws = await websockets.connect(ver['webSocketDebuggerUrl'], max_size=200 * 1024 * 1024)
    page = Page(bws)
    page.pumping = asyncio.create_task(page.pump())
    tid = (await page.call('Target.createTarget', {'url': 'about:blank'}))['result']['targetId']
    close_at_exit(port, tid)
    page.sid = (await page.call('Target.attachToTarget', {'targetId': tid, 'flatten': True}))['result']['sessionId']
    for m in ('Runtime.enable', 'Page.enable', 'Network.enable'):
        await page.call(m)
    await page.call('Network.setCacheDisabled', {'cacheDisabled': True})
    return bws, page


# ── A pupil at the page ──────────────────────────────────────────────────────

OPEN = {'v': 1, 'settings': {'openAll': True}}

SHOWN = "(s => { const e = document.querySelector(s); return !!e && e.checkVisibility(); })"

# The screens a phone and an iPad give a page: an iPhone 16 on its side is 852
# points wide, less the notch on both sides, and 393 high, less Safari's bar.
SCREENS = {'iPhone': (390, 664), 'iPhone SE': (375, 548), 'small Android': (360, 560), 'iPhone 16 on its side': (734, 340),
           'SE on its side': (667, 325), 'iPad': (820, 1050)}
# Which of these are shown and stand wholly inside the window (and the dialog
# or the page they are in, if that scrolls), and whether anything is wider.
FITS = """((...list) => {
  const out = list.filter(s => ![...document.querySelectorAll(s)].some(e => e.checkVisibility()) || [...document.querySelectorAll(s)].filter(e => e.checkVisibility()).some(e => {
    const b = e.getBoundingClientRect();
    return b.top < -0.5 || b.left < -0.5 || b.right > innerWidth + 0.5 || b.bottom > innerHeight + 0.5 || b.width < 1 || b.height < 1; }));
  const wide = ['html', '.pn-content', 'dialog[open]', 'dialog[open] .pn-dialog-body'].filter(s => { const e = document.querySelector(s); return e && e.scrollWidth > e.clientWidth + 1; });
  return [out, wide];
})"""
# What is said over the notes, or names a song on its page, and does not fit
# where it stands.
CUT = "[...document.querySelectorAll('#pn-prompt, #pn-sub, #pn-song-title, #pn-song-by')].filter(e => e.scrollWidth > e.clientWidth + 1).map(e => e.textContent)"
# From one line of a staff to the next, in pixels: how large its notes are.
GAP = """(s => (l => (l.length === 2 ? Math.round((l[1] - l[0]) * 10) / 10 : 0))([...document.querySelectorAll(s + ' .pn-staff > .pn-staffline')].slice(0, 2).map(e => e.getBoundingClientRect().top)))"""

# Every note of a melody in time, played at its moment inside the page:
# `skip` leaves out notes by index, `late` (ms) delays one.
PLAY_IN_TIME = """(() => {
  const i = PN.inspect().tempo, skip = %s, late = %s;
  i.midis.forEach((m, k) => { if (!skip.includes(k)) setTimeout(() => PN.test.hear(m), i.t0 + i.times[k] * 1000 - performance.now() + 15 + (late[k] || 0)); });
  return i.midis.length;
})()"""


# getUserMedia answers with a MediaStream from an AudioContext of its own (or
# refuses, as a visitor who says no), and remembers what it was asked for.
# The stream hisses at about -70 dBFS, as every real microphone does, or with
# __silent is exact zeros (its gain at 0: a microphone that gives nothing,
# until the test turns the gain up). Its track says its rate is __rate, as a
# real microphone's does, and that the browser does nothing to its sound.
MIC_STUB = """(() => {
  window.__gum = [];
  window.__refuse = false;
  window.__silent = false;
  window.__rate = 44100;
  const AC0 = window.AudioContext;
  navigator.mediaDevices.getUserMedia = async constraints => {
    if (window.__refuse) throw new DOMException('no', 'NotAllowedError');
    const ctx = new AC0({ sampleRate: 48000 });
    const dest = ctx.createMediaStreamDestination();
    const hiss = ctx.createBuffer(1, 48000, 48000);
    const d = hiss.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * 0.0005;
    const src = ctx.createBufferSource();
    src.buffer = hiss;
    src.loop = true;
    const gain = ctx.createGain();
    gain.gain.value = window.__silent ? 0 : 1;
    src.connect(gain).connect(dest);
    src.start();
    await ctx.resume();
    const track = dest.stream.getAudioTracks()[0];
    const own = track.getSettings.bind(track);
    const rate = window.__rate;
    track.getSettings = () => Object.assign(own(), { sampleRate: rate, echoCancellation: false, noiseSuppression: false, autoGainControl: false });
    window.__gum.push({ constraints, track, gain });
    return dest.stream;
  };
  return true;
})()"""


async def play_in_time(page, skip=(), late=None):
    return await page.ev(PLAY_IN_TIME % (json.dumps(list(skip)), json.dumps(late or {})))


async def next_exercise(page, i):
    """Wait until the lesson has moved past exercise i (or ended)."""
    return await settle(page, f"(g => g.view !== 'lesson' || g.run.i !== {i})(PN.inspect())", True, tries=600)


async def go_on(page, i):
    """Past exercise i, which has been answered. The page goes on by itself
    after a second, on a busy machine before a press arrives: so the button is
    pressed from inside the page, and only while exercise i is there."""
    if not await settle(page, f"""(g => g.view !== 'lesson' || g.run.i !== {i}
      || (e => e.checkVisibility() && e.click())(document.getElementById('pn-go')))(PN.inspect())""", True, tries=600):
        raise RuntimeError(f'exercise {i} does not end')


async def solve(page, wrong=0):
    """Answer the exercise on screen right (after `wrong` wrong keys), and
    wait for the next one. Returns the exercise's type."""
    g = await page.state()
    ex = g['ex']
    i = g['run']['i']
    kind = ex['type']
    if kind == 'info':
        await page.click('#pn-go')
    elif kind == 'find':
        for _ in range(wrong):
            await page.ev(f"PN.test.hear({ex['note'] + 2})")
        await page.ev(f"PN.test.hear({ex['note']})")
    elif kind == 'name':
        for m in [c for c in ex['choices'] if c != ex['note']][:wrong]:
            await page.click(f'.pn-choice[data-midi="{m}"]')
        await page.click(f'.pn-choice[data-midi="{ex["note"]}"]')
    elif kind in ('echo', 'play'):
        if kind == 'echo':
            await settle(page, 'PN.inspect().alt', 'Lyssna igen', tries=600)
        for k, m in enumerate(ex['midis']):
            if k < wrong:
                await page.ev(f"PN.test.hear({m + 1})")
            await page.ev(f"PN.test.hear({m})")
    elif kind == 'tempo':
        await page.click('#pn-go')
        await play_in_time(page)
        await settle(page, "PN.inspect().tempo.state !== 'running'", True, tries=1200)
        await page.click('#pn-go')
    await go_on(page, i)
    return kind


async def start(page, lesson):
    """A lesson begun from the path; its unit is unfolded first if need be."""
    await page.ev("(e => { if (e.offsetParent === null && !e.closest('.pn-panel').hidden) e.closest('.pn-unit').querySelector('.pn-unit-head').click(); })"
                  f"(document.querySelector('.pn-node[data-id=\"{lesson}\"]'))")
    await page.click(f'.pn-node[data-id="{lesson}"]')
    await settle(page, 'PN.inspect().view', 'lesson')


async def walk(page, lesson, until=None):
    """A lesson from its start, every answer right, to its end - or until an
    exercise for which until(ex) holds is on screen."""
    await start(page, lesson)
    for _ in range(40):
        g = await page.state()
        if g['view'] != 'lesson' or (until and until(g['ex'])):
            return g
        await solve(page)
    return await page.state()


async def finish(page):
    """Every exercise left, answered right, and the screen that ends it."""
    for _ in range(40):
        g = await page.state()
        if g['view'] != 'lesson':
            return g
        await solve(page)
    return await page.state()


# ── A run ────────────────────────────────────────────────────────────────────

def run(parts):
    """The parts named on the command line, or all of them: { name: async
    function(page) }. A part that stops is a failed check that says where."""
    names = sys.argv[1:] or list(parts)
    unknown = [n for n in names if n not in parts]
    if unknown:
        sys.exit(f'no such part: {", ".join(unknown)} (there are {", ".join(parts)})')

    async def go():
        bws, page = await attach()
        for n in names:
            page.errors, page.console, page.boxes = [], [], []
            try:
                await parts[n](page)
            except Exception as e:
                check(f'{n}: runs to its end', f'{type(e).__name__}: {e}', None)
            check(f'{n}: no errors, and no box of the browser\'s own', page.trouble(), [])
        await bws.close()

    asyncio.run(go())
    print(f'\n{len(done) - len(failures)} of {len(done)} checks passed')
    if failures:
        print('FAILED:\n  ' + '\n  '.join(failures))
        sys.exit(1)
