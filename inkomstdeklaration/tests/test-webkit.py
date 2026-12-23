#!/usr/bin/env python3
"""inkomstdeklaration.html in Safari's engine, on macOS.

The parts of test-ui.py, and with them its checks, in WKWebViews that are on no
screen (webkit-page.swift, built here with swiftc), a few at a time. Presses and
keys are real ones, sent to the page's window, and nobody else's keyboard or
mouse is touched. Three things are done in the page instead: files are put in
its file field, files are dragged over it, and what a phone's styles would be is
asked for. A finger is a press.

Whether everything has a name for a screen reader is not asked here: that is
read from Chrome's own list. One part is this engine's own:

    mapp     where the browser has no way to write in a folder, as Safari has
             not, the button for it is not there, and the files are saved

Serve the repository as for test-ui.py (8884, or SRU_HTTP_PORT); no Chrome.
Needs Xcode's command line tools. The names of the parts, SRU_AT_ONCE,
SRU_PATIENCE and SRU_SHOTS are as there.

    python3 -u inkomstdeklaration/tests/test-webkit.py               # all of it
    python3 -u inkomstdeklaration/tests/test-webkit.py falt papper   # or some parts
"""
import asyncio
import base64
import contextlib
import importlib.util
import json
import os
import shutil
import subprocess
import sys
import tempfile
import unicodedata

sys.dont_write_bytecode = True   # no __pycache__ in the repository
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import driver  # noqa: E402

spec = importlib.util.spec_from_file_location('srutest', os.path.join(HERE, 'test-ui.py'))
ui = importlib.util.module_from_spec(spec)
spec.loader.exec_module(ui)

# What the page has to say of itself, before its own scripts; and what cannot be done to it from outside.
FIRST = r"""
(() => {
  window.__errors = [];
  window.__console = [];
  addEventListener('error', (e) => { if (e.message) __errors.push(e.message); });
  addEventListener('unhandledrejection', (e) => { __errors.push('not caught: ' + String(e.reason)); });
  const was = console.error;
  console.error = (...a) => { __console.push(a.map(String).join(' ')); was.apply(console, a); };

  /* How many keys and presses have come. */
  window.__came = { keyup: 0, pointerup: 0 };
  for (const kind in __came) addEventListener(kind, (e) => { if (e.isTrusted) __came[kind]++; }, true);

  const file = ([name, data]) => new File([typeof data === 'number' ? new Uint8Array(data) : Uint8Array.from(atob(data), c => c.charCodeAt(0))], name);
  const carried = (files) => { const d = new DataTransfer(); for (const f of files) d.items.add(file(f)); return d; };

  window.__files = (selector, files) => {
    const e = document.querySelector(selector);
    e.files = carried(files).files;
    for (const kind of ['input', 'change']) e.dispatchEvent(new Event(kind, { bubbles: true }));
  };
  window.__drag = (kind, x, y, files) => {
    (document.elementFromPoint(x, y) || document.documentElement).dispatchEvent(new DragEvent(kind, { bubbles: true, cancelable: true, composed: true, clientX: x, clientY: y, dataTransfer: carried(files) }));
  };

  /* Would the page be left without a question? */
  window.__leaves = () => { const e = new Event('beforeunload', { cancelable: true }); dispatchEvent(e); return !e.defaultPrevented; };

  /* A Mac has no finger, and its scroll bar takes room: what a phone's styles and scroll bar do is asked for here. */
  window.__phone = () => {
    const mend = (rules) => { for (const r of rules) { if (r.media && /pointer: coarse/.test(r.media.mediaText)) r.media.mediaText = r.media.mediaText.replace(/\((any-)?pointer: coarse\)/g, '(min-width: 0px)'); if (r.cssRules) mend(r.cssRules); } };
    for (const s of document.styleSheets) try { mend(s.cssRules); } catch (e) { /* another site's */ }
    document.head.append(Object.assign(document.createElement('style'), { textContent: '* { scrollbar-width: none !important; }' }));
  };
})();
"""


def build():
    """The program, built anew where its source is newer."""
    out, source = os.path.join(tempfile.gettempdir(), 'sru-webkit-page'), os.path.join(HERE, 'webkit-page.swift')
    if not os.path.exists(out) or os.path.getmtime(out) < os.path.getmtime(source):
        # Under another name first: a run under way may be using it.
        subprocess.run(['swiftc', '-O', source, '-o', f'{out}.{os.getpid()}'], check=True)
        os.replace(f'{out}.{os.getpid()}', out)
    return out


def carried(path):
    """A file as the page is given it: its name and its bytes, or how many they are where they are all zero."""
    with open(path, 'rb') as f:
        data = f.read()
    return [os.path.basename(path), len(data) if len(data) > 2 ** 20 and not any(data) else base64.b64encode(data).decode()]


class Program:
    """webkit-page, told things and heard."""

    def __init__(self, folder):
        self.folder, self.n, self.waiting, self.pages = folder, 0, {}, {}

    async def start(self):
        self.proc = await asyncio.create_subprocess_exec(build(), self.folder, limit=2 ** 28, stdin=asyncio.subprocess.PIPE, stdout=asyncio.subprocess.PIPE, stderr=asyncio.subprocess.DEVNULL)
        self.pump = asyncio.create_task(self.listen())

    async def listen(self):
        async for raw in self.proc.stdout:
            first, _, rest = raw.decode('utf-8', 'replace').rstrip('\n').partition(' ')
            if first in ('BOX', 'CHOOSER'):
                page, _, what = rest.partition(' ')
                p = self.pages[int(page)]
                (p.dialogs if first == 'BOX' else p.choosers).append(what)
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
        got = await asyncio.wait_for(f, 2 * driver.ANSWER)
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


class Page(driver.Page):
    """A page of driver.py's kind. What it asks of Chrome is done here in another way."""
    # This engine throws away what a page has kept when nobody has been there for a week.
    SAYS_KEPT = r'Sparat \d\d:\d\d\. Webbläsaren behåller det i sju dagar\.'

    def __init__(self, program, report, number):
        super().__init__(None, report, program.folder, None)
        self.program, self.number, self.finger, self.start = program, number, False, None
        program.pages[number] = self

    @classmethod
    async def new(cls, program, report):
        page = cls(program, report, int(await program.told('NEW')))
        await page.first('')
        return page

    async def first(self, script):
        await self.program.told('FIRST', self.number, base64.b64encode((driver.CLOCK + ';\n' + FIRST + script).encode()).decode())

    async def second(self):
        other = await Page.new(self.program, self.report)
        await other.go(driver.URL)
        await other.need('the page in the second tab', self.READY)
        return other

    async def ev(self, expr):
        body = f"const v = await (0, eval)({json.dumps(expr)}); return JSON.stringify([v === undefined ? null : v, window.__errors ? __errors.splice(0) : [], window.__console ? __console.splice(0) : []]);"
        try:
            got = json.loads(await self.program.told('EVAL', self.number, base64.b64encode(body.encode()).decode()))
        except RuntimeError as e:
            return f'EXCEPTION: {e}'[:300]
        self.errors += got[1]
        self.console += got[2]
        return got[0]

    async def go(self, url):
        """To an address, asked about on the way if the page would ask."""
        if await self.ev('window.__leaves ? __leaves() : true') is False:
            self.dialogs.append('beforeunload')
        await self.program.told('LOAD', self.number, url)
        if self.finger:
            await self.ev('__phone()')

    # ── Hands ────────────────────────────────────────────────────────────

    async def heard(self, kind, times, what, *rest):
        """Tell the window's mouse or keyboard to do something, and wait until the page has had it."""
        before = await self.ev(f'__came.{kind}')
        await self.program.told(what, self.number, *rest)
        await self.until(f'__came.{kind}', before + times, 5)

    async def key(self, k, shift=False):
        name = 'Space' if k == ' ' else k
        if name in driver.KEYS or name == 'Space':
            await self.heard('keyup', 1, 'KEY', name, *(['shift'] if shift else []))
        else:
            await self.type(k)

    async def type(self, text):
        await self.heard('keyup', len(text), 'TYPE', base64.b64encode(text.encode()).decode())

    async def press(self, selector):
        await self.heard('pointerup', 1, 'PRESS', *await self.place(selector))

    tap = press

    async def open(self, *paths):
        await self.ev(f"__files('#sru-fil', {json.dumps([carried(p) for p in paths])})")

    async def nameless(self):
        return []

    async def downloads(self, want):
        """The disk writes the Å of a name in two parts."""
        return {unicodedata.normalize('NFC', n): data for n, data in (await super().downloads(want)).items()}

    async def call(self, method, params=None):
        """What else driver.py and test-ui.py ask of Chrome's debugging port."""
        p = params or {}
        if method == 'Input.dispatchDragEvent':
            if p['type'] != 'dragCancel':   # the page is told nothing of that in Chrome either
                await self.ev(f"__drag({json.dumps(p['type'].lower())}, {p['x']}, {p['y']}, {json.dumps([carried(f) for f in p['data']['files']])})")
        elif method == 'Emulation.setDeviceMetricsOverride':
            await self.program.told('SIZE', self.number, f"{p['width']}x{p['height']}")
        elif method == 'Emulation.setTouchEmulationEnabled':
            self.finger = p['enabled']
        elif method == 'Emulation.setEmulatedMedia':
            await self.program.told('MEDIA', self.number, p['media'] or 'screen')
        elif method == 'Page.addScriptToEvaluateOnNewDocument':
            await self.first(p['source'])
            return {'identifier': '1'}
        elif method == 'Page.removeScriptToEvaluateOnNewDocument':
            await self.first('')
        elif method == 'Page.navigate':
            await self.go(p['url'])
        elif method == 'Page.reload':
            await self.go(await self.ev('location.href'))
        elif method == 'Page.setInterceptFileChooserDialog':
            pass   # it is always kept shut here
        elif method == 'Page.captureScreenshot':
            return {'data': await self.made('SHOT', 'page.png')}
        elif method == 'Page.printToPDF':
            return {'data': await self.made('PRINT', 'page.pdf')}
        elif method == 'Network.setBlockedURLs':
            await self.program.told('BLOCK', self.number, 'cdnjs' if p['urls'] else '-')
        else:
            raise RuntimeError(f'nothing here does {method}')
        return {}

    async def made(self, what, name):
        path = os.path.join(self.folder, name)
        await self.program.told(what, self.number, path)
        with open(path, 'rb') as f:
            return base64.b64encode(f.read()).decode()


@contextlib.asynccontextmanager
async def tab(report):
    """In place of driver.tab: a program of its own, so that a part has a storage of its own."""
    folder = tempfile.mkdtemp(prefix='sru-webkit-')
    program = Program(folder)
    await program.start()
    try:
        yield await Page.new(program, report)
    finally:
        await program.stop()
        shutil.rmtree(folder, ignore_errors=True)


async def mapp(p, check):
    await p.load()
    await p.example('INK2')
    check('no way to a folder, and no button for it', [await p.ev("typeof window.showDirectoryPicker"), await p.shown('#sru-mapp'), await p.shown('#sru-hamta')], ['undefined', False, True])
    check('nor is it spoken of', 'mapp' in await p.text('.sru-skicka'), False)


async def hamta(p, check):
    """The part puts a stand-in in place of the box for folders, so there must seem to be one from the start."""
    first = p.first
    p.first = lambda script: first('window.showDirectoryPicker = async () => { throw new DOMException("no", "AbortError"); };' + script)
    await p.first('')
    await ui.hamta(p, check)


if __name__ == '__main__':
    build()
    driver.tab = tab
    driver.run({**ui.PARTS, 'hamta': hamta, 'mapp': mapp}, 3)
