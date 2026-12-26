"""The page without a network, and as an app: rb-sw.js, rb-offline.js and
rb.webmanifest.

    Chrome with --remote-debugging-port=9493, headless and --mute-audio
    RB_TEST_CDP=9493 python3 rb/tests/test-offline.py [part …]

The parts:
    copy      what is kept after the first visit, and that a data file is not;
              a start with no network, with files opened from the disk, one
              read a piece at a time and one of a compression not met before;
              a network that takes what is asked and never answers
    versions  a new version that is lost half way, and one that comes whole;
              a file changed on the site under the same address; an empty one
    app       the manifest; the browser's offer to install; the app's window;
              files that the computer opens it with

No server is asked for: everything the browser asks for goes by a proxy that
the test runs. It answers for the site itself, out of the repository, with
files in another version where a check wants them so, lets the rest through to
the servers that have the libraries, and can be cut off or made to say
nothing. The browser's own switch for that does not hold for a service worker.
"""
import asyncio
import json
import mimetypes
import os
import re
import sys
import tempfile
import time

import h5py
import numpy as np

from page import FAULT, HERE, Browser, check, fixture, report

PARTS = ('copy', 'versions', 'app')
SITE = os.path.normpath(os.path.join(HERE, '..', '..'))
ORIGIN = 'http://127.0.0.1:8080'     # (nobody is asked there: the proxy answers)
PAGE = f'{ORIGIN}/rb.html'
TYPES = {'.js': 'text/javascript', '.webmanifest': 'application/manifest+json', '.woff2': 'font/woff2', '.h5': 'application/octet-stream'}
ON = "\nlocalStorage.setItem('kvot-rb-offline', 'on');"

WITHIN = r"""
window.__shown = (e) => !!e && e.getClientRects().length > 0 && e.checkVisibility();
window.__text = (e) => (__shown(e) ? e.textContent.replace(/\s+/g, ' ').trim() : '');
window.__kept = async () => { const out = {}; for (const n of await caches.keys()) out[n] = (await (await caches.open(n)).keys()).map(r => r.url); return out; };
/* The version kept: whole once the page's place is taken and none waits beside it */
window.__whole = async () => { const { 'rb-v1': own = [] } = await __kept(); return own.includes(COPY_PAGE) && !own.includes(COPY_NEXT); };
window.__drawn = () => { const l = document.querySelector('.plotly-loading'); return (!l || l.style.display === 'none') && !document.querySelector('#info > .loading') && !!document.querySelector('#plotlyChart .main-svg'); };
window.__banner = () => __text(document.querySelector('#failureBanner.show .failure-banner-text'));
"""


class Net:
    """The network as the browser has it: 'on', 'off' (nothing gets through) or 'silent' (it takes what is asked and never answers)."""

    def __init__(self):
        self.mode = 'on'
        self.asked = []       # the site's files, as they were asked for
        self.elsewhere = []   # the other servers
        self.other = {}       # path -> bytes that stand in for the file there
        self.after = None     # called with a path once its file has been given
        self.open = set()

    async def __aenter__(self):
        self.server = await asyncio.start_server(self.serve, '127.0.0.1', 0, limit=2 ** 20, backlog=512)
        self.address = '127.0.0.1:%d' % self.server.sockets[0].getsockname()[1]
        return self

    async def __aexit__(self, *_):
        self.set('off')
        self.server.close()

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
                    w.transport.abort()
                    return
                method, target, _ = head.split('\r\n')[0].split(' ', 2)
                # (a picture is answered all the same: a browser may have one that it has kept by itself)
                if self.mode == 'silent' and not re.search(r'\.(?:svg|png)$', target):
                    await asyncio.sleep(3600)
                if method == 'CONNECT':
                    await self.through(r, w, target)
                    return
                path = self.give(w, target)
                await w.drain()
                if self.after:
                    await asyncio.sleep(0.1)   # (the browser has it)
                    self.after(path)
        except (asyncio.IncompleteReadError, ConnectionError, asyncio.CancelledError, OSError):
            pass
        finally:
            self.open.discard(w)
            w.close()

    def give(self, w, target):
        """One of the site's files, or what stands in for it."""
        asked = re.sub(r'^http://[^/]+', '', target)
        self.asked.append(asked)
        path = asked.split('?')[0]
        body = self.other.get(path)
        if body is None:
            body = self.file('/rb.html' if path == '/rb' else path)
        kind = TYPES.get(os.path.splitext(path)[1]) or mimetypes.guess_type('/rb.html' if path == '/rb' else path)[0] or 'application/octet-stream'
        said = '200 OK' if body is not None else '404 Not Found'
        body = b'no such file' if body is None else body
        w.write(f'HTTP/1.1 {said}\r\nContent-Type: {kind}\r\nContent-Length: {len(body)}\r\nCache-Control: max-age=600\r\n\r\n'.encode() + body)
        return path

    @staticmethod
    def file(path):
        """A file of the repository, with the fault that is to be planted in it."""
        name = os.path.normpath(os.path.join(SITE, path.lstrip('/')))
        if not os.path.isfile(name):
            return None
        with open(name, 'rb') as f:
            body = f.read()
        if FAULT and path.endswith('/' + FAULT[0]):
            text = body.decode('utf-8')
            if text.count(FAULT[1]) != 1:
                print(f'FAULT: {text.count(FAULT[1])} places in {FAULT[0]} have the words', flush=True)
                os._exit(3)
            body = text.replace(FAULT[1], FAULT[2]).encode('utf-8')
        return body

    async def through(self, r, w, target):
        host, port = target.rsplit(':', 1)
        self.elsewhere.append(host)
        r2, w2 = await asyncio.open_connection(host, int(port))
        self.open.add(w2)
        w.write(b'HTTP/1.1 200 Connection established\r\n\r\n')

        async def pipe(a, b):
            try:
                while data := await a.read(2 ** 16):
                    b.write(data)
                    await b.drain()
            except (ConnectionError, OSError):
                pass
            finally:
                b.close()
        await asyncio.gather(pipe(r, w2), pipe(r2, w))
        self.open.discard(w2)

    def another(self, stamp, script='rb-start.js', text=None):
        """The site has another version: the page names one script by another address, and what lies there is `text`."""
        html = self.file('/rb.html').decode('utf-8')
        named = re.sub(rf'({re.escape(script)}\?v=)\d+', rf'\g<1>{stamp}', html)
        assert named != html
        self.other['/rb.html'] = named.encode('utf-8')
        path = f'/rb/js/{script}'
        self.other[path] = self.file(path) + (f"\nwindow.__version = '{stamp}';\n".encode('utf-8') if text is None else text)


async def visit(browser, before='', **how):
    return await browser.page(PAGE, before=WITHIN + ON + before, **how)


async def anew(page, net, mode='on', address=PAGE):
    """The page loaded again on a network that is so. How long it took, in s."""
    net.set(mode)
    net.asked.clear()
    net.elsewhere.clear()
    began = time.monotonic()
    # (loaded again as a reader does it: an address gone to once more may be answered by what the browser has for ten minutes)
    if await page.ev('location.href') == address:
        await page.again()
    else:
        await page.go(address)
    return time.monotonic() - began


async def whole(page, what='the copy whole'):
    """Until all of the version that is running is kept."""
    for _ in range(600):
        if await page.ev("typeof __whole === 'function' ? __whole() : false") is True:
            return
        await asyncio.sleep(0.1)
    raise TimeoutError(f'not in 60 s: {what}; kept: {await page.ev("__kept()")}')


def file_of(folder):
    """A data file with a group that is a chart over time."""
    with h5py.File(f'{folder}/lake.h5', 'w') as f:
        t = np.linspace(0, 10, 30)
        f['time'] = t
        f['time'].attrs['unit'] = 'years'
        f.require_group('dose').attrs.update({'time_dependent': 'TRUE', 'probabilistic': 'FALSE', 'unit': 'Sv/year', 'IndexLists': 'Radionuclides'})
        for name, by in (('C-14', 1.0), ('Cl-36', 2.0)):
            f.create_dataset(f'dose/{name}', data=by * np.exp(-t)).attrs.update({'unit': 'Sv/year', 'time_dependent': 'TRUE'})
    return f'{folder}/lake.h5'


async def of_copy(folder):
    lake = file_of(folder)
    async with Net() as net, Browser(proxy=net.address) as browser:
        print('\nthe first visit')
        page = await visit(browser)
        check('nothing is asked for the copy before the page has started', await page.ev('caches.keys()'), [])
        await whole(page)
        check('the worker is for the addresses that begin with /rb', await page.ev('navigator.serviceWorker.getRegistrations().then(all => all.map(r => new URL(r.scope).pathname))'), ['/rb'])
        kept = await page.ev('__kept()')
        check('two places, the site\'s files and the libraries', sorted(kept), ['rb-libraries', 'rb-v1'])
        own, libraries = set(kept['rb-v1']), kept['rb-libraries']
        named = {f'{ORIGIN}/{m}' for m in re.findall(r'<script src="\./([^"]+)"', net.file('/rb.html').decode('utf-8'))}
        check(f'all of the page\'s scripts ({len(named)})', [sorted(named - own), len(named) > 50], [[], True])
        fetched = await page.ev("performance.getEntriesByType('resource').map(e => e.name).filter(n => n.startsWith(location.origin) && !/\\/rb-sw\\.js$|\\.webmanifest$/.test(n))")
        check('nothing that it has fetched is left out', [u for u in fetched if u not in own], [])
        check('its two workers, which it has not asked for yet', [sum(name in u for u in own) for name in ('rb-lazy-worker.js?v=', 'tree-worker.js?v=')], [1, 1])
        letters = sorted(u.split('/')[-1] for u in own if 'Latin1.woff2' in u)
        check('the letters of its text, upright, slanting, bold and of one width', letters, sorted(f'IBMPlex{n}-Latin1.woff2' for n in ('Sans-Regular', 'Sans-Italic', 'Sans-Medium', 'Sans-SemiBold', 'Mono-Regular', 'Mono-Medium', 'Mono-SemiBold')))
        check('the four libraries, each once', sorted(re.search(r'(h5wasm|plotly|jszip|Sortable)[^/]*\.js$', u).group(1) for u in libraries), ['Sortable', 'h5wasm', 'jszip', 'plotly'])
        check('it knows when it was made', await page.ev("Math.abs(Date.now() - Number(localStorage.getItem('kvot-rb-compared'))) < 60000"))
        # (the browser may throw a copy away, and need not say what a page has fetched)
        await page.ev("performance.clearResourceTimings(), caches.delete('rb-v1')")
        check('lost, it is made again', [await page.ev('fillCopy()'), sorted(own - {u for u in (await page.ev('__kept()'))['rb-v1']} - {u for u in own if '?v=' not in u})], [True, []])

        print('\nwith a network')
        await anew(page, net)
        check('the page is what the site has, and its files come from the copy', ['/rb.html' in net.asked, [a for a in net.asked if '?v=' in a], net.elsewhere], [True, [], []])
        # a data file on the same site, by its address: nothing of it is kept
        await page.ev(f"openAddress('{ORIGIN}/rb/tests/fixtures/lzf.h5').then(() => showOpenedFiles(1)).then(() => true)")
        await page.until("fileOrder.length === 1", 'the file open')
        await asyncio.sleep(0.5)
        check('a data file that is opened is not kept', [[a for a in net.asked if a.endswith('.h5')], [u for all in (await page.ev('__kept()')).values() for u in all if '.h5' in u]], [['/rb/tests/fixtures/lzf.h5'], []])
        got = await page.ev("fetch('./rb/js/rb-start.js?v=1', { headers: { Range: 'bytes=0-9' } }).then(r => r.status)")
        check('  and a piece of a file is the network\'s to give', [got, '/rb/js/rb-start.js?v=1' in net.asked, any(u.endswith('rb-start.js?v=1') for u in (await page.ev('__kept()'))['rb-v1'])], [200, True, False])

        print('\nwithout a network')
        took = await anew(page, net, 'off')
        check(f'the page starts ({took:.1f} s)', await page.ev("[document.title, __shown(document.getElementById('rbStart')), document.querySelector('body > header').textContent.trim() !== '']"), ['Data Browser — kvot ab', True, True])
        check('  in its own typefaces', await page.ev("document.fonts.load('600 16px \"IBM Plex Sans\"').then(() => document.fonts.load('16px \"IBM Plex Mono\"')).then(() => ['600 16px \"IBM Plex Sans\"', '16px \"IBM Plex Mono\"'].map(f => document.fonts.check(f)))"), [True, True])
        await page.drop([lake])
        await page.until('fileOrder.length === 1', 'the file open')
        await page.ev("putSelection({ mode: 'group', items: [{ path: '/dose', fileKey: 'lake.h5' }] })")
        await page.until("__drawn() && currentChartData", 'its chart')
        check('  a file from the disk opens, with its chart', await page.ev("[fileOrder[0], document.getElementById('plotlyChart').data.map(t => t.name).filter(n => /-/.test(n)).sort()]"), ['lake.h5', ['C-14', 'Cl-36']])
        await page.ev('openExample().then(() => true)')
        await page.click('#treeModeContainer [data-value="intersect"]')
        await page.until("treeWorkerH5Ready && /Intersection/.test(document.getElementById('tree').textContent)", 'one tree of what they share, from its worker')
        check('  the example, and one tree of what all of them share', await page.ev('fileOrder.length'), 3)
        await page.click('#rbOpen')
        await page.click("[...document.querySelectorAll('#rbOpenMenu .rb-menu-item')].find(b => b.textContent === 'Sample data…')")
        await page.until("document.querySelectorAll('#sampleDataList input').length > 0", 'the sample data')
        await asyncio.sleep(0.3)
        check('  the sample data lists what is made here, and no fault', await page.ev("[document.querySelectorAll('#sampleDataList input').length, __text(document.getElementById('sampleDataError'))]"), [2, ''])
        await page.key('Escape')
        check('nothing on the console', page.logs, [])
        page.logs.clear()

        print('\n  a file read a piece at a time, and a compression that the browser has not met')
        await page.ev("localStorage.setItem('kvot-rb-lazy', 'always')")
        await anew(page, net, 'off')
        await page.drop([lake])
        await page.until('fileOrder.length === 1', 'the file open')
        check('  by the worker, which has HDF5 from the copy', await page.ev("!!loadedFiles['lake.h5'].__lazy"))
        await page.ev("localStorage.removeItem('kvot-rb-lazy')")
        await anew(page, net, 'off')
        await page.drop([fixture('lzf.h5')])
        await page.until('fileOrder.length === 1', 'the file open')
        await page.ev("putSelection({ mode: 'single', items: [{ path: '/x', fileKey: 'lzf.h5' }] })")
        said = "[document.getElementById('info').innerText, __text(document.getElementById('chartLeftOut')), __banner()].join(' ')"
        await page.until(f'/could not be/.test({said})', 'that it cannot be read')
        check('  values in a compression not met before cannot be read, and that is said', await page.ev("document.querySelectorAll('#info .rb-values-table tbody td[data-row]').length"), 0)
        await anew(page, net)
        await page.drop([fixture('lzf.h5')])
        await page.until('fileOrder.length === 1', 'the file open')
        await page.ev("putSelection({ mode: 'single', items: [{ path: '/x', fileKey: 'lzf.h5' }] })")
        await page.until("document.querySelectorAll('#info .rb-values-table tbody td[data-row]').length > 5", 'its values')
        await page.until("__kept().then(k => { window.__k = k['rb-libraries'].filter(u => /libH5Zlzf\\.so$/.test(u)).length; }) && window.__k === 1", 'the plugin kept')
        await anew(page, net, 'off')
        await page.drop([fixture('lzf.h5')])
        await page.until('fileOrder.length === 1', 'the file open')
        await page.ev("putSelection({ mode: 'single', items: [{ path: '/x', fileKey: 'lzf.h5' }] })")
        await page.until("document.querySelectorAll('#info .rb-values-table tbody td[data-row]').length > 5", 'its values without a network')
        check('  and once it has been met with a network, they can without one', True)

        print('\nother ways it can be')
        await anew(page, net, 'off', f'{ORIGIN}/rb')
        check('the page has its other address too', await page.ev("[location.pathname, typeof openFiles]"), ['/rb', 'function'])
        await anew(page, net, 'off', f'{PAGE}?v=1#url=https%3A%2F%2Fexample.com%2Fa.h5')
        await page.until("__banner()", 'that the file could not be had')
        check('a link to a file opens the page, and says that the file cannot be had', await page.ev("[__banner().split('.')[0], __shown(document.querySelector('.rb-start-in'))]"), ['The file at the address in the link could not be opened', True])
        page.logs.clear()
        await anew(page, net)
        took = await anew(page, net, 'silent')
        check(f'a network that takes what is asked and never answers: the page starts all the same ({took:.1f} s)', 3.5 < took < 15)
        slow = await page.ev("performance.getEntriesByType('resource').filter(e => e.duration > 3900).map(e => e.name)")
        check('  and the page alone is waited for, not each of its files', slow, [])
        took = await anew(page, net, 'silent')
        check(f'  the next time not even that ({took:.1f} s)', took < 3.5)
        check('nothing on the console', page.logs, [])


async def of_versions(_):
    async with Net() as net, Browser(proxy=net.address) as browser:
        print('\na new version that is lost half way')
        page = await visit(browser)
        await whole(page)
        first = re.search(r'rb-start\.js\?v=(\d+)', net.file('/rb.html').decode('utf-8')).group(1)
        running = "[document.querySelector('script[src*=\"rb-start.js\"]').src.split('v=')[1], window.__version || '']"
        net.another('20990101')
        net.after = lambda path: net.set('off') if path == '/rb.html' else None
        await anew(page, net)
        net.after = None
        check('the page has come, and an earlier file stands in for the one that has not', await page.ev(running), ['20990101', ''])
        check('  the page starts with it', await page.ev("typeof showStart"), 'function')
        check('  and is not kept in the place of the one before', await page.ev("fillCopy().then(async (done) => [done, (await __kept())['rb-v1'].includes(COPY_NEXT)])"), [False, True])
        await anew(page, net, 'off')
        check('without a network the one before it starts, whole', await page.ev(running), [first, ''])

        print('\nand that comes whole')
        await anew(page, net)
        check('the network back: the new one, with its own file', await page.ev(running), ['20990101', '20990101'])
        await whole(page)
        own = (await page.ev('__kept()'))['rb-v1']
        check('it is kept, and what only the one before used is not', [sum(u.endswith('rb-start.js?v=20990101') for u in own), [u for u in own if u.endswith(f'rb-start.js?v={first}')]], [1, []])
        await anew(page, net, 'off')
        check('  it starts without a network', await page.ev(running), ['20990101', '20990101'])

        print('\na file changed on the site under the same address')
        # (one as long as it was: only its letters tell)
        net.another('20990101', text=b"\nwindow.__version = 'mended 1';\n")
        await anew(page, net)
        check('the copy answers for it', await page.ev(running), ['20990101', '20990101'])
        net.asked.clear()
        await page.ev('compareCopy().then(() => true)')
        check('  it is compared with the site\'s once a day', [a for a in net.asked if '?v=' in a], [])
        await page.ev("localStorage.setItem('kvot-rb-compared', String(Date.now() - 25 * 3600e3))")
        await page.ev('compareCopy().then(() => true)')
        check('  all of them then', len([a for a in net.asked if '?v=' in a]) >= 50)
        await anew(page, net)
        check('  and the next start has it as it is there', await page.ev(running), ['20990101', 'mended 1'])

        print('\ntwo tabs, one of them open since the version before')
        net.another('20990102')
        later = await visit(browser)
        await later.again()   # (a browser may have the page of ten minutes ago for an address gone to)
        names = "caches.open('rb-v1').then(c => c.match(COPY_PAGE)).then(r => r.text()).then(text => /rb-start\\.js\\?v=(\\d+)/.exec(text)[1])"
        check('the older one keeps the version that it is', [await page.ev('fillCopy()'), await page.ev(names)], [True, '20990101'])
        await later.until(f"{names}.then(v => {{ window.__v = v; }}) && window.__v === '20990102'", 'the newer version kept')
        await whole(later)
        check('  and the other the newer one', await later.ev(running), ['20990102', '20990102'])
        await later.close()

        print('\na file that comes empty')
        net.another('20990103')
        net.other['/rb/js/rb-start.js'] = b''
        await anew(page, net)
        check('is a mistake of the server\'s: an earlier one stands in for it, and the version with it is not kept', await page.ev(f"fillCopy().then(done => [...{running}, typeof showStart, done])"), ['20990103', '20990102', 'function', False])
        await anew(page, net, 'off')
        check('  the one before it starts without a network', await page.ev(running), ['20990102', '20990102'])


# What Chrome gives an app that is started with files: handles to them, by launchQueue
LAUNCH = r"""
Object.defineProperty(window, 'launchQueue', { value: { setConsumer(fn) { window.__launch = fn; } } });
window.__handle = async (name, bytes) => { const at = await (await navigator.storage.getDirectory()).getFileHandle(name, { create: true });
  const w = await at.createWritable(); await w.write(new Uint8Array(bytes)); await w.close(); return at; };
"""
APP = "\n(() => { const real = window.matchMedia.bind(window); window.matchMedia = (q) => (q === '(display-mode: standalone)' ? { matches: true, addEventListener() {}, removeEventListener() {} } : real(q)); })();"
OFFER = """(() => { const e = new Event('beforeinstallprompt', { cancelable: true });
  e.prompt = () => { window.__asked = (window.__asked || 0) + 1; return Promise.resolve({ outcome: 'dismissed' }); };
  window.dispatchEvent(e); return e.defaultPrevented; })()"""


async def of_app(folder):
    lake = file_of(folder)
    async with Net() as net, Browser(proxy=net.address) as browser:
        print('\nwhat the browser is told of the app')
        page = await visit(browser)
        got = await page.send('Page.getAppManifest')
        check('the manifest has no mistake in it', got.get('errors'), [])
        said = json.loads(got['data'])
        at = f"new URL('./rb/rb.webmanifest', '{PAGE}')"
        check('it begins with this page, in a window of its own', [await page.ev(f"[new URL({json.dumps(said[key])}, {at}).pathname, new URL({json.dumps(said[key])}, {at}).pathname][0]") for key in ('start_url', 'scope')] + [said['display']], ['/rb.html', '/rb', 'standalone'])
        sizes = await page.ev(f"""Promise.all({json.dumps(said['icons'])}.map(i => new Promise(done => {{ const p = new Image(); p.onload = () => done(`${{p.naturalWidth}}x${{p.naturalHeight}}` === i.sizes);
          p.onerror = () => done(false); p.src = new URL(i.src, {at}); }})))""")
        check('its pictures are there, of the size it says', sizes, [True, True, True])
        handler, = said['file_handlers']
        endings = sorted(e for some in handler['accept'].values() for e in some)
        opens = (await page.ev("document.getElementById('fileInput').accept")).split(',')
        check('the computer gives it every kind of file that is for data alone', sorted(set(opens) - set(endings)), ['.dat', '.gz', '.txt', '.zip'])
        check('  and none that the page does not open, by the page itself', [sorted(set(endings) - set(opens)), await page.ev(f"new URL({json.dumps(handler['action'])}, {at}).href")], [[], PAGE])

        print('\nthe offer to install it')
        check('nothing is said of it before the browser offers it', await page.ev("__shown(document.getElementById('rbInstall'))"), False)
        check('the browser\'s own way of offering it is not wanted', await page.ev(OFFER))
        check('  the start screen has a line for it', (await page.ev("__text(document.getElementById('rbInstall'))")), 'Installed as an app, it opens such a file at a double-click, and works without a network. Install…')
        await page.click('#rbInstall button')
        check('  pressed, the browser asks, once', await page.ev("[window.__asked, __shown(document.getElementById('rbInstall'))]"), [1, False])
        await page.ev(OFFER)
        check('  offered again, it is there again', await page.ev("__shown(document.getElementById('rbInstall'))"))
        await whole(page)
        await page.ev("window.dispatchEvent(new Event('appinstalled')), true")
        check('  installed, it is away', await page.ev("__shown(document.getElementById('rbInstall'))"), False)
        plugins = await page.ev('Object.keys(RB_PLUGIN_INTEGRITY).length')
        await page.until(f"__kept().then(k => {{ window.__k = k['rb-libraries'].filter(u => /h5wasm-plugins@[^/]+\\/plugins\\/libH5Z\\w+\\.so$/.test(u)).length; }}) && window.__k === {plugins}", 'all the compression plugins kept')
        check(f'  and all {plugins} compression plugins are kept, for files not met yet', plugins >= 11)
        check('nothing on the console', page.logs, [])
        await page.close()
        page = await visit(browser, size=(390, 800), mobile=True)
        await page.ev(OFFER)
        check('on a phone nothing is said of a double-click', await page.ev("document.getElementById('rbInstall').innerText.replace(/\\s+/g, ' ')"), 'Installed as an app, it works without a network. Install…')
        await page.close()

        print('\nits window')
        page = await visit(browser, before=APP + LAUNCH)
        check('has nothing of the site around the page, and no way to bring it back', await page.ev("[...document.querySelectorAll('body > header, body > footer, .rb-homelink, #rbFull')].map(__shown)"), [False] * 4)
        check('  but the light/dark switch, which is the footer\'s otherwise', await page.ev("__shown(document.querySelector('.rb-bar .theme-toggle'))"))
        # (the page's own colour is on its way for a while after the switch, and the title bar's is there at once)
        title = "document.querySelector('meta[name=theme-color]').content"
        same = f"(() => {{ const e = document.createElement('i'); e.style.color = {title}; return e.style.color; }})() === getComputedStyle(document.body).backgroundColor"
        light = await page.ev(title)
        await page.until(same, 'the title bar in the page\'s colour')
        await page.click('.rb-bar .theme-toggle')
        await page.until(same, 'the title bar in the page\'s colour, dark')
        check('  its title bar has the page\'s colour, light and dark', await page.ev(f'{title} !== {json.dumps(light)}'))
        await page.ev(OFFER)
        check('  and nothing offers to install what is installed', await page.ev("__shown(document.getElementById('rbInstall'))"), False)

        print('\nfiles that the computer opens it with')
        with open(lake, 'rb') as f:
            data = list(f.read())
        await page.ev(f"window.__lake = null, __handle('lake.h5', {json.dumps(data)}).then(h => {{ window.__lake = h; return true; }})")
        # (held until the start screen has been looked at)
        await page.ev("window.__go = null, window.__slow = { kind: 'file', name: 'lake.h5', getFile: () => new Promise(r => { window.__go = r; }).then(() => __lake.getFile()), isSameEntry: (o) => __lake.isSameEntry(o === __slow ? __lake : o) }, __launch({ files: [__slow] }), true")
        await page.until("window.__go", 'the file asked for')
        check('the start screen says that it is on its way', await page.ev("[__text(document.getElementById('rbExpected')), __shown(document.querySelector('.rb-start-in'))]"), ['Opening lake.h5…', False])
        await page.ev('__go(), true')
        await page.until("fileOrder.length === 1 && !document.documentElement.classList.contains('rb-expecting')", 'the file open, and nothing waited for')
        check('  it is open', await page.ev("[fileOrder, __text(document.getElementById('rbExpected'))]"), [['lake.h5'], ''])
        await page.ev(f"__handle('mire.h5', {json.dumps(data)}).then(h => {{ __launch({{ files: [h] }}); return true; }})")
        await page.until("fileOrder.length === 2 && !document.documentElement.classList.contains('rb-expecting')", 'another beside it')
        check('  another, while it is open, opens beside it', await page.ev('fileOrder'), ['lake.h5', 'mire.h5'])
        check('  a file of the disk\'s, which can be read again', await page.ev("!!sourceOf('mire.h5').handle"))
        check('  started without one, it waits for none', await page.ev("__launch({ files: [] }), [document.getElementById('rbExpected').textContent, document.documentElement.classList.contains('rb-expecting')]"), ['', False])
        await page.ev("__launch({ files: [{ kind: 'file', name: 'gone.h5', getFile: () => Promise.reject(new DOMException('A requested file or directory could not be found', 'NotFoundError')) }] }), true")
        await page.until('__banner()', 'that it is gone')
        check('  one that is gone is told of, and the others stay', await page.ev("[__banner().startsWith('gone.h5'), fileOrder.length]"), [True, 2])
        await page.close()


async def main():
    asked = sys.argv[1:] or PARTS
    unknown = [part for part in asked if part not in PARTS]
    if unknown:
        sys.exit(f'no part called {unknown[0]}: the parts are {", ".join(PARTS)}')
    with tempfile.TemporaryDirectory() as folder:
        for part, run in (('copy', of_copy), ('versions', of_versions), ('app', of_app)):
            if part in asked:
                await run(folder)
    return report()


if __name__ == '__main__':
    sys.exit(asyncio.run(main()))
