#!/usr/bin/env python3
"""winnetkakort.html in Safari's engine, on macOS: the parts of test-ui.py and
test-ui-more.py that can be run there, with the same checks.

A page in Safari's engine is a WKWebView: the program of the drawing game's
tests (cyklar/tests/webkit-phone.swift, built here with swiftc), a window off
every screen that does what it is told over its pipes. The page is opened in a
frame as large as the screen a part asks for. What the other tests have Chrome
do from outside is done here from inside the page: a finger, a click and a key
are events made by a script, and so is what a browser does by itself with a key
(a digit written in a field, Enter on a button, Esc in a box). As in Safari, a
press on a button takes the keyboard from the field and gives it to nothing.
That the screen is touched is made up too. The page's own scripts, its layout
and what it looks like are the engine's.

One part is only here: what the page looks like on paper, printed by the engine
to a file (webkit-paper.swift).

No sound is made. The engine has no switch for it as Chrome has, so before the
page's own scripts run its sound is given a way out that never opens. The page
comes from a server of this test's own, on any port that is free, which puts
that and the slow clock (driver.py) into it.

No Chrome is needed, but Xcode's command line tools (swiftc). WK_AT_ONCE (3
here), WK_PATIENCE and WK_SHOTS are as for the other tests.

    python3 winnetkakort/tests/test-webkit.py [part ...]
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
from urllib.parse import urlsplit

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(os.path.dirname(HERE))
sys.path[:0] = [HERE, os.path.join(ROOT, 'resources', 'tests')]
import serve  # noqa: E402

# Not here: two tabs want a browser with tabs, three parts look at what is printed, and the sounds want an audio that runs.
LEFT_OUT = ('tabs', 'people', 'paper', 'command', 'levels', 'sound')

WINDOW = (1920, 1200)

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
  window.__quiet = true;
  (0, eval)(SCREEN.clock);

  // what goes wrong is told
  const tell = s => parent.webkit.messageHandlers.log.postMessage('ERROR ' + s);
  addEventListener('error', e => { if (e.message) tell(e.message + ' (' + String(e.filename).split('/').pop() + ':' + e.lineno + ')'); });
  addEventListener('unhandledrejection', e => tell('rejected: ' + String(e.reason)));
  const say = console.error;
  console.error = (...a) => { tell(a.map(String).join(' ')); say.apply(console, a); };

  // the screen
  const media = window.matchMedia.bind(window);
  const known = { '(pointer: coarse)': () => SCREEN.touch, '(prefers-reduced-motion: reduce)': () => SCREEN.calm, '(prefers-color-scheme: dark)': () => false };
  window.matchMedia = q => (q in known ? { media: q, matches: known[q](), addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} } : media(q));
  // the same for the styles: their rules for a finger, and a phone's scrollbars, which take no room
  addEventListener('DOMContentLoaded', () => {
    if (SCREEN.touch) document.head.insertAdjacentHTML('beforeend', '<style>* { scrollbar-width: none !important }</style>');
    const over = rules => {
      for (const r of rules) {
        if (r.media) r.media.mediaText = r.media.mediaText.replace(/\(pointer: coarse\)/g, SCREEN.touch ? '(min-width: 0px)' : '(max-width: 0px)');
        if (r.cssRules) over(r.cssRules);
      }
    };
    for (const s of document.styleSheets) over(s.cssRules);
  });

  // hands
  const TYPED = 'input:not([type=checkbox], [type=radio], [type=file]), textarea', FIELD = TYPED + ', select';
  const at = (x, y) => document.elementFromPoint(x, y) || document.documentElement;
  const fire = (el, Type, type, o) => el.dispatchEvent(new Type(type, { bubbles: true, cancelable: true, composed: true, view: window, ...o }));
  const click = (el, x, y, kept) => {
    const field = el.closest(FIELD) || (el.closest('label') && el.closest('label').matches(':has(input[type=text], textarea)') && el.closest('label').control), focus = document.activeElement;
    // a press after the words in a field leaves the cursor after them
    if (field) { field.focus(); if (field !== focus && /^(text|textarea)$/.test(field.type)) field.setSelectionRange(field.value.length, field.value.length); }
    else if (!kept && focus && focus !== document.body) focus.blur();
    if (el.isConnected) fire(el, MouseEvent, 'click', { detail: 1, clientX: x, clientY: y, button: 0 });
  };
  const edit = (f, inputType, data, change) => {
    if (!fire(f, InputEvent, 'beforeinput', { data, inputType })) return;
    change();
    fire(f, InputEvent, 'input', { data, inputType, cancelable: false });
  };
  let down = null, space = null;
  window.__hands = {
    press(x, y, touch) {
      const el = at(x, y), o = { clientX: x, clientY: y, button: 0, pointerType: touch ? 'touch' : 'mouse', pointerId: 1, isPrimary: true };
      // where the press itself is refused, the keyboard stays where it is
      down = { el, x, y, o, kept: !fire(el, PointerEvent, 'pointerdown', { ...o, buttons: 1 }) };
    },
    lift() {
      const { el, x, y, o, kept } = down;
      down = null;
      fire(el.isConnected ? el : document.body, PointerEvent, 'pointerup', { ...o, buttons: 0 });
      click(el, x, y, kept);
    },
    write(text) {
      const f = document.activeElement;
      // in a box of many lines by the engine's own hand
      if (f && f.matches('textarea') && !f.readOnly) document.execCommand('insertText', false, text);
      else if (f && f.matches('input') && !f.readOnly) for (const ch of text) edit(f, 'insertText', ch, () => f.setRangeText(ch, f.selectionStart, f.selectionEnd, 'end'));
    },
    key(type, key, code, text, modifiers, repeat) {
      const el = document.activeElement || document.body, on = el.closest('button, a, summary'), field = el.matches(TYPED);
      const o = { key, code, repeat, altKey: !!(modifiers & 1), ctrlKey: !!(modifiers & 2), metaKey: !!(modifiers & 4), shiftKey: !!(modifiers & 8) };
      if (type === 'keyup') {
        fire(el, KeyboardEvent, type, o);
        if (key === ' ' && on && space === el) fire(el, MouseEvent, 'click', { detail: 0 });
        space = null;
        return;
      }
      if (!fire(el, KeyboardEvent, type, o)) return;
      // what the browser does by itself with a key; a letter goes where the keyboard is now
      const box = [...document.querySelectorAll('dialog[open]')].pop(), now = document.activeElement || document.body;
      if (key === ' ' && on) space = el;
      if (key === 'Enter' && on) fire(el, MouseEvent, 'click', { detail: 0 });
      else if (key === 'Escape' && box) { if (box.dispatchEvent(new Event('cancel', { cancelable: true }))) box.close(); }
      else if (key === 'Backspace' && field) edit(el, 'deleteContentBackward', null, () => el.setRangeText('', el.selectionStart === el.selectionEnd ? Math.max(0, el.selectionStart - 1) : el.selectionStart, el.selectionEnd, 'end'));
      else if (key === 'Enter' && now.matches('textarea')) this.write('\n');
      else if (now.matches(TYPED) && text && key !== 'Enter') this.write(text);
    },
  };
})();"""


# Before the page that is to be printed: no sound, and a pile that sits.
TO_PRINT = """window.AudioContext = window.webkitAudioContext = undefined;
localStorage.setItem('winnetkakort.v1', '@STORE@');"""


class Handler(serve.Handler):
    """The repository, and the page with the script above first in it."""

    def do_GET(self):
        path, _, query = self.path.partition('?')
        if path != '/winnetkakort.html':
            super().do_GET()
            return
        with open(os.path.join(ROOT, 'winnetkakort.html'), encoding='utf-8') as f:
            page = f.read().replace('<head>', f'<head><script>{TO_PRINT if query == "print" else BEFORE}</script>', 1).encode()
        self.send_response(200)
        for name, value in (('Content-Type', 'text/html; charset=utf-8'), ('Content-Length', str(len(page))), ('Cache-Control', 'no-store')):
            self.send_header(name, value)
        self.end_headers()
        self.wfile.write(page)

    def log_message(self, *args):
        pass


server = serve.Server(('127.0.0.1', 0), functools.partial(Handler, directory=ROOT))
threading.Thread(target=server.serve_forever, daemon=True).start()
os.environ['WK_HTTP_PORT'] = str(server.server_port)
os.environ.setdefault('WK_AT_ONCE', '3')
import driver  # noqa: E402  its addresses are of this server
TO_PRINT = TO_PRINT.replace('@STORE@', json.dumps(driver.store(facts=driver.table(2))))


def tests(name):
    spec = importlib.util.spec_from_file_location(name.replace('-', '_'), os.path.join(HERE, f'{name}.py'))
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module.PARTS


def build(of='cyklar', name='webkit-phone'):
    out = os.path.join(tempfile.gettempdir(), f'{of}-{name}')
    src = os.path.join(ROOT, of, 'tests', f'{name}.swift')
    if not os.path.exists(out) or os.path.getmtime(out) < os.path.getmtime(src):
        subprocess.run(['swiftc', '-O', src, '-o', out], check=True)
    return out


class Safari(driver.Page):
    """A page in Safari's engine, looked at and pressed as the other tests do it."""

    def __init__(self, name):
        super().__init__(None, name)
        self.ready, self.pictured = asyncio.Event(), asyncio.Event()

    # ── the program with the page in it ───────────────────────────────────

    async def open(self, context=None, rate=0.1):
        handle, self.png = tempfile.mkstemp('.png', 'winnetkakort-webkit-')
        os.close(handle)
        self.screen = {'touch': False, 'calm': False, 'clock': driver.CLOCK.replace('RATE', str(rate))}
        # a file with nothing of its own that runs: what holds the frame
        self.proc = await asyncio.create_subprocess_exec(build(), f'{driver.ORIGIN}/winnetkakort/tests/', '-', self.png, '{}x{}'.format(*WINDOW),
                                                         stdin=asyncio.subprocess.PIPE, stdout=asyncio.subprocess.PIPE, stderr=asyncio.subprocess.DEVNULL, limit=2 ** 26)
        self.pumping = asyncio.create_task(self.pump())
        await asyncio.wait_for(self.ready.wait(), 120)
        await self.run("document.body.style.margin = 0; return '1';")

    async def close(self):
        with contextlib.suppress(OSError):
            self.proc.stdin.write(b'QUIT\n')
            await self.proc.stdin.drain()
        try:
            await asyncio.wait_for(self.proc.wait(), 10)
        except asyncio.TimeoutError:
            self.proc.kill()
        self.pumping.cancel()
        if os.path.exists(self.png):
            os.remove(self.png)

    async def listen(self):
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
                self.errors.append(line[10:310])
            elif line.startswith(('FAIL', 'TIMEOUT')):
                self.errors.append(line[:200])

    async def run(self, body, timeout=240):
        """The body of an async function, run in the page that holds the frame."""
        self.n += 1
        self.pending[self.n] = future = asyncio.get_running_loop().create_future()
        self.proc.stdin.write(f'EVAL {self.n} {base64.b64encode(body.encode()).decode()}\n'.encode())
        await self.proc.stdin.drain()
        got = await asyncio.wait_for(future, timeout)
        return f'EXCEPTION: {got[1:301]}' if got.startswith('!') else got

    async def ev(self, expr):
        got = await self.run(f"const v = await document.getElementById('page').contentWindow.eval({json.dumps(expr)}); return JSON.stringify(v) ?? 'null';")
        return got if got.startswith('EXCEPTION') else json.loads(got)

    # ── what driver.py asks of Chrome by name ─────────────────────────────

    async def call(self, method, params=None, timeout=60):
        p = params or {}
        if method == 'Input.dispatchKeyEvent':
            does = {'keyDown': 'keydown', 'keyUp': 'keyup'}[p['type']]
            what = f"key({json.dumps(does)}, {json.dumps(p['key'])}, {json.dumps(p['code'])}, {json.dumps(p.get('text'))}, {p.get('modifiers', 0)}, {json.dumps(p.get('autoRepeat', False))})"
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
            raise driver.Stopped(f"{method}: not in Safari's engine")
        got = await self.ev(f'(__hands.{what}, 1)')
        if got != 1:
            self.errors.append(f'{what}: {got}'[:300])

    async def media(self, *features, media=''):
        if media:
            raise driver.Stopped("paper: not in Safari's engine")
        self.screen['calm'] = ('prefers-reduced-motion', 'reduce') in features
        await self.look()

    async def look(self):
        await self.run(f"window.__screen = Object.assign(window.__screen || {{}}, {json.dumps(self.screen)}); return '1';")

    async def size(self, width, height, mobile=False):
        self.screen['touch'], self.measures = mobile, (width, height)
        await self.look()
        await self.run(f"const f = document.getElementById('page'); if (f) {{ f.width = {width}; f.height = {height}; }} return '1';")

    async def go(self, address=driver.URL, ready=driver.READY):
        await self.run(f"document.getElementById('page').contentWindow.location.href = {json.dumps(address)}; return '1';")
        await self.need(f"location.pathname === {json.dumps(urlsplit(address).path)} && document.readyState === 'complete' && {ready}")

    async def load(self, width=1400, height=900, theme='light', storage=None, mobile=False, address=driver.URL, ready=driver.READY):
        await self.size(width, height, mobile)
        if storage is not None and not isinstance(storage, str):
            storage = json.dumps(storage)
        await self.run(f"document.body.replaceChildren(); localStorage.clear(); localStorage.setItem('kvot-theme', {json.dumps(theme)});"
                       + (f"localStorage.setItem('winnetkakort.v1', {json.dumps(storage)});" if storage is not None else '')
                       + f"const f = document.createElement('iframe'); f.id = 'page'; f.width = {width}; f.height = {height};"
                       f"f.style.cssText = 'display: block; border: 0;'; f.src = {json.dumps(address)}; document.body.append(f); return '1';")
        await self.need(f"location.pathname === {json.dumps(urlsplit(address).path)} && document.readyState === 'complete' && {ready}")
        await self.need('window.__quiet')

    async def file(self, selector, path):
        with open(path, 'rb') as f:
            data = base64.b64encode(f.read()).decode()
        await self.ev(f"""(() => {{
          const all = new DataTransfer(), field = document.querySelector({json.dumps(selector)});
          all.items.add(new File([Uint8Array.from(atob('{data}'), c => c.charCodeAt(0))], {json.dumps(os.path.basename(path))}, {{ type: {json.dumps(mimetypes.guess_type(path)[0] or '')} }}));
          field.files = all.files;
          field.dispatchEvent(new Event('change', {{ bubbles: true }}));
        }})()""")

    async def shot(self, name):
        if not driver.SHOTS:
            return
        os.makedirs(driver.SHOTS, exist_ok=True)
        await self.rest()
        # the engine's picture of itself lays every layer flat, and would show the
        # back of the card through its front, which no screen does
        await self.ev("document.head.insertAdjacentHTML('beforeend', '<style id=\"flat\">.wk-card[data-side=front] .wk-back, .wk-card[data-side=back] .wk-front { visibility: hidden }</style>'), 1")
        self.pictured.clear()
        self.proc.stdin.write(b'SHOT\n')
        await self.proc.stdin.drain()
        await asyncio.wait_for(self.pictured.wait(), 60)
        await self.ev("document.getElementById('flat').remove(), 1")
        to = os.path.join(driver.SHOTS, f'webkit-{name}')
        shutil.move(self.png, to)
        with contextlib.suppress(ImportError):  # only the frame of it, where the library is there
            from PIL import Image
            whole = Image.open(to)
            k = whole.width / WINDOW[0]
            whole.crop((0, 0, round(self.measures[0] * k), round(self.measures[1] * k))).save(to)


async def on_paper(page):
    """What is printed: as many papers as in Chrome, and nothing on them that Safari makes black."""
    asked = """document.querySelector('.wk-tile[data-set=t2]').click();
      for (const e of ['#wk-print-btn', '#wk-printbox input[value=%s]', '#wk-print-go']) document.querySelector(e).click();"""
    ready = "await document.fonts.ready; return '';"
    with tempfile.TemporaryDirectory(prefix='winnetkakort-paper-') as folder:
        async def printed(kind, band):
            script, pdf = os.path.join(folder, f'{kind}.js'), os.path.join(folder, f'{kind}-{band}.pdf')
            with open(script, 'w', encoding='utf-8') as f:
                f.write((asked % kind if kind != 'sidan' else '') + ready)
            program = await asyncio.create_subprocess_exec(build('winnetkakort', 'webkit-paper'), f'{driver.URL}?print', script, pdf, str(band),
                                                           stdout=asyncio.subprocess.PIPE, stderr=asyncio.subprocess.DEVNULL)
            said = (await program.communicate())[0].decode()
            if not os.path.exists(pdf):
                raise driver.Stopped(f'{kind} was not printed: {said[-200:]}')
            with open(pdf, 'rb') as f:
                data = f.read()
            if driver.SHOTS:
                os.makedirs(driver.SHOTS, exist_ok=True)
                shutil.copy(pdf, os.path.join(driver.SHOTS, f'webkit-{kind}-{band}.pdf'))
            return data

        for band, where in ((0, 'alone on the paper'), (30, 'with a header and a footer')):
            pages = [await printed(kind, band) for kind in ('kort', 'blad', 'diplom')]
            page.check(f'cards, problems and a diploma, {where}: two papers, two and one', [driver.count(p) for p in pages], [2, 2, 1])
            page.check('and no gradient, whose see-through parts would be black', [b'/Shading' in p for p in pages], [False] * 3)
            page.check(f'the page itself, by the browser’s own command, {where}: no group on two papers, so six of them', driver.count(await printed('sidan', band)), 6)


async def connect(name):
    return Safari(name)


if __name__ == '__main__':
    driver.connect = connect
    build()
    build('winnetkakort', 'webkit-paper')
    driver.main([*(part for part in (*tests('test-ui'), *tests('test-ui-more')) if part.__name__ not in LEFT_OUT), on_paper])
