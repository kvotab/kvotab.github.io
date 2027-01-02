#!/usr/bin/env python3
"""gitarr.html in a real browser.

Plucked strings are made in the page by synth.js and heard in three ways: read
by the page's own frame logic on a clock of the test's (GT.test.run), played
through the real audio path in place of the microphone (GT.test.play), and
handed to the page by getUserMedia as a MediaStream after a trusted click on
Starta (MIC_STUB: why not Chrome's own fake microphone is written there).

Start a server on the repository root and headless Chrome, by default on
ports 8849 and 9349 (GT_HTTP_PORT and GT_CDP_PORT for others). Check the
ports first with lsof -nP -iTCP:<port> -sTCP:LISTEN, other sessions use
ports too:

    python3 resources/tests/serve.py 8849
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" \\
      --headless=new --remote-debugging-port=9349 --no-first-run \\
      --user-data-dir=/tmp/gttest --disable-gpu \\
      --mute-audio about:blank

    python3 gitarr/tests/test-ui.py                 # every part
    python3 gitarr/tests/test-ui.py tunings tones   # some of them

--mute-audio keeps what is played out of the speakers (the page still hears
it). The parts press the page with a real mouse and real keys, as a person
would, so sound needs no autoplay flag.

Each part has a browser context of its own, with its own window, storage and
service worker, so they run side by side: three at a time, or GT_AT_ONCE.
Nothing is given a length of time to happen in. The page is asked until the
thing is so, for up to a minute (GT_LIMIT, seconds), and a press waits for
its target to stand still and to be what the point reaches.

With GT_SHOTS=<folder> it saves screenshots. Exit status is 0 when every
check passes.
"""
import asyncio
import base64
import http.server
import json
import os
import shutil
import socket
import subprocess
import sys
import tempfile
import threading
import time
import traceback
import urllib.request

import websockets

HTTP = int(os.environ.get('GT_HTTP_PORT', '8849'))
CDP = int(os.environ.get('GT_CDP_PORT', '9349'))
ORIGIN = f'http://127.0.0.1:{HTTP}'
SHOTS = os.environ.get('GT_SHOTS')
LIMIT = float(os.environ.get('GT_LIMIT', '60'))
AT_ONCE = int(os.environ.get('GT_AT_ONCE', '3'))
HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(os.path.dirname(HERE))
SYNTH = open(os.path.join(HERE, 'synth.js'), encoding='utf-8').read()

NBH = '\u2011'       # the hyphen in "A‑strängen", which never breaks a line
MINUS = '\u2212'
DASH = '\u2013'

# What the test has in the page beside synth.js.
TOOLS = """window.T = {
  sr: 16000,
  clock: 1e6,
  /* the strings plucked, { f0, at, amp, ... }, over the faint hiss every
     microphone has; bend: [[seconds after the pluck, cents], ...] */
  signal(plucks, dur, sr) {
    const x = new Float32Array(Math.round(dur * sr)), r = GT_SYNTH.rng(3);
    for (let k = 0; k < x.length; k++) x[k] = 1e-6 * GT_SYNTH.gauss(r);
    for (const p of plucks) {
      const o = Object.assign({ at: 0.25, seed: 5 }, p);
      if (o.bend) {
        const pts = o.bend;
        o.bend = t => {
          const k = pts.findIndex(q => q[0] > t);
          if (k === 0) return pts[0][1];
          if (k < 0) return pts[pts.length - 1][1];
          const [t0, c0] = pts[k - 1], [t1, c1] = pts[k];
          return c0 + (c1 - c0) * (t - t0) / (t1 - t0);
        };
      }
      GT_SYNTH.add(x, sr, o);
    }
    return x;
  },
  /* heard by the page, `gap` ms after what it heard last */
  hear(plucks, dur, gap) {
    this.clock += gap;
    this.shown = GT.test.run(this.signal(plucks, dur, this.sr), this.sr, this.clock);
    this.clock += 1000 * dur;
    return GT.inspect();
  },
  /* the same a part at a time: begin() makes them, on(t) hears them up to t
     seconds */
  begin(plucks, dur) {
    const x = this.signal(plucks, dur, this.sr);
    this.need = GT_EAR.createEar(this.sr, { strings: null }).need;
    this.x = new Float32Array(this.need + x.length);
    this.x.set(x, this.need);
    this.end = 0;
    this.from = this.clock + 3000;
    this.clock = this.from + 1000 * dur;
  },
  on(t) {
    while ((this.end += 0.03 * this.sr) <= t * this.sr) GT.test.feed(this.x.subarray(this.end, this.end + this.need), this.sr, this.from + 1000 * this.end / this.sr);
    this.end -= 0.03 * this.sr;
    return GT.inspect();
  },
  still(ms) {
    this.clock += ms;
    GT.test.feed(new Float32Array(8192), this.sr, this.clock);
    return GT.inspect();
  },
  /* knocks on the wood; `tau`, how long each takes to die away, makes them a
     hand that brushes over it */
  knocks(times, dur, tau) {
    const x = this.signal([], dur, this.sr), r = GT_SYNTH.rng(8), die = (tau || 0.012) * this.sr;
    for (const t of times) for (let n = 0; n < 10 * die && Math.round(t * this.sr) + n < x.length; n++) x[Math.round(t * this.sr) + n] += 0.2 * GT_SYNTH.gauss(r) * Math.exp(-n / die);
    this.clock += 3000;
    GT.test.run(x, this.sr, this.clock);
    this.clock += 1000 * dur;
    return GT.inspect();
  },
  /* every sound the page starts, how each is ended, what is joined to what,
     and every context it makes */
  sounds: [],
  ends: [],
  wires: [],
  contexts: [],
  spy() {
    const node = AudioBufferSourceNode.prototype, param = AudioParam.prototype, { start, stop } = node, fade = param.setTargetAtTime, join = AudioNode.prototype.connect;
    const { sounds, ends, wires, contexts } = this;
    node.start = function (...a) {
      if (!this.loop) sounds.push({ rate: this.buffer.sampleRate, x: this.buffer.getChannelData(0).slice() });
      return start.apply(this, a);
    };
    node.stop = function (at) {
      if (!this.loop) ends.push(`over after ${Math.round(100 * (at - this.context.currentTime)) / 100} s`);
      return stop.call(this, at);
    };
    param.setTargetAtTime = function (v, at, tau) {
      ends.push(`to ${v} in ${tau} s`);
      return fade.call(this, v, at, tau);
    };
    AudioNode.prototype.connect = function (to, ...a) {
      wires.push([this, to]);
      return join.call(this, to, ...a);
    };
    const Own = window.AudioContext;
    window.AudioContext = class extends Own { constructor(o) { super(o); contexts.push(this); } };
  },
  /* every time the page shakes the phone */
  feel() {
    this.shaken = [];
    navigator.vibrate = ms => { this.shaken.push(ms); return true; };
  },
  /* the pitch of one of those sounds, as a MIDI note with decimals, by an ear of its own */
  pitch(k) {
    const { x, rate } = this.sounds[k], ear = GT_EAR.createEar(rate, { strings: null }), lead = ear.need + Math.round(0.3 * rate);
    const y = new Float32Array(lead + Math.min(x.length, rate)), r = GT_SYNTH.rng(4), got = [];
    for (let i = ear.need; i < y.length; i++) y[i] = 1e-6 * GT_SYNTH.gauss(r) + (i >= lead ? x[i - lead] : 0);
    for (let end = ear.need; end <= y.length; end += Math.round(0.03 * rate)) {
      const h = ear.hear(y.subarray(end - ear.need, end), 1000 * end / rate, null).hit;
      if (h) got.push(h.i + h.cents / 100);
    }
    return got.sort((a, b) => a - b)[got.length >> 1] || null;
  },
  /* the wires of one context, each end by its kind and what it is set to */
  way(ctx) {
    const kind = n => [n.constructor.name.replace('Node', ''), ...(n instanceof BiquadFilterNode ? [n.type, n.frequency.value] : n instanceof GainNode ? [n.gain.value] : [])].join(' ');
    return this.wires.filter(([a]) => a.context === ctx).map(([a, b]) => `${kind(a)} > ${kind(b)}`);
  },
  /* the texts an element is given from now on; said() hands them over */
  listen(id) {
    const all = [], add = list => { for (const r of list) for (const n of r.addedNodes) all.push(n.textContent); }, o = new MutationObserver(add);
    o.observe(document.getElementById(id), { childList: true });
    this.said = () => { add(o.takeRecords()); return all.splice(0); };
  },
  /* the page's clock put so many ms on, that of its frames too */
  later(ms) {
    const own = performance.now.bind(performance), frame = window.requestAnimationFrame.bind(window);
    performance.now = () => own() + ms;
    window.requestAnimationFrame = f => frame(now => f(now + ms));
  },
  /* the page's timers run this many times as fast */
  hurry(times) {
    const own = window.setTimeout;
    window.setTimeout = (f, ms, ...a) => own(f, ms / times, ...a);
  },
};"""


class Browser:
    """The connection to Chrome, shared by the parts."""

    def __init__(self, ws):
        self.ws, self.n, self.waiting, self.pages = ws, 0, {}, {}

    async def call(self, method, params=None, session=None):
        self.n += 1
        n, msg = self.n, {'id': self.n, 'method': method, 'params': params or {}}
        if session:
            msg['sessionId'] = session
        self.waiting[n] = asyncio.get_running_loop().create_future()
        await self.ws.send(json.dumps(msg))
        try:
            r = await asyncio.wait_for(self.waiting[n], 180)
        finally:
            del self.waiting[n]
        if 'error' in r:
            raise RuntimeError(f"{method}: {r['error'].get('message')}")
        return r['result']

    async def pump(self):
        async for raw in self.ws:
            r = json.loads(raw)
            page = self.pages.get(r.get('sessionId'))
            if page and r.get('method') == 'Runtime.exceptionThrown':
                d = r['params']['exceptionDetails']
                page.errors.append(str(d.get('exception', {}).get('description') or d.get('text', ''))[:300])
            if page and r.get('method') == 'Runtime.consoleAPICalled' and r['params']['type'] == 'error':
                page.errors.append(' '.join(str(a.get('value', a.get('description', ''))) for a in r['params']['args'])[:300])
            if r.get('id') in self.waiting and not self.waiting[r['id']].done():
                self.waiting[r['id']].set_result(r)


class Page:
    """One part's page, and what the part found."""

    def __init__(self, browser, part):
        self.browser, self.part = browser, part
        self.lines, self.failures, self.checks, self.errors = [], [], 0, []

    def check(self, label, got, want=True):
        self.checks += 1
        ok = got == want
        self.lines.append(f'{"ok  " if ok else "FAIL"}  {label}' + ('' if ok else f': {got!r} (expected {want!r})'))
        if not ok:
            self.failures.append(f'{self.part}: {label}')

    async def call(self, method, params=None):
        return await self.browser.call(method, params, self.session)

    async def open(self):
        b = self.browser
        self.context = (await b.call('Target.createBrowserContext', {'disposeOnDetach': True}))['browserContextId']
        target = (await b.call('Target.createTarget', {'url': 'about:blank', 'browserContextId': self.context, 'newWindow': True}))['targetId']
        self.session = (await b.call('Target.attachToTarget', {'targetId': target, 'flatten': True}))['sessionId']
        b.pages[self.session] = self
        for m in ('Runtime.enable', 'Page.enable', 'Network.enable'):
            await self.call(m)
        await self.call('Network.setCacheDisabled', {'cacheDisabled': True})
        await self.call('Emulation.setFocusEmulationEnabled', {'enabled': True})

    async def close(self):
        await self.browser.call('Target.disposeBrowserContext', {'browserContextId': self.context})

    async def js(self, expr):
        """The value of an expression (a promise is waited for)."""
        r = await self.call('Runtime.evaluate', {'expression': f'(async () => JSON.stringify(await ({expr})))()', 'returnByValue': True, 'awaitPromise': True})
        if 'exceptionDetails' in r:
            raise RuntimeError(f"{str(r['exceptionDetails'].get('exception', {}).get('description', ''))[:300]} in {expr[:200]}")
        v = r['result'].get('value')
        return json.loads(v) if v is not None else None

    async def run(self, code):
        """Statements, or an expression whose value is of no interest."""
        r = await self.call('Runtime.evaluate', {'expression': f'{code}\n;0', 'returnByValue': True})
        if 'exceptionDetails' in r:
            raise RuntimeError(f"{str(r['exceptionDetails'].get('exception', {}).get('description', ''))[:300]} in {code[:200]}")

    async def until(self, expr, want=True):
        """The expression's value once it is `want`, or what it was when the
        time was up."""
        end = time.monotonic() + LIMIT
        while True:
            got = await self.js(expr)
            if got == want or time.monotonic() > end:
                return got
            await asyncio.sleep(0.05)

    async def gt(self):
        return await self.js('GT.inspect()')

    async def frames(self, n):
        """So many frames of the page's own loop."""
        await self.js(f'new Promise(done => {{ let n = {n}; const f = () => (n-- > 0 ? requestAnimationFrame(f) : done(0)); f(); }})')

    async def spot(self, selector):
        """The middle of an element that stands still and is what a press there
        reaches, scrolled into view if it is out of it."""
        end = time.monotonic() + LIMIT
        was = None
        while True:
            got = await self.js(f"""(s => {{
              const e = document.querySelector(s);
              if (!e || !e.checkVisibility()) return 'not there';
              let r = e.getBoundingClientRect();
              const body = e.closest('.gt-dialog-body');
              if (body) {{
                const b = body.getBoundingClientRect();
                if (r.top < b.top || r.bottom > b.bottom) {{ e.scrollIntoView({{ block: 'center' }}); r = e.getBoundingClientRect(); }}
              }}
              const x = r.left + r.width / 2, y = r.top + r.height / 2, at = document.elementFromPoint(x, y);
              return at && (e === at || e.contains(at)) ? [x, y] : 'under ' + (at ? at.outerHTML.slice(0, 80) : 'nothing');
            }})({json.dumps(selector)})""")
            if isinstance(got, list) and got == was:
                return got
            if time.monotonic() > end:
                raise RuntimeError(f'{selector}: {got}')
            was = got
            await self.frames(2)

    async def press(self, x, y):
        for kind in ('mousePressed', 'mouseReleased'):
            await self.call('Input.dispatchMouseEvent', {'type': kind, 'x': x, 'y': y, 'button': 'left', 'clickCount': 1})

    async def click(self, selector):
        """A real click, with the mouse: unlike element.click(), it counts as
        the tap after which a browser lets a page use sound."""
        await self.press(*await self.spot(selector))

    async def key(self, k, modifiers=0, held=0):
        """A real key; modifiers: 1 Alt, 2 Ctrl, 4 Command; held: so many
        times over, as the keyboard repeats it."""
        code, vk, text = {'Enter': ('Enter', 13, '\r'), ' ': ('Space', 32, ' ')}.get(k) \
            or ((f'Digit{k}', ord(k), k) if k.isdigit() else (f'Key{k.upper()}', ord(k.upper()), k))
        o = {'key': k, 'code': code, 'windowsVirtualKeyCode': vk, 'modifiers': modifiers}
        for n in range(1 + held):
            await self.call('Input.dispatchKeyEvent', dict(o, type='rawKeyDown') if modifiers else dict(o, type='keyDown', text=text, autoRepeat=n > 0))
        await self.call('Input.dispatchKeyEvent', dict(o, type='keyUp'))

    async def load(self, width=1400, height=900, theme='light', mobile=False, settings=None, stored=None, origin=ORIGIN):
        """The page anew, its storage as given: `settings`, or `stored` for
        the very text."""
        await self.call('Emulation.setDeviceMetricsOverride', {'width': width, 'height': height, 'deviceScaleFactor': 1, 'mobile': mobile})
        await self.call('Emulation.setTouchEmulationEnabled', {'enabled': mobile, 'maxTouchPoints': 5 if mobile else 1})
        await self.call('Page.navigate', {'url': f'{origin}/robots.txt'})
        await self.until("location.pathname === '/robots.txt' && document.readyState === 'complete'")
        if stored is None and settings is not None:
            stored = json.dumps(settings)
        await self.run(f"localStorage.clear(); localStorage.setItem('kvot-theme', {json.dumps(theme)});"
                       + (f"localStorage.setItem('gitarr.settings', {json.dumps(stored)});" if stored is not None else ''))
        await self.again(origin)

    async def again(self, origin=ORIGIN, path='/gitarr.html'):
        """The page anew with its storage as it is."""
        await self.call('Page.navigate', {'url': f'{origin}{path}'})
        ready = await self.until(f"location.pathname === {json.dumps(path)} && document.readyState === 'complete' && typeof GT !== 'undefined'"
                                 " && document.querySelectorAll('.gt-key, .gt-note').length >= 6 && document.fonts.status === 'loaded'")
        if ready is not True:
            raise RuntimeError(f'{origin}{path} did not come up')
        await self.run(SYNTH)
        await self.run(TOOLS)

    async def hear(self, plucks, dur=1.2, gap=3000):
        """Strings heard by the page's own logic; GT.inspect() after them."""
        return await self.js(f'T.hear({json.dumps(plucks)}, {dur}, {gap})')

    async def pluck(self, i, cents=0, **o):
        """String i of the standard tuning, so many cents out."""
        return await self.hear([dict(o, f0=freq(STANDARD[i], cents))])

    async def shot(self, name):
        if not SHOTS:
            return
        os.makedirs(SHOTS, exist_ok=True)
        await self.frames(20)
        r = await self.call('Page.captureScreenshot', {'format': 'png'})
        with open(os.path.join(SHOTS, name), 'wb') as f:
            f.write(base64.b64decode(r['data']))


STANDARD = [40, 45, 50, 55, 59, 64]
NAMES = ['låga E', 'A', 'D', 'G', 'B', 'höga E']
ORDINAL = ['6:e', '5:e', '4:e', '3:e', '2:a', '1:a']


def freq(midi, cents=0, a4=440):
    return a4 * 2 ** ((midi - 69 + cents / 100) / 12)


def the(name):
    return f'{name}{NBH}strängen'


def capital(text):
    return text[0].upper() + text[1:]


def plain(text):
    """Text with the no-break spaces of Swedish numbers as plain ones."""
    return (text or '').replace('\u00a0', ' ').replace('\u202f', ' ')


START = 'Tryck på Starta och tillåt mikrofonen.'
ANY = 'Slå an en sträng i taget och låt den klinga.'
LOW, HIGH = f'För lågt {DASH} spänn strängen.', f'För högt {DASH} släpp efter.'
FAR_LOW, FAR_HIGH = f'Mycket för lågt {DASH} spänn strängen.', f'Mycket för högt {DASH} släpp efter.'
NEAR_LOW, NEAR_HIGH = f'Lite för lågt {DASH} spänn lite till.', f'Lite för högt {DASH} släpp efter lite.'
TURN_LITTLE = 'Vrid lite i taget åt pilens håll.'
UNDER = 'Gå strax under tonen och spänn upp till den.'
SURE = 'Fel sträng? Tryck på rätt skruv i bilden.'
REFUSED = 'Sidan fick inte använda mikrofonen. Tillåt mikrofonen för den här sidan i webbläsarens inställningar och tryck på Starta igen.'
# what the keyboard stands on
STANDS = "(e => (e === document.body ? 'nothing' : e.id || e.getAttribute('data-on-click') + ' ' + e.getAttribute('data-by')))(document.activeElement)"

# ── What is wrong with the picture on the screen ─────────────────────────────

# Everything the page shows is on the screen, nothing scrolls, nothing lies over
# a key or a note, no words are cut off or run into the buttons.
PICTURE = """(() => {
  const out = [], q = s => document.querySelector(s), shown = e => !!e && e.checkVisibility() && e.getBoundingClientRect().width !== 1;   // (1: for a screen reader only)
  const box = e => e.getBoundingClientRect(), on = b => b.top >= -0.5 && b.left >= -0.5 && b.bottom <= innerHeight + 0.5 && b.right <= innerWidth + 0.5;
  const c = q('.gt-content'), root = document.documentElement;
  if (c.scrollHeight > c.clientHeight) out.push(`scrolls ${c.scrollHeight - c.clientHeight} px`);
  if (c.scrollWidth > c.clientWidth || root.scrollWidth > root.clientWidth) out.push('scrolls sideways');
  for (const s of ['#gt-guitar', '.gt-tuning', '#gt-what', '#gt-cents', '#gt-meter', '#gt-msg', '#gt-hint', '#gt-start', '#gt-tone', '#gt-modes', '#gt-done', '.gt-title', '.gt-top-end']) {
    const e = q(s);
    if (!shown(e)) continue;
    if (!on(box(e))) out.push(`${s} is not all on the screen`);
    if (s !== '#gt-guitar' && e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).display !== 'inline') out.push(`${s} is cut off`);
  }
  for (const s of ['#gt-guitar', '.gt-tuning', '#gt-meter', '#gt-msg', '#gt-start', '#gt-tone']) if (!shown(q(s))) out.push(`${s} is not shown`);
  for (const k of document.querySelectorAll('.gt-key, .gt-note')) {
    const f = box(k.querySelector('.gt-key-face, .gt-note-face')), h = box(k.querySelector('.gt-key-hit, .gt-note-face')), name = k.getAttribute('aria-label');
    if (!on(f)) out.push(`${name} is not all on the screen`);
    const at = document.elementFromPoint((f.left + f.right) / 2, (f.top + f.bottom) / 2);
    if (!at || at.closest('.gt-key, .gt-note') !== k) out.push(`${name} is covered`);
    if (Math.min(h.width, h.height) < 29.5) out.push(`${name} is ${Math.round(Math.min(h.width, h.height))} px`);
  }
  const words = Math.max(box(q('#gt-msg')).bottom, shown(q('#gt-hint')) ? box(q('#gt-hint')).bottom : 0);
  if (words > box(q('.gt-controls')).top + 0.5) out.push(`the words run ${Math.round(words - box(q('.gt-controls')).top)} px into the buttons`);
  if (box(q('#gt-readout, .gt-readout')).bottom > box(q('#gt-meter')).top + 0.5) out.push('the readout runs into the meter');
  const over = (a, b) => [Math.min(a.right, b.right) - Math.max(a.left, b.left), Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top)].map(Math.round);
  const tuning = box(q('.gt-tuning')), faces = [...document.querySelectorAll('.gt-key-face, .gt-note-face')];
  for (const e of [...faces, ...[...document.querySelectorAll('.gt-last')].filter(l => l.textContent)]) {
    const [x, y] = over(box(e), tuning), name = e.textContent || e.closest('g').getAttribute('aria-label');
    if (x > 2 && y > 2) out.push(`the tuning lies ${x} x ${y} px over ${name}`);
    if (!e.matches('.gt-last')) continue;
    if (!on(box(e))) out.push(`${name} is not all on the screen`);
    for (const f of [...faces, ...document.querySelectorAll('.gt-head-face')]) {
      const [w, h] = over(box(e), box(f));
      if (w > 0 && h > 0) out.push(`${name} lies ${w} x ${h} px over ${f.matches('.gt-key-face') ? f.closest('g').getAttribute('aria-label') : 'the headstock'}`);
    }
  }
  return out;
})()"""

CHROME = """(() => {
  const shown = s => { const e = document.querySelector(s); return !!e && e.checkVisibility(); };
  return { header: shown('body > header'), footer: shown('body > footer'), brand: shown('.gt-brand'), theme: shown('.gt-top-end > .theme-toggle'),
           help: shown('[data-on-click="gt:help"]'), settings: shown('[data-on-click="gt:settings"]'), howto: shown('.gt-howto'), words: shown('.gt-tone-label') };
})()"""

# The headstock as drawn: where keys, posts and strings are.
HEAD = """(() => {
  const all = s => [...document.querySelectorAll(s)], box = e => e.getBoundingClientRect();
  const posts = all('.gt-post').map(p => p.transform.baseVal[0].matrix.e);
  const strings = all('.gt-string').map(s => { const l = s.querySelector(':scope > line'); return [+l.getAttribute('x1'), +l.getAttribute('x2')]; });
  const left = GT.inspect().keys.map(k => k.left), ys = GT.inspect().keys.map(k => k.y);
  const g = document.querySelector('.gt-head .gt-logo'), logo = box(g), head = box(document.querySelector('.gt-head-face')), bushes = all('.gt-postbody').map(box);
  const face = box(g.querySelector('polygon')), room = all('.gt-key-hit').map(box);
  return {
    logoAt: Math.round(((logo.left + logo.right) / 2 - head.left) / head.width * 100),
    crowded: room.filter((a, i) => room.some((b, k) => k > i && Math.min(a.right, b.right) - Math.max(a.left, b.left) > 1 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 1)).length,
    left, down: ys.map((y, i) => (i ? Math.sign(y - ys[i - 1]) : 0)),
    inside: strings.map(([a, b], i) => (left[i] ? b > posts[i] : b < posts[i])),       // wound on the side toward the middle
    straight: strings.every(([a, b]) => Math.abs(a - b) < 3),
    logo: logo.left > head.left && logo.right < head.right && logo.top > head.top && bushes.every(b => b.top > logo.bottom || b.right < logo.left || b.left > logo.right),
    face: [Math.round((face.left - logo.left) / logo.width * 100), Math.round(face.width / logo.width * 100)],
  };
})()"""


# The arrows as they are drawn: the key's points up or down, its stroke before
# the key on the side toward the headstock and the dashes behind it on the
# other; the post's runs clockwise or not; each has its head at the end of its
# line; both are animated that way, and no other key or post moves.
ARROWS = """(() => {
  const key = document.querySelector('.gt-key.is-turn'), post = document.querySelector('.gt-post.is-turn');
  if (!key || !post) return null;
  const mid = e => { const b = e.getBoundingClientRect(); return (b.top + b.bottom) / 2; };
  const points = (of, s) => of.querySelector(s).getAttribute('d').match(/-?[\\d.]+/g).map(Number), p = points(post, '.gt-spin-line');
  const ends = (of, line, head) => { const l = points(of, line), h = points(of, head), far = k => Math.hypot(l[k] - h[0], l[k + 1] - h[1]); return far(l.length - 2) < 4 && far(0) > 10; };
  let turn = 0;
  for (let k = 0; k + 3 < p.length; k += 2) turn += p[k] * p[k + 3] - p[k + 2] * p[k + 1];
  const moves = s => getComputedStyle(document.querySelector(s)).animationName;
  const across = e => { const b = e.getBoundingClientRect(); return (b.left + b.right) / 2; }, face = across(key.querySelector('.gt-key-face')), middle = across(document.querySelector('.gt-head-face'));
  const side = s => ((across(key.querySelector(s)) > face) === (middle > face) ? 'toward the head' : 'away from it');
  return { line: side('.gt-turn-line'), dashes: side('.gt-turn-back'), front: mid(key.querySelector('.gt-turn-head')) < mid(key.querySelector('.gt-key-face')) ? 'up' : 'down', post: turn > 0 ? 'cw' : 'ccw',
           heads: [ends(key, '.gt-turn-line', '.gt-turn-head'), ends(post, '.gt-spin-line', '.gt-spin-head')],
           roll: moves('.gt-key.is-turn .gt-roll-inner'), spin: moves('.gt-post.is-turn .gt-spin-inner'),
           moving: [...document.querySelectorAll('.gt-spin, .gt-roll')].filter(e => getComputedStyle(e).display !== 'none').map(e => `${e.getAttribute('class').slice(3)} ${e.closest('[data-i]').getAttribute('data-i')}`) };
})()"""


# What tells how far out the string on screen is, by the names its colours have
# in the style sheet.
COLOURS = """(() => {
  const probe = document.createElement('i'), names = {}, root = getComputedStyle(document.body);
  document.body.append(probe);
  for (const n of ['arrow', 'arrow-near', 'green', 'picked', 'off', 'near', 'ok']) {
    probe.style.color = root.getPropertyValue(`--gt-${n}`);
    names[getComputedStyle(probe).color] = n;
  }
  probe.remove();
  const of = (s, p) => { const e = document.querySelector(s), v = e ? getComputedStyle(e).getPropertyValue(p) : 'none there'; return names[v] || v; };
  return { halo: of('.gt-key.is-active .gt-key-halo', 'fill'), ring: of('.gt-key.is-active .gt-key-ring', 'stroke'), face: of('.gt-key.is-active .gt-key-face', 'fill'),
           arrow: ['.gt-turn-line:stroke', '.gt-turn-back:stroke', '.gt-turn-head:fill'].map(k => of(`.gt-key.is-turn ${k.split(':')[0]}`, k.split(':')[1])),
           spin: [of('.gt-post.is-turn .gt-spin-line', 'stroke'), of('.gt-post.is-turn .gt-spin-head', 'fill')],
           mark: of('#gt-mark', 'background-color'), words: of('#gt-msg', 'color') };
})()"""
CHROME_FACE, GREEN_FACE, NO_RING = 'url("#gt-chrome")', 'url("#gt-chrome-ok")', 'rgba(0, 0, 0, 0)'


def coloured(drawing, words, face=CHROME_FACE, ring=NO_RING, arrows=True):
    return {'halo': drawing, 'ring': ring, 'face': face, 'arrow': [drawing if arrows else 'none there'] * 3, 'spin': [drawing if arrows else 'none there'] * 2, 'mark': words, 'words': words}


async def look(page):
    """The page as it comes up, and the headstock as it is drawn."""
    check = page.check
    await page.load()
    st = await page.js(CHROME)
    check('desktop: the site\'s header and footer are shown, the bar has no brand of its own', [st['header'], st['footer'], st['brand']], [True, True, False])
    check('desktop: the picture is whole and nothing scrolls', await page.js(PICTURE), [])
    check('desktop: how to do it stands in the panel, and the tone\'s button has words', [st['howto'], st['words']], [True, True])
    steps = await page.js(STEPS)
    check('…in four steps, the third of them the key to turn', [len(steps), steps[2:3]], [4, ['Skruven som lyser är strängens. Vrid lite i taget åt pilens håll och slå an igen.']])
    g = await page.gt()
    check('Starta to press, nothing heard, any string', [g['running'], g['wanted'], g['msg'], g['hint'], g['what'], g['cents'], g['meter']],
          [False, None, START, '', 'Ingen sträng än', '', 'idle'])
    check('six keys, lettered E A D G B E from the low string', g['letters'], list('EADGBE'))
    names = await page.js("[...document.querySelectorAll('.gt-key')].map(k => k.getAttribute('aria-label'))")
    check('each key is called by its string and its number', names, [f'{capital(the(n))}, {o} strängen' for n, o in zip(NAMES, ORDINAL)])
    check('…and the picture by what it shows', await page.js("document.getElementById('gt-guitar').getAttribute('aria-label')"),
          'Gitarrhuvudet framifrån, med en stämskruv för varje sträng')
    tuning = await page.js("['gt-tuning-name', 'gt-tuning-notes', 'gt-tuning-more'].map(i => document.getElementById(i).textContent)")
    check('the tuning stands beside the headstock', tuning, ['Standard', 'E A D G B E', ''])
    check('…and no banner over the neck', await page.js("document.getElementById('gt-done').checkVisibility()"), False)
    pressed = await page.js("['gt-auto', 'gt-order', 'gt-tone'].map(i => document.getElementById(i).getAttribute('aria-pressed'))")
    check('Auto is on, In order and the tone are not', pressed, ['true', 'false', 'false'])
    icons = await page.js("[...document.querySelectorAll('.gt-iconbtn')].map(b => [!!b.querySelector('svg'), b.textContent.trim(), !!b.getAttribute('aria-label')])")
    check('the icons are drawn, with the crosses that close the dialogs, and each has a name', icons, [[True, '', True]] * 5)

    # kvot ab's logo cut small into the headstock: the site's own mark, a cut
    # per face, the letters kv/ot, rims drawn by the carving filter; gold laid
    # in what the header draws in its light colour (class stTop: the mark's
    # top face and the letters), bare wood in two shades on the other faces.
    logo = await page.js("""(() => {
      const g = document.querySelector('.gt-head .gt-logo');
      if (!g) return null;
      const box = g.getBoundingClientRect(), head = document.querySelector('.gt-head-face').getBoundingClientRect();
      const top = Math.min(...[...document.querySelectorAll('.gt-postbody')].map(p => p.getBoundingClientRect().top));
      const header = new DOMParser().parseFromString(KVOT_ICONS.LOGO_SVG, 'image/svg+xml');
      const theirs = sel => [...header.querySelectorAll(sel)];
      const floors = sel => [...g.querySelectorAll(':scope > g:first-child > ' + sel)];
      const gilded = sel => floors(sel).map((e, i) => (e.getAttribute('fill') === 'url(#gt-gold)') === (theirs(sel)[i].getAttribute('class') === 'stTop'));
      return {
        faces: floors('polygon').map((p, i) => p.getAttribute('points') === theirs('polygon')[i].getAttribute('points')),
        tones: new Set(floors('polygon').map(p => p.getAttribute('fill'))).size,
        letters: floors('path').length,
        gilded: [...gilded('polygon'), ...gilded('path')].every(Boolean),
        goldParts: g.querySelectorAll('[fill="url(#gt-gold)"]').length,
        stops: document.querySelectorAll('#gt-gold stop').length,
        rims: [...g.querySelectorAll('[filter]')].map(r => r.getAttribute('filter')),
        centred: Math.abs((box.left + box.right) / 2 - (head.left + head.right) / 2) < 3,
        small: box.width / head.width < 0.45,
        low: ((box.top + box.bottom) / 2 - head.top) / (top - head.top),
        painted: document.querySelectorAll('.gt-head text').length,
      };
    })()""")
    check('the headstock carries the site\'s logo, carved: three faces in their own cuts, the letters kv/ot, every cut with its rims',
          logo and [logo['faces'], logo['tones'], logo['letters'], logo['rims']], [[True, True, True], 3, 4, ['url(#gt-carve)'] * 4])
    check('…gold in the top face and the letters (the header\'s light colour), wood on the other two faces',
          logo and [logo['gilded'], logo['goldParts'], logo['stops'] >= 3], [True, 5, True])
    check('…small, centred, a little below the middle of the space over the posts, and no painted name',
          logo and [logo['small'], logo['centred'], 0.5 < logo['low'] < 0.75, logo['painted']], [True, True, True, 0])
    await page.shot('desk-idle.png')

    # the four heads: three a side or six in a row, right- or left-handed
    face = (await page.js(HEAD))['face']
    for head, lefty, left, down in (('3+3', False, [1, 1, 1, 0, 0, 0], [0, -1, -1, 0, 1, 1]), ('3+3', True, [0, 0, 0, 1, 1, 1], [0, -1, -1, 0, 1, 1]),
                                    ('6', False, [1] * 6, [0] + [-1] * 5), ('6', True, [0] * 6, [0] + [-1] * 5)):
        name = f'{"three a side" if head == "3+3" else "six in a row"}, {"left" if lefty else "right"}-handed'
        await page.load(settings={'head': head, 'lefty': lefty})
        h = await page.js(HEAD)
        check(f'{name}: the keys on their sides, the lowest string\'s nearest the nut', [h['left'], h['down']], [[bool(v) for v in left], down])
        check(f'{name}: each string is wound on the inside of its post', h['inside'], [True] * 6)
        check(f'{name}: the logo lies on the head, clear of the posts, and reads the right way round', [h['logo'], h['face']], [True, face])
        check(f'{name}: no key reaches into the room a finger has on another', h['crowded'], 0)
        if lefty:
            check(f'{name}: the logo is where the right-handed head has it, seen in a mirror', abs(h['logoAt'] - (100 - logo_at)) <= 1, True)
        logo_at = h['logoAt']
        check(f'{name}: the picture is whole', await page.js(PICTURE), [])
        if head == '6':
            check(f'{name}: the strings run straight from the nut to the posts', h['straight'], True)

    await page.call('Emulation.setEmulatedMedia', {'features': [{'name': 'prefers-reduced-motion', 'value': 'reduce'}]})
    await page.load()
    await page.pluck(4, -30)
    still = """['.gt-key.is-active .gt-turn-march', '.gt-key.is-active .gt-roll-inner', '.gt-post.is-turn .gt-spin-inner', '.gt-string.is-live .gt-string-neck']
      .map(s => getComputedStyle(document.querySelector(s)).animationName)"""
    check('reduced motion: the arrows and the string stand still', await page.js(still), ['none'] * 4)
    await page.call('Emulation.setEmulatedMedia', {'features': []})
    check('…and otherwise move', await page.js(still), ['gt-march', 'gt-roll-down', 'gt-spin-cw', 'gt-tremble'])
    await page.load(theme='dark')
    check('dark: the browser draws its own widgets dark too', await page.js('getComputedStyle(document.documentElement).colorScheme'), 'dark')
    await page.pluck(5, 30)
    await page.shot('desk-dark.png')


async def tune(page):
    """Every string flat and sharp, and what the page says to each reading."""
    check = page.check
    letter = "document.getElementById('gt-mark-note').textContent"      # on the meter's mark
    await page.load()
    await page.run('T.feel()')
    for i in range(6):
        for cents in (-25, 25):
            g = await page.pluck(i, cents, seed=i + 3)
            left, flat = i < 3, cents < 0
            way = {'front': 'up' if left == flat else 'down', 'post': 'ccw' if left == flat else 'cw', 'side': 'left' if left else 'right'}
            hz = f'{freq(STANDARD[i], cents):.1f}'.replace('.', ',')
            got = [g['active'], g['turn'], g['msg'], g['hint'], g['cents'], g['meter'], abs(g['mark'] - cents) < 0.5, await page.js(letter), g['what']]
            check(f'{NAMES[i]} {cents:+d} cents: its key, the front rolls {way["front"]}, the post turns {way["post"]}, {hz} Hz', got,
                  [i, way, LOW if flat else HIGH, TURN_LITTLE if flat else UNDER, f'{MINUS if flat else "+"}25 cent', 'off', True, 'EADGBE'[i],
                   f'{"EADGBE"[i]} {ORDINAL[i]} strängen {hz} Hz'])
            check('…and the arrows are drawn so', await page.js(ARROWS), {'line': 'toward the head', 'dashes': 'away from it', 'front': way['front'], 'post': way['post'], 'heads': [True, True],
                                                                    'roll': f'gt-roll-{way["front"]}', 'spin': f'gt-spin-{way["post"]}', 'moving': [f'spin {i}', f'roll {i}']})
    check('what each string last read stands beside its key, but for the one on screen', g['last'], ['+25'] * 5 + [''])
    gaps = await page.js("""[...document.querySelectorAll('.gt-last')].filter(l => l.textContent).map((l, i) => {
      const a = l.getBoundingClientRect(), b = document.querySelector(`.gt-key[data-i="${i}"] .gt-key-face`).getBoundingClientRect();
      return Math.max(a.left - b.right, b.left - a.right) / b.width;
    })""")
    check('…less than half a key from it, and clear of it', [len(gaps), all(0 < v < 0.5 for v in gaps)], [5, True])
    lit = """(() => {
      const colour = c => { const e = document.createElement('i'); e.style.color = getComputedStyle(document.body).getPropertyValue(c); document.body.append(e); const v = getComputedStyle(e).color; e.remove(); return v; };
      const names = { [colour('--gt-arrow')]: 'orange', [colour('--gt-arrow-near')]: 'yellow', [colour('--gt-green')]: 'green', [colour('--gt-picked')]: 'pale', 'rgba(0, 0, 0, 0)': '' };
      return [...document.querySelectorAll('.gt-string-glow')].map(g => names[getComputedStyle(g).stroke]);
    })()"""
    check('its string is lit, and no other', await page.until(lit, [''] * 5 + ['orange']), [''] * 5 + ['orange'])
    check('…its key and the arrows are orange, the mark and the words red', await page.until(COLOURS, coloured('arrow', 'off')), coloured('arrow', 'off'))
    check('a key\'s name for a screen reader has its last reading', await page.js("document.querySelector('.gt-key[data-i=\"1\"]').getAttribute('aria-label')"),
          f'{the("A")}, 5:e strängen, senast +25 cent')
    speed = "document.getElementById('gt-guitar').style.getPropertyValue('--gt-speed')"
    check('the arrows move at their middle speed', await page.js(speed), '0.8s')
    await page.shot('desk-sharp.png')

    g = await page.pluck(2, -9)
    check('D 9 cents flat: near, a little more, and slower arrows', [g['meter'], g['msg'], g['hint'], g['turn'] and g['turn']['front'], await page.js(speed)],
          ['near', NEAR_LOW, '', 'up', '1.25s'])
    check('…its string is yellow', await page.until(lit, ['', '', 'yellow', '', '', '']), ['', '', 'yellow', '', '', ''])
    check('…and so are its key and the arrows, the mark and the words', await page.until(COLOURS, coloured('arrow-near', 'near')), coloured('arrow-near', 'near'))
    g = await page.pluck(3, 11)
    check('G 11 cents sharp: near, a little less, and from below', [g['meter'], g['msg'], g['hint']], ['near', NEAR_HIGH, UNDER])
    g = await page.pluck(1, -80)
    check('A 80 cents flat: far out, the mark at the end of the scale, faster arrows', [g['msg'], g['hint'], g['mark'], await page.js(speed)], [FAR_LOW, TURN_LITTLE, -50, '0.55s'])
    states = "[...document.querySelectorAll('.gt-last')].map(l => l.getAttribute('data-state'))"
    check('the readings beside the keys have their colours', [g['last'], await page.js(states)], [['+25', '', f'{MINUS}9', '+11', '+25', '+25'], ['off', 'off', 'near', 'near', 'off', 'off']])
    g = await page.pluck(1, 120)
    check('A 120 cents sharp: far out, and is it the right string?', [g['active'], g['msg'], g['hint'], g['mark']], [1, FAR_HIGH, SURE, 50])
    shown = "[...document.querySelectorAll('.gt-key-check')].map(c => getComputedStyle(c).display !== 'none')"
    check('no tick on any key yet', await page.js(shown), [False] * 6)
    g = await page.pluck(1, 2)
    check('A 2 cents sharp: in tune, green, no way to turn, its key ticked, the rest named',
          [g['meter'], g['msg'], g['msgState'], g['hint'], g['turn'], g['tuned']],
          ['ok', f'{the("A")} är stämd!', 'ok', 'Kvar: låga E, D, G, B och höga E.', None, [False, True, False, False, False, False]])
    check('…and only its tick is shown, with a pulse round the key', [await page.js(shown), await page.js("[...document.querySelectorAll('.gt-key')].map(k => k.classList.contains('is-pulse'))")],
          [[i == 1 for i in range(6)]] * 2)
    check('…its string is green', await page.until(lit, ['', 'green', '', '', '', '']), ['', 'green', '', '', '', ''])
    green = coloured('green', 'ok', GREEN_FACE, 'green', arrows=False)
    check('…and so are its key, the mark and the words', await page.until(COLOURS, green), green)
    check('…its key\'s name says so', await page.js("document.querySelector('.gt-key[data-i=\"1\"]').getAttribute('aria-label')"), f'{the("A")}, 5:e strängen, stämd')
    check('…and the phone does not shake: that is for who asks for it', await page.js('T.shaken'), [])
    # computed display, not checkVisibility(): Chrome calls a display:none SVG group visible
    arrows = "[...document.querySelectorAll('.gt-turn, .gt-spin')].filter(e => getComputedStyle(e).display !== 'none').length"
    check('…and no arrow is on screen', await page.js(arrows), 0)
    await page.shot('desk-in-tune.png')

    # the string goes quiet: dimmed, then gone
    quiet = "[getComputedStyle(document.getElementById('gt-what')).opacity < 1, getComputedStyle(document.querySelector('.gt-key[data-i=\"1\"] .gt-key-halo')).opacity < 0.5, getComputedStyle(document.querySelectorAll('.gt-string-glow')[1]).opacity < 0.3]"
    trembles = "document.querySelectorAll('.gt-string.is-live').length"
    check('while it sounds it is shown bright, and trembles', [await page.js(quiet), await page.js(trembles)], [[False] * 3, 1])
    g = await page.js('T.still(600)')
    check('silent for 0.6 s: still shown, dimmed, and the string at rest', [g['active'], g['snap']['live'], await page.js(quiet), await page.js(trembles)], [1, False, [True] * 3, 0])
    g = await page.js('T.still(1400)')
    check('silent for 2 s: the next string is asked for, and the A keeps its tick and its number',
          [g['active'], g['msg'], g['hint'], (await page.js(quiet))[0], g['tuned'][1], g['last'][1]], [None, ANY, '', False, True, '+2'])
    inks = COLOURS.replace('return { halo', 'return [...document.querySelectorAll(".gt-last")].map(l => names[getComputedStyle(l).fill]); return { halo')
    check('…in green, as the others are in red and yellow', [g['last'], await page.js(inks)], [['+25', '+2', f'{MINUS}9', '+11', '+25', '+25'], ['off', 'ok', 'near', 'near', 'off', 'off']])

    # the trace: a string wound up as it rings, the newest on top
    await page.hear([{'f0': freq(55), 'bend': [[0, -40], [0.8, -40], [2.2, 0]], 'tau1': 3}], 3.2)
    trace = await page.js("""(() => {
      const c = document.getElementById('gt-trace'), d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data, out = {};
      const p = document.createElement('canvas').getContext('2d', { willReadFrequently: true }), cs = getComputedStyle(document.getElementById('gt-meter'));
      for (const name of ['off', 'near', 'ok']) {
        p.fillStyle = cs.getPropertyValue('--gt-' + name);
        p.fillRect(0, 0, 1, 1);
        const q = p.getImageData(0, 0, 1, 1).data;
        let n = 0, xs = 0, ys = 0;
        for (let k = 0; k < d.length; k += 4) {
          if (d[k + 3] > 100 && Math.abs(d[k] - q[0]) + Math.abs(d[k + 1] - q[1]) + Math.abs(d[k + 2] - q[2]) < 24) { n++; xs += k / 4 % c.width; ys += Math.floor(k / 4 / c.width); }
        }
        out[name] = [n > 30, xs / n / c.width, ys / n / c.height];
      }
      return out;
    })()""")
    check('a G wound up from 40 cents flat leaves its trace: red at the left and lowest, then yellow, green in the middle and on top',
          [trace[k][0] for k in ('off', 'near', 'ok')] + [trace['off'][1] < trace['near'][1] < trace['ok'][1], abs(trace['ok'][1] - 0.5) < 0.05,
                                                         trace['off'][2] > trace['near'][2] > trace['ok'][2]], [True] * 6)
    await page.shot('desk-trace.png')
    was = await page.js("getComputedStyle(document.getElementById('gt-meter')).getPropertyValue('--gt-off')")
    await page.click('body > footer .theme-toggle')
    await page.hear([{'f0': freq(55, -40)}], 1)
    repainted = await page.js(f"""(() => {{
      const c = document.getElementById('gt-trace'), d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data, p = document.createElement('canvas').getContext('2d', {{ willReadFrequently: true }});
      const like = colour => {{
        p.fillStyle = colour;
        p.fillRect(0, 0, 1, 1);
        const q = p.getImageData(0, 0, 1, 1).data;
        let n = 0;
        for (let k = 0; k < d.length; k += 4) if (d[k + 3] > 150 && Math.abs(d[k] - q[0]) + Math.abs(d[k + 1] - q[1]) + Math.abs(d[k + 2] - q[2]) < 24) n++;
        return n;
      }};
      return [document.documentElement.getAttribute('data-theme'), like(getComputedStyle(document.getElementById('gt-meter')).getPropertyValue('--gt-off')) > 30, like({json.dumps(was)})];
    }})()""")
    check('the other theme: the trace has its red, and none of the first one\'s', repainted, ['dark', True, 0])
    await page.click('body > footer .theme-toggle')
    # two strings after each other, one far left and one far right: two lines, and none across
    await page.hear([{'f0': freq(45, -40)}, {'f0': freq(55, 40), 'at': 1.2, 'seed': 9}], 2.2, 7000)
    columns = await page.js("""(() => {
      const c = document.getElementById('gt-trace'), d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data, hit = new Set();
      for (let k = 3; k < d.length; k += 4) if (d[k] > 60) hit.add(Math.floor(((k - 3) / 4 % c.width) / c.width * 10));
      return [...hit].sort((a, b) => a - b);
    })()""")
    check('an A 40 cents flat and then a G 40 sharp: a trace at each side and nothing between', [columns[0] <= 1, columns[-1] >= 8, [c for c in columns if 2 <= c <= 7]], [True, True, []])

    # knocks on the guitar: something, but no string
    g = await page.js('T.knocks([0.5, 1.4, 2.3, 3.2], 4)')
    check('four knocks on the wood: no string, and a word about it', [g['active'], g['msg'], g['hint']], [None, ANY, 'Hör något, men ingen tydlig ton. Kom närmare gitarren.'])
    await page.pluck(3, -30)
    g = await page.js('T.still(2500)')
    check('…which goes once a string has been heard', [g['active'], g['hint']], [None, ''])
    for _ in range(3):
        await page.run('T.clock += 11000')
        g = await page.js('T.knocks([0.5], 1.2)')
    check('three knocks, a quarter of a minute between them, are knocks and no more', [g['msg'], g['hint']], [ANY, ''])
    g = await page.hear([{'f0': freq(59, 1), 'tau1': 6}], 8)
    check('a B in tune that rings for eight seconds is on screen all that time, and its trace goes six seconds back', [g['active'], g['snap']['live'], g['trace']], [4, True, 201])

    # one pluck, from its first reading to its last
    await page.load()
    await page.run("T.listen('gt-hint')")
    await page.pluck(2, 1)
    check('a D in tune: what is left is named from the first reading on, and stays so', await page.js('T.said()'), ['Kvar: låga E, A, G, B och höga E.'])

    # what a screen reader hears
    await page.load()
    await page.run("T.listen('gt-say')")
    flat = f'{capital(the("låga E"))}, 25 cent för lågt.'
    await page.pluck(0, -25)
    check('a screen reader is told what to do, and then the string and how far out it is, once', await page.js('T.said()'), [ANY, flat])
    await page.hear([{'f0': freq(40), 'bend': [[0, -40], [0.5, -40], [2.2, 0]], 'tau1': 3}], 3.2)
    check('…a key turned: not every cent on the way, and at once when it is in tune', await page.js('T.said()'), [f'{capital(the("låga E"))} är stämd.'])
    await page.run('T.later(5000)')
    await page.pluck(0, -25)
    check('…later the string again', await page.js('T.said()'), [flat])
    await page.run('T.later(5000)')
    await page.pluck(0, -25)
    check('…and plucked once more, just as far out, it is told again: silence would be no answer', await page.js('T.said()'), [flat + '\u00a0'])
    await page.run('T.later(5000)')
    await page.pluck(0, 1)
    await page.pluck(0, 1)
    tuned = f'{capital(the("låga E"))} är stämd.'
    check('…in tune, twice, and ticked since before: told both times', await page.js('T.said()'), [tuned, tuned + '\u00a0'])

    # what is shown as 5 cents is in tune, and what is shown as 6 is not
    await page.load()
    g = await page.pluck(1, 5.4)
    check('an A 5.4 cents sharp: +5, and in tune', [g['cents'], g['msg'], g['meter'], g['tuned'][1]], ['+5 cent', f'{the("A")} är stämd!', 'ok', True])
    g = await page.pluck(2, -5.4)
    check('…and a D as much flat: −5, and in tune', [g['cents'], g['msg'], g['tuned'][2]], [f'{MINUS}5 cent', f'{the("D")} är stämd!', True])
    g = await page.pluck(3, 5.6)
    check('a G 5.6 cents sharp: +6, and not', [g['cents'], g['msg'], g['meter'], g['tuned'][3]], ['+6 cent', NEAR_HIGH, 'near', False])
    await page.load(settings={'fine': True})
    got = []
    for c in (2.4, 2.6):
        g = await page.pluck(1, c)
        got.append([g['cents'], g['meter'], g['tuned'][1]])
    check('within 2 cents, where that is asked for: the same', got, [['+2 cent', 'ok', True], ['+3 cent', 'near', True]])
    await page.load()
    await page.pluck(0, 1)

    # all six
    for i in range(1, 6):
        g = await page.pluck(i, -1 + i * 0.5, seed=20 + i)
        if i == 4:
            check('one string left: it is named, and no banner yet', [g['hint'], g['done']], ['Kvar: höga E.', False])
    check('all six in tune: every key ticked, the banner up, once more round for good measure', [g['tuned'], g['done'], g['hint']],
          [[True] * 6, True, 'Gå gärna igenom strängarna en gång till.'])
    banner = await page.js("document.getElementById('gt-done').textContent.trim().replace(/\\s+/g, ' ')")
    check('the banner says so', banner, 'Alla sex strängar är stämda! Stäm igen')
    check('the picture is whole with the banner in it', await page.js(PICTURE), [])
    await page.shot('desk-done.png')
    await page.click('[data-on-click="gt:again"]')
    g = await page.gt()
    check('"Stäm igen" clears the ticks, the numbers and the banner', [g['tuned'], g['last'], g['done']], [[False] * 6, [''] * 6, False])
    await page.run("T.pulses = 0; document.addEventListener('animationstart', e => { if (e.animationName === 'gt-pulse') T.pulses++; })")
    for n in (1, 2):
        await page.pluck(1, 0)
        check(f'an A in tune {"anew" if n == 1 else "and once more"}: its key pulses', await page.until('T.pulses', n), n)
        await page.click('body > footer .theme-toggle')      # (anything that lets time go by)
        await page.pluck(1, 30)

    # a string pulled out of tune again loses its tick
    await page.pluck(1, 0)
    g = await page.pluck(1, 20)
    check('an A in tune and then 20 cents sharp has no tick', g['tuned'], [False] * 6)


async def choose(page):
    """One string alone, and the strings in order."""
    check = page.check
    key = "document.querySelector('.gt-key[data-i=\"{}\"]')"
    buttons = "['gt-auto', 'gt-order'].map(i => document.getElementById(i).getAttribute('aria-pressed'))"
    await page.load()
    await page.click('.gt-key[data-i="2"]')
    g = await page.gt()
    check('a click on the D\'s key picks the D', [g['picked'], g['wanted'], g['picked_keys'], g['what']], [2, 2, [i == 2 for i in range(6)], f'Bara {the("D")}'])
    check('…its key says so, and Auto is off', [await page.js(key.format(2) + ".getAttribute('aria-pressed')"),
                                                await page.js(key.format(2) + ".getAttribute('aria-label')"), await page.js(buttons)],
          ['true', f'{the("D")}, 4:e strängen, vald', ['false', 'false']])
    check('…and the meter\'s mark has its letter', await page.js("document.getElementById('gt-mark-note').textContent"), 'D')
    rings = COLOURS.replace('return { halo', 'return [...document.querySelectorAll(".gt-key-ring")].map(r => names[getComputedStyle(r).stroke] || ""); return { halo')
    check('…with a ring round its key, and round no other', await page.until(rings, ['', '', 'picked', '', '', '']), ['', '', 'picked', '', '', ''])
    glow = rings.replace('.gt-key-ring', '.gt-string-glow')
    check('…its string alight, and no other', await page.until(glow, ['', '', 'picked', '', '', '']), ['', '', 'picked', '', '', ''])
    g = await page.pluck(2, -400)
    check('D picked and 400 cents flat: read against the D', [g['active'], g['cents'], g['msg'], g['hint']], [2, f'{MINUS}400 cent', FAR_LOW, TURN_LITTLE])
    check('…its string in the colour of a string out of tune', await page.until(glow, ['', '', 'arrow', '', '', '']), ['', '', 'arrow', '', '', ''])
    g = await page.pluck(1, 3)
    check('D picked and an A in tune plucked: said to sound like the A, and no way to turn',
          [g['active'], g['msg'], g['hint'], g['turn'], g['tuned']],
          [2, f'Det lät som {the("A")}.', f'Slog du an {the("D")}? Vrid inte förrän du är säker.', None, [False] * 6])
    g = await page.js('T.still(3000)')
    check('…and then the D is asked for', [g['msg'], g['hint']], [f'Slå an {the("D")}.', ''])
    g = await page.js('T.knocks([0.5, 1.4, 2.3, 3.2], 4)')
    check('…or, after some knocks, to come nearer', [g['msg'], g['hint']], [f'Slå an {the("D")}.', 'Hör något, men ingen tydlig ton. Kom närmare gitarren.'])
    await page.pluck(2, 0)
    await page.pluck(2, -30)
    await page.click('.gt-key[data-i="4"]')
    check('another string picked: nothing of the last is left on screen', [(await page.gt())[k] for k in ('active', 'trace', 'cents', 'what')], [None, 0, '', f'Bara {the("B")}'])
    g = await page.js('T.still(30)')
    drawn = await page.js("(c => c.getContext('2d').getImageData(0, 0, c.width, c.height).data.some(v => v))(document.getElementById('gt-trace'))")
    check('…nor in the trace under the meter', drawn, False)
    await page.pluck(4, 1)
    g = await page.js('T.still(3000)')
    check('with one string picked the others are not asked for', [g['msg'], g['hint'], g['tuned'][4]], [f'Slå an {the("B")}.', '', True])
    await page.click('#gt-auto')
    g = await page.gt()
    check('Auto gives the choice back', [g['picked'], g['picked_keys'], await page.js(buttons)], [None, [False] * 6, ['true', 'false']])
    g = await page.pluck(2, -400)
    check('…and then the same note is an A, 100 cents sharp', [g['active'], g['cents'], g['msg'], g['hint']], [1, '+100 cent', FAR_HIGH, SURE])
    # another string than the one picked, and then none picked
    for i, j in ((2, 1), (0, 1), (4, 3)):
        await page.click(f'.gt-key[data-i="{i}"]')
        was = await page.pluck(j, 0)
        await page.click('#gt-auto')
        got = [(await page.pluck(j, c))['active'] for c in (0, 20)]
        check(f'{NAMES[i]} picked and {NAMES[j]} plucked, then Auto: it is {NAMES[j]} that lights, again and again', [was['active'], got], [i, [j, j]])
    # a new string, far too slack
    for i, c in ((0, -400), (0, -800), (1, -1000)):
        await page.run('GT.test.reset()')
        await page.click(f'.gt-key[data-i="{i}"]')
        g = await page.pluck(i, c)
        check(f'{NAMES[i]} picked and {-c} cents slack: wind it up, not down', [g['cents'], g['msg'], g['turn'] and g['turn']['front']], [f'{MINUS}{-c} cent', FAR_LOW, 'up'])
    await page.run('GT.test.reset()')
    await page.run(key.format(3) + '.focus()')
    await page.key('Enter')
    check('Enter on the G\'s key picks the G', (await page.gt())['picked'], 3)
    await page.key(' ')
    g = await page.gt()
    check('space on it again lets go, and starts nothing', [g['picked'], g['starting'], g['error']], [None, False, None])
    ring = "(e => [getComputedStyle(e).stroke, getComputedStyle(e).strokeDasharray])(document.querySelector('.gt-key[data-i=\"3\"] .gt-key-ring'))"
    line = await page.js("(() => { const e = document.createElement('i'); e.style.color = 'var(--accent-line)'; document.body.append(e); const v = getComputedStyle(e).color; e.remove(); return v; })()")
    check('a key that the keyboard stands on has a dashed ring', await page.until(ring, [line, '6px, 5px']), [line, '6px, 5px'])

    # one after the other
    await page.run('GT.test.reset()')
    await page.pluck(0, 0)
    await page.click('#gt-order')
    check('In order, the low E in tune already: the A first, and nothing left of the E on screen',
          [(await page.gt())[k] for k in ('target', 'tuned', 'active', 'trace')], [1, [True] + [False] * 5, None, 0])
    await page.click('#gt-auto')
    await page.run('GT.test.reset()')
    await page.click('#gt-order')
    g = await page.gt()
    check('In order: the low E first', [g['target'], g['wanted'], g['what'], g['picked_keys'], await page.js(buttons)],
          [0, 0, capital(the('låga E')), [True] + [False] * 5, ['false', 'true']])
    check('…its key says that it is its turn', await page.js(key.format(0) + ".getAttribute('aria-label')"), f'{capital(the("låga E"))}, 6:e strängen, på tur')
    check('…and it is kept for next time', (await page.js("JSON.parse(localStorage.getItem('gitarr.settings'))"))['order'], True)
    g = await page.pluck(0, -20)
    check('the low E flat: as ever', [g['active'], g['msg'], g['hint']], [0, LOW, TURN_LITTLE])
    g = await page.js('T.still(3000)')
    check('…quiet again: it is asked for, and nothing is said of the rest, which is all of them', [g['msg'], g['hint']], [f'Slå an {the("låga E")}.', ''])
    # plucked in tune, the string is shown a while and the next one asked for,
    # with the low E ringing on
    await page.run("T.listen('gt-hint')")
    await page.run(f'T.begin([{{ f0: {freq(40, 1)}, tau1: 4 }}], 4)')
    g = await page.js('T.on(1.2)')
    check('in tune: and what comes next', [g['active'], g['msg'], g['hint'], g['target']], [0, f'{capital(the("låga E"))} är stämd!', f'Sedan {the("A")}.', 0])
    check('…which is said from the first reading on', [t for t in await page.js('T.said()') if t.startswith('Sedan')], [f'Sedan {the("A")}.'])
    g = await page.js('T.on(4)')
    check('…a moment later the A is asked for, and the low E, ringing still, is not taken for it',
          [g['target'], g['active'], g['msg'], g['hint'], g['what'], g['tuned'][0]], [1, None, f'Slå an {the("A")}.', 'Kvar: A, D, G, B och höga E.', the('A'), True])
    await page.click('.gt-key[data-i="2"]')
    g = await page.gt()
    check('a tap on the D\'s key: its turn now', [g['target'], g['picked'], g['what']], [2, None, the('D')])
    # a tap in the moment between a string in tune and the next
    await page.pluck(2, 0)
    await page.click('.gt-key[data-i="0"]')
    g = await page.js('T.still(2000)')
    check('…and a tap just after a string came in tune stands', [g['target'], g['tuned'][2]], [0, True])
    await page.click('.gt-key[data-i="3"]')
    await page.pluck(3, 0)
    await page.click('#gt-auto')
    g = await page.hear([{'f0': freq(45, -20)}], 2, 50)
    check('…and so does Auto: the string plucked next stays on screen', [g['active'], g['msg']], [1, LOW])
    await page.click('#gt-order')
    await page.run('GT.test.reset()')
    await page.pluck(0, 0)
    await page.click('.gt-key[data-i="2"]')
    for i, then in ((2, 3), (3, 4), (4, 5), (5, 1)):
        g = await page.pluck(i, 0)
        after = await page.js('T.still(1500)')
        check(f'{NAMES[i]} in tune: on to {NAMES[then]}', [g['active'], g['tuned'][i], g['hint'], after['target']], [i, True, f'Sedan {the(NAMES[then])}.', then])
    g = await page.pluck(1, 0)
    check('the A, passed over, comes last, and all six are in tune', [g['done'], g['hint']], [True, 'Gå gärna igenom strängarna en gång till.'])
    g = await page.js('T.still(1500)')
    check('…and then any string is heard', [g['target'], g['wanted'], g['msg']], [-1, None, ANY])
    await page.click('#gt-order')
    g = await page.gt()
    check('In order pressed again when all are in tune: from the start', [g['target'], g['tuned'], g['done']], [0, [False] * 6, False])
    # a string that has its tick, chosen again
    await page.pluck(0, 0)
    await page.js('T.still(1500)')
    for how, c in (('as it is', 0), ('eight cents out, and then right', 8)):
        await page.click('.gt-key[data-i="0"]')
        got = [(await page.gt())['target']]
        if c:
            g = await page.pluck(0, c)
            got.append([g['target'], g['tuned'][0], (await page.js('T.still(1500)'))['target']])
        g = await page.pluck(0, 0)
        check(f'the low E, in tune since before, chosen again {how}: and on to the A', got + [g['hint'], (await page.js('T.still(1500)'))['target']],
              [0] + ([[0, True, 0]] if c else []) + [f'Sedan {the("A")}.', 1])
    for i in range(1, 6):
        await page.pluck(i, 0)
        await page.js('T.still(1500)')
    await page.run(f'T.begin([{{ f0: {freq(50, 1)}, tau1: 4 }}], 4)')
    g = await page.js('T.on(3.9)')
    check('all six in tune, and one of them plucked: it stays on screen for as long as it sounds', [g['target'], g['active'], g['msg']], [-1, 2, f'{the("D")} är stämd!'])
    await page.pluck(3, 30)
    await page.pluck(3, 0)
    g = await page.js('T.still(1500)')
    check('…one that had gone out, put right: nothing is left to go on to', [g['target'], g['tuned']], [-1, [True] * 6])
    await page.pluck(4, 30)
    await page.pluck(3, 30)
    g = await page.pluck(3, 0)
    check('…and with another one out still: on to that', [g['hint'], (await page.js('T.still(1500)'))['target']], [f'Sedan {the("B")}.', 4])

    # what a screen reader hears of it
    await page.load(settings={'order': True})
    await page.run("T.listen('gt-say')")
    await page.run(f'T.begin([{{ f0: {freq(40, 1)}, tau1: 4 }}], 4)')
    await page.js('T.on(4)')
    asked = f'Slå an {the("A")}.'
    check('in order a screen reader is told which string to pluck, and the next', await page.js('T.said()'), [f'Slå an {the("låga E")}.', f'{capital(the("låga E"))} är stämd.', asked])
    await page.run('T.later(5000)')
    await page.pluck(2, 0)
    check('…and that another sounded', await page.js('T.said()'), [f'Det lät som {the("D")}.'])
    await page.run("document.querySelector('#gt-auto').click()")
    await page.again()
    await page.click('#gt-order')
    g = await page.gt()
    check('the page opened anew goes on in order', [g['settings']['order'], g['target'], await page.js(buttons)], [True, 0, ['false', 'true']])
    await page.pluck(0, 0)
    await page.run('GT.test.play(T.signal([], 1, 48000), 48000, true).catch(() => {})')
    check('started anew just after a string came in tune: the next one', (await page.gt())['wanted'], 1)
    await page.run('GT.test.stop()')
    await page.click('#gt-auto')
    check('Auto again', [(await page.gt())['wanted'], await page.js(buttons)], [None, ['true', 'false']])


TUNINGS = [   # name, letters, MIDI notes: written here apart from the page's own list
    ('Standard', 'E A D G B E', [40, 45, 50, 55, 59, 64]), ('Drop D', 'D A D G B E', [38, 45, 50, 55, 59, 64]),
    ('Dubbel drop D', 'D A D G B D', [38, 45, 50, 55, 59, 62]), ('DADGAD', 'D A D G A D', [38, 45, 50, 55, 57, 62]),
    ('Öppen G', 'D G D G B D', [38, 43, 50, 55, 59, 62]), ('Öppen D', 'D A D F♯ A D', [38, 45, 50, 54, 57, 62]),
    ('Öppen C', 'C G C G C E', [36, 43, 48, 55, 60, 64]), ('Öppen E', 'E B E G♯ B E', [40, 47, 52, 56, 59, 64]),
    ('Öppen A', 'E A E A C♯ E', [40, 45, 52, 57, 61, 64]), ('Halvton ned', 'E♭ A♭ D♭ G♭ B♭ E♭', [39, 44, 49, 54, 58, 63]),
    ('Helton ned', 'D G C F A D', [38, 43, 48, 53, 57, 62]), ('Drop C', 'C G C F A D', [36, 43, 48, 53, 57, 62])]


async def tunings(page):
    """The tunings, one's own, the capo and the concert pitch."""
    check = page.check
    button = "['gt-tuning-name', 'gt-tuning-notes', 'gt-tuning-more'].map(i => document.getElementById(i).textContent.replace(/\\u00a0/g, ' '))"
    stored = "JSON.parse(localStorage.getItem('gitarr.settings'))"
    caution = "(e => (e.checkVisibility() ? e.textContent : ''))(document.getElementById('gt-caution'))"
    exact = lambda g, midi, a4=440: max(abs(f - freq(m, 0, a4)) for f, m in zip(g['tuning']['freqs'], midi)) < 1e-6

    await page.load()
    await page.pluck(1, 0)
    await page.click('.gt-key[data-i="1"]')
    await page.click('.gt-tuning')
    rows = await page.js("[...document.querySelectorAll('#gt-tunings .gt-choice')].map(r => [r.querySelector('.gt-choice-name').textContent, r.querySelector('.gt-choice-notes').textContent])")
    check('the tuning\'s button opens the list: twelve tunings, one\'s own and any note', [await page.js("document.getElementById('gt-tunings').open"), rows],
          [True, [[n, l] for n, l, _ in TUNINGS] + [['Egen', 'E A D G B E'], ['Alla toner', 'vilken ton som helst']]])
    groups = await page.js("[...document.querySelectorAll('#gt-tunings legend')].map(l => l.textContent)")
    check('…in four groups, Standard chosen', [groups, await page.js("document.querySelector('#gt-tunings input[name=tuning]:checked').value")],
          [['Vanliga', 'Öppna', 'Lägre', 'Fritt'], 'standard'])
    await page.shot('desk-tunings.png')

    ids = await page.js("[...document.querySelectorAll('#gt-tunings input[name=tuning]')].map(i => i.value)")
    for (name, letters, midi), tid in zip(TUNINGS[1:], ids[1:]):
        await page.click(f'#gt-tunings .gt-choice:has(input[value="{tid}"])')
        g = await page.gt()
        check(f'{name}: {letters}, at once', [g['tuning']['name'], g['letters'], exact(g, midi), await page.js(button), (await page.js(stored))['tuning']],
              [name, letters.split(), True, [name, letters, ''], tid])
        if name == 'Drop D':
            check('…and what was in tune is so no more, nor is a string picked', [g['tuned'], g['last'], g['picked']], [[False] * 6, [''] * 6, None])
        if name == 'Öppen E':
            check('…with a word of warning', await page.js(caution),
                  'Några strängar spänns hårdare än i standard och kan gå av. Öppen D med capo på band 2 ger samma toner utan den risken.')
    check('Drop C: a word about slack strings', await page.js(caution), 'Så här låga strängar blir slappa. Tjockare strängar passar bättre.')

    await page.click('#gt-tunings .gt-choice:has(input[value="dadgad"])')
    await page.click('#gt-tunings .gt-dialog-foot [data-on-click="gt:close"]')
    check('Klar closes the list', await page.js("document.getElementById('gt-tunings').open"), False)
    for i, m, name in ((0, 38, 'låga D'), (2, 50, 'mellersta D'), (5, 62, 'höga D'), (4, 57, 'höga A')):
        g = await page.hear([{'f0': freq(m, 1)}])
        check(f'DADGAD: {the(name)} is heard as itself', [g['active'], g['msg']], [i, f'{capital(the(name))} är stämd!'])
    g = await page.hear([{'f0': freq(38, -15)}])
    check('…and the low D 15 cents flat', [g['active'], g['cents'], g['msg']], [0, f'{MINUS}15 cent', NEAR_LOW])

    # one's own, from the tuning there was
    await page.click('.gt-tuning')
    check('the list opens on the tuning there is', await page.js("document.querySelector('#gt-tunings input[name=tuning]:checked').value"), 'dadgad')
    check('…with no strings to set', await page.js("document.getElementById('gt-own').checkVisibility()"), False)
    await page.click('#gt-tunings .gt-choice:has(input[value="own"])')
    own = "[...document.querySelectorAll('.gt-own-note')].map(n => n.textContent)"
    step = '#gt-own [data-i="{}"][data-by="{}"]'
    g = await page.gt()
    check('one\'s own begins as the tuning there was', [g['tuning']['name'], g['letters'], await page.js(own), await page.js("document.getElementById('gt-own').checkVisibility()")],
          ['Egen', list('DADGAD'), list('DADGAD'), True])
    check('…each button called by what it does', await page.js("[...document.querySelectorAll('#gt-own button')].slice(0, 2).map(b => b.getAttribute('aria-label'))"),
          ['6:e strängen: en halvton upp', '6:e strängen: en halvton ned'])
    await page.click(step.format(0, 1))
    g = await page.gt()
    check('a press on + raises a string a semitone, at once', [g['letters'], await page.js(own), exact(g, [39, 45, 50, 55, 57, 62]), (await page.js(stored))['own']],
          [['D♯', 'A', 'D', 'G', 'A', 'D'], ['D♯', 'A', 'D', 'G', 'A', 'D'], True, [39, 45, 50, 55, 57, 62]])
    for _ in range(6):
        await page.click(step.format(0, 1))
    off = lambda s: page.js(f"document.querySelector({json.dumps(s)}).getAttribute('aria-disabled') === 'true'")
    g = await page.gt()
    check('…up to five over standard and no further, with a warning', [g['letters'][0], await off(step.format(0, 1)), await off(step.format(0, -1)), await page.js(caution)],
          ['A', True, False, 'En sträng som spänns mer än två halvtoner över standard kan gå av.'])
    await page.click(step.format(5, -1))
    await page.click('#gt-tunings .gt-choice:has(input[value="standard"])')
    check('a tuning from the list again: no strings to set, no warning', [await page.js("document.getElementById('gt-own').checkVisibility()"), await page.js(caution)], [False, ''])
    await page.click('#gt-tunings .gt-choice:has(input[value="own"])')
    check('one\'s own is as it was left', (await page.gt())['letters'], ['A', 'A', 'D', 'G', 'A', 'C♯'])

    # the capo and the concert pitch
    await page.click('#gt-tunings .gt-choice:has(input[value="standard"])')
    capo, a4 = '#gt-tunings [data-on-click="gt:capo"][data-by="{}"]', '#gt-tunings [data-on-click="gt:a4"][data-by="{}"]'
    check('no capo to take off', [await page.js("document.getElementById('gt-capo').textContent"), await off(capo.format(-1))], ['Inget', True])
    await page.click(capo.format(1))
    await page.click(capo.format(1))
    for _ in range(3):
        await page.click(a4.format(1))
    await page.click(a4.format(-1))
    g = await page.gt()
    check('capo on the second fret, A at 442 Hz: the letters stay, the pitches move',
          [await page.js("['gt-capo', 'gt-a4'].map(i => document.getElementById(i).textContent)"), g['letters'], exact(g, [m + 2 for m in STANDARD], 442), await page.js(button)],
          [['Band 2', '442 Hz'], list('EADGBE'), True, ['Standard', 'E A D G B E', 'capo 2 · A 442']])
    await page.click('#gt-tunings .gt-dialog-head [data-on-click="gt:close"]')
    g = await page.hear([{'f0': freq(47, 0, 442)}])
    check('…and the A is in tune there', [g['active'], g['msg']], [1, f'{the("A")} är stämd!'])
    await page.again()
    g = await page.gt()
    check('the page opened anew has them still', [g['tuning']['name'], await page.js(button)], ['Standard', ['Standard', 'E A D G B E', 'capo 2 · A 442']])
    g = await page.hear([{'f0': freq(47, 0, 442)}])
    check('…and hears by them', [g['active'], g['msg']], [1, f'{the("A")} är stämd!'])
    await page.load(settings={'h': True, 'tuning': 'own', 'own': [40, 47, 50, 55, 59, 64]})
    await page.click('.gt-tuning')
    rows = await page.js("Object.fromEntries([...document.querySelectorAll('#gt-tunings .gt-choice')].map(r => [r.querySelector('.gt-choice-name').textContent, r.querySelector('.gt-choice-notes').textContent]))")
    check('H for B: so it stands in the list, in one\'s own and on the button', [rows['Standard'], rows['Egen'], await page.js(own), await page.js(button)],
          ['E A D G H E', 'E H D G H E', list('EHDGHE'), ['Egen', 'E H D G H E', '']])
    await page.load(settings={'capo': 9, 'a4': 466})
    await page.click('.gt-tuning')
    check('the ninth fret and 466 Hz are the highest', [await off(capo.format(1)), await off(a4.format(1)), await off(capo.format(-1)), await off(a4.format(-1))], [True, True, False, False])
    await page.load(settings={'a4': 415})
    await page.click('.gt-tuning')
    check('415 Hz is the lowest', [await off(a4.format(-1)), await off(a4.format(1))], [True, False])
    # pressed by the keyboard to the end of the way, and once more
    await page.load(settings={'capo': 1, 'a4': 465, 'tuning': 'own', 'own': [44, 45, 50, 55, 59, 64]})
    await page.click('.gt-tuning')
    got = []
    for sel, what in ((capo.format(-1), 'capo'), (a4.format(1), 'a4'), (step.format(0, 1), 'own')):
        await page.run(f'document.querySelector({json.dumps(sel)}).focus()')
        for _ in range(2):
            await page.key('Enter')
        got.append([await page.js(STANDS), (await page.gt())['settings'][what]])
    check('a button pressed by the keyboard to the end of its way keeps the keyboard, and goes no further', got,
          [['gt:capo -1', 0], ['gt:a4 1', 466], ['gt:own 1', [45, 45, 50, 55, 59, 64]]])


# the steps that are on screen: the strings' or the ring's
STEPS = "[...document.querySelectorAll('.gt-howto li')].filter(l => l.checkVisibility()).map(l => l.textContent)"


async def ring(page):
    """Any note: the ring."""
    check = page.check
    await page.load()
    await page.click('.gt-tuning')
    await page.click('#gt-tunings .gt-choice:has(input[value="notes"])')
    check('any note: no capo, and a word on what it is for',
          [await page.js("document.getElementById('gt-capo-row').checkVisibility()"), (await page.js("document.getElementById('gt-caution').textContent"))[:41]],
          [False, 'Sidan visar vilken ton den hör, också med'])
    await page.click('#gt-tunings .gt-dialog-foot [data-on-click="gt:close"]')
    names = await page.js("[...document.querySelectorAll('.gt-note')].map(n => n.getAttribute('aria-label'))")
    check('a ring of the twelve notes in the headstock\'s place', [names, await page.js("document.querySelectorAll('.gt-key').length")],
          [['C', 'C♯', 'D', 'D♯', 'E', 'F', 'F♯', 'G', 'G♯', 'A', 'A♯', 'B'], 0])
    where = await page.js("""(() => {
      const c = n => { const b = n.querySelector('.gt-note-face').getBoundingClientRect(); return [(b.left + b.right) / 2, (b.top + b.bottom) / 2]; };
      const p = [...document.querySelectorAll('.gt-note')].map(c), x = p.reduce((s, q) => s + q[0], 0) / 12, y = p.reduce((s, q) => s + q[1], 0) / 12;
      return p.map(q => Math.round((Math.atan2(q[0] - x, y - q[1]) * 180 / Math.PI + 360) % 360));
    })()""")
    check('…C at the top and a semitone every 30 degrees, clockwise', where, [30 * i for i in range(12)])
    g = await page.gt()
    check('…and on the tuning\'s button no letters', await page.js("['gt-tuning-name', 'gt-tuning-notes', 'gt-tuning-more'].map(i => document.getElementById(i).textContent)"), ['Alla toner', '', ''])
    check('no strings to choose between', [g['what'], await page.js("document.getElementById('gt-modes').checkVisibility()"), g['tuning']['name']], ['Ingen ton än', False, 'Alla toner'])
    steps = await page.js(STEPS)
    check('the steps beside it are about notes, and say nothing of keys to turn', [len(steps), steps[1:2], any('kruv' in s for s in steps)],
          [4, ['Spela en ton i taget, på gitarren eller ett annat instrument.'], False])
    check('the picture is whole, and called by what it shows', [await page.js(PICTURE), await page.js("document.getElementById('gt-guitar').getAttribute('aria-label')")],
          [[], 'Alla tolv toner i en ring. Tryck på en ton för att höra den.'])

    shades = COLOURS.replace('return { halo', 'return [[".gt-note.is-active .gt-note-face", "fill"], [".gt-ring-hand path", "fill"], [".gt-ring-letter", "fill"], ["#gt-mark", "background-color"], ["#gt-msg", "color"]].map(v => of(...v)); return { halo')
    hand = "getComputedStyle(document.querySelector('.gt-ring-hand')).display !== 'none'"
    check('nothing heard: no hand', await page.js(hand), False)
    for m, cents, at, letter, state, msg in ((66, 20, 6, 'F♯4', 'off', 'För högt.'), (45, -8, 9, 'A2', 'near', 'Lite för lågt.'), (71, 1, 11, 'B4', 'ok', 'Tonen är ren.'),
                                             (36, -30, 0, 'C2', 'off', 'För lågt.')):
        g = await page.hear([{'f0': freq(m, cents)}])
        turn = g['ring']['hand'] and float(g['ring']['hand'].split('(')[1].split()[0])
        lit = await page.js("[...document.querySelectorAll('.gt-note')].map((n, i) => (n.classList.contains('is-active') ? i : -1)).filter(i => i >= 0)")
        paint = await page.until(shades, [state] * 5)
        check(f'{letter} {cents:+d} cents: its place, the hand, the letter, the mark and the words in one colour', paint, [state] * 5)
        hz = f'{freq(m, cents):.1f}'.replace('.', ',')
        check(f'{letter} {cents:+d} cents: its note lit, the hand on it, {hz} Hz',
              [lit, g['ring']['letter'], abs(turn - (30 * at + 0.3 * cents)) < 0.3, g['meter'], g['msg'], g['what'], g['cents'][-7:]],
              [[at], letter, True, state, msg, f'{letter[:-1]} oktav {letter[-1]} {hz} Hz', f'{abs(cents)} cent'.rjust(7) if abs(cents) > 9 else ('+' if cents > 0 else MINUS) + f'{abs(cents)} cent'])
    await page.shot('desk-ring.png')
    check('a note heard: the hand is there', await page.js(hand), True)
    dim = "getComputedStyle(document.querySelector('.gt-note.is-active')).opacity < 1"
    was = await page.js(dim)
    await page.js('T.still(600)')
    check('…and gone quiet it is dimmed', [was, await page.js(dim)], [False, True])
    await page.load(settings={'tuning': 'notes', 'chime': True})
    await page.run('T.spy(); T.feel()')
    await page.hear([{'f0': freq(66, 20)}])
    check('a screen reader is told the note', await page.js("document.getElementById('gt-say').textContent"), 'F♯, 20 cent för högt.')
    await page.hear([{'f0': freq(66, 0)}])
    check('the chime and the shake are for strings: a note in tune has none', [(await page.gt())['msg'], await page.js('T.shaken')], ['Tonen är ren.', []])
    check('…but a screen reader is told', await page.js("document.getElementById('gt-say').textContent"), 'F♯ är ren.')
    g = await page.js('T.knocks([0.5, 1.5, 2.5, 3.5], 4.4, 0.15)')
    check('a hand brushing over the wood: no note, and a word about it', [g['msg'], g['hint']], ['Spela en ton i taget.', 'Hör något, men ingen tydlig ton. Kom närmare gitarren.'])
    g = await page.js('T.still(13000)')
    check('and then: one note at a time', [g['ring']['active'], g['ring']['letter'], g['msg']], [-1, '', 'Spela en ton i taget.'])
    check('no string is ticked, and no banner comes up', [g['tuned'], g['done'], g['target']], [[], False, None])

    # a note in the ring is a button that plays it
    await page.click('.gt-note[data-i="1"]')
    g = await page.gt()
    check('a press on C♯ plays it', [g['sounding'] and [g['sounding']['i'], round(g['sounding']['freq'], 2), g['sounding']['of']], g['msg'], g['ring']['active']],
          [[1, 277.18, 1], 'Spelar C♯4: 277,2 Hz.', 1])
    names = "[...document.querySelectorAll('.gt-note')].map(n => n.getAttribute('aria-label')).filter(t => t.includes('spelas'))"
    check('…and its button says so', await page.js(names), ['C♯, spelas'])
    check('…and that is what sounds', abs(await page.js('T.pitch(0)') - 61) < 0.02, True)
    await page.click('.gt-note[data-i="9"]')
    ends = await page.js('T.ends')          # (one end more for every three seconds that this has taken: a tone is played again)
    check('another note in its place, the one before it gone at once', [(await page.gt())['sounding']['freq'], await page.js(names), ends[:2], ends == ends[:2] * (len(ends) // 2)],
          [440, ['A, spelas'], ['to 0 in 0.02 s', 'over after 0.12 s'], True])
    await page.click('.gt-note[data-i="9"]')
    check('the same again stops it', (await page.gt())['sounding'], None)
    await page.click('#gt-tone')
    check('the button plays the note played last', (await page.gt())['sounding']['i'], 9)
    await page.click('#gt-tone')
    await page.run("document.querySelector('.gt-note[data-i=\"4\"]').focus()")
    await page.key('Enter')
    check('Enter on E plays it', ((await page.gt())['sounding'] or {}).get('i'), 4)
    await page.key(' ')
    check('…and space stops it', (await page.gt())['sounding'], None)
    await page.key('1')
    check('the strings\' numbers do nothing here', (await page.gt())['picked'], None)
    # the note on screen is the one the button plays, in its own octave
    await page.hear([{'f0': freq(40, -20)}])
    await page.click('#gt-tone')
    g = await page.gt()
    check('with a low E on screen the button plays that, not the note played last', [g['sounding'] and [g['sounding']['i'], round(g['sounding']['freq'], 2)], g['msg'], await page.js(names)],
          [[4, 82.41], 'Spelar E2: 82,4 Hz.', ['E, spelas']])
    check('…and that is what sounds', abs(await page.js('T.pitch(T.sounds.length - 1)') - 40) < 0.02, True)
    await page.click('#gt-tone')
    await page.js('T.still(3000)')
    await page.click('#gt-tone')
    check('…and once it has gone from the screen, as the last one played', round((await page.gt())['sounding']['freq'], 2), 82.41)
    await page.hear([{'f0': freq(45)}])
    await page.click('.gt-note[data-i="7"]')
    check('a note pressed in the ring is the one that is played, whatever is on screen', round((await page.gt())['sounding']['freq'], 2), 392)
    await page.load(settings={'tuning': 'notes', 'order': True})
    await page.key('0')
    check('0, which lets the page choose the string, leaves In order as it was: there are no strings here', (await page.gt())['settings']['order'], True)

    await page.load(settings={'tuning': 'notes', 'h': True, 'a4': 432})
    g = await page.hear([{'f0': freq(59, 1, 432)}])
    check('kept for next time; with H for B and A at 432 Hz, that B is an H in tune', [g['ring']['letter'], g['msg']], ['H3', 'Tonen är ren.'])
    await page.click('.gt-note[data-i="9"]')
    check('…and the A that is played has 432 Hz', (await page.gt())['sounding']['freq'], 432)
    await page.click('.gt-tuning')
    await page.click('#gt-tunings .gt-choice:has(input[value="standard"])')
    await page.click('#gt-tunings .gt-dialog-foot [data-on-click="gt:close"]')
    g = await page.gt()
    steps = await page.js(STEPS)
    check('back to the strings: the keys, how they are chosen and the steps are there again',
          [g['sounding'], len(g['letters']), await page.js("document.getElementById('gt-modes').checkVisibility()"), len(steps), 'Skruven' in ''.join(steps)], [None, 6, True, 4, True])


async def tones(page):
    """The tones the page plays, and that it does not listen to them."""
    check = page.check
    closed = "T.contexts.length > 0 && T.contexts.every(c => c.state === 'closed')"
    await page.load()
    await page.run('T.spy()')
    await page.click('#gt-tone')
    g = await page.gt()
    check('Hör tonen with no string on screen: all six, from the low E up', [g['sounding'] and [g['sounding'][k] for k in ('i', 'of', 'played', 'own')], g['msg'], g['hint']],
          [[0, 6, 1, True], f'Spelar {the("låga E")}: 82,4 Hz.', ''])
    lit = "[...document.querySelectorAll('.gt-key')].map(k => k.classList.contains('is-sounding'))"
    check('…its key is lit and the button is pressed', [await page.js(lit), await page.js("document.getElementById('gt-tone').getAttribute('aria-pressed')")],
          [[True] + [False] * 5, 'true'])
    check('…then the A', await page.until('(GT.inspect().sounding || {}).i', 1), 1)
    g = await page.gt()
    check('…with its name and its light', [g['msg'], await page.js(lit)], [f'Spelar {the("A")}: 110,0 Hz.', [False, True] + [False] * 4])
    await page.click('#gt-tone')
    g = await page.gt()
    check('pressed again: quiet', [g['sounding'], g['msg'], await page.js(lit)], [None, START, [False] * 6])
    soft = ['to 0 in 0.02 s', 'over after 0.12 s']       # how a tone is stopped, so that it does not click
    check('…each tone faded out as it was left', await page.js('T.ends'), soft * await page.js('T.sounds.length'))
    check('…and the sound it opened is closed', await page.until(closed), True)

    # the same with the page's timers thirty times as fast
    await page.run('T.sounds.length = T.ends.length = 0; T.hurry(30)')
    lengths = 'T.sounds.map(s => Math.round(10 * s.x.length / s.rate) / 10)'
    await page.click('#gt-tone')
    check('left alone, all six are played, once each, and then it is quiet', [await page.until('GT.inspect().sounding', None), await page.js('T.sounds.length')], [None, 6])
    check('…each for 1.9 seconds, none over the next', [await page.js(lengths), await page.js('T.ends')], [[1.9] * 6, soft * 6])
    pitches = await page.js('T.sounds.map((s, k) => T.pitch(k))')
    check('…each at its string\'s pitch, within 2 cents', max(abs(p - m) for p, m in zip(pitches, STANDARD)) < 0.02, True)

    await page.load()
    await page.run('T.spy()')
    await page.click('.gt-key[data-i="1"]')
    await page.click('#gt-tone')
    check('the A picked: the A alone', (await page.gt())['sounding'], {'i': 1, 'freq': 110, 'played': 1, 'own': True, 'of': 1})
    check('…and again after a while', await page.until('GT.inspect().sounding.played', 2), 2)
    await page.click('.gt-key[data-i="4"]')
    g = await page.gt()
    check('a tap on the B\'s key: the B in its place', [g['picked'], g['sounding']['i'], g['msg']], [4, 4, f'Spelar {the("B")}: 246,9 Hz.'])
    await page.click('.gt-key[data-i="4"]')
    g = await page.gt()
    check('…and on it once more: quiet, any string', [g['picked'], g['sounding']], [None, None])
    await page.click('.gt-key[data-i="4"]')
    await page.click('#gt-tone')
    await page.click('#gt-auto')
    g = await page.gt()
    check('the B\'s tone, and then Auto: quiet', [g['picked'], g['sounding']], [None, None])
    await page.click('.gt-key[data-i="4"]')
    await page.click('#gt-tone')
    await page.click('#gt-order')
    check('…and In order: the low E\'s, whose turn it is', [(await page.gt())['target'], ((await page.gt())['sounding'] or {}).get('i')], [0, 0])
    await page.click('#gt-auto')
    await page.click('#gt-tone')
    await page.click('#gt-auto')
    check('all six one after the other: they go on, Auto pressed or not', ((await page.gt())['sounding'] or {}).get('of'), 6)
    await page.click('#gt-tone')
    await page.pluck(3, -25)
    await page.click('#gt-tone')
    check('with a G on screen: the G', (await page.gt())['sounding']['i'], 3)
    strung = "[...document.querySelectorAll('.gt-string-glow')].map(s => getComputedStyle(s).stroke !== 'rgba(0, 0, 0, 0)')"
    check('…whose string is lit and trembles', [await page.until(strung, [i == 3 for i in range(6)]), await page.js("[...document.querySelectorAll('.gt-string')].map(s => s.classList.contains('is-live'))")],
          [[i == 3 for i in range(6)]] * 2)
    await page.click('#gt-tone')
    await page.run('T.sounds.length = 0; T.hurry(30)')
    await page.click('.gt-key[data-i="5"]')
    await page.click('#gt-tone')
    check('one tone alone ends after ten times, each of 3.2 seconds', [await page.until('GT.inspect().sounding', None), await page.js(lengths)], [None, [3.2] * 10])

    # the meter while nothing listens: no frame moves its mark
    await page.pluck(5, -45)
    await page.click('#gt-tone')
    g = await page.gt()
    check('a tone played with a string far out on screen: the mark goes to the middle', [g['mark'], g['meter'], g['active']], [0, 'idle', None])
    await page.click('#gt-tone')

    # while the page listens: an A, 15 cents flat, over and over
    await page.load()
    await page.run('T.spy()')
    await page.click('#gt-tone')
    await page.click('#gt-tone')
    await page.run(f'T.loop = T.signal([{{ f0: {freq(45, -15)}, at: 0.1 }}], 1.6, 48000); GT.test.play(T.loop, 48000, true)')
    check('listening: the A is heard', await page.until('GT.inspect().active', 1), 1)
    check('the chime chosen while the page listens: heard at once, the same way', await page.js("""(async () => {
      const box = document.querySelector('#gt-settings input[name="chime"]'), had = [T.contexts.length, T.sounds.length];
      box.checked = true;
      box.dispatchEvent(new Event('change', { bubbles: true }));
      const got = [T.contexts.length - had[0], T.sounds.length - had[1]];
      box.checked = false;
      box.dispatchEvent(new Event('change', { bubbles: true }));
      return got;
    })()"""), [0, 1])
    await page.until('(g => [g.deaf, g.active])(GT.inspect())', [False, 1])
    await page.run('GT.test.idleAfter(1000)')        # (three minutes, but for this)
    await page.click('#gt-tone')
    g = await page.gt()
    check('a tone played while the page listens goes out the same way', [g['sounding'] and g['sounding']['own'], g['running'], g['hint']], [False, True, 'Sidan lyssnar inte medan tonen ljuder.'])
    check('…and the page hears nothing meanwhile', await page.until('(g => [g.deaf, g.snap.live, g.level, g.active])(GT.inspect())', [True, False, 0, None]), [True, False, 0, None])
    await page.run('T.t0 = performance.now()')
    await page.until('performance.now() - T.t0 > 1300')
    g = await page.gt()
    check('…for as long as it lasts, and that is not taken for no one playing', [g['deaf'], g['snap']['live'], g['msg'].startswith('Spelar'), g['running']], [True, False, True, True])
    await page.run('GT.test.idleAfter(0)')
    quiet = await page.js("""(async () => {
      const t0 = performance.now();
      document.getElementById('gt-tone').click();
      while (GT.inspect().deaf) await new Promise(r => setTimeout(r, 4));
      return performance.now() - t0;
    })()""")
    check('stopped: not before the tone has died away does it listen again (a third of a second)', quiet >= 340, True)
    check('…and then the A is heard again', await page.until('(g => [g.deaf, g.active, g.sounding])(GT.inspect())', [False, 1, None]), [False, 1, None])
    await page.until('GT.inspect().mark < -12')
    rest = await page.js("""(async () => {
      let mark = null;
      document.getElementById('gt-tone').click();
      while (GT.inspect().snap.shown) { mark = GT.inspect().mark; await new Promise(r => setTimeout(r, 4)); }
      return mark;
    })()""")
    check('a tone over the A on screen: the meter\'s mark goes to the middle, long before the A would have gone', abs(rest) < 1, True)
    await page.click('#gt-start')
    g = await page.gt()
    check('Stoppa stops the tone as well', [g['running'], g['sounding']], [False, None])
    await page.run(MIC_STUB % freq(40, -20))
    await page.click('#gt-tone')
    was = (await page.gt())['sounding']
    await page.click('#gt-start')
    check('…and so does Starta', [was and was['i'], await page.until('GT.inspect().running'), (await page.gt())['sounding']], [0, True, None])
    await page.click('#gt-start')
    await page.click('#gt-tone')
    await page.run("Object.defineProperty(document, 'hidden', { configurable: true, get: () => true }); document.dispatchEvent(new Event('visibilitychange'))")
    check('the page hidden: no tone goes on', (await page.gt())['sounding'], None)
    await page.run('delete document.hidden')
    await page.click('#gt-tone')
    await page.click('.gt-tuning')
    await page.click('#gt-tunings .gt-choice:has(input[value="drop-d"])')
    check('another tuning: the tone of the one before stops', (await page.gt())['sounding'], None)

    # the chime
    await page.load(settings={'chime': True})
    await page.run('T.spy(); T.feel()')
    await page.click('.gt-tuning')
    await page.click('#gt-tunings .gt-dialog-foot [data-on-click="gt:close"]')
    await page.run(f'T.loop = T.signal([{{ f0: {freq(45, 1)}, at: 0.1 }}], 1.6, 48000); GT.test.play(T.loop, 48000, true)')
    deaf, seen = await page.js("""(async () => {
      const seen = new Set(), look = () => { const g = GT.inspect(); if (g.deaf) seen.add([g.active, g.msg, document.getElementById('gt-panel').classList.contains('is-quiet')].join()); };
      const wait = f => new Promise(done => { const go = () => { look(); if (f()) done(performance.now()); else setTimeout(go, 4); }; go(); });
      const from = await wait(() => T.sounds.length > 0);
      await wait(() => GT.inspect().deaf);
      return [await wait(() => !GT.inspect().deaf) - from, [...seen]];
    })()""")
    check('the chime on, a string in tune: a chime, and a shake', [await page.js('GT.inspect().tuned[1]'), await page.js('T.sounds.length'), await page.js('T.shaken')], [True, 1, [60]])
    check('…and the page does not listen while it sounds', 600 < deaf < 5000, True)
    check('…but the string stays on screen as it was, in tune and bright', seen, [f'1,{the("A")} är stämd!,false'])
    check('…the chime, half a second long', await page.js('Math.abs(T.sounds[0].x.length / T.sounds[0].rate - 0.55) < 0.01'), True)
    check('…the page listens again after it, and does not chime for the same string twice',
          [await page.until('(g => !g.deaf && g.active === 1 && g.snap.inTune)(GT.inspect())'), await page.js('T.sounds.length')], [True, 1])
    await page.run('GT.test.stop()')


async def keys(page):
    """The page's own keys."""
    check = page.check
    await page.load()
    await page.run(MIC_STUB % freq(40, -20))
    await page.key('6')
    check('6 picks the low E', (await page.gt())['picked'], 0)
    await page.key('1')
    check('1 picks the high E', (await page.gt())['picked'], 5)
    await page.key('1')
    check('…and lets it go again', (await page.gt())['picked'], None)
    await page.key('3', held=3)
    check('a key held down counts once', (await page.gt())['picked'], 3)
    await page.key('0')
    g = await page.gt()
    check('0: Auto', [g['picked'], g['settings']['order']], [None, False])
    await page.key('t')
    check('T plays', ((await page.gt())['sounding'] or {}).get('of'), 6)
    await page.key('T')
    check('…and stops, as a capital too', (await page.gt())['sounding'], None)
    await page.key(' ')
    check('space starts the microphone', await page.until('GT.inspect().running'), True)
    await page.key(' ')
    g = await page.gt()
    check('…and stops it', [g['running'], g['stopped']], [False, 'user'])
    for mod, name in ((1, 'Alt'), (2, 'Ctrl'), (4, 'Command')):
        await page.key('3', mod)
        await page.key('t', mod)
    g = await page.gt()
    check('with Alt, Ctrl or Command held they are the browser\'s', [g['picked'], g['sounding']], [None, None])
    await page.run("document.getElementById('gt-order').focus()")
    await page.key(' ')
    g = await page.gt()
    check('space on a button presses the button and starts nothing', [g['settings']['order'], g['running'], g['starting']], [True, False, False])
    await page.run("navigator.mediaDevices.getUserMedia = () => new Promise((_, no) => { T.refuse = () => no(new DOMException('no', 'NotAllowedError')); })")
    await page.run("document.getElementById('gt-start').focus()")
    await page.key('Enter')
    was = await page.js(STANDS)
    await page.run('T.refuse()')
    check('Starta pressed by the keyboard, and refused: the keyboard stands on it still', [was, await page.until('GT.inspect().msgState', 'error'), await page.js(STANDS)], ['gt-start', 'error', 'gt-start'])
    await page.run('GT.test.reset()')
    for i in range(6):
        await page.pluck(i, 0)
    await page.run("document.querySelector('[data-on-click=\"gt:again\"]').focus()")
    await page.key('Enter')
    check('"Stäm igen" by the keyboard: it stands on the microphone\'s button then, and not on nothing', [(await page.gt())['done'], await page.js(STANDS)], [False, 'gt-start'])
    await page.run('GT.test.reset()')
    await page.key('0')
    await page.run("document.querySelector('.gt').insertAdjacentHTML('beforeend', '<input id=\"typed\">'); document.getElementById('typed').focus()")
    for k in ('3', 't'):
        await page.key(k)
    g = await page.gt()
    check('typed into a field they are what is typed', [g['picked'], g['sounding'], await page.js("document.getElementById('typed').value")], [None, None, '3t'])
    await page.run("document.getElementById('typed').remove()")
    await page.click('[data-on-click="gt:help"]')
    for k in ('3', 't'):
        await page.key(k)
    g = await page.gt()
    check('with a dialog open they do nothing', [g['picked'], g['sounding']], [None, None])
    await page.click('#gt-help .gt-dialog-head [data-on-click="gt:close"]')
    # (space goes to the ? button, which has the keyboard after its dialog)
    await page.key('5')
    check('…and closed, they do again', (await page.gt())['picked'], 1)


async def settings(page):
    """The settings: what each does, and that they last."""
    check = page.check
    stored = "JSON.parse(localStorage.getItem('gitarr.settings'))"
    boxes = "[...document.querySelectorAll('#gt-settings input')].map(i => [i.name + (i.type === 'radio' ? ' ' + i.value : ''), i.checked]).filter(v => v[1]).map(v => v[0])"
    default = {'tuning': 'standard', 'own': STANDARD, 'capo': 0, 'a4': 440, 'order': False, 'head': '3+3', 'lefty': False, 'reverse': False, 'h': False,
               'fine': False, 'chime': False, 'mic': ''}
    opened = "document.getElementById('gt-settings').open"

    await page.load()
    check('nothing stored: the defaults', (await page.gt())['settings'], default)
    g = await page.pluck(1, 3.5)
    check('an A 3.5 cents sharp is in tune', [g['meter'], g['tuned'][1]], ['ok', True])
    g = await page.pluck(1, 8)
    check('…and keeps its tick 8 cents out', [g['meter'], g['tuned'][1]], ['near', True])
    await page.click('[data-on-click="gt:settings"]')
    check('the gear opens the settings over the page, as they are', [await page.js(opened), await page.js("document.querySelectorAll('dialog:modal').length"), await page.js(boxes)], [True, 1, ['head 3+3']])
    check('no microphone to choose, and nothing said of one that is off', await page.js("['gt-microw', 'gt-micinfo'].map(i => document.getElementById(i).checkVisibility())"), [False, False])

    await page.click('#gt-settings input[name="fine"]')
    g = await page.gt()
    check('finer: what was in tune is to be tuned again', g['tuned'], [False] * 6)
    await page.click('#gt-settings .gt-dialog-foot [data-on-click="gt:close"]')
    check('Klar closes them', await page.js(opened), False)
    zone = "(z => Math.round(1000 * z.getBoundingClientRect().width / z.parentNode.getBoundingClientRect().width) / 10)(document.querySelector('.gt-zone'))"
    g = await page.pluck(1, 3.5)
    check('…3.5 cents is a little sharp now, and the green field narrower', [g['meter'], g['msg'], g['tuned'][1], await page.js(zone)], ['near', NEAR_HIGH, False, 4])
    g = await page.pluck(1, 1.5)
    check('…1.5 is in tune', [g['meter'], g['tuned'][1]], ['ok', True])
    g = await page.pluck(1, 8)
    check('…and 8 cents out the tick goes', g['tuned'][1], False)

    await page.click('[data-on-click="gt:settings"]')
    await page.click('#gt-settings input[name="reverse"]')
    await page.click('#gt-settings .gt-dialog-head [data-on-click="gt:close"]')
    check('the cross closes them too', await page.js(opened), False)
    g = await page.pluck(0, -20)
    check('keys the other way: a flat low E rolls the front down, the post still anticlockwise', g['turn'], {'front': 'down', 'post': 'ccw', 'side': 'left'})

    await page.click('[data-on-click="gt:settings"]')
    await page.click('#gt-settings label:has(input[value="6"])')
    check('six in a row: the keys move at once', [k['left'] for k in (await page.gt())['keys']], [True] * 6)
    await page.click('#gt-settings input[name="reverse"]')
    await page.press(8, 450)
    check('a press beside the dialog closes it', await page.until(opened, False), False)
    g = await page.pluck(5, -20)
    check('…and a flat high E, on the left now, rolls the front up and the post anticlockwise', g['turn'], {'front': 'up', 'post': 'ccw', 'side': 'left'})
    await page.shot('desk-row.png')

    await page.click('[data-on-click="gt:settings"]')
    await page.click('#gt-settings input[name="lefty"]')
    await page.click('#gt-settings input[name="h"]')
    g = await page.gt()
    check('left-handed: mirrored; and H for B, everywhere', [[k['left'] for k in g['keys']], g['letters'], await page.js("document.getElementById('gt-tuning-notes').textContent"),
                                                            await page.js("document.querySelector('.gt-key[data-i=\"4\"]').getAttribute('aria-label')")],
          [[False] * 6, list('EADGHE'), 'E A D G H E', f'{the("H")}, 2:a strängen'])
    await page.run('T.spy()')
    await page.click('#gt-settings input[name="chime"]')
    check('the chime is heard as it is chosen', [await page.until('T.sounds.length', 1), await page.until("T.contexts[0].state", 'closed')], [1, 'closed'])
    await page.click('#gt-settings input[name="chime"]')
    await page.click('#gt-settings input[name="chime"]')
    check('…each time, and not as it is taken away', await page.js('T.sounds.length'), 2)
    await page.shot('desk-settings.png')
    want = dict(default, head='6', lefty=True, h=True, fine=True, chime=True)
    check('all of it is kept', await page.js(stored), want)
    await page.again()
    g = await page.gt()
    check('…and there when the page is opened anew', [g['settings'], g['letters'], [k['left'] for k in g['keys']], await page.js(zone)], [want, list('EADGHE'), [False] * 6, 4])
    await page.click('[data-on-click="gt:settings"]')
    check('…in the dialog as well', await page.js(boxes), ['head 6', 'lefty', 'fine', 'chime', 'h'])
    g = await page.pluck(0, -20)
    check('left-handed, six in a row: a flat low E is a right key, rolled down, post clockwise', g['turn'], {'front': 'down', 'post': 'cw', 'side': 'right'})

    for label, raw in (('of the wrong kinds', {'lefty': 'yes', 'reverse': 1, 'head': '4+2', 'tuning': 'open-z', 'own': [1, 2, 3], 'capo': 2.5, 'a4': '441', 'mic': 7, 'h': None}),
                       ('out of reach', {'capo': 12, 'a4': 500, 'own': [0, 45, 50, 55, 59, 99]})):
        await page.load(settings=raw)
        check(f'settings {label} are left out', (await page.gt())['settings'], default)
    for text in ('{"lefty":tr', '[]', '7', 'null'):
        await page.load(stored=text)
        check(f'{text} in the storage: the defaults', (await page.gt())['settings'], default)

    # the page open in another tab as well, which has set something else meanwhile
    await page.load(settings={'capo': 2, 'h': True})
    await page.run("localStorage.setItem('gitarr.settings', JSON.stringify(Object.assign(JSON.parse(localStorage.getItem('gitarr.settings')), { tuning: 'dadgad', lefty: true, capo: 3 })))")
    await page.click('#gt-order')
    both = await page.js(stored)
    check('what another tab has set is left as it is, and what is set here is kept', [both[k] for k in ('tuning', 'lefty', 'capo', 'h', 'order')], ['dadgad', True, 3, True, True])
    await page.click('.gt-tuning')
    await page.click('#gt-tunings [data-on-click="gt:capo"][data-by="-1"]')
    both = await page.js(stored)
    check('…the same setting in both: as it was set last', [both[k] for k in ('tuning', 'capo')], ['dadgad', 1])
    await page.run("localStorage.removeItem('gitarr.settings')")
    await page.click('#gt-tunings [data-on-click="gt:capo"][data-by="-1"]')
    both = await page.js(stored)
    check('…and the storage emptied: all of this one\'s', [both[k] for k in ('tuning', 'capo', 'h', 'order')], ['standard', 0, True, True])


async def help_(page):
    """The help and its table."""
    check = page.check
    rows = "[...document.querySelectorAll('#gt-table-body tr')].map(r => [...r.cells].map(c => c.textContent))"
    opened = "document.getElementById('gt-help').open"
    await page.load()
    await page.click('[data-on-click="gt:help"]')
    check('? opens the help over the page', [await page.js(opened), await page.js("document.querySelectorAll('dialog:modal').length")], [True, 1])
    check('its table has the six strings, thin to thick', await page.js(rows),
          [['1', 'E', 'E4', '329,63 Hz'], ['2', 'B', 'B3', '246,94 Hz'], ['3', 'G', 'G3', '196,00 Hz'], ['4', 'D', 'D3', '146,83 Hz'], ['5', 'A', 'A2', '110,00 Hz'], ['6', 'E', 'E2', '82,41 Hz']])
    check('…and a name, and its columns theirs', await page.js("(t => [document.getElementById(t.getAttribute('aria-labelledby')).textContent, [...t.querySelectorAll('th')].map(h => h.scope)])(document.querySelector('.gt-table'))"), ['Strängarna', ['col'] * 4])
    await page.shot('desk-help.png')
    # every button and setting the help speaks of is there by that name
    missing = await page.js("""(() => {
      const names = [...document.querySelectorAll('.gt button, #gt-settings label > span, #gt-tunings .gt-stepper > span')].map(e => (e.firstChild && e.firstChild.nodeType === 3 && e.closest('label') ? e.firstChild.data : e.textContent).trim().replace(/\\s+/g, ' '));
      const said = [...document.querySelectorAll('#gt-help i, #gt-help h3 ~ p > b')].map(e => e.textContent.trim());
      return said.filter(s => /[a-zåäö]/.test(s) && !names.some(n => n === s || n.startsWith(s)) && !['Egen', 'Alla toner'].includes(s));
    })()""")
    check('what it names is there by that name', missing, [])
    await page.click('#gt-help .gt-dialog-head [data-on-click="gt:close"]')
    check('the cross closes it', await page.js(opened), False)
    await page.load(settings={'tuning': 'drop-d', 'capo': 2, 'h': True, 'a4': 442})
    await page.click('[data-on-click="gt:help"]')
    hz = lambda m: f'{freq(m, 0, 442):.2f}'.replace('.', ',') + ' Hz'
    check('…and the strings as they are tuned: drop D, capo 2, A at 442 Hz, H for B', await page.js(rows),
          [['1', 'E', 'F♯4', hz(66)], ['2', 'H', 'C♯4', hz(61)], ['3', 'G', 'A3', hz(57)], ['4', 'D', 'E3', hz(52)], ['5', 'A', 'H2', hz(47)], ['6', 'D', 'E2', hz(40)]])
    await page.press(8, 450)
    check('a press beside it closes it', await page.until(opened, False), False)
    await page.load(settings={'tuning': 'notes', 'capo': 2})
    await page.click('[data-on-click="gt:help"]')
    check('with any note chosen: the standard strings, without a capo', (await page.js(rows))[5], ['6', 'E', 'E2', '82,41 Hz'])


# getUserMedia, answered with a real MediaStream: a looped pluck played into
# a MediaStreamAudioDestinationNode. Chrome's own fake microphone
# (--use-fake-device-for-media-stream, with or without a WAV file) is no use
# here: in headless Chrome on macOS getUserMedia never settles, even with the
# permission granted, the devices listed and the page focused. The track says
# its rate is __rate (not the speaker's 48 kHz), as a real microphone's does;
# with __silent the stream is exact zeros until its gain is turned up.
MIC_STUB = """(() => {
  const x = GT_SYNTH.pluck({ sr: 48000, f0: %f, dur: 2.5, hp: 120, noise: 0.001 });
  window.__gum = [];
  window.__rate = 44100;
  window.__silent = false;
  const AC0 = window.AudioContext;   // the page's may be swapped later
  navigator.mediaDevices.getUserMedia = async constraints => {
    const ctx = new AC0({ sampleRate: 48000 });
    const buf = ctx.createBuffer(1, x.length, 48000);
    buf.copyToChannel(x, 0);
    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.loop = true;
    const gain = ctx.createGain();
    gain.gain.value = window.__silent ? 0 : 1;
    const dest = ctx.createMediaStreamDestination();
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
  navigator.mediaDevices.enumerateDevices = async () => (window.__inputs || ['Inbyggd mikrofon'])
    .map((label, k) => ({ kind: 'audioinput', deviceId: `mic-${k}`, groupId: '', label }))
    .concat({ kind: 'audioinput', deviceId: 'default', groupId: '', label: 'Standard' }, { kind: 'audiooutput', deviceId: 'out', groupId: '', label: 'Högtalare' });
})()"""
SILENT = 'Mikrofonen ger inget ljud än. Stäng andra appar som använder den.'
RAW = {'echoCancellation': False, 'noiseSuppression': False, 'autoGainControl': False}


async def microphone(page):
    """Starta pressed by a trusted click, the microphone a looped low E 20
    cents flat, as a phone hears it."""
    check = page.check
    phone = {'width': 390, 'height': 664, 'mobile': True}
    state = lambda k: page.js(f'window.__gum[{k}].track.readyState')
    await page.load(**phone)
    await page.run(MIC_STUB % freq(40, -20))
    await page.run('T.spy()')
    await page.run("""T.awake = [];
      Object.defineProperty(navigator, 'wakeLock', { configurable: true, value: { request: async kind => {
        const lock = new EventTarget();
        lock.release = async () => { T.awake.push('released'); lock.dispatchEvent(new Event('release')); };
        T.awake.push(kind);
        return lock;
      } } })""")
    await page.click('#gt-start')
    check('Starta opens the microphone', await page.until('GT.inspect().running'), True)
    check('…and keeps the screen awake', await page.js('T.awake'), ['screen'])
    check('…asked for without echo cancelling, noise suppression or gain control', await page.js('window.__gum[0].constraints'), {'audio': RAW})
    got = await page.until("(g => g.active === 0 && Math.abs(Number(g.cents.replace('\u2212', '-').replace(' cent', '')) + 20) <= 3)(GT.inspect())")
    g = await page.gt()
    check('the low E is heard, 20 cents flat: left key, front up, post anticlockwise', [got, g['turn']], [True, {'front': 'up', 'post': 'ccw', 'side': 'left'}])
    lit = "document.querySelectorAll('#gt-level i.is-lit').length"
    check('the button says Stoppa, and its bars light', [await page.js("document.getElementById('gt-start-label').textContent"), await page.until(f'{lit} >= 3'),
                                                        await page.js("['#gt-level', '.gt-mic'].map(s => document.querySelector(s).checkVisibility())")], ['Stoppa', True, [True, False]])
    check('heard at the rate the microphone gives, not the speaker\'s, whose sound is closed', [g['sampleRate'], await page.js('T.contexts.map(c => [c.sampleRate === 44100, c.state])')],
          [44100, [[False, 'closed'], [True, 'running']]])
    check('…and to the loudspeaker as nothing, so that it cannot howl', await page.js('T.way(GT.test.context())'),
          ['MediaStreamAudioSource > BiquadFilter highpass 50', 'BiquadFilter highpass 50 > Analyser', 'Analyser > Gain 0', 'Gain 0 > AudioDestination'])
    await page.shot('phone-mic.png')
    await page.click('[data-on-click="gt:settings"]')
    info = await page.js("(e => [!e.hidden, e.textContent])(document.getElementById('gt-micinfo'))")
    check('the settings say how its sound comes in', [info[0], 'Mikrofonen: 44 100 Hz · lyssnar i 44 100 Hz · nivå ' in plain(info[1])], [True, True])
    await page.run('(t => { const own = t.getSettings; t.getSettings = () => Object.assign(own(), { echoCancellation: true, noiseSuppression: true }); })(window.__gum[0].track)')
    check('…and what the browser does to it, if it does', await page.until("document.getElementById('gt-micinfo').textContent.includes(', med ekosläckning och brusdämpning · ')"), True)
    check('one microphone: none to choose', await page.js("document.getElementById('gt-microw').checkVisibility()"), False)
    await page.click('#gt-settings .gt-dialog-foot [data-on-click="gt:close"]')
    check('the settings closed, the low E is heard on', await page.until('GT.inspect().active', 0), 0)

    # leaving the page closes the microphone; coming back opens it again
    away = "Object.defineProperty(document, 'hidden', {{ configurable: true, get: () => {} }}); document.dispatchEvent(new Event('visibilitychange'))"
    await page.run(away.format('true'))
    g = await page.gt()
    check('the page hidden: the microphone is let go of, and its bars are dark', [g['running'], g['stopped'], await state(0), g['msg'], await page.js(lit)],
          [False, 'hidden', 'ended', 'Mikrofonen stängdes när du lämnade sidan. Tryck på Starta för att fortsätta.', 0])
    check('…its sound closed, the screen free to go dark', [await page.until("T.contexts.filter(c => c.sampleRate === 44100).every(c => c.state === 'closed')"), await page.js('T.awake')],
          [True, ['screen', 'released']])
    await page.run(away.format('false'))
    check('…and shown again: it opens by itself', [await page.until('GT.inspect().running'), await page.js('window.__gum.length')], [True, 2])
    await page.until(f'{lit} >= 3 && GT.inspect().active === 0')
    await page.click('#gt-start')
    g = await page.gt()
    check('Stoppa closes it', [g['running'], g['stopped'], await state(1), g['msg']], [False, 'user', 'ended', 'Mikrofonen är avstängd. Tryck på Starta för att fortsätta.'])
    check('…and nothing of the last string is left: the meter\'s mark in the middle, the bars dark, Starta on the button',
          [g['active'], g['cents'], g['mark'], await page.js(lit), await page.js("document.getElementById('gt-start').textContent.trim()")], [None, '', 0, 0, 'Starta'])
    await page.run(away.format('true'))
    await page.run(away.format('false'))
    await page.frames(5)
    check('…and left so, it stays closed when the page is hidden and shown', [(await page.gt())['running'], await page.js('window.__gum.length')], [False, 2])

    # left, and stopped, while something is still on its way
    await page.run("""T.door = new Promise(r => { T.open = r; });
      (d => { const own = d.getUserMedia; d.getUserMedia = async c => { const s = await own(c); await T.door; return s; }; })(navigator.mediaDevices);
      (w => { const own = w.request; w.request = async kind => { const lock = await own(kind); await T.key; return lock; }; })(navigator.wakeLock)""")
    await page.click('#gt-start')
    await page.run(away.format('true'))
    await page.run('T.open()')
    await page.until('GT.inspect().starting', False)
    g = await page.gt()
    check('the page left while the microphone was being opened: it is let go of as it comes', [g['running'], g['stopped'], await page.js('window.__gum.length'), await state(2)],
          [False, 'hidden', 3, 'ended'])
    await page.run('T.awake = []; T.key = new Promise(r => { T.turn = r; })')
    await page.run(away.format('false'))
    check('…and opened when the page is shown', [await page.until('GT.inspect().running'), await page.js('window.__gum.length')], [True, 4])
    await page.until('T.awake.length', 1)
    await page.click('#gt-start')
    await page.run('T.turn()')
    check('stopped before the screen\'s lock had come: that is let go of too', await page.until('T.awake', ['screen', 'released']), ['screen', 'released'])

    # sound taken away while listening (a call, another app), and given back
    # when it is asked for (the state is a stand-in: how soon the real one
    # comes back is up to the computer, and the page gives it 1.5 s)
    await page.click('#gt-start')
    await page.until('GT.inspect().running')
    await page.run("""(c => {
      T.asked = 0;
      Object.defineProperty(c, 'state', { configurable: true, get: () => (T.away ? 'suspended' : 'running') });
      c.resume = () => { T.asked++; T.away = false; return Promise.resolve(); };
    })(GT.test.context())""")
    for n, again in ((1, ''), (2, ', and again a while later')):
        await page.run('T.away = true; T.t0 = performance.now()')
        await page.until('performance.now() - T.t0 > 1700')
        check(f'the sound taken away{again}: asked for once, it comes back, and the page listens on', [await page.js('T.asked'), await page.until('GT.inspect().active', 0)], [n, 0])
    await page.run('(c => { delete c.state; delete c.resume; })(GT.test.context())')
    # not given back: a tap is asked for rather than listening to silence
    await page.click('[data-on-click="gt:settings"]')
    await page.run('(c => { c.resume = () => Promise.resolve(); c.suspend(); })(GT.test.context())')
    check('suspended for good: the settings say so', await page.until("document.getElementById('gt-micinfo').textContent.includes(' · ljudet: suspended')"), True)
    await page.click('#gt-settings .gt-dialog-foot [data-on-click="gt:close"]')
    check('…and it stops', await page.until('GT.inspect().running', False), False)
    g = await page.gt()
    check('…and asks for a tap', [g['stopped'], g['msg']], ['tap', 'Tryck på Starta för att börja lyssna.'])

    # a browser that will not start sound without a tap of its own: Starta
    # does not hang on "Startar mikrofonen …"
    await page.run("""(() => {
      const Orig = window.AudioContext;
      window.AudioContext = class extends Orig {
        constructor(o) { super(o); this.suspend(); }
        resume() { return new Promise(() => {}); }
      };
    })()""")
    # looked at, and pressed again, in the same moment as it was pressed
    await page.run("""document.addEventListener('click', () => {
      const e = document.getElementById('gt-start'), d = navigator.mediaDevices, own = d.getUserMedia;
      const was = [e.getAttribute('aria-disabled'), e.textContent.trim(), GT.inspect().msg];
      let more = 0;
      d.getUserMedia = c => { more++; return own.call(d, c); };
      e.click();
      d.getUserMedia = own;
      T.twice = [was, more, GT.inspect().starting];
    }, { once: true })""")
    await page.click('#gt-start')
    check('while it waits the button says so, and pressed again it opens no second microphone and goes on waiting',
          await page.js('T.twice'), [['true', 'Startar …', 'Startar mikrofonen …'], 0, True])
    check('sound that never starts is given up', await page.until('GT.inspect().starting', False), False)
    g = await page.gt()
    check('…and the microphone let go of', [g['running'], g['stopped'], await page.js('window.__gum[window.__gum.length - 1].track.readyState')], [False, 'tap', 'ended'])
    had = await page.js('window.__gum.length')
    await page.run(away.format('true'))
    await page.run(away.format('false'))
    await page.frames(5)
    check('…and not opened again by the page being shown: that takes a tap', [(await page.gt())['starting'], await page.js('window.__gum.length') - had], [False, 0])

    # a browser that will not listen at the microphone's own rate: at the
    # speaker's, then
    for how, body in (('makes no sound of', 'if (o && o.sampleRate) throw new DOMException("no", "NotSupportedError"); super(o);'),
                      ('never starts', 'super(o); if (o && o.sampleRate) { this.suspend(); this.resume = () => new Promise(() => {}); }')):
        await page.load(**phone)
        await page.run(MIC_STUB % freq(40, -20))
        await page.run('T.spy()')
        await page.run('(() => { const Own = window.AudioContext; window.AudioContext = class extends Own { constructor(o) { %s } }; })()' % body)
        await page.click('#gt-start')
        check(f'a browser that {how} the microphone\'s rate: heard at the speaker\'s', [await page.until('GT.inspect().active', 0),
              await page.js("[GT.test.context() === T.contexts[0], GT.inspect().sampleRate !== 44100, T.contexts.slice(1).every(c => c.state === 'closed')]")], [0, [True, True, True]])
        await page.click('#gt-start')

    # a microphone that gives nothing at all: the page says so, and listens
    # on until sound comes
    await page.load(**phone)
    await page.run(MIC_STUB % freq(40, -20))
    await page.run('window.__silent = true')
    await page.run("""(e => {
      T.saidAt = {};
      new MutationObserver(() => { T.saidAt[e.textContent] = T.saidAt[e.textContent] || performance.now(); }).observe(e, { childList: true });
    })(document.getElementById('gt-msg'))""")
    await page.click('#gt-start')
    check('nothing at all coming in: the page says so', await page.until('GT.inspect().silent'), True)
    check('…but gives it two and a half seconds first', await page.js(f'T.saidAt[{json.dumps(SILENT)}] - T.saidAt[{json.dumps(ANY)}] > 2450'), True)
    g = await page.gt()
    check('…and listens on', [g['running'], g['msg'], g['msgState']], [True, SILENT, 'error'])
    await page.click('#gt-start')
    await page.run("T.listen('gt-msg')")
    await page.click('#gt-start')
    await page.until('GT.inspect().running')
    check('stopped and started: not said before it is known', (await page.js('T.said()'))[:2], ['Startar mikrofonen …', ANY])
    await page.until('GT.inspect().silent')
    await page.run('window.__gum[1].gain.gain.value = 1')
    check('sound after all: the note goes and the string is heard', await page.until('(g => [g.active, g.silent])(GT.inspect())', [0, False]), [0, False])

    # unplugged, or taken back in the browser, while the page listens
    await page.load(**phone)
    await page.run(MIC_STUB % freq(40, -20))
    await page.run('T.spy()')
    await page.click('#gt-start')
    await page.until('GT.inspect().active', 0)
    await page.run("T.listen('gt-say')")
    await page.run("window.__gum[0].track.dispatchEvent(new Event('ended'))")
    g = await page.gt()
    lost = 'Mikrofonen kopplades bort. Se efter att den sitter i och är tillåten, och tryck på Starta.'
    check('the microphone unplugged: the page stops, says so, and Starta is there', [g['running'], g['stopped'], g['msg'], g['msgState'], g['active'], await page.js("document.getElementById('gt-start').textContent.trim()")],
          [False, 'lost', lost, 'error', None, 'Starta'])
    check('…and tells a screen reader', await page.js('T.said()'), [lost])
    check('…its sound closed', await page.until("T.contexts.every(c => c.state === 'closed')"), True)
    await page.click('#gt-start')
    check('…and it starts again', await page.until('GT.inspect().active', 0), 0)
    await page.run("window.__gum[0].track.dispatchEvent(new Event('ended'))")
    check('what the microphone before this one does is none of its business', (await page.gt())['running'], True)

    # muted while the page listens: by the browser, which says so, and by something that does not
    await page.js('T.said()')
    muted = "Object.defineProperty(window.__gum[1].track, 'muted', {{ configurable: true, get: () => {} }}); window.__gum[1].gain.gain.value = {}"
    await page.run(muted.format('true', 0))
    check('muted in the browser: the page says so', [await page.until('GT.inspect().silence', 'muted'), (await page.gt())['msg'], (await page.gt())['msgState']],
          ['muted', 'Mikrofonen är avstängd i webbläsaren eller datorn. Slå på den där.', 'error'])
    check('…to a screen reader too', (await page.js('T.said()'))[-1:], ['Mikrofonen är avstängd i webbläsaren eller datorn. Slå på den där.'])
    await page.run(muted.format('false', 1))
    check('…and listens on when it is not', await page.until('(g => [g.silence, g.active])(GT.inspect())', [None, 0]), [None, 0])
    await page.run('T.t0 = performance.now(); window.__gum[1].gain.gain.value = 0')
    after = await page.js("(async () => { while (!GT.inspect().silence && performance.now() - T.t0 < 30000) await new Promise(r => setTimeout(r, 20)); return performance.now() - T.t0; })()")
    g = await page.gt()
    check('nothing but zeros after it has worked: what to do stands there still, and under it a question', [g['silence'], g['msg'], g['hint'], g['running']], ['now', ANY, 'Inget ljud kommer från mikrofonen. Är den avstängd?', True])
    check('…not before six seconds of it: some microphones send nothing in a quiet room', 5900 < after < 29000, True)
    await page.run('window.__gum[1].gain.gain.value = 1')
    check('…and sound again: the question goes and the string is heard', await page.until('(g => [g.silence, g.active])(GT.inspect())', [None, 0]), [None, 0])
    await page.click('#gt-start')

    # the browser asks, and nobody answers
    await page.load(**phone)
    await page.run(MIC_STUB % freq(40, -20))
    await page.run('T.spy()')
    await page.run("(d => { const own = d.getUserMedia; T.answers = []; d.getUserMedia = c => new Promise(yes => { T.answers.push(async () => yes(await own(c))); }); })(navigator.mediaDevices)")
    await page.run("T.listen('gt-say')")
    await page.click('#gt-start')
    asks = 'Frågar webbläsaren om sidan får använda mikrofonen? Tryck på Tillåt.'
    button = "(e => [e.textContent.trim(), e.getAttribute('aria-disabled')])(document.getElementById('gt-start'))"
    check('a question left open: the page says what the browser is waiting for, and the button takes it back',
          [await page.until('GT.inspect().asking'), (await page.gt())['hint'], await page.js(button), await page.js('T.said()')], [True, asks, ['Avbryt', 'false'], [asks]])
    await page.run('T.answers[0]()')
    check('…answered after all: it listens', [await page.until('GT.inspect().active', 0), (await page.gt())['asking']], [0, False])
    await page.click('#gt-start')
    await page.click('#gt-start')
    await page.until('GT.inspect().asking')
    await page.click('#gt-start')
    g = await page.gt()
    check('Avbryt: as it was before Starta', [g['starting'], g['running'], g['error'], g['msg'], await page.js(button)], [False, False, None, START, ['Starta', 'false']])
    check('…the sound opened for it closed', await page.until("T.contexts.every(c => c.state === 'closed')"), True)
    await page.click('#gt-start')
    await page.run('T.answers[1]()')
    check('…and a microphone that is allowed after that is let go of at once', [await page.until('window.__gum.length', 2), await page.until('window.__gum[1].track.readyState', 'ended')], [2, 'ended'])
    check('…though the page is starting again', (await page.gt())['starting'], True)
    await page.run('T.answers[2]()')
    check('…which that does not disturb', [await page.until('GT.inspect().active', 0), await state(2)], [0, 'live'])
    await page.click('#gt-start')

    # a microphone that opens, and a browser that will not listen to it
    await page.load(**phone)
    await page.run(MIC_STUB % freq(40, -20))
    await page.run('T.spy()')
    await page.run("T.listens = AudioContext.prototype.createMediaStreamSource; AudioContext.prototype.createMediaStreamSource = () => { throw new DOMException('no', 'NotSupportedError'); }")
    await page.click('#gt-start')
    check('a microphone that the browser will not listen to: the page says so, lets go of it, and can be started again',
          [await page.until('GT.inspect().msgState', 'error'), (await page.gt())['msg'], await state(0), await page.js(button), await page.until("T.contexts.every(c => c.state === 'closed')")],
          ['error', 'Mikrofonen gick inte att starta.', 'ended', ['Starta', 'false'], True])
    await page.run('AudioContext.prototype.createMediaStreamSource = T.listens')
    await page.click('#gt-start')
    check('…and is', await page.until('GT.inspect().active', 0), 0)
    await page.click('#gt-start')

    # more than one microphone
    await page.load(**phone)
    await page.run(MIC_STUB % freq(40, -20))
    await page.run("window.__inputs = ['Inbyggd mikrofon', 'USB-mikrofon']")
    await page.click('#gt-start')
    await page.until('GT.inspect().running')
    await page.click('[data-on-click="gt:settings"]')
    check('two microphones: a choice of them', [await page.until("document.getElementById('gt-microw').checkVisibility()"),
                                                await page.js("[...document.getElementById('gt-mic').options].map(o => [o.value, o.textContent])")],
          [True, [['', 'Webbläsarens val'], ['mic-0', 'Inbyggd mikrofon'], ['mic-1', 'USB-mikrofon']]])
    await page.run("(s => { s.value = 'mic-1'; s.dispatchEvent(new Event('change', { bubbles: true })); })(document.getElementById('gt-mic'))")
    check('the other one chosen: opened at once, by its name', [await page.until('window.__gum.length', 2), await page.js('window.__gum[1].constraints'), await state(0)],
          [2, {'audio': dict(RAW, deviceId={'ideal': 'mic-1'})}, 'ended'])
    check('…and chosen still', [await page.until('GT.inspect().running'), await page.until("document.getElementById('gt-mic').value", 'mic-1'),
                                (await page.js("JSON.parse(localStorage.getItem('gitarr.settings'))"))['mic']], [True, 'mic-1', 'mic-1'])
    await page.run('GT.test.stop()')


async def refused(page):
    """A microphone that will not open."""
    check = page.check
    await page.load()
    await page.run('T.spy()')
    told, wants = [], []
    for names, want in ((('NotAllowedError', 'SecurityError', 'PermissionDeniedError'),
                         REFUSED),
                        (('NotFoundError', 'OverconstrainedError', 'DevicesNotFoundError'), 'Hittade ingen mikrofon. Koppla in en och tryck på Starta igen.'),
                        (('NotReadableError', 'AbortError', 'TrackStartError'), 'Mikrofonen gick inte att starta. Den kanske används av en annan app.'),
                        (('TypeError',), 'Mikrofonen gick inte att starta.')):
        for name in names:
            await page.run(f"T.asked = false; navigator.mediaDevices.getUserMedia = () => {{ T.asked = true; return Promise.reject(new DOMException('no', '{name}')); }}")
            await page.click('#gt-start')
            wants.append(want)
            await page.until('T.asked && !GT.inspect().starting')
            g = await page.gt()
            check(f'{name}: says so, and Starta can be pressed again', [g['msg'], g['msgState'], g['running'], await page.js("document.getElementById('gt-start').getAttribute('aria-disabled')")],
                  [want, 'error', False, 'false'])
            told.append(await page.js("document.getElementById('gt-say').textContent"))
    check('…each time to a screen reader too, the same words as well', [t.rstrip('\u00a0') for t in told] == wants and all(a != b for a, b in zip(told, told[1:])), True)
    check('…and the sound opened for each try is closed', await page.until("T.contexts.length === 10 && T.contexts.every(c => c.state === 'closed')"), True)
    await page.shot('desk-refused.png')
    await page.run('Object.defineProperty(navigator, "mediaDevices", { configurable: true, get: () => undefined })')
    await page.click('#gt-start')
    check('a browser with no microphones: says so', (await page.gt())['msg'], 'Den här webbläsaren kan inte lyssna via mikrofonen.')
    await page.run("Object.defineProperty(window, 'isSecureContext', { configurable: true, value: false })")
    await page.click('#gt-start')
    check('…and so does a page that did not come over https', (await page.gt())['msg'], 'Mikrofonen fungerar bara när sidan öppnas över https.')


async def played(page):
    """The real audio path, a buffer in place of the microphone, and a
    microphone that hears no guitar."""
    check = page.check
    await page.load()
    await page.run("navigator.mediaDevices.getUserMedia = () => Promise.reject(new DOMException('no', 'NotAllowedError'))")
    await page.click('#gt-start')
    said = await page.until('GT.inspect().msgState', 'error')
    await page.run(MIC_STUB % freq(40, -20))
    await page.click('#gt-start')
    check('a microphone refused, and then allowed after all: it listens, and the refusal is forgotten',
          [said, await page.until('GT.inspect().active', 0), (await page.gt())['msgState']], ['error', 0, 'off'])

    # A tap first, as a person gives one: a browser starts a page's sound only
    # after it.
    await page.load()
    await page.click('.gt-tuning')
    await page.click('#gt-tunings .gt-dialog-foot [data-on-click="gt:close"]')
    await page.run('T.spy()')
    state = await page.js(f'GT.test.play(GT_SYNTH.pluck({{ sr: 48000, f0: {freq(45, -15)}, dur: 1.5, hp: 150 }}), 48000, true)')
    check('played through Web Audio: the sound runs', state, 'running')
    check('…and the analyser and the frame loop hear an A, 15 cents flat (±2)',
          await page.until("(g => g.active === 1 && Math.abs(Number(g.cents.replace('\u2212', '-').replace(' cent', '')) + 15) <= 2 && g.sampleRate)(GT.inspect())", 48000), 48000)
    check('through a high-pass at 50 Hz and an analyser that holds a whole reading, and to the loudspeaker as nothing', await page.js('T.way(GT.test.context())'),
          ['AudioBufferSource > BiquadFilter highpass 50', 'BiquadFilter highpass 50 > Analyser', 'Analyser > Gain 0', 'Gain 0 > AudioDestination'])
    await page.run('GT.test.idleAfter(1000); T.t0 = performance.now()')
    await page.until('performance.now() - T.t0 > 2500')
    check('strings heard all the time: it goes on past the idle time', [(await page.gt())[k] for k in ('running', 'active')], [True, 1])
    idle = 'Mikrofonen stängdes efter tre minuter utan gitarrljud. Tryck på Starta för att fortsätta.'
    for again in ('', ', opened once more'):
        lasted = await page.js("""(async () => {
          GT.test.play(new Float32Array(48000), 48000, true);
          const t0 = performance.now();
          while (GT.inspect().running && performance.now() - t0 < 20000) await new Promise(r => setTimeout(r, 20));
          return performance.now() - t0;
        })()""")
        g = await page.gt()
        check(f'no string heard for the idle time{again}: the microphone closes, no sooner, and says why', [g['stopped'], g['msg'], 990 <= lasted < 19000], ['idle', idle, True])
    on = await page.js("""(async () => {
      const wait = async f => { while (f()) await new Promise(r => setTimeout(r, 4)); }, tone = document.getElementById('gt-tone');
      GT.test.idleAfter(2000);
      GT.test.play(new Float32Array(48000), 48000, true);
      tone.click();
      const t0 = performance.now();
      await wait(() => performance.now() - t0 < 2600 || !GT.inspect().deaf);
      tone.click();
      await wait(() => GT.inspect().deaf);
      return GT.inspect().running;
    })()""")
    check('a tone played meanwhile, longer than that: the time is counted from the end of it', on, True)
    await page.run('GT.test.idleAfter(0)')
    runs = await page.js("""(async () => {
      GT.test.play(new Float32Array(48000), 48000, true);
      const runs = [];
      for (const s of [165, 20]) {
        T.later(1000 * s);
        for (let n = 0; n < 12; n++) await new Promise(requestAnimationFrame);
        runs.push(GT.inspect().running);
      }
      return runs;
    })()""")
    check('…and that is after the three minutes it speaks of: not yet after 165 seconds, but 20 later', runs, [True, False])
    was = (await page.js('T.knocks([0.5, 1.4, 2.3, 3.2], 4)'))['hint']
    await page.js('GT.test.play(T.signal([], 1, 48000), 48000, true)')
    check('knocks heard before it opened are none of its business', [was, (await page.gt())['hint']], ['Hör något, men ingen tydlig ton. Kom närmare gitarren.', ''])


PHONES = [(390, 664, 'iPhone upright'), (844, 340, 'iPhone on its side'), (375, 548, 'iPhone SE upright'), (667, 325, 'iPhone SE on its side'),
          (360, 560, 'small Android upright'), (320, 520, 'narrowest phone'), (430, 830, 'large phone, no browser bars')]


async def fits(page, width, height, label, mobile=True, least=29.5):
    """A size of screen, with the longest texts there are in each mode; no key
    under `least` pixels."""
    check = page.check
    tick = lambda s: page.run(f'document.querySelector({json.dumps(s)}).click()')
    whole = lambda what: page.js(PICTURE.replace('29.5', str(least)))
    await page.load(width=width, height=height, mobile=mobile)
    places = "['#gt-guitar', '#gt-meter', '.gt-controls'].map(s => (b => [b.left, b.top, b.width, b.height].map(Math.round))(document.querySelector(s).getBoundingClientRect()))"
    got, stands = [await whole('at the start')], [await page.js(places)]
    await page.pluck(0, -80)
    got.append(await whole('far out'))
    stands.append(await page.js(places))
    for i in range(6):
        await page.pluck(i, 95 if i else 0)
    got.append(await whole('is it the right string'))
    stands.append(await page.js(places))
    check(f'{label} ({width} × {height}): whole at the start, with a string far out, with numbers beside the keys', got, [[], [], []])
    check(f'{label}: the picture, the meter and the buttons stay where they are whatever is said', stands[1:], stands[:1] * 2)
    await page.shot(f'phone-{width}x{height}.png')
    # in order, all in tune
    await tick('#gt-order')
    got = [await whole('in order')]
    for i in (0, 1, 2, 3, 4, 5):
        await page.run(f'T.hear([{{ f0: {freq(STANDARD[i])} }}], 1, 3000)')
    got.append(await whole('done'))
    check(f'{label}: in order, and with all six in tune', [got, (await page.gt())['done']], [[[], []], True])
    # six in a row, the longest name, a capo and another concert pitch
    await tick('[data-on-click="gt:tunings"]')
    await tick('#gt-tunings input[value="double-drop-d"]')
    for _ in range(3):
        await tick('#gt-tunings [data-on-click="gt:capo"][data-by="1"]')
    await tick('#gt-tunings [data-on-click="gt:a4"][data-by="1"]')
    await tick('#gt-tunings [data-on-click="gt:close"]')
    await tick('[data-on-click="gt:settings"]')
    got = []
    for lefty in (False, True):
        for head in ('3+3', '6'):
            await tick(f'#gt-settings input[value="{head}"]')
            for i, m in enumerate((38, 45, 50, 55, 59, 62)):
                await page.run(f'T.hear([{{ f0: {freq(m + 3, 60, 441)} }}], 0.9, 3000)')
            await tick('#gt-settings [data-on-click="gt:close"]')
            got.append(await whole(head))
            if head == '6' and not lefty:
                await page.shot(f'phone-{width}x{height}-row.png')
            await tick('[data-on-click="gt:settings"]')
        await tick('#gt-settings input[name="lefty"]')
    await tick('#gt-settings [data-on-click="gt:close"]')
    check(f'{label}: whole with either head, either hand, the longest name, a capo and A at 441 Hz', got, [[]] * 4)
    # any note
    await tick('[data-on-click="gt:tunings"]')
    await tick('#gt-tunings input[value="notes"]')
    await tick('#gt-tunings [data-on-click="gt:close"]')
    got = [await whole('ring')]
    await page.hear([{'f0': freq(66, 40, 441)}])
    got.append(await whole('ring, F sharp'))
    check(f'{label}: whole with the ring', got, [[], []])
    await page.shot(f'phone-{width}x{height}-ring.png')
    # the dialogs
    await tick('[data-on-click="gt:tunings"]')
    await tick('#gt-tunings input[value="own"]')
    await tick('#gt-tunings [data-on-click="gt:close"]')
    bad = []
    for d in ('tunings', 'settings', 'help'):
        await tick(f'[data-on-click="gt:{d}"]')
        bad += await page.js(f"""(d => {{
          const out = [], b = d.getBoundingClientRect(), body = d.querySelector('.gt-dialog-body');
          if (b.top < 0 || b.left < 0 || b.bottom > innerHeight + 0.5 || b.right > innerWidth + 0.5) out.push(d.id + ' is not all on the screen');
          if (body.scrollWidth > body.clientWidth) out.push(d.id + ' scrolls sideways');
          if (b.height > Math.min(0.86 * innerHeight, 760) + 1) out.push(`${{d.id}} is ${{Math.round(b.height)}} px high`);
          for (const e of d.querySelectorAll('.gt-choice, .gt-step, .gt-stepper, .gt-own-string, label, h2, select')) {{
            const r = e.getBoundingClientRect(), k = body.contains(e) ? body.getBoundingClientRect() : b;
            // the colour behind a choice reaches into the margin, a row of buttons does not
            const free = e.closest('.gt-stepper, .gt-own-string') ? parseFloat(getComputedStyle(body).paddingRight) : 0;
            if (e.checkVisibility() && (r.left < k.left + free - 0.5 || r.right > k.right - free + 0.5)) out.push(`${{e.textContent.trim().slice(0, 20)}} reaches out of ${{d.id}}`);
          }}
          for (const e of d.querySelectorAll('select, input:not([type=radio]):not([type=checkbox])')) if (parseFloat(getComputedStyle(e).fontSize) < 16) out.push('a field under 16 px, which an iPhone zooms in on');
          const foot = [...d.querySelectorAll('[data-on-click="gt:close"]')].pop(), top = d.querySelector('.gt-dialog-head').getBoundingClientRect();
          body.scrollTop = body.scrollHeight;
          const f = foot.getBoundingClientRect();
          if (f.bottom > b.bottom + 0.5 || f.top < b.top) out.push(d.id + ': its last button cannot be reached');
          if (d.querySelector('.gt-dialog-head').getBoundingClientRect().top !== top.top) out.push(d.id + ': its head scrolls away');
          return out;
        }})(document.getElementById('gt-{d}'))""")
        await page.shot(f'phone-{width}x{height}-{d}.png')
        await tick(f'#gt-{d} [data-on-click="gt:close"]')
    check(f'{label}: the three dialogs fit, and scroll to their ends', bad, [])


async def phones(page):
    """Phones upright and on their sides: one screen, no scrolling."""
    for w, h, label in PHONES[:4]:
        await fits(page, w, h, label)
    st = await page.js(CHROME)
    page.check('a phone shows no header or footer of the site\'s: the bar has the brand and the theme switch',
               [st[k] for k in ('header', 'footer', 'brand', 'theme', 'help', 'settings', 'howto', 'words')], [False, False, True, True, True, True, False, False])
    still = await page.js('[getComputedStyle(document.documentElement).touchAction, getComputedStyle(document.documentElement).overflow, getComputedStyle(document.body).position]')
    page.check('the page cannot be dragged about or zoomed by a double tap', still, ['manipulation', 'hidden', 'fixed'])
    await page.load(width=390, height=664, mobile=True)
    await page.run("localStorage.setItem('kvot.full.gitarr', '1')")
    await page.again()
    title = "[document.documentElement.classList.contains('kvot-full'), document.querySelector('.gt-title').checkVisibility(), document.querySelector('.kvot-fullwin button').checkVisibility()]"
    page.check('a window left in full and then made as narrow as a phone keeps the title, and has no button for it', await page.js(title), [True, True, False])


async def tablets(page):
    """The other phones, tablets and small windows."""
    for w, h, label in PHONES[4:]:
        await fits(page, w, h, label)
    # A tablet upright keeps the site's header and footer but stacks the
    # guitar over the panel, as a phone does: in two columns the guitar was a
    # thin strip.
    await fits(page, 820, 1180, 'tablet upright')
    stacked = "(() => { const g = document.getElementById('gt-guitar').getBoundingClientRect(), p = document.getElementById('gt-panel').getBoundingClientRect(); return [p.top >= g.bottom - 1, g.height > 600]; })()"
    st = await page.js(CHROME)
    page.check('tablet upright: header and footer shown, the guitar large and over the panel', [st['header'], st['footer'], await page.js(stacked)], [True, True, [True, True]])
    await fits(page, 1180, 820, 'tablet on its side')
    page.check('tablet on its side: side by side', (await page.js(stacked))[0], False)
    await fits(page, 1280, 620, 'low laptop window', mobile=False)
    over = []
    for h in (900, 768, 766, 765, 740, 700, 660, 600, 581, 580, 540, 501, 500, 460):
        await page.call('Emulation.setDeviceMetricsOverride', {'width': 1100, 'height': h, 'deviceScaleFactor': 1, 'mobile': False})
        await page.until('innerHeight', h)
        over += [f'{h}: {p}' for p in await page.js(PICTURE)]
    page.check('a window of any height from 460 to 900 px: whole, and nothing scrolls', over, [])
    # the full window, without the site's header and footer
    await page.load(width=1280, height=720)
    await page.click('.gt-top-end .kvot-fullwin button')
    await page.until("document.documentElement.classList.contains('kvot-full')")
    st = await page.js(CHROME)
    page.check('the full window: no header or footer, the brand and the theme switch in the bar, the picture whole',
               [st['header'], st['footer'], st['brand'], st['theme'], await page.js(PICTURE)], [False, False, True, True, []])
    page.check('…and its heading, for a screen reader only', await page.js("[...document.querySelectorAll('h1')].filter(h => h.checkVisibility()).map(h => [h.textContent, h.getBoundingClientRect().width])"), [['Gitarrstämmare', 1]])


async def small(page):
    """Windows wider than high and narrower than most phones on their side, and
    the name beside the mark."""
    check = page.check
    await fits(page, 568, 320, 'small phone on its side')
    await fits(page, 412, 360, 'half the screen of a phone held upright', least=23.5)
    await fits(page, 344, 740, 'a fold\'s cover')
    size = lambda w, h: page.call('Emulation.setDeviceMetricsOverride', {'width': w, 'height': h, 'deviceScaleFactor': 1, 'mobile': True})
    # pressed where they are, which is not outside the screen
    reach = """(() => {
      const c = document.querySelector('.gt-content'), out = c.scrollWidth > c.clientWidth ? [`slides ${c.scrollWidth - c.clientWidth} px sideways`] : [];
      for (const e of document.querySelectorAll('#gt-start, #gt-tone, #gt-auto, #gt-order, .gt-tuning, .gt-top-end > .gt-iconbtn, .gt-key')) {
        (e.matches('.gt-key') ? e.querySelector('.gt-key-face') : e).scrollIntoView({ block: 'nearest' });
        const b = (e.querySelector('.gt-key-face') || e).getBoundingClientRect(), at = document.elementFromPoint((b.left + b.right) / 2, (b.top + b.bottom) / 2);
        if (!at || !(e === at || e.contains(at))) out.push(`${e.id || e.getAttribute('aria-label') || 'the tuning'} is out of reach`);
      }
      c.scrollTop = 0;
      return out;
    })()"""
    await page.load(width=640, height=340, mobile=True)
    await page.pluck(3, 70)
    got, sizes = [], [(w, h) for w in (360, 430, 480, 519, 520, 568, 610, 640, 641) for h in (267, 300, 341, 400) if w > h]
    for w, h in sizes:
        await size(w, h)
        await page.until('[innerWidth, innerHeight]', [w, h])
        got += [f'{w} x {h}: {t}' for t in await page.js(reach)]
    check(f'{len(sizes)} low windows from 360 to 641 px wide: nothing slides sideways, and all there is to press can be', got, [])
    # the lowest there are: an old iPhone SE on its side in Safari is 568 x 232
    await page.load(width=640, height=340, mobile=True)
    for i in range(6):
        await page.pluck(i, 0)
    got = []
    for w, h in ((344, 341), (360, 330), (412, 360), (520, 232), (520, 260), (568, 232), (568, 260), (640, 232), (640, 300)):
        await size(w, h)
        await page.until('[innerWidth, innerHeight]', [w, h])
        got += [f'{w} x {h}: {t}' for t in await page.js(PICTURE) if 'covered' in t or 'cut off' in t or 'sideways' in t]
    check('all six in tune in the lowest windows: what says so lies over no key', got, [])
    # the name is whole at every width, and where the reader has chosen larger letters
    cut = "(e => e.scrollWidth > e.clientWidth && `${innerWidth} px: cut`)(document.querySelector('.gt-title'))"
    got = []
    for letters in (16, 20, 24, 32):
        await page.run(f"document.documentElement.style.fontSize = '{letters}px'")
        for w in (*range(320, 352, 3), 360, 375, 381, 390, 412, 430, 600, 667, 740):
            await size(w, 700 if w < 600 else 360)
            await page.until('innerWidth', w)
            got += [f'letters of {letters} px, {c}' for c in [await page.js(cut)] if c]
    check('the name beside the mark is never cut short: 320 to 740 px wide, letters up to twice as large', got, [])
    await page.load(width=390, height=664, mobile=True)
    check('…and on most phones as large as ever', round(await page.js("parseFloat(getComputedStyle(document.querySelector('.gt-title')).fontSize)"), 2), 23.2)


class Trouble(http.server.BaseHTTPRequestHandler):
    """A server that is in trouble, whatever it is asked."""
    asked = 0

    def do_GET(self):
        Trouble.asked += 1
        self.send_error(503)

    def log_message(self, *a):
        pass


async def offline(page):
    """The copy that answers when there is no network."""
    check = page.check
    site = tempfile.mkdtemp(prefix='gitarr-offline-')
    for name in ('gitarr', 'resources', 'vendors', 'gitarr-sw.js', 'robots.txt', 'index.html'):
        os.symlink(os.path.join(SITE, name), os.path.join(site, name))
    html = open(os.path.join(SITE, 'gitarr.html'), encoding='utf-8').read()

    def put(text):
        with open(os.path.join(site, 'gitarr.html'), 'w', encoding='utf-8') as f:
            f.write(text)
    put(html)
    with socket.socket() as s:
        s.bind(('127.0.0.1', 0))
        port = s.getsockname()[1]
    origin = f'http://127.0.0.1:{port}'

    async def serve():
        p = subprocess.Popen([sys.executable, os.path.join(ROOT, 'resources/tests/serve.py'), str(port), '--directory', site], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        end = time.monotonic() + LIMIT
        while time.monotonic() < end:
            try:
                (await asyncio.to_thread(urllib.request.urlopen, f'{origin}/gitarr.html', None, 5)).read()
                return p
            except OSError:
                await asyncio.sleep(0.05)
        down(p)
        raise RuntimeError('the server did not start')

    def down(p):
        p.kill()
        p.wait()

    async def anew(path='/gitarr.html'):
        await page.call('Network.clearBrowserCache')
        began = time.monotonic()
        await page.again(origin, path)
        return time.monotonic() - began

    kept = """(async () => {
      const have = new Set((await (await caches.open('gitarr-v1')).keys()).map(r => r.url));
      return navigator.serviceWorker.controller !== null && [new URL('./gitarr.html', location.href).href, ...performance.getEntriesByType('resource').map(e => e.name)]
        .filter(u => u.startsWith(location.origin) && !u.endsWith('/gitarr-sw.js')).every(u => have.has(u));
    })()"""
    server = None
    try:
        server = await serve()
        await page.load(origin=origin)
        check('the first visit: all that the page is made of is kept', await page.until(kept), True)
        scope = await page.js('navigator.serviceWorker.getRegistrations().then(r => r.map(x => new URL(x.scope).pathname))')
        check('…by a worker for the addresses that begin with /gitarr', scope, ['/gitarr'])

        down(server)
        for path in ('/gitarr.html', '/gitarr'):
            await anew(path)
            looks = await page.js("""[document.title, getComputedStyle(document.getElementById('gt')).display, document.querySelectorAll('.gt-head .gt-logo').length,
              document.fonts.check('16px "IBM Plex Sans"'), !!document.querySelector('body > header').textContent.trim()]""")
            check(f'no network: {path} comes up whole', looks, ['Gitarrstämmare — kvot ab', 'grid', 1, True, True])
        g = await page.pluck(1, -25)
        check('…and hears', [g['active'], g['msg']], [1, LOW])
        gone = await page.call('Page.navigate', {'url': f'{origin}/index.html'})
        check('no other page of the site is its concern', 'errorText' in gone, True)

        # a network that takes the request and never answers
        with socket.socket() as s:
            s.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
            s.bind(('127.0.0.1', port))
            s.listen(64)
            took = await anew()
        check('a network that never answers: the page comes up all the same', (await page.gt())['letters'], list('EADGBE'))
        slow = await page.js("performance.getEntriesByType('resource').filter(e => e.name.startsWith(location.origin) && e.duration > 3800).map(e => e.name.split('/').pop())")
        check('…and only the page itself is waited for, not each of its files', [slow, took >= 3.9], [[], True])
        page.lines.append(f'      (after {took:.1f} s)')

        # The connection gone between a newer page and its files: the page is
        # kept, one of its files only as it was before.
        stamp = html.split('gitarr-tone.js?v=')[1].split('"')[0]
        stamps = "(async () => (await (await caches.open('gitarr-v1')).keys()).map(r => r.url).filter(u => u.includes('gitarr-tone.js')).map(u => u.split('?v=')[1]))()"
        await page.js("""(async () => {
          const c = await caches.open('gitarr-v1'), key = new URL('./gitarr.html', location.href).href, t = await (await c.match(key)).text();
          await c.put(key, new Response(t.replace('<title>', '<title>Nyare ').replace('gitarr-tone.js?v=', 'gitarr-tone.js?v=1'), { headers: { 'content-type': 'text/html; charset=utf-8' } }));
        })()""")
        await anew()
        await page.until('GT.inspect().copied')             # the page has put in what it puts in
        check('a newer page kept without one of its files: it comes up whole, the earlier file standing in, under its own name only',
              [await page.js('document.title'), await page.js(stamps), (await page.pluck(1, -25))['msg']], ['Nyare Gitarrstämmare — kvot ab', [stamp], LOW])
        with socket.socket() as s:
            s.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
            s.bind(('127.0.0.1', port))
            s.listen(64)
            await anew()
        check('…and so it does on a network that never answers', [await page.js('document.title'), (await page.pluck(1, -25))['msg']], ['Nyare Gitarrstämmare — kvot ab', LOW])

        # The network back, with a newer page and a newer file. For half a
        # minute the copy may answer first, so the first visit may still be the
        # page as it was; the next is what the network has.
        put(html.replace('<title>Gitarrstämmare', '<title>Nyaste gitarrstämmaren').replace('gitarr-tone.js?v=', 'gitarr-tone.js?v=2'))
        server = await serve()
        await anew()
        await page.until("(async () => (await (await (await caches.open('gitarr-v1')).match(new URL('./gitarr.html', location.href).href)).text()).includes('Nyaste'))()")
        await anew()
        check('the network back: what it has is what is shown', await page.js('document.title'), 'Nyaste gitarrstämmaren — kvot ab')
        check('…and kept, the earlier version of a file put out', [await page.until(stamps, [f'2{stamp}']), await page.until(kept)], [[f'2{stamp}'], True])
        down(server)
        await anew()
        check('…so that it is what comes up without a network', await page.js('document.title'), 'Nyaste gitarrstämmaren — kvot ab')

        # a server in trouble
        trouble = http.server.ThreadingHTTPServer(('127.0.0.1', port), Trouble)
        threading.Thread(target=trouble.serve_forever, daemon=True).start()
        await anew()
        check('a server that answers 503: the copy comes up', [await page.js('document.title'), Trouble.asked > 0], ['Nyaste gitarrstämmaren — kvot ab', True])
        trouble.shutdown()
        trouble.server_close()
    finally:
        if server and server.poll() is None:
            down(server)
        shutil.rmtree(site)      # links and one page, all made above


# The files the offline part serves; another folder when a copy of the page is tested.
SITE = os.environ.get('GT_SITE', ROOT)
PARTS = {'look': look, 'tune': tune, 'choose': choose, 'tunings': tunings, 'ring': ring, 'tones': tones, 'keys': keys, 'settings': settings, 'help': help_,
         'microphone': microphone, 'refused': refused, 'played': played, 'phones': phones, 'tablets': tablets, 'small': small, 'offline': offline}


async def main(names):
    unknown = [n for n in names if n not in PARTS]
    if unknown:
        sys.exit(f'no part called {", ".join(unknown)}; there are {", ".join(PARTS)}')
    ver = json.load(urllib.request.urlopen(f'http://127.0.0.1:{CDP}/json/version'))
    ws = await websockets.connect(ver['webSocketDebuggerUrl'], max_size=200 * 1024 * 1024)
    browser = Browser(ws)
    pump = asyncio.create_task(browser.pump())
    gate = asyncio.Semaphore(AT_ONCE)

    async def one(name):
        async with gate:
            page, began = Page(browser, name), time.monotonic()
            try:
                await page.open()
                await PARTS[name](page)
                page.check('no errors in the page', page.errors, [])
            except Exception:
                page.check('ran to its end', traceback.format_exc(limit=3), 'no exception')
            await page.close()
            print(f'── {name} ({time.monotonic() - began:.0f} s)\n' + '\n'.join(page.lines) + '\n', flush=True)
            return page

    pages = await asyncio.gather(*[one(n) for n in (names or PARTS)])
    pump.cancel()
    await ws.close()
    checks, failures = sum(p.checks for p in pages), [f for p in pages for f in p.failures]
    print(f'{checks - len(failures)} of {checks} checks passed')
    if failures:
        print('FAILED:\n  ' + '\n  '.join(failures))
        sys.exit(1)


if __name__ == '__main__':
    asyncio.run(main(sys.argv[1:]))
