#!/usr/bin/env python3
"""smui.html in Safari's engine, on macOS.

The suites of the page itself (SUITES below: its grid, its keyboard, its
files, its reports' tables), those of times of day and of dates, with their
graphs and the engine's statistics, that of what comes late, that of a column
with very many levels and that of the size of Graph Maker's graph, whole, with
the checks they have for Chrome. This puts Safari's engine where cdp.py has Chrome: WKWebViews that are on no screen
(webkit-page.swift, built here with swiftc). Presses and keys are real ones,
sent to the page's own window, and nobody else's keyboard or mouse is touched.
What a page copies goes to a clipboard of the program's own.

Three things are done in the page instead, since a Mac has no finger, since
the mouse's right button could open the engine's own menu on the screen, and
since a drag would become one of the system's: a tap, a right click and the
drag of a thing that can be dragged are events made by a script. What a
phone's styles are is asked for too. A list (<select>) is not pressed.

A check that holds in one engine only says so in its suite, by cdp.ENGINE.

Serve the repository as for the other suites (SMUI_HTTP_PORT, 8791); no
Chrome. Needs Xcode's command line tools.

    python3 smui/tests/test-webkit.py                    # all of SUITES, two at a time
    python3 smui/tests/test-webkit.py cells keyboard     # or some
    SMUI_WK_SHOTS=<folder>                               # a picture of each page as it is closed
"""
import asyncio
import base64
import json
import os
import re
import runpy
import subprocess
import sys
import tempfile
import time

sys.dont_write_bytecode = True      # no __pycache__ in the repository
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import cdp  # noqa: E402

SUITES = ['cells', 'colpanel', 'keyboard', 'undo', 'find', 'paste', 'import', 'files', 'reportbar', 'filter', 'save', 'times', 'dates', 'late', 'manylevels', 'graphsize']
SHOTS = os.environ.get('SMUI_WK_SHOTS')

# What the page has to say of itself, before its own scripts; and what cannot
# be done to it from outside.
FIRST = r"""
(() => {
  window.__errors = [];
  window.__console = [];
  addEventListener('error', (e) => { if (e.message) __errors.push(e.message); });
  addEventListener('unhandledrejection', (e) => { __errors.push('not caught: ' + String(e.reason)); });
  for (const kind of ['error', 'warn']) {
    const was = console[kind];
    console[kind] = (...a) => { __console.push(a.map(String).join(' ').slice(0, 400)); was.apply(console, a); };
  }

  /* How many of the hands' events have come, and the last key. */
  window.__came = { keyup: 0, pointerdown: 0, pointermove: 0, pointerup: 0, wheel: 0 };
  for (const kind in __came) addEventListener(kind, (e) => { if (e.isTrusted) __came[kind]++; }, { capture: true, passive: true });
  addEventListener('keydown', (e) => { window.__lastKey = e; }, true);

  /* A drag of the system's is never begun: it would be on somebody's screen. */
  addEventListener('dragstart', (e) => { if (e.isTrusted) { e.preventDefault(); e.stopImmediatePropagation(); } }, true);

  const at = (x, y) => document.elementFromPoint(x, y) || document.documentElement;
  const point = (x, y, more) => ({ bubbles: true, cancelable: true, composed: true, view: window, clientX: x, clientY: y, screenX: x, screenY: y, ...more });

  /* A list is given the keyboard and no press: its menu is the system's. */
  window.__list = (x, y) => { const s = at(x, y).closest('select'); if (s) s.focus(); return !!s; };

  /* The mouse's other button: what the page gets of it. */
  window.__right = (x, y, held) => {
    const keys = { ctrlKey: !!(held & 2), metaKey: !!(held & 4), shiftKey: !!(held & 8) };
    const e = at(x, y);
    e.dispatchEvent(new PointerEvent('pointerdown', point(x, y, { button: 2, buttons: 2, pointerType: 'mouse', isPrimary: true, ...keys })));
    e.dispatchEvent(new MouseEvent('mousedown', point(x, y, { button: 2, buttons: 2, detail: 1, ...keys })));
    at(x, y).dispatchEvent(new MouseEvent('contextmenu', point(x, y, { button: 2, buttons: 2, ...keys })));
    at(x, y).dispatchEvent(new MouseEvent('mouseup', point(x, y, { button: 2, detail: 1, ...keys })));
  };

  /* A finger's tap, with the events of a mouse that a phone sends after it. */
  window.__tap = (x, y) => {
    const e = at(x, y), finger = { pointerId: 7, pointerType: 'touch', isPrimary: true, button: 0 };
    e.dispatchEvent(new PointerEvent('pointerdown', point(x, y, { ...finger, buttons: 1 })));
    e.dispatchEvent(new PointerEvent('pointerup', point(x, y, finger)));
    for (const kind of ['mousemove', 'mousedown', 'mouseup', 'click']) at(x, y).dispatchEvent(new MouseEvent(kind, point(x, y, { button: 0, buttons: kind === 'mousedown' ? 1 : 0, detail: kind === 'mousemove' ? 0 : 1 })));
  };

  /* A thing dragged and dropped; whether it can be dragged, and is taken there. */
  window.__drag = (x0, y0, x1, y1) => {
    const from = at(x0, y0), dataTransfer = new DataTransfer(), say = (e, kind, x, y) => e.dispatchEvent(new DragEvent(kind, point(x, y, { dataTransfer })));
    if (!from.closest('[draggable="true"]') || !say(from, 'dragstart', x0, y0)) return false;
    const to = at(x1, y1);
    say(to, 'dragenter', x1, y1);
    const taken = !say(to, 'dragover', x1, y1);
    if (taken) say(to, 'drop', x1, y1);
    say(from, 'dragend', x1, y1);
    return taken;
  };

  /* A phone's styles, asked for: the rules that are for a finger are there without one. */
  window.__phone = () => {
    const mend = (rules) => { for (const r of rules) { if (r.media && /pointer: coarse/.test(r.media.mediaText)) r.media.mediaText = r.media.mediaText.replace(/\((any-)?pointer: coarse\)/g, '(min-width: 0px)'); if (r.cssRules) mend(r.cssRules); } };
    for (const s of document.styleSheets) try { mend(s.cssRules); } catch (e) { /* another site's */ }
  };
})();
"""

# key: the Mac's code for it, and the character it comes with
KEYS = {'Enter': (36, '\r'), 'Escape': (53, '\x1b'), 'Tab': (48, '\t'), ' ': (49, ' '), 'Backspace': (51, '\x7f'), 'Delete': (117, '\uf728'),
        'ArrowLeft': (123, '\uf702'), 'ArrowRight': (124, '\uf703'), 'ArrowDown': (125, '\uf701'), 'ArrowUp': (126, '\uf700'),
        'Home': (115, '\uf729'), 'End': (119, '\uf72b'), 'PageUp': (116, '\uf72c'), 'PageDown': (121, '\uf72d'),
        'F2': (120, '\uf705'), 'F10': (109, '\uf70d'), 'ContextMenu': (110, '\uf735'),
        **{c: (code, c) for c, code in zip('asdfhgzxcvbqweryt123465=97-80]ou[ip', [*range(10), *range(11, 36)])},
        **{c: (code, c) for c, code in zip("lj'k;\\,/nm.", [37, 38, 39, 40, 41, 42, 43, 44, 45, 46, 47])}}


def b64(text):
    return base64.b64encode(text.encode('utf-8')).decode()


def build():
    """The program, built anew where its source is newer."""
    out, source = os.path.join(tempfile.gettempdir(), 'smui-webkit-page'), os.path.join(HERE, 'webkit-page.swift')
    if not os.path.exists(out) or os.path.getmtime(out) < os.path.getmtime(source):
        # (under another name first: a run under way may be using it)
        subprocess.run(['swiftc', '-O', source, '-o', f'{out}.{os.getpid()}'], check=True)
        os.replace(f'{out}.{os.getpid()}', out)
    return out


class Program:
    """webkit-page, told things and heard."""
    one = None

    def __init__(self):
        self.n, self.waiting, self.pages = 0, {}, {}

    @classmethod
    async def get(cls):
        if cls.one is None:
            cls.one = cls()
            cls.one.proc = await asyncio.create_subprocess_exec(build(), limit=2 ** 28, stdin=asyncio.subprocess.PIPE, stdout=asyncio.subprocess.PIPE, stderr=asyncio.subprocess.DEVNULL)
            cls.one.pump = asyncio.create_task(cls.one.listen())
        return cls.one

    async def listen(self):
        async for raw in self.proc.stdout:
            first, _, rest = raw.decode('utf-8', 'replace').rstrip('\n').partition(' ')
            if first == 'BOX':
                number, kind = rest.split()[:2]
                self.pages[int(number)].dialogs.append({'type': kind, 'message': ''})
            elif first in self.waiting:
                f = self.waiting.pop(first)
                if not f.done():
                    f.set_result(rest)
        for f in self.waiting.values():
            if not f.done():
                f.set_exception(RuntimeError('the program has ended'))

    async def told(self, what, *rest, timeout=120):
        """Tell it something; its answer. What went wrong is raised."""
        self.n += 1
        f = self.waiting[str(self.n)] = asyncio.get_running_loop().create_future()
        self.proc.stdin.write(' '.join([str(self.n), what, *map(str, rest)]).encode() + b'\n')
        await self.proc.stdin.drain()
        got = await asyncio.wait_for(f, timeout)
        if got.startswith('!'):
            raise RuntimeError(got[1:600])
        return got


class Page(cdp.Page):
    """A page as cdp.py has them. What is asked of Chrome is done here in another way."""

    def __init__(self, program, number):
        super().__init__(None)
        self.p, self.number = program, number
        self.first = [FIRST]
        self.phone = False
        self.finger = None
        self.stands = False

    async def ev(self, expr, timeout=120):
        body = (f'const v = await (0, eval)({json.dumps(expr)}); return JSON.stringify([v === undefined ? null : v,'
                ' window.__errors ? __errors.splice(0) : [], window.__console ? __console.splice(0) : []]);')
        try:
            got = json.loads(await self.p.told('EVAL', self.number, b64(body), timeout=timeout))
        except RuntimeError as e:
            return f'EXCEPTION: {e}'
        self.errors += got[1]
        self.console += got[2]
        return got[0]

    async def shot(self, path):
        await self.p.told('SHOT', self.number, os.path.abspath(path))

    async def drag_to(self, x0, y0, x1, y1):
        return await self.ev(f'__drag({x0}, {y0}, {x1}, {y1})')

    async def close(self):
        if self.stands:
            return
        await self.ev('0')      # (what the page still has to say)
        if SHOTS:
            os.makedirs(SHOTS, exist_ok=True)
            await self.shot(os.path.join(SHOTS, f'{os.environ.get("SMUI_WK_SUITE", "page")}-{self.number}.png'))
        await self.p.told('CLOSE', self.number)

    async def heard(self, kind, limit, what, *rest):
        """The window's mouse or keyboard told to do something, and the page asked until it has had it; whether it has."""
        before = await self.ev(f'__came.{kind}')
        await self.p.told(what, self.number, *rest)
        end = time.monotonic() + limit
        while await self.ev(f'__came.{kind}') == before:
            if time.monotonic() >= end:
                return False
            await asyncio.sleep(0.01)
        return True

    # ---- what the suites ask of Chrome by its protocol
    async def call(self, method, params=None, session=None, timeout=120):
        done = getattr(self, '_' + method.replace('.', '_'), None)
        if done is None:
            raise RuntimeError(f'nothing here does {method}')
        return await done(params or {})

    async def _nothing(self, p):
        return {}

    _Emulation_setTouchEmulationEnabled = _Input_setInterceptDrags = _nothing

    async def _Runtime_terminateExecution(self, p):
        """A page that stands still cannot be stopped here: it ends with the program."""
        self.stands = True

    async def _Page_navigate(self, p):
        await self.p.told('LOAD', self.number, p['url'])
        await self.dress()

    async def _Page_reload(self, p):
        await self.p.told('RELOAD', self.number)
        await self.dress()

    async def _Page_addScriptToEvaluateOnNewDocument(self, p):
        self.first.append(p['source'])
        await self.p.told('FIRST', self.number, b64('\n;'.join(self.first)))

    async def _Emulation_setDeviceMetricsOverride(self, p):
        await self.p.told('SIZE', self.number, f"{p['width']}x{p['height']}")
        self.phone = bool(p.get('mobile'))
        end = time.monotonic() + 10
        while await self.ev('innerWidth') != p['width'] and time.monotonic() < end:
            await asyncio.sleep(0.05)
        await self.dress()

    async def zoom(self, factor):
        """The page zoomed, as the View menu does it; back when the page has it."""
        before = await self.ev('innerWidth')
        await self.p.told('ZOOM', self.number, factor)
        end = time.monotonic() + 10
        while await self.ev('innerWidth') == before and time.monotonic() < end:
            await asyncio.sleep(0.05)

    async def dress(self):
        """A phone's styles, on a page that is one: asked for anew of each page that is loaded."""
        if self.phone:
            await self.ev('window.__phone && __phone()')

    async def _Input_dispatchMouseEvent(self, p):
        kind, x, y, held = p['type'], p['x'], p['y'], p.get('modifiers', 0)
        if p.get('button') == 'right':
            if kind == 'mousePressed':
                await self.ev(f'__right({x}, {y}, {held})')
            return
        what = {'mouseMoved': 'drag' if p.get('buttons') else 'move', 'mousePressed': 'down', 'mouseReleased': 'up'}[kind]
        if what == 'down' and await self.ev(f'__list({x}, {y})'):
            self.listed = True
            return
        if what == 'up' and getattr(self, 'listed', False):
            self.listed = False
            return
        # (the mouse moved to where it is already is no event, and one over a page that is busy may be left out)
        event, limit = {'down': ('pointerdown', 20), 'up': ('pointerup', 20)}.get(what, ('pointermove', 0.5))
        if not await self.heard(event, limit, 'MOUSE', what, x, y, p.get('clickCount', 0) if what in ('down', 'up') else 0, held) and event != 'pointermove':
            self.errors.append(f'the page never had the mouse {what} at {x:.0f}, {y:.0f}')

    async def _Input_dispatchKeyEvent(self, p):
        if p['type'] == 'keyUp':       # (both go at the press)
            return
        key, held = p['key'], p.get('modifiers', 0)
        code, bare = KEYS.get(key) or KEYS.get(key.lower(), (0, key))
        if key == 'Tab' and held & cdp.Hand.SHIFT:
            bare = '\x19'
        elif held & cdp.Hand.SHIFT or key.isupper():
            bare = bare.upper()
        text = chr(ord(bare.lower()) - 96) if held & cdp.Hand.CTRL and bare.isascii() and bare.isalpha() else bare
        if not await self.heard('keyup', 20, 'KEY', code, b64(text), b64(bare), held):
            self.errors.append(f'the page never had the key {key}')
        # what the Edit menu does with a key that the page leaves alone
        for command in p.get('commands') or []:
            if not await self.ev('!!window.__lastKey && __lastKey.defaultPrevented'):
                await self.p.told('DO', self.number, command)

    async def _Input_dispatchTouchEvent(self, p):
        if p['type'] == 'touchStart':
            self.finger = p['touchPoints'][0]
        elif p['type'] == 'touchEnd' and self.finger:
            at, self.finger = self.finger, None
            await self.ev(f"__tap({at['x']}, {at['y']})")
        else:
            raise RuntimeError('a finger that moves is not to be had here')


async def open_page(url, width=1500, height=950, dark=False):
    program = await Program.get()
    page = Page(program, int(await program.told('NEW')))
    program.pages[page.number] = page
    await page.call('Page.addScriptToEvaluateOnNewDocument', {'source': f"try{{localStorage.setItem('kvot-theme','{'dark' if dark else 'light'}')}}catch(e){{}}"})
    await program.told('SIZE', page.number, f'{width}x{height}')
    await page.call('Page.navigate', {'url': url})
    return page


def one(name):
    """One suite, in this process, with these pages in place of Chrome's."""
    cdp.open_page, cdp.ENGINE = open_page, 'webkit'
    sys.argv = [os.path.join(HERE, f'test-ui-{name}.py')]
    runpy.run_path(sys.argv[0], run_name='__main__')


async def several(names):
    build()
    two, said = asyncio.Semaphore(2), {}

    async def run(name):
        async with two:
            t = time.monotonic()
            p = await asyncio.create_subprocess_exec(sys.executable, '-u', os.path.abspath(__file__), '--one', name, env={**os.environ, 'SMUI_WK_SUITE': name},
                                                     stdout=asyncio.subprocess.PIPE, stderr=asyncio.subprocess.STDOUT)
            out = (await p.communicate())[0].decode('utf-8', 'replace')
            m = re.findall(r'(\d+) of (\d+) checks passed', out)
            said[name] = (int(m[-1][0]), int(m[-1][1])) if m else (0, 0)
            print(f'{name}: ' + (f'{m[-1][0]} of {m[-1][1]} checks passed' if m else 'came to no end') + f', {time.monotonic() - t:.0f} s', flush=True)
            for line in [x for x in out.splitlines() if x.startswith('FAIL')] if m else out.splitlines()[-8:]:
                print('   ', line[:900], flush=True)

    await asyncio.gather(*map(run, names))
    ok, n = (sum(v[k] for v in said.values()) for k in (0, 1))
    print(f'\n{ok} of {n} checks passed')
    return 0 if n and all(a == b and b for a, b in said.values()) else 1


if __name__ == '__main__':
    if sys.argv[1:2] == ['--one']:
        one(sys.argv[2])
    else:
        names = sys.argv[1:] or SUITES
        for x in names:
            if not os.path.exists(os.path.join(HERE, f'test-ui-{x}.py')):
                sys.exit(f'no suite {x}')
        sys.exit(asyncio.run(several(names)))
