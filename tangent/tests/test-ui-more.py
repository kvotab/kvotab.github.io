#!/usr/bin/env python3
"""tangent.html in a real browser, the rest: what is round the game.

The first steps, gone through by keys and by fingers, in each way the buttons
can be set; the computers that play in the empty waiting room; a match that is
left and gone on with; the browser's Back; the pause card, with the switch that
lets a computer play for someone; the settings, the games of the mix and what
is forgotten; gamepads (as the page is told of them); a line ahead of one's
ship; seats slid along the edge; the end card's titles; what the page
does when something in it goes wrong, or when a part of it never came; and the
page without a connection, from a server of the test's own that can be shut, be
silent, or have another version.

Everything is as in test-ui.py, whose browser, pages and helpers these are:

    python3 tangent/tests/test-ui-more.py              # everything, five parts at a time
    python3 tangent/tests/test-ui-more.py steps kept   # some of the parts
"""
import asyncio
import importlib.util
import json
import mimetypes
import os
import re
import sys
import time

sys.dont_write_bytecode = True      # no __pycache__ beside the tests
HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(os.path.dirname(HERE))
spec = importlib.util.spec_from_file_location('tgtest', os.path.join(HERE, 'test-ui.py'))
T = sys.modules['tgtest'] = importlib.util.module_from_spec(spec)
spec.loader.exec_module(T)
# (the pages by way of T, always: test-webkit.py has others)
from tgtest import (DONE, FOCUS, KEPT, LINES, NOTE, NO_SOUND, SAID, SLOWLY, TITLE, begin, check, end_match, ended,   # noqa: E402
                    heard, hidden, join, listen, opened, pick, played, ready, shown, slowly, text, to_play, win_match)

QUICK = "[...document.querySelectorAll('#tg-quick > button')].filter(b => !b.hidden).map(b => b.id)"
TASK = text('tg-learn-text')
STEP = 'TG.inspect().learn.step'
LAID = "(e => { const r = e.getBoundingClientRect(); return [Math.round(r.left), Math.round(r.top), Math.round(r.right), Math.round(r.bottom)]; })"
FITS = "(e => e.scrollWidth <= e.clientWidth + 1 && e.scrollHeight <= e.clientHeight + 1)"
PICTURES = "[...document.querySelectorAll('.tg-hsteps figcaption')].map(e => e.textContent)"
MATCH = "JSON.parse(localStorage.getItem('tangent.match'))"
GOON = "[...document.querySelectorAll('#tg-goon .tg-quick-one')].map(e => e.textContent)"
WAY = "TG.inspect().sim.ships[0].mode === 'orbit' ? (TG.inspect().sim.ships[0].spin > 0 ? 'cw' : 'ccw') : 'fly'"
FRAMED = False                   # test-webkit.py: the page is a frame of another
STILL = False                    # there and in test-firefox.py: the page's sound stands still
# (each of the page's own files has in its address the day it was last changed; the page's version is the latest of them)
STAMPS = dict(re.findall(r'\./(tangent/[\w./-]+)\?v=(\w+)', open(os.path.join(ROOT, 'tangent.html'), encoding='utf-8').read()))
TODAY = max(STAMPS.values())


# ── The first steps ─────────────────────────────────────────────────────────

async def when(p, there, what, timeout=6):
    """What something is at the very moment another is true. What is said for a second is over when a busy computer comes with the next call."""
    return await p.js(f'new Promise(r => {{ const t0 = Date.now(), f = () => {{ if (({there}) || Date.now() - t0 > {timeout * 1000 * T.SLOW}) r({what}); else requestAnimationFrame(f); }}; f(); }})')


async def star_by_star(p):
    """The three stars, one after another, each flown through."""
    said = []
    for n in (2, 1, 0):
        await p.until("TG.inspect().sim.stars.some(q => q.live)", 5)
        await p.js("(q => (TG.test.place(0, q.x, q.y, 0.001, 0), 1))(TG.inspect().sim.stars.find(q => q.live))")
        await p.until(f"TG.inspect().learn.left === {n} || TG.inspect().learn.praise", 5)
        said.append(await p.js(text('tg-learn-left')))
    return said


async def ahead(p, i=0):
    """How many of 72 places ahead of ship i, along its tangent, are of a red ship's colour."""
    return await p.js(f"""new Promise(r => requestAnimationFrame(() => requestAnimationFrame(() => {{
        const s = TG.inspect(), q = s.sim.ships[{i}], c = document.getElementById('tg-canvas'), b = c.getBoundingClientRect(), k = c.width / b.width;
        const a = q.th + q.spin * Math.PI / 2, x = c.getContext('2d');
        let n = 0;
        for (let d = 4; d < 22; d += 0.25) {{
          const at = [q.screen.x - b.left + Math.cos(a) * d * s.view.k, q.screen.y - b.top + Math.sin(a) * d * s.view.k].map(v => Math.round(v * k));
          const [R, G, B] = x.getImageData(at[0], at[1], 1, 1).data;
          if (R - G > 40 && R - B > 40) n++;
        }}
        r(n);
      }})))""")


async def dodge(p):
    """The seconds against the cannon, no one hurt in them."""
    await p.hurried("TG.inspect().sim.phase === 'play'", 10)
    await p.js('(TG.test.shield(true), 1)')
    return await p.hurried(f"TG.inspect().learn.praise || {STEP} === 'duel'", 15)


async def steps():
    p = await T.open_page()
    try:
        await p.device(1280, 800)
        await p.go()
        check('someone new: the first steps come first, then a match against computers', await p.js(QUICK), ['tg-learnbtn', 'tg-solo'])
        await listen(p)
        await p.click_on('#tg-learnbtn')
        s = await p.state()
        check('Learn it in a minute: five steps, the first is on', [s['mode'], s['learn']['steps'], s['learn']['step'], s['learn']['done']],
              ['learn', ['fly', 'circle', 'stars', 'spheres', 'duel'], 'fly', False])
        check('... over the window, the site\'s header away, no card and no pause button', await p.js(
            f"[...{shown('body > header', '#tg-lobby', '#tg-pausebtn', '#tg-learn')}, document.getElementById('tg-stage').getBoundingClientRect().top]"), [False, False, False, True, 0])
        check('... what is to be done, and with what', [await p.js(TASK), await p.js(text('tg-learn-of'))], ['Your ship circles. Press the space bar, and it flies straight on.', 'Step 1 of 5'])
        bar = await p.js(f"{LAID}(document.getElementById('tg-learn'))")
        check('... in a strip of its own, the arena under it', [bar[0], bar[1], bar[2], s['frame']['strip'] >= bar[3], s['view']['oy'] >= bar[3] - 1], [0, 0, 1280, True, True])
        check('... with nothing in it but that', await p.js("document.getElementById('tg-learn-words').innerText.trim()"), await p.js(TASK))
        n = await ahead(p)
        check(f'... and a line shows where the ship flies when it leaves its circle ({n} of 72)', n > 12, True)
        await p.shot('l1-fly')

        # any key does it (slowly from here on: what is said for a second is there when it is looked at)
        await p.js(f'({SLOWLY}, 1)')
        before = await p.js(WAY)
        await p.key('KeyF', 'f', 'f')
        s = await played(p)
        check('any key is the button: the ship flies on, and the second step is there', [before, await p.js(WAY), s['learn']['step'], await p.js(TASK)],
              ['cw', 'fly', 'circle', 'Press the space bar again, and it starts a new circle.'])
        dots = await p.js("[...document.querySelectorAll('#tg-learn-dots span')].map(e => getComputedStyle(e).backgroundColor)")
        check('... one dot of five done, the second on, the rest to come', [len(dots), len(set(dots[:3])), dots[2:]], [5, 3, [dots[2]] * 3])
        await p.key('Space', ' ', ' ')
        s = await played(p)
        check('again: a new circle, and that is said', [await p.js(WAY), s['learn']['praise'], await p.js(TASK), await p.js("document.getElementById('tg-learn').classList.contains('tg-learn-good')")],
              ['cw', True, 'Just like that!', True])
        check('... the strip as high as before', await p.js(f"{LAID}(document.getElementById('tg-learn'))"), bar)
        await p.hurried(f"{STEP} === 'stars'", 8, 4, after=0.1)
        check('three stars, and how many are left', [(await p.state())['learn']['left'], await p.js(text('tg-learn-left')), await p.js(text('tg-learn-of'))], [3, '3 left', 'Step 3 of 5'])
        await p.shot('l2-stars')
        await p.js('(TG.test.warp(0.5), 1)')
        said = await star_by_star(p)
        check('... counted down, and praised', [said, await p.js(TASK)], [['2 left', '1 left', ''], 'Well flown!'])

        # the cannon
        await p.hurried(f"{STEP} === 'spheres'", 8, 4, after=0.1)
        s = await p.state()
        check('the cannon: time to read before it fires', [s['sim']['game'], s['sim']['phase'], s['sim']['countdown'], await p.js(TASK)],
              ['coop', 'countdown', 5, 'Dodge the cannon for 10 seconds. While your ship circles, it throws spheres that stop the cannon’s.'])
        await p.hurried("TG.inspect().sim.phase === 'play' && (TG.test.shield(true), true)", 10)
        await p.hurried('TG.inspect().learn.left < 9', 8, 3)
        await p.js('(TG.test.out(0), 1)')
        await p.until("TG.inspect().learn.says === 'hitAgain'", 5)
        check('hit: the seconds start again, and that is said', [(await p.state())['learn']['left'], await p.js(TASK)], [10, 'Hit! The seconds start again.'])
        await p.shot('l3-hit')
        await p.hurried('TG.inspect().sim.ships[0].alive', 10)
        await p.js('(TG.test.shield(true), 1)')
        check('... after a while the task again', await p.comes('TG.inspect().learn.says', None, 6), None)
        done = await p.hurried('TG.inspect().learn.praise', 15, after=0.1)
        check('ten seconds lasted: praised', [done, await p.js(TASK)], [True, 'Well dodged!'])

        # the duel
        await p.hurried(f"{STEP} === 'duel'", 8, 4)
        s = await p.state()
        check('a round against a computer', [s['sim']['game'], len(s['sim']['ships']), await p.js(text('tg-learn-of'))], ['ships', 2, 'Step 5 of 5'])
        await p.hurried("TG.inspect().sim.phase === 'play'", 12)
        await p.js('(TG.test.finishRound(1), 1)')
        await p.until("TG.inspect().learn.says === 'lostAgain'", 6)
        check('lost: another try', [await p.js(TASK), (await p.state())['learn']['step']], ['The computer took that one. Another try!', 'duel'])
        await p.hurried("TG.inspect().sim.round === 2 && TG.inspect().sim.phase === 'play'", 15)
        await p.js('(TG.test.finishRound(0), 1)')
        check('won: praised', await when(p, 'TG.inspect().learn.praise', TASK), 'You won!')
        # (the page's clock stands almost still from the moment the card is there, for its first moment to last)
        fresh = await p.js("new Promise(r => { TG.test.warp(4); const f = () => { if (!TG.inspect().learn.done) { requestAnimationFrame(f); return; } TG.test.warp(1); __slow(50); r(TG.inspect().fresh); }; f(); })")
        await p.enter()
        s = await p.state()
        check('the card that says so, which takes no press for its first moment', [fresh, s['mode'], await p.js(hidden('tg-learnt')), await p.js(text('tg-learnt-title')), await p.js(FOCUS)],
              [True, 'learn', False, 'You know Tangent', 'tg-learnt-play'])
        await p.key('KeyF', 'f', 'f')
        check('... nor a key that was the button', (await played(p))['sim']['ships'][0]['taps'], s['sim']['ships'][0]['taps'])
        check('... with the strip gone and the arena as large as it can be', [s['frame']['strip'], await p.js("getComputedStyle(document.getElementById('tg-learn')).visibility")], [0, 'hidden'])
        await p.shot('l4-learnt')
        check('... and that is kept', await p.js(KEPT + '.learnt'), True)
        await p.slow()
        await ready(p)
        await p.enter()
        s = await p.state()
        check('Play against computers: a match at once, the space bar and three of them', [s['mode'], [q['how'] for q in s['players']]], ['play', ['key space', 'computer', 'computer', 'computer']])
        check('the first steps: every sound asked for is one there is', await p.js(NO_SOUND), [])
        await p.escape()
        await end_match(p)

        # with someone there: the steps from the Help, and back to the same players
        await p.click_on('#tg-helpbtn')
        await p.click_on('#tg-hp-short .tg-btn-go')
        s = await p.state()
        check('from the Help too, and the players wait', [s['mode'], await p.js(opened('tg-help')), len(s['players']), s['learn']['k']], ['learn', False, 4, 0])
        await p.key('Space', ' ', ' ')
        check('... whose own key is the learner\'s now', (await played(p))['learn']['step'], 'circle')
        for n in range(4):
            await p.click_on('#tg-learn-skip')
        await ready(p)
        check('Skip goes on to the end; with players there it is back to them', [await p.js(hidden('tg-learnt')), await p.js(hidden('tg-learnt-play')), await p.js(FOCUS)], [False, True, 'tg-learnt-back'])
        await p.click_on('#tg-learnt-back')
        s = await p.state()
        check('... all of them', [s['mode'], len(s['players']), s['sim']['practice'], s['sim']['ships'][0]['taps']], ['lobby', 4, True, 0])
        for _ in range(4):
            await p.click_on('.tg-pl-x')
        check('the next time the last match\'s players come first, the steps last', await p.js(QUICK), ['tg-same', 'tg-solo', 'tg-learnbtn'])
        await p.click_on('#tg-learnbtn')
        check('a button that is gone keeps no keyboard', await p.js("(b => { b.focus(); b.click(); return document.activeElement === document.body; })(document.getElementById('tg-learn-stop'))"), True)
        stopped = (await p.state())['mode']
        await p.click_on('#tg-learnbtn')
        await p.escape()
        check('Stop goes back, and so does Esc', [stopped, (await p.state())['mode'], await p.js(shown('body > header'))], ['lobby', 'lobby', [True]])
        order = []
        for kept in ({'last': PEOPLE}, {'learnt': True}):
            await p.js(f"(localStorage.setItem('tangent.v1', JSON.stringify({json.dumps(kept)})), 1)")
            await p.reload()
            order.append(await p.js(QUICK))
        check('... for one who has played but not learnt, and one who has learnt but not played', order, [['tg-same', 'tg-solo', 'tg-learnbtn'], ['tg-solo', 'tg-learnbtn']])
        check('the first steps: no errors', p.errors, [])
    finally:
        await T.close_page(p)


async def ways():
    """The first steps with the buttons held, with two of them, and by fingers."""
    # held
    p = await T.open_page()
    try:
        await p.device(1280, 800)
        await p.go({'hold': True})
        await p.click_on('#tg-learnbtn')
        s = await p.state()
        check('hold to turn: the first two steps are of that', [s['learn']['steps'][:2], await p.js(TASK)], [['hold', 'let'], 'Hold the space bar down, and your ship circles.'])
        await p.key_down('KeyJ', 'j', 'j')
        await p.until(f"{STEP} === 'let'", 8)
        check('held for a moment', [await p.js(WAY), await p.js(TASK)], ['cw', 'Let go, and it flies straight on.'])
        await p.js(f'({SLOWLY}, 1)')      # (what is said for a second is there when it is looked at)
        await p.key_up('KeyJ', 'j')
        check('let go', await when(p, 'TG.inspect().learn.praise', f'[{WAY}, {TASK}]'), ['fly', 'Just like that!'])
        await p.js('(TG.test.warp(1), 1)')
        await p.click_on('#tg-learn-stop')
        await p.click_on('#tg-helpbtn')
        check('... and the Help\'s pictures say so', await p.js(PICTURES), ['Hold: your ship circles.', 'Let go: it flies straight on.', 'Hold again: a new circle.'])
        check('... no errors', p.errors, [])
    finally:
        await T.close_page(p)
    # two each, tapped
    p = await T.open_page()
    try:
        await p.device(1280, 800)
        await p.go({'buttons': 2})
        await p.click_on('#tg-learnbtn')
        s = await p.state()
        check('two buttons: three steps of those', [s['learn']['steps'][:3], await p.js(TASK)], [['left', 'right', 'straight'], 'Press the left arrow, and your ship turns left.'])
        await p.key('ArrowLeft', 'ArrowLeft')
        a = [(await played(p))['learn']['step'], await p.js(WAY), await p.js(TASK)]
        await p.key('ArrowRight', 'ArrowRight')
        b = [(await played(p))['learn']['step'], await p.js(WAY), await p.js(TASK)]
        await p.key('ArrowRight', 'ArrowRight')
        s = (await played(p))['learn']
        c = [s['praise'] or s['step'] == 'stars', await p.js(WAY)]      # (on a busy computer the praise is over by now)
        check('left, right, and the same again', [a, b, c], [['right', 'ccw', 'Press the right arrow, and it turns right.'], ['straight', 'cw', 'The same one again, and it flies straight on.'], [True, 'fly']])
        await p.click_on('#tg-learn-stop')
        await p.click_on('#tg-setbtn')
        await p.click_on('input[name="tg-hold"][value="1"]')
        await p.click_on(DONE)
        await p.click_on('#tg-learnbtn')
        await p.key_down('KeyA', 'a', 'a')
        a = [(await played(p))['learn']['step'], await p.js(WAY)]
        await p.key_down('KeyL', 'l', 'l')
        b = [(await played(p))['learn']['step'], await p.js(WAY), await p.js(TASK)]
        await p.key_up('KeyA', 'a')
        await p.key_up('KeyL', 'l')
        s = (await played(p))['learn']
        c = [s['praise'] or s['step'] == 'stars', await p.js(WAY)]
        check('two of them, held: a key to the left, one to the right, both let go', [a, b, c], [['right', 'ccw'], ['straight', 'cw', 'Let go, and it flies straight on.'], [True, 'fly']])
        check('... no errors', p.errors, [])
    finally:
        await T.close_page(p)
    # a finger anywhere
    p = await T.open_page(languages='sv-SE,sv,en')
    try:
        await p.device(1024, 768, touch=True, angle=90)
        await p.go()
        check('on a touch screen: a match against computers has its button at the lower edge', await p.js(text('tg-solo-how')), 'Din knapp: vid nederkanten')
        await p.tap_on('#tg-learnbtn')
        check('the first steps there, in Swedish', [(await p.state())['mode'], await p.js(text('tg-learn-of')), 'skärmen' in await p.js(TASK)], ['learn', 'Steg 1 av 5', True])
        # (the others lie in the same place unseen, so that the strip is as high for one as for another)
        check('... one task seen of all that there will be', await p.js("(all => [all.length > 5, all.filter(e => getComputedStyle(e).visibility !== 'hidden').map(e => e.id)])([...document.querySelectorAll('#tg-learn-words .tg-learn-text')])"),
              [True, ['tg-learn-text']])
        await p.shot('l5-ipad')
        await p.touch([(300, 500)])
        a = (await played(p))['learn']['step']
        await p.touch([(900, 300)])
        s = await played(p)
        check('a finger anywhere is the button, and seats no one', [a, s['learn']['praise'] or s['learn']['step'] == 'stars', len(s['players'])], ['circle', True, 0])
        await p.hurried(f"{STEP} === 'stars'", 8, 4)
        await star_by_star(p)
        await p.hurried(f"{STEP} === 'spheres'", 8, 4)
        await dodge(p)
        await p.hurried(f"{STEP} === 'duel'", 8, 4)
        await p.hurried("TG.inspect().sim.phase === 'play'", 12)
        await p.js('(TG.test.finishRound(0), 1)')
        await p.hurried('TG.inspect().learn.done', 10, 2)
        await ready(p)
        await p.tap_on('#tg-learnt-play')
        s = await p.state()
        check('gone through by fingers, and a match against computers from a seat in the middle of the lower edge', [s['mode'], [q['kind'] for q in s['players']], abs(s['players'][0]['seatAt']['x'] - 512) < 3, s['players'][0]['seatAt']['y'] > 700],
              ['play', ['touch', 'bot', 'bot', 'bot'], True, True])
        check('... no errors', p.errors, [])
    finally:
        await T.close_page(p)
    p = await T.open_page()
    try:
        await p.device(390, 664, touch=True, angle=0)
        await p.go({'buttons': 2, 'lang': 'sv'})
        await p.tap_on('#tg-learnbtn')
        await p.touch([(80, 500)])
        a = [(await played(p))['learn']['step'], await p.js(WAY)]
        await p.touch([(320, 500)])
        b = [(await played(p))['learn']['step'], await p.js(WAY)]
        check('two buttons on a phone: the left half of the screen, and the right', [a, b], [['right', 'ccw'], ['straight', 'cw']])
        words = []
        for _ in range(3):
            words.append(await p.js(f"[{FITS}(document.getElementById('tg-learn-text')), {FITS}(document.getElementById('tg-learn')), (r => r.left >= 0 && r.right <= innerWidth)(document.getElementById('tg-learn-stop').getBoundingClientRect())]"))
            await p.tap_on('#tg-learn-skip')
        check('... and each task is there whole', words, [[True, True, True]] * 3)
        await p.shot('l6-phone')
        s = await p.state()
        check('... over the arena, not on it', s['view']['oy'] >= await p.js("document.getElementById('tg-learn').getBoundingClientRect().bottom") - 1, True)
        check('... no errors', p.errors, [])
    finally:
        await T.close_page(p)


# ── The waiting room while no one is there ──────────────────────────────────

async def empty_room():
    p = await T.open_page()
    try:
        await p.device(1280, 800)
        await p.go()
        s = await p.state()
        check('no one there: four computers play behind the card', [s['demo'], s['sim']['practice'], len(s['sim']['ships']), len(s['players'])], [True, False, 4, 0])
        await listen(p)
        await p.until('TG.inspect().sim.bullets > 8', 10)
        s = await p.state()
        check('... they throw spheres, without a sound or a word', [s['sim']['phase'], await heard(p), await p.js(SAID), s['banner'], s['line']], ['play', [], '', None, ''])
        await p.shot('w1-demo')
        await p.js('(TG.test.finishRound(1), 1)')
        await p.until("TG.inspect().sim.phase === 'roundEnd'", 8)
        s = await p.state()
        check('... nor a word when one of them takes the round', [s['banner'], await p.js(SAID)], [None, ''])
        await p.hurried("TG.inspect().sim.round === 2 && TG.inspect().sim.phase === 'play'", 12)
        s = await p.state()
        check('... one round after another, close on each other, no points kept', [s['sim']['round'], s['sim']['countdown'], s['kept'], await p.js(MATCH), await heard(p)], [2, 1, None, None, []])
        await pick(p, 'ball')
        s = await p.state()
        check('the game that is chosen is the one they play', [s['demo'], s['sim']['game'], len(s['sim']['balls'])], [True, 'ball', 1])
        await pick(p, 'coop')
        check('... three of them against the cannon', [(await p.state())['demo'], len((await p.state())['sim']['ships'])], [True, 3])
        await p.js('(TG.test.win(0), 1)')
        over = await p.hurried("TG.inspect().sim.phase === 'matchEnd'", 10)
        check('... and when that is over they begin again', [over, await p.hurried("TG.inspect().demo && TG.inspect().sim.phase === 'play'", 10)], [True, True])
        await pick(p, 'ships')

        # they rest while no one touches anything
        await p.js("(q => { const f = q.setTransform; window.__drawn = 0; q.setTransform = function (...a) { window.__drawn += 1; return f.apply(this, a); }; return 1; })(CanvasRenderingContext2D.prototype)")
        await p.frames(3)
        drawn = await p.js('window.__drawn')
        await p.js('(TG.test.alone(80), 1)')
        await p.frames(3)
        a = await p.state()
        await p.js('(window.__drawn = 0, 1)')
        await p.frames(30)
        b = await p.state()
        check('nothing touched for a while: they rest', [a['resting'], a['sim']['t'] == b['sim']['t'] and a['sim']['round'] == b['sim']['round']], [True, True])
        check('... and so does their picture', [drawn > 0, await p.js('window.__drawn')], [True, 0])
        await p.call('Input.dispatchMouseEvent', {'type': 'mouseMoved', 'x': 300, 'y': 300})
        check('... until something is', await p.until(f"!TG.inspect().resting && TG.inspect().sim.t !== {b['sim']['t']}", 5), True)

        # someone comes, and goes
        await p.key('KeyA', 'a', 'a')
        s = await p.state()
        check('someone comes: the room is theirs, to try the button in', [s['demo'], s['sim']['practice'], len(s['sim']['ships']), [q[0] for q in await heard(p)]], [False, True, 1, ['latch']])
        check('... and is told so', await p.js(text('tg-lead-keys')), 'Try your button while you wait. More players: press another key, or click another mouse button.')
        await p.click_on('.tg-pl-x')
        s = await p.state()
        check('they go: the computers are back', [s['demo'], len(s['sim']['ships']), await p.js(text('tg-lead-keys'))], [True, 4, 'Press any key, or click any mouse button: that key or button is yours.'])
        # a smaller window with an arena of the same shape
        w, h = s['frame']['lw'], s['frame']['lh']
        await p.device(round(w * 0.55), round(h * 0.55 + 800 - h))
        small = await p.comes('[TG.inspect().demo, TG.inspect().sim.practice, TG.inspect().sim.ships.length]', [False, True, 0])
        await p.device(1280, 800)
        check('where there is no room beside the card there is none of it, and again when there is', [small, await p.comes('TG.inspect().demo', True)], [[False, True, 0], True])
        await p.click_on('#tg-setbtn')
        await p.click_on('#tg-calm')
        await p.click_on(DONE)
        check('calm effects: a quiet waiting room', [(await p.state())['demo'], await p.js(KEPT + '.calm')], [False, True])
        check('the empty waiting room: no errors', p.errors, [])
    finally:
        await T.close_page(p)
    p = await T.open_page(motion='reduce')
    try:
        await p.device(1280, 800)
        await p.go()
        check('someone who asks for less motion: a quiet waiting room', [(await p.state())['demo'], p.errors], [False, []])
    finally:
        await T.close_page(p)


# ── A match that is left, and gone on with ──────────────────────────────────

PEOPLE = [{'kind': 'key', 'info': {'code': 'KeyA', 'key': 'a'}, 'name': 'Anna', 'colour': 3},
          {'kind': 'key', 'info': {'code': 'KeyL', 'key': 'l'}, 'name': 'Olle', 'colour': 0, 'team': 1},
          {'kind': 'bot', 'level': 'hard', 'colour': 5}]


GOOD = {'v': 1, 'at': 0, 'game': 'ships', 'mode': 'ships', 'bag': [], 'mixed': [], 'round': 3, 'target': 5, 'balls': 1, 'teams': False, 'extras': False, 'speed': 'normal', 'spin': 1, 'buttons': 1, 'hold': False,
        'players': PEOPLE, 'scores': [2, 0, 0], 'teamScores': [0, 0], 'stats': None}     # a match put aside, as it is kept


async def next_round(p, u, n):
    """This round to u; and into round n."""
    await to_play(p, f'TG.test.win({u}); TG.test.warp(0.1)')
    return await p.hurried(f'TG.inspect().sim.round === {n}', 8, after=0.1)


async def kept():
    p = await T.open_page()
    try:
        await p.device(1280, 800)
        await p.go({'last': PEOPLE, 'target': 5})
        await p.click_on('#tg-same')
        await p.enter()
        await to_play(p, SLOWLY)
        check('a match in its first round: nothing to go on with yet', [await p.js(MATCH), (await p.state())['kept']], [None, None])
        await next_round(p, 0, 2)
        s = await p.state()
        check('as the second begins, the match is kept', [s['kept'], (await p.js(MATCH))['scores']], [{'game': 'ships', 'mode': 'ships', 'round': 2, 'scores': [1, 0, 0], 'teamScores': [0, 0]}, [1, 0, 0]])
        await next_round(p, 1, 3)
        await next_round(p, 1, 4)
        await to_play(p)

        # the page loaded again, in the middle of a round
        await p.reload()
        await p.js('(window.__once = true, 1)')
        await p.until('!TG.inspect().back.going', 5)
        s = await p.state()
        check('the page loaded again in the middle of a round: the waiting room offers the match', [s['mode'], len(s['players']), await p.js(hidden('tg-goon')), await p.js(text('tg-goon-what')), await p.js(GOON)],
              ['lobby', 0, False, 'Go on with the match: Last ship, round 4', ['Olle 2', 'Anna 1', 'Teal 0']])
        check('... and Back is the browser\'s own again, without another load', [s['back'], await p.js('history.state'), await p.js('window.__once')], [{'has': False, 'want': False, 'going': False}, None, True])
        await p.shot('k1-goon')
        # what has been chosen since does not matter to it
        await pick(p, 'race')
        await p.click_on('[data-target="3"]')
        await p.click_on('#tg-goon')
        s = await p.state()
        check('gone on with: the same round, points, players, game and target', [s['mode'], s['sim']['round'], [q['score'] for q in s['players']], [q['label'] for q in s['players']], s['sim']['game'], s['sim']['target'], s['players'][2]['level']],
              ['play', 4, [1, 2, 0], ['Anna', 'Olle', 'Teal'], 'ships', 5, 'hard'])
        await to_play(p, SLOWLY)
        await p.key('KeyL', 'l', 'l')
        check('... with their own buttons', [q['taps'] for q in (await played(p))['sim']['ships'][:2]], [0, 1])

        # ended before its time (by when Olle has pressed more than anyone): how it stood, and on again
        await p.js('(Array.from({ length: 40 }, () => TG.test.tap(1)), Array.from({ length: 6 }, () => TG.test.tap(0)), 1)')
        await played(p)
        await p.escape()
        await p.click_on('#tg-endmatch')
        s = await p.state()
        check('ended before its time: how it stood', [s['mode'], s['early'], await p.js(TITLE), await p.js(LINES), s['confetti']],
              ['over', True, 'So far: Olle leads', [['Olle', '4 hits', '', '2 points'], ['Anna', '2 hits', '', '1 point'], ['Teal', '0 hits', '', '0 points']], 0])
        rows = await p.js("[...document.querySelectorAll('#tg-standings li')].map(e => getComputedStyle(e).backgroundColor)")
        check('... the first on a ground of their own', [rows[0] != rows[1], rows[1] == rows[2]], [True, True])
        check('... no titles yet, and the first button plays on', [await p.js("document.querySelectorAll('#tg-titles li').length"), await p.js(text('tg-again')), await p.js(FOCUS)], [0, 'Play on', 'tg-again'])
        await p.shot('k2-sofar')
        await p.click_on('#tg-again')
        s = await p.state()
        check('... from where it was', [s['mode'], s['paused'], s['sim']['round'], [q['score'] for q in s['players']], s['countIn'] > 0], ['play', False, 4, [1, 2, 0], True])
        await p.escape()
        await end_match(p)
        s = await p.state()
        check('back to the players from there: they stay, and the match is still offered', [s['mode'], len(s['players']), await p.js(hidden('tg-goon'))], ['lobby', 3, False])
        # another match that comes to nothing does not take its place
        await p.enter()
        await to_play(p, SLOWLY)
        new = (await p.state())['sim']['round']
        await p.escape()
        await p.click_on('#tg-endmatch')
        s = await p.state()
        check('another match, left in its first round: straight back, and the one before is still there', [new, s['mode'], s['kept']['round'], s['kept']['scores']], [1, 'lobby', 4, [1, 2, 0]])
        await p.click_on('#tg-goon')
        ok = await win_match(p, 0, 4)
        check('gone on with and won: counted, and its rounds are all there', [ok, await p.js(TITLE), await p.js(LINES), await p.js("document.querySelectorAll('#tg-rounds li').length")],
              [True, 'Anna wins!', [['Anna', '10 hits', '1', '5 points'], ['Olle', '4 hits', '', '2 points'], ['Teal', '0 hits', '', '0 points']], 7])
        await p.click_on('#tg-toplayers')
        check('... and nothing to go on with any more', [await p.js(hidden('tg-goon')), await p.js(MATCH)], [True, None])

        # football: after each goal
        await pick(p, 'ball')
        await p.enter()
        await to_play(p, 'TG.test.goal(1)')
        await p.until('TG.inspect().sim.teams[1] === 1', 5)
        await p.reload()
        check('football is kept after each goal', [await p.js(text('tg-goon-what')), await p.js(GOON)], ['Go on with the match: Football', ['Red team 0', 'Blue team 1']])
        await p.click_on('#tg-goon')
        s = await p.state()
        check('... and goes on from it, with the matches won before', [s['sim']['teams'], [q['wins'] for q in s['players']]], [[0, 1], [1, 0, 0]])
        await p.escape()
        check('... its picture on the pause card', await p.js("document.getElementById('tg-pause-pic').getAttribute('href')"), '#tg-pic-ball')
        await end_match(p)

        # together lasts as long as it lasts
        await p.js("(localStorage.removeItem('tangent.match'), 1)")
        await pick(p, 'coop')
        await p.enter()
        await to_play(p)
        await p.until('TG.inspect().sim.roundTime > 0.5', 5)
        await p.reload()
        check('together is not kept: it lasts as long as it lasts', [await p.js(MATCH), await p.js(hidden('tg-goon'))], [None, True])

        # what is no match, or no longer one
        seen = []
        for change in ('{ at: Date.now() - 11 * 3600e3 }', '{ at: Date.now() - 13 * 3600e3 }', '{ at: Date.now(), scores: [2, 0] }', '{ at: Date.now(), game: "chess" }'):
            await p.js(f"(localStorage.setItem('tangent.match', JSON.stringify(Object.assign({json.dumps(GOOD)}, {change}))), 1)")
            await p.reload()
            seen.append(not await p.js(hidden('tg-goon')))
        await p.js("(localStorage.setItem('tangent.match', '{\"v\":1,'), 1)")
        await p.reload()
        seen.append(not await p.js(hidden('tg-goon')))
        check('a match from this morning is offered; not one from yesterday, nor what makes no sense', seen, [True, False, False, False, False])

        # a mix, in the middle of its games, and with someone away
        mix = dict(GOOD, game='mix', mode='paint', bag=['king', 'collect'], players=[dict(PEOPLE[0], away=True)] + PEOPLE[1:])
        await p.js(f"(localStorage.setItem('tangent.match', JSON.stringify(Object.assign({json.dumps(mix)}, {{ at: Date.now() }}))), 1)")
        await p.reload()
        await p.click_on('#tg-goon')
        games = [(await p.state())['sim']['game']]
        away = [q['away'] for q in (await p.state())['players']]
        for n in (4, 5):
            await next_round(p, n % 2, n)
            games.append((await p.state())['sim']['game'])
        check('a mix goes on with the game it was in, and then those that were left', games, ['paint', 'collect', 'king'])
        check('... the computer still playing for the one who is away', away, [True, False, False])
        check('a match kept: no errors', p.errors, [])
    finally:
        await T.close_page(p)


# ── The browser's Back ──────────────────────────────────────────────────────

BACK = '(setTimeout(() => history.back(), 0), 1)'


async def arrives(p, expr, timeout=10):
    """`until`, from one page to another: a page that is gone, with the next not there yet, is not so yet."""
    end = time.monotonic() + timeout * T.SLOW
    while time.monotonic() < end:
        try:
            if await p.js(f'!!({expr})'):
                return True
        except RuntimeError:
            pass
        await asyncio.sleep(0.03)
    return False


async def back():
    p = await T.open_page()
    try:
        await p.device(1280, 800)
        # something of the same site to come from, and none of the game's: its worker has nothing to do there
        await p.call('Page.navigate', {'url': T.URL.rsplit('/', 1)[0] + '/sitemap.xml'})
        other = "/sitemap\\.xml$/.test(location.pathname) && document.readyState === 'complete'"
        await arrives(p, other)
        await p.go({'last': PEOPLE, 'target': 5})
        n = await p.js('history.length')
        await p.click_on('#tg-same')
        await p.enter()
        check('a match has an entry of its own in the browser\'s history', [await p.js('history.length'), await p.js('history.state')], [n + 1, {'tangent': 1}])
        await next_round(p, 0, 2)
        await to_play(p, SLOWLY)
        await p.js('(window.__here = true, 1)')
        await p.js(BACK)
        await p.until('TG.inspect().paused', 5)
        s = await p.state()
        check('Back pauses it, and says what once more does', [s['mode'], s['paused'], await p.js(text('tg-pause-why')), await p.js('window.__here')], ['play', True, 'Back pauses. Once more leaves the game.', True])
        await p.shot('b1-back')
        await p.click_on('#tg-resume')
        check('played on, the next Back pauses again', [await p.js('history.state'), (await p.state())['paused']], [{'tangent': 1}, False])
        await p.js(BACK)
        check('... as it does', await p.until("TG.inspect().paused && TG.inspect().why === 'why_back'", 5), True)

        # once more: out of the page, and in again
        await p.js('(window.__left = true, 1)')
        await p.js(BACK)
        check('Back once more leaves the page', await arrives(p, other), True)
        await p.js('(setTimeout(() => history.forward(), 0), 1)')
        await arrives(p, "/tangent\\.html$/.test(location.pathname) && typeof TG === 'object' && !!TG.inspect().sim")
        s = await p.state()
        there = s['mode'] == 'play' and s['paused'] or s['mode'] == 'lobby' and s['kept'] is not None
        check('... and the match is there when it is come back to', [there, (s['sim'] if s['mode'] == 'play' else s['kept'])['round']], [True, 2])
        await p.js('(delete window.__left, 1)')
        if s['mode'] == 'lobby':
            await p.click_on('#tg-goon')
        else:
            await p.click_on('#tg-resume')

        # the end card, and the first steps
        await win_match(p, 0, 4)
        await p.js(BACK)
        check('Back from the end card: to the players', [await p.until("TG.inspect().mode === 'lobby'", 5), await p.js('history.state')], [True, None])
        await p.click_on('#tg-helpbtn')
        await p.click_on('#tg-hp-short .tg-btn-go')
        await p.js(BACK)
        check('... and from the first steps', [await p.until("TG.inspect().mode === 'lobby'", 5), await p.js('history.state'), await p.js("typeof TG === 'object' && TG.inspect().players.length")], [True, None, 3])
        # a match with a round played, paused by Back and then ended: its end card is not left with the page
        await p.enter()
        await next_round(p, 0, 2)
        await p.js(BACK)
        await p.until('TG.inspect().paused', 5)
        await p.click_on('#tg-endmatch')
        there = [(await p.state())['mode'], await p.js('history.state')]
        await p.js(BACK)
        check('a match paused by Back and then ended: Back from its end card goes to the players', [there, await p.until("TG.inspect().mode === 'lobby' && history.state === null", 5)], [['over', {'tangent': 1}], True])
        # a match ended by its own button takes its entry with it
        await p.enter()
        await p.escape()
        await end_match(p)
        check('a match ended by its button takes its entry with it', [await p.until('history.state === null && !TG.inspect().back.going', 5), (await p.state())['mode'], await p.js('history.length')], [True, 'lobby', n + 1])
        # started again before the browser is done going back
        await p.js("(document.getElementById('tg-start').click(), TG.test.warp(0.1), document.getElementById('tg-pausebtn').click(), document.getElementById('tg-endmatch').click(), document.getElementById('tg-start').click(), 1)")
        ok = await p.until('!TG.inspect().back.going && history.state && history.state.tangent === 1', 6)
        await p.frames(3)
        s = await p.state()
        check('one started while the browser is still going back has its entry, and is not paused by it', [ok, s['mode'], s['paused'], s['back']['has']], [True, 'play', False, True])
        await p.js("(k => { for (const id of ['pausebtn', 'endmatch', 'start', 'pausebtn', 'endmatch']) document.getElementById('tg-' + id).click(); return 1; })()")
        ok = await arrives(p, "history.state === null && !TG.inspect().back.going && !document.getElementById('tg-lobby').hidden", 6)
        check('... and one started and ended meanwhile does not go back twice', ok, True)
        # the browser's Forward, to the entry of a match that is over
        await p.js("(window.__pops = 0, addEventListener('popstate', () => { window.__pops += 1; }), setTimeout(() => history.forward(), 0), 1)")
        ok = await p.until('window.__pops === 2 && history.state === null && !TG.inspect().back.has', 5)
        check('... Forward, with nothing there to go to, comes back', [ok, (await p.state())['mode']], [True, 'lobby'])
        await p.js('(window.__left = true, 1)')
        await p.js(BACK)
        check('in the waiting room Back leaves the page at once', await arrives(p, other), True)

        # a browser that does not go back when it is asked to
        await p.go()
        await p.click_on('#tg-same')
        await p.enter()
        await p.js("(Object.defineProperty(history, 'back', { configurable: true, value: () => {} }), 1)")
        await p.escape()
        await end_match(p)
        stuck = (await p.state())['back']['going']
        await p.enter()
        check('where the browser does not go back, the next match has its entry all the same', [stuck, await p.until('TG.inspect().back.has && !TG.inspect().back.going', 6), await p.js('history.state')], [True, True, {'tangent': 1}])
        check('Back: no errors', p.errors, [])
    finally:
        await T.close_page(p)


# ── The pause card ──────────────────────────────────────────────────────────

AWAY = "[...document.querySelectorAll('.tg-away')].map(b => [b.getAttribute('aria-label'), b.getAttribute('aria-pressed')])"
# (each row of the card's buttons: how many, and whether they share its whole width alike)
ROWS = """(() => {
  const box = document.querySelector('.tg-pause-more').getBoundingClientRect(), rows = new Map();
  for (const b of document.querySelectorAll('.tg-pause-more .tg-btn')) {
    const r = b.getBoundingClientRect(), at = Math.round(r.top);
    if (r.width) rows.set(at, [...(rows.get(at) || []), r]);
  }
  return [...rows.values()].map(q => [q.length, q[0].left - box.left < 1 && box.right - q[q.length - 1].right < 1 && Math.max(...q.map(r => r.width)) - Math.min(...q.map(r => r.width)) < 1]);
})()"""
STANDS = "[...document.querySelectorAll('#tg-pause-list li')].map(e => ['.tg-st-name', '.tg-st-did', '.tg-st-score'].map(q => (e.querySelector(q) || { textContent: '' }).textContent))"


def full_screen(there):
    """The browser has a full screen to offer, or none: an iPhone has none, nor has the installed app or the frame of test-webkit.py."""
    return ("(['fullscreenEnabled', 'webkitFullscreenEnabled'].forEach(k => Object.defineProperty(document, k, { configurable: true, get: () => "
            + json.dumps(there) + " })), document.dispatchEvent(new Event('fullscreenchange')), 1)")


async def pause_card():
    p = await T.open_page()
    try:
        await p.device(1280, 800)
        await p.go({'last': PEOPLE, 'target': 5})
        await p.click_on('#tg-same')
        await p.enter()
        await next_round(p, 1, 2)
        await to_play(p, SLOWLY)
        await p.escape()
        check('paused: which game, how far, and its rule', [await p.js(text('tg-pause-title')), await p.js(text('tg-pause-line')), await p.js(text('tg-pause-rule')), await p.js(text('tg-pause-why'))],
              ['Paused', 'Last ship · Round 2 · first to 5', 'Spray spheres and dodge: the last ship left takes the round.', ''])
        check('... and how it stands, the first first', await p.js(STANDS), [['Olle', '', '1 point'], ['Anna', '', '0 points'], ['Teal', '', '0 points']])
        await p.shot('p1-pause')

        # a computer in someone's place
        check('each person has a switch for a computer in their place, a computer none', await p.js(AWAY), [['Let the computer play for Olle', 'false'], ['Let the computer play for Anna', 'false']])
        await p.click_on('.tg-away', 1)
        s = await p.state()
        check('Anna has to go: the computer plays for them', [await p.js(AWAY), await p.js(STANDS), [q['away'] for q in s['players']]],
              [[['Let the computer play for Olle', 'false'], ['Anna is back: plays again', 'true']], [['Olle', '', '1 point'], ['Anna', 'computer for now', '0 points'], ['Teal', '', '0 points']], [True, False, False]])
        await p.click_on('.tg-away', 0)
        await p.click_on('#tg-resume')
        check('everyone away: only computers are left, and there is fast forward', await p.until('TG.inspect().ffShown', 5), True)
        await p.js('(TG.test.shield(true), 1)')
        t = (await p.state())['sim']['ships'][0]['taps']
        check('... their ships are flown for them', await p.hurried(f'TG.inspect().sim.ships[0].taps > {t}', 10, 4, after=0.1), True)
        await p.key_down('KeyA', 'a', 'a')
        await played(p)
        check('... and their keys do nothing', (await p.state())['players'][0]['held'], 0)
        await p.key_up('KeyA', 'a')
        await slowly(p)
        await p.js('TG.test.place(0, TG.inspect().sim.w / 2, TG.inspect().sim.h / 2, 0.001, 0)')
        await p.escape()
        await p.click_on('.tg-away', 1)
        await p.click_on('.tg-away', 0)
        check('... and back again', [(await p.js(AWAY))[1][1], [q['away'] for q in (await p.state())['players']]], ['false', [False, False, False]])
        await p.click_on('#tg-resume')
        await p.hurried('TG.inspect().countIn === 0', 5, 1, after=0.1)
        t = (await played(p))['sim']['ships'][0]['taps']
        await p.key('KeyA', 'a', 'a')
        s = await played(p)
        check('... whose key is their own', [s['sim']['ships'][0]['taps'] - t, s['ffShown']], [1, False])

        # its sound
        await p.escape()
        await p.js("(document.getElementById('tg-pause-volume').focus(), 1)")
        for _ in range(3):
            await p.key('ArrowLeft', 'ArrowLeft')
        check('the volume by the keys, kept, and the same in the settings', [(await p.state())['volume'], await p.js(KEPT + '.volume'), await p.js("document.getElementById('tg-volume').value"), await p.js("document.getElementById('tg-pause-volume').getAttribute('aria-valuetext')")], [65, 65, '65', '65 %'])
        await p.click_on('#tg-pause-sound')
        check('sound off: said on the button, and the slider rests', [await p.js(text('tg-pause-sound')), await p.js("document.getElementById('tg-pause-volume').disabled"), await p.js(KEPT + '.sound')], ['Sound: off', True, False])
        await p.click_on('#tg-pause-sound')

        # its help
        await p.click_on('#tg-pause-help')
        check('How to play opens at the game that is played', [await p.js(opened('tg-help')), await p.js(FOCUS), await p.js("(b => { const r = document.getElementById('tg-hg-ships').getBoundingClientRect(), q = b.getBoundingClientRect(); return r.top >= q.top - 1 && r.bottom <= q.bottom + 1; })(document.getElementById('tg-help-body'))")],
              [True, 'tg-hg-ships', True])
        check('... without the first steps, which would end the match', await p.js(shown('#tg-hp-short > .tg-btn')), [False])
        await p.click_on('#tg-help [data-close]')
        check('... and the match waits behind it', [(await p.state())['mode'], (await p.state())['paused']], ['play', True])

        # over again: asked for twice
        await p.click_on('#tg-startover')
        s = await p.state()
        check('Start over asks once more', [await p.js(text('tg-startover')), s['paused'], s['sim']['round']], ['Sure? Press again', True, 2])
        check('... and takes the question back after a while', await p.comes(text('tg-startover'), 'Start over', 8), 'Start over')
        await p.click_on('#tg-startover')
        await p.click_on('#tg-startover')
        s = await p.state()
        check('... pressed again: from the first round, no points', [s['mode'], s['paused'], s['sim']['round'], [q['score'] for q in s['players']]], ['play', False, 1, [0, 0, 0]])
        await p.escape()
        await p.click_on('#tg-startover')
        await p.escape()
        await p.escape()
        check('... a question left there is gone at the next pause', await p.js(text('tg-startover')), 'Start over')

        # no one there
        await p.enter()
        await next_round(p, 0, 2)
        await to_play(p, 'TG.test.alone(60); TG.test.win(0); TG.test.warp(0.1)')
        await p.hurried('TG.inspect().paused', 8, after=0.1)
        s = await p.state()
        check('a whole round without a press: the next one waits, and says why', [s['paused'], s['sim']['round'], await p.js(text('tg-pause-why'))], [True, 3, 'No one has pressed a button for a while.'])
        await p.click_on('#tg-resume')
        await next_round(p, 1, 4)
        await to_play(p, SLOWLY)
        await p.key('KeyL', 'l', 'l')
        await p.js('(TG.test.alone(60), TG.test.win(1), 1)')
        await p.hurried("TG.inspect().sim.round === 5 && TG.inspect().sim.phase === 'play' || TG.inspect().paused", 10, after=0.1)
        s = await p.state()
        check('... one press in it, however long ago, and it goes on', [s['paused'], s['sim']['round']], [False, 5])

        # away is for the match it was said in
        await p.escape()
        await p.click_on('.tg-away', 0)
        await end_match(p)
        # the screen's lock against going dark, granted when the match is over already
        await p.js("(Object.defineProperty(navigator, 'wakeLock', { configurable: true, value: { request: () => new Promise(r => { window.__grant = () => r({ release: () => { window.__released = true; return Promise.resolve(); }, addEventListener() {} }); }) } }), 1)")
        await p.enter()
        await p.escape()
        await end_match(p)
        check('a lock on the screen that comes too late is let go of', await p.js('(window.__grant(), new Promise(r => setTimeout(() => r(window.__released === true), 50)))'), True)
        check('the match ended: everyone plays for themselves again', [[q['away'] for q in (await p.state())['players']], await p.js("[...document.querySelectorAll('.tg-pl-how')].map(e => e.textContent)")], [[False] * 3, ['key A', 'key L']])
        check('the pause card: no errors', p.errors, [])
    finally:
        await T.close_page(p)
    p = await T.open_page()
    try:
        await p.device(390, 664, touch=True, angle=0)
        await p.go({'lang': 'sv'})
        await p.touch([(195, 655)])
        await p.touch([(195, 8)])
        await begin(p, touch=True)
        await p.tap_on('#tg-pausebtn')
        fit = await p.js(f"[...document.querySelectorAll('#tg-pause .tg-btn')].filter(b => !b.hidden).map(b => {FITS}(b)).every(Boolean)")
        box = await p.js(f"{LAID}(document.getElementById('tg-pause'))")
        last = await p.js(f"{LAID}(document.getElementById('tg-resume'))")
        check('the pause card on a phone: within the screen, its words whole, Play on in view', [box[0] >= 0 and box[2] <= 390, fit, last[3] <= 664], [True, True, True])
        await p.shot('p2-phone')
        await p.tap_on('.tg-away')
        check('... and the switch by a finger', [q['away'] for q in (await p.state())['players']], [True, False])
        # its other buttons, with a full screen to offer and with none
        await p.js(full_screen(True))
        fits = f"[...document.querySelectorAll('.tg-pause-more .tg-btn')].filter(b => !b.hidden).every({FITS})"
        two = await p.js(ROWS)
        await p.device(750, 340, touch=True, angle=90)
        await p.until('innerWidth === 750', 5)
        four = [await p.js(ROWS), await p.js(fits)]
        await p.js(full_screen(False))
        three = [await p.js(hidden('tg-pause-fs')), await p.js(ROWS), await p.js(fits)]
        await p.shot('p2-phone-low')
        await p.device(390, 664, touch=True, angle=0)
        await p.until('innerWidth === 390', 5)
        check('its other buttons share their rows, two to a row, and four on a phone on its side', [two, four], [[[2, True], [2, True]], [[[4, True]], True]])
        check('... with no full screen to offer: the last has a row to itself, and three on its side', [three, await p.js(ROWS)], [[True, [[3, True]], True], [[2, True], [1, True]]])
        await p.shot('p2-phone-no-full-screen')
        check('... no errors', p.errors, [])
    finally:
        await T.close_page(p)


# ── The settings, the mix, the Help ─────────────────────────────────────────

TICKED = "[...document.querySelectorAll('#tg-mixlist input')].map(e => [e.value, e.checked, e.disabled]).filter(q => q[1]).map(q => q[0] + (q[2] ? '!' : ''))"
MARKED = "[...document.querySelectorAll('#tg-help-nav [aria-current]')].map(b => b.textContent)"


async def options():
    p = await T.open_page()
    try:
        await p.device(1280, 800)
        await p.go({'last': PEOPLE, 'names': [{'n': 'Anna', 'c': 3}], 'best': {'2': 41.5}, 'learnt': True, 'target': 3, 'speed': 'fast'})
        # calm
        await p.js("(f => { AudioContext.prototype.createGain = function () { const g = f.call(this); window.__gain = window.__gain || g; return g; }; return 1; })(AudioContext.prototype.createGain)")
        await p.click_on('#tg-setbtn')
        await p.click_on('#tg-calm')
        await listen(p)
        full = await p.js('window.__gain.gain.value')
        await p.js("(document.getElementById('tg-volume').focus(), 1)")
        await p.key('ArrowLeft', 'ArrowLeft')
        check('the volume in the settings, heard as it is set', [(await p.state())['volume'], [q[0] for q in await heard(p)]], [75, ['latch']])
        if not STILL:
            check('... and everything is as loud as that', await p.until(f'Math.abs(window.__gain.gain.value - {full} * (75 / 80) ** 2) < 0.001', 5), True)
        await p.click_on(DONE)
        await p.click_on('#tg-same')
        await p.enter()
        ok = await win_match(p, 0, 3)
        check('calm effects: a match won without confetti', [ok, await p.js('window.__over.confetti'), await p.js("document.documentElement.classList.contains('tg-calm')")], [True, 0, True])
        await p.click_on('#tg-toplayers')

        # the games of the mix
        check('the games of the mix are chosen where the mix is', await p.js(hidden('tg-mixbtn')), True)
        await pick(p, 'mix')
        check('... all of them at first', [await p.js(hidden('tg-mixbtn')), await p.js(text('tg-mixbtn-text'))], [False, 'Games: all 7'])
        await p.click_on('#tg-mixbtn')
        order = await p.js("[...document.querySelectorAll('#tg-mixlist input')].map(e => e.value)")
        for m in order:
            if m not in ('tag', 'race'):
                await p.click_on(f'#tg-mixlist input[value="{m}"]')
        check('two at least: the last two cannot be left out', [sorted(await p.js(TICKED)), sorted(await p.js(KEPT + '.mixed'))], [['race!', 'tag!'], ['race', 'tag']])
        await p.shot('o1-mix')
        await p.click_on('#tg-mixes .tg-dialog-foot [data-close]')
        check('... and no extras without the last ship', [await p.js(text('tg-mixbtn-text')), await p.js(hidden('tg-extras'))], ['Games: 2 of 7', True])
        await p.enter()
        games = []
        for n in range(4):
            await to_play(p, f'window.__game = TG.inspect().sim.game; TG.test.win({n % 2}); TG.test.warp(0.1)')
            games.append(await p.js('window.__game'))
            await p.hurried(f'TG.inspect().sim.round > {n + 1}', 8, after=0.1)
        check('only those two are played, turn about', [sorted(games[:2]), sorted(games[2:])], [['race', 'tag']] * 2)
        await p.reload()
        await p.click_on('#tg-goon')
        check('... in a match gone on with too', sorted((await p.state())['mixed']), ['race', 'tag'])
        await p.escape()
        await end_match(p)
        await p.click_on('#tg-mixbtn')
        await p.click_on('#tg-mix-all')
        check('All of them again', [len(await p.js(TICKED)), await p.js(KEPT + '.mixed'), await p.js("document.getElementById('tg-mix-all').disabled")], [7, [], True])
        await p.click_on('#tg-mixes .tg-dialog-foot [data-close]')

        # the Help
        await p.click_on('#tg-helpbtn')
        check('the Help begins at its first part, marked among the names over it', await p.js(MARKED), ['In short'])
        names = await p.js("[...document.querySelectorAll('#tg-help-nav button')].map(b => b.textContent)")
        at = []
        for k, name in enumerate(names):
            await p.click_on('#tg-help-nav button', k)
            await p.frames(3)
            at.append([await p.js(MARKED), await p.js(f"(b => {{ const h = [...b.querySelectorAll('h3')][{k}].getBoundingClientRect(), q = b.getBoundingClientRect(); return h.top >= q.top - 1 && h.bottom <= q.bottom + 1; }})(document.getElementById('tg-help-body'))")])
        check('each name goes to its part, and is marked', at, [[[name], True] for name in names])
        await p.js("(document.getElementById('tg-help-body').scrollTop = 0, 1)")
        check('read back to the top: the first is marked', await p.comes(MARKED, ['In short']), ['In short'])
        await p.js("(e => { e.scrollTop = e.scrollHeight; return 1; })(document.getElementById('tg-help-body'))")
        check('read to its end: the last, however short it is', await p.comes(MARKED, names[-1:]), names[-1:])
        await p.click_on('#tg-help [data-close]')
        await p.click_on('#tg-helpbtn')
        check('opened again: from the beginning', [await p.js("document.getElementById('tg-help-body').scrollTop"), await p.js(MARKED)], [0, ['In short']])
        check('in three pictures: how to fly', [await p.js("[...document.querySelectorAll('.tg-hsteps figure')].map(f => !!f.querySelector('svg use'))"), await p.js(PICTURES)],
              [[True] * 3, ['Your ship circles.', 'Tap: it flies straight on.', 'Tap again: a new circle.']])
        check('every game has its picture, its rule and a tip', await p.js("[...document.querySelectorAll('.tg-hgame')].map(g => !!g.querySelector('use') && g.querySelectorAll('p').length === 3)"), [True] * 10)
        # who to write to, and what to tell
        check('the version, a letter\'s address and the page on what is kept', await p.js("[document.querySelector('.tg-habout p').textContent, ...[...document.querySelectorAll('.tg-habout a')].map(a => a.getAttribute('href'))]"),
              [f'Version {TODAY}', './privacy.html', f'mailto:pa@kvotab.se?subject=Tangent%20{TODAY}'])
        await p.js("(Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: (s) => { window.__copied = s; return Promise.resolve(); } } }), 1)")
        await p.click_on('.tg-hcopy button')
        facts = await p.js('window.__copied')
        check('Copy the facts: the version, the browser, the window and the settings; no names', [facts.split('\n')[0], 'window 1280 x 800' in facts, facts.split('\n')[-2:], 'Mozilla' in facts, 'Anna' in facts, await p.js(text_of('.tg-hsaid'))],
              [f'Tangent {TODAY}', True, ['settings: volume 75, calm true, target 3, mode mix, speed fast, learnt true', 'faults: none'], True, False, 'Copied'])
        await p.js("(Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: () => Promise.reject(new Error('no')) } }), 1)")
        await p.click_on('.tg-hcopy button')
        check('... where that is refused, it says so', await p.comes(text_of('.tg-hsaid'), 'Could not be copied'), 'Could not be copied')
        await p.click_on('#tg-help [data-close]')

        # what is forgotten
        await p.click_on('#tg-setbtn')
        await p.click_on('#tg-forget')
        s = await p.state()
        check('Forget the names: gone, with the match that had them, and the button', [s['names'], await p.js("JSON.stringify(localStorage).includes('Anna')"), await p.js(MATCH), await p.js(hidden('tg-forget')), s['speed']], [[], False, None, True, 'fast'])
        await p.click_on('input[name="tg-lang"][value="sv"]')
        await p.js(f"(localStorage.setItem('tangent.match', JSON.stringify(Object.assign({json.dumps(GOOD)}, {{ at: Date.now() }}))), 1)")
        await p.click_on('#tg-forgetall')
        asked = [await p.js(text('tg-forgetall')), (await p.state())['speed'], (await p.state())['kept'] is None]
        await p.click_on('#tg-forgetall')
        s = await p.state()
        check('Forget everything asks once more', asked, ['Säker? Tryck igen', 'fast', False])
        check('... then all is as new, but for the language', [s['speed'], s['volume'], s['calm'], s['best'], s['learnt'], s['last'], s['game'], s['lang'], await p.js(text('tg-forgotten'))], ['normal', 80, False, {}, False, 0, 'ships', 'sv', 'Allt är glömt.'])
        check('... those who are there stay, without their names', [q['label'] for q in s['players']], ['Grön', 'Röd', 'Turkos'])
        await p.reload()
        s = await p.state()
        check('... and so it is when the page is loaded again', [s['lang'], s['speed'], s['last'], s['kept'], await p.js(hidden('tg-goon')), await p.js(QUICK)], ['sv', 'normal', 0, None, True, ['tg-learnbtn', 'tg-solo']])
        check('the settings, the mix and the Help: no errors', p.errors, [])

        # the Help on a phone: the names are a row that goes with the text
        await p.device(390, 664, touch=True, angle=0)
        await p.reload()
        await p.tap_on('#tg-helpbtn')
        seen = "(b => { const r = b.getBoundingClientRect(), q = document.getElementById('tg-help-nav').getBoundingClientRect(); return r.left >= q.left - 1 && r.right <= q.right + 1; })(document.querySelector('#tg-help-nav [aria-current]'))"
        first = [await p.js(MARKED), await p.js(seen)]
        await p.js("(e => { e.scrollTop = e.scrollHeight; return 1; })(document.getElementById('tg-help-body'))")
        await p.until(f'{MARKED}[0] !== {json.dumps(first[0][0])}', 5)
        await p.frames(2)
        check('the Help on a phone: the name of the part that is read is in sight', [first[1], await p.js(seen), len(await p.js(MARKED))], [True, True, 1])
    finally:
        await T.close_page(p)


def text_of(selector):
    return f"document.querySelector({json.dumps(selector)}).textContent"


# ── Gamepads ────────────────────────────────────────────────────────────────

# what the browser tells the page of gamepads: which there are, and their buttons
PADS = """(() => {
  const pads = window.__pads = [];
  Object.defineProperty(navigator, 'getGamepads', { configurable: true, value: () => pads });
  window.__pad = (n, there) => {
    const pad = there ? { index: n, connected: true, mapping: 'standard', axes: [], buttons: Array.from({ length: 17 }, () => ({ pressed: false, value: 0 })) } : pads[n];
    pads[n] = there ? pad : null;
    dispatchEvent(Object.assign(new Event(there ? 'gamepadconnected' : 'gamepaddisconnected'), { gamepad: pad }));
    return 1;
  };
  window.__on = (n, k, v) => { pads[n].buttons[k] = { pressed: v === 1, value: v }; return 1; };
  return __pad(0, true) && __pad(1, true);
})()"""
A, B, X, Y, RT, START, LEFT, RIGHT = 0, 1, 2, 3, 7, 9, 14, 15


async def pad(p, n, *buttons, down=1):
    """Buttons of gamepad n pressed, one after another."""
    for k in buttons:
        await p.js(f'__on({n}, {k}, {down})')
        await p.frames(2)
        await p.js(f'__on({n}, {k}, 0)')
        await p.frames(2)


async def gamepads():
    p = await T.open_page()
    try:
        await p.device(1280, 800)
        await p.go({'target': 3})
        await p.js(PADS)
        await pad(p, 0, A)
        await pad(p, 1, X)
        await pad(p, 1, RT, down=0.9)
        await pad(p, 1, X)
        check('each button of a gamepad is a player, a trigger half pressed too', [q['how'] for q in (await p.state())['players']], ['gamepad 1, A', 'gamepad 2, X', 'gamepad 2, RT'])
        await pad(p, 0, START)
        s = await p.state()
        check('Start starts the match, and is no one\'s button', [s['mode'], len(s['players'])], ['play', 3])
        await to_play(p, SLOWLY)
        await p.js(f'__on(1, {X}, 1)')
        await p.frames(2)
        s = await played(p)
        held = s['players'][1]['held']
        await p.js(f'__on(1, {X}, 0)')
        await p.frames(2)
        check('a press is a press, held as long as it is down', [[q['taps'] for q in s['sim']['ships']], held, (await played(p))['players'][1]['held']], [[0, 1, 0], 1, 0])
        await pad(p, 0, START)
        a = (await p.state())['paused']
        await pad(p, 0, START)
        check('Start pauses, and plays on', [a, (await p.state())['paused']], [True, False])

        # its battery, or its cable, with a button down
        await p.hurried('TG.inspect().countIn === 0', 20, 3, after=0.1)
        await p.js(f'__on(1, {X}, 1)')
        await p.frames(2)
        await p.js('__pad(1, false)')
        s = await p.state()
        check('a gamepad gone: the match waits, and says whose it was', [s['paused'], await p.js(text('tg-pause-why'))], [True, 'Gamepad 2 is gone: Blue, Yellow. Connect it again, or let the computer play for a while.'])
        await p.js('__pad(0, true)')
        other = await p.js(text('tg-pause-why'))
        await p.js('__pad(1, true)')
        check('... and that it is back; not when another one is', [other[:17], await p.js(text('tg-pause-why'))], ['Gamepad 2 is gone', 'Gamepad 2 is back.'])
        await pad(p, 0, START)
        await p.hurried('TG.inspect().countIn === 0', 20, 3, after=0.1)
        await pad(p, 1, X)
        check('... and their button is theirs again', (await played(p))['sim']['ships'][1]['taps'], 3)
        await p.js('__pad(2, true)')
        await p.js('__pad(2, false)')
        check('one that no one plays on stops nothing', (await p.state())['paused'], False)

        # the end card takes no press that was meant for the game
        await next_round(p, 0, 2)
        await next_round(p, 0, 3)
        await to_play(p, 'TG.test.win(0)')
        await p.hurried(f'{T.OVER} && __slow(50)', 10)
        await pad(p, 0, START)
        a = (await p.state())['mode']
        await p.js('__slow(1)')
        await ready(p)
        await pad(p, 0, START)
        s = await p.state()
        check('the end card: Start plays again, but not in its first moment', [a, s['mode'], s['sim']['round']], ['over', 'play', 1])
        check('gamepads: no errors', p.errors, [])
    finally:
        await T.close_page(p)

    # two buttons each, and the first steps
    p = await T.open_page()
    try:
        await p.device(1280, 800)
        await p.go({'buttons': 2})
        await p.js(PADS)
        await p.click_on('#tg-learnbtn')
        await pad(p, 0, LEFT)
        a = [(await played(p))['learn']['step'], await p.js(WAY)]
        await pad(p, 0, RIGHT)
        b = [(await played(p))['learn']['step'], await p.js(WAY)]
        check('the first steps with a gamepad: left on its cross is left, right is right', [a, b], [['right', 'ccw'], ['straight', 'cw']])
        await p.click_on('#tg-learn-stop')
        await pad(p, 0, A)
        a = [q['how'] for q in (await p.state())['players']]
        await pad(p, 0, B)
        await pad(p, 0, X, Y)
        check('two buttons each: two of them are a player', [a, [q['how'] for q in (await p.state())['players']]],
              [['left: gamepad 1, A; right: press one'], ['left: gamepad 1, A; right: gamepad 1, B', 'left: gamepad 1, X; right: gamepad 1, Y']])
        await p.click_on('#tg-helpbtn')
        await pad(p, 0, START, A)
        s = await p.state()
        check('... none of them does anything behind an open window', [s['mode'], [q['taps'] for q in s['sim']['ships']], await p.js(opened('tg-help'))], ['lobby', [0, 0], True])
        await p.click_on('#tg-help [data-close]')
        for _ in range(2):
            await p.click_on('.tg-pl-x')
        await p.click_on('#tg-learnbtn')
        for _ in range(6):
            await p.click_on('#tg-learn-skip')
        await ready(p)
        await pad(p, 0, START)
        s = await p.state()
        check('Start on the card after the first steps: a match against computers', [s['mode'], [q['kind'] for q in s['players']]], ['play', ['key', 'bot', 'bot', 'bot']])
        check('... no errors', p.errors, [])
    finally:
        await T.close_page(p)


# ── A line ahead of a player's ship ─────────────────────────────────────────

async def aim():
    p = await T.open_page()
    try:
        await p.device(1280, 800)
        await p.go()
        await join(p, 'a')
        off = await ahead(p)
        await p.click_on('.tg-pl-name')
        await p.click_on('#tg-who-aim')
        await p.click_on('#tg-who .tg-btn-go')
        on = await ahead(p)
        check(f'a line ahead of one\'s ship, for whoever wants it, in the waiting room too ({off} and {on} of 72)', [off < 6, on > 12], [True, True])
        await p.click_on('#tg-addbot')
        await p.click_on('.tg-pl-name', 1)
        check('... not for a computer', await p.js(hidden('tg-who-aimrow')), True)
        await p.click_on('#tg-who .tg-btn-go')
        await p.enter()
        await to_play(p, SLOWLY)
        on = await ahead(p)
        check(f'... in the match ({on} of 72)', on > 12, True)
        await p.shot('a1-aim')
        await p.escape()
        await p.click_on('.tg-away')
        await p.click_on('#tg-resume')
        await p.until("TG.inspect().sim.ships[0].mode === 'orbit'", 10)
        off = await ahead(p)
        check(f'... and not while a computer plays for them ({off} of 72)', off < 12, True)
        await p.reload()
        await p.click_on('#tg-same')
        check('... and the next time', [q['aim'] for q in (await p.state())['players']], [True, False])
        check('the line: no errors', p.errors, [])
    finally:
        await T.close_page(p)


# ── Seats and those who come back ───────────────────────────────────────────

async def slide(p, x, y, *stops):
    """A finger put down at (x, y), drawn by way of the stops, and lifted."""
    await p.touch_down([(x, y)])
    for (u, v) in stops:
        for k in range(1, 6):
            await p.touch_move([(x + (u - x) * k / 5, y + (v - y) * k / 5)])
        x, y = u, v
    await p.touch_up()


async def seats():
    p = await T.open_page()
    try:
        await p.device(1024, 768, touch=True, angle=90)
        await p.go()
        await p.touch([(300, 750)])
        await p.touch([(300, 20)])
        s = await p.state()
        a, b = [q['seatAt'] for q in s['players']]
        check('two seats, over each other', [len(s['players']), abs(a['x'] - 300) < 3 and abs(b['x'] - 300) < 3], [2, True])
        await slide(p, a['x'], a['y'], (a['x'] + 7, a['y'] - 5))
        check('a press that trembles moves nothing', (await p.state())['players'][0]['seatAt'], a)
        await slide(p, a['x'], a['y'], (700, 745))
        s = await p.state()
        q = s['players'][0]['seatAt']
        check('a finger that stays down on a seat takes it along the edge', [len(s['players']), abs(q['x'] - 700) < 12, abs(q['y'] - a['y']) < 3], [2, True, True])
        await slide(p, q['x'], q['y'], (1010, 740), (1012, 300))
        q = (await p.state())['players'][0]['seatAt']
        check('... round the corner too', [q['x'] > 950, abs(q['y'] - 300) < 12], [True, True])
        await slide(p, q['x'], q['y'], (1010, 10), (300, 12))
        s = await p.state()
        a, b = [k['seatAt'] for k in s['players']]
        gap = ((a['x'] - b['x']) ** 2 + (a['y'] - b['y']) ** 2) ** 0.5
        check('... but not onto another\'s', [len(s['players']), gap >= 2 * s['frame']['rb'], b['x'] == 300 or abs(b['x'] - 300) < 3], [2, True, True])
        await slide(p, a['x'], a['y'], (a['x'], 200), (600, 760))
        a = (await p.state())['players'][0]['seatAt']
        await p.touch([(a['x'], a['y'])])
        s = await p.state()
        check('a press where it now is, is theirs', [len(s['players']), s['players'][0]['seatAt']['y'] > 700], [2, True])
        await begin(p, touch=True)
        await to_play(p, SLOWLY)
        a = (await p.state())['players'][0]['seatAt']
        await slide(p, a['x'], a['y'], (300, 745))
        s = await played(p)
        check('in a match it stays, and it was one press', [s['players'][0]['seatAt'] == a, s['sim']['ships'][0]['taps']], [True, 1])
        check('seats: no errors', p.errors, [])
    finally:
        await T.close_page(p)
    p = await T.open_page()
    try:
        await p.device(1280, 800)
        await p.go({'last': PEOPLE})
        await p.click_on('#tg-same')
        await p.click_on('.tg-pl-x')
        gone = [q['label'] for q in (await p.state())['players']]
        await p.key('KeyA', 'a', 'a')
        q = (await p.state())['players'][-1]
        check('someone taken out who presses their key again is who they were', [gone, q['label'], q['colour']], [['Olle', 'Teal'], 'Anna', 'Green'])
        check('... no errors', p.errors, [])
    finally:
        await T.close_page(p)


# ── The end card's titles ───────────────────────────────────────────────────

TITLES = "[...document.querySelectorAll('#tg-titles li')].map(e => [e.querySelector('b').textContent, e.querySelector('.tg-ti-text > span').textContent])"


async def titles():
    p = await T.open_page()
    try:
        await p.device(1280, 800)
        await p.go({'last': PEOPLE, 'target': 3})
        await p.click_on('#tg-same')
        await p.enter()
        for n, u in enumerate((1, 2, 1)):
            await next_round(p, u, n + 2)
        ok = await win_match(p, 0, 3)
        got = await p.js(TITLES)
        check('the end card: a word for the winner who was last halfway, and for the one a point short', [ok, got[:2]], [True, [['Comeback', 'Anna: last halfway, first in the end'], ['So close', 'Olle: a single point short']]])
        check('... each once, three at the most', [len(got) <= 3, len({q[1].split(':')[0] for q in got}) == len(got)], [True, True])
        await p.shot('t1-titles')
        await p.enter()
        await win_match(p, 1, 3)
        got = await p.js(TITLES)
        check('three rounds in a row', got[0], ['On a roll', 'Olle: 3 rounds in a row'])
        await p.click_on('#tg-toplayers')
        check('titles: no errors', p.errors, [])
    finally:
        await T.close_page(p)


# ── When something goes wrong ───────────────────────────────────────────────

BAR = "(e => (e.hidden ? null : document.getElementById('tg-oops-text').textContent))(document.getElementById('tg-oops'))"
PAGE_WRONG = 'Something in the page went wrong. If the game does not go on, load the page again.'


async def faults():
    p = await T.open_page()
    try:
        await p.device(1280, 800)
        await p.go({'last': PEOPLE, 'target': 5})
        await p.js("(TG.test.fail('step', 1, 'planted one'), 1)")
        await p.until('!TG.inspect().demo', 5)
        s = await p.state()
        check('an error in the computers\' game: it is left off, and told to the console', [s['mode'], s['demo'], s['seen'], len(p.errors), await p.js(BAR)], ['lobby', False, ['planted one'], 1, None])
        p.errors.clear()
        await p.click_on('#tg-same')
        await p.enter()
        await next_round(p, 0, 2)
        await to_play(p, SLOWLY)
        await p.js("(TG.test.fail('step', 1, 'planted two'), 1)")
        await p.until("TG.inspect().sim.phase === 'countdown'", 5)
        s = await p.state()
        check('an error in a round: that round starts over, the points are kept, and it is said', [s['mode'], s['paused'], s['sim']['round'], [q['score'] for q in s['players']], s['notice'], await p.js(SAID)],
              ['play', False, 2, [1, 0, 0], 'Something went wrong. The round starts over, and the points are kept.', 'Something went wrong. The round starts over, and the points are kept.'])
        drawn = await p.drawn()
        check('... on the arena too', any(q['s'].startswith('Something went wrong') for q in drawn['texts']), True)
        await p.shot('f1-round')
        await p.js('(TG.test.warp(0.1), __even(200))')
        gone = await p.until('TG.inspect().notice === null', 8)
        await p.js(f'(__slow(1), {SLOWLY}, 1)')
        check('... for a while', gone, True)
        await p.js("(TG.test.fail('step', 1, 'planted three'), 1)")
        await p.until("TG.inspect().mode === 'lobby'", 5)
        s = await p.state()
        check('once more in the same round: back to the players, and the match can be gone on with', [len(s['players']), await p.js(NOTE), await p.js(hidden('tg-goon'))], [3, 'Something went wrong, and the match stopped. It can be gone on with from here.', False])
        await p.click_on('#tg-goon')
        s = await p.state()
        check('... as it is', [s['mode'], s['sim']['round'], [q['score'] for q in s['players']]], ['play', 2, [1, 0, 0]])
        await next_round(p, 1, 3)
        await to_play(p, SLOWLY)
        await p.js("(TG.test.fail('step', 1, 'planted four'), 1)")
        await p.until("TG.inspect().sim.phase === 'countdown'", 5)
        check('an error in a later round: that one starts over', [(await p.state())['sim']['round'], [q['score'] for q in (await p.state())['players']]], [3, [1, 1, 0]])
        await p.escape()
        await end_match(p)

        # in the first step of a new match, with another one kept
        await p.js("(document.getElementById('tg-start').click(), TG.test.fail('step', 1, 'planted first'), 1)")
        await p.until("TG.inspect().mode === 'lobby'", 5)
        s = await p.state()
        check('an error in a match\'s first step: back to the players, and it is not the match before that begins', [s['mode'], s['kept']['round'], s['kept']['scores']], ['lobby', 3, [1, 1, 0]])

        # where there is nothing to go on with
        await p.js("(localStorage.removeItem('tangent.match'), 1)")
        await pick(p, 'coop')
        await p.enter()
        await to_play(p, SLOWLY)
        await p.js("(TG.test.fail('step', 1, 'planted five'), 1)")
        await p.until("TG.inspect().sim.phase === 'countdown'", 5)
        again = (await p.state())['mode']
        await p.js("(TG.test.fail('step', 1, 'planted six'), 1)")
        await p.until("TG.inspect().mode === 'lobby'", 5)
        check('two in a game that is not kept: it starts over, then stops, and nothing is promised', [again, await p.js(NOTE), await p.js(hidden('tg-goon'))], ['play', 'Something went wrong, and the game stopped. Start again from here.', True])
        await p.click_on('#tg-helpbtn')
        await p.click_on('#tg-hp-short .tg-btn-go')
        await p.js("(TG.test.fail('step', 1, 'planted seven'), 1)")
        await p.until("TG.inspect().mode === 'lobby'", 5)
        check('... in the first steps: back to the players', [len((await p.state())['players']), await p.js(NOTE)], [3, 'Something went wrong, and the game stopped. Start again from here.'])
        check('... none of them was too much for the page', await p.js(BAR), None)
        check('every one was told to the console', [q for q in ('two', 'three', 'four', 'five', 'six', 'seven') if not any('planted ' + q in e for e in p.errors)], [])
        p.errors.clear()

        # pictures
        await pick(p, 'ships')
        await p.enter()
        await p.js("(TG.test.fail('draw', 3, 'no picture'), 1)")
        await p.frames(8)
        await p.js(f'({SLOWLY}, 1)')
        px = await p.pixel(300, 650)
        for _ in range(2):
            await p.js("(TG.test.fail('draw', 50, 'no picture'), 1)")
            await p.frames(55)
        check('a few pictures that cannot be drawn: the next one is', [sum(px) > 300, await p.js(BAR), len(p.errors)], [True, None, 1])
        await p.js("(TG.test.fail('draw', 95, 'no picture'), 1)")
        await p.until(f'{BAR} !== null', 10)
        check('none for a while: the page says so, with a button that loads it again', [await p.js(BAR), await p.js(shown('#tg-oops-go', '#tg-oops-no'))], [PAGE_WRONG, [True, True]])
        await p.shot('f2-page')
        await p.click_on('#tg-oops-no')
        check('... closed, the game goes on', [await p.js(BAR), (await p.state())['mode']], [None, 'play'])
        await p.escape()
        await end_match(p)

        # a press that breaks
        await p.js('(window.__pack = TG_BOOK.packRoster, TG_BOOK.packRoster = null, 1)')
        await p.click_on('#tg-start')
        await p.until(f'{BAR} !== null', 5)
        check('a press that does nothing because of an error: the page says that too', [await p.js(BAR), (await p.state())['mode']], [PAGE_WRONG, 'lobby'])
        await p.js('(TG_BOOK.packRoster = window.__pack, 1)')
        await p.click_on('#tg-oops-no')
        await p.click_on('#tg-start')
        check('... and the next one works', (await p.state())['mode'], 'play')
        check('the errors go into the facts for a letter', len((await p.state())['seen']) >= 3, True)
    finally:
        await T.close_page(p)
    p = await T.open_page()
    try:
        await p.device(1280, 800)
        await p.go()
        await p.key('KeyA', 'a', 'a')
        for n in range(6):
            await p.js(f"(TG.test.fail('step', 1, 'planted {n}'), 1)")
            await p.frames(3)
        check('errors without end in the waiting room: the page says that it has to be loaded again', await p.js(BAR), PAGE_WRONG)
        if FRAMED:      # (a frame that loads itself again is without the test's hands, and has its sound)
            await p.reload()
        else:
            await p.js("(document.getElementById('tg-oops-go').click(), window.__left = true, 1)")
            await p.ready()
        check('... and its button does that', [await p.js(BAR), (await p.state())['demo']], [None, True])
        # a storage that is full, or refuses
        await p.js("(Storage.prototype.setItem = () => { throw new DOMException('full', 'QuotaExceededError'); }, 1)")
        p.errors.clear()
        await join(p, 'a', 'l')
        await p.enter()
        await next_round(p, 0, 2)
        await to_play(p, SLOWLY)
        await p.escape()
        await end_match(p)
        check('a storage that is full: the match is kept while the page is open', [await p.js(hidden('tg-goon')), await p.js(GOON), p.errors], [False, ['Red 1', 'Blue 0'], []])
    finally:
        await T.close_page(p)


async def missing():
    """A part of the page that never came."""
    for lang, words, button in (('en-GB,en', 'The page did not load completely. Check the internet connection and load it again.', 'Load the page again'),
                                ('sv-SE,sv', 'Sidan laddades inte helt. Kontrollera internet och ladda om den.', 'Ladda om sidan')):
        p = await T.open_page(languages=lang)
        try:
            await p.device(1280, 800)
            await p.call('Network.enable')
            await p.call('Network.setBlockedURLs', {'urls': ['*tangent-book.js*']})
            await p.call('Page.navigate', {'url': T.URL})
            await p.until("document.readyState === 'complete'", 15)
            said = await p.js(BAR)
            check(f'a script that never came, {lang[:2]}: the page says so', [str(said).startswith(words), await p.js(text('tg-oops-go')), await p.js(shown('#tg-oops-no'))], [True, button, [False]])
            await p.shot('f3-missing-' + lang[:2])
            await p.call('Network.setBlockedURLs', {'urls': []})
            await p.js("(document.getElementById('tg-oops-go').click(), window.__left = true, 1)")
            await p.ready()
            check('... loaded again it is all there', [await p.js(BAR), (await p.state())['mode']], [None, 'lobby'])
        finally:
            await T.close_page(p)


# ── Without a connection ────────────────────────────────────────────────────

class Site:
    """The repository's files from a server of the test's own. `state`: 'up';
    'silent', which takes what is asked and never answers; 'ill', which answers
    500. shut() is no server at all. `other`: the page of another version, whose
    files have another day in their addresses; `lost`: files that are not there."""

    def __init__(self):
        self.port, self.server, self.state, self.other, self.lost, self.asked, self.answering = 0, None, 'up', False, set(), [], set()

    async def up(self):
        self.server = await asyncio.start_server(self.answer, '127.0.0.1', self.port, backlog=128)
        self.port = self.server.sockets[0].getsockname()[1]
        self.state = 'up'

    async def shut(self):
        self.server.close()
        for task in list(self.answering):
            task.cancel()
        await asyncio.gather(*self.answering, return_exceptions=True)

    def file(self, path):
        name = 'tangent.html' if path in ('/tangent', '/tangent.html') else path.lstrip('/')
        at = os.path.normpath(os.path.join(ROOT, name))
        if not at.startswith(ROOT + os.sep) or not os.path.isfile(at) or name in self.lost:
            return None, 'text/plain'
        with open(at, 'rb') as f:
            body = f.read()
        if self.other and name == 'tangent.html':
            body = re.sub(rb'(\./tangent/[\w./-]+\?v=)\w+', rb'\g<1>29991231', body)
        return body, 'application/manifest+json' if at.endswith('.webmanifest') else mimetypes.guess_type(at)[0] or 'application/octet-stream'

    async def answer(self, reader, writer):
        me = asyncio.current_task()
        self.answering.add(me)
        try:
            while True:
                head = await reader.readuntil(b'\r\n\r\n')
                path = head.split(b' ', 2)[1].decode().split('?')[0]
                self.asked.append(path)
                if self.state == 'silent':
                    await asyncio.sleep(3600)
                body, kind = self.file(path)
                code = '500 Ill' if self.state == 'ill' else '404 Not Found' if body is None else '200 OK'
                body = b'' if code[0] != '2' else body
                writer.write(f'HTTP/1.1 {code}\r\nContent-Type: {kind}\r\nContent-Length: {len(body)}\r\nCache-Control: no-cache\r\nDate: {time.strftime("%a, %d %b %Y %H:%M:%S GMT", time.gmtime())}\r\n\r\n'.encode() + body)
                await writer.drain()
        except (asyncio.IncompleteReadError, ConnectionError, asyncio.CancelledError):
            pass
        finally:
            self.answering.discard(me)
            writer.close()


FILES = "caches.open(TG_OFFLINE.CACHE).then(c => c.keys()).then(k => k.map(r => new URL(r.url)).map(u => u.pathname + u.search))"
BEFORE = STAMPS['tangent/js/tangent.js']
OPEN_AS = "[...document.querySelectorAll('script[src*=\"/tangent/js/tangent.js\"]')].map(e => e.getAttribute('src').split('?v=')[1]).join()"


async def offline():
    site = Site()
    await site.up()
    url = f'http://127.0.0.1:{site.port}/tangent.html'
    p = await T.open_page()
    try:
        await p.device(1280, 800)
        await p.go(url=url)
        whole = await p.until("TG.inspect().offline === 'offlineYes'", 20)
        check('the first visit: the page is kept on the device, and the settings say so', [whole, await p.js(text('tg-offline'))], [True, 'The game is kept on this device and works without a connection.'])
        kept_files = await p.js(FILES)
        need = ['/tangent.html', '/resources/css/kvot.css', '/resources/images/tangent-icon.svg'] + [f"/tangent/{q}?v={STAMPS['tangent/' + q]}" for q in ('css/tangent.css', 'tangent.webmanifest', 'js/tangent.js', 'js/tangent-game.js', 'js/tangent-steps.js', 'js/tangent-words.js', 'js/tangent-sound.js', 'js/tangent-book.js', 'js/tangent-offline.js')]
        check('... all of it, once', [[q for q in need if not any(k == q or k.split('?')[0] == q for k in kept_files)], len(kept_files) == len({k.split('?')[0] for k in kept_files})], [[], True])
        check('... with its letters', len([k for k in kept_files if '.woff2' in k]) > 0, True)

        # no server at all
        await site.shut()
        await p.go(url=url)
        s = await p.state()
        check('no connection: the page comes up from its copy', [s['mode'], s['demo'], await p.js(BAR), await p.js("getComputedStyle(document.getElementById('tg-lobby')).borderTopLeftRadius !== '0px'")], ['lobby', True, None, True])
        await join(p, 'a', 'l')
        await p.enter()
        check('... and is played', await to_play(p), True)
        check('... and still says that it is kept', await p.comes(text('tg-offline'), 'The game is kept on this device and works without a connection.', 8), 'The game is kept on this device and works without a connection.')
        await p.go(url=url[:-5])
        check('... by its short address too', (await p.state())['mode'], 'lobby')
        check('... without an error of the page\'s own', p.errors, [])

        # one that takes the question and says nothing, and one in trouble. A
        # picture is put into the browser's own cache first, and out of the
        # worker's: Firefox has the page's icon there after any visit, and asks
        # for it so (one that the page does not ask for itself: Chrome lets
        # nobody at a file that it is asking the site about).
        await site.up()
        picture = "fetch('resources/images/tangent-icon-512.png', { cache: '%s' }).then(r => r.ok).catch(() => false)"
        copy = "(async () => { for (let k = 0; k < 400; k++) { if (await (await caches.open(TG_OFFLINE.CACHE)).delete('resources/images/tangent-icon-512.png')) return true; await new Promise(r => setTimeout(r, 20)); } return false; })()"
        await p.go(url=url)
        in_cache = [await p.js(picture % 'reload'), await p.js(copy)]
        site.state = 'silent'
        waited = "performance.getEntriesByType('navigation')[0].responseStart / 1000"      # (for the page itself, not for what comes after it)
        await p.go(url=url)
        first = await p.js(waited)
        # (that picture, now out of the browser's own cache, does not mean that the network is there)
        in_cache.append(await p.js(f"Promise.race([{picture % 'force-cache'}, new Promise(r => setTimeout(r, 2500, 'not in the cache'))])"))
        await p.go(url=url)
        second = await p.js(waited)
        check(f'a network that never answers: the copy after four seconds ({first:.1f} s), the next time at once ({second:.1f} s)', [(await p.state())['mode'], 3.9 < first < 8 * T.SLOW, in_cache, second < 2 * T.SLOW], ['lobby', True, [True] * 3, True])
        await site.shut()
        await site.up()
        await p.go(url=url)              # (it answers again: from here on the network is waited for)
        site.state = 'ill'
        await p.go(url=url)
        check('a server in trouble: the copy', [(await p.state())['mode'], await p.js(BAR)], ['lobby', None])
        await site.shut()
        await site.up()

        # another version, which does not come whole
        await p.go(url=url)
        site.other = True
        site.lost = {'tangent/js/tangent-steps.js'}
        await p.call('Page.navigate', {'url': url})
        await p.until(f"document.readyState === 'complete' && {BAR} !== null", 20)
        check('a new version that has not all of its files: the page says so', str(await p.js(BAR)).startswith('The page did not load completely.'), True)
        await site.shut()
        await p.go(url=url)
        check('... and without a connection it is the version before, whole', [await p.js(OPEN_AS), (await p.state())['mode'], await p.js(BAR)], [BEFORE, 'lobby', None])
        await site.up()
        site.lost = {'tangent/tangent.webmanifest'}
        await p.go(url=url)
        new = [await p.js(OPEN_AS), await p.js('TG_OFFLINE.warm()'), (await p.state())['offline']]
        await site.shut()
        await p.go(url=url)
        check('... nor does one that starts, but lacks a file, take its place', [new, await p.js(OPEN_AS)], [['29991231', False, 'offlineSoon'], BEFORE])
        await site.up()
        site.lost = set()
        p.errors.clear()                 # (the console has been told what was missing)

        # a newer version, while the page is open
        back = "(Object.defineProperty(document, 'visibilityState', { value: 'visible', configurable: true }), document.dispatchEvent(new Event('visibilitychange')), delete document.visibilityState, 1)"
        look = f'(TG.test.look(0), {back})'
        site.other = False
        await p.go(url=url)
        await p.until("TG.inspect().offline === 'offlineYes'", 20)
        n = site.asked.count('/tangent.html')
        await p.js(back)
        await p.js("fetch('./tangent/tangent.webmanifest?' + Math.random()).then(r => r.status)")
        check('come back to after a moment: the site is not asked', site.asked.count('/tangent.html') - n, 0)
        await p.js(look)
        for _ in range(200):
            if site.asked.count('/tangent.html') > n:
                break
            await asyncio.sleep(0.03)
        await p.frames(12)
        check('come back to while the site has the same version: nothing to say', await p.js(hidden('tg-newer')), True)
        site.other = True
        await p.js(look)
        check('come back to when the site has a newer one: said in the waiting room', [await p.until(f'!{hidden("tg-newer")}', 8), await p.js("document.querySelector('#tg-newer span').textContent")], [True, 'There is a newer version of the game.'])
        await p.shot('n1-newer')
        await p.click_on('#tg-newer-no')
        closed = await p.js(hidden('tg-newer'))
        await p.js(look)
        await p.until(f'!{hidden("tg-newer")}', 8)
        await p.js('(window.__left = true, 1)')
        await p.click(*await p.centre('#tg-newer-go'))
        await p.ready()
        check('... closed by its ✕; loaded by its button', [closed, await p.js(OPEN_AS), await p.js(hidden('tg-newer'))], [True, '29991231', True])
        await p.until("TG.inspect().offline === 'offlineYes'", 20)
        left = await p.js(FILES)
        check('the new version kept whole, and nothing of the one before', [[k for k in left if k in [f'/{q}?v={v}' for q, v in STAMPS.items()]], sum('29991231' in k for k in left) >= 9, [k for k in left if k.startswith('/tangent.html')]], [[], True, ['/tangent.html']])
        await site.shut()
        await p.go(url=url)
        check('... which is the one without a connection from then on', [await p.js(OPEN_AS), (await p.state())['mode'], p.errors], ['29991231', 'lobby', []])
    finally:
        await T.close_page(p)
        try:
            await site.shut()
        except Exception:
            pass


# the parts, the longest first
MINE = [options, pause_card, kept, ways, faults, steps, back, gamepads, empty_room, seats, offline, titles, aim, missing]
BOTH = T.PARTS + MINE            # (for test-webkit.py)
T.PARTS = MINE

if __name__ == '__main__':
    asyncio.run(T.main())
