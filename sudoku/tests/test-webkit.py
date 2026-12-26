#!/usr/bin/env python3
"""sudoku.html in Safari's engine, on macOS: the parts of test-ui-more.py,
test-ui-play.py, test-ui-app.py and test-ui-safe.py, with the same checks.

An iPhone and an iPad have Safari's engine, whatever their browser is called.
Here a page in it is a WKWebView: webkit-page.swift, built with swiftc, holds
it in a window that is on no screen and does what it is told over its pipes.
The mouse and the keys are events of that window, as from real ones, so that
what gets the keyboard, what a key does by itself, how a dialog is closed and
where Back leads is the engine's own answer. A finger is not to be had on a
computer: its presses are events made by a script in the page, and where the
styles ask whether the screen is touched they are answered yes.

Left out are the parts that need what a WKWebView has not: a service worker
(`offline` and `versions` of test-ui-more.py), answers broken on their way
(`missing` and `fetched` of test-ui-safe.py) and paper (`print` of
test-ui-app.py). It has the colours and the contrast of the Mac it runs on, so
what test-ui-app.py tries with others is not tried. A click with Ctrl held is
one with the Command key here, as the Help says of a Mac, where Ctrl and a click
is the right button.

Two parts are this test's own:

    solver    the solution path of a puzzle of each level, step for step what it is in Node
    picture   a frame of a phone's camera and a picture of a printed puzzle, drawn by the
              digit reader's own script and chosen from a file, read cell for cell (needs
              numpy and Pillow; skipped without them)

No server and no Chrome are needed: each part has a program of its own and
serves the repository to itself, on a port that is free. Needs Xcode's command
line tools (swiftc). SU_WAIT is as in driver.py, SU_AT_ONCE says how many parts
run at a time (4), and SU_SHOTS=<folder> keeps a picture of each part's end.

    python3 sudoku/tests/test-webkit.py                      # all of it
    python3 sudoku/tests/test-webkit.py play                 # the parts of test-ui-play.py
    python3 sudoku/tests/test-webkit.py play:held more:board solver

Exit status is 0 when every check passes.
"""
import asyncio
import base64
import functools
import importlib.util
import json
import os
import re
import subprocess
import sys
import tempfile
import threading
from pathlib import Path

sys.dont_write_bytecode = True      # no __pycache__ in the repository
HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
sys.path[:0] = [str(HERE), str(ROOT / 'resources' / 'tests')]
import serve  # noqa: E402

SUITES = {'play': 'test-ui-play', 'more': 'test-ui-more', 'app': 'test-ui-app', 'safe': 'test-ui-safe'}
LEFT_OUT = ('more:offline', 'more:versions', 'app:print', 'safe:missing', 'safe:fetched')
AT_ONCE = int(os.environ.get('SU_AT_ONCE', '4'))
SHOTS = os.environ.get('SU_SHOTS')

# In every page, before the test's stand-ins and its own scripts.
FIRST = r"""((touch) => {
  // what it has to complain of, told as it comes
  const say = (what) => webkit.messageHandlers.test.postMessage(String(what).slice(0, 300));
  addEventListener('error', (e) => { if (e.message) say(e.message); });
  addEventListener('unhandledrejection', (e) => say(`not caught: ${e.reason}`));
  for (const kind of ['error', 'assert']) { const was = console[kind]; console[kind] = (...a) => { if (kind === 'error' || !a[0]) say(a.map(String).join(' ')); was.apply(console, a); }; }
  // what has come of the mouse and the keys, for the test to wait for
  const heard = window.__heard = {};
  for (const type of ['pointerdown', 'pointerup', 'keydown', 'keyup']) { heard[type] = 0; addEventListener(type, () => { heard[type] += 1; }, { capture: true, passive: true }); }
  // the field a chooser of files is for
  addEventListener('click', (e) => { if (e.target.type === 'file') window.__chooser = e.target.id; }, true);
  // a finger: what it presses has all of its events, wherever it is moved
  let on = null;
  window.__finger = (type, x, y) => {
    const how = (more) => ({ bubbles: true, cancelable: true, composed: true, view: window, clientX: x, clientY: y, button: 0, pointerType: 'touch', pointerId: 7, isPrimary: true, ...more });
    if (type === 'touchStart') {
      on = { el: document.elementFromPoint(x, y) || document.body, x, y };
      on.el.dispatchEvent(new PointerEvent('pointerdown', how({ buttons: 1 })));
    } else if (type === 'touchMove') {
      on.x = x; on.y = y;
      on.el.dispatchEvent(new PointerEvent('pointermove', how({ buttons: 1, button: -1 })));
    } else {
      const { el } = on;
      x = on.x; y = on.y;
      on = null;
      el.dispatchEvent(new PointerEvent('pointerup', how({ buttons: 0 })));
      const at = document.elementFromPoint(x, y);
      if (el.isConnected && (el === at || el.contains(at))) el.dispatchEvent(new MouseEvent('click', how({ detail: 1 })));
    }
    return true;
  };
  // what the styles ask about the hand that presses
  const styles = new Map();
  const dress = () => {
    const read = (q) => q.replaceAll('(pointer: coarse)', touch ? '(min-width: 0px)' : '(max-width: 0px)').replaceAll('(hover: hover)', touch ? '(max-width: 0px)' : '(min-width: 0px)');
    const over = (rules) => {
      for (const r of rules) {
        if (r.media) {
          if (!styles.has(r)) styles.set(r, r.media.mediaText);
          if (read(styles.get(r)) !== r.media.mediaText) r.media.mediaText = read(styles.get(r));
        }
        if (r.cssRules) over(r.cssRules);
      }
    };
    for (const s of document.styleSheets) { let rules = []; try { rules = s.cssRules; } catch (e) { /* another site's */ } over(rules); }
  };
  window.__touch = (yes) => { touch = yes; dress(); return true; };
  document.addEventListener('DOMContentLoaded', dress);
})(TOUCH);
"""


class Handler(serve.Handler):
    def log_message(self, *args):
        pass


def serve_repository():
    """The repository on a port that is free, for the driver's addresses."""
    server = serve.Server(('127.0.0.1', 0), functools.partial(Handler, directory=str(ROOT)))
    threading.Thread(target=server.serve_forever, daemon=True).start()
    os.environ['SU_HTTP_PORT'] = str(server.server_port)


def build():
    """The program, built anew where its source is newer."""
    out, source = Path(tempfile.gettempdir()) / 'sudoku-webkit-page', HERE / 'webkit-page.swift'
    if not out.exists() or out.stat().st_mtime < source.stat().st_mtime:
        # under another name first: a run under way may be using it
        subprocess.run(['swiftc', '-O', str(source), '-o', f'{out}.{os.getpid()}'], check=True)
        os.replace(f'{out}.{os.getpid()}', out)
    return str(out)


def suite(name):
    spec = importlib.util.spec_from_file_location(name.replace('-', '_'), HERE / f'{name}.py')
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def engine_page(driver):
    """The driver's Page, with what it asks of Chrome done in Safari's engine."""

    class Safari(driver.Page):
        def __init__(self):
            super().__init__(None)
            self.first = {}         # the scripts to run first, by page
            self.touch = {}
            self.waiting = {}

        async def open(self):
            self.proc = await asyncio.create_subprocess_exec(build(), '-AppleShowScrollBars', 'WhenScrolling', limit=2 ** 28,
                                                             stdin=asyncio.subprocess.PIPE, stdout=asyncio.subprocess.PIPE, stderr=asyncio.subprocess.DEVNULL)
            self.pumping = asyncio.create_task(self.pump())

        async def pump(self):
            async for raw in self.proc.stdout:
                what, _, rest = raw.decode('utf-8', 'replace').rstrip('\n').partition(' ')
                if what == 'SAID':
                    self.errors.append(rest.partition(' ')[2])
                elif what == 'BOX':
                    self.dialogs += 1
                elif what == 'CHOOSER':
                    self.chooser = rest
                elif what in self.waiting:
                    f = self.waiting.pop(what)
                    if not f.done():
                        f.set_result(rest)
            for f in self.waiting.values():
                if not f.done():
                    f.set_exception(RuntimeError('the pages are gone'))

        async def ask(self, what, rest=None, page=None):
            """The program told a thing, and its answer."""
            self.n += 1
            i, f = str(self.n), asyncio.get_running_loop().create_future()
            self.waiting[i] = f
            page = self.sid if page is None else page
            self.proc.stdin.write((f'{i} NEW' if what == 'NEW' else f'{i} {what} {page} {rest or ""}').encode() + b'\n')
            await self.proc.stdin.drain()
            return await asyncio.wait_for(f, max(driver.LIMIT * 2, 120))

        async def do(self, *a, **k):
            got = await self.ask(*a, **k)
            if got.startswith('!'):
                raise RuntimeError(f'{a[0]} {str(a[1:])[:80]}: {got[1:]}')
            return got

        async def ev(self, expr):
            # a promise is waited for, and what it gives is what comes back
            body = f'const v = await (0, eval)({json.dumps(f"({expr})")}); return JSON.stringify(v) ?? "null";'
            got = await self.ask('EVAL', base64.b64encode(body.encode()).decode())
            if got.startswith('!the page was left'):
                return None
            return 'EXCEPTION: ' + got[1:301] if got.startswith('!') else json.loads(got)

        async def scripts(self, page):
            text = FIRST.replace('TOUCH', json.dumps(self.touch.get(page, False))) + '\n'.join(self.first[page])
            await self.do('FIRST', base64.b64encode(text.encode()).decode(), page=page)

        async def event(self, line, kind):
            """An event of the window's, and the page has had it."""
            was = await self.ev(f'window.__heard.{kind}')
            await self.do(*line.split(' ', 1))
            got = await self.ev(f'new Promise((r) => {{ const end = Date.now() + 5000, f = () => (window.__heard.{kind} > {was} || Date.now() > end ? r(window.__heard.{kind} > {was}) : setTimeout(f, 3)); f(); }})')
            if got is False:
                raise RuntimeError(f'{line}: no {kind} came to the page')

        async def call(self, method, params=None, session=None):
            p = params or {}
            page = self.sid if session is None else session
            if method == 'Target.createTarget':
                n = await self.do('NEW')
                self.first[n] = []
                await self.scripts(n)
                await self.do('LOAD', p['url'], page=n)
                return {'result': {'targetId': n}}
            if method == 'Target.attachToTarget':
                return {'result': {'sessionId': p['targetId']}}
            if method == 'Target.closeTarget':
                await self.do('CLOSE', page=p['targetId'])
            elif method == 'Page.addScriptToEvaluateOnNewDocument':
                self.first[page].append(p['source'])
                await self.scripts(page)
                return {'result': {'identifier': p['source']}}
            elif method == 'Page.removeScriptToEvaluateOnNewDocument':
                self.first[page].remove(p['identifier'])
                await self.scripts(page)
            elif method == 'Page.reload':
                await self.ev('(setTimeout(() => location.reload(), 0), true)')
            elif method == 'Input.insertText':
                await self.ev(f"document.execCommand('insertText', false, {json.dumps(p['text'])})")
            elif method == 'Page.navigate':
                await self.do('LOAD', p['url'], page=page)
            elif method == 'Emulation.setDeviceMetricsOverride':
                await self.do('SIZE', f'{p["width"]}x{p["height"]}', page=page)
            elif method == 'Emulation.setTouchEmulationEnabled':
                self.touch[page] = p['enabled']
                await self.scripts(page)
                await self.ev(f'window.__touch ? window.__touch({json.dumps(p["enabled"])}) : false')
            elif method == 'Input.dispatchMouseEvent':
                await self.mouse(p)
            elif method == 'Input.dispatchTouchEvent':
                at = (p['touchPoints'] or [{'x': 0, 'y': 0}])[0]
                await self.ev(f'window.__finger({json.dumps(p["type"])}, {at["x"]}, {at["y"]})')
            elif method == 'Input.dispatchKeyEvent':
                down = p['type'] != 'keyUp'
                await self.event(f'KEY {"down" if down else "up"} {p["modifiers"]} {p["code"] if p["key"] == " " else p["key"]}', 'keydown' if down else 'keyup')
            elif method == 'DOM.describeNode':
                return {'result': {'node': {'attributes': ['id', await self.ev('window.__chooser')]}}}
            elif method == 'DOM.setFileInputFiles':
                await self.do('FILE', p['files'][0], page=page)
            elif method not in ('Runtime.enable', 'Page.enable', 'Network.enable', 'Page.setInterceptFileChooserDialog', 'Network.setCacheDisabled',
                                'Emulation.setFocusEmulationEnabled', 'DOM.getDocument'):
                raise RuntimeError(f"{method}: not in Safari's engine")
            return {'result': {}}

        async def short(self, *events):
            for method, params in events:       # (the page has had each before the next is made)
                await self.call(method, params)

        async def mouse(self, p):
            mods = p.get('modifiers', 0)
            if mods & driver.CTRL:
                mods = mods & ~driver.CTRL | driver.META
            if p.get('button') == 'right':
                # no real one: a menu that the page let through would open on somebody's screen
                if p['type'] == 'mousePressed':
                    await self.ev(f"document.elementFromPoint({p['x']}, {p['y']}).dispatchEvent(new MouseEvent('contextmenu',"
                                  f" {{ bubbles: true, cancelable: true, button: 2, clientX: {p['x']}, clientY: {p['y']} }}))")
                return
            kind, event = {'mouseMoved': ('drag' if p.get('buttons') else 'move', None), 'mousePressed': ('down', 'pointerdown'),
                           'mouseReleased': ('up', 'pointerup')}[p['type']]
            line = f'MOUSE {kind} {p["x"]} {p["y"]} {mods}'
            if event:
                await self.event(line, event)
            else:
                await self.do(*line.split(' ', 1))

        async def close(self, name):
            try:
                if SHOTS and self.sid is not None:
                    os.makedirs(SHOTS, exist_ok=True)
                    await self.ask('SHOT', os.path.join(os.path.abspath(SHOTS), f'webkit-{name.replace(":", "-")}.png'))
                self.proc.stdin.write(b'QUIT\n')
                await self.proc.stdin.drain()
                await asyncio.wait_for(self.proc.wait(), 10)
            except (asyncio.TimeoutError, OSError):
                self.proc.kill()

    return Safari()


PATHS = """((L, C, puzzles) => puzzles.map((p) => { const r = L.solve(C.parse(p)); return r.steps.map((s) => [s.t, s.place, s.elim]); }))"""


async def part_solver(page, driver):
    """The solution path of the last puzzle in each level's first file: here and in Node."""
    puzzles = [driver.library(level, 1, skip=999)[0] for level in range(1, 8)]
    await driver.open_tab(page)
    here = await page.ev(f'{PATHS}(SU_LOGIC, SU_CORE, {json.dumps(puzzles)})')
    code = f"const C = require('./sudoku/js/sudoku-core.js'), L = require('./sudoku/js/sudoku-logic.js'); console.log(JSON.stringify({PATHS}(L, C, {json.dumps(puzzles)})))"
    there = json.loads(subprocess.run(['node', '-e', code], capture_output=True, text=True, cwd=ROOT, check=True).stdout)
    driver.check('seven puzzles, one of each level, solved step by step', [len(there), min(map(len, there)) > 20], [7, True])
    for level, (a, b) in enumerate(zip(here, there), 1):
        driver.check(f'level {level}: {len(b)} steps, the same here as in Node', a == b)


async def part_picture(page, driver):
    """A photo of a puzzle, chosen from a file as a visitor does it, and read by the page."""
    try:
        import numpy  # noqa: F401
        from PIL import Image
    except ImportError:
        print('skipped: no numpy and Pillow to draw the picture with')
        return
    await driver.open_tab(page, 390, 664, True)
    for style in ('camera', 'print'):
        with tempfile.TemporaryDirectory(prefix='su-pic-') as folder:
            subprocess.run([sys.executable, str(ROOT / 'sudoku/scripts/train-sudoku-digits.py'), 'render', '--out', folder, '--n', '1', '--seed', '20261129',
                            '--style', style, '--puzzle', driver.P1], check=True, stdout=subprocess.DEVNULL)
            truth = ''.join(str(d) if d else '.' for d in json.loads((Path(folder) / '00000.json').read_text())['digits'])
            jpg = Path(folder) / 'puzzle.jpg'
            Image.open(Path(folder) / '00000.pgm').convert('RGB').save(jpg, quality=88)
            await driver.load(page)
            page.chooser = None
            await driver.press(page, '#su-tile-import')
            await driver.press(page, 'label[for="su-file-pick"]')
            for _ in range(200):
                if page.chooser is not None:
                    break
                await asyncio.sleep(0.05)
            await page.do('FILE', str(jpg))
            await driver.need(page, '!!(SU.inspect().review && SU.inspect().review.digits)', 'the picture read', limit=60)
            got = await page.ev('SU.inspect().review.digits')
            right = sum(a == b for a, b in zip(got, truth))
            driver.check(f'{style}: a picture chosen from a file, {right} of 81 cells read as drawn and no digit in an empty one',
                         [right >= 80, [i for i in range(81) if truth[i] == '.' and got[i] != '.']], [True, []])


OWN = {'solver': part_solver, 'picture': part_picture}


async def one(name):
    """A part, in this process: its checks said as they are made."""
    serve_repository()
    import driver
    kind, _, part = name.partition(':')
    page = engine_page(driver)
    await page.open()
    try:
        if kind in OWN:
            await OWN[kind](page, driver)
        else:
            await suite(SUITES[kind]).PARTS[part](page)
    except Exception as e:
        driver.check(f'{name}: the part ran to its end', f'{type(e).__name__}: {e}', True)
    driver.check(f'{name}: no error of the page\'s, and nothing on the console', page.errors, [])
    driver.check(f'{name}: no box of the browser\'s own', page.dialogs, 0)
    await page.close(name)
    print(f'{driver.checks - len(driver.failures)} of {driver.checks} checks passed')
    return 1 if driver.failures else 0


async def main(asked):
    os.environ.setdefault('SU_HTTP_PORT', '0')
    parts = [*OWN] + [f'{k}:{p}' for k, s in SUITES.items() for p in suite(s).PARTS if f'{k}:{p}' not in LEFT_OUT]
    unknown = [a for a in asked if a not in parts and a not in SUITES]
    if unknown:
        print(f'No such part: {", ".join(unknown)}. The parts are: {", ".join(parts)}; or {" and ".join(SUITES)}, all of either.')
        return 2
    parts = [p for p in parts if not asked or p in asked or p.split(':')[0] in asked]
    build()
    gate, good, total, failed = asyncio.Semaphore(AT_ONCE), 0, 0, []

    async def run(name):
        nonlocal good, total
        async with gate:
            p = await asyncio.create_subprocess_exec(sys.executable, __file__, '--one', name, stdout=asyncio.subprocess.PIPE, stderr=asyncio.subprocess.STDOUT)
            text = (await p.communicate())[0].decode('utf-8', 'replace')
        print(f'--- {name} ---\n{text}', flush=True)
        m = re.search(r'(\d+) of (\d+) checks passed\n$', text)
        if m:
            good, total = good + int(m[1]), total + int(m[2])
        if p.returncode or not m:
            failed.append(name)
    await asyncio.gather(*[run(p) for p in parts])
    print(f'{good} of {total} checks passed in {len(parts)} parts')
    if failed:
        print('FAILED: ' + ', '.join(failed))
    return 1 if failed else 0


if __name__ == '__main__':
    args = sys.argv[1:]
    sys.exit(asyncio.run(one(args[1]) if args[:1] == ['--one'] else main(args)))
