#!/usr/bin/env python3
"""tangent.html in Safari's engine, on macOS: the parts of test-ui.py and
test-ui-more.py that can be played there, with the same checks.

A page in Safari's engine is a WKWebView: the program of the drawing game's
tests (cyklar/tests/webkit-phone.swift, built here with swiftc), a window off
every screen that does what it is told over its pipes. The page is opened in a
frame as large as the screen a part asks for. What test-ui.py has Chrome do
from outside is done here from inside the page: a finger, a click and a key
are events made by a script, and so is what a browser does by itself with a
key (a letter written in a field, Enter on a button, Esc in a dialog). What a
screen says of itself is made up too: that it is touched, which way it is
turned, whether less motion is asked for. The page's own scripts, its layout
and what it draws are the engine's.

No sound is made. The engine has no switch for it as Chrome has, so before
the page's own scripts run it is given a way out for its sound that never
opens.

Same server as test-ui.py (port 8866, TG_HTTP_PORT for another); no Chrome.
Needs Xcode's command line tools (swiftc). TG_SHOTS=<folder> keeps pictures
of the pages, TG_JOBS=<n> runs n parts at a time (three unless it is given).

    python3 tangent/tests/test-webkit.py [part ...]
"""
import asyncio
import base64
import importlib.util
import json
import os
import shutil
import subprocess
import tempfile

HERE = os.path.dirname(os.path.abspath(__file__))
spec = importlib.util.spec_from_file_location('tgmore', os.path.join(HERE, 'test-ui-more.py'))
MORE = importlib.util.module_from_spec(spec)
spec.loader.exec_module(MORE)        # (with test-ui.py in it, as T)
T = MORE.T
T.JOBS = int(os.environ.get('TG_JOBS', '3'))

# not in Safari's engine here: desktop and controls want a real mouse's
# buttons, fullscreen a window that can fill a screen, visits a browser's
# languages and a storage that refuses; back, offline and missing a page
# that is no frame of another's
LEFT_OUT = ('desktop', 'controls', 'fullscreen', 'visits', 'back', 'offline', 'missing')

WINDOW = (1920, 1080)   # the largest screen asked for

# Run in the page before its own scripts.
BEFORE = r"""(() => {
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

  // what goes wrong is told
  const tell = (s) => parent.webkit.messageHandlers.log.postMessage('ERROR ' + s);
  addEventListener('error', (e) => { if (e.message) tell(e.message + ' (' + String(e.filename).split('/').pop() + ':' + e.lineno + ')'); });
  addEventListener('unhandledrejection', (e) => tell('rejected: ' + String(e.reason)));
  const say = console.error;
  console.error = (...a) => { tell(a.map(String).join(' ')); say.apply(console, a); };

  // the screen
  const SCREEN = @SCREEN@, media = window.matchMedia.bind(window);
  if (SCREEN.touch) Object.defineProperty(Navigator.prototype, 'maxTouchPoints', { get: () => 10 });
  const known = {
    '(any-pointer: fine)': !SCREEN.touch, '(pointer: fine)': !SCREEN.touch, '(any-pointer: coarse)': SCREEN.touch, '(pointer: coarse)': SCREEN.touch,
    '(hover: hover)': !SCREEN.touch, '(prefers-reduced-motion: reduce)': SCREEN.calm, '(prefers-color-scheme: dark)': false,
  };
  window.matchMedia = (q) => (q in known ? { media: q, matches: known[q], addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} } : media(q));
  Object.defineProperty(Navigator.prototype, 'languages', { get: () => SCREEN.languages });
  Object.defineProperty(Navigator.prototype, 'language', { get: () => SCREEN.languages[0] });
  Object.defineProperty(screen, 'orientation', { configurable: true, value: { get angle() { return parent.__angle || 0; }, type: 'any', addEventListener() {}, removeEventListener() {} } });
  Object.defineProperty(window, 'orientation', { configurable: true, get() { const a = parent.__angle || 0; return a > 180 ? a - 360 : a; } });

  // the same for the styles, once they are there: their rules for a finger or a mouse
  window.__screen = () => {
    const over = (rules) => {
      for (const r of rules) {
        if (r.media) {
          r.media.mediaText = r.media.mediaText.replace(/\((any-)?pointer: coarse\)|\(hover: none\)/g, SCREEN.touch ? '(min-width: 0px)' : '(max-width: 0px)')
            .replace(/\((any-)?pointer: fine\)|\(hover: hover\)/g, SCREEN.touch ? '(max-width: 0px)' : '(min-width: 0px)')
            .replace(/\(prefers-reduced-motion: (reduce|no-preference)\)/g, (q, what) => ((what === 'reduce') === SCREEN.calm ? '(min-width: 0px)' : '(max-width: 0px)'));
        }
        if (r.cssRules) over(r.cssRules);
      }
    };
    for (const s of document.styleSheets) over(s.cssRules);
  };

  // hands
  const at = (x, y) => document.elementFromPoint(x, y) || document.documentElement;
  const fire = (el, Type, type, o) => el.dispatchEvent(new Type(type, Object.assign({ bubbles: true, cancelable: true, composed: true, view: window }, o)));
  const finger = (type, el, p, o) => fire(el, PointerEvent, type, Object.assign({ pointerId: p.id + 2, pointerType: 'touch', isPrimary: p.id === 0, clientX: p.x, clientY: p.y, button: 0 }, o));
  const click = (el, x, y) => {
    const field = el.closest('input[type="text"], input:not([type])'), focus = document.activeElement;
    if (field) field.focus(); else if (focus && focus !== document.body) focus.blur();
    fire(el, MouseEvent, 'click', { detail: 1, clientX: x, clientY: y, button: 0 });
  };
  const down = new Map();
  window.__hands = {
    touch(points) { for (const p of points) { const el = at(p.x, p.y); down.set(p.id, { el, p }); finger('pointerdown', el, p, { buttons: 1 }); } },
    draw(points) { for (const p of points) { const d = down.get(p.id); if (d) { d.p = p; d.drawn = true; finger('pointermove', d.el, p, { buttons: 1 }); } } },
    lift() {
      const alone = down.size === 1 && ![...down.values()][0].drawn;   // a tap of one finger is a click too
      for (const [id, { el, p }] of [...down]) {
        down.delete(id);
        finger('pointerup', el.isConnected ? el : document.body, p, { buttons: 0 });
        if (alone && el.isConnected) click(el, p.x, p.y);
      }
    },
    mouse(kind, x, y) {
      const el = at(x, y), o = { clientX: x, clientY: y, button: 0, pointerType: 'mouse', pointerId: 1, isPrimary: true };
      if (kind === 'mousePressed') { this.on = el; fire(el, PointerEvent, 'pointerdown', o); fire(el, MouseEvent, 'mousedown', o); }
      else if (kind === 'mouseMoved') fire(el, PointerEvent, 'pointermove', o);
      else {
        fire(el, PointerEvent, 'pointerup', o); fire(el, MouseEvent, 'mouseup', o);
        // a click is on what holds both where it was pressed and where it was let go
        let to = this.on && this.on.isConnected ? this.on : null;
        while (to && !to.contains(el)) to = to.parentElement;
        if (to) click(to === this.on ? this.on : to, x, y);
      }
    },
    write(text) {
      const f = document.activeElement;
      for (const ch of text) {
        if (f.maxLength > 0 && f.value.length - (f.selectionEnd - f.selectionStart) + ch.length > f.maxLength) break;
        f.setRangeText(ch, f.selectionStart, f.selectionEnd, 'end');
        fire(f, InputEvent, 'input', { data: ch, inputType: 'insertText' });
      }
    },
    key(type, code, key, text) {
      const el = document.activeElement || document.body, on = el.closest('button, a'), field = el.closest('input[type="text"], input:not([type])');
      if (!fire(el, KeyboardEvent, type, { code, key }) || type === 'keyup') {
        if (type === 'keyup' && key === ' ' && on && this.space === el) fire(el, MouseEvent, 'click', { detail: 0 });
        return;
      }
      // what the browser does by itself with a key
      this.space = key === ' ' && on ? el : null;
      if (key === 'Enter') { if (on) fire(el, MouseEvent, 'click', { detail: 0 }); else if (field && field.form) field.form.requestSubmit(); }
      else if (key === 'Escape') { const d = [...document.querySelectorAll('dialog[open]')].pop(); if (d && d.dispatchEvent(new Event('cancel', { cancelable: true }))) d.close(); }
      else if (field && text) this.write(text);
      else if (el.type === 'range' && /^Arrow(Left|Right)$/.test(key)) { if (key === 'ArrowLeft') el.stepDown(); else el.stepUp(); fire(el, Event, 'input'); }
    },
  };
})();"""


def build():
    out = os.path.join(tempfile.gettempdir(), 'cyklar-webkit-phone')
    src = os.path.join(HERE, '..', '..', 'cyklar', 'tests', 'webkit-phone.swift')
    if not os.path.exists(out) or os.path.getmtime(out) < os.path.getmtime(src):
        subprocess.run(['swiftc', '-O', src, '-o', out], check=True)
    return out


class Safari(T.Page):
    """A page in Safari's engine, looked at and pressed as test-ui.py does it."""

    def __init__(self, proc, png, calm, languages):
        super().__init__(None)
        self.proc, self.png = proc, png
        self.scripts = [T.CLOCK]
        self.screen = {'touch': False, 'calm': calm, 'languages': languages.split(',')}
        self.kept = False
        self.up = asyncio.Event()
        self.taken = asyncio.Event()

    async def pump(self):
        while True:
            raw = await self.proc.stdout.readline()
            if not raw:
                break
            line = raw.decode('utf-8', 'replace').rstrip()
            if line.startswith('VALUE '):
                _, i, *rest = line.split(' ', 2)
                fut = self.pending.pop(i, None)
                if fut and not fut.done():
                    fut.set_result(rest[0] if rest else 'null')
            elif line == 'READY':
                self.up.set()
            elif line == 'SHOT':
                self.taken.set()
            elif line.startswith('LOG ERROR '):
                self.errors.append(line[10:310])
            elif line.startswith(('FAIL', 'TIMEOUT')):
                self.errors.append(line[:200])
        for fut in self.pending.values():
            if not fut.done():
                fut.set_exception(RuntimeError('the page is gone'))

    async def run(self, body, timeout=60):
        """The body of an async function, run in the page that holds the frame."""
        self.n += 1
        i = str(self.n)
        fut = asyncio.get_running_loop().create_future()
        self.pending[i] = fut
        self.proc.stdin.write(f'EVAL {i} {base64.b64encode(body.encode()).decode()}\n'.encode())
        await self.proc.stdin.drain()
        r = await asyncio.wait_for(fut, timeout)
        if r.startswith('!'):
            raise RuntimeError(r[1:400])
        return r

    async def js(self, expr):
        code = f'(async () => JSON.stringify(await ({expr})))()'
        return json.loads(await self.run(f"return await document.getElementById('page').contentWindow.eval({json.dumps(code)});"))

    async def do(self, what):
        await self.js(f'(__hands.{what}, 1)')
        await self.frames()

    async def call(self, method, params=None, timeout=60):
        """What test-ui.py asks of Chrome by name now and then."""
        if method == 'Input.dispatchMouseEvent':
            await self.js(f"(__hands.mouse({json.dumps(params['type'])}, {params['x']}, {params['y']}), 1)")
        elif method == 'Input.insertText':
            await self.js(f"(__hands.write({json.dumps(params['text'])}), 1)")
        else:
            raise RuntimeError(f'{method}: not in Safari\'s engine')

    async def before(self, script):
        self.scripts.append(script)

    async def device(self, w, h, touch=False, angle=None, dpr=2):
        self.screen['touch'] = touch
        self.size = (w, h)
        await self.run(f"window.__angle = {angle or 0}; const f = document.getElementById('page'); if (f) {{ f.width = {w}; f.height = {h}; }} return '1';")

    async def load(self):
        scripts = BEFORE.replace('@SCREEN@', json.dumps(self.screen)) + ''.join('\n' + q for q in self.scripts)
        head = '<head><script>' + scripts + '</script>'
        first = '<script src="./resources/js/kvot-errors.js'   # the first of the scripts at the page's end: the styles are there by then
        await self.run("const html = await (await fetch('/tangent.html', { cache: 'no-store' })).text(), f = document.createElement('iframe');"
                       f" f.id = 'page'; f.width = {self.size[0]}; f.height = {self.size[1]}; f.style.cssText = 'display: block; border: 0;';"
                       " document.body.replaceChildren(f); const d = f.contentDocument; d.open();"
                       f" d.write(html.replace('<head>', () => {json.dumps(head)}).replace({json.dumps(first)}, () => {json.dumps('<script>__screen()</script>' + first)})); d.close(); return '1';")
        await self.ready()
        if not await self.js('window.__quiet === true'):
            await close_page(self)
            raise RuntimeError('the page could not be made silent')

    async def go(self, kept=None, url=None):
        if kept is not None and not self.kept:
            text = kept if isinstance(kept, str) else json.dumps(kept)
            await self.run(f"localStorage.setItem('tangent.v1', {json.dumps(text)}); return '1';")
        self.kept = True
        await self.load()

    async def reload(self):
        await self.load()

    async def shot(self, name):
        if not T.SHOTS:
            return
        os.makedirs(T.SHOTS, exist_ok=True)
        self.taken.clear()
        self.proc.stdin.write(b'SHOT\n')
        await self.proc.stdin.drain()
        await asyncio.wait_for(self.taken.wait(), 30)
        to = os.path.join(T.SHOTS, f'webkit-{name}.png')
        shutil.move(self.png, to)
        try:   # only the frame of it, where the library is there
            from PIL import Image
            im = Image.open(to)
            k = im.width / WINDOW[0]
            im.crop((0, 0, round(self.size[0] * k), round(self.size[1] * k))).save(to)
        except ImportError:
            pass

    async def key_down(self, code, key, text=None):
        await self.do(f"key('keydown', {json.dumps(code)}, {json.dumps(key)}, {json.dumps(text)})")

    async def key_up(self, code, key):
        await self.do(f"key('keyup', {json.dumps(code)}, {json.dumps(key)})")

    async def type(self, text):
        for ch in text:
            code = 'Space' if ch == ' ' else 'Key' + ch.upper() if ch.isascii() and ch.isalpha() else ''
            await self.js(f"(__hands.key('keydown', {json.dumps(code)}, {json.dumps(ch)}, {json.dumps(ch)}), __hands.key('keyup', {json.dumps(code)}, {json.dumps(ch)}), 1)")
        await self.frames()

    async def touch_down(self, points):
        await self.do(f"touch({json.dumps([{'x': x, 'y': y, 'id': k} for k, (x, y) in enumerate(points)])})")

    async def touch_move(self, points):
        await self.do(f"draw({json.dumps([{'x': x, 'y': y, 'id': k} for k, (x, y) in enumerate(points)])})")

    async def touch_up(self):
        await self.do('lift()')


async def open_page(theme='light', motion='no-preference', languages='en-GB,en'):
    fd, png = tempfile.mkstemp('.png', 'tangent-webkit-')
    os.close(fd)
    # a folder's list: a page of the same server with nothing of its own in it
    proc = await asyncio.create_subprocess_exec(build(), f'http://127.0.0.1:{T.HTTP}/tangent/tests/', '-', png, f'{WINDOW[0]}x{WINDOW[1]}',
                                                stdin=asyncio.subprocess.PIPE, stdout=asyncio.subprocess.PIPE, stderr=asyncio.subprocess.DEVNULL, limit=2 ** 26)
    page = Safari(proc, png, motion == 'reduce', languages)
    asyncio.ensure_future(page.pump())
    await asyncio.wait_for(page.up.wait(), 60)
    await page.run(f"history.replaceState(null, '', '/tangent.html'); document.body.style.margin = 0; localStorage.setItem('kvot-theme', '{theme}'); return '1';")
    return page


async def close_page(page):
    try:
        page.proc.stdin.write(b'QUIT\n')
        await page.proc.stdin.drain()
        await asyncio.wait_for(page.proc.wait(), 10)
    except Exception:
        page.proc.kill()
    if os.path.exists(page.png):
        os.remove(page.png)


if __name__ == '__main__':
    T.open_page, T.close_page, MORE.FRAMED, MORE.STILL = open_page, close_page, True, True
    T.PARTS = [q for q in MORE.BOTH if q.__name__ not in LEFT_OUT]
    build()
    asyncio.run(T.main())
