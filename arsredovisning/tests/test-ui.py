#!/usr/bin/env python3
"""arsredovisning.html in a real Chrome: files chosen and dropped, fields typed in, buttons pressed, and what the page
gives back read out of the files it saves.

What the numbers should be is the business of test-rules.js and test-document.js, which need no browser. This test sees
to it that a person gets at them: that a file ends up where it should, that what is typed reaches the document, that
nothing typed is lost, and that the document the page saves is, to the byte, the one the rule files write in Node from
the same books and the same words.

Usage, from the repository's root:

    python3 resources/tests/serve.py 8765
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" --headless=new --mute-audio \\
      --remote-debugging-port=9222 --no-first-run --user-data-dir=/tmp/arsred-test --disable-gpu about:blank
    python3 arsredovisning/tests/test-ui.py [part ...]

Parts: start, books, accounts, corrections, document, lastyear, drafts, swaps, refused, order, check, look. Each has a browser profile of its
own (a browser context), so they run three at a time and none sees another's drafts. ARSRED_WORKERS says how many,
ARSRED_HTTP_PORT and ARSRED_CDP_PORT which ports, ARSRED_PAGE another copy of the page (a path under the server's root),
for faults planted on purpose, and ARSRED_STOP=1 ends a part at its first failed check, which is all such a run has to
tell. ARSRED_SLOW (the page's thread slowed that many times) and ARSRED_LAG (milliseconds added to every request) try the
waits: the page is asked until a thing is so, and never given a length of time to do it in.

Needs node, and websockets for Python. Two things come from the network, as they do for whoever uses the page: the PDF
reader and the zip library for Excel. Exit status is 0 when every check passes.
"""
import asyncio
import base64
import csv
import io
import json
import os
import re
import shutil
import subprocess
import sys
import tempfile
import time
import urllib.request
import xml.etree.ElementTree as ET
import zipfile

import websockets

HTTP = int(os.environ.get('ARSRED_HTTP_PORT', '8765'))
CDP = int(os.environ.get('ARSRED_CDP_PORT', '9222'))
URL = f"http://127.0.0.1:{HTTP}/{os.environ.get('ARSRED_PAGE', 'arsredovisning.html')}"
SLOW = float(os.environ.get('ARSRED_SLOW', '1'))
LAG = float(os.environ.get('ARSRED_LAG', '0'))
WORKERS = int(os.environ.get('ARSRED_WORKERS', '3'))
STOP = os.environ.get('ARSRED_STOP') == '1'
# How long a thing is waited for at the most, in seconds, and how often the page is asked. A slow machine takes longer
# to pass and not longer to be told so: only what never comes costs the whole of it.
LIMIT = float(os.environ.get('ARSRED_LIMIT', '40')) * max(1.0, SLOW / 2)
ASK = 0.04

HERE = os.path.dirname(os.path.abspath(__file__))
FILES = ''        # the folder files.js has written to
WORDS = {}        # what is typed, from fields.js

STANDINS = r"""
(() => {
  // A file the page saves is kept here. Nothing is sent to the downloads folder.
  window.__saved = [];
  const blobs = new Map();
  const make = URL.createObjectURL.bind(URL);
  URL.createObjectURL = (blob) => { const url = make(blob); blobs.set(url, blob); return url; };
  const press = HTMLAnchorElement.prototype.click;
  HTMLAnchorElement.prototype.click = function () {
    if (!this.download) { press.call(this); return; }
    window.__saved.push({ name: this.download, blob: blobs.get(this.href) });
  };
  // A file, or an address, that is not let through until the test says so: as one on a slow disk or a slow line.
  const held = new Map();
  window.__hold = (name) => { let go; const until = new Promise((r) => { go = r; }); held.set(name, { until, go, asked: false }); };
  window.__asked = (name) => held.get(name).asked;
  window.__let = (name) => { held.get(name).go(); held.delete(name); };
  const wait = async (name) => { const h = held.get(name); if (h) { h.asked = true; await h.until; } };
  for (const way of ['arrayBuffer', 'text']) {
    const bytes = Blob.prototype[way];
    Blob.prototype[way] = async function () { await wait(this.name); return bytes.call(this); };
  }
  const get = window.fetch;
  window.fetch = async (...of) => { await wait(String(of[0]).split('/').pop()); return get.apply(window, of); };
  // What the bar at the top has said, in order.
  window.__said = [];
  document.addEventListener('DOMContentLoaded', () => {
    const show = window.showFailureBanner;
    window.showFailureBanner = (text, tone) => { window.__said.push([tone || 'error', window.__plain(text)]); show(text, tone); };
  });
  // Text as it would be typed: a minus, and blanks that are blanks.
  window.__plain = (s) => String(s).replace(/\u2212/g, '-').replace(/[\s\u00a0\u202f]+/g, ' ').trim();
  // To be seen is more than to have a place: what is in a folded part of the page has one.
  window.__shown = (sel) => { const e = document.querySelector(sel); return !!e && e.getClientRects().length > 0 && e.checkVisibility(); };
  window.__t = (sel) => { const e = document.querySelector(sel); return e ? window.__plain(e.textContent) : null; };
  window.__all = (sel) => [...document.querySelectorAll(sel)].map((e) => window.__plain(e.textContent));
  window.__v = (id) => window.__plain(document.getElementById(id).value);
  // The rows of a table that are shown, a cell's text each; an amount in a field is that amount.
  window.__rows = (sel) => [...document.querySelectorAll(sel + ' tr')].filter((r) => r.getClientRects().length).map((r) => [...r.cells].map((c) => {
    const field = c.querySelector('input:not([type=checkbox]), select');
    return window.__plain(field && field.tagName === 'INPUT' ? field.value : field ? field.selectedOptions[0].textContent : c.textContent); }));
  // The word beside a field's name for where what is in it is from, if one is seen.
  window.__label = (id) => { const e = document.getElementById(id).closest('.ar-field').querySelector('.ar-kalla'); return e && e.getClientRects().length ? window.__plain(e.textContent) : null; };
  window.__facts = (sel) => Object.fromEntries([...document.querySelectorAll(sel + ' dt')].map((dt) => [window.__plain(dt.textContent), window.__plain(dt.nextElementSibling.textContent)]));
  // The document in a preview's frame.
  window.__frame = (id) => { const d = document.getElementById(id).contentDocument; return d && d.body ? window.__plain(d.body.textContent) : ''; };
  window.__drafts = () => Object.keys(localStorage).filter((k) => k.startsWith('kvot-arsred-utkast')).sort();
})();
"""

UI = 'KVOT_ARSRED_BYGG_UI.state'
KEYS = {'Enter': (13, '\r'), 'Escape': (27, None), ' ': (32, ' '), 'ArrowDown': (40, None), 'ArrowUp': (38, None), 'Home': (36, None), 'End': (35, None), 'Tab': (9, None)}


class Browser:
    """Chrome's debugging port: one connection, which the pages of all the parts share."""

    def __init__(self, socket):
        self.socket, self.n, self.waiting, self.pages = socket, 0, {}, {}

    async def call(self, method, params=None, session=None):
        self.n += 1
        message = {'id': self.n, 'method': method, 'params': params or {}}
        if session:
            message['sessionId'] = session
        self.waiting[self.n] = answer = asyncio.get_running_loop().create_future()
        await self.socket.send(json.dumps(message))
        got = await asyncio.wait_for(answer, 300)
        if 'error' in got:
            raise RuntimeError(f"{method}: {got['error'].get('message')}")
        return got.get('result', {})

    async def listen(self):
        async for raw in self.socket:
            message = json.loads(raw)
            if 'id' in message:
                answer = self.waiting.pop(message['id'], None)
                if answer and not answer.done():
                    answer.set_result(message)
            elif message.get('sessionId') in self.pages:
                self.pages[message['sessionId']].event(message['method'], message['params'])


class Enough(Exception):
    """A check has failed, and the first that does is all that is asked for."""


class Page:
    """A tab in a browser context of its own, the checks made in it, and what it says of them."""

    def __init__(self, browser, name):
        self.browser, self.name = browser, name
        self.context = self.target = self.session = None
        self.lines, self.checks, self.failures = [], 0, []
        self.errors, self.console, self.dialogs, self.asked, self.choosers = [], [], 0, {}, []

    # ── What was found ───────────────────────────────────────────────────────

    def check(self, label, got, want=True):
        self.checks += 1
        good = got == want
        self.lines.append(f"{'ok  ' : <5}{label}" if good else f'FAIL {label}\n        got      {json.dumps(got, ensure_ascii=False)[:1500]}\n        expected {json.dumps(want, ensure_ascii=False)[:1500]}')
        if not good:
            self.failures.append(label)
            if STOP:
                raise Enough

    def event(self, method, params):
        if method == 'Runtime.exceptionThrown':
            detail = params['exceptionDetails']
            self.errors.append(str(detail.get('exception', {}).get('description') or detail.get('text', ''))[:300])
        elif method == 'Runtime.consoleAPICalled' and params.get('type') in ('error', 'warning', 'assert'):
            self.console.append(' '.join(str(a.get('value', a.get('description', ''))) for a in params.get('args', []))[:300])
        elif method == 'Page.javascriptDialogOpening':
            self.dialogs += 1
            asyncio.ensure_future(self.call('Page.handleJavaScriptDialog', {'accept': False}))
        elif method == 'Page.fileChooserOpened':
            self.choosers.append(params)
        elif method == 'Network.requestWillBeSent' and re.match(r'(https?|wss?):', params['request']['url']):
            self.asked[params['requestId']] = params['request']['url']
        elif method == 'Network.loadingFailed' and params.get('blockedReason'):
            self.asked.pop(params['requestId'], None)      # the page's own rules stopped it, and nothing was sent

    def hosts(self):
        """The servers something has been asked of."""
        return sorted({url.split('/')[2] for url in self.asked.values()})

    # ── The page ─────────────────────────────────────────────────────────────

    async def call(self, method, params=None):
        return await self.browser.call(method, params, self.session)

    async def ev(self, expression):
        got = await self.call('Runtime.evaluate', {'expression': expression, 'returnByValue': True, 'awaitPromise': True})
        if 'exceptionDetails' in got:
            return 'EXCEPTION: ' + str(got['exceptionDetails'].get('exception', {}).get('description', ''))[:300]
        return got.get('result', {}).get('value')

    async def beside(self):
        """One more tab, in a window of its own, with the same things kept as this one. What goes wrong in it is told of here."""
        other = Page(self.browser, self.name)
        other.context, other.errors, other.console = self.context, self.errors, self.console
        await other.open(window=True)
        return other

    async def open(self, width=1400, height=1000, phone=False, fresh=True, window=False):
        """The page in a tab with nothing kept from before."""
        if not self.context:
            self.context = (await self.browser.call('Target.createBrowserContext'))['browserContextId']
        self.target = (await self.browser.call('Target.createTarget', {'url': 'about:blank', 'browserContextId': self.context, **({'newWindow': True} if window else {})}))['targetId']
        self.session = (await self.browser.call('Target.attachToTarget', {'targetId': self.target, 'flatten': True}))['sessionId']
        self.browser.pages[self.session] = self
        for domain in ('Runtime', 'Page', 'Network', 'DOM'):
            await self.call(f'{domain}.enable')
        await self.call('Network.setCacheDisabled', {'cacheDisabled': True})
        await self.call('Emulation.setFocusEmulationEnabled', {'enabled': True})
        await self.call('Emulation.setEmulatedMedia', {'features': [{'name': 'prefers-color-scheme', 'value': 'light'}, {'name': 'prefers-reduced-motion', 'value': 'reduce'}]})
        await self.call('Page.setInterceptFileChooserDialog', {'enabled': True})
        if SLOW > 1:
            await self.call('Emulation.setCPUThrottlingRate', {'rate': SLOW})
        if LAG > 0:
            await self.call('Network.emulateNetworkConditions', {'offline': False, 'latency': LAG, 'downloadThroughput': -1, 'uploadThroughput': -1})
        await self.size(width, height, phone)
        await self.call('Page.addScriptToEvaluateOnNewDocument', {'source': STANDINS})
        await self.load()

    async def load(self):
        """The page loaded, or loaded again, and waited for until it has drawn what it draws at start."""
        await self.ev('window.__old = true')
        await self.call('Page.navigate', {'url': URL})
        await self.need("!window.__old && document.readyState === 'complete' && typeof KVOT_ARSRED_EXEMPEL !== 'undefined'"
                        " && !!document.querySelector('#bygg-underskrifter .bygg-person')", 'the page')

    async def size(self, width, height, phone=False):
        await self.call('Emulation.setDeviceMetricsOverride', {'width': width, 'height': height, 'deviceScaleFactor': 1, 'mobile': phone})
        await self.call('Emulation.setTouchEmulationEnabled', {'enabled': phone})
        await self.until(f'window.innerWidth === {width}')

    async def close(self):
        if self.context:
            await self.browser.call('Target.disposeBrowserContext', {'browserContextId': self.context})

    # ── Waiting ──────────────────────────────────────────────────────────────

    async def settle(self, expression, want=True, limit=None):
        """The page asked until the expression gives what is wanted; what it gave last, for a check to judge."""
        end = time.monotonic() + (LIMIT if limit is None else limit)
        while True:
            got = await self.ev(expression)
            if (want(got) if callable(want) else got == want) or time.monotonic() >= end:
                return got
            await asyncio.sleep(ASK)

    until = settle

    async def need(self, expression, what):
        """What a part cannot go on without. Where it does not come the part stops, saying so."""
        got = await self.settle(expression)
        if got is not True:
            raise RuntimeError(f'{what} never came: {got!r}; the page has said {await self.ev("window.__said")!r}')

    async def sees(self, label, expression, want=True):
        """A check of what the page comes to."""
        got = await self.settle(expression, want)
        self.check(label, got, want if not callable(want) else got if want(got) else 'something else')

    # ── What a person does ───────────────────────────────────────────────────

    async def press(self, selector):
        """The mouse pressed at the middle of an element, which is waited for until it is there, stands still, and is what
        a press at that point reaches."""
        spot = """(() => { const e = document.querySelector(%s); if (!e) return null; e.scrollIntoView({ block: 'center', inline: 'nearest', behavior: 'instant' });
          const r = e.getBoundingClientRect(); if (!r.width || !r.height) return null;
          const x = r.left + r.width / 2, y = r.top + r.height / 2, hit = document.elementFromPoint(x, y);
          return hit && (hit === e || e.contains(hit) || (hit.closest('label') && hit.closest('label').control === e)) ? [x, y] : null; })()""" % json.dumps(selector)
        end = time.monotonic() + LIMIT
        at = await self.ev(spot)
        while True:
            await asyncio.sleep(ASK)
            was, at = at, await self.ev(spot)
            if isinstance(at, list) and at == was:
                break
            if time.monotonic() >= end:
                raise RuntimeError(f'nothing to press at {selector}')
        for kind in ('mouseMoved', 'mousePressed', 'mouseReleased'):
            await self.call('Input.dispatchMouseEvent', {'type': kind, 'x': at[0], 'y': at[1], 'button': 'left', 'clickCount': 1})

    async def do(self, action, extra=''):
        """The button of an action pressed."""
        await self.press(f'[data-on-click="{action}"]{extra}')

    async def key(self, name):
        code, text = KEYS[name]
        down = {'type': 'keyDown' if text else 'rawKeyDown', 'key': name, 'code': 'Space' if name == ' ' else name, 'windowsVirtualKeyCode': code, 'nativeVirtualKeyCode': code}
        await self.call('Input.dispatchKeyEvent', {**down, **({'text': text} if text else {})})
        await self.call('Input.dispatchKeyEvent', {**down, 'type': 'keyUp'})

    async def type(self, selector, words):
        """What is in a field put aside for what is typed. A list, a tick and a date are set, and the page told as the
        browser tells it: their own boxes are the system's and not the page's."""
        kind = await self.ev(f"(() => {{ const e = document.querySelector({json.dumps(selector)}); return e && (e.tagName === 'SELECT' ? 'select' : e.type); }})()")
        if kind in ('select', 'date', 'checkbox'):
            await self.ev("""(() => { const e = document.querySelector(%s), v = %s; e.focus(); if (e.type === 'checkbox') e.checked = v; else e.value = v;
              for (const type of ['input', 'change']) e.dispatchEvent(new Event(type, { bubbles: true })); })()""" % (json.dumps(selector), json.dumps(words)))
            return
        await self.press(selector)
        await self.ev('document.activeElement.select()')
        if words:
            await self.call('Input.insertText', {'text': words})
        else:
            await self.call('Input.dispatchKeyEvent', {'type': 'rawKeyDown', 'key': 'Backspace', 'code': 'Backspace', 'windowsVirtualKeyCode': 8, 'nativeVirtualKeyCode': 8})
            await self.call('Input.dispatchKeyEvent', {'type': 'keyUp', 'key': 'Backspace', 'code': 'Backspace', 'windowsVirtualKeyCode': 8, 'nativeVirtualKeyCode': 8})

    async def choose(self, selector, *names, by_key=None):
        """A box pressed, with the mouse or a key, and files chosen in what the browser then opens."""
        before = len(self.choosers)
        if by_key:
            await self.ev(f'document.querySelector({json.dumps(selector)}).focus()')
            await self.key(by_key)
        else:
            await self.press(selector)
        end = time.monotonic() + LIMIT
        while len(self.choosers) == before:
            if time.monotonic() >= end:
                raise RuntimeError(f'no box to choose files in came from {selector}')
            await asyncio.sleep(ASK)
        await self.call('DOM.setFileInputFiles', {'files': [os.path.join(FILES, name) for name in names], 'backendNodeId': self.choosers[-1]['backendNodeId']})

    async def drop(self, selector, *names):
        """Files dragged from outside the browser and let go over an element."""
        at = await self.ev(f"(() => {{ const e = document.querySelector({json.dumps(selector)}); e.scrollIntoView({{ block: 'center' }}); const r = e.getBoundingClientRect(); return [r.left + r.width / 2, r.top + Math.min(r.height / 2, 40)]; }})()")
        for kind in ('dragEnter', 'dragOver', 'drop'):
            await self.call('Input.dispatchDragEvent', {'type': kind, 'x': at[0], 'y': at[1], 'data': {'items': [], 'files': [os.path.join(FILES, name) for name in names], 'dragOperationsMask': 1}})

    async def read(self, *names):
        """Books chosen, and waited for until the page has them."""
        said = await self.ev('window.__said.length')
        await self.ev(f'window.__book = {UI}.book')
        await self.choose('#bygg-drop', *names)
        await self.need(f'{UI}.book !== window.__book && !!{UI}.modell', f"the books in {', '.join(names)}")
        await self.frame()
        return await self.ev(f'window.__said.slice({said})')

    async def frame(self):
        """What the page puts off to its next moment has been done."""
        await self.ev('new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => r(true))))')

    async def hold(self, name, begin):
        """Something begun that reads a file, and the file kept back from it."""
        await self.ev(f'window.__hold({json.dumps(name)})')
        await begin()
        await self.need(f'window.__asked({json.dumps(name)})', f'the reading of {name}')

    async def let(self, name):
        """The file let through at last, and what comes of it given its turn."""
        await self.ev(f'window.__let({json.dumps(name)})')
        await self.turn()

    async def turn(self):
        """Before a check that nothing has come of something, which cannot be waited for: what the page would have done is
        done here and waited for, a file read, a sum of bytes made and two frames drawn."""
        await self.ev("""(async () => { for (let i = 0; i < 3; i++) { await new Blob(['x'.repeat(1e6)]).arrayBuffer(); await crypto.subtle.digest('SHA-256', new Uint8Array(1e6)); } })()""")
        await self.frame()

    async def said(self, since):
        """What the bar says next, after its `since`-th line."""
        return await self.settle(f'window.__said[{since}] || null', lambda got: got is not None)

    async def saved(self, since=0):
        """The next file the page saved: its name and its bytes."""
        got = await self.settle(f"""(async () => {{ const f = window.__saved[{since}]; if (!f) return null;
          const bytes = new Uint8Array(await f.blob.arrayBuffer()); let s = ''; for (let i = 0; i < bytes.length; i += 32768) s += String.fromCharCode(...bytes.subarray(i, i + 32768));
          return [f.name, btoa(s), f.blob.type]; }})()""", lambda got: got is not None)
        if not isinstance(got, list):
            return None, b'', ''
        return got[0], base64.b64decode(got[1]), got[2]

    async def fill(self, words, people=None):
        """The fields filled in, each typed."""
        for name, value in words.items():
            await self.type(f'#{name}', value)
        for n, person in enumerate(people or []):
            if n:
                await self.press('#bygg-lagg-till')
            block = f'#bygg-underskrifter .bygg-person:nth-child({n + 1})'
            for part in ('tilltalsnamn', 'efternamn', 'roll'):
                await self.type(f'{block} .bygg-{part}', person[part])


# What the page asks for that the books do not have, of what fields.js has: the rest it fills in itself.
def asked(words):
    own = r'^bygg-(orgnr|foretagsnamn|ar[23]?-|fg-|avskr-|intyg-(tilltalsnamn|efternamn|roll|godkant)|avgivande)'
    return {name: value for name, value in words.items() if not re.match(own, name)}


STEPS = "__all('#ar-steg a').map((s) => s.replace(/ (uppgift|uppgifter) kvar$/, ''))"


async def part_start(p):
    await p.open()
    p.check('before a file is read there is nothing to do but read one: no steps, no list of what is missing, no empty boxes',
            await p.ev("['#del-a-steg', '#ar-steg', '#utkast-ruta', '#bygg-kalla', '#bygg-forra-ruta', '#bygg-arbete', '#fil-knappar', '#fil-visning', '#steg-b3', '#failureBanner'].filter(__shown)"), [])
    p.check('  what is to come is said instead, and nothing is marked as wrong',
            await p.ev("[__shown('#bygg-inget-an'), document.querySelectorAll('.saknas, [aria-invalid]').length, __t('#findings'), __t('#findings-count')]"),
            [True, 0, 'Här står vad kontrollen hittar när en fil är inläst.', ''])

    # --- the example -------------------------------------------------------------------------------------------------------
    await p.press('#exempel-knapp')
    await p.need(f'{UI}.exempel && !!{UI}.modell', 'the example')
    p.check('the example is a company with everything filled in and nothing to look over',
            await p.ev("[__shown('#bygg-komplett'), __shown('#bygg-brister-ruta'), __shown('#bygg-rad-ruta'), __shown('#exempel-besked'), __shown('#exempel-knapp'), __facts('#bygg-kalla')['Företag']]"),
            [True, False, False, True, False, 'Exempelkonsult i Uppsala AB 559999-9983'])
    p.check('  the row of steps is there, with the keyboard on it and nothing left to do in any',
            [await p.ev(STEPS), await p.ev("document.activeElement === document.querySelector('#ar-steg a')")],
            [['A1 Underlaget', 'A2 Posterna', 'A3 Berättelsen', 'A4 Noterna', 'A5 Underskrifter', 'A6 Skriv ut', 'B Granska'], True])
    await p.type('#bygg-sate', 'Knivsta')
    await p.ev("window.dispatchEvent(new Event('pagehide'))")
    p.check('nothing of it is kept in the browser, whatever is typed in it', await p.ev('__drafts()'), [])

    # --- the row of steps ---------------------------------------------------------------------------------------------------
    await p.press('#ar-steg a[href="#steg-a4"]')
    await p.sees('a step pressed is gone to, its heading below the row, and marked as the one one is at',
                 """(() => { const row = document.getElementById('ar-steg').getBoundingClientRect(), head = document.querySelector('#steg-a4 h2').getBoundingClientRect();
                   return [head.top >= row.bottom - 1, head.top < innerHeight / 2, __all('#ar-steg [aria-current]')]; })()""", [True, True, ['A4 Noterna']])
    await p.ev("document.getElementById('steg-a2').scrollIntoView({ behavior: 'instant' })")
    await p.sees('  and the mark follows when the page is scrolled by hand', "__all('#ar-steg [aria-current]')", ['A2 Posterna'])
    await p.type('#bygg-ort', '')
    await p.sees('a step with something missing says how much, for the eye and for a screen reader',
                 "['__t', '__shown'].map((f) => window[f]('#ar-steg a[href=\"#steg-a5\"] .ar-kvar')).concat(__shown('#ar-steg a[href=\"#steg-a4\"] .ar-kvar'), __shown('#bygg-brister-ruta'))", ['1 uppgift kvar', True, False, True])

    # --- starting over ------------------------------------------------------------------------------------------------------
    await p.do('bygg:rensa')
    await p.sees('Börja om empties the page, with the keyboard where the next file goes',
                 f"[!!{UI}.book, __shown('#del-a-steg'), __shown('#ar-steg'), __shown('#exempel-knapp'), __shown('#exempel-besked'), __v('bygg-sate'), document.activeElement.id]",
                 [False, False, False, True, False, '', 'bygg-drop'])

    # --- files that miss ----------------------------------------------------------------------------------------------------
    await p.ev("window.addEventListener('drop', (e) => { window.__dropped = e.defaultPrevented; })")
    since = await p.ev('window.__said.length')
    await p.drop('h1', 'consultant.se')
    p.check('a file let go beside the boxes is not opened in the page\'s stead, and it is said where it goes',
            [await p.said(since), await p.settle('window.__dropped'), await p.ev(f'!!{UI}.book')], [['info', 'Släpp filen i rutan den hör till.'], True, False])
    p.check('  in the bar at the top, which is seen', await p.settle("[__shown('#failureBanner'), __t('#failureBanner .failure-banner-text')]", [True, 'Släpp filen i rutan den hör till.']),
            [True, 'Släpp filen i rutan den hör till.'])

    # --- by keyboard --------------------------------------------------------------------------------------------------------
    for box, name, read in (('#bygg-drop', 'consultant.se', f'!!{UI}.modell'), ('#drop-zone', 'expected-consultant.xhtml', "__shown('#file-summary')")):
        await p.choose(box, name, by_key='Enter' if box == '#bygg-drop' else ' ')
        await p.sees(f'a file is chosen by keyboard too, at {box}', read)
    p.check('nothing is asked of any other server, whatever is read', p.hosts(), [f'127.0.0.1:{HTTP}'])


FACTS = {'Företag': 'Exempelkonsult i Uppsala AB 559999-9983', 'Räkenskapsår': '2025-07-01 – 2026-06-30', 'Året före': '2024-07-01 – 2025-06-30', 'Konton med saldo': '20',
         'Källa': 'SIE, Exempelprogrammet 1.0 CP437 (PC8)'}
NET = "(__rows('#bygg-uppstallning').find((r) => r[0] === 'Nettoomsättning') || []).slice(1)"


async def part_books(p):
    await p.open()
    await p.read('consultant.se')
    p.check('books: whose they are, which years, and from where', await p.ev("__facts('#bygg-kalla')"), FACTS)
    p.check('  what they have an answer to is filled in, each marked with where it is from',
            await p.ev("['bygg-orgnr', 'bygg-foretagsnamn', 'bygg-ar-from', 'bygg-ar-tom', 'bygg-fg-from', 'bygg-fg-tom', 'bygg-ar2-from', 'bygg-avskr-ar-InventarierVerktygInstallationer'].map((id) => [__v(id), KVOT_ARSRED_KALLA.kalla(id)])"),
            [['559999-9983', 'bokforing'], ['Exempelkonsult i Uppsala AB', 'bokforing'], ['2025-07-01', 'bokforing'], ['2026-06-30', 'bokforing'], ['2024-07-01', 'bokforing'], ['2025-06-30', 'bokforing'],
             ['2023-07-01', 'harlett'], ['5', 'harlett']])
    p.check('  in words beside its name: from the books, worked out from them, or the page\'s own; and none where nothing is',
            await p.ev("['bygg-foretagsnamn', 'bygg-avskr-ar-InventarierVerktygInstallationer', 'bygg-principer', 'bygg-sate'].map(__label)"), ['bokföringen', 'härlett', 'förval', None])
    p.check('  what only some companies have to say is not asked about',
            await p.ev("['#bygg-delade-ruta', '#bygg-yttrande-ruta', '#bygg-intyg-ruta', '#bygg-intyg-beslut-ruta', '#bygg-disp-overkursfond-rad'].filter(__shown)"), [])
    p.check('  the statements add up, and that is said', await p.ev("[__t('#bygg-uppstallning .ar-ok-mark').slice(0, 21), " + NET + ']'), ['Räkningarna går ihop:', ['2 214 601', '1 987 350']])
    p.check('  the overview has the two years of the file, in thousands', await p.ev("__rows('.bygg-flerar tbody').slice(0, 2)"), [['2025/26', '2 215', '754', '91,5'], ['2024/25', '1 987', '599', '95,9']])

    # --- the years before, dropped ------------------------------------------------------------------------------------------
    since = await p.ev('window.__said.length')
    await p.drop('#bygg-drop', 'consultant-older.se')
    said = await p.said(since)
    p.check('the file from the year before, dropped, fills in the years before', [await p.settle("__v('bygg-ar2-netto')", '1 265'), await p.ev("['ar2-resultat', 'ar2-soliditet', 'ar3-tom', 'ar3-netto', 'ar3-resultat', 'ar3-soliditet'].map((n) => __v('bygg-' + n))")],
            ['1 265', ['179', '92,5', '2023-06-30', '812', '291', '89,2']])
    p.check('  and it is said which', [said[0], '2024-06-30' in said[1], '2023-06-30' in said[1]], ['success', True, True])

    # --- the same year again ------------------------------------------------------------------------------------------------
    await p.type('#bygg-verksamhet', 'Skrivet för hand.')
    await p.type('#bygg-ar2-netto', '1 266')
    await p.type('#bygg-principer', 'Egna ord om principerna.')
    p.check('what is typed by hand has no word of where it is from beside it', await p.ev("[__label('bygg-principer'), KVOT_ARSRED_KALLA.kalla('bygg-principer')]"), [None, 'manuellt'])
    await p.type('#bygg-ar3-soliditet', '')
    await p.type('#bygg-koppling select[data-konto="6530"]', 'OvrigaRorelsekostnader')
    await p.do('bygg:forslaget', '[data-konto="6530"]')
    p.check('a field that is emptied is not filled in again when something else is changed', await p.ev("__v('bygg-ar3-soliditet')"), '')
    said = await p.read('consultant-changed.se')
    p.check('a new export of the same year changes the numbers and leaves what is typed, also over a number from the books',
            await p.ev(f"[{NET}, __v('bygg-verksamhet'), __v('bygg-ar2-netto'), __v('bygg-ar3-netto')]"), [['2 224 601', '1 987 350'], 'Skrivet för hand.', '1 266', '812'])
    p.check('  and fills in what was empty', await p.ev("__v('bygg-ar3-soliditet')"), '89,2')
    p.check('  which is said', said, [['success', 'Siffrorna är uppdaterade. Det du har skrivit står kvar.']])

    # --- what is no bookkeeping --------------------------------------------------------------------------------------------
    for names, words in ((['vouchers-only.se'], 'vouchers-only.se har inga saldon. Exportera en SIE-fil av typ 4 med hela året, och inte bara verifikationer.'),
                         (['letter.txt'], 'letter.txt innehåller ingen bokföring som sidan känner igen. Den läser SIE-filer, och balans- och resultaträkningar som CSV från Spiris.'),
                         (['consultant.se', 'workshop.se'], 'Filerna hör till olika bolag. Läs in dem ett bolag i taget.')):
        since = await p.ev('window.__said.length')
        await p.choose('#bygg-drop', *names)
        p.check(f'{" and ".join(names)}: said in words, and what was there is left', [await p.said(since), await p.ev(NET), await p.ev("__v('bygg-verksamhet')")],
                [['error', words], ['2 224 601', '1 987 350'], 'Skrivet för hand.'])
    since = await p.ev('window.__said.length')
    await p.ev("(() => { const f = new File(['#FLAGGA 0'], 'stor.se'); Object.defineProperty(f, 'size', { value: 70 * 1048576 }); KVOT_ARSRED_BYGG_UI.lasFiler([f]); })()")
    p.check('a file too large to be one is not read', await p.said(since), ['error', 'stor.se är 70 MB. Sidan läser filer upp till 64 MB.'])

    # --- another company ---------------------------------------------------------------------------------------------------
    await p.fill({}, WORDS['people'])
    said = await p.read('workshop.se')
    p.check('another company begins from the beginning: nothing of the first one\'s is left', await p.ev("[__v('bygg-foretagsnamn'), __v('bygg-verksamhet'), __v('bygg-ar2-netto'), __v('bygg-ar3-netto'), __all('#bygg-underskrifter .bygg-person').length, document.querySelector('.bygg-tilltalsnamn').value]"),
            ['Verkstaden i Exempelstad AB', '', '', '', 1, ''])
    p.check('  and it is said where the first one\'s is', said, [['success', 'Verkstaden i Exempelstad AB är inläst. Arbetet med Exempelkonsult i Uppsala AB finns kvar bland utkasten.']])
    said = await p.read('consultant-changed.se')
    p.check('its books read again bring it back, words and people', await p.ev("[__v('bygg-verksamhet'), __v('bygg-ar2-netto'), document.querySelector('.bygg-efternamn').value]"), ['Skrivet för hand.', '1 266', 'Ek'])
    p.check('  which is said, with the day it was kept', [len(said), re.sub(r'\d{4}-\d\d-\d\d \d\d:\d\d', 'DAY', said[0][1])], [1, 'Texterna från utkastet DAY är inlagda.'])

    # --- a company in its first year --------------------------------------------------------------------------------------------
    await p.read('newcomer.se')
    p.check('a company\'s first year has no year before: the field for its employees and the column are empty, and nothing asks for them',
            await p.ev(f"[__facts('#bygg-kalla')['Året före'], __v('bygg-fg-from'), __shown('#bygg-fler1'), {NET}, __all('#bygg-brister li').filter((t) => /föregående|förra/i.test(t))]"),
            ['finns inte i filen', '', False, ['40 000', ''], []])
    p.check('  and a result that is not booked is said to be', await p.ev("__all('#bygg-uppstallning .ar-info-list li').map((t) => t.slice(0, 60))"), ['Årets resultat, -24 000 kr, är inte bokfört mot eget kapital'])

    # --- Spiris's two halves ------------------------------------------------------------------------------------------------
    await p.do('bygg:rensa')
    await p.sees('each company\'s work is on the list when the page is empty', "__all('#utkast-lista li .namn b').sort()",
                 ['Exempelkonsult i Uppsala AB, 2026-06-30', 'Nystartat i Exempelby AB, 2025-12-31', 'Verkstaden i Exempelstad AB, 2025-12-31'])
    await p.ev('localStorage.clear()')
    await p.read('balance.csv', 'result.csv')
    p.check('the balance sheet and the income statement of Spiris, chosen together, are one set of books that adds up',
            await p.ev(f"[__facts('#bygg-kalla')['Källa'], {NET}, !!document.querySelector('#bygg-uppstallning .ar-ok-mark'), __rows('#bygg-uppstallning').filter((r) => r[0] === 'Kassa och bank' && r.length > 1).map((r) => r.slice(1))]"),
            ['Spiris CSV UTF-8', ['900', '800'], True, [['50 500', '50 000']]])
    await p.choose('#bygg-drop', 'result-later.csv')
    await p.sees('  one of them exported again takes the place of the one it was, and leaves the other', f"[{LISTED}.map(([account]) => account), {NET}]", [['1930', '2081', '2099', '3041', '5020'], ['900', '800']])


ACCOUNT = "[...document.querySelectorAll('#bygg-koppling tr[data-konto=\"6530\"] td')].map((c) => { const s = c.querySelector('select'); return __plain(s ? s.selectedOptions[0].textContent : c.textContent); })"
LISTED = "[...document.querySelectorAll('#bygg-koppling tbody tr')].map((r) => ['.konto', '.kalla'].map((c) => __plain(r.querySelector(c).textContent)))"
CHOSEN = "[document.activeElement.dataset.visa, document.activeElement.getAttribute('aria-pressed')]"
ITEM = "(name) => (__rows('#bygg-uppstallning').find((r) => r[0] === name) || []).slice(1)"


async def part_accounts(p):
    await p.open()
    await p.read('consultant.se')
    p.check('each account has its item, and where that is from', await p.ev(ACCOUNT), ['6530', 'Redovisningstjänster', '38 500', '38 500', 'Övriga externa kostnader', 'taxonomin'])
    p.check('all are shown, and none is to be looked over, the program\'s own result line neither',
            await p.ev("[__all('#bygg-koppling [data-visa]'), document.querySelectorAll('#bygg-koppling tbody tr').length, __plain(document.querySelector('#bygg-koppling tr[data-konto=\"8999\"] .kalla').textContent)]"),
            [['Alla 20', 'Att se över 0', 'Ändrade 0'], 20, ''])

    # --- an account moved --------------------------------------------------------------------------------------------------
    select = '#bygg-koppling select[data-konto="6530"]'
    p.check('a list has its choices first when it is opened', await p.ev(f"document.querySelector('{select}').options.length"), 1)
    await p.press(select)
    await p.sees('  all the items of the income statement, under their headings, with the one it has chosen',
                 f"(() => {{ const s = document.querySelector('{select}'); return [s.options.length > 15, s.querySelectorAll('optgroup').length > 3, s.value]; }})()", [True, True, 'OvrigaExternaKostnader'])
    await p.type(select, 'OvrigaRorelsekostnader')
    p.check('an account moved to another item is counted there, in both years, and the result is what it was',
            await p.ev(f"[({ITEM})('Övriga rörelsekostnader'), ({ITEM})('Övriga externa kostnader'), ({ITEM})('Årets resultat'), !!document.querySelector('#bygg-uppstallning .ar-ok-mark')]"),
            [['-38 500', '-38 500'], ['-198 440', '-198 440'], ['599 021', '475 837'], True])
    p.check('  the row says whose choice it is, the keyboard is still in it, and it is counted', await p.ev(f"[{ACCOUNT}.slice(4), document.activeElement.dataset.konto, __t('[data-visa=egna]')]"),
            [['Övriga rörelsekostnader', 'ditt val återställ'], '6530', 'Ändrade 1'])
    await p.press('#bygg-koppling [data-visa="egna"]')
    await p.sees('  those changed are shown alone when asked for, with the keyboard still there', f'[{LISTED}, {CHOSEN}]', [[['6530', 'ditt val återställ']], ['egna', 'true']])
    await p.press('#bygg-koppling [data-visa="alla"]')
    await p.type(select, '')
    p.check('an account left outside is named, the statements no longer add up, and the document cannot be written',
            await p.ev("[__t('#bygg-omforingar'), !!document.querySelector('#bygg-uppstallning .ar-ok-mark'), __all('#bygg-brister li').filter((t) => /räkning/i.test(t)).length > 0, document.querySelector('tr[data-konto=\"6530\"]').className]"),
            ['6530 Redovisningstjänster har saldo men ingen post, och räknas inte med.', False, True, 'bygg-okopplad'])
    await p.do('bygg:forslaget', '[data-konto="6530"]')
    await p.sees('put back, all is as it was', f"[{ACCOUNT}.slice(4), ({ITEM})('Övriga externa kostnader'), __t('[data-visa=egna]'), __t('#bygg-omforingar'), document.activeElement.dataset.konto]",
                 [['Övriga externa kostnader', 'taxonomin'], ['-236 940', '-236 940'], 'Ändrade 0', '', '6530'])

    koppling = "JSON.parse(localStorage.getItem('kvot-arsred-utkast:5599999983:2026-06-30') || '{}').bok?.koppling.map(([account, item]) => account + ' ' + item)"
    await p.type(select, 'OvrigaRorelsekostnader')
    await p.sees('the draft has the account that is moved', f"({koppling} || []).filter((k) => k.includes('Rorelsekostnader'))", ['6530 OvrigaRorelsekostnader'])
    await p.do('bygg:forslaget', '[data-konto="6530"]')
    await p.sees('  and that it is put back, without anything else being done', f"({koppling} || []).filter((k) => k.includes('Rorelsekostnader'))", [])

    # --- what is behind an item --------------------------------------------------------------------------------------------------
    await p.press('#bygg-uppstallning [data-post="OvrigaExternaKostnader"]')
    await p.sees('an item opened shows its accounts, with the sign they have in the statement', "[__rows('#bygg-uppstallning').filter((r) => /^(5010|5410|6530) /.test(r[0])), document.activeElement.getAttribute('aria-expanded')]",
                 [[['5010 Lokalhyra', '-180 000', '-180 000'], ['5410 Förbrukningsinventarier', '-18 440', '-18 440'], ['6530 Redovisningstjänster', '-38 500', '-38 500']], 'true'])
    await p.press('#bygg-uppstallning [data-post="OvrigaExternaKostnader"]')
    await p.sees('  and hides them again', "__rows('#bygg-uppstallning').filter((r) => /^5010/.test(r[0])).length", 0)

    # --- the same in a workbook -------------------------------------------------------------------------------------------------------
    await p.do('bygg:underlag')
    name, data, _ = await p.saved()
    book = sheets(data) if data else {}
    p.check('Hämta som Excel gives a workbook of the two statements', [name, list(book)], ['arsredovisning-5599999983-2026-06-30-konton.xlsx', ['Resultaträkning', 'Balansräkning']])
    adds = []
    for rows in book.values():
        accounts = [r for r in rows[1:] if isinstance(r[1], float)]
        for item in {r[0] for r in accounts}:
            total = [r for r in rows if r[0] == item and not isinstance(r[1], float)][-1]     # a heading can have an item's name
            for column in (3, 4):
                adds.append(abs(sum(r[column] or 0 for r in accounts if r[0] == item) - (total[column] or 0)) <= 1)
    p.check('  in which the accounts of each item, to the öre, add up to the item\'s kronor', [len(adds) > 20, all(adds)], [True, True])
    p.check('  an account\'s row is its item, number, name and both years', next((r for r in book.get('Resultaträkning', []) if r[1] == 3041), None), ['Nettoomsättning', 3041, 'Försäljning tjänster 25% sv', 2214600.62, 1987350.25])
    p.check('  for which the library of zip files is asked for, and nothing else outside', p.hosts(), [f'127.0.0.1:{HTTP}', 'cdnjs.cloudflare.com'])

    # --- an account of no plan of accounts ----------------------------------------------------------------------------------------
    await p.read('odd.se')
    p.check('an account that no item takes is named, and marked in the list', await p.ev("[__t('#bygg-omforingar'), [...document.querySelectorAll('#bygg-koppling .bygg-okopplad')].map((r) => r.dataset.konto)]"),
            ['2050 Eget konto har saldo men ingen post, och räknas inte med.', ['2050']])
    p.check('  and each of the others says which table it is from', await p.ev(f'Object.fromEntries({LISTED})'),
            {'1930': 'taxonomin', '2050': '', '2081': 'taxonomin', '2200': 'sidans förslag', '2870': 'INK2', '3041': 'taxonomin'})
    await p.press('#bygg-koppling [data-visa="se"]')
    await p.sees('to be looked over are the one without an item and the one whose item is the page\'s own suggestion', f'[{LISTED}, {CHOSEN}]',
                 [[['2050', ''], ['2200', 'sidans förslag']], ['se', 'true']])
    await p.do('bygg:underlag')
    name, data, _ = await p.saved(1)
    book = sheets(data) if data else {}
    p.check('an account\'s name that begins as a formula does is a name in the workbook and no formula',
            [next((r[2] for r in book.get('Resultaträkning', []) if r[1] == 3041), None), data and b'<f' in zipfile.ZipFile(io.BytesIO(data)).read('xl/worksheets/sheet1.xml')], [' =1+1', False])


def sheets(data):
    """A workbook's sheets: each a list of rows, a number as a number."""
    n = {'m': 'http://schemas.openxmlformats.org/spreadsheetml/2006/main'}
    z = zipfile.ZipFile(io.BytesIO(data))
    texts = [''.join(t.text or '' for t in s.iter('{%s}t' % n['m'])) for s in ET.fromstring(z.read('xl/sharedStrings.xml')).findall('m:si', n)] if 'xl/sharedStrings.xml' in z.namelist() else []
    found = {}
    for i, sheet in enumerate(ET.fromstring(z.read('xl/workbook.xml')).find('m:sheets', n)):
        rows = []
        for row in ET.fromstring(z.read(f'xl/worksheets/sheet{i + 1}.xml')).find('m:sheetData', n):
            cells = [None] * 5
            for cell in row:
                value = cell.find('m:v', n)
                inline = ''.join(t.text or '' for t in cell.iter('{%s}t' % n['m']))
                at = ord(re.match('[A-Z]', cell.get('r')).group()) - 65
                kind = cell.get('t')
                cells[at] = texts[int(value.text)] if kind == 's' else inline if kind == 'inlineStr' else float(value.text) if value is not None and value.text and kind in (None, 'n') else (value.text if value is not None else None)
            rows.append([None if c == '' else c for c in cells])
        found[sheet.get('name')] = rows
    return found


async def part_corrections(p):
    await p.open()
    await p.read('workshop.se')
    equity = "__rows('#bygg-eget-kapital')"
    p.check('a debt that is both long and short is told to have a note of its own', await p.ev("[__shown('#bygg-delade-ruta'), __t('#bygg-delade-text')]"), [True, 'Skulder till kreditinstitut'])
    p.check('the change in equity is worked out, a column for each part of it', await p.ev(f"[{equity}[0].slice(1), {equity}.slice(1).map((r) => r[0]), {equity}.find((r) => r[0] === 'Utdelning')]"),
            [['Aktiekapital', 'Uppskrivningsfond', 'Reservfond', 'Fri överkursfond', 'Balanserat resultat', 'Årets resultat', 'Totalt'],
             ['Belopp vid årets ingång', 'Balanseras i ny räkning', 'Utdelning', 'Nyemission', 'Förändring av reservfond', 'Uppskrivning av anläggningstillgång', 'Årets resultat', 'Belopp vid årets utgång'],
             ['Utdelning', '', '', '', '', '-200 000', '', '-200 000']])
    await p.do('ek:ratta')
    field = '#ek-utdelning-BalanseratResultat'
    await p.sees('Rätta raderna makes the rows fields, with the keyboard in the first', "[document.activeElement.closest('#bygg-eget-kapital') !== null && document.activeElement.tagName, __v('ek-utdelning-BalanseratResultat')]", ['INPUT', '-200 000'])
    p.check('  only where a row can have an amount', await p.ev("[...document.querySelectorAll('#bygg-eget-kapital tr[data-nyckel=utdelning] input')].map((i) => i.dataset.kolumn)"), ['Overkursfond', 'BalanseratResultat', 'AretsResultatEgetKapital'])
    await p.ev(f"document.querySelector('{field}').__same = true")
    await p.type(field, '-150 000')
    await p.sees('while an amount is typed the sum and what is missing follow, and the field is not drawn again under the keyboard',
                 "[__t('#bygg-eget-kapital tr[data-nyckel=utdelning] [data-totalt]'), __t('#bygg-ek-skillnad'), document.activeElement.__same]",
                 ['-150 000', 'Balanserat resultat: det fattas -50 000 kr för att raderna ska gå från ingående till utgående belopp.', True])
    p.check('  and it is on the list of what is missing', await p.ev("__all('#bygg-brister li').some((t) => t.includes('50 000'))"))
    await p.type(field, '15o ooo')
    await p.sees('what is no number is said to be none, by the field\'s name, and the field marked',
                 "[__all('#bygg-brister li').filter((t) => t.includes('15o')), document.activeElement.getAttribute('aria-invalid')]",
                 [['”15o ooo” går inte att läsa som ett tal (Utdelning, Balanserat resultat). Visa'], 'true'])
    await p.type('#bygg-koppling select[data-konto="4010"]', 'OvrigaExternaKostnader')
    await p.do('bygg:forslaget', '[data-konto="4010"]')
    await p.sees('  and is still there, with what is said of it, when the page is drawn again after something else',
                 f"[__v('ek-utdelning-BalanseratResultat'), __all('#bygg-brister li').filter((t) => t.includes('15o')).length]", ['15o ooo', 1])
    await p.type(field, '−200000')
    await p.sees('a minus and an amount typed otherwise are read', "[__t('#bygg-eget-kapital tr[data-nyckel=utdelning] [data-totalt]'), __t('#bygg-ek-skillnad'), document.activeElement.hasAttribute('aria-invalid')]", ['-200 000', '', False])

    # --- a row more, a row less -------------------------------------------------------------------------------------------------
    await p.type('#bygg-eget-kapital .ar-fler', 'tillskott')
    await p.sees('a row is added where it stands in the document, with the keyboard in it', f"[{equity}.map((r) => r[0]).includes('Erhållna aktieägartillskott'), document.activeElement.id]", [True, 'ek-tillskott-BalanseratResultat'])
    await p.type('#ek-tillskott-BalanseratResultat', '30 000')
    await p.type(field, '-230 000')
    await p.sees('  and counts', "__t('#bygg-ek-skillnad')", '')
    await p.do('ek:klar')
    await p.sees('Klar shows the rows as they will be printed, and which of them are corrected: those that were changed', f"{equity}.filter((r) => /rättad/.test(r[0])).map((r) => [r[0], r[5]])",
                 [['Utdelning rättad', '-230 000'], ['Erhållna aktieägartillskott rättad', '30 000']])
    await p.do('ek:ratta')
    fields = "[...document.querySelectorAll('#bygg-eget-kapital tbody tr')].filter((r) => r.querySelector('input')).map((r) => r.dataset.nyckel)"
    await p.sees('Rätta raderna once more makes every row fields, not only those that are corrected', fields,
                 ['nyrakning', 'utdelning', 'tillskott', 'nyemission', 'reservfond', 'uppskrivning', 'arets'])
    p.check('  with the amounts they had', await p.ev("[__v('ek-utdelning-BalanseratResultat'), __v('ek-tillskott-BalanseratResultat'), __v('ek-arets-AretsResultatEgetKapital') !== '', __t('#bygg-ek-skillnad')]"), ['-230 000', '30 000', True, ''])
    await p.do('ek:klar')
    await p.sees('  and Klar with nothing changed leaves the same two corrected', f"{equity}.filter((r) => /rättad/.test(r[0])).map((r) => r[0])", ['Utdelning rättad', 'Erhållna aktieägartillskott rättad'])
    await p.do('ek:ratta')
    await p.do('ek:bort', '[data-nyckel="tillskott"]')
    await p.sees('a row taken away is gone, and what it left is missing', f"[{equity}.some((r) => /tillskott/.test(r[0])), __t('#bygg-ek-skillnad')]", [False, 'Balanserat resultat: det fattas 30 000 kr för att raderna ska gå från ingående till utgående belopp.'])
    await p.do('ek:aterstall')
    await p.sees('worked out from the books again, all is as it was', f"[{equity}.find((r) => r[0] === 'Utdelning'), __t('#bygg-ek-skillnad'), {equity}.some((r) => /rättad/.test(r[0]))]",
                 [['Utdelning', '', '', '', '', '-200 000', '', '-200 000'], '', False])
    await p.do('ek:ratta')
    await p.type(field, '2oo')
    await p.sees('an amount that cannot be read', "__all('#bygg-brister li').filter((t) => t.includes('2oo')).length", 1)
    await p.do('ek:klar')
    await p.sees('  is not complained of when its field is gone', f"[!!document.querySelector('{field}'), __all('#bygg-brister li').filter((t) => t.includes('2oo')).length]", [False, 0])

    # --- a note ----------------------------------------------------------------------------------------------------------------
    note = 'MaskinerAndraTekniskaAnlaggningar'
    table = f"__rows('#bygg-not-{note}')"
    buy = f'not-{note}-anskaffning-{note}ForandringAnskaffningsvardenInkop'
    sell = f'not-{note}-anskaffning-{note}ForandringAnskaffningsvardenForsaljningarUtrangeringar'
    p.check('a note goes from what there was to what there is, by what the vouchers say', await p.ev(table),
            [['Ingående anskaffningsvärden', '800 000'], ['Inköp', '350 000'], ['Försäljningar/utrangeringar', '-200 000'], ['Utgående anskaffningsvärden', '950 000'], ['Ingående avskrivningar', '-160 000'],
             ['Försäljningar/utrangeringar', '80 000'], ['Årets avskrivningar', '-190 000'], ['Utgående avskrivningar', '-270 000'], ['Redovisat värde', '680 000']])
    await p.do('not:ratta', f'[data-post="{note}"]')
    await p.need(f"!!document.getElementById('{buy}')", 'the note\'s fields')
    await p.ev(f"document.getElementById('{buy}').__same = true")
    await p.type(f'#{buy}', '340 000')
    await p.sees('a note corrected: its sums follow, and what it lacks to the balance sheet is said', f"[{table}.slice(-1)[0], __t('#bygg-not-{note} [data-skillnad]'), document.activeElement.__same]",
                 [['Redovisat värde', '670 000'], 'Noten slutar på 670 000 kr, balansräkningen på 680 000 kr.', True])
    await p.type(f'#{sell}', '-190 000')
    await p.sees('  until it is right', f"[{table}.slice(-1)[0], __t('#bygg-not-{note} [data-skillnad]')]", [['Redovisat värde', '680 000'], ''])
    move = f'not-{note}-anskaffning-{note}ForandringAnskaffningsvardenOmklassificeringar'
    await p.type(f'#bygg-not-{note} .ar-fler', f'anskaffning {note}ForandringAnskaffningsvardenOmklassificeringar')
    await p.sees('a row more is a field with the keyboard in it, in the place it has in the note', f"[document.activeElement.id, {table}.map((r) => r[0]).indexOf('Omklassificeringar')]", [move, 3])
    await p.type(f'#{move}', '5 000')
    await p.sees('  and counts', f"[{table}.slice(-1)[0], __t('#bygg-not-{note} [data-skillnad]')]", [['Redovisat värde', '685 000'], 'Noten slutar på 685 000 kr, balansräkningen på 680 000 kr.'])
    await p.type(f'#{move}', '')
    await p.type('#bygg-exceptionell-OvrigaRorelsekostnader', True)
    await p.type(f'#bygg-not-kommentar-{note}', 'En svarv är utlånad.')
    await p.do('not:klar', f'[data-post="{note}"]')
    await p.sees('  and Klar says that it is corrected by hand, with its comment left and the keyboard still at the note',
                 f"[__t('#bygg-not-{note} .ar-note-inline'), __v('bygg-not-kommentar-{note}'), document.activeElement.textContent, document.activeElement.dataset.post]", ['Konto 1210, 1219, rättad av dig', 'En svarv är utlånad.', 'Rätta noten', note])
    p.check('  a row left without an amount is not printed', await p.ev(f"{table}.map((r) => r[0]).includes('Omklassificeringar')"), False)
    ticked = "document.getElementById('bygg-exceptionell-OvrigaRorelsekostnader').checked"
    p.check('  what is ticked elsewhere is still ticked', await p.ev(ticked))
    await p.do('ek:ratta')
    await p.type(field, '-150 000')
    await p.do('ek:klar')

    # --- in the document --------------------------------------------------------------------------------------------------------------
    await p.press('#bygg-visning summary')
    await p.sees('the document has the note as it was corrected', "[/Inköp ?340 000/, /En svarv är utlånad\\./, /Inköp ?350 000/].map((t) => t.test(__frame('bygg-ram')))", [True, True, False])
    kept = await p.ev("(KVOT_ARSRED_UTKAST.spara(), __drafts().length)")
    await p.load()
    await p.do('utkast:aterta')
    await p.need(f'!!{UI}.modell', 'the draft')
    p.check('and so has the draft, when the page is opened again', [kept, await p.ev(f"[{table}[1], __t('#bygg-not-{note} .ar-note-inline'), __v('bygg-not-kommentar-{note}')]")],
            [1, [['Inköp', '340 000'], 'Konto 1210, 1219, rättad av dig', 'En svarv är utlånad.']])
    p.check('  with the row of equity that was corrected, and what was ticked', await p.ev(f"[{equity}.filter((r) => /rättad/.test(r[0])).map((r) => [r[0], r[5]]), {ticked}]"), [[['Utdelning rättad', '-150 000']], True])
    await p.do('not:aterstall', f'[data-post="{note}"]')
    await p.sees('worked out from the books again, the note is as it was', f"{table}[1]", ['Inköp', '350 000'])
    await p.do('not:ratta', f'[data-post="{note}"]')
    await p.do('not:klar', f'[data-post="{note}"]')
    await p.sees('a note opened and left as it was is not corrected', f"[__t('#bygg-not-{note} .ar-note-inline'), __all('#bygg-not-{note} .ar-btn-row button')]", ['Konto 1210, 1219', ['Rätta noten']])
    await p.do('not:ratta', f'[data-post="{note}"]')
    await p.read('workshop-changed.se')
    p.check('  nor is one that is open when new books are read: it is worked out from them', await p.ev(f"[{table}[1], {table}.slice(-1)[0], __t('#bygg-not-{note} .ar-note-inline'), __t('#bygg-not-{note} [data-skillnad]')]"),
            [['Inköp', '360 000'], ['Redovisat värde', '690 000'], 'Konto 1210, 1219', ''])
    p.check('  while the equity that was corrected still is', await p.ev(f"{equity}.filter((r) => /rättad/.test(r[0])).map((r) => r[0])"), ['Utdelning rättad'])
    await p.do('ek:ratta')
    await p.do('ek:bort', '[data-nyckel="nyemission"]')
    await p.type('#ek-utdelning-Overkursfond', '3x0')
    complained = "[!!document.getElementById('ek-utdelning-Overkursfond'), __all('#bygg-brister li').filter((t) => t.includes('3x0')).length]"
    await p.sees('an amount that cannot be read, in a part of the equity', complained, [True, 1])
    await p.type('#bygg-koppling select[data-konto="2097"]', 'BalanseratResultat')
    await p.sees('  is not complained of when that part is gone, with its account moved to another', complained, [False, 0])


MISSING = "__all('#bygg-brister li').map((t) => t.replace(/ Visa$/, ''))"


async def part_document(p):
    await p.open()
    await p.read('consultant.se', 'consultant-older.se')
    p.check('what is missing is a list, and no field is marked before anybody has tried', await p.ev(f"[{MISSING}.length > 5, document.querySelectorAll('.saknas').length, __shown('#bygg-komplett')]"), [True, 0, False])
    await p.press('#bygg-fler-noter details:has(#bygg-eventual) > summary')
    await p.type('#bygg-eventual', 'femtio tusen')
    await p.sees('  but an amount that is no number is said to be none at once, and its field is marked',
                 f"[{MISSING}.filter((t) => t.includes('femtio tusen')).length, [...document.querySelectorAll('.saknas')].map((e) => [e.id, e.getAttribute('aria-invalid')])]", [1, [['bygg-eventual', 'true']]])
    await p.ev("document.getElementById('bygg-eventual').closest('details').open = false")
    await p.press('#bygg-brister button[data-falt="bygg-eventual"]')
    await p.sees('  and Visa opens what it is folded in', "[document.activeElement.id, __shown('#bygg-eventual')]", ['bygg-eventual', True])
    await p.type('#bygg-eventual', '')
    await p.sees('  until it is one, or gone', "document.querySelectorAll('.saknas, [aria-invalid]').length", 0)
    await p.do('bygg:generera')
    await p.sees('a document that lacks something is not written: the fields are marked, and the keyboard is at the list',
                 "[document.querySelectorAll('#del-a-steg .saknas').length > 4, document.activeElement.id, __shown('#bygg-resultat'), document.getElementById('bygg-hamta-knapp').disabled, document.getElementById('bygg-anvand').disabled]",
                 [True, 'bygg-brister-rubrik', False, True, True])
    first = await p.ev("document.querySelector('#bygg-brister button').dataset.falt")
    await p.press('#bygg-brister button')
    await p.sees('  Visa goes to the field', "[document.activeElement.id, (() => { const r = document.activeElement.getBoundingClientRect(); return r.top > document.getElementById('ar-steg').getBoundingClientRect().bottom && r.bottom < innerHeight; })()]", [first, True])

    # --- filled in, a field at a time ---------------------------------------------------------------------------------------------
    words = {**asked(WORDS['consultant']), 'bygg-nyckeltal': ''}
    signing = {name: words.pop(name) for name in list(words) if name.startswith('bygg-intyg-')}
    await p.type('#bygg-sate', words.pop('bygg-sate'))
    await p.sees('a field filled in is no longer marked, nor on the list', f"[document.getElementById('bygg-sate').classList.contains('saknas'), {MISSING}.some((t) => /säte/i.test(t))]", [False, False])
    await p.fill(words, WORDS['people'])
    await p.fill(signing)
    await p.sees('with all of it filled in nothing is missing', f'[{MISSING}, __shown("#bygg-komplett"), document.querySelectorAll("#ar-steg .ar-kvar:not([hidden])").length]', [[], True, 0])
    p.check('  the one who signs first is the one who certifies', await p.ev("['tilltalsnamn', 'efternamn', 'roll'].map((n) => __v('bygg-intyg-' + n))"), ['Kim', 'Ek', 'Styrelseledamot'])
    p.check('  and what a dividend and a meeting ask for has been asked for', await p.ev("['#bygg-yttrande-ruta', '#bygg-intyg-ruta', '#bygg-intyg-beslut-ruta'].filter(__shown)"), ['#bygg-yttrande-ruta', '#bygg-intyg-ruta'])
    await p.type('#bygg-intyg-godkant', 'nej')
    await p.sees('  a meeting that decided otherwise is asked what it decided', f"[__shown('#bygg-intyg-beslut-ruta'), {MISSING}.length]", [True, 1])
    await p.type('#bygg-intyg-godkant', 'ja')
    p.check('  the last days are counted', await p.ev("__t('#bygg-dagar')"), 'Årsstämman ska hållas senast 2026-12-31. Handlingen ska ha kommit in till Bolagsverket inom en månad från stämman, alltså senast 2026-11-28. Kommer den in efter 2027-01-31 tas en förseningsavgift ut.')
    p.check('  and the dividend is told by the share, and what is left of the profit', await p.ev("[__t('#bygg-per-aktie'), __t('#bygg-disp-summa'), __t('#bygg-disp-nyrakning')]"), ['200 kronor per aktie.', '1 348 054', '1 148 054'])

    # --- written ---------------------------------------------------------------------------------------------------------------------
    await p.do('bygg:generera')
    await p.sees('the document is written, and shown', "[__t('#bygg-resultat .ar-ok-mark').replace(/, [\\d,]+ kB\\.$/, ''), document.getElementById('bygg-visning').open, /Fastställelseintyg/.test(__frame('bygg-ram'))]",
                 ['Handlingen är skriven: arsredovisning-5599999983-2026-06-30.xhtml', True, True])
    await p.press('#bygg-hamta-knapp')
    await p.sees('Hämta opens a menu, with the keyboard on its first', "[__shown('#bygg-hamta-meny'), __all('#bygg-hamta-meny button'), document.activeElement.textContent]", [True, ['iXBRL', 'Word', 'PDF'], 'iXBRL'])
    for name, at in (('ArrowDown', 'Word'), ('End', 'PDF'), ('ArrowDown', 'iXBRL'), ('ArrowUp', 'PDF'), ('Home', 'iXBRL')):
        await p.key(name)
        p.check(f'  {name}: {at}', await p.ev('document.activeElement.textContent'), at)
    await p.key('Enter')
    name, data, kind = await p.saved()
    p.check('the file saved is, to the byte, what the rule files write from the same books and words', [name, kind, first_difference(data.decode('utf-8'), read('expected-consultant.xhtml'))],
            ['arsredovisning-5599999983-2026-06-30.xhtml', 'application/xhtml+xml;charset=utf-8', None])
    p.check('  and the menu is closed', await p.ev("__shown('#bygg-hamta-meny')"), False)

    for n, (label, ending) in enumerate((('docx', '.docx'), ('pdf', '.pdf'))):
        await p.press('#bygg-hamta-knapp')
        await p.do(f'bygg:{label}')
        name, data, _ = await p.saved(n + 1)
        if label == 'docx':
            text = plain(' '.join(t.text or '' for t in ET.fromstring(zipfile.ZipFile(io.BytesIO(data)).read('word/document.xml')).iter('{http://schemas.openxmlformats.org/wordprocessingml/2006/main}t')))
            whole = all(t in text for t in ('Årsredovisning', '2 214 601', 'Bolaget säljer konsulttjänster.', 'Jag intygar att'))
        else:
            whole = data.startswith(b'%PDF-1.') and data.rstrip().endswith(b'%%EOF') and len(re.findall(rb'/Type /Page\b', data)) >= 4
        p.check(f'the {ending[1:]} copy is one', [name, whole], [f'arsredovisning-5599999983-2026-06-30{ending}', True])

    # --- changed afterwards ------------------------------------------------------------------------------------------------------------
    await p.type('#bygg-ort', '')
    await p.sees('something taken away again, the file cannot be had: it would not say what the form says',
                 "[__t('#bygg-resultat'), document.getElementById('bygg-hamta-knapp').disabled, document.getElementById('bygg-anvand').disabled, __v('bygg-ort')]",
                 ['Handlingen är inte komplett längre. Den går att hämta igen när uppgiften ovan är ifylld.', True, True, ''])
    await p.type('#bygg-ort', 'Enköping')
    await p.sees('put back, it is written again with what it says now', "[/^Handlingen är skriven/.test(__t('#bygg-resultat')), /Enköping den 2026-10-05/.test(__frame('bygg-ram'))]", [True, True])
    at = await p.ev("(() => { const d = document.getElementById('bygg-ram').contentDocument; d.scrollingElement.scrollTop = 900; return d.scrollingElement.scrollTop; })()")
    await p.type('#bygg-verksamhet', 'Bolaget säljer mycket.')
    await p.sees('the preview follows what is typed, and stays where one is reading', "[__frame('bygg-ram').includes('Bolaget säljer mycket.'), document.getElementById('bygg-ram').contentDocument.scrollingElement.scrollTop]", [True, at])
    await p.press('#visa-taggar')
    await p.sees('what is tagged is shown when asked for', "getComputedStyle(document.getElementById('bygg-ram').contentDocument.getElementsByTagNameNS('*', 'nonFraction')[0]).backgroundColor !== 'rgba(0, 0, 0, 0)'")

    # --- more than one to sign ----------------------------------------------------------------------------------------------------------
    await p.press('#bygg-lagg-till')
    await p.sees('another to sign: a row more, the keyboard in it', "[document.querySelectorAll('.bygg-person').length, document.activeElement === document.querySelector('.bygg-person:nth-child(2) .bygg-tilltalsnamn')]", [2, True])
    await p.type('.bygg-person:nth-child(2) .bygg-tilltalsnamn', 'Robin')
    await p.type('.bygg-person:nth-child(2) .bygg-efternamn', 'Al')
    await p.type('.bygg-person:nth-child(2) .bygg-roll', 'Styrelseledamot')
    await p.sees('  and in the document', "__frame('bygg-ram').includes('Robin Al')")
    await p.do('bygg:ta-bort-person', '[aria-label="Ta bort underskriften"]')
    await p.sees('one taken away is gone, the other left', "[document.querySelectorAll('.bygg-person').length, __v(document.querySelector('.bygg-tilltalsnamn').id)]", [1, 'Robin'])

    # --- to part B ---------------------------------------------------------------------------------------------------------------------
    await p.press('#bygg-anvand')
    await p.sees('the document goes on to part B, which finds nothing wrong with it', "[/^Inga fel, \\d+ i ordning$/.test(__t('#findings-count')), __facts('#file-summary')['Företag'], __v('orgnr')]", [True, 'Exempelkonsult i Uppsala AB, 559999-9983', '5599999983'])
    await p.sees('  which the page has gone on to', "(() => { const top = document.getElementById('del-b').getBoundingClientRect().top; return top >= 0 && top < innerHeight / 3; })()")


def read(name):
    with open(os.path.join(FILES, name), encoding='utf-8') as f:
        return f.read()


def plain(text):
    return re.sub(r'[\s\u00a0\u202f]+', ' ', text.replace('\u2212', '-'))


def first_difference(got, want):
    """None where two texts are the same, or the first place where they are not."""
    if got == want:
        return None
    at = next((i for i, (a, b) in enumerate(zip(got, want)) if a != b), min(len(got), len(want)))
    return f'at {at}: {got[max(0, at - 40):at + 60]!r} for {want[max(0, at - 40):at + 60]!r}'


OFFERED = "__rows('#tidigare-resultat .tidigare tbody').map((r) => r.slice(1))"
TICKED = "[...document.querySelectorAll('#tidigare-resultat input[data-index]')].map((i) => [__plain(document.querySelector(`label[for=${i.id}]`).textContent), i.checked])"


async def part_lastyear(p):
    await p.open()
    # --- a report before the books ----------------------------------------------------------------------------------------------
    since = await p.ev('window.__said.length')
    await p.choose('#bygg-drop', 'last-year.xhtml')
    p.check('last year\'s report before the books: it is said that it waits for them', await p.said(since), ['info', 'last-year.xhtml läses när bokföringen är inläst. Först då vet sidan vad som fattas.'])
    await p.read('consultant.se')
    await p.sees('  and it is read when they are there', "__t('#tidigare-resultat .ar-note-inline')", 'last-year.xhtml, läst ur taggarna. 1 uppgift står redan likadant här.')
    offered = {row[0]: row[1:] for row in await p.ev(OFFERED)}
    p.check('what it has to offer is a list, each with its value and where it is from', [offered.get(k) for k in ('Säte', 'Allmänt om verksamheten', 'Underskrifter', 'Medelantalet anställda, föregående år')],
            [['Uppsala', 'taggat'], ['Bolaget säljer konsulttjänster i Uppsala.', 'taggat'], ['Kim Ek (Styrelseledamot)', 'taggat'], ['2', 'taggat']])
    p.check('  nothing of it is in the fields yet', await p.ev("[__v('bygg-sate'), __v('bygg-verksamhet'), __v('bygg-ar2-netto')]"), ['', '', ''])
    p.check('its amounts are those of the year before in the books', await p.ev("__t('#tidigare-jamforelse')"), 'Jämförelseåret är detsamma som i filen: 32 belopp stämmer.')
    p.check('a text the page has written itself is not offered in its place without being asked', dict(await p.ev(TICKED)).get('Redovisningsprinciper'), False)

    # --- some of it used ----------------------------------------------------------------------------------------------------------
    n = await p.ev(f"{TICKED}.findIndex(([t]) => t === 'Ort för underskriften')")
    await p.press(f'#forslag-{n}')
    ticked = await p.ev(f"{TICKED}.filter(([, on]) => on).length")
    await p.do('tidigare:anvand')
    await p.sees('those ticked are filled in, marked as from last year', "['bygg-sate', 'bygg-verksamhet', 'bygg-ar2-netto', 'bygg-ar3-soliditet', 'bygg-anstallda-fg'].map((id) => [__v(id), KVOT_ARSRED_KALLA.kalla(id)])",
                 [[v, 'fjolaret-taggat'] for v in ('Uppsala', 'Bolaget säljer konsulttjänster i Uppsala.', '1 265', '89,2', '2')])
    p.check('  in words beside their names', await p.ev("['bygg-sate', 'bygg-verksamhet', 'bygg-anstallda-fg'].map(__label)"), ['fjolåret'] * 3)
    p.check('  the people too, and what was not ticked is not', await p.ev("[document.querySelector('.bygg-efternamn').value, document.querySelector('.bygg-roll').value, __v('bygg-ort'), __v('bygg-principer').slice(0, 26)]"), ['Ek', 'Styrelseledamot', '', 'Årsredovisningen är upprät'])
    p.check('  how many is said, and the rest are still offered, with nothing to press before one is ticked',
            await p.ev(f"[__said.slice(-1)[0], {OFFERED}.map((r) => r[0]), document.querySelector('[data-on-click=\"tidigare:anvand\"]').disabled]"), [['success', f'{ticked} uppgifter är inlagda.'], ['Redovisningsprinciper', 'Ort för underskriften'], True])

    # --- from Word and PDF ---------------------------------------------------------------------------------------------------------
    for name, words in (('last-year.docx', 'last-year.docx, tolkad ur texten i Word-filen.'), ('last-year.pdf', 'last-year.pdf, tolkad ur texten i PDF-filen.')):
        await p.type('#bygg-sate', '')
        await p.type('#bygg-verksamhet', 'Min egen text.')
        await p.choose('#tidigare-drop', name)
        await p.sees(f'{name}: read from its text', "__t('#tidigare-resultat .ar-note-inline')", lambda got: isinstance(got, str) and got.startswith(words))
        p.check('  offers what is not already so, and nothing in the place of what was typed by hand',
                [dict(await p.ev(TICKED)).get(k) for k in ('Säte', 'Allmänt om verksamheten', 'Medelantalet anställda, föregående år')], [True, False, None])
        p.check('  how many are the same already is said', bool(re.search(r'\d+ uppgifter står redan likadant här\.', await p.ev("__t('#tidigare-resultat .ar-note-inline')"))))
        await p.do('tidigare:anvand')
        await p.sees('  and what is used is marked as read from text', "[__v('bygg-sate'), KVOT_ARSRED_KALLA.kalla('bygg-sate'), __label('bygg-sate'), __v('bygg-verksamhet')]", ['Uppsala', 'fjolaret-text', 'fjolåret, tolkat', 'Min egen text.'])

    # --- one that differs, one of another company -----------------------------------------------------------------------------------
    await p.choose('#tidigare-drop', 'last-year-differs.xhtml')
    await p.sees('an amount that is another in the report is shown with both', "[__t('#tidigare-jamforelse summary'), __rows('#tidigare-jamforelse tbody')]",
                 ['1 av 32 belopp för jämförelseåret skiljer sig från filens', [['Summa kassa och bank', '123 456', '611 094']]])
    await p.type('#bygg-koppling select[data-konto="1930"]', 'KortfristigaPlaceringarExklAndelarKoncernforetag')
    await p.sees('  and the list follows when an account is moved', "[...document.querySelectorAll('#tidigare-jamforelse tbody tr')].length > 1")
    await p.do('bygg:forslaget', '[data-konto="1930"]')
    await p.type('#bygg-verksamhet', '')
    await p.choose('#tidigare-drop', 'last-year-markup.xhtml')
    await p.sees('markup written as text in somebody\'s report is text here', "(__rows('#tidigare-resultat .tidigare tbody').find((r) => r[1] === 'Allmänt om verksamheten') || [])[2]",
                 'Bolaget säljer "><img src=x onerror="window.__ran=4"> i Uppsala.')
    p.check('  and nothing of it is run', await p.ev("[window.__ran || 0, document.querySelectorAll('#arsred [onerror]').length]"), [0, 0])
    await p.read('neighbour.se')
    await p.choose('#tidigare-drop', 'last-year.xhtml')
    await p.sees('another company\'s report is said to be that, and its amounts are not compared, though the years are the same', "[__all('#tidigare-resultat .ar-info-list li')[0], __t('#tidigare-jamforelse')]",
                 ['Filen gäller Exempelkonsult i Uppsala AB, 559999-9983, och inte bolaget i bokföringen.', ''])
    await p.choose('#tidigare-drop', 'last-year.docx')
    await p.sees('  so is its report in Word, and nothing of it is ticked beforehand', f"[__all('#tidigare-resultat .ar-info-list li')[0], {TICKED}.length > 5, {TICKED}.filter(([, on]) => on).length, document.querySelector('[data-on-click=\"tidigare:anvand\"]').disabled]",
                 ['Filen gäller 559999-9983, och inte bolaget i bokföringen.', True, 0, True])
    for name, words in (('letter.txt', 'Sidan läser årsredovisningar som iXBRL (.xhtml), Word (.docx) och PDF.'), ('not-xhtml.xhtml', 'Filen går inte att läsa: den är inte giltig XHTML.')):
        await p.choose('#tidigare-drop', name)
        await p.sees(f'{name} is said to be none', "__t('#tidigare-resultat')", words)
    p.check('the reader of PDF files is asked for, and nothing else outside', p.hosts(), [f'127.0.0.1:{HTTP}', 'cdnjs.cloudflare.com'])


KEEP = "(() => { window.dispatchEvent(new Event('pagehide')); return __drafts(); })()"


async def part_drafts(p):
    await p.open()
    await p.read('consultant-last.se')
    await p.fill({'bygg-sate': 'Uppsala', 'bygg-verksamhet': 'Rådgivning.', 'bygg-anstallda': '2', 'bygg-antal-aktier': '1000', 'bygg-ort': 'Uppsala', 'bygg-datum': '2025-10-03', 'bygg-handelser': 'Ny kund.'}, WORDS['people'])
    await p.type('#bygg-koppling select[data-konto="6530"]', 'OvrigaRorelsekostnader')
    await p.sees('what is typed is kept in the browser as one goes, and it is said when', "/^Sparat i webbläsaren \\d\\d:\\d\\d\\.$/.test(__t('#utkast-status'))")
    p.check('  a draft for the company and its year', await p.ev(KEEP), ['kvot-arsred-utkast:5599999983:2025-06-30'])
    p.check('  with where each text in it is from, and nothing of what is no text of it',
            await p.ev("(() => { const { falt, kallor } = JSON.parse(localStorage.getItem('kvot-arsred-utkast:5599999983:2025-06-30')); return [kallor['bygg-sate'], Object.keys(kallor).filter((id) => !falt[id])]; })()"), ['manuellt', []])
    work = "[KVOT_ARSRED_BYGG_UI.falt(), KVOT_ARSRED_BYGG_UI.personer(), Object.fromEntries(Object.entries(KVOT_ARSRED_KALLA.alla()).filter(([id]) => /^bygg-/.test(id)))]"
    before = await p.ev(work)
    await p.press('#bygg-fler-noter details:has(#bygg-ovrigt) > summary')
    await p.type('#bygg-ovrigt', 'Sista ordet.')
    await p.load()
    await p.sees('opened again, the page has it on a list, and nothing of it in the fields', "[__all('#utkast-lista .namn b'), __all('#utkast-lista button'), __shown('#del-a-steg')]",
                 [['Exempelkonsult i Uppsala AB, 2025-06-30'], ['Fortsätt', 'Ta bort'], False])
    await p.do('utkast:slang')
    await p.sees('Ta bort takes it from the browser, with a way to undo it under the keyboard', "[__drafts(), document.activeElement.textContent, __t('#utkast-lista .namn')]", [[], 'Ångra', 'Exempelkonsult i Uppsala AB, 2025-06-30 borttaget'])
    await p.do('utkast:angra')
    await p.sees('  which brings it back', "[__drafts().length, __all('#utkast-lista button')]", [1, ['Fortsätt', 'Ta bort']])
    await p.do('utkast:aterta')
    await p.need(f'!!{UI}.modell', 'the draft')
    before[0]['bygg-ovrigt'], before[2]['bygg-ovrigt'] = 'Sista ordet.', 'manuellt'
    p.check('Fortsätt brings back every field and everybody, to the last word typed before the page was closed, and where each is from', await p.ev(work), before)
    p.check('  a note with something in it is not folded', await p.ev("[__shown('#bygg-ovrigt'), __shown('#bygg-eventual')]"), [True, False])
    p.check('  the account that was moved, too', await p.ev(f"[{ACCOUNT}.slice(4), {STATE_OF_LIST}]"), [['Övriga rörelsekostnader', 'ditt val återställ'], False])

    # --- to a file, and back --------------------------------------------------------------------------------------------------------------
    await p.do('utkast:till-fil')
    name, data, _ = await p.saved()
    p.check('a draft is saved to a file', name, 'arsredovisning-utkast-exempelkonsult-i-uppsala-ab-2025-06-30.json')
    with open(os.path.join(FILES, 'kept.json'), 'wb') as f:
        f.write(data)
    await p.do('bygg:rensa')
    await p.ev('localStorage.clear()')
    since = await p.ev('window.__said.length')
    await p.choose('[data-on-click="utkast:oppna"]', 'kept.json')
    p.check('  and opened from it, on a computer that has never seen it', [await p.said(since), await p.ev(work), await p.ev('__drafts().length')], [['success', 'kept.json är öppnad.'], before, 1])

    # --- the year after -------------------------------------------------------------------------------------------------------------------
    said = await p.read('consultant.se')
    p.check('the next year\'s books: what is the same from year to year is kept, and what is the year\'s own is empty',
            await p.ev("['sate', 'verksamhet', 'antal-aktier', 'ort', 'handelser', 'datum', 'ovrigt', 'anstallda', 'anstallda-fg', 'ar-tom', 'fg-tom', 'ar2-tom', 'ar2-netto'].map((n) => __v('bygg-' + n))"),
            ['Uppsala', 'Rådgivning.', '1000', 'Uppsala', '', '', '', '', '2', '2026-06-30', '2025-06-30', '2024-06-30', '1 265'])
    p.check('  who signs, and the account that was moved, are kept as well', await p.ev(f"[document.querySelector('.bygg-efternamn').value, {ACCOUNT}.slice(4), KVOT_ARSRED_KALLA.kalla('bygg-sate')]"), ['Ek', ['Övriga rörelsekostnader', 'ditt val återställ'], 'forra'])
    p.check('  and it is said', said, [['success', 'Räkenskapsåret som slutar 2026-06-30 är inläst. Texterna från året före följer med, och det som hör till året är tomt.']])
    p.check('  the year before is still a draft of its own', await p.ev(KEEP), ['kvot-arsred-utkast:5599999983:2025-06-30', 'kvot-arsred-utkast:5599999983:2026-06-30'])
    await p.ev("localStorage.removeItem('kvot-arsred-utkast:5599999983:2026-06-30')")
    await p.load()
    await p.read('consultant.se')
    p.check('the same when the page was closed in between and only last year\'s draft is there', await p.ev("[__v('bygg-verksamhet'), __v('bygg-datum'), __v('bygg-anstallda-fg'), __v('bygg-ar-tom')]"), ['Rådgivning.', '', '2', '2026-06-30'])

    await p.ev(KEEP)
    await p.load()
    await p.read('consultant-renamed.se')
    p.check('a new export after the page was closed: the texts are the draft\'s, and what the books say is the books\'', await p.ev("[__v('bygg-verksamhet'), __v('bygg-foretagsnamn'), KVOT_ARSRED_KALLA.kalla('bygg-foretagsnamn')]"),
            ['Rådgivning.', 'Exempelkonsult i Knivsta AB', 'bokforing'])

    # --- a draft of the first version -------------------------------------------------------------------------------------------------------
    await p.do('bygg:rensa')          # and not only cleared from the browser: work on the page is kept once more as it closes
    await p.sees('the last worked on is first on the list', "__all('#utkast-lista .namn b')", ['Exempelkonsult i Knivsta AB, 2026-06-30', 'Exempelkonsult i Uppsala AB, 2025-06-30'])
    await p.ev(f"(localStorage.clear(), localStorage.setItem('kvot-arsred-utkast', {json.dumps(read('first-version.json'))}))")
    await p.load()
    p.check('the one draft of the page\'s first version has a place of its own', await p.ev("[__drafts(), __all('#utkast-lista .namn b')]"), [['kvot-arsred-utkast:5599999983:2026-06-30'], ['Exempelkonsult i Uppsala AB, 2026-06-30']])
    await p.do('utkast:aterta')
    await p.need(f'!!{UI}.modell', 'the draft')
    p.check('  and opens, with its texts and people, the page\'s own words as they are now, and the account it had moved',
            await p.ev(f"[__v('bygg-verksamhet'), document.querySelector('.bygg-tilltalsnamn').value, /Bokföringsnämndens allmänna råd/.test(__v('bygg-principer')), {ACCOUNT}[4], {NET}, __v('typ')]"),
            ['Text ur ett gammalt utkast.', 'Kim', True, 'Övriga rörelsekostnader', ['2 214 601', '1 987 350'], 'arsredovisning_komplett'])
    p.check('  its texts said to be from a draft, since it did not note where they were from', await p.ev("['bygg-verksamhet', 'bygg-principer', 'bygg-foretagsnamn'].map(__label)"), ['utkast', 'förval', 'bokföringen'])

    # --- no drafts ---------------------------------------------------------------------------------------------------------------------------
    for name in ('wrong.json', 'broken.json', 'letter.txt'):
        since = await p.ev('window.__said.length')
        await p.choose('[data-on-click="utkast:oppna"]', name)
        p.check(f'{name} is said to be no draft, and what is there is left', [await p.said(since), await p.ev("__v('bygg-verksamhet')")], [['error', 'Filen är inte ett utkast från den här sidan.'], 'Text ur ett gammalt utkast.'])
    await p.do('bygg:rensa')
    since = await p.ev('window.__said.length')
    await p.choose('[data-on-click="utkast:oppna"]', 'hostile.json')
    await p.said(since)
    await p.press('#bygg-uppstallning .ar-oppna')
    await p.frame()
    p.check('a draft that would put an account under something that is no item has it where it belongs', await p.ev(f"[{ACCOUNT}.slice(4), {UI}.egnaRader.length, Object.keys({UI}.egnaNoter).length]"), [['Övriga externa kostnader', 'taxonomin'], 0, 0])
    await p.do('ek:ratta')
    await p.do('not:ratta')
    await p.frame()
    p.check('a draft is somebody\'s file: markup in it is text, wherever it stands', await p.ev("[window.__ran || 0, document.querySelectorAll('[onerror]').length, __v('bygg-sate').slice(0, 6), __v(document.querySelector('.bygg-roll').id).slice(0, 6), __facts('#bygg-kalla')['Källa'].includes('<img')]"), [0, 0, '"><img', '"><img', True])

    # --- work that is on the page when a file is opened -----------------------------------------------------------------------------------------
    await p.do('bygg:rensa')
    await p.read('newcomer.se')
    await p.ev("""(() => { const e = document.getElementById('bygg-sate'); e.value = 'Exempelby'; e.dispatchEvent(new Event('input', { bubbles: true }));
        return KVOT_ARSRED_UTKAST.oppnaFil(new File([%s], 'annat.json')); })()""" % json.dumps(read('first-version.json')))
    p.check('a draft opened from a file in the middle of something: that is kept to its last word', await p.ev("[__v('bygg-foretagsnamn'), JSON.parse(localStorage.getItem('kvot-arsred-utkast:5598888880:2025-12-31')).falt['bygg-sate']]"),
            ['Exempelkonsult i Uppsala AB', 'Exempelby'])

    # --- where nothing can be kept --------------------------------------------------------------------------------------------------------------
    await p.do('bygg:rensa')
    await p.ev("Storage.prototype.setItem = () => { throw new DOMException('full', 'QuotaExceededError'); }")
    await p.read('newcomer.se')
    await p.type('#bygg-sate', 'Exempelby')
    await p.sees('where the browser keeps nothing it is said, and a file is there instead', "__t('#utkast-status')", 'Arbetet sparas inte: webbläsaren tillåter inte lagring här. Spara utkastet till en fil.')


ASKED = "[document.getElementById('ar-fraga').open, __t('#ar-fraga-rubrik'), __t('#ar-fraga-text'), __all('#ar-fraga-svar button'), document.activeElement.textContent]"
DAY = r"replace(/\d{4}-\d\d-\d\d \d\d:\d\d/, 'DAY')"
KEPT = f"__all('#utkast-lista .namn').map((t) => t.{DAY})"
WRITTEN = "[__v('bygg-foretagsnamn'), __v('bygg-verksamhet'), __v('bygg-sate')]"
ASIDE = '[data-nyckel*=":undan:"]'


async def part_swaps(p):
    """What is written on the page, or kept in the browser, when something else takes its place."""
    await p.open()

    # --- a draft from a file, where the browser has another ------------------------------------------------------------------------------
    await p.read('consultant.se')
    await p.type('#bygg-verksamhet', 'Skrivet här.')
    await p.type('#bygg-sate', 'Knivsta')
    await p.ev(KEEP)
    await p.load()
    mine, other = ['Exempelkonsult i Uppsala AB', 'Skrivet här.', 'Knivsta'], ['Exempelkonsult i Uppsala AB', 'Text ur ett gammalt utkast.', 'Uppsala']
    since = await p.ev('window.__said.length')
    await p.choose('[data-on-click="utkast:oppna"]', 'first-version.json')
    p.check('a draft is opened from a file where the browser has another for the same company and year: it is said that the other is set aside',
            [re.sub(r'\d{4}-\d\d-\d\d \d\d:\d\d', 'DAY', str((await p.said(since))[1])), await p.ev(WRITTEN)],
            ['first-version.json är öppnad. Webbläsaren hade ett annat utkast för samma bolag och år, sparat DAY. Det är undanlagt och finns kvar bland utkasten.', other])
    await p.do('bygg:rensa')
    both = ['Exempelkonsult i Uppsala AB, 2026-06-30 sparat DAY', 'Exempelkonsult i Uppsala AB, 2026-06-30 sparat DAY, undanlagt för ett ur en fil']
    await p.sees('  both are on the list, and which is which', f'{KEPT}.sort()', both)
    p.check('  for a screen reader too', await p.ev(f"__plain(document.querySelector('{ASIDE}').getAttribute('aria-label')).{DAY}"), 'Fortsätt Exempelkonsult i Uppsala AB, 2026-06-30, undanlagt, sparat DAY')
    for words in (mine, other, mine):
        await p.do('utkast:aterta', ASIDE)
        await p.sees(f'Fortsätt on the one set aside brings it back, and sets the other aside: {words[1]}', WRITTEN, words)
        await p.ev(KEEP)
        await p.do('bygg:rensa')
        await p.sees('  and both are still there', f'{KEPT}.sort()', both)

    await p.do('utkast:aterta', ':not([data-nyckel*=":undan:"])')
    await p.sees('a draft that has its usual place is gone on with as before', WRITTEN, mine)
    await p.do('utkast:till-fil')
    _, data, _ = await p.saved()
    with open(os.path.join(FILES, 'own.json'), 'wb') as f:
        f.write(data)
    await p.load()
    since = await p.ev('window.__said.length')
    await p.choose('[data-on-click="utkast:oppna"]', 'own.json')
    p.check('a file that says what the browser\'s own draft does sets nothing aside', [await p.said(since), await p.ev(WRITTEN), await p.ev('__drafts().length')], [['success', 'own.json är öppnad.'], mine, 2])
    await p.ev(f"Object.keys(localStorage).filter((k) => k.includes(':undan:')).forEach((k) => localStorage.removeItem(k))")

    # --- no room for both ----------------------------------------------------------------------------------------------------------------
    await p.ev(KEEP)
    await p.load()
    kept = await p.ev('__drafts().map((k) => [k, localStorage.getItem(k)])')
    await p.ev("""(() => { const set = Storage.prototype.setItem;
        Storage.prototype.setItem = function (key, text) { if (key.includes(':undan:')) throw new DOMException('full', 'QuotaExceededError'); set.call(this, key, text); }; })()""")
    since = await p.ev('window.__said.length')
    await p.choose('[data-on-click="utkast:oppna"]', 'first-version.json')
    p.check('where there is no room for both the file is not opened, and it is said what to do',
            [await p.said(since), await p.ev(f'[!!{UI}.book, __drafts().map((k) => [k, localStorage.getItem(k)])]')],
            [['error', 'first-version.json är inte öppnad. Webbläsaren har redan ett annat utkast för samma bolag och år, och inte plats för båda. Spara det till en fil, ta bort det och öppna filen igen.'], [False, kept]])
    await p.load()
    await p.choose('[data-on-click="utkast:oppna"]', 'first-version.json')
    await p.need(f'!!{UI}.modell', 'the draft')
    await p.do('bygg:rensa')
    kept = await p.ev('__drafts().map((k) => localStorage.getItem(k)).sort()')
    await p.ev("""(() => { const set = Storage.prototype.setItem; let n = 0;
        Storage.prototype.setItem = function (key, text) { if (key.includes(':undan:') && !n++) throw new DOMException('full', 'QuotaExceededError'); set.call(this, key, text); }; })()""")
    since = await p.ev('window.__said.length')
    await p.do('utkast:aterta', ASIDE)
    p.check('  nor is one that was set aside brought back at the cost of the other', [await p.said(since), await p.ev(f'[!!{UI}.book, __drafts().map((k) => localStorage.getItem(k)).sort()]')],
            [['error', 'Webbläsaren har inte plats för båda utkasten för det året. Ta bort ett av dem eller något annat först.'], [False, kept]])

    # --- texts from a file, with no books in it --------------------------------------------------------------------------------------------
    await p.ev('localStorage.clear()')
    await p.load()
    await p.read('consultant.se')
    await p.type('#bygg-verksamhet', 'Skrivet här.')
    await p.ev(KEEP)
    await p.load()
    await p.ev("KVOT_ARSRED_UTKAST.oppnaFil(new File([JSON.stringify({ version: 1, falt: { 'bygg-verksamhet': 'Ur en fil.' } })], 'texter.json'))")
    await p.read('consultant.se')
    await p.ev(KEEP)
    p.check('a draft with texts only, opened before the books are read: the browser\'s own for the same company and year is set aside then',
            await p.ev("__drafts().map((k) => [k.split(':')[3] || '', JSON.parse(localStorage.getItem(k)).falt['bygg-verksamhet']])"), [['', 'Ur en fil.'], ['undan', 'Skrivet här.']])

    # --- companies without a number ------------------------------------------------------------------------------------------------------
    await p.ev('localStorage.clear()')
    await p.load()
    await p.read('consultant-numberless.se')
    await p.type('#bygg-verksamhet', 'Konsulten.')
    said = await p.read('neighbour-numberless.se')
    p.check('two companies without a number, with the same year: the second begins from the beginning', [said, await p.ev(WRITTEN)],
            [[['success', 'Granne i Exempelby AB är inläst. Arbetet med Exempelkonsult i Uppsala AB finns kvar bland utkasten.']], ['Granne i Exempelby AB', '', '']])
    await p.type('#bygg-verksamhet', 'Grannen.')
    await p.read('consultant-numberless.se')
    p.check('  and each has a draft of its own', [await p.ev("__v('bygg-verksamhet')"), await p.ev(f'{KEEP}.length')], ['Konsulten.', 2])
    await p.do('bygg:rensa')
    await p.ev("""(() => { const key = __drafts().find((k) => JSON.parse(localStorage.getItem(k)).falt['bygg-verksamhet'] === 'Grannen.');
        localStorage.setItem('kvot-arsred-utkast::2026-06-30', localStorage.getItem(key)); localStorage.removeItem(key); })()""")
    await p.load()
    p.check('  one kept when they shared a place is given its own', await p.ev("[__drafts().includes('kvot-arsred-utkast::2026-06-30'), __all('#utkast-lista .namn b').sort()]"),
            [False, ['Exempelkonsult i Uppsala AB, 2026-06-30', 'Granne i Exempelby AB, 2026-06-30']])
    await p.read('neighbour-numberless.se')
    p.check('  where its books find it', await p.ev("__v('bygg-verksamhet')"), 'Grannen.')


async def part_refused(p):
    """Where the browser keeps nothing: what is written is on the page and nowhere else, and is asked about before it goes."""
    await p.open()
    other = ['Exempelkonsult i Uppsala AB', 'Text ur ett gammalt utkast.', 'Uppsala']
    await p.ev("(localStorage.clear(), Storage.prototype.setItem = () => { throw new DOMException('full', 'QuotaExceededError'); })")
    await p.read('newcomer.se')
    said = await p.read('workshop.se')
    p.check('where the browser keeps nothing another company\'s books are read without a question when nothing is the person\'s own, and no draft is promised',
            [said, await p.ev(ASKED + '[0]')], [[['success', 'Verkstaden i Exempelstad AB är inläst.']], False])
    await p.type('#bygg-sate', 'Exempelstad')
    workshop = ['Verkstaden i Exempelstad AB', '', 'Exempelstad']
    question = [True, 'Arbetet är inte sparat', 'Webbläsaren kunde inte spara det du har skrivit för Verkstaden i Exempelstad AB. Går du vidare är det borta från sidan.',
                ['Spara till en fil och gå vidare', 'Gå vidare utan att spara', 'Avbryt'], 'Spara till en fil och gå vidare']
    since = await p.ev('window.__said.length')
    await p.choose('#bygg-drop', 'newcomer.se')
    await p.sees('  but what somebody has written is asked about first, with the keyboard on the answer that loses nothing', ASKED, question)
    p.check('  while it still stands there', await p.ev(WRITTEN), workshop)
    await p.press('#ar-fraga-svar button:last-child')
    await p.turn()
    await p.sees('  Avbryt leaves all as it was', f"[document.getElementById('ar-fraga').open, {WRITTEN}]", [False, workshop])
    await p.choose('#bygg-drop', 'newcomer.se')
    await p.sees('  the question comes again', ASKED, question)
    await p.key('Escape')
    await p.turn()
    await p.sees('  Esc is Avbryt', f"[document.getElementById('ar-fraga').open, {WRITTEN}, window.__said.length]", [False, workshop, since])
    files = await p.ev('window.__saved.length')
    await p.choose('#bygg-drop', 'newcomer.se')
    await p.sees('  and again', ASKED, question)
    await p.key('Enter')
    name, data, _ = await p.saved(files)
    await p.sees('  saved to a file, and gone on with: the file has what was written', WRITTEN, ['Nystartat i Exempelby AB', '', ''])
    p.check('    under the company\'s name and year', [name, json.loads(data)['falt']['bygg-sate'] if data else None], ['arsredovisning-utkast-verkstaden-i-exempelstad-ab-2025-12-31.json', 'Exempelstad'])
    p.check('    and nothing is said to be among the drafts', await p.settle(f'window.__said.slice({since})', lambda got: bool(got)), [['success', 'Nystartat i Exempelby AB är inläst.']])

    await p.type('#bygg-sate', 'Exempelby')
    newcomer = ['Nystartat i Exempelby AB', '', 'Exempelby']
    for what, begin, after in (('Börja om', lambda: p.do('bygg:rensa'), ['', '', '']),
                               ('a draft from a file', lambda: p.choose('[data-on-click="utkast:oppna"]', 'first-version.json'), other)):
        await begin()
        await p.sees(f'{what} asks the same', f'{ASKED}.slice(0, 2)', question[:2])
        await (p.press('#ar-fraga-svar button:last-child') if what == 'Börja om' else p.key('Escape'))      # Esc after another answer than Avbryt
        await p.turn()
        await p.sees('  Avbryt leaves it' if what == 'Börja om' else '  Esc leaves it, whatever was answered the last time', f"[document.getElementById('ar-fraga').open, {WRITTEN}]", [False, newcomer])
        if what == 'Börja om':
            await begin()
            await p.sees('  asked again', ASKED + '[0]', True)
            await p.press('#ar-fraga-svar button:nth-child(2)')
            await p.sees('  Gå vidare utan att spara goes on', f"[document.getElementById('ar-fraga').open, {WRITTEN}]", [False, after])
            await p.read('newcomer.se')
            await p.type('#bygg-sate', 'Exempelby')
    await p.choose('[data-on-click="utkast:oppna"]', 'first-version.json')
    await p.sees('  asked again', ASKED + '[0]', True)
    await p.press('#ar-fraga-svar button:nth-child(2)')
    await p.sees('  Gå vidare utan att spara goes on', f"[document.getElementById('ar-fraga').open, {WRITTEN}]", [False, other])

    await p.load()
    await p.ev("(localStorage.clear(), Storage.prototype.setItem = () => { throw new DOMException('full', 'QuotaExceededError'); })")
    await p.read('consultant-last.se')
    await p.type('#bygg-handelser', 'Ny kund.')
    await p.choose('#bygg-drop', 'consultant.se')
    await p.sees('the next year\'s books ask too, since what is the year\'s own is not taken along', f'{ASKED}.slice(0, 2)', question[:2])
    await p.press('#ar-fraga-svar button:last-child')
    await p.turn()
    await p.sees('  Avbryt leaves the year', "[document.getElementById('ar-fraga').open, __v('bygg-handelser'), __v('bygg-ar-tom')]", [False, 'Ny kund.', '2025-06-30'])


async def part_order(p):
    """Several files at once, and files that are read slower than what is done meanwhile."""
    await p.open()
    opened = 'first-version.json är öppnad.'
    writes = "[__v('bygg-verksamhet'), " + NET + '[0]]'
    since = await p.ev('window.__said.length')
    await p.choose('#bygg-drop', 'consultant-changed.se', 'first-version.json')
    p.check('a draft and books chosen together: the draft is opened, and the books are read into it, whichever comes first', [await p.said(since), await p.settle(writes, ['Text ur ett gammalt utkast.', '2 224 601'])],
            [['success', f'{opened} Siffrorna är uppdaterade. Det du har skrivit står kvar.'], ['Text ur ett gammalt utkast.', '2 224 601']])
    for names, words in ((('first-version.json', 'wrong.json', 'workshop.se'), 'Filerna är flera utkast. Öppna ett i taget. Inget av dem är öppnat, och inga andra filer är lästa.'),
                         (('wrong.json', 'workshop.se'), 'Filen är inte ett utkast från den här sidan. De andra filerna är inte lästa.')):
        since = await p.ev('window.__said.length')
        await p.choose('#bygg-drop', *names)
        p.check(f'{" and ".join(names)}: said in words, and what was there is left', [await p.said(since), await p.ev(writes)], [['error', words], ['Text ur ett gammalt utkast.', '2 224 601']])

    await p.do('bygg:rensa')
    since = await p.ev('window.__said.length')
    await p.choose('#bygg-drop', 'last-year.xhtml', 'last-year-differs.xhtml', 'consultant.se')
    read = "(__t('#tidigare-resultat .ar-note-inline') || '').split(',')[0]"
    p.check('of several reports chosen with the books one is read, and it is said which', ['Av årsredovisningarna läses last-year.xhtml, och ingen annan.' in str(await p.said(since)), await p.settle(read, 'last-year.xhtml')], [True, 'last-year.xhtml'])
    since = await p.ev('window.__said.length')
    await p.drop('#tidigare-drop', 'last-year-differs.xhtml', 'last-year.xhtml')
    p.check('two reports let go over their box', [await p.said(since), await p.settle(read, 'last-year-differs.xhtml')], [['info', 'Här läses en fil i taget. Av de 2 läses last-year-differs.xhtml.'], 'last-year-differs.xhtml'])
    since = await p.ev('window.__said.length')
    shown = "(__facts('#file-summary')['Fil'] || '').split(' ')[0]"
    await p.drop('#drop-zone', 'expected-workshop.xhtml', 'expected-consultant.xhtml')
    p.check('two documents let go in part B', [await p.said(since), await p.settle(shown, 'expected-workshop.xhtml')], [['info', 'Här läses en fil i taget. Av de 2 läses expected-workshop.xhtml.'], 'expected-workshop.xhtml'])

    # --- answers that come late ------------------------------------------------------------------------------------------------------------
    report = "[__shown('#tidigare-resultat'), document.querySelectorAll('#tidigare-resultat input').length]"
    await p.hold('last-year.xhtml', lambda: p.choose('#tidigare-drop', 'last-year.xhtml'))
    await p.do('bygg:rensa')
    await p.read('workshop.se')
    await p.let('last-year.xhtml')
    p.check('last year\'s report read to its end after another company has come: nothing of it is offered', await p.ev(report), [False, 0])
    await p.hold('last-year.xhtml', lambda: p.choose('#tidigare-drop', 'last-year.xhtml'))
    await p.read('consultant.se')
    await p.let('last-year.xhtml')
    p.check('  nor when the books are changed straight from one company\'s to another\'s', await p.ev(report), [False, 0])
    await p.hold('last-year.xhtml', lambda: p.choose('#tidigare-drop', 'last-year.xhtml'))
    await p.choose('#tidigare-drop', 'last-year-differs.xhtml')
    await p.settle(read, 'last-year-differs.xhtml')
    await p.let('last-year.xhtml')
    p.check('  of two reports the one chosen last is the one that is offered', await p.ev(read), 'last-year-differs.xhtml')

    await p.hold('expected-consultant.xhtml', lambda: p.choose('#drop-zone', 'expected-consultant.xhtml'))
    await p.choose('#drop-zone', 'faulty.xhtml')
    await p.settle(shown, 'faulty.xhtml')
    await p.let('expected-consultant.xhtml')
    p.check('in part B too the document chosen last is the one that is shown', await p.ev(shown), 'faulty.xhtml')
    await p.hold('expected-consultant.xhtml', lambda: p.choose('#drop-zone', 'expected-consultant.xhtml'))
    await p.do('ar:clear')
    await p.let('expected-consultant.xhtml')
    p.check('  and after Rensa none is', await p.ev("__shown('#file-summary')"), False)

    await p.hold('consultant-changed.se', lambda: p.choose('#bygg-drop', 'consultant-changed.se'))
    await p.choose('#bygg-drop', 'consultant.se')
    await p.let('consultant-changed.se')
    await p.sees('books are read in the order they came, however long each takes: the last are those that count', f'{NET}[0]', '2 214 601')
    await p.frame()
    p.check('  and go on counting', await p.ev(f'{NET}[0]'), '2 214 601')
    await p.hold('newcomer.se', lambda: p.choose('#bygg-drop', 'newcomer.se'))
    await p.do('bygg:rensa')
    await p.let('newcomer.se')
    p.check('books that were being read when somebody began again are not put on the empty page', await p.ev(f"[!!{UI}.book, __shown('#del-a-steg')]"), [False, False])
    await p.hold('exempelkonsult.se', lambda: p.press('#exempel-knapp'))
    await p.read('newcomer.se')
    await p.let('exempelkonsult.se')
    p.check('the example, fetched slower than one\'s own books are read, does not take their place', await p.ev(f"[{UI}.exempel, __v('bygg-foretagsnamn'), __shown('#exempel-besked')]"), [False, 'Nystartat i Exempelby AB', False])


STATE_OF_LIST = "__shown('#utkast-ruta')"
FOUND = "[...document.querySelectorAll('#findings > .ar-finding')].map((f) => [f.className.replace('ar-finding ar-', ''), __plain(f.querySelector('.ar-finding-title').textContent)])"


async def part_check(p):
    await p.open()
    await p.choose('#drop-zone', 'expected-consultant.xhtml')
    await p.sees('a document read: whose it is and which year', "[__facts('#file-summary')['Företag'], __facts('#file-summary')['Räkenskapsår']]", ['Exempelkonsult i Uppsala AB, 559999-9983', '2025-07-01 – 2026-06-30'])
    p.check('  with the sum of its bytes, for whoever wants to know that it is the same file', (await p.ev("__facts('#file-summary')['Kontrollsumma']")).split(' ')[0], sha256('expected-consultant.xhtml'))
    p.check('  nothing is wrong with it, and what passed is folded away', await p.ev(f"[__t('#findings-count').replace(/\\d+/, 'N'), {FOUND}, document.getElementById('findings-ok').open]"),
            ['Inga fel, N i ordning', [['info', 'Filen har ingen revisionsberättelse']], False])
    await p.type('#orgnr', '5599999991')
    await p.sees('another number than the file\'s is an error', f"{FOUND}.filter(([k]) => k === 'error')", [['error', 'Organisationsnumret i fältet matchar inte filen']])
    await p.type('#orgnr', '')
    await p.type('#typ', 'arsredovisning_kompletteras')
    await p.sees('what the file is said to have decides what it must have', FOUND, [])
    await p.type('#typ', 'revisionsberattelse')
    await p.sees('  and an auditor\'s report is asked for where that is all there should be', f"{FOUND}.filter(([k]) => k === 'error').length > 0")
    await p.type('#typ', 'arsredovisning_komplett')

    # --- the tags --------------------------------------------------------------------------------------------------------------------------
    p.check('each tag is on a list, by kind', await p.ev("[__t('#tagg-antal'), document.querySelectorAll('.ar-taggar tbody tr').length]"), ['136 taggar', 136])
    await p.press('#taggar [data-urval="belopp"]')
    await p.sees('  the amounts alone', "[...document.querySelectorAll('.ar-taggar tbody tr')].every((r) => r.cells[2].className === 'belopp') && __t('#tagg-antal') !== '136 taggar'")
    p.check('  a percentage as it is printed', await p.ev("[...document.querySelectorAll('.ar-taggar tbody tr')].map((r) => __plain(r.cells[2].textContent)).filter((t) => t.endsWith('%'))"), ['91,5 %', '95,9 %', '92,5 %', '89,2 %'])
    await p.press('#taggar [data-urval="dolda"]')
    await p.sees('  those that are not seen in the document are said to be hidden, with nothing to press', "[...new Set([...document.querySelectorAll('.ar-taggar tbody tr')].map((r) => __plain(r.cells[3].textContent)))]", ['dold'])
    await p.press('#taggar [data-urval="alla"]')
    for words, wants in (('kassa 2026', 0), ('nettoomsattning', 4), ('saljer konsulttjanster', 1), ('1297216', 2), ('2 214 601', 1), ('zebra', 0)):
        await p.type('#tagg-sok', words)
        got = await p.settle(f"[__v('tagg-sok') === {json.dumps(words)}, [...document.querySelectorAll('.ar-taggar tbody tr')].filter((r) => r.cells.length > 1).length]", lambda g: isinstance(g, list) and g[0])
        p.check(f'  looked for by name, without its dots, or by amount: {words}', got[1] >= wants and (wants > 0 or got[1] == 0), True)
    p.check('  what is not there is said to be not there, and the field keeps the keyboard', await p.ev("[__t('.ar-taggar tbody'), document.activeElement.id]"), ['Ingen tagg passar det du söker.', 'tagg-sok'])
    await p.type('#tagg-sok', '1297216')
    await p.press('.ar-taggar tbody button')
    await p.sees('Visa opens the document at the tag, and marks it', "(() => { const d = document.getElementById('fil-ram').contentDocument, h = d && [...d.querySelectorAll('.kvot-har')]; return h && h.map((e) => [__plain(e.textContent), e.getBoundingClientRect().top > 0 && e.getBoundingClientRect().bottom < d.defaultView.innerHeight]); })()", [['1 297 216', True]])

    await p.type('#tagg-sok', 'soliditet')
    await p.press('.ar-taggar tbody button')
    await p.sees('  one at a time', "(() => { const d = document.getElementById('fil-ram').contentDocument; return [...d.querySelectorAll('.kvot-har')].map((e) => __plain(e.textContent)); })()", ['91,5'])

    # --- what it can be had as --------------------------------------------------------------------------------------------------------------
    for n, (action, ending) in enumerate((('ar:docx', '.docx'), ('ar:pdf', '.pdf'), ('ar:csv', '-taggar.csv'))):
        await p.press('#export-knapp')
        await p.do(action)
        name, data, _ = await p.saved(n)
        p.check(f'a copy as {ending}', [name, data[:2] in (b'PK', b'%P', b'\xef\xbb'), len(data) > 5000], ['expected-consultant' + ending, True, True])
    rows = list(csv.reader(io.StringIO(data.decode('utf-8-sig')), delimiter=';'))
    p.check('  the last with a row for each tag, its numbers as Excel in Swedish reads them', [len(rows), rows[0], [r[4:6] for r in rows if r[1].endswith(':Soliditet')]], [137, ['Uppgift', 'Element', 'Från', 'Till', 'Värde', 'Enhet', 'Dold'], [[v, '%'] for v in ('91,5', '95,9', '92,5', '89,2')]])

    await p.choose('#drop-zone', 'expected-workshop.xhtml')
    await p.sees('another document read: the first is not shown in its place', "[__facts('#file-summary')['Fil'].split(' ')[0], document.getElementById('fil-visning').open, __frame('fil-ram')]", ['expected-workshop.xhtml', False, ''])
    await p.press('#export-knapp')
    await p.do('ar:csv')
    _, data, _ = await p.saved(3)
    p.check('  a number that is not whole has a comma there', [r[4] for r in csv.reader(io.StringIO(data.decode('utf-8-sig')), delimiter=';') if r[1].endswith(':MedelantaletAnstallda')], ['3,5', '2'])

    # --- one with faults -----------------------------------------------------------------------------------------------------------------------
    await p.choose('#drop-zone', 'faulty.xhtml')
    await p.sees('a document with faults: they are first, each in words', f"[__t('#findings-count').slice(0, 5), {FOUND}.slice(0, 4).map(([k]) => k)]", ['4 fel', ['error'] * 4])
    p.check('  the sums that are wrong with what the parts come to', await p.ev("__all('#findings .ar-finding-detail').some((t) => t.includes('delarna blir 1 297 216, men det står 1.'))"))
    await p.press('#findings .ar-finding button')
    await p.sees('  Visa i handlingen marks what it is about', "[...document.getElementById('fil-ram').contentDocument.querySelectorAll('.kvot-har')].length > 0")

    # --- in a zip file, and files that are none -------------------------------------------------------------------------------------------------
    await p.choose('#drop-zone', 'document.zip')
    await p.sees('a document in a zip file is found in it', "[__facts('#file-summary')['Fil'].replace(/ [\\d,]+ kB$/, ''), __t('#findings-count').slice(0, 8)]", ['document.zip, arsredovisning.xhtml', 'Inga fel'])
    for name, words in (('nothing.zip', 'Zip-filen har ingen .xhtml- eller .html-fil i sig.'), ('last-year.docx', 'En Word-fil har inga taggar att granska. Välj årsredovisningens .xhtml-fil.'),
                        ('last-year.pdf', 'En PDF har inga taggar att granska. Välj årsredovisningens .xhtml-fil.')):
        since = await p.ev('window.__said.length')
        await p.choose('#drop-zone', name)
        p.check(f'{name}: said in words, and the one that was there is left', [await p.said(since), await p.ev("__facts('#file-summary')['Fil'].startsWith('document.zip')")], [['error', words], True])
    await p.choose('#drop-zone', 'not-xhtml.xhtml')
    await p.sees('one that is no XHTML is said to be broken, with no preview to open and no copies to be had', f"[{FOUND}[0], __shown('#fil-visning'), document.getElementById('export-knapp').disabled, __shown('#steg-b3')]",
                 [['error', 'Filen är trasig: den är inte giltig XHTML'], False, True, False])

    # --- one from somebody unknown ---------------------------------------------------------------------------------------------------------------
    await p.choose('#drop-zone', 'hostile.xhtml')
    await p.press('#fil-visning summary')
    await p.sees('a document that would run something, or fetch it, is shown without that', "[__frame('fil-ram').includes('Hej'), window.__ran || 0]", [True, 0])
    await p.frame()
    p.check('  nothing of what it points at has been asked for', [url for url in p.asked.values() if '127.0.0.1:9/' in url], [])
    p.check('  and that it would is said', await p.ev(f"{FOUND}.filter(([, t]) => /kör eller tar emot|skript|utifrån/.test(t)).length"), 3)

    p.check('  what it says is text on the page too, markup and all', await p.ev("[__facts('#file-summary')['Företag'].slice(0, 10), window.__ran || 0, document.querySelectorAll('#arsred [onerror]').length]"), ['"><img src', 0, 0])

    await p.do('ar:clear')
    await p.sees('Rensa empties part B, with the keyboard where the next file goes', "[__shown('#file-summary'), __shown('#steg-b3'), __shown('#fil-knappar'), __t('#findings-count'), document.activeElement.id]", [False, False, False, '', 'drop-zone'])
    await p.read('newcomer.se')
    number = await p.ev("__v('orgnr')")
    await p.type('#orgnr', '5599999983')
    await p.read('workshop.se')
    p.check('the number part B compares with is that of the books, until somebody types another', [number, await p.ev("__v('orgnr')")], ['5598888880', '5599999983'])
    p.check('nothing is asked of any other server, whatever is read', p.hosts(), [f'127.0.0.1:{HTTP}'])


def sha256(name):
    import hashlib
    with open(os.path.join(FILES, name), 'rb') as f:
        return hashlib.sha256(f.read()).hexdigest()


# What is drawn with too little between a text and what it stands on: 4.5 to 1, or 3 to 1 for large letters. What cannot
# be used at the moment is not counted, nor what no eye is meant to see.
PALE = r"""(() => {
  const canvas = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
  const rgba = (c) => { canvas.clearRect(0, 0, 1, 1); canvas.fillStyle = c; canvas.fillRect(0, 0, 1, 1); const d = canvas.getImageData(0, 0, 1, 1).data; return [d[0], d[1], d[2], d[3] / 255]; };
  const over = (a, b) => a.slice(0, 3).map((v, i) => v * a[3] + b[i] * (1 - a[3]));
  const light = (c) => { const [r, g, b] = c.map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
  const found = new Map();
  const texts = document.createTreeWalker(document.querySelector('dialog[open]') || document.getElementById('arsred'), NodeFilter.SHOW_TEXT);
  while (texts.nextNode()) {
    const e = texts.currentNode.parentElement;
    if (!texts.currentNode.data.trim() || !e.getClientRects().length || e.closest('option, script, :disabled, .ar-dold')) continue;
    const chain = []; for (let el = e; el; el = el.parentElement) chain.push(el);
    let ground = [255, 255, 255];
    for (const el of chain.reverse()) ground = over(rgba(getComputedStyle(el).backgroundColor), ground);
    const style = getComputedStyle(e), size = parseFloat(style.fontSize), large = size >= 24 || (size >= 18.66 && Number(style.fontWeight) >= 700);
    const [a, b] = [light(over(rgba(style.color), ground)), light(ground)].sort((x, y) => y - x), ratio = (a + 0.05) / (b + 0.05);
    if (ratio < (large ? 3 : 4.5)) found.set(`${e.tagName}.${e.className}`, `${Math.round(ratio * 100) / 100} ${texts.currentNode.data.trim().slice(0, 30)}`);
  }
  return [...found]; })()"""


async def part_look(p):
    await p.open()
    await p.press('#exempel-knapp')
    await p.need(f'{UI}.exempel && !!{UI}.modell', 'the example')
    await p.do('bygg:generera')
    await p.press('#bygg-anvand')
    await p.sees('the whole page is there to be looked at', "document.querySelectorAll('.ar-taggar tbody tr').length > 100")
    await p.ev("document.querySelectorAll('#arsred details').forEach((d) => { d.open = true; })")
    for theme in ('light', 'dark'):
        await p.ev(f"document.documentElement.setAttribute('data-theme', '{theme}')")
        await p.sees(f'every text can be read on what it stands on, {theme}', PALE, [])
    await p.ev("document.documentElement.setAttribute('data-theme', 'light')")

    ids = await p.ev("(() => { const ids = [...document.querySelectorAll('[id]')].map((e) => e.id); return ids.filter((id, i) => ids.indexOf(id) !== i); })()")
    p.check('no name is given to two things', ids, [])
    p.check('every field, list and button has a name for a screen reader', await p.ev("""[...document.querySelectorAll('#arsred input:not([hidden]), #arsred select, #arsred textarea, #arsred button, #arsred iframe')].filter((e) =>
        !(e.getAttribute('aria-label') || e.title || (e.labels && e.labels.length && e.labels[0].textContent.trim()) || (e.tagName === 'BUTTON' && e.textContent.trim()))).map((e) => e.id || e.className)"""), [])
    p.check('every field of part A is listened to, so that what is typed in it last is in the document too', await p.ev("""[...document.querySelectorAll('#del-a-steg input:not([type=file]), #del-a-steg select, #del-a-steg textarea')]
        .filter((e) => !e.dataset.onInput && !e.dataset.onChange).map((e) => e.id || e.className)"""), [])
    p.check('the headings go down a step at a time', await p.ev("""(() => { const levels = [...document.querySelectorAll('#arsred h1, #arsred h2, #arsred h3, #arsred h4')].filter((h) => h.getClientRects().length).map((h) => [Number(h.tagName[1]), h.textContent.trim()]);
        return levels.filter(([n], i) => i && n > levels[i - 1][0] + 1).map(([, t]) => t); })()"""), [])
    p.check('nothing is wider than the window', await p.ev(WIDE), [])

    # --- the full window -----------------------------------------------------------------------------------------------------------------------
    await p.press('.kvot-fullbtn')
    await p.sees('in the full window the site\'s bars are gone, and the row of steps is at the top of it',
                 "(() => { document.getElementById('steg-a4').scrollIntoView({ behavior: 'instant' }); return [document.documentElement.classList.contains('kvot-full'), __shown('header'), Math.round(document.getElementById('ar-steg').getBoundingClientRect().top)]; })()", [True, False, 0])
    await p.press('.kvot-fullbtn')
    await p.sees('  and back', "[__shown('header'), document.documentElement.classList.contains('kvot-full')]", [True, False])

    # --- a phone --------------------------------------------------------------------------------------------------------------------------------
    await p.size(390, 664, phone=True)
    await p.frame()
    await p.sees('on a phone nothing is wider than the screen but what scrolls in a frame of its own', WIDE, [])
    p.check('  no field is under 16 px, so that a tap does not zoom the page', await p.ev("[...document.querySelectorAll('#arsred input:not([type=checkbox]), #arsred select, #arsred textarea')].filter((e) => e.getClientRects().length && parseFloat(getComputedStyle(e).fontSize) < 16).map((e) => e.id || e.className)"), [])
    p.check('  what is pressed is no lower than a fingertip needs, or has room around it', await p.ev("[...document.querySelectorAll('#arsred .ar-btn, #arsred .ar-val button, #arsred .ar-menyval, #ar-steg a')].filter((e) => e.getClientRects().length && e.getBoundingClientRect().height < 34).map((e) => e.textContent.trim().slice(0, 30))"), [])
    await p.ev("""void KVOT_ARSRED_SIDA.fraga('Arbetet är inte sparat', 'Webbläsaren kunde inte spara det du har skrivit för ' + 'Exempelkonsultaktiebolaget'.repeat(4) + '.',
        [['fil', 'Spara till en fil och gå vidare'], ['ja', 'Gå vidare utan att spara'], ['', 'Avbryt']])""")
    for theme in ('dark', 'light'):
        await p.ev(f"document.documentElement.setAttribute('data-theme', '{theme}')")
        await p.sees(f'  a question can be read, {theme}', PALE, [])
    p.check('  has room on the screen, and its answers are high enough for a fingertip', await p.ev("""(() => { const e = document.getElementById('ar-fraga'), r = e.getBoundingClientRect();
        return [r.left >= 8 && r.right <= innerWidth - 8, r.top >= 0 && r.bottom <= innerHeight, e.scrollWidth <= e.clientWidth, [...e.querySelectorAll('button')].filter((b) => b.getBoundingClientRect().height < 34).length]; })()"""), [True, True, True, 0])
    await p.key('Escape')
    await p.sees('  and is gone when it is answered', "document.getElementById('ar-fraga').open", False)
    await p.press('#ar-steg a[href="#steg-a5"]')
    await p.sees('  the row of steps moves itself along, and not the page', "(() => { const a = document.querySelector('#ar-steg [aria-current]'), r = a && a.getBoundingClientRect(); return [a && __plain(a.textContent), r && r.left >= 0 && r.right <= innerWidth, scrollX]; })()", ['A5 Underskrifter', True, 0])


WIDE = """(() => { const w = document.documentElement.clientWidth; const out = [...document.querySelectorAll('#arsred *')].filter((e) => { const r = e.getBoundingClientRect(); return r.width && r.right > w + 1; })
    .filter((e) => { for (let el = e.parentElement; el && el.id !== 'arsred'; el = el.parentElement) if (/auto|scroll|hidden/.test(getComputedStyle(el).overflowX)) return false; return true; }).map((e) => e.id || e.className || e.tagName);
    return document.documentElement.scrollWidth > innerWidth ? ['the page itself', ...out] : out; })()"""


async def part_tabs(p):
    """The same draft open in two tabs."""
    async def sees(tab, label, expression, want=True):
        p.check(label, await tab.settle(expression, want), want)

    kept = ("__drafts().map((k) => [k.split(':')[3] || '', ...['bygg-verksamhet', 'bygg-sate'].map((id) => JSON.parse(localStorage.getItem(k)).falt[id])])"
            ".sort((a, b) => String(a) < String(b) ? -1 : 1)")
    time_of = r"replace(/\d\d:\d\d/, 'TIME')"
    notice = f"[__shown('#utkast-annan'), __t('#utkast-annan-text').{time_of}, __all('#utkast-annan button')]"
    told = [True, 'Utkastet är ändrat i en annan flik klockan TIME. Skriver du vidare här sparas det för sig.', ['Hämta ändringarna']]
    status = f"__t('#utkast-status').{time_of}"
    await p.open()
    await p.read('consultant.se')
    await p.type('#bygg-verksamhet', 'Först.')
    await p.ev(KEEP)
    q = await p.beside()
    await q.do('utkast:aterta')
    await q.need(f"!!{UI}.modell && __v('bygg-verksamhet') === 'Först.'", 'the draft in the other tab')

    # --- changed in one of them ---------------------------------------------------------------------------------------------------------------
    await q.type('#bygg-sate', 'Knivsta')
    await sees(q, 'a draft open in two tabs, and changed in one: it is still one', kept, [['', 'Först.', 'Knivsta']])
    await sees(p, '  the other tab says so, with a way to have what was changed', notice, told)
    p.check('  at the top of the window wherever one is on the page', await p.ev("(() => { scrollTo(0, 2500); const r = document.getElementById('utkast-annan').getBoundingClientRect(); return [scrollY > 2000, r.top >= 0 && r.bottom < 260]; })()"), [True, True])
    p.check('  and the one it was changed in says nothing', await q.ev("__shown('#utkast-annan')"), False)
    await p.do('ek:ratta')
    await p.do('ek:klar')
    await p.ev(KEEP)
    p.check('a tab where nothing is changed does not write what it has over what is newer', await p.ev(kept), [['', 'Först.', 'Knivsta']])
    await p.do('utkast:hamta')
    await p.sees('Hämta ändringarna brings it, and the notice goes', "[__v('bygg-verksamhet'), __v('bygg-sate'), __shown('#utkast-annan'), document.activeElement.closest('#ar-steg') !== null]", ['Först.', 'Knivsta', False, True])

    # --- changed in both ----------------------------------------------------------------------------------------------------------------------
    await p.type('#bygg-verksamhet', 'I den första.')
    await sees(q, 'what was brought is gone on with in its place, and the other tab is told in its turn', f'[{kept}, {notice}]', [[['', 'I den första.', 'Knivsta']], told])
    since = await q.ev('window.__said.length')
    await q.type('#bygg-sate', 'I den andra')
    both = [['', 'I den första.', 'Knivsta'], ['flik', 'Först.', 'I den andra']]
    await sees(q, 'changed in both: what is written last has a draft of its own, and nothing is written over', kept, both)
    p.check('  which is said', [await q.said(since), await q.settle(status, 'Sparat för sig i webbläsaren TIME.'), await q.ev("__shown('#utkast-annan')")],
            [['info', 'Samma utkast är ändrat i en annan flik. Det du skriver här sparas nu för sig, så att inget skrivs över. Båda finns bland utkasten.'], 'Sparat för sig i webbläsaren TIME.', False])
    await p.type('#bygg-sate', 'Uppsala')
    await q.type('#bygg-verksamhet', 'Också där.')
    both = [['', 'I den första.', 'Uppsala'], ['flik', 'Också där.', 'I den andra']]
    await sees(q, '  each goes on in its own place, and there are no more of them', kept, both)
    p.check('  nor is anything more said', [len(await q.ev('window.__said')) - since, await p.ev("__shown('#utkast-annan')")], [1, False])

    # --- the list -----------------------------------------------------------------------------------------------------------------------------
    await q.do('bygg:rensa')
    names = ['Exempelkonsult i Uppsala AB, 2026-06-30 sparat DAY', 'Exempelkonsult i Uppsala AB, 2026-06-30 sparat DAY, skrivet i en annan flik']
    await sees(q, 'both are on the list, and which is which', f'{KEPT}.sort()', names)
    apart = '[data-nyckel*=":flik:"]'
    p.check('  for a screen reader too', await q.ev(f"__plain(document.querySelector('{apart}').getAttribute('aria-label')).{DAY}"), 'Fortsätt Exempelkonsult i Uppsala AB, 2026-06-30, från en annan flik, sparat DAY')
    await q.do('utkast:aterta', apart)
    await sees(q, 'Fortsätt on the one written apart gives it the usual place, and the other is set apart', f'[{WRITTEN}.slice(1), {kept}]',
               [['Också där.', 'I den andra'], [['', 'Också där.', 'I den andra'], ['flik', 'I den första.', 'Uppsala']]])
    await p.type('#bygg-verksamhet', 'Vidare i den första.')
    await sees(p, '  and the tab that had that place loses nothing when it goes on', f"{kept}.map(([kind, words]) => kind + words).filter((t) => !t.includes('I den första'))", ['Också där.', 'flikVidare i den första.'])
    await q.do('bygg:rensa')
    await q.do('utkast:aterta', apart)
    await sees(q, 'the one written apart opened in another tab while it is open in its own', f"{kept}.filter(([, words]) => words !== 'I den första.')", [['', 'Vidare i den första.', 'Uppsala'], ['flik', 'Också där.', 'I den andra']])
    await sees(p, '  is not said to be taken away', status, 'Sparat i webbläsaren TIME.')
    await p.type('#bygg-sate', 'Enköping')
    await sees(p, '  and goes on in the place it has been given', f"{kept}.filter(([, words]) => words !== 'I den första.')", [['', 'Vidare i den första.', 'Enköping'], ['flik', 'Också där.', 'I den andra']])
    await q.do('bygg:rensa')
    await q.ev("document.querySelector('#utkast-lista [data-on-click=\"utkast:slang\"]:not([data-nyckel*=\":flik:\"])').focus()")
    held = "[document.activeElement.dataset.onClick, document.activeElement.dataset.nyckel, document.querySelectorAll('#utkast-lista li').length]"
    before = await q.ev(held)
    await p.read('newcomer.se')
    await p.ev(KEEP)
    await sees(q, 'the list follows what another tab keeps, and the keyboard stays where it was in it', held, [*before[:2], before[2] + 1])

    # --- taken away in one of them --------------------------------------------------------------------------------------------------------------
    await p.ev('localStorage.clear()')
    await p.load()
    await p.read('consultant.se')
    await p.type('#bygg-verksamhet', 'Kvar.')
    await p.ev(KEEP)
    await q.load()
    await q.do('utkast:slang')
    await sees(p, 'a draft that is taken away in one tab: the other, where it is open, says so', status, 'Utkastet är borttaget i en annan flik. Det sparas igen när du ändrar något här.')
    await q.do('utkast:angra')
    p.check('  brought back it is the same one', await p.ev(f'[KVOT_ARSRED_UTKAST.spara(), {kept}]'), [True, [['', 'Kvar.', '']]])
    await q.do('utkast:slang')
    await sees(p, '  and taken away again', '__drafts().length', 0)
    await p.type('#bygg-sate', 'Heby')
    await sees(p, '  and keeps it again when something is changed', f'[{kept}, {status}]', [[['', 'Kvar.', 'Heby']], 'Sparat i webbläsaren TIME.'])
    await q.do('utkast:angra')
    await sees(q, '  Ångra does not write over that', kept, [['', 'Kvar.', ''], ['flik', 'Kvar.', 'Heby']])

    # --- on a phone ---------------------------------------------------------------------------------------------------------------------------
    await q.load()
    await q.do('utkast:aterta', ':not([data-nyckel*=":flik:"])')
    await q.need(f'!!{UI}.modell', 'the draft')
    await p.do('bygg:rensa')
    await p.do('utkast:aterta', ':not([data-nyckel*=":flik:"])')
    await p.need(f'!!{UI}.modell', 'the draft')
    await p.type('#bygg-sate', 'Tierp')
    await sees(q, 'a draft that is only opened, and changed in the other tab', notice, told)
    p.check('  is not written anew', await q.ev(f'[KVOT_ARSRED_UTKAST.spara(), {kept}]'), [True, [['', 'Kvar.', 'Tierp'], ['flik', 'Kvar.', 'Heby']]])
    await q.size(390, 760, phone=True)
    await sees(q, 'on a phone the notice is no wider than the window, and its button can be pressed', "(() => { const r = document.getElementById('utkast-annan').getBoundingClientRect(); return [r.width > 0 && r.left >= 0 && r.right <= innerWidth, document.documentElement.scrollWidth <= innerWidth]; })()", [True, True])
    await q.do('utkast:hamta')
    await sees(q, '  and is', "[__v('bygg-sate'), __shown('#utkast-annan')]", ['Tierp', False])
    await p.type('#bygg-sate', 'Heby')
    await sees(q, 'the same words written in both', notice, told)
    await q.type('#bygg-sate', 'Heby')
    await sees(q, '  are one draft, and nothing is left to bring', f"[{kept}, __shown('#utkast-annan')]", [[['', 'Kvar.', 'Heby'], ['flik', 'Kvar.', 'Heby']], False])

    # --- a tab that was not told ----------------------------------------------------------------------------------------------------------------
    usual = "localStorage.key([...Array(localStorage.length).keys()].find((i) => /^kvot-arsred-utkast:[^:]*:[^:]*$/.test(localStorage.key(i))))"
    await q.ev(f"(() => {{ const key = {usual}; localStorage.setItem(key, JSON.stringify({{ ...JSON.parse(localStorage.getItem(key)), sparat: '2026-11-01T12:00:00.000Z' }})); }})()")
    p.check('a tab that slept while another one saved', await q.ev("__shown('#utkast-annan')"), False)
    await q.ev("document.dispatchEvent(new Event('visibilitychange'))")
    await sees(q, '  says so when it is looked at again', notice, told)
    await q.do('bygg:rensa')
    await q.do('exempel:visa')
    await q.need(f'{UI}.exempel && !!{UI}.modell', 'the example')
    await p.type('#bygg-sate', 'Gimo')
    await p.ev(KEEP)
    await q.frame()
    p.check('  but not beside the made-up company, which is not kept', await q.ev("[__shown('#utkast-annan'), __t('#utkast-status').includes('borttaget')]"), [False, False])
    await q.do('bygg:rensa')
    for action in ('utkast:slang', 'utkast:aterta'):
        rows = await q.settle("document.querySelectorAll('#utkast-lista li').length", lambda n: n > 0)
        await q.ev("localStorage.removeItem(document.querySelector('#utkast-lista button').dataset.nyckel)")
        await q.do(action)
        await sees(q, f'a draft on the list that is no longer there, and pressed ({action}), goes from the list', "[document.querySelectorAll('#utkast-lista li').length, __all('#utkast-lista .namn').some((t) => t.includes('borttaget'))]", [rows - 1, False])


PARTS = {'start': part_start, 'books': part_books, 'accounts': part_accounts, 'corrections': part_corrections, 'document': part_document,
         'lastyear': part_lastyear, 'drafts': part_drafts, 'swaps': part_swaps, 'tabs': part_tabs, 'refused': part_refused, 'order': part_order, 'check': part_check, 'look': part_look}


async def main():
    global FILES, WORDS
    asked_for = [a for a in sys.argv[1:] if not a.startswith('-')]
    unknown = [a for a in asked_for if a not in PARTS]
    if unknown:
        print(f'No such part: {", ".join(unknown)}. The parts are: {", ".join(PARTS)}.')
        sys.exit(2)
    FILES = os.path.realpath(tempfile.mkdtemp(prefix='arsred-ui-'))
    pages = []
    try:
        subprocess.run(['node', os.path.join(HERE, 'files.js'), FILES], check=True)
        WORDS = json.loads(read('fields.json'))
        version = json.load(urllib.request.urlopen(f'http://127.0.0.1:{CDP}/json/version', timeout=30))
        async with websockets.connect(version['webSocketDebuggerUrl'], max_size=1 << 28) as socket:
            browser = Browser(socket)
            listening = asyncio.ensure_future(browser.listen())
            room = asyncio.Semaphore(WORKERS)

            async def run(name):
                async with room:
                    page = Page(browser, name)
                    pages.append(page)
                    began = time.monotonic()
                    try:
                        try:
                            await PARTS[name](page)
                        except Enough:
                            raise
                        except Exception as error:  # a part that stops is a failure of it, said, and the others still run
                            page.check('the part ran to its end', f'{type(error).__name__}: {error}', True)
                        page.check('no error of the page\'s, nothing on the console, and no box of the browser\'s own', [page.errors, page.console, page.dialogs], [[], [], 0])
                    except Enough:
                        pass
                    await page.close()
                    print('\n'.join([f'\n--- {name} --- {time.monotonic() - began:.0f} s', *page.lines]), flush=True)

            await asyncio.gather(*(run(name) for name in asked_for or PARTS))
            listening.cancel()
    finally:
        shutil.rmtree(FILES)
    failures = [f'{page.name}: {label}' for page in pages for label in page.failures]
    total = sum(page.checks for page in pages)
    print(f'\n{total - len(failures)} of {total} checks passed')
    if failures:
        print('failed: ' + '; '.join(failures))
        sys.exit(1)


if __name__ == '__main__':
    asyncio.run(main())
