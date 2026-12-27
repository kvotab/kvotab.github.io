#!/usr/bin/env python3
"""gronsaker.html as a parent uses it, in a real browser: a phone, a thumb and
a family round a table.

    python3 resources/tests/serve.py 8886 &
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" --headless=new --remote-debugging-port=9386 \\
        --mute-audio --user-data-dir=/some/empty/folder about:blank &
    python3 gronsaker/tests/test-ui.py             # all of it, five parts at a time
    python3 gronsaker/tests/test-ui.py press week  # some of it
    python3 gronsaker/tests/test-ui.py --list

In Safari's engine (on a Mac, with Apple's command line tools):

    python3 pylab/tests/webkit.py 9416 &
    GR_CDP_PORT=9416 python3 gronsaker/tests/test-ui.py

GR_TOGETHER says how many parts are run at a time, GR_ENOUGH after how many
faults a part stops, and driver.py's own settings hold here as well. Leaves the exit status 1 if anything is not as it should be.
"""
import asyncio
import base64
import functools
import json
import os
import re
import socket
import sys
import threading
import time
import types

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
sys.path[:0] = [os.path.dirname(os.path.abspath(__file__)), os.path.join(ROOT, 'resources', 'tests')]
import driver  # noqa: E402
import serve  # noqa: E402
from driver import eaten, family  # noqa: E402

TOGETHER = int(os.environ.get('GR_TOGETHER', '5'))
ENOUGH = int(os.environ.get('GR_ENOUGH', '0'))
TODAY, YESTERDAY, WEEK = '2026-12-25', '2026-12-24', '2026-W52'
PARTS = {}


def part(fn):
    PARTS[fn.__name__] = fn
    return fn


class Checks:
    """What a part found. A part has one page, or more, and closes them."""

    def __init__(self, name, browser):
        self.name, self.browser, self.n, self.bad, self.pages = name, browser, 0, [], []
        self.expected = []          # errors in the console that the part itself brought about
        self.over = False

    async def page(self, w=390, h=664, **more):
        p = await self.browser.page(w, h, **more)
        self.pages.append(p)
        return p

    def ok(self, what, got, want=True):
        self.n += 1
        good = got == want if not callable(want) else want(got)
        if not good:
            self.bad.append(f'{self.name}: {what}: {got!r}' + ('' if callable(want) else f', not {want!r}'))
            self.enough()
        return good

    def enough(self):
        if ENOUGH and len(self.bad) == ENOUGH and not self.over:
            raise RuntimeError('that is enough')

    def has(self, what, got, *want):
        """A text that holds these words."""
        self.n += 1
        for w in want:
            if not got or w not in got:
                self.bad.append(f'{self.name}: {what}: {got!r} does not say {w!r}')
                self.enough()
                return False
        return True

    async def soon(self, p, what, expr, want):
        """What a press is to bring about: asked for until it is so."""
        try:
            await p.when(f'JSON.stringify({expr}) === JSON.stringify({json.dumps(want)})')
        except TimeoutError:
            pass
        return self.ok(what, await p.js(expr), want)

    async def end(self):
        self.over = True
        for p in self.pages:
            self.ok('nothing went wrong in the page', [e for e in p.errors if not any(x in e for x in self.expected)], [])
            self.ok('no box of the browser\'s own', p.boxes, 0)
            await p.close()


# ── What several parts do ────────────────────────────────────────────────────

def ate(*who, day=TODAY):
    """What each of them has eaten that day."""
    return '[' + ', '.join(f"((GR.inspect().all.days['{day}'] || {{}})['{m}'] || [])" for m in who) + ']'


def texts(sel):
    return f"[...document.querySelectorAll({json.dumps(sel)})].filter(e => e.getClientRects().length).map(e => e.textContent.replace(/[\\s\\u00AD]+/g, m => m.includes('\\u00AD') ? '' : ' ').trim())"


# What was sent on: by the phone's own sheet, or, with a mouse, copied.
SENT = '[...__said.shared, ...__said.copied]'


def there(sel):
    return f"(e => !!e && e.getClientRects().length > 0)(document.querySelector({json.dumps(sel)}))"


def is_open(id):
    return f"document.getElementById('gr-{id}').open"


async def thumb(p):
    """Does the page take it for a phone? (The stand-in for Safari's engine has the mouse of a Mac, however small the window is.)"""
    return await p.ev("matchMedia('(pointer: coarse)').matches")


async def beside(p, ms=400):
    """Until so much time has gone by on the page's own clock: a second press is then a new one."""
    t = await p.ev('performance.now()')
    await p.when(f'performance.now() - {t} > {ms}')


async def gone(p):
    """The strip has come, if it was on its way, and gone again."""
    await p.when("!GR_BARS.due() && (document.getElementById('gr-given').hidden || (__late(), false))", 'the strip has gone')


async def shut(p, id, how='Escape'):
    if how == 'Escape':
        await p.key('Escape')
    else:
        await p.click(how)
    await p.when(f'!{is_open(id)}', f'{id} shut')


async def today(p):
    """Back to today, by the box that the day's name opens."""
    await p.click('.gr-day-name')
    await p.when(is_open('sheet'))
    await p.press('Till i dag')
    await p.when("GR.inspect().day === GR.app.today() && !" + is_open('sheet'), 'today again')


async def tab(p, name):
    await p.press(name, '.gr-tabs button')
    await p.when(f"[...document.querySelectorAll('.gr-tabs [aria-selected=true]')].map(b => b.textContent.trim()).join() === {json.dumps(name)}")


FITS = """(sel => [...document.querySelectorAll(sel)].filter(e => e.getClientRects().length).map(e => { const r = e.getBoundingClientRect(); return [e.id || e.className || e.tagName, Math.round(r.left), Math.round(r.top), Math.round(r.right), Math.round(r.bottom)]; }).filter(q => q[1] < -1 || q[2] < -1 || q[3] > innerWidth + 1 || q[4] > innerHeight + 1))(%s)"""


# ── The first time ───────────────────────────────────────────────────────────

@part
async def hello(c):
    p = await c.page()
    await p.load()
    c.ok('it asks who we are', await p.text('#gr-hello h3'), 'Vilka är ni?')
    c.ok('and shows nothing else', [await p.seen('#gr-home'), await p.seen('#gr-who'), await p.seen('#gr-given')], [False, False, False])
    c.ok('there is nothing to set yet', await p.seen('[data-on-click="gr:settings"]'), False)
    c.ok('nobody cannot begin', await p.ev("document.getElementById('gr-hello-go').disabled"))
    await p.type('#gr-who-0', 'Mamma')
    await p.key('Enter')
    await p.when("document.activeElement.id === 'gr-who-1'")
    await p.call('Input.insertText', {'text': 'Elsa'})
    await p.key('Enter')
    await p.when("document.activeElement.id === 'gr-who-2'", 'a third row after the second')
    c.ok('three rows, three animals', await p.ev("new Set([...document.querySelectorAll('.gr-member-animal')].map(b => b.getAttribute('aria-label'))).size"), 3)
    await p.click('.gr-member-animal', 1)
    await p.when(is_open('animals'))
    c.ok('twelve animals, and whose those are that somebody has', [await p.count('.gr-animal'), await p.js(texts('.gr-animal small'))], [12, ['Mamma', 'upptagen']])
    await p.press('Groda', '#gr-animals button')
    await p.when(f'!{is_open("animals")}')
    c.has('the row has the new animal', await p.ev("document.querySelectorAll('.gr-member-animal')[1].getAttribute('aria-label')"), 'Groda')
    await p.press('Börja odla')
    await p.when(there('#gr-home'))
    c.ok('nothing is left out that nobody has pressed away', await p.all('all.off'), [])
    c.ok('the family is there; the row left empty is nobody', await p.all('all.family.map(m => [m.name, m.animal, m.goal])'), [['Mamma', 'rav', 5], ['Elsa', 'groda', 5]])
    c.ok('a bed for each', await p.js(texts('.gr-bed')), ['MammaInget än', 'ElsaInget än'])
    c.ok('the week has its bingo card', await p.all(f"Object.keys(all.cards).join() + ' ' + all.cards['{WEEK}'].length"), f'{WEEK} 16')
    c.has('it says what to do', await p.text('.gr-firsttip'), 'Tryck på det ni har ätit.')
    c.ok('and now there is something to set', await p.seen('[data-on-click="gr:settings"]'))
    await p.click('.gr-bed[data-who="m1"], .gr-bed', 1)
    await p.when("GR.inspect().all.here.length === 1")
    c.ok('whoever has pressed an animal need not be told of it', await p.seen('.gr-firsttip'), False)
    await p.reload()
    c.ok('it is all there the next time', [await p.all('all.family.map(m => m.name)'), await p.seen('#gr-hello')], [['Mamma', 'Elsa'], False])

    # One alone: no question of who.
    q = await c.page()
    await q.load()
    await q.type('#gr-who-0', '  Kim  ')
    await q.press('Börja odla')
    await q.when(there('#gr-home'))
    c.ok('one alone is asked as one', await q.text('#gr-question'), 'Vad har du ätit i dag?')
    await q.veg('gurka')
    await q.when(there('#gr-given'))
    c.ok('and given no heads to choose among', [await q.count('.gr-given-who'), await q.count('.gr-everyone:not([hidden])'), await q.text('.gr-given-text')], [0, 0, 'Gurkauppskrivet'])


@part
async def begin(c):
    """What the first page asks besides who we are, and what it says to whoever has an iPhone."""
    p = await c.page()
    await p.load()
    halves = "[...document.querySelectorAll('.gr-hello-off [data-half]')].map(b => [b.textContent.trim(), b.getAttribute('aria-pressed')])"
    c.ok('nuts and seeds are in it until somebody says otherwise', await p.js(halves), [['Nötter', 'true'], ['Frön', 'true']])
    for half, want in (('gnotter', ['false', 'true']), ('gfron', ['false', 'false']), ('gfron', ['false', 'true'])):
        await p.click(f'[data-half={half}]')
        await c.soon(p, f'a press on {half}', halves + '.map(b => b[1])', want)
        await beside(p)
    await p.type('#gr-who-0', 'Mamma')
    await p.press('En till')
    c.ok('it is so still when a name has been written and a row has come', await p.js(halves + '.map(b => b[1])'), ['false', 'true'])
    await p.press('Börja odla')
    await p.when(there('#gr-home'))
    c.ok('and in the garden', await p.all('all.off'), ['gnotter'])
    c.ok('there is no nut on the first card either', await p.js(f"GR.inspect().all.cards['{WEEK}'].filter(k => ['t:not', 't:nottva'].includes(k) || (GR_VEG.BY[k.slice(2)] || {{}}).group === 'notter')"), [])
    c.ok('the last drawer has seeds in it', await p.js("[...document.querySelectorAll('.gr-drawer')].map(b => b.getAttribute('aria-label'))"), ['Grönsaker', 'Frukt', 'Bär', 'Frön'])
    if c.browser.kind in ('WebKit', 'Firefox'):
        return
    for what, agent, home, want in (('an iPhone', 'iPhone', False, True), ('an iPhone, from its home screen', 'iPhone', True, False), ('another phone', 'Linux armv81', False, False)):
        q = await c.page()
        await q.call('Emulation.setUserAgentOverride', {'userAgent': f'Mozilla/5.0 ({agent}) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148', 'platform': agent})
        if home:
            await q.call('Page.addScriptToEvaluateOnNewDocument', {'source': "Object.defineProperty(navigator, 'standalone', { get: () => true })"})
        await q.load()
        c.ok(f'{what}: that the page is to be put on the home screen first', await q.seen('.gr-hello-home'), want)
        if want:
            c.ok(f'{what}: that is seen before anybody has written a name', await q.js("[...document.querySelectorAll('.gr-hello-home, #gr-who-0')].map(e => e.getBoundingClientRect()).every((r, i, l) => r.bottom <= innerHeight && (!i || r.top >= l[0].bottom))"))


@part
async def later(c):
    """Whoever takes up the phone after a while means everybody, and today."""
    p = await c.page()
    three = family('Mamma', 'Elsa', 'Nils', here=['m2'], days=eaten(f'{TODAY}: m2 gurka'))
    for away, want in ((5, ['m2']), (29, ['m2']), (31, []), (700, []), (None, [])):
        await p.load(three, away=away)
        c.ok(f'opened {away} minutes after it was left', await p.all('all.here'), want)
    await p.load({**three, 'days': {}}, away=5)
    c.ok('nothing noted yet today: everybody', await p.all('all.here'), [])

    # The same when the page was only out of sight.
    now = '[GR.inspect().all.here, GR.inspect().day]'

    async def aside(p, until, then=None):
        look = "(h => { Object.defineProperty(document, 'hidden', { value: h, configurable: true }); document.dispatchEvent(new Event('visibilitychange')); return 1; })(%s)"
        await p.ev(look % 'true')
        await p.ev(f"__day('{until}')")
        await p.ev(look % 'false')

    q = await c.page()
    await q.load(three, away=1)
    await q.ev(f"(GR.app.setDay('{YESTERDAY}'), 1)")
    await aside(q, '2026-12-25T12:40:00')
    c.ok('a short while out of sight changes nothing', await q.js(now), [['m2'], YESTERDAY])
    await q.type('#gr-find', 'Elsa åt mo')
    await aside(q, '2026-12-25T13:30:00')
    c.ok('nor does a long one when something is half written', [await q.js(now), await q.ev("document.getElementById('gr-find').value")], [[['m2'], YESTERDAY], 'Elsa åt mo'])
    await q.click('.gr-clear')
    await aside(q, '2026-12-25T18:10:00')
    await c.soon(q, 'at supper it asks what all of them have had today', f"[...{now}, document.getElementById('gr-question').textContent]", [[], TODAY, 'Vad har alla ätit i dag?'])


# ── To note ──────────────────────────────────────────────────────────────────

@part
async def press(c):
    p = await c.page()
    await p.load(family('Mamma', 'Elsa', 'Nils'))
    c.ok('the question is about everybody', await p.text('#gr-question'), 'Vad har alla ätit i dag?')
    c.ok('without a scroll one sees whom it is about and what to press', await p.js("[...document.querySelectorAll('.gr-usual .gr-tile')].slice(0, 4).every(t => t.getBoundingClientRect().bottom < document.querySelector('.gr-tabs').getBoundingClientRect().top)"))
    await p.veg('gurka')
    await c.soon(p, 'one press gives it to all of them', ate('m1', 'm2', 'm3'), [['gurka']] * 3)
    c.ok('it stands in every bed', [await p.count('.gr-bed .gr-plant'), await p.js(texts('.gr-plank-sum'))], [3, ['1 av 5'] * 3])
    tile = "(t => [t.getAttribute('aria-pressed'), t.getAttribute('aria-label'), t.classList.contains('is-on'), !!t.querySelector('.gr-tile-all'), t.querySelectorAll('.gr-mini').length])(document.querySelector('.gr-usual [data-veg=gurka]'))"
    c.ok('the tile is ticked', await p.js(tile), ['true', 'Gurka: alla har ätit', True, True, 0])
    c.ok('the strip says so', await p.js(texts('.gr-given-text')), ['Gurkatill alla'])
    c.ok('and a voice', await p.text('#gr-say'), 'Gurka till alla')
    c.has('it is in the harvest of the day', await p.text('.gr-harvest'), 'Gurka')
    await p.click('.gr-given-who [data-who="m2"]')
    await c.soon(p, 'a press on a head in the strip takes it from her alone', ate('m1', 'm2', 'm3'), [['gurka'], [], ['gurka']])
    c.ok('the tile shows who', await p.js(tile), ['mixed', 'Gurka: Mamma och Nils har ätit', False, False, 2])
    c.ok('the strip too', await p.js(texts('.gr-given-text')), ['Gurkatill Mamma och Nils'])
    await beside(p)
    await p.veg('gurka')
    await c.soon(p, 'the next press gives it to whoever has not got it', ate('m1', 'm2', 'm3'), [['gurka']] * 3)
    await beside(p)
    await p.veg('gurka')
    await c.soon(p, 'and one more takes it back from all', ate('m1', 'm2', 'm3'), [[], [], []])
    c.ok('nothing is left of it', [await p.all('Object.keys(all.days).length'), await p.js(texts('.gr-given-text')), await p.seen('.gr-harvest')], [0, ['Gurkaborttaget'], False])
    await p.click('.gr-given-undo')
    await c.soon(p, 'Ångra gives it back', ate('m1', 'm2', 'm3'), [['gurka']] * 3)
    c.ok('and the strip is gone', await p.seen('#gr-given'), False)
    await p.veg('tomat')
    await c.soon(p, 'the next is noted after the first', ate('m1'), [['gurka', 'tomat']])
    await p.click('.gr-given-undo')
    await c.soon(p, 'and put back by itself', ate('m1', 'm2'), [['gurka'], ['gurka']])
    await p.click('.gr-got[data-got="gurka"]')
    await p.when(there('#gr-given'))
    c.ok('a press on the harvest shows whose it is, with nothing to put back', [await p.js("[...document.querySelectorAll('.gr-given-who [aria-pressed]')].map(b => b.getAttribute('aria-pressed'))"), await p.count('.gr-given-undo')], [['true'] * 3, 0])
    await p.ev('__late()')
    await p.when("document.getElementById('gr-given').hidden", 'the strip goes away by itself')
    c.ok('the strip is gone after a while', await p.seen('#gr-given'), False)
    await p.veg('tomat')
    await c.soon(p, 'a tomato for all', ate('m1', 'm2'), [['gurka', 'tomat']] * 2)
    await p.ev('(__late(), __hold(1000), 1)')
    c.ok('it fades before it goes', await p.js("[...document.getElementById('gr-given').classList].includes('is-going')"), True)
    await p.click('.gr-given-undo')
    await c.soon(p, 'and a finger that was on its way still finds Ångra', ate('m1', 'm2'), [['gurka'], ['gurka']])
    await p.ev('__go()')
    await p.veg('tomat')
    await c.soon(p, 'and once more', ate('m1', 'm2'), [['gurka', 'tomat']] * 2)
    await p.ev('(__late(), __hold(1000), 1)')
    await p.click('.gr-given-who [data-who="m2"]')
    await c.soon(p, 'a head as well', ate('m1', 'm2'), [['gurka', 'tomat'], ['gurka']])
    await p.ev('__go()')
    c.ok('and then the strip stays', await p.js("(e => [e.hidden, e.classList.contains('is-going')])(document.getElementById('gr-given'))"), [False, False])
    at = json.loads(await p.spot('.gr-given-undo'))
    t = await p.ev('(__late(), __hold(1000), performance.now())')
    await p.push(*at, until=f'(__go(), performance.now() > {t} + 900)')
    await c.soon(p, 'a slow finger, that came down while it faded and is lifted long after, undoes too', ate('m1', 'm2'), [['gurka']] * 2)


@part
async def who(c):
    p = await c.page()
    await p.load(family('Mamma', 'Elsa', 'Nils'))
    await p.click('.gr-bed[data-who="m2"]')
    await c.soon(p, 'with everybody meant, a press on one means that one alone', 'GR.inspect().all.here', ['m2'])
    c.ok('the question says so', await p.text('#gr-question'), 'Vad har Elsa ätit i dag?')
    c.ok('her bed stands out', await p.js("[...document.querySelectorAll('.gr-bed')].map(b => [b.getAttribute('aria-pressed'), b.classList.contains('is-out')])"), [['false', True], ['true', False], ['false', True]])
    await p.veg('morot')
    await c.soon(p, 'the next press is hers', ate('m1', 'm2', 'm3'), [[], ['morot'], []])
    await p.click('.gr-bed[data-who="m3"]')
    await c.soon(p, 'when something has been noted for her, a press on him means him and not both', 'GR.inspect().all.here', ['m3'])
    await p.click('.gr-bed[data-who="m2"]')
    await c.soon(p, 'one more right after is added', 'GR.inspect().all.here', ['m3', 'm2'])
    c.ok('and named', await p.text('#gr-question'), 'Vad har Elsa och Nils ätit i dag?')
    await p.veg('morot')
    await c.soon(p, 'only he lacked it', ate('m1', 'm2', 'm3'), [[], ['morot'], ['morot']])
    await p.click('.gr-bed[data-who="m2"]')
    await c.soon(p, 'one of the two that something was just noted for: now it is about that one', 'GR.inspect().all.here', ['m2'])
    await p.click('.gr-bed[data-who="m3"]')
    await p.click('.gr-bed[data-who="m1"]')
    await c.soon(p, 'all of them ticked is everybody', 'GR.inspect().all.here', [])
    c.ok('and called that', await p.text('#gr-question'), 'Vad har alla ätit i dag?')
    c.ok('nobody is dimmed', await p.count('.gr-bed.is-out, .gr-bed.is-in'), 0)
    await p.click('.gr-bed[data-who="m1"]')
    await p.when("GR.inspect().all.here.join() === 'm1'")
    await p.press('Välj alla')
    await c.soon(p, 'Välj alla', 'GR.inspect().all.here', [])
    # With the garden out of sight the heads are at the top.
    c.ok('no bar while the garden is seen', await p.seen('#gr-who'), False)
    await p.drawer('gront')
    await p.ev("document.querySelector('.gr-shelf .gr-tile[data-veg=blomkal]').scrollIntoView({ block: 'center' })")
    await p.when(there('#gr-who'), 'the heads at the top')
    await p.click('#gr-who [data-who="m3"]')
    await c.soon(p, 'a head in the bar', 'GR.inspect().all.here', ['m3'])
    c.ok('the bar says who has something noted, and not how much', await p.js("[...document.querySelectorAll('#gr-who .gr-headbtn')].map(b => [b.textContent, !!b.querySelector('.gr-headtick.is-noted')])"), [['', False], ['', True], ['', True]])
    await p.veg('blomkal', '.gr-shelf')
    await c.soon(p, 'only he', ate('m1', 'm2', 'm3'), [[], ['morot'], ['morot', 'blomkal']])
    await p.press('Alla', '#gr-who button')
    await c.soon(p, 'Alla', 'GR.inspect().all.here', [])
    await tab(p, 'Veckan')
    c.ok('on another tab there is no bar', await p.seen('#gr-who'), False)


OVER = "((a, b) => !(a.bottom <= b.top + 1 || b.bottom <= a.top + 1 || a.right <= b.left + 1 || b.right <= a.left + 1))"
HIDES = "(bar => [...document.querySelectorAll('#gr button, #gr input')].filter(e => !bar.contains(e) && e.getClientRects().length && %s(bar.getBoundingClientRect(), e.getBoundingClientRect())).map(e => e.id || e.textContent.trim().slice(0, 20)))(document.getElementById('gr-given'))" % OVER
UP = "(e => !e.hidden && !e.getAnimations().length)(document.getElementById('gr-given'))"
SIX = ('Mamma', 'Pappa', 'Elsa', 'Nils', 'Mormor', 'Bo')


@part
async def strip(c):
    """The strip comes where it hides nothing that is pressed."""
    async def over_the_question(w, h, n):
        at = f'{n} at {w}×{h}'
        p = await c.page(w, h, touch=w < 1000)
        await p.load(family(*SIX[:n]))
        await p.veg('gurka', '.gr-usual')
        await p.when(UP, 'the strip')
        c.ok(f'{at}: it comes over the question', await p.ev("document.getElementById('gr-given').parentNode.id"), 'gr-askrow')
        c.ok(f'{at}: it hides nothing that one presses', await p.js(HIDES), [])
        await p.when("getComputedStyle(document.getElementById('gr-question')).opacity === '0'", 'the question gives way')
        c.ok(f'{at}: every head is there whole', await p.js("(who => { const a = who.getBoundingClientRect(); return [...who.children].filter(b => { const r = b.getBoundingClientRect(); return r.left < a.left - 1 || r.right > a.right + 1 || r.width < 38 || r.height < 44; }).length; })(document.querySelector('.gr-given-who'))"), 0)
        c.ok(f'{at}: there is room for every name', await p.js("(b => { b.style.overflowWrap = 'normal'; return GR_VEG.VEG.filter(v => { b.textContent = v.shown; return b.scrollWidth > b.clientWidth; }).map(v => v.name); })(document.querySelector('.gr-given-text b'))"), [])
        await p.ev('__late()')
        await p.when("document.getElementById('gr-given').hidden && getComputedStyle(document.getElementById('gr-question')).opacity === '1'", 'and comes back')

    async def lower_edge(w, h, n):
        """With the question out of sight."""
        at = f'{n} at {w}×{h}, further down'
        p = await c.page(w, h, touch=w < 1000)
        await p.load(family(*SIX[:n], days=eaten(f'{TODAY}: ' + '; '.join(f'm{i + 1} gurka tomat majs gullok' for i in range(n)))))
        await p.drawer('gront')
        # The lowest row that the thumb reaches: the strip will come over it.
        row = await p.js("""(() => {
          const box = document.getElementById('gr-content'), bar = document.querySelector('.gr-tabs'), foot = Math.min(box.getBoundingClientRect().bottom, getComputedStyle(bar).position === 'fixed' ? bar.getBoundingClientRect().top : 1e9);
          const one = document.querySelector('.gr-shelf [data-veg=blomkal]'), mid = e => { const r = e.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; };
          box.scrollTop += mid(one)[1] - foot + 10;
          return [...one.parentNode.children].filter(e => e.dataset.veg && Math.abs(mid(e)[1] - mid(one)[1]) < 3).map(e => [e.dataset.veg, ...mid(e)]);
        })()""")
        await p.when(there('#gr-who'))
        first, second, third = row[:3]
        noted = lambda id: f"{ate('m1')}[0].includes('{id}')"
        # (The page is told of a scroll with the next frame, and takes no press just after one: told of it with the clock
        # stopped it would never take one again.)
        await p.still()
        await p.when('GR_DOM.settled()')
        await p.ev("(__hold(), window.__clicks = 0, addEventListener('click', () => { __clicks++; }, true), 1)")

        async def push(x, y):
            n = await p.ev('__clicks')
            await p.push(x, y)
            await p.when(f'__clicks > {n}', 'the press has come to the page')

        for id, x, y in (first, second):
            await push(x, y)
            await c.soon(p, f'{at}: {id} is noted', noted(id), True)
        c.ok(f'{at}: as long as somebody goes on nothing comes in the way', await p.seen('#gr-given'), False)
        # The clock is made to stand still in the very step that shows it: what is pressed just then was aimed at a moment before.
        # (Any later, and on a computer that gives the browser no time that moment is over before anybody has pressed.)
        await p.ev("""(bar => {
          Object.defineProperty(bar, 'hidden', { configurable: true, get: () => bar.hasAttribute('hidden'), set: v => { bar.toggleAttribute('hidden', v); if (!v) { delete bar.hidden; __hold(); } } });
          __go(); return 1;
        })(document.getElementById('gr-given'))""")
        await p.when("!document.getElementById('gr-given').hidden", 'the strip, when nobody has pressed anything for a moment')
        c.ok(f'{at}: it is at the lower edge', await p.ev("document.getElementById('gr-given').parentNode.id"), '')
        # (Now, while the clock stands still: later the line may have gone by itself, and one that has gone hides nothing.)
        c.ok(f'{at}: the line that says they have reached their goal is there, and does not hide the heads', await p.js(f"(t => [t.hidden, t.textContent.includes('har nått'), {OVER}(t.getBoundingClientRect(), document.getElementById('gr-who').getBoundingClientRect())])(document.getElementById('gr-toast'))"), [False, True, False])
        await p.when(f"{UP} && document.querySelector('.gr-shelf [data-veg=\"{second[0]}\"]').getBoundingClientRect().bottom <= document.getElementById('gr-given').getBoundingClientRect().top", 'what was pressed goes clear of the strip')
        await push(*third[1:])
        await c.soon(p, f'{at}: a press just then is for what stood there', noted(third[0]), True)
        c.ok(f'{at}: and for nothing else', [len((await p.js(ate('m1')))[0]), await p.ev(is_open('packet'))], [7, False])
        other, x, y = await p.js("""(() => {
          const box = document.getElementById('gr-content'), top = document.getElementById('gr-who').getBoundingClientRect().bottom, foot = document.getElementById('gr-given').getBoundingClientRect().top;
          box.scrollTop -= 260;
          const [t, r] = [...document.querySelectorAll('.gr-shelf [data-veg]:not(.is-on)')].map(t => [t, t.getBoundingClientRect()]).find(([, r]) => r.height && r.top > top + 4 && r.bottom < foot - 4);
          return [t.dataset.veg, r.left + r.width / 2, r.top + r.height / 2];
        })()""")
        await push(x, y)
        await c.soon(p, f'{at}: but whoever has moved the day themselves has aimed at what lies there now', f"(l => [l.length, l.includes('{other}')])({ate('m1')}[0])", [8, True])
        await p.ev('__go()')
        await p.when('!GR_BARS.young()')
        await p.when(there('#gr-given'))
        await p.click('.gr-given-text')
        await p.when(is_open('packet'), 'after that the strip answers for itself')

    async def without_a_hold():
        """A browser that lets everything slide down when something grows above it: an older phone. So nothing may grow there."""
        p = await c.page()
        await p.load(family(*SIX[:4]))
        await p.drawer('gront')
        await p.ev("(e => { e.style.overflowAnchor = 'none'; document.querySelector('.gr-shelf [data-veg=blomkal]').scrollIntoView({ block: 'center' }); })(document.getElementById('gr-content'))")
        top = "document.querySelector('.gr-shelf [data-veg=blomkal]').parentNode.getBoundingClientRect().top"      # (the tile itself gives way a little to the finger)
        a = await p.ev(top)
        await p.veg('blomkal', '.gr-shelf')
        await p.when(there('.gr-harvest'), "the day's harvest has come")
        c.ok('an older phone: what was pressed stays under the finger', await p.ev(top) - a, lambda moved: abs(moved) < 1.5)

    await asyncio.gather(*[over_the_question(*s) for s in ((390, 664, 4), (375, 548, 4), (360, 560, 5), (320, 568, 4), (390, 664, 6), (1280, 860, 4))],
                         *[lower_edge(*s) for s in ((390, 664, 4), (360, 560, 6), (1280, 760, 4))], without_a_hold())


@part
async def undo(c):
    """Ångra puts back what was changed and nothing else."""
    p = await c.page()
    await p.load(family('Mamma', 'Elsa', 'Nils', days=eaten(f'{TODAY}: m2 gurka lok')))
    c.ok('a vegetable that the page does not know stays where it is', await p.js(ate('m2')), [['gurka', 'lok']])
    await p.veg('gurka')
    await c.soon(p, 'the two who lacked it', ate('m1', 'm2', 'm3'), [['gurka'], ['gurka', 'lok'], ['gurka']])
    await p.click('.gr-given-undo')
    await c.soon(p, 'she had it before and keeps it', ate('m1', 'm2', 'm3'), [[], ['gurka', 'lok'], []])
    for want in ([['gurka'], ['gurka', 'lok'], ['gurka']], [[], ['lok'], []]):
        await beside(p)
        await p.veg('gurka')
        await p.when(f"JSON.stringify({ate('m1', 'm2', 'm3')}) === '{json.dumps(want, separators=(',', ':'))}'")
    await p.click('.gr-given-undo')
    await c.soon(p, 'what was taken back comes back as well', ate('m1', 'm2', 'm3'), [['gurka'], ['lok', 'gurka'], ['gurka']])
    # Whatever has been pressed in the strip since.
    q = await c.page()
    await q.load(family('Mamma', 'Elsa', 'Nils', days=eaten(f'{TODAY}: m2 tomat'), here=['m2']))
    await q.veg('gurka')
    await q.click('.gr-given-who [data-who="m3"]')
    await c.soon(q, 'he had some too', ate('m1', 'm2', 'm3'), [[], ['tomat', 'gurka'], ['gurka']])
    await q.click('.gr-given-undo')
    await c.soon(q, 'Ångra takes it back from both', ate('m1', 'm2', 'm3'), [[], ['tomat'], []])
    await q.click('.gr-bed[data-who="m2"]')
    await q.when('!GR.inspect().all.here.length')
    await q.veg('tomat')
    await q.click('.gr-given-who [data-who="m2"]')
    await c.soon(q, 'not she after all', ate('m1', 'm2', 'm3'), [['tomat'], [], ['tomat']])
    await q.click('.gr-given-undo')
    await c.soon(q, 'she keeps what she had before', ate('m1', 'm2', 'm3'), [[], ['tomat'], []])
    # Several at once.
    await q.type('#gr-find', 'Alla åt morot, tomat och majs')
    await q.press('Skriv upp 3 sorter')
    await c.soon(q, 'three sorts', ate('m1', 'm2', 'm3'), [['morot', 'tomat', 'majs'], ['tomat', 'morot', 'majs'], ['morot', 'tomat', 'majs']])
    await q.click('.gr-given-undo')
    await c.soon(q, 'all of it goes again, but not what she had before', ate('m1', 'm2', 'm3'), [[], ['tomat'], []])
    # What was noted belongs to its day, and so does Ångra.
    await p.veg('majs')
    await p.when("(GR.inspect().all.days['%s'].m3 || []).includes('majs')" % TODAY)
    await p.click('.gr-day-step')
    await c.soon(p, 'another day hides the strip', "[GR.inspect().day, document.getElementById('gr-given').hidden]", [YESTERDAY, True])
    c.ok('what was noted stays on its day', await p.js(ate('m1', 'm3')), [['gurka', 'majs'], ['gurka', 'majs']])


# ── To write ─────────────────────────────────────────────────────────────────

@part
async def slip(c):
    """What was given by mistake and taken back at once is no news."""
    p = await c.page()
    await p.load(family('Mamma', 'Elsa', days=eaten(' | '.join(f'2026-12-{d}: m1 gurka' for d in (18, 19, 20, 21)))))
    news = "__said.toasts.filter(t => t.startsWith('Ny sort!')).length"
    await p.drawer('gront')
    at = json.loads(await p.spot('.gr-shelf .gr-tile[data-veg="kalrabbi"]'))
    await p.ev('__hold()')
    await p.push(*at)
    await c.soon(p, 'a sort that they have not had', ate('m1'), [['kalrabbi']])
    await p.ev('__hold(500)')
    await p.push(*at)
    await c.soon(p, 'taken back while it is on its way', ate('m1'), [[]])
    await p.ev('__go()')
    await beside(p, 1500)
    c.ok('nothing is said of a new sort', await p.ev(news), 0)
    await p.push(*at)
    await p.when(f'{news} > 0', 'but it is when they do have it')


@part
async def sentence(c):
    p = await c.page()
    await p.load(family('Mamma', 'Elsa', 'Nils'))
    await p.type('#gr-find', 'Elsa åt morot och gurka, Nils åt ärtor')
    await c.soon(p, 'what was read is shown first', texts('.gr-read li'), ['MorotElsa', 'GurkaElsa', 'ÄrterNils'])
    c.ok('and nothing is noted yet', await p.all('Object.keys(all.days).length'), 0)
    c.ok('the tiles are out of the way', await p.seen('.gr-rest'), False)
    await p.press('Skriv upp 3 sorter')
    await c.soon(p, 'each gets their own', ate('m1', 'm2', 'm3'), [[], ['morot', 'gurka'], ['arter']])
    c.ok('the field is empty and the tiles are back', [await p.ev("document.getElementById('gr-find').value"), await p.seen('.gr-rest')], ['', True])
    c.ok('the strip counts them, and says to whom something went', [await p.js(texts('.gr-given-text')), await p.count('.gr-given-who')], [['3 sortertill Elsa och Nils'], 0])
    await p.click('.gr-given-undo')
    await c.soon(p, 'one press puts all of it back', 'Object.keys(GR.inspect().all.days).length', 0)
    await p.type('#gr-find', 'morot, potatis och majs')
    await c.soon(p, 'without a name it is for all', texts('.gr-read li'), ['Morotalla', 'Majsalla'])
    c.has('potatoes are spoken of', await p.text('.gr-preview'), 'Potatis')
    await p.key('Enter')
    await p.when("document.getElementById('gr-find').value === ''")
    await c.soon(p, 'Enter notes it', ate('m1', 'm3'), [['morot', 'majs']] * 2)
    await p.type('#gr-find', 'morot, majs')
    await c.soon(p, 'what stands there already has a tick', f"[document.querySelectorAll('.gr-read li.is-done .gr-tile-all').length, {there('#gr-read-go')}, {texts('.gr-preview > p')}]", [2, False, ['Det är redan uppskrivet.']])
    await p.key('Enter')
    await p.when("__said.toasts.includes('Det är redan uppskrivet.') && !document.getElementById('gr-find').value")
    c.ok('and is not taken back', await p.js(ate('m1')), [['morot', 'majs']])
    await p.type('#gr-find', 'gurka och bönor')
    await p.when(there('.gr-unknown'))
    c.has('a word that may be several is asked about', await p.text('.gr-unknown'), 'Vilka bönor var det?', 'Gröna bönor')
    await p.press('Gröna bönor', '.gr-unknown button')
    await p.press('Kidneybönor', '.gr-unknown button')
    await p.press('Klar', '.gr-unknown button')
    await c.soon(p, 'and the answer is put in, be it one or two', texts('.gr-read li'), ['Gurkaalla', 'Gröna bönoralla', 'Kidneybönoralla'])
    if p.touch and c.browser.kind not in ('WebKit', 'Firefox'):
        c.ok('a phone\'s keyboard is not brought up over it', await p.ev("document.activeElement.id"), lambda on: on != 'gr-find')
    await p.click('#gr-find')
    await p.when("document.activeElement.id === 'gr-find'")
    await p.key('Escape')
    await c.soon(p, 'Escape empties the field', "document.getElementById('gr-find').value", '')
    await p.type('#gr-find', 'Alla åt tacos')
    await p.press('Tacos: vad var det i?')
    await p.when(is_open('sheet'))
    c.ok('a dish asks what was in it', await p.text('#gr-sheet-title'), 'Tacos')
    await shut(p, 'sheet')
    for text, want in (('Elsa', 'Fortsätt skriva, till exempel ”Elsa åt morot och gurka”.'), ('Elsa åt', 'Fortsätt skriva, till exempel ”Elsa åt morot och gurka”.'), ('Elsa åt potatis', lambda t: t and t.startswith('Potatis') and 'Fortsätt' not in t)):
        await p.type('#gr-find', text)
        await p.when(there('.gr-preview, .gr-found > .gr-dim'))
        c.ok(f'”{text}”: what there is to say of it', await p.text('.gr-found'), want)
    # One sort out of a sentence is as if its tile had been pressed: the heads are there to change it by.
    await p.type('#gr-find', 'Nils åt broccoli')
    await p.press('Skriv upp')
    await c.soon(p, 'one sort, for one', ate('m1', 'm2', 'm3'), [['morot', 'majs'], ['morot', 'majs'], ['morot', 'majs', 'broccoli']])
    c.ok('the strip has its name and the heads', [await p.js(texts('.gr-given-text')), await p.js("[...document.querySelectorAll('.gr-given-who [aria-pressed]')].map(b => b.getAttribute('aria-pressed'))")], [['Broccolitill Nils'], ['false', 'false', 'true']])
    await p.click('.gr-given-who [data-who="m2"]')
    await c.soon(p, 'and she had some too', ate('m2'), [['morot', 'majs', 'broccoli']])


@part
async def unknown(c):
    """Somebody that nobody is called, and a vegetable that the page does not have."""
    p = await c.page()
    await p.load(family('Mamma', 'Elsa', 'Nils'))
    read, field = texts('.gr-read li'), "document.getElementById('gr-find').value"
    await p.type('#gr-find', 'Elsa åt morot och gurka, pappa åt broccoli')
    await c.soon(p, 'what he ate is nobody else\'s', read, ['MorotElsa', 'GurkaElsa'])
    c.has('it is asked who that is', await p.text('.gr-unknown'), 'Vem är ”pappa”?')
    c.ok('one of these, or nobody here', await p.js(texts('.gr-unknown button')), ['Mamma', 'Elsa', 'Nils', 'Någon annan'])
    await p.press('Nils', '.gr-unknown button')
    await c.soon(p, 'all of it is read again with the answer', read, ['MorotElsa', 'GurkaElsa', 'BroccoliNils'])
    c.ok('what was written stands as it was', await p.ev(field), 'Elsa åt morot och gurka, pappa åt broccoli')
    c.has('and it is said whom it was taken for', await p.text('.gr-called'), '”pappa” är Nils.')
    await p.press('Skriv upp 3 sorter')
    await c.soon(p, 'each has their own', ate('m1', 'm2', 'm3'), [[], ['morot', 'gurka'], ['broccoli']])
    await p.type('#gr-find', 'Elsa åt lök, Johan åt majs')
    await p.when(there('.gr-unknown'))
    c.has('one who is no relation', await p.text('.gr-unknown'), 'Ingen i familjen heter ”Johan”. Vem menar du?')
    await p.press('Någon annan', '.gr-unknown button')
    await c.soon(p, 'somebody who is not here is of no concern', f"[{there('.gr-unknown')}, {read}]", [False, ['Gul lökElsa']])
    await p.press('Skriv upp')
    await c.soon(p, 'and then there is nothing left to do', f"[{field}, {ate('m2')}[0].includes('gullok')]", ['', True])
    await p.type('#gr-find', 'jag åt okra')
    await p.when(there('.gr-unknown'))
    c.ok('a whole sentence is not the name of a vegetable', await p.js(texts('.gr-unknown p')), ['Vem är ”jag”?', 'Hittar ingen sort som heter ”okra”.'])
    await p.click('.gr-clear')

    # One of their own in the middle of a sentence: nothing of the sentence is lost, and nothing noted before it is meant to be.
    p = await c.page()
    await p.load(family('Mamma', 'Elsa', 'Nils'))
    await p.type('#gr-find', 'Elsa åt okra och morot, Nils åt majs')
    await c.soon(p, 'the rest is read', read, ['MorotElsa', 'MajsNils'])
    c.has('and it is said what is not', await p.text('.gr-unknown'), 'Hittar ingen sort som heter ”okra”.')
    await p.press('En egen sort', '.gr-unknown button')
    await p.when(is_open('sheet'))
    c.ok('it has its name, and is to be saved, not noted', [await p.ev("document.getElementById('gr-own-field').value"), await p.js(texts('#gr-sheet .gr-btn-go'))], ['Okra', ['Spara']])
    await p.press('Spara', '#gr-sheet button')
    await c.soon(p, 'it is theirs', 'GR.inspect().all.own.map(o => o.name)', ['Okra'])
    c.ok('the sentence is there, with its name in it', await p.ev(field), 'Elsa åt Okra och morot, Nils åt majs')
    c.ok('nothing has been noted', await p.all('Object.keys(all.days).length'), 0)
    c.ok('each of the three is read', await p.js(read), ['OkraElsa', 'MorotElsa', 'MajsNils'])
    own = await p.all('all.own[0].id')
    await p.press('Skriv upp 3 sorter')
    await c.soon(p, 'and then it is noted', ate('m1', 'm2', 'm3'), [[], [own, 'morot'], ['majs']])
    # What it is called may be there already.
    await p.type('#gr-find', 'Elsa åt grönkurka och tomat')
    await p.press('En egen sort', '.gr-unknown button')
    await p.when(is_open('sheet'))
    await p.type('#gr-own-field', 'Gurka')
    await p.press('Spara', '#gr-sheet button')
    await p.when("__said.toasts.includes('Gurka finns redan.')")
    c.ok('then that one is taken, and none is made', [await p.ev(field), await p.js(read), await p.all('all.own.length')], ['Elsa åt Gurka och tomat', ['GurkaElsa', 'TomatElsa'], 1])
    # Nobody is named in it, but it is a sentence, and not the name of something.
    await p.press('Landet', '.gr-tabs button')
    await p.type('#gr-find', 'Vi åt jicama')
    await c.soon(p, 'a sentence is no name', texts('.gr-unknown p'), ['Hittar ingen sort som heter ”jicama”.'])
    await p.type('#gr-find', 'Åt taro till lunch')
    await c.soon(p, 'nor is one that does not say who', texts('.gr-unknown p'), ['Hittar ingen sort som heter ”taro”.'])


@part
async def poison(c):
    """What is poisonous is said before anything else, with whom to ring, and the rest can still be noted."""
    p = await c.page()
    await p.load(family('Mamma', 'Elsa', 'Nils'))
    said = "[...document.querySelectorAll('.gr-found .gr-stop')].map(e => [e.textContent, [...e.querySelectorAll('a')].map(a => a.getAttribute('href') + ' ' + a.textContent)])"
    ring = ['Det är giftigt och ingen mat. Har någon ätit det, ring Giftinformationscentralen, 010-456 67 00, eller 112 om det är akut.', ['tel:0104566700 010-456 67 00', 'tel:112 112']]
    bitter = ['Bittermandel är en krydda i bakverk och räknas inte här. Har någon ätit mer än ett par, ring Giftinformationscentralen, 010-456 67 00.', ['tel:0104566700 010-456 67 00']]
    left = "[document.querySelectorAll('.gr-found .gr-tile, .gr-read li, .gr-unknown, #gr-read-go').length, /Lägg till|En egen sort/.test(document.querySelector('.gr-found').textContent)]"
    of = lambda word, note: [f'{word}. {note[0]}', note[1]]
    for text, want in (('flugsvamp', of('Flugsvamp', ring)), ('aprikoskärnor', of('Aprikoskärnor', ring)), ('rabarberblad', of('Rabarberblad', ring)), ('bittermandel', of('Bittermandel', bitter)),
                       ('Elsa åt en aprikoskärna', of('Aprikoskärna', ring)), ('Nils åt röd flugsvamp i går', of('Flugsvamp', ring)), ('vi åt bittermandlar', of('Bittermandlar', bitter))):
        await p.type('#gr-find', text)
        await c.soon(p, f'”{text}”: what it is, and whom to ring', said, [want])
        c.ok(f'”{text}”: nothing to note, and nothing to add', await p.js(left), [0, False])
    # In the middle of a sentence: first that, then what was eaten.
    await p.type('#gr-find', 'Elsa åt morot och en aprikoskärna, Nils åt majs')
    await c.soon(p, 'the rest is read', texts('.gr-read li'), ['MorotElsa', 'MajsNils'])
    c.ok('but that is said first', [await p.js(said), await p.js("document.querySelector('.gr-preview').firstElementChild.matches('.gr-stop')")], [[of('Aprikoskärna', ring)], True])
    await c.soon(p, 'and to whoever does not see the screen', "document.getElementById('gr-say').textContent.startsWith('Aprikoskärna. Det är giftigt')", True)
    size = "[...document.querySelectorAll('.gr-stop a')].map(a => { const r = a.getBoundingClientRect(); return r.height >= 24 && [2, r.height / 2, r.height - 2].every(y => document.elementFromPoint(r.left + r.width / 2, r.top + y) === a); })"
    c.ok('the numbers are large enough for a finger, and nothing lies over them', await p.js(size), [True, True])
    # At a computer nothing rises to the top of the window as one writes.
    q = await c.page(390, 664, touch=False)
    await q.load(family('Mamma', 'Elsa', 'Nils'))
    await q.type('#gr-find', 'Elsa åt morot och en aprikoskärna, Nils åt majs')
    await q.when(there('.gr-stop a'))
    c.ok('nor in a narrow window at a computer', await q.js(size), [True, True])
    await p.press('Skriv upp 2 sorter')
    await c.soon(p, 'what was eaten is noted, and nothing else', ate('m1', 'm2', 'm3'), [[], ['morot'], ['majs']])
    # The fruit round the kernel is as good as any, and so is the stalk below the leaf.
    for text, want in (('Elsa åt aprikos', ['AprikosElsa']), ('Elsa åt rabarber', ['RabarberElsa']), ('Elsa åt mandel', ['MandelElsa'])):
        await p.type('#gr-find', text)
        await c.soon(p, f'”{text}” is no poison', f"[{texts('.gr-read li')}, {said}]", [want, []])
    # Nobody makes a sort of their own of it.
    await p.type('#gr-find', 'jicama')
    await p.press('Lägg till ”jicama”', '.gr-found button')
    await p.when(is_open('sheet'))
    await p.type('#gr-own-field', 'Flugsvamp')
    await c.soon(p, 'not under a name of its own either', "[[...document.querySelectorAll('#gr-sheet .gr-stop')].map(e => e.textContent), document.querySelector('#gr-sheet .gr-btn-go').disabled]", [[ring[0]], True])


@part
async def whole(c):
    """A sentence with several things in it: it stays until all of them are seen to."""
    p = await c.page()
    await p.load(family('Mamma', 'Elsa', 'Nils'))
    read, field, tacos = texts('.gr-read li'), "document.getElementById('gr-find').value", ['tomat', 'gurka', 'majs', 'isbergssallad', 'rodlok', 'rodpaprika']
    sheet = f"[{is_open('sheet')}, document.getElementById('gr-sheet-title').textContent]"

    # A dish and something beside it, from either end.
    await p.type('#gr-find', 'Alla åt tacos och Elsa åt broccoli')
    await p.press('Skriv upp')
    await c.soon(p, 'what is known is noted, and the dish is asked about at once', f"[{ate('m1', 'm2', 'm3')}, {sheet}]", [[[], ['broccoli'], []], [True, 'Tacos']])
    await p.press('Skriv upp 6 sorter för alla')
    await c.soon(p, 'both are there', ate('m1', 'm2', 'm3'), [tacos, ['broccoli'] + tacos, tacos])
    await c.soon(p, 'and nothing is left in the field', field, '')
    q = await c.page()
    await q.load(family('Mamma', 'Elsa', 'Nils'))
    await q.type('#gr-find', 'Alla åt tacos och Elsa åt broccoli')
    await q.press('Tacos: vad var det i?')
    await q.press('Skriv upp 6 sorter för alla')
    await c.soon(q, 'the dish first: the rest of the sentence is still there', f"[{ate('m2')}, {read}, {field}]", [[tacos], ['Broccoli Elsa'.replace(' ', ''), 'Tacosalla'], 'Alla åt tacos och Elsa åt broccoli'])
    await q.press('Skriv upp')
    await c.soon(q, 'and is noted too', f"[{ate('m1', 'm2')}, {field}]", [[tacos, tacos + ['broccoli']], ''])
    # Another day while there is more to do: there none of it is noted, and the dish has not been asked about.
    await q.type('#gr-find', 'Mamma åt pizza och Nils åt okra')
    await q.press('Pizza: vad var det i?')
    await q.press('Skriv upp 1 sort för Mamma')
    await c.soon(q, 'a dish that has been seen to', texts('.gr-read-dish'), [])
    await q.click('.gr-day-step')
    await c.soon(q, 'is asked about on another day', f"[GR.inspect().day, {texts('.gr-read-dish')}]", [YESTERDAY, ['Pizza: vad var det i?']])
    await q.click('.gr-clear')
    await q.click('.gr-day-step:last-child')
    await q.when(f"GR.inspect().day === '{TODAY}'")
    # Two dishes, each for its own.
    await q.type('#gr-find', 'Mamma åt pizza och Elsa åt wok, Nils åt gurka')
    await c.soon(q, 'two dishes are asked about, each by its name', texts('.gr-read-dish'), ['Pizza: vad var det i?', 'Wok: vad var det i?'])

    # What was noted is told over the question, wherever on the page one was: the button for the rest stays free.
    for n, told in ((4, 'gr-askrow'), (8, None)):
        s = await c.page(360, 560)
        await s.load(family(*(SIX + ('Farfar', 'Moster'))[:n]))
        await s.type('#gr-find', 'Alla åt morot, Elsa åt okra, Nils åt xyxa och Mamma åt tacos')
        await s.when(there('#gr-read-go') + " && document.querySelectorAll('.gr-unknown').length === 2")
        await s.ev("document.querySelector('.gr-read-foot').parentNode.scrollIntoView({ block: 'end' }), 1")
        await s.press('Skriv upp')
        await s.when(is_open('sheet'))
        await shut(s, 'sheet')
        await c.soon(s, f'{n} of them: noted, with more to do', f"{ate(*[f'm{i + 1}' for i in range(n)])}.every(l => l.includes('morot'))", True)
        c.ok(f'{n} of them: the strip is over the question, or it does not come', await s.js("(b => b.hidden ? null : b.parentNode.id)(document.getElementById('gr-given'))"), told)
        await s.press('Tacos: vad var det i?')
        await s.when(is_open('sheet'))

    # A box that is shut has noted nothing, and asks no more by itself.
    await p.type('#gr-find', 'Nils åt linssoppa')
    await p.press('Linssoppa: vad var det i?')
    await p.when(is_open('sheet'))
    c.ok('the box of a dish has the one who was named', await p.js("[...document.querySelectorAll('#gr-sheet .gr-person[aria-pressed=true]')].map(b => b.textContent)"), ['Nils'])
    await shut(p, 'sheet')
    c.ok('a box that is shut leaves the sentence as it was', await p.ev(field), 'Nils åt linssoppa')
    await p.click('.gr-clear')

    # A word that says nothing keeps its place until it is answered.
    await p.type('#gr-find', 'Elsa åt morot och okra')
    await p.key('Enter')
    await c.soon(p, 'Enter notes what is known, and the word is still asked about', f"[{ate('m2')}[0].includes('morot'), {read}, document.querySelectorAll('.gr-read .is-done').length, {texts('.gr-unknown p')}, {there('#gr-read-go')}]", [True, ['MorotElsa'], 1, ['Hittar ingen sort som heter ”okra”.'], False])
    await p.press('Hoppa över', '.gr-unknown button')
    await c.soon(p, 'until it is let go', f"[{field}, {there('.gr-rest')}]", ['', True])
    await p.type('#gr-find', 'Elsa åt spenat och okra')
    await p.press('Skriv upp')
    await p.press('En egen sort', '.gr-unknown button')
    await p.press('Spara', '#gr-sheet button')
    await c.soon(p, 'or is theirs: that alone is left to note', texts('.gr-read li') + ".concat(" + texts('#gr-read-go') + ")", ['SpenatElsa', 'OkraElsa', 'Skriv upp'])
    await p.press('Skriv upp')
    own = await p.all('all.own[0].id')
    await c.soon(p, 'and is noted for her', f"[{ate('m2')}[0].includes('{own}'), {ate('m1')}[0].includes('{own}'), {field}]", [True, False, ''])
    # A long message, full of other things: a few questions at a time.
    await p.type('#gr-find', 'Elsa åt gurka, xyxa, yxyb, zyzc, xyxd och yzye')
    await p.when(there('.gr-unknown'))
    c.ok('three at a time', [await p.count('.gr-unknown'), await p.js(texts('.gr-preview > p'))], [3, ['Och 2 ord till som sidan undrar över.']])
    await p.press('Hoppa över', '.gr-unknown button')
    await c.soon(p, 'and then the next', texts('.gr-unknown p'), [f'Hittar ingen sort som heter ”{w}”.' for w in ('yxyb', 'zyzc', 'xyxd')])
    await p.click('.gr-clear')

    # The day that is spoken of.
    await p.type('#gr-find', 'I går åt Elsa sparris')
    await c.soon(p, 'the day is said over what was read', texts('.gr-read-day'), ['I går, torsdag 24 december'])
    await p.press('Skriv upp')
    await c.soon(p, 'it is noted there, and the page stays on its own day', f"[{ate('m2', day=YESTERDAY)}, {ate('m2')}[0].includes('sparris'), GR.inspect().day, {field}]", [[['sparris']], False, TODAY, ''])
    await c.soon(p, 'the strip says which day it was', texts('.gr-given-text'), ['Sparristill Elsa, i går'])
    await p.click('.gr-given-who [data-who="m3"]')
    await c.soon(p, 'a head in it is about that day too', f"[{ate('m2', 'm3', day=YESTERDAY)}, {ate('m3')}[0].includes('sparris'), {texts('.gr-given-text')}]", [[['sparris'], ['sparris']], False, ['Sparristill Elsa och Nils, i går']])
    await p.click('.gr-given-undo')
    await c.soon(p, 'and so is Ångra', f"[{ate('m2', 'm3', day=YESTERDAY)}, GR.inspect().day]", [[[], []], TODAY])
    await p.click('.gr-day-step')
    await p.when(f"GR.inspect().day === '{YESTERDAY}'")
    await p.type('#gr-find', 'I dag åt Nils sparris, pumpa och tacos')
    await c.soon(p, 'on another day nothing is said of the day when it is today', texts('.gr-read-day'), [])
    await p.click('.gr-clear')
    await p.type('#gr-find', 'Elsa åt sparris i går')
    await c.soon(p, 'and it is when it is not', texts('.gr-read-day'), ['I går, torsdag 24 december'])
    await p.click('.gr-clear')
    await p.type('#gr-find', 'I dag åt Nils sparris, pumpa och tacos')
    await p.press('Tacos: vad var det i?')
    await p.press('Skriv upp 6 sorter för Nils')
    await c.soon(p, 'a dish goes to that day too', f"[GR.inspect().day, {ate('m3')}[0].includes('rodlok'), {ate('m3', day=YESTERDAY)}]", [YESTERDAY, True, [[]]])
    await p.press('Skriv upp 2 sorter')
    await c.soon(p, 'with the rest', f"[{ate('m3')}[0].includes('pumpa'), {field}]", [True, ''])
    await today(p)
    await p.type('#gr-find', 'I går åt Elsa gurka och i dag tomat')
    await p.when(there('.gr-preview'))
    c.has('two days cannot be noted at once', await p.text('.gr-preview'), 'Det står mer än en dag här.')
    c.ok('and there is nothing to press for it', [await p.seen('#gr-read-go'), await p.count('.gr-read .is-done')], [False, 0])
    await p.click('.gr-clear')
    await p.type('#gr-find', 'i måndags')
    await c.soon(p, 'a day alone waits for the rest', texts('.gr-found p'), ['Måndag 21 december', 'Fortsätt skriva, till exempel ”Alla åt morot och gurka”.'])


@part
async def called(c):
    """"Barnen" and "jag": asked about once, and remembered."""
    p = await c.page()
    await p.load(family('Mamma', 'Pappa', 'Elsa', 'Nils'))
    read, asks = texts('.gr-read li'), texts('.gr-unknown p')
    await p.type('#gr-find', 'Barnen åt broccoli, jag åt spenat')
    await c.soon(p, 'it is asked who they are', asks, ['Vilka är ”Barnen”?', 'Vem är ”jag”?'])
    klar = "[...document.querySelectorAll('.gr-unknown button')].find(b => b.textContent === 'Klar').disabled"
    c.ok('nobody is no answer', await p.ev(klar))
    faint = "[...document.querySelectorAll('.gr-unknown .gr-person')].filter(b => getComputedStyle(b).opacity < 1).map(b => b.textContent)"
    c.ok('none of them looks as if it could not be chosen', await p.js(faint), [])
    await p.press('Elsa', '.gr-unknown .gr-person')
    await c.soon(p, 'the one that is chosen stands out', faint, ['Mamma', 'Pappa', 'Nils'])
    await p.press('Nils', '.gr-unknown .gr-person')
    # Something else changes meanwhile: what is ticked so far is there still.
    await p.ev("(GR.app.change(() => { GR.app.all.wish = ['majs']; }), 1)")
    await c.soon(p, 'half an answer is kept', "[...document.querySelectorAll('.gr-unknown .gr-person[aria-pressed=true]')].map(b => b.textContent)", ['Elsa', 'Nils'])
    await p.press('Klar', '.gr-unknown button')
    await c.soon(p, 'what they ate is theirs', read, ['BroccoliElsaNils'])
    await p.press('Mamma', '.gr-unknown button')
    await c.soon(p, 'and what jag ate is hers', f"[{read}, {asks}]", [['BroccoliElsaNils', 'SpenatMamma'], []])
    await p.press('Skriv upp 2 sorter')
    await c.soon(p, 'it is noted', ate('m1', 'm2', 'm3', 'm4'), [['spenat'], [], ['broccoli'], ['broccoli']])
    await p.reload()
    await p.type('#gr-find', 'Barnen åt majs, gurka till mig')
    await c.soon(p, 'the next time nothing is asked', f"[{read}, {asks}]", [['MajsElsaNils', 'GurkaMamma'], []])
    c.ok('but it is said who was meant', await p.js("[...document.querySelectorAll('.gr-called')].map(e => e.firstChild.textContent)"), ['”Barnen” är Elsa och Nils.', '”jag” är Mamma.'])
    await p.click('.gr-called button')
    await c.soon(p, 'and it can be changed', f"[{asks}, [...document.querySelectorAll('.gr-unknown .gr-person[aria-pressed=true]')].map(b => b.textContent)]", [['Vilka är ”Barnen”?'], ['Elsa', 'Nils']])
    await p.press('Elsa', '.gr-unknown .gr-person')
    await p.press('Klar', '.gr-unknown button')
    await c.soon(p, 'to somebody else', read, ['MajsNils', 'GurkaMamma'])
    c.ok('it is kept on this device', await p.js("JSON.parse(localStorage.getItem(GR_STORE.KEY)).calls"), {'jag': ['m1'], 'barnen': ['m4']})
    await p.click('.gr-clear')
    # Whoever is the only one that is ticked is jag, whatever was answered before.
    await p.click('.gr-bed[data-who="m2"]')
    await p.type('#gr-find', 'Jag åt majs')
    await c.soon(p, 'the one who is ticked', read, ['MajsPappa'])
    await p.click('.gr-clear')
    # Two quick taps answer one question, and not the next that takes its place.
    await p.ev('(GR.app.selectAll(), 1)')
    await p.type('#gr-find', 'Elsa åt majs, Mormor åt majs och Johan åt gurka')
    await c.soon(p, 'two to ask about', asks, ['Vem är ”Mormor”?', 'Ingen i familjen heter ”Johan”. Vem menar du?'])
    # (The one of the lower row: a line comes above, that says who Mormor is.)
    x, y = json.loads(await p.spot('.gr-unknown button', 0, 'Nils'))
    await p.ev("(__hold(), window.__clicks = 0, addEventListener('click', () => { __clicks++; }, true), 1)")
    for n in (1, 2):
        await p.push(x, y)
        await p.when(f'__clicks === {n}')
        if n == 1:
            c.ok('where the answer was there is one to the next question', await p.ev(f"!!(e => e && e.closest('.gr-unknown .gr-chip'))(document.elementFromPoint({x}, {y}))"))
    await p.ev('__go(), 1')
    await c.soon(p, 'only the first is answered', f"[{read}, {asks}]", [['MajsElsaNils'], ['Ingen i familjen heter ”Johan”. Vem menar du?']])


async def under_a_thumb(c, at):
    p = await c.page()
    await p.load(family('Mamma', 'Elsa', 'Nils', days=eaten(f'{TODAY}: m1 gurka'), seen=[]))
    c.ok('a newcomer is told what to do', await p.js(there('.gr-firsttip')))
    c.ok('to begin with the garden is there', await p.ev(f"{at}.top > 250"))
    await p.click('#gr-find')
    await p.when(f'{at}.top < 140', 'the field goes up as it is to be written in')
    # The keyboard, as Safari and Chrome tell of it: what is seen has become lower, the page has not.
    await p.ev("""(eye => { const see = { height: 330, pageTop: 0, offsetTop: 0, scale: 1 };
      for (const k of Object.keys(see)) Object.defineProperty(eye, k, { get: () => see[k], configurable: true });
      window.__eye = see; eye.dispatchEvent(new Event('resize')); return 1; })(visualViewport)""")
    await p.ev("(f => { f.value = 'Elsa åt morot, tomat, majs, broccoli, spenat, lök och blomkål, Nils åt gurka'; f.dispatchEvent(new Event('input')); return 1; })(document.getElementById('gr-find'))")
    await p.when(there('#gr-read-go'))
    c.ok('there it stays while something is found', await p.ev(f'{at}.top < 140 && {at}.top > 0'))
    c.ok('the first tip has made room for it', await p.js(f"[{there('.gr-firsttip')}, GR.inspect().all.seen.includes('valj')]"), [False, False])
    c.ok('what one presses in the end stands on the keyboard', await p.js("(r => [r.bottom <= 330, r.bottom > 280])(document.getElementById('gr-read-go').getBoundingClientRect())"), [True, True])
    await p.ev("(__eye.height = innerHeight, visualViewport.dispatchEvent(new Event('resize')), 1)")
    c.ok('without a keyboard it stands on the tabs', await p.js("(r => { const t = document.querySelector('.gr-tabs').getBoundingClientRect().top; return [r.bottom <= t, r.bottom > t - 60]; })(document.getElementById('gr-read-go').getBoundingClientRect())"), [True, True])
    await p.press('Skriv upp 8 sorter')
    await c.soon(p, 'it is noted', f"{ate('m2')}[0].length", 7)
    await p.when(f'{at}.top > 250', 'and the garden comes back')
    c.ok('with the keyboard away', await p.ev('document.activeElement.id'), lambda on: on != 'gr-find')
    c.ok('and the first tip with it', await p.js(there('.gr-firsttip')))
    # Somebody who meant to write and thought better of it: the garden comes back, but not under a finger that presses something.
    await p.click('#gr-find')
    await p.when(f'{at}.top < 140')
    await beside(p, 900)
    await p.ev("(document.activeElement.blur(), 1)")
    await p.when(f'{at}.top > 250', 'the keyboard is sent away: the garden comes back')
    await p.click('#gr-find')
    await p.when(f'{at}.top < 140')
    await p.push(*json.loads(await p.spot('.gr-usual [data-veg="tomat"]')), until='GR_DOM.idle() > 600')
    await c.soon(p, 'a vegetable that is pressed instead, by a slow finger, is the one that was under it', ate('m1'), [['gurka', 'tomat']])
    # A phone that is busy just as the finger leaves deals with the press late, and with what the press does to the field first; and it is no quicker afterwards.
    q = await c.page()
    await q.load(family('Mamma', 'Elsa', days=eaten(f'{TODAY}: m1 gurka'), seen=[]))
    await q.click('#gr-find')
    await q.when(f'{at}.top < 140')
    await q.ev("(['pointerup', 'click'].forEach(kind => addEventListener(kind, () => { const from = performance.now(); while (performance.now() - from < 900); }, { once: true })), 1)")
    await q.click('.gr-usual [data-veg="tomat"]')
    await c.soon(q, 'a busy phone does not lose it either', ate('m1'), [['gurka', 'tomat']])
    c.ok('and nothing has moved under the finger, nor does it when that is done', await q.ev(f'new Promise(go => setTimeout(() => go({at}.top < 140)))'))


async def over_the_keys(c):
    """What an iPhone 17e shows over its keyboard, with the page's address above the keys: 390 by 402."""
    p = await c.page(390, 693)
    await p.load(family('Mamma', 'Pappa', 'Elsa', 'Nils'))
    await p.click('#gr-find')
    await p.when("document.querySelector('.gr-field').getBoundingClientRect().top < 140")
    keys = '''(h => { const see = { height: h, pageTop: 0, offsetTop: 0, scale: 1 };
      for (const k of Object.keys(see)) Object.defineProperty(visualViewport, k, { get: () => see[k], configurable: true });
      visualViewport.dispatchEvent(new Event('resize')); return 1; })(%d)'''
    await p.ev(keys % 402)
    # What of these can be pressed or read where the eye finds it, and what lies under something else.
    seen = "((sel, h) => [...document.querySelectorAll(sel)].map(e => [e, e.getBoundingClientRect()]).filter(([e, r]) => r.bottom <= h).map(([e, r]) => (x => !!x && (e === x || e.contains(x)))(document.elementFromPoint(r.left + 20, r.top + r.height / 2))))"
    say = "((t, f) => { f.value = t; f.dispatchEvent(new Event('input')); return 1; })(%s, document.getElementById('gr-find'))"
    await p.ev(say % json.dumps('Elsa åt morot och tomat, Nils åt gurka'))
    await p.when(there('#gr-read-go'))
    c.ok('three sorts are to be seen, all of them, and the button', [await p.js(f"{seen}('.gr-read li', 402)"), await p.js(f"{seen}('#gr-read-go', 402)")], [[True] * 3, [True]])
    await p.ev(say % json.dumps('Elsa åt morot, tomat, gurka, majs, broccoli, spenat, lök och blomkål'))
    await c.soon(p, 'of eight it is seen that there are more: the next one looks out over the button', "((foot, rows) => [foot.bottom <= 402, rows.some(r => r.top < foot.top && r.bottom > foot.top)])(document.querySelector('.gr-read-foot').getBoundingClientRect(), [...document.querySelectorAll('.gr-read li')].map(e => e.getBoundingClientRect()))", [True, True])
    await p.ev(say % json.dumps('Elsa åt gurka, barnen åt broccoli, jag åt spenat, Johan åt tacos'))
    await c.soon(p, 'a question', f"document.querySelectorAll('.gr-unknown').length", 3)
    c.ok('nothing lies over the answers to it', await p.js(f"{seen}('.gr-unknown button', 402)"), lambda got: len(got) >= 4 and all(got))
    await p.ev("(document.querySelector('.gr-read-foot').scrollIntoView({ block: 'center' }), 1)")
    c.ok('what one presses in the end stands after them', await p.js("((foot, last) => foot.getBoundingClientRect().top >= last.getBoundingClientRect().bottom)(document.querySelector('.gr-read-foot'), [...document.querySelectorAll('.gr-unknown')].pop())"))
    await p.ev(keys % 693)
    await c.soon(p, 'without the keyboard there is room for both', "getComputedStyle(document.querySelector('.gr-read-foot')).position", 'sticky')
    # A box, as low as it is over the keyboard: what is found is to be seen while one writes.
    r = await c.page(390, 396)
    await r.load(family('Mamma', 'Pappa', 'Elsa', 'Nils'))
    await r.ev("(GR_DAY.typed, [...document.querySelectorAll('.gr-chips[aria-label=\"Rätter\"] button')].find(b => b.textContent.includes('Tacos')).click(), 1)")
    await r.when(is_open('sheet'))
    await r.type('#gr-sheet-more', 'av')
    await r.when(there('#gr-sheet .gr-row > .gr-chip'))
    c.ok('what is found for a dish does not lie under the button', await r.js("(b => { const r = b.getBoundingClientRect(), x = document.elementFromPoint(r.left + r.width / 2, r.bottom - 4); return [x === b || b.contains(x), document.activeElement.getBoundingClientRect().top >= 0]; })([...document.querySelectorAll('#gr-sheet .gr-row > .gr-chip')].find(b => b.textContent.includes('Avokado')))"), [True, True])
    # On its side there is hardly more than the field.
    q = await c.page(844, 300)
    await q.load(family('Mamma', 'Pappa', 'Elsa', 'Nils'))
    await q.click('#gr-find')
    await q.when("document.querySelector('.gr-field').getBoundingClientRect().top < 140")
    await q.ev(keys % 170)
    await q.ev(say % json.dumps('Elsa åt morot, tomat, gurka och majs'))
    await q.when(there('#gr-read-go'))
    c.ok('on its side the button does not lie over what was read', await q.js("getComputedStyle(document.querySelector('.gr-read-foot')).position"), 'static')


@part
async def keyboard(c):
    """A phone's keyboard lies over the lower half of the page."""
    at = "document.querySelector('.gr-field').getBoundingClientRect()"
    if c.browser.kind in ('WebKit', 'Firefox'):
        c.ok('(a finger and its keyboard are asked of Chrome alone)', True)
    else:
        await under_a_thumb(c, at)
        await over_the_keys(c)
    # At a real keyboard nothing moves.
    q = await c.page(1180, 760, touch=False)
    await q.load(family('Mamma', 'Elsa'))
    top = await q.ev(f'{at}.top')
    await q.type('#gr-find', 'Elsa åt morot')
    await q.when(there('#gr-read-go'))
    c.ok('at a computer the field stays where it is', await q.ev(f'{at}.top'), top)
    await q.key('Enter')
    await c.soon(q, 'and has the focus again when all is noted', f"[document.activeElement.id, {ate('m2')}]", ['gr-find', [['morot']]])


@part
async def find(c):
    p = await c.page()
    await p.load(family('Mamma', 'Elsa'))
    await p.type('#gr-find', 'gur')
    await c.soon(p, 'the beginning of a word is a search', "[...document.querySelectorAll('.gr-found .gr-tile')].map(t => t.dataset.veg)[0]", 'gurka')
    await p.key('Enter')
    await c.soon(p, 'Enter takes the first', ate('m1', 'm2'), [['gurka']] * 2)
    await p.when("document.getElementById('gr-find').value === ''")
    await p.type('#gr-find', 'gurka')
    await p.when(there('.gr-found .gr-tile[data-veg="gurka"].is-on'), 'the found tile is ticked as well')
    await p.key('Enter')
    await p.when("__said.toasts.includes('Gurka finns redan med.')")
    c.ok('Enter never takes back', await p.js(ate('m1')), [['gurka']])
    await p.type('#gr-find', 'potatis')
    await p.when(there('.gr-found .gr-dim'))
    c.has('potatoes', await p.text('.gr-found'), 'Potatis')
    await p.click('.gr-clear')
    await c.soon(p, 'the cross empties it, and the field keeps the focus', "[document.getElementById('gr-find').value, document.activeElement.id]", ['', 'gr-find'])
    # A vegetable of one's own.
    await p.type('#gr-find', 'okra')
    c.has('no sort is called that', await p.when("document.querySelector('.gr-found').textContent.includes('Ingen sort heter') && document.querySelector('.gr-found').textContent"), 'Ingen sort heter ”okra”.')
    await p.press('Lägg till ”okra”')
    await p.when(is_open('sheet'))
    c.ok('the name comes along, with a capital', await p.ev("document.getElementById('gr-own-field').value"), 'Okra')
    await p.click('.gr-colour[data-c="lila"]')
    await p.press('Spara och skriv upp')
    await c.soon(p, 'it is theirs', 'GR.inspect().all.own.map(o => [o.name, o.colour])', [['Okra', 'lila']])
    own = await p.all('all.own[0].id')
    await c.soon(p, 'and eaten', ate('m1'), [['gurka', own]])
    await p.drawer('gront')
    c.ok('it has a tile of its own', await p.count(f'.gr-shelf .gr-tile[data-veg="{own}"].is-on'), 1)
    await p.type('#gr-find', 'Elsa åt okra och majs')
    await c.soon(p, 'the reader knows it', texts('.gr-read li'), ['OkraElsa', 'MajsElsa'])
    await p.click('.gr-clear')
    await p.click('.gr-tile-add')
    await p.when(is_open('sheet'))
    c.ok('a new one begins without a name', await p.ev("document.querySelector('#gr-sheet .gr-btn-go').disabled"))
    await p.type('#gr-own-field', 'Gurka')
    await p.press('Spara och skriv upp')
    await p.when("__said.toasts.includes('Gurka finns redan.')")
    c.ok('one that is there already is not made twice', await p.all('all.own.length'), 1)
    # The filters.
    shown = "[...document.querySelectorAll('.gr-shelf .gr-tile[data-veg]')].filter(t => t.getClientRects().length).map(t => t.dataset.veg)"
    c.ok('all of them, and their own', await p.ev(shown + '.length'), 73)
    await p.press('Blått och lila', '.gr-filters button')
    await c.soon(p, 'only the purple ones', f"{shown}.every(id => (GR_STORE.veg(GR.inspect().all, id) || {{}}).colour === 'lila') && {shown}.includes('{own}')", True)
    await p.press('Nya för oss', '.gr-filters button')
    await c.soon(p, 'the ones nobody has had, and those of today', f"[{shown}.includes('tomat'), {shown}.includes('gurka')]", [True, True])
    await p.press('I säsong', '.gr-filters button')
    await c.soon(p, 'what is Swedish in December', f"[{shown}.includes('morot'), {shown}.includes('sparris'), document.querySelector('.gr-rest').textContent.includes('Skördas i Sverige')]", [True, False, True])
    await p.press('Alla', '.gr-filters button')
    await c.soon(p, 'all again', shown + '.length', 73)


@part
async def dishes(c):
    p = await c.page()
    await p.load(family('Mamma', 'Elsa', 'Nils'))
    chips = texts('.gr-chips[aria-label="Rätter"] .gr-chip')
    c.ok('the dishes of the season', [x in await p.js(chips) for x in ('Tacos', 'Julbord', 'Midsommar')], [True, True, False])
    await p.press('Tacos', '.gr-chips[aria-label="Rätter"] button')
    await p.when(is_open('sheet'))
    ticked = "[...document.querySelectorAll('#gr-sheet .gr-tile.is-on')].map(t => t.dataset.veg)"
    c.ok('what is nearly always in it is ticked', await p.js(ticked), ['tomat', 'gurka', 'majs', 'isbergssallad', 'rodlok', 'rodpaprika'])
    await p.click('#gr-sheet .gr-tile[data-veg="rodlok"]')
    await c.soon(p, 'onion was not in', ticked, ['tomat', 'gurka', 'majs', 'isbergssallad', 'rodpaprika'])
    await p.type('#gr-sheet-more', 'spen')
    await p.press('Spenat', '#gr-sheet .gr-chip')
    await c.soon(p, 'spinach was', ticked, ['tomat', 'gurka', 'majs', 'isbergssallad', 'rodpaprika', 'spenat'])
    go = texts('#gr-sheet .gr-btn-go')
    c.ok('the button says how many, and for whom', await p.js(go), ['Skriv upp 6 sorter för alla'])
    await p.press('Nils', '#gr-sheet .gr-person')
    await c.soon(p, 'and by their names when it is not all of them', go, ['Skriv upp 6 sorter för Mamma och Elsa'])
    await p.press('Skriv upp 6 sorter för Mamma och Elsa')
    await c.soon(p, 'it is noted for the two', ate('m1', 'm2', 'm3'), [['tomat', 'gurka', 'majs', 'isbergssallad', 'rodpaprika', 'spenat']] * 2 + [[]])
    c.ok('the box is shut', await p.ev(is_open('sheet')), False)
    await p.press('Spara som rätt')
    await p.when(is_open('sheet'))
    c.ok('it wants a name', await p.ev("document.querySelector('#gr-sheet .gr-btn-go').disabled"))
    await p.type('#gr-dish-field', 'Fredagstallrik')
    await p.click('#gr-sheet .gr-tile[data-veg="spenat"]')
    await p.press('Spara', '#gr-sheet button')
    await c.soon(p, 'a dish of their own', 'GR.inspect().all.dishes.map(d => [d.name, d.veg])', [['Fredagstallrik', ['tomat', 'gurka', 'majs', 'isbergssallad', 'rodpaprika']]])
    c.ok('it stands first', (await p.js(chips))[0], 'Fredagstallrik')
    await p.press('Fredagstallrik', '.gr-chips[aria-label="Rätter"] button')
    await p.when(is_open('sheet'))
    c.ok('with all of it ticked', len(await p.js(ticked)), 5)
    await shut(p, 'sheet')
    # No more than there is room for, and none goes to make room.
    await p.ev("(GR.app.change(() => { GR.app.all.dishes.push(...Array.from({ length: GR_STORE.MOST.dishes - 1 }, (_, i) => ({ id: 'r' + i, name: 'Rätt ' + i, veg: ['gurka'] }))); }, { anew: true }), 1)")
    await p.press('Spara som rätt')
    await p.type('#gr-dish-field', 'En till')
    await p.press('Spara', '#gr-sheet button')
    await p.when("__said.toasts.some(t => t.startsWith('Det får inte plats fler egna rätter.'))", 'that there is no room')
    c.ok('none has gone, and the box is there still', await p.js("[GR.inspect().all.dishes.length, GR.inspect().all.dishes.some(d => d.name === 'En till'), GR.inspect().all.dishes[0].name, document.getElementById('gr-sheet').open]"), [30, False, 'Fredagstallrik', True])
    await p.type('#gr-dish-field', 'fredagstallrik')
    await p.press('Spara', '#gr-sheet button')
    await c.soon(p, 'one of the same name takes the place of the old one', 'GR.inspect().all.dishes.map(d => d.name).slice(0, 2).concat(GR.inspect().all.dishes.length)', ['fredagstallrik', 'Rätt 0', 30])
    await p.ev("(GR.app.change(() => { GR.app.all.dishes = [{ ...GR.app.all.dishes[0], name: 'Fredagstallrik' }]; }, { anew: true }), 1)")
    await p.press('Fredagstallrik', '.gr-chips[aria-label="Rätter"] button')
    await p.press('Ta bort rätten')
    await p.when(is_open('ask'))
    c.has('it asks first', await p.text('#gr-ask'), 'Ta bort Fredagstallrik?')
    await p.press('Ta bort', '#gr-ask button')
    await c.soon(p, 'and then it is gone', 'GR.inspect().all.dishes.length', 0)
    c.ok('what was eaten is not', len((await p.js(ate('m1')))[0]), 6)


# ── Vegetables, fruit, berries, nuts and seeds ───────────────────────────────

@part
async def habit(c):
    """A dish begins with what was in it the last time, once most of the family has had it."""
    p = await c.page()
    await p.load(family('Mamma', 'Pappa', 'Elsa'))
    ticked = "[...document.querySelectorAll('#gr-sheet .gr-grid .gr-tile.is-on')].map(t => t.dataset.veg)"

    async def tacos():
        await p.click('.gr-chips[aria-label="Rätter"] button', 0, 'Tacos')
        await p.when(is_open('sheet'))
        return await p.js(ticked)
    guess = await tacos()
    c.ok('the first time the page guesses', [len(guess), 'avokado' in guess], [6, False])
    for v in guess[4:] + ['avokado']:
        await p.click(f'#gr-sheet .gr-tile[data-veg="{v}"]')
        await beside(p)
    ours = guess[:4] + ['avokado']
    await p.press('Skriv upp 5 sorter för alla')
    await c.soon(p, 'it is noted', ate('m1', 'm3'), [ours] * 2)
    c.ok('the next time it begins with that', sorted(await tacos()), sorted(ours))
    await shut(p, 'sheet')
    # One of them alone, with next to nothing in it.
    await p.click('.gr-bed[data-who="m3"]')
    await p.when("GR.inspect().all.here.join() === 'm3'")
    await p.ev(f"(GR.app.setDay('{YESTERDAY}'), 1)")
    await tacos()
    for v in ours[1:]:
        await p.click(f'#gr-sheet .gr-tile[data-veg="{v}"]')
        await beside(p)
    await p.press('Skriv upp 1 sort för Elsa, i går')
    await c.soon(p, 'one had one thing in hers', ate('m1', 'm3', day=YESTERDAY), [[], ours[:1]])
    c.ok('that is not what tacos are', sorted(await p.all('all.dished.tacos.veg')), sorted(ours))
    # What is undone is undone here too.
    q = await c.page()
    await q.load(family('Mamma', 'Pappa', 'Elsa', dished={'tacos': {'day': YESTERDAY, 'veg': ['majs', 'avokado']}}))
    await q.click('.gr-chips[aria-label="Rätter"] button', 0, 'Tacos')
    await q.when(is_open('sheet'))
    c.ok('it is kept', sorted(await q.js(ticked)), ['avokado', 'majs'])
    await q.click('#gr-sheet .gr-tile[data-veg="tomat"]')
    await q.press('Skriv upp 3 sorter för alla')
    await c.soon(q, 'another time it was more', "GR.inspect().all.dished.tacos.veg.slice().sort()", ['avokado', 'majs', 'tomat'])
    await q.click('.gr-given-undo')
    await c.soon(q, 'Ångra: as it was before', "[GR.inspect().all.dished.tacos, Object.keys((GR.inspect().all.days['%s'] || {}))]" % TODAY, [{'day': YESTERDAY, 'veg': ['majs', 'avokado']}, []])


KINDS = ['gront', 'frukt', 'bar', 'notter']
CHEST = "[...document.querySelectorAll('.gr-drawer')].map(b => [b.dataset.kind, b.getAttribute('aria-expanded') === 'true'])"
SHELF = "[...document.querySelectorAll('.gr-shelf .gr-tile[data-veg]')].filter(t => t.getClientRects().length).map(t => GR_STORE.veg(GR.inspect().all, t.dataset.veg).kind)"
LEAVES = "[...document.querySelectorAll('.gr-drawer')].filter(b => b.querySelector('.gr-drawer-leaf').getClientRects().length).map(b => b.dataset.kind)"


@part
async def drawers(c):
    """All the sorts there are, in four drawers under the usual ones."""
    p = await c.page()
    await p.load(family('Mamma', 'Elsa', 'Nils'))
    c.ok('four of them, and all are shut', await p.js(f"[{CHEST}, {there('.gr-shelf')}]"), [[[k, False] for k in KINDS], False])
    c.ok('each says what is in it', await p.js("[...document.querySelectorAll('.gr-drawer')].map(b => b.getAttribute('aria-label'))"), ['Grönsaker', 'Frukt', 'Bär', 'Nötter och frön'])
    usual = await p.js("[...document.querySelectorAll('.gr-usual .gr-tile')].map(t => t.dataset.veg)")
    c.ok('what most families eat lies in front of them', len(usual), 8)
    for kind, n, chips in (('frukt', 32, True), ('bar', 15, False), ('notter', 19, False), ('gront', 72, True)):
        await p.click(f'.gr-drawer[data-kind="{kind}"]')
        await c.soon(p, f'{kind}: that one is open, and no other', CHEST, [[k, k == kind] for k in KINDS])
        c.ok(f'{kind}: all of its own are in it, and nothing else', await p.js(f"(l => [l.length, [...new Set(l)]])({SHELF})"), [n, [kind]])
        c.ok(f'{kind}: a choice among them where they are many', await p.seen('.gr-filters'), chips)
        await p.still()
        c.ok(f'{kind}: one sees which drawer it is, and the first of what is in it', await p.js("(t => [t('.gr-chest').top >= document.getElementById('gr-who').getBoundingClientRect().bottom, t('.gr-shelf .gr-tile').bottom <= t('.gr-tabs').top])(s => document.querySelector(s).getBoundingClientRect())"), [True, True])
    await p.veg('gurka', '.gr-shelf')
    await c.soon(p, 'what is pressed in a drawer is noted as any other', ate('m1', 'm2', 'm3'), [['gurka']] * 3)
    c.ok('and its drawer has a leaf', [await p.js(LEAVES), await p.js("document.querySelector('.gr-drawer').getAttribute('aria-label')")], [['gront'], 'Grönsaker, uppskrivet'])
    await p.veg('blabar', '.gr-shelf')
    await c.soon(p, 'berries too', LEAVES, ['gront', 'bar'])
    await p.click('.gr-shelf-foot button', 0, 'Nötter och frön')
    await c.soon(p, 'from the end of one the others can be opened', CHEST, [[k, k == 'notter'] for k in KINDS])
    await p.press('Stäng lådan')
    await c.soon(p, 'or it is shut', f"[{CHEST}, {there('.gr-shelf')}, document.activeElement.dataset.kind || null]", [[[k, False] for k in KINDS], False, None])
    await p.drawer('frukt')
    await p.click('.gr-drawer[data-kind="frukt"]')
    await c.soon(p, 'a second press on a drawer shuts it', there('.gr-shelf'), False)
    await p.drawer('bar')
    await tab(p, 'Veckan')
    await tab(p, 'Landet')
    c.ok('it is open still for whoever comes back from another tab', await p.js(CHEST), [[k, k == 'bar'] for k in KINDS])
    await p.reload()
    c.ok('but not the next time', await p.seen('.gr-shelf'), False)
    # Written, they are found in all of the drawers.
    await p.type('#gr-find', 'Elsa åt äpple, hallon och solrosfrön, Nils åt päron')
    await c.soon(p, 'a sentence of several kinds', texts('.gr-read li'), ['ÄppleElsa', 'HallonElsa', 'SolrosfrönElsa', 'PäronNils'])
    await p.press('Skriv upp 4 sorter')
    await c.soon(p, 'is noted', ate('m2', 'm3'), [['gurka', 'blabar', 'apple', 'hallon', 'solrosfron'], ['gurka', 'blabar', 'paron']])
    # Their own: what drawer it is made in, or what it is called, says what it is.
    await p.drawer('bar')
    await p.click('.gr-tile-add')
    await p.when(is_open('sheet'))
    ticked = "['gr-kinds', 'gr-colours:not(.gr-kinds)'].map(s => document.querySelector(`#gr-sheet .${s} [aria-checked=true]`).dataset.v)"
    c.ok('one made among the berries is a berry', await p.js(ticked), ['bar', 'rod'])
    await p.type('#gr-own-field', 'Åkerbär')
    await p.press('Spara och skriv upp')
    await c.soon(p, 'and lies there', "GR.inspect().all.own.map(o => [o.name, o.kind, o.colour])", [['Åkerbär', 'bar', 'rod']])
    c.ok('in the drawer that is open', await p.js(f"{SHELF}.length"), 16)
    await p.type('#gr-find', 'rambutan')
    await p.press('Lägg till ”rambutan”')
    await p.when(is_open('sheet'))
    c.ok('of one that says nothing itself it is a vegetable until somebody says otherwise', await p.js(ticked), ['gront', 'gron'])
    await p.type('#gr-own-field', 'Rosenhallon')
    await c.soon(p, 'its name can say it', ticked, ['bar', 'rod'])
    await p.press('Frukt', '#gr-sheet .gr-colour')
    await c.soon(p, 'and so can they', ticked, ['frukt', 'gul'])
    await p.press('Blått och lila', '#gr-sheet .gr-colour')
    await p.press('Nötter och frön', '#gr-sheet .gr-colour')
    await c.soon(p, 'a colour that was chosen stays', ticked, ['notter', 'lila'])
    await shut(p, 'sheet')
    # On a phone that lies down the drawers go up as far as it takes. (With a mouse a window as low as that has two rows of choices.)
    for w, h in ((667, 325), (844, 340)) if c.browser.kind not in ('WebKit', 'Firefox') else ():
        q = await c.page(w, h)
        await q.load(family('Mamma', 'Elsa'))
        for kind in ('frukt', 'gront', 'notter'):
            await q.drawer(kind)
            await c.soon(q, f'{w}×{h}, {kind}: the first of what is in it can be seen', "(t => [t.top >= document.getElementById('gr-who').getBoundingClientRect().bottom, t.bottom <= document.querySelector('.gr-tabs').getBoundingClientRect().top])(document.querySelector('.gr-shelf .gr-tile').getBoundingClientRect())", [True, True])


@part
async def clover(c):
    """Three of the four kinds on a day are a trefoil, and all four a four-leaf clover."""
    p = await c.page()
    await p.load(family('Mamma', 'Elsa', cards={WEEK: ['v:svartrot'] * 16}))
    row = texts('.gr-cloverrow')
    drops = 'GR_GAME.points(GR.inspect().all)'
    await p.veg('gurka')
    await c.soon(p, 'one of them', row, ['1 av 4 blad. Med en frukt och ett bär blir det en treklöver.'])
    await p.veg('apple')
    await c.soon(p, 'two', row, ['2 av 4 blad. Med ett bär, nötter eller frön blir det en treklöver.'])
    was = await p.js(drops)
    await p.veg('hallon')
    await p.when("__said.toasts.includes('Treklöver! Grönsaker, frukt och bär på samma dag.')", 'a word of the trefoil')
    c.ok('three', await p.js(row), ['Treklöver! Med nötter eller frön blir det en fyrklöver.'])
    c.ok('it gives two drops more', await p.js(drops) - was, 2 + 2)
    was = await p.js(drops)
    await p.veg('solrosfron')
    await p.when("__said.toasts.includes('Fyrklöver! Grönsaker, frukt, bär och frön på samma dag.')", 'a word of the four-leaf clover, and that they were seeds')
    c.ok('four', await p.js(row), ['Fyrklöver! Alla fyra bladen på en dag.'])
    c.ok('and three more', await p.js(drops) - was, 2 + 3)
    await p.veg('mandel')
    await c.soon(p, 'one more nut changes nothing of it', f"[{row}, __said.toasts.filter(t => t.startsWith('Fyrklöver')).length > 0]", [['Fyrklöver! Alla fyra bladen på en dag.'], True])
    for v in ('mandel', 'solrosfron'):
        await beside(p)
        await p.veg(v)
    await c.soon(p, 'what is taken back is taken back here too', row, ['Treklöver! Med nötter eller frön blir det en fyrklöver.'])
    await tab(p, 'Veckan')
    c.ok('the week has how many there were of each, and its clover', [await p.ev("document.querySelector('.gr-kindrow').getAttribute('aria-label')"), '1 treklöver' in await p.js(texts('.gr-facts li'))], ['1 grönsak, 1 frukt och 1 bär', True])
    await tab(p, 'Fröpåsar')
    c.ok('the packets, kind by kind', await p.js("[...document.querySelectorAll('.gr-packkind')].map(b => b.getAttribute('aria-label'))"), ['Grönsaker: 1 av 72', 'Frukt: 1 av 31', 'Bär: 1 av 15', 'Nötter och frön: 0 av 17'])
    await p.click('.gr-packkind[data-kind="bar"]')
    await c.soon(p, 'one kind alone', "[...document.querySelectorAll('.gr-pack')].map(b => GR_VEG.BY[b.dataset.pack].kind).filter((k, i, l) => l.indexOf(k) === i).concat(document.querySelectorAll('.gr-pack').length)", ['bar', 15])
    await p.click('.gr-packkind[data-kind="bar"]')
    await c.soon(p, 'and all of them again, those too that are not counted', "document.querySelectorAll('.gr-pack').length", 138)


@part
async def help(c):  # noqa: A001: it is what the button is called
    """What the page says of itself: that it is so, and that the long chapters open."""
    p = await c.page()
    await p.load(family('Mamma', 'Elsa'))
    await p.click('[data-on-click="gr:help"]')
    await p.when(is_open('help'))
    folds = "[...document.querySelectorAll('#gr-help .gr-fold:not([hidden])')]"
    c.ok('the long chapters are folded', await p.js(f"{folds}.map(f => [f.querySelector('h3').textContent, f.open])"), [[t, False] for t in ('Frågor och svar', 'För vuxna', 'Var försiktiga med', 'På telefonen', 'Det som sparas', 'Källor')])
    for i in range(6):
        await p.click('#gr-help .gr-fold > summary', i)
        await c.soon(p, f'chapter {i + 1} opens', f"(f => [f.open, f.lastElementChild.getBoundingClientRect().height > 40])({folds}[{i}])", [True, True])
    c.ok('nothing in it is wider than the box', await p.js("(b => [b.scrollWidth <= b.clientWidth, [...b.querySelectorAll('p, li, h3')].filter(e => e.getBoundingClientRect().right > b.getBoundingClientRect().right + .5).length])(document.querySelector('#gr-help .gr-dialog-body'))"), [True, 0])
    await p.click('#gr-help .gr-fold > summary', 2)
    await c.soon(p, 'and is folded again', f"{folds}.map(f => f.open)", [True, True, False, True, True, True])
    c.ok('links go to a page of their own, and tell it nothing', await p.js("[...document.querySelectorAll('#gr-help a:not(#gr-mail)')].filter(a => !(a.href.startsWith('https://') || a.getAttribute('href') === './privacy.html') || a.target !== '_blank' || !a.relList.contains('noopener')).map(a => a.href)"), [])
    stamp = await p.ev("/v=(\\w+)/.exec([...document.scripts].find(s => s.src.includes('/js/gronsaker.js')).src)[1]")
    c.ok('a letter about the page says which version it is of, and nothing else', [await p.ev("decodeURIComponent(document.getElementById('gr-mail').href)"), await p.text('.gr-write')], [f'mailto:pa@kvotab.se?subject=Grönsakslandet, version {stamp}', f'Är något fel, eller saknar ni något? Skriv till oss. Version {stamp}.'])
    # Each button, tab and heading that it speaks of is called that elsewhere on the page too.
    files = [os.path.join(ROOT, 'gronsaker', 'js', f) for f in os.listdir(os.path.join(ROOT, 'gronsaker', 'js'))] + [os.path.join(ROOT, 'family', 'js', 'family-words.js')]
    page = re.sub(r'(?s)<dialog class="gr-dialog" id="gr-help".*?</dialog>', '', open(os.path.join(ROOT, 'gronsaker.html'), encoding='utf-8').read()) + ''.join(open(f, encoding='utf-8').read() for f in files if f.endswith('.js'))
    c.ok('what it speaks of is there', [w for w in sorted(set(await p.js("[...document.querySelectorAll('#gr-help i')].map(e => e.textContent)"))) if w not in page], [])
    # The numbers are those that the game goes by.
    said = re.sub(r'\s+', ' ', await p.ev("document.getElementById('gr-help').textContent"))
    n = await p.js('({ sorts: GR_VEG.VEG.filter(v => !v.quiet).length, kinds: GR_VEG.KINDS.length, need: GR_GAME.CLOVER, p: GR_GAME.POINTS, at: GR_GAME.LEVELS.map(l => l.at), goal: GR_STORE.member("x", "rav").goal })')
    word = ['noll', 'en', 'två', 'tre', 'fyra', 'fem', 'sex', 'sju', 'åtta', 'nio', 'tio']
    c.has('of the packets', said, f'Fröpåsarna är {n["sorts"]}, ', f'När ni har ätit sorten {n["at"][1]} dagar gror det, efter {n["at"][2]} är det en planta och efter {n["at"][3]} är den färdig att skörda.')
    c.has('of the clover', said, f'har {word[n["kinds"]]} blad', f'{word[n["need"]].capitalize()} av dem på samma dag blir en treklöver, alla {word[n["kinds"]]} en fyrklöver.')
    c.has('of the drops', said, f'en droppe vatten för varje sort ni äter på en dag och {word[n["p"]["first"]]} till när sorten är ny för er', f'En treklöver ger {word[n["p"]["clover"]]} droppar, en hel regnbåge {word[n["p"]["rainbow"]]}, och en fyrklöver {word[n["p"]["clover"] + n["p"]["fourth"]]}, precis som en rad på bingobrickan.')
    c.ok('... a row gives as many as a four-leaf clover, and a sort one', [n['p']['row'], n['p']['sort']], [n['p']['clover'] + n['p']['fourth'], 1])
    c.has('of the copies', said, f'sparar de {word[await p.ev("GR_SAFE.DAYS")]} senaste dagarna och sedan en i veckan, {word[round(await p.ev("GR_SAFE.WEEKS") * 7 / 30)]} månader bakåt')
    c.has('of the goal', said, f'{word[n["goal"]].capitalize()} sorter om dagen är sidans förslag', 'Där kan målet också gälla per vecka: då räknas olika sorter från måndag till söndag')
    c.ok('of what is never proposed', await p.js("GR_VEG.VEG.filter(v => v.quiet).map(v => v.name)"), ['Stjärnfrukt', 'Paranötter', 'Hampafrön'])
    c.has('... all three are there', said, 'Paranötter, hampafrön och stjärnfrukt föreslår sidan aldrig')
    # By the keys at a computer.
    q = await c.page(1180, 760, touch=False)
    await q.load(family('Mamma'))
    await q.click('[data-on-click="gr:help"]')
    await q.when(is_open('help'))
    await q.ev(f"({folds}[1].querySelector('summary').focus(), 1)")
    await q.key('Enter')
    await c.soon(q, 'by Enter too', f"{folds}.map(f => f.open)", [False, True, False, False, False, False])
    await q.key('Escape')
    await c.soon(q, 'and out again', is_open('help'), False)


NUTS = "GR_VEG.VEG.filter(v => v.kind === 'notter').map(v => v.id)"


@part
async def allergy(c):
    """What somebody cannot eat is never proposed, and can be written down all the same."""
    p = await c.page()
    nutty = {'cards': {WEEK: ['v:hasselnotter', 't:frontva', 'v:gurka', 'v:tomat', 'v:cashewnotter', 'v:morot', 'v:majs', 'v:kiwi', 'v:mandel'] + ['v:svartrot'] * 7}, 'wish': ['cashewnotter'], 'days': eaten(' | '.join(f'2026-12-{d}: m1 mandel valnotter gurka; m2 mandel valnotter' for d in (20, 21, 22, 23)))}
    await p.load(family('Mamma', 'Elsa', **nutty))
    front = "[...document.querySelectorAll('.gr-usual .gr-tile')].map(t => t.dataset.veg)"
    c.ok('what they eat most lies in front, nuts too', await p.js(f"['mandel', 'valnotter'].every(id => {front}.includes(id))"))
    await p.click('[data-on-click="gr:settings"]')
    await p.when(is_open('settings'))
    c.ok('each kind but the first can be left out, and nuts and seeds each by themselves', await p.js("[...document.querySelectorAll('#gr-settings [data-part=off] ~ * [role=switch], #gr-settings [data-part=off] ~ [role=switch]')].slice(0, 4).map(b => [b.getAttribute('aria-label'), b.getAttribute('aria-checked')])"), [[k, 'true'] for k in ('Nötter', 'Frön', 'Frukt', 'Bär')])
    await p.click('[role="switch"][aria-label="Nötter"]')
    await c.soon(p, 'nuts are left out', 'GR.inspect().all.off', ['gnotter'])
    chips = texts('.gr-chips[aria-label="Rätter"] .gr-chip')
    c.ok('and with them the dish that is named after them, whatever seeds it may have', await p.js(chips), lambda got: 'Nötblandning' not in got and 'Müsli' in got)
    await p.click('[role="switch"][aria-label="Frön"]')
    await c.soon(p, 'and seeds', 'GR.inspect().all.off', ['gnotter', 'gfron'])
    await shut(p, 'settings')
    c.ok('their drawer is gone', await p.js(CHEST), [[k, False] for k in KINDS[:3]])
    c.ok('nor do they lie in front', await p.js(f"{front}.filter(id => {NUTS}.includes(id))"), [])
    card = f"GR.inspect().all.cards['{WEEK}']"
    c.ok('the card of the week has other squares in place of theirs, but for the one that is crossed', await p.js(f"(k => [k.length, k.filter(x => x.startsWith('v:') && {NUTS}.includes(x.slice(2)) || (GR_GAME.TASKS[x.slice(2)] || {{}}).kind === 'notter'), k[2], k[3], k[7]])({card})"), [16, ['v:mandel'], 'v:gurka', 'v:tomat', 'v:kiwi'])
    await tab(p, 'Fröpåsar')
    c.ok('there are fewer packets, but those that they have are kept', [await p.text('.gr-packsum'), await p.js("[...document.querySelectorAll('.gr-packkind')].map(b => b.getAttribute('aria-label'))"), await p.count('.gr-pack')], ['3av 120 fröpåsar', ['Grönsaker: 1 av 72', 'Frukt: 0 av 31', 'Bär: 0 av 15', 'Nötter och frön: 2 av 2'], 121])
    # The wheel, the guessing game and what is thought of are asked many times over.
    c.ok('nothing that the page thinks of itself is a nut', await p.js(f"""(() => {{ const all = GR.inspect().all, nuts = new Set({NUTS}), got = new Set(), day = i => GR_STORE.plus('{TODAY}', i);
      for (let i = 0; i < 90; i++) {{ for (const s of GR_GAME.wheel(all, day(i), Math.random)) got.add(s.id || s); for (const q of GR_GAME.quiz(all, Math.random)) [q.id, ...q.options].forEach(x => got.add(x)); const h = GR_GAME.hint(all, day(i)); if (h) h.ideas.forEach(x => got.add(x)); GR_GAME.usual(all, day(i), 16).forEach(x => got.add(x)); }}
      return [got.size > 60, [...got].filter(id => nuts.has(id))]; }})()"""), [True, []])
    await tab(p, 'Landet')
    await p.type('#gr-find', 'mand')
    await c.soon(p, 'whoever writes it finds it', "[...document.querySelectorAll('.gr-found .gr-tile')].map(t => t.dataset.veg)[0]", 'mandel')
    await p.veg('mandel', '.gr-found')
    await c.soon(p, 'and can note it', ate('m1', 'm2'), [['mandel']] * 2)
    await p.click('.gr-clear')
    c.ok('of what is left there are three kinds, and the nut that was eaten is a fourth', await p.js(texts('.gr-cloverrow')), ['1 av 4 blad. Med en grönsak och en frukt blir det en treklöver.'])
    await p.ev("(GR_PACKETS.packet('hasselnotter'), 1)")
    await p.when(is_open('packet'))
    c.has('its packet says that it is left out', await p.text('#gr-packet'), 'Ni har stängt av nötter under Familjen och inställningar. Därför föreslås den inte.')
    await shut(p, 'packet')
    # One sort alone.
    await p.ev("(GR_PACKETS.packet('kiwi'), 1)")
    await p.press('Allergi? Föreslå den inte')
    await c.soon(p, 'one sort alone is left out from its packet', "[GR.inspect().all.off, [...document.querySelectorAll('#gr-packet button')].map(b => b.textContent.trim()).filter(t => t === 'Ta med den igen' || t.startsWith('Allergi')).join()]", [['gnotter', 'gfron', 'kiwi'], 'Ta med den igen'])
    c.has('which says so', await p.text('#gr-packet'), 'Den föreslås inte. Det går ändå att skriva upp den.')
    c.ok('the square with it has been exchanged', await p.js(f"{card}.includes('v:kiwi')"), False)
    await shut(p, 'packet')
    await p.drawer('frukt')
    c.ok('it does not lie among the others', await p.js(f"[{SHELF}.length, !!document.querySelector('.gr-shelf [data-veg=kiwi]')]"), [31, False])
    await p.reload()
    c.ok('it is kept', await p.all('all.off'), ['gnotter', 'gfron', 'kiwi'])
    await p.click('[data-on-click="gr:settings"]')
    await p.when(is_open('settings'))
    c.has('the settings name it', await p.text('#gr-settings-body'), 'De här sorterna föreslås inte:', 'Kiwi')
    await p.click('[aria-label="Ta med Kiwi igen"]')
    await p.click('[role="switch"][aria-label="Nötter"]')
    await p.click('[role="switch"][aria-label="Frön"]')
    await c.soon(p, 'all of it can be taken in again', 'GR.inspect().all.off', [])
    await shut(p, 'settings')
    c.ok('and there are four drawers', await p.js(CHEST), [[k, False] for k in KINDS])
    c.ok('and that dish', await p.js(chips), lambda got: 'Nötblandning' in got and 'Fil med bär' in got)
    q = await c.page()
    await q.load(family('Mamma', off=['bar']))
    c.ok('no berries, and none with yoghurt', await q.js(chips), lambda got: 'Fil med bär' not in got and 'Smoothie' in got and 'Nötblandning' in got)
    # With two kinds left there is no clover to be had, and none is spoken of.
    await q.load(family('Mamma', off=['frukt', 'notter'], days=eaten(f'{TODAY}: m1 gurka hallon')))
    c.ok('no clover where there is none to be had', [await q.count('.gr-cloverrow'), await q.js(CHEST)], [0, [['gront', False], ['bar', False]]])
    # Vegetables alone.
    await q.load(family('Mamma', off=['frukt', 'bar', 'notter'], days=eaten(f'{TODAY}: m1 gurka')))
    c.ok('one drawer', await q.js(CHEST), [['gront', False]])
    await tab(q, 'Fröpåsar')
    c.ok('one kind is no choice', [await q.count('.gr-packkind'), await q.text('.gr-packsum')], [0, '1av 72 fröpåsar'])


@part
async def careful(c):
    """What to be careful with is said where it lies, and what is left out is not proposed by a roundabout way."""
    p = await c.page()
    await p.load(family('Mamma', 'Elsa', wish=['mandel', 'kiwi', 'cashewnotter'], days=eaten(' | '.join(f'2026-12-{d}: m1 paranotter gurka; m2 paranotter' for d in (20, 21, 22, 23)))))
    await p.drawer('notter')
    c.has('over the nuts', await p.text('.gr-care'), 'Hela nötter kan fastna i halsen. Barn under fem år får dem malda, finhackade eller som slätt nötsmör.')
    await p.press('Allergi? Välj vad som ska vara med')
    await p.when(is_open('settings'))
    c.ok('from there one comes straight to what can be left out', await p.js("(h => { const o = document.querySelector('.gr-parts').getBoundingClientRect(), b = { top: o.bottom }, r = h.getBoundingClientRect(); return [h.textContent, r.top >= b.top - 1 && r.top < b.top + 30]; })(document.querySelector('#gr-settings [data-part=off]'))"), ['Allergi? Välj vad som ska vara med', True])
    await p.click('[role="switch"][aria-label="Nötter"]')
    await c.soon(p, 'without nuts', 'GR.inspect().all.off', ['gnotter'])
    await shut(p, 'settings')
    c.ok('there are the seeds, and no word of nuts', [await p.js("document.querySelector('.gr-drawer[data-kind=notter]').getAttribute('aria-label')"), 'fastna' in await p.text('.gr-care')], ['Frön', False])
    await tab(p, 'Fröpåsar')
    await p.press('Vill prova', '#gr-packets .gr-chip')
    await p.press('Dela som inköpslista')
    await c.soon(p, 'nobody is sent to buy a nut that was wished for before', SENT, [['Att köpa: kiwi.']])

    # On the packets, one by one.
    q = await c.page()
    await q.load(family('Mamma', 'Elsa', days=eaten(' | '.join(f'2026-12-{d}: m1 paranotter gurka; m2 paranotter' for d in (20, 21, 22, 23)))))
    c.ok('what is never proposed does not lie in front, however often it was eaten', await q.js("[...document.querySelectorAll('.gr-usual .gr-tile')].map(t => t.dataset.veg).filter(id => GR_VEG.BY[id].quiet)"), [])
    await tab(q, 'Fröpåsar')
    c.ok('for those who ate it, it is one more among the packets', [await q.text('.gr-packsum'), await q.count('.gr-pack:not(.is-none)')], ['2av 136 fröpåsar', 2])
    look = "((stop, care, wish, tip) => [stop && !stop.matches('.is-care') ? stop.textContent : '', care ? care.textContent : '', !!wish, !!tip])(document.querySelector('#gr-packet .gr-stop'), document.querySelector('#gr-packet .gr-stop.is-care'), document.querySelector('#gr-packet .gr-wish'), document.querySelector('#gr-packet .is-tip'))"
    choke, never = 'Hela nötter kan fastna i halsen. Barn under fem år får dem malda, finhackade eller som slätt nötsmör.', ' Därför föreslår sidan den aldrig.'
    for id, want in (('gurka', ['', '', True, True]), ('hasselnotter', ['', choke, True, True]), ('grapefrukt', ['', 'Grapefrukt kan ändra hur en medicin verkar. Tar du medicin? Fråga på apoteket först.', True, True]),
                     ('kantareller', ['', 'Plocka bara svamp som en vuxen säkert vet är ätlig. Det minsta osäker? Låt den stå.', True, True]),
                     ('paranotter', [f'Barn ska helst inte äta paranötter.{never}', choke, True, True]), ('stjarnfrukt', [f'Den som är njursjuk ska inte äta stjärnfrukt.{never}', '', True, True])):
        await q.ev(f"(GR_PACKETS.packet('{id}'), 1)")
        await q.when(is_open('packet'))
        c.ok(f'{id}: what stands on its packet', await q.js(look), want)
        await shut(q, 'packet')
    # A tip that has something in it that is left out here.
    for off, want in (([], True), (['apple'], False)):
        await q.ev(f"(GR.app.change(() => {{ GR.app.all.off = {json.dumps(off)}; }}, {{ anew: true }}), GR_PACKETS.packet('rotselleri'), 1)")
        await q.when(is_open('packet'))
        c.ok(f'{off or "nothing"} left out: is there a tip with apple in it', 'äpple' in await q.text('#gr-packet'), want)
        await shut(q, 'packet')
    # The wheel, when it stops at a nut.
    await tab(q, 'Lek')
    await q.ev("(GR_GAME.wheel = () => ['mandel', 'hasselnotter', 'valnotter', 'cashewnotter', 'jordnotter', 'pistagenotter', 'pekannotter', 'macadamianotter', 'pinjenotter', 'hasselnotter'], 1)")
    await q.press('Snurra', '#gr-play button')
    await q.press('Snurra', '#gr-game .gr-dialog-foot button')
    await q.when(there('.gr-wheel-name'), 'the wheel stops')
    c.has('the wheel says it too', await q.text('.gr-wheel-said'), choke)
    await shut(q, 'game')
    # A dish that has nothing in it but what is left out: it was eaten all the same.
    r = await c.page()
    await r.load(family('Mamma', 'Elsa', off=['gnotter', 'gfron']))
    await r.type('#gr-find', 'Elsa åt fröknäcke')
    await r.click('.gr-found button', 0, 'Fröknäcke: vad var det i?')
    await r.when(is_open('sheet'))
    c.ok('all of it is there, and nothing is ticked', await r.js("[document.querySelectorAll('#gr-sheet .gr-grid .gr-tile').length, document.querySelectorAll('#gr-sheet .gr-tile.is-on').length, document.querySelector('#gr-sheet .gr-dialog-foot .gr-btn-go').disabled]"), [5, 0, True])


@part
async def meant(c):
    """What a word or a press was meant for."""
    p = await c.page()
    await p.load(family('Mamma', 'Elsa', 'Nils'))
    none = 'Object.keys(GR.inspect().all.days).length'
    # Enter notes what the word is, and not whatever has it somewhere in its name.
    for word in ('ost', 'ris', 'ägg', 'potatis', 'kött'):
        await p.type('#gr-find', word)
        await p.when(there('.gr-found'))
        await p.key('Enter')
        await beside(p, 300)
        c.ok(f'”{word}” and Enter: nothing is noted', [await p.js(none), await p.ev("document.getElementById('gr-find').value")], [0, word])
    for word, id in (('blåb', 'blabar'), ('morötter', 'morot'), ('Hassel', 'hasselnotter')):
        await p.type('#gr-find', word)
        await p.when(there('.gr-found .gr-tile'))
        await p.key('Enter')
        await c.soon(p, f'”{word}” and Enter is that', ate('m1') + f"[0].includes('{id}')", True)
    # Several are found: the word stays for the next of them, and gives way to the next word.
    await p.type('#gr-find', 'melon')
    await p.when("document.querySelectorAll('.gr-found .gr-tile').length > 1")
    await p.veg('vattenmelon', '.gr-found')
    await c.soon(p, 'one of several that were found', ate('m1') + "[0].includes('vattenmelon')", True)
    c.ok('the others are there still', [await p.ev("document.getElementById('gr-find').value"), await p.js("document.querySelectorAll('.gr-found .gr-tile').length > 1")], ['melon', True])
    await p.click('#gr-find')
    await c.soon(p, 'and what is written next takes the place of the word', "(f => [document.activeElement === f, f.value, f.selectionEnd - f.selectionStart])(document.getElementById('gr-find'))", [True, '', 0])
    await p.call('Input.insertText', {'text': 'päron'})
    await c.soon(p, 'as here', "[document.getElementById('gr-find').value, !!document.querySelector('.gr-found [data-veg=paron]')]", ['päron', True])

    # A line that says something: whoever presses it sends it away, and presses nothing else.
    q = await c.page()
    await q.load(family('Mamma', 'Elsa', 'Nils', days=eaten('2026-12-24: m1 gurka')))
    at = "(r => [r.left + r.width / 2, r.top + r.height / 2])(document.getElementById('gr-toast').getBoundingClientRect())"
    await q.ev("(window.__moment = 0, window.__hits = [], addEventListener('click', e => { __hits.push((e.target.closest('button, #gr-toast') || {}).id || (e.target.closest('button') || {}).className || e.target.tagName); }, true), 1)")
    # (All of that first moment in one go, and the clock stands still as soon as it is over. A question takes its time on a slow
    # computer, and whatever should have come meanwhile comes at once when the clock is let go: the line would have gone by itself.)
    c.ok('in the first moment a press is for what lies under it', await q.ev("""(t => {
      GR_DOM.toast('Ett ganska långt meddelande, som ligger över knapparna');
      const came = performance.now(), r = t.getBoundingClientRect(), under = !document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2).closest('#gr-toast');
      new MutationObserver((l, o) => { if (!t.classList.contains('is-new')) { o.disconnect(); __hold(); window.__moment = performance.now() - came; } }).observe(t, { attributes: true });
      return under; })(document.getElementById('gr-toast'))"""))
    await q.when("!document.getElementById('gr-toast').classList.contains('is-new')")
    c.ok('and that moment is as long as a press can be on its way', await q.ev('__moment'), lambda ms: ms > 300)
    await q.push(*await q.js(at))
    await c.soon(q, 'then it is for the line, that goes', "[document.getElementById('gr-toast').hidden, __hits]", [True, ['gr-toast']])
    await q.ev('__go(), 1')
    # With the heads at the top it lies under them, and it never lies over the strip.
    await q.drawer('gront')
    await q.when(there('#gr-who'))
    await q.ev("(GR_DOM.toast('Något att säga'), __hold(600), 1)")
    c.ok('the line leaves the heads free', await q.ev(f"{OVER}(document.getElementById('gr-toast').getBoundingClientRect(), document.getElementById('gr-who').getBoundingClientRect())"), False)
    await q.ev("__go(), document.getElementById('gr-toast').click(), 1")
    await q.ev("(c => { c.scrollTop += document.getElementById('gr-askrow').getBoundingClientRect().top - c.getBoundingClientRect().top - 72; return 1; })(document.getElementById('gr-content'))")
    await q.still()
    await q.veg('tomat', '.gr-usual')
    await q.when("document.getElementById('gr-given').parentNode.id === 'gr-askrow' && !document.getElementById('gr-given').hidden && !document.getElementById('gr-who').hidden")
    await q.ev("(GR_DOM.toast('Något mer att säga'), __hold(600), 1)")
    c.ok('and the strip', await q.ev(f"{OVER}(document.getElementById('gr-toast').getBoundingClientRect(), document.getElementById('gr-given').getBoundingClientRect())"), False)
    await q.ev('__go(), 1')
    # At a computer it does not lie over the tabs.
    r = await c.page(1180, 760, touch=False)
    await r.load(family('Mamma', 'Elsa'))
    await r.ev("(GR_DOM.toast('Något att säga som tar lite plats på bredden, så att man ser'), __hold(600), 1)")
    c.ok('at a computer: nor over the tabs and the buttons', await r.js(f"[...document.querySelectorAll('.gr-tabs button, .gr-top button')].filter(b => b.getClientRects().length && {OVER}(b.getBoundingClientRect(), document.getElementById('gr-toast').getBoundingClientRect())).length"), 0)

    # A new day is about everybody, and whoever takes up the phone in the morning means today.
    s = await c.page(now='2026-12-25T20:00:00')
    await s.load(family('Mamma', 'Elsa', 'Nils', here=['m2'], days=eaten(f'{TODAY}: m2 gurka')))
    c.ok('the same evening it is still about her', await s.all('all.here'), ['m2'])
    await s.click('.gr-day-step')
    await s.when(f"GR.inspect().day === '{YESTERDAY}'")
    await s.ev("""(Object.defineProperty(document, 'hidden', { get: () => window.__away, configurable: true }), window.__away = true, document.dispatchEvent(new Event('visibilitychange')), __day('2026-12-26T07:30:00'), window.__away = false, document.dispatchEvent(new Event('visibilitychange')), 1)""")
    await c.soon(s, 'the next morning', '[GR.inspect().day, GR.inspect().all.here]', ['2026-12-26', []])
    # On a tile there is room for three heads; of more than that two are shown, and how many more there are.
    t = await c.page()
    await t.load(family(*SIX, days=eaten(f'{TODAY}: ' + '; '.join(f'm{i} gurka' for i in range(1, 6)) + '; m6 tomat')))
    c.ok('five of six', await t.js("(e => [e.querySelectorAll('.gr-mini').length, e.textContent.trim()])(document.querySelector('.gr-usual [data-veg=gurka] .gr-tile-who'))"), [2, '+3'])


# ── Days ─────────────────────────────────────────────────────────────────────

@part
async def days(c):
    p = await c.page()
    await p.load(family('Mamma', 'Elsa', days=eaten('2026-12-23: m1 tomat')))
    pill = "[...document.querySelectorAll('.gr-day-name > *')].map(e => e.textContent)"
    c.ok('it begins with today', await p.js(pill), ['I dag', 'fre 25 dec'])
    c.ok('there is no tomorrow', await p.ev("document.querySelectorAll('.gr-day-step')[1].disabled"))
    await p.click('.gr-day-step', 0)
    await c.soon(p, 'yesterday', pill, ['I går', 'tors 24 dec'])
    c.ok('the question is about then', await p.text('#gr-question'), 'Vad åt alla i går?')
    await p.veg('gurka')
    await c.soon(p, 'what is pressed now was eaten then', f"[{ate('m1', day=YESTERDAY)}, {ate('m1')}]", [[['gurka']], [[]]])
    await beside(p, 900)
    await p.click('.gr-day-step', 0)
    await c.soon(p, 'the day before', pill, ['I förrgår', 'ons 23 dec'])
    await beside(p, 900)
    await p.click('.gr-day-step', 0)
    await c.soon(p, 'and one more', pill, ['Tisdag', '22 dec'])
    c.ok('asked for by its name', await p.text('#gr-question'), 'Vad åt alla i tisdags?')
    await today(p)
    c.ok('and to today again', await p.js(pill), ['I dag', 'fre 25 dec'])
    c.ok('nothing of it is here', await p.count('.gr-plant'), 0)

    # The day turns at four, not at midnight.
    q = await c.page(now='2026-12-25T23:40:00')
    await q.load(family('Mamma'))
    await q.veg('gurka')
    await c.soon(q, 'late in the evening', ate('m1'), [['gurka']])
    for clock, name in (('2026-12-26T00:30:00', '2026-12-25'), ('2026-12-26T03:59:00', '2026-12-25'), ('2026-12-26T04:01:00', '2026-12-26')):
        await q.ev(f"__day('{clock}'); dispatchEvent(new Event('focus')); 1")
        await c.soon(q, f'at {clock[11:16]} the day is', 'GR.inspect().day', name)
    c.ok('the new day is empty', [await q.count('.gr-plant'), await q.js(pill)], [0, ['I dag', 'lör 26 dec']])
    # Over Sunday night the week gets a new card; one that looks at an old day is left there.
    await q.click('.gr-day-step', 0)
    await q.when("GR.inspect().day === '2026-12-25'")
    await q.ev("__day('2026-12-28T08:00:00'); dispatchEvent(new Event('focus')); 1")
    c.ok('whoever looks at another day stays there', await q.ev('GR.inspect().day'), '2026-12-25')
    await today(q)
    await c.soon(q, 'a new week, a new card', 'Object.keys(GR.inspect().all.cards)', ['2026-W52', '2026-W53'])

    # Summer and winter, day and night.
    for clock, light, season in (('2026-12-25T17:00:00', 'night', 'winter'), ('2026-06-20T21:00:00', 'day', 'summer'), ('2026-04-10T12:00:00', 'day', 'spring'), ('2026-10-10T17:40:00', 'dusk', 'autumn')):
        r = await c.page(now=clock)
        await r.load(family('Mamma'))
        c.ok(f'the garden at {clock}', await r.js('[GR.inspect().scene.light, GR.inspect().scene.season]'), [light, season])


# ── What comes of it ─────────────────────────────────────────────────────────

@part
async def garden(c):
    p = await c.page()
    four = eaten(f'{TODAY}: m1 tomat morot gurka aubergine; m2 tomat')
    await p.load(family('Mamma', 'Elsa', days=four, cards={WEEK: ['v:svartrot'] * 16}))
    bands = "[...document.querySelectorAll('.b-band.is-on')].map(b => b.dataset.c)"
    c.ok('a band for each colour that was eaten', await p.js(bands), ['rod', 'gul', 'gron', 'lila'])
    c.ok('it says how many, and which is left', await p.text('.gr-bowrow'), '4 av 5 färger. Bara något vitt eller brunt kvar.')
    c.ok('no thing yet: four sorts for the first time are eight drops', [await p.count('.gr-thing'), await p.ev("document.querySelector('.gr-next').getAttribute('aria-label')")], [0, 'Nästa sak i landet: 2 droppar kvar. Visa alla saker'])
    await p.click('.gr-bed[data-who="m1"]')
    await p.when("GR.inspect().all.here.join() === 'm1'")
    await p.veg('blomkal', '.gr-shelf')
    await c.soon(p, 'the whole rainbow', bands, ['rod', 'gul', 'gron', 'lila', 'vit'])
    await p.when("__said.toasts.some(t => t.startsWith('Hela regnbågen!'))", 'a word of the rainbow')
    await gone(p)
    await p.when(is_open('new'), 'a new thing in the garden')
    c.has('ten drops: the watering can', await p.text('#gr-new'), 'Nytt i landet', 'Vattenkannan')
    await p.press('Titta i landet')
    await p.when(there('.gr-thing[data-id="vattenkanna"]'))
    c.ok('she has reached her goal and has her wreath', await p.js("[...document.querySelectorAll('.gr-bed')].map(b => b.classList.contains('is-won'))"), [True, False])
    await p.click('.gr-next')
    await p.when(is_open('sheet'))
    c.has('what stands there and what is to come', await p.text('#gr-sheet-body'), '13 droppar vatten har landet fått.', '12 droppar till')
    await shut(p, 'sheet')
    await p.ev(f"(GR.app.setDay('{YESTERDAY}'), 1)")
    await p.veg('tomat')
    await c.soon(p, 'with several left they are told apart', texts('.gr-bowrow:not(.gr-cloverrow)'), ['1 av 5 färger. Kvar till regnbågen: något gult eller orange, något grönt, något blått eller lila och något vitt eller brunt.'])
    await p.ev(f"(GR.app.setDay('{TODAY}'), 1)")
    await p.click('.gr-next')
    await p.when(is_open('sheet'))
    c.ok('fifteen things, one of them here', [await p.count('.gr-things-list li'), await p.js(texts('.gr-things-list li.is-here b'))], [15, ['Vattenkannan']])
    await shut(p, 'sheet')
    await p.veg('blomkal', '.gr-shelf')
    await c.soon(p, 'what is taken back is taken back everywhere', f"[{bands}.length, document.querySelectorAll('.gr-thing').length, document.querySelectorAll('.is-won').length]", [4, 0, 0])
    # The goal alone.
    q = await c.page()
    await q.load(family('Mamma', 'Elsa', days=eaten(f'{TODAY}: m1 gurka broccoli spenat arter; m2 gurka broccoli spenat arter | 2026-12-22: m1 gurka broccoli spenat arter avokado | 2026-12-21: m1 gurka | 2026-12-20: m1 gurka | 2026-12-19: m1 gurka'), cards={WEEK: ['v:svartrot'] * 16}))
    await q.veg('avokado')
    await q.when("__said.toasts.includes('Mamma och Elsa har nått sina mål!')", 'a word of the goals')
    await q.veg('kalrabbi', '.gr-shelf')
    await q.when("__said.toasts.includes('Ny sort! Kålrabbi har fått en egen fröpåse.')", 'a word of the new sort')
    c.ok('and nothing more was said', len(await q.js('[...new Set(__said.toasts)]')), 2)


    # Everything has come: what was the way to the next thing is still the way to the list.
    r = await c.page()
    eight = 'gurka tomat morot majs gullok rodlok spenat vitkal'
    await r.load(family('Mamma', 'Elsa', days=eaten(' | '.join(f'2026-{m:02d}-{d:02d}: m1 {eight}' for m in (8, 9, 10, 11) for d in range(1, 29)))))
    c.ok('fifteen things, and nothing more to wait for', await r.js("[new Set([...document.querySelectorAll('.gr-thing[data-id]')].map(e => e.dataset.id)).size === 15, document.querySelector('.gr-next').getAttribute('aria-label'), document.querySelector('.gr-next').classList.contains('is-done')]"), [True, 'Allt har kommit. Visa alla saker', True])
    await r.click('.gr-next')
    await r.when(is_open('sheet'))
    c.has('the list says so', await r.text('#gr-sheet-body'), 'Allt som kan komma har kommit. Landet är färdigt, och det är ert.', 'Tomatballongen')
    c.ok('all fifteen are here', await r.count('.gr-things-list li.is-here'), 15)


@part
async def week(c):
    p = await c.page()
    await p.load(family('Mamma', 'Elsa', days=eaten('2026-12-15: m1 gurka | 2026-12-21: m1 gurka tomat | 2026-12-23: m1 gurka morot; m2 gurka')))
    await tab(p, 'Veckan')
    c.ok('the week', [await p.text('.gr-weeknav h2'), await p.text('.gr-weeknav > div span')], ['Den här veckan', '21–27 december'])
    c.ok('so many sorts', await p.text('.gr-big'), '3olika sorter')
    c.ok('what there is to be glad of', await p.js(texts('.gr-facts li:not(.gr-kindrow)')), ['2 fler än veckan innan', '2 nya för er', '3 av 5 färger'])
    c.ok('the days', await p.js("[...document.querySelectorAll('.gr-col')].map(b => [b.querySelector('.gr-col-n').textContent, b.disabled])"), [['2', False], ['–', False], ['2', False], ['–', False], ['–', False], ['', True], ['', True]])
    c.ok('each of them, with something of their own', await p.js(texts('.gr-each-row .gr-each-name')), ['MammaNya smaker: tomat och morot', 'ElsaNy smak: gurka'])
    c.ok('and what it was, in pictures', await p.js("[...document.querySelectorAll('.gr-each-pics')].map(e => e.getAttribute('aria-label'))"), ['tomat, morot och gurka', 'gurka'])
    # How much each of them had, and when a goal was reached, is told of one at a time.
    c.ok('nobody has a number here', await p.js("[...document.querySelectorAll('.gr-each-row')].filter(e => /\\d/.test(e.textContent)).length"), 0)
    await p.click('.gr-each-row')
    await p.when(is_open('sheet'))
    c.has('one of them alone', await p.text('#gr-sheet'), 'Mamma', '3olika sorter, vecka 52', 'Nya smaker: tomat och morot.', 'Målet är 5 sorter om dagen.')
    c.ok('a mark for each day that has been', await p.js("[document.querySelectorAll('#gr-sheet .gr-goaldots i').length, document.querySelectorAll('#gr-sheet .gr-goaldots .is-on').length]"), [5, 0])
    await p.press('Morot', '#gr-sheet .gr-chip')
    await p.when(is_open('packet'), 'each of the sorts opens its packet')
    c.ok('and the box is gone', await p.ev(is_open('sheet')), False)
    await shut(p, 'packet')
    c.ok('a square for each sort of a day', await p.count('.gr-col-cells i'), 4)
    c.ok('the heap has them all', await p.count('.gr-barrow .gr-pic'), 3)
    await p.click('.gr-weeknav button', 0)
    await c.soon(p, 'the week before', texts('.gr-weeknav h2, .gr-weeknav > div span, .gr-big b'), ['Vecka 51', '14–20 december', '1'])
    c.ok('of whoever had nothing there is nothing to open', await p.js("[...document.querySelectorAll('.gr-each-row')].map(e => [e.tagName, e.querySelector('.gr-each-name').textContent])"), [['BUTTON', 'Mamma'], ['DIV', 'ElsaInget uppskrivet']])
    c.ok('it goes no further than there is something', await p.js("[...document.querySelectorAll('.gr-weeknav button')].map(b => b.disabled)"), [True, False])
    c.ok('a week without a card has none', await p.all('Object.keys(all.cards)'), [WEEK])
    await p.click('.gr-weeknav button', 1)
    await p.when("document.querySelector('.gr-weeknav h2').textContent === 'Den här veckan'")
    await p.press('Spara veckan som bild')
    await p.when('__said.shared.length + __said.saved.length')
    said = await p.js('[...__said.shared.flat(), ...__said.saved]')
    c.ok('the picture', said[0][0], 'gronsaker-vecka-52.png')
    c.ok('it is 1080 by 1350 and has something on it', await p.js("GR_WEEK.picture(GR_GAME.week(GR.inspect().all, '%s'), 'vecka 52').then(b => createImageBitmap(b).then(i => [i.width, i.height, b.size > 60000])).then(v => { window.__pic = v; }) && 1" % TODAY), 1)
    await c.soon(p, 'its size', 'window.__pic || null', [1080, 1350, True])
    # A phone lets a page share only straight after a press: a picture that took too long to draw is sent by the next one.
    await p.ev('''(() => { const m = window.matchMedia.bind(window), s = navigator.share.bind(navigator), b = HTMLCanvasElement.prototype.toBlob;
      window.matchMedia = q => (q === '(pointer: coarse)' ? { matches: true } : m(q)); window.__no = 1; window.__drawn = 0;
      HTMLCanvasElement.prototype.toBlob = function (...a) { window.__drawn++; return b.apply(this, a); };
      Object.defineProperty(Navigator.prototype, 'share', { value: async o => { if (window.__no) { window.__no--; throw new DOMException('too late', 'NotAllowedError'); } return s(o); }, configurable: true, writable: true });
      __said.shared.length = __said.saved.length = 0; return 1; })()''')
    await p.press('Spara veckan som bild')
    await p.when("__said.toasts.includes('Bilden är klar. Tryck en gång till.')", 'it says that the picture is done')
    c.ok('a phone that says it is too late has been given nothing', await p.js('[__said.shared.length, __said.saved.length, __drawn]'), [0, 0, 1])
    await p.press('Spara veckan som bild')
    await c.soon(p, 'the next press sends the same picture at once', "[__said.shared.map(s => s[0].slice(0, 2)), __said.saved.length, __drawn]", [[['gronsaker-vecka-52.png', 'image/png']], 0, 1])
    await p.click('.gr-col', 2)
    await c.soon(p, 'a press on a day goes there', '[GR.inspect().tab, GR.inspect().day]', ['today', '2026-12-23'])
    await tab(p, 'Veckan')
    c.ok('the week is still this one', await p.text('.gr-weeknav h2'), 'Den här veckan')

    q = await c.page()
    await q.load(family('Mamma', 'Elsa'))
    await tab(q, 'Veckan')
    c.has('an empty week is told kindly', await q.text('#gr-week'), 'Skottkärran är tom än så länge.')
    c.ok('and has no chart', await q.count('.gr-chart'), 0)
    # Nothing new, and a goal that was reached: whose it is says so, and nobody else's row does.
    await q.load(family('Mamma', 'Elsa', goal=1, days=eaten('2026-12-15: m1 gurka morot; m2 gurka | 2026-12-21: m1 gurka morot; m2 gurka | 2026-12-22: m1 gurka')))
    await tab(q, 'Veckan')
    c.ok('what they eat most', await q.js(texts('.gr-each-row .gr-each-name')), ['MammaOftast gurka', 'Elsa'])
    await q.click('.gr-each-row')
    await q.when(is_open('sheet'))
    c.has('how often the goal was reached', await q.text('#gr-sheet'), 'Målet nått 2 dagar. Det är 1 sort om dagen.')
    # One alone has it all on the page.
    await q.load(family('Kim', goal=2, days=eaten('2026-12-15: m1 gurka morot | 2026-12-21: m1 gurka morot | 2026-12-22: m1 gurka tomat')))
    await tab(q, 'Veckan')
    c.has('one alone', await q.text('#gr-week'), 'Din vecka', 'Ny smak: tomat.', 'Målet nått 2 dagar. Det är 2 sorter om dagen.')


# The days of a calendar that something was noted on, and how green each is.
GREEN = "[...document.querySelectorAll('.gr-date')].filter(e => e.dataset.green !== '0').map(e => [e.dataset.day, Number(e.dataset.green)])"
# What stands over it, and whether there is anything before it and after it.
OVER_IT = "[...document.querySelectorAll('.gr-weeknav h2, .gr-weeknav > div span')].filter(e => e.getClientRects().length).map(e => e.textContent).concat([...document.querySelectorAll('.gr-weeknav button')].filter(e => e.getClientRects().length).map(b => !b.disabled))"
SOME = eaten('2026-10-30: m1 gurka tomat | 2026-12-02: m1 gurka tomat morot majs apple; m2 gurka blabar | 2026-12-03: m2 gurka | 2026-12-24: m1 gurka kiwi')


@part
async def month(c):
    """A month: a calendar that is the greener the more there was, and all that it gave."""
    p = await c.page()
    await p.load(family('Mamma', 'Elsa', days=SOME))
    await tab(p, 'Veckan')
    views = "[...document.querySelectorAll('.gr-views [role=radio]')].map(b => [b.textContent, b.getAttribute('aria-checked')])"
    c.ok('the week first, and the two others beside it', await p.js(views), [['Vecka', 'true'], ['Månad', 'false'], ['År', 'false']])
    await p.press('Månad')
    await p.when(there('.gr-cal'))
    c.ok('the month that we are in', await p.js(OVER_IT), ['Den här månaden', 'december 2026', True, False])
    c.ok('the greener, the more', await p.js(GREEN), [['2026-12-02', 3], ['2026-12-03', 1], ['2026-12-24', 1]])
    c.ok('its days, from Monday to Sunday', await p.js("[...document.querySelectorAll('.gr-cal-row')].slice(1).map(r => [r.firstChild.textContent, ...[...r.children].slice(1).map(e => e.textContent)])"),
         [['49', '', '1', '2', '3', '4', '5', '6'], ['50', *map(str, range(7, 14))], ['51', *map(str, range(14, 21))], ['52', *map(str, range(21, 28))], ['53', '28', '29', '30', '31', '', '', '']])
    c.ok('what is to come cannot be pressed', await p.js("[...document.querySelectorAll('.gr-date:disabled')].map(b => b.textContent)"), ['26', '27', '28', '29', '30', '31'])
    c.ok('each day says what it was', await p.js("['02', '05', '24', '25', '28'].map(d => document.querySelector(`[data-day=\"2026-12-${d}\"]`)).map(b => [b.getAttribute('aria-label'), b.getAttribute('aria-current')])"),
         [['onsdag 2 december: 6 sorter', None], ['lördag 5 december: inget uppskrivet', None], ['torsdag 24 december: 2 sorter', None], ['fredag 25 december: inget uppskrivet', 'date'], ['måndag 28 december: inte än', None]])
    c.ok('and shows its colours, in the order of the rainbow', await p.js("['02', '03', '05'].map(d => [...document.querySelectorAll(`[data-day=\"2026-12-${d}\"] .gr-ribbon i`)].map(i => i.classList.contains('is-on')))"), [[True, True, True, True, False], [False, False, True, False, False], []])
    c.ok('a day is as wide as a finger needs', await p.js("[...document.querySelectorAll('.gr-date')].map(b => b.getBoundingClientRect()).filter(r => r.width < 38 || r.height < 44).length"), 0)
    c.ok('all that it gave', [await p.text('.gr-big'), await p.js(texts('.gr-facts li:not(.gr-kindrow)'))], ['7olika sorter', ['5 nya för er', '4 av 5 färger', '1 treklöver']])
    c.ok('what they had on the most days', await p.js(f"{texts('.gr-own-sorts')}[0]"), lambda t: t.startswith('Gurka3 dagar') and 'Tomat1 dag' in t)
    c.ok('and what was new to them', sorted((await p.js("[...document.querySelectorAll('.gr-own-sorts')][1].textContent.match(/[A-ZÅÄÖ][a-zåäö]+/g)"))), ['Blåbär', 'Kiwi', 'Majs', 'Morot', 'Äpple'])
    c.ok('nobody is held against anybody: no names here', await p.js("['Mamma', 'Elsa'].filter(n => document.getElementById('gr-week').textContent.includes(n))"), [])
    c.ok('no id twice, and everything has a name', [await p.js(TWICE), await p.js(NAMELESS)], [[], []])
    await p.click('.gr-own-sorts .gr-chip', 0)
    await p.when(is_open('packet'), 'each of the sorts opens its packet')
    c.ok('its own', await p.text('#gr-packet-title'), 'Gurka')
    await shut(p, 'packet')
    # On to the ones before.
    await p.click('.gr-weeknav button', 0)
    await c.soon(p, 'a month without anything', OVER_IT, ['November', '2026', True, True])
    c.has('says so, and no more', await p.text('#gr-week'), 'Inget uppskrivet den månaden.')
    c.ok('there is nothing to save of it', [await p.count('.gr-weekhero'), await p.seen('.gr-own-sorts'), 'som bild' in await p.text('#gr-week')], [0, False, False])
    await p.click('.gr-weeknav button', 0)
    await c.soon(p, 'the first there is: no further back', OVER_IT, ['Oktober', '2026', False, True])
    c.ok('from the first day that something was noted', await p.js("[...document.querySelectorAll('.gr-date:not(:disabled)')].map(b => b.textContent)"), ['30', '31'])
    c.ok('where everything is new nothing is said of it', [await p.count('.gr-own-sorts'), 'nya för er' in await p.text('#gr-week')], [1, False])
    await p.press('Vecka', '.gr-views button')
    await c.soon(p, 'the week of that time', OVER_IT, ['Vecka 44', '26 oktober–1 november', False, True])
    await p.press('Månad')
    await c.soon(p, 'and its month again', OVER_IT, ['Oktober', '2026', False, True])
    # A day is a way to the garden of that day, and the month waits.
    await p.click('[data-day="2026-10-30"]')
    await c.soon(p, 'a press on a day goes there', '[GR.inspect().tab, GR.inspect().day, document.querySelectorAll(".gr-plant").length]', ['today', '2026-10-30', 2])
    await tab(p, 'Veckan')
    c.ok('and the month is as it was left', await p.js(OVER_IT), ['Oktober', '2026', False, True])
    await p.click('.gr-weeknav button', 1)
    await p.click('.gr-weeknav button', 1)
    await c.soon(p, 'December again', OVER_IT, ['Den här månaden', 'december 2026', True, False])
    await p.press('Spara månaden som bild')
    await p.when('__said.shared.length + __said.saved.length')
    c.ok('the picture', (await p.js('[...__said.shared.flat(), ...__said.saved]'))[0][0], 'gronsaker-2026-12.png')
    # What is noted meanwhile is seen here as well.
    await p.ev("(GR_STORE.put(GR.app.all, '2026-12-25', 'm1', 'paron', true), GR.app.change(() => {}), 1)")
    await c.soon(p, 'one more day is green', GREEN, [['2026-12-02', 3], ['2026-12-03', 1], ['2026-12-24', 1], ['2026-12-25', 1]])

    # Held against the month before, when that is a pleasure; and a best day of many sorts is what green is told by.
    q = await c.page()
    many = ' '.join('gurka tomat morot majs apple banan broccoli blabar rodpaprika arter clementin avokado paron blomkal vitkal spenat'.split())
    await q.load(family('Mamma', 'Elsa', days=eaten(f'2026-11-10: m1 gurka tomat | 2026-12-01: m1 {many} | 2026-12-02: m1 gurka tomat morot majs | 2026-12-04: m1 gurka tomat morot majs apple banan broccoli blabar | 2026-12-07: m1 gurka')))
    await tab(q, 'Veckan')
    await q.press('Månad')
    await q.when(there('.gr-cal'))
    c.ok('green is told by the best day', await q.js(GREEN), [['2026-12-01', 4], ['2026-12-02', 1], ['2026-12-04', 2], ['2026-12-07', 1]])
    c.ok('more than the month before', (await q.js(texts('.gr-facts li:not(.gr-kindrow)')))[:2], ['14 fler än månaden innan', '14 nya för er'])
    c.has('the first of many', await q.text('#gr-week'), 'Nya smaker')
    # One alone.
    r = await c.page()
    await r.load(family('Kim', days=eaten('2026-11-20: m1 gurka | 2026-12-21: m1 gurka tomat')))
    await tab(r, 'Veckan')
    await r.press('Månad')
    await r.when(there('.gr-cal'))
    c.has('one alone', await r.text('#gr-week'), 'Allt du har ätit', 'Ny smak', '1 ny för dig')
    # Nothing at all: the three are not there to choose between.
    await r.load(family('Kim'))
    await tab(r, 'Veckan')
    c.ok('before the first press there is only the week', [await r.count('.gr-views'), await r.text('.gr-weeknav h2')], [0, 'Den här veckan'])


@part
async def year(c):
    """A year: its months, small, and all that it gave."""
    p = await c.page()
    await p.load(family('Mamma', 'Elsa', days={**eaten('2025-11-03: m1 gurka tomat; m2 gurka | 2025-12-31: m1 kiwi | 2026-02-10: m1 gurka'), **SOME}))
    await tab(p, 'Veckan')
    await p.press('År', '.gr-views button')
    await p.when(there('.gr-yearmonths'))
    c.ok('the year that we are in', await p.js(OVER_IT), ['2026', True, False])
    small = "[...document.querySelectorAll('.gr-yearmonth')].map(b => [b.getAttribute('aria-label'), !b.disabled])"
    c.ok('its months', await p.js(small), [['januari: inget uppskrivet', False], ['februari: 1 sort', True], *[[f'{m}: inget uppskrivet', False] for m in 'mars april maj juni juli augusti september'.split()], ['oktober: 2 sorter', True], ['november: inget uppskrivet', False], ['december: 7 sorter', True]])
    c.ok('a square for each day, where it belongs in its week', await p.js("[...document.querySelectorAll('.gr-yeardays')].map(e => [e.children.length, getComputedStyle(e.firstChild).gridColumnStart])"),
         [[31, '4'], [28, '7'], [31, '7'], [30, '3'], [31, '5'], [30, '1'], [31, '3'], [31, '6'], [30, '2'], [31, '4'], [30, '7'], [31, '2']])
    c.ok('green as in the month', await p.js("[...document.querySelectorAll('.gr-yearmonth')][11].querySelectorAll('[data-green]').length"), 31)
    c.ok('three days of December are', await p.js("[...[...document.querySelectorAll('.gr-yearmonth')][11].querySelectorAll('[data-green]')].flatMap((e, i) => e.dataset.green === '0' ? [] : [[i + 1, Number(e.dataset.green)]])"), [[2, 3], [3, 1], [24, 1]])
    c.ok('all that it gave', [await p.text('.gr-big'), await p.js(texts('.gr-facts li:not(.gr-kindrow)'))], ['7olika sorter', ['4 fler än året innan', '4 nya för er', '4 av 5 färger', '1 treklöver']])
    c.ok('no id twice, and everything has a name', [await p.js(TWICE), await p.js(NAMELESS)], [[], []])
    await p.press('Spara året som bild')
    await p.when('__said.shared.length + __said.saved.length')
    c.ok('the picture', (await p.js('[...__said.shared.flat(), ...__said.saved]'))[0][0], 'gronsaker-2026.png')
    await p.click('.gr-weeknav button', 0)
    await c.soon(p, 'the year before, which began in November', f'[{OVER_IT}, {small}]', [['2025', False, True], [['november: 2 sorter', True], ['december: 1 sort', True]]])
    await p.press('Dec', '.gr-yearmonth')
    await c.soon(p, 'a press on a month opens it', OVER_IT, ['December', '2025', True, True])
    c.ok('with its day', await p.js(GREEN), [['2025-12-31', 1]])
    await p.press('År', '.gr-views button')
    await c.soon(p, 'its year', OVER_IT, ['2025', False, True])
    await p.press('Vecka', '.gr-views button')
    await c.soon(p, 'and the last week of that', OVER_IT, ['Vecka 1', '29 december–4 januari', True, True])
    await p.press('År', '.gr-views button')
    await c.soon(p, 'which is of the year that it begins in', OVER_IT, ['2025', False, True])


@part
async def choose(c):
    """Another day: the box that the day's name opens."""
    p = await c.page()
    await p.load(family('Mamma', 'Elsa', days=SOME))
    await p.click('.gr-day-name')
    await p.when(is_open('sheet'))
    c.ok('it is about that', [await p.text('#gr-sheet-title'), await p.js(OVER_IT)], ['Välj dag', ['December', '2026', True, False]])
    c.ok('the day that is open is marked', await p.js("[...document.querySelectorAll('.gr-date[aria-pressed=true]')].map(b => [b.dataset.day, b.getAttribute('aria-current')])"), [[TODAY, 'date']])
    c.ok('one is there already: no way back to today', 'Till i dag' in await p.text('#gr-sheet'), False)
    c.ok('the green ones have something', await p.js(GREEN), [['2026-12-02', 3], ['2026-12-03', 1], ['2026-12-24', 1]])
    await p.click('[data-day="2026-12-09"]')
    await c.soon(p, 'a press goes there', f"[GR.inspect().day, {is_open('sheet')}]", ['2026-12-09', False])
    c.ok('it is asked about', await p.text('#gr-question'), 'Vad åt alla den 9 december?')
    await p.veg('gurka')
    await c.soon(p, 'and what is pressed was eaten then', ate('m1', 'm2', day='2026-12-09'), [['gurka']] * 2)
    await gone(p)
    await p.click('.gr-day-name')
    await p.when(is_open('sheet'))
    c.ok('that day is marked now, and it is green', await p.js("[...document.querySelectorAll('.gr-date[aria-pressed=true]')].map(b => [b.dataset.day, b.dataset.green])"), [['2026-12-09', '1']])
    await p.click('#gr-sheet .gr-weeknav button', 0)
    await c.soon(p, 'the month before', OVER_IT, ['November', '2026', True, True])
    c.ok('none of its days is the open one', await p.count('.gr-date[aria-pressed=true]'), 0)
    # Something from a holiday long ago may be noted too, though nothing was noted then: as far back as the arrow goes.
    for _ in range(12):
        await p.click('#gr-sheet .gr-weeknav button', 0)
    await c.soon(p, 'more than a year back, and no further', OVER_IT, ['November', '2025', False, True])
    c.ok('from the four hundredth day', await p.js("[...document.querySelectorAll('.gr-date:not(:disabled)')][0].dataset.day"), '2025-11-20')
    await p.click('[data-day="2025-11-20"]')
    await c.soon(p, 'there', 'GR.inspect().day', '2025-11-20')
    c.ok('the arrow stops at the same day', await p.ev("document.querySelector('.gr-day-step').disabled"))
    await today(p)

    # What was noted before that can be gone back to all the same.
    await p.load(family('Mamma', 'Elsa', days=eaten('2024-05-17: m1 gurka')))
    await p.click('.gr-day-name')
    await p.when(is_open('sheet'))
    await p.ev("(() => { for (let i = 0; i < 40; i++) { const b = document.querySelector('#gr-sheet .gr-weeknav button'); if (b.disabled) break; b.click(); } return 1; })()")
    await c.soon(p, 'as far as to the first day of all', OVER_IT, ['Maj', '2024', False, True])
    await p.click('[data-day="2024-05-17"]')
    await c.soon(p, 'and there it is', '[GR.inspect().day, document.querySelectorAll(".gr-plant").length]', ['2024-05-17', 1])

    # By the keys.
    q = await c.page(1180, 760, touch=False)
    await q.load(family('Mamma', 'Elsa', days=SOME))
    at = "document.activeElement.dataset.day || document.activeElement.className"
    await q.ev("document.querySelector('.gr-day-name').focus(), 1")
    await q.key('Enter')
    await q.when(is_open('sheet'))
    c.ok('the keys begin at the open day', await q.js(at), TODAY)
    c.ok('one of the days is on the way of the Tab key', await q.js("[...document.querySelectorAll('.gr-date')].filter(b => b.tabIndex === 0).map(b => b.dataset.day)"), [TODAY])
    for key, want in (('ArrowRight', TODAY), ('ArrowLeft', YESTERDAY), ('ArrowUp', '2026-12-17'), ('Home', '2026-12-14'), ('End', '2026-12-20'), ('ArrowDown', TODAY), ('PageUp', '2026-11-25'), ('PageUp', '2026-10-25'), ('ArrowRight', '2026-10-26'), ('PageDown', '2026-11-26'), ('ArrowDown', '2026-12-03')):
        await q.key(key)
        await c.soon(q, f'{key}', at, want)
    c.ok('still one of them on the way', await q.js("[...document.querySelectorAll('.gr-date')].filter(b => b.tabIndex === 0).map(b => b.dataset.day)"), ['2026-12-03'])
    await q.key('Enter')
    await c.soon(q, 'Enter goes there', f"[GR.inspect().day, {is_open('sheet')}]", ['2026-12-03', False])
    c.ok('and the keys are where they were', await q.js("document.activeElement.className"), lambda s: s.startswith('gr-day-name'))
    await q.key('Enter')
    await q.when(is_open('sheet'))
    await q.key('Escape')
    await q.when('!' + is_open('sheet'))
    c.ok('Escape changes nothing', [await q.ev('GR.inspect().day'), await q.js("document.activeElement.className.split(' ')[0]")], ['2026-12-03', 'gr-day-name'])
    # The same keys in the month.
    await tab(q, 'Veckan')
    await q.press('Månad')
    await q.when(there('.gr-cal'))
    await q.ev("document.querySelector('.gr-date[tabindex=\"0\"]').focus(), 1")
    for key, want in (('PageUp', '2026-11-25'), ('PageUp', '2026-10-30'), ('PageUp', '2026-10-30'), ('ArrowRight', '2026-10-31'), ('ArrowRight', '2026-11-01')):
        await q.key(key)
        await c.soon(q, f'in the month, {key}', at, want)
    c.ok('the month went with them', await q.js(OVER_IT), ['November', '2026', True, True])
    await q.ev("document.querySelector('.gr-weeknav button').focus(), 1")
    await q.key('Enter')
    await c.soon(q, 'back to where there is no further back: the other arrow has the focus', "document.activeElement.getAttribute('aria-label')", 'Månaden efter')
    await q.press('År', '.gr-views button')
    await q.when(there('.gr-yearmonths'))
    await q.ev("document.querySelector('[data-k=\"month-2026-12\"]').focus(), 1")
    await q.key('Enter')
    await c.soon(q, 'a month out of the year, and the keys are among its days', at, '2026-12-25')


# What is said on the beds under the names that is not there whole, or broken in the middle ("12 av" and "40"), or in letters nobody can read.
SUMS = """[...document.querySelectorAll('.gr-plank-sum > span')].filter(e => {
  const words = document.createRange(), plank = e.closest('.gr-plank').getBoundingClientRect();
  words.selectNodeContents(e);
  const lines = [...words.getClientRects()];
  return !lines.length || parseFloat(getComputedStyle(e).fontSize) < 10.8 || new Set(lines.map(r => Math.round(r.top))).size > 1 || lines.some(r => r.left < plank.left || r.right > plank.right || r.bottom > plank.bottom + 1);
}).map(e => e.textContent)"""


@part
async def weekly(c):
    """Goals for the week instead of the day: chosen once for all of them, and what counts is different sorts from Monday to Sunday."""
    p = await c.page()
    await p.load(family('Mamma', 'Elsa', days=eaten('2026-12-20: m2 majs | 2026-12-21: m1 gurka tomat; m2 gurka | 2026-12-23: m1 gurka; m2 gurka morot'), cards={WEEK: ['v:svartrot'] * 16}))
    sums, won, goals = texts('.gr-plank-sum'), "[...document.querySelectorAll('.gr-bed')].map(b => b.classList.contains('is-won'))", texts('.gr-goal')
    choice = "[...document.querySelectorAll('.gr-per [role=radio]')].map(b => [b.textContent, b.getAttribute('aria-checked')])"
    c.ok('by the day, until somebody would have it otherwise', await p.js(sums), ['Inget än'] * 2)
    await p.click('[data-on-click="gr:settings"]')
    await p.when(is_open('settings'))
    c.ok('the choice is there', [await p.js(choice), await p.js(goals)], [[['per dag', 'true'], ['per vecka', 'false']], ['Mål−5+sorter om dagen'] * 2])
    await p.click('.gr-per button', 0, 'per vecka')
    await c.soon(p, 'one press, and it is so for all of them', f'[{choice}, {goals}, GR.inspect().all.per]', [[['per dag', 'false'], ['per vecka', 'true']], ['Mål−15+sorter i veckan'] * 2, 'week'])
    c.has('it says what that is', await p.text('#gr-settings-body'), 'Då räknas olika sorter från måndag till söndag. Gurka varje dag är en sort.')
    c.ok('and it stands on the beds', await p.js(sums), ['2 av 15 i veckan'] * 2)
    await p.click('[aria-label="Högre mål för Mamma"]')
    for _ in range(2):
        await p.click('[aria-label="Lägre mål för Elsa"]')
    await c.soon(p, 'each has a goal of their own, by fives above ten', f'[{goals}, GR.inspect().all.family.map(m => [m.goal, m.week])]', [['Mål−20+sorter i veckan', 'Mål−9+sorter i veckan'], [[5, 20], [5, 9]]])
    await p.ev("(GR.app.change(() => { GR.app.all.family[1].week = 3; }), 1)")
    await shut(p, 'settings')
    c.ok('kept', await p.js("(a => [a.per, a.family.map(m => m.week)])(JSON.parse(localStorage.getItem(GR_STORE.KEY)))"), ['week', [20, 3]])
    await p.veg('majs')
    await p.when("__said.toasts.includes('Elsa har nått sitt mål för veckan!')", 'a word of the goal')
    await c.soon(p, 'what is new that week brings them further', f'[{sums}, {won}]', [['3 av 20 i veckan', '3 av 3 i veckan'], [False, True]])
    c.ok('and is told to whoever does not see it', await p.js("[...document.querySelectorAll('.gr-bed')].map(b => b.getAttribute('aria-label'))"), ['Mamma, 1 sort i dag, 3 av 20 i veckan', 'Elsa, 1 sort i dag, 3 av 3 i veckan, målet är nått'])
    await p.veg('gurka')
    await c.soon(p, 'what they have had before that week does not', f"[{ate('m1', 'm2')}, {sums}]", [[['majs', 'gurka']] * 2, ['3 av 20 i veckan', '3 av 3 i veckan']])
    await p.veg('blomkal', '.gr-shelf')
    await c.soon(p, 'past the goal it is only how many', sums, ['4 av 20 i veckan', '4 sorter i veckan'])
    await p.ev(f"(GR.app.setDay('{YESTERDAY}'), 1)")
    await c.soon(p, 'on each day of the week it is the same, and the beds have what was eaten that day', f"[{sums}, {won}, document.querySelectorAll('.gr-plant').length]", [['4 av 20 i veckan', '4 sorter i veckan'], [False, True], 0])
    c.ok('that is told too', await p.js("[...document.querySelectorAll('.gr-bed')].map(b => b.getAttribute('aria-label'))"), ['Mamma, inget i går, 4 av 20 i veckan', 'Elsa, inget i går, 4 av 3 i veckan, målet är nått'])
    await p.veg('tomat')
    await c.soon(p, 'one more, noted afterwards', sums, ['4 av 20 i veckan', '5 sorter i veckan'])
    await p.ev("(GR.app.setDay('2026-12-20'), 1)")
    await c.soon(p, 'the week before is another; and one that is over, where nothing was noted, is left at that', f'[{sums}, {won}]', [['', '1 av 3 i veckan'], [False, False]])
    await p.veg('tomat')
    await p.veg('morot')
    await p.when("__said.toasts.includes('Elsa nådde sitt mål för vecka 51!')", 'a word of that goal')
    c.ok('each was told of once', await p.js("[...new Set(__said.toasts)].filter(t => t.includes('mål'))"), ['Elsa har nått sitt mål för veckan!', 'Elsa nådde sitt mål för vecka 51!'])
    await today(p)
    await tab(p, 'Veckan')
    far = "((e, box) => [box.querySelector('p').textContent, Math.round(100 * e.getBoundingClientRect().width / e.parentElement.getBoundingClientRect().width), document.querySelectorAll('#gr-sheet .gr-goaldots').length])(document.querySelector('#gr-sheet .gr-each-goal .gr-meter i'), document.querySelector('#gr-sheet .gr-each-goal'))"
    for i, want in enumerate((['Veckans mål är 20 olika sorter.', 20, 0], ['Veckans mål är nått. Det är 3 olika sorter.', 100, 0])):
        await p.click('.gr-each-row', i)
        await p.when(is_open('sheet'))
        await c.soon(p, 'how far it is, for one of them at a time', far, want)
        await shut(p, 'sheet')
    c.ok('nobody has a number beside the others', await p.js("[...document.querySelectorAll('.gr-each-row')].filter(e => /\\d/.test(e.textContent)).length"), 0)
    await tab(p, 'Landet')
    await p.click('[data-on-click="gr:settings"]')
    await p.click('.gr-per button', 0, 'per dag')
    await c.soon(p, 'by the day again, with the goals of a day, and those of a week are remembered', f"[{goals}, {sums}, 'per' in GR.inspect().all, GR.inspect().all.family.map(m => m.week)]", [['Mål−5+sorter om dagen'] * 2, ['3 av 5'] * 2, False, [20, 3]])

    # A goal that is moved to where somebody is already is not reached by the next press, whoever that is about.
    q = await c.page()
    for more in ({}, {'per': 'week'}):
        what = 'by the week' if more else 'by the day'
        state = family('Mamma', 'Elsa', days=eaten(f'{TODAY}: m1 gurka tomat; m2 gurka tomat majs | 2026-12-10: m1 morot majs spenat'), cards={WEEK: ['v:svartrot'] * 16}, here=['m1'], **more)
        for m in state['family']:
            m['week'] = 5
        await q.load(state)
        await q.ev("(GR.app.change(() => { const [a, b] = GR.app.all.family; a.goal = a.week = 4; b.goal = b.week = 3; }), 1)")
        await c.soon(q, f'{what}: Elsa has her wreath', won, [False, True])
        await q.veg('morot')
        await c.soon(q, f'{what}: a press for Mamma', sums, ['3 av 4 i veckan', '3 av 3 i veckan'] if more else ['3 av 4', '3 av 3'])
        await beside(q)
        await q.veg('majs')
        await q.when("__said.toasts.some(t => t.startsWith('Mamma har nått sitt mål'))", 'a word of the goal that she did reach')
        c.ok(f'{what}: and none of the other', await q.js("[...new Set(__said.toasts)].filter(t => t.includes('mål'))"), ['Mamma har nått sitt mål för veckan!' if more else 'Mamma har nått sitt mål!'])

    # One alone.
    r = await c.page()
    await r.load(family('Kim', per='week', days=eaten('2026-12-14: m1 gurka tomat | 2026-12-21: m1 gurka tomat'), cards={WEEK: ['v:svartrot'] * 16}))
    await r.ev("(GR.app.change(() => { GR.app.all.family[0].week = 3; }), 1)")
    await r.veg('morot')
    await r.when("__said.toasts.includes('Veckans mål är nått: tre olika sorter!')", 'one alone is told so')
    await r.ev("(GR.app.setDay('2026-12-20'), 1)")
    await r.veg('morot')
    await r.when("__said.toasts.includes('Målet för vecka 51 är nått: tre olika sorter!')", 'and of a week that is over')
    await tab(r, 'Veckan')
    c.has('it stands under the week', await r.text('#gr-week'), 'Din vecka', 'Veckans mål är nått. Det är 3 olika sorter.')


@part
async def signs(c):
    """The choice between the day and the week by the keys, and what then stands on the beds, however many they are and however small the window."""
    k = await c.page(1280, 760, touch=False)
    await k.load(family('Mamma', 'Elsa'))
    await k.click('[data-on-click="gr:settings"]')
    await k.when(is_open('settings'))
    await k.ev("(document.querySelector('.gr-per [aria-checked=true]').focus(), 1)")
    await k.key('ArrowRight')
    await c.soon(k, 'an arrow is enough, and the keys stay where they were', "[GR.inspect().all.per, document.activeElement.textContent, document.activeElement.getAttribute('aria-checked')]", ['week', 'per vecka', 'true'])
    await k.key('ArrowLeft')
    await c.soon(k, 'and back', "['per' in GR.inspect().all, document.activeElement.textContent]", [False, 'per dag'])
    twelve = 'gurka tomat morot majs gullok rodlok spenat vitkal broccoli blomkal linser arter'
    for w, h in ((260, 443), (320, 480), (390, 664), (667, 325), (844, 340), (1280, 760)):
        await k.size(w, h, touch=w < 1000)
        await k.load(family('Mamma'))
        for n in (1, 4, 5, 10) if w > 260 else (1, 4):
            state = family(*[f'Barn {i + 1}' for i in range(n)], per='week', days=eaten(f'{TODAY}: ' + '; '.join(f'm{i + 1} {twelve}' for i in range(n))))
            for i, m in enumerate(state['family']):
                m['week'] = 5 if i % 2 else 40
            await k.ev(f'(GR.take(Object.assign(GR_STORE.fresh(), {json.dumps(state)}), {{ keep: true }}), 1)')
            await c.soon(k, f'{w}×{h}, {n} of them: how far they are', texts('.gr-plank-sum'), ['12 sorter i veckan' if i % 2 else '12 av 40 i veckan' for i in range(n)])
            c.ok(f'{w}×{h}, {n} of them: it is there whole, and nothing goes out at the side', [await k.js(SUMS), await sideways(k)], [[], []])


# ── The packets ──────────────────────────────────────────────────────────────

@part
async def packets(c):
    p = await c.page()
    many = ' | '.join(f'2026-12-{d:02d}: m1 morot' for d in range(10, 20)) + ' | 2026-12-20: m2 tomat | 2026-12-21: m2 tomat | 2026-12-22: m2 tomat | 2026-12-23: m2 tomat; m1 gurka'
    await p.load(family('Mamma', 'Elsa', days=eaten(many), taste={'m2': {'tomat': 3}}, wish=['fankal', 'kalrot']))
    await tab(p, 'Fröpåsar')
    c.ok('how many', await p.text('.gr-packsum'), '3av 135 fröpåsar')
    steps = "(id => document.querySelectorAll(`[data-pack=\"${id}\"] .gr-steps .is-on`).length)"
    c.ok('ten days are a plant, four a sprout, one a seed, none an outline', await p.js(f"['morot', 'tomat', 'gurka', 'majs'].map({steps})"), [3, 2, 1, 0])
    packs = "[...document.querySelectorAll('.gr-pack')].map(b => b.dataset.pack)"
    for view, want in (('Har smakat', ['tomat', 'gurka', 'morot']), ('Gott', ['tomat']), ('Vill prova', ['kalrot', 'fankal'])):
        await p.press(view, '#gr-packets .gr-chip')
        await c.soon(p, view, packs, want)
    await p.press('Dela som inköpslista')
    await c.soon(p, 'the list can be sent to whoever is in the shop', SENT, [['Att köpa: fänkål och kålrot.']])
    q = await c.page(1180, 760, touch=False)
    await q.load(family('Mamma', wish=['fankal', 'kiwi']))
    await tab(q, 'Fröpåsar')
    await q.press('Vill prova', '#gr-packets .gr-chip')
    await q.press('Dela som inköpslista')
    await c.soon(q, 'with a mouse it is copied, and that is said', "[__said.shared, __said.copied, __said.toasts.includes('Listan är kopierad.')]", [[], [['Att köpa: fänkål och kiwi.']], True])
    await p.press('Kvar', '#gr-packets .gr-chip')
    await c.soon(p, 'Kvar', packs + '.length', 132)
    await p.press('Alla', '#gr-packets .gr-chip')
    await p.press('Elsa', '#gr-packets .gr-person')
    await c.soon(p, 'hers alone', texts('.gr-packsum'), ['1av 135 fröpåsar för Elsa'])
    c.ok('her tomato and no carrot', await p.js(f"['tomat', 'morot'].map({steps})"), [2, 0])

    # The back of one.
    await p.click('[data-pack="fankal"]')
    await p.when(is_open('packet'))
    c.has('one that nobody has had', await p.text('#gr-packet'), 'Fänkål', 'Smaka en gång, så får ni fröet.')
    c.ok('the wish is there', await p.ev("document.querySelector('.gr-wish').getAttribute('aria-pressed')"), 'true')
    await p.click('.gr-wish')
    await c.soon(p, 'and can be taken back', 'GR.inspect().all.wish', ['kalrot'])
    taste = "[...document.querySelectorAll('.gr-tasterow:not(.is-head)')].map(r => [...r.querySelectorAll('[aria-pressed]')].map(b => b.getAttribute('aria-pressed') === 'true'))"
    c.ok('nothing is said of the taste yet', await p.js(taste), [[False] * 3] * 2)
    c.ok('nor of patience', await p.js("(t => [...document.querySelectorAll('#gr-packet .gr-dim')].some(e => e.getClientRects().length && e.textContent.includes(t)))('En ny smak')"), False)
    await p.click('[aria-label="Elsa: inte än"]')
    await c.soon(p, 'not yet, says Elsa', "GR.inspect().all.taste.m2", {'tomat': 3, 'fankal': 1})
    c.has('and is told that it takes time', await p.text('#gr-packet-body'), 'En ny smak kan behöva')
    await p.click('[aria-label="Elsa: inte än"]')
    await c.soon(p, 'the same press again takes it back', "GR.inspect().all.taste.m2", {'tomat': 3})
    await p.press('Skriv upp för alla')
    await c.soon(p, 'noted from the packet', ate('m1', 'm2'), [['fankal']] * 2)
    c.ok('the packet is shut and has come alive', [await p.ev(is_open('packet')), await p.js(f"['fankal'].map({steps})")], [False, [1]])
    await p.click('[data-pack="fankal"]')
    await p.when(is_open('packet'))
    c.ok('the second time it is noted already', await p.ev("document.querySelector('#gr-packet .gr-btn-go').disabled"))
    # A press beside the box shuts it.
    await p.when('GR_DOM.settled()')
    if c.browser.kind in ('WebKit', 'Firefox'):
        await shut(p, 'packet')
    else:
        await p.push(195, 8)
        await p.when(f'!{is_open("packet")}', 'a press beside the box shuts it')
    c.ok('the packet is shut', await p.ev(is_open('packet')), False)

    # One that the page never proposes is there for whoever looks for it, and can be wished for; but nobody is asked to taste it.
    s = await c.page()
    await s.load(family('Mamma', 'Elsa', days=eaten('2026-12-23: m1 gurka')))
    await tab(s, 'Fröpåsar')
    c.ok('star fruit has its packet, the last of the fruits', (lambda ids: ids[ids.index('stjarnfrukt') - 1:ids.index('stjarnfrukt') + 2])(await s.js(packs)), ['drakfrukt', 'stjarnfrukt', 'blabar'])
    await s.press('Kvar', '#gr-packets .gr-chip')
    await c.soon(s, 'it is not one of those that are left', f"[{packs}.length, {packs}.includes('stjarnfrukt'), {packs}.includes('drakfrukt')]", [134, False, True])
    await s.press('Alla', '#gr-packets .gr-chip')
    await s.click('[data-pack="stjarnfrukt"]')
    await s.when(is_open('packet'))
    c.has('what there is to be careful about is read before it is wished for', await s.text('#gr-packet'), 'Den som är njursjuk ska inte äta stjärnfrukt.')
    await s.press('Vill prova', '.gr-wish')
    await c.soon(s, 'somebody wants to try it', "[GR.inspect().all.wish, document.querySelector('.gr-wish').getAttribute('aria-pressed')]", [['stjarnfrukt'], 'true'])
    await shut(s, 'packet')
    c.ok('and that is seen on the packet', [await s.ev("document.querySelector('[data-pack=stjarnfrukt]').getAttribute('aria-label')"), await s.count('[data-pack=stjarnfrukt] .gr-pack-wish'), await s.text('.gr-packsum')], ['Stjärnfrukt: inte smakat än, vill prova', 1, '1av 135 fröpåsar'])
    await s.press('Vill prova', '#gr-packets .gr-chip')
    await c.soon(s, 'there it is, among what they want to try', packs, ['stjarnfrukt'])
    await s.press('Dela som inköpslista')
    await c.soon(s, 'and on the list for the shop', SENT, [['Att köpa: stjärnfrukt.']])
    await s.click('[data-pack="stjarnfrukt"]')
    await s.when(is_open('packet'))
    await s.press('Skriv upp för alla')
    await c.soon(s, 'they have tasted it: it is counted like any other', f"[{ate('m1', 'm2')}, {texts('.gr-packsum')}[0]]", [[['stjarnfrukt']] * 2, '2av 136 fröpåsar'])


@part
async def seek(c):
    """A packet is found by its name, and what is in season by a press."""
    p = await c.page()
    await p.load(family('Mamma', 'Elsa', days=eaten(f'{YESTERDAY}: m1 vitkal gurka; m2 gurka'), off=['kiwi', 'notter']))
    await tab(p, 'Fröpåsar')
    packs = "[...document.querySelectorAll('.gr-pack')].filter(e => e.getClientRects().length).map(b => b.dataset.pack)"
    cabbages = 'vitkal kalrot kalrabbi blomkal rodkal gronkal brysselkal spetskal salladskal fankal svartkal savojkal romanesco'.split()
    await p.type('#gr-seek', 'kål')
    await c.soon(p, 'all of that name, and no others', packs, cabbages)
    if await thumb(p):
        c.ok('on a phone the field goes to the top, for the keyboard takes the lower half', await p.ev("document.getElementById('gr-seek').getBoundingClientRect().top"), lambda y: 0 <= y < 30)
    c.ok('what would show others makes room', await p.seen('#gr-packets [data-view]'), False)
    await p.when("document.getElementById('gr-say').textContent === '13 fröpåsar: vitkål, kålrot, kålrabbi och blomkål'", 'it is told how many, and which first')
    await p.press('Elsa', '#gr-packets .gr-person')
    none = "(id => document.querySelector(`[data-pack=\"${id}\"]`).classList.contains('is-none'))"
    await c.soon(p, 'hers, and still what is looked for', f"[{packs}.length, {none}('vitkal')]", [13, True])
    await p.press('Hela familjen', '#gr-packets .gr-person')
    await c.soon(p, 'and theirs', f"{none}('vitkal')", False)
    await p.click('[data-pack="fankal"]')
    await p.when(is_open('packet'))
    await p.click('.gr-wish')
    await p.when("document.querySelector('.gr-wish').getAttribute('aria-pressed') === 'true'")
    await shut(p, 'packet')
    c.ok('what is wished for is seen where it was found', await p.js(f"[document.querySelectorAll('.gr-packfound .gr-pack-wish').length, {packs}.length]"), [1, 13])
    c.ok('no phone gets its keyboard back for it', await p.ev("document.activeElement.id !== 'gr-seek'"))
    await p.click('#gr-packets .gr-clear')
    await c.soon(p, 'the cross brings all of them back', f"[{packs}.length > 100, document.getElementById('gr-seek').value, document.querySelector('#gr-packets .gr-clear').hidden]", [True, '', True])
    said = texts('.gr-packfound > :not(.gr-packs)')
    for word, want, ids in (('gurrka', [], ['gurka']), ('vildhallon', ['Ingen fröpåse heter ”vildhallon”. Kanske den här?'], ['hallon']), ('kiwi', ['Kiwi har ingen fröpåse här: ni har valt bort den.'], []),
                            ('mandel', ['Mandel har ingen fröpåse här: ni har valt bort nötter.'], []), ('daggört', ['Ingen fröpåse heter ”daggört”.', 'Lägg till ”daggört”'], [])):
        await p.type('#gr-seek', word)
        await c.soon(p, word, f'[{said}, {packs}]', [want, ids])
    await p.type('#gr-seek', 'potatis')
    await p.when(there('.gr-packfound .gr-dim'))
    c.has('why there is none of the potato', (await p.js(said))[0], 'Potatis är gott, men Livsmedelsverket räknar den inte till frukt och grönt.')
    await p.type('#gr-seek', 'flugsvamp')
    await p.when(there('.gr-packfound .gr-stop'))
    c.ok('of what is poisonous only that', [len(await p.js(said)), await p.js(packs)], [1, []])
    # One of their own is made here, and nobody is said to have eaten it.
    await p.type('#gr-seek', 'daggört')
    await p.press('Lägg till ”daggört”')
    await p.when(is_open('sheet'))
    await p.press('Spara', '#gr-sheet .gr-btn-go')
    await c.soon(p, 'one of their own', f"[GR.inspect().all.own.map(o => o.name), {packs}.length, {ate('m1', 'm2')}]", [['Daggört'], 1, [[], []]])
    await p.press('Bär', '.gr-packkind > span')
    await c.soon(p, 'a press on a kind shows that kind, and not what was looked for', f"[document.getElementById('gr-seek').value, {packs}.includes('blabar'), {packs}.includes('gurka')]", ['', True, False])
    await p.type('#gr-seek', 'gurka')
    await c.soon(p, 'and what is looked for is looked for among all', f"[{packs}.includes('gurka'), document.querySelectorAll('.gr-packkind[aria-pressed=true]').length]", [True, 0])
    await tab(p, 'Lek')
    await tab(p, 'Fröpåsar')
    c.ok('whoever comes back begins anew', await p.js(f"[document.getElementById('gr-seek').value, {packs}.length > 100]"), ['', True])
    c.ok('everything has a name, and Safari offers no contacts', [await p.js(NAMELESS), await p.js(LURE)], [[], []])

    # In season: harvested in Sweden that month, or from the store.
    await p.press('I säsong', '#gr-packets .gr-chip')
    await p.when("document.querySelector('[data-view=season]').getAttribute('aria-pressed') === 'true'")
    c.has('what that is', await p.text('#gr-packets'), 'Skördas i Sverige i december, eller finns från svenskt lager.')
    c.ok('as the facts have it', await p.js(f"(l => [l.length > 10, l.every(id => GR_GAME.inSeason(id, 12)), l.includes('morot'), l.includes('jordgubbar'), l.length === GR_VEG.VEG.filter(v => GR_GAME.inSeason(v.id, 12) && GR_STORE.isOn(GR.app.all, v)).length])({packs})"), [True, True, True, False, True])
    q = await c.page(1180, 760, touch=False, now='2026-06-28T10:00:00')
    await q.load(family('Mamma'))
    await tab(q, 'Fröpåsar')
    await q.press('I säsong', '#gr-packets .gr-chip')
    await c.soon(q, 'strawberries at midsummer', f"[{packs}.includes('jordgubbar'), {packs}.includes('apelsin')]", [True, False])
    await q.press('Nötter och frön', '.gr-packkind > span')
    c.has('where there is none that is said', await q.text('#gr-packets'), 'Inget av det skördas i Sverige den här månaden.')

    # By the keys.
    await q.type('#gr-seek', 'fänkål')
    await q.key('Enter')
    await q.when(is_open('packet'), 'Enter opens the one that is meant')
    c.ok('that one', await q.text('#gr-packet-title'), 'Fänkål')
    await shut(q, 'packet')
    c.ok('and the keys are in the field again', await q.ev('document.activeElement.id'), 'gr-seek')
    await q.type('#gr-seek', 'bär')
    await q.key('Enter')
    await beside(q)
    c.ok('of several none is chosen for them', await q.ev(is_open('packet')), False)
    await q.key('Escape')
    await c.soon(q, 'Escape empties the field', "[document.getElementById('gr-seek').value, document.activeElement.id]", ['', 'gr-seek'])


@part
async def facts(c):
    """What is told of each vegetable is there, and fits."""
    p = await c.page(320, 548)
    await p.load(family('Mamma'))
    got = await p.js("""(() => {
      const out = { none: [], wide: [], when: [] };
      for (const v of GR_VEG.VEG) {
        GR_PACKETS.packet(v.id);
        const d = document.getElementById('gr-packet'), b = document.getElementById('gr-packet-body');
        const text = b.textContent;
        if (!text.includes('Visste du?') || !text.includes('Prova så här') || text.includes('undefined') || text.includes('null')) out.none.push(v.id);
        if (b.scrollWidth > b.clientWidth + 1 || d.getBoundingClientRect().right > innerWidth) out.wide.push(v.id);
        const s = GR_FACTS.SEASON[v.id], when = s[0].length ? (v.kind === 'bar' || v.id === 'kantareller' ? 'Plockas' : 'Skördas') + ' i Sverige' : s[2];
        if (!when || !text.includes(when)) out.when.push(v.id);
        d.close();
      }
      return out;
    })()""")
    c.ok('every packet has something to tell and something to try', got['none'], [])
    c.ok('and none is wider than the phone', got['wide'], [])
    c.ok('and each says when it is Swedish, or that it is not', got['when'], [])


# ── Bingo, the wheel, and guessing ───────────────────────────────────────────

@part
async def pause(c):
    """What has come to the garden is not shown in the middle of something."""
    async def goes_on(p, x, y):
        """Somebody presses three times a second, and the page looks after each whether it may come now. Its clock stands still
        but for that, for a press can take seconds on a busy computer; the pause is for what is to ring meanwhile. The clock
        stands when this is done."""
        await p.ev('__hold(), 1')
        for _ in range(8):
            await p.push(x, y)
            await asyncio.sleep(.25)
            await p.ev('__go(), __hold(300), 1')
    p = await c.page(fast=1)
    eight = {'days': eaten(f'{TODAY}: m1 tomat morot gurka aubergine'), 'cards': {WEEK: ['v:svartrot'] * 16}}
    await p.load(family('Mamma', 'Elsa', **eight))
    coming, close = 'GR.inspect().coming', "GR.inspect().coming.length === 1"
    await p.veg('majs')
    await p.when(close, 'ten drops: the watering can is on its way')
    x, y = await p.js("(r => [r.left + r.width / 2, r.top + r.height * .7])(document.querySelector('.gr-sky').getBoundingClientRect())")
    await goes_on(p, x, y)
    c.ok('it does not come while somebody goes on pressing', [await p.ev(is_open('new')), await p.js(coming)], [False, ['vattenkanna']])
    await p.ev('__go(), 1')
    await p.push(*json.loads(await p.ev("(r => JSON.stringify([r.left + 90, r.top + r.height / 2]))(document.getElementById('gr-find').getBoundingClientRect())")))
    await p.when("document.activeElement.id === 'gr-find'")
    await p.call('Input.insertText', {'text': 'ro'})
    await beside(p, 2400)
    c.ok('nor while something is half written', [await p.ev(is_open('new')), await p.js(coming)], [False, ['vattenkanna']])
    await p.push(*json.loads(await p.ev("(r => JSON.stringify([r.left + r.width / 2, r.top + r.height / 2]))(document.querySelector('.gr-clear').getBoundingClientRect())")))
    await beside(p, 2400)
    c.ok('nor over the strip, with its heads and Ångra', [await p.ev(is_open('new')), await p.js(coming), await p.seen('#gr-given')], [False, ['vattenkanna'], True])
    await p.ev('__late()')
    await p.when(is_open('new'), 'and then it comes')
    c.ok('once', await p.js(coming), [])
    await p.when('GR_DOM.settled()')
    if not (c.browser.kind in ('WebKit', 'Firefox')):
        await p.push(195, 8)
        await p.when(f'!{is_open("new")}', 'a press beside it shuts it')

    # A press on a head puts the strip away: whoever goes on pressing is not disturbed then either.
    r = await c.page(fast=1)
    await r.load(family('Mamma', 'Elsa', **eight))
    await r.veg('majs')
    await r.when(close, 'ten drops once more')
    x, y = await r.js("(r => [r.left + r.width / 2, r.top + r.height / 2])(document.querySelector('.gr-bed[data-who=m2]').getBoundingClientRect())")
    await r.push(x, y)
    await r.when("GR.inspect().all.here.join() === 'm2' && document.getElementById('gr-given').hidden", 'the strip is put away')
    x, y = await r.js("(r => [r.left + r.width / 2, r.top + r.height * .3])(document.querySelector('.gr-sky').getBoundingClientRect())")
    await goes_on(r, x, y)
    c.ok('nor when the strip has been put away and the presses go on', [await r.ev(is_open('new')), await r.js(coming), await r.seen('#gr-given')], [False, ['vattenkanna'], False])
    await r.ev('__go(), 1')
    await r.when(is_open('new'), 'and then it comes here too')

    # Taken back before it was shown: then it has not come.
    q = await c.page(fast=1)
    await q.load(family('Mamma', 'Elsa', **eight))
    await q.veg('majs')
    await q.when(close, 'ten drops again')
    await q.push(*json.loads(await q.ev("(r => JSON.stringify([r.left + r.width / 2, r.top + r.height / 2]))(document.querySelector('.gr-given-undo').getBoundingClientRect())")))
    await c.soon(q, 'the press is taken back', ate('m1'), [['tomat', 'morot', 'gurka', 'aubergine']])
    await c.soon(q, 'and nothing comes', f'[{coming}, {is_open("new")}]', [[], False])


# Words that go on in the next line though no hyphen is drawn: no space and no soft hyphen stands before the break.
# The papers that lie ready for the printer: what each is called, what stands under that, and how many heads.
PAPERS = "[...document.querySelectorAll('#gr-paper .gr-pp')].map(e => [e.querySelector('h2').textContent, e.querySelector('.gr-pp-head p').textContent, e.querySelectorAll('.gr-pp-who img').length])"
# What is there on paper though it is only for a finger, what is not there whole, and what does not lie on white.
IDLE = "[...document.querySelectorAll('header, footer, input:not(.gr-member input), textarea, .gr-btn, .gr-iconbtn, .gr-top, .gr-tabs, .gr-views, .gr-chips, .gr-parts, .gr-field, .gr-press, .gr-day-step, .gr-next, .gr-given, .gr-who, .gr-toast')].filter(e => e.getClientRects().length && getComputedStyle(e).visibility !== 'hidden').map(e => e.id || e.className || e.tagName)"
CLIPPED = "[...document.querySelectorAll('html, body, .gr-content, .gr, dialog[open], .gr-dialog-body, #gr-paper')].filter(e => e.getClientRects().length && (e.scrollHeight > Math.max(e.clientHeight, e.offsetHeight, e === document.documentElement ? 1e9 : 0) + 2 || getComputedStyle(e).position === 'fixed')).map(e => [e.id || e.className, e.scrollHeight, e.clientHeight])"
WHITE = "[getComputedStyle(document.body).backgroundColor, [...document.body.children].filter(e => e.getClientRects().length).map(e => e.id || e.className)]"


async def sheets(p):
    """How many papers come out of the printer: A4, as in Sweden."""
    r = await p.call('Page.printToPDF', {'paperWidth': 8.27, 'paperHeight': 11.69, 'preferCSSPageSize': True})
    return len(re.findall(rb'/Type\s*/Page\b(?!s)', base64.b64decode(r['data'])))


async def media(p, kind, dark=False):
    """What the page is drawn for: 'print', or '' for the screen as it was."""
    await p.call('Emulation.setEmulatedMedia', {'media': kind, 'features': [{'name': 'prefers-color-scheme', 'value': 'dark' if dark else 'light'}]})


@part
async def paper(c):
    """For the door of the refrigerator: a week of rainbows, the card and a list for the shop; and what the browser's own command prints."""
    p = await c.page()
    chosen = "[...document.querySelectorAll('.gr-print-how [role=radio]')].filter(b => b.getAttribute('aria-checked') === 'true').map(b => b.textContent)"
    state = family('Mamma', 'Pappa', 'Elsa', 'Nils', days=eaten(f'{TODAY}: m1 gurka tomat; m3 gurka | {YESTERDAY}: m2 morot majs'), cards={WEEK: CARD}, wish=['fankal', 'kiwi', 'mango', 'mandel'], off=['notter'], saved=TODAY)
    await p.load(state)
    await tab(p, 'Veckan')
    await p.press('Papper till kylskåpet')
    await p.when(is_open('sheet'))
    c.ok('the box', [await p.text('#gr-sheet-title'), await p.js(texts('.gr-print h3')), await p.js("[...document.querySelectorAll('.gr-print button.gr-btn')].map(b => b.getAttribute('aria-label'))")], ['Papper till kylskåpet', ['Veckans regnbågar', 'Veckans bingo', 'Inköpslista'], ['Skriv ut: Veckans regnbågar', 'Skriv ut: Veckans bingo', 'Skriv ut: Inköpslista']])
    c.ok('this week, and one for all of them', await p.js(chosen), ['Den här veckan', 'Ett för alla'])
    c.has('what will stand on the list; what is left out does not', await p.text('.gr-print:nth-child(3) .gr-dim'), 'Det ni vill prova: fänkål, kiwi och mango. Och tomma rader att fylla i.')
    await p.click('[aria-label="Skriv ut: Veckans regnbågar"]')
    await c.soon(p, 'one paper', '__said.printed', [['Veckans regnbågar']])
    c.ok('about this week and all of them', await p.js(PAPERS), [['Veckans regnbågar', 'Vecka 52, 21–27 december', 4]])
    c.ok('a rainbow and lines to write on for each day', await p.js("[...document.querySelectorAll('.gr-bowday')].map(d => [d.querySelector('p').textContent, d.querySelectorAll('svg circle').length, d.querySelectorAll('.gr-writing i').length])"), [[f'{d}{n} december', 10, 3] for d, n in zip(('Måndag', 'Tisdag', 'Onsdag', 'Torsdag', 'Fredag', 'Lördag', 'Söndag'), range(21, 28))])
    c.has('what to do with it', await p.text('.gr-pp-how'), 'Måla ett band för varje färg som någon av er äter')
    c.ok('the page looks the same meanwhile, and nobody is told of a paper', [await p.seen('#gr-paper'), await p.ev("document.getElementById('gr-paper').getAttribute('aria-hidden')"), await p.ev(is_open('sheet'))], [False, 'true', True])
    c.ok('it is one paper', await sheets(p), 1)
    await media(p, 'print')
    c.ok('and nothing but that', await p.js(WHITE), ['rgb(255, 255, 255)', ['gr-paper']])
    await media(p, '')

    # Next week, and one each.
    await p.press('Nästa vecka')
    await p.press('Ett var')
    await c.soon(p, 'chosen', chosen, ['Nästa vecka', 'Ett var'])
    await p.click('[aria-label="Skriv ut: Veckans regnbågar"]')
    names = ['Mammas regnbågar', 'Pappas regnbågar', 'Elsas regnbågar', 'Nils regnbågar']
    await c.soon(p, 'a paper each', '__said.printed[1]', names)
    c.ok('with nobody else on it', await p.js(PAPERS), [[n, 'Vecka 53, 28 december–3 januari', 1] for n in names])
    c.has('and it speaks to that one', await p.text('.gr-pp-how'), 'Måla ett band för varje färg du äter')
    c.ok('it is four papers', await sheets(p), 4)

    # The card and the list, from the box.
    await p.click('[aria-label="Skriv ut: Veckans bingo"]')
    await c.soon(p, 'the card', '__said.printed[2]', ['Veckans bingo'])
    c.ok('for this week, with sixteen squares', [await p.js(PAPERS), await p.count('.gr-squares > div')], [[['Veckans bingo', 'Vecka 52, 21–27 december', 4]], 16])
    c.ok('and what is done is done there too', await p.js("[...document.querySelectorAll('.gr-squares > .is-done > b')].map(e => e.textContent)"), await p.js("GR_GAME.card(GR.app.all, GR_STORE.week(GR.app.today()).key).cells.filter(x => x.by).map(x => GR_PLAY.shown(x))"))
    c.ok('one paper', await sheets(p), 1)
    await p.click('[aria-label="Skriv ut: Inköpslista"]')
    await c.soon(p, 'the list', '__said.printed[3]', ['Att köpa'])
    rows = "[...document.querySelectorAll('.gr-buying li')].map(e => e.textContent)"
    c.ok('what they want to taste, but for the nuts, and lines to fill in', await p.js(rows), ['Fänkål', 'Kiwi', 'Mango'] + [''] * 15)
    c.ok('whose words they are', await p.js(PAPERS), [['Att köpa', 'Det här vill vi prova', 4]])
    season = await p.text('.gr-pp-season')
    c.has('what is in season', season, 'I säsong i december: ', 'morot', ' och ')
    c.ok('but nothing of what is left out, nor what stands there already', [w for w in ('nöt', 'mandel', 'fänkål') if w in season], [])
    c.ok('one paper', await sheets(p), 1)

    # It is there for as long as a printer may need it, and gone with the first press after that.
    await shut(p, 'sheet')
    for what, press in (('press', lambda: p.push(3, 200)), ('key', lambda: p.key('Shift'))):
        await p.ev('__hold(), GR_PAPER.print.bingo().then(() => 1)')
        await press()
        c.ok(f'a {what} at once does not take it away', await p.count('#gr-paper'), 1)
        await p.ev('__hold(6000), 1')
        await press()
        await c.soon(p, f'a {what} later does', "[document.querySelectorAll('#gr-paper').length, document.documentElement.classList.contains('gr-printing')]", [0, False])
        await p.ev('__go(), 1')

    # The same two from where they are.
    await tab(p, 'Lek')
    await p.press('Skriv ut brickan')
    await c.soon(p, 'the card, from the card', '__said.printed.at(-1)', ['Veckans bingo'])
    c.ok('the same squares in the same places', await p.js("JSON.stringify([...document.querySelectorAll('.gr-squares > div > b')].map(e => e.textContent)) === JSON.stringify([...document.querySelectorAll('.gr-square-text')].map(e => e.textContent))"))
    await tab(p, 'Fröpåsar')
    await p.press('Vill prova')
    await p.press('Skriv ut listan')
    await c.soon(p, 'the list, from among the packets', '__said.printed.at(-1)', ['Att köpa'])

    # Nothing on the list yet; nothing noted that week; at the end of a week; one alone; an iPad.
    q = await c.page(now='2026-12-26T09:00:00')
    await q.load(family('Elsa', saved='2026-12-26'))
    await q.ev("Object.defineProperties(Navigator.prototype, { standalone: { value: false, configurable: true }, maxTouchPoints: { value: 5, configurable: true } }), 1")
    await tab(q, 'Veckan')
    await q.press('Papper till kylskåpet')
    await q.when(is_open('sheet'))
    c.ok('on a Saturday it is the week to come that a paper is wanted for, and one alone has one', await q.js(chosen), ['Nästa vecka'])
    c.has('how something comes to stand on the list', await q.text('.gr-print:nth-child(3) .gr-dim'), 'Tomma rader att fylla i. Tryck på stjärnan på en fröpåse')
    c.ok('an iPad asks nothing the first time', 'blockerats' in await q.text('#gr-sheet'), False)
    await q.click('[aria-label="Skriv ut: Veckans regnbågar"]')
    await c.soon(q, 'her own', PAPERS, [['Veckans regnbågar', 'Vecka 53, 28 december–3 januari', 1]])
    c.has('and it speaks to her', await q.text('.gr-pp-how'), 'varje färg du äter')
    await q.click('[aria-label="Skriv ut: Inköpslista"]')
    await c.soon(q, 'an empty list', PAPERS, [['Att köpa', 'Vad vill jag prova?', 1]])
    c.ok('has only lines', await q.js(rows), [''] * 18)
    await shut(q, 'sheet')
    await q.press('Papper till kylskåpet')
    await q.when(is_open('sheet'))
    c.has('from the second time on an iPad says that the page has been stopped: what to do then', await q.text('#gr-sheet'), 'Säger surfplattan att sidan har blockerats från att skriva ut? Tryck på Tillåt.')


@part
async def printed(c):
    """What the browser prints when somebody asks it to: what is open, whole, dark on white, and nothing that is there to be pressed."""
    async def one(dark, phone):
        p = await c.page() if phone else await c.page(1280, 800, touch=False)
        await p.dark(dark)
        at = f"{'a phone' if phone else 'a computer'}, {'dark' if dark else 'light'}"

        async def look(what, most, shown):
            await p.when('GR_DOM.settled()')
            await media(p, 'print', dark)
            c.ok(f'{at}, {what}: nothing to press', await p.js(IDLE), [])
            c.ok(f'{at}, {what}: all of it', await p.js(CLIPPED), [])
            c.ok(f'{at}, {what}: on white, and by itself', await p.js(WHITE), lambda v: v[0] == 'rgb(255, 255, 255)' and len(v[1]) == 1 and shown in v[1][0])
            c.ok(f'{at}, {what}: it can be read', await p.js(CONTRAST), [])
            c.ok(f'{at}, {what}: and no chapter is shut', await p.js("[...document.querySelectorAll('dialog[open] .gr-fold:not([hidden]) > :not(summary)')].filter(e => !e.hidden && !e.checkVisibility()).map(e => e.textContent.slice(0, 40))"), [])
            await media(p, '', dark)
            c.ok(f'{at}, {what}: no more papers than it needs', await sheets(p), lambda n: 1 <= n <= most)
        await p.load()
        c.ok(f'{at}: before there is anybody the first page says what it is', await p.seen('#gr-hello h2'))
        await look('the first page', 1, 'gr-content')
        await p.load({**BIG, 'saved': TODAY, 'cards': {WEEK: CARD}, 'days': {**BIG['days'], **eaten('2026-11-20: m1 gurka tomat | 2026-12-22: m2 gurka kiwi blabar mandel')}})
        await look('the day', 2, 'gr-content')
        await tab(p, 'Veckan')
        await look('the week', 2, 'gr-content')
        await p.press('Månad')
        await p.when(there('.gr-cal'))
        await look('the month', 2, 'gr-content')
        await p.press('År', '.gr-views button')
        await p.when(there('.gr-yearmonths'))
        await look('the year', 2, 'gr-content')
        await tab(p, 'Fröpåsar')
        await look('all the packets', 5, 'gr-content')
        await tab(p, 'Lek')
        await look('the card and the games', 2, 'gr-content')
        await tab(p, 'Landet')
        for box, how, most in (('help', "document.querySelector('[data-on-click=\"gr:help\"]').click()", 9), ('packet', "GR_PACKETS.packet('gurka')", 2), ('settings', "document.querySelector('[data-on-click=\"gr:settings\"]').click()", 3)):
            await p.ev(f'{how}, 1')
            await p.when(is_open(box))
            await look(f'the box {box}', most, 'gr-' + box)
            await shut(p, box)
        c.ok(f'{at}: and the screen is as it was', await p.js("[getComputedStyle(document.getElementById('gr-content')).overflowY, document.documentElement.dataset.theme]"), ['auto', 'dark' if dark else 'light'])
    await asyncio.gather(one(False, True), one(True, False))


SPLIT = """(sel => [...document.querySelectorAll(sel)].flatMap(e => {
  const out = [], r = document.createRange(), walk = document.createTreeWalker(e, NodeFilter.SHOW_TEXT);
  let was = null;
  for (let n; (n = walk.nextNode());) [...n.data].forEach((x, i) => {
    if (/[\\s\\u00AD]/.test(x)) return;
    r.setStart(n, i); r.setEnd(n, i + 1);
    const at = [...r.getClientRects()].filter(b => b.width).pop();
    if (at && was !== null && at.top > was + 4 && i && !/[\\s\\u00AD-]/.test(n.data[i - 1])) out.push(n.data.slice(0, i) + '/' + n.data.slice(i));
    if (at) was = at.top;
  });
  return out;
}))"""
CARD = ['v:gurka', 'v:tomat', 'v:morot', 'v:majs', 't:regnbage', 't:sju', 't:under', 't:svamp', 'v:fankal', 't:kal', 't:sasong', 't:rod', 'b:k', 't:lila', 'v:kalrabbi', 't:ny']


@part
async def bingo(c):
    p = await c.page()
    await p.load(family('Mamma', 'Elsa', cards={WEEK: CARD}))
    await tab(p, 'Lek')
    c.ok('sixteen squares, none of them full', [await p.count('.gr-square'), await p.count('.gr-square.is-done')], [16, 0])
    c.has('it says how it goes', await p.text('#gr-play .gr-card'), 'Rutorna fylls av sig själva')
    await tab(p, 'Landet')
    for v in ('gurka', 'tomat', 'morot'):
        await p.veg(v)
        await p.when(f"{ate('m1')}[0].includes('{v}')")
    await tab(p, 'Lek')
    c.has('one square is left', await p.text('#gr-play .gr-card'), 'En ruta kvar till en rad: ”Majs” eller ”Kålrabbi”.')
    done = "[...document.querySelectorAll('.gr-square.is-done')].map(b => +b.dataset.at)"
    c.ok('those that are full: three by name, a root, something red, something in season, and a new taste', await p.js(done), [0, 1, 2, 6, 10, 11, 15])
    await tab(p, 'Landet')
    await p.veg('majs')
    await p.when("__said.toasts.some(t => t.startsWith('Bingo!'))", 'a word of the row')
    await gone(p)
    await p.when(is_open('new'), 'the five drops of a row bring something')
    await p.press('Titta i landet')
    await tab(p, 'Lek')
    c.ok('the row is lit', await p.js("[...document.querySelectorAll('.gr-square.is-line')].map(b => +b.dataset.at)"), [0, 1, 2, 3])
    await p.click('.gr-square', 4)
    await p.when(is_open('sheet'))
    c.has('a square says what it asks for', await p.text('#gr-sheet'), 'Hela regnbågen på en dag', 'Rött, gult, grönt, lila och vitt på samma dag.')
    await p.press('Byt ruta')
    await c.soon(p, 'another square in its place, and the others as they were', f"(k => [k.length, k[4] !== 't:regnbage', k.filter((x, i) => x === {json.dumps(CARD)}[i]).length])(GR.inspect().all.cards['{WEEK}'])", [16, True, 15])
    c.ok('it is no gift: the new one is not full already', await p.ev("!document.querySelectorAll('.gr-square')[4].classList.contains('is-done')"))
    await p.click('.gr-square', 8)
    await p.when(is_open('packet'), 'a square with a vegetable opens its packet')
    c.has('its packet', await p.text('#gr-packet'), 'Fänkål')
    await p.press('Byt ruta', '#gr-packet button')
    await c.soon(p, 'one that nobody likes can be exchanged from there', f"(k => [k[8] !== 'v:fankal', k.filter((x, i) => x === {json.dumps(CARD)}[i]).length, {is_open('packet')}])(GR.inspect().all.cards['{WEEK}'])", [True, 14, False])
    await p.ev("(GR_PACKETS.packet('fankal'), 1)")
    c.ok('a packet that was opened from somewhere else has no such button', await p.js("[...document.querySelectorAll('#gr-packet button')].some(b => b.textContent.includes('Byt ruta'))"), False)
    await shut(p, 'packet')
    await p.click('.gr-square', 11)
    await p.when(is_open('sheet'))
    c.has('a full square says by what', await p.text('#gr-sheet'), 'Klart!', 'Tomat')
    c.ok('and cannot be exchanged', await p.js(texts('#gr-sheet .gr-dialog-foot')), [])
    await shut(p, 'sheet')
    # The week turns while the box of a square is open, and while the old card is still on the page.
    q = await c.page()
    for how in ('open', 'shut'):
        await q.load(family('Mamma', cards={WEEK: CARD}))
        await tab(q, 'Lek')
        if how == 'open':
            await q.click('.gr-square', 4)
            await q.when(is_open('sheet'))
        await q.ev("__day('2026-12-28T09:00:00')")
        if how == 'open':
            await q.press('Byt ruta')
        else:
            await q.click('.gr-square', 4)
        await c.soon(q, f'the week turns with the box {how}: a card of its own, and the old one as it was', f"(k => [Object.keys(k), (k['2026-W53'] || []).length, JSON.stringify(k['{WEEK}']) === JSON.stringify({json.dumps(CARD)})])(GR.inspect().all.cards)", [[WEEK, '2026-W53'], 16, True])
        c.ok(f'the box {how}: it is on the page', await q.count('.gr-square'), 16)
    # No word is cut on a narrow phone, nor in a browser that has no rules for how Swedish is divided.
    q = await c.page(320, 640)
    await q.load(family('Mamma', 'Elsa'))
    squares = await q.js("[...GR_VEG.VEG.filter(v => v.name.split(/[ -]/).some(x => x.length > 7)).map(v => 'v:' + v.id), ...Object.keys(GR_GAME.TASKS).filter(k => !GR_GAME.TASKS[k].old).map(k => 't:' + k)]")
    for i in range(0, len(squares), 16):
        await q.load(family('Mamma', 'Elsa', cards={WEEK: (squares[i:i + 16] + CARD)[:16]}))
        await tab(q, 'Lek')
        c.ok('the card is the one that was asked for', await q.js(f"GR.inspect().all.cards['{WEEK}'].slice(0, 2)"), squares[i:i + 2])
        await q.ev("(s => { s.textContent = '.gr-square-text { hyphens: manual !important; -webkit-hyphens: manual !important; }'; document.head.append(s); return 1; })(document.createElement('style'))")
        for w in (320, 360, 390):
            await q.size(w, 640)
            await c.soon(q, f'no word of the squares is cut, {w} wide', f"[innerWidth, {SPLIT}('.gr-square-text')]", [w, []])
    # Another week's day fills another week's card, and it is said which.
    q = await c.page()
    await q.load(family('Mamma', 'Elsa', days=eaten(' | '.join(f'2026-12-{d}: m1 rodlok gullok vitkal spenat arter' for d in (21, 22, 23))), cards={'2026-W50': CARD, '2026-W51': CARD, WEEK: ['t:femtre'] + ['v:svartrot'] * 15}))
    await tab(q, 'Lek')
    await q.click('.gr-square')
    await q.when(is_open('sheet'))
    c.has('three days of five sorts: full with the third', await q.text('#gr-sheet'), 'Minst fem sorter tillsammans, tre dagar den här veckan.', 'Klart i onsdags!')
    await shut(q, 'sheet')
    await tab(q, 'Landet')
    for day, plate in (('2026-12-17', 'förra veckans bricka'), ('2026-12-10', 'brickan för vecka 50')):
        await q.ev(f"(GR.app.setDay('{day}'), 1)")
        await q.veg('gurka')
        await q.when(f"__said.toasts.includes('En ruta till på {plate}: ”Gurka”.')", f'a word of {plate}')
        for v in ('tomat', 'morot', 'majs'):
            await q.veg(v)
            await q.when(f"{ate('m1', day=day)}[0].includes('{v}')")
        await q.when(f"__said.toasts.includes('Bingo! En hel rad på {plate}.')", f'a row of {plate}')
    # Something that a later version of the page has dealt, on a phone that has an older copy.
    q = await c.page()
    await q.load(family('Mamma', 'Elsa', cards={WEEK: ['v:nysort', 't:nyuppgift'] + CARD[2:]}))
    await tab(q, 'Lek')
    c.ok('a square that is not known here has words and a picture too', await q.js("[...document.querySelectorAll('.gr-square')].slice(0, 2).map(b => [b.querySelector('.gr-square-text').textContent, b.querySelectorAll('.gr-sign svg, .gr-sign img').length])"), [['Något nytt', 1], ['Något nytt', 1]])
    await q.click('.gr-square')
    await q.when(is_open('sheet'))
    c.has('it says so', await q.text('#gr-sheet'), 'nyare version av sidan')
    await q.press('Byt ruta')
    await c.soon(q, 'and can be exchanged', f"GR.inspect().all.cards['{WEEK}'][0] !== 'v:nysort'", True)
    # The whole card, in a garden where everything has come already.
    await p.ev("""(() => { const a = JSON.parse(JSON.stringify(GR.inspect().all)); a.days = {};
      for (let d = 10; d < 110; d++) { const l = ['gurka', 'tomat', 'morot', 'majs', 'gullok', 'rodlok', 'spenat', 'vitkal']; a.days[GR_STORE.plus('2026-12-25', -d)] = { m1: l, m2: l }; }
      a.cards['2026-W52'] = ['v:gurka', 'v:tomat', 'v:morot', 'v:majs', 't:rod', 't:gul', 't:under', 'b:g', 'b:m', 't:sasong', 'v:broccoli', 't:ny', 't:alla', 't:gront', 't:kal', 'v:arter'];
      GR.take(a, { keep: true }); return 1; })()""")
    c.ok('fifteen things', await p.js('GR_GAME.things(GR_GAME.points(GR.inspect().all)).length'), 15)
    await tab(p, 'Landet')
    for v in ('gurka', 'tomat', 'morot', 'majs', 'arter', 'broccoli'):
        await p.veg(v)
        await p.when(f"{ate('m1')}[0].includes('{v}')")
    await p.when("__said.toasts.includes('Hela veckans bricka är full! Alla sexton rutor.')", 'a word of the full card')
    await tab(p, 'Lek')
    c.has('the whole card', await p.text('#gr-play .gr-card'), 'Hela brickan är full! På måndag kommer en ny.')


@part
async def wheel(c):
    p = await c.page()
    await p.load(family('Mamma', 'Elsa', days=eaten(f'{TODAY}: m1 morot')))
    await tab(p, 'Lek')
    await p.press('Snurra')
    await p.when(is_open('game'))
    c.ok('ten on the wheel, and not what was eaten today', await p.js("(l => [l.length, l.some(s => s === GR_PICS.veg(GR_VEG.BY.morot))])([...document.querySelectorAll('#gr-game .gr-disc img')].map(i => i.src))"), [10, False])
    for n in range(2):
        await p.press('Snurra igen' if n else 'Snurra', '#gr-game .gr-dialog-foot button')
        await p.when("!!document.querySelector('.gr-wheel-said .gr-dim') && document.querySelector('.gr-wheel-said').textContent.trim() === '…'", 'it turns')
        await p.when(there('.gr-wheel-name'), 'it stops')
        named = (await p.text('.gr-wheel-name')).rstrip('!')
        under = await p.ev("""(() => { const h = document.querySelector('#gr-game .gr-hand').getBoundingClientRect(), x = h.left + h.width / 2, y = h.bottom;
          const near = [...document.querySelectorAll('#gr-game .gr-disc img')].map(i => { const r = i.getBoundingClientRect(); return [Math.hypot(r.left + r.width / 2 - x, r.top + r.height / 2 - y), i.src]; }).sort((a, b) => a[0] - b[0])[0][1];
          return GR_VEG.VEG.find(v => GR_PICS.veg(v) === near).name; })()""")
        c.ok(f'turn {n + 1}: what it says is what the hand points at', under, named)
    await p.press('Det vill vi prova')
    await c.soon(p, 'it is on the list', "GR.inspect().all.wish.map(id => GR_VEG.BY[id].name)", [named])
    c.ok('the button says so', await p.js("[...document.querySelectorAll('#gr-game .gr-row [aria-disabled=true]')].map(b => b.textContent)"), ['På listan'])
    await p.press('Läs mer')
    await p.when(is_open('packet'))
    c.ok('its packet comes on top', (await p.text('#gr-packet-title')).replace('\xad', ''), named)
    await shut(p, 'packet')
    c.ok('and the wheel is still there', await p.ev(is_open('game')))
    c.has('with what it said', await p.text('#gr-game .gr-wheel-said'), 'Det har ingen av er skrivit upp än.')
    await p.press('Läs mer')
    await p.when(is_open('packet'))
    await p.ev("(GR_DOM.toast('Något'), 1)")
    c.ok('a line lies on the box that is on top', await p.ev("document.getElementById('gr-toast').closest('dialog').id"), 'gr-packet')
    await p.press('Skriv upp för alla')
    await p.when("document.querySelector('#gr-game .gr-wheel-said').textContent.includes('Uppskrivet.')", 'and once it is noted the wheel says that')
    await shut(p, 'game', '#gr-game [aria-label="Stäng"]')
    await p.ev("GR.app.change(() => { GR.app.all.set.sound = true; })")
    await p.press('Snurra', '#gr-play button')
    await p.press('Snurra', '#gr-game .gr-dialog-foot button')
    await p.ev("window.__turn = document.querySelector('#gr-game .gr-disc').getAnimations()[0]; 1")
    await shut(p, 'game', '#gr-game [aria-label="Stäng"]')
    n = await p.ev('__said.sounds')
    await p.ev('(__turn.finish(), 1)')
    await p.when("!document.querySelector('#gr-game .gr-dialog-foot button').hasAttribute('aria-disabled')", 'it has stopped')
    c.ok('shut while it turns: nothing more is heard of it', [await p.ev('__said.sounds') - n, await p.count('#gr-game .gr-wheel-name')], [0, 0])


@part
async def guess(c):
    p = await c.page()
    await p.load(family('Mamma'))
    await tab(p, 'Lek')
    await p.press('Gissa', '#gr-play button')
    right = "[...document.querySelectorAll('.gr-options button')].find(b => GR_PICS.veg(GR_VEG.BY[b.dataset.option]) === document.querySelector('#gr-game .gr-frame img').src)"
    for n in range(6):
        await p.when(f"document.querySelectorAll('.gr-options button').length === 4 && !document.querySelector('.gr-options.is-told') && [...document.querySelectorAll('.gr-rounds i')].findIndex(i => i.className === 'is-now') === {n} && !!{right}", f'question {n + 1}')
        c.ok(f'question {n + 1}: only a piece is seen', await p.ev("parseFloat(document.querySelector('#gr-game .gr-frame img').style.width) > 200"))
        # The first is answered wrong, the others right.
        at = await p.ev(f"(l => {{ const i = l.indexOf({right}); return {n} ? i : (i + 1) % 4; }})([...document.querySelectorAll('.gr-options button')])")
        name = await p.ev(f'{right}.dataset.option')
        await p.click('.gr-options button', at)
        await p.when(there('.gr-options.is-told'))
        c.ok(f'answer {n + 1}', [await p.ev("document.querySelector('.gr-options .is-right').dataset.option"), await p.count('.gr-options .is-wrong'), await p.ev("document.querySelector('#gr-game .gr-frame img').style.width")], [name, 0 if n else 1, '100%'])
        await p.click('#gr-game .gr-dialog-foot button')
    await p.when("document.getElementById('gr-game').textContent.includes('5 av 6')", 'the end')
    c.has('five of six', await p.text('#gr-game-body'), 'Bra gissat!')
    await p.click('.gr-guessed .gr-tile', 2)
    await p.when(is_open('packet'), 'each of them can be read about')
    await shut(p, 'packet')
    await p.press('Spela igen')
    await p.when("document.querySelectorAll('.gr-options button').length === 4")
    c.ok('it begins again', await p.count('.gr-rounds .is-right, .gr-rounds .is-wrong'), 0)
    c.ok('nothing of it is kept', await p.all('Object.keys(all.days).length'), 0)


# ── The family, and what is kept ─────────────────────────────────────────────

@part
async def settings(c):
    p = await c.page()
    await p.load(family('Mamma', 'Elsa', days=eaten(f'{TODAY}: m1 gurka; m2 gurka eokra1'), own=[{'id': 'eokra1', 'name': 'Okra', 'colour': 'lila'}], taste={'m2': {'gurka': 3}}, dishes=[{'id': 'r1', 'name': 'Okrafest', 'veg': ['eokra1']}], mark='k3 fikon'))
    keeps = await places(c, p)
    c.ok('nobody is in the middle of something', await p.ev('GR.busy()'), False)
    await p.click('[data-on-click="gr:settings"]')
    await p.when(is_open('settings'))
    c.ok('and now somebody is', await p.ev('GR.busy()'))
    await p.click('[aria-label="Högre mål för Elsa"]')
    await p.click('[aria-label="Högre mål för Elsa"]')
    await c.soon(p, 'her goal', 'GR.inspect().all.family.map(m => m.goal)', [5, 7])
    c.ok('it is shown', await p.js(texts('.gr-goal b')), ['5', '7'])
    await p.type('#gr-set-m2', 'Elsa-Margareta Annas')
    await p.key('Enter')
    await c.soon(p, 'a long name', texts('.gr-plank b'), ['Mamma', 'Elsa-Margareta Annas'])
    c.ok('is whole on her bed', await p.js(PLANKS), [])
    await p.type('#gr-set-m2', 'Elsa-Maj')
    await p.key('Enter')
    await c.soon(p, 'her name', 'GR.inspect().all.family.map(m => m.name)', ['Mamma', 'Elsa-Maj'])
    await p.type('#gr-set-m2', '   ')
    await p.key('Enter')
    await c.soon(p, 'nobody is without a name', "[GR.inspect().all.family[1].name, document.getElementById('gr-set-m2').value]", ['Elsa-Maj', 'Elsa-Maj'])
    await p.click('[aria-label^="Elsa-Maj: "]')
    await p.when(is_open('animals'))
    await p.press('Uggla', '#gr-animals button')
    await c.soon(p, 'her animal', 'GR.inspect().all.family.map(m => m.animal)', ['rav', 'uggla'])
    await p.press('En till i familjen')
    await p.when(is_open('sheet'))
    await p.type('#gr-new-who', 'Mormor')
    await p.press('Lägg till')
    await c.soon(p, 'one more', 'GR.inspect().all.family.map(m => m.name)', ['Mamma', 'Elsa-Maj', 'Mormor'])
    c.ok('with a row here and a bed behind', [await p.count('#gr-settings .gr-member'), await p.count('.gr-bed')], [3, 3])
    # Faces.
    c.ok('a vegetable that was eaten has a face', await p.ev("getComputedStyle(document.querySelector('.gr-usual [data-veg=gurka] .gr-face')).display"), lambda v: v != 'none')
    await p.click('[role="switch"][aria-label="Ansikten"]')
    await c.soon(p, 'no faces', "[GR.inspect().all.set.faces, getComputedStyle(document.querySelector('.gr-usual [data-veg=gurka] .gr-face')).display]", [False, 'none'])
    c.ok('not in the beds either', await p.ev("document.querySelector('.gr-plant').src === GR_PICS.veg(GR_VEG.BY.gurka)"))
    # One of their own is taken away, everywhere.
    await p.click('[aria-label="Ta bort Okra"]')
    await p.when(is_open('ask'))
    await p.press('Ta bort', '#gr-ask button')
    await c.soon(p, 'nothing is left of it', f"[GR.inspect().all.own.length, GR.inspect().all.dishes.length, {ate('m2')}[0]]", [0, 0, ['gurka']])
    # Somebody is taken away.
    await p.click('[aria-label="Ta bort Elsa-Maj"]')
    await p.when(is_open('ask'))
    await p.press('Avbryt', '#gr-ask button')
    await p.when(f'!{is_open("ask")}')
    c.ok('Avbryt changes nothing', await p.all('all.family.length'), 3)
    await p.click('[aria-label="Ta bort Elsa-Maj"]')
    await p.when(is_open('ask'))
    await p.press('Ta bort', '#gr-ask button')
    await c.soon(p, 'she is gone, with all of hers', "(a => [a.family.map(m => m.name), Object.keys(a.days['%s']), Object.keys(a.taste)])(GR.inspect().all)" % TODAY, [['Mamma', 'Mormor'], ['m1'], []])
    # And all of it.
    await p.press('Börja om')
    await p.when(is_open('ask'))
    await p.press('Ta bort allt')
    await p.when(there('#gr-hello'))
    c.ok('the first page again', [await p.all('all.family.length'), await p.ev(is_open('settings')), await p.ev("JSON.parse(localStorage.getItem(GR_STORE.KEY)).family.length")], [0, False, 0])
    c.ok('nothing is left but the mark by which others know it again', await p.js("(({ mark, days, own, taste, wish }) => [mark, days, own, taste, wish])(JSON.parse(localStorage.getItem(GR_STORE.KEY)))"), ['k3 fikon', {}, [], {}, []])
    if keeps:
        await p.when(there('#gr-hello-kept'), 'the way back to it, which comes a moment later and moves the fields down')
    await p.type('#gr-who-0', 'Mo')
    c.ok('whoever has begun to write a name is in the middle of something', await p.ev('GR.busy()'))


GIVE = """(t => { const d = new DataTransfer(), i = document.getElementById('gr-file'); d.items.add(new File([t], 'fil.json', { type: 'application/json' })); i.files = d.files; i.dispatchEvent(new Event('change', { bubbles: true })); return 1; })(%s)"""


@part
async def files(c):
    p = await c.page(1180, 760, touch=False)
    state = family('Mamma', 'Elsa', days=eaten(f'{YESTERDAY}: m1 gurka; m2 tomat'), wish=['fankal'])
    await p.load(state)
    await p.click('[data-on-click="gr:settings"]')
    await p.press('Spara till fil')
    if c.browser.kind in ('WebKit', 'Firefox'):
        await p.when('__said.saved.length + __said.shared.length')
    else:
        await p.when('__said.saved.length')
        c.ok('the file has the day in its name', await p.js('__said.saved.map(s => s[0])'), ['gronsakslandet-2026-12-25.json'])
        text = await p.ev("fetch(__said.saved[0][1]).then(r => r.text())")
        c.ok('and all of it inside', [json.loads(text)[k] for k in ('kind', 'days', 'wish')], ['gronsakslandet', state['days'], ['fankal']])
        # On another phone: read on the first page.
        q = await c.page()
        await q.load()
        await q.ev(GIVE % json.dumps(text))
        await q.when(there('#gr-home'))
        c.ok('the first page takes a file', await q.all('[all.family.map(m => m.name), Object.keys(all.days)]'), [['Mamma', 'Elsa'], [YESTERDAY]])
    await p.when("!!document.querySelector('#gr-settings')")
    c.ok('when it was saved is remembered', await p.all('all.saved'), TODAY)
    # Put together with what is here: Elsa is the same, though made on another phone.
    other = {'kind': 'gronsakslandet', **family('Elsa', 'Farfar', days=eaten('2026-12-24: m1 broccoli; m2 lok | 2026-12-20: m2 gurka'))}
    other['family'] = [{**m, 'id': 'x' + m['id']} for m in other['family']]
    other['days'] = {d: {'x' + k: v for k, v in w.items()} for d, w in other['days'].items()}
    await p.ev(GIVE % json.dumps(json.dumps(other)))
    await p.when(is_open('ask'))
    c.has('it asks first', await p.text('#gr-ask'), 'Lägg ihop filen med det som finns här?', '2 dagar', 'Elsa och Farfar')
    await p.press('Lägg ihop', '#gr-ask button')
    await c.soon(p, 'three of them, and one Elsa', "(a => [a.family.map(m => m.name), a.days['%s'].m2, a.days['2026-12-20'].xm2])(GR.inspect().all)" % YESTERDAY, [['Mamma', 'Elsa', 'Farfar'], ['tomat', 'broccoli'], ['gurka']])
    # Those for whom there is no room are named before anything is put together.
    crowd = {'kind': 'gronsakslandet', **family('Elsa', *[f'Gäst {i}' for i in range(1, 10)], days=eaten('2026-12-20: m1 gurka'))}
    crowd['family'] = [{**m, 'id': 'y' + m['id']} for m in crowd['family']]
    crowd['days'] = {'2026-12-20': {'ym1': ['gurka']}}
    await p.ev(GIVE % json.dumps(json.dumps(crowd)))
    await p.when(is_open('ask'))
    c.has('who has no room', await p.text('#gr-ask'), 'I familjen får tio plats, så Gäst 8 och Gäst 9 kommer inte med.')
    await p.press('Avbryt', '#gr-ask button')
    await p.when(f"!{is_open('ask')}")
    c.ok('Avbryt puts nothing together', await p.all('all.family.length'), 3)
    before = await p.all('JSON.stringify(all)')
    for text, say in (('hej', 'Filen går inte att läsa. Välj en fil som är sparad från Grönsakslandet.'), ('{"kind":"annat"}', 'Det är ingen fil från Grönsakslandet.'), ('{"kind":"gronsakslandet"}', 'Filen innehåller ingen familj.')):
        await p.ev(GIVE % json.dumps(text))
        await p.when(f"__said.toasts.includes({json.dumps(say)})", say)
    c.ok('a file that is something else changes nothing', await p.all('JSON.stringify(all)'), before)


# What the copies are: why each was made, whose it is and for how many days, the latest first.
COPIES = "GR_SAFE.list().then(l => JSON.stringify(l.map(x => [x.why, x.day, x.all.family.map(m => m.name), Object.keys(x.all.days).length])))"
STORED = "(JSON.parse(localStorage.getItem(GR_STORE.KEY) || 'null') || {})"


async def places(c, p):
    """Has this browser a place for copies? (The stand-in for Safari's engine may have none.)"""
    if await p.ev('GR_SAFE.able()'):
        return True
    c.ok('(this browser keeps no copies, and the page goes on without)', await p.ev(COPIES), '[]')
    return False


async def answer(p, text):
    await p.when(is_open('ask'))
    await p.press(text, '#gr-ask button')
    await p.when(f"!{is_open('ask')}")


@part
async def copies(c):
    """What goes by mistake comes back: by the line that tells of it, and from the copies that the page keeps by itself."""
    p = await c.page()
    was = family('Mamma', 'Elsa', days=eaten(f'2026-12-20: m1 gurka; m2 tomat | {YESTERDAY}: m2 morot e1okra'), own=[{'id': 'e1okra', 'name': 'Okra', 'colour': 'gron', 'kind': 'gront'}], dishes=[{'id': 'r1fest', 'name': 'Elsas fest', 'veg': ['gurka', 'morot']}], taste={'m2': {'tomat': 3}}, cards={WEEK: ['v:gurka'] * 16})
    await p.load(was)
    keeps = await places(c, p)
    if keeps:
        await p.when(f"{COPIES}.then(t => t !== '[]')", "the day's copy")
        c.ok('the day begins with a copy of how it was', json.loads(await p.ev(COPIES)), [['', TODAY, ['Mamma', 'Elsa'], 2]])
    whole = "(a => JSON.stringify([a.family, a.days, a.own, a.dishes, a.taste]))(GR.inspect().all)"
    before = await p.ev(whole)
    line = "(t => !t.hidden && t.textContent)(document.getElementById('gr-toast'))"

    # Somebody goes, and comes back.
    await p.click('[data-on-click="gr:settings"]')
    await p.click('[aria-label="Ta bort Elsa"]')
    await p.when(is_open('ask'))
    c.has('what goes, and that there will be a copy', await p.text('#gr-ask'), 'Allt som Elsa har ätit försvinner också.', *(['Sidan sparar en kopia först, ifall ni ångrar er.'] if keeps else ['Det går inte att hämta tillbaka.']))
    await answer(p, 'Ta bort')
    await c.soon(p, 'she is gone', 'GR.inspect().all.family.map(m => m.name)', ['Mamma'])
    c.ok('and the line that says so has a way back', await p.js(line), 'Elsa togs bort.Ångra')
    await p.press('Ångra', '.gr-toast-act')
    await c.soon(p, 'she is back, with all that was hers', whole, before)
    c.ok('also in the settings, that are open', await p.count('#gr-settings .gr-member'), 2)
    c.ok('and the line has gone', await p.js(line), False)
    c.ok('it is kept', await p.js(f'{STORED}.family.map(m => m.name)'), ['Mamma', 'Elsa'])

    # A sort of their own.
    await p.click('[aria-label="Ta bort Okra"]')
    await answer(p, 'Ta bort')
    await c.soon(p, 'the sort is gone from the days', ate('m2', day=YESTERDAY), [['morot']])
    await p.press('Ångra', '.gr-toast-act')
    await c.soon(p, 'and back in them', whole, before)

    # The line goes when something else is changed: Ångra is about the last thing alone.
    await p.click('[aria-label="Ta bort Elsa"]')
    await answer(p, 'Ta bort')
    await p.when(there('.gr-toast-act'))
    await shut(p, 'settings')
    await p.veg('gurka')
    await c.soon(p, 'something else is noted', ate('m1'), [['gurka']])
    c.ok('and the line with its Ångra has gone', await p.js(there('.gr-toast-act')), False)
    if not keeps:
        return
    # But there is the copy.
    await gone(p)
    await p.click('[data-on-click="gr:settings"]')
    await p.press('Tidigare kopior')
    await p.when(is_open('sheet'))
    await p.when("document.querySelectorAll('.gr-copy').length === 4")
    c.ok('one for each time, and one from the morning', (await p.js(texts('.gr-copy > span:not(.gr-icon)'))), ['Innan Elsa togs bort', 'Innan Okra togs bort', 'Innan Elsa togs bort', 'Som det var när dagen började'])
    c.has('when it was, and what is in it', await p.text('.gr-copy'), 'I dag kl. 12.', '2 dagar för Mamma och Elsa')
    await p.click('.gr-copy')
    await p.when("!!document.querySelector('#gr-sheet .gr-choice')")
    c.has('what it would bring back', await p.text('.gr-choice'), 'Lägg ihop kopian med landet, så kommer det här tillbaka: Elsa och det som är uppskrivet på 2 dagar. Inget försvinner.')
    c.ok('or how it was, and what goes then', (await p.js(texts('.gr-choice > p')))[1], 'Eller gå tillbaka till landet precis som det var då. Det här försvinner: det som är uppskrivet på en dag.')
    await p.press('Lägg ihop')
    await c.soon(p, 'both are there: the copy, and what was noted since', "(a => [a.family.map(m => m.name), a.days['%s'].m2, a.days['%s'].m1, a.taste])(GR.inspect().all)" % (YESTERDAY, TODAY), [['Mamma', 'Elsa'], ['morot', 'e1okra'], ['gurka'], {'m2': {'tomat': 3}}])
    c.has('and that can be undone as well', await p.js(line), 'Kopian är inlagd.', 'Ångra')
    await p.press('Ångra', '.gr-toast-act')
    await c.soon(p, 'as it was before it', 'GR.inspect().all.family.map(m => m.name)', ['Mamma'])

    # Back to the morning, and forth again.
    await p.click('[data-on-click="gr:settings"]')
    await p.press('Tidigare kopior')
    await p.press('Som det var när dagen började', '.gr-copy > span')
    await p.press('Byt till kopian')
    await c.soon(p, 'the garden is as it was then', whole, before)
    await p.press('Ångra', '.gr-toast-act')
    await c.soon(p, 'and as it was just now', "(a => [a.family.length, a.days['%s'].m1])(GR.inspect().all)" % TODAY, [1, ['gurka']])
    c.ok('no more than five from before something, and the day\'s', len(json.loads(await p.ev(COPIES))), 6)

    # All of it gone, and the first page has a way back. (That comes when the copy has been made, over the fields: here not until
    # somebody can have seen them. And the clock is made to stand still in the very step that shows it: what is pressed just then
    # was aimed at what stood there before.)
    await p.click('[data-on-click="gr:settings"]')
    await p.ev("""(() => {
      const of = CacheStorage.prototype, open = of.open, free = new Promise(r => { window.__free = r; });
      of.open = async function (n) { if (n === GR_SAFE.NAME) await free; return open.call(this, n); };
      window.__clicks = 0; addEventListener('click', () => { __clicks++; }, true);
      new MutationObserver((l, o) => { const k = document.getElementById('gr-hello-kept'); if (k && !k.hidden && k.querySelector('button')) { o.disconnect(); __hold(); } }).observe(document.getElementById('gr-hello'), { subtree: true, childList: true, attributes: true });
      return 1; })()""")
    await p.press('Börja om')
    await answer(p, 'Ta bort allt')
    await p.when(there('#gr-hello'))
    c.has('the line says it', await p.js(line), 'Landet är tömt.', 'Ångra')
    await p.when('GR_DOM.settled()')
    await p.ev('__free(), 1')
    await p.when(there('#gr-hello-kept'))
    c.has('and so does the first page', await p.text('#gr-hello-kept'), 'Landet går att hämta tillbaka.', 'Det finns en kopia från i dag kl. 12.', '2 dagar för Mamma.')
    n = await p.ev('__clicks')
    await p.push(*await p.js("(r => [r.left + r.width / 2, r.top + r.height / 2])([...document.querySelectorAll('#gr-hello-kept button')].find(b => b.textContent.trim() === 'Hämta tillbaka').getBoundingClientRect())"))
    await p.when(f'__clicks > {n}', 'the press has come to the page')
    c.ok('a press that was on its way when it came is not for its button', [await p.all('all.family.length'), await p.seen('#gr-hello')], [0, True])
    await p.ev('__go(), 1')
    await p.press('Hämta tillbaka', '#gr-hello-kept button')
    await c.soon(p, 'it is back', "(a => [a.family.map(m => m.name), a.days['%s'].m1])(GR.inspect().all)" % TODAY, [['Mamma'], ['gurka']])
    c.ok('with a word to whoever is there', await p.js("__said.toasts[__said.toasts.length - 1]"), 'Välkommen tillbaka, Mamma!')

    # Another day has a copy of its own; and all of them can be taken away.
    await p.ev("__day('2026-12-26T08:00:00'), window.dispatchEvent(new Event('focus')), 1")
    await p.when(f"{COPIES}.then(t => JSON.parse(t).some(x => x[1] === '2026-12-26'))", 'the copy of the next day')
    await p.click('[data-on-click="gr:settings"]')
    await p.press('Tidigare kopior')
    await p.press('Ta bort kopiorna')
    c.has('it says what that means', await p.text('#gr-ask'), 'Det som finns i landet nu står kvar.')
    await answer(p, 'Ta bort')
    await p.when(f"{COPIES}.then(t => t === '[]')", 'they are gone')
    await c.soon(p, 'and so is the way to them', texts('#gr-settings [data-part=kept] ~ .gr-row .gr-btn'), ['Spara till fil', 'Läs in fil', 'Spara som tabell', 'Börja om'])
    c.ok('the garden is there', await p.all('all.family.length'), 1)

    # Whoever looks for a copy at once finds the one that is being made, however slow the browser is.
    c.ok('the list waits for the last of them', await p.ev("""(async () => { const put = Cache.prototype.put; Cache.prototype.put = async function (...of) { await new Promise(r => setTimeout(r, 900)); return put.apply(this, of); };
      try { GR_SAFE.before(JSON.stringify(GR.inspect().all), 'Innan provet'); return ((await GR_SAFE.list())[0] || {}).why; } finally { Cache.prototype.put = put; } })()"""), 'Innan provet')


@part
async def undoing(c):
    """The same line for a dish and for a file."""
    p = await c.page(1180, 760, touch=False)
    await p.load(family('Mamma', 'Elsa', days=eaten(f'{YESTERDAY}: m1 gurka'), dishes=[{'id': 'r1fest', 'name': 'Elsas fest', 'veg': ['gurka', 'morot']}], dished={'r1fest': {'day': YESTERDAY, 'veg': ['gurka']}}))
    await p.press('Elsas fest')
    await p.when(is_open('sheet'))
    await p.press('Ta bort rätten')
    if await p.ev(is_open('ask')):
        await answer(p, 'Ta bort')
    await c.soon(p, 'the dish is gone', 'GR.inspect().all.dishes.length', 0)
    await p.press('Ångra', '.gr-toast-act')
    await c.soon(p, 'and back, with what was in it the last time', '(a => [a.dishes.map(d => d.name), a.dished])(GR.inspect().all)', [['Elsas fest'], {'r1fest': {'day': YESTERDAY, 'veg': ['gurka']}}])
    other = {'kind': 'gronsakslandet', **family('Farfar', days=eaten('2026-12-20: m1 morot'))}
    other['family'][0]['id'], other['days'] = 'zz', {'2026-12-20': {'zz': ['morot']}}
    await p.ev(GIVE % json.dumps(json.dumps(other)))
    await answer(p, 'Lägg ihop')
    await c.soon(p, 'a file is laid in', 'GR.inspect().all.family.map(m => m.name)', ['Mamma', 'Elsa', 'Farfar'])
    c.has('and it is said', await p.text('#gr-toast'), 'Filen är inläst.')
    await p.press('Ångra', '.gr-toast-act')
    await c.soon(p, 'and taken out again', '(a => [a.family.map(m => m.name), Object.keys(a.days)])(GR.inspect().all)', [['Mamma', 'Elsa'], [YESTERDAY]])
    # Another window has noted something meanwhile: that is not what Ångra is about.
    await p.click('[data-on-click="gr:settings"]')
    await p.click('[aria-label="Ta bort Elsa"]')
    await answer(p, 'Ta bort')
    await p.when(there('.gr-toast-act'))
    await p.ev("(a => { a.days['%s'] = { m1: ['kiwi'] }; localStorage.setItem(GR_STORE.KEY, JSON.stringify(a)); })(JSON.parse(localStorage.getItem(GR_STORE.KEY))), 1" % TODAY)
    await p.press('Ångra', '.gr-toast-act')
    await c.soon(p, 'what came from elsewhere stays', "(a => [a.family.map(m => m.name), a.days['%s'].m1])(GR.inspect().all)" % TODAY, [['Mamma', 'Elsa'], ['kiwi']])
    # By the keys: the line can be reached, and it waits for whoever is there.
    await p.click('[aria-label="Ta bort Elsa"]')
    await answer(p, 'Ta bort')
    await p.when(there('.gr-toast-act'))
    await p.ev("document.querySelector('.gr-toast-act').focus(), __late(), 1")
    c.ok('it does not go while somebody is there', await p.seen('.gr-toast-act'))
    await p.key('Enter')
    await c.soon(p, 'Enter is a press', 'GR.inspect().all.family.map(m => m.name)', ['Mamma', 'Elsa'])
    # The question is there with the press, also in a browser that is slow to say whether there is a place for copies: nobody gets to press something else in between.
    at_once = """(() => { const of = CacheStorage.prototype, open = of.open; of.open = () => new Promise(() => {}); try { %s.click(); return document.getElementById('gr-ask').open; } finally { of.open = open; } })()"""
    for what, button in (('about one of them', "document.querySelector('[aria-label=\"Ta bort Elsa\"]')"), ('about all of it', "[...document.querySelectorAll('#gr-settings button')].find(b => b.textContent.trim() === 'Börja om')")):
        c.ok(f'the question comes at once: {what}', await p.js(at_once % button), True)
        await answer(p, 'Avbryt')
    # And one that takes another's place is answered by its own button, not by the other's end.
    c.ok('two questions, one right after the other', json.loads(await p.ev("""(async () => { const one = GR_DOM.ask({ title: 'Ett?', yes: 'Ja' }), two = GR_DOM.ask({ title: 'Två?', yes: 'Ja' }), box = document.getElementById('gr-ask');
      for (let i = 0; i < 5; i++) await new Promise(r => requestAnimationFrame(r));
      const there = box.open; [...box.querySelectorAll('button')].pop().click(); return JSON.stringify([there, await one, await two]); })()""")), [True, False, True])
    c.ok('a yes, and another question before the browser has told that the box was shut', json.loads(await p.ev("""(async () => { const box = document.getElementById('gr-ask'), last = () => [...box.querySelectorAll('button')].pop();
      const one = GR_DOM.ask({ title: 'Ett?', yes: 'Ja' }); last().click(); const two = GR_DOM.ask({ title: 'Två?', yes: 'Ja' }), first = await one;
      for (let i = 0; i < 5; i++) await new Promise(r => requestAnimationFrame(r));
      const there = box.open; box.close(); return JSON.stringify([first, there, await two]); })()""")), [True, True, False])


# Where the line with Ångra lies: what it covers of the buttons that one may want next, and whether it is there whole.
OVER_THE = """(line => { const a = line.getBoundingClientRect(); return [a.left >= 0 && a.right <= innerWidth && a.top >= 0 && a.bottom <= innerHeight,
  [...document.querySelectorAll('.gr-top button, .gr-tabs button, .gr-who button, dialog[open] .gr-dialog-head button, .gr-parts button, #gr-hello-go')].filter(e => { const b = e.getBoundingClientRect(); return b.width && !(a.bottom <= b.top || b.bottom <= a.top || a.right <= b.left || b.right <= a.left); }).map(e => e.getAttribute('aria-label') || e.textContent)]; })(document.getElementById('gr-toast'))"""


@part
async def aside(c):
    """The line with Ångra stays for ten seconds: it lies where it hides none of the buttons at the top, on every size of window."""
    async def one(w, h):
        at = f'{w}×{h}'
        p = await c.page(w, h, touch=w < 1000)
        await p.load(family('Mamma', 'Pappa', 'Elsa', days=eaten(f'{TODAY}: m1 gurka tomat')))
        await p.veg('morot')
        await p.when(there('#gr-given'))
        await p.click('[data-on-click="gr:settings"]')
        await p.when(is_open('settings'))
        await p.click('[aria-label="Ta bort Pappa"]')
        await answer(p, 'Ta bort')
        await p.when(there('.gr-toast-act'))
        c.ok(f'{at}, in the settings: whole, and over none of them', await p.js(OVER_THE), [True, []])
        await p.click('#gr-settings [data-on-click="gr:close"]')
        await p.when('!' + is_open('settings') + ' && ' + there('.gr-toast-act'), 'the line has gone along to the page')
        c.ok(f'{at}: on the page too, and the strip has made room for it', [await p.js(OVER_THE), await p.seen('#gr-given')], [[True, []], False])
        await p.click('[data-on-click="gr:settings"]')
        await p.when(is_open('settings'))
        await p.press('Börja om')
        await answer(p, 'Ta bort allt')
        await p.when(there('#gr-hello') + ' && ' + there('.gr-toast-act'))
        c.ok(f'{at}: on the first page it leaves the button at the bottom free', await p.js(f"(l => [l[0], l[1].includes('Börja odla')])({OVER_THE})"), [True, False])
        await p.click('.gr-toast-act')
        await c.soon(p, f'{at}: and it does what it says', "GR.inspect().all.family.map(m => m.name)", ['Mamma', 'Elsa'])
    await asyncio.gather(*[one(*s) for s in ((390, 664), (320, 480), (844, 340), (1280, 760))])


@part
async def rescue(c):
    """A store that cannot be read is neither lost nor in the way."""
    p = await c.page()
    await p.load(family('Mamma', 'Elsa', days=eaten(f'2026-12-20: m1 gurka; m2 tomat | {YESTERDAY}: m2 morot')))
    keeps = await places(c, p)
    if keeps:
        await p.when(f"{COPIES}.then(t => t !== '[]')", "the day's copy")
    cut = await p.ev("(t => { t = t.slice(0, -9); localStorage.setItem(GR_STORE.KEY, t); return t; })(localStorage.getItem(GR_STORE.KEY))")
    await p.reload()
    await p.when(there('#gr-hello-kept'))
    says = await p.text('#gr-hello-kept')
    c.has('the first page says what has happened', says, 'Det som var sparat här går inte att läsa.', *(['Men det finns en kopia från i dag: 2 dagar för Mamma och Elsa.'] if keeps else ['Har ni sparat en fil går den att läsa in.']))
    c.ok('what was there is put aside, as it was', await p.ev('localStorage.getItem(GR_SAFE.ASIDE)'), cut)
    await p.press('Spara det skadade till fil')
    await p.when('__said.saved.length + __said.shared.length')
    c.ok('and can be saved', await p.js('[...__said.saved, ...__said.shared[0] || []].map(s => s[0])'), ['gronsakslandet-skadat-2026-12-25.txt'])
    if keeps:
        await p.press('Hämta tillbaka', '#gr-hello-kept button')
        await c.soon(p, 'the garden is back', '(a => [a.family.map(m => m.name), Object.keys(a.days).length])(GR.inspect().all)', [['Mamma', 'Elsa'], 2])
        c.ok('also in what is kept', await p.js(f'{STORED}.family.length'), 2)
    else:
        await p.type('#gr-who-0', 'Mamma')
        await p.press('Börja odla')
        await p.when(there('#gr-home'))
    c.ok('what was put aside is there still', await p.ev('localStorage.getItem(GR_SAFE.ASIDE)'), cut)
    # Rubbish that comes while the page is open takes no good garden's place.
    await p.ev("localStorage.setItem(GR_STORE.KEY, '{\"v\":1,\"family\":[{'), window.dispatchEvent(new Event('focus')), 1")
    await p.when('GR_STORE.read(localStorage.getItem(GR_STORE.KEY)).broken === false')
    c.ok('it is written down again', await p.js(f'{STORED}.family[0].name'), 'Mamma')
    c.ok('and the page goes on', await p.seen('#gr-home'))
    # Under the settings it can be thrown away.
    await p.click('[data-on-click="gr:settings"]')
    await p.press('Tidigare kopior')
    await p.press('Ta bort det')
    await c.soon(p, 'nothing is left of it', 'localStorage.getItem(GR_SAFE.ASIDE)', None)

    # Whoever has begun anew all the same is not asked again and again.
    q = await c.page()
    await q.load()
    await q.ev("localStorage.setItem(GR_STORE.KEY, 'x'), 1")
    await q.reload()
    await q.when(there('#gr-hello-kept'))
    c.has('without a copy there is the file', await q.text('#gr-hello-kept'), 'Har ni sparat en fil går den att läsa in. Spara gärna det skadade till en fil också, innan ni börjar om.')
    await q.type('#gr-who-0', 'Mamma')
    await q.press('Börja odla')
    await q.when(there('#gr-home'))
    await q.reload()
    c.ok('the new garden is there', [await q.all('all.family[0].name'), await q.seen('#gr-home')], ['Mamma', True])


@part
async def remind(c):
    """Now and then a word about saving a file, where all of it is in this browser alone."""
    days = lambda n: eaten(' | '.join(f'2026-12-{d:02}: m1 gurka' for d in range(24 - n, 24)))   # noqa: E731
    shown = there('#gr-remind')
    for what, state, want in (('two weeks of notes', family('Mamma', 'Elsa', days=days(14)), True), ('not before that', family('Mamma', 'Elsa', days=days(13)), False),
                              ('not when a file was saved lately', family('Mamma', 'Elsa', days=days(20), saved='2026-10-27'), False), ('but when that was long ago', family('Mamma', 'Elsa', days=days(20), saved='2026-10-26'), True)):
        p = await c.page()
        await p.load(state)
        c.ok(what, await p.js(shown), want)
    c.has('it says why', await p.text('#gr-remind'), 'Spara en fil ibland.', f"försvinner om {'telefonen' if await thumb(p) else 'datorn'} går sönder eller webbläsaren rensas")
    await p.press('Inte nu')
    await c.soon(p, 'not now', shown, False)
    await p.reload()
    c.ok('nor the next time', await p.js(shown), False)
    for day, want in (('2027-02-22', False), ('2027-02-23', True)):
        await p.ev(f"__day('{day}T12:00:00'), window.dispatchEvent(new Event('focus')), 1")
        await c.soon(p, f'it is asked again after two months: {day}', shown, want)
    c.ok('one word about it is remembered, and no more', await p.all("all.seen.filter(s => s.startsWith('spara:'))"), ['spara:2026-12-25'])
    d = await c.page(1180, 760, touch=False)
    await d.load(family('Mamma', days=days(14)))
    c.has('to one alone, at a computer', await d.text('#gr-remind'), 'Allt du har skrivit upp', 'om datorn går sönder')
    await d.press('Spara till fil', '#gr-remind button')
    await c.soon(d, 'saved, and that is that', f'[{shown}, GR.inspect().all.saved]', [False, TODAY])


@part
async def table(c):
    """What was eaten, for a spreadsheet."""
    p = await c.page(1180, 760, touch=False)
    await p.load(family('Mamma', 'Elsa', days=eaten(f'{YESTERDAY}: m1 gurka; m2 blabar tomat')))
    await p.click('[data-on-click="gr:settings"]')
    await p.press('Spara som tabell')
    await p.when('__said.saved.length + __said.shared.length')
    c.ok('a file with the day in its name', await p.js('[...__said.saved, ...__said.shared[0] || []].map(s => s[0])'), ['gronsakslandet-2026-12-25.csv'])
    if c.browser.kind not in ('WebKit', 'Firefox'):
        c.ok('a line for each', (await p.ev("fetch(__said.saved[0][1]).then(r => r.arrayBuffer()).then(b => new TextDecoder('utf-8', { ignoreBOM: true }).decode(b))")).split('\r\n'), ['\ufeffDatum;Vecka;Vem;Sort;Slag;Färg', f'{YESTERDAY};52;Mamma;Gurka;Grönsaker;Grönt', f'{YESTERDAY};52;Elsa;Blåbär;Bär;Blått och lila', f'{YESTERDAY};52;Elsa;Tomat;Grönsaker;Rött', ''])
    c.ok('it is no file to come back with, and is not taken for one', await p.all('all.saved'), '')


@part
async def trial(c):
    """Somebody else's garden, to look at before one has a garden of one's own."""
    p = await c.page()
    await p.load()
    await p.type('#gr-who-1', 'Tove')
    await p.press('Titta på ett exempel')
    await p.when(there('#gr-home'))
    c.ok('a garden with four in it', await p.js(texts('.gr-plank b')), ['Elsa', 'Nils', 'Mamma', 'Morfar'])
    c.ok('that says what it is', [await p.text('#gr-trial'), await p.seen('#gr-trial')], ['Det här är ett exempel. Prova gärna: inget sparas. Börja med ert eget', True])
    c.ok('and shows what the first press is', await p.seen('.gr-firsttip'))
    await p.veg('blabar')
    await p.when("__said.toasts.some(t => t.startsWith('Hela regnbågen!'))", 'the rainbow is whole with one press')
    await gone(p)
    await p.when(is_open('new'), 'and something comes to the garden')
    c.has('what that is', await p.text('#gr-new'), 'Nytt i landet', 'Växthuset')
    await p.press('Titta i landet')
    c.ok('nothing of it is kept', await p.js('[localStorage.getItem(GR_STORE.KEY), localStorage.getItem("gronsaker.left")]'), [None, None])
    for t in ('Veckan', 'Fröpåsar', 'Lek'):
        await tab(p, t)
        c.ok(f'what it is is said there as well: {t}', await p.seen('#gr-trial'))
    await p.click('[data-on-click="gr:settings"]')
    c.ok('the settings have what there is to try', await p.js(texts('#gr-settings h3')), ['Familjen', 'Allergi? Välj vad som ska vara med', 'Ljud och bild'])
    c.ok('and lead to no more than that', await p.js(texts('.gr-parts button')), ['Familjen', 'Allergi', 'Ljud och bild'])
    await p.click('[aria-label="Ta bort Morfar"]')
    await p.when(is_open('ask'))
    c.ok('nothing is said of a copy', 'kopia' in await p.text('#gr-ask'), False)
    await answer(p, 'Ta bort')
    await p.press('Ångra', '.gr-toast-act')
    await c.soon(p, 'Ångra is there to be tried', '[GR.inspect().all.family.length, document.querySelectorAll("#gr-settings .gr-member").length]', [4, 4])
    await p.press('Börja med ert eget', '#gr-settings button')
    await p.when(there('#gr-hello'))
    c.ok('one begins where one was, with what one had written', [await p.ev("document.getElementById('gr-who-1').value"), await p.js(there('#gr-trial'))], ['Tove', False])
    c.ok('and nothing is written down for having looked', await p.js('localStorage.getItem(GR_STORE.KEY)'), None)
    await p.press('Titta på ett exempel')
    await p.when(there('#gr-home'))
    await p.ev("GR.app.press('gurka'), document.querySelector('#gr-trial button').click(), 1")
    await p.when(there('#gr-hello'))
    await p.ev('new Promise(r => setTimeout(r, 2500))')
    c.ok('nor when somebody leaves it while what they noted is still on its way', await p.js('localStorage.getItem(GR_STORE.KEY)'), None)
    await p.press('Börja odla')
    await p.when(there('#gr-home'))
    c.ok('with a garden of one\'s own', await p.all('[all.family.map(m => m.name), all.days, all.wish, all.dishes]'), [['Tove'], {}, [], []])
    c.ok('that is kept', await p.js(f'{STORED}.family.map(m => m.name)'), ['Tove'])
    if await p.ev('GR_SAFE.able()'):
        c.ok('no copy was made of the example', await p.ev(COPIES), '[]')

    # All of them taken out of it: then it is over.
    q = await c.page(1180, 760, touch=False)
    await q.load()
    await q.press('Titta på ett exempel')
    await q.click('[data-on-click="gr:settings"]')
    for who in ('Elsa', 'Nils', 'Mamma', 'Morfar'):
        await q.click(f'[aria-label="Ta bort {who}"]')
        await answer(q, 'Ta bort')
    await q.when(there('#gr-hello'))
    c.ok('nothing is left to undo, and no box is open', [await q.js(there('.gr-toast-act')), await q.count('dialog[open]')], [False, 0])
    # Another window has begun meanwhile: that garden is the one that is there afterwards.
    await q.press('Titta på ett exempel')
    await q.when(there('#gr-home'))
    await q.ev("(a => { a.family = [{ id: 'm1', name: 'Farmor', animal: 'uggla', goal: 5 }]; localStorage.setItem(GR_STORE.KEY, JSON.stringify(a)); window.dispatchEvent(new Event('storage')); })(GR_STORE.fresh()), 1")
    await q.veg('gurka')
    await q.when("GR.inspect().all.days['%s']" % TODAY)
    c.ok('what is noted in the example does not go there', await q.js(f'{STORED}.days'), {})
    await q.press('Börja med ert eget', '#gr-trial button')
    await c.soon(q, 'one\'s own garden is there', 'GR.inspect().all.family.map(m => m.name)', ['Farmor'])
    c.ok('and the example is gone', [await q.js(there('#gr-trial')), await q.js(there('#gr-home'))], [False, True])


@part
async def oops(c):
    """A page that has not come whole, that cannot start, or in which something goes wrong, says so; and there is a way on."""
    # A site of its own, where what is in `wrong` is not as it should be: gone, empty, or cut short.
    wrong = {}

    class Shelf(serve.Handler):
        def do_GET(self):
            how = next((w for name, w in wrong.items() if name in self.path.partition('?')[0]), None)
            if how is None:
                super().do_GET()
            elif how == 'gone':
                self.send_error(404)
            else:
                with open(os.path.join(ROOT, self.path.partition('?')[0][1:]), 'rb') as f:
                    body = f.read()[:5000] if how == 'cut' else b''
                self.send_response(200)
                self.send_header('Content-Type', 'text/css' if '.css' in self.path else 'text/javascript; charset=utf-8')
                self.send_header('Content-Length', str(len(body)))
                self.end_headers()
                self.wfile.write(body)

        def end_headers(self):
            self.send_header('Cache-Control', 'no-store')        # (Safari may take what it still has in its memory, without asking: then nothing is gone)
            super().end_headers()

        def log_message(self, *a):
            pass

    server = serve.Server(('127.0.0.1', 0), functools.partial(Shelf, directory=ROOT))
    threading.Thread(target=server.serve_forever, daemon=True).start()
    origin = f'http://127.0.0.1:{server.server_address[1]}'
    c.expected = ['Failed to load resource', 'script failed to load', 'link failed to load', 'is not defined', 'SyntaxError', 'Cannot read', 'Cannot destructure', "Can't find variable", 'undefined is not', 'on purpose', 'KVOT', 'No handler', 'null is not', 'Script error']      # (the last is all that Safari tells of what a test has thrown)
    said, up = "document.getElementById('gr-oops').textContent.replace(/\\s+/g, ' ').trim()", there('#gr-oops')
    button = lambda t: f"[...document.querySelectorAll('#gr-oops button')].find(b => b.textContent === {json.dumps(t)}).click(), 1"   # noqa: E731
    state = family('Mamma', 'Elsa', days=eaten(f'{YESTERDAY}: m1 gurka'))
    try:
        for name, how in (('gronsaker-play.js', 'gone'), ('gronsaker-art-fruit.js', 'empty'), ('gronsaker/js/gronsaker.js', 'cut'), ('gronsaker.css', 'gone'), ('kvot-actions.js', 'gone'), ('gronsaker-dom.js', 'gone')):
            wrong.clear()
            p = await c.page()
            await p.call('Page.navigate', {'url': origin + '/gronsaker.html'})
            await p.ready()
            await p.ev("(s => { localStorage.setItem('gronsaker.v1', JSON.stringify(Object.assign(GR_STORE.fresh(), s))); return 1; })(%s)" % json.dumps(state))
            wrong[name] = how
            await p.ev('window.__old = 1')
            await p.call('Page.navigate', {'url': origin + '/gronsaker.html?again'})
            await p.when(f'typeof __old === "undefined" && document.readyState === "complete" && {up}', f'without {name} the page says so')
            c.has(f'without {name}', await p.ev(said), 'Hela sidan kom inte fram. Kanske var nätet svagt. Det som är uppskrivet här finns kvar.', 'Försök igen')
            c.ok(f'and there is nothing to press that would do nothing: {name}', await p.js("[...document.querySelectorAll('#gr button')].filter(e => e.getClientRects().length && !e.matches('.theme-toggle, .kvot-fullwin *')).map(e => e.outerHTML.slice(0, 90))"), [])
            await p.ev('window.__old = 1')
            c.ok(f'and nothing of what is kept is touched: {name}', await p.js("[JSON.parse(localStorage.getItem('gronsaker.v1')).family.length, localStorage.getItem('gronsaker.skadad')]"), [2, None])
            await p.ev(button('Försök igen'))
            if how == 'gone':
                await p.when(f"{said}.includes('Det går inte att nå hela sidan just nu.')", 'it says when it does not help')
                wrong.clear()
                # Somebody presses, or the network comes back.
                await p.ev(button('Försök igen') if name != 'gronsaker.css' else "window.dispatchEvent(new Event('online')), 1")
            else:
                await p.when(f'typeof __old === "undefined" && document.readyState === "complete" && {up}', 'nor does it help here')
                wrong.clear()
                await p.ev(button('Försök igen'))
            await p.when("typeof GR !== 'undefined' && document.querySelectorAll('.gr-bed').length === 2", f'the page is there again after {name}', grows=driver.FILES)
            c.ok(f'and the line is not: {name}', await p.js(up), False)
            await p.close()
            c.pages.remove(p)
            c.ok('no box of the browser\'s own', p.boxes, 0)

        # One of its files lies broken among the copies for a kitchen without a connection: then it is the copy that is made anew.
        if c.browser.kind not in ('WebKit', 'Firefox'):
            wrong.clear()
            p = await c.page()
            await p.call('Network.setCacheDisabled', {'cacheDisabled': False})       # (a tab that is told to keep nothing asks for everything anew)
            await p.call('Page.navigate', {'url': origin + '/gronsaker.html'})
            await p.ready()
            await p.when("caches.open('gronsaker-v1').then(k => k.match(location.href)).then(r => !!r && !!navigator.serviceWorker.controller)", 'the page is kept', grows=KEPT)
            spoil = "caches.open('gronsaker-v1').then(async k => { const at = (await k.keys()).map(r => r.url).find(u => u.includes('gronsaker-day.js')); await k.put(at, new Response('(function () { const', { headers: { 'Content-Type': 'text/javascript' } })); return 1; })"
            await p.ev(spoil)
            await p.ev('window.__old = 1')
            await p.call('Page.reload')
            await p.when(f'typeof __old === "undefined" && document.readyState === "complete" && {up}', 'one that has been kept broken is found out')
            await p.ev('window.__old = 1')
            await p.ev(button('Försök igen'))
            await p.when(f'typeof __old === "undefined" && document.readyState === "complete" && {there("#gr-hello")}', 'and the page is there when somebody tries again', grows=driver.FILES)
            c.ok('it is kept whole now', await p.ev("caches.open('gronsaker-v1').then(async k => (await (await k.match((await k.keys()).find(r => r.url.includes('gronsaker-day.js')))).text()).includes('GR_DAY'))"), True)

        # What it can do without: the family's other phones, and the site's own header.
        for name in ('family.js', 'site.js'):
            wrong.clear()
            wrong[name] = 'gone'
            p = await c.page()
            await p.call('Page.navigate', {'url': origin + '/gronsaker.html'})
            await p.ready()
            c.ok(f'without {name} it begins', [await p.js(up), await p.js(there('#gr-hello'))], [False, True])
        wrong.clear()

        # Something goes wrong while the page is used.
        p = await c.page()
        await p.load(state)
        await p.ev("GR_WEEK.refresh = () => { throw new Error('on purpose'); }, 1")
        await p.click('#gr-tab-week')
        await p.when(up)
        c.has('it is said, in Swedish', await p.ev(said), 'Något gick fel. Det som är uppskrivet är sparat. Gör sidan inte som den ska, ladda om den.', 'Ladda om sidan', 'Stäng')
        c.ok('and the site\'s own line in English is not seen', await p.js(there('#failureBanner')), False)
        await p.click('#gr-oops button', text='Stäng')
        await c.soon(p, 'and can be shut', up, False)
        await p.click('#gr-tab-packets')
        await p.click('#gr-tab-week')
        await p.when("document.getElementById('gr-tab-week').getAttribute('aria-selected') === 'true'")
        c.ok('once is enough', await p.js(up), False)
        # With a box open it comes in that, where it can be pressed.
        q = await c.page()
        await q.load(state)
        await q.click('[data-on-click="gr:help"]')
        await q.ev("setTimeout(() => { throw new Error('on purpose'); }, 0), 1")
        await q.when(up)
        c.ok('it lies in the box', await q.ev("document.getElementById('gr-oops').parentElement.id"), 'gr-help')
        await q.press('Stäng', '#gr-oops button')
        await c.soon(q, 'and is shut there', up, False)

        # The page cannot start.
        r = await c.page()
        await r.load(state)
        await r.call('Page.addScriptToEvaluateOnNewDocument', {'source': "(d => { let x; Object.defineProperty(window, 'GR_SCENE', { configurable: true, get: () => x, set(v) { x = v; const was = v.refresh; v.refresh = (...a) => { if ((localStorage.getItem('gronsaker.v1') || '').includes('gurka')) throw new Error('on purpose'); return was(...a); }; } }); })()"})
        await r.ev('window.__old = 1')
        await r.call('Page.reload')
        await r.when(f'typeof __old === "undefined" && document.readyState === "complete" && {up}', 'it says that it could not start')
        c.has('the first time one is to try again', await r.ev(said), 'Sidan kunde inte starta. Prova att ladda om den. Det som är uppskrivet här finns kvar.')
        c.ok('with one button', await r.js(texts('#gr-oops button')), ['Ladda om sidan'])
        await r.ev('window.__old = 1')
        await r.ev(button('Ladda om sidan'))
        await r.when(f'typeof __old === "undefined" && document.readyState === "complete" && {up}', 'and again')
        c.has('the second time there is another way', await r.ev(said), 'Det händer igen. Spara det som är uppskrivet till en fil, och lägg sedan undan det')
        c.ok('the file', await r.js(texts('#gr-oops button')), ['Ladda om sidan', 'Spara det till fil', 'Lägg undan det'])
        await r.ev(button('Spara det till fil'))
        await r.when('__said.saved.length')
        if c.browser.kind not in ('WebKit', 'Firefox'):
            text = await r.ev("fetch(__said.saved[0][1]).then(x => x.text())")
            c.ok('which the page can read in', await r.js(f"(x => [x.error || null, x.all && x.all.family.map(m => m.name)])(GR_STORE.fromFile({json.dumps(text)}))"), [None, ['Mamma', 'Elsa']])
        await r.ev('window.__old = 1')
        await r.ev(button('Lägg undan det'))
        await r.when(f'typeof __old === "undefined" && document.readyState === "complete" && {there("#gr-hello-kept")}', 'then it begins anew, with a way back')
        c.ok('and what was kept is put aside', await r.ev("JSON.parse(localStorage.getItem('gronsaker.skadad')).family.length"), 2)
        c.ok('nothing more to say', await r.js(up), False)

        # A browser that is too old for it.
        s = await c.page()
        await s.call('Page.addScriptToEvaluateOnNewDocument', {'source': 'delete Object.hasOwn;'})
        await s.call('Page.navigate', {'url': driver.URL})
        await s.when(f'document.readyState === "complete" && {up}', 'an old browser is told')
        c.has('what to do', await s.ev(said), 'Webbläsaren är för gammal för Grönsakslandet. Uppdatera den, eller öppna sidan på en annan telefon eller dator.')
    finally:
        server.shutdown()


@part
async def app(c):
    """On the home screen: what it is called there and looks like, what a long press on it offers, and the button that lays it there."""
    p = await c.page()
    await p.load(family('Mamma', 'Elsa', days=eaten(f'{YESTERDAY}: m1 gurka; m2 tomat')))
    said = await p.js("""fetch(document.querySelector('link[rel="manifest"]').href).then(async r => { const at = r.url, m = await r.json(), to = u => new URL(u, at).href, size = src => new Promise(done => { const i = new Image(); i.onload = () => done(`${i.naturalWidth}x${i.naturalHeight}`); i.onerror = () => done('gone'); i.src = to(src); });
      const icons = [...m.icons, ...m.shortcuts.flatMap(s => s.icons)]; window.__app = { name: [m.name, m.short_name, m.lang, m.display], start: to(m.start_url) === location.href, id: to(m.id) === location.href, within: location.href.startsWith(to(m.scope)), wrong: (await Promise.all(icons.map(async i => [i.src, i.sizes, await size(i.src)]))).filter(i => i[1] !== i[2]), short: m.shortcuts.map(s => [s.name, new URL(to(s.url)).hash]), paper: [m.background_color, m.theme_color] }; }), 1""") and None
    await p.when('!!window.__app')
    said = await p.js('__app')
    c.ok('it is called what the page is', said['name'], ['Grönsakslandet', 'Grönsaker', 'sv', 'standalone'])
    c.ok('it begins at the page, and is the page', [said['start'], said['id'], said['within']], [True, True, True])
    c.ok('each of its icons is there, as large as it is said to be', said['wrong'], [])
    if c.browser.kind not in ('WebKit', 'Firefox'):
        got = await p.call('Page.getAppManifest')
        c.ok('the browser finds nothing wrong with it', got.get('errors'), [])
        odd = [e['errorId'] for e in (await p.call('Page.getInstallabilityErrors'))['installabilityErrors']]
        c.ok('and could install it', [e for e in odd if e != 'in-incognito'], [])

    # What is around the page has the colour of its paper.
    edge, paper = "document.querySelector('meta[name=\"theme-color\"]').content", "getComputedStyle(document.documentElement).getPropertyValue('--gr-paper').trim()"
    c.ok('light', await p.js(f'[{edge}, {paper}]'), ['#fbf6e8', '#fbf6e8'])
    c.ok('as the app has it while it begins', said['paper'], ['#fbf6e8', '#fbf6e8'])
    await p.click('.gr-top .theme-toggle')
    await c.soon(p, 'dark, with the page', f'[{edge}, {paper}]', ['#151a14', '#151a14'])
    # (A page that begins in the dark has it before anything is drawn.)
    q = await c.page()
    await q.dark()
    await q.call('Page.addScriptToEvaluateOnNewDocument', {'source': "new MutationObserver(() => { const m = document.querySelector('meta[name=\"theme-color\"]'); if (document.body && !('__edge' in window)) window.__edge = m && m.content; }).observe(document, { childList: true, subtree: true });"})
    await q.load()
    c.ok('before there is a page', await q.ev('window.__edge'), '#151a14')

    # A long press on the icon: each is an address.
    c.ok('what it offers', said['short'], [['Veckan', '#veckan'], ['Fröpåsar', '#fropasar'], ['Lek', '#lek']])
    q = await c.page()
    await q.load(family('Mamma', 'Elsa', days=eaten(f'{YESTERDAY}: m1 gurka; m2 tomat')))
    for name, at, tab_ in (('Veckan', '#veckan', 'week'), ('Fröpåsar', '#fropasar', 'packets'), ('Lek', '#lek', 'play')):
        await q.load(at=f'?before-{tab_}{at}-')     # (another address first, and each of them a new page: Safari's engine tells of nothing when only the end changes)
        await q.ev('window.__old = 1')
        await q.call('Page.navigate', {'url': f'{driver.URL}?{tab_}{at}'})
        await q.when('typeof __old === "undefined"')
        await q.ready()
        c.ok(f'{name} is what is open', await q.js('[GR.inspect().tab, location.hash]'), [tab_, ''])
    await q.click('[data-on-click="gr:help"]')
    await q.when(is_open('help'))
    await q.ev("location.hash = '#veckan', 1")
    await c.soon(q, 'where the page is open it goes there, from a box too', "[GR.inspect().tab, location.hash, document.querySelectorAll('dialog[open]').length]", ['week', '', 0])
    await q.ev("location.hash = '#nagotannat', 1")
    await q.when("location.hash === '#nagotannat'")
    c.ok('of any other address it knows nothing', await q.js('[GR.inspect().tab, location.hash]'), ['week', '#nagotannat'])
    r = await c.page()
    await r.load(at='#lek')
    c.ok('with no garden it is the first page', [await r.js(there('#gr-hello')), await r.ev('location.hash')], [True, ''])

    # The button that lays it there is seen when the browser can do it, and only then.
    button = "[...document.querySelectorAll('[data-install]')].filter(e => !e.hidden).length"
    offer = """(() => { const e = new Event('beforeinstallprompt', { cancelable: true }); e.prompt = async () => { window.__asked = (window.__asked || 0) + 1; if (window.__no) throw new DOMException('not now', 'NotAllowedError'); }; e.userChoice = Promise.resolve({ outcome: 'dismissed' }); dispatchEvent(e); return e.defaultPrevented; })()"""
    lay, laid = ('Lägg på hemskärmen', 'Grönsakslandet ligger på hemskärmen.') if await thumb(p) else ('Installera som app', 'Grönsakslandet är installerat.')
    c.ok('no button before', await p.js(button), 0)
    c.ok('the browser\'s own line is not shown', await p.js(offer), True)
    await p.click('[data-on-click="gr:help"]')
    await p.ev("[...document.querySelectorAll('#gr-help .gr-fold')].find(f => f.textContent.includes('På telefonen')).open = true, 1")
    await p.ev('window.__no = true')
    await p.press(lay, '#gr-help button')
    await p.when('window.__asked === 1')
    c.ok('one that could not ask just then is there still', await p.js(button), 1)
    await shut(p, 'help')
    await p.ev('window.__no = false, 1')
    await p.click('[data-on-click="gr:settings"]')
    await p.press(lay, '#gr-settings button')
    await c.soon(p, 'the browser asks, and the button goes', f'[window.__asked, {button}]', [2, 0])
    await p.ev(offer)
    await p.when(f'{button} === 2', 'another time it is there again')
    await p.ev("dispatchEvent(new Event('appinstalled')), 1")
    await c.soon(p, 'when it is done, that is said', f"[__said.toasts.slice(-1)[0], {button}]", [laid, 0])


@part
async def windows(c):
    """The same page in two windows: what is noted in one is there in the other."""
    p = await c.page(1180, 760, touch=False)
    await p.load(family('Mamma', 'Elsa'))
    await p.ev("(f => { f.id = 'other'; f.src = location.href; f.style = 'position:fixed;left:0;top:0;width:360px;height:600px;z-index:99'; document.body.append(f); })(document.createElement('iframe')), 1")
    await p.when("(w => w && w.document.readyState === 'complete' && typeof w.GR_STORE === 'object' && w.document.querySelectorAll('.gr-bed').length === 2)(document.getElementById('other').contentWindow)", 'the other window', grows=f"document.getElementById('other').contentWindow.{driver.FILES}")
    await p.ev("document.getElementById('other').contentWindow.document.querySelector('.gr-usual [data-veg=gurka]').click(), 1")
    await c.soon(p, 'noted there, seen here', ate('m1', 'm2'), [['gurka']] * 2)
    c.ok('in the beds as well', await p.count('.gr-plant'), 2)
    there_too = "document.getElementById('other').contentWindow.document.querySelector('.gr-usual [data-veg=%s]').click(), 1"
    kept = "(a => [a.days['%s'].m1, a.family.map(m => [m.name, m.goal]), a.taste])(JSON.parse(localStorage.getItem(GR_STORE.KEY)))" % TODAY
    # What is open here goes on from what was written there, and nothing of either is lost.
    await p.ev('GR_BOXES.settings(), 1')
    await p.ev(there_too % 'morot')
    await c.soon(p, 'noted there with the settings open here', ate('m1'), [['gurka', 'morot']])
    await p.click('.gr-member:last-child .gr-step', 1)
    await c.soon(p, 'a goal that is changed here is kept, and so is what was noted there', kept, [['gurka', 'morot'], [['Mamma', 5], ['Elsa', 6]], {}])
    for goal in (9, 5):
        await p.ev("document.getElementById('other').contentWindow.eval('GR.app.change(() => { GR.app.all.family[0].goal = %d; }), 1')" % goal)
        await c.soon(p, 'a goal that is changed there is shown here', "document.querySelector('.gr-goal b').textContent", str(goal))
    c.ok('and what was changed here just before is not lost there', await p.js(kept), [['gurka', 'morot'], [['Mamma', 5], ['Elsa', 6]], {}])
    for per, says in (("GR.app.all.per = 'week'", 'per vecka'), ('delete GR.app.all.per', 'per dag')):
        await p.ev("document.getElementById('other').contentWindow.eval(%s)" % json.dumps('GR.app.change(() => { %s; }), 1' % per))
        await c.soon(p, 'and so is whether they are for the day or the week', "document.querySelector('.gr-per [aria-checked=true]').textContent", says)
    await p.type('.gr-member:last-child input', 'Elsa M')
    await p.ev(there_too % 'majs')
    await c.soon(p, 'and one more there', ate('m1'), [['gurka', 'morot', 'majs']])
    c.ok('a name that is half written stays', await p.js('document.activeElement.value'), 'Elsa M')
    await p.key('Tab')
    await c.soon(p, 'and is kept', kept, [['gurka', 'morot', 'majs'], [['Mamma', 5], ['Elsa M', 6]], {}])
    # After Enter the field has the focus still, at a computer, but nobody is writing in it any longer.
    elsewhere = lambda change: p.ev("document.getElementById('other').contentWindow.eval(%s)" % json.dumps('GR.app.change(() => { const { all } = GR.app; %s; }, { anew: true }), 1' % change))
    drawn = "[[...document.querySelectorAll('#gr-settings .gr-member')].map(r => [r.querySelector('input').value, r.querySelector('.gr-goal b').textContent]), document.activeElement.id, document.activeElement.selectionStart]"
    await p.type('.gr-member:last-child input', 'Elsa Maria')
    await elsewhere('all.family[0].goal = 8')
    await p.when('GR.app.all.family[0].goal === 8', 'it is known here')
    c.ok('while a name is written the settings wait', await p.js(drawn), [[['Mamma', '5'], ['Elsa Maria', '6']], 'gr-set-m2', 10])
    await p.key('Enter')
    await c.soon(p, 'with Enter they show what has come, and the cursor stands where it stood', drawn, [[['Mamma', '8'], ['Elsa Maria', '6']], 'gr-set-m2', 10])
    await elsewhere("all.family[0].goal = 5; all.family.push({ id: 'm3', name: 'Bo', animal: 'uggla', goal: 4 }, { id: 'm4', name: 'Kim', animal: 'groda', goal: 3 })")
    await c.soon(p, 'and so they do with what comes after it', drawn, [[['Mamma', '5'], ['Elsa Maria', '6'], ['Bo', '4'], ['Kim', '3']], 'gr-set-m2', 10])
    await p.call('Input.insertText', {'text': 'nn'})
    await elsewhere('all.family[0].goal = 7')
    await p.when('GR.app.all.family[0].goal === 7', 'that is known here, too')
    c.ok('but not when more is being written', await p.js(drawn), [[['Mamma', '5'], ['Elsa Mariann', '6'], ['Bo', '4'], ['Kim', '3']], 'gr-set-m2', 12])
    await p.type('#gr-set-m3', 'Bosse')
    await c.soon(p, 'what was left like that is kept', "GR.app.all.family.map(m => m.name)", ['Mamma', 'Elsa Mariann', 'Bo', 'Kim'])
    await elsewhere("all.family[0].goal = 5; all.family[1].name = 'Elsa M'; all.family.splice(2, 1)")
    await p.when('GR.app.all.family.length === 3', 'whoever it was has gone')
    await p.key('Enter')
    await c.soon(p, 'a name for somebody who has gone is nobody\'s, and the cursor is not in the name of somebody else', "[%s[0], document.activeElement.tagName, GR.app.all.family.map(m => m.name)]" % drawn, [[['Mamma', '5'], ['Elsa M', '6'], ['Kim', '3']], 'BUTTON', ['Mamma', 'Elsa M', 'Kim']])
    await elsewhere('all.family.pop()')
    await c.soon(p, 'and the settings follow on', "document.querySelectorAll('#gr-settings .gr-member').length", 2)
    await p.ev("(document.getElementById('gr-settings').close(), GR.app.packet('tomat'), 1)")
    await p.ev(there_too % 'tomat')
    await c.soon(p, 'a packet that is open tells what stands there now', "document.querySelector('.gr-grown p').textContent", '1 dag. 3 dagar till med tomat, så gror det.')
    await p.click('.gr-tasterow:not(.is-head) [data-taste="3"]')
    await c.soon(p, 'and what is thought of it is kept', kept, [['gurka', 'morot', 'majs', 'tomat'], [['Mamma', 5], ['Elsa M', 6]], {'m1': {'tomat': 3}}])
    await p.ev("(document.getElementById('gr-packet').close(), document.getElementById('other').remove(), 1)")
    await p.veg('broccoli')
    await c.soon(p, 'and this one goes on from there', "JSON.parse(localStorage.getItem(GR_STORE.KEY)).days['%s'].m1" % TODAY, ['gurka', 'morot', 'majs', 'tomat', 'broccoli'])


@part
async def asleep(c):
    """A page that has not been told what another window wrote: a phone lets one that nobody sees sleep."""
    p = await c.page()
    await p.load(family('Mamma', 'Elsa'))

    async def elsewhere(change):
        # A window is never told of what it writes itself.
        await p.ev("(s => { const d = s.days['%s'] || (s.days['%s'] = {}); %s; localStorage.setItem(GR_STORE.KEY, JSON.stringify(s)); return 1; })(JSON.parse(localStorage.getItem(GR_STORE.KEY)))" % (TODAY, TODAY, change))
    kept = "(a => ['m1', 'm2'].map(m => a.days['%s'][m] || []))(JSON.parse(localStorage.getItem(GR_STORE.KEY)))" % TODAY
    await elsewhere("d.m1 = ['majs']")
    await p.veg('gurka')
    await c.soon(p, 'a press is added to what was noted elsewhere', kept, [['majs', 'gurka'], ['gurka']])
    c.ok('and both are seen', await p.js(texts('.gr-plank-sum')), ['2 av 5', '1 av 5'])
    await elsewhere("s.family.push({ id: 'm3', name: 'Nils', animal: 'groda', goal: 5 })")
    await p.ev("document.dispatchEvent(new Event('visibilitychange')), 1")
    await c.soon(p, 'taken up again it shows what has come', texts('.gr-plank b'), ['Mamma', 'Elsa', 'Nils'])
    await elsewhere("d.m2.push('tomat')")
    await p.ev("GR_DAY.ownSheet('okra'), 1")
    await p.press('Spara och skriv upp')
    await c.soon(p, 'one of their own is there, and the tomato too', "(a => [a.own.map(o => o.name), a.days['%s'].m2.length, a.days['%s'].m2.includes(a.own[0].id), a.days['%s'].m2.includes('tomat')])(JSON.parse(localStorage.getItem(GR_STORE.KEY)))" % (TODAY, TODAY, TODAY), [['Okra'], 3, True, True])
    await p.ev('GR_BOXES.settings(), 1')
    await p.when(is_open('settings'))
    await elsewhere('s.family[0].goal = 9')
    await p.click('[aria-label="Högre mål för Elsa"]')
    await c.soon(p, 'the settings show what was changed here and elsewhere', texts('.gr-goal b'), ['9', '6', '5'])
    await p.type('#gr-set-m2', 'Elsa-Ma')
    await elsewhere("s.family = s.family.filter(m => m.id !== 'm2').concat({ id: 'm4', name: 'Bo', animal: 'uggla', goal: 5 }); for (const x of Object.values(s.days)) delete x.m2")
    await p.key('Enter')
    names = "(a => [a.family.map(m => m.name), [...document.querySelectorAll('#gr-settings .gr-member input')].map(e => e.value)])(JSON.parse(localStorage.getItem(GR_STORE.KEY)))"
    await c.soon(p, 'a name that is written for somebody who was taken away elsewhere is nobody\'s, and the settings show who is there', names, [['Mamma', 'Nils', 'Bo']] * 2)
    await p.click('[data-k=animal-m1]')
    await p.when(is_open('animals'))
    await elsewhere('s.family = []; s.days = {}')
    await p.ev("document.dispatchEvent(new Event('visibilitychange')), 1")
    await c.soon(p, 'nothing stays open that was about a garden that has been emptied elsewhere', "[document.getElementById('gr-hello').hidden, document.querySelectorAll('dialog[open]').length]", [False, 0])
    # A dish that is saved here while others were saved and taken away elsewhere.
    await p.load(family('Mamma', 'Elsa', days=eaten('2026-12-25: m1 gurka tomat'), dishes=[{'id': 'r1', 'name': 'Gammal', 'veg': ['gurka']}, {'id': 'r2', 'name': 'Fredagswok', 'veg': ['majs']}, {'id': 'r3', 'name': 'Borta', 'veg': ['majs']}], dished={'r1': {'day': '2026-12-20', 'veg': ['gurka']}, 'r2': {'day': '2026-12-20', 'veg': ['majs']}, 'r3': {'day': '2026-12-20', 'veg': ['majs']}}))
    await p.press('Spara som rätt')
    await p.type('#gr-dish-field', 'Fredagswok')
    await elsewhere("s.dishes = s.dishes.filter(x => x.id !== 'r3').concat({ id: 'r4', name: 'Därifrån', veg: ['morot'] }); delete s.dished.r3")
    await p.press('Spara')
    await c.soon(p, 'a dish that is saved takes the place of the one with its name, and of no other', "(a => [a.dishes.map(d => d.name).sort(), Object.keys(a.dished)])(JSON.parse(localStorage.getItem(GR_STORE.KEY)))", [['Därifrån', 'Fredagswok', 'Gammal'], ['r1']])


# ── Every phone, everybody ───────────────────────────────────────────────────

SIZES = [(390, 664), (375, 548), (360, 560), (320, 480), (430, 780), (844, 340), (667, 325), (820, 1100), (1280, 760)]
BIG = family('Mamma', 'Pappa', 'Alexandra', 'Nils', 'Maximilian', 'Bo', 'Mormor Ingegerd', 'Farfar')
BIG['days'] = eaten(f'{TODAY}: ' + '; '.join(f'm{i + 1} ' + ' '.join(['gurka', 'tomat', 'morot', 'majs', 'broccoli', 'blomkal', 'rodlok', 'aubergine', 'spenat', 'arter', 'kikarter', 'gullok', 'palsternacka', 'jordartskocka', 'radisa', 'zucchini', 'avokado', 'champinjoner', 'orter', 'linser', 'pumpa'][:21 - 2 * i]) for i in range(8)))


async def sideways(p):
    """What is wider than the window, or has to be scrolled to the side though it should not."""
    return await p.js("""[...document.querySelectorAll('.gr-content, .gr-card, dialog[open], dialog[open] .gr-dialog-body, .gr-scene, .gr-beds')].filter(e => e.getClientRects().length).filter(e => { const r = e.getBoundingClientRect(); return r.left < -1 || r.right > innerWidth + 1 || (e.scrollWidth > e.clientWidth + 1 && !e.matches('.gr-scene')); }).map(e => [e.id || e.className, e.scrollWidth, e.clientWidth])""")


CUT = """[...document.querySelectorAll('#gr button, #gr h1, #gr h2, #gr h3, dialog[open] button, dialog[open] h2, .gr-given b, .gr-given small, .gr-drawer-front, .gr-drawer-front > span')].filter(e => e.getClientRects().length && !e.matches('.gr-drawer, .gr-square, .is-right, .gr-wheel, .gr-bed, .gr-pack, .gr-who-heads, .gr-given-text') && e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).display !== 'inline').map(e => [e.textContent.trim().slice(0, 30), e.scrollWidth, e.clientWidth])"""


# What has neither a label nor words that are seen: what display: none hides is not told either.
NAMELESS = """[...document.querySelectorAll('button, a, input, textarea, [role=img], [role=tab], [role=radio], [role=switch], [role=progressbar]')].filter(e => e.getClientRects().length && !e.closest('header, footer, #menu, [aria-hidden=true]')).filter(e => !(e.getAttribute('aria-label') || (e.labels && e.labels.length) || (e.querySelector('img') || {}).alt || [e, ...e.querySelectorAll('*')].some(n => n.getClientRects().length && !n.closest('[aria-hidden=true]') && [...n.childNodes].some(t => t.nodeType === 3 && t.data.trim())))).map(e => e.outerHTML.slice(0, 90))"""
# The names on the beds that are not there whole, or on more than two lines, or in letters nobody can read.
PLANKS = """[...document.querySelectorAll('.gr-plank b')].filter(e => {
  const words = document.createRange(), box = e.getBoundingClientRect(), plank = e.closest('.gr-plank').getBoundingClientRect(), size = parseFloat(getComputedStyle(e).fontSize);
  words.selectNodeContents(e); e.style.textOverflow = 'clip';
  const lines = [...words.getClientRects()]; e.style.textOverflow = '';
  return !lines.length || size < 10.8 || new Set(lines.map(r => Math.round(r.top))).size > (/[ -]/.test(e.textContent) ? 2 : 1) || lines.some(r => r.left < box.left - .6 || r.right > box.right + .6 || r.top < plank.top - 1 || r.bottom > plank.bottom + 1);
}).map(e => e.textContent)"""


HEAD = """(() => {
  const shown = sel => [...document.querySelectorAll(sel)].filter(e => e.getClientRects().length), over = %s, bar = document.querySelector('.gr-top').getBoundingClientRect();
  return shown('.gr-top button, .gr-top a').filter(e => { const r = e.getBoundingClientRect(); return !e.contains(document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)); }).map(e => e.getAttribute('aria-label') || e.textContent)
    .concat(shown('.gr-tabs, #gr-refused, .gr-scene, .gr-card, .gr-packs, #gr h2').filter(e => over(e.getBoundingClientRect(), bar)).map(e => 'under it: ' + (e.id || e.className || e.textContent)));
})()""" % OVER


async def head(p):
    """The page bar when the page is at its top: what cannot be pressed in it, and what lies under it."""
    await p.ev("document.getElementById('gr-content').scrollTop = 0")
    await p.when("document.getElementById('gr-who').hidden")
    return await p.js(HEAD)


REACHED = "(e => { const r = e.getBoundingClientRect(); return e.contains(document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)); })(document.getElementById('gr-read-go'))"


async def one_size(c, w, h):
    at = f'{w}×{h}'
    p = await c.page(w, h, touch=w < 1000)
    await p.load(BIG)
    phone = w <= 680 or h <= 500
    for name in ('Landet', 'Veckan', 'Fröpåsar', 'Lek'):
        await tab(p, name)
        c.ok(f'{at}, {name}: nothing goes out at the side', await sideways(p), [])
        c.ok(f'{at}, {name}: no words are cut', await p.js(CUT), [])
        c.ok(f'{at}, {name}: the page bar is by itself', await head(p), [])
        if phone:
            c.ok(f'{at}, {name}: the tabs are within reach', await p.js(FITS % json.dumps('.gr-tabs button')), [])
        for view in ('Månad', 'År', 'Vecka') if name == 'Veckan' else ():
            await p.press(view, '.gr-views button')
            await p.when(f"document.querySelector('.gr-views [aria-checked=true]').textContent === '{view}'")
            c.ok(f'{at}, {view}: nothing goes out at the side', await sideways(p), [])
            c.ok(f'{at}, {view}: no words are cut', await p.js(CUT), [])
    await tab(p, 'Landet')
    c.ok(f'{at}: every name is whole on its bed', await p.js(PLANKS), [])
    await p.ev("(GR.app.change(() => { GR.app.all.here = ['m3', 'm5', 'm7']; }), 1)")
    await p.when(there('.gr-everyone'))
    c.ok(f'{at}, three of them ticked: nothing goes out at the side', await sideways(p), [])
    c.ok(f'{at}, three of them ticked: no words are cut', await p.js(CUT), [])
    c.ok(f'{at}, three of them ticked: in the sky there is room for the day, for everybody and for what is to come', await p.js(f"(l => l.every((a, i) => a.width > 0 && l.every((b, k) => k <= i || !{OVER}(a, b))))(['.gr-day', '.gr-everyone', '.gr-next'].map(s => document.querySelector(s).getBoundingClientRect()))"))
    await p.ev('(GR.app.selectAll(), 1)')
    await p.veg('gurka', '.gr-shelf')
    await p.when("(e => !e.hidden && !e.getAnimations().length)(document.getElementById('gr-given'))", 'the strip has come up')
    # (In a large family the heads go on to the side, and the last that shows is cut.)
    c.ok(f'{at}: the strip fits', await p.js(FITS % json.dumps('#gr-given, .gr-given-text, .gr-given-undo')), [])
    c.ok(f'{at}: everything in it has a name', await p.js(NAMELESS), [])
    if phone:
        c.ok(f'{at}: and leaves the tabs free', await p.ev(f"{OVER}(document.getElementById('gr-given').getBoundingClientRect(), document.querySelector('.gr-tabs').getBoundingClientRect())"), False)
    await p.ev("document.querySelector('.gr-shelf .gr-groups').lastElementChild.scrollIntoView({ block: 'end' })")
    await p.when(there('#gr-who'))
    c.ok(f'{at}: the bar of heads fits', await p.js(FITS % json.dumps('#gr-who')), [])
    # A sentence with everything in it that can be asked about.
    await p.type('#gr-find', 'Alla åt tacos, Maximilian åt jordärtskocka, barnen åt palsternacka, Johan åt haricots verts och pappa okraskidor')
    await p.when("document.querySelectorAll('.gr-unknown').length > 1 && " + there('#gr-read-go'))
    c.ok(f'{at}, what is written: nothing goes out at the side', await sideways(p), [])
    c.ok(f'{at}, what is written: no words are cut', await p.js(CUT), [])
    c.ok(f'{at}, what is written: the button is in sight, and nothing lies over it', await p.ev(REACHED))
    c.ok(f'{at}, what is written: every answer can be reached', await p.js("[...document.querySelectorAll('.gr-found button')].filter(b => { b.scrollIntoView({ block: 'center' }); const r = b.getBoundingClientRect(), on = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return !b.contains(on); }).map(b => b.textContent)"), [])
    if SHOTS_TOO:
        await p.shot(f'size-{w}x{h}-written.png')
    await p.ev("document.querySelector('.gr-clear').click(), 1")
    for box, how in (('settings', "document.querySelector('[data-on-click=\"gr:settings\"]').click()"), ('help', "document.querySelector('[data-on-click=\"gr:help\"]').click()"), ('packet', "GR_PACKETS.packet('jordartskocka')"), ('sheet', "document.querySelector('.gr-chips[aria-label=\"Rätter\"] button').click()"), ('sheet', 'GR_PAPER.choose()'), ('sheet', 'GR_YEAR.choose()'), ('game', 'GR_PLAY.wheel()'), ('new', "GR_BOXES.newThing('vaxthus')")):
        await p.when('GR_DOM.settled()')
        await p.ev(f'{how}, 1')
        await p.when(is_open(box), f'{at}: {box}')
        c.ok(f'{at}, {box}: it fits', await p.js(FITS % json.dumps('dialog[open]')), [])
        c.ok(f'{at}, {box}: nothing goes out at the side', await sideways(p), [])
        c.ok(f'{at}, {box}: no words are cut', await p.js(CUT), [])
        # What it was opened for is there to be pressed as it opens, however much there is to read above it.
        c.ok(f'{at}, {box}: its button is in sight', await p.js("(e => { if (!e) return true; const r = e.getBoundingClientRect(), on = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return e.contains(on) && Math.round(r.bottom) <= Math.round(e.closest('dialog').getBoundingClientRect().bottom); })(document.querySelector('dialog[open] .gr-dialog-foot button:last-child'))"))
        await p.ev(f"document.getElementById('gr-{box}').close(), 1")
    await p.when('GR_DOM.settled()')
    await p.ev("(GR_PLAY.wheel(), document.querySelector('.gr-wheel').click(), 1)")
    await p.when(there('.gr-wheel-name'), 'the wheel stops')
    c.ok(f'{at}, the wheel: what it says is beside it or under it, not over it', await p.ev(f"{OVER}(document.querySelector('.gr-wheel').getBoundingClientRect(), document.querySelector('.gr-wheel-name').getBoundingClientRect())"), False)
    c.ok(f'{at}, the wheel: no words are cut', await p.js(CUT), [])
    await p.ev("document.getElementById('gr-game').close(), 1")
    await p.when('GR_DOM.settled()')
    await p.ev('GR_PLAY.guess(), 1')
    await p.when("document.querySelectorAll('.gr-options button').length === 4")
    c.ok(f'{at}, a question: every answer can be reached', await p.js("[...document.querySelectorAll('.gr-options button')].filter(b => { b.scrollIntoView({ block: 'nearest' }); const r = b.getBoundingClientRect(); return !b.contains(document.elementFromPoint(r.left + r.width / 2, r.bottom - 6)); }).length"), 0)
    c.ok(f'{at}, an answer: there is room for every name', await p.js("(b => { const was = b.firstChild.data, bad = GR_VEG.VEG.filter(v => { b.firstChild.data = v.shown; return b.scrollWidth > b.clientWidth || b.scrollHeight > b.clientHeight; }).map(v => v.name); b.firstChild.data = was; return bad; })(document.querySelector('.gr-options button'))"), [])
    await p.ev("document.querySelector('.gr-options button').click(), 1")
    await p.when(there('.gr-options.is-told'))
    c.ok(f'{at}, an answer: nothing goes out at the side', await sideways(p), [])
    c.ok(f'{at}, an answer: no words are cut', await p.js(CUT), [])
    await p.ev("document.getElementById('gr-game').close(), 1")
    if SHOTS_TOO:
        await p.shot(f'size-{w}x{h}.png')
    # Where nothing can be kept a line says so for as long as that is so: there has to be room for the rest.
    await p.ev("(Storage.prototype.setItem = () => { throw new DOMException('no', 'QuotaExceededError'); }, 1)")
    await p.veg('spenat', '.gr-shelf')
    await p.when(there('#gr-refused'))
    for name in ('Veckan', 'Landet'):
        await tab(p, name)
        c.ok(f'{at}, nothing is kept, {name}: nothing goes out at the side', await sideways(p), [])
        c.ok(f'{at}, nothing is kept, {name}: no words are cut', await p.js(CUT), [])
        c.ok(f'{at}, nothing is kept, {name}: the page bar is by itself', await head(p), [])
    c.ok(f'{at}, nothing is kept: what is said of it and the tabs are there whole', await p.js(FITS % json.dumps('#gr-refused, #gr-refused button, .gr-tabs button')), [])
    c.ok(f'{at}, nothing is kept: the page has the most of the window still', await p.ev("document.getElementById('gr-content').clientHeight / innerHeight"), lambda part: part > .45)
    if SHOTS_TOO:
        await p.shot(f'size-{w}x{h}-refused.png')


SHOTS_TOO = bool(driver.SHOTS)


async def enlarged(c):
    """A phone's page that somebody has made half as large again is no wider than this."""
    p = await c.page(260, 443)
    await p.load(family('Mamma', 'Pappa', 'Elsa', 'Maximilian', days=eaten(f'{TODAY}: m1 fankal gurka tomat; m2 fankal | {YESTERDAY}: m1 gurka kiwi blabar mandel')))
    for name in ('Veckan', 'Fröpåsar', 'Lek', 'Landet'):
        await tab(p, name)
        c.ok(f'260 wide, {name}: nothing goes out at the side', await sideways(p), [])
    await p.ev("(GR.app.change(() => { GR.app.all.here = ['m3']; }), 1)")
    await p.when(there('.gr-everyone'))
    c.ok('260 wide: what lies in the sky lies side by side', await p.js(f"(l => l.every((a, i) => a.right <= innerWidth && l.every((b, k) => k <= i || !{OVER}(a, b))))(['.gr-day', '.gr-everyone', '.gr-next'].map(s => document.querySelector(s)).filter(e => e.getClientRects().length).map(e => e.getBoundingClientRect()))"))
    await p.ev("(GR_PACKETS.packet('fankal'), 1)")
    await p.when(is_open('packet'))
    c.ok('260 wide, a packet: nothing goes out at the side', await sideways(p), [])
    lines = "(e => { const r = document.createRange(); r.selectNodeContents(e); return new Set([...r.getClientRects()].map(x => Math.round(x.top))).size; })"
    c.ok('260 wide, a packet: who thinks what of it is to be read', await p.js(f"[...document.querySelectorAll('.gr-tasterow:not(.is-head)')].map(r => [{lines}(r.querySelector('b')), r.querySelectorAll('button').length, r.scrollWidth <= r.clientWidth + 1])"), [[1, 3, True]] * 4)


@part
async def phones(c):
    await asyncio.gather(enlarged(c), *[one_size(c, *s) for s in SIZES[:5]])


@part
async def lying(c):
    """A phone on its side, a tablet, a computer."""
    async def whole_garden(w, h, n):
        p = await c.page(w, h)
        await p.load(family(*SIX[:n], days=eaten(f'{TODAY}: m1 gurka tomat')))
        c.ok(f'{w}×{h}, {n} of them: the garden is in sight from the sky to the last name', await p.js("((sky, names) => [sky.top >= 0, names.every(b => b.bottom <= document.querySelector('.gr-tabs').getBoundingClientRect().top)])(document.querySelector('.gr-sky').getBoundingClientRect(), [...document.querySelectorAll('.gr-plank')].map(e => e.getBoundingClientRect()))"), [True, True])
    # (Without a finger so low a window is one of a computer's, with the site's own header.)
    phones = [] if c.browser.kind in ('WebKit', 'Firefox') else [(844, 340, 4), (844, 262, 4), (667, 325, 6), (740, 360, 5), (932, 430, 1), (812, 375, 2)]
    await asyncio.gather(*[one_size(c, *s) for s in SIZES[5:]], *[whole_garden(*s) for s in phones])
    if phones:
        # Turned on its side, and then the browser puts a row of tabs over the page: the beds are narrower, and the names on them smaller.
        p = await c.page(844, 340)
        await p.load(family('Mamma', 'Pappa', 'Elsa', 'Nils'))
        await p.size(844, 262)
        await p.when("innerHeight === 262")
        await c.soon(p, 'no name is cut off when the window has only become lower', "[...document.querySelectorAll('.gr-plank b')].filter(e => { const r = document.createRange(); r.selectNodeContents(e); return r.getBoundingClientRect().width > e.getBoundingClientRect().width + .5; }).map(e => e.textContent)", [])


# Safari offers the people in the address book under a field whose id, label or example holds one of these words, autocomplete or not.
LURE = "[...document.querySelectorAll('input:not([type=file]):not([type=checkbox]):not([type=radio]), textarea')].filter(e => /namn|name|nummer|number|telefon|phone|adress|address|mail/i.test([e.id, e.name, e.placeholder, e.getAttribute('aria-label'), ...[...e.labels || []].map(l => l.textContent)].join(' '))).map(e => e.id)"
TWICE = "(ids => ids.filter((id, i) => ids.indexOf(id) !== i))([...document.querySelectorAll('[id]')].map(e => e.id))"
SMALL = "[...document.querySelectorAll('#gr button, dialog[open] button, .gr-given button, .gr-who button')].filter(e => e.getClientRects().length && e.tabIndex >= 0).map(e => [e.textContent.trim().slice(0, 20) || e.getAttribute('aria-label'), ...(r => [Math.round(r.width), Math.round(r.height)])((e.closest('label') || e).getBoundingClientRect())]).filter(q => q[1] < 38 || q[2] < 38)"
CONTRAST = """(() => {
  const rgb = t => (t.match(/[\\d.]+/g) || []).map(Number), lum = c => { const f = c.slice(0, 3).map(v => { v /= 255; return v <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4; }); return .2126 * f[0] + .7152 * f[1] + .0722 * f[2]; };
  const over = (a, b) => { const k = a[3] === undefined ? 1 : a[3]; return a.slice(0, 3).map((v, i) => v * k + b[i] * (1 - k)); };
  const ground = e => { const list = []; for (let n = e; n; n = n.parentElement) { const s = getComputedStyle(n), c = rgb(s.backgroundColor); if (s.backgroundImage !== 'none') return null; if (c.length && c[3] !== 0) { list.push(c); if (c[3] === undefined || c[3] === 1) break; } } return list.reverse().reduce((b, c) => over(c, b), [255, 255, 255]); };
  const bad = [];
  for (const e of document.querySelectorAll('#gr *, dialog[open] *, .gr-given *, .gr-who *, .gr-toast *')) {
    if (!e.getClientRects().length || ![...e.childNodes].some(n => n.nodeType === 3 && n.textContent.trim()) || e.closest('svg, [disabled], .gr-unseen, [aria-hidden=true], .is-out')) continue;
    const s = getComputedStyle(e), g = ground(e); if (!g) continue;
    const c = over(rgb(s.color), g), a = lum(c), b = lum(g), r = (Math.max(a, b) + .05) / (Math.min(a, b) + .05), big = parseFloat(s.fontSize) >= 24 || (parseFloat(s.fontSize) >= 18.6 && +s.fontWeight >= 700);
    if (r < (big ? 3 : 4.5)) bad.push(e.textContent.trim().slice(0, 24) + ' ' + r.toFixed(2));
  }
  return [...new Set(bad)];
})()"""


async def readable(c, dark):
    tone = 'dark' if dark else 'light'
    p = await c.page()
    await p.dark(dark)
    await p.load()
    c.ok(f'{tone}: the first page can be read', await p.js(CONTRAST), [])
    if not dark:
        c.ok('the first page: Safari offers no contacts', [await p.count('#gr-hello input[type=text]'), await p.js(LURE)], [2, []])
        c.ok('the first page: everything has a name', await p.js(NAMELESS), [])
        c.ok('the first page: nothing is too small for a finger', await p.js(SMALL), [])
    await p.load({**BIG, 'wish': ['fankal'], 'taste': {'m1': {'gurka': 1}}, 'cards': {WEEK: CARD}})
    c.ok(f'the theme is {tone}', await p.ev('document.documentElement.dataset.theme'), tone)

    async def look(at):
        c.ok(f'{tone}, {at}: everything can be read', await p.js(CONTRAST), [])
        if not dark:
            c.ok(f'{at}: everything has a name', await p.js(NAMELESS), [])
            c.ok(f'{at}: nothing is too small for a finger', await p.js(SMALL), [])
            c.ok(f'{at}: no id twice', await p.js(TWICE), [])
            c.ok(f'{at}: Safari offers no contacts', await p.js(LURE), [])
    for name in ('Veckan', 'Fröpåsar', 'Lek', 'Landet'):
        await tab(p, name)
        await look(name)
        for view in ('Månad', 'År', 'Vecka') if name == 'Veckan' else ():
            await p.press(view, '.gr-views button')
            await p.when(f"document.querySelector('.gr-views [aria-checked=true]').textContent === '{view}'")
            await look(view)
    await p.click('.gr-bed', 1)
    await p.veg('spenat', '.gr-shelf')
    await p.when(there('#gr-given'))
    await look('with a strip')
    await p.type('#gr-find', 'Elsa åt morot, bönor, potatis och tacos')
    await p.when(there('.gr-preview'))
    await look('what was read')
    await p.click('.gr-clear')
    for box, how in (('settings', "document.querySelector('[data-on-click=\"gr:settings\"]').click()"), ('help', "document.querySelector('[data-on-click=\"gr:help\"]').click()"), ('animals', "(GR_BOXES.settings(), document.querySelector('#gr-settings .gr-member-animal').click())"), ('packet', "GR_PACKETS.packet('gurka')"), ('sheet', "document.querySelector('.gr-tile-add').click()"), ('sheet', 'GR_PAPER.choose()'), ('sheet', 'GR_YEAR.choose()'), ('new', "GR_BOXES.newThing('tomte')"), ('game', 'GR_PLAY.guess()')):
        await p.when('GR_DOM.settled()')
        await p.ev(f'{how}, 1')
        await p.when(is_open(box))
        if box == 'game':
            await p.when("document.querySelectorAll('.gr-options button').length === 4")
        await look(box)
        await p.ev("document.querySelectorAll('dialog[open]').forEach(d => d.close()), 1")


@part
async def light(c):
    await readable(c, False)


@part
async def dark(c):
    await readable(c, True)


@part
async def keys(c):
    """Without a pointer."""
    p = await c.page(1180, 760, touch=False)
    await p.load(family('Mamma', 'Elsa'))
    await p.ev("document.getElementById('gr-tab-today').focus(), 1")
    for want in ('week', 'packets', 'play', 'today'):
        await p.key('ArrowRight')
        await c.soon(p, f'an arrow goes to {want}', "[GR.inspect().tab, document.activeElement.id]", [want, 'gr-tab-' + want])
    await p.ev("document.querySelector('.gr-bed[data-who=m2]').focus(), 1")
    await p.key(' ')
    await c.soon(p, 'the space bar ticks a bed', 'GR.inspect().all.here', ['m2'])
    await p.ev("document.querySelector('.gr-usual [data-veg=gurka]').focus(), 1")
    await p.key('Enter')
    await c.soon(p, 'Enter gives', ate('m1', 'm2'), [[], ['gurka']])
    await p.key('Enter')
    await c.soon(p, 'and takes back at once: a key is always meant', ate('m2'), [[]])
    c.ok('the focus stays where it was', await p.ev('document.activeElement.dataset.veg'), 'gurka')
    await p.key('Enter')
    await p.when(there('#gr-given'))
    await p.ev("document.querySelector('.gr-given-undo').focus(), 1")
    await p.key('Enter')
    await c.soon(p, 'Ångra by a key', ate('m2'), [[]])
    await p.ev("document.querySelector('[data-on-click=\"gr:settings\"]').focus(), 1")
    await p.key('Enter')
    await p.when(is_open('settings'))
    c.ok('a box gives its first button the focus, and it is seen', await p.js("(e => [e.dataset.onClick, e.matches(':focus-visible')])(document.activeElement)"), ['gr:close', True])
    await p.ev("document.querySelector('[aria-label=\"Ta bort Elsa\"]').focus(), 1")
    await p.key('Enter')
    await p.when(is_open('ask'))
    c.ok('where something would be lost, the keys begin at the way out', await p.ev('document.activeElement.textContent'), 'Avbryt')
    await p.key('Enter')
    await p.when(f'!{is_open("ask")}')
    c.ok('and nobody is gone', await p.all('all.family.length'), 2)
    await shut(p, 'settings')
    c.ok('and gives it back', await p.ev("document.activeElement.dataset.onClick"), 'gr:settings')
    await tab(p, 'Fröpåsar')
    await p.ev("document.querySelector('[data-pack=tomat]').focus(), 1")
    await p.key('Enter')
    await p.when(is_open('packet'))
    await shut(p, 'packet')
    c.ok('so does a packet', await p.ev('document.activeElement.dataset.pack'), 'tomat')
    order = "[...document.querySelectorAll('#gr button, #gr input')].filter(e => e.tabIndex > 0).length"
    c.ok('nothing jumps the queue', await p.ev(order), 0)


# Where the keys are: the place in the page, and the button.
ON = "(e => [(e.closest('[id]') || {}).id, (e.getAttribute('aria-label') || e.textContent).replace(/\\u00AD/g, '').trim()])(document.activeElement)"


@part
async def focus(c):
    """Where the keys go on from when what was pressed has gone, or has been drawn anew."""
    p = await c.page(1180, 760, touch=False)
    await p.load(family('Mamma', 'Elsa', 'Nils', days=eaten('2026-12-16: m1 gurka | 2026-12-23: m1 morot')))

    async def then(what, want, sel=None, key='Enter'):
        """A key on one of them, or on the one that has it, and what has it afterwards."""
        if sel:
            await p.when(f"(e => !!e && e.getClientRects().length > 0 && !e.disabled && (e.focus(), document.activeElement === e))(document.querySelector({json.dumps(sel)}))", sel)
        await p.key(key)
        if callable(want):
            await p.when('GR_DOM.settled()')
            c.ok(what, await p.js(ON), want)
        else:
            await c.soon(p, what, ON, want)

    await then('a tile', ['gr-add', 'Gurka: alla har ätit'], '.gr-usual [data-veg=gurka]')
    await then('a head in the strip', ['gr-given', 'Elsa'], '#gr-given [data-who=m2]')
    await then('Ångra: the strip is gone, and the tile is there', ['gr-add', 'Gurka'], '.gr-given-undo')
    await p.type('#gr-find', 'Elsa åt majs och tomat')
    await p.when(there('#gr-read-go'))
    await p.key('Enter')
    await c.soon(p, 'at a computer the next sentence can follow', "[document.activeElement.id, document.activeElement.value]", ['gr-find', ''])
    await then('a sentence is undone: the field', ['gr-find', 'Sök en sort, eller skriv en hel mening'], '.gr-given-undo')
    await p.drawer('gront')
    await then('one of their own: its name', ['gr-own-field', ''], '.gr-tile-add')
    await p.call('Input.insertText', {'text': 'Okra'})
    await then('made and noted: its tile, which is new there', ['gr-shelf', 'Okra: alla har ätit'])
    await then('a tile once more', ['gr-shelf', 'Okra'], '.gr-shelf .gr-tile[aria-label^=Okra]')
    await then('and once more', ['gr-shelf', 'Okra: alla har ätit'])
    await then('its packet, from the strip', lambda on: on[0] == 'gr-packet-body', '.gr-given-text')
    await p.ev('__late()')
    await p.when("document.getElementById('gr-given').hidden", 'the strip goes while the packet is read')
    await shut(p, 'packet')
    await c.soon(p, 'then to the tile', ON, ['gr-shelf', 'Okra: alla har ätit'])
    await then('which is taken back', ['gr-shelf', 'Okra'])
    await p.ev("document.querySelector('.gr-shelf [data-veg=blomkal]').scrollIntoView({ block: 'center' })")
    await p.when(there('#gr-who'))
    await then('a head in the bar', ['gr-who', 'Elsa'], '#gr-who [data-who=m2]')
    c.ok('it has been pressed', await p.all('all.here'), ['m2'])
    await then('Alla in the bar', ['gr-who', 'Alla'], '#gr-who .gr-who-all')
    await p.ev("document.getElementById('gr-content').scrollTop = 0, 1")
    await p.when("document.getElementById('gr-who').hidden")
    await then('a bed', ['gr-scene', 'Elsa, 0 av 5 sorter'], '.gr-bed[data-who=m2]', ' ')
    await then('Välj alla goes away: the first bed', ['gr-scene', 'Mamma, 0 av 5 sorter'], '.gr-everyone')
    await then('the day before', ['gr-scene', 'Dagen innan'], '[aria-label="Dagen innan"]')
    await then('back to today, where there is no day after', ['gr-scene', 'Dagen innan'], '[aria-label="Dagen efter"]')
    await tab(p, 'Veckan')
    await then('the first week there is: only the way back', ['gr-week', 'Veckan efter'], '[aria-label="Veckan innan"]')
    await then('and here only the other', ['gr-week', 'Veckan innan'])
    await then('a day in the chart: its tab', ['gr-tab-today', 'Landet'], '.gr-col:nth-child(3)')
    c.ok('it went there', await p.all('day'), '2026-12-23')
    await today(p)
    await tab(p, 'Fröpåsar')
    for sel, name in (('[data-view=good]', 'Gott'), ('[data-view=all]', 'Alla'), ('[data-k=who-m2]', 'Elsa'), ('[data-k=who-null]', 'Hela familjen')):
        await then(f'{name} over the packets', ['gr-packets', name], sel)
    await then('a packet that is opened', lambda on: on[0] == 'gr-packet-body', '[data-pack=tomat]')
    await then('noted from it: the packet again', ['gr-packets', 'Tomat: frö, 1 dag'], '#gr-packet .gr-btn-go')
    await tab(p, 'Lek')
    await then('the wheel is opened', ['gr-game-body', 'Snurra'], '.is-wheel .gr-btn-go')
    await p.ev('__hold()')
    await then('while it turns', ['gr-game-body', 'Snurra'])
    c.ok('it does turn, and says that it does', await p.ev("document.activeElement.getAttribute('aria-disabled')"), 'true')
    await p.ev('__go()')
    await p.when(there('.gr-wheel-name'), 'the wheel stops')
    c.ok('and when it has stopped', await p.js(ON), ['gr-game-body', 'Snurra igen'])
    await then('the wish', ['gr-game-body', 'På listan'], '#gr-game .gr-row .gr-btn')
    await shut(p, 'game')
    await c.soon(p, 'the box shut: where it was opened', ON, ['gr-play', 'Snurra'])
    await p.ev("document.querySelector('.is-guess .gr-btn-go').focus(), 1")
    await p.key('Enter')
    first = "document.activeElement === document.querySelector('.gr-options:not(.is-told) button')"
    for n in range(6):
        await p.when("document.querySelectorAll('.gr-options:not(.is-told) button').length === 4")
        if n:
            c.ok(f'question {n + 1}: the first answer', await p.ev(first))
        await then(f'answer {n + 1}: the way on', ['gr-game-body', 'Hur gick det?' if n == 5 else 'Nästa'], '.gr-options button')
        await p.key('Enter')
    await c.soon(p, 'at the end: once more', ON, ['gr-game-body', 'Spela igen'])
    await p.key('Enter')
    await p.when("document.querySelectorAll('.gr-options:not(.is-told) button').length === 4")
    c.ok('and then the first answer', await p.ev(first))
    await shut(p, 'game')
    await p.ev("document.querySelector('[data-on-click=\"gr:settings\"]').focus(), 1")
    await p.key('Enter')
    await p.when(is_open('settings'))
    await then('the animals', lambda on: on[0] == 'gr-animals', '[data-k=animal-m2]')
    await then('one of them is chosen: whose it is', ['gr-settings-body', 'Elsa: Katt. Byt djur'], '.gr-animal:nth-child(6)')
    await then('one more in the family', ['gr-new-who', ''], '[data-k=another]')
    await p.call('Input.insertText', {'text': 'Mormor'})
    await then('and yet another can be', ['gr-settings-body', 'En till i familjen'])
    await then('somebody is to go: the way out first', ['gr-ask-foot', 'Avbryt'], '[aria-label="Ta bort Nils"]')
    await then('gone: whoever stands there now', lambda on: on[0] == 'gr-settings-body' and on[1].startswith('Mormor: '), '#gr-ask .gr-btn-harm')

    # Enter in a field says that it is written: whoever has a keyboard stays there.
    here = '[document.activeElement.id, document.activeElement.value]'
    await p.type('#gr-set-m2', 'Elsa M')
    await p.key('Enter')
    await c.soon(p, 'a name is written: kept, and the keys are in it still', f"[...{here}, GR.inspect().all.family[1].name]", ['gr-set-m2', 'Elsa M', 'Elsa M'])
    await shut(p, 'settings')
    await tab(p, 'Landet')
    await p.click('[data-k="dish-tacos"]')
    await p.type('#gr-sheet-more', 'zzz')
    await c.soon(p, 'something more in a dish, that is no sort: that is said', "document.querySelector('#gr-sheet .gr-row[aria-live]').textContent", 'Ingen sort heter ”zzz”.')
    await p.key('Enter')
    await p.when('GR_DOM.settled()')
    c.ok('and the keys are there still', await p.js(here), ['gr-sheet-more', 'zzz'])
    await p.type('#gr-sheet-more', 'gurka')
    await p.key('Enter')
    await c.soon(p, 'one that is: it is in the dish, and the next can be written', f"[...{here}, document.querySelector('#gr-sheet [data-veg=gurka]').getAttribute('aria-pressed')]", ['gr-sheet-more', '', 'true'])
    await shut(p, 'sheet')
    q = await c.page(1180, 760, touch=False)
    await q.load()
    await q.type('#gr-who-0', 'Mamma')
    await q.key('Enter')
    await c.soon(q, 'on the first page: the next name', here, ['gr-who-1', ''])
    await q.key('Enter')
    await c.soon(q, 'and when there are no more of them: the button that begins', ON, ['gr-hello-go', 'Börja odla'])

    # Whatever has the focus is seen: clear of the bar of heads, and of the tabs at a phone's foot.
    q = await c.page(390, 664, touch=False)
    await q.load(BIG)
    await q.drawer('gront')
    await q.ev("document.querySelector('.gr-shelf .gr-groups').lastElementChild.scrollIntoView({ block: 'end' })")
    await q.when(there('#gr-who'))
    # (One tile in each row; Safari goes there a moment later.)
    await q.ev("""(async () => {
      const who = document.getElementById('gr-who').getBoundingClientRect(), tabs = document.querySelector('.gr-tabs').getBoundingClientRect(), bad = [], rows = [...document.querySelectorAll('.gr-shelf .gr-tile')].slice(8).filter((t, i, l) => !i || t.offsetTop !== l[i - 1].offsetTop);
      const seen = t => { const r = t.getBoundingClientRect(); return r.top >= who.bottom && r.bottom <= tabs.top; };
      for (const t of [...rows].reverse().concat(rows)) { t.focus(); for (let n = 0; n < 30 && !seen(t); n++) await new Promise(requestAnimationFrame); if (!seen(t)) bad.push([t.dataset.veg, Math.round(t.getBoundingClientRect().top)]); }
      window.__rows = [rows.length > 15, who.height > 30, bad];
    })(), 1""")
    await q.when('window.__rows')
    c.ok('through all the tiles, backwards and on: none is behind the bar', await q.js('__rows'), [True, True, []])


@part
async def nowhere(c):
    """The keys are never left nowhere, nor on what is out of sight: after a box that came by itself, an undoing, a question, a name that is there already, and where one whole page gives way to another."""
    on = "(e => e === document.body ? null : [e.id || e.classList[0], (e.getAttribute('aria-label') || e.textContent).replace(/\\u00AD/g, '').trim()])(document.activeElement)"
    seen = "(([top, foot], r) => r.height > 0 && r.top >= top - 1 && r.bottom <= foot + 1)(GR_BARS.sight(), document.activeElement.getBoundingClientRect())"

    async def press(p, sel, key='Enter', text=''):
        await p.when(f"(e => !!e && (e.focus({{ preventScroll: true }}), document.activeElement === e))([...document.querySelectorAll({json.dumps(sel)})].find(e => e.getClientRects().length > 0 && !e.disabled && e.textContent.includes({json.dumps(text)})))", f'{sel} {text}')
        await p.key(key)

    async def goes(p, what, *want):
        await c.soon(p, what, f'[{on}, {seen}]', [list(want), True])

    # Before anybody has been anywhere on the page.
    q = await c.page(1180, 700, touch=False)
    await q.load(family('Mamma', 'Elsa', days=eaten('2026-12-23: m1 morot tomat gurka majs blomkal'), seen=['valj', 'sak']))
    await q.when(is_open('new'), 'something new in the garden')
    await shut(q, 'new')
    await goes(q, 'the box about something new is shut: the tab that is open', 'gr-tab-today', 'Landet')

    p = await c.page(1180, 700, touch=False)
    await p.load(family('Mamma', 'Elsa', 'Nils', days=eaten('2026-12-16: m1 gurka | 2026-12-23: m1 morot tomat majs'), seen=['valj', 'sak'], cards={WEEK: CARD}))
    await p.drawer('gront')
    far = '.gr-shelf .gr-tile[data-veg=sparris]'
    await press(p, far)
    await goes(p, 'a tile far down', 'gr-tile', 'Sparris: alla har ätit')
    await p.when(f"document.getElementById('gr-content').scrollTop > 1000 && {there('.gr-given-undo')}")
    await p.ev("document.getElementById('gr-content').scrollTo({ top: 0 }), 1")
    await p.when(f'!{seen}', 'it is out of sight')
    await press(p, '.gr-given-undo')
    await goes(p, 'undone from somewhere else on the page: the tile, and the page goes there', 'gr-tile', 'Sparris')
    await press(p, far)
    await gone(p)
    await p.when(is_open('new'), 'something new here too')
    await p.key('Enter')
    await goes(p, 'Titta i landet: the garden, and not the tile far down', 'gr-day-name', 'I dag, fredag 25 december. Välj en annan dag')

    # The same vegetable lies among the usual ones, high up on the page, and in the words about the rainbow.
    await press(p, '.gr-tip .gr-chip')
    await p.when(is_open('packet'))
    name = await p.text('#gr-packet h2')
    c.ok('there is a tile of the same name', await p.ev(f"[...document.querySelectorAll('.gr-usual .gr-tile')].some(t => t.getAttribute('aria-label') === {json.dumps(name)})"))
    await press(p, '#gr-packet .gr-wish')
    await p.when("GR.inspect().all.wish.length === 1", 'it is on the list')
    await shut(p, 'packet')
    await goes(p, 'the packet is shut: the words that it was opened from', 'gr-chip', name)

    # Undone where there is no tile.
    await tab(p, 'Fröpåsar')
    await press(p, '[data-pack=purjolok]')
    await press(p, '#gr-packet .gr-btn-go')
    await press(p, '.gr-given-undo')
    await goes(p, 'undone among the packets: its packet', 'gr-pack', 'Purjolök: inte smakat än')
    await tab(p, 'Lek')
    await press(p, '.gr-square[data-at="8"]')
    await press(p, '#gr-packet .gr-btn-go')
    await press(p, '.gr-given-undo')
    await goes(p, 'and on a tab without them: the tab', 'gr-tab-play', 'Lek')

    # What is there already has a name of its own.
    await tab(p, 'Landet')
    await p.type('#gr-find', 'zzz')
    await press(p, '#gr-today .gr-found .gr-btn')
    await p.when("document.activeElement.id === 'gr-own-field'")
    await p.type('#gr-own-field', 'Gurka')
    await p.key('Enter')
    await p.when("__said.toasts.includes('Gurka finns redan.')")
    await goes(p, 'a sort of their own that is there already: the field', 'gr-find', 'Sök en sort, eller skriv en hel mening')

    # What has only been drawn anew does not move the page: somebody may be reading at another place.
    await press(p, '.gr-got[data-got=sparris]', 'ArrowRight')
    await p.ev("(window.__had = document.activeElement, document.getElementById('gr-content').scrollTo({ top: 0 }), 1)")
    await p.when(f'!{seen}', 'what was eaten is out of sight')
    await p.ev(f"(GR.app.change(() => GR_STORE.put(GR.app.all, '{TODAY}', 'm2', 'gurka')), 1)")
    await p.when('document.activeElement !== __had', 'it is drawn anew')
    await p.still()
    c.ok('something is noted elsewhere: the keys are where they were, and the page as well', await p.js(f"[{on}, {seen}, document.getElementById('gr-content').scrollTop]"), [['gr-got', 'Sparris: Mamma, Elsa och Nils. Ändra'], False, 0])

    # A question that a sentence brings, in a low window.
    r = await c.page(1180, 460, touch=False)
    await r.load(family('Mamma', 'Elsa', 'Nils'))
    await r.type('#gr-find', 'Zlatan åt gurka')
    await r.when(there('.gr-unknown button'))
    await r.key('Enter')
    await goes(r, 'who is that? The first answer, and the page goes there', 'gr-chip', 'Mamma')

    # A phone's own keyboard is no such keys: with it Enter leaves no ring behind, on a tab that nobody has pressed.
    f = await c.page()
    await f.load(family('Mamma', 'Elsa'))
    if await thumb(f):
        await f.type('#gr-find', 'zzz')
        await f.press('Lägg till ”zzz”')
        await f.type('#gr-own-field', 'Gurka')
        await f.key('Enter')
        await f.when("__said.toasts.includes('Gurka finns redan.')")
        await beside(f)
        c.ok('on a phone nothing has the focus when the box is shut', await f.js(on), None)
        # A tablet may have real ones. There the strip goes by itself though they are in it.
        g = await c.page(820, 1100)
        await g.load(family('Mamma', 'Elsa', cards={WEEK: CARD}))
        await tab(g, 'Lek')
        await press(g, '.gr-square[data-at="8"]')
        await press(g, '#gr-packet .gr-btn-go')
        await press(g, '.gr-given-undo', 'ArrowRight')
        await g.when("document.getElementById('gr-given').hidden || (__late(), false)", 'the strip goes')
        await c.soon(g, 'on a tablet with real keys, when the strip has gone: the tab', on, ['gr-tab-play', 'Lek'])

    # From one whole page to another: what was pressed has gone with the page that it was on.
    s = await c.page(1180, 760, touch=False)
    await s.load()
    keeps, tab_, top = await places(c, s), ('gr-tab-today', 'Landet'), ('gr-btn', 'Titta på ett exempel')
    await press(s, '.gr-hello-look .gr-btn')
    await goes(s, 'the example: the tab that is open', *tab_)
    await press(s, '[data-on-click="gr:own"]')
    await goes(s, 'and on to a garden of their own: the first name', 'gr-who-0', 'Vem är den första?')
    await s.call('Input.insertText', {'text': 'Mamma'})
    await press(s, '#gr-hello-go')
    await goes(s, 'it begins: the tab', *tab_)

    async def begin_anew():
        await press(s, '[data-on-click="gr:settings"]')
        await press(s, '#gr-settings .gr-btn', text='Börja om')
        await press(s, '#gr-ask .gr-btn-harm')
        await s.when(there('#gr-hello'))

    await begin_anew()
    await goes(s, 'all of it has gone: the first thing on the first page', *top)
    await press(s, '.gr-toast-act')
    await goes(s, 'Ångra: the tab', *tab_)
    if keeps:
        # The browser takes its time with the copies: what they were asked for goes when it answers. (On the prototype, as everywhere
        # here: Safari's engine forgets what is hung on `caches` itself when it clears up its memory.)
        hold = "(() => { const free = new Promise(r => { window.__free = r; }), of = CacheStorage.prototype; for (const what of ['open', 'delete']) { const real = of[what]; of[what] = function (...a) { return free.then(() => real.apply(this, a)); }; } return 1; })()"
        await begin_anew()
        await press(s, '#gr-hello-kept .gr-btn', text='Fler kopior')
        await press(s, '#gr-sheet .gr-copy')
        await s.when(there('#gr-sheet .gr-btn-go'))
        await s.ev(hold)
        await press(s, '#gr-sheet .gr-btn', text='Alla kopior')
        await beside(s)
        c.ok('nothing has come yet', await s.js(on), ['gr-btn', 'Alla kopior'])
        await s.ev('__free(), 1')
        await c.soon(s, 'all the copies, in the same box: the first thing in it', on, ['gr-iconbtn', 'Stäng'])
        await s.ev(hold)
        await press(s, '#gr-sheet .gr-btn', text='Ta bort kopiorna')
        await press(s, '#gr-ask .gr-btn-harm')
        await s.when(f"!{is_open('ask')}")
        await beside(s)
        c.ok('they are there still', await s.js(on), ['gr-btn', 'Fler kopior'])
        await s.ev('__free(), 1')
        await goes(s, 'the copies have gone, and the box that led to them: the first thing on the first page', *top)
        await press(s, '.gr-hello-go .gr-btn', 'ArrowRight', 'Läs in en sparad fil')
        await s.ev(GIVE % json.dumps(json.dumps({'kind': 'gronsakslandet', **family('Elsa', days=eaten(f'{YESTERDAY}: m1 gurka'))})))
        await goes(s, 'a file has been read: the tab', *tab_)

    t = await c.page(1180, 760, touch=False)
    await t.load(family('Mamma', 'Elsa', days=eaten(' | '.join(f'2026-12-{d:02}: m1 gurka' for d in range(5, 25)))))
    await press(t, '#gr-remind .gr-btn', text='Inte nu')
    await goes(t, 'the word about a file has gone: the tab', *tab_)


@part
async def told(c):
    """What is said to whoever does not see the page change."""
    p = await c.page()
    await p.load(family('Mamma', 'Elsa', 'Nils', days=eaten('2026-12-16: m1 gurka')))
    said = "document.getElementById('gr-say').textContent"
    await p.veg('gurka')
    await c.soon(p, 'what a press did', said, 'Gurka till alla')
    for who, want in (('m2', 'Gurka till Mamma och Nils'), ('m1', 'Gurka till Nils'), ('m3', 'Gurka borttaget'), ('m2', 'Gurka till Elsa')):
        await p.click(f'.gr-given-who [data-who="{who}"]')
        await c.soon(p, 'who has it after a press on a head', said, want)
    await p.click('.gr-given-undo')
    await c.soon(p, 'and when it is undone', said, 'Ångrat')
    await p.click('.gr-bed[data-who="m2"]')
    await c.soon(p, 'whom the next is for', said, 'Nästa tryck gäller Elsa')
    await p.press('Välj alla')
    await c.soon(p, 'or that it is for all', said, 'Nästa tryck gäller alla')
    for want in ('I går, torsdag 24 december', 'I förrgår, onsdag 23 december', 'tisdag 22 december'):
        await p.click('[aria-label="Dagen innan"]')
        await c.soon(p, 'the day', said, want)
        await beside(p, 900)
    await today(p)
    await c.soon(p, 'and today', said, 'I dag, fredag 25 december')
    # What is found is told when the writing pauses, and not for every letter.
    await p.ev("(new MutationObserver(() => { window.__told = performance.now(); }).observe(document.getElementById('gr-say'), { childList: true }), document.getElementById('gr-find').addEventListener('input', () => { window.__wrote = performance.now(); }), 1)")
    await p.type('#gr-find', 'gurk')
    await p.when(f"/^\\d+ träff(ar)?: gurka\\b/.test({said})", 'how many there are, and which first')
    c.ok('not while one writes', await p.ev('__told - __wrote'), lambda ms: ms > 600)
    await p.type('#gr-find', 'xylofon')
    await c.soon(p, 'or that there are none', said, 'Inga träffar')
    await p.type('#gr-find', 'Elsa åt morot och potatis, alla åt gurka och tacos, pappa åt majs')
    await p.when(f"{said}.startsWith('Morot till Elsa. Gurka till alla. ')", 'what was read')
    c.has('with what there is to ask', await p.ev(said), 'Tacos: vad var det i?', 'Vem är ”pappa”?', 'Potatis')
    await p.click('.gr-clear')
    await tab(p, 'Veckan')
    await p.click('[aria-label="Veckan innan"]')
    await c.soon(p, 'another week, and what it has', said, 'Vecka 51, 14–20 december: 1 sort')
    # A line that comes while a box is open lies on top of it; what is behind a box is neither seen nor heard.
    await p.click('[data-on-click="gr:settings"]')
    # (It goes by itself after a while: the clock stands still when it has come.)
    await p.ev("(t => { new MutationObserver((l, o) => { if (!t.hidden && t.textContent) { o.disconnect(); __hold(); } }).observe(t, { attributes: true, childList: true, subtree: true }); return 1; })(document.getElementById('gr-toast'))")
    await p.press('Spara till fil')
    await p.when("__said.toasts.includes('Sparat till fil.')")
    c.ok('a line over an open box is in the box', await p.js("(t => [(t.closest('dialog') || {}).id, t.hidden, (r => r.width > 0 && r.left >= 0 && r.right <= innerWidth && r.top >= 0 && r.bottom <= innerHeight)(t.getBoundingClientRect())])(document.getElementById('gr-toast'))"), ['gr-settings', False, True])
    await p.ev('__go(), 1')
    await shut(p, 'settings')
    await c.soon(p, 'and is back in its place when the box is shut', "(t => [!t.closest('dialog'), t.previousElementSibling.id])(document.getElementById('gr-toast'))", [True, 'gr-sky'])


@part
async def alone(c):
    """One alone is spoken to as one."""
    p = await c.page()
    gone = ' | '.join(f'2026-12-{d}: m1 gurka' for d in (15, 16, 17, 18, 21, 22))
    state = family('Kim', days=eaten(f'{TODAY}: m1 gurka broccoli spenat arter | {YESTERDAY}: m1 gurka broccoli spenat arter | {gone}'), cards={WEEK: ['t:klover', 't:ny', 't:sju', 't:gront', 't:femtre'] + ['v:svartrot'] * 11}, own=[{'id': 'eokra1', 'name': 'Okra', 'colour': 'lila'}])
    await p.load(state)
    c.ok('there is nobody to choose among', [await p.js("document.querySelector('.gr-bed').getAttribute('aria-pressed')"), await p.ev("document.querySelector('.gr-beds').getAttribute('aria-label')"), await p.seen('.gr-firsttip')], [None, 'Din odlingslåda', False])
    await p.drawer('gront')
    await p.press('Nya för mig', '.gr-filters button')
    await p.press('Alla', '.gr-filters button')
    await p.veg('tomat')
    await p.when("__said.toasts.includes('Målet är nått: fem sorter i dag!')", 'a word of the goal')
    await c.soon(p, 'it is noted', texts('.gr-given-text'), ['Tomatuppskrivet'])
    await p.veg('tomat', '.gr-shelf')
    await c.soon(p, 'and taken back', texts('.gr-given-text'), ['Tomatborttaget'])
    await p.click('[aria-label="Dagen innan"]')
    await p.veg('tomat')
    await p.when("__said.toasts.includes('Målet är nått: fem sorter i går!')", 'and of the goal of another day')
    await p.ev("(GR.app.change(() => { GR.app.all.family[0].goal = 1; }), GR.app.setDay('2026-12-23'), 1)")
    await p.veg('majs')
    await p.when("__said.toasts.includes('Målet är nått: en sort i förrgår!')", 'and of a goal of one')
    await today(p)
    # Nowhere is one alone called ni, or told of us.
    we = "((document.querySelector('dialog[open]') || document.getElementById('gr-content')).innerText.match(/(?<![\\p{L}])(ni|er|era|ert|ens|oss|vår|våra|vårt|familjens|tillsammans)(?![\\p{L}])/giu) || [])"
    for name in ('Landet', 'Veckan', 'Fröpåsar', 'Lek'):
        await tab(p, name)
        c.ok(f'{name}: one alone is not called several', await p.js(we), [])
    for n in range(5):
        await p.click('.gr-square', n)
        await p.when(is_open('sheet'))
        c.ok(f'square {n + 1}: nor here', [await p.js(we), await p.ev("document.querySelectorAll('#gr-sheet-body > p').length > 0")], [[], True])
        await shut(p, 'sheet')
    for box, how in (('settings', 'GR_BOXES.settings()'), ('sheet', 'GR_BOXES.things()'), ('packet', "GR_PACKETS.packet('fankal')"), ('packet', "GR_PACKETS.packet('gurka')"), ('packet', "GR_PACKETS.packet('eokra1')"), ('game', 'GR_PLAY.wheel()')):
        await p.when('GR_DOM.settled()')
        await p.ev(f'({how}, 1)')
        await p.when(is_open(box))
        c.ok(f'{how}: nor here', await p.js(we), [])
        if box != 'game':
            await p.ev(f"document.getElementById('gr-{box}').close(), 1")
    await p.press('Snurra', '#gr-game .gr-dialog-foot button')
    await p.when(there('.gr-wheel-name'), 'the wheel stops')
    c.ok('the wheel: nor when it has stopped', [await p.js(we), 'Det vill jag prova' in await p.text('#gr-game-body')], [[], True])
    await shut(p, 'game')
    # Whoever comes with a file is wished welcome back, by one or by several.
    for names, want in ((('Kim',), 'Välkommen tillbaka, Kim!'), (('Mamma', 'Elsa'), 'Välkomna tillbaka, Mamma och Elsa!')):
        q = await c.page()
        await q.load()
        await q.ev(GIVE % json.dumps(json.dumps({'kind': 'gronsakslandet', **family(*names, days=eaten(f'{YESTERDAY}: m1 gurka'))})))
        await q.when(f'__said.toasts.includes({json.dumps(want)})', want)


@part
async def forced(c):
    """In the few colours that somebody has chosen for all pages, what is chosen here still shows."""
    if c.browser.kind in ('WebKit', 'Firefox'):
        c.ok('(asked of Chrome alone)', True)
        return
    p = await c.page()
    await p.call('Emulation.setEmulatedMedia', {'features': [{'name': 'forced-colors', 'value': 'active'}, {'name': 'prefers-color-scheme', 'value': 'dark'}]})
    await p.load(family('Mamma', 'Elsa', 'Nils', days=eaten(f'{TODAY}: m1 gurka; m2 gurka; m3 gurka')))
    c.ok('they are in force', await p.ev("matchMedia('(forced-colors: active)').matches"))
    look = "(e => (s => [s.backgroundColor, s.color, s.outlineStyle + s.outlineColor, s.borderTopColor].join())(getComputedStyle(e)))"

    async def tell(what, on, off, mark=None):
        """By their colours, or by a mark that only the chosen one has."""
        c.ok(f'{what}: chosen and not chosen are not alike', await p.ev(f"(q => {look}(q(0)) !== {look}(q(1)))(i => document.querySelector([{json.dumps(on)}, {json.dumps(off)}][i]))" if not mark else
             f"[{json.dumps(on)}, {json.dumps(off)}].map(s => (e => !!e && e.getClientRects().length > 0 && getComputedStyle(e).opacity === '1')(document.querySelector(s + ' {mark}'))).join() === 'true,false'"))
    await tell('a tile', '.gr-usual .gr-tile[aria-pressed=true]', '.gr-usual .gr-tile[aria-pressed=false]', '.gr-tile-all')
    await tell('a tab', '.gr-tabs [aria-selected=true]', '.gr-tabs [aria-selected=false]')
    await p.drawer('gront')
    await tell('a filter', '.gr-filters [aria-pressed=true]', '.gr-filters [aria-pressed=false]')
    await p.click('.gr-bed[data-who="m2"]')
    await p.when("GR.inspect().all.here.length === 1")
    await tell('a bed', '.gr-bed[aria-pressed=true]', '.gr-bed[aria-pressed=false]', '.gr-bed-tick')
    await tab(p, 'Fröpåsar')
    await tell('whose packets', '.gr-person[aria-pressed=true]', '.gr-person[aria-pressed=false]')
    await p.click('[data-on-click="gr:settings"]')
    await p.when(is_open('settings'))
    await tell('a switch', '.gr-switch[aria-checked=true]', '.gr-switch[aria-checked=false]')
    await shut(p, 'settings')
    c.ok('the pictures keep their colours', await p.ev("(e => getComputedStyle(e).forcedColorAdjust)(document.querySelector('.gr-pack .gr-steps .is-on') || document.body)"), lambda v: v in ('none', 'preserve-parent-color', 'auto'))


@part
async def taps(c):
    """Quick fingers, and a press that comes just as the buttons change."""
    p = await c.page()
    await p.load(family('Mamma', 'Elsa'))
    await p.ev("document.querySelector('.gr-usual .gr-tile[data-veg=gurka]').scrollIntoView({ block: 'center' })")      # clear of where the strip comes
    x, y = json.loads(await p.spot('.gr-usual .gr-tile[data-veg="gurka"]'))
    await p.ev("(__hold(), window.__clicks = 0, addEventListener('click', () => { window.__clicks++; }, true), 1)")
    for _ in range(2):
        await p.push(x, y)
    await p.when('__clicks === 2', 'both taps have come')
    c.ok('the tile is under the finger all the while', await p.ev(f"!!document.elementFromPoint({x}, {y}).closest('[data-veg=gurka]')"))
    await p.ev('__go()')
    c.ok('two quick taps on one tile are one', await p.js(ate('m1')), [['gurka']])
    for v in ('tomat', 'morot', 'majs', 'broccoli'):
        await p.veg(v)
    await c.soon(p, 'and on several tiles in a row are as many', ate('m1'), [['gurka', 'tomat', 'morot', 'majs', 'broccoli']])
    # What lay over the vegetables has gone with the first of two quick taps: the second is not for the one that is there now.
    q = await c.page()
    await q.load(family('Mamma', 'Elsa', days=eaten('2026-12-20: m1 gurka')))
    async def twice(what, sel, text=None):
        x, y = json.loads(await q.spot(sel, 0, text))
        await q.ev("(__hold(), window.__clicks = 0, 1)")
        for n in (1, 2):
            await q.push(x, y)
            await q.when(f'__clicks === {n}')
            if n == 1:
                await q.when("!document.querySelector('dialog[open]')")
        under = await q.ev(f"(e => {{ const on = e && e.closest('.gr-today .gr-tile[data-veg], .gr-given'); return on ? on.dataset.veg || on.id : null; }})(document.elementFromPoint({x}, {y}))")
        await q.ev('__go(), 1')
        c.ok(f'{what}: there is something else to press where it was', under, lambda v: bool(v))
        await beside(q, 400)
        return await q.js(ate('m1'))
    await q.ev("addEventListener('click', () => { window.__clicks++; }, true), 1")
    # (The page is put so that a vegetable lies under what goes away.)
    put = "(sel => { const c = document.getElementById('gr-content'), t = document.querySelector('.gr-shelf [data-veg=blomkal]').getBoundingClientRect(), b = document.querySelector(sel).getBoundingClientRect(); c.scrollTop += t.top + t.height / 2 - b.top - b.height / 2; return 1; })"
    await q.drawer('gront')
    await q.ev("document.querySelector('.gr-shelf [data-veg=blomkal]').scrollIntoView({ block: 'center' })")
    await q.veg('blomkal', '.gr-shelf')
    await q.when(UP)
    await q.ev(put + "('.gr-given-undo')")
    c.ok('Ångra, twice', await twice('Ångra', '.gr-given-undo'), [[]])
    await q.ev("(GR_PACKETS.packet('fankal'), document.getElementById('gr-packet').getAnimations({ subtree: true }).forEach(a => a.finish()), 1)")
    await q.when(is_open('packet'))
    await q.ev(put + "('#gr-packet .gr-btn-go')")
    c.ok('the button of a packet, twice', await twice('a packet', '#gr-packet .gr-btn-go'), [['fankal']])
    await q.ev("(f => { f.value = 'Mamma åt morot och majs'; f.dispatchEvent(new Event('input')); return 1; })(document.getElementById('gr-find'))")
    await q.ev("document.getElementById('gr-read-go').scrollIntoView({ block: 'center' }), 1")
    c.ok('what was written, twice', await twice('a sentence', '#gr-read-go'), [['fankal', 'morot', 'majs']])
    # A box that opens under the finger is not pressed by the same finger.
    await p.spot('.gr-got[data-got="tomat"]')
    await p.ev("(GR_PACKETS.packet('fankal'), __hold(), document.getElementById('gr-packet').getAnimations({ subtree: true }).forEach(a => a.finish()), 1)")      # it slides up: at once, here
    bx = await p.js("(r => [r.left + r.width / 2, r.top + r.height / 2])(document.querySelector('#gr-packet .gr-btn-go').getBoundingClientRect())")
    c.ok('there is a button of the box under the finger', await p.ev(f"!!document.elementFromPoint({bx[0]}, {bx[1]}).closest('#gr-packet .gr-btn-go')"))
    await p.push(*bx)
    await p.push(*bx)
    await p.ev('__go()')
    await p.when('GR_DOM.settled()')
    c.ok('a press aimed at what was there before presses nothing', [await p.ev(is_open('packet')), await p.js(ate('m1'))], [True, [['gurka', 'tomat', 'morot', 'majs', 'broccoli']]])
    await p.press('Skriv upp för alla')
    await c.soon(p, 'one that is meant does', f"{ate('m1')}[0].includes('fankal')", True)
    # The ring round what has the focus is for the keys: Safari draws it after a press as well, if it is let.
    for sel, box in (('[data-on-click="gr:settings"]', 'settings'), ('[data-on-click="gr:help"]', 'help')):
        await p.click(sel)
        await p.when(is_open(box))
        c.ok(f'{box}: a press opens it without a ring round anything', await p.js("[document.activeElement.id, [...document.querySelectorAll(':focus-visible')].filter(e => getComputedStyle(e).outlineStyle !== 'none').length]"), ['gr-' + box, 0])
        await shut(p, box)


@part
async def twice(c):
    """Two quick taps on something that moves away under the finger: the second is not for what has come there."""
    async def tapped(what, sel, text, went, then, want):
        """went: what the first tap brings about; then: what is asked after the second, and what it is to be."""
        await p.spot(sel, 0, text)
        x, y = json.loads(await p.spot(sel, 0, text))
        await p.ev("(__hold(), window.__clicks = 0, addEventListener('click', () => { window.__clicks++; }, { capture: true, once: false }), 1)")
        await p.push(x, y)
        await p.when(went, f'{what}: the first tap')
        await p.still()
        n = await p.ev('__clicks')
        under = await p.ev(f"(e => {{ const on = e && e.closest('button'); return on ? on.dataset.veg || on.dataset.kind || on.textContent.trim() : ''; }})(document.elementFromPoint({x}, {y}))")
        await p.push(x, y)
        await p.when(f'__clicks > {n}')
        await p.ev('__go(), 1')
        await beside(p, 900)
        c.ok(f'{what}, twice (the second comes on {under or "nothing"})', await p.js(then), want)

    noted = "Object.keys(GR.inspect().all.days).length"
    for w, h in ((390, 664), (820, 1100)):
        for kind in KINDS:
            p = await c.page(w, h)
            await p.load(family('Mamma', 'Elsa'))
            await tapped(f'{w}×{h}, the drawer {kind}', f'.gr-drawer[data-kind="{kind}"]', None, there('.gr-shelf'), f"[{noted}, {there('.gr-shelf')}]", [0, True])
            if kind == 'gront':
                await tapped(f'{w}×{h}, from its foot to another', '.gr-shelf-foot button', 'Frukt', f"{CHEST}[1][1]", f"[{noted}, {CHEST}[1][1]]", [0, True])
                await tapped(f'{w}×{h}, to shut it', '.gr-shelf-foot button', 'Stäng lådan', f"!{there('.gr-shelf')}", f"[{noted}, {CHEST}.some(k => k[1])]", [0, False])
    p = await c.page()
    await p.load(family('Mamma', 'Elsa'))
    await p.drawer('bar')
    await tapped('a sort of their own', '.gr-shelf .gr-tile-add', None, is_open('sheet'), "document.querySelector('#gr-sheet .gr-kinds [aria-checked=true]').dataset.v", 'bar')


@part
async def sound(c):
    p = await c.page()
    await p.load(family('Mamma'))
    await p.veg('gurka')
    await p.when(f"{ate('m1')}[0].length === 1")
    c.ok('it says nothing until it is asked to', await p.ev('__said.sounds'), 0)
    c.ok('the button says that it is off', await p.js("[document.getElementById('gr-sound').getAttribute('aria-pressed'), document.getElementById('gr-sound').title]"), ['false', 'Ljudet är av'])
    await p.click('#gr-sound')
    await p.when('__said.sounds > 0', 'a sound')
    n = await p.ev('__said.sounds')
    await p.veg('tomat')
    await p.when(f'__said.sounds > {n}', 'a bite')
    await p.reload()
    c.ok('it is on the next time, and silent until somebody presses', [await p.all('all.set.sound'), await p.ev('__said.sounds')], [True, 0])
    await p.click('#gr-sound')
    await c.soon(p, 'and off again', 'GR.inspect().all.set.sound', False)


@part
async def calm(c):
    """For whoever wants things to stand still."""
    if c.browser.kind in ('WebKit', 'Firefox'):
        c.ok('(asked of Chrome alone)', True)
        return
    p = await c.page()
    await p.call('Emulation.setEmulatedMedia', {'features': [{'name': 'prefers-reduced-motion', 'value': 'reduce'}, {'name': 'prefers-color-scheme', 'value': 'light'}]})
    await p.load(family('Mamma', 'Elsa', days=eaten(f'{TODAY}: m1 tomat morot gurka aubergine'), cards={WEEK: ['v:svartrot'] * 16}))
    await p.ev("(s => { window.__flown = 0; new MutationObserver(l => { for (const m of l) window.__flown += m.addedNodes.length; }).observe(s, { childList: true }); })(document.getElementById('gr-sky')), 1")
    await p.veg('blomkal')
    await p.when("__said.toasts.some(t => t.startsWith('Hela regnbågen!'))")
    c.ok('nothing flies', await p.ev('window.__flown'), 0)
    moving = await p.js("document.getAnimations().filter(a => a.playState === 'running' && a.effect && a.effect.getComputedTiming().duration > 50).map(a => a.animationName || a.transitionProperty || 'made').filter((n, i, l) => l.indexOf(n) === i)")
    c.ok('and nothing moves', moving, [])
    await gone(p)
    await p.when(is_open('new'))
    await p.press('Titta i landet')
    await tab(p, 'Lek')
    await p.press('Snurra')
    await p.press('Snurra', '#gr-game .gr-dialog-foot button')
    await p.when(there('.gr-wheel-name'), 'the wheel answers at once')


@part
async def small(c):
    """Small things that somebody has stumbled over."""
    p = await c.page()
    await p.load(family('Mamma', 'Elsa'))
    c.ok('the field shows how to say it, with a name of theirs, as much as there is room for', await p.js("(f => [/^Skriv eller säg: Elsa åt morot( och gurka)?$/.test(f.placeholder), f.scrollWidth <= f.clientWidth])(document.getElementById('gr-find'))"), [True, True])
    # A word that has done its work makes room for the rest.
    await p.type('#gr-find', 'paprika')
    await p.click('.gr-found .gr-tile[data-veg="rodpaprika"]')
    await c.soon(p, 'one of several is noted', ate('m1'), [['rodpaprika']])
    c.ok('the usual ones are to be seen under them again', await p.js("(t => [t.getClientRects().length > 0, t.getBoundingClientRect().top < document.querySelector('.gr-tabs').getBoundingClientRect().top])(document.querySelector('.gr-usual .gr-tile'))"), [True, True])
    await tab(p, 'Veckan')
    await tab(p, 'Landet')
    c.ok('and the word is not there when one comes back', [await p.ev("document.getElementById('gr-find').value"), await p.seen('.gr-found')], ['', False])

    # Names of their own may be one long word, and the page is no wider for that.
    q, word = await c.page(320, 568), 'x' * 24
    await q.load(family('W' * 20, 'Maximiliana-Viktoria', days=eaten(f'{TODAY}: m1 eokra1 gurka; m2 eokra1 | {YESTERDAY}: m1 eokra1'), own=[{'id': 'eokra1', 'name': word, 'colour': 'gron', 'kind': 'gront'}],
                        dishes=[{'id': 'r1', 'name': word, 'veg': ['eokra1', 'gurka']}], wish=['eokra1'], cards={WEEK: CARD}))
    wide = "[...document.querySelectorAll('html, #gr-content, dialog[open], dialog[open] .gr-dialog-body')].filter(e => e.clientWidth && e.scrollWidth > e.clientWidth + 1).map(e => [e.id || e.className || e.tagName, e.scrollWidth, e.clientWidth])"
    await q.drawer('gront')
    c.ok('a long word: the day', await q.js(wide), [])
    for name, id in (('Veckan', 'week'), ('Fröpåsar', 'packets'), ('Lek', 'play'), ('Landet', 'today')):
        await q.ev(f"GR.app.show('{id}'), 1")
        await q.when('GR_DOM.settled()')
        c.ok(f'a long word: {name}', await q.js(wide), [])
    for what, how, id in (('the packet', "GR.app.packet('eokra1')", 'packet'), ('the settings', 'GR.app.settings()', 'settings'), ('the dish', "document.querySelector('[data-k=dish-r1]').click()", 'sheet')):
        await q.ev(f'{how}, 1')
        await q.when(is_open(id))
        c.ok(f'a long word: {what}', await q.js(wide), [])
        await q.ev(f"document.getElementById('gr-{id}').close(), 1")
        await q.when('GR_DOM.settled()')
    for what, sel in (('somebody', '.gr-member-drop'), ('a sort', '.gr-ownlist .gr-btn')):
        await q.ev('GR.app.settings(), 1')
        await q.when(is_open('settings'))
        await q.click(sel)
        await q.when(is_open('ask'))
        c.ok(f'a long word: shall {what} go?', await q.js(wide), [])
        await answer(q, 'Avbryt')
        await shut(q, 'settings')
    # Squares that are filled one by one are of no interest to whoever has not seen the card.
    q = await c.page()
    await q.load(family('Mamma', 'Elsa', cards={WEEK: ['v:gurka', 'v:tomat'] + ['v:svartrot'] * 14}, days=eaten('2026-12-01: m1 gurka tomat; m2 gurka tomat')))
    await q.veg('gurka')
    await c.soon(q, 'the first press', ate('m2'), [['gurka']])
    await beside(q, 1500)
    c.ok('no word of a card that nobody has seen', await q.js("__said.toasts.filter(t => t.includes('ruta'))"), [])
    await tab(q, 'Lek')
    await tab(q, 'Landet')
    await q.veg('tomat')
    await q.when("__said.toasts.some(t => t.startsWith('En ruta till på veckans bricka: ”Tomat”'))", 'then it is told')
    # Long names of their own.
    own = [{'id': f'elang{i}', 'name': n, 'colour': 'gul', 'kind': 'gront'} for i, n in enumerate(('Strandkålsblomster', 'Trädgårdsmålla', 'Grönsaksbiffar'))]
    r = await c.page(360, 640)
    await r.load(family('Mamma', 'Elsa', own=own, days=eaten(f'{TODAY}: m1 elang0 elang1')))
    await r.drawer('gront')
    c.ok('no name lies over its neighbour', await r.js("[...document.querySelectorAll('.gr-tile-name')].filter(e => e.getClientRects().length && e.getBoundingClientRect().width > e.closest('.gr-tile').getBoundingClientRect().width).map(e => e.textContent)"), [])
    await tab(r, 'Fröpåsar')
    c.ok('nor on the packets', await r.js("[...document.querySelectorAll('.gr-pack-name')].filter(e => e.getClientRects().length && e.getBoundingClientRect().width > e.closest('.gr-pack').getBoundingClientRect().width).map(e => e.textContent)"), [])
    await r.ev("(GR_PACKETS.packet('elang0'), 1)")
    await r.when(is_open('packet'))
    c.ok('nor under the cross of its own', await r.js(f"{OVER}(...(q => {{ const t = document.createRange(); t.selectNodeContents(q); return [t.getBoundingClientRect(), document.querySelector('#gr-packet [aria-label=Stäng]').getBoundingClientRect()]; }})(document.getElementById('gr-packet-title')))"), False)
    await shut(r, 'packet')
    # A row that goes on to the side stays where it was when something in it is pressed.
    await r.press('Vill prova', '#gr-packets .gr-chip')
    c.ok('the choice that was pressed is still in sight', await r.js("(b => b.left >= 0 && b.right <= innerWidth + 1)([...document.querySelectorAll('#gr-packets .gr-chip')].find(b => b.textContent.trim() === 'Vill prova').getBoundingClientRect())"))
    big = await c.page()
    await big.load(BIG)
    await big.drawer('gront')
    await big.ev("document.querySelector('.gr-shelf [data-veg=blomkal]').scrollIntoView({ block: 'center' })")
    await big.when(there('#gr-who'))
    await big.click('#gr-who [data-who="m8"]')
    await big.when("GR.inspect().all.here.join() === 'm8'")
    seen = "(b => b.left >= 0 && b.right <= innerWidth + 1)(document.querySelector('#gr-who [data-who=m8]').getBoundingClientRect())"
    c.ok('so is the last of a large family', await big.js(seen))
    await big.veg('blomkal', '.gr-shelf')
    await c.soon(big, 'after a vegetable too', seen, True)
    # What stands in the garden takes its own presses, and none of them goes to a bed beside it.
    g = await c.page()
    eight = 'gurka tomat morot majs gullok rodlok spenat vitkal'
    await g.load(family('Mamma', 'Pappa', 'Elsa', 'Nils', days=eaten(' | '.join(f'2026-{m:02d}-{d:02d}: m1 {eight}' for m in (8, 9, 10, 11) for d in range(1, 29)))))
    spots = await g.js("[...document.querySelectorAll('.gr-thing[data-id]')].map(e => { const r = e.getBoundingClientRect(); return [e.dataset.id, r.left + r.width / 2, r.top + r.height / 2]; }).filter(([, x, y]) => { const on = document.elementFromPoint(x, y); return !!on && !!on.closest('.gr-thing'); })")
    c.ok('there are things to press', len(spots) > 7)
    for _, x, y in spots:
        await g.push(x, y)
    await beside(g, 300)
    c.ok('nobody is chosen by it', [await g.all('all.here'), await g.seen('.gr-everyone')], [[], False])


@part
async def many(c):
    """Ten in the family and three years of days: it is still quick."""
    p = await c.page()
    names = [f'Barn {i + 1}' for i in range(10)]
    await p.load(family(*names))
    await p.ev("""(() => { const a = JSON.parse(JSON.stringify(GR.inspect().all)); let r = 7; const rnd = () => (r = r * 16807 % 2147483647) / 2147483647;
      for (let d = 1; d <= 1100; d++) { const key = GR_STORE.plus('%s', -d), day = {}; for (const m of a.family) day[m.id] = [...new Set(Array.from({ length: 6 }, () => GR_VEG.VEG[Math.floor(rnd() ** 2 * GR_VEG.VEG.length)].id))]; a.days[key] = day; }
      GR.take(a, { keep: true }); return 1; })()""".replace('%s', TODAY))
    c.ok('it is all kept', await p.ev("Object.keys(JSON.parse(localStorage.getItem(GR_STORE.KEY)).days).length"), 1100)
    c.ok('ten beds in two rows', await p.ev("new Set([...document.querySelectorAll('.gr-bed')].map(b => Math.round(b.getBoundingClientRect().top))).size"), 2)
    await p.veg('gurka')
    await c.soon(p, 'a press', f"{ate('m1', 'm10')}", [['gurka']] * 2)
    took = await p.ev("(() => { const t = performance.now(); GR.app.press('tomat', null); return (performance.now() - t) / __fast; })()")
    c.ok('a press is dealt with in the time of a blink', took, lambda ms: ms < 250)
    await tab(p, 'Veckan')
    c.ok('the week: all ten', await p.count('.gr-each li'), 10)
    await tab(p, 'Fröpåsar')
    c.ok('the packets', await p.ev("+document.querySelector('.gr-packsum b').textContent > 60"))
    c.ok('nothing goes out at the side', await sideways(p), [])


# ── Nothing leaves the page, and it needs nothing ────────────────────────────

# How much of the copy for a kitchen without a connection is there: the page puts its files aside one after another.
KEPT = "caches.open('gronsaker-v1').then(k => k.keys()).then(l => l.length)"


@part
async def private(c):
    p = await c.page()
    asked, heard = [], p.heard

    def listen(r):
        if r['method'] == 'Network.requestWillBeSent':
            asked.append(r['params']['request']['url'])
        heard(r)
    p.heard = listen
    await p.load(family('Mamma', 'Elsa'))
    c.ok('everything comes from the site itself', [u for u in asked if not u.startswith((driver.ORIGIN, 'data:', 'blob:'))], [])
    if c.browser.kind not in ('WebKit', 'Firefox'):
        c.ok('(and that was seen)', len(asked) > 20)
    # Until the copy for a kitchen without a connection is made.
    if c.browser.kind not in ('WebKit', 'Firefox'):
        await p.when("navigator.serviceWorker.getRegistrations().then(l => l.length === 1)")
        await p.when("caches.open('gronsaker-v1').then(k => k.match('./gronsaker.html')).then(r => !!r)", 'the copy: the page itself is kept when all it is made of is there', grows=KEPT)
    asked.clear()
    await p.type('#gr-find', 'Elsa åt morot och okra')
    await p.when(there('#gr-read-go'))
    await p.press('Skriv upp')
    await p.when("(GR.inspect().all.days['%s'] || {}).m2" % TODAY)
    await tab(p, 'Veckan')
    c.ok('nothing is asked for while somebody writes', [u for u in asked if not u.startswith(('data:', 'blob:'))], [])

    # Nor even lets one ask.
    s = await c.page()
    await s.call('Page.addScriptToEvaluateOnNewDocument', {'source': "Object.defineProperty(window, 'localStorage', { get() { throw new DOMException('no', 'SecurityError'); } })"})
    await s.load()
    await s.type('#gr-who-0', 'Mamma')
    await s.press('Börja odla')
    await s.when(there('#gr-home'))
    warned = f"{there('#gr-refused')} && document.getElementById('gr-refused').textContent.includes('Webbläsaren sparar inget här')"
    await s.when(warned, 'where nothing can be kept it says so')
    await s.veg('gurka')
    await c.soon(s, 'and the page is there all the same', ate(await s.all('all.family[0].id')), [['gurka']])

    # A window that keeps nothing says so for as long as it does, whatever else there is to say.
    q = await c.page()
    await q.load(family('Mamma', days=eaten(' | '.join(f'2026-12-{d}: m1 gurka' for d in (18, 19, 20, 21)))))
    c.ok('nothing is said where all is kept', await q.seen('#gr-refused'), False)
    await q.ev("(window.__set = Storage.prototype.setItem, Storage.prototype.setItem = () => { throw new DOMException('no', 'QuotaExceededError'); }, 1)")
    await q.veg('broccoli')
    await q.when("__said.toasts.some(t => t.startsWith('Ny sort!'))")
    c.ok('it is still there when something else has been said', await q.ev(warned))
    await q.veg('tomat')
    await c.soon(q, 'the page goes on', ate('m1'), [['broccoli', 'tomat']])
    c.ok('it hides nothing', await q.js(f"[...document.querySelectorAll('.gr-top, .gr-scene, .gr-tabs, .gr-given')].filter(e => e.getClientRects().length && {OVER}(e.getBoundingClientRect(), document.getElementById('gr-refused').getBoundingClientRect())).map(e => e.className)"), [])
    for name in ('Veckan', 'Lek', 'Landet'):
        await tab(q, name)
        c.ok(f'{name}: it is said there too', await q.ev(warned))
    await q.press('Spara till fil', '#gr-refused button')
    await q.when("__said.toasts.includes('Sparat till fil.')", 'from there it can be saved to a file')
    await q.click('[data-on-click="gr:settings"]')
    await q.when(is_open('settings'))
    c.has('the settings do not say that it is kept', await q.text('#gr-settings-body'), 'Den här webbläsaren sparar inget')
    await shut(q, 'settings')
    await q.ev("(Storage.prototype.setItem = __set, 1)")
    await q.veg('majs')
    await c.soon(q, 'when there is room again the line goes, and all of it is kept', f"[{there('#gr-refused')}, JSON.parse(localStorage.getItem(GR_STORE.KEY)).days['{TODAY}'].m1]", [False, ['broccoli', 'tomat', 'majs']])
    # What was kept by somebody else's hand.
    r = await c.page()
    await r.load()
    for bad in ('{', '[]', '7', 'null', '{"family":7,"days":[]}', '{"family":[{"id":"m1","name":"<img src=x onerror=boom()>","animal":"drake","goal":99}],"days":{"2026-12-25":{"m1":["gurka",7,"gurka",null]},"x":{}},"cards":{"2026-W52":["v:gurka"]}}'):
        await r.ev(f'(localStorage.setItem(GR_STORE.KEY, {json.dumps(bad)}), 1)')
        await r.reload()
    c.ok('the last had something in it', [await r.text('.gr-plank b'), await r.js(ate('m1')), await r.all('all.family[0].goal'), await r.all(f"all.cards['{WEEK}'].length")], ['<img src=x onerror=b', [['gurka']], 15, 16])


@part
async def offline(c):
    """The copy that answers when there is no network, and how a new version takes its place."""
    if c.browser.kind in ('WebKit', 'Firefox'):
        c.ok('(asked of Chrome alone)', True)
        return
    # A site of its own, which has what the page is made of and nothing else. new: another version is out; gone: there is
    # no network; lost, slow: the connection breaks at that address, or takes longer than the worker waits for a page;
    # silent: whatever is asked for is never answered.
    site, over = types.SimpleNamespace(new=False, gone=False, lost=None, slow=None, silent=False), threading.Event()
    with open(os.path.join(ROOT, 'gronsaker.html'), encoding='utf-8') as f:
        html = f.read()
    # (Of the page's own files alone: a stamp is a day, and what the site shares may be of the same one.)
    old, new = re.search(r'gronsaker-veg\.js(\?v=\w+)', html)[1], '?v=20990101'
    scripts = len(re.findall(r'gronsaker/js/[\w-]+\.js' + re.escape(old), html))
    newer = re.sub(r'(gronsaker/(?:(?:js|css)/)?[\w-]+\.(?:js|css|webmanifest))' + re.escape(old), rf'\g<1>{new}', html).replace('<title>Grönsakslandet', '<title>Nya Grönsakslandet')

    class Kitchen(serve.Handler):
        def do_GET(self):
            path = self.path.partition('?')[0]
            page, body = path in ('/gronsaker.html', '/gronsaker'), None
            if site.silent:
                over.wait(30)
            if site.gone or site.silent or site.lost and site.lost in self.path:
                self.close_connection = True
                self.connection.shutdown(socket.SHUT_RDWR)
                return
            if site.slow and site.slow in self.path:
                time.sleep(4.6)
            if path.split('/')[1] not in ('gronsaker', 'family', 'cyklar', 'resources', 'vendors', 'gronsaker-sw.js', 'gronsaker.html', 'index.html'):
                self.send_error(404)
            elif page and site.new:
                body, kind = newer, 'text/html'
            elif self.path.endswith(f'.js{new}'):
                with open(os.path.join(ROOT, path[1:]), encoding='utf-8') as f:
                    body, kind = f.read() + '\nwindow.__new = (window.__new || 0) + 1;\n', 'text/javascript'
            else:
                super().do_GET()
            if body is not None:
                body = body.encode()
                self.send_response(200)
                self.send_header('Content-Type', f'{kind}; charset=utf-8')
                self.send_header('Content-Length', str(len(body)))
                self.end_headers()
                self.wfile.write(body)

        def end_headers(self):
            # (The site lets the browser keep all of it for a while. A picture that comes out of there says nothing of the network.)
            self.send_header('Cache-Control', 'max-age=600' if self.path.startswith('/resources/') and '?' not in self.path else 'no-store')
            super().end_headers()

        def log_message(self, *a):
            pass

    server = serve.Server(('127.0.0.1', 0), functools.partial(Kitchen, directory=ROOT))
    threading.Thread(target=server.serve_forever, daemon=True).start()
    origin = f'http://127.0.0.1:{server.server_address[1]}'
    c.expected = ['Failed to load resource', 'net::ERR', 'TypeError: Failed to fetch', 'not kept']
    whole = "[document.title.split(' — ')[0], document.querySelectorAll('.gr-bed').length, GR_VEG.VEG.filter(v => GR_ART[v.id]).length, document.fonts.check('16px \"IBM Plex Sans\"'), window.__new || 0]"
    try:
        p = await c.page()

        async def go(path='/gronsaker.html'):
            began = time.monotonic()
            await p.call('Page.navigate', {'url': origin + path})
            await p.ready()
            return time.monotonic() - began
        await p.call('Network.setCacheDisabled', {'cacheDisabled': False})
        await p.call('Page.addScriptToEvaluateOnNewDocument', {'source': "(f => { window.__asked = []; window.fetch = (...a) => f(...a).finally(() => { __asked.push(String(a[0])); }); })(window.fetch)"})
        await go()
        await p.ev("(s => { localStorage.setItem(GR_STORE.KEY, JSON.stringify(Object.assign(GR_STORE.fresh(), s))); return 1; })(%s)" % json.dumps(family('Mamma', 'Elsa')))
        await p.when("""(async () => {
          const have = new Set((await (await caches.open('gronsaker-v1')).keys()).map(r => r.url));
          return navigator.serviceWorker.controller !== null && [new URL('./gronsaker.html', location.href).href, ...performance.getEntriesByType('resource').map(e => e.name)].filter(u => u.startsWith(location.origin) && !u.endsWith('/gronsaker-sw.js')).every(u => have.has(u));
        })()""", 'all that the page is made of is kept', grows=KEPT)
        c.ok('by a worker for the addresses that begin with /gronsaker', await p.ev('navigator.serviceWorker.getRegistrations().then(r => r.map(x => new URL(x.scope).pathname).join())'), '/gronsaker')
        site.gone = True
        for path in ('/gronsaker.html', '/gronsaker'):
            await go(path)
            c.ok(f'no network: {path} comes up whole', await p.js(whole), ['Grönsakslandet', 2, 138, True, 0])
        await p.veg('gurka')
        await c.soon(p, 'and notes what was eaten', ate('m1', 'm2'), [['gurka']] * 2)
        gone = await p.call('Page.navigate', {'url': f'{origin}/index.html'})
        c.ok('no other page of the site is its concern', 'errorText' in gone)

        # A new version, and the connection breaks before all of it has come.
        site.gone, site.new, site.lost = False, True, f'gronsaker-day.js{new}'
        await go()
        c.ok('a new version of which one file is lost on the way: the one before stands in', await p.js(whole), ['Nya Grönsakslandet', 2, 138, True, scripts - 1])
        await p.when("__asked.some(u => u.includes('gronsaker-day.js'))", 'the page has tried to keep it all')
        await beside(p, 300)
        site.gone = True
        await go()
        c.ok('then no network: the version before, and the whole of it', await p.js(whole), ['Grönsakslandet', 2, 138, True, 0])
        # The next time all of it comes, however slowly.
        site.gone, site.lost, site.slow = False, None, f'gronsaker-day.js{new}'
        await go()
        c.ok('a slow file is waited for', await p.js(whole), ['Nya Grönsakslandet', 2, 138, True, scripts])
        await p.when(f"caches.open('gronsaker-v1').then(async k => (await (await k.match(new URL('./gronsaker.html', location.href).href)).text()).includes({json.dumps(new)}) && !(await k.keys()).some(r => (r.url.includes('/gronsaker/') && r.url.endsWith({json.dumps(old)})) || r.url.endsWith('?next')))", 'the new version has taken the place of the one before, of which nothing is left')
        site.gone = True
        await go()
        c.ok('then no network: the new version, and the whole of it', await p.js(whole), ['Nya Grönsakslandet', 2, 138, True, scripts])
        c.ok('with what was noted', await p.js(ate('m1', 'm2')), [['gurka']] * 2)
        # A network that takes the order and says nothing.
        site.gone, site.silent = False, True
        # (Counted by the browser, from when the worker has woken to when it answers: the page takes its own time on a busy computer.)
        after = "(n => Math.round(n.responseStart - n.workerStart))(performance.getEntriesByType('navigation')[0])"
        await go()
        c.ok('a silent network: the copy comes when it has been waited for', await p.ev(after), lambda ms: ms > 3900)
        await go()
        c.ok('and the next time at once', await p.ev(after), lambda ms: 0 <= ms < 3500)
    finally:
        over.set()
        server.shutdown()
        server.server_close()


# ── The drawings, as the browser measures them ───────────────────────────────

@part
async def drawings(c):
    p = await c.page(800, 700)
    await p.load(family('Mamma'))
    got = await p.js("""(() => {
      const box = document.createElement('div'); box.style.cssText = 'position:fixed;left:0;top:0;width:500px;height:500px;visibility:hidden'; document.body.append(box);
      const out = {}, frame = body => { box.innerHTML = `<svg viewBox="0 0 100 100" width="500" height="500"><g>${body}</g></svg>`; const b = box.querySelector('g').getBBox(), r = v => Math.round(v * 10) / 10; return [r(b.x), r(b.y), r(b.x + b.width), r(b.y + b.height)]; };
      // What a clip hides is outside too: measured from the picture itself, by its pixels.
      const seen = async (id, body) => {
        const i = await GR_PICS.ready(GR_PICS.address(GR_PICS.wrap(body, '-20 -20 140 140', 280, 280))), k = document.createElement('canvas'), g = k.getContext('2d', { willReadFrequently: true }); k.width = k.height = 280; g.drawImage(i, 0, 0);
        const d = g.getImageData(0, 0, 280, 280).data; let x0 = 999, y0 = 999, x1 = -999, y1 = -999, n = 0;
        for (let y = 0; y < 280; y++) for (let x = 0; x < 280; x++) if (d[(y * 280 + x) * 4 + 3] > 40) { n++; x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
        out[id] = [x0 / 2 - 20, y0 / 2 - 20, (x1 + 1) / 2 - 20, (y1 + 1) / 2 - 20, Math.round(n / 40000 * 100)];
      };
      window.__art = null;
      Promise.all(GR_VEG.VEG.map(v => seen(v.id, GR_BRUSH.paint('m' + v.id, GR_ART[v.id].draw)))).then(() => { window.__art = out; box.remove(); });
      return Object.keys(GR_ART).length;
    })()""")
    c.ok('there are as many as sorts', got, 138)
    await p.when('!!window.__art')
    art = await p.js('window.__art')
    c.ok('none reaches outside its square', {k: v for k, v in art.items() if min(v[0], v[1]) < -1 or max(v[2], v[3]) > 101}, {})
    c.ok('and each fills it', {k: v for k, v in art.items() if max(v[2] - v[0], v[3] - v[1]) < 80 or v[4] < 18}, {})
    # The nearest are broccoli and kale, at .066: how much two small pictures differ, on the whole, in colour and in form.
    await p.js("""(() => {
      const N = 24;
      window.__near = null;
      const look = async v => {
        const i = await GR_PICS.ready(GR_PICS.address(GR_PICS.wrap(GR_BRUSH.paint('a' + v.id, GR_ART[v.id].draw), '0 0 100 100', 96, 96))), k = document.createElement('canvas'), g = k.getContext('2d', { willReadFrequently: true }); k.width = k.height = N; g.drawImage(i, 0, 0, N, N);
        const d = g.getImageData(0, 0, N, N).data, a = p => d[p + 3] / 255; return Float32Array.from(d, (x, i) => (i % 4 === 3 ? x / 255 : x / 255 * a(i - i % 4)));
      };
      Promise.all(GR_VEG.VEG.map(look)).then(all => { window.__near = all.flatMap((a, i) => all.slice(0, i).map((b, j) => [a.reduce((s, x, p) => s + Math.abs(x - b[p]), 0) / a.length, GR_VEG.VEG[j].id, GR_VEG.VEG[i].id])); });
      return 1;
    })()""")
    await p.when('!!window.__near')
    near = await p.js('[window.__near.length, window.__near.filter(n => n[0] < .045).map(n => n.slice(1))]')
    c.ok('no two are alike', near, [138 * 137 // 2, []])
    faces = await p.js("""GR_VEG.VEG.map(v => { const [x, y, k] = GR_ART[v.id].face, d = 14 * k; return [v.id, x - d, y - 6 * k, x + d, y + 9 * k]; })""")
    c.ok('a face lies within its vegetable', [f for f in faces if f[1] < art[f[0]][0] or f[2] < art[f[0]][1] or f[3] > art[f[0]][2] or f[4] > art[f[0]][3]], [])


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
                print('      ' + re.sub(r'\s+', ' ', b)[:900], flush=True)

    await asyncio.gather(*[run(n) for n in (want or PARTS)])
    await browser.close()
    bad = sum(len(c.bad) for c in found)
    print(f'{sum(c.n for c in found)} checks in {time.time() - t0:.0f} s: ' + ('the page does what it says' if not bad else f'{bad} not as they should be'))
    return 1 if bad else 0


if __name__ == '__main__':
    sys.exit(asyncio.run(main()))
