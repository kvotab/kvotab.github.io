#!/usr/bin/env python3
"""smui.html in a real browser: a file from a web address, the files opened
lately, and the filter over Home's examples (smui-web.js, smui-recent.js,
smui-app.js).

Open from Web Address: the dialog from Home's button and from the File
menu, an address typed and Enter; what an address typed is read as (no
scheme, a file's page on GitHub, blanks, other schemes); a file of another
site fetched where the site lets a page read it, with no cookies and no
referrer sent, and what is said where it does not, where the answer is a
web page, a 404, another status, an empty file, or a file that cannot be
read; the file's name from the site, from the address and from what the
site says the file is; how much has come, and Cancel, which stops it. The
table is as its source has it, and says where it came from.

The files opened lately: a web address, a statsmodels dataset, and a file
from the disk by its handle (the browser's own private file system gives
the test real handles; the file dialog is a stand-in, since a test cannot
press in the browser's own). Home's list and File > Open Recent, the
latest first, ten at most, what was listed already going to the top; a
file read again as it is on the disk then, asked for where the browser
wants to be asked, refused, and gone from its place; Forget and Clear
Recent Files; the list as another tab left it; kept with the work of a
visit and forgotten with it; a name is text; a phone in the dark theme; a
browser without a database.

The filter over the examples: every word typed, in a card's name or its
line, capitals and accents making no difference (what stays is worked out
here in Python from the cards' own texts), the count, none, Escape, and the
keyboard's place while Home is drawn again.

The test has a small site of its own, on a port of its own, for the files
of another site. Start a server on the repository root and headless Chrome
(the recipe is in ../../rb/tests/README.md) on SMUI_HTTP_PORT and
SMUI_CDP_PORT (defaults 8791, 9291), then

    python3 smui/tests/test-ui-open.py

With SMUI_SHOTS=<folder> it saves screenshots. Exit status 0 when every
check passes. The suite empties the list of recent files and the kept work
at its start and at its end, and takes its files out of the browser's
private file system.
"""
import asyncio
import http.server
import json
import os
import re
import sys
import threading
import time
import unicodedata

from cdp import BASE, Checks, open_page, wait_engine

SHOTS = os.environ.get('SMUI_SHOTS')
check = Checks()

CARS = b'make,mpg,doors\nSaab,31.5,4\nVolvo,28,5\nKoenigsegg,12,2\n'
# (an HDF5 file of the Data Browser's tests; the check that uses it is left out where it is not there)
H5_PATH = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', 'rb', 'tests', 'fixtures', 'sample-a.h5')
H5 = open(H5_PATH, 'rb').read() if os.path.exists(H5_PATH) else None
NOTEBOOK = json.dumps({'cells': [{'cell_type': 'markdown', 'metadata': {}, 'source': ['# From the web']}, {'cell_type': 'code', 'metadata': {}, 'source': ['print(1)'], 'outputs': [], 'execution_count': None}],
                       'metadata': {}, 'nbformat': 4, 'nbformat_minor': 5}).encode()


class Site(http.server.BaseHTTPRequestHandler):
    """Another site: files a page may read, and files it may not."""
    protocol_version = 'HTTP/1.1'
    seen = {}                       # path -> the last request's headers
    hung_up = threading.Event()     # the slow file's reader went away
    stop = threading.Event()

    def log_message(self, *a):
        pass

    def answer(self, status, body=b'', kind='text/csv', headers=(), cors=True):
        self.send_response(status)
        if cors:
            self.send_header('Access-Control-Allow-Origin', '*')
        if kind:
            self.send_header('Content-Type', kind)
        for k, v in headers:
            self.send_header(k, v)
        self.send_header('Content-Length', str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        path = self.path.split('?')[0]
        Site.seen[path] = {k.lower(): v for k, v in self.headers.items()}
        if path in ('/data/cars.csv', '/control'):
            self.answer(200, CARS)
        elif path == '/closed/cars.csv':
            self.answer(200, CARS, cors=False)
        elif path == '/page':
            self.answer(200, b'<!-- the data portal --><div><a href="/data/cars.csv">Download</a></div>', kind='text/html; charset=utf-8')
        elif path == '/sniff.csv':
            self.answer(200, b'\xef\xbb\xbf  <!DOCTYPE HTML>\n<html><body>Sign in</body></html>', kind='text/plain')
        elif path == '/download':
            self.answer(200, CARS, kind='text/csv; charset=utf-8')
        elif path == '/named':
            self.answer(200, CARS, kind='application/octet-stream', headers=[('Content-Disposition', 'attachment; filename="named file.csv"'), ('Access-Control-Expose-Headers', 'Content-Disposition')])
        elif path == '/star':
            self.answer(200, CARS, kind='application/octet-stream', headers=[('Content-Disposition', "attachment; filename=\"plain.csv\"; filename*=UTF-8''r%C3%A4kor.csv"), ('Access-Control-Expose-Headers', 'Content-Disposition')])
        elif path == '/folders':
            self.answer(200, CARS, headers=[('Content-Disposition', 'attachment; filename="../../etc/pass<wd>.csv"'), ('Access-Control-Expose-Headers', 'Content-Disposition')])
        elif path == '/hidden-name':
            self.answer(200, CARS, headers=[('Content-Disposition', 'attachment; filename="not-seen.csv"')])
        elif path == '/gone.csv':
            self.answer(404, b'no such file', kind='text/plain')
        elif path == '/broken.csv':
            self.answer(500, b'oops', kind='text/plain')
        elif path == '/empty.csv':
            self.answer(200, b'')
        elif path == '/moved.csv':
            self.answer(302, b'', kind=None, headers=[('Location', '/data/cars.csv')])
        elif path == '/table.tsv':
            self.answer(200, b'a\tb\n1\t2\n', kind='text/tab-separated-values')
        elif path == '/notes.ipynb':
            self.answer(200, NOTEBOOK, kind='application/x-ipynb+json')
        elif path == '/data/sample.h5' and H5:
            self.answer(200, H5, kind='application/octet-stream')
        elif path == '/bad.xlsx':
            self.answer(200, b'this is no workbook at all', kind='application/vnd.openxmlformats-officedocument.spreadsheetml.sheet')
        elif path == '/sized.csv':
            body = b'v\n' + b'1234567\n' * 5000           # 40,002 bytes
            self.send_response(200)
            self.send_header('Access-Control-Allow-Origin', '*')
            self.send_header('Content-Type', 'text/csv')
            self.send_header('Content-Length', str(len(body)))
            self.end_headers()
            self.wfile.write(body[:20000])
            self.wfile.flush()
            time.sleep(1.2)
            self.wfile.write(body[20000:])
        elif path == '/slow.csv':
            # a file that never ends, until its reader goes away
            self.send_response(200)
            self.send_header('Access-Control-Allow-Origin', '*')
            self.send_header('Content-Type', 'text/csv')
            self.send_header('Connection', 'close')
            self.end_headers()
            self.close_connection = True
            try:
                self.wfile.write(b'v\n' + b'1\n' * 3000)
                self.wfile.flush()
                for _ in range(100):
                    if Site.stop.is_set():
                        break
                    time.sleep(0.15)
                    self.wfile.write(b'1\n')
                    self.wfile.flush()
            except OSError:
                Site.hung_up.set()
        else:
            self.answer(404, b'', kind='text/plain')


class Server(http.server.ThreadingHTTPServer):
    daemon_threads = True
    request_queue_size = 64

    def handle_error(self, request, client_address):
        # (a reader that goes away is what some of the checks are about)
        if not isinstance(sys.exc_info()[1], (ConnectionError, TimeoutError)):
            super().handle_error(request, client_address)


HELPERS = r'''
window.__toast = () => { const t = document.querySelector('.sm-toast'); return t ? [t.textContent, t.classList.contains('error')] : null; };
window.__web = () => { const d = document.querySelector('.sm-web-dialog'); if (!d) return null;
  const says = d.querySelector('.sm-web-says'), i = d.querySelector('.sm-web-address');
  return { title: d.querySelector('.sm-dialog-head h2').textContent, address: i.value, says: says.textContent, error: says.classList.contains('is-error'),
    buttons: [...d.querySelectorAll('.sm-dialog-foot button')].map((b) => b.textContent + (b.classList.contains('primary') ? ' *' : '') + (b.disabled ? ' (off)' : '')),
    focus: document.activeElement === i, info: !!d.querySelector('.sm-dialog-head .info-btn'), label: d.querySelector(`label[for="${i.id}"]`).textContent }; };
// an address in the dialog and Open pressed: what came of it (the dialog is closed again where it stayed)
window.__go = async (address, { wait = 8000, keep = false } = {}) => {
  const n = SM.app.tables.length, nb = SM.notebook.notebooks.length;
  document.querySelectorAll('.sm-toast').forEach((t) => t.remove());
  SM.web.open(SM.app);
  const d = document.querySelector('.sm-web-dialog'); d.querySelector('.sm-web-address').value = address;
  [...d.querySelectorAll('.sm-dialog-foot button')].find((b) => b.textContent === 'Open').click();
  const t0 = Date.now();
  for (;;) { await new Promise((r) => setTimeout(r, 40)); const x = document.querySelector('.sm-web-dialog'); if (!x || x.querySelector('.sm-web-says.is-error') || Date.now() - t0 > wait) break; }
  await new Promise((r) => setTimeout(r, 150));
  const x = document.querySelector('.sm-web-dialog');
  const out = { open: !!x, says: x ? x.querySelector('.sm-web-says').textContent : null, error: x ? x.querySelector('.sm-web-says').classList.contains('is-error') : null,
    focus: x ? document.activeElement === x.querySelector('.sm-web-address') : null,
    tables: SM.app.tables.slice(n).map((t) => [t.nrows, t.columns.length, t.source]), notebooks: SM.notebook.notebooks.slice(nb).map((b) => [b.name, b.cells.length]), toast: __toast() };
  if (x && !keep) [...x.querySelectorAll('.sm-dialog-foot button')].find((b) => b.textContent === 'Cancel').click();
  return out; };
window.__names = () => SM.recent.list().map((e) => `${e.kind}: ${e.name}`);
window.__rdb = () => new Promise((res, rej) => { const r = indexedDB.open('smui-recent'); r.onsuccess = () => { const db = r.result; if (!db.objectStoreNames.contains('files')) { db.close(); res([]); return; }
  const t = db.transaction(['files']); const q = t.objectStore('files').getAll(); t.oncomplete = () => { db.close(); res(q.result); }; t.onerror = () => { db.close(); rej(t.error); }; }; r.onerror = () => rej(r.error); });
window.__rput = (list) => new Promise((res, rej) => { const r = indexedDB.open('smui-recent'); r.onsuccess = () => { const db = r.result; const t = db.transaction(['files'], 'readwrite'); for (const e of list) t.objectStore('files').put(e); t.oncomplete = () => { db.close(); res(true); }; t.onerror = () => { db.close(); rej(t.error); }; }; r.onerror = () => rej(r.error); });
// the Home tab's list
window.__box = () => { const b = SM.app.homeEl.querySelector('.sm-recent'); if (!b) return null;
  return { heading: b.querySelector('h3').textContent, info: !!b.querySelector('.kvot-info-slot[data-info-key="home:recent"] .info-btn'), label: b.getAttribute('aria-label'),
    rows: [...b.querySelectorAll('.sm-keptlist li')].map((li) => [li.querySelector('.sm-kept-what').textContent, [...li.querySelectorAll('button')].map((x) => x.textContent).join(' '), li.dataset.kind]),
    when: [...b.querySelectorAll('.sm-kept-when')].map((x) => x.textContent), aria: [...b.querySelectorAll('.sm-keptlist li:first-child button')].map((x) => x.getAttribute('aria-label')) }; };
window.__recentMenu = () => { const i = SM.app.menuItems('File').find((x) => x.label === 'Open Recent'); return { off: !!i.disabled, sub: (typeof i.submenu === 'function' ? i.submenu() : i.submenu).map((s) => (s.separator ? '-' : s.label + (s.disabled ? ' (off)' : ''))) }; };
// a file in the browser's private file system: a real handle to a real file
window.__opfs = async (name, text) => { const dir = await navigator.storage.getDirectory(); const h = await dir.getFileHandle(name, { create: true }); const w = await h.createWritable(); await w.write(text); await w.close(); return h; };
window.__rm = async (name) => { const dir = await navigator.storage.getDirectory(); try { await dir.removeEntry(name); return true; } catch (e) { return false; } };
// a moment, the list written as far as it has been asked to be, and what is looked for there
window.__settle = async (ms = 250, there = null) => { await new Promise((r) => setTimeout(r, ms)); if (SM.recent.keeps()) await SM.recent.forget('nobody').catch(() => 0);
  for (const t0 = performance.now(); there && !there() && performance.now() - t0 < 30000;) await new Promise((r) => setTimeout(r, 25)); };
// the examples' cards
window.__cards = () => { const h = SM.app.homeEl, f = h.querySelector('.sm-exfilter'), said = h.querySelector('.sm-exsaid');
  const all = [...h.querySelectorAll('.sm-examples .sm-exitem')];
  return { n: all.length, shown: all.filter((b) => !b.hidden && b.getBoundingClientRect().height > 0).map((b) => b.querySelector('strong').textContent), value: f.value, said: said.textContent, none: said.classList.contains('is-none'),
    focus: document.activeElement === f, caret: [f.selectionStart, f.selectionEnd] }; };
window.__filter = (text) => { const f = SM.app.homeEl.querySelector('.sm-exfilter'); f.value = text; f.dispatchEvent(new Event('input', { bubbles: true })); return __cards(); };
window.__panel = () => { const p = document.querySelector('.info-panel'); return p && !p.hidden ? [p.querySelector('.info-panel-kicker').textContent, p.querySelector('.info-panel-title').textContent, [...p.querySelectorAll('h3, h4')].map((h) => h.textContent)] : null; };
'''


def fold(s):
    return ''.join(ch for ch in unicodedata.normalize('NFD', s) if not unicodedata.category(ch).startswith('M')).lower()


async def shot(page, name):
    if SHOTS:
        os.makedirs(SHOTS, exist_ok=True)
        await asyncio.sleep(0.5)
        await page.shot(os.path.join(SHOTS, name))


async def started(page, helpers=True):
    for _ in range(120):
        if await page.ev('!!(window.SM && SM.app && SM.app.started && SM.session && SM.recent && SM.web)'):
            break
        await asyncio.sleep(0.25)
    await asyncio.sleep(0.3)
    if helpers:
        await page.ev(HELPERS)


async def until(page, expr, seconds=20):
    for _ in range(int(seconds * 10)):
        if await page.ev(expr):
            return True
        await asyncio.sleep(0.1)
    return False


async def click_on(page, expr):
    xy = await page.ev(f'''(() => {{ const e = {expr}; if (!e) return null; e.scrollIntoView({{ block: 'nearest' }}); const r = e.getBoundingClientRect(); return r.width ? [r.left + r.width / 2, r.top + r.height / 2] : null; }})()''')
    if not xy:
        return False
    await page.click(*xy)
    await asyncio.sleep(0.25)
    return True


async def fresh(url='/smui.html', **kw):
    page = await open_page(BASE + url, **kw)
    await started(page)
    return page


async def web(page, site):
    """Open from Web Address."""
    host = '127.0.0.1'
    # ---- the dialog ----------------------------------------------------------------------------------------------------------
    check('Home has the button, after Open a file…', await page.ev('[...SM.app.homeEl.querySelectorAll(".sm-homebtns button")].map((b) => b.textContent)'),
          ['Open a file…', 'Open a web address…', 'statsmodels datasets…', 'New empty table', 'Table from clipboard…', 'New notebook', 'JSL to Python…'])
    check('File has Open with Options…, Open from Web Address… and Open Recent after Open…', await page.ev('SM.app.menuItems("File").map((i) => i.label).filter(Boolean).slice(0, 6)'),
          ['New Data Table', 'New Table from Clipboard…', 'Open…', 'Open with Options…', 'Open from Web Address…', 'Open Recent'])
    await page.ev('document.cookie = "smuitest=1; path=/"')          # (a cookie of this site's name, which the file's site has too: the ports differ)
    first = await page.ev('SM.app.tables.length')
    await click_on(page, '[...SM.app.homeEl.querySelectorAll(".sm-homebtns button")].find((b) => b.textContent === "Open a web address…")')
    d = await page.ev('__web()')
    check('the button opens the dialog: an empty box with the keyboard in it, Cancel and Open, an (i)',
          d, {'title': 'Open from Web Address', 'address': '', 'says': '', 'error': False, 'buttons': ['Cancel', 'Open *'], 'focus': True, 'info': True, 'label': 'Web address'})
    await page.key('Enter')
    await asyncio.sleep(0.3)
    d = await page.ev('__web()')
    check('Enter with nothing typed: said, the dialog stays, the keyboard in the box', (d['says'], d['error'], d['focus']), ('Type or paste the address of a file.', True, True))
    await page.ev('document.querySelector(".sm-web-dialog .sm-web-address").blur()')
    pressed = await click_on(page, '[...document.querySelector(".sm-web-dialog").querySelectorAll("button")].find((b) => /^Open/.test(b.textContent))')
    d = await page.ev('__web()')
    check('the Open button pressed with nothing typed: said, and the keyboard goes back to the box', (pressed, d['says'], d['error'], d['focus']), (True, 'Type or paste the address of a file.', True, True))
    await page.call('Input.insertText', {'text': f'{site}/data/cars.csv'}, session=page.sid)
    await shot(page, 'open-01-web.png')
    await page.key('Enter')
    check('an address typed and Enter: the file is fetched and the dialog closes', await until(page, f'!document.querySelector(".sm-web-dialog") && SM.app.tables.length === {first + 1}', 10), True)
    r = await page.ev('''(() => { const t = SM.app.tables[SM.app.tables.length - 1]; return { name: t.name, rows: t.nrows, cols: t.columns.map((c) => [c.name, c.dataType]), first: t.columns.map((c) => c.values[0]), source: t.source, front: SM.app.activeTab === SM.app.tabOf(t),
      unsaved: SM.app.unsaved().tables.length, risk: SM.session.atRisk() }; })()''')
    check('... the table is the file\'s, in front, says where it came from, and is as its source has it (nothing to lose)',
          r, {'name': 'cars', 'rows': 3, 'cols': [['make', 'character'], ['mpg', 'numeric'], ['doors', 'numeric']], 'first': ['Saab', 31.5, 4], 'source': f'from {site}/data/cars.csv', 'front': True, 'unsaved': 0, 'risk': []})
    h = Site.seen.get('/data/cars.csv', {})
    await page.ev(f'fetch("{site}/control", {{ mode: "no-cors", credentials: "include" }}).then(() => 0, () => 0)')
    await asyncio.sleep(0.4)
    c = Site.seen.get('/control', {})
    check('the request carries no cookie and no referrer (a request of the browser\'s usual kind carries both, seen here too)',
          ('cookie' in h, 'referer' in h, 'smuitest=1' in c.get('cookie', ''), c.get('referer', '').startswith(BASE)), (False, False, True, True))
    check('... and says which site asks, as a browser does for a file of another site', h.get('origin'), BASE)
    await page.ev('document.cookie = "smuitest=; path=/; max-age=0"')

    # ---- what an address typed is read as ---------------------------------------------------------------------------------------
    READ = '''((list) => list.map((a) => { try { return SM.web.target(a).href; } catch (e) { return 'no: ' + e.message; } }))'''
    cases = [
        ('example.org/data.csv', 'https://example.org/data.csv'),
        ('  https://example.org/a.csv#part  ', 'https://example.org/a.csv'),
        ('HTTPS://Example.org/A.csv?x=1', 'https://example.org/A.csv?x=1'),
        ('http://example.org/a.csv', 'http://example.org/a.csv'),
        ('https://github.com/owner/repo/blob/main/data/a.csv', 'https://raw.githubusercontent.com/owner/repo/main/data/a.csv'),
        ('github.com/owner/repo/raw/v1.2/a%20b.csv', 'https://raw.githubusercontent.com/owner/repo/v1.2/a%20b.csv'),
        ('https://github.com/owner/repo', 'https://github.com/owner/repo'),
        ('https://gist.github.com/owner/blob/x', 'https://gist.github.com/owner/blob/x'),
        ('', 'no: Type or paste the address of a file.'),
        ('   ', 'no: Type or paste the address of a file.'),
        ('two words.csv', 'no: An address has no blanks in it.'),
        ('ftp://example.org/a.csv', 'no: A web address begins with https://'),
        ('javascript:alert(1)', 'no: A web address begins with https://'),
        ('data:text/csv,a', 'no: A web address begins with https://'),
        ('file:///etc/hosts', 'no: A web address begins with https://'),
        ('http://', 'no: That is not an address a browser can go to.'),
    ]
    check('an address as it is fetched: https:// put before a bare one, the part after # dropped, a file\'s page on GitHub read as the file, and what is no web address refused',
          await page.ev(f'{READ}({json.dumps([a for a, _ in cases])})'), [w for _, w in cases])

    # ---- the file's name --------------------------------------------------------------------------------------------------------
    NAME = '''(async (list) => { const out = []; for (const a of list) { try { const g = await SM.web.fetchFile(a); out.push([g.file.name, g.file.size, g.url]); } catch (e) { out.push('no: ' + e.message); } } return out; })'''
    got = await page.ev(f'{NAME}({json.dumps([site + p for p in ("/data/cars.csv", "/download?id=5", "/named", "/star", "/folders", "/hidden-name", "/moved.csv")])})')
    check('the name: the end of the address; an ending by what the site says the file is; the name the site gives it, in its two spellings; no folders and nothing a file\'s name cannot hold; a name the page is not shown is not used; after a redirect, the file\'s own',
          [g[0] if isinstance(g, list) else g for g in got], ['cars.csv', 'download.csv', 'named file.csv', 'räkor.csv', 'pass_wd_.csv', 'hidden-name.csv', 'cars.csv'])
    check('... each whole, under the address asked for', [g[1:] for g in got], [[len(CARS), site + p] for p in ('/data/cars.csv', '/download?id=5', '/named', '/star', '/folders', '/hidden-name', '/moved.csv')])

    # ---- what is said when it does not open ---------------------------------------------------------------------------------------
    await page.ev('SM.recent.clear()')
    n0 = await page.ev('SM.app.tables.length')
    FAILED = f'The file could not be fetched from {host}. Either the address is not right or cannot be reached, or the site does not let a web page read its files (most sites do not). In that case download the file with the browser, and open it from the disk.'
    PAGE = 'That address is a web page, not a data file. Look on the page for a link to the file itself (Download, or Raw), and use that link\'s address. A table that the page itself shows can be copied there and pasted here, or opened from the page saved as a file.'
    for label, address, says in (
            ('a site that does not let a page read its files', f'{site}/closed/cars.csv', FAILED),
            ('an address that cannot be reached', 'http://127.0.0.1:9/a.csv', FAILED),
            ('a web page, by what the site says it is', f'{site}/page', PAGE),
            ('a web page, by its first bytes, whatever the site says', f'{site}/sniff.csv', PAGE),
            ('no file at the address', f'{site}/gone.csv', f'There is no file at that address: {host} answers 404.'),
            ('a site in trouble', f'{site}/broken.csv', f'{host} answers 500 Internal Server Error, and no file.'),
            ('an empty answer', f'{site}/empty.csv', 'The address answers with an empty file.'),
            ('an address with blanks', 'two words.csv', 'An address has no blanks in it.'),
            ('another scheme', 'ftp://example.org/a.csv', 'A web address begins with https://')):
        r = await page.ev(f'__go({json.dumps(address)})')
        check(f'{label}: said in the dialog, which stays with the keyboard in its box; nothing opens',
              r, {'open': True, 'says': says, 'error': True, 'focus': True, 'tables': [], 'notebooks': [], 'toast': None})
    r = await page.ev(f'__go("{site}/bad.xlsx", {{ keep: true }})')
    check('a file that cannot be read: the dialog says the file and why, and stays',
          (r['open'], r['error'], r['says'].startswith('bad.xlsx: '), len(r['says']) > len('bad.xlsx: ') + 8, r['tables'], r['toast']), (True, True, True, True, [], None))
    # the same dialog, put right
    await page.ev(f'(() => {{ const d = document.querySelector(".sm-web-dialog"); d.querySelector(".sm-web-address").value = "{site}/table.tsv"; [...d.querySelectorAll(".sm-dialog-foot button")].find((b) => b.textContent === "Open").click(); }})()')
    ok = await until(page, f'!document.querySelector(".sm-web-dialog") && SM.app.tables.length === {n0 + 1}', 10)
    check('... the address put right in the same dialog opens the file', (ok, await page.ev('(() => { const t = SM.app.tables[SM.app.tables.length - 1]; return [t.name, t.nrows, t.columns.map((c) => c.name)]; })()')), (True, ['table', 1, ['a', 'b']]))
    await until(page, 'SM.recent.list().length === 1', 5)
    check('what did not open is not on the list of recent files; what did, is', await page.ev('__names()'), ['web: table.tsv'])

    # ---- a notebook; how much has come; Cancel --------------------------------------------------------------------------------------
    r = await page.ev(f'__go("{site}/notes.ipynb")')
    check('a notebook from a web address opens as one', (r['open'], r['tables'], r['notebooks']), (False, [], [['notes', 2]]))
    await page.ev('(() => { const nb = SM.notebook.notebooks[0]; nb.dirty = false; SM.notebook.close(SM.app, nb); })()')
    if H5:
        n = await page.ev('SM.app.tables.length')
        await page.ev(f'SM.web.open(SM.app, "{site}/data/sample.h5", {{ go: true }}); 0')
        two = await until(page, '[...document.querySelectorAll(".sm-dialog-head h2")].map((h) => h.textContent).join(" | ") === "Open from Web Address | Open HDF5: sample.h5"', 60)
        w = await page.ev('__web()')
        await page.ev('[...document.querySelectorAll(".sm-dialog-foot")].pop().querySelector(".primary").click()')
        done = await until(page, f'!document.querySelector(".sm-modal-back") && SM.app.tables.length > {n}', 60)
        src = await page.ev(f'[...new Set(SM.app.tables.slice({n}).map((t) => t.source))]')
        check('an HDF5 file from a web address: the Open HDF5 dialog opens over the other, which says that it is opening the file and has Open off; its tables say where they came from, both dialogs gone, nothing to lose',
              (two, w['says'], w['buttons'], done, src, await page.ev('SM.session.atRisk()')), (True, 'Opening sample.h5…', ['Cancel', 'Open * (off)'], True, [f'from {site}/data/sample.h5'], []))
    prog = await page.ev(f'''(async () => {{ const calls = []; const g = await SM.web.fetchFile("{site}/sized.csv", {{ progress: (n, of) => calls.push([n, of]) }});
      return {{ size: g.file.size, first: calls[0], last: calls[calls.length - 1], rising: calls.every((c, i) => !i || c[0] > calls[i - 1][0]) }}; }})()''')
    check('a file of a known length: how much has come, of how much, to the end', (prog['size'], prog['first'][1], prog['first'][0] < 40002, prog['last'], prog['rising']), (40002, 40002, True, [40002, 40002], True))
    await page.ev(f'window.__seen = []; SM.web.open(SM.app, "{site}/sized.csv", {{ go: true }}); window.__watch = setInterval(() => {{ const w = __web(); if (w) __seen.push(w.says + " | " + w.buttons.join(",")); }}, 30)')
    await until(page, '!document.querySelector(".sm-web-dialog")', 10)
    seen = await page.ev('clearInterval(__watch); [...new Set(__seen)]')
    check('the dialog opened with an address goes at once, says how much has come of how much, and has Open off meanwhile',
          ([s for s in seen if re.fullmatch(r'Fetching from 127\.0\.0\.1… \d+ kB of 40 kB \| Cancel,Open \* \(off\)', s)] != [], all('(off)' in s for s in seen if s.startswith('Fetching')), await page.ev('SM.app.tables[SM.app.tables.length - 1].nrows')), (True, True, 5000))
    n1 = await page.ev('SM.app.tables.length')
    Site.hung_up.clear()
    await page.ev(f'document.querySelectorAll(".sm-toast").forEach((t) => t.remove()); SM.web.open(SM.app, "{site}/slow.csv", {{ go: true }}); 0')
    coming = await until(page, '(() => { const w = __web(); return !!w && /^Fetching from 127\\.0\\.0\\.1… \\d+ kB$/.test(w.says); })()', 10)
    await click_on(page, '[...document.querySelectorAll(".sm-web-dialog .sm-dialog-foot button")].find((b) => b.textContent === "Cancel")')
    hung = await asyncio.get_event_loop().run_in_executor(None, Site.hung_up.wait, 5)
    await asyncio.sleep(0.5)
    check('a file still coming says how much has come; Cancel closes the dialog and stops the fetch (the site sees its reader go), and nothing opens or is said',
          (coming, await page.ev('!!document.querySelector(".sm-web-dialog")'), hung, await page.ev('SM.app.tables.length') - n1, await page.ev('__toast()')), (True, False, True, 0, None))

    # ---- the (i) ------------------------------------------------------------------------------------------------------------------
    await page.ev('SM.web.open(SM.app); 0')
    await click_on(page, 'document.querySelector(".sm-web-dialog .sm-dialog-head .info-btn")')
    check('the dialog\'s (i) opens Open from Web Address', await page.ev('__panel()'), ['File', 'Open from Web Address', ['The address', 'When it does not open', 'What the site sees']])
    await page.ev('KvotInfo.close(); [...document.querySelectorAll(".sm-web-dialog .sm-dialog-foot button")].find((b) => b.textContent === "Cancel").click()')
    audit = json.loads(await page.ev('JSON.stringify(KvotInfo.audit())'))
    check('every (i) has its topic, and every Read more a place in Help', (audit['noTopic'], audit['brokenMore']), ([], []))
    check('no script errors (the web address)', page.errors, [])


async def recent(page, site):
    """The files opened lately."""
    for t in await page.ev('SM.app.tables.map((t) => t.id)'):
        await page.ev(f'SM.app.closeTable(SM.app.tables.find((t) => t.id === "{t}"))')
    await page.ev('SM.recent.clear()')
    check('with nothing opened lately Home has no list, and File > Open Recent is off',
          (await page.ev('__box()'), await page.ev('__recentMenu()'), await page.ev('[...SM.app.homeEl.children].map((e) => e.className || e.tagName).slice(2, 6)')),
          (None, {'off': True, 'sub': ['(nothing opened lately) (off)']}, ['sm-homebtns', 'sm-ob-note', 'sm-kept', 'H3']))

    # ---- web addresses ---------------------------------------------------------------------------------------------------------
    for p in ('/data/cars.csv', '/download?id=5', '/named'):
        await page.ev(f'__go("{site}{p}")')
    await until(page, 'SM.recent.list().length === 3', 5)
    await page.ev('SM.app.showTab(SM.app.homeTab)')
    box = await page.ev('__box()')
    check('Home lists what was opened, the latest first, each by its name and its site, with Open and Forget',
          (box['heading'], box['label'], box['info'], box['rows']),
          ('Recent files', 'Recent files', True, [['named file.csv · 127.0.0.1', 'Open Forget', 'web'], ['download.csv · 127.0.0.1', 'Open Forget', 'web'], ['cars.csv · 127.0.0.1', 'Open Forget', 'web']]))
    check('... by when, and the buttons say whose they are to a screen reader', ([bool(re.fullmatch(r'Today \d\d:\d\d', w)) for w in box['when']], box['aria']), ([True, True, True], ['Open named file.csv again', 'Take named file.csv off the list']))
    check('... between the buttons\' note and the work kept', await page.ev('[...SM.app.homeEl.children].map((e) => e.className || e.tagName).slice(2, 7)'), ['sm-homebtns', 'sm-ob-note', 'sm-recent', 'sm-kept', 'H3'])
    check('File > Open Recent has the same, and Clear Recent Files', await page.ev('__recentMenu()'),
          {'off': False, 'sub': ['named file.csv · 127.0.0.1', 'download.csv · 127.0.0.1', 'cars.csv · 127.0.0.1', '-', 'Clear Recent Files']})
    rec = await page.ev('__rdb().then((l) => l.sort((a, b) => a.when - b.when).map((e) => [Object.keys(e).sort().join(","), e.kind, e.name, e.url]))')
    check('in the database: the name, the address, when; nothing of the file', rec, [['id,kind,name,url,when', 'web', n, site + p] for n, p in (('cars.csv', '/data/cars.csv'), ('download.csv', '/download?id=5'), ('named file.csv', '/named'))])
    await shot(page, 'open-02-recent.png')
    n = await page.ev('SM.app.tables.length')
    await click_on(page, '[...SM.app.homeEl.querySelectorAll(".sm-recent .sm-keptlist li")][2].querySelector("button")')
    ok = await until(page, f'SM.app.tables.length === {n + 1} && !document.querySelector(".sm-web-dialog")', 10)
    await until(page, 'SM.recent.list()[0].name === "cars.csv"', 5)
    check('Open fetches it again; what was listed already goes to the top, and is listed once',
          (ok, await page.ev('SM.app.tables[SM.app.tables.length - 1].source'), await page.ev('__names()'), len(await page.ev('__rdb()'))), (True, f'from {site}/data/cars.csv', ['web: cars.csv', 'web: named file.csv', 'web: download.csv'], 3))
    await page.ev('(() => { const i = SM.app.menuItems("File").find((x) => x.label === "Open Recent"); i.submenu()[2].action(SM.app); })()')
    ok = await until(page, f'SM.app.tables.length === {n + 2} && !document.querySelector(".sm-web-dialog")', 10)
    await until(page, 'SM.recent.list()[0].name === "download.csv"', 5)
    check('... and so does the menu\'s line', (ok, await page.ev('__names()')), (True, ['web: download.csv', 'web: cars.csv', 'web: named file.csv']))
    # an address that has no file any more: said in the dialog, and the line stays
    await page.ev(f'SM.recent.add({{ kind: "web", name: "gone.csv", url: "{site}/gone.csv" }})')
    await page.ev('SM.recent.reopen(SM.recent.list()[0].id).catch(() => 0)')
    await until(page, '(() => { const w = __web(); return !!w && w.error; })()', 10)
    w = await page.ev('__web()')
    await page.ev('[...document.querySelectorAll(".sm-web-dialog .sm-dialog-foot button")].find((b) => b.textContent === "Cancel").click()')
    check('an address that has no file any more: said in the dialog, with the address in its box to put right; the line stays',
          (w['address'], w['says'], w['error'], (await page.ev('__names()'))[0]), (f'{site}/gone.csv', 'There is no file at that address: 127.0.0.1 answers 404.', True, 'web: gone.csv'))

    # ---- a file from the disk, by its handle ------------------------------------------------------------------------------------------
    await page.ev('SM.recent.clear()')
    r = await page.ev('''(async () => { window.__h = await __opfs('weights.csv', 'kg\\n1\\n2\\n'); const n = SM.app.tables.length;
      const res = await SM.app.openFiles([await __h.getFile()], { handles: [__h] }); await __settle();
      return { res, added: SM.app.tables.length - n, rows: SM.app.tables[SM.app.tables.length - 1].nrows, risk: SM.session.atRisk(), names: __names(), box: __box().rows, menu: __recentMenu().sub[0],
        rec: (await __rdb()).map((e) => [Object.keys(e).sort().join(','), Object.prototype.toString.call(e.handle).slice(8, -1), e.name]) }; })()''')
    check('a file opened with the browser\'s handle to it is listed as a file on this computer; the handle is kept, and nothing of the file',
          r, {'res': [{'name': 'weights.csv', 'ok': True}], 'added': 1, 'rows': 2, 'risk': [], 'names': ['file: weights.csv'], 'box': [['weights.csv · a file on this computer', 'Open Forget', 'file']],
              'menu': 'weights.csv · a file on this computer', 'rec': [['handle,id,kind,name,when', 'FileSystemFileHandle', 'weights.csv']]})
    r = await page.ev('''(async () => { await __opfs('weights.csv', 'kg\\n1\\n2\\n3\\n4\\n'); const n = SM.app.tables.length;
      await SM.recent.reopen(SM.recent.list()[0].id); await __settle();
      return { added: SM.app.tables.length - n, rows: SM.app.tables[SM.app.tables.length - 1].nrows, names: __names(), db: (await __rdb()).length }; })()''')
    check('opened again it is read as it is on the disk then, and stays one line', r, {'added': 1, 'rows': 4, 'names': ['file: weights.csv'], 'db': 1})
    r = await page.ev('''(async () => { const P = FileSystemFileHandle.prototype, q = P.queryPermission, a = P.requestPermission, out = {}, asked = [];
      let answer = 'granted';
      P.queryPermission = async function (o) { asked.push('query ' + o.mode); return 'prompt'; };
      P.requestPermission = async function (o) { asked.push('request ' + o.mode); return answer; };
      try {
        let n = SM.app.tables.length;
        await SM.recent.reopen(SM.recent.list()[0].id); await __settle();
        out.granted = [asked.splice(0), SM.app.tables.length - n];
        answer = 'denied'; n = SM.app.tables.length; document.querySelectorAll('.sm-toast').forEach((t) => t.remove());
        await press(); await __settle(100, __toast);
        out.denied = [asked.splice(0), SM.app.tables.length - n, __toast(), __names()];
      } finally { P.queryPermission = q; P.requestPermission = a; }
      return out;
      async function press() { SM.app.showTab(SM.app.homeTab); await __settle(100); SM.app.homeEl.querySelector('.sm-recent .sm-keptlist li button').click(); } })()''')
    check('a browser that wants to be asked is asked, for reading; let, the file opens', r['granted'], [['query read', 'request read'], 1])
    check('... not let, nothing opens, it is said, and the line stays', r['denied'], [['query read', 'request read'], 0, ['weights.csv: the browser was not let read it', True], ['file: weights.csv']])
    r = await page.ev('''(async () => { await __rm('weights.csv'); const n = SM.app.tables.length; document.querySelectorAll('.sm-toast').forEach((t) => t.remove());
      SM.app.homeEl.querySelector('.sm-recent .sm-keptlist li button').click(); await __settle(100, __toast);
      return { added: SM.app.tables.length - n, toast: __toast(), names: __names(), db: (await __rdb()).length, box: __box() }; })()''')
    check('a file that is gone from its place: said, with the way to it, and it goes off the list',
          r, {'added': 0, 'toast': ['weights.csv is not where it was, and is off the list. File > Open finds it where it is.', True], 'names': [], 'db': 0, 'box': None})

    # the file dialog (a stand-in for the browser's own, which a test cannot press in)
    r = await page.ev('''(async () => { const out = {}; const a = await __opfs('one.csv', 'x\\n1\\n'), b = await __opfs('two.csv', 'y\\n1\\n2\\n');
      const real = window.showOpenFilePicker; let asked = []; let inputs = 0;
      const input = SM.app.fileInput, click = input.click; input.click = () => { inputs++; };
      try {
        window.showOpenFilePicker = async (o) => { asked.push(o); return [a, b]; };
        let n = SM.app.tables.length;
        const res = await SM.app.chooseFiles(); await __settle();
        const o = asked[0];
        out.picked = { res, added: SM.app.tables.slice(n).map((t) => [t.name, t.nrows]), names: __names(), multiple: o.multiple, types: o.types.length, endings: Object.values(o.types[0].accept)[0], kinds: Object.keys(o.types[0].accept), inputs };
        // the same file again: one line
        window.showOpenFilePicker = async () => [a];
        await SM.app.chooseFiles(); await __settle();
        out.again = [__names(), (await __rdb()).length];
        // ... and so does one opened again from the list
        await SM.recent.reopen(SM.recent.list()[1].id); await __settle();
        out.fromList = [__names(), (await __rdb()).length];
        // by the menu's item
        asked = []; window.showOpenFilePicker = async (o) => { asked.push(o); const e = new Error('closed'); e.name = 'AbortError'; throw e; };
        n = SM.app.tables.length; document.querySelectorAll('.sm-toast').forEach((t) => t.remove());
        const got = await SM.app.menuItems('File').find((i) => i.label === 'Open…').action(SM.app); await __settle(100);
        out.closed = [asked.length, got, SM.app.tables.length - n, __toast(), inputs];
        // a browser that refuses its dialog here: the plain file field
        window.showOpenFilePicker = async () => { const e = new Error('no'); e.name = 'SecurityError'; throw e; };
        await SM.app.chooseFiles();
        out.refused = inputs;
      } finally { window.showOpenFilePicker = real; input.click = click; }
      return out; })()''')
    check('File > Open asks the browser for files with their handles: several at once, by the endings the page reads; each is opened and listed',
          (r['picked']['res'], r['picked']['added'], r['picked']['names'], r['picked']['multiple'], r['picked']['types'], r['picked']['kinds'], r['picked']['inputs']),
          ([{'name': 'one.csv', 'ok': True}, {'name': 'two.csv', 'ok': True}], [['one', 1], ['two', 2]], ['file: two.csv', 'file: one.csv'], True, 1, ['application/octet-stream'], 0))
    ends = r['picked']['endings']
    check('... the endings: 33, each a full stop and letters or digits, with the tables\', the notebooks\' and the scripts\' among them',
          (len(ends), len(set(ends)), all(re.fullmatch(r'\.[a-z0-9]+', e) for e in ends), [e for e in ('.csv', '.xlsx', '.xls', '.ods', '.json', '.sav', '.dta', '.sas7bdat', '.jmp', '.parquet', '.h5', '.nc', '.mat', '.ipynb', '.py', '.jsl') if e not in ends]), (33, 33, True, []))
    check('a file opened again is one line, at the top', r['again'], [['file: one.csv', 'file: two.csv'], 2])
    check('... and so is one opened again from the list', r['fromList'], [['file: two.csv', 'file: one.csv'], 2])
    check('the browser\'s dialog closed with nothing chosen: nothing opens, nothing is said, and the plain file field is not used', r['closed'], [1, None, 0, None, 0])
    check('a browser that refuses its dialog: the plain file field', r['refused'], 1)
    r = await page.ev('''(async () => { const real = window.showOpenFilePicker; let asked = 0; window.showOpenFilePicker = async () => { asked++; const e = new Error('closed'); e.name = 'AbortError'; throw e; }; window.__asked = () => asked; window.__real = real; })()''')
    await page.ev('SM.app.showTab(SM.app.homeTab)')
    await click_on(page, '[...SM.app.homeEl.querySelectorAll(".sm-homebtns button")].find((b) => b.textContent === "Open a file…")')
    check('Home\'s Open a file… asks the same way', await page.ev('(() => { const n = __asked(); window.showOpenFilePicker = __real; return n; })()'), 1)

    # a drop
    r = await page.ev('''(async () => { const out = {}; const h = await __opfs('dropped.csv', 'z\\n7\\n'), other = await __opfs('other.csv', 'q\\n1\\n'); const f = await h.getFile();
      // (a folder called as the file is)
      const dir = await (await (await navigator.storage.getDirectory()).getDirectoryHandle('sub', { create: true })).getDirectoryHandle('dropped.csv', { create: true });
      const item = (get) => ({ kind: 'file', getAsFileSystemHandle: get });
      const hs = async (items, files) => { const p = SM.app._dropHandles({ items }, files); return p ? (await p).map((x) => (x ? x.name : null)) : 'none asked'; };
      out.handle = await hs([{ kind: 'string' }, item(async () => h)], [f]);
      out.otherName = await hs([item(async () => other)], [f]);
      out.folder = await hs([item(async () => dir)], [f]);
      out.fails = await hs([item(async () => { throw new Error('no'); })], [f]);
      out.throws = await hs([item(() => { throw new Error('no'); })], [f]);
      out.without = await hs([{ kind: 'file' }], [f]);
      // the drop itself, as the page gets it
      const n = SM.app.tables.length;
      const ev = new Event('drop', { bubbles: true, cancelable: true });
      Object.defineProperty(ev, 'dataTransfer', { value: { types: ['Files'], files: [f], items: [item(async () => h)] } });
      SM.app.host.dispatchEvent(ev); await __settle(100, () => SM.app.tables.length > n && /dropped/.test(__names()[0]));
      out.dropped = [ev.defaultPrevented, SM.app.tables.slice(n).map((t) => [t.name, t.nrows]), __names()[0]];
      // a file with no handle (a browser that has none): opened, not listed
      const m = __names().length;
      await SM.app.openFiles([new File(['w\\n1\\n'], 'plain.csv')]); await __settle();
      out.plain = [SM.app.tables[SM.app.tables.length - 1].name, __names().length - m];
      return out; })()''')
    check('a dropped file\'s handle is taken where the browser has one, and only where it is that file\'s: not another file\'s, not a folder\'s, not where asking fails',
          (r['handle'], r['otherName'], r['folder'], r['fails'], r['throws'], r['without']), (['dropped.csv'], [None], [None], [None], [None], 'none asked'))
    check('a file dropped on the page opens and is listed', r['dropped'], [True, [['dropped', 1]], 'file: dropped.csv'])
    check('a file that comes with no handle opens, and is not listed', r['plain'], ['plain', 0])

    # ---- a statsmodels dataset -----------------------------------------------------------------------------------------------------
    check('the engine starts', await wait_engine(page), 'ready')
    r = await page.ev('''(async () => { const list = await SM.engine.call('datasets.list', {}); const d = list[0]; const n = SM.app.tables.length;
      const t = await SM.app.openDataset(d.name); await __settle();
      const out = { key: d.name, name: t.name, top: __names()[0], row: __box().rows[0], risk: SM.session.atRisk(), rec: (await __rdb()).filter((e) => e.kind === 'dataset').map((e) => [Object.keys(e).sort().join(','), e.key]) };
      document.querySelectorAll('.sm-toast').forEach((x) => x.remove());
      const p = SM.recent.reopen(SM.recent.list()[0].id); out.toast = __toast(); await p; await __settle();
      out.again = [SM.app.tables.length - n, SM.app.tables[SM.app.tables.length - 1].name === `${t.name} 2`, __names().filter((x) => x.startsWith('dataset')).length];
      return out; })()''', timeout=240)
    check('a statsmodels dataset is listed as one, by its key in statsmodels',
          (r['top'], r['row'], r['risk'], r['rec']), (f'dataset: {r["name"]}', [f'{r["name"]} · a statsmodels dataset', 'Open Forget', 'dataset'], [], [['id,key,kind,name,when', r['key']]]))
    check('... and opened again it is loaded again, said meanwhile, under a name of its own, and stays one line', (r['toast'], r['again']), ([f'Loading {r["name"]} from statsmodels…', False], [2, True, 1]))
    n = await page.ev('SM.app.tables.length')
    await page.ev('SM.app.datasetsDialog(); 0')
    await until(page, '!!document.querySelector(".sm-dsitem")', 30)
    await click_on(page, 'document.querySelectorAll(".sm-dsitem")[1]')
    ok = await until(page, f'SM.app.tables.length === {n + 1}', 60)
    await page.ev('__settle(100)')
    check('one chosen in the statsmodels Datasets dialog is listed too, at the top', (ok, await page.ev('(() => { const e = SM.recent.list()[0]; return [e.kind, e.name === SM.app.tables[SM.app.tables.length - 1].name]; })()')), (True, ['dataset', True]))

    # ---- ten at most; a name is text; Forget; Clear; another tab ----------------------------------------------------------------------
    await page.ev('SM.recent.clear()')
    r = await page.ev('''(async () => { const got = []; for (let i = 1; i <= 12; i++) got.push(await SM.recent.add({ kind: 'web', name: `f${i}.csv`, url: `https://example.org/f${i}.csv` }));
      return { got: got.every((x) => x === true), names: SM.recent.list().map((e) => e.name), db: (await __rdb()).map((e) => e.name).sort(), max: SM.recent.MAX, rows: __box().rows.length, menu: __recentMenu().sub.length,
        where: __box().rows[0][0] }; })()''')
    ten = [f'f{i}.csv' for i in range(12, 2, -1)]
    check('of twelve the ten opened last are listed, the latest first, and the database has no more',
          r, {'got': True, 'names': ten, 'db': sorted(ten), 'max': 10, 'rows': 10, 'menu': 12, 'where': 'f12.csv · example.org'})
    r = await page.ev('''(async () => { const out = {};
      out.bad = [await SM.recent.add(null), await SM.recent.add({ kind: 'web', name: 'x' }), await SM.recent.add({ kind: 'file', name: 'x' }), await SM.recent.add({ kind: 'web', name: '', url: 'https://example.org/' }), await SM.recent.add({ kind: 'other', name: 'x', url: 'y' })];
      out.same = SM.recent.list().length;
      await SM.recent.add({ kind: 'web', name: '<img src=x onerror="window.__x=1">.csv', url: 'https://example.org/<b>' }); await __settle();
      const b = SM.app.homeEl.querySelector('.sm-recent');
      out.text = [b.querySelector('.sm-kept-what').textContent, b.querySelectorAll('img, b').length, typeof window.__x, SM.recent.list().length];
      return out; })()''')
    check('what is no entry is not listed', (r['bad'], r['same']), ([False, False, False, False, False], 10))
    check('a name is text on Home: no picture is made of it, nothing of it runs', r['text'], ['<img src=x onerror="window.__x=1">.csv · example.org', 0, 'undefined', 10])
    await page.ev('SM.app.showTab(SM.app.homeTab)')
    await click_on(page, '[...SM.app.homeEl.querySelectorAll(".sm-recent .sm-keptlist li")][1].querySelectorAll("button")[1]')
    await until(page, 'SM.recent.list().length === 9', 5)
    r = await page.ev('(async () => ({ names: SM.recent.list().map((e) => e.name).slice(0, 3), db: (await __rdb()).length, focus: (() => { const a = document.activeElement, li = a && a.closest ? a.closest("li") : null; return li ? [a.textContent, [...li.parentElement.children].indexOf(li)] : null; })() }))()')
    check('Forget takes a line off the list and out of the database, the keyboard going on from the line that stands in its place',
          r, {'names': ['<img src=x onerror="window.__x=1">.csv', 'f11.csv', 'f10.csv'], 'db': 9, 'focus': ['Forget', 1]})
    # what another tab of the page left in the database, and what is no entry there
    r = await page.ev('''(async () => { const now = Date.now();
      await __rput([{ id: 'tab-b', kind: 'web', name: 'from-another-tab.csv', url: 'https://example.org/b.csv', when: now + 5000 },
        { id: 'junk-1', kind: 'web', name: 'no address', when: now + 6000 }, { id: 'junk-2', kind: 'file', name: 'no handle', handle: { name: 'x' }, when: now + 7000 }, { id: 'junk-3', kind: 'dataset', name: 5, key: 'k', when: now + 8000 }]);
      Object.defineProperty(document, 'visibilityState', { get: () => 'visible', configurable: true });
      document.dispatchEvent(new Event('visibilitychange')); await __settle(100, () => /another/.test(__names()[0]));
      return SM.recent.list().map((e) => e.name).slice(0, 2); })()''')
    check('seen again, the page lists what another tab opened meanwhile; a record that is no entry is left out', r, ['from-another-tab.csv', '<img src=x onerror="window.__x=1">.csv'])
    await page.ev('(() => { const i = SM.app.menuItems("File").find((x) => x.label === "Open Recent"); const s = i.submenu(); s[s.length - 1].action(SM.app); })()')
    await page.ev('__settle(100)')
    check('Clear Recent Files empties the list and the database: no list on Home, Open Recent off',
          (await page.ev('__names()'), await page.ev('__rdb()'), await page.ev('__box()'), await page.ev('__recentMenu()')), ([], [], None, {'off': True, 'sub': ['(nothing opened lately) (off)']}))

    # ---- the (i); kept with the work of a visit ------------------------------------------------------------------------------------------
    await page.ev(f'SM.recent.add({{ kind: "web", name: "cars.csv", url: "{site}/data/cars.csv" }})')
    await page.ev('SM.app.showTab(SM.app.homeTab)')
    await click_on(page, 'SM.app.homeEl.querySelector(".sm-recent .info-btn")')
    check('the list\'s (i) opens Recent files', await page.ev('__panel()'), ['Home', 'Recent files', ['What is listed', 'Where the list is']])
    await page.ev('KvotInfo.close()')
    await page.close()
    page = await fresh()
    await until(page, 'SM.recent.list().length === 1', 5)
    check('the next visit has the list', (await page.ev('__names()'), (await page.ev('__box()'))['rows']), (['web: cars.csv'], [['cars.csv · 127.0.0.1', 'Open Forget', 'web']]))
    r = await page.ev('''(async () => { const h = await __opfs('kept.csv', 'k\\n1\\n2\\n3\\n'); await SM.app.openFiles([await h.getFile()], { handles: [h] }); await __settle(); return __names(); })()''')
    await page.close()
    page = await fresh()
    await until(page, 'SM.recent.list().length === 2', 5)
    r2 = await page.ev('''(async () => { const n = SM.app.tables.length; await SM.recent.reopen(SM.recent.list()[0].id); await __settle(); const t = SM.app.tables[SM.app.tables.length - 1]; return [SM.app.tables.length - n, t.name, t.nrows]; })()''')
    check('... a file\'s handle with it: the file opens from the list in a later visit', (r, r2), (['file: kept.csv', 'web: cars.csv'], [1, 'kept', 3]))
    await page.ev('SM.app.showTab(SM.app.homeTab)')
    await click_on(page, 'SM.app.homeEl.querySelector(".sm-kept-keep input")')
    await until(page, 'SM.session.state === "off"', 5)
    await until(page, '__rdb().then((list) => !list.length)')
    r = await page.ev('''(async () => { const out = { keeps: SM.recent.keeps(), names: __names(), db: await __rdb(), box: __box(), menu: __recentMenu() };
      out.add = await SM.recent.add({ kind: 'web', name: 'a.csv', url: 'https://example.org/a.csv' });
      const h = await __opfs('kept.csv', 'k\\n1\\n'); await SM.app.openFiles([await h.getFile()], { handles: [h] }); await __settle();
      out.after = [__names(), (await __rdb()).length];
      let asked = 0, inputs = 0; const real = window.showOpenFilePicker; window.showOpenFilePicker = async () => { asked++; return []; };
      const input = SM.app.fileInput, click = input.click; input.click = () => { inputs++; };
      try { await SM.app.chooseFiles(); } finally { window.showOpenFilePicker = real; input.click = click; }
      out.picker = [asked, inputs];
      out.drop = SM.app._dropHandles({ items: [{ kind: 'file', getAsFileSystemHandle: async () => h }] }, [await h.getFile()]);
      return out; })()''')
    check('Keep my work in this browser, unticked: the list is forgotten, in the database too, with no list on Home and Open Recent off',
          (r['keeps'], r['names'], r['db'], r['box'], r['menu']), (False, [], [], None, {'off': True, 'sub': ['(nothing opened lately) (off)']}))
    check('... and nothing is listed from then on: File > Open is the plain file field, and no handle is asked for', (r['add'], r['after'], r['picker'], r['drop']), (False, [[], 0], [0, 1], None))
    await page.ev('SM.app.showTab(SM.app.homeTab)')
    await click_on(page, 'SM.app.homeEl.querySelector(".sm-kept-keep input")')
    await until(page, 'SM.session.state === "on"', 5)
    r = await page.ev(f'(async () => {{ const a = [SM.recent.keeps(), __names()]; await __go("{site}/data/cars.csv"); await __settle(); return [a, __names()]; }})()')
    check('ticked again, files are listed again, from an empty list', r, [[True, []], ['web: cars.csv']])
    check('no script errors, nothing on the console (recent files)', (page.errors, page.console), ([], []))
    await page.close()


async def examples(page):
    """The filter over Home's example cards."""
    await page.ev('SM.app.showTab(SM.app.homeTab)')
    cards = await page.ev('Object.values(SM.io.EXAMPLES).map((v) => [v.label, v.about])')
    texts = [(label, fold(f'{label} {about}')) for label, about in cards]

    def want(query):
        words = fold(query).split()
        return [label for label, text in texts if all(w in text for w in words)]

    c = await page.ev('__cards()')
    check('Home has every example as a card under a filter that is empty: all are shown, nothing is said', (c['n'], c['shown'], c['value'], c['said'], c['none']), (len(cards), [x[0] for x in cards], '', '', False))
    check('the filter is a search field with a name for a screen reader, the count a status, and it has its (i)',
          await page.ev('''(() => { const f = SM.app.homeEl.querySelector('.sm-exfilter'), s = SM.app.homeEl.querySelector('.sm-exsaid'); return [f.type, f.getAttribute('aria-label'), f.placeholder, s.getAttribute('role'), !!SM.app.homeEl.querySelector('.sm-exbar .kvot-info-slot[data-info-key="home:examples"] .info-btn')]; })()'''),
          ['search', 'Filter the examples', 'Filter the examples', 'status', True])
    # typed with the keyboard
    await click_on(page, 'SM.app.homeEl.querySelector(".sm-exfilter")')
    await page.call('Input.insertText', {'text': 'logistic'}, session=page.sid)
    await asyncio.sleep(0.2)
    c = await page.ev('__cards()')
    w = want('logistic')
    check('a word typed leaves the cards that have it, in the name or in the line, and says how many of how many',
          (0 < len(w) < len(cards), c['shown'], c['said'], c['none'], c['focus']), (True, w, f'{len(w)} of {len(cards)}', False, True))
    await shot(page, 'open-03-filter.png')
    # (three words of one card's line, the last first)
    long = next(ws for ws in ([w for w in dict.fromkeys(re.findall(r'[a-z]{5,}', text))] for _, text in texts) if len(ws) >= 3)
    for q, what in (('LOGISTIC', 'capitals make no difference'), ('lógistiç', 'nor accents'), ('  logistic  ', 'nor blanks around it'), ('regr', 'part of a word is enough'),
                    ('time series', 'two words: both must be in the card'), ('series time', '... in any order'), (' '.join(reversed(long[:3])), 'three words'), (cards[3][0], 'a card\'s whole name finds it')):
        c = await page.ev(f'__filter({json.dumps(q)})')
        w = want(q)
        check(f'the filter: {what} ({q.strip()}: {len(w)})', (len(w) > 0, c['shown'], c['said']), (True, w, f'{len(w)} of {len(cards)}'))
    both = want('time series')
    check('... two words leave fewer cards than either alone, or as many', (len(both) <= min(len(want('time')), len(want('series'))), want('series time')), (True, both))
    c = await page.ev('__filter("zzzz")')
    check('nothing has it: no card, and said so', (c['shown'], c['said'], c['none']), ([], f'None of the {len(cards)} examples has that', True))
    check('... a card that is not shown cannot be reached by the keyboard', await page.ev('[...SM.app.homeEl.querySelectorAll(".sm-exitem")].filter((b) => getComputedStyle(b).display !== "none").length'), 0)
    # Home drawn again while typing
    await click_on(page, 'SM.app.homeEl.querySelector(".sm-exfilter")')
    r = await page.ev('''(() => { const f = SM.app.homeEl.querySelector('.sm-exfilter'); f.value = 'logistic'; f.dispatchEvent(new Event('input', { bubbles: true })); f.focus(); f.setSelectionRange(3, 5);
      SM.app._renderHome(); const g = SM.app.homeEl.querySelector('.sm-exfilter'); const c = __cards();
      return { anew: g !== f, value: c.value, focus: c.focus, caret: c.caret, shown: c.shown.length, said: c.said }; })()''')
    w = want('logistic')
    check('Home drawn again while the filter is typed in: what was typed stays, with the keyboard and its place in the text', r, {'anew': True, 'value': 'logistic', 'focus': True, 'caret': [3, 5], 'shown': len(w), 'said': f'{len(w)} of {len(cards)}'})
    r = await page.ev('''(() => { document.activeElement.blur(); SM.app._renderHome(); return [document.activeElement === SM.app.homeEl.querySelector('.sm-exfilter'), __cards().value]; })()''')
    check('... and where the keyboard was elsewhere it is not taken', r, [False, 'logistic'])
    # a card opens its example; back on Home the filter is as it was
    n = await page.ev('SM.app.tables.length')
    await click_on(page, '[...SM.app.homeEl.querySelectorAll(".sm-exitem")].find((b) => !b.hidden)')
    await until(page, f'SM.app.tables.length === {n + 1}', 5)
    name = await page.ev('SM.app.tables[SM.app.tables.length - 1].name')
    await page.ev('SM.app.showTab(SM.app.homeTab)')
    c = await page.ev('__cards()')
    check('a card left by the filter opens its example, and back on Home the filter is as it was', (bool(name), c['value'], c['shown']), (True, 'logistic', w))
    # Escape
    await click_on(page, 'SM.app.homeEl.querySelector(".sm-exfilter")')
    await page.key('Escape', code='Escape')
    await asyncio.sleep(0.2)
    c = await page.ev('__cards()')
    check('Escape empties the filter: every card again, nothing said, the keyboard still in the box', (c['value'], len(c['shown']), c['said'], c['focus']), ('', len(cards), '', True))
    await click_on(page, 'SM.app.homeEl.querySelector(".sm-exbar .info-btn")')
    check('the filter\'s (i) opens Examples', await page.ev('__panel()'), ['Home', 'Examples', ['The filter']])
    await page.ev('KvotInfo.close()')
    check('no script errors, nothing on the console (the examples)', (page.errors, page.console), ([], []))


async def phone(site):
    page = await open_page(BASE + '/smui.html', width=390, height=844, dark=True)
    await page.call('Emulation.setDeviceMetricsOverride', {'width': 390, 'height': 844, 'deviceScaleFactor': 2, 'mobile': True}, session=page.sid)
    await started(page)
    await page.ev('''(async () => { await SM.recent.clear(); await SM.recent.add({ kind: 'web', name: 'a-file-with-quite-a-long-name-to-wrap-on-a-phone.csv', url: 'https://data.example.org/a.csv' });
      await SM.recent.add({ kind: 'dataset', name: 'Longley', key: 'longley' }); SM.app.showTab(SM.app.homeTab); await __settle(); })()''')
    r = await page.ev('''(() => { const b = SM.app.homeEl.querySelector('.sm-recent'), box = b.getBoundingClientRect();
      const lum = (c) => { const m = c.match(/[\\d.]+/g).map(Number).slice(0, 3).map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }); return 0.2126 * m[0] + 0.7152 * m[1] + 0.0722 * m[2]; };
      const bg = (e) => { for (; e; e = e.parentElement) { const c = getComputedStyle(e).backgroundColor; if (c && !/rgba\\(.*, 0\\)|transparent/.test(c)) return c; } return 'rgb(255,255,255)'; };
      const contrast = (e) => { const a = lum(getComputedStyle(e).color), z = lum(bg(e)); return Math.round(((Math.max(a, z) + 0.05) / (Math.min(a, z) + 0.05)) * 10) / 10; };
      const within = (list) => list.every((e) => { const q = e.getBoundingClientRect(); return q.width > 0 && q.left >= 0 && q.right <= innerWidth + 0.5; });
      const f = SM.app.homeEl.querySelector('.sm-exfilter'), said = SM.app.homeEl.querySelector('.sm-exsaid');
      f.value = 'zzzz'; f.dispatchEvent(new Event('input', { bubbles: true }));
      const out = { rows: b.querySelectorAll('.sm-keptlist li').length, wide: document.documentElement.scrollWidth <= innerWidth && box.right <= innerWidth + 0.5,
        inside: within([...b.querySelectorAll('button, .sm-kept-when, .sm-kept-what, h3')]),
        low: [...b.querySelectorAll('.sm-kept-when, .sm-kept-what, .sm-kept-what strong, h3, .sm-kept-btns button')].map((e) => contrast(e)).filter((c) => c < 4.5),
        press: [...b.querySelectorAll('.sm-kept-btns button')].every((x) => x.getBoundingClientRect().height >= 24),
        filter: [parseFloat(getComputedStyle(f).fontSize) >= 16, within([f, said]), contrast(said) >= 4.5, contrast(f) >= 4.5], theme: document.documentElement.dataset.theme };
      f.value = ''; f.dispatchEvent(new Event('input', { bubbles: true }));
      return out; })()''')
    check('a phone in the dark theme: the list within the screen, its buttons large enough to press, every text of it clear of its ground (4.5 to 1); the filter in letters a phone does not zoom in on, it and its note within the screen and clear',
          r, {'rows': 2, 'wide': True, 'inside': True, 'low': [], 'press': True, 'filter': [True, True, True, True], 'theme': 'dark'})
    r = await page.ev(f'''(async () => {{ const o = await __go("{site}/gone.csv", {{ keep: true }}); const d = document.querySelector('.sm-web-dialog'), q = d.getBoundingClientRect(), i = d.querySelector('.sm-web-address'), s = d.querySelector('.sm-web-says');
      const lum = (c) => {{ const m = c.match(/[\\d.]+/g).map(Number).slice(0, 3).map((v) => {{ v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }}); return 0.2126 * m[0] + 0.7152 * m[1] + 0.0722 * m[2]; }};
      const bg = (e) => {{ for (; e; e = e.parentElement) {{ const c = getComputedStyle(e).backgroundColor; if (c && !/rgba\\(.*, 0\\)|transparent/.test(c)) return c; }} return 'rgb(255,255,255)'; }};
      const a = lum(getComputedStyle(s).color), z = lum(bg(s));
      const out = {{ within: q.left >= 0 && q.right <= innerWidth + 0.5 && q.bottom <= innerHeight + 0.5, field: [parseFloat(getComputedStyle(i).fontSize) >= 16, i.getBoundingClientRect().right <= q.right], says: o.says, clear: (Math.max(a, z) + 0.05) / (Math.min(a, z) + 0.05) >= 4.5,
        buttons: [...d.querySelectorAll('.sm-dialog-foot button')].every((b) => {{ const r = b.getBoundingClientRect(); return r.height >= 24 && r.right <= innerWidth; }}) }};
      [...d.querySelectorAll('.sm-dialog-foot button')].find((b) => b.textContent === 'Cancel').click(); return out; }})()''')
    await shot(page, 'open-04-phone-dark.png')
    check('... the web address dialog within the screen, its box in letters a phone does not zoom in on, what went wrong clear of its ground',
          r, {'within': True, 'field': [True, True], 'says': 'There is no file at that address: 127.0.0.1 answers 404.', 'clear': True, 'buttons': True})
    check('no script errors (a phone)', page.errors, [])
    await page.ev('SM.recent.clear()')
    await page.close()


async def without_database(site):
    p = await open_page('about:blank')
    await p.call('Page.addScriptToEvaluateOnNewDocument', {'source': 'Object.defineProperty(window, "indexedDB", { value: undefined });'}, session=p.sid)
    await p.call('Page.navigate', {'url': BASE + '/smui.html'}, session=p.sid)
    await asyncio.sleep(0.5)
    await started(p)
    r = await p.ev(f'''(async () => {{ const out = {{ keeps: SM.recent.keeps(), box: __box(), menu: __recentMenu() }};
      const o = await __go("{site}/data/cars.csv"); await __settle();
      out.web = [o.open, o.tables.length, __names(), await SM.recent.add({{ kind: 'web', name: 'a.csv', url: 'https://example.org/a.csv' }})];
      let asked = 0, inputs = 0; const real = window.showOpenFilePicker; window.showOpenFilePicker = async () => {{ asked++; return []; }};
      const input = SM.app.fileInput, click = input.click; input.click = () => {{ inputs++; }};
      try {{ await SM.app.chooseFiles(); }} finally {{ window.showOpenFilePicker = real; input.click = click; }}
      out.picker = [asked, inputs];
      await SM.recent.clear();
      return out; }})()''')
    check('a browser without a database: no list, Open Recent off, a web address opens all the same and is not listed, File > Open is the plain file field',
          r, {'keeps': False, 'box': None, 'menu': {'off': True, 'sub': ['(nothing opened lately) (off)']}, 'web': [False, 1, [], False], 'picker': [0, 1]})
    check('... and nothing is said on the console', (p.errors, p.console), ([], []))
    await p.close()


async def main():
    server = Server(('127.0.0.1', 0), Site)
    threading.Thread(target=server.serve_forever, daemon=True).start()
    site = f'http://127.0.0.1:{server.server_address[1]}'
    try:
        # ---- a clean start ---------------------------------------------------------------------------------------------------
        page = await fresh()
        await page.ev('(async () => { await SM.session.setKeeping(false); localStorage.removeItem("smui.keepWork"); })()')
        await page.close()
        page = await fresh()
        check('a browser in which nothing has been chosen keeps the list of recent files, as it keeps work', await page.ev('[SM.session.state, SM.recent.keeps(), SM.recent.list()]'), ['on', True, []])
        await examples(page)
        await web(page, site)
        await recent(page, site)
        await phone(site)
        await without_database(site)

        # ---- the end: nothing of the test's left in the browser ---------------------------------------------------------------
        page = await fresh()
        r = await page.ev('''(async () => { await SM.session.setKeeping(false); localStorage.removeItem('smui.keepWork');
          for (const n of ['weights.csv', 'one.csv', 'two.csv', 'dropped.csv', 'other.csv', 'kept.csv']) await __rm(n);
          const dir = await navigator.storage.getDirectory(); try { await dir.removeEntry('sub', { recursive: true }); } catch (e) { /* not made */ }
          const left = []; for await (const k of dir.keys()) left.push(k);
          return { recent: await __rdb(), files: left.filter((k) => /\\.csv$|^sub$/.test(k)), cookie: document.cookie.includes('smuitest') }; })()''')
        check('the test leaves no list, no file and no cookie of its own', r, {'recent': [], 'files': [], 'cookie': False})
        await page.close()
    finally:
        Site.stop.set()
        server.shutdown()
        server.server_close()


asyncio.run(main())
sys.exit(check.done())
