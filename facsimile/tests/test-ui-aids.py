#!/usr/bin/env python3
"""facsimile.html's aids round a run, in a real browser: the row of tabs and
the menus, the panel's edge, the run in figures and what the results are of,
the Reactions and the Compare tab, results read from files, the title of the
browser's tab, the editor's aids, the texts put aside, the Help, and a narrow
window.

test-results.js and test-runs.js prove the rules, which have no page in them.
This proves the wiring, with real keys and a real mouse: that what is pressed
reaches the rule, that what the rule answers is what the page then shows, and
that the numbers shown are the run's own, read off its points here again.

Each part has a profile of its own in the browser, with nothing kept from
elsewhere, so that several can be at work at once (FAC_SIDE of them, four
where nothing is said). All of them, or those named:

    python3 facsimile/tests/test-ui-aids.py
    python3 facsimile/tests/test-ui-aids.py compare find

Start the server and the browser as in ../../rb/tests/README.md (on ports 8765
and 9222, or on others named by FAC_HTTP_PORT and FAC_CDP_PORT). Nothing of
the test's reaches the real clipboard or a real file: the page is given
stand-ins for both, and what it hands them is what is read.

Exit status is 0 when every check passes.
"""
import asyncio
import base64
import csv
import io
import json
import math
import os
import re
import shutil
import sys
import tempfile
import time
import urllib.request
import zipfile
from xml.etree import ElementTree as ET

import websockets

HTTP = int(os.environ.get('FAC_HTTP_PORT', '8765'))
CDP = int(os.environ.get('FAC_CDP_PORT', '9222'))
SITE = os.environ.get('FAC_SITE', f'http://127.0.0.1:{HTTP}/')
URL = f'{SITE}facsimile.html'
# How many parts are at work at once.
SIDE = max(1, int(os.environ.get('FAC_SIDE', '4')))
# Nothing is given a length of time to happen in: the page is asked until the thing is so, at once where it is and
# for LIMIT seconds at the most, ASK seconds between two askings.
LIMIT = float(os.environ.get('FAC_WAIT', '90'))
ASK = 0.05
# To try the waits: the page's own thread slowed so many times (FAC_SLOW), and so many milliseconds added to every
# request (FAC_LAG), in the test's pages alone.
SLOW = float(os.environ.get('FAC_SLOW', '0'))
LAG = float(os.environ.get('FAC_LAG', '0'))
YEAR = 365.25 * 86400

# What every document of the test starts with. The clipboard and the saving
# of a file are stand-ins that keep what they are handed (window.__clip,
# window.__saved). Every key pressed is kept (window.__keys), with whether the
# page took it.
STANDINS = r"""
(() => {
  window.__clip = { text: null, calls: 0, refuse: false };
  const C = navigator.clipboard && Object.getPrototypeOf(navigator.clipboard);
  if (C) {
    C.writeText = async function (t) {
      window.__clip.calls += 1;
      if (window.__clip.refuse) throw new DOMException('Write permission denied.', 'NotAllowedError');
      window.__clip.text = String(t);
    };
    for (const k of ['write', 'read', 'readText']) C[k] = async function () { throw new DOMException('Permission denied.', 'NotAllowedError'); };
  }
  // A file saved is a link with a name to save under, clicked: its name and what the link led to are kept.
  window.__saved = [];
  const made = new Map();
  const make = URL.createObjectURL;
  URL.createObjectURL = function (o) { const url = make.call(URL, o); made.set(url, o); return url; };
  const click = HTMLAnchorElement.prototype.click;
  HTMLAnchorElement.prototype.click = function () {
    if (this.hasAttribute('download')) { window.__saved.push({ name: this.download, blob: made.get(this.href) }); return undefined; }
    return click.call(this);
  };
  window.__save = async () => {
    const f = window.__saved.shift();
    const b = new Uint8Array(await f.blob.arrayBuffer());
    let s = '';
    for (let i = 0; i < b.length; i += 32768) s += String.fromCharCode.apply(null, b.subarray(i, i + 32768));
    return [f.name, btoa(s)];
  };
  // Each key as it goes down, kept as the event itself: whether the page took it is read off the event when the test
  // asks, by which time every handler of the page's has had it.
  window.__keys = [];
  window.addEventListener('keydown', (e) => { window.__keys.push(e); }, true);
  // What the workers are asked, in order, the one that was asked last, how many that were asked something are still there,
  // and how many answers the page has had and dealt with. What they are asked can be held back, or what is of one kind of
  // it, and let through later, all of it or the first so many: what is typed meanwhile is typed while the page waits for
  // its answer, however fast the machine is. What one was asked that is let go is not asked any more.
  window.__sent = [];
  window.__held = [];
  let holds = null;
  window.__hold = (kind = 'all') => { holds = kind; };
  window.__let = (n = Infinity) => { if (n >= window.__held.length) holds = null; window.__held.splice(0, n).forEach((x) => x.send()); };
  const there = new Set();
  window.__workers = () => there.size;
  window.__answered = 0;
  if (typeof Worker === 'function') {
    const { postMessage, terminate } = Worker.prototype;
    Worker.prototype.postMessage = function (m, ...more) {
      // After the page's own listener, which it gives a worker before it asks it anything.
      if (!there.has(this)) this.addEventListener('message', (e) => { if (!e.data || e.data.type !== 'progress') window.__answered += 1; });
      there.add(this);
      window.__sent.push((m && m.type) || '');
      window.__asked = { worker: this, id: m && m.id };
      const send = () => postMessage.call(this, m, ...more);
      if (holds === 'all' || (holds && m && m.type === holds)) window.__held.push({ worker: this, send }); else send();
    };
    Worker.prototype.terminate = function () {
      there.delete(this);
      window.__held.splice(0, Infinity, ...window.__held.filter((x) => x.worker !== this));
      return terminate.call(this);
    };
  }
  // Every line the status line is given, in order: how a run ended is waited for there, so that a line of an earlier
  // run is not taken for this one's. The banner's are kept as well.
  window.__said = [];
  window.__told = [];
  document.addEventListener('DOMContentLoaded', () => {
    const line = document.getElementById('facStatus');
    if (line) new MutationObserver(() => { window.__said.push(line.textContent); }).observe(line, { childList: true, characterData: true, subtree: true });
    new MutationObserver(() => {
      const el = document.querySelector('#failureBanner .failure-banner-text');
      if (el && el.textContent && el.textContent !== window.__told[window.__told.length - 1]) window.__told.push(el.textContent);
    }).observe(document.body, { childList: true, characterData: true, subtree: true });
  });
  // How often something was typed into a field, and how often the row of tabs came to rest after moving: what the
  // test waits for after typing, and after a press on a button that moves the row.
  window.__typed = 0;
  document.addEventListener('input', () => { window.__typed += 1; }, true);
  window.__rested = 0;
  document.addEventListener('scrollend', (e) => {
    if (e.target && e.target.classList && e.target.classList.contains('fac-tabs')) window.__rested += 1;
  }, true);
  // How each change reached the model text: 'insertText' and the like where the browser typed it, '' where the page set it.
  window.__inputs = [];
  document.addEventListener('input', (e) => { if (e.target && e.target.id === 'facModelText') window.__inputs.push(e.inputType || ''); }, true);
  // The marks of a name, and the text under one of them: read off the text nodes, since thousands of ranges that the
  // browser keeps up with the page would slow the page that is tested. One that is no longer on the page has no text.
  const marksOf = (name) => { const h = typeof CSS !== 'undefined' && CSS.highlights ? CSS.highlights.get(name) : null; return h ? [...h] : []; };
  const under = (r) => {
    if (!r.startContainer.isConnected || !r.endContainer.isConnected) return '(gone from the page)';
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    walker.currentNode = r.startContainer;
    let text = '';
    for (let n = r.startContainer; n; n = walker.nextNode()) {
      text += n.data.slice(n === r.startContainer ? r.startOffset : 0, n === r.endContainer ? r.endOffset : n.data.length);
      if (n === r.endContainer) return text;
    }
    return '(without an end)';
  };
  // What Find marks: each mark's line (the n-th child of the copy under the text), where on the line it starts, its text.
  window.__marks = (name) => {
    const code = document.getElementById('facHighlight').firstElementChild;
    const nth = new Map([...code.children].map((c, i) => [c, i]));
    return marksOf(name).map((r) => {
      let el = r.startContainer;
      while (el && el.parentNode !== code) el = el.parentNode;
      if (!el) return [-1, -1, under(r)];
      const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
      let before = r.startOffset;
      for (let n = walker.nextNode(); n && n !== r.startContainer; n = walker.nextNode()) before += n.data.length;
      return [nth.get(el), before, under(r)];
    }).sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  };
  window.__markTexts = (name) => marksOf(name).map(under);
  // Where the first mark of a name is on the screen.
  window.__markBox = (name) => {
    const r = document.createRange(), m = marksOf(name)[0];
    r.setStart(m.startContainer, m.startOffset);
    r.setEnd(m.endContainer, m.endOffset);
    return r.getBoundingClientRect();
  };
  // One series of the run on Charts, by its place in the arrays the solver's worker sent, and not by the page's own reader.
  window.__col = (name) => {
    const r = FacsimileUI.state.result;
    if (name === 't') return Array.from(r.t.subarray(0, r.n));
    const bare = name.startsWith('[state] ') ? name.slice(8) : null;
    const k = bare === null ? r.observeNames.indexOf(name) : r.species.indexOf(bare);
    if (k < 0) return null;
    const flat = bare === null ? r.observed : r.states, w = bare === null ? r.observeNames.length : r.nspecies;
    return Array.from({ length: r.n }, (_, i) => flat[i * w + k]);
  };
  // Whether an element is on the screen at all: asked of its boxes, since a display of the page's own beats [hidden].
  window.__there = (x) => { const e = typeof x === 'string' ? document.getElementById(x) : x; return !!e && e.getClientRects().length > 0; };
  // The run in figures, as the page has it: [name, start, highest, when, end].
  window.__figures = () => [...document.querySelectorAll('#facFigures tbody tr')].map((tr) => [tr.dataset.name, ...[...tr.querySelectorAll('td')].map((td) => td.textContent)]);
  // The list on Compare, a row to a run.
  window.__rows = () => [...document.querySelectorAll('#facCmpTable tbody tr')].map((tr) => {
    const says = tr.querySelector('.fac-run-says');
    const line = tr.querySelector('.fac-swatch line');
    return {
      id: tr.dataset.id, name: tr.querySelector('.fac-run-name').value, drawn: tr.querySelector('.fac-run-tick input').checked,
      ref: tr.classList.contains('ref'), says: says ? says.textContent : '', bad: !!says && says.classList.contains('bad'),
      colour: line.getAttribute('stroke'), dash: line.getAttribute('stroke-dasharray') || '',
      cells: Object.fromEntries([...tr.querySelectorAll('td[data-name]')].map((td) => {
        const of = (c) => { const e = td.querySelector(c); return e ? e.textContent : ''; };
        return [td.dataset.name, { v: td.firstChild.data, when: of('.fac-when'), apart: of('.fac-apart') }];
      })),
    };
  });
  // The lines of a chart: what Plotly holds, and how many of them it has drawn.
  window.__chart = (id) => {
    const d = typeof id === 'string' ? document.getElementById(id) : id;
    if (!d || !d.data) return null;
    const axis = (a) => (a ? { type: a.type || 'linear', range: a.range ? Array.from(a.range) : null, title: a.title ? a.title.text || a.title : '' } : null);
    return {
      lines: d.data.map((t) => ({ name: t.name, n: t.x.length, color: t.line && t.line.color, dash: (t.line && t.line.dash) || 'solid', width: t.line && t.line.width, meta: t.meta, y: t.yaxis || 'y' })),
      drawn: d.querySelectorAll('.scatterlayer .trace').length, x: axis(d.layout.xaxis), y: axis(d.layout.yaxis),
      notes: (d.layout.annotations || []).map((a) => [a.x, a.text]),
    };
  };
})();
"""

# key: (the virtual key code, the code, the text it types)
KEYS = {
    'Enter': (13, 'Enter', '\r'), 'Escape': (27, 'Escape', None), 'Tab': (9, 'Tab', None),
    'ArrowLeft': (37, 'ArrowLeft', None), 'ArrowRight': (39, 'ArrowRight', None),
    'ArrowUp': (38, 'ArrowUp', None), 'ArrowDown': (40, 'ArrowDown', None), ' ': (32, 'Space', ' '),
    'Home': (36, 'Home', None), 'End': (35, 'End', None), 'F3': (114, 'F3', None), 'F13': (124, 'F13', None),
    '/': (191, 'Slash', '/'), 'f': (70, 'KeyF', 'f'), 's': (83, 'KeyS', 's'), 'z': (90, 'KeyZ', 'z'), 'y': (89, 'KeyY', 'y'),
    '.': (190, 'Period', '.'), **{str(n): (48 + n, f'Digit{n}', str(n)) for n in range(10)},
}
# What a key that types nothing is sent with: the character a Mac gives it. Without one, Chrome on a Mac takes a key the
# page leaves alone for the first entry of its menus that has no key of its own, and opens "About Chrome" over whatever
# this test, or another in the same browser, is looking at.
MUTE = {'Escape': '\x1b', 'Tab': '\t', 'ArrowUp': '\uf700', 'ArrowDown': '\uf701', 'ArrowLeft': '\uf702', 'ArrowRight': '\uf703',
        'Home': '\uf729', 'End': '\uf72b', 'F3': '\uf706', 'F13': '\uf710'}
ALT, CTRL, META, SHIFT = 1, 2, 4, 8


class Browser:
    """The one connection to the browser; each page's messages are told apart by its session."""

    def __init__(self, ws):
        self.ws = ws
        self.n = 0
        self.pending = {}
        self.pages = {}

    async def call(self, method, params=None, session=None):
        self.n += 1
        i = self.n
        msg = {'id': i, 'method': method, 'params': params or {}}
        if session:
            msg['sessionId'] = session
        fut = asyncio.get_running_loop().create_future()
        self.pending[i] = fut
        await self.ws.send(json.dumps(msg))
        r = await asyncio.wait_for(fut, 600)
        if 'error' in r and not session:
            raise RuntimeError(f'{method}: {r["error"].get("message")}')
        return r.get('result', {})

    async def pump(self):
        async for raw in self.ws:
            r = json.loads(raw)
            if 'id' in r:
                fut = self.pending.pop(r['id'], None)
                if fut and not fut.done():
                    fut.set_result(r)
            elif r.get('sessionId') in self.pages:
                self.pages[r['sessionId']].heard(r['method'], r.get('params', {}))


class Page:
    """A page in a profile of its own, and what its part of the test found."""
    # Whether it can be touched, and pressed with the mouse's right button: test-webkit.py's pages cannot.
    FINGER = RIGHT = True

    def __init__(self, browser, name):
        self.b = browser
        self.name = name
        self.sid = self.tid = self.ctx = None
        self.errors, self.console, self.dialogs = [], [], 0
        self.lines, self.checks, self.failures = [], 0, []
        self.folder = None

    # --- what was found --------------------------------------------------------------------------------------------
    def check(self, label, got, want=True):
        self.checks += 1
        ok = got == want
        self.lines.append(f'{"ok  " if ok else "FAIL"}  {label}' + ('' if ok else f': {got!r} (expected {want!r})'))
        if not ok:
            self.failures.append(label)

    def note(self, text):
        self.lines.append(f'      ({text})')

    def heard(self, method, params):
        if method == 'Runtime.exceptionThrown':
            d = params['exceptionDetails']
            self.errors.append(str(d.get('exception', {}).get('description') or d.get('text', ''))[:300])
        elif method == 'Runtime.consoleAPICalled' and params.get('type') in ('error', 'warning', 'assert'):
            self.console.append(' '.join(str(a.get('value', a.get('description', ''))) for a in params.get('args', []))[:300])
        elif method == 'Page.javascriptDialogOpening':
            # A box of the browser's own: counted, and answered so that the run goes on.
            self.dialogs += 1
            asyncio.create_task(self.call('Page.handleJavaScriptDialog', {'accept': False}))

    # --- the page --------------------------------------------------------------------------------------------------
    async def call(self, method, params=None):
        return await self.b.call(method, params, self.sid)

    async def ev(self, expr):
        r = await self.call('Runtime.evaluate', {'expression': expr, 'returnByValue': True, 'awaitPromise': True})
        if 'exceptionDetails' in r:
            return 'EXCEPTION: ' + str(r['exceptionDetails'].get('exception', {}).get('description', ''))[:300]
        return r.get('result', {}).get('value')

    async def open(self, width=1500, height=950, frag='', mobile=False, first='', load=True):
        """The page in a tab and a profile of its own; `first` is run before any script of the page's."""
        self.ctx = (await self.b.call('Target.createBrowserContext', {'disposeOnDetach': True}))['browserContextId']
        await self.b.call('Browser.setDownloadBehavior', {'behavior': 'deny', 'browserContextId': self.ctx})
        self.tid = (await self.b.call('Target.createTarget', {'url': 'about:blank', 'browserContextId': self.ctx, 'newWindow': True}))['targetId']
        self.sid = (await self.b.call('Target.attachToTarget', {'targetId': self.tid, 'flatten': True}))['sessionId']
        self.b.pages[self.sid] = self
        for m in ('Runtime.enable', 'Page.enable', 'DOM.enable', 'Network.enable'):
            await self.call(m)
        # Network.enable first: without it the cache is not turned off, and a file changed since the browser last read
        # it is served as it was.
        await self.call('Network.setCacheDisabled', {'cacheDisabled': True})
        await self.call('Emulation.setFocusEmulationEnabled', {'enabled': True})
        # A light page whatever the Mac is set to: the colours are looked at.
        await self.call('Emulation.setEmulatedMedia', {'features': [{'name': 'prefers-color-scheme', 'value': 'light'}]})
        if SLOW > 1:
            await self.call('Emulation.setCPUThrottlingRate', {'rate': SLOW})
        if LAG > 0:
            await self.call('Network.emulateNetworkConditions', {'offline': False, 'latency': LAG, 'downloadThroughput': -1, 'uploadThroughput': -1})
        await self.size(width, height, mobile)
        await self.call('Page.addScriptToEvaluateOnNewDocument', {'source': STANDINS + first})
        if load:
            await self.goto(frag)

    async def close(self):
        if self.folder:
            shutil.rmtree(self.folder, ignore_errors=True)
        for method, params in (('Target.closeTarget', {'targetId': self.tid}), ('Target.disposeBrowserContext', {'browserContextId': self.ctx})):
            try:
                await self.b.call(method, params)
            except Exception:  # gone already
                pass
        self.b.pages.pop(self.sid, None)

    async def goto(self, frag=''):
        """The page loaded at an address, and waited for until it has compiled its text."""
        for again in (False, True):
            await self.call('Page.navigate', {'url': 'about:blank'})
            await self.settle('location.href', 'about:blank')
            await self.call('Page.navigate', {'url': URL + frag})
            got = await self.until(WHOLE, limit=None if again else min(LIMIT, 45))
            if got is True:
                return
            # A file that did not arrive leaves the page without a part of itself: once more, and said.
            if again:
                raise RuntimeError(f'the page never came up whole ({str(got)[:80]!r})')
            self.note(f'the page did not come up whole: {str(got)[:80]!r}; loaded once more')

    async def reload(self):
        """The page loaded again, as a visit that comes back: what it kept is there."""
        for again in (False, True):
            await self.ev('window.__before = true')
            await self.call('Page.reload', {'ignoreCache': True})
            got = await self.until(f'!window.__before && {WHOLE}', limit=None if again else min(LIMIT, 45))
            if got is True:
                return
            if again:
                raise RuntimeError(f'the page never came up whole ({str(got)[:80]!r})')
            self.note(f'the page did not come up whole: {str(got)[:80]!r}; loaded once more')

    async def size(self, width, height, mobile=False):
        await self.call('Emulation.setDeviceMetricsOverride', {'width': width, 'height': height, 'deviceScaleFactor': 1, 'mobile': mobile})
        await self.call('Emulation.setTouchEmulationEnabled', {'enabled': mobile})
        # The window is that wide to the page, and the page has been drawn at it: what watches a size has been told.
        await self.until(f'window.innerWidth === {width}', limit=10)
        await self.frames()

    async def file(self, name, content):
        """A file of the test's own on this machine; its path."""
        if self.folder is None:
            self.folder = tempfile.mkdtemp(prefix='factest-')
        path = os.path.join(self.folder, name)
        with open(path, 'wb') as f:
            f.write(content if isinstance(content, bytes) else content.encode('utf-8'))
        return path

    # --- waiting --------------------------------------------------------------------------------------------------
    async def until(self, expr, limit=None):
        """The page asked until the expression is true: at once where it is, for LIMIT seconds at the most. True, or
        what the expression gave last."""
        return await self.settle(expr, True, limit)

    async def settle(self, expr, want, limit=None):
        """The page asked until the expression gives what is wanted. What it gave last, for a check to judge; and a line in
        the part's list where it never came, for a wait that no check looks at."""
        limit = LIMIT if limit is None else limit
        end = time.monotonic() + limit
        while True:
            got = await self.ev(expr)
            if got == want:
                return got
            if time.monotonic() >= end:
                self.note(f'waited {limit:.0f} s in vain for {" ".join(expr.split())[:120]}: {str(got)[:80]!r}')
                return got
            await asyncio.sleep(ASK)

    async def need(self, expr, what, limit=None):
        """What a part cannot go on without, waited for; the part stops, saying what never came, where it does not come."""
        got = await self.until(expr, limit)
        if got is not True:
            raise RuntimeError(f'{what} never came ({got!r}); the status line says {await self.ev(STATUS)!r}')

    async def frames(self, n=2):
        """Frames of the page drawn: what the page puts off to its next frame has then been done."""
        await self.ev('new Promise((r) => { let n = %d; const f = () => (n-- > 0 ? requestAnimationFrame(f) : r(true)); f(); })' % n)

    async def compiled(self):
        """The compile of the text now in the box waited for; what the status line says then."""
        await self.until(COMPILED)
        return await self.ev(STATUS)

    async def told(self, since=0):
        """What the banner said last, from its `since`-th line on, waited for."""
        await self.until(f'window.__told.length > {since}', limit=20)
        return await self.ev(f'window.__told.slice({since}).pop() || ""')

    # --- the mouse and the keys --------------------------------------------------------------------------------------
    async def spot(self, sel):
        """The middle of an element that is waited for until it is there, stands still and is what a press at that
        point reaches: whatever lies on top of it is otherwise what is hit."""
        spot = ("(() => { const e = document.querySelector(%s); if (!e) return null; e.scrollIntoView({ block: 'nearest', inline: 'nearest' });"
                " const r = e.getBoundingClientRect(); if (!r.width || !r.height) return null;"
                " const x = r.left + r.width / 2, y = r.top + r.height / 2; const hit = document.elementFromPoint(x, y);"
                " return hit && (hit === e || e.contains(hit)) ? [x, y] : null; })()" % json.dumps(sel))
        end = time.monotonic() + min(LIMIT, 30)
        at = await self.ev(spot)
        while True:
            await asyncio.sleep(ASK)
            was, at = at, await self.ev(spot)
            if isinstance(at, list) and at == was:
                return at
            if time.monotonic() >= end:
                raise RuntimeError(f'nothing to press at {sel}')

    async def mouse(self, kind, x, y, **more):
        await self.call('Input.dispatchMouseEvent', {'type': kind, 'x': x, 'y': y, **more})

    async def press(self, sel, meanwhile=None):
        """A press of the mouse in the middle of an element; what is to happen `meanwhile` does before it is let go."""
        x, y = await self.spot(sel)
        await self.mouse('mouseMoved', x, y)
        await self.mouse('mousePressed', x, y, button='left', buttons=1, clickCount=1)
        if meanwhile:
            await meanwhile()
        await self.mouse('mouseReleased', x, y, button='left', clickCount=1)

    async def point(self, sel):
        """The mouse brought over an element."""
        x, y = await self.spot(sel)
        await self.mouse('mouseMoved', x, y)

    async def key(self, k, mods=0, commands=None, half=None):
        """A key pressed and let go, with what is held with it, or only its one `half`, 'down' or 'up'. A key held with Ctrl
        or the Command key types nothing."""
        vk, code, text = KEYS[k]
        typed = text if text and not mods & (CTRL | META) else None
        name = k.upper() if mods & SHIFT and len(k) == 1 else k
        down = {'type': 'keyDown' if typed else 'rawKeyDown', 'key': name, 'code': code, 'windowsVirtualKeyCode': vk,
                'nativeVirtualKeyCode': vk, 'modifiers': mods, 'text': text or MUTE[k]}
        if commands:
            down['commands'] = commands
        if half != 'up':
            await self.call('Input.dispatchKeyEvent', down)
        if half != 'down':
            await self.call('Input.dispatchKeyEvent', {'type': 'keyUp', 'key': name, 'code': code, 'windowsVirtualKeyCode': vk,
                                                       'nativeVirtualKeyCode': vk, 'modifiers': mods})

    async def keys_seen(self):
        """The keys pressed since this was last asked, and whether the page took each."""
        return await self.ev('window.__keys.splice(0).map((e) => [e.key, e.defaultPrevented])')

    async def typed(self, text):
        """Text typed where the keyboard is, as an input method hands it over, and waited for until the field has it."""
        before = await self.ev('window.__typed')
        await self.call('Input.insertText', {'text': text})
        await self.until(f'window.__typed > {before}')

    async def fill(self, sel, text):
        """A field's text typed over what it holds, by the keyboard."""
        await self.ev('(() => { const e = document.querySelector(%s); e.focus({ preventScroll: true }); e.select(); })()' % json.dumps(sel))
        if text:
            await self.typed(text)
        else:
            await self.ev("document.execCommand('delete')")

    async def put(self, sel, text):
        """A field typed over and left, which is when the page takes what most of them hold."""
        await self.fill(sel, text)
        await self.ev('document.querySelector(%s).blur()' % json.dumps(sel))

    async def choose(self, sel, value):
        """One of a list chosen. Some lists go back to their first line at once: whether it had it is asked before the page hears of it."""
        got = await self.ev("(() => { const e = document.querySelector(%s); e.value = %s; const had = e.value; e.dispatchEvent(new Event('change', { bubbles: true })); return had; })()"
                            % (json.dumps(sel), json.dumps(value)))
        if got != value:
            raise RuntimeError(f'{sel} has no {value!r} to choose ({got!r})')

    async def give(self, sel, *paths):
        """Files chosen in a file input."""
        root = await self.call('DOM.getDocument', {'depth': 0})
        node = await self.call('DOM.querySelector', {'nodeId': root['root']['nodeId'], 'selector': sel})
        await self.call('DOM.setFileInputFiles', {'files': list(paths), 'nodeId': node['nodeId']})

    async def drop(self, *paths):
        """Files brought over the page and let go on it, through the browser's own drag."""
        for kind in ('dragEnter', 'dragOver', 'drop'):
            await self.call('Input.dispatchDragEvent', {'type': kind, 'x': 700, 'y': 400, 'data': {'items': [], 'files': list(paths), 'dragOperationsMask': 1}})

    # --- the page's own parts --------------------------------------------------------------------------------------
    async def tab(self, name):
        await self.press(f'.fac-tabs [data-tab="{name}"]')

    async def setting(self, name, value):
        """A case setting typed over in the panel, and the text it makes compiled."""
        await self.put(f'[data-setting="{name}"]', value)
        await self.until("FacsimileUI.settingLines(document.getElementById('facModelText').value).get(%s).value === %s" % (json.dumps(name), json.dumps(value)))
        await self.compiled()

    async def run(self, sel='#facRun'):
        """Run pressed, and the run waited for to its end: what the status line said of how it ended."""
        since = await self.ev('window.__said.length')
        await self.press(sel)
        return await self.ended(since)

    async def ended(self, since):
        """How a run ended: the first line the status line was given, from its `since`-th on, that says so."""
        ends = 'window.__said.slice(%d).find((s) => /^(Done|Stopped|The run failed|The model text does not)/.test(s)) || ""' % since
        await self.until(f'!!({ends}) && !FacsimileUI.state.running')
        return await self.ev(ends)

    async def compare(self):
        """Compare's Run pressed, and its runs waited for."""
        await self.press('#facCmpRun')
        await self.need(COMPARED, 'the end of the runs on Compare')
        return await self.ev('__rows()')

    async def saved(self):
        """The file the page saved, waited for: its name and its bytes."""
        await self.need('window.__saved.length > 0', 'a file saved')
        name, b64 = await self.ev('__save()')
        return name, base64.b64decode(b64)


STATUS = "document.getElementById('facStatus').textContent"
TEXT = "document.getElementById('facModelText').value"
SEL = "(() => { const t = document.getElementById('facModelText'); return [t.selectionStart, t.selectionEnd]; })()"
BODY = "document.documentElement.scrollWidth <= window.innerWidth"
# What the page has kept for a later visit, as it is just now.
KEPT = "JSON.parse(localStorage.getItem('kvot-facsimile-v1') || '{}')"
# The page has compiled the text that is in the box, or found that it does not compile: it notes which text its last
# compile was of, when all that follows from the answer is on the page.
COMPILED = ("typeof FacsimileUI !== 'undefined' && !!document.getElementById('facModelText')"
            " && FacsimileUI.state.compiledText === document.getElementById('facModelText').value")
WHOLE = "document.readyState === 'complete' && typeof FacsimileUI !== 'undefined' && !!FacsimileUI.helpFocus && " + COMPILED
COMPARED = ("document.getElementById('facCmpRun').textContent !== 'Stop'"
            " && !__rows().some((r) => /^(waiting|running)/.test(r.says))")


# --- numbers ------------------------------------------------------------------------------------------------------
def reads(text, v, most=4):
    """Whether a figure on the page is the number: four figures of it (or `most`), one fewer where it is written with an exponent."""
    try:
        got = float(text)
    except (TypeError, ValueError):
        return False
    if v == 0:
        return got == 0
    last = 10.0 ** (math.floor(math.log10(abs(v))) - (most - 2 if 'e' in text else most - 1))
    return abs(got - v) <= 0.5001 * last


def figure(v):
    """A number as the page writes a figure of a run: four figures, or a power of ten under a thousandth and from 100,000."""
    if v == 0:
        return '0'
    if 1e-3 <= abs(v) < 1e5:
        return repr(float(f'{v:.4g}')).removesuffix('.0')
    return re.sub(r'e([+-])0*', r'e\1', f'{v:.2e}')


def digits(x, n):
    """A number of so many digits at the most, as the page writes one: 1.5 and not 1.50."""
    x = float(f'{x:.{n}g}')
    return str(int(x)) if x == int(x) else repr(x)


def off_by(v, of):
    """How far one figure is off another, as Compare writes it: in per cent, or as a factor from ten times on."""
    if v == of:
        return '0 %'
    if of == 0:
        return ''
    ratio = v / of
    if ratio >= 10 or 0 < ratio <= 0.1:
        return f'×{digits(ratio, 2)}'
    pc = 100 * (ratio - 1)
    return '<0.01 %' if abs(pc) < 0.01 else f'{"−" if pc < 0 else "+"}{digits(abs(pc), 2)} %'


def share_of(v, whole):
    """A share as the page writes it: three figures of a percentage, and no more than that it is little under a tenth."""
    pc = 100 * v / whole
    return '100 %' if pc >= 99.995 else f'{digits(pc, 3)} %' if pc >= 0.1 else '<0.1 %'


def time_reads(text, seconds):
    """Whether a time on the page is so many seconds: 12.3 s, 4.5 min, 6.789 h, 12.34 years."""
    m = re.fullmatch(r'([0-9.e+-]+) (s|min|h|years?)', text or '')
    if not m:
        return False
    unit = {'s': 1, 'min': 60, 'h': 3600, 'year': YEAR, 'years': YEAR}[m.group(2)]
    return abs(float(m.group(1)) * unit - seconds) <= 0.0051 * seconds


def at_time(t, y, at):
    """A series at a time, straight between its two nearest points."""
    for k in range(1, len(t)):
        if t[k] >= at:
            return y[k - 1] + (y[k] - y[k - 1]) * (at - t[k - 1]) / (t[k] - t[k - 1])
    return None


def near(a, b, share):
    return abs(a - b) <= share * max(abs(a), abs(b))


# --- files --------------------------------------------------------------------------------------------------------
NS = {'m': 'http://schemas.openxmlformats.org/spreadsheetml/2006/main'}


def sheets(book):
    """A workbook as the page wrote it: {sheet: rows of cells}."""
    with zipfile.ZipFile(io.BytesIO(book)) as z:
        shared = []
        if 'xl/sharedStrings.xml' in z.namelist():
            shared = [''.join(t.text or '' for t in si.iter(f'{{{NS["m"]}}}t')) for si in ET.fromstring(z.read('xl/sharedStrings.xml')).findall('m:si', NS)]
        rels = {r.get('Id'): r.get('Target') for r in ET.fromstring(z.read('xl/_rels/workbook.xml.rels'))}
        out = {}
        for s in ET.fromstring(z.read('xl/workbook.xml')).find('m:sheets', NS):
            target = rels[s.get('{http://schemas.openxmlformats.org/officeDocument/2006/relationships}id')].lstrip('/')
            rows = []
            for row in ET.fromstring(z.read(target if target.startswith('xl/') else f'xl/{target}')).iter(f'{{{NS["m"]}}}row'):
                cells = {}
                for c in row.findall('m:c', NS):
                    col = 0
                    for ch in re.match(r'[A-Z]+', c.get('r')).group(0):
                        col = col * 26 + ord(ch) - 64
                    v, inline = c.find('m:v', NS), c.find('m:is', NS)
                    if inline is not None:
                        cells[col - 1] = ''.join(t.text or '' for t in inline.iter(f'{{{NS["m"]}}}t'))
                    elif v is not None:
                        cells[col - 1] = shared[int(v.text)] if c.get('t') == 's' else v.text if c.get('t') == 'str' else float(v.text)
                rows.append([cells.get(k, '') for k in range(max(cells) + 1)] if cells else [])
            out[s.get('name')] = rows
        return out


def table(text):
    """A CSV's rows."""
    return list(csv.reader(io.StringIO(text)))


# --- the model text -------------------------------------------------------------------------------------------------
# A model of one's own, with none of the canister's settings or outputs: A = exp(-K t), for 3.15576 s.
OWN = '<SETTINGS>\nK = 0.5\nTEND = 1e-7\n<SPECIES>\nA B\n<INITIAL>\nA = 1\n<REACTIONS>\nA = B, kf = K\n<OUTPUTS>\nAA = A\n'


def places(text, what, case=False, word=False):
    """Where `what` stands in a text, one after another, by a rule written again here: [(from, to), ...]."""
    pat = re.escape(what)
    if word:
        if re.match(r'\w', what[0], re.A):
            pat = r'(?<![A-Za-z0-9_])' + pat
        if re.match(r'\w', what[-1], re.A):
            pat = pat + r'(?![A-Za-z0-9_])'
    return [(m.start(), m.end()) for m in re.finditer(pat, text, 0 if case else re.I)]


def line_col(text, pos):
    return [text.count('\n', 0, pos), pos - (text.rfind('\n', 0, pos) + 1)]


def marks_of(text, found):
    return [line_col(text, a) + [text[a:b]] for a, b in found]


async def select_text(p, a, b):
    await p.ev("(() => { const t = document.getElementById('facModelText'); t.focus({ preventScroll: true }); t.setSelectionRange(%d, %d); })()" % (a, b))


async def set_text(p, text):
    """The model text replaced whole, as a paste over all of it, and compiled."""
    await p.ev("(() => { const t = document.getElementById('facModelText'); t.value = %s; t.dispatchEvent(new Event('input', { bubbles: true })); })()" % json.dumps(text))
    return await p.compiled()


# ---------------------------------------------------------------------------------------------------------------------
# The row of tabs, the Export menu, the panel's edge
# ---------------------------------------------------------------------------------------------------------------------
TABS = ['charts', 'table', 'reactions', 'compare', 'model', 'jacobian', 'code', 'help']
ROW = """(() => {
  const list = document.querySelector('.fac-tabs');
  const tabs = [...list.querySelectorAll('button[data-tab]')];
  const l = list.getBoundingClientRect();
  const a = tabs.find((b) => b.classList.contains('active'));
  const r = a ? a.getBoundingClientRect() : null;
  return {
    names: tabs.map((b) => b.dataset.tab),
    on: tabs.filter((b) => b.classList.contains('active')).map((b) => b.dataset.tab),
    selected: tabs.filter((b) => b.getAttribute('aria-selected') === 'true').map((b) => b.dataset.tab),
    stop: tabs.filter((b) => b.tabIndex === 0).map((b) => b.dataset.tab),
    panes: [...document.querySelectorAll('.fac-pane')].filter(__there).map((p) => p.id.slice(5)),
    focus: document.activeElement && document.activeElement.dataset ? document.activeElement.dataset.tab || '' : '',
    scroll: Math.round(list.scrollLeft),
    over: list.scrollWidth > list.clientWidth + 1,
    back: __there('facTabsBack'), on_: __there('facTabsOn'),
    fadeBack: list.classList.contains('more-back') && /gradient\\(to right/.test(getComputedStyle(list).maskImage),
    fadeOn: list.classList.contains('more-on') && /to left|calc\\(100% - 46px\\)/.test(getComputedStyle(list).maskImage),
    // Whether each of the two buttons is over its own end of the row.
    ends: [Math.abs(document.getElementById('facTabsBack').getBoundingClientRect().left - l.left) < 1.5, Math.abs(document.getElementById('facTabsOn').getBoundingClientRect().right - l.right) < 1.5],
    bar: list.offsetHeight - list.clientHeight,
    // The open tab clear of the row's faded ends, or at the row's very end.
    seen: !r ? null : (a === tabs[0] ? r.left >= l.left - 0.5 : r.left >= l.left + 45.5)
      && (a === tabs[tabs.length - 1] ? r.right <= l.right + 0.5 : r.right <= l.right - 45.5),
  };
})()"""
MENU = """(() => {
  const m = document.getElementById('facExport'), b = document.getElementById('facExportBtn');
  const r = m.getBoundingClientRect(), q = b.getBoundingClientRect();
  const items = [...m.querySelectorAll('.fac-menu-item')];
  return { open: m.matches(':popover-open'), at: items.indexOf(document.activeElement), n: items.length,
    under: Math.abs(r.top - q.bottom - 4) <= 1 && Math.abs(r.right - q.right) <= 1 };
})()"""
EDGE = """(() => {
  const h = document.getElementById('facResize'), s = document.getElementById('facSide').getBoundingClientRect();
  return { width: Math.round(s.width), now: Number(h.getAttribute('aria-valuenow')), min: Number(h.getAttribute('aria-valuemin')),
    max: Number(h.getAttribute('aria-valuemax')), most: Math.round(document.querySelector('.fac').getBoundingClientRect().width * 0.6) };
})()"""


async def part_tabs(p):
    await p.open()
    row = await p.ev(ROW)
    p.check('the tabs are a list of tabs to a screen reader', [await p.ev("document.querySelector('.fac-tabs').getAttribute('role')"), row['names']], ['tablist', TABS])
    p.check('  each a tab that names its part of the page, which names it back', await p.ev(
        "[...document.querySelectorAll('.fac-tabs button[data-tab]')].filter((b) => { const q = document.getElementById(b.getAttribute('aria-controls') || '-');"
        " return !(b.getAttribute('role') === 'tab' && q && q.getAttribute('role') === 'tabpanel' && q.id === 'pane-' + b.dataset.tab"
        " && q.getAttribute('aria-labelledby') === b.id); }).map((b) => b.dataset.tab)"), [])
    p.check('  one of them open: selected, the one stop of the Tab key in the row, and its part the one shown',
            [row['on'], row['selected'], row['stop'], row['panes']], [['charts']] * 4)
    p.check('at 1,500 px the row has room for every tab: no button at either end, nothing faded',
            [row['over'], row['back'], row['on_'], row['fadeBack'], row['fadeOn']], [False] * 5)

    # --- the arrow keys ----------------------------------------------------------------------------------------------
    async def at():
        r = await p.ev(ROW)
        return [r['on'], r['selected'], r['stop'], r['panes'], r['focus']]

    def on(name):
        return [[name]] * 4 + [name]

    await p.ev("document.querySelector('.fac-tabs button.active').focus()")
    await p.key('End')
    p.check('End, with the keyboard on a tab, opens the last and puts the keyboard on it', await at(), on('help'))
    await p.key('ArrowRight')
    p.check('the right arrow from the last goes round to the first', await at(), on('charts'))
    await p.key('ArrowRight')
    p.check('  and from there to the next', await at(), on('table'))
    await p.key('ArrowLeft')
    p.check('the left arrow to the one before', await at(), on('charts'))
    await p.key('ArrowLeft')
    p.check('  and from the first round to the last', await at(), on('help'))
    await p.key('Home')
    p.check('Home opens the first', await at(), on('charts'))
    await p.keys_seen()
    await p.key('End')
    p.check('  the key is the row\'s and not the browser\'s as well, and the tab is kept at once', [await p.keys_seen(), await p.ev(f'{KEPT}.view.tab')], [[['End', True]], 'help'])
    await p.key('Home')
    await p.keys_seen()
    await p.key('ArrowRight', SHIFT)
    await p.key('ArrowLeft', ALT)
    seen = await p.keys_seen()
    p.check('an arrow held with Shift or Alt is not the row\'s: the tab stays, and the key is left to the browser',
            [(await at())[0], [k[1] for k in seen]], [['charts'], [False, False]])
    await p.key('Tab')
    p.check('the Tab key leaves the row from the open tab: the row is one stop', await p.ev("!document.activeElement.closest('.fac-tabs')"), True)

    await p.tab('code')
    kept = await p.ev(f'{KEPT}.view.tab')
    await p.reload()
    p.check('the tab open last is the one a later visit opens on, kept as soon as it is opened', [kept, (await p.ev(ROW))['on']], ['code', ['code']])

    # --- the Export menu -----------------------------------------------------------------------------------------------
    await p.tab('table')
    await p.press('#facExportBtn')
    await p.until(f'({MENU}).at === 0')
    menu = await p.ev(MENU)
    p.check('Export opens a menu under its button, right edges together, the keyboard on its first entry', [menu['open'], menu['under'], menu['at'], menu['n']], [True, True, 0, 5])
    p.check('  each entry says beside its name what it writes', await p.ev(
        "[...document.querySelectorAll('#facExport .fac-menu-item')].filter((e) => !(e.dataset.hint && getComputedStyle(e, '::after').content === JSON.stringify(e.dataset.hint))).map((e) => e.textContent)"), [])
    went = []
    await p.keys_seen()
    for k in ('ArrowDown', 'End', 'ArrowDown', 'ArrowUp', 'Home'):
        await p.key(k)
        went.append((await p.ev(MENU))['at'])
    p.check('  the arrows, Home and End go through its entries, round the ends, and move nothing else', [went, [k[1] for k in await p.keys_seen()]], [[1, 4, 0, 4, 0], [True] * 5])
    await p.press('#facTableNote')
    p.check('  a press elsewhere shuts it', await p.until(f'!({MENU}).open', limit=10), True)
    await p.press('#facExportBtn')
    await p.until(f'({MENU}).open')
    await p.press('#facCsvBtn')
    p.check('an entry chosen shuts it; with nothing run there is no file, and the page says what to do first',
            [await p.until(f'!({MENU}).open', limit=10), await p.told(), await p.ev('window.__saved.length')], [True, 'Run the model first.', 0])

    # --- the panel's edge ---------------------------------------------------------------------------------------------
    first = await p.ev(EDGE)
    p.check('the edge between the panel and the work area is a separator that says the panel\'s width and its limits',
            [await p.ev("document.getElementById('facResize').getAttribute('role')"), first['now'], first['min'], first['max']],
            ['separator', first['width'], 260, first['most']])
    await p.ev("document.getElementById('facResize').focus()")
    widths = []
    for k, mods in (('ArrowRight', 0), ('ArrowRight', SHIFT), ('ArrowLeft', 0), ('Home', 0), ('ArrowLeft', 0), ('End', 0), ('Enter', 0)):
        await p.key(k, mods)
        e = await p.ev(EDGE)
        widths.append(e['width'])
        if e['now'] != e['width']:
            widths.append(f'and says {e["now"]}')
    w = first['width']
    p.check('the arrows move it 16 px, with Shift 64, Home to its narrowest and End to its widest, no further; Enter puts it back',
            widths, [w + 16, w + 80, w + 64, 260, 260, first['most'], w])
    await p.key('ArrowRight')
    p.check('  the width is kept at once', await p.ev(f'{KEPT}.sideWidth'), w + 16)
    await p.key('Enter')
    await p.keys_seen()
    await p.key('ArrowRight', CTRL)
    p.check('  an arrow held with Ctrl is not the edge\'s', [await p.keys_seen(), (await p.ev(EDGE))['width']], [[['ArrowRight', False]], w])

    async def drag(button, held):
        x, y = await p.spot('#facResize')
        await p.mouse('mouseMoved', x, y)
        await p.mouse('mousePressed', x, y, button=button, buttons=held, clickCount=1)
        for k in range(1, 6):
            await p.mouse('mouseMoved', x + 20 * k, y, button=button, buttons=held)
        await p.mouse('mouseReleased', x + 100, y, button=button, clickCount=1)
        return (await p.ev(EDGE))['width']

    await p.ev('document.activeElement.blur()')
    if p.RIGHT:
        p.check('the right button of the mouse does not take hold of it', await drag('right', 2), w)
    p.check('dragged 100 px it is 100 px wider, and the keyboard is on it', [await drag('left', 1), await p.ev('document.activeElement.id')], [w + 100, 'facResize'])
    x, y = await p.spot('#facResize')
    for off in (2, -2, 1):
        await p.mouse('mouseMoved', x + off, y)
    p.check('  let go, it stays where it is as the mouse moves on over it', (await p.ev(EDGE))['width'], w + 100)
    await p.reload()
    p.check('  and so it is at a later visit', [(await p.ev(EDGE))[k] for k in ('width', 'now')], [w + 100, w + 100])
    x, y = await p.spot('#facResize')
    for n in (1, 2):
        await p.mouse('mousePressed', x, y, button='left', buttons=1, clickCount=n)
        await p.mouse('mouseReleased', x, y, button='left', clickCount=n)
    p.check('  two quick presses on it give the panel its own width back', (await p.ev(EDGE))['width'], w)
    if p.FINGER:
        await p.ev('document.activeElement.blur()')
        await p.call('Emulation.setTouchEmulationEnabled', {'enabled': True})
        x, y = await p.spot('#facResize')
        for k in range(7):
            await p.call('Input.dispatchTouchEvent', {'type': 'touchStart' if k == 0 else 'touchMove', 'touchPoints': [{'x': x + 10 * k, 'y': y + k}]})
        await p.call('Input.dispatchTouchEvent', {'type': 'touchEnd', 'touchPoints': []})
        await p.call('Emulation.setTouchEmulationEnabled', {'enabled': False})
        p.check('dragged by a finger, down a little as well, it follows it too', [(await p.ev(EDGE))['width'], await p.ev('document.activeElement.id')], [w + 60, 'facResize'])
    await p.size(2200, 900)
    await p.ev("document.getElementById('facResize').focus()")
    await p.key('End')
    widths = []
    for wide in (2200, 1300, 900, 2200):
        await p.size(wide, 900)
        widths.append(await p.ev("[Math.round(document.getElementById('facSide').getBoundingClientRect().width), innerWidth - Math.round(document.getElementById('facResize').getBoundingClientRect().right)]"))
    p.check('at its widest, and then the window made smaller, it gives way, so that the edge and the work area stay in the window; and is as wide as before in a window as wide as before',
            widths, [[1320, 872], [780, 512], [540, 352], [1320, 872]])
    await p.key('Enter')

    # --- a row too narrow for the tabs ----------------------------------------------------------------------------------
    await p.size(390, 844, mobile=True)
    p.check('the window made as narrow as a phone, a button comes at the row\'s right end by itself', await p.until(f'({ROW}).on_', limit=15), True)
    await p.ev("document.querySelector('[data-tab=\"charts\"]').click()")
    row = await p.ev(ROW)
    p.check('on a phone the row is too narrow: a button at its right end, the row faded under it, nothing at its left',
            [row['over'], row['back'], row['on_'], row['fadeBack'], row['fadeOn'], row['scroll']], [True, False, True, False, True, 0])

    async def moved(sel):
        before = await p.ev('window.__rested')
        await p.press(sel)
        await p.until(f'window.__rested > {before}')
        return await p.ev(ROW)

    one = await moved('#facTabsOn')
    p.check('  the button moves it on, and there is one at its left as well', [one['scroll'] > 100, one['back'], one['fadeBack']], [True, True, True])
    await p.ev("document.querySelector('.fac-tabs').scrollLeft = 60")
    both = f'(() => {{ const r = {ROW}; return [r.back, r.on_, r.fadeBack, r.fadeOn, ...r.ends]; }})()'
    p.check('  in between there is one at either end, over that end, and the row is faded under both', await p.settle(both, [True] * 6, limit=10), [True] * 6)
    for _ in range(6):
        if not one['on_']:
            break
        one = await moved('#facTabsOn')
    p.check('  to its end, where the button on the right goes', [one['on_'], one['fadeOn'], one['back']], [False, False, True])
    one = await moved('#facTabsBack')
    p.check('  the one on the left moves it back', one['on_'], True)
    out = []
    await p.ev("document.querySelector('.fac-tabs button.active').focus({ preventScroll: true })")
    for k in ['ArrowRight'] * len(TABS) + ['ArrowLeft'] * len(TABS):
        await p.key(k)
        r = await p.settle(f'(() => {{ const r = {ROW}; return r.seen ? "seen" : r.on[0]; }})()', 'seen', limit=5)
        if r != 'seen':
            out.append([k, r])
    p.check('  and every tab opened, on the way out and on the way back, is brought into sight, clear of the faded ends', out, [])


# ---------------------------------------------------------------------------------------------------------------------
# Charts: before a run, the run in figures, what the results are of, the axes
# ---------------------------------------------------------------------------------------------------------------------
MAIN = [('TMP', 1), ('PRESSP', 1), ('H2ORH', 100), ('H2OTOTAL', 1), ('O2MOL', 1), ('H2MOL', 1), ('N2MOL', 1), ('HNO3MOL', 1), ('HNO2MOL', 1), ('NH3MOL', 1), ('H2O2MOL', 1)]
STALE = "__there('facStale') ? document.getElementById('facStaleText').textContent : ''"
SHOWN = "['facStart', 'facChartGrid'].map(__there)"
HEADS = "[...document.querySelectorAll('#facTable thead th')].map((e) => e.dataset.name)"
CLOCKS = ['TIMH', 'TIMY']
# A chart's legend: the axis's title under the plot, the legend under that and inside the chart; whether no name runs into the next one or out of the
# chart, and how many names stand beside one another at the most.
LEGEND = """((id) => {
  const d = document.getElementById(id), of = (e) => e.getBoundingClientRect();
  const l = of(d.querySelector('.legend')), t = of(d.querySelector('.xtitle')), plot = of(d.querySelector('.nsewdrag')), box = of(d);
  const names = [...d.querySelectorAll('.legendtext')].map(of);
  const apart = names.every((a, i) => a.right <= box.right + 0.5 && names.every((b, j) => i === j || Math.abs(a.top - b.top) > 4 || a.right <= b.left || b.right <= a.left));
  return [t.top >= plot.bottom && l.top >= t.bottom - 1 && l.bottom <= box.bottom + 1, apart, Math.max(...names.map((a) => names.filter((b) => Math.abs(a.top - b.top) <= 4).length))];
})"""


async def raw(p, *names):
    """Series of the run on Charts off its own arrays: the times first."""
    return await p.ev('[%s].map((n) => __col(n))' % ', '.join(json.dumps(n) for n in ('t', *names)))


def figures_wrong(shown, series, factors):
    """What of the figures shown is not what the run's own points say."""
    t, *ys = series
    wrong = []
    if [r[0] for r in shown] != [n for n, _ in factors]:
        return [['the rows are', [r[0] for r in shown]]]
    for (name, start, high, when, end), y, (_, factor) in zip(shown, ys, factors):
        top = max(y)
        k = y.index(top)
        ok_when = when == 'at the start' if k == 0 else when == 'at the end' if top == y[-1] else time_reads(when, t[k])
        if not (reads(start, y[0] * factor) and reads(high, top * factor) and reads(end, y[-1] * factor) and ok_when):
            wrong.append([name, start, high, when, end, y[0] * factor, top * factor, t[k], y[-1] * factor])
    return wrong


async def part_charts(p):
    await p.open()
    p.check('before a run Charts says so, names the case Run would solve, and has a Run of its own',
            [await p.ev(SHOWN), await p.ev("document.getElementById('facStartCase').textContent"), await p.ev("document.querySelectorAll('#facStart [data-runs]').length")],
            [[True, False], '13g', 1])
    await p.setting('TEND', '1')
    p.check('  the case as it now is', await p.ev("document.getElementById('facStartCase').textContent"), '13g with TEND 1')
    text = await p.ev(TEXT)
    await set_text(p, text + '\nSTRAY = = 1\n')
    wrong = await p.ev("document.getElementById('facStartCase').textContent")
    await set_text(p, text)
    p.check('  the model, where the text does not compile and has no case', [wrong, await p.ev("document.getElementById('facStartCase').textContent")], ['the model', '13g with TEND 1'])
    said = await p.run('#facStart [data-runs]')
    p.check('  that Run runs it, and the charts come in its place', [said.startswith('Done in '), await p.ev(SHOWN)], [True, [False, True]])

    # --- In figures ----------------------------------------------------------------------------------------------------
    series = await raw(p, *[n for n, _ in MAIN])
    shown = await p.ev('__figures()')
    p.check('In figures has the eleven main quantities at the start, at their highest, when, and at the end, as the run\'s own points have them',
            figures_wrong(shown, series, MAIN), [])
    p.check('  to four figures, and as a power of ten where they are under a thousandth', [r[1:3] + r[4:] for r in shown],
            [[figure(v * k) for v in (y[0], max(y), y[-1])] for y, (_, k) in zip(series[1:], MAIN)])
    p.check('  in words with their units', await p.ev(
        "[...document.querySelectorAll('#facFigures tbody th')].slice(0, 5).map((e) => e.textContent)"), ['temperature °C', 'pressure atm', 'relative humidity %', 'all water g', 'O₂ mol'])
    p.check('  and under them what they are of', await p.ev("document.getElementById('facFiguresNote').textContent"),
            '13g with TEND 1, from closure to 1 year, at a relative tolerance of 1e-8.')
    await p.ev("document.getElementById('facResize').focus()")
    room = await p.ev("document.getElementById('chart1').clientWidth")
    await p.key('ArrowRight', SHIFT)
    p.check('the panel\'s edge moved, the charts are drawn again to the room they have', await p.until(
        "(() => { const d = document.getElementById('chart1'); return d.clientWidth !== %d && Math.abs(d._fullLayout.width - d.clientWidth) < 2; })()" % room, limit=15), True)
    await p.key('Enter')
    p.check('each chart\'s legend has its room under it, two names to a line and none running into the next',
            await p.ev(f"['chart1', 'chart2', 'chart3'].map({LEGEND})"), [[True, True, 2]] * 3)
    p.check('the bar says how many points the run has', await p.ev("document.getElementById('facChartNote').textContent.replace(/[^0-9]/g, '')"), str(len(series[0])))

    # --- what the results are of ----------------------------------------------------------------------------------------
    p.check('while the page has the case that was run, no line over the results', await p.ev(STALE), '')
    await p.setting('DOSERI', '57')
    line = 'These results are of 13g with TEND 1. The settings are now 13g with DOSERI 57, TEND 1.'
    p.check('a setting changed: a line over them says what they are of and what the settings are now', await p.settle(STALE, line, limit=20), line)
    where = {}
    for name in TABS:
        await p.tab(name)
        where[name] = await p.ev(STALE) != ''
    p.check('  on the tabs that show the run, and on no other', [n for n in TABS if where[n]], ['charts', 'table', 'reactions'])
    await p.tab('table')
    text = await p.ev(TEXT)
    await p.setting('DOSERI', '238')
    p.check('  the setting changed back, however it is written, there is nothing to say', await p.settle(STALE, '', limit=20), '')
    await p.setting('DOSERI', '57')
    await p.tab('table')
    await p.choose('#facTableCols', 'main')
    await p.press('#facExportBtn')
    await p.press('#facCsvBtn')
    name, data = await p.saved()
    rows = table(data.decode())
    await p.press('#facExportBtn')
    await p.until(f'({MENU}).open')
    x, y = await p.ev("(() => { const r = document.querySelector('#facTable tbody tr:nth-child(4) td').getBoundingClientRect(); return [r.left + 10, r.top + 5]; })()")
    await p.mouse('mouseWheel', x, y, deltaX=0, deltaY=240)
    await p.until("document.querySelector('#pane-table .fac-table-wrap').scrollTop > 0", limit=10)
    await p.frames()
    p.check('the table scrolled leaves an open Export menu, whose button is where it was', await p.ev(f'(({{ open, under }}) => [open, under])({MENU})'), [True, True])
    await p.key('Escape')
    p.check('a file saved now is named after the run it holds, not after the settings', name, 'canister_13g_TEND-1.csv')
    p.check('  and holds the run: every step, to the last digit, in the columns the table has', [rows[0], len(rows) - 1, [float(r[0]) for r in rows[1:]] == series[0]],
            [['TIMS', *CLOCKS, *[n for n, _ in MAIN]], len(series[0]), True])

    # --- the table's columns and rows ------------------------------------------------------------------------------------
    hours = await p.ev("[...document.querySelectorAll('#facTable tbody tr')].map((tr) => Number(tr.cells[0].textContent))")
    p.check('of some 200 rows none is spent on the run\'s first third of a second', [100 < len(hours) <= 202, hours[0], hours[1] >= 0.9999e-4, near(hours[-1], series[0][-1] / 3600, 1e-5)], [True, 0, True, True])
    await p.press('#facExportBtn')
    await p.press('#facExport [data-on-click="fac:copyTable"]')
    await p.until('window.__clip.calls > 0', limit=10)
    rows = table((await p.ev('window.__clip.text')).replace('\t', ','))
    column = rows[0].index('HNO3MOL (mol)')
    p.check('Copy has the rows on show, their numbers to the last digit', [rows[0][:3], len(rows) - 1, {float(r[column]) for r in rows[1:]} <= set(series[8]), await p.ev(STATUS)],
            [['TIMH (h)', 'TIMY (years)', 'TMP (°C)'], len(hours), True, f'Copied {len(hours)} rows of {2 + len(MAIN)} columns.'])
    await p.ev('window.__clip.refuse = true')
    await p.press('#facExportBtn')
    await p.press('#facExport [data-on-click="fac:copyTable"]')
    line = 'The browser did not let the page copy. Export, CSV writes the same columns to a file.'
    p.check('  and where the browser refuses the clipboard the page says that', await p.settle(STATUS, line, limit=10), line)
    await p.choose('#facTableCols', 'ticked')
    p.check('those ticked on Charts, with none ticked: only the time, and the reason', [await p.ev(HEADS), (await p.ev("document.getElementById('facTableNote').textContent")).split('. ')[1:]],
            [CLOCKS, ['Nothing is ticked under Your own selection on the Charts tab yet.']])
    await p.choose('#facTableCols', 'outputs')
    names, own = await p.ev('[FacsimileUI.state.result.observeNames, FacsimileUI.state.ran.model.outputs.map((o) => o.name)]')
    cols = await p.ev(HEADS)
    p.check('outputs and equations: the outputs first, what they are worked out from behind them', [cols[:len(own)], sorted(cols) == sorted(names)],
            [CLOCKS + [n for n in own if n not in CLOCKS], True])
    await p.press('#facExportBtn')
    await p.press('#facCsvBtn')
    p.check('  the file has them in the order the run has', table((await p.saved())[1].decode())[0] == ['TIMS', *names], True)
    # The copy has the numbers themselves, of the same rows and columns.
    await p.ev('window.__clip.refuse = false; window.__clip.calls = 0')
    await p.press('#facExportBtn')
    await p.press('#facExport [data-on-click="fac:copyTable"]')
    await p.until('window.__clip.calls > 0', limit=10)
    rows = table((await p.ev('window.__clip.text')).replace('\t', ','))[1:]
    seen = await p.ev("[...document.querySelectorAll('#facTable tbody tr')].map((tr) => [...tr.cells].map((c) => c.textContent))")
    wrong = [(cols[j], text, v) for a, b in zip(seen, rows) for j, (text, v) in enumerate(zip(a, b)) if not reads(text, float(v), 6)]
    # Six figures of a whole number may end in a nought that counts: 948060 ppm of water.
    p.check('every figure on show is the run\'s, to six figures', [len(seen) == len(rows), {len(a) for a in seen}, wrong[:4], any(re.fullmatch(r'\d{5}0', text) for a in seen for text in a)], [True, {len(cols)}, [], True])
    await p.ev("(() => { const w = document.querySelector('#pane-table .fac-table-wrap'); w.scrollTop = 300; w.scrollLeft = 300; })()")
    await p.frames()
    p.check('scrolled down and to the right the headings and the column of the times stay, the corner over both', await p.ev("""(() => {
      const w = document.querySelector('#pane-table .fac-table-wrap'), r = w.getBoundingClientRect();
      const at = (x, y) => { const c = document.elementFromPoint(r.left + x, r.top + y).closest('th, td'); return [c.tagName, c.cellIndex > 0]; };
      return [w.scrollTop, w.scrollLeft, at(6, 6), at(6, 150), at(300, 6)]; })()"""), [300, 300, ['TH', False], ['TD', False], ['TH', True]])
    hints = "['facCsvBtn', 'facXlsxBtn'].map((id) => document.getElementById(id).dataset.hint)"
    was = await p.ev(hints)
    await p.choose('#facTableRows', 'times')
    p.check('the menu says which rows a file will have', [was, await p.ev(hints)],
            [['these columns, every solver step', 'everything, every solver step'], ['these columns, the output times', 'everything, the output times']])
    await p.choose('#facTableRows', '200')
    await p.choose('#facTableCols', 'main')
    said = await p.run('#facStale [data-runs]')
    p.check('the line\'s own Run runs the case as it is now, and the line goes', [said.startswith('Done in '), await p.ev(STALE), await p.ev('FacsimileUI.state.ran.name')],
            [True, '', '13g with DOSERI 57, TEND 1'])
    await p.press('#facExportBtn')
    await p.press('#facCsvBtn')
    p.check('  and its file has its name', (await p.saved())[0], 'canister_13g_DOSERI-57-TEND-1.csv')
    await p.put('#facRtol', '1e-4')
    line = 'These results are of 13g with DOSERI 57, TEND 1, before the solver’s settings were last changed.'
    p.check('the solver changed is said too', await p.settle(STALE, line, limit=20), line)
    await p.put('#facRtol', '1e-8')
    p.check('  and changed back, there is nothing to say', await p.settle(STALE, '', limit=20), '')
    await p.ev("document.getElementById('facClamp').click()")
    clamp = await p.settle(STALE, line, limit=20)
    await p.ev("document.getElementById('facClamp').click()")
    p.check('  as is how a negative amount is read', [clamp, await p.settle(STALE, '', limit=20)], [line, ''])
    text = await p.ev(TEXT)
    await set_text(p, text.replace('GN2S   = 0.69 ', 'GN2S   = 0.70 '))
    line = 'These results are of 13g with DOSERI 57, TEND 1. The settings are now 13g with DOSERI 57, TEND 1, model edited.'
    p.check('the model itself changed with every setting as it was: that is said', await p.settle(STALE, line, limit=20), line)
    await set_text(p, text)
    p.check('  the text as it was, there is nothing to say', await p.settle(STALE, '', limit=20), '')

    # --- Run pressed as soon as a setting is typed -----------------------------------------------------------------------
    since = await p.ev('window.__said.length')
    sent = await p.ev('window.__sent.length')
    line = await p.ev("""(() => {
      const f = document.querySelector('[data-setting="TEND"]');
      f.value = '0.02';
      f.dispatchEvent(new Event('change', { bubbles: true }));
      for (let k = 0; k < 3; k++) document.getElementById('facRun').click();
      return document.getElementById('facStatus').textContent;
    })()""")
    await p.ended(since)
    p.check('Run pressed, the status line no longer says how the last one ended', line, 'Compiling the model text…')
    # A compile put off by the typing would have had its turn by now: its time is 0.4 s after the typing, or 0.05 s after the run.
    await p.ev('new Promise((r) => setTimeout(r, 600))')
    p.check('  the text typed just before is compiled once for it, not again after its own wait', await p.ev(f"window.__sent.slice({sent}).filter((t) => t === 'compile').length"), 1)
    ran = await p.ev("(() => { const { result, ran } = FacsimileUI.state; return [ran.name, result.t[result.n - 1], FacsimileUI.settingLines(ran.text).get('TEND').value]; })()")
    p.check('Run pressed as soon as TEND is typed runs to the time typed, and says so', [ran[0], near(ran[1], 0.02 * YEAR, 1e-9), ran[2]], ['13g with DOSERI 57, TEND 0.02', True, '0.02'])
    await p.setting('DOSERI', '238')
    runs = await p.ev(f'window.__said.slice({since}).filter((s) => /^Running [^:]*…$/.test(s)).length')
    p.check('  and three presses in a row are one run', runs, 1)

    # --- the axes --------------------------------------------------------------------------------------------------------
    await p.setting('TEND', '1')
    await p.run()
    await p.tab('charts')
    t, h2, hno3, rh = await raw(p, 'H2MOL', 'HNO3MOL', 'H2ORH')
    c = await p.ev("__chart('chart3')")
    p.check('time is in hours on a logarithmic axis, from a ten-thousandth of one to the end',
            [c['x']['type'], c['x']['title'], [round(v, 9) for v in c['x']['range']], c['drawn'] == len(c['lines'])], ['log', 'time (h)', [-4, round(math.log10(t[-1] / 3600), 9)], True])
    tops = [max(v) for v in await p.ev("document.getElementById('chart3').data.filter((d) => (d.yaxis || 'y') === 'y').map((d) => [...d.y])")]
    low, high = c['y']['range']
    p.check('  and the amounts on one that ends 24 powers of ten under the highest, whatever is less than that',
            [c['y']['type'], round(low - math.log10(max(tops)), 6), 0 < high - math.log10(max(tops)) < 1.5], ['log', -24, True])
    await p.put('#facYMin', '1e-9')
    c = await p.ev("__chart('chart3')")
    p.check('“down to” says where it ends, on the right of the water\'s chart too',
            [round(c['y']['range'][0], 9), await p.ev("(({ type, range }) => [type, Math.round(range[0] * 1e6) / 1e6])(document.getElementById('chart2').layout.yaxis2)")], [-9, ['log', -9]])
    p.check('no two lines of a chart look alike, though the colours are fewer', [len(c['lines']) > 8, len({(d['color'], d['dash']) for d in c['lines']}) == len(c['lines'])], [True, True])
    await p.choose('#facXAxis', 'TIMY')
    p.check('a change to the charts is kept at once', await p.ev(f'{KEPT}.view.x'), 'TIMY')
    await p.put('#facXMin', '1e-6')
    c = await p.ev("__chart('chart3')")
    p.check('in years, “time from” is in years too, and the points before it are left out',
            [c['x']['title'], [round(v, 9) for v in c['x']['range']], await p.ev("document.getElementById('facXMinUnit').textContent"),
             await p.ev("Math.min(...document.getElementById('chart3').data[0].x) >= 1e-6")], ['time (years)', [-6, 0], 'years', True])
    await p.press('#facLogY')
    c = await p.ev("__chart('chart3')")
    p.check('log amounts taken off: a straight axis', c['y']['type'], 'linear')
    await p.press('#chart3 .modebar-btn[data-title^="Download"]')
    name, data = await p.saved()
    p.check('a chart saved as a picture, by its own camera, is a file named after the run and the chart', [name, data[:4]], ['canister_13g_TEND-1_amounts.png', b'\x89PNG'])

    # --- a selection of one's own -----------------------------------------------------------------------------------------
    async def tick(name):
        await p.fill('#facSeriesFilter', name.replace('[state] ', ''))
        await p.press(f'#facSeries label:has(input[value="{name}"])')

    await tick('TMP')
    floor = (await p.ev("__chart('chart4')"))['y']['range'][0]
    await p.put('#facYMin', '')
    c = await p.ev("__chart('chart4')")
    low, high = min(series[1]), max(series[1])
    p.check('one of them ticked: its unit is the axis\'s, and the axis is no longer than it needs where nothing is typed',
            [c['y']['title'], c['y']['type'], round(floor, 9), math.log10(low) - 1 < c['y']['range'][0] <= math.log10(low), c['y']['range'][1] >= math.log10(high)], ['°C', 'log', -9, True, True])
    await p.put('#facYMin', '1e-9')
    await p.press('#facSeriesChips [data-series="TMP"]')
    p.check('  its chip takes it off again', await p.ev("[__there('chart4Empty'), __there('facSeriesChips'), !!document.querySelector('#facSeries input:checked')]"), [True, False, False])
    for name in ('[state] HNO3', 'HNO3MOL'):
        await tick(name)
    c = await p.ev("__chart('chart4')")
    p.check('a species ticked is drawn under its name with its unit, beside the output of the same substance, in the order they were ticked',
            [[d['name'] for d in c['lines']], c['drawn'], c['y']['title']], [['HNO3 (mol/cm³)', 'HNO3MOL (mol)'], 2, ''])
    p.check('  what is ticked is kept at once', await p.ev(f'{KEPT}.view.series'), ['[state] HNO3', 'HNO3MOL'])
    view = "['facXAxis', 'facXMin', 'facYMin', 'facTableCols'].map((id) => document.getElementById(id).value).concat(document.getElementById('facLogY').checked)"
    as_left = await p.ev(view)
    await p.reload()
    p.check('how the charts and the table are set up is kept for a later visit', [as_left, await p.ev(view)], [['TIMY', '1e-6', '1e-9', 'main', False]] * 2)
    await p.run()
    p.check('  and what was ticked is drawn again', [d['name'] for d in (await p.ev("__chart('chart4')"))['lines']], ['HNO3 (mol/cm³)', 'HNO3MOL (mol)'])
    text = await p.ev(TEXT)
    await set_text(p, OWN)
    await p.run()
    without = await p.ev("[__there('chart4Empty'), __there('chart4'), __there('facSeriesChips')]")
    await set_text(p, text)
    await p.run()
    p.check('  not with a model that has none of it, whose chart has nothing ticked, and again once it is back',
            [without, [d['name'] for d in (await p.ev("__chart('chart4')"))['lines']]], [[True, False, False], ['HNO3 (mol/cm³)', 'HNO3MOL (mol)']])

    await p.choose('#facPreset', '15')
    await p.compiled()
    await p.setting('PCAIR', '0.03')
    p.check('a case goes by the scenario it was made from, though others are as near by its settings', await p.ev('FacsimileUI.state.caseName'), '15 with PCAIR 0.03')

    # --- an event that changes a constant --------------------------------------------------------------------------------
    await p.choose('#facPreset', '11b')
    await p.compiled()
    p.check('a scenario chosen writes its tolerance as it is spoken of', await p.ev("document.getElementById('facRtol').value"), '1e-3')
    await p.run()
    events = await p.ev('FacsimileUI.state.result.events.map((e) => [e.t, e.changed])')
    t, inflow, total = await raw(p, 'RH2OIN', 'H2OADDED')
    p.check('water let in until an event shuts it off (11b): the event is found', [len(events), len(events[0][1]) if events else 0], [1, 1])
    when = events[0][0] if events else 0
    before = [v for s, v in zip(t, inflow) if s < when]
    after = [v for s, v in zip(t, inflow) if s > when]
    p.check('  the inflow is what it was until then, and none after', [len(before) > 5, all(v > 0 for v in before), all(v == 0 for v in after)], [True, True, True])
    out = await p.ev("""['chart1', 'chart2', 'chart3'].map((id) => {
      const d = document.getElementById(id), px = (s) => { const e = d.querySelector(s); return e ? e.getBoundingClientRect() : null; };
      const line = px('.shapelayer path'), note = px('.annotation-text');
      return [d.layout.shapes[0].x0, note ? [note.left - line.left > 0 && note.left - line.left < 8, note.bottom <= line.top + 1, d.querySelector('.annotation-text').textContent] : null]; })""")
    p.check('  and each chart has a dotted line at that time, and over the plot beside it what it changed',
            [[near(at, when / YEAR, 1e-9), note] for at, note in out], [[True, [True, True, 'H2OINPUTR = 0']]] * 3)
    p.check('  the water let in is 1.8 g a day until then', near(total[-1], 1.8 * when / 86400, 0.01), True)
    inside = """['chart1', 'chart2', 'chart3'].map((id) => {
      const d = document.getElementById(id), of = (s) => d.querySelector(s).getBoundingClientRect();
      const box = of('.main-svg'), line = of('.shapelayer path'), note = of('.annotation-text');
      return [note.top >= box.top && note.left >= box.left && note.right <= box.right, note.left > line.left ? 'after' : note.right <= line.left ? 'before' : 'on it']; })"""
    was = await p.ev(inside)
    await p.setting('TEND', f'{1.05 * when / YEAR:.6g}')
    await p.run()
    p.check('  the words are inside the chart: to the right of the line, or to its left where it is near the end', [was, await p.ev(inside)], [[[True, 'after']] * 3, [[True, 'before']] * 3])

    # --- the other theme ---------------------------------------------------------------------------------------------------
    await p.ev("document.documentElement.setAttribute('data-theme', 'dark'); document.documentElement.dispatchEvent(new Event('kvot-theme-change'))")
    c = await p.ev("__chart('chart3')")
    p.check('on a dark page the lines have the dark ground\'s own colours', c['lines'][0]['color'], '#338ced')
    await p.ev("document.documentElement.setAttribute('data-theme', 'light'); document.documentElement.dispatchEvent(new Event('kvot-theme-change'))")
    p.check('  and on a light one the light ground\'s', (await p.ev("__chart('chart3')"))['lines'][0]['color'], '#257de0')

    # --- on to the tolerances ----------------------------------------------------------------------------------------------
    await p.press('.fac-figures [data-on-click="fac:cmpSettle"]')
    p.check('How settled are these? opens Compare set up for several tolerances, the keyboard on its Run',
            [(await p.ev(ROW))['on'], await p.ev("document.getElementById('facCmpMode').value"), await p.ev('document.activeElement.id')], [['compare'], 'tolerance', 'facCmpRun'])

    # --- drawn on a tab that is out of sight ---------------------------------------------------------------------------------
    # The page anew, so that no chart has been drawn yet: a run that ends behind another tab draws them with nothing to
    # measure. And then the panel given more of the window with none of the three tabs open that have charts.
    async def fits(name):
        """A tab opened by its button and, in the same turn of the page: how many charts it has, whether each is drawn as
        wide as its box, and how far the tab can be scrolled sideways."""
        return await p.ev("""(() => { document.querySelector('.fac-tabs [data-tab="%s"]').click(); const pane = document.getElementById('pane-%s');
          const all = [...pane.querySelectorAll('.plot.js-plotly-plot')].map((e) => [e.getBoundingClientRect().width, e]).filter(([w]) => w);
          return [all.length, all.every(([w, e]) => Math.abs(e.querySelector('svg.main-svg').getBoundingClientRect().width - w) < 2), pane.scrollWidth - pane.clientWidth]; })()""" % (name, name))
    await p.reload()
    await p.tab('model')
    await p.run()
    p.check('a run that ends while another tab is open: Charts, as it is shown, has each chart the width of its box, and nothing to scroll sideways',
            await fits('charts'), [4, True, 0])
    await p.tab('reactions')
    await p.until(RXN_READY)
    await p.tab('compare')
    await p.press('#facCmpAdd')
    await p.tab('model')
    await p.ev("document.getElementById('facResize').focus()")
    side = await p.ev("document.getElementById('facSide').getBoundingClientRect().width")
    for _ in range(3):
        await p.key('ArrowRight', SHIFT)
    wider = await p.ev("document.getElementById('facSide').getBoundingClientRect().width") - side
    p.check('  and so have Charts, Reactions and Compare when the panel has been made wider meanwhile',
            [wider > 60, [await fits(name) for name in ('charts', 'reactions', 'compare')]], [True, [[4, True, 0], [1, True, 0], [6, True, 0]]])
    await p.ev("document.getElementById('facResize').focus()")
    await p.key('Enter')


# ---------------------------------------------------------------------------------------------------------------------
# Reactions: what made a species and what used it
# ---------------------------------------------------------------------------------------------------------------------
RXN = """(() => {
  const one = (id) => document.getElementById(id).textContent;
  const rows = [...document.querySelectorAll('#facRxnTable tr')].map((tr) => {
    const cells = [...tr.children].map((c) => c.textContent);
    const line = tr.querySelector('.fac-swatch line'), th = tr.querySelector('th');
    return { kind: tr.classList.contains('head') ? 'head' : tr.classList.contains('rest') ? 'rest' : tr.dataset.reaction !== undefined ? 'row' : tr.querySelector('.none') ? 'none' : 'title',
      j: tr.dataset.reaction === undefined ? -1 : Number(tr.dataset.reaction), says: th ? th.firstChild && th.firstChild.nodeType === 3 ? th.firstChild.data : [...th.childNodes].filter((c) => c.nodeType === 3).map((c) => c.data).join('') : '',
      words: [...tr.querySelectorAll('.fac-rxn-words')].map((e) => e.textContent), amount: cells[1], share: cells[2], line: line ? [line.getAttribute('stroke'), !!line.getAttribute('stroke-dasharray')] : null,
      at: tr.querySelector('button') ? Number(tr.querySelector('button').dataset.line) : 0 };
  });
  return { title: one('facRxnTitle'), sum: [...document.querySelectorAll('#facRxnSum b')].map((b) => b.textContent), note: one('facRxnNote'), range: one('facRxnRange'),
    every: __there('facRxnEvery') ? one('facRxnEvery') : '', rows };
})()"""
RXN_READY = "__there('facRxnResult')"


def parts(rows):
    """The list's two halves: [(what the heading says was made or used in all, its reactions, the line of the rest)]."""
    out = []
    for r in rows:
        if r['kind'] == 'head':
            out.append([r, [], None])
        elif r['kind'] == 'row':
            out[-1][1].append(r)
        elif r['kind'] == 'rest':
            out[-1][2] = r
    return out


async def part_reactions(p):
    await p.open()
    await p.tab('reactions')
    p.check('before a run Reactions says what it is for, with a Run', await p.ev(
        "['facRxnStart', 'facRxnBody'].map(__there)"), [True, False])
    await p.setting('TEND', '1')
    await p.run('#facRxnStart [data-runs]')
    await p.need(RXN_READY, 'the account of the reactions')
    got = await p.ev(RXN)
    p.check('after one it has nitric acid, which the model is for, over the whole run',
            [await p.ev("document.getElementById('facRxnSpecies').value"), got['title']], ['HNO3', 'HNO3 over the run, 1 year'])
    p.check('  the species to choose from are those that some reaction makes or uses, in the model\'s order', await p.ev("""(() => {
      const { model } = FacsimileUI.state.ran, moved = new Set();
      for (const r of model.reactions) {
        const n = new Map();
        for (const [side, sign] of [[r.reactants, -1], [r.products, 1]]) for (const x of side) n.set(x.name || x, (n.get(x.name || x) || 0) + sign * (x.coef || 1));
        n.forEach((c, name) => { if (c) moved.add(name); });
      }
      const want = model.species.filter((s) => moved.has(s)), got = [...document.getElementById('facRxnSpecies').options].map((o) => o.value);
      return [want.length < model.species.length, JSON.stringify(got) === JSON.stringify(want)]; })()"""), [True, True])
    # The rest of it on ammonia, which more reactions touch than the list and the chart have room for.
    tall = "(({ _fullLayout, clientHeight, data }) => [Math.abs(_fullLayout.height - clientHeight) < 1, clientHeight - 330 - 19 * data.length, data.length])(document.getElementById('facRxnPlot'))"
    short = await p.ev(tall)
    await p.choose('#facRxnSpecies', 'NH3')
    got = await p.ev(RXN)
    p.check('with more lines, and so more names under it, the chart is as high as it then needs to be', [short, await p.settle(tall, [True, 0, 9], limit=15)], [[True, 0, 5], [True, 0, 9]])

    # --- the list against the run's own points -------------------------------------------------------------------------
    volume = float(await p.ev('FacsimileUI.state.result.constants.VOLUME_CM3'))
    t, nh3 = await raw(p, '[state] NH3')
    before, after, made, used = [float(s) for s in got['sum']]
    p.check('what there was of it at the start and at the end is the run\'s, in moles in the canister', [reads(got['sum'][0], nh3[0] * volume), reads(got['sum'][1], nh3[-1] * volume)], [True, True])
    p.check('  what was made less what was used is the change in it', near(made - used, after - before, 0.02), True)
    if got['every'].startswith('all '):
        await p.press('#facRxnEvery')
    full = await p.ev(RXN)
    made_, used_ = parts(full['rows'])
    p.check('all of them listed: what made it adds up to what was made, and what used it to what was used',
            [near(sum(float(r['amount']) for r in made_[1]), made, 0.01), near(sum(float(r['amount']) for r in used_[1]), used, 0.01)], [True, True])
    p.check('  as their headings say', [made_[0]['amount'], used_[0]['amount']], got['sum'][2:])
    p.check('  the largest first', [[float(r['amount']) for r in part[1]] == sorted((float(r['amount']) for r in part[1]), reverse=True) for part in (made_, used_)], [True, True])
    share = [float(r['share'].split(' ')[0].lstrip('<')) for r in made_[1]]
    p.check('  each with its share of it', [near(share[0], 100 * float(made_[1][0]['amount']) / made, 0.01), 99 < sum(share) < 102], [True, True])
    # The reactions that have the species on one side more than on the other, counted here off the model's own list.
    touch = await p.ev("""FacsimileUI.state.ran.model.reactions.map((r, j) => {
      const n = (side) => side.filter((x) => (x.name || x) === 'NH3').reduce((a, x) => a + (x.coef || 1), 0); return n(r.products) - n(r.reactants) ? j : -1; }).filter((j) => j >= 0)""")
    listed = {r['j'] for part in (made_, used_) for r in part[1]}
    p.check('  no reaction that does not touch it, and none of those that do left out but for one that did nothing', [listed <= set(touch), len(touch) - len(listed) <= 3, len(listed) > 5],
            [True, True, True])
    p.check('  and the button then goes back to the largest', [full['every'], await p.ev("(document.getElementById('facRxnEvery').click(), document.getElementById('facRxnEvery').textContent)")],
            ['only the largest', f'all {len(listed)} reactions'])
    short = parts((await p.ev(RXN))['rows'])
    p.check('  which are listed with the rest added up in one line, to the same total',
            [near(sum(float(r['amount']) for r in part[1]) + (float(part[2]['amount']) if part[2] else 0), total, 0.01) for part, total in zip(short, (made, used))], [True, True])
    left = [[r for r in whole[1] if r['j'] not in {s['j'] for s in part[1]}] for whole, part in zip((made_, used_), short)]
    p.check('  twelve at the most, past the third none of under a thousandth, and the rest counted',
            [[len(part[1]) <= 12 and all(float(r['amount']) > 0.999e-3 * total for r in part[1][3:]) for part, total in zip(short, (made, used))],
             [part[2]['says'] if part[2] else '' for part in short], [near(float(part[2]['amount']), sum(float(r['amount']) for r in some), 0.01) if part[2] else not some for part, some in zip(short, left)]],
            [[True, True], [f'{len(some)} more' if some else '' for some in left], [True, True]])

    # --- the chart, which the list is the legend of ----------------------------------------------------------------------
    c = await p.ev("__chart('facRxnPlot')")
    lined = [r for part in short for r in part[1] if r['line']]
    p.check('the chart has the eight largest and what there is of the species, all of them drawn',
            [len(c['lines']), c['lines'][-1]['name'], c['drawn']], [9, 'NH3 there is', 9])
    p.check('  each in the colour the list has beside it, whole where it makes the species and broken where it uses it',
            sorted([d['color'], d['dash'] == 'dash'] for d in c['lines'][:-1] if d['color'] in [r['line'][0] for r in lined]), sorted(r['line'] for r in lined))
    p.check('  the last point of the largest is the amount in the list', reads(short[0][1][0]['amount'], await p.ev(
        "(() => { const d = document.getElementById('facRxnPlot').data.find((x) => x.line.color === %s); return d.y[d.y.length - 1]; })()" % json.dumps(short[0][1][0]['line'][0]))), True)
    top = await p.ev("Math.max(...document.getElementById('facRxnPlot').data.map((d) => d.y.reduce((a, v) => Math.max(a, v), 0)))")
    p.check('  on an axis of twelve powers of ten, their names under it one to a line', [round(c['y']['range'][0] - math.log10(top), 6), await p.ev(f'{LEGEND}("facRxnPlot")')], [-12, [True, True, 1]])
    await p.choose('#facRxnDraw', 'rate')
    c = await p.ev("__chart('facRxnPlot')")
    p.check('drawn as rates, they are per second, and the species itself is not among them', [len(c['lines']), c['y']['title']], [8, 'mol s⁻¹'])
    xs, ys = await p.ev("(({ x, y }) => [[...x], [...y]])(document.getElementById('facRxnPlot').data[0])")
    p.check('  the largest one\'s, added up over the time, is its amount', near(sum(y * (x - was) * 3600 for x, y, was in zip(xs, ys, [0, *xs])), max(float(r['amount']) for part in short for r in part[1]), 0.01), True)
    await p.press('#facRxnLog')
    p.check('on a straight axis what is used is below nought and what makes it above', await p.ev(
        "document.getElementById('facRxnPlot').data.every((d) => { const y = [...d.y].filter(Number.isFinite); return d.line.dash === 'dash' ? Math.min(...y) < 0 && Math.max(...y) <= 1e-12 * -Math.min(...y) : Math.max(...y) > 0; })"), True)
    await p.press('#facRxnLog')
    await p.choose('#facRxnDraw', 'total')
    await p.ev("document.documentElement.setAttribute('data-theme', 'dark')")
    await p.fill('#facRxnXMin', '1e-2')
    await p.ev("document.documentElement.dispatchEvent(new Event('kvot-theme-change'))")
    c = await p.ev("__chart('facRxnPlot')")
    p.check('on a dark page the chart has the dark ground\'s colours, the species in that of the text', [c['lines'][0]['color'], c['lines'][-1]['color'] == await p.ev(
        "getComputedStyle(document.documentElement).getPropertyValue('--text-primary').trim()")], ['#338ced', True])
    p.check('  and a field being typed in is not written over as it is drawn again', await p.ev("document.getElementById('facRxnXMin').value"), '1e-2')
    await p.ev("document.documentElement.setAttribute('data-theme', 'light'); document.documentElement.dispatchEvent(new Event('kvot-theme-change'))")
    await p.put('#facRxnXMin', '1e-3')
    p.check('“time from” is where the axis starts, and the box is there for it', [round((await p.ev("__chart('facRxnPlot')"))['x']['range'][0], 9), await p.ev("__there('facRxnXMinWrap')")], [-3, True])

    # --- between two times ------------------------------------------------------------------------------------------------
    was = await p.ev("__there('facRxnBetween')")
    await p.choose('#facRxnOver', 'between')
    p.check('the boxes for two times are there when they are asked for', [was, await p.ev("__there('facRxnBetween')")], [False, True])
    await p.fill('#facRxnFrom', '0.1')
    await p.fill('#facRxnTo', '0.5')
    got = await p.ev(RXN)
    v = [float(s) for s in got['sum']]
    p.check('between two times the amounts there were are the run\'s at those times', [got['title'], near(v[0], at_time(t, nh3, 0.1 * YEAR) * volume, 0.005), near(v[1], at_time(t, nh3, 0.5 * YEAR) * volume, 0.005)],
            ['NH3 from 0.1 to 0.5 years', True, True])
    p.check('  what was made less what was used is the change between them', near(v[2] - v[3], v[1] - v[0], 0.03), True)
    p.check('  and the chart starts at the first of them, the box that says where having gone', [round((await p.ev("__chart('facRxnPlot')"))['x']['range'][0], 6), await p.ev("__there('facRxnXMinWrap')")],
            [round(math.log10(0.1 * YEAR / 3600), 6), False])
    first = parts(got['rows'])[0][1][0]
    lines = "[...document.getElementById('facRxnPlot').data].map((d) => ({ color: d.line.color, x: [...d.x], y: [...d.y] }))"
    drawn = await p.ev(lines)
    p.check('  every line of it goes from the one to the other', [[near(d['x'][0], 0.1 * YEAR / 3600, 1e-9), near(d['x'][-1], 0.5 * YEAR / 3600, 1e-9)] for d in drawn], [[True, True]] * 9)
    p.check('  the species\' own from what there was to what there is', [reads(got['sum'][0], drawn[-1]['y'][0]), reads(got['sum'][1], drawn[-1]['y'][-1])], [True, True])
    mine = next(d for d in drawn if d['color'] == first['line'][0])
    p.check('  a reaction\'s from nought to its amount in the list', [mine['y'][0], reads(first['amount'], mine['y'][-1])], [0, True])
    await p.press('#facRxnLog')
    flat = {d['color']: d['y'][-1] for d in (await p.ev(lines))[:-1]}
    p.check('  on a straight axis as well, what was used as far below nought', [[reads(r['amount'], sign * flat[r['line'][0]]) for r in part[1] if r['line']].count(False) for sign, part in zip((1, -1), parts(got['rows']))], [0, 0])
    await p.press('#facRxnLog')
    p.check('  the times are kept as they are typed', await p.ev(f'(({{ from, to }}) => [from, to])({KEPT}.kept.reactions)'), ['0.1', '0.5'])
    k = len(mine['x']) // 2
    await p.fill('#facRxnTo', repr(mine['x'][k] * 3600 / YEAR))
    there = next(r for r in parts((await p.ev(RXN))['rows'])[0][1] if r['j'] == first['j'])
    p.check('  and by a time in between it is at what the list then says of that time', [2 < k < len(mine['x']) - 2, reads(there['amount'], mine['y'][k])], [True, True])
    says = []
    for frm, to in (('x', '0.5'), ('0.6', '0.5'), ('2', '3')):
        await p.fill('#facRxnTo', to)
        await p.fill('#facRxnFrom', frm)
        says.append((await p.ev(RXN))['range'])
    p.check('two times that will not do are said to be so', says, ['Give the two times as numbers.', 'The second time is to be after the first.', 'The run ends at 1 year.'])
    await p.fill('#facRxnFrom', '0.5')
    got = await p.ev(RXN)
    p.check('  one past the end of the run is its end', [got['range'], got['title']], ['', 'NH3 from 0.5 to 1 years'])
    await p.choose('#facRxnOver', 'all')

    # --- every species ------------------------------------------------------------------------------------------------------
    odd = await p.ev("""(async () => {
      const pick = document.getElementById('facRxnSpecies'), odd = [];
      const all = [...pick.options].map((o) => o.value);
      for (const s of all) {
        pick.value = s;
        pick.dispatchEvent(new Event('change', { bubbles: true }));
        const [a, b, made, used] = [...document.querySelectorAll('#facRxnSum b')].map((e) => Number(e.textContent));
        const y = __col('[state] ' + s), V = FacsimileUI.state.result.constants.VOLUME_CM3;
        const change = (y[y.length - 1] - y[0]) * V, off = Math.abs(made - used - change);
        // Three or four figures of the made and of the used are what is on the page; a mole of 1e-20 is six thousand molecules.
        if (off > 6e-3 * Math.max(made, used, Math.abs(change)) + 1e-20) odd.push([s, made, used, change]);
      }
      return [all.length, odd];
    })()""")
    p.check('every species\' list adds up to its own change', [odd[1], odd[0] > 50], [[], True])
    await p.choose('#facRxnSpecies', 'NH3')

    # --- to the line in the model text ----------------------------------------------------------------------------------------
    first = parts((await p.ev(RXN))['rows'])[0][1][0]
    await p.press(f'#facRxnTable [data-line="{first["at"]}"]')
    text = await p.ev(TEXT)
    caret = await p.ev(SEL)
    p.check('the line a reaction is on is a press away: the Model tab with the cursor there',
            [(await p.ev(ROW))['on'], line_col(text, caret[0]), text.split('\n')[first['at'] - 1].split(',')[0].strip()], [['model'], [first['at'] - 1, 0], first['says'].strip()])
    await set_text(p, '# a line more\n' + text)
    await p.tab('reactions')
    p.check('  and is not offered once the text is another than the run\'s', [r['at'] for r in (await p.ev(RXN))['rows'] if r['kind'] == 'row' and r['at']], [])
    await set_text(p, text)
    were = [r['at'] for r in (await p.ev(RXN))['rows'] if r['kind'] == 'row']
    lines = text.split('\n')
    lines[first['at'] - 1] += ' '
    await set_text(p, '\n'.join(lines))
    p.check('  nor for a line that alone was changed, the others still being where they were', [r['at'] for r in (await p.ev(RXN))['rows'] if r['kind'] == 'row'], [0 if at == first['at'] else at for at in were])
    await set_text(p, text)

    # --- taking it away ---------------------------------------------------------------------------------------------------------
    await p.tab('reactions')
    await p.press('#facRxnExportBtn')
    await p.press('#facRxnExport [data-on-click="fac:rxnCsv"]')
    name, data = await p.saved()
    rows = table(data.decode())
    got = parts((await p.ev(RXN))['rows'])
    p.check('Export, CSV has every reaction of the species, named after the run and the species',
            [name, len(rows) - 1, rows[0][0], rows[0][2]], ['canister_13g_TEND-1_NH3_reactions.csv', len(listed), 'reaction', 'NH3 made (+) or used (-), mol'])
    amounts = {int(r[1]): float(r[2]) for r in rows[1:]}
    whole = {sign: sum(v for v in amounts.values() if v * sign > 0) for sign in (1, -1)}
    p.check('  each with its share of what was made or of what was used, as the list has it',
            [[near(float(r[3]), 100 * float(r[2]) / whole[1 if float(r[2]) > 0 else -1], 1e-6) for r in rows[1:]],
             [r['share'] == share_of(amounts[r['at']], whole[sign]) for part, sign in ((made_, 1), (used_, -1)) for r in part[1]]], [[True] * len(listed)] * 2)
    p.check('  the amounts the list has, what is used with a minus', [reads(r['amount'], sign * amounts[r['at']]) for part, sign in zip(got, (1, -1)) for r in part[1]],
            [True] * sum(len(part[1]) for part in got))
    await p.press('#facRxnExportBtn')
    await p.press('#facRxnExport [data-on-click="fac:rxnXlsx"]')
    name, data = await p.saved()
    book = sheets(data)
    over = book.get('OVER TIME', [[]])
    p.check('  Excel has the same list, and what each had done by each time',
            [name, list(book), book['REACTIONS'][1][:3] == [rows[1][0], float(rows[1][1]), float(rows[1][2])], len(over[0]), near(over[-1][2], float(rows[1][2]), 1e-9)],
            ['canister_13g_TEND-1_NH3_reactions.xlsx', ['REACTIONS', 'OVER TIME'], True, 2 + len(listed), True])
    await p.press('#facRxnExportBtn')
    await p.press('#facRxnExport [data-on-click="fac:rxnCopy"]')
    await p.until('window.__clip.calls > 0', limit=10)
    p.check('  Copy has it for a spreadsheet, and says so', [[r.split('\t') for r in (await p.ev('window.__clip.text')).split('\n')] == rows, await p.ev(STATUS)],
            [True, f'Copied {len(listed)} reactions of NH3.'])
    await p.ev('window.__clip.refuse = true')
    await p.press('#facRxnExportBtn')
    await p.press('#facRxnExport [data-on-click="fac:rxnCopy"]')
    p.check('  and where the browser refuses the clipboard the page says that', await p.settle(STATUS, 'The browser did not let the page copy. Export, CSV writes the same to a file.', limit=10),
            'The browser did not let the page copy. Export, CSV writes the same to a file.')
    # The window made low, so that the tab scrolls, and its Export button with it.
    await p.size(1500, 420)
    await p.press('#facRxnExportBtn')
    await p.until("document.getElementById('facRxnExport').matches(':popover-open')")
    # A field too narrow for its text tells of a scroll as well, when the keyboard leaves it for the menu's button.
    stays = await p.ev("(() => { document.getElementById('facRxnXMin').dispatchEvent(new Event('scroll')); return document.getElementById('facRxnExport').matches(':popover-open'); })()")
    x, y = await p.ev("(() => { const r = document.getElementById('facRxnSum').getBoundingClientRect(); return [r.left + 10, r.top + 5]; })()")
    await p.mouse('mouseWheel', x, y, deltaX=0, deltaY=120)
    p.check('the tab scrolled under an open Export menu shuts it, which would be left behind, and what scrolls elsewhere does not',
            [stays, await p.until("!document.getElementById('facRxnExport').matches(':popover-open')", limit=10)], [True, True])
    await p.size(1500, 950)
    # Plotly lays a cover over the page as a chart is pressed, which kept the browser from shutting the menu.
    await p.press('#facRxnExportBtn')
    await p.until("document.getElementById('facRxnExport').matches(':popover-open')")
    await p.press('#facRxnPlot .nsewdrag')
    p.check('a press on the chart shuts the menu', await p.until("!document.getElementById('facRxnExport').matches(':popover-open')", limit=10), True)

    # --- its (i) ----------------------------------------------------------------------------------------------------------------------
    await p.press('[data-info="pane:reactions"]')
    await p.until("!!document.querySelector('.info-panel-more')", limit=10)
    title = await p.ev("document.querySelector('.info-panel-title').textContent")
    await p.press('.info-panel-more')
    p.check('its (i) says what it shows, and leads to the Help\'s section on it', [title, (await p.ev(ROW))['on'], await p.settle(
        "(() => { const u = document.getElementById('help-reactions').getBoundingClientRect().top - document.getElementById('facHelpText').getBoundingClientRect().top; return u >= -1 && u <= 12; })()", True, limit=10)],
            ['Reactions', ['help'], True])
    await p.tab('reactions')

    # --- a species that goes round and round, and a reaction whose amount is taken from a balance -----------------------------------
    said = await p.ev("""(() => {
      const pick = document.getElementById('facRxnSpecies'), V = FacsimileUI.state.result.constants.VOLUME_CM3;
      return ['HO2', 'N2P', 'NH3'].map((s) => {
        pick.value = s;
        pick.dispatchEvent(new Event('change', { bubbles: true }));
        const round = /^It is made and used again many times over: ([0-9.e]+) times the most there was of it\\.$/.exec(document.getElementById('facRxnNote').textContent);
        const made = Number([...document.querySelectorAll('#facRxnSum b')][2].textContent), most = __col('[state] ' + s).reduce((a, v) => Math.max(a, v), 0) * V;
        return [round && round[1], made / most];
      });
    })()""")
    p.check('a species that goes round and round is said to be made and used again so many times what there ever is of it, and one that does not is not',
            [[near(float(a), b, 0.06), len(a) < 8] if a else None for a, b in said], [[True, True], [True, True], None])
    # At the tolerance this case comes with HO2NO2's reaction turns over what its rate says, within a hundred thousandth. At a looser one it does not.
    await p.put('#facRtol', '1e-5')
    await p.run()
    await p.need(RXN_READY, 'the account of the reactions')
    t, y = await raw(p, '[state] HO2NO2')
    top = max(y)
    await p.choose('#facRxnSpecies', 'HO2NO2')
    await p.choose('#facRxnOver', 'between')
    await p.choose('#facRxnUnit', 'h')
    await p.fill('#facRxnFrom', '0')
    await p.fill('#facRxnTo', repr(t[y.index(top)] / 3600))
    got = await p.ev(RXN)
    row = parts(got['rows'])[0][1]
    p.check('a reaction whose rate is the little left of two that nearly cancel: its amount is taken from the balance, marked in the list and named under it',
            [len(row), row[0]['words'] if row else None, reads(row[0]['amount'], top * volume) if row else None, got['note'].startswith(f'From the balance: line {row[0]["at"]} from that of HO2NO2.') if row else got['note']],
            [1, ['from the balance, see below'], True, True])
    await p.press('#facRxnExportBtn')
    await p.press('#facRxnExport [data-on-click="fac:rxnCsv"]')
    rows = table((await p.saved())[1].decode())
    p.check('  the file says of it which species\' balance that is', [[int(r[1]), r[6]] for r in rows[1:] if r[6]], [[row[0]['at'], 'HO2NO2']])
    await p.choose('#facRxnUnit', 'years')
    await p.fill('#facRxnFrom', '0.5')
    await p.fill('#facRxnTo', '3')

    # --- asked for while a run is going, which is then stopped ---------------------------------------------------------------------
    await p.tab('charts')
    await p.run()
    await p.ev("__hold('run')")
    await p.press('#facRun')
    await p.until('FacsimileUI.state.running')
    await p.ev('__hold()')
    await p.tab('reactions')
    going = await p.ev("[document.getElementById('facRxnSay').textContent, __there('facRxnResult'), document.getElementById('facRxnExportBtn').disabled]")
    await p.press('#facStop')
    await p.ev('__let()')
    p.check('asked for while another run is going, it waits; that run stopped, it is asked for again', [going, await p.until(RXN_READY, limit=30), await p.ev("document.getElementById('facRxnSay').textContent.length > 0 && __there('facRxnSay')")],
            [['Adding up what each reaction did…', False, True], True, False])
    # A run whose balances do not close is not to be had here: the worker's word for how far off one is is made another.
    await p.ev("""(() => { const ask = FacsimileUI.request; window.__ask = ask;
      FacsimileUI.request = (m) => ask(m).then((r) => { if (r.type === 'accounted') r.off[FacsimileUI.state.ran.model.species.indexOf('NH3')] = 0.0123; return r; }); })()""")
    await p.choose('#facRxnOver', 'all')
    await p.choose('#facRxnSpecies', 'NH3')
    await p.run()
    await p.need(RXN_READY, 'the account of the reactions')
    p.check('a balance that does not close is said to be off, and by how much', (await p.ev(RXN))['note'],
            'What was made less what was used is off the change in it by 1.2 % of what passed through it, so the smaller amounts here are not to be relied on.')
    await p.ev('FacsimileUI.request = window.__ask')

    # --- another visit, and another model ------------------------------------------------------------------------------------------
    await p.choose('#facRxnSpecies', 'NO2')
    await p.choose('#facRxnX', 'TIMY')
    await p.choose('#facRxnOver', 'between')
    await p.reload()
    await p.run('#facRxnStart [data-runs]')
    await p.need(RXN_READY, 'the account of the reactions')
    p.check('what the tab was asked is kept for a later visit', await p.ev("['facRxnSpecies', 'facRxnOver', 'facRxnFrom', 'facRxnTo', 'facRxnUnit', 'facRxnX'].map((id) => document.getElementById(id).value)"),
            ['NO2', 'between', '0.5', '3', 'years', 'TIMY'])
    await p.choose('#facRxnOver', 'all')
    await p.tab('help')
    await p.press('[data-on-click="fac:openExample"]')
    await p.need("document.getElementById('facModelText').value.includes('KLOSS')", 'the example')
    await p.compiled()
    await p.run()
    await p.tab('reactions')
    await p.need(RXN_READY, 'the account of the example')
    got = await p.ev(RXN)
    row = parts(got['rows'])[1][1][0]
    p.check('a model with no free volume is told in its own moles per cm³, a reaction with nothing on one side in the model\'s words for it',
            [got['title'], row['says'], row['words'], await p.ev("document.querySelector('#facRxnTable thead tr').children[1].textContent")],
            ['C over the run, 12 s', 'C =', ['gas lost'], 'mol/cm³'])
    # C = exp(-0.25 t), and the run is stopped where C is 0.05.
    p.check('  with every reaction on the list there is no button for all of them', got['every'], '')
    p.check('  and the gas lost is 0.95, which is known exactly', abs(float(row['amount']) - 0.95) < 2e-4, True)
    await p.setting('KLOSS', '0.5')
    line = 'These results are of facsimile-langmuir, before the model text was last changed.'
    p.check('a model of one\'s own changed since is known by its file\'s name, and by that alone', await p.settle(STALE, line, limit=20), line)


# ---------------------------------------------------------------------------------------------------------------------
# Compare: scenarios side by side, against the page's own runs
# ---------------------------------------------------------------------------------------------------------------------
SIX = ['H2OTOTAL', 'O2MOL', 'H2MOL', 'PRESSP', 'HNO3MOL', 'NH3MOL']
# ... and what the page calls them, with their units.
NAMED = [('all water', 'g'), ('O₂', 'mol'), ('H₂', 'mol'), ('pressure', 'atm'), ('HNO₃', 'mol'), ('NH₃', 'mol')]
SETUP = """(() => ({
  mode: document.getElementById('facCmpMode').value,
  on: [...document.querySelectorAll('.fac-scn[aria-pressed="true"]')].map((b) => b.dataset.id),
  run: document.getElementById('facCmpRun').textContent, off: document.getElementById('facCmpRun').disabled,
  note: document.getElementById('facCmpNote').textContent, bad: document.getElementById('facCmpNote').classList.contains('bad'),
  keep: __there('facCmpKeepWrap'), progress: document.getElementById('facCmpProgress').textContent,
}))()"""
# How the runs are drawn, the ways there are to choose from, and whether the box for the time axis and the one for its log are there.
DRAW = """(() => { const d = document.getElementById('facCmpDraw');
  return [d.value, [...d.options].filter((o) => !o.hidden).map((o) => o.value), __there('facCmpXWrap'), __there('facCmpLogWrap')]; })()"""
# From here on no worker the page makes starts: its script throws.
NO_START = """(() => { const W = window.Worker; window.__W = W;
  window.Worker = function () { return new W('data:text/javascript,' + encodeURIComponent('throw new Error("no worker today")')); }; })()"""
# Which of the set-up's own bars are there -- the scenarios', the setting's, the tolerances' -- and which of those over the runs.
BARS = "['facCmpScenarios', 'facCmpSetting', 'facCmpTolerance', 'facCmpShown', 'facCmpHow'].map(__there)"
# The boxes that go with reading a figure at a time, and when it is down to a share.
BOXES = "['facCmpAtWrap', 'facCmpShareWrap'].map(__there)"
# One thing of how something looks, of each of the elements a selector finds, each kind once.
LOOKS = "((sel, prop) => [...new Set([...document.querySelectorAll(sel)].map((e) => getComputedStyle(e)[prop]))])"
PLOTS = "[...document.querySelectorAll('#facCmpCharts .fac-chart')].map((b) => ({ name: b.dataset.name, ...__chart(b.querySelector('.plot')) }))"


async def pick(p, *ids):
    """The scenarios chosen on Compare, by presses on their buttons."""
    now = (await p.ev(SETUP))['on']
    for one in [*[i for i in now if i not in ids], *[i for i in ids if i not in now]]:
        await p.press(f'.fac-scn[data-id="{one}"]')


async def export(p, what):
    """One entry of Compare's Export menu."""
    await p.press('#facCmpExportBtn')
    await p.press(f'#facCmpExport [data-on-click="fac:cmp{what}"]')


async def part_compare(p):
    await p.open()
    await p.tab('compare')
    s = await p.ev(SETUP)
    p.check('Compare starts with four scenarios chosen, a button that says how many it will run, and what it will run in words',
            [s['mode'], s['on'], s['run'], s['off'], s['note'], s['keep']],
            ['scenarios', ['2a', '13a', '13g', '16a'], 'Run 4', False, 'The model in the editor with each scenario’s settings, by NDF at a relative tolerance of 1e-8.', False])
    p.check('  nothing to compare yet, and it says so', await p.ev("['facCmpEmpty', 'facCmpCharts'].map(__there)"), [True, False])
    p.check('  the scenarios\' own bar is there, and none of what goes with another choice or with runs', await p.ev(BARS), [True, False, False, False, False])
    on, off = await p.ev(f"{LOOKS}('.fac-scn[aria-pressed=\"true\"]', 'backgroundColor')"), await p.ev(f"{LOOKS}('.fac-scn[aria-pressed=\"false\"]', 'backgroundColor')")
    p.check('  those chosen are seen to be', [len(on), len(off), on != off], [1, 1, True])
    p.check('every scenario has its button, the BWR\'s in one row and the PWR\'s in the other', await p.ev(
        "[...document.querySelectorAll('.fac-scn-row')].map((r) => { const k = r.querySelector('.fac-scn-kind').textContent; const b = [...r.querySelectorAll('.fac-scn')];"
        " return [k, b.every((x) => FACSIMILE_PRESETS.find((q) => q.id === x.dataset.id).label.includes(' ' + k))]; }).concat([document.querySelectorAll('.fac-scn').length === FACSIMILE_PRESETS.length])"),
            [['BWR', True], ['PWR', True], True])
    idle = await p.ev("document.getElementById('facCmpSay').textContent")
    await p.point('.fac-scn[data-id="16a"]')
    said = await p.ev("document.getElementById('facCmpSay').textContent")
    await p.point('#facCmpNote')
    p.check('the one pointed at is told in words under them, until it is not', [said.startswith('16a: PWR, 238 Gy/h'), await p.ev("document.getElementById('facCmpSay').textContent")], [True, idle])
    await p.press('.fac-scn-row:first-child .fac-scn-all')
    a = await p.ev(SETUP)
    all_ = await p.ev("[...document.querySelectorAll('.fac-scn-row:first-child .fac-scn')].map((b) => b.dataset.id)")
    word = await p.ev("document.querySelector('.fac-scn-row:first-child .fac-scn-all').textContent")
    await p.press('.fac-scn-row:first-child .fac-scn-all')
    b = await p.ev(SETUP)
    p.check('“all” chooses every one of its kind, and then “none” lets them go; the other kind stays', [sorted(a['on']) == sorted([*all_, '13a', '13g', '16a']), a['run'], word, b['on']],
            [True, f'Run {len(all_) + 3}', 'none', ['13a', '13g', '16a']])
    await pick(p)
    s = await p.ev(SETUP)
    p.check('with none chosen it says what to do, and Run is grey', [s['note'], s['bad'], s['run'], s['off']], ['Choose one or more scenarios.', True, 'Run', True])

    # --- two scenarios, and the same two by the page's own Run -------------------------------------------------------------
    await pick(p, '16a', '13a')
    rows = await p.compare()
    p.check('two scenarios run: a row to each, in the order of the list, with the canister\'s six quantities', [[r['name'] for r in rows], [list(r['cells']) for r in rows], [r['says'] for r in rows]],
            [['13a', '16a'], [SIX, SIX], ['', '']])
    p.check('  the run box says what is there to be done again', [(await p.ev(SETUP))[k] for k in ('run', 'keep', 'progress')], ['Run 2', True, ''])
    own = {}
    for name in ('13a', '16a'):
        await p.choose('#facPreset', name)
        await p.compiled()
        await p.put('#facRtol', '1e-8')
        await p.run()
        own[name] = {f[0]: f for f in await p.ev('__figures()')}
    p.check('  the figures at the end are those of the page\'s own run of each at that tolerance, to the last digit shown',
            {r['name']: {n: r['cells'][n]['v'] for n in SIX} for r in rows}, {k: {n: v[n][4] for n in SIX} for k, v in own.items()})
    p.check('the run on Charts is on the list already, made by the set-up: there is nothing to add', await p.ev(
        "(() => { const b = document.getElementById('facCmpAdd'); return [__there(b), b.disabled]; })()"), [True, True])

    # --- the run on Charts added ----------------------------------------------------------------------------------------------
    await p.setting('DOSERI', '57')
    await p.run()
    await p.tab('compare')
    await p.press('#facCmpAdd')
    rows = await p.ev('__rows()')
    p.check('another run of the page\'s own is added under its name', [[r['name'] for r in rows], await p.ev("document.getElementById('facCmpAdd').disabled")],
            [['13a', '16a', '16a with DOSERI 57'], True])
    series = dict(zip(['t', *SIX], await raw(p, *SIX)))

    # --- what is read off each ----------------------------------------------------------------------------------------------------
    t = series['t']
    mine = next(r for r in rows if r['name'].endswith('57'))['cells']
    p.check('  at the end: the run\'s last values', [n for n in SIX if not reads(mine[n]['v'], series[n][-1])], [])
    for mode, best in (('max', max), ('min', min)):
        await p.choose('#facCmpFigure', mode)
        mine = (await p.ev('__rows()'))[2]['cells']
        wrong = []
        for n in SIX:
            v = best(series[n])
            k = series[n].index(v)
            when = mine[n]['when']
            if not (reads(mine[n]['v'], v) and (when == 'at the start' if k == 0 else when == 'at the end' if t[k] == t[-1] else time_reads(when, t[k]))):
                wrong.append([n, mine[n], v, t[k]])
        p.check(f'  its {"highest" if mode == "max" else "lowest"}, and when it was first there', wrong, [])
    boxes = [await p.ev(BOXES)]
    await p.choose('#facCmpFigure', 'at')
    boxes.append(await p.ev(BOXES))
    await p.fill('#facCmpAt', '2.5')
    mine = (await p.ev('__rows()'))[2]['cells']
    p.check('  at a time typed, by the curve through its points', [n for n in SIX if not near(float(mine[n]['v']), at_time(t, series[n], 2.5 * YEAR), 0.005)], [])
    await p.choose('#facCmpAtUnit', 'h')
    await p.fill('#facCmpAt', '200')
    mine = (await p.ev('__rows()'))[2]['cells']
    p.check('  in hours as well', [n for n in SIX if not near(float(mine[n]['v']), at_time(t, series[n], 200 * 3600), 0.005)], [])
    await p.choose('#facCmpFigure', 'gone')
    boxes.append(await p.ev(BOXES))
    p.check('  the time and the share have their boxes when they are asked for, and only then', boxes, [[False, False], [True, False], [False, True]])
    await p.fill('#facCmpShare', '10')
    mine = (await p.ev('__rows()'))[2]['cells']
    wrong = []
    for n in SIX:
        y, top = series[n], max(series[n])
        k = next((k for k in range(y.index(top), len(y)) if y[k] <= 0.1 * top), None)
        if k is None:
            if n in mine:
                wrong.append([n, mine[n], 'is never down to it'])
        elif not (time_reads(mine[n]['v'], t[k]) or time_reads(mine[n]['v'], t[k - 1]) or t[k - 1] < seconds_of(mine[n]['v']) < t[k]):
            wrong.append([n, mine[n], t[k - 1], t[k]])
    p.check('  or when it is down to a share of its highest, a time, and a dash where it never is', wrong, [])
    p.check('  and the heading then says “when”', await p.ev("[...new Set([...document.querySelectorAll('#facCmpTable thead th[data-name] .fac-unit')].map((e) => e.textContent))]"), ['when'])
    await p.choose('#facCmpFigure', 'end')

    # --- one to hold the others against ----------------------------------------------------------------------------------------------
    ref = rows[1]['id']
    was = await p.ev(DRAW)
    await p.choose('#facCmpRef', ref)
    p.check('there is a way to draw the runs, over time, and with one compared with there is another', [was, await p.ev(DRAW)],
            [['time', ['time'], True, True], ['time', ['time', 'apart'], True, True]])
    await export(p, 'Csv')
    name, data = await p.saved()
    sheet = table(data.decode())
    head, body = sheet[0], sheet[1:]
    col = {n: k for n, k in zip(SIX, range(3, 3 + 2 * len(SIX), 2))}
    p.check('Export, CSV has the list in full figures, with how far off the one compared with each is',
            [name, head[:5], [r[0] for r in body], len(head)],
            ['canister_comparison.csv', ['run', 'relative tolerance', 'to (years)', 'all water (g), at the end', 'all water, off 16a (%)'], ['13a', '16a', '16a with DOSERI 57'], 15])
    p.check('  the figures being the run\'s last values to the last bit', [float(body[2][col[n]]) == series[n][-1] for n in SIX], [True] * 6)
    more = {}
    for mode in ('max', 'gone'):
        await p.choose('#facCmpFigure', mode)
        more[mode] = (await p.ev('__rows()'))[2]['cells']
        await export(p, 'Csv')
        lines = table((await p.saved())[1].decode())
        more[f'{mode} file'] = dict(zip(lines[0], lines[3]))
    await p.choose('#facCmpFigure', 'end')
    top = {n: max(series[n]) for n in SIX}
    p.check('  at their highest it has when that was too, in hours', [
        [float(more['max file'][f'{word} ({unit}), at its highest']) == top[n], float(more['max file'][f'{word}, when (h)']) == t[series[n].index(top[n])] / 3600] for n, (word, unit) in zip(SIX, NAMED)], [[True, True]] * 6)
    p.check('  and the time something is down to a share of it is in hours as well', [
        time_reads(more['gone'][n]['v'], 3600 * float(more['gone file'][f'{word} (h), down to 10 % of its highest'])) if n in more['gone'] else more['gone file'][f'{word} (h), down to 10 % of its highest'] == ''
        for n, (word, _) in zip(SIX, NAMED)], [True] * 6)
    rows = await p.ev('__rows()')
    # The most there ever is of each in any of the three: under a millionth of it a figure is what is left of something gone.
    most = {n: max(max(series[n]), *(float(own[k][n][2]) for k in own)) for n in SIX}
    wrong = []
    for r, line in zip(rows, body):
        for n in SIX:
            v, of = float(line[col[n]]), float(body[1][col[n]])
            pc, says = 100 * (v - of) / abs(of), r['cells'][n]['apart']
            if line[col[n] + 1] and not near(float(line[col[n] + 1]), pc, 1e-9):
                wrong.append([r['name'], n, line[col[n] + 1], pc])
            if says != ('' if r['ref'] or max(abs(v), abs(of)) <= 1.0001e-6 * most[n] else off_by(v, of)):
                wrong.append([r['name'], n, says, pc])
    p.check('one compared with: how far off it each of the others is stands under every figure, in per cent, or as a factor where it is ten times', wrong, [])
    plots = await p.ev(PLOTS)
    p.check('there is a chart to each quantity, with a line to each run, the one compared with first and broad',
            [[c['name'] for c in plots], [[len(c['lines']), c['drawn'], c['lines'][0]['meta'], c['lines'][0]['width']] for c in plots]],
            [SIX, [[3, 3, int(ref), 4]] * 6])
    p.check('  a mass and a pressure on a straight axis, amounts on a logarithmic one', {c['name']: c['y']['type'] for c in plots}, {n: 'linear' if n in ('H2OTOTAL', 'PRESSP') else 'log' for n in SIX})
    p.check('  in the colour and the dash the list has beside its name', [[d['name'] for d in c['lines'] if [d['color'], d['dash'] != 'solid'] != next([r['colour'], r['dash'] != ''] for r in rows if int(r['id']) == d['meta'])] for c in plots], [[]] * 6)
    p.check('  no two the same, and the one compared with broad in the list too', [len({(r['colour'], r['dash']) for r in rows}), await p.ev(
        "[...document.querySelectorAll('#facCmpTable tbody tr')].map((tr) => tr.querySelector('.fac-swatch line').getAttribute('stroke-width'))")], [3, ['2.5', '4', '2.5']])
    a, b = await p.ev(f"{LOOKS}('#facCmpTable tbody tr.ref > *', 'borderBottomColor')"), await p.ev(f"{LOOKS}('#facCmpTable tbody tr:not(.ref) > *', 'borderBottomColor')")
    p.check('  its row ends in a line of its own', [len(a), len(b), a != b], [1, 1, True])
    await p.choose('#facCmpDraw', 'apart')
    plots = await p.ev(PLOTS)
    p.check('drawn as per cent off it, it is not among the lines, and they end where the list says', [
        [len(c['lines']), next(b for b in await p.ev("[...document.querySelectorAll('#facCmpCharts h3 .fac-unit')].map((e) => e.textContent)"))] for c in plots[:1]], [[2, '% off']])
    last = await p.ev("[...document.querySelectorAll('#facCmpCharts .fac-chart')].map((b) => Object.fromEntries(b.querySelector('.plot').data.map((d) => [d.meta, d.y[d.y.length - 1]])))")
    p.check('  with no logarithm to choose', await p.ev(DRAW), ['apart', ['time', 'apart'], True, False])
    k = SIX.index('H2MOL')
    p.check('  the hydrogen\'s, that is; what is all but gone in both has no per cent', [
        [near(last[k][r['id']], float(line[col['H2MOL'] + 1]), 1e-6), last[SIX.index('HNO3MOL')][r['id']]] for r, line in zip(rows, body) if not r['ref']], [[True, None]] * 2)
    await p.choose('#facCmpDraw', 'time')

    # --- the list itself ---------------------------------------------------------------------------------------------------------------
    order, at, arrows = [], [], []
    for _ in range(3):
        await p.press('#facCmpTable .fac-sort[data-name="O2MOL"]')
        at.append(await p.ev("[document.activeElement.className, document.activeElement.dataset.name]"))
        order.append([[r['name'] for r in await p.ev('__rows()')], await p.ev("document.querySelector('#facCmpTable th[data-name=\"O2MOL\"]').getAttribute('aria-sort')")])
        arrows.append(await p.ev("[...document.querySelectorAll('#facCmpTable .fac-sort')].map((e) => getComputedStyle(e, '::before').content).filter((c) => c !== 'none')"))
        if len(order) == 2:
            await export(p, 'Csv')
            put = [r[0] for r in table((await p.saved())[1].decode())[1:]]
    by = [r[0] for r in sorted(body, key=lambda r: float(r[col['O2MOL']]))]
    p.check('a heading puts the runs in the order of its column: upwards, downwards, and back', order, [[by, 'ascending'], [by[::-1], 'descending'], [['13a', '16a', '16a with DOSERI 57'], None]])
    p.check('  with an arrow in the heading that says which', arrows, [['"↑ "'], ['"↓ "'], []])
    p.check('  the keyboard stays at the heading, and a file is written in the order of the list', [at, put], [[['fac-sort', 'O2MOL']] * 3, by[::-1]])
    ids = [r['id'] for r in rows]
    await p.size(1500, 220)
    p.check('in a low window the list has less than half of it, and moves under its headings', await p.ev("""(() => { const w = document.querySelector('.fac-cmp-wrap'); w.scrollTop = 25;
      const r = w.getBoundingClientRect(), h = document.querySelector('#facCmpTable thead th[data-name]').getBoundingClientRect();
      return [r.height <= 0.46 * window.innerHeight + 1, w.scrollTop, Math.abs(h.top - r.top) < 1.5]; })()"""), [True, 25, True])
    await p.size(1500, 950)
    await p.press(f'#facCmpTable tr[data-id="{ids[0]}"] .fac-run-tick input')
    plots = await p.ev(PLOTS)
    p.check('a run unticked is off the charts and stays in the list', [len(plots[0]['lines']), len(await p.ev('__rows()')), await p.ev("document.querySelector('#facCmpTable thead input').indeterminate"), await p.ev('document.activeElement.dataset.id')],
            [2, 3, True, ids[0]])
    await p.press('#facCmpTable thead input')
    p.check('  the tick over them ticks them all, and the keyboard is there', [len((await p.ev(PLOTS))[0]['lines']), all(r['drawn'] for r in await p.ev('__rows()')),
        await p.ev("document.activeElement.getAttribute('aria-label')")], [3, True, 'Draw all of them'])
    await p.point(f'#facCmpTable tr[data-id="{ids[2]}"] th')
    faint = "[...document.querySelectorAll('#facCmpCharts .fac-chart > .plot')].slice(0, 2).map((d) => [...d.querySelectorAll('.scatterlayer .trace')].map((e, k) => [String(d.data[k].meta), e.style.opacity]).sort())"
    want = [sorted([i, '' if i == ids[2] else '0.12'] for i in ids)] * 2
    p.check('pointing at a row makes the other runs\' lines faint', await p.settle(faint, want, limit=10), want)
    await p.point('#facCmpNote')
    want = [sorted([i, ''] for i in ids)] * 2
    p.check('  and pointing elsewhere gives them back', await p.settle(faint, want, limit=10), want)
    alone = [sorted([i, '' if i == ids[1] else '0.12'] for i in ids)] * 2
    await p.ev(f"document.querySelector('#facCmpTable tr[data-id=\"{ids[1]}\"] .fac-run-name').focus()")
    got = await p.settle(faint, alone, limit=10)
    await p.ev('document.activeElement.blur()')
    p.check('  the keyboard in a row does the same, for as long as it is there', [got, await p.settle(faint, want, limit=10)], [alone, want])
    await p.put(f'#facCmpTable tr[data-id="{ids[2]}"] .fac-run-name', '<b>low</b> dose & "x"')
    await p.until("__rows().some((r) => r.name.startsWith('<b>'))")
    p.check('a name typed over is the run\'s name everywhere, whatever is in it', [
        (await p.ev('__rows()'))[2]['name'], await p.ev("document.querySelectorAll('#facCmpTable b, #facCmpRef b').length"),
        await p.ev("[...document.getElementById('facCmpRef').options].pop().textContent"), next(d['name'] for d in (await p.ev(PLOTS))[0]['lines'] if str(d['meta']) == ids[2])],
        ['<b>low</b> dose & "x"', 0, '<b>low</b> dose & "x"', '<b>low</b> dose & "x"'])
    name = f'#facCmpTable tr[data-id="{ids[2]}"] .fac-run-name'
    await p.fill(name, '  ')
    await p.key('Enter')
    p.check('  one emptied is what it was, the keyboard still in it', await p.ev('[document.activeElement.className, document.activeElement.value]'), ['fac-run-name', '<b>low</b> dose & "x"'])
    await p.ev('document.activeElement.blur()')
    await p.press('#facCmpCharts [data-name="NH3MOL"] .fac-x')
    await p.choose('#facCmpAddQ', '[state] HNO3')
    names = [c['name'] for c in await p.ev(PLOTS)]
    left = await p.ev("[...document.getElementById('facCmpAddQ').options].map((o) => o.value)")
    p.check('the list to add from has what is not drawn, and nothing that is', ['NH3MOL' in left, 'H2ORH' in left, [n for n in (*names, 'TIMH', 'TIMY') if n in left]], [True, True, []])
    p.check('a chart is taken away by its cross, and a quantity added from the list, its column with it', [names, list((await p.ev('__rows()'))[0]['cells']), await p.ev("document.querySelector('#facCmpCharts .fac-chart:last-child h3').firstChild.data.trim()")],
            [[*SIX[:5], '[state] HNO3']] * 2 + ['HNO3'])
    await p.press(f'#facCmpTable tr[data-id="{ref}"] .fac-run-off button')
    p.check('a run is taken off the list by its cross; the one compared with, and there is none', [[r['id'] for r in await p.ev('__rows()')], await p.ev("document.getElementById('facCmpRef').value"), any(r['ref'] for r in await p.ev('__rows()'))],
            [[ids[0], ids[2]], '0', False])
    await p.press('#facCmpClear')
    p.check('Clear takes every one', [await p.ev('__rows()'), await p.ev("__there('facCmpEmpty')")], [[], True])

    # --- a name being typed as the runs come in; a run's colour --------------------------------------------------------------------------
    await pick(p, '16a', '13a')
    await p.ev("__hold('run')")
    await p.press('#facCmpRun')
    await p.until('__held.length > 0')
    first = (await p.ev('__rows()'))[0]
    await p.fill(f'#facCmpTable tr[data-id="{first["id"]}"] .fac-run-name', 'typed on')
    await p.key('ArrowLeft')
    await p.key('ArrowLeft')
    await p.ev('__let()')
    await p.until("document.getElementById('facCmpRun').textContent !== 'Stop'")
    held = await p.ev('[document.activeElement.className, document.activeElement.value, document.activeElement.selectionStart]')
    await p.ev('document.activeElement.blur()')
    p.check('a name being typed is left alone as the runs come in, and is there once it is left, with what came in meanwhile', [held, await p.until("__rows().every((r) => !r.says)", limit=10), [r['name'] for r in await p.ev('__rows()')]],
            [['fac-run-name', 'typed on', 6], True, ['typed on', '16a']])
    how = "[document.getElementById('facCmpRef').value, (document.querySelector('#facCmpTable [aria-sort]') || { ariaSort: null }).ariaSort]"
    await p.choose('#facCmpRef', first['id'])
    await p.press('#facCmpTable .fac-sort[data-name="H2MOL"]')
    was = await p.ev(how)
    await p.press('#facCmpClear')
    await p.ev("__hold('run')")
    await p.press('#facCmpRun')
    await p.until('__held.length > 0')
    await p.ev("document.querySelector('#facCmpTable .fac-run-name').focus()")
    await p.ev('__let()')
    await p.until("document.getElementById('facCmpRun').textContent !== 'Stop'")
    await p.ev('document.activeElement.blur()')
    p.check('  nor is one lost that came in while the keyboard was in a name and nothing was typed', await p.until("__rows().every((r) => !r.says)", limit=10), True)
    p.check('  what is listed after Clear is compared with nothing, and in the order it was made in', [was, await p.ev(how)], [[first['id'], 'ascending'], ['0', None]])
    kept = (await p.ev('__rows()'))[1]
    await pick(p, '16a', '17')
    rows = await p.compare()
    p.check('a run asked for again among others keeps its colour, and the new one takes the free one', [[r['name'], r['id'] == kept['id'], [r['colour'], r['dash']] == [kept['colour'], kept['dash']]] for r in rows if r['name'] == '16a']
            + [[r['colour'], r['dash']] == [first['colour'], first['dash']] for r in rows if r['name'] == '17'], [['16a', True, True], True])

    # --- a model that was edited, and one of one's own --------------------------------------------------------------------------------------
    await pick(p, '16a')
    text = await p.ev(TEXT)
    await set_text(p, text.replace('GN2S   = 0.69 ', 'GN2S   = 0.70 '))
    rows = await p.compare()
    p.check('a scenario of a model that was edited is another run, and says so', [[r['name'], r['id'] == kept['id']] for r in rows], [['16a, model edited', False]])
    await p.press('#facCmpClear')
    await set_text(p, OWN)
    s = await p.ev(SETUP)
    p.check('a model without the settings the scenarios are made of: they cannot be chosen, and it has its own to vary, the values half, once and twice what it is',
            [s['mode'], await p.ev("document.querySelector('#facCmpMode [value=\"scenarios\"]').disabled"), await p.ev("[...document.getElementById('facCmpName').options].map((o) => o.value)"),
             await p.ev("document.getElementById('facCmpValues').value"), s['run']], ['setting', True, ['K', 'TEND'], '0.25, 0.5, 1', 'Run 3'])
    rows = await p.compare()
    p.check('  its own outputs are what is compared', [[r['name'], list(r['cells']), near(float(r['cells']['AA']['v']), math.exp(-k * 1e-7 * YEAR), 1e-3)] for r, k in zip(rows, (0.25, 0.5, 1))],
            [[f'own model, K {k}', ['AA'], True] for k in ('0.25', '0.5', '1')])
    await p.choose('#facCmpMode', 'tolerance')
    await p.fill('#facCmpTols', '0.5, 1e-6')
    rows = await p.compare()
    await export(p, 'Csv')
    v = [float(r[3]) for r in table((await p.saved())[1].decode())[1:]]
    p.check('at two tolerances that do not agree it says that nothing is settled, by how much they are apart, and what would tell',
            await p.ev("document.getElementById('facCmpVerdict').textContent"),
            f'Not settled at the end: AA ({digits(100 * abs(v[0] - v[1]) / max(v), 2)} % off at 5e-1). A run at a tighter tolerance than 1e-6 would tell what it is.')
    await p.fill('#facCmpTols', '1e-6, 1e-8')
    rows = await p.compare()
    await export(p, 'Csv')
    v = [float(r[3]) for r in table((await p.saved())[1].decode())[1:]]
    p.check('  two that are less than a hundredth of a per cent apart are said to be', [rows[0]['cells']['AA']['apart'], off_by(*v)], ['<0.01 %'] * 2)
    await p.fill('#facCmpTols', '1e-6')
    await p.compare()
    p.check('  and at one alone there is nothing to say', await p.ev("[__rows().length, __there('facCmpVerdict')]"), [1, False])


def seconds_of(text):
    m = re.fullmatch(r'([0-9.e+-]+) (s|min|h|years?)', text)
    return float(m.group(1)) * {'s': 1, 'min': 60, 'h': 3600, 'year': YEAR, 'years': YEAR}[m.group(2)] if m else -1


# ---------------------------------------------------------------------------------------------------------------------
# Compare: a setting at several values, several tolerances, and runs stopped or taken off on the way
# ---------------------------------------------------------------------------------------------------------------------
async def part_series(p):
    await p.open()
    await p.setting('TEND', '2')
    await p.tab('compare')
    await p.choose('#facCmpMode', 'setting')
    s = await p.ev("[document.getElementById('facCmpName').value, document.getElementById('facCmpValues').value, document.getElementById('facCmpNote').textContent, document.getElementById('facCmpRun').textContent]")
    p.check('a setting at several values: the dose rate, and the values the scenarios have of it', s,
            ['DOSERI', '39, 57, 166, 238', '13g with TEND 2 with DOSERI at each value, by NDF at a relative tolerance of 1e-8. It is 238.0 now.', 'Run 4'])
    p.check('  the setting\'s bar in place of the scenarios\'', (await p.ev(BARS))[:3], [False, True, False])
    said = []
    for typed in ('57, abc', '10 .. 1000', '10 .. 1000 log 90', '', '100 .. 400 lin 4'):
        await p.fill('#facCmpValues', typed)
        s = await p.ev(SETUP)
        said.append([s['note'].split(', by NDF')[0], s['bad'], s['run'], s['off']])
    p.check('values that will not do are said to be so as they are typed, and Run is grey', said, [
        ['"abc" is not a number.', True, 'Run', True],
        ['"10 .. 1000" is not a range: write it as 10 .. 1000 log 5, or lin for even steps.', True, 'Run', True],
        ['"10 .. 1000 log 90" is 90 runs; 60 at a time is the most.', True, 'Run', True],
        ['Type the values to run, such as 57, 100, 238 or 10 .. 1000 log 5.', True, 'Run', True],
        ['13g with TEND 2 with DOSERI at each value', False, 'Run 4', False]])
    await p.key('Enter')
    await p.need(COMPARED, 'the end of the runs')
    rows = await p.ev('__rows()')
    p.check('Enter in the box runs them, each named after its value', [[r['name'] for r in rows], (await p.keys_seen())[-1]],
            [[f'13g with TEND 2, DOSERI {v}' for v in (100, 200, 300, 400)], ['Enter', True]])
    light = [sum(int(v) for v in re.findall(r'\d+', r['colour'])) for r in rows]
    p.check('  drawn as steps of one hue, the last the furthest from the page\'s ground', [light == sorted(light, reverse=True), len(set(light)), {r['dash'] for r in rows} == {''}], [True, 4, True])
    acid = [float(r['cells']['HNO3MOL']['v']) for r in rows]
    p.check('  more nitric acid the higher the dose rate', acid == sorted(acid) and acid[0] < acid[-1], True)
    await p.choose('#facCmpDraw', 'by')
    got = await p.ev("(() => { const b = document.querySelector('#facCmpCharts [data-name=\"HNO3MOL\"] .plot').data[0]; return [[...b.x], [...b.y]]; })()")
    p.check('drawn against the setting, a chart has the figures of the list at the values', [got[0], [reads(r['cells']['HNO3MOL']['v'], v) for r, v in zip(rows, got[1])]], [[100, 200, 300, 400], [True] * 4])
    axes = "(({ data, layout }) => [data[0].x.length, layout.xaxis.type || 'linear', layout.xaxis.title.text])(document.querySelector('#facCmpCharts [data-name=\"HNO3MOL\"] .plot'))"
    p.check('  on an axis of its own, a straight one for values this near one another, with no time to choose', [await p.ev(axes), await p.ev(DRAW)], [[4, 'linear', 'DOSERI'], ['by', ['time', 'by'], False, True]])
    await p.press('#facCmpTable tbody tr:nth-child(2) .fac-run-tick input')
    less = await p.ev(axes)
    await p.press('#facCmpTable tbody tr:nth-child(2) .fac-run-tick input')
    p.check('  one unticked is off it', [less[0], (await p.ev(axes))[0]], [3, 4])

    # --- the same as a run of the page's own, a run that is there not made again, and kept ones ---------------------------------
    await p.setting('DOSERI', '200')
    p.check('a setting typed in the panel: the line that says what is run follows', (await p.ev(SETUP))['note'], '13g with DOSERI 200, TEND 2 with DOSERI at each value, by NDF at a relative tolerance of 1e-8. It is 200 now.')
    await p.run()
    mine = {f[0]: f[4] for f in await p.ev('__figures()')}
    p.check('  one of them is the page\'s own run of that value, to the last digit shown', {n: rows[1]['cells'][n]['v'] for n in SIX}, {n: mine[n] for n in SIX})
    ids = [r['id'] for r in rows]
    await p.put(f'#facCmpTable tr[data-id="{ids[2]}"] .fac-run-name', 'the one I named')
    await p.fill('#facCmpValues', '200, 300, 500')
    again = await p.compare()
    p.check('Run again with other values: those that were there are kept and not made again, with a name of one\'s own, and those not asked for go',
            [[r['name'] for r in again], [r['id'] for r in again][:2] == ids[1:3], again[2]['id'] in ids],
            [['13g with TEND 2, DOSERI 200', 'the one I named', '13g with TEND 2, DOSERI 500'], True, False])
    await p.press('#facCmpKeepWrap')
    await p.choose('#facCmpName', 'STEELAREA')
    await p.fill('#facCmpValues', '10 20')
    more = await p.compare()
    p.check('“keep the runs below” adds to them; another setting\'s runs are named for both that was changed and that is varied', [r['name'] for r in more],
            [*[r['name'] for r in again], '13g with DOSERI 200, TEND 2, STEELAREA 10', '13g with DOSERI 200, TEND 2, STEELAREA 20'])
    p.check('  two of them are no series: each has a colour of its own, and not the hue the series has', [r['colour'] for r in more[3:]], ['#f47230', '#00b894'])
    await p.fill('#facCmpValues', '10 20 40')
    more = await p.compare()
    # The strongest of red, green and blue in each one's colour.
    strongest = [max(range(3), key=[int(v) for v in re.findall(r'\d+', r['colour'])].__getitem__) for r in more]
    p.check('  three are one, in another hue than that of the series beside it', strongest, [2, 2, 2, 0, 0, 0])
    await p.press('#facCmpKeepWrap')

    # --- a setting that is a table's name -----------------------------------------------------------------------------------------
    await p.choose('#facCmpName', 'TPROF')
    s = await p.ev("[document.getElementById('facCmpValues').value.split(', ').length > 1, document.getElementById('facCmpRun').textContent]")
    await p.fill('#facCmpValues', 'temp_bwr, TEMP_X')
    p.check('a setting that names a table has the tables to choose from, and another name is refused', [s[0], (await p.ev(SETUP))['note'].startswith('"TEMP_X" is not one of VPH2O, TEMP_')], [True, True])
    await p.fill('#facCmpValues', 'temp_bwr')
    p.check('  a name is taken in small letters too', (await p.ev(SETUP))['run'], 'Run 1')

    # --- what the runs are of when the text has been changed a moment before -----------------------------------------------------------
    await p.choose('#facCmpName', 'STEELAREA')
    await p.fill('#facCmpValues', '12')
    await p.ev("""(() => {
      const f = document.querySelector('[data-setting="DOSERI"]');
      f.value = '77';
      f.dispatchEvent(new Event('change', { bubbles: true }));
      document.getElementById('facCmpRun').click();
    })()""")
    await p.need(COMPARED, 'the end of the run')
    p.check('Run pressed as soon as a setting is typed: the run has it, and its name says so', [r['name'] for r in await p.ev('__rows()')], ['13g with DOSERI 77, TEND 2, STEELAREA 12'])
    await p.compiled()

    # --- several tolerances --------------------------------------------------------------------------------------------------------------
    await p.setting('DOSERI', '238')
    await p.choose('#facCmpMode', 'tolerance')
    await p.fill('#facCmpTols', '1e-6, 2, 1e-4')
    note = (await p.ev(SETUP))['note']
    p.check('a tolerance that is none is refused, in a bar of their own', [note, (await p.ev(BARS))[:3]], ['A relative tolerance lies between 0 and 1, and 2 does not.', [False, False, True]])
    await p.fill('#facCmpTols', '1e-6, 1e-2, 1e-4')
    rows = await p.compare()
    p.check('at several tolerances the loosest is first, a column has each one\'s, and the tightest is what they are held against',
            [[r['name'] for r in rows], await p.ev("[...document.querySelectorAll('#facCmpTable tbody tr')].map((tr) => tr.children[2].textContent)"), [r['ref'] for r in rows]],
            [[f'13g with TEND 2, rtol {t}' for t in ('1e-2', '1e-4', '1e-6')], ['1e-2', '1e-4', '1e-6'], [False, False, True]])
    p.check('  drawn against the tolerance the axis is logarithmic', [await p.ev(axes), await p.ev(DRAW)], [[3, 'log', 'relative tolerance'], ['by', ['time', 'apart', 'by'], False, True]])
    await export(p, 'Csv')
    body = table((await p.saved())[1].decode())[1:]
    # From which tolerance on each stays within 1 % of the last, worked out here off the file's full figures.
    words = {n: word for n, (word, _) in zip(SIX, NAMED)}
    groups, moves, gone = {}, [], []
    tops = [float(x) for x in await p.ev("(() => { document.getElementById('facCmpFigure').value = 'max'; document.getElementById('facCmpFigure').dispatchEvent(new Event('change', { bubbles: true }));"
                                         " const v = %s.map((n) => Math.max(...__rows().map((r) => Number(r.cells[n].v)))); document.getElementById('facCmpFigure').value = 'end';"
                                         " document.getElementById('facCmpFigure').dispatchEvent(new Event('change', { bubbles: true })); return v; })()" % json.dumps(SIX))]
    for n, k, top in zip(SIX, range(3, 15, 2), tops):
        v = [float(r[k]) for r in body]
        if all(abs(x) <= 1e-6 * top for x in v):
            gone.append(words[n])
            continue
        off = [0 if max(abs(x), abs(v[-1])) <= 1e-6 * top else abs(x - v[-1]) / max(abs(x), abs(v[-1])) for x in v]
        if off[1] > 0.01:
            moves.append(words[n])
        else:
            groups.setdefault(0 if off[0] <= 0.01 else 1, []).append(words[n])
    said = await p.ev("document.getElementById('facCmpVerdict').textContent")

    def names(some):
        return some[0] if len(some) == 1 else f'{", ".join(some[:-1])} and {some[-1]}'

    want = 'Within 1 % of the run at 1e-6, at the end: ' + '; '.join(
        f'{names(groups[k])} {"from 1e-4 on" if k else "at every tolerance here"}' for k in sorted(groups)) + '.'
    p.check('  and a line says from which on each figure stays within 1 % of the tightest\'s', said[:len(want)] if not moves and not gone else said, want if not moves and not gone else said)
    if moves or gone:
        p.note(f'on this machine: not settled {moves}, all but gone {gone}; the line says: {said}')
        p.check('  with those that do not, and those there is none left of', [all(w in said.split('Not settled')[1] for w in moves) if moves else True, 'all but gone' in said if gone else True], [True, True])

    # --- stopped, and taken off, on the way ------------------------------------------------------------------------------------------------
    # A worker let go while it is loading its scripts sends an error afterwards, which is the page's too where nothing
    # takes it. How soon the scripts are in is chance: from here on it is so of every worker let go.
    await p.ev("""(() => { const { terminate } = Worker.prototype;
      Worker.prototype.terminate = function () {
        terminate.call(this);
        const late = () => new ErrorEvent('error', { message: 'let go while it was loading', cancelable: true });
        let told = false;   // one engine tells a worker that is let go nothing more, and then there is nothing to pass on
        this.addEventListener('error', () => { told = true; });
        setTimeout(() => { if (this.dispatchEvent(late()) && told) window.dispatchEvent(late()); }, 0);
      }; })()""")
    await p.choose('#facCmpMode', 'scenarios')
    await p.press('.fac-scn-row:last-child .fac-scn-all')
    n = int((await p.ev(SETUP))['run'].split(' ')[1])
    # Done by the page's own clock, since the runs are short and the test may be slow to hear of them: with two done, the
    # first that runs and the last that waits are taken off the list, and with six done Run, which is Stop by then, is pressed.
    busy, listed = await p.ev("""(() => {
      const run = document.getElementById('facCmpRun');
      const watch = setInterval(() => {
        const all = __rows(), left = all.filter((x) => /^(waiting|running)/.test(x.says)), done = all.length - left.length;
        if (!window.__drop && done >= 2) {
          const out = [left[0], left[left.length - 1]];
          for (const x of out) document.querySelector(`#facCmpTable tr[data-id="${x.id}"] .fac-run-off button`).click();
          window.__drop = [out.map((x) => x.says.split(',')[0]), __rows().length, document.getElementById('facCmpProgress').textContent];
        } else if (window.__drop && done >= 6) {
          clearInterval(watch);
          window.__was = all.filter((x) => !x.says).map((x) => x.name);
          run.click();
        }
      }, 5);
      run.click();
      return [%s, __rows()];
    })()""" % SETUP)
    await p.need('!!window.__was', 'six runs done')
    drop, *left = await p.ev('window.__drop')
    was = await p.ev('window.__was')
    rows = await p.ev('__rows()')
    s = await p.ev(SETUP)
    p.check(f'{n} scenarios at once: the button is Stop, the runs wait or say how far they are, a line says how many are done',
            [busy['run'], busy['progress'], len(listed), all(re.match(r'waiting|running, \d+ %$', r['says']) for r in listed)], ['Stop', f'0 of {n} done', n, True])
    p.check('  two taken off the list while the rest go on', [drop, left[0], bool(re.fullmatch(rf'[1-9]\d* of {n - 2} done', left[1]))], [['running', 'waiting'], n - 2, True])
    p.check('  Stop keeps those that are done and lets the others go', [was == [r['name'] for r in rows], all(not r['says'] for r in rows), s['run'], s['progress']], [True, True, f'Run {n}', ''])
    await pick(p, '16a', '12')
    rows = await p.compare()
    p.check('  and another Run after it runs', [[r['name'] for r in rows], [r['says'] for r in rows], await p.ev('window.__workers()')], [['12', '16a'], ['', ''], 1])
    # All of those that run at once taken off, and the last of those that wait: what is left is run all the same, and nothing else is.
    await p.press('#facCmpClear')
    await pick(p, '1', '2a', '3', '12', '13a', '16a')
    sent = await p.ev('window.__sent.length')
    left = await p.ev("""(() => {
      document.getElementById('facCmpRun').click();
      const all = __rows(), at = all.filter((x) => /^running/.test(x.says));
      for (const x of [all[all.length - 1], ...at]) document.querySelector(`#facCmpTable tr[data-id="${x.id}"] .fac-run-off button`).click();
      return [at.length, __rows().map((x) => x.name)];
    })()""")
    await p.need(COMPARED, 'the end of the runs that were left')
    p.check('one that waits taken off, and all that run: the rest are run, and no other', [[[r['name'], r['says'], r['cells'] != {}] for r in await p.ev('__rows()')], await p.ev(f"window.__sent.slice({sent}).filter((t) => t === 'run').length")],
            [[[name, '', True] for name in left[1]], left[0] + len(left[1])])
    await p.ev("""(() => {
      document.getElementById('facCmpClear').click();
      document.getElementById('facCmpRun').click();
      for (const b of [...document.querySelectorAll('#facCmpTable .fac-run-off button')]) document.querySelector(`#facCmpTable [data-id="${b.dataset.id}"].fac-x`).click();
    })()""")
    s = await p.ev(SETUP)
    p.check('  every one taken off: there is nothing at work any more', [s['run'], s['progress'], await p.ev('window.__workers()')], ['Run 6', '', 1])
    await p.ev("['facCmpRun', 'facCmpClear'].forEach((id) => document.getElementById(id).click())")
    s = await p.ev(SETUP)
    p.check('  nor after Clear', [s['run'], s['progress'], await p.ev('window.__workers()'), await p.ev('__rows()')], ['Run 6', '', 1, []])

    # --- a run that fails ------------------------------------------------------------------------------------------------------------------------
    await p.ev("(() => { const b = document.getElementById('facSolverMore'); if (b.getAttribute('aria-expanded') === 'false') b.click(); })()")
    await p.put('#facMaxSteps', '100')
    await pick(p, '16a')
    rows = await p.compare()
    note = await p.ev("document.querySelector('#facCmpTable .fac-run-note, #facCmpTable .fac-run-says.bad').textContent")
    p.check('a run that gives up part of the way says so under its name, and what it had is shown', [bool(re.match(r'Ended at [0-9.e-]+ (s|min|h|years): ', note)), len(rows), rows[0]['cells'] != {}], [True, 1, True])
    await p.put('#facMaxSteps', '2000000')

    # --- the workbook, and another visit ----------------------------------------------------------------------------------------------------------------
    await pick(p, '16a', '12')
    await p.compare()
    await p.choose('#facCmpAddQ', 'H2ORH')
    await p.choose('#facCmpFigure', 'max')
    damp = [float(r['cells']['H2ORH']['v']) for r in await p.ev('__rows()')]
    await p.choose('#facCmpFigure', 'end')
    await export(p, 'Xlsx')
    name, data = await p.saved()
    book = sheets(data)
    await export(p, 'Csv')
    body = table((await p.saved())[1].decode())
    p.check('Export, Excel has the list, the settings of each run, and a sheet to each quantity', [name, list(book)], ['canister_comparison.xlsx', ['RUNS', 'SETTINGS', *SIX, 'H2ORH']])
    p.check('  the list as the CSV has it', [[str(c) for c in book['RUNS'][0]] == body[0], [[near(float(a), b, 1e-12) for a, b in zip(r[2:], s[2:])] for r, s in zip(body[1:], book['RUNS'][1:])]],
            [True, [[True] * 8] * 2])
    settings = {r[0]: r[1:] for r in book['SETTINGS']}
    p.check('  the settings each had, with its solver\'s', [settings['SETTING'], settings['DOSERI'], settings['METHOD'], settings['RTOL']], [['12', '16a'], [57, 238], ['ndf', 'ndf'], [1e-8, 1e-8]])
    water = book['H2OTOTAL']
    p.check('  and the runs at the same times, from closure to the end', [water[0], water[1][0], round(water[-1][0] * 3600 / YEAR, 6), len(water) > 300, [near(water[-1][k + 1], float(body[k + 1][3]), 1e-9) for k in (0, 1)]],
            [['TIMH', '12 (g)', '16a (g)'], 0, 500, True, [True, True]])
    p.check('  a humidity in per cent, as it is on the page', [book['H2ORH'][0], [near(max(r[k] for r in book['H2ORH'][1:]), damp[k - 1], 1e-3) for k in (1, 2)], min(damp) > 1], [['TIMH', '12 (%)', '16a (%)'], [True, True], True])
    await export(p, 'Copy')
    await p.until('window.__clip.calls > 0', limit=10)
    p.check('  Copy has the list for a spreadsheet', [r.split('\t') for r in (await p.ev('window.__clip.text')).split('\n')] == body, True)
    await p.ev('window.__clip.refuse = true')
    await export(p, 'Copy')
    line = 'The browser did not let the page copy. Export, CSV writes the same to a file.'
    p.check('  and where the browser refuses the clipboard the page says that', await p.settle(STATUS, line, limit=10), line)

    # --- a worker that does not start ------------------------------------------------------------------------------------------------------------------------
    await p.ev(NO_START)
    await p.press('#facCmpClear')
    await p.ev("(() => { window.__states = new Set(); window.__watch = setInterval(() => window.__states.add(__rows().map((r) => r.says.split(',')[0]).join(' ')), 1); })()")
    rows = await p.compare()
    states = await p.ev('(() => { clearInterval(window.__watch); return [...window.__states]; })()')
    p.check('a browser whose worker does not start: the runs are made on the page, one after another', [[[r['name'], r['says']] for r in rows], 'running waiting' in states, 'waiting running' in states],
            [[['12', ''], ['16a', '']], True, False])
    await p.choose('#facMethod', 'julia_fbdf')
    await pick(p, '16a')
    rows = await p.compare()
    p.check('  but for a method that can hold it for minutes, which is said', [[r['name'], r['says'], r['bad']] for r in rows], [['16a', 'There is no background worker to run this method in.', True]])
    p.check('  what went wrong is on the console', [any('no worker today' in line for line in p.console), [line for line in p.console if 'facsimile compare worker' not in line and 'no worker today' not in line]], [True, []])
    p.console.clear()
    await p.ev('window.Worker = window.__W')
    await p.choose('#facMethod', 'ndf')
    await pick(p, '16a', '12')
    await p.reload()
    p.check('another visit opens on Compare set up as it was, the runs gone', [(await p.ev(ROW))['on'], (await p.ev(SETUP))['on'], await p.ev('__rows()')], [['compare'], ['12', '16a'], []])


# ---------------------------------------------------------------------------------------------------------------------
# Results made elsewhere, read from files
# ---------------------------------------------------------------------------------------------------------------------
async def part_files(p):
    await p.open()
    await p.setting('TEND', '0.5')
    await p.run()
    own = {f[0]: f[4] for f in await p.ev('__figures()')}
    await p.tab('table')
    saved = {}
    await p.choose('#facTableCols', 'all')
    for what in ('Csv', 'Xlsx'):
        await p.press('#facExportBtn')
        await p.press(f'#fac{what}Btn')
        name, data = await p.saved()
        saved[what] = await p.file(name, data)
    await p.tab('compare')

    async def read(*paths):
        """The files opened, and waited for: the rows of the list then."""
        n = await p.ev('[__rows().length, window.__told.length]')
        await p.give('#facCmpFile', *paths)
        await p.need(f"document.getElementById('facCmpReading').textContent === '' && (__rows().length > {n[0]} || window.__told.length > {n[1]})", f'the end of the reading of {[os.path.basename(x) for x in paths]}')
        return await p.ev('__rows()')

    rows = await read(saved['Csv'])
    p.check('the page\'s own CSV is read back as a run, named after the file, with the figures it was saved with',
            [[r['name'] for r in rows], {n: rows[0]['cells'][n]['v'] for n in SIX}], [['canister_13g_TEND-0.5'], {n: own[n] for n in SIX}])
    rows = await read(saved['Xlsx'])
    p.check('  and its Excel file, its two sheets one run', [[r['name'] for r in rows], {n: rows[1]['cells'][n]['v'] for n in SIX}],
            [['canister_13g_TEND-0.5', 'canister_13g_TEND-0.5 (2)'], {n: own[n] for n in SIX}])
    p.check('  the workbook by a worker, apart from the page; and the same file can be chosen again', await p.ev(
        "[window.__sent.filter((t) => t === '').length, typeof XLSX, document.getElementById('facCmpFile').value]"), [1, 'undefined', ''])
    await p.choose('#facCmpAddQ', '[state] HNO3')
    rows = await p.ev('__rows()')
    acid = await raw(p, '[state] HNO3')
    p.check('  the species from the sheet that has them', reads(rows[1]['cells']['[state] HNO3']['v'], acid[1][-1]), True)
    await p.press('#facCmpClear')

    # FACSIMILE prints a run as several streams with the same times, the derivative of a quantity with a quote before its name.
    hours = [0, 1, 10, 100, 1000]
    one = '   TIMH        H2OTOTAL     O2MOL\n' + ''.join(f' {h:.4E}  {600 - h / 10:.4E}  {0.2 / (1 + h):.4E}\n' for h in hours)
    two = '   TIMH        H2MOL        HNO3MOL\n' + ''.join(f' {h:.4E}  {1e-3 * h:.4E}  {(1e-9 * h or 1e-99):.4E}\n'.replace('E-99', '-099') for h in hours)
    rows = await read(await p.file('out1COR13g.prn', one), await p.file('out2COR13g.prn', two))
    p.check('two of FACSIMILE\'s print streams with the same times are one run, named by what their names share',
            [[r['name'] for r in rows], {n: reads(c['v'], v) for (n, c), v in zip(rows[0]['cells'].items(), (500, 0.2 / 1001, 1, 1e-6))}], [['COR13g'], {n: True for n in ('H2OTOTAL', 'O2MOL', 'H2MOL', 'HNO3MOL')}])
    semi = 'Time Y;H2OTOTAL;RH\n0;600,5;0,5\n0,5;550,25;0,25\n1;500;0,125\n'
    rows = await read(await p.file('sheet.csv', semi))
    p.check('a table with semicolons, decimal commas and the time in years', [rows[1]['name'], float(rows[1]['cells']['H2OTOTAL']['v']), await p.ev("[...document.querySelectorAll('#facCmpTable tbody tr')].map((tr) => tr.children[2].textContent)")],
            ['sheet', 500, ['0.1141 years', '1 year']])
    back = 'TIMH,H2OTOTAL\n0,600\n1,590\n2,580\n0,600\n1,100\n'
    n = await p.ev('window.__told.length')
    rows = await read(await p.file('twice.csv', back))
    p.check('a file with a second run after the first is read to where its time goes back, and the page says what it left out',
            [rows[2]['name'], float(rows[2]['cells']['H2OTOTAL']['v']), await p.told(n)], ['twice', 580, 'twice.csv: its time goes back after 3 rows, and the 2 after those were left out.'])
    says = []
    for name, content in (('letters.csv', 'a,b\n1,2\n3,4\n'), ('broken.xlsx', b'PK\x03\x04 this is no workbook')):
        n = await p.ev('window.__told.length')
        await read(await p.file(name, content))
        says.append(await p.told(n))
    p.check('a file with no time in it, and one that is not what its name says, are said not to have been read, and why',
            says, ['letters.csv was not read: it has no table with a column of times (TIMS, TIMH or TIMY).', 'broken.xlsx was not read: Unsupported ZIP encryption.'])
    p.check('  and the list is as it was, with no reader left at work', [len(await p.ev('__rows()')), await p.ev('window.__workers()')], [3, 1])
    await p.press('#facCmpClear')
    rows = await read(await p.file('other.csv', 'TIMH,FOO,BAR\n0,1,2\n1,3,4\n'))
    p.check('a table with none of the canister\'s quantities is shown by those it has', {n: c['v'] for n, c in rows[0]['cells'].items()}, {'FOO': '3', 'BAR': '4'})
    await read(await p.file('second.csv', semi), await p.file('third.csv', back))
    order = []
    for _ in range(3):
        await p.press('#facCmpTable .fac-sort[data-name="H2OTOTAL"]')
        order.append([r['name'] for r in await p.ev('__rows()')])
    p.check('  one without a quantity is last, whichever way the others are put in its order', order, [['second', 'third', 'other'], ['third', 'second', 'other'], ['other', 'second', 'third']])
    p.check('what only the files have can be added from a group of its own', await p.ev(
        "[...document.querySelectorAll('#facCmpAddQ optgroup')].map((g) => [g.label, [...g.children].map((o) => o.value)]).pop()"), ['In the files', ['FOO', 'BAR']])
    await p.press('#facCmpClear')
    odd = 'Rate a/b: the sum of both*, at the anode'
    await read(await p.file('odd.csv', f"TIMH,\"{odd}\",FOO,FOO'\n0,1,2,3\n1,3,4,5\n"))
    await export(p, 'Xlsx')
    p.check('  and a sheet is named after it as a workbook takes a name: 31 characters, none of the signs it does not take, none twice', list(sheets((await p.saved())[1])),
            ['RUNS', 'Rate a b  the sum of both , at', 'FOO', 'FOO 2'])

    # --- dropped on the page -----------------------------------------------------------------------------------------------------------
    await p.tab('charts')
    await p.drop(await p.file('dropped.prn', one))
    p.check('results dropped anywhere on the page go to Compare', [await p.settle("__rows().map((r) => r.name).pop() || ''", 'dropped', limit=20), (await p.ev(ROW))['on']], ['dropped', ['compare']])
    text = await p.ev(TEXT)
    await p.drop(await p.file('table.txt', one))
    p.check('a .txt that is a table is results too', [await p.settle("__rows().map((r) => r.name).pop() || ''", 'table', limit=20), await p.ev(TEXT) == text], ['table', True])
    await p.drop(await p.file('model.txt', text.replace('= 238.0', '= 99.0')))
    p.check('  and one that is a model is opened as a model', [await p.until(f'({TEXT}).includes("= 99.0")', limit=20), (await p.ev(ROW))['on'], len(await p.ev('__rows()'))], [True, ['model'], 3])
    await p.compiled()
    text = await p.ev(TEXT)
    n = await p.ev('window.__told.length')
    await p.drop(await p.file('photo.png', b'\x89PNG\r\n'))
    p.check('  and anything else is refused, the model left as it is', [(await p.told(n)).split(':')[0], await p.ev(TEXT) == text], ['photo.png was not opened', True])
    await p.tab('compare')
    await p.press('#pane-compare [data-on-click="fac:cmpOpen"]')
    p.check('Open results… asks for files, several at a time', await p.ev("(() => { const i = document.getElementById('facCmpFile'); return [i.multiple, i.accept.includes('.prn'), i.accept.includes('.xlsx')]; })()"), [True, True, True])
    await p.ev(NO_START)
    rows = await read(saved['Xlsx'])
    p.check('where the worker that reads workbooks does not start, one is read on the page', [rows[-1]['name'], rows[-1]['cells']['H2OTOTAL']['v']], ['canister_13g_TEND-0.5', own['H2OTOTAL']])


# ---------------------------------------------------------------------------------------------------------------------
# A browser that has no worker to give: all of it on the page itself
# ---------------------------------------------------------------------------------------------------------------------
async def part_inline(p):
    await p.open(first='\ndelete window.Worker;\n')
    p.check('there is no worker here', await p.ev('typeof Worker'), 'undefined')
    await p.setting('TEND', '0.2')
    said = await p.run()
    series = await raw(p, *[n for n, _ in MAIN])
    p.check('the page runs the model itself', [said.startswith('Done in '), figures_wrong(await p.ev('__figures()'), series, MAIN)], [True, []])
    await p.tab('reactions')
    await p.need(RXN_READY, 'the account of the reactions')
    await p.choose('#facRxnSpecies', 'NH3')
    v = [float(s) for s in (await p.ev(RXN))['sum']]
    p.check('  and adds up what each reaction did', near(v[2] - v[3], v[1] - v[0], 0.02), True)
    own = {f[0]: f[4] for f in await p.ev('__figures()')}
    await p.tab('compare')
    await p.choose('#facCmpMode', 'setting')
    await p.fill('#facCmpValues', '238, 57')
    rows = await p.compare()
    p.check('  and makes the runs on Compare, one after another', [[r['name'] for r in rows], {n: rows[0]['cells'][n]['v'] for n in SIX}],
            [['13g with TEND 0.2, DOSERI 238', '13g with TEND 0.2, DOSERI 57'], {n: own[n] for n in SIX}])
    # Stop pressed before the first has had its turn: the turn that was put off is not to write over it.
    await p.fill('#facCmpValues', '100, 150')
    title = await p.ev("""(() => { const b = document.getElementById('facCmpRun'); b.click(); b.click();
      return new Promise((r) => setTimeout(() => r(document.title), 400)); })()""")
    s = await p.ev(SETUP)
    p.check('  Stop there leaves nothing at work, and nothing in the title', [s['run'], s['progress'], '%' in title, await p.ev("document.title.includes('%')")], ['Run 2', '', False, False])
    await p.choose('#facMethod', 'julia_fbdf')
    s = await p.ev(SETUP)
    p.check('a method that can take minutes is refused there, since it would hold the page', [s['off'], s['note'].startswith('FBDF can run for minutes on this model, and there is nowhere to run it but the page itself.')], [True, True])
    await p.choose('#facMethod', 'ndf')
    await p.tab('table')
    await p.press('#facExportBtn')
    await p.press('#facXlsxBtn')
    name, data = await p.saved()
    await p.tab('compare')
    await p.give('#facCmpFile', await p.file(name, data))
    await p.until('__rows().length > 0')
    rows = await p.ev('__rows()')
    p.check('and an Excel file is read on the page', [[r['name'] for r in rows], {n: rows[0]['cells'][n]['v'] for n in SIX} if rows else {}], [['canister_13g_TEND-0.2'], {n: own[n] for n in SIX}])


# ---------------------------------------------------------------------------------------------------------------------
# The title of the browser's tab: how far what runs has come, and how it ended out of sight
# ---------------------------------------------------------------------------------------------------------------------
TITLE = 'Canister Radiolysis — kvot ab'
# Every title the page is given, in order, and whether it is in sight, which is here the test's to say.
TITLES = """(() => {
  window.__titles = []; window.__away = false; window.__when = [];
  Object.defineProperty(document, 'hidden', { configurable: true, get: () => window.__away });
  const own = Object.getOwnPropertyDescriptor(Document.prototype, 'title');
  Object.defineProperty(document, 'title', { configurable: true, get() { return own.get.call(this); }, set(t) {
    window.__titles.push(t);
    window.__when.push(document.getElementById('facStatus') ? document.getElementById('facStatus').textContent : '');
    own.set.call(this, t);
  } });
})();"""


def shares(titles):
    """How far each title says it has come, in per cent, those before the first that says something else; and the rest."""
    found = [re.fullmatch(r'(\d+) % · ' + re.escape(TITLE), t) for t in titles]
    n = next((k for k, m in enumerate(found) if not m), len(found))
    return [int(m.group(1)) for m in found[:n]], sorted(set(titles[n:]))


async def part_title(p):
    await p.open(first=TITLES)

    async def away(yes):
        await p.ev("window.__away = %s; document.dispatchEvent(new Event('visibilitychange'))" % json.dumps(yes))
        return await p.ev('document.title')

    # --- a run on Charts -------------------------------------------------------------------------------------------------------------------------
    await p.ev('window.__titles.length = window.__when.length = 0')
    said = await p.run()
    s, rest = shares(await p.ev('window.__titles.splice(0)'))
    p.check('while a run is on, the title of the browser\'s tab says how far it has come, and then it is the page\'s own again',
            [said.startswith('Done in '), s[:1], s == sorted(s), len(set(s)) > 1, s[-1] <= 100, rest], [True, [0], True, True, True, [TITLE]])
    p.check('  from the moment the run begins, before there is any word of how far it is', await p.ev("/^(Compiling|Model compiled)/.test(window.__when[0])"), True)
    p.check('  left for another tab, it stays the page\'s own while nothing runs', await away(True), TITLE)
    await p.run()
    s, rest = shares(await p.ev('window.__titles.splice(0)'))
    p.check('  a run that ends while the page is out of sight: the title says so', [s[:1], rest, await p.ev('document.title')], [[0], [f'Done · {TITLE}'], f'Done · {TITLE}'])
    p.check('  until the page is looked at again', await away(False), TITLE)
    await away(True)
    # Stop, as soon as the run is on.
    since = await p.ev("""(() => {
      const at = window.__said.length;
      const watch = setInterval(() => { if (FacsimileUI.state.running) { clearInterval(watch); window.__grey = [...document.querySelectorAll('[data-runs]')].map((b) => b.disabled); document.getElementById('facStop').click(); } }, 2);
      document.getElementById('facRun').click();
      return at;
    })()""")
    said = await p.ended(since)
    p.check('  one that is stopped', [said, await p.ev('document.title')], ['Stopped.', f'Stopped · {TITLE}'])
    p.check('while it ran the other Run buttons of the page were grey, and are not any more', [await p.ev('window.__grey'), await p.ev("[...document.querySelectorAll('[data-runs]')].map((b) => b.disabled)")],
            [[True] * 3, [False] * 3])
    await p.ev("(() => { const b = document.getElementById('facSolverMore'); if (b.getAttribute('aria-expanded') === 'false') b.click(); })()")
    await p.put('#facMaxSteps', '100')
    said = await p.run()
    p.check('  and one that fails', [said.startswith('The run failed: '), await p.ev('document.title')], [True, f'Failed · {TITLE}'])
    p.check('  another run after it has the title again', [(await away(False)), await p.ev("(FacsimileUI.titleProgress('run', 0.426), document.title)")], [TITLE, f'42 % · {TITLE}'])
    p.check('  with a run and Compare\'s at work it says how far the one behind has come, and then the other', await p.ev(
        "[() => FacsimileUI.titleProgress('compare', 0.1), () => FacsimileUI.titleProgress('compare', 0.9), () => FacsimileUI.titleProgress('run', null, 'Done'), () => FacsimileUI.titleProgress('compare', null, 'Done')]"
        ".map((f) => { f(); return document.title; })"), [f'10 % · {TITLE}', f'42 % · {TITLE}', f'90 % · {TITLE}', TITLE])

    # The status line's words for how far it is, of a run that would take minutes: a worker's word of it made up here, for
    # years that no run stays at.
    await p.put('#facMaxSteps', '2000000')
    await p.put('#facHmax', '1e-4')
    since = await p.ev("(() => { const at = window.__said.length; document.getElementById('facRun').click(); return at; })()")
    await p.until("/^Running NDF/.test(document.getElementById('facStatus').textContent)")
    p.check('the status line says how far a run has come, in words that suit the time', await p.ev("""[0.0001, 0.5, 12.345, 999.7, 1234.6].map((years) => {
      const { worker, id } = window.__asked;
      worker.dispatchEvent(new MessageEvent('message', { data: { type: 'progress', id, t: years * 365.25 * 86400, nsteps: 123456, npoints: 9, frac: 0.25, seconds: 12.3 } }));
      return document.getElementById('facStatus').textContent; })"""),
            [f'Running NDF: {t} of 500, 123,456 steps, 12 s' for t in ('52.6 min', '0.5 years', '12.3 years', '1000 years', '1235 years')])
    await p.ev("document.getElementById('facStop').click()")
    await p.ended(since)
    await p.put('#facHmax', '')
    await p.put('#facMaxSteps', '100')

    # --- the runs on Compare -----------------------------------------------------------------------------------------------------------------------
    await p.tab('compare')
    await pick(p, '16a', '12')
    await away(True)
    await p.ev('window.__titles.length = 0')
    rows = await p.compare()
    s, rest = shares(await p.ev('window.__titles.splice(0)'))
    p.check('the runs on Compare: how far all of them together have come', [s[:1], s == sorted(s), len(set(s)) > 2, s[-1:], len(rows)], [[0], True, True, [100], 2])
    p.check('  how many of them failed, where some did', [await p.ev("document.querySelectorAll('#facCmpTable .fac-run-note').length"), rest], [2, [f'2 failed · {TITLE}']])
    await p.put('#facMaxSteps', '2000000')
    # How far a run has come is the time it has reached: 13g at a tight tolerance has steps all along it.
    await p.put('#facRtol', '1e-8')
    await pick(p, '13g', '16a')
    await p.ev('window.__titles.length = 0')
    await p.compare()
    s, rest = shares(await p.ev('window.__titles.splice(0)'))
    p.check('  and Done where none did', [rest, await p.ev('document.title'), await away(False)], [[f'Done · {TITLE}'], f'Done · {TITLE}', TITLE])
    p.check('  a run on its way counts for as much of itself as it has done', [v for v in s if v not in (0, 50, 100)] != [], True)
    await p.put('#facRtol', '1e-5')
    await away(True)
    await p.ev("document.querySelector('[data-on-click=\"fac:cmpClear\"]').click()")
    # Every scenario, by the page's own clock: the title held against what the list says of each run, which it rounds, and
    # with ten of them done ten of those that wait are taken off. A row says how it is before the title is made of it, and a
    # run taken off is out of the title at the next word from another: it is looked at whenever the title has changed.
    await p.ev("""(() => {
      const run = document.getElementById('facCmpRun');
      for (const b of document.querySelectorAll('.fac-scn')) if (b.getAttribute('aria-pressed') !== 'true') b.click();
      window.__apart = { all: [], fewer: [] };
      let last = '', taken = 0, off = null;
      const watch = setInterval(() => {
        const says = __rows().map((r) => r.says);
        const share = says.map((s) => (s === 'waiting' ? 0 : /^running/.test(s) ? Number(/\\d+/.exec(s)[0]) : 100));
        const done = share.filter((v, k) => !/^(waiting|running)/.test(says[k])).length;
        const now = /^(\\d+) %/.exec(document.title);
        if (now && document.title !== last && document.title !== off) {
          off = null;
          window.__apart[taken ? 'fewer' : 'all'].push(Number(now[1]) - share.reduce((a, v) => a + v, 0) / share.length);
        }
        last = document.title;
        if (!taken && done >= 10) {
          for (const r of __rows().filter((x) => x.says === 'waiting').slice(-10)) { document.querySelector(`#facCmpTable tr[data-id="${r.id}"] .fac-run-off button`).click(); taken += 1; }
          off = document.title;
        } else if (taken && done >= 20) { clearInterval(watch); window.__halted = [taken, says.length]; run.click(); }
      }, 4);
      run.click();
    })()""")
    await p.need('!!window.__halted', 'twenty of Compare\'s runs done')
    n = len(await p.ev("[...document.querySelectorAll('.fac-scn')].map((b) => b.dataset.id)"))
    apart = await p.ev('window.__apart')
    p.check('  what the title says is how far each of them is, those that wait at nought and those that are done whole',
            [len(apart['all']) > 3, [v for v in apart['all'] if not -1.6 <= v <= 0.6]], [True, []])
    p.check('  and of those that are left, where some are taken off the list', [await p.ev('window.__halted'), len(apart['fewer']) > 3, [v for v in apart['fewer'] if not -1.6 <= v <= 0.6]], [[10, n - 10], True, []])
    p.check('  and Stopped after Stop', await p.ev('document.title'), f'Stopped · {TITLE}')


# ---------------------------------------------------------------------------------------------------------------------
# Find and Replace in the model text
# ---------------------------------------------------------------------------------------------------------------------
FIND = """(() => {
  const $ = (id) => document.getElementById(id), t = $('facModelText');
  return {
    open: __there('facFind'), expanded: $('facFindToggle').getAttribute('aria-expanded'),
    what: $('facFindWhat').value, count: $('facFindCount').textContent, none: $('facFindWhat').classList.contains('none'),
    grey: ['facFindPrev', 'facFindNext', 'facFindReplace', 'facFindAll'].map((id) => $(id).disabled),
    focus: document.activeElement ? document.activeElement.id : '', sel: [t.selectionStart, t.selectionEnd],
    marks: __marks('fac-find'), at: __marks('fac-find-at'),
  };
})()"""
# The match the search stands at is within what is seen of the box, and the copy under the text is where the text is.
IN_SIGHT = """(() => { const t = document.getElementById('facModelText'), c = document.getElementById('facHighlight');
  const r = __markBox('fac-find-at'), b = t.getBoundingClientRect();
  return [r.top >= b.top && r.bottom <= b.bottom && r.left >= b.left && r.right <= b.right + 1, Math.abs(c.scrollTop - t.scrollTop) < 1]; })()"""


async def in_text(p):
    await p.ev("document.getElementById('facModelText').focus({ preventScroll: true })")


async def undo(p):
    """Undo in the model text by its key, which is the browser's own undo unless the page takes the key."""
    await in_text(p)
    await p.key('z', META, commands=['undo'])


async def redo(p, with_y=False):
    await in_text(p)
    if with_y:
        await p.key('y', CTRL, commands=['redo'])
    else:
        await p.key('z', META | SHIFT, commands=['redo'])


async def inputs(p):
    """How the model text was changed since this was last asked: the kind of an edit the browser typed, '' for one the page set."""
    return await p.ev('window.__inputs.splice(0)')


async def part_find(p):
    await p.open()
    await p.tab('model')
    text = await p.ev(TEXT)
    h = places(text, 'H2O2')
    n = len(h)

    # --- the bar -----------------------------------------------------------------------------------------------------
    await p.press('#facFindToggle')
    f = await p.ev(FIND)
    p.check('Find on the Model tab shows a bar over the text with the keyboard in its box', [f['open'], f['expanded'], f['focus'], f['count'], f['grey']],
            [True, 'true', 'facFindWhat', '', [True] * 4])
    await p.press('#facFindToggle')
    f = await p.ev(FIND)
    p.check('  and pressed again puts it away', [f['open'], f['expanded']], [False, 'false'])
    await select_text(p, *h[4])
    await p.key('f', CTRL)
    f = await p.ev(FIND)
    p.check(f'Ctrl+F with H2O2 selected opens it looking for that: the fifth of {n}, the keyboard in the box',
            [f['open'], f['what'], f['count'], f['focus'], f['sel']], [True, 'H2O2', f'5 of {n}', 'facFindWhat', list(h[4])])
    p.check('  every other place marked on the copy under the text, each where Python finds it', f['marks'], marks_of(text, h[:4] + h[5:]))
    p.check('  and the one the search stands at marked apart', f['at'], marks_of(text, [h[4]]))
    p.check('  the marks have a colour each', await p.ev(r"""(() => {
      const css = [...document.styleSheets].flatMap((s) => { try { return [...s.cssRules]; } catch (e) { return []; } })
        .map((r) => r.cssText).filter((t) => /::highlight\(fac-find(-at)?\)/.test(t));
      return [css.length, css.every((t) => /background/.test(t))]; })()"""), [2, True])
    await p.key('Enter')
    f = await p.ev(FIND)
    p.check('Enter in the box goes to the next: selected in the text, and the mark with it',
            [f['count'], f['sel'], f['at'], len(f['marks']), f['focus']], [f'6 of {n}', list(h[5]), marks_of(text, [h[5]]), n - 1, 'facFindWhat'])
    await p.key('Enter', SHIFT)
    await p.key('Enter', SHIFT)
    f = await p.ev(FIND)
    p.check('Shift+Enter to the one before, twice', [f['count'], f['sel']], [f'4 of {n}', list(h[3])])
    await p.press('#facFindNext')
    a = await p.ev(FIND)
    await p.press('#facFindPrev')
    await p.press('#facFindPrev')
    b = await p.ev(FIND)
    p.check('the arrow buttons do the same', [a['count'], a['sel'], b['count'], b['sel']], [f'5 of {n}', list(h[4]), f'3 of {n}', list(h[2])])
    p.check('  the match is in sight in the box', await p.ev(IN_SIGHT), [True, True])

    # --- from the text -------------------------------------------------------------------------------------------------
    await select_text(p, *h[-1])
    await p.key('F3')
    f = await p.ev(FIND)
    p.check('F3 in the text, the last match selected by hand: on from there, round the end to the first', [f['count'], f['sel'], f['focus']], [f'1 of {n}', list(h[0]), 'facModelText'])
    await p.key('F3', SHIFT)
    f = await p.ev(FIND)
    p.check('Shift+F3: back round the start to the last', [f['count'], f['sel'], await p.ev(IN_SIGHT)], [f'{n} of {n}', list(h[-1]), [True, True]])
    # In the very step, and not a frame later when the browser tells of the scroll.
    p.check('  the copy with the marks moves in the same step as the text', await p.ev("""(() => { const t = document.getElementById('facModelText'), c = document.getElementById('facHighlight');
      const was = t.scrollTop;
      document.getElementById('facFindNext').click();
      return [Math.abs(t.scrollTop - was) > 100, Math.abs(c.scrollTop - t.scrollTop) < 1]; })()"""), [True, True])
    mid = h[10][0] + 1
    await select_text(p, mid, mid)
    await p.key('F3', SHIFT)
    f = await p.ev(FIND)
    p.check('the cursor put inside the eleventh, Shift+F3 goes to the tenth: the one before the cursor', [f['count'], f['sel']], [f'10 of {n}', list(h[9])])
    await p.key('Escape')
    f = await p.ev(FIND)
    p.check('Esc in the text shuts the bar: the marks go, the keyboard stays in the text on the match', [f['open'], f['marks'], f['at'], f['focus'], f['sel']],
            [False, [], [], 'facModelText', list(h[9])])

    # --- as it is typed --------------------------------------------------------------------------------------------------
    start = text.index('\n', len(text) // 2) + 1
    await select_text(p, start, start)
    await p.key('f', CTRL)
    f = await p.ev(FIND)
    first = next(i for i, r in enumerate(h) if r[0] >= start)
    p.check('Ctrl+F with nothing selected keeps what the box held, and looks from the cursor on',
            [f['what'], f['count'], f['sel'], await p.ev("(() => { const b = document.getElementById('facFindWhat'); return [b.selectionStart, b.selectionEnd]; })()")],
            ['H2O2', f'{first + 1} of {n}', list(h[first]), [0, 4]])
    got, want = [], []
    for sofar in ('N', 'NO', 'NO2'):
        await p.typed(sofar[-1])
        f = await p.ev(FIND)
        q = places(text, sofar)
        k = next((i for i, r in enumerate(q) if r[0] >= start), 0)
        got.append([f['what'], f['count'], f['sel']])
        want.append([sofar, f'{k + 1:,} of {len(q):,}', list(q[k])])
    p.check('typed a letter at a time -- N, NO, NO2 -- each is looked for at once, from where the search began', got, want)
    # On past an H2O2: what is then typed is looked for from there.
    q = places(text, 'NO2')
    k = next(i for i, r in enumerate(q) if r[0] >= start)
    on = next(i for i, r in enumerate(q) if i > k and r[0] > h[first][1])
    for _ in range(on - k):
        await p.key('Enter')
    await p.fill('#facFindWhat', 'H2O2')
    p.check('  and after going on, from the match gone to', (await p.ev(FIND))['count'], f'{next((i for i, r in enumerate(h) if r[0] >= q[on][0]), 0) + 1} of {n}')
    await select_text(p, h[4][0], h[5][1])
    await p.key('f', CTRL)
    p.check('a selection over more than a line is not what is looked for', (await p.ev(FIND))['what'], 'H2O2')
    await p.fill('#facFindWhat', 'zzqq')
    f = await p.ev(FIND)
    p.check('what the text has not: None, the box marked, the four buttons grey', [f['count'], f['none'], f['grey'], f['marks'], f['at']], ['None', True, [True] * 4, [], []])
    p.check('  the box\'s edge in another colour than Replace\'s', len(set(await p.ev("['facFindWhat', 'facFindBy'].map((id) => getComputedStyle(document.getElementById(id)).borderTopColor)"))), 2)

    # --- match case, whole words ------------------------------------------------------------------------------------------
    any_, big = places(text, 'water'), places(text, 'Water', case=True)
    await p.fill('#facFindWhat', 'Water')
    f = await p.ev(FIND)
    a = len(f['marks']) + len(f['at'])
    await p.press('#facFindCase')
    f = await p.ev(FIND)
    p.check(f'“match case”: Water at {len(big)} places, and at {len(any_)} without it', [a, sorted(f['marks'] + f['at']) == marks_of(text, big), 0 < len(big) < len(any_)],
            [len(any_), True, True])
    await p.press('#facFindCase')
    o2, o2w = places(text, 'O2'), places(text, 'O2', word=True)
    await p.fill('#facFindWhat', 'O2')
    f = await p.ev(FIND)
    a = len(f['marks']) + len(f['at'])
    await p.press('#facFindWord')
    f = await p.ev(FIND)
    p.check(f'“whole words”: O2 at {len(o2w)} places, and at {len(o2)} without it, H2O2 among them', [a, sorted(f['marks'] + f['at']) == marks_of(text, o2w), 0 < len(o2w) < len(o2)],
            [len(o2), True, True])
    await p.press('#facFindCase')
    await p.reload()
    await in_text(p)
    await p.key('f', CTRL)
    p.check('  how it was asked to look is kept for a later visit', await p.ev("['facFindCase', 'facFindWord'].map((id) => document.getElementById(id).checked)"), [True, True])
    await p.press('#facFindCase')
    await p.press('#facFindWord')

    # --- with the colouring off ---------------------------------------------------------------------------------------------
    await p.fill('#facFindWhat', 'H2O2')
    copy = """(() => { const b = document.getElementById('facCodeBox'), c = document.getElementById('facHighlight'), t = document.getElementById('facModelText');
      return [b.classList.contains('hl'), c.querySelectorAll('code > * span').length > 50, c.textContent.trimEnd() === t.value.trimEnd(), __marks('fac-find').length + __marks('fac-find-at').length]; })()"""
    a = await p.ev(copy)
    await p.press('#facSyntax')
    b = await p.ev(copy)
    p.check('the colouring turned off with the bar open: the copy stays, in one colour, and the marks on it', [a, b], [[True, True, True, n], [True, False, True, n]])
    await p.ev("document.getElementById('facModelText').scrollTop = 420")
    moved = "(() => { const t = document.getElementById('facModelText'), c = document.getElementById('facHighlight'); return t.scrollTop > 100 && Math.abs(c.scrollTop - t.scrollTop) < 1; })()"
    p.check('  and moves with the text when that is moved by hand', await p.until(moved, limit=10), True)
    await p.ev("document.getElementById('facFindWhat').focus()")
    await p.key('Escape')
    p.check('  the bar shut by Esc in its box: the keyboard is in the text, the copy and its marks gone', [
        await p.ev('document.activeElement.id'), await p.settle("[document.getElementById('facCodeBox').classList.contains('hl'), __marks('fac-find').length, getComputedStyle(document.getElementById('facModelText')).color !== 'rgba(0, 0, 0, 0)']", [False, 0, True], limit=10)],
        ['facModelText', [False, 0, True]])
    await p.key('f', CTRL)
    p.check('  and opened again they are back', await p.ev(copy), [True, False, True, n])
    await p.press('#facSyntax')
    p.check('  the colouring on again, the marks are where they were', await p.ev(copy), [True, True, True, n])

    # --- Replace --------------------------------------------------------------------------------------------------------------
    await select_text(p, *h[2])
    await p.key('f', CTRL)
    await p.fill('#facFindBy', 'Perox')
    await inputs(p)
    await p.key('Enter')
    one = text[:h[2][0]] + 'Perox' + text[h[2][1]:]
    f = await p.ev(FIND)
    p.check('Enter in Replace with: the match the search stands at is replaced, that one alone, as if typed, and the search is on the next',
            [await p.ev(TEXT) == one, f['count'], f['sel'], f['focus'], await inputs(p)], [True, f'3 of {n - 1}', [h[3][0] + 1, h[3][1] + 1], 'facFindBy', ['insertText']])
    await p.press('#facFindReplace')
    two = one[:h[3][0] + 1] + 'Perox' + one[h[3][1] + 1:]
    p.check('the Replace button: the next one', [await p.ev(TEXT) == two, (await p.ev(FIND))['count']], [True, f'3 of {n - 2}'])
    await undo(p)
    a = await p.ev(TEXT) == one
    await undo(p)
    f = await p.ev(FIND)
    p.check('the browser\'s own undo takes each back, a step a replacement; the bar counts the text as it is again',
            [a, await p.ev(TEXT) == text, len(f['marks']) + len(f['at'])], [True, True, n])
    await select_text(p, *h[2])
    await p.key('f', CTRL)
    await p.fill('#facFindBy', 'H2O2x')
    for _ in range(2):
        await p.press('#facFindReplace')
    p.check('what is put in is not looked through in its turn, though it has what is looked for', await p.ev(TEXT) == text[:h[2][1]] + 'x' + text[h[2][1]:h[3][1]] + 'x' + text[h[3][1]:], True)
    await undo(p)
    await undo(p)
    await select_text(p, 0, 0)
    await p.press('#facFindReplace')
    f = await p.ev(FIND)
    p.check('Replace with the cursor on no match goes to the next one first, and replaces nothing', [await p.ev(TEXT) == text, f['count'], f['sel']], [True, f'1 of {n}', list(h[0])])

    # --- Replace all -------------------------------------------------------------------------------------------------------------
    await p.fill('#facFindBy', 'Perox')
    await inputs(p)
    await p.press('#facFindAll')
    every = re.sub('H2O2', 'Perox', text, flags=re.I)
    f = await p.ev(FIND)
    p.check(f'Replace all: every one of the {n}, and the bar says how many; the box is not marked as a search that failed',
            [await p.ev(TEXT) == every, f['count'], f['none'], f['grey'], await inputs(p)], [True, f'{n} replaced', False, [True] * 4, ['']])
    p.check('  the status line says it with what it says of the text, and how to take it back',
            f'Replace all: “H2O2” is “Perox” at {n} places. Undo in the model text takes it back.' in await p.compiled(), True)
    await p.fill('#facFindWhat', 'Perox')
    p.check('  until something else is looked for', (await p.ev(FIND))['count'], f'1 of {n}')
    await p.fill('#facFindWhat', 'H2O2')
    await p.keys_seen()
    await undo(p)
    f = await p.ev(FIND)
    p.check('  one undo in the text takes all of them back: the page\'s own step, the key taken', [await p.ev(TEXT) == text, len(f['marks']) + len(f['at']), await p.keys_seen()], [True, n, [['z', True]]])
    p.check('  with the selection as it was, a match, at which the search then stands', [f['sel'], f['count']], [list(h[0]), f'1 of {n}'])
    p.check('  and the status line says so', 'Replace all was taken back. Redo in the model text does it again.' in await p.compiled(), True)
    await redo(p)
    p.check('  redo makes it again, the cursor at the first place', [await p.ev(TEXT) == every, 'Replace all was done again.' in await p.compiled(), await p.ev(SEL)], [True, True, [h[0][0]] * 2])
    await undo(p)
    await p.keys_seen()
    await redo(p, with_y=True)
    p.check('  as Ctrl+Y does, the key the page\'s', [await p.ev(TEXT) == every, await p.keys_seen()], [True, [['y', True]]])
    await select_text(p, 0, 0)
    await p.typed('q')
    await undo(p)
    a = await p.ev(TEXT) == every
    await undo(p)
    p.check('  a letter typed after it is taken back first, by the browser, and Replace all by the next undo', [a, await p.ev(TEXT) == text], [True, True])
    await p.keys_seen()
    await undo(p)
    p.check('  an undo past that is the browser\'s again, and changes nothing here', [await p.ev(TEXT) == text, await p.keys_seen()], [True, [['z', False]]])
    # Undo asked for by other means than its key, as the browser's Edit menu asks: here a key the page does not answer
    # carries the editing command. What was typed before a Replace all is out of undo's reach, as the Help says. (The
    # bar's boxes typed again first: Chrome has one undo for all of a page's fields, and that undo took what was typed
    # in them back.)
    await p.fill('#facFindWhat', 'H2O2')
    await p.fill('#facFindBy', 'Perox')
    await select_text(p, 0, 0)
    await p.typed('q')
    await p.press('#facFindAll')
    a = await p.ev(TEXT) == 'q' + every
    await in_text(p)
    await p.keys_seen()
    await p.key('F13', 0, commands=['undo'])
    b = [await p.ev(TEXT) == 'q' + text, await p.keys_seen()]
    await undo(p)
    p.check('undo asked for as the Edit menu asks is the page\'s step too; a letter typed before Replace all is then out of undo\'s reach',
            [a, b, await p.ev(TEXT) == 'q' + text], [True, [True, [['F13', False]]], True])
    await p.press('#facFindAll')
    a = (await p.ev(FIND))['count']
    await select_text(p, 0, 0)
    await p.typed('q')
    p.check('what the bar says of a Replace all goes when the text is typed in', [a, (await p.ev(FIND))['count']], [f'{n} replaced', 'None'])
    await set_text(p, text)
    await p.fill('#facFindBy', '')
    await p.press('#facFindAll')
    p.check('Replace all with nothing to replace with takes what was found out, and says so',
            [await p.ev(TEXT) == re.sub('H2O2', '', text, flags=re.I), f'Replace all: “H2O2” was taken out at {n} places.' in await p.compiled()], [True, True])
    await undo(p)
    p.check('  and undo gives it back', await p.ev(TEXT) == text, True)

    # --- the text changed under the bar ----------------------------------------------------------------------------------------------
    await p.fill('#facFindWhat', 'H2O2')
    here = text.index('\n', h[5][1]) + 1
    await select_text(p, here, here)
    await p.typed('# H2O2 here too\n')
    f = await p.ev(FIND)
    p.check('a line typed into the text with the bar open: it is looked through again, the cursor left where the typing left it',
            [f['count'], len(f['marks']), f['at'], f['sel'], f['focus']], [f'{n + 1} found', n + 1, [], [here + 16, here + 16], 'facModelText'])
    await undo(p)

    # --- a constant given another name, as the Help says --------------------------------------------------------------------------------
    await p.ev("(() => { document.getElementById('facFindCase').checked || document.getElementById('facFindCase').click(); document.getElementById('facFindWord').checked || document.getElementById('facFindWord').click(); })()")
    await p.fill('#facFindWhat', 'LAMBDA')
    await p.fill('#facFindBy', 'DECAY')
    await p.press('#facFindAll')
    said = await p.compiled()
    p.check('a constant given another name everywhere: the model still compiles', [said.startswith('Model compiled: 64 species, 264 reactions'), 'LAMBDA' in re.sub('#.*', '', await p.ev(TEXT))], [True, False])
    await undo(p)

    # --- few places, a few lines apart: the browser could type them, in a step to each line ------------------------------------------------
    await set_text(p, OWN)
    await p.fill('#facFindWhat', 'K')
    await p.fill('#facFindBy', 'RATE')
    await inputs(p)
    await p.press('#facFindAll')
    how, now = await inputs(p), await p.ev(TEXT)
    await undo(p)
    p.check('Replace all at two places a few lines apart is set by the page too, and one step', [now, how, await p.ev(TEXT)], [OWN.replace('K', 'RATE'), [''], OWN])

    # --- a long line ----------------------------------------------------------------------------------------------------------------------
    await set_text(p, '# zebra ' + 'x ' * 400 + 'zebra\n')
    await p.fill('#facFindWhat', 'zebra')
    got = []
    for _ in range(2):
        got.append([(await p.ev(FIND))['count'], await p.ev(IN_SIGHT), await p.ev("document.getElementById('facModelText').scrollLeft > 0")])
        await p.key('Enter')
    p.check('a match far along a line is brought into sight sideways, and one near its start with the line as it begins', sorted(got), [['1 of 2', [True, True], False], ['2 of 2', [True, True], True]])
    # So many characters into its line that three of the match's own are in sight.
    into = await p.ev("(() => { const t = document.getElementById('facModelText'), left = parseFloat(getComputedStyle(t).paddingLeft); return Math.floor((t.clientWidth - left) / (__markBox('fac-find-at').width / 5)) - 3; })()")
    await set_text(p, '#' + ' ' * (into - 1) + 'zebra-crossing\n')
    await p.fill('#facFindWhat', 'zebra-crossing')
    p.check('  one that begins in sight and ends out of it too', [(await p.ev(FIND))['count'], await p.ev(IN_SIGHT), await p.ev("document.getElementById('facModelText').scrollLeft > 0")], ['1 of 1', [True, True], True])
    await set_text(p, text)

    # --- more places than are marked -----------------------------------------------------------------------------------------------------
    await p.press('#facFindClose')
    f = await p.ev(FIND)
    p.check('the cross at the bar\'s end shuts it, and puts the keyboard in the text', [f['open'], f['expanded'], f['marks'], f['focus']], [False, 'false', [], 'facModelText'])
    many = '# a\n' * 6000
    await set_text(p, many)
    await select_text(p, 0, 0)
    await p.key('f', CTRL)
    await p.fill('#facFindWhat', 'a')
    f = await p.ev(FIND)
    p.check('six thousand places: every one counted, the first five thousand marked and stepped through', [f['count'], len(f['marks']) + len(f['at'])], ['1 of 6,000, the first 5,000 marked', 5000])
    await p.fill('#facFindBy', 'bb')
    await p.press('#facFindAll')
    p.check('  and Replace all replaces all six thousand', [await p.ev(TEXT) == many.replace('a', 'bb'), (await p.ev(FIND))['count']], [True, '6,000 replaced'])
    await p.press('#facFindClose')

    # --- its (i) ----------------------------------------------------------------------------------------------------------------------------
    await set_text(p, text)
    await p.press('#facFindToggle')
    await p.press('[data-info="model:find"]')
    p.check('its (i) says how it goes', [await p.settle("(document.querySelector('.info-panel-title') || {}).textContent", 'Find and replace', limit=10), await p.ev("document.getElementById('facFindCase').checked")],
            ['Find and replace', True])


# ---------------------------------------------------------------------------------------------------------------------
# The case settings, typed into one after another
# ---------------------------------------------------------------------------------------------------------------------
# The setting whose field the keyboard is in, or what else it is in; and what is selected there.
AT = "(() => { const e = document.activeElement; return [e.dataset.setting || e.className, typeof e.value === 'string' ? e.value.slice(e.selectionStart, e.selectionEnd) : null]; })()"
ROWS = "[...document.querySelectorAll('#facSettings [data-setting]')].map((e) => e.dataset.setting)"


async def part_settings(p):
    await p.open()
    text = await p.ev(TEXT)
    names = await p.ev(ROWS)

    def field(name):
        return f'#facSettings [data-setting="{name}"]'

    async def both(*which):
        """What some settings' fields say, and what their lines in the text do."""
        box = await p.ev(TEXT)
        return [await p.ev('%s.map((sel) => document.querySelector(sel).value)' % json.dumps([field(n) for n in which])),
                [re.search(rf'^{n}[ ]*=[ ]*([^#;!\n]*?)[ ]*(?:[#;!].*)?$', box, re.M).group(1) for n in which]]

    async def keys(value):
        for c in value:
            await p.key(c)

    async def over(name, value):
        """A field gone to, all of it selected, and typed over by the keys, without leaving it."""
        await p.ev('(() => { const e = document.querySelector(%s); e.focus(); e.select(); })()' % json.dumps(field(name)))
        await keys(value)

    async def on():
        """Tab, over the (i) of the row, to the next field."""
        for _ in range(3):
            await p.key('Tab')
            if await p.ev('!!document.activeElement.dataset.setting'):
                break

    # --- one after another ----------------------------------------------------------------------------------------------------
    await over('DOSERI', '57')
    await p.key('Tab')
    await p.compiled()
    p.check('a setting typed over and Tab: the keyboard is at the (i) beside it, and still is when the text has been compiled', (await p.ev(AT))[0], 'info-btn')
    await over('DOSERI', '58')
    await on()
    a = await p.ev(AT)
    await p.compiled()
    b = await p.ev(AT)
    await keys('30.5')
    await p.key('Enter')
    await p.compiled()
    p.check('  Tab again, and what the next one has is selected, also when the text has been compiled: what is typed goes in its place',
            [a, b, await both('DOSERI', 'STEELAREA')], [['STEELAREA', '27.8'], ['STEELAREA', '27.8'], [['58', '30.5']] * 2])
    await p.ev('__hold()')
    await over('DOSERI', '62')
    await on()
    await keys('4')
    await p.until('__held.length === 1')
    await p.ev('__let()')
    await p.compiled()
    a = [await p.ev(f'document.querySelector({json.dumps(field("DOSERI"))}).dataset.value'), await both('DOSERI', 'STEELAREA')]
    await keys('1')
    await p.key('Enter')
    await p.compiled()
    p.check('  a field half typed when the text is compiled keeps what it has, and the next key goes after it',
            [a, await both('DOSERI', 'STEELAREA')], [['62', [['62', '4'], ['62', '30.5']]], [['62', '41']] * 2])
    await p.ev('__hold()')
    await p.put(field('DOSERI'), '70')
    first = await p.ev(TEXT)
    await p.until('__held.length === 1')
    await p.put(field('STEELAREA'), '33')
    await p.until('__held.length === 2')
    await p.ev('__let(1)')
    await p.until(f'FacsimileUI.state.compiledText === {json.dumps(first)}')
    a = await both('DOSERI', 'STEELAREA')
    await p.ev('__let()')
    await p.compiled()
    p.check('  two changed before the first is compiled: neither goes back to what it was', [a, await both('DOSERI', 'STEELAREA')], [[['70', '33']] * 2] * 2)
    await over('DOSERI', '57')
    await p.key('Enter')
    await p.compiled()
    await set_text(p, re.sub(r'(?m)^(DOSERI *= *)57', r'\g<1>99', await p.ev(TEXT)))
    p.check('one that Enter has taken is no longer being typed: a line changed in the text shows in it, with the keyboard still there',
            [(await p.ev(AT))[0], await both('DOSERI')], ['DOSERI', [['99']] * 2])

    # --- other settings than before ---------------------------------------------------------------------------------------------
    one_more = text.replace('<SETTINGS>\n', '<SETTINGS>\nNEWONE = 3   # One more of them (kg)\n')
    await over('DOSERI', '4')
    await set_text(p, one_more)
    a = [await p.ev(ROWS) == names, await p.ev(AT), (await both('DOSERI'))[0]]
    await p.press(field('TEND'))
    b = await p.settle(ROWS, ['NEWONE', *names], limit=10)
    await p.compiled()
    p.check('other settings put in the text while one is being typed: their rows come when it is left, with what was typed taken and the keyboard where it went',
            [a, b, await both('DOSERI', 'NEWONE'), (await p.ev(AT))[0]], [[True, ['DOSERI', ''], ['4']], ['NEWONE', *names], [['4', '3']] * 2, 'TEND'])
    await over('TEND', '5')
    await set_text(p, text)
    await keys('00')
    a = await p.ev(ROWS)
    await p.press(field('DOSERI'))
    p.check('  also when what is typed ends as what there was', [a, await p.settle(ROWS, names, limit=10), await p.ev(TEXT) == text], [['NEWONE', *names], names, True])
    await over('DOSERI', '6')
    await set_text(p, one_more)
    await p.key('Tab')
    p.check('  left by Tab, the keyboard is at the (i) it went to, among the new rows', [await p.settle(ROWS, ['NEWONE', *names], limit=10), await p.ev('document.activeElement.dataset.info')],
            [['NEWONE', *names], 'case:DOSERI'])
    await set_text(p, text)
    await p.press(field('DOSERI'))
    await set_text(p, one_more)
    a = [await p.ev(ROWS), (await p.ev(AT))[0]]
    await p.press('#facSettings [data-info="case:NEWONE"]')
    b = await p.ev("document.querySelector('.info-panel').textContent")
    p.check('  with none being typed they are there at once, the keyboard where it was, and the (i) of the new one tells of it',
            [a, 'One more of them' in b, 'NEWONE = 3' in b], [[['NEWONE', *names], 'DOSERI'], True, True])
    await p.put(field('NEWONE'), '3.25')
    await p.compiled()
    a = 'NEWONE = 3.25' in await p.ev("document.querySelector('.info-panel').textContent")
    await set_text(p, text)
    p.check('  what the (i) says follows the line, and is gone with it', [a, await p.ev("!document.querySelector('.info-panel')")], [True, True])
    await set_text(p, text.replace('# Initial dose rate (Gy/h)', '# Dose rate on the first day (Gy/h)'))
    a = await p.ev(f'document.querySelector({json.dumps(field("DOSERI"))}).labels[0].firstChild.data')
    await set_text(p, text.replace('<THERMO>', '<TABLE EXTRA>\n0 1\n1 2\n\n<THERMO>').replace('# Initial dose rate (Gy/h)', '# Dose rate on the first day (Gy/h)'))
    b = await p.ev(f'[...document.querySelector({json.dumps(field("TPROF"))}).options].some((o) => o.value === "EXTRA")')
    p.check('a comment changed in the text is what the row is called, and a table put in it is on the list of tables', [a, b], ['Dose rate on the first day (Gy/h)', True])

    # --- what does not compile, and other ways to write a line ----------------------------------------------------------------------
    await set_text(p, text)
    got = []
    for bad in ('57..2', '57 +', ''):
        await p.put(field('DOSERI'), bad)
        said = await p.compiled()
        got.append([*await both('DOSERI'), said.startswith('The model text does not compile: '), await p.ev(ROWS) == names])
    p.check('a value that does not compile stays as it was typed, in the field and in the text, and the status line says so', got,
            [[[bad], [bad], True, True] for bad in ('57..2', '57 +', '')])
    await set_text(p, re.sub(r'(?m)^(DOSERI *= *)238\.0', r'\g<1>88', text).replace('= TEMP_PWR ', '= TEMP_PWX '))
    a = (await both('DOSERI', 'TPROF'))[0]
    await p.choose(field('TPROF'), 'TEMP_BWR')
    said = await p.compiled()
    p.check('  a text put in that does not compile: the fields say what it says, and what is wrong can be put right there',
            [a, said.startswith('Model compiled'), await both('DOSERI', 'TPROF')], [['88', ''], True, [['88', 'TEMP_BWR']] * 2])
    await set_text(p, text.replace('<SPECIES>', '<SPECIES'))
    await p.reload()
    a = await p.ev("document.getElementById('facSettings').textContent")
    await set_text(p, text)
    p.check('  on a page opened with such a text the panel says that it does not compile, and has the settings when it does', [a, await p.ev(ROWS)],
            ['The model text does not compile; see the Model tab.', names])
    await set_text(p, OWN.replace('K = 0.5\n', 'K = 0.5; Rate constant (per s)\nM = 3 !! no more of it\n'))
    a = await p.ev("[...document.querySelectorAll('#facSettings input')].map((e) => [e.labels[0].firstChild.data, e.value])")
    await p.setting('K', '0.25')
    await p.setting('M', '4')
    p.check('a comment after ; or !!, as FACSIMILE has them, is no part of the value, and stays when that is changed',
            [a, (await p.ev(TEXT)).split('\n')[1:3]], [[['Rate constant (per s)', '0.5'], ['M', '3'], ['TEND', '1e-7']], ['K = 0.25; Rate constant (per s)', 'M = 4 !! no more of it']])


# ---------------------------------------------------------------------------------------------------------------------
# The model text's other aids: the numbers beside the lines, the sections, lines commented out, the keys
# ---------------------------------------------------------------------------------------------------------------------
NUMBERS = """(() => {
  const inner = document.getElementById('facLineNos').firstElementChild, t = document.getElementById('facModelText');
  const seen = inner.getBoundingClientRect(), box = document.getElementById('facLineNos').getBoundingClientRect();
  const lh = parseFloat(getComputedStyle(t).lineHeight), css = getComputedStyle(inner);
  return { text: inner.textContent, bad: [...inner.querySelectorAll('.error')].map((e) => Number(e.textContent)), shown: box.width > 0 && getComputedStyle(document.getElementById('facLineNos')).display !== 'none',
    // How far the numbers have been moved up, and how far the text is scrolled.
    moved: Math.round(new DOMMatrix(css.transform).m42), scrolled: Math.round(t.scrollTop), same: Math.abs(parseFloat(css.lineHeight) - lh) < 0.01, high: lh };
})()"""


async def part_edit(p):
    await p.open()
    await p.tab('model')
    text = await p.ev(TEXT)
    lines = text.split('\n')
    starts = [0]
    for line in lines[:-1]:
        starts.append(starts[-1] + len(line) + 1)

    # --- the numbers beside the lines ----------------------------------------------------------------------------------------
    s = await p.ev(NUMBERS)
    p.check(f'every one of the {len(lines)} lines has its number beside it, in lines as high as the text\'s', [s['shown'], s['text'] == '\n'.join(str(k + 1) for k in range(len(lines))), s['same']], [True, True, True])
    await p.ev("document.getElementById('facModelText').scrollTop = 2345")
    moved = f"(() => {{ const s = {NUMBERS}; return [s.scrolled > 2000, s.moved === -s.scrolled]; }})()"
    p.check('  and they move with the text', await p.settle(moved, [True, True], limit=10), [True, True])
    # The number and the line's text at the same height: the copy under the text has the line as an element.
    p.check('  the number of a line in sight level with it', await p.ev("""(() => {
      const t = document.getElementById('facModelText'), inner = document.getElementById('facLineNos').firstElementChild, lh = parseFloat(getComputedStyle(t).lineHeight);
      const k = Math.ceil(t.scrollTop / lh) + 5, line = document.getElementById('facHighlight').firstElementChild.children[k].getBoundingClientRect();
      const r = document.createRange(), node = inner.firstChild, at = inner.textContent.split('\\n').slice(0, k).join('\\n').length + 1;
      r.setStart(node, at); r.setEnd(node, at + String(k + 1).length);
      const n = r.getBoundingClientRect();
      return [r.toString() === String(k + 1), Math.abs((n.top + n.bottom) / 2 - (line.top + line.bottom) / 2) < 2]; })()"""), [True, True])
    at = next(k for k, line in enumerate(lines) if line.startswith('STEELAREA'))
    await select_text(p, starts[at], starts[at] + len(lines[at]))
    await p.typed('STEELAREA = = 27.8')
    await p.compiled()
    a = await p.ev(NUMBERS)
    await p.ev("document.getElementById('facModelText').blur()")
    b = await p.settle(f'({NUMBERS}).bad', [at + 1], limit=10)
    p.check('a line that does not compile: its number is marked once it is left, and not while it is being written', [a['bad'], b], [[], [at + 1]])
    p.check('  on a ground of its own', await p.ev("(() => { const e = document.querySelector('#facLineNos .error'); return getComputedStyle(e).backgroundColor !== getComputedStyle(e.parentElement).backgroundColor; })()"), True)
    await undo(p)
    await p.compiled()
    p.check('  and put right, no more', [(await p.ev(NUMBERS))['bad'], await p.ev(TEXT) == text], [[], True])
    await p.press('#facLines')
    a, kept = await p.ev(NUMBERS), await p.ev(f'{KEPT}.view.lines')
    await p.reload()
    b = await p.ev(NUMBERS)
    p.check('“line numbers” takes them away, which is kept at once, for later visits too', [a['shown'], kept, b['shown'], await p.ev("document.getElementById('facLines').checked")], [False] * 4)
    await p.ev("document.getElementById('facModelText').scrollTop = 3456")
    await p.frames()
    await p.press('#facLines')
    p.check('  and gives them back, level with the text, scrolled meanwhile', [(await p.ev(NUMBERS))['text'].endswith(str(len(lines))), await p.settle(moved, [True, True], limit=10)], [True, [True, True]])

    # --- the sections -------------------------------------------------------------------------------------------------------------
    heads = [(k, re.match(r'^\s*<([^<>]*)>\s*$', line).group(1).strip()) for k, line in enumerate(lines) if re.match(r'^\s*<[^<>]*>\s*$', line)]
    named, listed = "document.getElementById('facSection').selectedOptions[0].textContent", "[...document.getElementById('facSection').options].filter((o) => !(o.hidden && o.disabled)).map((o) => o.textContent)"
    p.check('Section lists the top of the text and each of its sections', await p.ev(listed), ['top of the text', *[name for _, name in heads]])
    p.check('  on a page just opened the cursor is at the top of the text, and the list says so', [await p.ev(SEL), await p.ev(named)], [[0, 0], 'top of the text'])
    seen = "(() => { const t = document.getElementById('facModelText'), lh = parseFloat(getComputedStyle(t).lineHeight), y = %d * lh - t.scrollTop; return y >= 0 && y < t.clientHeight - lh; })()"
    at = "document.getElementById('facSection').selectedIndex"
    got, want = [], []
    for k in (len(heads), 5, 0, 1):
        await p.ev("document.getElementById('facSection').focus()")
        await p.choose('#facSection', str(k))
        line = heads[k - 1][0] if k else 0
        got.append([line_col(text, (await p.ev(SEL))[0]), await p.ev('document.activeElement.id'), await p.ev(seen % line), await p.ev(named), await p.ev(at)])
        want.append([[line, 0], 'facModelText', True, heads[k - 1][1] if k else 'top of the text', 0])
    p.check('  one chosen puts the cursor on its heading, or at the top, in sight; the list then stands at none of its choices, so that each can be made again', got, want)
    # The browser says nothing of a choice that is made already: by a key it answers itself, as a hand would.
    await p.ev("document.getElementById('facModelText').scrollTop = 4000")
    await p.ev("document.getElementById('facSection').focus()")
    away = await p.ev(seen % heads[0][0])
    await p.key('s')
    p.check('  and so does the one the cursor is in already, with the text scrolled away from it', [heads[0][1], away, await p.settle(seen % heads[0][0], True, limit=10), line_col(text, (await p.ev(SEL))[0]), await p.ev(named)],
            ['SETTINGS', False, True, [heads[0][0], 0], 'SETTINGS'])
    here = starts[heads[3][0]] - 1
    await select_text(p, here, here)
    a = []
    for k in ('ArrowDown', 'ArrowUp'):
        await p.key(k)
        a.append(await p.ev(named))
    p.check('  and it says which one the cursor is in as that is moved', a, [heads[3][1], heads[2][1]])
    await set_text(p, text.replace('<THERMO>', '<TABLE EXTRA>\n0 1\n1 2\n\n<THERMO>'))
    p.check('  a section put in is on the list at once, and the list still says where the cursor is: at the end now',
            ['TABLE EXTRA' in await p.ev(listed), await p.ev(named)], [True, heads[-1][1]])
    a = []
    for other in ('<SETTINGS>\nA = 1\n', '# a text to come\n'):
        await set_text(p, other)
        a.append(await p.ev(listed))
    p.check('  the top is listed where something stands before the first section, or there is none', a, [['SETTINGS'], ['top of the text']])
    await set_text(p, text)

    # --- a setting changed and changed back ------------------------------------------------------------------------------------------
    p.check('what is written in the model\'s own language is not checked for its spelling, nor its quotes and dashes made pretty as Safari does it',
            await p.ev("[...document.querySelectorAll('input[data-setting], #facModelText, #facFindWhat, #facFindBy, #facAtolSpecies, #facCmpValues')].filter((e) => e.spellcheck).map((e) => e.id)"), [])
    columns = []
    for value in ('57', '1.234E2', '238.0'):
        await p.setting('DOSERI', value)
        columns.append(next(l for l in (await p.ev(TEXT)).split('\n') if re.match(r'\s*DOSERI\s*=', l)).index('#'))
    p.check('a setting changed in the panel and changed back: its comment stays in its column all the while, and the text is what it was', [len(set(columns)), await p.ev(TEXT) == text], [1, True])

    # --- lines commented out ----------------------------------------------------------------------------------------------------------
    at = next(k for k in range(60, len(lines) - 3) if all(re.match(r'[A-Za-z]', lines[k + j]) for j in range(3)))
    a, b, c = lines[at:at + 3]

    def with_lines(*three):
        return '\n'.join(lines[:at] + list(three) + lines[at + 3:])

    caret = starts[at] + 3
    await select_text(p, caret, caret)
    await p.keys_seen()
    await p.key('/', CTRL)
    p.check('Ctrl+/ with the cursor on a line puts "# " before it, the cursor staying on its character',
            [await p.ev(TEXT) == with_lines('# ' + a, b, c), await p.ev(SEL), await p.keys_seen()], [True, [caret + 2, caret + 2], [['/', True]]])
    await p.key('/', CTRL)
    p.check('  and again takes it off', [await p.ev(TEXT) == text, await p.ev(SEL)], [True, [caret, caret]])
    blank = starts[next(k for k, line in enumerate(lines) if k > at and not line.strip())]
    await select_text(p, blank, blank)
    await p.key('/', CTRL)
    p.check('  on a line with nothing on it, nothing', [await p.ev(TEXT) == text, await p.ev(SEL)], [True, [blank, blank]])
    await select_text(p, starts[at] + 2, starts[at + 2] + 4)
    await inputs(p)
    await p.key('/', META)
    p.check('the Command key with / on a selection over three lines: all three, and the selection is the three whole',
            [await p.ev(TEXT) == with_lines('# ' + a, '# ' + b, '# ' + c), await p.ev(SEL)], [True, [starts[at], starts[at + 2] + len(c) + 6]])
    await p.keys_seen()
    await undo(p)
    p.check('  typed as if by hand: the browser\'s own undo takes it back in one step', [await p.ev(TEXT) == text, await p.keys_seen()], [True, [['z', False]]])
    # More lines than the browser types in a moment: set by the page, and its own step back.
    k0, k1 = heads[-6][0] + 1, heads[-6][0] + 40
    await select_text(p, starts[k0], starts[k1])
    await inputs(p)
    await p.key('/', CTRL)
    how = await inputs(p)
    want = '\n'.join(lines[:k0] + ['# ' + line if line.strip() else line for line in lines[k0:k1]] + lines[k1:])
    p.check('forty lines at once are set by the page', [await p.ev(TEXT) == want, how], [True, ['']])
    await p.compiled()
    await undo(p)
    p.check('  and taken back in one step as well', [await p.ev(TEXT) == text, 'The edit was taken back.' in await p.compiled()], [True, True])

    # --- the keys ------------------------------------------------------------------------------------------------------------------------
    await p.setting('TEND', '0.01')
    await in_text(p)
    text = await p.ev(TEXT)
    since = await p.ev('window.__said.length')
    await p.keys_seen()
    await p.key('Enter', CTRL)
    said = await p.ended(since)
    p.check('Ctrl+Enter in the model text runs the model, and types no line into it', [said.startswith('Done in '), await p.ev(TEXT) == text, await p.keys_seen()], [True, True, [['Enter', True]]])
    await p.tab('help')
    await p.ev('document.activeElement.blur()')
    since = await p.ev('window.__said.length')
    await p.key('Enter', META)
    p.check('the Command key with Enter, on another tab with the keyboard nowhere, runs it again', (await p.ended(since)).startswith('Done in '), True)

    async def no_run(since):
        """That a key began no run is seen by what comes after one would have: a compile, which the worker answers in turn."""
        await p.ev('FacsimileUI.compile()')
        return await p.ev(f"window.__said.slice({since}).filter((s) => /^(Running|Done)/.test(s)).length")

    since = await p.ev('window.__said.length')
    await p.keys_seen()
    await p.key('Enter', CTRL | ALT)
    p.check('Ctrl with Alt, which is how a keyboard reports AltGr, is not the page\'s', [await p.keys_seen(), await no_run(since)], [[['Enter', False]], 0])
    await p.ev("document.getElementById('facRun').disabled = true")
    await p.key('Enter', CTRL)
    p.check('nor does it run while Run is grey', await no_run(since), 0)
    await p.ev("document.getElementById('facRun').disabled = false")

    await p.setting('TEND', '500')
    await p.setting('DOSERI', '57')
    await p.keys_seen()
    await p.key('s', CTRL)
    name, data = await p.saved()
    p.check('Ctrl+S saves the model text, named after the case it is, on any tab; the browser\'s own Save is not opened',
            [name, data.decode() == await p.ev(TEXT), await p.keys_seen()], ['canister_13g_DOSERI-57.fac', True, [['s', True]]])
    await p.key('s', CTRL | SHIFT)
    p.check('  with Shift as well it is not the page\'s', [await p.keys_seen(), await p.ev('window.__saved.length')], [[['S', False]], 0])
    await p.ev("""(() => {
      const f = document.querySelector('[data-setting="DOSERI"]');
      f.value = '166';
      f.dispatchEvent(new Event('change', { bubbles: true }));
    })()""")
    await p.key('s', CTRL)
    name, data = await p.saved()
    p.check('  as soon as a setting is typed, by its name and with it', [name, 'DOSERI      = 166 ' in data.decode()], ['canister_13g_DOSERI-166.fac', True])
    await p.compiled()

    async def ctrl_f(prepare):
        await p.ev(prepare)
        await p.keys_seen()
        await p.key('f', CTRL)
        got = [(await p.keys_seen())[0][1], await p.ev("!document.getElementById('facFind').hidden"), await p.ev("document.activeElement ? document.activeElement.id : ''")]
        await p.ev("document.getElementById('facFindClose').click()")
        return got

    model = "document.querySelector('.fac-tabs [data-tab=\"model\"]').click();"
    p.check('Ctrl+F in the model text, and on its tab with the keyboard in no field, is the page\'s Find',
            [await ctrl_f(f"{model} document.getElementById('facModelText').focus()"), await ctrl_f(f"{model} document.getElementById('facFindToggle').focus(); document.activeElement.blur()")],
            [[True, True, 'facFindWhat']] * 2)
    p.check('  in another field, and on any other tab, it is the browser\'s',
            [await ctrl_f(f"{model} document.getElementById('facRtol').focus()"), await ctrl_f("document.querySelector('.fac-tabs [data-tab=\"help\"]').click(); document.activeElement.blur()")],
            [[False, False, 'facRtol'], [False, False, '']])
    await p.ev(f"{model} document.getElementById('facModelText').focus()")
    await p.key('f', CTRL)
    await p.keys_seen()
    await p.key('f', CTRL)
    p.check('in Find\'s own box it is let through, so that the browser\'s is never out of reach', [await p.keys_seen(), await p.ev("!document.getElementById('facFind').hidden")], [[['f', False]], True])
    await p.ev("document.getElementById('facFindBy').focus()")
    await p.key('f', CTRL)
    p.check('  from Replace with it goes back to the box looked for', await p.ev('document.activeElement.id'), 'facFindWhat')
    await p.key('Escape')
    await p.keys_seen()
    await p.key('F3')
    p.check('F3 with Find shut is not the page\'s', await p.keys_seen(), [['F3', False]])


# ---------------------------------------------------------------------------------------------------------------------
# The texts that Open and Reset replace, put aside
# ---------------------------------------------------------------------------------------------------------------------
ASIDE = """(() => ({
  shown: __there('facAsideWrap'),
  list: [...document.getElementById('facAside').options].map((o) => o.textContent).slice(1),
  kept: JSON.parse(localStorage.getItem('kvot-facsimile-aside-v1') || '[]').map((x) => x.title),
}))()"""
GONE = """(() => ({ said: __there('facAsideGone') ? document.getElementById('facAsideGone').firstElementChild.textContent : '', at: document.activeElement.id }))()"""


async def part_aside(p):
    await p.open()
    built_in = await p.ev(TEXT)
    await p.ev("document.getElementById('sec-file').open = true")

    async def reset():
        await p.press('[data-on-click="fac:resetModel"]')
        return await p.compiled()

    async def take(name, content):
        """A model opened from a file, by Open…."""
        path = await p.file(name, content)
        await p.press('[data-on-click="fac:loadFile"]')
        await p.give('#facFileInput', path)
        await p.until(f'({TEXT}) === {json.dumps(content)}')
        return await p.compiled()

    said = await reset()
    p.check('the text the page comes with is not put aside', [await p.ev(ASIDE), 'put aside' in said], [{'shown': False, 'list': [], 'kept': []}, False])
    await p.choose('#facPreset', '2a')
    await p.compiled()
    said = await reset()
    p.check('  nor is a scenario as it comes', [(await p.ev(ASIDE))['list'], 'put aside' in said], [[], False])
    await p.choose('#facPreset', '15')
    await p.compiled()
    await p.setting('PCAIR', '0.03')
    await reset()
    a = await p.ev(ASIDE)
    await p.choose('#facAside', '0')
    await p.compiled()
    p.check('one with a setting of one\'s own is, and brought back it is still the scenario it was made from, though others are as near', [a['kept'], await p.ev('FacsimileUI.state.caseName')], [['15 with PCAIR 0.03'], '15 with PCAIR 0.03'])
    await set_text(p, built_in)

    # --- a model edited, and Reset ----------------------------------------------------------------------------------------------
    mine = built_in.replace('GN2S   = 0.69 ', 'GN2S   = 0.70 ')
    await set_text(p, mine)
    await p.put('#facRtol', '1e-7')
    await p.choose('#facMethod', 'ros23')
    said = await reset()
    a = await p.ev(ASIDE)
    p.check('a model edited is put aside by Reset, and the page says so',
            [a['shown'], len(a['list']), bool(re.fullmatch(r'13g, model edited, today \d\d:\d\d', a['list'][0])) if a['list'] else a, a['kept'],
             'The text there was, “13g, model edited”, was put aside: Model file in the panel brings it back.' in said, await p.ev(TEXT) == built_in],
            [True, 1, True, ['13g, model edited'], True, True])
    p.check('  the solver\'s settings are the page\'s own again', await p.ev("[document.getElementById('facRtol').value, document.getElementById('facMethod').value]"), ['1e-8', 'ndf'])
    await p.choose('#facAside', '0')
    said = await p.compiled()
    p.check('“Bring back” gives it back with the solver\'s settings it had; the page\'s own text is not put aside for it',
            [await p.ev(TEXT) == mine, await p.ev("[document.getElementById('facRtol').value, document.getElementById('facMethod').value]"), '“13g, model edited” is back.' in said, await p.ev(ASIDE)],
            [True, ['1e-7', 'ros23'], True, {'shown': False, 'list': [], 'kept': []}])

    # --- a file opened over it ----------------------------------------------------------------------------------------------------
    small = '<SPECIES>\nA\nB\n<INITIAL>\nA = 1\n<REACTIONS>\nA = B, kf = 1\n<SETTINGS>\nTEND = 1\n'
    said = await take('two species.fac', small)
    a = await p.ev(ASIDE)
    p.check('a file opened over it puts it aside as well', [a['kept'], 'was put aside' in said, (await p.ev('FacsimileUI.state.caseName'))], [['13g, model edited'], True, 'two species'])
    await p.choose('#facAside', '0')
    said = await p.compiled()
    a = await p.ev(ASIDE)
    p.check('  brought back, what was there takes its place on the list, by its file\'s name; the solver\'s settings are left',
            [await p.ev(TEXT) == mine, a['kept'], await p.ev("document.getElementById('facRtol').value"), '“13g, model edited” is back.' in said], [True, ['two species'], '1e-7', True])
    await p.reload()
    a = await p.ev(ASIDE)
    p.check('the list is there at a later visit, and so is the text', [a['kept'], len(a['list']), a['shown'], await p.ev(TEXT) == mine], [['two species'], 1, True, True])

    # --- no more than five, the same text once ---------------------------------------------------------------------------------------------
    await p.ev("document.getElementById('sec-file').open = true")
    for k in range(6):
        await take(f'model {k}.fac', small.replace('A = 1', f'A = {k + 2}'))
    a = await p.ev(ASIDE)
    p.check('the last five are kept, the latest first', [a['kept'], len(a['list'])], [[f'model {k}' for k in (4, 3, 2, 1, 0)], 5])
    await take('again.fac', small.replace('A = 1', 'A = 6'))
    await take('more.fac', small.replace('A = 1', 'A = 99'))
    a = await p.ev(ASIDE)
    p.check('  the same text is there once, as it was put aside last', a['kept'], ['again', 'model 5', 'model 3', 'model 2', 'model 1'])

    # --- a browser that keeps less ----------------------------------------------------------------------------------------------------------------
    await p.ev("""(() => { const set = Storage.prototype.setItem;
      Storage.prototype.setItem = function (k, v) { if (k === 'kvot-facsimile-aside-v1' && JSON.parse(v).length > 2) throw new DOMException('full', 'QuotaExceededError'); return set.call(this, k, v); }; })()""")
    await take('last.fac', small.replace('A = 1', 'A = 100'))
    a = await p.ev(ASIDE)
    p.check('where the browser has no room for them all it keeps the latest, and the page has them all for this visit', [a['kept'], len(a['list'])], [['more', 'again'], 5])

    # --- while a run is on -----------------------------------------------------------------------------------------------------------------------------
    await set_text(p, mine)
    await p.choose('#facMethod', 'ndf')
    since = await p.ev('window.__said.length')
    await p.ev("(() => { document.getElementById('facRun').click(); })()")
    await p.until('FacsimileUI.state.running')
    await p.choose('#facAside', '0')
    p.check('one brought back while a run is on: the text is there at once, and the run goes on to its end',
            [await p.ev(TEXT) == small.replace('A = 1', 'A = 99'), (await p.ended(since))[:8]], [True, 'Done in '])
    await p.compiled()
    await p.tab('charts')
    p.check('  the results are of what was run, and the line over them says so', [await p.ev('FacsimileUI.state.ran.name'), await p.settle(f'({STALE}) !== ""', True, limit=20)], ['13g, model edited', True])
    named = await p.ev('FacsimileUI.state.caseName')
    await reset()
    await set_text(p, small)
    p.check('a file\'s name goes with its text: a model written over the page\'s own after a Reset has none', [named, await p.ev('FacsimileUI.state.caseName')], ['more', 'own model'])
    await p.reload()
    await p.ev("localStorage.setItem('kvot-facsimile-aside-v1', JSON.stringify([null, { text: 5, title: 'x', at: 1 }, { text: 'A' }, { text: 'C', title: 'undated' }, { text: 'B', title: 'old', at: 86400000 * 366 }]))")
    await p.reload()
    a = await p.ev("[...document.getElementById('facAside').options].map((o) => o.textContent).slice(1)")
    p.check('what the browser keeps in some other form is passed over, and one of an earlier day has its date', [len(a), bool(re.fullmatch(r'old, 1971-01-0[12] \d\d:\d\d', a[0]))], [1, True])

    # --- forgotten, and had back ----------------------------------------------------------------------------------------------
    nothing = {'shown': False, 'list': [], 'kept': []}
    await p.ev("document.getElementById('sec-file').open = true")
    # A name longer than the list is wide: the list keeps to its place, and the button to its own.
    long = 'a canister with a name of the kind that a study gives its files, the second of three'
    for name, a in ((long, 51), ('two', 52)):
        await take(f'{name}.fac', small.replace('A = 1', f'A = {a}'))
    three = await p.ev(ASIDE)
    row = await p.ev("""(() => { const w = document.getElementById('facAsideWrap'), box = (e) => e.getBoundingClientRect(), side = box(w), list = box(document.getElementById('facAside')), b = box(document.getElementById('facAsideForget'));
      return [w.scrollWidth <= w.clientWidth, list.right <= b.left, b.right <= side.right + 0.5, list.width > 60 && list.width < side.width - b.width, b.height > 0 && b.height < 40]; })()""")
    p.check('“Forget” stands beside the list, both in the width of the panel', [three['kept'], row], [[long, 'own model', 'old'], [True] * 5])
    await p.press('#facAsideForget')
    p.check('  pressed, the browser keeps none of them; the page says how many are gone, and the keyboard is on Undo',
            [await p.ev(ASIDE), await p.ev(GONE)], [nothing, {'said': 'The 3 earlier texts are forgotten.', 'at': 'facAsideUndo'}])
    await p.press('#facAsideUndo')
    p.check('  “Undo” has them back as they were, the keyboard in the list', [await p.ev(ASIDE) == three, await p.ev(GONE)], [True, {'said': '', 'at': 'facAside'}])
    await p.press('#facAsideForget')
    await take('three.fac', small.replace('A = 1', 'A = 53'))
    p.check('  another text put aside is then alone on the list, and there is no more to undo', [(await p.ev(ASIDE))['kept'], (await p.ev(GONE))['said']], [['two'], ''])
    await p.press('#facAsideForget')
    said = (await p.ev(GONE))['said']
    await p.reload()
    p.check('  one is said to be one; at the next visit there is nothing to bring back, and nothing to undo', [said, await p.ev(ASIDE), (await p.ev(GONE))['said']],
            ['The earlier text is forgotten.', nothing, ''])

    # --- and nothing else left of it: what the tabs were set to goes by the names of the model too -------------------------------
    odd = ('<SPECIES>\nODDX\nODDY\n<INITIAL>\nODDX = ODDA\nODDY = 0\n<REACTIONS>\nODDX = ODDY, kf = ODDK\n<OUTPUTS>\nODDO = 2 * ODDX\n'
           '<SETTINGS>\nODDA = 1 # the odd start\nODDK = 1e-3 # the odd rate\nTEND = 1\n')
    kept = """(() => { const s = JSON.parse(localStorage.getItem('kvot-facsimile-v1')), c = s.kept.compare; return [s.view.series, c.setting, Object.keys(c.values), c.quantities, c.chosen, s.kept.reactions.species]; })()"""
    traces = "[...Object.entries({ ...localStorage }), ...Object.entries({ ...sessionStorage })].filter((e) => /odd/i.test(e.join())).map(([k]) => k).sort()"

    async def set_up(setting, values, series, species):
        """A run, one series drawn of it, Compare set to a setting at two values and run, and a species on Reactions."""
        since = await p.ev('window.__said.length')
        await p.press('#facRun')
        await p.ended(since)
        await p.tab('charts')
        await p.fill('#facSeriesFilter', series)
        await p.press(f'#facSeries label:has(input[value="{series}"])')
        await p.tab('compare')
        await p.choose('#facCmpMode', 'setting')
        await p.choose('#facCmpName', setting)
        await p.put('#facCmpValues', values)
        await p.press('#facCmpRun')
        await p.until(COMPARED)
        await p.tab('reactions')
        await p.choose('#facRxnSpecies', species)
        await p.tab('compare')

    await p.press('[data-on-click="fac:resetModel"]')
    await p.compiled()
    await p.setting('TEND', '0.001')
    await p.compiled()
    await set_up('DOSERI', '57, 100', 'O2MOL', 'NH3')
    await p.choose('#facCmpAddQ', '[state] HNO3')
    was = await p.ev(kept)
    await p.ev('FacsimileUI.forgetNames()')
    p.check('what the tabs are set to for the model there is now is not what is forgotten', [was[:3], '[state] HNO3' in was[3], was[4:], await p.ev(kept) == was],
            [[['O2MOL'], 'DOSERI', ['DOSERI']], True, [True, 'NH3'], True])
    # Its text gone from the editor, its run still on show; and Reactions the tab that is open.
    await p.ev("document.getElementById('sec-file').open = true")
    await take('odd.fac', odd)
    await p.tab('reactions')
    await p.press('#facAsideForget')
    p.check('  with its text they are; and Reactions, open, is on the species it starts with', [await p.ev(kept), await p.ev("document.getElementById('facRxnSpecies').value")],
            [[[], '', [], [], False, ''], 'HNO3'])
    await set_up('ODDK', '1e-3, 2e-3', 'ODDO', 'ODDY')
    await p.choose('#facCmpAddQ', '[state] ODDY')
    p.check('  for a model of one\'s own they are kept by the names in it', await p.ev(kept), [['ODDO'], 'ODDK', ['ODDK'], ['ODDO', '[state] ODDY'], True, 'ODDY'])
    await p.press('[data-on-click="fac:resetModel"]')
    await p.compiled()
    p.check('  after Reset they are there still, for when its text is brought back', await p.ev(traces), ['kvot-facsimile-aside-v1', 'kvot-facsimile-v1'])
    await p.press('#facAsideForget')
    p.check('  “Forget” leaves no trace of it in the browser; what was chosen is no longer ticked, nor a column on Compare, open',
            [await p.ev(traces), await p.ev("[...document.querySelectorAll('#facSeries input:checked')].map((i) => i.value)"), await p.ev('Object.keys(__rows()[0].cells)')], [[], [], ['ODDO']])
    await p.reload()
    p.check('  nor is there any at the next visit', await p.ev(traces), [])


# ---------------------------------------------------------------------------------------------------------------------
# The tolerance a scenario comes with: chosen, compared, and at a visit that comes back
# ---------------------------------------------------------------------------------------------------------------------
# The water left after 500 years where the humidity comes to rest at the 60 % under which nothing corrodes, as runs at a
# relative tolerance of 1e-9 have it, in grams. At 1e-5 it can be half of that.
AT_REST = {'10a': 68.69, '13f': 79.12, '13g': 65.94, '13g-fac': 65.94}
TOL = "document.getElementById('facRtol').value"
RESET = '[data-on-click="fac:resetModel"]'
# What each version of the page kept, written over what this one keeps as it goes.
LEAVES = """addEventListener('pagehide', () => { const s = JSON.parse(localStorage.getItem('kvot-facsimile-v1')); (%s)(s);
  localStorage.setItem('kvot-facsimile-v1', JSON.stringify(s)); })"""
EARLIER = "(s) => { delete s.ownRtol; s.solver.rtol = '1e-5'; }"
BEFORE_THAT = "(s) => { ['ownRtol', 'basedOn', 'source', 'view', 'kept'].forEach((k) => delete s[k]); s.solver.rtol = '1e-5'; }"
CAME = '{} now comes with a relative tolerance of 1e-8, and the {} kept in this browser has been changed to it.'


def at_rest(shown):
    """The water as it is shown, and as it should be where it is within 0.2 % of that: another engine's exponential is off
    in its last digit, which this model makes another run of, and at 1e-8 a few in a hundred of those end that far away."""
    return {name: AT_REST[name] if near(float(v), AT_REST[name], 2e-3) else v for name, v in shown.items()}


async def part_settled(p):
    await p.open()
    await p.ev("document.getElementById('sec-file').open = true")
    first = await p.ev(TOL)
    has = {}
    for one in (*AT_REST, '7', '13a', '16a'):
        await p.choose('#facPreset', one)
        await p.compiled()
        has[one] = await p.ev(TOL)
    p.check('a scenario chosen sets the tolerance it comes with, the tightest for the four that rest at their humidity limit', has,
            {'7': '1e-3', '13a': '1e-4', '16a': '1e-5', **dict.fromkeys(AT_REST, '1e-8')})
    await p.press(RESET)
    await p.compiled()
    p.check('  a first visit has that of 13g, the case it opens with, and so has Reset', [first, await p.ev(TOL)], [has['13g']] * 2)
    await p.run()
    p.check('  13g leaves the water that a tighter run leaves', at_rest({'13g': {f[0]: f[4] for f in await p.ev('__figures()')}['H2OTOTAL']}), {'13g': AT_REST['13g']})

    # --- on Compare ------------------------------------------------------------------------------------------------------------
    await p.choose('#facPreset', '13a')
    await p.compiled()
    await p.tab('compare')
    said = []
    for some in (('2a', '13a', '7'), ('13a', *AT_REST)):
        await pick(p, *some)
        said.append((await p.ev(SETUP))['note'].split('by NDF at ')[1])
    p.check('scenarios compared at the tolerance the panel has: one that comes with a tighter is run at its own, and it is said', said,
            ['a relative tolerance of 1e-4.', 'a relative tolerance of 1e-4, or at the scenario’s own where that is tighter.'])
    at = "Object.fromEntries([...document.querySelectorAll('#facCmpTable tbody tr')].map((tr) => [tr.querySelector('.fac-run-name').value, tr.children[2].textContent]))"
    rows = await p.compare()
    p.check('  a column has what each was run at', await p.ev(at), {'13a': '1e-4', **dict.fromkeys(AT_REST, '1e-8')})
    p.check('  and the four leave the water they should', at_rest({r['name']: r['cells']['H2OTOTAL']['v'] for r in rows if r['name'] in AT_REST}), AT_REST)
    await p.put('#facRtol', '1e-6')
    await pick(p, '7', '13g')
    await p.compare()
    p.check('  one that comes with a looser is run at the panel\'s', await p.ev(at), {'7': '1e-6', '13g': '1e-8'})

    # --- a visit that comes back --------------------------------------------------------------------------------------------------
    async def back(change, case='13g', tol='', settings=(), text=None):
        """The page left as is said here, with what an earlier version of it would have kept, and come back to: the tolerance
        it then has, and what it says besides."""
        await p.press(RESET)
        await p.compiled()
        await p.choose('#facPreset', case)
        await p.compiled()
        for name, value in settings:
            await p.setting(name, value)
        if text:
            await set_text(p, text(await p.ev(TEXT)))
            await p.compiled()
        if tol:
            await p.put('#facRtol', tol)
            await p.compiled()
        if change:
            await p.ev(LEAVES % change)
        await p.reload()
        return [await p.ev(TOL), await p.ev('FacsimileUI.state.solver.rtol'), (await p.ev(STATUS)).partition(' Ready to run.')[2].strip()]
    now = lambda tol, said='': [tol, tol, said]
    came = lambda case='13g', was='1e-5': now('1e-8', CAME.format(case, was))
    p.check('a visit that comes back to 13g at the 1e-5 it came with has the 1e-8 it comes with now, and is told', await back(EARLIER), came())
    await p.reload()
    p.check('  once', [await p.ev(TOL), 'comes with' in await p.ev(STATUS)], ['1e-8', False])
    p.check('  as kept by the versions before that, too, and 10a by its own name', [await back(BEFORE_THAT), await back(BEFORE_THAT, case='10a')], [came(), came('10a')])
    p.check('  and with a setting changed', await back(BEFORE_THAT, settings=[('DOSERI', '57')]), came())
    p.check('  after what is said of the model, where that was brought forward as well',
            await back("(s) => { delete s.ownRtol; s.solver.rtol = '1e-5'; s.modelStamp = 'older'; s.textEdited = false; }", settings=[('DOSERI', '57')]),
            now('1e-8', 'The built-in model has been updated; your settings were carried over to it. ' + CAME.format('13g', '1e-5')))
    p.check('a tolerance of the reader\'s own is left: 13g at another', await back("(s) => { delete s.ownRtol; }", tol='1e-6'), now('1e-6'))
    p.check('  a scenario that comes with the same as ever', [await back(EARLIER, case='16a'), await back(BEFORE_THAT, case='16a')], [now('1e-5')] * 2)
    p.check('  or with a looser', await back(EARLIER, case='13a'), now('1e-5'))
    # Five settings from 13a, whose tolerance it has, and three from 13f.
    away = [('DOSERI', '100'), ('PCAIR', '0.2'), ('VOLUME', '2'), ('RHLIM', '0.6'), ('RAMP_ORDER', '1e-8')]
    p.check('  or one that the settings have left for another', await back(None, case='13a', settings=away), now('1e-4'))
    p.check('  a model that has been edited', await back(EARLIER, text=lambda t: t.replace('GN2S   = 0.69 ', 'GN2S   = 0.70 ')), now('1e-5'))
    p.check('  and 1e-5 typed for 13g since', await back(None, tol='1e-5'), now('1e-5'))
    p.check('what the scenario came with is kept, for the next time one changes', [
        await back("(s) => { s.ownRtol = s.solver.rtol = '1e-6'; }"), await back("(s) => { s.ownRtol = '1e-6'; s.solver.rtol = '1e-5'; }")],
            [came(was='1e-6'), now('1e-5')])


# ---------------------------------------------------------------------------------------------------------------------
# A press on what would be drawn anew while it is pressed
# ---------------------------------------------------------------------------------------------------------------------
# The browser makes a click of a press and a release on one and the same element, and Safari's engine wants the button's
# word to be the same text on the page as well. So each press here is let go only when something has happened that has
# the page draw the button anew: a run come in, the field left that was typed in, the text compiled.
# Where the keyboard is on Compare's list: the row, what the control does, and of which column.
KEYED = """(() => { const e = document.activeElement, tr = e.closest('#facCmpTable tr');
  return tr ? [tr.dataset.id || 'head', e.dataset.onClick || e.dataset.onChange, e.dataset.name || ''] : [e.id || e.tagName]; })()"""


async def series(p, n):
    """The first so many scenarios run on Compare, each of them held back until it is let through."""
    await p.ev("document.querySelectorAll('.fac-scn').forEach((b, i) => { if ((i < %d) !== (b.getAttribute('aria-pressed') === 'true')) b.click(); })" % n)
    await p.ev("__hold('run')")
    await p.press('#facCmpRun')
    if await p.until('__held.length > 0') is not True:
        raise RuntimeError(f'the runs were not begun: {await p.ev(SETUP)}, {await p.ev(STATUS)!r}')


async def another(p):
    """One more of them let through, and come in."""
    n = await p.ev("(() => { const n = __answered; __let(1); __hold('run'); return n; })()")
    await p.until(f'__answered > {n}')


async def part_press(p):
    await p.open()
    await p.tab('compare')

    async def one_more():
        await another(p)

    async def rows():
        return await p.ev('__rows()')

    # --- while runs come in --------------------------------------------------------------------------------------------------------
    await series(p, 6)
    await another(p)
    await p.press('#facCmpRun', meanwhile=one_more)
    got = await rows()
    p.check('Stop, and a run comes in before the button is let go: they are stopped, and the two that were made are there',
            [(await p.ev(SETUP))['run'], len(got), [r['says'] for r in got]], ['Run 6', 2, ['', '']])
    await p.ev('__let()')
    await series(p, 6)
    await another(p)
    ids = [r['id'] for r in await rows()]
    await p.press(f'#facCmpTable tr[data-id="{ids[-1]}"] .fac-x', meanwhile=one_more)
    got = await rows()
    p.check('× of a run that waits, and another comes in: the one pressed is off the list, and the other is in it',
            [[r['id'] for r in got], len([r for r in got if not r['says']])], [ids[:-1], 4])
    tick = f'#facCmpTable tr[data-id="{ids[1]}"] .fac-run-tick input'
    await p.press(tick, meanwhile=one_more)
    p.check('the tick of a run, and the last comes in: its line is taken off the charts', [r['drawn'] for r in await rows()], [True, False, True, True, True])
    await p.need(COMPARED, 'the end of the runs')
    await series(p, 12)
    await p.press('#facCmpTable th[data-name="O2MOL"] .fac-sort', meanwhile=one_more)
    p.check('a heading, and a run comes in: the list is in the order of its column',
            await p.ev("[...document.querySelectorAll('#facCmpTable th[aria-sort]')].map((th) => [th.dataset.name, th.getAttribute('aria-sort')])"), [['O2MOL', 'ascending']])

    # --- the keyboard ------------------------------------------------------------------------------------------------------------------
    await p.ev(f'document.querySelector({json.dumps(tick)}).focus()')
    await another(p)
    p.check('the keyboard on a tick stays there when a run comes in', await p.ev(KEYED), [ids[1], 'fac:cmpShow', ''])
    await p.key(' ', half='down')
    await another(p)
    await p.key(' ', half='up')
    # Run has every line drawn again: the tick was there.
    p.check('  and the space bar takes it off, though a run comes in while it is down; the keyboard is there still',
            [[r['id'] for r in await rows() if not r['drawn']], await p.ev(KEYED)], [[ids[1]], [ids[1], 'fac:cmpShow', '']])
    sorts = "[...document.querySelectorAll('#facCmpTable th[aria-sort]')].map((th) => [th.dataset.name, th.getAttribute('aria-sort')])"
    await p.ev("document.querySelector('#facCmpTable th[data-name=\"O2MOL\"] .fac-sort').focus()")
    await p.key(' ', half='down')
    await another(p)
    await p.key(' ', half='up')
    p.check('  on a heading as well', [await p.ev(sorts), await p.ev(KEYED)], [[['O2MOL', 'descending']], ['head', 'fac:cmpSort', 'O2MOL']])
    n = len([r for r in await rows() if r['says']])
    await p.key(' ', half='down')
    await another(p)
    await p.ev('document.activeElement.blur()')
    await p.key(' ', half='up')
    p.check('  let go elsewhere it does nothing, and the list has the run that came in', [await p.settle('__rows().filter((r) => r.says).length', n - 1, limit=20), await p.ev(sorts)], [n - 1, [['O2MOL', 'descending']]])
    await p.ev('__let()')
    await p.need(COMPARED, 'the end of the runs')
    order = [r['id'] for r in await rows()]
    await p.ev(f"document.querySelector('#facCmpTable tr[data-id=\"{order[2]}\"] .fac-x').focus()")
    await p.key(' ')
    a = [[r['id'] for r in await rows()], await p.ev(KEYED)]
    await p.ev(f"document.querySelector('#facCmpTable tr[data-id=\"{order[-1]}\"] .fac-x').focus()")
    await p.key(' ')
    p.check('× by the keyboard: on to the run that took its place, or to the one before where it was the last',
            [a, await p.ev(KEYED)], [[order[:2] + order[3:], [order[3], 'fac:cmpRemove', '']], [order[-2], 'fac:cmpRemove', '']])
    await p.press('#facCmpTable th[data-name="O2MOL"] .fac-sort')

    # --- straight from a name that was typed over ----------------------------------------------------------------------------------------
    ids = [r['id'] for r in await rows()]

    async def named(k, name):
        await p.fill(f'#facCmpTable tr[data-id="{ids[k]}"] .fac-run-name', name)

    was = (await rows())[1]['drawn']
    await named(0, 'first')
    await p.press(f'#facCmpTable tr[data-id="{ids[1]}"] .fac-run-tick input', meanwhile=p.frames)
    got = await rows()
    p.check('a name typed over, and straight from it another run\'s tick: the name is there, and the tick has been worked', [got[0]['name'], got[1]['drawn']], ['first', not was])
    await named(0, 'once more')
    await p.press('#facCmpTable th[data-name=""] .fac-sort', meanwhile=p.frames)
    p.check('  straight from it a heading', ['once more' in [r['name'] for r in await rows()],
                                          await p.ev("[...document.querySelectorAll('#facCmpTable th[aria-sort]')].map((th) => th.dataset.name)")], [True, ['']])
    await p.press('#facCmpTable th[data-name=""] .fac-sort')
    await p.press('#facCmpTable th[data-name=""] .fac-sort')
    await named(0, 'the last')
    await p.press(f'#facCmpTable tr[data-id="{ids[1]}"] .fac-run-name', meanwhile=p.frames)
    await p.frames()
    at = await p.ev(KEYED)
    await p.typed('THIS')
    await p.press(f'#facCmpTable tr[data-id="{ids[2]}"] .fac-x', meanwhile=p.frames)
    got = await rows()
    p.check('  straight from it another name, typed over in turn, and from that a third run\'s ×', [at, got[0]['name'], got[1]['name'].find('THIS') > 0, [r['id'] for r in got]],
            [[ids[1], 'fac:cmpRename', ''], 'the last', True, ids[:2] + ids[3:]])

    # --- all of them cleared away while they come in ----------------------------------------------------------------------------------------
    await p.ev("document.getElementById('facCmpClear').click()")
    await series(p, 6)
    await another(p)
    await p.until("[...document.querySelectorAll('#facCmpCharts .plot')].some((e) => e.data)")
    await p.press('#facCmpClear')
    await p.frames()
    p.check('Clear while they come in, with charts drawn: nothing is left, and nothing went wrong',
            [await rows(), await p.ev("['facCmpEmpty', 'facCmpCharts'].map(__there)"), (await p.ev(SETUP))['run'], p.errors, await p.ev('__told.length')], [[], [True, False], 'Run 6', [], 0])
    await p.ev('__let()')

    # --- Stop, as the last ends by itself -------------------------------------------------------------------------------------------------------
    await p.ev("(() => { const b = document.getElementById('facSolverMore'); if (b.getAttribute('aria-expanded') === 'false') b.click(); })()")
    await p.put('#facMaxSteps', '100')
    await series(p, 1)

    async def the_last():
        await p.ev('__let()')
        await p.until("__rows()[0].says === '' || !/^(waiting|running)/.test(__rows()[0].says)")

    asked = await p.ev("__sent.filter((t) => t === 'run').length")
    await p.press('#facCmpRun', meanwhile=the_last)
    await p.frames()
    p.check('Stop, and the only run ends by itself before the button is let go: it is not begun again',
            [await p.ev("__sent.filter((t) => t === 'run').length") - asked, (await p.ev(SETUP))['run']], [0, 'Run 1'])
    await p.put('#facMaxSteps', '2000000')
    await p.ev("document.getElementById('facCmpClear').click()")
    await p.choose('#facCmpMode', 'tolerance')
    await p.fill('#facCmpTols', '1e-3, 1e-4')
    await p.ev("__hold('run')")
    await p.press('#facCmpRun')
    await p.until('__held.length > 0')
    against = "[...document.getElementById('facCmpRef').selectedOptions].map((o) => o.text)"
    early = await p.ev(against)
    await another(p)

    async def with_a_line():
        # The last of them, and the browser has set the page out anew.
        await p.ev('__let()')
        await p.until("!document.title.includes('%')")
        await p.frames()

    await p.press('#facCmpTable tbody tr:first-child .fac-run-tick input', meanwhile=with_a_line)
    await p.need(COMPARED, 'the end of the runs')
    p.check('a tick held as the last of several tolerances ends: worked, though a line that says how they agree comes over the list then',
            [await p.ev("__there('facCmpVerdict')"), [r['drawn'] for r in await rows()]], [True, [False, True]])
    p.check('  what they are held against is the tightest, and nothing until it has come in', [early, await p.ev(against)], [['nothing'], [(await rows())[1]['name']]])
    await p.choose('#facCmpMode', 'scenarios')
    await p.ev("document.getElementById('facCmpClear').click()")

    # --- what is no press, and a press without an end -------------------------------------------------------------------------------------------
    done = "document.getElementById('facCmpProgress').textContent"

    def sent(kind, sel, touch=False, buttons=0):
        """A script that tells the page of a pointer, for what no mouse of the test's does."""
        return ("(document.querySelector(%s) || document.body).dispatchEvent(new PointerEvent('%s', { bubbles: true, isPrimary: true, button: 0, buttons: %d, pointerType: '%s' }));"
                % (json.dumps(sel), kind, buttons, 'touch' if touch else 'mouse'))

    await series(p, 8)
    await p.ev(sent('pointerdown', '#facCmpMode', buttons=1))
    await another(p)
    p.check('a list that is opened in the set-up is no button held: what is written there goes on', await p.settle(done, '1 of 8 done', limit=20), '1 of 8 done')
    x, y = await p.spot('#facCmpRun')
    await p.mouse('mouseMoved', x, y)
    await p.mouse('mousePressed', x, y, button='left', buttons=1, clickCount=1)
    await another(p)
    await p.frames()
    a = await p.ev(done)
    # Down the page, where there is nothing to press.
    await p.mouse('mouseMoved', x, y + 300, button='left', buttons=1)
    await p.mouse('mouseReleased', x, y + 300, button='left', clickCount=1)
    p.check('Stop held, and let go beside it: the runs go on, and the button\'s line is drawn again then',
            [a, await p.settle(done, '2 of 8 done', limit=20), (await p.ev(SETUP))['run']], ['1 of 8 done', '2 of 8 done', 'Stop'])
    await p.ev(sent('pointerdown', '#facCmpRun', buttons=1))
    await another(p)
    a = await p.ev(done)
    await p.ev(sent('pointermove', 'body'))
    p.check('  let go where the page is not told of it, such as over a menu of the browser\'s: at the mouse\'s next move', [a, await p.settle(done, '3 of 8 done', limit=20)], ['2 of 8 done', '3 of 8 done'])

    # --- a finger, whose click comes a moment after it is lifted --------------------------------------------------------------------------------------
    await p.ev(sent('pointerdown', '#facCmpRun', touch=True, buttons=1))
    await another(p)
    # Asked by a timer that is set after the page's own.
    a = await p.ev('(async () => { %s return new Promise((r) => { setTimeout(() => r(%s)); }); })()' % (sent('pointerup', '#facCmpRun', touch=True), done))
    b = await p.settle(done, '4 of 8 done', limit=20)
    p.check('a finger lifted: the button is not drawn at once, and is where no click comes of it', [a, b], ['3 of 8 done', '4 of 8 done'])
    await p.ev(sent('pointerdown', '#facCmpRun', touch=True, buttons=1))
    await another(p)
    a = await p.ev('(async () => { %s %s return new Promise((r) => { setTimeout(() => r(%s), 700); }); })()'
                   % (sent('pointerup', '#facCmpRun', touch=True), sent('pointerdown', '#facCmpRun', touch=True, buttons=1), done))
    await p.ev(sent('pointercancel', '#facCmpRun', touch=True))
    p.check('  put down again before that, it is a press of its own, and one that turns into scrolling is none', [a, await p.settle(done, '5 of 8 done', limit=20)], ['4 of 8 done', '5 of 8 done'])
    if p.FINGER:
        # What the button says as soon as the page has had the click.
        await p.ev("window.addEventListener('click', () => { window.__after = document.getElementById('facCmpRun').textContent; }, { once: true })")
        x, y = await p.spot('#facCmpRun')
        await p.call('Emulation.setTouchEmulationEnabled', {'enabled': True})
        await p.call('Input.dispatchTouchEvent', {'type': 'touchStart', 'touchPoints': [{'x': x, 'y': y}]})
        await another(p)
        await p.call('Input.dispatchTouchEvent', {'type': 'touchEnd', 'touchPoints': []})
        await p.call('Emulation.setTouchEmulationEnabled', {'enabled': False})
        p.check('  Stop by a finger, and a run comes in before it is lifted: they are stopped with the click', await p.settle('window.__after', 'Run 8', limit=20), 'Run 8')
    else:
        await p.press('#facCmpRun')
    await p.ev('__let()')
    await p.ev("document.getElementById('facCmpClear').click()")

    # --- the text, and what stands under it ----------------------------------------------------------------------------------------------------------
    await p.tab('model')
    text = await p.ev(TEXT)
    wrong = text.replace('<REACTIONS>\n', '<REACTIONS>\nNOSUCH + = = 3\n', 1)
    line = wrong[:wrong.index('NOSUCH')].count('\n') + 1
    await set_text(p, wrong)
    await select_text(p, 0, 0)
    await p.until("!!document.querySelector('#facModelInfo button')")
    await p.press('#facModelInfo button', meanwhile=p.frames)
    p.check('“go to line N”, pressed straight from the text: the cursor is on that line',
            [await p.ev(f"({TEXT}).slice(0, document.getElementById('facModelText').selectionStart).split('\\n').length"), await p.ev('document.activeElement.id')], [line, 'facModelText'])
    more = text.replace('<SETTINGS>\n', '<SETTINGS>\nNEWONE = 3   # One more of them (kg)\n', 1)
    await p.ev("(() => { const t = document.getElementById('facModelText'); t.value = %s; t.dispatchEvent(new Event('input', { bubbles: true })); })()" % json.dumps(more))
    await p.press('[data-info="case:RHLIM"]', meanwhile=p.compiled)
    got = await p.until("!!document.querySelector('[data-setting=\"NEWONE\"]')")
    p.check('a line put into the settings, and an (i) of theirs held until the text has been compiled: it opens, and the new setting has its row',
            [await p.ev("(document.querySelector('.info-panel-title') || {}).textContent"), got], ['Corrosion only above this relative humidity', True])

    # --- the panel the (i)s open --------------------------------------------------------------------------------------------------------------------------
    said = []
    await p.fill('[data-setting="RHLIM"]', '0.5')
    await p.press('.info-panel-more', meanwhile=p.compiled)
    said.append(await p.ev("[__there('pane-help'), __there('pane-model')]"))
    await p.press('[data-info="set:rtol"]')
    await p.fill('#facRtol', '1e-6')
    await p.press('.info-panel-more', meanwhile=p.frames)
    said.append(await p.ev("[__there('pane-help'), !!document.querySelector('.info-panel'), FacsimileUI.state.solver.rtol]"))
    p.check('the link to Help in an open (i), pressed straight from the field that was typed in: a setting\'s, and the solver\'s', said, [[True, False], [True, False, '1e-6']])

    # --- under a line that comes and goes --------------------------------------------------------------------------------------------------------------------
    await set_text(p, text)
    await p.setting('TEND', '0.01')
    await p.tab('charts')
    await p.run()
    # The solver changed has the text compiled again, and the answer has that line drawn too, at a moment of its own: none
    # of them comes here.
    await p.ev("__hold('compile')")
    await p.fill('#facRtol', '1e-5')
    await p.press('.fac-figures h3', meanwhile=p.frames)
    await p.until("__there('facStale')", limit=20)
    p.check('the tolerance typed over, and something pressed: the results are said to be of before', await p.ev("[__there('facStale'), document.getElementById('facStaleText').textContent]"),
            [True, 'These results are of 13g with TEND 0.01, before the solver’s settings were last changed.'])
    await p.put('#facRtol', '1e-6')
    p.check('  typed back, the line is gone', await p.ev("__there('facStale')"), False)
    await p.fill('#facRtol', '1e-5')
    await p.press('#facSeries label:has(input[value="[state] O2"])', meanwhile=p.frames)
    p.check('  and a tick pressed straight from the field is ticked, though that line pushes it down',
            [await p.ev("[...document.querySelectorAll('#facSeries input:checked')].map((i) => i.value)"), await p.until("__there('facStale')", limit=20)], [['[state] O2'], True])
    await p.ev('__let()')

    # --- as the page's own run ends --------------------------------------------------------------------------------------------------------------------------------
    async def the_run_ends():
        since = await p.ev('window.__said.length')
        await p.ev('__let()')
        await p.ended(since)

    async def begun():
        await p.ev("__hold('run')")
        await p.press('#facRun')
        await p.until('__held.length > 0')

    await begun()
    await p.press('#facSeries label:has(input[value="[state] H2"])', meanwhile=the_run_ends)
    a = await p.ev("[...document.querySelectorAll('#facSeries input:checked')].map((i) => i.value)")
    await begun()
    await p.press('#facSeriesChips .fac-chip[data-series="[state] O2"]', meanwhile=the_run_ends)
    b = await p.ev("[...document.querySelectorAll('#facSeries input:checked')].map((i) => i.value)")
    p.check('a series ticked, and one taken off by its name over the list, each held until the run has ended', [sorted(a), b], [['[state] H2', '[state] O2'], ['[state] H2']])

    # --- Reactions, straight from the time the chart starts at ---------------------------------------------------------------------------------------------------------
    await p.tab('reactions')
    await p.need("__there('facRxnResult')", 'what each reaction did')
    await p.choose('#facRxnSpecies', 'OH')
    every = await p.ev("document.getElementById('facRxnEvery').textContent")
    await p.fill('#facRxnXMin', '1e-3')
    await p.press('#facRxnEvery', meanwhile=p.frames)
    a = await p.ev("document.getElementById('facRxnEvery').textContent")
    await p.fill('#facRxnXMin', '1e-2')
    goes = await p.ev("Number(document.querySelector('#facRxnTable button').dataset.line)")
    await p.press('#facRxnTable button', meanwhile=p.frames)
    p.check('Reactions: “all of them” and a line\'s number, each pressed straight from the time typed for the chart',
            [bool(re.fullmatch(r'all \d+ reactions', every)), a, await p.ev("__there('pane-model')"), await p.ev(f"({TEXT}).slice(0, document.getElementById('facModelText').selectionStart).split('\\n').length")],
            [True, 'only the largest', True, goes])




# ---------------------------------------------------------------------------------------------------------------------
# The Help: its sections, its search
# ---------------------------------------------------------------------------------------------------------------------
HELP = """(() => {
  const $ = (id) => document.getElementById(id);
  return {
    said: $('facHelpSaid').textContent, q: $('facHelpFind').value, toc: __there('facHelpToc'), hits: __there('facHelpHits') ? $('facHelpHits').children.length : null,
    reading: [...document.querySelectorAll('#facHelpToc a[aria-current]')].map((a) => a.getAttribute('href').slice(1)),
    hitAt: [...document.querySelectorAll('#facHelpHits a[aria-current]')].map((a) => Number(a.dataset.i)),
    focus: document.activeElement ? document.activeElement.id : '', marks: __markTexts('fac-help-find').length, at: __markTexts('fac-help-at').length, hash: location.hash,
  };
})()"""
HITS = """[...document.querySelectorAll('#facHelpHits a')].map((a) => {
  const snip = a.querySelector('.fac-help-snip');
  return { head: a.classList.contains('head'), path: a.querySelector('.fac-help-path').textContent, href: a.getAttribute('href'),
    snip: snip ? snip.textContent : null, marks: snip ? [...snip.querySelectorAll('mark')].map((m) => m.textContent.toLowerCase()) : null }; })"""
IN_PLACE = """(() => {
  const at = [...CSS.highlights.get('fac-help-at') || []];
  if (!at.length) return null;
  const art = document.getElementById('facHelpText').getBoundingClientRect(), r = __markBox('fac-help-at');
  return [r.top >= art.top && r.bottom <= art.bottom, new Set(at.map((x) => x.startContainer.parentElement.closest('h2, h3, h4, p, li, tr, pre'))).size];
})()"""


async def at_top(p, ident):
    """Whether a heading of the Help is at the top of what is seen of the text; where it is not, how far under it."""
    u = await p.ev("Math.round(document.getElementById('%s').getBoundingClientRect().top - document.getElementById('facHelpText').getBoundingClientRect().top) + 0" % ident)
    return True if isinstance(u, (int, float)) and -1 <= u <= 12 else u


async def reading(p, ident):
    return await p.settle(f'({HELP}).reading', [ident], limit=10)


async def in_list(p, box):
    """The entry marked in a list beside the Help: whether the list is longer than its box, and the entry in sight in it."""
    return await p.ev("""(() => { const box = document.getElementById(%s), a = box.querySelector('[aria-current]'); if (!a) return null;
      const r = a.getBoundingClientRect(), b = box.getBoundingClientRect();
      return [box.scrollHeight > box.clientHeight + 40, r.top >= b.top - 1 && r.bottom <= b.bottom + 1]; })()""" % json.dumps(box))


async def held(p, sel):
    """A link pressed with the Command key held, which is for the browser to follow: whether the page took the press, and
    whether the text stayed where it is. The browser does not follow it: the press is stopped after the page has had it."""
    return await p.ev("""(() => { const art = document.getElementById('facHelpText'), was = art.scrollTop; let took = null;
      window.addEventListener('click', (e) => { took = e.defaultPrevented; e.preventDefault(); }, { once: true });
      document.querySelector(%s).dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, metaKey: true }));
      return [took, art.scrollTop === was]; })()""" % json.dumps(sel))


async def part_help(p):
    await p.open()
    await p.tab('help')
    heads = await p.ev("[...document.querySelectorAll('#facHelpText h3, #facHelpText h4')].map((h) => [h.id, h.textContent.replace(/\\s+/g, ' ').trim(), h.tagName])")
    toc = await p.ev("[...document.querySelectorAll('#facHelpToc a')].map((a) => [a.getAttribute('href').slice(1), a.textContent, a.className === 'lvl3' ? 'H3' : 'H4'])")
    p.check(f'the Help\'s sections are listed beside it, one entry a heading ({len(heads)}), by its words and to its address',
            [len(heads) > 20, toc == heads, len({h[0] for h in heads}) == len(heads), all(h[0].startswith('help-') for h in heads)], [True] * 4)
    p.check('  the list to the left of the text, each moving by itself', await p.ev("""(() => { const s = document.getElementById('facHelpSide').getBoundingClientRect(), art = document.getElementById('facHelpText');
      const a = art.getBoundingClientRect(); return [s.right <= a.left + 1, Math.abs(s.top - a.top) < 2, art.scrollHeight > art.clientHeight + 1000, document.documentElement.scrollHeight <= window.innerHeight + 1]; })()"""), [True] * 4)
    p.check('opened at its top the first section is the one marked as being read', (await p.ev(HELP))['reading'], [heads[0][0]])
    await p.press('#facHelpToc a[href="#help-keys"]')
    p.check('an entry pressed brings its section to the top of the text and is marked as the one being read; the address stays as it is',
            [await reading(p, 'help-keys'), await at_top(p, 'help-keys'), (await p.ev(HELP))['hash']], [['help-keys'], True, ''])
    # The mouse taken off the entry, which looks another way under it.
    await p.point('#facHelpFind')
    p.check('  and is seen to be', await p.ev("""(() => { const look = (e) => { const c = getComputedStyle(e); return c.backgroundColor + c.borderLeftColor; };
      const on = document.querySelector('#facHelpToc a[aria-current]'), others = new Set([...document.querySelectorAll('#facHelpToc a:not([aria-current])')].map(look)); return [others.size, others.has(look(on))]; })()"""), [1, False])
    later = heads[[h[0] for h in heads].index('help-keys') + 3][0]
    await p.ev("(() => { const a = document.getElementById('facHelpText'); a.scrollTop += document.getElementById('%s').getBoundingClientRect().top - a.getBoundingClientRect().top - 4; })()" % later)
    p.check('the text moved by hand: the mark follows', await reading(p, later), [later])
    await p.ev("document.getElementById('facHelpText').scrollTop = 1e7")
    p.check('  at its end the last section is the one marked', await reading(p, heads[-1][0]), [heads[-1][0]])
    p.check('an entry pressed with the Command key held is the browser\'s to open', await held(p, '#facHelpToc a[href="#help-keys"]'), [False, True])

    # --- a window too low for the list of the sections -----------------------------------------------------------------------------
    await p.size(1500, 520)
    went = []
    for top, k in ((0, 0), (1e7, -1), (0, 0)):
        await p.ev(f"document.getElementById('facHelpText').scrollTop = {top}")
        went.append([await reading(p, heads[k][0]), await in_list(p, 'facHelpToc')])
    p.check('in a low window the list moves with the text, down and up: the section marked is in sight in it', went, [[[heads[k][0]], [True, True]] for k in (0, -1, 0)])
    await p.fill('#facHelpFind', 'the')
    # The places counted again here: the headings, paragraphs, list items, rows and listings that have the three letters.
    n = await p.ev("""(() => { const sel = 'h2, h3, h4, p, li, tr, pre';
      return [...document.getElementById('facHelpText').querySelectorAll(sel)].filter((e) => !e.parentElement.closest(sel)
        && (e.tagName === 'TR' ? [...e.cells].map((c) => c.textContent).join(' ') : e.textContent).toLowerCase().includes('the')).length; })()""")
    h = await p.ev(HELP)
    p.check('more places than are listed: all counted, the first hundred there to go to', [n > 100, h['said'], h['hits']], [True, f'{n} places, the first 100 listed.', 100])
    await p.key('Enter', SHIFT)
    p.check('  the last of them gone to is in sight in the list', [(await p.ev(HELP))['hitAt'], await in_list(p, 'facHelpHits')], [[99], [True, True]])
    p.check('  and one pressed with the Command key held is the browser\'s to open', await held(p, '#facHelpHits a:nth-child(3)'), [False, True])
    await p.fill('#facHelpFind', 'and')
    a = [(await p.ev(HELP))['hitAt'], await p.ev("document.getElementById('facHelpHits').scrollTop")]
    await p.key('Enter')
    p.check('something else looked for: the list from its start, none gone to, and Enter goes to the first', [a, (await p.ev(HELP))['hitAt']], [[[], 0], [0]])
    await p.ev("document.getElementById('facHelpText').scrollTop = 1e7")
    await reading(p, heads[-1][0])
    await p.key('Escape')
    p.check('the sections back after a search: the one being read by then is marked, and in sight in the list', [(await p.ev(HELP))['reading'], await in_list(p, 'facHelpToc')], [[heads[-1][0]], [True, True]])
    await p.size(1500, 950)

    # --- the search ------------------------------------------------------------------------------------------------------------
    await p.ev('document.activeElement.blur()')
    await p.keys_seen()
    await p.key('/')
    p.check('/ on the Help tab goes to its search', [(await p.ev(HELP))['focus'], (await p.ev(HELP))['q'], await p.keys_seen()], ['facHelpFind', '', [['/', True]]])
    await p.key('/')
    p.check('  typed in the search itself it is a character like any other', (await p.ev(HELP))['q'], '/')
    await p.fill('#facHelpFind', 'water')
    await p.ev('document.activeElement.blur()')
    await p.key('/')
    p.check('  what was looked for before is all selected, to be typed over', await p.ev("(() => { const f = document.getElementById('facHelpFind'); return [document.activeElement === f, f.selectionStart, f.selectionEnd]; })()"), [True, 0, 5])
    await p.fill('#facHelpFind', '')
    await p.tab('charts')
    await p.ev('document.activeElement.blur()')
    await p.keys_seen()
    await p.key('/')
    p.check('  and on another tab it is the browser\'s', [await p.keys_seen(), (await p.ev(ROW))['on']], [[['/', False]], ['charts']])
    await p.tab('help')
    await p.fill('#facHelpFind', 'tolerance figure')
    h = await p.ev(HELP)
    n = h['hits']
    hits = await p.ev(HITS)
    p.check('two words: the places that have both are listed where the sections were, and counted', [h['toc'], isinstance(n, int) and n > 2, h['said'], h['hitAt']], [False, True, f'{n} places.', []])
    p.check('  each by the section it is in and its words, those found marked', [x for x in hits if not x['path'] or not x['href'].startswith('#help-') or (x['snip'] is None) != x['head']
                                                                               or (x['marks'] is not None and not (x['marks'] and set(x['marks']) <= {'tolerance', 'figure'}))], [])
    texts = await p.ev("__markTexts('fac-help-find').map((t) => t.toLowerCase())")
    p.check('  and the words marked where they stand in the text', [len(texts) >= 2 * n, sorted(set(texts))], [True, ['figure', 'tolerance']])
    p.check('  in a colour, and those of the place gone to in another', await p.ev(r"""(() => {
      const css = [...document.styleSheets].flatMap((s) => { try { return [...s.cssRules]; } catch (e) { return []; } })
        .map((r) => r.cssText).filter((t) => /::highlight\(fac-help-(find|at)\)/.test(t));
      return [css.length, new Set(css.map((t) => (t.match(/background-color:[^;]+/) || [''])[0])).size, css.every((t) => /background-color/.test(t))]; })()"""), [2, 2, True])
    await p.key('Enter')
    h = await p.ev(HELP)
    p.check('Enter goes to the first: marked in the list, its words marked apart in the text and in sight, all in one place', [h['hitAt'], h['focus'], await p.ev(IN_PLACE)], [[0], 'facHelpFind', [True, 1]])
    await p.key('Enter')
    await p.key('Enter')
    a = (await p.ev(HELP))['hitAt']
    await p.key('Enter', SHIFT)
    b = (await p.ev(HELP))['hitAt']
    await p.key('Enter', SHIFT)
    await p.key('Enter', SHIFT)
    c = (await p.ev(HELP))['hitAt']
    await p.key('Enter')
    p.check('  on to the third, back to the second, from the first round to the last, and round again', [a, b, c, (await p.ev(HELP))['hitAt']], [[2], [1], [n - 1], [0]])
    await p.press('#facHelpHits a:nth-child(3)')
    p.check('a place pressed in the list is gone to', [(await p.ev(HELP))['hitAt'], await p.ev(IN_PLACE), (await p.ev(HELP))['hash']], [[2], [True, 1], ''])
    await p.ev("document.getElementById('facHelpFind').focus()")
    await p.key('Escape')
    h = await p.ev(HELP)
    p.check('Esc empties the search: the sections are back and nothing is marked', [h['q'], h['toc'], h['hits'], h['said'], h['marks'], h['at'], h['focus']], ['', True, None, '', 0, 0, 'facHelpFind'])
    says = []
    for q in ('x', 'zzqqzz', 'zzqqzz tolerance', '"relative humidity"'):
        await p.fill('#facHelpFind', q)
        h = await p.ev(HELP)
        says.append([h['said'], h['hits']] if q[0] != '"' else [h['hits'] > 0, sorted(set(await p.ev("__markTexts('fac-help-find').map((t) => t.toLowerCase().replace(/\\s+/g, ' '))")))])
    p.check('one letter, a word it has not, two words not in one place, words between quotes', says,
            [['Two letters or more are looked for.', 0], ['No place in the Help has this.', 0], ['No place in the Help has all of these.', 0], [True, ['relative humidity']]])
    found = []
    for q in ('mol/cm3', 'no₂'):
        await p.fill('#facHelpFind', q)
        found.append(sorted(set(await p.ev("__markTexts('fac-help-find').map((t) => t.toLowerCase())"))))
    p.check('a small digit is a digit, in the box and in the text: mol/cm3 finds mol/cm³, and no₂ finds NO with a 2 set low', found, [['mol/cm³'], ['no2']])
    await p.fill('#facHelpFind', 'keys')
    hits = await p.ev(HITS)
    p.check('a section found by its own name is listed first, by its name alone', [hits[0]['head'], hits[0]['path'].endswith('The keys'), hits[0]['snip']], [True, True, None])
    await p.fill('#facHelpFind', '"Ctrl+S anywhere save"')
    hits = await p.ev(HITS)
    p.check('a table\'s row is a place, read with a blank between its cells', [len(hits), 'Ctrl+S anywhere save the model text' in (hits[0]['snip'] if hits else '')], [1, True])
    # Every key of the table is one that the page answers to: said here so that a key dropped from either is seen.
    p.check('The keys has every key the page answers to', await p.ev("[...document.querySelector('#help-keys ~ table').rows].slice(1).map((r) => r.cells[0].textContent)"),
            ['Ctrl+Enter', 'Ctrl+S', 'Ctrl+F', 'Enter, Shift+Enter', 'F3, Shift+F3', 'Esc', 'Ctrl+/', '← → Home End', '← → Home End, Enter', '/'])
    await p.fill('#facHelpFind', '')

    # --- the (i)s lead here -------------------------------------------------------------------------------------------------------
    await p.press('#facHelpSide .info-btn')
    p.check('the (i) beside the search opens its panel', await p.settle("(document.querySelector('.info-panel-title') || {}).textContent", 'Searching the Help', limit=10), 'Searching the Help')
    await p.press('.info-panel .info-panel-close')
    out = []
    for where, key, section in (('compare', 'cmp:setup', 'help-compare'), ('model', 'pane:model', 'help-model-file'), ('jacobian', 'pane:jacobian', 'help-jacobian')):
        await p.tab(where)
        await p.press(f'[data-info="{key}"]')
        await p.until("!!document.querySelector('.info-panel-more')", limit=10)
        await p.press('.info-panel-more')
        await p.until("!document.getElementById('pane-help').hidden", limit=10)
        if await at_top(p, section) is not True:
            out.append([key, section, await at_top(p, section)])
    p.check('an (i)\'s link to the Help opens it at its section', out, [])
    # Every section an (i) sends its reader to is one the Help has.
    p.check('  every one of them', await p.ev("""(async () => { const lost = [];
      for (const s of document.scripts) { if (!/facsimile\\/js\\/facsimile-ui/.test(s.src)) continue;
        const text = await (await fetch(s.src)).text();
        for (const m of text.matchAll(/'(help-[a-z0-9-]+)'/g)) if (!document.getElementById(m[1])) lost.push(m[1]); }
      return lost; })()"""), [])

    # --- an address ------------------------------------------------------------------------------------------------------------------
    await p.tab('charts')
    await p.goto('#help-events')
    p.check('an address with a section\'s name opens the page there, whichever tab was open last', [(await p.ev(ROW))['on'], await at_top(p, 'help-events'), await reading(p, 'help-events')], [['help'], True, ['help-events']])
    await p.tab('charts')
    await p.ev("location.hash = '#help-units'")
    p.check('  and so does one that changes', [await p.settle(f'({ROW}).on', ['help'], limit=10), await at_top(p, 'help-units')], [['help'], True])
    await p.tab('charts')
    await p.goto('#facStatus')
    p.check('  one that is none of the Help\'s is left alone', (await p.ev(ROW))['on'], ['charts'])
    # The Help has no paragraph in a list item today; one is put there before anything is looked for.
    await p.ev("(() => { const e = document.createElement('ul'); e.innerHTML = '<li><p>A zebra</p> <p>crossing</p></li>'; document.getElementById('facHelpText').append(e); })()")
    await p.tab('help')
    one_place = []
    for q in ('zebra', 'zebra crossing'):
        await p.fill('#facHelpFind', q)
        one_place.append([(await p.ev(HELP))['said'], [x['marks'] for x in await p.ev(HITS)]])
    p.check('a list item with paragraphs of its own is one place, theirs with it', one_place, [['1 place.', [['zebra']]], ['1 place.', [['zebra', 'crossing']]]])
    await p.fill('#facHelpFind', '')

    # --- a narrow window ------------------------------------------------------------------------------------------------------------------
    await p.size(700, 900)
    narrow = """(() => { const $ = (id) => document.getElementById(id), shown = (e) => !e.hidden && e.getClientRects().length > 0;
      const s = $('facHelpSide').getBoundingClientRect(), a = $('facHelpText').getBoundingClientRect();
      return [s.bottom <= a.top + 1, shown($('facHelpTocToggle')), shown($('facHelpToc')), $('facHelpTocToggle').getAttribute('aria-expanded'), a.height > 0.5 * $('pane-help').getBoundingClientRect().height]; })()"""
    p.check('in a narrow window the search is over the text and the sections behind a button', await p.settle(narrow, [True, True, False, 'false', True], limit=10), [True, True, False, 'false', True])
    await p.press('#facHelpTocToggle')
    p.check('  which shows them', (await p.ev(narrow))[1:4], [True, True, 'true'])
    await p.press('#facHelpToc a[href="#help-find"]')
    p.check('  an entry pressed puts them away again and goes to the section', [(await p.ev(narrow))[2:4], await at_top(p, 'help-find')], [[False, 'false'], True])
    await p.fill('#facHelpFind', 'tolerance')
    await p.key('Enter')
    p.check('  what is found is listed over the text, which keeps more than half of the pane, and is gone to', [(await p.ev(narrow))[4], (await p.ev(HELP))['hitAt'], (await p.ev(IN_PLACE) or [None])[0]], [True, [0], True])


# ---------------------------------------------------------------------------------------------------------------------
# Windows narrower than the page was drawn for
# ---------------------------------------------------------------------------------------------------------------------
LAID = """(() => {
  const r = (e) => e.getBoundingClientRect(), side = document.getElementById('facSide'), main = document.querySelector('.fac-main');
  const shown = (e) => !!e && e.getClientRects().length > 0;
  return { stacked: r(side).bottom <= r(main).top + 1, more: shown(document.getElementById('facSideMore')), settings: shown(document.getElementById('facSettings')), solver: shown(document.getElementById('facRtol')),
    preset: shown(document.getElementById('facPreset')), run: shown(document.getElementById('facRun')), status: shown(document.getElementById('facStatus')),
    work: r(main).height / window.innerHeight, open: document.getElementById('facSideMore').getAttribute('aria-expanded'), edge: shown(document.getElementById('facResize')) };
})()"""


async def part_narrow(p):
    await p.open()
    await p.setting('TEND', '0.1')
    await p.run()
    await p.tab('compare')
    await p.compare()
    wide = []
    for width, height in ((1500, 950), (1200, 800), (1000, 800), (861, 800), (860, 1100), (768, 1024), (600, 900), (390, 844), (360, 740), (320, 568)):
        await p.size(width, height, mobile=width < 500)
        for name in TABS:
            await p.ev(f"document.querySelector('.fac-tabs [data-tab=\"{name}\"]').click()")
            # What sticks out of the window, but for what is scrolled within a box of its own; asked for a while, since a
            # chart is drawn to its new width a moment after the window has it.
            got = await p.settle("""(() => { const out = [document.documentElement.scrollWidth, document.body.scrollWidth].map((w) => w - window.innerWidth).filter((d) => d > 0);
              const m = document.querySelector('.fac-main'), s = document.getElementById('facSide'), q = document.querySelector('.fac-pane:not([hidden])');
              for (const e of [m, s, q]) if (e.getBoundingClientRect().right > window.innerWidth + 0.5) out.push(e.id || e.className);
              // Nor is there anything in a tab that is reached only by moving the whole of it sideways.
              for (const e of [q, document.getElementById('facHelpText')]) if (e.scrollWidth > e.clientWidth + 1) out.push([e.id, e.scrollWidth - e.clientWidth]);
              return out; })()""", [], limit=15)
            if got:
                wide.append([width, name, got])
    p.check('ten widths from 1,500 px to a small phone\'s 320, every tab with a run and four runs compared: nothing is wider than the window, nor than its tab', wide, [])
    # Two things that belong side by side, and stand one over the other where the tab has no room for both: the names to
    # choose from and their chart, what made a species and its chart, the Jacobian's map and what is said of it.
    await p.size(1500, 950)
    await p.tab('jacobian')
    long = await p.ev("""(() => { const c = document.getElementById('facJacCanvas').getBoundingClientRect(), s = FacsimileUI.state.compiled.species, k = s.reduce((a, x, i) => (x.length > s[a].length ? i : a), 0);
      return [c.left + (k + 0.5) * c.width / s.length, c.top + (k + 0.5) * c.height / s.length, s[k], document.getElementById('facJacInfo').getBoundingClientRect().left]; })()""")
    await p.mouse('mouseMoved', long[0], long[1])
    p.check('the Jacobian\'s longest names pointed at move nothing that is beside the map', await p.ev(
        "[document.getElementById('facJacHover').textContent.startsWith('row %s (d[%s]/dt), column %s: '), document.getElementById('facJacInfo').getBoundingClientRect().left]" % ((long[2],) * 3)), [True, long[3]])
    laid = []
    for width, height in ((1500, 950), (1000, 800), (861, 800), (390, 844)):
        await p.size(width, height, mobile=width < 500)
        for name, box in (('charts', '.fac-own'), ('reactions', '.fac-rxn'), ('jacobian', '.fac-jac')):
            await p.ev(f"document.querySelector('.fac-tabs [data-tab=\"{name}\"]').click()")
            await p.until(f"__there(document.querySelector('{box}'))", limit=30)
            laid.append([width, name, *await p.ev("""(() => { const [a, b] = [...document.querySelector('%s').children].map((e) => e.getBoundingClientRect()), w = document.querySelector('.fac-pane:not([hidden])').clientWidth;
              return [b.top >= a.bottom - 1 ? 'under' : b.left >= a.right - 1 && Math.abs(b.top - a.top) < 2 ? 'beside' : 'neither', b.width >= Math.min(400, 0.85 * w)]; })()""" % box)])
    p.check('  the names and their chart, what made a species and its chart, the Jacobian and its words: beside each other where the tab has room for both, else one under the other', laid,
            [[w, n, 'beside' if w == 1500 else 'under', True] for w in (1500, 1000, 861, 390) for n in ('charts', 'reactions', 'jacobian')])
    # The map is drawn smaller on a phone: each of its cells is still the one that is told of.
    at = await p.ev("""(() => { const c = document.getElementById('facJacCanvas'), n = FacsimileUI.state.compiled.species.length; c.scrollIntoView({ block: 'center' });
      const r = c.getBoundingClientRect(); return [r.left + (n - 2.5) * r.width / n, r.top + 5.5 * r.height / n, c.width > r.width && r.right <= document.querySelector('.fac-jac').getBoundingClientRect().right + 0.5, FacsimileUI.state.compiled.species[5], FacsimileUI.state.compiled.species[n - 3]]; })()""")
    await p.mouse('mouseMoved', at[0], at[1])
    p.check('  the map as wide as a phone allows, and the cell pointed at is the one named', [at[2], (await p.ev("document.getElementById('facJacHover').textContent")).split(':')[0]], [True, f'row {at[3]} (d[{at[3]}]/dt), column {at[4]}'])

    # --- the Export menus ------------------------------------------------------------------------------------------------------------
    placed = []
    for width, height in ((360, 560), (1000, 420)):
        await p.size(width, height, mobile=width < 500)
        for name, button in (('table', 'facExportBtn'), ('reactions', 'facRxnExportBtn'), ('compare', 'facCmpExportBtn')):
            await p.ev(f"document.querySelector('.fac-tabs [data-tab=\"{name}\"]').click()")
            await p.until(f"!document.getElementById('{button}').disabled")
            await p.press(f'#{button}')
            await p.until(f"document.getElementById(document.getElementById('{button}').getAttribute('popovertarget')).matches(':popover-open')", limit=10)
            await p.frames()
            placed.append([width, name, *await p.ev("""(() => { const b = document.getElementById('%s'), m = document.getElementById(b.getAttribute('popovertarget'));
              const q = b.getBoundingClientRect(), r = m.getBoundingClientRect();
              return [Math.abs(r.top - q.bottom - 4) <= 1 ? 'under' : Math.abs(q.top - r.bottom - 4) <= 1 ? 'over' : 'neither',
                r.left >= 3.5 && r.top >= 3.5 && r.right <= window.innerWidth + 0.5 && r.bottom <= window.innerHeight + 0.5]; })()""" % button)])
            await p.key('Escape')
    p.check('on a small phone and in a low window each Export menu opens under its button, or over it where there is no room under, all of it in the window',
            [[q for q in placed if q[2] == 'neither' or not q[3]], sorted({q[2] for q in placed})], [[], ['over', 'under']])

    await p.size(861, 800)
    s = await p.ev(LAID)
    p.check('at 861 px the panel is beside the work area, all of it there and no Settings button', [s['stacked'], s['more'], s['settings'], s['solver'], s['edge']], [False, False, True, True, True])
    await p.size(390, 844, mobile=True)
    s = await p.ev(LAID)
    p.check('on a phone it is over it: the scenario, the buttons and the status line, and Settings for the rest', [s['stacked'], s['more'], s['settings'], s['solver'], s['preset'], s['run'], s['status'], s['open'], s['edge']],
            [True, True, False, False, True, True, True, 'false', False])
    p.check('  so that the results have more than half of the window', s['work'] > 0.5, True)
    await p.press('#facSideMore')
    s = await p.ev(LAID)
    p.check('  Settings pressed, the rest is there, which is kept at once',
            [s['settings'], s['open'], await p.ev("document.getElementById('facSide').getBoundingClientRect().height <= 0.7 * window.innerHeight + 1"), await p.ev(f'{KEPT}.view.side')], [True, 'true', True, True])
    await p.reload()
    p.check('  and at a later visit, until it is pressed again', (await p.ev(LAID))['open'], 'true')
    await p.press('#facSideMore')
    p.check('  which folds it', [(await p.ev(LAID))[k] for k in ('settings', 'open')], [False, 'false'])

    # --- type a phone does not zoom in on --------------------------------------------------------------------------------------------
    small = []
    await p.press('#facSideMore')
    for name in TABS:
        await p.ev(f"document.querySelector('.fac-tabs [data-tab=\"{name}\"]').click()")
        small += await p.ev("[...document.querySelectorAll('.fac input[type=\"text\"], .fac select, .fac textarea')].filter((e) => e.getClientRects().length && parseFloat(getComputedStyle(e).fontSize) < 16).map((e) => e.id || e.dataset.setting || e.className)")
    p.check('every field is in 16 px type there, at which a phone does not zoom the page in', sorted(set(small)), [])
    await p.press('#facSideMore')
    await p.ev("document.querySelector('.fac-tabs [data-tab=\"model\"]').click()")
    p.check('  the model text, the copy under it and the numbers beside it in one size', len(set(await p.ev(
        "['facModelText', 'facHighlight', 'facLineNos'].map((id) => { const c = getComputedStyle(document.getElementById(id)); return c.fontSize + ' ' + c.lineHeight; })"))), 1)

    # --- a run on it --------------------------------------------------------------------------------------------------------------------------
    await p.ev("document.querySelector('.fac-tabs [data-tab=\"charts\"]').click()")
    said = await p.run()
    p.check('a run on a phone: every line is drawn', [said.startswith('Done in '), await p.ev("['chart1', 'chart2', 'chart3'].map((id) => { const c = __chart(id); return c.drawn === c.lines.length; })")], [True, [True] * 3])
    p.check('  the names under a chart one to a line, or two where they are many, and none cut or running into the next',
            await p.ev(f"['chart1', 'chart2', 'chart3'].map({LEGEND})"), [[True, True, 1], [True, True, 1], [True, True, 2]])


# ---------------------------------------------------------------------------------------------------------------------
PARTS = {'tabs': part_tabs, 'charts': part_charts, 'reactions': part_reactions, 'compare': part_compare, 'series': part_series, 'files': part_files,
         'inline': part_inline, 'title': part_title, 'find': part_find, 'settings': part_settings, 'edit': part_edit, 'aside': part_aside, 'settled': part_settled, 'press': part_press,
         'help': part_help, 'narrow': part_narrow}


async def one(browser, name, room):
    async with room:
        p = Page(browser, name)
        began = time.monotonic()
        try:
            await PARTS[name](p)
        except Exception as e:  # a part that stops is a failure of the part, said, and the others still run
            p.check('the part ran to its end', f'{type(e).__name__}: {e}', True)
        p.check('no error of the page\'s, and nothing on the console', [p.errors, p.console], [[], []])
        p.check('no box of the browser\'s own', p.dialogs, 0)
        await p.close()
        print(f'--- {name} ({time.monotonic() - began:.0f} s) ---\n' + '\n'.join(p.lines) + '\n', flush=True)
        return p


def named():
    """The parts asked for by their names; all of them where none is."""
    asked = sys.argv[1:]
    unknown = [a for a in asked if a not in PARTS]
    if unknown:
        print(f'No such part: {", ".join(unknown)}. The parts are: {", ".join(PARTS)}.')
        sys.exit(2)
    return asked or list(PARTS)


async def side_by_side(browser, names):
    """The parts run, so many at once."""
    room = asyncio.Semaphore(SIDE)
    return await asyncio.gather(*[one(browser, name, room) for name in names])


def verdict(pages):
    """What came of it all; the exit status with it."""
    checks, failed = sum(p.checks for p in pages), [f'{p.name}: {f}' for p in pages for f in p.failures]
    print(f'{checks - len(failed)} of {checks} checks passed')
    if failed:
        print('FAILED: ' + '; '.join(failed))
        sys.exit(1)


async def main():
    names = named()
    version = json.load(urllib.request.urlopen(f'http://127.0.0.1:{CDP}/json/version'))
    async with websockets.connect(version['webSocketDebuggerUrl'], max_size=200 * 1024 * 1024) as ws:
        browser = Browser(ws)
        pump = asyncio.create_task(browser.pump())
        pages = await side_by_side(browser, names)
        pump.cancel()
    verdict(pages)


if __name__ == '__main__':
    asyncio.run(main())
