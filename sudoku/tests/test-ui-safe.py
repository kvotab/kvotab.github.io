#!/usr/bin/env python3
"""sudoku.html in a real browser when something round it fails, and what the
page then does about what has been done in it: a browser that keeps nothing,
a store that has been cut short, copies from earlier days, a page that is left
while it makes one, what can be undone from the message that says it, a part of
the page that never came, and files that do not come, come empty or say nothing.

test-safe.js proves which copies stay and how a file is asked for; this
proves that it reaches the player, with real keys and a real mouse, and
with the answers of the server broken on their way (driver.py, faults).

Seven parts, each in a tab of its own: unkept, damaged, copies, left,
undone, missing, fetched. All of them, or those named:

    python3 sudoku/tests/test-ui-safe.py
    python3 sudoku/tests/test-ui-safe.py copies missing

Start the server and the browser as test-ui.py says (ports 8867 and 9367,
or SU_HTTP_PORT and SU_CDP_PORT). Exit status is 0 when every check passes.
"""
import asyncio
import json
import sys
import time

sys.dont_write_bytecode = True      # no __pycache__ beside the tests
from driver import (ASKED, CTRL, ORIGIN, P1, READY, URL, answer, blank_store, cell, check, faults, frames, key, library, load,
                    need, open_tab, press, run, seed, settle, spot, start, state, until)

NOW = int(time.time() * 1000)
DAY = 86400000
TOAST = "document.getElementById('su-toast')"
SAID = f"({TOAST}.hidden ? '' : {TOAST}.firstChild.textContent.trim())"
NEWS = "[...document.querySelectorAll('#su-news .su-new')].map((e) => e.dataset.news)"
DOWN = "(() => { const e = document.getElementById('su-down'); return e.hidden ? '' : document.getElementById('su-down-title').textContent; })()"
FULL = "Storage.prototype.setItem = function () { if (!window.__room) throw new DOMException('full', 'QuotaExceededError'); return window.__put.apply(this, arguments); };"


def game(puzzle, level=3, n=5, filled=3, at=NOW - 3600000):
    """A library game with some digits in it."""
    puzzle = puzzle.replace('0', '.')
    empty = [i for i, c in enumerate(puzzle) if c == '.'][:filled]
    values = ''.join('5' if i in empty else c for i, c in enumerate(puzzle))
    return {'id': f'lib:{level}:{n}', 'kind': 'lib', 'level': level, 'n': n, 'givens': puzzle, 'values': values, 'elapsed': 65000, 'started': at, 'at': at}


def played(solved=4, days_ago=0, lang='en', **more):
    """The store of somebody who has solved some and has one in progress."""
    at = NOW - days_ago * DAY
    hist = [{'at': at - k * 600000, 'kind': 'lib', 'level': 2, 'n': 100 + k, 'secs': 200 + k} for k in range(solved)]
    g = game(library(3, 1, 4)[0], 3, 5)
    return blank_store(**{**dict(settings={'lang': lang}, history=hist, stats={'2': {'solved': solved, 'time': 200000 * solved, 'best': 200000, 'clean': solved}},
                                 games={g['id']: g}, savedAt=at), **more})


async def on_new_document(page, source):
    r = await page.call('Page.addScriptToEvaluateOnNewDocument', {'source': source}, session=page.sid)
    return r['result']['identifier']


async def drop_script(page, ident):
    await page.call('Page.removeScriptToEvaluateOnNewDocument', {'identifier': ident}, session=page.sid)


async def put_copies(page, copies):
    """Copies put where the page keeps them, as (key, why, at, store) for somebody in no family."""
    rows = [{'key': k, 'why': why, 'who': '', 'at': at, 'text': json.dumps(s), 'solved': len(s['history']), 'going': len(s['games']), 'lessons': 0, 'mine': 0} for k, why, at, s in copies]
    return await page.ev("""new Promise((yes) => { const ask = indexedDB.open('sudoku-copies', 1);
      ask.onupgradeneeded = () => ask.result.createObjectStore('copies', { keyPath: 'key' });
      ask.onsuccess = () => { const db = ask.result, tx = db.transaction('copies', 'readwrite'), s = tx.objectStore('copies'); s.clear(); for (const c of %s) s.put(c);
        tx.oncomplete = () => { db.close(); yes(true); }; }; })""" % json.dumps(rows))

COPIES = "SU_SAFE.list('').then((l) => l.map((c) => [c.why, c.solved, c.going]))"


async def seed_with(page, store, copies):
    """The page's store and its copies, put there before the page is opened."""
    await seed(page, None)
    await page.call('Page.navigate', {'url': f'{ORIGIN}/sudoku/data/index.json'}, session=page.sid)
    await settle(page, 'document.readyState', 'complete')
    await put_copies(page, copies)
    await page.ev(f"(localStorage.removeItem('sudoku.v1.damaged'), localStorage.setItem('sudoku.v1', {json.dumps(store if isinstance(store, str) else json.dumps(store))}), true)")
    await load(page)


# ── Parts ───────────────────────────────────────────────────────────────────

async def part_unkept(page):
    """A browser that keeps nothing: said at once and for as long as it is so, with a file to save to."""
    await open_tab(page, store=blank_store(settings={'lang': 'en'}))
    await load(page)
    check('a browser that keeps what is done: nothing is said of it', await page.ev(NEWS), [])
    ident = await on_new_document(page, 'window.__put = Storage.prototype.setItem;' + FULL)
    await load(page)
    got = await settle(page, NEWS, ['unkept'])
    check('one that takes nothing: the home page says so from the start', got, ['unkept'])
    check('...in words, with a file to save to', await page.ev("[document.querySelector('#su-news p').textContent.includes('does not let the page save'), document.querySelector('#su-news button').textContent]"), [True, 'Save to a file'])
    await start(page, P1)
    await press(page, cell(2))
    await key(page, '4')
    await until(page, "SU.inspect().game.values[2] === '4'")
    await press(page, '#su-back')
    await need(page, "SU.inspect().view === 'home'", 'home')
    check('...the game goes on all the same, and stands on the home page', await page.ev("document.querySelector('#su-continue').textContent.includes('Your puzzle')"), True)
    await press(page, '#su-news button')
    await until(page, 'window.__saved.length === 1 && !!window.__saved[0].text')
    got = await page.ev("(() => { const f = JSON.parse(window.__saved[0].text); return [f.kind, Object.values(f.store.games).map((g) => g.values[2])]; })()")
    check('...and the file has what the browser does not take', got, ['kvot-sudoku-progress', ['4']])
    await page.ev('(window.__room = true)')
    await press(page, '#su-continue button')
    await press(page, cell(3))
    await key(page, '6')
    got = await settle(page, '[' + NEWS + '.length, (JSON.parse(localStorage.getItem("sudoku.v1")) || {}).games !== undefined]', [0, True])
    check('room again: what is done is kept, and nothing more is said', got, [0, True])
    await drop_script(page, ident)

    # it stops in the middle of a visit
    await seed(page, blank_store(settings={'lang': 'en'}))
    await start(page, P1)
    await page.ev('(() => { window.__put = Storage.prototype.setItem; ' + FULL + ' return true; })()')
    await press(page, cell(2))
    await key(page, '4')
    got = await settle(page, SAID, 'This browser does not save what you do here.')
    check('a browser that is full in the middle of a game: said at once', got, 'This browser does not save what you do here.')
    where = await page.ev("(() => { const t = document.querySelector('.su-toast-do').getBoundingClientRect(), p = document.getElementById('su-pad').getBoundingClientRect(), b = document.querySelector('#su-board .su-board').getBoundingClientRect(); const over = (r) => t.left < r.right && t.right > r.left && t.top < r.bottom && t.bottom > r.top; return [over(p), over(b)]; })()")
    check('...where it covers neither the keys nor the board', where, [False, False])
    await press(page, '.su-toast-do')
    await until(page, 'window.__saved.length === 1')
    check('...with the file at a press', await page.ev('window.__saved.length'), 1)
    await key(page, '5')
    await until(page, "SU.inspect().game.values[2] === '5'")
    await asyncio.sleep(0.4)
    check('...and it is not said again with every digit', await page.ev("window.__toasts.filter((x) => x.includes('does not save')).length"), 1)

    # what was put aside earlier makes room for what is done now
    await seed(page, blank_store(settings={'lang': 'en'}))
    await page.ev("(localStorage.setItem('sudoku.v1.damaged', 'x'.repeat(1000)), true)")
    await page.ev("""(() => { const put = Storage.prototype.setItem; Storage.prototype.setItem = function (k, v) {
      if (this.getItem('sudoku.v1.damaged') !== null) throw new DOMException('full', 'QuotaExceededError'); return put.call(this, k, v); }; return true; })()""")
    await start(page, P1)
    await press(page, cell(2))
    await key(page, '4')
    got = await settle(page, "[localStorage.getItem('sudoku.v1.damaged'), Object.values(JSON.parse(localStorage.getItem('sudoku.v1')).games).map((g) => g.values[2]).join()]", [None, '4'])
    check('no room, but a text put aside: it makes way, and nothing is lost of what is done now', got, [None, '4'])
    check('...without a word', await page.ev(NEWS), [])


async def part_damaged(page):
    """What was kept has been cut short: put aside, and the latest copy offered."""
    await open_tab(page, store=blank_store(settings={'lang': 'en'}))
    whole = json.dumps(played(6))
    torn = whole[:len(whole) // 2]
    await seed_with(page, torn, [('|day|a', 'day', NOW - 2 * DAY, played(2)), ('|day|b', 'day', NOW - DAY, played(5))])
    await need(page, ASKED, 'the question')
    got = await page.ev("[document.getElementById('su-ask-title').textContent, document.getElementById('su-ask-text').textContent.includes('5 solved, 1 in progress'), document.getElementById('su-ask-text').textContent.includes('yesterday'), [...document.querySelectorAll('#su-ask-foot button')].length]")
    check('a store cut short: said, and the latest copy offered with what is in it', got, ['What was saved here could not be read', True, True, 2])
    check('...and the text is put aside as it was, before anything is written over it', await page.ev("localStorage.getItem('sudoku.v1.damaged')"), torn)
    await press(page, '#su-ask-foot button.su-btn-go')
    got = await settle(page, "[SU.test.store().history.length, Object.keys(JSON.parse(localStorage.getItem('sudoku.v1')).games)]", [5, ['lib:3:5']])
    check('...gone back to at a press, and kept', got, [5, ['lib:3:5']])
    await press(page, '#su-setbtn')
    await press(page, '#su-aside-save')
    await until(page, 'window.__saved.length === 1 && !!window.__saved[0].text')
    check('Settings saves what was put aside to a file, as it was', await page.ev('window.__saved[0].text'), torn)
    got = await page.ev(f"[{SAID}.startsWith('Saved as sudoku-damaged-'), !!{TOAST}.closest('dialog[open]')]")
    check('...and says so where it can be seen: in the dialog that is open', got, [True, True])
    await press(page, '#su-aside-drop')
    got = await settle(page, "[localStorage.getItem('sudoku.v1.damaged'), !!document.getElementById('su-aside-drop')]", [None, False])
    check('...or takes it away', got, [None, False])

    await seed_with(page, 'what is this', [])
    await need(page, ASKED, 'the question')
    got = await page.ev("[document.getElementById('su-ask-text').textContent.includes('no earlier copy'), [...document.querySelectorAll('#su-ask-foot button')].map((b) => b.textContent)]")
    check('with no copy to go back to, a file is offered', got, [True, ['Load from a file', 'OK']])
    await answer(page, 'OK')
    await start(page, P1)
    await press(page, cell(2))
    await key(page, '4')
    got = await settle(page, "Object.keys((JSON.parse(localStorage.getItem('sudoku.v1')) || { games: {} }).games).length", 1)
    check('...and the page plays and keeps from there', got, 1)

    # another tab leaves a text that is cut short: what this one has in its memory is whole
    await page.ev("(localStorage.setItem('sudoku.v1', '{\"settings\": {'), window.dispatchEvent(new StorageEvent('storage', { key: 'sudoku.v1' })), true)")
    await key(page, '5')
    got = await settle(page, "(() => { try { return Object.values(JSON.parse(localStorage.getItem('sudoku.v1')).games)[0].values[2]; } catch (e) { return ''; } })()", '5')
    check('a text cut short by another tab: this one goes on with what it knows, and writes it whole', got, '5')


async def part_copies(page):
    """The days' copies: made, listed and gone back to."""
    await open_tab(page, store=blank_store(settings={'lang': 'en'}))
    await seed_with(page, played(3), [('|day|old', 'day', NOW - 3 * DAY, played(1))])
    got = await settle(page, COPIES, [['day', 3, 1], ['day', 1, 1]])
    check('opened on another day: how it stands is among the copies', got, [['day', 3, 1], ['day', 1, 1]])
    # (the copies are listed in what is shut, and the other lines that come later have their room; also where the
    # browser's question whether to keep it all is left unanswered)
    ident = await on_new_document(page, 'if (window.StorageManager) StorageManager.prototype.persist = () => new Promise(() => {});'
                                  ' { const { put } = IDBObjectStore.prototype; window.__puts = 0; IDBObjectStore.prototype.put = function (...a) { window.__puts++; return put.apply(this, a); }; }')
    await load(page)
    await drop_script(page, ident)
    await page.ev('navigator.storage.persisted()')
    at = "document.getElementById('su-reset-all').getBoundingClientRect().top"
    await page.ev(f"(document.getElementById('su-setbtn').click(), window.__was = {at}, true)")
    await need(page, "document.getElementById('su-offline-line').textContent !== '' && !document.getElementById('su-kept-lasts').hidden && document.querySelector('.su-copies-list').childNodes.length > 0", 'all of it filled in')
    check('the settings: what is about to be pressed stays where it is when the last lines come', await page.ev(f'Math.abs({at} - window.__was) <= 1'), True)
    await press(page, '#su-settings [data-close]')
    # (the copy that a page makes three seconds after it has come: made after the going back below, it would take the
    # place of the day's own)
    await need(page, 'window.__puts > 0', 'the copy made at the start')
    await start(page, P1)
    await page.ev('SU.test.solveAll()')
    got = await settle(page, COPIES, [['day', 4, 1], ['day', 1, 1]])
    check('a puzzle solved: this day\'s copy has it, and is still one', got, [['day', 4, 1], ['day', 1, 1]])
    await need(page, "document.getElementById('su-solved').open", 'the card')
    await press(page, '#su-solved-home')
    await press(page, '#su-setbtn')
    await need(page, "!!document.querySelector('#su-kept p') && !!document.querySelector('.su-copy')", 'the copies')
    check('Settings says what is kept', await page.ev("document.querySelector('#su-kept p').textContent"), 'Kept in this browser: 4 solved, 1 in progress, 1 puzzle of your own.')
    await press(page, '#su-copies summary')
    got = await page.ev("[...document.querySelectorAll('.su-copy')].map((r) => [r.querySelector('small').textContent, r.querySelector('button').textContent])")
    check('...and lists the copies, the latest first', got, [['4 solved, 1 in progress, 1 puzzle of your own', 'Go back'], ['1 solved, 1 in progress', 'Go back']])
    check('...each with its day', await page.ev("[...document.querySelectorAll('.su-copy b')].map((b) => b.textContent)[0].startsWith('Today ')"), True)
    await press(page, '.su-copy:nth-child(2) button')
    await need(page, ASKED, 'the question')
    await answer(page, 'Cancel')
    check('going back is asked about first, and nothing is done unless it is meant', (await page.ev('SU.test.store()'))['history'].__len__(), 4)
    await press(page, '.su-copy:nth-child(2) button')
    await answer(page, 'Go back')
    got = await settle(page, f"[SU.inspect().view, SU.test.store().history.length, {SAID}, document.getElementById('su-settings').open]", ['home', 1, 'You are back at the earlier copy.', False])
    check('gone back to: the home page as it was then', got, ['home', 1, 'You are back at the earlier copy.', False])
    got = await settle(page, COPIES + ".then((l) => l.map((c) => c[0] + c[1]).sort())", ['before4', 'day1', 'day4'])
    check('...what was here is a copy now', got, ['before4', 'day1', 'day4'])
    await press(page, '.su-toast-do')
    got = await settle(page, '[SU.test.store().history.length, JSON.parse(localStorage.getItem("sudoku.v1")).history.length]', [4, 4])
    check('...and Undo brings it back at once', got, [4, 4])

    # a private window without IndexedDB, and one that never answers
    for what, src in (('no IndexedDB', "Object.defineProperty(window, 'indexedDB', { value: undefined });"),
                      ('an IndexedDB that never answers', "IDBFactory.prototype.open = function () { return {}; };")):
        ident = await on_new_document(page, src)
        await load(page)
        await press(page, '#su-setbtn')
        got = await settle(page, "[document.getElementById('su-copies').hidden, document.querySelector('#su-kept p').textContent]", [True, 'Kept in this browser: 4 solved, 1 in progress, 1 puzzle of your own.'])
        check(f'a browser with {what}: no copies are spoken of, and the rest is as it is', got, [True, 'Kept in this browser: 4 solved, 1 in progress, 1 puzzle of your own.'])
        await drop_script(page, ident)

    # nothing done: no copy, and nothing to say
    await seed_with(page, blank_store(settings={'lang': 'sv'}), [])
    await press(page, '#su-setbtn')
    got = await settle(page, "[document.querySelector('#su-kept p').textContent, document.querySelector('.su-copies-list').textContent, document.getElementById('su-kept-lasts').hidden]",
                       ['Än finns inget av det du gjort sparat här.', 'Det finns inga än. Den första görs när du har börjat på ett pussel.', True])
    check('nothing done yet: said, in Swedish too', got, ['Än finns inget av det du gjort sparat här.', 'Det finns inga än. Den första görs när du har börjat på ett pussel.', True])


# What a page asks of the browser's database once it has been left, and what it leaves standing in it, told to the next
# one. The database has another name when the test says so, with `__hold` it is not made before the page is left, and the
# page's connection to it is within reach.
LEAVING = """(() => {
  const { open } = IDBFactory.prototype, { transaction } = IDBDatabase.prototype, asked = [], begun = [];
  let left = false;
  const tell = (what) => localStorage.setItem('__late', `${localStorage.getItem('__late') || ''}${what} `);
  const stands = (t) => { try { t.objectStore('copies'); return true; } catch (e) { return e.name !== 'InvalidStateError'; } };
  addEventListener('pagehide', () => { left = true; });
  addEventListener('pageshow', () => { left = false; });
  addEventListener('load', () => addEventListener('pagehide', () => { for (const t of [...begun, ...asked.map((r) => r.transaction)]) if (t && stands(t)) tell('standing'); }));
  IDBFactory.prototype.open = function (name, v) {
    if (left) tell('opened');
    const r = open.call(this, name + (localStorage.getItem('__name') || ''), v);
    if (window.__hold) r.addEventListener('upgradeneeded', () => { const s = r.result.createObjectStore('held'), on = () => { s.get(1).onsuccess = on; window.__held = true; }; on(); });
    asked.push(r);
    return r;
  };
  IDBDatabase.prototype.transaction = function (...a) { if (left) tell('begun'); window.__base = this; const t = transaction.apply(this, a); begun.push(t); return t; };
})();"""


async def part_left(page):
    """The page left for another while it makes a copy. Safari keeps such a page as it stands, and what it had begun in the
    browser's database keeps every other page waiting there: 'no answer' for as long as it is kept."""
    await open_tab(page, store=blank_store(settings={'lang': 'en'}))
    await seed_with(page, played(3), [])
    await page.ev("(localStorage.removeItem('__late'), localStorage.removeItem('__name'), true)")
    await on_new_document(page, LEAVING)
    await load(page)
    answer = "SU_SAFE.put(SU.test.store(), 'before').then(() => SU_SAFE.list('')).then((l) => l.length > 0, (e) => e.message)"
    more = "SU.test.record({ at: Date.now(), kind: 'lib', level: 2, n: 300, secs: 100 })"
    for what, doing in (('with something done that no copy has', more),
                        ('in the middle of writing one', "(async () => { for (;;) await SU_SAFE.put(SU.test.store(), 'before'); })().catch(() => {})")):
        got = []
        for _ in range(4):
            await page.ev(f'({doing}, true)')
            await load(page)
            got.append(await page.ev(answer))
        check(f'the page left {what}, four times: the next one makes and lists its copies', got, [True] * 4)
    late = "localStorage.getItem('__late')"
    check('...for nothing is asked of the browser\'s database once the page has been left, and nothing is left standing', await page.ev(late), None)
    # (what the next one gets then is not asked: Safari may not hear in time that the making of a database is taken back)
    await page.ev("(localStorage.setItem('__name', '-new'), true)")
    await load(page)
    await page.ev("(window.__hold = true, SU_SAFE.list('').catch(() => {}), true)")
    await need(page, 'window.__held === true', 'the place for the copies')
    await load(page)
    check('...nor when it is left while the place for the copies is being made', await page.ev(late), None)
    await page.ev("(localStorage.removeItem('__name'), true)")
    await load(page)
    # back at it, as it was: the browser had kept it
    await page.ev('(window.__was = 1, true)')
    await page.call('Page.navigate', {'url': f'{ORIGIN}/sudoku/data/index.json'}, session=page.sid)
    await settle(page, 'location.pathname', '/sudoku/data/index.json')
    await page.ev('(history.back(), true)')
    await need(page, READY, 'the page')
    print('      kept by the browser' if await page.ev('window.__was === 1') else '      loaded anew')
    check('gone back to: it makes and lists its copies as before', await page.ev(answer), True)
    await page.ev('(window.__base.close(), true)')
    check('...and so it does when the browser has shut the connection by itself', await page.ev(answer), True)


async def part_undone(page):
    """What is taken away can be had back from the message that says so."""
    await open_tab(page, store=played(3))
    await press(page, '#su-back') if (await state(page))['view'] != 'home' else None
    await press(page, '.su-going-away')
    await answer(page, 'Put away')
    got = await settle(page, f"[{SAID}, document.querySelectorAll('.su-going-item').length, Object.keys(JSON.parse(localStorage.getItem('sudoku.v1')).games).length]", ['Medium #5 is put away.', 0, 0])
    check('a game put away: said, and gone', got, ['Medium #5 is put away.', 0, 0])
    await press(page, '.su-toast-do')
    got = await settle(page, "[document.querySelectorAll('.su-going-item').length, JSON.parse(localStorage.getItem('sudoku.v1')).games['lib:3:5'].elapsed]", [1, 65000])
    check('...Undo brings it back as it was', got, [1, 65000])
    await press(page, '.su-going-away')
    await answer(page, 'Put away')
    await need(page, f"{SAID} !== ''", 'the message')
    # it stays for as long as it is pointed at
    x, y = await spot(page, '.su-toast-do')
    await page.call('Input.dispatchMouseEvent', {'type': 'mouseMoved', 'x': x, 'y': y}, session=page.sid)
    await page.ev("(window.__left = 0, window.__hide = setTimeout, true)")
    await asyncio.sleep(0.2)
    await key(page, 'z', CTRL)
    got = await settle(page, "document.querySelectorAll('.su-going-item').length", 1)
    check('...and so does Ctrl+Z, outside a game', got, 1)

    await press(page, '#su-tile-stats')
    await press(page, '#su-stats-reset')
    await answer(page, 'Yes')
    got = await settle(page, f"[{SAID}, SU.test.store().history.length, document.querySelector('.su-stat b').textContent]", ['The statistics are reset.', 0, '0'])
    check('the statistics reset: said, and gone', got, ['The statistics are reset.', 0, '0'])
    await key(page, 'z', CTRL)
    got = await settle(page, "[SU.test.store().history.length, document.querySelector('.su-stat b').textContent]", [3, '3'])
    check('...and back with Ctrl+Z', got, [3, '3'])

    await press(page, '#su-setbtn')
    await press(page, '#su-reset-all')
    await answer(page, 'Yes')
    got = await settle(page, f"[{SAID}, SU.test.store().history.length, document.getElementById('su-settings').open]", ['Everything is forgotten.', 0, False])
    check('everything forgotten: said, and gone', got, ['Everything is forgotten.', 0, False])
    got = await settle(page, COPIES, [])
    check('...the copies too', got, [])
    await press(page, '.su-toast-do')
    got = await settle(page, '[SU.test.store().history.length, Object.keys(SU.test.store().games).length]', [3, 1])
    check('...and all of it back at a press', got, [3, 1])

    # a message goes by itself, but not under a pointer (whose way there may take longer than its time: that is not counted
    # here, but the end of it kept, until the page takes it away; and it is not to lie there when the message comes)
    await page.call('Input.dispatchMouseEvent', {'type': 'mouseMoved', 'x': 5, 'y': 300}, session=page.sid)
    await page.ev("""(() => { const { setTimeout: later, clearTimeout: never } = window; window.__clock = () => { Object.assign(window, { setTimeout: later, clearTimeout: never }); return true; };
      window.setTimeout = (f, ms, ...a) => (ms === 700 ? (window.__end = f, -700) : later(f, ms, ...a)); window.clearTimeout = (id) => { if (id === -700) window.__end = null; else never(id); }; return true; })()""")
    await page.ev("SU.test.say('A word', 700, ['Undo', () => { window.__undone = 1; }])")
    x, y = await spot(page, '.su-toast-do')
    check('a message has its time', await page.ev('typeof window.__end'), 'function')
    await page.call('Input.dispatchMouseEvent', {'type': 'mouseMoved', 'x': x, 'y': y}, session=page.sid)
    got = await settle(page, f'[window.__end, {SAID}]', [None, 'A word'])
    check('...and none while it is pointed at', got, [None, 'A word'])
    await page.ev('window.__clock()')
    await page.call('Input.dispatchMouseEvent', {'type': 'mouseMoved', 'x': 5, 'y': 300}, session=page.sid)
    got = await settle(page, SAID, '')
    check('...and goes a moment after it is left', got, '')
    await page.ev("SU.test.say('Another word', 700, ['Undo', () => { window.__undone = 1; }])")
    got = await settle(page, SAID, '')
    check('...by itself when nobody points at it, and nothing is done', [got, await page.ev('window.__undone || 0')], ['', 0])
    await key(page, 'z', CTRL)
    await frames(page, 3)
    check('...and Ctrl+Z after it is gone does nothing', await page.ev('window.__undone || 0'), 0)


async def part_missing(page):
    """A part of the page that never came: said in words, with a way on."""
    await open_tab(page, store=played(3))

    async def opened(what, ready):
        await faults(page, what)
        await page.call('Page.navigate', {'url': 'about:blank'}, session=page.sid)
        await settle(page, 'location.href', 'about:blank')
        await page.call('Page.navigate', {'url': URL}, session=page.sid)
        return await until(page, f"document.readyState === 'complete' && ({ready})")

    page.quiet = True       # (a script that is missing is told of on the console, too)
    own = await page.ev("[...document.querySelectorAll('script[src*=\"/sudoku/js/\"]')].map((s) => s.src.split('/').pop().split('?')[0]).filter((s) => s !== 'sudoku-family.js')")
    told = []
    for f in own:
        ok = await opened({f'/sudoku/js/{f}': 'fail'}, f'{DOWN} !== ""')
        if ok is True and await page.ev("document.getElementById('su-down-aside').hidden"):
            told.append(f)
    check(f'each of the page\'s own {len(own)} scripts missing: told in words, and not as something broken in what is kept', told, own)
    check('...in the language of the page, with a button that tries again', await page.ev(f"[{DOWN}, document.getElementById('su-down-again').textContent, document.activeElement.id]"), ['Sudoku could not start', 'Try again', 'su-down-again'])
    for what, name in (({'/sudoku/css/sudoku.css': 'fail'}, 'its styles missing'), ({'/resources/css/kvot.css': ''}, 'the site\'s styles empty'), ({'/sudoku/js/sudoku.js': ''}, 'a script that came empty')):
        check(f'{name}: the same', await opened(what, f'{DOWN} !== ""'), True)
    check('nothing of what was done is touched by that', await page.ev("JSON.parse(localStorage.getItem('sudoku.v1')).history.length"), 3)
    await faults(page, {})
    await press(page, '#su-down-again')
    got = await until(page, "document.readyState === 'complete' && typeof SU === 'object' && document.querySelectorAll('.su-level').length === 7")
    check('Try again, once the connection is back: the page comes up', [got, await page.ev(DOWN), await page.ev('SU.test.store().history.length')], [True, '', 3])

    # what the family's devices share is not needed for playing
    ok = await opened({'/family/js/': 'fail', '/sudoku-family.js': 'fail', '/family/css/': 'fail'}, "typeof SU === 'object' && document.querySelectorAll('.su-level').length === 7")
    check('the link to the family\'s devices missing: the page plays', [ok, await page.ev(DOWN), await page.ev(NEWS)], [True, '', []])
    check('...with no banner over it', await page.ev("[...document.querySelectorAll('#kvot-error-banner, .kvot-error-banner, [id*=rror]')].filter((e) => e.offsetParent !== null || getComputedStyle(e).position === 'fixed').length"), 0)
    await page.ev("(localStorage.setItem('kvot.family.v1', JSON.stringify({ v: 1, secret: 'x', device: 'd', me: 'kim', people: {}, devices: {}, games: {} })), true)")
    await opened({'/family/js/family-lock.js': 'fail'}, "typeof SU === 'object' && document.querySelectorAll('.su-level').length === 7")
    got = await settle(page, NEWS, ['alone'])
    check('...and one who shares with a family is told that it is not reached', [got, await page.ev("document.querySelector('#su-news button').textContent")], [['alone'], 'Try again'])
    await page.ev("(localStorage.removeItem('kvot.family.v1'), true)")

    # all of it there, and the start itself fails
    await faults(page, {})
    ident = await on_new_document(page, "const parse = JSON.parse; JSON.parse = function (s) { const o = parse.apply(this, arguments); if (o && o.history && o.history.length === 3) Object.defineProperty(o, 'settings', { get() { throw new Error('planted'); } }); return o; };")
    await page.call('Page.navigate', {'url': 'about:blank'}, session=page.sid)
    await settle(page, 'location.href', 'about:blank')
    await page.call('Page.navigate', {'url': URL}, session=page.sid)
    ok = await until(page, f'{DOWN} !== "" && !document.getElementById("su-down-aside").hidden')
    check('a start that fails on what is kept: a way to begin without it', ok, True)
    await drop_script(page, ident)
    await press(page, '#su-down-aside')
    got = await until(page, "document.readyState === 'complete' && typeof SU === 'object' && document.querySelectorAll('.su-level').length === 7")
    check('...which puts it aside, whole, and opens the page', [got, await page.ev(f"[{DOWN}, SU.test.store().history.length, JSON.parse(localStorage.getItem('sudoku.v1.damaged')).history.length]")], [True, ['', 0, 3]])

    # the browser's room is all but used up, as the site's other pages may have done
    UP = f"document.readyState === 'complete' && typeof SU === 'object' && document.querySelectorAll('.su-level').length === 7 && {DOWN} === ''"
    KEPT = "['sudoku.v1', 'sudoku.v1.damaged'].map((k) => (JSON.parse(localStorage.getItem(k) || '{}').history || []).length)"

    async def fails(source, more=''):
        ident = await on_new_document(page, source)
        await page.call('Page.navigate', {'url': 'about:blank'}, session=page.sid)
        await settle(page, 'location.href', 'about:blank')
        await page.call('Page.navigate', {'url': URL}, session=page.sid)
        await need(page, f'{DOWN} !== ""{more}', 'the words of a page that could not start')
        return ident
    await seed_with(page, played(4), [])
    ident = await fails("const parse = JSON.parse; JSON.parse = function (s) { const o = parse.apply(this, arguments); if (o && o.history && o.history.length === 4) Object.defineProperty(o, 'settings', { get() { throw new Error('planted'); } }); return o; };")
    got = await page.ev("""(() => { let k = 0; for (let n = 1 << 20; n > 100;) { try { localStorage.setItem('fill' + k, 'x'.repeat(n)); k++; } catch (e) { n >>= 1; } }
      try { localStorage.setItem('twice', localStorage.getItem('sudoku.v1')); return 'there is room'; } catch (e) { return 'full'; } })()""")
    await drop_script(page, ident)
    await press(page, '#su-down-aside')
    check('with no room for it twice: the page opens without it all the same', [got, await until(page, UP), await page.ev('SU.test.store().history.length')], ['full', True, 0])
    await page.ev("(Object.keys(localStorage).filter((k) => k.startsWith('fill')).forEach((k) => localStorage.removeItem(k)), true)")

    # a start that fails whatever is kept
    await seed_with(page, played(5), [])
    ident = await fails("window.setInterval = () => { throw new Error('planted'); };")
    await press(page, '#su-down-aside')
    await need(page, f"{DOWN} !== '' && document.getElementById('su-down-aside').hidden", 'the words without a way that did not help')
    check('it fails without what is kept, too: that was not why, and is put back, whole', [await page.ev(KEPT), await page.ev("/Begin without|put aside/.test(document.getElementById('su-down-text').textContent)")], [[5, 0], False])
    await drop_script(page, ident)
    await press(page, '#su-down-again')
    check('...and there it is when the page starts again', [await until(page, UP), await page.ev('SU.test.store().history.length')], [True, 5])
    page.quiet = False


async def part_fetched(page):
    """Files that do not come, come empty, cut short or not at all."""
    await open_tab(page, store=blank_store(settings={'lang': 'en'}))
    page.quiet = True
    QUICK = 'SU_SAFE.WAIT.silent = 300;'

    async def opened(what):
        await faults(page, {})
        await load(page)
        await page.ev(f'({QUICK[:-1]}, true)')
        await faults(page, what)

    whole = (await page.ev("fetch('./sudoku/data/l3-00.txt').then((r) => r.text())"))
    for how, name in (('fail', 'cut off'), ('silent', 'silent'), ('', 'empty'), (whole[:40000], 'cut short')):
        await opened({'l3-00.txt': how})
        await press(page, '.su-level[data-level="3"]')
        got = await settle(page, "[SU.inspect().view, (SU.inspect().game || {}).kind, (SU.inspect().game || {}).level]", ['game', 'gen', 3])
        check(f'a level\'s puzzles {name}: a puzzle of the level is made here instead', got, ['game', 'gen', 3])
    # in the library itself there is no other in its place: it is said, and tried again at the next press
    await opened({'l3-00.txt': 'silent'})
    await press(page, '#su-tile-library')
    await press(page, '#su-lib-levels [data-level="3"]')
    await need(page, "document.querySelectorAll('.su-libcell').length === 100", 'the library')
    await press(page, '.su-libcell[data-n="7"]')
    got = await settle(page, SAID, 'The library could not be loaded. Check the connection and try again.')
    check('a puzzle of the library that does not come: said', got, 'The library could not be loaded. Check the connection and try again.')
    await faults(page, {})
    await press(page, '.su-libcell[data-n="7"]')
    got = await settle(page, "[SU.inspect().view, (SU.inspect().game || {}).n]", ['game', 7])
    check('...and once the connection is back the same press opens it', got, ['game', 7])

    # the digit reader
    await opened({'digits.json': 'silent'})
    PICTURE = """(async () => { const p = '%s'; const c = document.createElement('canvas'); c.width = c.height = 700; const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, 700, 700); x.strokeStyle = '#000'; x.fillStyle = '#000'; x.font = '46px Helvetica'; x.textAlign = 'center'; x.textBaseline = 'middle';
      for (let k = 0; k <= 9; k++) { x.lineWidth = k %% 3 ? 2 : 5; x.beginPath(); x.moveTo(35 + k * 70, 35); x.lineTo(35 + k * 70, 665); x.moveTo(35, 35 + k * 70); x.lineTo(665, 35 + k * 70); x.stroke(); }
      for (let i = 0; i < 81; i++) if (/[1-9]/.test(p[i])) x.fillText(p[i], 70 + (i %% 9) * 70, 73 + Math.floor(i / 9) * 70);
      const b = await new Promise((r) => c.toBlob(r)); const dt = new DataTransfer(); dt.items.add(new File([b], 'p.png', { type: 'image/png' })); const inp = document.getElementById('su-file-pick'); inp.files = dt.files; inp.dispatchEvent(new Event('change')); return true; })()""" % P1
    await press(page, '#su-tile-import')
    await page.ev(PICTURE)
    got = await settle(page, "[document.getElementById('su-review-say').textContent, document.getElementById('su-review-retry').hidden, document.getElementById('su-review-play').hidden]",
                       ['The digit reader could not be loaded. Check the connection and try again.', False, True])
    check('the digit reader does not come: said, with Try again where Play was', got, ['The digit reader could not be loaded. Check the connection and try again.', False, True])
    await press(page, '#su-review-boardhost .su-cell[data-cell="0"]')
    await press(page, '#su-review-pad [data-d="5"]')
    got = await settle(page, "(SU.inspect().review || {}).digits", '5' + '.' * 80)
    check('...and the digits can be put in by hand meanwhile', got, '5' + '.' * 80)
    await opened({'digits.json': 'fail'})
    await press(page, '#su-tile-import')
    await page.ev(PICTURE)
    await need(page, "!document.getElementById('su-review-retry').hidden", 'Try again')
    await faults(page, {})
    await press(page, '#su-review-retry')
    want = [True, False, P1.replace('0', '.')]
    got = await settle(page, "[document.getElementById('su-review-retry').hidden, document.getElementById('su-review-play').disabled, (SU.inspect().review || {}).digits]", want)
    check('Try again, once the connection is back: the picture is read, and Play is back', got, want)
    page.quiet = False


PARTS = {'unkept': part_unkept, 'damaged': part_damaged, 'copies': part_copies, 'left': part_left, 'undone': part_undone, 'missing': part_missing, 'fetched': part_fetched}

if __name__ == '__main__':
    asyncio.run(run(PARTS))
