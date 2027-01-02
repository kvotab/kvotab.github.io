#!/usr/bin/env python3
"""sudoku.html in a real browser: playing a game, and going about the page.

That a puzzle opened again, whichever way, goes on where it was left; the
clock and the screen kept on; the browser's Back and Forward, a reload and
a link put in the address; the digit and the colour held; the colours of
cells and of notes; what is said about mistakes and what is done about
them; the names in the words of a hint; the solution path; sharing, from
the start and as it stands, and a time to beat; the lessons for you and
mixed practice; typing a puzzle in; pictures of a puzzle, on their side and
upside down too, with the corners put in by hand, and of none; the live
camera, which is a drawn page here; files dropped on the page; which puzzle
a new game gives; two tabs with the page open; and that nothing moves and
nothing is out of reach at the sizes of phones, a tablet and a laptop.

test-moves.js, test-record.js, test-picks.js and test-words.js prove the
rules, which have no page in them; test-ui.py and test-ui-more.py the rest
of the page.

Seventeen parts, each in a tab of its own: carry, clock, history, held,
colours, mistakes, path, share, lessons, create, pictures, camera, dropped,
newgame, tabs, dialogs, layout. All of them, or those named:

    python3 sudoku/tests/test-ui-play.py
    python3 sudoku/tests/test-ui-play.py history share

Start the server and the browser as test-ui.py says (ports 8867 and 9367,
or SU_HTTP_PORT and SU_CDP_PORT). The driver (driver.py) says how the page
is asked and what it is given to wait. Exit status is 0 when every check
passes.
"""
import asyncio
import json
import re
import sys

sys.dont_write_bytecode = True      # no __pycache__ beside the tests
from driver import (ALT, CTRL, P1, READY, S1, SHIFT, URL, answer, blank_store, cell, check, drag, frames, key, library, load, need,
                    open_tab, press, run, seed, settle, size, solved_card, spot, start, state, tap, until)

GAME = 'SU.inspect().game'
VIEW = 'SU.inspect().view'
STILL = '!SU.inspect().going'       # no way back is under way
KEPT = "JSON.parse(localStorage.getItem('sudoku.v1') || '{}')"


def dots(puzzle):
    return puzzle.replace('0', '.')


async def shows(page, view):
    """The view, and the browser's history at rest."""
    await need(page, f"{VIEW} === '{view}' && {STILL}", f'the view {view!r}')


async def put(page, i, d, touch=False):
    """A digit put in a cell by the keyboard, and seen there."""
    await (tap if touch else press)(page, cell(i))
    await need(page, f'SU.inspect().sel === {i}', f'cell {i} picked')
    await key(page, d)
    await need(page, f"{GAME}.values[{i}] === '{d}'", f'{d} in cell {i}')


async def back(page):
    await page.ev('(history.back(), true)')


async def forward(page):
    await page.ev('(history.forward(), true)')


async def menu(page, act):
    """An item of the game menu, pressed."""
    small = await page.ev("!document.getElementById('su-menubtn').offsetParent")
    await press(page, '#su-menubtn2' if small else '#su-menubtn')
    await press(page, f'#su-menu [data-act="{act}"]')


async def said(page, text):
    """Whether a message of the page's said this since it was loaded; waited for."""
    return await until(page, f'window.__toasts.includes({json.dumps(text)})', limit=20)


async def text_of(page, sel):
    return await page.ev(f'document.querySelector({json.dumps(sel)}).textContent')


# which of these are not whole in the window, under the bar at its top
OUT = """((list) => list.filter((s) => { const b = document.querySelector(s).getBoundingClientRect();
  return !b.width || b.top < 40 || b.bottom > innerHeight + 0.5 || b.left < -0.5 || b.right > innerWidth + 0.5; }))(%s)"""
# which of these are not whole in the window, or have something over an edge of theirs
HID = """((list) => list.filter((s) => { const e = document.querySelector(s), b = e.getBoundingClientRect(), x = (b.left + b.right) / 2, y = (b.top + b.bottom) / 2;
  return b.bottom > innerHeight + 0.5 || [[x, b.top + 2], [x, b.bottom - 2], [b.left + 2, y], [b.right - 2, y]].some((at) => { const hit = document.elementFromPoint(...at); return !(hit && (hit === e || e.contains(hit))); }); }))(%s)"""
PHONES = ((390, 664), (375, 549), (360, 560), (844, 340), (667, 311))       # as Safari and Chrome leave them, the small ones too


async def cut_off(page, w, h, *sels):
    """On a phone of this size, before it is scrolled: what of this is not whole in the window, and whether the page is wider than it."""
    await size(page, w, h, touch=True)
    await page.ev('(window.scrollTo(0, 0), document.querySelector(".su").scrollTo?.(0, 0), true)')
    await frames(page, 3)
    return await page.ev(OUT % json.dumps(sels)) + (['wider than the window'] if await page.ev(f'document.documentElement.scrollWidth > {w}') else [])


async def paste(page, text):
    """Text pasted on the page, outside any field."""
    await page.ev("(() => { const d = new DataTransfer(); d.setData('text/plain', %s);"
                  " document.body.dispatchEvent(new ClipboardEvent('paste', { clipboardData: d, bubbles: true, cancelable: true })); return true; })()" % json.dumps(text))


async def written(page):
    """What has been done, written to the browser's storage."""
    await until(page, f'(({KEPT}.games || {{}})[{GAME}.id] || {{}}).values === {GAME}.values', limit=20)


# Of what the page fetches, by what stands after the "?" in its address: a file held back until __come() lets it
# through (?held=index.json), or one that never comes (?lost=digits.json).
FETCHED = """(() => {
  const q = new URLSearchParams(location.search), held = q.get('held'), lost = q.get('lost'), was = window.fetch;
  if (!held && !lost) return;
  const gate = new Promise((r) => { window.__come = () => { r(); return true; }; });
  window.fetch = async (u, ...a) => {
    const s = String((u && u.url) || u);
    if (held && s.includes(held)) await gate;
    if (lost && s.includes(lost)) throw new TypeError('lost on the way');
    return was(u, ...a);
  };
})();"""
FULL = 'Every cell is filled already: there is nothing left to play.'


# ── Parts ───────────────────────────────────────────────────────────────────

async def part_carry(page):
    """A puzzle opened again goes on where it was left, whichever way it comes."""
    await open_tab(page)
    link = f'{URL}#p={P1}'
    await load(page, link)
    await need(page, f'{VIEW} === "game"', 'the puzzle of the link')
    s = await state(page)
    check('a link with 81 cells opens its puzzle, and the address is the page\'s own again', [s['game']['givens'], s['game']['kind'], await page.ev('location.href')], [dots(P1), 'shared', URL])
    await put(page, 2, '4')
    await written(page)
    await load(page, link)
    await need(page, f'{VIEW} === "game"', 'the puzzle of the link')
    check('the same link pressed again: the digit is still there, and the page says so', [await page.ev(f'{GAME}.values[2]'), await said(page, 'Carried on where you left it.')], ['4', True])
    # pasted, typed in, read off a picture: the same puzzle, the same game
    await press(page, '#su-back')
    await shows(page, 'home')
    await paste(page, P1)
    await need(page, f'{VIEW} === "game"', 'the puzzle pasted')
    check('the puzzle pasted: the same game', [await page.ev(f'{GAME}.values[2]'), await page.ev(f'{GAME}.kind')], ['4', 'shared'])
    await press(page, '#su-back')
    await shows(page, 'home')
    await press(page, '#su-tile-create')
    await shows(page, 'create')
    await paste(page, P1)
    await need(page, "!document.getElementById('su-create-play').disabled", 'the puzzle typed in, checked')
    await press(page, '#su-create-play')
    await need(page, f'{VIEW} === "game"', 'the puzzle typed in')
    check('the puzzle typed in: the same game', await page.ev(f'{GAME}.values[2]'), '4')
    await press(page, '#su-back')
    await shows(page, 'create')
    check('...and Back from it is where it was typed, to put a digit right', await page.ev('SU.inspect().create.values'), dots(P1))
    await press(page, '#su-back')
    await shows(page, 'home')
    await press(page, '#su-tile-import')
    await shows(page, 'import')
    await page.ev(f"SU.test.review('{P1}')")
    await press(page, '#su-review-play')
    await need(page, f'{VIEW} === "game"', 'the puzzle of the picture')
    check('the puzzle read off a picture: the same game', await page.ev(f'{GAME}.values[2]'), '4')
    check('...and it is one game, not five', await page.ev(f'Object.keys({KEPT}.games).length'), 1)
    # another puzzle by a link: the first is put with the ones in progress
    await load(page, f'{URL}#lib=3-5')
    await need(page, f'{VIEW} === "game" && {GAME}.n === 5', 'the library\'s puzzle')
    i = await page.ev(f"{GAME}.values.indexOf('.')")
    d = await page.ev(f'{GAME}.solution[{i}]')
    await put(page, i, d)
    await written(page)
    await load(page, f'{URL}#lib=3-5')
    await need(page, f'{VIEW} === "game" && {GAME}.n === 5', 'the library\'s puzzle')
    check('a library puzzle by its link, twice: the digit is still there', await page.ev(f'{GAME}.values[{i}]'), d)
    check('...and the game before it is in progress', await page.ev('SU.inspect().inProgress.length'), 1)
    # a link to what is no puzzle opens where it can be put right
    await load(page, f'{URL}#p={"0" * 79}12')
    await shows(page, 'create')
    check('a link to a puzzle with many solutions opens where a puzzle is typed in, and says why',
          [await page.ev('SU.inspect().create.values.slice(-2)'), await said(page, 'This puzzle has more than one solution; it can be shown solved, but not played.')], ['12', True])


WAKE = """
window.__lock = { asked: 0, held: 0 };
Object.defineProperty(Navigator.prototype, 'wakeLock', { configurable: true, get: () => ({ request: async () => {
  window.__lock.asked++; window.__lock.held++;
  const l = new EventTarget();
  l.release = async () => { window.__lock.held--; l.dispatchEvent(new Event('release')); };
  return l;
} }) });
"""


async def part_clock(page):
    """The time of a game, and the screen kept on while it is played."""
    await open_tab(page)
    await page.call('Page.addScriptToEvaluateOnNewDocument', {'source': WAKE}, session=page.sid)
    await load(page)
    held = 'window.__lock.held'
    check('at home the screen is let be', await page.ev(held), 0)
    await start(page, P1, level=2)
    check('during a game it is asked to stay on', await until(page, f'{held} === 1', limit=20), True)
    await need(page, f'{GAME}.elapsed > 1200', 'the clock on its way')
    other = library(3, 1)[0]
    check('another game begun: its own time at once, not the last one\'s',
          await page.ev(f"(SU.test.start('{other}', {{ level: 3 }}), [document.getElementById('su-time').textContent, SU.inspect().game.elapsed < 200])"), ['0:00', True])
    check('...and the screen is asked for once', await page.ev(held), 1)
    # nothing counts while a dialog is over the board
    await menu(page, 'help')
    await need(page, "document.getElementById('su-help').open", 'the Help')
    a = await page.ev(f'(window.__t = performance.now(), {GAME}.elapsed)')
    await need(page, 'performance.now() - window.__t > 1300', 'a moment')
    check('the clock stands while Help is open', await page.ev(f'{GAME}.elapsed'), a)
    await press(page, '#su-help [data-close]')
    check('...and runs on after', await until(page, f'{GAME}.elapsed > {a} + 400', limit=20), True)
    await key(page, 'p')
    await need(page, 'SU.inspect().paused', 'the pause')
    a = await page.ev(f'(window.__t = performance.now(), {GAME}.elapsed)')
    await need(page, 'performance.now() - window.__t > 1300', 'a moment')
    check('paused: the clock stands, the board is covered and the screen may go dark',
          [await page.ev(f'{GAME}.elapsed'), await page.ev("!document.getElementById('su-paused').hidden"), await page.ev(held)], [a, True, 0])
    await press(page, '#su-resume')
    check('gone on with: the screen is asked for again', await until(page, f'!SU.inspect().paused && {held} === 1', limit=20), True)
    # ten minutes without a press: the clock of the page put on by eleven
    await page.ev('(() => { const now = performance.now.bind(performance); performance.now = () => now() + 660000; SU.test.tick(); return true; })()')
    check('ten minutes without a press or a key: the screen is let go', await until(page, f'{held} === 0', limit=20), True)
    await press(page, cell(40))
    check('...and asked for again at the next press', await until(page, f'{held} === 1', limit=20), True)
    await press(page, '#su-back')
    await shows(page, 'home')
    check('left for the home page: let go', await until(page, f'{held} === 0', limit=20), True)
    # the whole of the time, to the last moment
    await page.ev(f"(window.__t = performance.now(), SU.test.start('{P1}', {{ level: 2 }}))")
    await need(page, 'performance.now() - window.__t > 1700', 'a moment')
    # between two beats of the clock, which is half a second
    got = await page.ev(f"(SU.test.solveAll(), {{ done: {GAME}.done, off: Math.round(performance.now() - window.__t - {GAME}.elapsed) }})")
    check('the last moment of a game counts too', got['done'] and abs(got['off']) < 120, True)
    if not abs(got['off']) < 120:
        print('      off by', got['off'], 'ms')
    check('solved: the screen is let go', await until(page, f'{held} === 0', limit=20), True)
    await seed(page, blank_store(settings={'awake': False}))
    await start(page, P1, level=2)
    await press(page, cell(40))
    await frames(page, 3)
    check('with the setting off it is never asked for', await page.ev('window.__lock.asked'), 0)
    # the board changed while the pause covers it: by a key, a tool or an item of the menu
    await start(page, P1, level=2)
    await put(page, 2, '4')
    board = 'JSON.stringify([SU.inspect().game.values, SU.inspect().game.notes, SU.inspect().card, window.__toasts.length])'        # (or what is said of it)

    async def again():
        await menu(page, 'restart')
        await answer(page, 'Yes')
    unseen = []
    for name, do in (('Undo', lambda: key(page, 'z', CTRL)), ('Redo', lambda: key(page, 'z', CTRL | SHIFT)), ('Erase', lambda: press(page, '#su-erase')),
                     ('Fill in notes', lambda: press(page, '#su-fillnotes')), ('Clear all notes', lambda: menu(page, 'clearNotes')), ('Reveal this cell', lambda: menu(page, 'reveal')),
                     ('Check the board', lambda: menu(page, 'check')), ('Start again', again), ('Place every single', lambda: menu(page, 'singles'))):
        await key(page, 'p')
        await need(page, 'SU.inspect().paused', f'the pause before {name}')
        was = await page.ev(board)
        await do()
        got = [await until(page, f'{board} !== {json.dumps(was)}', limit=20), await page.ev("SU.inspect().paused || !document.getElementById('su-paused').hidden")]
        if got != [True, False]:
            unseen.append([name, *got])
            await page.ev("(SU.inspect().paused && document.getElementById('su-resume').click(), true)")
    check('paused, and the board changed all the same: the pause ends first, and what is done is seen', unseen, [])


async def part_history(page):
    """The browser's Back and Forward, a page loaded again, and a link put in the address."""
    await open_tab(page)
    first = await page.ev('history.length')
    await press(page, '#su-tile-library')
    await need(page, "document.querySelectorAll('.su-libcell').length === 100", 'the library')
    await press(page, '#su-lib-levels [data-level="3"]')
    await need(page, 'SU.inspect().libLevel === 3', 'level 3')
    await press(page, '#su-lib-nextpage')
    await need(page, "SU.inspect().libPage === 1 && !!document.querySelector('.su-libcell[data-n=\"101\"]')", 'the next page')
    await press(page, '.su-libcell[data-n="103"]')
    await need(page, f'{VIEW} === "game" && {GAME}.n === 103', 'puzzle 103')
    check('home, the library and a game are three places, whatever was turned to in the library', await page.ev('history.length') - first, 2)
    await back(page)
    await shows(page, 'library')
    s = await state(page)
    check('Back: the library, at the level and the page it was left', [s['libLevel'], s['libPage']], [3, 1])
    await forward(page)
    await shows(page, 'game')
    check('Forward: the game', await page.ev(f'{GAME}.n'), 103)
    await back(page)
    await shows(page, 'library')
    await back(page)
    await shows(page, 'home')
    check('Back twice: home, with nothing before it on the page', await page.ev('SU.inspect().here'), {'su': 'home', 'trail': []})
    await forward(page)
    await shows(page, 'library')
    await forward(page)
    await shows(page, 'game')
    check('Forward twice: the game again', await page.ev(f'{GAME}.n'), 103)
    # the page's own button does the same
    await press(page, '#su-back')
    await shows(page, 'library')
    await press(page, '#su-back')
    await shows(page, 'home')
    check('the page\'s own Back goes the same way', await page.ev('SU.inspect().here.trail.length'), 0)
    long = await page.ev('history.length')
    for _ in range(3):
        await press(page, '#su-tile-stats')
        await shows(page, 'stats')
        await press(page, '#su-back')
        await shows(page, 'home')
    check('to and fro three times leaves no more places behind', await page.ev('history.length') <= long, True)
    # a lesson, its practice, and the list where it was left
    await press(page, '#su-tile-train')
    await shows(page, 'train')
    await spot(page, '[data-lesson="als"]')
    at = await page.ev("document.getElementById('su-train').scrollTop")
    await press(page, '[data-lesson="als"]')
    await shows(page, 'lesson')
    await need(page, 'SU.inspect().lesson.step !== null', 'the example')
    await press(page, '#su-lesson-practise')
    await need(page, 'SU.inspect().practice !== null', 'the practice')
    await back(page)
    await need(page, f"{VIEW} === 'lesson' && SU.inspect().practice === null", 'the lesson')
    check('Back from the practice: its lesson', await page.ev('SU.inspect().lesson.id'), 'als')
    await back(page)
    await shows(page, 'train')
    check('Back again: the list of lessons, where it was left', [at > 0, await page.ev("document.getElementById('su-train').scrollTop")], [True, at])
    await back(page)
    await shows(page, 'home')
    # Back closes what is open first
    await press(page, '.su-level[data-level="2"]')
    await need(page, f'{VIEW} === "game" && {GAME}.level === 2', 'a game')
    await menu(page, 'help')
    await need(page, "document.getElementById('su-help').open", 'the Help')
    await back(page)
    await need(page, "!document.getElementById('su-help').open", 'the Help closed')
    check('Back with Help open closes it, and the game stays', [await page.ev(VIEW), await page.ev('SU.inspect().here.su')], ['game', 'game'])
    await press(page, '#su-menubtn')
    await need(page, "!document.getElementById('su-menu').hidden", 'the menu')
    await back(page)
    await need(page, "document.getElementById('su-menu').hidden", 'the menu closed')
    check('...with the menu open, the menu', await page.ev(VIEW), 'game')
    await press(page, '#su-analysis')
    await need(page, 'SU.inspect().path !== null', 'the path')
    await back(page)
    await need(page, 'SU.inspect().path === null', 'the path closed')
    check('...with the solution path open, the path', await page.ev(VIEW), 'game')
    await back(page)
    await shows(page, 'home')
    check('...and then it goes back', await page.ev('SU.inspect().here.trail.length'), 0)
    # Forward with a dialog open closes it and stays
    await press(page, '#su-helpbtn')
    await need(page, "document.getElementById('su-help').open", 'the Help')
    await forward(page)
    await need(page, f"!document.getElementById('su-help').open && {STILL}", 'the Help closed')
    check('Forward with a dialog open closes it and stays', await page.ev(VIEW), 'home')
    await forward(page)
    await shows(page, 'game')
    check('...and Forward again goes on', await page.ev(f'{GAME}.level'), 2)
    # loaded again, the page shows what it showed
    i = await page.ev(f"{GAME}.values.indexOf('.')")
    await put(page, i, await page.ev(f'{GAME}.solution[{i}]'))
    n = await page.ev(f'{GAME}.n')

    async def reload():
        await page.ev('(window.__old = true, location.reload(), true)')
        await need(page, f'!window.__old && {READY}', 'the page loaded again')
    await reload()
    await shows(page, 'game')
    check('a game loaded again is on the board, its digit in it', [await page.ev(f'{GAME}.n'), await page.ev(f"{GAME}.values[{i}] !== '.'")], [n, True])
    await back(page)
    await shows(page, 'home')
    check('...with home behind it', await page.ev('SU.inspect().here.trail.length'), 0)
    await press(page, '#su-tile-daily')
    await need(page, "document.querySelectorAll('.su-daily-card').length === 3", 'the day\'s puzzles')
    day = await page.ev("(document.querySelector('.su-cal-day:not(.is-off):not(.is-today)') || document.querySelector('.su-cal-day.is-today')).dataset.day")
    await press(page, f'[data-day="{day}"]')
    await need(page, f"SU.inspect().dailyDay === '{day}'", 'another day')
    await reload()
    await shows(page, 'daily')
    check('another day\'s puzzles, loaded again', await page.ev('SU.inspect().dailyDay'), day)
    # a link put over the page's address
    await page.call('Page.navigate', {'url': f'{URL}#lib=2-7'}, session=page.sid)
    await need(page, f'{VIEW} === "game" && {GAME}.n === 7 && {STILL}', 'the puzzle of the link')
    check('a link put in the address of the open page opens its puzzle', [await page.ev(f'{GAME}.level'), await page.ev('location.href')], [2, URL])
    await back(page)
    await shows(page, 'daily')
    check('...with what the page showed behind it', await page.ev(VIEW), 'daily')
    await page.call('Page.navigate', {'url': f'{URL}#g=AAAABBBBCCCCDDDDEEEEFFFF'}, session=page.sid)
    check('a link cut short says so, and the page stays', [await said(page, 'That link is cut short or changed, and cannot be opened.'), await page.ev(VIEW), await page.ev('location.href')], [True, 'daily', URL])
    # a link while something is open: a dialog over the solution path, then the card at the end of a game
    await start(page, P1, level=2)
    await menu(page, 'analysis')
    await need(page, '!!SU.inspect().path', 'the solution path')
    await menu(page, 'help')
    await need(page, "document.getElementById('su-help').open", 'Help')
    await page.call('Page.navigate', {'url': f'{URL}#lib=2-8'}, session=page.sid)
    await need(page, f'{VIEW} === "game" && {GAME}.n === 8 && {STILL}', 'the puzzle of the link')
    check('a link with a dialog and the path open: they make way for its puzzle', [await page.ev("!!document.querySelector('dialog[open]')"), await page.ev('SU.inspect().path')], [False, None])
    await page.ev('SU.test.solveAll()')
    await solved_card(page)
    await page.call('Page.navigate', {'url': f'{URL}#lib=2-9'}, session=page.sid)
    await need(page, f'{GAME}.n === 9 && {STILL}', 'the puzzle of the link')
    check('...with the card at the end of a game open: it goes too', await page.ev("document.getElementById('su-solved').open"), False)
    # two links, one after the other: the first of them the quicker to come, and the slower
    await start(page, library(2, 1, skip=6)[0], level=2, kind='own')
    await put(page, await page.ev(f"{GAME}.values.indexOf('.')"), '5')
    # (the game as it stands, but by the library's number, which has to be looked up)
    link = await page.ev("(() => { const g = SU.inspect().game, n = (s) => [...s].map((c) => +c || 0); return '#g=' + SU_RECORD.packPosition({ level: 2, n: 7, secs: 60, givens: n(g.givens), values: n(g.values), notes: g.notes }); })()")
    for first, then, want in (('#lib=3-5', link, [2, 7]), (link, '#lib=3-5', [3, 5])):
        await seed(page, None)
        await page.ev("""(() => { const was = window.fetch; window.fetch = async (u, ...a) => { const r = await was(u, ...a); await new Promise((f) => setTimeout(f, /l2-00/.test(u) ? 900 : /l3-00/.test(u) ? 300 : 0)); return r; };
          location.hash = %s; setTimeout(() => { location.hash = %s; }, 30); return true; })()""" % (json.dumps(first), json.dumps(then)))
        await need(page, f'{VIEW} === "game"', 'a puzzle of the links')
        await need(page, '(window.__came = window.__came || performance.now()) && performance.now() - window.__came > 1000', 'a second more')
        check('a link put there while the puzzle of another is on its way: the last one counts, whichever comes first', await page.ev(f'[{GAME}.level, {GAME}.n]'), want)
    # a game solved does not come back over another
    await start(page, P1, level=2)
    await page.ev(f"(SU.test.solveAll(), SU.test.start('{library(3, 1)[0]}', {{ level: 3 }}), window.__t = performance.now(), true)")
    await need(page, 'performance.now() - window.__t > 1300', 'the time of the card')
    check('another game begun while the card is on its way: the card stays away', await page.ev("document.getElementById('su-solved').open"), False)


async def part_held(page):
    """A digit held, a key held down, and the keys that do the same."""
    await open_tab(page)
    await start(page, P1)
    lock = 'SU.inspect().lock'
    five = [i for i in range(81) if S1[i] == '5']
    empty5 = [i for i in five if P1[i] == '0']
    await press(page, '#su-pad [data-d="5"]')
    check('a digit pressed with no cell picked is held', [await page.ev(lock), await page.ev("document.querySelector('#su-pad [data-d=\"5\"]').classList.contains('is-lock')")], [5, True])
    for i in empty5[:-1]:
        await press(page, cell(i))
    check('...and goes in each cell tapped', await page.ev(f"[{','.join(map(str, empty5[:-1]))}].every((i) => {GAME}.values[i] === '5')"), True)
    await press(page, cell(empty5[-1]))
    await need(page, f"{GAME}.values[{empty5[-1]}] === '5'", 'the ninth 5')
    check('at its ninth it is let go: there is no room for another', await page.ev(lock), 0)
    await press(page, '#su-pad [data-d="1"]')
    clue = P1.index('9')
    await press(page, cell(clue))
    check('a clue tapped is another digit taken up', await page.ev(lock), 9)
    await key(page, 'ArrowRight')
    check('an arrow key lets go of it, and goes to a cell', [await page.ev(lock), await page.ev('SU.inspect().sel') >= 0], [0, True])
    # a key held down does what Shift does
    a = P1.index('0')
    await press(page, cell(a))
    x, y = await spot(page, '#su-pad [data-d="4"]')
    mouse = {'x': x, 'y': y, 'button': 'left', 'clickCount': 1}
    await page.call('Input.dispatchMouseEvent', dict(mouse, type='mousePressed', buttons=1), session=page.sid)
    check('a digit\'s key held down: a note of it', await until(page, f'{GAME}.notes[{a}] === 8', limit=20), True)
    await page.call('Input.dispatchMouseEvent', dict(mouse, type='mouseReleased', buttons=0), session=page.sid)
    await frames(page, 3)
    check('...and nothing more when it is let go', await page.ev(f'[{GAME}.notes[{a}], {GAME}.values[{a}]]'), [8, '.'])
    await press(page, '#su-pad [data-d="4"]')
    check('...pressed again and let go at once: the digit', await page.ev(f'{GAME}.values[{a}]'), '4')
    await key(page, 'Backspace')
    await key(page, '7', SHIFT)
    check('Shift and a digit: a note', await page.ev(f'[{GAME}.notes[{a}], {GAME}.values[{a}]]'), [64, '.'])
    await press(page, '#su-notes')
    await key(page, '7', SHIFT)
    check('...while notes are written too', await page.ev(f'[{GAME}.notes[{a}], {GAME}.values[{a}]]'), [0, '.'])
    await page.call('Input.dispatchMouseEvent', dict(mouse, type='mousePressed', buttons=1), session=page.sid)
    check('...where a key held down is the digit itself', await until(page, f"{GAME}.values[{a}] === '4'", limit=20), True)
    await page.call('Input.dispatchMouseEvent', dict(mouse, type='mouseReleased', buttons=0), session=page.sid)
    await frames(page, 3)
    check('...once', await page.ev(f'[{GAME}.notes[{a}], {GAME}.values[{a}]]'), [0, '4'])
    await press(page, '#su-notes')
    # with the setting on, the cells where a held digit cannot go are shaded
    await seed(page, blank_store(settings={'shade': True}))
    await start(page, P1)
    await press(page, '#su-pad [data-d="5"]')
    await frames(page)
    may = [i for i in range(81) if P1[i] == '0' and not any(P1[j] == '5' for j in range(81)
           if j != i and (j // 9 == i // 9 or j % 9 == i % 9 or (j // 27 == i // 27 and j % 9 // 3 == i % 9 // 3)))]
    check('with the setting on: shaded where the held digit cannot go', await page.ev("[...document.querySelectorAll('#su-board .su-cell:not(.is-dim)')].map((c) => +c.dataset.cell)"
                                                                                     ".filter((i) => SU.inspect().game.values[i] === '.').sort((a, b) => a - b)"), may)
    await key(page, 'Escape')
    check('...and let go, none is', await page.ev("document.querySelectorAll('#su-board .is-dim').length"), 0)
    # a button pressed by the mouse does not take the next key
    await start(page, P1)
    await press(page, '#su-fillnotes')
    await key(page, ' ')
    check('Fill in notes by the mouse, then the space bar: notes on, and nothing filled in again', await page.ev(f"[SU.inspect().mode, {GAME}.undo, document.activeElement === document.body]"), ['notes', 1, True])
    await key(page, ' ')
    # the browser's own keys are left to it
    await page.ev("(window.__left = [], window.addEventListener('keydown', (e) => window.__left.push(!e.defaultPrevented)), true)")
    await start(page, P1)
    await press(page, cell(2))
    await key(page, 'ArrowLeft', ALT)
    await key(page, '5', CTRL)
    check('Alt and an arrow, and Ctrl and a digit, are the browser\'s: nothing happens on the board', [await page.ev('SU.inspect().sel'), await page.ev(f'{GAME}.values[2]'), await page.ev('window.__left')], [2, '.', [True, True]])


async def part_colours(page):
    """Colours, on cells and on the notes of one digit."""
    await open_tab(page)
    await start(page, P1)
    # digits: cell 2 may be 1, 2, 4; cell 3 has 2, 6
    has = "((i, c) => document.querySelector(`#su-board .su-cell[data-cell=\"${i}\"]`).classList.contains(c))"
    note = "((i, d, c) => document.querySelector(`#su-board .su-cell[data-cell=\"${i}\"] .su-m[data-d=\"${d}\"]`).classList.contains(c))"
    await press(page, cell(2))
    await press(page, '#su-colour')
    await press(page, '#su-swatches [data-k="1"]')
    check('a colour with a cell picked goes on the cell', await page.ev(f"[{has}(2, 'k1'), SU.inspect().brush]"), [True, None])
    await press(page, '#su-swatches [data-k="1"]')
    check('...and off again', await page.ev(f"{has}(2, 'k1')"), False)
    await key(page, 'Escape')
    await need(page, 'SU.inspect().sel < 0', 'no cell picked')
    await press(page, '#su-swatches [data-k="3"]')
    check('with none picked it is held', await page.ev("[SU.inspect().brush, document.querySelector('#su-swatches [data-k=\"3\"]').getAttribute('aria-pressed')]"), [3, 'true'])
    for i in (3, 5, 8):
        await press(page, cell(i))
    check('...and goes on each cell tapped', await page.ev(f"[3, 5, 8].map((i) => {has}(i, 'k3'))"), [True, True, True])
    await press(page, cell(5))
    check('...a cell tapped again loses it', await page.ev(f"{has}(5, 'k3')"), False)
    await press(page, '#su-swatches [data-k="3"]')
    check('...until it is pressed again', await page.ev('SU.inspect().brush'), None)
    # one digit's notes
    await press(page, '#su-fillnotes')
    await press(page, '#su-paint [data-paint="2"]')
    check('the notes of a digit chosen: they light up', await page.ev(f"[SU.inspect().paint, {note}(2, 2, 'n-focus'), {note}(2, 4, 'n-focus')]"), [2, True, False])
    await press(page, '#su-swatches [data-k="4"]')
    await press(page, cell(2))
    await press(page, cell(3))
    check('a colour goes on that note, and on no other', await page.ev(f"[{note}(2, 2, 'mk4'), {note}(3, 2, 'mk4'), {note}(2, 4, 'mk4'), {has}(2, 'k4')]"), [True, True, False, False])
    without = await page.ev(f'{GAME}.notes.findIndex((m, i) => m && !(m & 2) && {GAME}.values[i] === ".")')
    await press(page, cell(without))
    check('...a cell without the note says so', await said(page, 'There is no note of 2 there.'), True)
    await written(page)
    await until(page, f"Object.values({KEPT}.games)[0].marks.length > 80", limit=20)
    await page.ev('(window.__old = true, location.reload(), true)')
    await need(page, f'!window.__old && {READY} && {VIEW} === "game"', 'the game loaded again')
    check('they are kept with the game', await page.ev(f"[{note}(2, 2, 'mk4'), {note}(3, 2, 'mk4'), {has}(3, 'k3')]"), [True, True, True])
    # a note that goes takes its colour along
    await press(page, cell(2))
    await key(page, '2', SHIFT)
    await key(page, '2', SHIFT)
    check('a note taken away and written again is a plain one', await page.ev(f"[({GAME}.notes[2] & 2) > 0, {note}(2, 2, 'mk4')]"), [True, False])
    await key(page, 'z', CTRL)
    await key(page, 'z', CTRL)
    check('...and Undo brings the colour back', await page.ev(f"{note}(2, 2, 'mk4')"), True)
    await key(page, 'c')
    await press(page, '#su-clearcolours')
    check('all the colours taken away', await page.ev(f"[{GAME}.marks.some(Boolean), {GAME}.colours]"), [False, '0' * 81])
    await key(page, 'z', CTRL)
    check('...as one move', await page.ev(f"[{note}(2, 2, 'mk4'), {note}(3, 2, 'mk4'), {has}(3, 'k3'), {has}(8, 'k3')]"), [True, True, True, True])
    # by the keys
    await key(page, 'Escape')
    await key(page, 'Escape')
    if await page.ev("SU.inspect().mode !== 'colour'"):
        await key(page, 'c')
    await press(page, cell(10))
    await key(page, '6')
    check('1 to 6 are the colours', await page.ev(f"{has}(10, 'k6')"), True)
    await key(page, '4', SHIFT)
    check('Shift and a digit chooses its notes', await page.ev('SU.inspect().paint'), 4)
    await key(page, '4', SHIFT)
    check('...and the cells again', await page.ev('SU.inspect().paint'), 0)
    await press(page, '#su-paint [data-paint="0"]')
    await page.ev("(document.querySelector('#su-paint [data-paint=\"0\"]').focus(), true)")
    await key(page, 'ArrowRight')
    check('the arrow keys go from choice to choice there', await page.ev("[SU.inspect().paint, document.activeElement.dataset.paint]"), [1, '1'])
    await key(page, 'ArrowLeft')
    await key(page, 'ArrowLeft')
    check('...round the end', await page.ev("[SU.inspect().paint, document.activeElement.dataset.paint]"), [9, '9'])


async def part_mistakes(page):
    """What is said about wrong digits and what is done about them, and the names in the words of a hint."""
    await open_tab(page)
    await start(page, P1)
    wrong = "((i) => document.querySelector(`#su-board .su-cell[data-cell=\"${i}\"]`).classList.contains('is-wrong'))"
    # right, wrong, right: 2 -> 4, 3 -> 2 (is 6), 5 -> 8
    await put(page, 2, '4')
    await put(page, 3, '2')
    await put(page, 5, '8')
    await menu(page, 'check')
    check('Check the board: one digit is wrong, marked, with what can be done about it',
          [await text_of(page, '#su-hint-title'), await page.ev(f'[2, 3, 5].map({wrong})'), await page.ev("[...document.querySelectorAll('#su-hint-extra button')].map((b) => b.textContent)")],
          ['One digit is wrong', [False, True, False], ['Take it away', 'Back to before it went wrong']])
    await press(page, '#su-hint-extra button:nth-child(1)')
    check('taken away: only that one', await page.ev(f'[2, 3, 5].map((i) => {GAME}.values[i])'), ['4', '.', '8'])
    await key(page, 'z', CTRL)
    check('...and brought back by Undo, marked as it is still wrong', await page.ev(f"[{GAME}.values[3], {wrong}(3)]"), ['2', True])
    await press(page, cell(3))
    await key(page, '6')
    check('put right, it is not marked', await page.ev(f"[{GAME}.values[3], {wrong}(3)]"), ['6', False])
    await key(page, 'z', CTRL)
    await key(page, 'z', CTRL)
    await key(page, 'z', CTRL)
    check('...nor is a right digit after Undo', await page.ev(f"[{GAME}.values[3], {wrong}(3), {GAME}.values[2], {wrong}(2)]"), ['.', False, '4', False])
    await put(page, 3, '2')
    await put(page, 5, '8')
    await put(page, 6, '1')
    await menu(page, 'check')
    check('two wrong: so many', [await text_of(page, '#su-hint-title'), await page.ev("document.querySelector('#su-hint-extra button').textContent")], ['2 digits are wrong', 'Take them away'])
    await press(page, '#su-hint-extra button:nth-child(2)')
    check('back to before it went wrong: the board as it was before the first of them', await page.ev(f'[2, 3, 5, 6].map((i) => {GAME}.values[i])'), ['4', '.', '.', '.'])
    check('...and how far that was', await said(page, 'The board as it was 3 moves ago, before the first mistake. Undo brings the moves back.'), True)
    await key(page, 'z', CTRL)
    check('...one move, that Undo takes back', await page.ev(f'[2, 3, 5, 6].map((i) => {GAME}.values[i])'), ['4', '2', '8', '1'])
    # a hint with a wrong digit on the board is about that
    await press(page, '#su-hintbtn')
    check('a hint with a wrong digit on the board is about the digit, and offers the way back',
          [await page.ev('SU.inspect().hint.t'), await page.ev("[...document.querySelectorAll('#su-hint-extra button')].map((b) => b.textContent)")], ['mistake', ['Back to before it went wrong']])
    await press(page, '#su-hint-extra button')
    check('...taken: no wrong digit is left', await page.ev(f"[...{GAME}.values].every((d, i) => d === '.' || d === {GAME}.solution[i])"), True)
    # the names in the words
    await press(page, '#su-hintbtn')
    for k in (2, 3, 4):
        await press(page, '#su-hint-more')
        await need(page, f'SU.inspect().hint.level === {k}', f'step {k} of the hint')
    place = (await state(page))['hint']['place'][0][0]
    k = await page.ev(f"[...document.querySelectorAll('#su-hint-text .su-ref')].findIndex((r) => r.dataset.cells === '{place}')")
    check('the cell a hint is about is a name in its words', k >= 0, True)
    x, y = await page.ev(f"(() => {{ const r = document.querySelectorAll('#su-hint-text .su-ref')[{k}].getClientRects()[0]; return [r.left + r.width / 2, r.top + r.height / 2]; }})()")
    ringed = "[...document.querySelectorAll('#su-board .is-ref')].map((c) => +c.dataset.cell)"
    await page.call('Input.dispatchMouseEvent', {'type': 'mouseMoved', 'x': x, 'y': y}, session=page.sid)
    check('...and pointed at, it is ringed on the board', await settle(page, ringed, [place], limit=20), [place])
    await page.call('Input.dispatchMouseEvent', {'type': 'mouseMoved', 'x': 5, 'y': 5}, session=page.sid)
    check('...and no longer when the mouse has gone', await settle(page, ringed, [], limit=20), [])
    n = await page.ev(f'{GAME}.hints')
    await press(page, '#su-hint-close')
    await press(page, '#su-hintbtn')
    check('the same hint asked for again is not counted again', await page.ev(f'{GAME}.hints'), n)
    await press(page, '#su-hint-apply' if await page.ev("!document.getElementById('su-hint-apply').hidden") else '#su-hint-more')
    if await page.ev('SU.inspect().hint !== null'):
        await press(page, '#su-hint-apply')
    check('Do it: the digit is placed', await page.ev(f"{GAME}.values[{place}] === {GAME}.solution[{place}]"), True)
    # with a finger
    await size(page, 390, 664, True)
    await tap(page, '#su-hintbtn')
    for k in (2, 3, 4):
        await tap(page, '#su-hint-more')
        await need(page, f'SU.inspect().hint.level === {k}', f'step {k} of the hint')
    name = await page.ev("(() => { const r = document.querySelector('#su-hint-text .su-ref'); r.id = 'the-name'; return r.dataset.cells.split(' ').map(Number); })()")
    await tap(page, '#the-name')
    check('a name tapped is ringed, till it is tapped again', await settle(page, ringed, sorted(name), limit=20), sorted(name))
    await tap(page, '#the-name')
    check('...and then not', await settle(page, ringed, [], limit=20), [])
    # the whole step at once
    await size(page, 1280, 800)
    await seed(page, blank_store(settings={'hintStyle': 'all'}))
    await start(page, library(4, 1, skip=300)[0], level=4)
    await press(page, '#su-hintbtn')
    check('with the setting, the whole step at once: its pattern and what comes of it',
          [await page.ev('SU.inspect().hint.level'), await page.ev("document.querySelectorAll('#su-hint-text br').length > 0"), await page.ev("document.getElementById('su-hint-more').hidden")], [4, True, True])
    # a save point with a wrong digit in it, and the game begun again
    await seed(page, None)
    await start(page, P1, level=2)
    await put(page, 2, '9')
    await menu(page, 'save')
    await press(page, cell(2))
    await key(page, 'Backspace')
    await menu(page, 'back')
    check('back at a save point with a wrong digit in it: the digit is there, and is not counted once more', await page.ev(f'[{GAME}.values[2], {GAME}.mistakes]'), ['9', 1])
    await key(page, 'n')
    await need(page, "SU.inspect().mode === 'notes'", 'notes mode')
    await menu(page, 'restart')
    await answer(page, 'Yes')
    check('Start again: nothing of the first time is left, not its save point either, nor its notes mode',
          await page.ev(f"[{GAME}.values === {GAME}.givens, {GAME}.mistakes, {GAME}.save, SU.inspect().mode]"), [True, 0, False, 'pen'])
    # every single at once: a few notes made by hand are not all there is for their cells
    for i in (2, 18):       # the two cells of the first box that can have a 1
        await press(page, cell(i))
        await key(page, '1', SHIFT)
    await need(page, f'{GAME}.notes[2] === 1 && {GAME}.notes[18] === 1', 'the two notes')
    await menu(page, 'singles')
    await until(page, f'{GAME}.done', limit=20)
    off = f"[...{GAME}.values].filter((d, i) => d !== '.' && d !== {GAME}.solution[i]).length"
    check('Place every single, with a digit noted in the two cells of a box that can have it: all that is placed is right, and the puzzle is solved', await page.ev(f'[{off}, {GAME}.mistakes, {GAME}.done]'), [0, 0, True])
    # ...but notes in every cell count as they stand
    await seed(page, None)
    await start(page, library(5, 1)[0], level=5)
    await press(page, '#su-fillnotes')
    await menu(page, 'singles')
    await frames(page, 3)
    g = (await state(page))['game']
    i = next(k for k in range(81) if g['values'][k] == '.' and g['notes'][k] != 1 << (int(g['solution'][k]) - 1))
    await press(page, cell(i))
    for d in '123456789':
        if g['notes'][i] >> (int(d) - 1) & 1 and d != g['solution'][i]:
            await key(page, d, SHIFT)
    await need(page, f"{GAME}.values[{i}] === '.' && {GAME}.notes[{i}] === {1 << (int(g['solution'][i]) - 1)}", 'the one note left')
    await menu(page, 'singles')
    check('...with notes in every cell and all but one taken out of one of them, its digit is a single', [await settle(page, f'{GAME}.values[{i}]', g['solution'][i], limit=20), await page.ev(off)], [g['solution'][i], 0])


async def part_path(page):
    """The solution path, and every step from here."""
    await open_tab(page)
    p = library(6, 1, skip=500)[0]
    await start(page, p, level=6)
    solution = await page.ev(f'{GAME}.solution')
    # the puzzle's own first digit, which leaves its hard steps to come
    a = await page.ev(f"SU_LOGIC.nextStep(SU_LOGIC.makeState(SU_CORE.parse('{p}'))).place[0][0]")
    await put(page, a, solution[a])
    b = await page.ev(f"{GAME}.values.indexOf('.')")
    bad = '1' if solution[b] != '1' else '2'
    await put(page, b, bad)
    await press(page, '#su-analysis')
    await need(page, 'SU.inspect().path !== null', 'the path')
    say = await text_of(page, '#su-analysis-summary')
    s = await state(page)
    check('with a wrong digit on the board: the digit is left out and said so, and the path is there', [say.startswith('One wrong digit on the board is left out here.'), s['path']['steps'] > 40], [True, True])
    check('opening it in a game is one hint', s['game']['hints'], 1)
    await press(page, '#su-steps .su-step[data-k="9"]')
    s = await state(page)
    check('a step pressed is shown on the board, its words beside it', [s['preview']['k'], await text_of(page, '#su-step-of'), len(await text_of(page, '#su-step-text')) > 20], [9, f'10 of {s["path"]["steps"]}', True])
    shown = "document.querySelectorAll('#su-board .su-cell .su-v:not(:empty)').length"
    ten = await page.ev(shown)
    await key(page, 'ArrowRight')
    await key(page, 'ArrowDown')
    check('the arrow keys go from step to step', await page.ev('SU.inspect().preview.k'), 11)
    check('...the step in sight in the list', await page.ev("(() => { const b = document.querySelector('#su-steps [aria-current=\"true\"]').getBoundingClientRect(), s = document.getElementById('su-steps-scroll').getBoundingClientRect();"
                                                           " return b.top >= s.top - 1 && b.bottom <= s.bottom + 1; })()"), True)
    check('...and the board as it is by then', await page.ev(shown) >= ten, True)
    await key(page, 'End')
    check('...End, the last', await page.ev('SU.inspect().preview.k === SU.inspect().path.steps - 1'), True)
    await key(page, 'Home')
    check('...Home, the first', await page.ev('SU.inspect().preview.k'), 0)
    k = await page.ev("[...document.querySelectorAll('#su-steps .su-step')].findIndex((x) => /\\u2212/.test(x.querySelector('small').textContent))")
    await press(page, f'#su-steps .su-step[data-k="{k}"]')
    before = await page.ev(f'{GAME}.values')
    await press(page, '#su-step-use')
    s = await state(page)
    filled = sum(c != '.' for c in s['game']['values'])
    check('Play from here: the board as it is before that step, all of it right, with the notes that matter',
          [s['path'], filled >= sum(c != '.' for c in before) - 1, all(c == '.' or c == solution[i] for i, c in enumerate(s['game']['values'])), any(s['game']['notes'])], [None, True, True, True])
    check('...and says so', await said(page, f'The board as it is before step {k + 1}. Undo takes you back.'), True)
    await key(page, 'z', CTRL)
    check('...one move, that Undo takes back', await page.ev(f'{GAME}.values'), before)
    # every step from here
    await press(page, '#su-analysis')
    check('opened again in another position: another hint; in the same, none', await page.ev(f'{GAME}.hints'), 1)
    await press(page, '#su-analysis-tabs [data-tab="all"]')
    s = await state(page)
    check('every step there is here', [s['path']['tab'], s['path']['steps'] > 3, (await text_of(page, '#su-analysis-summary')).endswith('steps found')], ['all', True, True])
    k = await page.ev("[...document.querySelectorAll('#su-steps .su-step')].findIndex((x) => / = \\d$/.test(x.querySelector('small').textContent))")
    await press(page, f'#su-steps .su-step[data-k="{k}"]')
    name = await text_of(page, f'#su-steps .su-step[data-k="{k}"] small')
    await press(page, '#su-step-use')
    r, c, d = name[1], name[3], name[-1]
    check('one of them done: its digit is placed, and the wrong one is gone', [await page.ev(f'{GAME}.values[{(int(r) - 1) * 9 + int(c) - 1}]'), await page.ev(f'{GAME}.values[{b}]') != bad], [d, True])
    check('...and the path is closed', await page.ev('SU.inspect().path'), None)
    # it goes with its game
    await press(page, '#su-analysis')
    await press(page, '#su-steps .su-step[data-k="2"]')
    await key(page, 'Escape')
    check('Escape: from a step to the list', await page.ev('[SU.inspect().preview, SU.inspect().path !== null]'), [None, True])
    await start(page, P1, level=2)
    check('another game begun: the path of the last one is closed', [await page.ev('SU.inspect().path'), await page.ev("document.getElementById('su-analysis-panel').hidden")], [None, True])
    await page.ev('SU.test.solveAll()')
    await solved_card(page)
    await press(page, '#su-solved-path')
    await need(page, 'SU.inspect().path !== null', 'the path of the game solved')
    check('of a game solved: the whole path, from the start, with nothing to play from',
          [await page.ev("document.getElementById('su-analysis-tabs').hidden"), await page.ev('SU.inspect().path.steps > 40')], [True, True])
    await press(page, '#su-steps .su-step[data-k="0"]')
    check('...its steps are shown', [await page.ev(shown) - await page.ev("document.querySelectorAll('#su-board .h-place').length"), await page.ev("document.getElementById('su-step-use').hidden")], [30, True])


async def part_share(page):
    """The link and the code of a puzzle, from its start and as it stands, and a time to beat."""
    await open_tab(page)
    await load(page, f'{URL}#lib=3-12')
    await need(page, f'{VIEW} === "game" && {GAME}.n === 12', 'the puzzle')
    await menu(page, 'share')
    link = "document.getElementById('su-share-link').value"
    check('the link of a library puzzle is its number, and its code is drawn',
          [await page.ev(link), await page.ev("document.querySelectorAll('#su-share-qr svg').length"), await page.ev("document.querySelector('[data-share=\"now\"]').disabled")], [f'{URL}#lib=3-12', 1, True])
    await press(page, '#su-share-send')
    check('Share hands it to the device', await settle(page, 'window.__shared', [{'title': 'Sudoku', 'text': 'Medium #12', 'url': f'{URL}#lib=3-12'}], limit=20), [{'title': 'Sudoku', 'text': 'Medium #12', 'url': f'{URL}#lib=3-12'}])
    await press(page, '#su-share-copy')
    check('Copy the link copies it, and says so on its button', [await settle(page, 'window.__clip.text', f'{URL}#lib=3-12', limit=20), await until(page, "document.getElementById('su-share-copy').textContent === 'Link copied.'", limit=20)], [f'{URL}#lib=3-12', True])
    await press(page, '#su-share [data-close]')
    # as it stands
    i = await page.ev(f"{GAME}.values.indexOf('.')")
    d = await page.ev(f'{GAME}.solution[{i}]')
    await put(page, i, d)
    j = await page.ev(f"{GAME}.values.indexOf('.', {i} + 1)")
    await press(page, cell(j))
    await key(page, '1', SHIFT)
    await key(page, '9', SHIFT)
    await need(page, f'{GAME}.elapsed > 1000', 'a second played')
    await menu(page, 'share')
    small = await page.ev("document.querySelector('#su-share-qr svg').innerHTML.length")
    await press(page, '[data-share="now"]')
    url = await page.ev(link)
    check('as it stands: another link, and another code', [url.startswith(f'{URL}#g='), len(url) < 220, await page.ev("document.querySelector('#su-share-qr svg').innerHTML.length") > small], [True, True, True])
    s = await state(page)
    # on another device: nothing kept there
    await seed(page, None, url=url)
    await need(page, f'{VIEW} === "game" && !!{GAME}', 'the game of the link')
    o = await state(page)
    check('opened on another device: the library\'s puzzle, its digits, its notes and its time',
          [o['game']['n'], o['game']['level'], o['game']['values'] == s['game']['values'], o['game']['notes'] == s['game']['notes'], abs(o['game']['elapsed'] - s['game']['elapsed']) < 3000 and o['game']['elapsed'] >= 1000],
          [12, 3, True, True, True])
    await key(page, 'z', CTRL)
    check('...what was done there is one move', await page.ev(f'{GAME}.values === {GAME}.givens'), True)
    await key(page, 'z', CTRL | SHIFT)
    check('...and brought back by Redo', await page.ev(f'{GAME}.values[{i}]'), d)
    await written(page)
    await load(page, url)
    await need(page, f'{VIEW} === "game"', 'the game of the link')
    check('the same link again, nothing done since: carried on, with no question', [await said(page, 'Carried on where you left it.'), await page.ev("document.getElementById('su-ask').open")], [True, False])
    # in progress on both
    k = await page.ev(f"[...{GAME}.values].lastIndexOf('.')")
    await put(page, k, await page.ev(f'{GAME}.solution[{k}]'))
    mine = await page.ev(f'{GAME}.values')
    await written(page)
    await load(page, url)
    await need(page, "document.getElementById('su-ask').open", 'the question')
    check('in progress here as well: the page asks which one goes on', await text_of(page, '#su-ask-title'), 'This puzzle is in progress here')
    await answer(page, 'The one here')
    await need(page, f'{VIEW} === "game"', 'the game')
    check('...the one here', await page.ev(f'{GAME}.values'), mine)
    await load(page, url)
    await answer(page, 'The one in the link')
    await need(page, f'{VIEW} === "game"', 'the game')
    check('...the one in the link', await page.ev(f'{GAME}.values'), s['game']['values'])
    # two boards of it are here, as when it was gone on with on two devices at the same time: the question is about the one played last
    await written(page)
    kept = await page.ev(KEPT)
    last = {**kept['games']['lib:3:12'], 'id': 'lib:3:12~x', 'values': mine}
    first = {**last, 'id': 'lib:3:12', 'values': f"{s['game']['givens'][:k]}{mine[k]}{s['game']['givens'][k + 1:]}"}
    await seed(page, {**kept, 'games': {g['id']: g for g in (first, last)}, 'current': last['id']}, url=url)
    await answer(page, 'The one in the link')
    await need(page, f'{VIEW} === "game"', 'the game')
    await written(page)
    check('two games of it here: the one in the link takes the place of the one that was asked about, and of no other',
          await page.ev(f'Object.values({KEPT}.games).map(g => g.values).sort()'), sorted([first['values'], s['game']['values']]))
    # any other puzzle by its cells
    await start(page, P1, level=2)
    await menu(page, 'share')
    check('a puzzle that is not the library\'s: its cells', await page.ev(link), f'{URL}#p={P1}')
    await press(page, '#su-share [data-close]')
    # a time to beat
    await seed(page, None, url=f'{URL}#p={P1}&t=100')
    await need(page, f'{VIEW} === "game"', 'the puzzle of the link')
    check('a link with a time: the time to beat is said', [await said(page, 'A time to beat: 1:40.'), await page.ev(f'{GAME}.beat')], [True, 100])
    await put(page, 2, '4')
    await written(page)
    await page.ev('(window.__old = true, location.reload(), true)')
    await need(page, f'!window.__old && {READY} && {VIEW} === "game"', 'the game loaded again')
    check('...and kept with the game', await page.ev(f'{GAME}.beat'), 100)
    await page.ev('SU.test.solveAll()')
    await solved_card(page)
    words = await text_of(page, '#su-solved-beat')
    check('solved in less: by how much', [words.startswith('You were sent 1:40 to beat, and beat it by 1:'), await page.ev("document.getElementById('su-solved-beat').hidden")], [True, False])
    await page.ev('(window.__shared.length = 0, true)')
    await press(page, '#su-solved-share')
    await need(page, 'window.__shared.length === 1', 'the result shared')
    got = await page.ev('window.__shared[0]')
    secs = await page.ev(f'{KEPT}.history.slice(-1)[0].secs')
    check('the result shared: a link with one\'s own time to beat', got['url'], f'{URL}#p={P1}&t={secs}')
    await seed(page, None, url=f'{URL}#p={P1}&t=1')
    await need(page, f'{VIEW} === "game" && {GAME}.elapsed > 1600', 'two seconds gone')
    await page.ev('SU.test.solveAll()')
    await solved_card(page)
    check('solved in more: the time it was', await text_of(page, '#su-solved-beat'), 'The time to beat was 0:01.')
    # links of a puzzle that lead to none
    got, want = {}, {}
    for part in ('#lib=3-20000', '#lib=3-0', '#lib=9-1', '#p=123', '#p='):
        await load(page, URL + part)
        got[part] = [await said(page, 'That link is cut short or changed, and cannot be opened.'), await page.ev(VIEW), await page.ev('location.href')]
        want[part] = [True, 'home', URL]
    check('a number that the level has not, a level there is not, a puzzle cut short: each is said to be a link that cannot be opened', got, want)
    await load(page, f'{URL}#p={S1}')
    await shows(page, 'create')
    check('a link of a grid with a digit in every cell: said so, and it is where a puzzle is typed in', [await said(page, FULL), await page.ev('SU.inspect().create.values'), await page.ev(GAME)], [True, S1, None])
    link = await page.ev("(() => { const n = [...'%s'].map(Number); return '#g=' + SU_RECORD.packPosition({ level: 0, n: 0, secs: 60, givens: n, values: n, notes: new Array(81).fill(0) }); })()" % S1)
    await load(page, URL + link)
    check('...and of a game of one', [await said(page, FULL), await page.ev(VIEW), await page.ev(GAME)], [True, 'home', None])


async def part_lessons(page):
    """The lessons for you, and mixed practice."""
    await open_tab(page, store=blank_store(asked={'xWing': 4, 'nakedSubsets': 2, 'bigFish': 1}))
    await press(page, '#su-tile-train')
    await shows(page, 'train')
    check('what hints were asked for most comes first, twice or more', await page.ev("[...document.querySelectorAll('#su-foryou .su-lessoncard')].map((b) => b.dataset.lesson)"), ['xWing', 'nakedSubsets'])
    check('each level with two lessons or more has its mixed practice', await page.ev("[...document.querySelectorAll('.is-mixed')].map((b) => b.dataset.lesson).length") >= 5, True)
    await press(page, '[data-lesson="mixed3"]')
    await need(page, 'SU.inspect().practice !== null', 'the practice')
    s = await state(page)
    # (a step's own name: a naked pair may be a locked one)
    name = await page.ev('SU.inspect().practice.name')
    check('mixed practice begins at once, and does not tell the technique',
          [await text_of(page, '#su-title'), name in await text_of(page, '#su-practice-task'), await text_of(page, '#su-practice-task')], ['Mixed practice', False, 'Find the next step, and do what it does.'])
    # a candidate no step removes
    steps = await page.ev('SU.test.practiceAnswer()')
    gone = {(i, d) for st in steps for i, d in st['elim']}
    notes = await page.ev("[...document.querySelectorAll('#su-lesson-boardhost .su-cell')].map((c) => [+c.dataset.cell, [...c.querySelectorAll('.su-m')].map((m) => m.textContent).filter(Boolean)]).filter((x) => x[1].length)")
    i, d = next((i, int(d)) for i, ds in notes for d in ds if (i, int(d)) not in gone)
    at = '#su-lesson-boardhost .su-cell[data-cell="%d"]'
    await press(page, at % i)
    await press(page, f'#su-practice-pad [data-d="{d}"]')
    await press(page, '#su-practice-check')
    check('a candidate that no step removes: said so, with the cell and the digit', await text_of(page, '#su-practice-say'), f'r{i // 9 + 1}c{i % 9 + 1} can still be {d}: no step here removes it.')
    await press(page, f'#su-practice-pad [data-d="{d}"]')
    for i, d in steps[0]['elim']:
        await press(page, at % i)
        await press(page, f'#su-practice-pad [data-d="{d}"]')
    await press(page, '#su-practice-check')
    check('what a step removes: right, and now its name is told', [await page.ev('SU.inspect().practice.solved'), (await text_of(page, '#su-practice-say')).startswith('Right! That is the ')], [True, True])
    tr = await page.ev('SU.test.store().training.mixed3')
    check('...counted as done, not as found without help after a wrong one', [tr['done'], tr['clean']], [1, 0])
    # the practice one after the other: a hint names it first
    await press(page, '#su-practice-next')
    await need(page, 'SU.inspect().practice && !SU.inspect().practice.solved', 'the next position')
    await press(page, '#su-practice-hint')
    # (a step's own name: a naked pair may be a locked one)
    name = await page.ev('SU.inspect().practice.name')
    check('a hint there tells the name first', name.split(' (')[0].lower() in (await text_of(page, '#su-practice-say')).lower(), True)
    await back(page)
    await shows(page, 'train')
    check('Back from mixed practice: the list, as it has no lesson of its own', await page.ev('SU.inspect().here.trail'), ['home'])
    # found without help: one hint fewer to make up for
    await press(page, '#su-foryou [data-lesson="nakedSubsets"]')
    await need(page, "SU.inspect().lesson && SU.inspect().lesson.step !== null", 'the example')
    button, foot = "document.getElementById('su-lesson-step')", "(document.getElementById('su-lesson').scrollTop = 1e6, true)"
    for w, h in PHONES:
        check(f'{w} x {h}: the example is whole in the window', await cut_off(page, w, h, '#su-lesson .su-lesson-board'), [])
        # the button comes after the lesson's words: pressed there, what it marks and what it tells are seen
        told = []
        for _ in range(4):
            await press(page, '#su-lesson-step')
            await frames(page, 2)
            told.append(await page.ev(f"[SU.inspect().lesson.level, {button}.textContent, {HID % json.dumps(['#su-lesson .su-lesson-board', '#su-lesson-step', '#su-lesson-now .is-on'])},"
                                      f" Math.round({button}.getBoundingClientRect().top), document.querySelectorAll('#su-lesson-steps .on').length]"))
        check(f'{w} x {h}: from step to step the board, the button and the words are seen, and the button stays under the finger',
              [[x[:3] + x[4:] for x in told], len({x[3] for x in told})],
              [[[2, 'Show the pattern', [], 1], [3, 'Show what it does', [], 2], [4, 'Start again', [], 3], [1, 'Show the pattern', [], 0]], 1])
        await page.ev(foot)
        await frames(page, 2)
        check(f'{w} x {h}: ...and the board at the lesson\'s foot too', await page.ev(HID % json.dumps(['#su-lesson .su-lesson-board'])), [])
    # practising is begun from the lesson's foot
    await size(page, 375, 549, touch=True)
    await page.ev(foot)
    await frames(page, 2)
    beside = ("(() => { const b = document.querySelector('#su-lesson .su-board').getBoundingClientRect(); return [[b.left / 2, b.top + 40], [(b.right + innerWidth) / 2, b.bottom - 40]]"
              ".map(([x, y]) => document.elementFromPoint(x, y).className); })()")
    check('the words that go under the board are not seen beside it', await page.ev(beside), ['su-lesson-board', 'su-lesson-board'])
    under = await page.ev(HID % json.dumps(['#su-lesson-step']))
    await page.ev(f'({button}.focus(), true)')
    await frames(page, 2)
    check('a button under the board that the keyboard goes to is brought out', [under, await page.ev(HID % json.dumps(['#su-lesson-step']))], [['#su-lesson-step'], []])
    await page.ev(foot)
    await press(page, '#su-lesson-practise')
    await need(page, 'SU.inspect().practice !== null', 'the practice')
    check('practice begins at its top: the board, the task, the keys and Check',
          await page.ev(HID % json.dumps(['#su-lesson .su-lesson-board', '#su-practice-task', '#su-practice-say', '#su-practice-pad', '#su-practice-check'])), [])
    for w, h in PHONES:
        got = await cut_off(page, w, h, '#su-lesson .su-lesson-board', '#su-practice-task', '#su-practice-say', '#su-practice-pad', '#su-practice-check')
        check(f'{w} x {h}: practising: the board, the task, the keys and Check are whole in the window', got, [])
    await size(page, 375, 549, touch=True)
    steps = await page.ev('SU.test.practiceAnswer()')
    for i, d in steps[0]['elim']:
        await press(page, at % i)
        await press(page, f'#su-practice-pad [data-d="{d}"]')
    await press(page, '#su-practice-check')
    await need(page, 'SU.inspect().practice.solved', 'the answer taken')
    s = await page.ev('SU.test.store()')
    check('found without help: counted, and one hint fewer to make up for', [s['training']['nakedSubsets']['clean'], s['asked'].get('nakedSubsets')], [1, 1])
    check('...and the board, what it was and the way on are seen on a small phone, the keys gone',
          [await page.ev(HID % json.dumps(['#su-lesson .su-lesson-board', '#su-practice-say', '#su-practice-next'])), await page.ev("document.getElementById('su-practice-pad').hidden")], [[], True])
    # the next one from there begins at its top too
    await page.ev(foot)
    await press(page, '#su-practice-next')
    await need(page, 'SU.inspect().practice && !SU.inspect().practice.solved', 'the next position')
    check('...and so does the next', await page.ev(HID % json.dumps(['#su-lesson .su-lesson-board', '#su-practice-task', '#su-practice-pad', '#su-practice-check'])), [])
    # the answer to the example has been told
    await size(page, 1280, 800)
    for view in ('lesson', 'train'):
        await back(page)
        await shows(page, view)
    await press(page, '#su-lessons [data-lesson="als"]')
    await need(page, "SU.inspect().lesson && SU.inspect().lesson.id === 'als' && SU.inspect().lesson.step !== null", 'the example')
    digits = "[...document.querySelectorAll('#su-lesson-boardhost .su-cell')].map((c) => c.textContent).join('|')"
    shown = await page.ev(digits)
    await press(page, '#su-lesson-practise')
    await need(page, 'SU.inspect().practice !== null', 'the practice')
    check('the first position to practise on is another than the example', [await page.ev("SU_LESSONS.OF_TECH[SU.inspect().practice.tech]"), await page.ev(digits) == shown], ['als', False])
    await size(page, 375, 549, touch=True)
    await press(page, '#su-practice-show')
    await frames(page, 2)
    told = await page.ev("""(() => { const r = (s) => document.querySelector(s).getBoundingClientRect(), board = r('#su-lesson .su-lesson-board'), say = r('#su-practice-say'), next = r('#su-practice-next');
      return { more: r('#su-practice').height > innerHeight - board.bottom, under: Math.round(say.top - board.bottom), next: document.elementFromPoint(next.left + 20, next.top + next.height / 2)?.id }; })()""")
    check('an answer longer than there is room for: it begins right under the board, with the way on at its end',
          [told, await page.ev(HID % json.dumps(['#su-lesson .su-lesson-board', '#su-practice-say']))], [{'more': True, 'under': 8, 'next': 'su-practice-next'}, []])
    # an example that cannot be fetched
    for view in ('lesson', 'train'):
        await back(page)
        await shows(page, view)
    # (loaded anew: a file of the library that mixed practice drew by lot is kept, and would not be fetched)
    await page.ev('(window.__old = true, location.reload(), true)')
    await need(page, f'!window.__old && {READY}', 'the page loaded again')
    await shows(page, 'train')
    await page.ev("(window.__fetch = window.fetch, window.fetch = (u, ...more) => (String(u).includes('/l7-') ? Promise.reject(new TypeError('no connection')) : window.__fetch(u, ...more)), true)")
    await press(page, '#su-lessons [data-lesson="forcing"]')
    said = 'The library could not be loaded. Check the connection and try again.'
    check('an example that cannot be fetched: said so, with nothing to press for it',
          [await until(page, f"document.getElementById('su-lesson-now').textContent === '{said}'"), await page.ev(f'{button}.disabled')], [True, True])
    await page.ev("(document.getElementById('su-lesson-now').textContent = '', true)")
    await press(page, '#su-lesson-practise')
    check('...nor a position to practise on', [await until(page, f"document.getElementById('su-lesson-now').textContent === '{said}'"), await page.ev('SU.inspect().practice')], [True, None])
    await page.ev('(window.fetch = window.__fetch, true)')
    await back(page)
    await shows(page, 'train')
    await press(page, '#su-lessons [data-lesson="forcing"]')
    await need(page, "SU.inspect().lesson.id === 'forcing' && SU.inspect().lesson.step !== null", 'the example')
    check('...and there the next time', await page.ev(f'{button}.disabled'), False)
    # a hint in a game is what puts a lesson there
    await start(page, library(4, 1, skip=300)[0], level=4)
    await press(page, '#su-hintbtn')
    t = await page.ev('SU.inspect().hint.t')
    check('a hint asked for in a game is remembered by its technique', await page.ev(f"SU.test.store().asked[SU_LESSONS.OF_TECH['{t}']] >= 1"), True)


async def part_create(page):
    """Typing a puzzle in: kept, checked, solved, and opened."""
    await open_tab(page)
    await press(page, '#su-tile-create')
    await shows(page, 'create')
    for ch in '53':
        await key(page, ch)
    made = "SU.inspect().create"
    check('digits typed fill the grid in reading order', await page.ev(f'[{made}.values.slice(0, 3), {made}.sel]'), ['53.', 2])
    await press(page, '#su-back')
    await shows(page, 'home')
    await press(page, '#su-tile-create')
    check('left and come back to: still there', await page.ev(f'{made}.values.slice(0, 3)'), '53.')
    await until(page, f"({KEPT}.draft || '').startsWith('53')", limit=20)
    await load(page)
    await press(page, '#su-tile-create')
    await shows(page, 'create')
    check('...on another day too', await page.ev(f'{made}.values.slice(0, 3)'), '53.')
    solve = "document.getElementById('su-create-solve')"
    check('nothing to open or to show yet', await page.ev(f"['play', 'path', 'solve'].map((x) => document.getElementById('su-create-' + x).disabled)"), [True, True, True])
    await paste(page, P1)
    await need(page, "!document.getElementById('su-create-play').disabled", 'the puzzle checked')
    say = await text_of(page, '#su-create-say')
    check('a puzzle pasted there fills the grid, and is judged', [await page.ev(f'{made}.values'), say.startswith('One solution. Easy: ')], [dots(P1), True])
    for w, h in PHONES:
        got = await cut_off(page, w, h, '#su-create-boardhost .su-board', '#su-create-pad', '#su-create-say', '#su-create-play')
        check(f'{w} x {h}: the grid, the keys, the verdict and Play are whole in the window', got, [])
    await size(page, 1280, 800)
    await press(page, '#su-create-solve')
    shown = "[...document.querySelectorAll('#su-create-boardhost .su-cell .su-v')].map((v) => v.textContent).join('').length"
    check('its solution shown over the empty cells', [await page.ev(shown), await page.ev(f'{made}.shown'), await page.ev(f'{solve}.textContent')], [81, True, 'Hide the solution'])
    await press(page, '#su-create-solve')
    check('...and hidden', [await page.ev(shown), await page.ev(f'{solve}.textContent')], [30, 'Show the solution'])
    await press(page, '#su-create-path')
    await need(page, f'{VIEW} === "game" && SU.inspect().path !== null', 'the path')
    check('opened with its solution path', [await page.ev(f'{GAME}.givens'), await page.ev('SU.inspect().path.tab')], [dots(P1), 'path'])
    await press(page, '#su-analysis-close')
    await press(page, '#su-back')
    await shows(page, 'create')
    check('Back from it: the puzzle as it was typed', await page.ev(f'{made}.values'), dots(P1))
    await press(page, '#su-back')
    await shows(page, 'home')
    await press(page, '#su-tile-create')
    await shows(page, 'create')
    check('...and gone to again, an empty grid for the next one', await page.ev(f'{made}.values'), '.' * 81)
    # many solutions, or none
    await paste(page, P1.replace('5', '0', 1).replace('3', '0', 1).replace('7', '0', 1).replace('6', '0', 1).replace('1', '0', 1))
    await need(page, f'!{solve}.disabled', 'a solution to show')
    check('more than one solution: one can be shown, the puzzle not played', [await text_of(page, '#su-create-say'), await page.ev(f'{solve}.textContent'), await page.ev("document.getElementById('su-create-play').disabled")],
          ['More than one solution. A proper sudoku has exactly one.', 'Show a solution', True])
    await press(page, '#su-create-solve')
    check('...and is', await page.ev(shown), 81)
    await press(page, '#su-create-clear')
    check('Clear empties the grid', [await page.ev(f'{made}.values'), await page.ev(f'{made}.shown')], ['.' * 81, False])
    for ch in '5 3':
        await key(page, ch)
    check('...once: the space bar after it is an empty cell', await page.ev(f'{made}.values.slice(0, 4)'), '5.3.')
    # Beginner needs more clues than the rating looks at
    p = next(x for x in library(2, 400) if 0 < sum(c != '0' and c != '.' for c in x) < 36)
    await paste(page, p)
    await need(page, "!document.getElementById('su-create-play').disabled", 'the puzzle checked')
    check('a puzzle is judged as the library judges it', (await text_of(page, '#su-create-say')).startswith('One solution. Easy: '), True)
    await key(page, '5', CTRL)
    check('Ctrl and a digit is the browser\'s, and nothing is typed', await page.ev(f'{made}.values'), dots(p))
    await key(page, 'Enter')
    await need(page, f'{VIEW} === "game"', 'the game')
    check('Enter: the puzzle is on the board', await page.ev(f'{GAME}.givens'), dots(p))
    # a digit in every cell: nothing to play
    await press(page, '#su-back')
    await shows(page, 'create')
    await paste(page, S1)
    say = "document.getElementById('su-create-say').textContent"
    check('a digit in every cell: said so, and it cannot be played', [await settle(page, say, FULL, limit=20), await page.ev("['play', 'path', 'solve'].map((x) => document.getElementById('su-create-' + x).disabled)")], [FULL, [True, True, True]])
    await key(page, 'Enter')
    await frames(page, 3)
    check('...nor by Enter', await page.ev(VIEW), 'create')
    # the box for text
    box = "[document.getElementById('su-ask').open, document.getElementById('su-ask-input').value, document.activeElement.id]"
    wrong = "document.getElementById('su-ask-wrong').hidden ? '' : document.getElementById('su-ask-wrong').textContent"
    await press(page, '#su-create-paste')
    await need(page, "document.getElementById('su-ask').open", 'the box for text')
    await page.call('Input.insertText', {'text': P1[:80]}, session=page.sid)
    await press(page, '#su-ask-foot .su-btn-go')
    check('80 cells in the box for text: it says what is wrong, and stays, with what is in it', [await settle(page, wrong, 'That is not 81 cells. Found 80.', limit=20), await page.ev(box)], ['That is not 81 cells. Found 80.', [True, P1[:80], 'su-ask-input']])
    await page.call('Input.insertText', {'text': P1[80]}, session=page.sid)
    check('...the last one written: nothing is wrong any more', await settle(page, wrong, '', limit=20), '')
    await press(page, '#su-ask-foot .su-btn-go')
    check('...and the puzzle is in the grid', [await until(page, "!document.getElementById('su-ask').open", limit=20), await settle(page, f'{made}.values', dots(P1), limit=20)], [True, dots(P1)])


# A page of a newspaper drawn in the browser, as a file: with a puzzle in it (its corners at GRID) or the words
# alone (null), and turned `turn` quarters clockwise.
DRAWN = """(async (puzzle, turn) => {
  const W = 900, H = 1200, c = document.createElement('canvas');
  c.width = W; c.height = H;
  const x = c.getContext('2d');
  x.fillStyle = '#efece4'; x.fillRect(0, 0, W, H);
  x.fillStyle = '#222'; x.textBaseline = 'middle'; x.font = '24px Georgia, serif';
  for (let y = 40; y < H; y += 34) if (!puzzle || y < 210 || y > 900) x.fillText('Rain in the west and sun in the east on the last day of the year, says the paper of today', 30 + y % 5, y);
  if (puzzle) {
    const s = 630, x0 = 135, y0 = 240, k = s / 9;
    x.strokeStyle = '#222';
    for (let n = 0; n <= 9; n++) {
      x.lineWidth = n % 3 ? 1.5 : 4;
      x.beginPath(); x.moveTo(x0 + n * k, y0); x.lineTo(x0 + n * k, y0 + s); x.moveTo(x0, y0 + n * k); x.lineTo(x0 + s, y0 + n * k); x.stroke();
    }
    x.font = '42px Arial, Helvetica, sans-serif'; x.textAlign = 'center';
    [...puzzle].forEach((d, i) => { if (d > '0') x.fillText(d, x0 + (i % 9 + 0.5) * k, y0 + (Math.floor(i / 9) + 0.54) * k); });
  }
  const o = document.createElement('canvas');
  [o.width, o.height] = turn % 2 ? [H, W] : [W, H];
  const y = o.getContext('2d');
  y.translate(o.width / 2, o.height / 2); y.rotate(turn * Math.PI / 2); y.drawImage(c, -W / 2, -H / 2);
  return new File([await new Promise((r) => o.toBlob(r, 'image/jpeg', 0.9))], 'page.jpg', { type: 'image/jpeg' });
})"""


def drawn(puzzle, turn=0):
    return f'{DRAWN}({json.dumps(puzzle)}, {turn})'


# A file chosen as the page's own button for it does.
CHOSEN = """(async () => { const f = await %s; const d = new DataTransfer(); d.items.add(f); const i = document.getElementById('su-file-pick');
  i.files = d.files; i.dispatchEvent(new Event('change', { bubbles: true })); return true; })()"""
GRID = [[135, 240], [765, 240], [765, 870], [135, 870]]


# The review as the page shows it: the cells that show their piece of the
# picture, the verdict, what is said under the keys, and whether Play can be pressed.
REVIEW = """(() => {
  const q = (s) => document.querySelector('#su-review ' + s), all = (s) => [...document.querySelectorAll('#su-review-boardhost ' + s)].map((c) => +c.dataset.cell);
  return { say: q('.su-review-say').textContent, more: q('#su-review-more').textContent, play: !q('#su-review-play').disabled, photo: all('.is-photo'), unsure: all('.is-unsure'), sel: all('.is-sel'),
    ring: q('#su-review-ring').hidden ? null : [q('#su-review-ring').style.left, q('#su-review-ring').style.top].map((x) => Math.round(parseFloat(x) * 9 / 100)), compare: q('#su-review-compare').getAttribute('aria-pressed') };
})()"""


async def part_pictures(page):
    """Pictures: read as they lie, turned, with the corners by hand; none in it; compared with what was read; and what the reader is not sure of."""
    await open_tab(page)
    ready = 'One solution: ready to play.'

    async def choose(puzzle, turn=0):
        await page.ev(CHOSEN % drawn(puzzle, turn))

    async def read(what):
        await need(page, "!document.getElementById('su-review').classList.contains('is-busy')", what, limit=60)
        return (await state(page))['review'], await page.ev(REVIEW)

    async def misplaced():
        """The cells of the straightened grid that hold print and should not, or should and do not."""
        ink = await page.ev("""(() => { const c = document.getElementById('su-review-canvas'), n = c.width / 9, x = c.getContext('2d'), out = [];
          for (let i = 0; i < 81; i++) { const d = x.getImageData((i % 9 + 0.25) * n, (Math.floor(i / 9) + 0.2) * n, n / 2, n * 0.6).data; let k = 0; for (let p = 0; p < d.length; p += 4) if (d[p] < 110) k++; out.push(k * 4 / d.length); }
          return out; })()""")
        return [i for i in range(81) if (ink[i] > 0.05) != (P1[i] != '0')]

    async def placed():
        """How far the corners are from where the puzzle lies on the page upright."""
        q = (await state(page))['review']['corners']
        return max(abs(a - b) for p, g in zip(q, GRID) for a, b in zip(p, g))

    await press(page, '#su-tile-import')
    # what the page shows each time it says something
    await page.ev("""(window.__seen = [], new MutationObserver(() => {
      const c = document.getElementById('su-review-canvas'), x = c.getContext('2d').getImageData(c.width >> 1, c.height >> 1, 1, 1).data;
      window.__seen.push({ say: document.getElementById('su-review-say').textContent, busy: document.getElementById('su-review').classList.contains('is-busy'), size: [c.width, c.height], there: x[3] > 0,
        digits: [...document.querySelectorAll('#su-review-boardhost .su-v')].filter((v) => v.textContent).length, play: !document.getElementById('su-review-play').disabled, corners: !document.getElementById('su-review-corners').disabled });
    }).observe(document.getElementById('su-review-say'), { childList: true, characterData: true, subtree: true }), true)""")
    for turn, back, name in ((0, 0, 'as it is'), (1, 3, 'on its right side'), (2, 2, 'upside down'), (3, 1, 'on its left side')):
        await page.ev('(window.__seen.length = 0, true)')
        await choose(P1, turn)
        r, v = await read(f'the picture {name}, read')
        check(f'a picture {name} is read, digit for digit', [r['digits'], r['removed'], r['sure'], v['say'], v['play']], [dots(P1), [], True, ready, True])
        check('...turned upright, the corners with it, and the grid as the page shows it: each printed digit in its cell', [r['rotate'], await placed() < 8, await misplaced()], [back, True, []])
        if turn < 2:
            wait = [x for x in await page.ev('window.__seen') if x['busy']]
            check('...while it is read: the picture as it came, an empty board, nothing to play', [wait[-1][k] for k in ('size', 'there', 'digits', 'play', 'corners')], [[1200, 900] if turn else [900, 1200], True, 0, False, False])
    # turned by hand it stays so, whatever comes of it
    await press(page, '#su-review-rotate')
    r, v = await read('the picture on its side, read')
    check('Turn: the picture lies on its side, as asked, and is no puzzle', [r['rotate'], r['digits'] == dots(P1), v['play']], [2, False, False])
    for k in (3, 0, 1):
        await press(page, '#su-review-rotate')
        r, v = await read(f'the picture turned to {k}')
    check('...and three times more: upright again, and ready', [r['rotate'], r['digits'], v['say'], v['play']], [1, dots(P1), ready, True])

    await page.ev('(window.__seen.length = 0, true)')
    twice = "(document.getElementById('su-review-rotate').click(), document.getElementById('su-review-rotate').click(), true)"
    for k in (3, 1):
        await page.ev(twice)
        r, v = await read(f'the picture turned twice at once, to {k}')
    check('Turn pressed twice at once, and once more so: one reading comes of each, of the picture as it then lies', [r['rotate'], v['say'], len([x for x in await page.ev('window.__seen') if not x['busy']])], [1, ready, 2])

    # what was read beside what is printed
    check('a certain reading: the digits as they were read, nothing marked', [v['photo'], v['unsure'], v['ring'], v['compare']], [[], [], None, 'false'])
    host = '#su-review-boardhost .su-cell[data-cell="%d"]'
    await press(page, host % 4)
    v = await page.ev(REVIEW)
    check('a cell tapped shows its piece of the picture, and is ringed in it', [v['photo'], v['sel'], v['ring']], [[4], [4], [4, 0]])
    await press(page, host % 4)
    v = await page.ev(REVIEW)
    check('...tapped again, its digit', [v['photo'], v['sel']], [[], [4]])
    await key(page, 'ArrowDown')
    v = await page.ev(REVIEW)
    check('...and the arrow keys go from piece to piece', [v['photo'], v['sel'], v['ring']], [[13], [13], [4, 1]])
    await press(page, '#su-review-compare')
    # which part of the picture lies behind each cell, in cells: from .13 to .97 of its own
    parts = await page.ev("""[...document.querySelectorAll('#su-review-boardhost .su-cell.is-photo')].map((el) => { const s = getComputedStyle(el), z = parseFloat(s.backgroundSize) / 100, i = +el.dataset.cell;
      return s.backgroundPosition.split(' ').map((p, k) => { const at = (z - 1) * parseFloat(p) / 100 * 9 / z - (k ? Math.floor(i / 9) : i % 9); return [at, at + 9 / z]; }); })""")
    check('Compare: every cell shows its own piece', [len(parts), all(0.05 < a < 0.25 and 0.85 < b < 1 for p in parts for a, b in p), (await page.ev(REVIEW))['compare']], [81, True, 'true'])
    await press(page, '#su-review-compare')
    await press(page, '#su-review-photo', fx=7.5 / 9, fy=2.5 / 9)
    v = await page.ev(REVIEW)
    check('a tap in the picture picks the cell there', [v['photo'], v['sel'], v['compare']], [[25], [25], 'false'])
    await key(page, '6')
    check('...a printed digit pressed again is taken out; the cell shows what is on the board', [(await state(page))['review']['digits'][25], (await page.ev(REVIEW))['photo'], P1[25]], ['.', [], '6'])
    await key(page, '6')
    check('...and put back', [(await state(page))['review']['digits'], (await page.ev(REVIEW))['say']], [dots(P1), ready])

    # the corners put in by hand
    async def corners():
        return (await state(page))['review']['corners']

    async def corner(k, dx, dy, beside=(0, 0)):
        """Corner k moved so far in the picture, by a finger that comes down so far beside it."""
        x, y, much = await page.ev("(() => { const c = document.getElementById('su-corners-canvas'), r = c.getBoundingClientRect(), [x, y] = SU.inspect().review.corners[%d];"
                                   " return [r.left + (x + %d) / c.width * r.width, r.top + (y + %d) / c.height * r.height, r.width / c.width]; })()" % (k, *beside))
        await drag(page, [[x, y], [x + dx * much / 2, y + dy * much / 2], [x + dx * much, y + dy * much]])

    def moved(was, now):
        """How far each corner has gone, to within a few pixels of the picture."""
        return [[round(b - a, -1) + 0 for a, b in zip(p, q)] for p, q in zip(was, now)]
    still = [0, 0]
    await size(page, 1280, 1000)
    await press(page, '#su-review-corners')
    for w, h in PHONES:
        got = await cut_off(page, w, h, '.su-corners .su-lead', '#su-corners-view', '#su-corners-cancel', '#su-corners-read')
        check(f'{w} x {h}: the corners by hand: the words, the whole picture and the buttons are in the window', got, [])
    await size(page, 1280, 1000)
    was = await corners()
    await corner(0, 120, 90, beside=(-60, 50))
    check('a corner goes as far as the finger does, from where that came down beside it; the others stay', moved(was, await corners()), [[120, 90], still, still, still])
    await key(page, '1')
    check('...the keys leave the digits alone meanwhile', (await state(page))['review']['digits'], dots(P1))
    await corner(0, 0, -40)
    now = await corners()
    await key(page, 'ArrowLeft')
    await key(page, 'ArrowUp', SHIFT)
    check('...and the arrow keys go on with the same one, further with Shift', moved(now, await corners()), [[0, -30], still, still, still])
    check('...to the left as well', -6 < (await corners())[0][0] - now[0][0] < -2, True)
    await press(page, '#su-corners-cancel')
    await press(page, '#su-review-corners')
    check('Cancel: the corners are where they were', await corners(), was)
    await corner(0, 120, 90)
    await press(page, '#su-corners-read')
    r, v = await read('the picture read with a corner far off')
    check('a corner far off: that is no puzzle', [r['digits'] == dots(P1), v['play']], [False, False])
    await press(page, '#su-review-corners')
    q = await corners()
    # each to within some twenty pixels (3 % of the grid), as a finger does it
    for k, (dx, dy) in enumerate(((18, -16), (-17, -18), (-18, 16), (16, 18))):
        await corner(k, GRID[k][0] + dx - q[k][0], GRID[k][1] + dy - q[k][1])
    check('...the corners dragged near the grid\'s own', 10 < await placed() < 25, True)
    await press(page, '#su-corners-read')
    r, v = await read('the picture read with the corners near')
    check('...near enough: the puzzle, digit for digit', [r['digits'], v['say']], [dots(P1), ready])
    # two of them past each other, and all of it with the keys
    await press(page, '#su-review-corners')
    await corner(0, 630, 80)
    await corner(1, -630, 0)
    await corner(0, 0, -80)
    q = await corners()
    check('two corners dragged past each other', q[0][0] - q[1][0] > 600, True)
    await press(page, '#su-corners-read')
    r, v = await read('the picture read with two corners in each other\'s place')
    check('...they are taken in their order all the same', [r['digits'], v['say']], [dots(P1), ready])
    await page.ev("(document.getElementById('su-review-corners').focus(), true)")
    await key(page, 'Enter')
    on = "[...document.querySelectorAll('.su-corner')].indexOf(document.activeElement)"
    first = await page.ev(on)
    await key(page, 'ArrowRight')
    await key(page, 'Enter')
    r, v = await read('the picture read by the keys')
    check('with the keys: on the first corner at once, moved by an arrow, read by Enter', [first, r['digits'], v['say']], [0, dots(P1), ready])

    # what the reader is not sure of (the picture is still that of the puzzle)
    await page.ev(f"SU.test.review('{P1}', [0, 4])")
    v = await page.ev(REVIEW)
    check('a puzzle that may not be the printed one: said so, the doubtful cells show the picture; it can be played', [v['unsure'], v['photo'], 'check the marked cells' in v['say'], 'they show the picture' in v['more'], v['play']], [[0, 4], [0, 4], True, True, True])
    await press(page, host % 0)
    await key(page, P1[0])
    v = await page.ev(REVIEW)
    check('...a doubtful digit pressed again is confirmed, not taken out; the other one is still in doubt', [v['unsure'], v['photo'], (await state(page))['review']['digits'][0], v['say'] == ready], [[4], [4], P1[0], False])
    await press(page, host % 4)
    await key(page, P1[4])
    v = await page.ev(REVIEW)
    check('...both confirmed: ready', [v['unsure'], v['photo'], v['say']], [[], [], ready])
    await key(page, P1[4])
    check('...once more, and it is taken out', [(await state(page))['review']['digits'][4], (await page.ev(REVIEW))['more'][:15]], ['.', '29 digits read.'])

    # on a phone, all that is needed at once (and the buttons under that, which may have to be scrolled to, as wide as there is room for)
    cramped = """(() => { const board = document.getElementById('su-review-boardhost').getBoundingClientRect();
      return [...document.querySelectorAll('#su-review button.su-btn')].filter((b) => b.offsetWidth).filter((b) => { const r = b.getBoundingClientRect();
        return r.left < -0.5 || r.right > innerWidth + 0.5 || b.scrollWidth > b.clientWidth + 1 || (r.left < board.right - 0.5 && r.right > board.left + 0.5 && r.top < board.bottom - 0.5 && r.bottom > board.top + 0.5); }).map((b) => b.textContent); })()"""
    cramp = {}
    for w, h in PHONES:
        got = await cut_off(page, w, h, '#su-review-photo', '#su-review-say', '#su-review-play', '#su-review-boardhost', '#su-review-pad')
        cramp[f'{w} x {h}'] = await page.ev(cramped)
        cell = await page.ev("document.querySelector('#su-review-boardhost .su-cell').getBoundingClientRect().width")
        check(f'{w} x {h}: the picture, the verdict, Play, the board and the keys are whole in the window, and a cell can be pressed', [got, 'enough' if cell >= 24 else cell], [[], 'enough'])
    # a phone on its side in a browser that leaves little, and the smallest there are
    for w, h in ((667, 260), (568, 232), (480, 320)):
        got = await cut_off(page, w, h, '#su-review-photo', '#su-review-say', '#su-review-play', '#su-review-boardhost', '#su-review-pad')
        cramp[f'{w} x {h}'] = await page.ev(cramped)
        check(f'{w} x {h}: the same are whole in the window', got, [])
        over = await page.ev(HID % json.dumps(['#su-review-photo', '#su-review-say', '#su-review-play', '#su-review-boardhost'] + [f'#su-review-pad .su-key[data-d="{d}"]' for d in range(1, 10)]))
        check('...and nothing lies over any of them', over, [])
    check('at none of these sizes is a button wider than its column: its words are whole, beside the board', {k: v for k, v in cramp.items() if v}, {})
    await size(page, 1280, 1000)

    # no puzzle in it; no picture at all; and gone before it is read
    await choose(None)
    r, v = await read('the page of words, read')
    check('a picture with no puzzle: said so, nothing on the board, nothing to play or to compare', [r['digits'], r['removed'], 'No sudoku grid' in v['say'], v['play'], await page.ev("document.getElementById('su-review-compare').disabled")], ['.' * 81, [], True, False, True])
    await press(page, host % 4)
    await key(page, '7')
    v = await page.ev(REVIEW)
    check('...and the digits can be put in by hand', [(await state(page))['review']['digits'][4], v['photo'], 'by hand' in v['more']], ['7', [], True])
    await key(page, 'Backspace')
    said_en = (await page.ev(REVIEW))['say']
    await press(page, '#su-setbtn')
    await press(page, '#su-settings-body .su-seg-btn[data-value="sv"]')
    said_sv = (await page.ev(REVIEW))['say']
    await press(page, '#su-settings-body .su-seg-btn[data-value="en"]')
    await press(page, '#su-settings [data-close]')
    check('...taken out again: said once more, in the language chosen meanwhile', ['No sudoku grid' in said_en, 'Inget sudokurutnät' in said_sv], [True, True])
    await page.ev(CHOSEN % "new File(['no picture'], 'page.jpg', { type: 'image/jpeg' })")
    check('a file that is no picture: said so, back where another is chosen', [await said(page, 'This file could not be opened as a picture. Try a JPEG or PNG file.'),
                                                                             await page.ev("!!document.getElementById('su-import-start').offsetParent")], [True, True])
    await page.ev(CHOSEN % """(async () => { const c = document.createElement('canvas'); c.width = 1; c.height = 4000; const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, 1, 4000);
      return new File([await new Promise((r) => c.toBlob(r, 'image/png'))], 'thin.png', { type: 'image/png' }); })()""")
    r, v = await read('the thin picture, read')
    check('a picture of one pixel by 4,000: there is no grid in it', ['No sudoku grid' in v['say'], v['play']], [True, False])
    await page.ev(f"SU.test.review('{S1}', [])")
    v = await page.ev(REVIEW)
    check('a picture of a grid with a digit in every cell: said so, and it cannot be played', [v['say'], v['play']], [FULL, False])
    await press(page, '#su-review-again')
    await page.ev('(window.__seen.length = 0, true)')
    await page.ev(CHOSEN % drawn(P1))
    await page.ev("(document.getElementById('su-review-again').click(), true)")
    check('Another picture, before the first is open: back to the choice at once', await page.ev("!!document.getElementById('su-import-start').offsetParent && SU.inspect().review === null"), True)
    # (both pictures ready beforehand, so that the second comes while the first is being read)
    under_way = await page.ev("""(async () => {
      const files = [await %s, await %s], c = document.getElementById('su-review-canvas'), pick = document.getElementById('su-file-pick');
      const choose = (f) => { const d = new DataTransfer(); d.items.add(f); pick.files = d.files; pick.dispatchEvent(new Event('change', { bubbles: true })); };
      window.__seen.length = 0;
      choose(files[0]);
      for (let k = 0; k < 5000 && c.width !== 900; k++) await new Promise((r) => setTimeout(r, 2));
      const busy = document.getElementById('su-review').classList.contains('is-busy');
      choose(files[1]);
      return busy; })()""" % (drawn(P1), drawn(None)))
    r, v = await read('the second picture, read')
    check('another picture chosen while the first is being read: what is read of the first never comes up', [under_way, [x['say'] for x in await page.ev('window.__seen') if x['digits']], 'No sudoku grid' in v['say']], [True, [], True])
    # Enter plays it
    await choose(P1)
    await read('the picture, read')
    await page.ev('(document.activeElement && document.activeElement.blur(), true)')
    await key(page, 'Enter')
    await need(page, f'{VIEW} === "game"', 'the game')
    check('Enter: the puzzle is on the board', await page.ev(f"{GAME}.givens"), dots(P1))


# A camera of the test's own, in the place of the device's: what it sees (window.__cam.sees) is a page drawn in the
# browser, painted anew as a camera's frames are. What it is set on is held, or it would be lost with that object.
CAMERA = """(async (words, puzzle) => {
  const c = document.createElement('canvas'), x = c.getContext('2d');
  c.width = 900; c.height = 1200;
  const cam = window.__cam = { sees: null, refuse: false, wait: null, given: [], says: [], media: navigator.mediaDevices || {}, words: await createImageBitmap(await words), puzzle: await createImageBitmap(await puzzle) };
  setInterval(() => { x.fillStyle = '#77746c'; x.fillRect(0, 0, 900, 1200); if (cam.sees) x.drawImage(cam.sees, 0, 0); }, 40);
  if (!navigator.mediaDevices) Object.defineProperty(navigator, 'mediaDevices', { configurable: true, value: cam.media });
  Object.defineProperty(cam.media, 'getUserMedia', { configurable: true, value: async (want) => {
    cam.want = want;
    if (cam.wait) await cam.wait;
    if (cam.refuse) throw new DOMException('refused', 'NotAllowedError');
    const s = c.captureStream(20);
    cam.given.push(s);
    return s;
  } });
  const say = document.getElementById('su-camera-say');
  new MutationObserver(() => cam.says.push(say.textContent)).observe(say, { childList: true, characterData: true, subtree: true });
  return true;
})(%s, %s)"""


async def part_camera(page):
    """The live camera: asked for, aimed, the grid found and taken by itself; and let go of whenever it is not looked at."""
    await open_tab(page)
    await page.ev(CAMERA % (drawn(None), drawn(P1)))
    stage = "['import-start', 'camera', 'review', 'corners'].find((id) => document.getElementById('su-' + id).offsetParent)"
    given = "window.__cam.given.map((s) => s.getTracks().map((t) => t.readyState).join())"
    seen = f"{stage} === 'camera' && document.getElementById('su-video').videoWidth === 900"
    aim, found = 'Aim at the sudoku: the whole grid, straight on.', 'Grid found: hold still…'

    async def sees(what):
        await page.ev(f'(window.__cam.sees = window.__cam.{what}, true)')

    async def looks(n):
        """The page has looked at the camera's picture so many times more."""
        await page.ev('(window.__cam.says.length = 0, true)')
        await need(page, f'window.__cam.says.length >= {n}', 'the camera looked at')

    await press(page, '#su-tile-import')
    await page.ev('(window.__cam.refuse = true)')
    await press(page, '#su-live')
    check('not allowed: said so, and the other ways are there', [await said(page, 'The camera is not available here. Take a photo instead.'), await page.ev(stage)], [True, 'import-start'])
    # the browser's question still open when the player goes elsewhere
    await page.ev('(window.__cam.refuse = false, window.__cam.wait = new Promise((r) => { window.__cam.go = r; }), true)')
    await press(page, '#su-live')
    await press(page, '#su-live')
    await press(page, '#su-back')
    await shows(page, 'home')
    await page.ev('(window.__cam.wait = null, window.__cam.go(), true)')
    got = await settle(page, given, ['ended', 'ended'], limit=20)
    check('allowed only when the player has gone elsewhere: the camera is let go at once, and the page stays', [got, await page.ev(VIEW), await page.ev("document.getElementById('su-video').srcObject === null")], [['ended', 'ended'], 'home', True])

    await press(page, '#su-tile-import')
    await press(page, '#su-live')
    await need(page, seen, 'the camera\'s picture')
    want = await page.ev('window.__cam.want')
    check('the camera on the back is asked for, and no sound', [want['video']['facingMode'], want['audio']], ['environment', False])
    for w, h in PHONES:
        got = await cut_off(page, w, h, '.su-camera-view', '#su-camera-say', '#su-camera-cancel', '#su-camera-shoot')
        high = await page.ev("document.querySelector('.su-camera-view').getBoundingClientRect().height")
        check(f'{w} x {h}: what the camera sees takes most of the window; its words, Cancel and Capture are whole in it too', [got, high >= (0.6 if h > w else 0.75) * h], [[], True])
    await size(page, 1280, 800)
    await sees('words')
    await looks(4)
    check('a page without a puzzle: go on aiming', [set(await page.ev('window.__cam.says')) == {aim}, await page.ev(stage)], [True, 'camera'])
    await sees('puzzle')
    await need(page, "SU.inspect().review && !document.getElementById('su-review').classList.contains('is-busy')", 'the puzzle taken by itself, and read', limit=90)
    r, v = (await state(page))['review'], await page.ev(REVIEW)
    check('the grid found and held still: taken by itself, and read digit for digit', [found in await page.ev('window.__cam.says'), r['digits'], v['say'], v['play']], [True, dots(P1), 'One solution: ready to play.', True])
    check('...and the camera is let go', [(await page.ev(given))[-1], await page.ev("document.getElementById('su-video').srcObject === null")], ['ended', True])

    await press(page, '#su-review-again')
    await sees('words')
    await press(page, '#su-live')
    await need(page, seen, 'the camera\'s picture')
    await looks(2)
    await press(page, '#su-camera-shoot')
    await need(page, "SU.inspect().review && !document.getElementById('su-review').classList.contains('is-busy')", 'the picture taken by hand, and read', limit=90)
    check('Capture takes what is seen, a grid found in it or not', ['No sudoku grid' in (await page.ev(REVIEW))['say'], (await page.ev(given))[-1]], [True, 'ended'])

    # let go of: by Cancel, by Back, behind another tab
    await press(page, '#su-review-again')
    ways = []
    hidden = "(Object.defineProperty(document, 'hidden', { configurable: true, get: () => true }), document.dispatchEvent(new Event('visibilitychange')), delete document.hidden, document.dispatchEvent(new Event('visibilitychange')), true)"
    for name in ('Cancel', 'Back', 'another tab'):
        await press(page, '#su-live')
        await need(page, seen, 'the camera\'s picture')
        if name == 'Cancel':
            await press(page, '#su-camera-cancel')
        elif name == 'Back':
            await back(page)
        else:
            await page.ev(hidden)
        await settle(page, f'[{given}.pop(), {stage}]', ['ended', 'import-start'], limit=20)
        ways.append([name, (await page.ev(given))[-1], await page.ev(stage), await page.ev(VIEW)])
    check('Cancel, Back and another tab let it go, and the ways to bring a puzzle in are there', ways, [[n, 'ended', 'import-start', 'import'] for n in ('Cancel', 'Back', 'another tab')])
    # what reads the digits never comes
    await page.call('Page.addScriptToEvaluateOnNewDocument', {'source': FETCHED}, session=page.sid)
    await load(page, f'{URL}?lost=digits')
    await page.ev(CAMERA % (drawn(None), drawn(P1)))
    await press(page, '#su-tile-import')
    await press(page, '#su-live')
    await need(page, seen, 'the camera\'s picture')
    await looks(2)
    check('what reads the digits lost on the way: the camera looks all the same, and the page has no error', [await page.ev(stage), page.errors], ['camera', []])
    await sees('puzzle')
    await need(page, "!document.getElementById('su-review-retry').hidden && !!document.getElementById('su-review-retry').offsetParent", 'the way to try again', limit=90)
    check('...and with the grid found, it is said, and can be tried again', [(await page.ev(REVIEW))['play'], page.errors], [False, []])


# A file dropped on the page: whether the page took it (else the browser leaves the page for the file).
DROPPED = """(async () => { const d = new DataTransfer(); d.items.add(await %s);
  const e = new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: d }); document.body.dispatchEvent(e); return e.defaultPrevented; })()"""


async def part_dropped(page):
    """Files dropped on the page and text pasted on it, whatever is open."""
    await open_tab(page)
    await start(page, P1, level=2)
    await put(page, 2, '4')
    await written(page)
    pack = await page.ev('SU.test.pack()')
    other = library(4, 1, skip=300)[0]
    opened = "[...document.querySelectorAll('dialog[open]')].map((d) => d.id)"

    async def drop(content, name, kind):
        return await page.ev(DROPPED % f'new File([{json.dumps(content)}], {json.dumps(name)}, {{ type: {json.dumps(kind)} }})')

    await menu(page, 'help')
    await need(page, f"{opened}[0] === 'su-help'", 'Help')
    took = await page.ev(DROPPED % drawn(other))
    await need(page, "SU.inspect().review && !document.getElementById('su-review').classList.contains('is-busy')", 'the picture read', limit=60)
    check('a picture dropped with Help open: Help makes way, and the picture is read', [took, await page.ev(opened), (await state(page))['review']['digits']], [True, [], dots(other)])
    took = await drop(' '.join(P1) + '\n', 'puzzle.txt', 'text/plain')
    await need(page, f'{VIEW} === "game"', 'the game')
    check('a text with a puzzle: opened, here where it was left', [took, await page.ev(f'{GAME}.givens'), await page.ev(f'{GAME}.values[2]')], [True, dots(P1), '4'])
    await menu(page, 'settings')
    await need(page, f"{opened}[0] === 'su-settings'", 'the settings')
    await paste(page, other)
    await need(page, f'{GAME}.givens === {json.dumps(dots(other))}', 'the puzzle pasted')
    check('a puzzle pasted with the settings open: they make way', [await page.ev(opened), await page.ev(VIEW)], [[], 'game'])
    # a file of the page's own, and others
    took = await drop(pack, 'sudoku-progress.json', 'application/json')
    await need(page, f"{opened}[0] === 'su-ask'", 'the question')
    check('a progress file: asked about before it is loaded', [took, await text_of(page, '#su-ask-title')], [True, 'Load this progress?'])
    await answer(page, 'Load')
    await need(page, f'{VIEW} === "home"', 'the home page')
    check('...and loaded: the game that is in it is the one to carry on', await page.ev(f"{GAME}.givens"), dots(P1))
    took = await drop('{"a": 1}', 'list.json', 'application/json')
    check('a file of another kind: said so', [took, await said(page, 'That file is not a progress file of this page.')], [True, True])
    took = await drop('%PDF-1.7', 'paper.pdf', 'application/pdf')
    check('...and one that is no picture; the page stays where it is', [took, await said(page, 'This file could not be opened as a picture. Try a JPEG or PNG file.'), await page.ev(VIEW), await page.ev('location.href')], [True, True, 'home', URL])
    await paste(page, S1)
    await shows(page, 'create')
    check('a grid with a digit in every cell pasted: said so, and it is where a puzzle is typed in', [await said(page, FULL), await page.ev('SU.inspect().create.values')], [True, S1])
    # chosen by the page's own button, where any file can be chosen
    await press(page, '#su-back')
    await press(page, '#su-tile-import')
    await shows(page, 'import')
    await page.ev('(window.__toasts.length = 0, true)')
    await page.ev(CHOSEN % "new File(['%PDF-1.7'], 'paper.pdf', { type: 'application/pdf' })")
    check('a file that is no picture, chosen where a picture is: said so', [await said(page, 'This file could not be opened as a picture. Try a JPEG or PNG file.'), await page.ev(VIEW)], [True, 'import'])
    await page.ev(CHOSEN % f"new File([{json.dumps(other)}], 'puzzle.txt', {{ type: 'text/plain' }})")
    await need(page, f'{VIEW} === "game"', 'the puzzle of the text')
    check('...and a text with a puzzle in it is opened', await page.ev(f'{GAME}.givens'), dots(other))


async def part_newgame(page):
    """Which puzzle a new game gives."""
    await open_tab(page)
    for n in (1, 2, 3):
        await press(page, '.su-level[data-level="4"]')
        await need(page, f'{VIEW} === "game" && {GAME}.level === 4', 'a game')
        if n < 3:
            check(f'New game at a level, time {n}: puzzle {n}', await page.ev(f'{GAME}.n'), n)
            i = await page.ev(f"{GAME}.values.indexOf('.')")
            await put(page, i, await page.ev(f'{GAME}.solution[{i}]'))
            await press(page, '#su-back')
            await shows(page, 'home')
    check('...one begun is not given again: puzzle 3', await page.ev(f'{GAME}.n'), 3)
    await press(page, '#su-back')
    await shows(page, 'home')
    check('...the ones begun are at home, the last on top', await page.ev("[...document.querySelectorAll('#su-continue b, .su-going-open b')].map((b) => b.textContent)"), ['Carry on', 'Hard #2', 'Hard #1'])
    await press(page, '.su-level[data-level="4"]')
    await need(page, f'{VIEW} === "game"', 'a game')
    check('one only looked at is given again', await page.ev(f'{GAME}.n'), 3)
    await menu(page, 'newSame')
    await need(page, f'{GAME}.n !== 3', 'the next puzzle')
    check('New game, same level: the one after', [await page.ev(f'{GAME}.n'), await page.ev(f'{GAME}.level')], [4, 4])
    await page.ev('SU.test.solveAll()')
    await solved_card(page)
    await press(page, '#su-solved-next')
    await need(page, f'{GAME}.n !== 4', 'the next puzzle')
    check('Next puzzle on the card: the one after', await page.ev(f'{GAME}.n'), 5)
    # (the one on the board is written a moment after it is opened)
    kept = await page.ev('Object.keys(SU.test.store().games).filter((id) => id !== SU.test.store().current).sort()')
    check('a game only looked at leaves nothing behind', kept, ['lib:4:1', 'lib:4:2'])
    # any of the level
    await seed(page, blank_store(settings={'newFrom': 'any'}))
    await page.ev('(Math.random = () => 0.4321, true)')
    await press(page, '.su-level[data-level="6"]')
    await need(page, f'{VIEW} === "game" && {GAME}.level === 6', 'a game')
    check('with the setting, any puzzle of the level', await page.ev(f'{GAME}.n'), 4322)
    # the library's pager
    await press(page, '#su-back')
    await shows(page, 'home')
    await press(page, '#su-tile-library')
    await need(page, "document.querySelectorAll('.su-libcell').length === 100", 'the library')
    await press(page, '#su-lib-jump')
    for ch in '99':
        await key(page, ch)
    await key(page, 'Enter')
    await need(page, f'{VIEW} === "game"', 'the puzzle')
    check('a number typed in the library opens its puzzle', await page.ev(f'{GAME}.n'), 99)
    await press(page, '#su-back')
    await shows(page, 'library')
    await page.ev("(document.getElementById('su-lib-jump').value = '10001', true)")
    await press(page, '#su-lib-open')
    check('...and one there is not says what there is', [await said(page, 'The numbers go from 1 to 10,000.'), await page.ev(VIEW)], [True, 'library'])
    # the list of the library slow to come: waited for, or gone from
    await page.call('Page.addScriptToEvaluateOnNewDocument', {'source': FETCHED}, session=page.sid)
    word = "[!document.getElementById('su-toast').hidden, document.getElementById('su-toast').textContent]"
    for goes in (False, True):
        await seed(page, None, url=f'{URL}?held=index.json')
        await press(page, '.su-level[data-level="3"]')
        check('a level pressed while the library is on its way: the page says what it waits for', await settle(page, word, [True, 'Loading…'], limit=20), [True, 'Loading…'])
        if goes:
            await press(page, '#su-tile-create')
            await shows(page, 'create')
            check('...gone on to something else: it says so no more', await settle(page, f'{word}[0]', False, limit=20), False)
            await page.ev('__come()')
            await need(page, 'SU.test.lib() !== null && (window.__t = window.__t || performance.now()) && performance.now() - window.__t > 1000', 'the library, and a second more')
            check('...and when the library comes, the page stays where the player is', [await page.ev(VIEW), await page.ev(GAME)], ['create', None])
        else:
            await page.ev('__come()')
            check('...and the puzzle is opened when it comes', [await until(page, f'{VIEW} === "game" && {GAME}.level === 3', limit=30), await settle(page, f'{word}[0]', False, limit=20)], [True, False])


# what is open over the board: the hint and its step, the path and its step, what can be done again; and the clock
OPEN = """(() => { const s = SU.inspect(), h = s.hint, p = s.preview; return [h && [h.t, h.level, !document.getElementById('su-hint').hidden], s.path && [s.path.steps, p && p.k], s.game.redo, s.game.elapsed]; })()"""


async def part_tabs(page):
    """The page open in two tabs: what is done in one is not undone by the other."""
    await open_tab(page)
    await start(page, P1, level=2)
    await put(page, 2, '4')
    await written(page)
    one = (page.tid, page.sid)
    page.tid = (await page.call('Target.createTarget', {'url': 'about:blank'}))['result']['targetId']
    page.sid = (await page.call('Target.attachToTarget', {'targetId': page.tid, 'flatten': True}))['result']['sessionId']
    two = (page.tid, page.sid)

    def go(tab):
        page.tid, page.sid = tab

    async def there(setting, holds):
        """A setting changed in the other tab, and seen here."""
        go(two)
        await menu(page, 'settings')
        await press(page, '#su-settings-body ' + setting)
        await press(page, '#su-settings [data-close]')
        go(one)
        await need(page, f'SU.inspect().settings.{holds}', 'the setting of the other tab')
    try:
        for m in ('Runtime.enable', 'Page.enable'):
            await page.call(m, session=page.sid)
        await page.call('Emulation.setFocusEmulationEnabled', {'enabled': True}, session=page.sid)
        await size(page, 1280, 800)
        await load(page)
        await press(page, '#su-continue button')
        await need(page, f'{VIEW} === "game"', 'the game in the second tab')
        check('a second tab goes on with the same game', await page.ev(f'{GAME}.values[2]'), '4')
        await put(page, 3, '6')
        await written(page)
        go(one)
        check('a digit placed there is on the board here', await until(page, f"{GAME}.values[3] === '6'", limit=20), True)
        await put(page, 5, '8')
        await written(page)
        go(two)
        check('...and one placed here is there', await until(page, f"{GAME}.values[5] === '8'", limit=20), True)
        await key(page, 'z', CTRL)
        check('...with Undo, one by one', await page.ev(f'[2, 3, 5].map((i) => {GAME}.values[i])'), ['4', '6', '.'])
        await written(page)
        go(one)
        await need(page, f"{GAME}.values[5] === '.'", 'what was taken back there')
        # what is open here stays, whatever is done there but to this game
        await key(page, 'z', CTRL)
        await written(page)
        await press(page, '#su-hintbtn')
        await press(page, '#su-hint-more')
        seen = await page.ev(OPEN)
        await there('[data-set="lang"][data-value="sv"]', "lang === 'sv'")
        check('a setting changed there holds here', await page.ev("document.documentElement.lang"), 'sv')
        now = await page.ev(OPEN)
        check('...and leaves what is open here: the hint at its step, what can be done again, the clock', [now[:3], now[3] >= seen[3]], [seen[:3], True])
        check('...in the language chosen there', await text_of(page, '#su-hint-title'), await page.ev("SU_TEXT.name(SU.inspect().hint.t, 'sv')"))
        await press(page, '#su-hint-close')
        await press(page, '#su-analysis')
        await press(page, '#su-steps .su-step')
        seen = await page.ev(OPEN)
        await there('.su-check:has([data-set="timer"])', 'timer === false')
        now = await page.ev(OPEN)
        check('...or the path at its step', [now[:3], now[3] >= seen[3]], [seen[:3], True])
        await press(page, '#su-analysis-close')
        await key(page, 'y', CTRL)
        check('...and is done again', await page.ev(f'{GAME}.values[3]'), '6')
        await put(page, 6, '9')
        await written(page)
        kept = await page.ev(KEPT)
        check('what this one writes then has all of it', [kept['settings']['lang'], [kept['games'][kept['current']]['values'][i] for i in (2, 3, 5, 6)]], ['sv', ['4', '6', '.', '9']])
        go(two)
        await until(page, f"{GAME}.values[6] === '9'", limit=20)
        await page.ev('SU.test.solveAll()')
        await solved_card(page)
        go(one)
        solved = await page.ev("SU.t('solvedElsewhere')")
        check('a game solved there is said to be here, and stays on the board', [await until(page, f'{GAME}.over', limit=20), await text_of(page, '#su-toast'), await page.ev(f'{GAME}.values[6]')], [True, solved, '9'])
        await put(page, 7, '1')
        await page.ev('SU.test.solveAll()')
        await solved_card(page)
        check('...and gone on with to its end here too it is not counted again, which the card says',
              await page.ev(f"[{KEPT}.history.length, {KEPT}.stats[2].solved, document.getElementById('su-solved-what').textContent.endsWith({json.dumps(solved)})]"), [1, 1, True])
        await press(page, '#su-solved-home')
        await shows(page, 'home')
        check('...nor offered to be gone on with', await page.ev(f"[document.getElementById('su-continue').hidden, document.getElementById('su-going').hidden, Object.keys({KEPT}.games)]"), [True, True, []])
    finally:
        go(two)
        await page.call('Target.closeTarget', {'targetId': page.tid})
        go(one)


RING = """(() => { const e = document.activeElement, s = getComputedStyle(e);
  return [e === document.body || !document.querySelector('dialog[open]').contains(e) ? 'nothing' : 'something', s.outlineStyle !== 'none' && parseFloat(s.outlineWidth) > 0]; })()"""


# two taps at once in the middle of something: what lay under each of them
TWICE = """((sel) => { const r = document.querySelector(sel).getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2;
  return [0, 1].map(() => { const e = document.elementFromPoint(x, y), on = e.closest('button');
    e.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, detail: 1, clientX: x, clientY: y })); return on ? on.id || on.className : ''; }); })(%s)"""


# a point near the edge of the open box where there is nothing to press, one beside the box, and whether the first is the box itself and nothing that is in it
EDGE = """(() => { const d = document.querySelector('dialog[open]'), r = d.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2;
  const at = [4, 8, 12].flatMap((k) => [[r.left + k, y], [r.right - k, y], [x, r.top + k], [x, r.bottom - k]]).map((p) => [p, document.elementFromPoint(...p)])
    .filter(([, e]) => e && d.contains(e) && !e.closest('button, a, input, textarea, select, label, summary'));
  const own = at.find(([, e]) => e === d), [p] = own || at[0];
  return [p, [r.left - 30, p[1]], !!own]; })()"""


async def part_dialogs(page):
    """The settings, longer than the window; where the keyboard starts on the card at the end of a game; that it keeps its place where choices are drawn again;
    and that the second of two quick taps presses nothing that the first one has brought."""
    await open_tab(page)
    await start(page, P1, level=2)
    await menu(page, 'settings')
    await need(page, "document.getElementById('su-settings').open", 'the settings')
    check('opened by a press: something in it has the focus, and no ring', await page.ev(RING), ['something', False])
    await key(page, 'Tab')
    check('...and a ring as soon as a key is used', await settle(page, RING, ['something', True], limit=20), ['something', True])
    body = "document.getElementById('su-settings-body')"
    check('longer than the window, its body scrolls under a head that stays',
          await page.ev(f"[{body}.scrollHeight > {body}.clientHeight, document.getElementById('su-settings').scrollHeight <= document.getElementById('su-settings').clientHeight]"), [True, True])
    await press(page, '[data-set="hintStyle"][data-value="all"]')
    at = await page.ev(f'{body}.scrollTop')
    check('a choice made further down: it holds, and the list stays where it was', [await page.ev("SU.inspect().settings.hintStyle"), at > 0], ['all', True])
    await page.ev("(document.querySelector('[data-set=\"hintStyle\"][data-value=\"steps\"]').focus({ preventScroll: true }), true)")
    await key(page, 'Enter')
    check('...made by the keyboard, the keyboard stays on it', await page.ev(f"[SU.inspect().settings.hintStyle, document.activeElement.dataset.value, {body}.scrollTop]"), ['steps', 'steps', at])
    await key(page, 'Escape')
    check('Escape closes it', await until(page, "!document.getElementById('su-settings').open", limit=20), True)
    for name, on, off in (('coords', "document.querySelector('#su-board .su-board').classList.contains('has-coords')", False),
                          ('counts', "!document.getElementById('su').classList.contains('hide-counts')", True),
                          ('timer', "!document.getElementById('su-timer').classList.contains('is-hidden')", True)):
        await menu(page, 'settings')
        await press(page, f'#su-settings-body .su-check:has([data-set="{name}"])')
        await press(page, '#su-settings [data-close]')
        check(f'{name}: the other way round at once', await page.ev(on), not off)
    # the last digit by the keyboard, and then Enter
    i = await page.ev('SU.test.fillButOne()')
    d = await page.ev(f'{GAME}.solution[{i}]')
    await press(page, cell(i))
    await key(page, d)
    await solved_card(page)
    check('the last digit typed: the card has the keyboard on Next puzzle, ringed', [await page.ev('document.activeElement.id'), await page.ev(RING)], ['su-solved-next', ['something', True]])
    await key(page, 'Enter')
    await need(page, f"{VIEW} === 'game' && !{GAME}.done && {STILL}", 'the next puzzle')
    check('...and Enter goes on to the next puzzle of the level', [await page.ev(f'[{GAME}.kind, {GAME}.level]'), await page.ev("!!document.querySelector('dialog[open]')")], [['lib', 2], False])
    # choices that are drawn again when one of them is made

    async def chosen(sel):
        await need(page, f'!!document.querySelector({json.dumps(sel)})', sel)
        await page.ev(f'(document.querySelector({json.dumps(sel)}).focus(), true)')
        await key(page, 'Enter')
        await frames(page)
        return await page.ev(f"[document.activeElement === document.querySelector({json.dumps(sel)}), document.activeElement.getAttribute('aria-selected') || document.activeElement.getAttribute('aria-checked')]")
    await menu(page, 'print')
    check('printing: the keyboard stays on what is chosen', [await chosen('[data-print="what-lib"]'), await chosen('[data-print="per-6"]')], [[True, 'true'], [True, 'true']])
    await press(page, '#su-print [data-close]')
    entry = {'kind': 'own', 'level': 2, 'n': 0, 'secs': 300, 'hints': 0, 'mistakes': 0, 'givens': dots(P1)}
    await seed(page, blank_store(history=[{**entry, 'at': 1797000000000}, {**entry, 'level': 5, 'secs': 900, 'at': 1797100000000}]))
    await press(page, '#su-tile-library')
    await need(page, "document.querySelectorAll('.su-libcell').length === 100", 'the library')
    check('...as on the levels of the library', [await chosen('#su-lib-levels [data-level="3"]'), await page.ev('SU.inspect().libLevel')], [[True, 'true'], 3])
    await press(page, '#su-back')
    await press(page, '#su-tile-stats')
    check('...and on those of the times', [await chosen('#su-times-levels [data-level="2"]'), await page.ev('SU.inspect().timesLevel')], [[True, 'true'], 2])
    # a second tap on what the first one has brought: a puzzle of the list, a question's Yes
    await size(page, 390, 664, touch=True)
    await press(page, '#su-back')
    await shows(page, 'home')
    got = await page.ev(TWICE % json.dumps('#su-tile-library'))
    await frames(page, 3)
    check('a tile tapped twice: the library, and no puzzle of it opened', [got, await page.ev(VIEW)], [['su-tile-library', 'su-libcell'], 'library'])
    await start(page, P1, level=2)
    await press(page, cell(2))
    await press(page, '#su-pad [data-d="4"]')
    item, yes = '#su-menu [data-act="restart"]', '#su-ask-foot .su-btn-go'
    middle = "((s) => { const r = document.querySelector(s).getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; })(%s)"
    await menu(page, 'restart')
    await need(page, "document.getElementById('su-ask').open", 'the question')
    was = await page.ev(middle % json.dumps(yes))
    await answer(page, 'No')
    await press(page, '#su-menubtn2' if await page.ev("!document.getElementById('su-menubtn').offsetParent") else '#su-menubtn')
    at = await page.ev(middle % json.dumps(item))
    # (put where its Yes is under the finger, as on some phones it is by itself)
    await page.ev(f"(document.getElementById('su-ask').style.translate = '{at[0] - was[0]}px {at[1] - was[1]}px', true)")
    got = await page.ev(TWICE % json.dumps(item))
    check('Start again tapped twice: the question stands, and the game', [got[1], await page.ev("document.getElementById('su-ask').open"), await page.ev(f'{GAME}.values[2]')],
          ['su-btn su-btn-go', True, '4'])
    await asyncio.sleep(0.5)        # a tap of its own
    await press(page, yes)
    check('...and a tap of its own on Yes counts', await until(page, f"{GAME}.values[2] === '.'", limit=20), True)
    await page.ev("(document.getElementById('su-ask').style.translate = '', true)")
    await press(page, '#su-hintbtn')
    got = await page.ev(TWICE % json.dumps('#su-hint-more'))
    check('Show more tapped twice: both count', [got, await page.ev('SU.inspect().hint.level')], [['su-hint-more', 'su-hint-more'], 3])
    before = await page.ev(f'{GAME}.values')
    got = await page.ev(TWICE % json.dumps('#su-hint-more'))
    await asyncio.sleep(0.45)
    check('...and tapped on and on it stays at its last step, which it does not do', [got, await page.ev(TWICE % json.dumps('#su-hint-more')), await page.ev('SU.inspect().hint.level'), await page.ev(f'{GAME}.values') == before],
          [['su-hint-more', 'su-hint-more'], ['su-hint-more', 'su-hint-more'], 4, True])
    await press(page, '#su-hint-close')
    await press(page, '#su-hintbtn')
    got = await page.ev("""(() => { const b = document.getElementById('su-hint-more'), tap = () => { const r = b.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2;
      document.elementFromPoint(x, y).dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, detail: 1, clientX: x, clientY: y })); };
      tap(); b.style.translate = '0 -25px'; tap(); b.style.translate = ''; return SU.inspect().hint.level; })()""")
    check('...and tapped twice where the first tap has moved it a little: both count', got, 3)
    # what closes a box: a press beside it, and none in it
    await size(page, 1280, 800)
    await seed(page, None)
    await start(page, P1, level=2)
    box = "((document.querySelector('dialog[open]') || {}).id || '')"
    got = {}
    for name in ('help', 'settings', 'print', 'share', 'solved'):
        if name == 'solved':
            await page.ev('SU.test.solveAll()')
        else:
            await menu(page, name)
        await need(page, f"{box} === 'su-{name}'", name)
        await frames(page, 3)
        inside, beside, own = await page.ev(EDGE)
        got[name] = [own]
        # pressed at its edge (the card at the end has margins that are its own); marked in it, and let go of beside it; pressed beside it
        for a, b in ((inside, inside), (inside, beside), (beside, beside)):
            await drag(page, [a, b])
            await frames(page, 2)
            got[name].append(await page.ev(box))
    check('a box stays when its margin is pressed and when what is marked in it is let go of beside it; a press beside it closes it', got, {n: [n == 'solved', f'su-{n}', f'su-{n}', ''] for n in got})
    # the card at the end of a game, closed
    card = "[document.getElementById('su-solved').innerText, SU.test.store().history.length]"
    await menu(page, 'result')
    await solved_card(page)
    first = await page.ev(card)
    await key(page, 'Escape')
    await need(page, f"{box} === ''", 'the card closed')
    await menu(page, 'result')
    await solved_card(page)
    check('the card at the end of a game, closed: Show the result, in the menu, brings it back as it was, and the game is counted once', [await page.ev(card) == first, first[1], first[0].split('\n')[0]], [True, 1, 'Solved!'])
    await press(page, '#su-solved-home')
    await shows(page, 'home')
    # the box for text, with something in it
    await press(page, '#su-tile-import')
    await press(page, '#su-paste-text')
    await need(page, f"{box} === 'su-ask'", 'the box for text')
    inside, beside, own = await page.ev(EDGE)
    await drag(page, [inside, inside])
    await frames(page, 2)
    check('the box for text stays when its own margin is pressed', [own, await page.ev(box)], [True, 'su-ask'])
    await page.ev("(document.getElementById('su-ask-input').focus(), true)")
    await page.call('Input.insertText', {'text': P1[:40]}, session=page.sid)
    await drag(page, [beside, beside])
    await frames(page, 2)
    check('...with something written in it: a press beside it does not take that away', await page.ev(f"[{box}, document.getElementById('su-ask-input').value]"), ['su-ask', P1[:40]])
    await page.ev("(document.getElementById('su-ask-input').value = '', true)")
    await drag(page, [beside, beside])
    check('...with nothing in it, it is closed', await settle(page, box, '', limit=20), '')


RECTS = """(() => {
  const r = (s) => { const b = document.querySelector(s).getBoundingClientRect(); return [b.left, b.top, b.width, b.height].map((x) => Math.round(x * 10) / 10); };
  return { board: r('#su-board .su-board'), tools: r('#su-tools'), keys: r('#su-keys'), pad: r('#su-pad'), foot: r('#su-panel-foot') };
})()"""
# whether what is on the screen is whole there: the board with its numbers, the tools and the keys
WHOLE = """(() => {
  const W = innerWidth, H = innerHeight, out = [];
  for (const s of ['#su-board .su-board', '#su-tools .su-tool', '#su-pad .su-key', '.has-coords .su-coord-r', '.has-coords .su-coord-c']) for (const e of document.querySelectorAll('#su-game ' + s)) {
    const b = e.getBoundingClientRect();
    if (b.width && (b.left < -0.5 || b.top < -0.5 || b.right > W + 0.5 || b.bottom > H + 0.5)) { out.push(s); break; }
  }
  return out;
})()"""
LAPS = """((a, b) => {
  const p = document.querySelector(a).getBoundingClientRect(), q = document.querySelector(b).getBoundingClientRect();
  return Math.min(p.right, q.right) - Math.max(p.left, q.left) > 1 && Math.min(p.bottom, q.bottom) - Math.max(p.top, q.top) > 1;
})(%s, %s)"""
SIZES = [('a laptop', 1280, 800, False), ('a phone', 390, 664, True), ('a small phone', 360, 560, True), ('a phone on its side', 844, 340, True),
         ('a tablet', 820, 1080, True), ('a tablet on its side', 1180, 746, True)]
# a laptop's window at 300 % and at 400 %, a phone on its side with little left of its window, a narrow window beside another, a
# phone that shares its screen, and a small window
SMALL = [(427, 227, False), (320, 170, False), (480, 263, False), (568, 232, True), (412, 360, True), (412, 420, True), (320, 330, True), (540, 460, False), (540, 500, False)]
# the tools and the keys that are shown: which of them are not whole in the window or have something over an edge, and how big the smallest is
SMALL_KEYS = """(() => { const all = [...document.querySelectorAll('#su-tools .su-tool, #su-pad .su-key')].filter((e) => e.getClientRects().length), name = (e) => e.id || e.dataset.d;
  const over = all.filter((e) => { const b = e.getBoundingClientRect(), x = (b.left + b.right) / 2, y = (b.top + b.bottom) / 2;
    return b.left < -0.5 || b.top < -0.5 || b.right > innerWidth + 0.5 || b.bottom > innerHeight + 0.5
      || [[x, b.top + 2], [x, b.bottom - 2], [b.left + 2, y], [b.right - 2, y]].some((at) => { const hit = document.elementFromPoint(...at); return !(hit && (hit === e || e.contains(hit))); }); });
  return [all.length, over.map(name), Math.floor(Math.min(...all.flatMap((e) => { const b = e.getBoundingClientRect(); return [b.width, b.height]; })))]; })()"""


async def part_layout(page):
    """Nothing moves when something opens, and nothing is out of reach, at six sizes."""
    await open_tab(page, store=blank_store(settings={'coords': True}))
    # what no window here shows, but a phone does: its browser's bars are not in vh, and on its side it enlarges wide texts
    css = await page.ev("fetch('sudoku/css/sudoku.css').then((r) => r.text()).then((s) => s.replace(/\\/\\*[^]*?\\*\\//g, ''))")
    check('the height of the window is taken as it is seen, and never in vh', [re.findall(r'[^\n]*\d[sl]?vh\b[^\n]*', css), '--h: 100dvh' in css], [['.su-body { --h: 100vh; }'], True])
    check('...and the size of texts is the page\'s own on a phone', bool(re.search(r'html \{[^}]*-webkit-text-size-adjust: 100%', css)), True)
    for name, w, h, touch in SIZES:
        go = tap if touch else press
        await size(page, w, h, touch)
        await start(page, library(4, 1, skip=300)[0], level=4)
        await frames(page, 3)
        check(f'{name}: the board with its numbers, the tools and the keys are whole on the screen', await page.ev(WHOLE), [])
        inside = await page.ev("(() => { const c = document.querySelector('#su-board .su-cell').getBoundingClientRect(); return [...document.querySelectorAll('#su-board .su-coord-r')].some((e) => e.getBoundingClientRect().right > c.left + 1); })()")
        check(f'{name}: ...the numbers in the margin, not in the cells', inside, False)
        await page.ev("(document.getElementById('su-fillnotes').click(), true)")
        still = await page.ev(RECTS)
        moved, stood = [], {}
        await go(page, '#su-hintbtn')
        for k in range(1, 5):
            await need(page, f'SU.inspect().hint && SU.inspect().hint.level === {k}', f'step {k} of the hint')
            await frames(page)
            if await page.ev(RECTS) != still:
                moved.append(k)
            for b, x, y in await page.ev("[...document.querySelectorAll('#su-hint-actions button')].filter((b) => b.offsetWidth).map((b) => { const r = b.getBoundingClientRect(); return [b.id, Math.round(r.left), Math.round(r.top)]; })"):
                stood.setdefault(b, set()).add((x, y))
            if k < 4:
                await go(page, '#su-hint-more')
        check(f'{name}: a hint moves nothing, at any of its steps', moved, [])
        check(f'{name}: ...nor does one of its own buttons move another', {b: len(at) for b, at in stood.items()}, {'su-hint-lesson': 1, 'su-hint-more': 1, 'su-hint-apply': 1})
        check(f'{name}: ...and lies clear of the board', await page.ev(LAPS % ('"#su-board .su-board"', '"#su-hint"')), False)
        await go(page, '#su-hint-close')
        await go(page, '#su-colour')
        await frames(page)
        now = await page.ev(RECTS)
        # (on a phone they take the room of the row under the keys as well)
        check(f'{name}: nor do the colours', [now['board'], now['tools'], now['keys'][:3]], [still['board'], still['tools'], still['keys'][:3]])
        small = await page.ev("Math.min(...[...document.querySelectorAll('#su-colours button')].map((b) => Math.min(b.offsetWidth, b.offsetHeight)))")
        check(f'{name}: ...each big enough to press', small >= (24 if not touch or h < 400 else 26), True)
        await go(page, '#su-colour')
        await page.ev("(document.getElementById('su-analysis').click(), true)")
        await need(page, 'SU.inspect().path !== null', 'the path')
        await frames(page)
        check(f'{name}: the solution path moves nothing and lies clear of the board', [await page.ev(RECTS + '.board'), await page.ev(LAPS % ('"#su-board .su-board"', '"#su-analysis-panel"'))], [still['board'], False])
        await page.ev("(document.querySelectorAll('#su-steps .su-step')[20].click(), true)")
        await frames(page)
        for b in ('#su-step-prev', '#su-step-next', '#su-step-use'):
            await spot(page, b)
        check(f'{name}: ...a step\'s keys can be pressed', await page.ev('SU.inspect().preview.k'), 20)
        if await page.ev("!document.getElementById('su-analysis-close').offsetParent"):
            await go(page, '#su-step-list')     # with little room the step stands in the list's place
        await go(page, '#su-analysis-close')
        # the last items of the menu
        small = await page.ev("!document.getElementById('su-menubtn').offsetParent")
        await go(page, '#su-menubtn2' if small else '#su-menubtn')
        await go(page, '#su-menu [data-act="settings"]')
        check(f'{name}: the last item of the menu can be pressed', await until(page, "document.getElementById('su-settings').open", limit=20), True)
        side = await page.ev("!!document.querySelector('[data-set=\"side\"][data-value=\"left\"]')")
        check(f'{name}: ...and the settings are all there', side, True)
        await go(page, '#su-settings [data-close]')
        await need(page, "!document.getElementById('su-settings').open", 'the settings closed')
        wide = await page.ev('document.documentElement.scrollWidth')
        check(f'{name}: the page is no wider than the window', wide <= w, True)
        # a message lies clear of the board, and of the keys where there is room; what it lies over can be pressed
        await go(page, '#su-menubtn2' if small else '#su-menubtn')
        await go(page, '#su-menu [data-act="copy"]')
        await need(page, "!document.getElementById('su-toast').hidden && document.getElementById('su-toast').textContent === 'Copied.'", 'the message')
        over = [s for s in ('#su-board .su-board', '#su-keys') if await page.ev(LAPS % (json.dumps(s), json.dumps('#su-toast')))]
        check(f'{name}: a message covers neither the board nor the keys', over, ['#su-keys'] if name == 'a small phone' else [])
        check(f'{name}: ...and takes no press', await page.ev("(() => { const b = document.getElementById('su-toast').getBoundingClientRect(); const e = document.elementFromPoint(b.left + b.width / 2, b.top + b.height / 2); return !!e && e.id !== 'su-toast' && b.left >= 0 && b.right <= innerWidth; })()"), True)
    # windows with little room
    for w, h, touch in SMALL:
        go = tap if touch else press
        await size(page, w, h, touch)
        await start(page, library(4, 1, skip=300)[0], level=4)
        await frames(page, 3)
        n, over, small = await page.ev(SMALL_KEYS)
        check(f'{w} x {h}: the board is whole in the window, and so are the tools and the keys, none under another and each big enough to press', [await page.ev(WHOLE), n, over, small >= 24 or small], [[], 14, [], True])
        await go(page, '#su-hintbtn')
        stood = {}
        for k in range(1, 5):
            await need(page, f'SU.inspect().hint && SU.inspect().hint.level === {k}', f'step {k} of the hint')
            for b, x, y in await page.ev("[...document.querySelectorAll('#su-hint-actions button')].filter((b) => b.offsetWidth).map((b) => { const r = b.getBoundingClientRect(); return [b.id, Math.round(r.left), Math.round(r.top)]; })"):
                stood.setdefault(b, set()).add((x, y))
            if k < 4:
                await go(page, '#su-hint-more')
        if h > 200:         # (in the lowest one they are in several rows, and scrolled to)
            check('...none of the hint\'s buttons moves another', {b: len(at) for b, at in stood.items()}, {'su-hint-lesson': 1, 'su-hint-more': 1, 'su-hint-apply': 1})
        clear = [await page.ev(LAPS % ('"#su-board .su-board"', '"#su-hint"'))]
        await spot(page, '#su-hint-apply')
        await go(page, '#su-hint-close')
        await page.ev("(document.getElementById('su-analysis').click(), true)")
        await need(page, 'SU.inspect().path !== null', 'the path')
        await frames(page)
        clear.append(await page.ev(LAPS % ('"#su-board .su-board"', '"#su-analysis-panel"')))
        await go(page, '#su-analysis-close')
        check('...the hint and the solution path lie clear of the board, and can be closed', clear, [False, False])
        small = await page.ev("!document.getElementById('su-menubtn').offsetParent")
        await go(page, '#su-menubtn2' if small else '#su-menubtn')
        await go(page, '#su-menu [data-act="settings"]')
        await need(page, "document.getElementById('su-settings').open", 'the settings')
        await go(page, '#su-settings [data-close]')
        check('...the last item of the menu can be pressed, and the page is no wider than the window', [await until(page, "!document.getElementById('su-settings').open", limit=20), await page.ev(f'document.documentElement.scrollWidth <= {w}')], [True, True])
    # the keys on the other side
    for name, w, h, touch in (SIZES[0], SIZES[3], SIZES[5]):
        await size(page, w, h, touch)
        await frames(page)
        right = await page.ev(RECTS)
        await menu(page, 'settings')
        await press(page, '[data-set="side"][data-value="left"]')
        await press(page, '#su-settings [data-close]')
        await frames(page)
        left = await page.ev(RECTS)
        check(f'{name}: the keys on the right, or on the left', [right['keys'][0] > right['board'][0], left['keys'][0] < left['board'][0], left['board'][2] == right['board'][2], await page.ev(WHOLE)], [True, True, True, []])
        await menu(page, 'settings')
        await press(page, '[data-set="side"][data-value="right"]')
        await press(page, '#su-settings [data-close]')


PARTS = {'carry': part_carry, 'clock': part_clock, 'history': part_history, 'held': part_held, 'colours': part_colours, 'mistakes': part_mistakes,
         'path': part_path, 'share': part_share, 'lessons': part_lessons, 'create': part_create, 'pictures': part_pictures, 'camera': part_camera, 'dropped': part_dropped, 'newgame': part_newgame, 'tabs': part_tabs, 'dialogs': part_dialogs,
         'layout': part_layout}

if __name__ == '__main__':
    asyncio.run(run(PARTS))
