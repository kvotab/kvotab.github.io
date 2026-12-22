#!/usr/bin/env python3
"""rtm.html's aids in a real browser: the row of tabs, Find and Replace in the
model text, lines commented out, a name changed everywhere, the keys, the
Help's contents and search, and a model in a link.

test-edit.js, test-link.js and test-help-find.js prove the rules, which have
no page in them. This proves the wiring, with real keys and a real mouse:
that the key pressed reaches the rule, that what the rule answers is what the
text box then holds and what is marked, and that the browser's own undo takes
an edit back in one step.

Seven parts, each in a tab of its own: tabs, find, edit, keys, help, links,
small. All of them, or those named:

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
import json
import os
import re
import sys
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
      write: async (b) => { window.__saved.push({ name: o.suggestedName, text: await b.text() }); },
      close: async () => {},
    }),
  });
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
      if (!el) return [-1, -1, r.toString()];
      const before = document.createRange();
      before.setStart(el, 0);
      before.setEnd(r.startContainer, r.startOffset);
      return [nth.get(el), before.toString().length, r.toString()];
    }).sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  };
  // How each change reached the model text: 'insertText' and the like where the browser typed it, '' where the page set it.
  window.__inputs = [];
  document.addEventListener('input', (e) => { if (e.target && e.target.id === 'rtmText') window.__inputs.push(e.inputType || ''); }, true);
  window.__markTexts = (name) => {
    const h = typeof CSS !== 'undefined' && CSS.highlights ? CSS.highlights.get(name) : null;
    return h ? [...h].map((r) => r.toString()) : [];
  };
})();
"""

KEPT_KEYS = ['kvot-rtm-v1', 'kvot.rtm.full', 'kvot-rtm-aside-v1', 'kvot-rtm-opened-v1', 'kvot-rtm-phreeqc-v1']

# key: (the virtual key code, the code, the text it types)
KEYS = {
    'Enter': (13, 'Enter', '\r'), 'Escape': (27, 'Escape', None), 'Tab': (9, 'Tab', None),
    'ArrowLeft': (37, 'ArrowLeft', None), 'ArrowRight': (39, 'ArrowRight', None),
    'Home': (36, 'Home', None), 'End': (35, 'End', None),
    'F2': (113, 'F2', None), 'F3': (114, 'F3', None), 'F13': (124, 'F13', None),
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

    async def call(self, method, params=None, session=None):
        self.n += 1
        i = self.n
        msg = {'id': i, 'method': method, 'params': params or {}}
        if session:
            msg['sessionId'] = session
        fut = asyncio.get_event_loop().create_future()
        self.pending[i] = fut
        await self.bws.send(json.dumps(msg))
        return await asyncio.wait_for(fut, 600)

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


async def until(page, expr, limit=None):
    """The page asked until the expression is true: at once where it is, for LIMIT seconds at the most. True, or
    what the expression gave last."""
    end = time.monotonic() + (LIMIT if limit is None else limit)
    while True:
        got = await page.ev(expr)
        if got is True or time.monotonic() >= end:
            return got
        await asyncio.sleep(ASK)


async def settle(page, expr, want, limit=None):
    """The page asked until the expression gives what is wanted. What it gave last, for a check to judge."""
    end = time.monotonic() + (LIMIT if limit is None else limit)
    while True:
        got = await page.ev(expr)
        if got == want or time.monotonic() >= end:
            return got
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
    await page.call('Page.addScriptToEvaluateOnNewDocument', {'source': STANDINS}, session=page.sid)
    # What an earlier run kept, cleared from a file of the same origin that runs no script.
    await page.call('Page.navigate', {'url': f'http://127.0.0.1:{HTTP}/rtm/css/rtm.css'}, session=page.sid)
    await settle(page, 'document.readyState', 'complete')
    await page.ev('for (const k of %s) localStorage.removeItem(k)' % json.dumps(KEPT_KEYS))
    await goto(page, frag)


async def close_page(page):
    if page.tid:
        try:
            await page.call('Target.closeTarget', {'targetId': page.tid})
        except Exception:
            pass
    page.tid = None
    page.sid = None


async def press(page, sel):
    """A press of the mouse at the middle of an element, which is waited for until it is there, stands still and is what
    a press at that point reaches: whatever lies on top of it is otherwise what is hit."""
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
    if not isinstance(at, list):
        print(f'      (nothing to press at {sel})')
        return
    for kind in ('mouseMoved', 'mousePressed', 'mouseReleased'):
        await page.call('Input.dispatchMouseEvent', {'type': kind, 'x': at[0], 'y': at[1], 'button': 'left', 'clickCount': 1},
                        session=page.sid)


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
    """The keys pressed since this was last asked: [key, ctrl, meta, alt, shift, whether the page took it]."""
    return await page.ev('window.__keys.splice(0).map((e) => [e.key, e.ctrlKey, e.metaKey, e.altKey, e.shiftKey, e.defaultPrevented])')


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
      const r = [...CSS.highlights.get('rtm-find-at')][0].getBoundingClientRect(), b = t.getBoundingClientRect();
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
      const r = [...CSS.highlights.get('rtm-find-at')][0].getBoundingClientRect(), b = t.getBoundingClientRect();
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
    await key(page, 'Enter')
    one = text[:h[2][0]] + 'Perox' + text[h[2][1]:]
    f = await page.ev(FIND)
    check('Enter in Replace with: the match the search stands at is replaced, that one alone, typed as if by hand, and the search is on the next',
          [await page.ev(TEXT) == one, f['count'], f['sel'], f['focus'], await inputs(page)],
          [True, said(3, n - 1), [h[3][0] + 1, h[3][1] + 1], 'rtmFindBy', ['insertText']])
    await press(page, '#rtmFindReplace')
    two = one[:h[3][0] + 1] + 'Perox' + one[h[3][1] + 1:]
    f = await page.ev(FIND)
    check('the Replace button: the next one, and on again', [await page.ev(TEXT) == two, f['count']], [True, said(3, n - 2)])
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
    check('undo asked for as the Edit menu asks, and not by a key the page takes, is the page\'s step too; the letter typed before Replace all is out of '
          'undo\'s reach after it', [replaced, by_menu, await page.ev(TEXT) == 'q' + text], [True, [True, [False], ['']], True])
    await set_text(page, text)
    await compiled(page)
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
          [f['count'], len(f['marks']) + len(f['at'])], ['1 of 6,000, the first 5,000 marked', 5000])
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
    at = next(i for i in range(40, len(lines) - 3)
              if all(re.match(r'[A-Za-z0-9<]', lines[i + k]) for k in range(3)))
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
          [await page.ev(TEXT) == text, sorted(set(how[:-1])), how[-1:], [k[5] for k in await keys_seen(page)]],
          [True, ['insertText'], ['historyUndo'], [False]])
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
    saved = await page.ev("window.__saved")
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
# The Help: its contents and its search
# ---------------------------------------------------------------------------
HELP = """(() => {
  const $ = (id) => document.getElementById(id);
  const art = $('rtmHelpText');
  const cur = [...document.querySelectorAll('#rtmHelpToc a[aria-current]')];
  const hit = [...document.querySelectorAll('#rtmHelpHits a[aria-current]')];
  return {
    said: $('rtmHelpSaid').textContent,
    q: $('rtmHelpFind').value,
    toc: !$('rtmHelpToc').hidden,
    hits: $('rtmHelpHits').hidden ? null : $('rtmHelpHits').children.length,
    reading: cur.map((a) => a.getAttribute('href')),
    hitAt: hit.map((a) => Number(a.dataset.i)),
    scroll: Math.round(art.scrollTop),
    focus: document.activeElement ? document.activeElement.id : '',
    marks: window.__markTexts('rtm-help-find').length,
    at: window.__markTexts('rtm-help-at').length,
    hash: location.hash,
  };
})()"""

# Where an element of the Help stands in what is seen of the text: pixels under the text's top edge.
UNDER = "(() => { const e = %s; const a = document.getElementById('rtmHelpText'); return Math.round(e.getBoundingClientRect().top - a.getBoundingClientRect().top) + 0; })()"


async def at_top(page, ident):
    """Whether a heading of the Help is at the top of what is seen of the text; where it is not, how far under it."""
    u = await page.ev(UNDER % f"document.getElementById('{ident}')")
    return True if isinstance(u, (int, float)) and -1 <= u <= 12 else u


async def part_help(page):
    await open_page(page, 1500, 950)
    await press(page, '.rtm-tabs [data-tab="help"]')
    heads = await page.ev("[...document.querySelectorAll('#rtmHelpText h3, #rtmHelpText h4')].map((h) => [h.id, h.textContent.replace(/\\s+/g, ' ').trim(), h.tagName])")
    toc = await page.ev("[...document.querySelectorAll('#rtmHelpToc a')].map((a) => [a.getAttribute('href').slice(1), a.textContent, a.className === 'lvl3' ? 'H3' : 'H4'])")
    check(f'the Help has its sections listed beside it, one entry a heading ({len(heads)}), each by the heading\'s words and to its address',
          [len(heads) > 60, toc == heads, len({h[0] for h in heads}) == len(heads)], [True, True, True])
    lay = await page.ev("""(() => { const s = document.getElementById('rtmHelpSide').getBoundingClientRect();
      const a = document.getElementById('rtmHelpText').getBoundingClientRect(); const art = document.getElementById('rtmHelpText');
      const toc = document.getElementById('rtmHelpToc');
      return [s.right <= a.left + 1, Math.abs(s.top - a.top) < 2, art.scrollHeight > art.clientHeight + 1000, toc.scrollHeight > toc.clientHeight,
        document.documentElement.scrollHeight <= window.innerHeight + 1 || getComputedStyle(art).overflowY]; })()""")
    check('  the list to the left of the text, each moving by itself', lay[:4], [True, True, True, True])
    h = await page.ev(HELP)
    check('  at the top of the text no section is marked as the one being read, or the first is', h['reading'] in ([], ['#' + heads[0][0]]), True)

    # --- an entry pressed ----------------------------------------------------------------------------
    target = next(i for i, x in enumerate(heads) if x[0] == 'help-keys')
    await press(page, '#rtmHelpToc a[href="#help-keys"]')
    h = await when(page, HELP, reading=['#help-keys'])
    check('an entry pressed brings its section to the top of the text, and is marked as the one being read; the page\'s address is left as it is',
          [await at_top(page, 'help-keys'), h['reading'], h['hash']],
          [True, ['#help-keys'], ''])
    # The text moved by hand: the mark follows.
    later = heads[target + 3][0]
    await page.ev("(() => { const a = document.getElementById('rtmHelpText');"
                  f" a.scrollTop += document.getElementById('{later}').getBoundingClientRect().top - a.getBoundingClientRect().top - 4; }})()")
    h = await when(page, HELP, reading=['#' + later])
    check('the text moved by hand to a later section: the mark follows, one entry marked, and it is in sight in the list',
          [h['reading'], await page.ev("(() => { const a = document.querySelector('#rtmHelpToc a[aria-current]').getBoundingClientRect();"
                                       " const b = document.getElementById('rtmHelpToc').getBoundingClientRect();"
                                       " return a.top >= b.top && a.bottom <= b.bottom; })()")], [['#' + later], True])
    await page.ev("document.getElementById('rtmHelpText').scrollTop = 1e7")
    h = await when(page, HELP, reading=['#' + heads[-1][0]])
    check('at the text\'s end the last section is the one marked, and the list has moved to show it',
          [h['reading'], await page.ev("(() => { const a = document.querySelector('#rtmHelpToc a[aria-current]');"
                                       " if (!a) return null; const r = a.getBoundingClientRect();"
                                       " const b = document.getElementById('rtmHelpToc').getBoundingClientRect();"
                                       " return [r.top >= b.top - 1 && r.bottom <= b.bottom + 1, document.getElementById('rtmHelpToc').scrollTop > 100]; })()")],
          [['#' + heads[-1][0]], [True, True]])

    # --- the search --------------------------------------------------------------------------------------
    await page.ev("document.activeElement.blur()")
    await key(page, '/')
    await typed(page, 'calcite rate')
    h = await page.ev(HELP)
    n = h['hits']
    check('two words typed in the search: the places that have both are listed where the sections were, and counted',
          [h['focus'], h['toc'], isinstance(n, int) and 5 <= n <= 100, h['said'], h['hitAt']],
          ['rtmHelpFind', False, True, f'{n} places.', []])
    hits = await page.ev("""[...document.querySelectorAll('#rtmHelpHits a')].map((a) => {
      const snip = a.querySelector('.rtm-help-snip');
      return [a.classList.contains('head'), a.querySelector('.rtm-help-path').textContent.length > 3,
        snip ? [...snip.querySelectorAll('mark')].map((m) => m.textContent.toLowerCase()) : null, a.getAttribute('href')]; })""")
    check('  each with the section it is in and, but for a section found by its own name, its words with those found marked',
          [x for x in hits if not x[1] or not re.match(r'#help-', x[3]) or (x[2] is None) != x[0]
           or (x[2] is not None and not (x[2] and all(m in ('calcite', 'rate') for m in x[2])))], [])
    await key(page, 'Enter', SHIFT)
    check('Shift+Enter, before any place has been gone to, goes to the last', (await page.ev(HELP))['hitAt'], [n - 1])
    await fill(page, '#rtmHelpFind', 'calcite rate')
    check('  the sections named after the words first', [x[0] for x in hits] == sorted([x[0] for x in hits], reverse=True), True)
    texts = await page.ev("window.__markTexts('rtm-help-find').map((t) => t.toLowerCase())")
    check('  and the words marked where they stand in the text', [len(texts) >= 2 * n, sorted(set(texts))], [True, ['calcite', 'rate']])
    await key(page, 'Enter')
    h = await page.ev(HELP)
    place = "document.querySelectorAll('#rtmHelpText h2, #rtmHelpText h3, #rtmHelpText h4, #rtmHelpText p, #rtmHelpText li, #rtmHelpText tr, #rtmHelpText pre')"
    in_place = """(() => {
      const at = [...CSS.highlights.get('rtm-help-at')];
      const art = document.getElementById('rtmHelpText').getBoundingClientRect();
      const r = at[0].getBoundingClientRect();
      return [at.length > 0, r.top >= art.top && r.bottom <= art.bottom,
        new Set(at.map((x) => x.startContainer.parentElement.closest('h2, h3, h4, p, li, tr, pre'))).size]; })()"""
    check('Enter goes to the first: marked in the list, its words marked apart in the text and in sight, all in one place',
          [h['hitAt'], h['focus'], await page.ev(in_place)], [[0], 'rtmHelpFind', [True, True, 1]])
    first_scroll = h['scroll']
    await key(page, 'Enter')
    await key(page, 'Enter')
    h = await page.ev(HELP)
    check('Enter twice more to the third', [h['hitAt'], (await page.ev(in_place))[1]], [[2], True])
    await key(page, 'Enter', SHIFT)
    check('Shift+Enter back to the second', (await page.ev(HELP))['hitAt'], [1])
    await key(page, 'Enter', SHIFT)
    await key(page, 'Enter', SHIFT)
    h = await page.ev(HELP)
    check('  and from the first round to the last, which is brought into sight in the list',
          [h['hitAt'], await page.ev("(() => { const a = document.querySelector('#rtmHelpHits a[aria-current]').getBoundingClientRect();"
                                     " const b = document.getElementById('rtmHelpHits').getBoundingClientRect();"
                                     " return a.top >= b.top - 1 && a.bottom <= b.bottom + 1; })()")], [[n - 1], True])
    await key(page, 'Enter')
    check('  Enter from the last round to the first', (await page.ev(HELP))['hitAt'], [0])
    await page.ev("document.getElementById('rtmHelpHits').scrollTop = 0")
    await press(page, '#rtmHelpHits a:nth-child(4)')
    h = await page.ev(HELP)
    check('a place pressed in the list is gone to', [h['hitAt'], (await page.ev(in_place))[:2], h['hash']], [[3], [True, True], ''])
    await page.ev("document.getElementById('rtmHelpFind').focus()")
    await key(page, 'Escape')
    h = await page.ev(HELP)
    check('Esc empties the search: the sections are back, nothing is marked, and the text stays where it was',
          [h['q'], h['toc'], h['hits'], h['said'], h['marks'], h['at'], h['focus']], ['', True, None, '', 0, 0, 'rtmHelpFind'])

    # --- what the line under the box says -------------------------------------------------------------------
    says = []
    for q in ('x', 'zzqqzz', 'zzqqzz calcite', 'the'):
        await fill(page, '#rtmHelpFind', q)
        h = await page.ev(HELP)
        says.append([h['said'] if q != 'the' else bool(re.fullmatch(r'[\d,]+ places, the first 100 listed\.', h['said'])), h['hits']])
    check('one letter, a word the Help has not, two words not in one place, a word in hundreds of places: each said in a line under the box',
          says, [['Two letters or more are looked for.', 0], ['No place in the Help has this.', 0],
                 ['No place in the Help has all of these.', 0], [True, 100]])
    # A section found by its own name: "calcite rate" above is in no heading, "keys" is in one.
    await fill(page, '#rtmHelpFind', 'keys')
    named = await page.ev("[...document.querySelectorAll('#rtmHelpHits a')].map((a) => [a.classList.contains('head'),"
                          " !!a.querySelector('.rtm-help-snip'), a.querySelector('.rtm-help-path').textContent])")
    check('a section found by its own name is listed before the places in the text, by its name alone with no words under it',
          [any(x[0] and 'The keys' in x[2] for x in named), [x[2] for x in named if x[0] and x[1]], [x[2] for x in named if not x[0] and not x[1]],
           [x[0] for x in named] == sorted([x[0] for x in named], reverse=True)], [True, [], [], True])
    # A row of a table whose first cell ends ADVECTION and whose second begins "1 or 0", with no blank between the
    # two in the markup: found by the words as they read, a blank between the cells.
    await fill(page, '#rtmHelpFind', '"ADVECTION 1 or 0"')
    rows = await page.ev("[...document.querySelectorAll('#rtmHelpHits .rtm-help-snip')].map((s) => s.textContent)")
    check('a table\'s row is a place, read with a blank between its cells',
          [await page.ev("/<code>ADVECTION<\\/code><\\/td><td>1 or 0/.test(document.getElementById('rtmHelpText').innerHTML)"),
           len(rows), any('ADVECTION 1 or 0' in r for r in rows)], [True, 1, True])
    await fill(page, '#rtmHelpFind', '"held fixed"')
    h = await page.ev(HELP)
    texts = await page.ev("window.__markTexts('rtm-help-find').map((t) => t.toLowerCase().replace(/\\s+/g, ' '))")
    check('words between double quotes are looked for as they stand', [h['hits'] > 0, sorted(set(texts))], [True, ['held fixed']])
    await fill(page, '#rtmHelpFind', '')
    await page.ev("document.getElementById('rtmHelpFind').dispatchEvent(new Event('input', { bubbles: true }))")

    # --- the (i) beside the box ----------------------------------------------------------------------------------
    await press(page, '#rtmHelpSide .info-btn')
    check('the (i) beside the search opens its panel', await until(
        page, "(() => { const p = document.getElementById('kvot-info-panel'); return !!p && p.querySelector('.info-panel-title').textContent.length > 3; })()"), True)
    await press(page, '#kvot-info-panel .info-panel-more')
    h = await when(page, HELP, reading=['#help-reading'])
    check('  whose Read more goes to the Help\'s own section on it, which the list then marks',
          [await until(page, "!document.getElementById('kvot-info-panel')"),
           await at_top(page, 'help-reading'), h['reading']], [True, True, ['#help-reading']])

    # --- a narrow window -----------------------------------------------------------------------------------------------
    await size(page, 700, 900)
    narrow = """(() => { const $ = (id) => document.getElementById(id);
      const s = $('rtmHelpSide').getBoundingClientRect(), a = $('rtmHelpText').getBoundingClientRect();
      const shown = (e) => !e.hidden && e.getClientRects().length > 0;
      return [s.bottom <= a.top + 1, shown($('rtmHelpTocToggle')), shown($('rtmHelpToc')), $('rtmHelpTocToggle').getAttribute('aria-expanded'),
        document.documentElement.scrollWidth <= window.innerWidth]; })()"""
    check('in a window 700 px wide the search is over the text, and the sections are behind a button',
          await settle(page, narrow, [True, True, False, 'false', True]), [True, True, False, 'false', True])
    await press(page, '#rtmHelpTocToggle')
    check('  which shows them', (await page.ev(narrow))[1:4], [True, True, 'true'])
    await press(page, '#rtmHelpToc a[href="#help-find"]')
    check('  an entry pressed puts the list away again and goes to the section',
          [(await page.ev(narrow))[2:4], await at_top(page, 'help-find')],
          [[False, 'false'], True])
    await fill(page, '#rtmHelpFind', 'rename')
    h = await page.ev(HELP)
    box = await page.ev("(() => { const b = document.getElementById('rtmHelpHits').getBoundingClientRect(); const a = document.getElementById('rtmHelpText').getBoundingClientRect();"
                        " const p = document.querySelector('.rtm-pane[data-pane=\"help\"]').getBoundingClientRect();"
                        " return [b.height > 40, b.bottom <= a.top + 1, a.height >= 0.5 * p.height, a.height > 120]; })()")
    check('  what is found is listed over the text, which keeps more than half of the pane however short the pane is',
          [h['hits'] > 0, box], [True, [True, True, True, True]])
    await key(page, 'Enter')
    check('  and Enter goes to it there too', [(await page.ev(HELP))['hitAt'], (await page.ev(in_place))[1]], [[0], True])
    await size(page, 1500, 950)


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
    # --- the species drawn to begin with: the pickers are filled by a run -----------------------------------
    await run(page)
    await need(page, "document.getElementById('rtmProfileSpecies').value !== ''", 'a species chosen on Against distance')
    first = await page.ev("""(() => { const m = RtmUI.state.compiled;
      const moving = m.species.filter((s, i) => !m.fixed[i]);
      return [m.species[0], !!m.fixed[0], moving[0], document.getElementById('rtmProfileSpecies').value,
        document.getElementById('rtmGradSpecies').value]; })()""")
    check('Against distance and Gradient start on the first species that is not held fixed: the built-in model\'s first is its water, which is',
          [first[1], first[0] != first[2], first[3], first[4]], [True, True, first[2], first[2]])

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


PARTS = {'tabs': part_tabs, 'find': part_find, 'edit': part_edit, 'keys': part_keys, 'help': part_help,
         'links': part_links, 'small': part_small}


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
