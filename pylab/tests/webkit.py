#!/usr/bin/env python3
"""Safari's engine in Chrome's place, for the browser suites in this folder.

    python3 pylab/tests/webkit.py [PORT] [--bars always|overlay] [--private] [--smart]

It listens where Chrome's debugging port would be, 9311 unless another is named,
and does what cdp.py and the suites ask of that port with pages of Safari's
engine: they run as they are, with PYLAB_CDP_PORT set to the port. The pages are
WKWebViews in windows that are on no screen (webkit-page.swift, built with
swiftc as this starts; so this needs a Mac, and Apple's command line tools).
A page opened with own=True has a storage of its own, and all of them go when
this ends, which Ctrl+C does.

    --bars always     scroll bars that take room, as with a mouse at the computer
           overlay    that lie over what scrolls, as on a phone or with a trackpad (the default)
    --private         every page as in a private window
    --smart           quotes and dashes made pretty while typed, as a Mac does it unless told not to

Nothing is heard: before a page's own scripts AudioContext is made one that
reaches no loudspeaker (its sounds end when they would have), and the microphone
one that hums. The clipboard and what is dragged are the program's own.

A script that a test runs in the page counts as a press of the reader's, in
this engine: what Safari does only within a press (the clipboard, a file box, a
sound begun) has to be tried by real keys and presses (test-ui-webkit.py).
"""
import argparse
import asyncio
import base64
import contextlib
import fnmatch
import itertools
import json
import os
import signal
import subprocess
import sys
import tempfile
import traceback
import urllib.parse
import uuid

from websockets.asyncio.server import serve
from websockets.datastructures import Headers
from websockets.exceptions import ConnectionClosed
from websockets.http11 import Response

HERE = os.path.dirname(os.path.abspath(__file__))

# Before a page's own scripts: its errors and warnings, kept until the next
# answer goes out with them; the events of the mouse and the keyboard counted,
# as they come a moment after they are made; and no sound, no microphone.
EARS = r"""(() => {
  const told = window.__webkitTold = [];
  const text = (a) => {
    try { return a instanceof Error ? `${a}\n${a.stack}` : typeof a === 'object' && a ? (a.message || Object.prototype.toString.call(a)) : String(a); } catch (e) { return '?'; }
  };
  for (const [name, kind] of [['error', 'error'], ['warn', 'warning']]) {
    const own = console[name];
    console[name] = function (...a) { told.push([kind, a.map(text)]); return own.apply(console, a); };
  }
  addEventListener('error', (e) => { if (e.message) told.push(['exception', [`${e.message} ${e.filename || ''}:${e.lineno || ''}`]]); }, true);
  addEventListener('unhandledrejection', (e) => told.push(['exception', [`Unhandled: ${text(e.reason)}`]]));

  const came = window.__webkitCame = {};
  for (const kind of ['pointermove', 'pointerdown', 'pointerup', 'keydown', 'keyup', 'wheel']) {
    came[kind] = 0;
    addEventListener(kind, (e) => { if (e.isTrusted) came[kind] += 1; }, { capture: true, passive: true });
  }

  // (as the engine's own: it runs from a press on, or some seconds after one, and not before)
  class Nowhere extends EventTarget {
    constructor(o) { super(); this.sampleRate = (o && o.sampleRate) || 48000; this.state = 'suspended'; this.destination = { channelCount: 2 }; this.t0 = performance.now(); this.timers = new Set(); this.waits = []; setTimeout(() => this.resume()); }
    get currentTime() { return (performance.now() - this.t0) / 1000; }
    resume() {
      return new Promise((r) => {
        this.waits.push(r);
        if (this.state === 'closed' || (this.state !== 'running' && !navigator.userActivation.isActive)) return;
        this.state = 'running';
        for (const w of this.waits.splice(0)) w();
      });
    }
    suspend() { this.state = 'suspended'; return Promise.resolve(); }
    close() { this.state = 'closed'; for (const t of this.timers) clearInterval(t); return Promise.resolve(); }
    createBuffer(numberOfChannels, length, sampleRate) { return new AudioBuffer({ numberOfChannels, length, sampleRate }); }
    createBufferSource() {
      let timer = 0;
      const node = { buffer: null, onended: null, connect() {}, disconnect() {} };
      const end = () => { clearTimeout(timer); if (timer !== null) { timer = null; if (node.onended) node.onended(); } };
      node.start = () => { timer = setTimeout(end, node.buffer.duration * 1000); };
      node.stop = () => { setTimeout(end); };
      return node;
    }
    createMediaStreamSource() { return { connect(to) { if (to.hear) to.hear(); }, disconnect() {} }; }
    createScriptProcessor(length, numberOfChannels) {
      const ctx = this;
      let timer = 0, at = 0;
      return {
        onaudioprocess: null, connect() {}, disconnect() { clearInterval(timer); },
        hear() {
          timer = setInterval(() => {
            const inputBuffer = new AudioBuffer({ numberOfChannels, length, sampleRate: ctx.sampleRate });
            for (let c = 0; c < numberOfChannels; c++) { const d = inputBuffer.getChannelData(c); for (let i = 0; i < length; i++) d[i] = 0.3 * Math.sin((at + i) * 2764.6 / ctx.sampleRate); }
            at += length;
            if (this.onaudioprocess) this.onaudioprocess({ inputBuffer });
          }, length / ctx.sampleRate * 1000);
          ctx.timers.add(timer);
        },
      };
    }
  }
  for (const name of ['AudioContext', 'webkitAudioContext']) Object.defineProperty(window, name, { value: Nowhere, writable: false, configurable: false });
  HTMLMediaElement.prototype.play = () => Promise.resolve();
  // (held on to: what is set on it would go with the next garbage collection)
  const devices = window.__webkitDevices = navigator.mediaDevices;
  if (devices) devices.getUserMedia = async () => ({ getTracks: () => [{ stop() {} }], getAudioTracks: () => [{ stop() {} }] });
})();"""

EVAL = r"""
const told = () => (window.__webkitTold || []).splice(0);
let out;
try { out = await (0, eval)(SRC); }
catch (e) { return JSON.stringify({ told: told(), error: e instanceof Error ? `${e.name}: ${e.message}\n${e.stack}` : String(e) }); }
const type = out === null ? 'object' : typeof out;
return JSON.stringify({ told: told(), type, value: type === 'undefined' || type === 'function' ? undefined : out });
"""

# Until an event has come to the page, or it is clear that the page is not to have it (a scroll bar took it).
CAME = r"""
const n = window.__webkitCame;
if (!n) return '';
const t0 = performance.now();
while (n[KIND] <= WAS && performance.now() - t0 < LONGEST) await new Promise((r) => setTimeout(r, 2));
return '';
"""

# The requests a test answers itself: they are led to this program, which holds them until it does.
HELD = r"""(() => {
  const want = PATTERNS.map((p) => new RegExp('^' + p.replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*').replace(/\?/g, '.') + '$'));
  const to = (u) => (want.some((p) => p.test(u)) ? `http://127.0.0.1:PORT/held/PAGE/${encodeURIComponent(u)}` : u);
  if (window.__webkitHeld) window.__webkitHeld();
  const src = Object.getOwnPropertyDescriptor(HTMLImageElement.prototype, 'src'), own = window.fetch;
  if (!want.length) return 1;
  Object.defineProperty(HTMLImageElement.prototype, 'src', { ...src, set(u) { src.set.call(this, to(String(u))); } });
  window.fetch = (u, o) => own(typeof u === 'string' ? to(u) : u, o);
  window.__webkitHeld = () => { Object.defineProperty(HTMLImageElement.prototype, 'src', src); window.fetch = own; window.__webkitHeld = null; };
  return 1;
})()"""

# There are no fingers on a Mac: a hand as the page would have it from a screen, but for what the browser does with it
# itself (nothing scrolls, no word is marked). Each finger's events go to what it was put down on, or to what has asked
# for them. One that is lifted where it was put down has clicked, unless the page wants nothing made of it.
HAND = r"""((kind, points) => {
  let H = window.__webkitHand;
  if (!H) {
    H = window.__webkitHand = { down: new Map(), n: 7 };
    const own = Element.prototype.setPointerCapture;
    Element.prototype.setPointerCapture = function (id) {
      const f = [...H.down.values()].find((x) => x.n === id);
      if (f) f.held = this;
      else own.call(this, id);
    };
  }
  const now = new Map(points.map((p, i) => [p.id ?? i, p]));
  const touch = (f) => ({ identifier: f.n, target: f.to, clientX: f.x, clientY: f.y, pageX: f.x + scrollX, pageY: f.y + scrollY });
  const at = (f) => ({ clientX: f.x, clientY: f.y, bubbles: true, cancelable: true, composed: true, view: window });
  // (what was pressed may have been drawn anew: a pointer's events go on to what is there now)
  const place = (f) => [f.held, f.to].find((e) => e && e.isConnected) || document.elementFromPoint(f.x, f.y) || document.body;
  const say = (f, pointer, name) => {
    place(f).dispatchEvent(new PointerEvent(pointer, { ...at(f), cancelable: pointer !== 'pointercancel', pointerId: f.n, pointerType: 'touch', isPrimary: f.first,
      button: pointer === 'pointermove' ? -1 : 0, buttons: /down|move/.test(pointer) ? 1 : 0, width: 20, height: 20 }));
    const all = [...H.down.values()].map(touch);
    return f.to.dispatchEvent(Object.assign(new Event(name, { bubbles: true, cancelable: name !== 'touchcancel' }),
      { touches: all, targetTouches: all.filter((t) => t.target === f.to), changedTouches: [touch(f)] }));
  };
  if (kind === 'touchStart') {
    for (const [id, p] of now) {
      if (H.down.has(id)) continue;
      const f = { n: H.n++, x: p.x, y: p.y, x0: p.x, y0: p.y, first: H.down.size === 0, taps: true, to: document.elementFromPoint(p.x, p.y) || document.body };
      H.down.set(id, f);
      if (!say(f, 'pointerdown', 'touchstart')) f.taps = false;
      if (H.down.size > 1) for (const one of H.down.values()) one.taps = false;
    }
  } else if (kind === 'touchMove') {
    for (const [id, p] of now) {
      const f = H.down.get(id);
      if (!f || (f.x === p.x && f.y === p.y)) continue;
      f.x = p.x; f.y = p.y;
      if (Math.hypot(f.x - f.x0, f.y - f.y0) > 10) f.taps = false;
      say(f, 'pointermove', 'touchmove');
    }
  } else {
    for (const [id, f] of [...H.down]) {
      if (now.has(id)) continue;
      H.down.delete(id);
      if (kind === 'touchCancel') { say(f, 'pointercancel', 'touchcancel'); continue; }
      if (!say(f, 'pointerup', 'touchend') || !f.taps) continue;
      for (const name of ['mousemove', 'mousedown', 'mouseup']) f.to.dispatchEvent(new MouseEvent(name, { ...at(f), detail: 1 }));
      f.to.dispatchEvent(new PointerEvent('click', { ...at(f), pointerType: 'touch', detail: 1 }));
    }
  }
})"""

# A key's code on a Mac, and the text that goes with it
KEYS = {'Enter': (36, '\r'), 'Tab': (48, '\t'), ' ': (49, ' '), 'Backspace': (51, '\x7f'), 'Delete': (117, '\uf728'), 'Escape': (53, '\x1b'),
        'ArrowLeft': (123, '\uf702'), 'ArrowRight': (124, '\uf703'), 'ArrowDown': (125, '\uf701'), 'ArrowUp': (126, '\uf700'),
        'Home': (115, '\uf729'), 'End': (119, '\uf72b'), 'PageUp': (116, '\uf72c'), 'PageDown': (121, '\uf72d'), 'ContextMenu': (110, '\uf735')}
KEYS.update({f'F{n}': (code, chr(0xf703 + n)) for n, code in enumerate((122, 120, 99, 118, 96, 97, 98, 100, 101, 109, 103, 111), 1)})
LETTERS = {c: k for k, c in enumerate("asdfhgzxcv\0bqweryt123465=97-80]ou[ip\0lj'k;\\,/nm.")}
LETTERS.update({a: LETTERS[b] for a, b in zip('!@#$%^&*()_+{}|:"<>?', "1234567890-=[]\\;',./")})
SHIFT = 8
# The keys held with others: a key's code, and its bit among the modifiers. They write nothing.
HELD_KEYS = {'Alt': (58, 1), 'Control': (59, 2), 'Meta': (55, 4), 'Shift': (56, SHIFT)}

# The storages one engine is given. While a page is open they add up, those emptied too, and from about the 190th on
# what a page keeps is lost ("Unable to open database file on disk"): the next ones go to another engine beside it.
MOST = 150

# Asked for by every suite, and nothing to do for them
GRANTED = {'Runtime.enable', 'Page.enable', 'Log.enable', 'DOM.enable', 'Network.enable', 'Network.setCacheDisabled', 'Page.bringToFront', 'Page.handleJavaScriptDialog',
           'Emulation.setFocusEmulationEnabled', 'Emulation.setTouchEmulationEnabled', 'Input.setInterceptDrags'}


class Refused(Exception):
    """What a page or this has no answer to."""


def b64(text):
    return base64.b64encode(text.encode()).decode()


class Engine:
    """webkit-page: a line to it, and the line that answers it."""

    async def start(self, program, *how):
        self.program, self.how, self.last, self.waiting = program, how, 0, {}
        self.given, self.emptying, self.leaving, self.ended = set(), set(), False, asyncio.Event()
        self.process = await asyncio.create_subprocess_exec(program, *how, stdin=subprocess.PIPE, stdout=subprocess.PIPE, limit=1 << 28)
        self.reading = asyncio.create_task(self.read())
        return self

    async def read(self):
        while line := await self.process.stdout.readline():
            who, _, text = line.decode().rstrip('\n').partition(' ')
            if who in ('BOX', 'DRAGGED', 'MENU', 'OPENED'):
                asyncio.create_task(said(self, who, text))
                continue
            f = self.waiting.pop(who, None)
            if f and not f.done():
                f.set_result(text)
        for one in self.waiting.values():
            if not one.done():
                one.set_exception(Refused('the engine has ended'))
        if not self.leaving:
            self.ended.set()

    async def ask(self, *words):
        self.last += 1
        who = str(self.last)
        self.waiting[who] = asyncio.get_running_loop().create_future()
        self.process.stdin.write((' '.join([who, *map(str, words)]) + '\n').encode())
        said = await self.waiting[who]
        if said.startswith('!'):
            raise Refused(said[1:])
        return said

    def empty(self, storage):
        task = asyncio.create_task(self.ask('EMPTY', storage))
        self.emptying.add(task)
        task.add_done_callback(self.emptying.discard)

    async def leave(self):
        self.leaving = True
        await asyncio.gather(*self.emptying, return_exceptions=True)
        self.process.stdin.close()
        await self.process.wait()


engines = []           # the last one has the new storages, another that is left the pages still open in its own
turn = asyncio.Lock()
pages = {}
storages = set()       # the UUIDs of those that last, to be taken away at the end
held = {}              # requests that wait for a test's answer
options = None


async def home(storage):
    """The engine that has a storage. A new one is the last engine's, or another's beside it once that has many."""
    for one in engines:
        if storage in one.given:
            return one
    if len(engines[-1].given) >= MOST:
        engines.append(await Engine().start(engines[-1].program, *engines[-1].how))
        print(f'another engine beside the first, after {MOST} storages', flush=True)
    engines[-1].given.add(storage)
    return engines[-1]


async def tidy():
    """An engine that is not the last ends with its last page."""
    async with turn:
        for one in [e for e in engines[:-1] if not any(p.engine is e for p in pages.values())]:
            engines.remove(one)
            await one.leave()


async def end(program):
    for one in engines:
        await one.leave()
    for _ in range(20):   # (the engine's helpers let go of a storage a moment later)
        if not storages or subprocess.run([program, 'forget', *sorted(storages)], timeout=300).returncode == 0:
            return
        await asyncio.sleep(0.5)
    print(f'what the pages kept is still in ~/Library/WebKit/{os.path.basename(program)}')


async def said(engine, who, text):
    """What the engine says by itself."""
    if who == 'MENU':
        print(f'a menu of the engine\'s own: {text}', flush=True)
        return
    number, _, text = text.partition(' ')
    page = next((p for p in pages.values() if p.engine is engine and p.number == number), None)
    if who == 'OPENED' and page:
        await page.tell('Page.windowOpen', {'url': text})
    elif who == 'DRAGGED' and page:
        await page.tell('Input.dragIntercepted', {'data': {'items': [], 'own': True, 'dragOperationsMask': 1}})
    elif text == 'crash':
        print(f'page {number}: its process ended', flush=True)
        if page:
            await page.tell('Runtime.exceptionThrown', {'exceptionDetails': {'text': "the page's process ended"}})
    elif text == 'files' and page:
        if page.asks:
            await page.tell('Page.fileChooserOpened', {'mode': 'selectMultiple', 'backendNodeId': -1})
        else:   # (given up, as nobody is there to choose)
            await page.ask('FILES', b64('[]'))
    elif page:
        await page.tell('Page.javascriptDialogOpening', {'type': text, 'message': ''})


async def deaf(method, params):
    """A page that nobody listens to yet."""


class Page:
    def __init__(self, name, engine, number, context):
        self.name, self.engine, self.number, self.context = name, engine, number, context
        self.url, self.scripts, self.nodes, self.tell = 'about:blank', {}, [], deaf
        self.asks = False    # (a test chooses the files when the page opens a box for some)

    async def ask(self, what, *words):
        return await self.engine.ask(what, self.number, *words)

    async def quietly(self, script):
        return await self.ask('EVAL', b64(script))

    async def before(self):
        await self.ask('FIRST', b64('\n;\n'.join([EARS, *self.scripts.values()])))

    async def evaluate(self, source):
        try:
            r = json.loads(await self.quietly(EVAL.replace('SRC', json.dumps(source))))
        except Refused as e:
            r = {'told': [], 'error': str(e)}
        for kind, parts in r['told']:
            if kind == 'exception':
                await self.tell('Runtime.exceptionThrown', {'exceptionDetails': {'text': parts[0]}})
            else:
                await self.tell('Runtime.consoleAPICalled', {'type': kind, 'args': [{'type': 'string', 'value': p} for p in parts]})
        if 'error' in r:
            return {'result': {'type': 'object'}, 'exceptionDetails': {'text': 'Uncaught', 'exception': {'description': r['error']}}}
        return {'result': {k: r[k] for k in ('type', 'value') if k in r}}

    async def event(self, kind, longest, *words):
        """An event made, and waited for until the page has had it."""
        was = await self.quietly(f"return String((window.__webkitCame || {{}}).{kind} || 0)")
        await self.ask(*words)
        with contextlib.suppress(Refused):   # (the page was left by it)
            await self.quietly(CAME.replace('KIND', repr(kind)).replace('WAS', was).replace('LONGEST', str(longest)))

    async def mouse(self, p):
        x, y, mods = p['x'], p['y'], p.get('modifiers', 0)
        if p['type'] == 'mouseWheel':
            await self.event('wheel', 500, 'WHEEL', x, y, p.get('deltaX', 0), p.get('deltaY', 0))
            return
        kind = {'mouseMoved': 'move', 'mousePressed': 'down', 'mouseReleased': 'up'}[p['type']]
        button = {'left': 'left', 'right': 'right'}.get(p.get('button'), 'none')
        if kind == 'down':   # (it goes to what the mouse is over, and a test may press without having moved there)
            await self.event('pointermove', 60, 'MOUSE', 'move', x, y, 'none', 0, mods)
        await self.event(f'pointer{kind}', 60 if kind == 'move' else 500, 'MOUSE', kind, x, y, button, p.get('clickCount', 0), mods)

    async def key(self, p):
        name, mods = p.get('key', ''), p.get('modifiers', 0)
        if name in HELD_KEYS:
            code, bit = HELD_KEYS[name]
            up = p['type'] == 'keyUp'
            await self.event('keyup' if up else 'keydown', 500, 'KEY', code, mods & ~bit if up else mods | bit, '', 'flag')
            return
        if name not in KEYS and len(name) != 1:
            raise Refused(f'the key {name!r}')
        code, text = KEYS.get(name) or (LETTERS.get(name.lower()) or 0, p.get('text') or name)
        text = b64('\x19' if name == 'Tab' and mods & SHIFT else text)
        if p['type'] == 'keyUp':
            await self.event('keyup', 500, 'KEY', code, mods, text, 'up')
            return
        if p.get('commands'):
            await self.quietly('window.__webkitTook = null; addEventListener("keydown", (e) => { setTimeout(() => { window.__webkitTook = e.defaultPrevented; }, 0); }, { once: true, capture: true }); return ""')
        await self.event('keydown', 500, 'KEY', code, mods, text, 'again' if p.get('autoRepeat') else 'down')
        for what in p.get('commands') or []:   # (what the Edit menu does with the key when the page has not taken it)
            for _ in range(100):
                took = await self.quietly('return String(window.__webkitTook)')
                if took != 'null':
                    break
                await asyncio.sleep(0.02)
            if took == 'false':
                await self.ask('DO', what)
                await self.quietly('return ""')

    async def drag(self, p):
        kind = {'dragEnter': 'enter', 'dragOver': 'over', 'drop': 'drop', 'dragCancel': 'leave'}[p['type']]
        data = p.get('data') or {}
        what = {} if data.get('own') else {'files': data.get('files') or [], **{'text': i['data'] for i in data.get('items') or [] if i['mimeType'] == 'text/plain'}}
        try:
            await self.ask('DRAG', kind, p['x'], p['y'], b64(json.dumps(what)))
        except Refused as e:   # (nothing takes it there: as with Chrome, no error)
            print(f'a drag over {self.name}: {e}', flush=True)
        await self.quietly('for (let i = 0; i < 3; i++) await new Promise((r) => requestAnimationFrame(r)); return ""')

    async def do(self, method, p):
        """What Chrome's debugging port does with this, and answers."""
        if method in GRANTED:
            return {}
        if method == 'Runtime.evaluate':
            return await self.evaluate(p['expression'])
        if method == 'Page.navigate':
            self.url = p['url']
            await self.before()
            await self.ask('LOAD', p['url'])
            return {}
        if method == 'Page.reload':
            await self.ask('RELOAD')
            return {}
        if method == 'Page.addScriptToEvaluateOnNewDocument':
            name = str(len(self.scripts) + 1)
            self.scripts[name] = p['source']
            await self.before()
            return {'identifier': name}
        if method == 'Page.captureScreenshot':
            clip = p.get('clip')
            with tempfile.TemporaryDirectory() as folder:
                picture = os.path.join(folder, 'page.png')
                await self.ask('SHOT', picture, *([clip[k] for k in ('x', 'y', 'width', 'height', 'scale')] if clip else []))
                with open(picture, 'rb') as f:
                    return {'data': base64.b64encode(f.read()).decode()}
        if method == 'Emulation.setDeviceMetricsOverride':
            await self.ask('SIZE', f'{p["width"]}x{p["height"]}')
            await self.quietly('await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))); return ""')
            return {}
        if method == 'Input.dispatchMouseEvent':
            await self.mouse(p)
            return {}
        if method == 'Input.dispatchKeyEvent':
            await self.key(p)
            return {}
        if method == 'Input.dispatchTouchEvent':
            r = await self.evaluate(f'{HAND}({json.dumps(p["type"])}, {json.dumps(p["touchPoints"])})')
            if 'exceptionDetails' in r:
                raise Refused(r['exceptionDetails']['exception']['description'])
            return {}
        if method == 'Input.insertText':
            await self.ask('PUT', b64(p['text']))
            await self.quietly('return ""')
            return {}
        if method == 'Input.dispatchDragEvent':
            await self.drag(p)
            return {}
        if method in ('Fetch.enable', 'Fetch.disable'):
            patterns = [one['urlPattern'] for one in p.get('patterns') or []]
            await self.evaluate(HELD.replace('PATTERNS', json.dumps(patterns)).replace('PORT', str(options.port)).replace('PAGE', self.name))
            return {}
        if method == 'DOM.getDocument':
            return {'root': {'nodeId': 0}}
        if method == 'DOM.querySelector':
            self.nodes.append(p['selector'])
            return {'nodeId': len(self.nodes)}
        if method == 'Page.setInterceptFileChooserDialog':
            self.asks = p['enabled']
            return {}
        if method == 'DOM.setFileInputFiles':
            await self.ask('FILES', b64(json.dumps(p['files'])))
            if 'nodeId' in p:   # (else the box is open, and has them now)
                await self.quietly(f'document.querySelector({json.dumps(self.nodes[p["nodeId"] - 1])}).click(); return ""')
            return {}
        raise Refused(method)


ONE = str(uuid.uuid4())     # the storage of pages that have none of their own
count = itertools.count()


async def do(page, method, p, tell):
    if method == 'Target.createBrowserContext':
        return {'browserContextId': str(uuid.uuid4())}
    if method == 'Target.createTarget':
        context = p.get('browserContextId') or ONE
        async with turn:
            engine = await home(context)
            if not options.private:
                storages.add(context)
            number = await engine.ask('NEW', context, *(['private'] if options.private else []))
            name = f'page-{next(count)}'
            pages[name] = Page(name, engine, number, context)
        await pages[name].before()
        return {'targetId': name}
    if method == 'Target.closeTarget':
        await pages.pop(p['targetId']).ask('CLOSE')
        await tidy()
        return {'success': True}
    if method == 'Target.attachToTarget':
        name = p['targetId']

        async def telling(method, params):
            await tell(method, params, name)
        pages[name].tell = telling
        return {'sessionId': name}
    if method == 'Browser.setDownloadBehavior':
        for one in pages.values():
            if one.context == (p.get('browserContextId') or ONE):
                await one.ask('SAVES', p.get('downloadPath') or '-')
        return {}
    if method == 'Target.disposeBrowserContext':     # (Pyodide in a storage's cache is 15 MB: gone with the page, what is left of it at the end)
        for one in engines:
            if p['browserContextId'] in one.given:
                one.empty(p['browserContextId'])
        return {}
    if method == 'Browser.grantPermissions':
        return {}
    if not page:
        raise Refused(method)
    return await page.do(method, p)


async def talk(ws):
    async def tell(method, params, sid):
        with contextlib.suppress(ConnectionClosed):
            await ws.send(json.dumps({'method': method, 'params': params, 'sessionId': sid}))

    async def one(m):
        sid = m.get('sessionId')
        try:
            answer = {'result': await do(pages.get(sid), m['method'], m.get('params') or {}, tell)}
        except Refused as e:
            print(f'not in this engine: {m["method"]}: {e}', flush=True)
            answer = {'error': {'code': -32000, 'message': str(e)}, 'result': {}}
        except Exception as e:   # noqa: BLE001 (a fault of this file's own: told, where the test would wait for its answer)
            traceback.print_exc()
            answer = {'error': {'code': -32603, 'message': f'{type(e).__name__}: {e}'}, 'result': {}}
        with contextlib.suppress(ConnectionClosed):
            await ws.send(json.dumps({'id': m['id'], **answer, **({'sessionId': sid} if sid else {})}))

    # Each page's requests one after another, the pages beside each other. A script does not hold up what comes after it,
    # though it may wait for long; an answer to a request that is held is given at once.
    lines, tasks = {}, set()

    def start(m):
        task = asyncio.create_task(one(m))
        tasks.add(task)
        task.add_done_callback(tasks.discard)

    async def line(q):
        while True:
            m = await q.get()
            if m['method'] == 'Runtime.evaluate':
                start(m)
                await asyncio.sleep(0)
            else:
                await one(m)
    with contextlib.suppress(ConnectionClosed):
        async for text in ws:
            m = json.loads(text)
            if m['method'] == 'Fetch.fulfillRequest':
                p = m['params']
                if p['requestId'] in held:
                    held.pop(p['requestId']).set_result(p)
                await ws.send(json.dumps({'id': m['id'], 'result': {}, 'sessionId': m.get('sessionId')}))
                continue
            sid = m.get('sessionId') or ''
            if sid not in lines:
                q = asyncio.Queue()
                lines[sid] = (q, asyncio.create_task(line(q)))
            lines[sid][0].put_nowait(m)
    for _, task in lines.values():
        task.cancel()


def answer(status, body, headers):
    return Response(status, 'OK' if status == 200 else 'No', Headers({'Content-Length': str(len(body)), 'Connection': 'close', **headers}), body)


async def plain(connection, request):
    """What the port says to a plain request: which browser it is, its pages, and what a test answers in the network's place."""
    if request.path.startswith('/devtools/'):
        return None
    if request.path.startswith('/held/'):
        _, _, name, url = request.path.split('/', 3)
        page = pages.get(name)
        if not page:
            return answer(404, b'', {})
        who = str(uuid.uuid4())
        held[who] = asyncio.get_running_loop().create_future()
        await page.tell('Fetch.requestPaused', {'requestId': who, 'request': {'url': urllib.parse.unquote(url), 'method': 'GET'}})
        p = await held[who]
        return answer(p.get('responseCode', 200), base64.b64decode(p.get('body') or ''), {h['name']: h['value'] for h in p.get('responseHeaders') or []})
    at = f'ws://127.0.0.1:{options.port}/devtools'
    what = ({'Browser': 'WebKit', 'webSocketDebuggerUrl': f'{at}/browser'} if request.path == '/json/version'
            else [{'id': name, 'type': 'page', 'url': page.url, 'webSocketDebuggerUrl': f'{at}/page/{name}'} for name, page in pages.items()])
    return answer(200, json.dumps(what).encode(), {'Content-Type': 'application/json'})


async def main():
    with tempfile.TemporaryDirectory(prefix='pylab-webkit-') as folder:
        program = os.path.join(folder, 'pylab-webkit-page')
        print('building webkit-page …', flush=True)
        subprocess.run(['swiftc', '-O', os.path.join(HERE, 'webkit-page.swift'), '-o', program], check=True)
        engines.append(await Engine().start(program, '-AppleShowScrollBars', 'Always' if options.bars == 'always' else 'WhenScrolling', *(['smart'] if options.smart else [])))
        try:
            async with serve(talk, '127.0.0.1', options.port, process_request=plain, open_timeout=120, max_size=1 << 28):
                print(f'Safari\'s engine is at port {options.port}', flush=True)
                over = asyncio.Event()
                for sign in (signal.SIGINT, signal.SIGTERM):
                    asyncio.get_running_loop().add_signal_handler(sign, over.set)
                while not over.is_set() and not any(one.ended.is_set() for one in engines):
                    await asyncio.sleep(0.2)
        finally:
            await end(program)


if __name__ == '__main__':
    ask = argparse.ArgumentParser(description=__doc__.split('\n')[0])
    ask.add_argument('port', nargs='?', type=int, default=int(os.environ.get('PYLAB_CDP_PORT', '9311')))
    ask.add_argument('--bars', choices=['always', 'overlay'], default='overlay')
    ask.add_argument('--private', action='store_true')
    ask.add_argument('--smart', action='store_true')
    options = ask.parse_args()
    sys.exit(asyncio.run(main()))
