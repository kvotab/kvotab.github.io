#!/usr/bin/env python3
"""blockmodellen.html on a family's devices, in a real browser: what a pupil has
done and drawn on one of them is on the others, and nothing is changed under
anybody's hands.

    python3 blockmodellen/tests/test-family-ui.py                 every part, about a minute
    python3 blockmodellen/tests/test-family-ui.py models lesson   only these

It starts what it needs on free ports and stops it again. family/tests/devices.py
has the devices and says how to run it in Safari's engine; how the family's own
dialog behaves is tried in family/tests/test-ui.py. Exit status is 0 when every
check passes.
"""
import asyncio
import datetime
import importlib.util
import json
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path[:0] = [HERE, os.path.join(HERE, '..', '..', 'family', 'tests')]

from devices import Checks, House  # noqa: E402

PAGE = 'blockmodellen.html'
c = Checks()
ok, same = c.ok, c.same


def day(n=0):
    return (datetime.date.today() + datetime.timedelta(days=n)).isoformat()


ELSA = {'solved': 14, 'days': {day(-1): 14}, 'streak': {'count': 1, 'last': day(-1), 'best': 3}, 'types': {'jmf': {'tries': 14, 'right': 12}}, 'run': {'now': 2, 'best': 7}, 'badges': {'first': day(-9)},
        'lessons': {'start-1': {'stars': 3, 'times': 1}, 'start-2': {'stars': 2, 'times': 2}}, 'last': 'start-2', 'tests': [{'day': day(-1), 'right': 4, 'of': 6}], 'settings': {'name': 'Elsa', 'pron': 'hon', 'pad': 'off'}}

STORE = 'BM.inspect().store'
STATS = "[...document.querySelectorAll('.bm-stat b')].map(b => Number(b.textContent))"                    # days in a row, stars, problems
NEXT = "[...document.querySelectorAll('.bm-next-lead, .bm-next h2')].map(e => e.textContent)"
CARDS = "[...document.querySelectorAll('.bm-own-card b')].map(e => e.textContent)"
BOARD = "[document.getElementById('bm-own-title').value, document.querySelectorAll('#bm-own .bm-board .bm-model .bm-pc').length]"  # what it is called, and how many bits
MODELS = 'BM.inspect().shelf.list.filter(e => e.own.title).map(e => [e.own.title, e.own.rows[0].bits])'
QUESTION = "document.getElementById('bm-ask-text').textContent"
MORE = '#bm-own .bm-board .bm-stepbtn[data-what="bits"][data-d="1"]'
UNDO = "document.querySelector('#bm-own .bm-board [data-do=\"undo\"]')"
# Another tab, that has just saved each time this one looks and each time something is pressed or opened here, and that this one has not been told of.
OTHER = """(() => {
  const { getItem: get, setItem: set } = Storage.prototype, more = (x, k) => { x[k] = (x[k] || 0) + 1; };
  const does = { 'blockmodellen.v1': s => more(s.lessons.annan, 'times'), 'blockmodellen.rita.v1': s => more(s.list.find(e => e.own.title === 'Den andras').own, 'answer') };
  const other = window.other = { on: false, saves: {}, save(key) { const s = JSON.parse(get.call(localStorage, key)); does[key](s); set.call(localStorage, key, JSON.stringify(s)); more(other.saves, key); } };
  Storage.prototype.getItem = function (key) { if (does[key] && other.on) other.save(key); return get.call(this, key); };
  for (const what of ['pointerdown', 'click', 'keydown', 'input', 'change', 'popstate']) addEventListener(what, () => { if (other.on) Object.keys(does).forEach(other.save); }, true);
})();"""
# A tab that hears nothing of what the others do from sleep() on, until somebody presses something in it.
SLEEP = """(() => {
  const { getItem: get } = Storage.prototype;
  let was = null;
  window.sleep = () => { was = { ...localStorage }; };
  window.wake = () => { was = null; };
  Storage.prototype.getItem = function (k) { return !was ? get.call(this, k) : k in was ? was[k] : null; };
  addEventListener('storage', e => { if (was) e.stopImmediatePropagation(); }, true);
  for (const what of ['pointerdown', 'keydown']) addEventListener(what, wake, true);
})();"""


def model(title, bits=2, **values):
    return {'title': title, 'rows': [{'name': 'Kim', 'bits': bits, 'x': 0, 'mark': 0, 'names': []}], 'rest': None, 'values': values, 'at': {}, 'answer': None}


def has(kept, *models):
    """This has been done here, and these models drawn, when the page is opened for the first time."""
    shelf = {'list': [{'id': len(models) - i, 'day': day(-1), 'own': m} for i, m in enumerate(models)], 'open': len(models)}
    return ''.join(f"localStorage.getItem('{key}') || localStorage.setItem('{key}', {json.dumps(json.dumps(x))});"
                   for key, x in (('blockmodellen.v1', kept), ('blockmodellen.rita.v1', models and shelf)) if x)


async def settings(t):
    if not await t.ev("document.getElementById('bm-settings').open"):
        await t.click('[data-on-click="bm:settings"]')


async def close(t):
    await t.click('dialog[open] [data-on-click="bm:close"]')
    await t.when("!document.querySelector('dialog[open]')")


async def make(t, who, plays=None):
    """A family is made. Where something has been done already it is asked whose that is."""
    async def whose():
        await t.view('plays')
        await t.press(plays)
    await settings(t)
    link = await t.make(who, then=whose if plays else None)
    await t.shut()
    await close(t)
    await t.now()                   # it has all been sent before anybody else joins
    return link


async def join(t, link, who=None, new=None, plays=None):
    await t.join(link, who, new)
    if plays:
        await t.view('plays')
        await t.press(plays)
        await t.view('family')
    await t.shared('blockmodellen')     # with the dialog open, and before the next press: a finger on the page holds it up
    await t.shut()


async def pair(house, kept=ELSA, *models, **more):
    """Two devices where Elsa practises, in step."""
    a = await house.device(PAGE, before=has(kept, *models))
    link = await make(a, 'Elsa', plays='Elsa')
    b = await house.device(PAGE, **more)
    await join(b, link, 'Elsa')
    await b.now()
    return a, b, link


async def turn(t, who, first=False):
    """Somebody else practises here from now on, said in the settings of this tab."""
    await settings(t)
    await t.click('[data-family] button')
    await t.view('family')
    if first:
        await t.press('Lägg till någon')
        await t.type(who)
        await t.press('Lägg till')
        await t.view('family')
    await t.press('Byt vem som spelar')
    await t.press(f'Byt till {who}')
    await t.when(f"document.querySelector('[data-family]').textContent.includes('Här spelar {who}.')")
    await t.view('family')
    await t.shut()
    await close(t)


async def answer(t):
    """The right answer to the problem on the screen."""
    await t.type(str(await t.js('BM.inspect().play.answer')).replace('.', ','), '.bm-answer-input')
    await t.key('Enter')
    await t.when('BM.inspect().play.answered')


async def practise(t, problems=5, missed=0, what='jmf'):
    """So many problems of a kind, or of a lesson (jmf-4), and home again if there are no more; the first ones are right the second time."""
    await t.go('#' + (what if '-' in what else f'ova-{what}'))
    await t.when("BM.inspect().view === 'lesson'")
    last = await t.js('BM.inspect().run.count') - 1
    for i in range(problems):
        await t.when(f'(s => s.run && s.run.i === {i} && s.play && !s.play.answered)(BM.inspect())')
        if i < missed:
            await t.type(str(await t.js('BM.inspect().play.answer') + 1).replace('.', ','), '.bm-answer-input')
            await t.key('Enter')
            await t.when("BM.inspect().feedbackState === 'bad'")
        await answer(t)
        if i < last:
            await t.click('#bm-go')
    if problems > last:
        await t.click('#bm-go')
        await t.when("BM.inspect().view === 'finish'")
        await t.click('[data-on-click="bm:home"]')
        await t.click('[data-tab="path"]')


async def exam(t, right):
    """A test, with so many of the six right."""
    await t.go('#prov')
    for i in range(6):
        await t.when(f"(s => s.run && s.run.kind === 'test' && s.run.i === {i})(BM.inspect())")
        await t.type(str(await t.js('BM.inspect().play.answer') + (0 if i < right else 1)).replace('.', ','), '.bm-answer-input')
        await t.click('#bm-go')
    await t.click('#bm-ask-yes')
    await t.when("BM.inspect().view === 'finish'")
    await t.click('[data-on-click="bm:home"]')


async def answers(t, first, n):
    """So many answers in a test, from this problem on; any will do."""
    for i in range(first, first + n):
        await t.when(f"(s => s.run && s.run.kind === 'test' && s.run.i === {i})(BM.inspect())")
        await t.type(str(i + 1), '.bm-answer-input')
        if i < 5:
            await t.click('#bm-go')
            await t.when(f'BM.inspect().run.i === {i + 1}')


async def hand_in(t):
    """From the last problem."""
    await t.click('#bm-go')
    await t.click('#bm-ask-yes')


async def put_away(t):
    """The device is put away, and what has been done on it is sent."""
    await t.hide()
    await t.when('!KVOT_FAMILY.inspect().games.blockmodellen.running')


async def taken_up(t):
    """The device is taken up again after a while."""
    await t.later(300)
    await t.hide(False)
    await t.now()


async def quit_(t):
    """Out of a lesson, to where the next one is."""
    await t.click('[data-on-click="bm:quit"]')
    await t.when("BM.inspect().view === 'home'")
    await t.click('[data-tab="path"]')


async def next_(t, then):
    """On to the next problem, and then something is done with it."""
    n = await t.js('BM.inspect().run.i') + 1
    await t.click('#bm-go')
    await t.when(f'(s => s.run && s.run.i === {n} && s.play && !s.play.answered)(BM.inspect())')
    await then(t)


async def rita(t):
    await t.click('[data-tab="own"]')
    # On a wide screen what there is to press is moved beside the drawing two frames after it is shown.
    await t.when("(b => !!b && b.clientWidth > 0 && b.classList.contains('is-wide') === (b.clientWidth >= 720))(document.querySelector('#bm-own .bm-board'))")


async def open_(t, title):
    await t.when(f'{CARDS}.includes({json.dumps(title)})')      # the list is drawn anew when the hands are off it
    await t.click('.bm-own-card', index=(await t.js(CARDS)).index(title))
    await t.when(f"{BOARD}[0] === {json.dumps(title)}")


async def bits(t, n):
    """The first block of the model on the board gets so many bits more."""
    was = (await t.js(BOARD))[1]
    for i in range(n):
        await t.click(MORE)
        await t.when(f'{BOARD}[1] === {was + i + 1}')


async def draw(t, title, n):
    """A new model, called so and with so many bits; and the keyboard is no longer in its name."""
    await t.click('#bm-own [data-do="new"]')
    await t.type(title, '#bm-own-title')
    await bits(t, n - 1)
    await t.click('#bm-own [data-do="check"]')


async def letter(t, key):
    """One press on the keyboard, wherever that is."""
    for kind in ('keyDown', 'keyUp'):
        await t.call('Input.dispatchKeyEvent', {'type': kind, 'key': key, 'code': f'Key{key.upper()}', 'windowsVirtualKeyCode': ord(key.upper()), **({'text': key} if kind == 'keyDown' else {})})


async def rest(*tabs):
    """Nobody has drawn anything for a while."""
    for t in tabs:
        await t.later(6)


async def step(*tabs):
    for t in tabs:
        await t.now()


async def counts(t):
    """All that is counted."""
    s = await t.js(STORE)
    return {'solved': s['solved'], 'days': s['days'], 'types': s['types'], 'times': {k: x['times'] for k, x in s['lessons'].items()}, 'tests': len(s['tests'])}


async def clean(*tabs):
    for t in tabs:
        same('nothing went wrong in the page', [e for e in t.errors if 'net::ERR' not in e], [])
        same('no box of the browser\'s own', t.boxes, 0)


def contrast():
    """The search for texts that cannot be read, from the test of the page."""
    spec = importlib.util.spec_from_file_location('page', os.path.join(HERE, 'test-ui.py'))
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module.CONTRAST


async def main():
    async with House() as house:
        parts = {}

        def part(f):
            parts[f.__name__] = f
            return f

        @part
        async def without():
            """Where nobody has asked for it the page is as it was."""
            about = "[...document.querySelectorAll('#bm-help p')].filter(e => !e.hidden).map(e => [...e.childNodes].filter(x => !x.hidden).map(x => x.textContent).join('')).join(' ')"
            seen = "[...document.querySelectorAll('[data-family-if]')].map(e => getComputedStyle(e).display !== 'none')"
            a = await house.device(PAGE, server=False, before=has(ELSA, model('Sidan 45')))
            b = await house.device(PAGE, before=has(ELSA, model('Sidan 45')))
            for t in (a, b):
                same('what the page has saved itself is no news to it', await t.ev("(async was => { BM.save(); BM.store(); await new Promise(f => setTimeout(f)); return was.isConnected; })(document.querySelector('.bm-unit'))"), True)
                # A page that comes back out of the browser's history has not been told of what was done meanwhile.
                await t.ev(f"localStorage.setItem('blockmodellen.v1', JSON.stringify(Object.assign({STORE}, {{ solved: 33 }}))); dispatchEvent(new PageTransitionEvent('pageshow', {{ persisted: true }})); 1")
                await t.when(f'{STATS}[2] === 33', 'what was done meanwhile')
                await settings(t)
            same('no server: nothing of it is shown', [set(await a.js(seen)), await a.section()], [{False}, ''])
            ok('and what is said of where things are kept is true', 'sparas i den här webbläsaren, och skickas ingenstans. Vill' in await a.ev(about) and 'Familjen' not in await a.ev(about), await a.ev(about))
            same('a server: it is in the settings and in the help', set(await b.js(seen)), {True})
            ok('where the help says so too', 'skickas ingenstans om du inte väljer det. Vill' in await b.ev(about) and 'Under Familjen i Inställningar bjuder' in await b.ev(about), await b.ev(about))
            names = [await t.js("[...document.querySelectorAll('#bm-settings legend')].filter(e => e.getClientRects().length).map(e => e.textContent)") for t in (a, b)]
            same('it stands last, after what the page has for other devices', [names[0][-1], names[1]], ['Det du har gjort', names[0] + ['Familjen']])
            for t in (a, b):
                await t.click('[data-on-click="bm:reset"]')
                same('the question about beginning anew is as it was', await t.ev(QUESTION), 'Alla stjärnor, märken och dagar i rad tas bort. Namnet, inställningarna och dina egna modeller finns kvar.')
                await t.click('#bm-ask-no')
                await close(t)
                await rita(t)
                await t.click('#bm-own [data-do="remove"]')
                same('and the one about removing a model', await t.ev(QUESTION), '”Sidan 45” tas bort härifrån. Det går inte att ångra.')
                await t.click('#bm-ask-no')
                await bits(t, 1)
                await practise(t, 1)
                same('nothing is waiting to be sent', await t.js("(g => [g.shares, g.timer, g.running])(KVOT_FAMILY.inspect().games.blockmodellen)"), [False, False, False])
                same('and nobody else is asked anything', [u for u in t.asked if not u.startswith(house.origin)], [])
                same('what is kept is what always was', [sorted((await t.js(STORE)).keys()), sorted((await t.js('BM.inspect().shelf')).keys())],
                     [['badges', 'days', 'flags', 'last', 'lessons', 'open', 'run', 'settings', 'solved', 'streak', 'tests', 'tricky', 'types', 'v'], ['list', 'open']])
            await clean(a, b)

        @part
        async def together():
            """A child has practised on a tablet; a parent makes a family on a computer, and the child goes on there."""
            a = await house.device(PAGE, w=1200, h=900)
            link = await make(a, 'Pappa')
            b = await house.device(PAGE, w=820, h=1180, touch=True, before=has(ELSA, model('Sidan 45')))
            await join(b, link, new='Elsa', plays='Elsa')
            await a.now()
            await settings(a)
            same('it says who practises here', [await a.section(), await b.ev('KVOT_FAMILY.inspect().games.blockmodellen.who') != await a.ev('KVOT_FAMILY.inspect().games.blockmodellen.who')], ['Delas med familjen. Här spelar Pappa. Familjen …', True])
            await close(a)
            same('and what Elsa has done is not the parent\'s', await a.js(STATS), [0, 0, 0])
            await settings(a)
            await a.click('[data-family] button')
            await a.press('Byt vem som spelar')
            await a.press('Byt till Elsa')
            await a.when("document.querySelector('[data-family]').textContent.includes('Här spelar Elsa.')")
            await a.view('family')
            await a.shut()
            same('Elsa sits down at the computer: her name is there', await a.ev("document.getElementById('bm-set-name').value"), 'Elsa')
            await a.shot('settings.png')
            await close(a)
            same('her days, her stars and her problems, too', [await a.js(STATS), await a.js(NEXT)], [[1, 5, 14], ['Nästa lektion', 'Del och helhet: Så funkar det']])
            await rita(a)
            same('and her models', [await a.js(CARDS), await a.js(BOARD)], [['Sidan 45'], ['Sidan 45', 2]])
            same('the number keys are as each device has them', [await a.js(f'{STORE}.settings.pad'), await b.js(f'{STORE}.settings.pad')], ['auto', 'off'])
            await draw(a, 'Sidan 46', 3)
            await practise(a, 5)
            await rest(a, b)
            await step(a, b)
            same('what she does there is on the tablet', [await b.js(STATS), await b.js(MODELS)], [[2, 5, 19], [['Sidan 46', 3], ['Sidan 45', 2]]])
            await a.shot('computer.png')
            await rita(b)
            await b.shot('tablet.png')
            await clean(a, b)

        @part
        async def same_time():
            """Two devices without contact, on the same day: all of it is counted, and nothing twice."""
            a, b, _ = await pair(house)
            was = await counts(a)
            for t in (a, b):
                await t.offline()
            await practise(a, 5, missed=1)
            await practise(b, 5)
            await exam(b, 4)
            await exam(a, 4)
            mine, theirs = await counts(a), await counts(b)
            same('each has its own', [mine['solved'] > was['solved'], theirs['solved'] > was['solved'], mine['tests'], theirs['tests']], [True, True, 2, 2])

            def whole(x, y, z):
                """What there was, and what each has got since; a kind or a day may be new to one of them."""
                if isinstance(x, dict) or isinstance(y, dict):
                    x, y, z = x or {}, y or {}, z or {}
                    return {k: whole(x.get(k, 0), y.get(k, 0), z.get(k, 0)) for k in {**x, **y}}
                return x + y - z
            for t in (a, b):
                await t.offline(False)
            await step(a, b, a, b)
            want = whole(mine, theirs, was)
            same('both have all of it', [await counts(a), await counts(b)], [want, want])
            same('and it is shown', [await a.js(STATS), await b.js(STATS)], [[2, 5, want['solved']]] * 2)
            n = await house.puts(a)
            await step(a, b, a, b)
            same('then there is rest', await house.puts(a), n)
            await clean(a, b)

        @part
        async def models():
            """The tab Rita on two devices."""
            a, b, _ = await pair(house, None, model('Sidan 45', 2), model('Sidan 46', 3))
            for t in (a, b):
                await rita(t)
                same('the models are there', await t.js(CARDS), ['Sidan 45', 'Sidan 46'])
                await open_(t, 'Sidan 45')
            await bits(a, 3)
            await rest(a, b)
            await step(a, b)
            same('one that is on the board of both: what is drawn on the one is on the other', [await b.js(BOARD), await b.js(MODELS)], [['Sidan 45', 5], [['Sidan 45', 5], ['Sidan 46', 3]]])
            same('where it is kept, too', await b.js("JSON.parse(localStorage.getItem('blockmodellen.rita.v1')).list[0].own.rows[0].bits"), 5)
            same('and there is nothing to take back that somebody else has drawn', await b.ev("document.querySelector('#bm-own [data-do=\"undo\"]').disabled"), True)
            await bits(b, 1)
            await rest(b)
            await step(b, a)
            same('the next stroke is drawn on that one', [await a.js(BOARD), await a.js(MODELS)], [['Sidan 45', 6], [['Sidan 45', 6], ['Sidan 46', 3]]])
            same('and the keyboard is on the button it was on', await a.js("(e => [e.isConnected, e.dataset.what, e.dataset.d])(document.activeElement)"), [True, 'bits', '1'])

            # Both draw on the same one.
            await b.type('Sidan 45 b', '#bm-own-title')
            await bits(a, 1)
            await rest(a)
            await step(a, b)
            same('while somebody writes nothing is changed', [await b.js(BOARD), await b.js(MODELS), await b.ev('document.activeElement.id')], [['Sidan 45 b', 6], [['Sidan 45 b', 6], ['Sidan 46', 3]], 'bm-own-title'])
            await b.click('#bm-own [data-do="check"]')
            await b.when(f'{MODELS}.length === 3', 'it comes when she has written')
            await step(b, a)
            for t, on in ((a, ['Sidan 45', 7]), (b, ['Sidan 45 b', 6])):
                same('both drawings are there, on both', sorted(await t.js(MODELS)), [['Sidan 45', 7], ['Sidan 45 b', 6], ['Sidan 46', 3]])
            same('and each has the one it drew on its board', await b.js(BOARD), ['Sidan 45 b', 6])
            same('in the same order', await a.js(CARDS), await b.js(CARDS))

            # A blank one on the board, and a new one from elsewhere.
            await a.click('#bm-own [data-do="new"]')
            await draw(b, 'Sidan 47', 4)
            await rest(a, b)
            await a.click('#bm-own [data-do="check"]')
            await step(b, a)
            same('a blank model stays on the board, and is none of those in the list', [await a.js(BOARD), (await a.js(CARDS))[0], await a.js("document.querySelectorAll('.bm-own-card[aria-current]').length")], [['', 1], 'Sidan 47', 0])
            await bits(a, 1)
            same('what is drawn on it is one more', [(await a.js(CARDS))[:2], await a.js(MODELS)], [['Utan namn', 'Sidan 47'], await b.js(MODELS)])
            await a.click('#bm-own .bm-own-card[aria-current] + button')
            await a.click('#bm-ask-yes')
            await a.when(f"{CARDS}[0] === 'Sidan 47'")

            # What somebody else has written is text.
            await draw(a, '<img src=x onerror=__bad=1><b>fet</b>', 2)
            await rest(a, b)
            await step(a, b)
            same('a title is text, whatever is in it', [(await b.js(CARDS))[0], await b.ev("document.querySelectorAll('#bm-own img').length"), await b.ev('typeof __bad')], ['<img src=x onerror=__bad=1><b>fet</b>', 0, 'undefined'])

            # Taken away.
            await open_(b, 'Sidan 46')
            await a.click('#bm-own [data-do="remove"][aria-label="Ta bort Sidan 46"]')
            same('the question says where it goes', await a.ev(QUESTION), '”Sidan 46” tas bort. Det gäller på familjens alla enheter.')
            await a.click('#bm-ask-yes')
            await a.when(f"!{CARDS}.includes('Sidan 46')")
            await rest(a, b)
            await step(a, b)
            left = await a.js(CARDS)
            same('one that is taken away is gone, and another is on the board', [await b.js(CARDS), (await b.js(BOARD))[0] in left], [left, True])
            await bits(b, 1)
            await rest(b)
            await step(b, a)
            same('and does not come back with the next stroke', [await a.js(CARDS), len(left)], [left, 4])
            for _ in left:
                await b.click('#bm-own [data-do="remove"]')
                await b.click('#bm-ask-yes')
                await b.when("!document.querySelector('dialog[open]')")
            await rest(a, b)
            await step(b, a)
            for t in (a, b):
                same('when all are gone there is a blank one to draw on', [await t.js(CARDS), await t.js(BOARD)], [[], ['', 1]])
            await clean(a, b)

        @part
        async def lesson():
            """In the middle of something nothing is changed; what is left halfway can be gone on with on the other device."""
            a, b, _ = await pair(house, w=390, h=664, touch=True)
            await practise(b, 1)
            run = 'JSON.stringify([BM.inspect().run, BM.inspect().play])'
            before = await b.ev(run)
            await a.offline()       # there is room for one lesson under way: hers would be out of the way if this one were heard of before it is done
            await practise(a, 5)
            await a.offline(False)
            await step(a, b)
            same('in a problem: the same problem, and nothing new', [await b.ev(run) == before, await b.js(f'{STORE}.solved')], [True, 15])
            await quit_(b)
            await b.when(f'{STATS}[2] === 20', 'it comes when she has left the lesson')
            same('she can go on where she was', await b.js(NEXT), ['Fortsätt där du var', 'Jämförelse'])
            await b.shared('blockmodellen')
            await a.now()
            same('or on the other device', [await a.js(STATS), await a.js(NEXT)], [[2, 5, 20], ['Fortsätt där du var', 'Jämförelse']])
            await a.click('[data-on-click="bm:resume"]')
            await a.when("(s => s.run && s.run.i === 1 && s.play && !s.play.answered)(BM.inspect())")
            same('from the problem that comes next', await a.js('BM.inspect().run.items.length'), 1)
            await answer(a)
            for i in range(3):
                await next_(a, answer)
            await a.click('#bm-go')
            await a.when("BM.inspect().view === 'finish'")
            await a.click('[data-on-click="bm:home"]')
            await step(a, b)
            same('when it is done there, it is done here', [await b.js(STATS), (await b.js(NEXT))[0]], [[2, 5, 24], 'Nästa lektion'])
            await practise(b, 1)
            before = await b.ev(run)
            await practise(a, 5)
            await a.now()
            await b.now()
            same('in a lesson again: nothing new', await b.js(f'{STORE}.solved'), 25)
            await b.later(121)
            await b.now()
            same('one that has been left open for two minutes holds nothing up, and is as it was', [await b.js(f'{STORE}.solved'), await b.ev(run) == before], [30, True])
            await answer(b)
            await put_away(b)
            await a.now()
            same('what is done in a lesson is sent when the tablet is put away', [await a.js(STATS), await a.js(NEXT)], [[2, 5, 31], ['Fortsätt där du var', 'Jämförelse']])
            await a.click('[data-on-click="bm:resume"]')
            await a.when("(s => s.run && s.run.i === 2 && s.play && !s.play.answered)(BM.inspect())")
            await answer(a)
            await next_(a, answer)
            await put_away(a)
            await taken_up(b)
            same('when it is taken up again it goes on from where she has come meanwhile', await b.js("(s => [s.run.i, s.run.results.length, s.play.answered, s.store.solved])(BM.inspect())"), [4, 4, False, 33])
            await clean(a, b)

        @part
        async def two_screens():
            """A test that stands on the screen of both devices, or of two tabs: no answer is lost, and it is handed in once."""
            a, b, _ = await pair(house)
            at = "(s => [s.view, s.run && s.run.kind, s.run && s.run.i, s.run && Object.keys(s.run.answers).length])(BM.inspect())"
            field = "document.querySelector('.bm-answer-input').value"
            await b.go('#prov')
            await answers(b, 0, 2)
            await put_away(b)
            await a.now()
            await a.click('[data-on-click="bm:resume"]')
            await answers(a, 2, 2)
            await put_away(a)
            await taken_up(b)
            same('the answers that were given on the other one are there', [await b.js(at), await b.js("BM.inspect().run.answers")], [['lesson', 'test', 4, 4], {'0': 1, '1': 2, '2': 3, '3': 4}])
            await answers(b, 4, 1)
            await b.later(121)
            await b.now()
            await taken_up(a)
            same('and that of this one there', await a.js(at), ['lesson', 'test', 5, 5])
            await a.go('#jmf-4')
            await a.when("(s => s.run && s.run.kind === 'lesson')(BM.inspect())")
            await quit_(a)
            await step(a, b)
            same('a lesson is only looked at there: the test is what is under way on both', [await a.js(NEXT), await b.js(f'Object.keys({STORE}.open.answers).length')], [['Fortsätt där du var', 'Prov'], 5])
            await practise(a, 5, what='brak')
            await step(a, b)
            same('another one is done there, and nothing is under way: the test stays on the screen here', [await b.js(f'{STORE}.open'), await b.js(at)], [None, ['lesson', 'test', 5, 5]])
            await practise(a, 1, what='brak')
            await a.later(121)
            await step(a, b)
            same('and when one is begun there', [await b.js(f'{STORE}.open.kind'), await b.js(at)], ['practice', ['lesson', 'test', 5, 5]])
            await answers(b, 5, 1)
            await put_away(b)
            await a.later(121)
            await a.now()
            same('as does that lesson there', await a.js(at), ['lesson', 'practice', 1, 0])
            await quit_(a)
            await a.click('[data-on-click="bm:resume"]')
            await a.when("(s => s.run && s.run.kind === 'test' && s.run.i === 5)(BM.inspect())")
            same('and the test is what is under way', await a.ev(field), '6')
            await hand_in(a)
            await a.when("BM.inspect().view === 'finish'")
            await a.now()
            await taken_up(b)
            same('when it is handed in it is no longer on the screen of the other', await b.js(at), ['home', None, None, None])
            same('and is counted once', [(await counts(t))['tests'] for t in (a, b)], [2, 2])

            # The other one is a tab of the same browser, which has it on the screen, and asks whether it is to be handed in.
            await a.click('[data-on-click="bm:again"]')
            await answers(a, 0, 6)
            await a.click('#bm-go')
            await a.when("document.getElementById('bm-ask').open")
            two = await a.beside()
            await two.click('[data-on-click="bm:resume"]')
            await two.when("(s => s.run && s.run.kind === 'test' && s.run.i === 5)(BM.inspect())")
            await hand_in(two)
            await two.when("BM.inspect().view === 'finish'")
            was = await counts(two)
            await a.click('#bm-ask-yes')
            await a.when("BM.inspect().view === 'home'", 'the one tab sees that the other has handed it in')
            same('it is counted once, too', [was['tests'], await counts(two)], [3, was])

            # And one that has slept goes on from where the other has come.
            t = await house.tab(a.ctx, PAGE, '', dict(a.how, before=a.how['before'] + SLEEP))
            await practise(two, 1)
            await quit_(two)
            await t.when(f"{NEXT}[0] === 'Fortsätt där du var'")
            await t.ev('sleep(); 1')
            await two.click('[data-on-click="bm:resume"]')
            await two.when('(s => s.run && s.run.i === 1 && s.play && !s.play.answered)(BM.inspect())')
            await answer(two)
            await next_(two, answer)
            await t.click('[data-on-click="bm:resume"]')
            await t.when("BM.inspect().view === 'lesson'")
            same('a tab that has slept goes on from where the other has come', await t.js("(s => [s.run.i, s.run.results.length])(BM.inspect())"), [3, 3])
            await clean(a, b, two, t)

        @part
        async def anew():
            """To begin anew is to begin anew on all of them; what is done meanwhile is not lost."""
            a, b, _ = await pair(house, ELSA, model('Sidan 45'))
            await practise(b, 2)
            await quit_(b)
            await step(b, a)
            same('both have it', [(await a.js(STATS))[2], (await b.js(STATS))[2]], [16, 16])
            await b.offline()
            await settings(a)
            await a.click('[data-on-click="bm:reset"]')
            same('the question says where it goes', await a.ev(QUESTION), 'Alla stjärnor, märken och dagar i rad tas bort. Namnet, inställningarna och dina egna modeller finns kvar. Det gäller på familjens alla enheter.')
            await a.click('#bm-ask-yes')
            await a.when(f'{STATS}[2] === 0')
            await b.click('[data-on-click="bm:resume"]')
            await b.when("BM.inspect().view === 'lesson'")
            await answer(b)
            await quit_(b)
            await b.offline(False)
            await step(a, b, a)
            for t in (a, b):
                s = await t.js(STORE)
                same('there is what has been done since, and nothing else', [await t.js(STATS), s['days'], s['lessons'], len(s['tests']), s['streak']['count']], [[1, 0, 1], {day(): 1}, {}, 0, 1])
                same('and the name, the models', [s['settings']['name'], await t.js(MODELS)], ['Elsa', [['Sidan 45', 2]]])
            same('the lesson that was left halfway is where it was', (await b.js(NEXT))[0], 'Fortsätt där du var')
            await clean(a, b)

        @part
        async def link():
            """The link to another device, where there is a family too."""
            a, b, _ = await pair(house)
            old = await house.device(PAGE, server=False, before=has({'solved': 3, 'days': {day(-5): 3}, 'lessons': {'brak-1': {'stars': 1, 'times': 1}}, 'last': 'brak-1'}))

            async def link_of(t):
                await settings(t)
                await t.click('[data-on-click="bm:move"]')
                url = await t.ev("document.getElementById('bm-link-url').value")
                await close(t)
                return '#' + url.split('#')[1]

            async def read(t, at):
                await t.go(at)
                await t.click('#bm-ask-yes')
                await t.when("!document.querySelector('dialog[open]')")
            await practise(a, 5)
            at = await link_of(a)
            await step(a)
            await read(b, at)
            await step(b, a, b)
            for t in (a, b):
                same('what the family has already is not counted once more', [await t.js(STATS), await t.js(f'{STORE}.days')], [[2, 5, 19], {day(-1): 14, day(): 5}])
            await read(b, await link_of(old))
            await step(b, a, b)
            for t in (a, b):
                same('what only the link has comes to all', [await t.js(STATS), await t.js(f'{STORE}.days')], [[2, 6, 22], {day(-5): 3, day(-1): 14, day(): 5}])
            await clean(a, b, old)

        @part
        async def tabs():
            """Two tabs of one device, and another device: nothing is lost and nothing comes twice."""
            a, b, _ = await pair(house, ELSA, model('Sidan 45'))
            two = await a.beside()
            await practise(a, 1)
            await practise(two, 5, what='brak')
            same('what is done in the one is not undone in the other', await a.js(f'{STORE}.solved'), 20)
            await a.click('#bm-go')
            await a.when('BM.inspect().run.i === 1')
            await answer(a)
            await quit_(a)
            await two.when(f'{STATS}[2] === 21', 'the other tab shows it by itself')
            for t in (a, two):
                await rita(t)
            await bits(a, 1)
            await two.when(f'{BOARD}[1] === 3', 'a stroke in the one is seen in the other')
            await a.later(-600)     # a has just drawn, however long this takes here
            await two.type('Sidan 45, igen', '#bm-own-title')
            await bits(a, 2)
            await two.click(MORE)
            await two.when(f'{MODELS}.length === 2')
            same('both draw on the same one at the same time: then there are two', sorted(await two.js(MODELS)), [['Sidan 45', 5], ['Sidan 45, igen', 4]])
            await a.later(600)
            await rest(a, two)
            await step(a, two, b, a, two, b)
            for t in (a, two, b):
                same('all of it in every tab', [await t.js(f'{STORE}.solved'), sorted(await t.js(MODELS))], [21, [['Sidan 45', 5], ['Sidan 45, igen', 4]]])
            await open_(two, 'Sidan 45')
            await a.click('#bm-own [data-do="remove"][aria-label="Ta bort Sidan 45"]')
            await bits(two, 1)
            await a.click('#bm-ask-yes')
            await a.when("!document.querySelector('dialog[open]')")
            for t in (a, two):
                same('a model that is drawn on in one tab while the other asks whether it is to go stays', sorted(await t.js(MODELS)), [['Sidan 45', 6], ['Sidan 45, igen', 4]])
            await a.click('#bm-own [data-do="remove"][aria-label="Ta bort Sidan 45"]')
            await a.click('#bm-ask-yes')
            await two.when(f"!{CARDS}.includes('Sidan 45')", 'one that goes in the one tab goes in the other')
            same('where another one is on the board', await two.js(BOARD), ['Sidan 45, igen', 4])

            # A blank one on the board of the one, and a new one from the other.
            await a.click('#bm-own [data-do="new"]')
            await a.when(f"{BOARD}[0] === ''")
            await a.ev('document.activeElement.blur(); 1')
            await draw(two, 'Sidan 46', 3)
            await a.when(f"{CARDS}[0] === 'Sidan 46'")
            same('a blank model stays on the board, and is none of those in the list', [await a.js(BOARD), await a.js("document.querySelectorAll('.bm-own-card[aria-current]').length")], [['', 1], 0])
            await bits(a, 1)
            await two.when(f"{CARDS}[0] === 'Utan namn'")
            same('what is drawn on it is one more', [await two.js(CARDS), await two.js(BOARD)], [['Utan namn', 'Sidan 46', 'Sidan 45, igen'], ['Sidan 46', 3]])

            # The list waits while a draws, however long that takes here.
            await a.later(-600)
            await two.click('#bm-own [data-do="remove"][aria-label="Ta bort Sidan 46"]')
            await two.click('#bm-ask-yes')
            await a.when(f"!{MODELS}.some(m => m[0] === 'Sidan 46')", 'the one tab hears what goes in the other')
            await a.click('#bm-own [data-do="remove"][aria-label="Ta bort Sidan 46"]')
            same('nothing is asked about a model that is gone', await a.ev("!!document.querySelector('dialog[open]')"), False)
            await a.later(606)
            await a.when(f"!{CARDS}.includes('Sidan 46')", 'it goes from the list, too')
            await clean(a, two, b)

        @part
        async def unheard():
            """Two tabs that save at the same time: what the one does comes out as if there were no other, and of the other's nothing goes."""
            begun = has({**ELSA, 'lessons': {**ELSA['lessons'], 'annan': {'stars': 0, 'times': 0}}}, model('Sidan 45', 2, **{'A': 12, 'A.b': '?'}), model('Den andras'))
            a = await house.device(PAGE, server=False, before=begun + OTHER)
            b = await house.device(PAGE, server=False, before=begun)
            more = await house.device(PAGE, server=False, before=has({'solved': 3, 'days': {day(-5): 3}, 'lessons': {'brak-1': {'stars': 1, 'times': 1}}, 'last': 'brak-1'}))
            await settings(more)
            await more.click('[data-on-click="bm:move"]')
            moved = '#' + (await more.ev("document.getElementById('bm-link-url').value")).split('#')[1]
            drawn = await more.ev(f"'#rita=' + BM_OWN.encode({json.dumps(model('Från en länk', 3))})")
            for t in (a, b):
                await t.ev('BM.test.seed(7); if (window.other) other.on = true; 1')     # the same problems in both
                await settings(t)
                for what in ('[name="bm-pron"][value="han"]', '[name="bm-pad"][value="on"]', '[name="bm-speech"]'):
                    await t.click(f'#bm-settings {what}')
                await t.type('Else', '#bm-set-name')
                await close(t)
                await t.click('[data-tab="train"]')
                for seg, value in (('way', 'draw'), ('level', 2), ('way', 'solve')):
                    await t.click(f'[data-seg="{seg}"][data-value="{value}"]')
                await practise(t, 1)
                await quit_(t)
                await t.click('[data-on-click="bm:restart"]')
                await practise(t, 5, missed=2)
                await exam(t, 4)
                await practise(t, 3, what='jmf-4')
                await rita(t)
                await open_(t, 'Sidan 45')
                await t.type('Sidan 45 b', '#bm-own-title')
                await t.type('6', '#bm-own-answer')
                await t.click('#bm-own [data-do="answer"]')
                await t.when('BM.inspect().store.flags.own', 'the answer is right')
                await bits(t, 1)
                await draw(t, 'Sidan 46', 3)
                await draw(t, 'Sidan 47', 2)
                await t.click('#bm-own [data-do="remove"][aria-label="Ta bort Sidan 46"]')
                await t.click('#bm-ask-yes')
                await t.when(f"!{CARDS}.includes('Sidan 46')")
                await t.go(drawn)
                await t.when(f"{BOARD}[0] === 'Från en länk'")
                await t.go(moved)
                await t.click('#bm-ask-yes')
                await t.when("!document.querySelector('dialog[open]')")

            async def kept(t):
                s, shelf = await t.js("['blockmodellen.v1', 'blockmodellen.rita.v1'].map(k => JSON.parse(localStorage.getItem(k)))")
                return [s['lessons']['annan'].pop('times'), next(e['own'] for e in shelf['list'] if e['own']['title'] == 'Den andras').pop('answer')], s, [e['own'] for e in shelf['list']]
            (theirs, *mine), (_, *alone) = await kept(a), await kept(b)
            same('all that the other tab has done is there', theirs, await a.js("[other.saves['blockmodellen.v1'], other.saves['blockmodellen.rita.v1']]"))
            ok('and that is a good deal', theirs[0] > 100 and theirs[1] > 100, theirs)
            for what, x, y in zip(('what has been done', 'the models'), mine, alone):
                same(f'{what}: as if there were no other tab', x, y)
            same('it is a good deal, too', [alone[0]['solved'], len(alone[0]['tests']), len(alone[1])], [30, 2, 4])
            await settings(a)
            await a.click('[data-on-click="bm:reset"]')
            await a.ev("(s => { other.on = false; s.settings.level = 3; localStorage.setItem('blockmodellen.v1', JSON.stringify(s)); })(JSON.parse(localStorage.getItem('blockmodellen.v1'))); 1")
            await a.click('#bm-ask-yes')
            same('a reset leaves the settings as the other tab has them', await a.js(f'[{STORE}.solved, {STORE}.settings.level]'), [0, 3])

            # The family link looks and writes, too.
            d = await house.device(PAGE, before=begun + OTHER)
            await d.ev('other.on = true; 1')
            await make(d, 'Elsa', plays='Elsa')
            await d.now()
            await d.ev('other.on = false; 1')
            await d.now()
            theirs, saves = (await kept(d))[0], await d.js("[other.saves['blockmodellen.v1'], other.saves['blockmodellen.rita.v1']]")
            same('nor does the family link undo what another tab has just done', theirs, saves)
            ok('and that is a good deal, too', theirs[0] > 20 and theirs[1] > 20, theirs)
            await clean(a, b, more, d)

        @part
        async def hands():
            """Whatever somebody is in the middle of stays as it is; then what is new comes."""
            a, b, _ = await pair(house, None, model('Sidan 45'))
            await a.click('[data-tab="train"]')

            async def waits(what, done):
                level = f'{STORE}.settings.level'
                was = await b.js(level)
                await a.click(f'[data-seg="level"][data-value="{was % 3 + 1}"]')
                await step(a, b)
                same(f'{what}: nothing is changed', await b.js(level), was)
                await done()
                await b.now()
                same(f'{what}, and then: it comes', await b.js(level), was % 3 + 1)
            x, y = await b.spot('.bm-unit-head')

            async def finger(what):
                await b.call('Input.dispatchMouseEvent', {'type': what, 'x': x, 'y': y, 'button': 'left', 'clickCount': 1})
            await finger('mousePressed')
            await waits('a finger on the page', lambda: finger('mouseReleased'))
            await settings(b)
            await b.click('[data-on-click="bm:reset"]')
            await waits('a question', lambda: b.click('#bm-ask-no'))
            await b.click('#bm-set-name')
            await b.later(121)
            await b.call('Input.insertText', {'text': 'Els'})
            await waits('a word that is written without a press', lambda: b.key('Enter'))
            same('it is still what was written', await b.ev("document.getElementById('bm-set-name').value"), 'Els')
            await b.type('Elsa', '#bm-set-name')
            await b.later(121)
            level = await b.js(f'{STORE}.settings.level') % 3 + 1
            await a.click(f'[data-seg="level"][data-value="{level}"]')
            await step(a, b)
            same('half a name that has been left for two minutes holds nothing up, and is as it was', await b.js(f"[{STORE}.settings.level, {STORE}.settings.name, document.getElementById('bm-set-name').value]"), [level, 'Els', 'Elsa'])
            await close(b)
            await rita(b)
            await b.click('#bm-own [data-do="menu"]')
            await waits('a menu', lambda: b.key('Escape'))
            await b.type('Kalle', '#bm-own .bm-shape .bm-nameinput')
            await rest(b)
            await waits('the name of a block', lambda: b.click('#bm-own [data-do="check"]'))
            await bits(b, 1)
            await b.later(-600)     # just now, however long this takes here
            await waits('something just drawn', lambda: b.later(606))
            await b.type('7', '#bm-own-answer')
            await b.click('#bm-own [data-do="check"]')

            async def look():
                await b.click('#bm-own [data-do="answer"]')
                await rest(b)
            await waits('an answer that has not been looked at', look)
            await b.click('#bm-own [data-mode="write"]')
            await b.click('#bm-own .bm-board [data-slot]')
            await b.when("!!document.querySelector('#bm-own .bm-board input[data-do=\"value\"]')")
            await b.ev('document.activeElement.blur(); 1')
            await rest(b)
            await waits('a number that is being written on the drawing', lambda: b.click('#bm-own .bm-board [data-do="done"]'))

            # Left open, and nobody has touched it for two minutes.
            await b.click('[data-on-click="bm:badges"]')
            await practise(a, 1, missed=1)
            await quit_(a)
            await a.now()
            await b.now()
            tiles = "[...document.querySelectorAll('.bm-tile-big')].map(e => Number(e.textContent))"
            same('how it is going is looked at: nothing is changed', await b.js(tiles), [0, 0, 0])
            await b.later(121)
            await b.now()
            same('two minutes later it is as it is', await b.js(tiles), [1, 0, 1])
            await close(b)
            await b.click('[data-tab="train"]')
            await practise(a, 1, missed=1, what='brak')
            await quit_(a)
            await a.now()
            await b.now()
            same('the practice shows what has come', await b.js("[...document.querySelectorAll('.bm-type-stat')].filter(e => e.textContent.startsWith('0 av 1')).length"), 2)
            same('and what has been taken in is kept', await b.js("[JSON.parse(localStorage.getItem('blockmodellen.v1')).solved, JSON.parse(localStorage.getItem('blockmodellen.rita.v1')).list[0].own.rows[0].bits]"), [2, 3])
            await clean(a, b)

        @part
        async def by_itself():
            """Nobody presses anything: it comes when the page is looked at again."""
            a, b, _ = await pair(house, None, model('Sidan 45'))
            here = "document.querySelector('.bm-node[data-id=\"jmf-4\"]')"
            await b.hide()
            await a.later(31)      # nothing has been shared for a while
            await practise(a, 3, what='jmf-4')
            await a.shared('blockmodellen')
            await b.later(11)
            await b.ev(f"{here}.scrollIntoView({{ block: 'center' }}); {here}.focus(); 1")
            at, high = await b.js(f"[{here}.getBoundingClientRect().top, document.querySelector('.bm-next').offsetHeight]")
            await b.hide(False)
            await b.when(f'{STATS}[2] === 3', 'the problems are counted')
            now, higher = await b.js(f"[{here}.getBoundingClientRect().top, document.querySelector('.bm-next').offsetHeight]")
            ok('what is looked at stays where it was, though what is above it has another height', abs(now - at) < 2 and high != higher, [at, now, high, higher])
            same('and the keyboard, on a lesson that is done', await b.js(f'[document.activeElement === {here}, {here}.dataset.state]'), [True, 'done'])

            await rita(a)
            await a.later(31)
            await bits(a, 1)
            await rest(a)
            await a.shared('blockmodellen')
            await b.now()
            same('a stroke goes by itself, too', await b.js(MODELS), [['Sidan 45', 3]])

            # The settings are open: they show what comes, but nobody's half a word goes.
            await settings(b)
            await settings(a)
            await a.click('input[name="bm-pron"][value="han"]')
            await a.now()
            await b.now()
            same('the settings show what the others have chosen', await b.js("[...document.querySelectorAll('input[name=\"bm-pron\"]')].filter(e => e.checked).map(e => e.value)"), ['han'])
            await a.click('input[name="bm-pron"][value="hon"]')
            await a.now()
            await b.type('Els', '#bm-set-name')
            await b.now()
            await b.later(31)
            same('a name half typed: nothing is changed', await b.js(f"[document.getElementById('bm-set-name').value, {STORE}.settings.pron]"), ['Els', 'han'])
            await b.key('Tab')
            await b.when(f"{STORE}.settings.pron === 'hon'", 'it comes when it is typed')
            await b.shared('blockmodellen')
            await a.now()
            same('and the name is on both', [await a.ev("document.getElementById('bm-set-name').value"), await b.js(f'{STORE}.settings.name')], ['Els', 'Els'])
            await clean(a, b)

        @part
        async def person():
            """Somebody else practises here now, and then Elsa again."""
            a = await house.device(PAGE, before=has(ELSA, model('Sidan 45')))
            await practise(a, 1)
            await quit_(a)
            await make(a, 'Elsa', plays='Elsa')
            await turn(a, 'Bo', first=True)
            s = await a.js(STORE)
            same('Bo begins from the beginning', [await a.js(STATS), s['settings']['name'], s['open'], await a.js(MODELS), await a.ev("!!document.querySelector('.bm-next.is-welcome')")], [[0, 0, 0], '', None, [], True])
            same('with the number keys as the device has them', s['settings']['pad'], 'off')
            await practise(a, 5)
            await rita(a)
            await draw(a, 'Bos', 4)
            await rest(a)
            await turn(a, 'Elsa')
            await a.click('[data-tab="path"]')
            same('Elsa goes on where she was', await a.js(NEXT), ['Fortsätt där du var', 'Jämförelse'])
            await rita(a)
            same('Elsa has what she had', [await a.js(STATS), await a.js(f'{STORE}.settings.name'), await a.js(MODELS), await a.js(BOARD)], [[2, 5, 15], 'Elsa', [['Sidan 45', 2]], ['Sidan 45', 2]])
            await turn(a, 'Bo')
            same('and Bo what he has done', [await a.js(STATS), await a.js(MODELS), await a.js(BOARD)], [[1, 0, 5], [['Bos', 4]], ['Bos', 4]])

            # What was drawn on a board that is blank again is not for the next one to have back.
            await a.click('#bm-own [data-do="new"]')
            await bits(a, 1)
            await a.click(MORE.replace('data-d="1"', 'data-d="-1"'))
            await a.when(f'{BOARD}[1] === 1')
            same('it can be undone', await a.ev(f'{UNDO}.disabled'), False)
            await turn(a, 'Elsa')
            same('but not by her: her own model is on the board', [await a.ev(f'{UNDO}.disabled'), await a.js(BOARD)], [True, ['Sidan 45', 2]])

            # The browser's Forward brings a lesson up under the family's dialog.
            await a.click('[data-tab="path"]')
            await a.click('[data-on-click="bm:resume"]')
            await a.when("BM.inspect().view === 'lesson'")
            await quit_(a)
            hers = await counts(a)
            await settings(a)
            await a.click('[data-family] button')
            await a.view('family')
            await a.ev('history.forward(); 1')
            await a.when("BM.inspect().view === 'lesson'")
            await a.press('Byt vem som spelar')
            await a.press('Byt till Bo')
            await a.when("BM.inspect().view === 'home'", 'her lesson is not his')
            await a.view('family')
            await a.shut()
            same('he has what is his', [await a.js(STATS), await a.js(f'{STORE}.open')], [[1, 0, 5], None])
            await turn(a, 'Elsa')
            same('and she what is hers', [await counts(a), await a.js(NEXT)], [hers, ['Fortsätt där du var', 'Jämförelse']])
            await clean(a)

        @part
        async def turned():
            """One tab says that somebody else practises here, and another is in the middle of something: it is not counted as theirs."""
            more = await house.device(PAGE, server=False, before=has({'solved': 3, 'days': {day(-5): 3}, 'lessons': {'brak-1': {'stars': 1, 'times': 1}}, 'last': 'brak-1'}))
            await settings(more)
            await more.click('[data-on-click="bm:move"]')
            moved = '#' + (await more.ev("document.getElementById('bm-link-url').value")).split('#')[1]
            a = await house.device(PAGE, before=has(ELSA, model('Sidan 45', 2, **{'A': 12, 'A.b': '?'})))
            await make(a, 'Elsa', plays='Elsa')
            two = await a.beside()
            LEFT = "(s => [s.view, !!s.run, location.hash, !!document.querySelector('dialog[open]')])(BM.inspect())"
            KEPT = "(([s, shelf]) => [s.solved, s.lessons, s.tests, [s.settings.name, s.settings.level, s.settings.way, s.days, s.flags], s.open, shelf.list.map(e => [e.own.title, e.own.rows[0].bits])])(['blockmodellen.v1', 'blockmodellen.rita.v1'].map(k => JSON.parse(localStorage.getItem(k))))"
            ALL = "(([s, shelf]) => [Object.assign(s, { mark: 0 }), Object.assign(s.open || {}, { day: 0 }), shelf.list.map(e => [e.day, e.own])])(['blockmodellen.v1', 'blockmodellen.rita.v1'].map(k => JSON.parse(localStorage.getItem(k))))"
            await practise(a, 2)
            await turn(two, 'Bo', first=True)
            await a.when("BM.inspect().view === 'home'", 'the lesson is left when somebody else practises here')
            same('with all that was open', await a.js(LEFT), ['home', False, '#trana', False])
            same('and Bo begins from the beginning', [await a.js(STATS), await a.js(KEPT)], [[0, 0, 0], [0, {}, [], ['', 1, 'solve', {}, {}], None, []]])
            await practise(a, 1)
            await quit_(a)
            await turn(two, 'Elsa')
            await a.when(f'{STATS}[2] === 16', 'Elsa has what she had')
            await settings(a)
            await a.type('Elsa M', '#bm-set-name')
            await turn(two, 'Bo')
            await a.when(f"{STATS}[2] === 1 && !document.querySelector('dialog[open]')", 'the settings are closed')
            same('a name half typed is not that of the other', await a.js(f'{STORE}.settings.name'), '')
            await turn(two, 'Elsa')
            await a.when(f'{STATS}[2] === 16')
            same('and can go on where she was', [await a.js(STATS), await a.js(NEXT)], [[2, 5, 16], ['Fortsätt där du var', 'Jämförelse']])
            await rita(a)
            await bits(a, 1)
            await a.type('6', '#bm-own-answer')
            await a.later(-600)     # a has just drawn, however long this takes here
            await turn(two, 'Bo')
            await a.when(f'{BOARD}[1] === 1', 'what she drew just now is not on the board of the other')
            await a.click(MORE)
            await a.when(f'{BOARD}[1] === 2')
            same('and not among his models', [await a.js(BOARD), await a.js(MODELS), (await a.js(KEPT))[5]], [['', 2], [], [['', 2]]])
            await a.later(600)
            await turn(two, 'Elsa')
            await a.when(f'{BOARD}[1] === 3', 'hers is there again')
            same('as she left it', [await a.js(BOARD), await a.js(MODELS)], [['Sidan 45', 3], [['Sidan 45', 3]]])
            await a.click('#bm-own [data-do="new"]')
            await turn(two, 'Bo')
            await a.when(f'{BOARD}[1] === 2', 'his is on the board where hers was a blank one')
            await letter(a, 'x')     # the keyboard was in the name of hers
            same('what she goes on writing is not the name of his', [await a.js(BOARD), (await a.js(KEPT))[5]], [['', 2], [['', 2]]])
            await turn(two, 'Elsa')
            await a.when(f"{BOARD}[0] === 'Sidan 45'")
            await turn(two, 'Bo')
            bo = await two.js(ALL)
            await turn(two, 'Elsa')

            # A tab that has slept meanwhile, and in which somebody presses before it has been told: what is done is nobody's, and the tab sees it then.
            async def slept(what, begin, end):
                t = await house.tab(a.ctx, PAGE, '', dict(a.how, before=a.how['before'] + SLEEP))
                await begin(t)
                await t.offline()
                hers = await two.js(ALL)
                await t.ev('sleep(); 1')
                await turn(two, 'Bo')
                await end(t)
                await t.when(f'{STATS}[2] === 1', f'{what}: the tab shows what is his')
                if await t.ev("document.getElementById('bm-own').hidden"):
                    await t.click('[data-tab="own"]')
                same(f'{what}: his model is on the board', await t.js(BOARD), ['', 2])     # looked at before BM.inspect(), which reads the models anew
                await t.when("(s => s.view === 'home' && !s.run)(BM.inspect()) && !document.querySelector('dialog[open]')", f'{what}: the tab is at home')
                same(f'{what}: nothing of it is with what is his', await two.js(ALL), bo)
                await turn(two, 'Elsa')
                same(f'{what}: and she has all that was hers', await two.js(ALL), hers)
                await clean(t)
                await t.close()

            async def right(t):
                await t.type(str(await t.js('BM.inspect().play.answer')).replace('.', ','), '.bm-answer-input')
                await t.key('Enter')

            async def last(t):
                """All of a lesson but for the last press."""
                await t.go('#jmf-4')
                await t.when("BM.inspect().view === 'lesson'")
                n = await t.js('BM.inspect().run.count')
                for i in range(n):
                    await t.when(f'(s => s.run && s.run.i === {i} && s.play && !s.play.answered)(BM.inspect())')
                    await answer(t)
                    if i < n - 1:
                        await t.click('#bm-go')

            async def test(t):
                await t.go('#prov')
                await t.when("(s => s.run && s.run.kind === 'test')(BM.inspect())")
                await t.type(str(await t.js('BM.inspect().play.answer')).replace('.', ','), '.bm-answer-input')
                for i in range(5):
                    await t.click('#bm-go')
                    await t.when(f'BM.inspect().run.i === {i + 1}')
                await t.click('#bm-go')
                await t.when("document.getElementById('bm-ask').open")

            async def named(t):
                await settings(t)

            async def name(t):
                await t.type('Elsa Maria', '#bm-set-name')
                await t.key('Enter')

            async def answered(t):
                await rita(t)
                await t.type('4', '#bm-own-answer')

            async def asks(t):
                await settings(t)
                await t.click('[data-on-click="bm:reset"]')
                await t.when("document.getElementById('bm-ask').open")

            async def brought(t):
                await t.go(moved)
                await t.when("document.getElementById('bm-ask').open")
            await slept('an answer', lambda t: practise(t, 1, what='brak'), right)
            await slept('the end of a lesson', last, lambda t: t.click('#bm-go'))
            await slept('a test', test, lambda t: t.click('#bm-ask-yes'))
            await slept('a name', named, name)
            await slept('a reset', asks, lambda t: t.click('#bm-ask-yes'))
            await slept('how hard it is to be', lambda t: t.click('[data-tab="train"]'), lambda t: t.click('[data-seg="level"][data-value="2"]'))
            await slept('how it is to be practised', lambda t: t.click('[data-tab="train"]'), lambda t: t.click('[data-seg="way"][data-value="draw"]'))
            await slept('the next page', lambda t: t.go('#delhel-1'), lambda t: t.click('#bm-go'))
            await slept('what a link brings', brought, lambda t: t.click('#bm-ask-yes'))
            await slept('a model with its answer', answered, lambda t: t.click('#bm-own [data-do="answer"]'))
            await slept('a stroke', rita, lambda t: t.click(MORE))
            await slept('a new model', rita, lambda t: t.click('#bm-own [data-do="new"]'))
            await slept('a stroke when the tab has just been told', rita, lambda t: t.ev(f"""(() => {{
              wake();
              dispatchEvent(new Event('storage'));
              document.querySelector('{MORE}').click();
              return 1;
            }})()"""))
            # Told twice before it has come to it: that he is the one, and at once that he has done something.
            await slept('two things at a time', lambda t: practise(t, 1, what='brak'), lambda t: t.ev("""(() => {
              wake();
              const k = 'blockmodellen.v1';
              for (const more of ['', ' ']) { localStorage.setItem(k, localStorage.getItem(k) + more); dispatchEvent(new Event('storage')); }
              return 1;
            })()"""))

            # But the number keys and the voice are the device's.
            for name, press, want in (('pad', '[name="bm-pad"][value="on"]', 'on'), ('speech', '[name="bm-speech"]', False)):
                t = await house.tab(a.ctx, PAGE, '', dict(a.how, before=a.how['before'] + SLEEP))
                await settings(t)
                await t.offline()
                await t.ev('sleep(); 1')
                await turn(two, 'Bo')
                await t.click(f'#bm-settings {press}')
                await t.when("!document.querySelector('dialog[open]')")
                same(f'{name}: as it is chosen, whoever practises', await two.js(f"[{STORE}.settings.{name}, {STORE}.solved]"), [want, 1])
                await turn(two, 'Elsa')
                same(f'{name}: for her, too', await two.js(f'{STORE}.settings.{name}'), want)
                await clean(t)
                await t.close()
            await clean(a, two)

        @part
        async def not_heard():
            """Tabs in the middle of something since before there was a family: one that hears of it, and one that sleeps until somebody else practises here."""
            a = await house.device(PAGE, before=has(ELSA, model('Sidan 45')))
            awake, asleep = [await house.tab(a.ctx, PAGE, '', dict(a.how, before=a.how['before'] + SLEEP)) for _ in range(2)]
            for t, what in ((asleep, 'brak'), (awake, 'jmf')):
                await practise(t, 1, what=what)
                await t.when('(s => s.run && s.run.i === 1 && s.play && !s.play.answered)(BM.inspect())')
                if t is asleep:
                    await t.offline()
                    await t.ev('sleep(); 1')
            await make(a, 'Elsa', plays='Elsa')
            await answer(awake)
            same('it is she who practises here: her lesson goes on, and is counted', [await awake.js('BM.inspect().run.results.length'), await a.js(f'{STORE}.solved')], [2, 17])
            await turn(a, 'Bo', first=True)
            await awake.when("BM.inspect().view === 'home'")
            await asleep.type(str(await asleep.js('BM.inspect().play.answer')).replace('.', ','), '.bm-answer-input')
            await asleep.key('Enter')
            await asleep.when("BM.inspect().view === 'home'", 'somebody else does: it is left')
            same('and nothing of it is his', [await a.js(STATS), await a.js(f'{STORE}.open')], [[0, 0, 0], None])
            await turn(a, 'Elsa')
            same('she has all that was hers', await a.js(f'{STORE}.solved'), 17)
            await clean(a, awake, asleep)

        @part
        async def another():
            """A device that has been in another family, and one where an older copy of the page has saved the models."""
            a = await house.device(PAGE)
            b = await house.device(PAGE)
            await join(b, await make(a, 'Pappa'), new='Elsa')
            await b.now()
            await settings(b)
            await b.click('[data-family] button')
            await b.press('Lämna familjen …')
            await b.press('Lämna')
            await b.view('told')
            await b.shut()
            await close(b)
            a2 = await house.device(PAGE, before=has(ELSA, model('Sidan 45')))
            await join(b, await make(a2, 'Elsa', plays='Elsa'), 'Elsa')
            await b.when('(g => g.at && !g.running)(KVOT_FAMILY.inspect().games.blockmodellen)', 'the first round')
            same('all that is Elsa\'s in the new family is there', [await b.js(STATS), await b.js(MODELS)], [[1, 5, 14], [['Sidan 45', 2]]])
            await rita(b)
            await draw(b, 'Sidan 46', 3)
            await rest(b)
            await step(b, a2)
            same('and what she draws there comes to the others', await a2.js(MODELS), [['Sidan 46', 3], ['Sidan 45', 2]])
            await b.ev("(s => { delete s.mark; s.list[0].own.rows[0].bits = 5; localStorage.setItem('blockmodellen.rita.v1', JSON.stringify(s)); })(JSON.parse(localStorage.getItem('blockmodellen.rita.v1'))); 1")
            await b.reload()
            await step(b, a2, b)
            for t in (a2, b):
                same('models without a mark are hers all the same', sorted(await t.js(MODELS)), [['Sidan 45', 2], ['Sidan 46', 3], ['Sidan 46', 5]])
            await clean(a, b, a2)

        @part
        async def address():
            """An invitation that is opened in the page, wherever one is in it."""
            a = await house.device(PAGE)
            link = await make(a, 'Pappa')
            b = await house.device(PAGE)
            await practise(b, 1)
            await b.go('#' + link.split('#')[1])
            await b.view('invited')
            same('the lesson is left as with Back, the key is not in the address', [await b.js('BM.inspect().view'), await b.ev('location.hash')], ['home', ''])
            await b.press('Gå med')
            await b.view('who')
            await b.type('Elsa')
            await b.press('Klar')
            await b.view('plays')
            await b.press('Elsa')
            await b.view('family')
            await b.shut()
            same('and can be gone on with', await b.js(NEXT), ['Fortsätt där du var', 'Jämförelse'])
            c1 = await house.device(PAGE, '#' + link.split('#')[1])
            await c1.view('invited')
            same('the page opened with it asks, too', [await c1.js('BM.inspect().view'), await c1.ev('location.hash')], ['home', ''])
            await b.go('#rita')
            await b.when("BM.inspect().tab === 'own'")
            await b.go('#jmf-2')
            await b.when("BM.inspect().view === 'lesson'")
            same('the page\'s own addresses are as they were', await b.js('BM.inspect().run.id'), 'jmf-2')
            await clean(a, b, c1)

        @part
        async def readable():
            """The section and the dialog in light and dark, and on small windows."""
            scan = contrast()
            a = await house.device(PAGE, w=1100, h=1000, before=has(ELSA, model('Sidan 45')))

            async def read(what, sel):
                for theme in ('light', 'dark'):
                    await a.ev(f"document.documentElement.setAttribute('data-theme', '{theme}'); 1")
                    r = await a.js(f"{scan}('{sel}')")
                    ok(f'{what}, {theme}: texts are measured', r['n'] > 2, r['n'])
                    same(f'{what}, {theme}: all can be read', [r['bad'], r['unknown']], [[], []])
                    await a.shot(f'{what.replace(" ", "-")}-{theme}.png')
            await settings(a)
            await a.ev("document.querySelector('[data-family]').scrollIntoView({ block: 'center' }); 1")
            await read('the settings', '#bm-settings')
            await a.click('[data-family] button')
            await a.view('start')
            await read('the first view', '.kvf-dialog')
            await a.press('Skapa en familj')
            await a.type('Elsa')
            await a.press('Skapa')
            await a.view('plays')
            await read('who practises here', '.kvf-dialog')
            await a.press('Elsa')
            await a.view('invite')
            same('there is a code for a camera', await a.js("(r => [r.width > 150, Math.abs(r.width - r.height) < 1])(document.querySelector('.kvf-dialog .kvf-qr svg').getBoundingClientRect())"), [True, True])
            await a.press('Tillbaka')
            await a.view('family')
            await read('the family', '.kvf-dialog')
            for w, h in ((320, 568), (667, 325), (390, 664)):
                await a.size(w, h, True)
                box = await a.js("(d => { const r = d.getBoundingClientRect(), b = d.querySelector('.kvf-body'); return [r.left >= 0, r.top >= 0, r.right <= innerWidth, r.bottom <= innerHeight, b.scrollWidth <= b.clientWidth, document.documentElement.scrollWidth <= innerWidth]; })(document.querySelector('.kvf-dialog'))")
                same(f'{w} × {h}: the dialog is within the window', box, [True] * 6)
                same(f'{w} × {h}: a finger can press what is in it', await a.js("[...document.querySelectorAll('.kvf-dialog button:not(.kvf-small)')].filter(e => e.getClientRects().length && e.getBoundingClientRect().height < 44).map(e => e.textContent)"), [])
            await a.shut()
            for w, h in ((320, 568), (390, 664)):
                await a.size(w, h, True)
                await a.ev("document.querySelector('[data-family]').scrollIntoView({ block: 'center' }); 1")
                same(f'{w} × {h}: so is the section', await a.js("(e => e.scrollWidth <= e.clientWidth && [...e.querySelectorAll('*')].every(x => x.getBoundingClientRect().right <= innerWidth))(document.querySelector('[data-family]').closest('fieldset'))"), True)
                await a.shot(f'section-{w}.png')
            await clean(a)

        await c.parts(parts, sys.argv[1:])
    c.end()


asyncio.run(main())
