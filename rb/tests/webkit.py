#!/usr/bin/env python3
"""Safari's engine in Chrome's place, for the tests in this folder.

    python3 rb/tests/webkit.py [PORT]

It listens where Chrome's debugging port would be, 9222 unless another is named,
and does what the tests here ask of that port with pages of Safari's engine: they
run as they are. The pages are WKWebViews in windows that are on no screen
(webkit-page.swift, which is built with swiftc as this starts; so this needs a
Mac, and Apple's command line tools). They share a storage of their own, as the
tabs of one browser do, and that goes when this ends, which Ctrl+C does.

What has no counterpart is answered with an error, and named here: requests that
a test holds back or answers itself (Fetch), a page behind another tab, fingers,
the browser's dialog for files, and the tabs that a page opens. README.md lists the
tests that need those.
"""
import asyncio
import base64
import contextlib
import json
import os
import signal
import subprocess
import sys
import tempfile
import traceback
import uuid

from websockets.asyncio.server import serve
from websockets.datastructures import Headers
from websockets.exceptions import ConnectionClosed
from websockets.http11 import Response

HERE = os.path.dirname(os.path.abspath(__file__))
PORT = int(sys.argv[1]) if len(sys.argv) > 1 else 9222

# Before a page's own scripts: its errors and warnings, kept until the next
# answer goes out with them. And the buttons that are held, which the engine
# asks the real mouse for, are those of the press that a test makes.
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
  const held = Object.getOwnPropertyDescriptor(MouseEvent.prototype, 'buttons').get;
  Object.defineProperty(MouseEvent.prototype, 'buttons', { configurable: true, get() { return this.isTrusted && window.__webkitHeld !== undefined ? window.__webkitHeld : held.call(this); } });
})();"""

EVAL = r"""
const told = () => (window.__webkitTold || []).splice(0);
let out;
try { out = await (0, eval)(SRC); }
catch (e) { return JSON.stringify({ told: told(), error: e instanceof Error ? `${e.name}: ${e.message}\n${e.stack}` : String(e) }); }
const type = out === null ? 'object' : typeof out;
return JSON.stringify({ told: told(), type, value: type === 'undefined' || type === 'function' ? undefined : out });
"""

# A key's code on a Mac, and the text that goes with it
KEYS = {'Enter': (36, '\r'), 'Tab': (48, '\t'), ' ': (49, ' '), 'Backspace': (51, '\x7f'), 'Delete': (117, '\uf728'), 'Escape': (53, '\x1b'),
        'ArrowLeft': (123, '\uf702'), 'ArrowRight': (124, '\uf703'), 'ArrowDown': (125, '\uf701'), 'ArrowUp': (126, '\uf700'),
        'Home': (115, '\uf729'), 'End': (119, '\uf72b'), 'PageUp': (116, '\uf72c'), 'PageDown': (121, '\uf72d'), 'F10': (109, '\uf70d'), 'F2': (120, '\uf705'), 'F3': (99, '\uf706'), 'F13': (105, '\uf710'), 'ContextMenu': (110, '\uf735')}
LETTERS = dict(zip("asdfhgzxcv bqweryt123465=97-80]ou[ip lj'k;\\,/nm.", [*range(10), None, *range(11, 36), None, *range(37, 48)]))
SHIFT = 8

# Asked for by every test, and nothing to do for them
GRANTED = {'Runtime.enable', 'Page.enable', 'Log.enable', 'DOM.enable', 'Network.enable', 'Network.setCacheDisabled', 'Page.bringToFront',
           'Emulation.setFocusEmulationEnabled', 'Emulation.setTouchEmulationEnabled', 'Emulation.setCPUThrottlingRate'}


class Refused(Exception):
    """What a page or this has no answer to."""


def b64(text):
    return base64.b64encode(text.encode()).decode()


class Engine:
    """webkit-page: a line to it, and the line that answers it."""

    async def start(self, program):
        self.last, self.waiting = 0, {}
        self.storage = [program, str(uuid.uuid4())]
        self.process = await asyncio.create_subprocess_exec(*self.storage, stdin=subprocess.PIPE, stdout=subprocess.PIPE, limit=1 << 28)
        self.reading = asyncio.create_task(self.read())

    async def read(self):
        while line := await self.process.stdout.readline():
            who, _, text = line.decode().rstrip('\n').partition(' ')
            f = self.waiting.pop(who, None)
            if f and not f.done():
                f.set_result(text)
        for one in self.waiting.values():
            if not one.done():
                one.set_exception(Refused('the engine has ended'))

    async def ask(self, *words):
        self.last += 1
        who = str(self.last)
        self.waiting[who] = asyncio.get_running_loop().create_future()
        self.process.stdin.write((' '.join([who, *map(str, words)]) + '\n').encode())
        await self.process.stdin.drain()
        said = await self.waiting[who]
        if said.startswith('!'):
            raise Refused(said[1:])
        return said

    async def end(self):
        self.process.stdin.close()
        await self.process.wait()
        for _ in range(20):   # (the engine's helpers let go of it a moment later)
            if subprocess.run([*self.storage, 'forget'], timeout=30).returncode == 0:
                return
            await asyncio.sleep(0.5)
        print('what the pages kept is still in ~/Library/WebKit/webkit-page')


engine = Engine()
pages = {}


class Page:
    def __init__(self, number):
        self.number, self.url, self.scripts, self.nodes = number, 'about:blank', {}, []

    async def ask(self, what, *words):
        return await engine.ask(what, self.number, *words)

    async def settle(self):
        """Until what was sent before this has reached the page."""
        await self.ask('EVAL', b64('return "there"'))

    async def before(self):
        await self.ask('FIRST', b64('\n;\n'.join([EARS, *self.scripts.values()])))

    async def evaluate(self, source, tell):
        try:
            r = json.loads(await self.ask('EVAL', b64(EVAL.replace('SRC', json.dumps(source)))))
        except Refused as e:
            r = {'told': [], 'error': str(e)}
        for kind, parts in r['told']:
            if kind == 'exception':
                await tell('Runtime.exceptionThrown', {'exceptionDetails': {'text': parts[0]}})
            else:
                await tell('Runtime.consoleAPICalled', {'type': kind, 'args': [{'type': 'string', 'value': p} for p in parts]})
        if 'error' in r:
            return {'result': {'type': 'object'}, 'exceptionDetails': {'text': 'Uncaught', 'exception': {'description': r['error']}}}
        return {'result': {k: r[k] for k in ('type', 'value') if k in r}}

    async def mouse(self, p):
        if p['type'] == 'mouseWheel':
            await self.ask('WHEEL', p['x'], p['y'], p.get('deltaX', 0), p.get('deltaY', 0))
            await self.settle()
            return
        kind = {'mouseMoved': 'move', 'mousePressed': 'down', 'mouseReleased': 'up'}.get(p['type'])
        if not kind:
            raise Refused(p['type'])
        button = p.get('button', 'none')
        if kind == 'move' and p.get('buttons', 0) & 1:
            button = 'left'
        held = 0 if kind == 'up' else p.get('buttons') or {'left': 1, 'right': 2}.get(button, 0)
        await self.ask('EVAL', b64(f'window.__webkitHeld = {held}; return ""'))
        await self.ask('MOUSE', kind, p['x'], p['y'], button, p.get('clickCount', 0), p.get('modifiers', 0))
        await self.settle()

    async def key(self, p):
        name, held = p.get('key', ''), p.get('modifiers', 0)
        code, text = KEYS.get(name) or (LETTERS.get(name.lower()) or 0, p.get('text') or name)
        text = b64('\x19' if name == 'Tab' and held & SHIFT else text)
        if p['type'] == 'keyUp':
            await self.ask('KEY', code, held, text, 'up')
            await self.settle()
            return
        if p.get('commands'):
            await self.ask('EVAL', b64('window.__took = null; addEventListener("keydown", (e) => { setTimeout(() => { window.__took = e.defaultPrevented; }, 0); }, { once: true, capture: true }); return ""'))
        await self.ask('KEY', code, held, text, 'again' if p.get('autoRepeat') else 'down')
        await self.settle()
        for what in p.get('commands') or []:
            for _ in range(100):
                took = await self.ask('EVAL', b64('return String(window.__took)'))
                if took != 'null':
                    break
                await asyncio.sleep(0.02)
            if took == 'false':
                await self.ask({'undo': 'UNDO', 'redo': 'REDO'}[what])
                await self.settle()

    async def do(self, method, p, tell):
        """What Chrome's debugging port does with this, and answers."""
        if method in GRANTED:
            return {}
        if method == 'Runtime.evaluate':
            return await self.evaluate(p['expression'], tell)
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
        if method == 'Page.removeScriptToEvaluateOnNewDocument':
            self.scripts[p['identifier']] = ''
            await self.before()
            return {}
        if method == 'Page.captureScreenshot':
            with tempfile.TemporaryDirectory() as folder:
                picture = os.path.join(folder, 'page.png')
                await self.ask('SHOT', picture)
                with open(picture, 'rb') as f:
                    return {'data': base64.b64encode(f.read()).decode()}
        if method == 'Page.printToPDF':   # (on A4 that stands, whatever is asked for)
            with tempfile.TemporaryDirectory() as folder:
                paper = os.path.join(folder, 'page.pdf')
                await self.ask('PRINT', paper)
                with open(paper, 'rb') as f:
                    return {'data': base64.b64encode(f.read()).decode()}
        if method == 'Emulation.setEmulatedMedia':
            light = {f['name']: f['value'] for f in p.get('features', [])}.get('prefers-color-scheme')
            if p.get('media') or not light:
                raise Refused(method)
            await self.ask('LIGHT', light)
            return {}
        if method == 'Emulation.setDeviceMetricsOverride':
            await self.ask('SIZE', f'{p["width"]}x{p["height"]}')
            await self.settle()
            return {}
        if method == 'Input.dispatchMouseEvent':
            await self.mouse(p)
            return {}
        if method == 'Input.dispatchKeyEvent':
            await self.key(p)
            return {}
        if method == 'Input.insertText':
            await self.ask('PUT', b64(p['text']))
            await self.settle()
            return {}
        if method == 'Input.dispatchDragEvent':
            if p['type'] == 'drop':   # (what comes before it is part of it here)
                await self.ask('DROP', p['x'], p['y'], b64(json.dumps(p['data']['files'])))
                await self.settle()
            return {}
        if method == 'DOM.getDocument':
            return {'root': {'nodeId': 0}}
        if method == 'DOM.querySelector':
            self.nodes.append(p['selector'])
            return {'nodeId': len(self.nodes)}
        if method == 'DOM.setFileInputFiles':
            await self.ask('FILES', b64(json.dumps(p['files'])))
            await self.ask('EVAL', b64(f'document.querySelector({json.dumps(self.nodes[p["nodeId"] - 1])}).click(); return ""'))
            await self.settle()
            return {}
        raise Refused(method)


async def do(page, method, p, tell):
    if method == 'Target.createTarget':
        name = f'page-{await engine.ask("NEW")}'
        pages[name] = Page(name.split('-')[1])
        return {'targetId': name}
    if method == 'Target.closeTarget':
        await pages.pop(p['targetId']).ask('CLOSE')
        return {'success': True}
    if method == 'Target.attachToTarget':
        return {'sessionId': p['targetId']}
    if method == 'Browser.setDownloadBehavior':
        return {}
    if not page:
        raise Refused(method)
    return await page.do(method, p, tell)


async def talk(ws):
    page = pages.get(ws.request.path.rsplit('/', 1)[-1])

    async def one(text):
        m = json.loads(text)
        sid = m.get('sessionId')
        whose = {'sessionId': sid} if sid else {}

        async def tell(method, params):
            await ws.send(json.dumps({'method': method, 'params': params, **whose}))
        try:
            answer = {'result': await do(pages.get(sid) if sid else page, m['method'], m.get('params') or {}, tell)}
        except Refused as e:
            print(f'not in this engine: {m["method"]}: {e}', flush=True)
            answer = {'error': {'code': -32000, 'message': str(e)}, 'result': {}}
        except Exception as e:   # (a fault of this file's own: told, where the test would wait for its answer)
            traceback.print_exc()
            answer = {'error': {'code': -32603, 'message': f'{type(e).__name__}: {e}'}, 'result': {}}
        with contextlib.suppress(ConnectionClosed):
            await ws.send(json.dumps({'id': m['id'], **answer, **whose}))

    # Each page's requests one after another, the pages beside each other.
    lines = {}

    async def line(sid):
        while True:
            await one(await lines[sid][0].get())
    with contextlib.suppress(ConnectionClosed):
        async for text in ws:
            sid = json.loads(text).get('sessionId') or ''
            if sid not in lines:
                q = asyncio.Queue()
                lines[sid] = (q, None)
                lines[sid] = (q, asyncio.create_task(line(sid)))
            lines[sid][0].put_nowait(text)
    for _, task in lines.values():
        task.cancel()


def listing(connection, request):
    """What the port says to a plain request: which browser it is, and its pages."""
    if request.path.startswith('/devtools/'):
        return None
    at = f'ws://127.0.0.1:{PORT}/devtools'
    said = ({'Browser': 'WebKit', 'webSocketDebuggerUrl': f'{at}/browser'} if request.path == '/json/version'
            else [{'id': name, 'type': 'page', 'url': page.url, 'webSocketDebuggerUrl': f'{at}/page/{name}'} for name, page in pages.items()])
    body = json.dumps(said).encode()
    return Response(200, 'OK', Headers({'Content-Type': 'application/json', 'Content-Length': str(len(body)), 'Connection': 'close'}), body)


async def main():
    with tempfile.TemporaryDirectory(prefix='rb-webkit-') as folder:
        program = os.path.join(folder, 'webkit-page')
        print('building webkit-page …', flush=True)
        subprocess.run(['swiftc', '-O', os.path.join(HERE, 'webkit-page.swift'), '-o', program], check=True)
        await engine.start(program)
        try:
            async with serve(talk, '127.0.0.1', PORT, process_request=listing, max_size=1 << 28):
                print(f'Safari\'s engine is at port {PORT}', flush=True)
                over = asyncio.Event()
                for sign in (signal.SIGINT, signal.SIGTERM):
                    asyncio.get_running_loop().add_signal_handler(sign, over.set)
                await asyncio.wait([asyncio.create_task(over.wait()), engine.reading], return_when=asyncio.FIRST_COMPLETED)
        finally:
            await engine.end()


if __name__ == '__main__':
    asyncio.run(main())
