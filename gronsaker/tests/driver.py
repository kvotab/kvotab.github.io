"""A page of a headless Chrome, driven as a parent with a phone in one hand
would: real taps, and nothing given a length of time to happen in.

Each Page is a tab in a browser context of its own, so that what one keeps in
localStorage no other sees, and several can be at work at once. Whatever is
waited for is asked for until it is so (when), and a tap waits for its target
to be there, to stand still, and to be what the finger reaches. What is still
not so after WAIT seconds, and LOOKS looks, is an error that says what was waited
for; where many files have to come first, the seconds are counted from the last
one that came. A browser on a computer with too much to do can leave a question
unanswered for a minute, and then answers it: PATIENCE is for that.

The page's day is the one the test says: Christmas Day 2026 at a quarter past
twelve, unless it asks for another. Its clock runs FAST times as fast as the
one on the wall, and can be made to stand still (__hold in the page), so that
what the page shows only for a moment is there for as long as the test needs.

Sharing, saving and printing are stand-ins: what was given to them is in the
page's __said. No sound is ever made: the page's AudioContext writes down what it was
asked to play.

It drives Safari's engine as well, with pylab/tests/webkit.py listening where
Chrome's debugging port would be.
"""
import asyncio
import base64
import json
import os
import urllib.request

import websockets

HTTP = int(os.environ.get('GR_HTTP_PORT', '8886'))
CDP = int(os.environ.get('GR_CDP_PORT', '9386'))
ORIGIN = f'http://127.0.0.1:{HTTP}'
URL = f'{ORIGIN}/gronsaker.html'
SHOTS = os.environ.get('GR_SHOTS')
WAIT = float(os.environ.get('GR_WAIT', '30'))
LOOKS = 40
PATIENCE = 240
FAST = float(os.environ.get('GR_FAST', '4'))
SLOW = float(os.environ.get('GR_SLOW', '1'))        # a phone so many times slower; Chrome only
NOW = '2026-12-25T12:15:00'
FILES = "performance.getEntriesByType('resource').length"      # how many of a page's files have come

STAND_INS = r"""
(() => {
  const said = window.__said = { shared: [], copied: [], saved: [], printed: [], sounds: 0, toasts: [] };
  document.addEventListener('DOMContentLoaded', () => { const e = document.getElementById('gr-toast'); if (e) new MutationObserver(() => { if (!e.hidden && e.textContent) said.toasts.push(e.textContent); }).observe(e, { childList: true, characterData: true, subtree: true }); });
  try {
    Object.defineProperty(Navigator.prototype, 'share', { value: async o => { said.shared.push(o.files ? o.files.map(f => [f.name, f.type, f.size]) : [o.text]); }, configurable: true, writable: true });
    Object.defineProperty(Navigator.prototype, 'canShare', { value: () => true, configurable: true, writable: true });
    Object.defineProperty(Clipboard.prototype, 'writeText', { value: async t => { said.copied.push([t]); }, configurable: true, writable: true });
  } catch (e) { /* as it is */ }
  window.print = () => { said.printed.push([...document.querySelectorAll('#gr-paper h2')].map(e => e.textContent)); };
  const click = HTMLAnchorElement.prototype.click;
  HTMLAnchorElement.prototype.click = function () { if (this.download) { said.saved.push([this.download, this.href]); return; } click.call(this); };

  // No sound: a context that can do all the page asks of it, and does nothing.
  const quiet = () => new Proxy(function () {}, { get: (t, k) => (k === 'value' || k === 'currentTime' ? 0 : k === 'sampleRate' ? 44100 : k === 'state' ? 'running' : k === 'then' ? undefined : k === 'start' ? () => { said.sounds++; } : k === 'getChannelData' ? () => new Float32Array(4410) : k === 'resume' || k === 'suspend' || k === 'close' ? async () => {} : k === Symbol.toPrimitive ? () => 0 : quiet()), set: () => true, apply: () => quiet(), construct: () => quiet() });
  const Quiet = class { constructor() { return quiet(); } };
  try { window.AudioContext = window.webkitAudioContext = Quiet; } catch (e) { /* see below */ }
  // The stand-in for Safari's engine has put in one of its own that cannot be taken out, as silent as this: it learns the rest.
  if (window.AudioContext !== Quiet) for (const k of ['createGain', 'createOscillator', 'createBiquadFilter', 'createBufferSource']) window.AudioContext.prototype[k] = () => quiet();

  // The day. __day('2026-12-26T09:00:00') makes it another.
  const Real = Date, start = Real.now();
  let zero = new Real('NOW').getTime();
  window.__day = s => { zero = new Real(s).getTime() - (Real.now() - start); };
  // When the page was left before this: what load() says, and else a moment ago, for the clock begins afresh with every page.
  try {
    const LEFT = 'gronsaker.left', away = sessionStorage.getItem('__away');
    sessionStorage.removeItem('__away');
    if (away === 'null') localStorage.removeItem(LEFT);
    else if (away !== null || Number(localStorage.getItem(LEFT)) > zero) localStorage.setItem(LEFT, String(zero - Number(away || 0) * 60000 - 1000));
  } catch (e) { /* nothing can be kept here */ }
  const now = () => zero + (Real.now() - start);
  window.Date = class extends Real { constructor(...a) { if (a.length) super(...a); else super(now()); } static now() { return now(); } };

  // The clock. __hold(ms) makes it stand still, that much further on; what rings meanwhile is kept until __go().
  // What is to come in five seconds or more comes when the test says so, __late(): on a busy computer the strip at the
  // bottom would otherwise be gone between the look and the press. (Two milliseconds pass all the same: so the stand-in for
  // Safari's engine waits for a press to reach the page.)
  const k = window.__fast = FAST, wall = performance.now.bind(performance), later = window.setTimeout.bind(window), never = window.clearTimeout.bind(window), due = new Map(), far = new Map();
  let held = null, behind = 0;
  performance.now = () => held === null ? wall() * k - behind : held;
  window.setTimeout = (f, ms, ...a) => { if (ms >= 5000) { const id = later(() => {}, 0); far.set(id, () => f(...a)); return id; } const id = later(function ring() { if (held === null || ms < 3) f(...a); else due.set(id, ring); }, (ms || 0) / k); return id; };
  window.clearTimeout = id => { never(id); due.delete(id); far.delete(id); };
  window.__late = () => { const now = [...far.values()]; far.clear(); now.forEach(ring => ring()); };
  window.__hold = (ms = 0) => { held = performance.now() + ms; };
  window.__go = () => { if (held === null) return; behind = wall() * k - held; held = null; due.forEach((ring, id) => { due.delete(id); ring(); }); };

  // A scroll that the page asks to go gently begins some frames later, on a busy computer a good many. Until it is there
  // the page does not stand still, though it may look so. (Something may have stopped it: after two seconds it is over.)
  const glides = new Map();
  window.__gliding = () => { for (const [e, { to, at }] of glides) if (Math.abs(e.scrollTop - to) < 1.5 || wall() - at > 2000) glides.delete(e); return glides.size > 0; };
  for (const name of ['scrollTo', 'scrollBy']) {
    const plain = Element.prototype[name];
    Element.prototype[name] = function (o, ...more) {
      if (o && o.behavior === 'smooth') glides.set(this, { to: Math.max(0, Math.min((name === 'scrollBy' ? this.scrollTop : 0) + o.top, this.scrollHeight - this.clientHeight)), at: wall() });
      return plain.call(this, o, ...more);
    };
  }
})();
"""

KEYS = {'Enter': ('Enter', 13, '\r'), 'Escape': ('Escape', 27, None), 'Tab': ('Tab', 9, None), ' ': ('Space', 32, ' '),
        'ArrowLeft': ('ArrowLeft', 37, None), 'ArrowUp': ('ArrowUp', 38, None), 'ArrowRight': ('ArrowRight', 39, None), 'ArrowDown': ('ArrowDown', 40, None), 'Backspace': ('Backspace', 8, None),
        'Home': ('Home', 36, None), 'End': ('End', 35, None), 'PageUp': ('PageUp', 33, None), 'PageDown': ('PageDown', 34, None)}


class Browser:
    """The connection to Chrome, shared by all the pages."""

    def __init__(self):
        self.n = 0
        self.pending = {}
        self.pages = {}

    async def open(self):
        for _ in range(5):
            try:
                v = json.loads(urllib.request.urlopen(f'http://127.0.0.1:{CDP}/json/version', timeout=20).read())
                break
            except OSError:
                await asyncio.sleep(1)
        else:
            raise SystemExit(f'no browser answers on port {CDP}')
        self.kind = v['Browser']
        self.ws = await websockets.connect(v['webSocketDebuggerUrl'], max_size=2 ** 27, ping_interval=None)
        self.pump_task = asyncio.create_task(self.pump())
        return self

    async def pump(self):
        async for raw in self.ws:
            r = json.loads(raw)
            if 'id' in r:
                f = self.pending.pop(r['id'], None)
                if f and not f.done():
                    f.set_result(r)
                continue
            p = self.pages.get(r.get('sessionId'))
            if p:
                p.heard(r)

    def send(self, method, params=None, sid=None):
        self.n += 1
        msg = {'id': self.n, 'method': method, 'params': params or {}}
        if sid:
            msg['sessionId'] = sid
        f = asyncio.get_event_loop().create_future()
        self.pending[self.n] = f
        return f, self.ws.send(json.dumps(msg))

    async def call(self, method, params=None, sid=None, timeout=PATIENCE):
        f, sent = self.send(method, params, sid)
        await sent
        try:
            r = await asyncio.wait_for(f, timeout)
        except asyncio.TimeoutError:
            raise TimeoutError(f'the browser never answered {method} {json.dumps(params or {})[:300]}') from None
        if 'error' in r:
            raise RuntimeError(f"{method}: {r['error'].get('message')}")
        return r.get('result', {})

    async def page(self, w=390, h=664, touch=True, scale=1, now=NOW, beside=None, **more):
        """A page in a browser of its own, where nothing has been kept; or another window beside one that is there."""
        ctx = beside.ctx if beside else (await self.call('Target.createBrowserContext'))['browserContextId']
        tid = (await self.call('Target.createTarget', {'url': 'about:blank', 'browserContextId': ctx, **({} if beside else {'width': 1280, 'height': 860})}))['targetId']
        sid = (await self.call('Target.attachToTarget', {'targetId': tid, 'flatten': True}))['sessionId']
        p = Page(self, ctx, tid, sid, own=beside is None)
        self.pages[sid] = p
        for d in ('Page', 'Runtime', 'Log', 'Network'):
            await p.call(f'{d}.enable')
        await p.call('Network.setCacheDisabled', {'cacheDisabled': True})
        await p.call('Page.addScriptToEvaluateOnNewDocument', {'source': STAND_INS.replace('FAST', str(more.get('fast', FAST)), 1).replace('NOW', now, 1)})
        await p.call('Emulation.setFocusEmulationEnabled', {'enabled': True})
        if SLOW > 1:
            await p.call('Emulation.setCPUThrottlingRate', {'rate': SLOW})
        await p.dark(False)
        await p.size(w, h, touch, scale)
        return p

    async def close(self):
        self.pump_task.cancel()
        await self.ws.close()


class Page:
    def __init__(self, browser, ctx, tid, sid, own=True):
        self.browser, self.ctx, self.tid, self.sid, self.own = browser, ctx, tid, sid, own
        self.errors = []
        self.boxes = 0
        self.touch = True

    def heard(self, r):
        m = r['method']
        if m == 'Runtime.exceptionThrown':
            d = r['params']['exceptionDetails']
            self.errors.append(str(d.get('exception', {}).get('description') or d.get('text', ''))[:600])
        elif m == 'Runtime.consoleAPICalled' and r['params']['type'] == 'error':
            self.errors.append(' '.join(str(a.get('value', a.get('description', ''))) for a in r['params']['args'])[:600])
        elif m == 'Log.entryAdded' and r['params']['entry']['level'] == 'error':
            e = r['params']['entry']
            self.errors.append(f"{e['text']} {e.get('url', '')}"[:400])
        elif m == 'Page.javascriptDialogOpening':
            self.boxes += 1
            asyncio.create_task(self.call('Page.handleJavaScriptDialog', {'accept': True}))

    def call(self, method, params=None, timeout=PATIENCE):
        return self.browser.call(method, params, self.sid, timeout)

    async def close(self):
        self.browser.pages.pop(self.sid, None)
        await self.browser.call('Target.closeTarget', {'targetId': self.tid})      # (the stand-in for Safari's engine keeps it open otherwise)
        if self.own:
            await self.browser.call('Target.disposeBrowserContext', {'browserContextId': self.ctx})

    # ── the window ───────────────────────────────────────────────────────

    async def size(self, w, h, touch=True, scale=1):
        self.touch = touch
        await self.call('Emulation.setDeviceMetricsOverride', {'width': w, 'height': h, 'deviceScaleFactor': scale, 'mobile': touch})
        await self.call('Emulation.setTouchEmulationEnabled', {'enabled': touch, 'maxTouchPoints': 5 if touch else 1})

    async def dark(self, on=True):
        if self.browser.kind in ('WebKit', 'Firefox'):
            await self.call('Page.addScriptToEvaluateOnNewDocument', {'source': "try { localStorage.setItem('kvot-theme', '%s'); } catch (e) { }" % ('dark' if on else 'light')})
            return
        await self.call('Emulation.setEmulatedMedia', {'features': [{'name': 'prefers-color-scheme', 'value': 'dark' if on else 'light'}]})

    async def load(self, state=None, at='', away=0):
        """The page; with a family that has been here before if one is given:
        what of the store differs from nobody (see family()). away: so many
        minutes ago it was left, or None when that is not known."""
        await self.call('Page.navigate', {'url': f'{URL}{at}'})
        await self.ready()
        if state is not None:
            await self.ev("(s => { localStorage.setItem(GR_STORE.KEY, JSON.stringify(Object.assign(GR_STORE.fresh(), s))); })(%s)" % json.dumps(state))
            await self.ev(f"sessionStorage.setItem('__away', {json.dumps(json.dumps(away))}), 1")
            await self.reload()

    async def reload(self):
        await self.ev('window.__old = true')
        await self.call('Page.reload')
        await self.when('typeof __old === "undefined"')
        await self.ready()

    async def ready(self):
        # More than thirty scripts have to come first, and on a computer with too much to do that can take longer than WAIT.
        await self.when("typeof GR !== 'undefined' && document.readyState === 'complete' && (!document.getElementById('gr-hello').hidden || !document.getElementById('gr-home').hidden)", 'the page is ready', grows=FILES)
        await self.ev('document.fonts.ready.then(() => 1)')

    # ── asking ───────────────────────────────────────────────────────────

    async def ev(self, expr):
        r = await self.call('Runtime.evaluate', {'expression': expr, 'returnByValue': True, 'awaitPromise': True, 'userGesture': True})
        if 'exceptionDetails' in r:
            raise RuntimeError('in the page: ' + str(r['exceptionDetails'].get('exception', {}).get('description', ''))[:500] + '\n  ' + expr[:300])
        return r.get('result', {}).get('value')

    async def js(self, expr):
        v = await self.ev(f'JSON.stringify({expr})')
        return None if v is None else json.loads(v)

    async def when(self, expr, what=None, grows=None):
        """Until an expression in the page is true; what it came to. It is given up when WAIT seconds have gone and it has been
        looked at LOOKS times as well: a page that the computer gave no time stood still meanwhile, and is asked some more when
        it wakes up. grows: another expression, a number: each time that it is higher than ever before, both are counted anew.
        (A page that begins again and again gets no higher, and is given up.)"""
        clock = asyncio.get_event_loop().time
        end, looks, most, last = clock() + WAIT, 0, 0, None
        while True:
            looks += 1
            try:
                last = await self.ev(expr)
                if last:
                    return last
                if grows and (n := await self.ev(grows)) > most:
                    end, looks, most = clock() + WAIT, 0, n
            except RuntimeError as e:
                last = e
            if clock() > end and looks > LOOKS:
                raise TimeoutError(f'never so: {what or expr} (last: {last!r}; it says {await self.say()}' + (f'; no more than {most} from {grows})' if grows else ')'))
            await asyncio.sleep(0.03)

    async def text(self, sel):
        return await self.ev(f"(e => e && e.textContent.replace(/\\s+/g, ' ').trim())(document.querySelector({json.dumps(sel)}))")

    async def say(self):
        """What the page says just now: the box that is open, or its tab and question."""
        try:
            return await self.ev("typeof GR === 'undefined' ? 'nothing yet' : (d => d ? 'the box: ' + d.textContent.replace(/\\s+/g, ' ').trim().slice(0, 90) : GR.inspect().tab + ' | ' + (document.getElementById('gr-question') || { textContent: 'no question' }).textContent)(document.querySelector('dialog[open]'))")
        except RuntimeError as e:
            return str(e)[:300]

    async def count(self, sel):
        return await self.ev(f'document.querySelectorAll({json.dumps(sel)}).length')

    async def seen(self, sel):
        return await self.ev(f"(e => !!e && e.getClientRects().length > 0 && getComputedStyle(e).visibility !== 'hidden')(document.querySelector({json.dumps(sel)}))")

    # ── pressing ─────────────────────────────────────────────────────────

    async def spot(self, sel, index=0, text=None):
        # What has come to the garden is shown when nobody has pressed anything for a while and the strip has gone: whoever
        # is on the way to something else then waits for that box and shuts it, so that it never opens between the look and
        # the press. (While the page is busy, with something half written, the box does not come.)
        return await self.when(f"""(async () => {{
          const like = [...document.querySelectorAll({json.dumps(sel)})].filter(e => e.getClientRects().length && ({json.dumps(text)} === null || e.textContent.trim() === {json.dumps(text)})), thing = document.getElementById('gr-new');
          if (thing.open && !like.some(e => thing.contains(e))) {{ thing.close(); return null; }}
          if (!thing.open && GR.inspect().coming.length && !GR.busy() && document.getElementById('gr-given').hidden) return null;
          const e = like[{index}], calm = () => GR_DOM.settled() && !GR_BARS.young() && !GR_BARS.due() && !__gliding();
          if (!e || e.disabled || e.getAttribute('aria-disabled') === 'true' || !calm()) return null;
          const box = () => {{ const r = e.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; }};
          // (A line that has just come lets a press through at first, and takes it a moment later: it is waited for. One on the page lies under a box.)
          const line = at => {{ const t = document.getElementById('gr-toast'), r = t.getBoundingClientRect(); return !t.hidden && !t.contains(e) && (!e.closest('dialog[open]') || !!t.closest('dialog[open]')) && at[0] >= r.left && at[0] <= r.right && at[1] >= r.top && at[1] <= r.bottom; }};
          const reached = at => {{ const on = document.elementFromPoint(at[0], at[1]); return !!on && (on === e || e.contains(on)) && !line(at); }};
          if (!reached(box())) e.scrollIntoView({{ block: 'center', inline: 'center' }});
          // (A box that has been shut says so a moment later: two frames, and it is asked again.)
          const a = box(); for (let i = 0; i < 2; i++) await new Promise(r => requestAnimationFrame(r)); const b = box();
          return Math.abs(a[0] - b[0]) <= .5 && Math.abs(a[1] - b[1]) <= .5 && reached(b) && calm() ? JSON.stringify(b) : null;
        }})()""", f'something to press at {sel} [{index}] {text or ""}')

    async def click(self, sel, index=0, text=None):
        await self.push(*json.loads(await self.spot(sel, index, text)))

    async def push(self, x, y, until=None):
        """Down and up at a place in the window, whatever is there: a finger where there is one, else the mouse.
        until: what has to be true in the page before the finger is lifted."""
        finger = self.touch and self.browser.kind not in ('WebKit', 'Firefox')
        for down in (True, False):
            if finger:
                await self.call('Input.dispatchTouchEvent', {'type': 'touchStart' if down else 'touchEnd', 'touchPoints': [{'x': x, 'y': y}] if down else []})
            else:
                await self.call('Input.dispatchMouseEvent', {'type': 'mousePressed' if down else 'mouseReleased', 'x': x, 'y': y, 'button': 'left', 'clickCount': 1})
            if down and until:
                await self.when(until)

    async def press(self, text, sel='dialog[open] button, .gr button, .gr-given button'):
        """The button that says this."""
        await self.click(sel, 0, text)

    async def veg(self, id, where='.gr-usual, .gr-shelf'):
        """A tile, wherever it stands first: among the usual ones, or in its drawer, that is opened if it has to be."""
        sel = ', '.join(f'{w.strip()} .gr-tile[data-veg="{id}"]' for w in where.split(','))
        if not await self.ev(f"[...document.querySelectorAll({json.dumps(sel)})].some(e => e.getClientRects().length)"):
            await self.drawer(await self.ev(f"GR_STORE.veg(GR.inspect().all, {json.dumps(id)}).kind"))
        await self.click(sel)

    async def drawer(self, kind, on=True):
        """One of the drawers, pulled out or shut; and the page stands still again."""
        sel, now = f'.gr-drawer[data-kind="{kind}"]', f"document.querySelector('.gr-drawer[data-kind=\"{kind}\"]').getAttribute('aria-expanded') === '{str(on).lower()}'"
        if not await self.ev(now):
            await self.click(sel)
            await self.when(now, f'the drawer {kind}')
        await self.still()

    async def still(self):
        """Until the page has scrolled to where it was going."""
        await self.when("""!__gliding() && (async c => { const a = c.scrollTop; for (let i = 0; i < 6; i++) await new Promise(r => requestAnimationFrame(r)); return c.scrollTop === a; })(document.getElementById('gr-content'))""", 'the page stands still')

    async def key(self, name, times=1):
        code, vk, text = KEYS.get(name, (None, ord(name[0].upper()), name if len(name) == 1 else None))
        base = {'key': name, 'windowsVirtualKeyCode': vk, **({'code': code} if code else {})}
        for _ in range(times):
            await self.call('Input.dispatchKeyEvent', dict(base, type='keyDown', **({'text': text} if text else {})))
            await self.call('Input.dispatchKeyEvent', dict(base, type='keyUp'))

    async def type(self, sel, text):
        await self.click(sel)
        await self.when(f'document.activeElement === document.querySelector({json.dumps(sel)})')
        await self.ev(f'document.querySelector({json.dumps(sel)}).select()')
        await self.key('Backspace')
        await self.call('Input.insertText', {'text': text})

    async def all(self, expr='all'):
        """Something of what the page remembers: all is the state, day the day."""
        return await self.js(f'(({{ all, day, stands }}) => ({expr}))(GR.inspect())')

    # ── pictures ─────────────────────────────────────────────────────────

    async def shot(self, name, full=False):
        if not SHOTS:
            return
        os.makedirs(SHOTS, exist_ok=True)
        r = await self.call('Page.captureScreenshot', {'format': 'png', 'captureBeyondViewport': full})
        with open(os.path.join(SHOTS, name), 'wb') as f:
            f.write(base64.b64decode(r['data']))


def family(*names, goal=5, **more):
    """A family as it is kept: family('Mamma', 'Elsa', days={...}). Its members are m1, m2 and so on, all with the same goal."""
    animals = ['rav', 'bjorn', 'kanin', 'groda', 'katt', 'uggla', 'gris', 'hund', 'alg', 'far']
    return {'family': [{'id': f'm{i + 1}', 'name': n, 'animal': animals[i], 'goal': goal} for i, n in enumerate(names)], 'seen': ['valj'], **more}


def eaten(text):
    """'2026-12-24: m1 gurka tomat; m2 gurka | 2026-12-23: m1 lok' as days."""
    days = {}
    for part in text.split('|'):
        day, who = part.split(':')
        days[day.strip()] = {w.split()[0]: w.split()[1:] for w in who.split(';')}
    return days
