#!/usr/bin/env python3
"""blockmodellen.html in a real browser, used as a pupil would use it.

    python3 blockmodellen/tests/test-ui.py              # all of it
    python3 blockmodellen/tests/test-ui.py exam rita    # these parts

Each part has a browser context of its own, so that what one keeps no other
sees, and BM_ATONCE of them (4) are at work at once. driver.py has the
presses, the keys and the waiting: nothing here is given a length of time to
happen in. At the end of every part the page must have written no error in
the console, and opened no box of the browser's own.

Start a server on the repository root and a headless Chrome, by default on
ports 8863 and 9363 (BM_HTTP_PORT and BM_CDP_PORT for others). Look first
whether they are free (lsof -nP -iTCP:<port> -sTCP:LISTEN), other sessions
use ports too:

    python3 resources/tests/serve.py 8863
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" \\
      --headless=new --remote-debugging-port=9363 --no-first-run \\
      --user-data-dir=/tmp/bmtest --disable-gpu --mute-audio about:blank

With BM_SHOTS=<folder> a part that stops leaves a picture of its page there.
Exit status is 0 when every check passes.
"""
import asyncio
import json
import os
import re
import sys
import time
import traceback

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from driver import URL, Browser, mark, step_right, walk   # noqa: E402

AT_ONCE = int(os.environ.get('BM_ATONCE', '4'))
KEYS = 'ABCD'                                         # the blocks of a model


class Part:
    """A part of the test: its pages, its checks and what came of them."""

    def __init__(self, name, browser):
        self.name, self.browser = name, browser
        self.lines, self.failed, self.n, self.pages = [], [], 0, []

    async def page(self, w=1280, h=860, touch=False):
        p = await self.browser.page(w=w, h=h, touch=touch)
        self.pages.append(p)
        return p

    def check(self, label, got, want=True):
        self.n += 1
        if got == want:
            self.lines.append(f'ok    {label}')
            return
        self.failed.append(label)
        self.lines.append(f'FAIL  {label}: {got!r} (expected {want!r})')

    async def comes(self, label, p, expr):
        """Something that is so after a while: a picture drawn, a thing closed."""
        try:
            await p.when(expr)
            self.check(label, True)
        except TimeoutError as e:
            self.check(label, str(e))

    async def run(self, fn):
        began = time.monotonic()
        try:
            await fn(self)
        except Exception as e:                        # what stops a part is a failure of it
            at = [f.lineno for f in traceback.extract_tb(e.__traceback__) if f.filename == __file__]
            self.failed.append('stopped')
            self.lines.append(f'FAIL  stopped at line {at[-1] if at else "?"}: {type(e).__name__}: {e}')
            for i, p in enumerate(self.pages):
                try:
                    await p.shot(f'stopped-{self.name}-{i}.png')
                except Exception:                     # the browser is gone, or busy
                    pass
        for i, p in enumerate(self.pages):
            which = f' (page {i + 1})' if len(self.pages) > 1 else ''
            self.check(f'no errors in the console{which}', p.errors, [])
            self.check(f"no box of the browser's own{which}", p.boxes, 0)
            await p.close()
        self.took = time.monotonic() - began


# ── What several parts do ────────────────────────────────────────────────

async def press(p, sel, index=0):
    """A press, and what the page says of itself once something came of it."""
    was = mark(await p.state())
    await p.click(sel, index)
    return await p.until(lambda s: mark(s) != was, f'something came of pressing {sel}')


async def answer(p, text, sel='.bm-answer-input'):
    """An answer written and Enter pressed, and the same."""
    was = mark(await p.state())
    await p.write(sel, text, enter=True)
    return await p.until(lambda s: mark(s) != was, f'something came of writing {text!r} in {sel}')


async def leave(p):
    await p.click('[data-on-click="bm:quit"]')
    return await p.until(lambda s: s['view'] == 'home', 'the cross leaves for the start')


async def close(p):
    await p.click('dialog[open] [data-on-click="bm:close"]')
    await p.when("!document.querySelector('dialog[open]')")


async def bar(p):
    return int(await p.ev("document.querySelector('#bm-progress').getAttribute('aria-valuenow')"))


def word_at(k):
    return f'#bm-text .bm-w[data-s="{k["s"]}"][data-t="{k["t"]}"]'


def own_in(s):
    """The model on the board: beside a problem, or on the tab Rita."""
    if s['play'] and s['play']['board']:
        return s['play']['board']['own']
    return next(e for e in s['shelf']['list'] if e['id'] == s['shelf']['open'])['own']


async def board_to(p, row, what, n):
    """A block on the board given n bits, n other pieces or n marked bits."""
    i = KEYS.index(row)
    have = own_in(await p.state())['rows'][i][what]
    while have != n:
        d = 1 if n > have else -1
        have += d
        await p.click(f'.bm-board .bm-stepbtn[data-row="{row}"][data-what="{what}"][data-d="{d}"]')
        await p.until(lambda s: own_in(s)['rows'][i][what] == have, f'block {row} has {have} {what}')


async def put_in(p, slot, text):
    """A number, or the question mark, written at a place on the board."""
    await p.click(f'.bm-board .bm-model [data-slot="{slot}"]')
    await p.when("document.activeElement.matches('.bm-board .bm-write .bm-input')", f'a field for {slot}')
    if text == '?':
        await p.click('.bm-board .bm-qbtn')
    else:
        await p.type(text)
        await p.key('Enter')
    await p.when("!document.querySelector('.bm-board .bm-write')", f'{text} is in at {slot}')


def pages_of(pdf):
    return len(re.findall(rb'/Type\s*/Page\b(?!s)', pdf))


PAPER = """(e => ({ kind: e.getAttribute('data-kind'), text: e.textContent.replace(/\\s+/g, ' '), rooms: e.querySelectorAll('.bm-ws-room').length,
  models: [...e.querySelectorAll('svg.bm-svg')].filter(s => s.querySelector('.bm-pc')).length }))(document.querySelector('#bm-paper'))"""
ODD = re.compile(r'undefined|null|NaN|\[object')


# ── The parts ────────────────────────────────────────────────────────────

async def home(t):
    """What is seen first, the tabs, and the addresses."""
    p = await t.page()
    await p.load()
    t.check('the title', await p.ev('document.title'), 'Blockmodellen — kvot ab')
    units, lessons, kinds = await p.js('[BM_PROBLEMS.UNITS.length, BM_PROBLEMS.LESSONS.length, BM_PROBLEMS.TYPES.length]')
    t.check('a card for every chapter, a button for every lesson', [await p.count('#bm-path .bm-unit'), await p.count('#bm-path .bm-node')], [units, lessons])
    t.check('the first lesson is the one to begin with', await p.js("[...document.querySelectorAll('.bm-node[data-state=current]')].map(b => b.dataset.id)"), ['start-1'])
    t.check('somebody new is welcomed', [await p.seen('.bm-next.is-welcome'), await p.text('.bm-next .bm-btn-go')], [True, 'Börja här'])
    t.check('nothing is counted yet', await p.js("[...document.querySelectorAll('.bm-stat b')].map(b => b.textContent)"), ['0', '0', '0'])
    t.check('every chapter of a kind has its picture', await p.ev(
        "[...document.querySelectorAll('.bm-unit')].filter(u => !['start', 'mix'].includes(u.dataset.unit)).every(u => u.querySelectorAll('.bm-unit-pic svg .bm-pc').length > 0)"))
    t.check("the site's header, and the button for the full window", await p.ev(
        "getComputedStyle(document.querySelector('body > header')).display !== 'none' && !!document.querySelector('.kvot-fullwin button')"))

    # The tabs, with the mouse and with the keys.
    await p.click('[data-tab="train"]')
    t.check('Träna opens its panel and no other', await p.js(
        "[...document.querySelectorAll('#bm-tabs [role=tab]')].map(b => [b.dataset.tab, b.getAttribute('aria-selected'), b.tabIndex, !document.getElementById(b.getAttribute('aria-controls')).hidden])"),
        [['path', 'false', -1, False], ['train', 'true', 0, True], ['own', 'false', -1, False], ['sheet', 'false', -1, False]])
    t.check('Träna: a card for every kind, and three for all of them', [await p.count('.bm-type'), await p.count('.bm-mixcard')], [kinds, 3])
    t.check('Träna: nothing missed yet, so nothing tricky to practise', await p.ev("document.querySelector('.bm-mixcard[data-type=tricky]').disabled"))
    t.check('Träna: the cards of a row are equally high, their buttons in line', await p.ev("""(() => {
      const rows = {}, all = [...document.querySelectorAll('.bm-type')];
      for (const c of all) { const r = c.getBoundingClientRect(); (rows[Math.round(r.top)] = rows[Math.round(r.top)] || []).push([r.bottom, c.querySelector('button').getBoundingClientRect().bottom]); }
      const l = Object.values(rows);
      return l.length < all.length && l.every(row => row.every(x => Math.abs(x[0] - row[0][0]) < 2 && Math.abs(x[1] - row[0][1]) < 2));
    })()"""))
    went = []
    for key in ('ArrowRight', 'End', 'ArrowRight', 'ArrowLeft', 'Home'):
        await p.key(key)
        went.append([await p.focus(), await p.ev('location.hash')])
    t.check('the arrow keys, Home and End go along the tabs, each with its address', went,
            [['bm-tab-own', '#rita'], ['bm-tab-sheet', '#fusklapp'], ['bm-tab-path', ''], ['bm-tab-sheet', '#fusklapp'], ['bm-tab-path', '']])
    await p.click('[data-tab="train"]')
    await p.click('button[data-seg="level"][data-value="2"]')
    went = []
    for key in ('ArrowRight', 'ArrowRight', 'End', 'ArrowLeft'):
        await p.key(key)
        went.append([await p.ev('document.activeElement.textContent'), (await p.state())['store']['settings']['level']])
    t.check('and along a choice of three', went, [['Svårare', 3], ['Lättare', 1], ['Svårare', 3], ['Lagom', 2]])
    await p.click('[data-tab="sheet"]')
    t.check('Fusklapp: the eight steps, the mistakes, the words', [await p.count('#bm-sheet .bm-sheet-steps li'), await p.count('#bm-sheet .bm-sheet-list li'), await p.count('#bm-sheet dt')], [8, 6, 7])
    await t.comes('Fusklapp: every kind drawn, at the width of its box', p, """(l => l.length === %d && l.every(c => {
      const s = c.querySelector('svg');
      return s.querySelectorAll('.bm-pc').length > 0 && Math.abs(s.getBoundingClientRect().width - s.parentElement.clientWidth) < 2;
    }))([...document.querySelectorAll('#bm-sheet .bm-sheet-model')])""" % kinds)

    # The help.
    await p.click('[data-on-click="bm:help"]')
    t.check('Om sidan opens, with its two sources', [await p.ev("document.querySelector('#bm-help').open"), await p.count("#bm-help a[href^='https://ncm.gu.se']")], [True, 2])
    await p.key('Escape')
    await p.when("!document.querySelector('dialog[open]')")
    t.check('Esc closes it, and the keyboard is where it was', await p.ev("document.activeElement.getAttribute('aria-label')"), 'Om sidan')
    await p.click('[data-on-click="bm:help"]')
    for kind in ('mousePressed', 'mouseReleased'):
        await p.call('Input.dispatchMouseEvent', {'type': kind, 'x': 12, 'y': 400, 'button': 'left', 'clickCount': 1})
    await t.comes('and so does a press beside it', p, "!document.querySelector('dialog[open]')")

    # Addresses: of the tabs, of nothing, of runs.
    for at, want in (('#fusklapp', ['home', 'sheet', '#fusklapp']), ('#%E0%A4%A', ['home', 'path', ''])):
        await p.load(at)
        s = await p.state()
        t.check(f'opened at {at}', [s['view'], s['tab'], await p.ev('location.hash')], want)
    for at, tab, there in (('#trana', 'train', '#trana'), ('#hej', 'path', ''), ('#ova-kluriga', 'train', '#trana'), ('#rita', 'own', '#rita'), ('#ova-igen', 'train', '#trana'), ('#ova-hej', 'train', '#trana')):
        await p.ev(f'location.hash = {json.dumps(at)}')
        try:
            await p.when(f"BM.inspect().tab === '{tab}' && location.hash === '{there}'")
        except TimeoutError:
            pass
        s = await p.state()
        t.check(f'gone to {at}', [s['view'], s['tab'], await p.ev('location.hash')], ['home', tab, there])
    for at, kind, what, n in (('#ova-ggr', 'practice', 'ggr', 5), ('#ova-blandat', 'practice', 'mix', 6), ('#prov', 'test', None, 6)):
        await p.ev(f'location.hash = {json.dumps(at)}')
        s = await p.until(lambda s: s['run'] and s['run']['kind'] == kind and s['run']['type'] == what, f'{at} begins')
        t.check(f'gone to {at}: it begins', [s['view'], s['run']['count'], await p.ev('location.hash')], ['lesson', n, at])
        s = await leave(p)
        await t.comes(f'and leaves for Träna', p, "location.hash === '#trana'")

    # A lesson by its address; the browser's Back and Forward.
    await p.load('#jmf-2')
    s = await p.state()
    t.check('a lesson by its address', [s['view'], s['run']['id'], await p.ev('location.hash'), await p.ev('document.title')],
            ['lesson', 'jmf-2', '#jmf-2', 'Jämförelse: Rita själv — Blockmodellen'])
    seed = s['play']['seed']
    await p.back()
    s = await p.until(lambda s: s['view'] == 'home', 'Back leaves the lesson')
    t.check('Back leaves it for the lessons', [s['tab'], await p.ev('location.hash'), await p.ev('document.title')], ['path', '', 'Blockmodellen — kvot ab'])
    await p.back(1)
    s = await p.until(lambda s: s['view'] == 'lesson', 'Forward opens the lesson')
    t.check('Forward goes on with it: the same problem', [s['run']['id'], s['play']['seed'], await p.ev('location.hash')], ['jmf-2', seed, '#jmf-2'])
    await p.click('#bm-cheat')
    await p.when("document.querySelector('#bm-cheatbox').open")
    await p.back()
    await p.until(lambda s: s['view'] == 'home', 'Back leaves it with a dialog open')
    t.check('Back with a dialog open: the dialog goes too', await p.count('dialog[open]'), 0)
    await p.click('[data-tab="train"]')
    long = []
    for _ in range(3):
        await p.click('.bm-type [data-type="jmf"]')
        await p.until(lambda s: s['view'] == 'lesson')
        long.append(await p.ev('history.length'))
        await leave(p)
        await p.when("location.hash === '#trana'")
    t.check('the cross takes back the step it took: Back is not filled with lessons', long, long[:1] * 3)
    await p.click('.bm-type [data-type="jmf"]')
    await p.until(lambda s: s['view'] == 'lesson')
    await p.ev("""(document.querySelector('[data-on-click="bm:quit"]').click(), document.querySelector('.bm-type [data-type="ggr"]').click(), 1)""")
    await t.comes('one left and another begun in one breath: its address stands', p, "location.hash === '#ova-ggr' && !!history.state && history.state.bm === 'run' && BM.inspect().view === 'lesson'")
    await p.back()
    s = await p.until(lambda s: s['view'] == 'home', 'Back leaves that one too')
    t.check('and Back leaves it', [s['tab'], await p.ev('location.hash')], ['train', '#trana'])


async def start(t):
    """Kom igång: the cards, the worked example, the problem to finish, the
    eight steps; and what a lesson leaves behind."""
    p = await t.page()
    await p.load(seed=11)
    s = await press(p, '.bm-next .bm-btn-go')
    t.check('Börja här opens the first lesson', [s['run']['id'], s['run']['screens']], ['start-1', ['card'] * 4 + ['demo:jm-fler', 'fill:dh-kvar']])
    t.check("the site's header is gone in a lesson", await p.ev("getComputedStyle(document.querySelector('body > header')).display"), 'none')
    await t.comes('a card has its picture', p, "document.querySelectorAll('.bm-card-svg .bm-pc').length > 0")
    t.check('no way back from the first card', s['alt'], None)
    first = await p.text('.bm-card h2')
    s = await press(p, '#bm-go')
    second = await p.text('.bm-card h2')
    await press(p, '#bm-alt')
    t.check('Tillbaka from the second shows the first again', [s['alt'], second != first, await p.text('.bm-card h2')], ['Tillbaka', True, first])
    for _ in range(4):
        await press(p, '#bm-go')

    # The worked example: forward, and all of it back.
    seen, bars, lit, places = [], [], None, 0
    while True:
        s = await p.state()
        seen.append([s['play']['step'], await p.text('.bm-bubble')])
        bars.append(await bar(p))
        places += await p.count('#bm-screen .bm-model .bm-target, #bm-screen .bm-model .bm-hit, #bm-text [role="button"], #bm-text .is-tap')
        if s['play']['step'] == 'place' and lit is None:
            lit = await p.js("[...document.querySelectorAll('.bm-steps li.is-now')].map(l => l.dataset.n)")
        if s['play']['step'] == 'answer':
            break
        await press(p, '#bm-go')
    t.check('the worked example takes the steps in order', [x[0] for x in seen], ['read', 'who', 'build', 'place', 'place', 'ask', 'calc', 'answer'])
    t.check('and says what it does at each', all(len(x[1]) > 20 for x in seen) and len({x[1] for x in seen}) == len(seen))
    t.check('steps 4 and 5 are lit together', lit, ['4', '5'])
    t.check('nothing in it looks as if it could be pressed', places, 0)
    t.check('the bar goes on with every step', bars == sorted(set(bars)) and len(bars) == 8, True)
    await t.comes('the answer stands in the model', p, f"document.querySelector('#bm-screen .bm-ans').textContent === '{s['play']['answer']}'")
    again = []
    while True:
        s = await press(p, '#bm-alt')
        if s['play'] is None:
            break
        again.append([s['play']['step'], await p.text('.bm-bubble')])
    t.check('Tillbaka goes the same way back, and out on the card before', [again, s['run']['i']], [seen[-2::-1], 3])
    s = await walk(p, lambda s: s['play'] and s['play']['mode'] == 'fill')
    t.check('the problem to finish has its blocks from the start', [s['play']['step'], s['play']['built'], await p.count('#bm-screen .bm-model .bm-pc') > 0, s['alt']], ['read', True, True, None])
    s = await walk(p, lambda s: s['view'] == 'finish')
    t.check('the lesson done: three stars, one problem, two badges', [s['finish']['stars'], s['finish']['problems'], [b['id'] for b in s['finish']['badges']]], [3, 1, ['first', 'three']])
    t.check('said so', [await p.text('.bm-finish h2'), await p.text('.bm-finish-sub'), await p.text('.bm-finish-badges small')], ['Toppen!', 'Kom igång: Vad är blockmodellen?', 'Den 22 december'])
    t.check('the address is no longer the lesson\'s', await p.ev('location.hash'), '')
    await p.click('.bm-rev summary')
    await t.comes('the problem once more: folded out, with its model', p, "document.querySelector('.bm-rev').open && document.querySelectorAll('.bm-rev-svg .bm-pc').length > 0")
    t.check('and how it went', [await p.count('.bm-rev'), await p.text('.bm-rev-how')], [1, 'Rätt direkt'])
    await p.ev("document.querySelector('.bm-finish h2').focus()")
    await p.key('Enter')
    s = await p.until(lambda s: s['run'] and s['run']['id'] == 'start-2' and s['view'] == 'lesson', 'Enter goes on to the next lesson')

    # The eight steps, with a slip and without.
    await press(p, '#bm-go')
    t.check('the eight steps, and the cards to put on them, side by side and all in sight', [await p.count('.bm-order-slot'), await p.ev("((a, b) => b.left >= a.right && b.top < a.bottom)(...['.bm-order-done', '.bm-order-pool'].map(s => document.querySelector(s).getBoundingClientRect()))"), await p.ev(f"{UNSEEN}('.bm-order-slot, .bm-order-card')")], [8, True, 0])
    s = await press(p, '.bm-order-card[data-n="2"]')
    t.check('the eight steps: one out of turn is not taken', [s['feedbackState'], s['feedback'], await p.count('.bm-order-card')], ['bad', 'Inte det. Vad gör du allra först?', 8])
    back = [s['alt']]
    s = await press(p, '.bm-order-card[data-n="1"]')
    back.append(s['alt'])
    s = await press(p, '.bm-order-card[data-n="3"]')
    t.check('Tillbaka is there after a right one and a wrong one', back + [s['alt']], ['Tillbaka'] * 3)
    t.check('and asked for by the one before it', [s['feedback'].startswith('Inte det. Vad gör du efter ”'), s['run']['items']], [True, [False]])
    s = await press(p, '#bm-alt')
    t.check('Tillbaka to the card: what was done there is not counted', [s['run']['screens'][s['run']['i']], s['run']['items']], ['card', []])
    await press(p, '#bm-go')
    await press(p, '.bm-order-card[data-n="2"]')
    s = await walk(p, lambda s: s['view'] == 'finish')
    t.check('one slip: two stars, and not the badge', [s['finish']['stars'], s['finish']['first'], 'steps' in s['store']['badges']], [2, 7, False])
    await p.click('[data-on-click="bm:again"]')
    s = await p.until(lambda s: s['view'] == 'lesson')
    s = await walk(p, lambda s: s['view'] == 'finish')
    t.check('without one: three, and the badge', [s['finish']['stars'], [b['id'] for b in s['finish']['badges']]], [3, ['steps']])
    await p.click('[data-on-click="bm:home"]')
    s = await p.until(lambda s: s['view'] == 'home')
    t.check('at the start: the stars, and what is next', [
        await p.ev("""document.querySelector('[data-id="start-1"] .bm-stars').getAttribute('aria-label')"""), s['next'], await p.text('.bm-next-lead'), await p.text('.bm-next h2'),
        await p.js("[...document.querySelectorAll('.bm-stat b')].map(b => b.textContent)")],
        ['3 av 3 stjärnor', 'delhel-1', 'Nästa lektion', 'Del och helhet: Så funkar det', ['1', '6', '1']])
    was = s['store']
    await p.reload()
    t.check('all of it is there when the page is opened again', (await p.state())['store'], was)


WORDS = "[...document.querySelectorAll('#bm-text .bm-w')].map(e => ({ s: Number(e.dataset.s), t: Number(e.dataset.t), w: e.textContent }))"


async def guided(t):
    """A problem drawn step by step, with a mistake at every step."""
    p = await t.page()
    await p.load(seed=5)
    await press(p, '.bm-node[data-id="jmf-2"]')
    s = await press(p, '#bm-go')
    pl = s['play']
    t.check('step 2: the words can be pressed', [pl['step'], await p.count('#bm-text .bm-w.is-tap') > 5], ['who', True])
    cells = {(k['s'], k['t']) for k in pl['whoTokens']}
    miss = next(w for w in await p.js(WORDS) if (w['s'], w['t']) not in cells and len(w['w']) > 2)
    s = await press(p, '#bm-text .bm-num')
    t.check('a number is not who or what', [s['feedbackState'], s['feedback']], ['bad', 'Det är ett tal. Vem eller vad handlar talet om?'])
    for w in range(pl['who']):
        s = await press(p, word_at(next(k for k in pl['whoTokens'] if k['who'] == w)))
    t.check('both found: a block each, their names coloured', [len(s['play']['found']), await p.count('#bm-screen .bm-model .bm-row'), await p.count('#bm-text .bm-w.is-found') >= 2, s['go']], [2, 2, True, 'Nästa'])
    t.check('and then there is only to go on: no word can be pressed', await p.count('#bm-text .bm-w.is-tap, #bm-text [role="button"]'), 0)
    for sel in (word_at(miss), word_at(pl['whoTokens'][0]), '#bm-text .bm-num'):
        await p.click(sel)
    t.check('a press on one changes nothing', [(await p.state())['go'], (await p.state())['feedbackState']], ['Nästa', 'good'])
    bars = [await bar(p)]

    # Step 3: the blocks.
    s = await press(p, '#bm-go')
    bars.append(await bar(p))
    t.check('step 3: plus and minus for each block', [s['play']['step'], await p.count('.bm-shape'), await p.count('.bm-stepbtn')], ['build', 2, 8])
    s = await press(p, '#bm-go')
    t.check('Kolla before anything is drawn: said, and not counted', [s['feedbackState'], s['feedback'].startswith('Rita först'), s['go']], ['', True, 'Kolla'])
    await p.click('.bm-stepbtn[data-row="B"][data-kind="bits"][data-d="1"]')
    await p.until(lambda s: s['play']['shape']['B']['bits'] == 2)
    t.check('the drawing follows the buttons: three bits', await p.count('#bm-screen .bm-model .bm-pc'), 3)
    s = await press(p, '#bm-go')
    t.check('"fler än" drawn as twice as many: told of the other bit', [s['feedbackState'], 'annan bit' in s['feedback'], await p.seen('.bm-shape[data-row="B"].is-bad')], ['bad', True, True])
    await p.click('.bm-stepbtn[data-row="B"][data-kind="bits"][data-d="-1"]')
    await p.click('.bm-stepbtn[data-row="B"][data-kind="x"][data-d="1"]')
    await p.until(lambda s: s['play']['shape']['B'] == {'bits': 1, 'x': 1})
    s = await press(p, '#bm-go')
    t.check('the right blocks: praised, and why', [s['feedbackState'], s['go'], len(s['feedback']) > 20], ['good', 'Nästa', True])

    # Steps 4 to 6: the numbers and the question mark.
    s = await press(p, '#bm-go')
    bars.append(await bar(p))
    pl = s['play']
    t.check('step 5: the model with places for the numbers', [pl['step'], pl['built'], await p.count('#bm-screen .bm-model .bm-target') >= 3], ['place', True, True])
    t.check('the sentence and the number are lit', [await p.count('.bm-sent.is-cur'), await p.text('.bm-num.is-cur')], [1, str(pl['facts'][0]['v'])])
    f = pl['facts'][0]
    wrong = next(k for k in pl['slots'] if k != f['at'] and k != 'A')
    s = await press(p, f'#bm-screen .bm-model [data-slot="{wrong}"]')
    t.check('a number in the wrong place: what that place is', [s['feedbackState'], s['feedback'].startswith('Inte där, det är ')], ['bad', True])
    s = await press(p, f'#bm-screen .bm-model [data-slot="{wrong}"]')
    t.check('wrong twice: the right place is lit', [await p.count('#bm-screen .bm-model .bm-hl'), s['feedback'].endswith('Titta där det lyser.')], [1, True])
    s = await press(p, f'#bm-screen .bm-model [data-slot="{f["at"]}"]')
    t.check('in its place: the number is in the model', [s['play']['fi'], f['at'] in s['play']['values'], str(f['v']) in await p.js("[...document.querySelectorAll('#bm-screen .bm-model .bm-val')].map(e => e.textContent)")], [1, True, True])
    s = await walk(p, lambda s: s['play']['step'] == 'ask')
    bars.append(await bar(p))
    t.check('step 6: the question is lit', (await p.text('.bm-sent.is-cur')).endswith('?'))
    wrong = next(k for k in s['play']['slots'] if k != s['play']['ask'] and k not in s['play']['values'])
    s = await press(p, f'#bm-screen .bm-model [data-slot="{wrong}"]')
    t.check('the question mark in the wrong place', [s['feedbackState'], s['feedback'].endswith('Läs frågan igen. Vad ska du ta reda på?')], ['bad', True])
    s = await press(p, f'#bm-screen .bm-model [data-slot="{s["play"]["ask"]}"]')
    t.check('and in the right one', [s['feedbackState'], await p.text('#bm-screen .bm-model .bm-q')], ['good', '?'])

    # Step 7: the working. Step 8: the answer.
    s = await press(p, '#bm-go')
    bars.append(await bar(p))
    field = f'input[data-line="{s["play"]["ci"]}"]'
    v = s['play']['calc'][s['play']['ci']]['v']
    said = []
    for text in ('hej', v + 1, v + 2, v + 3):
        s = await answer(p, text, field)
        said.append([s['feedbackState'], s['feedback'].split('.')[0].split(' ')[0], await p.count('.bm-cline.is-now .bm-cshow')])
    t.check('the working: no number, then wrong three times', said, [['', 'Skriv', 0], ['bad', 'Inte', 0], ['bad', 'Inte', 1], ['bad', 'Det', 1]])
    s = await answer(p, f' {v} kr', field)
    t.check('right, with a unit after it', s['feedbackState'], 'good')
    s = await walk(p, lambda s: s['play']['step'] == 'answer')
    bars.append(await bar(p))
    a = s['play']['answer']
    trap, words = next(iter((await p.js('BM_PROBLEMS.make(BM.inspect().play.tid, BM.inspect().play.seed, null).answer.traps')).items()))
    s = await answer(p, trap)
    t.check('an answer that is a known mistake: told which', [s['feedbackState'], s['feedback']], ['bad', f'Inte riktigt. {words}'])
    s = await answer(p, a)
    bars.append(await bar(p))
    t.check('the answer right: it stands where the question mark stood', [s['play']['answered'], await p.text('#bm-screen .bm-model .bm-ans'), (await p.text('.bm-check')).startswith('Kolla')], [True, str(a), True])
    t.check('the slips are counted, the empty tries are not', [sum(1 for ok in s['run']['items'] if not ok), s['run']['results'][0]['how']], [6, 'later'])
    t.check('the bar goes on with every step, to a third', [bars == sorted(set(bars)), bars[-1]], [True, 33])
    t.check('the keyboard is on the button that goes on', [await p.focus(), s['go']], ['bm-go', 'Nästa uppgift'])
    await p.key('Enter', times=6, held=True)
    s = await p.until(lambda s: s['run']['i'] == 1)
    t.check('Enter held down goes on once', [s['run']['i'], s['play']['step']], [1, 'read'])
    s = await walk(p, lambda s: s['view'] == 'finish')
    t.check('the lesson done, with fewer stars, and a badge for the drawing', [s['finish']['stars'] < 3, 'built' in s['store']['badges'], [q['how'] for q in s['finish']['results']]], [True, True, ['later', 'first', 'first']])

    # Marking bits.
    await p.click('[data-on-click="bm:home"]')
    await press(p, '.bm-node[data-id="brak-2"]')
    s = await walk(p, lambda s: s['play']['step'] == 'who')
    cells = {(k['s'], k['t']) for k in s['play']['whoTokens']}
    miss = next(w for w in await p.js(WORDS) if (w['s'], w['t']) not in cells and len(w['w']) > 2)
    s = await press(p, word_at(miss))
    t.check('a word that is not who or what', [s['feedbackState'], s['feedback'].startswith(f'Nja, ”{miss["w"]}”')], ['bad', True])
    s = await walk(p, lambda s: s['play']['step'] == 'build')
    t.check('and it is counted', s['run']['items'], [False])
    s = await walk(p, lambda s: s['play']['build'][s['play']['sub']]['do'] == 'mark')
    row, n = s['play']['build'][s['play']['sub']]['row'], s['play']['build'][s['play']['sub']]['count']
    s = await press(p, '#bm-go')
    t.check('marking: Kolla before anything is marked', [s['feedbackState'], s['feedback']], ['', 'Tryck först på bitarna som ska markeras.'])
    for j in range(n + 1):
        await p.click(f'#bm-screen .bm-model [data-piece="{row}.{j}"]')
    await p.until(lambda s: len(s['play']['marks'][row]) == n + 1)
    s = await press(p, '#bm-go')
    t.check('one too many', [s['feedbackState'], s['feedback'].startswith('Inte riktigt.'), await p.text('.bm-found')], ['bad', True, f'Markerade: {n + 1} Tryck en gång till för att ta bort en markering.'])
    await p.click(f'#bm-screen .bm-model [data-piece="{row}.{n}"]')
    await p.until(lambda s: len(s['play']['marks'][row]) == n)
    s = await press(p, '#bm-go')
    t.check('one taken away again: right, and nothing more to mark', [s['feedbackState'], await p.count('#bm-screen .bm-model [data-piece]'), await p.count('#bm-screen .bm-model .bm-pc.is-marked')], ['good', 0, n])


# What has the keyboard: does it show, and is it to be seen? '' when it is.
RING = """(e => {
  if (!e || e === document.body) return 'nothing';
  const c = getComputedStyle(e), r = e.getBoundingClientRect();
  const name = e.id || e.getAttribute('aria-label') || (e.textContent || '').trim().slice(0, 20) || e.getAttribute('class');
  const ring = (c.outlineStyle !== 'none' && parseFloat(c.outlineWidth) > 0) || c.boxShadow !== 'none' || (!!e.closest('svg') && c.stroke !== 'none');
  const on = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
  return !ring ? `no ring on ${name}` : !on || !(on === e || e.contains(on) || on.contains(e)) ? `${name} is out of sight` : '';
})(document.activeElement)"""


async def by_keys(p, said):
    """The step on screen done right with nothing but the keyboard. said: what
    was wrong with how the keyboard's place was shown on the way."""
    s = await p.state()
    pl, was = s['play'], mark(s)

    async def to(sel):
        said.extend(x for x in await p.tab_to(sel, RING) if x not in ('', 'nothing'))

    if pl['step'] == 'read' or (s['go'] and s['go'] != 'Kolla'):
        if await p.focus() != 'bm-go':
            said.append(f'{pl["step"]}: the keyboard is on {await p.focus()}, not on the button that goes on')
        await p.key('Enter')
    elif pl['step'] == 'who':
        await to(word_at(next(k for k in pl['whoTokens'] if k['who'] not in pl['found'])))
        await p.key('Enter')
    elif pl['step'] == 'build':
        sub = pl['build'][pl['sub']]
        if sub['do'] == 'shape':
            for k, want in sub['rows'].items():
                for kind in ('bits', 'x'):
                    more = want.get(kind, 0) - pl['shape'].get(k, {'bits': 1, 'x': 0})[kind]
                    if more:
                        await to(f'.bm-stepbtn[data-row="{k}"][data-kind="{kind}"][data-d="{1 if more > 0 else -1}"]')
                        await p.key('Enter', times=abs(more))
        else:
            for j in range(sub['count']):
                await to(f'#bm-screen .bm-model [data-piece="{sub["row"]}.{j}"]')
                await p.key(' ')
        await to('#bm-go')
        await p.key('Enter')
    elif pl['step'] in ('place', 'ask'):
        await to(f'#bm-screen .bm-model [data-slot="{pl["ask"] if pl["step"] == "ask" else pl["facts"][pl["fi"]]["at"]}"]')
        await p.key('Enter')
    else:
        if not await p.ev("document.activeElement.matches('#bm-screen .bm-work input.bm-input')"):
            said.append(f'{pl["step"]}: the keyboard is on {await p.focus()}, not in the field')
        await p.type(pl['calc'][pl['ci']]['v'] if pl['step'] == 'calc' else pl['answer'])
        await p.key('Enter')
    return await p.until(lambda s: mark(s) != was, f'something came of the keys at {was}')


async def keys(t):
    """Problems done with the keyboard alone, from the start page."""
    p = await t.page()
    await p.load(seed=12)
    said = [x for x in await p.tab_to('.bm-node[data-id="jmf-2"]', RING) if x not in ('', 'nothing')]
    t.check('Tab comes to a lesson, and shows where it is all the way', said, [])
    await p.key('Enter')
    s = await p.until(lambda s: s['view'] == 'lesson')
    said, held = [], None
    while not s['play']['answered']:
        if s['play']['step'] == 'who' and len(s['play']['found']) == 1:
            held = await p.ev("document.activeElement.matches('.bm-w.is-found')")
        if s['play']['step'] == 'place' and s['play']['fi'] == 1:
            t.check('a number is in: the keyboard is still in the model', await p.ev("!!document.activeElement.closest('.bm-model')"))
        s = await by_keys(p, said)
    t.check('a comparison drawn and answered by keys alone, every place shown', [s['run']['results'][0]['how'], said], ['first', []])
    t.check('a word found: the keyboard stays on it', held)
    names = await p.js("[...document.querySelectorAll('#bm-screen .bm-model')].map(e => [e.getAttribute('role'), e.getAttribute('aria-label').length > 30])")
    t.check('the model is told of in words', names, [['img', True]])
    await p.tab_to('[data-on-click="bm:quit"]')
    await p.key('Enter')
    await p.until(lambda s: s['view'] == 'home')
    await p.tab_to('.bm-node[data-id="brak-2"]')
    await p.key('Enter')
    s = await p.until(lambda s: s['view'] == 'lesson')
    said, places, drawing = [], None, None
    while not s['play']['answered']:
        if s['play']['step'] == 'place' and not s['go']:
            drawing = await p.js("(e => [e.getAttribute('role'), e.getAttribute('aria-label').length > 30])(document.querySelector('#bm-screen .bm-model'))")
            places = await p.js("[...document.querySelectorAll('#bm-screen .bm-model [data-slot]')].map(e => [e.getAttribute('role'), e.tabIndex, e.getAttribute('aria-label').length > 4 && e.getAttribute('aria-label') !== e.dataset.slot])")
        s = await by_keys(p, said)
    t.check('a fraction too, its bits marked with the space bar', [s['run']['results'][0]['how'], said], ['first', []])
    t.check('the model is a group of them while there is something to press in it: in a picture they would not be told of', drawing, ['group', True])
    t.check('every place in the model is a button with a name', bool(places) and all(x == ['button', 0, True] for x in places))
    await p.ev('document.activeElement.blur()')
    at = await p.focus()
    await p.key('Enter')
    s = await p.until(lambda s: s['run']['i'] == 1, 'Enter goes on from nowhere')
    t.check('nothing has the keyboard: Enter goes on all the same', [at, s['play']['step']], ['body', 'read'])


# What has the keyboard: a name for it, and whether it is anything to be seen and used.
PLACE = """(e => !e || e === document.body ? 'lost' : !e.getClientRects().length ? 'hidden' : e.disabled ? 'dead'
  : e.id || (e.matches('.bm-steptitle, .bm-order > h2') ? 'the title' : '') || e.getAttribute('aria-label') || e.textContent.trim())(document.activeElement)"""


async def place(t):
    """The keyboard keeps its place when what it stood on goes away."""
    p = await t.page()
    await p.load('#rita')
    await p.tab_to('.bm-start[data-type="delhel"]')
    await p.key('Enter')
    s = await p.until(lambda s: own_in(s)['rows'][0]['x'] == 2)
    went = []

    async def do(what, sel, pred):
        await p.tab_to(f'.bm-board {sel}')
        await p.key('Enter')
        await p.until(pred, what)
        went.append([what, await p.ev(PLACE)])
    await do('a block more', '[data-do="add"]', lambda s: len(own_in(s)['rows']) == 2)
    await do('taken away', '[data-do="drop"][data-row="B"]', lambda s: len(own_in(s)['rows']) == 1)
    await do('a bit more', '[data-row="A"][data-what="bits"][data-d="1"]', lambda s: own_in(s)['rows'][0]['bits'] == 1)
    for n in (2, 3):
        await do('a bit more', '[data-row="A"][data-what="bits"][data-d="1"]', lambda s: own_in(s)['rows'][0]['bits'] == n)
    await do('one marked', '[data-row="A"][data-what="mark"][data-d="1"]', lambda s: own_in(s)['rows'][0]['mark'] == 1)
    await do('the rest by itself', '[data-do="rest"][data-on="1"]', lambda s: own_in(s)['rest'])
    await do('and not', '[data-do="rest"][data-on="0"]', lambda s: not own_in(s)['rest'])
    t.check('on the board: it goes to what came in the place of what was pressed, or to what brings it back', went, [
        ['a block more', 'Namn på block 2'], ['taken away', 'Ett block till'], ['a bit more', 'Lika stora bitar: en till'], ['a bit more', 'Lika stora bitar: en till'], ['a bit more', 'Lika stora bitar: en till'],
        ['one marked', 'Markerade bitar: en till'], ['the rest by itself', 'Lika stora delar: en till'], ['and not', 'Dela resten i ett eget block']])
    await p.tab_to('.bm-board [data-do="undo"]')
    at = []
    while not await p.ev("""document.querySelector('.bm-board [data-do="undo"]').disabled"""):
        was = own_in(await p.state())
        await p.key('Enter')
        await p.until(lambda s: own_in(s) != was, 'something is taken back')
        at.append(await p.ev(PLACE))
    t.check('Ångra until there is nothing left to take back: on it all the way, then on what is being done', [len(at) > 6, set(at[:-1]), at[-1]], [True, {'Ångra'}, 'Rita blocken'])
    await p.tab_to('.bm-board [data-do="add"]')
    await p.key('Enter')
    await p.tab_to('.bm-board [data-do="add"]')
    await p.key('Enter')
    await p.until(lambda s: len(own_in(s)['rows']) == 3)
    await p.tab_to('.bm-board [data-do="drop"][data-row="C"]')
    await p.key('Enter', times=6, held=True)
    t.check('a key held down takes away one block, and puts none back', len(own_in(await p.state())['rows']), 2)

    # The eight steps, in order; one out of turn.
    await p.load('#start-2')
    await p.key('Enter')
    await p.when("document.querySelectorAll('.bm-order-card').length === 8")
    at = [await p.ev(PLACE)]
    await p.tab_to('.bm-order-card[data-n="5"]')
    await p.key('Enter')
    await p.until(lambda s: s['feedbackState'] == 'bad')
    t.check('the eight steps: on their title first; a wrong one, and it is where it was', [at, await p.ev('document.activeElement.dataset.n')], [['the title'], '5'])
    at = []
    for n in range(1, 9):
        if not await p.ev(f"document.activeElement.matches('.bm-order-card[data-n=\"{n}\"]')"):
            await p.ev(f"document.querySelector('.bm-order-card[data-n=\"{n}\"]').focus()")
        await p.key('Enter', times=4, held=True)
        await p.when(f"document.querySelectorAll('.bm-order-slot.is-done').length === {n}")
        at.append(await p.ev("document.activeElement.matches('.bm-order-card') ? 'a card' : document.activeElement.id"))
    s = await p.state()
    t.check('a right one goes: on the next card, and last on the button that goes on', at, ['a card'] * 7 + ['bm-go'])
    t.check('and a key held down does not press the next one too', s['run']['items'], [False] + [True] * 7)

    # Which model fits.
    await p.load('#mix-1', seed=3)
    await p.key('Enter')
    s = await p.until(lambda s: s['play'] and s['play']['step'] == 'choose')
    at = [await p.ev(PLACE)]
    await p.key('Tab')
    at.append(await p.ev("document.activeElement.matches('.bm-choice')"))
    wrong = next(k for k in s['play']['choices'] if k != s['play']['type'])
    await p.tab_to(f'.bm-choice[data-type="{wrong}"]')
    await p.key('Enter', times=4, held=True)
    s = await p.until(lambda s: s['feedbackState'] == 'bad')
    at += [await p.ev("document.activeElement.matches('.bm-choice:not(:disabled)')"), await p.count('.bm-choice:disabled')]
    t.check('which model fits: on the title, Tab to the first one; after a wrong one, on another, once only', at, ['the title', True, True, 1])
    await p.tab_to(f'.bm-choice[data-type="{s["play"]["type"]}"]')
    await p.key('Enter')
    await p.until(lambda s: s['go'])
    t.check('after the right one, on the button that goes on', await p.ev(PLACE), 'bm-go')

    # Out of a lesson, and out of one that is done.
    await p.tab_to('[data-on-click="bm:quit"]')
    await p.key('Enter')
    await p.until(lambda s: s['view'] == 'home')
    at = [await p.ev(PLACE)]
    await p.ev("location.hash = '#start-2'")
    await walk(p, lambda s: s['view'] == 'finish')
    await p.tab_to('[data-on-click="bm:home"]')
    await p.key('Enter')
    await p.until(lambda s: s['view'] == 'home')
    at.append(await p.ev(PLACE))
    t.check('the cross, and Till start: on the tab that is open', at, ['bm-tab-path'] * 2)
    await p.click('[data-tab="path"]')
    await press(p, '.bm-node[data-id="jmf-2"]')
    s = await press(p, '#bm-go')
    t.check('step 2, the words of the text: on the text, and Tab to its first word', [s['play']['step'], await p.ev(PLACE), await p.key('Tab'), await p.ev("document.activeElement.matches('.bm-w')")], ['who', 'bm-text', None, True])


async def solve(t):
    """The answer first: a hint, step by step, the board beside the problem."""
    p = await t.page()
    await p.load(seed=8)
    s = await press(p, '.bm-node[data-id="brak-3"]')
    pl = s['play']
    t.check('the answer first: no steps and no model, the board beside', [pl['step'], await p.seen('.bm-steps'), await p.seen('.bm-right > .bm-stage'), pl['board'] is not None, s['alt'], s['hint']], ['solve', False, False, True, 'Steg för steg', True])
    t.check('the board is beside the problem on a wide screen', await p.ev("document.querySelector('.bm-sketch').getBoundingClientRect().left >= document.querySelector('.bm-task').getBoundingClientRect().right"))
    t.check('the keyboard is in the answer', await p.ev("document.activeElement.matches('.bm-answer-input')"))

    # The model drawn on the board, and asked about.
    await p.click('[data-on-click="bm:checkSketch"]')
    s = await p.until(lambda s: s['feedback'])
    v = pl['facts'][0]['v']
    t.check('Kolla modellen with nothing drawn: what is missing', [s['feedbackState'], s['feedback'].replace('\xa0', ' ')], ['', f'{v:,} från uppgiften står inte i modellen än. Sätt också ut frågetecknet.'.replace(',', ' ')])
    n, m = pl['build'][0]['rows']['A']['bits'], pl['build'][1]['count']
    await board_to(p, 'A', 'bits', n)
    await board_to(p, 'A', 'mark', m)
    await put_in(p, 'A', v)
    await put_in(p, 'A:m' if m > 1 else 'A.0', '?')
    s = await press(p, '[data-on-click="bm:checkSketch"]')
    t.check('the number at the wrong place: it does not agree with the problem', [s['feedbackState'], s['feedback'].startswith('Modellen går att räkna på, men den stämmer inte')], ['bad', True])
    await put_in(p, 'A', '?')
    await put_in(p, 'A:m' if m > 1 else 'A.0', v)
    s = await press(p, '[data-on-click="bm:checkSketch"]')
    t.check('the model right: it agrees', [s['feedbackState'], s['feedback']], ['good', 'Modellen stämmer med uppgiften! Räkna ut frågetecknet och skriv svaret.'])
    drawn = own_in(s)
    await p.reload(seed=8)
    s = await p.state()
    t.check('the page opened anew: the same problem, and the drawing', [s['view'], s['play']['seed'], own_in(s)], ['lesson', pl['seed'], drawn])
    s = await press(p, '#bm-go')
    t.check('no answer written: said, and not counted', s['feedback'], 'Skriv ett tal i svaret.')
    s = await answer(p, f'{pl["answer"]} kr')
    t.check('right the first time, whatever was drawn and asked', [s['run']['results'], s['store']['types']['brak'], s['run']['items']], [[{'n': 0, 'how': 'first', 'answer': pl['answer']}], {'tries': 1, 'right': 1}, [True]])
    await p.when("!!document.querySelector('.bm-sketch .bm-pc')", 'the own drawing is there')     # it is drawn a frame later
    t.check('the model, the working and the check are shown, and the pupil\'s own drawing', [
        await p.js("[...document.querySelectorAll('.bm-caption')].filter(e => e.getClientRects().length).map(e => e.textContent)"), await p.count('.bm-right > .bm-stage .bm-pc') > 0,
        (await p.text('.bm-check')).startswith('Kolla'), await p.seen('.bm-sketch h3'), await p.text('.bm-sketch h3'), await p.count('.bm-sketch .bm-pc')],
        [['Så här kan du räkna', 'Så här kan modellen se ut'], True, True, True, 'Din modell', n])

    # A hint; then step by step.
    s = await press(p, '#bm-go')
    s = await press(p, '#bm-hint')
    t.check('Ledtråd says something', len(s['feedback']) > 20)
    s = await press(p, '#bm-hint')
    t.check('and then points to Steg för steg', [s['feedback'].startswith('Tryck på Steg för steg'), await p.ev("document.querySelector('#bm-alt').classList.contains('is-strong')")], [True, True])
    s = await answer(p, s['play']['answer'])
    t.check('right after a hint: not right the first time', [s['run']['results'][-1]['how'], s['store']['types']['brak']], ['later', {'tries': 2, 'right': 1}])
    s = await press(p, '#bm-go')
    s = await answer(p, s['play']['answer'] + 1)
    t.check('a wrong answer: try again', [s['feedbackState'], s['feedback'].startswith('Inte riktigt.'), s['go']], ['bad', True, 'Kolla'])
    was = await bar(p)
    s = await press(p, '#bm-alt')
    t.check('Steg för steg: from step 2, with the steps shown', [s['play']['step'], await p.seen('.bm-steps'), s['play']['board'], s['alt']], ['who', True, None, None])
    s = await walk(p, lambda s: s['play']['answered'])
    t.check('done with help', [s['run']['results'][-1]['how'], s['store']['types']['brak'], await bar(p) > was], ['help', {'tries': 3, 'right': 1}, True])

    # Three wrong.
    s = await press(p, '#bm-go')
    a = s['play']['answer']
    for k in (1, 2, 3):
        s = await answer(p, a + k)
    t.check('wrong three times: the answer is shown', [s['play']['answered'], s['go'], s['feedback'].startswith('Svaret är '), await p.text('#bm-screen .bm-model .bm-ans') is not None], [True, 'Klar', True, True])
    s = await press(p, '#bm-go')
    t.check('the end: how each went', [s['view'], [q['how'] for q in s['finish']['results']], await p.js("[...document.querySelectorAll('.bm-rev-how')].map(e => e.textContent.trim())")],
            ['finish', ['first', 'later', 'help', 'shown'], ['Rätt direkt', 'Rätt till slut', 'Med hjälp', 'Visad']])
    await p.click('.bm-rev[data-how="shown"] summary')
    t.check('the wrong answer is told', await p.text('.bm-rev[data-how="shown"] .bm-rev-yours'), f'Du svarade {a + 3}.' if a + 3 < 1000 else f'Du svarade {(a + 3) // 1000} {(a + 3) % 1000:03}.')
    t.check('what is tricky is noted', sorted(s['store']['tricky']), ['br-hel', 'br-kvar'] if s['finish']['screens'][1]['tid'] != 'br-del' else ['br-del', 'br-hel', 'br-kvar'])


async def mixed(t):
    """Which model fits; practice of one kind; what was missed."""
    p = await t.page()
    await p.load(seed=3)
    await press(p, '.bm-node[data-id="mix-1"]')
    s = await press(p, '#bm-go')
    pl = s['play']
    t.check('which model fits: four of them, the right one among them', [pl['step'], len(set(pl['choices'])), pl['type'] in pl['choices']], ['choose', 4, True])
    t.check('they stand beside the problem', await p.ev("((a, b) => b.left >= a.right && b.top < a.bottom)(...['.bm-task', '.bm-choices'].map(s => document.querySelector(s).getBoundingClientRect()))"))
    await p.click('#bm-cheat')
    t.check('the cheat sheet does not tell which: all nine kinds', [await p.count('#bm-cheatbox .bm-cheat-all li'), await p.count('#bm-cheatbox .bm-sheet-model')], [9, 0])
    await close(p)
    wrong = [k for k in pl['choices'] if k != pl['type']]
    s = await press(p, f'.bm-choice[data-type="{wrong[0]}"]')
    t.check('one that does not fit: said, and out of the way', [s['feedbackState'], await p.ev(f"document.querySelector('.bm-choice[data-type={wrong[0]}]').disabled")], ['bad', True])
    s = await press(p, f'.bm-choice[data-type="{pl["type"]}"]')
    t.check('the one that fits: why it does', [s['feedbackState'], s['go'], await p.count('.bm-choice:not(:disabled)')], ['good', 'Nästa', 0])
    s = await press(p, '#bm-go')
    await p.click('#bm-cheat')
    kind = await p.ev(f"BM_PROBLEMS.TYPES.find(k => k.id === '{pl['type']}').title")
    t.check('and the cheat sheet has that kind now', [await p.count('#bm-cheatbox .bm-sheet-model'), await p.text('#bm-cheatbox h3')], [1, kind])
    await close(p)
    t.check('the kind is said over the answer', kind in await p.text('.bm-stephelp'))
    s = await walk(p, lambda s: s['view'] == 'finish')
    t.check('the lesson done, with its badge', [s['finish']['first'], s['finish']['items'], 'mixed' in s['store']['badges'], 'run5' in s['store']['badges']], [11, 12, True, True])

    # One kind; every step; harder.
    await p.click('[data-on-click="bm:home"]')
    await p.click('[data-tab="train"]')
    s = await press(p, '.bm-type [data-type="ggr"]')
    t.check('Öva: five of one kind, one after the other never the same', [
        s['run']['kind'], s['run']['count'], {x.split(':')[0] for x in s['run']['screens']}, {x.split(':')[1][:2] for x in s['run']['screens']}, all(a != b for a, b in zip(s['run']['screens'], s['run']['screens'][1:]))],
        ['practice', 5, {'solve'}, {'gg'}, True])
    before = s['store']['types'].get('ggr', {'tries': 0, 'right': 0})
    s = await walk(p, lambda s: s['run']['i'] == 4)      # the last of them: after it nothing puts it right
    for k in (1, 2, 3):
        s = await answer(p, s['play']['answer'] + k)
    missed = [s['play']['tid'], s['play']['seed']]
    s = await walk(p, lambda s: s['view'] == 'finish')
    t.check('one missed: to be practised again, before all else', [await p.text('.bm-finish h2'), await p.text('.bm-finish .bm-btn-go'), s['finish']['missed']], ['Bra tränat!', 'Öva på den du missade', [missed[0]]])
    await p.click('[data-on-click="bm:home"]')
    s = await p.until(lambda s: s['view'] == 'home')
    t.check('Träna: how it went, and the tricky one', [
        await p.ev("""document.querySelector('.bm-type [data-type="ggr"]').closest('.bm-type').querySelector('.bm-type-stat').textContent"""), await p.ev("document.querySelector('.bm-mixcard[data-type=tricky]').disabled"),
        'En sort som du missat förut' in await p.text('.bm-mixcard[data-type="tricky"]')], [f"{before['right'] + 4} av {before['tries'] + 5} rätt direkt", False, True])
    s = await press(p, '.bm-mixcard[data-type="tricky"]')
    t.check('Kluriga uppgifter: that one, with new numbers', [s['run']['type'], [s['play']['tid']], s['play']['seed'] != missed[1]], ['tricky', missed[:1], True])
    await p.click('#bm-cheat')
    t.check('its cheat sheet has all nine: the kind was not said', await p.count('#bm-cheatbox .bm-cheat-all li'), 9)
    await close(p)
    s = await walk(p, lambda s: s['view'] == 'finish')
    t.check('solved: no longer tricky, and a badge', [s['store']['tricky'], [b['id'] for b in s['finish']['badges']]], [{}, ['again']])
    solved = s['finish']['screens'][0]
    t.check('what is next then', await p.text('.bm-finish .bm-btn-go'), 'Fler uppgifter')
    s = await press(p, '.bm-finish .bm-btn-go')
    t.check('Fler uppgifter, with none of them tricky any more: the same kind once more, with new numbers', [s['view'], s['run']['type'], s['play']['tid'], s['play']['seed'] != solved['seed']], ['lesson', 'tricky', solved['tid'], True])
    await walk(p, lambda s: s['view'] == 'finish')
    await p.key('Enter')
    s = await p.until(lambda s: s['view'] == 'lesson', 'Enter does the same')
    # two of them solved, both begun again, and that round left after the first
    two = ['br-hel', 'gg-hur']
    await leave(p)
    await p.keep({**s['store'], 'open': None, 'tricky': {k: '2026-12-21' for k in two}})
    await p.click('[data-tab="train"]')
    await press(p, '.bm-mixcard[data-type="tricky"]')
    await walk(p, lambda s: s['view'] == 'finish')
    s = await press(p, '.bm-finish .bm-btn-go')
    await answer(p, s['play']['answer'])
    await leave(p)
    await p.click('[data-tab="path"]')
    s = await press(p, '[data-on-click="bm:restart"]')
    t.check('and Börja om, on the start page, begins it again', [s['view'], s['run']['type'], s['run']['i'], sorted(x.split(':')[1] for x in s['run']['screens']), s['store']['tricky']], ['lesson', 'tricky', 0, two, {}])
    await leave(p)
    await p.click('[data-tab="train"]')
    await p.click('button[data-seg="way"][data-value="draw"]')
    await p.click('button[data-seg="level"][data-value="3"]')
    s = await press(p, '.bm-type [data-type="ggr"]')
    hard = await p.js("BM_PROBLEMS.templatesOf('ggr', 3)")
    t.check('Rita alla steg, Svårare: every step, of the harder ones', [{x.split(':')[0] for x in s['run']['screens']}, all(x.split(':')[1] in hard for x in s['run']['screens']), len({x for x in s['run']['screens']})], [{'guided'}, True, len(hard)])


async def exam(t):
    """A test: nothing said until it is handed in."""
    p = await t.page()
    await p.load(seed=21)
    await p.click('[data-tab="train"]')
    s = await press(p, '.bm-mixcard[data-type="test"]')
    t.check('a test: six problems, no hint, no steps, no cheat sheet', [s['run']['kind'], s['run']['count'], s['go'], s['alt'], s['hint'], await p.seen('#bm-cheat'), await p.seen('#bm-progress'), await p.count('#bm-testnav .bm-navno')],
            ['test', 6, 'Nästa', None, False, False, False, 6])
    t.check('nor a word on the drawing', [s['play']['board'] is not None, await p.count('[data-on-click="bm:checkSketch"]')], [True, 0])
    right = {}
    done = "[...document.querySelectorAll('#bm-testnav .bm-navno')].map(b => `${b.classList.contains('is-done') ? 'x' : '-'}${b.getAttribute('aria-current') ? '!' : ''}`).join(' ')"
    right[0] = s['play']['answer']
    await p.write('.bm-answer-input', f' {right[0]} st')
    t.check('answered: marked in the row of numbers', await p.ev(done), 'x! - - - - -')
    await p.key('Enter')
    s = await p.until(lambda s: s['run']['i'] == 1, 'Enter goes on to the next')
    t.check('nothing is said of the answer', [s['feedback'], s['feedbackState'], s['alt'], s['store']['solved']], ['', '', 'Förra', 0])
    right[1] = s['play']['answer']
    await p.write('.bm-answer-input', right[1] + 1)
    await press(p, '#bm-go')
    await p.write('.bm-answer-input', 'vet ej')
    s = await p.until(lambda s: s['feedback'])
    t.check('what cannot be read as a number is said to be so', [s['feedback'], await p.ev(done)], ['Det där går inte att läsa som ett tal.', 'x x -! - - -'])
    s = await press(p, '#bm-testnav .bm-navno[data-i="0"]')
    t.check('back at the first: as it was written', [s['run']['i'], await p.ev("document.querySelector('.bm-answer-input').value")], [0, f' {right[0]} st'])
    s = await press(p, '#bm-testnav .bm-navno[data-i="2"]')
    t.check('and at the third', [await p.ev("document.querySelector('.bm-answer-input').value"), s['feedback']], ['vet ej', 'Det där går inte att läsa som ett tal.'])
    for i in (3, 4):
        s = await press(p, f'#bm-testnav .bm-navno[data-i="{i}"]')
        right[i] = s['play']['answer']
        await p.write('.bm-answer-input', right[i])
    seeds = [x['seed'] for x in s['store']['open']['screens']]
    await p.reload()
    s = await p.state()
    t.check('the page opened anew: the same test, the answers there', [[x['seed'] for x in s['store']['open']['screens']], s['run']['i'], await p.ev("document.querySelector('.bm-answer-input').value.replace(/\\s/g, '')"), await p.ev(done)], [seeds, 4, str(right[4]), 'x x - x x! -'])
    await leave(p)
    t.check('left: its card says so', 'Du har börjat på ett prov.' in await p.text('.bm-mixcard[data-type="test"]'))
    s = await press(p, '.bm-mixcard[data-type="test"]')
    t.check('and goes on with it', [s['run']['i'], [x['seed'] for x in s['store']['open']['screens']]], [4, seeds])
    s = await press(p, '#bm-go')
    right[5] = s['play']['answer']
    await p.write('.bm-answer-input', right[5])
    t.check('the last one is to be handed in', (await p.state())['go'], 'Lämna in')
    await p.click('#bm-go')
    await p.when("document.querySelector('#bm-ask').open")
    t.check('asked first, and told what is left', [await p.text('#bm-ask-title'), await p.text('#bm-ask-text')], ['Lämna in provet?', 'En uppgift har inget svar än. Du får veta hur det gick när du har lämnat in.'])
    await p.click('#bm-ask-no')
    await p.when("!document.querySelector('dialog[open]')")
    t.check('Inte än: the test goes on', (await p.state())['view'], 'lesson')
    await p.click('#bm-go')
    await p.click('#bm-ask-yes')
    s = await p.until(lambda s: s['view'] == 'finish')
    t.check('handed in: four of six', [await p.text('.bm-finish h2'), [q['how'] for q in s['finish']['results']], await p.js("[...document.querySelectorAll('.bm-rev-how')].map(e => e.textContent.trim())"), await p.count('.bm-confetti')],
            ['4 av 6 rätt', ['first', 'wrong', 'none', 'first', 'first', 'first'], ['Rätt', 'Fel', 'Inget svar', 'Rätt', 'Rätt', 'Rätt'], 0])
    t.check('counted: four solved, two tricky, a badge', [s['store']['solved'], len(s['store']['tricky']), s['store']['tests'], 'test' in s['store']['badges'], s['store']['open']], [4, 2, [{'day': '2026-12-22', 'right': 4, 'of': 6}], True, None])
    t.check('what to do next', [await p.text('.bm-finish .bm-btn-go'), await p.count('[data-on-click="bm:again"]')], ['Öva på dem du missade', 1])
    await p.click('[data-on-click="bm:again"]')
    s = await p.until(lambda s: s['view'] == 'lesson')
    t.check('Ett nytt prov: with other problems', [s['run']['kind'], s['run']['i'], [x['seed'] for x in s['store']['open']['screens']] == seeds], ['test', 0, False])
    for i in range(6):
        await p.write('.bm-answer-input', (await p.state())['play']['answer'], enter=i < 5)
        if i < 5:
            await p.until(lambda s: s['run']['i'] == i + 1)
    await p.key('Enter')
    await p.when("document.querySelector('#bm-ask').open")
    t.check('all answered: said so', (await p.text('#bm-ask-text')).startswith('Alla uppgifter har ett svar.'))
    await p.click('#bm-ask-yes')
    s = await p.until(lambda s: s['view'] == 'finish')
    t.check('all right', [await p.text('.bm-finish h2'), [b['id'] for b in s['finish']['badges'] if b['id'] == 'allright'], await p.count('.bm-confetti')], ['Alla rätt!', ['allright'], 1])
    await p.click('[data-on-click="bm:home"]')
    t.check('Träna: the last test', 'Senast: 6 av 6 rätt.' in await p.text('.bm-mixcard[data-type="test"]'))
    await p.keep({'tests': [{'day': '2026-12-21', 'right': 4, 'of': 6}, {'day': '2027-03-01', 'right': 1, 'of': 6}]})
    await p.click('[data-tab="train"]')
    t.check('not one with a later day than today, from a clock that was ahead', 'Senast: 4 av 6 rätt.' in await p.text('.bm-mixcard[data-type="test"]'))


async def rita(t):
    """Models of one's own."""
    p = await t.page()
    await p.load()
    await p.click('[data-tab="own"]')
    say = lambda: p.text('.bm-own-say')
    own = lambda: p.until(lambda s: True)
    t.check('Rita: nine kinds to begin from, an empty board, no list', [await p.count('.bm-start'), await p.seen('.bm-own-list'), own_in(await own())['rows']], [9, False, [{'name': '', 'bits': 1, 'x': 0, 'mark': 0, 'names': []}]])
    await p.click('.bm-start[data-type="jmf"]')
    s = await p.until(lambda s: len(own_in(s)['rows']) == 2)
    t.check('begun from a comparison', [[(r['bits'], r['x']) for r in own_in(s)['rows']], await p.seen('.bm-starts')], [[(1, 0), (1, 1)], False])
    await p.click('.bm-board [data-do="undo"]')
    s = await p.until(lambda s: len(own_in(s)['rows']) == 1)
    t.check('Ångra: empty again, and the kinds are back', [await p.seen('.bm-starts'), await p.ev("""document.querySelector('.bm-board [data-do="undo"]').disabled""")], [True, True])
    await p.click('.bm-start[data-type="jmf"]')
    await p.write('#bm-own-title', 'Sidan 45, uppgift 12')
    await p.write('.bm-board .bm-nameinput[data-do="name"][data-row="A"]', 'Ada')
    await p.write('.bm-board .bm-nameinput[data-do="name"][data-row="B"]', 'Bo')
    await p.write('.bm-board .bm-nameinput[data-do="piece"]', 'fler')
    s = await p.until(lambda s: own_in(s)['rows'][1]['names'] == ['fler'])
    t.check('names, in the drawing and in the list', [
        await p.js("[...document.querySelectorAll('.bm-board .bm-model .bm-lab, .bm-board .bm-model .bm-name')].map(e => e.textContent)"), await p.text('.bm-own-card b'), await p.text('.bm-own-list h2')],
        [['Ada', 'Bo', 'fler'], 'Sidan 45, uppgift 12', 'Dina modeller (1)'])

    # The numbers, and what the page says of the model on the way.
    said = []

    async def check():
        await p.click('[data-do="check"]')
        said.append([await p.ev("document.querySelector('.bm-own-say').dataset.state"), await say()])
    await check()
    await p.click('.bm-board [data-do="mode"][data-mode="write"]')
    t.check('Skriv in tal: a place for every number', [await p.count('.bm-board .bm-model .bm-target') >= 4, await p.count('.bm-board .bm-stepbtn')], [True, 0])
    await p.click('.bm-board .bm-model [data-slot="A"]')
    await p.when("document.activeElement.matches('.bm-write .bm-input')")
    t.check('a place is asked about by name', await p.text('.bm-write-q'), 'Vad är hela blocket för Ada?')
    await p.type('hej')
    t.check('no number: said', [await p.text('.bm-write-note'), own_in(await own())['values']], ['Skriv ett tal, eller tryck på frågetecknet.', {}])
    await p.write('.bm-write .bm-input', '1 248,5')
    t.check('a number with a space and a comma', own_in(await own())['values'], {'A': 1248.5})
    await p.type('/')
    t.check('a sign after it: said, and the number stands as it was', [await p.text('.bm-write-note'), own_in(await own())['values']], ['Skriv ett tal, eller tryck på frågetecknet.', {'A': 1248.5}])
    await p.key('Escape')
    await p.when("!document.querySelector('.bm-write')")
    await p.write('#bm-own-title', 'Sidan 46')
    await p.click('.bm-board [data-do="undo"]')
    s = await own()
    t.check('Ångra takes back the number whole, not a digit, and not the title written after it', [own_in(s)['values'], own_in(s)['title']], [{}, 'Sidan 46'])
    await p.write('#bm-own-title', 'Sidan 45, uppgift 12')

    # The same place written in twice is two steps back, and so is a name.
    async def back():
        was = own_in(await own())
        await p.click('.bm-board [data-do="undo"]')
        return own_in(await p.until(lambda s: own_in(s) != was, 'something is taken back'))
    await put_in(p, 'A', 12)
    await p.click('.bm-board .bm-model [data-slot="A"]')
    await p.when("document.activeElement.matches('.bm-write .bm-input')")
    await p.ev('document.activeElement.select()')
    await p.type('15')
    await p.key('Enter')
    s = await p.until(lambda s: own_in(s)['values'] == {'A': 15})
    t.check('Ångra, the same place written in twice: first the one number, then the other', [(await back())['values'], (await back())['values']], [{'A': 12}, {}])
    await p.click('.bm-board [data-do="mode"][data-mode="shape"]')
    for name in ('Eva', 'Ida'):
        await p.write('.bm-board .bm-nameinput[data-do="name"][data-row="A"]', name)
        await p.key('Tab')
    t.check('and a name written twice', [(await back())['rows'][0]['name'], (await back())['rows'][0]['name']], ['Eva', 'Ada'])
    await p.click('.bm-board [data-do="mode"][data-mode="write"]')
    await put_in(p, 'A', 48)
    await check()
    await put_in(p, 'T', '?')
    await check()
    await put_in(p, 'B', 70)
    await put_in(p, 'B.1', 12)
    await check()
    await p.click('.bm-board .bm-model [data-slot="B"]')
    await p.click('.bm-board [data-do="erase"]')
    await p.when("!document.querySelector('.bm-write')")
    await check()
    t.check('what the page says: nothing yet, no question, not enough, a clash, enough', said, [
        ['', 'Skriv in det du vet, och sätt ett frågetecken där det du söker ska stå.'],
        ['', 'Talen går ihop. Var ska frågetecknet stå?'],
        ['bad', 'Modellen räcker inte till för att räkna ut frågetecknet än. Vet du något tal till? Stämmer antalet lika stora bitar?'],
        ['bad', 'Talen går inte ihop i den här modellen. Titta en gång till på 48, 70 och 12.'],
        ['good', 'Modellen räcker! Räkna ut frågetecknet och skriv ditt svar.']])
    t.check('it never says the answer', any('108' in x[1] for x in said), False)
    await p.write('#bm-own-answer', '60', enter=True)
    t.check('an answer that is not the model\'s', [await say(), (await own())['store']['flags']], ['Inte riktigt. Titta var frågetecknet står och räkna en gång till.', {}])
    await p.write('#bm-own-answer', '108')
    await p.click('[data-do="answer"]')
    t.check('the right one, and a badge', [await say(), await p.text('.bm-board .bm-ans')], ['Det stämmer med modellen! Nytt märke: Egen modell.', '108'])

    # Saved and shared: the menu, by keys and by mouse.
    await p.ev("""document.querySelector('.bm-own-acts [data-do="menu"]').focus()""")
    went = []
    for key in ('Enter', 'ArrowDown', 'End', 'ArrowDown', 'Escape'):
        await p.key(key)
        went.append([await p.ev("document.activeElement.textContent.trim()"), await p.seen('#bm-own-menu')])
    t.check('Spara och dela by keys', went, [['Skriv ut', True], ['Spara som bild', True], ['Kopiera länk', True], ['Skriv ut', True], ['Spara och dela …', False]])
    await p.click('[data-do="menu"]')
    await p.click('#bm-own-menu [data-do="print"]')
    await p.when('__said.printed.length === 1')
    out = (await p.said())['printed'][0]
    t.check('Skriv ut: the model with its title and its answer', [out['kind'], out['pictures'], 'Sidan 45, uppgift 12' in out['text'], 'Svar: 108 ✓' in out['text']], ['own', 1, True, True])
    await p.click('[data-do="menu"]')
    await p.click('#bm-own-menu [data-do="picture"]')
    await p.when('__said.saved.length === 1')
    out = json.loads(await p.ev("""(async () => {
      const b = await (await fetch(__said.saved[0][1])).blob(), i = await createImageBitmap(b), c = new OffscreenCanvas(i.width, i.height), g = c.getContext('2d');
      g.drawImage(i, 0, 0);
      const d = g.getImageData(0, 0, i.width, i.height).data, seen = new Set();
      for (let k = 0; k < d.length; k += 4) seen.add(d[k] << 16 | d[k + 1] << 8 | d[k + 2]);
      return JSON.stringify({ type: b.type, w: i.width, corner: [...d.slice(0, 4)], colours: seen.size > 40, blue: seen.has(0xcde1f6), orange: seen.has(0xfdeee2) });
    })()"""))
    t.check('Spara som bild: a picture on white, the blocks in their colours', [(await p.said())['saved'][0][0], out], ['blockmodell-sidan-45-uppgift-12.png', {'type': 'image/png', 'w': 1440, 'corner': [255] * 4, 'colours': True, 'blue': True, 'orange': True}])
    await p.click('[data-do="menu"]')
    await p.click('#bm-own-menu [data-do="link"]')
    await p.when('__said.copied.length === 1')
    link = (await p.said())['copied'][0]
    t.check('Kopiera länk', [link.split('#rita=')[0] == await p.ev("location.href.split('#')[0]"), (await say()).startswith('Länken är kopierad.')], [True, True])
    await p.ev('__said.refuse = true')
    await p.click('[data-do="menu"]')
    await p.click('#bm-own-menu [data-do="link"]')
    await p.when("document.querySelector('#bm-link').open")
    t.check('where copying is refused: the link to copy by hand', [await p.ev("document.querySelector('#bm-link-url').value"), await p.ev("(e => e.selectionEnd - e.selectionStart === e.value.length)(document.querySelector('#bm-link-url'))")], [link, True])
    await close(p)

    # The link at somebody else's.
    # (No day of the test's own here: to set it draws the start anew, and
    # what was said of the link is then no longer there.)
    q = await t.page()
    await q.load('#' + link.split('#')[1], day=None)
    s = await q.state()
    mine = own_in(await p.state())
    t.check('the link opened by another: the model, and a word on it', [s['tab'], own_in(s), await q.text('.bm-own-say'), await q.ev('location.hash')], ['own', mine, 'Här är modellen från länken. Den ligger nu bland dina egna.', '#rita'])
    await q.load('#' + link.split('#')[1])
    t.check('opened twice: there once', await q.count('.bm-own-card'), 1)
    for broken in (link.split('#')[1][:-9], 'rita=hej', 'rita=%3Cb%3E'):
        await q.load('#' + broken, day=None)
        t.check(f'a link that is none (…{broken[-6:]}): said, and nothing taken', [await q.text('.bm-own-say'), await q.count('.bm-own-card'), await q.ev('location.hash')], ['Länken gick inte att läsa. Den kan ha blivit avklippt.', 1, '#rita'])

    # Several of them; blocks added and taken away.
    await p.click('[data-do="new"]')
    s = await p.until(lambda s: len(s['shelf']['list']) == 2)
    t.check('Ny modell: the keyboard is in its name', [await p.focus(), own_in(s)['values'], await p.count('.bm-own-card')], ['bm-own-title', {}, 1])
    await p.click('.bm-start[data-type="brak"]')
    await p.click('.bm-board [data-do="rest"][data-on="1"]')
    s = await p.until(lambda s: own_in(s)['rest'])
    t.check('the rest in a block of its own', [own_in(s)['rest'], await p.count('.bm-board .bm-model .bm-row'), await p.count('.bm-board [data-do="add"]')], [{'name': '', 'bits': 2, 'mark': 0}, 2, 0])
    await p.click('.bm-board [data-do="rest"][data-on="0"]')
    await p.click('.bm-board [data-do="add"]')
    s = await p.until(lambda s: len(own_in(s)['rows']) == 2)
    t.check('Ett block till: the keyboard is in its name', await p.ev("document.activeElement.getAttribute('aria-label')"), 'Namn på block 2')
    await p.click('.bm-board [data-do="drop"][data-row="B"]')
    s = await p.until(lambda s: len(own_in(s)['rows']) == 1)
    await board_to(p, 'A', 'bits', 12)
    t.check('no more than twelve bits, and the keyboard goes to the minus', [await p.ev("""document.querySelector('.bm-board .bm-stepbtn[data-what="bits"][data-d="1"]').disabled"""), await p.ev("document.activeElement.dataset.d")], [True, '-1'])
    await p.click('.bm-own-card:not([aria-current])')
    s = await p.until(lambda s: own_in(s)['title'] == 'Sidan 45, uppgift 12')
    t.check('the first one opened from the list, as it was', [own_in(s), await p.ev("document.querySelector('#bm-own-answer').value")], [mine, '108'])
    await p.click(f'.bm-own-list li[data-id="{s["shelf"]["open"]}"] [data-do="remove"]')
    await p.when("document.querySelector('#bm-ask').open")
    t.check('taking one away is asked about', await p.text('#bm-ask-text'), '”Sidan 45, uppgift 12” tas bort härifrån. Det går inte att ångra.')
    await p.click('#bm-ask-no')
    t.check('Avbryt: it is there', len((await p.state())['shelf']['list']), 2)
    await p.click(f'.bm-own-list li[data-id="{s["shelf"]["open"]}"] [data-do="remove"]')
    await p.click('#bm-ask-yes')
    s = await p.until(lambda s: len(s['shelf']['list']) == 1)
    t.check('Ta bort: gone, and the other one is open', [own_in(s)['rows'][0]['bits'], await p.count('.bm-own-card')], [12, 1])
    await board_to(p, 'A', 'bits', 9)
    await p.write('#bm-own-title', 'Tårtan')
    s = await p.until(lambda s: own_in(s)['title'] == 'Tårtan')
    was = s['shelf']
    await p.reload()
    t.check('all of it is there when the page is opened again, as it was last changed', [(await p.state())['shelf'], own_in(s)['rows'][0]['bits']], [was, 9])


async def resume(t):
    """A lesson left, and gone on with."""
    p = await t.page()
    await p.load(seed=31)
    await press(p, '.bm-node[data-id="jmf-2"]')
    await walk(p, lambda s: s['run']['i'] == 1 and s['play']['step'] == 'place')
    s = await p.state()
    here, first = [s['play']['tid'], s['play']['seed']], [r['how'] for r in s['run']['results']]
    steps = len(s['run']['items'])
    s = await leave(p)
    t.check('left: where to go on, first of all', [await p.text('.bm-next-lead'), await p.text('.bm-next h2'), await p.text('.bm-next p:last-child')], ['Fortsätt där du var', 'Jämförelse: Rita själv', 'Uppgift 2 av 3'])
    t.check('and at the lesson itself', [await p.count('.bm-node.is-going'), await p.text('.bm-node.is-going .bm-node-at')], [1, 'Uppgift 2 av 3'])
    await press(p, '.bm-node[data-id="delhel-1"]')
    await leave(p)
    t.check('another one that is only looked at does not take its place', [await p.text('.bm-next-lead'), await p.text('.bm-next h2')], ['Fortsätt där du var', 'Jämförelse: Rita själv'])
    s = await press(p, '[data-on-click="bm:resume"]')
    t.check('Fortsätt: the same problem, begun again; the first is counted, its half is not', [[s['play']['tid'], s['play']['seed']], s['play']['step'], [r['how'] for r in s['run']['results']], len(s['run']['items']) < steps, all(s['run']['items'])], [here, 'read', first, True, True])
    n = len(s['run']['items'])
    await walk(p, lambda s: s['play']['step'] == 'ask')
    await p.reload()
    s = await p.state()
    t.check('the page opened anew in the middle: the same place', [s['view'], [s['play']['tid'], s['play']['seed']], s['play']['step'], len(s['run']['items']), await p.ev('location.hash')], ['lesson', here, 'read', n, '#jmf-2'])
    await walk(p, lambda s: s['play']['answered'])
    await p.reload()
    s = await p.state()
    t.check('opened anew when a problem had its answer: on to the next', [s['run']['i'], [r['how'] for r in s['run']['results']]], [2, ['first', 'first']])
    await leave(p)
    await p.click('.bm-next [data-on-click="bm:restart"]')
    s = await p.until(lambda s: s['view'] == 'lesson')
    t.check('Börja om: from the first, with new numbers', [s['run']['i'], s['run']['items'], s['run']['results'], s['play']['seed'] == here[1]], [0, [], [], False])
    await leave(p)
    t.check('nothing done in it: no Fortsätt, but the next lesson', await p.text('.bm-next-lead'), 'Nästa lektion')
    await press(p, '.bm-node[data-id="delhel-2"]')
    s = await walk(p, lambda s: s['run']['i'] == 2 and s['play']['answered'])
    await p.reload()
    s = await p.state()
    t.check('opened anew when the last problem had its answer: the end', [s['view'], s['finish']['id'], s['finish']['stars'], s['store']['open']], ['finish', 'delhel-2', 3, None])
    await p.click('[data-on-click="bm:home"]')
    t.check('done: nothing to go on with, and the next lesson after it', [await p.text('.bm-next-lead'), await p.text('.bm-next h2')], ['Nästa lektion', 'Del och helhet: Lös uppgifter'])
    await press(p, '.bm-node[data-id="start-1"]')
    await p.click('#bm-go')
    s = await p.until(lambda s: s['run']['i'] == 1)
    await leave(p)
    t.check('a page on, where there is nothing to answer: Fortsätt', [await p.text('.bm-next-lead'), await p.text('.bm-next p:last-child')], ['Fortsätt där du var', f'Sida 2 av {len(s["run"]["screens"])}'])
    await press(p, '[data-on-click="bm:resume"]')
    await p.click('#bm-alt')
    await p.until(lambda s: s['run']['i'] == 0)
    await leave(p)
    t.check('and back again: nothing to go on with', await p.text('.bm-next-lead'), 'Nästa lektion')
    await press(p, '.bm-node[data-id="start-1"]')
    await p.click('#bm-go')
    await p.until(lambda s: s['run']['i'] == 1)
    await leave(p)
    seed = (await press(p, '.bm-node[data-id="brak-3"]'))['play']['seed']
    await p.when("!!document.querySelector('.bm-sketch .bm-pc')", 'the board is there')     # it is drawn a frame later, and what is under it moves
    await board_to(p, 'A', 'bits', 3)
    await p.reload()
    s = await p.state()
    t.check('one is left, and in another there is only something drawn: that is there when the page is opened anew', [s['run']['id'], s['play']['seed'], own_in(s)['rows'][0]['bits']], ['brak-3', seed, 3])
    await leave(p)

    # What was kept is no longer a run of the page's.
    await p.keep({'lessons': {'start-1': {'stars': 3, 'times': 1}}, 'last': 'start-1', 'open': {'kind': 'practice', 'type': 'mix', 'i': 1, 'screens': [{'k': 'problem', 'mode': 'solve', 'tid': 'borta', 'seed': 5}, {'k': 'problem', 'mode': 'solve', 'tid': 'jm-fler', 'seed': 5}]}})
    t.check('a problem the page no longer has: the run is let go', [(await p.state())['view'], await p.text('.bm-next-lead')], ['home', 'Nästa lektion'])


async def paper(t):
    """What a printer gets."""
    p = await t.page()
    await p.load(seed=41)

    async def printed(label, press_=None):
        pdf = await p.pdf(f'paper-{label}.pdf', press=press_)
        out = await p.js(PAPER)
        odd = ODD.search(out['text'])
        t.check(f'{label}: nothing odd in the words', odd and out['text'][max(0, odd.start() - 20):odd.end() + 20], None)
        return pages_of(pdf), out

    n, out = await printed('the cheat sheet')
    t.check('from the lessons: the cheat sheet, the two sides of a paper', [out['kind'], n, out['models']], ['sheet', 2, 9])
    await p.click('[data-tab="sheet"]')
    n, out = await printed('its button', '#bm-sheet [data-on-click="bm:printSheet"]')
    t.check('Skriv ut on the cheat sheet: the same', [out['kind'], n], ['sheet', 2])
    await p.click('[data-tab="own"]')
    t.check('Rita with nothing drawn: the cheat sheet', (await printed('an empty Rita'))[1]['kind'], 'sheet')
    await p.click('.bm-start[data-type="ggr"]')
    n, out = await printed('a model of one\'s own')
    t.check('Rita: the model', [out['kind'], n, out['models']], ['own', 1, 1])

    await p.click('[data-tab="path"]')
    await press(p, '.bm-node[data-id="jmf-2"]')
    s = await walk(p, lambda s: s['play']['step'] == 'ask')
    n, out = await printed('a problem half done')
    t.check('in a lesson: the problem, the model so far, a line for the answer', [out['kind'], n, out['models'], s['play']['text'].split('.')[0] in out['text'], f'={s["play"]["answer"]}' in out['text'].replace(' ', '')], ['task', 1, 1, True, False])
    s = await walk(p, lambda s: s['play']['answered'])
    n, out = await printed('a problem done')
    t.check('done: the working and the answer too', [n, out['models'], f'={s["play"]["answer"]}' in out['text'].replace(' ', ''), 'Svar:' in out['text']], [1, 1, True, True])
    await leave(p)
    await press(p, '.bm-node[data-id="jmf-3"]')
    n, out = await printed('a problem to answer')
    t.check('to be answered first: squared paper, and no model', [out['kind'], n, out['models'], out['rooms']], ['task', 1, 0, 1])
    await board_to(p, 'A', 'bits', 3)
    n, out = await printed('with a drawing')
    t.check('with a drawing of the pupil\'s: that', [out['models'], out['rooms']], [1, 0])
    await leave(p)

    await p.click('[data-tab="train"]')
    for count, key in ((3, True), (9, True), (6, False)):
        await p.click('[data-on-click="bm:sheet"]')
        await p.click(f'button[data-seg="work-n"][data-value="{count}"]')
        if await p.ev("document.querySelector('#bm-work-key').checked") != key:
            await p.click('#bm-work-key')
        n, out = await printed(f'{count} problems{"" if key else ", no answers"}', '[data-on-click="bm:printWork"]')
        t.check(f'Arbetsblad: {count} problems, three to a page{", and their answers" if key else ""}', [out['kind'], out['rooms'], out['models'], 'facit' in out['text']], ['work', count, count if key else 0, key])
        # the answers on pages of their own, at least four to a page: how long their working is differs
        fewest, most = count // 3 + key, count // 3 + key * -(-count // 4)
        t.check('on so many sheets', n, min(max(n, fewest), most))
    await p.click('[data-on-click="bm:sheet"]')
    await p.ev("(e => { e.value = 'brak'; e.dispatchEvent(new Event('change', { bubbles: true })); })(document.querySelector('#bm-work-type'))")
    await p.click('button[data-seg="work-level"][data-value="3"]')
    await p.click('#bm-work-key')
    n, out = await printed('fractions', '[data-on-click="bm:printWork"]')
    t.check('of one kind: its name on it, and as many as were asked for last', [out['text'].strip().startswith('Bråk'), out['rooms'], out['text'].count('. Bråk')], [True, 6, 6])
    t.check('the dialog is closed', await p.count('dialog[open]'), 0)
    n, out = await printed('afterwards')
    t.check('and afterwards the browser\'s own menu prints what is on screen', out['kind'], 'sheet')

    # Safari lays a page out a quarter wider than its paper and makes it smaller, and puts a head and a foot on it; and the paper can be another.
    for what, how in {'as Safari prints it': {'scale': 1.25}, 'the same, with a head and a foot': {'scale': 1.25, 'paper': (8.27, 10.7)}, 'on US Letter': {'paper': (8.5, 11)}}.items():
        await p.click('[data-tab="sheet"]')
        pdf = await p.pdf(None, press='#bm-sheet [data-on-click="bm:printSheet"]', **how)
        t.check(f'the cheat sheet {what}: two sides', pages_of(pdf), 2)
        await p.click('[data-tab="train"]')
        await p.click('[data-on-click="bm:sheet"]')
        await p.click('button[data-seg="work-n"][data-value="9"]')
        if await p.ev("document.querySelector('#bm-work-key').checked"):
            await p.click('#bm-work-key')
        pdf = await p.pdf(None, press='[data-on-click="bm:printWork"]', **how)
        t.check(f'nine problems {what}: three to a page', pages_of(pdf), 3)

    # On white, in the dark theme too, and nothing of the page.
    await p.ev("document.documentElement.setAttribute('data-theme', 'dark')")
    await p.call('Emulation.setEmulatedMedia', {'media': 'print'})
    await p.size(703, 1032)                            # an A4 paper within its margins, 186 x 273 mm
    high = await p.js("""(() => {
      const out = [];
      for (let seed = 1; seed < 9; seed++) {
        BM_PAPER.work(BM_PROBLEMS.TEMPLATES.map(k => BM_PROBLEMS.make(k.id, seed * 7919, seed % 2 ? null : { name: 'Maximiliana', pron: 'hen' })), { title: 'Blandade uppgifter' });
        for (const e of document.querySelectorAll('.bm-ws-item')) out.push(e.getBoundingClientRect().height + parseFloat(getComputedStyle(e).marginBottom));
      }
      return [out.length, Math.round(3 * Math.max(...out) + document.querySelector('.bm-ws-head').getBoundingClientRect().height + 10)];
    })()""")
    t.check('three problems fit on a paper, whichever they are, with a head and a foot of the browser\'s too', [high[0], high[1] <= 937 or high[1]], [376, True])
    t.check('the paper to draw on has its squares, from edge to edge', await p.js("""(() => {
      const room = document.querySelector('.bm-ws-room').getBoundingClientRect(), line = document.querySelector('.bm-ws-room path'), r = line.getBoundingClientRect();
      return [r.width >= room.width - 2, r.height >= room.height - 2, (line.getAttribute('d').match(/V/g) || []).length > 36, getComputedStyle(line).stroke !== 'none'];
    })()"""), [True] * 4)
    t.check('nothing but the paper, dark on white', await p.js("""(c => [...document.body.children].filter(e => getComputedStyle(e).display !== 'none').map(e => e.id).concat([getComputedStyle(document.body).backgroundColor, c.color]))(getComputedStyle(document.querySelector('#bm-paper')))"""),
            ['bm-paper', 'rgb(255, 255, 255)', 'rgb(22, 27, 34)'])
    await p.size(703, 9000)
    pale, texts = [], 0
    for what in ("BM_PAPER.sheet()", "BM_PAPER.own(BM_OWN.start('rest'))", "(k => BM_PAPER.task(k, { title: 'Hej', model: BM_PROBLEMS.doneModel(k, true), done: true }))(BM_PROBLEMS.make('re-hel', 5, null))",
                 "BM_PAPER.work(BM_PROBLEMS.TYPES.map(k => BM_PROBLEMS.make(BM_PROBLEMS.templatesOf(k.id, 2)[0], 5, null)), { title: 'Blandade uppgifter', key: true })"):
        await p.ev(f'({what}, 1)')
        r = await p.js(f"{CONTRAST}('#bm-paper')")
        texts += r['n']
        pale += r['bad'] + r['unknown']
    t.check('and all that is on it can be read: 4.5 to 1', [texts > 400 or texts, pale], [True, []])


async def settings(t):
    """The name, reading aloud, starting again, and another device."""
    p = await t.page()
    await p.load()
    await p.click('[data-on-click="bm:settings"]')
    await p.write('#bm-set-name', 'lisa')
    await p.click('input[name="bm-pron"][value="hon"]')
    s = await p.until(lambda s: s['store']['settings']['pron'] == 'hon')
    t.check('the name and how to say it are kept', [s['store']['settings']['name'], s['store']['settings']['pron']], ['Lisa', 'hon'])
    shown = []
    for typed in ('Ella123', '  eva  ', '42', 'lisa'):
        await p.write('#bm-set-name', typed)
        await p.key('Tab')
        shown.append([(await p.state())['store']['settings']['name'], await p.ev("document.querySelector('#bm-set-name').value")])
    t.check('the field shows the name as it is kept', shown, [[x, x] for x in ('Ella', 'Eva', '', 'Lisa')])
    await close(p)
    await p.click('[data-tab="train"]')
    texts = []
    for seed in range(1, 9):
        await p.ev(f'BM.test.seed({seed})')
        await press(p, '.bm-type [data-type="delhel"]')
        s = await p.state()
        texts.append(s['play']['text'])
        await leave(p)
    mine = [x for x in texts if 'Lisa' in x]
    t.check('the pupil is in some of the problems, as "hon"', [0 < len(mine) < len(texts), any(re.search(r'\bhan\b|\bhen\b', x) for x in mine)], [True, False])

    # Reading aloud, with a voice the tests hand the page.
    await p.ev("""BM.test.speech({ getVoices: () => [{ lang: 'en-US', name: 'Sam' }, { lang: 'sv-SE', name: 'Alva' }],
      speak: u => { __said.spoken = (__said.spoken || []).concat([[u.text, u.lang]]); window.__u = u; }, cancel() { __said.stopped = (__said.stopped || 0) + 1; }, addEventListener() {} })""")
    await p.ev('BM.test.seed(4)')
    await p.click('[data-tab="path"]')
    await press(p, '.bm-node[data-id="brak-2"]')
    label = "document.querySelector('.bm-speak').getAttribute('aria-label')"
    t.check('with a Swedish voice: a button to read aloud', [await p.seen('.bm-speak'), await p.ev(label)], [True, 'Läs upp uppgiften'])
    await p.click('.bm-speak')
    await p.until(lambda s: s['speaking'])
    spoken = (await p.said())['spoken']
    t.check('read in Swedish, the fractions in words', [len(spoken), spoken[0][1], '/' in spoken[0][0], await p.ev(label)], [1, 'sv-SE', False, 'Sluta läsa'])
    was = (await p.said()).get('stopped', 0)
    await p.click('.bm-speak')
    s = await p.until(lambda s: not s['speaking'])
    t.check('pressed again: it stops', [(await p.said())['stopped'] > was, len((await p.said())['spoken']), await p.ev(label)], [True, 1, 'Läs upp uppgiften'])
    await p.click('.bm-speak')
    await p.until(lambda s: s['speaking'])
    await p.ev('__u.onend()')
    t.check('read to the end: the button is as before', [(await p.state())['speaking'], await p.ev(label)], [False, 'Läs upp uppgiften'])
    await p.click('.bm-speak')
    await p.until(lambda s: s['speaking'])
    await leave(p)
    t.check('leaving the lesson: it stops', (await p.state())['speaking'], False)
    await p.click('[data-on-click="bm:settings"]')
    await p.click('#bm-set-speech')
    await close(p)
    await press(p, '.bm-node[data-id="brak-2"]')
    t.check('switched off: no button', await p.seen('.bm-speak'), False)
    await leave(p)
    await p.click('[data-on-click="bm:settings"]')
    await p.click('#bm-set-speech')
    await p.ev("BM.test.speech({ getVoices: () => [{ lang: 'en-US', name: 'Sam' }], speak() {}, cancel() {}, addEventListener() {} })")
    await p.when("document.querySelector('#bm-speech-note').textContent.startsWith('Den här webbläsaren har ingen svensk röst')")
    await close(p)
    s = await press(p, '.bm-node[data-id="brak-2"]')
    t.check('no Swedish voice: the settings say so, and there is no button though it is asked for', [s['store']['settings']['speech'], await p.count('.bm-speak'), await p.seen('.bm-speak')], [True, 1, False])
    await leave(p)

    # The number keys on the page.
    for pad, there in (('on', True), ('off', False)):
        await p.click('[data-on-click="bm:settings"]')
        await p.click(f'input[name="bm-pad"][value="{pad}"]')
        await close(p)
        await press(p, '.bm-node[data-id="jmf-3"]')
        t.check(f'number keys {"always" if there else "never"}', [(await p.state())['keys'], await p.ev("document.querySelector('.bm-answer-input').inputMode")], [there, 'none' if there else 'numeric'])
        if there:
            for k in ('4', '2', '7', 'erase'):
                await p.click(f'#bm-keys .bm-key[data-key="{k}"]')
            await p.key('ArrowLeft')
            await p.click('#bm-keys .bm-key[data-key="0"]')
            t.check('they write where the caret is, and leave the keyboard there', [await p.ev("document.querySelector('.bm-answer-input').value"), await p.ev("document.activeElement.matches('.bm-answer-input')")], ['402', True])
        await leave(p)

    # Days in a row.
    for day in ('2026-11-24', '2026-11-25'):
        await p.ev(f"BM.test.today('{day}')")
        await press(p, '.bm-node[data-id="start-2"]')
        await walk(p, lambda s: s['view'] == 'finish')
        await p.click('[data-on-click="bm:home"]')
        await p.until(lambda s: s['view'] == 'home')
    row = "document.querySelector('#bm-stat-streak b').textContent"
    rows = [await p.ev(row)]
    for day in ('2026-11-26', '2026-11-27'):
        await p.ev(f"BM.test.today('{day}')")
        rows.append(await p.ev(row))
    t.check('two days in a row, still so the day after, and over the day after that', rows, ['2', '2', '0'])

    # To another device, and there.
    await p.click('[data-on-click="bm:settings"]')
    await p.click('[data-on-click="bm:move"]')
    link = await p.ev("document.querySelector('#bm-link-url').value")
    await p.click('[data-on-click="bm:copyLink"]')
    await p.when('__said.copied.length === 1')
    await p.click('#bm-link-share')
    await p.when('__said.shared.length === 1')
    said = await p.said()
    t.check('Flytta till en annan enhet: a link, copied or sent', [said['copied'], said['shared'][0]['url'], await p.text('#bm-link-say'), 'Lisa' in link], [[link], link, 'Länken är kopierad.', False])
    await close(p)
    q = await t.page()
    await q.load()
    await press(q, '.bm-node[data-id="start-2"]')
    await walk(q, lambda s: s['view'] == 'finish')
    there = (await q.state())['store']
    await q.load('#' + link.split('#')[1])
    await q.when("document.querySelector('#bm-ask').open")
    t.check('opened there: asked first, and told what is in it', [await q.text('#bm-ask-title'), 'I länken finns 1 klar lektion, 0 lösta uppgifter och 3 märken.' in await q.text('#bm-ask-text'), await q.ev('location.hash')], ['Hämta det du gjort på en annan enhet?', True, ''])
    await q.click('#bm-ask-no')
    t.check('Avbryt: nothing is taken', (await q.state())['store'], there)
    await q.load('#' + link.split('#')[1])
    await q.click('#bm-ask-yes')
    s = await q.until(lambda s: len(s['store']['days']) == 3, 'the days of both')
    t.check('Hämta: put together with what was there', [sorted(s['store']['days']), s['store']['lessons'], s['store']['settings']['name']], [['2026-11-24', '2026-11-25', '2026-12-22'], {'start-2': {'stars': 3, 'times': 2}}, ''])
    was = s['store']
    await q.load('#' + link.split('#')[1])
    await q.click('#bm-ask-yes')
    await q.when("!document.querySelector('dialog[open]')")
    t.check('the same link once more: nothing is added', (await q.state())['store'], was)
    await q.load('#flytta=hej')
    await q.when("document.querySelector('#bm-ask').open")
    t.check('a link that is none: said, with one button', [await q.text('#bm-ask-title'), await q.seen('#bm-ask-no'), await q.text('#bm-ask-yes')], ['Länken gick inte att läsa', False, 'Stäng'])
    await q.click('#bm-ask-yes')
    t.check('and nothing is taken', (await q.state())['store'], was)

    # From the beginning.
    await p.click('[data-on-click="bm:settings"]')
    await p.click('[data-on-click="bm:reset"]')
    await p.click('#bm-ask-no')
    t.check('Börja om från början is asked about', len((await p.state())['store']['lessons']), 1)
    await p.click('[data-on-click="bm:reset"]')
    await p.click('#bm-ask-yes')
    s = await p.until(lambda s: not s['store']['lessons'])
    t.check('then all is gone but the name and the settings', [s['store']['badges'], s['store']['days'], s['store']['settings']['name'], s['store']['settings']['pad'], await p.seen('.bm-next.is-welcome'), await p.count('dialog[open]')], [{}, {}, 'Lisa', 'off', True, 0])


async def progress(t):
    """Så går det: the days, the kinds, the tests, the badges."""
    p = await t.page()
    await p.load()
    await p.click('#bm-stat-stars')
    t.check('nothing done yet: said what will be there', [await p.text('.bm-cal-line'), await p.count('.bm-meters li'), 'när du har löst några uppgifter' in await p.text('#bm-badge-body')], ['Här fylls de dagar i som du övar.', 0, True])
    await p.keep({'solved': 1, 'lessons': {'start-1': {'stars': 1, 'times': 1}}})
    await p.click('#bm-stat-stars')
    t.check('one of each is "1 stjärna" and "1 löst uppgift"', (await p.js("[...document.querySelectorAll('#bm-badge-body .bm-tile')].map(e => e.textContent)"))[1:], ['1stjärna', '1löst uppgift'])
    await p.keep({
        'solved': 23, 'days': {'2026-12-22': 12, '2026-12-21': 5, '2026-12-20': 1, '2026-12-01': 0, '2026-11-02': 4}, 'streak': {'count': 3, 'last': '2026-12-22', 'best': 5},
        'lessons': {'start-1': {'stars': 3, 'times': 1}, 'jmf-1': {'stars': 2, 'times': 1}}, 'types': {'ggr': {'tries': 10, 'right': 9}, 'brak': {'tries': 5, 'right': 2}},
        'badges': {'first': '2025-12-01', 'three': '2026-12-20'}, 'tricky': {'br-hel': '2026-12-20', 'br-del': '2026-12-21'}, 'tests': [{'day': '2025-12-20', 'right': 4, 'of': 6}, {'day': '2026-12-21', 'right': 6, 'of': 6}],
        'last': 'jmf-1'})
    t.check('the numbers at the top', await p.js("['streak', 'stars', 'solved'].map(k => document.querySelector(`#bm-stat-${k}`).getAttribute('aria-label'))"), ['3 dagar i rad', '5 stjärnor', '23 lösta uppgifter'])
    t.check('what was missed can be practised from the start', await p.text('.bm-next [data-type="tricky"]'), 'Kluriga uppgifter (2)')
    await p.click('#bm-stat-streak')
    t.check('days in a row, and the most there have been', await p.js("[...document.querySelectorAll('#bm-badge-body .bm-tile')].map(e => e.textContent)"), ['3dagar i rad (bästa: 5)', '5stjärnor', '23lösta uppgifter'])
    t.check('five weeks of days: the more solved, the stronger', await p.js(
        "[document.querySelectorAll('.bm-cal td').length, document.querySelectorAll('.bm-cal td.is-later').length, ...[...document.querySelectorAll('.bm-cal td.is-on')].map(e => `${e.dataset.day} ${e.className}`)]"),
        [35, 5, '2026-12-01 is-on is-1', '2026-12-20 is-on is-1', '2026-12-21 is-on is-2', '2026-12-22 is-on is-3'])
    said = [await p.text('.bm-cal-line')]
    for day in ('2026-12-21', '2026-12-19', '2026-12-01'):
        await p.click(f'.bm-cal td[data-day="{day}"]')
        said.append(await p.text('.bm-cal-line'))
    t.check('a day pressed is told of', said, ['Du har övat 4 av de senaste 30 dagarna.', 'Måndag 21 december: 5 lösta uppgifter.', 'Lördag 19 december: ingen övning.', 'Tisdag 1 december: övat.'])
    q = await t.page(390, 664, touch=True)
    await q.load()
    await q.keep({'solved': 5, 'days': {'2026-12-21': 5}, 'lessons': {'start-1': {'stars': 3, 'times': 1}}})
    await q.tap('#bm-stat-streak')
    await q.ev("document.querySelector('.bm-cal').addEventListener('click', () => { window.__tapped = true; })")
    await q.tap('.bm-cal td[data-day="2026-12-21"]')
    await q.when('window.__tapped')                    # said already as the finger came down; the lifting takes it away
    t.check('and one tapped with a finger, once the finger is lifted', await q.text('.bm-cal-line'), 'Måndag 21 december: 5 lösta uppgifter.')
    t.check('the kinds, and the tests with the last one first', await p.js("[...document.querySelectorAll('.bm-meters li')].map(e => [e.querySelector('.bm-meter-name').textContent, e.querySelector('.bm-meter-n').textContent, e.querySelector('i').style.width, !!e.querySelector('button')])"),
            [['Gånger så många', '9 av 10', '90%', False], ['Bråk', '2 av 5', '40%', True], ['21 december', '6 av 6', '100%', False], ['20 december 2025', '4 av 6', '67%', False]])
    s = await p.state()
    got = len(s['store']['badges'])
    t.check('every badge, those earned with their day', [await p.count('.bm-badgegrid .bm-badge'), await p.count('.bm-badgegrid .is-got'), await p.js("[...document.querySelectorAll('.bm-badgegrid .is-got small')].map(e => e.textContent)"), f'Märken ({got} av 19)' in await p.text('#bm-badge-body')],
            [19, 2, ['Den 1 december 2025', 'Den 20 december'], True])
    await p.click('.bm-meters [data-row="brak"] button')
    s = await p.until(lambda s: s['view'] == 'lesson')
    t.check('Öva mer: practice of that kind, the dialog closed', [s['run']['type'], await p.count('dialog[open]')], ['brak', 0])
    await leave(p)
    await p.click('[data-tab="train"]')
    t.check('Träna: the weak one is pointed out', await p.js("[...document.querySelectorAll('.bm-type.is-weak')].map(e => e.querySelector('.bm-type-stat').textContent)"), ['2 av 5 rätt direkt. Öva mer på den!'])
    await p.click('[data-tab="path"]')
    await p.keep({'lessons': {k: {'stars': 1, 'times': 1} for k in await p.js('BM_PROBLEMS.LESSONS.map(l => l.id)')}, 'last': 'jmf-1'})
    t.check('every lesson done: practice is next', [await p.text('.bm-next h2'), (await p.state())['next'], await p.count('.bm-node[data-state="done"]') == await p.count('.bm-node')], ['Du har klarat alla lektioner!', None, True])
    await p.keep('hej')
    t.check('what is kept is not a store: a new one', [(await p.state())['store']['lessons'], await p.seen('.bm-next.is-welcome')], [{}, True])


WIDE = "document.documentElement.scrollWidth > innerWidth || (c => c.scrollWidth > c.clientWidth)(document.querySelector('.bm-content'))"
SMALL = "[...document.querySelectorAll('input, select, textarea')].filter(e => e.getClientRects().length && !['radio', 'checkbox'].includes(e.type) && parseFloat(getComputedStyle(e).fontSize) < 16).map(e => e.id || e.className)"
# Those of a selector's elements that are not all to be seen over the footer.
UNSEEN = """(sel => { const top = document.querySelector('.bm-content').getBoundingClientRect().top, end = document.querySelector('#bm-foot').getBoundingClientRect().top;
  return [...document.querySelectorAll(sel)].filter(e => { const r = e.getBoundingClientRect(); return r.top < top - 1 || r.bottom > end + 1 || r.left < 0 || r.right > innerWidth; }).length; })"""


# The room between what there is to press and the footer, and from the top to the problem.
ROOM = """((c, f, w, a) => [Math.round(f.top - w.bottom), Math.round(a.top - c.top)])(...['.bm-content', '#bm-foot', '.bm-work', '.bm-task'].map(s => document.querySelector(s).getBoundingClientRect()))"""
# The model is drawn as wide as there is room for: anew, once a phone was turned.
DRAWN = """(() => {
  const s = document.querySelector('#bm-screen .bm-model').getBoundingClientRect(), g = document.querySelector('.bm-right > .bm-stage');
  return s.right <= innerWidth && s.width > g.clientWidth - 40 && s.width <= g.clientWidth;
})()"""
# A round of mixed problems as it is kept, but for its problems.
MIX = {'kind': 'practice', 'type': 'mix', 'level': 1, 'way': 'solve', 'day': '2026-12-22', 'i': 0, 'items': [], 'results': [], 'answers': {}, 'sketches': {}}


async def phone(t):
    """A phone, upright and on its side."""
    p = await t.page(390, 664, touch=True)
    await p.load(seed=6)
    t.check("no header of the site's, but the page's own bar", await p.js("[getComputedStyle(document.querySelector('body > header')).display, getComputedStyle(document.querySelector('.bm-brand')).display]"), ['none', 'flex'])
    wide, small = [], []
    for tab in ('path', 'train', 'own', 'sheet'):
        await p.tap(f'[data-tab="{tab}"]')
        await p.when(f"BM.inspect().tab === '{tab}'")
        if await p.ev(WIDE):
            wide.append(tab)
        small += await p.js(SMALL)
    t.check('no tab is wider than the screen', wide, [])
    await p.tap('[data-tab="path"]')
    await p.tap('.bm-node[data-id="brak-2"]')
    s = await p.until(lambda s: s['view'] == 'lesson')
    foot, padded, fields = [], [], []
    while s['run']['i'] == 0:
        at = f"{s['play']['step']} {s['play']['sub']}"
        if await p.ev(WIDE):
            wide.append(at)
        small += await p.js(SMALL)
        foot.append(await p.ev("(r => Math.abs(r.bottom - innerHeight) < 1.5)(document.querySelector('#bm-foot').getBoundingClientRect())"))
        if s['play']['step'] == 'build' and await p.count('#bm-screen .bm-stepbtn'):
            t.check('step 3: plus and minus big enough for a finger, all of them in sight', [await p.ev("[...document.querySelectorAll('#bm-screen .bm-stepbtn')].every(b => b.getBoundingClientRect().width >= 40 && b.getBoundingClientRect().height >= 40)"), await p.ev(f"{UNSEEN}('#bm-screen .bm-stepbtn')")], [True, 0])
        if not s['play']['answered'] and s['play']['step'] in ('calc', 'answer') and s['go'] == 'Kolla':
            padded.append(s['keys'])
            fields.append(await p.ev(f"{UNSEEN}('#bm-screen input.bm-input')"))
        elif not s['play']['answered']:
            padded.append(not s['keys'])
        was = mark(s)
        await step_right(p)
        s = await p.until(lambda s: mark(s) != was)
    t.check('no step is wider than the screen', wide, [])
    t.check('the buttons are at the bottom of the screen all the way', all(foot))
    t.check('number keys where a number is to be written, and nowhere else', all(padded))
    t.check('the field is in sight over them', fields, [0] * len(fields))

    # The number keys, and the board that takes their place.
    await leave(p)
    await p.tap('.bm-node[data-id="jmf-3"]')
    s = await p.until(lambda s: s['view'] == 'lesson')
    a = str(s['play']['answer'])
    t.check('the board waits behind a button', [s['play']['board'], await p.text('.bm-sketch-open'), s['keys']], [None, 'Rita modellen här', True])
    for k in a[0] + '9' + a[1:]:
        await p.tap(f'#bm-keys .bm-key[data-key="{k}"]')
    await p.ev("(f => { f.focus(); f.setSelectionRange(2, 2); })(document.querySelector('.bm-answer-input'))")
    await p.tap('#bm-keys .bm-key[data-key="erase"]')
    t.check('digits, and one taken out', [await p.ev("document.querySelector('.bm-answer-input').value"), await p.ev("document.querySelector('.bm-answer-input').inputMode")], [a, 'none'])
    t.check('keys big enough for a finger', await p.ev("[...document.querySelectorAll('#bm-keys .bm-key')].every(b => b.getBoundingClientRect().width >= 40 && b.getBoundingClientRect().height >= 36)"))
    await p.tap('.bm-sketch-open')
    s = await p.until(lambda s: s['play']['board'])
    t.check('opened, it has the number keys out of its way, the keyboard in it, and its first block in sight', [s['keys'], await p.ev("document.activeElement.closest('.bm-board') !== null"), await p.ev(f"{UNSEEN}('.bm-board .bm-stage, .bm-board .bm-shape')")], [False, True, 0])
    await p.tap('.bm-board .bm-stepbtn[data-row="A"][data-what="bits"][data-d="1"]')
    s = await p.until(lambda s: s['play']['board'] and s['play']['board']['own']['rows'][0]['bits'] == 2)
    t.check('nothing is wider for it, and the keys stay away', [await p.ev(WIDE), s['keys']], [False, False])
    small += await p.js(SMALL)
    await p.tap('.bm-answer-input')
    s = await p.until(lambda s: s['keys'], 'and are back at the answer')
    t.check('the answer is as it was', await p.ev("document.querySelector('.bm-answer-input').value"), a)
    await p.tap('#bm-go')
    s = await p.until(lambda s: s['play']['answered'])
    t.check('right the first time', s['run']['results'][0]['how'], 'first')
    for _ in range(3):
        await p.tap('#bm-go')
        s = await p.until(lambda s: not s['play']['answered'])
        await answer(p, s['play']['answer'])
    await p.tap('#bm-go')
    await p.until(lambda s: s['view'] == 'finish')
    t.check('the end: nothing wider, its buttons in sight', [await p.ev(WIDE), await p.ev("[...document.querySelectorAll('.bm-finish-btns button')].every(b => b.getBoundingClientRect().bottom <= innerHeight)")], [False, True])

    # Dialogs.
    await p.tap('[data-on-click="bm:home"]')
    for sel, d in (('[data-on-click="bm:help"]', 'bm-help'), ('[data-on-click="bm:settings"]', 'bm-settings'), ('#bm-stat-stars', 'bm-badges')):
        await p.tap(sel)
        await p.when(f"document.querySelector('#{d}').open")
        small += await p.js(SMALL)
        if await p.ev(f"(d => d.scrollWidth > d.clientWidth || d.getBoundingClientRect().right > innerWidth)(document.querySelector('#{d}'))"):
            wide.append(d)
        await close(p)
    t.check('no dialog is wider than the screen', wide, [])
    t.check('no field is under 16 px, which makes an iPhone zoom', small, [])

    # Many bits: the names go above the blocks, and plus and minus stay where the finger is.
    above = lambda sel: q.ev(f"(l => l.length > 1 && l.every(e => e.getBoundingClientRect().bottom <= e.parentElement.querySelector('.bm-outline').getBoundingClientRect().top + 2))([...document.querySelectorAll('{sel} .bm-lab')])")
    high = lambda sel: q.ev(f"document.querySelector('{sel}').getAttribute('height')")
    q = await t.page(390, 664, touch=True)
    await q.load()
    await q.keep({'open': dict(MIX, screens=[{'k': 'problem', 'mode': 'guided', 'tid': 'li-mer', 'seed': 209458, 'own': None}])})
    await q.ev("location.hash = '#ova-blandat'")
    await q.until(lambda s: s['view'] == 'lesson')
    s = await walk(q, lambda s: s['play']['step'] == 'build')
    highs, want = [await high('#bm-screen .bm-model')], s['play']['build'][0]['rows']
    for k in want:
        for n in range(2, want[k]['bits'] + 1):
            await q.tap(f'#bm-screen .bm-stepbtn[data-row="{k}"][data-kind="bits"][data-d="1"]')
            await q.until(lambda s: s['play']['shape'][k]['bits'] == n)
            highs.append(await high('#bm-screen .bm-model'))
    t.check('five bits and ten: the names above, and the drawing as high from the first bit to the last', [await above('#bm-screen .bm-model'), len(highs), len(set(highs))], [True, 14, 1])
    await walk(q, lambda s: s['play']['step'] == 'place')
    t.check('above when the numbers are written in too', await above('#bm-screen .bm-model'))
    await leave(q)
    await q.tap('[data-tab="own"]')
    await q.tap('.bm-start[data-type="ggr"]')
    named = lambda k, name: q.write(f'.bm-board .bm-nameinput[data-do="name"][data-row="{k}"]', name)
    await named('B', 'Ella')
    await named('A', 'Mormor och Nils')
    await q.tap('.bm-board [data-do="mode"][data-mode="write"]')
    await q.when("!!document.querySelector('.bm-board .bm-target')")
    t.check('the board: a name too long to stand beside the blocks is above them, all of it', [await above('.bm-board .bm-model'), await q.text('.bm-board .bm-lab')], [True, 'Mormor och Nils'])
    await q.tap('.bm-board [data-do="mode"][data-mode="shape"]')
    await named('A', 'Moa')
    was = await high('.bm-board .bm-model')
    await board_to(q, 'B', 'bits', 12)
    t.check('the board: as high with twelve bits as with three', [await high('.bm-board .bm-model') == was, await above('.bm-board .bm-model')], [True, False])
    await q.tap('.bm-board [data-do="mode"][data-mode="write"]')
    await q.when("!!document.querySelector('.bm-board .bm-target')")
    t.check('and the names above once numbers are to be written', await above('.bm-board .bm-model'))

    # What there is to press is in sight as each step begins, and the problem with it.
    async def reach(w, h, *modes):
        r = await t.page(w, h, touch=True)
        await r.load(seed=5)
        await r.still()
        tids = await r.js('BM_PROBLEMS.TEMPLATES.map(k => k.id)')
        for mode in modes:
            got = [await robot(r, mode, some, 0, 1, reach=True) for some in ((tids[::2], tids[1::2]) if mode == 'guided' else (tids[::6],))]
            t.check(f'{w} by {h}, {mode}: as each of {sum(g["begun"] for g in got)} steps begins, what there is to press in it is in sight', [[g['view'], g['faults']] for g in got], [['finish', []]] * len(got))

        # The eight steps to put in order: the cards are there from the start, and the next place.
        await r.ev("location.hash = '#start-2'")
        await r.until(lambda s: s['view'] == 'lesson')
        while not await r.count('.bm-order-card'):
            i = (await r.state())['run']['i']
            await r.tap('#bm-go')
            await r.until(lambda s: s['run']['i'] > i)
        # In whatever order they come: the least room under them, counting what the bar over them can give.
        least = await r.ev("""(() => {
          const pool = document.querySelector('.bm-order-pool'), top = s => document.querySelector(s).getBoundingClientRect().top;
          let x = 7, least = 999;
          const rnd = n => { x = (Math.imul(x, 1103515245) + 12345) >>> 0; return (x >>> 8) % n; };
          for (let k = 0; k < 200; k++) {
            const l = [...pool.children];
            for (let i = l.length - 1; i > 0; i--) { const j = rnd(i + 1); [l[i], l[j]] = [l[j], l[i]]; }
            pool.append(...l);
            least = Math.min(least, top('#bm-foot') - pool.getBoundingClientRect().bottom + top('.bm-order > h2') - top('.bm-content') - 6);
          }
          return least;
        })()""")
        t.check(f'{w} by {h}: room for the cards in any order', least >= 0)
        places = "[...document.querySelectorAll('.bm-order-slot')].filter(e => e.getClientRects().length).map(e => e.textContent.trim())"
        seen = [[await r.count('.bm-order-card'), await r.ev(f"{UNSEEN}('.bm-order-card, .bm-order-slot:not(.is-done)')"), await r.js(places)]]
        for n in (1, 2):
            await r.tap(f'.bm-order-card[data-n="{n}"]')
            await r.when(f"document.querySelectorAll('.bm-order-slot.is-done').length === {n}")
            seen.append([await r.count('.bm-order-card'), await r.ev(f"{UNSEEN}('.bm-order-card')"), await r.js(places)])
        one, two = '1Läs hela uppgiften.', '2Bestäm vem eller vad uppgiften handlar om.'
        t.check(f'{w} by {h}: the eight steps to put in order are all in sight, the next place with them', seen, [[8, 0, ['1']], [7, 0, [one, '2']], [6, 0, [one, two, '3']]])

    # A drawing that is not right: the footer has more to say, in the way of plus and minus.
    # They are brought up, 6 px over it, or as far as leaves the problem's text in sight.
    async def wrong(tid, w=390, h=664):
        r = await t.page(w, h, touch=True)
        await r.load()
        await r.still()
        await r.keep({'open': dict(MIX, screens=[{'k': 'problem', 'mode': 'guided', 'tid': tid, 'seed': 7, 'own': None}])})
        await r.ev("location.hash = '#ova-blandat'")
        await r.until(lambda s: s['view'] == 'lesson')
        await walk(r, lambda s: s['play']['step'] == 'build')
        first = await r.ev(f"{UNSEEN}('#bm-screen .bm-stepbtn')")
        await r.tap('#bm-go')
        await r.until(lambda s: s['feedback'])
        await r.ev("document.querySelector('.bm-content').scrollTop = 0")
        await r.tap('#bm-hint')
        await r.until(lambda s: s['feedback'] and s['feedbackState'] == '')
        return r, first, await r.js(ROOM)

    async def both():
        (r, _, two), (q3, _, three), (_, low, _) = await asyncio.gather(wrong('fo-ger'), wrong('gg-tre'), wrong('fo-ger', 375, 553))
        t.check('a low phone: all of plus and minus in sight for two blocks', low, 0)
        t.check('two blocks: 6 px over the footer, plus and minus all in sight', [two[0], two[1] >= 6, await r.ev(f"{UNSEEN}('#bm-screen .bm-stepbtn')")], [6, True, 0])
        t.check('three, and a longer problem: up until the text is at the top, and no further', [three[0] < 6, three[1]], [True, 6])
        await q3.size(844, 390, touch=True)
        await t.comes('turned on its side: plus and minus all in sight', q3, f"{UNSEEN}('#bm-screen .bm-stepbtn') === 0")
        await q3.when(DRAWN)                              # nobody turns a phone back within a frame
        await q3.size(390, 664, touch=True)
        await t.comes('and upright again: up as far as before', q3, f'{ROOM}[1] === 6')
        t.check('what they count is said once, and to a screen reader over each block', await r.js("[...document.querySelectorAll('#bm-screen .bm-shape')].map(e => [e.getAttribute('role'), e.getAttribute('aria-label'), e.querySelector('.bm-stepper-label').offsetWidth > 1])"), [['group', 'Moa', True], ['group', 'Albin', False]])
    await asyncio.gather(reach(390, 664, 'guided', 'mixed'), reach(844, 390, 'guided', 'mixed'), reach(667, 331, 'mixed'), both())

    # On its side.
    await p.size(844, 390, touch=True)
    await p.tap('.bm-node[data-id="jmf-2"]')
    await p.until(lambda s: s['view'] == 'lesson')
    await walk(p, lambda s: s['play']['step'] == 'build')
    t.check('on its side: plus and minus all in sight', [await p.count('#bm-screen .bm-stepbtn'), await p.ev(f"{UNSEEN}('#bm-screen .bm-stepbtn')")], [8, 0])
    await walk(p, lambda s: s['play']['step'] == 'place')
    t.check('the model beside the problem, nothing wider than the screen', [await p.ev("""(() => {
      const a = document.querySelector('.bm-task').getBoundingClientRect(), b = document.querySelector('.bm-right > .bm-stage').getBoundingClientRect();
      return b.left >= a.right - 1 && b.top < a.bottom;
    })()"""), await p.ev(WIDE)], [True, False])
    await p.size(390, 664, touch=True)
    await t.comes('turned upright: the model is drawn anew, as wide as there is room for', p, DRAWN)


# The contrast of every text in sight with what is behind it, as WCAG 2
# counts it. What is under the bar for its size, and what stands on a picture
# or a gradient, where a colour cannot be told, comes back.
CONTRAST = r"""(only => {
  const g = Object.assign(document.createElement('canvas'), { width: 1, height: 1 }).getContext('2d', { willReadFrequently: true });
  const known = {};
  const rgba = s => known[s] || (known[s] = (() => { g.clearRect(0, 0, 1, 1); g.fillStyle = '#000'; g.fillStyle = s; g.fillRect(0, 0, 1, 1); const d = g.getImageData(0, 0, 1, 1).data; return [d[0], d[1], d[2], d[3] / 255]; })());
  const over = (a, b) => [0, 1, 2].map(i => a[i] * a[3] + b[i] * (1 - a[3])).concat(1);
  const lum = c => { const f = c.slice(0, 3).map(v => { v /= 255; return v <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4; }); return .2126 * f[0] + .7152 * f[1] + .0722 * f[2]; };
  const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + .05) / (y + .05); };
  const root = document.querySelector(only || 'dialog[open]') || document.body;
  const style = document.createElement('style');
  style.textContent = '* { pointer-events: auto !important; transition: none !important; animation: none !important; }';
  document.head.append(style);
  const bad = [], unknown = [], n = { n: 0 };
  // The colours under a point of a drawing, from the text down.
  const under = (el, x, y) => {
    const list = document.elementsFromPoint(x, y), at = list.indexOf(el), out = [];
    for (const e of list.slice(at + 1)) {
      const c = getComputedStyle(e);
      if (e.namespaceURI.endsWith('svg')) { if (/^(rect|path|circle)$/.test(e.tagName) && c.fill !== 'none') { if (c.fill.startsWith('url')) { out.push([...rgba(getComputedStyle(document.querySelector(`#${/#([^"')]+)/.exec(c.fill)[1]} .bm-hatch-bg`)).fill).slice(0, 3), 1]); break; } const f = rgba(c.fill); f[3] && out.push([...f.slice(0, 3), f[3] * parseFloat(c.fillOpacity) * parseFloat(c.opacity)]); } }
      else { const b = rgba(c.backgroundColor); if (b[3]) out.push(b); if (b[3] === 1) break; }
    }
    return out;
  };
  const walk = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  while (walk.nextNode()) {
    const text = walk.currentNode, el = text.parentElement;
    if (!text.data.trim() || !el.getClientRects().length || el.closest('script, style, noscript, option, .bm-sr, header, footer, :disabled') || !only && el.closest('#bm-paper')) continue;
    const c = getComputedStyle(el);
    if (c.visibility === 'hidden') continue;
    const r = document.createRange(); r.selectNodeContents(text);
    const b = r.getClientRects()[0];
    if (!b || !b.width) continue;
    let layers, strong = 1, odd = false;
    const svg = !!el.closest('svg');
    if (svg) layers = under(el, b.left + b.width / 2, b.top + b.height / 2);
    else {
      layers = [];
      for (let e = el; e; e = e.parentElement) {
        const s = getComputedStyle(e), q = rgba(s.backgroundColor);
        if (s.backgroundImage !== 'none') odd = true;
        if (q[3]) layers.push(q);
        if (q[3] === 1) break;
      }
    }
    for (let e = el; e; e = e.parentElement) strong *= parseFloat(getComputedStyle(e).opacity);
    let behind = [255, 255, 255, 1];
    for (const l of layers.reverse()) behind = over(l, behind);
    const f = rgba(svg ? c.fill : c.color);
    const got = ratio(over([f[0], f[1], f[2], f[3] * strong], behind), behind);
    const px = parseFloat(c.fontSize), big = px >= 24 || (px >= 18.66 && Number(c.fontWeight) >= 700);
    const what = `${el.getAttribute('class') || el.tagName} "${text.data.trim().slice(0, 24)}" ${got.toFixed(2)}`;
    n.n++;
    if (odd) unknown.push(what);
    else if (got < (big ? 3 : 4.5)) bad.push(what);
  }
  style.remove();
  return { n: n.n, bad: [...new Set(bad)].slice(0, 20), unknown: [...new Set(unknown)].slice(0, 20) };
})"""


async def nameless(p):
    """What a screen reader would find to press, to write in or to look at,
    and have no name for."""
    r = await p.call('Accessibility.getFullAXTree')
    want = {'button', 'link', 'textbox', 'checkbox', 'radio', 'combobox', 'tab', 'tabpanel', 'dialog', 'menuitem', 'image', 'img', 'progressbar', 'radiogroup', 'tablist', 'menu', 'table'}
    return [n['role']['value'] for n in r['nodes'] if not n.get('ignored') and n.get('role', {}).get('value') in want and not (n.get('name') or {}).get('value')]


# What is wider than its room, or cut, at any size of the text.
TIGHT = """(() => {
  const all = s => [...document.querySelectorAll(s)].filter(e => e.getClientRects().length), out = [], name = e => e.id || (e.textContent || '').trim().slice(0, 20) || e.className;
  for (const e of [document.documentElement, ...all('.bm, .bm-content, .bm-foot, dialog[open] .bm-dialog-body, .bm-field')]) if (e.scrollWidth > e.clientWidth + 1) out.push(`${name(e)} is ${e.scrollWidth - e.clientWidth} px too wide`);
  for (const e of all('#bm button, dialog[open] button, dialog[open] input')) { const r = e.getBoundingClientRect(); if (r.left < -1 || r.right > innerWidth + 1) out.push(`${name(e)} is out of the window`); }
  const text = e => { const g = document.createRange(); g.selectNodeContents(e); return g.getBoundingClientRect(); };
  for (const e of all('#bm-tabs button')) { const r = text(e), b = e.parentElement.getBoundingClientRect(); if (r.right > b.right + 1 || r.left < b.left - 1) out.push(`the tab ${name(e)} is cut`); }
  for (const e of all('.bm-node-title')) { const r = text(e), b = e.closest('li').getBoundingClientRect(); if (r.right > b.right + 1) out.push(`${name(e)} runs over what is beside it`); }
  return out;
})()"""


async def large(t):
    """The browser's own text made larger."""
    async def at(w, h, size, touch):
        p = await t.page(w, h, touch=touch)
        await p.call('Page.setFontSizes', {'fontSizes': {'standard': size, 'fixed': size}})
        await p.still()
        await p.load(seed=71)
        found = [f'the text is {x}' for x in [await p.ev('getComputedStyle(document.documentElement).fontSize')] if x != f'{size}px']

        async def look(where):
            found.extend(f'{where}: {x}' for x in await p.js(TIGHT))
        for tab in ('path', 'train', 'own', 'sheet'):
            await p.click(f'[data-tab="{tab}"]')
            await look(tab)
        for box in ('help', 'settings', 'badges'):
            await p.click(f'.bm [data-on-click="bm:{box}"]')
            await look(box)
            await close(p)
        for lesson in ('#jmf-3', '#jmf-2', '#mix-1', '#ova-blandat'):
            await p.load(lesson, seed=71)
            for _ in range(12):
                await look(f'{lesson} {(await p.state())["play"] and (await p.state())["play"]["step"]}')
                if await p.seen('#bm-hint'):
                    await p.click('#bm-hint')
                    await look(f'{lesson}, a hint')
                s = await p.state()
                if s['view'] != 'lesson' or s['run']['i'] > 1:
                    break
                await step_right(p)
        t.check(f'text of {size} px, {w} px wide: nothing wider than its room, and nothing cut', found, [])
    await asyncio.gather(*[at(*x) for x in ((390, 844, 24, True), (320, 568, 24, True), (1280, 860, 24, False), (1280, 860, 32, False))])


async def broken(t):
    """A part of the page that does not come, and a browser that keeps nothing."""
    p = await t.page()
    up = "typeof BM !== 'undefined' && document.querySelectorAll('.bm-node').length > 20"
    look = """({ said: (e => e.getClientRects().length ? e.textContent.replace(/\\s+/g, ' ').trim() : '')(document.querySelector('#bm-oops')),
      tabs: !!document.querySelector('#bm-tabs').getClientRects().length, lessons: [...document.querySelectorAll('.bm-node')].filter(e => e.getClientRects().length).length > 20 })"""
    await p.load()
    files = [f.split('?')[0].split('/')[-1] for f in await p.js("[...document.querySelectorAll('script[src], link[rel=stylesheet]')].map(e => e.getAttribute('src') || e.getAttribute('href'))")]
    mine = [f for f in files if f.startswith('blockmodellen') and f != 'blockmodellen-family.js']
    t.check('(the page\'s own scripts and style)', len(mine), 12)

    async def without(names, q):
        await q.call('Network.setBlockedURLs', {'urls': [f'*/{f}*' for f in names]})
        await q.call('Page.navigate', {'url': 'about:blank'})
        await q.call('Page.navigate', {'url': URL})
        await q.when(f"document.readyState === 'complete' && !!document.querySelector('#bm-oops') && (!!document.querySelector('#bm-oops').getClientRects().length || {up})")
        out = await q.js(look)
        q.errors.clear()                              # that it did not come is in the console, as it should be
        return out
    PARTS_GONE = {'said': 'En del av sidan kom inte fram. Kontrollera att du har internet och försök igen. Det du har gjort är kvar. Försök igen', 'tabs': False, 'lessons': False}
    WORKS = {'said': '', 'tabs': True, 'lessons': True}
    pages = [p] + [await t.page() for _ in range(3)]

    async def some(q, k):
        return [[f, got] for f in (mine + ['kvot-actions.js', 'kvot.css'])[k::len(pages)] for got in [await without([f], q)] if got != PARTS_GONE]
    odd = await asyncio.gather(*[some(q, k) for k, q in enumerate(pages)])
    t.check('without any one of the files it is made of: that is said, and there are no tabs with nothing under them', sum(odd, []), [])
    t.check('without the site\'s own frame, or the family\'s scripts, it works', [await without(['site.js'], p), await without([f for f in files if f.startswith('family') or f == 'blockmodellen-family.js'], p)], [WORKS, WORKS])

    # Försök igen: everything asked for anew, and there it is.
    await without(['blockmodellen-draw.js'], p)
    await p.call('Network.setBlockedURLs', {'urls': []})
    await p.ev('window.__old = true')
    await p.click('#bm-oops-again')
    await p.when(f"typeof __old === 'undefined' && {up}", 'the page comes up when it is tried again')
    t.check('Försök igen: it is there', await p.js(look), WORKS)

    # A file that came and was empty; one that does not come, and then does.
    q = pages[1]
    await q.call('Network.setBlockedURLs', {'urls': []})
    await q.call('Page.addScriptToEvaluateOnNewDocument', {'source': '(s => { window.setTimeout = (f, ms, ...a) => s(f, ms === 20000 ? 0 : ms, ...a); })(window.setTimeout)'})
    wait = asyncio.Event()

    async def empty(r):
        await q.call('Fetch.fulfillRequest', {'requestId': r['requestId'], 'responseCode': 200, 'responseHeaders': [{'name': 'Content-Type', 'value': 'text/javascript'}], 'body': ''})

    async def late(r):
        await wait.wait()
        await q.call('Fetch.continueRequest', {'requestId': r['requestId']})
    await q.call('Fetch.enable', {'patterns': [{'urlPattern': '*/blockmodellen-game.js*'}]})
    q.held = empty
    t.check('an empty file is as one that did not come', await without([], q), PARTS_GONE)
    q.held = late
    await q.call('Page.navigate', {'url': 'about:blank'})
    nav = asyncio.ensure_future(q.call('Page.navigate', {'url': URL}))
    await q.when("!!document.querySelector('#bm-oops') && !!document.querySelector('#bm-oops').getClientRects().length")
    said = [await q.js(look)]
    wait.set()
    await nav
    await q.when(up)
    said.append(await q.js(look))
    t.check('one that is long in coming: said, until it is there', said, [dict(PARTS_GONE, said='Det tar lång tid att hämta sidan. Vänta lite till, eller försök igen. Det du har gjort är kvar. Försök igen'), WORKS])
    await q.call('Fetch.disable')
    q.errors.clear()

    # Nothing can be kept: turned off, or full. Then there is room again.
    line = 'Det du gör nu kan inte sparas i den här webbläsaren.'
    say = "[...document.querySelectorAll('.bm-unkept')].filter(e => e.getClientRects().length).map(e => e.textContent)"
    for what, js, r in (('turned off', "Object.defineProperty(window, 'localStorage', { get() { throw new DOMException('denied', 'SecurityError'); } })", pages[2]),
                        ('full', "(f => { window.__full = true; Storage.prototype.setItem = function (k, v) { if (window.__full) throw new DOMException('full', 'QuotaExceededError'); f.call(this, k, v); }; })(Storage.prototype.setItem)", pages[3])):
        await r.call('Network.setBlockedURLs', {'urls': []})
        await r.call('Page.addScriptToEvaluateOnNewDocument', {'source': js})
        await r.load('', seed=3)
        await press(r, '.bm-node[data-id="start-2"]')
        await walk(r, lambda s: s['view'] == 'finish')
        said = [await r.js(say)]
        await r.click('[data-on-click="bm:home"]')
        s = await r.until(lambda s: s['view'] == 'home')
        said.append(await r.js(say))
        t.check(f'what is kept {what}: it works, and says at the end and on the start page that it is not kept', [[x[0].startswith(line) if len(x) == 1 else x for x in said], len(s['store']['lessons'])], [[True, True], 1])
    await r.ev('__full = false')
    await r.click('[data-tab="train"]')
    await r.click('button[data-seg="level"][data-value="2"]')
    t.check('room again: it is kept, and no longer said', [await r.js(say), len((await r.js("JSON.parse(localStorage.getItem('blockmodellen.v1'))"))['lessons'])], [[], 1])
    t.check('and where all is well nothing is said of it', await p.js(say), [])


async def looks(t, dark=False):
    """Every view in one theme: the contrast of its text, names for a screen
    reader, one of each id."""
    p = await t.page(1280, 2600)
    await p.load(seed=9)
    await p.ev(f"(localStorage.setItem('kvot-theme', '{'dark' if dark else 'light'}'), 1)")
    await p.keep({'solved': 23, 'days': {'2026-12-22': 12, '2026-12-21': 5, '2026-12-20': 1}, 'streak': {'count': 3, 'last': '2026-12-22', 'best': 3}, 'types': {'ggr': {'tries': 10, 'right': 9}, 'brak': {'tries': 5, 'right': 2}},
                  'lessons': {'start-1': {'stars': 3, 'times': 1}, 'jmf-1': {'stars': 2, 'times': 1}}, 'badges': {'first': '2026-12-01'}, 'tricky': {'br-hel': '2026-12-20'}, 'tests': [{'day': '2026-12-20', 'right': 4, 'of': 6}], 'last': 'jmf-1'})
    theme = 'dark' if dark else 'light'
    t.check('the theme', await p.ev("document.documentElement.getAttribute('data-theme')"), theme)
    await p.ev('BM.test.seed(9)')
    n, bad, unknown, names, ids, held = 0, [], [], [], [], []

    async def look(where):
        nonlocal n
        r = await p.js(f'{CONTRAST}()')
        n += r['n']
        bad.extend(f'{where}: {x}' for x in r['bad'])
        unknown.extend(f'{where}: {x}' for x in r['unknown'])
        names.extend(f'{where}: {x}' for x in await nameless(p))
        ids.extend(f'{where}: {x}' for x in await p.js("(l => [...new Set(l.filter((x, i) => l.indexOf(x) !== i))])([...document.querySelectorAll('[id]')].map(e => e.id))"))
        held.extend(f'{where}: {x}' for x in await p.js("[...document.querySelectorAll('summary')].filter(e => e.querySelector('a[href], button, details, input, label, select, textarea, [tabindex], [contenteditable]')).map(e => e.textContent.trim().slice(0, 40))"))

    await p.call('Accessibility.enable')
    for tab in ('path', 'train', 'sheet', 'own'):
        await p.click(f'[data-tab="{tab}"]')
        await look(tab)
    await p.click('.bm-start[data-type="rest"]')
    await p.click('.bm-board .bm-model [data-slot="A"]')
    await look('rita, a number')
    await put_in(p, 'A', 40)
    await put_in(p, 'R', '?')
    await p.write('#bm-own-answer', 7, enter=True)
    await look('rita, wrong')
    for sel, where in (('[data-on-click="bm:help"]', 'help'), ('[data-on-click="bm:settings"]', 'settings'), ('#bm-stat-stars', 'badges')):
        await p.click(sel)
        await look(where)
        await close(p)
    await p.click('[data-tab="train"]')
    await p.click('[data-on-click="bm:sheet"]')
    await look('worksheets')
    await close(p)
    await p.click('[data-tab="path"]')
    await press(p, '.bm-node[data-id="sumdiff-1"]')
    await look('a card')
    for step in ('who', 'build', 'place', 'calc', 'answer'):
        await walk(p, lambda s: s['play'] and s['play']['mode'] == 'demo' and s['play']['step'] == step)
        await look(f'an example, {step}')
    await leave(p)
    await press(p, '.bm-node[data-id="rest-2"]')
    for step in ('read', 'who', 'build', 'place', 'ask', 'calc'):
        s = await walk(p, lambda s: s['play']['step'] == step)
        await look(f'step {step}')
        if step == 'place':
            wrong = next(k for k in s['play']['slots'] if k != s['play']['facts'][0]['at'])
            await press(p, f'#bm-screen .bm-model [data-slot="{wrong}"]')
            await look('a number in the wrong place')
    await walk(p, lambda s: s['play']['answered'])
    await look('a problem done')
    await p.click('#bm-cheat')
    await look('the cheat sheet in a lesson')
    await close(p)
    await leave(p)
    await press(p, '.bm-node[data-id="brak-3"]')
    s = await answer(p, (await p.state())['play']['answer'] + 1)
    await look('a wrong answer')
    s = await answer(p, s['play']['answer'])
    await p.reload()
    await walk(p, lambda s: s['view'] == 'finish')
    for i in range(await p.count('.bm-rev')):
        await p.click('.bm-rev summary', i)
    await look('the end')
    await p.click('[data-on-click="bm:home"]')
    await p.click('[data-tab="train"]')
    await press(p, '.bm-mixcard[data-type="test"]')
    await p.write('.bm-answer-input', 'hej')
    await look('a test')
    t.check('text by the thousand was looked at', n > 1000, True)
    t.check('every text has the contrast it should: 4.5 to 1, large text 3 to 1', bad, [])
    t.check('and stands on a plain colour', unknown, [])
    t.check('everything to press, write in or look at has a name', names, [])
    t.check('no id twice', ids, [])
    t.check('nothing to press inside the heading of what folds out', held, [])


async def dark(t):
    """The same in the dark theme; and with motion turned down."""
    await looks(t, True)
    p = await t.page()
    await p.call('Emulation.setEmulatedMedia', {'features': [{'name': 'prefers-reduced-motion', 'value': 'reduce'}]})
    await p.load(seed=9)
    moving = "document.getAnimations().filter(a => a instanceof CSSAnimation).map(a => a.animationName)"
    still = [await p.js(moving)]
    await press(p, '.bm-node[data-id="lika-1"]')
    await walk(p, lambda s: s['play'] and s['play']['mode'] == 'fill' and s['play']['step'] == 'place')
    still.append(await p.js(moving))
    await walk(p, lambda s: s['view'] == 'finish')
    still.append(await p.js(moving))
    t.check('less motion asked for: nothing moves of itself', still, [[], [], []])
    await p.call('Emulation.setEmulatedMedia', {'features': []})
    await p.click('[data-on-click="bm:home"]')
    t.check('(and it does otherwise)', len(await p.js(moving)) > 0)


# A pupil who presses at random and then does the right thing, for every kind
# of problem, inside the page: is there always a way on? At every step: is
# anything wider than the screen, are the buttons at the bottom, does the bar
# only go forward, is anything written that no pupil should see?
ROBOT = r"""async o => {
  const P = BM_PROBLEMS, out = { solved: 0, presses: 0, looks: 0, faults: [] };
  let x = o.seed >>> 0;
  const rnd = n => { x = (Math.imul(x, 1103515245) + 12345) >>> 0; return (x >>> 8) % n; };
  const all = s => [...document.querySelectorAll(s)], one = s => document.querySelector(s);
  const hit = e => { out.presses++; e.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, composed: true })); };
  const beat = async () => { for (let i = 0; i < 4; i++) await null; };
  const write = (f, v) => {
    out.presses++; f.focus(); f.value = String(v); f.dispatchEvent(new Event('input', { bubbles: true }));
    f.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
  };
  const at = s => { const p = s.play || {}; return JSON.stringify([s.view, s.run && s.run.i, p.step, p.sub, p.fi, p.ci, (p.found || []).length, p.answered, s.go]); };
  const where = s => `${s.run ? s.run.screens[s.run.i] : ''} ${s.play ? `${s.play.step} (seed ${s.play.seed})` : ''}`;
  const say = (s, what) => { if (out.faults.length < 12) out.faults.push(`${where(s)}: ${what}`); };
  // As a step begins: is what there is to press or to write in it in sight?
  let begun = '';
  out.begun = 0;
  const reach = s => {
    const p = s.play, key = JSON.stringify([s.run.i, p.step, p.sub, p.fi, p.ci]);
    if (p.answered || key === begun || s.go && s.go !== 'Kolla' && p.step !== 'read') return;
    begun = key;
    const sub = p.step === 'build' && p.build[p.sub], model = '#bm-screen .bm-model';
    const sel = p.step === 'build' ? (sub.do === 'shape' ? '#bm-screen .bm-stepbtn' : `${model} [data-piece^="${sub.row}."]`)
      : p.step === 'place' ? `${model} [data-slot="${p.facts[p.fi].at}"]` : p.step === 'ask' ? `${model} [data-slot="${p.ask}"]`
      : p.step === 'who' ? '#bm-text .bm-w' : p.step === 'choose' ? '.bm-choice' : p.step === 'read' ? '#bm-go' : 'input.bm-input';
    const top = one('.bm-content').getBoundingClientRect().top, end = p.step === 'read' ? innerHeight : one('#bm-foot').getBoundingClientRect().top;
    const l = all(sel), gone = l.filter(e => { const r = e.getBoundingClientRect(); return r.top < top - 1 || r.bottom > end + 1; });
    out.begun++;
    if (!l.length || gone.length) say(s, `${gone.length} of ${l.length} to press are out of sight`);
    if (sub && sub.do === 'mark' && l.some(e => e.getBoundingClientRect().height < 40)) say(s, 'pieces too low to press');
  };
  let bar = 0;
  const look = s => {
    out.looks++;
    if (o.reach) reach(s);
    const c = one('.bm-content');
    if (c.scrollWidth > c.clientWidth || document.documentElement.scrollWidth > innerWidth) say(s, `wider than the screen, ${c.scrollWidth} px of ${c.clientWidth}`);
    if (Math.abs(one('#bm-foot').getBoundingClientRect().bottom - innerHeight) > 1.5) say(s, 'the buttons are not at the bottom');
    const odd = /undefined|null|NaN|\[object|\$\{|\*\*/.exec(one('#bm-lesson').textContent);
    if (odd) say(s, `"${odd[0]}" is written`);
    for (const e of all('#bm-screen svg *')) if ([...e.attributes].some(a => /NaN|undefined/.test(a.value))) { say(s, `a ${e.tagName} drawn nowhere`); break; }
    const now = Number(one('#bm-progress').getAttribute('aria-valuenow'));
    if (now < bar) say(s, `the bar went back, ${bar} to ${now}`);
    bar = now;
    if ((s.feedbackState === 'good' || s.feedbackState === 'bad') && !s.feedback) say(s, 'right or wrong, and not a word');
  };
  const anything = () => {
    const l = all('#bm-text .bm-w, #bm-text .bm-num, #bm-screen .bm-model .bm-hit, #bm-screen .bm-stepbtn:not(:disabled), #bm-screen .bm-choice:not(:disabled), #bm-screen .bm-board [data-do="mode"], #bm-screen .bm-board [data-do="undo"]:not(:disabled), #bm-screen [data-on-click="bm:checkSketch"], #bm-hint:not([hidden])');
    if (l.length) hit(l[rnd(l.length)]);
  };
  const right = s => {
    const p = s.play;
    if (p.mode === 'demo' || p.step === 'read' || (s.go && s.go !== 'Kolla')) { hit(one('#bm-go')); return; }
    if (p.step === 'who') { const k = p.whoTokens.find(k => !p.found.includes(k.who)); hit(one(`#bm-text .bm-w[data-s="${k.s}"][data-t="${k.t}"]`)); return; }
    if (p.step === 'build') {
      const sub = p.build[p.sub];
      if (sub.do === 'shape') {
        for (const [k, w] of Object.entries(sub.rows)) for (const [kind, want] of [['bits', w.n || w.bits], ['x', w.n ? 0 : w.x || 0]]) for (let g = 0; g < 14; g++) {
          const have = (BM.inspect().play.shape[k] || { bits: 1, x: 0 })[kind];
          if (have === want) break;
          hit(one(`.bm-stepbtn[data-row="${k}"][data-kind="${kind}"][data-d="${have < want ? 1 : -1}"]`));
        }
      } else for (let g = 0; g < 24; g++) {
        const l = all(`#bm-screen .bm-model [data-piece^="${sub.row}."]`), done = new Set(p.committed.flatMap(id => P.make(p.tid, p.seed, null).groups.filter(q => q.id === id && q.row === sub.row && q.mark).flatMap(q => q.pieces)));
        const n = (BM.inspect().play.marks[sub.row] || []).length;
        if (n === sub.count) break;
        const on = e => (BM.inspect().play.marks[sub.row] || []).includes(Number(e.dataset.piece.split('.')[1]));
        hit(l.find((e, i) => !done.has(i) && on(e) === n > sub.count));
      }
      hit(one('#bm-go'));
      return;
    }
    if (p.step === 'place') { hit(one(`#bm-screen .bm-model [data-slot="${p.facts[p.fi].at}"]`)); return; }
    if (p.step === 'ask') { hit(one(`#bm-screen .bm-model [data-slot="${p.ask}"]`)); return; }
    if (p.step === 'calc') { write(one(`input[data-line="${p.ci}"]`), p.calc[p.ci].v); return; }
    if (p.step === 'choose') { hit(one(`.bm-choice[data-type="${p.type}"]`)); return; }
    write(one('.bm-answer-input'), p.answer);
  };

  const store = BM_GAME.blank();
  store.open = { kind: 'practice', type: 'mix', level: 1, way: 'solve', day: null, i: 0, items: [], results: [], answers: {}, sketches: {},
    screens: o.tids.map((tid, i) => ({ k: 'problem', mode: o.mode, tid, seed: (o.seed * 7919 + i * 104729) % 4294967291 + 1, own: o.own })) };
  localStorage.setItem('blockmodellen.v1', JSON.stringify(store));
  const until = async f => { for (let i = 0; i < 6000 && !f(); i++) await new Promise(g => setTimeout(g, 5)); };
  BM.test.reload();
  await until(() => !(history.state && history.state.bm === 'run'));   // the step back from the run before
  location.hash = '#ova-blandat';
  await until(() => BM.inspect().view === 'lesson');
  for (let i = 0; i < 6000; i++) {
    let s = BM.inspect();
    if (s.view !== 'lesson') break;
    look(s);
    if (o.noise && !s.play.answered) {
      for (let k = rnd(o.noise + 1); k > 0 && BM.inspect().view === 'lesson' && !BM.inspect().play.answered; k--) { anything(); await beat(); look(BM.inspect()); }
      if (s.play.step === 'solve' && !s.play.helped && !rnd(3)) { hit(one('#bm-alt')); await beat(); }
      s = BM.inspect();
      if (s.play.answered) continue;
    }
    const was = at(s);
    right(s);
    await beat();
    const now = BM.inspect();
    if (at(now) === was) { say(s, `no way on: ${now.feedback} [${now.go}]`); break; }
  }
  const s = BM.inspect();
  out.solved = (s.view === 'finish' ? s.finish : s.run || { results: [] }).results.length;
  out.view = s.view;
  return out;
}"""


async def robot(p, mode, tids, noise, seed, own=None, reach=False):
    """These kinds of problems from the first to the last, by the page's own robot."""
    o = json.dumps({'mode': mode, 'tids': tids, 'noise': noise, 'seed': seed, 'own': own, 'reach': reach})
    r = await p.call('Runtime.evaluate', {'expression': f'({ROBOT})({o})', 'returnByValue': True, 'awaitPromise': True}, timeout=300)
    if 'exceptionDetails' in r:
        raise RuntimeError(f"{mode}: {r['exceptionDetails'].get('exception', {}).get('description', '')[:400]}")
    return r['result']['value']


async def every(t):
    """Every kind of problem in every mode, with presses at random."""
    small, large = await t.page(360, 640, touch=True), await t.page()
    await asyncio.gather(small.load(), large.load())
    tids = await small.js('BM_PROBLEMS.TEMPLATES.map(k => k.id)')
    half = [tids[::2], tids[1::2]]

    async def through(p, mode, tids_, noise, seed, own=None):
        r = await robot(p, mode, tids_, noise, seed, own)
        want = 0 if mode == 'demo' else len(tids_)
        t.check(f'{mode}, {len(tids_)} kinds, {"a phone" if p is small else "a desktop"}: {r["presses"]} presses, {r["looks"]} looks', [r['view'], r['solved'], r['faults']], ['finish', want, []])

    async def on_small():
        await through(small, 'guided', half[0], 4, 1)
        await through(small, 'guided', half[1], 4, 2, {'name': 'Hans', 'pron': 'han'})
        await through(small, 'solve', half[0], 3, 3)
        await through(small, 'demo', half[1], 0, 4)

    async def on_large():
        await through(large, 'solve', half[1], 3, 5, {'name': 'Åsa', 'pron': 'hon'})
        await through(large, 'mixed', half[0], 3, 6)
        await through(large, 'fill', half[1], 3, 7)
        await through(large, 'demo', half[0], 0, 8)

    await asyncio.gather(on_small(), on_large())


# Words and numbers that lie on each other, stick out of their piece or of
# the picture; names cut short; places too small for a finger; pieces too
# narrow to be seen as pieces; and models whose names move while they are
# drawn and filled in.
OVERLAP = r"""(W, seeds) => {
  const P = BM_PROBLEMS, D = BM_DRAW, out = { n: 0, above: 0, small: 999, thin: 999, cut: [], faults: {} };
  const host = document.createElement('div');
  host.style.cssText = `position:fixed;left:0;top:0;width:${W}px;background:#fff`;
  document.querySelector('.bm').append(host);
  const note = (k, eg) => { if (!out.faults[k]) out.faults[k] = eg; };
  const on = (a, b) => a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 3 && b.top < a.bottom - 3;
  for (const t of P.TEMPLATES) for (let s = 1; s <= seeds; s++) {
    const seed = s * 104729, p = P.make(t.id, seed, null), ask = P.doneModel(p, false);
    const begun = { rows: p.rows.filter(r => !r.under).map(r => ({ key: r.key, label: r.label, color: r.color, pieces: [{ k: 'bit', w: 1 }] })), groups: [], values: {}, schematic: true, like: p.rows };
    const all = [['begun', begun], ['done', P.doneModel(p, true)], ['asked', ask], ['empty', { rows: p.rows, groups: p.groups, values: {}, targets: true }], ['places', Object.assign({}, ask, { targets: true })]];
    if (new Set(all.map(([, m]) => D.layout(m, W).above)).size > 1) note(t.id, `its names move (seed ${seed})`);
    if (D.layout(ask, W).above) out.above++;
    for (const [name, m] of all) {
      out.n++;
      const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
      svg.setAttribute('class', 'bm-svg');
      host.replaceChildren(svg);
      D.render(svg, m, { width: W, slots: m.targets, slotName: id => P.slotNoun(p, id) });
      const box = svg.getBoundingClientRect(), k = `${t.id} ${name} (seed ${seed})`;
      const ts = [...svg.querySelectorAll('text')].filter(e => e.textContent).map(e => [e.textContent, e.getBoundingClientRect()]);
      const ps = [...svg.querySelectorAll('rect.bm-pc')].map(e => e.getBoundingClientRect());
      out.thin = Math.min(out.thin, ...ps.map(r => r.width));
      // the name of a block alone has a third of the picture, and is cut where that is too little
      for (const e of svg.querySelectorAll('text')) if (e.textContent.endsWith('…') && !(W < 460 && !p.multi && e.classList.contains('bm-lab'))) out.cut.push(`${e.textContent} in ${k}`);
      ts.forEach(([w, r], i) => {
        if (r.left < box.left - 1 || r.right > box.right + 1 || r.top < box.top - 1 || r.bottom > box.bottom + 1) note(k, `${w} is out of the picture`);
        for (const [w2, r2] of ts.slice(i + 1)) if (on(r, r2)) note(k, `${w} lies on ${w2}`);
        const cx = (r.left + r.right) / 2, cy = (r.top + r.bottom) / 2, q = ps.find(q => q.left <= cx && q.right >= cx && q.top <= cy && q.bottom >= cy);
        if (q && (r.left < q.left - .5 || r.right > q.right + .5)) note(k, `${w} is wider than its piece`);
      });
      for (const e of svg.querySelectorAll('.bm-target-box')) for (const [w, r] of ts) {
        const b = e.getBoundingClientRect();
        if (r.left < b.right && b.left < r.right && r.top + 1 < b.bottom && b.top + 1 < r.bottom) note(k, `a place for a number touches ${w}`);
      }
      if (m.targets) for (const e of svg.querySelectorAll('[data-slot]')) { const r = e.getBoundingClientRect(); out.small = Math.min(out.small, r.width, r.height); }
    }
  }
  host.remove();
  return out;
}"""


async def drawings(t):
    """Every kind of model at five widths, with nothing on top of anything."""
    seeds = int(os.environ.get('BM_SEEDS', '6'))

    async def at(w):
        p = await t.page(1000, 800)
        await p.load()
        await p.ev('document.fonts.load(\'italic 13px "IBM Plex Sans"\').then(() => 1)')     # fetched when a name under a run is first drawn
        r = await p.js(f'({OVERLAP})({w}, {seeds})')
        t.check(f'{r["n"]} drawings {w} px wide: nothing on top of anything', r['faults'], {})
        t.check(f'{w} px: no place under 20 px', r['small'] >= 20)
        t.check(f'{w} px: no piece narrower than a twenty-fifth of the picture', [r['thin'] >= w / 25, r['thin'] < 999], [True, True])
        t.check(f'{w} px: no name is cut that could have been moved', r['cut'][:3], [])
        t.check(f'{w} px: the names are above the blocks {"now and then" if w < 460 else "nowhere"}', r['above'] > 0, w < 460)
    await asyncio.gather(*[at(w) for w in (260, 300, 340, 460, 660)])


PARTS = [every, rita, settings, looks, dark, solve, mixed, exam, phone, guided, start, home, keys, place, paper, resume, progress, large, broken, drawings]


async def main(names):
    unknown = [n for n in names if n not in [f.__name__ for f in PARTS]]
    if unknown:
        raise SystemExit(f'no part is called {", ".join(unknown)}; there are {", ".join(f.__name__ for f in PARTS)}')
    began = time.monotonic()
    browser = await Browser().open()
    gate = asyncio.Semaphore(AT_ONCE)

    async def one(fn):
        async with gate:
            t = Part(fn.__name__, browser)
            await t.run(fn)
        print(f'\n── {t.name}: {(fn.__doc__ or "").strip().splitlines()[0]} ({t.took:.0f} s)')
        print('\n'.join(t.lines), flush=True)
        return t

    parts = await asyncio.gather(*[one(f) for f in PARTS if not names or f.__name__ in names])
    await browser.close()
    failed = [f'{t.name}: {x}' for t in parts for x in t.failed]
    n, cut = sum(t.n for t in parts), sum(x == 'stopped' for t in parts for x in t.failed)
    print(f'\n{n - len(failed) + cut} of {n} checks passed, in {time.monotonic() - began:.0f} s.' + (f' {cut} part{"s" if cut > 1 else ""} stopped before the end.' if cut else ''))
    for f in failed:
        print(f'  failed: {f}')
    return 1 if failed else 0


if __name__ == '__main__':
    sys.exit(asyncio.run(main(sys.argv[1:])))
