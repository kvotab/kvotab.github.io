#!/usr/bin/env python3
"""sudoku.html in a real browser: several cells at once, the keys of the
game menu, a full board that is not solved, the card at the end of a game,
the daily puzzles of earlier days, the games in progress on the home page,
the statistics' chart and list of games, progress as a file, playing with
no connection, the Help, and all of it laid out at the sizes a phone and a
tablet really give the page.

test-record.js and test-picks.js prove the rules, which have no page in
them. This proves the wiring, with real keys, a real mouse and a real
finger: that what is pressed reaches the rule, and that what the rule
answers is what the board, the calendar, the chart and the lists then show.

Eleven parts, each in a tab of its own: board, menu, full, card, daily,
going, stats, file, offline, layout, help. All of them, or those named:

    python3 sudoku/tests/test-ui-more.py
    python3 sudoku/tests/test-ui-more.py board daily

Start the server and the browser as test-ui.py says (ports 8867 and 9367,
or SU_HTTP_PORT and SU_CDP_PORT). The offline part starts a server of its
own on port 8868 (SU_OFFLINE_PORT), stops it to take the network away, and
clears what that origin kept when it ends; it is skipped, saying so, when
the port is taken. Nothing reaches the real clipboard, the device's
sharing or a real file: the page is given stand-ins that keep what they
are handed.

Nothing is given a length of time to happen in: the page is asked until
the thing is so, for SU_WAIT seconds at the most (60). A question the
browser leaves unanswered for twice that (two minutes at least) ends the
part, naming the question. SU_SLOW slows the page's thread so many times,
SU_LAG adds so many milliseconds to every request, to try the waits. Exit
status is 0 when every check passes.
"""
import asyncio
import json
import os
import re
import socket
import subprocess
import sys
import tempfile
import time
import urllib.request
from pathlib import Path

import websockets

HTTP = int(os.environ.get('SU_HTTP_PORT', '8867'))
CDP = int(os.environ.get('SU_CDP_PORT', '9367'))
OFFLINE = int(os.environ.get('SU_OFFLINE_PORT', '8868'))
ORIGIN = f'http://127.0.0.1:{HTTP}'
URL = f'{ORIGIN}/sudoku.html'
LIMIT = float(os.environ.get('SU_WAIT', '60'))
ASK = 0.05
SLOW = float(os.environ.get('SU_SLOW', '0'))
LAG = float(os.environ.get('SU_LAG', '0'))
ROOT = Path(__file__).resolve().parents[2]

P1 = '530070000600195000098000060800060003400803001700020006060000280000419005000080079'
S1 = '534678912672195348198342567859761423426853791713924856961537284287419635345286179'

checks = 0
failures = []


def check(label, got, want=True):
    global checks
    checks += 1
    ok = got == want
    print(f'{"ok  " if ok else "FAIL"}  {label}' + ('' if ok else f': {got!r} (expected {want!r})'), flush=True)
    if not ok:
        failures.append(label)


def library(level, count, skip=0):
    """Puzzles of the library's own files, as the page's chunk holds them."""
    lines = (ROOT / 'sudoku' / 'data' / f'l{level}-00.txt').read_text().split('\n')
    return [ln[:81] for ln in lines if ln][skip:skip + count]


def blank_store(**parts):
    s = {'settings': {}, 'current': None, 'games': {}, 'solved': {}, 'times': {}, 'stats': {}, 'daily': {}, 'dailyLate': {},
         'training': {}, 'history': [], 'savedAt': 0}
    s.update(parts)
    return s


# What every document of the test starts with: the clipboard, the device's
# sharing and a file saved are stand-ins that keep what they are handed
# (window.__clip, window.__shared, window.__saved); window.__shareOn says
# whether the page finds the device's sharing at all.
STANDINS = r"""
(() => {
  window.__clip = { text: null, calls: 0 };
  window.__shared = [];
  window.__shareOn = true;
  window.__saved = [];
  const C = navigator.clipboard && Object.getPrototypeOf(navigator.clipboard);
  if (C) {
    C.writeText = async function (t) { window.__clip.calls += 1; window.__clip.text = String(t); };
    C.write = async function () { window.__clip.calls += 1; };
  }
  const share = async (o) => { window.__shared.push({ title: o.title, text: o.text, url: o.url }); };
  Object.defineProperty(Navigator.prototype, 'share', { configurable: true, get() { return window.__shareOn ? share : undefined; } });
  const click = HTMLAnchorElement.prototype.click;
  HTMLAnchorElement.prototype.click = function () {
    if (this.download) {
      const entry = { name: this.download, text: null };
      window.__saved.push(entry);
      fetch(this.href).then((r) => r.text()).then((t) => { entry.text = t; });
      return;
    }
    return click.call(this);
  };
  // the toasts the page shows, in order
  window.__toasts = [];
  document.addEventListener('DOMContentLoaded', () => {
    const el = document.getElementById('su-toast');
    if (el) new MutationObserver(() => { if (!el.hidden && el.textContent) window.__toasts.push(el.textContent); })
      .observe(el, { childList: true, characterData: true, subtree: true, attributes: true, attributeFilter: ['hidden'] });
  });
})();
"""

KEYS = {
    'Enter': (13, 'Enter', '\r'), 'Escape': (27, 'Escape', None), 'Tab': (9, 'Tab', None), 'Backspace': (8, 'Backspace', None),
    'ArrowLeft': (37, 'ArrowLeft', None), 'ArrowRight': (39, 'ArrowRight', None), 'ArrowUp': (38, 'ArrowUp', None),
    'ArrowDown': (40, 'ArrowDown', None), 'Home': (36, 'Home', None), 'End': (35, 'End', None), 'c': (67, 'KeyC', 'c'),
    'n': (78, 'KeyN', 'n'), 'z': (90, 'KeyZ', 'z'),
}
for _d in '123456789':
    KEYS[_d] = (48 + int(_d), 'Digit' + _d, _d)
ALT, CTRL, META, SHIFT = 1, 2, 4, 8


class Page:
    def __init__(self, bws):
        self.bws, self.n, self.pending, self.sid, self.tid = bws, 0, {}, None, None
        self.errors, self.console, self.dialogs = [], [], 0
        self.chooser = None  # the file input a chooser the page opened is for (backendNodeId)
        self.quiet = False   # while the offline part has the network away, errors are kept apart (muted), not dropped
        self.muted = []

    async def call(self, method, params=None, session=None):
        self.n += 1
        i = self.n
        msg = {'id': i, 'method': method, 'params': params or {}}
        if session:
            msg['sessionId'] = session
        fut = asyncio.get_event_loop().create_future()
        self.pending[i] = fut
        await self.bws.send(json.dumps(msg))
        # a call the browser leaves unanswered this long is a page stuck: said so, with the call
        wait = max(LIMIT * 2, 120)
        try:
            return await asyncio.wait_for(fut, wait)
        except asyncio.TimeoutError:
            raise RuntimeError(f'the browser gave no answer to {method} in {wait:.0f} s') from None

    async def pump(self):
        async for raw in self.bws:
            r = json.loads(raw)
            m = r.get('method')
            if m == 'Runtime.exceptionThrown':
                d = r['params']['exceptionDetails']
                (self.muted if self.quiet else self.errors).append(str(d.get('exception', {}).get('description') or d.get('text', ''))[:300])
            elif m == 'Runtime.consoleAPICalled' and r['params'].get('type') in ('error', 'assert'):
                (self.muted if self.quiet else self.console).append(' '.join(str(a.get('value', a.get('description', ''))) for a in r['params'].get('args', []))[:300])
            elif m == 'Page.fileChooserOpened':
                self.chooser = r['params'].get('backendNodeId')
            elif m == 'Page.javascriptDialogOpening':
                self.dialogs += 1
                asyncio.create_task(self.call('Page.handleJavaScriptDialog', {'accept': False}, session=r.get('sessionId')))
            if 'id' in r and r['id'] in self.pending and not self.pending[r['id']].done():
                self.pending[r['id']].set_result(r)

    async def ev(self, expr):
        # a promise is waited for, and what it gives is what comes back
        r = await self.call('Runtime.evaluate', {'expression': f'Promise.resolve(({expr})).then((v) => JSON.stringify(v))', 'returnByValue': True, 'awaitPromise': True},
                            session=self.sid)
        res = r.get('result', {})
        if 'exceptionDetails' in res:
            return 'EXCEPTION: ' + str(res['exceptionDetails'].get('exception', {}).get('description', ''))[:300]
        v = res.get('result', {}).get('value')
        return json.loads(v) if isinstance(v, str) else v


# ── Waiting ─────────────────────────────────────────────────────────────────

async def until(page, expr, limit=None):
    """The page asked until the expression is true: True, or what it gave last."""
    end = time.monotonic() + (LIMIT if limit is None else limit)
    while True:
        got = await page.ev(expr)
        if got is True or time.monotonic() >= end:
            return got
        await asyncio.sleep(ASK)


async def settle(page, expr, want, limit=None):
    """The page asked until the expression gives what is wanted; what it gave last."""
    end = time.monotonic() + (LIMIT if limit is None else limit)
    while True:
        got = await page.ev(expr)
        if got == want or time.monotonic() >= end:
            return got
        await asyncio.sleep(ASK)


async def need(page, expr, what, limit=None):
    """What a part cannot go on without; the part stops, saying what never came."""
    got = await until(page, expr, limit)
    if got is not True:
        raise RuntimeError(f'{what} never came ({str(got)[:200]!r})')


async def frames(page, n=2):
    await page.ev("new Promise((r) => { let n = %d; const f = () => (n-- > 0 ? requestAnimationFrame(f) : r(true)); f(); })" % n)


async def state(page):
    return await page.ev('SU.inspect()')


# ── Tabs and pages ──────────────────────────────────────────────────────────

async def size(page, w, h, touch=False):
    await page.call('Emulation.setDeviceMetricsOverride', {'width': w, 'height': h, 'deviceScaleFactor': 1, 'mobile': touch}, session=page.sid)
    await page.call('Emulation.setTouchEmulationEnabled', {'enabled': touch, 'maxTouchPoints': 5 if touch else 1}, session=page.sid)
    await until(page, f'window.innerWidth === {w}', limit=10)
    await frames(page)


READY = "document.readyState === 'complete' && typeof SU === 'object' && !!SU.inspect() && !!document.getElementById('su-levels').children.length"


async def load(page, url=URL):
    """The page loaded, by way of about:blank (an address that differs only after its # loads nothing)."""
    await page.call('Page.navigate', {'url': 'about:blank'}, session=page.sid)
    await settle(page, 'location.href', 'about:blank')
    await page.call('Page.navigate', {'url': url}, session=page.sid)
    await need(page, READY, 'the page')


async def seed(page, store, url=URL, origin=ORIGIN):
    """What the page keeps, set from a file of the same origin that runs no script; then the page."""
    await page.call('Page.navigate', {'url': f'{origin}/sudoku/data/index.json'}, session=page.sid)
    await settle(page, 'document.readyState', 'complete')
    text = 'null' if store is None else json.dumps(json.dumps(store))
    await page.ev(f"(localStorage.removeItem('sudoku.v1'), localStorage.setItem('kvot-theme', 'light'), localStorage.removeItem('kvot.full.sudoku'),"
                  f" {text} !== null && localStorage.setItem('sudoku.v1', {text}), true)")
    await load(page, url)


async def open_tab(page, w=1280, h=800, touch=False, store=None):
    page.tid = (await page.call('Target.createTarget', {'url': 'about:blank'}))['result']['targetId']
    page.sid = (await page.call('Target.attachToTarget', {'targetId': page.tid, 'flatten': True}))['result']['sessionId']
    for m in ('Runtime.enable', 'Page.enable', 'Network.enable'):
        await page.call(m, session=page.sid)
    await page.call('Page.setInterceptFileChooserDialog', {'enabled': True}, session=page.sid)
    await page.call('Network.setCacheDisabled', {'cacheDisabled': True}, session=page.sid)
    await page.call('Emulation.setFocusEmulationEnabled', {'enabled': True}, session=page.sid)
    if SLOW > 1:
        await page.call('Emulation.setCPUThrottlingRate', {'rate': SLOW}, session=page.sid)
    if LAG > 0:
        await page.call('Network.emulateNetworkConditions', {'offline': False, 'latency': LAG, 'downloadThroughput': -1, 'uploadThroughput': -1}, session=page.sid)
    await page.call('Page.addScriptToEvaluateOnNewDocument', {'source': STANDINS}, session=page.sid)
    await size(page, w, h, touch)
    await seed(page, store)


async def close_tab(page):
    if page.tid:
        try:
            await page.call('Target.closeTarget', {'targetId': page.tid})
        except Exception:
            pass
    page.tid = page.sid = None


# ── Pressing ────────────────────────────────────────────────────────────────

SPOT = ("(() => { const e = document.querySelector(%s); if (!e) return null; e.scrollIntoView({ block: 'nearest', inline: 'nearest' });"
        " const r = e.getBoundingClientRect(); if (!r.width || !r.height) return null;"
        " const x = r.left + r.width * %s, y = r.top + r.height * %s; const hit = document.elementFromPoint(x, y);"
        " return hit && (hit === e || e.contains(hit)) ? [x, y] : null; })()")


async def spot(page, sel, fx=0.5, fy=0.5):
    """Where a press on an element lands on it: waited for until it is there, stands still and is what a press at that
    point reaches."""
    expr = SPOT % (json.dumps(sel), fx, fy)
    end = time.monotonic() + LIMIT
    at = await page.ev(expr)
    while True:
        await asyncio.sleep(ASK)
        was, at = at, await page.ev(expr)
        if (isinstance(at, list) and at == was) or time.monotonic() >= end:
            break
    if not isinstance(at, list):
        raise RuntimeError(f'nothing to press at {sel}')
    return at


async def press(page, sel, mods=0, button='left', fx=0.5, fy=0.5):
    x, y = await spot(page, sel, fx, fy)
    await page.call('Input.dispatchMouseEvent', {'type': 'mouseMoved', 'x': x, 'y': y}, session=page.sid)
    await page.call('Input.dispatchMouseEvent', {'type': 'mousePressed', 'x': x, 'y': y, 'button': button, 'buttons': 1 if button == 'left' else 2,
                                                 'clickCount': 1, 'modifiers': mods}, session=page.sid)
    await page.call('Input.dispatchMouseEvent', {'type': 'mouseReleased', 'x': x, 'y': y, 'button': button, 'buttons': 0, 'clickCount': 1,
                                                 'modifiers': mods}, session=page.sid)


async def tap(page, sel):
    x, y = await spot(page, sel)
    await page.call('Input.dispatchTouchEvent', {'type': 'touchStart', 'touchPoints': [{'x': x, 'y': y}]}, session=page.sid)
    await page.call('Input.dispatchTouchEvent', {'type': 'touchEnd', 'touchPoints': []}, session=page.sid)


def cell(i):
    return f'#su-board .su-cell[data-cell="{i}"]'


async def drag(page, points, touch=False, mods=0):
    """A drag through points of the window, by the mouse or by a finger."""
    if touch:
        await page.call('Input.dispatchTouchEvent', {'type': 'touchStart', 'touchPoints': [{'x': points[0][0], 'y': points[0][1]}]}, session=page.sid)
        for x, y in points[1:]:
            await page.call('Input.dispatchTouchEvent', {'type': 'touchMove', 'touchPoints': [{'x': x, 'y': y}]}, session=page.sid)
        await page.call('Input.dispatchTouchEvent', {'type': 'touchEnd', 'touchPoints': []}, session=page.sid)
        return
    x0, y0 = points[0]
    await page.call('Input.dispatchMouseEvent', {'type': 'mouseMoved', 'x': x0, 'y': y0}, session=page.sid)
    await page.call('Input.dispatchMouseEvent', {'type': 'mousePressed', 'x': x0, 'y': y0, 'button': 'left', 'buttons': 1, 'clickCount': 1, 'modifiers': mods},
                    session=page.sid)
    for x, y in points[1:]:
        await page.call('Input.dispatchMouseEvent', {'type': 'mouseMoved', 'x': x, 'y': y, 'button': 'left', 'buttons': 1, 'modifiers': mods}, session=page.sid)
    x1, y1 = points[-1]
    await page.call('Input.dispatchMouseEvent', {'type': 'mouseReleased', 'x': x1, 'y': y1, 'button': 'left', 'buttons': 0, 'clickCount': 1, 'modifiers': mods},
                    session=page.sid)


async def cells_at(page, cells):
    return [await spot(page, cell(i)) for i in cells]


async def key(page, k, mods=0):
    vk, code, text = KEYS[k]
    typed = text if text and not mods & (CTRL | META) else None
    down = {'type': 'keyDown' if typed else 'rawKeyDown', 'key': k, 'code': code, 'windowsVirtualKeyCode': vk, 'nativeVirtualKeyCode': vk, 'modifiers': mods}
    if typed:
        down['text'] = typed
    await page.call('Input.dispatchKeyEvent', down, session=page.sid)
    await page.call('Input.dispatchKeyEvent', {'type': 'keyUp', 'key': k, 'code': code, 'windowsVirtualKeyCode': vk, 'nativeVirtualKeyCode': vk, 'modifiers': mods},
                    session=page.sid)


async def start(page, puzzle, level=0, kind='own'):
    """A game of a puzzle, as the page's own start makes one, waited for on the board."""
    await page.ev(f"SU.test.start('{puzzle}', {{ level: {level}, kind: '{kind}' }})")
    await need(page, f"SU.inspect().view === 'game' && SU.inspect().game && SU.inspect().game.givens.replace(/\\./g, '0') === '{puzzle.replace('.', '0')}'",
               'the game on the board')


async def solved_card(page):
    await need(page, "document.getElementById('su-solved').open", 'the card at the end of the game')


ASKED = "document.getElementById('su-ask').open"


async def answer(page, label):
    """The page's own question answered by the button of that label."""
    await need(page, ASKED, 'the page\'s question')
    n = await page.ev(f"[...document.querySelectorAll('#su-ask-foot button')].findIndex((b) => b.textContent === {json.dumps(label)})")
    if not isinstance(n, int) or n < 0:
        raise RuntimeError(f'no button {label!r} in the question')
    await press(page, f'#su-ask-foot button:nth-child({n + 1})')
    await need(page, f'!({ASKED})', 'the question closed')


# ── Parts ───────────────────────────────────────────────────────────────────

async def part_board(page):
    """Several cells at once, and the board to a screen reader and the keyboard."""
    await open_tab(page)
    await start(page, P1)
    b = await page.ev("""(() => { const g = document.querySelector('#su-board .su-board');
      const rows = [...g.querySelectorAll(':scope > [role="row"]')];
      return { role: g.getAttribute('role'), multi: g.getAttribute('aria-multiselectable'), rows: rows.length,
        owned: rows.map((r) => r.getAttribute('aria-owns').split(' ').map((id) => { const c = document.getElementById(id); return c ? +c.dataset.cell : -1; })),
        tabbable: [...g.querySelectorAll('.su-cell')].filter((c) => c.tabIndex === 0).length,
        rowBox: rows[0].getBoundingClientRect().width + rows[0].getBoundingClientRect().height }; })()""")
    check('the board is a grid of cells that may be picked together', [b['role'], b['multi']], ['grid', 'true'])
    check('...nine rows to a screen reader, each the nine cells of its row in order', b['owned'], [[r * 9 + c for c in range(9)] for r in range(9)])
    check('...rows that take no room', b['rowBox'], 0)
    check('...and one cell the Tab key comes to', b['tabbable'], 1)

    # the keyboard: Shift+Tab from Erase comes back to the board and picks the cell it lands on
    await page.ev("document.getElementById('su-erase').focus()")
    await key(page, 'Tab', SHIFT)
    got = await settle(page, "[document.activeElement.dataset.cell, SU.inspect().sel]", ['0', 0])
    check('Tab comes to the board on a cell, and that cell is picked', got, ['0', 0])
    await key(page, 'ArrowRight')
    await key(page, 'ArrowDown')
    got = await settle(page, "[document.activeElement.dataset.cell, SU.inspect().sel, document.activeElement.getAttribute('aria-selected')]", ['10', 10, 'true'])
    check('the arrows move the pick, and the keyboard goes with it', got, ['10', 10, 'true'])

    # a drag along the top row: cells 2 to 6 (4 is a clue)
    await drag(page, await cells_at(page, [2, 3, 4, 5, 6]))
    got = await settle(page, 'SU.inspect().picks', [2, 3, 4, 5, 6])
    check('a mouse dragged along a row picks the cells it passes', got, [2, 3, 4, 5, 6])
    check('...and the last is the one picked', (await state(page))['sel'], 6)
    got = await page.ev("[...document.querySelectorAll('#su-board .su-cell')].filter((c) => c.getAttribute('aria-selected') === 'true').map((c) => +c.dataset.cell)")
    check('...each of them selected to a screen reader, and no other', got, [2, 3, 4, 5, 6])
    check('...the keys show that a digit will be a note', await page.ev("document.getElementById('su').classList.contains('notes-mode')"), True)
    await key(page, '4')
    got = await settle(page, '[2, 3, 4, 5, 6].map((i) => SU.inspect().game.notes[i])', [8, 8, 0, 8, 8])
    check('a digit is a note in every empty cell picked, none in the clue', got, [8, 8, 0, 8, 8])
    check('...one step to undo', (await state(page))['game']['undo'], 1)
    await key(page, '4')
    got = await settle(page, '[2, 3, 5, 6].map((i) => SU.inspect().game.notes[i])', [0, 0, 0, 0])
    check('the same digit again, all of them having it, takes it out of all', got, [0, 0, 0, 0])
    await key(page, 'z', CTRL)
    got = await settle(page, '[2, 3, 5, 6].map((i) => SU.inspect().game.notes[i])', [8, 8, 8, 8])
    check('Ctrl+Z brings it back to all of them at once', got, [8, 8, 8, 8])
    await press(page, '#su-colour')
    await press(page, '#su-colours .su-swatch[data-k="3"]')
    got = await settle(page, "SU.inspect().game.colours.slice(2, 7)", '33333')
    check('in colour mode a swatch paints every cell picked', got, '33333')
    await press(page, '#su-colours .su-swatch[data-k="3"]')
    got = await settle(page, "SU.inspect().game.colours.slice(2, 7)", '00000')
    check('...the same colour again, all of them having it, takes it off all', got, '00000')
    await press(page, '#su-colours .su-swatch[data-k="3"]')
    await need(page, "SU.inspect().game.colours.slice(2, 7) === '33333'", 'the colour on them again')
    await press(page, '#su-erase')
    got = await settle(page, "SU.inspect().game.colours.slice(2, 7)", '00000')
    check('...and Erase takes the colour off them all', got, '00000')
    check('...and the notes stay', await page.ev('[2, 3, 5, 6].map((i) => SU.inspect().game.notes[i])'), [8, 8, 8, 8])
    await press(page, '#su-colour')
    check('the picks stay through the change of mode', (await state(page))['picks'], [2, 3, 4, 5, 6])
    await key(page, 'Escape')
    got = await settle(page, "[SU.inspect().picks.length, SU.inspect().sel]", [0, 6])
    check('Esc lets the picks go, and the last cell stays picked', got, [0, 6])

    # Erase on several cells: the player's digits first, then the notes
    await press(page, cell(2))
    await key(page, '4')
    await need(page, "SU.inspect().game.values[2] === '4'", 'a digit in cell 2')
    # (the 4 took the notes of 4 out of its row: cell 3 is given a note of 2)
    await press(page, cell(3))
    await key(page, 'n')
    await key(page, '2')
    await key(page, 'n')
    await need(page, "SU.inspect().game.notes[3] === 2 && SU.inspect().mode === 'pen'", 'a note of 2 in cell 3')
    await drag(page, await cells_at(page, [1, 2, 3]))
    await need(page, "SU.inspect().picks.join() === '1,2,3'", 'cells 1 to 3 picked')
    await key(page, 'Backspace')
    got = await settle(page, "[SU.inspect().game.values.slice(1, 3), SU.inspect().game.notes[3]]", ['3.', 2])
    check('Backspace on several cells takes the player\'s digits first, never a clue, and leaves the notes', got, ['3.', 2])
    await key(page, 'Backspace')
    got = await settle(page, "SU.inspect().game.notes[3]", 0)
    check('...then the notes', got, 0)

    # a pointer that jumps (a fast finger gives few events): the cells between are picked too
    a, b2 = await spot(page, cell(46)), await spot(page, cell(50))
    await drag(page, [a, b2])
    got = await settle(page, 'SU.inspect().picks', [46, 47, 48, 49, 50])
    check('a drag that jumps from one cell to another picks the cells between', got, [46, 47, 48, 49, 50])
    a, b2 = await spot(page, cell(0)), await spot(page, cell(30))
    await drag(page, [a, b2])
    got = await settle(page, 'SU.inspect().picks', [0, 10, 20, 30])
    check('...on a slant too, a cell at a time', got, [0, 10, 20, 30])
    await key(page, 'Escape')

    # a drag that does not leave its cell picks nothing more
    x, y = await spot(page, cell(40))
    w = await page.ev(f"document.querySelector('{cell(40)}').getBoundingClientRect().width")
    await drag(page, [(x, y), (x + w * 0.3, y + w * 0.3)])
    got = await settle(page, "[SU.inspect().picks.length, SU.inspect().sel]", [0, 40])
    check('a press that moves within its cell picks only that cell', got, [0, 40])

    # Ctrl and a click
    await press(page, cell(50), mods=CTRL)
    got = await settle(page, 'SU.inspect().picks', [40, 50])
    check('Ctrl and a click adds a cell to the one picked', got, [40, 50])
    await press(page, cell(60), mods=META)
    got = await settle(page, 'SU.inspect().picks', [40, 50, 60])
    check('...the Command key as well as Ctrl', got, [40, 50, 60])
    await press(page, cell(50), mods=CTRL)
    got = await settle(page, 'SU.inspect().picks', [40, 60])
    check('...and on a cell picked, takes it out', got, [40, 60])
    await press(page, cell(40), mods=CTRL)
    got = await settle(page, "[SU.inspect().picks.length, SU.inspect().sel]", [0, 60])
    check('...down to one cell, which is then just the cell picked', got, [0, 60])
    await press(page, cell(70), mods=CTRL)
    await need(page, "SU.inspect().picks.length === 2", 'two cells picked')
    await key(page, 'ArrowRight')
    got = await settle(page, "[SU.inspect().picks.length, SU.inspect().sel]", [0, 71])
    check('an arrow lets the picks go and moves on from the last', got, [0, 71])
    await press(page, cell(72), mods=CTRL)
    await need(page, "SU.inspect().picks.length === 2", 'two cells picked')
    await press(page, cell(30))
    got = await settle(page, "[SU.inspect().picks.length, SU.inspect().sel]", [0, 30])
    check('a plain press lets the picks go and picks its cell', got, [0, 30])
    await press(page, cell(31), mods=CTRL)
    await need(page, "SU.inspect().picks.length === 2", 'two cells picked')
    beside = await page.ev("""(() => { const g = document.getElementById('su-game').getBoundingClientRect();
      for (let y = Math.max(g.top, 0) + 4; y < Math.min(g.bottom, innerHeight) - 4; y += 8)
        for (let x = Math.max(g.left, 0) + 4; x < Math.min(g.right, innerWidth) - 4; x += 8) {
          const e = document.elementFromPoint(x, y);
          if (e && e.closest('#su-game') && !e.closest('.su-board, .su-panel, .su-analysis, button, a, input')) return [x, y];
        }
      return null; })()""")
    if not beside:
        raise RuntimeError('no place beside the board to tap')
    await page.call('Input.dispatchMouseEvent', {'type': 'mousePressed', 'x': beside[0], 'y': beside[1], 'button': 'left', 'buttons': 1, 'clickCount': 1}, session=page.sid)
    await page.call('Input.dispatchMouseEvent', {'type': 'mouseReleased', 'x': beside[0], 'y': beside[1], 'button': 'left', 'buttons': 0, 'clickCount': 1}, session=page.sid)
    got = await settle(page, "[SU.inspect().picks.length, SU.inspect().sel]", [0, -1])
    check('a press beside the board lets the picks go, and the cell', got, [0, -1])
    await press(page, cell(30))
    await need(page, "SU.inspect().sel === 30", 'cell 30 picked')

    # notes mode with the mouse: a click on the picked cell's note place toggles that note; a drag from it does not
    await key(page, 'n')
    await need(page, "SU.inspect().mode === 'notes'", 'notes mode')
    await press(page, cell(30), fx=0.83, fy=0.5)      # the note place of 6
    got = await settle(page, 'SU.inspect().game.notes[30]', 1 << 5)
    check('in notes mode a click on the picked cell\'s note place toggles that note', got, 1 << 5)
    a = await spot(page, cell(30), 0.83, 0.5)
    b2 = await spot(page, cell(32))
    await drag(page, [a, ((a[0] + b2[0]) / 2, a[1]), b2])
    got = await settle(page, "[SU.inspect().picks, SU.inspect().game.notes[30]]", [[30, 31, 32], 1 << 5])
    check('...and a drag that starts there picks the cells and leaves the note', got, [[30, 31, 32], 1 << 5])
    await key(page, 'Escape')
    await key(page, 'n')
    await need(page, "SU.inspect().mode === 'pen' && SU.inspect().picks.length === 0", 'pen mode, nothing picked')

    # a digit held: a drag places it, and picks nothing
    await key(page, 'Escape')
    await need(page, "SU.inspect().sel === -1", 'no cell picked')
    await press(page, '#su-pad .su-key[data-d="9"]')
    await need(page, "SU.inspect().lock === 9", 'the digit 9 held')
    await drag(page, await cells_at(page, [19, 20, 21]))
    got = await settle(page, "[SU.inspect().picks.length, SU.inspect().game.values[19]]", [0, '9'])
    check('with a digit held a drag picks nothing, and the press places it', got, [0, '9'])
    await key(page, 'Escape')

    # a right click on the board opens no menu of the browser's
    await page.ev("(window.__ctx = null, document.addEventListener('contextmenu', (e) => { window.__ctx = e.defaultPrevented; }), true)")
    before = await page.ev('[SU.inspect().sel, SU.inspect().picks]')
    await press(page, cell(44), button='right')
    check('a right click on the board opens no menu', await settle(page, 'window.__ctx', True), True)
    check('...and picks nothing', await page.ev('[SU.inspect().sel, SU.inspect().picks]'), before)

    # a finger
    await size(page, 390, 664, True)
    await load(page)
    await press_continue(page)
    await key(page, 'Escape')
    pts = await cells_at(page, [2, 11, 20, 29, 38])
    await drag(page, pts, touch=True)
    got = await settle(page, 'SU.inspect().picks', [2, 11, 20, 29, 38])
    check('a finger dragged down a column picks the cells it passes', got, [2, 11, 20, 29, 38])
    await tap(page, '#su-pad .su-key[data-d="1"]')
    got = await settle(page, '[2, 11, 20, 29, 38].map((i) => SU.inspect().game.notes[i] & 1)', [1, 1, 0, 1, 1])
    check('...and a key of the pad notes its digit in the empty ones', got, [1, 1, 0, 1, 1])
    check('the board leaves a two-finger zoom to the browser', await page.ev("getComputedStyle(document.querySelector('#su-board .su-board')).touchAction"), 'pinch-zoom')


async def press_continue(page):
    await need(page, "!document.getElementById('su-continue').hidden", 'the game to carry on')
    await press(page, '#su-continue .su-continue')
    await need(page, "SU.inspect().view === 'game'", 'the game')


async def part_menu(page):
    """The game menu by the keyboard."""
    await open_tab(page)
    await start(page, P1)
    await press(page, '#su-menubtn')
    await need(page, "!document.getElementById('su-menu').hidden", 'the menu')
    items = await page.ev("[...document.querySelectorAll('#su-menu .su-menu-item:not(:disabled)')].map((b) => b.dataset.act)")
    at = "document.activeElement.dataset.act"
    check('the menu opens on its first item', await settle(page, at, items[0]), items[0])
    await key(page, 'ArrowDown')
    check('Down goes to the next item that can be used', await settle(page, at, items[1]), items[1])
    await key(page, 'ArrowUp')
    await key(page, 'ArrowUp')
    check('Up from the first goes round to the last', await settle(page, at, items[-1]), items[-1])
    await key(page, 'ArrowDown')
    check('...and Down from the last to the first', await settle(page, at, items[0]), items[0])
    await key(page, 'End')
    check('End goes to the last', await settle(page, at, items[-1]), items[-1])
    await key(page, 'Home')
    check('Home to the first', await settle(page, at, items[0]), items[0])
    disabled = await page.ev("[...document.querySelectorAll('#su-menu .su-menu-item:disabled')].map((b) => b.dataset.act)")
    check('the keys pass over what cannot be used (Redo, the save point, with nothing to redo or go back to)', 'redo' in disabled and 'back' in disabled, True)
    await key(page, 'Escape')
    got = await settle(page, "[document.getElementById('su-menu').hidden, document.activeElement.id, document.getElementById('su-menubtn').getAttribute('aria-expanded')]",
                       [True, 'su-menubtn', 'false'])
    check('Esc closes it, and the keyboard is back on the button that opened it', got, [True, 'su-menubtn', 'false'])
    await key(page, 'Enter')
    await need(page, "!document.getElementById('su-menu').hidden", 'the menu again, by Enter')
    await key(page, 'ArrowDown')
    check('Down passes over Redo, which cannot be used', await settle(page, at, 'fillNotes'), 'fillNotes')
    await key(page, 'Enter')
    got = await settle(page, "[document.getElementById('su-menu').hidden, SU.inspect().game.notes.some((m) => m)]", [True, True])
    check('Enter on an item does what it says (Fill in notes)', got, [True, True])


async def part_full(page):
    """A full board that is not solved says so."""
    await open_tab(page)
    await start(page, P1)
    last = await page.ev('SU.test.fillButOne()')
    right = S1[last]
    wrong = next(d for d in '123456789' if d != right)
    await press(page, cell(last))
    await page.ev('(window.__toasts.length = 0, true)')
    await key(page, wrong)
    got = await settle(page, "window.__toasts.includes('The board is full, but something is not right.')", True)
    check('a wrong digit in the last cell: the page says the board is not right', got, True)
    check('...and the game goes on', (await state(page))['game']['done'], False)
    await key(page, 'Backspace')
    await key(page, right)
    await solved_card(page)
    check('the right digit then solves it', (await state(page))['game']['done'], True)
    check('...with no word that the board is not right', await page.ev("window.__toasts.filter((t) => /not right/.test(t)).length"), 1)


async def part_card(page):
    """The card at the end of a game: how the time stands, and the result shared."""
    await open_tab(page)
    await start(page, P1, level=3)
    await page.ev('SU.test.solveAll()')
    await solved_card(page)
    best = "[document.getElementById('su-solved-best').hidden, document.getElementById('su-solved-best').textContent, document.getElementById('su-solved-best').classList.contains('is-best')]"
    check('the first game of a level: the card says so', await page.ev(best), [False, 'Your first Medium puzzle solved.', False])
    h = await page.ev("SU.test.store().history")
    check('...and the game is in the history', [len(h), h[-1]['kind'], h[-1]['level'], h[-1]['secs'] >= 1, (h[-1].get('givens') or '').replace('.', '0')], [1, 'own', 3, True, P1])
    # shared by the device
    await press(page, '#su-solved-share')
    got = await settle(page, 'window.__shared.length', 1)
    sh = (await page.ev('window.__shared'))[-1]
    check('Share the result hands the device\'s sharing the words and the address',
          [got, bool(re.fullmatch(r'I solved Your puzzle in \d+:\d\d, with no hints\.', sh['text']))], [1, True])
    check('...the address opens the puzzle', sh['url'], f'{URL}#p={P1}')
    # copied where the device has no sharing
    await page.ev('(window.__shareOn = false, window.__toasts.length = 0, true)')
    await press(page, '#su-solved-share')
    got = await settle(page, "window.__clip.text && window.__clip.text.endsWith('#p=' + '%s')" % P1, True)
    check('...and with no sharing, copies the words and the address', got, True)
    check('...and says so', await settle(page, "window.__toasts.includes('The result is copied.')", True), True)
    await press(page, '#su-solved-home')

    # a best before it: 10:00 beaten
    st = blank_store(stats={'3': {'played': 0, 'solved': 1, 'time': 600000, 'best': 600000, 'clean': 1}})
    await seed(page, st)
    await start(page, P1, level=3)
    await page.ev('SU.test.solveAll()')
    await solved_card(page)
    check('a time under the level\'s best: a new best, the old one named', await page.ev(best), [False, 'A new best time for Medium! The best before was 10:00.', True])
    await press(page, '#su-solved-home')

    # no better than the best: the best and the average
    st = blank_store(stats={'3': {'played': 0, 'solved': 3, 'time': 3000, 'best': 500, 'clean': 3}})
    await seed(page, st)
    await start(page, P1, level=3)
    await need(page, 'SU.inspect().game.elapsed >= 1100', 'a second of play')
    await page.ev('SU.test.solveAll()')
    await solved_card(page)
    got = await page.ev(best)
    check('a slower time: the best and the average', [got[0], got[1].startswith('Your best for Medium: 0:00. Your average: 0:0'), got[2]], [False, True, False])
    await press(page, '#su-solved-home')

    # a library puzzle is shared by its number
    await load(page, URL + '#lib=2-5')
    await need(page, "SU.inspect().game && SU.inspect().game.id === 'lib:2:5'", 'Easy #5 from the address')
    await page.ev('SU.test.solveAll()')
    await solved_card(page)
    await press(page, '#su-solved-share')
    got = await settle(page, "window.__shared.length && window.__shared[window.__shared.length - 1].url", f'{URL}#lib=2-5')
    check('a library puzzle\'s result is shared with the address of its number', got, f'{URL}#lib=2-5')
    await press(page, '#su-solved-home')

    # shown solved: no time to judge, nothing to share
    await start(page, P1, level=3)
    n = len(await page.ev("SU.test.store().history"))
    await press(page, '#su-menubtn')
    await press(page, '#su-menu [data-act="solve"]')
    await answer(page, 'Yes')
    await solved_card(page)
    got = await page.ev("[document.getElementById('su-solved-best').hidden, document.getElementById('su-solved-share').hidden]")
    check('a game shown solved: no word on the time and no Share', got, [True, True])
    check('...and not in the history', len(await page.ev("SU.test.store().history")), n)


async def part_daily(page):
    """The daily puzzles of earlier days, and the streak that counts only the day's."""
    await open_tab(page)
    days = await page.ev("(() => { const R = SU_RECORD, t = R.dayKey(), y = R.addDays(t, -1); return { today: t, yesterday: y, first: R.DAILY_FIRST,"
                         " count: SU.test.lib() ? SU.test.lib().levels[2].count : 0 }; })()")
    today, yday = days['today'], days['yesterday']
    if yday < days['first']:
        check('there is an earlier day to try (the test needs a day after the first)', False)
        return
    await press(page, '#su-tile-daily')
    await need(page, "SU.inspect().view === 'daily' && document.querySelectorAll('.su-daily-card').length === 3", 'the daily view')
    got = await page.ev("[document.getElementById('su-daily-today').hidden, document.querySelector('.su-cal-step[data-step=\"1\"]').disabled,"
                        f" document.querySelector('.su-cal-day[data-day=\"{today}\"]').getAttribute('aria-current')]")
    check('the daily view opens on today: no way back to it, no later month, today marked', got, [True, True, 'date'])
    nxt = await page.ev(f"SU_RECORD.addDays('{today}', 1)")
    if nxt[:7] == today[:7]:
        check('a day to come is no button', await page.ev(f"document.querySelector('.su-cal-day[data-day=\"{nxt}\"]').tagName"), 'SPAN')
    ref = await page.ev(f"SU_RECORD.dailyRef('{today}', 'easy', SU.test.lib().levels[2].count)")
    await press(page, '.su-daily-card[data-tier="easy"]')
    await need(page, "SU.inspect().view === 'game'", 'today\'s easy puzzle')
    g = (await state(page))['game']
    check('today\'s easy card opens the library puzzle the day\'s rule names', [g['id'], g['kind'], g['date'], g['tier']], [f"lib:2:{ref['n']}", 'daily', today, 'easy'])
    await press(page, '#su-back')
    await need(page, "SU.inspect().view === 'daily'", 'back in the daily view')

    # yesterday
    if yday[:7] != today[:7]:
        await press(page, '.su-cal-step[data-step="-1"]')
        await need(page, f"!!document.querySelector('button.su-cal-day[data-day=\"{yday}\"]')", 'the month before')
    await press(page, f'button.su-cal-day[data-day="{yday}"]')
    await need(page, f"SU.inspect().dailyDay === '{yday}' && document.querySelectorAll('.su-daily-card').length === 3", 'yesterday\'s puzzles')
    got = await page.ev(f"[document.getElementById('su-daily-lead').textContent.startsWith('The puzzles of '), document.getElementById('su-daily-today').hidden,"
                        f" document.querySelector('.su-cal-day[data-day=\"{yday}\"]').getAttribute('aria-current'), document.activeElement.dataset.day]")
    check('a day pressed shows its puzzles, with the way back to today', got, [True, False, 'date', yday])
    ref = await page.ev(f"SU_RECORD.dailyRef('{yday}', 'easy', SU.test.lib().levels[2].count)")
    await press(page, '.su-daily-card[data-tier="easy"]')
    await need(page, f"SU.inspect().view === 'game' && SU.inspect().game.date === '{yday}'", 'yesterday\'s easy puzzle')
    g = (await state(page))['game']
    check('...its easy card opens that day\'s puzzle', [g['id'], g['kind'], g['tier']], [f"lib:2:{ref['n']}", 'daily', 'easy'])
    await page.ev('SU.test.solveAll()')
    await solved_card(page)
    st = await page.ev('SU.test.store()')
    check('solved today, it is kept as solved later, and not as solved on its day', [yday in st['daily'], (st['dailyLate'].get(yday) or {}).get('easy', 0) > 0], [False, True])
    check('...and the history says it was solved later', [st['history'][-1].get('late'), st['history'][-1].get('date'), st['history'][-1].get('tier')], [1, yday, 'easy'])
    await press(page, '#su-solved-next')
    await need(page, f"SU.inspect().view === 'daily' && SU.inspect().dailyDay === '{yday}' && !!document.querySelector('.su-daily-card[data-tier=\"easy\"].is-late')",
               'the daily view again, on yesterday')
    got = await page.ev(f"[document.querySelector('.su-daily-card[data-tier=\"easy\"] small').textContent.startsWith('Solved later in '),"
                        f" [...document.querySelectorAll('.su-cal-day[data-day=\"{yday}\"] .su-cal-marks i')].map((i) => i.className),"
                        " !document.querySelector('.su-cal-legend').hidden, document.querySelector('.su-cal-head small').textContent]")
    check('...its card says solved later, its day has a ring, the key to the marks shows, the streak is none',
          got, [True, ['is-late'], True, 'Daily streak: 0 · Best streak: 0'])

    # today, on its day
    await press(page, '#su-daily-today')
    await need(page, f"SU.inspect().dailyDay === '{today}'", 'today again')
    check('Back to today leaves the keyboard on today', await settle(page, 'document.activeElement.dataset.day', today), today)
    await press(page, '.su-daily-card[data-tier="easy"]')
    await need(page, f"SU.inspect().view === 'game' && SU.inspect().game.date === '{today}'", 'today\'s easy puzzle')
    await page.ev('SU.test.solveAll()')
    await solved_card(page)
    await press(page, '#su-solved-home')
    await need(page, "SU.inspect().view === 'home'", 'home')
    check('the home page\'s tile counts the streak', await page.ev("document.getElementById('su-daily-sub').textContent"), 'A 1-day streak')
    await press(page, '#su-tile-daily')
    await need(page, "SU.inspect().view === 'daily' && !!document.querySelector('.su-daily-card[data-tier=\"easy\"].is-done')", 'the daily view on today')
    got = await page.ev(f"[[...document.querySelectorAll('.su-cal-day[data-day=\"{today}\"] .su-cal-marks i')].map((i) => i.className),"
                        " document.querySelector('.su-cal-head small').textContent, SU.test.store().history.slice(-1)[0].late === undefined,"
                        " document.querySelector('.su-daily-card[data-tier=\"easy\"] small').textContent.startsWith('Solved in ')]")
    check('solved on its day: a dot, a streak of one, nothing late in the history, the card solved',
          got, [['is-day'], 'Daily streak: 1 · Best streak: 1', True, True])

    # the months: back to the first, no further
    first = days['first']
    for _ in range(24):
        if await page.ev("document.querySelector('.su-cal-step[data-step=\"-1\"]').disabled"):
            break
        before = await page.ev("document.querySelector('.su-cal-title').textContent")
        await press(page, '.su-cal-step[data-step="-1"]')
        await need(page, f"document.querySelector('.su-cal-title').textContent !== {json.dumps(before)}", 'the month before')
    got = await page.ev(f"[document.querySelector('.su-cal-step[data-step=\"-1\"]').disabled, !!document.querySelector('button.su-cal-day[data-day=\"{first}\"]'),"
                        f" [...document.querySelectorAll('.su-cal-day')].filter((d) => d.dataset.day < '{first}').every((d) => d.tagName === 'SPAN'),"
                        " document.activeElement.dataset.step]")
    check('the months go back to the first daily puzzle\'s: its day a button, the days before it none, no month before it,'
          ' the keyboard on the other arrow', got, [True, True, True, '1'])
    then = await page.ev(f"SU_RECORD.addMonths(SU_RECORD.monthOf('{first}'), 1)")
    await press(page, '.su-cal-step[data-step="1"]')
    got = await settle(page, "SU.inspect().calMonth", then)
    check('...and on again', got, then)
    if then == today[:7]:
        check('...to today\'s month, the keyboard then on the arrow back', await settle(page, 'document.activeElement.dataset.step', '-1'), '-1')

    # the home page's tile opens on today, whichever day was shown last
    if await page.ev(f"!!document.querySelector('button.su-cal-day[data-day=\"{yday}\"]')"):
        await press(page, f'button.su-cal-day[data-day="{yday}"]')
        await need(page, f"SU.inspect().dailyDay === '{yday}'", 'yesterday shown')
        for _ in range(12):
            was = await page.ev('SU.inspect().view')
            if was == 'home':
                break
            await press(page, '#su-back')
            await need(page, f"SU.inspect().view !== '{was}'", 'the view before')
        await press(page, '#su-tile-daily')
        got = await settle(page, "[SU.inspect().view, SU.inspect().dailyDay, SU.inspect().calMonth]", ['daily', today, None])
        check('the daily tile opens on today, whichever day was shown last', got, ['daily', today, None])


async def part_going(page):
    """The games in progress on the home page."""
    await open_tab(page)
    puzzles = library(2, 7, skip=20)
    for k, p in enumerate(puzzles[:6]):
        await start(page, p, level=2)
        i = p.index('.')
        await press(page, cell(i))
        sol = (await state(page))['game']['solution']
        await key(page, sol[i])
        await need(page, f"SU.inspect().game.values[{i}] === '{sol[i]}'", f'a digit in game {k + 1}')
        # the page keeps a game a moment after its last move; a player is never as quick as the test
        await need(page, f"(SU.test.store().games[SU.inspect().game.id] || {{}}).values === SU.inspect().game.values", f'game {k + 1} kept')
    await press(page, '#su-back')
    await need(page, "SU.inspect().view === 'home'", 'home')
    ids = [f'test:{p}' for p in puzzles[:6]]
    got = await page.ev("[!document.getElementById('su-continue').hidden, [...document.querySelectorAll('.su-going-open')].map((b) => b.dataset.id),"
                        " document.getElementById('su-going-more').hidden, document.getElementById('su-going-more').textContent]")
    check('home: the last game to carry on, the four before it in progress, the latest first, and a way to the fifth',
          got, [True, ids[4::-1][:4], False, 'Show all 5'])
    await press(page, '#su-going-more')
    got = await settle(page, "[...document.querySelectorAll('.su-going-open')].map((b) => b.dataset.id)", ids[4::-1])
    check('Show all lists the five', got, ids[4::-1])
    check('...the keyboard on the fifth', await settle(page, 'document.activeElement.dataset.id', ids[0]), ids[0])
    label = await page.ev(f"document.querySelector('.su-going-open[data-id=\"{ids[2]}\"] .su-going-text').textContent")
    check('a card names its game and how far it is done', bool(re.fullmatch(r'Your puzzle\d+ % done · \d+:\d\d', label)), True)
    label = await page.ev(f"document.querySelector('.su-going-open[data-id=\"{ids[2]}\"] + .su-going-away').getAttribute('aria-label')")
    check('...and its × says what it puts away', label, 'Put away Your puzzle')
    # put away: No, then the button
    await press(page, f'.su-going-open[data-id="{ids[2]}"] + .su-going-away')
    await answer(page, 'No')
    check('No keeps it', await page.ev(f"!!document.querySelector('.su-going-open[data-id=\"{ids[2]}\"]')"), True)
    await press(page, f'.su-going-open[data-id="{ids[2]}"] + .su-going-away')
    await answer(page, 'Put away')
    got = await settle(page, f"[!!document.querySelector('.su-going-open[data-id=\"{ids[2]}\"]'), '{ids[2]}' in SU.test.store().games]", [False, False])
    check('Put away takes it off the list and forgets it', got, [False, False])
    check('...the keyboard on a card still there', await settle(page, "!!document.activeElement.closest('.su-going-item')", True), True)
    # a card opens its game where it was left
    await press(page, f'.su-going-open[data-id="{ids[1]}"]')
    await need(page, f"SU.inspect().view === 'game' && SU.inspect().game.id === '{ids[1]}'", 'the second game')
    p = puzzles[1]
    i = p.index('.')
    check('a card opens its game with its digits', (await state(page))['game']['values'][i] != '.', True)
    # a game opened and left untouched is not listed, once another is on the board
    await start(page, puzzles[6], level=2)
    await press(page, '#su-back')
    await need(page, "SU.inspect().view === 'home'", 'home')
    await press(page, f'.su-going-open[data-id="{ids[3]}"]')
    await need(page, f"SU.inspect().view === 'game' && SU.inspect().game.id === '{ids[3]}'", 'the fourth game')
    await press(page, '#su-back')
    await need(page, "SU.inspect().view === 'home'", 'home')
    got = await page.ev("[[...document.querySelectorAll('.su-going-open')].map((b) => b.dataset.id), Object.keys(SU.test.store().games)]")
    check('a game left untouched is kept but not offered; the one played before it is',
          [f'test:{puzzles[6]}' in got[1], f'test:{puzzles[6]}' in got[0], ids[1] in got[0]], [True, False, True])


def history(n_hard=12, n_medium=14, now=None):
    now = now or int(time.time() * 1000)
    out = []
    lib = library(3, 2)
    left = {3: n_medium, 4: n_hard}
    for k in range(n_medium + n_hard):
        level = 3 if left[3] and (k % 2 == 0 or not left[4]) else 4
        left[level] -= 1
        secs = 300 + (k * 97) % 400 if level == 3 else 700 + (k * 131) % 900
        e = {'at': now - (60 - k) * 3600000, 'kind': 'lib', 'level': level, 'secs': secs, 'mistakes': k % 3, 'hints': k % 4 == 1 and 1 or 0, 'n': 100 + k}
        out.append(e)
    out.append({'at': now - 1000, 'kind': 'own', 'level': 3, 'secs': 345, 'mistakes': 0, 'hints': 0, 'givens': lib[0]})
    out.append({'at': now - 500, 'kind': 'daily', 'level': 4, 'secs': 999, 'mistakes': 0, 'hints': 2, 'n': 77, 'date': '2026-12-01', 'tier': 'hard', 'late': 1})
    return out


async def part_stats(page):
    """Statistics: the times of a level as columns, and every game solved as a list."""
    hist = history()
    await open_tab(page, store=blank_store(history=hist))
    await press(page, '#su-tile-stats')
    await need(page, "SU.inspect().view === 'stats' && SU.inspect().chartBars > 0", 'the chart')
    levels = await page.ev("[...document.querySelectorAll('#su-times-levels .su-seg-btn')].map((b) => [+b.dataset.level, b.getAttribute('aria-selected')])")
    check('a tab for each level with a game solved, the last game\'s level shown', levels, [[3, 'false'], [4, 'true']])
    hard = [e['secs'] for e in hist if e['level'] == 4][-30:]
    geo = await page.ev("""(() => { const svg = document.querySelector('#su-chart-svg svg');
      const base = +svg.querySelector('.su-chart-grid.is-base').getAttribute('y1');
      const bars = [...svg.querySelectorAll('.su-chart-bar')].map((b) => b.getBBox());
      const avg = +svg.querySelector('.su-chart-avg').getAttribute('y1');
      return { base, tops: bars.map((b) => b.y), widths: bars.map((b) => b.width), avg, best: svg.querySelector('.su-chart-best').textContent,
        avgWord: svg.querySelector('.su-chart-avgword').textContent, lead: document.getElementById('su-times-lead').textContent }; })()""")
    check('a column for each of the level\'s games', len(geo['tops']), len(hard))
    k = [(geo['base'] - top) / s for top, s in zip(geo['tops'], hard)]
    check('...each as tall as its time', max(k) / min(k) < 1.01, True)
    mean = sum(hard) / len(hard)
    check('...the average line at the average', abs((geo['base'] - geo['avg']) / mean / k[0] - 1) < 0.01, True)
    fmt = lambda s: f'{s // 60}:{s % 60:02d}'
    check('...the fastest named, the average written', [geo['best'], geo['avgWord']], [fmt(min(hard)), 'Average ' + fmt(int(mean))])
    check('...columns no wider than 24 px', max(geo['widths']) <= 24.01, True)
    check('the line over it says what it shows', geo['lead'], f'The last {len(hard)} Hard puzzles solved, the latest on the right.')
    # a pointer over the third column
    pos = await spot(page, '#su-chart-svg .su-chart-bar[data-k="2"]', 0.5, 0.9)
    await page.call('Input.dispatchMouseEvent', {'type': 'mouseMoved', 'x': pos[0], 'y': pos[1]}, session=page.sid)
    got = await settle(page, "[!document.getElementById('su-chart-tip').hidden, document.querySelector('#su-chart-tip b') && document.querySelector('#su-chart-tip b').textContent]",
                       [True, fmt(hard[2])])
    check('a pointer over a column tells its time', got, [True, fmt(hard[2])])
    inside = await page.ev("(() => { const t = document.getElementById('su-chart-tip').getBoundingClientRect(), c = document.getElementById('su-chart').getBoundingClientRect();"
                           " return t.left >= c.left - 0.5 && t.right <= c.right + 0.5 && t.top >= c.top - 0.5; })()")
    check('...in words over it, within the chart', inside, True)
    await page.call('Input.dispatchMouseEvent', {'type': 'mouseMoved', 'x': 5, 'y': 5}, session=page.sid)
    check('...which go when the pointer leaves', await settle(page, "document.getElementById('su-chart-tip').hidden", True), True)
    # the keyboard
    await page.ev("document.querySelector('#su-times-levels .su-seg-btn[data-level=\"4\"]').focus()")
    await key(page, 'Tab')
    got = await settle(page, "[document.activeElement.id, SU.inspect().chartAt]", ['su-chart', len(hard) - 1])
    check('Tab comes to the chart, on the latest game', got, ['su-chart', len(hard) - 1])
    await key(page, 'ArrowLeft')
    check('Left goes to the one before', await settle(page, 'SU.inspect().chartAt', len(hard) - 2), len(hard) - 2)
    await key(page, 'Home')
    got = await settle(page, "[SU.inspect().chartAt, document.querySelector('#su-chart-tip b').textContent]", [0, fmt(hard[0])])
    check('Home to the first, its time in words', got, [0, fmt(hard[0])])
    await key(page, 'End')
    check('End to the latest', await settle(page, 'SU.inspect().chartAt', len(hard) - 1), len(hard) - 1)
    await key(page, 'Escape')
    check('Esc puts the words away', await settle(page, "document.getElementById('su-chart-tip').hidden", True), True)
    label = await page.ev("document.getElementById('su-chart').getAttribute('aria-label')")
    check('the chart tells a screen reader what it shows', (label or '').startswith(f'Hard: {len(hard)} times, fastest {fmt(min(hard))}'), True)
    await press(page, '#su-times-levels .su-seg-btn[data-level="3"]')
    medium = [e['secs'] for e in hist if e['level'] == 3][-30:]
    got = await settle(page, 'SU.inspect().chartBars', len(medium))
    check('the Medium tab draws the Medium games', got, len(medium))

    # the list
    rows = "[...document.querySelectorAll('#su-games-list .su-game-row')]"
    got = await page.ev(f"{rows}.map((r) => r.querySelector('b').textContent).slice(0, 2)")
    check('the list starts with the latest game', got, ['Daily · 1 December', 'Your puzzle'])
    check('...twenty to begin with', await page.ev(f'{rows}.length'), 20)
    check('...a day\'s puzzle solved later says so, with its hints', '2 hints' in await page.ev(f"{rows}[0].textContent") and 'solved later' in await page.ev(f"{rows}[0].textContent"), True)
    await press(page, '#su-games-more')
    check('Show more lists the rest', await settle(page, f'{rows}.length', len(hist)), len(hist))
    check('...the keyboard on the first of them', await settle(page, f"{rows}.indexOf(document.activeElement)", 20), 20)
    check('...and there is no more to show', await page.ev("document.getElementById('su-games-more').hidden"), True)
    # played again
    await press(page, '#su-games-list li:nth-child(2) .su-game-row')
    got = await settle(page, "SU.inspect().game && SU.inspect().game.id", f"own:{hist[-2]['givens']}")
    check('a game of the list plays again: one typed in, by its clues', got, f"own:{hist[-2]['givens']}")
    await press(page, '#su-back')
    await need(page, "SU.inspect().view === 'stats'", 'statistics again')
    await press(page, '#su-games-list li:nth-child(3) .su-game-row')
    e = hist[-3]
    got = await settle(page, "SU.inspect().game && SU.inspect().game.id", f"lib:{e['level']}:{e['n']}")
    check('...a library puzzle, by its number', got, f"lib:{e['level']}:{e['n']}")
    await press(page, '#su-back')
    await need(page, "SU.inspect().view === 'stats'", 'statistics again')
    # reset
    await press(page, '#su-stats-reset')
    await answer(page, 'Yes')
    got = await settle(page, "[SU.test.store().history.length, document.getElementById('su-chart').hidden, document.getElementById('su-times-lead').textContent,"
                       " document.querySelectorAll('#su-games-list li').length, document.getElementById('su-games-lead').textContent]",
                       [0, True, 'Solve a puzzle and its time shows here, by level.', 0, 'No puzzle solved yet.'])
    check('Reset statistics forgets the games solved: no chart, no list', got, [0, True, 'Solve a puzzle and its time shows here, by level.', 0, 'No puzzle solved yet.'])


async def part_file(page):
    """Progress to a file, and back from one."""
    await open_tab(page)
    await start(page, P1, level=2)
    await press(page, cell(2))
    await key(page, '4')
    await need(page, "SU.inspect().game.values[2] === '4'", 'a digit placed')
    for e in history(2, 1):
        await page.ev(f'SU.test.record({json.dumps(e)})')
    n_hist = len(await page.ev('SU.test.store().history'))
    await press(page, '#su-menubtn')
    await press(page, '#su-menu [data-act="settings"]')
    await need(page, "document.getElementById('su-settings').open", 'the settings')
    await press(page, '#su-save-file')
    await need(page, "window.__saved.length === 1 && window.__saved[0].text !== null", 'the file saved')
    saved = (await page.ev('window.__saved'))[0]
    today = await page.ev('SU_RECORD.dayKey()')
    check('Save to a file: a file named by the day', saved['name'], f'sudoku-progress-{today}.json')
    f = json.loads(saved['text'])
    check('...of this page\'s kind and version, with the history and the game in progress',
          [f['kind'], f['version'], len(f['store']['history']), f['store']['current'], f'test:{P1}' in f['store']['games']],
          ['kvot-sudoku-progress', 1, n_hist, f'test:{P1}', True])
    await press(page, '#su-reset-all')
    await answer(page, 'Yes')
    await need(page, "SU.inspect().view === 'home' && SU.test.store().history.length === 0", 'everything forgotten')
    tmp = Path(tempfile.mkdtemp(prefix='su-file-'))

    async def choose(name, text):
        """Load from a file… pressed, and the browser's file chooser it opens answered with a file."""
        path = tmp / name
        path.write_text(text, encoding='utf-8')
        page.chooser = None
        await press(page, '#su-load-file')
        end = time.monotonic() + LIMIT
        while page.chooser is None and time.monotonic() < end:
            await asyncio.sleep(ASK)
        if page.chooser is None:
            raise RuntimeError('Load from a file opened no file chooser')
        node = await page.call('DOM.describeNode', {'backendNodeId': page.chooser}, session=page.sid)
        attrs = node['result']['node'].get('attributes', [])
        if dict(zip(attrs[::2], attrs[1::2])).get('id') != 'su-progress-file':
            raise RuntimeError(f'the file chooser is for another input ({attrs})')
        await page.call('DOM.setFileInputFiles', {'backendNodeId': page.chooser, 'files': [str(path)]}, session=page.sid)

    await page.call('DOM.getDocument', {'depth': 0}, session=page.sid)
    await page.ev('(window.__toasts.length = 0, true)')
    await press(page, '#su-setbtn')
    await need(page, "document.getElementById('su-settings').open", 'the settings')
    await choose('progress.json', saved['text'])
    await need(page, ASKED, 'the question before loading')
    check('...asks first, saying when the file was saved', (await page.ev("document.getElementById('su-ask-title').textContent")), 'Load this progress?')
    await answer(page, 'Cancel')
    check('Cancel leaves everything as it is', await page.ev('SU.test.store().history.length'), 0)
    await choose('progress2.json', saved['text'])
    await answer(page, 'Load')
    got = await settle(page, "[SU.test.store().history.length, SU.inspect().view, !document.getElementById('su-continue').hidden, document.getElementById('su-settings').open]",
                       [n_hist, 'home', True, False])
    check('Load: the history and the game in progress are back, on the home page', got, [n_hist, 'home', True, False])
    check('...and the page says so', await settle(page, "window.__toasts.includes('Progress loaded.')", True), True)
    back = await page.ev('SU.test.store().history')
    check('...the history entry for entry, a day\'s puzzle solved later still marked so',
          [back == f['store']['history'], any(e.get('late') == 1 for e in back)], [True, True])
    await press_continue(page)
    check('...the game with its digit', (await state(page))['game']['values'][2], '4')
    await press(page, '#su-back')
    await need(page, "SU.inspect().view === 'home'", 'home')
    await press(page, '#su-setbtn')
    await need(page, "document.getElementById('su-settings').open", 'the settings')
    # files that are not
    for name, text, word in [
        ('words.json', 'not a file of anything', 'That file is not a progress file of this page.'),
        ('other.json', json.dumps({'kind': 'something-else', 'store': {}}), 'That file is not a progress file of this page.'),
        ('later.json', json.dumps({'kind': 'kvot-sudoku-progress', 'version': 99, 'store': {}}), 'That file comes from a later version of this page. Reload the page, then load it again.'),
    ]:
        await page.ev('(window.__toasts.length = 0, true)')
        await choose(name, text)
        got = await settle(page, f"window.__toasts.includes({json.dumps(word)})", True)
        check(f'a file that will not do ({name}): said so, and nothing asked', [got, await page.ev(ASKED)], [True, False])
    hostile = ('{"kind":"kvot-sudoku-progress","version":1,"store":{"settings":{"__proto__":{"polluted":1},"lang":"sv","mistakes":5},'
               '"games":{"__proto__":{"givens":"' + P1 + '"},"constructor":{"givens":"' + P1 + '"}},"history":[{"at":1,"secs":5,"kind":"lib","level":"3","__proto__":{"x":1}}]}}')
    await choose('hostile.json', hostile)
    await answer(page, 'Load')
    got = await settle(page, "[({}).polluted, ({}).givens, ({}).x, Object.keys(SU.test.store().games).length, SU.inspect().settings.mistakes, document.documentElement.lang,"
                       " SU.test.store().history.length]", [None, None, None, 0, 'clash', 'sv', 1])
    check('a file that reaches for the objects\' prototype changes nothing but what it may: Swedish, the one entry', got, [None, None, None, 0, 'clash', 'sv', 1])
    for p in tmp.iterdir():
        p.unlink()
    tmp.rmdir()


def port_free(port):
    """Nothing listens on the port (connections of an earlier run waiting out TIME_WAIT do not count, as the servers
    started on it allow for them too)."""
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as s:
        s.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
        try:
            s.bind(('127.0.0.1', port))
            return True
        except OSError:
            return False


def serve(port):
    proc = subprocess.Popen([sys.executable, str(ROOT / 'resources' / 'tests' / 'serve.py'), str(port)], cwd=str(ROOT),
                            stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    end = time.monotonic() + 20
    while time.monotonic() < end:
        try:
            urllib.request.urlopen(f'http://127.0.0.1:{port}/sudoku/data/index.json', timeout=2).read(10)
            return proc
        except Exception:
            time.sleep(ASK)
    proc.terminate()
    raise RuntimeError(f'the server on port {port} never answered')


def stop(proc):
    if proc and proc.poll() is None:
        proc.terminate()
        try:
            proc.wait(10)
        except subprocess.TimeoutExpired:
            proc.kill()


async def silent_server(port):
    """A server that takes a connection and never answers: a network that hangs."""
    held = []

    async def take(reader, writer):
        held.append(writer)
        await asyncio.sleep(3600)
    srv = await asyncio.start_server(take, '127.0.0.1', port)
    return srv, held


async def clear_origin(page, origin):
    """What an origin keeps (the worker, its copies, the page's storage) forgotten: None, or the browser's error. The
    browser's own session answers this with an internal error; a page's session does it."""
    r = await page.call('Storage.clearDataForOrigin', {'origin': origin, 'storageTypes': 'all'}, session=page.sid)
    return r.get('error', {}).get('message')


KEPT = "Promise.all([caches.keys(), navigator.serviceWorker.getRegistrations().then((rs) => rs.length), localStorage.length])"


async def part_offline(page):
    """The page with no connection: its copy, the library kept, and puzzles made on the device."""
    if not port_free(OFFLINE):
        print(f'      (port {OFFLINE} is taken: the offline part is skipped; SU_OFFLINE_PORT names another)')
        check(f'the offline part had its port ({OFFLINE})', False)
        return
    origin = f'http://127.0.0.1:{OFFLINE}'
    url = f'{origin}/sudoku.html'
    proc = serve(OFFLINE)
    try:
        await open_tab(page)
        err = await clear_origin(page, origin)
        if err:
            raise RuntimeError(f'what the origin keeps could not be cleared: {err}')
        await page.call('Page.navigate', {'url': f'{origin}/sudoku/data/index.json'}, session=page.sid)
        await settle(page, 'document.readyState', 'complete')
        check('the origin of the offline part starts with nothing kept', await page.ev(KEPT), [[], 0, 0])
        await seed(page, None, url=url, origin=origin)
        await need(page, '!!navigator.serviceWorker.controller', 'the page in the worker\'s hands')
        await page.ev('SU.test.warm()')
        kept = await page.ev("caches.open('sudoku-v1').then(async (c) => { const k = (await c.keys()).map((r) => new URL(r.url).pathname); return k; })")
        want = ['/sudoku.html', '/sudoku/js/sudoku.js', '/sudoku/js/sudoku-worker.js', '/sudoku/data/index.json', '/sudoku/data/digits.json', '/sudoku/css/sudoku.css', '/resources/css/kvot.css']
        check('from the first visit the page keeps itself, its scripts, the worker, the index and the digit reader', [w for w in want if w not in kept], [])
        check('...one version of each file', len(kept) == len(set(kept)), True)
        await press(page, '#su-setbtn')
        await need(page, "/of 70 sets/.test(document.getElementById('su-offline-line').textContent)", 'the count of the library kept')
        check('Settings › Offline: how much of the library is kept', await page.ev("document.getElementById('su-offline-line').textContent"), '0 of 70 sets of 1,000 puzzles are kept here.')
        await press(page, '#su-settings [data-close]')
        # an earlier version of a file (the same address, another ?v=) is put out: by the worker as it keeps the new
        # one (a set of the library, which the page's warming never touches), and by the page as it warms the copy
        versions = ("caches.open('sudoku-v1').then(async (c) => (await c.keys()).map((r) => new URL(r.url))"
                    ".filter((u) => u.pathname.endsWith(%s)).map((u) => u.search))")
        await page.ev("caches.open('sudoku-v1').then((c) => Promise.all(['./sudoku/data/l3-00.txt?v=19990101', './sudoku/css/sudoku.css?v=19990101']"
                      ".map((u) => c.put(new URL(u, location.href).href, new Response('old'))))).then(() => true)")
        await page.ev("fetch('./sudoku/data/l3-00.txt?v=20261129').then((r) => r.text()).then(() => true)")
        got = await settle(page, versions % json.dumps('/l3-00.txt'), ['?v=20261129'])
        check('the worker puts out an earlier version of a file as it keeps the new one', got, ['?v=20261129'])
        css = await page.ev("[...document.querySelectorAll('link[rel=stylesheet]')].map((l) => new URL(l.href)).find((u) => u.pathname.endsWith('/sudoku.css')).search")
        await page.ev('SU.test.warm()')
        check('...and so does the page as it warms the copy', await page.ev(versions % json.dumps('/sudoku.css')), [css])

        # no network
        stop(proc)
        proc = None
        page.quiet = True
        await load(page, url)
        check('with no server the page comes up from its copy', await page.ev("SU.inspect().view"), 'home')
        await press(page, '.su-level[data-level="2"]')
        await need(page, "SU.inspect().view === 'game' && !!SU.inspect().game", 'a game of Easy', limit=max(LIMIT, 90))
        g = (await state(page))['game']
        check('a level whose puzzles are not kept: a puzzle made on the device', [g['kind'], g['level'], g['unique']], ['gen', 2, True])
        check('...and the page says why', await settle(page, "window.__toasts.includes('The library cannot be reached: here is a puzzle made on this device.')", True), True)
        await load(page, f'{origin}/sudoku')
        check('the page\'s short address comes up from the copy too', await page.ev("SU.inspect().view"), 'home')

        # the whole library kept
        proc = serve(OFFLINE)
        page.quiet = False
        await load(page, url)
        await press(page, '#su-setbtn')
        await need(page, "!!document.getElementById('su-offline-all') && !document.getElementById('su-offline-all').hidden", 'the button that keeps the library')
        await press(page, '#su-offline-all')
        await need(page, "!SU.inspect().offline.keeping && /whole library is kept/.test(document.getElementById('su-offline-line').textContent)", 'the library kept', limit=max(LIMIT, 120))
        check('Keep the whole library: all of it kept, and the button gone', [await page.ev("SU.test.libraryKept()"), await page.ev("document.getElementById('su-offline-all').hidden")],
              [{'n': 70, 'total': 70}, True])
        await press(page, '#su-settings [data-close]')
        stop(proc)
        proc = None
        page.quiet = True
        await load(page, url)
        await press(page, '.su-level[data-level="5"]')
        await need(page, "SU.inspect().view === 'game' && !!SU.inspect().game", 'a game of Expert')
        check('with the library kept, a level\'s next puzzle comes from it with no connection', (await state(page))['game']['id'], 'lib:5:1')

        # a network that answers nothing: the copy after six seconds
        srv, held = await silent_server(OFFLINE)
        try:
            await page.call('Page.navigate', {'url': 'about:blank'}, session=page.sid)
            await settle(page, 'location.href', 'about:blank')
            t0 = time.monotonic()
            # not waited for: were nothing to answer, the navigation itself would never end
            going = asyncio.create_task(page.call('Page.navigate', {'url': url}, session=page.sid))
            limit = max(LIMIT, 30)

            async def comes_up():
                await need(page, READY, 'the page from its copy while the network hangs', limit=limit)
                await going
            try:
                # while a navigation is held, the browser leaves the page's questions unanswered too: the step has a limit of its own
                await asyncio.wait_for(comes_up(), limit + 5)
            except asyncio.TimeoutError:
                raise RuntimeError(f'the page from its copy while the network hangs never came in {limit + 5:.0f} s') from None
            finally:
                going.cancel()
                await asyncio.gather(going, return_exceptions=True)
            took = time.monotonic() - t0
            print(f'      (the page came up in {took:.1f} s)')
            # six seconds for the page, and its other files at once after it (each waiting six more would be 12 s or more)
            check('a network that answers nothing: the copy in about six seconds', 5 <= took <= 11, True)
        finally:
            srv.close()
            for w in held:
                w.close()
    finally:
        stop(proc)
        page.quiet = False
        check('with no network, no error of the page\'s own either', page.muted, [])
        if page.sid:
            await page.call('Page.navigate', {'url': 'about:blank'}, session=page.sid)
            check('what the offline part kept is cleared after it', await clear_origin(page, origin), None)


SIZES = [('iPhone 390x664', 390, 664, True), ('iPhone on its side 844x340', 844, 340, True), ('iPhone SE 375x548', 375, 548, True),
         ('Android 360x560', 360, 560, True), ('iPad 820x1080', 820, 1080, True), ('iPad on its side 1180x760', 1180, 760, True),
         ('a window 1280x800', 1280, 800, False)]


def layout_store():
    games = {}
    now = int(time.time() * 1000)
    for k, p in enumerate(library(4, 5, skip=40)):
        gid = f'lib:4:{41 + k}'
        vals = list(p)
        games[gid] = {'id': gid, 'kind': 'lib', 'level': 4, 'n': 41 + k, 'givens': p, 'values': p.replace('.', '5', 1) if False else ''.join(vals),
                      'notes': ','.join(['0'] * 30 + ['3'] + ['0'] * 50), 'colours': '0' * 81, 'elapsed': 61000 * (k + 1), 'at': now - k * 1000}
    return blank_store(games=games, history=history(), daily={}, dailyLate={})


async def part_layout(page):
    """The additions at the sizes phones and tablets give the page: on the screen, and nothing sideways."""
    await open_tab(page)
    for name, w, h, touch in SIZES:
        await size(page, w, h, touch)
        await seed(page, layout_store())
        # what lies outside the window's width; 'nothing shown' where none of it is on the page at all
        fits = ("(() => { const sel = %s; const out = []; let seen = 0; for (const e of document.querySelectorAll(sel)) { const r = e.getBoundingClientRect();"
                " if (r.width) seen++; if (r.width && (r.left < -0.5 || r.right > innerWidth + 0.5)) out.push(e.className || e.id); }"
                " return seen ? out : 'nothing shown'; })()")
        side = "document.documentElement.scrollWidth <= innerWidth + 1 && [...document.querySelectorAll('.su-view:not([hidden])')].every((v) => v.scrollWidth <= v.clientWidth + 1)"
        check(f'{name}: home, the games in progress within the screen', await page.ev(fits % json.dumps('.su-going-item, .su-going-away, .su-going-more')), [])
        check(f'{name}: ...nothing sideways', await page.ev(side), True)
        await press(page, '#su-tile-daily')
        await need(page, "SU.inspect().view === 'daily' && document.querySelectorAll('.su-daily-card').length === 3", 'the daily view')
        check(f'{name}: the calendar within the screen', await page.ev(fits % json.dumps('.su-cal, .su-cal-day, .su-cal-step, #su-daily-today')), [])
        small = await page.ev("Math.min(...[...document.querySelectorAll('button.su-cal-day, .su-cal-step')].map((b) => Math.min(b.getBoundingClientRect().width, b.getBoundingClientRect().height)))")
        check(f'{name}: ...its days and arrows at least 36 px to press', small >= 36, True)
        check(f'{name}: ...nothing sideways', await page.ev(side), True)
        await press(page, '#su-back')
        await press(page, '#su-tile-stats')
        await need(page, "SU.inspect().view === 'stats' && SU.inspect().chartBars > 0", 'the chart')
        check(f'{name}: the chart and the games within the screen', await page.ev(fits % json.dumps('.su-chart, #su-chart-svg svg, .su-game-row, #su-times-levels')), [])
        await page.ev("document.getElementById('su-chart').focus()")
        for k in ('Home', 'End'):
            await key(page, k)
            await need(page, "!document.getElementById('su-chart-tip').hidden", 'the words of a column')
            check(f'{name}: the words of the {"first" if k == "Home" else "last"} column within the screen', await page.ev(fits % json.dumps('#su-chart-tip')), [])
        check(f'{name}: ...nothing sideways', await page.ev(side), True)
        await press(page, '#su-back')
        await press(page, '#su-setbtn')
        await need(page, "document.getElementById('su-settings').open", 'the settings')
        check(f'{name}: the settings\' new buttons within the screen', await page.ev(fits % json.dumps('#su-save-file, #su-load-file, #su-reset-all, #su-offline-all')), [])
        await press(page, '#su-settings [data-close]')
        await start(page, P1, level=3)
        await page.ev('SU.test.solveAll()')
        await solved_card(page)
        box = await page.ev("(() => { const r = document.getElementById('su-solved').getBoundingClientRect(); const s = document.getElementById('su-solved-share').getBoundingClientRect();"
                            " return [r.top >= -0.5 && r.bottom <= innerHeight + 0.5 && r.left >= -0.5 && r.right <= innerWidth + 0.5, s.height > 0]; })()")
        check(f'{name}: the card at the end of a game on the screen, Share on it', box, [True, True])
        await press(page, '#su-solved-home')


async def part_help(page):
    """The Help in both languages, and every word in both."""
    await open_tab(page)
    check('every word of the page in Swedish too', await page.ev('SU.test.wordsMissing()'), [])
    await press(page, '#su-helpbtn')
    await need(page, "document.getElementById('su-help').open", 'the Help')
    heads = await page.ev("[...document.querySelectorAll('#su-help-body h3')].map((h) => h.textContent)")
    text = await page.ev("document.getElementById('su-help-body').textContent")
    check('the Help has the daily puzzles and the statistics', ['Daily puzzles' in heads, 'Statistics' in heads], [True, True])
    check('...several cells at once, the games in progress, the file and the copy kept',
          ['Several cells at once' in text, 'games in progress' in text, 'Settings › Data' in text, 'Settings › Offline' in text], [True] * 4)
    check('...and the keys: Ctrl/⌘ and a click', 'Ctrl/⌘+click pick several cells' in text, True)
    await press(page, '#su-help [data-close]')
    await press(page, '#su-setbtn')
    await press(page, '#su-settings-body [data-set="lang"][data-value="sv"]')
    await need(page, "document.documentElement.lang === 'sv'", 'the page in Swedish')
    await press(page, '#su-settings [data-close]')
    await press(page, '#su-helpbtn')
    await need(page, "document.getElementById('su-help').open", 'the Help')
    heads = await page.ev("[...document.querySelectorAll('#su-help-body h3')].map((h) => h.textContent)")
    text = await page.ev("document.getElementById('su-help-body').textContent")
    check('in Swedish too', ['Dagens pussel' in heads, 'Statistik' in heads, 'Flera rutor på en gång' in text, 'Ctrl/⌘+klick välj flera rutor' in text], [True] * 4)


PARTS = {'board': part_board, 'menu': part_menu, 'full': part_full, 'card': part_card, 'daily': part_daily, 'going': part_going,
         'stats': part_stats, 'file': part_file, 'offline': part_offline, 'layout': part_layout, 'help': part_help}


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
        await page.call('Browser.setDownloadBehavior', {'behavior': 'deny'})
        for name in asked or list(PARTS):
            print(f'--- {name} ---', flush=True)
            before = (len(page.errors), len(page.console))
            try:
                await PARTS[name](page)
            except Exception as e:
                check(f'{name}: the part ran to its end', f'{type(e).__name__}: {e}', True)
            check(f'{name}: no error of the page\'s, and nothing on the console', [page.errors[before[0]:], page.console[before[1]:]], [[], []])
            await close_tab(page)
        check('no box of the browser\'s own was opened in any part', page.dialogs, 0)
    print(f'\n{checks - len(failures)} of {checks} checks passed')
    if failures:
        print('FAILED: ' + '; '.join(failures))
        sys.exit(1)


if __name__ == '__main__':
    asyncio.run(main())
