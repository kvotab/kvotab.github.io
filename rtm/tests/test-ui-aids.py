#!/usr/bin/env python3
"""rtm.html's aids in a real browser: the row of tabs, Find and Replace in the
model text, lines commented out, a name changed everywhere, the keys, a model
in a link, the menus, the window of the examples and the reader's own models, a number of the model on a slider,
what the line under the text says of the word the cursor is on, the texts put
aside, what is chosen on a tab staying chosen while there is no model to
choose from, what one run's times are to a shorter one, a part of a chart
zoomed in on staying as the chart is drawn again, no press lost and
nothing typed into nowhere where the page draws something anew meanwhile,
an answer that comes when something else has been chosen being of what was
asked, what the distances along a column are written in, and what the charts
along it open on.

test-edit.js, test-link.js, test-help-find.js, test-library.js, test-tune.js,
test-view.js and test-words.js prove the rules, which have no page in them.
This proves the wiring, with real keys and a real mouse: that the key pressed
reaches the rule, that what the rule answers is what the text box then holds
and what is marked, and that the browser's own undo takes an edit back in one
step.

Twenty-two parts, each in a tab of its own: tabs, find, edit, keys, links,
small, menus, start, gallery, examples, choices, times, mine, earlier, tune,
view, axes, along, words, press, late, phreeqc.
All of them, or those named:

    python3 rtm/tests/test-ui-aids.py
    python3 rtm/tests/test-ui-aids.py find links

Start the server and the browser as in ../../rb/tests/README.md (on ports 8765
and 9222, or on others named by RTM_HTTP_PORT and RTM_CDP_PORT). Nothing of
the test's reaches the real clipboard or a real file: the page is given
stand-ins for both, and what it hands them is what is read.

Exit status is 0 when every check passes.
"""
import asyncio
import base64
import csv
import io
import json
import os
import re
import sys
import tempfile
import time
import urllib.request
import zlib

import websockets

HTTP = int(os.environ.get('RTM_HTTP_PORT', '8765'))
CDP = int(os.environ.get('RTM_CDP_PORT', '9222'))
URL = f'http://127.0.0.1:{HTTP}/rtm.html'
# Nothing is given a length of time to happen in: the page is asked until the thing is so, at once where it is and
# for LIMIT seconds at the most, ASK seconds between two askings.
LIMIT = float(os.environ.get('RTM_WAIT', '60'))
ASK = 0.05
# To try the waits: the page's own thread slowed so many times (RTM_SLOW), and so many milliseconds added to every
# request (RTM_LAG), in the test's tabs alone.
SLOW = float(os.environ.get('RTM_SLOW', '0'))
LAG = float(os.environ.get('RTM_LAG', '0'))

checks = 0
failures = []


def check(label, got, want=True):
    global checks
    checks += 1
    ok = got == want
    print(f'{"ok  " if ok else "FAIL"}  {label}' + ('' if ok else f': {got!r} (expected {want!r})'))
    if not ok:
        failures.append(label)


# What every document of the test starts with. The clipboard and the save
# dialog are stand-ins that keep what they are handed (window.__clip,
# window.__saved); the older way of copying, document.execCommand('copy'),
# is one too, since it would write to the real clipboard. Every key pressed
# is kept (window.__keys), with whether the page took it.
STANDINS = r"""
(() => {
  window.__clip = { text: null, by: '', calls: 0, old: 0, refuse: false, refuseWrite: false, refuseOld: true };
  window.__saved = [];
  window.__keys = [];
  const no = () => Promise.reject(new DOMException('Write permission denied.', 'NotAllowedError'));
  const C = navigator.clipboard && Object.getPrototypeOf(navigator.clipboard);
  if (C) {
    C.write = async function (items) {
      window.__clip.calls += 1;
      if (window.__clip.refuse || window.__clip.refuseWrite) return no();
      const blob = await items[0].getType('text/plain');
      window.__clip.text = await blob.text();
      window.__clip.by = 'write';
      return undefined;
    };
    C.writeText = async function (t) {
      window.__clip.calls += 1;
      if (window.__clip.refuse) return no();
      window.__clip.text = String(t);
      window.__clip.by = 'writeText';
      return undefined;
    };
    C.readText = async function () { return no(); };
    C.read = async function () { return no(); };
  }
  const exec = Document.prototype.execCommand;
  Document.prototype.execCommand = function (cmd, ...rest) {
    if (String(cmd).toLowerCase() === 'copy' || String(cmd).toLowerCase() === 'cut') {
      window.__clip.old += 1;
      if (window.__clip.refuseOld) return false;
      const a = document.activeElement;
      window.__clip.text = a && typeof a.value === 'string' ? a.value.slice(a.selectionStart, a.selectionEnd) : String(getSelection());
      window.__clip.by = 'execCommand';
      return true;
    }
    return exec.call(this, cmd, ...rest);
  };
  window.showSaveFilePicker = async (o) => ({
    name: o.suggestedName,
    createWritable: async () => ({
      write: async (b) => { window.__saved.push({ name: o.suggestedName, text: await b.text(), blob: b }); },
      close: async () => {},
    }),
  });
  // What a worker answers, kept back while window.__late is a list, and let go when the test says so (window.__let): any
  // worker's, or those alone whose address has window.__lateOf in it. A worker ended meanwhile has nothing more to say.
  // What the workers were asked, in order, is in window.__questions.
  window.__late = null;
  window.__lateOf = '';
  window.__questions = [];
  const Own = window.Worker;
  if (Own) {
    window.Worker = class extends Own {
      constructor(url, ...rest) { super(url, ...rest); this.from = String(url); }
      postMessage(m, ...rest) {
        window.__questions.push({ type: m && m.type, database: m && m.database ? m.database.name : null, rows: m && m.rows ? m.rows.length : null });
        super.postMessage(m, ...rest);
      }
      terminate() { this.ended = true; super.terminate(); }
      get onmessage() { return super.onmessage; }
      set onmessage(f) {
        super.onmessage = f && ((ev) => {
          if (window.__late && ev.data && ev.data.type !== 'progress' && this.from.includes(window.__lateOf)) {
            window.__late.push(() => { if (!this.ended) f.call(this, ev); });
          } else f.call(this, ev);
        });
      }
    };
  }
  window.__let = () => { const all = window.__late || []; window.__late = null; all.forEach((go) => go()); return all.length; };
  // Each key as it goes down, kept as the event itself: whether the page took it is read off the event when the test
  // asks, by which time every handler of the page's has had it.
  window.addEventListener('keydown', (e) => { window.__keys.push(e); }, true);
  // Every line the status line is given, in order: how a run ended is waited for there, so that a line of an earlier
  // run is not taken for this one's.
  window.__said = [];
  document.addEventListener('DOMContentLoaded', () => {
    const line = document.getElementById('rtmStatus');
    if (!line) return;
    new MutationObserver(() => { window.__said.push(line.textContent); })
      .observe(line, { childList: true, characterData: true, subtree: true });
  });
  // How often something was typed into a field, and how often the row of tabs came to rest after moving: what the
  // test waits for after typing, and after a press on a button that moves the row.
  window.__typed = 0;
  document.addEventListener('input', () => { window.__typed += 1; }, true);
  window.__rested = 0;
  document.addEventListener('scrollend', (e) => {
    if (e.target && e.target.classList && e.target.classList.contains('rtm-tabs')) window.__rested += 1;
  }, true);
  // A mark is a StaticRange, which says neither its text nor its place: a live one over the same. One for all of them:
  // Safari's engine goes through every live range of the page for each node taken off it, and ten thousand left over from
  // looking at the marks held a Replace all up for nine minutes there.
  const one = document.createRange(), before = document.createRange();
  window.__live = (s) => {
    one.setStart(s.startContainer, s.startOffset);
    one.setEnd(s.endContainer, s.endOffset);
    return one;
  };
  // What Find and the Help's search mark, as the page has it: each mark's line (the n-th child of the copy under the
  // text), where on the line it starts, and its text.
  window.__marks = (name) => {
    const h = typeof CSS !== 'undefined' && CSS.highlights ? CSS.highlights.get(name) : null;
    if (!h) return [];
    const code = document.getElementById('rtmHighlight').firstElementChild;
    const nth = new Map([...code.children].map((c, i) => [c, i]));
    return [...h].map((r) => {
      let el = r.startContainer;
      while (el && el.parentNode !== code) el = el.parentNode;
      if (!el) return [-1, -1, window.__live(r).toString()];
      before.setStart(el, 0);
      before.setEnd(r.startContainer, r.startOffset);
      return [nth.get(el), before.toString().length, window.__live(r).toString()];
    }).sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  };
  // How each change reached the model text: 'insertText' and the like where the browser typed it, '' where the page set it.
  window.__inputs = [];
  document.addEventListener('input', (e) => { if (e.target && e.target.id === 'rtmText') window.__inputs.push(e.inputType || ''); }, true);
  window.__markTexts = (name) => {
    const h = typeof CSS !== 'undefined' && CSS.highlights ? CSS.highlights.get(name) : null;
    return h ? [...h].map((r) => window.__live(r).toString()) : [];
  };
})();
"""

# The words of the charts as the model writes them, Ca+2 rather than with its charge raised: what the suites compare. It is
# the reader's choice, and test-ui-charts.py is about it.
PLAIN = "try { localStorage.setItem('kvot.rtm.formulas', 'off'); } catch (e) {}"

KEPT_KEYS = ['kvot-rtm-v1', 'kvot.rtm.full', 'kvot-rtm-aside-v1', 'kvot-rtm-opened-v1', 'kvot-rtm-phreeqc-v1',
             'kvot-rtm-compiling-v1']
KEPT_STORES = ['kvot-rtm-models', 'kvot-rtm-history', 'kvot-rtm-databases', 'kvot-rtm-batch']

# key: (the virtual key code, the code, the text it types)
KEYS = {
    'Enter': (13, 'Enter', '\r'), 'Escape': (27, 'Escape', None), 'Tab': (9, 'Tab', None),
    'ArrowLeft': (37, 'ArrowLeft', None), 'ArrowRight': (39, 'ArrowRight', None),
    'ArrowUp': (38, 'ArrowUp', None), 'ArrowDown': (40, 'ArrowDown', None),
    'Home': (36, 'Home', None), 'End': (35, 'End', None), ' ': (32, 'Space', ' '),
    'F2': (113, 'F2', None), 'F3': (114, 'F3', None), 'F8': (119, 'F8', None), 'F13': (124, 'F13', None),
    '/': (191, 'Slash', '/'), 'f': (70, 'KeyF', 'f'), 's': (83, 'KeyS', 's'), 'z': (90, 'KeyZ', 'z'), 'y': (89, 'KeyY', 'y'),
}
ALT, CTRL, META, SHIFT = 1, 2, 4, 8


class Page:
    def __init__(self, bws):
        self.bws = bws
        self.n = 0
        self.pending = {}
        self.sid = None
        self.tid = None
        self.errors = []
        self.console = []
        self.dialogs = 0
        self.given = []  # the scripts put in before its documents

    async def call(self, method, params=None, session=None):
        self.n += 1
        i = self.n
        msg = {'id': i, 'method': method, 'params': params or {}}
        if session:
            msg['sessionId'] = session
        fut = asyncio.get_event_loop().create_future()
        self.pending[i] = fut
        await self.bws.send(json.dumps(msg))
        r = await asyncio.wait_for(fut, 600)
        if method == 'Page.addScriptToEvaluateOnNewDocument':
            self.given.append(r.get('result', {}).get('identifier'))
        return r

    async def pump(self):
        async for raw in self.bws:
            r = json.loads(raw)
            m = r.get('method')
            if m == 'Runtime.exceptionThrown':
                d = r['params']['exceptionDetails']
                self.errors.append(str(d.get('exception', {}).get('description') or d.get('text', ''))[:300])
            elif m == 'Runtime.consoleAPICalled' and r['params'].get('type') in ('error', 'warning', 'assert'):
                self.console.append(' '.join(str(a.get('value', a.get('description', ''))) for a in r['params'].get('args', []))[:300])
            elif m == 'Page.javascriptDialogOpening':
                # A box of the browser's own: counted, and answered so that the run goes on.
                self.dialogs += 1
                asyncio.create_task(self.call('Page.handleJavaScriptDialog', {'accept': False}, session=r.get('sessionId')))
            if 'id' in r and r['id'] in self.pending and not self.pending[r['id']].done():
                self.pending[r['id']].set_result(r)

    async def ev(self, expr):
        r = await self.call('Runtime.evaluate',
                            {'expression': expr, 'returnByValue': True, 'awaitPromise': True},
                            session=self.sid)
        res = r.get('result', {})
        if 'exceptionDetails' in res:
            return 'EXCEPTION: ' + str(res['exceptionDetails'].get('exception', {}).get('description', ''))[:300]
        return res.get('result', {}).get('value')


async def let_out(page, expr):
    """Where a saved file is waited for: one that was longer in the making than the press that asked for it counts asks for
    another, in the window Ready to save, as it does on a slow computer. It is given."""
    if 'window.__saved' in expr and await page.ev("(() => { const d = document.getElementById('rtmSaveReady'); return !!d && d.open; })()") is True:
        await press(page, '#rtmSaveReadyGo')


async def until(page, expr, limit=None):
    """The page asked until the expression is true: at once where it is, for LIMIT seconds at the most. True, or
    what the expression gave last."""
    end = time.monotonic() + (LIMIT if limit is None else limit)
    while True:
        got = await page.ev(expr)
        if got is True or time.monotonic() >= end:
            return got
        await let_out(page, expr)
        await asyncio.sleep(ASK)


async def settle(page, expr, want, limit=None):
    """The page asked until the expression gives what is wanted. What it gave last, for a check to judge."""
    end = time.monotonic() + (LIMIT if limit is None else limit)
    while True:
        got = await page.ev(expr)
        if got == want or time.monotonic() >= end:
            return got
        await let_out(page, expr)
        await asyncio.sleep(ASK)


async def when(page, expr, limit=None, **want):
    """The page asked until what the expression gives, an object, has each part named as it is wanted: equal to a
    value, or such that a function says it will do. What the expression gave last, for a check to judge."""
    end = time.monotonic() + (LIMIT if limit is None else limit)
    while True:
        got = await page.ev(expr)
        if isinstance(got, dict) and all(w(got.get(k)) if callable(w) else got.get(k) == w for k, w in want.items()):
            return got
        if time.monotonic() >= end:
            return got
        await asyncio.sleep(ASK)


async def need(page, expr, what, limit=None):
    """What a part cannot go on without, waited for; the part stops, saying what never came, where it does not come."""
    got = await until(page, expr, limit)
    if got is not True:
        raise RuntimeError(f'{what} never came ({got!r}); the status line says {await page.ev(STATUS)!r}')


async def frames(page, n=2):
    """Frames of the page drawn: what the page puts off to its next frame has then been done."""
    await page.ev("new Promise((r) => { let n = %d; const f = () => (n-- > 0 ? requestAnimationFrame(f) : r(true)); f(); })" % n)


# The page has compiled the text that is in the box, or found that it does not compile: it notes which text its last
# compile was of, when all that follows from the answer is on the page.
COMPILED = ("typeof RtmUI !== 'undefined' && !!document.getElementById('rtmText')"
            " && RtmUI.state.compiledText === document.getElementById('rtmText').value")


async def compiled(page, limit=None):
    """The compile of the text now in the box waited for; what the status line says then."""
    await until(page, COMPILED, limit)
    return await page.ev("document.getElementById('rtmStatus') ? document.getElementById('rtmStatus').textContent : ''")


async def said_since(page, since, limit=None):
    """How a run ended: the first line the status line was given, from its `since`-th on, that says so. None where no
    run ended."""
    expr = "window.__said.slice(%d).find((s) => /^(Done|Stopped|The run failed)/.test(s)) || null" % since
    end = time.monotonic() + (LIMIT if limit is None else limit)
    while True:
        got = await page.ev(expr)
        if isinstance(got, str) and not got.startswith('EXCEPTION') or time.monotonic() >= end:
            return got if isinstance(got, str) else None
        await asyncio.sleep(ASK)


async def run(page):
    """Run pressed, and the run waited for to its end: what the status line said of how it ended."""
    since = await page.ev('window.__said.length')
    await press(page, '#rtmRun')
    return await said_since(page, since) or ''


async def size(page, width, height, mobile=False):
    await page.call('Emulation.setDeviceMetricsOverride',
                    {'width': width, 'height': height, 'deviceScaleFactor': 1, 'mobile': mobile}, session=page.sid)
    await page.call('Emulation.setTouchEmulationEnabled', {'enabled': mobile}, session=page.sid)
    # The window is that wide to the page, and the page has been drawn at it: what watches a size has been told.
    await until(page, f'window.innerWidth === {width}', limit=10)
    await frames(page)


WHOLE = "document.readyState === 'complete' && typeof RtmUI !== 'undefined' && !!RtmUI.findRefresh && " + COMPILED


async def goto(page, frag=''):
    """The page loaded afresh at an address, and waited for until it has compiled its text. By way of about:blank: an
    address that differs from the one shown only after its # loads nothing."""
    for again in (False, True):
        await page.call('Page.navigate', {'url': 'about:blank'}, session=page.sid)
        await settle(page, 'location.href', 'about:blank')
        await page.call('Page.navigate', {'url': URL + frag}, session=page.sid)
        got = await until(page, WHOLE, limit=None if again else min(LIMIT, 30))
        if got is True:
            return
        # A file that did not arrive leaves the page without a part of itself: once more, and said.
        if not again:
            print(f'      (the page did not come up whole: {str(got)[:80]!r}; loaded once more)')


async def open_page(page, width=1500, height=950, frag='', mobile=False):
    """A tab of its own, with nothing kept from an earlier visit, the page loaded in it."""
    page.tid = (await page.call('Target.createTarget', {'url': 'about:blank'}))['result']['targetId']
    page.sid = (await page.call('Target.attachToTarget', {'targetId': page.tid, 'flatten': True}))['result']['sessionId']
    for m in ('Runtime.enable', 'Page.enable', 'Network.enable'):
        await page.call(m, session=page.sid)
    # Network.enable first: without it the cache is not turned off, and a file changed since the browser last read
    # it is served as it was.
    await page.call('Network.setCacheDisabled', {'cacheDisabled': True}, session=page.sid)
    await page.call('Emulation.setFocusEmulationEnabled', {'enabled': True}, session=page.sid)
    if SLOW > 1:
        await page.call('Emulation.setCPUThrottlingRate', {'rate': SLOW}, session=page.sid)
    if LAG > 0:
        await page.call('Network.emulateNetworkConditions',
                        {'offline': False, 'latency': LAG, 'downloadThroughput': -1, 'uploadThroughput': -1}, session=page.sid)
    await size(page, width, height, mobile)
    await page.call('Page.addScriptToEvaluateOnNewDocument', {'source': STANDINS + PLAIN}, session=page.sid)
    await forget(page, KEPT_KEYS, KEPT_STORES)
    await goto(page, frag)


async def forget(page, keys=(), stores=()):
    """What the browser has kept taken from it, from a file of the same origin that runs no script: the page is left for it."""
    await page.call('Page.navigate', {'url': f'http://127.0.0.1:{HTTP}/rtm/css/rtm.css'}, session=page.sid)
    await settle(page, "location.pathname.endsWith('rtm.css') && document.readyState", 'complete')
    await page.ev('for (const k of %s) localStorage.removeItem(k)' % json.dumps(list(keys)))
    await page.ev("Promise.all(%s.map((n) => new Promise((r) => { const q = indexedDB.deleteDatabase(n);"
                  " q.onsuccess = q.onerror = () => r(true); })))" % json.dumps(list(stores)))


async def close_page(page):
    if page.tid:
        try:
            # Left before it is closed: a page writes down its text as it goes, and in a tab that is only told to
            # close it may do so when the next part has already taken away what was kept.
            await page.call('Page.navigate', {'url': 'about:blank'}, session=page.sid)
            await settle(page, 'location.href', 'about:blank')
            # A Firefox gives what was put in before the documents of one tab to those of every later one too: a key
            # pressed in the tenth part was then ten keys to it.
            for script in page.given:
                await page.call('Page.removeScriptToEvaluateOnNewDocument', {'identifier': script}, session=page.sid)
            page.given = []
            await page.call('Target.closeTarget', {'targetId': page.tid})
        except Exception:
            pass
    page.tid = None
    page.sid = None


async def spot_of(page, sel):
    """The middle of an element, which is waited for until it is there, stands still and is what a press at that point
    reaches: whatever lies on top of it is otherwise what is hit. None, and said, where there is nothing to press."""
    spot = ("(() => { const e = document.querySelector(%s); if (!e) return null; e.scrollIntoView({ block: 'nearest', inline: 'nearest' });"
            " const r = e.getBoundingClientRect(); if (!r.width || !r.height) return null;"
            " const x = r.left + r.width / 2, y = r.top + r.height / 2; const hit = document.elementFromPoint(x, y);"
            " return hit && (hit === e || e.contains(hit)) ? [x, y] : null; })()" % json.dumps(sel))
    end = time.monotonic() + LIMIT
    at = await page.ev(spot)
    while True:
        await asyncio.sleep(ASK)
        was, at = at, await page.ev(spot)
        if (isinstance(at, list) and at == was) or time.monotonic() >= end:
            break
    if isinstance(at, list):
        return at
    print(f'      (nothing to press at {sel})')
    return None


async def mouse(page, at, *kinds, count=1):
    for kind in kinds:
        await page.call('Input.dispatchMouseEvent', {'type': kind, 'x': at[0], 'y': at[1], 'button': 'left', 'clickCount': count},
                        session=page.sid)


async def press(page, sel):
    """A press of the mouse at the middle of an element."""
    at = await spot_of(page, sel)
    if at:
        await mouse(page, at, 'mouseMoved', 'mousePressed', 'mouseReleased')


# The time a press says it was made at, by the test's own clock, however long the test takes over it.
CLOCK = """(() => { const d = Object.getOwnPropertyDescriptor(Event.prototype, 'timeStamp'); window.__clock = { d, at: 1e7 };
  Object.defineProperty(Event.prototype, 'timeStamp', { ...d, get: () => window.__clock.at }); })()"""


async def twice(page, sel, then='window.__pressed && !window.__pressed.isConnected', again='', apart=200):
    """The two presses of a double click, as the browser counts them: on an element; and, once `then` is so -- what was
    pressed gone, unless said otherwise -- at the same point, or on the one of its kind (`again`) that has come up there.
    By the page's clock they are `apart` ms from each other."""
    await page.ev(f"window.__pressed = document.querySelector({json.dumps(sel)}); {CLOCK}")
    at = await spot_of(page, sel)
    if at:
        await mouse(page, at, 'mouseMoved', 'mousePressed', 'mouseReleased')
        await until(page, then, 5)
        await page.ev(f'window.__clock.at += {apart}')
        await mouse(page, (await spot_of(page, again) if again else None) or at, 'mousePressed', 'mouseReleased', count=2)
        await frames(page, 4)
    await page.ev("Object.defineProperty(Event.prototype, 'timeStamp', window.__clock.d)")


async def held(page, sel, meanwhile, want=True):
    """A press in its two halves: the button down on an element, then what is to have happened by then waited for, an
    expression and what it is to give, and the button up at the same point. What the expression gave."""
    at = await spot_of(page, sel)
    if not at:
        return None
    await mouse(page, at, 'mouseMoved', 'mousePressed')
    got = await settle(page, meanwhile, want, 10)
    await mouse(page, at, 'mouseReleased')
    await frames(page)
    return got


async def key(page, k, mods=0, commands=None):
    """A key pressed and let go, with what is held with it. A key held with Ctrl or the Command key types nothing. The
    browser answers when the page has had the key."""
    vk, code, text = KEYS[k]
    typed = text if text and not mods & (CTRL | META) else None
    down = {'type': 'keyDown' if typed else 'rawKeyDown', 'key': k, 'code': code, 'windowsVirtualKeyCode': vk,
            'nativeVirtualKeyCode': vk, 'modifiers': mods}
    if typed:
        down['text'] = typed
    if commands:
        down['commands'] = commands
    await page.call('Input.dispatchKeyEvent', down, session=page.sid)
    await page.call('Input.dispatchKeyEvent', {'type': 'keyUp', 'key': k, 'code': code, 'windowsVirtualKeyCode': vk,
                                               'nativeVirtualKeyCode': vk, 'modifiers': mods}, session=page.sid)


async def typed(page, text):
    """Text typed where the keyboard is, as an input method hands it over, and waited for until the field has it."""
    before = await page.ev('window.__typed')
    await page.call('Input.insertText', {'text': text}, session=page.sid)
    await until(page, f'window.__typed > {before}')


async def undo(page):
    """Undo in the model text, by its key: the Command key with Z, which is the browser's own undo unless the page
    takes the key."""
    await page.ev("document.getElementById('rtmText').focus({ preventScroll: true })")
    await key(page, 'z', META, commands=['undo'])


async def redo(page, with_y=False):
    """Redo in the model text: the Command key with Shift and Z, or Ctrl with Y."""
    await page.ev("document.getElementById('rtmText').focus({ preventScroll: true })")
    if with_y:
        await key(page, 'y', CTRL, commands=['redo'])
    else:
        await key(page, 'z', META | SHIFT, commands=['redo'])


async def inputs(page):
    """How the model text was changed since this was last asked: a kind an edit the browser typed, '' one the page set."""
    return await page.ev('window.__inputs.splice(0)')


async def keys_seen(page):
    """The keys pressed since this was last asked: [key, ctrl, meta, alt, shift, whether the page took it]. (Not Ctrl, Shift, Alt
    and Command by themselves, which Firefox tells of too, as a keyboard does.)"""
    return await page.ev("window.__keys.splice(0).filter((e) => !['Control', 'Shift', 'Alt', 'Meta', 'OS'].includes(e.key))"
                         ".map((e) => [e.key, e.ctrlKey, e.metaKey, e.altKey, e.shiftKey, e.defaultPrevented])")


TEXT = "document.getElementById('rtmText').value"
STATUS = "document.getElementById('rtmStatus').textContent"
COUNT = "document.getElementById('rtmFindCount').textContent"
SEL = "(() => { const t = document.getElementById('rtmText'); return [t.selectionStart, t.selectionEnd]; })()"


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


async def select_text(page, a, b):
    await page.ev("(() => { const t = document.getElementById('rtmText'); t.focus({ preventScroll: true });"
                  f" t.setSelectionRange({a}, {b}); }})()")


async def set_text(page, text):
    await page.ev("""(() => {
      const t = document.getElementById('rtmText');
      t.value = %s;
      t.dispatchEvent(new Event('input', { bubbles: true }));
    })()""" % json.dumps(text))


async def fill(page, sel, text):
    """A field's text typed over what it holds, by the keyboard."""
    await page.ev("(() => { const e = document.querySelector(%s); e.focus({ preventScroll: true }); e.select(); })()" % json.dumps(sel))
    if text:
        await typed(page, text)
    else:
        await page.ev("document.execCommand('delete')")


# ---------------------------------------------------------------------------
# The row of tabs
# ---------------------------------------------------------------------------
ROW = """(() => {
  const list = document.querySelector('.rtm-tabs');
  const tabs = [...list.querySelectorAll('button[data-tab]')];
  const on = tabs.filter((b) => b.classList.contains('active')).map((b) => b.dataset.tab);
  const l = list.getBoundingClientRect();
  const a = tabs.find((b) => b.classList.contains('active'));
  const r = a ? a.getBoundingClientRect() : null;
  return {
    names: tabs.map((b) => b.dataset.tab),
    on,
    selected: tabs.filter((b) => b.getAttribute('aria-selected') === 'true').map((b) => b.dataset.tab),
    stop: tabs.filter((b) => b.tabIndex === 0).map((b) => b.dataset.tab),
    panes: [...document.querySelectorAll('.rtm-pane')].filter((p) => !p.hidden).map((p) => p.dataset.pane),
    focus: document.activeElement && document.activeElement.dataset ? document.activeElement.dataset.tab || '' : '',
    scroll: Math.round(list.scrollLeft),
    over: list.scrollWidth > list.clientWidth + 1,
    back: !document.getElementById('rtmTabsBack').hidden,
    fwd: !document.getElementById('rtmTabsOn').hidden,
    moreBack: list.classList.contains('more-back'),
    moreOn: list.classList.contains('more-on'),
    // The open tab clear of the row's faded ends, or at the row's very end.
    seen: !r ? null : (a === tabs[0] ? r.left >= l.left - 0.5 : r.left >= l.left + 45.5)
      && (a === tabs[tabs.length - 1] ? r.right <= l.right + 0.5 : r.right <= l.right - 45.5),
  };
})()"""


async def row_moved(page, sel):
    """A button at an end of the row pressed, and the row waited for until it has come to rest, which the browser says
    (scrollend); the row then."""
    before = await page.ev('window.__rested')
    await press(page, sel)
    await until(page, f'window.__rested > {before}')
    return await page.ev(ROW)


async def part_tabs(page):
    await open_page(page, 1500, 950)
    row = await page.ev(ROW)
    names = row['names']
    start = row['on'][0] if row['on'] else None
    check('the tabs are a list of tabs to a screen reader, Model first and Help last',
          [await page.ev("document.querySelector('.rtm-tabs').getAttribute('role')"), names[0], names[-1], len(names) >= 10],
          ['tablist', 'model', 'help', True])
    check('  each a tab that names its part of the page, which names it back', await page.ev(
        "[...document.querySelectorAll('.rtm-tabs button[data-tab]')].filter((b) => { const p = document.getElementById(b.getAttribute('aria-controls') || '-');"
        " return !(b.getAttribute('role') === 'tab' && p && p.getAttribute('role') === 'tabpanel' && p.dataset.pane === b.dataset.tab"
        " && p.getAttribute('aria-labelledby') === b.id); }).map((b) => b.dataset.tab)"), [])
    check('  one of them open: selected, the one stop of the Tab key in the row, and its part the one shown',
          [row['on'], row['selected'], row['stop'], row['panes']], [[start]] * 4)
    check('at 1,500 px the row has room for every tab: no button at either end, nothing faded',
          [row['over'], row['back'], row['fwd'], row['moreBack'], row['moreOn']], [False] * 5)

    # --- the arrow keys ----------------------------------------------------
    async def at():
        r = await page.ev(ROW)
        return [r['on'], r['selected'], r['stop'], r['panes'], r['focus']]

    await page.ev("document.querySelector('.rtm-tabs button.active').focus()")
    await key(page, 'Home')
    check('Home, with the keyboard on a tab, opens the first and puts the keyboard on it', await at(), [['model']] * 4 + ['model'])
    await key(page, 'ArrowRight')
    check('the right arrow opens the next', await at(), [[names[1]]] * 4 + [names[1]])
    await key(page, 'ArrowLeft')
    check('the left arrow the one before', await at(), [['model']] * 4 + ['model'])
    await key(page, 'ArrowLeft')
    check('  and from the first goes round to the last', await at(), [['help']] * 4 + ['help'])
    await key(page, 'ArrowRight')
    check('  as the right arrow from the last goes round to the first', await at(), [['model']] * 4 + ['model'])
    await key(page, 'End')
    check('End opens the last', await at(), [['help']] * 4 + ['help'])
    await keys_seen(page)
    await key(page, 'ArrowLeft', SHIFT)
    await key(page, 'ArrowRight', ALT)
    seen = await keys_seen(page)
    check('an arrow held with Shift or Alt is not the row\'s: the tab stays, and the key is left to the browser',
          [(await at())[0], [k[5] for k in seen]], [['help'], [False, False]])
    await key(page, 'Home')
    await key(page, 'Tab')
    check('the Tab key leaves the row from the open tab: the row is one stop', await page.ev(
        "!document.activeElement.closest('.rtm-tabs')"), True)

    # --- a window too narrow for the row -------------------------------------
    await size(page, 1024, 768)
    row = await when(page, ROW, over=True, fwd=True, moreOn=True)
    check('at 1,024 px the row is wider than its room: a button at the end tabs lie beyond, and the row faded under it',
          [row['over'], row['back'], row['fwd'], row['moreBack'], row['moreOn']], [True, False, True, False, True])
    check('  with no scrollbar under the tabs, and the fade a mask', await page.ev(
        "(() => { const c = getComputedStyle(document.querySelector('.rtm-tabs'));"
        " return [c.scrollbarWidth, (c.maskImage || c.webkitMaskImage || 'none') !== 'none']; })()"), ['none', True])
    check('  the two buttons out of the Tab key\'s way, and named for a screen reader', await page.ev(
        "['rtmTabsBack', 'rtmTabsOn'].map((id) => { const b = document.getElementById(id); return [b.tabIndex, b.getAttribute('aria-label')]; })"),
        [[-1, 'The tabs before these'], [-1, 'The tabs after these']])
    row = await row_moved(page, '#rtmTabsOn')
    check('the button at the end moves the row on, and a button at the start is there to go back',
          [row['scroll'] > 100, row['back'], row['moreBack'], row['on']], [True, True, True, ['model']])
    row = await row_moved(page, '#rtmTabsBack')
    check('  which moves it back to its start', [row['scroll'], row['back'], row['fwd']], [0, False, True])

    # Every tab opened in turn from the keyboard, backwards from the last: each is brought into sight.
    await page.ev("document.querySelector('.rtm-tabs button.active').focus()")
    await key(page, 'End')
    row = await page.ev(ROW)
    check('End opens the last tab and brings it into sight, the row at its end',
          [row['on'], row['seen'], row['fwd'], row['moreOn'], row['back']], [['help'], True, False, False, True])
    out = []
    for name in reversed(names[:-1]):
        await key(page, 'ArrowLeft')
        row = await page.ev(ROW)
        if row['on'] != [name] or not row['seen'] or row['focus'] != name:
            out.append([name, row['on'], row['seen'], row['focus']])
    check('the left arrow through every tab back to the first: each opened, the keyboard on it, and clear of the faded ends', out, [])
    row = await page.ev(ROW)
    check('  the row back at its start', [row['scroll'], row['back'], row['fwd']], [0, False, True])
    # A tab pressed where it is half under the fade.
    half = await page.ev("""(() => {
      const list = document.querySelector('.rtm-tabs');
      const l = list.getBoundingClientRect();
      const b = [...list.querySelectorAll('button[data-tab]')].find((x) => { const r = x.getBoundingClientRect();
        return r.left < l.right - 50 && r.right > l.right - 40; });
      return b ? b.dataset.tab : null; })()""")
    if half:
        at_x = await page.ev("(() => { const l = document.querySelector('.rtm-tabs').getBoundingClientRect();"
                             f" const r = document.querySelector('[data-tab=\"{half}\"]').getBoundingClientRect();"
                             " return [(r.left + Math.min(r.right, l.right - 50)) / 2, r.top + r.height / 2]; })()")
        for kind in ('mouseMoved', 'mousePressed', 'mouseReleased'):
            await page.call('Input.dispatchMouseEvent', {'type': kind, 'x': at_x[0], 'y': at_x[1], 'button': 'left', 'clickCount': 1},
                            session=page.sid)
        row = await when(page, ROW, on=[half], seen=True)
        check('a tab pressed where it is half under the fade is opened and brought clear of it',
              [row['on'], row['seen'], row['scroll'] > 0], [[half], True, True])
    else:
        check('a tab lies half under the fade at 1,024 px, to be pressed', half is not None, True)

    # The tab the page opens on is in sight from the start.
    await page.ev("document.querySelector('[data-tab=\"help\"]').click()")
    await need(page, "JSON.parse(localStorage.getItem('kvot-rtm-v1') || '{}').tab === 'help'", 'the open tab kept in the browser\'s storage')
    await goto(page)
    row = await when(page, ROW, on=['help'], seen=True, back=True, fwd=False)
    check('the page opened again on the tab it was left at, the last, has it in sight',
          [row['on'], row['seen'], row['scroll'] > 100, row['back'], row['fwd']], [['help'], True, True, True, False])
    await size(page, 1500, 950)
    row = await when(page, ROW, over=False, back=False, fwd=False, moreBack=False, moreOn=False)
    check('the window wide again, the buttons and the fade go', [row['over'], row['back'], row['fwd'], row['moreBack'], row['moreOn']],
          [False] * 5)


# ---------------------------------------------------------------------------
# Find and Replace
# ---------------------------------------------------------------------------
FIND = """(() => {
  const $ = (id) => document.getElementById(id);
  const t = $('rtmText');
  return {
    open: !$('rtmFind').hidden,
    expanded: $('rtmFindToggle').getAttribute('aria-expanded'),
    what: $('rtmFindWhat').value,
    count: $('rtmFindCount').textContent,
    none: $('rtmFindWhat').classList.contains('none'),
    grey: ['rtmFindPrev', 'rtmFindNext', 'rtmFindReplace', 'rtmFindReplaceAll'].map((id) => $(id).disabled),
    focus: document.activeElement ? document.activeElement.id : '',
    sel: [t.selectionStart, t.selectionEnd],
    marks: window.__marks('rtm-find'),
    at: window.__marks('rtm-find-at'),
  };
})()"""


def said(k, n):
    return f'{k:,} of {n:,}'


async def part_find(page):
    await open_page(page, 1500, 950)
    await page.ev("document.querySelector('[data-tab=\"model\"]').click()")
    text = await page.ev(TEXT)
    if any(ord(c) > 0xffff for c in text):
        check('the built-in model has no character past the basic plane, so that a place in it is the same place to Python', False, True)
        return
    h = places(text, 'H2O2')
    n = len(h)

    # --- the bar ---------------------------------------------------------------
    await press(page, '#rtmFindToggle')
    f = await page.ev(FIND)
    check('Find, in the Model tab\'s bar, shows a bar over the text with the keyboard in its box',
          [f['open'], f['expanded'], f['focus'], f['count'], f['grey']], [True, 'true', 'rtmFindWhat', '', [True] * 4])
    await press(page, '#rtmFindToggle')
    f = await page.ev(FIND)
    check('  and pressed again puts it away', [f['open'], f['expanded']], [False, 'false'])
    await select_text(page, *h[4])
    await press(page, '#rtmFindToggle')
    f = await page.ev(FIND)
    check(f'Find pressed with H2O2 selected in the text looks for it: the fifth of {n}', [f['open'], f['what'], f['count'], f['focus']], [True, 'H2O2', said(5, n), 'rtmFindWhat'])
    await press(page, '#rtmFindClose')
    await page.ev("document.getElementById('rtmFindWhat').value = ''")

    # --- Ctrl+F on a selection ---------------------------------------------------
    await select_text(page, *h[4])
    await key(page, 'f', CTRL)
    f = await page.ev(FIND)
    check(f'Ctrl+F with H2O2 selected in the text opens the bar looking for it: the fifth of {n}, the keyboard in the box',
          [f['open'], f['what'], f['count'], f['focus'], f['sel']], [True, 'H2O2', said(5, n), 'rtmFindWhat', list(h[4])])
    check('  every other place it stands marked on the copy under the text, each where Python finds it',
          f['marks'], marks_of(text, h[:4] + h[5:]))
    check('  and the one the search stands at marked apart', f['at'], marks_of(text, [h[4]]))
    check('  the marks painted: the two kinds have a colour each, and neither is the page\'s', await page.ev("""(() => {
      const css = [...document.styleSheets].flatMap((s) => { try { return [...s.cssRules]; } catch (e) { return []; } })
        .map((r) => r.cssText).filter((t) => /::highlight\\(rtm-find(-at)?\\)/.test(t));
      return [css.length, css.every((t) => /background/.test(t))]; })()"""), [2, True])
    await key(page, 'Enter')
    f = await page.ev(FIND)
    check('Enter in the box goes to the next: selected in the text, and the mark with it',
          [f['count'], f['sel'], f['at'], len(f['marks']), f['focus']], [said(6, n), list(h[5]), marks_of(text, [h[5]]), n - 1, 'rtmFindWhat'])
    await key(page, 'Enter', SHIFT)
    await key(page, 'Enter', SHIFT)
    f = await page.ev(FIND)
    check('Shift+Enter to the one before, twice', [f['count'], f['sel']], [said(4, n), list(h[3])])
    await press(page, '#rtmFindNext')
    f = await page.ev(FIND)
    check('the arrow buttons do the same: on', [f['count'], f['sel']], [said(5, n), list(h[4])])
    await press(page, '#rtmFindPrev')
    await press(page, '#rtmFindPrev')
    f = await page.ev(FIND)
    check('  and back', [f['count'], f['sel']], [said(3, n), list(h[2])])
    seen_at = await page.ev("""(() => { const t = document.getElementById('rtmText');
      const r = window.__live([...CSS.highlights.get('rtm-find-at')][0]).getBoundingClientRect(), b = t.getBoundingClientRect();
      return r.top >= b.top && r.bottom <= b.bottom && r.left >= b.left && r.right <= b.right; })()""")
    check('  the match the search stands at is in sight in the box', seen_at, True)

    # --- from the text: F3, round the ends, the cursor moved ------------------------
    await select_text(page, *h[-1])
    await key(page, 'F3')
    f = await page.ev(FIND)
    check('F3 in the text, the cursor put on the last match by hand: on from where the cursor is, round the end to the first',
          [f['count'], f['sel'], f['focus']], [said(1, n), list(h[0]), 'rtmText'])
    await key(page, 'F3', SHIFT)
    f = await page.ev(FIND)
    check('Shift+F3: back round the start to the last', [f['count'], f['sel']], [said(n, n), list(h[-1])])
    seen_at = await page.ev("""(() => { const t = document.getElementById('rtmText');
      const r = window.__live([...CSS.highlights.get('rtm-find-at')][0]).getBoundingClientRect(), b = t.getBoundingClientRect();
      return [r.top >= b.top && r.bottom <= b.bottom, t.scrollTop > 100,
        Math.abs(document.getElementById('rtmHighlight').scrollTop - t.scrollTop) < 1]; })()""")
    check('  the text moved to it, and the copy under the text with the text', seen_at, [True, True, True])
    # In the very step, and not a frame later when the browser tells of the scroll: a step made and both read before
    # the browser draws again.
    same = await page.ev("""(() => { const t = document.getElementById('rtmText'), c = document.getElementById('rtmHighlight');
      const was = t.scrollTop;
      document.getElementById('rtmFindNext').click();
      return [Math.abs(t.scrollTop - was) > 100, Math.abs(c.scrollTop - t.scrollTop) < 1]; })()""")
    check('  in the same step as the text, round the end to the first: the marks are never drawn a frame behind', same, [True, True])
    mid = h[10][0] + 1
    await select_text(page, mid, mid)
    await key(page, 'F3', SHIFT)
    g = await page.ev(FIND)
    check('the cursor put inside the eleventh by hand, Shift+F3 goes to the tenth: the one before the cursor',
          [g['count'], g['sel']], [said(10, n), list(h[9])])
    await key(page, 'Escape')
    f = await page.ev(FIND)
    check('Esc in the text closes the bar: the marks go, the keyboard stays in the text on the match',
          [f['open'], f['marks'], f['at'], f['focus'], f['sel']], [False, [], [], 'rtmText', list(h[9])])

    # --- what is typed is looked for at once, from where the search began ------------
    start = text.index('\n', len(text) // 2) + 1
    await select_text(page, start, start)
    await key(page, 'f', CTRL)
    f = await page.ev(FIND)
    first = next(i for i, r in enumerate(h) if r[0] >= start)
    check('Ctrl+F with nothing selected keeps what the box held, and looks from the cursor on',
          [f['what'], f['count'], f['sel'], await page.ev("(() => { const b = document.getElementById('rtmFindWhat');"
                                                           " return [b.selectionStart, b.selectionEnd]; })()")],
          ['H2O2', said(first + 1, n), list(h[first]), [0, 4]])
    steps = []
    want = []
    for sofar in ('O', 'OH', 'OH-'):
        await typed(page, sofar[-1])
        f = await page.ev(FIND)
        got = places(text, sofar)
        k = next((i for i, r in enumerate(got) if r[0] >= start), 0)
        steps.append([f['what'], f['count'], f['sel']])
        want.append([sofar, said(k + 1, len(got)), list(got[k])])
    check('typed a letter at a time -- O, OH, OH- -- each is looked for at once, from where the search began', steps, want)
    await fill(page, '#rtmFindWhat', 'zzqq')
    f = await page.ev(FIND)
    check('what the text has not: None, the box marked, the four buttons grey, nothing marked',
          [f['count'], f['none'], f['grey'], f['marks'], f['at']], ['None', True, [True] * 4, [], []])

    # --- match case, whole words ----------------------------------------------------
    any_e, cap_e = places(text, 'E'), places(text, 'E', case=True)
    await fill(page, '#rtmFindWhat', 'E')
    f = await page.ev(FIND)
    check(f'E finds e and E alike ({len(any_e)} places)', [f['count'].endswith(f' of {len(any_e):,}'), len(f['marks']) + len(f['at'])],
          [True, len(any_e)])
    await press(page, '#rtmFindCase')
    f = await page.ev(FIND)
    check(f'match case ticked, only the capitals ({len(cap_e)})',
          [len(cap_e) not in (0, len(any_e)), len(f['marks']) + len(f['at']), sorted(f['marks'] + f['at']) == marks_of(text, cap_e)],
          [True, len(cap_e), True])
    await press(page, '#rtmFindCase')
    o2, o2w = places(text, 'O2'), places(text, 'O2', word=True)
    await fill(page, '#rtmFindWhat', 'O2')
    f = await page.ev(FIND)
    check(f'O2 is found in H2O2 too ({len(o2)} places)', len(f['marks']) + len(f['at']), len(o2))
    await press(page, '#rtmFindWord')
    f = await page.ev(FIND)
    check(f'whole words ticked, only where it is no part of a longer word ({len(o2w)}): O2 and O2-, not H2O2',
          [len(o2w) not in (0, len(o2)), sorted(f['marks'] + f['at']) == marks_of(text, o2w)], [True, True])
    await press(page, '#rtmFindCase')
    kept = await page.ev("(() => { const k = JSON.parse(localStorage.getItem('kvot-rtm-v1')); return [k.findCase, k.findWord]; })()")
    check('the two choices are kept in the browser\'s storage', kept, [True, True])
    await goto(page)
    await page.ev("document.getElementById('rtmText').focus()")
    await key(page, 'f', CTRL)
    check('  and are as they were left when the page is opened again', await page.ev(
        "[document.getElementById('rtmFindCase').checked, document.getElementById('rtmFindWord').checked,"
        " !document.getElementById('rtmFind').hidden]"), [True, True, True])
    await press(page, '#rtmFindCase')
    await press(page, '#rtmFindWord')

    # --- with the colouring off -------------------------------------------------------
    await fill(page, '#rtmFindWhat', 'H2O2')
    coloured = await page.ev("[document.querySelector('.rtm-code-box').classList.contains('hl'),"
                             " document.querySelectorAll('#rtmHighlight code > span span').length > 50]")
    await press(page, '#rtmSyntax')
    f = await page.ev(FIND)
    plain = await page.ev("[document.querySelector('.rtm-code-box').classList.contains('hl'),"
                          " document.querySelectorAll('#rtmHighlight code > span span').length,"
                          # The copy is the text a line at a time, each with its line break: the text and one break more.
                          " document.getElementById('rtmHighlight').textContent === document.getElementById('rtmText').value + '\\n']")
    check('the colouring turned off with the bar open: the copy under the text stays, in one colour, and the marks on it',
          [coloured, plain, sorted(f['marks'] + f['at'])], [[True, True], [True, 0, True], marks_of(text, h)])
    await page.ev("document.getElementById('rtmText').scrollTop = 420")
    check('  and moves with the text when the text is moved by hand', await settle(
        page, "(() => { const t = document.getElementById('rtmText'), c = document.getElementById('rtmHighlight');"
              " return [t.scrollTop > 100, Math.abs(c.scrollTop - t.scrollTop) < 1]; })()", [True, True]), [True, True])
    await press(page, '#rtmFindWhat')
    await key(page, 'Escape')
    # The text's colour comes back over a moment (the site's fields change colour by a transition): waited for.
    check('  the bar closed by Esc in its box, the keyboard is in the text',
          await page.ev("[document.getElementById('rtmFind').hidden, document.activeElement.id]"), [True, 'rtmText'])
    check('  and the copy goes too: the text box shows its own text',
          await settle(page, "[document.querySelector('.rtm-code-box').classList.contains('hl'), window.__marks('rtm-find').length,"
                             " getComputedStyle(document.getElementById('rtmText')).color !== 'rgba(0, 0, 0, 0)']", [False, 0, True]), [False, 0, True])
    await key(page, 'f', CTRL)
    f = await page.ev(FIND)
    check('  and opened again it is back with its marks', [len(f['marks']) + len(f['at']), await page.ev(
        "document.querySelector('.rtm-code-box').classList.contains('hl')")], [n, True])
    await press(page, '#rtmSyntax')
    check('  the colouring on again, the copy is coloured and the marks are where they were', await page.ev(
        "[document.querySelectorAll('#rtmHighlight code > span span').length > 50, window.__marks('rtm-find').length + window.__marks('rtm-find-at').length]"),
        [True, n])

    # --- Replace ------------------------------------------------------------------------
    await select_text(page, *h[2])
    await key(page, 'f', CTRL)
    await fill(page, '#rtmFindBy', 'Perox')
    await inputs(page)
    # On a Mac what a window is told of in one turn of its loop is one step to undo: nobody types and presses Enter that fast.
    await frames(page, 6)
    await key(page, 'Enter')
    one = text[:h[2][0]] + 'Perox' + text[h[2][1]:]
    f = await page.ev(FIND)
    check('Enter in Replace with: the match the search stands at is replaced, that one alone, typed as if by hand, and the search is on the next',
          [await page.ev(TEXT) == one, f['count'], f['sel'], f['focus'], await inputs(page)],
          [True, said(3, n - 1), [h[3][0] + 1, h[3][1] + 1], 'rtmFindBy', ['insertText']])
    await press(page, '#rtmFindReplace')
    two = one[:h[3][0] + 1] + 'Perox' + one[h[3][1] + 1:]
    f = await page.ev(FIND)
    check('the Replace button: the next one, and on again; the keyboard is not left in the text, where Enter would write over the match',
          [await page.ev(TEXT) == two, f['count'], f['focus'] in ('rtmFindReplace', 'rtmFindBy')], [True, said(3, n - 2), True])
    await undo(page)
    back1 = await page.ev(TEXT) == one
    await undo(page)
    back2 = await page.ev(TEXT) == text
    f = await page.ev(FIND)
    check('the browser\'s own undo takes each back, a step a replacement; the bar counts the text as it is again',
          [back1, back2, len(f['marks']) + len(f['at']), bool(re.search(rf'(^| of ){n}( found)?$', f['count']))], [True, True, n, True])
    await select_text(page, 0, 0)
    await page.ev("document.getElementById('rtmFindWhat').focus()")
    await press(page, '#rtmFindReplace')
    f = await page.ev(FIND)
    check('Replace with the cursor on no match goes to the next one first, and replaces nothing',
          [await page.ev(TEXT) == text, f['count'], f['sel']], [True, said(1, n), list(h[0])])

    # --- Replace all ---------------------------------------------------------------------
    await inputs(page)
    await press(page, '#rtmFindReplaceAll')
    every = re.sub('H2O2', 'Perox', text, flags=re.I)
    f = await page.ev(FIND)
    check(f'Replace all: every one of the {n} places, and the bar says how many; the box is not marked as a search that failed',
          [await page.ev(TEXT) == every, f['count'], f['none'], f['grey']], [True, f'{n} replaced', False, [True] * 4])
    check('  set by the page in one go, and not typed a line at a time, which a browser is slow at', await inputs(page), [''])
    status = await compiled(page)
    check('  the status line says it with what it says of the text, and how to take it back',
          f'Replace all: “H2O2” is “Perox” at {n} places. Undo in the model text takes it back.' in status, True)
    await keys_seen(page)
    await undo(page)
    f = await page.ev(FIND)
    check('  one undo in the text takes all of them back: the page\'s own step, the key taken',
          [await page.ev(TEXT) == text, len(f['marks']) + len(f['at']), [k[5] for k in await keys_seen(page)]], [True, n, [True]])
    check('  and the status line says so', 'Replace all was taken back. Redo in the model text does it again.' in await compiled(page), True)
    await redo(page)
    check('  redo, the Command key with Shift and Z, makes it again', [await page.ev(TEXT) == every, 'Replace all was done again.' in await compiled(page)],
          [True, True])
    await undo(page)
    await keys_seen(page)
    await redo(page, with_y=True)
    # The key itself taken: left to the browser it would reach the page all the same, as a redo asked for by a menu.
    check('  as Ctrl+Y does, the key the page\'s', [await page.ev(TEXT) == every, [k[5] for k in await keys_seen(page)]], [True, [True]])
    # Typed on after it: the browser's undo takes the typing back first, and the page's step is then the next.
    await select_text(page, 0, 0)
    await typed(page, 'q')
    await undo(page)
    mid = await page.ev(TEXT) == every
    await undo(page)
    check('  a letter typed after it is taken back first, by the browser, and Replace all by the next undo', [mid, await page.ev(TEXT) == text], [True, True])
    await keys_seen(page)
    await undo(page)
    check('  an undo past that is the browser\'s again, and changes nothing here', [await page.ev(TEXT) == text, [k[5] for k in await keys_seen(page)]],
          [True, [False]])
    # Undo asked for by other means than its key, as the browser's Edit menu asks: the page's step all the same,
    # where the browser has a step of its own to offer. Here a key the page does not answer carries the editing
    # command, which the browser then tells the page of before it acts (beforeinput); document.execCommand('undo')
    # called by a script is no such asking, and the page is told nothing before it. What was typed before a Replace
    # all is then out of undo's reach, which the Help says: the letter stays.
    # The Replace box typed again first: Chrome has one undo for all of a page's fields, and the undo above, which
    # was the browser's, took the typing in that box back.
    await fill(page, '#rtmFindBy', 'Perox')
    await select_text(page, 0, 0)
    await typed(page, 'q')
    await press(page, '#rtmFindReplaceAll')
    replaced = await page.ev(TEXT) == 'q' + every
    await page.ev("document.getElementById('rtmText').focus({ preventScroll: true })")
    await keys_seen(page)
    await inputs(page)
    await key(page, 'F13', 0, commands=['undo'])
    by_menu = [await page.ev(TEXT) == 'q' + text, [k[5] for k in await keys_seen(page)], await inputs(page)]
    await undo(page)
    await undo(page)
    # (No other browser than Chrome can be asked so by a test: there nothing has happened.)
    if by_menu == [False, [], []]:
        by_menu = [True, [False], ['']]
        print('note  undo as the Edit menu asks: not tried, this browser cannot be asked so')
    check('undo asked for as the Edit menu asks, and not by a key the page takes, is the page\'s step too; the letter typed before Replace all is out of '
          'undo\'s reach after it', [replaced, by_menu, await page.ev(TEXT) == 'q' + text], [True, [True, [False], ['']], True])
    await set_text(page, text)
    await compiled(page)
    # Both boxes: the last undo may have gone past the text, to what was typed in them.
    await fill(page, '#rtmFindWhat', 'H2O2')
    await fill(page, '#rtmFindBy', '')
    await press(page, '#rtmFindReplaceAll')
    gone = re.sub('H2O2', '', text, flags=re.I)
    check('Replace all with nothing to replace with takes what was found out, and says so',
          [await page.ev(TEXT) == gone, f'Replace all: “H2O2” was taken out at {n} places.' in await compiled(page)], [True, True])
    await undo(page)
    check('  and undo gives it back', await page.ev(TEXT) == text, True)

    # --- the text changed under the bar ------------------------------------------------------
    await fill(page, '#rtmFindWhat', 'H2O2')
    f = await page.ev(FIND)
    here = text.index('\n', h[5][1]) + 1
    await select_text(page, here, here)
    await typed(page, '# H2O2 here too\n')
    f = await page.ev(FIND)
    check('a line typed into the text with the bar open: the text is looked through again, the cursor left where the typing left it',
          [f['count'], len(f['marks']) + len(f['at']), f['at'], f['sel'], f['focus']],
          [f'{n + 1} found', n + 1, [], [here + 16, here + 16], 'rtmText'])
    await undo(page)
    check('  (taken back)', await page.ev(TEXT) == text, True)

    # --- more places than are marked -----------------------------------------------------------
    await page.ev("document.getElementById('rtmFindClose').click()")
    # A Replace all within two lines: the page's own as well, not typed, so that every Replace all has the one way back.
    few = '# q1 and q1\n# q1\n# another line\n'
    await set_text(page, few)
    await select_text(page, 0, 0)
    await key(page, 'f', CTRL)
    await fill(page, '#rtmFindWhat', 'q1')
    await fill(page, '#rtmFindBy', 'zz')
    await inputs(page)
    await press(page, '#rtmFindReplaceAll')
    done = [await page.ev(TEXT) == few.replace('q1', 'zz'), await inputs(page)]
    await keys_seen(page)
    await undo(page)
    check('a Replace all within two lines is set by the page too, and taken back by the page\'s own step',
          [done, await page.ev(TEXT) == few, [k[5] for k in await keys_seen(page)]], [[True, ['']], True, [True]])
    await page.ev("document.getElementById('rtmFindClose').click()")
    many = '# a\n' * 6000
    await set_text(page, many)
    await select_text(page, 0, 0)
    await key(page, 'f', CTRL)
    await fill(page, '#rtmFindWhat', 'a')
    f = await page.ev(FIND)
    check('six thousand places: every one counted, the first five thousand marked and stepped through',
          [f['count'], len(f['marks']) + len(f['at'])], ['1 of 6,000 (5,000 marked)', 5000])
    # On a phone's width the bar has no room to spare: its boxes give way, not the count or the arrows.
    whole = """(() => { const r = document.createRange(); r.selectNodeContents(document.getElementById('rtmFindCount'));
      const [a, b] = ['rtmFindPrev', 'rtmFindNext'].map((i) => document.getElementById(i).getBoundingClientRect());
      return [innerWidth, r.getBoundingClientRect().right <= a.left + 0.5, a.width, b.width]; })()"""
    wide = await page.ev(whole)
    await size(page, 390, 844)
    narrow = await page.ev(whole)
    await size(page, 1500, 950)
    check('  the count whole, clear of the arrows after it, and they their full width, in a window of 1500 and of 390', [wide, narrow],
          [[1500, True, 24, 24], [390, True, 24, 24]])
    # Safari's engine goes through every live range for each node taken off the page: Replace all here took it over a minute.
    check('  every mark a range that stays as it was made', await page.ev("""['rtm-find', 'rtm-find-at'].every((n) =>
      [...CSS.highlights.get(n)].every((r) => r instanceof StaticRange))"""), True)
    await fill(page, '#rtmFindBy', 'bb')
    await press(page, '#rtmFindReplaceAll')
    check('  and Replace all replaces all six thousand', [await page.ev(TEXT) == many.replace('a', 'bb'),
                                                          await page.ev(COUNT)], [True, '6,000 replaced'])
    await press(page, '#rtmFindClose')
    f = await page.ev(FIND)
    check('the cross at the bar\'s end closes it, and puts the keyboard in the text', [f['open'], f['expanded'], f['marks'], f['focus']],
          [False, 'false', [], 'rtmText'])


# ---------------------------------------------------------------------------
# Lines commented out, and a name changed everywhere
# ---------------------------------------------------------------------------
RENAME = """(() => {
  const $ = (id) => document.getElementById(id);
  const t = $('rtmText');
  return {
    open: !$('rtmRename').hidden,
    uses: !$('rtmUses').hidden,
    said: $('rtmRenameSaid').textContent,
    to: $('rtmRenameTo').value,
    toSel: [$('rtmRenameTo').selectionStart, $('rtmRenameTo').selectionEnd],
    why: $('rtmRenameWhy').textContent,
    focus: document.activeElement ? document.activeElement.id : '',
    sel: [t.selectionStart, t.selectionEnd],
    selText: t.value.slice(t.selectionStart, t.selectionEnd),
  };
})()"""


async def part_edit(page):
    await open_page(page, 1500, 950)
    await page.ev("document.querySelector('[data-tab=\"model\"]').click()")
    text = await page.ev(TEXT)
    lines = text.split('\n')
    starts = [0]
    for ln in lines[:-1]:
        starts.append(starts[-1] + len(ln) + 1)
    # Three lines one after another, each with something on it, none a comment and none indented.
    at = next((i for i in range(40, len(lines) - 3)
               if all(re.match(r'[A-Za-z0-9<]', lines[i + k]) for k in range(3))), None)
    if at is None:
        check('the page opens on a model with three such lines', [len(lines), text[:300], await page.ev(COMPILED)], True)
        return
    a, b, c = lines[at:at + 3]

    def with_lines(*three):
        return '\n'.join(lines[:at] + list(three) + lines[at + 3:])

    # --- Ctrl+/ ---------------------------------------------------------------------------------
    caret = starts[at] + 3
    await select_text(page, caret, caret)
    await key(page, '/', CTRL)
    check('Ctrl+/ with the cursor on a line puts "# " before it, the cursor staying on its character',
          [await page.ev(TEXT) == with_lines('# ' + a, b, c), await page.ev(SEL)], [True, [caret + 2, caret + 2]])
    await key(page, '/', CTRL)
    check('  and again takes it off', [await page.ev(TEXT) == text, await page.ev(SEL)], [True, [caret, caret]])
    await select_text(page, starts[at] + 2, starts[at + 2] + 4)
    await inputs(page)
    await key(page, '/', META)
    check('the Command key with / on a selection over three lines: all three, and the selection is the three lines whole',
          [await page.ev(TEXT) == with_lines('# ' + a, '# ' + b, '# ' + c), await page.ev(SEL)],
          [True, [starts[at], starts[at + 2] + len(c) + 6]])
    await keys_seen(page)
    await undo(page)
    how = await inputs(page)
    check('  typed as if by hand, a line and a line break at a time, so that the browser\'s own undo takes it back in one step',
          [await page.ev(TEXT) == text, sorted(set(how[:-1]) - {'insertParagraph'}), how[-1:], [k[5] for k in await keys_seen(page)]],
          [True, ['insertText'], ['historyUndo'], [False]])   # (Safari's engine has a name of its own for the line break)
    # Forty lines: past what is typed, set by the page, and taken back by the page.
    await select_text(page, starts[at], starts[at + 40] - 1)
    await key(page, '/', CTRL)
    forty = '\n'.join(lines[:at] + [('# ' + ln if ln.strip() else ln) for ln in lines[at:at + 40]] + lines[at + 40:])
    check('forty lines commented out at once are set by the page, not typed a line at a time',
          [min(len(ln) - len(ln.lstrip()) for ln in lines[at:at + 40] if ln.strip()), await page.ev(TEXT) == forty, await inputs(page)], [0, True, ['']])
    await keys_seen(page)
    await undo(page)
    check('  and one undo takes them back all the same: the page\'s own step', [await page.ev(TEXT) == text, [k[5] for k in await keys_seen(page)]],
          [True, [True]])
    await redo(page)
    again = await page.ev(TEXT) == forty
    block = '\n'.join(forty.split('\n')[at:at + 40])
    await select_text(page, starts[at], starts[at] + len(block))
    await key(page, '/', CTRL)
    check('  made again by redo, and given back by Ctrl+/ on the forty', [again, await page.ev(TEXT) == text], [True, True])
    await select_text(page, starts[at], starts[at + 1])
    await key(page, '/', CTRL)
    check('a selection that ends at the very start of a line does not touch that line',
          await page.ev(TEXT) == with_lines('# ' + a, b, c), True)
    await select_text(page, starts[at] + 1, starts[at + 2] + 3)
    await key(page, '/', CTRL)
    check('lines of which one is a comment already are all commented out, that one a second time',
          await page.ev(TEXT) == with_lines('# # ' + a, '# ' + b, '# ' + c), True)
    await key(page, '/', CTRL)
    check('  and all given back by one #', await page.ev(TEXT) == with_lines('# ' + a, b, c), True)
    await select_text(page, starts[at] + 1, starts[at] + 1)
    await key(page, '/', CTRL)
    check('  the first line then by its own', await page.ev(TEXT) == text, True)
    await page.ev("document.activeElement.blur()")
    await keys_seen(page)
    await key(page, '/', CTRL)
    seen = await keys_seen(page)
    check('with the keyboard out of the text Ctrl+/ is not the page\'s', [await page.ev(TEXT) == text, [k[5] for k in seen]], [True, [False]])

    # --- F2 on a species ----------------------------------------------------------------------------
    spots = await page.ev("(() => { const t = document.getElementById('rtmText').value; const u = RtmModel.usesOf(t, 'H2O2', 'species');"
                          " const s = [0]; for (let i = t.indexOf('\\n'); i >= 0; i = t.indexOf('\\n', i + 1)) s.push(i + 1);"
                          " return u.places.map((p) => s[p.line - 1] + p.start).sort((x, y) => x - y); })()")
    check('the text has H2O2 as a species, at some thirty places', isinstance(spots, list) and len(spots) > 20
          and all(text[p:p + 4] == 'H2O2' for p in spots), True)
    np = len(spots)
    nl = len({text.count('\n', 0, p) for p in spots})
    # What the charts draw by the name: ticked on Against time, chosen on Against distance and on Gradient, whose
    # pickers a run fills.
    await run(page)
    await need(page, "document.getElementById('rtmProfileSpecies').options.length > 0", 'the species to choose from on Against distance')
    await page.ev("""(() => {
      const box = document.querySelector('#rtmSeries input[value="H2O2"]');
      if (!box.checked) box.click();
      for (const id of ['rtmProfileSpecies', 'rtmGradSpecies']) { const s = document.getElementById(id); s.value = 'H2O2';
        s.dispatchEvent(new Event('change', { bubbles: true })); }
    })()""")
    check('H2O2 is ticked on Against time and chosen on Against distance and on Gradient, to see what a renaming does with them',
          await page.ev("[RtmUI.state.picked.includes('H2O2'), RtmUI.state.profileSpecies, RtmUI.state.gradSpecies]"), [True, 'H2O2', 'H2O2'])
    k = 6
    await select_text(page, spots[k] + 2, spots[k] + 2)
    await key(page, 'F2')
    r = await page.ev(RENAME)
    check(f'F2 with the cursor in H2O2 asks for its new name in the line under the text: a species, at {np} places on {nl} lines',
          [r['open'], r['uses'], r['said'], r['to'], r['toSel'], r['focus'], r['why']],
          [True, False, f'Rename the species H2O2, at {np} places on {nl} lines, to', 'H2O2', [0, 4], 'rtmRenameTo', ''])
    await key(page, 'Enter')
    r = await page.ev(RENAME)
    check('Enter with the name as it is: refused in words, the text untouched',
          [r['open'], r['why'], await page.ev(TEXT) == text, r['focus']], [True, 'H2O2 is its name already.', True, 'rtmRenameTo'])
    whys = []
    for to in ('', 'H2O', 'a b', '2x'):
        await fill(page, '#rtmRenameTo', to)
        cleared = (await page.ev(RENAME))['why']
        await key(page, 'Enter')
        r = await page.ev(RENAME)
        whys.append([cleared, r['why'].split(':')[0] if to in ('H2O', '2x') else r['why'], r['open'], await page.ev(TEXT) == text])
    h2o_line = next(i + 1 for i, ln in enumerate(lines) if re.match(r'\s*H2O\b', ln))
    check('no name, a name the text has, a name with a blank, a name no species can have: each refused in words, which go as the name is typed again',
          whys, [['', 'Type the new name.', True, True], ['', f'H2O is a species already, on line {h2o_line}', True, True],
                 ['', 'A name has no blanks in it.', True, True], ['', '2x cannot be a species', True, True]])
    await fill(page, '#rtmRenameTo', 'Peroxide')
    await inputs(page)
    await key(page, 'Enter')
    new = await page.ev(TEXT)
    check('  (the renaming is set by the page in one go)', await inputs(page), [''])
    now = spots[k] + k * 4
    r = await page.ev(RENAME)
    check(f'Peroxide and Enter: the name is changed at the {np} places and nowhere else',
          ['Peroxide' not in text, new.count('Peroxide'), new.replace('Peroxide', 'H2O2') == text,
           len({new.count('\n', 0, m.start()) for m in re.finditer('Peroxide', new)})], [True, np, True, nl])
    check('  the question goes, the keyboard is in the text and the cursor on the name where it was, under its new name',
          [r['open'], r['uses'], r['focus'], r['sel'], r['selText']], [False, True, 'rtmText', [now, now + 8], 'Peroxide'])
    check('  the status line says what was done and how to take it back',
          f'H2O2 is Peroxide at {np} places on {nl} lines. Undo in the model text takes it back.' in await compiled(page), True)
    check('  what the charts draw by the name they draw by the new one: ticked on Against time, chosen on Against distance and on Gradient',
          await page.ev("(() => { const b = document.querySelector('#rtmSeries input[value=\"Peroxide\"]');"
                        " return [!!b && b.checked, !!document.querySelector('#rtmSeries input[value=\"H2O2\"]'),"
                        " RtmUI.state.profileSpecies, RtmUI.state.gradSpecies,"
                        " RtmUI.state.picked.includes('Peroxide'), RtmUI.state.picked.includes('H2O2')]; })()"),
          [True, False, 'Peroxide', 'Peroxide', True, False])
    uses = await settle(page, "document.getElementById('rtmUses').textContent.slice(0, 17)", 'Peroxide rename… ')
    check('  and the line under the text counts the places under the new name', uses, 'Peroxide rename… ')
    picks = ("(() => { const b = (n) => { const x = document.querySelector(`#rtmSeries input[value=\"${n}\"]`); return !!x && x.checked; };"
             " return [b('H2O2'), b('Peroxide'), RtmUI.state.profileSpecies, RtmUI.state.gradSpecies]; })()")
    await undo(page)
    back = await page.ev(TEXT) == text
    back_sel = await page.ev(SEL)
    check('one undo takes the renaming back, all of it, the cursor where it was; and the status line says so',
          [back, back_sel, 'The renaming of H2O2 was taken back. Redo in the model text does it again.' in await compiled(page)],
          [True, [spots[k] + 2, spots[k] + 2], True])
    check('  what the charts draw goes back to the old name with it', await page.ev(picks), [True, False, 'H2O2', 'H2O2'])
    await redo(page)
    again = await page.ev(TEXT) == new
    check('redo makes the renaming again, and the charts follow once more',
          [again, 'The renaming of H2O2 was done again.' in await compiled(page), await page.ev(picks)], [True, True, [False, True, 'Peroxide', 'Peroxide']])
    await undo(page)
    await compiled(page)
    check('  and undo takes it back again', [await page.ev(TEXT) == text, await page.ev(picks)], [True, [True, False, 'H2O2', 'H2O2']])

    # --- a name whose places lie within a few lines ------------------------------------------------------------
    await page.ev("(() => { const s = document.getElementById('rtmExample'); s.value = 'ab'; s.dispatchEvent(new Event('change', { bubbles: true })); })()")
    await compiled(page)
    atext = await page.ev(TEXT)
    listed = atext.index('\nA ') + 1
    await page.ev("(() => { const b = document.querySelector('#rtmSeries input[value=\"A\"]'); if (!b.checked) b.click(); })()")
    await select_text(page, listed, listed)
    await key(page, 'F2')
    await fill(page, '#rtmRenameTo', 'Aq')
    await inputs(page)
    await key(page, 'Enter')
    anew = await page.ev(TEXT)
    await compiled(page)
    ticked = "['A', 'Aq'].map((n) => { const x = document.querySelector(`#rtmSeries input[value=\"${n}\"]`); return !!x && x.checked; })"
    check('a name at two places five lines apart is renamed by the page too, not typed, so that the way back is the page\'s own',
          [len(re.findall(r'\bAq\b', anew)), anew.count('\n', 0, anew.rindex('Aq')) - anew.count('\n', 0, anew.index('Aq')) <= 8,
           await inputs(page), await page.ev(ticked)], [2, True, [''], [False, True]])
    await keys_seen(page)
    await undo(page)
    await compiled(page)
    check('  and undo takes it back with what was ticked', [await page.ev(TEXT) == atext, [k[5] for k in await keys_seen(page)], await page.ev(ticked)],
          [True, [True], [True, False]])

    # --- the link in the line under the text, on a parameter ------------------------------------------------
    await page.ev("(() => { const s = document.getElementById('rtmExample'); s.value = 'calciterate'; s.dispatchEvent(new Event('change', { bubbles: true })); })()")
    await compiled(page)
    text = await page.ev(TEXT)
    lines = text.split('\n')
    starts = [0]
    for ln in lines[:-1]:
        starts.append(starts[-1] + len(ln) + 1)
    par = await page.ev("(() => { const t = document.getElementById('rtmText').value; const n = [...RtmModel.namesOf(t).parameters][0];"
                        " const u = RtmModel.usesOf(t, n, 'parameter'); const s = [0];"
                        " for (let i = t.indexOf('\\n'); i >= 0; i = t.indexOf('\\n', i + 1)) s.push(i + 1);"
                        " return [n, u.places.map((p) => s[p.line - 1] + p.start).sort((x, y) => x - y)]; })()")
    pname, pspots = par
    await select_text(page, pspots[0] + 1, pspots[0] + 1)
    await need(page, "document.getElementById('rtmUses').textContent.startsWith(%s)" % json.dumps(pname + ' rename…'),
               'the line under the text, with its rename link')
    await press(page, '#rtmUses .rtm-rename-link')
    r = await page.ev(RENAME)
    pl = len({text.count('\n', 0, p) for p in pspots})
    check(f'rename… beside a name in the line under the text asks the same of it: the parameter {pname}',
          [r['open'], r['said'], r['to'], r['focus']],
          [True, f'Rename the parameter {pname}, at {len(pspots)} place{"" if len(pspots) == 1 else "s"} on {pl} line{"" if pl == 1 else "s"}, to',
           pname, 'rtmRenameTo'])
    await fill(page, '#rtmRenameTo', '9lives')
    await press(page, '#rtmRenameGo')
    r = await page.ev(RENAME)
    check('  a name no parameter can have is refused by the Rename button as by Enter',
          [r['open'], r['why'].split(':')[0], await page.ev(TEXT) == text], [True, '9lives cannot be a parameter', True])
    await key(page, 'Escape')
    r = await page.ev(RENAME)
    check('Esc gives it up: the line under the text is back, the keyboard in the text, nothing changed',
          [r['open'], r['uses'], r['focus'], await page.ev(TEXT) == text], [False, True, 'rtmText', True])
    await key(page, 'F2')
    await fill(page, '#rtmRenameTo', pname + '_x')
    await press(page, '#rtmRenameGo')
    new = await page.ev(TEXT)
    check('the Rename button changes it', [new.count(pname + '_x'), (await page.ev(RENAME))['open']], [len(pspots), False])
    await undo(page)
    await key(page, 'F2')
    await press(page, '#rtmRenameCancel')
    r = await page.ev(RENAME)
    check('Cancel gives it up as Esc does', [r['open'], r['uses'], r['focus'], await page.ev(TEXT) == text], [False, True, 'rtmText', True])
    await compiled(page)

    # --- a table ---------------------------------------------------------------------------------------------------
    await page.ev("(() => { const s = document.getElementById('rtmExample'); s.value = 'releasehistory'; s.dispatchEvent(new Event('change', { bubbles: true })); })()")
    await compiled(page)
    ttext = await page.ev(TEXT)
    tab = await page.ev("(() => { const t = document.getElementById('rtmText').value; const n = [...RtmModel.namesOf(t).tables][0];"
                        " const u = RtmModel.usesOf(t, n, 'table'); const s = [0];"
                        " for (let i = t.indexOf('\\n'); i >= 0; i = t.indexOf('\\n', i + 1)) s.push(i + 1);"
                        " return [n, u.places.map((p) => s[p.line - 1] + p.start).sort((x, y) => x - y)]; })()")
    tname, tspots = tab
    await select_text(page, tspots[-1] + 1, tspots[-1] + 1)
    await key(page, 'F2')
    r = await page.ev(RENAME)
    await fill(page, '#rtmRenameTo', 'history_1')
    await key(page, 'Enter')
    tnew = await page.ev(TEXT)
    check(f'a table is renamed the same way: {tname}, where it is given and where it is read',
          [r['said'].startswith(f'Rename the table {tname}, at {len(tspots)} place'), len(tspots) >= 2, tnew.count('history_1'),
           tnew.replace('history_1', tname) == ttext, (await page.ev(RENAME))['selText']], [True, True, len(tspots), True, 'history_1'])
    check('  and the text compiles as it did', (await compiled(page)).startswith('Compiled:'), True)
    await undo(page)
    check('  undo takes it back', await page.ev(TEXT) == ttext, True)
    # The compile that follows a change to the text waited for before another model is chosen: the page compiles an
    # example at once and leaves a compile it had put off to come after, which then writes the status line again.
    await compiled(page)
    await page.ev("(() => { const s = document.getElementById('rtmExample'); s.value = 'calciterate'; s.dispatchEvent(new Event('change', { bubbles: true })); })()")
    await compiled(page)

    # --- where there is no name ---------------------------------------------------------------------------------
    await compiled(page)
    blank = next(i for i, ln in enumerate(lines) if ln.strip() == '')
    await select_text(page, starts[blank], starts[blank])
    await key(page, 'F2')
    r = await page.ev(RENAME)
    check('F2 with the cursor on no name asks nothing, and the status line says where to put the cursor',
          [r['open'], (await page.ev(STATUS)).startswith('To rename a name, put the cursor on it in the model text first')], [False, True])
    await page.ev("document.activeElement.blur()")
    await keys_seen(page)
    await key(page, 'F2')
    seen = await keys_seen(page)
    check('F2 with the keyboard out of the text is not the page\'s', [(await page.ev(RENAME))['open'], [k[5] for k in seen]], [False, [False]])


# ---------------------------------------------------------------------------
# The keys
# ---------------------------------------------------------------------------
async def part_keys(page):
    await open_page(page, 1500, 950)
    await page.ev("""(() => {
      window.__said.length = 0;
      const s = document.getElementById('rtmExample'); s.value = 'ab'; s.dispatchEvent(new Event('change', { bubbles: true }));
    })()""")
    await compiled(page)
    done = "window.__said.filter((s) => s.startsWith('Done')).length"

    async def ran(n):
        return await settle(page, done, n)

    async def none_ran():
        """That a key started no run is shown by something that comes after a run would have begun: the page is asked to
        compile, which its worker answers in turn, after the compile a run begins with. How many runs have ended by
        then, and whether one is on."""
        await page.ev("RtmUI.compile().then(() => true)")
        return [await page.ev(done), await page.ev("RtmUI.state.running")]

    # --- Ctrl+Enter runs ----------------------------------------------------------------------------
    await page.ev("document.querySelector('[data-tab=\"model\"]').click()")
    await select_text(page, 5, 5)
    text = await page.ev(TEXT)
    await keys_seen(page)
    await key(page, 'Enter', CTRL)
    check('Ctrl+Enter in the model text runs the model, and types no line into the text',
          [await ran(1), await page.ev(TEXT) == text, [k[5] for k in await keys_seen(page)]], [1, True, [True]])
    await page.ev("document.querySelector('[data-tab=\"time\"]').click(); document.activeElement.blur()")
    await key(page, 'Enter', META)
    check('the Command key with Enter, on another tab with the keyboard nowhere, runs it again', await ran(2), 2)
    await keys_seen(page)
    await key(page, 'Enter', CTRL | ALT)
    check('Ctrl with Alt, which is how a keyboard reports AltGr, is not the page\'s: the key is left alone and nothing runs',
          [[k[5] for k in await keys_seen(page)], await none_ran()], [[False], [2, False]])
    await page.ev("document.getElementById('rtmSaveReady').showModal()")
    await key(page, 'Enter', CTRL)
    check('with a window open over the page the key is the window\'s: nothing runs', await none_ran(), [2, False])
    await page.ev("document.getElementById('rtmSaveReady').close()")
    await page.ev("document.getElementById('rtmRun').disabled = true")
    await key(page, 'Enter', CTRL)
    check('nor while Run is grey', await none_ran(), [2, False])
    await page.ev("document.getElementById('rtmRun').disabled = false")

    # --- Ctrl+S saves ---------------------------------------------------------------------------------
    await page.ev("document.querySelector('[data-tab=\"model\"]').click()")
    await select_text(page, 5, 5)
    await keys_seen(page)
    await key(page, 's', CTRL)
    await settle(page, "window.__saved.length", 1)
    saved = await page.ev("window.__saved.map(({ name, text }) => ({ name, text }))")
    check('Ctrl+S saves the model text: one file, the text as it stands, named .rtm; the browser\'s own Save is not opened',
          [len(saved), saved[0]['text'] == text if saved else None, saved[0]['name'].endswith('.rtm') if saved else None,
           [k[5] for k in await keys_seen(page)]], [1, True, True, [True]])
    check('  and the status line says where it went', await settle(page, STATUS, f'Saved as {saved[0]["name"]}.' if saved else ''),
          f'Saved as {saved[0]["name"]}.' if saved else '')
    await page.ev("document.querySelector('[data-tab=\"time\"]').click(); document.activeElement.blur()")
    await key(page, 's', META)
    check('the Command key with S, from another tab, saves it too', await settle(page, "window.__saved.length", 2), 2)
    await keys_seen(page)
    await key(page, 's', CTRL | SHIFT)
    # The page's handler has had the key when the browser answers: left alone, it began no save.
    check('with Shift as well it is not the page\'s', [[k[5] for k in await keys_seen(page)], await page.ev("window.__saved.length")],
          [[False], 2])

    # --- Ctrl+F: the page's Find where the model text is, the browser's elsewhere -----------------------
    async def ctrl_f(prepare):
        await page.ev(prepare)
        await keys_seen(page)
        await key(page, 'f', CTRL)
        seen = await keys_seen(page)
        got = [seen[0][5] if seen else None, await page.ev("!document.getElementById('rtmFind').hidden"),
               await page.ev("document.activeElement ? document.activeElement.id : ''")]
        await page.ev("document.getElementById('rtmFindClose').click()")
        return got

    check('Ctrl+F in the model text is the page\'s Find', await ctrl_f(
        "document.querySelector('[data-tab=\"model\"]').click(); document.getElementById('rtmText').focus()"), [True, True, 'rtmFindWhat'])
    check('  and on the Model tab with the keyboard in no field', await ctrl_f(
        "document.querySelector('[data-tab=\"model\"]').click(); document.getElementById('rtmFindToggle').focus();"
        " document.activeElement.blur()"), [True, True, 'rtmFindWhat'])
    check('  in another field of the Model tab it is the browser\'s', await ctrl_f(
        "document.getElementById('rtmExample').focus()"), [False, False, 'rtmExample'])
    check('  as it is on any other tab', await ctrl_f(
        "document.querySelector('[data-tab=\"help\"]').click(); document.activeElement.blur()"), [False, False, ''])
    await page.ev("document.querySelector('[data-tab=\"model\"]').click(); document.getElementById('rtmText').focus()")
    await key(page, 'f', CTRL)
    await keys_seen(page)
    await key(page, 'f', CTRL)
    seen = await keys_seen(page)
    check('in the page\'s own Find box Ctrl+F is let through, so that the browser\'s Find is never out of reach',
          [seen[0][5], await page.ev("!document.getElementById('rtmFind').hidden")], [False, True])
    await press(page, '#rtmFindBy')
    await key(page, 'f', CTRL)
    check('  from Replace with it goes back to the Find box', await page.ev("document.activeElement.id"), 'rtmFindWhat')
    await key(page, 'Escape')
    await keys_seen(page)
    await key(page, 'F3')
    await key(page, 'Escape')
    seen = await keys_seen(page)
    check('F3 and Esc in the text with Find shut are not the page\'s', [k[5] for k in seen], [False, False])

    # --- / on the Help tab ---------------------------------------------------------------------------------
    await press(page, '.rtm-tabs [data-tab="help"]')
    await keys_seen(page)
    await key(page, '/')
    check('/ on the Help tab, the keyboard in no field, goes to the Help\'s search',
          [await page.ev("document.activeElement.id"), [k[5] for k in await keys_seen(page)],
           await page.ev("document.getElementById('rtmHelpFind').value")], ['rtmHelpFind', [True], ''])
    await key(page, '/')
    check('  typed in the search itself it is a character like any other', await page.ev("document.getElementById('rtmHelpFind').value"), '/')
    await key(page, 'Escape')
    await press(page, '.rtm-tabs [data-tab="time"]')
    await keys_seen(page)
    await key(page, '/')
    check('  and on another tab it is not the page\'s', [await page.ev("document.activeElement.id"), [k[5] for k in await keys_seen(page)]],
          ['rtmTab-time', [False]])
    check('no key of these opened a box of the browser\'s own', page.dialogs, 0)


# ---------------------------------------------------------------------------
# The Help, as far as other subjects lead to it (its own suite is test-ui-help.py)
# ---------------------------------------------------------------------------
HELP = """(() => ({
  reading: [...document.querySelectorAll('#rtmHelpToc a[aria-current]')].map((a) => a.getAttribute('href')),
}))()"""

# Where an element of the Help stands in what is seen of the text: pixels under the text's top edge.
UNDER = "(() => { const e = %s; const a = document.getElementById('rtmHelpText'); return Math.round(e.getBoundingClientRect().top - a.getBoundingClientRect().top) + 0; })()"


async def at_top(page, ident):
    """Whether a heading of the Help is at the top of what is seen of the text; where it is not, how far under it."""
    u = await page.ev(UNDER % f"document.getElementById('{ident}')")
    return True if isinstance(u, (int, float)) and -1 <= u <= 12 else u


# ---------------------------------------------------------------------------
# A model in a link
# ---------------------------------------------------------------------------
def fnv(data):
    h = 0x811c9dc5
    for b in data:
        h ^= b
        h = (h * 0x01000193) & 0xffffffff
    return f'{h:08x}'


def b64url(data):
    return base64.urlsafe_b64encode(data).decode('ascii').rstrip('=')


def pack(text):
    """A text as an address carries it, made here by Python's zlib and not by the page."""
    data = text.encode('utf-8')
    z = zlib.compressobj(9, zlib.DEFLATED, -15)
    return f'd1.{b64url(z.compress(data) + z.flush())}.{fnv(data)}'


def unpack(packed):
    kind, body, check_ = packed.split('.')
    data = base64.urlsafe_b64decode(body + '=' * (-len(body) % 4))
    raw = zlib.decompress(data, -15) if kind == 'd1' else data
    return raw.decode('utf-8'), fnv(raw) == check_


NOTE = """(() => {
  const $ = (id) => document.getElementById(id);
  return {
    shown: !$('rtmLinkNote').hidden,
    said: $('rtmLinkText').textContent,
    open: !$('rtmLinkOpen').hidden,
    leave: $('rtmLinkLeave').textContent,
    hash: location.hash,
    tab: RtmUI.state.tab,
    example: $('rtmExample').value,
  };
})()"""

MINE = """## A model of the test's own
# Carried in a link: one species that decays to another.

<SETTINGS>
MODE = batch
TEND = 10
TIME_UNIT = second

<SPECIES>
Xq  1.0
Yq  0.0

<REACTIONS>
Xq => Yq, k = 0.3
"""


async def part_links(page):
    await open_page(page, 1500, 950, frag='#example=ab')
    ab = await page.ev("RTM_EXAMPLES.find((e) => e.id === 'ab').text")
    builtin = await page.ev("RTM_DEFAULT_MODEL")
    n = await page.ev(NOTE)
    check('an address ending #example=ab opens the page on that example, on the Model tab, and the part after the # is taken off',
          [await page.ev(TEXT) == ab, n['example'], n['tab'], n['hash'], n['shown'], (await page.ev(STATUS)).startswith('Compiled: 3 species')],
          [True, 'ab', 'model', '', False, True])
    await goto(page, '#example=nosuch')
    n = await when(page, NOTE, shown=True)
    check('an example the page has not is said in a line over the text, with nothing to open, and the text is left',
          [n['shown'], n['said'], n['open'], n['leave'], await page.ev(TEXT) == ab, n['hash']],
          [True, 'The link names an example the page does not have: nosuch.', False, 'Close', True, ''])
    await press(page, '#rtmLinkLeave')
    check('  Close takes the line away', (await page.ev(NOTE))['shown'], False)

    # --- a model text carried in the address ------------------------------------------------------------------
    await goto(page, '#model=' + pack(MINE))
    n = await when(page, NOTE, shown=True)
    lines = len(MINE.split('\n'))
    check('an address that carries a model text does not open it: the text is offered in a line over the model text, measured',
          [n['shown'], n['said'], n['open'], n['leave'], n['hash']],
          [True, f'A link brought a model text, “A model of the test\'s own”: {lines} lines, {len(MINE)} characters. '
                 'It is not in the page until you open it.', True, 'Leave it', ''])
    check('  the text in the page, and what was compiled, are still what was there',
          [await page.ev(TEXT) == ab, await page.ev("RtmUI.state.text") == ab, await page.ev("RtmUI.state.compiled.species.join(' ')"),
           (await page.ev(STATUS)).startswith('Compiled: 3 species')], [True, True, 'A B C', True])
    await press(page, '#rtmLinkLeave')
    n = await page.ev(NOTE)
    check('Leave it lets it go: the line is gone and the text untouched', [n['shown'], await page.ev(TEXT) == ab], [False, True])
    await goto(page, '#model=' + pack(MINE))
    await select_text(page, 0, 0)
    await typed(page, '# a line of my own\n')
    await compiled(page)
    await press(page, '#rtmLinkOpen')
    await until(page, TEXT + ' === ' + json.dumps(MINE))
    await compiled(page)
    n = await when(page, NOTE, shown=False)
    check('Open it is what opens it: the text is the link\'s, and compiled',
          [await page.ev(TEXT) == MINE, n['shown'], n['example'], await page.ev("RtmUI.state.compiled.species.join(' ')")],
          [True, False, '', 'Xq Yq'])
    check('  a text of one\'s own that was there is put aside and offered back, as when a file is opened', await page.ev(
        "[!document.getElementById('rtmAsideNote').hidden, !document.getElementById('rtmBringBack').hidden,"
        " /^Your earlier text, .* was put aside\\.$/.test(document.getElementById('rtmAsideText').textContent)]"), [True, True, True])
    # What is changed from now on is counted from the link's text, and not from the text the page had before it.
    CHANGES = ("(() => { const c = document.getElementById('rtmChanges');"
               " return [!c.hidden, c.hidden ? '' : document.getElementById('rtmChangesSaid').textContent, (RtmUI.state.opened || {}).kind || '']; })()")
    before = await page.ev(CHANGES)
    await select_text(page, 0, 0)
    await typed(page, '# one more line\n')
    after = await settle(page, CHANGES, [True, '1 line added since you opened it from a link.', 'link'])
    check('  changes are counted from the text the link brought: none as it is opened, and a line typed is one line added since',
          [before, after], [[False, '', 'link'], [True, '1 line added since you opened it from a link.', 'link']])
    await undo(page)
    await until(page, TEXT + ' === ' + json.dumps(MINE))
    await compiled(page)

    # --- the address changed under the page ------------------------------------------------------------------------
    await page.ev("location.hash = %s" % json.dumps('#example=mm'))
    n = await when(page, NOTE, example='mm', hash='')
    await compiled(page)
    mm = await page.ev("RTM_EXAMPLES.find((e) => e.id === 'mm').text")
    check('an address typed over the page\'s while it is open is read too', [await page.ev(TEXT) == mm, n['example'], n['hash']], [True, 'mm', ''])
    whole = pack(MINE)
    body = whole.split('.')[1]
    flipped = 'A' if body[20] != 'A' else 'B'
    bad = {
        'a character changed': whole.replace(body, body[:20] + flipped + body[21:]),
        'its end lost': whole[:-12],
        'its check another text\'s': whole[:-8] + fnv(b'another text'),
    }
    out = []
    for name, packed in bad.items():
        await page.ev("location.hash = %s" % json.dumps('#model=' + packed))
        n = await when(page, NOTE, shown=True, hash='')
        out.append([name, n['shown'], n['said'], n['open'], n['leave'], await page.ev(TEXT) == mm, n['hash']])
        await press(page, '#rtmLinkLeave')
        await when(page, NOTE, shown=False)
    whole_said = ('The model in the link could not be read: it is not whole: characters are missing from it or have been changed.'
                  ' Nothing was opened.')
    check('a link with a character changed, its end lost, or another text\'s check is said to be not whole, and nothing is offered',
          out, [[name, True, whole_said, False, 'Close', True, ''] for name in bad])
    await page.ev("location.hash = '#model=hello'")
    n = await when(page, NOTE, shown=True, hash='')
    check('a link written some other way is said to be that',
          [n['said'], n['open']], ['The model in the link could not be read: it is not written in a way this page reads. Nothing was opened.', False])
    await press(page, '#rtmLinkLeave')
    await page.ev("location.hash = %s" % json.dumps('#model=' + pack(mm)))
    n = await when(page, NOTE, shown=True, hash='')
    check('a link to the text already in the page says so', [n['said'], n['open']], ['The model in the link is the text already here.', False])
    await press(page, '#rtmLinkLeave')
    crlf = MINE.replace('\n', '\r\n')
    await page.ev("location.hash = %s" % json.dumps('#model=' + pack(crlf)))
    n = await when(page, NOTE, shown=True, open=True, hash='')
    await press(page, '#rtmLinkOpen')
    await when(page, NOTE, shown=False)
    await compiled(page)
    # A text box ends its lines its own way whatever it is given, so the box alone would not show it: the text is
    # measured, and kept by the page, with its lines ended as the box has them.
    check('a text whose lines end as Windows ends them is measured and opened with them ended as a text box has them',
          [f'{len(MINE.split(chr(10)))} lines, {len(MINE)} characters' in n['said'], await page.ev(TEXT) == MINE,
           await page.ev("RtmUI.state.text === document.getElementById('rtmText').value")], [True, True, True])

    # --- a section of the Help by its address ----------------------------------------------------------------------------
    await goto(page, '#help-keys')
    await when(page, HELP, reading=['#help-keys'])
    check('an address ending in a section of the Help opens the Help at it, and is left as it is',
          [await at_top(page, 'help-keys')] + await page.ev(
              "[RtmUI.state.tab, location.hash, [...document.querySelectorAll('#rtmHelpToc a[aria-current]')].map((x) => x.getAttribute('href'))]"),
          [True, 'help', '#help-keys', ['#help-keys']])

    # --- Copy link ------------------------------------------------------------------------------------------------------
    # From a page whose own address has a part after its #: the link's part is in that one's place, not after it.
    await page.ev("document.querySelector('[data-tab=\"model\"]').click()")
    await press(page, '#rtmCopyLink')
    await until(page, "typeof window.__clip.text === 'string'")
    check('Copy link on a page whose address ends in a section of the Help: the link has its own part after the #, in place of that one',
          [await page.ev("location.hash"), (await page.ev("window.__clip.text") or '').startswith(URL + '#model=d1.')], ['#help-keys', True])
    await goto(page)
    await page.ev("document.querySelector('[data-tab=\"model\"]').click()")
    text = await page.ev(TEXT)
    await press(page, '#rtmCopyLink')
    await settle(page, "typeof window.__clip.text", 'string')
    clip = await page.ev("window.__clip")
    url = clip['text'] or ''
    got, whole_ok = unpack(url.split('#model=')[1]) if '#model=' in url else ('', False)
    check('Copy link, with a text of one\'s own in the page, puts an address on the clipboard that carries the text: Python unpacks it to the same',
          [text == MINE, url.startswith(URL + '#model=d1.'), got == text, whole_ok, clip['old']], [True, True, True, True, 0])
    link_said = f'A link that carries the model text is on the clipboard: an address of {len(url):,} characters.'
    check('  and the status line says so, with the address\'s length', await settle(page, STATUS, link_said), link_said)
    await page.ev("(() => { const s = document.getElementById('rtmExample'); s.value = 'ab'; s.dispatchEvent(new Event('change', { bubbles: true })); })()")
    await compiled(page)
    await press(page, '#rtmCopyLink')
    check('with an example as it comes, the address names the example',
          [await settle(page, "window.__clip.text", URL + '#example=ab'),
           await settle(page, STATUS, 'A link to the example “A → B → C” is on the clipboard.')],
          [URL + '#example=ab', 'A link to the example “A → B → C” is on the clipboard.'])
    await page.ev("(() => { const s = document.getElementById('rtmExample'); s.value = ''; })()")
    await set_text(page, builtin)
    await compiled(page)
    await press(page, '#rtmCopyLink')
    await until(page, "(window.__clip.text || '').includes('#model=')")
    await until(page, STATUS + ".startsWith('A link that carries the model text')")
    url = await page.ev("window.__clip.text")
    status = await page.ev(STATUS)
    got, whole_ok = unpack(url.split('#model=')[1]) if '#model=' in url else ('', False)
    check('the built-in model, which is no example, is carried whole: an address past two thousand characters, which the status line warns of',
          [got == builtin, whole_ok, len(url) > 2000, status.startswith(f'A link that carries the model text is on the clipboard: an address of {len(url):,} characters.'),
           'Some mail and chat programs cut an address that long; Save… and the file are the way round them.' in status],
          [True, True, True, True, True])
    # The address the page wrote, followed.
    await set_text(page, MINE)
    await compiled(page)
    await goto(page, '#' + url.split('#')[1])
    n = await when(page, NOTE, shown=True)
    await press(page, '#rtmLinkOpen')
    await when(page, NOTE, shown=False)
    await compiled(page)
    check('the address the page wrote, followed, offers the model and opens it to the character',
          [n['shown'], n['open'], await page.ev(TEXT) == builtin], [True, True, True])
    # A clipboard that refuses.
    await page.ev("window.__clip.refuseWrite = true; window.__clip.text = null")
    await press(page, '#rtmCopyLink')
    await until(page, "typeof window.__clip.text === 'string'")
    clip = await page.ev("window.__clip")
    check('a browser that will not take a link in the making is handed it made', [clip['by'], (clip['text'] or '').startswith(URL + '#model=d1.')],
          ['writeText', True])
    await page.ev("window.__clip.refuse = true; window.__clip.text = null")
    await press(page, '#rtmCopyLink')
    refused = await settle(page, STATUS, 'The link could not be put on the clipboard: the browser would not allow it.')
    clip = await page.ev("window.__clip")
    check('a browser that refuses the clipboard altogether: the status line says the link could not be put there',
          [clip['text'], clip['old'] > 0, refused],
          [None, True, 'The link could not be put on the clipboard: the browser would not allow it.'])
    await page.ev("window.__clip.refuse = false; window.__clip.refuseWrite = false")
    await set_text(page, '   \n')
    await compiled(page)
    await press(page, '#rtmCopyLink')
    check('with no text there is no link to make', await settle(page, STATUS, 'There is no model text to make a link to.'),
          'There is no model text to make a link to.')
    check('no link opened a box of the browser\'s own', page.dialogs, 0)


# ---------------------------------------------------------------------------
# Small things
# ---------------------------------------------------------------------------
async def part_small(page):
    await open_page(page, 1500, 950)
    # --- the Model tab's bar -----------------------------------------------------------------------------------
    await page.ev("document.querySelector('[data-tab=\"model\"]').click()")
    bar = await page.ev("""(() => {
      const pane = document.querySelector('.rtm-pane[data-pane="model"]');
      const bar = pane.querySelector('.rtm-toolbar');
      const how = pane.querySelector('.rtm-toolbar.rtm-how');
      const find = document.getElementById('rtmFindToggle').getBoundingClientRect();
      const link = document.getElementById('rtmCopyLink').getBoundingClientRect();
      const b = bar.getBoundingClientRect(), h = how.getBoundingClientRect();
      const boxes = ['rtmSyntax', 'rtmLineNumbers'].map((id) => how.contains(document.getElementById(id)));
      return [find.left < link.left && link.right <= b.right + 1 && find.left > b.left + b.width / 2, Math.abs(find.top - link.top) < 2,
        h.top >= b.bottom - 1, boxes, bar.contains(document.getElementById('rtmSyntax'))]; })()""")
    check('the Model tab\'s bar has Find and Copy link among what is done, at its right-hand end, and how the text is shown in a row under it',
          bar, [True, True, True, [True, True], False])
    slots = await page.ev("['model:find', 'model:rename', 'help:search'].map((k) => { const s = document.querySelector(`.kvot-info-slot[data-info-key=\"${k}\"]`);"
                          " return !!s && !!s.querySelector('.info-btn'); })")
    check('Find, the renaming and the Help\'s search each have an (i)', slots, [True, True, True])
    await press(page, '#rtmFindToggle')
    await press(page, '#rtmFind .info-btn')
    await until(page, "!!document.querySelector('#kvot-info-panel .info-panel-more')")
    title = await page.ev("(() => { const p = document.getElementById('kvot-info-panel'); return p ? p.querySelector('.info-panel-title').textContent : null; })()")
    await press(page, '#kvot-info-panel .info-panel-more')
    await when(page, HELP, reading=['#help-find'])
    check('Find\'s (i) opens its panel, whose Read more goes to the Help\'s section on it',
          [bool(title), await page.ev("RtmUI.state.tab"), await at_top(page, 'help-find')],
          [True, 'help', True])
    no_tips = await page.ev("[...document.querySelectorAll('#rtmFind [title], #rtmRename [title], #rtmHelpSide [title], .rtm-tabs-wrap [title],"
                            " #rtmFindToggle[title], #rtmCopyLink[title], #rtmLinkNote [title]')].map((e) => e.id || e.className)")
    check('nothing of the additions has a tooltip', no_tips, [])

    # --- the browser's own tab while a run is on ---------------------------------------------------------------------
    await page.ev("document.querySelector('[data-tab=\"time\"]').click()")
    own = await page.ev("document.title")
    await page.ev("""(() => {
      window.__titles = [];
      new MutationObserver(() => { window.__titles.push(document.title); })
        .observe(document.querySelector('title'), { childList: true, characterData: true, subtree: true });
      window.__hidden = false;
      Object.defineProperty(document, 'hidden', { configurable: true, get: () => window.__hidden });
    })()""")
    status = await run(page)
    await settle(page, 'document.title', own)
    titles = await page.ev("window.__titles")
    during = [t for t in titles if re.fullmatch(r'\d{1,3} % · ' + re.escape(own), t)]
    pcts = [int(t.split(' ')[0]) for t in during]
    check('while a run is on, the browser\'s own tab says how far it has come, and never goes backwards',
          [status.startswith('Done'), len(during) >= 3, pcts == sorted(pcts), all(0 <= p <= 100 for p in pcts)], [True, True, True, True])
    check('  and has the page\'s own title back when it ends in sight', [await page.ev("document.title"), titles[-1] if titles else None], [own, own])
    # Out of sight when it ends: the title says how it ended, until the page is looked at.
    await page.ev("window.__titles.length = 0; window.__hidden = true; document.dispatchEvent(new Event('visibilitychange'))")
    await run(page)
    check('a run that ends while the page is out of sight leaves Done in the tab\'s title', await settle(page, 'document.title', 'Done · ' + own),
          'Done · ' + own)
    await page.ev("window.__hidden = false; document.dispatchEvent(new Event('visibilitychange'))")
    check('  until the page is looked at again', await page.ev("document.title"), own)
    await page.ev("window.__hidden = true; document.dispatchEvent(new Event('visibilitychange'))")
    since = await page.ev('window.__said.length')
    await press(page, '#rtmRun')
    await until(page, "/^\\d+ % · /.test(document.title)")
    await press(page, '#rtmStop')
    ended = await said_since(page, since) or ''
    check('one stopped out of sight leaves Stopped', [ended.split(' ')[0].rstrip(':.,'), await settle(page, 'document.title', 'Stopped · ' + own)],
          ['Stopped', 'Stopped · ' + own])
    await page.ev("window.__hidden = false; document.dispatchEvent(new Event('visibilitychange'))")

    # --- what a compile warns of -------------------------------------------------------------------------------------------
    await page.ev("document.querySelector('[data-tab=\"model\"]').click()")
    odd = '<SETTINGS>\nMODE = transport\nCELLS = 4\nLENGTH = 1\nDIFFUSION = 1\nLEFT = robin\nRIGHT = neumann\n\n<SPECIES>\nA 1 D=1e-9\n\n<REACTIONS>\nA => , k = 1\n'
    note = "[document.getElementById('rtmProblems').hidden, document.querySelectorAll('#rtmModelNote li').length > 0]"
    await set_text(page, odd)
    await compiled(page)
    warned = await page.ev(note)
    await set_text(page, odd.replace('A => ,', 'A => Q,'))
    await until(page, "document.getElementById('rtmStatus').textContent.startsWith('The model does not compile')")
    check('what one text was warned of is not said of the next, which does not compile', [warned, await page.ev(
        "[...document.querySelectorAll('#rtmModelNote li')].map((l) => [l.className, l.textContent])")],
          [[False, True], [['error', 'Line 13: Q is not in <SPECIES>, where each species has a line. Add Q to <SPECIES>']]])

    # --- a phone ---------------------------------------------------------------------------------------------------------
    await size(page, 390, 844, mobile=True)
    await page.ev("document.querySelector('[data-tab=\"model\"]').click()")
    if await page.ev("document.getElementById('rtmFind').hidden"):
        await page.ev("document.getElementById('rtmFindToggle').click()")
    phone = await settle(page, """(() => {
      const w = document.documentElement.clientWidth;
      const out = [...document.querySelectorAll('#rtmFind input, #rtmFind button, #rtmFind label')]
        .filter((e) => { const r = e.getBoundingClientRect(); return r.width && (r.left < -0.5 || r.right > w + 0.5); }).map((e) => e.id || e.textContent.trim());
      const sizes = ['rtmFindWhat', 'rtmFindBy'].map((id) => parseFloat(getComputedStyle(document.getElementById(id)).fontSize));
      const one = [...document.querySelectorAll('#rtmFind .rtm-btn')].filter((b) => b.getBoundingClientRect().height > 30).map((b) => b.textContent);
      return [matchMedia('(pointer: coarse)').matches, out, sizes, one, document.documentElement.scrollWidth <= window.innerWidth]; })()""",
                         [True, [], [16, 16], [], True])
    check('on a phone 390 px wide Find\'s bar is within the screen, its fields 16 px so that a tap does not zoom the page, no button\'s words on two lines',
          phone, [True, [], [16, 16], [], True])
    await page.ev("document.getElementById('rtmFindClose').click(); document.querySelector('[data-tab=\"help\"]').click()")
    check('  the Help\'s search is 16 px too, and the page no wider than the screen', await settle(
        page, "[parseFloat(getComputedStyle(document.getElementById('rtmHelpFind')).fontSize), document.documentElement.scrollWidth <= window.innerWidth]",
        [16, True]), [16, True])
    await size(page, 1500, 950)


# A menu of the page's own, open: a popover, which hides itself by the browser's rules.
def menu_open(ident):
    return f"document.getElementById('{ident}').matches(':popover-open')"


async def part_menus(page):
    await open_page(page, 1500, 950)
    export = '[popovertarget="rtmExportTime"]'
    is_open = menu_open('rtmExportTime')
    # --- a scroll that leaves the menu's button where it is ------------------------------------------------------
    # A field too narrow for what is typed in it scrolls that back as the keyboard leaves it, after the press on the button.
    # (Firefox scrolls it too, and tells nobody.)
    await fill(page, '#rtmYFrom', '123456789012345678901234567890123456789012345678901234567890')
    await page.ev("(() => { window.__scrolls = []; document.addEventListener('scroll', (e) => window.__scrolls.push(e.target.id || e.target.nodeName), true); })()")
    await press(page, export)
    await until(page, 'window.__scrolls.length > 0', limit=10)
    await frames(page, 4)
    check('a menu opened just after a long number was typed in a narrow field stays open, whatever that field scrolls',
          [set(await page.ev('window.__scrolls')) <= {'rtmYFrom'}, await page.ev(is_open)], [True, True])
    # When that scroll comes is the browser's to say: before the menu is open, often. One that comes after it, for certain.
    await page.ev("(() => { window.__scrolls = []; const e = document.getElementById('rtmYFrom'); e.scrollLeft = e.scrollLeft ? 0 : 40; })()")
    await until(page, 'window.__scrolls.length > 0', limit=10)
    await frames(page, 2)
    check('  and when the field scrolls with the menu open', [await page.ev('[...new Set(window.__scrolls)]'), await page.ev(is_open)], [['rtmYFrom'], True])
    await key(page, 'Escape')
    check('  and Escape shuts it', await settle(page, is_open, False), False)
    await twice(page, export, is_open)
    check('its button pressed twice in a hurry has it open, not opened and shut', await page.ev(is_open), True)
    await key(page, 'Escape')
    info = '.kvot-info-slot[data-info-key="sec:model"] button'
    shown = f"document.querySelector({json.dumps(info)}).getAttribute('aria-expanded')"
    await twice(page, info, shown + " === 'true'")
    check('  and so has an (i) its panel', await page.ev(shown), 'true')
    await twice(page, info, shown + " === 'false'", apart=700)
    check('  which one press shuts, and another in no hurry opens again', await page.ev(shown), 'true')
    await press(page, info)
    await settle(page, shown, 'false')
    # --- and where its button goes ------------------------------------------------------------------------------------
    # Open, how far under its button, how far their right edges are apart.
    stands = """(() => { const m = document.getElementById('rtmExportTime'), b = document.querySelector('[popovertarget="rtmExportTime"]').getBoundingClientRect(), r = m.getBoundingClientRect();
      return m.matches(':popover-open') ? [Math.round(r.top - b.bottom), Math.round(r.right - b.right)] : 'shut'; })()"""
    low = "document.querySelector('[popovertarget=\"rtmExportTime\"]').getBoundingClientRect().top"
    await press(page, export)
    await until(page, is_open)
    was = await page.ev(low)
    first = await settle(page, stands, [4, 0])
    # Lower by a line and more, as a longer message over the tab has it: nothing has been scrolled.
    await page.ev("document.querySelector('.rtm-pane:not([hidden])').style.paddingTop = '60px'")
    check('a menu stands under its button, and goes with it when that comes to stand lower',
          [first, await page.ev(low) > was + 20, await settle(page, stands, [4, 0])], [[4, 0], True, [4, 0]])
    await page.ev("document.querySelector('.rtm-pane:not([hidden])').style.paddingTop = ''")
    await size(page, 1200, 520)
    check('  and in a window of another size', await settle(page, stands, [4, 0]), [4, 0])
    # The tab scrolled: a little way, and until the button is out of sight.
    scrolled = """((far) => { let e = document.querySelector('[popovertarget="rtmExportTime"]');
      while (e && !(e.scrollHeight > e.clientHeight + 40 && /auto|scroll/.test(getComputedStyle(e).overflowY))) e = e.parentElement;
      if (!e) return false; e.scrollTop = far; return e.scrollTop > 0; })"""
    was = await page.ev(low)
    check('  and with the tab scrolled a little', [await page.ev(f'{scrolled}(12)'), await page.ev(low) < was - 8, await settle(page, stands, [4, 0])], [True, True, [4, 0]])
    check('with the button scrolled out of sight it is shut', [await page.ev(f'{scrolled}(1e5)'), await settle(page, stands, 'shut')], [True, 'shut'])
    # A key opens it wherever the button is: the keyboard may be on one that is under the site's header.
    await page.ev("document.querySelector('[popovertarget=\"rtmExportTime\"]').focus({ preventScroll: true })")
    await key(page, 'Enter')
    opened = await until(page, is_open)
    await frames(page, 6)
    check('  but opened by a key while it is out of sight it stays', [opened, await page.ev(is_open)], [True, True])
    await key(page, 'Escape')
    await page.ev(f'{scrolled}(0)')
    # No room under the button: above it. No room there either: over it, and open.
    await size(page, 1500, 950)
    await page.ev(f"document.querySelector('.rtm-pane:not([hidden])').style.paddingTop = `${{innerHeight - 90 - {low}}}px`")
    await press(page, export)
    await until(page, is_open)
    above = """(() => { const m = document.getElementById('rtmExportTime').getBoundingClientRect(), b = document.querySelector('[popovertarget="rtmExportTime"]').getBoundingClientRect();
      return [b.bottom + m.height > innerHeight, Math.round(b.top - m.bottom)]; })()"""
    check('with no room for it under the button it stands above', await settle(page, above, [True, 4]), [True, 4])
    await key(page, 'Escape')
    await page.ev("document.querySelector('.rtm-pane:not([hidden])').style.paddingTop = ''")
    await size(page, 1200, 300)
    await press(page, export)
    await until(page, is_open)
    await frames(page, 6)
    check('  and in a window too low for it to stand beside its button it is open all the same',
          await page.ev("""(() => { const m = document.getElementById('rtmExportTime'); const r = m.getBoundingClientRect(); return [m.matches(':popover-open'), r.top >= 0]; })()"""), [True, True])
    await key(page, 'Escape')


# What the examples are, as the page has them.
EXAMPLES = "RtmUI.EXAMPLES.map((e) => ({ id: e.id, group: e.group, label: e.label, card: e.card, tab: (e.view || {}).tab || 'time' }))"
# The cards on show in the window, in their order, by the name each has.
CARDS = "[...document.querySelectorAll('#rtmGalleryBody .rtm-card:not(.earlier) .rtm-card-title')].map((e) => e.textContent)"
# The texts put aside, after the reader's own models.
EARLIER = "[...document.querySelectorAll('#rtmGalleryBody .rtm-card.earlier .rtm-card-title')].map((e) => e.textContent)"
# The reader's own models as the browser has them: each one's name, its text, and whether it has a picture.
HELD = "RtmLibrary.openStore().all().then((all) => all.map((m) => [m.name, m.text, !!m.picture]))"
SAID = "document.getElementById('rtmGallerySaid').textContent"
OPEN = "document.getElementById('rtmGallery').open"


async def part_start(page):
    await open_page(page, 1500, 950)
    first = await settle(page, """(() => { const b = document.getElementById('rtmStart'); return [RtmUI.state.tab, !b.hidden && b.offsetHeight > 0,
      document.querySelectorAll('#rtmStartCards .rtm-card').length, document.getElementById('rtmStartAll').textContent,
      [...document.querySelectorAll('#rtmStartCards img')].filter((i) => i.complete && i.naturalWidth > 0).length]; })()""",
                         ['time', True, 4, 'All 44 examples…', 3])
    check('where nothing has been run, Against time has a new model and three of the examples to start from, each with its picture, and the way to them all',
          first, ['time', True, 4, 'All 44 examples…', 3])
    within = await page.ev("""(() => { const p = document.getElementById('rtmStart').closest('.rtm-pane').getBoundingClientRect();
      const b = document.getElementById('rtmStartAll').getBoundingClientRect(); return b.bottom <= Math.min(p.bottom, innerHeight); })()""")
    check('  all of it in sight in a window of 1500 by 950', within)
    # --- one pressed ------------------------------------------------------------------------------------------------
    want = await page.ev("(() => { const e = RtmUI.EXAMPLES.find((x) => x.id === document.querySelector('#rtmStartCards .rtm-card + .rtm-card').dataset.id);"
                         " return { id: e.id, label: e.label, tab: (e.view || {}).tab || 'time' }; })()")
    since = await page.ev('window.__said.length')
    await press(page, '#rtmStartCards .rtm-card + .rtm-card')
    ended = await said_since(page, since) or ''
    await until(page, "RtmUI.state.tab !== 'model'")
    got = await page.ev("[document.getElementById('rtmText').value === RtmUI.EXAMPLES.find((e) => e.id === %s).text, document.getElementById('rtmExample').value,"
                        " RtmUI.state.tab]" % json.dumps(want['id']))
    check('one pressed is opened and run, and the tab it opens on shown', [ended.startswith('Done')] + got, [True, True, want['id'], want['tab']])
    check('  and what it draws is in its place', await settle(page, "document.getElementById('rtmStart').hidden && document.querySelectorAll('#rtmChartTime .scatterlayer .trace').length > 0", True))
    # --- a text not run ---------------------------------------------------------------------------------------------
    await page.ev("document.querySelector('[data-tab=\"model\"]').click()")
    await page.ev("(() => { const e = document.getElementById('rtmExample'); e.value = 'ab'; e.dispatchEvent(new Event('change', { bubbles: true })); })()")
    await compiled(page)
    await page.ev("document.querySelector('[data-tab=\"time\"]').click()")
    check('another example chosen and not run, they are there again', await settle(page, "document.getElementById('rtmStart').hidden", False), False)
    await run(page)
    check('  until it is', await settle(page, "document.getElementById('rtmStart').hidden", True), True)
    # --- by the keyboard ----------------------------------------------------------------------------------------------
    where = "[RtmUI.state.tab, document.activeElement.getAttribute('role'), document.activeElement.dataset.tab]"
    for before, tab, begin, name, what in (
            ('tracer', 'time', '#rtmStartCards .rtm-card + .rtm-card', want['id'], 'one opened by the keyboard goes with the rest as it is run: the keyboard goes on from the tab that is shown'),
            ('ab', 'time', '#rtmStartAll', 'pourbaix', '  and so it does from the window of them all, opened from there'),
            ('tracer', 'model', '.rtm-pane[data-pane="model"] [data-on-click="rtm:gallery"]', 'pourbaix', '  or from the Model tab, which is then out of sight')):
        await page.ev("(() => { const e = document.getElementById('rtmExample'); e.value = '%s'; e.dispatchEvent(new Event('change', { bubbles: true })); })()" % before)
        await compiled(page)
        await page.ev(f"document.querySelector('[data-tab=\"{tab}\"]').click()")
        await settle(page, f"!!document.querySelector('{begin}').getClientRects().length", True)
        await page.ev(f"document.querySelector('{begin}').focus()")
        await key(page, ' ')
        if 'card' not in begin:
            await until(page, OPEN)
            await page.ev(f"document.querySelector('#rtmGalleryBody .rtm-card[data-id=\"{name}\"]').focus()")
            await key(page, ' ')
        opens = await page.ev("((RtmUI.EXAMPLES.find((e) => e.id === '%s').view || {}).tab) || 'time'" % name)
        check(what, await settle(page, where, [opens, 'tab', opens]), [opens, 'tab', opens])


async def part_gallery(page):
    # --- two presses in a hurry, the second on what the first has brought under the pointer --------------------------------
    await open_page(page, 1500, 950)
    await twice(page, '#rtmStartAll', OPEN)
    at = await page.ev("(() => { const r = document.getElementById('rtmStartAll').getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; })()")
    check('the button for all the examples pressed twice in a hurry: the window is open, and the card that came up under the pointer is not opened',
          [await page.ev(OPEN), await page.ev(f"!!document.elementFromPoint({at[0]}, {at[1]}).closest('.rtm-card')"), await page.ev('RtmUI.state.text === RTM_DEFAULT_MODEL && !RtmUI.state.result')],
          [True, True, True])
    card = '#rtmGalleryBody .rtm-card[data-id="ab"]'
    await page.ev("""((c) => { const b = document.createElement('button'); b.id = 'testUnder'; window.__under = 0; b.onclick = () => { window.__under++; };
      b.style.cssText = `position: fixed; z-index: 15; left: ${c.left}px; top: ${c.top}px; width: ${c.width}px; height: ${c.height}px`; document.body.append(b); })"""
                  f"(document.querySelector('{card}').getBoundingClientRect())")
    ab = "RtmUI.state.text === RtmUI.EXAMPLES.find((e) => e.id === 'ab').text"
    await twice(page, card, f'!({OPEN})')
    check('a card pressed twice in a hurry: its example is opened, and what lay under the window is not pressed',
          [await page.ev(OPEN), await page.ev(ab), await page.ev('window.__under')], [False, True, 0])
    await twice(page, '#testUnder', 'window.__under === 1')
    check('  but twice on one and the same thing counts twice', await page.ev('window.__under'), 2)
    await press(page, '#rtmGalleryGo')
    await until(page, OPEN)
    await twice(page, card, f'!({OPEN})', apart=700)
    check('  and so does a second press that was in no hurry, though the browser counts it to the first', await page.ev('window.__under'), 3)
    await close_page(page)

    await open_page(page, 1500, 950)
    examples = await page.ev(EXAMPLES)
    await press(page, '#rtmGalleryGo')
    await until(page, OPEN)
    shown = await page.ev("""[...document.querySelectorAll('#rtmGalleryBody .rtm-gallery-part')].map((p) => [p.querySelector('h3').textContent,
      [...p.querySelectorAll('.rtm-card')].map((c) => [c.dataset.id, c.querySelector('.rtm-card-title').textContent, c.querySelector('.rtm-card-said').textContent])])""")
    groups = list(dict.fromkeys(e['group'] for e in examples))
    want = [[g, [[e['id'], e['label'], e['card']] for e in examples if e['group'] == g]] for g in groups]
    check('the window has every example under its kind, in the set\'s own order, each with its name and its sentence',
          [len(examples), len(groups), shown], [44, 12, want])
    # Each picture is there, of the shape the card gives it; an example without one says what its text holds.
    pics = await page.ev("""Promise.all([...document.querySelectorAll('#rtmGalleryBody .rtm-card')].map(async (c) => {
      const i = c.querySelector('img');
      if (!i) return [c.dataset.id, c.querySelector('.rtm-card-pic.facts') ? c.querySelector('.rtm-card-pic').children.length : 0];
      const p = new Image(); p.src = i.src; try { await p.decode(); } catch (e) { return [c.dataset.id, 'no picture']; }
      return [c.dataset.id, Math.abs(p.naturalWidth / p.naturalHeight - 1.6) < 0.02]; }))""")
    check('every picture is there, one shape all, but for the example that opens on a table, which says what its text holds',
          [p for p in pics if p[1] is not True], [['carbonate', 3]])
    wide = await page.ev("""(() => { const b = document.getElementById('rtmGalleryBody'); const r = b.getBoundingClientRect();
      const rows = new Map(); for (const c of b.querySelectorAll('.rtm-card')) { const y = Math.round(c.getBoundingClientRect().top); rows.set(y, (rows.get(y) || 0) + 1); }
      return [Math.max(...rows.values()), rows.size, b.scrollWidth <= b.clientWidth]; })()""")
    check('six to a row in a wide window, small kinds side by side, nothing beyond its edge', wide, [6, 9, True])
    check('the keyboard is in the box to look for one in', await page.ev("document.activeElement.id"), 'rtmGalleryFind')

    # --- looked for ---------------------------------------------------------------------------------------------------
    await typed(page, 'iron')
    found = await page.ev(CARDS)
    holds = await page.ev("""[...document.querySelectorAll('#rtmGalleryBody .rtm-card')].every((c) => { const e = RtmUI.EXAMPLES.find((x) => x.id === c.dataset.id);
      return [e.label, e.card, e.about, e.reference || '', e.text].join(' ').toLowerCase().includes('iron'); })""")
    missed = await page.ev("""RtmUI.EXAMPLES.filter((e) => [e.label, e.card, e.group, e.about, e.reference || '', e.text].join(' ').toLowerCase().includes('iron')).length""")
    named = [i for i, t in enumerate(found) if 'iron' in t.lower()]
    check('a word typed leaves the examples that have it, those named by it first', [holds, len(found), named], [True, missed, list(range(len(named)))])
    await fill(page, '#rtmGalleryFind', 'zebra')
    check('  and where none has it, says so', await page.ev("(document.querySelector('.rtm-gallery-none') || {}).textContent"), 'No example has that in it.')
    await key(page, 'Escape')
    check('Escape takes the word away, and the window stays with all of them',
          [await page.ev(OPEN), await page.ev("document.getElementById('rtmGalleryFind').value"), len(await page.ev(CARDS))], [True, '', len(examples)])
    await page.ev("(() => { const e = document.getElementById('rtmGalleryGroup'); e.value = 'Transport'; e.dispatchEvent(new Event('change', { bubbles: true })); })()")
    check('one kind chosen, those of that kind', await page.ev(CARDS), [e['label'] for e in examples if e['group'] == 'Transport'])
    await page.ev("(() => { const e = document.getElementById('rtmGalleryGroup'); e.value = ''; e.dispatchEvent(new Event('change', { bubbles: true })); })()")

    # --- its two lists, and the ways out ---------------------------------------------------------------------------------
    await fill(page, '#rtmGalleryFind', 'iron')
    await page.ev("document.getElementById('rtmGalleryTabExamples').focus()")
    await key(page, 'ArrowRight')
    tabs = "[...document.querySelectorAll('#rtmGallery [role=tab]')].map((b) => [b.getAttribute('aria-selected'), b.tabIndex, b === document.activeElement])"
    check('the arrow keys go between Examples and Your models', await page.ev(tabs), [['false', -1, False], ['true', 0, True]])
    await key(page, 'ArrowLeft')
    check('  and back, with what was looked for there', [await page.ev(tabs), await page.ev("document.getElementById('rtmGalleryFind').value"), len(await page.ev(CARDS))],
          [[['true', 0, True], ['false', -1, False]], 'iron', len(found)])
    await key(page, 'Escape')
    check('Escape shuts the window', await settle(page, OPEN, False), False)
    await press(page, '#rtmGalleryGo')
    await until(page, OPEN)
    await fill(page, '#rtmGalleryFind', '')
    await key(page, 'Escape')
    check('  and from the box, where nothing is typed in it', await settle(page, OPEN, False), False)
    await press(page, '#rtmGalleryGo')
    await until(page, OPEN)
    for kind in ('mousePressed', 'mouseReleased'):
        await page.call('Input.dispatchMouseEvent', {'type': kind, 'x': 12, 'y': 500, 'button': 'left', 'clickCount': 1}, session=page.sid)
    check('  and so does a press beside it', await settle(page, OPEN, False), False)

    # --- one opened, over a run that is on ---------------------------------------------------------------------------------
    await press(page, '#rtmRun')
    await until(page, 'RtmUI.state.running')
    await press(page, '#rtmGalleryGo')
    await fill(page, '#rtmGalleryFind', 'brusselator')
    await press(page, '#rtmGalleryBody .rtm-card[data-id="brusselator"]')
    ended = await until(page, "!!RtmUI.state.result && !RtmUI.state.running && RtmUI.state.ran.text === RtmUI.EXAMPLES.find((e) => e.id === 'brusselator').text")
    got = await page.ev("[document.getElementById('rtmText').value === RtmUI.EXAMPLES.find((e) => e.id === 'brusselator').text, RtmUI.state.tab,"
                        " document.getElementById('rtmGallery').open, document.getElementById('rtmStatus').textContent.slice(0, 4)]")
    check('one pressed while a run is on: that is stopped, the example opened and run, and its tab shown', [ended] + got, [True, True, 'time', False, 'Done'])
    # One whose run takes a while: its tab is there to watch it on.
    await page.ev("document.querySelector('[data-tab=\"model\"]').click()")
    await press(page, '#rtmGalleryGo')
    await fill(page, '#rtmGalleryFind', 'redox plume')
    await press(page, '#rtmGalleryBody .rtm-card[data-id="redoxplume"]')
    await until(page, 'RtmUI.state.running')
    got = await page.ev('[RtmUI.state.running, RtmUI.state.tab]')
    check('  from the Model tab, before that run is done', got, [True, next(e['tab'] for e in examples if e['id'] == 'redoxplume')])
    await press(page, '#rtmStop')
    await until(page, '!RtmUI.state.running')
    await page.ev("(() => { const e = document.getElementById('rtmExample'); e.value = 'brusselator'; e.dispatchEvent(new Event('change', { bubbles: true })); })()")
    await compiled(page)
    await press(page, '#rtmGalleryGo')
    await until(page, OPEN)
    await fill(page, '#rtmGalleryFind', '')
    check('the one in the page is marked, and no other', await page.ev("[...document.querySelectorAll('#rtmGalleryBody .rtm-card.open')].map((c) => [c.dataset.id, c.querySelector('.rtm-card-open').textContent])"),
          [['brusselator', 'in the page']])

    # --- a phone -----------------------------------------------------------------------------------------------------------
    await size(page, 390, 844, mobile=True)
    phone = await page.ev("""(() => { const w = document.documentElement.clientWidth;
      const out = [...document.querySelectorAll('#rtmGallery input:not([hidden]), #rtmGallery select, #rtmGallery button, #rtmGallery .rtm-card')]
        .filter((e) => { const r = e.getBoundingClientRect(); return r.width && (r.left < -0.5 || r.right > w + 0.5); }).map((e) => e.id || e.className);
      const card = document.querySelector('#rtmGalleryBody .rtm-card'), pic = card.querySelector('.rtm-card-pic').getBoundingClientRect(), t = card.querySelector('.rtm-card-title').getBoundingClientRect();
      return [out, ['rtmGalleryFind', 'rtmGalleryGroup'].map((id) => parseFloat(getComputedStyle(document.getElementById(id)).fontSize)),
        document.getElementById('rtmGallery').getBoundingClientRect().width === w, pic.right <= t.left]; })()""")
    check('on a phone the window is the screen, nothing beyond its edge, its fields 16 px, a card\'s picture beside its words', phone, [[], [16, 16], True, True])
    await size(page, 1500, 950)


# What the tab in sight shows once nothing is being worked out: the chart drawn on it, whether that is as wide as its box
# and of a height to be read; or, where a view is a table, its rows. '' while something is still on, or nothing is drawn.
ON_SHOW = """(() => { const s = RtmUI.state;
  if (s.running || s.swBusy || s.dgBusy || s.fitBusy || s.unBusy || s.dgBoundsAsked || s.dgLadderAsked) return '';
  const pane = document.querySelector('.rtm-pane:not([hidden])');
  const plot = [...pane.querySelectorAll('.js-plotly-plot')].find((p) => p.offsetHeight && p.data
    && p.data.some((t) => [t.x, t.y, t.z, t.a, t.values].some((v) => v && v.length)));
  if (!plot) { const t = [...pane.querySelectorAll('table')].find((e) => e.offsetHeight && e.rows.length > 3); return t ? 'a table' : ''; }
  const svg = plot.querySelector('.main-svg').getBoundingClientRect();
  const box = plot.getBoundingClientRect();
  return Math.abs(svg.width - box.width) > 1.5 ? `${plot.id}: ${svg.width} px wide in a box of ${box.width}` : svg.height < 200 ? `${plot.id}: ${svg.height} px high` : 'a chart'; })()"""


# What an example's view asks for that the page has not got, once all of it is worked out: [what, what the page has, what was
# asked]. A sweep of the wrong number draws a chart as well as one of the right number does.
ASKED = """((id) => { const s = RtmUI.state, v = RtmUI.EXAMPLES.find((e) => e.id === id).view || {}, off = [];
  const el = (i) => document.getElementById(i);
  const same = (what, got, want) => { if (JSON.stringify(got) !== JSON.stringify(want)) off.push([what, got, want]); };
  const box = (i, want) => { if (typeof want === 'boolean') same(i, el(i).checked, want); };
  const each = (of, got, want) => { for (const [k, w] of Object.entries(want)) same(`${of} ${k}`, got(k), w); };
  if (v.picked) same('picked', [...s.picked].sort(), [...v.picked].sort());
  if ('cell' in v) { same('cell', s.cell, v.cell); same('Cell', el('rtmCell').value, String(v.cell)); }
  same('cells', s.cells, v.cells || ''); same('time in', s.timeIn, v.timeIn || ''); same('unit', s.concUnit, v.unit || '');
  same('from', s.yFrom, v.yFrom || ''); box('rtmLogT', v.logT); box('rtmLogY', v.logY);
  const { log, ...profile } = v.profile || {}; box('rtmProfileLog', log);
  each('profile', (k) => (k === 'from' ? s.profileYFrom : s[`profile${k[0].toUpperCase()}${k.slice(1)}`]), profile);
  const { logT: gradT, ...grad } = v.grad || {}; box('rtmGradLogT', gradT);
  each('gradient', (k) => s[`grad${k[0].toUpperCase()}${k.slice(1)}`], grad);
  const { logT: compT, ...comp } = v.comp || {}; box('rtmCompLogT', compT);
  each('composition', (k) => s[`comp${k[0].toUpperCase()}${k.slice(1)}`], comp);
  const { x, y, el: of, ...dg } = v.dg || {};
  each('diagram', (k) => s.dg[k], { ...dg, ...(of ? { el: of } : {}) }); each('across', (k) => s.dg.x[k], x || {}); each('up', (k) => s.dg.y[k], y || {});
  each('sweep', (k) => s.sw[k], v.sw || {});
  if (v.sw) same('sweep, in its menus', ['rtmSwWhat', 'rtmSwWhat2', 'rtmSwCell'].map((i) => el(i).value), [v.sw.what, v.sw.what2, String(v.sw.cell)]);
  if (v.fit) same('fit', s.fit, { params: v.fit.params, off: v.fit.off || [] });
  const { logT: unT, logY: unY, ...unc } = v.unc || {}; box('rtmUnLogT', unT); box('rtmUnLogY', unY);
  each('uncertainty', (k) => s.unc[k], unc);
  const { db, fill, ...inv } = v.pqInv || {};
  each('inverse model', (k) => RtmUI.pq.inv[k], inv); if (db) same('database', RtmUI.pq.db, db);
  return off; })"""


async def part_examples(page):
    await open_page(page, 1500, 950)
    examples = await page.ev(EXAMPLES)
    # First the one that is drawn into the rock beside a fracture, on a page where nothing has been drawn yet.
    order = sorted(examples, key=lambda e: e['id'] != 'rockdiffusion')
    off, tables, others, begins = [], [], [], {}
    for e in order:
        await page.ev("document.getElementById('rtmGalleryGo').click()")
        await until(page, OPEN)
        await page.ev("document.querySelector('#rtmGalleryBody .rtm-card[data-id=\"%s\"]').click()" % e['id'])
        ran = await until(page, "!!RtmUI.state.result && !RtmUI.state.running && RtmUI.state.ran.text === RtmUI.EXAMPLES.find((x) => x.id === '%s').text"
                                " && RtmUI.state.tab === '%s'" % (e['id'], e['tab']))
        shown = ''
        end = time.monotonic() + LIMIT
        while ran is True and time.monotonic() < end:
            # What is drawn before a diagram's lines are found, say, is drawn again: it is asked for until it is as it should be.
            shown = await page.ev(ON_SHOW)
            if shown in ('a chart', 'a table'):
                break
            await asyncio.sleep(ASK)
        if shown == 'a table':
            tables.append(e['id'])
        elif shown != 'a chart':
            off.append([e['id'], e['tab'], await page.ev('RtmUI.state.tab'), shown or 'nothing drawn', (await page.ev(STATUS))[:90]])
        if e['tab'] == 'time' and await page.ev("document.getElementById('rtmLogT').checked"):
            begins[e['id']] = await page.ev("(() => { const p = document.getElementById('rtmChartTime'), a = p._fullLayout.xaxis;"
                                            " return [a.range[0], [...p.querySelectorAll('.xtick text')].some((t) => Math.abs(a.p2d(t.getBoundingClientRect().left"
                                            " + t.getBoundingClientRect().width / 2 - p.getBoundingClientRect().left - a._offset) / 10 ** a.range[0] - 1) < 0.05)]; })()")
        other = await page.ev(f'{ASKED}({json.dumps(e["id"])})')
        if other:
            others.append([e['id'], other])
    check('every example, pressed in the window, runs and draws something on the tab it opens on, as wide as its box', [len(order), off], [44, []])
    check('  but for the one that opens on a table', tables, ['carbonate'])
    check('  and all of it is what the example asks for: the species, the cell, what is varied, what is fitted, what is drawn', others, [])
    check('  a log time axis begins at a power of ten, and has it written there', [begins, sorted(begins)],
          [{i: [round(b[0]), True] for i, b in begins.items()}, ['farfield', 'releasehistory', 'robertson', 'u238chain']])


# A choice made in a menu, as a reader makes it: the value set, and the page told. What the menu then has.
def chosen(ident, value):
    return ("((i, v) => { const e = document.getElementById(i); e.value = v; e.dispatchEvent(new Event('change', { bubbles: true })); return e.value; })"
            f'({json.dumps(ident)}, {json.dumps(str(value))})')


async def part_choices(page):
    await open_page(page, 1500, 950)
    # --- the page loaded again on a tab ----------------------------------------------------------------------------------
    # The tab is drawn before the text is compiled: with no model yet, a cell chosen is not held to a model of one cell.
    places = [('composition', {'rtmCompCell': '5', 'rtmCompBudgetOf': 'species:H+'}), ('diagram', {'rtmDgCell': '4'}),
              ('sweep', {'rtmSwCell': '3', 'rtmSwWhat2': 'setting:TEND'}), ('uncertainty', {'rtmUnCell': '6'})]
    got = {}
    for tab, menus in places:
        await page.ev(f"document.querySelector('[data-tab=\"{tab}\"]').click()")
        made = {i: await page.ev(chosen(i, v)) for i, v in menus.items()}
        await goto(page)
        got[tab] = [await page.ev('RtmUI.state.tab'), made, {i: await page.ev(f"document.getElementById('{i}').value") for i in menus}]
    check('what was chosen on Composition, Diagrams, Sweeps and Uncertainty is still chosen when the page is loaded again on that tab',
          got, {tab: [tab, menus, menus] for tab, menus in places})

    # --- a text that does not compile ---------------------------------------------------------------------------------------
    text = await page.ev('RtmUI.state.text')
    await page.ev(chosen('rtmSwWhat', 'initial:H+'))
    await page.ev("document.querySelector('[data-tab=\"model\"]').click()")
    await set_text(page, text.replace('<SPECIES>', '<SPECIE>'))
    said = await compiled(page)
    await page.ev("document.querySelector('[data-tab=\"sweep\"]').click()")
    menu = await page.ev("[...document.getElementById('rtmSwWhat').options].map((o) => o.textContent)")
    await fill(page, '#rtmSwValues', '1e-8, 1e-7')
    await page.ev("document.getElementById('rtmSwValues').dispatchEvent(new Event('change', { bubbles: true }))")
    await page.ev("document.querySelector('[data-tab=\"model\"]').click()")
    await set_text(page, text)
    await compiled(page)
    back = "((w) => [w.what, w.values, w.what2, w.cell])(RtmUI.state.sw)"
    check('while the text does not compile Sweeps has what was chosen, and only that', [said.split(':')[0], menu], ['The model does not compile', ['H+ at the start']])
    check('  and has it still when the text is put right, with the values typed meanwhile', await page.ev(back), ['initial:H+', '1e-8, 1e-7', 'setting:TEND', 3])

    # --- another model in place of the one there ---------------------------------------------------------------------------
    sweep = next(e for e in await page.ev('RtmUI.EXAMPLES') if e['id'] == 'exchangesweep')
    asked = [sweep['view']['sw'][k] for k in ('what', 'values', 'what2', 'cell')]
    # In one go: the compile of the text there is on its way, the example is chosen, and its tab shown before its own is done.
    early = await page.ev("(() => { RtmUI.compile(); " + chosen('rtmExample', 'exchangesweep') + "; document.querySelector('[data-tab=\"sweep\"]').click();"
                          " return [!!RtmUI.state.compiled, [...document.getElementById('rtmSwWhat').options].map((o) => o.value)]; })()")
    await need(page, COMPILED + ' && !!RtmUI.state.compiled', 'the compile of the example')
    check('an example chosen, and its tab looked at before it is compiled: the sweep is the one it asks for, not one of the model before',
          [early, await page.ev(back), await page.ev("document.getElementById('rtmSwWhat').value")], [[False, [asked[0]]], asked, asked[0]])
    await page.ev("document.querySelector('[data-on-click=\"rtm:resetModel\"]').click()")
    await compiled(page)
    await page.ev('window.__posted = []; (() => { const own = Worker.prototype.postMessage; Worker.prototype.postMessage = function (m, t) { window.__posted.push(m.type); return own.call(this, m, t); }; })()')
    await press(page, '#rtmRun')
    await need(page, 'RtmUI.state.running', 'a run')
    await page.ev("document.querySelector('[data-tab=\"model\"]').click()")
    await page.ev(chosen('rtmExample', 'exchangesweep'))
    stopped = await page.ev('[RtmUI.state.running, !!RtmUI.state.result]')
    await run(page)
    await need(page, '!!RtmUI.state.swResult && !RtmUI.state.swBusy', 'the sweep of the example')
    check('one chosen while another model runs: that run is stopped, and the example\'s sweep is of what it asks for',
          [stopped, await page.ev('RtmUI.state.swResult.vary'), await page.ev('RtmUI.state.swResult.reply.runs.map((r) => r.ok)')],
          [[False, False], [{'kind': 'initial', 'name': 'X-'}], [True] * 4])

    # A compile is put off for 0.4 s after a change to the text: one there is before that is that compile. The page's own clock
    # says when it would have come, a longer wait begun after it ending after it.
    await set_text(page, text)
    twice = await page.ev("(() => { window.__posted.length = 0; document.getElementById('rtmText').dispatchEvent(new Event('input', { bubbles: true })); "
                          + chosen('rtmExample', 'brusselator') + "; return new Promise((r) => setTimeout(() => r(window.__posted), 450)); })()")
    check('one chosen just after a change to the text is compiled once', twice, ['compile'])
    # An example opened from its card is run once it is compiled. The worker answers in turn: the compile asked for last is
    # back after the others, and a run would be on by then, or done.
    await page.ev("RtmUI.showTab('time')")
    await settle(page, "document.getElementById('rtmStart').hidden", False)
    await page.ev("window.__posted.length = 0; document.querySelector('#rtmStartCards .rtm-card + .rtm-card').click(); " + chosen('rtmExample', 'tracer'))
    await compiled(page)
    await page.ev('RtmUI.compile()')
    check('one chosen in the list while another, opened from its card, is still to be compiled: it is not run in the other\'s place',
          await page.ev("[document.getElementById('rtmExample').value, window.__posted.includes('run'), !!RtmUI.state.result, document.getElementById('rtmStatus').textContent.slice(0, 9)]"),
          ['tracer', False, False, 'Compiled:'])

    # --- the built-in model again -------------------------------------------------------------------------------------------
    await page.ev("document.querySelector('[data-tab=\"model\"]').click()")
    await page.ev(chosen('rtmExample', 'exchangesweep'))
    await compiled(page)
    named = await page.ev("[document.getElementById('rtmExample').value, document.getElementById('rtmExampleAbout').hidden]")
    await press(page, '[data-on-click="rtm:resetModel"]')
    await compiled(page)
    check('Reset to the built-in model takes the example\'s name and what it says of itself away', [named, await page.ev(
        "[document.getElementById('rtmExample').value, document.getElementById('rtmExampleAbout').hidden]")], [['exchangesweep', False], ['', True]])
    await page.ev('window.__posted.length = 0')
    ended = await run(page)
    await frames(page, 4)
    check('  and its run is a run: no tab of the example\'s, no sweep', [ended.startswith('Done'), await page.ev('RtmUI.state.tab'), await page.ev("window.__posted.includes('sweep')")],
          [True, 'model', False])

    # --- Run pressed twice ------------------------------------------------------------------------------------------------------
    since = await page.ev('window.__said.length')
    await page.ev("window.__posted.length = 0; document.getElementById('rtmRun').click(); document.getElementById('rtmRun').click()")
    await said_since(page, since)
    await until(page, '!RtmUI.state.running')
    check('Run pressed twice in a row runs once', await page.ev("window.__posted.filter((k) => k === 'run').length"), 1)

    # --- a method one model takes and the next does not ----------------------------------------------------------------------------
    await page.ev(chosen('rtmMethod', 'ros23'))
    await page.ev(chosen('rtmExample', 'exchangesweep'))
    await compiled(page)
    since = await page.ev('window.__said.length')
    # Another text typed over that one, and Run at once: before the compile that is put off after the typing.
    await page.ev("((t, text) => { t.value = text; t.dispatchEvent(new Event('input', { bubbles: true })); document.getElementById('rtmRun').click(); })"
                  "(document.getElementById('rtmText'), RtmUI.EXAMPLES.find((e) => e.id === 'brusselator').text)")
    took = await said_since(page, since, limit=min(LIMIT, 30)) or ''
    await page.ev("document.getElementById('rtmGalleryGo').click()")
    await press(page, '#rtmGalleryBody .rtm-card[data-id="exchangesweep"]')
    refused = await until(page, "/^EQUILIBRATE = always holds the equilibria/.test(document.getElementById('rtmStatus').textContent)", limit=20)
    check('whether a method takes the model is asked of the model run: not of the one before it', [took[:4], refused, await page.ev('RtmUI.state.running')], ['Done', True, False])
    await page.ev(chosen('rtmMethod', 'ndf'))

    # --- a cell across the rock ---------------------------------------------------------------------------------------------------
    await page.ev(chosen('rtmExample', 'matrixtracer'))
    await compiled(page)
    await page.ev("document.querySelector('[data-tab=\"profile\"]').click()")
    await page.ev(chosen('rtmProfileAxis', 'matrix'))
    await page.ev(chosen('rtmProfileLayer', '80'))
    await run(page)
    rock = await page.ev("[RtmUI.state.compiled.matrix.n, document.getElementById('rtmProfileAxis').value, RtmUI.state.profileLayer, document.getElementById('rtmProfileLayer').value]")
    check('the cell a profile goes into the rock behind is kept over a run, though its number is past the number of rock layers', rock, [12, 'matrix', 80, '80'])


# A column of eight cells for a hundred seconds, one species made in it from the start.
SHORT = """<SETTINGS>
MODE = transport
CELLS = 8
LENGTH = 1E-4
DIFFUSION = 1
LEFT = neumann
RIGHT = neumann
TEND = 100

<SPECIES>
P 0 D=1E-9

<PARAMETERS>
DOSE all 0.64*exp(-x/3.0E-5)

<REACTIONS>
=> P, k = G*DOSE, G = 2.0
"""


async def part_times(page):
    """What one run leaves to a shorter one, and how a box for one number is read."""
    await open_page(page, 1500, 950)

    async def set_box(ident, value):
        return await page.ev(chosen(ident, value))

    async def on(tab):
        await page.ev(f"document.querySelector('[data-tab=\"{tab}\"]').click()")

    # What a chart has: how many curves, the first point of the first, the last of it; and what its note says.
    def has(chart, note):
        return ("(() => { const p = document.getElementById('%s'), d = p.hidden ? [] : (p.data || []); const x = d.length ? d[0].x : [];"
                " return [d.length, x.length ? x[0] : null, x.length ? x[x.length - 1] : null, document.getElementById('%s').textContent]; })()" % (chart, note))

    # --- the times of a profile ----------------------------------------------------------------------------------------------
    await page.ev(chosen('rtmExample', 'tracer'))
    await compiled(page)
    await run(page)
    await on('profile')
    names = "(document.getElementById('rtmChartProfile').data || []).map((t) => t.name)"
    five = ['6.94 h', '13.9 h', '1.16 d', '2.31 d', '3.47 d']
    got = await settle(page, f'{names}.length', 5)
    check('the tracer example draws the five times it asks for', [got, await page.ev("document.getElementById('rtmProfileTimes').value")], [5, '2.5e4, 5e4, 1e5, 2e5, 3e5'])
    await set_text(page, SHORT)
    await compiled(page)
    await run(page)
    await settle(page, f'{names}.length', 8)
    drawn = await page.ev(names)
    note = await page.ev("document.getElementById('rtmProfileNote').textContent")
    check('a model of a hundred seconds typed over it, which none of the five is within: eight times spread over the run drawn, and the note says why',
          [len(drawn), drawn[-1:], note], [8, ['1.67 min'], f'8 cells over 100 µm; {", ".join(five)} past the end of the run: times spread over it drawn instead'])
    # (52 s lies between two of the points that a run of a hundred seconds is read at, half a second apart)
    await set_box('rtmProfileTimes', '52.2, 1000')
    check('  one of two within it: that one alone, and the other said to be past the end, not to be drawn at another time',
          [len(await page.ev(names)), await page.ev("document.getElementById('rtmProfileNote').textContent")],
          [1, '8 cells over 100 µm; 16.7 min past the end of the run'])

    # --- where a log time axis starts ------------------------------------------------------------------------------------------
    for tab, chart, note_id, log, box in (('time', 'rtmChartTime', 'rtmTimeNote', 'rtmLogT', 'rtmTMin'),
                                          ('gradient', 'rtmChartGradient', 'rtmGradNote', 'rtmGradLogT', 'rtmGradTMin')):
        await on(tab)
        await page.ev(f"(() => {{ const e = document.getElementById('{log}'); if (!e.checked) e.click(); }})()")
        look = has(chart, note_id)
        await set_box(box, '')
        await until(page, f'{look}[0] === 1')
        blank = await page.ev(look)
        rows = {}
        for typed_in in ('1000', '100', '0,5', '1,250', 'soon', '-1'):
            await set_box(box, typed_in)
            now = await page.ev(look)
            starts = ('nothing' if now[1] is None else 'as blank' if now[1] == blank[1] else 'from half a second' if 0.5 <= now[1] < 0.6
                      else 'earlier' if now[1] < blank[1] else now[1])
            rows[typed_in] = [now[0], starts,
                              now[2] == blank[2], next((s for s in now[3].split('; ') if 'from" of' in s or 'could not read' in s), '')]
        after = 'the run has nothing after the "from" of %s: the time axis starts by itself'
        check(f'the start of a log time axis on {tab}: past the end of the run it is passed over, and what is no number too, and the note says so; a decimal comma is one',
              rows, {'1000': [1, 'as blank', True, after % '16.7 min'], '100': [1, 'as blank', True, after % '1.67 min'], '0,5': [1, 'from half a second', True, ''],
                     '1,250': [1, 'as blank', True, 'could not read "1,250" as where the time axis starts'],
                     'soon': [1, 'as blank', True, 'could not read "soon" as where the time axis starts'], '-1': [1, 'earlier', True, '']})
    # The unit times are shown in changed: what stands in the box is turned into it, a comma or not.
    await set_box('rtmTMin', '30')
    await set_box('rtmGradTMin', '1,5')
    await set_box('rtmCompTMin', '1,5')
    await set_box('rtmTimeInTime', 'min')
    check('  Time in minutes: 30 s is 0.5 there, and 1,5 s is 0.025',
          await page.ev("['rtmTMin', 'rtmGradTMin', 'rtmCompTMin'].map((i) => document.getElementById(i).value)"), ['0.5', '0.025', '0.025'])
    await set_box('rtmTimeInTime', 'a')
    await set_box('rtmProfileTimes', '0.25, 1, 4')
    await set_box('rtmTimeInTime', 's')
    there = await page.ev("document.getElementById('rtmProfileTimes').value")
    await set_box('rtmTimeInTime', 'a')
    check('  times typed in years, in seconds and in years again are the times typed, not 3.99999',
          [there, await page.ev("document.getElementById('rtmProfileTimes').value")], ['7.8894e+6, 3.15576e+7, 1.2623e+8', '0.25, 1, 4'])
    await set_box('rtmProfileTimes', '')
    await set_box('rtmTimeInTime', '')

    # --- a step the solver's panel gives ---------------------------------------------------------------------------------------
    await set_text(page, SHORT.replace('TEND = 100', 'TEND = 100\nMAX_STEP = 5'))
    await compiled(page)
    offered = "(() => { const o = RtmUI.tuneOffer(RtmUI.state.text, RtmUI.state.text.indexOf('MAX_STEP') + 11); return o && o.what; })()"
    first = await page.ev(offered)
    await set_box('rtmHmax', '2,5')
    check('a number of the text that the solver\'s panel overrides, with a decimal comma in it, is none to move', [first, await page.ev(offered)], ['setting:MAX_STEP', None])
    await set_box('rtmHmax', '0')

    # --- the same on Composition: a water's path over the run ------------------------------------------------------------------
    await page.ev(chosen('rtmExample', 'salinisation'))
    await compiled(page)
    await run(page)
    await on('composition')
    for ident, value in (('rtmCompView', 'piper'), ('rtmCompAlong', 'time')):
        await set_box(ident, value)
    await page.ev("(() => { const e = document.getElementById('rtmCompLogT'); if (!e.checked) e.click(); })()")
    path = "Math.max(0, ...(document.getElementById('rtmChartComp').hidden ? [] : document.getElementById('rtmChartComp').data || []).map((t) => (t.x || []).length))"
    await until(page, f'{path} > 10')
    blank = await page.ev(f"[{path}, document.getElementById('rtmCompNote').textContent]")
    await set_box('rtmCompTMin', '1e12')
    late = await page.ev(f"[{path}, document.getElementById('rtmCompNote').textContent]")
    check('on Composition too: the path of the water is drawn as with none, and the note says so',
          [late[0] == blank[0] and late[0] > 10, late[1].startswith(blank[1]), late[1][len(blank[1]):]],
          [True, True, '; the run has nothing after the "from" of 31700 a: the time axis starts by itself'])
    # Each of the paths says when its first water was there: at the start, or, from a time typed, at the first stored after it.
    says = "((document.getElementById('rtmCompNote').textContent.match(/ at (the start|[\\d.]+ \\w+)/) || [])[1] || '')"
    after = await page.ev("RtmUI.fmtTime(RtmUI.state.result.t.find((x) => x >= 1e4))")
    rows = {}
    for view in ('piper', 'wilcox', 'ussl'):
        await set_box('rtmCompView', view)
        rows[view] = [await settle(page, says, 'the start')]
        await set_box('rtmCompTMin', '1e4')
        rows[view].append(await page.ev(says))
        await set_box('rtmCompTMin', '')
    check('  and a path says when its first water was there: at the start, or, from a time typed, after it', rows,
          {view: ['the start', after] for view in rows})

    # --- boxes for one number -----------------------------------------------------------------------------------------------------
    said = ['0,5', '1.5', '1,5e-3', '\u22123,5', ' 12,75 ', '0,500', '1,250', '12,345', '1,2,3', '', 'x']
    check('a number typed: a decimal comma and print\'s minus sign are taken, a comma before three digits is not guessed at',
          await page.ev('%s.map((v) => { const n = RtmUI.typedNumber(v); return Number.isNaN(n) ? null : n; })' % json.dumps(said)),
          [0.5, 1.5, 0.0015, -3.5, 12.75, 0.5, None, None, None, 0, None])
    # What is asked of the engine, taken as it is posted.
    await page.ev('window.__asked = {}; (() => { const own = Worker.prototype.postMessage; Worker.prototype.postMessage = function (m, t) { window.__asked[m.type] = m; return own.call(this, m, t); }; })()')
    await page.ev(chosen('rtmExample', 'calcitefit'))
    await compiled(page)
    await set_box('rtmHmax', '2,5')
    await run(page)
    await need(page, '!!window.__asked.fit && !RtmUI.state.fitBusy', 'the fit of the example')
    await on('fit')
    starts = await page.ev("""(() => { const f = [...document.querySelectorAll('#rtmFitParams input')]; f[0].value = '2,5e-4'; f[0].dispatchEvent(new Event('change', { bubbles: true })); return f.length; })()""")
    await page.ev('delete window.__asked.fit; document.getElementById("rtmFitGo").click()')
    await need(page, '!!window.__asked.fit', 'the fit asked for')
    fit = await page.ev('[window.__asked.run.solver.hmax, window.__asked.fit.params[0].start]')
    await page.ev("document.getElementById('rtmStop').click()")
    await until(page, '!RtmUI.state.fitBusy')
    await on('diagram')
    for ident, value in (('rtmDgXKind', 'pH'), ('rtmDgXFrom', '3,5'), ('rtmDgXTo', '9,5'), ('rtmDgXN', '3')):
        await set_box(ident, value)
    await page.ev("document.getElementById('rtmDgGo').click()")
    await need(page, '!!window.__asked.diagram', 'the diagram asked for')
    axis = await page.ev('((a) => [a.from, a.to, a.n])(window.__asked.diagram.axes[0])')
    await until(page, '!RtmUI.state.dgBusy')
    check('the greatest step, a fit\'s start and a diagram\'s axis each reach the engine as they were meant', [starts, fit, axis], [2, [2.5, 0.00025], [3.5, 9.5, 3]])
    await on('uncertainty')
    await page.ev("RtmUI.state.unc.rows = [{ what: 'parameter:kc', family: 'normal', a: '0,5', b: '0,25', c: '' }]; RtmUI.state.unc.n = '8'; RtmUI.showTab('uncertainty')")
    await press(page, '#rtmUnGo')
    await need(page, '!!RtmUI.state.unResult && !RtmUI.state.unBusy && !RtmUI.state.running', 'the runs of the draws')
    drawn = await page.ev('RtmUI.state.unResult.reply.runs.slice(-8).map((r) => r.values[0])')
    check('  and a distribution\'s numbers', [len(drawn), abs(sum(drawn) / 8 - 0.5) < 0.1, max(drawn) - min(drawn) > 0.2], [8, True, True])


def tiny(title, k, tend=10):
    """A model text of a few lines."""
    return f'## {title}\n\n<SETTINGS>\nMODE = batch\nTEND = {tend}\n\n<SPECIES>\nA 1\nB 0\n\n<REACTIONS>\nA => B, k = {k}\n'


async def give_files(page, sel, files):
    """Files chosen in a file field: [(name, text)], a name ending in .zip a .zip of the files it is given with."""
    await page.ev("""(async () => {
      const dt = new DataTransfer();
      const JSZip = await RtmUI.need('jszip');
      for (const [name, what] of %s) {
        if (typeof what === 'string') { dt.items.add(new File([what], name)); continue; }
        const zip = new JSZip();
        for (const [n, t] of what) zip.file(n, t);
        dt.items.add(new File([await zip.generateAsync({ type: 'blob' })], name));
      }
      const box = document.querySelector(%s);
      box.files = dt.files;
      box.dispatchEvent(new Event('change', { bubbles: true }));
    })()""" % (json.dumps(files), json.dumps(sel)))


DROPS = tempfile.TemporaryDirectory(prefix='rtm-drop-')


async def drop_files(page, sel, files):
    """Files dropped on an element from a folder, [(name, text)]. They are files on the disk, brought by the browser as a hand
    brings them. (A file that a script has made up is what part `dropped` of test-ui-databases.py drops.)"""
    folder = tempfile.mkdtemp(dir=DROPS.name)
    for name, text in files:
        with open(os.path.join(folder, name), 'w', encoding='utf-8') as f:
            f.write(text)
    at = await spot_of(page, sel)
    data = {'items': [], 'files': [os.path.join(folder, name) for name, _ in files], 'dragOperationsMask': 1}
    for kind in ('dragEnter', 'dragOver', 'drop'):
        await page.call('Input.dispatchDragEvent', {'type': kind, 'x': at[0], 'y': at[1], 'data': data}, session=page.sid)


async def part_mine(page):
    await open_page(page, 1500, 950)
    await press(page, '#rtmGalleryGo')
    await press(page, '#rtmGalleryTabMine')
    check('Your models begins empty, and says what goes there', await page.ev("document.querySelector('.rtm-gallery-none').textContent.startsWith('Nothing here yet.')"))
    check('  with no box to look for one in, and nothing to save', await page.ev("[document.getElementById('rtmGalleryFind').offsetHeight, document.getElementById('rtmMineAll').hidden]"), [0, True])
    # --- the model in the page kept -------------------------------------------------------------------------------------
    title = await page.ev("RtmUI.modelAbout(RtmUI.state.text).title")
    await press(page, '#rtmMineKeep')
    check('the model in the page kept: a card of its name, said, and nothing more to keep',
          [await settle(page, CARDS, [title]), await page.ev(SAID), await page.ev("(() => { const b = document.getElementById('rtmMineKeep'); return [b.disabled, b.textContent]; })()")],
          [[title], f'Kept as “{title}”.', [True, 'The model in the page is here']])
    # --- files added ------------------------------------------------------------------------------------------------------
    await give_files(page, '#rtmMineFile', [['one.rtm', tiny('First', 0.1).replace('\n', '\r\n')], ['set.zip', [['a/one.rtm', tiny('Another', 0.2)], ['a/two.txt', tiny('Second', 0.3)], ['a/read.md', 'words']]],
                                            ['milk.txt', 'Buy milk.'], ['photo.jpg', 'x']])
    names = ['one', 'one 2', 'two', title]
    check('files added, those of a .zip among them: each model kept by its file\'s name, no two the same, the first first',
          await settle(page, CARDS, names), names)
    check('  and what was no model is counted', await page.ev(SAID), '3 models added. 3 other files left out: no model text.')
    await give_files(page, '#rtmMineFile', [['again.rtm', tiny('First', 0.1)], ['four.rtm', tiny('Fourth', 4)]])
    names = ['four'] + names
    check('a text that is here already is not taken twice, however its lines end', [await settle(page, CARDS, names), await page.ev(SAID)],
          [names, '1 model added. 1 was here already.'])
    await give_files(page, '#rtmMineFile', [['milk.txt', 'Buy milk.']])
    check('  and files with no model among them add nothing', [await settle(page, SAID, 'No model text among those: one has its species under <SPECIES>.'), await page.ev(CARDS)],
          ['No model text among those: one has its species under <SPECIES>.', names])
    # --- looked for -------------------------------------------------------------------------------------------------------
    await fill(page, '#rtmGalleryFind', 'second')
    check('one of them looked for by what it says of itself', await page.ev(CARDS), ['two'])
    await drop_files(page, '#rtmGalleryBody', [['five.rtm', tiny('Fifth', 5)]])
    names = ['five'] + names
    check('one dropped on the window is kept, and in sight, whatever was looked for', [await settle(page, CARDS, names), await page.ev("document.getElementById('rtmGalleryFind').value")], [names, ''])
    # --- renamed ----------------------------------------------------------------------------------------------------------
    rename = "[...document.querySelectorAll('.rtm-card.own')].find((c) => c.textContent.includes(%s)).querySelector('.rtm-card-foot button').click()"
    await page.ev(rename % json.dumps('Fifth'))
    await until(page, "document.activeElement.classList.contains('rtm-card-name')")
    await typed(page, 'one')
    await key(page, 'Enter')
    names[0] = 'one 3'
    where = "document.activeElement.getAttribute('aria-label')"
    check('a name typed that another has gets a number; and the keyboard is on the button that began it',
          [await settle(page, CARDS, names), await settle(page, where, 'Rename one 3')], [names, 'Rename one 3'])
    await page.ev(rename % json.dumps('Fifth'))
    await typed(page, 'Never')
    await key(page, 'Escape')
    check('Escape leaves the name as it was, and the window open; the keyboard as after Enter',
          [await settle(page, CARDS, names), await page.ev(OPEN), await page.ev(where)], [names, True, 'Rename one 3'])
    await page.ev(rename % json.dumps('Fifth'))
    await typed(page, 'my own')
    await press(page, '#rtmGalleryFind')
    names[0] = 'my own'
    check('a name typed and left is kept', await settle(page, CARDS, names), names)
    # --- deleted, and brought back -----------------------------------------------------------------------------------------
    drop = "[...document.querySelectorAll('.rtm-card.own')].find((c) => c.textContent.includes(%s)).querySelector('.rtm-card-foot button:last-child').click()"
    await page.ev(drop % json.dumps('Fourth'))
    less = [n for n in names if n != 'four']
    check('one deleted is gone, and can be brought back', [await settle(page, CARDS, less), await page.ev(SAID), await page.ev("document.getElementById('rtmMineUndo').hidden")],
          [less, '“four” is deleted.', False])
    await press(page, '#rtmMineUndo')
    check('  to where it was', [await settle(page, CARDS, names), await page.ev("document.getElementById('rtmMineUndo').hidden")], [names, True])
    # --- opened, changed, saved to it -----------------------------------------------------------------------------------------
    await page.ev("[...document.querySelectorAll('.rtm-card.own')].find((c) => c.textContent.includes('Second')).querySelector('.rtm-card-press').click()")
    await compiled(page)
    got = await page.ev("[document.getElementById('rtmText').value, RtmUI.state.tab, document.getElementById('rtmGallery').open, document.getElementById('rtmExample').selectedOptions[0].textContent]")
    check('one pressed is opened on the Model tab, and the list of examples stands on it', got, [tiny('Second', 0.3), 'model', False, 'two'])
    await set_text(page, tiny('Second', 0.35))
    await compiled(page)
    check('a change to it is counted from the model it was', await settle(page, "(document.getElementById('rtmChanges') || {}).textContent.includes('two')", True), True)
    await press(page, '#rtmGalleryGo')
    await until(page, OPEN)
    check('and can be saved to it, or kept as another', await page.ev("[document.getElementById('rtmMineSave').hidden, document.getElementById('rtmMineSave').textContent, document.getElementById('rtmMineKeep').textContent]"),
          [False, 'Save the changes to “two”', 'Keep it as another'])
    await page.ev("document.getElementById('rtmMineSave').focus()")
    await key(page, ' ')
    names = ['two'] + [n for n in names if n != 'two']
    check('saved to it, by the keyboard: the latest, and first; the button has gone, and the keyboard is on its card',
          [await settle(page, CARDS, names), await page.ev(SAID), await settle(page, where, 'Rename two')], [names, 'The changes are saved to “two”.', 'Rename two'])
    check('  and that is what the browser keeps', (await page.ev(HELD))[0][:2], ['two', tiny('Second', 0.35)])
    # --- its picture -----------------------------------------------------------------------------------------------------------
    await key(page, 'Escape')
    await run(page)
    await page.ev("document.querySelector('[data-tab=\"time\"]').click()")
    await run(page)
    got = await until(page, HELD + ".then((a) => a[0][2] === true)")
    check('once it is run and what it draws is in sight, it has a picture', got)
    # --- the next visit, the last run forgotten: it would be drawn, and here nothing is to be run ------------------------------------
    await forget(page, stores=['kvot-rtm-history'])
    await goto(page)
    check('the next visit has them all, in the list of examples too, and says so where nothing is run', await when(page, """({
      listed: [...document.querySelectorAll('#rtmExample optgroup[label="Your models"] option')].map((o) => o.textContent),
      all: document.getElementById('rtmStartAll').textContent })""", listed=names),
          {'listed': names, 'all': 'All 44 examples, and your 6 models…'})
    await page.ev("document.getElementById('rtmStartAll').focus()")
    await key(page, ' ')
    await until(page, OPEN)
    await press(page, '#rtmGalleryTabMine')
    await page.ev("[...document.querySelectorAll('.rtm-card.own')].find((c) => c.textContent.includes('Fourth')).querySelector('.rtm-card-press').focus()")
    await key(page, ' ')
    await compiled(page)
    check('one opened by the keyboard, the window opened from there: the keyboard goes on from the Model tab, which is shown',
          await page.ev(f"[{TEXT}, {OPEN}, RtmUI.state.tab, document.activeElement.getAttribute('role'), document.activeElement.dataset.tab]"),
          [tiny('Fourth', 4), False, 'model', 'tab', 'model'])
    await page.ev("(() => { const e = document.getElementById('rtmExample'); e.value = [...e.options].find((o) => o.textContent === 'one 2').value; e.dispatchEvent(new Event('change', { bubbles: true })); })()")
    await compiled(page)
    check('one chosen in the list is opened', await page.ev(TEXT), tiny('Another', 0.2))
    # --- saved as files -----------------------------------------------------------------------------------------------------------
    await press(page, '#rtmGalleryGo')
    await press(page, '#rtmGalleryTabMine')
    await page.ev("[...document.querySelectorAll('.rtm-card.own')].find((c) => c.textContent.includes('Fourth')).querySelectorAll('.rtm-card-foot button')[1].click()")
    await until(page, 'window.__saved.length === 1')
    check('one saved as a file has its name and its text', await page.ev("window.__saved.map((f) => [f.name, f.text])"), [['four.rtm', tiny('Fourth', 4)]])
    await press(page, '#rtmMineAll')
    await until(page, 'window.__saved.length === 2')
    zipped = await page.ev("""(async () => { const f = window.__saved[1]; const z = await JSZip.loadAsync(f.blob); const out = [];
      for (const e of Object.values(z.files)) out.push([e.name, await e.async('string')]); return [f.name, out]; })()""")
    kept = await page.ev(HELD)
    check('all of them saved are one .zip, a file each', zipped, ['rtm_models.zip', [[f'{n}.rtm', t] for n, t, _ in kept]])
    # --- the zip taken back where there is nothing --------------------------------------------------------------------------------
    await page.ev("RtmLibrary.openStore().all().then((all) => RtmLibrary.openStore().remove(all.map((m) => m.id)))")
    await key(page, 'Escape')
    await press(page, '#rtmGalleryGo')
    await until(page, "document.querySelectorAll('.rtm-card.own:not(.earlier)').length === 0")
    await page.ev("""(() => { const dt = new DataTransfer(); dt.items.add(new File([window.__saved[1].blob], 'all.zip')); const b = document.getElementById('rtmMineFile'); b.files = dt.files;
      b.dispatchEvent(new Event('change', { bubbles: true })); })()""")
    check('  and that .zip gives them all back, in the same order', await settle(page, CARDS, names), names)
    # --- several models opened at once --------------------------------------------------------------------------------------------
    await key(page, 'Escape')
    await until(page, f'!({OPEN})')
    before = await page.ev(TEXT)
    await drop_files(page, '#rtmText', [['step 10.rtm', tiny('Tenth', 10)], ['step 9.rtm', tiny('Ninth', 9)]])
    names = ['step 9', 'step 10'] + names
    check('several models dropped on the page are kept, all of them by their names, 9 before 10, and the text in the page stays', [await settle(page, CARDS, names), await page.ev(OPEN), await page.ev(TEXT) == before], [names, True, True])
    # --- a browser with no room ----------------------------------------------------------------------------------------------------
    await page.ev("""(() => { window.__put = IDBObjectStore.prototype.put; IDBObjectStore.prototype.put = function () { throw new DOMException('full', 'QuotaExceededError'); }; })()""")
    await drop_files(page, '#rtmGalleryBody', [['eight.rtm', tiny('Eighth', 8)]])
    check('where the browser has no room for one, that is said, and nothing is lost', [await until(page, SAID + ".startsWith('There is no room for that')"), await page.ev(CARDS)], [True, names])
    await page.ev('IDBObjectStore.prototype.put = window.__put')
    # --- and one that keeps nothing --------------------------------------------------------------------------------------------------
    # Asked, it answers when it likes: here once the window is open on Your models.
    script = await page.call('Page.addScriptToEvaluateOnNewDocument', {'source': """IDBFactory.prototype.open = function () {
      const asked = { error: new DOMException('no', 'SecurityError') };
      const waiting = (window.__waiting = window.__waiting || []);
      if (window.__refused) setTimeout(() => asked.onerror());
      else waiting.push(asked);
      window.__refuse = () => { window.__refused = true; waiting.splice(0).forEach((a) => a.onerror()); };
      return asked; };"""}, session=page.sid)
    await goto(page)
    await press(page, '#rtmGalleryGo')
    await press(page, '#rtmGalleryTabMine')
    asked = await page.ev("typeof window.__refuse")
    await page.ev('window.__refuse()')
    says = await until(page, SAID + ".startsWith('This browser keeps nothing')")
    await press(page, '#rtmMineKeep')
    check('a browser that keeps nothing says so when that is known, and holds them while the page is open',
          [asked, says, await settle(page, CARDS, ['Another'])], ['function', True, ['Another']])
    await page.call('Page.removeScriptToEvaluateOnNewDocument', {'identifier': script['result']['identifier']}, session=page.sid)


# A model whose answer is known: A goes as exp(-k t), and each number of it is written in its own way.
STEPS = """## Two steps

<SETTINGS>
MODE = batch
TEND = 10
TEMPERATURE = 25

<SPECIES>
A  1.0
B  0
C  0

<REACTIONS>
A => B, k = 0.50   # the first
B => C, k = 2e-1
"""
# The rows of Try a number: the number chosen, what its box shows, where its slider is, and what is said of what it was.
ROWS = """[...document.querySelectorAll('.rtm-tune-row')].map((r) => [r.querySelector('select').value, r.querySelector('input[type=text]').value,
  Number(r.querySelector('input[type=range]').value), r.querySelector('.rtm-tune-was span').textContent, !r.querySelector('.rtm-more').hidden])"""
# The curves of A on the time chart: how each is drawn, and the k its points have, from where each lies on exp(-k t).
CURVES = """(document.getElementById('rtmChartTime').data || []).filter((t) => /^A(,|$)/.test(t.name)).map((t) => {
  const at = [...t.x].map((x, i) => [x, t.y[i]]).filter(([x, y]) => x > 0.2 && y > 1e-4 && y < 0.98);
  const ks = at.map(([x, y]) => -Math.log(y) / x);
  return [t.name, (t.line || {}).dash || 'solid', ks.length > 3 && Math.max(...ks) - Math.min(...ks) < 0.004 * Math.max(...ks) ? Number((ks.reduce((a, b) => a + b, 0) / ks.length).toPrecision(2)) : ks.slice(0, 4)];
})"""
LINES = "document.getElementById('rtmText').value.split('\\n').filter((l) => /=>/.test(l))"
# How long a run of the model takes, as the page is to believe: what it does of it is what is tested, not this Mac's speed.
PACE = "Object.defineProperty(RtmUI.state, 'runMs', { configurable: true, get: () => %d, set() {} })"


async def part_tune(page):
    await open_page(page, 1500, 950)
    await set_text(page, STEPS)
    await compiled(page)
    check('Try a number is shut until it is wanted', await page.ev("[document.getElementById('sec-tune').open, document.querySelectorAll('.rtm-tune-row').length]"), [False, 0])
    await press(page, '#sec-tune > summary')
    first = ['rate:A => B | k', '0.50', 100, 'as the model has it', False]
    check('opened, it has a number to begin with, as the text writes it, in the middle of its slider', await settle(page, ROWS, [first]), [first])
    listed = await page.ev("[...document.querySelectorAll('.rtm-tune-row select optgroup')].map((g) => [g.label, [...g.children].map((o) => o.textContent)])")
    check('  of those the text gives, by what they are', listed, [
        ['A reaction’s constant', ['k of A => B', 'k of B => C']],
        ['A species at the start', ['A at the start', 'B at the start', 'C at the start']],
        ['Settings', ['TEND', 'TEMPERATURE']]])
    await run(page)
    check('a run is timed', await page.ev("typeof RtmUI.state.runMs === 'number' && RtmUI.state.runMs > 0"))
    await page.ev(PACE % 20)
    await page.ev('RtmUI.renderTune()')

    # --- the slider held ----------------------------------------------------------------------------------------------
    spot = await page.ev("""(() => { const e = document.querySelector('.rtm-tune-row input[type=range]'); e.scrollIntoView({ block: 'nearest' });
      const r = e.getBoundingClientRect(); return [r.left, r.top + r.height / 2, r.width]; })()""")

    async def mouse(kind, share):
        await page.call('Input.dispatchMouseEvent', {'type': kind, 'x': spot[0] + 8 + share * (spot[2] - 16), 'y': spot[1], 'button': 'left',
                                                     'buttons': 0 if kind == 'mouseReleased' else 1, 'clickCount': 1}, session=page.sid)
    top = "document.getElementById('rtmChartTime').getBoundingClientRect().top"
    was_top = await page.ev(top)
    over = "document.getElementById('rtmTimeNote').textContent"
    was_over = await page.ev(over)
    before = await page.ev(TEXT)
    await page.ev("window.__inputs = []")
    await mouse('mousePressed', 0.5)
    await mouse('mouseMoved', 0.6)
    await mouse('mouseMoved', 0.75)
    held = await settle(page, f"(() => {{ const v = Number(document.querySelector('.rtm-tune-row input[type=text]').value); const c = {CURVES};"
                        " return [v > 1 && v < 2, c.length === 2 && c[0][1] === 'solid' && c[0][2] === Number(v.toPrecision(2)), c[1]]; })()",
                        [True, True, ['A, as it was', 'dash', 0.5]])
    check('while the slider is held the curves are those of the number it is at, the run as it was dashed beside them',
          held, [True, True, ['A, as it was', 'dash', 0.5]])
    check('  the model text is as it was, the line over the chart too, and the chart is where it was',
          [await page.ev(TEXT) == before, await page.ev(over), await page.ev(top)], [True, was_over, was_top])
    check('  which a scroll bar that comes, or a chart drawn for a taller box, does not move either: the tab is as wide and as long', await page.ev("""(() => {
      const p = document.querySelector('.rtm-pane:not([hidden])');
      const was = [p.clientWidth, p.scrollHeight];
      const tall = document.createElement('div');
      tall.style.cssText = 'flex: none; height: 3000px';
      p.append(tall);
      const bar = [p.scrollHeight > p.clientHeight, p.clientWidth - was[0]];
      tall.remove();
      const svg = document.querySelector('#rtmChartTime .main-svg');
      const own = svg.style.height;
      svg.style.height = '2000px';
      const long = p.scrollHeight - was[1];
      svg.style.height = own;
      return [...bar, long]; })()"""), [True, 0, 0])
    check('  and there is no progress bar, no button turned off, for so short a run', await page.ev("[document.getElementById('rtmRun').disabled, document.getElementById('rtmStop').disabled]"), [False, True])
    await mouse('mouseReleased', 0.75)
    number = await page.ev("document.querySelector('.rtm-tune-row input[type=text]').value")
    lines = [f'A => B, k = {number}   # the first', 'B => C, k = 2e-1']
    check('let go, the number is in the text, on its line, and nothing else is changed', [await settle(page, LINES, lines), len(await page.ev(TEXT)) - len(before)], [lines, len(number) - 4])
    ended = await until(page, "!RtmUI.state.running && RtmUI.state.ran.text === document.getElementById('rtmText').value")
    check('  that is what is run, and the row says what it was', [ended, (await page.ev(ROWS))[0][3:]], [True, ['it was 0.50', True]])

    # --- put back ---------------------------------------------------------------------------------------------------------
    await press(page, '.rtm-tune-row .rtm-more')
    check('put back, the text is as it was, to the letter', await settle(page, TEXT, before), before)
    alone = await settle(page, CURVES, [['A', 'solid', 0.5]])
    check('  and the run as it was has gone from the chart, and from the choice of what is beside', [alone, await page.ev("document.getElementById('rtmBesideWrap').hidden"), await page.ev(ROWS)],
          [[['A', 'solid', 0.5]], True, [first]])

    # --- by the keyboard ----------------------------------------------------------------------------------------------------
    await page.ev("document.querySelector('.rtm-tune-row input[type=range]').focus({ preventScroll: true })")
    down = {'type': 'rawKeyDown', 'key': 'ArrowRight', 'code': 'ArrowRight', 'windowsVirtualKeyCode': 39, 'nativeVirtualKeyCode': 39}
    for i in range(20):
        await page.call('Input.dispatchKeyEvent', dict(down, autoRepeat=i > 0), session=page.sid)
    held = await page.ev(f"[{ROWS}[0][2], {TEXT} === {json.dumps(before)}]")
    await page.call('Input.dispatchKeyEvent', dict(down, type='keyUp'), session=page.sid)
    lines[0] = 'A => B, k = 0.792   # the first'
    check('an arrow key held moves it a step at a time, and the text has the number when the key is let go',
          [held, await settle(page, LINES, lines)], [[120, True], lines])
    await until(page, '!RtmUI.state.running')
    await page.ev("document.querySelector('[data-tab=\"model\"]').click()")
    await undo(page)
    check('one undo in the text takes the whole move back', await settle(page, TEXT, before), before)
    check('  and the row is where the text is', await settle(page, ROWS, [first]), [first])
    await run(page)
    await page.ev("document.querySelector('[data-tab=\"time\"]').click()")
    check('  run again, the run as it was is not beside itself', await settle(page, CURVES, [['A', 'solid', 0.5]]), [['A', 'solid', 0.5]])

    # A step one way and a step back, each let go: the number is what it was, and is written as it was.
    await page.ev("document.querySelector('.rtm-tune-row input[type=range]').focus({ preventScroll: true })")
    there = []
    for code, vk in (('ArrowRight', 39), ('ArrowLeft', 37)):
        for kind in ('rawKeyDown', 'keyUp'):
            await page.call('Input.dispatchKeyEvent', {'type': kind, 'key': code, 'code': code, 'windowsVirtualKeyCode': vk, 'nativeVirtualKeyCode': vk}, session=page.sid)
        there.append(await page.ev(TEXT))
    await until(page, "!RtmUI.state.running && RtmUI.state.ran.text === document.getElementById('rtmText').value")
    check('a step one way and a step back: the number is written as it was, 0.50', [there[0] != before, there[1] == before], [True, True])

    # --- typed ----------------------------------------------------------------------------------------------------------------
    async def type_in(row, text):
        await page.ev(f"(() => {{ const f = document.querySelectorAll('.rtm-tune-row')[{row}].querySelector('input[type=text]'); f.focus({{ preventScroll: true }}); f.select(); }})()")
        await typed(page, text)
        await key(page, 'Enter')
    await type_in(0, '1,2')
    lines[0] = 'A => B, k = 1.2   # the first'
    check('a number typed with a decimal comma is taken as one', [await settle(page, LINES, lines), (await settle(page, CURVES, [['A', 'solid', 1.2], ['A, as it was', 'dash', 0.5]]))],
          [lines, [['A', 'solid', 1.2], ['A, as it was', 'dash', 0.5]]])
    await type_in(0, 'much')
    check('what is no number is said, and changes nothing', [await page.ev(STATUS), await page.ev(LINES)], ['k of A => B: “much” is no number.', lines])
    await type_in(0, '40')
    lines[0] = 'A => B, k = 40   # the first'
    check('one beyond the slider gives a slider about it', [await settle(page, LINES, lines), (await page.ev(ROWS))[0][1:4]], [lines, ['40', 100, 'it was 0.50']])
    await type_in(0, '1')
    await until(page, "!RtmUI.state.running && RtmUI.state.ran.text === document.getElementById('rtmText').value")

    # --- two of them -------------------------------------------------------------------------------------------------------------
    await press(page, '#rtmTuneMore')
    check('another number comes under it, one that has no row', [r[0] for r in await settle_rows(page, 2)], ['rate:A => B | k', 'rate:B => C | k'])
    await type_in(1, '0.3')
    want = ['A => B, k = 1   # the first', 'B => C, k = 0.3']
    asked = "RtmUI.state.ran.text === document.getElementById('rtmText').value && !RtmUI.state.running"
    check('both are in the text, and beside them is the run with neither moved', [await settle(page, LINES, want), await until(page, asked), await settle(page, CURVES, [['A', 'solid', 1], ['A, as it was', 'dash', 0.5]])],
          [want, True, [['A', 'solid', 1], ['A, as it was', 'dash', 0.5]]])
    await page.ev("(() => { const s = document.querySelectorAll('.rtm-tune-row')[1].querySelector('select'); s.value = 'initial:A'; s.dispatchEvent(new Event('change', { bubbles: true })); })()")
    check('another chosen in its row, the one that was there stays as it was left', [await page.ev(LINES), (await page.ev(ROWS))[1]], [want, ['initial:A', '1.0', 100, 'as the model has it', False]])
    await page.ev("document.querySelectorAll('.rtm-tune-row')[1].querySelector('.rtm-tune-drop').click()")
    check('a row taken away; the last of them has no such button', [len(await settle_rows(page, 1)), await page.ev("document.querySelector('.rtm-tune-drop').hidden")], [1, True])

    # --- a model that takes its time ---------------------------------------------------------------------------------------------
    await page.ev(PACE % 3000)
    await page.ev('RtmUI.renderTune()')
    check('of a slower model it says how long a run takes', await page.ev("document.getElementById('rtmTuneNote').textContent"),
          'Move it and let go: the model is run again, which takes about 3 s. Dashed beside it: the run as it was.')
    spot = await page.ev("(() => { const r = document.querySelector('.rtm-tune-row input[type=range]').getBoundingClientRect(); return [r.left, r.top + r.height / 2, r.width]; })()")
    number_of_runs = await page.ev('RtmUI.state.runNumber')
    await mouse('mousePressed', 0.5)
    await mouse('mouseMoved', 0.3)
    await frames(page, 4)
    quiet = [await page.ev('RtmUI.state.running'), await page.ev('RtmUI.state.runNumber') - number_of_runs]
    await mouse('mouseReleased', 0.3)
    now = await page.ev("document.querySelector('.rtm-tune-row input[type=text]').value")
    check('and it is run when the slider is let go, not before', [quiet, await until(page, f"{asked} && {LINES}[0].includes('k = {now} ')")], [[False, 0], True])
    # Two numbers one after the other, the second while the first is run -- by a hundred thousand steps: that run is stopped.
    await set_text(page, before.replace('TEND = 10', 'TEND = 10\nMAX_STEP = 1e-4').replace('0.50', '1'))
    await compiled(page)
    since = await page.ev('window.__said.length')
    await page.ev("""(async () => { const f = document.querySelector('.rtm-tune-row input[type=text]');
      for (const v of ['2', '3']) {
        f.value = v;
        f.dispatchEvent(new Event('change', { bubbles: true }));
        for (let i = 0; i < 400 && !RtmUI.state.running; i += 1) await new Promise((r) => setTimeout(r, 5));
      } })()""")
    got = [await until(page, f"{asked} && {LINES}[0].includes('k = 3 ')"), await page.ev('window.__said.slice(%d).includes("Stopped.")' % since),
           await settle(page, CURVES, [['A', 'solid', 3], ['A, as it was', 'dash', 0.5]])]
    check('a number changed while the one before is run: that run is stopped, and the last is what is drawn', got, [True, True, [['A', 'solid', 3], ['A, as it was', 'dash', 0.5]]])

    # --- where the numbers are not, and another model --------------------------------------------------------------------------------
    await page.ev("document.querySelector('[data-tab=\"model\"]').click()")
    await page.ev(PACE % 20)
    await type_in(0, '0.7')
    check('moved with another tab open, the chart is shown', await settle(page, 'RtmUI.state.tab', 'time'), 'time')
    await until(page, asked)
    await fill(page, '#rtmTend', '5')
    await page.ev("document.getElementById('rtmTend').dispatchEvent(new Event('change', { bubbles: true }))")
    await page.ev('RtmUI.renderTune()')
    options = "[...document.querySelectorAll('.rtm-tune-row select option')].map((o) => o.value)"
    check('a setting the panel gives in place of the text is not among them', 'setting:TEND' in await page.ev(options), False)
    await fill(page, '#rtmTend', '')
    await page.ev("document.getElementById('rtmTend').dispatchEvent(new Event('change', { bubbles: true }))")
    await set_text(page, before.replace('A => B, k = 0.50   # the first\n', ''))
    await compiled(page)
    check('a number gone from the text goes from here, and another is there in its place', [r[:2] for r in await settle_rows(page, 1)], [['rate:B => C | k', '2e-1']])
    await page.ev("(() => { const e = document.getElementById('rtmExample'); e.value = 'robertson'; e.dispatchEvent(new Event('change', { bubbles: true })); })()")
    await compiled(page)
    check('another model has its own, and nothing beside it', [await settle(page, f'{ROWS}.map((r) => r[1])', ['0.04']), await page.ev("document.getElementById('rtmBesideWrap').hidden")], [['0.04'], True])

    # --- a run that cannot be made ----------------------------------------------------------------------------------------------------
    await set_text(page, STEPS)
    await compiled(page)
    await run(page)
    await until(page, asked)
    good = await page.ev(TEXT)
    await set_text(page, good.replace('k = 0.50', 'r = 1/([A] - [A])'))
    await compiled(page)
    since = await page.ev('window.__said.length')
    await press(page, '#rtmRun')
    failed = await said_since(page, since)
    check('a run that fails with nothing to show leaves the one on show, with the text it was made with',
          [str(failed)[:15], await page.ev(f"RtmUI.state.ran.text === {json.dumps(good)}")], ['The run failed:', True])

    # --- the other lists of numbers ------------------------------------------------------------------------------------------------------
    await set_text(page, STEPS)
    await compiled(page)
    has = "[...document.querySelectorAll('%s option')].some((o) => o.value === 'setting:TEMPERATURE')"
    first_given = await page.ev(has % '#rtmSwWhat')
    await set_text(page, STEPS.replace('TEMPERATURE = 25', 'TEMPERATURE = warm').replace('<REACTIONS>', '<PARAMETERS>\nwarm all 30\n\n<REACTIONS>'))
    await compiled(page)
    check('Sweeps can vary the temperature where the text gives it as a number, and only there', [first_given, await page.ev(has % '#rtmSwWhat')], [True, False])

    # --- another number chosen in the one row that was moved --------------------------------------------------------------------------------
    await set_text(page, STEPS)
    await compiled(page)
    choose = ("(() => { const s = document.querySelector('.rtm-tune-row select'); s.value = %s; s.dispatchEvent(new Event('change', { bubbles: true })); })()")
    await page.ev(choose % json.dumps('rate:A => B | k'))
    await type_in(0, '0.9')
    pair = await settle(page, CURVES, [['A', 'solid', 0.9], ['A, as it was', 'dash', 0.5]])
    await page.ev(choose % json.dumps('rate:B => C | k'))
    check('another number chosen where the only one moved was: that one stays, and is how the model is now, with nothing beside it',
          [pair, await settle(page, CURVES, [['A', 'solid', 0.9]]), await page.ev(LINES)],
          [[['A', 'solid', 0.9], ['A, as it was', 'dash', 0.5]], [['A', 'solid', 0.9]], ['A => B, k = 0.9   # the first', 'B => C, k = 2e-1']])

    # --- a phone ---------------------------------------------------------------------------------------------------------------------------
    await set_text(page, STEPS)
    await compiled(page)
    await size(page, 390, 844, mobile=True)
    await run(page)
    await page.ev("document.querySelector('.rtm-pane:not([hidden])').scrollTop = 0")
    seen = """(() => { const p = document.querySelector('.rtm-pane:not([hidden])').getBoundingClientRect(), c = document.getElementById('rtmChartTime').getBoundingClientRect();
      return Math.min(p.bottom, c.bottom) - Math.max(p.top, c.top); })()"""
    under = await page.ev(seen)
    await type_in(0, '0.9')
    await until(page, asked)
    check('on a phone, where the chart lies below its own settings, moving a number brings it in sight', [under < 120, await until(page, seen + ' > 200')], [True, True])
    check('  and the fields are 16 px, nothing beyond the edge', await page.ev("""(() => { const w = document.documentElement.clientWidth;
      return [[...document.querySelectorAll('.rtm-tune-row select, .rtm-tune-row input[type=text]')].map((e) => parseFloat(getComputedStyle(e).fontSize)),
        [...document.querySelectorAll('#sec-tune *')].filter((e) => { const r = e.getBoundingClientRect(); return r.width && (r.left < -0.5 || r.right > w + 0.5); }).length]; })()"""), [[16, 16], 0])
    await size(page, 1500, 950)


async def settle_rows(page, n):
    """The rows of Try a number, waited for until there are so many."""
    await until(page, f"document.querySelectorAll('.rtm-tune-row').length === {n}")
    return await page.ev(ROWS)


# ---------------------------------------------------------------------------
# What is done to a chart by hand
# ---------------------------------------------------------------------------
# What a chart shows of its two axes -- whole, where that is left to Plotly -- and whether the button for the whole is on it.
ON_CHART = """((id) => { const p = document.getElementById(id), f = p._fullLayout, b = p.querySelector('.rtm-whole');
  const ends = (a) => (!f || !f[a] ? null : f[a].autorange === true ? 'whole' : f[a].range.map((v) => Number(v.toPrecision(4))));
  return [ends('xaxis'), ends('yaxis'), !!b && b.offsetWidth > 0]; })"""


async def dragged(page, plot, a, b):
    """The mouse dragged over a chart from one point of what it draws to another, each as shares of its width and its
    height from the top: Plotly then shows that part. Waited for."""
    box = await page.ev(f"(() => {{ const r = document.querySelector('#{plot} .nsewdrag').getBoundingClientRect(); return [r.left, r.top, r.width, r.height]; }})()")

    async def go(kind, u, v):
        await page.call('Input.dispatchMouseEvent', {'type': kind, 'x': box[0] + u * box[2], 'y': box[1] + v * box[3], 'button': 'left',
                                                     'buttons': 0 if kind == 'mouseReleased' else 1, 'clickCount': 1}, session=page.sid)
    was = await page.ev(f"{ON_CHART}('{plot}')")
    await go('mouseMoved', *a)
    await go('mousePressed', *a)
    await go('mouseMoved', (a[0] + b[0]) / 2, (a[1] + b[1]) / 2)
    await go('mouseMoved', *b)
    await go('mouseReleased', *b)
    await until(page, f"JSON.stringify({ON_CHART}('{plot}')) !== {json.dumps(json.dumps(was, separators=(',', ':')))}", 10)
    return await page.ev(f"{ON_CHART}('{plot}')")


async def twice_on(page, plot):
    """A double click in the middle of a chart. Plotly goes by the time between its presses, 300 ms at the most: by the
    page's clock there is none."""
    at = await page.ev(f"(() => {{ const r = document.querySelector('#{plot} .nsewdrag').getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; }})()")
    await page.ev("(() => { const D = Date, now = D.now(); window.__Date = D; window.Date = class extends D { constructor(...a) { if (a.length) super(...a); else super(now); } static now() { return now; } }; })()")
    await mouse(page, at, 'mouseMoved', 'mousePressed', 'mouseReleased')
    await mouse(page, at, 'mousePressed', 'mouseReleased', count=2)
    await frames(page, 2)
    await page.ev('window.Date = window.__Date')


# Two waters, one driving the other out of a column: major ions, for a Piper diagram of it.
IONS = """## One water after another

<SETTINGS>
MODE = transport
CELLS = 10
LENGTH = 0.1
DIFFUSION = 1
ADVECTION = 1
VELOCITY = 1e-5
LEFT = robin
RIGHT = free
TEND = 2e4

<SPECIES>
Ca+2   1e-4  D=1e-9  left=2e-3
Na+    2e-3  D=1e-9  left=1e-4
Cl-    2e-3  D=1e-9  left=1.1e-3
SO4-2  1e-4  D=1e-9  left=1.5e-3
"""


async def part_view(page):
    chart = 'rtmChartTime'
    now = f"{ON_CHART}('{chart}')"
    drawn = f"document.getElementById('{chart}').data.map((t) => t.name)"
    whole = ['whole', 'whole', False]
    # The part dragged over below: from a tenth of the way along to four tenths, from three tenths of the way down to six.
    CORNERS = (0.1, 0.3), (0.4, 0.6)

    async def ran(text):
        await set_text(page, text)
        await compiled(page)
        return await run(page)

    async def tab(name):
        await page.ev(f"document.querySelector('.rtm-tabs [data-tab=\"{name}\"]').click()")
        await frames(page, 2)

    async def tick(name):
        await press(page, f'#rtmSeries label:has(input[value="{name}"])')
        await frames(page, 2)

    await open_page(page, 1500, 950)
    await ran(STEPS)
    await tab('time')
    for box in ('#rtmLogT', '#rtmLogY'):
        await press(page, box)
    check('a chart that has been run is whole, with no button on it', await settle(page, now, whole), whole)
    part = await dragged(page, chart, *CORNERS)
    near = isinstance(part[0], list) and isinstance(part[1], list) and all(abs(g - w) < 0.03 for g, w in zip(part[0] + part[1], [1, 4, 0.389, 0.722]))
    check('a part of it dragged over is what it shows, 1 to 4 s of ten, and a button is on it', [near, part[2]], [True, True])
    check("  and nothing of Plotly's own lies over the buttons above the chart", await page.ev("document.querySelectorAll('.plotly-notifier .notifier-note').length"), 0)
    # --- kept while the axes stand for the same ---------------------------------------------------------------------------
    await tab('jacobian')
    await tab('time')
    check('it is still that part when another tab has been looked at', await page.ev(now), part)
    await tab('model')
    width = await page.ev(f"document.getElementById('{chart}')._fullLayout.width")
    await size(page, 1300, 950)
    await tab('profile')
    check('  a chart behind another tab is left as it was drawn, whatever becomes of the window', await page.ev(f"document.getElementById('{chart}')._fullLayout.width"), width)
    await tab('time')
    check('  and at another width, where the chart is drawn afresh',
          [await settle(page, now, part), await page.ev(f"document.getElementById('{chart}')._fullLayout.width") < width - 100], [part, True])
    await ran(STEPS.replace('0.50', '0.55'))
    check('  and of another run', await settle(page, now, part), part)
    await tick('C')
    check('a curve taken away: it is still that part', [await page.ev(drawn), await page.ev(now)], [['A', 'B'], part])
    await tick('C')
    check('  and as it comes back, as it was there when that part was chosen', [await page.ev(drawn), await page.ev(now)], [['A', 'B', 'C'], part])
    # --- let go, an axis at a time ------------------------------------------------------------------------------------------
    await tick('C')
    part = await dragged(page, chart, (0.1, 0.3), (0.9, 0.6))
    await tick('C')
    check('a curve that comes might be out of sight: the values are whole, the stretch of time stays', await page.ev(now), [part[0], 'whole', True])
    part = await dragged(page, chart, (0.1, 0.3), (0.9, 0.6))
    await press(page, '#rtmLogY')
    logged = await page.ev(now)
    # Whole: to the least that is drawn, or down to where the page has such an axis begin, which its note says.
    begins = await page.ev("Math.log10(Number((/the log axis from ([0-9.e+-]+)/.exec(document.getElementById('rtmTimeNote').textContent) || [])[1]))")
    check('log concentration is another axis: whole, and the stretch of time stays',
          [logged[0], logged[1] == 'whole' or (begins is not None and abs(logged[1][0] - begins) < 0.01 and logged[1][1] > logged[1][0] + 10), logged[2]], [part[0], True, True])
    await press(page, '#rtmLogY')
    check('  and is so when it is come back from', await page.ev(now), [part[0], 'whole', True])
    # (A chart drawn whole, then a part of it chosen: Plotly brings that back only where the last drawing left the axis to it.)
    await press(page, f'#{chart} .rtm-whole')
    await ran(STEPS)
    part = await dragged(page, chart, (0.1, 0.3), (0.9, 0.6))
    await press(page, '#rtmLogT')
    logged = await page.ev(now)
    await press(page, '#rtmLogT')
    check('  and so is log time, straight after a part was chosen: Plotly, left to itself, shows the part still, with no way back to the whole',
          [['whole' if logged[0] == [-3, 1] else logged[0], *logged[1:]], await page.ev(now)], [['whole', part[1], True], ['whole', part[1], True]])
    part = await dragged(page, chart, (0.1, 0.3), (0.9, 0.6))
    await ran(STEPS.replace('0.50', '500').replace('2e-1', '1e-9').replace('A  1.0', 'A  0.01'))
    check('where the curves have left the part the values are whole, not an empty chart', await settle(page, now, [part[0], 'whole', True]), [part[0], 'whole', True])
    # --- the whole given back -----------------------------------------------------------------------------------------------
    await press(page, f'#{chart} .rtm-whole')
    check('the button gives the whole chart back, and goes', await settle(page, now, whole), whole)
    await ran(STEPS)
    part = await dragged(page, chart, *CORNERS)
    await ran(STEPS.replace('TEND = 10', 'TEND = 40'))
    check('a longer run is seen to its end', await settle(page, now, ['whole', part[1], True]), ['whole', part[1], True])
    await dragged(page, chart, *CORNERS)
    await twice_on(page, chart)
    check('a double click on the chart gives the whole back too, and takes the button away', await settle(page, now, whole), whole)
    # Where the page itself says from where to where: a log time axis from the power of ten that its curves begin at.
    begin = "(() => { const e = document.getElementById('rtmTMin'); e.value = '%s'; e.dispatchEvent(new Event('change', { bubbles: true })); })()"
    await page.ev(begin % '0.1')
    await ran(STEPS.replace('TEND = 10', 'TEND = 4000'))
    await press(page, '#rtmLogT')
    first = await page.ev(now)
    await dragged(page, chart, (0.3, 0.3), (0.6, 0.6))
    await ran(STEPS.replace('TEND = 10', 'TEND = 4e5'))
    then = await page.ev(now)
    await dragged(page, chart, (0.3, 0.3), (0.6, 0.6))
    await twice_on(page, chart)
    check('  to where the page has it begin and end now, not to where the first run had it',
          [first[0], then[0], await settle(page, now, [[-1, 5.602], 'whole', False])], [[-1, 3.602], [-1, 5.602], [[-1, 5.602], 'whole', False]])
    await dragged(page, chart, (0.3, 0.3), (0.6, 0.6))
    await press(page, f'#{chart} .rtm-whole')
    check('  and the button does the same', await settle(page, now, [[-1, 5.602], 'whole', False]), [[-1, 5.602], 'whole', False])
    part = await dragged(page, chart, (0.3, 0.3), (0.6, 0.6))
    await page.ev(begin % '10')
    check('  another time typed for it to begin at is where it begins, a part of it chosen or not', [part[2], (await page.ev(now))[0]], [True, [1, 5.602]])
    await page.ev(begin % '0.1')
    await press(page, '#rtmLogY')
    lowest = (begin % '1e-3').replace('rtmTMin', 'rtmYFrom')
    part = await dragged(page, chart, (0.3, 0.3), (0.6, 0.6))
    await page.ev(lowest)
    check('  and so with where log concentration begins', [part[2], (await page.ev(now))[1][0]], [True, -3])
    await page.ev(lowest.replace("'1e-3'", "''"))
    await press(page, '#rtmLogY')
    await press(page, '#rtmLogT')
    await ran(STEPS)
    await dragged(page, chart, *CORNERS)
    await page.ev(f"document.querySelector('#{chart} .rtm-whole').focus()")
    await key(page, 'Enter')
    check('  and so does the button by a key', await settle(page, now, whole), whole)
    # --- the names under a chart, and what the mouse does -------------------------------------------------------------------
    shows = f"Object.fromEntries(document.getElementById('{chart}')._fullData.map((t) => [t.name, t.visible]))"
    does = f"document.getElementById('{chart}')._fullLayout.dragmode"
    spot = f"(() => {{ const r = [...document.querySelectorAll('#{chart} .traces')].find((g) => g.textContent === 'B').querySelector('.legendtoggle').getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; }})()"
    at = await page.ev(spot)
    # The chart may still be on its way to the height it is given: the name is pressed where it has come to rest.
    for _ in range(60):
        await asyncio.sleep(0.1)
        was, at = at, await page.ev(spot)
        if was == at:
            break
    await mouse(page, at, 'mouseMoved', 'mousePressed', 'mouseReleased')
    out = {'A': True, 'B': 'legendonly', 'C': True}
    check('a press on a name under the chart puts its curve out', await settle(page, shows, out), out)
    await page.ev(f"document.querySelector('#{chart} [data-attr=\"dragmode\"][data-val=\"pan\"]').click()")
    await ran(STEPS.replace('0.50', '0.55'))
    check('  and it is out in the next run too, and the mouse still moves the chart where that was chosen', [await settle(page, shows, out), await page.ev(does)], [out, 'pan'])
    await page.ev(f"document.querySelector('#{chart} [data-attr=\"dragmode\"][data-val=\"zoom\"]').click()")
    # --- a number moved on its slider ---------------------------------------------------------------------------------------
    await ran(STEPS)
    part = await dragged(page, chart, *CORNERS)
    await press(page, '#sec-tune > summary')
    await until(page, "document.querySelectorAll('.rtm-tune-row').length === 1")
    await page.ev(PACE % 20)
    await page.ev('RtmUI.renderTune()')
    slider = await page.ev("""(() => { const e = document.querySelector('.rtm-tune-row input[type=range]'); e.scrollIntoView({ block: 'nearest' });
      const r = e.getBoundingClientRect(); return [r.left, r.top + r.height / 2, r.width]; })()""")

    async def slide(kind, share):
        await page.call('Input.dispatchMouseEvent', {'type': kind, 'x': slider[0] + 8 + share * (slider[2] - 16), 'y': slider[1], 'button': 'left',
                                                     'buttons': 0 if kind == 'mouseReleased' else 1, 'clickCount': 1}, session=page.sid)
    await slide('mousePressed', 0.5)
    await slide('mouseMoved', 0.52)
    await slide('mouseMoved', 0.6)
    moved = await settle(page, f"(() => {{ const v = Number(document.querySelector('.rtm-tune-row input[type=text]').value); const c = {CURVES};"
                         " return [v > 0.6, c.length === 2 && c[0][2] === Number(v.toPrecision(2))]; })()", [True, True])
    check('while a number is moved on its slider the chart is still that part, the curves following it', [moved, await page.ev(now)], [[True, True], part])
    await slide('mouseReleased', 0.6)
    await until(page, '!RtmUI.state.running')
    # --- another model ------------------------------------------------------------------------------------------------------
    await page.ev("(() => { const e = document.getElementById('rtmExample'); e.value = 'ab'; e.dispatchEvent(new Event('change', { bubbles: true })); })()")
    await compiled(page)
    await run(page)
    await tab('time')
    check('with another model the chart is as the page draws it: whole, every curve in it',
          await page.ev(f"[RtmUI.Plotly.parts(document.getElementById('{chart}')), {now}[2], Object.values({shows}).every((x) => x === true), {does}]"), [[], False, True, 'zoom'])
    # --- the other charts: a run gone through, a map, a surface --------------------------------------------------------------
    await ran(IONS)

    async def choose(ident, value):
        await page.ev(f"(() => {{ const e = document.getElementById('{ident}'); e.value = {json.dumps(value)}; e.dispatchEvent(new Event('change', {{ bubbles: true }})); }})()")
        await frames(page, 2)

    async def through(ident, *shares):
        """The slider of the stored times put to some of them, one after another, as a hand takes it there."""
        for u in shares:
            await page.ev(f"(() => {{ const e = document.getElementById('{ident}'); e.value = Math.round({u} * Number(e.max)); e.dispatchEvent(new Event('input', {{ bubbles: true }})); }})()")
            await frames(page, 2)
        await page.ev(f"document.getElementById('{ident}').dispatchEvent(new Event('change', {{ bubbles: true }}))")
        await frames(page, 2)
    await tab('profile')
    await through('rtmProfileAt', 0.2)
    ends = f"{ON_CHART}('rtmChartProfile')"
    part = await dragged(page, 'rtmChartProfile', (0.1, 0.05), (0.6, 0.9))
    at = "document.getElementById('rtmProfileAtLabel').textContent"
    was = await page.ev(at)
    # (as long as the curve is in it: later in the run it lies above, and the values are whole again)
    await through('rtmProfileAt', 0.3, 0.45, 0.6)
    check('Against distance, the run gone through: it is still that part', [await page.ev(at) != was, part[2], await page.ev(ends)], [True, True, part])
    await tab('composition')
    await choose('rtmCompView', 'piper')
    await choose('rtmCompAlong', 'distance')
    await through('rtmCompAt', 0.2)
    ends = f"{ON_CHART}('rtmChartComp')"
    part = await dragged(page, 'rtmChartComp', (0.3, 0.1), (0.7, 0.9))
    was = await page.ev("document.getElementById('rtmCompAtLabel').textContent")
    await through('rtmCompAt', 0.4, 0.6, 0.8)
    check('and so on Composition, on a Piper diagram', [await page.ev("document.getElementById('rtmCompAtLabel').textContent") != was, part[2], await page.ev(ends)], [True, True, part])
    await choose('rtmCompView', 'durov')
    other = await page.ev(ends)
    check('  of which a Durov diagram is no part', [other[0] == part[0], other[2]], [False, False])
    await tab('gradient')
    ends = f"{ON_CHART}('rtmChartGradient')"
    await choose('rtmGradSpecies', 'Ca+2')
    part = await dragged(page, 'rtmChartGradient', (0.3, 0.2), (0.7, 0.8))
    await choose('rtmGradSpecies', 'Na+')
    check('a map of another species is of the same stretch of the run and of the column', [part[2], await page.ev(ends), await page.ev("document.getElementById('rtmGradSpecies').value")], [True, part, 'Na+'])
    await choose('rtmGradView', 'surface')
    turn = {'x': 2, 'y': 0.5, 'z': 0.7}
    eye = "(() => { const s = document.getElementById('rtmChartGradient').layout.scene; return s && s.camera.eye; })()"
    start = await page.ev(eye)
    await page.ev(f"Plotly.relayout(document.getElementById('rtmChartGradient'), {{ 'scene.camera.eye': {json.dumps(turn)} }})")
    await ran(IONS.replace('VELOCITY = 1e-5', 'VELOCITY = 1.1e-5'))
    check('a surface is turned as it was in the next run', [start == turn, await settle(page, eye, turn)], [False, turn])
    # --- the small picture of a model kept ----------------------------------------------------------------------------------
    await choose('rtmGradView', 'map')
    await dragged(page, 'rtmChartGradient', (0.3, 0.2), (0.7, 0.8))
    await page.ev("(() => { const own = Plotly.toImage; window.__small = null; Plotly.toImage = (g, o) => { window.__small = ['xaxis', 'yaxis'].map((a) => [g.layout[a].autorange, g.layout[a].range || null]); return own(g, o); }; })()")
    await press(page, '#rtmGalleryGo')
    await press(page, '#rtmGalleryTabMine')
    await press(page, '#rtmMineKeep')
    check('a model kept has its chart whole in its picture', await settle(page, 'window.__small', [[True, None], [True, None]]), [[True, None], [True, None]])


# ---------------------------------------------------------------------------
# What the axes of a chart are of
# ---------------------------------------------------------------------------
# A chart's axes of numbers, and where each begins and ends.
ENDS = r"""((id) => { const p = document.getElementById(id), f = p._fullLayout || {};
  return Object.fromEntries(Object.keys(f).filter((k) => /^[xy]axis\d*$/.test(k) && f[k].range && !f[k].fixedrange && ['linear', 'log'].includes(f[k].type))
    .map((k) => [k, f[k].range.map((v) => Number(v.toPrecision(6)))])); })"""


async def part_axes(page):
    """A part of every axis of a chart zoomed in on, and something else chosen for it: the axes that are still of the
    same keep the part, and the others are whole, each as the page would draw it had nobody touched the chart."""
    async def drawn(plot):
        await until(page, f"(() => {{ const p = document.getElementById('{plot}'); return !!p._fullLayout && !p.hidden && !RtmUI.state.running; }})()")
        await frames(page, 2)

    async def example(key, tab, plot):
        await page.ev(chosen('rtmExample', key))
        await compiled(page)
        await run(page)
        await page.ev(f"document.querySelector('.rtm-tabs [data-tab=\"{tab}\"]').click()")
        await drawn(plot)

    async def choose(ident, value):
        await page.ev(chosen(ident, value))
        await frames(page, 2)

    async def kept(plot, change, done='true', of=''):
        """The axes that show a part once something has been changed, as the page says; and those that do, against the
        chart drawn afresh. All of them zoomed in on, or those named by how they begin."""
        await page.ev(f"RtmUI.Plotly.whole(document.getElementById('{plot}')).then(() => {{ const e = {ENDS}('{plot}'); return Plotly.relayout('{plot}',"
                      f" Object.fromEntries(Object.entries(e).filter(([a]) => a.startsWith('{of}')).flatMap("
                      "([a, [u, v]]) => [[`${a}.range[0]`, u + 0.35 * (v - u)], [`${a}.range[1]`, u + 0.65 * (v - u)]]))); }).then(() => true)")
        await change()
        await until(page, done)
        await frames(page, 2)
        said = await page.ev(f"RtmUI.Plotly.parts(document.getElementById('{plot}')).map(([a]) => a).sort()")
        shown = await page.ev(f"{ENDS}('{plot}')")
        await page.ev('RtmUI.Plotly.afresh(); RtmUI.TABS[RtmUI.state.tab].show()')
        await frames(page, 2)
        fresh = await page.ev(f"{ENDS}('{plot}')")
        return [said, sorted(a for a in shown if shown[a] != fresh.get(a))]

    def both(*axes):
        return [list(axes), list(axes)]

    async def tick(name):
        await press(page, f'#rtmSeries label:has(input[value="{name}"])')
        await frames(page, 2)

    async def longer():
        await set_text(page, IONS.replace('TEND = 2e4', 'TEND = 5e4'))
        await compiled(page)
        await run(page)

    await open_page(page, 1500, 950)
    # --- two axes of values, each with curves of its own --------------------------------------------------------------------
    await example('calciterate', 'time', 'rtmChartTime')
    titles = "['yaxis', 'yaxis2'].map((a) => document.getElementById('rtmChartTime').layout[a].title.text)"
    was = await page.ev(titles)
    check('Against time, one of two curves on the right-hand axis taken away: the axis is another by its title, and still of the other',
          [await kept('rtmChartTime', lambda: tick('SI(Calcite)')), was, await page.ev(titles)],
          [both('xaxis', 'yaxis', 'yaxis2'), ['Ca_mg (mg/kgw)', 'pH, SI(Calcite)'], ['Ca_mg (mg/kgw)', 'pH']])
    check('  a curve that comes on the left is nothing to the right-hand axis', await kept('rtmChartTime', lambda: tick('CO2')), both('xaxis', 'yaxis2'))
    # --- into the rock, behind another cell --------------------------------------------------------------------------------
    await example('rockdiffusion', 'profile', 'rtmChartProfile')
    check('Against distance, into the rock behind another cell: the same depths and the same values',
          await kept('rtmChartProfile', lambda: choose('rtmProfileLayer', '1')), both('xaxis', 'yaxis'))
    # --- a diagram of one thing varied, and of two -------------------------------------------------------------------------
    await example('bjerrum', 'diagram', 'rtmChartDg')
    await choose('rtmDgShow', 'logc')
    check('a diagram of another element, its values titled as the last one\'s: the same pH, other values',
          await kept('rtmChartDg', lambda: choose('rtmDgEl', 'Ca')), both('xaxis'))
    async def wider():
        await page.ev(chosen('rtmDgXTo', '13'))
        await page.ev("(() => { window.__dg = RtmUI.state.dgResult; document.getElementById('rtmDgGo').click(); })()")
    check('  worked out again from pH 2 to 13 and not to 12: from the one end to the other', await kept('rtmChartDg', wider, 'RtmUI.state.dgResult !== window.__dg'), both('yaxis'))
    await example('pourbaix', 'diagram', 'rtmChartDg')
    outlined = '!RtmUI.state.dgBoundsAsked'
    await until(page, outlined)
    check('a map of the solids too: over the same pH and Eh, and still so once its outlines have come',
          await kept('rtmChartDg', lambda: choose('rtmDgIn', 'water'), outlined), both('xaxis', 'yaxis'))
    # --- a budget -----------------------------------------------------------------------------------------------------------
    await set_text(page, IONS)
    await compiled(page)
    await run(page)
    await page.ev("document.querySelector('.rtm-tabs [data-tab=\"composition\"]').click()")
    await choose('rtmCompView', 'budget')
    await choose('rtmCompBudgetOf', 'element:Ca')
    check('a budget of another element: the same stretch of the run, other amounts',
          await kept('rtmChartComp', lambda: choose('rtmCompBudgetOf', 'element:Na')), both('xaxis'))
    check('  and after a longer run, seen to its end', await kept('rtmChartComp', longer), both('yaxis'))
    # Calcium in two species, so that where it is can be drawn.
    paired = IONS.replace('TEND = 2e4', 'TEND = 5e4') + 'CaSO4  1e-5  D=1e-9  left=2e-4\n'
    await set_text(page, paired)
    await compiled(page)
    await run(page)
    await choose('rtmCompView', 'where')
    await choose('rtmCompAs', 'amount')
    await choose('rtmCompAlong', 'distance')
    await page.ev("(() => { const e = document.getElementById('rtmCompAt'); e.value = Math.round(0.6 * Number(e.max)); e.dispatchEvent(new Event('input', { bubbles: true })); e.dispatchEvent(new Event('change', { bubbles: true })); })()")
    reach = "document.getElementById('rtmChartComp').layout.yaxis.range"

    async def richer():
        await set_text(page, paired.replace('left=2e-3', 'left=2.4e-3'))
        await compiled(page)
        await run(page)
    first = await page.ev(reach)
    held = await kept('rtmChartComp', richer)
    check('  where an element is, along the column, with a fifth more of it coming in: the same axes, though the page has them reach further',
          [held, await page.ev(reach) != first], [both('xaxis', 'yaxis'), True])
    # --- a map of time and distance -----------------------------------------------------------------------------------------
    await set_text(page, IONS)
    await compiled(page)
    await run(page)
    await page.ev("document.querySelector('.rtm-tabs [data-tab=\"gradient\"]').click()")
    await drawn('rtmChartGradient')
    check('Time × distance after a longer run: the same stretch of the column, the run to its end', await kept('rtmChartGradient', longer), both('yaxis'))
    # --- the runs of a distribution, a sweep, a fit ------------------------------------------------------------------------
    await example('frontuncertainty', 'uncertainty', 'rtmChartUn')
    await choose('rtmUnShow', 'spread')
    check('how many runs came to what, of another species: neither its values nor how many are the same',
          await kept('rtmChartUn', lambda: choose('rtmUnKey', 'X')), both())
    await example('exchangesweep', 'sweep', 'rtmChartSw')
    await until(page, '!!RtmUI.state.swResult')
    await choose('rtmSwShow', 'summary')

    async def others():
        await page.ev(chosen('rtmSwValues', '2e-3, 4e-3, 8e-3, 1.6e-2'))
        await page.ev("(() => { window.__sw = RtmUI.state.swResult; document.getElementById('rtmSwGo').click(); })()")
    check('a sweep made again over other values: from the first of them to the last',
          await kept('rtmChartSw', others, 'RtmUI.state.swResult !== window.__sw && !RtmUI.state.running', of='x'), both())
    # --- a fit made again: the squares it is drawn on reach as far as the numbers do ----------------------------------------
    await example('calcitefit', 'fit', 'rtmChartFit')
    await until(page, '!!RtmUI.state.fitResult && !RtmUI.state.fitBusy')
    await choose('rtmFitShow', 'match')

    async def again():
        await page.ev('window.__fit = RtmUI.state.fitResult')
        await set_text(page, await page.ev("RtmUI.state.text.replace('CO2       1e-3', 'CO2       1e-4')"))
        await compiled(page)
        await run(page)
        await page.ev("document.getElementById('rtmFitGo').click()")
    reach = "((p) => [p.layout.xaxis.range, p.layout.xaxis2.range])(document.getElementById('rtmChartFit'))"
    first = await page.ev(reach)
    held = await kept('rtmChartFit', again, 'RtmUI.state.fitResult !== window.__fit && !RtmUI.state.fitBusy')
    check('a run against what was measured, run and fitted again with less CO2: still what is shown, on the same axes, though the page has them reach further',
          [held, await page.ev("document.getElementById('rtmFitShow').value"), await page.ev(reach) != first],
          [both('xaxis', 'xaxis2', 'yaxis', 'yaxis2'), 'match', True])
    # --- PHREEQC's view of a run, gone through ------------------------------------------------------------------------------
    await page.ev(chosen('rtmExample', 'acidcolumn'))
    await compiled(page)
    await run(page)
    await page.ev("document.querySelector('.rtm-tabs [data-tab=\"phreeqc\"]').click()")
    await press(page, '#rtmPqLook')
    await drawn('rtmChartPq')
    await choose('rtmPqMode', 'distance')
    last = await page.ev("document.getElementById('rtmPqTime').options.length - 1")
    title = "document.getElementById('rtmChartPq').layout.xaxis.title.text"
    was = await page.ev(title)
    check('PHREEQC\'s view along the column at another time, the time in the axis\'s title: the same distances',
          [await kept('rtmChartPq', lambda: choose('rtmPqTime', last - 1), of='x'), await page.ev(title) != was], [both('xaxis'), True])


# ---------------------------------------------------------------------------
# The word the cursor is on
# ---------------------------------------------------------------------------
COLUMN = """# A salt down a column of sand, some of it taken up on the way.
<SETTINGS>
MODE = transport
CELLS = 10
LENGTH = 0.1
DIFFUSION = 1
ADVECTION = 1
VELOCITY = 1e-5
LEFT = robin    # the flow brings it in
RIGHT = free
TEND = 2e4

<SPECIES>
salt   0   D=1e-9  left=1
D      1   immobile

<REACTIONS>
salt + D => D, k = 2e-6
"""
LINE = "document.getElementById('rtmUses').textContent"
NEUTRAL = 'Put the cursor on a name to see where it is used, or on another word to see what it means.'
OF_LEFT = ('LEFT \u2014 what lies beyond the left end \u00b7 robin: water flowing in with each species\u2019 left= in it, and nothing else crosses'
           ' \u00b7 or dirichlet, reservoir, neumann, free \u00b7 Help')


# ---------------------------------------------------------------------------
# Along the column
# ---------------------------------------------------------------------------
def strip(length, names=('Flat', 'Front', 'Far'), data=''):
    """A column so many metres long with three species in it, by diffusion alone: the first is the same all along it, the
    second comes in from the left, and so does the third, twice as much of it. By the end they are some way in."""
    a, b, c = names
    return (f'## A strip of {length} m\n<SETTINGS>\nMODE = transport\nCELLS = 20\nLENGTH = {length}\nTEND = {5e7 * length * length:g}\n\n'
            f'<SPECIES>\n{a}  1e-3  D=1e-9  left=1e-3\n{b}  0  D=1e-9  left=1e-3\n{c}  0  D=1e-9  left=2e-3\n{data}')


ALONG = "[RtmUI.state.profileSpecies, RtmUI.state.gradSpecies]"
PICKED = "['rtmProfileSpecies', 'rtmGradSpecies'].map((id) => document.getElementById(id).value)"
CENTRES = "Array.from(RtmUI.state.result.model.centres)"


async def part_along(page):
    """What is along a column in the unit that reads best on a chart, in a list and in a note, and in metres in a file; and
    what the charts along it open on."""
    async def made(text):
        await set_text(page, text)
        await compiled(page)
        return await run(page)

    async def opened(text):
        """A model out of a file: another one, where a text that is changed in its box is the same one still."""
        await give_files(page, '#rtmFile', [['strip.rtm', text]])
        await until(page, f"document.getElementById('rtmText').value === {json.dumps(text)}")
        await compiled(page)
        return await run(page)

    async def open_tab(tab, plot):
        await page.ev(f"document.querySelector('.rtm-tabs [data-tab=\"{tab}\"]').click()")
        await until(page, f"(() => {{ const p = document.getElementById('{plot}'); return !!p._fullLayout && !p.hidden; }})()")
        await frames(page, 2)

    async def rows_of(tab):
        """The CSV of a tab, saved from its menu, as rows."""
        await page.ev('window.__saved.length = 0')
        await page.ev(f"document.querySelector('[data-pane=\"{tab}\"][data-as=\"csv\"]').click()")
        await until(page, 'window.__saved.length === 1')
        return list(csv.reader(io.StringIO(await page.ev('window.__saved[0].text'))))

    def near(got, want):
        return len(got) == len(want) and all(abs(float(a) - b) <= 1e-9 * abs(b) for a, b in zip(got, want))

    await open_page(page, 1500, 950)
    # --- the built-in model, a film of 200 micrometres ----------------------------------------------------------------------
    first = await page.ev("(() => { const m = RtmUI.state.compiled; return [m.species[0], !!m.fixed[0], m.species.find((s, i) => !m.fixed[i])]; })()")
    check('before a run nothing is chosen on Against distance and Gradient', [first[1], await page.ev(ALONG)], [True, ['', '']])
    await run(page)
    spread = await page.ev("""(() => { const r = RtmUI.state.result, m = r.model;
      const along = (nm) => Array.from({ length: m.fracture }, (_, c) => r.states[(r.n - 1) * r.width + c * m.nspecies + m.species.indexOf(nm)]);
      return Object.fromEntries([m.species.find((s, i) => !m.fixed[i]), RtmUI.state.profileSpecies].map((nm) => [nm, 1 - Math.min(...along(nm)) / Math.max(...along(nm))])); })()""")
    on = await page.ev(ALONG)
    check('once it has run they open on one that differs along the column, where the first that is not held fixed is as good as the same in every cell',
          [on[0] == on[1], await page.ev(PICKED) == on, spread[first[2]] < 0.1, spread[on[0]] > 0.3], [True] * 4)
    await open_tab('profile', 'rtmChartProfile')
    seen = await page.ev("""(() => { const p = document.getElementById('rtmChartProfile'), l = p._fullLayout;
      return [l.xaxis.title.text, Array.from(p.data[0].x), document.getElementById('rtmProfileNote').textContent.split('; ')[0]]; })()""")
    centres = await page.ev(CENTRES)
    check('its distances are in micrometres on Against distance, on the axis, in the curves and in the note', [seen[0], near(seen[1], [1e6 * x for x in centres]), seen[2]],
          ['distance from the left-hand face (µm)', True, '20 cells over 200 µm'])
    rows = await rows_of('profile')
    check('  and in metres in the CSV of it, a row for each cell', [rows[0][0], near([row[0] for row in rows[1:]], centres)], ['distance from the left-hand face (m)', True])
    await open_tab('gradient', 'rtmChartGradient')
    for view, axis in (('map', 'yaxis'), ('contour', 'yaxis'), ('surface', 'scene.yaxis')):
        await page.ev(chosen('rtmGradView', view))
        await until(page, f"document.getElementById('rtmChartGradient').data[0].type === '{ {'map': 'heatmap'}.get(view, view) }'")
        await frames(page, 2)
        got = await page.ev(f"(() => {{ const p = document.getElementById('rtmChartGradient'), t = p.data[0]; return [p._fullLayout.{axis}.title.text, Array.from(t.y), /µm/.test(t.hovertemplate)]; }})()")
        rows = await rows_of('gradient')
        check(f'  so too on Gradient, as {"a map" if view == "map" else "contours" if view == "contour" else "a surface"}, where the pointer is, and in the CSV of it',
              [got[0], near(got[1], [1e6 * x for x in centres]), got[2], 'distance (m) down' in rows[0][0], near([row[0] for row in rows[1:]], centres)],
              ['distance from the left-hand face (µm)' if view != 'surface' else 'distance (µm)', True, True, True, True])
    await page.ev(chosen('rtmGradView', 'map'))
    await open_tab('time', 'rtmChartTime')
    check('a cell is named by its place in the same unit, in the list of cells and in what the model is', [
        await page.ev("[0, 19].map((c) => [...document.getElementById('rtmCell').options].find((o) => o.value === String(c)).textContent)"),
        await page.ev("document.getElementById('rtmFacts').textContent.includes('200 µm')")], [['0 (5 µm)', '19 (195 µm)'], True])

    # --- other columns ---------------------------------------------------------------------------------------------------------
    got = {}
    for length, sign in ((0.005, 'mm'), (0.0999, 'mm'), (0.1, 'm'), (20, 'm')):
        await made(strip(length))
        await open_tab('profile', 'rtmChartProfile')
        f = 1000 if sign == 'mm' else 1
        got[length] = await page.ev("""(() => { const p = document.getElementById('rtmChartProfile');
          return [p._fullLayout.xaxis.title.text, p.data[0].x[19], document.getElementById('rtmProfileNote').textContent.split('; ')[0]]; })()""")
        got[length][1] = abs(got[length][1] / (0.975 * length * f) - 1) < 1e-9
        got[length].append((await rows_of('profile'))[0][0])
    check('a column of 5 mm, and one just under 0.1 m, in millimetres; from 0.1 m on in metres; a file in metres always', got, {
        n: [f'distance from the left-hand face ({sign})', True, f'20 cells over {said}', 'distance from the left-hand face (m)']
        for n, sign, said in ((0.005, 'mm', '5 mm'), (0.0999, 'mm', '99.9 mm'), (0.1, 'm', '0.1 m'), (20, 'm', '20 m'))})
    # Zoomed in on, and drawn again: the part is of the same column in the same unit.
    await made(strip(0.005))
    await open_tab('profile', 'rtmChartProfile')
    await page.ev("Plotly.relayout('rtmChartProfile', { 'xaxis.range[0]': 1, 'xaxis.range[1]': 2 }).then(() => true)")
    await made(strip(0.005).replace('left=2e-3', 'left=3e-3'))
    await frames(page, 2)
    check('  a part of it zoomed in on is kept in that unit when the model is run again', await page.ev(f"{ON_CHART}('rtmChartProfile')[0]"), [1, 2])
    await page.ev("RtmUI.Plotly.whole(document.getElementById('rtmChartProfile')).then(() => true)")

    # --- what the charts open on ------------------------------------------------------------------------------------------------
    await page.ev("document.querySelector('.rtm-tabs [data-tab=\"model\"]').click()")
    await opened('<SETTINGS>\nTEND = 10\n\n<SPECIES>\nHeld 1 fixed\nA 1\nB 0\n\n<REACTIONS>\nA => B, k = 0.3\n')
    check('a stirred water has nothing along it: none is chosen, and the lists stand at the first that is not held fixed', [await page.ev(ALONG), await page.ev(PICKED)], [['', ''], ['A', 'A']])
    await opened(strip(0.5))
    chose = [await page.ev(ALONG)]
    # Another run in which that one is the same everywhere: it stays all the same.
    await made(strip(0.5).replace('Front  0', 'Front  1e-3'))
    chose.append(await page.ev(ALONG))
    check('a model whose first species is the same all along the column opens on the second; and stays there at its next run, whatever that comes to', chose, [['Front', 'Front']] * 2)
    await page.ev(chosen('rtmGradSpecies', 'Flat'))
    await made(strip(0.5))
    check('  what the reader chooses is kept at the next run', [await page.ev(ALONG), await page.ev(PICKED)], [['Front', 'Flat']] * 2)
    await opened(strip(0.5, ('Flat', 'Third', 'Front')))
    check('  and in another model that has it, while what the page chose is chosen again', await page.ev(ALONG), ['Third', 'Flat'])
    await goto(page)
    await opened(strip(0.5, ('Flat', 'Fourth', 'Third')))
    check('  so too once the page has been loaded again', await page.ev(ALONG), ['Fourth', 'Flat'])
    await opened(strip(0.5, ('One', 'Two', 'Three')))
    check('  a choice that the next model does not have is let go', [await page.ev(ALONG), await page.ev(PICKED)], [['Two', 'Two']] * 2)
    data = '\n<DATA>\ndistance  C  at = 6e6\n0.05  1.5e-3\n0.1  1e-3\n'
    await opened(strip(0.5, ('A', 'B', 'C'), data))
    check('  and what has been measured along the column comes before any other', await page.ev(ALONG), ['C', 'C'])


async def part_words(page):
    await open_page(page, 1500, 950)
    await page.ev("document.querySelector('[data-tab=\"model\"]').click()")
    await set_text(page, COLUMN)
    await compiled(page)

    async def cursor(what, back=0, text=COLUMN):
        """The cursor put after the first place `what` stands at in the text, so many characters back from its end."""
        at = text.index(what) + len(what) - back
        await select_text(page, at, at)

    # --- a setting --------------------------------------------------------------------------------------------------------
    await cursor('A salt')
    check('on a comment the line says what it is for', await settle(page, LINE, NEUTRAL), NEUTRAL)
    for where, back in (('LEFT', 0), ('LEFT = rob', 0), ('LEFT = robin', 0), ('LEFT = robin', 6)):
        await cursor(where, back)
        check(f'on {where[:len(where) - back]!r} it says what the setting is, what the value it has does, and what else it may be',
              await settle(page, LINE, OF_LEFT), OF_LEFT)
    link = "[...document.querySelectorAll('#rtmUses button')].findIndex((b) => b.textContent === '%s') + 1"
    nth = await page.ev(link % 'dirichlet')
    await inputs(page)
    await press(page, f'#rtmUses button:nth-of-type({nth})')
    other = COLUMN.replace('LEFT = robin ', 'LEFT = dirichlet ')
    check('a press on another value puts it in the text, in the place of the one that was there, and nothing else is changed',
          await settle(page, TEXT, other), other)
    said = OF_LEFT.replace('robin: water flowing in with each species\u2019 left= in it, and nothing else crosses \u00b7 or dirichlet, reservoir',
                           'dirichlet: a large water that stays as each species\u2019 left= has it \u00b7 or reservoir').replace('neumann, free', 'neumann, robin, free')
    check('  the line is then of that value, the one that was there among the others', await settle(page, LINE, said), said)
    await compiled(page)
    check('  the model is compiled with it, and the keyboard is in the text, at the value',
          [await page.ev('RtmUI.state.compiled.settings.LEFT'), await page.ev('document.activeElement.id'), await page.ev(SEL)],
          ['dirichlet', 'rtmText', [other.index('dirichlet'), other.index('dirichlet') + 9]])
    await undo(page)
    check('  and one undo has the text as it was', await settle(page, TEXT, COLUMN), COLUMN)
    await compiled(page)

    # --- its Help ----------------------------------------------------------------------------------------------------------
    await cursor('LEFT')
    await settle(page, LINE, OF_LEFT)
    await press(page, f"#rtmUses button:nth-of-type({await page.ev(link % 'Help')})")
    seen = """(() => { const h = document.getElementById('help-ends').getBoundingClientRect(), t = document.getElementById('rtmHelpText').getBoundingClientRect();
      return RtmUI.state.tab === 'help' && h.height > 0 && h.top >= t.top - 2 && h.top < t.top + 0.4 * t.height; })()"""
    check('Help goes to the part of the Help about it', await until(page, seen), True)
    await page.ev("document.querySelector('[data-tab=\"model\"]').click()")

    # --- a key, a word, a function, a name -----------------------------------------------------------------------------------
    says = {
        '<SPECIES': '<SPECIES> \u2014 what there is in the model: each by its name, how much of it at the start, and what it may do \u00b7 Help',
        ' D=1e-9': 'D \u2014 how fast it spreads by itself in the water, in m\u00b2/s: a number, or a parameter given by cell \u00b7 Help',
        'immobile': 'immobile \u2014 stays where it is, whatever flows or spreads \u00b7 Help',
        'k = 2e-6': 'k \u2014 how fast it goes: the rate is k times how much there is of each on the left \u00b7 try other numbers\u2026 \u00b7 Help',
        'TEND': 'TEND \u2014 how long the run is, in seconds, or with a unit of its own after the number, 30 d \u00b7 try other numbers\u2026 \u00b7 Help',
        'salt   0': '0 \u2014 salt at the start \u00b7 try other numbers\u2026',
    }
    got = {}
    for where, want in says.items():
        await cursor(where)
        got[where] = await settle(page, LINE, want, limit=10)
    check('it explains a heading, a key with its number, a word, and names a number that has no word', got, says)
    await cursor('A salt')
    check('  and on the comment again, it says what it is for', await settle(page, LINE, NEUTRAL), NEUTRAL)
    await cursor('\nD   ', 3)
    named = 'D rename\u2026 \u2014 in the list of species on line 15 \u00b7 on both sides of line 18'
    check('a name is where it is used, as a species called D is, where D= is the key', await settle(page, LINE, named), named)
    check('  the lines it is on marked beside their numbers', await page.ev('[...RtmUI.state.useLines]'), [15, 18])
    await cursor(' D=1e-9')
    await settle(page, LINE, says[' D=1e-9'])
    check('  and none for a word that is explained', await page.ev('[...RtmUI.state.useLines]'), [])

    # --- a number, to its slider ---------------------------------------------------------------------------------------------------
    async def to_slider(where):
        await cursor(where)
        want = await settle(page, f"{LINE}.includes('try other numbers')", True)
        await press(page, f"#rtmUses button:nth-of-type({await page.ev(link % 'try other numbers…')})")
        await frames(page)
        return [want] + await page.ev("""[document.getElementById('sec-tune').open, [...document.querySelectorAll('.rtm-tune-row select')].map((e) => e.value),
          (() => { const e = document.activeElement, row = e && e.closest('.rtm-tune-row'); return row && e.type === 'range' ? row.querySelector('select').value : ''; })(),
          (() => { const r = document.activeElement.getBoundingClientRect(), b = document.querySelector('.rtm-side-scroll').getBoundingClientRect();
            return r.height > 0 && r.top >= b.top && r.bottom <= b.bottom; })()]""")
    rate = 'rate:salt + D => D | k'
    check('try other numbers opens Try a number with that number in it, its slider in sight and under the keyboard',
          await to_slider('k = 2e-6'), [True, True, [rate], rate, True])
    check('  another one takes the row, the first not having been moved', await to_slider('TEND = 2e4'), [True, True, ['setting:TEND'], 'setting:TEND', True])
    down = {'type': 'rawKeyDown', 'key': 'ArrowRight', 'code': 'ArrowRight', 'windowsVirtualKeyCode': 39, 'nativeVirtualKeyCode': 39}
    await page.call('Input.dispatchKeyEvent', down, session=page.sid)
    await page.call('Input.dispatchKeyEvent', dict(down, type='keyUp'), session=page.sid)
    moved = await until(page, f"/TEND = 2\\d{{3,4}}\\n|TEND = 2\\.\\d+e4\\n/.test({TEXT}) && !RtmUI.state.running")
    # The number moved, the chart of it is in front; back to the text.
    await page.ev("document.querySelector('[data-tab=\"model\"]').click()")
    now = await page.ev(TEXT)
    at = now.index('k = 2e-6') + 8
    await select_text(page, at, at)
    await until(page, f"{LINE}.includes('try other numbers')")
    await press(page, f"#rtmUses button:nth-of-type({await page.ev(link % 'try other numbers…')})")
    check('  and one more comes under a number that has been moved', [moved, await settle(page, "[...document.querySelectorAll('.rtm-tune-row select')].map((e) => e.value)", ['setting:TEND', rate])],
          [True, ['setting:TEND', rate]])

    # --- a text that does not compile --------------------------------------------------------------------------------------------------
    broken = COLUMN.replace('k = 2e-6', 'k =')
    await set_text(page, broken)
    status = await compiled(page)
    await cursor('LEFT', text=broken)
    left = await settle(page, LINE, OF_LEFT)
    await cursor('CELLS = 10', text=broken)
    cells = 'CELLS \u2014 how many cells the column is cut into: more of them are more exact, and slower \u00b7 Help'
    check('a text that does not compile is explained all the same, and no number of it is offered',
          [await page.ev('RtmUI.state.compiled === null || !!RtmUI.state.compileError'), left, await settle(page, LINE, cells)], [True, OF_LEFT, cells])
    if not status:
        print('      (the status line said nothing of the text that does not compile)')

    # --- what is coloured ---------------------------------------------------------------------------------------------------------------
    # The page's own copy of the text under the box, of every example: each word coloured as one of the language is one the line explains.
    mute = await page.ev("""(() => {
      const box = document.getElementById('rtmText');
      const was = box.value;
      const out = [];
      let seen = 0;
      for (const e of [...RtmUI.EXAMPLES, { id: 'built-in', text: RTM_DEFAULT_MODEL }]) {
        const text = String(e.text);
        box.value = text;
        RtmUI.state.text = text;
        RtmUI.renderHighlight();
        const lines = text.split('\\n');
        const code = document.getElementById('rtmHighlight').firstElementChild;
        let from = 0;
        [...code.children].forEach((row, i) => {
          for (const k of row.querySelectorAll('.hl-key')) {
            const r = document.createRange();
            r.setStart(row, 0);
            r.setEndBefore(k);
            const at = from + r.toString().length;
            seen += 1;
            if (!RtmWords.wordAt(text, at, at) && !RtmModel.nameAt(text, at, at)) out.push([e.id, i + 1, k.textContent]);
          }
          from += (lines[i] || '').length + 1;
        });
      }
      box.value = was;
      RtmUI.state.text = was;
      RtmUI.renderHighlight();
      return [seen > 1000, out];
    })()""")
    check('every word the page colours as one of the language, in every example and the built-in model, is one it explains', mute, [True, []])

    # --- a phone ---------------------------------------------------------------------------------------------------------------------------
    await set_text(page, COLUMN)
    await compiled(page)
    await size(page, 390, 844, mobile=True)
    await cursor('LEFT')
    await settle(page, LINE, OF_LEFT)
    check('on a phone the line wraps, and nothing of it is beyond the edge', await page.ev("""(() => { const w = document.documentElement.clientWidth;
      const box = document.getElementById('rtmUses');
      return [box.scrollWidth <= box.clientWidth + 1, [...box.querySelectorAll('*')].filter((e) => { const r = e.getBoundingClientRect(); return r.left < -0.5 || r.right > w + 0.5; }).length]; })()"""), [True, 0])
    await size(page, 1500, 950)


async def part_earlier(page):
    await open_page(page, 1500, 950)
    reset = "document.querySelector('[data-on-click=\"rtm:resetModel\"]').click()"
    for title, k in (('The first', 1), ('The second', 2), ('The third', 3)):
        await set_text(page, tiny(title, k))
        await compiled(page)
        await page.ev(reset)
        await compiled(page)
    card = "[...document.querySelectorAll('.rtm-card.earlier')].find((c) => c.querySelector('.rtm-card-title').textContent === %s)"
    aside = "(JSON.parse(localStorage.getItem('kvot-rtm-aside-v1')) || []).map((x) => x.title)"
    listed = "[...document.querySelectorAll('#rtmExample optgroup[label=\"Your earlier texts\"] option')].map((o) => o.textContent.split(' — ')[0])"
    note = "(() => { const n = document.getElementById('rtmAsideNote'); return n.hidden ? '' : document.getElementById('rtmAsideText').textContent; })()"
    await press(page, '#rtmGalleryGo')
    await press(page, '#rtmGalleryTabMine')
    check('the texts put aside stand after your models, the latest first, each with when it was and what is in it',
          await page.ev(f"""[document.querySelector('.rtm-gallery-none').textContent.slice(0, 17), {EARLIER},
            [...document.querySelectorAll('.rtm-card.earlier')].map((c) => [/^put aside .+ \\d\\d:\\d\\d$/.test(c.querySelector('.rtm-card-when').textContent),
              c.querySelector('.rtm-card-pic').firstChild.textContent])]"""),
          ['Nothing here yet.', ['The third', 'The second', 'The first'], [[True, '2\u00a0species']] * 3])
    await fill(page, '#rtmGalleryFind', 'second')
    check('  one of them looked for', await page.ev(EARLIER), ['The second'])
    await fill(page, '#rtmGalleryFind', '')
    # --- kept -------------------------------------------------------------------------------------------------------------
    await page.ev((card % json.dumps('The second')) + ".querySelector('.rtm-card-foot button').click()")
    check('Keep makes one of them a model of yours, which stands among the texts put aside no more',
          [await settle(page, CARDS, ['The second']), await page.ev(EARLIER), await page.ev(SAID), await page.ev(HELD), await page.ev(aside)],
          [['The second'], ['The third', 'The first'], 'Kept as “The second”.', [['The second', tiny('The second', 2), False]], ['The third', 'The first']])
    # --- forgotten, by the keyboard, and brought back by it ---------------------------------------------------------------------
    shown = await page.ev(note)
    await page.ev((card % json.dumps('The third')) + ".querySelector('.rtm-card-foot button:last-child').focus()")
    await key(page, 'Enter')
    check('Forget takes one out of the list, the browser and the line under the toolbar that offered it, and the keyboard stands on what undoes it',
          [shown, await settle(page, EARLIER, ['The first']), await page.ev(SAID), await page.ev(aside), await page.ev(listed), await page.ev(note), await page.ev('document.activeElement.id')],
          ['Your earlier text, “The third”, was put aside.', ['The first'], '“The third” is forgotten.', ['The first'], ['The first'], '', 'rtmMineUndo'])
    await key(page, 'Enter')
    check('  and back to where it was', [await settle(page, EARLIER, ['The third', 'The first']), await page.ev(SAID), await page.ev(aside)],
          [['The third', 'The first'], '“The third” is back.', ['The third', 'The first']])
    forget = '.rtm-card.earlier .rtm-card-foot button:last-child'
    await twice(page, forget, again=forget)
    check('Forget pressed twice in a hurry takes one, though the next card has come up in its place',
          [await settle(page, EARLIER, ['The first']), await page.ev(SAID), await page.ev(aside)], [['The first'], '“The third” is forgotten.', ['The first']])
    await press(page, '#rtmMineUndo')
    await settle(page, EARLIER, ['The third', 'The first'])
    await press(page, '.rtm-gallery-earlier-head button:last-child')
    check('Forget them all: none in the window or in the list of examples, and the browser keeps nothing of them',
          [await settle(page, EARLIER, []), await page.ev(SAID), await page.ev(listed), await page.ev("localStorage.getItem('kvot-rtm-aside-v1')"), await page.ev("document.getElementById('rtmMineUndo').textContent")],
          [[], 'The 2 are forgotten.', [], None, 'Bring them back'])
    await press(page, '#rtmMineUndo')
    check('  and all of them back', [await settle(page, EARLIER, ['The third', 'The first']), await page.ev(SAID)], [['The third', 'The first'], 'They are back.'])
    # --- a text that is one of yours already -------------------------------------------------------------------------------------
    await give_files(page, '#rtmMineFile', [['another name.rtm', tiny('The third', 3)]])
    await settle(page, CARDS, ['another name', 'The second'])
    await page.ev((card % json.dumps('The third')) + ".querySelector('.rtm-card-foot button').click()")
    check('Keep, where the same text is one of yours already, says which', [await settle(page, EARLIER, ['The first']), await page.ev(CARDS), await page.ev(SAID)],
          [['The first'], ['another name', 'The second'], 'That is “another name”, which is here already.'])
    # --- brought back ---------------------------------------------------------------------------------------------------------------
    await key(page, 'Escape')
    await page.ev("document.querySelector('[data-tab=\"time\"]').click()")
    await press(page, '#rtmGalleryGo')
    await until(page, OPEN)
    await page.ev((card % json.dumps('The first')) + ".querySelector('.rtm-card-press').click()")
    await compiled(page)
    check('one pressed is in the page again, on the Model tab', await page.ev(f"[{TEXT}, RtmUI.state.tab, {OPEN}, {note}, {aside}]"),
          [tiny('The first', 1), 'model', False, '“The first” is back.', []])
    # --- one of yours, opened and left as it is -----------------------------------------------------------------------------------------
    own = "(() => { const e = document.getElementById('rtmExample'); e.value = [...e.options].find((o) => o.textContent === %s).value; e.dispatchEvent(new Event('change', { bubbles: true })); })()"
    await page.ev(own % json.dumps('The second'))
    await compiled(page)
    was = await page.ev(aside)
    await page.ev(own % json.dumps('another name'))
    await compiled(page)
    same = await page.ev(f'[{aside}, {note}]')
    await set_text(page, tiny('The third', 3.5))
    await compiled(page)
    await page.ev(own % json.dumps('The second'))
    await compiled(page)
    check('one of your models left as it is kept takes no place among them; one that was changed does',
          [was, same, await page.ev(aside)], [['The first'], [['The first'], ''], ['The third', 'The first']])
    # --- and nothing left of a model -----------------------------------------------------------------------------------------------------
    await set_text(page, tiny('Kvarnberg', 4))
    await compiled(page)
    await press(page, '#rtmGalleryGo')
    await press(page, '#rtmMineKeep')
    called = await settle(page, CARDS, ['Kvarnberg', 'another name', 'The second'])
    check('opened from one of yours and given another title, it is kept by that', called, ['Kvarnberg', 'another name', 'The second'])
    has = """(async () => { const kept = Object.keys(localStorage).filter((k) => localStorage.getItem(k).includes('Kvarnberg')).sort();
      return [kept, (await RtmLibrary.openStore().all()).filter((m) => m.text.includes('Kvarnberg')).length]; })()"""
    there = await page.ev(has)
    await page.ev("[...document.querySelectorAll('.rtm-card.own:not(.earlier)')][0].querySelector('.rtm-card-foot button:last-child').click()")
    await settle(page, CARDS, ['another name', 'The second'])
    await key(page, 'Escape')
    await page.ev(reset)
    await compiled(page)
    await press(page, '#rtmGalleryGo')
    await press(page, '.rtm-gallery-earlier-head button:last-child')
    await settle(page, EARLIER, [])
    check('a model deleted, the page reset and its text forgotten: nothing of it is left in the browser', [len(there[0]) > 0, there[1], await page.ev(has)], [True, 1, [[], 0]])


# ---------------------------------------------------------------------------
# Nothing taken from under the hands
# ---------------------------------------------------------------------------
MEASURED = """## Two steps, measured

<SETTINGS>
MODE = batch
TEND = 10

<SPECIES>
A  1.0
B  0
C  0

<PARAMETERS>
k1  all  0.5
k2  all  0.2

<REACTIONS>
A => B, r = k1*[A]
B => C, r = k2*[B]

<DATA>
time   A      B      cell = 0
1      0.60   0.35
2      0.37   0.50
4      0.14   0.58
8      0.02   0.42
"""
# Where the keyboard is: the control's kind, its row, and what it is called or says.
KEYBOARD = """(() => { const a = document.activeElement; return a === document.body ? 'nowhere'
  : [a.tagName.toLowerCase(), a.dataset.row || a.dataset.key || a.id, a.getAttribute('aria-label') || a.textContent.trim().slice(0, 30)].filter(Boolean).join(' | '); })()"""
# The page's timers: how many of those of a tenth of a second and more have gone off (window.__fired); and the second that a
# button can be held for made a minute, while window.__patient says so, so that a Mac with much to do is not taken for it.
TIMERS = """(() => { const own = window.setTimeout; window.__fired = 0; window.__patient = true;
  window.setTimeout = (f, ms = 0, ...rest) => own((...a) => { if (ms >= 100) window.__fired += 1; f(...a); }, ms === 1000 && window.__patient ? 60000 : ms, ...rest); })()"""
# redraw on a box of its own: what is in it is what it is told, by markup or by elements, and which of its elements are the ones it had.
REDRAW = """(() => { const box = document.createElement('div'); document.body.append(box);
  const row = (k, n, on) => `<p class="r">${n} <input type="text" data-row="${k}" value="${n}"><label><input type="checkbox" value="${k}"${on ? ' checked' : ''}>${k}</label>`
    + `<select data-row="${k}"><option value="x">x</option><option value="y"${on ? ' selected' : ''}>y</option></select><button type="button" data-on-click="none" data-key="${k}"${on ? ' disabled' : ''}>${k}</button></p>`;
  const says = () => [...box.querySelectorAll('p')].map((p) => [p.firstChild.data.trim(), p.children[0].value, p.querySelector('[type=checkbox]').checked, p.querySelector('select').value, p.querySelector('button').textContent, p.querySelector('button').disabled]);
  const out = {};
  RtmUI.redraw(box, `<h4>Three</h4>${row('a', 1, false)}${row('b', 2, false)}${row('c', 3, true)}`);
  const was = [...box.querySelectorAll('button, input, select')];
  const kept = () => [...box.querySelectorAll('button, input, select')].map((e) => was.indexOf(e));
  out.first = says();
  // Used by hand in between: typed in, ticked and chosen, which the markup alone does not put right.
  box.querySelectorAll('input[type=text], select').forEach((e) => { e.value = e.type === 'text' ? 'by hand' : 'y'; });
  box.querySelectorAll('input[type=checkbox]').forEach((e) => { e.checked = !e.checked; });
  RtmUI.redraw(box, `<h4>Three</h4>${row('a', 1, true)}${row('b', 22, false)}${row('c', 3, false)}`);
  out.changed = [says(), kept()];
  // What is being typed stays until it is taken; then the field is as any other.
  const f = box.querySelector('input[data-row=a]');
  const as = () => { RtmUI.redraw(box, `<h4>Three</h4>${row('a', 1, true)}${row('b', 22, false)}${row('c', 3, false)}`); return f.value; };
  f.focus({ preventScroll: true });
  f.value = '0.0';
  f.dispatchEvent(new Event('input', { bubbles: true }));
  out.typed = [as()];
  f.dispatchEvent(new Event('change', { bubbles: true }));
  out.typed.push(as());
  RtmUI.redraw(box, `<h4>Three</h4><p>new</p>${row('n', 0, false)}${row('a', 1, true)}${row('c', 3, false)}`);
  box.querySelectorAll('p')[0].remove();
  out.more = [says(), kept()];
  RtmUI.redraw(box, [Object.assign(document.createElement('h4'), { textContent: 'None' }), 'left']);
  out.none = [box.innerHTML, kept()];
  box.remove(); return out; })()"""


async def part_press(page):
    await open_page(page, 1500, 950)
    # --- what redraw makes, and of what --------------------------------------------------------------------------------------
    got = await page.ev(REDRAW)
    got = got if isinstance(got, dict) else dict.fromkeys(('first', 'changed', 'typed', 'more', 'none'), got)
    check('a box drawn anew holds what it is told, the ticks and the choices too', got['first'],
          [['1', '1', False, 'x', 'a', False], ['2', '2', False, 'x', 'b', False], ['3', '3', True, 'y', 'c', True]])
    check('  drawn again with other numbers, ticks and choices it holds those, whatever was done in it by hand, in the same buttons and fields', got['changed'],
          [[['1', '1', True, 'y', 'a', True], ['22', '22', False, 'x', 'b', False], ['3', '3', False, 'x', 'c', False]], list(range(12))])
    check('  a number being typed stays as it is typed until it is taken', got['typed'], ['0.0', '1'])
    check('  a row more and one fewer: those that stay are the ones they were, and no button is made into another', got['more'],
          [[['0', '0', False, 'x', 'n', False], ['1', '1', True, 'y', 'a', True], ['3', '3', False, 'x', 'c', False]], [-1, -1, -1, -1, 0, 1, 2, 3, 8, 9, 10, 11]])
    check('  and elements and texts in place of markup', got['none'], ['<h4>None</h4>left', []])

    # --- rows of numbers, by the Tab key and by the mouse --------------------------------------------------------------------
    await page.ev(TIMERS)
    await set_text(page, MEASURED)
    await compiled(page)
    await press(page, '[data-tab="uncertainty"]')
    row = "(() => { const r = RtmUI.state.unc.rows; return r.map((x) => [x.family, x.a, x.b]); })()"
    await settle(page, row, [['lognormal', '0.5', '2']])
    await fill(page, '#rtmUnRows [data-row="0"][data-field="a"]', '0.7')
    await key(page, 'Tab')
    at = await page.ev(KEYBOARD)
    await page.ev('document.activeElement.select && document.activeElement.select()')
    await typed(page, '3')
    await key(page, 'Tab')
    check('Uncertainty: a number typed, Tab, and the next typed: the keyboard is in the next field, and both are taken',
          [at, await page.ev(row), await page.ev(KEYBOARD)], ['input | 0 | × or ÷', [['lognormal', '0.7', '3']], 'button | rtmUnAdd | and another'])
    await press(page, '#rtmUnAdd')
    await press(page, '#rtmUnAdd')
    await settle(page, row + '.length', 3)
    await fill(page, '#rtmUnRows [data-row="0"][data-field="a"]', '0.8')
    down = await held(page, '#rtmUnRows [data-row="1"][data-field="b"]', row + '[0][1]', '0.8')
    check('  a number typed, and another field pressed: the first is taken while the button is down, and the keyboard is in the other',
          [down, await page.ev(KEYBOARD)], ['0.8', 'input | 1 | × or ÷'])
    await fill(page, '#rtmUnRows [data-row="0"][data-field="b"]', '4')
    names = await page.ev("RtmUI.state.unc.rows.map((x) => x.what)")
    down = await held(page, '#rtmUnRows [data-row="1"][data-on-click]', row + '[0][2]', '4')
    check('  and with the × of a row pressed instead, that row is gone at the first press',
          [down, await settle(page, "RtmUI.state.unc.rows.map((x) => x.what)", [names[0], names[2]])], ['4', [names[0], names[2]]])
    await press(page, '#rtmUnAdd')
    await until(page, row + '.length === 3')
    names = await page.ev("RtmUI.state.unc.rows.map((x) => x.what)")
    away = '#rtmUnRows [data-row="0"][data-on-click]'
    await twice(page, away, again=away)
    check('  and pressed twice in a hurry it takes one row, though the next has come up in its place',
          await settle(page, "RtmUI.state.unc.rows.map((x) => x.what)", names[1:]), names[1:])

    await press(page, '[data-tab="fit"]')
    await page.ev("document.getElementById('rtmFitAdd').click()")
    await page.ev("document.getElementById('rtmFitAdd').click()")
    starts = "RtmUI.state.fit.params.map((p) => p.start)"
    await until(page, starts + '.length === 3')
    was = await page.ev("RtmUI.state.fit.params.map((p) => p.what)")
    await fill(page, '#rtmFitParams input[data-row="0"]', '0.3')
    down = await held(page, '#rtmFitParams input[data-row="1"]', starts + '[0]', '0.3')
    await page.ev('document.activeElement.select && document.activeElement.select()')
    await typed(page, '0.4')
    down2 = await held(page, '#rtmFitCols input[value="B"]', starts + '[1]', '0.4')
    check('Fit: one start after another, each field pressed while the one before it is taken, then a column of the measurements: '
          'both numbers taken, and the column left out at the first press',
          [down, down2, await page.ev(starts + '.slice(0, 2)'), await page.ev('RtmUI.state.fit.off')], ['0.3', '0.4', ['0.3', '0.4'], ['B']])
    await fill(page, '#rtmFitParams input[data-row="0"]', '0.6')
    down = await held(page, '#rtmFitParams [data-row="1"][data-on-click]', starts + '[0]', '0.6')
    check('  and the × of a row takes it away at the first press', [down, await page.ev("RtmUI.state.fit.params.map((p) => p.what)")], ['0.6', [was[0], was[2]]])
    await press(page, '#rtmFitAdd')
    await until(page, starts + '.length === 3')
    was = await page.ev("RtmUI.state.fit.params.map((p) => p.what)")
    away = '#rtmFitParams [data-row="1"][data-on-click]'
    await twice(page, away, again=away)
    check('  and twice in a hurry one row all the same', await settle(page, "RtmUI.state.fit.params.map((p) => p.what)", [was[0], was[2]]), [was[0], was[2]])
    await press(page, '#rtmFitAdd')
    await until(page, starts + '.length === 3')
    for left in (2, 1):
        await page.ev("document.querySelector('#rtmFitParams [data-row=\"1\"][data-on-click]').focus()")
        await key(page, ' ')
        check('  by the keyboard, which then goes on from what adds a row' + (', and not from the × of the row that has come up in its place' if left == 2 else ': the last × too'),
              [await settle(page, starts + '.length', left), await page.ev(KEYBOARD)], [left, 'button | rtmFitAdd | and another'])
    await page.ev("document.querySelector('#rtmFitCols input[value=\"B\"]').click()")

    # --- what comes in while a number is typed, and while a button is down -----------------------------------------------------
    await page.ev("window.__late = []; document.getElementById('rtmRun').click()")
    await until(page, 'window.__late.length > 0')
    await fill(page, '#rtmFitParams input[data-row="0"]', '1.2')
    await page.ev("document.activeElement.setSelectionRange(1, 1)")
    ended = await page.ev('window.__said.length')
    await page.ev('window.__let()')
    await said_since(page, ended)
    check('a run that ends while a number is typed leaves the number, and the keyboard, where they are',
          await page.ev("[document.activeElement.value, document.activeElement.selectionStart, document.activeElement.dataset.row, RtmUI.state.fit.params[0].start]"), ['1.2', 1, '0', '0.6'])
    await key(page, 'Enter')
    check('  and it is taken when it is done', await page.ev(starts), ['1.2'])

    await press(page, '[data-tab="time"]')
    await page.ev("(() => { const e = document.getElementById('rtmEvery'); if (!e.checked) e.click(); RtmUI.state.picked = ['A']; RtmUI.renderSeriesList(); RtmUI.drawRun(); })()")
    name = '#rtmTimeEvery button[data-key="%s"]'
    await until(page, "!!document.querySelector(%s)" % json.dumps(name % 'B'))
    await page.ev("(() => { const e = document.getElementById('rtmLogY'); if (!e.checked) e.click(); })()")
    await fill(page, '#rtmYFrom', '1e-3')
    down = await held(page, name % 'B', "RtmUI.state.yFrom", '1e-3')
    check('Against time: a number typed over the chart, and a species in the table under it pressed: it is on the chart at the first press',
          [down, await page.ev('RtmUI.state.picked')], ['1e-3', ['A', 'B']])
    # The answer of the next run comes while the button is down on a species: the page has it when the button is up.
    mark = "(() => { const n = RtmUI.state.runNumber; return n - (window.__n0 || 0); })()"
    await page.ev("window.__late = []; window.__n0 = RtmUI.state.runNumber; document.getElementById('rtmRun').click()")
    await until(page, 'window.__late.length > 0')
    # The run is compiled first, and that answer is one of its own.
    while await page.ev("window.__late && window.__late.length > 0 && !RtmUI.state.running"):
        await page.ev("(() => { const l = window.__late; window.__late = []; l.forEach((go) => go()); })()")
        await settle(page, 'window.__late.length > 0', True, 20)
    at = await spot_of(page, name % 'C')
    await mouse(page, at, 'mouseMoved', 'mousePressed')
    await page.ev("(() => { const l = window.__late; window.__late = null; l.forEach((go) => go()); })()")
    await frames(page)
    waits = await page.ev(mark)
    await mouse(page, at, 'mouseReleased')
    check('a run that ends while a button is down is drawn once it is up, and the press is not lost',
          [waits, await settle(page, mark, 1), await settle(page, 'RtmUI.state.picked', ['A', 'B', 'C'])], [0, 1, ['A', 'B', 'C']])
    # A button held on and on: the run is drawn after a second all the same.
    await page.ev("window.__n0 = RtmUI.state.runNumber; window.__patient = false")
    at = await spot_of(page, name % 'C')
    await mouse(page, at, 'mouseMoved', 'mousePressed')
    await page.ev("void RtmUI.run()")   # (a click made by a script would be taken for the end of the press)
    drawn = await settle(page, mark, 1)
    await mouse(page, at, 'mouseReleased')
    check('  one held on and on keeps nothing waiting for longer than a second, and is pressed when it is let go',
          [drawn, await settle(page, 'RtmUI.state.picked', ['A', 'B'])], [1, ['A', 'B']])
    await page.ev('window.__patient = true')

    # --- by the keyboard ----------------------------------------------------------------------------------------------------------
    await page.ev("document.querySelector(%s).focus()" % json.dumps(name % 'B'))
    await key(page, ' ')
    one = [await settle(page, 'RtmUI.state.picked', ['A']), await page.ev(KEYBOARD)]
    await key(page, ' ')
    check('a species in the table by the keyboard, off the chart and on it again: the keyboard stays on it',
          [one, await settle(page, 'RtmUI.state.picked', ['A', 'B']), await page.ev(KEYBOARD)], [[['A'], 'button | B | B'], ['A', 'B'], 'button | B | B'])
    tick = '#rtmSeries input[type=checkbox]'
    await page.ev(f"[...document.querySelectorAll('{tick}')].pop().focus()")
    on = await page.ev('document.activeElement.value')
    since = await page.ev('window.__said.length')
    await page.ev('void RtmUI.run()')
    ended = await said_since(page, since)
    check('  and the keyboard on a species\' tick stays on it as a run ends', [(ended or '')[:4], await page.ev('[document.activeElement.type, document.activeElement.value]')], ['Done', ['checkbox', on]])
    since = await page.ev('window.__said.length')
    await page.ev("window.__late = []; document.getElementById('rtmRun').focus()")
    await key(page, ' ')
    # Off while it runs, and long enough for the browser to have taken the keyboard from it.
    gone = [await settle(page, "document.getElementById('rtmRun').disabled || (window.__late.length > 0 && (() => { const l = window.__late; window.__late = []; l.forEach((go) => go()); return false; })())", True)]
    await frames(page, 4)
    await until(page, 'window.__late.length > 0')
    await page.ev('window.__let()')
    ended = await said_since(page, since)
    check('Run by the keyboard: off while the run goes on, and the keyboard is on it again when it has ended',
          [gone, (ended or '')[:4], await settle(page, KEYBOARD, 'button | rtmRun | Run')], [[True], 'Done', 'button | rtmRun | Run'])

    # --- the text, and what has changed in it -------------------------------------------------------------------------------------
    await press(page, '[data-tab="model"]')
    await page.ev("RtmUI.setOpened({ text: document.getElementById('rtmText').value, kind: 'loaded' })")
    text = await page.ev(TEXT)
    await set_text(page, text.replace('A  1.0', 'A  1.1'))
    await compiled(page)
    if await page.ev("document.getElementById('rtmChangesList').hidden"):
        await press(page, '#rtmChangesToggle')
    link = '#rtmChangesList [data-on-click="rtm:goLine"]'
    line = text[:text.index('A  1.0')].count('\n') + 1
    await until(page, "!!document.querySelector(%s)" % json.dumps(link))
    end = await page.ev(TEXT + '.length')
    await select_text(page, end, end)
    said = "document.querySelectorAll('#rtmChangesList .rtm-change').length"
    one = await page.ev(said)
    await page.ev('window.__fired = 0')
    await typed(page, '\n# one more line')
    # Down as the compile falls due, which lists the new line too and moves the one pressed.
    down = await held(page, link, 'window.__fired > 0')
    check('Model: a line typed, and a changed line pressed in the list as the list is to grow: the cursor goes to that line, and the list grows after',
          [one, down, await settle(page, "(() => { const t = document.getElementById('rtmText'); return t.value.slice(0, t.selectionStart).split('\\n').length; })()", line),
           await settle(page, said, 2)], [1, True, line, 2])

    # --- the window of your models ------------------------------------------------------------------------------------------------
    await page.ev("RtmUI.keepFiles([%s])" % ', '.join(json.dumps({'name': f'{n}.rtm', 'text': tiny(n, k)}) for n, k in (('first', 1), ('second', 2), ('third', 3))))
    names = "[...document.querySelectorAll('.rtm-card.own .rtm-card-title, .rtm-card.own .rtm-card-name')].map((e) => e.value === undefined ? e.textContent : [e.value])"
    await settle(page, names, ['first', 'second', 'third'])
    await page.ev("document.querySelector('.rtm-card.own [data-on-click=\"rtm:mineRename\"]').click()")
    await until(page, "!!document.querySelector('.rtm-card-name')")
    await fill(page, '.rtm-card-name', 'the very first')
    other = await page.ev("[...document.querySelectorAll('.rtm-card.own [data-on-click=\"rtm:mineFile\"]')][1].dataset.id")
    saved = await page.ev('window.__saved.length')
    down = await held(page, f'.rtm-card.own [data-on-click="rtm:mineFile"][data-id="{other}"]',
                      "RtmLibrary.openStore().all().then((l) => l.map((m) => m.name).sort())", ['second', 'the very first', 'third'])
    check('Your models: a name typed, and Save… of another model pressed: the name is kept, and the file is saved at the first press',
          [down, await settle(page, f'window.__saved.slice({saved}).map((f) => f.name)', ['second.rtm']), await settle(page, names, ['the very first', 'second', 'third'])],
          [['second', 'the very first', 'third'], ['second.rtm'], ['the very first', 'second', 'third']])
    away = '.rtm-card.own [data-on-click="rtm:mineDelete"]'
    await twice(page, away, again=away)
    check('  Delete pressed twice in a hurry takes one, though the next card has come up in its place',
          [await settle(page, names, ['third'], 1), await page.ev(SAID)], [['second', 'third'], '“the very first” is deleted.'])
    await page.ev("[...document.querySelectorAll('.rtm-card.own [data-on-click=\"rtm:mineFile\"]')][1].focus()")
    await page.ev("RtmUI.keepFiles([{ name: 'fourth.rtm', text: %s }])" % json.dumps(tiny('fourth', 4)))
    check('  and with the keyboard on a card, one added before it leaves the keyboard where it is',
          [await settle(page, names, ['fourth', 'second', 'third']), await page.ev('document.activeElement.getAttribute("aria-label")')], [['fourth', 'second', 'third'], 'Save… third'])
    title = await page.ev('RtmUI.modelAbout(RtmUI.state.text).title')
    await page.ev("document.getElementById('rtmMineKeep').focus()")
    await key(page, ' ')
    check('  the model in the page kept by the keyboard: the button is off, and the keyboard on the new card',
          [await settle(page, names, [title, 'fourth', 'second', 'third']), await settle(page, 'document.activeElement.getAttribute("aria-label")', f'Rename {title}'),
           await page.ev("document.getElementById('rtmMineKeep').disabled")], [[title, 'fourth', 'second', 'third'], f'Rename {title}', True])

    # --- a run played ----------------------------------------------------------------------------------------------------------------
    # The button's word is written at every step of the play. Safari's engine takes that for another button, be it the same
    # word: the press of pause, which lasts longer than a step, was never one there. Chrome sees no difference.
    pick = "(() => { const e = document.getElementById('%s'); e.value = '%s'; e.dispatchEvent(new Event('change', { bubbles: true })); })()"
    await key(page, 'Escape')
    await page.ev(pick % ('rtmExample', 'salinisation'))
    await run(page)
    await page.ev(pick % ('rtmCompAlong', 'distance') + ', ' + pick % ('rtmCompView', 'piper'))
    for tab, play, pace, at in (('profile', '#rtmProfilePlay', 'rtmProfilePace', 'RtmUI.state.profileAt'), ('composition', '#rtmCompPlay', 'rtmCompPace', 'RtmUI.state.compAt')):
        await press(page, f'[data-tab="{tab}"]')
        await page.ev(pick % (pace, '30'))
        await press(page, play)
        word = f"document.querySelector('{play}').textContent"
        on = [await settle(page, word, 'pause'), await until(page, at + ' > 0')]
        # The button down while the play goes two steps on.
        await page.ev(f"(() => {{ window.__went = new Set(); const f = () => {{ window.__went.add({at}); if ({word} === 'pause') requestAnimationFrame(f); }}; f(); }})()")
        down = await held(page, play, 'window.__went.size > 2')
        off = await settle(page, word, 'play', 5)
        stood = await page.ev(at)
        await frames(page, 20)
        check(f'{tab}: pause pressed while the run is played stops it, though the word is written again while the button is down', [on, down, off, await page.ev(at) == stood],
              [['pause', True], True, 'play', True])
        if off != 'play':
            await page.ev(f"document.querySelector('{play}').click()")
        # A frame's time is when the browser began it, on a busy computer well before the press: as from the stand-in here.
        went = await page.ev("""(async () => {
          const own = window.requestAnimationFrame, play = document.querySelector('%s'), slider = document.getElementById('%s'), pace = document.getElementById('%s');
          const t = RtmUI.state.result.t, went = [];
          for (const [way, from] of [['points', 0], ['5', 40]]) {
            pace.value = way;
            pace.dispatchEvent(new Event('change', { bubbles: true }));
            slider.value = String(from);
            slider.dispatchEvent(new Event('input', { bubbles: true }));
            const seen = [];
            window.requestAnimationFrame = (f) => own((now) => { f(now - 400); seen.push(%s); });
            play.click();
            while (seen.length < 6) await new Promise((r) => own(r));
            window.requestAnimationFrame = own;
            if (play.textContent === 'pause') play.click();
            went.push(seen.every((at) => at >= t[from]));
          }
          return went; })()""" % (play, play[1:].replace('Play', 'At'), pace, at))
        check(f'  {tab}: a play goes on from where the slider is, and never back, from the first point of the run or a later one', went, [True, True])

    # --- a tab that is not in sight ------------------------------------------------------------------------------------------------
    check('what is put off until the page has been drawn is not put off for ever where the page is not drawn', await page.ev("""(async () => {
      const own = window.requestAnimationFrame;
      window.requestAnimationFrame = () => 0;
      const done = await Promise.race([RtmUI.repaint().then(() => true), new Promise((r) => setTimeout(() => r(false), 8000))]);
      window.requestAnimationFrame = own;
      return done; })()"""))

# --- answers that come late -------------------------------------------------------------------------------------------------
# What a worker answers is kept back (window.__late), something else is done meanwhile, as a reader does who does not wait,
# and the answer let go (window.__let): it is of what was asked, and what has been chosen or begun since stays as it is.
def sent(*kinds):
    """What the workers have been asked of these kinds, in order."""
    return "window.__questions.filter((m) => %s.includes(m.type))" % json.dumps(kinds)


async def hold(page, of=''):
    await page.ev('window.__late = []; window.__lateOf = %s; window.__questions = []' % json.dumps(of))


async def click(page, sel):
    """A button pressed by a script, wherever on its tab it is."""
    await page.ev('document.querySelector(%s).click()' % json.dumps(sel))


async def let_go(page, n=1):
    """The answers kept back let go, once there are as many as are waited for."""
    await need(page, f'window.__late.length >= {n}', 'the answer kept back')
    return await page.ev('window.__let()')


# A water whose pH has to be worked out from what a run keeps, and with one to draw a diagram of.
ACID = "RTM_EXAMPLES.find((e) => e.id === 'bjerrum').text"


async def part_late(page):
    await open_page(page, 1500, 950)
    await set_text(page, tiny('Slow', 0.1))
    await compiled(page)
    said = "window.__said.filter((s) => /Jacobian/.test(s) && !/^Compiled/.test(s)).slice(-1)[0] || ''"

    # --- the Jacobian's check ------------------------------------------------------------------------------------------------
    AGREES = 'The Jacobian agrees with a central difference everywhere it can be measured.'
    await press(page, '[data-tab="jacobian"]')
    await press(page, '#rtmVerify')
    tab = 'RtmUI.state.tab'
    check('Check Jacobian: its tab is shown with what it found, and the line says it',
          [await settle(page, said, AGREES), await page.ev(tab), await page.ev("document.getElementById('rtmVerifyOut').textContent.length > 0")], [AGREES, 'jacobian', True])
    await hold(page)
    await press(page, '#rtmVerify')
    await need(page, 'window.__late.length > 0', 'the check')
    await press(page, '[data-tab="model"]')
    end = await page.ev(TEXT + '.length')
    await select_text(page, end, end)
    await typed(page, '# mine')
    await let_go(page)
    await until(page, f"/as it was/.test({said})", 10)
    await frames(page)
    await typed(page, ', and more')
    check('  the text written in before the answer: the tab stays, and what is typed goes into the text',
          [await page.ev(tab), await page.ev('document.activeElement.id'), (await page.ev(TEXT))[-16:]], ['model', 'rtmText', '# mine, and more'])
    check('  and the line says which text it is of, and where it is', await page.ev(said),
          'The Jacobian of the text as it was when you asked agrees with a central difference everywhere it can be measured. The Jacobian tab has the numbers.')
    await compiled(page)
    await press(page, '[data-tab="jacobian"]')
    await hold(page)
    await press(page, '#rtmVerify')
    await need(page, 'window.__late.length > 0', 'the check')
    await press(page, '[data-tab="model"]')
    await page.ev(chosen('rtmExample', 'salinisation'))
    before = await page.ev('window.__said.length')
    await let_go(page)
    await compiled(page)
    check('  another model opened before the answer: nothing is said of the one before',
          [await page.ev('RtmUI.state.verify'), await page.ev(tab), await page.ev(f"window.__said.slice({before}).filter((s) => /^The Jacobian/.test(s))")], [None, 'model', []])

    # --- a model kept, and another opened while its picture is made ----------------------------------------------------------
    await set_text(page, tiny('Kept', 0.2))
    await compiled(page)
    await run(page)
    await press(page, '[data-tab="time"]')
    await page.ev("window.__picture = null; (() => { const P = window.Plotly, own = P.toImage;"
                  " P.toImage = (...a) => new Promise((r) => { window.__picture = () => { P.toImage = own; r(own.apply(P, a)); }; }); })()")
    await press(page, '#rtmGalleryGo')
    await press(page, '#rtmGalleryTabMine')
    await press(page, '#rtmMineKeep')
    await need(page, '!!window.__picture', 'the picture asked for')
    await key(page, 'Escape')
    await page.ev(chosen('rtmExample', 'salinisation'))
    await compiled(page)
    await page.ev('window.__picture()')
    kept = await settle(page, HELD + '.then((all) => all.map((m) => m[0]))', ['Kept'])
    await until(page, 'RtmUI.state.mine.length === 1')
    await frames(page)
    check('a model kept, and another opened before its picture was made: the one kept is kept, and the one in the page is still the other',
          [kept, await page.ev("[RtmUI.state.opened.kind, RtmUI.state.opened.mine, document.getElementById('rtmExample').value]")],
          [['Kept'], ['example', None, 'salinisation']])

    # --- the uncertainty runs -----------------------------------------------------------------------------------------------------
    await set_text(page, tiny('Uncertain', 0.1))
    await compiled(page)
    await press(page, '[data-tab="uncertainty"]')
    await page.ev(chosen('rtmUnN', '8'))
    await hold(page)
    await page.ev("(() => { const go = document.getElementById('rtmUnGo'); go.click(); go.click(); })()")
    await need(page, 'window.__late.length > 0', 'the runs')
    check('Uncertainty: two presses in a row are one lot of runs', await page.ev(sent('sweep') + '.length'), 1)
    await page.ev(chosen('rtmUnScheme', 'sobol'))
    await page.ev(chosen('rtmUnSeed', '77'))
    await let_go(page)
    await need(page, 'RtmUI.state.unResult && !RtmUI.state.unBusy', 'the runs done')
    check('  the scheme and the seed chosen anew before they are done: the runs are said to be drawn as they were',
          [await page.ev('[RtmUI.state.unResult.scheme, String(RtmUI.state.unResult.seed)]'), await page.ev("/Latin hypercube/.test(document.getElementById('rtmUnNote').textContent)"),
           await page.ev("document.getElementById('rtmUnScheme').value")], [['lhs', '1'], True, 'sobol'])

    # --- a diagram ----------------------------------------------------------------------------------------------------------------
    acid = await page.ev(ACID)
    await set_text(page, acid)
    await compiled(page)
    await run(page)
    await press(page, '[data-tab="diagram"]')
    await page.ev(chosen('rtmDgAt', 'start'))
    await hold(page)
    await press(page, '#rtmDgGo')
    await need(page, "window.__late.length > 0", 'the diagram')
    await page.ev(chosen('rtmDgAt', 'end'))
    await let_go(page)
    await need(page, '!RtmUI.state.dgBusy && !!RtmUI.state.dgResult', 'the diagram done')
    check('a diagram of the water as it starts, and as it ends chosen before it is worked out: it is said to be of the water as it starts',
          await page.ev("[RtmUI.state.dgResult.at, /as it starts/.test(document.getElementById('rtmDgNote').textContent), document.getElementById('rtmDgAt').value]"), ['start', True, 'end'])

    # --- what the charts of a run wait for, and Stop -----------------------------------------------------------------------------
    await set_text(page, acid)
    await compiled(page)
    await run(page)
    await press(page, '[data-tab="time"]')
    one = "(() => { RtmUI.state.picked = [RtmUI.state.result.model.species[0]]; RtmUI.renderSeriesList(); RtmUI.drawRun(); })()"
    await page.ev(one)
    drawn = "(document.getElementById('rtmChartTime').data || []).map((t) => [t.name, t.y.filter(Number.isFinite).length > 1])"
    await hold(page)
    await page.ev("void RtmUI.run()")
    while not await page.ev('RtmUI.state.running'):
        await need(page, 'window.__late.length > 0 || RtmUI.state.running', 'the run')
        await page.ev("(() => { const l = window.__late; window.__late = []; l.forEach((go) => go()); })()")
    await page.ev("[...document.querySelectorAll('#rtmSeries input[type=checkbox]')].find((e) => e.value === 'pH').click()")
    await until(page, sent('quantities') + '.length > 0')
    waits = await page.ev("document.getElementById('rtmTimeNote').textContent.includes('working out pH')")
    await page.ev('window.__late = null')
    await press(page, '#rtmStop')
    check('the pH asked for while another run goes on, and that run stopped: the pH of the run on show comes all the same',
          [waits, await settle(page, drawn + ".slice(-1)[0]", ['pH', True], 20), await page.ev("document.getElementById('rtmTimeNote').textContent.includes('working out')")],
          [True, ['pH', True], False])

    # --- what is saved ------------------------------------------------------------------------------------------------------------
    table = "(() => { const s = window.__saved.slice(-1)[0]; if (!s) return null; const [h, ...r] = s.text.trim().split('\\n').map((l) => l.split(',')); return [h.slice(-1)[0].split(' ')[0], r.every((c) => c.slice(-1)[0] !== '')]; })()"
    await page.ev(one)
    await run(page)
    tick = "[...document.querySelectorAll('#rtmSeries input[type=checkbox]')].find((e) => e.value === 'pH').click()"
    await hold(page)
    await page.ev(tick)
    await need(page, 'window.__late.length > 0', 'the pH')
    await page.ev("window.__saved.length = 0; document.querySelector('[data-on-click=\"rtm:downloadCsv\"]').click()")
    await frames(page)
    soon = await page.ev('window.__saved.length')
    await let_go(page)
    check('the numbers saved while the pH is still worked out: the file waits for it, and has it',
          [soon, await settle(page, table, ['pH', True], 20)], [0, ['pH', True]])
    # Another run comes before the answer: the one the numbers were asked of is no longer on show.
    await page.ev(one)
    await run(page)
    await hold(page)
    await page.ev(tick)
    await need(page, 'window.__late.length > 0', 'the pH')
    await page.ev("window.__saved.length = 0; document.querySelector('[data-on-click=\"rtm:downloadCsv\"]').click()")
    await page.ev("window.__kept = window.__late; window.__late = null")
    ended = await run(page)
    before = await page.ev('window.__said.length')
    await page.ev("window.__kept.forEach((go) => go())")
    line = f"window.__said.slice({before}).find((s) => /^Nothing was saved/.test(s)) || ''"
    check('  and where another run has come by then nothing is saved, and it is said',
          [ended[:4], await settle(page, line, 'Nothing was saved: another run came while the numbers of the one before it were worked out. Save again, for the run on show.', 20),
           await page.ev('window.__saved.length')],
          ['Done', 'Nothing was saved: another run came while the numbers of the one before it were worked out. Save again, for the run on show.', 0])


# A database of a few lines, for one that is only to be there.
LITTLE = """SOLUTION_MASTER_SPECIES
H H+ -1 H 1.008
H(0) H2 0 H
H(1) H+ -1 0
E e- 0 0 0
O H2O 0 O 16
O(0) O2 0 O
O(-2) H2O 0 0
Ca Ca+2 0 Ca 40.08
Cl Cl- 0 Cl 35.453
SOLUTION_SPECIES
H+ = H+
 log_k 0
e- = e-
 log_k 0
H2O = H2O
 log_k 0
Ca+2 = Ca+2
 log_k 0
Cl- = Cl-
 log_k 0
H2O = OH- + H+
 log_k -14
2 H2O = O2 + 4 H+ + 4 e-
 log_k -86.08
2 H+ + 2 e- = H2
 log_k -3.15
END
"""
EACH_ROW = 'SOLUTION 1\n units mmol/kgw\n pH {pH}\n Ca {Ca}\n Cl 2 charge\nSELECTED_OUTPUT 1\n -reset false\n -pH true\n -totals Ca\nEND\n'


async def part_phreeqc(page):
    await open_page(page, 1500, 950)
    # One PHREEQC at a time, so that a batch's second part is put together when its first is done.
    await page.ev("Object.defineProperty(navigator, 'hardwareConcurrency', { get: () => 2 })")
    await press(page, '[data-tab="phreeqc"]')
    named = 'RtmUI.pq.batchTable && RtmUI.pq.batchTable.name'
    free = '!RtmUI.pq.busy'

    # --- a database -------------------------------------------------------------------------------------------------------------
    await hold(page, 'phreeqc')
    await give_files(page, '#rtmPqDbFile', [['little.dat', LITTLE]])
    await need(page, 'window.__late.length > 0', 'the database read')
    await page.ev(chosen('rtmPqBatchDb', 'builtin'))
    await let_go(page)
    await until(page, free)
    check('a database opened, and another chosen in the list before it is read: it is there to choose, and the other is the one used',
          [await page.ev("[RtmUI.pq.db, document.getElementById('rtmPqBatchDb').value, [...document.getElementById('rtmPqBatchDb').options].some((o) => o.value === 'little.dat')]"),
           (await page.ev(STATUS)).endswith('phreeqc.dat stays the one used, as you chose it meanwhile.')], [['builtin', 'builtin', True], True])
    await give_files(page, '#rtmPqDbFile', [['second.dat', LITTLE]])
    check('  and one opened with nothing chosen meanwhile is the one used', await settle(page, "[RtmUI.pq.db, document.getElementById('rtmPqBatchDb').value]", ['second.dat', 'second.dat']),
          ['second.dat', 'second.dat'])
    await until(page, free)
    await page.ev(chosen('rtmPqBatchDb', 'builtin'))

    # --- a batch over a table ------------------------------------------------------------------------------------------------------
    await give_files(page, '#rtmPqBatchFile', [['waters.csv', 'pH,Ca\n' + '7,1\n' * 250]])
    await until(page, named + " === 'waters.csv'")
    await page.ev("(() => { const t = document.getElementById('rtmPqBatchText'); t.value = %s; t.dispatchEvent(new Event('change', { bubbles: true })); })()" % json.dumps(EACH_ROW))
    await hold(page, 'phreeqc')
    await click(page, '#rtmPqBatchGo')
    await need(page, 'window.__late.length > 0', "the batch's first part")
    await page.ev(chosen('rtmPqBatchDb', 'little.dat'))
    await page.ev(chosen('rtmPqBatchRows', '1-10'))
    await let_go(page)
    await until(page, '!RtmUI.pq.batchRunning && !!RtmUI.pq.batchResult')
    check('a batch in two parts, and another database and other rows chosen while the first is run: both parts are run with what it was begun with',
          [await page.ev(sent('batch')), await page.ev("(() => { const v = RtmUI.pq.batchResult; return v && [v.database, v.rowsSpec, v.runs.length, v.runs.every((r) => !!r.values)]; })()")],
          [[{'type': 'batch', 'database': None, 'rows': 200}, {'type': 'batch', 'database': None, 'rows': 50}], ['phreeqc.dat', '', 250, True]])
    check('  and what was chosen is there for the next', await page.ev("[RtmUI.pq.db, document.getElementById('rtmPqBatchRows').value]"), ['little.dat', '1-10'])
    await page.ev(chosen('rtmPqBatchDb', 'builtin'))
    await page.ev(chosen('rtmPqBatchRows', ''))

    # --- two tables, the first slow to read -------------------------------------------------------------------------------------------
    await page.ev("(() => { const own = Blob.prototype.arrayBuffer; File.prototype.arrayBuffer = function () { return this.name === 'slow.csv'"
                  " ? new Promise((r) => { window.__slow = () => r(own.call(this)); }) : own.call(this); }; })()")
    await give_files(page, '#rtmPqBatchFile', [['slow.csv', 'pH,Ca\n5,5\n']])
    await need(page, '!!window.__slow', 'the slow table asked for')
    await give_files(page, '#rtmPqBatchFile', [['quick.csv', 'pH,Ca\n6,6\n']])
    await until(page, named + " === 'quick.csv'")
    line = await page.ev(STATUS)
    await page.ev('window.__slow()')
    await frames(page, 4)
    check('two tables chosen one after the other, the first slow to read: the second stays', [await page.ev(named), await page.ev(STATUS) == line], ['quick.csv', True])

    # --- the waters rebuilt --------------------------------------------------------------------------------------------------------------
    await click(page, '#rtmMixOpener')
    await until(page, '!!self.RtmMix')
    await click(page, '[data-on-click="rtm:mixExample"]')
    await until(page, named + " === 'twelve made-up waters'")
    await hold(page, 'phreeqc')
    await click(page, '#rtmMixGo')
    await need(page, 'window.__late.length > 0', 'the waters rebuilt')
    await give_files(page, '#rtmPqBatchFile', [['mine.csv', 'pH,Ca\n7,1\n8,2\n']])
    await until(page, named + " === 'mine.csv'")
    await let_go(page)
    await until(page, '!RtmUI.pq.mixRunning')
    report = "document.querySelector('#rtmMixReport p:last-child')"
    use = '#rtmMixReport [data-on-click="rtm:mixUse"]'
    word = f"document.querySelector('{use}').textContent"
    check('waters being rebuilt, and another table opened before they are done: the batch stays on that one, and the rebuilt waters are a press away',
          [await page.ev(named), (await page.ev(STATUS)).endswith('The batch stays on mine.csv, as you chose it meanwhile: “Use the rebuilt waters” puts it on them.'),
           (await page.ev(report + '.textContent')).startswith('The batch\'s table is mine.csv. The rebuilt waters have '), await page.ev(word)],
          ['mine.csv', True, True, 'Use the rebuilt waters'])
    await click(page, use)
    check('  pressed, the batch is on them, and what is said under the panel says so',
          [await page.ev(named), await page.ev(word), (await page.ev(report + '.textContent')).startswith('The batch\'s table is now the rebuilt waters, ')],
          ['twelve made-up waters, rebuilt', 'Use the table as opened', True])
    await click(page, use)
    check('  and pressed again on the table they were rebuilt from', [await page.ev(named), await page.ev(word)], ['twelve made-up waters', 'Use the rebuilt waters'])
    await click(page, '#rtmMixGo')
    await until(page, "RtmUI.pq.mixRunning || /rebuilt from 3 reference waters/.test(document.getElementById('rtmStatus').textContent)")
    await until(page, '!RtmUI.pq.mixRunning')
    check('  rebuilt again with nothing chosen meanwhile, the batch is on the rebuilt waters',
          [await page.ev(named), (await page.ev(STATUS)).endswith('The batch now runs on the rebuilt waters.')], ['twelve made-up waters, rebuilt', True])
    await click(page, '#rtmMix [data-on-click="rtm:mixPanel"]')

    # --- a run looked at -----------------------------------------------------------------------------------------------------------------
    await set_text(page, await page.ev(ACID))
    await compiled(page)
    await run(page)
    await press(page, '[data-tab="phreeqc"]')
    await page.ev(chosen('rtmPqInvPhases', 'Calcite, CO2(g)'))
    stale = "(() => { const e = document.getElementById('rtmPqStale'); return !e.hidden && e.textContent.startsWith('This is the run before the latest one'); })()"
    for go, what, of in (('#rtmPqLook', 'a run looked at through PHREEQC, and another made before it has looked: it says that it is the run before', stale),
                         ('#rtmPqInvGo', "  the same of the inverse models of its waters", "/of the run before the latest one$/.test(document.getElementById('rtmPqInvNote').textContent)")):
        await hold(page, 'phreeqc')
        await click(page, go)
        await need(page, 'window.__late.length > 0', "PHREEQC's answer")
        ended = await run(page)
        await let_go(page)
        await until(page, free)
        late = [ended[:4], await page.ev(of)]
        await click(page, go)
        await until(page, free)
        check(what + ', and looked at again that it is not', late + [await page.ev(of)], ['Done', True, False])



PARTS = {'tabs': part_tabs, 'find': part_find, 'edit': part_edit, 'keys': part_keys,
         'links': part_links, 'small': part_small, 'menus': part_menus, 'start': part_start, 'gallery': part_gallery,
         'examples': part_examples, 'choices': part_choices, 'times': part_times, 'mine': part_mine, 'earlier': part_earlier,
         'tune': part_tune, 'view': part_view, 'axes': part_axes, 'along': part_along, 'words': part_words,
         'press': part_press, 'late': part_late, 'phreeqc': part_phreeqc}


async def main():
    asked = [a for a in sys.argv[1:] if not a.startswith('-')]
    unknown = [a for a in asked if a not in PARTS]
    if unknown:
        print(f'No such part: {", ".join(unknown)}. The parts are: {", ".join(PARTS)}.')
        sys.exit(2)
    ver = json.load(urllib.request.urlopen(f'http://127.0.0.1:{CDP}/json/version'))
    async with websockets.connect(ver['webSocketDebuggerUrl'], max_size=200 * 1024 * 1024) as bws:
        page = Page(bws)
        asyncio.create_task(page.pump())
        # A file saved is handed to the test's stand-in; one that slipped past it would land in ~/Downloads.
        await page.call('Browser.setDownloadBehavior', {'behavior': 'deny'})
        for name in asked or list(PARTS):
            print(f'--- {name} ---')
            before = (len(page.errors), len(page.console))
            try:
                await PARTS[name](page)
            except Exception as e:  # a part that stops is a failure of the part, said, and the others still run
                check(f'{name}: the part ran to its end', f'{type(e).__name__}: {e}', True)
            check(f'{name}: no error of the page\'s, and nothing on the console',
                  [page.errors[before[0]:], page.console[before[1]:]], [[], []])
            await close_page(page)
        check('no box of the browser\'s own was opened in any part', page.dialogs, 0)
    print(f'\n{checks - len(failures)} of {checks} checks passed')
    if failures:
        print('FAILED: ' + '; '.join(failures))
        sys.exit(1)


if __name__ == '__main__':
    asyncio.run(main())
