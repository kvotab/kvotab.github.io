#!/usr/bin/env python3
"""flashcards.html in Safari's engine, on macOS: the parts of test-ui.py that can be run there, with the same checks.

A page in Safari's engine is a WKWebView: the program of the drawing game's
tests (cyklar/tests/webkit-phone.swift, built here with swiftc), a window off
every screen that does what it is told over its pipes. The page is opened in a
frame as large as the screen a part asks for. What test-ui.py has Chrome do
from outside is done here from inside the page: a finger, a click and a key
are events made by a script, and so is what a browser does by itself with a
key (a letter written in a field, Enter on a button). As in Safari, a press on
a button takes the focus from the field. That the screen is touched is made up
too. The page's own scripts, its layout and what it looks like are the
engine's.

No sound is made. The engine has no switch for it as Chrome has, so before the
page's own scripts run its sound is given a way out that never opens, and
speech the same stand-in as in test-ui.py. The page comes from a server of
this test's own, on any port that is free, which puts all that into it.

No Chrome is needed, but Xcode's command line tools (swiftc). FC_AT_ONCE,
FC_PATIENCE and FC_SHOTS are as for test-ui.py; three parts run at a time. In a
picture taken here a card with its front up is covered by its back, mirrored:
the engine lays the layers flat for a picture. On a screen they are right.

    python3 flashcards/tests/test-webkit.py [part ...]
"""
import asyncio
import base64
import contextlib
import functools
import importlib.util
import json
import mimetypes
import os
import shutil
import subprocess
import sys
import tempfile
import threading

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(os.path.dirname(HERE))
sys.path[:0] = [HERE, os.path.join(ROOT, 'resources', 'tests')]
import serve  # noqa: E402

# Not here: two tabs want a browser with tabs, printing a PDF of what is printed, full-window somebody who asks for less
# motion, viewport a script that is there before the page, and the sounds an audio that runs.
LEFT_OUT = ('two-tabs', 'printing', 'printed-page', 'full-window', 'viewport', 'sounds', 'sounds-each')

WINDOW = (1920, 1080)

# Run in the page before its own scripts. What it is to say of the screen is in the page that holds the frame.
BEFORE = r"""(() => {
  const SCREEN = parent.__screen;

  // no sound: a way out for it that never opens
  for (const name of ['AudioContext', 'webkitAudioContext']) {
    const AC = window[name];
    if (!AC) continue;
    window[name] = class extends AC {
      constructor(o) { super(o); this.suspend(); }
      resume() { return new Promise(() => {}); }
    };
  }
  (0, eval)(SCREEN.speech);
  window.__quiet = true;

  // what goes wrong is told
  const tell = (s) => parent.webkit.messageHandlers.log.postMessage('ERROR ' + s);
  addEventListener('error', (e) => { if (e.message) tell(e.message + ' (' + String(e.filename).split('/').pop() + ':' + e.lineno + ')'); });
  addEventListener('unhandledrejection', (e) => tell('rejected: ' + String(e.reason)));
  const say = console.error;
  console.error = (...a) => { tell(a.map(String).join(' ')); say.apply(console, a); };

  // the screen, and a clipboard that asks nobody
  const media = window.matchMedia.bind(window);
  if (SCREEN.touch) Object.defineProperty(Navigator.prototype, 'maxTouchPoints', { get: () => 5 });
  const known = { '(pointer: coarse)': SCREEN.touch, '(prefers-reduced-motion: reduce)': false, '(prefers-color-scheme: dark)': false };
  window.matchMedia = (q) => (q in known ? { media: q, matches: known[q], addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} } : media(q));
  Object.defineProperty(screen, 'width', { get: () => SCREEN.width });
  Object.defineProperty(screen, 'height', { get: () => SCREEN.height });
  Object.defineProperty(navigator, 'clipboard', { value: { writeText: async () => {} } });

  // the same for the styles: their rules for a finger, and scrollbars that take no room
  addEventListener('DOMContentLoaded', () => {
    const over = (rules) => {
      for (const r of rules) {
        if (r.media) r.media.mediaText = r.media.mediaText.replace(/\(pointer: coarse\)/g, SCREEN.touch ? '(min-width: 0px)' : '(max-width: 0px)');
        if (r.cssRules) over(r.cssRules);
      }
    };
    for (const s of document.styleSheets) over(s.cssRules);
    if (SCREEN.touch) document.head.append(Object.assign(document.createElement('style'), { textContent: '* { scrollbar-width: none !important; }' }));
  });

  // hands
  const FIELD = 'input:not([type=checkbox], [type=radio], [type=file]), textarea, select';
  const at = (x, y) => document.elementFromPoint(x, y) || document.documentElement;
  const fire = (el, Type, type, o) => el.dispatchEvent(new Type(type, { bubbles: true, cancelable: true, composed: true, view: window, ...o }));
  // what a script writes is no change to the engine, so the event is made here when the field is left
  const written = new Set();
  addEventListener('focusout', (e) => { if (written.delete(e.target)) fire(e.target, Event, 'change', { cancelable: false }); }, true);
  const click = (el, x, y, kept) => {
    const field = el.closest(FIELD), focus = document.activeElement;
    if (field) field.focus(); else if (!kept && focus && focus !== document.body) focus.blur();
    if (el.isConnected) fire(el, MouseEvent, 'click', { detail: 1, clientX: x, clientY: y, button: 0 });
  };
  const edit = (f, inputType, data, change) => {
    if (!fire(f, InputEvent, 'beforeinput', { data, inputType })) return;
    change();
    written.add(f);
    fire(f, InputEvent, 'input', { data, inputType, cancelable: false });
  };
  let down = null, space = null;
  window.__hands = {
    press(x, y, touch) {
      const el = at(x, y), o = { clientX: x, clientY: y, button: 0, detail: 1, pointerType: touch ? 'touch' : 'mouse', pointerId: 1, isPrimary: true };
      // where the press itself is refused, the focus stays where it is
      down = { el, x, y, o, touch, kept: !fire(el, PointerEvent, 'pointerdown', { ...o, buttons: 1 }) };
      if (!touch) down.kept = !fire(el, MouseEvent, 'mousedown', o) || down.kept;
    },
    lift() {
      const { el, x, y, o, touch, kept } = down;
      down = null;
      fire(el.isConnected ? el : document.body, PointerEvent, 'pointerup', { ...o, buttons: 0 });
      // a finger's mouse events come when it is lifted
      const stays = (touch && el.isConnected && !fire(el, MouseEvent, 'mousedown', o)) || kept;
      click(el, x, y, stays);
    },
    write(text) {
      const f = document.activeElement;
      if (f && f.matches('input, textarea') && !f.readOnly) for (const ch of text) edit(f, 'insertText', ch, () => f.setRangeText(ch, f.selectionStart, f.selectionEnd, 'end'));
    },
    key(type, key, code, text, repeat, shiftKey) {
      const el = document.activeElement || document.body, on = el.closest('button, a, summary'), field = el.matches('input, textarea');
      const o = { key, code, repeat, shiftKey };
      if (type === 'keyup') {
        fire(el, KeyboardEvent, type, o);
        if (key === ' ' && on && space === el) fire(el, MouseEvent, 'click', { detail: 0 });
        space = null;
        return;
      }
      if (!fire(el, KeyboardEvent, type, o)) return;
      // what the browser does by itself with a key
      if (key === ' ' && on) space = el;
      if (key === 'Enter' && on) fire(el, MouseEvent, 'click', { detail: 0 });
      else if (key === 'Backspace' && field) edit(el, 'deleteContentBackward', null, () => el.setRangeText('', el.selectionStart === el.selectionEnd ? Math.max(0, el.selectionStart - 1) : el.selectionStart, el.selectionEnd, 'end'));
      else if (field && text && key !== 'Enter') this.write(text);
    },
  };
})();"""


class Handler(serve.Handler):
    """The repository, and the page with the script above first in it."""

    def do_GET(self):
        if self.path.split('?')[0] != '/flashcards.html':
            super().do_GET()
            return
        with open(os.path.join(ROOT, 'flashcards.html'), encoding='utf-8') as f:
            page = f.read().replace('<head>', f'<head><script>{BEFORE}</script>', 1).encode()
        self.send_response(200)
        for name, value in (('Content-Type', 'text/html; charset=utf-8'), ('Content-Length', str(len(page))), ('Cache-Control', 'no-store')):
            self.send_header(name, value)
        self.end_headers()
        self.wfile.write(page)

    def log_message(self, *args):
        pass


server = serve.Server(('127.0.0.1', 0), functools.partial(Handler, directory=ROOT))
threading.Thread(target=server.serve_forever, daemon=True).start()
os.environ['FC_HTTP_PORT'] = str(server.server_port)
os.environ.setdefault('FC_AT_ONCE', '3')
import driver  # noqa: E402  its addresses are of this server

spec = importlib.util.spec_from_file_location('fctest', os.path.join(HERE, 'test-ui.py'))
T = importlib.util.module_from_spec(spec)
spec.loader.exec_module(T)


def build():
    out = os.path.join(tempfile.gettempdir(), 'cyklar-webkit-phone')
    src = os.path.join(ROOT, 'cyklar', 'tests', 'webkit-phone.swift')
    if not os.path.exists(out) or os.path.getmtime(out) < os.path.getmtime(src):
        subprocess.run(['swiftc', '-O', src, '-o', out], check=True)
    return out


class Safari(driver.Page):
    """A page in Safari's engine, looked at and pressed as test-ui.py does it."""

    def __init__(self, proc, png, report):
        super().__init__(None, report)
        self.proc, self.png = proc, png
        self.ready, self.pictured = asyncio.Event(), asyncio.Event()

    async def pump(self):
        while raw := await self.proc.stdout.readline():
            line = raw.decode('utf-8', 'replace').rstrip()
            if line.startswith('VALUE '):
                _, i, *rest = line.split(' ', 2)
                future = self.pending.pop(int(i), None)
                if future and not future.done():
                    future.set_result(rest[0] if rest else 'null')
            elif line == 'READY':
                self.ready.set()
            elif line == 'SHOT':
                self.pictured.set()
            elif line.startswith('LOG ERROR '):
                self.errors.append(line[10:410])
            elif line.startswith(('FAIL', 'TIMEOUT')):
                self.errors.append(line[:200])
        for future in self.pending.values():
            if not future.done():
                future.set_exception(RuntimeError('the page is gone'))

    async def run(self, body):
        """The body of an async function, run in the page that holds the frame."""
        self.n += 1
        self.pending[self.n] = future = asyncio.get_running_loop().create_future()
        self.proc.stdin.write(f'EVAL {self.n} {base64.b64encode(body.encode()).decode()}\n'.encode())
        await self.proc.stdin.drain()
        got = await asyncio.wait_for(future, max(60, driver.PATIENCE + 30))  # longer than what waits in the page itself
        if got.startswith('!'):
            raise RuntimeError(got[1:400])
        return got

    async def ev(self, expr):
        try:
            return json.loads(await self.run(f"const v = await document.getElementById('page').contentWindow.eval({json.dumps(expr)}); return JSON.stringify(v) ?? 'null';"))
        except RuntimeError as e:
            self.errors.append(f'{e} - in {expr[:120]}')
            return f'EXCEPTION: {e}'

    async def call(self, method, params=None):
        """What driver.py and test-ui.py ask of Chrome by name."""
        p = params or {}
        if method == 'Input.dispatchKeyEvent':
            does = {'keyDown': 'keydown', 'keyUp': 'keyup'}[p['type']]
            what = f"key({json.dumps(does)}, {json.dumps(p['key'])}, {json.dumps(p['code'])}, {json.dumps(p.get('text'))}, {json.dumps(p.get('autoRepeat', False))}, {json.dumps(p.get('modifiers') == 8)})"
        elif method == 'Input.insertText':
            what = f"write({json.dumps(p['text'])})"
        elif method == 'Input.dispatchMouseEvent':
            what = f"press({p['x']}, {p['y']}, false)" if p['type'] == 'mousePressed' else 'lift()'
        elif method == 'Input.dispatchTouchEvent':
            what = f"press({p['touchPoints'][0]['x']}, {p['touchPoints'][0]['y']}, true)" if p['type'] == 'touchStart' else 'lift()'
        elif method == 'Page.reload':
            await self.run("document.getElementById('page').contentWindow.location.reload(); return '1';")
            return
        else:
            raise RuntimeError(f"{method}: not in Safari's engine")
        await self.ev(f'(__hands.{what}, 1)')

    async def load(self, width=1400, height=900, theme='light', storage=None, touch=False, voices=driver.VOICES, hash=''):
        self.touch, self.size = touch, (width, height)
        screen = {'touch': touch, 'width': width, 'height': height + 100, 'speech': driver.SPEECH % voices}
        await self.run(f"document.body.replaceChildren(); localStorage.clear(); localStorage.setItem('kvot-theme', {json.dumps(theme)});"
                       + (f" localStorage.setItem('flashcards.v1', {json.dumps(storage)});" if storage is not None else '')
                       + f" window.__screen = {json.dumps(screen)}; const f = document.createElement('iframe'); f.id = 'page'; f.width = {width}; f.height = {height};"
                       f" f.style.cssText = 'display: block; border: 0;'; f.src = '/flashcards.html' + {json.dumps(hash)}; document.body.append(f); return '1';")
        await self.need('the page', self.READY)
        await self.need('it silent', 'window.__quiet')

    async def keyboard(self, room, over=False):
        if over:
            await super().keyboard(room, over)
            return
        await self.run(f"document.getElementById('page').height = {room or self.size[1]}; return '1';")
        await self.need('the window that low', 'innerHeight', room or self.size[1])

    async def window(self, width, height):
        self.size = (width, height)
        await self.run(f"Object.assign(document.getElementById('page'), {{ width: {width}, height: {height} }}); return '1';")
        await self.need('the window that large', '[innerWidth, innerHeight]', [width, height])

    async def back(self):
        await self.ev('(history.back(), 1)')

    async def files(self, selector, *paths):
        given = []
        for path in paths:
            with open(path, 'rb') as f:
                given.append([os.path.basename(path), mimetypes.guess_type(path)[0] or '', base64.b64encode(f.read()).decode()])
        await self.ev(f"""(() => {{
          const all = new DataTransfer(), field = document.querySelector({json.dumps(selector)});
          for (const [name, type, data] of {json.dumps(given)}) all.items.add(new File([Uint8Array.from(atob(data), c => c.charCodeAt(0))], name, {{ type }}));
          field.files = all.files;
          field.dispatchEvent(new Event('change', {{ bubbles: true }}));
        }})()""")

    async def shot(self, name, folder=None):
        folder = folder or driver.SHOTS
        if not folder:
            return
        os.makedirs(folder, exist_ok=True)
        await asyncio.sleep(0.5)  # what moves has come to rest
        self.pictured.clear()
        self.proc.stdin.write(b'SHOT\n')
        await self.proc.stdin.drain()
        await asyncio.wait_for(self.pictured.wait(), 60)
        to = os.path.join(folder, f'webkit-{name}')
        shutil.move(self.png, to)
        with contextlib.suppress(ImportError):  # only the frame of it, where the library is there
            from PIL import Image
            whole = Image.open(to)
            k = whole.width / WINDOW[0]
            whole.crop((0, 0, round(self.size[0] * k), round(self.size[1] * k))).save(to)


@contextlib.asynccontextmanager
async def tab(report):
    """A program with a page in it, and a storage of its own, gone with it afterwards."""
    handle, png = tempfile.mkstemp('.png', 'glosor-webkit-')
    os.close(handle)
    # A folder's list: a page of the same server with nothing of its own in it.
    proc = await asyncio.create_subprocess_exec(build(), f'{driver.ORIGIN}/flashcards/tests/', '-', png, '{}x{}'.format(*WINDOW),
                                                stdin=asyncio.subprocess.PIPE, stdout=asyncio.subprocess.PIPE, stderr=asyncio.subprocess.DEVNULL, limit=2 ** 26)
    page = Safari(proc, png, report)
    pump = asyncio.create_task(page.pump())
    try:
        await asyncio.wait_for(page.ready.wait(), 120)
        await page.run("document.body.style.margin = 0; return '1';")
        yield page
    finally:
        with contextlib.suppress(OSError):
            proc.stdin.write(b'QUIT\n')
            await proc.stdin.drain()
        try:
            await asyncio.wait_for(proc.wait(), 10)
        except asyncio.TimeoutError:
            proc.kill()
        pump.cancel()
        if os.path.exists(png):
            os.remove(png)


if __name__ == '__main__':
    driver.tab = tab
    build()
    driver.run({name: part for name, part in T.PARTS.items() if name not in LEFT_OUT})
