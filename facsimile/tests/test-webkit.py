#!/usr/bin/env python3
"""facsimile.html in Safari's engine, on macOS.

The parts of test-ui-aids.py, and with them its checks, in WKWebViews that are
on no screen (webkit-page.swift, built here with swiftc), a few at a time.
Presses, keys and the wheel are real ones, sent to the page's own window, and
nobody else's keyboard or mouse is touched. Three things are done in the page
instead: files are put in its file fields, files are dragged over it, and an
undo that the page leaves to the browser is asked for there, since there is no
Edit menu. What a phone's styles are is asked for too.

A Mac has no finger, and the mouse's right button would open the engine's own
menu on the screen: the three checks that need them are left out. A part more is
only here, clipboard: what the page copies, with no stand-in before it. The
program has a clipboard of its own for that, and the user's is left alone.

Serve the repository as for test-ui-aids.py (8765, or FAC_HTTP_PORT); no Chrome.
Needs Xcode's command line tools. The names of the parts, FAC_SIDE, FAC_WAIT and
FAC_SITE are as there. FAC_SHOTS=<folder> keeps a picture of each part's end.

    python3 -u facsimile/tests/test-webkit.py               # all of it
    python3 -u facsimile/tests/test-webkit.py find edit     # or some parts
"""
import asyncio
import base64
import importlib.util
import json
import os
import shutil
import subprocess
import sys
import tempfile
import time

sys.dont_write_bytecode = True   # no __pycache__ in the repository
HERE = os.path.dirname(os.path.abspath(__file__))
SHOTS = os.environ.get('FAC_SHOTS')
spec = importlib.util.spec_from_file_location('aids', os.path.join(HERE, 'test-ui-aids.py'))
aids = importlib.util.module_from_spec(spec)
spec.loader.exec_module(aids)

# What the page has to say of itself, before its own scripts; and what cannot be done to it from outside.
FIRST = r"""
(() => {
  window.__errors = [];
  window.__console = [];
  addEventListener('error', (e) => { if (e.message) __errors.push(e.message); });
  addEventListener('unhandledrejection', (e) => { __errors.push('not caught: ' + String(e.reason)); });
  for (const kind of ['error', 'warn', 'assert']) {
    const was = console[kind];
    console[kind] = (...a) => { if (kind !== 'assert' || !a[0]) __console.push(a.map(String).join(' ').slice(0, 300)); was.apply(console, a); };
  }

  /* How many of the hands' events have come. */
  window.__came = { keyup: 0, pointerdown: 0, pointermove: 0, pointerup: 0, wheel: 0 };
  for (const kind in __came) addEventListener(kind, (e) => { if (e.isTrusted) __came[kind]++; }, { capture: true, passive: true });

  const carried = (files) => {
    const d = new DataTransfer();
    for (const [name, data] of files) d.items.add(new File([Uint8Array.from(atob(data), (c) => c.charCodeAt(0))], name));
    return d;
  };
  window.__files = (selector, files) => {
    const e = document.querySelector(selector);
    e.files = carried(files).files;
    for (const kind of ['input', 'change']) e.dispatchEvent(new Event(kind, { bubbles: true }));
  };
  window.__drag = (kind, x, y, files) => {
    (document.elementFromPoint(x, y) || document.documentElement).dispatchEvent(new DragEvent(kind, { bubbles: true, cancelable: true, composed: true, clientX: x, clientY: y, dataTransfer: carried(files) }));
  };

  /* The clipboard, which the test's stand-in is put before: to have it back, and to leave it again. An empty page has none. */
  const C = navigator.clipboard && Object.getPrototypeOf(navigator.clipboard), real = C && C.writeText;
  let standin = null;
  window.__clipboard = (own) => { standin = standin || C.writeText; C.writeText = own ? real : standin; };

  /* What a phone's styles are, asked for: the rules that ask for a finger are there without one. */
  window.__phone = () => {
    const mend = (rules) => { for (const r of rules) { if (r.media && /pointer: coarse/.test(r.media.mediaText)) r.media.mediaText = r.media.mediaText.replace(/\((any-)?pointer: coarse\)/g, '(min-width: 0px)'); if (r.cssRules) mend(r.cssRules); } };
    for (const s of document.styleSheets) try { mend(s.cssRules); } catch (e) { /* another site's */ }
  };
})();
"""

# key: the Mac's code for it, and the character it comes with
KEYS = {'Enter': (36, '\r'), 'Escape': (53, '\x1b'), 'Tab': (48, '\t'), 'ArrowLeft': (123, '\uf702'), 'ArrowRight': (124, '\uf703'),
        'ArrowDown': (125, '\uf701'), 'ArrowUp': (126, '\uf700'), 'Home': (115, '\uf729'), 'End': (119, '\uf72b'), 'F3': (99, '\uf706'),
        'F13': (105, '\uf710'), ' ': (49, ' '), '/': (44, '/'), 'f': (3, 'f'), 's': (1, 's'), 'z': (6, 'z'), 'y': (16, 'y'), '.': (47, '.'),
        **{str(n): (code, str(n)) for n, code in enumerate((29, 18, 19, 20, 21, 23, 22, 26, 28, 25))}}


def b64(text):
    return base64.b64encode(text.encode('utf-8')).decode()


def build():
    """The program, built anew where its source is newer."""
    out, source = os.path.join(tempfile.gettempdir(), 'fac-webkit-page'), os.path.join(HERE, 'webkit-page.swift')
    if not os.path.exists(out) or os.path.getmtime(out) < os.path.getmtime(source):
        # Under another name first: a run under way may be using it.
        subprocess.run(['swiftc', '-O', source, '-o', f'{out}.{os.getpid()}'], check=True)
        os.replace(f'{out}.{os.getpid()}', out)
    return out


class Program:
    """webkit-page, told things and heard."""

    def __init__(self):
        self.n, self.waiting, self.pages = 0, {}, {}

    async def start(self):
        self.proc = await asyncio.create_subprocess_exec(build(), limit=2 ** 28, stdin=asyncio.subprocess.PIPE, stdout=asyncio.subprocess.PIPE, stderr=asyncio.subprocess.DEVNULL)
        self.pump = asyncio.create_task(self.listen())

    async def listen(self):
        async for raw in self.proc.stdout:
            first, _, rest = raw.decode('utf-8', 'replace').rstrip('\n').partition(' ')
            if first == 'BOX':
                self.pages[int(rest.split()[0])].dialogs += 1
            elif first in self.waiting:
                f = self.waiting.pop(first)
                if not f.done():
                    f.set_result(rest)
        for f in self.waiting.values():
            if not f.done():
                f.set_exception(RuntimeError('the program has ended'))

    async def told(self, what, *rest):
        """Tell it something; its answer. What went wrong is raised."""
        self.n += 1
        f = self.waiting[str(self.n)] = asyncio.get_running_loop().create_future()
        self.proc.stdin.write(' '.join([str(self.n), what, *map(str, rest)]).encode() + b'\n')
        await self.proc.stdin.drain()
        got = await asyncio.wait_for(f, 600)
        if got.startswith('!'):
            raise RuntimeError(f'{what}: {got[1:400]}')
        return got

    async def stop(self):
        try:
            self.proc.stdin.write(b'QUIT\n')
            await self.proc.stdin.drain()
            await asyncio.wait_for(self.proc.wait(), 20)
        except (asyncio.TimeoutError, OSError):
            self.proc.kill()
        self.pump.cancel()


class Page(aids.Page):
    """A page of test-ui-aids.py's kind. What it asks of Chrome is done here in another way."""
    FINGER = RIGHT = False
    phone = False

    # --- the page ------------------------------------------------------------------------------------------------------
    async def open(self, width=1500, height=950, frag='', mobile=False, first='', load=True):
        self.number = int(await self.b.told('NEW'))
        self.b.pages[self.number] = self
        await self.b.told('FIRST', self.number, b64(FIRST + aids.STANDINS + first))
        await self.size(width, height, mobile)
        if load:
            await self.goto(frag)

    async def goto(self, frag=''):
        await super().goto(frag)
        await self.dress()

    async def reload(self):
        await super().reload()
        await self.dress()

    async def dress(self):
        """A phone's styles, on a page that is one: asked for anew of each page that is loaded."""
        if self.phone:
            await self.ev('window.__phone && __phone()')

    async def close(self):
        if self.folder:
            shutil.rmtree(self.folder, ignore_errors=True)
        if SHOTS:
            os.makedirs(SHOTS, exist_ok=True)
            await self.b.told('SHOT', self.number, os.path.join(os.path.abspath(SHOTS), f'{self.name}.png'))
        await self.b.told('CLOSE', self.number)

    async def ev(self, expr):
        body = (f'const v = await (0, eval)({json.dumps(expr)}); return JSON.stringify([v === undefined ? null : v,'
                ' window.__errors ? __errors.splice(0) : [], window.__console ? __console.splice(0) : []]);')
        try:
            got = json.loads(await self.b.told('EVAL', self.number, b64(body)))
        except RuntimeError as e:
            return f'EXCEPTION: {e}'[:300]
        self.errors += got[1]
        self.console += got[2]
        return got[0]

    async def call(self, method, params=None):
        """What test-ui-aids.py's own goto and reload ask for; it has no other word with this engine."""
        if method == 'Page.navigate':
            await self.b.told('LOAD', self.number, params['url'])
        elif method == 'Page.reload':
            await self.b.told('RELOAD', self.number)
        else:
            raise RuntimeError(f'nothing here does {method}')

    async def size(self, width, height, mobile=False):
        await self.b.told('SIZE', self.number, f'{width}x{height}')
        await self.until(f'window.innerWidth === {width}', limit=10)
        self.phone = mobile
        await self.dress()
        await self.frames()

    # --- the hands -----------------------------------------------------------------------------------------------------
    async def heard(self, kind, limit, what, *rest):
        """The window's mouse or keyboard told to do something, and the page asked until it has had it; whether it has."""
        before = await self.ev(f'__came.{kind}')
        await self.b.told(what, self.number, *rest)
        end = time.monotonic() + limit
        while await self.ev(f'__came.{kind}') == before:
            if time.monotonic() >= end:
                return False
            await asyncio.sleep(0.02)
        return True

    async def mouse(self, kind, x, y, **more):
        what = {'mouseMoved': 'drag' if more.get('buttons') else 'move', 'mousePressed': 'down', 'mouseReleased': 'up', 'mouseWheel': 'wheel'}[kind]
        if what == 'wheel':
            came = await self.heard('wheel', 20, 'WHEEL', x, y, more.get('deltaX', 0), more.get('deltaY', 0))
        else:
            # The mouse moved to where it is already is no event.
            event, limit = {'down': ('pointerdown', 20), 'up': ('pointerup', 20)}.get(what, ('pointermove', 0.5))
            came = await self.heard(event, limit, 'MOUSE', what, x, y, more.get('clickCount', 0)) or event == 'pointermove'
        if not came:
            self.note(f'the page never had the mouse {what} at {x:.0f}, {y:.0f}')

    async def key(self, k, mods=0, commands=None, half=None):
        code, bare = KEYS[k]
        if mods & aids.SHIFT:
            bare = '\x19' if k == 'Tab' else bare.upper()
        text = chr(ord(bare.lower()) - 96) if mods & aids.CTRL and bare.isalpha() else bare
        n = await self.ev('window.__keys.length')
        if half == 'down':
            await self.b.told('KEY', self.number, code, b64(text), b64(bare), mods, half)
            await self.until(f'window.__keys.length > {n}', limit=20)
        elif not await self.heard('keyup', 20, 'KEY', code, b64(text), b64(bare), mods, half or ''):
            self.note(f'the page never had the key {k}')
        # What the Edit menu would do with a key that the page leaves alone.
        if commands and await self.ev(f'!(window.__keys[{n}] || {{}}).defaultPrevented'):
            before = await self.ev('window.__typed')
            if await self.ev(f'document.execCommand({json.dumps(commands[0])})'):
                await self.until(f'window.__typed > {before}', limit=20)

    async def typed(self, text):
        before = await self.ev('window.__typed')
        await self.b.told('TEXT', self.number, b64(text))
        await self.until(f'window.__typed > {before}')

    @staticmethod
    def carried(paths):
        """Files as the page is given them: their names and their bytes."""
        out = []
        for path in paths:
            with open(path, 'rb') as f:
                out.append([os.path.basename(path), base64.b64encode(f.read()).decode()])
        return json.dumps(out)

    async def give(self, sel, *paths):
        await self.ev(f'__files({json.dumps(sel)}, {self.carried(paths)})')

    async def drop(self, *paths):
        for kind in ('dragenter', 'dragover', 'drop'):
            await self.ev(f'__drag({json.dumps(kind)}, 700, 400, {self.carried(paths)})')


async def part_clipboard(p):
    """What is copied is on the clipboard, and is what the stand-in is handed, whose text test-ui-aids.py goes through."""
    await p.open()
    await p.setting('TEND', '0.01')
    await p.run()
    await p.ev("document.querySelector('[data-tab=\"compare\"]').click()")
    await p.press('#facCmpAdd')
    for tab, menu, action, what in (('table', '#facExportBtn', 'fac:copyTable', 'the table'), ('reactions', '#facRxnExportBtn', 'fac:rxnCopy', 'what made a species'),
                                    ('compare', '#facCmpExportBtn', 'fac:cmpCopy', 'the list of runs')):
        await p.tab(tab)
        await p.until(f'!document.querySelector({json.dumps(menu)}).disabled')
        got = []
        for own in (False, True):
            await p.ev(f'__clipboard({json.dumps(own)})')
            since = await p.ev('__said.length')
            await p.press(menu)
            await p.press(f'[data-on-click="{action}"]')
            await p.until(f'__said.length > {since}')
            got.append([await p.ev(aids.STATUS), base64.b64decode(await p.b.told('CLIP', p.number)).decode() if own else await p.ev('__clip.text')])
        p.check(f'{what}: copied, and on the clipboard', [got[1][0].startswith('Copied '), got[1] == got[0], got[1][1].count('\t') > 0], [True, True, True])


async def main():
    aids.PARTS['clipboard'] = part_clipboard
    names = aids.named()
    aids.Page = Page
    program = Program()
    await program.start()
    try:
        pages = await aids.side_by_side(program, names)
    finally:
        await program.stop()
    aids.verdict(pages)


if __name__ == '__main__':
    asyncio.run(main())
