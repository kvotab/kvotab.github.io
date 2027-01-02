#!/usr/bin/env python3
"""sudoku.html in a real browser as somebody meets it: the first visit and the
first steps, the home page's cards, the puzzles of one's own, the settings with
their looks, the pause by itself, how a game went, the library's choices, the
addresses of the page's places, the Help, what is printed, the page by the keys
alone, and a device that puts its own colours in the place of the page's.

Fourteen parts, each in a tab of its own: visit, steps, touch, home, mine,
settings, looks, idle, back, library, places, help, print, keys. All of them, or
those named:

    python3 sudoku/tests/test-ui-app.py
    python3 sudoku/tests/test-ui-app.py steps help

Start the server and the browser as test-ui.py says (ports 8867 and 9367, or
SU_HTTP_PORT and SU_CDP_PORT). Exit status is 0 when every check passes.
"""
import asyncio
import base64
import json
import re
import sys
import time

sys.dont_write_bytecode = True      # no __pycache__ beside the tests
from driver import (KEYS, META, ORIGIN, P1, S1, SHIFT, SMALL, URL, answer, blank_store, cell, check, frames, key, library, load, need, open_tab, press, run, seed, settle, size,
                    solved_card, spot, start, state, tap, until)

NOW = int(time.time() * 1000)
DAY = 86400000
VIEW = 'SU.inspect().view'
SEEN = "((s) => { const e = document.querySelector(s); return !!e && !!e.getClientRects().length; })(%s)"
TEXT = "((s) => { const e = document.querySelector(s); return e && e.getClientRects().length ? e.textContent.trim() : null; })(%s)"
FOCUS = "(document.activeElement && document.activeElement !== document.body ? document.activeElement.id || document.activeElement.className || document.activeElement.tagName : '')"
SAID = "document.getElementById('su-say').textContent"
# all that the page's voice for screen readers says from here on: each thing stands there for six seconds
VOICE = """(() => { const el = document.getElementById('su-say'); window.__voice = [];
  new MutationObserver(() => { if (el.textContent) __voice.push(el.textContent); }).observe(el, { childList: true, characterData: true, subtree: true }); return true; })()"""
KEYS.update({'?': (191, 'Slash', '?'), 'h': (72, 'KeyH', 'h')})


def seen(sel):
    return SEEN % json.dumps(sel)


def text(sel):
    return TEXT % json.dumps(sel)


def dots(p):
    return p.replace('0', '.')


async def go(page, tile, view):
    await press(page, tile)
    await need(page, f"{VIEW} === '{view}'", view)


async def home(page):
    await press(page, '#su-back')
    await need(page, f"{VIEW} === 'home'", 'home')


async def media(page, **features):
    """What the device asks for: forced-colors, prefers-contrast, prefers-color-scheme. False where the browser cannot be made to (Safari's engine)."""
    try:
        await page.call('Emulation.setEmulatedMedia', {'features': [{'name': k.replace('_', '-'), 'value': v} for k, v in features.items()]}, session=page.sid)
    except RuntimeError:
        return False
    await frames(page, 3)
    return True


# A key as a keyboard sends it: with no code, as the keys on the screen of a tablet or a phone may come; or one of the
# number pad with Shift held on Windows, where it is told without Num Lock and without Shift.
NO_CODE = "(document.activeElement.dispatchEvent(new KeyboardEvent('keydown', { key: '%s', code: '', bubbles: true, cancelable: true })), true)"
WINDOWS = """(() => { const e = new KeyboardEvent('keydown', { key: '%s', code: '%s', bubbles: true, cancelable: true });
  Object.defineProperty(e, 'getModifierState', { value: (k) => k === 'NumLock' }); document.activeElement.dispatchEvent(e); return true; })()"""
# The links of the page that are followed, kept and not gone to; and the keyboard put on the first link there is.
FOLLOWED = """(() => { window.__went = []; document.addEventListener('click', (e) => { const a = e.target.closest && e.target.closest('a[href]'); if (a) { __went.push(a.getAttribute('href')); e.preventDefault(); } }, true); return true; })()"""
ON_LINK = """(() => { for (const a of document.querySelectorAll('a[href]')) { if (!a.getClientRects().length || a.closest('dialog')) continue; a.focus(); if (document.activeElement === a) return a.getAttribute('href'); } return null; })()"""


async def part_visit(page):
    """Somebody comes for the first time: a welcome with the rule, a level to begin with, and nothing that has the keyboard."""
    await open_tab(page, store=None)
    check('the first visit: a welcome with the rule', [await page.ev(seen('#su-welcome')), await page.ev(text('#su-welcome-title'))], [True, 'Welcome'])
    check('...nothing has the keyboard, and no title is underlined', await page.ev(FOCUS), '')
    check('...Easy is the level to begin with', await page.ev(SUITS),
          [['Easy', 'Good to begin with']])
    check('...and no game to carry on with', await page.ev(seen('#su-continue')), False)
    check('...a small board in its place beside the words', await page.ev(SMALL), [1, 0])
    await press(page, '#su-welcome-know')
    await need(page, '!' + seen('#su-welcome'), 'the welcome put away')
    await load(page)
    check('"I know how to play": it is gone, and stays away', await page.ev(seen('#su-welcome')), False)
    # somebody who has played is not welcomed
    await seed(page, blank_store(history=[{'at': NOW, 'kind': 'lib', 'level': 2, 'n': 3, 'secs': 300}], stats={'2': {'solved': 1, 'time': 300000, 'best': 300000}}))
    check('somebody who has solved a puzzle here is not welcomed', await page.ev(seen('#su-welcome')), False)
    await seed(page, None)
    await press(page, '#su-welcome-steps')
    await need(page, f"{VIEW} === 'first'", 'the first steps')
    check('First steps opens them, at the first', await page.ev(text('#su-first-count')), '1 of 6')
    await home(page)
    check('...and Back leads home, where the welcome still is', await page.ev(seen('#su-welcome')), True)
    # started a level from there: the welcome is over
    await press(page, '#su-levels .su-level:nth-child(2)')
    await need(page, f"{VIEW} === 'game'", 'a game')
    await press(page, cell(int(await page.ev("SU.inspect().game.values.indexOf('.')"))))
    await key(page, '5')
    await home(page)
    check('somebody in the middle of a game is not welcomed', [await page.ev(seen('#su-welcome')), await page.ev(seen('#su-continue'))], [False, True])


FIRST_SAY = text('#su-first-say')
AT = 'SU.inspect().first'


async def first_at(page, k):
    await need(page, f'{AT} && {AT}.k === {k}', f'step {k + 1}')


async def part_steps(page):
    """The first steps with a mouse and the keys: what is wrong is told why, what is right leads on, and a page loaded again is where it was."""
    await open_tab(page, store=None)
    await press(page, '#su-welcome-steps')
    await first_at(page, 0)
    pad = '#su-first-pad .su-key[data-d="%d"]'
    await press(page, pad % 9)
    check('the row lacks 5, and 9 is pressed: why not, and where the 9 is', [await settle(page, FIRST_SAY, 'Not 9: the row has one already. It is marked.'),
          await page.ev("[...document.querySelectorAll('#su-first-boardhost .is-ref')].map((c) => c.textContent)")], ['Not 9: the row has one already. It is marked.', ['9']])
    await press(page, pad % 5)
    await need(page, f'{AT}.done', 'the first step done')
    check('...5: right, it stands in its cell, and the keyboard is on Next', [await page.ev(FIRST_SAY), await page.ev("document.querySelector('#su-first-boardhost [data-cell=\"38\"] .su-v').textContent"), await page.ev(FOCUS)],
          ['Right: 5 was the one digit that the row lacked.', '5', 'su-first-next'])
    await key(page, 'Enter')
    await first_at(page, 1)
    await key(page, '8')
    check('the column by the keys: 8 is in it', await settle(page, FIRST_SAY, 'Not 8: the column has one already. It is marked.'), 'Not 8: the column has one already. It is marked.')
    await press(page, '#su-first-show')
    await need(page, f'{AT}.done', 'the second step shown')
    check('...Show me puts it in, and says why', (await page.ev(FIRST_SAY) or '').startswith('The column has 8, 9, 5, 2, 1, 7, 3 and 6.'), True)
    await press(page, '#su-first-next')
    await first_at(page, 2)
    await key(page, '5')
    await need(page, f'{AT}.done', 'the third step done')
    await load(page, URL)
    # (a page opened anew begins at home; one loaded again is where it was: by its own history)
    await press(page, '#su-welcome-steps')
    for _ in range(3):
        await press(page, '#su-first-next')
        await frames(page)
    await first_at(page, 3)
    # (the page that goes is marked: it is at the same step, and would be taken for the one that comes)
    await page.ev('(window.__old = true)')
    await page.call('Page.reload', session=page.sid)
    await need(page, f"!window.__old && document.readyState === 'complete' && typeof SU === 'object' && {VIEW} === 'first'", 'the page again')
    check('the page loaded again: the same step', await page.ev(f'{AT}.k'), 3)
    await press(page, '#su-first-boardhost [data-cell="54"]')
    check('the box: a cell that has a digit, or that cannot have the 9', await until(page, f"/already/.test({FIRST_SAY} || '')"), True)
    await press(page, '#su-first-boardhost [data-cell="0"]')
    check('...a cell outside it', await settle(page, FIRST_SAY, 'That cell has a digit already.'), 'That cell has a digit already.')
    await press(page, '#su-first-boardhost [data-cell="74"]')
    await need(page, f'{AT}.done', 'the fourth step done')
    await press(page, '#su-first-next')
    await first_at(page, 4)
    await key(page, '4')
    check('the notes: a digit that cannot go there', await settle(page, FIRST_SAY, 'Not 4: it is in the cell’s row, column or box already.'), 'Not 4: it is in the cell’s row, column or box already.')
    await key(page, '6')
    await key(page, '2')
    await need(page, f'{AT}.done', 'the fifth step done')
    check('...2 and 6 stand in the cell as notes', await page.ev("document.querySelector('#su-first-boardhost [data-cell=\"3\"] .su-n').textContent"), '26')
    await press(page, '#su-first-next')
    await first_at(page, 5)
    said = []
    for n in range(3):
        await press(page, '#su-first-hint')
        await need(page, f'{AT}.hint === {n + 1}', f'the hint\'s step {n + 1}')
        said.append(await page.ev(FIRST_SAY))
    check('Hint, a little at a time: three things said', [len(set(said)), all(said)], [3, True])
    await press(page, '#su-first-hint')
    await need(page, f'{AT}.done', 'the hint carried out')
    check('...and at the fourth press it does it', await page.ev("document.querySelector('#su-first-boardhost [data-cell=\"5\"] .su-v').textContent"), '7')
    await press(page, '#su-first-next')
    await first_at(page, 6)
    check('the end: two ways on', [await page.ev(text('#su-first-head')), await page.ev(seen('#su-first-play')), await page.ev(seen('#su-first-train'))], ['That is all you need', True, True])
    await press(page, '#su-first-play')
    await need(page, f"{VIEW} === 'game' && SU.inspect().game.level === 1", 'a game for beginners')
    await press(page, '#su-back')
    await need(page, f"{VIEW} === 'first'", 'the steps\' last page')
    await home(page)
    check('home: no welcome any more, and Beginner is the level to begin with', [await page.ev(seen('#su-welcome')), await page.ev("[...document.querySelectorAll('.su-level')].filter((b) => b.querySelector('.su-level-tag')).map((b) => b.querySelector('b').textContent)")],
          [False, ['Beginner']])


PHONES = [('iPhone', 390, 664), ('iPhone SE', 375, 548), ('small Android', 360, 560), ('iPhone on its side', 844, 340)]
# what of these is not wholly in the window, or lies under something else
IN_WINDOW = ("((sels) => sels.filter((s) => { const e = document.querySelector(s); if (!e) return true; const r = e.getBoundingClientRect(); if (!r.width) return true;"
             " const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return r.top < -0.5 || r.left < -0.5 || r.bottom > innerHeight + 0.5 || r.right > innerWidth + 0.5 || !(hit && (hit === e || e.contains(hit) || hit.contains(e))); }))(%s)")


# how far down Next is, and how much of what is said goes under the keys
NEXT_AT = """(() => { const say = document.getElementById('su-first-say'), r = document.createRange(); r.selectNodeContents(say);
  return [Math.round(document.getElementById('su-first-next').getBoundingClientRect().top), Math.round(r.getBoundingClientRect().bottom - document.getElementById('su-first-foot').getBoundingClientRect().top)]; })()"""


async def part_touch(page):
    """The first steps with a finger, at the sizes a phone gives: the board, the words, the keys and the buttons all in the window."""
    await open_tab(page, 390, 664, True, store=None)
    for name, w, h in PHONES:
        await size(page, w, h, True)
        await seed(page, None)
        await tap(page, '#su-welcome-steps')
        await first_at(page, 0)
        await frames(page, 3)
        check(f'{name}: the board, the words, the keys and the buttons in the window', await page.ev(IN_WINDOW % json.dumps(['#su-first-boardhost', '#su-first-head', '#su-first-pad', '#su-first-next'])), [])
        small = await page.ev("Math.min(...[...document.querySelectorAll('#su-first-pad .su-key, #su-first-acts button')].filter((b) => b.getClientRects().length).map((b) => b.getBoundingClientRect().height))")
        check(f'{name}: ...each 36 px high or more', small >= 36, True)
        await tap(page, '#su-first-pad .su-key[data-d="5"]')
        await need(page, f'{AT}.done', 'the first step done by a finger')
        await tap(page, '#su-first-next')
        await first_at(page, 1)
        check(f'{name}: ...and the next one in the window as well', await page.ev(IN_WINDOW % json.dumps(['#su-first-boardhost', '#su-first-head', '#su-first-pad', '#su-first-next'])), [])
        # through all of them: Next stays where it is, and nothing that is said lies under it
        places, under = set(), []
        for k in range(1, 6):
            await page.ev("(() => { const h = document.getElementById('su-first-hint'), s = document.getElementById('su-first-show'); if (h.hidden) s.click(); else for (let i = 0; i < 3; i++) h.click(); return true; })()")
            await frames(page, 2)
            at, over = await page.ev(NEXT_AT)
            places.add(at)
            if over > 0:
                under.append([k + 1, over])
            await page.ev("(document.getElementById('su-first-next').click(), true)")
            await frames(page, 2)
        check(f'{name}: Next has one place through all of them, and what is said is not under it', [max(places) - min(places) <= 3, under], [True, []])
    # with little room: the keys and the buttons are there all the same, each where it can be pressed
    for w, h in ((480, 320), (568, 232), (427, 227), (360, 330)):
        await size(page, w, h, True)
        await seed(page, None)
        await tap(page, '#su-welcome-steps')
        await first_at(page, 0)
        await frames(page, 3)
        out = await page.ev(IN_WINDOW % json.dumps(['#su-first-boardhost', '#su-first-next', '#su-first-show'] + [f'#su-first-pad .su-key[data-d="{d}"]' for d in range(1, 10)]))
        check(f'{w} x {h}: the board, every key and the buttons are in the window, nothing over them', out, [])
        await tap(page, '#su-first-pad .su-key[data-d="5"]')
        await need(page, f'{AT}.done', 'the first step done by a finger')
        await tap(page, '#su-first-next')
        await first_at(page, 1)


def entry(level, n, secs, days=0, **more):
    return {'at': NOW - days * DAY - n * 1000, 'kind': 'lib', 'level': level, 'n': n, 'secs': secs, 'hints': 0, 'mistakes': 0, **more}


SUITS = "[...document.querySelectorAll('.su-level')].filter((b) => b.querySelector('.su-level-tag')).map((b) => [b.querySelector('b').textContent, b.querySelector('.su-level-tag').textContent])"


async def part_home(page):
    """The home page's cards: the day's three puzzles, each at a press, the week behind them, and the level that suits."""
    await open_tab(page, store=blank_store(history=[entry(3, k, 400) for k in (3, 2, 1)]))
    check('three clean games at Medium: Hard is the one to try', await page.ev(SUITS), [['Hard', 'Time to try']])
    await seed(page, blank_store(history=[entry(3, k, 400, hints=1) for k in (3, 2, 1)]))
    check('...with a hint in each: Medium still', await page.ev(SUITS), [['Medium', 'Suits you']])
    await seed(page, blank_store(history=[entry(5, k, 900, hints=6) for k in (3, 2, 1)]))
    check('...with many at Expert: Hard', await page.ev(SUITS), [['Hard', 'Suits you']])
    tiers = "[...document.querySelectorAll('.su-today-one')].map((b) => [b.dataset.tier, b.querySelector('small').textContent])"
    await need(page, 'SU.test.lib() && true', 'the library\'s list')
    check('the day\'s three puzzles', await settle(page, tiers, [['easy', 'Play'], ['hard', 'Play'], ['expert', 'Play']]), [['easy', 'Play'], ['hard', 'Play'], ['expert', 'Play']])
    await press(page, '.su-today-one[data-tier="easy"]')
    await need(page, f"{VIEW} === 'game' && SU.inspect().game.kind === 'daily'", 'the day\'s easy puzzle')
    check('...at a press: today\'s easy one', await page.ev('[SU.inspect().game.tier, SU.inspect().game.level]'), ['easy', 2])
    await press(page, cell(int(await page.ev("SU.inspect().game.values.indexOf('.')"))))
    # (a game is written a moment after its last move: a long moment here, so that it is not by the time the cards are drawn)
    await page.ev("(window.__soon = setTimeout, window.setTimeout = (f, ms, ...a) => window.__soon(f, ms === 250 ? 5000 : ms, ...a), true)")
    await key(page, str(await page.ev("SU.inspect().game.solution[SU.inspect().game.values.indexOf('.')]")))
    await home(page)
    check('...left at once after a digit: begun, and said so', (await page.ev(tiers))[0], ['easy', 'Started'])
    await page.ev('(window.setTimeout = window.__soon, true)')
    await press(page, '.su-today-one[data-tier="easy"]')
    await need(page, f"{VIEW} === 'game'", 'the puzzle again')
    await page.ev('SU.test.solveAll()')
    await solved_card(page)
    await press(page, '#su-solved-home')
    await need(page, f"{VIEW} === 'home'", 'home')
    got = await page.ev(tiers)
    check('...solved: its time, and a dot on today in the week', [got[0][1].startswith('✓ '), await page.ev("[...document.querySelectorAll('.su-today-day')].map((d) => [d.classList.contains('is-today'), d.classList.contains('is-done')]).filter((x) => x[0] || x[1])")], [True, [[True, True]]])
    check('...and the streak in words', await page.ev(text('#su-daily-sub')) != 'Three new puzzles every day', True)
    solved = await page.ev("[...document.querySelectorAll('.su-level')].map((b) => b.querySelector('.su-level-count').textContent)")
    check('the levels say how many are solved, and in what time', bool(re.match(r'✓ \d+ · \d+:\d\d$', solved[1])), True)


ITEM = "[...document.querySelectorAll('.su-mine-item')].map((e) => [e.querySelector('b').textContent, [...e.querySelectorAll('small')].pop().textContent])"


async def part_mine(page):
    """The puzzles of one's own: kept as they come in, given a name, shared, taken away and back."""
    await open_tab(page, store=blank_store(seen={'welcome': NOW}))
    check('none yet: the tile says where they come from', await page.ev(text('#su-mine-sub')), 'From photos, typed in or sent to you')
    await go(page, '#su-tile-mine', 'mine')
    check('...and the list, how one gets there', (await page.ev(text('#su-mine-lead')) or '').startswith('There is nothing here yet.'), True)
    await home(page)
    # typed in
    await go(page, '#su-tile-create', 'create')
    await page.ev(f"(() => {{ const d = new DataTransfer(); d.setData('text', '{P1}'); document.dispatchEvent(new ClipboardEvent('paste', {{ clipboardData: d, bubbles: true, cancelable: true }})); return true; }})()")
    await need(page, 'SU.inspect().create.result && true', 'the puzzle checked')
    await press(page, '#su-create-play')
    await need(page, f"{VIEW} === 'game' && SU.inspect().game.kind === 'own'", 'the puzzle on the board')
    await press(page, cell(2))
    await key(page, '4')
    # opened from a link
    other = library(3, 1, 11)[0]
    await page.ev(f"(location.hash = '#p={dots(other)}', true)")
    await need(page, f"SU.inspect().game && SU.inspect().game.givens === '{dots(other)}'", 'the puzzle of the link')
    # (Back goes from it to the game before it, then to where that was typed in, and home)
    for _ in range(4):
        if await page.ev(VIEW) == 'home':
            break
        n = await page.ev('history.state && history.state.trail.length')
        await press(page, '#su-back')
        await need(page, f"history.state && history.state.trail.length < {n}", 'the view before')
    check('two brought in: the tile says so', await page.ev(text('#su-mine-sub')), '2 puzzles of your own')
    await go(page, '#su-tile-mine', 'mine')
    got = await page.ev(ITEM)
    check('the list has both, the latest first, with how far each has come', [got[0][0], got[1][0], got[0][1], got[1][1].split(' · ')[0]], ['Shared puzzle', 'Your puzzle', 'Not started', '2 % done'])
    check('...and a small board each, in its place', await page.ev(SMALL), [2, 0])
    await press(page, '.su-mine-item:nth-child(2) [data-does="name"]')
    await need(page, "document.getElementById('su-ask').open && document.activeElement.id === 'su-ask-line'", 'the question for a name')
    await page.call('Input.insertText', {'text': 'Saturday’s paper'}, session=page.sid)
    await key(page, 'Enter')
    await need(page, "!document.getElementById('su-ask').open", 'the name given')
    check('it is given a name, by Enter; the keyboard stays on its button', [(await page.ev(ITEM))[1][0], await page.ev("document.activeElement.dataset.does")], ['Saturday’s paper', 'name'])
    await press(page, '.su-mine-item:nth-child(2) .su-going-open')
    await need(page, f"{VIEW} === 'game' && SU.inspect().game.givens === '{dots(P1)}'", 'the puzzle by its name')
    check('...which its game has, and it goes on where it was', [await page.ev(text('#su-title')), (await state(page))['game']['values'][2]], ['Saturday’s paper', '4'])
    await press(page, '#su-back')
    await need(page, f"{VIEW} === 'mine'", 'back in the list')
    await press(page, '.su-mine-item:nth-child(2) [data-does="share"]')
    await need(page, "document.getElementById('su-share').open", 'the sharing')
    check('shared from the list: its link', await page.ev("document.querySelector('.su-share-link').value.split('#')[1]"), 'p=' + P1.replace('.', '0'))
    await press(page, '#su-share [data-close]')
    was = (await page.ev(ITEM))[1]
    await press(page, '.su-mine-item:nth-child(2) [data-does="away"]')
    await need(page, "document.querySelectorAll('.su-mine-item').length === 1", 'one of them taken away')
    check('taken away: its game too', await page.ev(f"Object.values(SU.test.store().games).filter((g) => g.givens === '{dots(P1)}').length"), 0)
    await press(page, '.su-toast-do')
    await need(page, "document.querySelectorAll('.su-mine-item').length === 2", 'it is back')
    check('...and Undo brings both back', [(await page.ev(ITEM))[1], was[0], await page.ev(f"Object.values(SU.test.store().games).filter((g) => g.givens === '{dots(P1)}').length")], [was, 'Saturday’s paper', 1])
    # a store from before the list was kept
    g = {'id': 'imp:' + dots(P1), 'kind': 'imp', 'level': 2, 'givens': dots(P1), 'values': dots(P1)[:2] + '4' + dots(P1)[3:], 'elapsed': 9000, 'started': NOW - DAY, 'at': NOW - DAY}
    await seed(page, blank_store(games={g['id']: g}, history=[entry(3, 0, 200, 2, kind='shared', givens=dots(other))]))
    await go(page, '#su-tile-mine', 'mine')
    check('a store without a list has them from its games', [x[1].split(' · ')[0] for x in await page.ev(ITEM)], ['2 % done', 'Solved in 3:20'])


NAV = "[...document.querySelectorAll('#%s-nav [data-go]')].filter((b) => b.getClientRects().length).map((b) => b.textContent)"
MARKED = "[...document.querySelectorAll('#%s-nav [aria-current]')].map((b) => b.dataset.go)"
# how far the top of a section is from the top of what it is read in
TOP_OF = "(() => { const b = document.getElementById('su-%s-body'), s = b.querySelector('[data-sec=\"%s\"]'); return Math.round(s.getBoundingClientRect().top - b.getBoundingClientRect().top); })()"


async def part_settings(page):
    """The settings in sections: gone to by their names, marked as they are read; what is chosen holds, and the keyboard keeps its place."""
    await open_tab(page, store=blank_store(seen={'welcome': NOW}))
    await press(page, '#su-setbtn')
    await need(page, "document.getElementById('su-settings').open", 'the settings')
    check('their sections, by name', await page.ev(NAV % 'su-settings'), ['Looks', 'Play', 'This device', 'Data', 'About'])
    check('...the first is marked', await page.ev(MARKED % 'su-settings'), ['looks'])
    await press(page, '#su-settings-nav [data-go="data"]')
    check('a name pressed: its section comes to the top, marked, with the keyboard on its heading',
          [await until(page, f"Math.abs({TOP_OF % ('settings', 'data')}) <= 2"), await page.ev(MARKED % 'su-settings'), await page.ev(FOCUS)], [True, ['data'], 'su-set-data-title'])
    # what is over it changes, in that moment or later, in a browser that does not keep the place by itself (as Safari does not)
    body, there = "document.getElementById('su-settings-body')", f"Math.abs({TOP_OF % ('settings', 'data')}) <= 2"
    to_data, words = "document.querySelector('#su-settings-nav [data-go=\"data\"]').click()", "document.getElementById('su-set-offline').append('words '.repeat(90))"
    await page.ev(f"({body}.style.overflowAnchor = 'none', true)")
    for what, first, then in (('the settings are drawn anew just then', f"{to_data}, askToInstall(['no'])", 'true'), ('something over it is filled in just then', f'{to_data}, {words}', 'true'),
                              ('something over it is filled in later', to_data, words)):
        await page.ev(f"({body}.dispatchEvent(new WheelEvent('wheel', {{ bubbles: true }})), {body}.scrollTo(0, 0), true)")
        await settle(page, MARKED % 'su-settings', ['looks'])
        await page.ev(f'({first}, true)')
        await frames(page, 3)
        await page.ev(f'({then}, true)')
        await frames(page, 3)
        check(f'...and when {what}', [await page.ev(there), await page.ev(MARKED % 'su-settings'), await page.ev(FOCUS)], [True, ['data'], 'su-set-data-title'])
    # opened again it is not where it was left
    await press(page, '#su-settings [data-close]')
    await need(page, "!document.getElementById('su-settings').open", 'the settings closed')
    await press(page, '#su-setbtn')
    check('opened again: from the top, the first marked', [await settle(page, MARKED % 'su-settings', ['looks']), await page.ev(f'{body}.scrollTop')], [['looks'], 0])
    # a screen reader brings what it reads into sight, and its press is a click: no wheel, no pointer and no key
    play, on = "document.querySelector('#su-settings-nav [data-go=\"play\"]').click()", f'{body}.scrollBy(0, 150)'
    for what, first, then in (('something is filled in', f'{on}, true', "document.querySelector('[data-set=\"counts\"]').closest('label').append(' ')"),
                              ('a choice is made by it', 'true', f"{on}, document.querySelector('[data-set=\"hintStyle\"][data-value=\"all\"]').click()")):
        for step in (play, first, then):
            await page.ev(f'({step}, true)')
            await frames(page, 3)
        check(f'read on by a screen reader, it stays where it is read when {what}', [abs(await page.ev(TOP_OF % ('settings', 'play')) + 150) <= 1, await page.ev(MARKED % 'su-settings')], [True, ['play']])
    check('...and the choice is made', await page.ev('SU.inspect().settings.hintStyle'), 'all')
    await press(page, '#su-settings-nav [data-go="about"]')
    check('...the last, which is too short to reach the top, is marked as well', await settle(page, MARKED % 'su-settings', ['about']), ['about'])
    await page.ev("(document.getElementById('su-settings-body').dispatchEvent(new WheelEvent('wheel', { bubbles: true })), document.getElementById('su-settings-body').scrollTo(0, 0), true)")
    check('...and read from the top again, the first', await settle(page, MARKED % 'su-settings', ['looks']), ['looks'])
    # the theme is the whole site's
    theme = "[document.documentElement.getAttribute('data-theme'), localStorage.getItem('kvot-theme')]"
    await press(page, '#su-settings [data-set="theme"][data-value="dark"]')
    check('the theme: dark, for all pages', await settle(page, theme, ['dark', 'dark']), ['dark', 'dark'])
    await media(page, prefers_color_scheme='light')
    device = await page.ev("matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'")
    await press(page, '#su-settings [data-set="theme"][data-value="auto"]')
    check('...as the device has it: none is remembered', [await settle(page, theme, [device, None]), await page.ev("document.querySelector('[data-set=\"theme\"][aria-checked=\"true\"]').dataset.value")], [[device, None], 'auto'])
    await media(page)
    await press(page, '#su-settings [data-set="theme"][data-value="light"]')
    # a choice by the keys: one Tab stop, the arrows choose
    await page.ev("(document.querySelector('[data-set=\"mistakes\"][aria-checked=\"true\"]').focus(), true)")
    await key(page, 'ArrowRight')
    check('a choice by the arrow keys: chosen, and the keyboard on it', await settle(page, "[SU.inspect().settings.mistakes, document.activeElement.dataset.value]", ['never', 'never']), ['never', 'never'])
    await key(page, 'Tab')
    check('...and Tab goes on to the next setting', await page.ev("document.activeElement.dataset.set !== 'mistakes' && document.activeElement.closest('#su-settings-body') !== null"), True)
    await press(page, '#su-settings [data-set="idle"]')
    check('a box unticked holds', await settle(page, 'SU.inspect().settings.idle', False), False)
    await load(page)
    check('...after the page is loaded again too', await page.ev('[SU.inspect().settings.idle, SU.inspect().settings.mistakes]'), [False, 'never'])
    # the browser's own question about the app: one that it will not ask just now stays where it is
    await page.ev("askToInstall(['no', 'accepted'])")
    await press(page, '#su-setbtn')
    await press(page, '#su-settings-nav [data-go="device"]')
    await press(page, '#su-install')
    check('Install, and the browser will not ask: the button stays', [await settle(page, 'window.__prompts', 1), await page.ev(seen('#su-install'))], [1, True])
    await frames(page, 3)
    await press(page, '#su-install')
    check('...pressed again it asks, and after a yes the button is gone', [await settle(page, 'window.__prompts', 2), await settle(page, seen('#su-install'), False)], [2, False])
    await press(page, '#su-settings [data-close]')
    # on a phone the names are a row above
    await size(page, 390, 664, True)
    await load(page)
    await tap(page, '#su-setbtn')
    await need(page, "document.getElementById('su-settings').open", 'the settings on a phone')
    await tap(page, '#su-settings-nav [data-go="about"]')
    check('on a phone: a row of names, the one gone to in sight', [await settle(page, MARKED % 'su-settings', ['about']), await page.ev("(() => { const n = document.getElementById('su-settings-nav').getBoundingClientRect(), b = document.querySelector('#su-settings-nav [aria-current]').getBoundingClientRect(); return b.left >= n.left - 0.5 && b.right <= n.right + 0.5 && n.height < 60; })()")], [['about'], True])
    check('...and there the ways to the privacy page and to us, the version in the letter\'s subject', await page.ev("[...document.querySelectorAll('.su-set-links a')].map(a => [a.textContent.trim().length > 4, /\\/privacy\\.html$/.test(a.href), /^mailto:.*Sudoku%20\\d{8}/.test(a.href)])"), [[True, True, False], [True, False, True]])
    await page.ev("(document.getElementById('su-copy-facts').scrollIntoView({ block: 'center' }), true)")
    await tap(page, '#su-copy-facts')
    await until(page, 'window.__clip.text !== null')
    facts = await page.ev('window.__clip.text') or ''
    check('the facts for a fault report are copied: the version, the browser, what is set', [bool(re.match(r'Sudoku \d{8}', str(facts))), 'mistakes never' in str(facts), 'faults: none' in str(facts)], [True, True, True])


CELL_LOOK = "(() => { const c = getComputedStyle(document.querySelector('#su-board [data-cell=\"%d\"]')), v = getComputedStyle(document.querySelector('#su-board [data-cell=\"%d\"] .su-v')); return [c.backgroundColor, v.color, parseFloat(v.fontSize)]; })()"


async def part_looks(page):
    """The board's looks and the digits' size, chosen by their pictures; and a device that asks for contrast, or puts its own colours in."""
    await open_tab(page, store=blank_store(seen={'welcome': NOW}))
    await start(page, P1, level=2)
    plain = await page.ev(CELL_LOOK % (0, 0))
    await press(page, '#su-setbtn')
    await need(page, "document.getElementById('su-settings').open", 'the settings')
    pictures = await page.ev("[...document.querySelectorAll('[data-set=\"look\"] .su-mini')].map((m) => getComputedStyle(m.querySelector('i')).backgroundColor)")
    check('three boards to choose from, each by a picture in its own colours', [len(pictures), len(set(pictures)) >= 2], [3, True])
    await press(page, '#su-settings [data-set="look"][data-value="paper"]')
    paper = await settle(page, CELL_LOOK % (0, 0), None, limit=1)
    check('paper: the board behind changes at once', paper[0] != plain[0] and paper[1] != plain[1], True)
    await press(page, '#su-settings [data-set="digits"][data-value="large"]')
    large = await settle(page, CELL_LOOK % (0, 0), None, limit=1)
    check('large digits: larger on the board', large[2] > plain[2] * 1.2, True)
    await press(page, '#su-settings [data-close]')
    fits = await page.ev("(() => { const over = (sel, inner) => [...document.querySelectorAll(sel)].filter((c) => { const v = inner ? c.querySelector(inner) : c, a = c.getBoundingClientRect(); const r = document.createRange(); r.selectNodeContents(v); const b = r.getBoundingClientRect(); return b.width > 0 && (b.width > a.width || b.height > a.height * 1.6); }).length; return [over('#su-board .su-cell', '.su-v'), over('#su-pad .su-key', '')]; })()")
    check('...and they have room in their cells and on their keys', fits, [0, 0])
    await load(page)
    check('kept: the page loaded again wears them', await page.ev('[document.body.dataset.board, document.body.dataset.digits]'), ['paper', 'large'])
    await seed(page, blank_store(seen={'welcome': NOW}))
    await start(page, P1, level=2)
    if not await media(page, prefers_contrast='more'):
        return
    check('a device that asks for more contrast: the board of high contrast, without a setting', [await settle(page, 'document.body.dataset.board', 'contrast'), await page.ev('SU.inspect().settings.look')], ['contrast', 'plain'])
    await media(page, forced_colors='active')
    got = await page.ev("(() => { const b = getComputedStyle(document.querySelector('#su-board .su-board')).backgroundColor, x = getComputedStyle(document.querySelector('#su-board .su-box')).backgroundColor, c = getComputedStyle(document.querySelector('#su-board .su-cell')).backgroundColor; return [document.body.dataset.board, b !== c && x !== c && b !== x]; })()")
    check('...one that puts its own colours in: the board keeps its lines, thick and thin', got, ['contrast', True])
    await press(page, '#su-notes')
    on = await page.ev("(() => { const f = (id) => getComputedStyle(document.getElementById(id)).backgroundColor; return f('su-notes') !== f('su-colour'); })()")
    check('...and what is pressed is told from what is not', on, True)
    await media(page)
    check('...and without either, the plain one', await settle(page, 'document.body.dataset.board', 'plain'), 'plain')


async def part_idle(page):
    """A game that nobody touches pauses by itself, and its time is what it was then, unless somebody was there."""
    await open_tab(page, store=blank_store(seen={'welcome': NOW}))
    await start(page, P1, level=2)
    await press(page, cell(2))
    await page.ev(VOICE)
    await page.ev('(SU.test.idle(1500), true)')
    t0 = (await state(page))['game']['elapsed']
    await need(page, 'SU.inspect().paused', 'the pause by itself')
    s = await state(page)
    check('nothing touched for long: paused, and the time as it was at the last touch', [s['game']['elapsed'] - t0 < 700, s['idle'] >= 700], [True, True])
    check('...told in words, on the board and to a screen reader', [await page.ev(text('#su-idled')), await settle(page, '__voice', ['Nothing has been touched for ten minutes, and they are not counted.'])],
          ['Nothing has been touched for ten minutes, and they are not counted.', ['Nothing has been touched for ten minutes, and they are not counted.']])
    await page.ev('(SU.test.idle(600000), true)')
    await press(page, '#su-resume')
    after = (await state(page))['game']['elapsed']
    check('Resume goes on from there', [(await state(page))['paused'], after - s['game']['elapsed'] < 600], [False, True])
    await page.ev('(SU.test.idle(1500), true)')
    await need(page, 'SU.inspect().paused', 'the pause again')
    s = await state(page)
    await page.ev('(SU.test.idle(600000), true)')
    await press(page, '#su-idled-count')
    after = (await state(page))['game']['elapsed']
    check('"Resume and count them" gives the time back', after - s['game']['elapsed'] >= s['idle'] - 1, True)       # (the one is told in whole ms)
    # a pause of one's own says nothing of it
    await press(page, '#su-timer')
    await need(page, 'SU.inspect().paused', 'a pause of one\'s own')
    check('a pause of one\'s own says nothing of the kind', [await page.ev(seen('#su-idled')), await page.ev(seen('#su-idled-count')), await page.ev(seen('#su-resume'))], [False, False, True])
    await press(page, '#su-resume')
    await page.ev("(SU.test.store(), document.getElementById('su-setbtn').click(), true)")
    await press(page, '#su-settings [data-set="idle"]')
    await press(page, '#su-settings [data-close]')
    await page.ev('(SU.test.idle(300), true)')
    await asyncio.sleep(1.6)
    check('with the setting off, a game nobody touches runs on', (await state(page))['paused'], False)
    # the language changed during a pause
    names = "[SU.inspect().paused, ...['su-timer', 'su-timer2'].flatMap((id) => [document.getElementById(id).title, document.getElementById(id).getAttribute('aria-label')])]"
    await press(page, '#su-timer')
    await need(page, 'SU.inspect().paused', 'a pause')
    told = [await page.ev(names)]
    for lang in ('sv', 'en'):
        await press(page, '#su-setbtn')
        await press(page, f'#su-settings-body [data-set="lang"][data-value="{lang}"]')
        await press(page, '#su-settings [data-close]')
        told.append(await page.ev(names))
        if lang == 'sv':
            await press(page, '#su-resume')
            told.append(await page.ev(names))
            await press(page, '#su-timer')
    check('the clock says what a press of it does, in the language chosen during the pause too', told, [[True] + ['Resume'] * 4, [True] + ['Fortsätt'] * 4, [False] + ['Pausa'] * 4, [True] + ['Resume'] * 4])
    # the clock pressed just as the second changes: in Safari a press ends in nothing when what is under it is written anew
    took = {}
    for clock, shown, w, h in (('#su-timer', 'su-time', 1280, 800), ('#su-timer2', 'su-time2', 844, 340)):
        await size(page, w, h)
        await start(page, P1, level=2)
        x, y = await spot(page, clock, 0.35)
        was = await page.ev(f"document.getElementById('{shown}').textContent")
        await page.call('Input.dispatchMouseEvent', {'type': 'mouseMoved', 'x': x, 'y': y}, session=page.sid)
        await page.call('Input.dispatchMouseEvent', {'type': 'mousePressed', 'x': x, 'y': y, 'button': 'left', 'buttons': 1, 'clickCount': 1}, session=page.sid)
        anew = await until(page, f"document.getElementById('{shown}').textContent !== {json.dumps(was)}")
        await page.call('Input.dispatchMouseEvent', {'type': 'mouseReleased', 'x': x, 'y': y, 'button': 'left', 'buttons': 0, 'clickCount': 1}, session=page.sid)
        took[clock] = [anew, await until(page, 'SU.inspect().paused', limit=10)]
    check('the clock pressed while the second changes: the game pauses', took, {'#su-timer': [True, True], '#su-timer2': [True, True]})


async def part_back(page):
    """The card at the end of a game: how the digits came in, the longest stop, and its technique's lesson."""
    await open_tab(page, store=blank_store(seen={'welcome': NOW}))
    puzzle = library(3, 1, 20)[0]
    await start(page, puzzle, level=3)
    # fifteen digits, a stop of four minutes, and the rest: by the clock of the game
    await page.ev("""(() => { const b = SU.inspect().game; let n = 0; window.__order = [];
      const real = performance.now.bind(performance); let ahead = 0; performance.now = () => real() + ahead; window.__ahead = (ms) => { for (let k = 0; k < ms / 4000; k++) { ahead += 4000; SU.test.tick(); } };
      return true; })()""")
    empty = [i for i, c in enumerate(puzzle) if c == '.']
    sol = (await state(page))['game']['solution']
    for k, i in enumerate(empty):
        if k == 15:
            await page.ev('(__ahead(240000), true)')
        elif k % 5 == 0:
            await page.ev('(__ahead(20000), true)')
        await page.ev(f"(document.querySelector('#su-board [data-cell=\"{i}\"]').focus(), true)")
        await press(page, cell(i))
        await key(page, sol[i])
    await solved_card(page)
    told = await page.ev(text('#su-lookback-text')) or ''
    m = re.match(r'The longest stop: (\d+):(\d\d), with (\d+) digits to go\.( The way on there: .+\.)?$', told)
    check('how it went: the longest stop, with what was left then', [bool(m), m and 235 <= int(m[1]) * 60 + int(m[2]) <= 250, m and int(m[3])], [True, True, len(empty) - 15])
    stairs = await page.ev("(() => { const d = document.querySelector('.su-lookback-line').getAttribute('d'); return [(d.match(/V/g) || []).length, document.querySelectorAll('.su-lookback-stop').length]; })()")
    check('...drawn: a step for each time a digit came, and the stop shaded', [stairs[0] > 10, stairs[1]], [True, 1])
    x, y = await spot(page, '#su-lookback-chart', 0.5, 0.4)
    await page.call('Input.dispatchMouseEvent', {'type': 'mouseMoved', 'x': x, 'y': y}, session=page.sid)
    check('...and a pointer reads it: the time and what was left', bool(re.match(r'\d+:\d\d: \d+ to go$', str(await settle(page, "document.querySelector('.su-lookback-read').textContent", '', limit=1)))), True)
    if m and m[4] and await page.ev(seen('#su-lookback-lesson')):
        await press(page, '#su-lookback-lesson')
        await need(page, f"{VIEW} === 'lesson'", 'the lesson')
        check('the technique\'s lesson is a press away', bool(await page.ev('SU.inspect().lesson.id')), True)
    else:
        check('the technique that was the way on is named, with its lesson', told, 'a technique and its lesson')
    # one shown solved has nothing to look back on
    await start(page, P1, level=2)
    await page.ev("(document.querySelector('[data-act=\"solve\"]').click(), true)")
    await answer(page, 'Yes')
    await need(page, 'SU.inspect().game.done', 'the solution shown')
    check('a game shown solved has nothing to look back on', await page.ev(seen('#su-lookback')), False)


async def part_library(page):
    """The library: at the level that suits, all of it, or what is not solved, begun or solved; by the keys as well."""
    bits = bytearray(1250)
    for n in (1, 2, 5):
        bits[(n - 1) >> 3] |= 1 << ((n - 1) & 7)
    p = library(3, 1, 6)[0]
    g = {'id': 'lib:3:7', 'kind': 'lib', 'level': 3, 'n': 7, 'givens': p, 'values': p.replace('.', '1', 1), 'elapsed': 9000, 'started': NOW, 'at': NOW}
    store = blank_store(solved={'3': base64.b64encode(bytes(bits)).decode()}, times={'3:1': 200, '3:2': 100}, games={g['id']: g}, seen={'welcome': NOW}, history=[entry(3, k, 100 * k + 100, hints=2) for k in (1, 2, 5)])
    await open_tab(page, store=store)
    await go(page, '#su-tile-library', 'library')
    cells = "[...document.querySelectorAll('.su-libcell')].map((c) => +c.dataset.n)"
    await need(page, "document.querySelectorAll('.su-libcell').length === 100", 'the library')
    check('it opens at the level that suits', await page.ev("document.querySelector('#su-lib-levels [aria-selected=\"true\"]').textContent"), 'Medium')
    check('...which says what it takes', (await page.ev(text('#su-lib-about')) or '').count('.') >= 2, True)
    which = '#su-lib-show [data-which="%s"]'
    await press(page, which % 'done')
    check('those solved', await settle(page, cells, [1, 2, 5]), [1, 2, 5])
    check('...with no pages to turn', [await page.ev(seen('#su-lib-prev')), await page.ev(seen('#su-lib-nextpage')), await page.ev(text('#su-lib-pageinfo'))], [False, False, '1–3 of 3'])
    check('...each told in words', await page.ev("[...document.querySelectorAll('.su-libcell')].map((c) => c.getAttribute('aria-label'))"), ['Medium #1, solved in 3:20', 'Medium #2, solved in 1:40', 'Medium #5, solved'])
    await press(page, which % 'begun')
    check('those begun', await settle(page, cells, [7]), [7])
    await press(page, which % 'open')
    check('those not solved: 3 and 4 first, then 6', await settle(page, f"({cells}).slice(0, 4)", [3, 4, 6, 7]), [3, 4, 6, 7])
    await press(page, '#su-lib-nextpage')
    check('...and their second page goes on where the first one ended', await settle(page, f"({cells})[0]", 104), 104)
    # into one and back: the same list, the same page
    await press(page, '.su-libcell')
    await need(page, f"{VIEW} === 'game'", 'a puzzle of it')
    await press(page, '#su-back')
    await need(page, f"{VIEW} === 'library'", 'the library')
    check('Back from a puzzle: the same choice, at the same page', [await page.ev('[SU.inspect().libShow, SU.inspect().libPage]'), await settle(page, f"({cells})[0]", 104)], [['open', 1], 104])
    await press(page, '#su-lib-levels [data-level="7"]')
    await press(page, which % 'done')
    check('a level with none: said so, and no "0 of 0"', [await settle(page, text('#su-lib-none'), 'No puzzle of this level is solved yet.'), await page.ev(seen('#su-lib-pageinfo'))], ['No puzzle of this level is solved yet.', False])
    # by the keys
    await press(page, which % 'all')
    await press(page, '#su-lib-levels [data-level="3"]')
    await need(page, f"document.querySelectorAll('.su-libcell').length === 100 && SU.inspect().libLevel === 3", 'all of Medium')
    stops = await page.ev("['su-lib-levels', 'su-lib-show', 'su-lib-grid'].map((id) => [...document.getElementById(id).querySelectorAll('button')].filter((b) => b.tabIndex === 0).length)")
    check('each group is one stop for Tab', stops, [1, 1, 1])
    await page.ev("(document.querySelector('#su-lib-grid button[tabindex=\"0\"]').focus(), true)")
    first = await page.ev('+document.activeElement.dataset.n')
    await key(page, 'ArrowRight')
    second = await page.ev('+document.activeElement.dataset.n')
    await key(page, 'End')
    last = await page.ev('+document.activeElement.dataset.n')
    check('...the arrows go from number to number, from the first that is not solved', [first, second, last], [3, 4, 100])
    await key(page, 'ArrowDown')
    check('...and past the end from the beginning, or nowhere', await page.ev("document.activeElement.classList.contains('su-libcell')"), True)
    await page.ev("(document.querySelector('#su-lib-grid [data-n=\"4\"]').focus(), true)")
    await key(page, 'Enter')
    await need(page, f"{VIEW} === 'game' && SU.inspect().game.n === 4", 'number 4 by Enter')


async def part_places(page):
    """Each place of the page by its address, as the app's shortcuts and the Help open them."""
    await open_tab(page, store=blank_store(seen={'welcome': NOW}))
    for place, view in (('daily', 'daily'), ('library', 'library'), ('train', 'train'), ('first', 'first'), ('mine', 'mine'), ('import', 'import'), ('create', 'create'), ('stats', 'stats')):
        await load(page, f'{URL}#{place}')
        check(f'#{place} opens it, and the address is clean again', [await settle(page, VIEW, view), await page.ev('location.hash')], [view, ''])
    await press(page, '#su-back')
    check('...with home behind it', await settle(page, VIEW, 'home'), 'home')
    await load(page, f'{URL}#go')
    check('#go with no game to go on with: home', await settle(page, VIEW, 'home'), 'home')
    await start(page, library(3, 1, 9)[0], level=3)
    i = int(await page.ev("SU.inspect().game.values.indexOf('.')"))
    await press(page, cell(i))
    await key(page, str(await page.ev(f'SU.inspect().game.solution[{i}]')))
    given = (await state(page))['game']['givens']
    await load(page, f'{URL}#go')
    check('#go with one: it is on the board', [await settle(page, VIEW, 'game'), (await state(page))['game']['givens']], ['game', given])
    # Back pressed twice before the browser has gone back once: one view, and not out of the page
    await load(page, URL)
    await go(page, '#su-tile-library', 'library')
    await press(page, '#su-lib-grid button')
    await need(page, f"{VIEW} === 'game'", 'a puzzle of the library')
    await page.ev("(document.getElementById('su-back').click(), document.getElementById('su-back').click(), true)")
    await need(page, f"{VIEW} === 'library' && history.state.su === 'library'", 'the library again')
    await frames(page, 5)
    check('Back pressed twice at once goes one step', await page.ev('[SU.inspect().view, history.state.trail.length]'), ['library', 1])
    # ...and something else gone to before the browser has: that is shown, with the view that Back led to behind it
    await page.ev(f"(document.getElementById('su-back').click(), SU.test.start('{P1}'), true)")
    await need(page, '!SU.inspect().going', 'the browser, back')
    await frames(page, 5)
    check('Back, and a game at once: the game, and home behind it', await page.ev('[SU.inspect().view, history.state.su, history.state.trail]'), ['game', 'game', ['home']])
    await home(page)
    await go(page, '#su-tile-library', 'library')
    await page.ev("(document.getElementById('su-back').click(), document.getElementById('su-setbtn').click(), true)")
    await need(page, f"{VIEW} === 'home' && !SU.inspect().going", 'home')
    check('...the settings at once: home, and they are open', await page.ev("[document.getElementById('su-settings').open, history.state.su]"), [True, 'home'])
    await press(page, '#su-settings [data-close]')
    await go(page, '#su-tile-library', 'library')
    await page.ev('(history.go = () => {}, true)')
    await press(page, '#su-back')
    check('...and where the browser goes nowhere: home, a moment later', await settle(page, f'[{VIEW}, history.state.su, history.state.trail]', ['home', 'home', []]), ['home', 'home', []])
    await page.ev('delete history.go')
    await page.ev("(document.getElementById('su-back').click(), true)")
    await frames(page, 5)
    check('...and at home there is nothing to go back to', await page.ev(f"[{VIEW}, location.pathname.split('/').pop()]"), ['home', 'sudoku.html'])
    await load(page, f'{URL}#nonsense')
    check('an address that is none of them: home', await settle(page, VIEW, 'home'), 'home')
    # the short address with a / after it is the folder of the page's files
    await load(page, f'{ORIGIN}/sudoku/?from=paper#p={P1}')
    check('the folder\'s own address leads on to the page, with what follows it in the address', [await settle(page, VIEW, 'game'), (await state(page))['game']['givens'], await page.ev('[location.pathname, location.search]')],
          ['game', P1.replace('0', '.'), ['/sudoku.html', '?from=paper']])


HELP_OPEN = "document.getElementById('su-help').open"
SHOWN = "[...document.querySelectorAll('#su-help-body .su-sec')].filter((s) => s.getClientRects().length).map((s) => s.dataset.sec)"


async def part_help(page):
    """The Help: its sections, its search, its pictures and its buttons, and that it opens at what one is doing."""
    await open_tab(page, store=blank_store(seen={'welcome': NOW}))
    await press(page, '#su-helpbtn')
    await need(page, HELP_OPEN, 'the Help')
    ids = await page.ev(SHOWN)
    check('sixteen sections, each with its name beside them', [len(ids), await page.ev("[...document.querySelectorAll('#su-help-nav [data-go]')].map((b) => b.dataset.go)") == ids], [16, True])
    check('...the keyboard on the first heading, not in the search (a phone would raise its keys)', await page.ev(FOCUS), 'su-help-begin')
    check('...five boards drawn in it, which are no part of what the keys or a screen reader come to',
          await page.ev("[document.querySelectorAll('#su-help .su-fig-board .su-board').length, document.querySelectorAll('#su-help .su-fig-board:not([aria-hidden=\"true\"])').length, document.querySelectorAll('#su-help .su-fig-board [tabindex]').length]"), [5, 0, 0])
    band = await page.ev("[...document.querySelectorAll('#su-help .su-fig-board.is-band')].map((b) => { const r = b.getBoundingClientRect(); const seen = [...b.querySelectorAll('.su-cell')].filter((c) => { const k = c.getBoundingClientRect(); return k.top >= r.top - 0.5 && k.bottom <= r.bottom + 0.5; }).map((c) => +c.dataset.cell); return [seen.length, seen.length ? Math.floor(Math.min(...seen) / 27) : -1, Math.round(r.height - r.width / 3)]; })")
    check('...a band of three boxes of them is seen whole: 27 cells', band, [[27, 0, 1], [27, 1, 1], [27, 1, 1], [27, 1, 1]])
    hint = await page.ev("['2', '3', '4'].map((n) => { const b = document.querySelector('#help-hint' + n + '-c0').closest('.su-board'); return ['h-unit', 'h-cell'].map((c) => b.querySelectorAll('.' + c).length).concat(b.querySelectorAll('.n-elim').length); })")
    check('...the hint\'s three steps as the words say: the row, the two cells, and what goes from the rest of the row', hint, [[9, 0, 0], [9, 2, 0], [9, 2, 4]])
    # the search
    await page.ev(VOICE)
    await press(page, '#su-help-find')
    await page.call('Input.insertText', {'text': 'streak'}, session=page.sid)
    found = await settle(page, SHOWN, ['daily', 'data'], limit=5)
    marks = await page.ev("[...document.querySelectorAll('#su-help-body mark')].filter((m) => m.getClientRects().length).map((m) => m.textContent.toLowerCase())")
    check('a word looked for: the sections that have it, with it marked', ['daily' in found, len(found) < 5, set(marks)], [True, True, {'streak'}])
    check('...the names beside them are those of what is found', await page.ev("[...document.querySelectorAll('#su-help-nav [data-go]')].filter((b) => b.getClientRects().length).map((b) => b.dataset.go)"), found)
    check('...and how many, to a screen reader', await until(page, "__voice.some((t) => /^(?:\\d+ sections|One section)$/.test(t))"), True)
    await key(page, 'Escape')
    check('Esc clears the search, and the Help stays', [await settle(page, "document.getElementById('su-help-find').value", ''), await page.ev(HELP_OPEN), len(await page.ev(SHOWN)), await page.ev("document.querySelectorAll('#su-help-body mark').length")], ['', True, 16, 0])
    await page.call('Input.insertText', {'text': 'undo redo'}, session=page.sid)
    await need(page, f"({SHOWN}).length < 16", 'the search')
    check('two words: a section has both', await page.ev("[...document.querySelectorAll('#su-help-body .su-sec')].filter((s) => s.getClientRects().length).every((s) => /undo/i.test(s.textContent) && /redo/i.test(s.textContent))"), True)
    await key(page, 'Enter')
    check('Enter goes to the first of them', (await page.ev(FOCUS)).startswith('su-help-'), True)
    await page.ev("(() => { const f = document.getElementById('su-help-find'); f.focus(); f.value = 'zebra (.*'; f.dispatchEvent(new Event('input')); return true; })()")
    check('what it has not: said so, with the way to ask', [await settle(page, text('#su-help-none span'), 'The Help says nothing about “zebra (.*”.'), await page.ev(seen('#su-help-none [data-help="settings:about"]'))], ['The Help says nothing about “zebra (.*”.', True])
    await press(page, '#su-help-none [data-help]')
    await need(page, "document.getElementById('su-settings').open", 'the settings')
    check('...which is under About', [await page.ev(HELP_OPEN), await settle(page, MARKED % 'su-settings', ['about'])], [False, ['about']])
    await press(page, '#su-settings [data-close]')
    # its buttons
    await press(page, '#su-helpbtn')
    await need(page, HELP_OPEN, 'the Help again')
    check('opened again, it is whole, and nothing is looked for', [len(await page.ev(SHOWN)), await page.ev("document.getElementById('su-help-find').value")], [16, ''])
    places = await page.ev("[...document.querySelectorAll('#su-help-parts [data-help]')].map((b) => b.dataset.help)")
    await press(page, '#su-help [data-close]')
    went = []
    for place in places:
        await load(page)
        await press(page, '#su-helpbtn')
        await need(page, HELP_OPEN, 'the Help')
        await press(page, f'#su-help-parts [data-help="{place}"]')
        want = f"document.getElementById('su-settings').open && ({MARKED % 'su-settings'})[0] === '{place[9:]}'" if place.startswith('settings:') else f"{VIEW} === '{place}'"
        went.append(await until(page, f'!{HELP_OPEN} && {want}'))
    check(f'each of its {len(places)} buttons leads where it says', [len(places) >= 11, [p for p, w in zip(places, went) if w is not True]], [True, []])
    # it opens at what one is doing
    await load(page)
    at = {}
    for tile, view in (('library', 'levels'), ('daily', 'daily'), ('train', 'train'), ('import', 'photo'), ('create', 'mine'), ('mine', 'mine'), ('stats', 'stats')):
        await go(page, f'#su-tile-{tile}', tile)
        await press(page, '#su-helpbtn')
        await need(page, HELP_OPEN, 'the Help')
        at[tile] = [(await page.ev(MARKED % 'su-help')) == [view], abs(await page.ev(TOP_OF % ('help', view))) <= 2 or await page.ev("(() => { const b = document.getElementById('su-help-body'); return b.scrollTop + b.clientHeight >= b.scrollHeight - 2; })()")]
        await press(page, '#su-help [data-close]')
        await home(page)
    check('it opens at what the view is about', [k for k, v in at.items() if v != [True, True]], [])
    await start(page, P1, level=2)
    await key(page, '?')
    await need(page, HELP_OPEN, 'the Help by its key')
    check('the ? key opens it at the keys', await page.ev(MARKED % 'su-help'), ['keys'])
    await key(page, 'Escape')
    await need(page, f'!{HELP_OPEN}', 'the Help closed by Esc')
    # where its sections' names stand beside it, its pictures have less room: the words of each are beside it, or under it
    await key(page, '?')
    await need(page, HELP_OPEN, 'the Help once more')
    room = {}
    for w in (621, 680, 750, 800):
        await size(page, w, 800)
        room[w] = await page.ev("Math.min(...[...document.querySelectorAll('#su-help-body .su-fig-row p')].map((p) => p.getBoundingClientRect().width))")
    check('the words of its pictures have room in windows of 621 to 800 pixels', [w for w, x in room.items() if x < 150], [])
    await size(page, 1280, 800)
    await key(page, 'Escape')
    await need(page, f'!{HELP_OPEN}', 'the Help closed by Esc')
    # in Swedish, on a phone
    await page.ev("(document.getElementById('su-setbtn').click(), document.querySelector('[data-set=\"lang\"][data-value=\"sv\"]').click(), document.querySelector('#su-settings [data-close]').click(), true)")
    await size(page, 390, 664, True)
    await page.ev("(document.querySelector('[data-act=\"help\"]').click(), true)")
    await need(page, HELP_OPEN, 'the Help in Swedish')
    check('in the other language when that is chosen: its names, its words and its search', await page.ev("[document.querySelector('#su-help-nav [data-go]').textContent, document.getElementById('su-help-find').placeholder]"), ['Kom igång', 'Sök i hjälpen'])
    over = await page.ev("[...document.querySelectorAll('#su-help-body *')].filter((e) => { const r = e.getBoundingClientRect(); return r.width && !e.closest('.su-fig-board') && r.right > innerWidth + 0.5; }).length")
    check('...on a phone nothing of it is wider than the window', [over, await page.ev("document.getElementById('su-help-body').scrollWidth <= document.getElementById('su-help-body').clientWidth")], [0, True])


async def sheets(page, w=8.27, h=11.69, margin=0.4):
    r = await page.call('Page.printToPDF', {'paperWidth': w, 'paperHeight': h, 'marginTop': margin, 'marginBottom': margin, 'marginLeft': margin, 'marginRight': margin}, session=page.sid)
    return len(re.findall(rb'/Type\s*/Page[^s]', base64.b64decode(r['result']['data'])))


async def part_print(page):
    """What is printed: as many to a page as is asked for, on both papers; the game as it stands; the solutions small, on pages of their own."""
    await open_tab(page, store=blank_store(seen={'welcome': NOW}))
    await page.ev('(window.__printed = 0, window.print = () => { window.__printed++; }, true)')

    async def printed(*presses):
        before = await page.ev('window.__printed')
        await page.ev("(document.getElementById('su-print').open || document.querySelector('[data-act=\"print\"]').click(), true)")
        await need(page, "document.getElementById('su-print').open", 'the choices for printing')
        for sel in presses:
            await page.ev(f'(document.querySelector({json.dumps(sel)}).click(), true)')
        await press(page, '#su-print-go')
        await need(page, f'window.__printed === {before + 1}', 'the printing')

    await start(page, P1, level=2)
    await page.ev("(document.querySelector('[data-act=\"print\"]').click(), true)")
    check('a puzzle nothing is done in: nothing asked about how it stands', await page.ev("document.querySelectorAll('[data-print^=\"now-\"]').length"), 0)
    await press(page, '#su-print [data-close]')
    await press(page, cell(2))
    await key(page, '4')
    await key(page, 'ArrowRight')
    await key(page, '2', SHIFT)
    await printed('[data-print="now-false"]')
    digits = "[...document.querySelectorAll('#su-printout figure:first-of-type svg text')].map((t) => +t.getAttribute('font-size'))"
    check('from the start: the clues alone', len(await page.ev(digits)), len(P1.replace('0', '')))
    await printed('[data-print="now-true"]', '#su-print-body input')
    sizes = await page.ev("[...document.querySelectorAll('#su-printout .n1 svg text')].map((t) => +t.getAttribute('font-size'))")
    check('as it stands: with a digit and a note of one\'s own', [len(sizes), len([s for s in sizes if s < 20])], [len(P1.replace('0', '')) + 2, 1])
    check('...and its solution on a page of its own', [await page.ev("document.querySelector('#su-printout .sols figure svg').textContent.length"), await sheets(page)], [81, 2])
    got = {}
    for per in (1, 2, 4, 6):
        await printed('[data-print="what-lib"]', f'[data-print="per-{per}"]', '[data-print="pages-3"]')
        want = 3 + -(-3 * per // 12)
        got[per] = [await page.ev("document.querySelectorAll('#su-printout .su-printpage:not(.sols) figure').length") == 3 * per, await page.ev("document.querySelectorAll('#su-printout .sols figure').length") == 3 * per,
                    {n for n in [await sheets(page), await sheets(page, 8.5, 11), await sheets(page, 8.5, 11, 0.5), await sheets(page, 8.27, 11.69, 0.5)]} == {want}]
    check('three pages with 1, 2, 4 and 6 puzzles: three sheets, and their solutions twelve to a sheet, on A4 and on Letter', got, {n: [True] * 3 for n in (1, 2, 4, 6)})


NAMELESS = """[...document.querySelectorAll('[role="group"], [role="radiogroup"], [role="tablist"], [role="region"], [role="grid"], button, input:not([type="hidden"]), select, textarea, dialog[open]')]
  .filter((e) => e.getClientRects().length && !e.closest('[aria-hidden="true"]'))
  .filter((e) => { const by = e.getAttribute('aria-labelledby'), title = by && by.split(' ').map((id) => (document.getElementById(id) || {}).textContent || '').join('').trim();
    return !(e.getAttribute('aria-label') || title || (e.tagName === 'BUTTON' && e.textContent.trim()) || (e.labels && [...e.labels].some((l) => l.textContent.trim()))); })
  .map((e) => e.id || e.className || e.tagName)"""


async def part_keys(page):
    """The page by the keys alone: the title has the keyboard when a view is gone to, and what is said is said once."""
    await open_tab(page, store=blank_store(seen={'welcome': NOW}, history=[entry(3, k, 400) for k in (3, 2, 1)]))
    await page.ev("(document.getElementById('su-tile-library').focus(), true)")
    await key(page, 'Enter')
    await need(page, f"{VIEW} === 'library'", 'the library by Enter')
    check('a view gone to: the keyboard on its title', [await page.ev(FOCUS), await page.ev(text('#su-title'))], ['su-title', 'Library'])
    await key(page, 'Tab')
    check('...and Tab goes on into it', await page.ev("document.activeElement.id !== 'su-title' && document.activeElement !== document.body"), True)
    await page.ev("(document.getElementById('su-back').focus(), true)")
    await key(page, 'Enter')
    await need(page, f"{VIEW} === 'home'", 'home by Enter')
    check('Back by the keys: on the title again', await page.ev(FOCUS), 'su-title')
    await page.ev("(document.getElementById('su-tile-train').focus(), true)")
    await key(page, 'Enter')
    await need(page, f"{VIEW} === 'train'", 'the techniques')
    # what a screen reader calls each group, button, box and list that is shown, view by view and dialog by dialog
    nameless = {}
    for place in ('', 'daily', 'library', 'train', 'first', 'mine', 'import', 'create', 'stats'):
        await load(page, f'{URL}#{place}' if place else URL)
        await need(page, f"{VIEW} === '{place or 'home'}'", place or 'home')
        await frames(page, 3)
        nameless[place or 'home'] = await page.ev(NAMELESS)
    await load(page, f'{URL}#train')
    await press(page, '#su-lessons .su-lessoncard')
    await need(page, f"{VIEW} === 'lesson' && !!document.querySelector('#su-lesson-boardhost .su-board')", 'a lesson')
    nameless['lesson'] = await page.ev(NAMELESS)
    await start(page, P1, level=2)
    nameless['game'] = await page.ev(NAMELESS)
    for act, dialog in (('settings', 'su-settings'), ('help', 'su-help'), ('print', 'su-print'), ('share', 'su-share')):
        await page.ev(f"(document.querySelector('[data-act=\"{act}\"]').click(), true)")
        await need(page, f"document.getElementById('{dialog}').open", dialog)
        nameless[dialog] = await page.ev(NAMELESS)
        await key(page, 'Escape')
        await need(page, f"!document.getElementById('{dialog}').open", 'it closed')
    check('every group, button and box of the page has a name', {k: v for k, v in nameless.items() if v}, {})
    await settle(page, SAID, '')
    await page.ev(VOICE)
    await page.ev("(SU.test.say('Something was done.', 0), true)")
    check('a message is said once, by the page\'s one voice', [await settle(page, '__voice', ['Something was done.']), await page.ev("[...document.querySelectorAll('#su-toast[role], #su-toast[aria-live]')].length")], [['Something was done.'], 0])
    check('...which is empty again after a while, so that the next is heard', await settle(page, SAID, ''), '')

    # Enter on a link follows it, whatever else Enter does there
    async def hint():
        await start(page, P1, level=2)
        await press(page, '#su-hintbtn')

    async def typing():
        await go(page, '#su-tile-create', 'create')
        await page.ev("(() => { const d = new DataTransfer(); d.setData('text/plain', '%s'); document.body.dispatchEvent(new ClipboardEvent('paste', { clipboardData: d, bubbles: true, cancelable: true })); return true; })()" % P1)
        await need(page, "!document.getElementById('su-create-play').disabled", 'the puzzle checked')

    async def reading():
        await go(page, '#su-tile-import', 'import')
        await page.ev(f"SU.test.review('{P1}')")
        await need(page, "!document.getElementById('su-review-play').disabled", 'the puzzle read')

    async def practice():
        await go(page, '#su-tile-train', 'train')
        await press(page, '[data-lesson="mixed3"]')
        await need(page, 'SU.inspect().practice !== null', 'the practice')
    there = "[SU.inspect().view, SU.inspect().hint && SU.inspect().hint.level, document.getElementById('su-practice-say').textContent]"
    got, want = {}, {}
    for name, come in (('a hint', hint), ('a puzzle typed in', typing), ('a puzzle read from a picture', reading), ('practice', practice)):
        await load(page)
        await come()
        await page.ev(FOLLOWED)
        was = await page.ev(there)
        link = await page.ev(ON_LINK)
        await key(page, 'Enter')
        await frames(page, 3)
        got[name], want[name] = [await page.ev('__went'), await page.ev(there)], [[link], was]
    check('Enter on a link follows it, and does nothing else: with a hint open, a puzzle typed in or read, in practice', got, want)

    # a digit whose key tells no place, and the number pad with Shift on Windows
    got = {}
    i, d = (await page.ev("(() => { const s = SU.test.practiceAnswer()[0]; return (s.place.length ? s.place : s.elim)[0]; })()"))[:2]
    await press(page, f'#su-lesson-boardhost .su-cell[data-cell="{i}"]')
    await need(page, f'SU.inspect().practice.sel === {i}', 'a cell picked')
    was = await page.ev("JSON.stringify([SU.inspect().practice.removed, SU.inspect().practice.placed, document.getElementById('su-practice-say').textContent])")
    await page.ev(NO_CODE % d)
    got['practice'] = await until(page, f"JSON.stringify([SU.inspect().practice.removed, SU.inspect().practice.placed, document.getElementById('su-practice-say').textContent]) !== {json.dumps(was)}", limit=20)
    await load(page)
    await go(page, '#su-tile-create', 'create')
    for k in '503':
        await page.ev(NO_CODE % k)
    got['typing in'] = await settle(page, 'SU.inspect().create.values.slice(0, 4)', '5.3.', limit=20)
    await home(page)
    await reading()
    await press(page, '#su-review-boardhost .su-cell[data-cell="2"]')
    await page.ev(NO_CODE % 4)
    got['a picture'] = await settle(page, 'SU.inspect().review.digits[2]', '4', limit=20)
    await load(page, f'{URL}#first')
    await first_at(page, 0)
    await page.ev(NO_CODE % 5)
    got['the first steps'] = await until(page, f'{AT}.done', limit=20)
    await start(page, P1, level=2)
    await press(page, cell(2))
    await page.ev(NO_CODE % 4)
    got['a game'] = await settle(page, 'SU.inspect().game.values[2]', '4', limit=20)
    check('a digit whose key tells no place counts everywhere', got, {'practice': True, 'typing in': '5.3.', 'a picture': '4', 'the first steps': True, 'a game': '4'})
    await press(page, cell(3))
    await page.ev(WINDOWS % ('ArrowDown', 'Numpad2'))
    await frames(page, 2)
    check('the number pad with Shift on Windows, which tells it as an arrow: the digit is noted, as with Shift and a digit', await page.ev('[SU.inspect().game.values[3], SU.inspect().game.notes[3], SU.inspect().sel]'), ['.', 2, 3])


PARTS = {'visit': part_visit, 'steps': part_steps, 'touch': part_touch, 'home': part_home, 'mine': part_mine, 'settings': part_settings, 'looks': part_looks, 'idle': part_idle,
         'back': part_back, 'library': part_library, 'places': part_places, 'help': part_help, 'print': part_print, 'keys': part_keys}


if __name__ == '__main__':
    asyncio.run(run(PARTS))
