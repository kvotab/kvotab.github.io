#!/usr/bin/env python3
"""skbref.html in Safari's engine, on macOS: the checks of test-page.py and
test-ui.py, in windows that are on no screen.

The page's rules are regular expressions, several hundred of them, and Safari
has an engine of its own for those; it also gives a page no way to read a file
a second time, so "Read again" asks for the file there. Only that part is
another one here.

Every tab is a program of its own (inkomstdeklaration/tests/webkit-page.swift,
built here with swiftc) with a storage and a folder of its own. Presses and
keys are real ones, sent to that window: nobody else's mouse or keyboard is
touched, and nothing is heard. Files are put in the page's file field, or
dragged over it, by a script in the page.

Serve the repository as for the other two (SKBREF_PORT chooses the port); no
Chrome. Needs Xcode's command line tools.

  python3 skbref/tests/test-webkit.py               # everything
  python3 skbref/tests/test-webkit.py page          # test-page.py's checks
  python3 skbref/tests/test-webkit.py exports ...   # parts of test-ui.py
"""
import asyncio
import base64
import contextlib
import http.server
import importlib.util
import json
import os
import re
import shutil
import subprocess
import sys
import tempfile
import threading
import time
from urllib.parse import unquote

import driver
from driver import HERE, LIMIT, ROOT

SOURCE = os.path.join(ROOT, 'inkomstdeklaration', 'tests', 'webkit-page.swift')

# Put into the page before its own scripts, after driver.STANDINS.
FIRST = r"""
(() => {
  window.__errors = [];
  addEventListener('error', event => { if (event.message) window.__errors.push(event.message); });
  addEventListener('unhandledrejection', event => window.__errors.push('not caught: ' + String(event.reason)));
  const said = console.error;
  console.error = (...parts) => { window.__errors.push(parts.map(String).join(' ')); said.apply(console, parts); };

  /* Presses and keys arrive a moment after they are sent: how many have. */
  window.__came = { keyup: 0, pointerup: 0 };
  for (const kind of Object.keys(window.__came)) addEventListener(kind, event => { if (event.isTrusted) window.__came[kind]++; }, true);

  /* Files from outside: [name, bytes in base64, when it was saved]. */
  const carrying = files => {
    const transfer = new DataTransfer();
    for (const [name, bytes, lastModified] of files) transfer.items.add(new File([Uint8Array.from(atob(bytes), one => one.charCodeAt(0))], name, { lastModified }));
    return transfer;
  };
  window.__give = (selector, files) => {
    const field = document.querySelector(selector);
    field.files = carrying(files).files;
    for (const kind of ['input', 'change']) field.dispatchEvent(new Event(kind, { bubbles: true }));
  };
  window.__carry = (kinds, x, y, files) => {
    for (const kind of kinds) document.elementFromPoint(x, y).dispatchEvent(new DragEvent(kind, { bubbles: true, cancelable: true, composed: true, clientX: x, clientY: y, dataTransfer: carrying(files) }));
  };
  /* A drag has no real pointer here, so none can be held. */
  window.__drag = (x, y, by) => {
    Element.prototype.setPointerCapture = Element.prototype.releasePointerCapture = () => {};
    const at = document.elementFromPoint(x, y), send = (kind, to) => at.dispatchEvent(new PointerEvent(kind, { bubbles: true, cancelable: true, pointerId: 1, isPrimary: true, buttons: kind === 'pointerup' ? 0 : 1, clientX: to, clientY: y }));
    send('pointerdown', x);
    for (let step = 1; step <= 5; step++) send('pointermove', x + by * step / 5);
    send('pointerup', x + by);
  };

  /* Requests to a server the test answers for go to the test. */
  const ask = window.fetch;
  window.fetch = (address, options) => {
    const url = new URL(address, location.href), to = window.__answered?.[url.host];
    return to ? ask(to + encodeURIComponent(url.href), { signal: options?.signal }) : ask(address, options);
  };
})();
"""


def program():
    """The program, built anew where its source is newer."""
    built = os.path.join(tempfile.gettempdir(), 'skbref-webkit-page')
    if not os.path.exists(built) or os.path.getmtime(built) < os.path.getmtime(SOURCE):
        # Under another name first: a run under way may be using it.
        new = f'{built}.{os.getpid()}'
        subprocess.run(['swiftc', '-O', SOURCE, '-o', new], check=True)
        os.replace(new, built)
    return built


def carried(paths):
    files = []
    for path in paths:
        with open(path, 'rb') as handle:
            files.append([os.path.basename(path), base64.b64encode(handle.read()).decode(), round(os.path.getmtime(path) * 1000)])
    return files


class Page(driver.Page):
    """A tab of driver.py's kind, for which what it asks of Chrome is done here."""
    HANDLES = False

    def __init__(self):
        super().__init__(None)
        self.sent = 0
        self.waiting = {}
        self.first = driver.STANDINS + FIRST
        self.server = None
        self.choosers = 0

    async def open(self, width=1400, height=900, mobile=False, dark=False, fragment=''):
        self.folder = tempfile.mkdtemp(prefix='skbref-saved-')
        self.process = await asyncio.create_subprocess_exec(program(), self.folder, limit=2 ** 28, stdin=asyncio.subprocess.PIPE, stdout=asyncio.subprocess.PIPE, stderr=asyncio.subprocess.DEVNULL)
        self.listening = asyncio.create_task(self.listen())
        await self.told('NEW')
        await self.told('BLOCK', '0', r'^https?://[^/]*zotero\.org/')
        await self.size(width, height, mobile)
        await self.goto(fragment)

    async def listen(self):
        async for raw in self.process.stdout:
            name, _, rest = raw.decode('utf-8', 'replace').rstrip('\n').partition(' ')
            if name == 'BOX':
                self.dialogs.append(rest)
            elif name == 'CHOOSER':
                self.choosers += 1
            elif name in self.waiting and not self.waiting[name].done():
                self.waiting[name].set_result(rest)
        for answer in self.waiting.values():
            if not answer.done():
                answer.set_exception(RuntimeError('the program has ended'))

    async def told(self, *what, timeout=300):
        """The program told something: its answer. What went wrong is raised."""
        self.sent += 1
        number = str(self.sent)
        answer = self.waiting[number] = asyncio.get_running_loop().create_future()
        self.process.stdin.write(' '.join([number, *what]).encode() + b'\n')
        await self.process.stdin.drain()
        try:
            got = await asyncio.wait_for(answer, timeout)
        finally:
            self.waiting.pop(number, None)
        if got.startswith('!'):
            raise RuntimeError(f'{what[0]}: {got[1:400]}')
        return got

    async def close(self):
        if self.server:
            self.server.shutdown()
        self.process.kill()
        await self.process.wait()
        self.listening.cancel()
        shutil.rmtree(self.folder, ignore_errors=True)

    # ── What driver.py asks of Chrome ───────────────────────────────────────

    async def call(self, method, params=None, timeout=300):
        params = params or {}
        if method == 'Runtime.evaluate':
            body = f"const value = await (0, eval)({json.dumps(params['expression'])}); return JSON.stringify([value ?? null, window.__errors?.splice(0) ?? []]);"
            try:
                value, errors = json.loads(await self.told('EVAL', '0', base64.b64encode(body.encode()).decode(), timeout=timeout))
            except RuntimeError as error:
                return {'exceptionDetails': {'exception': {'description': str(error)}}}
            self.errors += errors
            return {'result': {'value': value}}
        if method == 'Page.navigate':
            await self.ev('1')   # and with it what the page that is left has thrown
            await self.told('FIRST', '0', base64.b64encode(self.first.encode()).decode())
            await self.told('LOAD', '0', params['url'])
        elif method == 'Input.dispatchMouseEvent':
            if params['type'] == 'mousePressed':
                await self.felt('pointerup', 1, 'PRESS', '0', str(params['x']), str(params['y']))
        elif method == 'Input.dispatchKeyEvent':
            if params['type'] != 'keyUp':
                name = params['key']
                if len(name) == 1 and name != ' ':
                    await self.felt('keyup', 1, 'TYPE', '0', base64.b64encode(name.encode()).decode())
                else:
                    await self.felt('keyup', 1, 'KEY', '0', 'Space' if name == ' ' else name, *(['shift'] if params['modifiers'] & driver.SHIFT else []))
        elif method == 'Input.insertText':
            await self.felt('keyup', len(params['text']), 'TYPE', '0', base64.b64encode(params['text'].encode()).decode())
        elif method == 'Input.dispatchDragEvent':
            kinds = {'dragEnter': 'dragenter', 'dragOver': 'dragover', 'drop': 'drop'}
            await self.ev(f"__carry({json.dumps([kinds[params['type']]])}, {params['x']}, {params['y']}, {json.dumps(carried(params['data']['files']))})")
        elif method == 'Emulation.setDeviceMetricsOverride':
            await self.told('SIZE', '0', f"{params['width']}x{params['height']}")
        elif method != 'Emulation.setTouchEmulationEnabled':
            raise RuntimeError(f'{method} is not known here')
        return {}

    async def felt(self, kind, times, *what):
        """A press or a key, and the page has had it."""
        before = await self.ev(f'__came.{kind}')
        await self.told(*what)
        await self.until(f'__came.{kind} >= {before + times}', 5)

    async def script(self, source):
        """As a script of the page's own: in an eval its constants and functions would be lost."""
        before = len(self.errors)
        await self.ev(f"document.head.append(Object.assign(document.createElement('script'), {{ textContent: {json.dumps(source)} }}))")
        await self.ev('1')
        return '; '.join(self.errors[before:])

    async def drag(self, selector, by):
        x, y = await self.spot(f'document.querySelector({json.dumps(selector)})')
        await self.ev(f'__drag({x}, {y}, {by})')

    async def give(self, selector, *paths):
        await self.ev(f'__give({json.dumps(selector)}, {json.dumps(carried(paths))})')

    async def saved(self, act):
        saved = os.path.join(self.folder, 'saved')
        for name in os.listdir(saved):
            os.remove(os.path.join(saved, name))
        await act
        end = time.monotonic() + LIMIT
        while time.monotonic() < end and not any(not name.startswith('.') for name in os.listdir(saved)):
            await asyncio.sleep(driver.ASK)
        files = []
        for name in sorted(os.listdir(saved)):
            with open(os.path.join(saved, name), 'rb') as handle:
                files.append((name, handle.read()))
        return files

    async def answer(self, answers, *servers):
        """The page's requests to these servers come here, to one of our own."""
        page = self

        class Handler(http.server.BaseHTTPRequestHandler):
            def do_GET(self):
                address = unquote(self.path[2:])
                page.asked.append(address)
                status, headers, body = answers(address)
                self.send_response(status)
                for name, value in {'Access-Control-Allow-Origin': '*', 'Access-Control-Expose-Headers': '*', 'Content-Length': str(len(body.encode())), **headers}.items():
                    self.send_header(name, value)
                self.end_headers()
                self.wfile.write(body.encode())

            def log_message(self, *_):
                pass
        self.server = http.server.ThreadingHTTPServer(('127.0.0.1', 0), Handler)
        threading.Thread(target=self.server.serve_forever, daemon=True).start()
        here = f'http://127.0.0.1:{self.server.server_address[1]}/?'
        await self.ev(f"window.__answered = {json.dumps({server: here for server in ('api.zotero.org', *servers)})}")


class Safari:
    """What the tests take for the browser: it opens tabs."""

    def __init__(self):
        self.pages = []

    async def tab(self, **options):
        page = Page()
        self.pages.append(page)
        await page.open(**options)
        return page


@contextlib.asynccontextmanager
async def browser():
    safari = Safari()
    try:
        yield safari
    finally:
        for page in safari.pages:
            if page.process.returncode is None:
                await page.close()


async def again(safari):
    """A page that cannot read the file a second time asks for it, and
    compares the two readings all the same."""
    page = await safari.tab()
    path = ui.report('hill-again.docx')
    shutil.copy(ui.report('hill.docx'), path)
    await page.drop(path)
    await page.need('analysis', 'the dropped report')
    await ui.tab(page, 'findings')
    await page.ev("tickOff(analysis.findings.filter(finding => finding.match === '40%'), true)")
    await page.click('#primary-btn')
    ui.check('again: the page says that it has to be chosen again', await page.until("/^Choose the report again/.test(document.getElementById('status-msg').textContent)", 10))
    end = time.monotonic() + 5
    while not page.choosers and time.monotonic() < end:
        await asyncio.sleep(driver.ASK)
    ui.check('again: and opens the box to choose it in', page.choosers, 1)
    shutil.copy(ui.report('later/hill.docx'), path)
    await page.give('#file-input', path)
    ui.check('again: what is solved and what is new', await page.until("/^Read again: \\d+ solved, \\d+ new/.test(document.getElementById('status-msg').textContent)", 20))
    ui.check('again: by their words', await page.ev("[analysis.changed.gone.map(finding => finding.match).filter(match => /%/.test(match)), analysis.findings.filter(({ mark }) => analysis.changed.fresh.has(mark)).map(finding => finding.match).filter(match => /%/.test(match))]"), [['20%'], ['5%']])
    ui.check('again: what was ticked off is so still', await page.ev("analysis.findings.filter(findingIsDone).map(finding => finding.match)"), ['40%'])
    await page.goto()
    await page.report(path)
    ui.check('again: and after a reload', await page.ev("analysis.findings.filter(findingIsDone).map(finding => finding.match)"), ['40%'])
    return page


def module(file):
    spec = importlib.util.spec_from_file_location(re.sub(r'\W', '_', file), os.path.join(HERE, file))
    found = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(found)
    found.browser = browser
    return found


if __name__ == '__main__':
    chosen = sys.argv[1:]
    program()
    status = 0
    if not chosen or 'page' in chosen:
        page_test = module('test-page.py')
        asyncio.run(page_test.main())
        status |= page_test.tally.end()
    if chosen != ['page']:
        sys.argv[1:] = [name for name in chosen if name != 'page']
        ui = module('test-ui.py')
        ui.PARTS[ui.PARTS.index(ui.again)] = again
        try:
            status |= asyncio.run(ui.main())
        finally:
            shutil.rmtree(ui.FOLDER, ignore_errors=True)
    sys.exit(status)
