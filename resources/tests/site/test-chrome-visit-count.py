"""The visit count: what a page tells GoatCounter, and when it tells it nothing.

site.js sends one request for each page a visitor looks at, to GoatCounter, so
that it can be seen which pages are used. privacy.html promises the visitor
what that request holds and what it never holds, and this file holds the site
to it:

- every page that loads site.js sends exactly one count, and it holds the
  page's canonical path and nothing else: not the query, not the fragment
  (on rb.html they can hold a Google Drive file's ID), no cookie, no Referer
  header;
- a visit from another site says which site, never which page on it, and a
  visit from within the site says nothing;
- nothing is sent from another host (a local copy, a mirror), from a frame,
  from a browser a program drives, from one that sends Do Not Track or Global
  Privacy Control, or once the box on privacy.html is ticked; and unticking
  it counts again;
- a page that is not looked at is not counted until it is;
- a count that a content blocker stops raises nothing on the page;
- no page loads a script of GoatCounter's, privacy.html and site.js agree on
  the name of the key the box keeps, and every published page asks for the
  same site.js.

The count only leaves a page on kvotab.se, so the test serves the working tree
as https://kvotab.se itself: it starts a headless Chrome of its own, with a
profile of its own, in which kvotab.se and goatcounter.com resolve to nothing,
and answers every request for them over the debugging protocol, the pages from
the files here and the counts with an empty picture. No request reaches the
real site or GoatCounter, and the test needs no server and no port: Chrome
picks a free one. Other requests (a page's libraries from their CDNs) go out
as they do for a visitor.

site.js's COUNT_SITE, the site's code at GoatCounter, is replaced with one of
the test's own on the way to the page, so the checks are the same whether the
tree has a code yet or not; the last line says which. A page whose security
rule says where it may send things names that code too, and there it is
replaced as well: one that names another than site.js does is not counted, and
fails.

    python3 resources/tests/site/test-chrome-visit-count.py

CHROME names another browser binary. Exit status is 0 when every check passes.
"""
import asyncio
import base64
import glob
import json
import mimetypes
import os
import re
import shutil
import subprocess
import sys
import tempfile
import time
import urllib.parse
import urllib.request

import websockets

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__)))))
CHROME = os.environ.get('CHROME', '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome')

SITE = 'https://kvotab.se'
MIRROR = 'https://mirror.example.org'      # the same files on another host
SERVED = {'kvotab.se', 'mirror.example.org'}
TEST_CODE = 'kvot-visit-count-test'
COUNT_ORIGIN = 'https://%s.goatcounter.com' % TEST_CODE
SECRET = 'SECRET-b4d0c7'
OFF_KEY_RE = re.compile(r"const COUNT_OFF_KEY = '([^']+)';")
COUNT_SITE_RE = re.compile(r"^(\s*const COUNT_SITE = ')([^']*)(';)[ \t]*$", re.M)
GIF = base64.b64decode('R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7')

failures = []
checks = 0


def check(label, got, want=True):
    global checks
    checks += 1
    ok = got == want
    if not ok:
        failures.append(label)
    print('%-6s %s%s' % ('ok' if ok else 'FAILED', label,
                         '' if ok else '\n         got    %r\n         wanted %r' % (got, want)))
    return ok


def read(rel):
    with open(os.path.join(ROOT, rel), encoding='utf-8') as fh:
        return fh.read()


def site_pages():
    """The pages in the tree that load site.js, by file name."""
    pages = []
    for full in sorted(glob.glob(os.path.join(ROOT, '*.html'))):
        with open(full, encoding='utf-8') as fh:
            if 'resources/js/site.js' in fh.read():
                pages.append(os.path.basename(full))
    return pages


def published(pages):
    """Those of the pages that git tracks: a page kept out of the repository is never on the site."""
    try:
        out = subprocess.run(['git', 'ls-files', '*.html'], cwd=ROOT, capture_output=True, text=True, check=True).stdout
    except (OSError, subprocess.CalledProcessError):
        return pages                # an export of the tree: every page in it is published
    tracked = set(out.split('\n'))
    return [p for p in pages if p in tracked]


def counted_path(page):
    """What the page's count must name: its canonical path, or its own."""
    m = re.search(r'<link rel="canonical" href="([^"]+)"', read(page))
    return urllib.parse.urlsplit(m.group(1)).path if m else '/' + page


def local_file(path):
    """The file the site's host answers a path with, as GitHub Pages does: (status, type, body)."""
    rel = urllib.parse.unquote(path).lstrip('/')
    full = os.path.normpath(os.path.join(ROOT, rel))
    status = 200
    if full != ROOT and not full.startswith(ROOT + os.sep):
        full = ''
    elif rel and not rel.endswith('/') and not os.path.isfile(full) and os.path.isfile(full + '.html'):
        # the page, also where a folder has its name: /rb is rb.html, and only /rb/ is the folder rb/
        full += '.html'
    elif os.path.isdir(full):
        full = os.path.join(full, 'index.html')
    if not os.path.isfile(full):
        full, status = os.path.join(ROOT, '404.html'), 404
    with open(full, 'rb') as fh:
        body = fh.read()
    if os.path.samefile(full, os.path.join(ROOT, 'resources/js/site.js')):
        text, n = COUNT_SITE_RE.subn(lambda m: m.group(1) + TEST_CODE + m.group(3), body.decode('utf-8'))
        if n != 1:
            raise RuntimeError('site.js: expected one COUNT_SITE line, found %d' % n)
        body = text.encode('utf-8')
    elif full.endswith('.html'):
        own = COUNT_SITE_RE.search(read('resources/js/site.js')).group(2)
        if own:
            body = body.replace(b'https://%s.goatcounter.com' % own.encode(), COUNT_ORIGIN.encode())
    ctype = mimetypes.guess_type(full)[0] or 'application/octet-stream'
    if ctype.startswith('text/') or ctype in ('application/javascript', 'application/json'):
        ctype += '; charset=utf-8'
    return status, ctype, body


class Browser:
    """One connection to Chrome: answers by id, and each paused request to its tab."""

    def __init__(self, ws):
        self.ws = ws
        self.n = 0
        self.waiting = {}
        self.tabs = {}
        self.lock = asyncio.Lock()
        self.tasks = set()
        self.trouble = []

    async def call(self, method, params=None, sid=None):
        self.n += 1
        mid = self.n
        fut = asyncio.get_running_loop().create_future()
        self.waiting[mid] = fut
        msg = {'id': mid, 'method': method, 'params': params or {}}
        if sid:
            msg['sessionId'] = sid
        async with self.lock:
            await self.ws.send(json.dumps(msg))
        r = await asyncio.wait_for(fut, 60)
        if 'error' in r:
            raise RuntimeError('%s: %s' % (method, r['error'].get('message')))
        return r['result']

    async def listen(self):
        async for raw in self.ws:
            m = json.loads(raw)
            if 'id' in m:
                fut = self.waiting.pop(m['id'], None)
                if fut and not fut.done():
                    fut.set_result(m)
            elif m.get('method') == 'Fetch.requestPaused':
                tab = self.tabs.get(m.get('sessionId'))
                if tab:
                    task = asyncio.create_task(tab.paused(m['params']))
                    self.tasks.add(task)
                    task.add_done_callback(self.tasks.discard)


class Tab:
    def __init__(self, browser, tid, sid):
        self.browser, self.tid, self.sid = browser, tid, sid
        self.counts = []       # every request for GoatCounter, sent or stopped
        self.block = False     # stop them, as a content blocker would
        self.closed = False

    async def call(self, method, params=None):
        return await self.browser.call(method, params, self.sid)

    async def paused(self, p):
        """Answer one request: a count, a file of the site's, or let it go out."""
        try:
            req = p['request']
            host = urllib.parse.urlsplit(req['url']).hostname or ''
            if host == 'goatcounter.com' or host.endswith('.goatcounter.com') or host.endswith('zgo.at'):
                self.counts.append(req)
                if self.block:
                    await self.call('Fetch.failRequest', {'requestId': p['requestId'], 'errorReason': 'BlockedByClient'})
                else:
                    await self.fulfil(p['requestId'], 200, 'image/gif', GIF)
            elif host in SERVED:
                # Off the event loop: one slow read must not hold up every tab.
                status, ctype, body = await asyncio.to_thread(local_file, urllib.parse.urlsplit(req['url']).path)
                await self.fulfil(p['requestId'], status, ctype, body)
            else:
                await self.call('Fetch.continueRequest', {'requestId': p['requestId']})
        except Exception as e:      # pylint: disable=broad-except
            # A request the page gave up (it moved on, or its tab closed) has
            # nowhere to go, and Chrome says so; anything else is the test's fault.
            if not self.closed and 'Invalid InterceptionId' not in str(e):
                self.browser.trouble.append('%s: %s' % (p.get('request', {}).get('url', '?')[:120], e))

    async def fulfil(self, request_id, status, ctype, body):
        await self.call('Fetch.fulfillRequest', {
            'requestId': request_id, 'responseCode': status,
            'responseHeaders': [{'name': 'Content-Type', 'value': ctype},
                                {'name': 'Cache-Control', 'value': 'no-store'}],
            'body': base64.b64encode(body).decode('ascii')})

    async def ev(self, expr):
        r = await self.call('Runtime.evaluate', {'expression': expr, 'returnByValue': True, 'awaitPromise': True})
        if 'exceptionDetails' in r:
            return 'EXCEPTION: ' + str(r['exceptionDetails'].get('exception', {}).get('description', ''))[:300]
        return r.get('result', {}).get('value')

    async def goto(self, url, referrer=None):
        params = {'url': url}
        if referrer:
            params.update({'referrer': referrer, 'referrerPolicy': 'unsafeUrl'})
        self.counts.clear()
        await self.call('Page.navigate', params)

    async def ran(self, timeout=30):
        """Wait until site.js has run on the page; False if it never does."""
        end = time.time() + timeout
        while time.time() < end:
            if await self.ev("document.readyState !== 'loading' && typeof KVOT === 'object'") is True:
                return True
            await asyncio.sleep(0.15)
        return False

    async def counted(self, timeout=120, settle=0.8):
        """The counts the page has sent: waits for the first, then a moment for a second.

        A page that has run site.js and sent nothing three seconds on is not
        going to; one that has not got that far is given the whole timeout.
        """
        end = time.time() + timeout
        ran_at = None
        while not self.counts and time.time() < end:
            if ran_at is None:
                if await self.ev("typeof KVOT === 'object'") is True:
                    ran_at = time.time()
            elif time.time() - ran_at > 3:
                break
            await asyncio.sleep(0.1)
        await asyncio.sleep(settle)
        return list(self.counts)

    async def uncounted(self, settle=1.2):
        """The counts of a page that should send none: site.js has run, and a moment more."""
        ran = await self.ran()
        await asyncio.sleep(settle)
        return ran, list(self.counts)

    async def close(self):
        self.closed = True
        try:
            await self.browser.call('Target.closeTarget', {'targetId': self.tid})
        except Exception:           # pylint: disable=broad-except
            pass
        self.browser.tabs.pop(self.sid, None)


# What a page raised, kept for the test to read; and a browser no program is
# driving, which headless Chrome otherwise says it is.
PRELUDE = """
window.__errors = [];
addEventListener('error', e => { if (e.target === window) window.__errors.push(String(e.message)); });
addEventListener('unhandledrejection', e => window.__errors.push('rejection: ' + String(e.reason && e.reason.message || e.reason)));
Object.defineProperty(Navigator.prototype, 'webdriver', { get: () => %(webdriver)s, configurable: true });
"""
FORGET_CHOICE = "try { localStorage.removeItem('%s'); } catch (e) {}"
KEEP_CHOICE = "try { localStorage.setItem('%s', '1'); } catch (e) {}"


async def open_tab(browser, script='', webdriver=False):
    # A window of its own: of the tabs in one window only the newest is looked
    # at, and site.js rightly does not count a page until it is.
    tid = (await browser.call('Target.createTarget', {'url': 'about:blank', 'newWindow': True}))['targetId']
    sid = (await browser.call('Target.attachToTarget', {'targetId': tid, 'flatten': True}))['sessionId']
    tab = Tab(browser, tid, sid)
    browser.tabs[sid] = tab
    # Page first: Chrome takes a new-document script without it and never runs it.
    await tab.call('Page.enable')
    # A new window can come up hidden too, in a Chrome that has been used for
    # other things. Then no page in it is counted, and the checks would say the
    # site is at fault: say what is, instead.
    if await tab.ev('document.visibilityState') != 'visible':
        await tab.call('Page.bringToFront')
        if await tab.ev('document.visibilityState') != 'visible':
            raise RuntimeError('a new window is not shown in this Chrome, so no page in it would be counted')
    await tab.call('Runtime.enable')
    await tab.call('Network.enable')
    await tab.call('Network.setCacheDisabled', {'cacheDisabled': True})
    await tab.call('Fetch.enable', {'patterns': [{'urlPattern': '*'}]})
    await tab.call('Page.addScriptToEvaluateOnNewDocument', {
        'source': PRELUDE % {'webdriver': 'true' if webdriver else 'false'} + script})
    return tab


def said(req):
    """A count as the checks read it: where it went, and each thing it carried."""
    u = urllib.parse.urlsplit(req['url'])
    return {'to': '%s://%s%s' % (u.scheme, u.netloc, u.path),
            **{k: v[0] if len(v) == 1 else v for k, v in urllib.parse.parse_qs(u.query, keep_blank_values=True).items()}}


def static_checks(pages, off_key):
    print('The files')
    site_js = read('resources/js/site.js')
    privacy = read('privacy.html')
    check('site.js has one COUNT_SITE line', len(COUNT_SITE_RE.findall(site_js)), 1)
    check('privacy.html keeps the choice under the key site.js reads',
          re.findall(r"var KEY = '([^']+)';", privacy), [off_key])
    check('privacy.html has the Visit counts section and names GoatCounter',
          'id="visit-counts"' in privacy and 'GoatCounter' in privacy)
    check('privacy.html no longer says the site uses no analytics', 'no analytics' in privacy, False)
    stamps = {}
    scripts = []
    public = set(published(pages))
    for page in pages:
        text = read(page)
        if page in public:
            for stamp in re.findall(r'resources/js/site\.js\?v=([0-9a-z]+)', text):
                stamps.setdefault(stamp, []).append(page)
        scripts += [page for src in re.findall(r'<script[^>]+src="([^"]+)"', text)
                    if 'goatcounter' in src or 'zgo.at' in src]
    check('every published page asks for the same site.js (%s)' % ', '.join(sorted(stamps)), len(stamps), 1)
    check('no page loads a script of GoatCounter\'s', scripts, [])


async def every_page(browser, pages, off_key):
    print('\nEvery page, opened with a query and a fragment that must stay behind')
    gate = asyncio.Semaphore(6)
    results = {}
    stuck = {}

    async def one(page):
        async with gate:
            tab = await open_tab(browser, FORGET_CHOICE % off_key)
            try:
                began = time.time()
                await tab.goto('%s/%s?kvotprobe=%s#%s' % (SITE, page, SECRET, SECRET))
                results[page] = await tab.counted()
                if not results[page]:
                    stuck[page] = '%.0f s, %s' % (time.time() - began, await tab.ev(
                        "JSON.stringify([location.href, document.readyState, document.visibilityState, typeof KVOT])"))
            finally:
                await tab.close()

    await asyncio.gather(*(one(p) for p in pages))
    for page in pages:
        counts = results[page]
        want = {'to': COUNT_ORIGIN + '/count', 'p': counted_path(page)}
        ok = (len(counts) == 1 and said(counts[0]) == want and counts[0]['method'] == 'GET'
              and SECRET not in json.dumps(counts)
              and not any(h.lower() in ('referer', 'cookie') for h in counts[0]['headers'])
              and counts[0].get('referrerPolicy') == 'no-referrer')
        check('%s: one count, of %s and nothing more' % (page, want['p']),
              ok or stuck.get(page) or [dict(said(c), method=c['method'], headers=sorted(c['headers']),
                                             referrerPolicy=c.get('referrerPolicy')) for c in counts], True)


async def one_count(browser, off_key, label, url, want, referrer=None):
    tab = await open_tab(browser, FORGET_CHOICE % off_key)
    try:
        await tab.goto(url, referrer)
        counts = await tab.counted()
        check(label, [said(c) for c in counts], [dict({'to': COUNT_ORIGIN + '/count'}, **want)])
        check('    and nothing of the rest of an address', SECRET in json.dumps(counts), False)
    finally:
        await tab.close()


async def no_count(browser, label, url, script, webdriver=False):
    tab = await open_tab(browser, script, webdriver)
    try:
        await tab.goto(url)
        ran, counts = await tab.uncounted()
        check(label, (ran, [said(c) for c in counts]), (True, []))
    finally:
        await tab.close()


async def addresses(browser, off_key):
    print('\nWhich page, and from where')
    await one_count(browser, off_key, 'the landing page as / is /', SITE + '/?x=' + SECRET, {'p': '/'})
    await one_count(browser, off_key, 'the landing page as /index.html is /', SITE + '/index.html', {'p': '/'})
    await one_count(browser, off_key, 'a page asked for without .html is the page', SITE + '/rb?state=' + SECRET,
                    {'p': '/rb.html'})
    await one_count(browser, off_key, 'an address that is not there is counted as that address',
                    SITE + '/no/such-page?x=' + SECRET + '#' + SECRET, {'p': '/no/such-page'})
    await one_count(browser, off_key, 'a visit from another site says the site, not the page on it',
                    SITE + '/logn.html', {'p': '/logn.html', 'r': 'https://www.example.org'},
                    referrer='https://www.example.org/intranet/%s/page?q=%s' % (SECRET, SECRET))
    await one_count(browser, off_key, 'a visit from another page of the site says no more',
                    SITE + '/logn.html', {'p': '/logn.html'}, referrer=SITE + '/index.html?x=' + SECRET)
    await one_count(browser, off_key, 'nor does one from www.kvotab.se',
                    SITE + '/logn.html', {'p': '/logn.html'}, referrer='https://www.kvotab.se/')


async def silences(browser, off_key):
    print('\nWhen nothing is sent')
    forget = FORGET_CHOICE % off_key
    await no_count(browser, 'another host serving the same files', MIRROR + '/logn.html', forget)
    await no_count(browser, 'a browser a program is driving', SITE + '/logn.html', forget, webdriver=True)
    await no_count(browser, 'a browser sending Global Privacy Control', SITE + '/logn.html', forget +
                   "Object.defineProperty(Navigator.prototype, 'globalPrivacyControl', { get: () => true, configurable: true });")
    await no_count(browser, 'a browser sending Do Not Track', SITE + '/logn.html', forget +
                   "Object.defineProperty(Navigator.prototype, 'doNotTrack', { get: () => '1', configurable: true });")
    await no_count(browser, 'a browser where the count was switched off', SITE + '/logn.html', KEEP_CHOICE % off_key)

    # A frame: the page around it is counted, the page in it is not.
    tab = await open_tab(browser, forget)
    try:
        await tab.goto(SITE + '/terms.html')
        first = await tab.counted()
        framed = await tab.ev("""new Promise(done => {
          const f = document.createElement('iframe');
          f.src = '/logn.html';
          // KVOT is a const of the frame's scripts, not a property of its window.
          f.onload = () => setTimeout(() => done(f.contentWindow.eval('typeof KVOT')), 1200);
          document.body.appendChild(f);
        })""")
        check('a page in a frame: site.js ran in it, and only the page around it was counted',
              (framed, [said(c).get('p') for c in first], [said(c).get('p') for c in tab.counts]),
              ('object', ['/terms.html'], ['/terms.html']))
    finally:
        await tab.close()

    # Not looked at yet: nothing, then one count when it is, and no second.
    tab = await open_tab(browser, forget + """
      window.__vis = 'hidden';
      Object.defineProperty(Document.prototype, 'visibilityState', { get: () => window.__vis, configurable: true });""")
    try:
        await tab.goto(SITE + '/logn.html')
        ran, before = await tab.uncounted()
        check('a page not yet looked at sends nothing', (ran, len(before)), (True, 0))
        await tab.ev("window.__vis = 'visible'; document.dispatchEvent(new Event('visibilitychange')); 1")
        shown = await tab.counted(timeout=5)
        check('and one count when it is shown', [said(c).get('p') for c in shown], ['/logn.html'])
        await tab.ev("""window.__vis = 'hidden'; document.dispatchEvent(new Event('visibilitychange'));
                        window.__vis = 'visible'; document.dispatchEvent(new Event('visibilitychange')); 1""")
        await asyncio.sleep(0.8)
        check('and no second when it is shown again', len(tab.counts), 1)
    finally:
        await tab.close()

    # A content blocker: the request is stopped, and the page has nothing to say about it.
    tab = await open_tab(browser, forget)
    try:
        tab.block = True
        await tab.goto(SITE + '/logn.html')
        tried = await tab.counted()
        await tab.ran()
        raised = await tab.ev("JSON.stringify({ errors: window.__errors, banner: !!document.querySelector('#failureBanner.show') })")
        check('a count a blocker stops raises nothing on the page',
              (len(tried), json.loads(raised)), (1, {'errors': [], 'banner': False}))
    finally:
        await tab.close()


async def the_box(browser, off_key):
    print('\nThe box on privacy.html')
    tab = await open_tab(browser)       # no script: the choice is the page's to keep
    state = """JSON.stringify({ ticked: document.getElementById('countOff').checked,
      note: document.getElementById('countOffNote').textContent,
      kept: localStorage.getItem(%s) })""" % json.dumps(off_key)
    try:
        await tab.goto(SITE + '/privacy.html')
        await tab.ran()
        await tab.ev("localStorage.removeItem(%s); 1" % json.dumps(off_key))
        await tab.goto(SITE + '/privacy.html')
        counts = await tab.counted()
        await tab.ran()
        check('unticked, the page is counted and says so', (len(counts), json.loads(await tab.ev(state))),
              (1, {'ticked': False, 'note': 'Visits from this browser are counted.', 'kept': None}))

        await tab.ev("document.getElementById('countOff').click(); 1")
        check('ticking it keeps the choice and says so', json.loads(await tab.ev(state)),
              {'ticked': True, 'note': 'Visits from this browser are not counted.', 'kept': '1'})
        check('the page raised nothing', await tab.ev('JSON.stringify(window.__errors)'), '[]')

        await tab.goto(SITE + '/privacy.html')
        ran, counts = await tab.uncounted()
        check('opened again, the page is not counted and the box is still ticked',
              (ran, len(counts), json.loads(await tab.ev(state))['ticked']), (True, 0, True))
        await tab.goto(SITE + '/rb.html')
        ran, counts = await tab.uncounted()
        check('nor is another page', (ran, len(counts)), (True, 0))

        await tab.goto(SITE + '/privacy.html')
        await tab.ran()
        await tab.ev("document.getElementById('countOff').click(); 1")
        check('unticking it forgets the choice', json.loads(await tab.ev(state)),
              {'ticked': False, 'note': 'Visits from this browser are counted.', 'kept': None})
        await tab.goto(SITE + '/privacy.html')
        counts = await tab.counted()
        check('and the page is counted again', len(counts), 1)
    finally:
        await tab.close()


async def run(port, pages, off_key):
    ver = json.load(urllib.request.urlopen('http://127.0.0.1:%d/json/version' % port))
    async with websockets.connect(ver['webSocketDebuggerUrl'], max_size=None) as ws:
        browser = Browser(ws)
        listener = asyncio.create_task(browser.listen())
        try:
            await every_page(browser, pages, off_key)
            await addresses(browser, off_key)
            await silences(browser, off_key)
            await the_box(browser, off_key)
            print()
            check('every request the pages made for the site was answered from the files here', browser.trouble, [])
        finally:
            listener.cancel()


def start_chrome(profile):
    """A headless Chrome in which the site and GoatCounter cannot be reached: (process, port)."""
    nowhere = ', '.join('MAP %s ~NOTFOUND' % h for h in
                        ('kvotab.se', '*.kvotab.se', 'goatcounter.com', '*.goatcounter.com', '*.zgo.at',
                         'example.org', '*.example.org'))
    proc = subprocess.Popen(
        [CHROME, '--headless=new', '--remote-debugging-port=0', '--user-data-dir=' + profile,
         '--no-first-run', '--no-default-browser-check', '--disable-gpu', '--mute-audio',
         '--host-resolver-rules=' + nowhere, 'about:blank'],
        stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    port_file = os.path.join(profile, 'DevToolsActivePort')
    end = time.time() + 30
    while time.time() < end:
        if proc.poll() is not None:
            raise RuntimeError('Chrome stopped at once (exit %s)' % proc.returncode)
        try:
            with open(port_file, encoding='ascii') as fh:
                return proc, int(fh.readline())
        except (OSError, ValueError):
            time.sleep(0.1)
    proc.terminate()
    raise RuntimeError('Chrome did not say which port it listens on')


def main():
    pages = site_pages()
    site_js = read('resources/js/site.js')
    off_key = OFF_KEY_RE.search(site_js).group(1)
    static_checks(pages, off_key)

    profile = tempfile.mkdtemp(prefix='kvot-visit-count-')
    proc, port = start_chrome(profile)
    try:
        asyncio.run(run(port, pages, off_key))
    finally:
        proc.terminate()
        try:
            proc.wait(10)
        except subprocess.TimeoutExpired:
            proc.kill()
        shutil.rmtree(profile, ignore_errors=True)

    print('\n%d/%d checks passed on %d pages' % (checks - len(failures), checks, len(pages)))
    for label in failures:
        print('  FAILED: ' + label)
    code = COUNT_SITE_RE.search(site_js).group(2)
    print('site.js counts visits at %s.goatcounter.com' % code if code
          else 'site.js has no GoatCounter code yet (COUNT_SITE is empty): the site sends no counts')
    sys.exit(1 if failures else 0)


if __name__ == '__main__':
    main()
