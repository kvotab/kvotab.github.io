#!/usr/bin/env python3
"""bokstaver.html as a child uses it, in a real browser: a pencil that writes
letters the right way, backwards, with a part missing or the pen lifted, and
what the page says and remembers of it.

    python3 resources/tests/serve.py 8878 &
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" --headless=new --remote-debugging-port=9378 \\
        --mute-audio --user-data-dir=/some/empty/folder about:blank &
    python3 bokstaver/tests/test-ui.py              # all of it, four parts at a time
    python3 bokstaver/tests/test-ui.py lesson word  # some of it
    python3 bokstaver/tests/test-ui.py --list

In Safari's engine (on a Mac, with Apple's command line tools):

    python3 pylab/tests/webkit.py 9411 &
    BK_CDP_PORT=9411 python3 bokstaver/tests/test-ui.py

BK_TOGETHER says how many parts are run at a time, and driver.py's own
settings hold here as well. Leaves the exit status 1 if anything is not as it
should be.
"""
import asyncio
import json
import os
import re
import sys
import tempfile
import time

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import driver  # noqa: E402

TOGETHER = int(os.environ.get('BK_TOGETHER', '4'))
TODAY = 'BK_STORE.dayOf()'
PAD, UPRIGHT, PHONE, SIDE, SMALL, SMALLSIDE = (1180, 746), (820, 1106), (390, 664), (844, 340), (375, 548), (667, 331)

PARTS = {}


def part(fn):
    PARTS[fn.__name__] = fn
    return fn


class Checks:
    """What a part found. A part has one page, or more, and closes them."""

    def __init__(self, name, browser):
        self.name, self.browser, self.n, self.bad, self.pages = name, browser, 0, [], []

    async def page(self, w=1180, h=746, **more):
        p = await self.browser.page(w, h, **more)
        self.pages.append(p)
        return p

    def ok(self, what, got, want=True):
        self.n += 1
        good = got == want if not callable(want) else want(got)
        if not good:
            self.bad.append(f'{self.name}: {what}: {got!r}' + ('' if callable(want) else f', not {want!r}'))
        return good

    def has(self, what, got, *want):
        """A text that holds these words."""
        self.n += 1
        for w in want:
            if not got or w not in got:
                self.bad.append(f'{self.name}: {what}: {got!r} does not say {w!r}')
                return False
        return True

    def lacks(self, what, got, *none):
        """A text that holds none of these."""
        self.n += 1
        for w in none:
            if not got or w in got:
                self.bad.append(f'{self.name}: {what}: {got!r} says {w!r}')
                return False
        return True

    async def end(self):
        for p in self.pages:
            self.ok('nothing went wrong in the page', p.errors, [])
            self.ok('no box of the browser\'s own', p.boxes, 0)
            await p.close()


# ── What several parts do ────────────────────────────────────────────────────

def known(chars, level=2, due=3, **more):
    """Letters somebody has learned, due in some days (0: today)."""
    return {ch: {'level': level, 'due': due, 'last': 1, 'good': 4, 'bad': 0, **more} for ch in chars}


async def today(p):
    return await p.ev(TODAY)


async def writer(p, who='Kim', letters=None, days=0, checked=True, **more):
    """The page with somebody who has been here before. Days are counted from today."""
    await p.load()
    d = await today(p)
    letters = {ch: {**q, 'due': d + q['due'], 'last': d - 1} for ch, q in (letters or {}).items()}
    await p.load({'who': who, 'checked': d - 3 if checked else 0, 'letters': letters, 'days': [d - i for i in range(days, 0, -1)], **more})
    return d


async def me(p):
    """Whoever writes, as the browser has them: what is only in the page's memory is gone when the page is shut."""
    return await p.js('BK_STORE.load(localStorage).writers.find(w => w.id === BK.inspect().me.id)')


async def skip_film(p):
    """One's own turn at once. Pressed from within the page, as a key would: the
    film may come to its end by itself just as a press is on its way."""
    await p.when("!!BK.inspect().stage && !!document.querySelector('#bk-acts button')")
    await p.ev("(b => b && b.click())([...document.querySelectorAll('#bk-acts button')].find(b => b.textContent.trim() === 'Nu jag'))")
    await p.when("!BK.inspect().stage.pad.film")


async def held_film(p, ch):
    """The lesson of a small letter, opened from the list, with the film a second
    on its way and the clock standing still: what can be pressed only while the
    film goes is there until __go()."""
    tile = f'.bk-tile[aria-label^="Lilla {ch},"]'
    await p.spot(tile)      # nothing has just changed there
    await p.ev('__hold()')
    await p.click(tile)
    await p.when("(s => s && !!s.pad.film)(BK.inspect().stage)", f'the film of {ch}')
    await p.ev('__hold(1000)')


async def follow(p, ch, begin=0):
    """The letter along its track, until it is to be written by oneself. A round
    that went badly comes once more. Gives how many rounds it took."""
    heads = ['Följ spåret', 'Bra! En gång till', 'Och en gång till', f'Skriv {ch} själv']
    now, n = heads[begin], 0
    while now != heads[3]:
        # At first the page may be saying something about a stroke that went wrong.
        await p.when("BK.inspect().stage && !BK.inspect().stage.pad.film" if not n and not begin else f"document.getElementById('bk-say-head').textContent === {json.dumps(now)}", f'{now} ({ch})')
        await p.write(ch)
        n += 1
        next_ = [t for t in heads[1:] + ['En gång till på samma spår'] if t != now]
        now = await p.when(f"(t => {json.dumps(next_)}.includes(t) && t)(document.getElementById('bk-say-head').textContent)", f'what comes after {now} ({ch}), round {n}')
    return n


async def row_of(p, ch, hows=None):
    for k in range(6):
        await p.when(f"(s => s.pad && s.pad.cells.length === 6 && s.pad.cells.slice(0, {k}).every(c => c.strokes.length))(BK.inspect().stage)", f'box {k} of {ch}')
        await p.write(ch, k, (hows or {}).get(k, 'right'))
    await p.when("document.getElementById('bk-say-head').textContent === 'Vilken blev finast?'")


async def press_box(p, k):
    x, y = await p.stage(f'(b => [b.left + p.cells[{k}].x + p.cells[{k}].w / 2, b.top + p.cells[{k}].y + p.cells[{k}].h / 2])(p.front.getBoundingClientRect())')
    await p.stroke([(x, y), (x + 1, y)])


async def teach(p, ch):
    await skip_film(p)
    await follow(p, ch)
    await row_of(p, ch)
    await press_box(p, 2)
    await p.press('Vidare')


# ── The first time ───────────────────────────────────────────────────────────

@part
async def hello(c):
    p = await c.page()
    await p.load()
    c.ok('the first page is seen', await p.seen('#bk-hello'))
    c.ok('nobody is named', await p.seen('#bk-who'), False)
    c.ok('what was saved can be read in at once', await p.seen('#bk-hello-file'))
    c.ok('the home screen is spoken of only where there is one', await p.seen('#bk-hello-tip'), False)
    c.ok('it cannot be begun without a name and a hand', await p.ev("document.getElementById('bk-hello-go').disabled"))
    await p.type('#bk-who-field', '  Åsa  ')
    c.ok('nor with only a name', await p.ev("document.getElementById('bk-hello-go').disabled"))
    await p.press('Vänster')
    c.ok('now it can', await p.ev("document.getElementById('bk-hello-go').disabled"), False)
    await p.press('Kom igång')
    await p.when("!document.getElementById('bk-home').hidden")
    c.ok('the name is seen', await p.text('#bk-who'), 'Åsa')
    c.has('it says what comes first', await p.text('#bk-today'), 'Hej Åsa!', 'Först: Kollen', 'Börja', 'Hoppa över', '0 av 29', '0 dagar med pennan')
    w = await me(p)
    c.ok('and which hand', w['left'])
    await p.reload()
    c.ok('it is remembered', await p.text('#bk-who'), 'Åsa')

    # The tabs, by pressing and by the keyboard.
    for tab, name in (('letters', 'Bokstäver'), ('write', 'Skriv'), ('mine', 'Min handstil'), ('today', 'I dag')):
        await p.press(name, '.bk-tabs button')
        c.ok(f'the tab {name}', await p.js("['today', 'letters', 'write', 'mine'].filter(t => !document.getElementById('bk-' + t).hidden)"), [tab])
    await p.ev("document.getElementById('bk-tab-today').focus()")
    await p.key('ArrowRight')
    c.ok('an arrow goes to the next tab', await p.ev('document.activeElement.id'), 'bk-tab-letters')
    await p.key('ArrowLeft', 2)
    c.ok('and round the end', await p.ev('document.activeElement.id'), 'bk-tab-mine')
    c.ok('one of them can be reached by Tab', await p.count('.bk-tabs [tabindex="0"], .bk-tabs button:not([tabindex])'), 1)

    # In Safari on an iPad it is said that the page can be put on the home screen, where its memory is another.
    q = await c.page(*UPRIGHT)
    await q.call('Page.addScriptToEvaluateOnNewDocument', {'source': "for (const [k, v] of [['standalone', () => window.name === 'app'], ['maxTouchPoints', () => 5]]) Object.defineProperty(Navigator.prototype, k, { get: v, configurable: true })"})
    await q.load()
    c.has('Safari on an iPad', await q.text('#bk-hello-tip'), 'hemskärmen')
    c.ok('it is seen', await q.seen('#bk-hello-tip'))
    await q.click('[aria-label="Inställningar"]')
    c.has('and in the settings', await q.text('#bk-settings'), 'Safari', 'hemskärmen', 'Läs in fil')
    await q.key('Escape')
    await q.ev("window.name = 'app'")
    await q.reload()
    c.ok('from the home screen it is not', await q.seen('#bk-hello-tip'), False)

    # Without the first look.
    await p.press('I dag', '.bk-tabs button')
    await p.press('Hoppa över')
    c.has('the first two letters are planned', await p.text('#bk-today'), 'Dagens pass', 'Nytt: c och o')


# ── The first look at how somebody writes ────────────────────────────────────

@part
async def look(c):
    p = await c.page()
    await p.load({'who': 'Kim'})
    await p.press('Börja', '#bk-today button')
    alphabet = 'coadgqsenmrhbpiltufkjvwxyzåäö'
    asked = await p.stage('p.cells.length')
    c.ok('ten boxes on a sheet', asked, 10)
    chars = await p.js('BK_GLYPHS.SETS.small')
    c.ok('the whole alphabet is asked for', sorted(chars), sorted(alphabet))
    other = {'o': 'back', 'a': 'back', 'n': 'back', 'l': 'back', 'x': 'order'}
    for at in range(0, len(chars), 10):
        sheet = chars[at:at + 10]
        await p.when(f'BK.inspect().stage.pad.cells.length === {len(sheet)} && BK.inspect().stage.pad.cells.every(c => !c.strokes.length)')
        for k, ch in enumerate(sheet):
            await p.write(ch, k, other.get(ch, 'right'))
        c.ok('nothing is said of how it goes', (await p.say()).split(' | ')[0], 'Skriv som du brukar')
        if at == 0:
            # The last stroke can be taken back and made again.
            n = await p.stage('p.cells.reduce((t, c) => t + c.strokes.length, 0)')
            await p.press('Ångra')
            c.ok('a stroke is taken back', await p.stage('p.cells.reduce((t, c) => t + c.strokes.length, 0)'), n - 1)
            await p.ev('BK.inspect().stage.pad.cells[9].strokes = []')
            await p.write(sheet[9], 9, other.get(sheet[9], 'right'))
        await p.press('Klar' if at + 10 >= len(chars) else 'Nästa')
    await p.when("!document.getElementById('bk-done').hidden")
    wrong = sorted(await p.js("[...document.querySelectorAll('.bk-alpha-tile.is-other')].map(e => e.getAttribute('aria-label'))"))
    c.ok('those that went another way are found, and no others', wrong, sorted(f'Lilla {ch}: en annan väg' for ch in other if ch != 'x'))
    c.has('how many went the right way', await p.text('.bk-done-title'), '25 av 29')
    await p.shot('look.png')
    c.has('what will be done about it', await p.text('.bk-done-text'), '4 går en annan väg')
    await p.click('.bk-alpha-tile.is-other', 0)
    await p.when("document.getElementById('bk-look').open")
    c.has('one of them is explained', await p.text('#bk-look'), 'Så skrev du', 'Så går den', 'Öva på')
    await p.key('Escape')
    await p.when("!document.getElementById('bk-look').open")
    w = await me(p)
    c.ok('what goes the right way is half learned', [w['letters'][ch]['level'] for ch in 'cde'], [2, 2, 2])
    c.ok('what does not is to be learned', [w['letters'][ch]['level'] for ch in 'oanl'], [0, 0, 0, 0])
    c.ok('how it was written is kept', all(w['letters'][ch].get('before', {}).get('ink') for ch in alphabet))
    await p.press('Till dagens pass')
    c.has('those come first', await p.text('#bk-today'), 'Dagens pass', 'Nytt: o och a')
    c.has('and are counted', await p.text('#bk-today'), '0 av 29', '25 på väg')

    # Broken off in the middle nothing is judged.
    q = await c.page()
    await q.load({'who': 'Lo'})
    await q.press('Börja', '#bk-today button')
    await q.write('c', 0)
    await q.click('.bk-bar button')
    await q.when("!document.getElementById('bk-home').hidden")
    c.has('and it is offered again', await q.text('#bk-today'), 'Först: Kollen')


# ── A letter from the beginning to the end ───────────────────────────────────

# How much is seen of the letter beside the boxes: they stand to the right of it.
MODEL = "__painted('--bk-track', 'back', Math.min(...BK.inspect().stage.pad.cells.map(c => c.x)) - 4)"

# The words under the text that have been lit, in the order they were.
LIT = """(() => {
  const lit = window.__lit = []; let was = null;
  new MutationObserver(() => { const e = document.querySelector('#bk-rhythm .is-now'); if (e && e !== was) lit.push(e.textContent); was = e; })
    .observe(document.getElementById('bk-rhythm'), { subtree: true, childList: true, attributes: true, attributeFilter: ['class'] });
})()"""


@part
async def lesson(c):
    p = await c.page()
    await writer(p)
    await p.press('Bokstäver', '.bk-tabs button')
    c.ok('a tile for every small letter', await p.count('.bk-tile'), 29)
    await p.ev(LIT)
    await p.click('.bk-tile[aria-label^="Lilla a,"]')
    c.ok('the exercise fills the window', await p.seen('#bk-stage') and not await p.seen('#bk-home') and not await p.seen('header'))
    c.has('the pen shows it first', await p.say(), 'Så skrivs lilla a')
    # Seen to its end it is the writer's turn by itself.
    await p.when("document.getElementById('bk-say-head').textContent === 'Följ spåret'", 'the film to end')
    words = await p.js("[...document.querySelectorAll('#bk-rhythm li')].map(e => e.textContent)")
    c.ok('the movements in words', len(words) >= 2)
    c.ok('each lit while the pen makes it, one after another', await p.js('__lit'), words)

    # The wrong way, outside, lifted.
    a = await p.js("__pen('a', 0)")
    await p.stroke(a[0][::-1])
    c.has('begun at the wrong end', await p.say(), 'Börja vid den gröna pricken')
    c.ok('leaves no ink', await p.stage('p.cells[0].strokes.length'), 0)
    n = len(a[0])
    await p.stroke(a[0][:n // 6] + a[0][:n // 6][::-1] + [(a[0][0][0] + 8, a[0][0][1] + 60)])
    c.ok('turned back', (await p.say()).split(' | ')[0], lambda s: s in ('Åt andra hållet', 'Utanför spåret'))
    await p.stroke(a[0][:n // 5] + [(a[0][n // 5][0] - 200, a[0][n // 5][1])])
    c.has('outside the track', await p.say(), 'Utanför spåret')
    await p.stroke(a[0][:n // 2])
    c.has('lifted half way', await p.say(), 'Lyft inte pennan')
    await p.stroke(a[0][n // 2:])
    if len(a) > 1:
        for run in a[1:]:
            await p.stroke(run)
    await p.when("__said.heads.includes('Bra!')", 'the first round to be done')
    # A round with many faults is made once more on the same track, before the help goes.
    await p.when("document.getElementById('bk-say-head').textContent === 'En gång till på samma spår'", 'the same track again')
    await p.write('a')
    c.ok('two rounds more', await follow(p, 'a', 1), 2)
    c.ok('six boxes', await p.stage('p.cells.length'), 6)

    # The third is written backwards: it is shown, and written once more.
    await p.write('a', 0)
    await p.when("BK.inspect().stage.pad.cells[0].strokes.length && /Rätt väg|Precis|Snyggt|satt|Fint|sitter/.test(document.getElementById('bk-say-head').textContent)", 'praise')
    c.ok('the model stands beside the boxes', await p.when(MODEL), lambda n: n > 2000)
    await p.write('a', 1)
    await p.write('a', 2, 'back')
    await p.when("document.getElementById('bk-say').dataset.kind === 'other'", 'what was wrong')
    c.has('it says what', await p.say(), '|')
    c.ok('and it is about the way', len((await p.say()).split(' | ')[1]) > 15)
    await p.when('BK.inspect().stage.pad.cells[2].strokes.length === 0 && !BK.inspect().stage.pad.film', 'it to have been shown')
    await p.write('a', 2)
    await p.write('a', 3)
    # The last two are from memory: the model is covered.
    await p.when(f"BK.inspect().stage.pad.cells[3].strokes.length && {MODEL} === 0", 'the model to be covered')
    await p.write('a', 4)
    await p.when("BK.inspect().stage.pad.cells[4].strokes.length")
    c.ok('and stays so', await p.ev(MODEL), 0)
    await p.write('a', 5)
    await p.when("document.getElementById('bk-say-head').textContent === 'Vilken blev finast?'")
    c.ok('no button stands in the way', await p.count('#bk-acts button'), 0)
    c.ok('whoever cannot point has buttons with names', await p.js("[...document.querySelectorAll('#bk-tools button')].map(b => b.getAttribute('aria-label'))"), [f'Nummer {i}' for i in range(1, 7)])
    await press_box(p, 4)
    await p.when("/Den tycker sidan också|Bra val/.test(document.getElementById('bk-say-head').textContent)", 'the choice to be taken')
    c.has('it is kept', await p.say(), 'Min handstil')
    c.ok('and that at once, with how it went', await p.js("(q => [q.level, q.good, !!q.best])(BK_STORE.load(localStorage).writers[0].letters.a)"), [1, 3, True])
    c.ok('a ring round the chosen one, and no other', await p.stage("p.cells.map(c => p.c.getImageData(Math.round((c.x + c.w / 2) * p.k), Math.round((c.y + 1.5) * p.k), 1, 1).data[3] > 200)"), [False] * 4 + [True, False])
    await p.press('Vidare')
    await p.when("!document.getElementById('bk-done').hidden")
    c.has('how it went', await p.text('#bk-done'), '3 av 4 rätt väg', 'Kommer tillbaka i morgon')
    await p.shot('lesson-done.png')
    w = await me(p)
    d = await today(p)
    c.ok('it is begun, and comes back tomorrow', (w['letters']['a']['level'], w['letters']['a']['due']), (1, d + 1))
    c.ok('the finest is kept', bool(w['letters']['a'].get('best', {}).get('ink')))
    c.ok('a day with the pen', w['days'], [d])
    c.ok('the site is back', await p.seen('header') or await p.seen('.bk-top'))
    label = await p.ev("[...document.querySelectorAll('#bk-done button')].map(b => b.textContent.trim()).find(t => t.startsWith('Nästa'))")
    c.ok('the next of the family is offered', label, 'Nästa: d')
    await p.press('Nästa: d')
    c.has('and begins', await p.say(), 'Så skrivs lilla d')
    await p.key('Escape')
    await p.when("!document.getElementById('bk-home').hidden")
    c.ok('Escape leaves it', await p.seen('#bk-stage'), False)


@part
async def shown(c):
    """What the buttons of a lesson do: again, slowly, straight on to writing."""
    p = await c.page()
    await writer(p)
    await p.press('Bokstäver', '.bk-tabs button')
    await held_film(p, 'k')
    await p.press('Långsamt')
    c.ok('the button stays down', await p.ev("[...document.querySelectorAll('#bk-acts button')].find(b => b.textContent.includes('Långsamt')).getAttribute('aria-pressed')"), 'true')
    c.ok('and it goes on showing', await p.stage('!!p.film'))
    await p.ev('__hold(1000)')
    await p.press('Nu jag')
    c.has('one\'s own turn', await p.say(), 'Följ spåret')
    await p.ev('__go()')
    # Shown again in the second round: the pen put down in the middle of it goes on with that round, not from the first.
    await p.write('k')
    await p.when("document.getElementById('bk-say-head').textContent === 'Bra! En gång till'")
    await p.spot('#bk-acts button', 0, 'Visa')
    await p.ev('__hold()')
    await p.press('Visa')
    await p.when("(s => s && !!s.pad.film)(BK.inspect().stage)")
    x, y = (await p.js("__pen('k', 0)"))[0][0]
    await p.stroke([(x, y), (x, y + 2)])
    await p.when("(s => s && !s.pad.film)(BK.inspect().stage)")
    c.has('the same round goes on', await p.say(), 'Bra! En gång till')
    await p.ev('__go()')
    # Four faults: it is shown once more, slowly, without anybody asking.
    k, n = await p.js("__pen('k', 0)"), await p.js('__said.heads.length')
    for _ in range(4):
        await p.when("(s => s && !s.pad.film)(BK.inspect().stage)")
        await p.stroke(k[0][:len(k[0]) // 2] + [(k[0][0][0] + 160, k[0][0][1] + 30)])
    await p.when(f"__said.heads.slice({n}).some(t => t.startsWith('Så skrivs'))", 'it to be shown again after four faults')
    # Putting the pen down stops the film.
    await p.stroke(k[0][:2])
    await p.when("(s => s && !s.pad.film)(BK.inspect().stage)")
    c.ok('the pen stops the film', (await p.say()).split(' | ')[0], lambda s: s != 'Så skrivs k')
    await p.press('Skriv själv')
    await p.when("document.getElementById('bk-say-head').textContent === 'Skriv k själv'")
    # Rubbing out, and a stroke taken back while the letter is not finished.
    await p.stroke((await p.js("__pen('k', 0)"))[0])
    await p.press('Sudda')
    c.ok('a stroke is rubbed out', await p.stage('p.cells[0].strokes.length'), 0)
    # Something else than the letter costs nothing and is taken away.
    await p.write('o', 0)
    await p.when("BK.inspect().stage.pad.cells[0].strokes.length === 0 && document.getElementById('bk-say').dataset.kind === 'other'", 'the o to be taken away')
    c.has('it says what it looks like', await p.say(), 'o')
    c.ok('it is not held against anybody', (await me(p))['letters'].get('k'), None)


# A press at a place in the window, down and up, as the browser counts it: detail is 2 for the second of two quick ones.
# Made in the page, so that however busy the computer is nothing comes in between. Gives what the button says that got it.
PRESS = """((x, y, detail) => { const b = document.elementFromPoint(x, y).closest('button'), at = { bubbles: true, cancelable: true, clientX: x, clientY: y }; b.dispatchEvent(new PointerEvent('pointerdown', { ...at, pointerType: 'mouse' })); b.dispatchEvent(new MouseEvent('click', { ...at, detail })); return b.textContent; })"""


@part
async def taps(c):
    """Where a button has come in another's place, a press that was meant for the first one presses nothing."""
    p = await c.page()
    await writer(p, own=['kaffe'])

    async def at_change(x, y):
        """Presses there as soon as the heading is another. Gives what the button said."""
        await p.ev(f"new MutationObserver((_, o) => {{ o.disconnect(); window.__hit = {PRESS}({x}, {y}, 1); }}).observe(document.getElementById('bk-say-head'), {{ subtree: true, childList: true, characterData: true }}); window.__hit = ''")

    await p.press('Bokstäver', '.bk-tabs button')
    for what, second in (('two quick taps', 2), ('two taps a little apart', 1)):
        await held_film(p, 'm')
        x, y = json.loads(await p.spot('#bk-acts button', 0, 'Nu jag'))
        c.ok(f'{what}: another button is there for the second', await p.js(f'[1, {second}].map(n => {PRESS}({x}, {y}, n))'), ['Nu jag', 'Skriv själv'])
        c.has(f'{what}: it is not pressed', await p.say(), 'Följ spåret')
        await p.ev('__go()')
        await p.press('Skriv själv')
        await p.when("document.getElementById('bk-say-head').textContent === 'Skriv m själv'", 'a press that is meant')
        await p.key('Escape')
        await p.when("!document.getElementById('bk-home').hidden")

    # The film comes to its end just as somebody wants to stop it.
    await held_film(p, 'm')
    x, y = json.loads(await p.spot('#bk-acts button', 0, 'Nu jag'))
    await at_change(x, y)
    await p.ev('__go()')
    c.ok('the button is another when the film is over', await p.when('__hit'), 'Skriv själv')
    c.has('it is not pressed either', await p.say(), 'Följ spåret')
    await p.key('Escape')
    await p.when("!document.getElementById('bk-home').hidden")

    # Ångra as fast as one likes: it stays the same button.
    await p.press('Skriv', '.bk-tabs button')
    await p.press('Egna ord')
    await p.press('Börja skriva')
    await p.when("!!BK.inspect().stage")
    runs = await p.js("__pens('kaffe', 0)")
    for run in runs[:4]:
        await p.stroke(run)
    x, y = json.loads(await p.spot('#bk-acts button', 0, 'Ångra'))
    await p.ev("new Promise(ok => setTimeout(ok, 500))")        # by the page's clock: the sheet is no longer new
    await p.ev(f'[1, 2, 3].map(n => {PRESS}({x}, {y}, n))')
    c.ok('three quick presses take back three strokes', await p.stage('p.cells[0].strokes.length'), 1)

    # The word is read by itself just as somebody has reached for Klar.
    for run in runs[1:-1]:
        await p.stroke(run)
    await p.ev('__hold()')
    await p.stroke(runs[-1])
    x, y = json.loads(await p.spot('#bk-acts button', 0, 'Klar'))
    await at_change(x, y)
    await p.ev('__go()')
    c.ok('another button is there', await p.when('__hit'), 'Nästa')
    c.ok('the result stays', await p.count('.bk-meter') >= 3 and await p.stage("p.cells[0].strokes.length"), len(runs))
    await p.press('Nästa')
    await p.when("!document.querySelectorAll('#bk-strip .bk-meter').length || document.getElementById('bk-strip').hidden", 'the next one')
    await p.key('Escape')
    await p.when("!document.getElementById('bk-home').hidden")

    # A sheet that is turned is turned once.
    q = await c.page()
    await q.load({'who': 'Lo'})
    await q.press('Börja', '#bk-today button')
    chars = list(await q.js('BK_GLYPHS.SETS.small'))
    for at, second in ((10, 2), (20, 1)):
        x, y = json.loads(await q.spot('#bk-acts button', 0, 'Nästa'))
        await q.ev(f'[1, {second}].map(n => {PRESS}({x}, {y}, n))')
        c.ok('one sheet at a time', await q.stage('p.cells.map(c => c.ch)'), chars[at:at + 10])
    for k in range(3):
        await q.write_asked(k)
    x, y = json.loads(await q.spot('#bk-acts button', 0, 'Ångra'))
    await q.ev("new Promise(ok => setTimeout(ok, 500))")
    await q.ev(f'[1, 2, 3].map(n => {PRESS}({x}, {y}, n))')
    c.ok('Ångra there as well, as fast as one likes', await q.stage('p.cells.every(c => !c.strokes.length)'))


@part
async def marks(c):
    """Dots, rings and bars that are forgotten can still be put there."""
    p = await c.page()
    await writer(p)
    # When the pen was lifted, and when it was said that something is missing, on the page's clock.
    await p.ev("""(() => {
      window.__when = {}; addEventListener('pointerup', () => { __when.up = performance.now(); }, true);
      new MutationObserver(() => { if (document.getElementById('bk-say').dataset.kind === 'other') __when.said = performance.now(); }).observe(document.getElementById('bk-say'), { attributes: true });
    })()""")
    await p.press('Bokstäver', '.bk-tabs button')
    for ch, what in (('i', 'rick'), ('å', 'ing'), ('t', 'värstreck')):
        await p.click(f'.bk-tile[aria-label^="Lilla {ch},"]')
        await skip_film(p)
        await p.press('Skriv själv')
        await p.when(f"document.getElementById('bk-say-head').textContent === 'Skriv {ch} själv'")
        runs = await p.js(f"__pen('{ch}', 0)")
        c.ok(f'{ch} is written in more than one stroke', len(runs) > 1)
        await p.stroke(runs[0])
        for run in runs[1:-1] if ch != 'å' else runs[1:-1]:
            await p.stroke(run)
        await p.when("document.getElementById('bk-say').dataset.kind === 'other'", f'what is missing of {ch}')
        c.has(f'{ch}: it says what is missing', await p.say(), what)
        c.ok(f'{ch}: but not until there has been time to put it there', await p.js('__when.said - __when.up'), lambda ms: ms > (700 if ch == 't' else 2000))
        c.ok(f'{ch}: what is written stays', await p.stage('p.cells[0].strokes.length'), len(runs) - 1)
        await p.stroke(runs[-1])
        await p.when("document.getElementById('bk-say').dataset.kind === 'good'", f'{ch} to be whole')
        await p.key('Escape')
        await p.when("!document.getElementById('bk-home').hidden")


# ── The day's practice ───────────────────────────────────────────────────────

@part
async def day(c):
    p = await c.page()
    d = await writer(p, letters={**known('co', 2, 0), **known('a', 2, 9)}, days=1)
    c.has('the plan', await p.text('#bk-today'), 'Nytt: d och g', 'Repetera: o och c', 'minuter')
    await p.press('Börja', '#bk-today button')
    c.has('first what is to come back', await p.say(), 'Minns handen vägen?')
    asked = await p.stage('p.cells.map(c => c.ch)')
    c.ok('and never the same twice running', all(a != b for a, b in zip(asked, asked[1:])))
    c.ok('three times each', sorted(asked), list('cccooo'))
    for k in range(6):
        await p.write_asked(k)
    for ch in 'dg':
        await p.when(f"document.getElementById('bk-title').textContent === 'Lilla {ch}'", f'the lesson of {ch}')
        await teach(p, ch)
    await p.when("document.getElementById('bk-say-head').textContent === 'Och ett ord'", 'the word')
    word = await p.stage('p.cells[0].text')
    c.ok('a word with a letter of today in it', any(ch in word for ch in 'dgoc'), True)
    await p.write_word(word)
    await p.when("document.querySelectorAll('.bk-meter').length", 'the row to be read')
    await p.press('Klar')
    await p.when("!document.getElementById('bk-done').hidden")
    c.has('done for the day', await p.text('#bk-done'), 'Klart för i dag!', 'Nytt bläck: Granskog')
    await p.shot('day-done.png')
    w = await me(p)
    c.ok('the old ones moved on', [w['letters'][ch]['level'] for ch in 'co'], [3, 3])
    c.ok('the new are begun', [w['letters'][ch]['level'] for ch in 'dg'], [1, 1])
    c.ok('the word is counted', w['words'], len(word))
    c.ok('two days', w['days'], [d - 1, d])
    await p.press('Byt till det')
    c.ok('the ink is changed', (await me(p))['ink'], 'gron')
    await p.press('Till startsidan')
    c.has('more can be done, but need not', await p.text('#bk-today'), '2 av 29', '2 dagar med pennan')


# ── Words ────────────────────────────────────────────────────────────────────

@part
async def word(c):
    p = await c.page()
    await writer(p, letters=known('hundkaty', 2), own=['hund'], size='stor')
    await p.press('Skriv', '.bk-tabs button')
    await p.press('Egna ord')
    c.ok('one\'s own words are there', await p.ev("document.getElementById('bk-own-field').value"), 'hund')
    await p.ev("(f => { f.value = 'hund!\\n«katt», på taket\\n   \\n???\\nHÉ'; })(document.getElementById('bk-own-field'))")
    await p.press('Börja skriva')
    await p.when("!!BK.inspect().stage")
    c.ok('lines without letters are left out', (await me(p))['own'], ['hund!', '«katt»', 'på taket', 'HÉ'])
    c.ok('signs are left out of what is written', await p.stage('p.cells[0].text'), 'hund')
    c.ok('no field is on the page while there is something to write on', await p.js("[...document.querySelectorAll('input, textarea')].filter(e => e.getClientRects().length).length"), 0)

    await p.press('Klar')
    c.has('nothing written yet', await p.say(), 'Alla bokstäver är inte med än')
    await p.write_word('hund')
    await p.when("document.querySelectorAll('.bk-meter').length", 'the word to be read by itself')
    c.has('all went the right way', await p.say(), 'Alla gick rätt väg')
    c.ok('the letters are kept at once', await p.js('BK_STORE.load(localStorage).writers[0].words'), 4)
    c.ok('the measures of a row', await p.js("[...document.querySelectorAll('.bk-meter > span')].map(e => e.textContent)"), lambda t: set(t) <= {'På linjen', 'Lika höga', 'Samma lutning', 'Jämna mellanrum', 'Fart'} and len(t) >= 3)
    c.ok('written as the model they are full', await p.js("[...document.querySelectorAll('.bk-meter[data-n]')].every(e => e.dataset.n === '3')"))

    # Once more beneath, with one letter another way.
    first = await p.stage('p.cells.findIndex(c => !c.shut)')
    await p.press('En gång till')
    c.ok('there is room beneath', await p.stage('p.cells.findIndex(c => !c.shut)'), lambda k: k != first)
    k = await p.stage('p.cells.findIndex(c => !c.shut)')
    c.ok('the first one stays', await p.stage('p.cells[0].strokes.length') > 0)
    await p.write_word('hund', k, {1: 'back'})
    await p.when("document.querySelectorAll('.bk-meter').length", 'the second to be read')
    c.has('one of them did not', await p.say(), '3 av 4 gick rätt väg', 'Lilla u')
    await p.shot('word.png')
    w = await me(p)
    c.ok('it was not as well learned as it seemed', w['letters']['u']['level'], 1)
    # Pointing at a letter shows it.
    x, y = await p.stage(f"(b => {{ const f = p.cells[{k}].f, i = BK_DRAW.set('hund', {{ style: s.style }}).items[0]; return [b.left + f.left + (i.x + 6 + 20) * f.unit, b.top + f.base - 30 * f.unit]; }})(p.front.getBoundingClientRect())")
    await p.stroke([(x, y), (x + 1, y)])
    await p.when("document.getElementById('bk-say-head').textContent.startsWith('Lilla h: rätt väg')", 'the h to be shown')

    # The next, in invisible ink. One after another, and then round again.
    c.ok('each of one\'s own words has its turn', await p.js("((me, was) => Array.from({ length: 7 }, () => { const t = BK_PLAY.own(me, was); was.push(t); return t; }))({ own: ['en ko', 'bil', '!?', 'Bil', 'hus', 'bil.'] }, [])"), ['en ko', 'bil', 'Bil', 'hus', 'en ko', 'bil', 'Bil'])
    await p.when('!BK.inspect().stage.pad.film')
    await p.press('Nästa')
    await p.when("BK.inspect().stage.pad.cells[0].text === 'katt'")
    await p.click('#bk-tools button')
    c.has('the ink is said not to be seen', await p.say(), 'osynligt')
    seen = "(c => { const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let n = 0; for (let i = 3; i < d.length; i += 4) if (d[i] > 100) n++; return n; })(BK.inspect().stage.pad.front)"
    runs = await p.js("__pens('katt', 0)")
    for run in runs[:-1]:
        await p.stroke(run)
    c.ok('nor is it, though it is there', (await p.ev(seen), await p.stage('p.cells[0].strokes.length')), (0, len(runs) - 1))
    await p.stroke(runs[-1])
    await p.when("document.querySelectorAll('.bk-meter').length", 'katt to be read')
    c.ok('and is seen afterwards', await p.ev(seen), lambda n: n > 1000)

    # Up and down over the line, and every other letter small: fewer dots, and one word about it.
    await p.press('En gång till')
    k = await p.stage('p.cells.findIndex(c => !c.shut)')
    await p.click('#bk-tools button')
    await p.write_word('katt', k, {0: {'dy': -15}, 1: {'dy': 16, 'size': .8}, 2: {'dy': -14}, 3: {'dy': 15, 'size': .8}})
    await p.when("document.querySelectorAll('.bk-meter').length", 'the uneven row to be read')
    dots = await p.js("Object.fromEntries([...document.querySelectorAll('.bk-meter[data-n]')].map(e => [e.querySelector('span').textContent, +e.dataset.n]))")
    c.ok('a row that is not even has fewer dots', (dots.get('På linjen'), dots.get('Lika höga')), lambda t: None not in t and max(t) < 3)
    c.ok('the number is told as well', await p.js("[...document.querySelectorAll('.bk-meter[data-n]')].every(e => e.getAttribute('aria-label').endsWith(`: ${e.dataset.n} av 3`))"))
    c.ok('as many are filled as are said', await p.js("(e => [1, 2, 3].map(n => { e.dataset.n = n; const c = [...e.querySelectorAll('i')].map(i => getComputedStyle(i).backgroundColor); return c.filter(q => q === c[0]).length; }))(document.querySelector('.bk-meter[data-n]'))"), [1, 2, 3])
    c.has('and it says what to think of', await p.say(), 'Alla gick rätt väg', 'linjen')

    # Letters that hang together cannot be told apart.
    await p.press('Nästa')
    await p.when("BK.inspect().stage.pad.cells[0].text === 'på taket'")
    runs = await p.js("__pens('på taket', 0)")
    await p.stroke([q for run in runs for q in run])
    await p.press('Klar')
    c.has('it asks for the pen to be lifted', await p.say(), 'Lyft pennan mellan bokstäverna')


@part
async def sentence(c):
    """A sentence is parted between its words, on a phone too, and is as large as was asked for."""
    p = await c.page(*PHONE)
    await writer(p, letters=known('e'), own=['vi cyklar hem i regnet'])
    await p.press('Skriv', '.bk-tabs button')
    await p.press('Egna ord')
    await p.press('Börja skriva')
    await p.when("!!BK.inspect().stage")
    rows = await p.js("BK.inspect().stage.pad.cells.map(c => c.text)")
    c.ok('several rows', len(rows) > 1)
    c.ok('and all the words', ' '.join(rows), 'vi cyklar hem i regnet')
    for k, t in enumerate(rows):
        await p.write_word(t, k)
    await p.when("document.querySelectorAll('.bk-meter').length", 'the rows to be read')
    c.has('all of it', await p.say(), 'Alla gick rätt väg')
    c.ok('letters that are not practised are not held against anybody', (await me(p))['letters'].get('v'), None)
    sizes = {}
    for name in ('Stor', 'Mellan', 'Liten'):
        q = await c.page(*PAD)
        await writer(q, own=['ko'])
        await q.press('Skriv', '.bk-tabs button')
        await q.press(name)
        await q.press('Egna ord')
        await q.press('Börja skriva')
        await q.when("!!BK.inspect().stage")
        sizes[name] = await q.stage('p.cells[0].f.unit')
    c.ok('three sizes', sizes['Stor'] > sizes['Mellan'] > sizes['Liten'])


# ── Riddles, and the minute ──────────────────────────────────────────────────

@part
async def riddle(c):
    p = await c.page()
    d = await writer(p, letters=known('abcdefghijklmnopqrstuvwxyzåäö', 3))
    await p.press('Skriv', '.bk-tabs button')
    await p.click('.bk-game', 1)
    await p.when("!!BK.inspect().stage")
    said = await p.say()
    r = await p.js(f"BK_WORDS.RIDDLES.find(r => r.ask === document.getElementById('bk-say-head').textContent)")
    c.has('how long the answer is', said, f"{len(r['answer'])} bokstäver")
    c.ok('a box for each', await p.stage('p.cells.length'), len(r['answer']))
    wrong = next(ch for ch in 'oxlm' if ch != r['answer'][0])
    await p.write(wrong, 0)
    await p.when("BK.inspect().stage.pad.cells[0].strokes.length === 0", 'the wrong letter to go')
    c.has('not that one', await p.say(), 'Inte den bokstaven')
    await p.press('Ledtråd')
    c.has('a hint', await p.say(), r['hint'])
    await p.press('Hjälp med en bokstav')
    second = r['answer'][1]
    back = second in 'aouedgcnmhlbpqrtfkjvwxyzsåäö'
    for k, ch in enumerate(r['answer']):
        await p.write(ch, k, 'back' if k == 1 and back else 'right')
    await p.when("document.getElementById('bk-say-head').textContent.startsWith('Rätt!')", 'the answer')
    c.has('the answer is written out', await p.say(), f"Rätt! Svaret är {r['answer']}.")
    w = await me(p)
    c.ok('it was a day with the pen, and a letter that went another way does not sit as well', [w['days'], w['letters'][second]['level']], [[d], 2 if back else 3])
    await p.press('Nästa gåta')
    await p.when(f"document.getElementById('bk-say-head').textContent !== {json.dumps(r['ask'])} && !document.getElementById('bk-say-head').textContent.startsWith('Rätt!')", 'another riddle')


@part
async def minute(c):
    p = await c.page()
    d = await writer(p, letters=known('coadgqse', 3), runs=[[1, 3]])
    await p.press('Skriv', '.bk-tabs button')
    c.has('the record so far', await p.text('.bk-games'), 'Ditt rekord: 3')
    await p.click('.bk-game', 0)
    c.has('it says what counts', await p.say(), 'en minut', 'rätt väg räknas')
    await asyncio.sleep(0.4)
    c.ok('the clock waits for the pen', await p.ev("document.querySelector('#bk-steps b').style.width"), '100%')
    n = await p.stage('p.cells.length')
    c.ok('a sheet of 24', n, 24)
    asked = []
    for k in range(8):
        asked.append(await p.write_asked(k, 'back' if k == 5 else 'right'))
    c.ok('no letter again before four others', all(asked[i] not in asked[i + 1:i + 5] for i in range(8)))
    await p.when("+document.getElementById('bk-say-head').textContent >= 7", 'seven to be counted')
    c.has('and one another way', await p.say(), '1 gick en annan väg')
    await p.when("!document.getElementById('bk-done').hidden", 'the minute to end')
    c.has('a record', await p.text('#bk-done'), '7 bokstäver. Nytt rekord!', f'{asked[5]} gick en annan väg', 'dagens pass')
    w = await me(p)
    c.ok('it is kept', w['runs'], [[1, 3], [d, 7]])
    c.ok('the one that went another way comes back', w['letters'][asked[5]]['level'], 2)
    c.ok('the results as pillars', await p.count('.bk-chart span'), 2)
    await p.shot('minute-done.png')


# ── The pencil and the hand ──────────────────────────────────────────────────

@part
async def palm(c):
    p = await c.page(fast=1)
    await writer(p)
    await p.press('Bokstäver', '.bk-tabs button')
    await p.click('.bk-tile[aria-label^="Lilla l,"]')
    await skip_film(p)
    p.kind = 'touch'
    await p.ev("BK_PAD.useFinger(false); BK_PAD.hand.pen = false; localStorage.removeItem('bokstaver.pen')")
    l = (await p.js("__pen('l', 0)"))[0]
    await p.stroke(l[:len(l) // 2])
    c.ok('without a pencil a finger writes', await p.stage('p.cells[0].strokes.length'), 1)
    p.kind = 'pen'
    await p.write('l')
    await p.when("document.getElementById('bk-say-head').textContent === 'Bra! En gång till'")
    c.ok('a pencil is remembered', await p.ev("BK_PAD.hand.pen && localStorage.getItem('bokstaver.pen')"), '1')
    p.kind = 'touch'
    await p.stroke(l)
    c.ok('after that a hand leaves no ink', await p.stage('p.cells[0].strokes.length'), 0)

    # A palm on a button while the pen writes, and just after.
    at = json.loads(await p.spot('#bk-acts button', 0, 'Visa'))
    p.kind = 'pen'
    await p.stroke(l[:len(l) // 2], up=False)
    await p.tap(*at)
    await asyncio.sleep(0.05)
    c.ok('a palm presses nothing while the pen writes', await p.stage('!!p.film'), False)
    await p.pen_up(*l[0])
    await p.tap(*at)
    await asyncio.sleep(0.05)
    c.ok('nor just after', await p.stage('!!p.film'), False)
    await asyncio.sleep(0.5)
    # A pencil held over the glass is not one that writes.
    await p.pen_over(l[0][0], l[0][1] + 5)
    await p.tap(*at)
    await p.when('!!BK.inspect().stage.pad.film', 'a finger to press the button')
    c.ok('a finger does, a moment later', True)
    await skip_film(p)

    # A finger that tries again and again is told why it does not write.
    await p.ev('BK_PAD.hand.last = performance.now() - 9000')
    for _ in range(3):
        await p.tap(l[0][0], l[0][1])
        await asyncio.sleep(0.02)
    await p.when("!document.getElementById('bk-toast').hidden", 'to be told')
    c.has('and where it is changed', await p.text('#bk-toast'), 'bara pennan', 'Inställningar')
    await p.key('Escape')
    await p.click('[aria-label="Inställningar"]')
    await p.press('Finger eller penna')
    await p.key('Escape')
    await p.click('.bk-tile[aria-label^="Lilla l,"]')
    await skip_film(p)
    p.kind = 'touch'
    await p.stroke(l[:len(l) // 2])
    c.ok('and then it writes', await p.stage('p.cells[0].strokes.length'), 1)

    # The very first time nobody knows that there is a pencil, and the hand may lie there before it: then the pencil writes.
    q = await c.page(fast=1)
    await writer(q)
    await q.press('Bokstäver', '.bk-tabs button')
    await q.click('.bk-tile[aria-label^="Lilla l,"]')
    await skip_film(q)
    l = (await q.js("__pen('l', 0)"))[0]
    await q.stroke(l[:len(l) // 3], 'touch', up=False)
    await q.write('l')
    await q.when("document.getElementById('bk-say-head').textContent === 'Bra! En gång till'", 'the pen to have written, with a hand on the glass')
    c.ok('the pen goes before the hand', await q.stage('p.cells[0].strokes.length'), 0)

    # The page neither moves nor is enlarged under the pen.
    stopped = await p.js("(() => { const f = BK.inspect().stage.pad.front, e = new Event('touchmove', { cancelable: true, bubbles: true }); f.dispatchEvent(e); return [e.defaultPrevented, getComputedStyle(f).touchAction]; })()")
    c.ok('the touch is taken', stopped, [True, 'none'])


# ── The paper stays where it is ──────────────────────────────────────────────

WATCH = """(() => {
  const pad = document.getElementById('bk-pad'), seen = window.__seen = { tops: [], over: [] };
  const look = () => {
    if (document.getElementById('bk-stage').hidden) return;
    const b = pad.getBoundingClientRect(), top = Math.round(b.top);
    if (seen.tops[seen.tops.length - 1] !== top) seen.tops.push(top);
    for (const e of document.querySelectorAll('#bk-acts button, .bk-bar button:not(.bk-unseen), #bk-say-head, #bk-say-text')) {
      const r = e.getBoundingClientRect();
      if (r.width && (r.left < -0.5 || r.right > innerWidth + 0.5 || r.top < -0.5 || (r.bottom > b.top + 0.5 && r.right > b.left && r.left < b.right && !e.closest('.bk-tools')))) seen.over.push(e.textContent.slice(0, 30) + ' ' + [r.left, r.right, r.top, r.bottom].map(Math.round));
      if (e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).overflow !== 'visible') seen.over.push('cut: ' + e.textContent.slice(0, 30));
    }
  };
  new MutationObserver(look).observe(document.getElementById('bk-stage'), { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ['hidden', 'style', 'data-kind'] });
})()"""


async def steady(c, size, left):
    """A letter is learned while the place of the paper is watched. On the smallest
    screens a sentence may take one line more than the one before: the room that
    was made for it is kept."""
    p = await c.page(*size)
    await writer(p, left=left)
    await p.press('Bokstäver', '.bk-tabs button')
    await p.click('.bk-tile[aria-label^="Lilla å,"]')
    await p.ev(WATCH)
    await p.when("document.getElementById('bk-say-head').textContent === 'Följ spåret'", 'the film')
    await p.ev('__seen.tops = [Math.round(document.getElementById("bk-pad").getBoundingClientRect().top)]')
    a = await p.js("__pen('å', 0)")
    await p.stroke(a[0][:12] + [(a[0][11][0] - 150, a[0][11][1])])
    await p.stroke(a[0][::-1])
    await follow(p, 'å')
    await p.write('å', 0)
    await p.write('å', 1, 'back')
    await p.when("document.getElementById('bk-say').dataset.kind === 'other'")
    await p.when('BK.inspect().stage.pad.cells[1].strokes.length === 0 && !BK.inspect().stage.pad.film')
    for k in range(1, 6):
        await p.write('å', k)
    await p.when("document.getElementById('bk-say-head').textContent === 'Vilken blev finast?'")
    await press_box(p, 0)
    await p.when("!!document.querySelector('#bk-acts button')")
    seen = await p.js('__seen')
    name = f'{size[0]} by {size[1]}'
    c.ok(f'{name}: the paper does not move while a letter is learned', seen['tops'], lambda t: len(t) == 1)
    c.ok(f'{name}: nothing lies outside, or over the paper', seen['over'][:3], [])
    c.ok(f'{name}: the paper is the most of the window', (await p.stage('p.h / innerHeight')) > (0.42 if size[1] > 400 else 0.5))
    c.ok(f'{name}: the page cannot be scrolled', await p.js('[document.documentElement.scrollWidth <= innerWidth, document.documentElement.scrollHeight <= innerHeight + 1]'), [True, True])


@part
async def steady_tablet(c):
    await asyncio.gather(steady(c, PAD, False), steady(c, UPRIGHT, True))


@part
async def steady_phone(c):
    await asyncio.gather(steady(c, PHONE, False), steady(c, SIDE, True), steady(c, SMALL, False), steady(c, SMALLSIDE, False))


@part
async def turned(c):
    """A tablet turned in the middle of a word keeps what is written, in its place."""
    p = await c.page(*UPRIGHT)
    await writer(p, own=['hund'])
    await p.press('Skriv', '.bk-tabs button')
    await p.press('Egna ord')
    await p.press('Börja skriva')
    await p.when("!!BK.inspect().stage")
    for run in (await p.js("__pens('hund', 0)"))[:2]:
        await p.stroke(run)
    was = await p.stage('p.cells[0].strokes.map(s => s.pts.length)')
    await p.size(*PAD)
    await p.when('BK.inspect().stage.pad.w > BK.inspect().stage.pad.h')
    c.ok('the ink is still there', await p.stage('p.cells[0].strokes.map(s => s.pts.length)'), was)
    for run in (await p.js("__pens('hund', 0)"))[2:]:
        await p.stroke(run)
    await p.when("document.querySelectorAll('.bk-meter').length", 'the word to be read')
    c.has('and the word can be finished', await p.say(), 'Alla gick rätt väg')
    c.ok('the canvas is as large as its place', await p.js("(c => [c.width, c.height].map((v, i) => Math.abs(v - [c.clientWidth, c.clientHeight][i] * Math.min(3, devicePixelRatio)) < 2))(document.querySelector('#bk-pad canvas'))"), [True, True])


# ── Who writes, what is kept, files ──────────────────────────────────────────

@part
async def writers(c):
    p = await c.page()
    await writer(p, 'Kim', known('co', 4))
    await p.click('#bk-who')
    await p.press('En till skrivare')
    c.ok('one can change one\'s mind', await p.seen('#bk-hello-back'))
    await p.type('#bk-who-field', 'Lo')
    await p.press('Höger')
    await p.key('Enter')
    await p.ev("document.getElementById('bk-who-field').focus()")
    await p.key('Enter')
    await p.when("document.getElementById('bk-who').textContent.includes('Lo')")
    c.has('the new one begins from the beginning', await p.text('#bk-today'), 'Hej Lo!', '0 av 29')
    await p.click('#bk-who')
    c.has('both are there', await p.text('#bk-writers'), 'Kim', '2 bokstäver sitter', 'Lo', '0 bokstäver sitter')
    await p.click('#bk-writers li button', 0)
    c.has('back to the first', await p.text('#bk-today'), 'Hej Kim!', '2 av 29')

    # Taking somebody away asks first.
    await p.click('[aria-label="Inställningar"]')
    await p.press('Ta bort Kim')
    await p.when("document.getElementById('bk-ask').open")
    await p.press('Behåll')
    c.ok('nothing is gone', len(await p.js('BK.inspect().all.writers')), 2)
    await p.press('Ta bort Kim', '#bk-settings button')
    await p.press('Ta bort Kim', '#bk-ask button')
    await p.when("BK.inspect().all.writers.length === 1")
    c.has('the other one is left', await p.text('#bk-who'), 'Lo')
    await p.reload()
    c.ok('also afterwards', await p.js('BK.inspect().all.writers.map(w => w.who)'), ['Lo'])


@part
async def files(c):
    p = await c.page()
    await writer(p, 'Kim', known('co', 4), days=4)
    await p.click('[aria-label="Inställningar"]')
    await p.press('Spara till fil')
    await p.when('__said.shared.length + __said.saved.length')
    text = await p.ev("BK_STORE.toFile(BK.inspect().all)")
    said = await p.js('__said')
    name = (said['shared'] or said['saved'])[0]
    c.ok('a file with the day in its name', bool(re.search(r'bokstaver-\d{4}-\d\d-\d\d\.json', json.dumps(name))))

    q = await c.page()
    await q.load()
    folder = tempfile.mkdtemp(prefix='bokstaver-')

    async def give(content, called='framsteg.json'):
        path = os.path.join(folder, called)
        with open(path, 'w', encoding='utf-8') as f:
            f.write(content)
        root = (await q.call('DOM.getDocument'))['root']['nodeId']
        node = (await q.call('DOM.querySelector', {'nodeId': root, 'selector': '#bk-file'}))['nodeId']
        await q.call('DOM.setFileInputFiles', {'files': [path], 'nodeId': node})

    await give('hej')
    await q.when("!document.getElementById('bk-toast').hidden")
    c.has('not a file of the page', await q.text('#bk-toast'), 'går inte att läsa')
    await q.ev("document.getElementById('bk-toast').hidden = true")
    await give('{"kind":"annat"}')
    await q.when("!document.getElementById('bk-toast').hidden")
    c.has('of another page', await q.text('#bk-toast'), 'ingen fil med framsteg')
    await give(text)
    await q.when("!document.getElementById('bk-home').hidden")
    c.has('everything is there on the other tablet', await q.text('#bk-today'), 'Hej Kim!', '2 av 29', '4 dagar')
    await q.reload()
    c.has('and stays', await q.text('#bk-today'), 'Hej Kim!')

    # From a device where Kim began anew, and one where thirteen write.
    said = "(t => { const e = document.getElementById('bk-toast'), was = e.textContent; return !e.hidden && !was.includes(t) && was; })"
    of = "BK_STORE.toFile({ v: 1, writers: %s.map(who => BK_STORE.writer(who)), now: null })"
    await give(await q.ev(of % "['kim ']"))
    c.ok('the same name is the same child', [await q.when(f"{said}('stay')"), await q.js('BK.inspect().all.writers.map(w => w.who)')], ['Inläst: kim.', ['Kim']])
    await give(await q.ev(of % "Array.from({ length: 13 }, (_, i) => `B${i}`)"))
    c.ok('it is said for whom there was no room', await q.when(f"{said}('kim')"), 'Inläst: B0, B1, B2, B3, B4, B5, B6, B7, B8, B9 och B10. B11 och B12 fick inte plats: det finns plats för 12 som skriver.')
    c.ok('Kim is there still, with all that was done', await q.js('(w => [w.who, w.days.length, BK.inspect().all.writers.length])(BK.inspect().me)'), ['Kim', 4, 12])
    os.remove(os.path.join(folder, 'framsteg.json'))
    os.rmdir(folder)


@part
async def settings(c):
    p = await c.page()
    await writer(p)
    await p.click('[aria-label="Inställningar"]')
    raw = await p.ev("BK_STORE.styleOf(BK.inspect().me).slant")
    # Each is kept as it is made: what is read is what is in the browser's memory.
    async def stored(what):
        return await p.js(f"BK_STORE.load(localStorage).writers[0].{what}")
    await p.press('Vänster', '#bk-settings button')
    c.ok('the hand', (await p.ev('BK.inspect().me.left'), await stored('left')), (True, True))
    await p.press('Lutar lite')
    c.ok('a slant is kept', await stored('slant'))
    await p.click('#bk-settings [aria-label="Krokar"] button', 1)
    c.ok('and hooks', await stored('hook'))
    c.ok('a slant and hooks', await p.js('BK_STORE.styleOf(BK.inspect().me)'), lambda s: s['slant'] > raw and s['hook'] is True)
    await p.click('#bk-settings .bk-checks input', 1)
    await p.click('#bk-settings .bk-checks input', 2)
    c.ok('all three sets', (await p.js('BK.inspect().me.sets'), await stored('sets')), (['small', 'big', 'figure'],) * 2)
    for i in (0, 1, 2):
        await p.click('#bk-settings .bk-checks input', i)
    c.ok('one is always left', (await me(p))['sets'], ['figure'])
    await p.click('#bk-settings .bk-checks input', 0)
    await p.key('Escape')
    await p.reload()
    c.ok('kept', await p.js('(({ left, slant, hook, sets }) => ({ left, slant, hook, sets }))(BK.inspect().me)'), {'left': True, 'slant': True, 'hook': True, 'sets': ['small', 'figure']})

    # The model stands on the side the hand does not cover; bars may be drawn from the right.
    await p.press('Bokstäver', '.bk-tabs button')
    await p.click('.bk-tile[aria-label^="Lilla t,"]')
    await skip_film(p)
    await p.press('Skriv själv')
    await p.when("document.getElementById('bk-say-head').textContent === 'Skriv t själv'")
    c.ok('to the right for the left hand', await p.stage('p.cells[5].x + p.cells[5].w < p.w * 0.72'))
    t = await p.js("BK.inspect().stage.glyph('t').strokes.map(q => q.points.filter((_, i, a) => i % 3 === 0 || i === a.length - 1).map(o => [o.x, o.y]))")
    await p.write('t', 0, t[:-1] + [t[-1][::-1]])
    await p.when("document.getElementById('bk-say').dataset.kind", 'the t to be judged')
    c.ok('a bar from the right', await p.ev("document.getElementById('bk-say').dataset.kind"), 'good')


@part
async def night(c):
    """A page left open over night knows that there is a new day, and one in two windows what the other did."""
    p = await c.page()
    d = await writer(p, letters={**known('c', 2, 1), **known('oadgqsenmrhbpiltufkjvwxyzåäö', 3, 9)})
    c.has('done for today', await p.text('#bk-today'), 'Klart för i dag', 'i morgon')
    await p.ev("(now => { const real = Date, jump = 86400000; Date = class extends real { constructor(...a) { if (a.length) super(...a); else super(real.now() + jump); } static now() { return real.now() + jump; } }; })()")
    await p.ev("document.dispatchEvent(new Event('visibilitychange'))")
    await p.when("document.getElementById('bk-today').textContent.includes('Repetera: c')", 'the new day')
    c.ok('there is something to do', True)
    # What another window wrote is read; nothing is lost by the older one.
    await p.ev("(all => { all.writers[0].who = 'Kimberly'; localStorage.setItem(BK_STORE.KEY, JSON.stringify(all)); window.dispatchEvent(new StorageEvent('storage', { key: BK_STORE.KEY })); })(BK_STORE.load(localStorage))")
    c.ok('the other window\'s change', await p.text('#bk-who'), 'Kimberly')


# ── One's own handwriting ────────────────────────────────────────────────────

INK = """(chars => { const out = {}; for (const ch of chars) { const g = BK_GLYPHS.glyph(ch); out[ch] = BK_STORE.pack(g.strokes.map(r => r.points.map((q, i) => ({ x: q.x, y: q.y, t: i * 8, p: .5 })))); } return out; })(%s)"""


@part
async def mine(c):
    p = await c.page()
    await p.load()
    ink = await p.js(INK % json.dumps('hejko'))
    d = await today(p)
    best = {ch: {'level': 4, 'due': d + 5, 'last': d, 'good': 5, 'bad': 0, 'best': {'ink': ink[ch], 'stars': 3, 'day': d}, 'before': {'ink': ink[ch], 'way': 'other', 'kind': 'turn', 'day': d - 9}} for ch in 'hejko'}
    await p.load({'who': 'Kim', 'checked': d - 9, 'letters': best, 'days': [d - 2, d - 1, d], 'runs': [[d - 1, 12], [d, 19]]})
    await p.press('Min handstil', '.bk-tabs button')
    c.has('how many are one\'s own', await p.text('#bk-mine'), '5 av 29 bokstäver är dina egna', '5 bokstäver har bytt väg', 'Bästa: 19')
    c.ok('they are marked', await p.count('.bk-alpha-tile.is-own'), 5)
    await p.type('#bk-mytext', 'hej ko')
    await p.when("document.querySelector('.bk-letterpaper').clientHeight > 40")
    c.ok('nothing is lent', await p.text('.bk-letterpaper + p'), '')
    painted = "(c => { const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let n = 0; for (let i = 3; i < d.length; i += 4) if (d[i] > 200) n++; return n; })(document.querySelector('.bk-letterpaper'))"
    c.ok('it is written out', await p.ev(painted), lambda n: n > 1500)
    await p.type('#bk-mytext', 'hej bil')
    await p.when("document.querySelector('.bk-letterpaper + p').textContent.includes('b i l')", 'the lent ones to be named')
    await p.press('Spara som bild')
    await p.when('__said.shared.length + __said.saved.length')
    c.has('a picture', json.dumps(await p.js('__said')), 'min-handstil.png')
    await p.press('Skriv ut', '#bk-mine button')
    await p.when('__said.printed.length')
    c.ok('on paper', (await p.js('__said.printed[0]'))['kind'], 'own')
    await p.click('.bk-alpha-tile.is-own', 0)
    await p.when("document.getElementById('bk-look').open")
    c.ok('before and now', await p.js("[...document.querySelectorAll('#bk-look .bk-seg button')].map(b => b.textContent)"), ['Förut', 'Finast'])
    await p.key('Escape')
    c.ok('three inks to choose between', await p.count('.bk-ink:not([disabled])'), 5)
    await p.click('.bk-ink:not([disabled])', 1)
    c.ok('the ink is changed', (await me(p))['ink'], 'grafit')


# ── Paper ────────────────────────────────────────────────────────────────────

def sheets(pdf):
    return len(re.findall(rb'/Type\s*/Page[^s]', pdf))


@part
async def paper(c):
    p = await c.page()
    await writer(p, letters=known('c', 2, 0))
    c.ok('Cmd-P without having asked for anything prints the page', sheets(await p.pdf()) >= 1)
    await p.press('Bokstäver', '.bk-tabs button')
    await p.press('Skriv ut', '#bk-letters button')
    c.ok('what there is to print', await p.js("[...document.querySelectorAll('#bk-print .bk-seg')][0].textContent"), 'DagensAllaValdaAffisch')
    await p.press('Skriv ut', '#bk-print button')
    await p.when('__said.printed.length === 1')
    first = await p.js('__said.printed[0]')
    c.ok('a sheet for the day', (first['kind'], first['pictures'] > 3), ('sheet', True))
    c.ok('of one paper or two', sheets(await p.pdf('today.pdf')), lambda n: n in (1, 2))

    await p.press('Skriv ut', '#bk-letters button')
    c.lacks('nothing about being asked where nobody asks', await p.text('#bk-print'), 'Tillåt')
    await p.press('Affisch')
    for k, name in enumerate(('Små', 'Stora', 'Siffror')):
        await p.press(name, '#bk-print button')
        await p.press('Skriv ut', '#bk-print button')
        await p.when(f'__said.printed.length === {k + 2}')
        c.ok(f'a poster on one paper: {name}', sheets(await p.pdf(f'poster-{k}.pdf')), 1)
        await p.press('Skriv ut', '#bk-letters button')
        await p.press('Affisch')
    await p.press('Valda')
    await p.press('Skriv ut', '#bk-print button')
    c.ok('nothing is printed before there is something to print', await p.js('__said.printed.length'), 4)
    await p.type('#bk-print-pick', 'åäö, Å')
    await p.press('Skriv ut', '#bk-print button')
    await p.when('__said.printed.length === 5')
    c.ok('those that were asked for', await p.js("[...document.querySelectorAll('#bk-paper [aria-label], #bk-paper svg')].length > 4"))
    # An iPad makes its papers after print() has come back, so they stay a while; then the next press puts them away.
    c.ok('the papers stay for the printer', await p.ev("document.documentElement.classList.contains('bk-printing')"))
    await asyncio.sleep(5.2 / driver.FAST)
    await p.press('Stora', '#bk-letters button')
    c.ok('the page is itself again', await p.js("[document.documentElement.classList.contains('bk-printing'), document.getElementById('bk-paper').childNodes.length]"), [False, 0])

    # Safari on an iPad asks back from the second print on, so the box says what to press. Not before the first.
    q = await c.page()
    await writer(q, letters=known('c', 2, 0))
    await q.ev("Object.defineProperty(navigator, 'standalone', { value: false, configurable: true }); Object.defineProperty(navigator, 'maxTouchPoints', { value: 5, configurable: true }); 1")
    await q.press('Bokstäver', '.bk-tabs button')
    await q.press('Skriv ut', '#bk-letters button')
    c.lacks('before the first print nothing is said', await q.text('#bk-print'), 'Tillåt')
    await q.press('Skriv ut', '#bk-print button')
    await q.when('__said.printed.length === 1')
    await q.press('Skriv ut', '#bk-letters button')
    c.has('before the second what to press', await q.text('#bk-print'), 'har blockerats från att skriva ut? Tryck på Tillåt.')
    c.lacks('and nothing stray in the box', await q.text('#bk-print'), 'null', 'undefined')


# ── For everybody ────────────────────────────────────────────────────────────

NAMELESS = """(() => [...document.querySelectorAll('button, a, input, textarea, [role=img], [role=tab], [role=radio]')].filter(e => e.getClientRects().length && !e.closest('header, footer, #menu')).filter(e => !(e.getAttribute('aria-label') || e.textContent.trim() || (e.labels && e.labels.length) || (e.querySelector('img') || {}).alt)).map(e => e.outerHTML.slice(0, 90)))()"""
TWICE = "(ids => ids.filter((id, i) => ids.indexOf(id) !== i))([...document.querySelectorAll('[id]')].map(e => e.id))"
SMALL_TARGETS = "[...document.querySelectorAll('#bk button, dialog[open] button')].filter(e => e.getClientRects().length && !e.classList.contains('bk-unseen')).map(e => [e.textContent.trim().slice(0, 20) || e.getAttribute('aria-label'), Math.round(e.getBoundingClientRect().width), Math.round(e.getBoundingClientRect().height)]).filter(q => q[1] < 38 || q[2] < 38)"
CONTRAST = """(() => {
  const rgb = t => (t.match(/[\\d.]+/g) || []).map(Number), lum = c => { const f = c.slice(0, 3).map(v => { v /= 255; return v <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4; }); return .2126 * f[0] + .7152 * f[1] + .0722 * f[2]; };
  const over = (a, b) => { const k = a[3] === undefined ? 1 : a[3]; return a.slice(0, 3).map((v, i) => v * k + b[i] * (1 - k)); };
  const ground = e => { const list = []; for (let n = e; n; n = n.parentElement) { const s = getComputedStyle(n), c = rgb(s.backgroundColor); if (s.backgroundImage !== 'none') return null; if (c.length && c[3] !== 0) { list.push(c); if (c[3] === undefined || c[3] === 1) break; } } return list.reverse().reduce((b, c) => over(c, b), [255, 255, 255]); };
  const bad = [];
  for (const e of document.querySelectorAll('#bk *, dialog[open] *')) {
    if (!e.getClientRects().length || ![...e.childNodes].some(n => n.nodeType === 3 && n.textContent.trim()) || e.closest('svg, [disabled], .bk-unseen, [aria-hidden=true]')) continue;
    const s = getComputedStyle(e), g = ground(e); if (!g) continue;
    const c = over(rgb(s.color), g), a = lum(c), b = lum(g), r = (Math.max(a, b) + .05) / (Math.min(a, b) + .05), big = parseFloat(s.fontSize) >= 24 || (parseFloat(s.fontSize) >= 18.6 && +s.fontWeight >= 700);
    if (r < (big ? 3 : 4.5)) bad.push(e.textContent.trim().slice(0, 24) + ' ' + r.toFixed(2));
  }
  return [...new Set(bad)];
})()"""


@part
async def everybody(c):
    for dark in (False, True):
        p = await c.page(*UPRIGHT)
        await p.dark(dark)
        await p.load()
        ink = await p.js(INK % json.dumps('hej'))
        d = await today(p)
        kim = {'who': 'Kim', 'checked': d - 9, 'letters': {ch: {'level': 3, 'due': d, 'last': d, 'good': 5, 'bad': 0, 'best': {'ink': ink[ch], 'stars': 3, 'day': d}, 'before': {'ink': ink[ch], 'way': 'other', 'kind': 'turn', 'day': d - 9}} for ch in 'hej'}, 'days': [d - 1], 'runs': [[d - 1, 12]]}
        tone = 'dark' if dark else 'light'
        c.ok(f'{tone}: the first page can be read', await p.js(CONTRAST), [])
        await p.load(kim)
        c.ok(f'the theme is {tone}', await p.ev("document.documentElement.dataset.theme"), tone)
        for name in ('I dag', 'Bokstäver', 'Skriv', 'Min handstil'):
            await p.press(name, '.bk-tabs button')
            c.ok(f'{tone}, {name}: everything can be read', await p.js(CONTRAST), [])
            if not dark:
                c.ok(f'{name}: everything has a name', await p.js(NAMELESS), [])
                c.ok(f'{name}: nothing is too small for a finger', await p.js(SMALL_TARGETS), [])
                c.ok(f'{name}: no id twice', await p.js(TWICE), [])
        for how, box_ in (('[aria-label="Inställningar"]', 'bk-settings'), ('[aria-label^="Om sidan"]', 'bk-help'), ('#bk-who', 'bk-writers')):
            await p.click(how)
            await p.when(f"document.getElementById('{box_}').open")
            c.ok(f'{tone}, {box_}: everything can be read', await p.js(CONTRAST), [])
            if not dark:
                c.ok(f'{box_}: everything has a name', await p.js(NAMELESS), [])
                c.ok(f'{box_}: nothing is too small for a finger', [q for q in await p.js(SMALL_TARGETS)], [])
                c.ok(f'{box_}: it fits', await p.js(f"(r => r.left >= 0 && r.right <= innerWidth && r.top >= 0 && r.bottom <= innerHeight)(document.getElementById('{box_}').getBoundingClientRect())"))
            await p.key('Escape')
            await p.when(f"!document.getElementById('{box_}').open")
        await p.press('I dag', '.bk-tabs button')
        await p.press('Börja', '#bk-today button')
        c.ok(f'{tone}: the exercise can be read', await p.js(CONTRAST), [])
        c.ok(f'{tone}: its paper is {tone}', await p.ev("(c => { const [r, g, b] = (getComputedStyle(c).backgroundColor.match(/[\\d.]+/g) || []).map(Number); return (r + g + b) / 3; })(document.querySelector('.bk-sheet'))"), lambda v: v < 90 if dark else v > 200)


@part
async def keys(c):
    """Without a pointer: what can be pressed can be reached and pressed."""
    p = await c.page()
    await writer(p)
    await p.press('Bokstäver', '.bk-tabs button')
    await p.ev("__hold(); document.querySelector('.bk-tile').focus()")
    await p.key('Enter')
    await p.when("(s => s && !!s.pad.film)(BK.inspect().stage)")
    await p.ev("[...document.querySelectorAll('#bk-acts button')].find(b => b.textContent.includes('Nu jag')).focus()")
    await p.key('Enter')
    await p.when("document.getElementById('bk-say-head').textContent === 'Följ spåret'")
    await p.ev('__go()')
    c.ok('a key presses', True)
    await p.key('Escape')
    await p.press('Bokstäver', '.bk-tabs button')
    await p.ev("[...document.querySelectorAll('#bk-letters button')].find(b => b.textContent.trim() === 'Skriv ut').focus()")
    await p.key('Enter')
    await p.when("document.getElementById('bk-print').open")
    c.ok('a box takes the focus', await p.ev("document.getElementById('bk-print').contains(document.activeElement)"))
    await p.ev("document.querySelector('#bk-print .bk-seg [aria-checked=true]').focus()")
    ticked = "[document.querySelector('#bk-print .bk-seg [aria-checked=true]').textContent, document.activeElement.textContent, document.querySelectorAll('#bk-print .bk-seg')[0].querySelectorAll('[aria-checked=true]').length]"
    c.ok('one is ticked', await p.js(ticked), ['Dagens', 'Dagens', 1])
    await p.key('ArrowRight')
    c.ok('an arrow ticks the next', await p.js(ticked), ['Alla', 'Alla', 1])
    await p.key('ArrowLeft', 2)
    c.ok('and goes round', await p.js(ticked), ['Affisch', 'Affisch', 1])
    await p.key('Escape')
    c.ok('and gives it back', await p.ev("document.activeElement.textContent.includes('Skriv ut')"))


@part
async def private(c):
    """Nothing that is written leaves the page."""
    p = await c.page()
    asked = []
    heard = p.heard

    def listen(r):
        if r['method'] == 'Network.requestWillBeSent':
            asked.append(r['params']['request']['url'])
        heard(r)
    p.heard = listen
    await writer(p, own=['hund'])
    c.ok('everything comes from the site itself', [u for u in asked if not u.startswith((driver.ORIGIN, 'data:', 'blob:'))], [])
    asked.clear()
    await p.press('Skriv', '.bk-tabs button')
    await p.press('Egna ord')
    await p.press('Börja skriva')
    await p.when("!!BK.inspect().stage")
    await p.write_word('hund')
    await p.when("document.querySelectorAll('.bk-meter').length")
    c.ok('and nothing is asked for while somebody writes', [u for u in asked if not u.startswith(('data:', 'blob:'))], [])


# ── Running them ─────────────────────────────────────────────────────────────

async def main():
    want = [a for a in sys.argv[1:] if not a.startswith('-')]
    if '--list' in sys.argv:
        print('\n'.join(PARTS))
        return 0
    odd = [w for w in want if w not in PARTS]
    if odd:
        print(f'no part called {", ".join(odd)}; there are {", ".join(PARTS)}')
        return 2
    browser = await driver.Browser().open()
    line, found, t0 = asyncio.Semaphore(TOGETHER), [], time.time()

    async def run(name):
        async with line:
            c, t = Checks(name, browser), time.time()
            try:
                await PARTS[name](c)
            except Exception as e:  # noqa: BLE001: whatever stops a part is what it found
                c.bad.append(f'{name}: stopped: {type(e).__name__}: {e}')
                if c.pages and driver.SHOTS:
                    await c.pages[-1].shot(f'stopped-{name}.png')
            await c.end()
            found.append(c)
            print(f"{'ok  ' if not c.bad else 'FAIL'}  {name}: {c.n} checks, {time.time() - t:.0f} s", flush=True)
            for b in c.bad:
                print('      ' + b, flush=True)

    await asyncio.gather(*[run(n) for n in (want or PARTS)])
    await browser.close()
    bad = sum(len(c.bad) for c in found)
    print(f'{sum(c.n for c in found)} checks in {time.time() - t0:.0f} s: ' + ('the page does what it says' if not bad else f'{bad} not as they should be'))
    return 1 if bad else 0


if __name__ == '__main__':
    sys.exit(asyncio.run(main()))
