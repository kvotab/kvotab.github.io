#!/usr/bin/env python3
"""dose_coefficients.html's aids in Safari's engine, on macOS.

The parts of test-ui-aids.py, and with them its checks, in a WKWebView that is
on no screen (webkit-page.swift, built here with swiftc), a few at a time: the
same questions to the page, and real presses, keys and turns of the wheel,
given to the window by the program that holds it. What gets the keyboard, what
a key does by itself and what a page may do only from a press is so the
engine's own answer. One thing is not pressed: a list, whose menu is the
system's and would open on somebody's screen; it is given the keyboard.

Less motion is asked for, and on the phone a finger instead of a mouse, by
answering yes where the styles and the scripts ask: there is no setting for
either from outside. A press there is the mouse's all the same, and a tap is
made up: the page is told what it would be told of a finger.

What a program that reads the page aloud is told (the part heard) the engine
does not say here: the part looks takes the same way through the tabs and sees
only that a row's heading looks as the row's other cells do.

Two more parts are this test's own:

    clipboard   the page's own copying, with no stand-in before it: that
                Safari lets it from a press, and what there is to paste. The
                program has a clipboard of its own for it; the one of the
                person at the computer is not touched
    bars        scroll bars that take room, as Safari has them where a mouse
                is attached (and as every part here has them but the phone's):
                nothing is cut or pushed out of its place by one

Serve the repository as for test-ui.py (DC_HTTP_PORT); no Chrome. Needs
Xcode's command line tools. DC_AT_ONCE, DC_WAIT and DC_URL are as in
test-ui-aids.py; DC_SHOTS=<folder> keeps a picture of each part's end.

    python3 dose_coefficients/tests/test-webkit.py               # all of it
    python3 dose_coefficients/tests/test-webkit.py help keys     # or some parts

Exit status is 0 when every check passes.
"""
import asyncio
import base64
import importlib.util
import json
import os
import subprocess
import sys
import tempfile

sys.dont_write_bytecode = True   # no __pycache__ in the repository

HERE = os.path.dirname(os.path.abspath(__file__))
SHOTS = os.environ.get('DC_SHOTS')
spec = importlib.util.spec_from_file_location('aids', os.path.join(HERE, 'test-ui-aids.py'))
A = importlib.util.module_from_spec(spec)
spec.loader.exec_module(A)

# In every page before the test's stand-ins and its own scripts.
FIRST = r"""
((touch) => {
  // What it has to complain of, told as it comes; and a box of the browser's own is one thing.
  const say = (what) => webkit.messageHandlers.test.postMessage(String(what).slice(0, 300));
  addEventListener('error', (e) => { if (e.message) say(e.message); });
  addEventListener('unhandledrejection', (e) => say(`not caught: ${e.reason}`));
  for (const kind of ['error', 'warn']) { const was = console[kind]; console[kind] = (...a) => { say(a.map(String).join(' ')); was.apply(console, a); }; }
  for (const box of ['alert', 'confirm', 'prompt']) window[box] = (t) => { say(`a box of the browser's own: ${t}`); };
  // What has come of the mouse, the keys and the wheel, for the test to wait for.
  const heard = window.__heard = {};
  for (const type of ['pointerdown', 'pointerup', 'keydown', 'keyup', 'wheel']) { heard[type] = 0; addEventListener(type, () => { heard[type] += 1; }, { capture: true, passive: true }); }
  // The way to the clipboard, which the stand-ins are put before: to have it back.
  const C = navigator.clipboard && Object.getPrototypeOf(navigator.clipboard), own = C && { write: C.write, writeText: C.writeText };
  window.__ownClipboard = () => Object.assign(C, own);
  // What the styles and the scripts ask about the one who looks is answered: less motion; on a phone a finger.
  const YES = ['(prefers-reduced-motion: reduce)', ...(touch ? ['(hover: none)', '(pointer: coarse)'] : [])], NO = touch ? ['(hover: hover)', '(pointer: fine)'] : [];
  const read = (q) => NO.reduce((t, k) => t.replaceAll(k, '(max-width: 0px)'), YES.reduce((t, k) => t.replaceAll(k, '(min-width: 0px)'), q));
  const media = window.matchMedia.bind(window);
  window.matchMedia = (q) => media(read(q));
  const dress = (rules) => {
    for (const r of rules) {
      if (r.media && read(r.media.mediaText) !== r.media.mediaText) r.media.mediaText = read(r.media.mediaText);
      if (r.cssRules) dress(r.cssRules);
    }
  };
  document.addEventListener('DOMContentLoaded', () => {
    for (const s of document.styleSheets) { let rules = []; try { rules = s.cssRules; } catch { /* another site's */ } dress(rules); }
  });
})(TOUCH);
"""


def build():
    """The program, built anew where its source is newer."""
    out, source = os.path.join(tempfile.gettempdir(), 'dose-webkit-page'), os.path.join(HERE, 'webkit-page.swift')
    if not os.path.exists(out) or os.path.getmtime(out) < os.path.getmtime(source):
        # Under another name first: a run under way may be using it.
        subprocess.run(['swiftc', '-O', source, '-o', f'{out}.{os.getpid()}'], check=True)
        os.replace(f'{out}.{os.getpid()}', out)
    return out


class Engine:
    """In the place of the connection to Chrome: each page here has a program of its own."""

    async def start(self):
        self.program = build()
        self.task = asyncio.create_task(asyncio.sleep(0))


def mouse(p):
    """An event of the mouse, in the program's words."""
    kind = {'mouseMoved': 'move', 'mousePressed': 'down', 'mouseReleased': 'up'}[p['type']]
    return f'MOUSE {kind} {p["x"]} {p["y"]} {p.get("modifiers", 0)} {p.get("clickCount", 1)}'


class Page(A.Page):
    """A part of the test, its page in Safari's engine: what is asked of Chrome's protocol the program does."""

    TURNS = False   # (the engine leaves the paper as the person has it)

    async def open(self, width=1280, height=900, mobile=False):
        self.folder = tempfile.TemporaryDirectory(prefix='dose-webkit-')
        self.n, self.asked, self.ready, self.done = 0, {}, asyncio.Event(), asyncio.Queue()
        first = self.path('first.js')
        with open(first, 'w', encoding='utf-8') as f:
            f.write(FIRST.replace('TOUCH', json.dumps(mobile)) + A.STANDINS)
        bars = 'WhenScrolling' if mobile else 'Always'   # that take room, whatever this Mac has; on a phone none do
        self.proc = await asyncio.create_subprocess_exec(self.b.program, first, f'{width}x{height}', '-AppleShowScrollBars', bars, limit=2 ** 28,
                                                         stdin=asyncio.subprocess.PIPE, stdout=asyncio.subprocess.PIPE, stderr=asyncio.subprocess.DEVNULL)
        self.pump = asyncio.create_task(self.listen())
        await asyncio.wait_for(self.ready.wait(), 180)
        await self.size(width, height, mobile)

    def path(self, name):
        return os.path.join(self.folder.name, name)

    async def listen(self):
        async for raw in self.proc.stdout:
            what, _, rest = raw.decode('utf-8', 'replace').rstrip('\n').partition(' ')
            if what == 'VALUE':
                n, _, got = rest.partition(' ')
                f = self.asked.pop(n, None)
                if f and not f.done():
                    f.set_result(got)
            elif what == 'SAID':
                self.errors.append(rest)
            elif what == 'READY':
                self.ready.set()
            elif what == 'DONE':
                self.done.put_nowait(rest)
        for f in self.asked.values():
            if not f.done():
                f.set_exception(RuntimeError('the page is gone'))

    async def tell(self, line):
        self.proc.stdin.write(line.encode() + b'\n')
        await self.proc.stdin.drain()

    async def do(self, line, event=None, times=1):
        """What the program is told, done; and the page has had the events of it."""
        was = (await self.ev('window.__heard'))[event] if event else 0
        await self.tell(line)
        got = await asyncio.wait_for(self.done.get(), 180)
        if got.startswith('!'):
            raise RuntimeError(f'{line[:80]}: {got[1:]}')
        if event and await self.until(f'window.__heard.{event} >= {was + times}', 20) is not True:
            raise RuntimeError(f'{line[:80]}: no {event} came to the page')
        return got

    async def ev(self, expr):
        self.n += 1
        n, f = str(self.n), asyncio.get_running_loop().create_future()
        self.asked[n] = f
        # As a script, which may be several statements; the last one's value is the answer.
        body = f'const v = await (0, eval)({json.dumps(expr)}); return JSON.stringify(v === undefined ? null : v);'
        await self.tell(f'EVAL {n} {base64.b64encode(body.encode()).decode()}')
        got = await asyncio.wait_for(f, 300)
        return 'EXCEPTION: ' + got[1:301] if got.startswith('!') else json.loads(got)

    async def call(self, method, params=None):
        p = params or {}
        if method == 'Page.navigate':
            await self.tell(f'LOAD {p["url"]}')
        elif method == 'Emulation.setDeviceMetricsOverride':
            await self.do(f'SIZE {p["width"]}x{p["height"]}')
        elif method == 'Input.dispatchMouseEvent' and p['type'] == 'mouseWheel':
            # The wheel scrolls outside of the page, which hears of it: a place that the page has just gone to has to be on the screen first, or it is gone to after the wheel.
            await self.frames(4)
            await self.do(f'WHEEL {p["x"]} {p["y"]} {p["deltaY"]}', 'wheel')
        elif method == 'Input.dispatchMouseEvent':
            await self.do(mouse(p), {'mousePressed': 'pointerdown', 'mouseReleased': 'pointerup'}.get(p['type']))
        elif method == 'Input.dispatchKeyEvent':
            down = p['type'] != 'keyUp'
            await self.do(f'KEY {"down" if down else "up"} {p["modifiers"]} {p["key"].strip() or "Space"}', 'keydown' if down else 'keyup')
        elif method == 'Input.insertText':
            await self.do(f'TYPE {base64.b64encode(p["text"].encode()).decode()}', 'keyup', len(p['text']))
        elif method == 'Page.printToPDF':
            await self.do(f'PRINT {self.path("print.pdf")}')
            with open(self.path('print.pdf'), 'rb') as f:
                return {'data': base64.b64encode(f.read()).decode()}
        return {}

    async def press(self, sel, mods=0):
        if await self.ev(f'document.querySelector({json.dumps(sel)})?.tagName') == 'SELECT':
            await self.ev(f'document.querySelector({json.dumps(sel)}).focus()')
        else:
            await super().press(sel, mods)

    async def strike(self, *moves):
        for m in moves:
            await self.tell(mouse(m))
        for _ in moves:
            await asyncio.wait_for(self.done.get(), 180)

    async def tap(self, x, y, hold=0.03, moves=0, across=0):
        # The engine has no finger on a Mac: what the page would be told of one is made up
        got = await self.ev(f'window.__stroke({x}, {y}, {{ hold: {1000 * hold}, moves: {moves}, slides: {across} }})')
        if got:
            raise RuntimeError(f'a tap on nothing, at {x}, {y}: {got}')
        await self.place('[scrollX, scrollY]')
        await self.frames(4)

    async def close(self):
        try:
            if SHOTS:
                os.makedirs(SHOTS, exist_ok=True)
                await self.do(f'SHOT {os.path.join(os.path.abspath(SHOTS), f"webkit-{self.part}.png")}')
            await self.tell('QUIT')
            await asyncio.wait_for(self.proc.wait(), 20)
        except (asyncio.TimeoutError, OSError):
            self.proc.kill()
        self.folder.cleanup()


# ── The clipboard ───────────────────────────────────────────────────────────

async def part_clipboard(p):
    await p.open()
    await p.result(A.CS)
    said = "document.querySelector('#pane-%s .dc-menu-said').textContent"
    cells = "((html) => [...new DOMParser().parseFromString(html, 'text/html').querySelectorAll('th, td')].map((c) => c.textContent))"

    async def copy(tab, item):
        await p.press(f'#pane-{tab} [aria-controls="{A.MENU[tab]}"]')
        await p.press(f'#{A.MENU[tab]} [{item}]')
        await p.settle(f'/^(Copied|Not copied)/.test({said % tab})', True)
        return await p.ev(said % tab)

    for tab in ('coef', 'retention', 'model', 'chain', 'radon'):
        await p.tab(tab)
        # By the stand-in first, whose text the checks of the other parts have been over; then by the page's own way
        await p.ev('window.__clip.text = null; window.__was = Object.assign({}, Object.getOwnPropertyDescriptors(Object.getPrototypeOf(navigator.clipboard)))')
        await copy(tab, 'data-as="copy"')
        text, html = await p.ev('[window.__clip.text, window.__clip.html]')
        want = await p.ev(f'{cells}({json.dumps(html)})')
        await p.ev(f"window.__ownClipboard(); document.querySelector('#pane-{tab} .dc-menu-said').textContent = ''")
        told = await copy(tab, 'data-as="copy"')
        clip = {k: base64.b64decode(v).decode() for k, v in json.loads(await p.do('CLIP')).items()}
        p.check(f'{tab}: Safari lets the page copy from a press, and says so', told[:6], 'Copied')
        p.check(f'{tab}: what there is to paste is the tables, as text and as tables', [clip.get('text') == text and len(text) > 40, await p.ev(f'{cells}({json.dumps(clip.get("html", ""))})') == want and len(want) > 4], [True, True])
        await p.ev("Object.defineProperties(Object.getPrototypeOf(navigator.clipboard), window.__was)")
    await p.tab('coef')
    await p.ev('window.__ownClipboard()')
    told = await copy('coef', 'data-on-click="dc:copyLink"')
    p.check('the link too', [told, base64.b64decode(json.loads(await p.do('CLIP')).get('text', '')).decode()], ['Copied: the link', A.URL + A.CS])


# ── Scroll bars that take room ──────────────────────────────────────────────

async def part_looks(p):
    odd = []
    async for tab in A.everywhere(p):
        odd += [[tab, t] for t in await p.ev(A.ODD)]
    p.check('a row’s heading looks as the row’s other cells do, on every tab', odd, [])


async def part_bars(p):
    await p.open()
    await p.goto('')
    room = lambda sel: p.ev(f"(() => {{ const e = document.querySelector('{sel}'); return e.offsetWidth - e.clientWidth; }})()")
    p.check('the scroll bars take room here', await room('.dc-side-scroll') > 10)
    routes = "(() => { const row = document.querySelector('.dc-seg').getBoundingClientRect(), edge = document.querySelector('.dc-seg').closest('.dc-row').getBoundingClientRect().right; return [row.right <= edge + 0.5, ...[...document.querySelectorAll('.dc-seg')[0].querySelectorAll('span')].map((s) => s.scrollWidth <= s.clientWidth + 1 && s.getBoundingClientRect().right <= row.right + 0.5)]; })()"
    p.check('beside one the four routes are whole, in the width of the settings', await p.ev(routes), [True] * 5)
    # The pane has no bar before the first result, and a chart measures its place as it is drawn
    await p.result('#system=103&nuclide=Cs-137&route=external&form=surface&tab=model')
    chart = "(() => { const e = document.getElementById('dcPlotMono'); return Math.round(e.querySelector('.main-svg').getBoundingClientRect().width) - e.clientWidth; })()"
    p.check('a chart is as wide as its place from the first', [await room('#pane-model') > 10, await p.ev(chart)], [True, 0])
    await p.tab('help')
    p.check('the Help’s own bar is at the window’s edge', await p.ev("innerWidth - document.getElementById('dcHelpText').getBoundingClientRect().right"), 0)
    await p.tab('coef')
    await p.size(700, 900)
    p.check('where the page scrolls as a whole a tab keeps no room for a bar', [await p.settle("document.scrollingElement.scrollHeight > innerHeight", True), await room('#pane-coef')], [True, 0])
    # Tables and a drawing wider than their place: the engine counts a bar that has just come into the height of what is round it only with the layout after,
    # now and then, and always when the Model tab is opened for the second time: until then what follows would lie over the bar, and move at the first press.
    # (Only measured here: anything done to the page in between could be that layout.)
    await p.size(900, 900)
    await p.result(A.CS + '&tab=chain')
    follows = lambda some: f"""(() => [...document.querySelector('.dc-pane:not([hidden])').querySelectorAll('.dc-table-wrap, .dc-diagram')].filter((w) => {some}).map((w) => {{
      const next = [...w.closest('.dc-pane').querySelectorAll('*')].find((e) => (w.compareDocumentPosition(e) & 4) && !w.contains(e) && e.getClientRects().length);
      return [w.firstElementChild.id, next ? Math.round(next.getBoundingClientRect().top - w.getBoundingClientRect().bottom) : null]; }}))()"""
    under = follows('w.offsetHeight - w.clientHeight > 10')
    seen = {}
    for tab in 'model chain coef model chain retention chain model coef chain model coef'.split():
        await p.tab(tab)
        await p.frames(2)
        seen.setdefault(tab, []).append(await p.ev(under))
    p.check('what follows a box with a bar is under the bar, and as far under it each time its tab is opened',
            {tab: [len(gaps[0]), all(g[1] is None or g[1] >= 0 for g in gaps[0]), all(g == gaps[0] for g in gaps)] for tab, gaps in seen.items()},
            {'model': [3, True, True], 'chain': [2, True, True], 'coef': [1, True, True], 'retention': [0, True, True]})
    want = await p.ev(under)
    await p.size(1280, 900)
    await p.settle(under, [])
    await p.size(900, 900)
    p.check('and where the window was made narrower', [len(want) > 0, await p.settle(under, want)], [True, want])
    await p.size(1280, 900)
    shown = follows(f'w.getClientRects().length && {json.dumps([w[0] for w in want])}.includes(w.firstElementChild.id)')
    p.check('and wider again, the bar gone', [await p.settle(under, []), await p.settle(shown, want)], [[], want])


if __name__ == '__main__':
    A.Browser, A.Page = Engine, Page
    del A.PARTS['heard']
    A.PARTS.update(clipboard=part_clipboard, bars=part_bars, looks=part_looks)
    sys.exit(asyncio.run(A.main()))
