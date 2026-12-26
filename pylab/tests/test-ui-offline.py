"""pylab.html without a network, and as an app, in a real browser (headless
Chrome over CDP): the copy that pylab-sw.js answers from and how
pylab-offline.js fills it; a start with no network and on one that never
answers; a connection that goes silent in the middle of the first start, and
one that is silent for a while; a new version that is lost half way; the
notice of a newer version; a file changed on the site under the same address;
all of Help kept; the installed app.

Everything the browser asks for goes through a proxy that the test runs: it
answers for the site itself, out of the repository (with files in another
version where a check wants them so), lets the rest through to the internet,
and can be cut off or made to say nothing, which the browser's own switch for
that does not do for a service worker. The site is the proxy's own address, as
Safari's engine asks for what is on the same computer itself.

    PYLAB_CDP_PORT=9311 python3 test-ui-offline.py [--jobs N] [part ...]

The parts: copy, silent, versions, app.
"""
import asyncio
import importlib.util
import json
import mimetypes
import os
import re
import sys
import time

HERE = os.path.dirname(os.path.abspath(__file__))
SITE = os.path.join(HERE, '..', '..')
sys.path.insert(0, HERE)
import cdp  # noqa: E402
from cdp import Checks, run_parts, until  # noqa: E402

spec = importlib.util.spec_from_file_location('desk', os.path.join(HERE, 'test-ui-desk.py'))
D = importlib.util.module_from_spec(spec)
spec.loader.exec_module(D)

check = Checks()
BUILD = re.search(r'data-build="([^"]+)"', open(os.path.join(SITE, 'pylab.html'), encoding='utf-8').read()).group(1)
TYPES = {'.mjs': 'text/javascript', '.js': 'text/javascript', '.webmanifest': 'application/manifest+json', '.py': 'text/x-python', '.woff2': 'font/woff2'}


class Net:
    """The network: 'on', 'off' (nothing gets through) or 'silent' (it takes what is asked and never answers). Once so many
    bytes have come from elsewhere (hush_at), every connection there is goes silent, and only new ones are of use; and a host
    may be dumb: connections to it are made and nothing comes."""
    def __init__(self):
        self.mode = 'on'
        self.asked = []          # the site's files asked for
        self.elsewhere = []      # the other hosts connected to
        self.other = {}          # path -> bytes that stand in for the file
        self.after = None        # fn(path): called when that file has been given
        self.open = set()
        self.still = set()       # the connections gone silent
        self.dumb = set()        # the hosts that say nothing
        self.come = 0            # bytes from elsewhere
        self.hush_at = None

    async def start(self):
        self.server = await asyncio.start_server(self.serve, '127.0.0.1', 0, limit=2 ** 20, backlog=512)
        self.port = self.server.sockets[0].getsockname()[1]
        self.origin = f'http://127.0.0.1:{self.port}'
        return self

    def set(self, mode):
        self.mode = mode
        if mode != 'on':
            for w in list(self.open):
                w.transport.abort()

    async def serve(self, r, w):
        self.open.add(w)
        try:
            while True:
                head = (await r.readuntil(b'\r\n\r\n')).decode('latin-1')
                if self.mode == 'off':
                    return w.transport.abort()
                if self.mode == 'silent' or w in self.still:
                    await asyncio.sleep(3600)
                method, target, _ = head.split('\r\n')[0].split(' ', 2)
                if method == 'CONNECT':
                    return await self.through(r, w, target)
                path = self.give(w, target, method == 'HEAD')
                await w.drain()
                if self.after:
                    await asyncio.sleep(0.1)          # (the browser has it)
                    self.after(path)
        except (asyncio.IncompleteReadError, ConnectionError, asyncio.CancelledError, OSError):
            pass
        finally:
            self.open.discard(w)
            w.close()

    def give(self, w, target, head=False):
        path = re.sub(r'^http://[^/]+', '', target)
        plain = path.split('?')[0]
        name = os.path.normpath(os.path.join(SITE, plain.lstrip('/')))
        if plain == '/pylab':
            name = os.path.join(SITE, 'pylab.html')
        self.asked.append(path)
        body = self.other.get(plain)
        if body is None and os.path.isfile(name):
            with open(name, 'rb') as f:
                body = f.read()
        ext = os.path.splitext(name)[1]
        kind = TYPES.get(ext) or mimetypes.guess_type(name)[0] or 'application/octet-stream'
        status = '200 OK' if body is not None else '404 Not Found'
        body = body if body is not None else b'no such file'
        w.write(f'HTTP/1.1 {status}\r\nContent-Type: {kind}\r\nContent-Length: {len(body)}\r\nCache-Control: max-age=600\r\n\r\n'.encode() + (b'' if head else body))
        return plain

    async def through(self, r, w, target):
        host, port = target.rsplit(':', 1)
        self.elsewhere.append(host)
        r2, w2 = await asyncio.open_connection(host, int(port))
        self.open.add(w2)
        w.write(b'HTTP/1.1 200 Connection established\r\n\r\n')
        if host in self.dumb:
            await asyncio.sleep(3600)

        async def pipe(a, b):
            try:
                while data := await a.read(2 ** 16):
                    if b is w:
                        self.come += len(data)
                        if self.hush_at and self.come > self.hush_at:
                            self.hush_at = None
                            self.still |= self.open
                    if w in self.still:
                        await asyncio.sleep(3600)
                    b.write(data)
                    await b.drain()
            except (ConnectionError, OSError):
                pass
            finally:
                b.close()
        await asyncio.gather(pipe(r, w2), pipe(r2, w))
        self.open.discard(w2)

    def another(self, build, **files):
        """The site has another version: another build, and these files changed."""
        html = open(os.path.join(SITE, 'pylab.html'), encoding='utf-8').read()
        self.other['/pylab.html'] = self.other['/pylab'] = html.replace(f'data-build="{BUILD}"', f'data-build="{build}"').encode()


async def visit(net, store=None, **kw):
    page = await cdp.open_page(f'{net.origin}/pylab.html', own=True, proxy=f'127.0.0.1:{net.port}', store={'offline': True, 'offlineWait': 200, **(store or {})}, **kw)
    page.net = net
    page.boxes = []
    return page


# so many seconds at most for what comes over the network: Python's 35 MB, for some pages at once (a slow network has given
# 300 KB a second to them all)
SLOW = 600


async def there(page, what='a start'):
    """Python has started, and a command answers."""
    if await cdp.wait_engine(page, SLOW) != 'ready':
        return f'{what}: the engine did not start'
    await page.ev(D.HELPERS)
    return True


async def anew(page, path='/pylab.html', mode='on'):
    """The page loaded again on a network that is so; how long it took until Python was there."""
    await page.call('Network.clearBrowserCache', session=page.sid)
    page.net.set(mode)
    page.net.asked.clear()
    page.net.elsewhere.clear()
    began = time.monotonic()
    await page.call('Page.navigate', {'url': page.net.origin + path}, session=page.sid)
    ok = await there(page)
    return ok, time.monotonic() - began


WHOLE = "PL.offline.state().then((s) => s.page === true)"
HAVE = "(async () => { const out = {}; for (const n of await caches.keys()) out[n] = (await (await caches.open(n)).keys()).map((r) => r.url); return out; })()"


# whose answer the worker gives the browser to compile Python from: its own (''), or the browser's, by its address
WASM = ("window.WASM = []; new BroadcastChannel('wasm').onmessage = (e) => window.WASM.push(e.data);"
        + cdp.changed_worker(r"""`{ const plain = WebAssembly.instantiateStreaming, to = new BroadcastChannel('wasm');
WebAssembly.instantiateStreaming = async (from, ...a) => { const r = await from; to.postMessage(r.url.split('/').pop()); return plain.call(WebAssembly, r, ...a); }; }
` + text"""))


async def part_copy():
    net = await Net().start()
    page = await visit(net, start=True, init=WASM)
    try:
        check('copy: the first visit starts', await there(page), True)
        check('copy: ... with Python’s WebAssembly watched as it comes', await until(page, 'WASM.length && JSON.stringify(WASM)', 5), '[""]')
        check('copy: ... and all of it is kept soon after', await until(page, WHOLE, SLOW), True)
        scope = await page.ev('navigator.serviceWorker.getRegistrations().then((r) => r.map((x) => new URL(x.scope).pathname))')
        check('copy: by a worker for the addresses that begin with /pylab', scope, ['/pylab'])
        have = await page.ev(HAVE)
        python = [u.split('/')[-1] for u in have['pylab-python']]
        check('copy: Python, its library, NumPy and SciPy', [any(re.match(p, u) for u in python) for p in (r'pyodide\.mjs$', r'pyodide\.asm\.wasm$', r'python_stdlib\.zip$', r'pyodide-lock\.json$', r'numpy-.*\.whl$', r'scipy-.*\.whl$')], [True] * 6)
        used = await page.ev("(async () => { const w = await PL.engine.fetched(); return [...performance.getEntriesByType('resource').map((e) => e.name), ...w].filter((u) => !u.endsWith('/pylab-sw.js') && !/\\/pylab\\.html$/.test(u) && !u.startsWith('data:')); })()")
        kept = set(have['pylab-v1']) | set(have['pylab-python'])
        check('copy: nothing that was fetched is left out', [u for u in used if u not in kept], [])
        check('copy: ... nor kept twice', [u for l in have.values() for u in set(l) if l.count(u) > 1], [])
        check('copy: ... and it is all of the interpreter', sum('/pylab/py/plab/' in u for u in have['pylab-v1']) > 150, True)

        check('copy: what is kept is compared with the site’s files, once', await until(page, "!!localStorage.getItem('pylab.offlineChecked')", 20), True)
        ok, _ = await anew(page)
        check('copy: with a network the page is what the site has, and its files come from the copy', (ok, net.asked.count('/pylab.html') >= 1, [a for a in net.asked if '?v=' in a and '/pylab/py/' in a], [h for h in net.elsewhere if 'jsdelivr' in h]), (True, True, [], []))
        # (only of an answer of its own does the browser keep what it has compiled)
        check('copy: ... Python’s WebAssembly as the browser’s own answer', await until(page, 'WASM.length && JSON.stringify(WASM)', 5), '["pyodide.asm.wasm"]')

        ok, cut = await anew(page, mode='off')
        check('copy: no network: PyLAB starts', ok, True)
        looks = await page.ev("[document.title, document.fonts.check('16px \"IBM Plex Sans\"'), !!document.querySelector('body > header').textContent.trim(), [...document.querySelectorAll('.pl-start img')].length >= 9]")
        check('copy: ... whole', looks, ['PyLAB — kvot ab', True, True, True])
        await page.ev("[...document.querySelectorAll('.pl-start img')].forEach((i) => { i.loading = 'eager'; }); 1")
        check('copy: ... with the pictures of its Start page', await until(page, "[...document.querySelectorAll('.pl-start img')].every((i) => i.complete && i.naturalWidth === 464)", 10), True)
        out = await D.command(page, "x = sum(magic(4), 'all'), v = integral(@sin, 0, pi); plot(1:3); h = gcf; h.Number")
        check('copy: ... and computes', ('136' in out, 'rror' in out), (True, False))
        await page.ev("PL.app.openHelp('find:moving average'); 1")
        check('copy: ... a search in all of Help', await until(page, "document.querySelectorAll('.pl-help mark').length > 3", 8), True)
        out = await D.command(page, 'pyrun("import toolz")')
        check('copy: ... what was never fetched is said not to be had', 'toolz could not be fetched for Python' in out, True)
        ok, _ = await anew(page, '/pylab', mode='off')
        check('copy: the page has its other address too', (ok, await page.ev('location.pathname')), (True, '/pylab'))

        ok, took = await anew(page, mode='silent')
        check('copy: a network that never answers: PyLAB starts all the same', ok, True)
        slow = await page.ev("performance.getEntriesByType('resource').filter((e) => e.duration > 3900).map((e) => e.name.split('/').pop())")
        # (the seconds against those of the start with the network cut off, a moment ago: the computer may have much to do)
        check('copy: ... and only the page is waited for, not each of its files', (len(slow) <= 1, took < 2 * cut + 15), (True, True)) or print('     ', slow, took, cut)
        # a copy that is damaged would stand in the way of every start to come
        numpy = "(async () => { const c = await caches.open('pylab-python'), k = (await c.keys()).find((r) => /\\/numpy-/.test(r.url)); return [c, k]; })()"
        await page.ev(f"{numpy}.then(([c, k]) => c.put(k.url, new Response('damaged')))")
        ok, _ = await anew(page)
        check('copy: a package that is damaged in the copy is fetched anew, and kept', (ok, await until(page, f"{numpy}.then(async ([c, k]) => !!k && (await (await c.match(k)).blob()).size > 1e6)", SLOW)), (True, True))
        net.set('on')
        await page.close()
    except BaseException:
        await page.close()
        raise


async def part_silent():
    # in the middle of the first start every connection goes silent: nothing comes, and nobody is told
    net = await Net().start()
    net.hush_at = 9_000_000
    page = await visit(net, store={'offline': False})
    try:
        silent = "!!window.PL && !!PL.app && PL.app.statusText.textContent.startsWith('Nothing has come from the network')"
        # (how long it takes to the middle of the start is the network's)
        for _ in range(SLOW * 10):
            if not net.hush_at:
                break
            await asyncio.sleep(0.1)
        check('silent: a connection gone silent in the middle of the start is told of', await until(page, silent, 90), True)
        was, came = net.elsewhere.count('cdn.jsdelivr.net'), net.come
        check('silent: ... what was on its way is asked for again, and PyLAB starts', await there(page), True)
        check('silent: ... over another connection', (net.elsewhere.count('cdn.jsdelivr.net') > was, net.come > came), (True, True))
        check('silent: ... and says no more of it', await page.ev('PL.app.statusText.textContent'), '')
        out = await D.command(page, 'x = magic(5) / 65; norm(x * inv(x) - eye(5)) < 1e-9, exist("interp1")')
        check('silent: ... with files that are whole', ('ans =' in out and 'rror' not in out), True)
        check('silent: no script errors, and no box of the browser\'s own', (page.errors, page.boxes), ([], []))
    finally:
        await page.close()
    # one that is silent for longer than PyLAB asks, and is there again after a while
    net = await Net().start()
    net.dumb.add('cdn.jsdelivr.net')
    page = await visit(net, store={'offline': False}, init=cdp.changed_worker("text.replace('QUIET = 20', 'QUIET = 2')"))
    try:
        check('silent: for good: it is given up, and said', await until(page, "!!window.PL && !!PL.engine && PL.engine.state === 'error' && PL.app.cmd.out.textContent.includes('Python could not be fetched')", 60), True)
        said = await page.ev('PL.app.cmd.out.textContent')
        check('silent: ... with a way to try again, and that it starts by itself', ('Try again' in said, 'starts by itself when it can be reached' in said, 'the connection went silent' in said), (True, True, True))
        await page.ev('window.CHANGED = false; 1')
        await asyncio.sleep(1)
        check('silent: ... it stays so while nothing answers', await page.ev('PL.engine.reached()'), False)
        net.dumb.clear()
        check('silent: ... and does when it answers', await until(page, "PL.engine.state === 'ready'", SLOW), True)
        check('silent: no script errors, and no box of the browser\'s own, here either', (page.errors, page.boxes), ([], []))
    finally:
        await page.close()


async def part_versions():
    net = await Net().start()
    page = await visit(net)
    try:
        check('versions: the first visit is kept', (await there(page), await until(page, WHOLE, SLOW)), (True, True))
        # a new version, and the network lost when only the page itself has come
        plab = open(os.path.join(SITE, 'pylab/py/plab/builtins/timefun.py'), encoding='utf-8').read()
        net.another('20990101a')
        net.other['/pylab/py/plab/builtins/timefun.py'] = (plab + "\n\n@bi('newthing')\ndef newthing(nargout, *args):\n    return 4711.0\n").encode()
        net.after = lambda path: net.set('off') if path == '/pylab.html' else None
        ok, _ = await anew(page)
        net.after = None
        check('versions: a new one lost half way: the page came, its files are the earlier ones', (ok, await page.ev('document.documentElement.dataset.build'), await page.ev("PL.offline.keepAll()")), (True, '20990101a', False))
        ok, _ = await anew(page, mode='off')
        check('versions: ... without a network the one before it starts, whole', (ok, await page.ev('document.documentElement.dataset.build'), await page.ev(WHOLE)), (True, BUILD, True))
        out = await D.command(page, 'newthing')
        check('versions: ... with its own files', 'Unrecognized' in out, True)
        ok, _ = await anew(page)
        check('versions: the network back: the new one', (ok, await page.ev('document.documentElement.dataset.build')), (True, '20990101a'))
        out = await D.command(page, 'newthing')
        check('versions: ... with its own files', '4711' in out, True)
        check('versions: ... is kept when it has started', await until(page, WHOLE, SLOW), True)
        # (one file goes after the other)
        old = f"{HAVE}.then((h) => h['pylab-v1'].filter((u) => u.endsWith('?next') || (/\\/pylab\\/(py|data)\\//.test(u) && u.endsWith('v={BUILD}'))))"
        await until(page, f'{old}.then((l) => !l.length)', 30)
        check('versions: ... and nothing is left that only the earlier one used', await page.ev(old), [])
        ok, _ = await anew(page, mode='off')
        check('versions: ... it starts without a network', (ok, await page.ev('document.documentElement.dataset.build')), (True, '20990101a'))

        # the site has a newer one while the page is open
        net.set('on')
        check('versions: nothing newer: nothing is said', await page.ev('PL.offline.look().then(() => PL.app.newEl.hidden)'), True)
        net.another('20990102a')
        check('versions: a newer one is told of in the status bar', await page.ev('PL.offline.look().then(() => [PL.app.newEl.hidden, PL.app.newEl.textContent])'), [False, 'New version'])
        # (and the new file itself lost: it was made a moment before the page goes)
        await page.ev("PL.app.newScript('mine = 5;').then(() => PL.engine.fs('remove', { path: PL.app.current.key })).then(() => { PL.app.newEl.click(); })")
        said = await until(page, "(document.querySelector('dialog[open], .pl-dialog') || {}).textContent", 5)
        check('versions: ... with what becomes of one’s work', ('Your files stay' in said, 'the variables' in said), (True, True))
        await page.ev("[...document.querySelectorAll('.pl-dialog button, dialog button')].find((b) => b.textContent === 'Load It Now').click()")
        check('versions: ... pressed, it is there', await until(page, "document.documentElement.dataset.build === '20990102a' && !!window.PL && PL.app && !!PL.app.newEl && PL.app.newEl.hidden", 20), True)
        check('versions: ... it starts, with what was not saved', (await there(page), await until(page, "PL.app.docs.some((d) => d.editor && d.editor.value === 'mine = 5;')", 8)), (True, True))

        # a file changed on the site without a new address
        check('versions: ... kept too', await until(page, WHOLE, SLOW), True)
        await until(page, "JSON.parse(localStorage.getItem('pylab.offlineChecked') || '{}').build === '20990102a'", 20)
        check('versions: files that are as they were: nothing is said', await page.ev('PL.app.newEl.hidden'), True)
        net.other['/pylab/py/plab/builtins/timefun.py'] = (plab + "\n\n@bi('newthing')\ndef newthing(nargout, *args):\n    return 1234.0\n").encode()
        net.asked.clear()
        await page.ev("PL.offline.compare()")
        check('versions: they are compared once a day only', net.asked, [])
        await page.ev("localStorage.removeItem('pylab.offlineChecked'); PL.offline.compare().then(() => 1)")
        check('versions: one that has changed under its address is found', await page.ev('PL.app.newEl.hidden'), False)
        ok, _ = await anew(page)
        out = await D.command(page, 'newthing')
        check('versions: ... and taken at the next start', (ok, '1234' in out), (True, True))
        await page.close()
    except BaseException:
        await page.close()
        raise


async def part_app():
    net = await Net().start()
    page = await visit(net, store={'offlineWait': 600000})
    try:
        check('app: the page starts', await there(page), True)
        got = await page.call('Page.getAppManifest', session=page.sid)
        if 'data' in got['result']:           # (Chrome alone tells what it makes of it)
            check('app: its manifest has no mistake', got['result'].get('errors'), [])
        said = await page.ev("fetch('/pylab/pylab.webmanifest').then((r) => r.json())")
        root = '/pylab/pylab.webmanifest'
        icons = await page.ev("Promise.all(%s.map((i) => new Promise((res) => { const p = new Image(); p.onload = () => res(`${p.naturalWidth}x${p.naturalHeight}` === i.sizes); p.onerror = () => res(false); p.src = new URL(i.src, new URL('%s', location.href)).href; })))" % (json.dumps(said['icons']), root))
        check('app: ... its icons are there, of the size it says', icons, [True] * 3)
        check('app: ... it begins with this page, in a window of its own', await page.ev(f"[new URL({json.dumps(said['start_url'])}, new URL('{root}', location.href)).pathname, new URL({json.dumps(said['scope'])}, new URL('{root}', location.href)).pathname]") + [said['display']], ['/pylab.html', '/pylab', 'standalone'])

        dialog = "(document.querySelector('.pl-storage') || {}).textContent || ''"
        press = lambda label: page.ev(f"(() => {{ const b = [...document.querySelectorAll('.pl-storage button')].find((x) => x.textContent === {json.dumps(label)}); if (!b) return false; b.click(); return true; }})()")
        await page.ev('PL.app.filesAndStorage(); 1')
        check('app: Files and Storage says that it is not kept yet', await until(page, f"/PyLAB is not kept for use without a network yet/.test({dialog})", 10), True)
        check('app: ... and keeps it when asked', (await press('Keep It Now'), await until(page, f"/PyLAB opens and runs without a network too/.test({dialog})", SLOW)), (True, True))
        check('app: ... Help too', (await press('Keep All of Help Too'), await until(page, f"/All of Help is kept too/.test({dialog})", 180)), (True, True))
        await page.ev("[...document.querySelectorAll('.pl-dialog button, dialog button')].find((b) => b.textContent === 'Close').click()")
        # the browser offers to install it (the event as Chrome sends it)
        check('app: nothing about installing where the browser does not offer it', await page.ev("PL.app.commands().some((c) => c.label.startsWith('Install'))"), False)
        await page.ev("(() => { const e = new Event('beforeinstallprompt', { cancelable: true }); e.prompt = () => { window.__asked = (window.__asked || 0) + 1; }; e.userChoice = Promise.resolve({ outcome: 'accepted' }); window.dispatchEvent(e); })()")
        await page.ev('PL.app.filesAndStorage(); 1')
        check('app: Files and Storage offers to install it', await until(page, "[...document.querySelectorAll('.pl-storage button')].some((b) => b.textContent === 'Install as an App…')", 10), True)
        await page.ev("[...document.querySelectorAll('.pl-dialog button, dialog button')].find((b) => b.textContent === 'Close').click()")
        await page.ev("PL.app.commands().find((c) => c.label === 'Install as an App…').run()")
        check('app: ... and so does Search: the browser asks, once', await page.ev("[window.__asked, PL.offline.canInstall()]"), [1, False])
        await page.ev("window.dispatchEvent(new Event('appinstalled')); 1")
        check('app: installed is said', await until(page, "[...document.querySelectorAll('.pl-toast')].some((t) => t.textContent.startsWith('PyLAB is installed'))", 5), True)

        # as an app: the full window, and any function's page without a network
        await page.call('Page.addScriptToEvaluateOnNewDocument', {'source': "(() => { const real = window.matchMedia.bind(window); window.matchMedia = (q) => (q === '(display-mode: standalone)' ? { matches: true, addEventListener() {}, removeEventListener() {} } : real(q)); })()"}, session=page.sid)
        ok, _ = await anew(page, mode='off')
        check('app: in a window of its own the site’s header is not there', (ok, await page.ev("[document.documentElement.classList.contains('pl-full'), getComputedStyle(document.querySelector('body > header')).display]")), (True, [True, 'none']))
        await page.ev("PL.app.openHelp('fitlm'); 1")
        check('app: ... Help has a function’s page without a network', await until(page, "/Example/.test((document.querySelector('.pl-help') || {}).textContent || '') && document.querySelectorAll('.pl-help canvas, .pl-help pre').length > 0", 8), True)
        # what the browser says of its network
        r = await page.call('Network.emulateNetworkConditions', {'offline': True, 'latency': 0, 'downloadThroughput': -1, 'uploadThroughput': -1}, session=page.sid)
        if 'error' not in r:                  # (Safari's engine cannot be told so)
            check('app: that there is no network is said in the status bar', await until(page, '!PL.app.netEl.hidden && PL.app.netEl.getClientRects().length > 0', 5), True)
            await page.call('Network.emulateNetworkConditions', {'offline': False, 'latency': 0, 'downloadThroughput': -1, 'uploadThroughput': -1}, session=page.sid)
            check('app: ... until there is one', await until(page, 'PL.app.netEl.hidden', 5), True)
        await page.close()
    except BaseException:
        await page.close()
        raise


PARTS = {'copy': part_copy, 'silent': part_silent, 'versions': part_versions, 'app': part_app}

if __name__ == '__main__':
    sys.exit(asyncio.run(run_parts(PARTS, check)))
