#!/usr/bin/env python3
"""sudoku.html in a real browser.

A game is played as a person would: by keys, by the mouse and by touch,
with notes, colours, undo and redo, hints in their four steps, the
solution path, the game menu, a save point, pausing, and solving to the
end. The library, the daily puzzles, the lessons and their practice, typing
a puzzle in, pasting one, reading one off a picture, the settings (Swedish
kept over a reload), printing and sharing are tried; and the page is laid
out at the sizes a phone and a tablet really give it (Safari's bars
taken off): every cell and every key on the screen, nothing scrolling
sideways.

Start a server on the repository root and headless Chrome, by default on
ports 8867 and 9367 (SU_HTTP_PORT and SU_CDP_PORT for others). Check the
ports first with lsof -nP -iTCP:<port> -sTCP:LISTEN, other sessions use
ports too.

    python3 resources/tests/serve.py 8867
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" \\
      --headless=new --remote-debugging-port=9367 --no-first-run \\
      --user-data-dir=/tmp/sutest --disable-gpu --mute-audio about:blank

    python3 sudoku/tests/test-ui.py
    python3 sudoku/tests/test-ui.py lessons layout

Seven parts, each from a first visit of its own: game (home, playing, the
library), lessons, create, picture, settings, layout, persistence. All of
them, or those named; with a server port of its own each (what the page
keeps is kept by the port) they can run side by side.

The picture part draws its own photo of a puzzle with
sudoku/scripts/train-sudoku-digits.py (Python with numpy and Pillow); it is
skipped, saying so, without them. With SU_SHOTS=<folder> it saves
screenshots. Exit status is 0 when every check passes.
"""
import asyncio
import base64
import json
import math
import os
import subprocess
import sys
import tempfile
import time
import urllib.request
from pathlib import Path

import websockets

HTTP = int(os.environ.get('SU_HTTP_PORT', '8867'))
CDP = int(os.environ.get('SU_CDP_PORT', '9367'))
ORIGIN = f'http://127.0.0.1:{HTTP}'
URL = f'{ORIGIN}/sudoku.html'
SHOTS = os.environ.get('SU_SHOTS')
ROOT = Path(__file__).resolve().parents[2]
LIMIT = float(os.environ.get('SU_WAIT', '60'))      # how long the page is asked for what is to come, in seconds

P1 = '530070000600195000098000060800060003400803001700020006060000280000419005000080079'
S1 = '534678912672195348198342567859761423426853791713924856961537284287419635345286179'

failures = []
checks = 0


def check(label, got, want=True):
    global checks
    checks += 1
    ok = got == want
    print(f'{"ok  " if ok else "FAIL"}  {label}' + ('' if ok else f': {got!r} (expected {want!r})'), flush=True)
    if not ok:
        failures.append(label)


class Page:
    def __init__(self, ws, tid):
        self.ws, self.tid, self.n, self.pending, self.errors = ws, tid, 0, {}, []
        self.pressed = None     # what was pressed last, where and when

    async def call(self, method, params=None):
        self.n += 1
        i = self.n
        fut = asyncio.get_event_loop().create_future()
        self.pending[i] = fut
        await self.ws.send(json.dumps({'id': i, 'method': method, 'params': params or {}}))
        r = await asyncio.wait_for(fut, max(LIMIT * 2, 120))
        if 'error' in r:
            raise RuntimeError(f"{method}: {r['error']}")
        return r.get('result', {})

    async def pump(self):
        try:
            async for raw in self.ws:
                r = json.loads(raw)
                m = r.get('method')
                if m == 'Runtime.exceptionThrown':
                    d = r['params']['exceptionDetails']
                    self.errors.append(str(d.get('exception', {}).get('description') or d.get('text', ''))[:300])
                elif m == 'Runtime.consoleAPICalled' and r['params']['type'] == 'error':
                    self.errors.append(' '.join(str(a.get('value', a.get('description', ''))) for a in r['params']['args'])[:300])
                if 'id' in r and r['id'] in self.pending and not self.pending[r['id']].done():
                    self.pending[r['id']].set_result(r)
        except websockets.exceptions.ConnectionClosed:
            pass

    async def js(self, expr):
        r = await self.call('Runtime.evaluate', {'expression': f'JSON.stringify({expr})', 'returnByValue': True, 'awaitPromise': True})
        if 'exceptionDetails' in r:
            raise RuntimeError(str(r['exceptionDetails'].get('exception', {}).get('description', r['exceptionDetails']))[:300])
        v = r.get('result', {}).get('value')
        return json.loads(v) if v is not None else None

    async def until(self, expr):
        end = time.monotonic() + LIMIT
        while time.monotonic() < end:
            try:
                if await self.js(expr):
                    return True
            except RuntimeError:
                pass
            await asyncio.sleep(0.05)
        return False

    async def state(self):
        return await self.js('SU.inspect()')

    async def device(self, w, h, touch=False, dpr=2):
        await self.call('Emulation.setDeviceMetricsOverride', {'width': w, 'height': h, 'deviceScaleFactor': dpr, 'mobile': touch})
        await self.call('Emulation.setTouchEmulationEnabled', {'enabled': touch, 'maxTouchPoints': 5 if touch else 1})

    async def go(self, url=URL):
        await self.call('Page.navigate', {'url': url})
        await self.until("document.readyState === 'complete' && typeof SU === 'object' && !!SU.inspect()")
        await asyncio.sleep(0.3)

    async def reload(self):
        await self.js('window.__beforeReload = true')
        await self.call('Page.reload', {'ignoreCache': True})
        await self.until("!window.__beforeReload && document.readyState === 'complete' && typeof SU === 'object'")
        await asyncio.sleep(0.3)

    async def shot(self, name):
        if not SHOTS:
            return
        os.makedirs(SHOTS, exist_ok=True)
        r = await self.call('Page.captureScreenshot', {'format': 'png'})
        with open(os.path.join(SHOTS, name + '.png'), 'wb') as f:
            f.write(base64.b64decode(r['data']))

    async def center(self, sel):
        return await self.js(f"(() => {{ const e = document.querySelector({json.dumps(sel)}); if (!e) return null; e.scrollIntoView({{block: 'center', inline: 'center'}}); const r = e.getBoundingClientRect(); return r.width ? [r.left + r.width / 2, r.top + r.height / 2] : null; }})()")

    async def as_a_hand(self, sel, at):
        # two things in one place are not pressed within half a second: the page takes that for a double tap
        last = self.pressed
        if last and last[0] != sel and math.dist(last[1], at) < 40:
            await asyncio.sleep(max(0, last[2] + 0.5 - time.monotonic()))

    async def click(self, sel):
        c = await self.center(sel)
        if not c:
            raise RuntimeError(f'nothing to click: {sel}')
        await self.as_a_hand(sel, c)
        # (down and up at once, and a finger too: what is held for half a second is a long press)
        await asyncio.gather(*[self.call('Input.dispatchMouseEvent', {'type': kind, 'x': c[0], 'y': c[1], 'button': 'left', 'clickCount': 1}) for kind in ('mousePressed', 'mouseReleased')])
        self.pressed = (sel, c, time.monotonic())
        await asyncio.sleep(0.08)

    async def tap(self, sel):
        c = await self.center(sel)
        if not c:
            raise RuntimeError(f'nothing to tap: {sel}')
        await self.as_a_hand(sel, c)
        await asyncio.gather(self.call('Input.dispatchTouchEvent', {'type': 'touchStart', 'touchPoints': [{'x': c[0], 'y': c[1]}]}),
                             self.call('Input.dispatchTouchEvent', {'type': 'touchEnd', 'touchPoints': []}))
        self.pressed = (sel, c, time.monotonic())
        await asyncio.sleep(0.12)

    async def key(self, key, code=None, mods=0, text=None):
        named = {'Enter': 13, 'Escape': 27, 'Backspace': 8, 'ArrowUp': 38, 'ArrowDown': 40, 'ArrowLeft': 37, 'ArrowRight': 39, ' ': 32, 'Delete': 46}
        code = code or (f'Digit{key}' if key.isdigit() else ('Space' if key == ' ' else (f'Key{key.upper()}' if len(key) == 1 else key)))
        kc = named.get(key, ord(key.upper()) if len(key) == 1 else 0)
        base = {'code': code, 'key': key, 'windowsVirtualKeyCode': kc, 'nativeVirtualKeyCode': kc, 'modifiers': mods}
        down = dict(base, type='keyDown')
        if text:
            down['text'] = text
        await self.call('Input.dispatchKeyEvent', down)
        await self.call('Input.dispatchKeyEvent', dict(base, type='keyUp'))
        await asyncio.sleep(0.05)


async def open_page():
    req = urllib.request.Request(f'http://127.0.0.1:{CDP}/json/new?about:blank', method='PUT')
    info = json.load(urllib.request.urlopen(req, timeout=10))
    ws = await websockets.connect(info['webSocketDebuggerUrl'], max_size=60_000_000)
    p = Page(ws, info['id'])
    asyncio.ensure_future(p.pump())
    await p.call('Page.enable')
    await p.call('Runtime.enable')
    await p.call('Network.enable')
    await p.call('Network.setCacheDisabled', {'cacheDisabled': True})
    # a tab behind another one is left without its touches unless it is taken for the one in view
    await p.call('Emulation.setFocusEmulationEnabled', {'enabled': True})
    return p


def close_page(p):
    try:
        urllib.request.urlopen(f'http://127.0.0.1:{CDP}/json/close/{p.tid}', timeout=5)
    except Exception:
        pass


async def fresh(p, w=1280, h=800, touch=False, theme='light'):
    """The page as on a first visit. Storage is cleared from a page of the
    same origin that runs no script: leaving sudoku.html saves its game
    (pagehide), which would write it back after a clear made there."""
    await p.device(w, h, touch)
    await p.call('Page.navigate', {'url': f'{ORIGIN}/sudoku/data/index.json'})
    await p.until("document.readyState === 'complete' && location.pathname.endsWith('index.json')")
    await p.js(f"(localStorage.removeItem('sudoku.v1'), localStorage.setItem('kvot-theme', '{theme}'), localStorage.removeItem('kvot.full.sudoku'), true)")
    await p.go()


async def cell_center(p, host, i):
    return await p.center(f'{host} .su-cell[data-cell="{i}"]')


async def click_cell(p, i, host='#su-board'):
    c = await cell_center(p, host, i)
    for kind in ('mousePressed', 'mouseReleased'):
        await p.call('Input.dispatchMouseEvent', {'type': kind, 'x': c[0], 'y': c[1], 'button': 'left', 'clickCount': 1})
    await asyncio.sleep(0.06)


# ── Sections ────────────────────────────────────────────────────────────────

async def home(p):
    print('\n# home')
    await fresh(p)
    check('seven levels', await p.js("document.querySelectorAll('#su-levels .su-level').length"), 7)
    check('six tiles', await p.js("document.querySelectorAll('.su-tiles .su-tile').length"), 6)
    check('no game to continue yet', await p.js("document.getElementById('su-continue').hidden"), True)
    check('the title is the page bar\'s', await p.js("document.getElementById('su-title').textContent"), 'Sudoku')
    await p.shot('home-desktop')


async def play(p):
    print('\n# playing by keys and mouse')
    await p.click('.su-level[data-level="2"]')
    check('a level opens its next library puzzle', await p.until("SU.inspect().view === 'game' && SU.inspect().game && SU.inspect().game.id === 'lib:2:1'"), True)
    g = (await p.state())['game']
    check('the puzzle has one solution', g['unique'], True)
    empty = [i for i, ch in enumerate(g['givens']) if ch == '.']
    a, b, c = empty[0], empty[1], empty[2]
    await click_cell(p, a)
    check('a click picks the cell', (await p.state())['sel'], a)
    await p.key(g['solution'][a])
    s = await p.state()
    check('a digit key fills it', s['game']['values'][a], g['solution'][a])
    check('one move to undo', s['game']['undo'], 1)
    await click_cell(p, b)
    await p.key('n')
    check('N turns notes on', (await p.state())['mode'], 'notes')
    await p.key('3')
    await p.key('7')
    check('digits in notes mode are notes', (await p.state())['game']['notes'][b], (1 << 2) | (1 << 6))
    await p.key('n')
    await p.key('5', mods=8)
    check('Shift+digit toggles a note in pen mode', (await p.state())['game']['notes'][b], (1 << 2) | (1 << 6) | (1 << 4))
    await p.key('Backspace')
    check('Backspace clears the notes', (await p.state())['game']['notes'][b], 0)
    await p.key('z', mods=2)
    check('Ctrl+Z brings them back', (await p.state())['game']['notes'][b], (1 << 2) | (1 << 6) | (1 << 4))
    await p.key('z', mods=2 | 8)
    check('Ctrl+Shift+Z takes them again', (await p.state())['game']['notes'][b], 0)
    await p.click('#su-undo')
    check('the Undo button undoes too', (await p.state())['game']['notes'][b], (1 << 2) | (1 << 6) | (1 << 4))
    await p.click('#su-redo')
    check('and Redo redoes', (await p.state())['game']['notes'][b], 0)
    # arrows
    await click_cell(p, 40)
    await p.key('ArrowRight')
    await p.key('ArrowDown')
    check('arrows move the cell', (await p.state())['sel'], 50)
    # the pad: digit first
    await p.key('Escape')
    check('Esc lets go of the cell', (await p.state())['sel'], -1)
    d = g['solution'][c]
    await p.click(f'#su-pad .su-key[data-d="{d}"]')
    check('a digit with no cell picked is held', (await p.state())['lock'], int(d))
    lit = await p.js("document.querySelectorAll('#su-board .su-cell.is-same').length")
    check('every placed copy of it lights up', lit >= 1, True)
    await click_cell(p, c)
    check('a cell then takes the held digit', (await p.state())['game']['values'][c], d)
    await p.click(f'#su-pad .su-key[data-d="{d}"]')
    check('the same key lets go of it', (await p.state())['lock'], 0)
    # mistakes and clashes
    vals = (await p.state())['game']['values']
    e = vals.index('.')
    wrong = next(x for x in '123456789' if x != g['solution'][e])
    await click_cell(p, e)
    await p.key(wrong)
    s = await p.state()
    check('a wrong digit counts as a mistake', s['game']['mistakes'], 1)
    shown = await p.js(f"document.querySelector('#su-board .su-cell[data-cell=\"{e}\"]').classList.contains('is-wrong')")
    check('...is not marked while mistakes show as clashes only', shown, False)
    await p.click('#su-menubtn')
    await p.click('#su-menu [data-act="check"]')
    check('Check the board marks it', await p.js(f"document.querySelector('#su-board .su-cell[data-cell=\"{e}\"]').classList.contains('is-wrong')"), True)
    check('...and says one is wrong', 'wrong' in (await p.js("document.getElementById('su-hint-title').textContent")).lower(), True)
    print('\n# hints')
    await p.key('h')
    s = await p.state()
    check('a hint first points out the wrong digit', s['hint'] and s['hint']['t'], 'mistake')
    await p.key('h')
    await p.key('h')
    await p.key('h')
    check('...in four steps', (await p.state())['hint']['level'], 4)
    await p.key('Enter')
    check('Enter does it: the wrong digit goes', (await p.state())['game']['values'][e], '.')
    await p.key('h')
    s = await p.state()
    check('the next hint is a technique', s['hint']['t'] in ('hiddenSingleBox', 'hiddenSingleLine', 'fullHouse', 'nakedSingle'), True)
    title = await p.js("document.getElementById('su-hint-title').textContent")
    check('...named in the hint', bool(title), True)
    lv1 = await p.js("document.getElementById('su-hint-text').textContent")
    await p.click('#su-hint-more')
    lv2 = await p.js("document.getElementById('su-hint-text').textContent")
    check('Show more says more', lv1 != lv2, True)
    tinted = await p.js("document.querySelectorAll('#su-board .su-cell.h-unit').length")
    check('step 2 tints where to look', tinted >= 9, True)
    await p.click('#su-hint-more')
    await p.click('#su-hint-more')
    check('step 4 shows the digit', await p.js("document.querySelectorAll('#su-board .su-cell.h-place').length"), 1)
    target = s['hint']['place'][0]
    await p.click('#su-hint-apply')
    check('Do it places it', (await p.state())['game']['values'][target[0]], str(target[1]))
    check('hints are counted', (await p.state())['game']['hints'] >= 1, True)
    await p.shot('game-desktop')
    print('\n# notes, colours, analysis')
    await p.click('#su-fillnotes')
    s = await p.state()
    check('Fill in notes writes every candidate', sum(1 for i, ch in enumerate(s['game']['values']) if ch == '.' and s['game']['notes'][i]) == s['game']['values'].count('.'), True)
    await click_cell(p, s['game']['values'].index('.'))
    await p.click('#su-colour')
    check('Colour mode shows the swatches', await p.js("!document.getElementById('su-colours').hidden"), True)
    await p.click('#su-colours .su-swatch[data-k="3"]')
    sel = (await p.state())['sel']
    check('a swatch paints the cell', (await p.state())['game']['colours'][sel], '3')
    await p.click('#su-colour')
    await p.click('#su-analysis')
    check('the solution path lists the steps', await p.until("document.querySelectorAll('#su-steps .su-step').length > 5"), True)
    await p.click('#su-steps .su-step[data-k="0"]')
    check('a step shows on the board', (await p.state())['preview'] is not None, True)
    await p.click('.su-seg-btn[data-tab="all"]')
    check('All steps here lists more than one', await p.until("document.querySelectorAll('#su-steps .su-step').length > 1"), True)
    await p.click('#su-analysis-close')
    check('closing it returns to the game', (await p.state())['preview'], None)
    print('\n# the menu, a save point, pausing')
    s = await p.state()
    await p.click('#su-menubtn')
    await p.click('#su-menu [data-act="save"]')
    check('a save point is set', (await p.state())['game']['save'], True)
    before = (await p.state())['game']['values']
    e2 = before.index('.')
    await click_cell(p, e2)
    await p.key(s['game']['solution'][e2])
    await p.click('#su-menubtn')
    await p.click('#su-menu [data-act="back"]')
    check('back at the save point', (await p.state())['game']['values'], before)
    await click_cell(p, e2)
    await p.click('#su-menubtn')
    await p.click('#su-menu [data-act="reveal"]')
    check('Reveal this cell fills it from the solution', (await p.state())['game']['values'][e2], s['game']['solution'][e2])
    await p.click('#su-timer')
    check('the timer pauses the game', (await p.state())['paused'], True)
    check('...and covers the board', await p.js("!document.getElementById('su-paused').hidden"), True)
    t0 = (await p.state())['game']['elapsed']
    await asyncio.sleep(1.2)
    check('...and the time stands still', abs((await p.state())['game']['elapsed'] - t0) < 50, True)
    await p.click('#su-resume')
    check('Resume goes on', (await p.state())['paused'], False)
    print('\n# solving')
    await p.js('SU.test.solveAll()')
    check('a full, right board is solved', await p.until("document.getElementById('su-solved').open"), True)
    st = await p.js('SU.test.store()')
    check('the level counts one solved', (st['stats'].get('2') or {}).get('solved'), 1)
    await p.click('#su-solved-next')
    check('Next puzzle opens the next unplayed one', await p.until("SU.inspect().game && SU.inspect().game.id === 'lib:2:2'"), True)


async def library(p):
    print('\n# library and daily puzzles')
    await p.click('#su-back')
    await p.until("SU.inspect().view === 'home'")
    check('the home shows the game to carry on', await p.js("!document.getElementById('su-continue').hidden"), True)
    await p.click('#su-tile-library')
    await p.until("document.querySelectorAll('#su-lib-grid .su-libcell').length === 100")
    check('a page of 100 numbers', await p.js("document.querySelectorAll('#su-lib-grid .su-libcell').length"), 100)
    await p.click('#su-lib-levels .su-seg-btn[data-level="2"]')
    check('Easy #1 is marked solved', await p.js("document.querySelector('#su-lib-grid .su-libcell[data-n=\"1\"]').classList.contains('is-solved')"), True)
    await p.click('#su-lib-nextpage')
    check('the next page starts at 101', await p.js("document.querySelector('#su-lib-grid .su-libcell').dataset.n"), '101')
    await p.click('#su-lib-levels .su-seg-btn[data-level="6"]')
    await p.click('#su-lib-grid .su-libcell[data-n="42"]')
    check('a number opens its puzzle', await p.until("SU.inspect().game && SU.inspect().game.id === 'lib:6:42'"), True)
    check('...at its level', (await p.state())['game']['level'], 6)
    await p.click('#su-back')
    await p.until("SU.inspect().view === 'library'")
    await p.click('#su-back')
    await p.until("SU.inspect().view === 'home'")
    await p.click('#su-tile-daily')
    check('three daily puzzles', await p.until("document.querySelectorAll('.su-daily-card svg').length === 3"), True)
    check('a calendar of the month', await p.js("document.querySelectorAll('.su-cal-day').length >= 28"), True)
    await p.click('.su-daily-card')
    check('a daily card opens its puzzle', await p.until("SU.inspect().game && SU.inspect().game.kind === 'daily'"), True)
    await p.js('SU.test.solveAll()')
    await p.until("document.getElementById('su-solved').open")
    st = await p.js('SU.test.store()')
    check('the day is marked', len(st['daily']) == 1, True)
    await p.click('#su-solved-home')


async def lessons(p):
    print('\n# lessons and practice')
    await fresh(p)
    await p.click('#su-tile-train')
    check('27 lessons', await p.js("document.querySelectorAll('.su-lessoncard:not(.is-mixed)').length"), 27)
    await p.click('.su-lessoncard[data-lesson="xWing"]')
    check('the X-Wing lesson shows an X-Wing', await p.until("SU.inspect().lesson && SU.inspect().lesson.step === 'xWing'"), True)
    await p.click('#su-lesson-step')
    await p.click('#su-lesson-step')
    check('Show the pattern draws its cells', await p.js("document.querySelectorAll('#su-lesson-boardhost .su-cell.h-cell').length >= 4"), True)
    await p.click('#su-lesson-step')
    check('...and then what goes', await p.js("document.querySelectorAll('#su-lesson-boardhost .su-m.n-elim').length >= 1"), True)
    await p.shot('lesson-desktop')
    await p.click('#su-lesson-practise')
    check('Practise serves a position', await p.until("!!SU.inspect().practice"), True)
    ans = await p.js('SU.test.practiceAnswer()')
    elim = ans[0]['elim']
    # a wrong removal first: a candidate the X-Wing does not remove
    st = await p.state()
    await p.click('#su-practice-check')
    check('Check with nothing removed asks for something', 'first' in (await p.js("document.getElementById('su-practice-say').textContent")), True)
    for i, d in elim:
        await click_cell(p, i, '#su-lesson-boardhost')
        await p.click(f'#su-practice-pad .su-key[data-d="{d}"]')
    await p.click('#su-practice-check')
    check('the right removals are an X-Wing found', (await p.state())['practice']['solved'], True)
    check('...and say so', 'X-Wing' in (await p.js("document.getElementById('su-practice-say').textContent")), True)
    await p.click('#su-practice-next')
    check('Next position serves another', await p.until("SU.inspect().practice && !SU.inspect().practice.solved"), True)
    await p.click('#su-practice-show')
    check('Show the answer draws it', await p.js("document.querySelectorAll('#su-lesson-boardhost .su-m.n-elim').length >= 1"), True)
    st = await p.js('SU.test.store()')
    check('the practice is kept', st['training'].get('xWing', {}).get('done'), 1)
    for _ in range(3):
        await p.click('#su-back')
        await asyncio.sleep(0.25)
    await p.until("SU.inspect().view === 'home'")


async def create(p):
    print('\n# typing a puzzle in, pasting one')
    await fresh(p)
    await p.click('#su-tile-create')
    for ch in P1:
        await p.key(ch, code=f'Digit{ch}')
    check('a typed puzzle is checked', await p.until("SU.inspect().create.result && SU.inspect().create.result.level === 2"), True)
    check('...one solution, and its level', 'one solution' in (await p.js("document.getElementById('su-create-say').textContent")).lower(), True)
    await p.click('#su-create-play')
    check('Play starts it', await p.until("SU.inspect().view === 'game' && SU.inspect().game.kind === 'own'"), True)
    await p.click('#su-back')
    await p.until("SU.inspect().view === 'create'")
    await p.click('#su-create-clear')
    for ch in P1[:30]:
        await p.key(ch, code=f'Digit{ch}')
    await asyncio.sleep(0.3)
    check('too few digits says so', 'digits so far' in (await p.js("document.getElementById('su-create-say').textContent")), True)
    await p.click('#su-back')
    await p.until("SU.inspect().view === 'home'")
    await p.click('#su-tile-import')
    await p.click('#su-paste-text')
    # (another puzzle than the ones before: one in progress carries on as what it was)
    other = ''.join('.' if ch == '0' else str(int(ch) % 9 + 1) for ch in P1)
    await p.js(f"(document.getElementById('su-ask-input').value = {json.dumps(other)}, true)")
    await p.click('#su-ask-foot .su-btn-go')
    check('pasted text opens as a puzzle of the player\'s own', [await p.until(f"SU.inspect().game && SU.inspect().game.givens === '{other}'"), await p.js('SU.inspect().game.kind')], [True, 'own'])
    await p.click('#su-back')
    await p.until("SU.inspect().view !== 'game'")


async def picture(p):
    print('\n# a puzzle from a picture')
    model = ROOT / 'sudoku/data/digits.json'
    try:
        import numpy  # noqa: F401
        import PIL  # noqa: F401
    except ImportError:
        print('skipped: no numpy/Pillow to draw the picture with')
        return
    if not model.exists():
        print('skipped: no digit reader (sudoku/data/digits.json)')
        return
    tmp = Path(tempfile.mkdtemp(prefix='su-pic-'))
    # a real puzzle, as a phone's camera sees it
    subprocess.run([sys.executable, str(ROOT / 'sudoku/scripts/train-sudoku-digits.py'), 'render', '--out', str(tmp), '--n', '1', '--seed', '20261129',
                    '--style', 'camera', '--puzzle', P1], check=True, stdout=subprocess.DEVNULL)
    from PIL import Image
    truth = json.loads((tmp / '00000.json').read_text())
    png = tmp / '00000.png'
    Image.open(tmp / '00000.pgm').save(png)
    await fresh(p)
    await p.click('#su-tile-import')
    await p.call('Page.setInterceptFileChooserDialog', {'enabled': False})
    doc = await p.call('DOM.getDocument')
    node = await p.call('DOM.querySelector', {'nodeId': doc['root']['nodeId'], 'selector': '#su-file-pick'})
    await p.call('DOM.setFileInputFiles', {'nodeId': node['nodeId'], 'files': [str(png)]})
    ok = await p.until("SU.inspect().review && SU.inspect().review.digits")
    check('a chosen picture is read', ok, True)
    if ok:
        got = (await p.state())['review']['digits']
        want = ''.join(str(d) if d else '.' for d in truth['digits'])
        right = sum(1 for a, b in zip(got, want) if a == b)
        check('...cell by cell as drawn, nothing added in an empty cell (at least 80 of 81)', right >= 80 and all(not (w == '.' and g != '.') for g, w in zip(got, want)), True)
        print(f'      read {right}/81 cells right')
        if right == 81:
            check('...and ready to play', await p.js("!document.getElementById('su-review-play').disabled"), True)
    # a reading with a speck taken for a digit: the doubtful digit comes out, shown small
    await p.js(f"SU.test.review('{P1}')")
    planted = P1[:2] + '5' + P1[3:]
    tidied = await p.js(f"SU.test.tidy('{planted}', Array.from({{length: 81}}, (_, i) => i === 2 ? 0.5 : 0.99))")
    check('a digit that is not there comes out of a reading', tidied['digits'] == P1.replace('0', '.') and tidied['removed'] == [[2, 5]], True)
    await p.shot('picture-review')


async def settings(p):
    print('\n# settings and language')
    await fresh(p)
    await p.click('#su-setbtn')
    check('Settings open', await p.js("document.getElementById('su-settings').open"), True)
    await p.click('#su-settings-body .su-seg-btn[data-value="sv"]')
    check('Svenska turns the page Swedish', await p.js("document.querySelector('#su-hintbtn span').textContent"), 'Ledtråd')
    check('...and the html says so', await p.js("document.documentElement.lang"), 'sv')
    await p.click('#su-settings-body .su-seg-btn[data-value="show"]')
    await p.click('#su-settings [data-close]')
    await p.reload()
    check('Swedish is kept over a reload', await p.js("document.querySelector('#su-tile-library b').textContent"), 'Bibliotek')
    check('...and the mistakes setting', (await p.state())['settings']['mistakes'], 'show')
    await p.js(f"SU.test.start('{P1}', {{level: 2}})")
    await click_cell(p, 2)
    await p.key('1')
    check('mistakes shown at once are marked at once', await p.js("document.querySelector('#su-board .su-cell[data-cell=\"2\"]').classList.contains('is-wrong')"), True)
    await p.click('#su-menubtn')
    await p.click('#su-menu [data-act="settings"]')
    await p.click('#su-settings-body .su-seg-btn[data-value="en"]')
    await p.click('#su-settings [data-close]')
    print('\n# printing and sharing')
    await p.js("(window.__printed = 0, window.print = () => { window.__printed++; }, true)")
    await p.click('#su-menubtn')
    await p.click('#su-menu [data-act="print"]')
    await p.click('#su-print-go')
    check('Print the puzzle prints one board', await p.until("window.__printed === 1") and await p.js("document.querySelectorAll('#su-printout figure').length"), 1)
    await p.js("(window.__copied = null, Object.defineProperty(navigator, 'clipboard', {value: {writeText: async (t) => { window.__copied = t; }}, configurable: true}), Object.defineProperty(navigator, 'share', {value: undefined, configurable: true}), true)")
    await p.click('#su-menubtn')
    await p.click('#su-menu [data-act="share"]')
    await p.click('#su-share-copy')
    await p.until("!!window.__copied")
    check('Share › Copy the link copies a link with the puzzle', (await p.js("window.__copied || ''")).endswith('#p=' + P1), True)
    await p.go(f'{URL}#p={P1}')
    check('...and the link opens it', await p.until(f"SU.inspect().game && SU.inspect().game.givens === '{P1.replace('0', '.')}'"), True)


async def layout(p):
    print('\n# layouts at the sizes a page really gets')
    sizes = [('iPhone 13 upright', 390, 664, True), ('iPhone 13 on its side', 844, 340, True), ('iPhone SE upright', 375, 548, True),
             ('small Android', 360, 560, True), ('iPad upright', 820, 1080, True), ('iPad on its side', 1180, 760, True), ('laptop', 1280, 720, False)]
    for name, w, h, touch in sizes:
        await fresh(p, w, h, touch, theme='dark' if 'side' in name else 'light')
        sideways = await p.js("document.documentElement.scrollWidth > window.innerWidth + 1")
        check(f'{name}: home does not scroll sideways', sideways, False)
        await p.js(f"SU.test.start('{P1}', {{level: 2}})")
        await asyncio.sleep(0.4)
        box = await p.js("""(() => {
          const r = (s) => { const b = document.querySelector(s).getBoundingClientRect(); return [b.left, b.top, b.right, b.bottom]; };
          const keys = [...document.querySelectorAll('#su-pad .su-key')].map((k) => { const b = k.getBoundingClientRect(); return [b.left, b.top, b.right, b.bottom]; });
          return { board: r('#su-board .su-board'), keys, w: innerWidth, h: innerHeight, cell: document.querySelector('#su-board .su-cell').getBoundingClientRect().width };
        })()""")
        bx = box['board']
        inside = lambda r: r[0] >= -0.5 and r[1] >= -0.5 and r[2] <= box['w'] + 0.5 and r[3] <= box['h'] + 0.5
        check(f'{name}: the whole board on the screen', inside(bx), True)
        check(f'{name}: every key on the screen', all(inside(k) for k in box['keys']), True)
        check(f'{name}: cells at least 30 px', box['cell'] >= 30, True)
        overlap = any(not (k[2] <= bx[0] or k[0] >= bx[2] or k[3] <= bx[1] or k[1] >= bx[3]) for k in box['keys'])
        check(f'{name}: keys clear of the board', overlap, False)
        check(f'{name}: nothing scrolls sideways', await p.js("document.documentElement.scrollWidth > window.innerWidth + 1"), False)
        if touch:
            empty = P1.index('0')
            await p.tap(f'#su-board .su-cell[data-cell="{empty}"]')
            await p.tap(f'#su-pad .su-key[data-d="{S1[empty]}"]')
            # (a tap's click comes a moment after the finger is lifted)
            await p.until(f"SU.inspect().game.values[{empty}] !== '.'")
            check(f'{name}: a tap on a cell and a key fills it', (await p.state())['game']['values'][empty], S1[empty])
            await p.tap('#su-hintbtn')
            shown = await p.until("document.getElementById('su-hint').getBoundingClientRect().width > 0")
            hb = await p.js("(() => { const b = document.getElementById('su-hint').getBoundingClientRect(); return [b.left, b.top, b.right, b.bottom]; })()")
            check(f'{name}: the hint card on the screen', shown and inside(hb), True)
        await p.shot('layout-' + name.replace(' ', '-'))
    await p.device(1280, 800, False)


async def persistence(p):
    print('\n# carrying on later')
    await fresh(p)
    await p.js(f"SU.test.start('{P1}', {{level: 2}})")
    await click_cell(p, 2)
    await p.key('4')
    await p.reload()
    check('the page loaded again shows the game', await p.until("SU.inspect().view === 'game'"), True)
    s = await p.state()
    check('...with the digit placed', s['game']['values'][2], '4')
    check('...and its undo kept', s['game']['undo'] >= 1, True)
    await p.call('Page.navigate', {'url': 'about:blank'})
    await p.until("location.href === 'about:blank' && document.readyState === 'complete'")
    await p.go()
    check('opened anew it shows home, with the game to carry on', await p.js("[SU.inspect().view, document.getElementById('su-continue').hidden]"), ['home', False])
    await p.click('#su-continue .su-continue')
    s = await p.state()
    check('...which opens where it was left', [s['view'], s['game']['values'][2], s['game']['undo'] >= 1], ['game', '4', True])


# The game part is three: the library shows what has been played before it.
PARTS = {'game': (home, play, library), 'lessons': (lessons,), 'create': (create,), 'picture': (picture,), 'settings': (settings,), 'layout': (layout,),
         'persistence': (persistence,)}


async def main():
    asked = sys.argv[1:]
    unknown = [a for a in asked if a not in PARTS]
    if unknown:
        print(f'No such part: {", ".join(unknown)}. The parts are: {", ".join(PARTS)}.')
        sys.exit(2)
    p = await open_page()
    try:
        for part in [f for name in asked or PARTS for f in PARTS[name]]:
            try:
                await part(p)
            except Exception as e:
                check(f'{part.__name__} ran to its end', repr(e), 'no error')
        check('no errors in the page', p.errors, [])
    finally:
        close_page(p)
    print(f'\n{checks - len(failures)}/{checks} checks passed')
    sys.exit(1 if failures else 0)


asyncio.run(main())
