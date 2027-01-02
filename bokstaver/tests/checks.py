"""What the browser tests of bokstaver.html share: how a part is run and what is
counted in it, and what several of them do in the page. test-ui.py has the page
as a child uses it, test-kept.py what is kept and what happens when something
goes wrong; driver.py is the browser itself.
"""
import asyncio
import json
import mimetypes
import os
import sys
import time
from email.utils import formatdate

import driver

TOGETHER = int(os.environ.get('BK_TOGETHER', '4'))
TODAY = 'BK_STORE.dayOf()'
PAD, UPRIGHT, PHONE, SIDE, SMALL, SMALLSIDE = (1180, 746), (820, 1106), (390, 664), (844, 340), (375, 548), (667, 331)

PARTS = {}


def part(fn):
    """What it is called is what it is run by, in the order they stand."""
    PARTS[fn.__name__] = fn
    return fn


class Checks:
    """What a part found. A part has one page, or more, and closes them."""

    def __init__(self, name, browser):
        self.name, self.browser, self.n, self.bad, self.pages = name, browser, 0, [], []

    async def page(self, w=1180, h=746, **more):
        p = await self.browser.page(w, h, **more)
        self.pages.append(p)
        return p

    def ok(self, what, got, want=True):
        self.n += 1
        good = got == want if not callable(want) else want(got)
        if not good:
            self.bad.append(f'{self.name}: {what}: {got!r}' + ('' if callable(want) else f', not {want!r}'))
        return good

    def has(self, what, got, *want):
        """A text that holds these words."""
        self.n += 1
        for w in want:
            if not got or w not in got:
                self.bad.append(f'{self.name}: {what}: {got!r} does not say {w!r}')
                return False
        return True

    def lacks(self, what, got, *none):
        """A text that holds none of these."""
        self.n += 1
        for w in none:
            if not got or w in got:
                self.bad.append(f'{self.name}: {what}: {got!r} says {w!r}')
                return False
        return True

    async def end(self):
        for p in self.pages:
            self.ok('nothing went wrong in the page', await p.faults(), [])
            self.ok('no box of the browser\'s own', p.boxes, 0)
            await p.close()


# ── A site of one's own ──────────────────────────────────────────────────────

ROOT = os.path.normpath(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..'))
TYPES = {'.js': 'text/javascript', '.webmanifest': 'application/manifest+json', '.woff2': 'font/woff2', '.svg': 'image/svg+xml'}


class Site:
    """The site on an address of its own: 'on', 'off' (nothing gets through), 'silent' (it takes what is asked and never answers) or 'trouble' (503)."""

    def __init__(self, patience=60):
        self.mode, self.asked, self.open = 'on', [], set()
        self.other = {}       # path, or path?query -> bytes that stand in for the file, or None: the connection is cut
        # The worker has its copy answer when a network has been silent for four seconds. A busy computer may need longer for an
        # answer that is on its way, so here the worker waits longer, but where that wait is what is tried (patience=None).
        if patience:
            worker = open(os.path.join(ROOT, 'bokstaver-sw.js'), encoding='utf-8').read()
            assert worker.count('const WAIT = 4000;') == 1
            self.other['bokstaver-sw.js'] = worker.replace('const WAIT = 4000;', f'const WAIT = {patience * 1000};').encode()

    async def __aenter__(self):
        self.server = await asyncio.start_server(self.serve, '127.0.0.1', 0, limit=2 ** 20, backlog=256)
        self.origin = 'http://127.0.0.1:%d' % self.server.sockets[0].getsockname()[1]
        return self

    async def __aexit__(self, *_):
        self.set('off')
        self.server.close()

    def set(self, mode):
        """Another network: what went by the one before it is lost."""
        self.mode = mode
        for w in list(self.open):
            w.transport.abort()

    async def heard(self, path, n):
        """Whether this has been asked for since `n` things had been."""
        for _ in range(300):
            if any(a.startswith(path) for a in self.asked[n:]):
                return True
            await asyncio.sleep(0.1)
        return False

    async def serve(self, r, w):
        self.open.add(w)
        try:
            while True:
                target = (await r.readuntil(b'\r\n\r\n')).decode('latin-1').split(' ', 2)[1]
                if self.mode == 'off':
                    w.transport.abort()
                    return
                self.asked.append(target)
                if self.mode == 'silent':
                    await asyncio.sleep(3600)
                if self.mode == 'trouble':
                    self.give(w, '503 Service Unavailable', 'text/html', b'<h1>503</h1>')
                    continue
                path = target.split('?')[0].lstrip('/')
                path = 'bokstaver.html' if path == 'bokstaver' else path + 'index.html' if path.endswith('/') else path       # as GitHub Pages has it
                file = os.path.normpath(os.path.join(ROOT, path))
                key = next((k for k in (target.lstrip('/'), path) if k in self.other), None)
                if key is not None and self.other[key] is None:
                    w.transport.abort()
                    return
                if key is None and not (file.startswith(ROOT + os.sep) and os.path.isfile(file)):
                    self.give(w, '404 Not Found', 'text/html', b'<h1>404</h1>')
                    continue
                self.give(w, '200 OK', TYPES.get(os.path.splitext(path)[1]) or mimetypes.guess_type(path)[0] or 'application/octet-stream', self.other[key] if key else open(file, 'rb').read())
                await w.drain()
        except (asyncio.IncompleteReadError, ConnectionError, asyncio.CancelledError, OSError):
            pass
        finally:
            self.open.discard(w)
            w.close()

    @staticmethod
    def give(w, status, kind, body):
        # The site lets a browser keep everything for ten minutes. So it is here with the files; the page is as after those ten minutes.
        keep = 'no-cache' if kind == 'text/html' else 'max-age=600'
        w.write(f'HTTP/1.1 {status}\r\nContent-Type: {kind}\r\nContent-Length: {len(body)}\r\nCache-Control: {keep}\r\nDate: {formatdate(usegmt=True)}\r\n\r\n'.encode() + body)


# ── What several parts do ────────────────────────────────────────────────────

def known(chars, level=2, due=3, **more):
    """Letters somebody has learned, due in some days (0: today)."""
    return {ch: {'level': level, 'due': due, 'last': 1, 'good': 4, 'bad': 0, **more} for ch in chars}


async def today(p):
    return await p.ev(TODAY)


async def writer(p, who='Kim', letters=None, days=0, checked=True, **more):
    """The page with somebody who has been here before. Days are counted from today."""
    await p.load()
    d = await today(p)
    letters = {ch: {**q, 'due': d + q['due'], 'last': d - 1} for ch, q in (letters or {}).items()}
    await p.load({'who': who, 'checked': d - 3 if checked else 0, 'letters': letters, 'days': [d - i for i in range(days, 0, -1)], **more})
    return d


async def me(p):
    """Whoever writes, as the browser has them: what is only in the page's memory is gone when the page is shut."""
    return await p.js('BK_STORE.load(localStorage).writers.find(w => w.id === BK.inspect().me.id)')


async def settings(p, *presses):
    """The settings, and what is pressed in them."""
    await p.click('[aria-label="Inställningar"]')
    await p.when("document.getElementById('bk-settings').open")
    for text in presses:
        await p.press(text, '#bk-settings button')


async def days(p, sel='#bk-settings button'):
    """The copies of earlier days, from a button that says so."""
    await p.press('Tidigare dagar', sel)
    await p.when("document.getElementById('bk-days').open && !document.getElementById('bk-days').textContent.includes('Ett ögonblick')", 'the copies')


async def at_rest(p):
    """All of the page is kept for use without a connection, and it asks for nothing more. What is lost on the way, a file or the
    worker itself, the page asks for again at the next visit; here that is now, for a busy computer may lose one. An answer that
    does not come is not waited for."""
    await p.when('BK_KEPT.whole() || Promise.race([BK_OFFLINE.register(), new Promise(ok => setTimeout(ok, 5000, false))])', 'the page to be kept')


async def home(p):
    """The first page, from an exercise or from what comes after one."""
    await p.when("!document.getElementById('bk-home').hidden", 'the first page')


async def toast(p, text):
    """The line that says that something was done, when it says this. It goes away by
    itself: one that has come and gone since the last that was waited for will do."""
    return await p.when(f"""((e, all) => {{ const k = all.findIndex(t => t.includes({json.dumps(text)}));
      return k >= 0 ? all.splice(0, k + 1).pop() : !e.hidden && e.textContent.includes({json.dumps(text)}) && e.textContent; }})(document.getElementById('bk-toast'), __said.toasts)""", f'it to be said: {text}')


async def own_word(p, text, size='mellan'):
    """A text of one's own on the lines."""
    await writer(p, own=[text], size=size)
    await p.press('Skriv', '.bk-tabs button')
    await p.press('Egna ord')
    await p.press('Börja skriva')
    await p.when('!!BK.inspect().stage')


async def skip_film(p):
    """One's own turn at once. Pressed from within the page, as a key would: the
    film may come to its end by itself just as a press is on its way."""
    await p.when("!!BK.inspect().stage && !!document.querySelector('#bk-acts button')")
    await p.ev("(b => b && b.click())([...document.querySelectorAll('#bk-acts button')].find(b => b.textContent.trim() === 'Nu jag'))")
    await p.when("!BK.inspect().stage.pad.film")


async def held_film(p, ch):
    """The lesson of a small letter, opened from the list, with the film a second
    on its way and the clock standing still: what can be pressed only while the
    film goes is there until __go()."""
    tile = f'.bk-tile[aria-label^="Lilla {ch},"]'
    await p.spot(tile)      # nothing has just changed there
    await p.ev('__hold()')
    await p.click(tile)
    await p.when("(s => s && !!s.pad.film)(BK.inspect().stage)", f'the film of {ch}')
    await p.ev('__hold(1000)')


async def follow(p, ch, begin=0):
    """The letter along its track, until it is to be written by oneself. A round
    that went badly comes once more. Gives how many rounds it took."""
    heads = ['Följ spåret', 'Bra! En gång till', 'Och en gång till', f'Skriv {ch} själv']
    now, n = heads[begin], 0
    while now != heads[3]:
        # At first the page may be saying something about a stroke that went wrong.
        await p.when("BK.inspect().stage && !BK.inspect().stage.pad.film" if not n and not begin else f"document.getElementById('bk-say-head').textContent === {json.dumps(now)}", f'{now} ({ch})')
        await p.write(ch)
        n += 1
        next_ = [t for t in heads[1:] + ['En gång till på samma spår'] if t != now]
        now = await p.when(f"(t => {json.dumps(next_)}.includes(t) && t)(document.getElementById('bk-say-head').textContent)", f'what comes after {now} ({ch}), round {n}')
    return n


async def row_of(p, ch, hows=None):
    for k in range(6):
        await p.when(f"(s => s.pad && s.pad.cells.length === 6 && s.pad.cells.slice(0, {k}).every(c => c.strokes.length))(BK.inspect().stage)", f'box {k} of {ch}')
        await p.write(ch, k, (hows or {}).get(k, 'right'))
    await p.when("document.getElementById('bk-say-head').textContent === 'Vilken blev finast?'")


async def press_box(p, k):
    x, y = await p.stage(f'(b => [b.left + p.cells[{k}].x + p.cells[{k}].w / 2, b.top + p.cells[{k}].y + p.cells[{k}].h / 2])(p.front.getBoundingClientRect())')
    await p.stroke([(x, y), (x + 1, y)])


async def teach(p, ch):
    await skip_film(p)
    await follow(p, ch)
    await row_of(p, ch)
    await press_box(p, 2)
    await p.press('Vidare')


# ── Running them ─────────────────────────────────────────────────────────────

async def main(good='the page does what it says'):
    """The parts that the command names, or all of them. Gives the exit status."""
    want = [a for a in sys.argv[1:] if not a.startswith('-')]
    if '--list' in sys.argv:
        print('\n'.join(PARTS))
        return 0
    odd = [w for w in want if w not in PARTS]
    if odd:
        print(f'no part called {", ".join(odd)}; there are {", ".join(PARTS)}')
        return 2
    browser = await driver.Browser().open()
    line, found, t0 = asyncio.Semaphore(TOGETHER), [], time.time()

    async def run(name):
        async with line:
            c, t = Checks(name, browser), time.time()
            try:
                await PARTS[name](c)
            except Exception as e:  # noqa: BLE001: whatever stops a part is what it found
                c.bad.append(f'{name}: stopped: {type(e).__name__}: {e}')
                if c.pages and driver.SHOTS:
                    await c.pages[-1].shot(f'stopped-{name}.png')
            await c.end()
            found.append(c)
            print(f"{'ok  ' if not c.bad else 'FAIL'}  {name}: {c.n} checks, {time.time() - t:.0f} s", flush=True)
            for b in c.bad:
                print('      ' + b, flush=True)

    await asyncio.gather(*[run(n) for n in (want or PARTS)])
    await browser.close()
    bad = sum(len(c.bad) for c in found)
    print(f'{sum(c.n for c in found)} checks in {time.time() - t0:.0f} s: ' + (good if not bad else f'{bad} not as they should be'))
    return 1 if bad else 0
